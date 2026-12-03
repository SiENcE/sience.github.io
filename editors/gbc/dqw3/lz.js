// LZSS decompressor of Dragon Warrior III (GBC), port of tools/dw3_lz.py (game routine 00:2B8A).
(function (root) {
  'use strict';
  // -> { data: Uint8Array (cut to the stream length), size: compressed bytes, unwritten: bool }
  // strict: throw when a back reference reads destination bytes this stream has not written (else they read as 0)
  function decompress(rom, offset, dest, strict) {
    dest = dest === undefined ? 0xD000 : dest;
    let o = offset;
    const length = rom[o] | (rom[o + 1] << 8);
    o += 2;
    const mem = new Uint8Array(length + 32 + 256);
    let n = 0, flags = 0, nbits = 0, unwritten = false;
    const put = v => { if (n >= mem.length) throw new Error('LZ overrun'); mem[n++] = v; };
    for (;;) {
      if (nbits === 0) { flags = rom[o++]; nbits = 8; }
      nbits--;
      const bit = flags & 1;
      flags >>= 1;
      if (bit) put(rom[o++]);
      else {
        const lo = rom[o], hi = rom[o + 1];
        o += 2;
        let count = (lo & 0x0F) + 3;
        const dist = (hi << 4) | (lo >> 4);
        let src = (dest + n - dist) & 0xFFFF;
        let done = false;
        if (src < dest) {
          let zeros = ((-(src & 0xFF)) & 0xFF) || 256;
          for (;;) {
            put(0); count--;
            if (count === 0) { done = true; break; }
            zeros--;
            if (zeros === 0) break;
          }
          src = dest;
        }
        if (!done) {
          for (let k = 0; k < count; k++) {
            if (src - dest >= n) {
              if (strict) throw new Error('LZ stream reads ' + src.toString(16) + ' before it is written');
              unwritten = true; put(0);
            } else put(mem[src - dest]);
            src++;
          }
        }
      }
      if (n >= length) break;
    }
    return { data: mem.slice(0, length), size: o - offset, unwritten };
  }
  const api = { decompress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3LZ = api;
})(typeof self !== 'undefined' ? self : this);
