/* Kâğıt sesi: hazır kayıt yok, her seferinde biraz başka üretilir.
   Kâğıt tek bir "tık" değildir: sürtünürken yüzlerce küçük düzensiz çıtırtı, yere değince önce bir kenarı sonra yüzü ardı ardına değer,
   altındaki hava ezilir, çuha da sesi boğar. Süren, çınlayan ton yoktur. */
(function (root) {
  'use strict';
  const rnd = (a, b) => a + Math.random() * (b - a), pole = (f, R) => 1 - Math.exp(-2 * Math.PI * f / R);

  // Kısa, lo-hi Hz arası bir gürültü tanesi
  function grain(d, R, t, amp, tau, lo, hi) {
    const i = Math.max(0, t * R | 0), n = Math.min(d.length - i, R * tau * 7 | 0), A = pole(hi, R), B = pole(lo, R), soft = Math.max(tau * .25, .0002);
    let a = 0, a2 = 0, b = 0;
    for (let k = 0; k < n; k++) {
      const x = k / R; a += A * (Math.random() * 2 - 1 - a); a2 += A * (a - a2); b += B * (a2 - b);
      d[i + k] += (a2 - b) * amp * Math.min(1, x / soft) * Math.exp(-x / tau);
    }
  }
  // Sürtünme: çoğu zayıf, arada bir belirgin çıtırtılar; altında dalgalanan ince hışırtı. lean: en güçlü an (0 baş, 1 son)
  function rub(d, R, t0, len, amp, lean) {
    const env = u => u < lean ? (u / lean) ** 1.500 : ((1 - u) / (1 - lean)) ** 1.300, n = len * 900 | 0;
    for (let k = 0; k < n; k++) { const u = Math.random(); grain(d, R, t0 + u * len, amp * env(u) * (.25 + 2.200 * Math.random() ** 5), rnd(.0004, .0022), rnd(700, 2000), rnd(3200, 7000)); }
    const A = pole(3600, R), B = pole(1100, R), from = Math.max(0, t0 * R | 0), m = Math.min(d.length - from, len * R | 0); let a = 0, a2 = 0, b = 0, w = 1, to = 1;
    for (let k = 0; k < m; k++) { if (k % 240 === 0) to = rnd(.35, 1.500); w += .006 * (to - w); a += A * (Math.random() * 2 - 1 - a); a2 += A * (a - a2); b += B * (a2 - b); d[from + k] += (a2 - b) * amp * .5 * w * env(k / m); }
  }
  // Çok çabuk sönen gövde titreşimi (kartın esnemesi, masanın boğuk karşılığı)
  function body(d, R, t, f, amp, tau) { const i = t * R | 0, n = Math.min(d.length - i, R * tau * 6 | 0); for (let k = 0; k < n; k++) { const x = k / R; d[i + k] += amp * Math.sin(2 * Math.PI * f * x * (1 - x * 2)) * Math.min(1, x / .001) * Math.exp(-x / tau); } }
  function finish(d, R, peak) { // yakın duvar ve masa yansımaları, sonra seviyesi
    const dry = d.slice(), L = pole(2600, R);
    for (const [at, g] of [[rnd(.007, .010), .17], [rnd(.014, .020), .12], [rnd(.026, .034), .07]]) { const s = at * R | 0; let a = 0; for (let k = s; k < d.length; k++) { a += L * (dry[k - s] - a); d[k] += a * g; } }
    let top = 0; for (const x of d) top = Math.max(top, Math.abs(x)); const out = R * .02;
    for (let k = 0; k < d.length; k++) d[k] *= peak / top * Math.min(1, (d.length - k) / out);
  }
  const make = (ac, len) => ac.createBuffer(1, ac.sampleRate * len | 0, ac.sampleRate);

  const HIT = .075; // düşüş sesinde kartın masaya değdiği an
  function drop(ac) {
    const R = ac.sampleRate, b = make(ac, .32), d = b.getChannelData(0);
    rub(d, R, HIT - .06, .06, .22, .85); // yaklaşırken
    grain(d, R, HIT - .010, .45, .022, 60, rnd(320, 480)); // ezilen hava
    let t = HIT, amp = 1; const n = 3 + (Math.random() * 3 | 0);
    for (let k = 0; k < n; k++) { grain(d, R, t, amp, rnd(.003, .007), 180, rnd(1900, 3400)); grain(d, R, t, amp * .4, rnd(.0008, .0018), 1800, rnd(4500, 6500)); t += rnd(.003, .013); amp *= rnd(.4, .75); }
    body(d, R, HIT, rnd(150, 230), .028, rnd(.010, .016)); body(d, R, HIT + .001, rnd(420, 800), .02, rnd(.004, .007));
    rub(d, R, HIT + .008, rnd(.05, .11), rnd(.12, .24), .15); // son kayış
    finish(d, R, .8); return b;
  }
  function lift(ac) { const len = rnd(.10, .15), b = make(ac, len + .05), d = b.getChannelData(0); rub(d, ac.sampleRate, .002, len, 1, rnd(.25, .5)); finish(d, ac.sampleRate, .8); return b; } // elden çekilen kart

  root.Paper = { drop, lift, HIT };
})(self);
