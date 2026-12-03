// ROM handling for Sylvan Tale (Game Gear, English v1.01 patch): identification, CRC32, SMS/GG header checksum.
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SYLC;
  const KNOWN_CRC = 0x016E83E0, ROM_SIZE = 0x80000, BANK = 0x4000;

  // Header checksum (verified against the unmodified cart): 16-bit sum of every byte except $7FF0-$7FFF,
  // stored little endian at $7FFA. (The console does not check it; tools and flash carts may.)
  function checksum(rom) {
    let s = 0;
    for (let i = 0; i < 0x7FF0; i++) s += rom[i];
    for (let i = 0x8000; i < rom.length; i++) s += rom[i];
    return s & 0xFFFF;
  }
  function fixChecksum(rom) { const s = checksum(rom); rom[0x7FFA] = s & 255; rom[0x7FFB] = s >> 8; return s; }

  // returns { ok, known, crc, problems[] }
  function identify(rom) {
    const problems = [];
    if (rom.length !== ROM_SIZE) problems.push('size is ' + rom.length + ' bytes, expected 524288');
    const sig = String.fromCharCode(...rom.slice(0x7FF0, 0x7FF8));
    if (sig !== 'TMR SEGA') problems.push('no "TMR SEGA" header at $7FF0');
    const crc = C.crc32(rom);
    return { ok: problems.length === 0, known: crc === KNOWN_CRC, crc, problems,
             checksumOk: checksum(rom) === (rom[0x7FFA] | (rom[0x7FFB] << 8)) };
  }

  // CPU address in the $8000-$BFFF window (bank in slot 2) or $4000-$7FFF (bank in slot 1) -> ROM offset
  function off(bank, addr) {
    if (addr >= 0x8000) return bank * BANK + (addr - 0x8000);
    if (addr >= 0x4000) return bank * BANK + (addr - 0x4000);
    return addr;
  }

  const api = { checksum, fixChecksum, identify, off, KNOWN_CRC, ROM_SIZE, BANK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLR = api;
})(typeof self !== 'undefined' ? self : this);
