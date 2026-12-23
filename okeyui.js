/* 101 okey masası: taşlar, ıstaka (dokun ya da sürükle), perler, yandan alma. app.js kurar ve çizdirir; kurallar okey.js'te. */
(function (root) {
  'use strict';
  const O = root.Okey, COLOR = ['Sarı', 'Mavi', 'Siyah', 'Kırmızı'];

  root.OkeyUI = function (C) { // C: app.js'ten gelen yardımcılar
    const { $, put, esc, toast, act, nm, pos } = C, V = () => C.view();
    let cell = [], cols = 0, rows = 0, sel = -1, warn = -1, drag = null, mute = 0, sure = false, wait = false, shown = '', tk = 0; // wait: hamle yollandı, masanın cevabı bekleniyor

    const tname = t => { const f = O.face(t, V().ok); return `${COLOR[f.c]} ${f.n}${O.wild(t, V().ok) ? ' (okey)' : t >= O.FAKE ? ' (sahte okey)' : ''}`; };
    const tile = (t, x = '') => { const f = O.face(t, V().ok); return `<i class="tl c${f.c} ${O.wild(t, V().ok) ? 'wl' : ''} ${t >= O.FAKE ? 'fk' : ''} ${x}"><b>${f.n}</b></i>`; };
    const help = () => V().cfg.yrd !== 0; // yardımsız masada oyun dizmez, saymaz, yer göstermez, cezadan önce uyarmaz
    const mineNow = ph => { const v = V(); return v.you >= 0 && v.turn === v.you && v.phase === ph; };
    const fits = (t, i) => { const r = O.fit(V().melds[i], t, V().ok); return !!r && (V().hand.length > 1 || r.back !== undefined); }; // atacak bir taş kalmalı

    /* ---- ıstaka ---- */
    function size() { // telefonda dik: 3 sıra, geniş ekranda 2 sıra
      const wide = innerWidth >= 700 || innerWidth > innerHeight, c = wide ? 18 : 11, r = wide ? 2 : 3;
      if (c === cols) return;
      const seg = cols ? segs().map(s => s.t) : []; cols = c; rows = r; cell = Array(c * r).fill(-1);
      pack(seg.filter(s => s.length > 1), seg.filter(s => s.length < 2).flat());
    }
    function segs() { // aralarında boşluk olmayan taşlar bir per sayılır
      const out = [];
      for (let r = 0; r < rows; r++) { let cur = null; for (let i = r * cols; i < (r + 1) * cols; i++) if (cell[i] >= 0) { if (!cur) out.push(cur = { at: i, t: [] }); cur.t.push(cell[i]); } else cur = null; }
      return out;
    }
    const edge = i => i % cols === 0, freeAt = i => cell[i] < 0;
    function pack(groups, rest) { // perleri boşlukla ayırarak yerleştir, kalanları boş yerlere koy
      cell = Array(cols * rows).fill(-1); const lone = rest.slice();
      for (const g of groups.slice().sort((a, b) => b.length - a.length)) {
        let at = -1;
        for (let i = 0; i < cell.length && at < 0; i++) { const e = i % cols + g.length; if (e <= cols && g.every((_, k) => freeAt(i + k)) && (edge(i) || freeAt(i - 1)) && (e === cols || freeAt(i + g.length))) at = i; }
        if (at < 0) lone.push(...g); else g.forEach((t, k) => { cell[at + k] = t; });
      }
      const near = i => !edge(i) && !freeAt(i - 1) && inG.has(i - 1) || (i + 1) % cols && !freeAt(i + 1) && inG.has(i + 1), inG = new Set(cell.map((t, i) => t >= 0 ? i : -1).filter(i => i >= 0));
      for (const t of lone) { let i = cell.findIndex((x, k) => x < 0 && !near(k)); if (i < 0) i = cell.indexOf(-1); cell[i] = t; }
    }
    function arrange(kind) {
      const v = V(), g = kind === 'cift' ? O.pairs(v.hand, v.ok) : O.best(v.hand, v.ok).groups.map(x => x.t), used = new Set(g.flat());
      pack(g, v.hand.filter(t => !used.has(t)).sort((a, b) => order(a) - order(b))); sel = -1; draw();
    }
    const order = t => { const f = O.face(t, V().ok); return O.wild(t, V().ok) ? 999 : f.c * 20 + f.n; };
    function sync() { // elden çıkanı kaldır, geleni boş bir yere koy
      const v = V(), have = new Set(v.hand); size();
      cell = cell.map(t => have.has(t) ? t : -1); const add = v.hand.filter(t => !cell.includes(t));
      if (sel >= 0 && !have.has(sel)) sel = -1;
      if (add.length > 3 && !help()) return pack([], v.hand); // yardımsız: dağıtıldığı gibi
      if (add.length > 3) { const b = O.best(v.hand, v.ok), used = new Set(b.groups.flatMap(g => g.t)); pack(b.groups.map(g => g.t), v.hand.filter(t => !used.has(t)).sort((a, b) => order(a) - order(b))); return; }
      for (const t of add) {
        let i = -1; for (let k = cell.length - 1; k >= 0 && i < 0; k--) if (freeAt(k) && (edge(k) || freeAt(k - 1)) && ((k + 1) % cols === 0 || freeAt(k + 1))) i = k;
        cell[i < 0 ? cell.lastIndexOf(-1) : i] = t;
      }
    }
    function watch() { // yancı: baktığı el her değişimde yeniden dizilir (yardımsız masada yalnız renk sırasıyla)
      const v = V(), h = v.seeHand; size(); const key = cols + ':' + h; if (key === shown) return; shown = key;
      const g = help() ? O.best(h, v.ok).groups.map(x => x.t) : [], used = new Set(g.flat());
      pack(g, h.filter(t => !used.has(t)).sort((a, b) => order(a) - order(b))); sel = -1;
    }
    function place(t, j) { // taşı j yerine koy; doluysa en yakın boşluğa doğru kaydırarak araya sok
      const from = cell.indexOf(t); if (from === j) return;
      cell[from] = -1;
      if (cell[j] >= 0) {
        const r = Math.floor(j / cols), row = Array.from({ length: cols }, (_, k) => r * cols + k).filter(freeAt).sort((a, b) => Math.abs(a - j) - Math.abs(b - j));
        if (!row.length) { cell[from] = cell[j]; cell[j] = t; return; }
        const e = row[0], d = e > j ? 1 : -1; for (let k = e; k !== j; k -= d) cell[k] = cell[k - d];
      }
      cell[j] = t;
    }
    // Istakada hazır duran perler
    function ready() {
      const v = V(), S = segs().map(s => ({ ...s, m: s.t.length === 2 ? O.asPair(s.t, v.ok) : O.meld(s.t, v.ok) })).filter(s => s.m);
      const seri = S.filter(s => s.m.k !== 'pair'), cift = S.filter(s => s.m.k === 'pair');
      return { seri, cift, sum: seri.reduce((a, s) => a + O.pts(s.m.as), 0) };
    }
    function plan(kind) { // 'Aç' ya da 'İndir' düğmesinin yollayacağı perler; olmuyorsa null
      const v = V(), r = ready(), o = v.opened[v.you], N = v.hand.length; if (o === 'cift' && kind !== 'cift') return null;
      const g = (kind === 'cift' ? r.cift : o === 'seri' && v.opened.includes('cift') ? [...r.seri, ...r.cift] : r.seri).map(s => s.m.t), val = t => O.pts((t.length === 2 ? O.asPair(t, v.ok) : O.meld(t, v.ok)).as), used = () => g.flat().length;
      if (g.length && used() >= N) { // atmak için bir taş kalmalı: uzun perin ucunu, yoksa en küçük peri elde tut
        const i = g.findIndex(t => t.length > 3);
        if (i >= 0) g[i] = g[i][g[i].length - 1] === v.taken ? g[i].slice(1) : g[i].slice(0, -1);
        else { const k = g.map((_, x) => x).filter(x => !g[x].includes(v.taken)).sort((a, b) => val(g[a]) - val(g[b]))[0]; if (k === undefined) return null; g.splice(k, 1); }
      }
      if (!g.length) return null;
      if (!o) { if (kind === 'cift' ? g.length < v.need.cift : g.reduce((a, t) => a + val(t), 0) < v.need.seri && used() !== N - 1) return null; if (v.taken >= 0 && !g.some(t => t.includes(v.taken))) return null; }
      return g;
    }
    /* ---- çizim ---- */
    const HTML = `<div class="ofelt" id="felt">${[2, 1, 3, 0].map(p => `<button class="od d${p}" id="d${p}" data-do="odisc" data-n="${p}"></button>`).join('')}${[0, 1, 2, 3].map(p => `<div id="p${p}" class="plate p${p}"></div>`).join('')}<div class="omid" id="omid"></div><div class="omelds" id="melds"></div></div><div class="octl" id="octl"></div><div class="rack" id="rack"></div>`;
    function info(s) { const v = V(), o = v.opened[s]; return `${v.players[s].n} taş${o ? o === 'cift' ? ', çift' : ', açtı' : ''}${v.pen[s] ? ` <em>+${v.pen[s]}</em>` : ''}`; }
    function render() {
      const v = V(); wait = false; if (v.tk !== tk) { sure = false; tk = v.tk; } C.top(`El<br><b>${C.handNo()}/${v.cfg.oh}</b>`); C.plates(info);
      if (v.you >= 0) { shown = ''; sync(); } else if (v.see >= 0) watch();
      draw();
    }
    function draw() { felt(); rack(); controls(); }
    function felt() {
      const v = V(), my = mineNow('play');
      for (let s = 0; s < 4; s++) {
        const p = pos(s), t = v.disc[s], el = $('d' + p), take = p === 3 && mineNow('draw') && t >= 0 && !v.noTake, drop = p === 0 && my && v.taken < 0;
        el.className = `od d${p} ${take ? 'hot' : ''} ${drop ? 'drop' : ''} ${drop && sel >= 0 ? 'hot' : ''}`; el.disabled = !take && !drop; el.setAttribute('aria-label', take ? 'Yandaki taşı al: ' + tname(t) : drop ? 'Seçili taşı at' : t >= 0 ? 'Atılan taş: ' + tname(t) : 'Boş');
        put('d' + p, `${t >= 0 ? tile(t) : ''}${take ? '<u>Al</u>' : drop ? '<u>At</u>' : ''}`);
      }
      const dr = mineNow('draw'), f = v.ok, joker = f.c * 13 + f.n - 1;
      put('omid', `<button class="odeck ${dr ? 'hot' : ''}" data-do="odraw" ${dr ? '' : 'disabled'} aria-label="Ortadan taş çek, ${v.deckN} taş kaldı"><i class="tl bk"><b>${v.deckN}</b></i><small>${dr ? 'Çek' : 'Deste'}</small></button><span>${tile(v.ind)}<small>Gösterge</small></span><span>${tile(joker)}<small>Okey</small></span>`);
      const can = help() && my && v.opened[v.you] && sel >= 0;
      put('melds', v.melds.map((m, i) => ({ m, i })).sort((a, b) => (a.m.k === 'pair') - (b.m.k === 'pair')).map(({ m, i }) => `<button class="om ${C.tm(m.s)} ${can && fits(sel, i) ? 'can' : ''}" data-do="omeld" data-n="${i}" aria-label="${esc(nm(m.s))}: ${m.t.map(tname).join(', ')}">${m.t.map((t, k) => O.wild(t, f) ? `<i class="tl c${m.as[k].c} wl"><b>${m.as[k].n}</b></i>` : tile(t)).join('')}</button>`).join('') || `<p>${v.phase === 'play' || v.phase === 'draw' ? v.turn === v.you ? dr ? 'Sıra sende: ortadan çek ya da yandakini al' : v.taken >= 0 ? 'Aldığın taşı yere indir ya da geri bırak' : 'Taş seç, sağdaki At yerine bırak' : `${esc(nm(v.turn))} oynuyor` : ''}</p>`);
    }
    function rack() {
      const v = V(); if (v.you < 0 && !(v.see >= 0)) return put('rack', C.seeNote());
      const o = v.opened[v.you < 0 ? v.see : v.you], r = ready(), good = new Set(!help() ? [] : [...(o === 'cift' ? [] : r.seri), ...(o === 'seri' && !v.opened.includes('cift') ? [] : r.cift)].flatMap(s => s.t));
      $('rack').style.setProperty('--cols', cols);
      put('rack', cell.map((t, i) => `<div class="cell" data-do="ocell" data-n="${i}">${t >= 0 ? `<button class="tb ${t === sel ? 'up' : ''} ${good.has(t) ? 'good' : ''} ${t === v.got || t === v.taken ? 'fresh' : ''}" aria-label="${tname(t)}" ${t === sel ? 'aria-pressed="true"' : ''}>${tile(t)}</button>` : ''}</div>`).join(''));
    }
    function controls() {
      const v = V(); if (v.you < 0) return put('octl', C.seeBar());
      const o = v.opened[v.you], r = ready(), my = mineNow('play'), b = (d, n, t, on, c = '') => `<button class="${c}" data-do="${d}" data-n="${n}" ${on ? '' : 'disabled'}>${t}</button>`;
      if (!help()) return put('octl', `<p>${my && v.taken >= 0 ? 'Yandan aldığın taşı yere indirmelisin' : o ? 'Elini açtın' : `Açmak için en az <b>${v.need.seri}</b> ya da <b>${v.need.cift}</b> çift`}</p><div>${my && v.taken >= 0 ? b('oback', 0, 'Geri bırak', 1) : ''}${b('oopen', 2, o ? 'İndir' : sure ? 'Emin misin? Aç' : 'El aç', my, 'go')}</div>`);
      const canLay = my && o && sel >= 0 && v.melds.some((_, i) => fits(sel, i)), S = my && plan('seri'), P = my && plan('cift');
      const say = my && v.taken >= 0 ? 'Yandan aldığın taşı yere indirmelisin' : !o ? `Seri <b>${r.sum}</b>/${v.need.seri} · Çift <b>${r.cift.length}</b>/${v.need.cift}` : `Elinde <b>${v.hand.reduce((a, t) => a + (O.wild(t, v.ok) ? 101 : O.face(t, v.ok).n), 0)}</b> puan var`;
      const go = canLay ? b('olay', 0, 'İşle', 1, 'go') : o ? b('oopen', o === 'cift' ? 1 : 0, 'İndir', o === 'cift' ? P : S, 'go') : P && !S ? b('oopen', 1, 'Çift aç', 1, 'go') : b('oopen', 0, 'El aç', S, 'go') + (P ? b('oopen', 1, 'Çift aç', 1, 'go') : '');
      put('octl', `<p>${say}</p><div>${b('oarr', 0, 'Seri diz', 1)}${b('oarr', 1, 'Çift diz', 1)}${my && v.taken >= 0 ? b('oback', 0, 'Geri bırak', 1) : ''}${go}</div>`);
    }

    /* ---- dokunuşlar ---- */
    const busy = () => Date.now() < mute; // sürüklemenin ardından gelen tıklamayı yut
    const move = a => { warn = -1; return act(a); };
    function throwTile(t) {
      const v = V(); if (wait) return; if (!mineNow('play')) return toast(mineNow('draw') ? 'Önce taş çek' : 'Sıra sende değil');
      if (v.taken >= 0) return toast('Yandan aldığın taşı yere indir ya da geri bırak');
      const why = v.hand.length < 2 ? '' : O.wild(t, v.ok) ? 'Bu okey' : O.layable(v, t) ? 'Bu taş işlek' : '';
      if (why && warn !== t && help()) { warn = t; return toast(`${why}: atarsan 101 ceza. Yine de atmak için bir daha dokun.`, 4000); }
      send({ t: 'disc', c: t }, t);
    }
    function send(a, t) { sel = -1; wait = true; if (move(a)) { wait = false; sel = t; } draw(); } // olmadıysa taş seçili kalsın
    function layTile(t, i, x) { // x: dokunulan yer; okey serinin sol yarısına bırakılırsa başa gider
      const v = V(); if (wait) return; if (!mineNow('play')) return toast(mineNow('draw') ? 'Önce taş çek' : 'Sıra sende değil'); if (!v.opened[v.you]) return toast('Taş işlemek için önce elini açmalısın'); if (!fits(t, i)) return toast(O.fit(v.melds[i], t, v.ok) ? 'Son taşını işleme, atarak bitir' : 'Bu taş oraya gitmiyor');
      const b = document.querySelector(`.om[data-n="${i}"]`).getBoundingClientRect(); send({ t: 'lay', c: t, m: i, ...(O.wild(t, v.ok) && x > 0 && x < b.left + b.width / 2 ? { lo: 1 } : {}) }, t);
    }
    const DO = {
      odraw: () => move({ t: 'draw' }),
      odisc: p => { if (busy() || wait) return; if (p === 3) return move({ t: 'take' }); if (sel < 0) return toast('Önce ıstakadan atacağın taşı seç'); throwTile(sel); },
      ocell: i => { if (busy() || wait || V().you < 0) return; const t = cell[i]; if (sel < 0 || t >= 0) { sel = t === sel ? -1 : t; if (sel >= O.FAKE) { const f = O.face(sel, V().ok); toast(`Sahte okey: yalnız ${COLOR[f.c].toLocaleLowerCase('tr')} ${f.n} yerine geçer, joker değildir`, 3500); } } else { place(sel, i); sel = -1; } warn = -1; sure = false; draw(); },
      omeld: (i, d, e) => { if (busy() || wait) return; if (sel < 0) return toast('Önce ıstakadan işleyeceğin taşı seç'); layTile(sel, i, e && e.clientX); },
      olay: () => { const i = V().melds.findIndex((_, k) => fits(sel, k)); if (i >= 0) layTile(sel, i); },
      oarr: n => arrange(n ? 'cift' : 'seri'),
      oopen: n => {
        const o = V().opened[V().you]; let g = n === 2 ? plan('seri') || plan('cift') : plan(n ? 'cift' : 'seri');
        if (n === 2 && !o) { // yardımsız: doğru mu yanlış mı söylemeden bir kez sor, yanlışsa motor ceza yazar
          if (!g) g = segs().map(s => s.t).filter(t => t.length > 1);
          if (!g.length) return toast('Önce perlerini boşlukla ayırarak diz');
          if (!sure) { sure = true; return controls(); }
        } else if (!g && n === 2) toast('Istakada indirebileceğin per yok');
        if (g) { sel = -1; sure = false; move({ t: 'open', g }); }
      },      oback: () => { sel = -1; move({ t: 'back' }); }
    };
    // Sürükleme: ıstakada yer değiştir, atma yerine ya da masadaki pere bırak
    document.addEventListener('pointerdown', e => { const c = e.target.closest && e.target.closest('#rack .cell'), t = c ? cell[Number(c.dataset.n)] : -1; if (t >= 0 && e.isPrimary !== false && V().you >= 0) drag = { t, x: e.clientX, y: e.clientY, id: e.pointerId, g: null }; });
    document.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.g) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; const el = [...document.querySelectorAll('#rack .cell')][cell.indexOf(drag.t)]; if (!el) { drag = null; return; } const g = document.createElement('div'); g.className = 'ghost'; g.style.width = el.offsetWidth + 'px'; g.innerHTML = tile(drag.t); document.body.append(g); drag.g = g; sel = drag.t; warn = warn === drag.t ? warn : -1; draw(); }
      drag.g.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -80%)`;
    });
    const drop = e => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.g) return;
      d.g.remove(); mute = Date.now() + 350; sel = -1;
      if (e.type === 'pointerup' && V() && V().hand && V().hand.includes(d.t)) {
        const el = document.elementFromPoint(e.clientX, e.clientY), at = q => el && el.closest(q), c = at('#rack .cell'), m = at('.om');
        if (c) { place(d.t, Number(c.dataset.n)); warn = -1; } else if (at('.d0')) { throwTile(d.t); if (warn === d.t) sel = d.t; } else if (m) layTile(d.t, Number(m.dataset.n), e.clientX);
      }
      if ($('rack')) draw();
    };
    document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);

    return { HTML, render, DO, reset: () => { cell = []; cols = 0; sel = warn = -1; wait = sure = false; shown = ''; }, tname };
  };
})(self);
