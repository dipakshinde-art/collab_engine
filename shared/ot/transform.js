/**
 * Core OT transform function.
 *
 * transform(op1, op2) answers:
 *   "Given that op2 was already applied to the document,
 *    return a new op1' that achieves the same intent as op1
 *    when applied AFTER op2."
 *
 * This is the diamond property:
 *   apply(apply(doc, op1), transform(op2, op1))
 *     === apply(apply(doc, op2), transform(op1, op2))
 */

const transform = (op1, op2) => {
  const result = { ...op1 };

  if (op2.type === 'insert') {
    if (op1.type === 'insert') {
      // Both inserting — shift op1 right if op2 is to the left or same position
      if (op2.position <= result.position) {
        result.position += op2.content.length;
      }
    } else if (op1.type === 'delete') {
      // Inserting before a delete shifts the delete's start
      if (op2.position <= result.position) {
        result.position += op2.content.length;
      }
    }
  } else if (op2.type === 'delete') {
    if (op1.type === 'insert') {
      if (op2.position < result.position) {
        const deleteEnd = op2.position + op2.length;
        if (deleteEnd <= result.position) {
          // Deletion entirely before op1's position — shift left
          result.position -= op2.length;
        } else {
          // op1's insert position is inside the deleted range — collapse to delete start
          result.position = op2.position;
        }
      }
    } else if (op1.type === 'delete') {
      const op1End = result.position + result.length;
      const op2End = op2.position + op2.length;

      if (op2.position >= op1End) {
        // op2 is entirely AFTER op1 — nothing changes
      } else if (op2End <= result.position) {
        // op2 is entirely BEFORE op1 — shift left
        result.position -= op2.length;
      } else {
        // Overlapping deletions — remove the overlap to avoid double-deleting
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

// Compose two sequential ops into one (optional helper for client batching)
const compose = (op1, op2) => {
  // Simplified: returns both as an array for now
  // A production engine would merge compatible adjacent ops
  return [op1, op2];
};

module.exports = { transform, compose };
