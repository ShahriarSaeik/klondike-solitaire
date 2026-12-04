// Headless browser check with the locally installed Google Chrome (DevTools protocol over node's WebSocket).
// Loads index.html at several screen sizes, records console errors, network requests and layout facts,
// saves screenshots, and plays a deal to a win through the page's own move function.
// Usage: node tests/browser-check.js [outDir]
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const file = 'file://' + path.resolve(__dirname, '..', 'index.html');
const out = process.argv[2] || path.join(os.tmpdir(), 'klondike-shots');
fs.mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-prof-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  let ver;
  for (let i = 0; i < 50; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); break; } catch (e) { await sleep(150); } }
  const pageWs = ver.find(t => t.type === 'page').webSocketDebuggerUrl;
  const ws = new WebSocket(pageWs);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const events = [];
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else events.push(m); });
  const send = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const evalJs = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result.result.value; };
  await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
  const report = { sizes: [], errors: [], network: [] };
  const sizes = [[360, 640, 'phone-360x640', true], [390, 844, 'phone-390x844', true], [768, 1024, 'tablet-768x1024', true], [1366, 768, 'desktop-1366x768', false], [640, 360, 'phone-landscape-640x360', true], [1920, 1080, 'desktop-1920x1080', false]];
  let first = true;
  for (const [w, h, name, mobile] of sizes) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
    if (first) { await send('Page.navigate', { url: file }); first = false; await sleep(1500); await evalJs("document.getElementById('helpClose').click()"); }
    else { await send('Page.reload'); await sleep(1200); }
    await sleep(900);
    const facts = await evalJs(`(() => {
      const de = document.documentElement, b = document.getElementById('board').getBoundingClientRect();
      const cards = [...document.querySelectorAll('.c')].map(e => e.getBoundingClientRect());
      const outside = cards.filter(r => r.right > b.right + 1 || r.bottom > b.bottom + 1 || r.left < b.left - 1).length;
      const ctr = document.querySelector('.controls').getBoundingClientRect();
      return { scrollW: de.scrollWidth, scrollH: de.scrollHeight, vw: innerWidth, vh: innerHeight, card: Klondike.state().layout, cardsOutsideBoard: outside, controlsBottom: Math.round(ctr.bottom), state: Klondike.state().seed };
    })()`);
    facts.name = name; facts.pageScroll = facts.scrollW > facts.vw || facts.scrollH > facts.vh;
    report.sizes.push(facts);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(shot.result.data, 'base64'));
  }
  // a long column, compressed: play the solver to the point of most cards in one column? Instead: check the help card scrolls on a short screen
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 2, mobile: true });
  await send('Page.reload'); await sleep(1500);
  await evalJs("document.getElementById('helpBtn').click()");
  await sleep(200);
  report.help = await evalJs("(() => { const s = document.getElementById('helpBody'); const sh = document.querySelector('#helpOv .sheet').getBoundingClientRect(); return { scrolls: s.scrollHeight > s.clientHeight, sheetFits: sh.bottom <= innerHeight && sh.top >= 0 }; })()");
  fs.writeFileSync(path.join(out, 'help-360.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  await evalJs("document.getElementById('helpClose').click()");
  // play to a win with the solver's moves through the page's own doMove
  report.play = await evalJs(`(async () => {
    const s0 = Klondike.state();
    const r = Klondike.solve();
    if (!r.ok) return { ok: false, seed: s0.seed, winnable: s0.winnable };
    let applied = 0;
    for (const m of r.moves) { if (!Klondike.doMove(m, { quiet: true })) return { ok: false, failedAt: applied, m }; applied++; }
    await new Promise(r => setTimeout(r, 1400));
    return { ok: true, seed: s0.seed, winnable: s0.winnable, moves: applied, won: Klondike.state().won, winCard: document.getElementById('winOv').classList.contains('show') };
  })()`);
  fs.writeFileSync(path.join(out, 'win-360.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  // undo, restart and a reload restore
  report.restore = await evalJs(`(async () => {
    document.getElementById('winNew').click();
    await new Promise(r => setTimeout(r, 1500));
    const s = Klondike.state();
    Klondike.doMove({ a: 'draw' }); Klondike.doMove({ a: 'draw' });
    const a = Klondike.state();
    Klondike.undo();
    const b = Klondike.state();
    return { seed: s.seed, movesAfter2: a.moves, movesAfterUndo: b.moves, undoLeft: b.undo, pos: b.pos };
  })()`);
  await send('Page.reload'); await sleep(1500);
  const after = await evalJs('Klondike.state()');
  report.restore.reloadSame = after.pos === report.restore.pos && after.seed === report.restore.seed;
  // drag test: drag the waste or a column card with synthetic pointer events (mouse)
  report.drag = await evalJs(`(async () => {
    const st = Klondike.state();
    // find any legal tableau->tableau or waste move from the solver's first non-draw move
    const r = Klondike.solve(); if (!r.ok) return { skipped: 'no solution' };
    let k = 0; while (k < r.moves.length && r.moves[k].a === 'draw') { Klondike.doMove(r.moves[k]); k++; }
    const m = r.moves[k]; if (!m) return { skipped: 'none' };
    await new Promise(r => setTimeout(r, 400));
    const P = window.__pos = (pid) => pid;
    // the card to drag
    const enc = Klondike.state().pos;
    let card = -1;
    for (let c = 0; c < 52; c++) { const l = Klondike.loc(c); if (l[0] === m.src) { if (m.src === 'w' || m.src[0] === 'f') { if (card < 0 || l[1] > Klondike.loc(card)[1]) card = c; } } }
    if (m.src[0] === 't') { let best = -1; for (let c = 0; c < 52; c++) { const l = Klondike.loc(c); if (l[0] === m.src && (best < 0 || l[1] > Klondike.loc(best)[1])) best = c; } const top = Klondike.loc(best)[1]; for (let c = 0; c < 52; c++) { const l = Klondike.loc(c); if (l[0] === m.src && l[1] === top - m.n + 1) card = c; } }
    const from = Klondike.cardRect(card);
    let to;
    let dstCard = -1; for (let c = 0; c < 52; c++) { const l = Klondike.loc(c); if (l[0] === m.dst && (dstCard < 0 || l[1] > Klondike.loc(dstCard)[1])) dstCard = c; }
    if (dstCard >= 0) to = Klondike.cardRect(dstCard); else to = document.querySelector('.slot[data-p="' + m.dst + '"]').getBoundingClientRect();
    const b = document.getElementById('board');
    const ev = (type, x, y) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, isPrimary: true }));
    const x0 = from.left + from.width / 2, y0 = from.top + 8, x1 = to.left + to.width / 2, y1 = to.top + to.height * 0.5;
    const tgtEl = document.elementFromPoint(x0, y0);
    tgtEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x0, clientY: y0, isPrimary: true }));
    for (let i = 1; i <= 8; i++) ev('pointermove', x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8);
    ev('pointerup', x1, y1);
    await new Promise(r => setTimeout(r, 300));
    return { move: m, before: enc, changed: Klondike.state().pos !== enc, legalMoveDone: Klondike.state().moves };
  })()`);
  // collect errors
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') report.errors.push(e.params.exceptionDetails.text + ' ' + JSON.stringify(e.params.exceptionDetails.exception && e.params.exceptionDetails.exception.description));
    if (e.method === 'Runtime.consoleAPICalled' && (e.params.type === 'error' || e.params.type === 'warning')) report.errors.push('console.' + e.params.type + ': ' + e.params.args.map(a => a.value || a.description).join(' '));
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') report.errors.push('log: ' + e.params.entry.text + ' ' + (e.params.entry.url || ''));
    if (e.method === 'Network.requestWillBeSent') { const u = e.params.request.url; if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) report.network.push(u); }
  }
  console.log(JSON.stringify(report, null, 1));
  ws.close(); chrome.kill();
  setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(0); }, 300);
})().catch(e => { console.error(e); process.exit(1); });
