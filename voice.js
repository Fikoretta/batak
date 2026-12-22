/* Sesli sohbet.
   Önce telefonlar doğrudan bağlanır (WebRTC, ikişer ikişer). Operatör ya da modem izin vermezse o kişiye ses,
   oyunun şifreli kanalından telefon kalitesinde (8 kHz, yalnız konuşurken) gider; sonradan doğrudan bağlanınca kendiliğinden geçer.
   vc: sesteyim duyurusu, rtc: bağlantı kurma (kişiye özel), vd: aktarılan ses. */
(function (root) {
  'use strict';
  const FRAME = 800, ALIVE = 10000, MAX = 6; // 100 ms'lik parçalar; en çok 6 kişiyle konuşulur
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const WORKLET = 'ses.js?v=3', TAPS = ['pointerup', 'touchend', 'click']; // iOS dokunuşun başını değil sonunu izin sayar

  /* ---- IMA ADPCM: 16 bit sesi 4 bite indirir, her parça tek başına çözülür ---- */
  const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
  const STEP = [7]; while (STEP.length < 89) STEP.push(Math.min(32767, Math.max(STEP[STEP.length - 1] + 1, Math.round(7 * 1.1 ** STEP.length))));
  function stepper(p, i) {
    return n => {
      const s = STEP[i]; let d = s >> 3;
      if (n & 4) d += s; if (n & 2) d += s >> 1; if (n & 1) d += s >> 2;
      p = Math.max(-32768, Math.min(32767, n & 8 ? p - d : p + d)); i = Math.max(0, Math.min(88, i + IDX[n & 7]));
      return [p, i];
    };
  }
  function encode(f, i0) {
    const v = x => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
    let p = v(f[0]), i = i0; const out = new Uint8Array(3 + f.length / 2), run = stepper(p, i);
    out[0] = p >> 8 & 255; out[1] = p & 255; out[2] = i;
    for (let k = 0; k < f.length; k++) {
      const s = STEP[i]; let d = v(f[k]) - p, n = 0;
      if (d < 0) { n = 8; d = -d; }
      if (d >= s) { n |= 4; d -= s; } if (d >= s >> 1) { n |= 2; d -= s >> 1; } if (d >= s >> 2) n |= 1;
      [p, i] = run(n); out[3 + (k >> 1)] |= k & 1 ? n << 4 : n;
    }
    return [out, i];
  }
  function decode(b) {
    const run = stepper((b[0] << 8 | b[1]) << 16 >> 16, Math.min(88, b[2])), f = new Float32Array((b.length - 3) * 2);
    for (let k = 0; k < f.length; k++) f[k] = run(k & 1 ? b[3 + (k >> 1)] >> 4 : b[3 + (k >> 1)] & 15)[0] / 32768;
    return f;
  }
  const b64 = b => btoa(String.fromCharCode(...b)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const linked = p => !!p.pc && (p.pc.connectionState === 'connected' || !p.pc.connectionState && /connected|completed/.test(p.pc.iceConnectionState));

  class Voice {
    // onchange: kim seste / bağlantı değişti. onlevel: kim konuşuyor değişti.
    constructor({ room, onchange, onlevel, relayOnly }) {
      Object.assign(this, { room, onchange, onlevel, relayOnly, on: false, mute: false, listenOnly: false, peers: {}, ctx: null, stream: null, talkKey: '', meAt: 0, busy: false, idx: 0 });
      room.onvoice = (from, m) => { if (m.t === 'vc') this.onvc(from, m); else if (m.t === 'vd') this.onvd(from, m); else this.onrtc(from, m).catch(() => {}); };
      this.timer = setInterval(() => this.tick(), 100); this.n = 0;
      this.tap = () => this.unlock(); this.vis = () => { if (!document.hidden && this.on) { this.unlock(); this.announce(); } };
      for (const e of TAPS) addEventListener(e, this.tap, { passive: true }); document.addEventListener('visibilitychange', this.vis);
    }
    get me() { return this.room.me ? this.room.me.cid : ''; }
    unlock() { // iOS sesi ancak dokunuşla başlatır
      if (!this.on) return;
      if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      for (const c in this.peers) { const a = this.peers[c].audio; if (a && a.paused) a.play().catch(() => {}); }
    }

    /* -- katıl, sustur, çık -- */
    async join() { // hata varsa kullanıcıya gösterilecek metni döner
      if (this.on || this.busy || !this.me) return;
      if (!root.RTCPeerConnection || !root.AudioWorkletNode) return 'Bu tarayıcı sesli konuşmayı desteklemiyor';
      this.busy = true; let note;
      const make = () => { const c = this.ctx = new (root.AudioContext || root.webkitAudioContext)(); c.resume().catch(() => {}); return c; };
      try {
        let ctx = make(); // dokunuş anında: mikrofon verilmezse iOS sesi yalnız bununla çalar
        try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
        catch (e) { this.stream = null; note = e && e.name === 'NotFoundError' ? 'Mikrofon bulunamadı, yalnız dinliyorsun' : 'Mikrofon izni yok, yalnız dinliyorsun'; }
        if (this.gone) { this.free(); return; }
        if (this.stream) { ctx.close().catch(() => {}); ctx = make(); } // mikrofon açılınca telefonun ses hızı değişebilir
        await ctx.audioWorklet.addModule(WORKLET);
        if (this.gone) { this.free(); return; }
        if (this.stream) {
          const src = ctx.createMediaStreamSource(this.stream), low = ctx.createBiquadFilter(), mic = new AudioWorkletNode(ctx, 'mic'), nul = ctx.createGain();
          low.type = 'lowpass'; low.frequency.value = 3400; nul.gain.value = 0;
          src.connect(low).connect(mic).connect(nul).connect(ctx.destination); // susturulmuş çıkış: düğüm çalışsın diye
          mic.port.onmessage = e => this.onmic(e.data);
          this.stream.getAudioTracks()[0].onended = () => { if (this.on) { this.leave(); this.onchange('Mikrofon kapandı, sesten çıktın'); } };
        }
      } catch { this.free(); return 'Ses açılamadı'; } finally { this.busy = false; }
      this.listenOnly = !this.stream; this.on = true; this.mute = false;
      this.sid = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(16).padStart(2, '0')).join('');
      for (const c in this.peers) this.reset(this.peers[c]);
      this.announce(); this.onchange();
      return note;
    }
    setMute(m) { this.mute = m; if (this.stream) this.stream.getAudioTracks().forEach(t => { t.enabled = !m; }); this.announce(); this.onchange(); }
    leave() {
      if (!this.on) return;
      this.on = false; this.room.send({ t: 'vc', i: this.room.iid, on: 0 });
      for (const c in this.peers) this.close(this.peers[c]);
      this.free(); this.onchange();
    }
    free() {
      if (this.stream) this.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
      if (this.ctx) this.ctx.close().catch(() => {});
      this.stream = this.ctx = null; this.pre = null;
    }
    destroy() { this.gone = true; this.leave(); clearInterval(this.timer); for (const e of TAPS) removeEventListener(e, this.tap); document.removeEventListener('visibilitychange', this.vis); }

    /* -- kim seste -- */
    announce() { this.saidAt = Date.now(); this.room.send({ t: 'vc', i: this.room.iid, on: 1, sid: this.sid, mute: this.mute || this.listenOnly ? 1 : 0, ok: Object.keys(this.peers).filter(c => linked(this.peers[c])) }); }
    reset(p) { this.close(p); p.tries = 0; p.next = 0; }
    onvc(from, m) {
      if (from === this.me) return;
      const old = this.peers[from];
      if (!m.on) { if (old) { this.close(old); delete this.peers[from]; this.onchange(); } return; }
      if (typeof m.sid !== 'string' || !old && Object.keys(this.peers).length >= MAX) return;
      const p = old || (this.peers[from] = { cid: from, talk: 0 }), mute = !!m.mute, fresh = p.sid !== m.sid;
      if (fresh) { this.reset(p); p.sid = m.sid; if (this.on) this.announce(); }
      p.at = Date.now(); p.sees = Array.isArray(m.ok) && m.ok.includes(this.me);
      if (fresh || p.mute !== mute) { p.mute = mute; this.onchange(); }
    }
    tick() {
      const now = Date.now(); let gone = false;
      for (const c in this.peers) {
        const p = this.peers[c];
        if (now - p.at > ALIVE && !linked(p)) { this.close(p); delete this.peers[c]; gone = true; continue; }
        if (!this.on) continue;
        if (linked(p)) {
          p.okAt = p.okAt || now;
          if (this.me < c && !p.sees && now - p.okAt > 12000 && now - p.at < 5000) { p.next = 0; this.offer(p); } // karşı taraf bağlı görmüyor: baştan
          else try { const s = p.pc.getReceivers()[0].getSynchronizationSources()[0]; if (s && s.audioLevel > .015) p.talk = now; } catch { /* seviye yok */ }
        } else { p.okAt = 0; if (this.me < c && now >= p.next && !this.relayOnly) this.offer(p); }
      }
      if (gone) this.onchange();
      if (this.on && now - this.saidAt > 3000) this.announce();
      const k = [...(this.on && now - this.meAt < 400 ? [this.me] : []), ...Object.keys(this.peers).filter(c => now - this.peers[c].talk < 400)].join();
      if (k !== this.talkKey) { this.talkKey = k; this.onlevel(); }
    }
    talking(cid) { return this.talkKey.split(',').includes(cid); }
    has(cid) { return cid === this.me ? this.on : !!this.peers[cid]; }
    muted(cid) { return cid === this.me ? this.mute || this.listenOnly : !!this.peers[cid] && this.peers[cid].mute; }

    /* -- doğrudan bağlantı: kimliği küçük olan arar -- */
    close(p, keep) { // keep: yedek yoldan gelen ses sürsün
      if (p.pc) { p.pc.ontrack = p.pc.onconnectionstatechange = null; p.pc.close(); p.pc = null; }
      if (p.audio) { p.audio.srcObject = null; p.audio.remove(); p.audio = null; }
      if (!keep) this.quiet(p);
      p.id = null; p.okAt = 0;
    }
    quiet(p) { if (p.spk) { p.spk.port.postMessage(null); p.spk.disconnect(); p.spk = null; } }
    pc(p) {
      const pc = new RTCPeerConnection({ iceServers: ICE });
      this.close(p, true); p.pc = pc;
      if (this.stream) pc.addTrack(this.stream.getAudioTracks()[0], this.stream);
      pc.ontrack = e => {
        if (p.pc !== pc) return;
        const a = p.audio = p.audio || document.createElement('audio'); a.autoplay = true; a.setAttribute('playsinline', ''); a.hidden = true;
        a.srcObject = e.streams[0] || new MediaStream([e.track]); document.body.append(a); a.play().catch(() => {});
      };
      pc.onconnectionstatechange = () => {
        if (p.pc !== pc) return;
        if (pc.connectionState === 'failed') { this.close(p, true); p.next = Math.max(p.next, Date.now() + 1500); }
        if (pc.connectionState === 'connected') { p.tries = 0; this.quiet(p); }
        if (this.on) this.announce();
      };
      return pc;
    }
    async gather(pc) { // bütün adresleri tek mesajda yolla
      if (pc.iceGatheringState === 'complete') return;
      await new Promise(r => { const t = setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
    }
    to(p) { const pub = this.room.pubs[p.cid]; return pub && { cid: p.cid, pub }; }
    async offer(p) {
      p.next = Date.now() + (p.tries++ < 3 ? 13000 : 60000);
      if (!this.to(p)) return;
      const pc = this.pc(p), id = p.id = Math.random().toString(36).slice(2);
      try {
        if (!this.stream) pc.addTransceiver('audio', { direction: 'recvonly' });
        await pc.setLocalDescription(await pc.createOffer()); await this.gather(pc);
        if (p.pc === pc && this.on) this.room.send({ t: 'rtc', i: this.room.iid, k: 'o', id, sid: this.sid, to: p.sid, sdp: pc.localDescription.sdp }, this.to(p));
      } catch { if (p.pc === pc) this.close(p, true); }
    }
    async onrtc(from, m) {
      const p = this.peers[from];
      if (!this.on || !p || this.relayOnly || m.to !== this.sid || m.sid !== p.sid || typeof m.sdp !== 'string') return;
      if (m.k === 'a') { if (p.pc && p.id === m.id && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); return; }
      if (m.k !== 'o' || from >= this.me) return;
      const pc = this.pc(p); p.id = m.id;
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer()); await this.gather(pc);
      if (p.pc === pc && this.on) this.room.send({ t: 'rtc', i: this.room.iid, k: 'a', id: m.id, sid: this.sid, to: p.sid, sdp: pc.localDescription.sdp }, this.to(p));
    }

    /* -- yedek yol: şifreli kanaldan ses -- */
    onmic(f) {
      if (!this.on || this.mute) { this.pre = null; return; }
      let e = 0; for (const x of f) e += x * x; const now = Date.now();
      if (Math.sqrt(e / f.length) > .012) this.meAt = now;
      const to = Object.keys(this.peers).filter(c => !linked(this.peers[c]));
      if (!to.length) { this.pre = null; return; }
      if (now - this.meAt > 600) { this.pre = f; return; }
      for (const x of this.pre ? [this.pre, f] : [f]) { const [b, i] = encode(x, this.idx); this.idx = i; this.room.send({ t: 'vd', i: this.room.iid, sid: this.sid, r: to, d: b64(b) }, null, true); }
      this.pre = null;
    }
    onvd(from, m) {
      const p = this.peers[from];
      if (!this.on || !this.ctx || !p || m.sid !== p.sid || linked(p) || !Array.isArray(m.r) || !m.r.includes(this.me) || typeof m.d !== 'string' || m.d.length > 2000) return;
      const f = decode(unb64(m.d));
      if (!p.spk) { p.spk = new AudioWorkletNode(this.ctx, 'spk', { numberOfInputs: 0 }); p.spk.connect(this.ctx.destination); }
      p.spk.port.postMessage(f, [f.buffer]); p.talk = Date.now(); p.at = Date.now(); p.relayed = (p.relayed || 0) + 1;
    }
  }
  root.Voice = Voice; Voice.codec = { encode, decode, FRAME };
})(self);
