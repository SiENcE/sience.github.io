// ROM handling for Shadowrun (SNES, Germany): identification, LoROM header, checksum.
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SRC;
  const KNOWN_CRC = 0xE420E96F, ROM_SIZE = 0x100000, HEADER = 0x7FC0;

  function checksum(rom) { let s = 0; for (let i = 0; i < rom.length; i++) s += rom[i]; return s & 0xFFFF; }
  // Header checksum/complement at $7FDC-$7FDF (LoROM). Computed with complement $FFFF + checksum $0000,
  // which sum to the same as any valid pair. Verified against tools/snesrom.py (node tools/test_codec.js).
  function fixChecksum(rom) {
    rom.set([0xFF, 0xFF, 0x00, 0x00], HEADER + 0x1C);
    const s = checksum(rom), k = s ^ 0xFFFF;
    rom.set([k & 0xFF, k >> 8, s & 0xFF, s >> 8], HEADER + 0x1C);
    return s;
  }
  function checksumOk(rom) {
    const c = rom[HEADER + 0x1E] | rom[HEADER + 0x1F] << 8, k = rom[HEADER + 0x1C] | rom[HEADER + 0x1D] << 8;
    return (c ^ k) === 0xFFFF && checksum(rom) === c;
  }

  // A copier header (512 bytes) is removed. Returns { rom, ok, known, crc, problems[], checksumOk, title, region }.
  function identify(input) {
    let rom = input;
    const problems = [];
    if ((rom.length & 0x3FF) === 0x200) rom = rom.slice(0x200);
    if (rom.length !== ROM_SIZE) problems.push('size is ' + rom.length + ' bytes, expected 1048576');
    const title = rom.length > HEADER + 21 ? String.fromCharCode(...rom.slice(HEADER, HEADER + 21)).trim() : '';
    if (title !== 'SHADOWRUN') problems.push('header title is "' + title + '", expected "SHADOWRUN"');
    const region = rom[HEADER + 0x19];
    if (region !== 0x09) problems.push('region byte $' + (region || 0).toString(16) + ', expected $09 (Germany)');
    const crc = C.crc32(rom);
    return { rom, ok: problems.length === 0, known: crc === KNOWN_CRC, crc, problems, checksumOk: checksumOk(rom),
             title, region };
  }

  const api = { checksum, fixChecksum, checksumOk, identify, KNOWN_CRC, ROM_SIZE, HEADER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRR = api;
})(typeof self !== 'undefined' ? self : this);
