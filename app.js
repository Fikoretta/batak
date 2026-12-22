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
  const col = s => s % 2 ? 'r' : 'k';
  const ico = (s, c = '') => `<svg class="${col(s)} ${c}" aria-hidden="true"><use href="#s${s}"/></svg>`;
  const cname = c => `${SUIT[E.suit(c)]} ${RANK[E.rank(c)]}`;
  // Kart yüzü: köşede iri işaret, ortada gerçek destedeki dizilişle semboller; vale, kız, papaz resimleri kartlar.webp'ten.
  const X = [39, 61, 83], Y4 = [25, 55, 85, 115], PIPS = { 2: [[1, 25], [1, 115]], 3: [[1, 25], [1, 70], [1, 115]], 4: [[0, 25], [2, 25], [0, 115], [2, 115]] };
  PIPS[5] = [...PIPS[4], [1, 70]]; PIPS[6] = [...PIPS[4], [0, 70], [2, 70]]; PIPS[7] = [...PIPS[6], [1, 47]]; PIPS[8] = [...PIPS[7], [1, 93]];
  PIPS[9] = [...Y4.flatMap(y => [[0, y], [2, y]]), [1, 70]]; PIPS[10] = [...PIPS[9].slice(0, 8), [1, 40], [1, 100]];
  const FACE = Array.from({ length: 52 }, (_, c) => {
    const s = E.suit(c), r = E.rank(c), n = r + 2, use = (x, y, w, up = true) => `<use href="#s${s}" x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}"${up ? '' : ` transform="rotate(180 ${x} ${y})"`}/>`;
    let mid;
    if (r === 12) mid = s ? use(61, 70, 46) : `${use(61, 68, 66)}<g fill="none" stroke="#fffdf6" stroke-width="1.600"><circle cx="61" cy="70" r="9"/><path d="M61 57l3.500 9.500L74 70l-9.500 3.500L61 83l-3.500-9.500L48 70l9.500-3.500z" fill="#fffdf6" stroke="none"/></g>`;
    else if (r > 8) mid = `<svg x="27" y="13" width="70" height="114" viewBox="${s * 200} ${(r - 9) * 316} 200 316" preserveAspectRatio="none"><image href="kartlar.webp" width="800" height="948"/></svg><rect x="27" y="13" width="70" height="114" rx="1.500" fill="none" stroke="#26408f" stroke-width=".8"/>`;
    else mid = PIPS[n].map(([x, y]) => use(X[x], y, 22, y <= 70)).join('');
    return `<svg viewBox="0 0 100 140" aria-hidden="true"><text x="14.500" y="29" text-anchor="middle"${r === 8 ? ' textLength="26" lengthAdjust="spacingAndGlyphs"' : ''}>${RANK[r]}</text>${use(14.5, 45, 24)}${mid}</svg>`;
  });
  const deck = new Image(); deck.src = 'kartlar.webp'; // resimler önceden hazır olsun
  const card = (c, cls = '') => `<div class="card ${col(E.suit(c))} ${cls}">${FACE[c]}</div>`;
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a3.500 3.500 0 0 0-3.500 3.500v6a3.500 3.500 0 0 0 7 0v-6A3.500 3.500 0 0 0 12 2zM5 11a1 1 0 0 1 2 0 5 5 0 0 0 10 0 1 1 0 0 1 2 0 7 7 0 0 1-6 6.900V20h3a1 1 0 0 1 0 2H8a1 1 0 0 1 0-2h3v-2.100A7 7 0 0 1 5 11z"/><path class="cut" d="M4 3l17 17" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/></svg>';

  let room = null, voice = null, V = null, screen = '', solo = false, status = '', sheet = null, sel = -1, sent = -1, dead = { tk: -1 }, says = {}, html = {}, prev = null, wake = null, want = {};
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
  function snap() { // kartın masaya vuruşu
    if (pref.mute || !ac || ac.state !== 'running') return;
    const n = ac.sampleRate * .07 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 5;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = .7; g.gain.value = .5; s.connect(f).connect(g).connect(ac.destination); s.start();
  }
  for (const e of ['pointerup', 'touchend', 'click']) addEventListener(e, () => { try { ac = ac || new (self.AudioContext || self.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch { /* ses yok */ } }, { passive: true });
  const buzz = n => { if (!pref.mute && navigator.vibrate) try { navigator.vibrate(n); } catch { /* yok */ } };

  async function keepAwake() {
    if (wake || document.hidden || !navigator.wakeLock) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room) keepAwake(); });

  let toastT;
  function toast(t) { $('toast').innerHTML = `<div>${esc(t)}</div>`; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').innerHTML = ''; }, 2600); }

  /* ---- giriş ---- */
  const ART = `<svg class="tea" viewBox="0 0 130 180" aria-hidden="true"><defs><linearGradient id="g2" x1="0" x2="1"><stop offset="0" stop-color="#7d1408"/><stop offset=".45" stop-color="#dd4f1f"/><stop offset="1" stop-color="#7d1408"/></linearGradient><linearGradient id="g3" x1="0" x2="1"><stop offset="0" stop-color="#cfc4b0"/><stop offset=".4" stop-color="#fffdf6"/><stop offset="1" stop-color="#b9ac94"/></linearGradient></defs>
    <ellipse cx="68" cy="164" rx="60" ry="13" fill="#0006"/><ellipse cx="65" cy="157" rx="56" ry="14" fill="url(#g3)"/><ellipse cx="65" cy="154" rx="41" ry="9" fill="#a99b82"/>
    <path d="M38 56c0 26 11 34 11 50 0 18-10 22-8 38 2 11 46 11 48 0 2-16-8-20-8-38 0-16 11-24 11-50z" fill="#ffffff3d"/>
    <path d="M40 68c1 20 12 28 12 40 0 18-10 22-8 34 2 9 40 9 42 0 2-12-8-16-8-34 0-12 11-20 12-40z" fill="url(#g2)"/>
    <ellipse cx="65" cy="68" rx="25" ry="5" fill="#ee7a3c"/><ellipse cx="65" cy="56" rx="27" ry="5.500" fill="none" stroke="#fffc" stroke-width="2"/><path d="M47 72c1 14 8 22 9 34" stroke="#fffb" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M83 74c-1 10-5 17-7 24" stroke="#fff5" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M57 42c-7-12 7-18 0-32M73 44c-7-12 7-18 0-32" stroke="#fff4" stroke-width="4" fill="none" stroke-linecap="round"/></svg>
    <div class="fan4">${[12, 24, 36, 48].map((c, i) => `<i style="--a:${i * 15 - 24}deg">${card(c)}</i>`).join('')}</div>`;

  function home(code) {
    show('home', `<div class="home"><div class="art">${ART}</div><form class="form" id="f" autocomplete="off">
      <h1>Eşli batak</h1>
      <label>Adın<input id="name" maxlength="14" placeholder="Masada görünecek ad" value="${esc(pref.name)}" autocomplete="off"></label>
      ${code ? `<button class="go" id="join">${code} masasına otur</button><button type="button" class="quiet" data-do="fresh">Başka bir masa kur</button>`
        : `<button type="button" class="go" data-do="create">Masa kur, linki gönder</button>
      <div class="row code"><input id="code" maxlength="8" placeholder="Oda kodu" aria-label="Oda kodu" autocapitalize="characters"><button class="fit us" id="join">Katıl</button></div>
      ${Solo.saved(profile) ? '<button type="button" data-do="solo-on">Yarım kalan antrenmana dön</button>' : ''}<button type="button" class="quiet" data-do="solo">Botlarla ${Solo.saved(profile) ? 'yeni ' : ''}antrenman yap</button>`}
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
    solo = false; V = null; status = ''; want = {};
    store.set('last' + profile, { code, at: Date.now() });
    if (location.hash.slice(1) !== code) history.replaceState(null, '', location.pathname + location.search + '#' + code);
    show('wait', `<div class="lobby"><h1>${code}</h1><p id="waitmsg">Masaya bağlanılıyor…</p><button data-do="leave">Vazgeç</button></div>`);
    room = new Room({ code, name: pref.name, create, profile, cfg: pref.cfg, onview, onstatus, onsay, onerr: t => { want = {}; toast(t); } });
    room.start().catch(() => { toast('Bağlantı kurulamadı. Sayfayı yenile.'); });
    voice = new Voice({ room, onchange: t => { if (t) toast(t); render(); }, onlevel: levels });
    self.batak = room; self.batakSes = voice; keepAwake();
  }
  function startSolo(resume) { solo = true; V = null; room = new Solo({ name: pref.name, cfg: pref.cfg, onview, profile, resume }); self.batak = room; room.start(); keepAwake(); }
  function quit() {
    if (voice) { voice.onchange = voice.onlevel = () => {}; voice.destroy(); voice = null; }
    if (room) { room.onview = room.onstatus = room.onsay = room.onerr = () => {}; room.leave(); } room = null; V = null; prev = null; sheet = null; says = {}; status = ''; store.del('last' + profile);
    if (wake) { wake.release().catch(() => {}); wake = null; }
    history.replaceState(null, '', location.pathname + location.search); put('sheet', ''); $('sheet').innerHTML = ''; banner(); home();
  }

  /* ---- gelen durum ---- */
  const ENDS = { handEnd: 'hand', partEnd: 'part', gameEnd: 'end' };
  function onview(v) {
    prev = V; V = v;
    if (v.phase !== 'lobby' || Object.keys(want).every(k => v.cfg[k] === want[k])) want = {};
    if (!prev || prev.tk !== v.tk) { sent = sel = -1; dead = { tk: v.tk, ms: v.left || 0, at: Date.now() }; feel(prev, v); }
    if (Object.values(ENDS).includes(sheet) && sheet !== ENDS[v.phase]) sheet = null;
    if ((!prev || prev.phase !== v.phase) && ENDS[v.phase]) sheet = ENDS[v.phase];
    render();
  }
  function feel(p, v) {
    if (v.phase === 'lobby') return;
    if (p && p.trick && v.trick.length > p.trick.length) snap();
    if (v.actor === v.you && ['bid', 'trump', 'play'].includes(v.phase) && !(p && p.tk === v.tk)) { beep(660, .12, .1, .05); beep(880, .16, .1, .17); buzz(60); }
    if (p && p.phase !== v.phase && ENDS[v.phase]) [523, 659, 784].forEach((f, i) => beep(f, .2, .12, i * .13));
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
  // Takımın adı: eşlerin baş harfleri (Ayhan ile Su: A-S). İki takım aynı çıkarsa ikişer harf.
  const short = (t, n) => [t, t + 2].map(s => { const x = V.players[s]; return x ? [...(x.bot ? x.name.replace(/^Bot /, '') : x.name)].slice(0, n).map((c, i) => i ? c : c.toLocaleUpperCase('tr')).join('') : '?'; }).join('-');
  const label = t => short(t, short(0, 1) === short(1, 1) ? 2 : 1);
  const order = () => { const m = V.you >= 0 ? V.you % 2 : 0; return [m, 1 - m]; };
  const sgn = n => n > 0 ? '+' + n : String(n).replace('-', '−');

  function render() {
    if (!V) return;
    if (V.phase === 'lobby') lobby(); else table();
    drawSheet(); banner();
  }

  function lobby() {
    show('lobby', `<div class="lobby"><div class="top"><div><small>Oda kodu</small><br><b>${room.code}</b></div><button data-do="ask-leave">Çık</button></div>
      <div class="row"><button class="go" data-do="share">Linki arkadaşlarına gönder</button></div><div id="lvoice"></div>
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
    put('lnote', `Yer değiştirmek için bir koltuğa dokun.${V.watchers.length ? ' İzleyenler: ' + esc(V.watchers.map(w => w.name).join(', ')) + '.' : ''}`);
    put('lstart', A ? `<button class="us" style="width:100%" data-do="start" ${V.you < 0 ? 'disabled' : ''}>${empty ? `Oyunu başlat (${empty} koltuğa bot oturur)` : 'Oyunu başlat'}</button>`
      : `<p>${people < 4 ? 'Arkadaşlar bekleniyor.' : 'Masa tamam.'} Oyunu masayı kuran başlatacak.</p>`);
    const inV = [...V.players.filter(x => x && x.cid && voice && voice.has(x.cid)).map(x => esc(x.name)), ...ears().map(e => e.name)];
    put('lvoice', voice ? `<button class="mic ${micCls()}" data-do="mic">${MIC}<span>${!voice.on ? 'Sesli sohbete katıl' : voice.listenOnly ? 'Yalnız dinliyorsun' : voice.mute ? 'Mikrofonun kapalı, aç' : 'Mikrofonun açık, kapat'}</span></button>${voice.on && !voice.listenOnly ? '<button class="quiet" data-do="mic-off">Sesli sohbetten çık</button>' : ''}${inV.length ? `<p class="note">Seste: ${inV.join(', ')}</p>` : ''}` : '');
    const o = (k, t, names, long) => `<div class="opt ${long ? 'long' : ''}"><span>${t}</span><div class="seg" role="group" aria-label="${t}">${E.CFG_CHOICES[k].map((v, i) => `<button data-do="cfg" data-k="${k}" data-n="${v}" aria-pressed="${V.cfg[k] === v}" ${A ? '' : 'disabled'}>${names ? names[i] : v}</button>`).join('')}</div></div>`;
    put('opts', o('min', 'En düşük ihale') + o('target', 'Parti kaçta biter', null, 1) + o('bo', 'Maç', ['Best of 3', 'Tek parti'])
      + (V.cfg.bo === 3 ? o('extra', '1-1 olursa son parti', E.CFG_CHOICES.extra.map(x => V.cfg.target + x)) : '') + o('lock', 'Koz ne zaman çekilir', ['Her an', 'Çakılınca']) + o('def', 'Rakip en az kaç el almalı', ['2', '1', 'Yok']) + o('time', 'Hamle süresi', ['Yok', '30 sn', '60 sn'])
      + o('open', 'Kozcunun ortağı elini açar', ['Koz seçilince', 'Kozdan önce', 'Açmaz'], 1));
  }

  function table() {
    show('table', `<div class="table"><div class="bar"><button class="score" id="score" data-do="score" aria-label="Skor tablosu"></button><div class="deal" id="deal"></div>
      <button class="icon mic" id="mic" data-do="mic" aria-label="Sesli sohbet"></button><button class="icon" data-do="say" aria-label="Laf at"><svg viewBox="0 0 24 24" width="24" height="24" style="vertical-align:-6px"><path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/></svg></button><button class="icon" data-do="menu" aria-label="Menü">≡</button></div><div id="ears"></div><div id="open"></div>
      <div class="felt" id="felt"><div id="fans"></div><div id="side"></div>${[0, 1, 2, 3].map(p => `<div id="p${p}" class="plate p${p}"></div><div id="t${p}" class="slot"></div>`).join('')}<div id="mid"></div></div><div class="hand" id="hand"></div></div>`);
    const [u, o] = order();
    put('score', [[u, 'us'], [o, 'them']].map(([t, c]) => `<span class="${c}">${esc(label(t))}<b>${sgn(V.score[t])}</b>${V.cfg.bo === 3 ? `<i class="won">${'<u></u>'.repeat(V.parts[t])}${'<s></s>'.repeat(2 - V.parts[t])}</i>` : ''}</span>`).join(''));
    const T = V.trump, D = V.declarer;
    put('deal', D < 0 ? `İhale${V.high ? `<br><b>${V.high.n}</b>` : ''}` : `${esc(V.players[D].name)}<br><b>${V.high.n} ${T >= 0 ? ico(T) + `<span class="note">${SUIT[T]}</span>` : ''}</b>`);

    const mic = $('mic'); mic.hidden = !voice; mic.className = 'icon mic ' + micCls(); put('mic', MIC + (voice && !voice.on && Object.keys(voice.peers).length ? '<em></em>' : ''));
    put('ears', ears().map(e => `<span class="${voice.talking(e.cid) ? 'talk' : ''}">${MIC} ${e.name} de seste</span>`).join(''));
    const op = V.open >= 0 && V.openHand.length ? pos(V.open) : 0;
    $('felt').className = `felt ${op % 2 ? 'o' + op : ''} ${V.phase === 'trickEnd' ? 'w' + pos(V.turn) : ''}`;
    put('fans', [1, 2, 3].map(p => { const s = (p + Math.max(0, V.you)) % 4, n = s === V.open ? 0 : V.players[s].n; return `<div class="fan f${p}">${Array.from({ length: n }, (_, i) => `<i style="--i:${(i - (n - 1) / 2).toFixed(1)}"></i>`).join('')}</div>`; }).join(''));

    const show4 = V.trick, wOf = V.phase === 'trickEnd' ? V.turn : -1;
    for (let s = 0; s < 4; s++) {
      const p = pos(s), x = V.players[s], active = V.turn === s && ['bid', 'trump', 'play'].includes(V.phase), el = $('p' + p);
      el.className = `plate p${p} ${tm(s)} ${active ? 'turn' : ''} ${x.on ? '' : 'off'} ${talks(x) ? 'talk' : ''}`;
      let tag = '';
      if (V.phase === 'bid' && V.bids[s] !== null) tag = V.bids[s] === 0 ? '<div class="tag pas">Pas</div>' : `<div class="tag">${V.bids[s]}</div>`;
      const info = !x.on ? 'bağlantı yok' : V.phase === 'bid' ? (s === V.dealer ? 'dağıttı' : '&nbsp;') : `${V.won[s] + V.won[(s + 2) % 4]} el${s === V.open ? ', açık' : ''}`;
      const sit = V.you < 0 && (x.bot || !x.on) ? `<button data-do="sit" data-n="${s}">Otur</button>` : '';
      put('p' + p, `<div class="name"><b>${voice && x.cid && voice.has(x.cid) ? `<span class="vo ${voice.muted(x.cid) ? 'muted' : ''}">${MIC}</span>` : ''}${esc(x.name)}</b>${info}${active && dead.ms ? `<i data-tk="${dead.tk}" style="animation-duration:${dead.ms}ms!important"></i>` : ''}</div>${tag}${sit}${says[s] ? `<div class="say">${esc(says[s].t)}</div>` : ''}`);
      const bar = el.querySelector('.name i'); if (bar && !bar.style.animationDelay) bar.style.animationDelay = (dead.at - Date.now()) + 'ms';
      const c = show4.find(t => t.s === s);
      put('t' + p, c ? card(c.c, wOf === s ? 'win ' + tm(s) : '') : '');
    }
    openHand(); middle(); hand();
  }

  const talks = x => !!voice && !!x && !!x.cid && voice.talking(x.cid);
  const micCls = () => !voice || !voice.on ? 'out' : voice.mute || voice.listenOnly ? 'muted' : 'live';
  // Koltukta oturmadığı hâlde seste olanlar: kim dinliyor, herkes bilsin.
  const ears = () => !voice ? [] : Object.keys(voice.peers).filter(c => !V.players.some(x => x && x.cid === c)).map(c => ({ cid: c, name: esc((V.watchers.find(w => w.cid === c) || { name: 'Tanınmayan biri' }).name) }));
  function levels() { // konuşanın adı parlar
    if (V && screen === 'table' && ears().length) render();
    if (V && screen === 'table') for (let s = 0; s < 4; s++) { const el = $('p' + pos(s)); if (el) el.classList.toggle('talk', talks(V.players[s])); }
  }
  const low = () => V.you < 0 && V.open === 0 && V.openHand.length > 0; // izleyicide alttaki koltuğun açık eli altta durur

  // Kozcunun ortağının yere açtığı el: herkes görür, kartlarını kozcu oynar. Kart, açanın önünde durur: karşıdaysa üstte, yandaysa o yanda.
  function openHand() {
    const s = V.open, side = s >= 0 && pos(s) % 2 === 1, on = s >= 0 && !side && s !== V.you && V.openHand.length > 0 && !low(), el = $('open');
    if (side) {
      const all = sorted(V.openHand), k = innerWidth > innerHeight && innerHeight <= 520 ? all.length > 10 ? 3 : all.length > 5 ? 2 : 1 : 1, h = Math.ceil(all.length / k);
      put('side', [0, 1, 2].map(i => all.slice(i * h, i * h + h)).filter(l => l.length).map(l => `<div class="col">${l.map(c => `<div class="sc" role="img" aria-label="${cname(c)}">${card(c)}</div>`).join('')}</div>`).join(''));
    } else put('side', '');
    let cap = '';
    if (s >= 0 && !side) {
      const mine = V.actor === V.you && V.turn === s, k = esc(V.players[V.declarer].name), n = esc(V.players[s].name);
      cap = s === V.you ? `Elin açık, kartlarını ${k} oynuyor` : V.you === V.declarer ? mine ? 'Ortağının eli: sıra burada, kart seç' : 'Ortağının eli' : `${n} elini açtı, ${k} oynuyor`;
    }
    $('app').firstElementChild.classList.toggle('op', on);
    el.className = s >= 0 && !side ? `${tm(s)} ${V.turn === s && V.phase === 'play' ? 'turn' : ''}` : '';
    put('open', s >= 0 && !side ? `<p>${cap}</p>${on ? `<div class="lines">${lines(V.openHand, s)}</div>` : ''}` : '');
  }

  function middle() {
    const mine = V.turn === V.you && V.you >= 0; let h = '';
    if (V.phase === 'bid' && mine) {
      const f = V.high ? V.high.n + 1 : V.cfg.min, said = [1, 2, 3].map(i => (V.you + i) % 4).filter(s => V.bids[s] !== null).map(s => `${s % 2 === V.you % 2 ? 'Ortağın' : esc(V.players[s].name)}: ${V.bids[s] || 'Pas'}`).join(' · ')
        || (V.you === E.next(V.dealer) ? `İlk söz sende. Kimse girmezse ${V.cfg.min - 1} ile sana kalır.` : '');
      const n = []; for (let i = f; i <= 13; i++) n.push(`<button data-do="bid" data-n="${i}">${i}</button>`);
      h = `<div class="ask bids"><h2>Kaç el alırız?</h2>${said ? `<p class="note">${said}</p>` : ''}<div class="nums" style="--n:${n.length === 6 ? 3 : Math.min(5, n.length)}">${n.join('')}</div><button data-do="bid" data-n="0">Pas</button></div>`;
    } else if (V.phase === 'trump' && mine) {
      h = `<div class="ask"><h2>Koz ne olsun?</h2><p class="note">${V.forced ? `Herkes pas dedi, ${V.high.n} ile sana kaldı` : `İhale ${V.high.n} ile sende`}</p><div class="suits">${[0, 1, 2, 3].map(s => `<button data-do="trump" data-n="${s}" aria-label="${SUIT[s]}">${ico(s)}</button>`).join('')}</div></div>`;
    } else if (V.phase === 'bid') h = `<div class="tell">${esc(V.players[V.turn].name)} düşünüyor</div>`;
    else if (V.phase === 'trump') h = `<div class="tell">${esc(V.players[V.turn].name)} koz seçiyor</div>`;
    else if (V.phase === 'play' && !V.trick.length) h = `<div class="tell">${V.actor === V.you ? mine ? 'Sıra sende, kart çık' : 'Ortağının elinden kart çık' : esc(V.players[V.actor].name) + (V.turn === V.open ? V.open === V.you ? ' senin elinden çıkıyor' : ' ortağının elinden çıkıyor' : ' çıkıyor')}</div>`;
    put('mid', h);
  }

  function hand() {
    if (low()) return put('hand', lines(V.openHand, 0));
    if (V.you < 0) return put('hand', '<p class="note" style="padding:14px;text-align:center">Masayı izliyorsun. Bot oturan ya da bağlantısı kopan bir koltuğa oturabilirsin.</p>');
    put('hand', lines(V.hand, V.you));
  }
  // Diziliş hep aynı: maça, kupa, sinek, karo; büyükten küçüğe. Koz seçilince de değişmez.
  const sorted = list => list.slice().sort((a, b) => E.suit(a) - E.suit(b) || b - a);
  function lines(list, seat) { // bir elin kart sıraları; seat: elin sahibi
    const cards = sorted(list);
    const wide = innerWidth > 640 || innerWidth > innerHeight, half = !wide && cards.length > 7 ? Math.ceil(cards.length / 2) : cards.length;
    const mine = V.phase === 'play' && V.actor === V.you && V.turn === seat, pick = V.you >= 0 && (seat === V.you || V.you === V.declarer);
    const fan = (i, n) => { const a = (i - (n - 1) / 2) * Math.min(2, 13 / n); return `style="--a:${a.toFixed(2)}deg;--y:${(a * a * .0035).toFixed(3)}"`; }; // yelpaze: kenardakiler eğik ve biraz aşağıda
    const one = (c, i, l) => { const ok = mine && V.legal.includes(c); if (!pick) return `<div class="hold" ${fan(i, l.length)} role="img" aria-label="${cname(c)}">${card(c)}</div>`; return `<button class="hold ${mine ? ok ? 'yes' : 'no' : ''} ${c === sent ? 'sent' : c === sel ? 'up' : ''}" ${fan(i, l.length)} data-do="card" data-n="${c}" aria-label="${cname(c)}" ${mine && !ok ? 'aria-disabled="true"' : ''}>${card(c)}</button>`; };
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
      ${voice && voice.on ? '<button data-do="mic-off">Sesli sohbetten çık</button>' : ''}${!solo && V && V.admin ? '<button data-do="ask-end">Oyunu bitir, masaya dön</button>' : ''}<button data-do="ask-leave">Masadan kalk</button>${close}`;
    else if (sheet === 'ask-leave') h = `<h2>Masadan kalkıyor musun?</h2><p>${solo ? 'Antrenman biter.' : V && V.phase !== 'lobby' ? 'Yerine bot oturur. Linkten geri gelip yerine yeniden oturabilirsin.' : 'Koltuğun boşalır.'}</p><button class="go" data-do="leave">Masadan kalk</button><button data-do="close">Kal</button>`;
    else if (sheet === 'ask-end') h = '<h2>Oyun bitsin mi?</h2><p>Skor silinir, herkes oda ekranına döner.</p><button class="go" data-do="lobby">Oyunu bitir</button><button data-do="close">Devam et</button>';
    else if (sheet === 'say') h = `<h2>Laf at</h2><div class="says">${PHRASES.map((p, i) => `<button data-do="phrase" data-n="${i}">${p}</button>`).join('')}</div><form class="row" id="sayf"><input id="sayt" maxlength="80" placeholder="Kendin yaz" aria-label="Mesaj"><button class="fit us">Gönder</button></form>${close}`;
    else if (sheet === 'rules') h = rules() + close;
    else if (sheet === 'score') h = `<h2>Skor</h2>${scoreTable()}${close}`;
    else if (sheet === 'hand' && V.result) h = result() + `<button class="go" data-do="next" ${V.you < 0 || V.ready.includes(V.you) ? 'disabled' : ''}>${V.ready.includes(V.you) ? 'Diğerleri bekleniyor…' : 'Sonraki el'}</button><button class="quiet" data-do="score">Skor tablosu</button>`;
    else if (sheet === 'part' && V.result) h = `<h2>${'Partiyi ' + esc(label(V.winner)) + ' aldı'}</h2>${partLine()}<p>${V.parts[0] === V.parts[1] ? `Durum 1-1. Son partiyi ${V.goal} puana ulaşan alır, maç da biter.` : `Sıradaki parti ${V.goal} puana. Skor sıfırdan başlar.`}</p>${result()}<button class="go" data-do="next" ${V.you < 0 || V.ready.includes(V.you) ? 'disabled' : ''}>${V.ready.includes(V.you) ? 'Diğerleri bekleniyor…' : 'Sonraki parti'}</button><button class="quiet" data-do="score">Skor tablosu</button>`;
    else if (sheet === 'end' && V.result) h = `<h2>${V.you >= 0 ? V.winner === V.you % 2 ? 'Kazandık, çaylar onlardan!' : 'Kaybettik, çaylar bizden' : esc(label(V.winner)) + ' kazandı'}</h2>${partLine()}${result()}${scoreTable(true)}${solo ? '<button class="go" data-do="again">Yeniden oyna</button>' : V.you >= 0 || V.admin ? '<button class="go" data-do="lobby">Masaya dön, yeni oyun</button>' : ''}<button data-do="ask-leave">Masadan kalk</button>`;
    h = h ? `<div class="veil"><div class="sheet" role="dialog" aria-modal="true">${h}</div></div>` : '';
    if (html.sheet === h) return;
    const top = $('sheet').querySelector('.sheet')?.scrollTop || 0;
    if (sheet === 'say' && $('sayt') && h.includes('id="sayt"')) return; // yazarken bozma
    html.sheet = h; $('sheet').innerHTML = h; const n = $('sheet').querySelector('.sheet'); if (n) n.scrollTop = top;
  }
  function result() {
    const r = V.result, D = V.declarer, [u, o] = order(), dt = D % 2;
    const line = t => t === dt ? `${V.high.n} dedi, ${r.tricks[t]} aldı${r.made ? '' : ', battı'}` : `${r.tricks[t]} el aldı${r.defOk ? '' : ', battı'}`;
    const head = V.phase !== 'handEnd' ? '' : `<h2>${r.made ? 'İhale tuttu' : 'İhale battı'}</h2>`;
    return `${head}<div class="res">${[[u, 'us'], [o, 'them']].map(([t, c]) => `<div class="${c}">${esc(label(t))}<b>${sgn(r.delta[t])}</b>${line(t)}<br>Toplam ${sgn(V.score[t])}</div>`).join('')}</div>`;
  }
  function partLine() {
    if (V.cfg.bo !== 3) return '';
    const [u, o] = order();
    return `<div class="parts"><span class="us">${esc(label(u))}</span><b>${V.parts[u]} - ${V.parts[o]}</b><span class="them">${esc(label(o))}</span></div>`;
  }
  function scoreTable(bare) {
    const [u, o] = order(), log = V.cfg.bo === 3 && V.partLog.length ? (bare ? '' : partLine()) + V.partLog.map((p, i) => `<p class="note">${i + 1}. parti: ${sgn(p.score[u])} / ${sgn(p.score[o])}</p>`).join('') : '';
    const until = V.phase === 'partEnd' || V.phase === 'gameEnd' ? '' : `${V.cfg.bo === 3 ? `${V.parts[0] + V.parts[1] + 1}. parti. ` : ''}${V.goal} puana ulaşan takım ${V.cfg.bo === 3 ? 'partiyi alır, iki parti alan maçı kazanır' : 'kazanır'}.`;
    if (!V.history || !V.history.length) return `${log}<p>Bu partide henüz biten el yok. ${until}</p>`;
    return `${log}<table><thead><tr><th>İhale</th><th>${esc(label(u))}</th><th>${esc(label(o))}</th></tr></thead><tbody>${V.history.map(h => `<tr><td>${esc(V.players[h.s] ? V.players[h.s].name : '')} ${h.n} ${ico(h.trump)}</td><td>${sgn(h.delta[u])}</td><td>${sgn(h.delta[o])}</td></tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td><td>${sgn(V.score[u])}</td><td>${sgn(V.score[o])}</td></tr></tfoot></table><p class="note">${until}</p>`;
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
      <li>${c.lock ? 'Bir el kozla çakılmadan koz çıkılmaz (elinde yalnız koz varsa çıkabilirsin).' : 'Koz çakılmasını beklemeden, istenen zaman koz çekilebilir.'}</li>
      <li>İhaleyi tutan takım aldığı el kadar puan yazar, tutamazsa ihale kadar eksi yazar.</li>
      <li>${c.def ? `Rakip takım aldığı el kadar yazar; ${c.def} elden az alırsa batar ve ihale kadar eksi yazar.` : 'Rakip takım aldığı el kadar yazar.'}</li>
      <li>Bir takım 13 elin hepsini alırsa karşı taraf 13'e batar: ihale kaç olursa olsun 13 eksi yazar.</li>
      <li>${c.target} puana ulaşan takım ${c.bo === 3 ? 'partiyi' : 'oyunu'} alır; iki takım da geçtiyse yüksek olan alır, eşitlikte bir el daha oynanır.</li>
      ${c.bo === 3 ? `<li>İki parti alan maçı kazanır. Durum 1-1 olursa son parti ${c.target + c.extra} puana oynanır. Her parti sıfırdan başlar.</li>` : ''}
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
    solo: () => { if (takeName()) startSolo(); }, 'solo-on': () => { if (takeName()) startSolo(true); },
    fresh: () => { history.replaceState(null, '', location.pathname + location.search); screen = ''; home(); },
    again: () => { room.stop(); sheet = null; startSolo(); },
    leave: quit, share, resume: () => { room.forceResume(); banner(); },
    sit: n => act({ t: 'sit', seat: n }), bot: n => act({ t: 'bot', seat: n, on: true }), unbot: n => act({ t: 'bot', seat: n, on: false }),
    cfg: (n, d) => { want[d.k] = n; const e = room.act({ t: 'cfg', k: d.k, v: n }); if (e) { delete want[d.k]; return toast(e); } pref.cfg = { ...V.cfg, ...want }; savePref(); }, start: () => act({ t: 'start' }), lobby: () => { const e = room.act({ t: 'lobby' }); if (e && e !== 'stale') toast(e); if (e || sheet !== 'end') DO.close(); },
    bid: n => act({ t: 'bid', n }), trump: n => act({ t: 'trump', s: n }), next: () => act({ t: 'next' }), card: tapCard,
    phrase: n => say(PHRASES[n]),
    mic: async () => {
      if (!voice) return; const v = voice;
      if (v.on) { if (v.listenOnly) { setSheet(null); v.leave(); return toast('Sesten çıktın'); } v.setMute(!v.mute); return toast(v.mute ? 'Mikrofonun kapalı' : 'Mikrofonun açık'); }
      const e = await v.join(); if (v !== voice) return; toast(e || (v.on ? 'Sestesin, konuşabilirsin' : 'Bağlantı bekleniyor'));
    },
    'mic-off': () => { setSheet(null); if (voice) voice.leave(); toast('Sesten çıktın'); },
    tap2: () => { pref.tap2 = !pref.tap2; sel = -1; savePref(); render(); }, mute: () => { pref.mute = !pref.mute; savePref(); render(); },
    close: () => setSheet(V && ENDS[V.phase] || null),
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
