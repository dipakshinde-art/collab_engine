/**
 * Apply a single operation to a document string.
 * Returns the new document string.
 */

const applyOperation = (content, op) => {
  if (typeof content !== 'string') throw new Error('content must be a string');

  if (op.type === 'insert') {
    const pos = Math.min(op.position, content.length);
    return content.slice(0, pos) + op.content + content.slice(pos);
  }

  if (op.type === 'delete') {
    const pos = Math.min(op.position, content.length);
    const end = Math.min(pos + op.length, content.length);
    return content.slice(0, pos) + content.slice(end);
  }

  throw new Error(`Unknown operation type: ${op.type}`);
};

module.exports = { applyOperation };
