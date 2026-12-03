// EarthBound (SNES, USA): CRC32 and the game's decompression codec (port of tools/eb_codec.py; routine $C4:1A9E).
(function (root) {
  'use strict';
  const TABLE = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c; }
  function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; }

  // Decompress from file offset `src`. Returns { data: Uint8Array, used } (used includes the $FF terminator).
  function decompress(rom, src, limit) {
    limit = limit || 0x20000;
    const out = new Uint8Array(limit + 0x400); let n = 0, y = src;
    const rev = (v) => { let r = 0; for (let i = 0; i < 8; i++) r |= ((v >> i) & 1) << (7 - i); return r; };
    for (;;) {
      if (y >= rom.length) throw new Error('ran off the ROM');
      const b = rom[y++];
      if (b === 0xFF) return { data: out.slice(0, n), used: y - src };
      let typ, len;
      if ((b & 0xE0) === 0xE0) { typ = (b << 3) & 0xE0; len = (((b & 3) << 8) | rom[y++]) + 1; }
      else { typ = b & 0xE0; len = (b & 0x1F) + 1; }
      if (typ === 0x00) { for (let i = 0; i < len; i++) out[n++] = rom[y++]; }
      else if (typ === 0x20) { const v = rom[y++]; for (let i = 0; i < len; i++) out[n++] = v; }
      else if (typ === 0x40) { const a = rom[y], c = rom[y + 1]; y += 2; for (let i = 0; i < len; i++) { out[n++] = a; out[n++] = c; } }
      else if (typ === 0x60) { const v = rom[y++]; for (let i = 0; i < len; i++) out[n++] = (v + i) & 0xFF; }
      else if (typ === 0x80 || typ === 0xA0 || typ === 0xC0) {
        const off = (rom[y] << 8) | rom[y + 1]; y += 2;
        if (typ === 0xC0) { for (let i = 0; i < len; i++) { if (off - i < 0 || off - i >= n) throw new Error('bad back reference'); out[n] = out[off - i]; n++; } }
        else for (let i = 0; i < len; i++) { if (off + i >= n) throw new Error('bad reference'); const v = out[off + i]; out[n++] = typ === 0xA0 ? rev(v) : v; }
      } else throw new Error('unsupported command type ' + typ.toString(16));
      if (n > limit) throw new Error('output too large');
    }
  }
  const api = { crc32, decompress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBC = api;
})(typeof self !== 'undefined' ? self : this);
