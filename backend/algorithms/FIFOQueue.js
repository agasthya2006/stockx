'use strict';

/**
 * Doubly Linked List FIFO Queue representing all resting orders at a single price tick.
 *
 * Guarantees O(1) time complexity for:
 *  - enqueue (append newest order at tail)
 *  - dequeue (remove oldest filled order from head)
 *  - peek (inspect highest time-priority order at head)
 *  - removeNode (cancel any resting order given its node reference)
 *
 * Also maintains aggregate `size` (order count) and `totalQuantity` incrementally
 * so order-book level summaries run in O(1) per price level.
 */
class QueueNode {
  /**
   * @param {object} order - Resting order payload stored inside this node.
   */
  constructor(order) {
    this.order = order;
    this.prev = null;
    this.next = null;
  }
}

class FIFOQueue {
  constructor() {
    this.head = null;
    this.tail = null;
    this.size = 0;
    this.totalQuantity = 0;
  }

  /**
   * Appends a new resting order to the back of the queue (lowest time priority).
   * @param {object} order - Must contain a positive integer `remainingQuantity`.
   * @returns {QueueNode} Reference stored in the order-ID Hash Map for O(1) cancellation.
   */
  enqueue(order) {
    const node = new QueueNode(order);

    if (this.tail === null) {
      this.head = node;
      this.tail = node;
    } else {
      node.prev = this.tail;
      this.tail.next = node;
      this.tail = node;
    }

    this.size += 1;
    this.totalQuantity += order.remainingQuantity;
    return node;
  }

  /**
   * Returns the oldest resting order node without removing it.
   * @returns {QueueNode|null}
   */
  peek() {
    return this.head;
  }

  /**
   * Removes and returns the oldest resting order node from the front of the queue.
   * @returns {QueueNode|null}
   */
  dequeue() {
    if (this.head === null) {
      return null;
    }
    const node = this.head;
    this.removeNode(node);
    return node;
  }

  /**
   * Removes an arbitrary node from the queue in O(1) using its doubly linked pointers.
   * Guards against double-removal by checking membership links and queue size.
   * @param {QueueNode} node
   * @returns {boolean} True if removed, false if node was already detached.
   */
  removeNode(node) {
    if (!node || this.size === 0) {
      return false;
    }

    // Defensive check: verify node is actually linked inside this queue.
    if (node.prev === null && node.next === null && node !== this.head) {
      return false;
    }

    if (node.prev !== null) {
      node.prev.next = node.next;
    } else {
      this.head = node.next;
    }

    if (node.next !== null) {
      node.next.prev = node.prev;
    } else {
      this.tail = node.prev;
    }

    node.prev = null;
    node.next = null;

    this.size -= 1;
    this.totalQuantity -= node.order.remainingQuantity;
    return true;
  }

  /**
   * Adjusts cached level quantity after a partial fill on a resting order.
   * @param {number} filledQty - Positive integer quantity filled.
   */
  subtractQuantity(filledQty) {
    this.totalQuantity -= filledQty;
  }

  /**
   * @returns {boolean}
   */
  isEmpty() {
    return this.size === 0;
  }

  /**
   * Returns resting orders in FIFO (oldest-first) order. Used for snapshots and testing.
   * @returns {object[]}
   */
  toArray() {
    const orders = [];
    let current = this.head;
    while (current !== null) {
      orders.push(current.order);
      current = current.next;
    }
    return orders;
  }
}

module.exports = { FIFOQueue, QueueNode };
