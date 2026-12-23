/* 101 okey motoru: taşlar, per denetimi, el açma, işleme, ceza, puan, bot. engine.js bunu çağırır; ağ ve arayüzden habersizdir.
   Taş: 0..103 = kopya*52 + renk*13 + (sayı-1), renk 0 sarı, 1 mavi, 2 siyah, 3 kırmızı; 104 ve 105 sahte okey.
   ok = { c, n }: okey olan taş (göstergenin bir büyüğü). O taşın iki kopyası her taşın yerine geçer; sahte okey, okey olan taşın kendisi sayılır.
   Per (masada): { s, k: 'run' | 'set' | 'pair', t: [taşlar], as: [{ c, n }] } ; as: taşın o perde neyin yerinde durduğu. */
(function (root) {
  'use strict';
  const FAKE = 104, OPEN = 101, PAIRS = 5, FINE = 101, NOOPEN = 202;
  const face = (t, ok) => t >= FAKE ? { c: ok.c, n: ok.n } : { c: Math.floor(t % 52 / 13), n: t % 13 + 1 };
  const wild = (t, ok) => { if (t >= FAKE) return false; const f = face(t, ok); return f.c === ok.c && f.n === ok.n; };
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pts = as => sum(as.map(x => x.n));

  function randInt(n) { const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; }

  /* ---- per denetimi ---- */
  function asPair(t, ok) {
    if (t.length !== 2) return null;
    const real = t.find(x => !wild(x, ok)), f = real === undefined ? { c: ok.c, n: ok.n } : face(real, ok);
    return t.every(x => { const g = face(x, ok); return wild(x, ok) || g.c === f.c && g.n === f.n; }) ? { k: 'pair', t: t.slice(), as: [f, f] } : null;
  }
  function asSet(t, ok) {
    if (t.length < 3 || t.length > 4) return null;
    const real = t.filter(x => !wild(x, ok)).map(x => face(x, ok)); if (!real.length || real.some(f => f.n !== real[0].n) || new Set(real.map(f => f.c)).size !== real.length) return null;
    const free = [0, 1, 2, 3].filter(c => !real.some(f => f.c === c));
    return { k: 'set', t: t.slice(), as: t.map(x => wild(x, ok) ? { c: free.shift(), n: real[0].n } : face(x, ok)) };
  }
  function asRun(t, ok) { // önce oyuncunun dizdiği sıra; olmuyorsa sıraya koyup boşlukları okeyle doldur
    if (t.length < 3 || t.length > 13) return null;
    const real = t.filter(x => !wild(x, ok)).map(x => ({ t: x, ...face(x, ok) })), jokers = t.filter(x => wild(x, ok));
    if (!real.length || real.some(f => f.c !== real[0].c) || new Set(real.map(f => f.n)).size !== real.length) return null;
    const c = real[0].c, i0 = t.findIndex(x => !wild(x, ok)), from = face(t[i0], ok).n - i0;
    if (from >= 1 && from + t.length - 1 <= 13 && t.every((x, i) => wild(x, ok) || face(x, ok).n === from + i)) return { k: 'run', t: t.slice(), as: t.map((_, i) => ({ c, n: from + i })) };
    const by = new Map(real.map(f => [f.n, f.t])), lo = Math.min(...by.keys()), hi = Math.max(...by.keys());
    if (hi - lo + 1 > t.length) return null;
    const top = Math.min(13, lo + t.length - 1), start = top - t.length + 1; // artan okey üste, yer yoksa alta
    const out = []; for (let n = start; n <= top; n++) out.push(by.has(n) ? by.get(n) : jokers.pop());
    return { k: 'run', t: out, as: out.map((_, i) => ({ c, n: start + i })) };
  }
  function meld(t, ok) { // seri ya da grup; ikisi de olabiliyorsa (tek taş, iki okey) çok puanlısı
    const a = asRun(t, ok), b = asSet(t, ok);
    return a && b ? pts(a.as) > pts(b.as) ? a : b : a || b;
  }

  // Masadaki pere taş ekleme. Dönen: yeni per ve okeyin yerine gerçek taş konduysa ele dönen okey (back).
  // low: okeyi serinin sonuna değil başına koy.
  function fit(m, t, ok, low) {
    if (m.k === 'pair') return null;
    const f = face(t, ok), w = wild(t, ok), at = w ? -1 : m.t.findIndex((x, i) => wild(x, ok) && (m.k === 'set' ? m.as[i].n === f.n && !m.t.some((y, j) => !wild(y, ok) && m.as[j].c === f.c) : m.as[i].c === f.c && m.as[i].n === f.n));
    if (at >= 0) { const T = m.t.map((x, i) => i === at ? t : x); return { m: { ...m, t: T, as: m.k === 'set' ? asSet(T, ok).as : m.as }, back: m.t[at] }; }
    if (m.k === 'set') {
      if (m.t.length > 3) return null;
      const free = [0, 1, 2, 3].filter(c => !m.as.some(x => x.c === c)), c = w ? free[0] : f.c;
      return w || f.n === m.as[0].n && free.includes(f.c) ? { m: { ...m, t: [...m.t, t], as: [...m.as, { c, n: m.as[0].n }] } } : null;
    }
    const lo = m.as[0].n, hi = m.as[m.as.length - 1].n, c = m.as[0].c;
    if (w && low && lo > 1) return { m: { ...m, t: [t, ...m.t], as: [{ c, n: lo - 1 }, ...m.as] } };
    if (hi < 13 && (w || f.c === c && f.n === hi + 1)) return { m: { ...m, t: [...m.t, t], as: [...m.as, { c, n: hi + 1 }] } };
    if (lo > 1 && (w || f.c === c && f.n === lo - 1)) return { m: { ...m, t: [t, ...m.t], as: [{ c, n: lo - 1 }, ...m.as] } };
    return null;
  }
  const layable = (st, t) => st.melds.some(m => fit(m, t, st.ok));

  /* ---- en iyi diziliş: elden çıkarılacak perler ---- */
  // Verilen taşlardan, birbirine değmeyen perlerin en değerlisini bulur. keep: en az bu kadar taş elde kalmalı. use: mutlaka kullanılacak taş.
  function best(tiles, ok, { keep = 1, use = -1, value = as => pts(as) } = {}) {
    const T = tiles.slice().sort((a, b) => key(a, ok) - key(b, ok)), N = T.length, W = T.map(t => wild(t, ok)), F = T.map(t => face(t, ok));
    const J = []; W.forEach((w, i) => { if (w) J.push(i); });
    const at = {}; F.forEach((f, i) => { if (!W[i]) (at[f.c * 20 + f.n] = at[f.c * 20 + f.n] || []).push(i); });
    const cand = [];
    const add = (idx, as) => { let mask = 0; for (const i of idx) mask |= 1 << i; cand.push({ mask, idx, as, v: value(as) + idx.length * .01 }); };
    // slots: her yer için aday taş dizinleri; boş yeri okey doldurur
    const build = (as, maxJ) => { const rec = (i, idx, j) => { if (i === as.length) return void (idx.length - j > 0 && add(idx, as)); for (const x of at[as[i].c * 20 + as[i].n] || []) if (!idx.includes(x)) rec(i + 1, [...idx, x], j); if (j < maxJ && J.length > j) rec(i + 1, [...idx, J[j]], j + 1); }; rec(0, [], 0); };
    const maxJ = Math.min(2, J.length);
    for (let c = 0; c < 4; c++) for (let n = 1; n <= 11; n++) for (let len = 3; len <= 5 && n + len - 1 <= 13; len++) build(Array.from({ length: len }, (_, i) => ({ c, n: n + i })), maxJ);
    for (let n = 1; n <= 13; n++) for (const cs of [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3], [0, 1, 2, 3]]) build(cs.map(c => ({ c, n })), maxJ);
    // iki okeyli perde okeyler yer değiştirebilir; tek okeyli perler ikinci okeyle de kurulabilsin
    if (J.length === 2) for (const x of cand.slice()) if (x.mask >> J[0] & 1 && !(x.mask >> J[1] & 1)) cand.push({ ...x, mask: x.mask ^ (1 << J[0]) ^ (1 << J[1]), idx: x.idx.map(i => i === J[0] ? J[1] : i) });
    const byLow = Array.from({ length: N }, () => []); for (const x of cand) byLow[31 - Math.clz32(x.mask & -x.mask)].push(x);
    const full = N >= 31 ? -1 : (1 << N) - 1, memo = new Map(), must = use < 0 ? 0 : 1 << T.indexOf(use);
    let budget = 150000;
    function go(done, left) { // done: işi biten taşlar; left: elde kalan taş sayısı (keep'e kadar)
      if (done === full) return left >= keep ? { v: 0 } : null;
      const k = done * 8 + left; if (memo.has(k)) return memo.get(k);
      if (--budget < 0) return null;
      let i = 0; while (done >> i & 1) i++;
      let top = null;
      for (const x of byLow[i]) if (!(x.mask & done)) { const r = go(done | x.mask, left); if (r && (!top || r.v + x.v > top.v)) top = { v: r.v + x.v, x, r }; }
      if (!(must >> i & 1)) { const r = go(done | 1 << i, Math.min(keep, left + 1)); if (r && (!top || r.v > top.v)) top = { v: r.v, r }; }
      memo.set(k, top); return top;
    }
    const groups = []; for (let r = go(0, 0); r; r = r.r) if (r.x) groups.push({ t: r.x.idx.map(i => T[i]), as: r.x.as });
    return { groups, pts: sum(groups.map(g => pts(g.as))) };
  }
  const key = (t, ok) => { const f = face(t, ok); return wild(t, ok) ? 999 : f.c * 20 + f.n; };
  function pairs(tiles, ok) { // en çok çift; tek kalanları okeylerle eşle
    const by = {}, J = tiles.filter(t => wild(t, ok)), out = [], one = [];
    for (const t of tiles) if (!wild(t, ok)) (by[key(t, ok)] = by[key(t, ok)] || []).push(t);
    for (const g of Object.values(by)) { while (g.length > 1) out.push([g.pop(), g.pop()]); if (g.length) one.push(g[0]); }
    one.sort((a, b) => face(b, ok).n - face(a, ok).n);
    while (J.length && one.length) out.push([one.shift(), J.pop()]);
    return out;
  }

  /* ---- oyun ---- */
  const next = s => (s + 1) % 4, mate = s => (s + 2) % 4;
  function deal(st) { // engine.deal ortak alanları kurduktan sonra
    const d = Array.from({ length: 106 }, (_, i) => i);
    for (let i = 105; i > 0; i--) { const j = randInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
    let i = 0; while (d[i] >= FAKE) i++; // sahte okey gösterge olmaz
    const ind = d.splice(i, 1)[0], f = face(ind, { c: 0, n: 0 });
    const first = next(st.dealer);
    Object.assign(st, {
      ind, ok: { c: f.c, n: f.n % 13 + 1 }, hands: [0, 1, 2, 3].map(s => d.splice(0, s === first ? 22 : 21)), deck: d,
      disc: [[], [], [], []], melds: [], opened: [null, null, null, null], openPts: [0, 0, 0, 0], openedAt: [-1, -1, -1, -1], pen: [0, 0, 0, 0],
      taken: -1, noTake: false, lastGot: -1, ev: null, turnNo: 0, turn: first, phase: 'play'
    });
  }

  // El açma barajı. Katlamalıda masadaki en yüksek açıştan bir fazlası; ortağın açışı da bağlar.
  function need(st, s) {
    let a = OPEN, b = PAIRS;
    if (st.cfg.kat) for (let x = 0; x < 4; x++) if (x !== s) { if (st.opened[x] === 'seri') a = Math.max(a, st.openPts[x] + 1); if (st.opened[x] === 'cift') b = Math.max(b, st.openPts[x] + 1); }
    return { seri: a, cift: b };
  }
  const mine = (st, s, ph) => st.phase === ph && st.turn === s;

  function draw(st, s) {
    if (!mine(st, s, 'draw')) return 'Sıra sende değil';
    const t = st.deck.pop(); st.hands[s].push(t); st.lastGot = t; st.phase = 'play'; st.tk++;
  }
  function take(st, s) { // yandan alınan taş bu elde yere inmek zorunda
    if (!mine(st, s, 'draw')) return 'Sıra sende değil';
    if (st.noTake) return 'Bu elde yandan alıp bıraktın, ortadan çek';
    const d = st.disc[(s + 3) % 4]; if (!d.length) return 'Yanda taş yok';
    const t = d.pop(); st.hands[s].push(t); st.taken = t; st.lastGot = t; st.phase = 'play'; st.tk++;
  }
  function back(st, s) {
    if (!mine(st, s, 'play') || st.taken < 0) return 'Geri bırakacak taş yok';
    st.hands[s] = st.hands[s].filter(x => x !== st.taken); st.disc[(s + 3) % 4].push(st.taken);
    st.taken = st.lastGot = -1; st.noTake = true; st.phase = 'draw'; st.tk++;
  }

  function open(st, s, g) { // ilk açış ya da açtıktan sonra yeni per indirme
    if (!mine(st, s, 'play')) return 'Sıra sende değil';
    if (!Array.isArray(g) || !g.length || g.length > 11 || !g.every(x => Array.isArray(x) && x.length >= 2 && x.length <= 13)) return 'Geçersiz per';
    const all = g.flat(), hand = st.hands[s];
    if (new Set(all).size !== all.length || !all.every(t => hand.includes(t))) return 'Bu taşlar elinde yok';
    if (hand.length - all.length < 1) return 'Atmak için elinde bir taş kalmalı';
    const M = g.map(x => x.length === 2 ? asPair(x, st.ok) : meld(x, st.ok));
    if (M.some(m => !m)) return 'Perlerden biri geçersiz';
    const two = M.filter(m => m.k === 'pair').length, was = st.opened[s];
    if (!was) {
      if (two && two < M.length) return 'Seri ile çift birlikte açılmaz';
      const n = need(st, s), p = sum(M.map(m => pts(m.as)));
      if (two ? two < n.cift : p < n.seri && hand.length - all.length > 1) return two ? `En az ${n.cift} çift gerekli` : `${n.seri} gerekli, sende ${p}`; // tek taş kalıyorsa el zaten bitiyor
      if (st.taken >= 0 && !all.includes(st.taken)) return 'Yandan aldığın taş açtığın perlerde olmalı';
      st.opened[s] = two ? 'cift' : 'seri'; st.openPts[s] = two || p; st.openedAt[s] = st.turnNo;
    } else {
      if (was === 'cift' && two < M.length) return 'Çift açan yeni seri açamaz, taş işleyebilir';
      if (was === 'seri' && two && !st.opened.includes('cift')) return 'Masada çift açan yokken çift inmez';
    }
    st.hands[s] = hand.filter(t => !all.includes(t)); st.melds.push(...M.map(m => ({ s, ...m })));
    if (all.includes(st.taken)) st.taken = -1;
    st.tk++;
  }
  function lay(st, s, t, i, low) {
    if (!mine(st, s, 'play')) return 'Sıra sende değil';
    if (!st.opened[s]) return 'Taş işlemek için önce elini açmalısın';
    if (!st.hands[s].includes(t)) return 'Bu taş elinde yok';
    const m = Number.isInteger(i) ? st.melds[i] : null, r = m && fit(m, t, st.ok, low);
    if (!r) return 'Bu taş oraya gitmiyor';
    if (r.back === undefined && st.hands[s].length < 2) return 'Atmak için elinde bir taş kalmalı';
    st.melds[i] = r.m; st.hands[s] = st.hands[s].filter(x => x !== t); if (r.back !== undefined) { st.hands[s].push(r.back); st.lastGot = r.back; }
    if (st.taken === t) st.taken = -1;
    st.tk++;
  }
  // Bu taş atılırsa ceza var mı: okey ya da masaya işlenebilen taş. Eli bitiren taşta ceza olmaz.
  const fault = (st, s, t) => st.hands[s].length < 2 ? '' : wild(t, st.ok) ? 'okey' : layable(st, t) ? 'islek' : '';
  function disc(st, s, t) {
    if (!mine(st, s, 'play')) return 'Sıra sende değil';
    if (st.taken >= 0) return 'Yandan aldığın taşı yere indir ya da geri bırak';
    if (!st.hands[s].includes(t)) return 'Bu taş elinde yok';
    const why = fault(st, s, t);
    if (why) { st.pen[s] += FINE; st.ev = { s, why, no: st.tk }; }
    st.hands[s] = st.hands[s].filter(x => x !== t); st.disc[s].push(t); st.lastGot = -1; st.tk++;
    if (!st.hands[s].length) return finish(st, s, wild(t, st.ok));
    if (!st.deck.length) return finish(st, -1, false); // ortada taş kalmadı
    st.turn = next(s); st.phase = 'draw'; st.noTake = false; st.turnNo++;
  }

  const left = (st, s) => sum(st.hands[s].map(t => wild(t, st.ok) ? 101 : face(t, st.ok).n)); // elde kalan okey 101
  function finish(st, w, withOkey) {
    const elden = w >= 0 && st.openedAt[w] === st.turnNo && st.opened.every((o, s) => s === w || !o), pair = w >= 0 && st.opened[w] === 'cift';
    const m = (withOkey ? 2 : 1) * (pair ? 2 : 1) * (elden ? 2 : 1);
    const seats = [0, 1, 2, 3].map(s => {
      const o = st.opened[s], pen = st.pen[s];
      if (s === w) return { own: -FINE * m, pen: st.cfg.eq ? 0 : pen, open: o };
      if (w >= 0 && st.cfg.eq && s === mate(w)) return { own: 0, pen: 0, open: o, mate: 1 }; // eş bitirince takım yalnız bitiş puanını yazar
      return { own: (o ? left(st, s) * (o === 'cift' ? 2 : 1) : NOOPEN) * m, pen, open: o };
    });
    const tot = seats.map(x => x.own + x.pen), delta = st.cfg.eq ? [tot[0] + tot[2], tot[1] + tot[3]] : tot;
    root.Engine.settle(st, { seats, delta, by: w, m, withOkey, pair, elden, tricks: [] }, { s: w, ok: 1 });
  }

  function move(st, s, a) {
    switch (a.t) {
      case 'draw': return draw(st, s);
      case 'take': return take(st, s);
      case 'back': return back(st, s);
      case 'open': {
        const e = open(st, s, a.g);
        if (!e || st.cfg.yrd !== 0 || st.opened[s] || !mine(st, s, 'play')) return e;
        st.pen[s] += FINE; st.ev = { s, why: 'acma', no: st.tk }; st.tk++; return; // yardımsız masada yanlış açış: taşlar elde kalır, ceza yazılır
      }
      case 'lay': return lay(st, s, a.c, a.m, a.lo === 1);
      case 'disc': return disc(st, s, a.c);
    }
    return 'Bilinmeyen işlem';
  }

  function view(st, you) {
    return {
      ind: st.ind, ok: st.ok, deckN: st.deck.length, disc: st.disc.map(d => d.length ? d[d.length - 1] : -1), melds: st.melds, opened: st.opened, openPts: st.openPts, pen: st.pen,
      taken: st.taken, noTake: st.noTake, got: you >= 0 && st.turn === you ? st.lastGot : -1, ev: st.ev, need: you >= 0 ? need(st, you) : { seri: OPEN, cift: PAIRS }
    };
  }

  /* ---- bot: kendi eline, masadaki perlere ve yandaki taşa bakar ---- */
  function bot(st, s) {
    const hand = st.hands[s], ok = st.ok, o = st.opened[s], n = need(st, s);
    if (st.phase === 'draw') {
      const d = st.disc[(s + 3) % 4], t = d[d.length - 1];
      if (t !== undefined && !st.noTake) {
        const h = [...hand, t];
        if (!o) { const b = best(h, ok, { use: t }); if (b.groups.length && b.pts >= n.seri) return { t: 'take' }; const p = pairs(h, ok); if (p.length >= n.cift && p.slice(0, 10).some(x => x.includes(t))) return { t: 'take' }; }
        else if (layable(st, t) || (o === 'cift' ? pairs(h, ok).some(x => x.includes(t)) && h.length > 2 : h.length > 3 && best(h, ok, { use: t }).groups.length)) return { t: 'take' };
      }
      return { t: 'draw' };
    }
    const tk = st.taken, G = b => b.groups.map(g => g.t);
    if (!o) {
      const b = best(hand, ok, { use: tk });
      if (b.groups.length && (b.pts >= n.seri || G(b).flat().length === hand.length - 1)) return { t: 'open', g: G(b) };
      let p = pairs(hand, ok); if (tk >= 0) p.sort((x, y) => y.includes(tk) - x.includes(tk)); if (p.length * 2 >= hand.length) p = p.slice(0, Math.ceil(hand.length / 2) - 1);
      if (p.length >= n.cift && (tk < 0 || p.some(x => x.includes(tk)))) return { t: 'open', g: p };
      if (tk >= 0) return { t: 'back' };
    } else {
      if (tk >= 0) { // yandan aldığını önce kullan
        const i = st.melds.findIndex(m => fit(m, tk, ok)); if (i >= 0 && hand.length > 1) return { t: 'lay', c: tk, m: i };
        if (o === 'cift') { const p = pairs(hand, ok).find(x => x.includes(tk)); return p && hand.length > 2 ? { t: 'open', g: [p] } : { t: 'back' }; }
        const b = best(hand, ok, { use: tk }); return b.groups.length ? { t: 'open', g: G(b) } : { t: 'back' };
      }
      if (o === 'seri' && hand.length > 3) { const b = best(hand, ok); if (b.groups.length) return { t: 'open', g: G(b) }; }
      if (o === 'cift' && hand.length > 2) { const p = pairs(hand, ok).filter(x => !x.some(t => wild(t, ok)) || st.deck.length < 14 || hand.length < 4); if (p.length) return { t: 'open', g: [p[0]] }; }
      if (hand.length > 1) for (const t of hand.slice().sort((a, b) => face(b, ok).n - face(a, ok).n)) {
        if (wild(t, ok) && hand.length > 2 && st.deck.length > 8) continue; // okeyi sona sakla
        if (wild(t, ok) && hand.length === 2 && hand.some(x => !wild(x, ok) && layable(st, x))) continue; // öbürü işlenince okeyi atıp iki kat yazdırır
        const i = st.melds.findIndex(m => fit(m, t, ok)); if (i >= 0) return { t: 'lay', c: t, m: i };
      }
    }
    return { t: 'disc', c: botDisc(st, s) };
  }
  function botDisc(st, s) { // cezasız, işe en az yarayan taş
    const hand = st.hands[s], ok = st.ok, F = hand.map(t => ({ t, ...face(t, ok), w: wild(t, ok) }));
    const goPairs = !st.opened[s] && pairs(hand, ok).length >= 4;
    const use = x => {
      if (x.w) return 500;
      let u = 0;
      for (const y of F) if (y !== x && !y.w) {
        const same = y.c === x.c && y.n === x.n, d = Math.abs(y.n - x.n);
        if (same) u += goPairs ? 30 : 0; else if (goPairs) continue;
        else if (y.n === x.n) u += 6; else if (y.c === x.c && d === 1) u += 7; else if (y.c === x.c && d === 2) u += 4;
      }
      return u + (st.opened[s] ? -x.n * 2 : x.n * .2); // açtıysa büyüğü elden çıkar, açmadıysa büyüğü sakla
    };
    const cost = x => use(x) + (fault(st, s, x.t) ? 1000 : 0);
    return F.reduce((a, b) => cost(b) < cost(a) ? b : a).t;
  }

  // Süresi dolan oyuncu adına en sade hamle: ortadan çek, cezasız bir taş at; onun yerine el açma.
  const idle = (st, s) => st.phase === 'draw' ? { t: 'draw' } : st.taken >= 0 ? { t: 'back' } : { t: 'disc', c: botDisc(st, s) };

  root.Okey = { idle, FAKE, face, wild, meld, asPair, fit, best, pairs, pts, deal, move, view, need, bot, fault, layable, left };
})(typeof self !== 'undefined' ? self : globalThis);
