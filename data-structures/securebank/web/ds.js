/* SecureBank - core data structures, written from scratch for the project.
   No Map, Set or library collections: plain arrays are used only as raw storage.
   Every class has a Java twin in ../java/src with the same methods. */
'use strict';

/** FIFO queue on a circular array. enqueue / dequeue are O(1) amortized. */
class ArrayQueue {
  constructor(capacity = 8) {
    this.items = new Array(capacity).fill(null);
    this.front = 0; // index of the oldest element
    this.size = 0;
  }
  get capacity() { return this.items.length; }
  isEmpty() { return this.size === 0; }

  enqueue(x) {
    if (this.size === this.items.length) this.grow();
    this.items[(this.front + this.size) % this.items.length] = x;
    this.size++;
  }

  dequeue() {
    if (this.size === 0) return null;
    const x = this.items[this.front];
    this.items[this.front] = null;
    this.front = (this.front + 1) % this.items.length;
    this.size--;
    return x;
  }

  peek() { return this.size === 0 ? null : this.items[this.front]; }

  toArray() {
    const out = [];
    for (let i = 0; i < this.size; i++) out.push(this.items[(this.front + i) % this.items.length]);
    return out;
  }

  grow() {
    const old = this.toArray();
    this.items = new Array(this.items.length * 2).fill(null);
    for (let i = 0; i < old.length; i++) this.items[i] = old[i];
    this.front = 0;
  }
}

/** LIFO stack on a singly linked list. push / pop are O(1). */
class LinkedStack {
  constructor() { this.top = null; this.size = 0; }
  isEmpty() { return this.top === null; }

  push(x) { this.top = { value: x, next: this.top }; this.size++; }

  pop() {
    if (this.top === null) return null;
    const x = this.top.value;
    this.top = this.top.next;
    this.size--;
    return x;
  }

  peek() { return this.top === null ? null : this.top.value; }

  toArray() { // top first
    const out = [];
    for (let n = this.top; n !== null; n = n.next) out.push(n.value);
    return out;
  }
}

/** String-keyed hash table, separate chaining, doubles when load factor > 0.75. */
class HashTable {
  constructor(capacity = 16) {
    this.buckets = new Array(capacity).fill(null);
    this.size = 0;
    this.resizes = 0;
  }

  // Same formula as Java's String.hashCode(), so bucket numbers match the Java version.
  hash(key) {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (31 * h + key.charCodeAt(i)) | 0;
    return (h & 0x7fffffff) % this.buckets.length;
  }

  put(key, value) {
    const i = this.hash(key);
    for (let e = this.buckets[i]; e !== null; e = e.next) {
      if (e.key === key) { e.value = value; return; } // update
    }
    this.buckets[i] = { key, value, next: this.buckets[i] }; // insert at head of chain
    this.size++;
    if (this.size > 0.75 * this.buckets.length) this.resize();
  }

  find(key) {
    for (let e = this.buckets[this.hash(key)]; e !== null; e = e.next) if (e.key === key) return e;
    return null;
  }
  get(key) { const e = this.find(key); return e === null ? null : e.value; }
  has(key) { return this.find(key) !== null; }

  keys() {
    const out = [];
    for (const head of this.buckets) for (let e = head; e !== null; e = e.next) out.push(e.key);
    return out;
  }

  resize() {
    const old = this.buckets;
    this.buckets = new Array(old.length * 2).fill(null);
    this.size = 0;
    this.resizes++;
    for (const head of old) for (let e = head; e !== null; e = e.next) this.put(e.key, e.value);
  }
}

/** Trie over a fixed alphabet. Holds IP ranges ("203.0.113.") or attack patterns ("union select"). */
class Trie {
  constructor(alphabet) {
    this.k = alphabet.length;
    this.index = new Array(128).fill(-1); // char code -> child slot
    for (let i = 0; i < alphabet.length; i++) this.index[alphabet.charCodeAt(i)] = i;
    this.root = this.newNode();
    this.nodes = 1;
    this.words = 0;
  }

  newNode() { return { next: new Array(this.k).fill(null), label: null }; }

  slot(code) { return code < 128 ? this.index[code] : -1; }

  insert(word, label = word) {
    let n = this.root;
    for (let i = 0; i < word.length; i++) {
      const c = this.slot(word.charCodeAt(i));
      if (c < 0) throw new Error(`Character "${word[i]}" is not in this trie's alphabet`);
      if (n.next[c] === null) { n.next[c] = this.newNode(); this.nodes++; }
      n = n.next[c];
    }
    if (n.label === null) this.words++;
    n.label = label;
  }

  /** Label of the first stored word that starts at text[from], or null. O(L). */
  matchAt(text, from = 0) {
    let n = this.root;
    for (let i = from; i < text.length; i++) {
      const c = this.slot(text.charCodeAt(i));
      if (c < 0) return null;
      n = n.next[c];
      if (n === null) return null;
      if (n.label !== null) return n.label;
    }
    return null;
  }

  /** Tries every start position: O(n * m) for text length n, longest pattern m. */
  findIn(text) {
    for (let s = 0; s < text.length; s++) {
      const hit = this.matchAt(text, s);
      if (hit !== null) return hit;
    }
    return null;
  }
}

/** Undirected graph; adjacency lists are kept in a HashTable (vertex -> linked list of edges). */
class Graph {
  constructor() { this.adj = new HashTable(); this.edges = 0; }

  vertex(v) {
    let list = this.adj.get(v);
    if (list === null) { list = { head: null, degree: 0 }; this.adj.put(v, list); }
    return list;
  }

  hasEdge(u, v) {
    const list = this.adj.get(u);
    for (let e = list === null ? null : list.head; e !== null; e = e.next) if (e.to === v) return true;
    return false;
  }

  addEdge(u, v) {
    if (u === v || this.hasEdge(u, v)) return;
    const a = this.vertex(u), b = this.vertex(v);
    a.head = { to: v, next: a.head }; a.degree++;
    b.head = { to: u, next: b.head }; b.degree++;
    this.edges++;
  }

  degree(v) { const l = this.adj.get(v); return l === null ? 0 : l.degree; }

  neighbors(v) {
    const out = [], l = this.adj.get(v);
    for (let e = l === null ? null : l.head; e !== null; e = e.next) out.push(e.to);
    return out;
  }

  /** Breadth-first search: every vertex reachable from start, nearest first. O(V + E). */
  bfs(start) {
    const order = [];
    if (this.adj.get(start) === null) return order;
    const seen = new HashTable();
    const queue = new ArrayQueue();
    seen.put(start, true);
    queue.enqueue(start);
    while (!queue.isEmpty()) {
      const v = queue.dequeue();
      order.push(v);
      for (let e = this.adj.get(v).head; e !== null; e = e.next) {
        if (!seen.has(e.to)) { seen.put(e.to, true); queue.enqueue(e.to); }
      }
    }
    return order;
  }
}

if (typeof module !== 'undefined') module.exports = { ArrayQueue, LinkedStack, HashTable, Trie, Graph };
