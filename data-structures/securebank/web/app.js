/* SecureBank - screen code. All logic lives in ds.js / engine.js; this file only draws. */
'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => n.toLocaleString('en-US') + ' TRY';
const VERDICT_COLOR = { ALLOW: 'var(--ok)', FLAG: 'var(--flag)', BLOCK: 'var(--block)' };

let bank, last = null, bfs = null;

function reset() {
  bank = new Bank();
  seedDemo(bank);
  last = null; bfs = null;
  $('#undo-msg').textContent = '';
  render();
}

function txLine(tx) {
  const path = tx.type === 'DEPOSIT' ? `to ${tx.to}` : tx.type === 'WITHDRAW' ? `from ${tx.from}` : `${tx.from} to ${tx.to}`;
  return `${tx.type.toLowerCase()} ${money(tx.amount)}, ${path}`;
}

function itemHtml(tx, extra = '') {
  return `<div class="item"><div class="top"><b class="mono">${tx.id}</b><span class="verdict v-${tx.status}">${tx.status}</span></div>
    <span>${esc(txLine(tx))}</span><small class="mono">${esc(tx.ip)} &middot; t=${tx.t}s${tx.memo ? ' &middot; "' + esc(tx.memo) + '"' : ''}</small>${extra}</div>`;
}

// ---------- operations tab ----------

function renderStats() {
  const done = bank.done;
  const count = (s) => done.filter((t) => t.status === s).length;
  const stats = [
    ['Accounts', bank.accounts.size], ['Queued', bank.pending.size], ['Processed', done.length],
    ['Flagged', count('FLAGGED')], ['Blocked', count('BLOCKED')], ['Clock', bank.clock + ' s'],
  ];
  $('#stats').innerHTML = stats.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('');
}

function renderQueue() {
  const q = bank.pending, cap = q.capacity, rear = (q.front + q.size - 1 + cap) % cap;
  let html = '';
  for (let i = 0; i < cap; i++) {
    const tx = q.items[i], ptr = [];
    if (q.size && i === q.front) ptr.push('front');
    if (q.size && i === rear) ptr.push('rear');
    html += `<div class="slot ${tx ? 'full' : ''}"><span class="idx">${i}</span>${tx ? `<b>${tx.id}</b><small>${tx.type.slice(0, 3)} ${tx.amount}</small>` : '<small>empty</small>'}<span class="ptr">${ptr.join(' / ')}</span></div>`;
  }
  $('#slots').innerHTML = html;
  $('#q-info').textContent = `front=${q.front}  rear=${q.size ? rear : '-'}  size=${q.size}  capacity=${cap}`;
}

function renderDecision() {
  const el = $('#decision');
  if (last === null) {
    el.innerHTML = '<h2>Last decision</h2><p class="sub">Process a request to see how the detector scored it.</p>';
    return;
  }
  const r = last.risk;
  el.innerHTML = `<div class="row" style="justify-content:space-between"><h2>Last decision: <span class="mono">${last.id}</span></h2><span class="verdict v-${r.verdict}">${r.verdict}</span></div>
    <p class="sub">${esc(txLine(last))} from <span class="mono">${esc(last.ip)}</span></p>
    <div class="row" style="justify-content:space-between"><span>Risk score</span><b class="mono">${r.score}</b></div>
    <div class="meter"><i style="width:${Math.min(r.score, 100)}%;background:${VERDICT_COLOR[r.verdict]}"></i></div>
    ${r.reasons.length ? `<ul class="reasons">${r.reasons.map((x) => `<li><span class="pts">+${x.points}</span><span>${esc(x.text)}</span><span class="tag">${esc(x.ds)}</span></li>`).join('')}</ul>` : '<p class="sub">No rule fired.</p>'}
    <p class="sub" style="margin-top:10px">Result: <span class="verdict v-${last.status}">${last.status}</span>${last.error ? ' ' + esc(last.error) : ''}</p>`;
}

