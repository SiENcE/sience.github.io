// Sylvan Tale sound: runs the game's OWN sound engine (bank 24 `$4D55`, called once per frame) from the user's ROM in a small Z80
// interpreter, collects the SN76489 / Game Gear stereo port writes per frame, and renders them (PSG synth -> stereo samples, VGM).
// Nothing from the game is embedded: the engine code and the song data are read from the ROM. docs/AUDIO.md has the formats;
// tools/test_sound_js.js checks that the port writes equal the real game's (ggtrace --sndtest --psglog) for all 31 songs and 55 effects.
(function (root) {
  'use strict';
  const BANK = 0x4000, ENGINE = 0x4D55, SILENCE = 0x516E, SONG_BASE = 0x81, N_SONGS = 31, SFX_BASE = 0xA0, N_SFX = 55;
  const RET = 0xFFFF;              // sentinel return address (never executed)

  // ---------------------------------------------------------------- minimal Z80 (the subset the engine uses; unknown opcodes throw)
  const FS = 0x80, FZ = 0x40, FH = 0x10, FP = 0x04, FN = 0x02, FC = 0x01;
  const PAR = new Uint8Array(256); for (let i = 0; i < 256; i++) { let p = 1, v = i; while (v) { p ^= v & 1; v >>= 1; } PAR[i] = p ? FP : 0; }

  class Z80 {
    constructor(read, write, out) {
      this.rd = read; this.wr = write; this.out = out;
      this.a = 0; this.f = 0; this.b = 0; this.c = 0; this.d = 0; this.e = 0; this.h = 0; this.l = 0; this.ix = 0; this.iy = 0; this.sp = 0xDFF0; this.pc = 0;
      this.a2 = 0; this.f2 = 0; this.watch = null; this.hits = 0;
    }
    get hl() { return (this.h << 8) | this.l; } set hl(v) { this.h = (v >> 8) & 255; this.l = v & 255; }
    get bc() { return (this.b << 8) | this.c; } set bc(v) { this.b = (v >> 8) & 255; this.c = v & 255; }
    get de() { return (this.d << 8) | this.e; } set de(v) { this.d = (v >> 8) & 255; this.e = v & 255; }
    get af() { return (this.a << 8) | this.f; } set af(v) { this.a = (v >> 8) & 255; this.f = v & 255; }
    fetch() { const v = this.rd(this.pc); this.pc = (this.pc + 1) & 0xFFFF; return v; }
    fetch16() { const l = this.fetch(); return l | (this.fetch() << 8); }
    rd16(a) { return this.rd(a) | (this.rd((a + 1) & 0xFFFF) << 8); }
    wr16(a, v) { this.wr(a, v & 255); this.wr((a + 1) & 0xFFFF, (v >> 8) & 255); }
    push(v) { this.sp = (this.sp - 2) & 0xFFFF; this.wr16(this.sp, v); }
    pop() { const v = this.rd16(this.sp); this.sp = (this.sp + 2) & 0xFFFF; return v; }

    reg(i) { switch (i) { case 0: return this.b; case 1: return this.c; case 2: return this.d; case 3: return this.e; case 4: return this.h; case 5: return this.l; case 6: return this.rd(this.hl); default: return this.a; } }
    setReg(i, v) { v &= 255; switch (i) { case 0: this.b = v; break; case 1: this.c = v; break; case 2: this.d = v; break; case 3: this.e = v; break; case 4: this.h = v; break; case 5: this.l = v; break; case 6: this.wr(this.hl, v); break; default: this.a = v; } }
    rr(i) { switch (i) { case 0: return this.bc; case 1: return this.de; case 2: return this.hl; default: return this.sp; } }
    setRr(i, v) { v &= 0xFFFF; switch (i) { case 0: this.bc = v; break; case 1: this.de = v; break; case 2: this.hl = v; break; default: this.sp = v; } }
    cond(i) { const f = this.f; switch (i) { case 0: return !(f & FZ); case 1: return !!(f & FZ); case 2: return !(f & FC); case 3: return !!(f & FC); case 4: return !(f & FP); case 5: return !!(f & FP); case 6: return !(f & FS); default: return !!(f & FS); } }

    add8(v, c) { const a = this.a, r = a + v + c, r8 = r & 255; this.f = (r8 & FS) | (r8 ? 0 : FZ) | (((a & 15) + (v & 15) + c) > 15 ? FH : 0) | ((~(a ^ v) & (a ^ r8) & 0x80) ? FP : 0) | (r > 255 ? FC : 0); this.a = r8; }
    sub8(v, c, store) { const a = this.a, r = a - v - c, r8 = r & 255; this.f = (r8 & FS) | (r8 ? 0 : FZ) | (((a & 15) - (v & 15) - c) < 0 ? FH : 0) | (((a ^ v) & (a ^ r8) & 0x80) ? FP : 0) | FN | (r < 0 ? FC : 0); if (store) this.a = r8; }
    alu(op, v) {
      switch (op) {
        case 0: this.add8(v, 0); break;
        case 1: this.add8(v, this.f & FC); break;
        case 2: this.sub8(v, 0, true); break;
        case 3: this.sub8(v, this.f & FC, true); break;
        case 4: this.a &= v; this.f = (this.a & FS) | (this.a ? 0 : FZ) | FH | PAR[this.a]; break;
        case 5: this.a ^= v; this.f = (this.a & FS) | (this.a ? 0 : FZ) | PAR[this.a]; break;
        case 6: this.a |= v; this.f = (this.a & FS) | (this.a ? 0 : FZ) | PAR[this.a]; break;
        default: this.sub8(v, 0, false);
      }
    }
    inc8(v) { const r = (v + 1) & 255; this.f = (this.f & FC) | (r & FS) | (r ? 0 : FZ) | ((v & 15) === 15 ? FH : 0) | (v === 0x7F ? FP : 0); return r; }
    dec8(v) { const r = (v - 1) & 255; this.f = (this.f & FC) | (r & FS) | (r ? 0 : FZ) | ((v & 15) === 0 ? FH : 0) | (v === 0x80 ? FP : 0) | FN; return r; }
    add16(a, b) { const r = a + b; this.f = (this.f & (FS | FZ | FP)) | (((a & 0xFFF) + (b & 0xFFF)) > 0xFFF ? FH : 0) | (r > 0xFFFF ? FC : 0); return r & 0xFFFF; }
    rot(kind, v) {                       // CB-prefix rotate/shift
      let c, r;
      switch (kind) {
        case 0: c = v >> 7; r = ((v << 1) | c) & 255; break;               // rlc
        case 1: c = v & 1; r = (v >> 1) | (c << 7); break;                 // rrc
        case 2: c = v >> 7; r = ((v << 1) | (this.f & FC)) & 255; break;   // rl
        case 3: c = v & 1; r = (v >> 1) | ((this.f & FC) << 7); break;     // rr
        case 4: c = v >> 7; r = (v << 1) & 255; break;                     // sla
        case 5: c = v & 1; r = (v >> 1) | (v & 0x80); break;               // sra
        case 6: c = v >> 7; r = ((v << 1) | 1) & 255; break;               // sll
        default: c = v & 1; r = v >> 1;                                    // srl
      }
      this.f = (r & FS) | (r ? 0 : FZ) | PAR[r] | c; return r;
    }

    // one instruction
    step() {
      const op = this.fetch();
      switch (op >> 6) {
        case 1: if (op === 0x76) throw new Error('halt'); this.setReg((op >> 3) & 7, this.reg(op & 7)); return;
        case 2: this.alu((op >> 3) & 7, this.reg(op & 7)); return;
      }
      switch (op) {
        case 0x00: return;
        case 0x01: case 0x11: case 0x21: case 0x31: this.setRr(op >> 4, this.fetch16()); return;
        case 0x02: this.wr(this.bc, this.a); return;
        case 0x12: this.wr(this.de, this.a); return;
        case 0x0A: this.a = this.rd(this.bc); return;
        case 0x1A: this.a = this.rd(this.de); return;
        case 0x03: case 0x13: case 0x23: case 0x33: this.setRr(op >> 4, this.rr(op >> 4) + 1); return;
        case 0x0B: case 0x1B: case 0x2B: case 0x3B: this.setRr(op >> 4, this.rr(op >> 4) - 1); return;
        case 0x04: case 0x0C: case 0x14: case 0x1C: case 0x24: case 0x2C: case 0x34: case 0x3C: { const i = (op >> 3) & 7; this.setReg(i, this.inc8(this.reg(i))); return; }
        case 0x05: case 0x0D: case 0x15: case 0x1D: case 0x25: case 0x2D: case 0x35: case 0x3D: { const i = (op >> 3) & 7; this.setReg(i, this.dec8(this.reg(i))); return; }
        case 0x06: case 0x0E: case 0x16: case 0x1E: case 0x26: case 0x2E: case 0x36: case 0x3E: this.setReg((op >> 3) & 7, this.fetch()); return;
        case 0x07: { const c = this.a >> 7; this.a = ((this.a << 1) | c) & 255; this.f = (this.f & (FS | FZ | FP)) | c; return; }
        case 0x0F: { const c = this.a & 1; this.a = (this.a >> 1) | (c << 7); this.f = (this.f & (FS | FZ | FP)) | c; return; }
        case 0x17: { const c = this.a >> 7; this.a = ((this.a << 1) | (this.f & FC)) & 255; this.f = (this.f & (FS | FZ | FP)) | c; return; }
        case 0x1F: { const c = this.a & 1; this.a = (this.a >> 1) | ((this.f & FC) << 7); this.f = (this.f & (FS | FZ | FP)) | c; return; }
        case 0x08: { const a = this.a, f = this.f; this.a = this.a2; this.f = this.f2; this.a2 = a; this.f2 = f; return; }
        case 0x09: case 0x19: case 0x29: case 0x39: this.hl = this.add16(this.hl, this.rr(op >> 4)); return;
        case 0x10: { const d = this.fetch(); this.b = (this.b - 1) & 255; if (this.b) this.pc = (this.pc + (d < 128 ? d : d - 256)) & 0xFFFF; return; }
        case 0x18: { const d = this.fetch(); this.pc = (this.pc + (d < 128 ? d : d - 256)) & 0xFFFF; return; }
        case 0x20: case 0x28: case 0x30: case 0x38: { const d = this.fetch(); if (this.cond((op >> 3) & 3)) this.pc = (this.pc + (d < 128 ? d : d - 256)) & 0xFFFF; return; }
        case 0x22: this.wr16(this.fetch16(), this.hl); return;
        case 0x2A: this.hl = this.rd16(this.fetch16()); return;
        case 0x32: this.wr(this.fetch16(), this.a); return;
        case 0x3A: this.a = this.rd(this.fetch16()); return;
        case 0x2F: this.a ^= 255; this.f |= FH | FN; return;
        case 0x37: this.f = (this.f & (FS | FZ | FP)) | FC; return;
        case 0x3F: this.f = (this.f & (FS | FZ | FP)) | ((this.f & FC) ? FH : FC); return;
        case 0xC0: case 0xC8: case 0xD0: case 0xD8: case 0xE0: case 0xE8: case 0xF0: case 0xF8: if (this.cond((op >> 3) & 7)) this.pc = this.pop(); return;
        case 0xC9: this.pc = this.pop(); return;
        case 0xC1: case 0xD1: case 0xE1: this.setRr((op >> 4) & 3, this.pop()); return;
        case 0xF1: this.af = this.pop(); return;
        case 0xC5: case 0xD5: case 0xE5: this.push(this.rr((op >> 4) & 3)); return;
        case 0xF5: this.push(this.af); return;
        case 0xC2: case 0xCA: case 0xD2: case 0xDA: case 0xE2: case 0xEA: case 0xF2: case 0xFA: { const t = this.fetch16(); if (this.cond((op >> 3) & 7)) this.pc = t; return; }
        case 0xC3: this.pc = this.fetch16(); return;
        case 0xC4: case 0xCC: case 0xD4: case 0xDC: case 0xE4: case 0xEC: case 0xF4: case 0xFC: { const t = this.fetch16(); if (this.cond((op >> 3) & 7)) { this.push(this.pc); this.pc = t; } return; }
        case 0xCD: { const t = this.fetch16(); this.push(this.pc); this.pc = t; return; }
        case 0xC6: case 0xCE: case 0xD6: case 0xDE: case 0xE6: case 0xEE: case 0xF6: case 0xFE: this.alu((op >> 3) & 7, this.fetch()); return;
        case 0xE9: this.pc = this.hl; return;
        case 0xEB: { const d = this.de; this.de = this.hl; this.hl = d; return; }
        case 0xF9: this.sp = this.hl; return;
        case 0xD3: this.out(this.fetch(), this.a); return;
        case 0xCB: return this.cb(null);
        case 0xDD: return this.indexed('ix');
        case 0xFD: return this.indexed('iy');
        case 0xED: return this.ed();
        default: throw new Error('unimplemented opcode ' + op.toString(16) + ' at ' + ((this.pc - 1) & 0xFFFF).toString(16));
      }
    }
    cb(addr) {                           // addr = null: register operand, else (ix+d) address (already fetched displacement)
      const op = this.fetch(), r = op & 7, kind = op >> 6, n = (op >> 3) & 7;
      const get = () => addr === null ? this.reg(r) : this.rd(addr), put = v => addr === null ? this.setReg(r, v) : this.wr(addr, v);
      if (kind === 0) { put(this.rot(n, get())); return; }
      const v = get();
      if (kind === 1) { const z = !(v & (1 << n)); this.f = (this.f & FC) | FH | (z ? FZ | FP : 0) | (n === 7 && !z ? FS : 0); return; }
      put(kind === 2 ? v & ~(1 << n) : v | (1 << n));
    }
    indexed(which) {
      const op = this.fetch(), X = () => this[which], setX = v => { this[which] = v & 0xFFFF; };
      const disp = () => { const d = this.fetch(); return (X() + (d < 128 ? d : d - 256)) & 0xFFFF; };
      if (op === 0xCB) { const a = disp(); return this.cb(a); }
      if ((op & 0xC7) === 0x46 && op !== 0x76) { this.setReg((op >> 3) & 7, this.rd(disp())); return; }          // ld r,(ix+d)
      if ((op & 0xF8) === 0x70 && op !== 0x76) { this.wr(disp(), this.reg(op & 7)); return; }                    // ld (ix+d),r
      if ((op & 0xC7) === 0x86) { this.alu((op >> 3) & 7, this.rd(disp())); return; }                              // alu (ix+d)
      switch (op) {
        case 0x21: setX(this.fetch16()); return;
        case 0x22: this.wr16(this.fetch16(), X()); return;
        case 0x2A: setX(this.rd16(this.fetch16())); return;
        case 0x23: setX(X() + 1); return;
        case 0x2B: setX(X() - 1); return;
        case 0x09: case 0x19: case 0x39: setX(this.add16(X(), this.rr(op >> 4))); return;
        case 0x29: setX(this.add16(X(), X())); return;
        case 0x34: { const a = disp(); this.wr(a, this.inc8(this.rd(a))); return; }
        case 0x35: { const a = disp(); this.wr(a, this.dec8(this.rd(a))); return; }
        case 0x36: { const a = disp(); this.wr(a, this.fetch()); return; }
        case 0xE1: setX(this.pop()); return;
        case 0xE5: this.push(X()); return;
        case 0xE9: this.pc = X(); return;
        case 0xF9: this.sp = X(); return;
        case 0xE3: { const t = this.rd16(this.sp); this.wr16(this.sp, X()); setX(t); return; }
        default: throw new Error('unimplemented ' + which + ' opcode ' + op.toString(16) + ' at ' + ((this.pc - 2) & 0xFFFF).toString(16));
      }
    }
    ed() {
      const op = this.fetch();
      switch (op) {
        case 0xA0: { this.wr(this.de, this.rd(this.hl)); this.hl = this.hl + 1; this.de = this.de + 1; this.bc = this.bc - 1; this.f = (this.f & (FS | FZ | FC)) | (this.bc ? FP : 0); return; }
        case 0xB0: { do { this.wr(this.de, this.rd(this.hl)); this.hl = this.hl + 1; this.de = this.de + 1; this.bc = this.bc - 1; } while (this.bc); this.f = this.f & (FS | FZ | FC); return; }
        case 0xB3: { do { this.out(this.c, this.rd(this.hl)); this.hl = this.hl + 1; this.b = (this.b - 1) & 255; } while (this.b); this.f = (this.f & FC) | FZ | FN; return; }
        case 0x44: this.sub8Neg(); return;
        case 0x43: case 0x53: case 0x63: case 0x73: this.wr16(this.fetch16(), this.rr((op >> 4) & 3)); return;
        case 0x4B: case 0x5B: case 0x6B: case 0x7B: this.setRr((op >> 4) & 3, this.rd16(this.fetch16())); return;
        default:
          if ((op & 0xC7) === 0x41) { this.out(this.c, op === 0x71 ? 0 : this.reg((op >> 3) & 7)); return; }   // out (c),r
          throw new Error('unimplemented ED opcode ' + op.toString(16) + ' at ' + ((this.pc - 2) & 0xFFFF).toString(16));
      }
    }
    sub8Neg() { const v = this.a; this.a = 0; this.sub8(v, 0, true); }
    // call `addr` and run until it returns (stack sentinel)
    call(addr, limit) {
      this.sp = (this.sp - 2) & 0xFFFF; this.wr16(this.sp, RET); this.pc = addr;
      let n = 0, lim = limit || 400000;
      const watch = this.watch;
      while (this.pc !== RET) { if (watch && watch[this.pc]) this.hits++; this.step(); if (++n > lim) throw new Error('engine did not return from $' + addr.toString(16)); }
    }
  }

  // ---------------------------------------------------------------- the engine in its own address space
  class Engine {
    constructor(rom) {
      this.rom = rom; this.ram = new Uint8Array(0x2000); this.frameWrites = []; this.frameNo = 0;
      const self = this;
      this.cpu = new Z80(
        a => { a &= 0xFFFF; if (a < 0x4000) return rom[a]; if (a < 0x8000) return rom[24 * BANK + a - 0x4000]; if (a < 0xC000) return rom[25 * BANK + a - 0x8000]; return self.ram[a & 0x1FFF]; },
        (a, v) => { a &= 0xFFFF; if (a >= 0xC000) self.ram[a & 0x1FFF] = v; },
        (p, v) => { p &= 255; if (p === 0x06) self.frameWrites.push(['S', v]); else if (p >= 0x40 && p < 0x80) self.frameWrites.push(['P', v]); });
      this.initWrites = this.reset();
      // the channel read routines ($50D8 tone channels, $56E3 noise channel): a hit means a note / command stream was read this frame
      this.cpu.watch = new Uint8Array(0x10000); this.cpu.watch[0x50D8] = 1; this.cpu.watch[0x56E3] = 1;
    }
    // as the sndtest harness: clean RAM, silence all ($516E)
    reset() {
      this.ram.fill(0); this.frameWrites = []; this.frameNo = 0; this.cpu.sp = 0xDFF0;
      this.run(SILENCE);
      return this.takeWrites();
    }
    run(addr) { this.cpu.call(addr); }
    takeWrites() { const w = this.frameWrites; this.frameWrites = []; return w; }
    // queue a request id like the game's request routine: first free slot of $DD04-$DD06 (bit 7 set = taken)
    request(id) { for (let i = 0; i < 3; i++) { if (!(this.ram[0x1D04 + i] & 0x80)) { this.ram[0x1D04 + i] = id; return; } } }
    // one frame: the per-frame engine entry; returns the PSG / stereo writes of this frame
    frame() { this.run(ENGINE); this.frameNo++; return this.takeWrites(); }
    // channel flag bytes: active music channels $DD40,$DD70,$DDA0,$DDD0 and effect channels $DE00,$DE30,$DE60
    active() { return [0x1D40, 0x1D70, 0x1DA0, 0x1DD0, 0x1E00, 0x1E30, 0x1E60].some(o => this.ram[o] & 0x80); }
    // number of channel reads (note / command streams) so far: the loop detector compares the engine state at frames where it grew
    reads() { return this.cpu.hits; }
    stateKey() {                                           // engine RAM without the tempo accumulator phase ($DD01)
      const k = new Uint8Array(0x190); k.set(this.ram.subarray(0x1D00, 0x1E90)); k[1] = 0; return k;
    }
  }

  // Run request `id` until it ends or loops. Returns { frames: [[kind,value]...] per frame (index = frame), loopStart (frame or null), loopEnd,
  // ended (true when every channel finished) }. Output covers frames 0..loopEnd (one loop pass) or the whole effect plus a short tail.
  function runRequest(rom, id, maxFrames) {
    const eng = new Engine(rom), frames = [];
    eng.request(id);
    const seen = [], max = maxFrames || 20000;
    let prevReads = 0, loopStart = null, loopEnd = null, silent = 0;
    for (let f = 0; f < max; f++) {
      frames.push(f === 0 ? eng.initWrites.concat(eng.frame()) : eng.frame());   // frame numbers as in ggtrace --sndtest (the initial silence belongs to frame 0)
      const idx = f;
      if (eng.reads() !== prevReads) {         // a channel read something: compare the engine state with earlier read frames
        prevReads = eng.reads();
        const key = eng.stateKey();
        let hit = -1;
        for (let i = 0; i < seen.length && hit < 0; i++) { const s = seen[i].key; let same = true; for (let j = 0; j < key.length; j++) if (s[j] !== key[j]) { same = false; break; } if (same) hit = seen[i].frame; }
        if (hit >= 0) { loopStart = hit + 1; loopEnd = idx; break; }
        seen.push({ frame: idx, key });
      }
      if (!eng.active()) { if (++silent >= 20) break; } else silent = 0;
    }
    return { frames, loopStart, loopEnd, ended: loopEnd === null };
  }

  // ---------------------------------------------------------------- SN76489 + Game Gear stereo -> samples
  const CLOCK = 3579545;
  function render(frames, opts) {
    opts = opts || {};
    const rate = opts.rate || 44100, passes = opts.passes || 1, loopStart = opts.loopStart, order = [];
    for (let f = 0; f < frames.length; f++) order.push(f);
    if (loopStart != null) for (let p = 1; p < passes; p++) for (let f = loopStart; f < frames.length; f++) order.push(f);
    const per = rate / 60, n = Math.floor(order.length * per), L = new Float32Array(n), Rr = new Float32Array(n);
    const tone = [0x400, 0x400, 0x400], att = [15, 15, 15, 15], cnt = [0, 0, 0, 0], out = [1, 1, 1, 1];
    let noiseReg = 0, lfsr = 0x8000, latch = [0, 0], stereo = 0xFF, nfreq = 0;
    const amp = []; for (let a = 0; a < 16; a++) amp.push(a === 15 ? 0 : Math.pow(10, -2 * a / 20) * 0.25);
    const ticksPerSample = CLOCK / 16 / rate;           // PSG counter ticks (clk/16) per output sample
    let pos = 0, acc = 0;
    for (let oi = 0; oi < order.length; oi++) {
      for (const [k, v] of frames[order[oi]] || []) {
        if (k === 'S') { stereo = v; continue; }
        let ch, typ;
        if (v & 0x80) { ch = (v >> 5) & 3; typ = (v >> 4) & 1; latch = [ch, typ]; const d = v & 15; if (typ) att[ch] = d; else if (ch < 3) tone[ch] = (tone[ch] & 0x3F0) | d; else { noiseReg = d & 7; lfsr = 0x8000; } }
        else { [ch, typ] = latch; if (typ) att[ch] = v & 15; else if (ch < 3) tone[ch] = ((v & 0x3F) << 4) | (tone[ch] & 15); }
      }
      const end = Math.min(n, Math.floor((oi + 1) * per));
      for (; pos < end; pos++) {
        let l = 0, r = 0;
        acc += ticksPerSample;
        const t = Math.floor(acc); const frac = acc - t; acc = frac;
        // average the channel outputs over the PSG ticks that elapse during this sample
        const sum = [0, 0, 0, 0];
        for (let s = 0; s < t; s++) {
          for (let ch = 0; ch < 3; ch++) { if (--cnt[ch] <= 0) { cnt[ch] = Math.max(tone[ch], 1); out[ch] = -out[ch]; } sum[ch] += out[ch]; }
          const nr = noiseReg & 3, reload = nr === 3 ? Math.max(tone[2], 1) : 16 << nr;
          if (--cnt[3] <= 0) {
            cnt[3] = reload; out[3] = -out[3];
            if (out[3] > 0) { const fb = (noiseReg & 4) ? ((lfsr & 1) ^ ((lfsr >> 3) & 1)) : (lfsr & 1); lfsr = (lfsr >> 1) | (fb << 15); }
          }
          sum[3] += (lfsr & 1) ? 1 : -1;
        }
        if (t > 0) for (let ch = 0; ch < 4; ch++) {
          const s = sum[ch] / t * amp[att[ch]];
          if (stereo & (0x10 << ch)) l += s; if (stereo & (1 << ch)) r += s;
        }
        L[pos] = l; Rr[pos] = r;
      }
    }
    return { rate, left: L, right: Rr, loopStartSample: loopStart != null ? Math.floor(loopStart * per) : null };
  }

  // VGM (SN76489 + GG stereo) of one pass with the loop point
  function vgm(frames, loopStart) {
    const body = []; let loopOff = -1;
    for (let f = 0; f < frames.length; f++) {
      if (loopStart != null && f === loopStart) loopOff = body.length;
      for (const [k, v] of frames[f]) body.push(k === 'S' ? 0x4F : 0x50, v);
      body.push(0x62);
    }
    body.push(0x66);
    const out = new Uint8Array(0x40 + body.length), dv = new DataView(out.buffer), total = frames.length * 735;
    out.set([0x56, 0x67, 0x6D, 0x20]); dv.setUint32(4, out.length - 4, true); dv.setUint32(8, 0x161, true); dv.setUint32(0x0C, CLOCK, true);
    dv.setUint32(0x18, total, true);
    if (loopOff >= 0) { dv.setUint32(0x1C, 0x40 + loopOff - 0x1C, true); dv.setUint32(0x20, total - loopStart * 735, true); }
    dv.setUint32(0x24, 60, true); dv.setUint16(0x28, 9, true); out[0x2A] = 16; dv.setUint32(0x34, 0x0C, true);
    out.set(body, 0x40);
    return out;
  }

  // 16-bit stereo WAV of a render() result
  function wav(r) {
    const n = r.left.length, out = new Uint8Array(44 + n * 4), dv = new DataView(out.buffer);
    const tag = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
    tag(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); tag(8, 'WAVE'); tag(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, r.rate, true); dv.setUint32(28, r.rate * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); tag(36, 'data'); dv.setUint32(40, n * 4, true);
    const q = v => Math.max(-32767, Math.min(32767, Math.round(v * 20000)));
    for (let i = 0; i < n; i++) { dv.setInt16(44 + i * 4, q(r.left[i]), true); dv.setInt16(46 + i * 4, q(r.right[i]), true); }
    return out;
  }

  const api = { Z80, Engine, runRequest, render, vgm, wav, CLOCK, SONG_BASE, N_SONGS, SFX_BASE, N_SFX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLSND = api;
})(typeof self !== 'undefined' ? self : this);
