// ROM handling for Dragon Warrior III (GBC, USA): identification, MBC5 bank addressing, header and global
// checksums (port of tools/gbrom.py).
(function (root) {
  'use strict';
  const KNOWN_CRC = 0x0FD9C59C, ROM_SIZE = 0x400000, BANK = 0x4000;

  let crcTable = null;
  function crc32(buf) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  // bank:address (CPU view, bank 0 = $0000-$3FFF, bank N switched into $4000-$7FFF) -> file offset
  function off(bank, addr) {
    if (addr < 0x4000) return addr;
    if (addr >= 0x8000) throw new Error('not a ROM address: ' + addr.toString(16));
    return bank * BANK + (addr - 0x4000);
  }
  function cpu(o) { const b = Math.floor(o / BANK); return [b, (o & 0x3FFF) | (b ? 0x4000 : 0)]; }
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  function fmt(o) { const [b, a] = cpu(o); return hx(b, 2) + ':' + hx(a, 4); }
  // 'BB:AAAA' or '$offset' -> file offset (NaN when invalid)
  function parse(s) {
    s = String(s).trim().replace(/^\$/, '');
    const m = /^([0-9a-f]{1,2}):([0-9a-f]{1,4})$/i.exec(s);
    if (m) { try { return off(parseInt(m[1], 16), parseInt(m[2], 16)); } catch (e) { return NaN; } }
    return /^[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : NaN;
  }
  function headerChecksum(rom) { let c = 0; for (let i = 0x134; i < 0x14D; i++) c = (c - rom[i] - 1) & 0xFF; return c; }
  function globalChecksum(rom) { let s = 0; for (let i = 0; i < rom.length; i++) s += rom[i]; return (s - rom[0x14E] - rom[0x14F]) & 0xFFFF; }
  function fixChecksums(rom) {
    rom[0x14D] = headerChecksum(rom);
    const g = globalChecksum(rom);
    rom[0x14E] = g >> 8; rom[0x14F] = g & 0xFF;
    return g;
  }
  function checksumsOk(rom) {
    return rom[0x14D] === headerChecksum(rom) && ((rom[0x14E] << 8) | rom[0x14F]) === globalChecksum(rom);
  }
  // -> { rom, ok, known, crc, problems[], checksumOk, title, gameCode }
  function identify(rom) {
    const problems = [];
    if (rom.length !== ROM_SIZE) problems.push('size is ' + rom.length + ' bytes, expected ' + ROM_SIZE);
    const str = (a, b) => rom.length > b ? String.fromCharCode(...rom.slice(a, b)).replace(/\0+$/, '') : '';
    const title = str(0x134, 0x13F), gameCode = str(0x13F, 0x143);
    if (title !== 'DW 3') problems.push('header title is "' + title + '", expected "DW 3"');
    if (gameCode !== 'BD3E') problems.push('game code is "' + gameCode + '", expected "BD3E" (USA)');
    if (rom[0x147] !== 0x1B) problems.push('cartridge type $' + hx(rom[0x147] || 0, 2) + ', expected $1B (MBC5+RAM+battery)');
    const crc = crc32(rom);
    return { rom, ok: problems.length === 0, known: crc === KNOWN_CRC, crc, problems, checksumOk: rom.length > 0x150 && checksumsOk(rom), title, gameCode };
  }
  const api = { crc32, off, cpu, fmt, parse, hx, headerChecksum, globalChecksum, fixChecksums, checksumsOk, identify, KNOWN_CRC, ROM_SIZE, BANK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3R = api;
})(typeof self !== 'undefined' ? self : this);
