const runGame = () => {
  'use strict';
  const VERSION = '1.0.2';
  const E = KlondikeEngine;
  const el = id => document.getElementById(id);
  const doc = document.documentElement, body = document.body;
  const store = {
    get(k, d) { try { const v = Platform.storage.getItem('klondike.' + k); return v === null || v === undefined ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { Platform.storage.setItem('klondike.' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const embedded = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  if (!Platform.showFooter) { const f = document.querySelector('footer'); f.textContent = ''; f.hidden = true; }
  const rmq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(rmq && rmq.matches);

  // ---------- settings and stats (validated) ----------
  const bool = (v, d) => typeof v === 'boolean' ? v : d;
  const rawSet = store.get('settings', {}) || {};
  const settings = {
    draw: rawSet.draw === 3 ? 3 : 1,
    sound: bool(rawSet.sound, true), four: bool(rawSet.four, false), left: bool(rawSet.left, false), auto: bool(rawSet.auto, false),
  };
  const saveSettings = () => store.set('settings', settings);
  const nat = v => Number.isInteger(v) && v >= 0 && v < 1e9 ? v : 0;
  const best = v => Number.isFinite(v) && v > 0 && v < 1e9 ? Math.round(v) : null;
  function cleanStats(o) {
    o = o && typeof o === 'object' ? o : {};
    const one = s => {
      s = s && typeof s === 'object' ? s : {};
      const r = { played: nat(s.played), won: nat(s.won), bestTime: best(s.bestTime), bestMoves: best(s.bestMoves), streak: nat(s.streak), bestStreak: nat(s.bestStreak) };
      if (r.won > r.played) r.played = r.won;
      if (r.bestStreak < r.streak) r.bestStreak = r.streak;
      return r;
    };
    return { 1: one(o[1]), 3: one(o[3]) };
  }
  let stats = cleanStats(store.get('stats', null));
  const saveStats = () => store.set('stats', stats);

  // ---------- lettering: our own monoline glyphs (cap height 14) ----------
  const GL = {
    A: [9, 'M0 14L4.5 0L9 14M2 8.8H7'], K: [8, 'M0 0V14M7.6 0L.6 7.8M2.8 5.4L8 14'],
    J: [6.4, 'M6.2 0V10C6.2 12.6 4.8 14 3 14C1.5 14 .5 13.1 0 11.6'],
    Q: [9.4, 'M4.7 0C1.8 0 0 2.9 0 7S1.8 14 4.7 14 9.4 11.1 9.4 7 7.6 0 4.7 0ZM5.8 10.2L9.4 14.4'],
    '1': [3.2, 'M0 2.6L3.2 0V14'], '0': [7, 'M3.5 0C1.2 0 0 2.9 0 7S1.2 14 3.5 14 7 11.1 7 7 5.8 0 3.5 0Z'],
    '2': [8, 'M.4 3.6C.6 1.3 2.1 0 4 0C6.1 0 7.6 1.4 7.6 3.5C7.6 5.9 5.7 7.6.4 14H8'],
    '3': [7.8, 'M.6 1.6C1.5.5 2.6 0 3.9 0C6 0 7.3 1.3 7.3 3.3S5.8 6.6 3.6 6.6C6.2 6.6 7.8 8 7.8 10.3S6.1 14 3.8 14C2.4 14 1.1 13.5.2 12.5'],
    '4': [8.4, 'M6.2 14V0L0 9.6H8.4'],
    '5': [8, 'M7.2 0H1.4L.8 6.3C1.8 5.6 2.8 5.3 4 5.3C6.4 5.3 8 7 8 9.6S6.2 14 3.8 14C2.4 14 1.2 13.5.2 12.5'],
    '6': [8, 'M6.9.7C6.1.2 5.3 0 4.5 0C1.8 0 0 2.6 0 7.5C0 11.7 1.6 14 4.1 14C6.4 14 8 12.3 8 9.7S6.4 5.4 4.2 5.4C2.4 5.4.9 6.5.1 8'],
    '7': [8, 'M0 0H8L2.8 14'],
    '8': [8, 'M4 6.5C2 6.5.6 5.3.6 3.3S2 0 4 0 7.4 1.3 7.4 3.3 6 6.5 4 6.5C1.7 6.5 0 7.9 0 10.2S1.7 14 4 14 8 12.5 8 10.2 6.3 6.5 4 6.5Z'],
    '9': [8, 'M1.1 13.3C1.9 13.8 2.7 14 3.5 14C6.2 14 8 11.4 8 6.5C8 2.3 6.4 0 3.9 0C1.6 0 0 1.7 0 4.3S1.6 8.6 3.8 8.6C5.6 8.6 7.1 7.5 7.9 6'],
    l: [0, 'M0 0V14'], o: [8, 'M4 6C1.6 6 0 7.7 0 10S1.6 14 4 14 8 12.3 8 10 6.4 6 4 6Z'],
    n: [7.4, 'M0 6V14M0 9.6C0 7.3 1.6 6 3.7 6S7.4 7.3 7.4 9.6V14'],
    d: [7.8, 'M7.8 10C7.8 7.6 6.1 6 4 6S0 7.7 0 10 1.7 14 4 14 7.8 12.4 7.8 10M7.8 0V14'],
    i: [0, 'M0 7V14M0 2.2V2.21'], k: [7, 'M0 0V14M6.6 6L.4 11.2M2.6 9.4L7 14'],
    e: [7.8, 'M.3 10H7.8C7.8 7.6 6.2 6 4 6S0 7.7 0 10 1.7 14 4.1 14C5.4 14 6.6 13.5 7.4 12.6'],
    S: [7.8, 'M7.1 2C6.3.7 5.2 0 3.9 0C1.9 0 .6 1.3.6 3.2C.6 7.5 7.8 5.9 7.8 10.4C7.8 12.6 6.2 14 4 14C2.4 14 1 13.2.1 11.8'],
    t: [5.6, 'M1.8 1.6V11.4C1.8 13.2 2.6 14 4.1 14C4.8 14 5.3 13.9 5.6 13.7M0 6.6H5.4'],
    a: [7.8, 'M7.8 10C7.8 7.6 6.1 6 4 6S0 7.7 0 10 1.7 14 4 14 7.8 12.4 7.8 10M7.8 6V14'],
    r: [5.4, 'M0 6V14M0 10C0 7.4 1.8 6 4 6C4.5 6 5 6.1 5.4 6.3'],
  };
  function glyphRun(str, track) {
    let x = 0, out = '';
    for (const ch of str) { const g = GL[ch]; out += '<path transform="translate(' + x.toFixed(2) + ' 0)" d="' + g[1] + '"/>'; x += g[0] + track; }
    return { svg: out, w: x - track };
  }
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suitUse = (s, x, y, w) => '<use href="#su' + s + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + w + '"/>';

  // logo: card mark + "Klondike Solitaire" in the same lettering as the cards
  (() => {
    const a = glyphRun('Klondike', 3.9), b = glyphRun('Solitaire', 3.9);
    const x1 = 27, x2 = x1 + a.w + 6.8, W = x2 + b.w + 2;
    const g = (x, run, back, front) =>
      '<g transform="translate(' + x + ' 0)" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<g stroke="' + back + '" stroke-width="5">' + run.svg + '</g><g stroke="' + front + '" stroke-width="2.7">' + run.svg + '</g></g>';
    el('title').innerHTML = '<svg viewBox="-3 -4.5 ' + (W + 6).toFixed(1) + ' 24" role="img" aria-label="Klondike Solitaire" focusable="false">' +
      '<g transform="translate(1 -2)"><rect x="7" y="0" width="12" height="17" rx="2.2" transform="rotate(13 13 8.5)" fill="#21405e" stroke="#e9b949" stroke-width=".9"/>' +
      '<g transform="rotate(-9 8 9)"><rect x="1.5" y="1" width="12" height="17" rx="2.2" fill="#fbfaf6" stroke="#0a1a1c" stroke-width=".8"/><use href="#su1" x="3.5" y="5.5" width="8" height="8" style="color:#c4203a"/></g></g>' +
      g(x1, a, '#0a1a1c', '#f6f3ea') + g(x2, b, '#0a1a1c', '#e9b949') + '</svg>';
  })();

  // ---------- card faces ----------
  function faceSVG(c) {
    const s = E.suitOf(c), r = E.rankOf(c), run = glyphRun(RANKS[r], 2.6);
    let h = '<svg viewBox="0 0 100 140" aria-hidden="true" focusable="false">' +
      '<g transform="translate(9 7.5) scale(' + (r === 10 ? 2.25 : 2.45) + ')" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">' + run.svg + '</g>' +
      suitUse(s, 61, 5, 32);
    if (r === 1) h += suitUse(s, 22, 52, 56);
    else if (r <= 10) h += suitUse(s, 28, 62, 44);
    else {
      // court cards: a framed panel with our own monoline crown (king), tiara (queen) or cap (jack)
      const crown = r === 13 ? 'M32 96V73l9 9 9-15 9 15 9-9v23z' : r === 12 ? 'M33 96c0-9-3-20-3-20l10 8 10-12 10 12 10-8s-3 11-3 20z' : 'M34 96l3-17c4-7 10-10 17-9 6 1 10 5 12 10l-1 16zM55 70c4-6 9-9 15-9';
      h += '<rect x="16" y="50" width="68" height="80" rx="9" fill="currentColor" fill-opacity=".07" stroke="currentColor" stroke-opacity=".38" stroke-width="1.6"/>' +
        '<path d="' + crown + '" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        suitUse(s, 38, 101, 24);
    }
    return h + '</svg>';
  }
  const board = el('board');
  const cardEl = [], slotEl = {};
  const SLOT_IDS = ['s', 'w', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
  for (const id of SLOT_IDS) {
    const d = document.createElement('div');
    d.className = 'slot ' + id[0];
    if (id[0] === 'f') d.innerHTML = '<svg aria-hidden="true" focusable="false"><use href="#su' + id[1] + '"/></svg>';
    if (id === 's') d.innerHTML = '<svg aria-hidden="true" focusable="false"><use href="#i-redo"/></svg>';
    d.dataset.p = id;
    board.appendChild(d);
    slotEl[id] = d;
  }
  for (let c = 0; c < 52; c++) {
    const d = document.createElement('div');
    d.className = 'c down s' + E.suitOf(c);
    d.dataset.c = c;
    d.innerHTML = '<div class="in">' + faceSVG(c) + '</div>';
    board.appendChild(d);
    cardEl.push(d);
  }

  // ---------- sound (Web Audio, generated) ----------
  let actx = null, noiseBuf = null;
  const soundLive = () => settings.sound && !Platform.audioMuted();
  function ac() {
    if (!soundLive()) return null;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume().catch(() => {});
    } catch (e) { actx = null; }
    return actx;
  }
  function noise(dur, vol, freq) {
    const a = ac(); if (!a) return;
    if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate * .25, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .9;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(t); s.stop(t + dur + .02);
  }
  function tone(freq, dur, type, vol, delay) {
    const a = ac(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + (delay || 0);
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + .03);
  }
  const PENT = [0, 2, 4, 7, 9];
  const sfx = {
    place() { noise(.05, .22, 1900); },
    draw() { noise(.08, .16, 1100); },
    flip() { noise(.035, .14, 3400); },
    found(r) { const n = r - 1, f = 392 * Math.pow(2, (PENT[n % 5] + 12 * Math.floor(n / 5)) / 12); tone(f, .22, 'triangle', .09); },
    bad() { tone(196, .14, 'sine', .08); tone(165, .16, 'sine', .07, .06); },
    win() { [0, 4, 7, 12, 16].forEach((s, i) => tone(523.25 * Math.pow(2, s / 12), .5, 'triangle', .08, i * .09)); },
  };

  // ---------- game state ----------
  // G: { st (engine state), seed, draw, daily ('' or 'YYYY-MM-DD'), winnable, time (ms), started, counted, won }
  let G = null;
  let busy = false, dealSeq = 0, lastTick = 0;
  const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const prettyDate = k => { const p = k.split('-'); const d = new Date(+p[0], +p[1] - 1, +p[2]); try { return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); } catch (e) { return k; } };
  function saveCur() {
    if (!G) return;
    store.set('cur', { v: 1, seed: G.seed, daily: G.daily, winnable: G.winnable, g: E.serialize(G.st), time: Math.round(G.time), started: G.started, counted: G.counted, won: G.won, ver: VERSION });
  }
  function loadCur() {
    const o = store.get('cur', null);
    if (!o || o.v !== 1 || !Number.isInteger(o.seed) || o.seed < 1 || o.won) return null;
    const st = E.restore(o.g);
    if (!st || E.isWon(st)) return null;
    return { st, seed: o.seed, draw: st.draw, daily: typeof o.daily === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.daily) ? o.daily : '', winnable: o.winnable === true,
      time: Number.isFinite(o.time) && o.time >= 0 ? o.time : 0, started: false, counted: o.counted === true, won: false };
  }

  // ---------- layout ----------
  let L = null; // { cw, ch, gap, wide, slots: {id: [x, y]}, fan: [dx, dy], tabTop, H }
  function layout() {
    const r = el('main').getBoundingClientRect();
    const W = r.width, H = r.height;
    const wide = innerWidth / Math.max(1, innerHeight) >= 1.22 && innerWidth >= 560;
    body.classList.toggle('wide', wide);
    const gap = Math.round(Math.max(4, Math.min(14, W * .012)));
    const pad = gap;
    let cw;
    if (!wide) cw = Math.min((W - 2 * pad - 6 * gap) / 7, (H - 2 * pad - gap) / (1.4 * 3.3), 124);
    // short landscape screens: foundations in a 2x2 block, so cards can be taller
    const quad = wide && H < 520;
    if (wide && !quad) cw = Math.min((W - 2 * pad - 8 * gap - 3 * gap) / 9, (H - 2 * pad - 3 * gap) / (1.4 * 4), 124);
    else if (quad) cw = Math.min((W - 2 * pad - 7 * gap - 5 * gap) / 10, (H - 2 * pad) / (1.4 * 3.3), 124); // 3.3 card heights: room for the longest possible column
    cw = Math.max(24, Math.floor(cw));
    const ch = Math.round(cw * 1.4);
    const slots = {};
    let fan, used, tabTop, ox;
    const left = settings.left;
    if (!wide) {
      used = 7 * cw + 6 * gap; ox = Math.round((W - used) / 2);
      const X = i => ox + i * (cw + gap);
      const y = pad;
      if (!left) { slots.s = [X(0), y]; slots.w = [X(1), y]; for (let s = 0; s < 4; s++) slots['f' + s] = [X(3 + s), y]; fan = [Math.round(cw * .34), 0]; }
      else { slots.s = [X(6), y]; slots.w = [X(5), y]; for (let s = 0; s < 4; s++) slots['f' + s] = [X(s), y]; fan = [-Math.round(cw * .34), 0]; }
      tabTop = y + ch + Math.round(gap * 1.8);
      for (let i = 0; i < 7; i++) slots['t' + i] = [X(i), tabTop];
    } else {
      const side = Math.round(gap * 2.5);
      const fw = quad ? 2 * cw + gap : cw; // width of the foundation block
      used = 8 * cw + fw + 6 * gap + 2 * side; ox = Math.round((W - used) / 2);
      const xs = left ? ox + fw + side + 7 * cw + 6 * gap + side : ox;
      const xt = left ? ox + fw + side : ox + cw + side;
      const xf = left ? ox : xt + 7 * cw + 6 * gap + side;
      slots.s = [xs, pad]; slots.w = [xs, pad + ch + gap];
      fan = [0, Math.round(ch * .22)];
      for (let s = 0; s < 4; s++) slots['f' + s] = quad ? [xf + (s % 2) * (cw + gap), pad + (s >> 1) * (ch + gap)] : [xf, pad + s * (ch + gap)];
      tabTop = pad;
      for (let i = 0; i < 7; i++) slots['t' + i] = [xt + i * (cw + gap), tabTop];
    }
    L = { cw, ch, gap, wide, quad, slots, fan, tabTop, H, W, pad };
    body.classList.toggle('narrowwide', wide && innerWidth < 900);
    board.style.setProperty('--cw', cw + 'px'); board.style.setProperty('--ch', ch + 'px');
    doc.style.setProperty('--bw', used + 'px');
    for (const id of SLOT_IDS) slotEl[id].style.transform = 'translate(' + slots[id][0] + 'px,' + slots[id][1] + 'px)';
    const fx = el('fx'), dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
  }
  // vertical spacing for one column, shrunk to fit the table height
  function pileSpacing(i) {
    const st = G.st, n = st.tab[i].length, dn = st.down[i], up = n - dn;
    let dd = L.ch * .12, du = L.ch * .31;
    const room = L.H - L.tabTop - L.pad - L.ch;
    const need = dn * dd + Math.max(0, up - 1) * du;
    if (need > room && need > 0) {
      const f = Math.max(0, room) / need;
      dd *= f; du *= f;
      if (du < L.ch * .17) { du = L.ch * .17; dd = up > 1 || dn ? Math.max(L.ch * .04, (room - (up - 1) * du) / Math.max(1, dn)) : dd; }
    }
    // never past the bottom of the table, even if the index strip gets thinner
    const total = dn * dd + Math.max(0, up - 1) * du;
    if (total > room && total > 0) { const f = Math.max(0, room) / total; dd *= f; du *= f; }
    return [dd, du];
  }

  // ---------- render ----------
  const loc = new Array(52); // [pileId, index]
  const pos = new Array(52); // [x, y]
  let prevDown = new Array(52).fill(true), prevPile = new Array(52).fill('');
  function computePositions() {
    const st = G.st, S = L.slots;
    const put = (c, pid, i, x, y, z) => { loc[c] = [pid, i]; pos[c] = [Math.round(x), Math.round(y), z]; };
    st.stock.forEach((c, i) => put(c, 's', i, S.s[0], S.s[1] - Math.floor(i / 8), 10 + i));
    const wn = st.waste.length, show = st.draw === 3 ? 3 : 1;
    st.waste.forEach((c, i) => { const k = Math.max(0, i - (wn - show)); put(c, 'w', i, S.w[0] + k * L.fan[0], S.w[1] + k * L.fan[1], 100 + i); });
    st.found.forEach((f, s) => f.forEach((c, i) => put(c, 'f' + s, i, S['f' + s][0], S['f' + s][1], 200 + i)));
    for (let t = 0; t < 7; t++) {
      const [dd, du] = pileSpacing(t);
      let y = S['t' + t][1];
      st.tab[t].forEach((c, i) => { put(c, 't' + t, i, S['t' + t][0], y, 300 + i); y += i < st.down[t] ? dd : du; });
    }
  }
  function isDown(c) { const [p, i] = loc[c]; return p === 's' || (p[0] === 't' && i < G.st.down[+p[1]]); }
  function render(o) {
    o = o || {};
    computePositions();
    for (let c = 0; c < 52; c++) {
      const e = cardEl[c], [x, y, z] = pos[c], dn = isDown(c), p = loc[c][0];
      if (e.classList.contains('drag')) continue;
      const moved = prevPile[c] && prevPile[c] !== p;
      e.style.transitionDelay = o.delay ? o.delay(c) + 'ms' : '';
      e.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      e.style.zIndex = moved && !o.noLift ? 2000 + z : z;
      if (moved && !o.noLift) { clearTimeout(e._zt); e._zt = setTimeout(() => { e.style.zIndex = pos[c][2]; }, 260 + (o.delay ? o.delay(c) : 0)); }
      if (dn !== e.classList.contains('down')) {
        e.classList.toggle('down', dn);
        if (!dn && prevDown[c] && !o.instant && !reduced) { e.classList.remove('flip'); void e.offsetWidth; e.classList.add('flip'); }
      }
      e.setAttribute('aria-label', dn ? 'face-down card' : E.cardName(c));
      prevDown[c] = dn; prevPile[c] = p;
    }
    slotEl.s.classList.toggle('empty', !G.st.stock.length);
    slotEl.s.querySelector('svg').style.visibility = !G.st.stock.length && G.st.waste.length ? 'visible' : 'hidden';
    refreshUI();
    placeCursor();
  }
  function refreshUI() {
    const st = G.st;
    el('moves').textContent = st.moves;
    const u = st.hist.length;
    const ub = el('undoN'); ub.hidden = !u; ub.textContent = u > 99 ? '99+' : u;
    el('undoBtn').disabled = !u || G.won || busy;
    el('undoBtn').setAttribute('aria-label', u ? 'Undo, ' + u + ' moves can be undone' : 'Undo');
    el('hintBtn').disabled = G.won || busy;
    el('restartBtn').disabled = busy || G.won || (!st.moves && !u);
    el('dealTxt').innerHTML = G.daily ? 'Daily ' + prettyDate(G.daily) : '<span class="dl">Deal </span>#' + G.seed;
    const tag = el('winTag');
    tag.hidden = false;
    tag.innerHTML = G.winnable ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span class="tw">Winnable</span>' : 'Draw ' + st.draw;
    tag.className = G.winnable ? 'tag' : 'tag plain';
    el('dealChip').setAttribute('aria-label', (G.daily ? 'Daily deal ' + G.daily : 'Deal ' + G.seed) + ', draw ' + st.draw + (G.winnable ? ', winnable' : '') + '. Choose a new deal.');
    el('dealChip').title = (G.daily ? 'Daily deal ' + G.daily + ', deal number ' + G.seed : 'Deal number ' + G.seed) + ', draw ' + st.draw + (G.winnable ? ', checked winnable' : '') + '. Choose a new deal.';
    el('autoBtn').hidden = !(E.allUp(st) && !G.won && !busy && !E.isWon(st));
    paintTime();
  }
  const fmt = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const paintTime = () => { el('time').textContent = fmt(G ? G.time : 0); };

  // ---------- timer and pause ----------
  const overlays = ['winOv', 'helpOv', 'setOv', 'statsOv', 'newOv'].map(el);
  const overlayOpen = () => overlays.some(o => o.classList.contains('show'));
  let paused = true;
  function setPaused() {
    const p = document.hidden || overlayOpen() || !G || !G.started || G.won;
    if (p !== paused) { paused = p; lastTick = performance.now(); if (p) Platform.gameplayStop(); else Platform.gameplayStart(); }
  }
  setInterval(() => {
    const now = performance.now();
    if (!paused && G) { G.time += Math.min(2000, now - lastTick); paintTime(); }
    lastTick = now;
  }, 250);
  setInterval(() => { if (!paused) saveCur(); }, 5000);

  // ---------- messages ----------
  let toastT = 0;
  function toast(msg, ms) { const t = el('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || 2200); }
  const say = msg => { const a = el('announce'); a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 30); };
  const pileName = p => p === 'w' ? 'the waste' : p === 's' ? 'the stock' : p[0] === 'f' ? 'the ' + E.SUIT_NAMES[+p[1]] + ' foundation' : 'column ' + (+p[1] + 1);

  // ---------- moves ----------
  function clearMarks() {
    for (const e of board.querySelectorAll('.hint, .tgt, .sel')) e.classList.remove('hint', 'tgt', 'sel');
  }
  // the one function every input uses (tap, drag, keys, hint replay, auto-complete, tests)
  function doMove(m, opt) {
    opt = opt || {};
    if (!G || G.won) return false;
    const st = G.st;
    const movedCard = m.a === 'mv' ? (m.src === 'w' ? st.waste[st.waste.length - 1] : m.src[0] === 't' ? st.tab[+m.src[1]][st.tab[+m.src[1]].length - m.n] : st.found[+m.src[1]][st.found[+m.src[1]].length - 1]) : -1;
    const before = opt.join ? null : JSON.parse(JSON.stringify({ stock: st.stock, waste: st.waste, found: st.found, tab: st.tab, down: st.down, draw: st.draw }));
    const info = E.play(st, m, opt.join);
    if (!info) return false;
    if (before) prevPos = before;
    clearMarks(); held = null;
    if (!G.started) { G.started = true; }
    if (!G.counted) { G.counted = true; stats[st.draw].played++; saveStats(); }
    if (!opt.quiet) {
      if (m.a === 'draw') sfx.draw();
      else if (m.dst[0] === 'f') sfx.found(E.rankOf(movedCard));
      else sfx.place();
      if (info.flip >= 0) setTimeout(sfx.flip, 70);
    }
    if (m.a === 'draw') say(info.recycle ? 'Waste turned over' : 'Drew ' + E.cardName(st.waste[st.waste.length - 1]));
    else say(E.cardName(movedCard) + (m.n > 1 ? ' and ' + (m.n - 1) + ' more' : '') + ' to ' + pileName(m.dst) + (info.flip >= 0 ? '. Card turned over in column ' + (info.flip + 1) : ''));
    // optional: obvious cards go up by themselves (one undo step with the move)
    if (settings.auto && !opt.noAuto) {
      let a, guard = 0;
      while ((a = E.autoMove(st)) && guard++ < 52) E.play(st, a, true);
    }
    render();
    setPaused();
    saveCur();
    if (E.isWon(st)) win();
    return true;
  }
  function bestMoveFor(pid, idx) {
    const st = G.st;
    if (pid === 's') return { a: 'draw' };
    let n = 1, c;
    if (pid === 'w') { if (idx !== st.waste.length - 1) return null; c = st.waste[idx]; }
    else if (pid[0] === 'f') { const f = st.found[+pid[1]]; if (idx !== f.length - 1) return null; c = f[idx]; }
    else { const i = +pid[1], p = st.tab[i]; if (idx < st.down[i]) return null; n = p.length - idx; c = p[idx]; }
    if (n === 1 && pid[0] !== 'f') { const m = { a: 'mv', src: pid, n: 1, dst: 'f' + E.suitOf(c) }; if (E.legal(st, m)) return m; }
    const from = pid[0] === 't' ? +pid[1] : -1;
    let empty = null;
    for (let k = 1; k <= 7; k++) {
      const j = ((from < 0 ? -1 : from) + k + 7) % 7;
      if (j === from) continue;
      const m = { a: 'mv', src: pid, n, dst: 't' + j };
      if (!E.legal(st, m)) continue;
      if (st.tab[j].length) return m;
      // a king already at the bottom of its column has nowhere better to go
      if (!empty && !(from >= 0 && idx === 0)) empty = m;
    }
    return empty;
  }
  function shake(cards) { if (reduced) return; for (const c of cards) { const e = cardEl[c]; e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); } }
  function runCards(pid, idx) {
    const st = G.st;
    if (pid[0] === 't') return st.tab[+pid[1]].slice(idx);
    if (pid === 'w') return [st.waste[idx]];
    if (pid[0] === 'f') return [st.found[+pid[1]][idx]];
    return [];
  }
  function tapCard(pid, idx) {
    const m = bestMoveFor(pid, idx);
    if (m && doMove(m)) return true;
    if (pid === 's' || (pid[0] === 't' && idx < G.st.down[+pid[1]])) return false;
    shake(runCards(pid, idx)); sfx.bad();
    return false;
  }

  // ---------- undo / restart / new ----------
  function undo() {
    if (!G || G.won || busy || overlayOpen() || !G.st.hist.length) return;
    E.undo(G.st); clearMarks(); held = null; hintMemo = null; prevPos = null;
    sfx.draw(); say('Move undone');
    render(); saveCur();
  }
  let armT = 0;
  function arm(btn, label, fn) {
    if (btn.classList.contains('armed')) { btn.classList.remove('armed'); btn.querySelector('.lbl').textContent = label; clearTimeout(armT); fn(); return; }
    btn.classList.add('armed'); btn.querySelector('.lbl').textContent = 'Sure?';
    clearTimeout(armT); armT = setTimeout(() => { btn.classList.remove('armed'); btn.querySelector('.lbl').textContent = label; }, 3000);
  }
  function restart() {
    if (!G || busy || G.won || overlayOpen()) return;
    G.st = E.deal(G.seed, G.st.draw); G.time = 0; G.started = false; G.won = false;
    held = null; hintMemo = null; prevPos = null; clearMarks(); say('Deal restarted');
    dealAnim(); saveCur(); setPaused();
  }
  // leaving an unfinished counted game breaks the streak
  function abandon() { if (G && G.counted && !G.won) { stats[G.st.draw].streak = 0; saveStats(); } }

  // deal search in a worker, so the page never freezes; falls back to the page if workers are blocked
  const NODES = 40000;
  let worker = null, wid = 0;
  const waiting = new Map();
  function getWorker() {
    if (worker === false) return null;
    if (worker) return worker;
    try {
      const src = el('engine').textContent + '\nonmessage=function(e){var d=e.data,r=KlondikeEngine.findDeal(d.start,d.draw,d.tries,d.nodes);postMessage({id:d.id,r:{seed:r.seed,winnable:r.winnable,tried:r.tried}});};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = e => { const f = waiting.get(e.data.id); if (f) { waiting.delete(e.data.id); f(e.data.r); } };
      worker.onerror = () => { worker = false; for (const [, f] of waiting) f(null); waiting.clear(); };
      return worker;
    } catch (e) { worker = false; return null; }
  }
  function findDeal(start, draw, tries, seq) {
    return new Promise(res => {
      const sync = () => { const r = E.findDeal(start, draw, tries, NODES); res({ seed: r.seed, winnable: r.winnable, tried: r.tried }); };
      const w = getWorker();
      if (!w) { setTimeout(sync, 20); return; }
      const id = ++wid;
      const t = setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); if (seq === dealSeq) sync(); else res(null); } }, 6000);
      waiting.set(id, r => { clearTimeout(t); if (r) res(r); else sync(); });
      w.postMessage({ id, start, draw, tries, nodes: NODES });
    });
  }
  function startGame(kind, num) {
    const draw = settings.draw, seq = ++dealSeq;
    abandon();
    closeAll();
    busy = true; held = null; clearMarks();
    let start, tries, daily = '';
    if (kind === 'daily') { daily = todayKey(); const p = daily.split('-'); start = E.dailyStart(+p[0], +p[1], +p[2], draw); tries = 40; }
    else if (kind === 'num') { start = num; tries = 1; }
    else { start = 1 + Math.floor(Math.random() * 9999999); tries = 25; }
    const slow = setTimeout(() => toast('Shuffling a winnable deal…', 4000), 250);
    if (G) { gather(); refreshUI(); }
    hintMemo = null; prevPos = null;
    findDeal(start, draw, tries, seq).then(r => {
      clearTimeout(slow);
      if (seq !== dealSeq || !r) return;
      el('toast').classList.remove('show');
      busy = false;
      const winnable = r.winnable;
      const seed = kind === 'num' ? num : r.seed;
      G = { st: E.deal(seed, draw), seed, draw, daily, winnable, time: 0, started: false, counted: false, won: false };
      say((daily ? 'Daily deal' : 'Deal ' + seed) + ', draw ' + draw + (winnable ? ', winnable' : ''));
      dealAnim(); saveCur(); setPaused();
      if (kind === 'num' && !winnable) toast('Deal ' + seed + ': the solver did not find a win for this one.', 2600);
    });
  }
  function gather() {
    // all cards back to the stock while the next deal is found
    for (let c = 0; c < 52; c++) { const e = cardEl[c]; e.classList.add('down'); e.style.transitionDelay = ''; e.style.zIndex = 10 + c; e.style.transform = 'translate(' + L.slots.s[0] + 'px,' + L.slots.s[1] + 'px)'; prevDown[c] = true; prevPile[c] = 's'; }
  }
  function dealAnim() {
    if (reduced) { prevPile.fill(''); render({ instant: true }); return; }
    gather();
    void board.offsetWidth;
    body.classList.add('dealing');
    // deal order: row by row across the columns
    const order = new Map(); let k = 0;
    for (let r = 0; r < 7; r++) for (let i = r; i < 7; i++) { const c = G.st.tab[i][r]; if (c !== undefined) order.set(c, k++); }
    prevPile.fill('');
    render({ delay: c => order.has(c) ? order.get(c) * 28 : 0, noLift: true });
    setTimeout(() => { body.classList.remove('dealing'); for (const e of cardEl) e.style.transitionDelay = ''; }, 28 * 28 + 400);
  }

  // ---------- hint ----------
  // hint: follows one solver plan step by step (engine), never steps back into the previous position
  let hintMemo = null, prevPos = null;
  function hint() {
    if (!G || G.won || busy || overlayOpen()) return;
    clearMarks();
    const st = G.st;
    const h = E.hint(st, hintMemo, prevPos, 40000);
    hintMemo = h.memo;
    const m = h.m;
    if (!m) { toast(h.kind === 'won' ? 'All done.' : 'No useful moves left. Undo or start a new game.', 2600); sfx.bad(); return; }
    if (m.a === 'draw') {
      const msg = st.stock.length ? 'Draw from the stock.' : 'Turn the waste back over.';
      toast(h.kind === 'fallback' ? 'No clear move on the table. ' + msg : msg);
      (st.stock.length ? cardEl[st.stock[st.stock.length - 1]] : slotEl.s).classList.add('hint');
      return;
    }
    const src = m.src, cs = src === 'w' ? [st.waste[st.waste.length - 1]] : src[0] === 'f' ? [st.found[+src[1]][st.found[+src[1]].length - 1]] : st.tab[+src[1]].slice(-m.n);
    for (const c of cs) cardEl[c].classList.add('hint');
    const dp = m.dst[0] === 'f' ? st.found[+m.dst[1]] : st.tab[+m.dst[1]];
    (dp.length ? cardEl[dp[dp.length - 1]] : slotEl[m.dst]).classList.add('tgt');
    toast(E.cardName(cs[0]) + (cs.length > 1 ? ' and the cards on it' : '') + ' to ' + pileName(m.dst) + '.');
  }

  // ---------- auto-complete ----------
  function autoFinish() {
    if (!G || G.won || busy) return;
    const r = E.solve(G.st, { maxNodes: 60000 });
    if (!r.ok) { toast('There is no clear finish from here yet. Keep going.'); return; }
    busy = true; refreshUI();
    const ms = r.moves.slice();
    const step = () => {
      if (!G || !ms.length || G.won) { busy = false; if (G && !G.won) refreshUI(); return; }
      doMove(ms.shift(), { noAuto: true, quiet: ms.length % 2 === 1 });
      setTimeout(step, reduced ? 0 : 75);
    };
    step();
  }

  // ---------- win ----------
  function win() {
    G.won = true; busy = false;
    const s = stats[G.st.draw], t = Math.round(G.time), mv = G.st.moves;
    const newT = s.bestTime === null || t < s.bestTime, newM = s.bestMoves === null || mv < s.bestMoves;
    s.won++; s.streak++; if (s.streak > s.bestStreak) s.bestStreak = s.streak;
    if (newT) s.bestTime = t; if (newM) s.bestMoves = mv;
    saveStats();
    if (G.daily) { const d = store.get('dailyWins', {}) || {}; d[G.daily + '/' + G.st.draw] = 1; const keys = Object.keys(d).sort().slice(-60); const o = {}; keys.forEach(k => { o[k] = 1; }); store.set('dailyWins', o); }
    saveCur(); setPaused(); refreshUI();
    Platform.happytime();
    sfx.win();
    el('wTime').textContent = fmt(t); el('wMoves').textContent = mv;
    const first = s.won === 1;
    el('bestT').hidden = !newT || first; el('bestM').hidden = !newM || first;
    el('winSub').textContent = (G.daily ? 'Daily deal, ' + prettyDate(G.daily) : 'Deal ' + G.seed) + ', draw ' + G.st.draw;
    el('winLine').textContent = first ? 'Your first win with draw ' + G.st.draw + '.' : s.streak > 1 ? 'Win streak: ' + s.streak + ' in a row.' : 'Wins so far: ' + s.won + '.';
    say('You won in ' + mv + ' moves and ' + fmt(t) + '.');
    const seq = dealSeq;
    celebrate(() => { if (seq === dealSeq && G.won) openOv('winOv', 'winNew'); });
  }
  // our celebration: brass sparks rise from the foundations while one aurora ribbon sweeps the table
  function celebrate(done) {
    if (reduced) { done(); return; }
    const cv = el('fx'), x = cv.getContext('2d'), dpr = cv.width / Math.max(1, L.W);
    const t0 = performance.now(), D = 2300, sparks = [];
    for (let s = 0; s < 4; s++) {
      const [sx, sy] = L.slots['f' + s];
      for (let k = 0; k < 16; k++) sparks.push({ x: sx + Math.random() * L.cw, y: sy + L.ch * (.2 + Math.random() * .7), vx: (Math.random() - .5) * .06, vy: -(.05 + Math.random() * .12), r: 1.2 + Math.random() * 2.2, d: s * 140 + Math.random() * 500 });
    }
    // the kings glow and swell in place (no lift: it would be cut off at the table edge)
    for (let s = 0; s < 4; s++) { const e = cardEl[s * 13 + 12]; e.classList.remove('cheer'); void e.offsetWidth; e.style.animationDelay = ''; e.classList.add('cheer'); e.querySelector('.in').style.animationDelay = s * 120 + 'ms'; }
    const seq = dealSeq;
    let shown = false;
    const frame = now => {
      const t = now - t0;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, L.W, L.H);
      const p = Math.min(1, t / D), env = Math.sin(Math.PI * p);
      // ribbon: three soft bands, travelling left to right
      for (let b = 0; b < 3; b++) {
        const g = x.createLinearGradient(0, 0, L.W, 0);
        const hue = ['127,224,192', '150,170,255', '233,185,73'][b];
        const head = -0.3 + p * 1.6;
        g.addColorStop(Math.max(0, Math.min(1, head - .5)), 'rgba(' + hue + ',0)');
        g.addColorStop(Math.max(0, Math.min(1, head - .15)), 'rgba(' + hue + ',' + (.22 * env).toFixed(3) + ')');
        g.addColorStop(Math.max(0, Math.min(1, head)), 'rgba(' + hue + ',0)');
        x.fillStyle = g;
        x.beginPath();
        const base = L.H * (.22 + b * .1), amp = L.H * .06;
        for (let i = 0; i <= 40; i++) { const xx = L.W * i / 40; x.lineTo(xx, base + Math.sin(i * .35 + t * .002 + b) * amp); }
        for (let i = 40; i >= 0; i--) { const xx = L.W * i / 40; x.lineTo(xx, base + L.H * .08 + Math.sin(i * .3 + t * .0017 + b * 2) * amp); }
        x.closePath(); x.fill();
      }
      for (const s of sparks) {
        const tt = t - s.d; if (tt < 0 || tt > 1500) continue;
        const a = 1 - tt / 1500;
        x.fillStyle = 'rgba(233,185,73,' + a.toFixed(3) + ')';
        x.beginPath(); x.arc(s.x + s.vx * tt, s.y + s.vy * tt, s.r * (0.6 + a * .4), 0, 6.283); x.fill();
      }
      if (t > 900 && !shown) { shown = true; done(); }
      if (t < D && seq === dealSeq) requestAnimationFrame(frame);
      else { x.clearRect(0, 0, L.W, L.H); for (let s = 0; s < 4; s++) cardEl[s * 13 + 12].classList.remove('cheer'); }
    };
    requestAnimationFrame(frame);
  }

  // ---------- pointer input: drag and tap ----------
  let drag = null, lastMoveTap = { t: 0, x: 0, y: 0 };
  // which card is at this table point, by where cards belong (pos), topmost first
  function hitAt(x, y) {
    let best = -1, bz = -1;
    for (let c = 0; c < 52; c++) { const p = pos[c]; if (p && x >= p[0] && x <= p[0] + L.cw && y >= p[1] && y <= p[1] + L.ch && p[2] > bz) { bz = p[2]; best = c; } }
    return best;
  }
  board.addEventListener('pointerdown', e => {
    if (!G || busy || G.won || drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (document.activeElement !== board) board.focus({ preventScroll: true });
    engaged = true;
    const now = performance.now();
    // the second tap of a double tap lands where the card used to be: ignore it
    if (now - lastMoveTap.t < 330 && Math.abs(e.clientX - lastMoveTap.x) < 24 && Math.abs(e.clientY - lastMoveTap.y) < 24) return;
    const br = board.getBoundingClientRect(), px = e.clientX - br.left, py = e.clientY - br.top;
    const c = hitAt(px, py);
    let pid, idx;
    if (c >= 0) { [pid, idx] = loc[c]; }
    else { const [sx, sy] = L.slots.s; if (!(px >= sx && px <= sx + L.cw && py >= sy && py <= sy + L.ch)) return; pid = 's'; idx = -1; }
    if (held) { // keyboard selection active: a click drops it there
      held = null; clearMarks();
    }
    const cards = pid === 's' ? [] : pid[0] === 't' ? (idx >= G.st.down[+pid[1]] ? G.st.tab[+pid[1]].slice(idx) : []) : pid === 'w' ? (idx === G.st.waste.length - 1 ? [c] : []) : (idx === G.st.found[+pid[1]].length - 1 ? [c] : []);
    drag = { id: e.pointerId, pid, idx, cards, x0: e.clientX, y0: e.clientY, on: false };
    try { board.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault();
  });
  board.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !drag.cards.length) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.on) {
      if (dx * dx + dy * dy < 36) return;
      drag.on = true; clearMarks(); board.classList.add('dragging');
      drag.cards.forEach((c, k) => { const ce = cardEl[c]; ce.classList.add('drag'); ce.style.zIndex = 3000 + k; ce.style.transitionDelay = ''; });
    }
    drag.dx = dx; drag.dy = dy;
    drag.cards.forEach(c => { cardEl[c].style.transform = 'translate(' + (pos[c][0] + dx) + 'px,' + (pos[c][1] + dy) + 'px)'; });
    // light up the pile it would land on
    const t = dropTarget();
    for (const x of board.querySelectorAll('.tgt')) x.classList.remove('tgt');
    if (t) { const p = t[0] === 'f' ? G.st.found[+t[1]] : G.st.tab[+t[1]]; (p.length ? cardEl[p[p.length - 1]] : slotEl[t]).classList.add('tgt'); }
  });
  function dropTarget() {
    const c = drag.cards[0], x = pos[c][0] + drag.dx, y = pos[c][1] + drag.dy, w = L.cw, h = L.ch;
    let bestId = null, bestA = 0;
    const ids = ['t0', 't1', 't2', 't3', 't4', 't5', 't6'];
    if (drag.cards.length === 1) ids.push('f' + E.suitOf(c), 'f0', 'f1', 'f2', 'f3');
    for (const id of ids) {
      const [sx, sy] = L.slots[id];
      let top = sy, bot = sy + h;
      if (id[0] === 't') { const p = G.st.tab[+id[1]]; if (p.length) { const last = p[p.length - 1]; bot = pos[last][1] + h; } bot = Math.max(bot, sy + h); if (id === drag.pid) continue; top = sy - h * .3; bot += h * .6; }
      const ox = Math.max(0, Math.min(x + w, sx + w) - Math.max(x, sx)), oy = Math.max(0, Math.min(y + h, bot) - Math.max(y, top));
      const a = ox * oy;
      if (a <= bestA) continue;
      const dst = id[0] === 'f' ? 'f' + E.suitOf(c) : id;
      if (!E.legal(G.st, { a: 'mv', src: drag.pid, n: drag.cards.length, dst })) continue;
      bestA = a; bestId = dst;
    }
    return bestA > w * h * .08 ? bestId : null;
  }
  function endDrag(e, cancel) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null;
    board.classList.remove('dragging');
    for (const x of board.querySelectorAll('.tgt')) x.classList.remove('tgt');
    if (d.on) {
      d.cards.forEach(c => cardEl[c].classList.remove('drag'));
      drag = d; const t = cancel ? null : dropTarget(); drag = null;
      if (!t || !doMove({ a: 'mv', src: d.pid, n: d.cards.length, dst: t })) { if (!cancel && d.dx * d.dx + d.dy * d.dy > 900) sfx.bad(); render(); }
      return;
    }
    if (cancel) return;
    const before = G.st.moves;
    tapCard(d.pid, d.idx);
    if (G.st.moves !== before && d.pid !== 's') lastMoveTap = { t: performance.now(), x: d.x0, y: d.y0 };
  }
  board.addEventListener('pointerup', e => endDrag(e, false));
  board.addEventListener('pointercancel', e => endDrag(e, true));
  board.addEventListener('lostpointercapture', e => { if (drag && drag.id === e.pointerId) endDrag(e, false); });
  board.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- keyboard ----------
  // cursor: zone 'top' (stock, waste, foundations, in screen order) or 'tab' (column i, card depth)
  let cur = { zone: 'tab', i: 0, depth: -1 }, held = null, engaged = !embedded;
  const topOrder = () => ['s', 'w', 'f0', 'f1', 'f2', 'f3'].sort((a, b) => (L.slots[a][0] - L.slots[b][0]) || (L.slots[a][1] - L.slots[b][1]));
  const nearest = (ids, x) => ids.reduce((b, id, i) => Math.abs(L.slots[id][0] - x) < Math.abs(L.slots[ids[b]][0] - x) ? i : b, 0);
  function curTarget() {
    if (cur.zone === 'top') return topOrder()[cur.i];
    return 't' + cur.i;
  }
  function placeCursor() {
    const k = el('kcur');
    if (!G || !L) return;
    const id = curTarget();
    let x, y, h = L.ch;
    const st = G.st;
    if (id[0] === 't') {
      const p = st.tab[+id[1]];
      if (!p.length) { [x, y] = L.slots[id]; }
      else {
        const d = cur.depth < 0 || cur.depth >= p.length ? p.length - 1 : Math.max(cur.depth, st.down[+id[1]]);
        cur.depth = d;
        [x, y] = pos[p[d]];
        h = pos[p[p.length - 1]][1] + L.ch - y;
      }
    } else if (id === 'w' && st.waste.length) { [x, y] = pos[st.waste[st.waste.length - 1]]; }
    else [x, y] = L.slots[id];
    k.style.width = L.cw + 'px'; k.style.height = h + 'px';
    k.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    k.classList.toggle('on', true);
    k.classList.toggle('hold', !!held);
  }
  function keyPick() {
    const id = curTarget(), st = G.st;
    if (held) {
      if (held.pid === id) { held = null; clearMarks(); placeCursor(); return; }
      let dst = id;
      if (id[0] === 'f') dst = 'f' + E.suitOf(held.cards[0]);
      const m = { a: 'mv', src: held.pid, n: held.cards.length, dst };
      const h = held;
      if (!doMove(m)) { toast("Can't go there."); sfx.bad(); held = h; }
      placeCursor();
      return;
    }
    if (id === 's') { doMove({ a: 'draw' }); return; }
    let idx;
    if (id === 'w') idx = st.waste.length - 1;
    else if (id[0] === 'f') idx = st.found[+id[1]].length - 1;
    else idx = cur.depth;
    if (idx < 0) return;
    const cards = runCards(id, idx);
    if (!cards.length || (id[0] === 't' && idx < st.down[+id[1]])) return;
    held = { pid: id, cards };
    clearMarks(); for (const c of cards) cardEl[c].classList.add('sel');
    say('Picked up ' + E.cardName(cards[0]) + (cards.length > 1 ? ' and ' + (cards.length - 1) + ' more' : '') + '. Move to a pile and press Enter.');
    placeCursor();
  }
  function keyBest() {
    const id = curTarget(), st = G.st;
    if (id === 's') { doMove({ a: 'draw' }); return; }
    const idx = id === 'w' ? st.waste.length - 1 : id[0] === 'f' ? st.found[+id[1]].length - 1 : cur.depth;
    if (idx >= 0) tapCard(id, idx);
  }
  function moveCur(dir) {
    const st = G.st;
    if (dir === 'left' || dir === 'right') {
      const d = dir === 'left' ? -1 : 1;
      if (cur.zone === 'top') cur.i = (cur.i + d + 6) % 6;
      else { cur.i = (cur.i + d + 7) % 7; cur.depth = -1; }
    } else if (dir === 'up') {
      if (cur.zone === 'tab') {
        const p = st.tab[cur.i], dn = st.down[cur.i];
        if (p.length && cur.depth > dn) cur.depth--;
        else { cur.zone = 'top'; cur.i = nearest(topOrder(), L.slots['t' + cur.i][0]); }
      }
    } else if (dir === 'down') {
      if (cur.zone === 'top') { cur.zone = 'tab'; cur.i = nearest(['t0', 't1', 't2', 't3', 't4', 't5', 't6'], L.slots[topOrder()[cur.i]][0]); cur.depth = st.tab[cur.i].length ? st.down[cur.i] : -1; }
      else { const p = st.tab[cur.i]; if (cur.depth < p.length - 1) cur.depth++; }
    }
    placeCursor();
    const id = curTarget();
    let desc = pileName(id);
    if (id[0] === 't') { const p = st.tab[cur.i]; desc += p.length ? ', ' + E.cardName(p[cur.depth]) + (cur.depth < p.length - 1 ? ', ' + (p.length - 1 - cur.depth) + ' cards on it' : '') : ', empty'; }
    else if (id === 'w') desc += st.waste.length ? ', ' + E.cardName(st.waste[st.waste.length - 1]) : ', empty';
    else if (id === 's') desc += ', ' + st.stock.length + ' cards';
    else { const f = st.found[+id[1]]; desc += f.length ? ', up to ' + E.cardName(f[f.length - 1]) : ', empty'; }
    say(desc);
  }
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) { if (e.key === 'Escape') closeAll(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (overlayOpen()) {
      if (e.key === 'Escape') { e.preventDefault(); if (el('winOv').classList.contains('show')) return; closeAll(); }
      return;
    }
    if (!G || !engaged) return;
    const k = e.key, onBoard = document.activeElement === board;
    const arrows = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    if (arrows[k] && onBoard) { e.preventDefault(); if (!busy && !G.won) moveCur(arrows[k]); return; }
    if ((k === 'Enter' || k === ' ') && onBoard) { e.preventDefault(); if (!busy && !G.won) keyPick(); return; }
    if (k === 'Escape' && held) { held = null; clearMarks(); placeCursor(); return; }
    const l = k.toLowerCase();
    if (l === 'u' || l === 'z') { undo(); return; }
    if (l === 'h') { hint(); return; }
    if (l === 'n') { openNew(); return; }
    if (l === 'd' && !busy && !G.won) { doMove({ a: 'draw' }); return; }
    if (l === 'a' && onBoard && !busy && !G.won) keyBest();
  });
  addEventListener('pointerdown', () => doc.classList.add('mouse'), true);
  addEventListener('keydown', () => doc.classList.remove('mouse'), true);
  board.addEventListener('focus', () => { engaged = true; placeCursor(); });

  // ---------- dialogs ----------
  let lastFocus = null;
  // while a dialog is open, everything behind it is out of reach (mouse, touch and Tab)
  const behind = () => [document.querySelector('header'), board, document.querySelector('.controls'), document.querySelector('footer')];
  function setInert(on) { for (const n of behind()) { if (!n) continue; if (on) { n.setAttribute('inert', ''); n.setAttribute('aria-hidden', 'true'); } else { n.removeAttribute('inert'); n.removeAttribute('aria-hidden'); } } }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const o = overlays.find(x => x.classList.contains('show'));
    if (!o) return;
    const f = [...o.querySelectorAll('button, input, [tabindex]')].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
  });
  function openOv(id, focusId) {
    overlays.forEach(o => o.classList.remove('show'));
    lastFocus = document.activeElement;
    el(id).classList.add('show');
    setInert(true);
    setPaused();
    const f = el(focusId);
    if (f) f.focus({ preventScroll: true });
  }
  function closeAll() {
    const was = overlayOpen();
    overlays.forEach(o => o.classList.remove('show'));
    setInert(false);
    setPaused();
    if (was && engaged) board.focus({ preventScroll: true });
  }
  // How to play: one panel on wide screens; on phones and short screens, three pages (Rules, Controls, Deals).
  const helpSheet = el('helpOv').querySelector('.sheet');
  const pagedMq = matchMedia('(max-width: 639px), (max-height: 500px), (max-width: 999px) and (max-height: 700px)');
  let helpPage = 0;
  (() => { let pg = 0; for (const n of el('helpBody').children) { if (n.tagName === 'H3' && n !== el('helpBody').querySelector('h3')) pg++; n.dataset.pg = pg; } })();
  function paintHelp() {
    const paged = pagedMq.matches;
    helpSheet.classList.toggle('paged', paged);
    for (let i = 0; i < 3; i++) helpSheet.classList.toggle('pg' + i, paged && helpPage === i);
    el('helpBack').hidden = !paged;
    el('helpBack').textContent = helpPage === 0 ? 'Skip' : 'Back';
    el('helpDots').hidden = !paged;
    [...el('helpDots').children].forEach((d, i) => d.classList.toggle('on', i === helpPage));
    el('helpClose').textContent = paged && helpPage < 2 ? 'Next' : 'Play';
    el('helpBody').scrollTop = 0;
  }
  pagedMq.addEventListener('change', paintHelp);
  function closeHelp() { store.set('seenHelp', true); closeAll(); }
  function openHelp() { helpPage = 0; paintHelp(); openOv('helpOv', 'helpClose'); }
  el('helpBtn').addEventListener('click', openHelp);
  el('helpClose').addEventListener('click', () => { if (pagedMq.matches && helpPage < 2) { helpPage++; paintHelp(); el('helpClose').focus({ preventScroll: true }); } else closeHelp(); });
  el('helpBack').addEventListener('click', () => { if (helpPage === 0) closeHelp(); else { helpPage--; paintHelp(); } });
  function openNew() {
    if ((busy && G && !G.won) || overlayOpen()) return;
    const inPlay = G && G.counted && !G.won;
    el('newLead').textContent = inPlay ? 'This ends the game in progress and counts as a loss for your streak.' : 'Pick a deal. Every new deal is checked by our solver first.';
    el('nDraw').textContent = 'Draw ' + settings.draw;
    const dk = todayKey(), dw = store.get('dailyWins', {}) || {};
    el('nDate').textContent = prettyDate(dk) + (dw[dk + '/' + settings.draw] ? ', won' : '');
    el('nNum').value = '';
    openOv('newOv', 'nRandom');
  }
  el('newBtn').addEventListener('click', openNew);
  el('dealChip').addEventListener('click', openNew);
  el('newClose').addEventListener('click', closeAll);
  el('nRandom').addEventListener('click', () => Platform.gameBreak(() => startGame('random')));
  el('nDaily').addEventListener('click', () => Platform.gameBreak(() => startGame('daily')));
  el('nForm').addEventListener('submit', e => {
    e.preventDefault();
    const n = parseInt(el('nNum').value, 10);
    if (!(n >= 1 && n <= 999999999)) { toast('Type a deal number from 1 to 999999999.'); return; }
    Platform.gameBreak(() => startGame('num', n));
  });
  el('winNew').addEventListener('click', () => Platform.gameBreak(() => startGame('random')));
  el('winDaily').addEventListener('click', () => Platform.gameBreak(() => startGame('daily')));
  el('undoBtn').addEventListener('click', undo);
  el('hintBtn').addEventListener('click', hint);
  el('autoBtn').addEventListener('click', autoFinish);
  el('restartBtn').addEventListener('click', () => { if (!G || busy) return; if (!G.st.moves && !G.st.hist.length) return; arm(el('restartBtn'), 'Restart', restart); });
  for (const o of overlays) o.addEventListener('pointerdown', e => { if (e.target === o && o.id !== 'winOv') closeAll(); });

  // settings
  function paintSettings() {
    el('d1').setAttribute('aria-checked', settings.draw === 1); el('d3').setAttribute('aria-checked', settings.draw === 3);
    el('oSound').setAttribute('aria-checked', settings.sound); el('oFour').setAttribute('aria-checked', settings.four);
    el('oLeft').setAttribute('aria-checked', settings.left); el('oAuto').setAttribute('aria-checked', settings.auto);
    body.classList.toggle('four', settings.four);
    paintSound();
  }
  function paintSound() {
    const b = el('soundBtn'), on = soundLive();
    b.setAttribute('aria-pressed', on);
    b.title = on ? 'Sound on' : 'Sound off';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/>' + (on ? '<path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M17 9.5l5 5M22 9.5l-5 5"/>') + '</svg>';
  }
  el('setBtn').addEventListener('click', () => { el('setNote').textContent = ''; openOv('setOv', 'setClose'); });
  el('setClose').addEventListener('click', closeAll);
  const setDraw = d => {
    if (settings.draw === d) return;
    settings.draw = d; saveSettings(); paintSettings();
    el('setNote').textContent = G && G.st.draw !== d ? 'Draw ' + d + ' starts with your next deal.' : '';
  };
  el('d1').addEventListener('click', () => setDraw(1));
  el('d3').addEventListener('click', () => setDraw(3));
  el('oSound').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); paintSettings(); if (settings.sound) sfx.place(); });
  el('soundBtn').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); paintSettings(); if (settings.sound) sfx.place(); });
  el('oFour').addEventListener('click', () => { settings.four = !settings.four; saveSettings(); paintSettings(); });
  el('oLeft').addEventListener('click', () => { settings.left = !settings.left; saveSettings(); paintSettings(); layout(); render({ noLift: true }); });
  el('oAuto').addEventListener('click', () => { settings.auto = !settings.auto; saveSettings(); paintSettings(); });
  Platform.onAudioMutedChange(paintSound);

  // stats
  function paintStats() {
    const rows = [['Played', s => s.played], ['Won', s => s.won], ['Win rate', s => s.played ? Math.round(100 * s.won / s.played) + '%' : '–'],
      ['Best time', s => s.bestTime === null ? '–' : fmt(s.bestTime)], ['Fewest moves', s => s.bestMoves === null ? '–' : s.bestMoves],
      ['Current streak', s => s.streak], ['Best streak', s => s.bestStreak]];
    el('statsBody').innerHTML = rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1](stats[1]) + '</td><td>' + r[1](stats[3]) + '</td></tr>').join('');
  }
  el('statsBtn').addEventListener('click', () => { paintStats(); const b = el('statsReset'); b.textContent = 'Reset'; b.classList.remove('armed'); openOv('statsOv', 'statsClose'); });
  el('statsClose').addEventListener('click', closeAll);
  el('statsReset').addEventListener('click', () => {
    const b = el('statsReset');
    if (b.textContent !== 'Sure?') { b.textContent = 'Sure?'; return; }
    stats = cleanStats(null); if (G && G.counted && !G.won) { stats[G.st.draw].played = 1; } saveStats(); paintStats(); b.textContent = 'Reset';
  });

  // full screen (same pattern as our other games)
  const fsb = el('fsBtn');
  if (Platform.showFullscreenButton && (document.fullscreenEnabled || document.webkitFullscreenEnabled) && (doc.requestFullscreen || doc.webkitRequestFullscreen)) {
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const paintFs = () => {
      const on = isFs();
      fsb.title = on ? 'Leave full screen' : 'Full screen'; fsb.setAttribute('aria-label', fsb.title);
      fsb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="' + (on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5') + '"/></svg>';
    };
    fsb.hidden = false; paintFs();
    fsb.addEventListener('click', () => {
      try {
        if (isFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else { const r = (doc.requestFullscreen || doc.webkitRequestFullscreen).call(doc); if (r && r.catch) r.catch(() => {}); }
      } catch (e) {}
    });
    document.addEventListener('fullscreenchange', paintFs); document.addEventListener('webkitfullscreenchange', paintFs);
  }

  // ---------- boot ----------
  let rfT = 0;
  const onResize = () => { cancelAnimationFrame(rfT); rfT = requestAnimationFrame(() => { layout(); if (G) render({ noLift: true }); }); };
  addEventListener('resize', onResize);
  addEventListener('orientationchange', onResize);
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(el('main'));
  document.addEventListener('visibilitychange', () => { setPaused(); if (document.hidden) saveCur(); });
  addEventListener('pagehide', saveCur);
  if (rmq) { const f = () => { reduced = rmq.matches; }; if (rmq.addEventListener) rmq.addEventListener('change', f); else if (rmq.addListener) rmq.addListener(f); }

  paintSettings();
  layout();
  const saved = loadCur();
  if (saved) { G = saved; prevPile.fill(''); render({ instant: true, noLift: true }); }
  else {
    // first deal: show an empty table at once, deal when the solver answers
    G = { st: E.deal(1, settings.draw), seed: 1, draw: settings.draw, daily: '', winnable: false, time: 0, started: false, counted: false, won: false };
    gather(); refreshUI();
    startGame('random');
  }
  if (!store.get('seenHelp', false)) openHelp();
  setPaused();
  if (!embedded) { if (overlayOpen()) el('helpClose').focus({ preventScroll: true }); else board.focus({ preventScroll: true }); }

  // hooks for automated tests, only on local copies
  const host = location.hostname;
  if (location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1') {
    window.Klondike = {
      version: VERSION,
      state: () => ({ seed: G.seed, draw: G.st.draw, daily: G.daily, winnable: G.winnable, moves: G.st.moves, time: Math.round(G.time), won: G.won, busy, allUp: E.allUp(G.st), pos: E.encode(G.st), undo: G.st.hist.length, layout: L && { cw: L.cw, ch: L.ch, wide: L.wide } }),
      doMove, undo, hint, autoFinish, startGame, tapCard,
      solve: () => E.solve(G.st, { maxNodes: 100000 }),
      cardRect: c => cardEl[c].getBoundingClientRect(),
      loc: c => loc[c],
    };
  }
};
(() => {
  const ready = Platform.init();
  if (ready && typeof ready.then === 'function') ready.then(runGame, runGame); else runGame();
})();
