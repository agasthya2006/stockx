'use strict';

/**
 * Self-balancing AVL Tree storing ordered integer price levels.
 *
 * Each node represents one unique price tick and holds a `value` (in StockX, a FIFOQueue).
 * Height balance invariant: for every node, |height(left) - height(right)| <= 1.
 *
 * Time complexity:
 *  - insert: O(log P)
 *  - delete: O(log P)
 *  - find:   O(log P)
 *  - getMin / getMax: O(1) via cached extreme pointers (maintained across inserts/deletes;
 *    rotations preserve sorted order so extremes remain valid without extra work).
 *  - inOrderAscending / inOrderDescending: O(P)
 *
 * where P is the number of active distinct price levels.
 */
class AVLNode {
  /**
   * @param {number} price - Integer price tick key.
   * @param {*} value - Payload associated with this price level (e.g., FIFOQueue).
   */
  constructor(price, value) {
    this.price = price;
    this.value = value;
    this.left = null;
    this.right = null;
    this.height = 1;
  }
}

class AVLTree {
  constructor() {
    this.root = null;
    this.size = 0;
    this._minNode = null;
    this._maxNode = null;
  }

  /** @param {AVLNode|null} node */
  _height(node) {
    return node === null ? 0 : node.height;
  }

  /** @param {AVLNode} node */
  _updateHeight(node) {
    const lh = this._height(node.left);
    const rh = this._height(node.right);
    node.height = (lh > rh ? lh : rh) + 1;
  }

  /** @param {AVLNode} node */
  _balanceFactor(node) {
    return node === null ? 0 : this._height(node.left) - this._height(node.right);
  }

  /**
   * Right rotation (handles Left-Left imbalance).
   * @param {AVLNode} y
   * @returns {AVLNode} New subtree root.
   */
  _rotateRight(y) {
    const x = y.left;
    const t2 = x.right;

    x.right = y;
    y.left = t2;

    this._updateHeight(y);
    this._updateHeight(x);
    return x;
  }

  /**
   * Left rotation (handles Right-Right imbalance).
   * @param {AVLNode} x
   * @returns {AVLNode} New subtree root.
   */
  _rotateLeft(x) {
    const y = x.right;
    const t2 = y.left;

    y.left = x;
    x.right = t2;

    this._updateHeight(x);
    this._updateHeight(y);
    return y;
  }

  /**
   * Rebalances a subtree root after insertion or deletion.
   * @param {AVLNode} node
   * @returns {AVLNode}
   */
  _rebalance(node) {
    this._updateHeight(node);
    const balance = this._balanceFactor(node);

    // Left heavy
    if (balance > 1) {
      if (this._balanceFactor(node.left) < 0) {
        // Left-Right case
        node.left = this._rotateLeft(node.left);
      }
      // Left-Left case
      return this._rotateRight(node);
    }

    // Right heavy
    if (balance < -1) {
      if (this._balanceFactor(node.right) > 0) {
        // Right-Left case
        node.right = this._rotateRight(node.right);
      }
      // Right-Right case
      return this._rotateLeft(node);
    }

    return node;
  }

  /**
   * Finds the minimum node in a given subtree.
   * @param {AVLNode|null} node
   * @returns {AVLNode|null}
   */
  _findMinNode(node) {
    let current = node;
    while (current !== null && current.left !== null) {
      current = current.left;
    }
    return current;
  }

  /**
   * Finds the maximum node in a given subtree.
   * @param {AVLNode|null} node
   * @returns {AVLNode|null}
   */
  _findMaxNode(node) {
    let current = node;
    while (current !== null && current.right !== null) {
      current = current.right;
    }
    return current;
  }

  /**
   * Looks up a price level node by exact integer tick.
   * @param {number} price
   * @returns {AVLNode|null}
   */
  find(price) {
    let current = this.root;
    while (current !== null) {
      if (price < current.price) {
        current = current.left;
      } else if (price > current.price) {
        current = current.right;
      } else {
        return current;
      }
    }
    return null;
  }

  /**
   * Inserts a price level if absent, or returns the existing node without overwriting it.
   * @param {number} price - Integer price tick.
   * @param {*} value - Payload created when the price level is newly inserted.
   * @returns {AVLNode} The inserted or existing node.
   */
  insert(price, value) {
    let targetNode = null;
    let inserted = false;

    const insertRec = (node) => {
      if (node === null) {
        targetNode = new AVLNode(price, value);
        inserted = true;
        return targetNode;
      }

      if (price < node.price) {
        node.left = insertRec(node.left);
      } else if (price > node.price) {
        node.right = insertRec(node.right);
      } else {
        targetNode = node;
        return node;
      }

      return inserted ? this._rebalance(node) : node;
    };

    this.root = insertRec(this.root);

    if (inserted) {
      this.size += 1;
      if (this._minNode === null || price < this._minNode.price) {
        this._minNode = targetNode;
      }
      if (this._maxNode === null || price > this._maxNode.price) {
        this._maxNode = targetNode;
      }
    }

    return targetNode;
  }

