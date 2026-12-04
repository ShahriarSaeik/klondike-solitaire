// node tests/hint-follow.test.js [deals] : regression for H1 (hint ping-pong) and H2 (draw-3 solver false "no win").
// Follows E.hint exactly as the page does (memo + previous position) on winnable deals, from the same
// deal starts as the 2026-11-28 review probe (probe-hint-classify.js), and counts wins and loops.
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const E = new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1] + '\nreturn KlondikeEngine;')();
const N = +process.argv[2] || 100;
let failed = 0;
for (const draw of [1, 3]) {
  let games = 0, won = 0, loops = 0, deadEnds = 0; const bad = [];
  for (let k = 0; games < N; k++) {
    const f = E.findDeal(9000 + k * 7919, draw, 25, 40000); if (!f.winnable) continue; games++;
    const st = E.deal(f.seed, draw), seen = new Set();
    let memo = null, prev = null, res = 'steps';
    for (let s = 0; s < 3000; s++) {
      if (E.isWon(st)) { res = 'won'; break; }
      const key = E.posKey(st);
      if (seen.has(key)) { res = 'loop'; break; }
      seen.add(key);
      const h = E.hint(st, memo, prev);
      if (!h.m) { res = h.kind; break; }
      memo = h.memo; prev = JSON.parse(JSON.stringify(st));
      assert.ok(E.play(st, h.m), 'hint gave an illegal move');
    }
    if (res === 'won') won++; else { if (res === 'loop') loops++; else deadEnds++; bad.push(f.seed + ':' + res); }
  }
  console.log('draw ' + draw + ': ' + games + ' winnable deals, following every hint wins ' + won + ', loops ' + loops + ', other stops ' + deadEnds + (bad.length ? ' ' + bad.slice(0, 6).join(' ') : ''));
  if (won !== games) failed++;
}
// H2: every position on a solver's winning line must still be solvable (draw 3 forced waste move removed)
let falseNo = 0, checked = 0;
for (const draw of [1, 3]) for (let seed = 300000; seed < 300060; seed++) {
  const r = E.solve(E.deal(seed, draw), { maxNodes: 40000 }); if (!r.ok) continue;
  const st = E.deal(seed, draw);
  r.moves.forEach((m, i) => { if (i % 3 === 0) { checked++; const x = E.solve(st, { maxNodes: 40000 }); if (!x.ok && !x.aborted) falseNo++; } E.play(st, m); });
}
console.log('solver "no win" (exhaustive) on positions of known winning lines: ' + falseNo + ' of ' + checked);
// review cases: reach the reviewer's stuck positions with the OLD hint (first solver move, else a plain move),
// then follow the new hint from there: deal 147542 draw 1 (ping-pong at hint 79), deal 5000 draw 3 (draw loop at 56)
function oldHint(st) {
  const r = E.solve(st, { maxNodes: 15000 }); if (r.ok && r.moves.length) return r.moves[0];
  const c = [];
  for (let i = 0; i < 7; i++) { const q = st.tab[i]; if (!q.length) continue; c.push({ a: 'mv', src: 't' + i, n: 1, dst: 'f' + E.suitOf(q[q.length - 1]) }); if (st.down[i] > 0) for (let j = 0; j < 7; j++) c.push({ a: 'mv', src: 't' + i, n: q.length - st.down[i], dst: 't' + j }); }
  if (st.waste.length) { const w = st.waste[st.waste.length - 1]; c.push({ a: 'mv', src: 'w', n: 1, dst: 'f' + E.suitOf(w) }); for (let j = 0; j < 7; j++) c.push({ a: 'mv', src: 'w', n: 1, dst: 't' + j }); }
  for (const m of c) if (E.legal(st, m)) return m;
  return { a: 'draw' };
}
for (const [seed, draw, steps] of [[147542, 1, 80], [5000, 3, 56]]) {
  const st = E.deal(seed, draw); let prev = null;
  for (let i = 0; i < steps; i++) { prev = JSON.parse(JSON.stringify(st)); E.play(st, oldHint(st)); }
  let memo = null, n = 0; const seen = new Set();
  while (!E.isWon(st) && n < 3000) { const k = E.posKey(st); if (seen.has(k)) break; seen.add(k); const h = E.hint(st, memo, prev); if (!h.m) break; memo = h.memo; prev = JSON.parse(JSON.stringify(st)); E.play(st, h.m); n++; }
  console.log('deal ' + seed + ' draw ' + draw + ', from the review position after ' + steps + ' old hints: ' + (E.isWon(st) ? 'won after ' + n + ' more hints' : 'NOT won'));
  if (!E.isWon(st)) failed++;
}
if (falseNo) failed++;
console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
