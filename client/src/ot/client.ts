/**
 * Client-side OT state machine.
 *
 * States:
 *   SYNCHRONIZED  — no pending ops; client is up to date with server
 *   PENDING       — one op sent to server, waiting for ack
 *   BUFFERING     — op in flight AND more local ops queued
 */

type OpState = 'SYNCHRONIZED' | 'PENDING' | 'BUFFERING';

interface Op {
  type: 'insert' | 'delete';
  position: number;
  content?: string;
  length?: number;
  revision: number;
  userId?: string;
}

/**
 * Mirrors server/src/ot/engine.js transform() exactly — must stay in sync.
 *
 * side — tie-breaking for insert-vs-insert at the same position:
 *   'left'  : op1 yields (server uses this for incoming client ops)
 *   'right' : op1 wins  (client uses this when transforming remote ops against local)
 */
const transform = (op1: Op, op2: Op, side: 'left' | 'right' = 'left'): Op => {
  const result = { ...op1 };

  if (op2.type === 'insert') {
    if (op1.type === 'insert') {
      const shouldShift = side === 'left'
        ? op2.position <= result.position
        : op2.position < result.position;
      if (shouldShift) result.position += op2.content!.length;
    } else if (op1.type === 'delete') {
      const deleteEnd = result.position + result.length!;
      if (op2.position <= result.position) {
        result.position += op2.content!.length;
      } else if (op2.position < deleteEnd) {
        result.length = result.length! + op2.content!.length;
      }
    }
  } else if (op2.type === 'delete') {
    if (op1.type === 'insert') {
      if (op2.position < result.position) {
        const deleteEnd = op2.position + op2.length!;
        if (deleteEnd <= result.position) {
          result.position -= op2.length!;
        } else {
          result.content = '';
        }
      }
    } else if (op1.type === 'delete') {
      const op1End = result.position + result.length!;
      const op2End = op2.position + op2.length!;
      if (op2.position >= op1End) {
        // op2 entirely after op1 — no change
      } else if (op2End <= result.position) {
        result.position -= op2.length!;
      } else {
        const overlapStart = Math.max(result.position, op2.position);
        const overlapEnd = Math.min(op1End, op2End);
        const overlapLen = Math.max(0, overlapEnd - overlapStart);
        result.length = Math.max(0, result.length! - overlapLen);
        if (op2.position < result.position) result.position = op2.position;
      }
    }
  }

  return result;
};

export class ClientOT {
  private state: OpState = 'SYNCHRONIZED';
  private pendingOp: Op | null = null;
  private buffer: Op[] = [];
  private revision = 0;
  private onSend: (op: Op) => void;

  constructor(revision: number, onSend: (op: Op) => void) {
    this.revision = revision;
    this.onSend = onSend;
  }

  applyLocal(op: Op): void {
    op.revision = this.revision;

    if (this.state === 'SYNCHRONIZED') {
      this.pendingOp = op;
      this.state = 'PENDING';
      this.onSend(op);
    } else if (this.state === 'PENDING') {
      this.buffer.push(op);
      this.state = 'BUFFERING';
    } else {
      this.buffer.push(op);
    }
  }

  serverAck(serverRevision: number): void {
    this.revision = serverRevision;
    this.pendingOp = null;

    if (this.buffer.length === 0) {
      this.state = 'SYNCHRONIZED';
      return;
    }

    const nextOp = this.buffer.shift()!;
    nextOp.revision = this.revision;
    this.pendingOp = nextOp;
    this.state = this.buffer.length > 0 ? 'BUFFERING' : 'PENDING';
    this.onSend(nextOp);
  }

  /**
   * Call when a remote op arrives from the server.
   *
   * Transforms the remote op against our in-flight pending and buffered ops
   * so it can be applied to the local document correctly, and simultaneously
   * updates the pending/buffer ops so the server will receive the right positions
   * once it processes them.
   *
   * Convergence invariant (diamond property):
   *   apply(apply(doc, localOp), transform(remoteOp, localOp, 'right'))
   *   === apply(apply(doc, remoteOp), transform(localOp, remoteOp, 'left'))
   *
   * The server always transforms incoming (client) ops with 'left'.
   * The client therefore transforms incoming (remote) ops with 'right'.
   */
  receiveRemote(remoteOp: Op): Op {
    this.revision = remoteOp.revision;

    if (this.state === 'SYNCHRONIZED') {
      return remoteOp;
    }

    let transformedRemote = { ...remoteOp };

    // Step 1: transform against the pending op (in flight to server)
    if (this.pendingOp) {
      const newPending = transform(this.pendingOp, transformedRemote, 'left');
      transformedRemote = transform(transformedRemote, this.pendingOp, 'right');
      this.pendingOp = newPending;
    }

    // Step 2: transform against each buffered op in sequence
    this.buffer = this.buffer.map((buffOp) => {
      const newBuff = transform(buffOp, transformedRemote, 'left');
      transformedRemote = transform(transformedRemote, buffOp, 'right');
      return newBuff;
    });

    return transformedRemote;
  }

  getState(): OpState { return this.state; }
  getRevision(): number { return this.revision; }
}
