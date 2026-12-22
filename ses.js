/* Ses işlemcileri (AudioWorklet). mic: mikrofonu 8 kHz'e indirip 100 ms'lik parçalar yollar. spk: gelen parçaları titremeyi yutarak çalar. */
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Float32Array(800); this.n = 0; this.sum = 0; this.cnt = 0; this.t = 0; }
  process([input]) {
    const x = input[0]; if (!x) return true;
    const step = 8000 / sampleRate;
    for (let i = 0; i < x.length; i++) {
      this.sum += x[i]; this.cnt++; this.t += step;
      if (this.t >= 1) {
        this.t -= 1; this.out[this.n++] = this.sum / this.cnt; this.sum = this.cnt = 0;
        if (this.n === 800) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Float32Array(800); this.n = 0; }
      }
    }
    return true;
  }
});
registerProcessor('spk', class extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.len = 0; this.pos = 0; this.play = false; this.last = 0;
    this.port.onmessage = e => { if (!e.data) { this.end = true; return; } this.q.push(e.data); this.len += e.data.length; while (this.len > 6400) { this.len -= this.q.shift().length; this.pos = 0; } }; // 0,8 sn'den çok birikirse yetiş
  }
  at(i) { for (const b of this.q) { if (i < b.length) return b[i]; i -= b.length; } return 0; }
  process(_, [out]) {
    if (this.end) return false;
    const y = out[0], step = 8000 / sampleRate;
    if (!this.play && this.len >= 2000) this.play = true; // 250 ms tampon
    for (let i = 0; i < y.length; i++) {
      if (this.play && this.pos + 1 < this.len) {
        const k = Math.floor(this.pos), a = this.at(k), b = this.at(k + 1);
        this.last = a + (b - a) * (this.pos - k); this.pos += step;
        while (this.q.length && this.pos >= this.q[0].length) { this.pos -= this.q[0].length; this.len -= this.q.shift().length; }
      } else { this.play = false; this.last *= .98; }
      y[i] = this.last;
    }
    for (let c = 1; c < out.length; c++) out[c].set(y);
    return true;
  }
});
