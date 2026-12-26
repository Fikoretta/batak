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
  const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M12 5C6.500 5 2.700 9.300 1.500 12c1.200 2.700 5 7 10.500 7s9.300-4.300 10.500-7C21.300 9.300 17.500 5 12 5zm0 11.500a4.500 4.500 0 1 1 0-9 4.500 4.500 0 0 1 0 9zm0-2.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/></svg>';
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a3.500 3.500 0 0 0-3.500 3.500v6a3.500 3.500 0 0 0 7 0v-6A3.500 3.500 0 0 0 12 2zM5 11a1 1 0 0 1 2 0 5 5 0 0 0 10 0 1 1 0 0 1 2 0 7 7 0 0 1-6 6.900V20h3a1 1 0 0 1 0 2H8a1 1 0 0 1 0-2h3v-2.100A7 7 0 0 1 5 11z"/><path class="cut" d="M4 3l17 17" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/></svg>';

  let room = null, voice = null, V = null, screen = '', solo = false, status = '', sheet = null, sel = -1, sent = -1, dead = { tk: -1 }, says = {}, html = {}, prev = null, wake = null, want = {}, picks = [], shut = false;
  const pref = Object.assign({ name: '', tap2: false, mute: false, mode: 'esli', cfgs: {} }, store.get('pref' + profile));
  const GAMES = E.GAMES, MODES = Object.keys(GAMES);
  if (!GAMES[pref.mode]) pref.mode = 'esli';
  if (pref.cfg) { pref.cfgs = { esli: pref.cfg }; delete pref.cfg; } // önceki sürümde tek oyun vardı
  const ist = new Ist.Stats(profile); let istMode = '', istWho = '', recId = '', greeted = false; // oyun sonuçları (ist.js)
  const savePref = () => store.set('pref' + profile, pref);
  const cfgOf = mode => E.cleanCfg({ ...pref.cfgs[mode], mode }); // o oyunda en son seçilen ayarlar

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
  // Kart sesi (kagit.js, gerçek kayıt): elden çıkarken hafif kaydırma, masaya değince koyma. Aynı kayıt üst üste çalmaz, atan yandaysa ses de o yandan gelir.
  const bank = { slide: [], place: [] }, FLY = 340; // FLY: kartın elden masaya gidişi (ms)
  let stocked = false;
  function stock() { // ilk dokunuşta kayıtları indir; inmezse sonraki dokunuşta yeniden dener, oyun sessiz sürer
    if (stocked || !ac || !self.Paper) return; stocked = true;
    Paper.load(ac).then(b => Object.assign(bank, b)).catch(() => { stocked = false; });
  }
  function playPaper(kind, at, vol, pan) {
    const L = bank[kind]; if (!L.length) return;
    const b = L.splice(Math.random() * Math.max(1, L.length - 1) | 0, 1)[0]; L.push(b);
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = .96 + Math.random() * .08; g.gain.value = vol * (.88 + Math.random() * .24);
    let end = s.connect(g); if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; end = end.connect(p); } end.connect(ac.destination); s.start(ac.currentTime + Math.max(0, at));
  }
  function paper(fly) { // fly: ekranda uçacak kartlar; ses kartın değdiği ana denk gelsin
    if (pref.mute || !ac || ac.state !== 'running' || !self.Paper) return;
    const pan = fly ? [0, .3, 0, -.3][fly.p] : 0; if (fly) playPaper('slide', 0, .22, pan);
    playPaper('place', fly ? FLY / 1000 * .9 - Paper.HIT : 0, .8, pan);
  }
  function snap() { // okey taşının masaya vuruşu
    if (pref.mute || !ac || ac.state !== 'running') return;
    const n = ac.sampleRate * .07 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 5;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = .7; g.gain.value = .5; s.connect(f).connect(g).connect(ac.destination); s.start();
  }
  for (const e of ['pointerup', 'touchend', 'click']) addEventListener(e, () => { try { ac = ac || new (self.AudioContext || self.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); stock(); } catch { /* ses yok */ } }, { passive: true });
  const buzz = n => { if (!pref.mute && navigator.vibrate) try { navigator.vibrate(n); } catch { /* yok */ } };

  async function keepAwake() {
    if (wake || document.hidden || !navigator.wakeLock) return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room) keepAwake(); });

  let toastT;
  function toast(t, ms = 2600) { $('toast').innerHTML = `<div>${esc(t)}</div>`; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').innerHTML = ''; }, ms); }

  function toastCards(t, list) { toast('', 5000); $('toast').innerHTML = `<div class="tc" role="img" aria-label="${esc(t)}: ${list.map(cname).join(', ')}">${list.map(c => card(c)).join('')}</div>`; } // yazı yerine kartların kendisi

  /* ---- giriş ---- */
  const ART = `<svg class="tea" viewBox="0 0 130 180" aria-hidden="true"><defs><linearGradient id="g2" x1="0" x2="1"><stop offset="0" stop-color="#7d1408"/><stop offset=".45" stop-color="#dd4f1f"/><stop offset="1" stop-color="#7d1408"/></linearGradient><linearGradient id="g3" x1="0" x2="1"><stop offset="0" stop-color="#cfc4b0"/><stop offset=".4" stop-color="#fffdf6"/><stop offset="1" stop-color="#b9ac94"/></linearGradient></defs>
    <ellipse cx="68" cy="164" rx="60" ry="13" fill="#0006"/><ellipse cx="65" cy="157" rx="56" ry="14" fill="url(#g3)"/><ellipse cx="65" cy="154" rx="41" ry="9" fill="#a99b82"/>
    <path d="M38 56c0 26 11 34 11 50 0 18-10 22-8 38 2 11 46 11 48 0 2-16-8-20-8-38 0-16 11-24 11-50z" fill="#ffffff3d"/>
    <path d="M40 68c1 20 12 28 12 40 0 18-10 22-8 34 2 9 40 9 42 0 2-12-8-16-8-34 0-12 11-20 12-40z" fill="url(#g2)"/>
    <ellipse cx="65" cy="68" rx="25" ry="5" fill="#ee7a3c"/><ellipse cx="65" cy="56" rx="27" ry="5.500" fill="none" stroke="#fffc" stroke-width="2"/><path d="M47 72c1 14 8 22 9 34" stroke="#fffb" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M83 74c-1 10-5 17-7 24" stroke="#fff5" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M57 42c-7-12 7-18 0-32M73 44c-7-12 7-18 0-32" stroke="#fff4" stroke-width="4" fill="none" stroke-linecap="round"/></svg>
    <div class="fan4">${[12, 24, 36, 48].map((c, i) => `<i style="--a:${i * 15 - 24}deg">${card(c)}</i>`).join('')}</div>`;

  const gamePick = (cur, on) => `<div class="seg games" role="group" aria-label="Hangi oyun">${MODES.map(m => `<button type="button" data-do="mode" data-m="${m}" aria-pressed="${m === cur}" ${on ? '' : 'disabled'}><b>${GAMES[m].name}</b><small>${{ esli: '4 kişi, ortaklı', gomme: '3 kişi, ihaleli', u358: '3 kişi, ihalesiz', pisti: '2 ya da 4 kişi', okey: '4 kişi, tek ya da eşli' }[m]}</small></button>`).join('')}</div>`;
  function home(code) {
    const old = Solo.saved(profile);
    show('home', `<div class="home"><div class="art">${ART}</div><form class="form" id="f" autocomplete="off">
      <h1>Batak masası</h1>
      <label>Adın<input id="name" maxlength="14" placeholder="Masada görünecek ad" value="${esc(pref.name)}" autocomplete="off"></label>
      ${code ? `<button class="go" id="join">${code} masasına gir</button><button type="button" class="quiet" data-do="fresh">Başka bir masa kur</button>`
        : `${gamePick(pref.mode, true)}<button type="button" class="go" data-do="create">Masa kur, linki gönder</button>
      <div class="row code"><input id="code" maxlength="8" placeholder="Oda kodu" aria-label="Oda kodu" autocapitalize="characters"><button class="fit us" id="join">Katıl</button></div>
      ${old ? `<button type="button" data-do="solo-on">Yarım kalan antrenmana dön (${GAMES[old.cfg.mode].name})</button>` : ''}<button type="button" class="quiet" data-do="solo">Botlarla ${old ? 'yeni ' : ''}antrenman yap</button>`}<button type="button" class="quiet" data-do="ist">İstatistikler</button>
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
    room = new Room({ code, name: pref.name, create, profile, cfg: cfgOf(pref.mode), onview, onstatus, onsay, onerr: t => { want = {}; drawn = -1; toast(t); if (V && V.phase === 'kura') kura(); } });
    greeted = false; const me = room; room.onist = (from, m) => { const x = V && [...V.players, ...V.watchers].find(p => p && p.cid === from); if (ist.onmsg(me, from, x && x.name, m) && sheet && sheet.startsWith('ist')) drawSheet(); };
    room.start().catch(() => { toast('Bağlantı kurulamadı. Sayfayı yenile.'); });
    voice = new Voice({ room, onchange: t => { if (t) toast(t); render(); }, onlevel: levels });
    self.batak = room; self.batakSes = voice; keepAwake();
  }
  function startSolo(resume) { solo = true; V = null; room = new Solo({ name: pref.name, cfg: cfgOf(pref.mode), onview, profile, resume }); self.batak = room; room.start(); keepAwake(); }
  function quit() {
    if (voice) { voice.onchange = voice.onlevel = () => {}; voice.destroy(); voice = null; }
    if (room) { room.onview = room.onstatus = room.onsay = room.onerr = () => {}; room.leave(); } room = null; V = null; prev = null; sheet = null; says = {}; status = ''; store.del('last' + profile);
    if (wake) { wake.release().catch(() => {}); wake = null; }
    history.replaceState(null, '', location.pathname + location.search); put('sheet', ''); $('sheet').innerHTML = ''; banner(); home();
  }

  /* ---- gelen durum ---- */
  const ENDS = { handEnd: 'hand', partEnd: 'part', gameEnd: 'end' };
  function onview(v) {
    let fly = null; try { fly = takeoff(v); } catch { /* uçuş süs: olmazsa kart yerine doğrudan çizilir */ }
    prev = V; V = v;
    if (v.phase !== 'lobby' || Object.keys(want).every(k => v.cfg[k] === want[k])) want = {};
    if (!prev || prev.tk !== v.tk) { sent = sel = -1; picks = []; shut = false; dead = { tk: v.tk, ms: v.left || 0, at: Date.now() }; feel(prev, v, fly); }
    if (v.phase === 'kura' && !(prev && prev.phase === 'kura')) { drawn = -1; sheet = null; } // kartların üstünde açık sayfa kalmasın
    if (Object.values(ENDS).includes(sheet) && sheet !== ENDS[v.phase]) sheet = null;
    if ((!prev || prev.phase !== v.phase) && ENDS[v.phase]) sheet = ENDS[v.phase];
    if (v.rec && v.rec.id !== recId) { recId = v.rec.id; ist.add([v.rec]); }
    if (!solo && !greeted) { greeted = true; const r = room; setTimeout(() => { if (room === r) ist.hello(r); }, 2500); } // masadakilerle eksik kayıtları tamamla
    render(); if (fly) try { land(fly); } catch { document.querySelectorAll('[data-fly]').forEach(x => delete x.dataset.fly); document.querySelectorAll('.fly').forEach(x => x.remove()); }
  }

  /* ---- kartın elden masaya gidişi ----
     Çizimden önce kartın durduğu yer alınır (elim, açık el ya da rakibin kapalı yelpazesi), çizimden sonra oradan masadaki yerine uçurulur. */
  function spot(el) { // ekrandaki orta nokta, en, eğim
    const b = el.getBoundingClientRect(); let r = 0, k = 1;
    for (let e = el; e && e.id !== 'app'; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.transform !== 'none') { const m = new DOMMatrixReadOnly(s.transform); r += Math.atan2(m.b, m.a) * 57.2958; k *= Math.hypot(m.a, m.b); }
      r += parseFloat(s.rotate) || 0; k *= parseFloat(s.scale) || 1;
    }
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: el.offsetWidth * k, r };
  }
  const seenEl = el => el && el.getClientRects().length ? el : null, still = matchMedia('(prefers-reduced-motion: reduce)');
  const held = () => new Map([...document.querySelectorAll('#hand [data-c], #open [data-c]')].map(h => [h.dataset.c, h]));
  function takeoff(v) {
    if (!V || screen !== 'table' || document.hidden || still.matches || V.phase === 'lobby' || v.phase === 'lobby' || V.tk === v.tk || V.cfg.mode !== v.cfg.mode || V.players.length !== v.players.length) return null;
    const L = [], top = v.pile && v.pile[v.pile.length - 1];
    if (v.claim && !V.claim) { // kapalı atılan kart yalnız eli önünde duranda bellidir: elden eksilen
      const h = v.claim.s === V.you ? V.hand : v.claim.s === V.see && v.see === V.see ? V.seeHand : null, n = v.claim.s === v.you ? v.hand : v.seeHand, c = h && n ? h.find(x => !n.includes(x)) : undefined;
      L.push({ s: v.claim.s, c: c === undefined ? -1 : c, pile: 1, shut: 1 });
    }
    else if (top && top.s >= 0 && !V.claim && v.pile.length > V.pile.length) L.push({ s: top.s, c: top.c, pile: 1, shut: top.shut });
    for (const t of v.trick) if (!V.trick.some(x => x.s === t.s && x.c === t.c)) L.push({ s: t.s, c: t.c });
    for (const f of L) {
      const face = f.c >= 0 && seenEl(document.querySelector(['#hand', '#open', '#side'].map(q => `${q} [data-c="${f.c}"] .card`).join())), fan = document.querySelectorAll(`.f${pos(f.s)} i`);
      const from = face || seenEl(fan[fan.length * (.3 + Math.random() * .4) | 0]) || seenEl($('p' + pos(f.s))); if (!from) return null;
      f.from = spot(from); f.face = !!face; if (!face && from.id) f.from.w = 40; // yelpaze gizliyse adın yerinden
    }
    if (!L.length) return null;
    L.p = pos(L[L.length - 1].s); L.was = new Map([...held()].map(([c, h]) => [c, spot(h.firstElementChild)])); return L;
  }
  function land(L) {
    const rest = el => el.getAnimations && el.getAnimations().forEach(a => { if (['drop', 'land'].includes(a.animationName)) a.finish(); });
    for (const f of L) {
      const box = f.pile ? $('pile') : $('t' + pos(f.s)), all = box && box.querySelectorAll(f.pile ? '.heap > i' : '.card'), el = all && all[all.length - 1]; if (!el || !el.animate) continue;
      rest(el); const to = spot(el), w = el.offsetWidth, g = document.createElement('div'), from = f.from, turn = x => x ? 0 : 180, tag = String(Math.random());
      g.className = 'fly'; g.style.width = w + 'px'; g.style.height = w * 1.4 + 'px'; g.innerHTML = `<div>${f.c >= 0 ? card(f.c) : ''}<i></i></div>`; document.body.append(g); box.dataset.fly = tag;
      const at = p => `translate(${p.x - w / 2}px, ${p.y - w * .7}px) rotate(${p.r}deg) scale(${p.w / w})`, opt = { duration: FLY, fill: 'both' };
      const run = g.animate([{ transform: at(from) }, { transform: at(to) }], { ...opt, easing: 'cubic-bezier(.35, .1, .25, 1)' });
      const a = turn(f.face), b = turn(!f.shut); // kapalı elden çıkan kart havada döner
      g.firstChild.animate([{ transform: `scale(1) rotateY(${a}deg)` }, { transform: `scale(1.09) rotateY(${a + (b - a) * .7}deg)`, offset: .45 }, { transform: `scale(1) rotateY(${b}deg)` }], { ...opt, easing: 'ease-in-out' });
      const done = () => { g.remove(); if (box.dataset.fly === tag) delete box.dataset.fly; }; run.onfinish = done; setTimeout(done, FLY + 260); // yavaş telefonda uçuş yarıda kesilmesin; sekme gizlenirse animasyon durur, süre durmaz
    }
    const moved = []; // elde kalan kartlar boşluğu kayarak kapatır; kart eğik durduğu için kayma da onun eğimine çevrilir
    for (const [c, h] of held()) { const o = L.was.get(c); if (!o || !h.animate) continue; const n = spot(h.firstElementChild), x = o.x - n.x, y = o.y - n.y, q = -n.r / 57.2958; if (Math.hypot(x, y) > 1) moved.push([h, x * Math.cos(q) - y * Math.sin(q), x * Math.sin(q) + y * Math.cos(q)]); }
    for (const [h, x, y] of moved) h.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0px, 0px)' }], { duration: 240, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  }
  function feel(p, v, fly) {
    if (v.phase === 'lobby') return;
    if (v.phase === 'kura') { const n = k => k ? k.by.filter(x => x >= 0).length : 0; if (p && n(v.kura) > n(p.kura)) paper(null); if (!(p && p.kura) && v.you >= 0) { beep(440, .1, .05); beep(587, .14, .05, .1); buzz(60); } return; }
    if (p && p.phase === 'kura') p = null;
    if (p && (p.trick && v.trick.length > p.trick.length || p.pile && v.pile && v.pile.length > p.pile.length || v.claim && !(p && p.claim))) paper(fly);
    if (v.take && v.take.bonus && !(p && p.take)) { [523, 659, 784, 1047].forEach((f, i) => beep(f, .14, .14, i * .08)); buzz(120); }
    const same = v.cfg.mode === 'okey' && p && p.you === v.you && p.actor === v.you && E.ACTING.includes(p.phase); // okeyde bir sırada çok hamle var, bir kez haber ver
    const auto = v.phase === 'play' && v.legal.length === 1 && v.cfg.mode !== 'pisti'; // mecbur kartı masa oynar, haber verme
    if (!same && !auto && v.actor === v.you && E.ACTING.includes(v.phase) && !(p && p.tk === v.tk)) { const at = v.cfg.mode === 'okey' ? .05 : .5; beep(440, .1, .05, at); beep(587, .14, .05, at + .1); buzz(60); } // sıra sende: alçak ses, kâğıt sesinin üstüne binmesin
    if (p && p.phase !== v.phase && ENDS[v.phase]) [523, 659, 784].forEach((f, i) => beep(f, .2, .12, i * .13));
    if (p && p.phase === 'trump' && v.phase === 'bury' && v.swapLog.some(x => !x.fail) && v.turn !== v.you) toast(v.swapLog.filter(x => !x.fail).map(swapNote).join('. '), 6000); // ortadaki takas yazısı kalktı, okumaya vakit olsun
    if (v.disc && p && p.disc && (p.turn !== v.turn || ENDS[v.phase] && !ENDS[p.phase])) snap(); // atılan taş
    if (v.ev && !(p && p.ev && p.ev.no === v.ev.no) && v.history.length === (p ? p.history.length : -1)) toast(`${v.ev.s === v.you ? 'Sen' : nm(v.ev.s)}: ${v.ev.why === 'acma' ? 'yanlış açış' : v.ev.why === 'okey' ? 'okey atıldı' : 'işlek taş atıldı'}, 101 ceza`, 3500);
    if (v.downSeen && !(p && p.downSeen)) toastCards('Alttaki kapalı kartlar', v.downSeen);
  }
  function onstatus(s) { status = s; banner(); }
  function onsay(cid, t) {
    if (!V) return; const s = V.players.findIndex(p => p && p.cid === cid); if (s < 0) { const w = V.watchers.find(w => w.cid === cid); if (w) toast(`${w.name}: ${t}`, 4500); return; }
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
    $('banner').className = onTable() ? 'up' : '';
  }

  /* ---- koltuklar ve taraflar ---- */
  const mode = () => V.cfg.mode, NP = () => V.players.length, base = () => Math.max(0, V.you, V.see || 0); // yancı, baktığı oyuncunun arkasında durur
  const PLACE = { 4: [0, 1, 2, 3], 3: [0, 1, 3], 2: [0, 2] }; // ekrandaki yer: 0 alt (ben), 1 sağ, 2 karşı, 3 sol
  const pos = s => PLACE[NP()][(s - base() + NP()) % NP()];
  const onTable = () => screen === 'table' || screen === 'okey', alone = () => E.alone(V.cfg); // alone: ortaklık yok
  const sd = s => E.sideOf(V.cfg, s);
  const order = () => alone() ? V.players.map((_, i) => (base() + i) % NP()) : [sd(base()), 1 - sd(base())]; // önce benim tarafım
  const cls = t => ['us', 'them', 'thr', 'fou'][order().indexOf(t)], tm = s => cls(sd(s));
  const nm = s => V.players[s] ? V.players[s].name : '?';
  // Tarafın adı. Eşlide eşlerin baş harfleri (Ayhan ile Su: A-S); iki takım aynı çıkarsa ikişer harf. Tek oynananda oyuncunun adı.
  const short = (t, n) => [t, t + 2].map(s => [...nm(s).replace(/^Bot /, '')].slice(0, n).map((c, i) => i ? c : c.toLocaleUpperCase('tr')).join('')).join('-');
  const label = t => NP() === 4 && !alone() ? short(t, short(0, 1) === short(1, 1) ? 2 : 1) : nm(t).replace(/^Bot /, '');
  const sgn = n => n > 0 ? '+' + n : String(n).replace('-', '−');
  const handNo = () => V.history.length + (V.result ? 0 : 1);

  /* ---- çizim ---- */
  function render() {
    if (!V) return;
    if (V.phase === 'lobby') lobby(); else if (V.phase === 'kura') kura(); else if (mode() === 'okey') okeyTable(); else table();
    drawSheet(); banner();
  }
  const segs = (t, list, long) => `<div class="opt ${long ? 'long' : ''}"><span>${t}</span><div class="seg" role="group" aria-label="${t}">${list}</div></div>`;
  const tapOpt = () => segs('Kart atma (yalnız sende)', ['Tek dokunuş', 'Önce seç, sonra at'].map((x, i) => `<button data-do="tap2" data-n="${i}" aria-pressed="${!!pref.tap2 === !!i}">${x}</button>`).join(''), 1);

  function lobby() {
    show('lobby', `<div class="lobby"><div class="top"><div><small>Oda kodu</small><br><b>${room.code}</b></div><button data-do="ask-leave">Çık</button></div>
      <div class="row"><button class="go" data-do="share">Linki arkadaşlarına gönder</button></div><div id="lvoice"></div><div id="game"></div>
      <h2>Odadakiler</h2><div id="oes"></div><div class="who" id="who"></div><p class="note" id="lnote"></p>
      <div id="lstart"></div><div id="lstand"></div><h2>Masa ayarları</h2><div class="opts" id="opts"></div><div id="opt"></div><div id="oph"></div><div id="ooh"></div><div id="otime"></div><div id="mine"></div><button class="quiet" data-do="rules">Oyunun kurallarını oku</button></div>`);
    const A = V.admin, n = NP(), c = V.cfg;
    put('game', gamePick(mode(), A));
    const tag = (x, ...more) => { const L = [...more, x.cid && x.cid === V.owner && 'masayı kuran', x.on === false && 'bağlantı yok'].filter(Boolean); return `<b>${esc(x.name)}</b>${L.length ? `<small>${L.join(', ')}</small>` : ''}`; };
    const paired = n === 4 && !alone(), pick = paired && c.es === 1; // pick: eşler elle seçilir, 0-2 ve 1-3 numaralı yerler eştir
    put('oes', paired ? segs('Eşler nasıl belirlensin', ['Kura çekilsin', 'Kendimiz seçelim'].map((t, i) => `<button data-do="cfg" data-k="es" data-n="${i}" aria-pressed="${(c.es || 0) === i}" ${A ? '' : 'disabled'}>${t}</button>`).join(''), 1) : '');
    const spot1 = s => { const x = V.players[s], me = s === V.you, mate = pick && V.you >= 0 && s === (V.you + 2) % 4, t = x ? tag(x, me && 'sen', mate && 'eşin', x.bot && 'bot') : '<b>Boş yer</b>', cl = `${me ? 'me' : ''} ${!x ? 'empty' : x.on ? '' : 'off'}`; return pick && !me && !mate ? `<button class="${cl}" data-do="sit" data-n="${s}" ${V.you < 0 && x && !x.bot && x.on ? 'disabled' : ''}>${t}<small>${x && !x.bot ? 'yer değiştir' : 'buraya geç'}</small></button>` : `<div class="${cl}">${t}</div>`; };
    put('who', (pick ? [[0, 2], [1, 3]].map((t, i) => `<section class="team t${i}" aria-label="${i + 1}. takım"><h3>${i + 1}. takım</h3>${t.map(spot1).join('')}</section>`).join('') : V.players.map((_, s) => spot1(s)).join('')) + V.watchers.map(w => `<div class="yan ${w.cid === room.me.cid ? 'me' : ''}">${tag(w, w.cid === room.me.cid && 'sen', 'yancı')}</div>`).join(''));
    const people = V.players.filter(x => x && !x.bot && x.on).length, empty = V.players.filter(x => !x || (!x.bot && !x.on)).length;

    const free = V.players.findIndex(x => !x || x.bot || !x.on);
    put('lnote', pick ? 'Aynı takımdakiler eştir. Eşinin takımındaki yere dokun; doluysa oradakiyle yer değiştirirsin.' : paired ? 'Oyun başlayınca yere dört kapalı kart açılır, herkes birini seçer. Aynı rengi çekenler eş olur.' : 'Herkes kendine oynar.');
    put('lstand', V.you >= 0 ? `<button class="quiet" data-do="stand">${V.watchers.some(w => !w.yan) ? 'Yerimi bekleyene ver' : 'Oynamayacağım, yancı olayım'}</button>` : free >= 0 ? `<button class="us" data-do="sit" data-n="${free}">Ben de oynayacağım</button>` : '<p class="note">Masa dolu, yancısın. Oynayanlardan biri yerini sana verebilir.</p>');
    put('lstart', A ? `<button class="us" style="width:100%" data-do="start">${empty ? `Oyunu başlat (${empty} bot katılır)` : 'Oyunu başlat'}</button>`
      : `<p>${people < n ? 'Arkadaşlar bekleniyor.' : 'Masa tamam.'} Oyunu masayı kuran başlatacak.</p>`);
    const inV = [...V.players.filter(x => x && x.cid && voice && voice.has(x.cid)).map(x => esc(x.name)), ...ears().map(e => e.name)];
    put('lvoice', voice ? `<button class="mic ${micCls()}" data-do="mic">${MIC}<span>${!voice.on ? 'Sesli sohbete katıl' : voice.listenOnly ? 'Yalnız dinliyorsun' : voice.mute ? 'Mikrofonun kapalı, aç' : 'Mikrofonun açık, kapat'}</span></button>${voice.on && !voice.listenOnly ? '<button class="quiet" data-do="mic-off">Sesli sohbetten çık</button>' : ''}${inV.length ? `<p class="note">Seste: ${inV.join(', ')}</p>` : ''}` : '');
    const o = (k, t, names, long) => segs(t, E.CFG_CHOICES[k].map((v, i) => `<button data-do="cfg" data-k="${k}" data-n="${v}" aria-pressed="${c[k] === v}" ${A ? '' : 'disabled'}>${names ? names[i] : v}</button>`).join(''), long);
    const OPT = {
      pk: () => o('pk', 'Kaç kişi', ['4, ortaklı', '2']), bluff: () => o('bluff', 'Blöf', ['Yok', 'Blöflü']), hands: () => o('hands', 'Kaç el oynanır', null, 1), by: () => o('by', 'Neye göre biter', ['Puan', 'El sayısı']), target: () => o('target', 'Parti kaçta biter', null, 1),
      bo: () => E.handCap(c) ? '' : o('bo', 'Maç', ['Best of 3', 'Tek parti']) + (c.bo === 3 ? `<p class="note">${n === 3 ? 'İki oyuncu birer parti alırsa sonraki parti' : '1-1 olursa son parti'} ${E.up(E.base(c))} puana oynanır.</p>` : ''),
      eq: () => o('eq', 'Nasıl oynanır', ['Tek', 'Eşli']), kat: () => o('kat', 'El açma', ['Hep 101', 'Katlamalı']) + (c.kat ? '<p class="note">Her açan, masadaki en yüksek açıştan en az 1 fazlasıyla açar.</p>' : ''),
      yrd: () => o('yrd', 'Yardım', ['Yardımlı', 'Yardımsız']) + `<p class="note">${c.yrd !== 0 ? 'Oyun taşları dizer, toplamı ve işlenecek yerleri gösterir, cezadan önce uyarır.' : 'Dizme, toplam, işlek yer ve ceza uyarısı yok. Yanlış açan 101 ceza yazar.'}</p>`,
      lock: () => o('lock', 'Koz ne zaman çekilir', ['Her an', 'Çakılınca'])
    };
    put('opts', GAMES[c.mode].opts.map(k => OPT[k]()).join(''));
    const P = c.mode === 'pisti';
    numBox('pt', P && !c.by, 'Kaç puanda biter'); numBox('ph', P && c.by, 'Kaç el oynanır'); numBox('oh', c.mode === 'okey', 'Kaç el oynanır'); numBox('time', true, 'Hamle süresi, saniye', '0 yazarsan süre olmaz');
    put('mine', c.mode === 'okey' ? '' : tapOpt());
  }
  // Eş kurası: dört kapalı kart; aynı rengi çekenler eş olur.
  let drawn = -1; // dokunduğum kart, masanın cevabı gelene kadar
  function kura() {
    show('kura', `<div class="kura"><div class="kbar"><button class="icon mic" id="mic" data-do="mic" aria-label="Sesli sohbet"></button><h2>Eş kurası</h2><button class="icon" data-do="menu" aria-label="Menü">≡</button></div><div id="ears"></div>
      <div class="kfelt"><p id="ktell" role="status"></p><div class="kset">${[0, 1, 2, 3].map(i => `<div class="kone" id="k${i}"></div>`).join('')}</div></div></div>`);
    micBtn(); const { by, c } = V.kura, mine = V.you >= 0 && by.includes(V.you), done = by.every(s => s >= 0), can = V.you >= 0 && !mine, team = r => by.filter((_, i) => E.suit(c[i]) % 2 === r).map(s => esc(nm(s))).join(' ile ');
    if (mine || drawn >= 0 && by[drawn] >= 0) drawn = -1;
    by.forEach((s, i) => put('k' + i, s >= 0 ? `<div class="kc">${card(c[i])}</div><b class="${E.suit(c[i]) % 2 ? 'kr' : 'kk'}">${esc(nm(s))}</b>` : `<button class="kc back ${i === drawn ? 'sent' : ''}" data-do="kura" data-n="${i}" aria-label="${i + 1}. kapalı kart" ${can && drawn < 0 ? '' : 'disabled'}></button><b>&nbsp;</b>`));
    put('ktell', done ? `<strong>${team(1)}</strong> eş<br><strong>${team(0)}</strong> eş` : can ? 'Bir kart seç. Aynı rengi çekenler eş olur.' : mine ? 'Diğerleri seçiyor…' : 'Eşler belirleniyor. Aynı rengi çekenler eş olur.');
  }
  // Elle yazılan ayarlar: yazarken kutu bozulmaz, yazma durunca masaya bildirilir.
  const numT = {};
  function numBox(k, on, t, note) {
    if (!on) return put('o' + k, '');
    const v = V.cfg[k], el = $('n-' + k); if (el && (numT[k] || k in want || document.activeElement === el)) return;
    put('o' + k, `<div class="opt"><label for="n-${k}">${t}${note ? `<br><small class="note">${note}</small>` : ''}</label><input class="num" id="n-${k}" inputmode="numeric" maxlength="3" value="${v}" ${V.admin ? '' : 'disabled'}></div>`);
    const x = $('n-' + k); if (x.value !== String(v)) x.value = v;
  }
  function setNum(k, done) { // done: kutudan çıkıldı ya da oyun başlıyor
    clearTimeout(numT[k]); numT[k] = 0; const el = $('n-' + k); if (!el || !V || V.phase !== 'lobby' || !V.admin) return;
    const [lo, hi] = E.NUMS[k], raw = parseInt(el.value.replace(/\D/g, ''), 10) || 0, n = Math.max(lo, Math.min(hi, raw));
    if (lo && !raw) { if (done) el.value = k in want ? want[k] : V.cfg[k]; return; } // boş bırakıldı: eski değer kalsın
    if (!done && raw < lo) return; // yazmaya devam ediyor
    if (done || raw > hi) el.value = n;
    if (n !== (k in want ? want[k] : V.cfg[k])) DO.cfg(n, { k });
  }
  const flushNums = () => { for (const k in numT) if (numT[k]) setNum(k, true); };
  let tableN = 0;
  const BAR = `<div class="bar"><button class="score" id="score" data-do="score" aria-label="Skor tablosu"></button><div class="deal" id="deal"></div>
      <button class="icon mic" id="mic" data-do="mic" aria-label="Sesli sohbet"></button><button class="icon" data-do="say" aria-label="Laf at"><svg viewBox="0 0 24 24" width="24" height="24" style="vertical-align:-6px"><path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/></svg></button><button class="icon" data-do="menu" aria-label="Menü">≡</button></div><div id="ears"></div>`;
  function topBar(deal) {
    const o = order(), dots = V.cfg.bo === 3 && !E.handCap(V.cfg);
    $('score').className = 'score' + (o.length > 2 || NP() !== 4 ? ' names' : '') + (o.length > 2 ? ' three' : '') + (o.length > 3 ? ' four' : '');
    put('score', o.map(t => `<span class="${cls(t)}"><em>${esc(label(t))}</em><b>${sgn(V.score[t])}</b>${dots ? `<i class="won">${'<u></u>'.repeat(V.parts[t])}${'<s></s>'.repeat(2 - V.parts[t])}</i>` : ''}</span>`).join('') + (E.handCap(V.cfg) ? '' : `<span class="goal"><em>Bitiş</em><b>${V.goal}</b></span>`)); // el sayısıyla biten oyunda ortada "3. el / 12" yazar
    put('deal', deal); micBtn();
  }
  function micBtn() {
    const mic = $('mic'); mic.hidden = !voice; mic.className = 'icon mic ' + micCls(); put('mic', MIC + (voice && !voice.on && Object.keys(voice.peers).length ? '<em></em>' : ''));
    put('ears', ears().map(e => `<span class="${voice.talking(e.cid) ? 'talk' : ''}">${MIC} ${e.name} de seste</span>`).join(''));
  }
  function plates(info) { // isim, durum, süre çubuğu, laf
    V.players.forEach((x, s) => {
      const p = pos(s), active = V.turn === s && E.ACTING.includes(V.phase), el = $('p' + p);
      el.className = `plate p${p} ${tm(s)} ${active ? 'turn' : ''} ${x.on ? '' : 'off'} ${talks(x) ? 'talk' : ''}`;
      let tag = '';
      if (V.phase === 'bid' && V.bids[s] !== null) tag = V.bids[s] === 0 ? '<div class="tag pas">Pas</div>' : `<div class="tag">${V.bids[s]}</div>`;
      const sit = V.you < 0 && !(V.see >= 0) && (x.bot || !x.on) ? /* bir ele bakarken Otur düğmesi alttaki sırada */ `<button data-do="sit" data-n="${s}">Otur</button>` : '';
      const eye = V.watchers.filter(w => w.see === s).map(w => w.name), eyes = (eye.length > 1 ? eye.length + ': ' : '') + esc(eye.join(', '));
      put('p' + p, `<div class="name" ${V.you < 0 && V.see !== undefined ? `data-do="see" data-n="${s}"` : ''}><b>${voice && x.cid && voice.has(x.cid) ? `<span class="vo ${voice.muted(x.cid) ? 'muted' : ''}">${MIC}</span>` : ''}${esc(x.name)}</b>${!x.on ? 'bağlantı yok' : info(s)}${active && dead.ms ? `<i data-tk="${dead.tk}" style="animation-duration:${dead.ms}ms!important"></i>` : ''}</div>${eye.length ? `<div class="eye" role="img" aria-label="Eline bakan: ${eyes}">${EYE}<span>${eyes}</span></div>` : ''}${tag}${sit}${says[s] ? `<div class="say">${esc(says[s].t)}</div>` : ''}`);
      runBar(el.querySelector('.name i'));
    });
  }
  const okeyUI = OkeyUI({ $, put, esc, toast, nm, pos, tm, handNo, view: () => V, act: a => act(a), top: topBar, plates, seeBar: () => seeBar(), seeNote: () => seeNote() });
  function okeyTable() { if (screen !== 'okey') okeyUI.reset(); show('okey', `<div class="table ok">${BAR}${okeyUI.HTML}</div>`); okeyUI.render(); }
  function table() {
    if (tableN !== NP() && screen === 'table') screen = ''; // koltuk sayısı değişti: eski isimler kalmasın
    tableN = NP(); show('table', `<div class="table">${BAR}<div id="open"></div>
      <div class="felt" id="felt"><div id="fans"></div><div id="side"></div><div id="pile"></div>${[0, 1, 2, 3].map(p => `<div id="p${p}" class="plate p${p}"></div><div id="t${p}" class="slot"></div>`).join('')}<div id="mid"></div></div><div class="hand" id="hand"></div></div>`);
    const M = mode(), cap = E.handCap(V.cfg), T = V.trump, D = V.declarer, koz = T >= 0 ? ico(T) + `<span class="note">${SUIT[T]}</span>` : '';
    topBar(M === 'pisti' ? `${cap ? `${handNo()}. el / ${cap}` : 'Destede'}<br><b>${V.deckN}</b>` : M === 'u358' ? `${handNo()}. el / ${cap}<br><b>${koz}</b>`
      : D < 0 ? `İhale${V.high ? `<br><b>${V.high.n}</b>` : ''}` : `${esc(nm(D))}<br><b>${V.high.n} ${koz}</b>`);
    const op = V.open >= 0 && V.openHand.length ? pos(V.open) : 0, winner = V.phase !== 'trickEnd' ? -1 : M !== 'pisti' ? V.turn : V.take && V.take.kind !== 'caught' ? V.take.s : -1; // yakalanan blöfte kartlar yerde kalır
    $('felt').className = `felt ${V.take && V.take.kind ? 'slow' : ''} ${op % 2 ? 'o' + op : ''} ${winner >= 0 ? 'w' + pos(winner) : ''}`;
    put('fans', V.players.map((x, s) => { const p = pos(s), k = s === V.open ? 0 : x.n; return p ? `<div class="fan f${p}">${Array.from({ length: k }, (_, i) => `<i style="--i:${((i - (k - 1) / 2) * Math.min(1, 13 / k)).toFixed(1)}"></i>`).join('')}</div>` : ''; }).join(''));

    plates(info);
    V.players.forEach((_, s) => { const t = V.trick.find(t => t.s === s); put('t' + pos(s), t ? card(t.c, winner === s ? 'win ' + tm(s) : '') : ''); });    pile(); openHand(); middle(); hand();
  }
  // Süre çubuğu: sayfa yeniden çizilse de kaldığı yerden aksın.
  const runBar = b => { if (b && !b.style.animationDelay) b.style.animationDelay = (dead.at - Date.now()) + 'ms'; };
  function info(s) { // adın altındaki satır
    if (mode() === 'pisti') { const t = sd(s), k = V.pis[t].length; return k ? `${k} pişti` : ''; } // toplanan kart sayısı isimde değil, skor tablosunda
    if (V.phase === 'bid') return s === V.dealer ? 'dağıttı' : '&nbsp;';
    if (mode() === 'u358') return `${V.won[s]} / ${V.tgt[s]} el`;
    if (mode() === 'gomme') return s === V.declarer ? `${V.won[s]} / ${V.high.n} el` : `${V.won[s]} el`;
    return `${V.won[s] + V.won[(s + 2) % 4]} el${s === V.open ? ', açık' : ''}`;
  }

  // Piştide ortadaki kartlar: kapalılar altta, son atılan en üstte.
  function pile() {
    if (V.kittyUp) { $('pile').className = 'show'; return put('pile', '<div class="upk">' + sorted(V.kittyUp).map(c => card(c)).join('') + '</div><p>' + (V.turn === V.you ? 'Yerden sana gelenler' : esc(nm(V.turn)) + ' yerden bunları aldı') + '</p>'); } // gömmelide herkes görür
    const kit = V.kittyN || 0; $('pile').className = kit ? 'kit' : ''; // üçlü oyunlarda ortadaki 4 kapalı kart
    if (mode() !== 'pisti') return put('pile', '<i class="back"></i>'.repeat(kit));
    const L = V.pile, tilt = c => `--r:${c * 37 % 23 - 11}deg;--x:${c * 17 % 13 - 6}%;--y:${c * 29 % 11 - 5}%`;
    const down = Array.from({ length: V.downN }, (_, i) => `<i class="back" style="--r:${i * 14 - 16}deg;--x:${i * 9 - 12}%;--y:0%"></i>`).join('');
    const up = L.slice(-6).map((p, i, a) => `<i class="${p.shut ? 'back' : ''} ${i === a.length - 1 && p.s >= 0 && !V.claim && !(V.take && V.take.kind) ? 'in d' + pos(p.s) : ''}" style="${tilt(p.shut ? 9 : p.c)}">${p.shut ? '' : card(p.c)}</i>`).join('')
      + (V.claim ? `<i class="back in d${pos(V.claim.s)}" style="${tilt(9)}"></i>` : '');
    const k = L.length + V.downN, x = V.take, kind = x && x.kind;
    const say = V.claim ? `${esc(nm(V.claim.s))} kapalı attı, pişti diyor` : kind === 'ok' ? `Kabul edildi, kart kapalı kaldı` : kind === 'real' ? `Kart açıldı, gerçekten pişti` : kind === 'caught' ? `${esc(nm(x.s))} blöfü yakaladı` : x ? `${esc(nm(x.s))} ${minis(x.n)}` : minis(k);    put('pile', `<div class="heap">${down}${up}</div>${k ? `<p>${say}</p>` : ''}${V.take && V.take.bonus ? `<strong>${kind === 'caught' ? 'Blöf!' : 'Pişti!'} +${V.take.bonus}</strong>` : ''}`);
  }

  const minis = n => `<span class="minis" role="img" aria-label="${n} kart">${'<i></i>'.repeat(Math.min(n, 12))}<b>${n}</b></span>`; // yerdeki kartlar: yazı değil, küçük kartlar
  const talks = x => !!voice && !!x && !!x.cid && voice.talking(x.cid);
  const micCls = () => !voice || !voice.on ? 'out' : voice.mute || voice.listenOnly ? 'muted' : 'live';
  // Koltukta oturmadığı hâlde seste olanlar: kim dinliyor, herkes bilsin.
  const ears = () => !voice ? [] : Object.keys(voice.peers).filter(c => !V.players.some(x => x && x.cid === c)).map(c => ({ cid: c, name: esc((V.watchers.find(w => w.cid === c) || { name: 'Tanınmayan biri' }).name) }));
  function levels() { // konuşanın adı parlar
    if (V && onTable() && ears().length) render();
    if (V && onTable()) V.players.forEach((x, s) => { const el = $('p' + pos(s)); if (el) el.classList.toggle('talk', talks(x)); });
  }
  const low = () => V.you < 0 && V.open >= 0 && pos(V.open) === 0 && V.openHand.length > 0; // izleyicide alttaki koltuğun açık eli altta durur

  // Kozcunun ortağının yere açtığı el: herkes görür, kartlarını kozcu oynar. Kart, açanın önünde durur: karşıdaysa üstte, yandaysa o yanda.
  function openHand() {
    const s = V.open, side = s >= 0 && pos(s) % 2 === 1, on = s >= 0 && !side && s !== V.you && V.openHand.length > 0 && !low(), el = $('open');
    if (side) {
      const all = sorted(V.openHand), k = innerWidth > innerHeight && innerHeight <= 520 ? all.length > 10 ? 3 : all.length > 5 ? 2 : 1 : 1, h = Math.ceil(all.length / k);
      put('side', [0, 1, 2].map(i => all.slice(i * h, i * h + h)).filter(l => l.length).map(l => `<div class="col">${l.map(c => `<div class="sc" data-c="${c}" role="img" aria-label="${cname(c)}">${card(c)}</div>`).join('')}</div>`).join(''));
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

  // Elden kart ayırma: gömmede 4, 3-5-8 takasında 1. Sıra bende değilse 0.
  const need = () => V.you < 0 || V.turn !== V.you ? 0 : V.phase === 'bury' ? 4 : V.phase === 'give' ? 1 : 0;
  function swapNote(x) {
    const c = cname(x.c), r = cname(x.r);
    if (x.f === V.you) return `${nm(x.t)}: ${x.fail ? `${c} geçilemedi, başka kart seç` : x.all ? `hiçbir kartın geçilemedi; ${c} verdin, en yükseği ${r} geldi` : `${c} verdin, ${r} aldın`}`;
    return `${nm(x.f)}: ${x.fail ? `${c} uzattı, geçemedin` : x.all ? `hiçbir kartını geçemedin; ${c} verdi, en yükseğin ${r} gitti` : `${c} verdi, ${r} aldı`}`;
  }  function middle() {
    const mine = V.turn === V.you && V.you >= 0, n = NP(), who = esc(nm(V.turn)), log = V.swapLog && ['give', 'trump'].includes(V.phase) ? V.swapLog.filter((x, i, a) => !x.fail || i === a.length - 1).map(x => `<p class="note">${esc(swapNote(x))}</p>`).join('') : ''; let h = '';
    if (V.phase === 'bid' && mine) {
      const f = V.high ? V.high.n + 1 : E.MIN_BID, top = n === 4 ? 13 : 16, said = [1, 2, 3].slice(0, n - 1).map(i => (V.you + i) % n).filter(s => V.bids[s] !== null).map(s => `${tm(s) === 'us' ? 'Ortağın' : esc(nm(s))}: ${V.bids[s] || 'Pas'}`).join(' · ')
        || (V.you === E.next(V.dealer, n) ? `İlk söz sende. Kimse girmezse ${E.MIN_BID - 1} ile sana kalır.` : '');
      const b = []; for (let i = f; i <= top; i++) b.push(`<button data-do="bid" data-n="${i}">${i}</button>`);
      h = `<div class="ask bids"><h2>${n === 4 ? 'Kaç el alırız?' : 'Kaç el alırsın?'}</h2>${said ? `<p class="note">${said}</p>` : ''}<div class="nums" style="--n:${b.length === 6 ? 3 : Math.min(5, b.length)}">${b.join('')}</div><button data-do="bid" data-n="0">Pas</button></div>`;
    } else if (V.phase === 'trump' && mine) {
      h = `<div class="ask"><h2>Koz ne olsun?</h2><p class="note">${mode() === 'u358' ? 'Bu el 8 almalısın' : V.forced ? `Herkes pas dedi, ${V.high.n} ile sana kaldı` : `İhale ${V.high.n} ile sende`}</p>${log}<div class="suits">${[0, 1, 2, 3].map(s => `<button data-do="trump" data-n="${s}" aria-label="${SUIT[s]}">${ico(s)}</button>`).join('')}</div></div>`;
    } else if (need()) {
      const k = need(), g = V.phase === 'bury', own = g ? 0 : V.swaps.filter(x => x.f === V.you).length, t = g ? '' : esc(nm(V.swaps[0].t));
      h = `<div class="ask"><h2>${g ? '4 kart göm' : `${t} için 1 kart seç`}</h2><p class="note">${g ? 'Elinden ayır; yerlerine ortadaki 4 kapalı kart gelecek.' : `Geçen el fazla aldın${own > 1 ? `, ${own} kart vereceksin` : ''}. Verdiğin renkten en büyüğünü sana verir; geçemezse başka kart denersin.`}</p>${log}<button class="go" data-do="pick" ${picks.length === k ? '' : 'disabled'}>${g ? `Göm (${picks.length}/4)` : 'Ver'}</button></div>`;
    } else if (V.phase === 'claim') {
      if (mine) { const b = E.rank(V.pile[0].c) === 9 ? 20 : 10; h = `<div class="ask claim"><h2>Blöf mü?</h2><div class="cl">${card(V.pile[0].c)}<p class="note">${esc(nm(V.claim.s))} yerdeki bu karta kapalı attı, pişti diyor. Kabul edersen ${b} puan alır. Açtırırsan: pişti çıkarsa ${b * 2} ${n === 4 ? 'onların' : 'onun'}, blöf çıkarsa ${b * 2} ${n === 4 ? 'sizin' : 'senin'}.</p></div><div class="row"><button data-do="claim" data-n="0">Kabul et</button><button class="go" data-do="claim" data-n="1">Aç, görelim</button></div></div>`; }
      else if (V.you >= 0) h = `<div class="tell deck">${who} karar veriyor</div>`; // izleyende o yerde Otur düğmesi durur
    } else if (V.canBluff) h = `<button class="shut ${shut ? 'go' : ''}" data-do="shut" aria-pressed="${shut}">${shut ? 'Kart seç, kapalı gidecek' : 'Kapalı at'}</button>`;
    else if (V.phase === 'bid') h = `<div class="tell">${who} düşünüyor</div>`;
    else if (V.phase === 'trump') h = `<div class="tell ${log ? 'log' : ''}">${who} koz seçiyor${log}</div>`;
    else if (V.phase === 'bury') h = `<div class="tell">${who} 4 kart gömüyor</div>`;
    else if (V.phase === 'give') h = `<div class="tell ${log ? 'log' : ''}">${who}, ${V.swaps[0].t === V.you ? 'sana' : esc(nm(V.swaps[0].t)) + ' için'} kart seçiyor${log}</div>`;
    else if (mode() === 'pisti') h = V.phase === 'play' && !V.pile.length ? `<div class="tell">${mine ? 'Yer boş, kart at' : `Yer boş, ${who} atıyor`}</div>` : '';
    else if (V.phase === 'play' && !V.trick.length) h = `<div class="tell">${V.actor === V.you ? mine ? 'Sıra sende, kart çık' : 'Ortağının elinden kart çık' : esc(nm(V.actor)) + (V.turn === V.open ? V.open === V.you ? ' senin elinden çıkıyor' : ' ortağının elinden çıkıyor' : ' çıkıyor')}</div>`;
    put('mid', h);
  }

  function hand() {
    if (V.you >= 0) return put('hand', lines(V.hand, V.you));
    put('hand', seeBar() + (low() ? lines(V.openHand, V.open) : V.see >= 0 ? lines(V.seeHand, V.see) : seeNote()));
  }
  // Yancının düğmeleri: kimin eline bakacağını seçer, basılı olana yeniden dokununca bırakır.
  const seeNote = () => `<p class="note see0">${V.see === undefined ? 'Masayı izliyorsun.' : 'Yancısın: eline bakmak istediğin oyuncuya dokun.'} Bot oturan ya da bağlantısı kopan koltuğa da oturabilirsin.</p>`;
  const seeBar = () => V.see === undefined ? '' : `<div class="see" role="group" aria-label="Kimin eline bakacaksın">${V.players.map((x, s) => `<button data-do="see" data-n="${s}" aria-pressed="${V.see === s}">${esc(x.name)}</button>`).join('')}${V.see >= 0 && (V.players[V.see].bot || !V.players[V.see].on) ? `<button class="go" data-do="sit" data-n="${V.see}">Otur</button>` : ''}</div>`;
  // Diziliş hep aynı: maça, kupa, sinek, karo; büyükten küçüğe. Koz seçilince de değişmez.
  const sorted = list => list.slice().sort((a, b) => E.suit(a) - E.suit(b) || b - a);
  function lines(list, seat) { // bir elin kart sıraları; seat: elin sahibi
    const cards = sorted(list);
    const wide = innerWidth > 640 || innerWidth > innerHeight, half = !wide && cards.length > 7 ? Math.ceil(cards.length / 2) : cards.length;
    const mine = V.phase === 'play' && V.actor === V.you && V.turn === seat, pick = V.you >= 0 && (seat === V.you || V.you === V.declarer);
    const dead = V.dead && seat === V.you ? V.dead : []; // takasta geçilemediği belli olanlar
    const fresh = V.got && V.phase === 'play' && !V.trick.length && V.won.every(w => !w) ? V.got : []; // yerden gelen kartlar ilk kart çıkana kadar işaretli
    const fan = (i, n) => { const a = (i - (n - 1) / 2) * Math.min(2, 13 / n); return `style="--a:${a.toFixed(2)}deg;--y:${(a * a * .0035).toFixed(3)}"`; }; // yelpaze: kenardakiler eğik ve biraz aşağıda
    const one = (c, i, l) => {
      const ok = mine && V.legal.includes(c), up = c === sel || picks.includes(c);
      if (!pick) return `<div class="hold" data-c="${c}" ${fan(i, l.length)} role="img" aria-label="${cname(c)}">${card(c)}</div>`;
      return `<button class="hold ${mine ? ok ? 'yes' : 'no' : dead.includes(c) ? 'no' : ''} ${c === sent ? 'sent' : up ? 'up' : ''} ${fresh.includes(c) ? 'new' : ''}" ${fan(i, l.length)} data-do="card" data-n="${c}" data-c="${c}" aria-label="${cname(c)}" ${mine && !ok ? 'aria-disabled="true"' : ''}${up ? ' aria-pressed="true"' : ''}>${card(c)}</button>`;
    };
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
    const auto = t => `<p class="auto">${t}<i data-tk="${dead.tk}" style="animation-duration:${dead.ms || 1}ms!important"></i></p>`; // kimsenin dokunması gerekmez
    if (sheet === 'menu') h = `<h2>Menü</h2>${solo ? '' : `<p>Oda kodu: <b>${room.code}</b></p><button data-do="share">Linki gönder</button>`}
      <button data-do="score">Skor tablosu</button><button data-do="rules">Kurallar</button><button data-do="ist">İstatistikler</button>
      ${V && mode() === 'okey' ? '' : tapOpt()}<button data-do="mute" aria-pressed="${pref.mute}">Ses ve titreşim: ${pref.mute ? 'kapalı' : 'açık'}</button>
      ${voice && voice.on ? '<button data-do="mic-off">Sesli sohbetten çık</button>' : ''}${!solo && V && V.admin ? '<button data-do="ask-end">Oyunu bitir, masaya dön</button>' : ''}<button data-do="ask-leave">Masadan kalk</button>${close}`;
    else if (sheet === 'ask-leave') h = `<h2>Masadan kalkıyor musun?</h2><p>${solo ? 'Antrenman biter.' : V && V.phase !== 'lobby' ? 'Yerine bot oturur. Linkten geri gelip yerine yeniden oturabilirsin.' : 'Koltuğun boşalır.'}</p><button class="go" data-do="leave">Masadan kalk</button><button data-do="close">Kal</button>`;
    else if (sheet === 'ask-end') h = '<h2>Oyun bitsin mi?</h2><p>Skor silinir, herkes oda ekranına döner.</p><button class="go" data-do="lobby">Oyunu bitir</button><button data-do="close">Devam et</button>';
    else if (sheet === 'say') h = `<h2>Laf at</h2><div class="says">${PHRASES.map((p, i) => `<button data-do="phrase" data-n="${i}">${p}</button>`).join('')}</div><form class="row" id="sayf"><input id="sayt" maxlength="80" placeholder="Kendin yaz" aria-label="Mesaj"><button class="fit us">Gönder</button></form>${close}`;
    else if (sheet === 'rules') h = rules() + close;
    else if (sheet === 'ist') h = istSheet() + close;
    else if (sheet === 'istp') h = istPerson() + '<button data-do="ist">Geri</button>';
    else if (sheet === 'score') h = `<h2>Skor</h2>${mode() === 'pisti' && V.cards && !ENDS[V.phase] ? `<p>Bu elde toplanan kart: ${order().map(t => `${esc(label(t))} <b>${V.cards[t]}</b>`).join(', ')}</p>` : ''}${scoreTable()}${close}`;
    else if (sheet === 'hand' && V.result) h = result() + auto('Sonraki el dağıtılıyor') + '<button class="quiet" data-do="score">Skor tablosu</button>';
    else if (sheet === 'part' && V.result) h = `<h2>${'Partiyi ' + esc(label(V.winner)) + ' aldı'}</h2>${partLine()}<p>${V.goal === E.base(V.cfg) ? `Sıradaki parti ${V.goal} puana. Skor sıfırdan başlar.` : NP() === 3 ? `${V.parts.every(p => p === 1) ? 'Üç oyuncunun da' : 'İki oyuncunun'} birer partisi var, sıradaki parti ${V.goal} puana.` : `Durum 1-1. Son partiyi ${V.goal} puana ulaşan alır, maç da biter.`}</p>${result()}${auto('Sonraki parti başlıyor')}<button class="quiet" data-do="score">Skor tablosu</button>`;
    else if (sheet === 'end' && V.result) {
      const won = V.you >= 0 && V.winner === sd(V.you), t4 = NP() === 4 && !alone();
      h = `<h2>${V.you < 0 ? esc(label(V.winner)) + ' kazandı' : won ? t4 ? 'Kazandık, çaylar onlardan!' : 'Kazandın, çaylar onlardan!' : t4 ? 'Kaybettik, çaylar bizden' : `${esc(label(V.winner))} kazandı, çaylar senden`}</h2>${partLine()}${result()}${scoreTable(true)}${solo ? '<button class="go" data-do="again">Yeniden oyna</button>' : V.you >= 0 || V.admin ? '<button class="go" data-do="lobby">Masaya dön, yeni oyun</button>' : ''}<button class="quiet" data-do="ist">İstatistikler</button><button data-do="ask-leave">Masadan kalk</button>`;
    }
    h = h ? `<div class="veil"><div class="sheet" role="dialog" aria-modal="true">${h}</div></div>` : '';
    if (html.sheet === h) return;
    const top = $('sheet').querySelector('.sheet')?.scrollTop || 0;
    if (sheet === 'say' && $('sayt') && h.includes('id="sayt"')) return; // yazarken bozma
    html.sheet = h; $('sheet').innerHTML = h; const n = $('sheet').querySelector('.sheet'); if (n) { n.scrollTop = top; runBar(n.querySelector('.auto i')); }
  }
  /* ---- istatistik ---- */
  const pct = (w, g) => g ? '%' + Math.round(100 * w / g) : '–', day = t => { const d = new Date(t), z = x => String(x).padStart(2, '0'); return `${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  function istSheet() {
    const M = ist.modes(); if (!M.includes(istMode)) istMode = ''; const L = ist.all().filter(r => !istMode || r.m === istMode).sort((a, b) => b.e - a.e), T = ist.table(istMode), bid = istMode === 'esli' || istMode === 'gomme', half = L.filter(r => r.half).length;
    if (!L.length) return '<h2>İstatistikler</h2><p>Henüz kayıtlı oyun yok. En az iki kişinin birlikte oynadığı her oyun bitince buraya yazılır.</p>';
    const team = (r, sd) => r.p.filter((_, i) => Ist.side(r, i) === sd).map(x => esc(x.n)).join(' + ');
    return `<h2>İstatistikler</h2>${M.length > 1 ? `<div class="seg ist" role="group" aria-label="Hangi oyun">${['', ...M].map(m => `<button data-do="istm" data-m="${m}" aria-pressed="${m === istMode}">${m ? GAMES[m].name : 'Hepsi'}</button>`).join('')}</div>` : ''}
      <table class="istt"><thead><tr><th>Oyuncu</th><th>Oyun</th><th>Kazandı</th><th>Oran</th>${bid ? '<th>İhale</th>' : ''}</tr></thead><tbody>${T.map(o => `<tr><td><button class="lnk" data-do="istp" data-k="${esc(o.k)}">${esc(o.n)}</button></td><td>${o.g}</td><td>${o.w}</td><td>${pct(o.w, o.g)}</td>${bid ? `<td>${o.made}/${o.bid}</td>` : ''}</tr>`).join('')}</tbody></table>
      ${bid ? '<p class="note">İhale: tutan / aldığı.</p>' : ''}<h3>Son oyunlar</h3><ul class="games">${L.slice(0, 15).map(r => `<li><small>${day(r.e)}, ${GAMES[r.m].name}${r.half ? ', yarım kaldı' : ''}</small>${r.sc.map((x, sd) => `<span class="${r.w === sd ? 'win' : ''}">${team(r, sd)} <b>${sgn(x)}</b></span>`).join('')}</li>`).join('')}</ul>
      <button class="us" data-do="csv" data-k="oyun">Excel dosyası: oyunlar</button><button data-do="csv" data-k="el">Excel dosyası: el el</button>
      <p class="note">${half ? `Yarım kalan ${half} oyun kazanma oranına katılmaz. ` : ''}Aynı adı yazan tek kişi sayılır, hep aynı adı kullanın. Kayıtlar masadakilerin telefonlarında durur; eksik olanlar aynı odaya girince tamamlanır.</p>`;
  }
  function istPerson() {
    const o = ist.table('').find(x => x.k === istWho); if (!o) return '<h2>İstatistikler</h2><p>Kayıt yok.</p>';
    const rows = (t, L) => L.length ? `<table class="istt"><thead><tr><th>${t}</th><th>Oyun</th><th>Kazandı</th><th>Oran</th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(x.n)}</td><td>${x.g}</td><td>${x.w}</td><td>${pct(x.w, x.g)}</td></tr>`).join('')}</tbody></table>` : '';
    return `<h2>${esc(o.n)}</h2><p>${o.g} oyun, ${o.w} galibiyet (${pct(o.w, o.g)})${o.half ? `, ${o.half} yarım` : ''}</p>${rows('Oyun', Object.keys(o.by).filter(m => o.by[m].g).map(m => ({ n: GAMES[m].name, ...o.by[m] })))}${rows('Eşi', [...o.mate.values()].sort((a, b) => b.g - a.g))}
      ${o.bid ? `<p>İhale: ${o.bid} kez aldı, ${o.made} kez tutturdu (${pct(o.made, o.bid)}). Ortalama ${(o.sum / o.bid).toFixed(1).replace('.', ',')}.</p>` : ''}${o.pis ? `<p>Pişti: takımıyla ${o.pis}.</p>` : ''}`;
  }
  async function saveCsv(kind) { // telefonda paylaş penceresi (Dosyalar, WhatsApp), bilgisayarda indirme
    const d = new Date(), name = `batak-${kind === 'el' ? 'eller' : 'oyunlar'}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`, f = new File([ist.csv(kind)], name, { type: 'text/csv' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const okeyHead = r => r.by < 0 ? 'Taş bitti, kimse bitiremedi' : `${esc(nm(r.by))} ${[r.elden && 'elden', r.pair && 'çiftle', r.withOkey && 'okeyle'].filter(Boolean).join(', ')} bitirdi${r.m > 1 ? `, puanlar ${r.m} katı` : ''}`;
  function result() {
    const r = V.result, M = mode(), dt = V.declarer >= 0 ? sd(V.declarer) : -1;
    const seat = s => { const x = r.seats[s], pen = x.pen ? `, ceza ${x.pen}` : ''; return (s === r.by ? 'bitirdi' : x.mate ? 'eşi bitirdi' : x.open ? `${x.open === 'cift' ? 'çift açtı' : 'açtı'}, ${x.own}` : `açamadı, ${x.own}`) + pen; };
    const line = t => M === 'okey' ? (alone() ? seat(t) : [t, t + 2].map(s => `${esc(nm(s))}: ${seat(s)}`).join('<br>')) : M === 'pisti' ? `${r.cards[t]} kart${r.most === t ? ', çoğu onda: 3' : ''}<br>As, vale, ♣2, ♦10: ${r.pts[t]}<br>Pişti: ${r.pis[t].join(' + ') || 'yok'}`
      : M === 'u358' ? `${V.tgt[t]} almalıydı, ${r.tricks[t]} aldı`
        : t === dt ? `${V.high.n} dedi, ${r.tricks[t]} aldı${r.made ? '' : ', battı'}` : `${r.tricks[t]} el aldı${r.bust[t] ? ', battı' : ''}`;
    const head = V.phase !== 'handEnd' ? '' : `<h2>${M === 'okey' ? okeyHead(r) : r.bust ? r.made ? 'İhale tuttu' : 'İhale battı' : `${handNo()}. el bitti`}</h2>`;
    return `${head}<div class="res n${order().length}">${order().map(t => `<div class="${cls(t)}">${esc(label(t))}<b>${sgn(r.delta[t])}</b>${line(t)}<br>Toplam ${sgn(V.score[t])}</div>`).join('')}</div>`;
  }
  function partLine() {
    if (V.cfg.bo !== 3 || E.handCap(V.cfg)) return '';
    const o = order();
    if (o.length === 3) return `<div class="parts n3">${o.map(t => `<span class="${cls(t)}"><em>${esc(label(t))}</em><b>${V.parts[t]}</b></span>`).join('')}</div>`;
    return `<div class="parts"><span class="us">${esc(label(o[0]))}</span><b>${V.parts[o[0]]} - ${V.parts[o[1]]}</b><span class="them">${esc(label(o[1]))}</span></div>`;
  }
  function scoreTable(bare) {
    const o = order(), M = mode(), cap = E.handCap(V.cfg), b3 = V.cfg.bo === 3 && !cap, who = NP() === 4 && !alone() ? 'takım' : 'oyuncu';
    const log = b3 && V.partLog.length ? (bare ? '' : partLine()) + V.partLog.map((p, i) => `<p class="note">${i + 1}. parti: ${o.map(t => sgn(p.score[t])).join(' / ')}</p>`).join('') : '';
    const until = V.phase === 'partEnd' || V.phase === 'gameEnd' ? '' : cap ? `${cap} el oynanır, toplamı en ${M === 'okey' ? 'düşük' : 'yüksek'} olan kazanır.` : `${b3 ? `${V.partLog.length + 1}. parti. ` : ''}${V.goal} puana ulaşan ${who} ${b3 ? 'partiyi alır, iki parti alan maçı kazanır' : 'kazanır'}.`;
    if (!V.history || !V.history.length) return `${log}<p>${cap ? 'Henüz' : 'Bu partide henüz'} biten el yok. ${until}</p>`;
    const row = (h, i) => h.n ? `${esc(nm(h.s))} ${h.n} ${ico(h.trump)}` : `${i + 1}. el${h.tgt ? ` ${ico(h.trump)}` : ''}`;
    return `${log}<table><thead><tr><th>${V.history[0].n ? 'İhale' : 'El'}</th>${o.map(t => `<th>${esc(label(t))}</th>`).join('')}</tr></thead><tbody>${V.history.map((h, i) => `<tr><td>${row(h, i)}</td>${o.map(t => `<td>${sgn(h.delta[t])}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td>${o.map(t => `<td>${sgn(V.score[t])}</td>`).join('')}</tr></tfoot></table><p class="note">${until}</p>`;
  }
  const YANCI = 'Oturmayan yancı istediği oyuncunun eline bakabilir; kimin eline baktığı o oyuncunun adının altında yazar. Bir ele bakan, o el bitmeden başka koltuğa oturamaz.';
  const ESEC = 'Eşleri odadakiler kendileri seçer: aynı takımda duranlar karşılıklı oturur.';
  const KURA = 'Eşler oyun başlarken kurayla belirlenir: ikisi siyah ikisi kırmızı dört kapalı karttan herkes birini seçer, aynı rengi çekenler karşılıklı oturur.';
  function okeyRules(c) {
    const L = [c.eq ? 'Karşılıklı oturanlar ortaktır, puanları toplanır.' : 'Dört kişi oynar, herkes kendine.', 'Herkese 21, ilk oynayana 22 taş dağıtılır. Göstergenin bir büyüğü okeydir ve her taşın yerine geçer; sahte okey, okey olan taşın kendisidir. Gösterge 13 ise okey 1 olur.',
      'Sıra gelince ortadan bir taş çekilir ya da soldakinin attığı taş alınır, sonunda bir taş atılır. Yandan alınan taş o anda yere inmek zorundadır; açmadıysan onunla açmalısın. Kullanamazsan geri bırakıp ortadan çekebilirsin.',
      `El açmak için ya toplamı en az 101 olan seri ve gruplar ya da en az 5 çift gerekir.${c.kat ? ` Katlamalı: her açan, masadaki en yüksek açıştan en az 1 fazlasıyla (çiftte bir çift fazlasıyla) açar${c.eq ? '; ortağının açışı da seni bağlar' : ''}.` : ''}`,
      'Seri aynı renkten sıralı en az 3 taştır, 13 ten sonra 1 gelmez. Grup aynı sayının 3 ya da 4 ayrı rengidir.', 'Açtıktan sonra yeni per indirebilir, masadaki bütün serilere ve gruplara taş işleyebilirsin. Perdeki okeyin yerine gerçek taşı koyarsan okeyi alırsın.',
      'Çift açan yeni seri açamaz, ama çift indirir ve taş işler. Seri açan, masada çift açan varsa çift de indirebilir.', 'Masaya işlenebilen bir taşı ya da okeyi atmak 101 cezadır; eli bitiren taşta ceza olmaz.',
      ...(c.yrd === 0 ? ['Yardımsız masa: oyun taş dizmez, toplamı ve işlek yerleri göstermez, cezalı taş atarken uyarmaz. Yanlış açan (geçersiz per, yetmeyen toplam ya da çift) taşlarını geri alır ve her seferinde 101 ceza yazar.'] : []), 'Son taşını atan eli bitirir ve −101 yazar. Açanlar ellerinde kalan sayıların toplamını yazar (kalan okey 101, çift açan iki katı), açamayan 202 yazar.', 'Okey atarak, çiftle ya da elden (kimse açmadan, bir seferde) bitirmek bütün puanları ikişer kat yapar.',
      ...(c.eq ? ['Ortaklardan biri bitirirse takım yalnız bitiş puanını yazar.'] : []), 'Ortadaki taşlar biterse el biter, kimse −101 almaz.', `${c.oh} el oynanır, toplamı en düşük olan kazanır; başta eşitlik varsa bir el daha oynanır.`, ...(c.eq ? [c.es ? ESEC : KURA] : []), YANCI, 'Bağlantısı 30 saniye kopan oyuncunun yerine bot oynar; dönünce kaldığı yerden devam eder.'];
    return `<h2>101 okey kuralları</h2><ul>${L.map(x => `<li>${x}</li>`).join('')}</ul>`;
  }
  function rules() {
    const c = V ? V.cfg : cfgOf(pref.mode), M = c.mode, n = E.seats(c), who = n === 4 ? 'takım' : 'oyuncu', L = [];
    const tut = `İhaleyi tutan aldığı el kadar puan yazar, tutamayan ihale kadar eksi yazar.`;
    if (M === 'esli') L.push('Karşılıklı oturanlar ortaktır, elleri birlikte sayılır. Sıra sağa doğru döner.');
    if (M === 'gomme') L.push('Üç kişi oynar, herkes kendine. Herkese 16 kart dağıtılır, 4 kart ortada kapalı kalır.');
    if (M === 'u358') L.push('Üç kişi oynar, ihale yoktur. Herkese 16 kart dağıtılır, 4 kart ortada kapalı kalır.', 'Görevler saat yönünün tersine 8, 5, 3 diye dizilir ve her el aynı yönde bir kişi kayar: bu el 8 alması gereken sonraki el 3, ondan sonra 5 alır.');
    if (M === 'esli' || M === 'gomme') L.push(`İhale en az ${E.MIN_BID}. Her söz öncekinden büyük olmalı; pas diyen o el bir daha konuşamaz. İhaleyi alan kozcudur: kozu seçer ve ilk kartı çıkar.`, `İlk sözü dağıtanın yanındaki söyler. Pas der ve kimse ele girmezse ihale ${E.MIN_BID - 1} ile ona kalır; biri girerse yeniden konuşabilir.`);
    if (M === 'esli') L.push('Koz seçilince kozcunun ortağı elini yere açar. O elin kartlarını da sırası gelince kozcu oynar.');
    if (M === 'gomme') L.push('Kozcu kozu söyler, elinden 4 kart gömer, sonra ortadaki 4 kartı alır. Yerden gelen kartları herkes görür; gömülenler oyuna girmez ve gösterilmez.');
    if (M === 'u358') L.push('Kozu 8 alacak olan seçer. Elinden 4 kart gömer, sonra ortadaki 4 kartı alır ve ilk kartı çıkar.', 'Yerden gelen kartları yalnız 8 alacak olan görür.', 'Fazla el alan, sonraki el eksik kalanla her fazlası için bir takas yapar: istediği kartı verir, karşıdaki o renkten en büyük kartını verir. Daha büyüğü yoksa kart döner, başka kart denenir. Hiçbir kart geçilemezse karşıdaki elinin en yükseğini verir.', 'Eksik kalan iki kişiyse takas önce o el az alması gerekenle yapılır; fazla alan iki kişiyse önce o el az alması gereken yapar. Her 4 elden sonra gelen elde takas olmaz (5., 9., 13. el gibi).');
    if (M === 'okey') return okeyRules(c);
    if (M !== 'pisti') L.push(`Çıkılan renge uymak ve elindeyse büyütmek zorunludur${M === 'esli' ? '; ortağının kartı da geçilir' : ''}. El kozla çakıldıysa renkte büyütmek gerekmez.`, 'O renk yoksa koz çakılır; önceki kozu geçebiliyorsan geçersin. Koz da yoksa istediğini atarsın.',
      E.locked(c) ? 'Bir el kozla çakılmadan koz çıkılmaz (elinde yalnız koz varsa çıkabilirsin).' : 'Koz çakılmasını beklemeden, istenen zaman koz çekilebilir.');
    if (M === 'esli') L.push(tut, 'Rakip takım aldığı el kadar yazar; 2 elden az alırsa batar ve ihale kadar eksi yazar.', "Bir takım 13 elin hepsini alırsa karşı taraf 13'e batar: ihale kaç olursa olsun 13 eksi yazar.");
    if (M === 'gomme') L.push(tut, 'Öbür oyuncular aldığı el kadar yazar; 2 elden az alan batar ve ihale kadar eksi yazar.');
    if (M === 'u358') L.push('Herkes aldığı el ile alması gereken arasındaki farkı yazar: 5 almalıyken 7 alan +2, 4 alan −1.', `${c.hands} el oynanır, toplamı en yüksek olan kazanır; başta eşitlik varsa bir el daha oynanır.`);
    if (M === 'pisti') L.push(n === 4 ? 'Karşılıklı oturanlar ortaktır, aldıkları kartlar birlikte sayılır.' : 'İki kişi karşılıklı oynar.', 'Herkese 4 kart dağıtılır, yere 3 kapalı 1 açık kart konur. Eller bitince desteden yeniden 4 kart dağıtılır.',
      'En üstteki kartla aynı değerde kart atan yerdekilerin hepsini alır. Vale her kartı alır. İlk alan, alttaki kapalı kartları da alır ve görür.', 'Yerde tek kart varken onu eşiyle almak piştidir: 10 puan. Tek valeyi valeyle almak 20 puan. Tek kartı valeyle almak pişti sayılmaz.',
      'As ve vale 1, sinek 2 iki, karo 10 üç puandır. Kartların çoğunu toplayan 3 puan daha yazar, 26-26 ise kimse yazmaz.', 'Deste bitince yerde kalan kartlar son alanındır.');
    if (M === 'pisti' && c.bluff) L.push(`Blöf: yerde tek kart varken kartını kapalı atıp pişti diyebilirsin. Sıradaki rakip kabul ederse kart hiç açılmaz, 10 puanı ve kartları ${n === 4 ? 'takımın' : 'sen'} ${n === 4 ? 'alır' : 'alırsın'}.`, 'Rakip açtırırsa: gerçekten piştiyse 20 puan ve kartlar atanın, blöfse 20 puan açtıranın, kartlar açık olarak yerde kalır. Yerdeki kart vale ise bu puanlar iki katıdır.');
    if (M === 'pisti' && c.by) L.push(`${c.ph} el oynanır, toplamı en yüksek olan kazanır; eşitlikte bir el daha oynanır.`);
    if (!E.handCap(c)) {
      L.push(`${E.base(c)} puana ulaşan ${who} ${c.bo === 3 ? 'partiyi' : 'oyunu'} alır; birden fazlası geçtiyse yüksek olan alır, eşitlikte bir el daha oynanır.`);
      if (c.bo === 3) L.push(`İki parti alan maçı kazanır. ${n === 3 ? 'İki oyuncu birer parti alırsa sonraki parti' : 'Durum 1-1 olursa son parti'} ${E.up(E.base(c))} puana oynanır. Her parti sıfırdan başlar.`);
    }
    if (n === 4) L.push(c.es ? ESEC : KURA);
    if (M !== 'pisti') L.push('Oynanabilecek tek kart kaldıysa (mecbur kart, tek kalan renk, son kart) oyun onu kendisi oynar.');
    L.push(YANCI, 'Bağlantısı 30 saniye kopan oyuncunun yerine bot oynar; dönünce kaldığı yerden devam eder.');
    return `<h2>${GAMES[M].name} kuralları</h2><ul>${L.map(x => `<li>${x}</li>`).join('')}</ul>`;
  }

  /* ---- dokunuşlar ---- */
  const act = a => { const e = room && V && room.act(a); if (e && e !== 'stale') toast(e); return e; };
  async function share() {
    const url = location.origin + location.pathname + '#' + room.code, name = V ? GAMES[mode()].name : 'Batak', text = `${name} masası kurdum, linke dokun ve otur:`;
    if (navigator.share) { try { await navigator.share({ title: name, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link kopyalandı'); } catch { toast(url); }
  }
  function tapCard(c) {
    if (need()) { // gömülecek ya da verilecek kartı ayır
      if (!V.hand.includes(c) || sent >= 0) return;
      if (V.dead.includes(c)) return toast('Bu kart geçilemiyor, başka kart seç');
      if (picks.includes(c)) picks = picks.filter(x => x !== c); else if (need() === 1) picks = [c]; else if (picks.length < need()) picks = [...picks, c]; else return toast('4 kart seçtin, birini bırakıp değiştirebilirsin');
      middle(); return hand();
    }
    if (V.phase !== 'play' || sent >= 0) return;
    if (V.open >= 0 && V.open === V.you) return toast('Elin açık, kartlarını ortağın oynuyor');
    if (V.actor !== V.you) return;
    if (!(V.turn === V.you ? V.hand : V.openHand).includes(c)) return toast(V.turn === V.you ? 'Sıra sende, kendi elinden oyna' : 'Sıra ortağının elinde, yukarıdaki kartlardan oyna');
    if (!V.legal.includes(c)) return toast(why(c));
    if (pref.tap2 && sel !== c) { sel = c; return hands(); }
    sel = -1; sent = c; hands();
    const e = room.act({ t: shut && V.canBluff ? 'bluff' : 'play', c, tk: V.tk });
    if (e) { sent = -1; hands(); if (e !== 'stale') toast(e); }
  }
  const setSheet = s => { sheet = s; drawSheet(); };
  const say = t => { t = cleanSay(t); setSheet(null); if (!t || !room) return; room.say(t); if (!solo && V) onsay(room.me.cid, t); };
  const cleanSay = t => String(t).trim().slice(0, 80);
  const keep = c => { pref.cfgs = { ...pref.cfgs, [c.mode]: c }; pref.mode = c.mode; savePref(); };
  const DO = {
    ...okeyUI.DO,
    create: () => { if (takeName()) enter(newCode(), true); },
    solo: () => { if (takeName()) startSolo(); }, 'solo-on': () => { if (takeName()) startSolo(true); },
    fresh: () => { history.replaceState(null, '', location.pathname + location.search); screen = ''; home(); },
    again: () => { keep(V.cfg); room.stop(); sheet = null; startSolo(); },
    leave: quit, share, resume: () => { room.forceResume(); banner(); },
    ist: () => setSheet('ist'), istm: (n, d) => { istMode = d.m; drawSheet(); }, istp: (n, d) => { istWho = d.k; setSheet('istp'); }, csv: (n, d) => { saveCsv(d.k); },
    kura: n => { if (drawn >= 0) return; drawn = n; if (act({ t: 'kura', i: n })) drawn = -1; if (V && V.phase === 'kura') kura(); },
    see: n => act({ t: 'see', seat: V.see === n ? -1 : n }), stand: () => act({ t: 'stand' }), sit: n => act({ t: 'sit', seat: n }), bot: n => act({ t: 'bot', seat: n, on: true }), unbot: n => act({ t: 'bot', seat: n, on: false }),
    mode: (n, d) => {
      if (screen === 'home') { pref.mode = d.m; savePref(); document.querySelectorAll('.games button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === d.m)); return; }
      flushNums(); document.activeElement.blur();
      const c = cfgOf(d.m); if (d.m === (want.mode || mode())) return;
      want = { ...c }; if (act({ t: 'mode', cfg: c })) want = {}; else keep(c);
    },
    cfg: (n, d) => { want[d.k] = n; const e = room.act({ t: 'cfg', k: d.k, v: n }); if (e) { delete want[d.k]; const x = $('n-' + d.k); if (x) x.value = V.cfg[d.k]; return toast(e); } keep({ ...V.cfg, ...want }); },
    start: () => { flushNums(); act({ t: 'start' }); }, lobby: () => { const e = act({ t: 'lobby' }); if (e || sheet !== 'end') DO.close(); },
    bid: n => act({ t: 'bid', n }), trump: n => act({ t: 'trump', s: n }), card: tapCard, claim: n => act({ t: 'claim', see: n }), shut: () => { shut = !shut; sel = -1; middle(); hands(); },
    pick: () => { if (picks.length !== need() || !picks.length) return; act(V.phase === 'bury' ? { t: 'bury', cards: picks } : { t: 'give', c: picks[0] }); },
    phrase: n => say(PHRASES[n]),
    mic: async () => {
      if (!voice) return; const v = voice;
      if (v.on) { if (v.listenOnly) { setSheet(null); v.leave(); return toast('Sesten çıktın'); } v.setMute(!v.mute); return toast(v.mute ? 'Mikrofonun kapalı' : 'Mikrofonun açık'); }
      const e = await v.join(); if (v !== voice) return; toast(e || (v.on ? 'Sestesin, konuşabilirsin' : 'Bağlantı bekleniyor'));
    },
    'mic-off': () => { setSheet(null); if (voice) voice.leave(); toast('Sesten çıktın'); },
    tap2: n => { pref.tap2 = !!n; sel = -1; savePref(); render(); }, mute: () => { pref.mute = !pref.mute; savePref(); render(); },
    close: () => setSheet(V && ENDS[V.phase] || null),
    menu: () => setSheet('menu'), rules: () => setSheet('rules'), score: () => setSheet('score'), say: () => solo ? toast('Botlar laftan anlamaz') : setSheet('say'),
    'ask-leave': () => setSheet('ask-leave'), 'ask-end': () => setSheet('ask-end')
  };
  document.addEventListener('click', e => {
    if (e.target.classList.contains('veil')) return DO.close();
    const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
    DO[b.dataset.do](Number(b.dataset.n), b.dataset, e);
  });
  document.addEventListener('input', e => { if (e.target.classList.contains('num')) { const k = e.target.id.slice(2); clearTimeout(numT[k]); numT[k] = setTimeout(() => setNum(k), 700); } });
  document.addEventListener('focusout', e => { if (e.target.classList.contains('num')) setTimeout(() => setNum(e.target.id.slice(2), true)); });
  document.addEventListener('submit', e => { if (e.target.id === 'sayf') { e.preventDefault(); say($('sayt').value); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) DO.close(); if (e.key === 'Enter' && e.target.classList.contains('num')) e.target.blur(); });
  addEventListener('resize', () => { if (V && screen === 'table') hands(); else if (V && screen === 'okey') okeyUI.render(); });
  addEventListener('hashchange', () => { const c = cleanCode(location.hash.slice(1)); if (validCode(c) && (!room || room.code !== c)) location.reload(); });

  /* ---- açılış ---- */
  const hash = cleanCode(location.hash.slice(1)), last = store.get('last' + profile);
  if (validCode(hash)) { if (pref.name && last && last.code === hash && Date.now() - last.at < 432e5) enter(hash, false); else home(hash); }
  else home();
}
