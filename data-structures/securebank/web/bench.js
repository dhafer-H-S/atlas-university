/* SecureBank - performance comparison: our structures against a plain linear scan.
   Runs in the browser (Performance tab) and in node (selftest.js prints the numbers). */
'use strict';

function mulberry32(seed) { // small seeded random generator, so every run uses the same data
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// microseconds per call of fn(i), averaged over reps calls
function timeIt(fn, reps) {
  const t0 = performance.now();
  for (let i = 0; i < reps; i++) fn(i);
  return ((performance.now() - t0) * 1000) / reps;
}

/** Account lookup: HashTable.get vs scanning an array of accounts. */
function benchAccounts(n) {
  const table = new HashTable(), list = new Array(n), ids = new Array(n);
  for (let i = 0; i < n; i++) {
    const id = 'ACC-' + (100000 + i);
    ids[i] = id; list[i] = { id, v: i }; table.put(id, i);
  }
  const linear = (key) => { for (let j = 0; j < n; j++) if (list[j].id === key) return list[j].v; return -1; };
  const pick = (i) => ids[(i * 7919) % n];
  let sink = 0;
  timeIt((i) => { sink += table.get(pick(i)); }, 5000); // warm-up
  timeIt((i) => { sink += linear(pick(i)); }, 20);
  const fast = timeIt((i) => { sink += table.get(pick(i)); }, 200000);
  const slow = timeIt((i) => { sink += linear(pick(i)); }, Math.max(40, Math.floor(2e7 / n)));
  return { n, slow, fast, sink };
}

/** IP blacklist check: Trie.matchAt vs testing every blocked range with startsWith. */
function benchBlacklist(n) {
  const rnd = mulberry32(42), oct = () => 1 + Math.floor(rnd() * 254);
  const trie = new Trie('0123456789.'), list = new Array(n);
  for (let i = 0; i < n; i++) { const p = `${oct()}.${oct()}.${oct()}.`; list[i] = p; trie.insert(p, p); }
  const ips = new Array(2000);
  for (let i = 0; i < ips.length; i++) { // half blocked, half random (mostly clean)
    ips[i] = (i % 2 ? list[(i * 31) % n] + oct() : `${oct()}.${oct()}.${oct()}.${oct()}`) + '.';
  }
  const linear = (ip) => { for (let j = 0; j < n; j++) if (ip.startsWith(list[j])) return list[j]; return null; };
  let sink = 0;
  const count = (x) => { if (x !== null) sink++; };
  timeIt((i) => count(trie.matchAt(ips[i % ips.length])), 5000);
  timeIt((i) => count(linear(ips[i % ips.length])), 20);
  const fast = timeIt((i) => count(trie.matchAt(ips[i % ips.length])), 200000);
  const slow = timeIt((i) => count(linear(ips[i % ips.length])), Math.max(40, Math.floor(1e7 / n)));
  return { n, slow, fast, sink, nodes: trie.nodes };
}

if (typeof module !== 'undefined') module.exports = { mulberry32, timeIt, benchAccounts, benchBlacklist };
