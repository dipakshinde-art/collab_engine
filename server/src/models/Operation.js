const mongoose = require('mongoose');

const operationSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  revision: { type: Number, required: true },
  type: { type: String, enum: ['insert', 'delete'], required: true },
  position: { type: Number, required: true },
  content: { type: String },       // for insert ops
  length: { type: Number },        // for delete ops
  isTransformed: { type: Boolean, default: false },
  timestamp: { type: Date, default: Date.now },
});

operationSchema.index({ documentId: 1, revision: 1 });

module.exports = mongoose.model('Operation', operationSchema);
