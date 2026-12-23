/* Kart sesleri: gerçek iskambil kayıtları (Kenney, "Casino Audio", kenney.nl, CC0). Hepsi kart.wav içinde art arda durur. */
(function (root) {
  'use strict';
  const FILE = 'kart.wav?v=1', CUT = [['slide', 8, .30], ['place', 4, .38]], HIT = .1; // CUT: ad, kaç kayıt, her biri kaç sn; HIT: kaydın içinde vuruş anı
  async function load(ac) {
    const r = await fetch(FILE); if (!r.ok) throw Error('kart sesi ' + r.status);
    const all = await ac.decodeAudioData(await r.arrayBuffer()), d = all.getChannelData(0), R = all.sampleRate, out = {}; let at = 0;
    for (const [name, n, len] of CUT) {
      out[name] = [];
      for (let i = 0; i < n; i++, at += len) { const from = Math.round(at * R), part = d.slice(from, from + Math.floor(len * R)), b = ac.createBuffer(1, part.length, R); b.getChannelData(0).set(part); out[name].push(b); }
    }
    return out;
  }
  root.Paper = { load, HIT };
})(self);