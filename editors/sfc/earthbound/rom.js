// ROM handling for EarthBound (SNES, USA): identification, HiROM addressing, header checksum (port of tools/snesrom.py).
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.EBC;
  const KNOWN_CRC = 0xDC9BB451, ROM_SIZE = 0x300000, HEADER = 0xFFC0;

  // HiROM: banks $C0-$FF and $40-$7D map whole 64 KB banks, $00-$3F/$80-$BF only the upper halves.
  function hiromOff(a) {
    const bank = (a >> 16) & 0xFF, adr = a & 0xFFFF, b7 = bank & 0x7F;
    if (b7 >= 0x7E && bank < 0xC0) throw new Error('WRAM, not ROM: ' + a.toString(16));
    if (adr < 0x8000 && !(b7 >= 0x40 && b7 < 0x7E)) throw new Error('not a ROM address: ' + a.toString(16));
    return (((bank & 0x3F) << 16) | adr) % ROM_SIZE;
  }
  // 3 MB: the first 2 MB plus the last MB counted twice (it is mirrored to fill 4 MB).
  function checksum(rom) {
    let a = 0, b = 0;
    const n = Math.min(rom.length, 0x200000);
    for (let i = 0; i < n; i++) a += rom[i];
    for (let i = 0x200000; i < rom.length; i++) b += rom[i];
    return (rom.length === ROM_SIZE ? a + 2 * b : a + b) & 0xFFFF;
  }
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
    if (rom.length !== ROM_SIZE) problems.push('size is ' + rom.length + ' bytes, expected ' + ROM_SIZE);
    const title = rom.length > HEADER + 21 ? String.fromCharCode(...rom.slice(HEADER, HEADER + 21)).trim() : '';
    if (title !== 'EARTH BOUND') problems.push('header title is "' + title + '", expected "EARTH BOUND"');
    const region = rom[HEADER + 0x19];
    if (region !== 0x01) problems.push('region byte $' + (region || 0).toString(16) + ', expected $01 (USA)');
    const mapMode = rom[HEADER + 0x15];
    if (mapMode !== 0x31) problems.push('map mode $' + (mapMode || 0).toString(16) + ', expected $31 (HiROM, FastROM)');
    const crc = C.crc32(rom);
    return { rom, ok: problems.length === 0, known: crc === KNOWN_CRC, crc, problems, checksumOk: checksumOk(rom), title, region };
  }
  const api = { hiromOff, checksum, fixChecksum, checksumOk, identify, KNOWN_CRC, ROM_SIZE, HEADER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBR = api;
})(typeof self !== 'undefined' ? self : this);