  /**
   * Deletes a price level node by exact integer tick and rebalances the tree.
   * @param {number} price
   * @returns {boolean} True if a node was removed, false if price was not found.
   */
  delete(price) {
    let deleted = false;
    let deletedMin = false;
    let deletedMax = false;

    const deleteRec = (node, key) => {
      if (node === null) {
        return null;
      }

      if (key < node.price) {
        node.left = deleteRec(node.left, key);
      } else if (key > node.price) {
        node.right = deleteRec(node.right, key);
      } else {
        deleted = true;
        if (node === this._minNode) deletedMin = true;
        if (node === this._maxNode) deletedMax = true;

        // Node with 0 or 1 child
        if (node.left === null) return node.right;
        if (node.right === null) return node.left;

        // Node with 2 children: replace payload with in-order successor (min of right subtree).
        const successor = this._findMinNode(node.right);
        node.price = successor.price;
        node.value = successor.value;

        // Update cached extreme pointers if successor object was the cached max/min node.
        if (successor === this._maxNode) {
          this._maxNode = node;
        }
        if (successor === this._minNode) {
          this._minNode = node;
        }

        // Remove the successor node from the right subtree (do not trigger outer deletedMin/Max).
        node.right = deleteSuccessorRec(node.right, successor.price);
      }

      return this._rebalance(node);
    };

    const deleteSuccessorRec = (node, key) => {
      if (node === null) return null;
      if (key < node.price) {
        node.left = deleteSuccessorRec(node.left, key);
      } else if (key > node.price) {
        node.right = deleteSuccessorRec(node.right, key);
      } else {
        return node.right;
      }
      return this._rebalance(node);
    };

    this.root = deleteRec(this.root, price);

    if (deleted) {
      this.size -= 1;
      if (this.size === 0) {
        this._minNode = null;
        this._maxNode = null;
      } else {
        if (deletedMin) {
          this._minNode = this._findMinNode(this.root);
        }
        if (deletedMax) {
          this._maxNode = this._findMaxNode(this.root);
        }
      }
    }

    return deleted;
  }

  /**
   * Returns the lowest price level node (best ASK) in O(1).
   * @returns {AVLNode|null}
   */
  getMin() {
    return this._minNode;
  }

  /**
   * Returns the highest price level node (best BID) in O(1).
   * @returns {AVLNode|null}
   */
  getMax() {
    return this._maxNode;
  }

  /** @returns {boolean} */
  isEmpty() {
    return this.size === 0;
  }

  /** @returns {number} */
  getHeight() {
    return this._height(this.root);
  }

  /**
   * Traverses all price levels from lowest price to highest price (best ASK first).
   * @param {(node: AVLNode) => void} callback
   */
  inOrderAscending(callback) {
    const walk = (node) => {
      if (node === null) return;
      walk(node.left);
      callback(node);
      walk(node.right);
    };
    walk(this.root);
  }

  /**
   * Traverses all price levels from highest price to lowest price (best BID first).
   * @param {(node: AVLNode) => void} callback
   */
  inOrderDescending(callback) {
    const walk = (node) => {
      if (node === null) return;
      walk(node.right);
      callback(node);
      walk(node.left);
    };
    walk(this.root);
  }

  /**
   * Verifies BST ordering, AVL balance factors, node heights, size, and min/max pointers.
   * Intended for unit tests and diagnostics.
   * @returns {{ valid: boolean, reason?: string }}
   */
  validateInvariants() {
    let countedNodes = 0;

    const check = (node, minBound, maxBound) => {
      if (node === null) return { ok: true, height: 0 };

      if ((minBound !== null && node.price <= minBound) || (maxBound !== null && node.price >= maxBound)) {
        return { ok: false, reason: `BST violation at price ${node.price}` };
      }

      const left = check(node.left, minBound, node.price);
      if (!left.ok) return left;

      const right = check(node.right, node.price, maxBound);
      if (!right.ok) return right;

      const expectedHeight = Math.max(left.height, right.height) + 1;
      if (node.height !== expectedHeight) {
        return {
          ok: false,
          reason: `Height mismatch at price ${node.price}: got ${node.height}, expected ${expectedHeight}`,
        };
      }

      const bf = left.height - right.height;
      if (bf < -1 || bf > 1) {
        return { ok: false, reason: `AVL balance violation at price ${node.price}: bf=${bf}` };
      }

      countedNodes += 1;
      return { ok: true, height: expectedHeight };
    };

    const result = check(this.root, null, null);
    if (!result.ok) {
      return { valid: false, reason: result.reason };
    }

    if (countedNodes !== this.size) {
      return { valid: false, reason: `Size mismatch: tracked ${this.size}, counted ${countedNodes}` };
    }

    const expectedMin = this._findMinNode(this.root);
    if (this._minNode !== expectedMin) {
      return {
        valid: false,
        reason: `minNode mismatch: cached ${this._minNode?.price}, expected ${expectedMin?.price}`,
      };
    }

    const expectedMax = this._findMaxNode(this.root);
    if (this._maxNode !== expectedMax) {
      return {
        valid: false,
        reason: `maxNode mismatch: cached ${this._maxNode?.price}, expected ${expectedMax?.price}`,
      };
    }

    return { valid: true };
  }
}

module.exports = { AVLTree, AVLNode };
