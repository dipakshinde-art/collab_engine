const { transform } = require('../ot/engine');
const { applyOperation } = require('../ot/engine');

describe('OT transform() — convergence invariant', () => {
  // Helper: apply two concurrent ops in BOTH orders and assert equal result.
  // 'left'/'right' gives the asymmetry required by OT's TP1 convergence property:
  // opA yields at same-position ties ('left'), opB wins ('right').
  const assertConverges = (base, opA, opB) => {
    const opA_prime = transform(opA, opB, 'left');
    const opB_prime = transform(opB, opA, 'right');

    const result1 = applyOperation(applyOperation(base, opA), opB_prime);
    const result2 = applyOperation(applyOperation(base, opB), opA_prime);

    expect(result1).toBe(result2);
    return result1;
  };

  test('insert vs insert — different positions', () => {
    const result = assertConverges(
      'hello world',
      { type: 'insert', position: 5, content: ' cruel', revision: 0 },
      { type: 'insert', position: 0, content: 'Oh, ', revision: 0 }
    );
    expect(result).toBeTruthy();
  });

  test('insert vs insert — same position', () => {
    assertConverges(
      'ab',
      { type: 'insert', position: 1, content: 'X', revision: 0 },
      { type: 'insert', position: 1, content: 'Y', revision: 0 }
    );
  });

  test('insert vs delete — no overlap', () => {
    assertConverges(
      'hello world',
      { type: 'insert', position: 11, content: '!', revision: 0 },
      { type: 'delete', position: 0, length: 5, revision: 0 }
    );
  });

  test('insert vs delete — insert inside deleted range', () => {
    assertConverges(
      'hello world',
      { type: 'insert', position: 3, content: 'ZZZ', revision: 0 },
      { type: 'delete', position: 1, length: 8, revision: 0 }
    );
  });

  test('delete vs delete — non-overlapping', () => {
    assertConverges(
      'hello world',
      { type: 'delete', position: 6, length: 5, revision: 0 },
      { type: 'delete', position: 0, length: 5, revision: 0 }
    );
  });

  test('delete vs delete — overlapping', () => {
    assertConverges(
      'hello world',
      { type: 'delete', position: 2, length: 6, revision: 0 },
      { type: 'delete', position: 4, length: 4, revision: 0 }
    );
  });

  test('reconnect — offline op transforms correctly through a chain of server ops', () => {
    // Simulate: client typed '!' at the end of 'hello world' while offline.
    // Meanwhile 3 ops were committed to the server by other users.
    const base = 'hello world';
    const offlineOp = { type: 'insert', position: 11, content: '!', revision: 0 };

    const serverOps = [
      { type: 'insert', position: 6,  content: 'beautiful ' }, // 'hello beautiful world'
      { type: 'delete', position: 0,  length: 6 },             // 'beautiful world'
      { type: 'insert', position: 15, content: ' out there' }, // 'beautiful world out there'
    ];

    // Build the server document by applying the 3 ops in sequence
    let serverDoc = base;
    for (const op of serverOps) serverDoc = applyOperation(serverDoc, op);
    expect(serverDoc).toBe('beautiful world out there');

    // Without transform: the stale position 11 lands in the wrong place
    const wrongResult = applyOperation(serverDoc, offlineOp);
    expect(wrongResult).not.toBe('beautiful world out there!');

    // With transform: server adjusts the offline op through the full chain
    // (exactly what receiveOperation does in engine.js)
    let transformedOp = { ...offlineOp };
    for (const serverOp of serverOps) {
      transformedOp = transform(transformedOp, serverOp, 'left');
    }
    const correctResult = applyOperation(serverDoc, transformedOp);

    // '!' must end up at the very end — its original semantic intent preserved
    expect(correctResult).toBe('beautiful world out there!');
  });

  test('3-way concurrent edits all converge', () => {
    const base = 'abc';
    const opA = { type: 'insert', position: 0, content: '1', revision: 0 };
    const opB = { type: 'insert', position: 1, content: '2', revision: 0 };
    const opC = { type: 'delete', position: 2, length: 1, revision: 0 };

    // Apply A then transform B and C against A, then transform C against B'
    const opB1 = transform(opB, opA);
    const opC1 = transform(opC, opA);
    const opC2 = transform(opC1, opB1);
    const path1 = applyOperation(applyOperation(applyOperation(base, opA), opB1), opC2);

    // Apply B then transform A and C against B
    const opA1 = transform(opA, opB);
    const opC3 = transform(opC, opB);
    const opC4 = transform(opC3, opA1);
    const path2 = applyOperation(applyOperation(applyOperation(base, opB), opA1), opC4);

    expect(path1).toBe(path2);
  });
});
