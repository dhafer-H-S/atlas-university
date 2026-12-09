// Self-check for the SecureBank engine. Run: node selftest.js   (add --bench for timings)
'use strict';
const assert = require('assert');
Object.assign(globalThis, require('./ds.js'));
Object.assign(globalThis, require('./engine.js'));
Object.assign(globalThis, require('./bench.js'));

// Queue: wrap-around and growth keep FIFO order
const q = new ArrayQueue(4);
[1, 2, 3].forEach((x) => q.enqueue(x));
assert.equal(q.dequeue(), 1); assert.equal(q.dequeue(), 2);
[4, 5, 6, 7].forEach((x) => q.enqueue(x)); // wraps, then grows 4 -> 8
assert.deepEqual(q.toArray(), [3, 4, 5, 6, 7]);
assert.equal(q.capacity, 8);
assert.equal(new ArrayQueue().dequeue(), null);

// Stack: LIFO
const st = new LinkedStack();
st.push('a'); st.push('b');
assert.equal(st.pop(), 'b'); assert.equal(st.pop(), 'a'); assert.equal(st.pop(), null);

// Hash table: collisions, updates, resizing
const h = new HashTable(4);
assert.equal(h.hash('Aa'), h.hash('BB')); // same Java hashCode 2112 -> same bucket
h.put('Aa', 1); h.put('BB', 2); h.put('Aa', 3);
assert.equal(h.get('Aa'), 3); assert.equal(h.get('BB'), 2); assert.equal(h.get('Cc'), null);
for (let i = 0; i < 1000; i++) h.put('k' + i, i);
for (let i = 0; i < 1000; i++) assert.equal(h.get('k' + i), i);
assert.equal(h.size, 1002); assert.ok(h.resizes > 0);

// Trie: ranges match only on whole octets
const t = new Trie(IP_ALPHABET);
t.insert('203.0.113.', 'botnet');
assert.equal(t.matchAt('203.0.113.9.'), 'botnet');
assert.equal(t.matchAt('203.0.11.9.'), null);
assert.equal(t.matchAt('2203.0.113.9.'), null);
const sig = new Trie(PRINTABLE);
sig.insert('union select', 'SQLi');
assert.equal(sig.findIn("id=1 union select password"), 'SQLi');
assert.equal(sig.findIn('çok güzel union selec'), null);
assert.throws(() => t.insert('10.x.', 'bad'));

// Graph: BFS order and degree
const g = new Graph();
g.addEdge('ip', 'A'); g.addEdge('ip', 'B'); g.addEdge('B', 'C'); g.addEdge('ip', 'A');
assert.equal(g.degree('ip'), 2); assert.equal(g.edges, 3);
assert.deepEqual(g.bfs('ip').sort(), ['A', 'B', 'C', 'ip']);
assert.equal(g.bfs('ip')[0], 'ip'); assert.equal(g.bfs('ip')[3], 'C');
assert.deepEqual(g.bfs('nobody'), []);

// Input validation at the form boundary
assert.ok(isValidIp('88.241.10.5')); assert.ok(!isValidIp('300.1.1.1')); assert.ok(!isValidIp('1.2.3'));
const b0 = new Bank(); seedDemo(b0);
assert.throws(() => b0.submit({ type: 'TRANSFER', from: 'ACC-1001', to: 'ACC-1001', amount: 5, ip: '1.2.3.4' }));
assert.throws(() => b0.submit({ type: 'DEPOSIT', to: 'ACC-1001', amount: -5, ip: '1.2.3.4' }));
assert.throws(() => b0.submit({ type: 'DEPOSIT', to: 'ACC-1001', amount: 5, ip: 'localhost' }));

// Full scenario: normal day, then the attack wave
const bank = new Bank(); seedDemo(bank);
const total = () => bank.accounts.keys().reduce((s, k) => s + bank.accounts.get(k).balance, 0);
const start = total();
runScenario(bank, 'normal');
while (bank.processNext() !== null);
assert.deepEqual(bank.done.map((x) => x.status), ['DONE', 'DONE', 'DONE', 'DONE', 'DONE', 'DONE']);
assert.equal(total(), start + 2500 - 400 + 750);

runScenario(bank, 'attack');
const statuses = [];
for (let x; (x = bank.processNext()) !== null;) statuses.push(x.status + ':' + x.risk.score);
assert.deepEqual(statuses, [
  'DONE:0', 'DONE:0', 'FLAGGED:40', 'FLAGGED:40', 'FLAGGED:40', 'BLOCKED:80',
  'BLOCKED:100', 'BLOCKED:80', 'BLOCKED:80', 'BLOCKED:100',
]);
assert.equal(bank.detector.graph.degree('198.51.100.23'), 6);
const reach = bank.detector.graph.bfs('198.51.100.23');
assert.equal(reach[0], '198.51.100.23');
assert.ok(['ACC-1001', 'ACC-1006', '88.241.17.32'].every((v) => reach.includes(v)));

// Undo: newest first, and refuses when the money is gone
const before = bank.accounts.get('ACC-1004').balance;
const u = bank.undoLast();
assert.equal(u.tx.amount, 9500); assert.equal(u.error, null);
assert.equal(bank.accounts.get('ACC-1004').balance, before + 9500);
const gone = new Bank(); seedDemo(gone);
gone.submit({ type: 'TRANSFER', from: 'ACC-1003', to: 'ACC-1005', amount: 800, ip: '1.1.1.1' });
gone.processNext();
gone.accounts.get('ACC-1005').balance = 100;              // the money left ACC-1005 another way
const fail = gone.undoLast();
assert.match(fail.error, /already spent/);
assert.equal(gone.history.size, 1);                        // still on the stack

console.log('selftest: all checks passed');

if (process.argv.includes('--bench')) {
  for (const n of [1000, 10000, 100000]) {
    const r = benchAccounts(n);
    console.log(`accounts n=${n}: linear ${r.slow.toFixed(3)} us, hash ${r.fast.toFixed(3)} us, x${(r.slow / r.fast).toFixed(0)}`);
  }
  for (const n of [1000, 10000, 50000]) {
    const r = benchBlacklist(n);
    console.log(`blacklist n=${n}: linear ${r.slow.toFixed(3)} us, trie ${r.fast.toFixed(3)} us, x${(r.slow / r.fast).toFixed(0)}, nodes ${r.nodes}`);
  }
}
