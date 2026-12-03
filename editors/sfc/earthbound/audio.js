// EarthBound audio (port of tools/eb_audio.py, docs/formats/AUDIO.md): song / pack tables, the SPC700 memory image of a song, and a Player that runs the game's own
// N-SPC engine in the page (editor/spc.js = SPC700 + DSP). Exports root.EBAUDIO.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const SPC = typeof require !== 'undefined' ? require('./spc.js') : root.EBSPC;
  const H = R.hiromOff;
  const SONG_TABLE = 0xC4F70A, PACK_TABLE = 0xC4F947, SONGS = 191, ENGINE_PACK = 1, SONG_START_TABLE = 0x2E4A;

  // Pack numbers of song n (1..191): [sample set, second sample set, sequence data], 255 = none.
  function songPacks(rom, n) { const o = H(SONG_TABLE) + 3 * (n - 1); return [rom[o], rom[o + 1], rom[o + 2]]; }
  function packAddr(rom, k) { const o = H(PACK_TABLE) + 3 * k; return rom[o] << 16 | rom[o + 1] | rom[o + 2] << 8; }
  // [{ aram, off (file offset), len }] of pack k: blocks [u16 length, u16 ARAM address, data], length 0 ends the list
  function packBlocks(rom, k) {
    let o = H(packAddr(rom, k)); const out = [];
    for (;;) {
      const ln = rom[o] | rom[o + 1] << 8; o += 2;
      if (ln === 0) return out;
      const ad = rom[o] | rom[o + 1] << 8; o += 2;
      out.push({ aram: ad, off: o, len: ln }); o += ln;
    }
  }
  function loadPack(rom, aram, k) { for (const b of packBlocks(rom, k)) aram.set(rom.subarray(b.off, b.off + b.len), b.aram); }
  // 64 KB SPC700 memory as the game leaves it for a song: engine pack, then the song's packs (order of $C4:FBBD)
  function aramImage(rom, song) {
    const a = new Uint8Array(65536);
    loadPack(rom, a, ENGINE_PACK);
    if (song) for (const k of songPacks(rom, song)) if (k !== 255) loadPack(rom, a, k);
    return a;
  }
  // Which ROM file offset each ARAM address of a song's memory image comes from: Int32Array(65536), -1 = not uploaded (later packs override earlier ones, like aramImage)
  function aramOffsets(rom, song) {
    const m = new Int32Array(65536).fill(-1), put = (k) => { for (const b of packBlocks(rom, k)) for (let i = 0; i < b.len; i++) m[b.aram + i] = b.off + i; };
    put(ENGINE_PACK);
    if (song) for (const k of songPacks(rom, song)) if (k !== 255) put(k);
    return m;
  }
  // The packs that may hold song data (everything the song table references, plus the engine pack): file offsets inside their blocks
  function packOffsetSet(rom) {
    const set = new Uint8Array(rom.length), packs = new Set([ENGINE_PACK]);
    for (let n = 1; n <= SONGS; n++) for (const k of songPacks(rom, n)) if (k !== 255) packs.add(k);
    for (const k of packs) for (const b of packBlocks(rom, k)) set.fill(1, b.off, b.off + b.len);
    return set;
  }
  function songStart(aram, n) { const o = SONG_START_TABLE + 2 * (n - 1); return aram[o] | aram[o + 1] << 8; }

  // Field music (port of eb_audio.map_music): sector regions + per-region lists [{ flag, set, song, extra }]
  function mapMusic(rom) {
    const sectors = Array.from(rom.subarray(H(0xDCD637), H(0xDCD637) + 2560)), regions = new Map();
    for (const r of [...new Set(sectors)].sort((a, b) => a - b)) {
      const p = (rom[H(0xCF58EF) + 2 * r] | rom[H(0xCF58EF) + 2 * r + 1] << 8) & 0x7FFF; let o = H(0xCF0000 | p); const ent = [];
      for (;;) { const w = rom[o] | rom[o + 1] << 8; ent.push({ flag: w & 0x7FFF, set: !!(w & 0x8000), song: rom[o + 2], extra: rom[o + 3] }); o += 4; if (w === 0 || ent.length > 16) break; }
      regions.set(r, ent);
    }
    return { sectors, regions };
  }
  // Map<song, sorted sector indices (sx + 32 * sy)> where the song can play
  function songUsage(rom) {
    const mm = mapMusic(rom), out = new Map();
    mm.sectors.forEach((r, i) => { for (const e of mm.regions.get(r)) { if (!out.has(e.song)) out.set(e.song, new Set()); out.get(e.song).add(i); } });
    return new Map([...out.entries()].map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
  }

  // Runs the real engine on the image of one song. 32 kHz stereo; one tick counter like tools/audio_keyons.js (engine tick = $07F9, first = $0787).
  class Player {
    constructor(rom, song) {
      this.rom = rom; this.song = song;
      const a = aramImage(rom, song);
      const apu = this.apu = new SPC.Apu();
      apu.romReadable = false; apu.ram.set(a); apu.pc = 0x0500; apu.sp = 0xEF; apu.cpuCyclesLeft = 0;
      this.ticks = -1; this.started = false; this.cmd = false;
      const ro = apu.runOpcode.bind(apu), self = this;
      apu.runOpcode = function () {
        if (self.cmd) { if (this.pc === 0x0787) { self.started = true; self.ticks = -1; } else if (this.pc === 0x07F9 && self.started) self.ticks++; }
        return ro();
      };
      apu.generate(8000);                     // the engine initialises itself (0.25 s of silence, dropped)
      apu.writePort(0, song); this.cmd = true;
      this.frames = 0;
    }
    // frames of interleaved Int16 stereo
    render(frames) { this.frames += frames; return this.apu.generate(frames); }
    stop() { this.cmd = false; this.apu.writePort(0, 0); }
    // A sound effect: the id goes to port 3 (ports 1 / 2 have effects too, see docs/formats/AUDIO.md), bit 7 toggles with every send like `$C0:ABE0` does
    sfx(id, port) {
      port = port || 3; this.tog = this.tog || [0, 0, 0, 0];
      this.apu.writePort(port, (id & 0x7F) | (this.tog[port] ? 0x80 : 0)); this.tog[port] ^= 1;
    }
    dspRegs() { return this.apu.dspRegs(); }
  }

  // Effects that make sound: port 3 ids 1..126, port 2 id 2 (probed with the real engine: tools/probe_sfx.js)
  const SFX_PORT3 = Array.from({ length: 126 }, (_, i) => i + 1), SFX_PORT2 = [2];
  const api = { aramOffsets, packOffsetSet, mapMusic, songUsage, SFX_PORT3, SFX_PORT2, SONGS, songPacks, packAddr, packBlocks, loadPack, aramImage, songStart, Player, ENGINE_PACK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBAUDIO = api;
})(typeof self !== 'undefined' ? self : this);
