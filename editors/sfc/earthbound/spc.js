/* Copied from the Shadowrun project (same SNES audio hardware); the audio code is shared hardware, nothing game specific in this file. */
/* SNES audio hardware in JS: SPC700 CPU + timers + the 4 CPU ports + S-DSP (per-clock model).
   Port of the C core of snesrecomp (runner/src/snes/spc.c, apu.c, dsp.c [register file + Gaussian table], dsp_clock.c) as driven by
   tools/spcserver (the per-clock DSP is the default path there). Tested sample-exact against it by tools/test_audio.js.
   Exports root.EBSPC = { Apu, Dsp }.

   Time: run(cycles) advances the APU by cycles of 1.024 MHz; every 32 cycles the DSP emits one stereo sample (32000 Hz).
   The model is cycle-exact in the same way as the C core: an opcode executes at its first cycle, a timer / DSP register access
   on cycle k of the opcode first brings the timers / the DSP forward to that cycle (`timerAhead`, `dspAhead`).
   Differences to the C core (all in cases the C core gets wrong, none is reached by the Shadowrun driver): DIV follows the
   hardware algorithm (also for quotients > 255), ADDW computes H without the spurious carry-in. */
(function (root) {
  'use strict';

  // 64-byte IPL boot ROM (apu.c bootRom), visible at $FFC0-$FFFF while CONTROL bit 7 is set
  const BOOT_ROM = new Uint8Array([
    0xcd, 0xef, 0xbd, 0xe8, 0x00, 0xc6, 0x1d, 0xd0, 0xfc, 0x8f, 0xaa, 0xf4, 0x8f, 0xbb, 0xf5, 0x78,
    0xcc, 0xf4, 0xd0, 0xfb, 0x2f, 0x19, 0xeb, 0xf4, 0xd0, 0xfc, 0x7e, 0xf4, 0xd0, 0x0b, 0xe4, 0xf5,
    0xcb, 0xf4, 0xd7, 0x00, 0xfc, 0xd0, 0xf3, 0xab, 0x01, 0x10, 0xef, 0x7e, 0xf4, 0x10, 0xeb, 0xba,
    0xf6, 0xda, 0x00, 0xba, 0xf4, 0xc4, 0xf4, 0xdd, 0x5d, 0xd0, 0xdb, 0x1f, 0x00, 0x00, 0xc0, 0xff]);

  // cycles per opcode (spc.c cyclesPerOpcode); taken branches add 2
  const CYCLES = new Uint8Array([
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 5, 4, 5, 4, 6, 8,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 6, 5, 2, 2, 4, 6,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 5, 4, 5, 4, 5, 4,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 6, 5, 2, 2, 3, 8,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 4, 4, 5, 4, 6, 6,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 4, 5, 2, 2, 4, 3,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 4, 4, 5, 4, 5, 5,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 5, 5, 2, 2, 3, 6,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 5, 4, 5, 2, 4, 5,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 5, 5, 2, 2, 12, 5,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 6, 4, 4, 5, 2, 4, 4,
    2, 8, 4, 5, 4, 5, 5, 6, 5, 5, 5, 5, 2, 2, 3, 4,
    2, 8, 4, 5, 4, 5, 4, 7, 2, 5, 6, 4, 5, 2, 4, 9,
    2, 8, 4, 5, 5, 6, 6, 7, 4, 5, 5, 5, 2, 2, 6, 3,
    2, 8, 4, 5, 3, 4, 3, 6, 2, 4, 5, 3, 4, 3, 4, 3,
    2, 8, 4, 5, 4, 5, 5, 6, 3, 4, 5, 4, 2, 2, 4, 3]);

  // Gaussian interpolation table (dsp.c gaussValues)
  const GAUSS = new Uint16Array([
    0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000, 0x000,
    0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x001, 0x002, 0x002, 0x002, 0x002, 0x002,
    0x002, 0x002, 0x003, 0x003, 0x003, 0x003, 0x003, 0x004, 0x004, 0x004, 0x004, 0x004, 0x005, 0x005, 0x005, 0x005,
    0x006, 0x006, 0x006, 0x006, 0x007, 0x007, 0x007, 0x008, 0x008, 0x008, 0x009, 0x009, 0x009, 0x00A, 0x00A, 0x00A,
    0x00B, 0x00B, 0x00B, 0x00C, 0x00C, 0x00D, 0x00D, 0x00E, 0x00E, 0x00F, 0x00F, 0x00F, 0x010, 0x010, 0x011, 0x011,
    0x012, 0x013, 0x013, 0x014, 0x014, 0x015, 0x015, 0x016, 0x017, 0x017, 0x018, 0x018, 0x019, 0x01A, 0x01B, 0x01B,
    0x01C, 0x01D, 0x01D, 0x01E, 0x01F, 0x020, 0x020, 0x021, 0x022, 0x023, 0x024, 0x024, 0x025, 0x026, 0x027, 0x028,
    0x029, 0x02A, 0x02B, 0x02C, 0x02D, 0x02E, 0x02F, 0x030, 0x031, 0x032, 0x033, 0x034, 0x035, 0x036, 0x037, 0x038,
    0x03A, 0x03B, 0x03C, 0x03D, 0x03E, 0x040, 0x041, 0x042, 0x043, 0x045, 0x046, 0x047, 0x049, 0x04A, 0x04C, 0x04D,
    0x04E, 0x050, 0x051, 0x053, 0x054, 0x056, 0x057, 0x059, 0x05A, 0x05C, 0x05E, 0x05F, 0x061, 0x063, 0x064, 0x066,
    0x068, 0x06A, 0x06B, 0x06D, 0x06F, 0x071, 0x073, 0x075, 0x076, 0x078, 0x07A, 0x07C, 0x07E, 0x080, 0x082, 0x084,
    0x086, 0x089, 0x08B, 0x08D, 0x08F, 0x091, 0x093, 0x096, 0x098, 0x09A, 0x09C, 0x09F, 0x0A1, 0x0A3, 0x0A6, 0x0A8,
    0x0AB, 0x0AD, 0x0AF, 0x0B2, 0x0B4, 0x0B7, 0x0BA, 0x0BC, 0x0BF, 0x0C1, 0x0C4, 0x0C7, 0x0C9, 0x0CC, 0x0CF, 0x0D2,
    0x0D4, 0x0D7, 0x0DA, 0x0DD, 0x0E0, 0x0E3, 0x0E6, 0x0E9, 0x0EC, 0x0EF, 0x0F2, 0x0F5, 0x0F8, 0x0FB, 0x0FE, 0x101,
    0x104, 0x107, 0x10B, 0x10E, 0x111, 0x114, 0x118, 0x11B, 0x11E, 0x122, 0x125, 0x129, 0x12C, 0x130, 0x133, 0x137,
    0x13A, 0x13E, 0x141, 0x145, 0x148, 0x14C, 0x150, 0x153, 0x157, 0x15B, 0x15F, 0x162, 0x166, 0x16A, 0x16E, 0x172,
    0x176, 0x17A, 0x17D, 0x181, 0x185, 0x189, 0x18D, 0x191, 0x195, 0x19A, 0x19E, 0x1A2, 0x1A6, 0x1AA, 0x1AE, 0x1B2,
    0x1B7, 0x1BB, 0x1BF, 0x1C3, 0x1C8, 0x1CC, 0x1D0, 0x1D5, 0x1D9, 0x1DD, 0x1E2, 0x1E6, 0x1EB, 0x1EF, 0x1F3, 0x1F8,
    0x1FC, 0x201, 0x205, 0x20A, 0x20F, 0x213, 0x218, 0x21C, 0x221, 0x226, 0x22A, 0x22F, 0x233, 0x238, 0x23D, 0x241,
    0x246, 0x24B, 0x250, 0x254, 0x259, 0x25E, 0x263, 0x267, 0x26C, 0x271, 0x276, 0x27B, 0x280, 0x284, 0x289, 0x28E,
    0x293, 0x298, 0x29D, 0x2A2, 0x2A6, 0x2AB, 0x2B0, 0x2B5, 0x2BA, 0x2BF, 0x2C4, 0x2C9, 0x2CE, 0x2D3, 0x2D8, 0x2DC,
    0x2E1, 0x2E6, 0x2EB, 0x2F0, 0x2F5, 0x2FA, 0x2FF, 0x304, 0x309, 0x30E, 0x313, 0x318, 0x31D, 0x322, 0x326, 0x32B,
    0x330, 0x335, 0x33A, 0x33F, 0x344, 0x349, 0x34E, 0x353, 0x357, 0x35C, 0x361, 0x366, 0x36B, 0x370, 0x374, 0x379,
    0x37E, 0x383, 0x388, 0x38C, 0x391, 0x396, 0x39B, 0x39F, 0x3A4, 0x3A9, 0x3AD, 0x3B2, 0x3B7, 0x3BB, 0x3C0, 0x3C5,
    0x3C9, 0x3CE, 0x3D2, 0x3D7, 0x3DC, 0x3E0, 0x3E5, 0x3E9, 0x3ED, 0x3F2, 0x3F6, 0x3FB, 0x3FF, 0x403, 0x408, 0x40C,
    0x410, 0x415, 0x419, 0x41D, 0x421, 0x425, 0x42A, 0x42E, 0x432, 0x436, 0x43A, 0x43E, 0x442, 0x446, 0x44A, 0x44E,
    0x452, 0x455, 0x459, 0x45D, 0x461, 0x465, 0x468, 0x46C, 0x470, 0x473, 0x477, 0x47A, 0x47E, 0x481, 0x485, 0x488,
    0x48C, 0x48F, 0x492, 0x496, 0x499, 0x49C, 0x49F, 0x4A2, 0x4A6, 0x4A9, 0x4AC, 0x4AF, 0x4B2, 0x4B5, 0x4B7, 0x4BA,
    0x4BD, 0x4C0, 0x4C3, 0x4C5, 0x4C8, 0x4CB, 0x4CD, 0x4D0, 0x4D2, 0x4D5, 0x4D7, 0x4D9, 0x4DC, 0x4DE, 0x4E0, 0x4E3,
    0x4E5, 0x4E7, 0x4E9, 0x4EB, 0x4ED, 0x4EF, 0x4F1, 0x4F3, 0x4F5, 0x4F6, 0x4F8, 0x4FA, 0x4FB, 0x4FD, 0x4FF, 0x500,
    0x502, 0x503, 0x504, 0x506, 0x507, 0x508, 0x50A, 0x50B, 0x50C, 0x50D, 0x50E, 0x50F, 0x510, 0x511, 0x511, 0x512,
    0x513, 0x514, 0x514, 0x515, 0x516, 0x516, 0x517, 0x517, 0x517, 0x518, 0x518, 0x518, 0x518, 0x518, 0x519, 0x519]);

  // shared rate counter: period and phase of the 31 rates (dsp_clock.c rate_due)
  const PERIOD = new Uint16Array([0, 2048, 1536, 1280, 1024, 768, 640, 512, 384, 320, 256, 192, 160, 128, 96, 80,
    64, 48, 40, 32, 24, 20, 16, 12, 10, 8, 6, 5, 4, 3, 2, 1]);
  const PHASE = new Uint16Array([0, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536,
    0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 536, 0, 1040, 0, 0]);

  // which voice steps run on each of the 32 clocks: {voice, step} x 3, voice 9 = none, step 31/32/33 = 3a/3b/3c
  const SCHED_SRC = [
    [[0, 5], [1, 2], [9, 0]], [[0, 6], [1, 3], [9, 0]], [[0, 7], [1, 4], [3, 1]], [[0, 8], [1, 5], [2, 2]],
    [[0, 9], [1, 6], [2, 3]], [[1, 7], [2, 4], [4, 1]], [[1, 8], [2, 5], [3, 2]], [[1, 9], [2, 6], [3, 3]],
    [[2, 7], [3, 4], [5, 1]], [[2, 8], [3, 5], [4, 2]], [[2, 9], [3, 6], [4, 3]], [[3, 7], [4, 4], [6, 1]],
    [[3, 8], [4, 5], [5, 2]], [[3, 9], [4, 6], [5, 3]], [[4, 7], [5, 4], [7, 1]], [[4, 8], [5, 5], [6, 2]],
    [[4, 9], [5, 6], [6, 3]], [[0, 1], [5, 7], [6, 4]], [[5, 8], [6, 5], [7, 2]], [[5, 9], [6, 6], [7, 3]],
    [[1, 1], [6, 7], [7, 4]], [[6, 8], [7, 5], [0, 2]], [[0, 31], [6, 9], [7, 6]], [[7, 7], [9, 0], [9, 0]],
    [[7, 8], [9, 0], [9, 0]], [[0, 32], [7, 9], [9, 0]], [[9, 0], [9, 0], [9, 0]], [[9, 0], [9, 0], [9, 0]],
    [[9, 0], [9, 0], [9, 0]], [[9, 0], [9, 0], [9, 0]], [[0, 33], [9, 0], [9, 0]], [[0, 4], [2, 1], [9, 0]]];
  const SCHED = new Uint8Array(32 * 6);
  SCHED_SRC.forEach((row, i) => row.forEach((e, j) => { SCHED[i * 6 + j * 2] = e[0]; SCHED[i * 6 + j * 2 + 1] = e[1]; }));

  const M_RELEASE = 0, M_ATTACK = 1, M_DECAY = 2, M_SUSTAIN = 3;
  const RING = 16384;          // output FIFO capacity in stereo frames (power of two)

  const clamp16 = v => (v < -0x8000 ? -0x8000 : v > 0x7fff ? 0x7fff : v);

  /* ---------------------------------------------------------------- S-DSP (dsp_clock.c) */
  class Dsp {
    constructor(aram) {
      this.aram = aram;                       // the APU's 64 KB (BRR, directory, echo)
      this.ram = new Uint8Array(128);         // what the SPC reads from $F3 (dsp.c ram)
      this.regs = new Uint8Array(128);        // the registers as the steps read them (clk.regs)
      this.env = new Int32Array(8); this.envPrev = new Int32Array(8); this.pos = new Int32Array(8);
      this.mode = new Uint8Array(8); this.brrAdr = new Uint16Array(8); this.brrOff = new Uint8Array(8);
      this.konDelay = new Uint8Array(8); this.envx = new Uint8Array(8); this.bufPos = new Uint8Array(8);
      this.buf = new Int16Array(8 * 12);      // decoded samples per voice, a ring of three groups of 4
      this.echoHist = new Int16Array(16);     // [8][2]
      this.ring = new Int16Array(RING * 2);   // output FIFO
      this.wr = 0; this.rd = 0;
      this.reset();
    }

    reset() {
      this.ram.fill(0); this.regs.fill(0);
      this.env.fill(0); this.envPrev.fill(0); this.pos.fill(0); this.mode.fill(0); this.brrAdr.fill(0); this.brrOff.fill(0);
      this.konDelay.fill(0); this.envx.fill(0); this.bufPos.fill(0); this.buf.fill(0); this.echoHist.fill(0);
      this.step = 0; this.counter = 0; this.noise = 0x4000;
      this.outxBuf = 0; this.envxBuf = 0; this.endxBuf = 0; this.voiceOut = 0;
      this.out0 = 0; this.out1 = 0; this.pitch = 0; this.dirAdr = 0; this.nextAdr = 0;
      this.dir = 0; this.non = 0; this.pmon = 0; this.eon = 0; this.kon = 0; this.konNew = 0; this.kof = 0;
      this.srcn = 0; this.brrHeader = 0; this.brrData = 0; this.looped = 0; this.adsr1 = 0;
      this.echoIn0 = 0; this.echoIn1 = 0; this.echoOut0 = 0; this.echoOut1 = 0;
      this.echoPtr = 0; this.echoLen = 0; this.echoOff = 0; this.echoHistPos = 0; this.esa = 0; this.echoOn = false;
      this.regs[0x6c] = 0xe0;                 // acts as if FLG were $E0 after reset, reads back what was written
      this.everyOther = 1;
      this.wr = 0; this.rd = 0;
    }

    read(adr) { return this.ram[adr & 0x7f]; }

    // an SPC write to a DSP register (dsp.c dsp_write + dsp_clockWrite)
    write(adr, val) {
      this.regs[adr] = val; this.ram[adr] = val;
      const lo = adr & 15;
      if (lo === 8) this.envxBuf = val;
      else if (lo === 9) this.outxBuf = val;
      else if (adr === 0x4c) this.konNew = val;
      else if (adr === 0x7c) { this.endxBuf = 0; this.regs[0x7c] = 0; this.ram[0x7c] = 0; }
    }

    available() { return this.wr - this.rd; }

    // the global rate counter: does an event of `rate` (0-31) happen on this sample?
    rateDue(rate) {
      if (!rate) return false;
      return (this.counter + PHASE[rate]) % PERIOD[rate] === 0;
    }

    brrDecode4(v) {
      const aram = this.aram, buf = this.buf, base = v * 12;
      const bp = this.bufPos[v];
      const second = aram[(this.brrAdr[v] + this.brrOff[v] + 1) & 0xffff];
      const data = this.brrData;
      const shift = this.brrHeader >> 4, filter = (this.brrHeader >> 2) & 3;
      let p1 = buf[base + (bp + 11) % 12] >> 1;
      let p2 = buf[base + (bp + 10) % 12] >> 1;
      for (let i = 0; i < 4; i++) {
        const nib = i === 0 ? data >> 4 : i === 1 ? data & 15 : i === 2 ? second >> 4 : second & 15;
        const d = nib >= 8 ? nib - 16 : nib;
        let s = shift > 12 ? (d < 0 ? -0x800 : 0) : (d * (1 << shift)) >> 1;
        if (filter === 1) s += p1 + (-p1 >> 4);
        else if (filter === 2) s += 2 * p1 + ((-3 * p1) >> 5) - p2 + (p2 >> 4);
        else if (filter === 3) s += 2 * p1 + ((-13 * p1) >> 6) - p2 + ((3 * p2) >> 4);
        const out = clamp16(s) * 2;
        buf[base + bp + i] = out;               // Int16Array store keeps the low 16 bits (15-bit sample shifted left)
        p2 = p1;
        p1 = ((out << 16) >> 16) >> 1;
      }
      this.bufPos[v] = bp >= 8 ? 0 : bp + 4;
    }

    gauss4(v) {
      const buf = this.buf, base = v * 12;
      const i = (this.pos[v] >> 12) + this.bufPos[v], f = (this.pos[v] >> 4) & 0xff;
      let sum = (((GAUSS[255 - f] * buf[base + i % 12]) >> 11) + ((GAUSS[511 - f] * buf[base + (i + 1) % 12]) >> 11) +
                 ((GAUSS[256 + f] * buf[base + (i + 2) % 12]) >> 11));
      sum = (sum << 16) >> 16;
      sum += (GAUSS[f] * buf[base + (i + 3) % 12]) >> 11;
      return clamp16(sum) & ~1;
    }

    envelope(v) {
      const regs = this.regs;
      let e = this.env[v];
      if (this.mode[v] === M_RELEASE) { this.env[v] = e > 8 ? e - 8 : 0; return; }
      let rate, level;                           // level: the byte whose top 3 bits are the sustain level
      if (this.adsr1 & 0x80) {
        const adsr2 = regs[(v << 4) | 6];
        level = adsr2;
        if (this.mode[v] === M_ATTACK) {
          const a = this.adsr1 & 15;
          rate = a === 15 ? 31 : a * 2 + 1;
          e += a === 15 ? 1024 : 32;
        } else {
          e -= ((e - 1) >> 8) + 1;
          rate = this.mode[v] === M_DECAY ? (((this.adsr1 >> 4) & 7) * 2 + 16) : (adsr2 & 31);
        }
      } else {
        const gain = regs[(v << 4) | 7];
        level = gain;
        if (gain & 0x80) {
          rate = gain & 31;
          switch (gain & 0x60) {
            case 0x00: e -= 32; break;
            case 0x20: e -= ((e - 1) >> 8) + 1; break;
            case 0x40: e += 32; break;
            default: e += (this.envPrev[v] & 0xffff) < 0x600 ? 32 : 8; break;
          }
        } else {
          e = gain << 4;
          rate = 31;
        }
      }
      if (this.mode[v] === M_DECAY && (e >> 8) === (level >> 5)) this.mode[v] = M_SUSTAIN;
      this.envPrev[v] = e;
      if (e < 0 || e > 0x7ff) {
        e = e < 0 ? 0 : 0x7ff;
        if (this.mode[v] === M_ATTACK) this.mode[v] = M_DECAY;
      }
      if (this.rateDue(rate)) this.env[v] = e;
    }

    mix(v, side) {
      const vol = (this.regs[(v << 4) | side] << 24) >> 24;
      const o = (this.voiceOut * vol) >> 7;
      if (side === 0) {
        this.out0 = clamp16(this.out0 + o);
        if (this.eon & (1 << v)) this.echoOut0 = clamp16(this.echoOut0 + o);
      } else {
        this.out1 = clamp16(this.out1 + o);
        if (this.eon & (1 << v)) this.echoOut1 = clamp16(this.echoOut1 + o);
      }
    }

    voiceStep(v, s) {
      const regs = this.regs;
      switch (s) {
        case 1:
          this.dirAdr = (this.dir * 0x100 + this.srcn * 4) & 0xffff;     // the SRCN latched one voice earlier
          this.srcn = regs[(v << 4) | 4];
          break;
        case 2: {
          const a = (this.dirAdr + (this.konDelay[v] ? 0 : 2)) & 0xffff;  // start address on key-on, else the loop address
          this.nextAdr = this.aram[a] | (this.aram[(a + 1) & 0xffff] << 8);
          this.adsr1 = regs[(v << 4) | 5];
          this.pitch = regs[(v << 4) | 2];
          break;
        }
        case 3:
          this.step3a(v); this.step3b(v); this.step3c(v);
          break;
        case 31: this.step3a(v); break;
        case 32: this.step3b(v); break;
        case 33: this.step3c(v); break;
        case 4: {
          this.looped = 0;
          if (this.pos[v] >= 0x4000) {
            this.brrDecode4(v);
            if (this.brrOff[v] >= 7) {
              if (this.brrHeader & 1) { this.brrAdr[v] = this.nextAdr; this.looped = 1 << v; }
              else this.brrAdr[v] += 9;
              this.brrOff[v] = 1;
            } else {
              this.brrOff[v] += 2;
            }
          }
          let p = (this.pos[v] & 0x3fff) + this.pitch;
          if (p > 0x7fff) p = 0x7fff;
          this.pos[v] = p;
          this.mix(v, 0);
          break;
        }
        case 5: {
          this.mix(v, 1);
          let endx = regs[0x7c] | this.looped;
          if (this.konDelay[v] === 5) endx &= ~(1 << v);
          this.endxBuf = endx & 0xff;
          break;
        }
        case 6: this.outxBuf = (this.voiceOut >> 8) & 0xff; break;
        case 7:
          regs[0x7c] = this.endxBuf; this.ram[0x7c] = this.endxBuf;
          this.envxBuf = this.envx[v];
          break;
        case 8: regs[(v << 4) | 9] = this.outxBuf; this.ram[(v << 4) | 9] = this.outxBuf; break;
        case 9: regs[(v << 4) | 8] = this.envxBuf; this.ram[(v << 4) | 8] = this.envxBuf; break;
      }
    }

    step3a(v) { this.pitch |= (this.regs[(v << 4) | 3] & 0x3f) << 8; }
    step3b(v) {
      this.brrHeader = this.aram[this.brrAdr[v]];
      this.brrData = this.aram[(this.brrAdr[v] + this.brrOff[v]) & 0xffff];
    }
    step3c(v) {
      if (this.pmon & (1 << v)) this.pitch += ((this.voiceOut >> 5) * this.pitch) >> 10;
      if (this.konDelay[v]) {
        if (this.konDelay[v] === 5) {
          this.brrAdr[v] = this.nextAdr;
          this.brrOff[v] = 1;
          this.bufPos[v] = 0;
          this.brrHeader = 0;
        }
        this.env[v] = 0;
        this.envPrev[v] = 0;
        this.konDelay[v]--;
        this.pos[v] = (this.konDelay[v] & 3) ? 0x4000 : 0;
        this.pitch = 0;
      }
      let s = this.gauss4(v);
      if (this.non & (1 << v)) s = ((this.noise * 2) << 16) >> 16;
      this.voiceOut = ((s * this.env[v]) >> 11) & ~1;
      this.envx[v] = (this.env[v] >> 4) & 0xff;
      if ((this.regs[0x6c] & 0x80) || (this.brrHeader & 3) === 1) {
        this.mode[v] = M_RELEASE;
        this.env[v] = 0;
      }
      if (this.everyOther) {
        if (this.kof & (1 << v)) this.mode[v] = M_RELEASE;
        if (this.kon & (1 << v)) { this.konDelay[v] = 5; this.mode[v] = M_ATTACK; }
      }
      if (!this.konDelay[v]) this.envelope(v);
    }

    /* echo, clocks 22-30 */
    fir(tap, side) {
      return (this.echoHist[(((this.echoHistPos + tap + 1) & 7) << 1) | side] * ((this.regs[0x0f + (tap << 4)] << 24) >> 24)) >> 6;
    }
    echoRead(a) { return (((this.aram[a] | (this.aram[(a + 1) & 0xffff] << 8)) << 16) >> 16); }
    echoWrite(a, v) { this.aram[a] = v & 0xff; this.aram[(a + 1) & 0xffff] = (v >> 8) & 0xff; }

    echoClock(clock) {
      const regs = this.regs;
      switch (clock) {
        case 22:
          this.echoHistPos = (this.echoHistPos + 1) & 7;
          this.echoPtr = ((this.esa << 8) + this.echoOff) & 0xffff;
          this.echoHist[this.echoHistPos << 1] = this.echoRead(this.echoPtr) >> 1;
          this.echoIn0 = this.fir(0, 0);
          this.echoIn1 = this.fir(0, 1);
          break;
        case 23:
          this.echoHist[(this.echoHistPos << 1) | 1] = this.echoRead((this.echoPtr + 2) & 0xffff) >> 1;
          this.echoIn0 += this.fir(1, 0) + this.fir(2, 0);
          this.echoIn1 += this.fir(1, 1) + this.fir(2, 1);
          break;
        case 24:
          this.echoIn0 += this.fir(3, 0) + this.fir(4, 0) + this.fir(5, 0);
          this.echoIn1 += this.fir(3, 1) + this.fir(4, 1) + this.fir(5, 1);
          break;
        case 25: {
          let partial = ((this.echoIn0 + this.fir(6, 0)) << 16) >> 16;
          this.echoIn0 = clamp16(partial + ((this.fir(7, 0) << 16) >> 16)) & ~1;
          partial = ((this.echoIn1 + this.fir(6, 1)) << 16) >> 16;
          this.echoIn1 = clamp16(partial + ((this.fir(7, 1) << 16) >> 16)) & ~1;
          break;
        }
        case 26: {
          const mvl = (regs[0x0c] << 24) >> 24, evl = (regs[0x2c] << 24) >> 24, efb = (regs[0x0d] << 24) >> 24;
          this.out0 = clamp16(((this.out0 * mvl) >> 7) + ((this.echoIn0 * evl) >> 7));
          this.echoOut0 = clamp16(this.echoOut0 + (((this.echoIn0 * efb) >> 7) << 16 >> 16)) & ~1;
          this.echoOut1 = clamp16(this.echoOut1 + (((this.echoIn1 * efb) >> 7) << 16 >> 16)) & ~1;
          break;
        }
        case 27: {
          const mvr = (regs[0x1c] << 24) >> 24, evr = (regs[0x3c] << 24) >> 24;
          this.out1 = clamp16(((this.out1 * mvr) >> 7) + ((this.echoIn1 * evr) >> 7));
          break;
        }
        case 28:
          this.echoOn = !(regs[0x6c] & 0x20);
          break;
        case 29:
          if (this.echoOff === 0) this.echoLen = (regs[0x7d] & 15) << 11;
          this.echoOff = (this.echoOff + 4) & 0xffff;
          if (this.echoOff >= this.echoLen) this.echoOff = 0;
          if (this.echoOn) this.echoWrite(this.echoPtr, this.echoOut0);
          this.echoOut0 = 0;
          this.esa = regs[0x6d];
          this.echoOn = !(regs[0x6c] & 0x20);
          break;
        case 30:
          if (this.echoOn) this.echoWrite((this.echoPtr + 2) & 0xffff, this.echoOut1);
          this.echoOut1 = 0;
          break;
      }
    }

    emit() {
      let l = this.out0, r = this.out1;
      if (this.regs[0x6c] & 0x40) l = r = 0;
      this.out0 = 0; this.out1 = 0;
      if (this.wr - this.rd >= RING) this.rd = this.wr - RING + 1;    // overflow: drop the oldest
      const w = (this.wr & (RING - 1)) << 1;
      this.ring[w] = l; this.ring[w + 1] = r;
      this.wr++;
    }

    // one SPC clock of the DSP
    clock() {
      const regs = this.regs;
      const clock = this.step;
      this.step = (clock + 1) & 31;
      if (clock === 27) this.pmon = regs[0x2d] & 0xfe;                // voice 0 has no pitch modulation
      else if (clock === 28) { this.dir = regs[0x5d]; this.non = regs[0x3d]; this.eon = regs[0x4d]; }
      else if (clock === 29) { this.everyOther ^= 1; if (this.everyOther) this.konNew &= ~this.kon & 0xff; }
      else if (clock === 30) {
        if (this.everyOther) { this.kon = this.konNew; this.kof = regs[0x5c]; }
        this.counter = this.counter ? this.counter - 1 : 0x77ff;
        if (this.rateDue(regs[0x6c] & 31)) this.noise = (((this.noise << 14) ^ (this.noise << 13)) & 0x4000) ^ (this.noise >> 1);
      }
      const k = clock * 6;
      let v = SCHED[k];
      if (v < 8) this.voiceStep(v, SCHED[k + 1]);
      v = SCHED[k + 2];
      if (v < 8) this.voiceStep(v, SCHED[k + 3]);
      v = SCHED[k + 4];
      if (v < 8) this.voiceStep(v, SCHED[k + 5]);
      if (clock >= 22 && clock <= 30) this.echoClock(clock);
      if (clock === 27) this.emit();
    }
  }

  /* ---------------------------------------------------------------- SPC700 + timers + ports (spc.c, apu.c) */
  class Apu {
    constructor() {
      this.ram = new Uint8Array(65536);
      this.dsp = new Dsp(this.ram);
      this.inPorts = new Uint8Array(6);        // $F4-$F7 as the SPC reads them, + $F8/$F9 (two bytes of RAM)
      this.outPorts = new Uint8Array(4);       // what the SPC wrote to $F4-$F7
      this.tCycles = new Uint8Array(3); this.tDiv = new Uint8Array(3); this.tTarget = new Uint8Array(3);
      this.tCounter = new Uint8Array(3); this.tEnabled = new Uint8Array(3); this.timerAhead = new Uint8Array(3);
      this.reset();
    }

    // power-on: IPL ROM mapped, RAM and DSP cleared
    reset() {
      this.romReadable = true;
      this.a = 0; this.x = 0; this.y = 0; this.sp = 0; this.pc = 0;
      this.c = 0; this.z = 0; this.v = 0; this.n = 0; this.i = 0; this.h = 0; this.p = 0; this.b = 0;
      this.stopped = false; this.cyclesUsed = 0; this.busIdx = 0; this.op = 0; this.hwm = 0; this.accessCycle = 0;
      this.srcAdr = 0; this.bitAdr = 0;
      this.pc = BOOT_ROM[0x3e] | (BOOT_ROM[0x3f] << 8);                 // reset vector, read from the IPL ROM
      this.dsp.reset();
      this.ram.fill(0);
      this.dspAdr = 0;
      this.inPorts.fill(0); this.outPorts.fill(0);
      for (let i = 0; i < 3; i++) {
        this.tCycles[i] = (i === 2 ? 16 : 128) - 1;                     // a timer ticks on the last cycle of each period
        this.tDiv[i] = 0; this.tTarget[i] = 0; this.tCounter[i] = 0; this.tEnabled[i] = 0; this.timerAhead[i] = 0;
      }
      this.cpuCyclesLeft = 3;                                           // the IPL's first $F4 access lands on cycle 2400
      this.dspAhead = 0;
    }

    /* ---- the CPU side (65816) */
    writePort(p, v) { this.inPorts[p & 3] = v & 0xff; }
    readPort(p) { return this.outPorts[p & 3]; }
    dspRegs() { return this.dsp.ram.slice(0, 128); }

    /* ---- time */
    run(n) {
      while (n > 0) {
        if (this.cpuCyclesLeft === 0) this.cpuCyclesLeft = this.runOpcode();
        let m = this.cpuCyclesLeft;
        if (m > n) m = n;
        this.cpuCyclesLeft -= m;
        n -= m;
        // the DSP and the timers see these m cycles (minus what an access inside the opcode already stepped)
        let d = this.dspAhead;
        if (d > m) d = m;
        this.dspAhead -= d;
        for (let k = m - d; k > 0; k--) this.dsp.clock();
        for (let t = 0; t < 3; t++) {
          let s = this.timerAhead[t];
          if (s > m) s = m;
          this.timerAhead[t] -= s;
          if (m - s) this.timerSteps(t, m - s);
        }
      }
    }

    // n cycles of timer t: every `period` cycles the stage-2 divider counts; at its target the 4-bit counter increments
    timerSteps(t, n) {
      let c = this.tCycles[t];
      if (n <= c) { this.tCycles[t] = c - n; return; }
      n -= c;
      const period = t === 2 ? 16 : 128;
      const ticks = Math.floor((n + period - 1) / period);
      this.tCycles[t] = (period - (n % period)) % period;
      if (this.tEnabled[t]) {
        let div = this.tDiv[t], cnt = this.tCounter[t];
        const target = this.tTarget[t];
        for (let k = 0; k < ticks; k++) {
          div = (div + 1) & 0xff;
          if (div === target) { div = 0; cnt = (cnt + 1) & 15; }
        }
        this.tDiv[t] = div; this.tCounter[t] = cnt;
      }
    }

    // frames of stereo output at 32 kHz (interleaved L,R), continuing the stream; runs frames*32 APU cycles
    generate(frames) {
      const out = new Int16Array(frames * 2), dsp = this.dsp;
      let pos = 0;
      while (pos < frames) {
        const n = Math.min(frames - pos, RING >> 1);
        let have = dsp.wr - dsp.rd;
        while (have < n) { this.run((n - have) * 32); have = dsp.wr - dsp.rd; }
        for (let k = 0; k < n; k++) {
          const r = (dsp.rd + k) & (RING - 1);
          out[(pos + k) * 2] = dsp.ring[r * 2]; out[(pos + k) * 2 + 1] = dsp.ring[r * 2 + 1];
        }
        dsp.rd += n;
        pos += n;
      }
      return out;
    }

    // drop the samples that run() produced and nobody asked for
    flush() { this.dsp.rd = this.dsp.wr; }

    /* ---- bus */
    timersTo(k) {
      for (let t = 0; t < 3; t++) {
        const ahead = this.timerAhead[t];
        if (ahead < k) { this.timerSteps(t, k - ahead); this.timerAhead[t] = k; }
      }
    }
    dspTo(k) { while (this.dspAhead < k) { this.dsp.clock(); this.dspAhead++; } }

    cpuRead(adr) {
      if (adr >= 0xf0 && adr <= 0xff) {
        switch (adr) {
          case 0xf0: case 0xf1: case 0xfa: case 0xfb: case 0xfc: return 0;
          case 0xf2: return this.dspAdr;
          case 0xf3: this.dspTo(this.accessCycle); return this.dsp.read(this.dspAdr & 0x7f);
          case 0xf4: case 0xf5: case 0xf6: case 0xf7: case 0xf8: case 0xf9: return this.inPorts[adr - 0xf4];
          default: {                                       // $FD-$FF: timer outputs, cleared by reading
            this.timersTo(this.accessCycle);
            const t = adr - 0xfd, r = this.tCounter[t];
            this.tCounter[t] = 0;
            return r;
          }
        }
      }
      if (adr >= 0xffc0 && this.romReadable) return BOOT_ROM[adr - 0xffc0];
      return this.ram[adr];
    }

    cpuWrite(adr, val) {
      if (adr >= 0xf0 && adr <= 0xff) {
        switch (adr) {
          case 0xf1:
            this.timersTo(this.accessCycle);
            for (let t = 0; t < 3; t++) {
              const en = (val >> t) & 1;
              if (!this.tEnabled[t] && en) { this.tDiv[t] = 0; this.tCounter[t] = 0; }
              this.tEnabled[t] = en;
            }
            if (val & 0x10) { this.inPorts[0] = 0; this.inPorts[1] = 0; }
            if (val & 0x20) { this.inPorts[2] = 0; this.inPorts[3] = 0; }
            this.romReadable = (val & 0x80) !== 0;
            break;
          case 0xf2: this.dspAdr = val; break;
          case 0xf3:
            this.dspTo(this.accessCycle);
            if (this.dspAdr < 0x80) this.dsp.write(this.dspAdr, val);
            break;
          case 0xf4: case 0xf5: case 0xf6: case 0xf7: this.outPorts[adr - 0xf4] = val; break;
          case 0xf8: case 0xf9: this.inPorts[adr - 0xf4] = val; break;
          case 0xfa: case 0xfb: case 0xfc:
            this.timersTo(this.accessCycle);
            this.tTarget[adr - 0xfa] = val;
            break;
        }
      }
      this.ram[adr] = val;
    }

    /* ---- the SPC700 core: bus accesses numbered like spc.c so that an access lands on its own cycle */
    rd(adr) {
      let i = this.busIdx++;
      const h = this.hwm;
      if (h) { if (h === 1) { if (i === 2) i = 3; else if (i === 3) i = 2; } else if (i === 3) i = 4; }
      this.accessCycle = i;
      return this.cpuRead(adr);
    }
    wr(adr, val) {
      this.accessCycle = this.busIdx++;
      this.cpuWrite(adr, val & 0xff);
    }
    fetch() { const a = this.pc; this.pc = (a + 1) & 0xffff; return this.rd(a); }
    fetchWord() { const lo = this.fetch(); return lo | (this.fetch() << 8); }
    readWord(l, h) { const lo = this.rd(l); return lo | (this.rd(h) << 8); }
    writeWord(l, h, v) { this.wr(l, v & 0xff); this.wr(h, v >> 8); }
    pushByte(v) { this.wr(0x100 | this.sp, v); this.sp = (this.sp - 1) & 0xff; }
    pullByte() { this.sp = (this.sp + 1) & 0xff; return this.rd(0x100 | this.sp); }
    pushWord(v) { this.pushByte(v >> 8); this.pushByte(v & 0xff); }
    pullWord() { const lo = this.pullByte(); return lo | (this.pullByte() << 8); }

    getFlags() {
      return (this.n << 7) | (this.v << 6) | (this.p << 5) | (this.b << 4) | (this.h << 3) | (this.i << 2) | (this.z << 1) | this.c;
    }
    setFlags(f) {
      this.n = (f >> 7) & 1; this.v = (f >> 6) & 1; this.p = (f >> 5) & 1; this.b = (f >> 4) & 1;
      this.h = (f >> 3) & 1; this.i = (f >> 2) & 1; this.z = (f >> 1) & 1; this.c = f & 1;
    }
    setZN(v) { this.z = (v & 0xff) === 0 ? 1 : 0; this.n = (v >> 7) & 1; }
    doBranch(value, check) {
      if (check) { this.cyclesUsed += 2; this.pc = (this.pc + ((value << 24) >> 24)) & 0xffff; }
    }

    // addressing modes
    adrDp() { return this.fetch() | (this.p << 8); }
    adrIdx() {
      const ptr = this.fetch();
      return this.readWord(((ptr + this.x) & 0xff) | (this.p << 8), ((ptr + this.x + 1) & 0xff) | (this.p << 8));
    }
    adrImm() { const a = this.pc; this.pc = (a + 1) & 0xffff; return a; }
    adrDpx() { return ((this.fetch() + this.x) & 0xff) | (this.p << 8); }
    adrDpy() { return ((this.fetch() + this.y) & 0xff) | (this.p << 8); }
    adrAbx() { return (this.fetchWord() + this.x) & 0xffff; }
    adrAby() { return (this.fetchWord() + this.y) & 0xffff; }
    adrIdy() {
      const ptr = this.fetch();
      const adr = this.readWord(ptr | (this.p << 8), ((ptr + 1) & 0xff) | (this.p << 8));
      return (adr + this.y) & 0xffff;
    }
    adrDpDp() {
      this.srcAdr = this.fetch() | (this.p << 8);
      return this.fetch() | (this.p << 8);
    }
    adrDpImm() {
      this.srcAdr = this.adrImm();
      return this.fetch() | (this.p << 8);
    }
    adrAbsBit() {                                     // returns the bit, address in bitAdr
      const ab = this.fetchWord();
      this.bitAdr = ab & 0x1fff;
      return ab >> 13;
    }
    adrDpWord() {                                     // returns the high address, low in srcAdr
      const adr = this.fetch();
      this.srcAdr = adr | (this.p << 8);
      return ((adr + 1) & 0xff) | (this.p << 8);
    }
    adrIndP() { const a = this.x | (this.p << 8); this.x = (this.x + 1) & 0xff; return a; }

    // operations
    and(adr) { this.a &= this.rd(adr); this.setZN(this.a); }
    or(adr) { this.a |= this.rd(adr); this.setZN(this.a); }
    eor(adr) { this.a ^= this.rd(adr); this.setZN(this.a); }
    andm(dst, src) { const v = this.rd(src); const r = this.rd(dst) & v; this.wr(dst, r); this.setZN(r); }
    orm(dst, src) { const v = this.rd(src); const r = this.rd(dst) | v; this.wr(dst, r); this.setZN(r); }
    eorm(dst, src) { const v = this.rd(src); const r = this.rd(dst) ^ v; this.wr(dst, r); this.setZN(r); }
    addA(value) {
      const a = this.a, r = a + value + this.c;
      this.v = ((a & 0x80) === (value & 0x80) && (value & 0x80) !== (r & 0x80)) ? 1 : 0;
      this.h = ((a & 0xf) + (value & 0xf) + this.c) > 0xf ? 1 : 0;
      this.c = r > 0xff ? 1 : 0;
      this.a = r & 0xff;
      this.setZN(this.a);
    }
    adc(adr) { this.addA(this.rd(adr)); }
    sbc(adr) { this.addA(this.rd(adr) ^ 0xff); }
    addM(dst, src, inv) {
      const value = this.rd(src) ^ inv, on = this.rd(dst), r = on + value + this.c;
      this.v = ((on & 0x80) === (value & 0x80) && (value & 0x80) !== (r & 0x80)) ? 1 : 0;
      this.h = ((on & 0xf) + (value & 0xf) + this.c) > 0xf ? 1 : 0;
      this.c = r > 0xff ? 1 : 0;
      this.wr(dst, r & 0xff);
      this.setZN(r);
    }
    cmpR(reg, adr) { const r = reg + (this.rd(adr) ^ 0xff) + 1; this.c = r > 0xff ? 1 : 0; this.setZN(r); }
    cmpm(dst, src) { const v = this.rd(src) ^ 0xff; const r = this.rd(dst) + v + 1; this.c = r > 0xff ? 1 : 0; this.setZN(r); }
    movs(adr, val) { this.rd(adr); this.wr(adr, val); }
    asl(adr) { let v = this.rd(adr); this.c = v >> 7; v = (v << 1) & 0xff; this.wr(adr, v); this.setZN(v); }
    lsr(adr) { let v = this.rd(adr); this.c = v & 1; v >>= 1; this.wr(adr, v); this.setZN(v); }
    rol(adr) { let v = this.rd(adr); const nc = v >> 7; v = ((v << 1) | this.c) & 0xff; this.c = nc; this.wr(adr, v); this.setZN(v); }
    ror(adr) { let v = this.rd(adr); const nc = v & 1; v = (v >> 1) | (this.c << 7); this.c = nc; this.wr(adr, v); this.setZN(v); }
    inc(adr) { const v = (this.rd(adr) + 1) & 0xff; this.wr(adr, v); this.setZN(v); }
    dec(adr) { const v = (this.rd(adr) - 1) & 0xff; this.wr(adr, v); this.setZN(v); }

    runOpcode() {
      this.cyclesUsed = 0; this.busIdx = 0; this.accessCycle = 0;
      if (this.stopped) return 1;
      this.op = this.cpuRead(this.pc);        // plain read: the access numbering below depends on the opcode
      const op = this.op;
      this.hwm = (op === 0x09 || op === 0x29 || op === 0x49 || op === 0x69 || op === 0x89 || op === 0xa9 || op === 0xfa) ? 1 :
        (op === 0x5a || op === 0x7a || op === 0x9a || op === 0xba) ? 2 : 0;
      const opcode = this.fetch();
      this.cyclesUsed = CYCLES[opcode];
      this.doOpcode(opcode);
      return this.cyclesUsed;
    }

    doOpcode(op) {
      switch (op) {
        case 0x00: break;                                              // nop
        case 0x01: case 0x11: case 0x21: case 0x31: case 0x41: case 0x51: case 0x61: case 0x71:
        case 0x81: case 0x91: case 0xa1: case 0xb1: case 0xc1: case 0xd1: case 0xe1: case 0xf1: {   // tcall
          this.pushWord(this.pc);
          const adr = 0xffde - 2 * (op >> 4);
          this.pc = this.readWord(adr, adr + 1);
          break;
        }
        case 0x02: case 0x22: case 0x42: case 0x62: case 0x82: case 0xa2: case 0xc2: case 0xe2: {   // set1
          const adr = this.adrDp();
          this.wr(adr, this.rd(adr) | (1 << (op >> 5)));
          break;
        }
        case 0x12: case 0x32: case 0x52: case 0x72: case 0x92: case 0xb2: case 0xd2: case 0xf2: {   // clr1
          const adr = this.adrDp();
          this.wr(adr, this.rd(adr) & ~(1 << (op >> 5)));
          break;
        }
        case 0x03: case 0x23: case 0x43: case 0x63: case 0x83: case 0xa3: case 0xc3: case 0xe3: {   // bbs
          const val = this.rd(this.adrDp());
          this.doBranch(this.fetch(), val & (1 << (op >> 5)));
          break;
        }
        case 0x13: case 0x33: case 0x53: case 0x73: case 0x93: case 0xb3: case 0xd3: case 0xf3: {   // bbc
          const val = this.rd(this.adrDp());
          this.doBranch(this.fetch(), (val & (1 << (op >> 5))) === 0);
          break;
        }
        case 0x04: this.or(this.adrDp()); break;
        case 0x05: this.or(this.fetchWord()); break;
        case 0x06: this.or(this.x | (this.p << 8)); break;
        case 0x07: this.or(this.adrIdx()); break;
        case 0x08: this.or(this.adrImm()); break;
        case 0x09: { const dst = this.adrDpDp(); this.orm(dst, this.srcAdr); break; }
        case 0x0a: { const bit = this.adrAbsBit(); this.c |= (this.rd(this.bitAdr) >> bit) & 1; break; }          // or1
        case 0x0b: this.asl(this.adrDp()); break;
        case 0x0c: this.asl(this.fetchWord()); break;
        case 0x0d: this.pushByte(this.getFlags()); break;
        case 0x0e: {                                                    // tset1
          const adr = this.fetchWord(), val = this.rd(adr);
          this.setZN((this.a + (val ^ 0xff) + 1) & 0xff);
          this.wr(adr, val | this.a);
          break;
        }
        case 0x0f:                                                      // brk
          this.pushWord(this.pc);
          this.pushByte(this.getFlags());
          this.i = 0; this.b = 1;
          this.pc = this.readWord(0xffde, 0xffdf);
          break;
        case 0x10: this.doBranch(this.fetch(), !this.n); break;
        case 0x14: this.or(this.adrDpx()); break;
        case 0x15: this.or(this.adrAbx()); break;
        case 0x16: this.or(this.adrAby()); break;
        case 0x17: this.or(this.adrIdy()); break;
        case 0x18: { const dst = this.adrDpImm(); this.orm(dst, this.srcAdr); break; }
        case 0x19: this.orm(this.x | (this.p << 8), this.y | (this.p << 8)); break;
        case 0x1a: {                                                    // decw
          const high = this.adrDpWord(), low = this.srcAdr;
          const value = (this.readWord(low, high) - 1) & 0xffff;
          this.z = value === 0 ? 1 : 0; this.n = value >> 15;
          this.writeWord(low, high, value);
          break;
        }
        case 0x1b: this.asl(this.adrDpx()); break;
        case 0x1c: this.c = this.a >> 7; this.a = (this.a << 1) & 0xff; this.setZN(this.a); break;
        case 0x1d: this.x = (this.x - 1) & 0xff; this.setZN(this.x); break;
        case 0x1e: this.cmpR(this.x, this.fetchWord()); break;
        case 0x1f: {                                                    // jmp [abs+x]
          const ptr = this.fetchWord();
          this.pc = this.readWord((ptr + this.x) & 0xffff, (ptr + this.x + 1) & 0xffff);
          break;
        }
        case 0x20: this.p = 0; break;
        case 0x24: this.and(this.adrDp()); break;
        case 0x25: this.and(this.fetchWord()); break;
        case 0x26: this.and(this.x | (this.p << 8)); break;
        case 0x27: this.and(this.adrIdx()); break;
        case 0x28: this.and(this.adrImm()); break;
        case 0x29: { const dst = this.adrDpDp(); this.andm(dst, this.srcAdr); break; }
        case 0x2a: { const bit = this.adrAbsBit(); this.c |= ~(this.rd(this.bitAdr) >> bit) & 1; break; }         // or1n
        case 0x2b: this.rol(this.adrDp()); break;
        case 0x2c: this.rol(this.fetchWord()); break;
        case 0x2d: this.pushByte(this.a); break;
        case 0x2e: {                                                    // cbne dp,rel
          const val = this.rd(this.adrDp()) ^ 0xff;
          const result = (this.a + val + 1) & 0xff;
          this.doBranch(this.fetch(), result !== 0);
          break;
        }
        case 0x2f: { const d = this.fetch(); this.pc = (this.pc + ((d << 24) >> 24)) & 0xffff; break; }   // bra
        case 0x30: this.doBranch(this.fetch(), this.n); break;
        case 0x34: this.and(this.adrDpx()); break;
        case 0x35: this.and(this.adrAbx()); break;
        case 0x36: this.and(this.adrAby()); break;
        case 0x37: this.and(this.adrIdy()); break;
        case 0x38: { const dst = this.adrDpImm(); this.andm(dst, this.srcAdr); break; }
        case 0x39: this.andm(this.x | (this.p << 8), this.y | (this.p << 8)); break;
        case 0x3a: {                                                    // incw
          const high = this.adrDpWord(), low = this.srcAdr;
          const value = (this.readWord(low, high) + 1) & 0xffff;
          this.z = value === 0 ? 1 : 0; this.n = value >> 15;
          this.writeWord(low, high, value);
          break;
        }
        case 0x3b: this.rol(this.adrDpx()); break;
        case 0x3c: { const nc = this.a >> 7; this.a = ((this.a << 1) | this.c) & 0xff; this.c = nc; this.setZN(this.a); break; }
        case 0x3d: this.x = (this.x + 1) & 0xff; this.setZN(this.x); break;
        case 0x3e: this.cmpR(this.x, this.adrDp()); break;
        case 0x3f: { const dst = this.fetchWord(); this.pushWord(this.pc); this.pc = dst; break; }      // call
        case 0x40: this.p = 1; break;
        case 0x44: this.eor(this.adrDp()); break;
        case 0x45: this.eor(this.fetchWord()); break;
        case 0x46: this.eor(this.x | (this.p << 8)); break;
        case 0x47: this.eor(this.adrIdx()); break;
        case 0x48: this.eor(this.adrImm()); break;
        case 0x49: { const dst = this.adrDpDp(); this.eorm(dst, this.srcAdr); break; }
        case 0x4a: { const bit = this.adrAbsBit(); this.c &= (this.rd(this.bitAdr) >> bit) & 1; break; }         // and1
        case 0x4b: this.lsr(this.adrDp()); break;
        case 0x4c: this.lsr(this.fetchWord()); break;
        case 0x4d: this.pushByte(this.x); break;
        case 0x4e: {                                                    // tclr1
          const adr = this.fetchWord(), val = this.rd(adr);
          this.setZN((this.a + (val ^ 0xff) + 1) & 0xff);
          this.wr(adr, val & ~this.a);
          break;
        }
        case 0x4f: { const dst = this.fetch(); this.pushWord(this.pc); this.pc = 0xff00 | dst; break; }   // pcall
        case 0x50: this.doBranch(this.fetch(), !this.v); break;
        case 0x54: this.eor(this.adrDpx()); break;
        case 0x55: this.eor(this.adrAbx()); break;
        case 0x56: this.eor(this.adrAby()); break;
        case 0x57: this.eor(this.adrIdy()); break;
        case 0x58: { const dst = this.adrDpImm(); this.eorm(dst, this.srcAdr); break; }
        case 0x59: this.eorm(this.x | (this.p << 8), this.y | (this.p << 8)); break;
        case 0x5a: {                                                    // cmpw
          const high = this.adrDpWord(), low = this.srcAdr;
          const value = this.readWord(low, high) ^ 0xffff;
          const r = (this.a | (this.y << 8)) + value + 1;
          this.c = r > 0xffff ? 1 : 0; this.z = (r & 0xffff) === 0 ? 1 : 0; this.n = (r >> 15) & 1;
          break;
        }
        case 0x5b: this.lsr(this.adrDpx()); break;
        case 0x5c: this.c = this.a & 1; this.a >>= 1; this.setZN(this.a); break;
        case 0x5d: this.x = this.a; this.setZN(this.x); break;
        case 0x5e: this.cmpR(this.y, this.fetchWord()); break;
        case 0x5f: this.pc = this.fetchWord(); break;
        case 0x60: this.c = 0; break;
        case 0x64: this.cmpR(this.a, this.adrDp()); break;
        case 0x65: this.cmpR(this.a, this.fetchWord()); break;
        case 0x66: this.cmpR(this.a, this.x | (this.p << 8)); break;
        case 0x67: this.cmpR(this.a, this.adrIdx()); break;
        case 0x68: this.cmpR(this.a, this.adrImm()); break;
        case 0x69: { const dst = this.adrDpDp(); this.cmpm(dst, this.srcAdr); break; }
        case 0x6a: { const bit = this.adrAbsBit(); this.c &= ~(this.rd(this.bitAdr) >> bit) & 1; break; }        // and1n
        case 0x6b: this.ror(this.adrDp()); break;
        case 0x6c: this.ror(this.fetchWord()); break;
        case 0x6d: this.pushByte(this.y); break;
        case 0x6e: {                                                    // dbnz dp,rel
          const adr = this.adrDp();
          const result = (this.rd(adr) - 1) & 0xff;
          this.wr(adr, result);
          this.doBranch(this.fetch(), result !== 0);
          break;
        }
        case 0x6f: this.pc = this.pullWord(); break;
        case 0x70: this.doBranch(this.fetch(), this.v); break;
        case 0x74: this.cmpR(this.a, this.adrDpx()); break;
        case 0x75: this.cmpR(this.a, this.adrAbx()); break;
        case 0x76: this.cmpR(this.a, this.adrAby()); break;
        case 0x77: this.cmpR(this.a, this.adrIdy()); break;
        case 0x78: { const dst = this.adrDpImm(); this.cmpm(dst, this.srcAdr); break; }
        case 0x79: this.cmpm(this.x | (this.p << 8), this.y | (this.p << 8)); break;
        case 0x7a: {                                                    // addw
          const high = this.adrDpWord(), low = this.srcAdr;
          const value = this.readWord(low, high), ya = this.a | (this.y << 8), r = ya + value;
          this.v = ((ya & 0x8000) === (value & 0x8000) && (value & 0x8000) !== (r & 0x8000)) ? 1 : 0;
          this.h = ((ya & 0xfff) + (value & 0xfff)) > 0xfff ? 1 : 0;
          this.c = r > 0xffff ? 1 : 0; this.z = (r & 0xffff) === 0 ? 1 : 0; this.n = (r >> 15) & 1;
          this.a = r & 0xff; this.y = (r >> 8) & 0xff;
          break;
        }
        case 0x7b: this.ror(this.adrDpx()); break;
        case 0x7c: { const nc = this.a & 1; this.a = (this.a >> 1) | (this.c << 7); this.c = nc; this.setZN(this.a); break; }
        case 0x7d: this.a = this.x; this.setZN(this.a); break;
        case 0x7e: this.cmpR(this.y, this.adrDp()); break;
        case 0x7f: this.setFlags(this.pullByte()); this.pc = this.pullWord(); break;     // reti
        case 0x80: this.c = 1; break;
        case 0x84: this.adc(this.adrDp()); break;
        case 0x85: this.adc(this.fetchWord()); break;
        case 0x86: this.adc(this.x | (this.p << 8)); break;
        case 0x87: this.adc(this.adrIdx()); break;
        case 0x88: this.adc(this.adrImm()); break;
        case 0x89: { const dst = this.adrDpDp(); this.addM(dst, this.srcAdr, 0); break; }
        case 0x8a: { const bit = this.adrAbsBit(); this.c ^= (this.rd(this.bitAdr) >> bit) & 1; break; }         // eor1
        case 0x8b: this.dec(this.adrDp()); break;
        case 0x8c: this.dec(this.fetchWord()); break;
        case 0x8d: this.y = this.rd(this.adrImm()); this.setZN(this.y); break;
        case 0x8e: this.setFlags(this.pullByte()); break;
        case 0x8f: {                                                    // mov dp,#imm
          const dst = this.adrDpImm(), src = this.srcAdr;
          const val = this.rd(src);
          this.rd(dst);
          this.wr(dst, val);
          break;
        }
        case 0x90: this.doBranch(this.fetch(), !this.c); break;
        case 0x94: this.adc(this.adrDpx()); break;
        case 0x95: this.adc(this.adrAbx()); break;
        case 0x96: this.adc(this.adrAby()); break;
        case 0x97: this.adc(this.adrIdy()); break;
        case 0x98: { const dst = this.adrDpImm(); this.addM(dst, this.srcAdr, 0); break; }
        case 0x99: this.addM(this.x | (this.p << 8), this.y | (this.p << 8), 0); break;
        case 0x9a: {                                                    // subw
          const high = this.adrDpWord(), low = this.srcAdr;
          const value = this.readWord(low, high) ^ 0xffff, ya = this.a | (this.y << 8), r = ya + value + 1;
          this.v = ((ya & 0x8000) === (value & 0x8000) && (value & 0x8000) !== (r & 0x8000)) ? 1 : 0;
          this.h = ((ya & 0xfff) + (value & 0xfff) + 1) > 0xfff ? 1 : 0;
          this.c = r > 0xffff ? 1 : 0; this.z = (r & 0xffff) === 0 ? 1 : 0; this.n = (r >> 15) & 1;
          this.a = r & 0xff; this.y = (r >> 8) & 0xff;
          break;
        }
        case 0x9b: this.dec(this.adrDpx()); break;
        case 0x9c: this.a = (this.a - 1) & 0xff; this.setZN(this.a); break;
        case 0x9d: this.x = this.sp; this.setZN(this.x); break;
        case 0x9e: {                                                    // div ya,x (hardware algorithm)
          const ya = this.a | (this.y << 8), x = this.x, y = this.y;
          this.h = (y & 15) >= (x & 15) ? 1 : 0;
          this.v = y >= x ? 1 : 0;
          if (y < (x << 1)) {
            this.a = Math.floor(ya / x) & 0xff; this.y = ya % x;
          } else {
            this.a = (255 - Math.floor((ya - (x << 9)) / (256 - x))) & 0xff;
            this.y = (x + ((ya - (x << 9)) % (256 - x))) & 0xff;
          }
          this.setZN(this.a);
          break;
        }
        case 0x9f: this.a = ((this.a >> 4) | (this.a << 4)) & 0xff; this.setZN(this.a); break;   // xcn
        case 0xa0: this.i = 1; break;
        case 0xa4: this.sbc(this.adrDp()); break;
        case 0xa5: this.sbc(this.fetchWord()); break;
        case 0xa6: this.sbc(this.x | (this.p << 8)); break;
        case 0xa7: this.sbc(this.adrIdx()); break;
        case 0xa8: this.sbc(this.adrImm()); break;
        case 0xa9: { const dst = this.adrDpDp(); this.addM(dst, this.srcAdr, 0xff); break; }
        case 0xaa: { const bit = this.adrAbsBit(); this.c = (this.rd(this.bitAdr) >> bit) & 1; break; }          // mov1 c,m.b
        case 0xab: this.inc(this.adrDp()); break;
        case 0xac: this.inc(this.fetchWord()); break;
        case 0xad: this.cmpR(this.y, this.adrImm()); break;
        case 0xae: this.a = this.pullByte(); break;
        case 0xaf: this.wr(this.adrIndP(), this.a); break;
        case 0xb0: this.doBranch(this.fetch(), this.c); break;
        case 0xb4: this.sbc(this.adrDpx()); break;
        case 0xb5: this.sbc(this.adrAbx()); break;
        case 0xb6: this.sbc(this.adrAby()); break;
        case 0xb7: this.sbc(this.adrIdy()); break;
        case 0xb8: { const dst = this.adrDpImm(); this.addM(dst, this.srcAdr, 0xff); break; }
        case 0xb9: this.addM(this.x | (this.p << 8), this.y | (this.p << 8), 0xff); break;
        case 0xba: {                                                    // movw ya,dp
          const high = this.adrDpWord(), low = this.srcAdr;
          const val = this.readWord(low, high);
          this.a = val & 0xff; this.y = val >> 8;
          this.z = val === 0 ? 1 : 0; this.n = val >> 15;
          break;
        }
        case 0xbb: this.inc(this.adrDpx()); break;
        case 0xbc: this.a = (this.a + 1) & 0xff; this.setZN(this.a); break;
        case 0xbd: this.sp = this.x; break;
        case 0xbe:                                                      // das
          if (this.a > 0x99 || !this.c) { this.a = (this.a - 0x60) & 0xff; this.c = 0; }
          if ((this.a & 0xf) > 9 || !this.h) this.a = (this.a - 6) & 0xff;
          this.setZN(this.a);
          break;
        case 0xbf: this.a = this.rd(this.adrIndP()); this.setZN(this.a); break;
        case 0xc0: this.i = 0; break;
        case 0xc4: this.movs(this.adrDp(), this.a); break;
        case 0xc5: this.movs(this.fetchWord(), this.a); break;
        case 0xc6: this.movs(this.x | (this.p << 8), this.a); break;
        case 0xc7: this.movs(this.adrIdx(), this.a); break;
        case 0xc8: this.cmpR(this.x, this.adrImm()); break;
        case 0xc9: this.movs(this.fetchWord(), this.x); break;
        case 0xca: {                                                    // mov1 m.b,c
          const bit = this.adrAbsBit(), adr = this.bitAdr;
          this.wr(adr, (this.rd(adr) & ~(1 << bit)) | (this.c << bit));
          break;
        }
        case 0xcb: this.movs(this.adrDp(), this.y); break;
        case 0xcc: this.movs(this.fetchWord(), this.y); break;
        case 0xcd: this.x = this.rd(this.adrImm()); this.setZN(this.x); break;
        case 0xce: this.x = this.pullByte(); break;
        case 0xcf: { const r = this.a * this.y; this.a = r & 0xff; this.y = (r >> 8) & 0xff; this.setZN(this.y); break; }   // mul
        case 0xd0: this.doBranch(this.fetch(), !this.z); break;
        case 0xd4: this.movs(this.adrDpx(), this.a); break;
        case 0xd5: this.movs(this.adrAbx(), this.a); break;
        case 0xd6: this.movs(this.adrAby(), this.a); break;
        case 0xd7: this.movs(this.adrIdy(), this.a); break;
        case 0xd8: this.movs(this.adrDp(), this.x); break;
        case 0xd9: this.movs(this.adrDpy(), this.x); break;
        case 0xda: {                                                    // movw dp,ya
          const high = this.adrDpWord(), low = this.srcAdr;
          this.rd(low);
          this.wr(low, this.a);
          this.wr(high, this.y);
          break;
        }
        case 0xdb: this.movs(this.adrDpx(), this.y); break;
        case 0xdc: this.y = (this.y - 1) & 0xff; this.setZN(this.y); break;
        case 0xdd: this.a = this.y; this.setZN(this.a); break;
        case 0xde: {                                                    // cbne dp+x,rel
          const val = this.rd(this.adrDpx()) ^ 0xff;
          const result = (this.a + val + 1) & 0xff;
          this.doBranch(this.fetch(), result !== 0);
          break;
        }
        case 0xdf:                                                      // daa
          if (this.a > 0x99 || this.c) { this.a = (this.a + 0x60) & 0xff; this.c = 1; }
          if ((this.a & 0xf) > 9 || this.h) this.a = (this.a + 6) & 0xff;
          this.setZN(this.a);
          break;
        case 0xe0: this.v = 0; this.h = 0; break;
        case 0xe4: this.a = this.rd(this.adrDp()); this.setZN(this.a); break;
        case 0xe5: this.a = this.rd(this.fetchWord()); this.setZN(this.a); break;
        case 0xe6: this.a = this.rd(this.x | (this.p << 8)); this.setZN(this.a); break;
        case 0xe7: this.a = this.rd(this.adrIdx()); this.setZN(this.a); break;
        case 0xe8: this.a = this.rd(this.adrImm()); this.setZN(this.a); break;
        case 0xe9: this.x = this.rd(this.fetchWord()); this.setZN(this.x); break;
        case 0xea: {                                                    // not1
          const bit = this.adrAbsBit(), adr = this.bitAdr;
          this.wr(adr, this.rd(adr) ^ (1 << bit));
          break;
        }
        case 0xeb: this.y = this.rd(this.adrDp()); this.setZN(this.y); break;
        case 0xec: this.y = this.rd(this.fetchWord()); this.setZN(this.y); break;
        case 0xed: this.c ^= 1; break;
        case 0xee: this.y = this.pullByte(); break;
        case 0xef: this.stopped = true; break;                          // sleep
        case 0xf0: this.doBranch(this.fetch(), this.z); break;
        case 0xf4: this.a = this.rd(this.adrDpx()); this.setZN(this.a); break;
        case 0xf5: this.a = this.rd(this.adrAbx()); this.setZN(this.a); break;
        case 0xf6: this.a = this.rd(this.adrAby()); this.setZN(this.a); break;
        case 0xf7: this.a = this.rd(this.adrIdy()); this.setZN(this.a); break;
        case 0xf8: this.x = this.rd(this.adrDp()); this.setZN(this.x); break;
        case 0xf9: this.x = this.rd(this.adrDpy()); this.setZN(this.x); break;
        case 0xfa: {                                                    // mov dp,dp
          const dst = this.adrDpDp();
          const val = this.rd(this.srcAdr);
          this.wr(dst, val);
          break;
        }
        case 0xfb: this.y = this.rd(this.adrDpx()); this.setZN(this.y); break;
        case 0xfc: this.y = (this.y + 1) & 0xff; this.setZN(this.y); break;
        case 0xfd: this.y = this.a; this.setZN(this.y); break;
        case 0xfe: this.y = (this.y - 1) & 0xff; this.doBranch(this.fetch(), this.y !== 0); break;   // dbnz y
        case 0xff: this.stopped = true; break;                          // stop
      }
    }
  }

  root.EBSPC = { Apu, Dsp, BOOT_ROM, CYCLES, GAUSS, RING };
  if (typeof module !== 'undefined') module.exports = root.EBSPC;
})(typeof window !== 'undefined' ? window : globalThis);
