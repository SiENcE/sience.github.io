// EarthBound map NPCs: placements, NPC configuration, overworld sprite groups (port of tools/eb_npc.py, docs/formats/NPC.md).
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const H = R.hiromOff;
  const PLACE_TAB = 0xCF61E7, AREA_COLS = 32, AREA_ROWS = 40, NPC_CFG = 0xCF8985, CFG_SIZE = 17;
  const SPRITE_GROUPS = 0xEF133F, SPRITE_MAPS = 0xC42B0D, OBJ_PAL = 0xC30000;
  const TYPE_NAMES = { 1: 'person', 2: 'item box', 3: 'object' };
  const DIRS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

  function EbNpc(rom) { this.rom = rom; this.groups = {}; this.frames = new Map(); this._hdrs = null; }
  const P = EbNpc.prototype;
  P.word = function (o) { return this.rom[o] | this.rom[o + 1] << 8; };
  P.long = function (o) { return this.rom[o] | this.rom[o + 1] << 8 | this.rom[o + 2] << 16; };

  // Every placement: { ax, ay, i, npc, x, y, off } (off = file offset of the 4-byte entry: npc word, y, x).
  P.placements = function () {
    const out = [], tab = H(PLACE_TAB), r = this.rom;
    for (let ay = 0; ay < AREA_ROWS; ay++) for (let ax = 0; ax < AREA_COLS; ax++) {
      const p = this.word(tab + (ay * AREA_COLS + ax) * 2); if (!p) continue;
      const o = H(0xCF0000 | p), n = this.word(o);
      for (let i = 0; i < n; i++) { const e = o + 2 + 4 * i; out.push({ ax, ay, i, npc: this.word(e), x: ax * 256 + r[e + 3], y: ay * 256 + r[e + 2], off: e }); }
    }
    return out;
  };
  P.npcCount = function () { let m = 0; for (const p of this.placements()) m = Math.max(m, p.npc); return m + 1; };
  P.npcConfig = function (n) {
    const e = H(NPC_CFG) + CFG_SIZE * n, b = this.rom;
    return { id: n, type: b[e], sprite: b[e + 1] | b[e + 2] << 8, direction: b[e + 3], script: b[e + 4] | b[e + 5] << 8,
      flag: b[e + 6] | b[e + 7] << 8, show: b[e + 8], text: (b[e + 9] | b[e + 10] << 8 | b[e + 11] << 16 | b[e + 12] << 24) >>> 0,
      extra: (b[e + 13] | b[e + 14] << 8 | b[e + 15] << 16 | b[e + 16] << 24) >>> 0, off: e };
  };
  P.spriteGroupCount = function () { const t = H(SPRITE_GROUPS); let n = 0; while (this.rom[t + 4 * n + 2] === 0xEF && this.rom[t + 4 * n + 3] === 0) n++; return n; };
  P.headers = function () {
    if (!this._hdrs) { const t = H(SPRITE_GROUPS), n = this.spriteGroupCount(); this._hdrs = []; for (let i = 0; i < n; i++) this._hdrs.push(this.long(t + 4 * i)); }
    return this._hdrs;
  };
  P.spriteGroup = function (s) {
    if (this.groups[s]) return this.groups[s];
    const hdrs = this.headers(), h = hdrs[s];
    if (h === undefined) return null;
    let nxt = Infinity; for (const x of hdrs) if (x > h && x < nxt) nxt = x;
    if (nxt === Infinity) nxt = h + 9 + 32;
    const o = H(h), r = this.rom, nframes = Math.max(0, Math.min(16, Math.floor((nxt - h - 9) / 2))), frames = [];
    for (let i = 0; i < nframes; i++) { const w = this.word(o + 9 + 2 * i); frames.push({ addr: (r[o + 8] << 16) | (w & 0xFFF0), mirror: w & 1 }); }
    const size = r[o + 2], smp = H(this.long(H(SPRITE_MAPS) + 4 * size)), cnt = r[smp], sx = (v) => (v >= 128 ? v - 256 : v);
    let ox = Infinity, oy = Infinity;
    for (let k = 0; k < cnt; k++) { oy = Math.min(oy, sx(r[smp + 2 + 5 * k])); ox = Math.min(ox, sx(r[smp + 5 + 5 * k])); }
    return (this.groups[s] = { id: s, header: h, height: r[o], width: r[o + 1] >> 4, size, palette: (r[o + 3] >> 1) & 7, bank: r[o + 8], frames, ox, oy });
  };
  P.objPalette = function (p) {
    const o = H(OBJ_PAL) + p * 32, out = new Uint32Array(16);
    for (let i = 0; i < 16; i++) { const c = this.word(o + 2 * i), rr = c & 31, gg = (c >> 5) & 31, bb = (c >> 10) & 31; out[i] = (0xFF000000 | ((bb << 3 | bb >> 2) << 16) | ((gg << 3 | gg >> 2) << 8) | (rr << 3 | rr >> 2)) >>> 0; }
    return out;
  };
  P.frameIndex = function (g, dir) { const n = g.frames.length; if (n >= 16) return (dir & 7) * 2; return n >= 8 ? ((dir & 7) >> 1) * 2 : 0; };
  // { w, h, px: Uint32Array (0 = transparent) } of frame f of sprite group s, cached.
  P.renderFrame = function (s, f) {
    const key = s * 32 + f; let img = this.frames.get(key);
    if (img) return img;
    const g = this.spriteGroup(s), w = g.width * 8, h = g.height * 8, px = new Uint32Array(w * h);
    if (g.frames.length) {
      const fr = g.frames[f % g.frames.length], base = H(fr.addr), pal = this.objPalette(g.palette), r = this.rom;
      for (let ty = 0; ty < g.height; ty++) for (let tx = 0; tx < g.width; tx++) {
        const b = base + (ty * g.width + tx) * 32;
        for (let y = 0; y < 8; y++) {
          const p0 = r[b + 2 * y], p1 = r[b + 2 * y + 1], p2 = r[b + 16 + 2 * y], p3 = r[b + 17 + 2 * y];
          for (let x = 0; x < 8; x++) {
            const s2 = 7 - x, c = ((p0 >> s2) & 1) | ((p1 >> s2) & 1) << 1 | ((p2 >> s2) & 1) << 2 | ((p3 >> s2) & 1) << 3;
            if (!c) continue;
            let X = tx * 8 + x; if (fr.mirror) X = w - 1 - X;
            px[(ty * 8 + y) * w + X] = pal[c];
          }
        }
      }
    }
    img = { w, h, px }; this.frames.set(key, img); return img;
  };

  const api = { EbNpc, AREA_COLS, AREA_ROWS, CFG_SIZE, TYPE_NAMES, DIRS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBN = api;
})(typeof self !== 'undefined' ? self : this);