function renderLists() {
  const stack = bank.history.toArray();
  $('#stack').innerHTML = stack.length
    ? stack.map((tx, i) => itemHtml(tx, i === 0 ? '<small style="color:var(--info)">top: next to undo</small>' : '')).join('')
    : '<div class="empty">Empty. Applied transactions land here.</div>';
  const alerts = bank.done.filter((t) => t.status === 'BLOCKED' || t.status === 'FLAGGED');
  $('#alerts').innerHTML = alerts.length
    ? alerts.map((tx) => itemHtml(tx, `<small style="color:${VERDICT_COLOR[tx.risk.verdict]}">${esc(tx.risk.reasons.map((r) => r.text).join('; '))}</small>`)).join('')
    : '<div class="empty">No alerts yet.</div>';
  $('#done').innerHTML = bank.done.length ? bank.done.slice(0, 30).map((tx) => itemHtml(tx)).join('') : '<div class="empty">Nothing processed yet.</div>';
  const ids = bank.accounts.keys().sort();
  $('#accounts').innerHTML = ids.map((id) => {
    const a = bank.accounts.get(id);
    return `<tr><td class="mono">${esc(a.id)}</td><td>${esc(a.owner)}</td><td class="num mono">${bank.accounts.hash(id)}</td><td class="num">${money(a.balance)}</td></tr>`;
  }).join('');
  $('#acct-list').innerHTML = ids.map((id) => `<option value="${esc(id)}">`).join('');
}

// ---------- threat map tab ----------

function ipStatus(ip) {
  const s = bank.detector.ipStats.get(ip);
  if (bank.detector.blacklist.matchAt(ip + '.') !== null) return 'block';
  if (s !== null && s.blocked > 0) return 'block';
  if (s !== null && s.flagged > 0) return 'flag';
  return 'ok';
}

