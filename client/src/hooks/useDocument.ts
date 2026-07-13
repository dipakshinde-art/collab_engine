import { useCallback, useEffect, useRef, useState } from 'react';
import { OTOp } from '../components/Editor';
import useSocket from './useSocket';
import { ClientOT } from '../ot/client';

type Status = 'loading' | 'ready' | 'error';

interface ConnectedUser {
  userId: string;
  displayName: string;
  color: string;
}

export default function useDocument(documentId: string) {
  const socket = useSocket();
  const [content, setContent] = useState('');
  const [contentKey, setContentKey] = useState(0);
  const [status, setStatus] = useState<Status>('loading');

  const opCounter = useRef(0);
  const [remoteOp, setRemoteOp] = useState<(OTOp & { _id: number }) | null>(null);
  const [connectedUsers, setConnectedUsers] = useState<ConnectedUser[]>([]);

  // ClientOT state machine — created on snapshot, reset on revert
  const otRef = useRef<ClientOT | null>(null);

  useEffect(() => {
    if (!documentId) return;

    socket.emit('join-document', { documentId });

    const onSnapshot = (data: { content: string; revision: number }) => {
      otRef.current = new ClientOT(data.revision, (op) => {
        socket.emit('operation', { documentId, op });
      });
      setContent(data.content);
      setContentKey((k) => k + 1);
      setStatus('ready');
    };

    const onRemoteOp = (data: { op: OTOp; revision: number }) => {
      if (!otRef.current) return;
      // Transform the remote op through our in-flight local ops before applying
      const transformed = otRef.current.receiveRemote({ ...data.op, revision: data.revision });
      setRemoteOp({ ...transformed, _id: ++opCounter.current });
    };

    const onAck = (data: { revision: number }) => {
      // Advances revision and flushes the next buffered op if one exists
      otRef.current?.serverAck(data.revision);
    };

    const onUserJoined = (user: ConnectedUser) => {
      setConnectedUsers((prev) => [
        ...prev.filter((u) => u.userId !== user.userId),
        user,
      ]);
    };

    const onUserLeft = ({ userId }: { userId: string }) => {
      setConnectedUsers((prev) => prev.filter((u) => u.userId !== userId));
    };

    const onError = () => setStatus('error');

    const onReverted = (data: { content: string; revision: number }) => {
      // Reset OT state machine entirely — server is the authority after a revert
      otRef.current = new ClientOT(data.revision, (op) => {
        socket.emit('operation', { documentId, op });
      });
      setContent(data.content);
      setContentKey((k) => k + 1);
    };

    socket.on('document-snapshot', onSnapshot);
    socket.on('remote-operation', onRemoteOp);
    socket.on('operation-ack', onAck);
    socket.on('user-joined', onUserJoined);
    socket.on('user-left', onUserLeft);
    socket.on('error', onError);
    socket.on('document-reverted', onReverted);

    return () => {
      socket.emit('leave-document', { documentId });
      socket.off('document-snapshot', onSnapshot);
      socket.off('remote-operation', onRemoteOp);
      socket.off('operation-ack', onAck);
      socket.off('user-joined', onUserJoined);
      socket.off('user-left', onUserLeft);
      socket.off('error', onError);
      socket.off('document-reverted', onReverted);
    };
  }, [documentId, socket]);

  // Passes local edits through the OT state machine, which handles revision
  // stamping and queuing while a prior op is awaiting server ack.
  const sendOperation = useCallback((op: OTOp) => {
    otRef.current?.applyLocal({ ...op, revision: 0 });
  }, []);

  return { content, contentKey, status, remoteOp, connectedUsers, sendOperation };
}
