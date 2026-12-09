/* SecureBank - click-through test of the real page.
   Runs only when the address ends in ?test (index.html?test). It presses the same buttons a person would,
   checks what the screen shows, then lists PASS/FAIL in a box at the bottom right and in the tab title. */
'use strict';

(function () {
  if (!new URLSearchParams(location.search).has('test')) return;

  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail: String(detail) });
  const $$ = (sel) => document.querySelectorAll(sel);
  const txt = (sel) => document.querySelector(sel).textContent.trim();
  const click = (sel) => document.querySelector(sel).click();
  const set = (sel, value) => {
    const el = document.querySelector(sel);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const submit = () => document.querySelector('#req-form').requestSubmit();
  const balance = (id) => {
    const row = [...$$('#accounts tr')].find((tr) => tr.cells[0].textContent === id);
    return row ? row.cells[3].textContent : 'missing';
  };
  const stat = (label) => [...$$('#stats .stat')].find((s) => s.querySelector('span').textContent === label).querySelector('b').textContent;

  try {
    click('#sc-reset');
    check('Page loads with 6 demo accounts', $$('#accounts tr').length === 6);
    check('Queue starts empty', /size=0/.test(txt('#q-info')), txt('#q-info'));

    // the form is the trust boundary: bad input must not reach the queue
    set('#f-type', 'TRANSFER'); set('#f-from', 'ACC-1001'); set('#f-to', 'ACC-1002');
    set('#f-amount', '250'); set('#f-ip', '999.1.1.1'); set('#f-memo', 'Books');
    submit();
    check('Form rejects a bad IP', /IP must look like/.test(txt('#form-error')) && /size=0/.test(txt('#q-info')), txt('#form-error'));
    set('#f-ip', '88.241.17.32'); set('#f-amount', '-5');
    submit();
    // the browser's own min="1" check or our engine check must stop it; either way nothing is queued
    check('Form rejects a negative amount', /size=0/.test(txt('#q-info'))
      && (!document.querySelector('#f-amount').checkValidity() || /whole number above 0/.test(txt('#form-error'))), txt('#q-info'));

    set('#f-amount', '250');
    submit();
    check('Valid request goes into the queue', /size=1/.test(txt('#q-info')) && txt('#form-error') === '', txt('#q-info'));
    click('#b-next');
    check('Process next applies the transfer', balance('ACC-1001') === '12,250 TRY' && balance('ACC-1002') === '4,450 TRY',
      `${balance('ACC-1001')} / ${balance('ACC-1002')}`);
    check('Decision card shows ALLOW', /ALLOW/.test(txt('#decision')));
    check('Transaction is on the history stack', $$('#stack .item').length === 1);
    click('#b-undo');
    check('Undo restores both balances', balance('ACC-1001') === '12,500 TRY' && balance('ACC-1002') === '4,200 TRY',
      `${balance('ACC-1001')} / ${balance('ACC-1002')}`);
    check('Undo on an empty stack is refused', (click('#b-undo'), /Nothing to undo/.test(txt('#undo-msg'))), txt('#undo-msg'));

    // whatever a user types is shown as text, never run as HTML
    set('#f-memo', '<img src=x onerror="window.__xss=1">');
    submit(); click('#b-next');
    check('Memo is escaped, not run as HTML', !document.querySelector('#done img, #stack img, #decision img') && !window.__xss);

    click('#sc-reset');
    click('#sc-normal');
    check('Normal day puts 6 requests in the queue', /size=6/.test(txt('#q-info')), txt('#q-info'));
    click('#b-all');
    check('Normal day: 6 processed, 0 flagged, 0 blocked',
      stat('Processed') === '6' && stat('Flagged') === '0' && stat('Blocked') === '0');

    click('#sc-attack');
    check('Attack wave: queue grows from 8 to 16 slots', $$('#slots .slot').length === 16 && /size=10/.test(txt('#q-info')),
      `${$$('#slots .slot').length} slots, ${txt('#q-info')}`);
    click('#b-next'); click('#b-next'); click('#b-next');
    check('3rd attack request is FLAGGED (IP on 3 accounts)', /FLAG/.test(txt('#decision')) && /3 different accounts/.test(txt('#decision')));
    click('#b-next'); click('#b-next'); click('#b-next');
    check('6th attack request is BLOCKED (burst + 6 accounts)', /BLOCK/.test(txt('#decision')) && /Burst/.test(txt('#decision')));
    click('#b-all');
    check('Attack wave total: 3 flagged, 5 blocked', stat('Flagged') === '3' && stat('Blocked') === '5',
      `flagged ${stat('Flagged')}, blocked ${stat('Blocked')}`);
    check('Alerts list shows all 8', $$('#alerts .item').length === 8, $$('#alerts .item').length);
    click('#b-undo');
    check('Undo reverses the flagged 9,500 TRY transfer', /9,500 TRY/.test(txt('#undo-msg')), txt('#undo-msg'));

    click('nav button[data-tab="map"]');
    check('Threat map tab opens', document.querySelector('#tab-map').classList.contains('active'));
    document.querySelector('#graph .node[data-id="198.51.100.23"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    check('BFS from the attacker reaches 16 nodes', /reached 16 nodes/.test(txt('#bfs-msg')), txt('#bfs-msg'));
    set('#trie-ip', '203.0.113.50');
    check('Trie blocks 203.0.113.50', /BLOCKED/.test(txt('#trie-msg')), txt('#trie-msg'));
    set('#trie-ip', '8.8.8.8');
    check('Trie lets 8.8.8.8 through', /CLEAN/.test(txt('#trie-msg')), txt('#trie-msg'));
    set('#sig-text', '<script>alert(1)</script>');
    check('Scanner finds cross-site scripting', /Cross-site scripting/.test(txt('#sig-msg')), txt('#sig-msg'));
    set('#sig-text', 'Rent for December');
    check('Scanner passes normal text', /CLEAN/.test(txt('#sig-msg')), txt('#sig-msg'));

    click('nav button[data-tab="ds"]');
    check('Structures tab shows 16 account buckets', $$('#acct-buckets .bucket').length === 16);
  } catch (err) {
    check('Test run finished without a crash', false, err.message);
  }

  const passed = results.filter((r) => r.ok).length, allOk = passed === results.length;
  document.title = `UI TESTS ${allOk ? 'PASSED' : 'FAILED'} ${passed}/${results.length}`;
  const box = document.createElement('div');
  box.id = 'uitest-report';
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10;width:440px;max-height:75vh;overflow:auto;'
    + 'background:#121a2e;border:1px solid #26324d;border-radius:12px;padding:12px 16px;font:13px/1.6 system-ui;'
    + 'box-shadow:0 10px 30px rgba(0,0,0,.5)';
  box.innerHTML = `<b style="font-size:15px;color:${allOk ? 'var(--ok)' : 'var(--block)'}">${document.title}</b>`
    + results.map((r) => `<div><span style="color:${r.ok ? 'var(--ok)' : 'var(--block)'}">${r.ok ? '&#10003;' : '&#10007;'}</span> `
      + `${esc(r.name)}${r.ok ? '' : ` <small style="color:var(--muted)">${esc(r.detail)}</small>`}</div>`).join('')
    + '<div style="color:var(--muted);margin-top:6px">Reload without ?test for a clean app.</div>';
  document.body.appendChild(box);
  console.log(document.title);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' :: ' + r.detail}`);
})();