function renderGraph() {
  const g = bank.detector.graph, verts = g.adj.keys();
  if (verts.length === 0) {
    $('#graph').innerHTML = '<div class="empty">No traffic yet. Run a scenario and process it.</div>';
    $('#bfs-msg').textContent = '';
    return;
  }
  const ips = verts.filter(isValidIp).sort(), accts = verts.filter((v) => !isValidIp(v)).sort();
  const rowH = 34, H = Math.max(ips.length, accts.length) * rowH + 30, W = 900, xIp = 230, xAc = 520, pillW = 210;
  const pos = {};
  ips.forEach((v, i) => { pos[v] = { x: xIp, y: (H - ips.length * rowH) / 2 + rowH / 2 + i * rowH }; });
  accts.forEach((v, i) => { pos[v] = { x: xAc, y: (H - accts.length * rowH) / 2 + rowH / 2 + i * rowH }; });
  const order = {};
  if (bfs) bfs.order.forEach((v, i) => { order[v] = i; });
  const lit = (v) => !bfs || order[v] !== undefined;

  let edges = '', nodes = '';
  for (const u of verts) {
    for (const v of g.neighbors(u)) {
      if (u > v) continue; // each undirected edge once
      const a = pos[u], b = pos[v], on = lit(u) && lit(v), op = bfs ? (on ? 0.95 : 0.08) : 0.45;
      if (isValidIp(u) || isValidIp(v)) {
        const col = ipStatus(isValidIp(u) ? u : v);
        edges += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="var(--${col === 'ok' ? 'muted' : col})" stroke-width="${on && bfs ? 2 : 1.3}" opacity="${op}"/>`;
      } else {
        const k = Math.min(150, 24 + Math.abs(b.y - a.y) * 0.35), x = xAc + pillW; // transfers leave from the pill's right edge
        edges += `<path d="M${x},${a.y} C${x + k},${a.y} ${x + k},${b.y} ${x},${b.y}" fill="none" stroke="#a78bfa" stroke-dasharray="5 4" stroke-width="1.6" opacity="${op}"/>`;
      }
    }
  }
  for (const v of verts) {
    const p = pos[v], ip = isValidIp(v), start = bfs && v === bfs.start;
    const acct = ip ? null : bank.accounts.get(v);
    const badge = bfs && order[v] !== undefined
      ? `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" style="font-size:10px;font-weight:700;fill:#08111f">${order[v]}</text>` : '';
    const shape = ip
      ? `<text x="${p.x - 16}" y="${p.y + 4}" text-anchor="end">${esc(v)}</text>`
      : `<rect x="${p.x}" y="${p.y - 12}" width="${pillW}" height="24" rx="12" fill="var(--panel2)" stroke="var(--info)" stroke-width="${start ? 2.5 : 1}"/>
         <text x="${p.x + 18}" y="${p.y + 4}">${esc(v)} <tspan fill="var(--muted)">${esc(acct ? acct.owner : 'unknown')}</tspan></text>`;
    const dot = `<circle cx="${p.x}" cy="${p.y}" r="${start ? 12 : 10}" fill="${ip ? `var(--${ipStatus(v)})` : 'var(--info)'}" stroke="${start ? '#fff' : 'var(--panel)'}" stroke-width="2"/>`;
    nodes += `<g class="node" data-id="${esc(v)}" opacity="${lit(v) ? 1 : 0.25}">${shape}${dot}${badge}</g>`;
  }
  $('#graph').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Graph of IP addresses and accounts">
    <text x="${xIp}" y="14" text-anchor="middle" style="fill:var(--muted);font-size:11px">IP ADDRESSES</text>
    <text x="${xAc + pillW / 2}" y="14" text-anchor="middle" style="fill:var(--muted);font-size:11px">ACCOUNTS</text>${edges}${nodes}</svg>`;
  if (bfs) {
    const a = bfs.order.filter((v) => !isValidIp(v)).length, i = bfs.order.length - a;
    $('#bfs-msg').innerHTML = `BFS from <b class="mono">${esc(bfs.start)}</b> reached ${bfs.order.length} nodes (${a} accounts, ${i} IPs). Numbers show visit order. <button class="btn" id="b-clear-bfs">Clear</button>`;
  } else {
    $('#bfs-msg').textContent = `${verts.length} vertices, ${g.edges} edges.`;
  }
}

function trieWalk(trie, text) { // same walk as Trie.matchAt, but keeps the step count for drawing
  let n = trie.root;
  for (let i = 0; i < text.length; i++) {
    const c = trie.slot(text.charCodeAt(i));
    n = c < 0 ? null : n.next[c];
    if (n === null) return { steps: i, label: null, stopped: true };
    if (n.label !== null) return { steps: i + 1, label: n.label };
  }
  return { steps: text.length, label: null };
}

function renderTrieCheck() {
  const ip = $('#trie-ip').value.trim(), text = ip + '.';
  const w = trieWalk(bank.detector.blacklist, text);
  const head = esc(text.slice(0, w.steps)), stop = esc(text.slice(w.steps, w.steps + 1)), rest = esc(text.slice(w.steps + 1));
  $('#trie-trace').innerHTML = w.label !== null
    ? `<span class="hit">${head}</span><span class="rest">${stop}${rest}</span>`
    : `<span>${head}</span><span class="stop">${stop}</span><span class="rest">${rest}</span>`;
  $('#trie-msg').innerHTML = !isValidIp(ip) ? 'Not a valid IPv4 address.'
    : w.label !== null ? `<span class="verdict v-BLOCK">BLOCKED</span> matched rule "${esc(w.label)}" after ${w.steps} steps.`
    : `<span class="verdict v-ALLOW">CLEAN</span> path ended after ${w.steps} steps; no blocked range contains this IP.`;
}

function renderSigCheck() {
  const text = $('#sig-text').value.toLowerCase(), trie = bank.detector.signatures;
  for (let s = 0; s < text.length; s++) {
    const hit = trie.matchAt(text, s);
    if (hit !== null) { $('#sig-msg').innerHTML = `<span class="verdict v-BLOCK">${esc(hit)}</span> found at position ${s}.`; return; }
  }
  $('#sig-msg').innerHTML = '<span class="verdict v-ALLOW">CLEAN</span> no attack pattern in this text.';
}

function renderIps() {
  const ips = bank.detector.ipStats.keys().sort();
  $('#ips').innerHTML = ips.length ? ips.map((ip) => {
    const s = bank.detector.ipStats.get(ip), st = ipStatus(ip);
    const label = st === 'block' ? 'BLOCKED' : st === 'flag' ? 'FLAGGED' : 'DONE';
    return `<tr><td class="mono">${esc(ip)}</td><td class="num">${s.requests}</td><td class="num">${bank.detector.graph.degree(ip)}</td><td><span class="verdict v-${label}">${st === 'ok' ? 'clean' : label.toLowerCase()}</span></td></tr>`;
  }).join('') : '<tr><td colspan="4" class="empty">No traffic yet.</td></tr>';
}

// ---------- structures tab ----------

function bucketsHtml(ht, fmt) {
  return ht.buckets.map((head, i) => {
    let chips = '';
    for (let e = head; e !== null; e = e.next) chips += `<span class="arrow">&rarr;</span><span class="chip">${esc(fmt(e))}</span>`;
    return `<div class="bucket"><span class="i">[${i}]</span>${chips || '<span class="arrow">null</span>'}</div>`;
  }).join('');
}

function htInfo(ht) {
  let longest = 0;
  for (const head of ht.buckets) { let n = 0; for (let e = head; e !== null; e = e.next) n++; longest = Math.max(longest, n); }
  return `size ${ht.size}, capacity ${ht.buckets.length}, load factor ${(ht.size / ht.buckets.length).toFixed(2)}, longest chain ${longest}, resized ${ht.resizes} times`;
}

function renderStructures() {
  $('#acct-ht-info').textContent = htInfo(bank.accounts);
  $('#acct-buckets').innerHTML = bucketsHtml(bank.accounts, (e) => `${e.key}: ${e.value.balance}`);
  $('#ip-ht-info').textContent = htInfo(bank.detector.ipStats);
  $('#ip-buckets').innerHTML = bucketsHtml(bank.detector.ipStats, (e) => `${e.key} (${e.value.window.size} in window)`);
  const d = bank.detector;
  $('#trie-info').innerHTML = `
    <p class="sub">IP blacklist: ${d.blacklist.words} ranges, ${d.blacklist.nodes} nodes, alphabet "0123456789." (11 children per node)</p>
    <div class="buckets">${DEMO_BLACKLIST.map(([p, l]) => `<div class="bucket"><span class="chip">${esc(p.split('.').length === 4 ? p : p + '.*')}</span><span class="arrow">${esc(l)}</span></div>`).join('')}</div>
    <p class="sub" style="margin-top:14px">Attack patterns: ${d.signatures.words} patterns, ${d.signatures.nodes} nodes, printable ASCII (95 children per node)</p>
    <div class="buckets">${DEMO_SIGNATURES.map(([p, l]) => `<div class="bucket"><span class="chip">${esc(p)}</span><span class="arrow">${esc(l)}</span></div>`).join('')}</div>`;
}

// ---------- performance tab ----------

function benchTable(rows, fastName) {
  const max = Math.max(...rows.map((r) => r.slow));
  const bar = (v, col) => `<div class="bar" style="width:${Math.max(0.4, (v / max) * 100)}%;background:${col}"></div>`;
  return `<table><thead><tr><th class="num">N</th><th>Linear scan</th><th>${fastName}</th><th class="num">Faster</th></tr></thead><tbody>${rows.map((r) => `
    <tr><td class="num">${r.n.toLocaleString('en-US')}</td>
    <td>${bar(r.slow, 'var(--block)')}<small class="mono">${r.slow.toFixed(2)} &micro;s</small></td>
    <td>${bar(r.fast, 'var(--ok)')}<small class="mono">${r.fast.toFixed(3)} &micro;s</small></td>
    <td class="num"><b>${r.fast > 0 ? Math.round(r.slow / r.fast).toLocaleString('en-US') + '&times;' : 'n/a'}</b></td></tr>`).join('')}</tbody></table>`;
}

function runBench() {
  $('#bench-msg').textContent = 'Running, this takes a few seconds...';
  setTimeout(() => {
    $('#bench-acct').innerHTML = benchTable([1000, 10000, 100000].map(benchAccounts), 'Hash table');
    $('#bench-trie').innerHTML = benchTable([1000, 10000, 50000].map(benchBlacklist), 'Trie');
    $('#bench-msg').textContent = 'Time per lookup in microseconds. Linear grows with N; ours stays flat.';
  }, 30);
}

// ---------- wiring ----------

function render() {
  renderStats(); renderQueue(); renderDecision(); renderLists();
  renderGraph(); renderIps(); renderTrieCheck(); renderSigCheck(); renderStructures();
}

function showTab(name) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
}

function syncFormFields() {
  const type = $('#f-type').value;
  $('#f-from').disabled = type === 'DEPOSIT';
  $('#f-to').disabled = type === 'WITHDRAW';
}

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('#f-type').addEventListener('change', syncFormFields);
$('#req-form').addEventListener('submit', (e) => {
  e.preventDefault();
  try {
    const f = new FormData(e.target);
    bank.submit({ type: $('#f-type').value, from: f.get('from'), to: f.get('to'), amount: f.get('amount'), ip: f.get('ip'), memo: f.get('memo') });
    $('#form-error').textContent = '';
  } catch (err) {
    $('#form-error').textContent = err.message;
  }
  render();
});
$('#sc-normal').addEventListener('click', () => { runScenario(bank, 'normal'); render(); });
$('#sc-attack').addEventListener('click', () => { runScenario(bank, 'attack'); render(); });
$('#sc-reset').addEventListener('click', reset);
$('#b-next').addEventListener('click', () => { last = bank.processNext() || last; render(); });
$('#b-all').addEventListener('click', () => { for (let t; (t = bank.processNext()) !== null;) last = t; render(); });
$('#b-undo').addEventListener('click', () => {
  const r = bank.undoLast();
  $('#undo-msg').textContent = r.error ? r.error : `Undid ${r.tx.id}: ${txLine(r.tx)}. Balances restored.`;
  render();
});
$('#graph').addEventListener('click', (e) => {
  const node = e.target.closest('.node');
  if (!node) return;
  bfs = { start: node.dataset.id, order: bank.detector.graph.bfs(node.dataset.id) };
  renderGraph();
});
$('#bfs-msg').addEventListener('click', (e) => { if (e.target.id === 'b-clear-bfs') { bfs = null; renderGraph(); } });
$('#trie-ip').addEventListener('input', renderTrieCheck);
$('#sig-text').addEventListener('input', renderSigCheck);
$('#b-bench').addEventListener('click', runBench);

reset();
syncFormFields();

// Backup for the live demo: index.html?demo=6&tab=map&bfs=198.51.100.23 jumps straight to a prepared state.
const params = new URLSearchParams(location.search);
if (params.has('demo')) {
  runScenario(bank, 'normal');
  while (bank.processNext() !== null);
  runScenario(bank, 'attack');
  const n = Number(params.get('demo')) || Infinity;
  for (let i = 0, t; i < n && (t = bank.processNext()) !== null; i++) last = t;
  if (params.has('bfs')) bfs = { start: params.get('bfs'), order: bank.detector.graph.bfs(params.get('bfs')) };
  render();
}
if (params.has('tab')) showTab(params.get('tab'));
if (params.has('bench')) runBench();
