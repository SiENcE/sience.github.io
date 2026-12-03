// Port of tools/z80cpu.py + tools/sound_sim.py: the game's own Z80 sound driver (EA "SHayes1991", from the user's ROM)
// run by a Z80 interpreter with the Genesis Z80 memory map, plus what the 68000 does for it (song streaming into the
// ring $1A00, refill every 8th frame, [$E6] per frame, effects, samples). Logs YM2612 / PSG writes per frame.
// node tools/test_sound.js proves the register logs == Python; the simulator == the game's Z80 RAM every frame
// (tools/verify_sound_run.py).
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.BRD;
  const SZ = new Uint8Array(256), SZP = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    SZ[v] = (v & 0xA8) | (v === 0 ? 0x40 : 0);
    let b = v, n = 0; while (b) { n += b & 1; b >>= 1; }
    SZP[v] = SZ[v] | (n % 2 === 0 ? 0x04 : 0);
  }
  const DRIVER = 0x19D86, DRIVER_LEN = 0x17DF, FRAME_CYCLES = 59720, HANDOVER = 1194;   // effect hand-over: 0.02 frame after the tick
  const s8 = v => (v > 127 ? v - 256 : v);

  class Z80 {
    constructor(rom) {
      this.rom = rom; this.ram = new Uint8Array(0x2000); this.bank = 0;
      this.a = this.f = this.b = this.c = this.d = this.e = this.h = this.l = 0;
      this.a2 = this.f2 = this.b2 = this.c2 = this.d2 = this.e2 = this.h2 = this.l2 = 0;
      this.ix = this.iy = this.sp = this.pc = 0; this.iff = 0; this.im = 0; this.i = this.r = 0;
      this.halted = false; this.cyc = 0; this.ymaddr = [0, 0]; this.log = [];
    }
    rd(a) {
      a &= 0xFFFF;
      if (a < 0x4000) return this.ram[a & 0x1FFF];
      if (a >= 0x8000) return this.rom[((this.bank << 15) | (a & 0x7FFF)) % this.rom.length];
      return a < 0x6000 ? 0 : 0xFF;
    }
    wr(a, v) {
      a &= 0xFFFF; v &= 0xFF;
      if (a < 0x4000) this.ram[a & 0x1FFF] = v;
      else if (a < 0x6000) { const p = a & 3; if (p & 1) this.log.push([this.cyc, p >> 1, this.ymaddr[p >> 1], v]); else this.ymaddr[p >> 1] = v; }
      else if (a < 0x6100) this.bank = ((this.bank >> 1) | ((v & 1) << 8)) & 0x1FF;
      else if (a === 0x7F11) this.log.push([this.cyc, 2, 0, v]);
    }
    rw(a) { return this.rd(a) | this.rd(a + 1) << 8; }
    ww(a, v) { this.wr(a, v & 0xFF); this.wr(a + 1, v >> 8); }
    fetch() { const v = this.rd(this.pc); this.pc = (this.pc + 1) & 0xFFFF; return v; }
    fetchw() { const v = this.rw(this.pc); this.pc = (this.pc + 2) & 0xFFFF; return v; }
    push(v) { this.sp = (this.sp - 2) & 0xFFFF; this.ww(this.sp, v); }
    pop() { const v = this.rw(this.sp); this.sp = (this.sp + 2) & 0xFFFF; return v; }
    getrp(p, xy) { return p === 0 ? this.b << 8 | this.c : p === 1 ? this.d << 8 | this.e : p === 2 ? (xy !== null ? xy : this.h << 8 | this.l) : this.sp; }
    setrp(p, v, pre) {
      v &= 0xFFFF;
      if (p === 0) { this.b = v >> 8; this.c = v & 0xFF; }
      else if (p === 1) { this.d = v >> 8; this.e = v & 0xFF; }
      else if (p === 2) { if (pre === 0xDD) this.ix = v; else if (pre === 0xFD) this.iy = v; else { this.h = v >> 8; this.l = v & 0xFF; } }
      else this.sp = v;
    }
    getrp2(p, xy) { return p === 3 ? (this.a << 8 | this.f) : this.getrp(p, xy); }
    setrp2(p, v, pre) { if (p === 3) { this.a = (v >> 8) & 0xFF; this.f = v & 0xFF; } else this.setrp(p, v, pre); }
    getr(i, pre, addr) {
      switch (i) {
        case 0: return this.b; case 1: return this.c; case 2: return this.d; case 3: return this.e;
        case 4: return pre && addr === null ? (pre === 0xDD ? this.ix >> 8 : this.iy >> 8) : this.h;
        case 5: return pre && addr === null ? (pre === 0xDD ? this.ix & 0xFF : this.iy & 0xFF) : this.l;
        case 6: return this.rd(addr);
        default: return this.a;
      }
    }
    setr(i, v, pre, addr) {
      v &= 0xFF;
      switch (i) {
        case 0: this.b = v; break; case 1: this.c = v; break; case 2: this.d = v; break; case 3: this.e = v; break;
        case 4: if (pre && addr === null) { if (pre === 0xDD) this.ix = (this.ix & 0xFF) | v << 8; else this.iy = (this.iy & 0xFF) | v << 8; } else this.h = v; break;
        case 5: if (pre && addr === null) { if (pre === 0xDD) this.ix = (this.ix & 0xFF00) | v; else this.iy = (this.iy & 0xFF00) | v; } else this.l = v; break;
        case 6: this.wr(addr, v); break;
        default: this.a = v;
      }
    }
    add8(v, c = 0) {
      const a = this.a, r = a + v + c;
      this.f = SZ[r & 0xFF] | ((a ^ v ^ r) & 0x10) | (((a ^ ~v) & (a ^ r) & 0x80) ? 0x04 : 0) | (r >> 8 & 1);
      this.a = r & 0xFF;
    }
    sub8(v, c = 0, store = true) {
      const a = this.a, r = a - v - c;
      let f = SZ[r & 0xFF] | 0x02 | ((a ^ v ^ r) & 0x10) | (((a ^ v) & (a ^ r) & 0x80) ? 0x04 : 0) | (r < 0 ? 1 : 0);
      if (store) this.a = r & 0xFF; else f = (f & ~0x28) | (v & 0x28);
      this.f = f;
    }
    alu(y, v) {
      switch (y) {
        case 0: this.add8(v); break; case 1: this.add8(v, this.f & 1); break;
        case 2: this.sub8(v); break; case 3: this.sub8(v, this.f & 1); break;
        case 4: this.a &= v; this.f = SZP[this.a] | 0x10; break;
        case 5: this.a ^= v; this.f = SZP[this.a]; break;
        case 6: this.a |= v; this.f = SZP[this.a]; break;
        default: this.sub8(v, 0, false);
      }
    }
    inc8(v) { const r = (v + 1) & 0xFF; this.f = (this.f & 1) | SZ[r] | ((v & 0xF) === 0xF ? 0x10 : 0) | (v === 0x7F ? 0x04 : 0); return r; }
    dec8(v) { const r = (v - 1) & 0xFF; this.f = (this.f & 1) | SZ[r] | 0x02 | ((v & 0xF) === 0 ? 0x10 : 0) | (v === 0x80 ? 0x04 : 0); return r; }
    add16(a, b) { const r = a + b; this.f = (this.f & 0xC4) | ((a ^ b ^ r) >> 8 & 0x10) | (r >> 16 & 1) | (r >> 8 & 0x28); return r & 0xFFFF; }
    adc16(a, b) {
      const r = a + b + (this.f & 1);
      this.f = ((r >> 8) & 0xA8) | ((r & 0xFFFF) === 0 ? 0x40 : 0) | ((a ^ b ^ r) >> 8 & 0x10) | (((a ^ ~b) & (a ^ r) & 0x8000) ? 0x04 : 0) | (r >> 16 & 1);
      return r & 0xFFFF;
    }
    sbc16(a, b) {
      const r = a - b - (this.f & 1);
      this.f = ((r >> 8) & 0xA8) | ((r & 0xFFFF) === 0 ? 0x40 : 0) | ((a ^ b ^ r) >> 8 & 0x10) | 0x02 | (((a ^ b) & (a ^ r) & 0x8000) ? 0x04 : 0) | (r < 0 ? 1 : 0);
      return r & 0xFFFF;
    }
    rot(y, v) {
      const c = this.f & 1; let r, co;
      switch (y) {
        case 0: r = ((v << 1) | (v >> 7)) & 0xFF; co = v >> 7; break;
        case 1: r = ((v >> 1) | (v << 7)) & 0xFF; co = v & 1; break;
        case 2: r = ((v << 1) | c) & 0xFF; co = v >> 7; break;
        case 3: r = (v >> 1) | (c << 7); co = v & 1; break;
        case 4: r = (v << 1) & 0xFF; co = v >> 7; break;
        case 5: r = (v >> 1) | (v & 0x80); co = v & 1; break;
        case 6: r = ((v << 1) | 1) & 0xFF; co = v >> 7; break;
        default: r = v >> 1; co = v & 1;
      }
      this.f = SZP[r] | co; return r;
    }
    cond(y) {
      const f = this.f;
      switch (y) { case 0: return !(f & 0x40); case 1: return !!(f & 0x40); case 2: return !(f & 1); case 3: return !!(f & 1);
        case 4: return !(f & 4); case 5: return !!(f & 4); case 6: return !(f & 0x80); default: return !!(f & 0x80); }
    }
    step() {
      if (this.halted) { this.cyc += 4; return 4; }
      this.r = (this.r + 1) & 0x7F;
      let op = this.fetch(), pre = null, t = 0;
      if (op === 0xDD || op === 0xFD) {
        pre = op; t = 4; op = this.fetch();
        if (op === 0xDD || op === 0xFD || op === 0xED) { this.pc = (this.pc - 1) & 0xFFFF; this.cyc += 4; return 4; }
      }
      if (op === 0xCB) t += this.execCb(pre); else if (op === 0xED) t += this.execEd(); else t += this.execMain(op, pre);
      this.cyc += t; return t;
    }
    xyaddr(pre) { const d = s8(this.fetch()); return ((pre === 0xDD ? this.ix : this.iy) + d) & 0xFFFF; }
    hlv(pre) { return pre === 0xDD ? this.ix : pre === 0xFD ? this.iy : this.h << 8 | this.l; }
    execMain(op, pre) {
      const x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = (op >> 4) & 3, q = (op >> 3) & 1;
      const xy = pre === 0xDD ? this.ix : pre === 0xFD ? this.iy : null;
      if (x === 1) {
        if (y === 6 && z === 6) { this.halted = true; return 4; }
        if (pre && (y === 6 || z === 6)) {
          const a = this.xyaddr(pre);
          if (y === 6) this.wr(a, this.getr(z, null, null)); else this.setr(y, this.rd(a), null, null);
          return 15;
        }
        const a = this.h << 8 | this.l;
        if (y === 6 || z === 6) { this.setr(y, this.getr(z, pre, z === 6 ? a : null), pre, y === 6 ? a : null); return 7; }
        this.setr(y, this.getr(z, pre, null), pre, null); return 4;
      }
      if (x === 2) {
        if (z === 6) { const a = pre ? this.xyaddr(pre) : this.h << 8 | this.l; this.alu(y, this.rd(a)); return pre ? 15 : 7; }
        this.alu(y, this.getr(z, pre, null)); return 4;
      }
      if (x === 0) {
        if (z === 0) {
          if (y === 0) return 4;
          if (y === 1) { [this.a, this.a2] = [this.a2, this.a]; [this.f, this.f2] = [this.f2, this.f]; return 4; }
          const e = s8(this.fetch());
          if (y === 2) { this.b = (this.b - 1) & 0xFF; if (this.b) { this.pc = (this.pc + e) & 0xFFFF; return 13; } return 8; }
          if (y === 3 || this.cond(y - 4)) { this.pc = (this.pc + e) & 0xFFFF; return 12; }
          return 7;
        }
        if (z === 1) {
          if (q === 0) { this.setrp(p, this.fetchw(), pre); return 10; }
          this.setrp(2, this.add16(this.hlv(pre), this.getrp(p, xy)), pre); return 11;
        }
        if (z === 2) {
          if (y === 0) { this.wr(this.b << 8 | this.c, this.a); return 7; }
          if (y === 1) { this.a = this.rd(this.b << 8 | this.c); return 7; }
          if (y === 2) { this.wr(this.d << 8 | this.e, this.a); return 7; }
          if (y === 3) { this.a = this.rd(this.d << 8 | this.e); return 7; }
          const a = this.fetchw();
          if (y === 4) { this.ww(a, this.hlv(pre)); return 16; }
          if (y === 5) { this.setrp(2, this.rw(a), pre); return 16; }
          if (y === 6) { this.wr(a, this.a); return 13; }
          this.a = this.rd(a); return 13;
        }
        if (z === 3) { const v = this.getrp(p, xy); this.setrp(p, q === 0 ? v + 1 : v - 1, pre); return 6; }
        if (z === 4 || z === 5) {
          if (y === 6) {
            const a = pre ? this.xyaddr(pre) : this.h << 8 | this.l, v = this.rd(a);
            this.wr(a, z === 4 ? this.inc8(v) : this.dec8(v)); return pre ? 19 : 11;
          }
          const v = this.getr(y, pre, null);
          this.setr(y, z === 4 ? this.inc8(v) : this.dec8(v), pre, null); return 4;
        }
        if (z === 6) {
          if (y === 6) { const a = pre ? this.xyaddr(pre) : this.h << 8 | this.l; this.wr(a, this.fetch()); return pre ? 15 : 10; }
          this.setr(y, this.fetch(), pre, null); return 7;
        }
        const a = this.a, f = this.f;
        if (y === 0) { this.a = ((a << 1) | (a >> 7)) & 0xFF; this.f = (f & 0xC4) | (a >> 7) | (this.a & 0x28); }
        else if (y === 1) { this.a = ((a >> 1) | (a << 7)) & 0xFF; this.f = (f & 0xC4) | (a & 1) | (this.a & 0x28); }
        else if (y === 2) { this.a = ((a << 1) | (f & 1)) & 0xFF; this.f = (f & 0xC4) | (a >> 7) | (this.a & 0x28); }
        else if (y === 3) { this.a = (a >> 1) | ((f & 1) << 7); this.f = (f & 0xC4) | (a & 1) | (this.a & 0x28); }
        else if (y === 4) {
          let c = f & 1; const hf = f & 0x10, n = f & 2; let corr = 0;
          if (hf || (a & 0xF) > 9) corr = 6;
          if (c || a > 0x99) { corr |= 0x60; c = 1; }
          const r = (n ? a - corr : a + corr) & 0xFF;
          const hn = n && hf ? (a & 0xF) < 6 : !n ? (a & 0xF) > 9 : 0;
          this.a = r; this.f = SZP[r] | n | c | (hn ? 0x10 : 0);
        }
        else if (y === 5) { this.a = a ^ 0xFF; this.f = (f & 0xC5) | 0x12 | (this.a & 0x28); }
        else if (y === 6) this.f = (f & 0xC4) | 1 | (a & 0x28);
        else this.f = ((f & 0xC5) | ((f & 1) << 4) | (a & 0x28)) ^ 1;
        return 4;
      }
      if (z === 0) { if (this.cond(y)) { this.pc = this.pop(); return 11; } return 5; }
      if (z === 1) {
        if (q === 0) { this.setrp2(p, this.pop(), pre); return 10; }
        if (p === 0) { this.pc = this.pop(); return 10; }
        if (p === 1) {
          [this.b, this.b2] = [this.b2, this.b]; [this.c, this.c2] = [this.c2, this.c]; [this.d, this.d2] = [this.d2, this.d];
          [this.e, this.e2] = [this.e2, this.e]; [this.h, this.h2] = [this.h2, this.h]; [this.l, this.l2] = [this.l2, this.l];
          return 4;
        }
        if (p === 2) { this.pc = this.hlv(pre); return 4; }
        this.sp = this.hlv(pre); return 6;
      }
      if (z === 2) { const a = this.fetchw(); if (this.cond(y)) this.pc = a; return 10; }
      if (z === 3) {
        if (y === 0) { this.pc = this.fetchw(); return 10; }
        if (y === 2) { this.fetch(); return 11; }
        if (y === 3) { this.fetch(); this.a = 0xFF; return 11; }
        if (y === 4) { const v = this.rw(this.sp); this.ww(this.sp, this.hlv(pre)); this.setrp(2, v, pre); return 19; }
        if (y === 5) { [this.d, this.h] = [this.h, this.d]; [this.e, this.l] = [this.l, this.e]; return 4; }
        this.iff = y === 6 ? 0 : 1; return 4;
      }
      if (z === 4) { const a = this.fetchw(); if (this.cond(y)) { this.push(this.pc); this.pc = a; return 17; } return 10; }
      if (z === 5) {
        if (q === 0) { this.push(this.getrp2(p, xy)); return 11; }
        const a = this.fetchw(); this.push(this.pc); this.pc = a; return 17;
      }
      if (z === 6) { this.alu(y, this.fetch()); return 7; }
      this.push(this.pc); this.pc = y * 8; return 11;
    }
    execCb(pre) {
      let a, o;
      if (pre) { a = this.xyaddr(pre); o = this.fetch(); } else { o = this.fetch(); a = this.h << 8 | this.l; }
      const x = o >> 6, y = (o >> 3) & 7, z = o & 7, mem = pre !== null || z === 6;
      const v = mem ? this.rd(a) : this.getr(z, null, null);
      if (x === 1) { this.f = (this.f & 1) | 0x10 | (SZP[v & (1 << y)] & 0xC4); return pre ? 16 : z === 6 ? 12 : 8; }
      const r = x === 0 ? this.rot(y, v) : x === 2 ? v & ~(1 << y) & 0xFF : v | (1 << y);
      if (mem) { this.wr(a, r); if (pre && z !== 6) this.setr(z, r, null, null); return pre ? 19 : 15; }
      this.setr(z, r, null, null); return 8;
    }
    execEd() {
      const o = this.fetch(), x = o >> 6, y = (o >> 3) & 7, z = o & 7, p = (o >> 4) & 3, q = (o >> 3) & 1;
      if (x === 1) {
        if (z === 0) { const v = 0xFF; if (y !== 6) this.setr(y, v, null, null); this.f = (this.f & 1) | SZP[v]; return 12; }
        if (z === 1) return 12;
        if (z === 2) {
          const hl = this.h << 8 | this.l, r = q === 0 ? this.sbc16(hl, this.getrp(p, null)) : this.adc16(hl, this.getrp(p, null));
          this.h = r >> 8; this.l = r & 0xFF; return 15;
        }
        if (z === 3) { const a = this.fetchw(); if (q === 0) this.ww(a, this.getrp(p, null)); else this.setrp(p, this.rw(a), null); return 20; }
        if (z === 4) { const v = this.a; this.a = 0; this.sub8(v); return 8; }
        if (z === 5) { this.pc = this.pop(); return 14; }
        if (z === 6) { this.im = [0, 0, 1, 2][y & 3]; return 8; }
        if (y === 0) { this.i = this.a; return 9; }
        if (y === 1) { this.r = this.a; return 9; }
        if (y === 2) { this.a = this.i; this.f = (this.f & 1) | SZ[this.a] | (this.iff << 2); return 9; }
        if (y === 3) { this.a = this.r; this.f = (this.f & 1) | SZ[this.a] | (this.iff << 2); return 9; }
        const hl = this.h << 8 | this.l, m = this.rd(hl);
        if (y === 4) { this.wr(hl, ((this.a << 4) | (m >> 4)) & 0xFF); this.a = (this.a & 0xF0) | (m & 0xF); }
        else if (y === 5) { this.wr(hl, ((m << 4) | (this.a & 0xF)) & 0xFF); this.a = (this.a & 0xF0) | (m >> 4); }
        this.f = (this.f & 1) | SZP[this.a]; return 18;
      }
      if (x === 2 && z <= 1 && y >= 4) {
        const inc = y === 4 || y === 6 ? 1 : -1, rep = y >= 6;
        let hl = this.h << 8 | this.l; const bc = ((this.b << 8 | this.c) - 1) & 0xFFFF;
        if (z === 0) {
          let de = this.d << 8 | this.e; this.wr(de, this.rd(hl)); de = (de + inc) & 0xFFFF; this.d = de >> 8; this.e = de & 0xFF;
          this.f = (this.f & 0xC1) | (bc ? 0x04 : 0);
        } else {
          const v = this.rd(hl), r = (this.a - v) & 0xFF;
          this.f = (this.f & 1) | SZ[r] | 0x02 | ((this.a ^ v ^ r) & 0x10) | (bc ? 0x04 : 0);
        }
        hl = (hl + inc) & 0xFFFF; this.h = hl >> 8; this.l = hl & 0xFF; this.b = bc >> 8; this.c = bc & 0xFF;
        if (rep && bc && (z === 0 || !(this.f & 0x40))) { this.pc = (this.pc - 2) & 0xFFFF; return 21; }
        return 16;
      }
      return 8;
    }
    run(cycles) { this.runUntil(this.cyc + cycles); }
    runUntil(end) { while (this.cyc < end) this.step(); }
  }

  // the 68000's part (tools/sound_sim.py)
  class Sound {
    constructor(rom, frame0 = 0, e6 = 0) { this.rom = rom; this.z = new Z80(rom); this.frame = frame0; this.e6 = e6; this.song = null; this.target = null; this.pending = null; }
    resetDriver() {
      const z = this.z; z.ram.set(this.rom.subarray(DRIVER, DRIVER + DRIVER_LEN), 0);
      z.pc = 0; z.halted = false; z.iff = 0; z.im = 0; z.ram[0xE6] = this.e6;
    }
    startSong(addr) {
      this.resetDriver();
      this.song = { start: addr, end: D.u32(this.rom, addr - 4), src: addr + 0x400, dst: 0x1A00, chunk: 0x1A };
      this.z.ram.set(this.rom.subarray(addr, addr + 0x400), 0x1A00);
      this.z.ram[0xDA] = 0x1A; this.z.ram[0x0B] = 0x0D; this.z.ram[0x0A] = 0; this.z.ram[0x57] = 1; this.z.ram[0x58] = 1;
    }
    effect(addr) { this.pending = addr; }           // handed over early in the next frame (HANDOVER cycles after the tick)
    effectNow(addr) { this.z.ram.set(this.rom.subarray(addr, addr + 23), 0x3A); this.z.ram[0x0C] = 6; }
    sample(addr, rate) { this.z.ram[0x17E] = addr >> 16 & 0xFF; this.z.ram[0x17F] = addr >> 8 & 0xFF; this.z.ram[0x180] = addr & 0xFF; this.z.ram[0x18C] = 0; this.z.ram[0x0A] = rate || 1; }
    refill() {
      const s = this.song, z = this.z;
      if (!s || !z.ram[0x0B] || z.ram[0xDA] === s.chunk) return;
      s.chunk = z.ram[0xDA];
      z.ram.set(this.rom.subarray(s.src, s.src + 0x100), s.dst);
      s.src += 0x100; s.dst += 0x100;
      if (s.src === s.end) s.src = s.start;
      if (s.dst >= 0x1E00) s.dst = 0x1A00;
    }
    runFrame() {
      this.e6 = (this.e6 + 1) & 0xFF; this.z.ram[0xE6] = this.e6; this.frame++;
      if (this.frame % 8 === 0) this.refill();
      const n = this.z.log.length; this.target = (this.target === null ? this.z.cyc : this.target) + FRAME_CYCLES;
      if (this.pending !== null) { this.z.runUntil(this.target - FRAME_CYCLES + HANDOVER); this.effectNow(this.pending); this.pending = null; }
      this.z.runUntil(this.target);
      return this.z.log.slice(n);
    }
  }

  const api = { Z80, Sound, DRIVER, DRIVER_LEN, FRAME_CYCLES, HANDOVER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRZ = api;
})(typeof self !== 'undefined' ? self : this);
