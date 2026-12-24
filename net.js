/* Sunucusuz çok oyunculu katman.
   Mesajlar herkese açık MQTT aktarıcılarından geçer; hepsi oda kodundan türeyen anahtarla (AES-GCM) şifrelidir.
   Bir oyuncunun cihazı "masa sahibi"dir (host): oyunu yürütür, herkese yalnız kendi görebileceğini yollar (ECDH ile kişiye özel).
   Tam durumun yedeği tek bir oyuncuda (deputy) durur; host susarsa oyunu o devralır. ep (dönem) büyük olan host kazanır. */
(function (root) {
  'use strict';
  const E = root.Engine;
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://public:public@public.cloud.shiftr.io:443/mqtt'];
  const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const T = { ping: 3000, beacon: 2000, offline: 10000, hostLost: 7000, live: 9000, hold: 2500, search: 4000, retry: 1300 };
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('batak.' + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('batak.' + k, JSON.stringify(v)); return true; } catch { return false; /* dolu ya da kapalı */ } },
    del(k) { try { localStorage.removeItem('batak.' + k); } catch { /* önemsiz */ } }
  };
  const newCode = () => { let s = ''; while (s.length < 6) { const x = rnd(1)[0]; if (x < 248) s += ALPHA[x % 31]; } return s; };
  const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const validCode = s => s.length === 6 && [...s].every(c => ALPHA.includes(c));

  /* ---- kimlik: cihaz başına kalıcı anahtar çifti; cid = açık anahtarın özeti ---- */
  const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
  const cidOf = async pub => hex(await crypto.subtle.digest('SHA-256', enc.encode(pub))).slice(0, 16);
  async function identity(profile) {
    const k = 'id' + (profile || '');
    let j = store.get(k);
    if (!j || !j.d) {
      const kp = await crypto.subtle.generateKey(CURVE, true, ['deriveKey']);
      j = await crypto.subtle.exportKey('jwk', kp.privateKey);
      store.set(k, j);
    }
    const priv = await crypto.subtle.importKey('jwk', { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d, ext: true }, CURVE, false, ['deriveKey']);
    const pub = j.x + '.' + j.y;
    return { priv, pub, cid: await cidOf(pub) };
  }

  /* ---- en küçük MQTT 3.1.1 istemcisi (QoS 0) ---- */
  class Mqtt {
    constructor(url, topic, onmsg, onstate) { // herkese açık girişi olan aktarıcı: wss://ad:parola@adres
      const m = /^(wss?:\/\/)(?:([^:@/]+):([^@/]+)@)?(.+)$/.exec(url);
      Object.assign(this, { url: m[1] + m[4], login: m[2] ? [m[2], m[3]] : null, topic, onmsg, onstate, up: false, tries: 0, closed: false }); this.open();
    }
    static str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
    static packet(head, body) {
      const len = []; let n = body.length;
      do { let d = n % 128; n = n >> 7; if (n) d |= 128; len.push(d); } while (n);
      const out = new Uint8Array(1 + len.length + body.length);
      out[0] = head; out.set(len, 1); out.set(body, 1 + len.length);
      return out;
    }
    open() {
      if (this.closed) return;
      clearTimeout(this.timer);
      let ws;
      try { ws = new WebSocket(this.url, 'mqtt'); } catch { return this.retry(); }
      this.ws = ws; ws.binaryType = 'arraybuffer';
      this.buf = new Uint8Array(0); this.heard = Date.now();
      this.guard = setTimeout(() => { if (this.ws === ws && !this.up) this.drop(ws); }, 9000);
      ws.onopen = () => ws.send(Mqtt.packet(0x10, [...Mqtt.str('MQTT'), 4, this.login ? 0xC2 : 2, 0, 40, ...Mqtt.str('b' + hex(rnd(10))), ...(this.login || []).flatMap(x => Mqtt.str(x))]));
      ws.onmessage = e => { if (this.ws === ws) this.feed(new Uint8Array(e.data)); };
      ws.onclose = ws.onerror = () => this.drop(ws);
    }
    drop(ws) {
      if (this.ws !== ws) return;
      this.ws = null; clearTimeout(this.guard); clearInterval(this.beat);
      ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null;
      try { ws.close(); } catch { /* zaten kapalı */ }
      if (this.up) { this.up = false; this.onstate(); }
      this.retry();
    }
    retry() { if (!this.closed) { clearTimeout(this.timer); this.timer = setTimeout(() => this.open(), Math.min(12000, 800 * 2 ** this.tries++) * (.7 + Math.random() * .6)); } }
    kick() { this.tries = 0; if (this.ws) { const ws = this.ws; this.ws = null; clearTimeout(this.guard); clearInterval(this.beat); ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null; try { ws.close(); } catch { /* boş */ } this.up = false; this.onstate(); } this.open(); }
    close() { this.closed = true; clearTimeout(this.timer); if (this.ws) this.drop(this.ws); }
    feed(b) {
      this.heard = Date.now();
      const all = new Uint8Array(this.buf.length + b.length); all.set(this.buf); all.set(b, this.buf.length);
      let i = 0;
      for (;;) {
        let p = i + 1, len = 0, mul = 1, d;
        do { if (p >= all.length) { this.buf = all.slice(i); return; } d = all[p++]; len += (d & 127) * mul; mul *= 128; } while (d & 128 && mul < 3e8);
        if (p + len > all.length) { this.buf = all.slice(i); return; }
        this.handle(all[i], all.subarray(p, p + len)); i = p + len;
        if (i >= all.length) { this.buf = new Uint8Array(0); return; }
      }
    }
    handle(h, b) {
      const type = h >> 4;
      if (type === 2) { // CONNACK
        if (b[1] !== 0) return this.drop(this.ws);
        this.ws.send(Mqtt.packet(0x82, [0, 1, ...Mqtt.str(this.topic), 0]));
        this.beat = setInterval(() => {
          if (Date.now() - this.heard > 45000) this.drop(this.ws);
          else if (this.ws && this.ws.readyState === 1) this.ws.send(new Uint8Array([0xC0, 0]));
        }, 15000);
      } else if (type === 9) { clearTimeout(this.guard); this.up = true; this.tries = 0; this.onstate(); } // SUBACK
      else if (type === 3) { // PUBLISH
        const tl = b[0] << 8 | b[1];
        this.onmsg(b.slice(2 + tl + ((h & 6) ? 2 : 0)));
      }
    }
    send(payload) {
      if (!this.up || !this.ws || this.ws.readyState !== 1 || this.ws.bufferedAmount > 262144) return;
      const t = Mqtt.str(this.topic), body = new Uint8Array(t.length + payload.length);
      body.set(t); body.set(payload, t.length);
      this.ws.send(Mqtt.packet(0x30, body));
    }
  }

  /* ---- oda ----
     Zarf: tür(1) kime(8) kimden(8) iv(12) şifreli. tür 0: oda anahtarı, 1: iki kişiye özel anahtar. */
  class Room {
    constructor({ code, name, create, profile, cfg, onview, onstatus, onsay, onerr, brokers }) {
      Object.assign(this, { code, name, create, profile, cfg, onview, onstatus, onsay, onerr });
      this.brokers = brokers || BROKERS;
      this.iid = hex(rnd(6)); this.role = 'search'; this.ep = 0; this.host = null; // {cid, iid, pub, ep, at, dep}
      this.st = null; this.v = null; this.seen = {}; this.pubs = {}; this.keys = new Map(); this.ivs = new Set();
      this.backup = null; this.pend = []; this.sentView = {}; this.status = '';
      this.lastEcho = 0; this.wokeAt = Date.now(); this.liveSince = 0; this.lastPing = 0; this.lastBeacon = 0; this.yieldUntil = 0; this.lastKick = 0;
      this.outq = Promise.resolve();
    }
    async start() {
      const base = await crypto.subtle.importKey('raw', enc.encode(this.code), 'PBKDF2', false, ['deriveBits']);
      const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('esli-batak-v8') /* durum biçimi değişince artır: eski sürümle aynı masada buluşulmasın */, iterations: 150000 }, base, 384));
      this.key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
      this.me = await identity(this.profile);
      if (this.dead) return;
      this.saveKey = 'oda8' + (this.profile || '') + '.' + this.code;
      const sv = store.get(this.saveKey);
      this.saved = sv && Date.now() - sv.at < 864e5 && sv.st ? sv : null;
      if (!this.create && !this.saved) { // önceki sürümde kurduğu masanın linki: oyun taşınamaz ama aynı kodla yeni masa açılır
        const k = 'oda7' + (this.profile || '') + '.' + this.code, old = store.get(k);
        if (old) store.del(k);
        if (old && old.st && old.st.owner === this.me.cid && Date.now() - old.at < 864e5) this.create = true;
      }
      const topic = 'eb1/' + hex(bits.slice(32));
      this.links = this.brokers.map(u => new Mqtt(u, topic, m => this.onraw(m), () => this.onlink()));
      if (this.create) { this.st = E.newRoom(this.me.cid, this.cfg); E.join(this.st, this.me.cid, this.name, this.me.pub); this.ep = 1; this.role = 'host'; this.runHost(); this.wokeAt = -1e9; this.changed(); }
      this.lastTick = Date.now();
      this.timer = setInterval(() => this.tick(), 200);
      this.vis = () => this.onvis(); this.hide = () => this.bye(false);
      this.net = () => this.links.forEach(l => { if (!l.up) l.kick(); });
      document.addEventListener('visibilitychange', this.vis); addEventListener('pagehide', this.hide); addEventListener('online', this.net);
      this.setStatus();
    }
    stop() {
      this.dead = true; clearInterval(this.timer);
      if (this.links) { document.removeEventListener('visibilitychange', this.vis); removeEventListener('pagehide', this.hide); removeEventListener('online', this.net); const L = this.links; setTimeout(() => L.forEach(l => l.close()), 600); }
    }
    get linked() { return !!this.links && this.links.some(l => l.up); }
    live(now) { return this.linked && now - this.lastEcho < T.live; }
    onlink() { if (this.linked) { if (!this.liveSince) this.liveSince = Date.now(); this.lastPing = 0; this.lastBeacon = 0; } else this.liveSince = 0; this.setStatus(); }

    /* -- şifreli gönderim -- */
    async pair(pub) {
      if (!this.keys.has(pub)) this.keys.set(pub, (async () => {
        const [x, y] = pub.split('.');
        const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, CURVE, false, []);
        return crypto.subtle.deriveKey({ name: 'ECDH', public: k }, this.me.priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      })());
      return this.keys.get(pub);
    }
    send(msg, to, few) { // to: {cid, pub} ya da yok (herkese); few: ses parçası, birikmesin diye yalnız boş hatlardan
      const text = enc.encode(JSON.stringify(msg));
      this.outq = this.outq.then(async () => {
        const iv = rnd(12), key = to ? await this.pair(to.pub) : this.key;
        const head = new Uint8Array(17); head[0] = to ? 1 : 0;
        if (to) head.set(this.bytes(to.cid), 1);
        head.set(this.bytes(this.me.cid), 9);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, key, text));
        const out = new Uint8Array(29 + ct.length); out.set(head); out.set(iv, 17); out.set(ct, 29);
        for (const l of few ? this.links.filter(l => l.up && l.ws && l.ws.bufferedAmount < 8192) : this.links) l.send(out);
      }).catch(() => {});
    }
    bytes(h) { return Uint8Array.from(h.match(/../g), x => parseInt(x, 16)); }
    async onraw(b) {
      if (b.length < 46 || b.length > 65536 || this.dead || this.left) return;
      const iv = hex(b.subarray(17, 29));
      const from = hex(b.subarray(9, 17)), mine = from === this.me.cid;
      if (mine) this.lastEcho = Date.now();
      if (this.ivs.has(iv)) return;
      this.ivs.add(iv); if (this.ivs.size > 3000) this.ivs = new Set([...this.ivs].slice(-1500));
      const priv = b[0] === 1;
      if (priv && hex(b.subarray(1, 9)) !== this.me.cid) return;
      try {
        if (priv && !this.pubs[from]) return;
        const key = priv ? await this.pair(this.pubs[from]) : this.key;
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(17, 29), additionalData: b.slice(0, 17) }, key, b.slice(29));
        const m = JSON.parse(dec.decode(pt));
        if (m.i === this.iid) return; // kendi yankım
        if (m.pub && !this.pubs[from]) { if (typeof m.pub !== 'string' || await cidOf(m.pub) !== from) return; this.pubs[from] = m.pub; }
        if (this.dead || this.left) return;
        if (priv) this.onpriv(from, m); else this.onroom(from, m);
      } catch { /* bozuk ya da yabancı mesaj */ }
    }

    /* -- gelenler -- */
    onroom(from, m) {
      const now = Date.now();
      if (m.t === 'ping') {
        if (from !== this.me.cid) this.seen[from] = { at: now, vis: m.vis, iid: m.i };
        if (this.role === 'host') this.hostPing(from, m, now);
      } else if (m.t === 'beacon') { if (from !== this.me.cid) this.seen[from] = { at: now, vis: m.vis, iid: m.i }; this.onbeacon(from, m, now); }
      else if (m.t === 'bye') { const s = this.seen[from]; if (s && s.iid === m.i) { s.at = Math.min(s.at, now - T.offline - 1); this.checkOnline(); } }
      else if ((m.t === 'vc' || m.t === 'vd') && this.onvoice) this.onvoice(from, m);
      else if (m.t === 'ist' && this.onist && from !== this.me.cid) this.onist(from, m);
      else if (m.t === 'say' && from !== this.me.cid) this.onsay(from, String(m.x).slice(0, 80));
    }
    onbeacon(from, m, now) {
      const h = this.host;
      if (this.role === 'host') {
        if (m.ep > this.ep || (m.ep === this.ep && m.i < this.iid)) this.demote(); else { this.lastBeacon = 0; return; }
      } else if (h && h.iid !== m.i && now - h.at < T.hostLost && (m.ep < h.ep || (m.ep === h.ep && m.i > h.iid))) return;
      this.adopt(from, m, now);
      if (!this.v || m.ep !== this.v.ep || m.sv > this.v.sv) this.ping(now, 300);
    }
    adopt(cid, m, now) {
      const h = this.host;
      if (!h || h.iid !== m.i || h.ep !== m.ep) {
        this.host = { cid, iid: m.i, ep: m.ep };
        // artık host değiliz: sayfa yenilenirse eski oyun kendiliğinden canlanmasın
        const s = store.get(this.saveKey);
        if (cid !== this.me.cid && s && s.host && s.ep <= m.ep) store.set(this.saveKey, { ...s, host: false });
      }
      Object.assign(this.host, { pub: this.pubs[cid], at: now, dep: m.dep });
      this.saved = null; this.role = 'client';
      this.setStatus();
    }
    onpriv(from, m) {
      const now = Date.now();
      if (m.t === 'act') { if (this.role === 'host') this.hostAct(from, m); }
      else if (m.t === 'rtc') { if (this.onvoice) this.onvoice(from, m); }
      else if (m.t === 'ist') { if (this.onist) this.onist(from, m); }
      else if (m.t === 'err') this.onerr(String(m.x).slice(0, 80));
      else if (m.t === 'view') {
        if (this.role === 'host') return;
        const h = this.host;
        if (!h || h.iid !== m.i || h.ep !== m.ep) { if (h && now - h.at < T.hostLost && m.ep <= h.ep) return; this.adopt(from, m, now); }
        this.host.at = now;
        if (this.v && this.v.ep === m.ep && this.v.iid === m.i && m.v.sv <= this.v.sv) return;
        this.setView(m.v, m.ep, m.i, now);
      } else if (m.t === 'backup') {
        if (this.role === 'host' && m.ep < this.ep) return;
        if (this.role !== 'host' && this.host && m.ep < this.host.ep) return;
        if (!this.backup || m.ep > this.backup.ep || this.backup.iid !== m.i || m.st.sv >= this.backup.st.sv) {
          this.backup = { st: m.st, ep: m.ep, iid: m.i };
          store.set(this.saveKey, { st: m.st, ep: m.ep, at: now, host: false });
        }
        if (this.role !== 'host' && this.host && this.host.iid === m.i) this.host.dep = this.me.cid; // yedek bana geldiyse sorumlu benim, duyuruyu bekleme
        if (m.take && this.role !== 'host' && !document.hidden) this.takeover();
      }
    }
    setView(v, ep, iid, now) {
      v.ep = ep; v.iid = iid; v.at = now; this.v = v;
      this.pend = this.pend.filter(p => p.n > v.ack);
      this.onview(v); this.setStatus();
    }

    /* -- masa sahibi -- */
    online(cid) { return cid === this.me.cid || (!!this.seen[cid] && Date.now() - this.seen[cid].at < T.offline); }
    runHost() {
      this.t0 = Date.now(); // bundan önceki kopmaları sayma
      this.runner = new E.Runner(this.st, c => this.online(c), c => Math.max(this.t0, this.seen[c] ? this.seen[c].at : 0));
      this.host = { cid: this.me.cid, iid: this.iid, ep: this.ep, pub: this.me.pub, at: Date.now() };
      this.onl = ''; this.bkTo = null;
    }
    holding(now) { // uyanınca ya da bağlantı yokken oyunu ilerletme: başkası devralmış olabilir
      return now < this.yieldUntil || !this.live(now) || this.lastEcho < this.wokeAt || now - Math.max(this.wokeAt, this.echoStart || 0) < T.hold && this.wokeAt > 0;
    }
    changed() {
      this.st.sv++;
      store.set(this.saveKey, { st: this.st, ep: this.ep, at: Date.now(), host: true });
      for (const cid of Object.keys(this.st.members)) if (cid !== this.me.cid && this.online(cid)) this.sendView(cid);
      this.sendBackup(); this.localView();
    }
    localView() { const now = Date.now(), v = E.view(this.st, this.me.cid, c => this.online(c)); v.left = this.runner.left(now); this.setView(structuredClone(v), this.ep, this.iid, now); }
    sendView(cid) {
      const pub = this.pubs[cid] || this.st.members[cid].pub, now = Date.now();
      this.pubs[cid] = pub; this.sentView[cid] = now;
      const v = E.view(this.st, cid, c => this.online(c)); v.left = this.runner.left(now);
      this.send({ t: 'view', i: this.iid, ep: this.ep, v }, { cid, pub });
    }
    deputy() {
      const on = c => c && c !== this.me.cid && this.st.members[c] && this.online(c), good = c => on(c) && this.seen[c].vis;
      if (good(this.dep)) return this.dep;
      const all = [...this.st.players.filter(p => p && !p.bot).map(p => p.cid), ...Object.keys(this.st.members)];
      return this.dep = all.find(good) || (on(this.dep) ? this.dep : all.find(on)) || null; // ekranı açık olan yoksa arka plandaki
    }
    sendBackup(take) {
      const d = this.bkTo = this.deputy();
      if (d) this.send({ t: 'backup', i: this.iid, ep: this.ep, st: this.st, take: take ? 1 : 0 }, { cid: d, pub: this.pubs[d] });
      return d;
    }
    hostPing(from, m, now) {
      if (from === this.me.cid) { // aynı cihazda ikinci sekme: gizli kalan sekme oyunu görünene devreder
        if (document.hidden && m.vis && !this.holding(now)) { this.send({ t: 'backup', i: this.iid, ep: this.ep, st: this.st, take: 1 }, { cid: from, pub: this.me.pub }); this.yieldUntil = now + 6000; }
        return;
      }
      const name = cleanName(m.name) || 'Oyuncu';
      if (!this.st.members[from] && Object.keys(this.st.members).length >= 16) return;
      if (E.join(this.st, from, name, this.pubs[from])) { this.onl = this.onlKey(); this.changed(); return; }
      this.checkOnline();
      if (this.deputy() !== this.bkTo) this.sendBackup(); // yedeği tutacak kişi değişti: hemen eline geçsin, yoksa kopunca kimse devralamaz
      if ((m.ep !== this.ep || m.sv !== this.st.sv) && now - (this.sentView[from] || 0) > 500) this.sendView(from);
      if (from === this.deputy() && m.bk !== this.ep + '.' + this.st.sv && now - (this.sentBk || 0) > 1000) { this.sentBk = now; this.sendBackup(); }
    }
    hostAct(from, m) {
      if (this.holding(Date.now()) || !this.st.members[from] || !Number.isSafeInteger(m.n)) return;
      if (m.n <= (this.st.acks[from] || 0)) return;
      const err = E.act(this.st, from, m.a, c => this.online(c));
      this.st.acks[from] = m.n;
      if (err && err !== 'stale') this.send({ t: 'err', i: this.iid, x: err }, { cid: from, pub: this.pubs[from] });
      const gone = !this.st.members[from];
      if (gone) delete this.seen[from];
      this.changed();
    }
    onlKey() { return Object.keys(this.st.members).filter(c => this.online(c)).join(); }
    checkOnline() { if (this.role !== 'host' || !this.st) return; const k = this.onlKey(); if (k !== this.onl) { this.onl = k; this.changed(); } }
    takeover() {
      if (!this.backup || this.role === 'host') return;
      this.st = this.backup.st; this.ep = Math.max(this.backup.ep, this.host ? this.host.ep : 0) + 1;
      this.becomeHost();
    }
    resume() { // arayüzden: kayıtlı oyunu bu cihazdan sürdür
      if (!this.saved) return;
      this.st = this.saved.st; this.ep = this.saved.ep + 1; this.saved = null;
      this.becomeHost();
    }
    becomeHost() {
      this.role = 'host'; this.dep = null; this.wokeAt = -1e9; this.yieldUntil = 0; this.lastBeacon = 0;
      for (const c in this.st.members) { this.pubs[c] = this.pubs[c] || this.st.members[c].pub; }
      this.st.sv += 5; this.runHost();
      if (!this.st.members[this.me.cid]) E.join(this.st, this.me.cid, this.name, this.me.pub);
      this.beacon(Date.now()); this.changed();
      const p = this.pend; this.pend = []; p.forEach(x => this.act(x.a));
    }
    demote() { this.role = 'client'; this.st = null; this.runner = null; this.host = null; this.v = this.v && { ...this.v, sv: -1 }; }

    /* -- herkes -- */
    act(a) {
      a = { ...a }; if (E.MOVES.includes(a.t) && a.tk === undefined) a.tk = this.v.tk;
      if (this.role === 'host') {
        if (this.holding(Date.now())) return 'Bağlantı bekleniyor';
        const err = E.act(this.st, this.me.cid, a, c => this.online(c)); if (!err) this.changed(); return err;
      }
      const n = this.lastN = Math.max((this.lastN || 0) + 1, Date.now());
      this.pend.push({ n, a, at: 0 }); this.tick();
    }
    say(x) { this.send({ t: 'say', i: this.iid, x }); }
    ping(now, min) {
      if (now - this.lastPing < (min || 0)) return;
      this.lastPing = now;
      this.send({ t: 'ping', i: this.iid, name: this.name, pub: this.me.pub, vis: !document.hidden, ep: this.v ? this.v.ep : 0, sv: this.v ? this.v.sv : 0, bk: this.backup ? this.backup.ep + '.' + this.backup.st.sv : '' });
    }
    beacon(now) { this.lastBeacon = now; this.send({ t: 'beacon', i: this.iid, pub: this.me.pub, ep: this.ep, sv: this.st.sv, dep: this.deputy(), vis: !document.hidden }); }
    tick() {
      const now = Date.now(), gap = now - this.lastTick; this.lastTick = now;
      if (this.dead || this.left) return;
      if (gap > 5000) { // telefon uyumuş
        this.wokeAt = now; this.echoStart = 0; if (gap > 12000) this.links.forEach(l => l.kick());
        if (this.role === 'host' && this.yieldUntil) { // devrettikten sonra uyuduk: yeni hostu ara, yoksa kullanıcı isterse sürdürür
          const st = this.st, ep = this.ep;
          this.demote(); this.role = 'search'; this.backup = null; this.yieldUntil = 0; this.saved = { st, ep, at: now, host: false };
        }
      } else if (this.yieldUntil && now > this.yieldUntil) this.yieldUntil = 0;
      // ağ değişince soket açık görünüp ölü kalabilir: yankı gelmiyorsa yeniden bağlan
      if (this.linked && now - Math.max(this.lastEcho, this.liveSince, this.lastKick) > 10000) { this.lastKick = now; this.links.forEach(l => { if (l.up) l.kick(); }); }
      if (this.lastEcho > this.wokeAt && !this.echoStart) this.echoStart = now;
      if (!this.live(now)) { if (this.echoStart) this.wokeAt = now; this.echoStart = 0; }
      if (this.role === 'host') {
        if (now >= this.yieldUntil && now - this.lastBeacon > T.beacon) this.beacon(now);
        if (this.holding(now)) { this.t0 = now; this.runner.since = now; } // kopukken geçen süre kimsenin hanesine yazılmaz
        else { this.checkOnline(); if (this.runner.step(now)) this.changed(); }
      } else {
        if (now - this.lastPing > T.ping) this.ping(now);
        if (this.host && this.host.cid === this.me.cid && !this.host.dep && this.live(now) && now - this.host.at > T.hostLost && !document.hidden) { // bu cihazdaki öbür sekme kapanmış
          const s = store.get(this.saveKey);
          if (s && s.st && s.host) { this.saved = s; this.host = null; this.role = 'search'; }
        }
        const h = this.host;
        if (h && this.live(now) && now - h.at > T.hostLost && this.lastEcho > h.at + 3500 && h.at > this.wokeAt && h.dep === this.me.cid && this.backup && this.backup.ep === h.ep && !document.hidden) this.takeover();
        // Sayfayı yenileyen masa sahibi: başka host yoksa kaldığı yerden sürdürür
        else if (this.role === 'search' && this.saved && this.saved.host && this.echoStart && now - this.echoStart > T.search) this.resume();
        else if (h && h.pub) for (const p of this.pend) if (now - p.at > T.retry) { p.at = now; this.send({ t: 'act', i: this.iid, n: p.n, a: p.a }, h); }
      }
      this.setStatus();
    }
    setStatus() {
      const now = Date.now(); let s;
      if (!this.linked) s = 'offline';
      else if (this.role === 'host') s = this.holding(now) ? 'offline' : 'ok';
      else if (!this.host) s = this.echoStart && now - this.echoStart > 7000 ? 'nohost' : 'searching';
      else s = now - this.host.at > T.hostLost ? 'hostlost' : this.v ? 'ok' : 'searching';
      if (s !== this.status) { this.status = s; this.onstatus(s); }
    }
    get canResume() { // eski yedekle oyunu geri sarma: host biliniyorsa yalnız onun yedeği sürdürebilir
      if (this.role === 'host') return false;
      return this.host ? !!this.backup && this.backup.ep === this.host.ep && this.host.dep === this.me.cid : !!(this.saved || this.backup);
    }
    forceResume() { if (this.backup) this.takeover(); else this.resume(); }
    onvis() {
      const now = Date.now();
      if (document.hidden) {
        if (this.role !== 'host') this.ping(now);
        else if (!this.holding(now)) {
          const d = this.sendBackup(true);
          if (d && this.seen[d].vis) { this.yieldUntil = now + 6000; store.set(this.saveKey, { st: this.st, ep: this.ep, at: now, host: false }); }
        }
      } else { this.links.forEach(l => { if (!l.up) l.kick(); }); this.lastPing = 0; this.lastBeacon = 0; this.tick(); }
    }
    bye() { this.send({ t: 'bye', i: this.iid }); }
    leave() { // masadan bilerek kalk
      this.left = true;
      if (this.role === 'host') {
        E.act(this.st, this.me.cid, { t: 'leave' }, c => this.online(c)); this.st.sv++;
        this.sendBackup(true);
      } else if (this.host) this.send({ t: 'act', i: this.iid, n: Math.max((this.lastN || 0) + 1, Date.now()), a: { t: 'leave' } }, this.host);
      this.bye(); store.del(this.saveKey);
      this.outq.then(() => this.stop());
    }
  }
  const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14);

  /* ---- yalnız botlarla, internetsiz ---- */
  class Solo {
    constructor({ name, cfg, onview, profile, resume }) {
      this.onview = onview; this.me = { cid: 'me' }; this.key = Solo.key(profile);
      const old = resume && Solo.saved(profile);
      this.st = old || E.newRoom('me', cfg); E.join(this.st, 'me', name, '');
      this.runner = new E.Runner(this.st, () => true, () => 0);
      if (!old) E.act(this.st, 'me', { t: 'start' }, () => true);
    }
    static key(profile) { return 'solo8' + (profile || ''); }
    static saved(profile) { const s = store.get(Solo.key(profile)); return s && s.st && s.st.phase !== 'gameEnd' && Date.now() - s.at < 864e5 ? s.st : null; } // sayfa kapanırsa antrenman kaldığı yerden sürer
    start() { this.push(); this.timer = setInterval(() => { if (this.runner.step(Date.now())) this.push(); }, 200); this.onstart && this.onstart(); }
    push() { this.st.sv++; store.set(this.key, { st: this.st, at: Date.now() }); const v = structuredClone(E.view(this.st, 'me', () => true)); v.left = this.runner.left(Date.now()); v.at = Date.now(); this.v = v; this.onview(v); }
    act(a) { a = { ...a }; if (a.tk === undefined) a.tk = this.v.tk; const e = E.act(this.st, 'me', a, () => true); if (!e) this.push(); return e; }
    say() {} leave() { this.stop(); store.del(this.key); } stop() { clearInterval(this.timer); }
  }

  root.Net = { Room, Solo, store, newCode, cleanCode, validCode, cleanName, BROKERS, T };
})(self);
