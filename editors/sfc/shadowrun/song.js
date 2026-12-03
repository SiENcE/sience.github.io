/* Songs, instruments and samples from an ARAM image (port of tools/songs.py, tested JS == Python by tools/test_songs.js).
   Formats: docs/formats/AUDIO.md, analysis/audio_driver/driver.md. Exports root.SRSONG. */
(function (root) {
  'use strict';
  const BASE = 0x0EFE, CYCLES_PER_SEC = 1024000;
  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const w16 = (m, a) => m[a & 0xFFFF] | (m[(a + 1) & 0xFFFF] << 8);

  function pitchName(pb) {
    const o = pb >> 4, n = pb & 15;
    return n >= 12 ? 'O' + o + '.' + n.toString(16).toUpperCase() : NOTE[n] + o;
  }

  function baseTables(m, base) {
    base = base === undefined ? BASE : base;
    const t = {};
    let p = base, n;
    t.nSamples = w16(m, p); p += 2;
    t.dir = p; p += 4 * t.nSamples;
    t.nBlocks = w16(m, p); p += 2;
    t.brr = p; p += 9 * t.nBlocks;
    n = w16(m, p); p += 2 + n;                       // DSP init block
    t.nInstr = w16(m, p); p += 2;
    t.instr = p; p += 16 * t.nInstr;
    n = w16(m, p); p += 2 + 2 * n;                   // LFO pointers
    n = w16(m, p); p += 2 + n;                       // LFO data
    n = w16(m, p); p += 2 + 2 * n;                   // SFX pointers
    n = w16(m, p); p += 2 + n;                       // SFX data
    t.nSongs = w16(m, p); p += 2;
    t.songs = [];
    for (let i = 0; i < t.nSongs; i++) t.songs.push(w16(m, p + 2 * i));
    return t;
  }

  function brrWalk(m, start) {
    let a = start, n = 0;
    while (a + 9 <= 0x10000) {
      const h = m[a]; n++; a += 9;
      if (h & 1) return [n, true, !!(h & 2)];
    }
    return [n, false, false];
  }

  function samples(m, base) {
    base = base === undefined ? BASE : base;
    const t = baseTables(m, base), page = (base + 2) >> 8, out = [];
    for (let i = 0; i < t.nSamples; i++) {
      const a = (page << 8) + 4 * i, s = w16(m, a), l = w16(m, a + 2);
      let [n, ended, lp] = brrWalk(m, s);
      let empty = true;
      for (let k = 0; k < 18; k++) if (m[(s + k) & 0xFFFF]) { empty = false; break; }
      if (empty) { n = 0; ended = false; lp = false; }
      out.push({ index: i, start: s, loop: l, blocks: n, ended, loopFlag: lp, empty });
    }
    return out;
  }

  function instruments(m, base) {
    const t = baseTables(m, base), out = [];
    for (let i = 0; i < t.nInstr; i++) {
      const r = Array.from(m.subarray(t.instr + 16 * i, t.instr + 16 * i + 16));
      out.push({ index: i, lfo: r[0], volume: r[1], fixedPitch: r[2] | (r[3] << 8), srcn: r[4], adsr1: r[5], adsr2: r[6], gain: r[7],
        release: r[8], gate: r[9] | (r[10] << 8), flags: r[11], priority: r[12], pitchTable: r[14] | (r[15] << 8), raw: r });
    }
    return out;
  }

  const clamp16 = v => (v < -32768 ? -32768 : v > 32767 ? 32767 : v);
  function brrDecode(m, start) {
    const out = [];
    let p1 = 0, p2 = 0, a = start, n = 0;
    while (a + 9 <= 0x10000) {
      const h = m[a], shift = h >> 4, filt = (h >> 2) & 3;
      for (let i = 0; i < 16; i++) {
        const byte = m[a + 1 + (i >> 1)];
        let nib = (i & 1) === 0 ? byte >> 4 : byte & 15;
        if (nib >= 8) nib -= 16;
        let s = shift <= 12 ? (nib << shift) >> 1 : (nib < 0 ? -2048 : 0);
        const q1 = p1 >> 1, q2 = p2 >> 1;
        if (filt === 1) s += q1 + ((-q1) >> 4);
        else if (filt === 2) s += 2 * q1 + ((-3 * q1) >> 5) - q2 + (q2 >> 4);
        else if (filt === 3) s += 2 * q1 + ((-13 * q1) >> 6) - q2 + ((3 * q2) >> 4);
        s = clamp16(s);
        s = (((s * 2 + 0x8000) & 0xFFFF) - 0x8000);
        p2 = p1; p1 = s;
        out.push(s);
      }
      a += 9; n++;
      if (h & 1) return { pcm: out, loop: !!(h & 2), blocks: n };
    }
    return { pcm: out, loop: false, blocks: n };
  }

  // mono 16 bit RIFF WAV (Uint8Array); loop = [start, end] adds a `smpl` chunk
  function wavBytes(pcm, rate, loop) {
    rate = rate || 32000;
    const dataLen = pcm.length * 2, smplLen = loop ? 8 + 36 + 24 : 0, total = 4 + 24 + 8 + dataLen + smplLen;
    const buf = new ArrayBuffer(8 + total), dv = new DataView(buf), u8 = new Uint8Array(buf);
    let o = 0;
    const str = s => { for (let i = 0; i < s.length; i++) u8[o++] = s.charCodeAt(i); };
    const u32 = v => { dv.setUint32(o, v >>> 0, true); o += 4; };
    const u16 = v => { dv.setUint16(o, v, true); o += 2; };
    str('RIFF'); u32(total); str('WAVE');
    str('fmt '); u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16);
    str('data'); u32(dataLen);
    for (let i = 0; i < pcm.length; i++) { dv.setInt16(o, pcm[i], true); o += 2; }
    if (loop) {
      str('smpl'); u32(60);
      for (const v of [0, 0, Math.floor(1e9 / rate), 60, 0, 0, 0, 1, 0]) u32(v);
      for (const v of [0, 0, loop[0], loop[1], 0, 0]) u32(v);
    }
    return u8;
  }

  function parseSong(m, song, base) {
    const t = baseTables(m, base), ptr = t.songs[song - 1], h = m.subarray(ptr, ptr + 75);
    const trackLists = [];
    for (let i = 0; i < 8; i++) trackLists.push(h[1 + 2 * i] | (h[2 + 2 * i] << 8));
    const globalPtr = h[17] | (h[18] << 8);
    const nslots = Math.max(0, Math.min(32, trackLists[0] - ptr - 43));
    const imap = Array.from(h.subarray(43, 43 + nslots));
    const tracks = [];
    for (let tr = 0; tr < 8; tr++) {
      let a = trackLists[tr];
      const nxt = Math.min(0x10000, ...trackLists.concat([globalPtr]).filter(x => x > a));
      const order = [];
      while (a + 2 <= nxt) {
        const v = w16(m, a); a += 2;
        order.push(v);
        if (v === 0) break;
      }
      let tick = 0;
      const notes = [], open = new Map();
      for (const pa of order.filter(x => x)) {
        let p = pa;
        for (;;) {
          const c = m[p];
          if (c === 0xFF) break;
          if (c < 0x80) { tick += c + 1; p += 1; }
          else if (c < 0xA0) {
            const pb = m[p + 1], sl = m[p + 2];
            const n = { tick, dur: null, pitch: pb, slot: sl, inst: sl < imap.length ? imap[sl] : null, vel: c & 15, pattern: pa };
            notes.push(n); open.set(sl * 256 + pb, n); p += 3;
          } else if (c < 0xC0) {
            const pb = m[p + 1], k = (c & 31) * 256 + pb, n = open.get(k);
            open.delete(k);
            if (n && n.dur === null) n.dur = tick - n.tick;
            p += 2;
          } else if (c < 0xE0) p += 2;
          else break;
        }
      }
      tracks.push({ mask: h[19 + tr], volL: h[27 + tr], volR: h[35 + tr], list: trackLists[tr], order, ticks: tick, notes });
    }
    const length = Math.max(...tracks.map(t => t.ticks)), spt = 128 * h[0] / CYCLES_PER_SEC;
    return { song, ptr, tempo: h[0], global: globalPtr, imap, tracks, ticks: length, secondsPerTick: spt, seconds: length * spt };
  }

  const noteText = n => [n.tick, n.dur === null ? 'None' : n.dur, n.pitch, n.slot, n.inst !== null ? n.inst : -1, n.vel].join(' ');

  root.SRSONG = { BASE, baseTables, samples, instruments, brrDecode, wavBytes, parseSong, pitchName, noteText };
  if (typeof module !== 'undefined') module.exports = root.SRSONG;
})(typeof window !== 'undefined' ? window : globalThis);
