/* SecureBank - banking engine (topic 8) + threat detector (topic 3).
   Uses only the classes in ds.js. Java twins: Bank.java, FraudDetector.java. */
'use strict';

const RULES = { windowSec: 10, maxPerWindow: 5, maxAccountsPerIp: 3, largeAmount: 10000, blockAt: 70, flagAt: 40 };
const IP_ALPHABET = '0123456789.';
let PRINTABLE = '';
for (let c = 32; c < 127; c++) PRINTABLE += String.fromCharCode(c);

function isValidIp(ip) {
  const parts = String(ip).split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

class FraudDetector {
  constructor(rules = RULES) {
    this.rules = rules;
    this.blacklist = new Trie(IP_ALPHABET); // blocked IP ranges, stored as "203.0.113."
    this.signatures = new Trie(PRINTABLE);  // attack patterns searched in the memo
    this.ipStats = new HashTable();         // ip -> { window, requests, flagged, blocked }
    this.graph = new Graph();               // ip <-> account and account <-> account
  }

  blockRange(prefix, label) { this.blacklist.insert(prefix.endsWith('.') ? prefix : prefix + '.', label); }
  addSignature(pattern, label) { this.signatures.insert(pattern.toLowerCase(), label); }

  assess(tx) {
    const r = this.rules, reasons = [];
    let score = 0;
    const add = (points, text, ds) => { score += points; reasons.push({ points, text, ds }); };

    // 1. Trie: is the IP inside a blocked range?  O(L), L = length of the IP
    const range = this.blacklist.matchAt(tx.ip + '.');
    if (range !== null) add(100, `IP is in a blocked range (${range})`, 'Trie');

    // 2. Trie: attack pattern anywhere in the memo?  O(n * m)
    const sig = this.signatures.findIn(tx.memo.toLowerCase());
    if (sig !== null) add(80, `Attack pattern in memo: ${sig}`, 'Trie');

    // 3. Hash table + queue: requests from this IP in the last windowSec seconds
    let s = this.ipStats.get(tx.ip);
    if (s === null) {
      s = { window: new ArrayQueue(8), requests: 0, flagged: 0, blocked: 0 };
      this.ipStats.put(tx.ip, s);
    }
    s.requests++;
    s.window.enqueue(tx.t);
    while (s.window.peek() <= tx.t - r.windowSec) s.window.dequeue();
    if (s.window.size > r.maxPerWindow) add(40, `Burst: ${s.window.size} requests in ${r.windowSec} s from one IP`, 'Queue + Hash table');

    // 4. Graph: how many different accounts has this IP touched?
    this.graph.addEdge(tx.ip, tx.from !== null ? tx.from : tx.to);
    if (tx.from !== null && tx.to !== null) this.graph.addEdge(tx.from, tx.to);
    const linked = this.graph.degree(tx.ip);
    if (linked >= r.maxAccountsPerIp) add(40, `IP linked to ${linked} different accounts`, 'Graph');

    // 5. Simple amount rule
    if (tx.amount >= r.largeAmount) add(20, `Large amount (${r.largeAmount.toLocaleString('en-US')} or more)`, 'Rule');

    const verdict = score >= r.blockAt ? 'BLOCK' : score >= r.flagAt ? 'FLAG' : 'ALLOW';
    if (verdict === 'BLOCK') s.blocked++;
    if (verdict === 'FLAG') s.flagged++;
    return { score, verdict, reasons };
  }
}

class Bank {
  constructor(detector = new FraudDetector()) {
    this.detector = detector;
    this.accounts = new HashTable();   // id -> { id, owner, balance }
    this.pending = new ArrayQueue(8);  // requests waiting, oldest first
    this.history = new LinkedStack();  // applied transactions, newest on top (undo)
    this.done = [];                    // processed log for the screen, newest first
    this.clock = 0;                    // simulated seconds
    this.nextId = 1;
  }

  openAccount(id, owner, balance) { this.accounts.put(id, { id, owner, balance }); }

  // Trust boundary: everything typed in the form is checked here.
  submit(req) {
    const type = String(req.type || '').toUpperCase();
    if (!['DEPOSIT', 'WITHDRAW', 'TRANSFER'].includes(type)) throw new Error('Choose deposit, withdraw or transfer');
    const from = type === 'DEPOSIT' ? null : String(req.from || '').trim().toUpperCase() || null;
    const to = type === 'WITHDRAW' ? null : String(req.to || '').trim().toUpperCase() || null;
    if (type !== 'DEPOSIT' && from === null) throw new Error('Enter the source account');
    if (type !== 'WITHDRAW' && to === null) throw new Error('Enter the target account');
    if (from !== null && from === to) throw new Error('Source and target must be different');
    const amount = Number(req.amount);
    if (!Number.isInteger(amount) || amount <= 0) throw new Error('Amount must be a whole number above 0');
    const ip = String(req.ip || '').trim();
    if (!isValidIp(ip)) throw new Error('IP must look like 88.241.10.5');
    const t = req.t !== undefined ? req.t : (this.clock += 3);
    if (t > this.clock) this.clock = t;
    const tx = {
      id: 'T' + String(this.nextId++).padStart(3, '0'),
      type, from, to, amount, ip, memo: String(req.memo || ''), t, status: 'PENDING', risk: null, error: null,
    };
    this.pending.enqueue(tx);
    return tx;
  }

  /** Takes the oldest request, scores it, then applies it unless it is blocked. */
  processNext() {
    const tx = this.pending.dequeue();
    if (tx === null) return null;
    tx.risk = this.detector.assess(tx);
    if (tx.risk.verdict === 'BLOCK') {
      tx.status = 'BLOCKED';
    } else {
      tx.error = this.move(tx, +1);
      if (tx.error !== null) tx.status = 'FAILED';
      else {
        tx.status = tx.risk.verdict === 'FLAG' ? 'FLAGGED' : 'DONE';
        this.history.push(tx);
      }
    }
    this.done.unshift(tx);
    return tx;
  }

  /** Reverses the most recent applied transaction (LIFO). */
  undoLast() {
    const tx = this.history.pop();
    if (tx === null) return { tx: null, error: 'Nothing to undo' };
    const error = this.move(tx, -1);
    if (error !== null) { this.history.push(tx); return { tx, error }; }
    tx.status = 'UNDONE';
    return { tx, error: null };
  }

  // dir = +1 applies the transaction, dir = -1 reverses it. Returns an error text or null.
  move(tx, dir) {
    const from = tx.from === null ? null : this.accounts.get(tx.from);
    const to = tx.to === null ? null : this.accounts.get(tx.to);
    if ((tx.from !== null && from === null) || (tx.to !== null && to === null)) return 'Unknown account';
    const payer = dir > 0 ? from : to, payee = dir > 0 ? to : from;
    if (payer !== null && payer.balance < tx.amount) return dir > 0 ? 'Insufficient funds' : 'Cannot undo: the money was already spent';
    if (payer !== null) payer.balance -= tx.amount;
    if (payee !== null) payee.balance += tx.amount;
    return null;
  }
}

// ---------- demo data (all names and IPs are made up; attackers use documentation-only IP ranges) ----------

const DEMO_ACCOUNTS = [
  ['ACC-1001', 'Ayse Demir', 12500],
  ['ACC-1002', 'Mehmet Kaya', 4200],
  ['ACC-1003', 'Elif Sahin', 860],
  ['ACC-1004', 'Can Yildiz', 30000],
  ['ACC-1005', 'Zeynep Arslan', 2750],
  ['ACC-1006', 'Omar Haddad', 9100],
];

const DEMO_BLACKLIST = [
  ['203.0.113', 'botnet range from threat feed'],
  ['185.220.101', 'anonymizer exit nodes'],
  ['192.0.2.66', 'reported phishing host'],
];

const DEMO_SIGNATURES = [
  ["' or 1=1", 'SQL injection'],
  ['union select', 'SQL injection'],
  ['drop table', 'SQL injection'],
  ['<script', 'Cross-site scripting'],
  ['javascript:', 'Cross-site scripting'],
  ['../', 'Path traversal'],
  ['${jndi:', 'Log4Shell'],
  ['; rm -rf', 'Command injection'],
];

const SCENARIOS = {
  normal: [
    { type: 'DEPOSIT', to: 'ACC-1001', amount: 2500, ip: '88.241.17.32', memo: 'Salary December' },
    { type: 'TRANSFER', from: 'ACC-1001', to: 'ACC-1003', amount: 300, ip: '88.241.17.32', memo: 'Rent share' },
    { type: 'WITHDRAW', from: 'ACC-1002', amount: 400, ip: '78.172.40.9', memo: 'ATM Kadikoy' },
    { type: 'TRANSFER', from: 'ACC-1004', to: 'ACC-1006', amount: 15000, ip: '95.10.220.4', memo: 'Car down payment' },
    { type: 'DEPOSIT', to: 'ACC-1005', amount: 750, ip: '31.223.8.77', memo: 'Freelance invoice 114' },
    { type: 'TRANSFER', from: 'ACC-1006', to: 'ACC-1002', amount: 120, ip: '46.1.90.15', memo: 'Dinner split' },
  ],
  attack: [
    // one unknown IP tries six accounts in three seconds (credential stuffing)
    { type: 'WITHDRAW', from: 'ACC-1001', amount: 900, ip: '198.51.100.23', memo: 'cash', dt: 0.5 },
    { type: 'WITHDRAW', from: 'ACC-1002', amount: 800, ip: '198.51.100.23', memo: 'cash', dt: 0.5 },
    { type: 'TRANSFER', from: 'ACC-1003', to: 'ACC-1006', amount: 500, ip: '198.51.100.23', memo: 'gift', dt: 0.5 },
    { type: 'WITHDRAW', from: 'ACC-1005', amount: 1200, ip: '198.51.100.23', memo: 'cash', dt: 0.5 },
    { type: 'TRANSFER', from: 'ACC-1004', to: 'ACC-1006', amount: 9500, ip: '198.51.100.23', memo: 'payment', dt: 0.5 },
    { type: 'WITHDRAW', from: 'ACC-1006', amount: 3000, ip: '198.51.100.23', memo: 'cash', dt: 0.5 },
    // known-bad source and injected payloads
    { type: 'TRANSFER', from: 'ACC-1004', to: 'ACC-1002', amount: 5000, ip: '203.0.113.50', memo: 'loan' },
    { type: 'TRANSFER', from: 'ACC-1002', to: 'ACC-1005', amount: 50, ip: '88.241.90.4', memo: "invoice' OR 1=1 --" },
    { type: 'DEPOSIT', to: 'ACC-1003', amount: 10, ip: '78.172.3.3', memo: "<script>alert('pwned')</script>" },
    { type: 'WITHDRAW', from: 'ACC-1001', amount: 50, ip: '185.220.101.7', memo: 'atm' },
  ],
};

function seedDemo(bank) {
  for (const [id, owner, balance] of DEMO_ACCOUNTS) bank.openAccount(id, owner, balance);
  for (const [prefix, label] of DEMO_BLACKLIST) bank.detector.blockRange(prefix, label);
  for (const [pattern, label] of DEMO_SIGNATURES) bank.detector.addSignature(pattern, label);
}

function runScenario(bank, name) {
  const added = [];
  for (const req of SCENARIOS[name]) {
    bank.clock += req.dt !== undefined ? req.dt : 3;
    added.push(bank.submit({ ...req, t: bank.clock }));
  }
  return added;
}

if (typeof module !== 'undefined') {
  module.exports = { RULES, IP_ALPHABET, PRINTABLE, isValidIp, FraudDetector, Bank, DEMO_ACCOUNTS, DEMO_BLACKLIST, DEMO_SIGNATURES, SCENARIOS, seedDemo, runScenario };
}
