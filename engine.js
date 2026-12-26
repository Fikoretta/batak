/* Oyun motoru: eşli batak, üçlü gömmeli batak, 3-5-8 ve pişti; 101 okeyin kuralları okey.js'te. Ağ ve arayüzden habersizdir.
   Kart: 0..51, takım = kart/13 (0 maça, 1 kupa, 2 sinek, 3 karo), değer = kart%13 (0 = 2'li ... 9 = vale ... 12 = As)
   Koltuk: 0..n-1, sıra +1 yönünde döner (herkesin sağındaki).
   Taraf: 4 ve 2 kişilikte koltuk%2 (karşılıklı oturanlar ortak); 3 kişilikte ve tek oynanan okeyde herkes kendi başına. */
(function (root) {
  'use strict';
  const Okey = root.Okey;

  const BOT_NAMES = ['Bot Cem', 'Bot Ece', 'Bot Can', 'Bot Su'];
  // opts: masa ayarlarında sorulanlar; cfg: o oyunun varsayılanları
  const GAMES = {
    esli: { name: 'Eşli batak', opts: ['target', 'bo', 'lock'], cfg: { target: 61, bo: 3 } },
    gomme: { name: 'Gömmeli batak', opts: ['target', 'bo'], cfg: { target: 31, bo: 1 } },
    u358: { name: '3-5-8', opts: ['hands'], cfg: {} },
    pisti: { name: 'Pişti', opts: ['pk', 'bluff', 'by', 'bo'], cfg: { bo: 1 } },
    okey: { name: '101 okey', opts: ['eq', 'kat', 'yrd'], cfg: {} }
  };
  const CFG_CHOICES = {
    target: [31, 51, 61, 81, 101], // bir parti bu puanda biter
    bo: [3, 1],                 // 3: iki parti alan kazanır (best of 3), 1: tek parti
    lock: [0, 1],               // eşlide 1: koz çakılmadan koz çıkılmaz (üçlü oyunlarda hep böyle)
    hands: [4, 8, 12, 16, 20, 24], // 3-5-8 kaç el sürer
    pk: [4, 2],                 // pişti kaç kişi: 4 eşli, 2 karşılıklı
    bluff: [0, 1],              // pişti blöflü mü
    by: [0, 1],                 // pişti neye göre biter: 0 puan, 1 el sayısı
    es: [0, 1],                 // eşli oyunda eşler: 0 kura, 1 odada kendileri seçer
    eq: [0, 1],                 // okey 0 tek, 1 eşli
    yrd: [1, 0],                // okey yardımlı mı: dizme, toplam, işlek yer ve ceza uyarısı
    kat: [0, 1]                 // okey katlamalı mı: her açan öncekinden fazlasıyla açar
  };
  // Elle yazılan ayarlar: en az, en çok. time: hamle süresi (sn, 0 sınırsız); pt: pişti kaç puanda, ph: kaç elde biter; oh: okey kaç el
  const NUMS = { time: [0, 300], pt: [10, 999], ph: [1, 50], oh: [1, 30] };
  const BASE_CFG = { mode: 'esli', target: 61, bo: 3, lock: 0, hands: 12, pk: 4, bluff: 0, by: 0, es: 0, eq: 0, kat: 0, yrd: 1, time: 0, pt: 101, ph: 5, oh: 5 };
  const LADDER = [31, 51, 61, 81, 101, 111]; // 1-1 olunca son parti bir üst basamağa oynanır
  const MIN_BID = 8, MIN_DEF = 2; // en düşük ihale; ihaleyi almayan taraf en az 2 el almalı
  const ACTING = ['bid', 'trump', 'bury', 'give', 'play', 'claim', 'draw'], MOVES = [...ACTING, 'bluff', 'take', 'back', 'open', 'lay', 'disc'];
  const JACK = 9;

  const suit = c => Math.floor(c / 13);
  const rank = c => c % 13;
  const next = (s, n = 4) => (s + 1) % n;
  const mate = s => (s + 2) % 4;
  const seats = cfg => cfg.mode === 'pisti' ? cfg.pk : cfg.mode === 'esli' || cfg.mode === 'okey' ? 4 : 3;
  const N = st => st.players.length;
  const alone = cfg => seats(cfg) === 3 || cfg.mode === 'okey' && !cfg.eq; // herkes kendi hesabına
  const sideOf = (cfg, s) => alone(cfg) ? s : s % 2;
  const side = (st, s) => sideOf(st.cfg, s);
  const sides = st => alone(st.cfg) ? N(st) : 2;
  const zeros = n => Array(n).fill(0);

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

  const okCfg = (k, v) => Object.hasOwn(NUMS, k) ? Number.isInteger(v) && v >= NUMS[k][0] && v <= NUMS[k][1] : Object.hasOwn(CFG_CHOICES, k) && CFG_CHOICES[k].includes(v);
  function cleanCfg(want) { // want: hatırlanan ya da istenen ayarlar; geçersiz olanı oyunun varsayılanı alır
    const mode = want && typeof want.mode === 'string' && Object.hasOwn(GAMES, want.mode) ? want.mode : 'esli';
    const cfg = { ...BASE_CFG, ...GAMES[mode].cfg, mode };
    for (const k of [...Object.keys(NUMS), ...Object.keys(CFG_CHOICES)]) if (want && okCfg(k, want[k])) cfg[k] = want[k];
    return cfg;
  }

  function newRoom(owner, want) {
    const cfg = cleanCfg(want);
    return {
      sv: 1, tk: 1, phase: 'lobby', owner, cfg,
      members: {}, acks: {}, players: Array(seats(cfg)).fill(null),
      dealer: -1, score: [0, 0], history: [], parts: [0, 0], partLog: [], winner: -1
    };
  }

  // Oyun değişince koltuk sayısı da değişir: açıkta kalan boş ya da bot koltuğuna geçer, yer yoksa izleyici olur.
  function reseat(st, online) {
    const n = seats(st.cfg), keep = st.players.slice(0, n), out = st.players.slice(n).filter(p => p && !p.bot);
    while (keep.length < n) keep.push(null);
    out.sort((a, b) => (b.cid === st.owner) - (a.cid === st.owner));
    for (const p of out) {
      let i = keep.indexOf(null);
      if (i < 0) i = keep.findIndex(x => x.bot);
      if (i < 0) i = keep.findIndex(x => !online(x.cid));
      if (i < 0 && p.cid === st.owner && online(p.cid)) i = n - 1; // masayı kuran ayakta kalmasın
      if (i >= 0) keep[i] = p;
    }
    st.players = keep;
    for (const cid of Object.keys(st.members)) { const i = keep.indexOf(null); if (i >= 0 && seatOf(st, cid) < 0 && online(cid) && !st.members[cid].yan) keep[i] = human(st, cid); }
  }

  // Bu partinin bitiş puanı: iki taraf da birer parti aldıysa bir üst basamak.
  const up = t => LADDER.find(x => x > t) || t + 10;
  const base = cfg => cfg.mode === 'pisti' ? cfg.pt : cfg.target;
  const goal = st => st.cfg.bo === 3 && st.parts.filter(p => p === 1).length > 1 ? up(base(st.cfg)) : base(st.cfg);
  const handCap = cfg => cfg.mode === 'u358' ? cfg.hands : cfg.mode === 'okey' ? cfg.oh : cfg.mode === 'pisti' && cfg.by ? cfg.ph : 0; // el sayısıyla biten oyun kaç el; 0: puanla biter

  const bidStart = st => next(st.dealer, N(st));
  const perHand = st => N(st) === 4 ? 13 : 16; // bataklarda kişi başı kart ve el sayısı

  // Eşli batakta eli yere açılan koltuk (kozcunun ortağı, koz seçilince), yoksa -1.
  const openSeat = st => st.cfg.mode === 'esli' && (st.phase === 'play' || st.phase === 'trickEnd') ? mate(st.declarer) : -1;
  // Sıradaki hamleyi yapacak koltuk: açık elin kartlarını kozcu oynar.
  const actor = st => st.phase === 'play' && st.turn === openSeat(st) ? st.declarer : st.turn;

  const byCard = (a, b) => a - b;
  function deal(st) {
    const n = N(st), mode = st.cfg.mode;
    st.saw = {}; for (const c in st.see || {}) if (seatOf(st, c) >= 0) delete st.see[c]; // yeni el: görülenler geçersiz, oturan artık yancı değil
    if (st.phase === 'partEnd') { st.score = zeros(sides(st)); st.history = []; }
    st.dealer = st.dealer < 0 ? randInt(n) : next(st.dealer, n);
    Object.assign(st, {
      bids: Array(n).fill(null), out: [], high: null, forced: false, trump: -1, declarer: -1,
      trick: [], last: null, seen: [], won: zeros(n), broken: false, result: null,
      kitty: [], buried: [], got: [], tgt: null, swaps: [], swapLog: [], tried: [], take: null, claim: null
    });
    st.tk++;
    if (mode === 'pisti') return dealPisti(st);
    if (mode === 'okey') return Okey.deal(st);
    const d = shuffled(), per = perHand(st);
    st.hands = st.players.map((_, i) => d.slice(i * per, i * per + per).sort(byCard));
    st.kitty = d.slice(n * per);
    if (mode !== 'u358') { st.phase = 'bid'; st.turn = bidStart(st); return; }
    st.declarer = next(st.dealer, 3);
    st.tgt = [0, 1, 2].map(s => s === st.dealer ? 3 : s === st.declarer ? 8 : 5); // sağa doğru 8, 5, 3; bu el 8 olan sonraki el 3 olur
    st.swaps = swapPlan(st);
    st.phase = st.swaps.length ? 'give' : 'trump'; st.turn = st.swaps.length ? st.swaps[0].f : st.declarer;
  }

  // 3-5-8: önceki elde fazla alan, eksik kalanla fazlası kadar takas yapar. Sıra hep çok el alması gerekenin zararına:
  // fazla alan iki kişiyse az el alması gereken önce başlar, eksik iki kişiyse önce az el alması gerekenden alınır. Her 4 elde bir af vardır.
  function swapPlan(st) {
    const h = st.history.length;
    if (!h || h % 4 === 0) return [];
    const d = st.history[h - 1].delta.slice(), plan = [], low = [0, 1, 2].sort((a, b) => st.tgt[a] - st.tgt[b]);
    for (const f of low) for (const t of low) while (d[f] > 0 && d[t] < 0) { d[f]--; d[t]++; plan.push({ f, t }); }
    return plan;
  }
  // Bu takasta geçilemediği belli olan kartlar: denenen kart ve o rengin daha büyükleri.
  const deadCards = st => st.phase !== 'give' ? [] : st.hands[st.turn].filter(x => st.tried.some(y => suit(y) === suit(x) && x >= y));
  function give(st, s, c) { // karşıdaki, o renkten en büyüğünü verir; geçemezse kart döner ve başka kart denenir
    if (st.phase !== 'give' || st.turn !== s) return 'Sıra sende değil';
    if (!st.hands[s].includes(c)) return 'Bu kart elinde yok';
    if (deadCards(st).includes(c)) return 'Bu kart geçilemiyor, başka kart seç';
    const { t } = st.swaps[0], top = x => Math.max(-1, ...st.hands[t].filter(y => suit(y) === suit(x)));
    let r = top(c), all = 0; st.tk++;
    if (r < c) {
      if (st.hands[s].some(x => top(x) > x)) { st.tried.push(c); st.swapLog.push({ f: s, t, c, r: c, fail: 1 }); return; }
      all = 1; r = st.hands[t].reduce((a, b) => rank(b) > rank(a) ? b : a); // hiçbir kart geçilemiyor: elinin en yükseğini verir
    }
    st.hands[s] = [...st.hands[s].filter(x => x !== c), r].sort(byCard);
    st.hands[t] = [...st.hands[t].filter(x => x !== r), c].sort(byCard);
    st.swapLog.push({ f: s, t, c, r, all }); st.swaps.shift(); st.tried = [];
    if (st.swaps.length) st.turn = st.swaps[0].f; else { st.phase = 'trump'; st.turn = st.declarer; }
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
  const locked = cfg => cfg.mode !== 'esli' || cfg.lock === 1; // üçlü oyunlarda koz çakılmadan çıkılmaz
  const legalFor = (st, s) => st.cfg.mode === 'pisti' ? st.hands[s].slice() : legal(st.hands[s], st.trick, st.trump, st.broken, locked(st.cfg));

  function endAuction(st) {
    st.declarer = st.high.s; st.turn = st.high.s; st.phase = 'trump';
  }

  function bid(st, s, n) {
    if (st.phase !== 'bid' || st.turn !== s) return 'Sıra sende değil';
    const max = perHand(st), ppl = N(st);
    if (n === 0) {
      st.bids[s] = 0;
      if (st.high || s !== bidStart(st)) st.out.push(s); // ilk konuşanın ilk pası kesin değil: biri ele girerse yeniden konuşur
    } else {
      const floor = st.high ? st.high.n + 1 : MIN_BID;
      if (!Number.isInteger(n) || n < floor || n > max) return 'Geçersiz ihale';
      st.bids[s] = n; st.high = { s, n };
    }
    st.tk++;
    if (n === max) { endAuction(st); return; }
    if (!st.high && st.bids.every(b => b === 0)) { // herkes pas: ilk konuşan, en düşük ihalenin bir eksiğine oynar
      st.high = { s: bidStart(st), n: MIN_BID - 1 }; st.forced = true;
      endAuction(st); return;
    }
    if (st.out.length === ppl - 1) { endAuction(st); return; }
    do st.turn = next(st.turn, ppl); while (st.out.includes(st.turn));
  }

  function pickTrump(st, s, t) {
    if (st.phase !== 'trump' || st.turn !== s) return 'Sıra sende değil';
    if (![0, 1, 2, 3].includes(t)) return 'Geçersiz koz';
    st.trump = t; st.phase = st.kitty.length ? 'bury' : 'play'; st.turn = s; st.tk++;
  }

  // Üçlü oyunlar: kozcu yerdekileri görmeden 4 kart gömer, sonra yerdeki 4 kartı alır.
  function bury(st, s, cards) {
    if (st.phase !== 'bury' || st.turn !== s) return 'Sıra sende değil';
    if (!Array.isArray(cards) || cards.length !== 4 || new Set(cards).size !== 4 || !cards.every(c => st.hands[s].includes(c))) return '4 kart seçmelisin';
    st.buried = cards.slice().sort(byCard); st.hands[s] = st.hands[s].filter(c => !cards.includes(c)); st.tk++;
    if (st.cfg.mode === 'gomme') st.phase = 'show'; else takeKitty(st); // gömmelide yerden gelen kartları önce herkes görür
  }
  function takeKitty(st) {
    st.got = st.kitty; st.kitty = []; st.hands[st.declarer] = [...st.hands[st.declarer], ...st.got].sort(byCard);
    st.phase = 'play'; st.tk++;
  }

  function play(st, by, c) { // by: hamleyi yapan; kart, sırası gelen koltuğun elinden çıkar
    if (st.phase !== 'play' || actor(st) !== by) return 'Sıra sende değil';
    const s = st.turn;
    if (!st.hands[s].includes(c)) return 'Bu kart bu elde yok';
    if (st.cfg.mode === 'pisti') return playPisti(st, s, c);
    if (!legalFor(st, s).includes(c)) return 'Bu kart şu an oynanamaz';
    st.hands[s] = st.hands[s].filter(x => x !== c);
    st.trick.push({ s, c }); st.seen.push(c);
    if (suit(c) === st.trump) st.broken = true;
    st.tk++;
    if (st.trick.length < N(st)) { st.turn = next(s, N(st)); return; }
    const w = trickWinner(st.trick, st.trump);
    st.won[w]++; st.turn = w; st.phase = 'trickEnd';
  }

  function finishTrick(st) {
    if (st.phase !== 'trickEnd') return;
    if (st.cfg.mode === 'pisti') return finishTake(st);
    st.last = { cards: st.trick, w: st.turn };
    st.trick = []; st.tk++;
    if (st.hands[0].length) { st.phase = 'play'; return; }
    const tricks = zeros(sides(st)); st.won.forEach((w, s) => { tricks[side(st, s)] += w; });
    if (st.cfg.mode === 'u358') return settle(st, { tricks, delta: tricks.map((t, s) => t - st.tgt[s]) }, { s: st.declarer, trump: st.trump, tgt: st.tgt });
    settle(st, scoreHand(st.high.n, side(st, st.declarer), tricks), { s: st.declarer, n: st.high.n, trump: st.trump });
  }

  // El bitti: puanı yaz, parti ya da maç bitti mi bak.
  function settle(st, r, info) { close(st, r, info); if (st.phase === 'gameEnd') record(st); }
  function close(st, r, info) {
    if (st.occ) st.players.forEach((x, i) => { if (!x.bot) st.occ[i][x.cid] = { n: x.name, k: (st.occ[i][x.cid] ? st.occ[i][x.cid].k : 0) + 1 }; });
    if (st.log) st.log.push({ d: r.delta.slice(), q: st.partLog.length, ...(st.cfg.mode === 'pisti' ? { p: r.pis } : st.cfg.mode === 'okey' ? { b: r.by } : { s: info.s, k: info.trump, w: st.won.slice(), ...(info.n ? { n: info.n } : {}) }) });
    st.score = st.score.map((x, i) => x + r.delta[i]);
    st.result = r; st.history.push({ ...info, tricks: r.tricks, delta: r.delta });
    st.phase = 'handEnd';
    const max = (st.cfg.mode === 'okey' ? Math.min : Math.max)(...st.score), w = st.score.indexOf(max), alone = st.score.filter(x => x === max).length === 1;
    if (!alone) return; // başta eşitlik: bir el daha
    const cap = handCap(st.cfg); if (cap) { if (st.history.length >= cap) { st.winner = w; st.phase = 'gameEnd'; } return; }
    if (max < goal(st)) return;
    st.partLog.push({ score: st.score.slice(), w, goal: goal(st) }); st.parts[w]++; st.winner = w;
    st.phase = st.parts[w] >= (st.cfg.bo === 3 ? 2 : 1) ? 'gameEnd' : 'partEnd';
  }

  // d: kozcunun tarafı, tricks: taraf taraf alınan eller
  function scoreHand(n, d, tricks) {
    const made = tricks[d] >= n, bust = tricks.map((t, x) => x === d ? !made : t < MIN_DEF);
    const delta = tricks.map((t, x) => bust[x] ? -n : t);
    if (tricks.length === 2) for (const x of [0, 1]) if (tricks[1 - x] === 13) delta[x] = -13; // eşlide 13 elin hepsini veren 13'e batar
    return { made, bust, tricks, delta };
  }

  /* ---- pişti ---- */
  function dealPisti(st) {
    let d; do d = shuffled(); while (rank(d[3]) === JACK); // yerde açık kart vale olmaz
    st.down = d.slice(0, 3); st.pile = [{ s: -1, c: d[3] }]; st.deck = d.slice(4); st.seen = [d[3]];
    st.cap = [[], []]; st.pis = [[], []]; st.take = null; st.claim = null; st.lastTake = -1; st.downSeen = null;
    serve(st); st.phase = 'play'; st.turn = next(st.dealer, N(st));
  }
  const serve = st => { st.hands = st.players.map(() => st.deck.splice(0, 4).sort(byCard)); };
  function playPisti(st, s, c) {
    const top = st.pile[st.pile.length - 1];
    st.hands[s] = st.hands[s].filter(x => x !== c); st.pile.push({ s, c }); st.seen.push(c); st.tk++;
    if (top && (rank(top.c) === rank(c) || rank(c) === JACK)) {
      const pis = st.pile.length === 2 && !st.down.length && rank(top.c) === rank(c); // yerdeki tek kartı eşiyle almak
      st.take = { s, n: st.pile.length + st.down.length, bonus: pis ? rank(c) === JACK ? 20 : 10 : 0 }; st.phase = 'trickEnd'; return;
    }
    if (st.hands.some(h => h.length) || st.deck.length) advance(st); else st.phase = 'trickEnd'; // son kart: ekranda bir an dursun
  }
  // Blöflü pişti: yerde tek kart varken kart kapalı atılıp pişti denir. Sıradaki rakip ya kabul eder ya da kartı açtırır.
  const canBluff = st => st.cfg.mode === 'pisti' && !!st.cfg.bluff && st.phase === 'play' && st.pile.length === 1 && !st.down.length;
  function bluff(st, s, c) {
    if (st.phase !== 'play' || st.turn !== s) return 'Sıra sende değil';
    if (!canBluff(st)) return 'Kapalı kart, yerde tek kart varken atılır';
    if (!st.hands[s].includes(c)) return 'Bu kart bu elde yok';
    st.hands[s] = st.hands[s].filter(x => x !== c); st.claim = { s, c };
    st.phase = 'claim'; st.turn = next(s, N(st)); st.tk++;
  }
  function answer(st, s, see) {
    if (st.phase !== 'claim' || st.turn !== s) return 'Sıra sende değil';
    const { s: by, c } = st.claim, top = st.pile[0].c, base = rank(top) === JACK ? 20 : 10, real = rank(c) === rank(top);
    st.pile.push(see ? { s: by, c } : { s: by, c, shut: 1 }); if (see) st.seen.push(c); // kabul edilen kart hiç açılmaz
    st.take = { s: see && !real ? s : by, n: 2, bonus: see ? base * 2 : base, kind: !see ? 'ok' : real ? 'real' : 'caught' };
    st.claim = null; st.turn = by; st.phase = 'trickEnd'; st.tk++; // sıra, kapalı atanın sağından sürer
  }
  function advance(st) {
    if (st.hands.every(h => !h.length)) serve(st);
    st.turn = next(st.turn, N(st)); st.phase = 'play';
  }
  function finishTake(st) {
    let t = st.take; st.tk++;
    if (t && t.kind === 'caught') { // blöf yakalandı: puan açtıranın, iki kart açık olarak yerde kalır ve oyun üstlerine sürer
      st.pis[side(st, t.s)].push(t.bonus); st.take = t = null; st.pile = st.pile.map(p => ({ s: -1, c: p.c }));
      if (st.hands.some(h => h.length) || st.deck.length) return advance(st);
    }
    const all = [...st.down, ...st.pile.map(p => p.c)];
    if (t) {
      const x = side(st, t.s);
      st.cap[x].push(...all); if (t.bonus) st.pis[x].push(t.bonus);
      if (st.down.length) st.downSeen = { s: t.s, cards: st.down };
      st.pile = []; st.down = []; st.take = null; st.lastTake = t.s;
      if (st.hands.some(h => h.length) || st.deck.length) return advance(st);
    } else { st.cap[side(st, st.lastTake >= 0 ? st.lastTake : st.dealer)].push(...all); st.pile = []; st.down = []; } // yerde kalan son alanındır
    settle(st, scorePisti(st.cap, st.pis), { s: st.dealer });
  }
  const cardPts = c => rank(c) === 12 || rank(c) === JACK ? 1 : c === 26 ? 2 : c === 47 ? 3 : 0; // as, vale; sinek 2; karo 10
  function scorePisti(cap, pis) {
    const cards = cap.map(x => x.length), most = cards[0] === cards[1] ? -1 : cards[0] > cards[1] ? 0 : 1;
    const pts = cap.map(x => x.reduce((a, c) => a + cardPts(c), 0)), bonus = pis.map(x => x.reduce((a, b) => a + b, 0));
    return { cards, most, pts, pis: pis.map(x => x.slice()), delta: [0, 1].map(x => pts[x] + bonus[x] + (most === x ? 3 : 0)) };
  }

  /* ---- oda işlemleri ---- */
  const seatOf = (st, cid) => st.players.findIndex(p => p && p.cid === cid);
  const isAdmin = (st, cid, online) => cid === st.owner || !online(st.owner);
  const inGame = st => st.phase !== 'lobby';
  const human = (st, cid) => ({ cid, name: st.members[cid].name, bot: false });
  const botAt = (st, s) => ({ cid: null, name: [BOT_NAMES[s], ...BOT_NAMES].find(n => !st.players.some((p, i) => i !== s && p && p.bot && p.name === n)), bot: true }); // kurada yerler değişir, aynı ad iki kez çıkmasın

  function join(st, cid, name, pub) {
    const old = st.members[cid];
    if (old && old.name === name) return false;
    st.members[cid] = { ...old, name, pub };
    const s = seatOf(st, cid);
    if (s >= 0) st.players[s].name = name;
    else if (!old && !inGame(st)) {
      const free = [st.players.indexOf(null), st.players.findIndex(p => p && p.bot)].find(i => i >= 0);
      if (free !== undefined) st.players[free] = human(st, cid);
    }
    return true;
  }

  // Odada olan oyundadır: bekleyen herkes boş yere, yoksa botun, start'ta (off) bağlantısı kopuk olanın yerine geçer. Yancı olmak isteyene dokunulmaz.
  function seatAll(st, online, off) {
    for (const cid of Object.keys(st.members)) {
      if (seatOf(st, cid) >= 0 || !online(cid) || st.members[cid].yan) continue;
      const i = [st.players.indexOf(null), st.players.findIndex(p => p && p.bot), off ? st.players.findIndex(p => p && !p.bot && !online(p.cid)) : -1].find(x => x >= 0); if (i === undefined) return;
      st.players[i] = human(st, cid);
    }
  }

  // Yancı: oturmayan kişi seçtiği oyuncunun elini görür (see). saw: bu elde kimlerin eli görüldü (koltuk başına bir bit).
  const looks = (st, cid) => { const k = st.see && seatOf(st, cid) < 0 ? st.see[cid] : -1; return k >= 0 && k < N(st) ? k : -1; };
  function noteSeen(st, cid, k = looks(st, cid)) { if (k >= 0) { st.saw = st.saw || {}; st.saw[cid] = (st.saw[cid] || 0) | 1 << k; } }
  const inHand = st => inGame(st) && !['handEnd', 'partEnd', 'gameEnd'].includes(st.phase);

  /* ---- eş kurası: ikisi siyah ikisi kırmızı dört kapalı kart; aynı rengi çekenler eş olur ---- */
  const paired = st => N(st) === 4 && !alone(st.cfg);
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(16).padStart(2, '0')).join('');
  function startKura(st) {
    const d = shuffled(), red = d.filter(c => suit(c) % 2).slice(0, 2), black = d.filter(c => suit(c) % 2 === 0).slice(0, 2), four = [...red, ...black];
    for (let i = 3; i > 0; i--) { const j = randInt(i + 1); [four[i], four[j]] = [four[j], four[i]]; }
    st.kura = { cards: four, by: [-1, -1, -1, -1] }; st.phase = 'kura'; st.tk++;
  }
  function begin(st) { st.occ = st.players.map(() => ({})); deal(st); } // occ: her koltukta kim kaç el oynadı, kayıt için
  function endKura(st) { // aynı renk karşı karşıya oturur
    const of = red => st.kura.cards.map((c, i) => suit(c) % 2 === red ? st.players[st.kura.by[i]] : null).filter(Boolean), r = of(1), b = of(0);
    st.players = [r[0], b[0], r[1], b[1]]; st.kura = null; begin(st);
  }

  /* ---- oyunun kaydı: biten ya da yarıda kesilen oyun, istatistik için (ist.js) ---- */
  function record(st, half) {
    if (!st.log || !st.log.length || !st.occ) return;
    // Koltuk, orada en çok el oynayan insanın hanesine yazılır (kalkıp gitse de); kimse iki koltukta sayılmaz.
    const p = st.players.map(x => ({ n: x.bot ? x.name : 'Bot', c: '', b: 1, o: 0 })), used = new Set();
    for (const e of st.occ.flatMap((o, i) => Object.keys(o).map(c => ({ i, c, ...o[c] }))).sort((a, b) => b.k - a.k)) if (p[e.i].b && !used.has(e.c)) { used.add(e.c); p[e.i] = { n: e.n, c: e.c, b: 0, o: st.players[e.i].cid === e.c ? 0 : 1 }; }
    if (used.size < 2) return; // tek kişi botlarla oynadıysa sayılmaz
    st.recTo = Object.keys(st.members); // sonradan gelene başkalarının oyunu gitmez
    st.rec = { id: st.gid, t: st.t0, e: Math.max(st.t0, Date.now()), m: st.cfg.mode, a: alone(st.cfg) ? 1 : 0, half: half ? 1 : 0, g: handCap(st.cfg) || base(st.cfg), bo: st.cfg.bo === 3 && !handCap(st.cfg) ? 3 : 1, p, sc: st.score.slice(), pt: st.parts.slice(), w: half ? -1 : st.winner, h: st.log };
  }

  // Hata varsa metin, yoksa undefined döner.
  function act(st, cid, a, online) {
    if (!st.members[cid] || !a) return 'Odada değilsin';
    const s = seatOf(st, cid), n = N(st);
    switch (a.t) {
      case 'sit': {
        const to = a.seat;
        if (!Number.isInteger(to) || to < 0 || to >= n) return 'Geçersiz koltuk';
        if (to === s) return;
        const occ = st.players[to];
        if (inGame(st)) {
          if (s >= 0) return 'Oyun sürerken yer değiştirilemez';
          if (occ && !occ.bot && online(occ.cid)) return 'Koltuk dolu';
          noteSeen(st, cid);
          if (inHand(st) && st.saw && (st.saw[cid] || 0) & ~(1 << to)) return 'Bu elde başkasının kartlarını gördün, el bitince oturabilirsin';
          if (occ && !occ.bot && inHand(st)) noteSeen(st, occ.cid, to); // yeri dolan kopuk oyuncu kendi elini biliyor
          st.players[to] = human(st, cid); delete st.members[cid].yan;
          return;
        }
        if (s < 0 && occ && !occ.bot && online(occ.cid)) return 'Koltuk dolu';
        if (s >= 0) st.players[s] = occ;
        st.players[to] = human(st, cid); delete st.members[cid].yan;
        return;
      }
      case 'stand': { // oynamayacak olan: yerine bekleyen geçer, bekleyen yoksa yer boşalır ve kendisi yancı kalır (yan)
        if (inGame(st)) return 'Oyun sürerken yer değiştirilemez';
        if (s < 0) return 'Zaten oynamıyorsun';
        const w = Object.keys(st.members).find(c => seatOf(st, c) < 0 && online(c) && !st.members[c].yan);
        if (w) st.players[s] = human(st, w); else { st.players[s] = null; st.members[cid].yan = 1; }
        return;
      }
      case 'see': { // yancı: seat -1 bakmayı bırakır
        const k = a.seat;
        if (s >= 0) return 'Oturan oyuncu başkasının eline bakamaz';
        if (!Number.isInteger(k) || k < -1 || k >= n) return 'Geçersiz koltuk';
        noteSeen(st, cid); st.see = st.see || {};
        if (k < 0) delete st.see[cid]; else { st.see[cid] = k; noteSeen(st, cid); }
        return;
      }
      case 'leave':
        noteSeen(st, cid, s >= 0 && inHand(st) ? s : looks(st, cid)); if (st.see) delete st.see[cid]; // kalkan, elini gördüğü yerden başkasına bu elde oturamaz
        if (s >= 0) st.players[s] = inGame(st) ? botAt(st, s) : null;
        delete st.members[cid];
        if (st.owner === cid) {
          const h = st.players.find(p => p && !p.bot && online(p.cid)) || st.players.find(p => p && !p.bot);
          if (h) st.owner = h.cid;
        }
        if (!inGame(st)) seatAll(st, online);
        return;
      case 'bot': {
        if (inGame(st)) return 'Oyun başladı';
        if (!isAdmin(st, cid, online)) return 'Bunu odayı kuran yapabilir';
        const p = st.players[a.seat];
        if (p === undefined) return 'Geçersiz koltuk';
        if (a.on && (!p || (!p.bot && !online(p.cid)))) st.players[a.seat] = botAt(st, a.seat);
        else if (!a.on && p && p.bot) st.players[a.seat] = null;
        return;
      }
      case 'cfg': case 'mode':
        if (inGame(st)) return 'Oyun başladı';
        if (!isAdmin(st, cid, online)) return 'Ayarları odayı kuran değiştirebilir';
        if (a.t === 'mode') {
          if (!a.cfg || typeof a.cfg.mode !== 'string' || !Object.hasOwn(GAMES, a.cfg.mode)) return 'Geçersiz oyun';
          st.cfg = cleanCfg(a.cfg);
        } else {
          if (!okCfg(a.k, a.v)) return Object.hasOwn(NUMS, a.k) ? `${NUMS[a.k][0]} ile ${NUMS[a.k][1]} arasında olmalı` : 'Geçersiz ayar';
          st.cfg[a.k] = a.v;
        }
        if (seats(st.cfg) !== n) reseat(st, online);
        return;
      case 'start':
        if (inGame(st)) return;
        if (!isAdmin(st, cid, online)) return 'Oyunu odayı kuran başlatır';
        seatAll(st, online, true);
        st.players.forEach((p, i) => { if (!p || !p.bot && !online(p.cid)) st.players[i] = botAt(st, i); });
        Object.assign(st, { score: zeros(sides(st)), history: [], parts: zeros(sides(st)), partLog: [], winner: -1, dealer: -1, see: {}, saw: {}, log: [], rec: null, hands: null, gid: newId(), t0: Date.now() }); // koltuklar değişmiş olabilir: yancı yeniden seçsin
        if (paired(st) && !st.cfg.es && st.players.filter(p => !p.bot).length > 1) startKura(st); else begin(st);
        return;
      case 'kura': // aynı anda birkaç kişi dokunabilir: hamle numarasına bakılmaz
        if (st.phase !== 'kura' || s < 0) return;
        if (!Number.isInteger(a.i) || a.i < 0 || a.i > 3) return 'Geçersiz kart';
        if (st.kura.by.includes(s)) return;
        if (st.kura.by[a.i] >= 0) return 'Bu kart alındı, başka kart seç';
        st.kura.by[a.i] = s; st.tk++;
        return;
      case 'lobby':
        if (!inGame(st)) return; // iki kişi aynı anda bastı
        if (st.phase !== 'gameEnd' && !isAdmin(st, cid, online)) return 'Bunu odayı kuran yapabilir';
        if (s < 0 && !isAdmin(st, cid, online)) return 'Bunu oyuncular yapabilir';
        if (st.phase !== 'gameEnd' && st.phase !== 'kura') record(st, true);
        st.phase = 'lobby'; st.tk++;
        st.players = st.players.map(p => p && p.bot ? null : p); seatAll(st, online); // botlar kalkar, sonradan gelenler oyuna girer
        return;
    }
    if (s < 0) return 'Masada oturmuyorsun';
    if (a.tk !== st.tk) return 'stale';
    return move(st, s, a);
  }
  function move(st, s, a) {
    if (st.cfg.mode === 'okey') return Okey.move(st, s, a);
    switch (a.t) {
      case 'bid': return bid(st, s, a.n);
      case 'trump': return pickTrump(st, s, a.s);
      case 'bury': return bury(st, s, a.cards);
      case 'give': return give(st, s, a.c);
      case 'play': return play(st, s, a.c);
      case 'bluff': return bluff(st, s, a.c);
      case 'claim': return answer(st, s, !!a.see);
    }
    return 'Bilinmeyen işlem';
  }

  /* ---- bir oyuncunun görebileceği durum ---- */
  function view(st, cid, online) {
    const you = seatOf(st, cid), g = inGame(st), pisti = st.cfg.mode === 'pisti';
    const v = {
      sv: st.sv, tk: st.tk, phase: st.phase, cfg: st.cfg, you,
      admin: isAdmin(st, cid, online), owner: st.owner,
      players: st.players.map((p, i) => p && {
        cid: p.cid, name: p.name, bot: p.bot, on: p.bot || online(p.cid), n: g && st.phase !== 'kura' && st.hands ? st.hands[i].length : 0
      }),
      watchers: Object.keys(st.members).filter(c => seatOf(st, c) < 0 && online(c)).map(c => ({ cid: c, name: st.members[c].name, ...(st.members[c].yan ? { yan: 1 } : {}), ...(g && looks(st, c) >= 0 ? { see: looks(st, c) } : {}) })), // see: kimin eline bakıyor, herkes bilsin
      score: st.score, history: st.history, parts: st.parts, partLog: st.partLog, goal: goal(st), winner: st.winner, ack: st.acks[cid] || 0
    };
    if (st.rec && (!g || st.phase === 'gameEnd') && st.recTo.includes(cid)) v.rec = st.rec;
    if (!g) return v;
    if (st.phase === 'kura') { v.kura = { by: st.kura.by, c: st.kura.cards.map((c, i) => st.kura.by[i] >= 0 ? c : -1) }; return v; } // kapalı kartın ne olduğu kimseye gitmez
    const see = looks(st, cid); if (you < 0) v.see = see; if (see >= 0) v.seeHand = st.hands[see]; // see: -1 yancı henüz seçmedi; alan hiç yoksa masayı eski sürüm yürütüyor
    Object.assign(v, {
      dealer: st.dealer, turn: st.turn, bids: st.bids, high: st.high, forced: st.forced, trump: st.trump,
      declarer: st.declarer, trick: st.trick, last: st.last, won: st.won, broken: st.broken, result: st.result,
      hand: you >= 0 ? st.hands[you] : [], tgt: st.tgt,
      actor: actor(st), open: openSeat(st), openHand: openSeat(st) >= 0 ? st.hands[openSeat(st)] : [],
      legal: st.cfg.mode !== 'okey' && you >= 0 && st.phase === 'play' && actor(st) === you ? legalFor(st, st.turn) : [] // sıradaki elden oynanabilenler
    });
    if (st.cfg.mode === 'okey') return Object.assign(v, Okey.view(st, you));
    if (!pisti) Object.assign(v, {
      kittyN: st.kitty.length, kittyUp: st.phase === 'show' ? st.kitty : null, dead: st.turn === you ? deadCards(st) : [], got: you >= 0 && you === st.declarer ? st.got : [], // yerden gelenleri yalnız kozcu bilir
      swaps: st.swaps, swapLog: st.swapLog.filter(x => you >= 0 && (x.f === you || x.t === you)) // takası yalnız veren ile alan görür
    });
    else Object.assign(v, {
      pile: st.pile.map(p => p.shut && p.s !== you ? { s: p.s, c: -1, shut: 1 } : p), claim: st.claim ? { s: st.claim.s } : null, canBluff: st.turn === you && canBluff(st), downN: st.down.length, deckN: st.deck.length, cards: st.cap.map(x => x.length), pis: st.pis, take: st.take,
      downSeen: st.downSeen && st.downSeen.s === you ? st.downSeen.cards : null // kapalı üç kartı yalnız alan görür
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
    if (st.cfg.mode === 'okey') return Okey.bot(st, s);
    const hand = st.hands[s];
    if (st.phase === 'bid') {
      const four = N(st) === 4, est = bestTrump(hand).p + (four ? 3.2 : 3.6), want = st.high ? st.high.n + 1 : MIN_BID;
      const partner = four && st.high && st.high.s === mate(s);
      return { t: 'bid', n: want <= perHand(st) && est >= want + (partner ? 1 : 0) ? want : 0 };
    }
    if (st.phase === 'trump') return { t: 'trump', s: bestTrump(hand).s };
    if (st.phase === 'bury') return { t: 'bury', cards: botBury(hand, st.trump) };
    if (st.phase === 'give') return { t: 'give', c: hand.filter(c => !deadCards(st).includes(c)).reduce((x, y) => giveKey(hand, y) < giveKey(hand, x) ? y : x) };
    if (st.phase === 'claim') return { t: 'claim', see: botSees(st, s) };
    if (st.cfg.mode !== 'pisti') return { t: 'play', c: botCard(st, s) };
    const c = botPisti(st, s), top = st.pile[0];
    // Yalnız gerçek bot blöf yapar: kopan oyuncunun yerine oynarken onun adına kumar oynamaz
    if (canBluff(st) && st.players[s].bot && (rank(c) === rank(top.c) ? randInt(10) < 6 : rank(c) !== JACK && randInt(100) < 18)) return { t: 'bluff', c };
    return { t: 'play', c };
  }
  const count = (hand, x) => hand.filter(c => suit(c) === x).length;
  function botBury(hand, T) { // kısa renkleri boşalt; koz, as ve arkalı papaz kalsın
    const key = c => suit(c) === T ? 100 + rank(c) : rank(c) + count(hand, suit(c)) * 1.5 + (rank(c) === 12 ? 40 : rank(c) === 11 && count(hand, suit(c)) > 1 ? 12 : 0);
    return hand.slice().sort((a, b) => key(a) - key(b)).slice(0, 4);
  }
  // Ası bende olan renkten istemek boşa gider: küçük kart, as ve papazı bende olmayan renkten
  const giveKey = (hand, c) => rank(c) + (hand.includes(suit(c) * 13 + 12) ? 6 : 0) + (hand.includes(suit(c) * 13 + 11) ? 2 : 0);
  function botPisti(st, s) {
    const hand = st.hands[s], top = st.pile[st.pile.length - 1], low = a => a.reduce((x, y) => cost(y) < cost(x) ? y : x);
    const seen = r => st.seen.filter(c => rank(c) === r).length;
    const cost = c => (rank(c) === JACK ? 50 : 0) + cardPts(c) * 3 - (seen(rank(c)) + hand.filter(x => rank(x) === rank(c)).length) * 2; // çok çıkmış değer güvenlidir
    if (top) {
      const same = hand.filter(c => rank(c) === rank(top.c)), jack = hand.filter(c => rank(c) === JACK);
      if (same.length) return same[0];
      const worth = st.pile.reduce((a, p) => a + cardPts(p.c), 0) + (st.pile.length + st.down.length) * .4;
      if (jack.length && worth >= 1.6) return jack[0];
    }
    return low(hand);
  }
  function botSees(st, s) { // kartın gerçekten pişti olma ihtimali düşükse açtır
    const r = rank(st.pile[0].c), known = [...st.seen, ...st.hands[s]], left = 4 - known.filter(c => rank(c) === r).length;
    if (left <= 0) return true;
    const has = Math.min(.95, left * (st.hands[st.claim.s].length + 1) / (52 - known.length)), real = has * .6 / (has * .6 + (1 - has) * .18);
    return randInt(100) < 12 ? real >= .7 : real < .7; // arada bir tersini yapsın, ezberlenmesin
  }
  function botCard(st, s) {
    const opts = legalFor(st, s), T = st.trump, hand = st.hands[s];
    if (opts.length === 1) return opts[0];
    const low = a => a.reduce((x, y) => rank(y) < rank(x) ? y : x);
    const cnt = x => count(hand, x), mine = side(st, s) === side(st, st.declarer);
    // el açıksa kozcu kendi elini de ortağınınkini de bilir: ikisi birden rakipten düşülür
    const other = openSeat(st) >= 0 && mine ? st.hands[mate(s)] : [];
    const gone = new Set([...st.seen, ...hand, ...other, ...(s === st.declarer ? st.buried : [])]);
    const master = c => { for (let r = rank(c) + 1; r < 13; r++) if (!gone.has(suit(c) * 13 + r)) return false; return true; };
    if (!st.trick.length) {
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
      if (st.trick.length === N(st) - 1 || suit(wins[0]) === T) return low(wins);
      const m = wins.filter(master);
      return m.length ? m[0] : low(wins);
    }
    const side1 = opts.filter(c => suit(c) !== T);
    return low(side1.length ? side1 : opts);
  }

  /* ---- zaman akışı: botlar, el toplama, sonraki el, kopan oyuncular ---- */
  const waitFor = st => st.phase === 'partEnd' ? 9000 : st.phase === 'handEnd' ? { pisti: 7000, okey: 10000 }[st.cfg.mode] || 5000 : 0; // sonuç bu kadar görünür, sonra el kendiliğinden dağıtılır
  const onlyCard = st => st.phase === 'play' && st.cfg.mode !== 'pisti' && st.cfg.mode !== 'okey' && legalFor(st, st.turn).length === 1; // bataklarda mecbur kart ve son kart
  class Runner {
    constructor(st, online, offlineSince) { this.st = st; this.online = online; this.offlineSince = offlineSince; this.tk = -1; this.since = 0; }
    // Durum değiştiyse true döner.
    step(now) {
      const st = this.st;
      if (st.tk !== this.tk) { this.tk = st.tk; this.since = now; }
      const el = now - this.since, wait = waitFor(st);
      if (st.phase === 'kura') return this.kura(st, el);
      if (st.phase === 'trickEnd') { if (el < (st.take && st.take.kind ? 2800 : 1500)) return false; finishTrick(st); return true; }
      if (st.phase === 'show') { if (el < 3000) return false; takeKitty(st); return true; }
      if (wait) { if (el < wait) return false; deal(st); return true; }
      if (!ACTING.includes(st.phase)) return false;
      const p = st.players[actor(st)];
      if (p.bot) { if (el < (st.phase === 'play' ? 800 : 1100)) return false; }
      else if (onlyCard(st)) { if (el < 700 + st.tk % 5 * 110) return false; } // oynanabilecek tek kart: beklemeden oynanır
      else {
        const late = st.cfg.time && el >= st.cfg.time * 1000, gone = !this.online(p.cid) && el >= 1000 && now - this.offlineSince(p.cid) >= 30000;
        if (!late && !gone) return false;
        if (!gone && st.cfg.mode === 'okey') { move(st, st.turn, Okey.idle(st, st.turn)); return true; }
      }
      move(st, actor(st), botAction(st, st.turn)); return true;
    }
    kura(st, el) { // önce insanlar seçer; 20 sn seçmeyenin (kopuksa 4 sn) ve botların kartını masa çeker
      const { by } = st.kura, wait = st.players.map((p, s) => s).filter(s => !by.includes(s)); if (!wait.length) { if (el < 3600) return false; endKura(st); return true; }
      const ppl = wait.filter(s => !st.players[s].bot), off = ppl.filter(s => !this.online(st.players[s].cid)), s = !ppl.length ? el >= 700 ? wait[0] : -1 : off.length && el >= 4000 ? off[0] : el >= 20000 ? ppl[0] : -1; if (s < 0) return false;
      const free = [0, 1, 2, 3].filter(i => by[i] < 0); by[free[randInt(free.length)]] = s; st.tk++; return true;
    }
    left(now) { // hamle süresi ya da sonraki ele kalan ms, yoksa 0
      const st = this.st, el = st.tk === this.tk ? now - this.since : 0, wait = waitFor(st);
      if (wait) return Math.max(1, wait - el);
      if (!st.cfg.time || !ACTING.includes(st.phase) || st.players[actor(st)].bot) return 0;
      return Math.max(1, st.cfg.time * 1000 - el);
    }
  }

  root.Engine = {
    GAMES, CFG_CHOICES, NUMS, MIN_BID, MOVES, base, handCap, bluff, answer, locked, takeKitty, ACTING, suit, rank, next, sideOf, alone, settle, seats, side, sides, cleanCfg, newRoom, deal, goal, up, legal, legalFor, trickWinner, scoreHand, scorePisti,
    bid, pickTrump, bury, give, play, finishTrick, join, act, view, seatOf, actor, openSeat, botAction, Runner, shuffled, onlyCard, startKura, endKura
  };
})(typeof self !== 'undefined' ? self : globalThis);
