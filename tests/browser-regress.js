// Browser regression tests for the 2026-11-28 review (V1-V6, V10, S1, A1, A2, W1, L3, L6), with the installed Chrome.
// Usage: node tests/browser-regress.js [shotDir]   (default: review-2026-11-28/after)
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const OUT = process.argv[2] || path.resolve(__dirname, '..', 'review-2026-11-28', 'after');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, info) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); };

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-reg-'));
  const port = 9800 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 60; i++) { try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); break; } catch (e) { await sleep(150); } }
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(), errors = [];
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value).join(' ')); });
  const send = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr.slice(0, 60) + ': ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); };
  const size = (w, h, m) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!m });
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
  const key = async (k, code, shift) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: code || k, windowsVirtualKeyCode: k === 'Tab' ? 9 : 0, modifiers: shift ? 8 : 0 }); };
  const idle = async () => { for (let i = 0; i < 100; i++) { if (await ev('!!(window.Klondike && !Klondike.state().busy)')) return; await sleep(80); } };
  const load = async (pre) => {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(100);
    await send('Page.navigate', { url: URL }); await sleep(300);
    // the game saves on pagehide; reset storage after that save so each case starts clean
    await ev("addEventListener('pagehide', () => { localStorage.clear(); localStorage.setItem('klondike.seenHelp','true'); " + (pre || '') + " }); 1");
    await send('Page.reload'); await sleep(400); await idle(); await sleep(1300);
  };
  const winNow = () => ev("(() => { const r = Klondike.solve(); for (const m of r.moves) Klondike.doMove(m, { quiet: true }); return Klondike.state().won; })()");
  await send('Runtime.enable'); await send('Page.enable');

  // V1: kings stay inside the table during the win and end where they belong
  for (const [w, h, m] of [[360, 640, 1], [800, 1113, 1], [1366, 768, 0]]) {
    await size(w, h, m); await load();
    await winNow(); await sleep(450);
    const mid = await ev(`(() => { const b = document.getElementById('board').getBoundingClientRect(); return [0,1,2,3].map(s => { const r = document.querySelector('.c[data-c="' + (s*13+12) + '"] .in').getBoundingClientRect(); return Math.round(r.top - b.top); }); })()`);
    await shot('V1-win-kings-' + w + 'x' + h + '.png');
    await sleep(2600);
    const end = await ev(`(() => [0,1,2,3].map(s => { const k = document.querySelector('.c[data-c="' + (s*13+12) + '"]'); const r = k.querySelector('.in').getBoundingClientRect(), sl = document.querySelector('.slot[data-p="f' + s + '"]').getBoundingClientRect(); return Math.round(Math.abs(r.top - sl.top) + Math.abs(r.left - sl.left)); }))()`);
    check(`V1 kings not cut at the table top during the win, ${w}x${h}`, mid.every(t => t >= -1), mid);
    check(`V1 kings back on their foundations after the win, ${w}x${h}`, end.every(d => d <= 1), end);
    // S1: no Restart after a win
    check(`S1 Restart disabled after a win, ${w}x${h}`, await ev("document.getElementById('restartBtn').disabled"));
  }
  // S1 stats: won <= played after wins and new games
  {
    await size(390, 844, 1); await load();
    await winNow(); await sleep(1500);
    await ev("document.getElementById('restartBtn').click(); document.getElementById('restartBtn').click(); 1"); await sleep(500);
    await ev("Klondike.startGame('random')"); await idle(); await sleep(400);
    await winNow(); await sleep(1500);
    const st = await ev("JSON.parse(localStorage.getItem('klondike.stats'))[1]");
    check('S1 stats: 2 wins in 2 games, streak 2', st.played === 2 && st.won === 2 && st.streak === 2, st);
  }
  // V2: landscape header items do not overlap and stay on screen
  for (const [w, h] of [[640, 360], [844, 390], [568, 320], [740, 360], [1366, 768]]) {
    await size(w, h, w < 1000); await load();
    const r = await ev(`(() => {
      const els = [document.querySelector('h1.logo svg'), document.getElementById('dealChip'), ...document.querySelectorAll('.bar .num'), ...[...document.querySelectorAll('header .ib')].filter(e => !e.hidden)];
      const rs = els.map(e => e.getBoundingClientRect());
      let over = 0;
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j]; over += Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); }
      const off = rs.filter(x => x.left < 0 || x.right > innerWidth + .5).length;
      const t = document.getElementById('dealTxt');
      return { over: Math.round(over), off, dealCut: t.scrollWidth > t.clientWidth + 1, cw: Klondike.state().layout.cw };
    })()`);
    check(`V2 header without overlaps, ${w}x${h}`, r.over === 0 && r.off === 0 && !r.dealCut, r);
    await shot('V2-header-' + w + 'x' + h + '.png');
  }
  // V10: bigger cards on short landscape screens (before: 35 px at 568x320, 41 px at 640x360)
  {
    await size(568, 320, 1); await load(); const a = await ev('Klondike.state().layout.cw');
    await size(640, 360, 1); await load(); const b = await ev('Klondike.state().layout.cw');
    check('V10 card width on short landscape 568x320 / 640x360', a >= 44 && b >= 50, [a, b]);
    await shot('V10-landscape-640x360.png');
  }
  // V3: win card buttons fully visible on 640x360 with "New best" badges showing
  {
    await size(640, 360, 1);
    await load("localStorage.setItem('klondike.stats', JSON.stringify({1:{played:3,won:2,bestTime:99999999,bestMoves:9999,streak:1,bestStreak:1},3:{}}));");
    await winNow(); await sleep(1800);
    const r = await ev(`(() => { const out = []; for (const id of ['winNew', 'winDaily']) { const e = document.getElementById(id), b = e.getBoundingClientRect(); out.push(b.bottom <= innerHeight && b.top >= 0 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === e); } return { out, best: !document.getElementById('bestT').hidden }; })()`);
    check('V3 win card buttons visible and clickable at 640x360 with New best', r.out.every(Boolean) && r.best, r);
    await shot('V3-win-card-640x360.png');
    // W1-like: a new deal while the card is up closes it
  }
  // W1: a new deal started right after the last card never gets the old win card
  {
    await size(390, 844, 1); await load();
    await ev("(() => { const r = Klondike.solve(); for (const m of r.moves) Klondike.doMove(m, { quiet: true }); Klondike.startGame('random'); return 1; })()");
    await sleep(2200); await idle();
    check('W1 no win card over a new deal', !(await ev("document.getElementById('winOv').classList.contains('show')")));
  }
  // A2 + A1: dialogs block the game behind them, and Tab stays inside
  {
    await size(390, 844, 1); await load();
    await ev("Klondike.doMove({a:'draw'}); Klondike.doMove({a:'draw'}); 1"); await sleep(300);
    await ev("document.getElementById('helpBtn').click(); 1"); await sleep(200);
    const u = await ev("(() => { const b = document.getElementById('undoBtn').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()");
    await click(u[0], u[1]); await sleep(150); // lands on the dialog backdrop: closes the dialog, no undo
    const m1 = await ev('Klondike.state().moves'), closed = !(await ev("document.getElementById('helpOv').classList.contains('show')"));
    await ev("document.getElementById('helpBtn').click(); 1"); await sleep(200);
    const h = await ev("(() => { const b = document.getElementById('hintBtn').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()");
    const under = await ev(`document.elementFromPoint(${h[0]}, ${h[1]}).closest('.overlay') !== null`);
    await ev("document.getElementById('helpClose').focus(); 1");
    await key('u', 'KeyU'); await key('h', 'KeyH'); await key('n', 'KeyN');
    const moves = await ev('Klondike.state().moves');
    check('A2 controls behind a dialog are covered; clicks and keys do nothing', m1 === 2 && closed && under && moves === 2 && !(await ev("document.querySelector('.c.hint') !== null || document.getElementById('newOv').classList.contains('show')")), { m1, closed, under, moves });
    await ev("document.getElementById('helpClose').focus(); 1");
    let inside = true;
    for (let i = 0; i < 8; i++) { await key('Tab', 'Tab', i >= 5); inside = inside && await ev("document.getElementById('helpOv').contains(document.activeElement)"); }
    check('A1 Tab and Shift+Tab stay inside the dialog', inside);
    await shot('A1-help-dialog-390x844.png');
  }
  // L6: after a reload the clock waits for the first move
  {
    await size(390, 844, 1); await load();
    await ev("Klondike.doMove({a:'draw'}); 1"); await sleep(1500);
    await send('Page.reload'); await sleep(800); await idle();
    const t1 = await ev('Klondike.state().time'); await sleep(1500); const t2 = await ev('Klondike.state().time');
    check('L6 timer paused after reload until the first move', t2 === t1, [t1, t2]);
  }
  // L3: fast stock clicks all draw
  {
    await size(390, 844, 1); await load();
    const s = await ev("(() => { const b = document.querySelector('.slot.s').getBoundingClientRect(); return [b.left + 10, b.top + 10]; })()");
    const m0 = await ev('Klondike.state().moves');
    for (let i = 0; i < 6; i++) await click(s[0], s[1]);
    await sleep(300);
    const m1 = await ev('Klondike.state().moves');
    check('L3 six fast stock clicks give six draws', m1 - m0 === 6, { before: m0, after: m1 });
  }
  // V4, V5, V6 shots
  for (const [w, h] of [[360, 640], [390, 844], [412, 915]]) { await size(w, h, 1); await load("localStorage.setItem('klondike.cur','x');");
    await ev("Klondike.startGame('num', 9999999)"); await idle(); await sleep(300);
    const cut = await ev("(() => { const t = document.getElementById('dealTxt'); return t.scrollWidth > t.clientWidth + 1; })()");
    check('V4 7-digit deal number not cut at ' + w + 'x' + h, !cut); if (w === 360) await shot('V4-header-360x640.png'); }
  { await size(320, 568, 1); await load(); await shot('V4-header-320x568.png');
    const cut = await ev("(() => { const t = document.getElementById('dealTxt'); return t.scrollWidth > t.clientWidth + 1; })()");
    check('V4 deal number not cut at 320x568', !cut); }
  { await size(360, 640, 1); await load(); await ev("document.getElementById('setBtn').click(); 1"); await sleep(200);
    const wrap = await ev("[...document.querySelectorAll('.seg button')].some(b => b.getBoundingClientRect().height > 34)");
    check('V5 draw buttons on one line at 360 px', !wrap); await shot('V5-settings-360x640.png'); }
  { await size(1366, 768, 0); await load(); await ev("Klondike.hint(); 1"); await sleep(300);
    const r = await ev("(() => { const t = document.getElementById('toast').getBoundingClientRect(); let hit = 0; for (const e of document.querySelectorAll('.c.hint, .c.tgt, .slot.tgt')) { const c = e.getBoundingClientRect(); if (Math.min(c.right, t.right) > Math.max(c.left, t.left) && Math.min(c.bottom, t.bottom) > Math.max(c.top, t.top)) hit++; } return hit; })()");
    check('V6 hint toast does not cover the hinted cards (1366x768)', r === 0, r); await shot('V6-hint-toast-1366x768.png'); }
  { await size(360, 640, 1); await load();
    const r = await ev(`(() => { const bad = []; for (const e of [...document.querySelectorAll('header .ib, #dealChip, .controls button')].filter(e => !e.hidden)) { const b = e.getBoundingClientRect(); const pts = e.id === 'dealChip' ? [[b.left + b.width / 2, b.bottom + 3]] : [[b.left + b.width / 2, b.top - 3]]; for (const [x, y] of pts) { const h = document.elementFromPoint(x, y); if (!h || !e.contains(h)) bad.push((e.id || e.className) + '@' + Math.round(y) + ':' + (h ? (h.id || h.className || h.tagName) : 'none')); } } return bad; })()`);
    check('V7 buttons answer taps 3 px outside their visible edge (the side away from neighbours) (360x640)', r.length === 0, r); }
  check('no console errors', errors.length === 0, errors);
  console.log('\n' + pass + ' passed, ' + fail + ' failed. Shots: ' + OUT);
  ws.close(); chrome.kill();
  setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(fail ? 1 : 0); }, 300);
})().catch(e => { console.error(e); process.exit(1); });
