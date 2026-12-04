// Klondike engine: rules, deal, undo, save codec and solver. No DOM. Runs in the page, a worker and node.
var KlondikeEngine = (function () {
  'use strict';
  // card c = suit * 13 + (rank - 1); suits 0 spades, 1 hearts, 2 diamonds, 3 clubs
  const suitOf = c => (c / 13) | 0;
  const rankOf = c => c % 13 + 1;
  const redOf = c => { const s = (c / 13) | 0; return s === 1 || s === 2; };
  const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANK_NAMES = ['', 'ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king'];
  const cardName = c => RANK_NAMES[rankOf(c)] + ' of ' + SUIT_NAMES[suitOf(c)];

  // mulberry32: small, fast, good enough for shuffling
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(seed) {
    const r = rng(seed), d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    return d;
  }
  function deal(seed, draw) {
    const d = shuffled(seed), tab = [[], [], [], [], [], [], []];
    let k = 0;
    for (let r = 0; r < 7; r++) for (let i = r; i < 7; i++) tab[i].push(d[k++]);
    return { draw: draw === 3 ? 3 : 1, stock: d.slice(k), waste: [], found: [[], [], [], []], tab, down: [0, 1, 2, 3, 4, 5, 6], moves: 0, hist: [] };
  }

  // ---- rules ----
  const topOf = a => a.length ? a[a.length - 1] : -1;
  function canTab(st, c, j) {
    const p = st.tab[j];
    if (!p.length) return rankOf(c) === 13;
    const t = p[p.length - 1];
    return rankOf(t) === rankOf(c) + 1 && redOf(t) !== redOf(c);
  }
  const canFound = (st, c) => st.found[suitOf(c)].length === rankOf(c) - 1;
  // cards a source offers: {cards, n}
  function srcCards(st, src, n) {
    const k = src[0], i = +src.slice(1);
    if (src === 'w') return n === 1 && st.waste.length ? [topOf(st.waste)] : null;
    if (k === 't') {
      const p = st.tab[i];
      if (!p || n < 1 || n > p.length - st.down[i]) return null;
      return p.slice(p.length - n);
    }
    if (k === 'f') { const f = st.found[i]; return f && n === 1 && f.length ? [topOf(f)] : null; }
    return null;
  }
  function legal(st, m) {
    if (!m) return false;
    if (m.a === 'draw') return st.stock.length > 0 || st.waste.length > 0;
    if (m.a !== 'mv' || m.src === m.dst) return false;
    const cs = srcCards(st, m.src, m.n);
    if (!cs) return false;
    const c = cs[0], k = m.dst[0], j = +m.dst.slice(1);
    if (k === 'f') return m.n === 1 && m.src[0] !== 'f' && j === suitOf(c) && canFound(st, c);
    if (k === 't') return j >= 0 && j < 7 && canTab(st, c, j);
    return false;
  }
  // mutates st; returns info {flip: pile index or -1, recycle: bool}
  function apply(st, m) {
    const info = { flip: -1, recycle: false };
    if (m.a === 'draw') {
      if (!st.stock.length) { st.stock = st.waste.reverse(); st.waste = []; info.recycle = true; }
      else for (let k = 0; k < st.draw && st.stock.length; k++) st.waste.push(st.stock.pop());
    } else {
      const i = +m.src.slice(1), j = +m.dst.slice(1);
      let cs;
      if (m.src === 'w') cs = [st.waste.pop()];
      else if (m.src[0] === 't') cs = st.tab[i].splice(st.tab[i].length - m.n, m.n);
      else cs = [st.found[i].pop()];
      const dst = m.dst[0] === 'f' ? st.found[j] : st.tab[j];
      for (const c of cs) dst.push(c);
      if (m.src[0] === 't' && st.down[i] > 0 && st.down[i] >= st.tab[i].length) { st.down[i] = st.tab[i].length - 1; info.flip = i; }
    }
    st.moves++;
    return info;
  }
  // play: legal check + undo snapshot (unless opts.join, used for auto moves that follow a player move)
  function play(st, m, join) {
    if (!legal(st, m)) return null;
    if (!join) st.hist.push(encode(st));
    return apply(st, m);
  }
  function undo(st) {
    if (!st.hist.length) return false;
    const h = st.hist.pop();
    const s = decode(h);
    if (!s) return false;
    st.stock = s.stock; st.waste = s.waste; st.found = s.found; st.tab = s.tab; st.down = s.down; st.moves = s.moves;
    return true;
  }
  const isWon = st => st.found.every(f => f.length === 13);
  const allUp = st => st.down.every(d => d === 0);

  // safe to send to the foundation: no tableau card will ever need it as a base
  function safeFound(fl, c) {
    const r = rankOf(c);
    if (fl[suitOf(c)] !== r - 1) return false;
    if (r <= 2) return true;
    const red = redOf(c);
    return red ? fl[0] >= r - 1 && fl[3] >= r - 1 : fl[1] >= r - 1 && fl[2] >= r - 1;
  }
  // the next obvious foundation move (for the optional auto-move setting)
  function autoMove(st) {
    const fl = st.found.map(f => f.length);
    for (let i = 0; i < 7; i++) {
      const p = st.tab[i];
      if (p.length && safeFound(fl, p[p.length - 1])) return { a: 'mv', src: 't' + i, n: 1, dst: 'f' + suitOf(p[p.length - 1]) };
    }
    if (st.waste.length && safeFound(fl, topOf(st.waste))) return { a: 'mv', src: 'w', n: 1, dst: 'f' + suitOf(topOf(st.waste)) };
    return null;
  }

  // ---- save codec: one short string per position ----
  const ch = c => String.fromCharCode(65 + c);
  const chs = a => a.map(ch).join('');
  const unch = s => { const a = []; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) - 65); return a; };
  function encode(st) {
    return [chs(st.stock), chs(st.waste), st.found.map(f => ch(f.length)).join(''), st.tab.map((p, i) => String.fromCharCode(48 + st.down[i]) + chs(p)).join(','), st.moves].join(';');
  }
  function decode(s) {
    try {
      const parts = String(s).split(';');
      if (parts.length !== 5) return null;
      const stock = unch(parts[0]), waste = unch(parts[1]);
      const fl = unch(parts[2]);
      if (fl.length !== 4) return null;
      const found = fl.map((n, su) => { const f = []; for (let r = 0; r < n; r++) f.push(su * 13 + r); return f; });
      const ps = parts[3].split(',');
      if (ps.length !== 7) return null;
      const tab = [], down = [];
      for (const p of ps) { const d = p.charCodeAt(0) - 48; const cs = unch(p.slice(1)); if (!(d >= 0 && (d < cs.length || (d === 0 && !cs.length)))) return null; tab.push(cs); down.push(d); }
      const moves = +parts[4];
      if (!Number.isInteger(moves) || moves < 0) return null;
      // all 52 cards exactly once
      const seen = new Array(52).fill(0);
      for (const c of stock.concat(waste, ...found, ...tab)) { if (!(c >= 0 && c < 52) || seen[c]) return null; seen[c] = 1; }
      if (seen.some(x => !x)) return null;
      // face-up runs must be valid
      for (let i = 0; i < 7; i++) for (let k = down[i] + 1; k < tab[i].length; k++) { const a = tab[i][k - 1], b = tab[i][k]; if (rankOf(a) !== rankOf(b) + 1 || redOf(a) === redOf(b)) return null; }
      return { stock, waste, found, tab, down, moves };
    } catch (e) { return null; }
  }
  // full game record for localStorage
  const HIST_MAX = 2000;
  // history must belong to this game: face-down cards only ever get fewer, and stay the same cards
  function sameGame(a, b) {
    if (b.moves < a.moves) return false;
    for (let i = 0; i < 7; i++) {
      if (b.down[i] > a.down[i]) return false;
      for (let k = 0; k < b.down[i]; k++) if (a.tab[i][k] !== b.tab[i][k]) return false;
    }
    const pool = new Set(a.stock.concat(a.waste));
    return b.stock.concat(b.waste).every(c => pool.has(c));
  }
  function serialize(st) { return { v: 1, draw: st.draw, pos: encode(st), hist: st.hist.slice(-HIST_MAX) }; }
  function restore(o) {
    if (!o || o.v !== 1 || (o.draw !== 1 && o.draw !== 3)) return null;
    const s = decode(o.pos);
    if (!s) return null;
    let hist = [];
    if (Array.isArray(o.hist) && o.hist.length <= HIST_MAX) {
      const ds = o.hist.map(h => typeof h === 'string' ? decode(h) : null);
      let ok = ds.every(Boolean);
      for (let i = 0; ok && i < ds.length; i++) ok = sameGame(ds[i], i + 1 < ds.length ? ds[i + 1] : s);
      if (ok) hist = o.hist.slice();
    }
    return Object.assign(s, { draw: o.draw, hist });
  }

  // ---- solver ----
  // Depth-first search with safe-move forcing, move ordering, pruning and a visited set.
  // Stock and waste are one "talon" list: waste = talon[0..p), next card drawn = talon[p].
  // A talon move plays any card the draw cycle can reach, with the number of draws it needs.
  // Limited by nodes (not time) so the same deal always gives the same answer on every device.
  function solve(st0, opts) {
    opts = opts || {};
    const maxNodes = opts.maxNodes || 200000;
    const D = st0.draw;
    const tab = st0.tab.map(p => p.slice()), down = st0.down.slice();
    const fl = st0.found.map(f => f.length);
    const talon = st0.waste.concat(st0.stock.slice().reverse());
    let p = st0.waste.length, nodes = 0, aborted = false;
    const seen = new Set(), path = [];

    function reach() { // [q, draws] pairs: playing talon[q-1] after `draws` draws
      const L = talon.length, out = [];
      if (!L) return out;
      const got = new Uint8Array(L + 1);
      const add = (q, d) => { if (q > 0 && !got[q]) { got[q] = 1; out.push(q, d); } };
      if (p > 0) add(p, 0);
      let q = p, d = 0;
      while (q < L) { q = Math.min(q + D, L); d++; add(q, d); }
      d++; q = 0; // recycle
      while (q < L) { q = Math.min(q + D, L); d++; add(q, d); }
      return out;
    }
    function keyOf(talon, p, fl, tab, down) {
      let s = D === 3 ? String.fromCharCode(48 + p) : '';
      for (let i = 0; i < talon.length; i++) s += String.fromCharCode(65 + talon[i]);
      s += '|' + fl[0] + '.' + fl[1] + '.' + fl[2] + '.' + fl[3];
      const open = [];
      for (let i = 0; i < 7; i++) {
        let t = '';
        for (let k = down[i]; k < tab[i].length; k++) t += String.fromCharCode(65 + tab[i][k]);
        if (down[i]) s += '|' + i + down[i] + t; else open.push(t);
      }
      open.sort();
      return s + '/' + open.join('/');
    }
    const key = () => keyOf(talon, p, fl, tab, down);
    // opts.avoid: a position the search must not step back into (the one before the player's last move)
    if (opts.avoid) { const a = opts.avoid; seen.add(keyOf(a.waste.concat(a.stock.slice().reverse()), a.waste.length, a.found.map(f => f.length), a.tab, a.down)); }
    const fits = (c, j) => { const q = tab[j]; if (!q.length) return rankOf(c) === 13; const t = q[q.length - 1]; return rankOf(t) === rankOf(c) + 1 && redOf(t) !== redOf(c); };

    // move = [type, a, b, n, extra]; types: 0 tab->found, 1 talon->found, 2 tab->tab, 3 talon->tab, 4 found->tab
    function gen() {
      // forced safe moves first (no branching)
      for (let i = 0; i < 7; i++) { const q = tab[i]; if (q.length && safeFound(fl, q[q.length - 1])) return [[0, i, 0, 1, 0, 0]]; }
      // draw 1 only: in draw 3 taking a waste card shifts every later group of three, so it stays a choice
      if (D === 1 && p > 0 && safeFound(fl, talon[p - 1])) return [[1, p, 0, 1, 0, 0]];
      const ms = [];
      let empty = -1;
      for (let j = 0; j < 7; j++) if (!tab[j].length) { empty = j; break; }
      // is there a king that could use an empty column?
      let kingWaiting = false;
      for (let i = 0; i < 7 && !kingWaiting; i++) if (down[i] > 0 && rankOf(tab[i][down[i]]) === 13) kingWaiting = true;
      for (let i = 0; i < talon.length && !kingWaiting; i++) if (rankOf(talon[i]) === 13) kingWaiting = true;
      for (let i = 0; i < 7; i++) {
        const q = tab[i], L = q.length;
        if (!L) continue;
        const top = q[L - 1];
        if (fl[suitOf(top)] === rankOf(top) - 1) ms.push([0, i, 0, 1, 0, L - 1 === down[i] && down[i] > 0 ? 110 + down[i] : 60]);
        // whole face-up run
        const b = down[i], base = q[b], n = L - b;
        for (let j = 0; j < 7; j++) {
          if (j === i) continue;
          if (!tab[j].length) { if (j !== empty || rankOf(base) !== 13 || b === 0) continue; }
          else if (!fits(base, j)) continue;
          let sc;
          if (b > 0) sc = 100 + b;
          else { if (!kingWaiting) continue; sc = 20; }
          ms.push([2, i, j, n, 0, sc]);
        }
        // part of the run, only if it frees a card for the foundation
        for (let k = b + 1; k < L; k++) {
          const under = q[k - 1];
          if (fl[suitOf(under)] !== rankOf(under) - 1) continue;
          const c = q[k];
          for (let j = 0; j < 7; j++) if (j !== i && tab[j].length && fits(c, j)) ms.push([2, i, j, L - k, 0, 55]);
        }
      }
      const r = reach();
      for (let x = 0; x < r.length; x += 2) {
        const qq = r[x], d = r[x + 1], c = talon[qq - 1];
        if (fl[suitOf(c)] === rankOf(c) - 1) ms.push([1, qq, 0, 1, d, (d === 0 && safeFound(fl, c) ? 120 : 70) - d * 0.01]);
        for (let j = 0; j < 7; j++) {
          if (!tab[j].length) { if (j !== empty || rankOf(c) !== 13) continue; ms.push([3, qq, j, 1, d, 45 - d * 0.01]); }
          else if (fits(c, j)) ms.push([3, qq, j, 1, d, 50 - d * 0.01]);
        }
      }
      // foundation -> tableau, only when a waiting card could then go on it
      for (let s = 0; s < 4; s++) {
        const rk = fl[s];
        if (rk < 3) continue;
        const c = s * 13 + rk - 1;
        let useful = false;
        for (let x = 0; x < talon.length && !useful; x++) { const t = talon[x]; if (rankOf(t) === rk - 1 && redOf(t) !== redOf(c)) useful = true; }
        for (let i = 0; i < 7 && !useful; i++) if (down[i] > 0) { const t = tab[i][down[i]]; if (rankOf(t) === rk - 1 && redOf(t) !== redOf(c)) useful = true; }
        if (!useful) continue;
        for (let j = 0; j < 7; j++) if (tab[j].length && fits(c, j)) ms.push([4, s, j, 1, 0, 5]);
      }
      ms.sort((a, b) => b[5] - a[5]);
      return ms;
    }
    // apply returns undo data
    function doM(m) {
      const t = m[0];
      if (t === 0) { const c = tab[m[1]].pop(); fl[suitOf(c)]++; return flip(m[1]); }
      if (t === 1 || t === 3) {
        const old = p, c = talon.splice(m[1] - 1, 1)[0];
        p = m[1] - 1;
        if (t === 1) fl[suitOf(c)]++; else tab[m[2]].push(c);
        return old;
      }
      if (t === 2) { const cs = tab[m[1]].splice(tab[m[1]].length - m[3], m[3]); for (const c of cs) tab[m[2]].push(c); return flip(m[1]); }
      const s = m[1]; fl[s]--; tab[m[2]].push(s * 13 + fl[s]); return 0;
    }
    function flip(i) { if (down[i] > 0 && down[i] >= tab[i].length) { down[i]--; return 1; } return 0; }
    function revert(m, u, card) {
      const t = m[0];
      if (t === 0) { if (u) down[m[1]]++; fl[suitOf(card)]--; tab[m[1]].push(card); return; }
      if (t === 1 || t === 3) {
        let c;
        if (t === 1) { c = card; fl[suitOf(c)]--; } else c = tab[m[2]].pop();
        talon.splice(m[1] - 1, 0, c); p = u; return;
      }
      if (t === 2) { if (u) down[m[1]]++; const cs = tab[m[2]].splice(tab[m[2]].length - m[3], m[3]); for (const c of cs) tab[m[1]].push(c); return; }
      tab[m[2]].pop(); fl[m[1]]++;
    }
    function cardOf(m) {
      const t = m[0];
      if (t === 0) { const q = tab[m[1]]; return q[q.length - 1]; }
      if (t === 1) return talon[m[1] - 1];
      return -1;
    }
    function dfs() {
      let left = 0;
      for (let i = 0; i < 4; i++) left += 13 - fl[i];
      if (!left) return true;
      if (!talon.length && down.every(d => d === 0)) return true; // the rest goes up by itself
      if (++nodes > maxNodes) { aborted = true; return false; }
      const k = key();
      if (seen.has(k)) return false;
      seen.add(k);
      const ms = gen();
      for (const m of ms) {
        const card = cardOf(m);
        const u = doM(m);
        path.push(m);
        if (dfs()) return true;
        path.pop();
        revert(m, u, card);
        if (aborted) return false;
      }
      return false;
    }
    const ok = dfs();
    const res = { ok, nodes, aborted };
    if (ok) res.moves = toGame(st0, path);
    return res;
  }
  // turn solver moves into game moves (with the draws they need), then finish the run-out
  function toGame(st0, sms) {
    const st = { draw: st0.draw, stock: st0.stock.slice(), waste: st0.waste.slice(), found: st0.found.map(f => f.slice()), tab: st0.tab.map(q => q.slice()), down: st0.down.slice(), moves: 0, hist: [] };
    const out = [];
    const push = m => { if (!legal(st, m)) throw new Error('solver move not legal: ' + JSON.stringify(m)); apply(st, m); out.push(m); };
    for (const m of sms) {
      const t = m[0];
      if (t === 1 || t === 3) {
        for (let d = 0; d < m[4]; d++) push({ a: 'draw' });
        const c = topOf(st.waste);
        push(t === 1 ? { a: 'mv', src: 'w', n: 1, dst: 'f' + suitOf(c) } : { a: 'mv', src: 'w', n: 1, dst: 't' + m[2] });
      } else if (t === 0) { const q = st.tab[m[1]]; push({ a: 'mv', src: 't' + m[1], n: 1, dst: 'f' + suitOf(q[q.length - 1]) }); }
      else if (t === 2) push({ a: 'mv', src: 't' + m[1], n: m[3], dst: 't' + m[2] });
      else push({ a: 'mv', src: 'f' + m[1], n: 1, dst: 't' + m[2] });
    }
    for (const m of runOut(st)) push(m);
    return out;
  }
  // with every tableau card face up and nothing left to draw, lowest card first always finishes
  function runOut(st0) {
    const st = { draw: st0.draw, stock: st0.stock.slice(), waste: st0.waste.slice(), found: st0.found.map(f => f.slice()), tab: st0.tab.map(q => q.slice()), down: st0.down.slice(), moves: 0, hist: [] };
    const out = [];
    for (let guard = 0; guard < 60 && !isWon(st); guard++) {
      let best = null, br = 99;
      for (let i = 0; i < 7; i++) { const q = st.tab[i]; if (q.length) { const c = q[q.length - 1]; if (canFound(st, c) && rankOf(c) < br) { br = rankOf(c); best = { a: 'mv', src: 't' + i, n: 1, dst: 'f' + suitOf(c) }; } } }
      if (st.waste.length) { const c = topOf(st.waste); if (canFound(st, c) && rankOf(c) < br) best = { a: 'mv', src: 'w', n: 1, dst: 'f' + suitOf(c) }; }
      if (!best) break;
      apply(st, best); out.push(best);
    }
    return out;
  }
  // search deal numbers from `start` until the solver wins one; null after `tries` misses
  function findDeal(start, draw, tries, maxNodes) {
    let total = 0;
    for (let k = 0; k < tries; k++) {
      const seed = (start + k) >>> 0 || 1;
      const r = solve(deal(seed, draw), { maxNodes });
      total += r.nodes;
      if (r.ok) return { seed, winnable: true, tried: k + 1, nodes: total, solution: r.moves };
    }
    return { seed: start >>> 0 || 1, winnable: false, tried: tries, nodes: total };
  }
  // daily deal start: same for everyone on the same calendar date
  function dailyStart(y, m, d, draw) {
    let h = 2166136261 >>> 0;
    const s = 'klondike-' + y + '-' + m + '-' + d + '-' + draw;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h % 90000000 + 10000000;
  }

  // ---- hint ----
  // Follows one solver plan move by move, so taking hint after hint never walks back and forth.
  // memo (kept by the caller): { key, plan } = the position expected next and the rest of the plan.
  // prev: the position before the player's last move; a fresh plan may not step back into it.
  const posKey = st => encode(st).replace(/;\d+$/, '');
  function after(st, m) {
    const c = { draw: st.draw, stock: st.stock.slice(), waste: st.waste.slice(), found: st.found.map(f => f.slice()), tab: st.tab.map(q => q.slice()), down: st.down.slice(), moves: 0, hist: [] };
    apply(c, m); return c;
  }
  function anyPlay(st) { // a card move other than drawing
    const tops = [];
    if (st.waste.length) tops.push(['w', 1]);
    for (let i = 0; i < 7; i++) for (let n = 1; n <= st.tab[i].length - st.down[i]; n++) tops.push(['t' + i, n]);
    for (const [src, n] of tops) {
      for (let j = 0; j < 4; j++) if (legal(st, { a: 'mv', src, n, dst: 'f' + j })) return true;
      for (let j = 0; j < 7; j++) {
        const m = { a: 'mv', src, n, dst: 't' + j };
        if (!legal(st, m)) continue;
        // a whole column moved to an empty one, or a run that leaves the same top colour/rank, is not progress
        if (src[0] === 't') { const i = +src[1], q = st.tab[i]; const k = q.length - n; if (k === 0 && !st.tab[j].length) continue; if (k > st.down[i] && k > 0) { const u = q[k - 1]; if (!(st.found[suitOf(u)].length === rankOf(u) - 1)) continue; } }
        return true;
      }
    }
    return false;
  }
  // true when drawing through the whole stock (and back) never offers a card move
  function dead(st) {
    if (anyPlay(st)) return false;
    const c = after(st, { a: 'draw' }); // first draw (or turn-over)
    const total = st.stock.length + st.waste.length;
    for (let k = 0; k < total + 2; k++) {
      if (c.waste.length) {
        const w = c.waste[c.waste.length - 1];
        if (canFound(c, w)) return false;
        for (let j = 0; j < 7; j++) if (canTab(c, w, j)) return false;
      }
      if (!c.stock.length && !c.waste.length) break;
      apply(c, { a: 'draw' });
    }
    return true;
  }
  function hint(st, memo, prev, nodes) {
    const k = posKey(st);
    let plan = memo && memo.key === k && memo.plan && memo.plan.length && legal(st, memo.plan[0]) ? memo.plan : null;
    let kind = 'plan';
    if (!plan) {
      let r = solve(st, { maxNodes: nodes || 40000, avoid: prev || null });
      if (!r.ok && prev && !r.aborted) r = solve(st, { maxNodes: nodes || 40000 });
      if (r.ok && r.moves.length) { plan = r.moves; kind = 'solver'; }
    }
    if (plan) {
      const m = plan[0];
      return { m, kind, memo: { key: posKey(after(st, m)), plan: plan.slice(1) } };
    }
    if (isWon(st)) return { m: null, kind: 'won', memo: null };
    if (dead(st)) return { m: null, kind: 'dead', memo: null };
    // no plan found within the budget: a plain useful move, never the reverse of the last one
    const cands = [];
    for (let i = 0; i < 7; i++) {
      const q = st.tab[i]; if (!q.length) continue;
      cands.push({ a: 'mv', src: 't' + i, n: 1, dst: 'f' + suitOf(q[q.length - 1]) });
      if (st.down[i] > 0) for (let j = 0; j < 7; j++) cands.push({ a: 'mv', src: 't' + i, n: q.length - st.down[i], dst: 't' + j });
    }
    if (st.waste.length) { const c = topOf(st.waste); cands.push({ a: 'mv', src: 'w', n: 1, dst: 'f' + suitOf(c) }); for (let j = 0; j < 7; j++) cands.push({ a: 'mv', src: 'w', n: 1, dst: 't' + j }); }
    const pk = prev ? posKey(prev) : '';
    for (const m of cands) if (legal(st, m) && posKey(after(st, m)) !== pk) return { m, kind: 'fallback', memo: null };
    return legal(st, { a: 'draw' }) ? { m: { a: 'draw' }, kind: 'fallback', memo: null } : { m: null, kind: 'dead', memo: null };
  }

  return { hint, dead, posKey, suitOf, rankOf, redOf, cardName, rng, shuffled, deal, legal, apply, play, undo, isWon, allUp, canTab, canFound, autoMove, safeFound, encode, decode, serialize, restore, solve, runOut, findDeal, dailyStart, SUIT_NAMES };
})();
if (typeof module !== 'undefined') module.exports = KlondikeEngine;
