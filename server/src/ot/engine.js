const Document = require('../models/Document');
const Operation = require('../models/Operation');

// Apply a single operation to a string of content
const applyOperation = (content, op) => {
  if (op.type === 'insert') {
    return (
      content.slice(0, op.position) +
      op.content +
      content.slice(op.position)
    );
  }
  if (op.type === 'delete') {
    return content.slice(0, op.position) + content.slice(op.position + op.length);
  }
  return content;
};

// Transform op1 against op2 (both based on the same revision).
// Returns a new op1 adjusted so it can be applied AFTER op2.
//
// side — tie-breaking rule for insert-vs-insert at the same position:
//   'left'  (default) : op1 yields — it shifts RIGHT, op2 effectively "wins"
//   'right'           : op1 wins  — it stays, op2 shifts instead
//
// The server always calls transform(incoming, serverOp, 'left') so that the
// op already committed to the document wins the tie.
// assertConverges calls transform(A, B, 'left') and transform(B, A, 'right')
// to get the asymmetry required for the TP1 convergence property.
const transform = (op1, op2, side = 'left') => {
  const result = { ...op1 };

  if (op2.type === 'insert') {
    if (op1.type === 'insert') {
      // 'left'  → shift when op2 is at or before op1 (op1 yields at same pos)
      // 'right' → shift only when op2 is strictly before op1 (op1 wins tie)
      const shouldShift = side === 'left'
        ? op2.position <= result.position
        : op2.position < result.position;
      if (shouldShift) {
        result.position += op2.content.length;
      }
    } else if (op1.type === 'delete') {
      const deleteEnd = result.position + result.length;
      if (op2.position <= result.position) {
        // Insert is before (or at) the delete start — shift delete right
        result.position += op2.content.length;
      } else if (op2.position < deleteEnd) {
        // Insert lands INSIDE the delete range — extend delete to cover new content
        result.length += op2.content.length;
      }
      // Insert is after delete end — no change needed
    }
  } else if (op2.type === 'delete') {
    if (op1.type === 'insert') {
      if (op2.position < result.position) {
        const deleteEnd = op2.position + op2.length;
        if (deleteEnd <= result.position) {
          // Delete is entirely before the insert — shift insert left
          result.position -= op2.length;
        } else {
          // Insert falls INSIDE the delete range — delete wins, insert becomes no-op
          result.content = '';
        }
      }
    } else if (op1.type === 'delete') {
      const op1End = result.position + result.length;
      const op2End = op2.position + op2.length;

      if (op2.position >= op1End) {
        // op2 is entirely after op1 — no adjustment needed
      } else if (op2End <= result.position) {
        // op2 is entirely before op1 — shift op1 left
        result.position -= op2.length;
      } else {
        // Overlapping deletions — shrink op1 to avoid double-deleting
        const overlapStart = Math.max(result.position, op2.position);
        const overlapEnd = Math.min(op1End, op2End);
        const overlapLen = Math.max(0, overlapEnd - overlapStart);
        result.length = Math.max(0, result.length - overlapLen);
        if (op2.position < result.position) {
          result.position = op2.position;
        }
      }
    }
  }

  return result;
};

// Server-side OT orchestrator
// 1. Loads concurrent ops the client hasn't seen
// 2. Transforms incoming op against them
// 3. Applies to document and saves to DB
//
// Uses optimistic locking: the document update only succeeds if no other op
// committed between our read and write. On conflict we retry up to MAX_RETRIES.
const MAX_RETRIES = 5;

const receiveOperation = async (documentId, incomingOp, userId) => {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const doc = await Document.findById(documentId);
    if (!doc) throw new Error('Document not found');

    // All ops committed after the client's base revision
    const concurrentOps = await Operation.find({
      documentId,
      revision: { $gte: incomingOp.revision },
    }).sort({ revision: 1 });

    let transformedOp = { ...incomingOp };
    for (const serverOp of concurrentOps) {
      transformedOp = transform(transformedOp, serverOp, 'left');
    }

    const newContent = applyOperation(doc.content, transformedOp);
    const newRevision = doc.revision + 1;

    // Atomic write: the filter on revision ensures this only succeeds if no
    // other operation snuck in between our findById and this update.
    const updated = await Document.findOneAndUpdate(
      { _id: documentId, revision: doc.revision },
      { content: newContent, revision: newRevision },
      { new: true }
    );

    if (!updated) {
      // Another op committed between our read and write — retry with fresh state
      continue;
    }

    await Operation.create({
      documentId,
      userId,
      revision: newRevision,
      type: transformedOp.type,
      position: transformedOp.position,
      content: transformedOp.content,
      length: transformedOp.length,
      isTransformed: concurrentOps.length > 0,
    });

    return { transformedOp: { ...transformedOp, revision: newRevision }, newRevision };
  }

  throw new Error('Failed to apply operation after retries — document under heavy contention');
};

module.exports = { applyOperation, transform, receiveOperation };
