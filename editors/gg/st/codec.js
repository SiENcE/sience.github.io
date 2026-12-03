// Sylvan Tale (Game Gear) asset codecs: decoders for both formats the game uses, and an LZSS encoder.
// Pure functions on Uint8Array, no DOM: runs in the page (global SYL) and in node (require).
// Formats (docs/ARCHITECTURE.md 6.2), verified byte-exact against the game:
//   moded asset  = mode byte (0 = planar RLE, else LZSS) + payload;  bare LZSS = payload only.
//   LZSS: flag byte (8 items, LSB first). bit 1 = literal byte; bit 0 = ref `lo hi`, lo=hi=0 ends the stream,
//         distance = 0x1000 - (((hi & 15) << 8) | lo) (1..4096), length = (hi >> 4) + 3 (3..18), overlapping copies allowed.
//   planar RLE: 4 plane streams, each: n=0 end, n<0x80 repeat next byte n times, n>=0x80 copy n&0x7F literal bytes;
//         plane p byte i goes to out[4*i+p].
(function (root) {
  'use strict';

  function lzssDecode(rom, pos, maxOut) {
    maxOut = maxOut || 0x10000;
    const out = [];
    for (;;) {
      let flags = rom[pos++];
      for (let k = 0; k < 8; k++) {
        const bit = flags & 1; flags >>= 1;
        if (bit) { out.push(rom[pos++]); }
        else {
          const lo = rom[pos], hi = rom[pos + 1]; pos += 2;
          if (lo === 0 && hi === 0) return { data: Uint8Array.from(out), end: pos };
          const back = 0x1000 - (((hi & 15) << 8) | lo), len = (hi >> 4) + 3;
          if (back > out.length) throw new Error('LZSS reference before stream start at ROM 0x' + (pos - 2).toString(16));
          for (let j = 0; j < len; j++) out.push(out[out.length - back]);
        }
        if (out.length > maxOut) throw new Error('LZSS output too large');
      }
    }
  }

  function planarDecode(rom, pos) {
    const planes = [];
    for (let p = 0; p < 4; p++) {
      const pl = [];
      for (;;) {
        let n = rom[pos++];
        if (n === 0) break;
        if (n < 0x80) { const v = rom[pos++]; for (let j = 0; j < n; j++) pl.push(v); }
        else { n &= 0x7F; for (let j = 0; j < n; j++) pl.push(rom[pos++]); }
      }
      planes.push(pl);
    }
    const size = planes[0].length;
    if (planes.some(pl => pl.length !== size)) throw new Error('planar RLE planes differ in length');
    const out = new Uint8Array(size * 4);
    planes.forEach((pl, p) => { for (let i = 0; i < size; i++) out[4 * i + p] = pl[i]; });
    return { data: out, end: pos };
  }

  // moded asset (loaders $072A / $073B): returns { data, end, mode: 'planar' | 'lzss' }
  function decodeAsset(rom, pos) {
    if (rom[pos] === 0) { const r = planarDecode(rom, pos + 1); r.mode = 'planar'; return r; }
    const r = lzssDecode(rom, pos + 1); r.mode = 'lzss'; return r;
  }

  // Bare LZSS stream with the game's terminator. Optimal parse (shortest stream) by dynamic programming;
  // distances 1..4095 (4096 is avoided so that no reference can look like the 00 00 terminator).
  const MAXD = 4095, MINL = 3, MAXL = 18;
  function lzssEncode(data) {
    const n = data.length;
    // longest match at every position (hash chains over 3-byte keys)
    const head = new Map(), prev = new Int32Array(n).fill(-1);
    const mlen = new Uint8Array(n), mdist = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      if (i + 2 < n) {
        const key = data[i] | (data[i + 1] << 8) | (data[i + 2] << 16);
        let j = head.has(key) ? head.get(key) : -1, steps = 0, best = 0, bd = 0;
        while (j >= 0 && i - j <= MAXD && steps++ < 4096) {
          let l = 0;
          while (l < MAXL && i + l < n && data[j + l] === data[i + l]) l++;
          if (l > best) { best = l; bd = i - j; if (l === MAXL) break; }
          j = prev[j];
        }
        if (best >= MINL) { mlen[i] = best; mdist[i] = bd; }
        prev[i] = head.has(key) ? head.get(key) : -1; head.set(key, i);
      }
    }
    // cost in bits: literal 9, reference 17 (flag bit + payload)
    const cost = new Float64Array(n + 1).fill(Infinity), how = new Int16Array(n + 1);
    cost[0] = 0;
    for (let i = 0; i < n; i++) {
      if (cost[i] + 9 < cost[i + 1]) { cost[i + 1] = cost[i] + 9; how[i + 1] = 1; }
      for (let l = MINL; l <= mlen[i]; l++) if (cost[i] + 17 < cost[i + l]) { cost[i + l] = cost[i] + 17; how[i + l] = l; }
    }
    const items = [];                                  // walk back
    for (let i = n; i > 0;) { const l = how[i]; items.push(l === 1 ? { lit: data[i - 1] } : { len: l, dist: mdist[i - l] }); i -= l; }
    items.reverse();
    items.push({ end: true });
    const out = [];
    for (let k = 0; k < items.length; k += 8) {
      let flags = 0; const body = [];
      for (let b = 0; b < 8 && k + b < items.length; b++) {
        const it = items[k + b];
        if (it.lit !== undefined) { flags |= 1 << b; body.push(it.lit); }
        else if (it.end) { body.push(0, 0); }
        else { const off = (0x1000 - it.dist) & 0xFFF; body.push(off & 255, ((it.len - 3) << 4) | (off >> 8)); }
      }
      out.push(flags, ...body);
    }
    return Uint8Array.from(out);
  }

  function crc32(buf) {
    let c, crc = 0xFFFFFFFF;
    if (!crc32.t) { crc32.t = new Uint32Array(256); for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc32.t[n] = c >>> 0; } }
    for (let i = 0; i < buf.length; i++) crc = crc32.t[(crc ^ buf[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  const api = { lzssDecode, planarDecode, decodeAsset, lzssEncode, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLC = api;
})(typeof self !== 'undefined' ? self : this);
