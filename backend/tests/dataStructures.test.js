'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FIFOQueue } = require('../algorithms/FIFOQueue');
const { AVLTree } = require('../algorithms/AVLTree');

test('FIFOQueue: enqueue, peek, dequeue, and totalQuantity tracking', () => {
  const q = new FIFOQueue();
  assert.equal(q.isEmpty(), true);
  assert.equal(q.peek(), null);
  assert.equal(q.dequeue(), null);

  const n1 = q.enqueue({ orderId: 'O1', remainingQuantity: 10 });
  const n2 = q.enqueue({ orderId: 'O2', remainingQuantity: 25 });
  const n3 = q.enqueue({ orderId: 'O3', remainingQuantity: 15 });

  assert.equal(q.size, 3);
  assert.equal(q.totalQuantity, 50);
  assert.equal(q.peek(), n1);

  assert.equal(q.dequeue(), n1);
  assert.equal(q.size, 2);
  assert.equal(q.totalQuantity, 40);
  assert.equal(q.peek(), n2);

  assert.equal(q.dequeue(), n2);
  assert.equal(q.dequeue(), n3);
  assert.equal(q.isEmpty(), true);
  assert.equal(q.head, null);
  assert.equal(q.tail, null);
  assert.equal(q.totalQuantity, 0);
});

test('FIFOQueue: O(1) removeNode for head, middle, tail, and double-remove guard', () => {
  const q = new FIFOQueue();
  const n1 = q.enqueue({ orderId: 'O1', remainingQuantity: 5 });
  const n2 = q.enqueue({ orderId: 'O2', remainingQuantity: 10 });
  const n3 = q.enqueue({ orderId: 'O3', remainingQuantity: 15 });
  const n4 = q.enqueue({ orderId: 'O4', remainingQuantity: 20 });

  // Remove middle
  assert.equal(q.removeNode(n2), true);
  assert.equal(q.removeNode(n2), false); // already detached
  assert.deepEqual(
    q.toArray().map((o) => o.orderId),
    ['O1', 'O3', 'O4']
  );
  assert.equal(q.totalQuantity, 40);

  // Remove head
  assert.equal(q.removeNode(n1), true);
  assert.equal(q.peek(), n3);
  assert.equal(q.totalQuantity, 35);

  // Remove tail
  assert.equal(q.removeNode(n4), true);
  assert.equal(q.tail, n3);
  assert.equal(q.size, 1);
  assert.equal(q.totalQuantity, 15);

  // Remove last remaining
  assert.equal(q.removeNode(n3), true);
  assert.equal(q.isEmpty(), true);
  assert.equal(q.head, null);
  assert.equal(q.tail, null);
  assert.equal(q.totalQuantity, 0);
});

test('AVLTree: handles LL, RR, LR, RL rotations and keeps invariants valid', () => {
  const cases = [
    { name: 'LL', keys: [30, 20, 10] },
    { name: 'RR', keys: [10, 20, 30] },
    { name: 'LR', keys: [30, 10, 20] },
    { name: 'RL', keys: [10, 30, 20] },
  ];

  for (const { name, keys } of cases) {
    const tree = new AVLTree();
    for (const k of keys) {
      tree.insert(k, `v-${k}`);
      assert.deepEqual(tree.validateInvariants(), { valid: true }, `Invalid after insert ${k} in ${name}`);
    }
    assert.equal(tree.size, 3);
    assert.equal(tree.getHeight(), 2, `Expected balanced height 2 for ${name}`);
    assert.equal(tree.getMin().price, 10);
    assert.equal(tree.getMax().price, 30);
  }
});

test('AVLTree: sequential inserts stay O(log N) balanced and delete handles 0, 1, 2 child cases', () => {
  const tree = new AVLTree();
  const count = 250;

  for (let i = 1; i <= count; i += 1) {
    tree.insert(i * 5, { level: i });
  }
  assert.equal(tree.size, count);
  assert.deepEqual(tree.validateInvariants(), { valid: true });
  // Max theoretical AVL height for N=250 is < 1.44 * log2(252) ~ 11.5
  assert.ok(tree.getHeight() <= 12, `Expected height <= 12, got ${tree.getHeight()}`);
  assert.equal(tree.getMin().price, 5);
  assert.equal(tree.getMax().price, count * 5);

  // Duplicate insert returns existing node without modifying size or value.
  const existing = tree.insert(50, { level: -1 });
  assert.equal(tree.size, count);
  assert.equal(existing.value.level, 10);

  // Delete min, max, root, and pseudo-random interior nodes.
  assert.equal(tree.delete(5), true);
  assert.equal(tree.getMin().price, 10);
  assert.equal(tree.delete(count * 5), true);
  assert.equal(tree.getMax().price, (count - 1) * 5);
  assert.equal(tree.delete(tree.root.price), true);
  assert.equal(tree.delete(999999), false);
  assert.deepEqual(tree.validateInvariants(), { valid: true });

  // Delete remaining keys in descending order, checking invariants periodically.
  const remaining = [];
  tree.inOrderDescending((n) => remaining.push(n.price));
  for (let i = 0; i < remaining.length; i += 1) {
    assert.equal(tree.delete(remaining[i]), true);
    if (i % 15 === 0 || i === remaining.length - 1) {
      assert.deepEqual(tree.validateInvariants(), { valid: true });
    }
  }
  assert.equal(tree.isEmpty(), true);
  assert.equal(tree.getMin(), null);
  assert.equal(tree.getMax(), null);
});

test('AVLTree: deleting node whose in-order successor is maxNode preserves cached maxNode', () => {
  const tree = new AVLTree();
  tree.insert(20, 'L20');
  tree.insert(10, 'L10');
  tree.insert(30, 'L30');
  assert.equal(tree.getMax().price, 30);

  // Root 20 has 2 children; its successor is 30 which is currently maxNode.
  assert.equal(tree.delete(20), true);
  assert.deepEqual(tree.validateInvariants(), { valid: true });
  assert.equal(tree.getMax().price, 30);
  assert.equal(tree.getMax().value, 'L30');
  assert.equal(tree.getMin().price, 10);
});
