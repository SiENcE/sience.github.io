// EarthBound doors and other map hotspots (port of tools/eb_door.py, docs/formats/DOORS.md).
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const H = R.hiromOff;
  const DOOR_TAB = 0xD00000, AREA_COLS = 32, AREA_ROWS = 40;
  const TYPE_NAMES = { 0: 'switch', 1: 'rope/ladder', 2: 'door', 3: 'escalator', 4: 'stairway', 5: 'object', 6: 'person' };
  const DIR4 = ['up', 'right', 'down', 'left'];

  function EbDoors(rom) { this.rom = rom; }
  const P = EbDoors.prototype;
  // Every entry: { ax, ay, i, cx, cy (8 px cells in the world), type, arg, off (file offset of the 5-byte entry) }
  P.entries = function () {
    const r = this.rom, out = [];
    for (let ay = 0; ay < AREA_ROWS; ay++) for (let ax = 0; ax < AREA_COLS; ax++) {
      const o = H(DOOR_TAB) + (ay * AREA_COLS + ax) * 4, q = H(r[o] | r[o + 1] << 8 | r[o + 2] << 16), n = r[q] | r[q + 1] << 8;
      for (let i = 0; i < n; i++) {
        const e = q + 2 + 5 * i;
        out.push({ ax, ay, i, cx: ax * 32 + r[e + 1], cy: ay * 32 + r[e], type: r[e + 2], arg: r[e + 3] | r[e + 4] << 8, off: e });
      }
    }
    return out;
  };
  // 11-byte destination record of a door (type 2) at $CF:arg.
  P.destination = function (arg) {
    const r = this.rom, d = H(0xCF0000 | arg), yw = r[d + 6] | r[d + 7] << 8;
    return { off: d, text: (r[d] | r[d + 1] << 8 | r[d + 2] << 16 | r[d + 3] << 24) >>> 0, flag: r[d + 4] | r[d + 5] << 8,
      cy: yw & 0x3FFF, dir: yw >> 14, cx: r[d + 8] | r[d + 9] << 8, style: r[d + 10] };
  };
  const api = { EbDoors, TYPE_NAMES, DIR4, AREA_COLS, AREA_ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBD = api;
})(typeof self !== 'undefined' ? self : this);
