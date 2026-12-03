/* Shadowrun audio, ROM side in JS: what the 65816 sends to the SPC700 (docs/formats/AUDIO.md), driving the JS Apu of spc.js.
   Port of tools/audio.py (directories, streams) and tools/spcdrv.py (IPL boot protocol, command / byte-pair protocol,
   base stream, set streams, songs, sound effects). Tested JS == C core by tools/test_audio.js. Exports root.SRA.

     const g = new SRA.Game(rom);       // boots the driver and the base stream (a few 100 ms)
     g.playSong(7);                     // upload song 7 (+ its sets) and start it
     const pcm = g.render(4096);        // Int16Array, 4096 stereo frames interleaved (L,R), 32000 Hz; call again for the next chunk
     g.playSfx(5); g.playSfx(0x2F, 0x2F);   // sound effect id, optional sound set that must be loaded first
     g.stop();                          // command 4 / 0
   The APU is stepped in small chunks exactly like spcdrv.py does while it waits for the port handshakes, so a Game is
   bit-identical to the Python driver (the tests compare ARAM, DSP registers and PCM). */
(function (root) {
  'use strict';
  const SPC = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./spc.js') : root.SRSPC;

  const DRIVER_ROM = [0x96, 0xE1A3], DRIVER_LEN = 0x0C55, DRIVER_ARAM = 0x0200;
  const SFX_TABLE = [0x80, 0xC474], SFX_COUNT = 54;    // native 76: sound table (entry & $FF = id, bit 15 = set to load first)
  const off = (bank, addr) => (bank & 0x7F) * 0x8000 + (addr - 0x8000);

  class Audio {
    constructor(rom) {
      this.rom = rom;
      this.dirs = [this.directory(0x9F, this.w(0x83, 0xFFFA)), this.directory(0x9F, this.w(0x83, 0xFFFD))];
    }
    w(b, a) { const o = off(b, a); return this.rom[o] | (this.rom[o + 1] << 8); }
    l(b, a) { const o = off(b, a); return this.rom[o] | (this.rom[o + 1] << 8) | (this.rom[o + 2] << 16); }

    // directory: u16 list offset, u24 base stream, 4-byte records {id, u24 stream} from +5 (ended by $FF), (song,set) pairs at the list offset
    directory(bank, a) {
      const lstOff = this.w(bank, a), base = this.l(bank, a + 2), recs = [], pairs = [];
      for (let y = 5; ; y += 4) {
        const rid = this.rom[off(bank, a + y)];
        if (rid === 0xFF) break;
        recs.push([rid, this.l(bank, a + y + 1)]);
      }
      for (let y = lstOff; this.rom[off(bank, a + y)] !== 0; y += 2) pairs.push([this.rom[off(bank, a + y)], this.rom[off(bank, a + y + 1)]]);
      return { addr: [bank, a], listOff: lstOff, base, records: recs, pairs };
    }

    // stream at a 24-bit ROM pointer -> { dest, blocks: [{kind:'copy', len, rom} | {kind:'fill', n, value}], total }
    stream(ptr) {
      const bank = ptr >> 16, a = ptr & 0xFFFF;
      const total = this.w(bank, a), dest = this.w(bank, a + 2);
      let left = total - 2, y = 4;
      const blocks = [];
      while (left > 0) {
        const v = this.w(bank, a + y);
        if (v & 0x8000) {
          const n = v & 0x7FFF;
          blocks.push({ kind: 'fill', n, value: this.w(bank, a + y + 2) });
          left -= 2 * n; y += 4;
        } else {
          blocks.push({ kind: 'copy', len: v, rom: this.l(bank, a + y + 2) });
          left -= v; y += 5;
        }
      }
      if (left !== 0) throw new Error('audio stream at $' + ptr.toString(16) + ' does not add up (' + left + ')');
      return { dest, blocks, total };
    }

    // the byte sequence $81:F136 / $81:F1D4 feed to $81:F0DE for one stream
    blob(ptr) {
      const s = this.stream(ptr), out = [];
      for (const b of s.blocks) {
        if (b.kind === 'copy') {
          const o = off(b.rom >> 16, b.rom & 0xFFFF);
          for (let i = 0; i < b.len; i++) out.push(this.rom[o + i]);
        } else {
          for (let i = 0; i < b.n; i++) out.push(b.value & 0xFF, b.value >> 8);
        }
      }
      return { dest: s.dest, data: Uint8Array.from(out), blocks: s.blocks, total: s.total };
    }

    record(d, rid) {
      for (const [r, p] of this.dirs[d].records) if (r === rid) return p;
      return null;
    }

    // stream pointers uploaded for song N: listed sets, then the record $FF - N
    setsOfSong(d, song) {
      const out = [];
      for (const [sid, setid] of this.dirs[d].pairs) if (sid === song) out.push({ kind: 'set', id: setid, ptr: this.record(d, setid) });
      out.push({ kind: 'song', id: 0xFF - song, ptr: this.record(d, 0xFF - song) });
      return out;
    }

    driver() { const o = off(DRIVER_ROM[0], DRIVER_ROM[1]); return this.rom.slice(o, o + DRIVER_LEN); }

    // static ARAM image after driver + base stream + song N (the driver's own variables are not modelled)
    aram(song, d = 0) {
      const ram = new Uint8Array(0x10000);
      ram.set(this.driver(), DRIVER_ARAM);
      const base = this.blob(this.dirs[d].base);
      ram.set(base.data, base.dest);
      for (const s of this.setsOfSong(d, song)) {
        if (s.ptr === null) continue;
        const b = this.blob(s.ptr);
        ram.set(b.data, b.dest);
      }
      return ram;
    }

    // songs 1..12 of directory 0 (record id = $FF - song) with their stream sizes
    songs(d = 0) {
      const out = [];
      for (let n = 1; n <= 12; n++) {
        const ptr = this.record(d, 0xFF - n);
        out.push({ song: n, record: 0xFF - n, ptr, bytes: ptr === null ? 0 : this.stream(ptr).total - 2 });
      }
      return out;
    }

    // native 76 sound table: [{ index, id, set (sound set to load first or 0), word }]
    sfxTable() {
      const o = off(SFX_TABLE[0], SFX_TABLE[1]), out = [];
      for (let i = 0; i < SFX_COUNT; i++) {
        const e = this.rom[o + 2 * i] | (this.rom[o + 2 * i + 1] << 8);
        out.push({ index: i, id: e & 0xFF, set: (e & 0x8000) ? (e & 0xFF) : 0, word: e });
      }
      return out;
    }
  }

  class Game {
    constructor(rom, directory = 0) {
      this.rom = rom;
      this.A = new Audio(rom);
      this.d = directory;
      this.apu = new SPC.Apu();
      this.cnt = 0;            // $1CE4: the CPU's command counter
      this.pend = -1;          // $1CE6/$1CE7: pending first byte of a pair
      this.loadedSet = 0;      // $1CE0
      this.mode = 0;           // $1CE2
      this.boot();
    }

    /* ---- the primitives of tools/spcdrv.py class Spc */
    w(port, v) { this.apu.writePort(port, v & 0xFF); }
    r(port) { return this.apu.readPort(port); }
    run(n) { this.apu.run(n); }
    wait(port, val, limit = 4000000) {
      let n = 0;
      while (this.r(port) !== (val & 0xFF)) {
        this.run(64); n += 64;
        if (n > limit) throw new Error('timeout waiting for port ' + port + ' == ' + (val & 0xFF).toString(16) + ' (is ' + this.r(port).toString(16) + ')');
      }
    }

    // $81:F049: IPL boot protocol, ends when the driver answers $CA on port 1
    ipl(data, dest, entry) {
      this.apu.reset();
      this.cnt = 0; this.pend = -1;
      this.run(100);
      while (!(this.r(0) === 0xAA && this.r(1) === 0xBB)) this.run(64);
      this.w(1, 0xBC); this.w(2, dest & 0xFF); this.w(3, dest >> 8); this.w(0, 0xCC);
      this.wait(0, 0xCC);
      for (let i = 0; i < data.length; i++) { this.w(1, data[i]); this.w(0, i & 0xFF); this.wait(0, i & 0xFF); }
      this.w(1, 0); this.w(2, entry & 0xFF); this.w(3, entry >> 8); this.w(0, (data.length + 1) & 0xFF);
      this.wait(1, 0xCA);
      this.w(0, 0); this.cnt = 0;
    }

    // $81:F0AB: command a with the 16-bit value x
    cmd(a, x) {
      this.wait(0, this.cnt);
      this.w(2, x & 0xFF); this.w(3, x >> 8);
      this.cnt = (this.cnt + 1) & 0xFF;
      this.w(1, a); this.w(0, this.cnt);
    }

    // $81:F0DE: bytes go out in pairs through ports 1 and 2
    byte(b) {
      if (this.pend < 0) { this.pend = b & 0xFF; return; }
      this.wait(0, this.cnt);
      this.w(1, this.pend); this.w(2, b);
      this.cnt = (this.cnt + 1) & 0xFF;
      this.w(0, this.cnt);
      this.pend = -1;
    }
    flush(filler = 0) { if (this.pend >= 0) this.byte(filler); }
    word(v) { this.byte(v & 0xFF); this.byte(v >> 8); }

    /* ---- the sound side of the game */
    boot() {
      this.ipl(this.A.driver(), DRIVER_ARAM, DRIVER_ARAM);          // $81:F123
      this.cmd(8, 0);                                               // $81:EFB5
      this.cmd(0x0D, 0x2020);
      this.cmd(4, 0);                                               // $81:F2CD with A = 0
      this.base();                                                  // $81:F136
      this.mode = 3;
      this.cmd(0x0F, 3);                                            // $81:F020..
      this.cmd(3, 0x0808);
    }

    base() {
      const b = this.A.blob(this.A.dirs[this.d].base);
      this.cmd(1, b.total - 2);
      this.pend = -1;
      this.word(b.dest);
      for (let i = 0; i < b.data.length; i++) this.byte(b.data[i]);
      this.flush(b.data.length ? b.data[b.data.length - 1] : 0);
    }

    // $81:F1D4 for one set stream (single block streams: cmd $10 with the length, then dest and the bytes)
    uploadSet(ptr) {
      const b = this.A.blob(ptr);
      if (b.blocks.length !== 1 || b.blocks[0].kind !== 'copy') throw new Error('sound set stream with several blocks: not modelled');
      this.cmd(0x10, b.total - 2);
      this.pend = -1;
      this.word(b.dest);
      for (let i = 0; i < b.data.length; i++) this.byte(b.data[i]);
      this.flush(b.data.length ? b.data[b.data.length - 1] : 0);
    }

    // $81:EFEB -> $81:F2FE
    playSong(n) {
      this.cmd(4, 0);
      for (const s of this.A.setsOfSong(this.d, n)) if (s.ptr !== null) this.uploadSet(s.ptr);
      this.cmd(4, 0x100 | n);
      this.cmd(0x0D, 0x2020);
      this.cmd(2, 0x7F7F);
    }

    stop() { this.cmd(4, 0); }

    // native 76 ($80:C42F): upload the set when needed, cmd 6 stereo volume, cmd $0F mode, cmd 5 = $FF00 | id
    playSfx(sid, setId, vol = 0xFF, pan = 64, mode = 3) {
      if (setId !== undefined && setId !== null && setId !== this.loadedSet) {
        this.loadedSet = setId;
        this.uploadSet(this.A.record(this.d, setId));
      }
      const left = Math.floor(((vol >> 1) * (127 - pan)) / 127), right = Math.floor(((vol >> 1) * pan) / 127);
      this.cmd(6, (right << 8) | left);
      if (mode !== this.mode) { this.mode = mode; this.cmd(0x0F, mode); }
      this.cmd(5, 0xFF00 | sid);
    }

    // frames of stereo 32 kHz PCM (Int16Array, interleaved); consecutive calls continue the stream
    render(frames) { return this.apu.generate(frames); }
    flushPcm() { this.apu.flush(); }
    ram() { return this.apu.ram.slice(); }
    dspRegs() { return this.apu.dspRegs(); }
  }

  root.SRA = { Audio, Game, DRIVER_ARAM, DRIVER_LEN, off };
  if (typeof module !== 'undefined') module.exports = root.SRA;
})(typeof window !== 'undefined' ? window : globalThis);
