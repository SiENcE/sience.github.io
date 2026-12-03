// Shadowrun (SNES) codecs: CRC32 and the game's LZ format ($80:9EA7, docs/formats/LZ.md).
// JS port of tools/sr_codec.py; node tools/test_codec.js proves JS == Python (decoder and encoder byte for byte).
(function (root) {
  'use strict';

  // ---- CRC32 ----
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // ---- LoROM addressing ----
  function loromOff(addr24) {
    const bank = (addr24 >>> 16) & 0x7F, adr = addr24 & 0xFFFF;
    if (adr < 0x8000 && !(bank >= 0x40 && bank < 0x70)) throw new Error('not a ROM address: ' + hex6(addr24));
    return (bank << 15) | (adr & 0x7FFF);
  }
  function hex6(v) { return '$' + v.toString(16).toUpperCase().padStart(6, '0'); }

  // ---- LZ decoder ----
  // Reads the stream through the CPU address space (24-bit [dp],y adds), like the game.
  // Returns { data: Uint8Array, size, out, literalEnd, bitEnd, srcLen } (srcLen = bytes really used).
  function decompress(rom, addr24, size) {
    const byte = i => rom[loromOff((addr24 + i) & 0xFFFFFF) % rom.length];
    const word = i => byte(i) | (byte(i + 1) << 8);
    if (size === undefined || size === null) size = word(0);
    const bitStart = word(2) + 2;
    let litpos = 4, bitpos = bitStart, left = 0, w = 0, used = 0;
    const bit = () => {
      if (left === 0) {
        const v = word(bitpos);
        w = ((v & 0xFF) << 8) | (v >> 8);
        bitpos += 2;
        left = 16;
      }
      left--;
      used++;
      return (w >> left) & 1;
    };
    const gamma = () => { let v = 1; while (bit() === 0) v = (v << 1) | bit(); return v; };
    const out = [];
    let literalNext = true;
    for (;;) {
      if (literalNext) {
        const n = gamma();
        for (let k = 0; k < n; k++) out.push(byte(litpos++));
        if (out.length >= size) break;
      }
      const cur = out.length;
      const nbits = cur < 0x100 ? bitLength(cur) : 8 + bitLength(cur >> 8);
      let pos = 0;
      for (let k = 0; k < nbits; k++) pos = (pos << 1) | bit();
      const length = gamma() + 2;
      for (let k = 0; k < length; k++) out.push(out[pos + k]);
      if (out.length >= size) break;
      literalNext = bit() === 0;
    }
    const usedEnd = bitStart + ((used + 7) >> 3);
    return { data: Uint8Array.from(out), size, out: out.length, literalEnd: litpos, bitEnd: bitpos,
             srcLen: Math.max(litpos, usedEnd) };
  }
  // Size-less stream as loaded by $80:9E8A (callers pass the pointer 2 bytes before the data).
  function decompressShort(rom, addr24, size) {
    return decompress(rom, (addr24 - 2) & 0xFFFFFF, size === undefined ? 0x80 : size);
  }
  // A stream held in a byte array (no ROM addressing): placed at $00:8000 (short: $00:8002) of a fake bank.
  function decompressBytes(blob, size, short) {
    const off = short ? 2 : 0;
    if (blob.length + off > 0x8000) throw new Error('stream too large');
    const rom = new Uint8Array(0x8000);
    rom.set(blob, off);
    return decompress(rom, 0x008000, short ? 0x80 : size);
  }
  function bitLength(n) { return n === 0 ? 0 : 32 - Math.clz32(n); }

  // ---- LZ encoder (bit-optimal parse; port of sr_codec._tokens_optimal) ----
  function posBits(cur) { return cur < 0x100 ? bitLength(cur) : 8 + bitLength(cur >> 8); }
  function gammaBits(v) { return 2 * (bitLength(v) - 1) + 1; }

  function longestMatch(data, i, heads, maxCands) {
    if (maxCands === undefined) maxCands = 512;
    if (i + 1 >= data.length) return [0, 0];
    const cands = heads.get(data[i] << 8 | data[i + 1]);
    if (!cands) return [0, 0];
    let bestLen = 0, bestPos = 0;
    const n = data.length;
    const lo = Math.max(0, cands.length - maxCands);
    for (let c = cands.length - 1; c >= lo; c--) {
      const p = cands[c];
      let k = 2;
      while (i + k < n && data[p + k] === data[i + k]) k++;
      if (k > bestLen) {
        bestLen = k; bestPos = p;
        if (i + k === n) break;
      }
    }
    return [bestLen, bestPos];
  }
  function addHead(heads, data, p) {
    if (p + 1 < data.length) {
      const key = data[p] << 8 | data[p + 1];
      let l = heads.get(key);
      if (!l) heads.set(key, l = []);
      l.push(p);
    }
  }

  function tokensOptimal(data) {
    const n = data.length;
    let heads = new Map();
    const maxlen = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) {
      if (i > 0) maxlen[i] = longestMatch(data, i, heads)[0];
      addHead(heads, data, i);
    }
    const INF = Infinity;
    const cost0 = new Float64Array(n + 1).fill(INF), cost1 = new Float64Array(n + 1).fill(INF);
    const back0 = new Array(n + 1), back1 = new Array(n + 1);
    cost0[0] = 0;
    const runEnds = [];
    for (let j = 1; j <= n; j++) if (j === n || maxlen[j] >= 3) runEnds.push(j);
    let re = 0;   // first run end > i
    for (let i = 0; i < n; i++) {
      while (re < runEnds.length && runEnds[re] <= i) re++;
      const c0 = cost0[i], c1 = cost1[i];
      if (c0 < INF) {
        const flag = i > 0 ? 1 : 0;
        for (let r = re; r < runEnds.length; r++) {
          const j = runEnds[r], L = j - i;
          const c = c0 + flag + gammaBits(L) + 8 * L;
          if (c < cost1[j]) { cost1[j] = c; back1[j] = ['lit', i, 0]; }
        }
      }
      if (i > 0 && maxlen[i] >= 3) {
        const pb = posBits(i);
        for (const [st, base, flag] of [[0, c0, 1], [1, c1, 0]]) {
          if (base === INF) continue;
          for (let m = 3; m <= maxlen[i]; m++) {
            const c = base + flag + pb + gammaBits(m - 2);
            if (c < cost0[i + m]) { cost0[i + m] = c; back0[i + m] = ['match', i, st]; }
          }
        }
      }
    }
    let st = cost0[n] <= cost1[n] ? 0 : 1, j = n;
    const rev = [];
    while (j > 0) {
      const [kind, i, prevSt] = st === 0 ? back0[j] : back1[j];
      rev.push(kind === 'lit' ? ['lit', i, j] : ['match', i, j - i]);
      j = i; st = prevSt;
    }
    rev.reverse();
    // resolve match source positions
    heads = new Map();
    let ptr = 0;
    const addUntil = k => { while (ptr < k) addHead(heads, data, ptr++); };
    const out = [];
    for (const t of rev) {
      if (t[0] === 'lit') { out.push(t); addUntil(t[2]); }
      else {
        const i = t[1], length = t[2];
        addUntil(i);
        const [bestLen, bestPos] = longestMatch(data, i, heads);
        if (bestLen < length) throw new Error('match lost');
        out.push(['match', bestPos, length]);
        addUntil(i + length);
      }
    }
    return out;
  }

  function encode(data) {
    if (!data.length) throw new Error('empty data');
    const toks = tokensOptimal(data);
    const lits = [];
    const words = [];
    let cur16 = 0, nb = 0;
    const bit = b => { cur16 = (cur16 << 1) | (b & 1); if (++nb === 16) { words.push(cur16); cur16 = 0; nb = 0; } };
    const bits = (v, count) => { for (let i = count - 1; i >= 0; i--) bit((v >> i) & 1); };
    const gamma = v => { for (let i = bitLength(v) - 2; i >= 0; i--) { bit(0); bit((v >> i) & 1); } bit(1); };
    let prev = null, cur = 0;
    for (const t of toks) {
      if (t[0] === 'lit') {
        if (prev === 'match') bit(0);
        gamma(t[2] - t[1]);
        for (let k = t[1]; k < t[2]; k++) lits.push(data[k]);
        cur += t[2] - t[1];
      } else {
        if (prev === 'match') bit(1);
        bits(t[1], posBits(cur));
        gamma(t[2] - 2);
        cur += t[2];
      }
      prev = t[0];
    }
    if (cur !== data.length) throw new Error('encoder length mismatch');
    const half = nb > 0 && nb <= 8;
    if (nb) words.push(cur16 << (16 - nb));
    const bitBytes = [];
    for (const w of words) bitBytes.push(w >> 8, w & 0xFF);
    if (half) bitBytes.pop();
    return { lits: Uint8Array.from(lits), bits: Uint8Array.from(bitBytes) };
  }
  // Full stream: +0 size, +2 B, +4 literals, bits at +B+2.
  function compress(data) {
    if (!(data.length > 0 && data.length <= 0xFFFF)) throw new Error('size out of range: ' + data.length);
    const { lits, bits } = encode(data);
    const b = lits.length + 2;
    const out = new Uint8Array(4 + lits.length + bits.length);
    out.set([data.length & 0xFF, data.length >> 8, b & 0xFF, b >> 8]);
    out.set(lits, 4);
    out.set(bits, 4 + lits.length);
    return out;
  }
  // Short stream for $80:9E8A: exactly 128 bytes out; +0 B, +2 literals, bits at +B.
  function compressShort(data) {
    if (data.length !== 0x80) throw new Error('short streams hold exactly 128 bytes');
    const { lits, bits } = encode(data);
    const b = lits.length + 2;
    const out = new Uint8Array(2 + lits.length + bits.length);
    out.set([b & 0xFF, b >> 8]);
    out.set(lits, 2);
    out.set(bits, 2 + lits.length);
    return out;
  }

  const api = { crc32, loromOff, hex6, decompress, decompressShort, decompressBytes, compress, compressShort };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRC = api;
})(typeof self !== 'undefined' ? self : this);
