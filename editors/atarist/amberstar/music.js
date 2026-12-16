// Music (ASM): the 19 songs of Amberstar. They exist only in the retail program AMBRSTAR.68K: Jochen Hippel's COSO
// modules ("COSO" ... "MMME") plus his replay routine, called by MFP timer D at 50 Hz (2457600 / 200 / 246 Hz).
// This file is a port of that replay routine (text $1A1AC.. of the unpacked German program), working on a copy of the
// user's own program image at the program's addresses, so no game data is part of it. Proof: tools/test_music.js
// compares the YM2149 registers of every frame with the original code run in a 68000 emulator (tools/music_trace.py).
// Plus a YM2149 synthesizer (2 MHz, as in the Atari ST) and a WAV writer for listening and export.
(function (root) {
  'use strict';
  const RATE = 2457600 / 200 / 246;           // replay calls per second (49.95 Hz)
  const MMME = 0x4d4d4d45, MARC = 0x4d415243;
  // addresses of the German program; everything is relative to the replay's jump table (all PC-relative code)
  const T0 = 0x1a1ac;
  const L = {
    EMPTY: 0x1ad00, CHAN: 0x1ad08, SHADOW: 0x1ad0c, GVOL: 0x1ad4a, MIX: 0x1ad4c, SFXCNT: 0x1ad50, CNT: 0x1ad54, SPEED: 0x1ad56,
    STOP: 0x1ad58, SILENT: 0x1ad59, V0: 0x1ad5a, POSLEN: 0x1ae2c, PATT: 0x1ae2e, FRQ: 0x1ae32, VOL: 0x1ae36, TRK: 0x1ae3a,
    SONGS: 0x1ae40, SFX: 0x1ae44, F48: 0x1ad48, W48: 0x1ae48, BASE: 0x1ae4c, SMP: 0x1ae50, MUTE: 0x1ae54, MMME: 0x1ae55,
    SMODE: 0x1ae56, NOTES: 0x1ae58, SAVED_MFP: 0x1a3b8 };
  const VSIZE = 52;

  // ------------------------------------------------------------------------------------------- finding the songs
  const u16 = (d, o) => (d[o] << 8) | d[o + 1], u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
  // image: text+data of the unpacked program (without the 28-byte header)
  // -> {table, first, modules: [{nr, name, offset, length}], replayLength} or null
  function find(img) {
    // Music(d0): lea module,a0 / moveq #0,d0 / moveq #1,d1 / jsr replay   (stop), then the song list
    let table = -1, first = -1, at = -1;
    for (let i = 0; i + 16 < img.length; i += 2) {
      if (img[i] === 0x41 && img[i + 1] === 0xf9 && img[i + 6] === 0x70 && img[i + 7] === 0x00 && img[i + 8] === 0x72 && img[i + 9] === 0x01 &&
          img[i + 10] === 0x4e && img[i + 11] === 0xb9) {
        const t = u32(img, i + 12);
        if (t + 20 < img.length && [0, 4, 8, 12, 16].every(k => img[t + k] === 0x60)) { table = t; first = u32(img, i + 2); at = i + 16; break; }
      }
    }
    if (table < 0) return null;
    let list = -1;
    for (let i = at; i < at + 160; i += 2) {
      if (img[i] === 0x41 && img[i + 1] === 0xf9 && u32(img, i + 6) === 0xd040d040 && u16(img, i + 10) === 0x2070 && u16(img, i + 12) === 0x00fc) { list = u32(img, i + 2); break; }
    }
    if (list < 0) return null;
    const modules = [];
    for (let k = 0; k < 64; k++) {
      const p = u32(img, list + 4 * k);
      if (p + 32 > img.length || u32(img, p) !== 0x434f534f) break;
      modules.push({ nr: k + 1, offset: p, length: u32(img, p + 28), name: '', list: list + 4 * k });
    }
    // names: zero-terminated after each other, starting with CITY WALK
    const key = [67, 73, 84, 89, 32, 87, 65, 76, 75, 0];
    for (let i = 0; i + 10 < img.length; i++) {
      if (key.every((c, j) => img[i + j] === c)) {
        let o = i;
        for (const m of modules) { let s = ''; while (img[o]) s += String.fromCharCode(img[o++]); o++; m.name = s; }
        break;
      }
    }
    return { table, first, modules };
  }

  // ------------------------------------------------------------------------------------------- the replay
  // one player = one copy of the program image; init(song) like Music(song) in the game, frame() = one timer D call
  function Player(img, info) {
    const mem = new Uint8Array(img.length + 16);
    mem.set(img);
    const A = x => info.table + (x - T0);
    const rb = a => mem[a], sb = a => (mem[a] << 24) >> 24, rw = a => (mem[a] << 8) | mem[a + 1], sw = a => (rw(a) << 16) >> 16;
    const rl = a => ((mem[a] << 24) | (mem[a + 1] << 16) | (mem[a + 2] << 8) | mem[a + 3]) >>> 0;
    const wb = (a, v) => { mem[a] = v & 255; }, ww = (a, v) => { mem[a] = (v >> 8) & 255; mem[a + 1] = v & 255; };
    const wl = (a, v) => { mem[a] = (v >>> 24) & 255; mem[a + 1] = (v >> 16) & 255; mem[a + 2] = (v >> 8) & 255; mem[a + 3] = v & 255; };
    const s8 = v => ((v & 255) << 24) >> 24, s16 = v => ((v & 0xffff) << 16) >> 16;
    // YM2149 as the code sees it: select / write / read of the selected register
    const ym = new Uint8Array(16); let sel = 0, r13 = false;
    const ymSel = b => { sel = b < 16 ? b & 15 : 15; };
    const ymWrite = b => { if (sel < 14) { ym[sel] = b; if (sel === 13) r13 = true; } };
    const selectIdle = () => ymSel(rb(A(L.SMODE)) === 2 ? 15 : 10);         // $1ACE4
    const unsupported = what => { throw new Error('music: ' + what + ' is not supported by this port'); };

    function setup(a0) {                                                     // $1A23E
      wb(A(L.MMME), rl(a0 + 32) === MMME ? 1 : 0);
      wl(A(L.BASE), a0);
      wl(A(L.FRQ), a0 + rl(a0 + 4)); wl(A(L.VOL), a0 + rl(a0 + 8)); wl(A(L.PATT), a0 + rl(a0 + 12)); wl(A(L.TRK), a0 + rl(a0 + 16));
      wl(A(L.SONGS), a0 + rl(a0 + 20)); wl(A(L.SFX), a0 + rl(a0 + 24)); wl(A(L.SMP), a0 + rl(a0 + 28));
      wb(A(L.F48), 0xff); ww(A(L.W48), 2);
    }
    const patternAt = n => (sw(rl(A(L.PATT)) + 2 * n) + rl(A(L.BASE))) >>> 0;
    function startSong(d0, d1, d2) {                                          // $1A6A8
      wb(A(L.SMODE), d2);                                                     // $1A2BA: digi samples only with a "MARC" bank
      if (rl(rl(A(L.SMP)) + 248) === MARC) unsupported('a module with digi samples');
      const d7 = (d0 & 0xffff) * 12;
      ww(A(L.POSLEN), d1 - d0);
      for (let v = 0, a2 = A(L.CHAN); v < 3; v++, a2++) {
        const a0 = A(L.V0) + v * VSIZE, a1 = A(L.EMPTY);
        wl(a0 + 8, a1); ww(a0 + 24, 0); wl(a0 + 4, a1); ww(a0 + 22, 0);
        for (const k of [30, 31, 38, 47]) wb(a0 + k, 0);
        wb(a0 + 35, 1); wb(a0 + 34, 1);
        for (const k of [36, 37, 39, 40, 41, 42, 44, 45]) wb(a0 + k, 0);
        const d3 = (rb(a2) & 15) * 4; wb(a0 + 46, rb(a2));
        let a3 = (rl(A(L.TRK)) + d7 + d3) >>> 0;
        wl(a0, a3); ww(a0 + 20, 12); ww(a0 + 28, rw(A(L.POSLEN)));
        wl(a0 + 12, patternAt(rb(a3++)));
        ww(a0 + 26, 0); wb(a0 + 50, 2);
        wb(a0 + 33, rb(a3++)); wb(a0 + 51, 0); wb(a0 + 32, rb(a3++)); wb(a0 + 49, 0); wb(a0 + 48, 0);
        const t = rb(a3++); if ((t & 0xf0) === 0xf0) wb(a0 + 48, t & 15);
        wl(a0 + 16, 0);
      }
      ww(A(L.CNT), 1); ww(A(L.STOP), 0);
    }
    function init(a0, d0, d1) {                                               // jump table +0 ($1A1D8 / $1A20E)
      setup(a0);
      if (!(d0 & 0xffff)) { wb(A(L.STOP), 0xff); play(); return; }
      const s = rl(A(L.SONGS)) + 6 * ((d0 - 1) & 0xffff);
      ww(A(L.SPEED), rw(s + 4));
      startSong(rw(s), rw(s + 2), d1);
    }

    // one voice, every frame: frequency sequence, volume sequence, effects -> [period, volume]  ($1A84C)
    function voiceFrame(a0) {
      const a4 = A(L.MIX);
      wb(a0 + 45, 0);
      let a1, d0;
      frq: {
        if (rb(a0 + 37)) { wb(a0 + 37, rb(a0 + 37) - 1); break frq; }
        a1 = rl(a0 + 8) + sw(a0 + 24);
        for (let guard = 0; ; guard++) {
          if (guard > 4096) throw new Error('music: endless frequency sequence');
          d0 = rb(a1++);
          if (d0 < 0xe0) { wb(a0 + 38, d0); ww(a0 + 24, rw(a0 + 24) + 1); break frq; }
          switch (d0) {
            case 0xe0: { const n = rb(a1++); ww(a0 + 24, n); a1 = rl(a0 + 8) + n; continue; }     // jump
            case 0xe1: wb(a0 + 38, rb(a1 - 2)); break frq;                                       // end: hold
            case 0xe2: ww(a0 + 22, 0); wb(a0 + 34, 1); ww(a0 + 24, rw(a0 + 24) + 1); continue;    // restart volume
            case 0xe3: wb(a0 + 39, rb(a1++)); wb(a0 + 40, rb(a1++)); ww(a0 + 24, rw(a0 + 24) + 3); continue;   // vibrato
            case 0xe4: wb(a0 + 50, 0); wb(a0 + 45, rb(a1++)); ww(a0 + 24, rw(a0 + 24) + 2); continue;          // tone+noise
            case 0xe5: wb(a0 + 50, 1); ww(a0 + 24, rw(a0 + 24) + 1); continue;                                 // noise
            case 0xe6: wb(a0 + 50, 2); ww(a0 + 24, rw(a0 + 24) + 1); continue;                                 // tone
            case 0xe7: unsupported('frequency command E7');                                                    // (reads a stale a2)
            case 0xe8:                                                                                          // sustain
              wb(a0 + 37, rb(a1++)); ww(a0 + 24, rw(a0 + 24) + 2);
              if (rb(a0 + 37)) { wb(a0 + 37, rb(a0 + 37) - 1); break frq; }
              a1 = rl(a0 + 8) + sw(a0 + 24); continue;
            case 0xe9:                                                                                          // envelope
              ymSel(11); ymWrite(rb(a1++)); ymSel(12); ymWrite(0); ymSel(13); ymWrite(0x0a); selectIdle();
              ww(a0 + 24, rw(a0 + 24) + 2); continue;
            case 0xea: wb(a0 + 31, 32); wb(a0 + 44, rb(a1++)); ww(a0 + 24, rw(a0 + 24) + 2); continue;           // portamento
            case 0xeb: wb(a0 + 51, rb(a1++)); ww(a0 + 24, rw(a0 + 24) + 2); continue;                          // envelope mode
            case 0xec: a1 += 3; ww(a0 + 24, rw(a0 + 24) + 4); continue;                                         // digi sample (none)
            case 0xed:
              if (rb(A(L.SMODE)) && rl(A(L.SAVED_MFP))) unsupported('digi sample stop');
              ww(a0 + 24, rw(a0 + 24) + 1); continue;
            default: unsupported('frequency command ' + d0.toString(16));
          }
        }
      }
      // volume sequence ($1AA58); E8 (sustain) goes back to the start of this part
      vol: for (let again = 0; ; again++) {
        if (again > 4096) throw new Error('music: endless volume sequence');
        if (rb(a0 + 36)) { wb(a0 + 36, rb(a0 + 36) - 1); break; }
        wb(a0 + 34, rb(a0 + 34) - 1); if (rb(a0 + 34)) break;
        wb(a0 + 34, rb(a0 + 35));
        a1 = rl(a0 + 4) + sw(a0 + 22);
        for (let guard = 0; ; guard++) {
          if (guard > 4096) throw new Error('music: endless volume sequence');
          d0 = rb(a1++);
          if (d0 < 0xe0) { wb(a0 + 47, d0); ww(a0 + 22, rw(a0 + 22) + 1); break vol; }
          if (d0 === 0xe1) { wb(a0 + 47, rb(a1 - 2)); break vol; }                                 // end: hold
          if (d0 === 0xe8) { ww(a0 + 22, rw(a0 + 22) + 2); wb(a0 + 36, rb(a1)); continue vol; }    // sustain
          if (d0 > 0xe8) unsupported('volume command ' + d0.toString(16));
          const n = (rb(a1++) - 5) & 0xffff; ww(a0 + 22, n); a1 = rl(a0 + 4) + s16(n);             // E0, E2-E7: jump
        }
      }
      // period ($1AACC)
      d0 = rb(a0 + 38);
      if (d0 < 0x80) d0 = (d0 + rb(a0 + 30) + rb(a0 + 33)) & 255;
      let per = rw(A(L.NOTES) + 2 * (d0 & 0x7f));
      // mixer: per voice bit n = tone off, bit n+3 = noise off
      const ch = rb(a0 + 46) & 7, mode = rb(a0 + 50);
      let mix = rb(a4);
      const bit = (n, on) => { n &= 7; mix = on ? mix | (1 << n) : mix & ~(1 << n); };
      if (mode === 0) { bit(ch, 0); bit(ch + 3, 0); }
      else if (mode === 1) {
        bit(ch, 1); bit(ch + 3, 0);
        wb(a0 + 45, rb(a0 + 30));
        const d4 = rb(a0 + 38);
        if (d4 < 0x80) wb(a0 + 45, rb(a0 + 45) + d4); else wb(a0 + 45, d4 & 0x7f);
      } else { bit(ch, 0); bit(ch + 3, 1); }
      wb(a4, mix);
      if (rb(a0 + 45)) wb(a4 + 1, ~rb(a0 + 45) & 0x1f);
      if (!rb(A(L.MMME))) unsupported('a module without MMME');
      // vibrato
      if (rb(a0 + 42)) wb(a0 + 42, rb(a0 + 42) - 1);
      else {
        let d1 = rb(a0 + 41); const d2 = rb(a0 + 40), d5 = 2 * d2, d3 = rb(a0 + 39); let d4 = rb(a0 + 43);
        if (d4 & 0x20) { d1 -= d3; if (d1 < 0) { d1 = 0; d4 ^= 0x20; } }
        else { d1 += d3; if (d1 > d5) { d1 = d5; d4 ^= 0x20; } }
        wb(a0 + 41, d1); wb(a0 + 43, d4);
        const v = s16(d1 - d2) * s16(per);
        per = (per + ((v >> 10) & 0xffff)) & 0xffff;
      }
      // portamento
      if (rb(a0 + 31) & 0x20) {
        const acc = (rl(a0 + 16) + sb(a0 + 44)) | 0; wl(a0 + 16, acc >>> 0);
        const p = (s16(acc) * s16(per)) >> 8;
        per = (per - (s16(p) >> 2)) & 0xffff;
      }
      // volume
      let vb = (rb(a0 + 47) - rb(a0 + 48) - rw(A(L.GVOL)) - rb(a0 + 49)) & 255;
      if (vb & 0x80) vb = 0;
      // hardware envelope
      const env = rb(a0 + 51);
      if (env) {
        const d2 = per;
        if (env & 0x80) { ymSel(12); ymWrite(0); ymSel(13); ymWrite(0x0a); selectIdle(); }
        if (env & 2) per = 0;
        const fine = env & 8 ? d2 >> 3 : d2 >> 4;
        ymSel(11); ymWrite(fine & 255);
        if (rb(A(L.SMODE))) selectIdle();
      }
      return [per, vb];
    }

    // pattern step of one voice ($1A558); first = voice 1 (counts the positions)
    function voiceStep(a0, first) {
      wb(a0 + 26, rb(a0 + 26) - 1); if (rb(a0 + 26) < 0x80) return;
      wb(a0 + 26, rb(a0 + 27));
      let a1 = rl(a0 + 12);
      for (let guard = 0; ; guard++) {
        if (guard > 4096) throw new Error('music: endless pattern');
        const d0 = rb(a1++);
        if (d0 === 0xff) {                                       // end of pattern: next position
          let a2 = rl(a0) + sw(a0 + 20);
          if (first) {
            ww(a0 + 28, rw(a0 + 28) - 1);
            if (rw(a0 + 28) >= 0x8000) { ww(a0 + 28, rw(A(L.POSLEN))); ww(a0 + 20, 0); ww(a0 + 72, 0); ww(a0 + 124, 0); a2 = rl(a0); }
          }
          const pat = rb(a2); wb(a0 + 33, rb(a2 + 1)); wb(a0 + 32, rb(a2 + 2));
          const t = rb(a2 + 3);
          if ((t & 0xf0) === 0xf0) wb(a0 + 48, t & 15);
          else if ((t & 0xf0) === 0xe0) ww(A(L.SPEED), t & 15);
          wl(a0 + 12, patternAt(pat));
          ww(a0 + 20, rw(a0 + 20) + 12);
          a1 = rl(a0 + 12); continue;
        }
        if (d0 === 0xfe) { wb(a0 + 27, rb(a1)); wb(a0 + 26, rb(a1)); a1++; continue; }
        if (d0 === 0xfd) { wb(a0 + 27, rb(a1)); wb(a0 + 26, rb(a1)); a1++; wl(a0 + 12, a1); return; }
        wb(a0 + 30, d0);
        const info = rb(a1++); wb(a0 + 31, info);
        if (info & 0xe0) wb(a0 + 44, rb(a1++));
        wl(a0 + 12, a1); wl(a0 + 16, 0);
        if (d0 & 0x80) return;                                   // no new instrument
        let a2 = (sw(rl(A(L.VOL)) + 2 * (((info & 31) + rb(a0 + 32)) & 255)) + rl(A(L.BASE))) >>> 0;
        ww(a0 + 22, 0); wb(a0 + 35, rb(a2)); wb(a0 + 34, rb(a2)); a2++;
        let fs = rb(a2++);
        wb(a0 + 39, rb(a2++)); wb(a0 + 43, 0x40); wb(a0 + 40, rb(a2)); wb(a0 + 41, rb(a2)); a2++; wb(a0 + 42, rb(a2++));
        wl(a0 + 4, a2);
        if (info & 0x40) fs = rb(a0 + 44);
        wl(a0 + 8, (sw(rl(A(L.FRQ)) + 2 * fs) + rl(A(L.BASE))) >>> 0);
        ww(a0 + 24, 0); wb(a0 + 37, 0); wb(a0 + 36, 0);
        return;
      }
    }

    // timer D: one call of the play routine ($1A3CA)
    function play() {
      const a5 = A(L.SHADOW);
      if (rb(A(L.STOP))) {
        if (!rb(A(L.SILENT))) {
          wb(A(L.SILENT), 0xff);
          for (const k of [18, 22, 34, 38, 42]) wb(a5 + k, 0);
          if (!rb(A(L.MUTE))) { for (let i = 4; i < 11; i++) { ymSel(rb(a5 + 4 * i)); ymWrite(rb(a5 + 4 * i + 2)); } selectIdle(); }
        }
        return;
      }
      for (let v = 0; v < 3; v++) {
        const [per, vol] = voiceFrame(A(L.V0) + v * VSIZE);
        wb(a5 + 8 * v + 6, per >> 8); wb(a5 + 8 * v + 2, per); wb(a5 + 34 + 4 * v, vol);
      }
      if (rw(A(L.SFXCNT))) unsupported('sound effects');
      ymSel(7); const keep = ym[7] & 0xc0; selectIdle();
      wb(a5 + 30, rb(A(L.MIX)) | keep); wb(a5 + 26, rb(A(L.MIX) + 1));
      if (!rb(A(L.MUTE))) {
        // with digi samples running on timer D the replay leaves voice 3 alone; in the game timer D is stopped meanwhile
        for (let i = 0; i < 11; i++) { ymSel(rb(a5 + 4 * i)); ymWrite(rb(a5 + 4 * i + 2)); }
      }
      ww(A(L.CNT), rw(A(L.CNT)) - 1);
      if (rw(A(L.CNT))) return;
      ww(A(L.CNT), rw(A(L.SPEED)));
      for (let v = 0; v < 3; v++) voiceStep(A(L.V0) + v * VSIZE, v === 0);
    }

    return {
      // Music(nr) of the game: stop, then song 1 of module nr
      start(nr) {
        const m = info.modules[nr - 1]; if (!m) throw new Error('music: no song ' + nr);
        init(info.first, 0, 1); init(m.offset, 1, 1);
      },
      // -> 14 register values (+ r13: register 13 written, which restarts the envelope)
      frame() { r13 = false; play(); return { regs: Array.from(ym.subarray(0, 14)), r13 }; },
      mem,
    };
  }

  // ------------------------------------------------------------------------------------------- YM2149 synthesizer
  // Atari ST (PAL): YM clock = 32.084988 MHz / 16 = 2.0053 MHz. Counted in units of clock/8: a tone flips every TP
  // units (f = clock / 16 TP), the noise LFSR (17 bit) shifts every 2 NP units, the envelope (YM2149: 32 steps of
  // 1.5 dB) steps every EP units. Fixed volumes 1..15 use the levels 3, 5 .. 31 of the envelope scale. Three voices mixed
  // linearly to mono, DC removed (AC coupled output). Checked against Hatari's YM emulation (tools/ymcheck): pitch and
  // the 15 volume steps agree; Hatari's envelope falls faster (~1.8 dB per step), but no Amberstar song uses it.
  const YM_CLOCK = 32084988 / 16;
  const LEVEL = Array.from({ length: 32 }, (_, i) => (i ? Math.pow(10, -(31 - i) * 1.5 / 20) : 0));
  const VOL16 = Array.from({ length: 16 }, (_, i) => (i ? LEVEL[2 * i + 1] : 0));
  // incremental synthesizer: frame(f) sets the registers of one replay frame, render(out, from, to) fills samples
  function Synth(sampleRate, opts) {
    opts = opts || {};
    const units = YM_CLOCK / 8 / sampleRate, gain = opts.gain || 1;
    const tone = [0, 0, 0], tout = [0, 0, 0], tp = [1, 1, 1];
    let ncnt = 0, lfsr = 1, nout = 0, ecnt = 0, epos = 0, eatt = false, ehold = true, elevel = 0, shape = 0, dc = 0;
    let np = 1, ep = 1, mix = 0xff, vol = [0, 0, 0];
    return {
      frame(f) {
        const r = f.regs;
        if (f.r13) { shape = r[13] & 15; eatt = !!(shape & 4); epos = 0; ehold = false; ecnt = 0; }
        for (let c = 0; c < 3; c++) tp[c] = (((r[2 * c + 1] & 15) << 8) | r[2 * c]) || 1;
        np = (r[6] & 31) || 1; ep = ((r[12] << 8) | r[11]) || 1; mix = r[7]; vol = [r[8], r[9], r[10]];
      },
      render(out, from, to) {
        for (let n = from; n < to; n++) {
          for (let c = 0; c < 3; c++) {
            if (tp[c] <= units) { tout[c] = 1; continue; }        // above the sample rate: as the averaged output, on
            tone[c] += units; while (tone[c] >= tp[c]) { tone[c] -= tp[c]; tout[c] ^= 1; }
          }
          ncnt += units; while (ncnt >= 2 * np) { ncnt -= 2 * np; const b = (lfsr ^ (lfsr >> 3)) & 1; lfsr = (lfsr >> 1) | (b << 16); nout = lfsr & 1; }
          ecnt += units;
          while (ecnt >= ep) {
            ecnt -= ep;
            if (ehold) continue;
            if (++epos > 31) {
              if (!(shape & 8)) { ehold = true; elevel = 0; }
              else if (shape & 1) { ehold = true; elevel = (!!(shape & 4) !== !!(shape & 2)) ? 31 : 0; }
              else { if (shape & 2) eatt = !eatt; epos = 0; }
            }
          }
          const env = LEVEL[ehold ? elevel : (eatt ? epos : 31 - epos)];
          let s = 0;
          for (let c = 0; c < 3; c++) {
            if (((mix >> c) & 1 || tout[c]) && ((mix >> (c + 3)) & 1 || nout)) { const v = vol[c]; s += v & 16 ? env : VOL16[v & 15]; }
          }
          s /= 3; dc += (s - dc) * 0.0005;
          out[n] = (s - dc) * gain;
        }
      },
    };
  }
  // whole frame list -> samples
  function synth(frames, sampleRate, opts) {
    opts = opts || {};
    const perFrame = sampleRate / (opts.rate || RATE), out = new Float32Array(Math.round(frames.length * perFrame)), sy = Synth(sampleRate, opts);
    let n = 0;
    for (let f = 0; f < frames.length; f++) { sy.frame(frames[f]); const end = Math.min(out.length, Math.round((f + 1) * perFrame)); sy.render(out, n, end); n = end; }
    return out;
  }

  // program file (unpacked AMBRSTAR.68K with its 28-byte header) -> {img, info} or null
  function fromProgram(prg) {
    if (!prg || prg.length < 28 || prg[0] !== 0x60 || prg[1] !== 0x1a) return null;
    const img = prg.subarray(28, Math.min(prg.length, 28 + u32(prg, 2) + u32(prg, 6))), info = find(img);
    return info ? { img, info } : null;
  }
  // frames until voice 1 is back at the first position (one pass of the song), null if not within max frames
  function songLength(img, info, nr, max) {
    const p = Player(img, info), v1 = info.table + (L.V0 - T0) + 20; p.start(nr);
    let prev = -1;
    for (let f = 0; f < (max || 30000); f++) {
      p.frame(); const pos = (p.mem[v1] << 8) | p.mem[v1 + 1];
      if (prev > 12 && pos === 12) return f;
      prev = pos;
    }
    return null;
  }
  // the map music byte -> song (retail engine, text $24D8): maps 1..64 (wilderness) by travel mode, others by the byte
  const TRAVEL_SONG = [5, 3, 2, 2, 4, 4, 4, 0];

  // frames of song nr (whole loops: stops after `seconds`)
  function render(img, info, nr, seconds) {
    const p = Player(img, info); p.start(nr);
    const frames = []; const n = Math.round(seconds * RATE);
    for (let i = 0; i < n; i++) frames.push(p.frame());
    return frames;
  }

  // 16-bit mono WAV
  function wav(samples, sampleRate) {
    const n = samples.length, b = new Uint8Array(44 + 2 * n), dv = new DataView(b.buffer);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + 2 * n, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true); dv.setUint32(24, sampleRate, true); dv.setUint32(28, 2 * sampleRate, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, 2 * n, true);
    for (let i = 0; i < n; i++) dv.setInt16(44 + 2 * i, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), true);
    return b;
  }

  const api = { RATE, YM_CLOCK, TRAVEL_SONG, find, fromProgram, Player, Synth, synth, songLength, render, wav, LEVEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASM = api;
})(this);
