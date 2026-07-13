const mongoose = require('mongoose');

const presenceSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  displayName: { type: String, required: true },
  color: { type: String, required: true },
  cursorPosition: { type: Number, default: 0 },
  selectionRange: {
    start: { type: Number, default: 0 },
    end: { type: Number, default: 0 },
  },
  lastSeen: { type: Date, default: Date.now },
});

// TTL: auto-delete presence records 30 seconds after lastSeen
presenceSchema.index({ lastSeen: 1 }, { expireAfterSeconds: 30 });
presenceSchema.index({ documentId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Presence', presenceSchema);
