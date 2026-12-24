/* Oyun sonuçları ve istatistik. Sunucu yoktur: biten her oyunun kaydı masadaki bütün cihazlara yazılır.
   Aynı odada buluşan cihazlar eksik kayıtlarını birbirinden tamamlar (oda.onist). Bir kayıt yalnız o oyunun oyuncularıyla
   ya da o oyunculardan herkesle daha önce oynamış olanlarla paylaşılır.
   Kayıt: id, t/e başlangıç ve bitiş, m oyun, a herkes tek mi, half yarım mı, g kaçta biter, bo, p oyuncular {n ad, c cihaz, b bot, o kalkıp gitmiş},
   sc puan, pt parti, w kazanan taraf (-1 yok), h eller {d puanlar, q kaçıncı parti, s kozcu, n ihale, k koz, w kimin kaç el aldığı, p piştiler, b bitiren}. */
(function (root) {
  'use strict';
  const { store, cleanName } = root.Net, GAMES = root.Engine.GAMES, CAP = 3000, ROOM = 2.2e6; // en çok kayıt ve harf: oyunun kendi kaydına da yer kalsın
  const key = n => String(n).normalize('NFC').trim().toLocaleLowerCase('tr').replace(/ı/g, 'i'); // aynı adı kullanan tek kişi sayılır
  const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi, ints = (a, n, lo, hi) => Array.isArray(a) && a.length === n && a.every(x => int(x, lo, hi));
  const side = (r, s) => r.a ? s : s % 2, BID = ['esli', 'gomme'], TRICK = [...BID, 'u358'];

  // Başka cihazdan gelen kayda güvenilmez: yalnız beklenen alanlar, beklenen türde alınır.
  function clean(r) {
    if (!r || typeof r.id !== 'string' || !/^[0-9a-f]{12}$/.test(r.id) || !Object.hasOwn(GAMES, r.m) || !Array.isArray(r.p) || !int(r.p.length, 2, 4)) return null;
    const N = { esli: [4], gomme: [3], u358: [3], pisti: [2, 4], okey: [4] }[r.m]; if (!N.includes(r.p.length) || r.m !== 'okey' && !!r.a !== (N[0] === 3)) return null;
    const n = r.p.length, a = r.a ? 1 : 0, k = a ? n : 2, now = Date.now();
    if (!int(r.t, 17e11, now + 864e5) || !int(r.e, r.t, now + 864e5) || !ints(r.sc, k, -99999, 99999) || !ints(r.pt, k, 0, 9) || !int(r.w, -1, k - 1) || !Array.isArray(r.h) || !int(r.h.length, 1, 400)) return null;
    const p = r.p.map(x => x && { n: cleanName(x.n), c: typeof x.c === 'string' && /^[0-9a-f]{16}$/.test(x.c) ? x.c : '', b: x.b ? 1 : 0, o: x.o ? 1 : 0 }); if (p.some(x => !x || !x.n)) return null;
    const h = []; for (const x of r.h) {
      if (!x || !ints(x.d, k, -9999, 9999)) return null;
      const y = { d: x.d, q: int(x.q, 0, 9) ? x.q : 0 };
      if (TRICK.includes(r.m)) { if (!int(x.s, 0, n - 1) || !int(x.k, 0, 3) || !ints(x.w, n, 0, 16)) return null; y.s = x.s; y.k = x.k; y.w = x.w; if (int(x.n, 1, 16)) y.n = x.n; }
      if (r.m === 'pisti' && Array.isArray(x.p) && x.p.length === 2 && x.p.every(z => Array.isArray(z) && z.length < 60 && z.every(v => int(v, 0, 99)))) y.p = x.p;
      if (int(x.b, -1, n - 1)) y.b = x.b; h.push(y);
    }
    return { id: r.id, t: r.t, e: r.e, m: r.m, a, half: r.half ? 1 : 0, g: int(r.g, 0, 9999) ? r.g : 0, bo: r.bo === 3 ? 3 : 1, p, sc: r.sc, pt: r.pt, w: r.half ? -1 : r.w, h };
  }

  class Stats {
    constructor(profile) { this.k = 'ist' + (profile || ''); this.asked = {}; this.claim = {}; this.left = 12; }
    all() { const L = store.get(this.k); return Array.isArray(L) ? L : []; } // her seferinde diskten: öbür sekme de yazmış olabilir
    add(list) { // kalıcı olarak eklenen sayısı
      let L = this.all(); const have = new Set(L.map(r => r.id)), mine = new Set();
      for (const x of list) { const r = have.has(x && x.id) ? null : clean(x); if (r) { have.add(r.id); mine.add(r.id); L.push(r); } }
      if (!mine.size) return 0;
      L.sort((a, b) => a.t - b.t); L = L.slice(-CAP); let size = JSON.stringify(L).length;
      while (L.length > 1 && size > ROOM) size -= JSON.stringify(L.shift()).length + 1;
      while (!store.set(this.k, L)) { if (L.length < 2) return 0; L = L.slice(Math.ceil(L.length / 10)); } // yer yoksa en eskiler gider
      return L.filter(r => mine.has(r.id)).length;
    }

    /* -- cihazlar arası tamamlama: "bende bunlar var" (q) denir, eksikleri tek bir cihaz (g ile haber vererek) hattı tıkamadan yollar (r) -- */
    hello(room) { const L = this.all(), S = L.slice(-1500); room.send({ t: 'ist', i: room.iid, q: S.map(r => r.id.slice(0, 8)).join(''), f: L.length > S.length ? S[0].t : 0 }); }
    onmsg(room, from, name, m) { // name: gönderenin masadaki adı; yeni kayıt sayısını döner
      if (typeof m.g === 'string') { this.claim[m.g] = Date.now(); return 0; }
      if (Array.isArray(m.r)) { const n = this.add(m.r.slice(0, 200)); if (n && this.left > 0) { clearTimeout(this.again); this.again = setTimeout(() => { this.left--; this.hello(room); }, 5000); } return n; } // kalan varsa yine istesin
      if (typeof m.q !== 'string' || !name) return 0;
      const q = new Set(m.q.match(/.{8}/g) || []), L = this.all(), mine = new Set(L.map(r => r.id.slice(0, 8))), now = Date.now();
      if (!(now - this.asked[from] < 60000) && [...q].some(x => !mine.has(x))) { this.asked[from] = now; setTimeout(() => this.hello(room), 500 + Math.random() * 1500); } // onda bende olmayan var
      const give = L.filter(r => !q.has(r.id.slice(0, 8)) && !(r.t < m.f) && this.may(L, r, name)).reverse(); if (give.length && room.pubs[from]) setTimeout(() => this.give(room, from, give), 300 + Math.random() * 3200);
      return 0;
    }
    async give(room, cid, list) {
      if (Date.now() - this.claim[cid] < 15000) return; // başka biri yolluyor
      this.claim[cid] = Date.now(); room.send({ t: 'ist', i: room.iid, g: cid });
      const parts = [[]]; let size = 0; for (const r of list) { const z = JSON.stringify(r).length * 1.2; if (size + z > 24000 && size) { parts.push([]); size = 0; } parts[parts.length - 1].push(r); size += z; }
      for (const r of parts.slice(0, 8)) {
        for (let i = 0; i < 60 && room.links.some(l => l.up && l.ws && l.ws.bufferedAmount > 8192); i++) await new Promise(k => setTimeout(k, 250)); // oyunun mesajları öne geçsin
        if (room.dead || room.left) return; room.send({ t: 'ist', i: room.iid, r }, { cid, pub: room.pubs[cid] }); await new Promise(k => setTimeout(k, 400));
      }
    }
    may(L, r, name) {
      const who = key(name), people = x => x.p.filter(y => !y.b).map(y => key(y.n)), P = people(r); if (P.includes(who)) return true;
      if (this.mfor !== who || this.mlen !== L.length) { this.mfor = who; this.mlen = L.length; this.mates = new Set(L.map(people).filter(x => x.includes(who)).flat()); }
      return P.every(x => this.mates.has(x));
    }

    /* -- hesap -- */
    modes() { const s = new Set(this.all().map(r => r.m)); return Object.keys(GAMES).filter(m => s.has(m)); }
    table(mode) { // oyuncu başına toplamlar, çok kazanan önce
      const T = new Map();
      for (const r of this.all()) {
        if (mode && r.m !== mode) continue;
        r.p.forEach((x, i) => {
          if (x.b) return; const k = key(x.n); if (!T.has(k)) T.set(k, { k, n: x.n, g: 0, w: 0, half: 0, bid: 0, made: 0, sum: 0, el: 0, won: 0, pis: 0, by: {}, mate: new Map() });
          const o = T.get(k), sd = side(r, i), win = r.w === sd, m = o.by[r.m] = o.by[r.m] || { g: 0, w: 0 }; o.n = x.n;
          if (r.half) o.half++; else { o.g++; m.g++; if (win) { o.w++; m.w++; } if (!r.a && r.p.length === 4) { const y = r.p[(i + 2) % 4]; if (!y.b) { const z = key(y.n), e = o.mate.get(z) || { n: y.n, g: 0, w: 0 }; o.mate.set(z, e); e.n = y.n; e.g++; if (win) e.w++; } } }
          for (const h of r.h) {
            o.el++; if (h.w) o.won += h.w[i]; if (h.p) o.pis += h.p[sd].length;
            if (h.n && h.s === i) { o.bid++; o.sum += h.n; if (h.w.reduce((a, v, s) => a + (side(r, s) === sd ? v : 0), 0) >= h.n) o.made++; }
          }
        });
      }
      return [...T.values()].sort((a, b) => b.w - a.w || a.g - b.g || a.n.localeCompare(b.n, 'tr'));
    }

    /* -- Excel -- */
    csv(kind) {
      const SUIT = ['Maça', 'Kupa', 'Sinek', 'Karo'], when = t => { const d = new Date(t), z = x => String(x).padStart(2, '0'); return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`; };
      const cell = v => { let s = String(v === undefined || v === null ? '' : v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const rows = [], name = x => x.n + (x.b ? ' (bot)' : ''), team = (r, sd) => r.p.filter((_, i) => side(r, i) === sd).map(name).join(' + ');
      if (kind === 'el') {
        rows.push(['Tarih', 'Oyun no', 'Oyun', 'Parti', 'El', 'Taraf', 'Puan', 'Kozcu', 'İhale', 'Koz', 'Aldığı el', 'Bitiren']);
        for (const r of this.all()) r.h.forEach((h, e) => h.d.forEach((d, sd) => rows.push([when(r.t), r.id, GAMES[r.m].name, h.q + 1, e + 1, team(r, sd), d, h.s === undefined ? '' : name(r.p[h.s]), h.n, h.k === undefined ? '' : SUIT[h.k], h.w ? h.w.reduce((a, v, s) => a + (side(r, s) === sd ? v : 0), 0) : '', h.b >= 0 ? name(r.p[h.b]) : ''])));
      } else {
        rows.push(['Başlangıç', 'Bitiş', 'Oyun no', 'Oyun', 'Oyuncu', 'Eş', 'Rakipler', 'Sonuç', 'Puan', 'Kazandığı parti', 'Oynanan el', 'Aldığı ihale', 'Tutan ihale', 'Kendi aldığı el', 'Masadan kalktı']);
        for (const r of this.all()) r.p.forEach((x, i) => {
          if (x.b) return; const sd = side(r, i), B = r.h.filter(h => h.n && h.s === i);
          rows.push([when(r.t), when(r.e), r.id, GAMES[r.m].name, x.n, r.a || r.p.length < 4 ? '' : name(r.p[(i + 2) % 4]), r.p.filter((_, s) => side(r, s) !== sd).map(name).join(', '), r.half ? 'Yarım' : r.w === sd ? 'Kazandı' : 'Kaybetti', r.sc[sd], r.pt[sd], r.h.length,
            BID.includes(r.m) ? B.length : '', BID.includes(r.m) ? B.filter(h => h.w.reduce((a, v, s) => a + (side(r, s) === sd ? v : 0), 0) >= h.n).length : '', TRICK.includes(r.m) ? r.h.reduce((a, h) => a + h.w[i], 0) : '', x.o ? 'evet' : '']);
        });
      }
      return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
    }
  }
  root.Ist = { Stats, clean, side, key };
})(self);
