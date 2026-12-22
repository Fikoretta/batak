/* Eşli batak oyun motoru: kurallar, puanlama, bot. Ağ ve arayüzden habersizdir.
   Kart: 0..51, takım = kart/13 (0 maça, 1 kupa, 2 sinek, 3 karo), değer = kart%13 (0 = 2'li ... 12 = As)
   Koltuk: 0..3, sıra +1 yönünde döner (herkesin sağındaki). Ortaklar: 0-2 ve 1-3. */
(function (root) {
  'use strict';

  const BOT_NAMES = ['Bot Cem', 'Bot Ece', 'Bot Can', 'Bot Su'];
  const CFG_CHOICES = {
    min: [5, 6, 7, 8],          // en düşük ihale
    target: [21, 31, 51, 61, 81, 101], // bir parti bu puanda biter
    bo: [3, 1],                 // 3: iki parti alan kazanır (best of 3), 1: tek parti
    extra: [20, 0],             // partiler 1-1 olursa son parti bu kadar uzun oynanır (61 -> 81)
    lock: [0, 1],               // 1: koz çakılmadan koz çıkılmaz
    def: [2, 1, 0],             // rakip takım bu kadar el alamazsa batar
    open: [1, 2, 0],            // kozcunun ortağı elini açar, onun yerine de kozcu oynar: 1 koz seçilince, 2 kozdan önce, 0 açılmaz
    time: [0, 30, 60]           // hamle süresi (sn), 0: sınırsız
  };
  const DEFAULT_CFG = { min: 8, target: 61, bo: 3, extra: 20, lock: 0, def: 2, open: 1, time: 0 };

  const suit = c => Math.floor(c / 13);
  const rank = c => c % 13;
  const next = s => (s + 1) % 4;
  const team = s => s % 2;
  const mate = s => (s + 2) % 4;

  function randInt(n) { // yansız rastgele tam sayı
    const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
    do { crypto.getRandomValues(a); } while (a[0] >= lim);
    return a[0] % n;
  }
  function shuffled() {
    const d = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = randInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  function newRoom(owner, want) { // want: önceki masadan hatırlanan ayarlar
    const cfg = { ...DEFAULT_CFG };
    for (const k in CFG_CHOICES) if (want && CFG_CHOICES[k].includes(want[k])) cfg[k] = want[k];
    return {
      sv: 1, tk: 1, phase: 'lobby', owner, cfg,
      members: {}, acks: {}, players: [null, null, null, null],
      dealer: -1, score: [0, 0], history: [], parts: [0, 0], partLog: [], winner: -1
    };
  }

  // Bu partinin bitiş puanı.
  const goal = st => st.cfg.target + (st.cfg.bo === 3 && st.parts[0] === 1 && st.parts[1] === 1 ? st.cfg.extra : 0);

  function bidStart(st) { return next(st.dealer); }

  // Eli yere açılan koltuk (kozcunun ortağı), yoksa -1.
  function openSeat(st) {
    const on = st.phase === 'play' || st.phase === 'trickEnd' ? st.cfg.open > 0 : st.phase === 'trump' && st.cfg.open === 2;
    return on ? mate(st.declarer) : -1;
  }
  // Sıradaki hamleyi yapacak koltuk: açık elin kartlarını kozcu oynar.
  const actor = st => st.phase === 'play' && st.turn === openSeat(st) ? st.declarer : st.turn;

  function deal(st) {
    if (st.phase === 'partEnd') { st.score = [0, 0]; st.history = []; }
    st.dealer = st.dealer < 0 ? randInt(4) : next(st.dealer);
    const d = shuffled();
    st.hands = [0, 1, 2, 3].map(i => d.slice(i * 13, i * 13 + 13).sort((a, b) => a - b));
    st.bids = [null, null, null, null];
    st.out = [];                // ihaleden kesin çekilenler
    st.high = null; st.forced = false;
    st.trump = -1; st.declarer = -1;
    st.trick = []; st.last = null; st.seen = [];
    st.won = [0, 0, 0, 0]; st.broken = false; st.ready = [];
    st.result = null;
    st.phase = 'bid'; st.turn = bidStart(st); st.tk++;
  }

  function trickWinner(trick, trump) {
    let w = trick[0];
    for (const p of trick.slice(1)) {
      if (suit(p.c) === suit(w.c) ? rank(p.c) > rank(w.c) : suit(p.c) === trump) w = p;
    }
    return w.s;
  }

  function legal(hand, trick, trump, broken, lock) {
    if (!trick.length) {
      if (!lock || broken) return hand.slice();
      const side = hand.filter(c => suit(c) !== trump);
      return side.length ? side : hand.slice();
    }
    const led = suit(trick[0].c), follow = hand.filter(c => suit(c) === led);
    const topOf = s => Math.max(-1, ...trick.filter(p => suit(p.c) === s).map(p => rank(p.c)));
    if (follow.length) {
      if (led !== trump && topOf(trump) >= 0) return follow; // el çakılmış, büyütme gerekmez
      const top = topOf(led), up = follow.filter(c => rank(c) > top);
      return up.length ? up : follow;
    }
    const tr = hand.filter(c => suit(c) === trump);
    if (tr.length) {
      const top = topOf(trump), up = tr.filter(c => rank(c) > top);
      return up.length ? up : tr;
    }
    return hand.slice();
  }
  const legalFor = (st, s) => legal(st.hands[s], st.trick, st.trump, st.broken, st.cfg.lock);

  function endAuction(st) {
    st.declarer = st.high.s; st.turn = st.high.s; st.phase = 'trump';
  }

  function bid(st, s, n) {
    if (st.phase !== 'bid' || st.turn !== s) return 'Sıra sende değil';
    if (n === 0) {
      st.bids[s] = 0;
      if (st.high || s !== bidStart(st)) st.out.push(s); // ilk konuşanın ilk pası kesin değil: biri ele girerse yeniden konuşur
    } else {
      const floor = st.high ? st.high.n + 1 : st.cfg.min;
      if (!Number.isInteger(n) || n < floor || n > 13) return 'Geçersiz ihale';
      st.bids[s] = n; st.high = { s, n };
    }
    st.tk++;
    if (n === 13) { endAuction(st); return; }
    if (!st.high && st.bids.every(b => b === 0)) { // herkes pas: ilk konuşan, en düşük ihalenin bir eksiğine oynar
      st.high = { s: bidStart(st), n: st.cfg.min - 1 }; st.forced = true;
      endAuction(st); return;
    }
    if (st.out.length === 3) { endAuction(st); return; }
    do st.turn = next(st.turn); while (st.out.includes(st.turn));
  }

  function pickTrump(st, s, t) {
    if (st.phase !== 'trump' || st.turn !== s) return 'Sıra sende değil';
    if (![0, 1, 2, 3].includes(t)) return 'Geçersiz koz';
    st.trump = t; st.phase = 'play'; st.turn = s; st.tk++;
  }

  function play(st, by, c) { // by: hamleyi yapan; kart, sırası gelen koltuğun elinden çıkar
    if (st.phase !== 'play' || actor(st) !== by) return 'Sıra sende değil';
    const s = st.turn;
    if (!st.hands[s].includes(c)) return 'Bu kart bu elde yok';
    if (!legalFor(st, s).includes(c)) return 'Bu kart şu an oynanamaz';
    st.hands[s] = st.hands[s].filter(x => x !== c);
    st.trick.push({ s, c }); st.seen.push(c);
    if (suit(c) === st.trump) st.broken = true;
    st.tk++;
    if (st.trick.length < 4) { st.turn = next(s); return; }
    const w = trickWinner(st.trick, st.trump);
    st.won[w]++; st.turn = w; st.phase = 'trickEnd';
  }

  function finishTrick(st) {
    if (st.phase !== 'trickEnd') return;
    st.last = { cards: st.trick, w: st.turn };
    st.trick = []; st.tk++;
    if (st.hands[0].length) { st.phase = 'play'; return; }
    const r = scoreHand(st.high.n, st.declarer, [st.won[0] + st.won[2], st.won[1] + st.won[3]], st.cfg.def);
    st.score = [st.score[0] + r.delta[0], st.score[1] + r.delta[1]];
    st.result = r; st.history.push({ s: st.declarer, n: st.high.n, trump: st.trump, tricks: r.tricks, delta: r.delta });
    st.ready = [];
    const [a, b] = st.score, max = Math.max(a, b);
    if (max >= goal(st) && a !== b) { // parti bitti
      const w = a > b ? 0 : 1;
      st.partLog.push({ score: [a, b], w, goal: goal(st) }); st.parts[w]++; st.winner = w;
      st.phase = st.parts[w] >= (st.cfg.bo === 3 ? 2 : 1) ? 'gameEnd' : 'partEnd';
    } else st.phase = 'handEnd';
  }

  function scoreHand(n, declarer, tricks, def) {
    const t = team(declarer), o = 1 - t, delta = [0, 0];
    const made = tricks[t] >= n, defOk = tricks[o] >= def && tricks[o] > 0; // hiç alamayan, ayar ne olursa olsun batar
    delta[t] = made ? tricks[t] : -n;
    delta[o] = defOk ? tricks[o] : -n;
    for (const x of [0, 1]) if (tricks[1 - x] === 13) delta[x] = -13; // 13 elin hepsini veren 13'e batar
    return { made, defOk, tricks, delta };
  }

  /* ---- oda işlemleri ---- */
  const seatOf = (st, cid) => st.players.findIndex(p => p && p.cid === cid);
  const isAdmin = (st, cid, online) => cid === st.owner || !online(st.owner);
  const inGame = st => st.phase !== 'lobby';
  const human = (st, cid) => ({ cid, name: st.members[cid].name, bot: false });
  const botAt = s => ({ cid: null, name: BOT_NAMES[s], bot: true });

  function join(st, cid, name, pub) {
    const old = st.members[cid];
    if (old && old.name === name) return false;
    st.members[cid] = { name, pub };
    const s = seatOf(st, cid);
    if (s >= 0) st.players[s].name = name;
    else if (!old && !inGame(st)) {
      const free = st.players.indexOf(null);
      if (free >= 0) st.players[free] = human(st, cid);
    }
    return true;
  }

  // Hata varsa metin, yoksa undefined döner.
  function act(st, cid, a, online) {
    if (!st.members[cid] || !a) return 'Odada değilsin';
    const s = seatOf(st, cid);
    switch (a.t) {
      case 'sit': {
        const to = a.seat;
        if (![0, 1, 2, 3].includes(to)) return 'Geçersiz koltuk';
        if (to === s) return;
        const occ = st.players[to];
        if (inGame(st)) {
          if (s >= 0) return 'Oyun sürerken yer değiştirilemez';
          if (occ && !occ.bot && online(occ.cid)) return 'Koltuk dolu';
          st.players[to] = human(st, cid);
          return;
        }
        if (s < 0 && occ && !occ.bot && online(occ.cid)) return 'Koltuk dolu';
        if (s >= 0) st.players[s] = occ && occ.bot ? botAt(s) : occ;
        st.players[to] = human(st, cid);
        return;
      }
      case 'leave':
        if (s >= 0) st.players[s] = inGame(st) ? botAt(s) : null;
        delete st.members[cid];
        if (st.owner === cid) {
          const h = st.players.find(p => p && !p.bot && online(p.cid)) || st.players.find(p => p && !p.bot);
          if (h) st.owner = h.cid;
        }
        return;
      case 'bot': {
        if (inGame(st)) return 'Oyun başladı';
        if (!isAdmin(st, cid, online)) return 'Bunu odayı kuran yapabilir';
        const p = st.players[a.seat];
        if (p === undefined) return 'Geçersiz koltuk';
        if (a.on && (!p || (!p.bot && !online(p.cid)))) st.players[a.seat] = botAt(a.seat);
        else if (!a.on && p && p.bot) st.players[a.seat] = null;
        return;
      }
      case 'cfg':
        if (inGame(st)) return 'Oyun başladı';
        if (!isAdmin(st, cid, online)) return 'Ayarları odayı kuran değiştirebilir';
        if (!Object.hasOwn(CFG_CHOICES, a.k) || !CFG_CHOICES[a.k].includes(a.v)) return 'Geçersiz ayar';
        st.cfg[a.k] = a.v;
        return;
      case 'start':
        if (inGame(st)) return;
        if (!isAdmin(st, cid, online)) return 'Oyunu odayı kuran başlatır';
        st.players = st.players.map((p, i) => p && (p.bot || online(p.cid)) ? p : botAt(i));
        st.score = [0, 0]; st.history = []; st.parts = [0, 0]; st.partLog = []; st.winner = -1; st.dealer = -1;
        deal(st);
        return;
      case 'lobby':
        if (!inGame(st)) return; // iki kişi aynı anda bastı
        if (st.phase !== 'gameEnd' && !isAdmin(st, cid, online)) return 'Bunu odayı kuran yapabilir';
        if (s < 0 && !isAdmin(st, cid, online)) return 'Bunu oyuncular yapabilir';
        st.phase = 'lobby'; st.tk++;
        return;
    }
    if (s < 0) return 'Masada oturmuyorsun';
    if (a.tk !== st.tk) return 'stale';
    switch (a.t) {
      case 'bid': return bid(st, s, a.n);
      case 'trump': return pickTrump(st, s, a.s);
      case 'play': return play(st, s, a.c);
      case 'next':
        if (st.phase !== 'handEnd' && st.phase !== 'partEnd') return 'stale';
        if (!st.ready.includes(s)) st.ready.push(s);
        return;
    }
    return 'Bilinmeyen işlem';
  }

  /* ---- bir oyuncunun görebileceği durum ---- */
  function view(st, cid, online) {
    const you = seatOf(st, cid), g = inGame(st);
    const v = {
      sv: st.sv, tk: st.tk, phase: st.phase, cfg: st.cfg, you,
      admin: isAdmin(st, cid, online), owner: st.owner,
      players: st.players.map((p, i) => p && {
        cid: p.cid, name: p.name, bot: p.bot, on: p.bot || online(p.cid), n: g && st.hands ? st.hands[i].length : 0
      }),
      watchers: Object.keys(st.members).filter(c => seatOf(st, c) < 0 && online(c)).map(c => ({ cid: c, name: st.members[c].name })),
      score: st.score, history: st.history, parts: st.parts, partLog: st.partLog, goal: goal(st), winner: st.winner, ack: st.acks[cid] || 0
    };
    if (g) Object.assign(v, {
      dealer: st.dealer, turn: st.turn, bids: st.bids, high: st.high, forced: st.forced, trump: st.trump,
      declarer: st.declarer, trick: st.trick, last: st.last, won: st.won, broken: st.broken,
      ready: st.ready, result: st.result,
      hand: you >= 0 ? st.hands[you] : [],
      actor: actor(st), open: openSeat(st), openHand: openSeat(st) >= 0 ? st.hands[openSeat(st)] : [],
      legal: you >= 0 && st.phase === 'play' && actor(st) === you ? legalFor(st, st.turn) : [] // sıradaki elden oynanabilenler
    });
    return v;
  }

  /* ---- bot: yalnızca kendi eline ve masada açık olana bakar ---- */
  function suitPower(hand, trump) {
    let p = 0;
    for (let s = 0; s < 4; s++) {
      const r = hand.filter(c => suit(c) === s).map(rank), L = r.length, has = x => r.includes(x);
      if (s === trump) {
        p += (has(12) ? 1 : 0) + (has(11) && L > 1 ? .9 : 0) + (has(10) && L > 2 ? .7 : 0) + (has(9) && L > 3 ? .4 : 0);
        p += Math.max(0, L - 3) * .8;
      } else {
        p += (has(12) ? .9 : 0) + (has(11) && L > 1 ? .6 : 0) + (has(10) && L > 2 ? .25 : 0);
        const tl = hand.filter(c => suit(c) === trump).length;
        if (tl > 2) p += L === 0 ? 1 : L === 1 ? .5 : 0;
      }
    }
    return p;
  }
  function bestTrump(...hands) {
    let b = 0, bp = -1;
    for (let s = 0; s < 4; s++) { const p = hands.reduce((a, h) => a + suitPower(h, s) + h.filter(c => suit(c) === s).length * .01, 0); if (p > bp) { bp = p; b = s; } }
    return { s: b, p: bp };
  }
  function botAction(st, s) {
    const hand = st.hands[s];
    if (st.phase === 'bid') {
      const est = bestTrump(hand).p + 3.2, want = st.high ? st.high.n + 1 : st.cfg.min;
      const partner = st.high && st.high.s === next(next(s));
      return { t: 'bid', n: want <= 13 && est >= want + (partner ? 1 : 0) ? want : 0 };
    }
    if (st.phase === 'trump') return { t: 'trump', s: (openSeat(st) >= 0 ? bestTrump(hand, st.hands[openSeat(st)]) : bestTrump(hand)).s };
    return { t: 'play', c: botCard(st, s) };
  }
  function botCard(st, s) {
    const opts = legalFor(st, s), T = st.trump, hand = st.hands[s];
    if (opts.length === 1) return opts[0];
    const low = a => a.reduce((x, y) => rank(y) < rank(x) ? y : x);
    const cnt = x => hand.filter(c => suit(c) === x).length;
    // el açıksa kozcu kendi elini de ortağınınkini de bilir: ikisi birden rakipten düşülür
    const other = openSeat(st) >= 0 && team(s) === team(st.declarer) ? st.hands[mate(s)] : [];
    const gone = new Set([...st.seen, ...hand, ...other]);
    const master = c => { for (let r = rank(c) + 1; r < 13; r++) if (!gone.has(suit(c) * 13 + r)) return false; return true; };
    if (!st.trick.length) {
      const mine = team(s) === team(st.declarer);
      const trumpsOut = 13 - [...gone].filter(c => suit(c) === T).length;
      const mt = opts.filter(c => suit(c) === T && master(c));
      if (mine && trumpsOut > 0 && mt.length) return mt[0];
      const ms = opts.filter(c => suit(c) !== T && master(c));
      if (ms.length) return ms.reduce((x, y) => cnt(suit(y)) < cnt(suit(x)) ? y : x); // kısa renkten
      const side = opts.filter(c => suit(c) !== T);
      const give = side.filter(c => other.some(o => suit(o) === suit(c) && master(o))); // ortağın sağlam kartına küçük çık
      if (give.length) return low(give);
      if (side.length) { const m = Math.min(...side.map(c => cnt(suit(c)))); return low(side.filter(c => cnt(suit(c)) === m)); }
      return low(opts);
    }
    const wins = opts.filter(c => trickWinner([...st.trick, { s, c }], T) === s);
    if (wins.length) {
      if (st.trick.length === 3 || suit(wins[0]) === T) return low(wins);
      const m = wins.filter(master);
      return m.length ? m[0] : low(wins);
    }
    const side = opts.filter(c => suit(c) !== T);
    return low(side.length ? side : opts);
  }

  /* ---- zaman akışı: botlar, el toplama, kopan oyuncular ---- */
  class Runner {
    constructor(st, online, offlineSince) { this.st = st; this.online = online; this.offlineSince = offlineSince; this.tk = -1; this.since = 0; }
    // Durum değiştiyse true döner.
    step(now) {
      const st = this.st;
      if (st.tk !== this.tk) { this.tk = st.tk; this.since = now; }
      const el = now - this.since;
      if (st.phase === 'trickEnd') { if (el < 1500) return false; finishTrick(st); return true; }
      if (st.phase === 'handEnd' || st.phase === 'partEnd') {
        const wait = st.players.some((p, i) => p && !p.bot && this.online(p.cid) && !st.ready.includes(i));
        if (wait && el < 45000) return false;
        if (!wait && el < 1200) return false;
        deal(st); return true;
      }
      if (!['bid', 'trump', 'play'].includes(st.phase)) return false;
      const p = st.players[actor(st)];
      if (p.bot) { if (el < (st.phase === 'play' ? 800 : 1100)) return false; }
      else if (!this.online(p.cid)) { if (el < 1000 || now - this.offlineSince(p.cid) < 30000) return false; }
      else if (!st.cfg.time || el < st.cfg.time * 1000) return false;
      this.auto(); return true;
    }
    auto() {
      const st = this.st, a = botAction(st, st.turn), s = st.turn;
      if (a.t === 'bid') bid(st, s, a.n); else if (a.t === 'trump') pickTrump(st, s, a.s); else play(st, actor(st), a.c);
    }
    left(now) { // hamle süresi varsa kalan ms
      const st = this.st;
      if (!st.cfg.time || !['bid', 'trump', 'play'].includes(st.phase) || st.players[actor(st)].bot) return 0;
      return Math.max(1, st.cfg.time * 1000 - (st.tk === this.tk ? now - this.since : 0));
    }
  }

  root.Engine = {
    CFG_CHOICES, DEFAULT_CFG, suit, rank, next, team, newRoom, deal, goal, legal, legalFor, trickWinner, scoreHand,
    bid, pickTrump, play, finishTrick, join, act, view, seatOf, actor, openSeat, botAction, Runner, shuffled
  };
})(typeof self !== 'undefined' ? self : globalThis);
