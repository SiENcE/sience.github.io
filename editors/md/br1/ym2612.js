// Port of tools/ym2612.py: YM2612 FM (the features the game's driver uses) + SN76489 PSG, integer only; renders the
// driver's register writes (editor/z80.js) at 53 267 Hz. node tools/test_sound.js: JS == Python sample for sample;
// tools/verify_sound_run.py: renders of songs == the game's recorded audio (envelope, spectrum).
(function (root) {
  'use strict';
  const YM_CLOCK = 7670453, Z80_CLOCK = 3579545, RATE = Math.floor(YM_CLOCK / 144), PSG_CLOCK = Math.floor(Z80_CLOCK / 16);
  const rnd = x => Math.floor(x + 0.5);
  const LOGSIN = Array.from({ length: 256 }, (_, i) => rnd(-Math.log2(Math.sin((2 * i + 1) * Math.PI / 1024)) * 256));
  const EXP = Array.from({ length: 256 }, (_, i) => rnd((Math.pow(2, i / 256) - 1) * 1024));
  const DT = [new Array(32).fill(0),
    [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 8, 8],
    [1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13, 14, 16, 16, 16, 16],
    [2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 22, 22, 22, 22]];
  const EGP = [[0, 1, 0, 1, 0, 1, 0, 1], [0, 1, 0, 1, 1, 1, 0, 1], [0, 1, 1, 1, 0, 1, 1, 1], [0, 1, 1, 1, 1, 1, 1, 1]];
  const EGH = [[1, 1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 2, 1, 1, 1, 2], [1, 2, 1, 2, 1, 2, 1, 2], [1, 2, 2, 2, 1, 2, 2, 2]];
  const EG_INC = Array.from({ length: 64 }, (_, r) => r < 2 ? new Array(8).fill(0) : r < 48 ? EGP[r & 3] : r < 60 ? EGH[r & 3].map(v => v * (1 << ((r - 48) >> 2))) : new Array(8).fill(8));
  const PSG_VOL = Array.from({ length: 15 }, (_, i) => rnd(256 * Math.pow(10, -i / 10))).concat([0]);
  const ATTACK = 0, DECAY = 1, SUSTAIN = 2, RELEASE = 3, SLOT = [0, 2, 1, 3];

  const newOp = () => ({ dt: 0, mul: 0, tl: 0, ks: 0, ar: 0, dr: 0, sr: 0, sl: 0, rr: 0, att: 0x3FF, state: RELEASE, phase: 0, inc: 0, key: 0 });
  const newChan = () => ({ ops: [newOp(), newOp(), newOp(), newOp()], fnum: 0, block: 0, kc: 0, latch: 0, alg: 0, fb: 0, l: 1, r: 1, fb1: 0, fb2: 0 });

  class YM2612 {
    constructor() { this.ch = Array.from({ length: 6 }, newChan); this.dac = 0x80; this.dacOn = 0; this.egCnt = 0; this.egDiv = 0; }
    updateFreq(c) {
      const f = c.fnum, b = c.block, n4 = f >> 10 & 1;
      const n3 = (n4 & ((f >> 9 | f >> 8 | f >> 7) & 1)) | ((1 - n4) & (f >> 9) & (f >> 8) & (f >> 7) & 1);
      c.kc = (b << 2) | (n4 << 1) | n3;
      for (const o of c.ops) {
        let base = (f << b) >> 1; const d = DT[o.dt & 3][c.kc];
        base = (o.dt & 4 ? base - d : base + d) & 0x1FFFF;
        o.inc = o.mul ? base * o.mul : base >> 1;
      }
    }
    write(part, reg, v) {
      if (part === 0 && reg < 0x30) {
        if (reg === 0x28) { const ci = v & 3; if (ci === 3) return; const c = this.ch[ci + (v & 4 ? 3 : 0)]; for (let k = 0; k < 4; k++) this.key(c, c.ops[k], v >> (4 + k) & 1); }
        else if (reg === 0x2A) this.dac = v;
        else if (reg === 0x2B) this.dacOn = v >> 7;
        return;
      }
      if (reg < 0x30) return;
      const ci = reg & 3; if (ci === 3) return;
      const c = this.ch[ci + 3 * part];
      if (reg < 0xA0) {
        const o = c.ops[SLOT[(reg >> 2) & 3]], g = reg & 0xF0;
        if (g === 0x30) { o.dt = v >> 4 & 7; o.mul = v & 15; }
        else if (g === 0x40) o.tl = v & 0x7F;
        else if (g === 0x50) { o.ks = v >> 6; o.ar = v & 31; }
        else if (g === 0x60) o.dr = v & 31;
        else if (g === 0x70) o.sr = v & 31;
        else if (g === 0x80) { o.sl = v >> 4; o.rr = v & 15; }
        this.updateFreq(c);
      } else if (reg < 0xA4) { c.fnum = ((c.latch & 7) << 8) | v; c.block = c.latch >> 3 & 7; this.updateFreq(c); }
      else if (reg < 0xA8) c.latch = v;
      else if (reg >= 0xB0 && reg < 0xB4) { c.fb = v >> 3 & 7; c.alg = v & 7; }
      else if (reg >= 0xB4 && reg < 0xB8) { c.l = v >> 7; c.r = v >> 6 & 1; }
    }
    rate(c, o, r) { return r === 0 ? 0 : Math.min(63, 2 * r + (c.kc >> (3 - o.ks))); }
    key(c, o, on) {
      if (on && !o.key) { o.phase = 0; o.state = ATTACK; if (this.rate(c, o, o.ar) >= 62) { o.att = 0; o.state = DECAY; } }
      else if (!on && o.key) o.state = RELEASE;
      o.key = on;
    }
    egStep() {
      this.egCnt = (this.egCnt + 1) & 0xFFF; const cnt = this.egCnt;
      for (const c of this.ch) for (const o of c.ops) {
        const st = o.state;
        const r = st === ATTACK ? this.rate(c, o, o.ar) : st === DECAY ? this.rate(c, o, o.dr) : st === SUSTAIN ? this.rate(c, o, o.sr) : this.rate(c, o, o.rr * 2 + 1);
        const sh = Math.max(0, 11 - (r >> 2));
        if (cnt & ((1 << sh) - 1)) continue;
        const inc = EG_INC[r][(cnt >> sh) & 7];
        if (st === ATTACK) { if (inc) o.att += ((~o.att) * inc) >> 4; if (o.att <= 0) { o.att = 0; o.state = DECAY; } }
        else o.att = Math.min(0x3FF, o.att + inc);
        if (o.state === DECAY) { const sl = (o.sl === 15 ? 31 : o.sl) << 5; if (o.att >= sl) o.state = SUSTAIN; }
      }
    }
    static opOut(o, mod) {
      const p = ((o.phase >> 10) + mod) & 0x3FF, q = (p & 0x100 ? ~p : p) & 0xFF;
      const e = Math.min(0x3FF, o.att + (o.tl << 3));
      let level = LOGSIN[q] + (e << 2); if (level > 0x1FFF) level = 0x1FFF;
      const v = ((EXP[(level & 0xFF) ^ 0xFF] | 0x400) << 2) >> (level >> 8);
      return p & 0x200 ? -v : v;
    }
    sample() {
      if (++this.egDiv === 3) { this.egDiv = 0; this.egStep(); }
      let L = 0, R = 0;
      const op = YM2612.opOut;
      for (let i = 0; i < 6; i++) {
        const c = this.ch[i], [o1, o2, o3, o4] = c.ops;
        const fbm = c.fb ? (c.fb1 + c.fb2) >> (10 - c.fb) : 0;
        const a = op(o1, fbm); c.fb2 = c.fb1; c.fb1 = a;
        let out, b, d;
        switch (c.alg) {
          case 0: b = op(o2, a >> 1); d = op(o3, b >> 1); out = op(o4, d >> 1); break;
          case 1: b = op(o2, 0); d = op(o3, (a + b) >> 1); out = op(o4, d >> 1); break;
          case 2: b = op(o2, 0); d = op(o3, b >> 1); out = op(o4, (a + d) >> 1); break;
          case 3: b = op(o2, a >> 1); d = op(o3, 0); out = op(o4, (b + d) >> 1); break;
          case 4: b = op(o2, a >> 1); d = op(o3, 0); out = b + op(o4, d >> 1); break;
          case 5: out = op(o2, a >> 1) + op(o3, a >> 1) + op(o4, a >> 1); break;
          case 6: out = op(o2, a >> 1) + op(o3, 0) + op(o4, 0); break;
          default: out = a + op(o2, 0) + op(o3, 0) + op(o4, 0);
        }
        for (const o of c.ops) o.phase = (o.phase + o.inc) & 0xFFFFF;
        if (i === 5 && this.dacOn) out = (this.dac - 0x80) << 6;
        out = Math.max(-8192, Math.min(8191, out));
        if (c.l) L += out; if (c.r) R += out;
      }
      return [L, R];
    }
  }

  class SN76489 {
    constructor() { this.period = [0, 0, 0, 0]; this.vol = [15, 15, 15, 15]; this.cnt = [0, 0, 0, 0]; this.out = [1, 1, 1, 1]; this.latch = 0; this.lfsr = 0x8000; this.noise = 0; this.acc = 0; }
    write(v) {
      if (v & 0x80) {
        this.latch = v >> 5 & 3;
        if (v & 0x10) this.vol[this.latch] = v & 15;
        else if (this.latch === 3) { this.noise = v & 7; this.lfsr = 0x8000; }
        else this.period[this.latch] = (this.period[this.latch] & 0x3F0) | (v & 15);
      } else if (this.latch < 3) this.period[this.latch] = (this.period[this.latch] & 15) | ((v & 0x3F) << 4);
    }
    clock() {
      for (let i = 0; i < 3; i++) {
        if (this.period[i] < 2) { this.out[i] = 1; continue; }
        if (--this.cnt[i] <= 0) { this.cnt[i] = this.period[i]; this.out[i] ^= 1; }
      }
      if (--this.cnt[3] <= 0) {
        const n = this.noise & 3;
        this.cnt[3] = n === 3 ? (this.period[2] || 1) : 0x10 << n;
        this.out[3] ^= 1;
        if (this.out[3]) { const fb = this.noise & 4 ? (this.lfsr ^ (this.lfsr >> 3)) & 1 : this.lfsr & 1; this.lfsr = (this.lfsr >> 1) | (fb << 15); }
      }
    }
    sample() {
      this.acc += PSG_CLOCK;
      while (this.acc >= RATE) { this.acc -= RATE; this.clock(); }
      let s = 0;
      for (let i = 0; i < 3; i++) s += this.out[i] ? PSG_VOL[this.vol[i]] : -PSG_VOL[this.vol[i]];
      s += this.lfsr & 1 ? PSG_VOL[this.vol[3]] : -PSG_VOL[this.vol[3]];
      return s;
    }
  }

  // stereo Int32Arrays for the register logs of consecutive frames that started at Z80 cycle c0
  function render(logs, c0, cyclesPerFrame = 59720) {
    const ym = new YM2612(), psg = new SN76489();
    const n = Math.floor(logs.length * cyclesPerFrame * RATE / Z80_CLOCK), L = new Int32Array(n), R = new Int32Array(n);
    let pos = 0;
    const upto = k => { while (pos < k) { const [l, r] = ym.sample(), p = psg.sample(); L[pos] = l + p; R[pos] = r + p; pos++; } };
    logs.forEach((log, f) => {
      const end = Math.floor((f + 1) * cyclesPerFrame * RATE / Z80_CLOCK);
      for (const [cyc, part, reg, v] of log) { upto(Math.min(end, Math.floor((cyc - c0) * RATE / Z80_CLOCK))); if (part === 2) psg.write(v); else ym.write(part, reg, v); }
      upto(end);
    });
    return { L, R, rate: RATE };
  }

  const api = { YM2612, SN76489, render, RATE, LOGSIN, EXP, EG_INC, PSG_VOL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRY = api;
})(typeof self !== 'undefined' ? self : this);
