// node tests/engine.test.js : unit tests for the engine exactly as shipped (read from index.html)
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E = new Function(src + '\nreturn KlondikeEngine;')();
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } };
const card = (r, s) => s * 13 + r - 1; // s: 0 spades 1 hearts 2 diamonds 3 clubs
const blank = draw => ({ draw: draw || 1, stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], down: [0, 0, 0, 0, 0, 0, 0], moves: 0, hist: [] });

t('shuffle is deterministic per seed and a full deck', () => {
  assert.deepStrictEqual(E.shuffled(42), E.shuffled(42));
  assert.notDeepStrictEqual(E.shuffled(42), E.shuffled(43));
  assert.deepStrictEqual(E.shuffled(7).slice().sort((a, b) => a - b), [...Array(52).keys()]);
});
t('deal layout: 28 on tableau with 1..7 cards, 24 in stock, top cards face up', () => {
  const s = E.deal(123, 1);
  assert.deepStrictEqual(s.tab.map(p => p.length), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepStrictEqual(s.down, [0, 1, 2, 3, 4, 5, 6]);
  assert.strictEqual(s.stock.length, 24);
  assert.strictEqual(E.encode(E.deal(123, 1)), E.encode(s));
});
t('tableau rule: one lower, alternating colour; only kings on empty', () => {
  const s = blank(); s.tab[0] = [card(10, 0)]; s.waste = [card(9, 1)];
  assert.ok(E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 't0' }));
  s.waste = [card(9, 3)]; assert.ok(!E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 't0' }), 'same colour');
  s.waste = [card(8, 1)]; assert.ok(!E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 't0' }), 'wrong rank');
  s.waste = [card(12, 1)]; assert.ok(!E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 't1' }), 'queen on empty');
  s.waste = [card(13, 1)]; assert.ok(E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 't1' }), 'king on empty');
});
t('foundation rule: same suit from ace up, single cards only', () => {
  const s = blank(); s.waste = [card(2, 1)];
  assert.ok(!E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 'f1' }));
  s.waste = [card(1, 1)];
  assert.ok(!E.legal(s, { a: 'mv', src: 'w', n: 1, dst: 'f0' }), 'wrong suit slot');
  assert.ok(E.play(s, { a: 'mv', src: 'w', n: 1, dst: 'f1' }));
  s.tab[0] = [card(3, 1), card(2, 0)];
  assert.ok(!E.legal(s, { a: 'mv', src: 't0', n: 2, dst: 'f1' }));
});
t('moving a run, auto-flip of the uncovered card, face-down cards cannot move', () => {
  const s = blank(); s.tab[0] = [card(5, 2), card(9, 1), card(8, 0)]; s.down[0] = 1; s.tab[1] = [card(10, 3)];
  assert.ok(!E.legal(s, { a: 'mv', src: 't0', n: 3, dst: 't1' }));
  const info = E.play(s, { a: 'mv', src: 't0', n: 2, dst: 't1' });
  assert.strictEqual(info.flip, 0); assert.strictEqual(s.down[0], 0);
  assert.deepStrictEqual(s.tab[1], [card(10, 3), card(9, 1), card(8, 0)]);
});
t('draw 1 and draw 3 cycle through the stock and recycle', () => {
  for (const D of [1, 3]) {
    const s = E.deal(99, D), stock0 = s.stock.slice();
    let draws = 0;
    while (s.stock.length) { E.play(s, { a: 'draw' }); draws++; }
    assert.strictEqual(draws, Math.ceil(24 / D));
    assert.strictEqual(s.waste.length, 24);
    assert.strictEqual(s.waste[s.waste.length - 1], stock0[0], 'last drawn is bottom of stock');
    E.play(s, { a: 'draw' }); // recycle
    assert.deepStrictEqual(s.stock, stock0); assert.strictEqual(s.waste.length, 0);
    E.play(s, { a: 'draw' });
    assert.strictEqual(s.waste.length, D);
    assert.strictEqual(s.waste[s.waste.length - 1], stock0[24 - D]);
  }
  const e = blank(); assert.ok(!E.legal(e, { a: 'draw' }), 'nothing to draw');
});
t('undo restores positions and move count, many levels deep', () => {
  const s = E.deal(5, 1), start = E.encode(s);
  const seen = [start];
  for (let i = 0; i < 30; i++) { E.play(s, { a: 'draw' }); seen.push(E.encode(s)); }
  for (let i = 29; i >= 0; i--) { assert.ok(E.undo(s)); assert.strictEqual(E.encode(s), seen[i]); }
  assert.ok(!E.undo(s));
});
t('save codec round trip, and bad saves are rejected', () => {
  const s = E.deal(77, 3); for (let i = 0; i < 5; i++) E.play(s, { a: 'draw' });
  const o = JSON.parse(JSON.stringify(E.serialize(s)));
  const r = E.restore(o);
  assert.strictEqual(E.encode(r), E.encode(s)); assert.strictEqual(r.draw, 3); assert.strictEqual(r.hist.length, 5);
  E.undo(r); E.undo(s); assert.strictEqual(E.encode(r), E.encode(s));
  assert.strictEqual(E.restore(null), null);
  assert.strictEqual(E.restore({ v: 1, draw: 1, pos: 'garbage' }), null);
  const dup = o.pos.replace(/^(.)(.)/, '$1$1'); assert.strictEqual(E.restore({ v: 1, draw: 3, pos: dup }), null, 'duplicate card');
});
t('win detection', () => {
  const s = blank(); for (let su = 0; su < 4; su++) for (let r = 1; r <= 13; r++) s.found[su].push(card(r, su));
  assert.ok(E.isWon(s));
  s.found[2].pop(); s.tab[0] = [card(13, 2)]; assert.ok(!E.isWon(s));
  assert.ok(E.play(s, { a: 'mv', src: 't0', n: 1, dst: 'f2' })); assert.ok(E.isWon(s));
});
// solver: stats over many seeds, and every solution replayed through play() to a win
for (const D of [1, 3]) t('solver, draw ' + D + ': solutions replay to a win', () => {
  const times = [], N = 60; let ok = 0;
  for (let seed = 1000; seed < 1000 + N; seed++) {
    const t0 = performance.now(), r = E.solve(E.deal(seed, D), { maxNodes: 40000 }); times.push(performance.now() - t0);
    if (!r.ok) continue;
    ok++;
    const s = E.deal(seed, D);
    for (const m of r.moves) assert.ok(E.play(s, m), 'illegal move in solution, seed ' + seed);
    assert.ok(E.isWon(s), 'not won, seed ' + seed);
  }
  times.sort((a, b) => a - b);
  console.log('     draw ' + D + ': ' + ok + '/' + N + ' deals solved, median solve call ' + times[N >> 1].toFixed(1) + ' ms, max ' + times[N - 1].toFixed(0) + ' ms');
  assert.ok(ok > N * 0.5);
});
for (const D of [1, 3]) t('deal search (as used by New game), draw ' + D, () => {
  const N = 40, tried = [], ms = [];
  for (let k = 0; k < N; k++) {
    const t0 = performance.now(), r = E.findDeal(500000 + k * 1000, D, 25, 40000); ms.push(performance.now() - t0);
    assert.ok(r.winnable); tried.push(r.tried);
    const again = E.solve(E.deal(r.seed, D), { maxNodes: 40000 }); assert.ok(again.ok, 'same answer on replay');
  }
  ms.sort((a, b) => a - b);
  const rejected = tried.reduce((a, b) => a + b, 0) - N;
  console.log('     draw ' + D + ': ' + N + ' new games, ' + rejected + ' deals rejected (' + (100 * rejected / (rejected + N)).toFixed(0) + '% of deals tried), median ' + ms[N >> 1].toFixed(1) + ' ms, max ' + ms[N - 1].toFixed(0) + ' ms per new game');
});
t('daily deal is the same for the same date and differs by date/mode', () => {
  const a = E.findDeal(E.dailyStart(2026, 11, 28, 1), 1, 40, 40000), b = E.findDeal(E.dailyStart(2026, 11, 28, 1), 1, 40, 40000);
  assert.strictEqual(a.seed, b.seed); assert.ok(a.winnable);
  assert.notStrictEqual(E.dailyStart(2026, 11, 28, 1), E.dailyStart(2026, 11, 29, 1));
  assert.notStrictEqual(E.dailyStart(2026, 11, 28, 1), E.dailyStart(2026, 11, 28, 3));
});
t('hint from mid-game and run-out when all cards are face up', () => {
  const s = E.deal(1234, 1), r = E.solve(s, { maxNodes: 40000 });
  if (!r.ok) return;
  for (const m of r.moves.slice(0, 40)) E.play(s, m);
  const h = E.solve(s, { maxNodes: 15000 }); assert.ok(h.ok && E.legal(s, h.moves[0]));
  const s2 = E.deal(1234, 1); let k = 0;
  while (!(E.allUp(s2) && !s2.stock.length && !s2.waste.length)) E.play(s2, r.moves[k++]);
  for (const m of E.runOut(s2)) assert.ok(E.play(s2, m)); assert.ok(E.isWon(s2));
});
t('L2/L5: saves keep 2000 undo steps and drop history from another deal', () => {
  const s = E.deal(31, 1); for (let i = 0; i < 2100; i++) E.play(s, { a: 'draw' });
  assert.strictEqual(E.restore(JSON.parse(JSON.stringify(E.serialize(s)))).hist.length, 2000);
  const a = E.deal(8, 1); E.play(a, { a: 'draw' }); const o = E.serialize(a);
  o.hist = [E.encode(E.deal(9, 1))];
  assert.strictEqual(E.restore(o).hist.length, 0);
});
t('L1: a dead position says so instead of "draw" forever', () => {
  // black tops on every column, red cards and aces face down, only black 2-9 in the stock: nothing can ever move
  const s = blank();
  const tops = [card(13, 0), card(13, 3), card(12, 0), card(12, 3), card(11, 0), card(11, 3), card(10, 0)];
  s.stock = []; for (let r = 2; r <= 9; r++) s.stock.push(card(r, 0), card(r, 3));
  const buried = [card(1, 0), card(1, 3), card(10, 3)]; for (let r = 1; r <= 13; r++) buried.push(card(r, 1), card(r, 2));
  for (let i = 0; i < 7; i++) { const n = i === 0 ? 5 : 4; s.tab[i] = buried.splice(0, n).concat([tops[i]]); s.down[i] = n; }
  assert.ok(E.decode(E.encode(s)), 'valid position');
  assert.ok(E.dead(s));
  assert.strictEqual(E.hint(s, null, null, 5000).kind, 'dead');
  assert.ok(!E.dead(E.deal(1000, 1)), 'a fresh deal is not dead');
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
