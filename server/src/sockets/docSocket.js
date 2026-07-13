const Document = require('../models/Document');
const Presence = require('../models/Presence');
const { socketAuthMiddleware } = require('../middleware/auth');
const { receiveOperation } = require('../ot/engine');

const CURSOR_COLORS = [
  '#E53E3E', '#DD6B20', '#D69E2E', '#38A169',
  '#3182CE', '#805AD5', '#D53F8C', '#00B5D8',
];

// Maximum 50 operations per second per socket (one op every 20ms).
// Prevents a malicious or runaway client from flooding MongoDB.
const OP_INTERVAL_MS = 20;

const isValidOp = (op) => {
  if (!op || typeof op !== 'object') return false;
  if (!['insert', 'delete'].includes(op.type)) return false;
  if (typeof op.position !== 'number' || op.position < 0 || !Number.isInteger(op.position)) return false;
  if (op.type === 'insert') {
    if (typeof op.content !== 'string' || op.content.length === 0) return false;
    if (op.content.length > 10_000) return false;
  }
  if (op.type === 'delete') {
    if (typeof op.length !== 'number' || op.length <= 0 || !Number.isInteger(op.length)) return false;
    if (op.length > 100_000) return false;
  }
  return true;
};

const registerDocSocket = (io) => {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    const user = socket.user;
    const color = CURSOR_COLORS[Math.floor(Math.random() * CURSOR_COLORS.length)];
    let lastOpTime = 0;

    // --- join-document ---
    socket.on('join-document', async ({ documentId }) => {
      try {
        const doc = await Document.findById(documentId);
        if (!doc) return socket.emit('error', { message: 'Document not found' });

        // Authorization: only the owner and listed collaborators may join
        const uid = user._id.toString();
        const isOwner = doc.owner.toString() === uid;
        const isCollaborator = doc.collaborators.map(String).includes(uid);
        if (!isOwner && !isCollaborator) {
          return socket.emit('error', { message: 'Forbidden' });
        }

        socket.join(documentId);
        socket.currentDocId = documentId;

        socket.emit('document-snapshot', {
          content: doc.content,
          revision: doc.revision,
        });

        await Presence.findOneAndUpdate(
          { documentId, userId: user._id },
          { displayName: user.displayName, color, lastSeen: new Date() },
          { upsert: true, new: true }
        );

        socket.to(documentId).emit('user-joined', {
          userId: user._id,
          displayName: user.displayName,
          color,
        });
      } catch (err) {
        socket.emit('error', { message: 'Failed to join document' });
      }
    });

    // --- operation ---
    socket.on('operation', async ({ documentId, op }) => {
      // Per-socket rate limit
      const now = Date.now();
      if (now - lastOpTime < OP_INTERVAL_MS) {
        return socket.emit('error', { message: 'Too many operations' });
      }
      lastOpTime = now;

      if (!isValidOp(op)) {
        return socket.emit('error', { message: 'Invalid operation' });
      }

      try {
        const { transformedOp, newRevision } = await receiveOperation(documentId, op, user._id);

        socket.emit('operation-ack', { revision: newRevision, transformedOp });

        socket.to(documentId).emit('remote-operation', {
          op: transformedOp,
          revision: newRevision,
          userId: user._id,
          displayName: user.displayName,
        });
      } catch (err) {
        socket.emit('error', { message: 'Failed to apply operation' });
      }
    });

    // --- cursor-update ---
    socket.on('cursor-update', async ({ documentId, position, selectionRange }) => {
      try {
        await Presence.findOneAndUpdate(
          { documentId, userId: user._id },
          { cursorPosition: position, selectionRange, lastSeen: new Date() },
          { upsert: true }
        );

        socket.to(documentId).emit('cursor-update', {
          userId: user._id,
          displayName: user.displayName,
          color,
          position,
          selectionRange,
        });
      } catch {
        // Presence update failure is non-critical
      }
    });

    // --- leave-document ---
    socket.on('leave-document', async ({ documentId }) => {
      socket.leave(documentId);
      await Presence.findOneAndDelete({ documentId, userId: user._id });
      socket.to(documentId).emit('user-left', { userId: user._id });
    });

    // --- disconnect ---
    socket.on('disconnect', async () => {
      if (socket.currentDocId) {
        await Presence.findOneAndDelete({ documentId: socket.currentDocId, userId: user._id });
        socket.to(socket.currentDocId).emit('user-left', { userId: user._id });
      }
    });
  });
};

module.exports = registerDocSocket;
