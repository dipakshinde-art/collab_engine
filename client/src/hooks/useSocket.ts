import { useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { getAccessToken } from '../utils/api';

let socketInstance: Socket | null = null;

// Socket is created once but NOT connected yet — AuthContext calls .connect() after login/refresh
export const getSocket = (): Socket => {
  if (!socketInstance) {
    socketInstance = io(import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000', {
      autoConnect: false,
      // auth is called fresh on every connection attempt, so token is always current
      auth: (cb) => cb({ token: getAccessToken() }),
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return socketInstance;
};

export default function useSocket() {
  const socketRef = useRef<Socket>(getSocket());
  return socketRef.current;
}
