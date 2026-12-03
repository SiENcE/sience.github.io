// Codec for Buck Rogers: Countdown to Doomsday (Genesis): CRC32 and the game's LZW variant.
// Port of tools/brdata.py (lzw_segment / lzw_stream / lzw_encode); node tools/test_data.js proves JS == Python
// and that every stream of the ROM re-encodes bit for bit.
//
// Format (decoder $9ED8, verified against the 68000 code): codes MSB-first; 0x100 ends a segment and clears the
// dictionary, 0x101 ends the stream. Width state size=8, rmin=2, rmax=0x1FF, E=0x102: read `size` bits, if the
// value <= rmin read one more bit as the top bit. After every code but the first an entry is added while
// E <= rmax (rmin+1, E+1); when E == rmax and size < 11 the width grows (rmax = 2^(size+1)-1, rmin = 0xFFFF).
// The 12-bit limit freezes the dictionary at entry 0xFFF (four encounter pictures need it).
(function (root) {
  'use strict';
  const MAX_SIZE = 11;

  const CRC_T = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC_T[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  class LzwError extends Error {}

  // Decode one segment from bit position `bit`. Returns { out: Uint8Array, bit, stop } (stop 0x100 or 0x101).
  function segment(data, bit, maxOut) {
    maxOut = maxOut || (1 << 20);
    let size = 8, rmin = 2, rmax = 0x1FF, E = 0x102;
    const nbits = data.length * 8;
    const dic = new Map();
    let out = new Uint8Array(4096), n = 0;
    let prev = -1;
    function rd(k) {
      if (bit + k > nbits) throw new LzwError('stream runs past the end of the ROM');
      let v = 0;
      for (let i = 0; i < k; i++) { v = (v << 1) | ((data[bit >> 3] >> (7 - (bit & 7))) & 1); bit++; }
      return v;
    }
    function S(c) { return c < 256 ? [c] : dic.get(c); }
    function push(s) {
      if (n + s.length > out.length) { const o = new Uint8Array(Math.max(out.length * 2, n + s.length)); o.set(out.subarray(0, n)); out = o; }
      for (let i = 0; i < s.length; i++) out[n++] = s[i];
    }
    for (;;) {
      let code = rd(size);
      if (code <= rmin) code |= rd(1) << size;
      if (code === 0x100 || code === 0x101) return { out: out.slice(0, n), bit, stop: code };
      let s;
      if (prev < 0) {
        if (code >= 256) throw new LzwError('first code ' + code.toString(16) + ' is not a literal');
        s = [code];
      } else {
        if (code < 256 || dic.has(code)) s = S(code);
        else if (code === E) { const p = S(prev); s = p.concat([p[0]]); }
        else throw new LzwError('bad code 0x' + code.toString(16) + ' (next entry 0x' + E.toString(16) + ') at bit ' + bit);
        if (E <= rmax) {
          dic.set(E, S(prev).concat([s[0]]));
          rmin = (rmin + 1) & 0xFFFF;
          E++;
          if (E === rmax && size < MAX_SIZE) { size++; rmax = 2 ** (size + 1) - 1; rmin = 0xFFFF; }
        }
      }
      push(s);
      prev = code;
      if (n > maxOut) throw new LzwError('segment longer than allowed');
    }
  }

  // Whole stream: { segs: [Uint8Array], bit (end bit), bytes (all segments joined) }.
  function stream(data, offset) {
    let bit = offset * 8;
    const segs = [];
    for (;;) {
      const r = segment(data, bit);
      segs.push(r.out); bit = r.bit;
      if (r.stop === 0x101) break;
    }
    return { segs, bit, bytes: concat(segs) };
  }

  // A module that may lack its END code (text module 0x61): decode until the decoder fails.
  function tolerant(data, offset) {
    let bit = offset * 8;
    const segs = [];
    for (;;) {
      let r;
      try { r = segment(data, bit); } catch (e) { return { segs, bit: null, bytes: concat(segs), clean: false }; }
      segs.push(r.out); bit = r.bit;
      if (r.stop === 0x101) return { segs, bit, bytes: concat(segs), clean: true };
    }
  }

  function concat(list) {
    let n = 0; for (const a of list) n += a.length;
    const o = new Uint8Array(n); let p = 0;
    for (const a of list) { o.set(a, p); p += a.length; }
    return o;
  }

  // Inverse of stream(): { bytes (padded to a byte), bits }.
  function encode(segs) {
    const bytes = []; let acc = 0, nacc = 0, total = 0;
    function write(v, k) {
      for (let i = k - 1; i >= 0; i--) {
        acc = (acc << 1) | ((v >> i) & 1); nacc++; total++;
        if (nacc === 8) { bytes.push(acc); acc = 0; nacc = 0; }
      }
    }
    segs.forEach((seg, k) => {
      const end = k === segs.length - 1 ? 0x101 : 0x100;
      let size = 8, rmin = 2, rmax = 0x1FF, E = 0x102, first = true;
      function emit(code) {
        const low = code & ((1 << size) - 1);
        write(low, size);
        if (low <= rmin) write((code >> size) & 1, 1);
        else if (code >= (1 << size)) throw new LzwError('code 0x' + code.toString(16) + ' not representable');
        if (first) first = false;
        else if (E <= rmax) {
          rmin = (rmin + 1) & 0xFFFF; E++;
          if (E === rmax && size < MAX_SIZE) { size++; rmax = 2 ** (size + 1) - 1; rmin = 0xFFFF; }
        }
      }
      const table = new Map(); let nxt = 0x102;
      if (seg.length) {
        let cur = seg[0];
        for (let i = 1; i < seg.length; i++) {
          const c = seg[i], key = cur * 256 + c, hit = table.get(key);
          if (hit !== undefined) cur = hit;
          else {
            emit(cur);
            if (nxt <= 0xFFF) table.set(key, nxt++);
            cur = c;
          }
        }
        emit(cur);
      }
      emit(end);
    });
    if (nacc) bytes.push(acc << (8 - nacc));
    return { bytes: Uint8Array.from(bytes), bits: total };
  }

  // Split data into segments the way the game's files do it is not needed: one segment per file is valid.
  // Bit-compare `bits` bits of a at bit 0 with b at bit offset `bitoff`.
  function sameBits(a, b, bitoff, bits) {
    for (let i = 0; i < bits; i++) {
      const x = (a[i >> 3] >> (7 - (i & 7))) & 1, j = bitoff + i, y = (b[j >> 3] >> (7 - (j & 7))) & 1;
      if (x !== y) return false;
    }
    return true;
  }

  const api = { crc32, segment, stream, tolerant, encode, concat, sameBits, LzwError, MAX_SIZE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRC = api;
})(typeof self !== 'undefined' ? self : this);
