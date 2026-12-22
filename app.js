/* Arayüz: giriş, oda, masa. Oyunun kuralları engine.js'te, bağlantı net.js'te. */
// Bilgisayardaki dosyadan açılan masanın linki kimsede açılmaz, paylaşmak Chrome'u da çökertir: yayındaki adrese geç.
if (location.protocol === 'file:') location.replace('https://fikoretta.github.io/batak/');
else {
  'use strict';
  const E = Engine, { Room, Solo, store, newCode, cleanCode, validCode, cleanName } = Net;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const profile = new URLSearchParams(location.search).get('p') || ''; // aynı cihazda deneme için ayrı kimlik
  const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const SUIT = ['Maça', 'Kupa', 'Sinek', 'Karo'];
  const PHRASES = ['Eline sağlık ortak', 'Hadi oyna', 'Ne yaptın ya', 'Yazıyorum bunu', 'Batırdık!', 'Çaylar benden', 'Şans işte', 'Son el, söz'];
  const col = s => s === 1 || s === 3 ? 'r' : 'k';
  const ico = (s, c = '') => `<svg class="${col(s)} ${c}" aria-hidden="true"><use href="#s${s}"/></svg>`;
  const cname = c => `${SUIT[E.suit(c)]} ${RANK[E.rank(c)]}`;
  const card = (c, cls = '') => `<div class="card ${col(E.suit(c))} ${cls}"><b>${RANK[E.rank(c)]}</b>${ico(E.suit(c))}${ico(E.suit(c), 'big')}</div>`;

  let room = null, V = null, screen = '', solo = false, status = '', sheet = null, sel = -1, sent = -1, dead = { tk: -1 }, says = {}, html = {}, prev = null, wake = null;
  const pref = Object.assign({ name: '', tap2: false, mute: false }, store.get('pref' + profile));
  const savePref = () => store.set('pref' + profile, pref);

  // Yalnız değişen parçayı yeniler; dokunuş ve animasyonlar bozulmaz.
  function put(id, h) { const el = $(id); if (el && html[id] !== h) { html[id] = h; el.innerHTML = h; } }
  function show(name, h) { if (screen === name) return; screen = name; html = {}; $('app').innerHTML = h; scrollTo(0, 0); }

  /* ---- ses ---- */
  let ac;
  function beep(f, d = .09, v = .12, at = 0) {
    if (pref.mute || !ac || ac.state !== 'running') return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
  }
  addEventListener('pointerdown', () => { try { ac = ac || new (self.AudioContext || self.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch { /* ses yok */ } }, { passive: true });
  const buzz = n => { if (!pref.mute && navigator.vibrate) try { navigator.vibrate(n); } catch { /* yok */ } };

  async function keepAwake() {
    if (wake || document.hidden || !navigator.wakeLock) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room) keepAwake(); });

  let toastT;
  function toast(t) { $('toast').innerHTML = `<div>${esc(t)}</div>`; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').innerHTML = ''; }, 2600); }

  /* ---- giriş ---- */
  const ART = `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><radialGradient id="g1" cx="50%" cy="38%"><stop offset="0" stop-color="#a8324a"/><stop offset="1" stop-color="#7d1c2b"/></radialGradient>
    <linearGradient id="g2" x1="0" x2="1"><stop offset="0" stop-color="#8f1d10"/><stop offset=".5" stop-color="#d9481c"/><stop offset="1" stop-color="#8f1d10"/></linearGradient></defs>
    <rect width="400" height="260" fill="url(#g1)"/>
    <g transform="translate(-14 0)"><ellipse cx="318" cy="226" rx="62" ry="15" fill="#0003"/><ellipse cx="312" cy="219" rx="54" ry="14" fill="#fffaf0"/><ellipse cx="312" cy="216" rx="40" ry="9" fill="#e2d6c2"/>
    <path d="M285 118c0 26 11 34 11 50 0 18-10 22-8 38 2 11 46 11 48 0 2-16-8-20-8-38 0-16 11-24 11-50z" fill="#ffffff3d"/>
    <path d="M287 130c1 20 12 28 12 40 0 18-10 22-8 34 2 9 40 9 42 0 2-12-8-16-8-34 0-12 11-20 12-40z" fill="url(#g2)"/>
    <ellipse cx="312" cy="130" rx="25" ry="5" fill="#ee7a3c"/><ellipse cx="312" cy="118" rx="27" ry="5.500" fill="none" stroke="#fff9" stroke-width="2"/><path d="M294 134c1 14 8 22 9 34" stroke="#fff8" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M304 104c-7-12 7-18 0-32M320 106c-7-12 7-18 0-32" stroke="#fff5" stroke-width="4" fill="none" stroke-linecap="round"/></g>
    <g transform="translate(166 262) scale(.86)">${[[-34, 0, 'A', '#23161a'], [-17, 1, 'K', '#c8203a'], [0, 2, 'Q', '#23161a'], [17, 3, 'J', '#c8203a']].map(([a, s, r, f]) => `<g transform="rotate(${a}) translate(-41 -212)"><rect x="3" y="4" width="82" height="118" rx="9" fill="#0004"/><rect width="82" height="118" rx="9" fill="#fffaf0"/><g fill="${f}"><text x="9" y="28" font-family="Rubik,sans-serif" font-weight="700" font-size="25">${r}</text><use href="#s${s}" x="8" y="33" width="19" height="19"/><use href="#s${s}" x="22" y="50" width="46" height="46"/></g></g>`).join('')}</g></svg>`;

  function home(code) {
    show('home', `<div class="home"><div class="art">${ART}</div><form class="form" id="f" autocomplete="off">
      <h1>Eşli batak</h1>
      <label>Adın<input id="name" maxlength="14" placeholder="Masada görünecek ad" value="${esc(pref.name)}" autocomplete="off"></label>
      ${code ? `<button class="go" id="join">${code} masasına otur</button><button type="button" class="quiet" data-do="fresh">Başka bir masa kur</button>`
        : `<button type="button" class="go" data-do="create">Masa kur, linki gönder</button>
      <div class="row code"><input id="code" maxlength="8" placeholder="Oda kodu" aria-label="Oda kodu" autocapitalize="characters"><button class="fit us" id="join">Katıl</button></div>
      <button type="button" class="quiet" data-do="solo">Botlarla antrenman yap</button>`}
    </form></div>`);
    $('f').addEventListener('submit', e => { e.preventDefault(); const c = code || cleanCode($('code').value); if (!validCode(c)) return toast('Kod 6 karakter olmalı'); if (takeName()) enter(c, false); });
  }
  function takeName() {
    const n = cleanName($('name').value);
    if (!n) { toast('Önce adını yaz'); $('name').focus(); return false; }
    pref.name = n; savePref(); return true;
  }
  function enter(code, create) {
    if (!self.crypto || !crypto.subtle || !self.structuredClone) return toast('Bu tarayıcı çok eski. Safari ya da Chrome ile aç.');
    solo = false; V = null; status = '';
    store.set('last' + profile, { code, at: Date.now() });
    if (location.hash.slice(1) !== code) history.replaceState(null, '', location.pathname + location.search + '#' + code);
    show('wait', `<div class="lobby"><h1>${code}</h1><p id="waitmsg">Masaya bağlanılıyor…</p><button data-do="leave">Vazgeç</button></div>`);
    room = new Room({ code, name: pref.name, create, profile, onview, onstatus, onsay, onerr: toast });
    room.start().catch(() => { toast('Bağlantı kurulamadı. Sayfayı yenile.'); });
    self.batak = room; keepAwake();
  }
  function startSolo() { solo = true; V = null; room = new Solo({ name: pref.name, onview }); self.batak = room; room.start(); keepAwake(); }
  function quit() {
    if (room) { room.onview = room.onstatus = room.onsay = room.onerr = () => {}; room.leave(); } room = null; V = null; prev = null; sheet = null; says = {}; status = ''; store.del('last' + profile);
    if (wake) { wake.release().catch(() => {}); wake = null; }
    history.replaceState(null, '', location.pathname + location.search); put('sheet', ''); $('sheet').innerHTML = ''; banner(); home();
  }

  /* ---- gelen durum ---- */
  function onview(v) {
    prev = V; V = v;
    if (!prev || prev.tk !== v.tk) { sent = sel = -1; dead = { tk: v.tk, ms: v.left || 0, at: Date.now() }; feel(prev, v); }
    if (sheet && ['hand', 'end'].includes(sheet) && !['handEnd', 'gameEnd'].includes(v.phase)) sheet = null;
    if (prev && prev.phase !== v.phase) { if (v.phase === 'handEnd') sheet = 'hand'; if (v.phase === 'gameEnd') sheet = 'end'; }
    else if (!prev && v.phase === 'handEnd') sheet = 'hand'; else if (!prev && v.phase === 'gameEnd') sheet = 'end';
    render();
  }
  function feel(p, v) {
    if (v.phase === 'lobby') return;
    if (p && p.trick && v.trick.length > p.trick.length) beep(240, .06, .16);
    if (v.actor === v.you && ['bid', 'trump', 'play'].includes(v.phase) && !(p && p.tk === v.tk)) { beep(660, .12, .1, .05); beep(880, .16, .1, .17); buzz(60); }
    if (p && p.phase !== v.phase && (v.phase === 'handEnd' || v.phase === 'gameEnd')) [523, 659, 784].forEach((f, i) => beep(f, .2, .12, i * .13));
  }
  function onstatus(s) { status = s; banner(); }
  function onsay(cid, t) {
    if (!V) return; const s = V.players.findIndex(p => p && p.cid === cid); if (s < 0) return;
    says[s] = { t, k: Math.random() }; const k = says[s].k; render(); beep(500, .05, .06);
    setTimeout(() => { if (says[s] && says[s].k === k) { delete says[s]; render(); } }, 4500);
  }
  function banner() {
    let t = '';
    if (room && !solo) {
      if (status === 'offline') t = 'Bağlantı bekleniyor…';
      if (status === 'hostlost') t = room.canResume ? 'Oyunu yürüten telefonun bağlantısı koptu.' : 'Bağlantı koptu, oyunun devredilmesi bekleniyor…';
      if (status === 'nohost') t = 'Masada şu an kimse görünmüyor. Kodu kontrol et ya da masayı kuranın sayfayı açmasını bekle.';
      if (['hostlost', 'nohost'].includes(status) && room.canResume) t += '<button data-do="resume">Oyunu bu telefondan sürdür</button>';
      if (screen === 'wait' && $('waitmsg')) $('waitmsg').textContent = status === 'nohost' ? 'Masa aranıyor…' : 'Masaya bağlanılıyor…';
    }
    if (html.banner !== t) { html.banner = t; $('banner').innerHTML = t ? `<div>${t}</div>` : ''; }
    $('banner').className = screen === 'table' ? 'up' : '';
  }

  /* ---- çizim ---- */
  const tm = s => { const b = V.you >= 0 ? V.you : 0; return s % 2 === b % 2 ? 'us' : 'them'; };
  const pos = s => (s - (V.you >= 0 ? V.you : 0) + 4) % 4;
  const label = t => V.you >= 0 ? (t === V.you % 2 ? 'Biz' : 'Onlar') : [0, 1, 2, 3].filter(s => s % 2 === t && V.players[s]).map(s => V.players[s].name).join(' + ');
  const order = () => { const m = V.you >= 0 ? V.you % 2 : 0; return [m, 1 - m]; };
  const sgn = n => n > 0 ? '+' + n : String(n).replace('-', '−');

  function render() {
    if (!V) return;
    if (V.phase === 'lobby') lobby(); else table();
    drawSheet(); banner();
  }

  function lobby() {
    show('lobby', `<div class="lobby"><div class="top"><div><small>Oda kodu</small><br><b>${room.code}</b></div><button data-do="ask-leave">Çık</button></div>
      <div class="row"><button class="go" data-do="share">Linki arkadaşlarına gönder</button></div>
      <div><div class="seats" id="seats"></div></div><p class="note" id="lnote"></p>
      <div id="lstart"></div><h2>Masa kuralları</h2><div class="opts" id="opts"></div><button class="quiet" data-do="rules">Oyunun kurallarını oku</button></div>`);
    const area = ['d', 'r', 't', 'l'], A = V.admin;
    put('seats', [0, 1, 2, 3].map(p => {
      const s = (p + Math.max(0, V.you)) % 4, x = V.players[s];
      const b = x ? `<button class="seat full ${tm(s)} ${s === V.you ? 'me' : ''}" data-do="sit" data-n="${s}" ${s === V.you ? 'disabled style="opacity:1"' : ''}><b>${esc(x.name)}</b><small>${s === V.you ? 'sen' : x.bot ? 'bilgisayar' : !x.on ? 'bağlantı yok' : V.you >= 0 && tm(s) === 'us' ? 'ortağın' : 'rakip'}</small></button>`
        : `<button class="seat ${tm(s)}" data-do="sit" data-n="${s}"><b>Boş</b><small>${V.you >= 0 ? 'buraya geç' : 'otur'}</small></button>`;
      const bot = A && s !== V.you && (!x || x.bot || !x.on) ? `<button data-do="${x && x.bot ? 'unbot' : 'bot'}" data-n="${s}">${x && x.bot ? 'Botu kaldır' : 'Bot koy'}</button>` : '';
      return `<div class="wrapbot" style="grid-area:${area[p]}">${b}${bot}</div>`;
    }).join('') + '<div class="mid">Karşılıklı<br>oturanlar ortak</div>');
    const people = V.players.filter(x => x && !x.bot && x.on).length, empty = V.players.filter(x => !x || (!x.bot && !x.on)).length;
    put('lnote', `Yer değiştirmek için bir koltuğa dokun.${V.watchers.length ? ' İzleyenler: ' + esc(V.watchers.join(', ')) + '.' : ''}`);
    put('lstart', A ? `<button class="us" style="width:100%" data-do="start" ${V.you < 0 ? 'disabled' : ''}>${empty ? `Oyunu başlat (${empty} koltuğa bot oturur)` : 'Oyunu başlat'}</button>`
      : `<p>${people < 4 ? 'Arkadaşlar bekleniyor.' : 'Masa tamam.'} Oyunu masayı kuran başlatacak.</p>`);
    const o = (k, t, names) => `<div class="opt"><span>${t}</span><div class="seg" role="group" aria-label="${t}">${E.CFG_CHOICES[k].map((v, i) => `<button data-do="cfg" data-k="${k}" data-n="${v}" aria-pressed="${V.cfg[k] === v}" ${A ? '' : 'disabled'}>${names ? names[i] : v}</button>`).join('')}</div></div>`;
    put('opts', o('min', 'En düşük ihale') + o('target', 'Oyun kaçta biter') + o('lock', 'Koz çakılmadan koz çıkılmaz', ['Evet', 'Hayır']) + o('def', 'Rakip en az kaç el almalı', ['2', '1', 'Yok']) + o('time', 'Hamle süresi', ['Yok', '30 sn', '60 sn'])
      + o('open', 'Kozcunun ortağı elini açar', ['Koz seçilince', 'Kozdan önce', 'Açmaz']).replace('"opt"', '"opt long"'));
  }

  function table() {
    show('table', `<div class="table"><div class="bar"><button class="score" id="score" data-do="score" aria-label="Skor tablosu"></button><div class="deal" id="deal"></div>
      <button class="icon" data-do="say" aria-label="Laf at"><svg viewBox="0 0 24 24" width="24" height="24" style="vertical-align:-6px"><path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/></svg></button><button class="icon" data-do="menu" aria-label="Menü">≡</button></div><div id="open"></div>
      <div class="felt">${[0, 1, 2, 3].map(p => `<div id="p${p}" class="plate p${p}"></div><div id="t${p}" class="slot"></div>`).join('')}<div id="mid"></div></div><div class="hand" id="hand"></div></div>`);
    const [u, o] = order();
    put('score', [[u, 'us'], [o, 'them']].map(([t, c]) => `<span class="${c}">${V.you >= 0 ? label(t) : t + 1 + '. takım'}<b>${sgn(V.score[t])}</b></span>`).join(''));
    const T = V.trump, D = V.declarer;
    put('deal', D < 0 ? `İhale${V.high ? `<br><b>${V.high.n}</b>` : ''}` : `${esc(V.players[D].name)}<br><b>${V.high.n} ${T >= 0 ? ico(T) + `<span class="note">${SUIT[T]}</span>` : ''}</b>`);

    const show4 = V.trick, wOf = V.phase === 'trickEnd' ? V.turn : -1;
    for (let s = 0; s < 4; s++) {
      const p = pos(s), x = V.players[s], active = V.turn === s && ['bid', 'trump', 'play'].includes(V.phase), el = $('p' + p);
      el.className = `plate p${p} ${tm(s)} ${active ? 'turn' : ''} ${x.on ? '' : 'off'}`;
      let tag = '';
      if (V.phase === 'bid' && V.bids[s] !== null) tag = V.bids[s] === 0 ? '<div class="tag pas">Pas</div>' : `<div class="tag">${V.bids[s]}</div>`;
      const info = !x.on ? 'bağlantı yok' : V.phase === 'bid' ? (s === V.dealer ? 'dağıttı' : '&nbsp;') : `${V.won[s]} el${s === V.open ? ', açık' : ''}`;
      const sit = V.you < 0 && (x.bot || !x.on) ? `<button data-do="sit" data-n="${s}">Otur</button>` : '';
      put('p' + p, `<div class="name"><b>${esc(x.name)}</b>${info}${active && dead.ms ? `<i data-tk="${dead.tk}" style="animation-duration:${dead.ms}ms!important"></i>` : ''}</div>${tag}${sit}${says[s] ? `<div class="say">${esc(says[s].t)}</div>` : ''}`);
      const bar = el.querySelector('.name i'); if (bar && !bar.style.animationDelay) bar.style.animationDelay = (dead.at - Date.now()) + 'ms';
      const c = show4.find(t => t.s === s);
      put('t' + p, c ? card(c.c, wOf === s ? 'win ' + tm(s) : '') : '');
    }
    openHand(); middle(); hand();
  }

  // Kozcunun ortağının yere açtığı el: herkes görür, kartlarını kozcu oynar.
  function openHand() {
    const s = V.open, on = s >= 0 && s !== V.you && V.openHand.length > 0, el = $('open');
    let cap = '';
    if (s >= 0) {
      const mine = V.actor === V.you && V.turn === s, k = esc(V.players[V.declarer].name), n = esc(V.players[s].name);
      cap = s === V.you ? `Elin açık, kartlarını ${k} oynuyor` : V.you === V.declarer ? mine ? 'Ortağının eli: sıra burada, kart seç' : 'Ortağının eli' : `${n} elini açtı, ${k} oynuyor`;
    }
    $('app').firstElementChild.classList.toggle('op', on);
    el.className = s >= 0 ? `${tm(s)} ${V.turn === s && V.phase === 'play' ? 'turn' : ''}` : '';
    put('open', s >= 0 ? `<p>${cap}</p>${on ? `<div class="lines">${lines(V.openHand, s)}</div>` : ''}` : '');
  }

  function middle() {
    const mine = V.turn === V.you && V.you >= 0; let h = '';
    if (V.phase === 'bid' && mine) {
      const f = V.high ? V.high.n + 1 : V.cfg.min, said = [1, 2, 3].map(i => (V.you + i) % 4).filter(s => V.bids[s] !== null).map(s => `${s % 2 === V.you % 2 ? 'Ortağın' : esc(V.players[s].name)}: ${V.bids[s] || 'Pas'}`).join(' · ')
        || (V.you === E.next(V.dealer) ? `İlk söz sende. Kimse girmezse ${V.cfg.min - 1} ile sana kalır.` : '');
      const n = []; for (let i = f; i <= 13; i++) n.push(`<button data-do="bid" data-n="${i}">${i}</button>`);
      h = `<div class="ask"><h2>Kaç el alırız?</h2>${said ? `<p class="note">${said}</p>` : ''}<div class="nums" style="grid-template-columns:repeat(${n.length === 6 ? 3 : Math.min(5, n.length)},minmax(0,1fr))">${n.join('')}</div><button data-do="bid" data-n="0">Pas</button></div>`;
    } else if (V.phase === 'trump' && mine) {
      h = `<div class="ask"><h2>Koz ne olsun?</h2><p class="note">${V.forced ? `Herkes pas dedi, ${V.high.n} ile sana kaldı` : `İhale ${V.high.n} ile sende`}</p><div class="suits">${[0, 1, 2, 3].map(s => `<button data-do="trump" data-n="${s}" aria-label="${SUIT[s]}">${ico(s)}</button>`).join('')}</div></div>`;
    } else if (V.phase === 'bid') h = `<div class="tell">${esc(V.players[V.turn].name)} düşünüyor</div>`;
    else if (V.phase === 'trump') h = `<div class="tell">${esc(V.players[V.turn].name)} koz seçiyor</div>`;
    else if (V.phase === 'play' && !V.trick.length) h = `<div class="tell">${V.actor === V.you ? mine ? 'Sıra sende, kart çık' : 'Ortağının elinden kart çık' : esc(V.players[V.actor].name) + (V.turn === V.open ? V.open === V.you ? ' senin elinden çıkıyor' : ' ortağının elinden çıkıyor' : ' çıkıyor')}</div>`;
    put('mid', h);
  }

  function hand() {
    if (V.you < 0) return put('hand', '<p class="note" style="padding:14px;text-align:center">Masayı izliyorsun. Bot oturan ya da bağlantısı kopan bir koltuğa oturabilirsin.</p>');
    put('hand', lines(V.hand, V.you));
  }
  function lines(list, seat) { // bir elin kart sıraları; seat: elin sahibi
    const T = V.trump, ord = T < 0 ? [0, 1, 2, 3] : [T, ...(T % 2 ? [0, 1, 2, 3] : [1, 0, 3, 2]).filter(s => s !== T)];
    const cards = list.slice().sort((a, b) => ord.indexOf(E.suit(a)) - ord.indexOf(E.suit(b)) || b - a);
    const wide = innerWidth > 640 || innerWidth > innerHeight, half = !wide && cards.length > 7 ? Math.ceil(cards.length / 2) : cards.length;
    const mine = V.phase === 'play' && V.actor === V.you && V.turn === seat, pick = V.you >= 0 && (seat === V.you || V.you === V.declarer);
    const one = c => { const ok = mine && V.legal.includes(c); if (!pick) return `<div class="hold" role="img" aria-label="${cname(c)}">${card(c)}</div>`; return `<button class="hold ${mine ? ok ? 'yes' : 'no' : ''} ${c === sent ? 'sent' : c === sel ? 'up' : ''}" data-do="card" data-n="${c}" aria-label="${cname(c)}" ${mine && !ok ? 'aria-disabled="true"' : ''}>${card(c)}</button>`; };
    return [cards.slice(0, half), cards.slice(half)].filter(l => l.length).map(l => `<div class="line">${l.map(one).join('')}</div>`).join('');
  }

  const hands = () => { openHand(); hand(); };

  function why(c) { // oynanamayan karta dokunana neden
    if (!V.trick.length) return 'Koz çakılmadan koz çıkılmaz';
    const led = E.suit(V.trick[0].c), has = (V.turn === V.open ? V.openHand : V.hand).some(x => E.suit(x) === led);
    if (has && E.suit(c) !== led) return `${SUIT[led]} var, ${SUIT[led].toLocaleLowerCase('tr')} oynamalısın`;
    if (!has && E.suit(c) !== V.trump) return 'Bu renk yok, koz oynamalısın';
    return 'Büyütmen gerekiyor';
  }

  /* ---- alttan açılan sayfalar ---- */
  function drawSheet() {
    let h = '';
    const close = '<button data-do="close">Kapat</button>';
    if (sheet === 'menu') h = `<h2>Menü</h2>${solo ? '' : `<p>Oda kodu: <b>${room.code}</b></p><button data-do="share">Linki gönder</button>`}
      <button data-do="score">Skor tablosu</button><button data-do="rules">Kurallar</button>
      <button data-do="tap2" aria-pressed="${pref.tap2}">Kart oynama: ${pref.tap2 ? 'iki dokunuş' : 'tek dokunuş'}</button><button data-do="mute" aria-pressed="${pref.mute}">Ses ve titreşim: ${pref.mute ? 'kapalı' : 'açık'}</button>
      ${!solo && V && V.admin ? '<button data-do="ask-end">Oyunu bitir, masaya dön</button>' : ''}<button data-do="ask-leave">Masadan kalk</button>${close}`;
    else if (sheet === 'ask-leave') h = `<h2>Masadan kalkıyor musun?</h2><p>${solo ? 'Antrenman biter.' : V && V.phase !== 'lobby' ? 'Yerine bot oturur. Linkten geri gelip yerine yeniden oturabilirsin.' : 'Koltuğun boşalır.'}</p><button class="go" data-do="leave">Masadan kalk</button><button data-do="close">Kal</button>`;
    else if (sheet === 'ask-end') h = '<h2>Oyun bitsin mi?</h2><p>Skor silinir, herkes oda ekranına döner.</p><button class="go" data-do="lobby">Oyunu bitir</button><button data-do="close">Devam et</button>';
    else if (sheet === 'say') h = `<h2>Laf at</h2><div class="says">${PHRASES.map((p, i) => `<button data-do="phrase" data-n="${i}">${p}</button>`).join('')}</div><form class="row" id="sayf"><input id="sayt" maxlength="80" placeholder="Kendin yaz" aria-label="Mesaj"><button class="fit us">Gönder</button></form>${close}`;
    else if (sheet === 'rules') h = rules() + close;
    else if (sheet === 'score') h = `<h2>Skor</h2>${scoreTable()}${close}`;
    else if (sheet === 'hand' && V.result) h = result() + `<button class="go" data-do="next" ${V.you < 0 || V.ready.includes(V.you) ? 'disabled' : ''}>${V.ready.includes(V.you) ? 'Diğerleri bekleniyor…' : 'Sonraki el'}</button><button class="quiet" data-do="score">Skor tablosu</button>`;
    else if (sheet === 'end' && V.result) h = `<h2>${V.you >= 0 ? V.winner === V.you % 2 ? 'Kazandık, çaylar onlardan!' : 'Kaybettik, çaylar bizden' : esc(label(V.winner)) + ' kazandı'}</h2>${result()}${scoreTable()}${solo ? '<button class="go" data-do="again">Yeniden oyna</button>' : V.you >= 0 || V.admin ? '<button class="go" data-do="lobby">Masaya dön, yeni oyun</button>' : ''}<button data-do="ask-leave">Masadan kalk</button>`;
    h = h ? `<div class="veil"><div class="sheet" role="dialog" aria-modal="true">${h}</div></div>` : '';
    if (html.sheet === h) return;
    const top = $('sheet').querySelector('.sheet')?.scrollTop || 0;
    if (sheet === 'say' && $('sayt') && h.includes('id="sayt"')) return; // yazarken bozma
    html.sheet = h; $('sheet').innerHTML = h; const n = $('sheet').querySelector('.sheet'); if (n) n.scrollTop = top;
  }
  function result() {
    const r = V.result, D = V.declarer, [u, o] = order(), dt = D % 2;
    const line = t => t === dt ? `${V.high.n} dedi, ${r.tricks[t]} aldı${r.made ? '' : ', battı'}` : `${r.tricks[t]} el aldı${r.defOk ? '' : ', battı'}`;
    const head = V.phase === 'gameEnd' ? '' : `<h2>${r.made ? 'İhale tuttu' : 'İhale battı'}</h2>`;
    return `${head}<div class="res">${[[u, 'us'], [o, 'them']].map(([t, c]) => `<div class="${c}">${esc(label(t))}<b>${sgn(r.delta[t])}</b>${line(t)}<br>Toplam ${sgn(V.score[t])}</div>`).join('')}</div>`;
  }
  function scoreTable() {
    const [u, o] = order();
    if (!V.history || !V.history.length) return `<p>Henüz biten el yok. ${V.cfg.target} puana ulaşan takım kazanır.</p>`;
    return `<table><thead><tr><th>İhale</th><th>${esc(label(u))}</th><th>${esc(label(o))}</th></tr></thead><tbody>${V.history.map(h => `<tr><td>${esc(V.players[h.s] ? V.players[h.s].name : '')} ${h.n} ${ico(h.trump)}</td><td>${sgn(h.delta[u])}</td><td>${sgn(h.delta[o])}</td></tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td><td>${sgn(V.score[u])}</td><td>${sgn(V.score[o])}</td></tr></tfoot></table><p class="note">${V.cfg.target} puana ulaşan takım kazanır.</p>`;
  }
  function rules() {
    const c = V ? V.cfg : E.DEFAULT_CFG;
    return `<h2>Kurallar</h2><ul>
      <li>Karşılıklı oturanlar ortaktır, elleri birlikte sayılır. Sıra sağa doğru döner.</li>
      <li>İhale en az ${c.min}. Her söz öncekinden büyük olmalı; pas diyen o el bir daha konuşamaz. İhaleyi alan kozcudur: kozu seçer ve ilk kartı çıkar.</li>
      <li>İlk sözü dağıtanın yanındaki söyler. Pas der ve kimse ele girmezse ihale ${c.min - 1} ile ona kalır; biri girerse yeniden konuşabilir.</li>
      ${c.open ? `<li>${c.open === 2 ? 'İhale bitince, koz seçilmeden' : 'Koz seçilince'} kozcunun ortağı elini yere açar. O elin kartlarını da sırası gelince kozcu oynar.</li>` : ''}
      <li>Çıkılan renge uymak ve elindeyse büyütmek zorunludur; ortağının kartı da geçilir. El kozla çakıldıysa renkte büyütmek gerekmez.</li>
      <li>O renk yoksa koz çakılır; önceki kozu geçebiliyorsan geçersin. Koz da yoksa istediğini atarsın.</li>
      <li>${c.lock ? 'Bir el kozla çakılmadan koz çıkılmaz (elinde yalnız koz varsa çıkabilirsin).' : 'Koz istenen zaman çıkılabilir.'}</li>
      <li>İhaleyi tutan takım aldığı el kadar puan yazar, tutamazsa ihale kadar eksi yazar.</li>
      <li>${c.def ? `Rakip takım aldığı el kadar yazar; ${c.def} elden az alırsa batar ve ihale kadar eksi yazar.` : 'Rakip takım aldığı el kadar yazar, batmaz.'}</li>
      <li>${c.target} puana ulaşan takım kazanır; iki takım da geçtiyse yüksek olan kazanır, eşitlikte bir el daha oynanır.</li>
      <li>Bağlantısı 30 saniye kopan oyuncunun yerine bot oynar; dönünce kaldığı yerden devam eder.</li></ul>`;
  }

  /* ---- dokunuşlar ---- */
  const act = a => { const e = room && V && room.act(a); if (e && e !== 'stale') toast(e); };
  async function share() {
    const url = location.origin + location.pathname + '#' + room.code, text = 'Eşli batak masası kurdum, linke dokun ve otur:';
    if (navigator.share) { try { await navigator.share({ title: 'Eşli batak', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link kopyalandı'); } catch { toast(url); }
  }
  function tapCard(c) {
    if (V.phase !== 'play' || sent >= 0) return;
    if (V.open >= 0 && V.open === V.you) return toast('Elin açık, kartlarını ortağın oynuyor');
    if (V.actor !== V.you) return;
    if (!(V.turn === V.you ? V.hand : V.openHand).includes(c)) return toast(V.turn === V.you ? 'Sıra sende, kendi elinden oyna' : 'Sıra ortağının elinde, yukarıdaki kartlardan oyna');
    if (!V.legal.includes(c)) return toast(why(c));
    if (pref.tap2 && sel !== c) { sel = c; return hands(); }
    sel = -1; sent = c; hands();
    const e = room.act({ t: 'play', c, tk: V.tk });
    if (e) { sent = -1; hands(); if (e !== 'stale') toast(e); }
  }
  const setSheet = s => { sheet = s; drawSheet(); };
  const say = t => { t = cleanSay(t); setSheet(null); if (!t || !room) return; room.say(t); if (V.you >= 0) { if (solo) return; onsay(V.players[V.you].cid, t); } };
  const cleanSay = t => String(t).trim().slice(0, 80);
  const DO = {
    create: () => { if (takeName()) enter(newCode(), true); },
    solo: () => { if (takeName()) startSolo(); },
    fresh: () => { history.replaceState(null, '', location.pathname + location.search); screen = ''; home(); },
    again: () => { room.stop(); sheet = null; startSolo(); },
    leave: quit, share, resume: () => { room.forceResume(); banner(); },
    sit: n => act({ t: 'sit', seat: n }), bot: n => act({ t: 'bot', seat: n, on: true }), unbot: n => act({ t: 'bot', seat: n, on: false }),
    cfg: (n, d) => act({ t: 'cfg', k: d.k, v: n }), start: () => act({ t: 'start' }), lobby: () => { setSheet(null); act({ t: 'lobby' }); },
    bid: n => act({ t: 'bid', n }), trump: n => act({ t: 'trump', s: n }), next: () => act({ t: 'next' }), card: tapCard,
    phrase: n => say(PHRASES[n]),
    tap2: () => { pref.tap2 = !pref.tap2; sel = -1; savePref(); render(); }, mute: () => { pref.mute = !pref.mute; savePref(); render(); },
    close: () => { setSheet(V && V.phase === 'handEnd' ? 'hand' : V && V.phase === 'gameEnd' ? 'end' : null); },
    menu: () => setSheet('menu'), rules: () => setSheet('rules'), score: () => setSheet('score'), say: () => solo ? toast('Botlar laftan anlamaz') : setSheet('say'),
    'ask-leave': () => setSheet('ask-leave'), 'ask-end': () => setSheet('ask-end')
  };
  document.addEventListener('click', e => {
    if (e.target.classList.contains('veil')) return DO.close();
    const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
    DO[b.dataset.do](Number(b.dataset.n), b.dataset);
  });
  document.addEventListener('submit', e => { if (e.target.id === 'sayf') { e.preventDefault(); say($('sayt').value); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) DO.close(); });
  addEventListener('resize', () => { if (V && screen === 'table') hands(); });
  addEventListener('hashchange', () => { const c = cleanCode(location.hash.slice(1)); if (validCode(c) && (!room || room.code !== c)) location.reload(); });

  /* ---- açılış ---- */
  const hash = cleanCode(location.hash.slice(1)), last = store.get('last' + profile);
  if (validCode(hash)) { if (pref.name && last && last.code === hash && Date.now() - last.at < 432e5) enter(hash, false); else home(hash); }
  else home();
}
