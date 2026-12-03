// EarthBound world map: metatile grid, sectors, tilesets, palettes, collision (port of tools/eb_map.py, docs/formats/MAP.md).
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.EBC;
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  // Layers of the game: BG1 holds every tile; BG2 (foreground, priority set) a copy of the tiles below $180 ($C0:0ED3).
  const FG_TILES = 0x180, BACKDROP = 0xFF362D2A, LAYER_ALL = 0, LAYER_FG = 1, LAYER_BG = 2;
  const MAP_W = 256, MAP_H = 320, SEC_W = 8, SEC_H = 4, SEC_COLS = 32, SEC_ROWS = 80;

  function EbMap(rom) {
    this.rom = rom;
    const o = R.hiromOff, t = o(0xC42F64);
    this.strips = []; for (let i = 0; i < 8; i++) this.strips.push(this.ptr(t + 4 * i));
    this.packed = [o(0xD75000), o(0xD78000)];
    this.sectorTab = o(0xD7A800);
    this.ts = {}; this.pal = {}; this.mtc = new Map(); this.col = {};
  }
  const P = EbMap.prototype;
  P.ptr = function (off) { const r = this.rom; return R.hiromOff(r[off] | r[off + 1] << 8 | r[off + 2] << 16); };

  // --- tables
  P.sectorAttr = function (sx, sy) { return this.rom[this.sectorTab + sy * SEC_COLS + sx]; };
  P.tilesetOfGroup = function (g) { const o = R.hiromOff(0xEF101B) + 2 * g; return this.rom[o] | this.rom[o + 1] << 8; };
  // { tiles: Uint8Array(n*64) palette indices, mts: Uint16Array(count*16), nTiles, nMts } for tileset index Y (0 = none).
  P.tileset = function (y) {
    if (this.ts[y]) return this.ts[y];
    const o = R.hiromOff, r = this.rom, g = o(0xEF105B) + 4 * y;
    if (!(r[g] | r[g + 1] | r[g + 2])) return (this.ts[y] = { tiles: new Uint8Array(0), mts: new Uint16Array(0), nTiles: 0, nMts: 0 });
    const gfx = C.decompress(r, this.ptr(g)).data, arr = C.decompress(r, this.ptr(o(0xEF10AB) + 4 * y)).data;
    const nTiles = gfx.length >> 5, tiles = new Uint8Array(nTiles * 64);
    for (let t = 0; t < nTiles; t++) {
      const b = t * 32;
      for (let yy = 0; yy < 8; yy++) {
        const p0 = gfx[b + 2 * yy], p1 = gfx[b + 2 * yy + 1], p2 = gfx[b + 16 + 2 * yy], p3 = gfx[b + 17 + 2 * yy];
        for (let xx = 0; xx < 8; xx++) { const s = 7 - xx; tiles[t * 64 + yy * 8 + xx] = ((p0 >> s) & 1) | ((p1 >> s) & 1) << 1 | ((p2 >> s) & 1) << 2 | ((p3 >> s) & 1) << 3; }
      }
    }
    const nMts = arr.length >> 5, mts = new Uint16Array(nMts * 16);
    for (let i = 0; i < nMts * 16; i++) mts[i] = arr[2 * i] | arr[2 * i + 1] << 8;
    return (this.ts[y] = { tiles, mts, nTiles, nMts });
  };
  // 96 colors (palette ids 2..7) as 0xAABBGGRR.
  P.palette = function (g, v) {
    const k = g * 8 + v;
    if (!this.pal[k]) {
      const base = this.ptr(R.hiromOff(0xEF10FB) + 4 * g) + v * 0xC0, out = new Uint32Array(96), r = this.rom;
      for (let i = 0; i < 96; i++) {
        const c = r[base + 2 * i] | r[base + 2 * i + 1] << 8, rr = c & 31, gg = (c >> 5) & 31, bb = (c >> 10) & 31;
        out[i] = (0xFF000000 | ((bb << 3 | bb >> 2) << 16) | ((gg << 3 | gg >> 2) << 8) | (rr << 3 | rr >> 2)) >>> 0;
      }
      this.pal[k] = out;
    }
    return this.pal[k];
  };

  // --- map cells (game routine $C0:A156)
  P.metatile = function (x, y) {
    const idx = (y >> 3) * 256 + x, r = this.rom;
    return ((r[this.packed[y & 4 ? 1 : 0] + idx] >> ((y & 3) * 2)) & 3) << 8 | r[this.strips[y & 7] + idx];
  };
  P.setMetatile = function (x, y, id) {
    const idx = (y >> 3) * 256 + x, r = this.rom, sh = (y & 3) * 2, pk = this.packed[y & 4 ? 1 : 0] + idx;
    r[this.strips[y & 7] + idx] = id & 0xFF;
    r[pk] = (r[pk] & ~(3 << sh)) | (((id >> 8) & 3) << sh);
  };
  P.setSectorAttr = function (sx, sy, b) { this.rom[this.sectorTab + sy * SEC_COLS + sx] = b & 0xFF; };
  P.cellInfo = function (x, y) {
    const a = this.sectorAttr(x >> 3, y >> 2), g = a >> 3, v = a & 7, Y = this.tilesetOfGroup(g);
    return { attr: a, g, v, Y, mt: this.metatile(x, y) };
  };

  // --- collision: 16 bytes (4x4 cells of 8 px) per metatile, offsets from the 960-word table $EF:117B + 4Y into bank $D8
  P.collisionBlock = function (y, m) {
    let tab = this.col[y];
    if (!tab) {
      const p = this.ptr(R.hiromOff(0xEF117B) + 4 * y), r = this.rom; tab = new Uint16Array(960);
      for (let i = 0; i < 960; i++) tab[i] = r[p + 2 * i] | r[p + 2 * i + 1] << 8;
      this.col[y] = tab;
    }
    if (m >= 960) return new Uint8Array(16).fill(0x80);
    const off = R.hiromOff(0xD80000) + tab[m];
    return this.rom.subarray(off, off + 16);
  };

  // --- rendering (BG1 arrangement only, like tools/eb_map.py): 32x32 pixels as Uint32Array(1024), cached.
  // layer: 0 = as the game shows it (black where transparent), 1 = only the foreground (BG2) tiles, 2 = only the BG1-only tiles;
  // the other pixels of layers 1 / 2 are BACKDROP (same as tools/eb_map.py).
  P.metatileImage = function (g, v, m, layer) {
    layer = layer || 0;
    const key = (layer << 18) | (g << 13) | (v << 10) | m, clear = layer ? BACKDROP : 0xFF000000;
    let img = this.mtc.get(key);
    if (img) return img;
    img = new Uint32Array(1024).fill(clear);
    const ts = this.tileset(this.tilesetOfGroup(g)), pal = this.palette(g, v);
    if (m < ts.nMts) {
      for (let k = 0; k < 16; k++) {
        const wd = ts.mts[m * 16 + k], t = wd & 0x3FF;
        if (t >= ts.nTiles || (layer === 1 && t >= FG_TILES) || (layer === 2 && t < FG_TILES)) continue;
        const pid = (wd >> 10) & 7, hf = wd & 0x4000, vf = wd & 0x8000, bx = (k & 3) * 8, by = (k >> 2) * 8;
        for (let yy = 0; yy < 8; yy++) {
          const sy = vf ? 7 - yy : yy;
          for (let xx = 0; xx < 8; xx++) {
            const c = ts.tiles[t * 64 + sy * 8 + (hf ? 7 - xx : xx)];
            if (!c) continue;
            img[(by + yy) * 32 + bx + xx] = pid >= 2 && pid <= 7 ? pal[(pid - 2) * 16 + c] : (0xFF000000 | (c * 17) << 16 | (c * 17) << 8 | (c * 17)) >>> 0;
          }
        }
      }
    }
    this.mtc.set(key, img);
    return img;
  };
  // Metatile rectangle (x0,y0,w,h) into out (Uint32Array of w*32 * h*32); cells outside the map stay black.
  P.renderRegion = function (x0, y0, w, h, out, layer) {
    const W = w * 32; out.fill(0xFF000000);
    for (let my = 0; my < h; my++) for (let mx = 0; mx < w; mx++) {
      const x = x0 + mx, y = y0 + my;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
      const a = this.sectorAttr(x >> 3, y >> 2), img = this.metatileImage(a >> 3, a & 7, this.metatile(x, y), layer);
      for (let r = 0; r < 32; r++) out.set(img.subarray(r * 32, r * 32 + 32), (my * 32 + r) * W + mx * 32);
    }
    return out;
  };

  const api = { EbMap, FG_TILES, LAYER_ALL, LAYER_FG, LAYER_BG, MAP_W, MAP_H, SEC_W, SEC_H, SEC_COLS, SEC_ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBM = api;
})(typeof self !== 'undefined' ? self : this);
