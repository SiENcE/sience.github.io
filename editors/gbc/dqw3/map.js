// Maps of Dragon Warrior III (GBC): map table, headers, layers, metatiles, tiles, palettes, tile map, rendering.
// Port of tools/dw3_map.py (node tools/test_map.js proves JS == Python). Format: docs/formats/MAP.md.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.DW3R;
  const LZ = typeof require !== 'undefined' ? require('./lz.js') : root.DW3LZ;
  const MAP_TABLE = R.off(0x03, 0x4B0E), MAP_COUNT = 128, WORLD = 0x7F, WORLD_SIZE = 256, WORLD_METATILES = 538;
  const WORLD_PALETTES = R.off(0x0C, 0x6D7C);
  const word = (rom, o) => rom[o] | (rom[o + 1] << 8);

  function mapLists(rom) {
    const ptrs = []; for (let m = 0; m < MAP_COUNT; m++) ptrs.push(word(rom, MAP_TABLE + 2 * m));
    const srt = [...new Set(ptrs)].sort((a, b) => a - b);
    return ptrs.map(a => { const nxt = srt.find(x => x > a); return [a, nxt !== undefined ? (nxt - a) / 3 | 0 : 2]; });
  }
  function headerLoc(rom, m, s) {
    const o = R.off(0x03, mapLists(rom)[m][0] + 3 * s);
    return [rom[o + 2], word(rom, o)];
  }
  function header(rom, m, s) {
    const [bank, addr] = headerLoc(rom, m, s), o = R.off(bank, addr), h = rom.slice(o, o + 28);
    const w = i => h[i] | (h[i + 1] << 8);
    return { map: m, sub: s, bank, addr, raw: h, w: h[0], h: h[1], pal: w(6), meta: w(8), layers: [w(10), w(12), w(14), w(16)], tbank: h[18], tiles0: w(19), tiles1: w(21) };
  }
  function worldCellOffset(sub, x, y) { return R.off((sub ? 0xC8 : 0xC0) + (y >> 5), 0x4000 + (y & 31) * 512 + x * 2); }
  function worldPalette(rom, time, alt) {
    const o = R.off(0x0C, word(rom, WORLD_PALETTES + 2 * (time * 2 + (alt || 0))));
    return rom.slice(o, o + 64);
  }
  function loadTiles(rom, H) {
    H.vram = new Uint8Array(0x4000);
    [[H.tiles0, 0x0800, 0], [H.tiles1, 0x2800, 1]].forEach(([a, at, k]) => {
      const r = LZ.decompress(rom, R.off(H.tbank, a), 0x8800, false);
      if (r.unwritten) H.problems.push('tiles ' + k + ' read VRAM bytes before they are written');
      H.vram.set(r.data.slice(0, 0x4000 - at), at);
    });
  }
  function load(rom, m, s) {
    const H = header(rom, m, s), b = H.bank;
    H.problems = []; H.layer = [];
    if (m === WORLD) {
      H.world = true; H.w = H.h = WORLD_SIZE / 16;
      H.cells = new Uint16Array(WORLD_SIZE * WORLD_SIZE);
      for (let y = 0; y < WORLD_SIZE; y++) for (let x = 0; x < WORLD_SIZE; x++) H.cells[y * WORLD_SIZE + x] = word(rom, worldCellOffset(s, x, y));
      const mo = R.off(b, H.meta);
      H.metatiles = []; for (let i = 0; i < WORLD_METATILES; i++) H.metatiles.push(rom.slice(mo + 8 * i, mo + 8 * i + 8));
      loadTiles(rom, H);
      H.bgpal = worldPalette(rom, 0);
      return H;
    }
    const n = H.w * 16 * H.h * 16;
    H.layers.forEach((a, k) => {
      let d = LZ.decompress(rom, R.off(b, a), 0xD000, true).data.slice(0, n);
      if (d.length < n) { H.problems.push('layer ' + (k + 1) + ' has ' + d.length + ' bytes, the map needs ' + n); const p = new Uint8Array(n); p.set(d); d = p; }
      H.layer.push(d);
    });
    const metaEnd = Math.min(...H.layers.filter(a => a > H.meta)), mo = R.off(b, H.meta);
    H.metatiles = []; for (let i = 0; i < ((metaEnd - H.meta) >> 3); i++) H.metatiles.push(rom.slice(mo + 8 * i, mo + 8 * i + 8));
    loadTiles(rom, H);
    const po = R.off(b, H.pal);
    H.bgpal = rom.slice(po, po + 64);
    return H;
  }
  function cells(H) { return H.w * 16; }
  function rows(H) { return H.h * 16; }
  function cell(H, x, y) {
    const i = y * H.w * 16 + x;
    return H.world ? H.cells[i] & 0x3FF : H.layer[1][i] | ((H.layer[0][i] & 1) << 8);
  }
  // per cell: the raw values of all layers (towns) or the 16-bit word (world)
  function cellInfo(H, x, y) {
    const i = y * H.w * 16 + x;
    if (H.world) return { id: H.cells[i] & 0x3FF, flags: H.cells[i] >> 10, word: H.cells[i] };
    return { id: cell(H, x, y), l1: H.layer[0][i], l2: H.layer[1][i], l3: H.layer[2][i], l4: H.layer[3][i] };
  }
  function tileOffset(t, attr) { return (attr & 8 ? 0x2000 : 0) + 0x1000 + (t < 128 ? t : t - 256) * 16; }
  function cgbColour(lo, hi) { const c = lo | (hi << 8); return [(c & 31) * 255 / 31 | 0, ((c >> 5) & 31) * 255 / 31 | 0, ((c >> 10) & 31) * 255 / 31 | 0]; }
  function palettes(pal) { const out = []; for (let p = 0; p < 8; p++) { const q = []; for (let c = 0; c < 4; c++) q.push(cgbColour(pal[p * 8 + c * 2], pal[p * 8 + c * 2 + 1])); out.push(q); } return out; }
  // RGBA pixels (16x16) of metatile id
  function metatilePixels(H, id, pals, vram) {
    pals = pals || palettes(H.bgpal); vram = vram || H.vram;
    const px = new Uint8ClampedArray(16 * 16 * 4), mt = H.metatiles[id] || new Uint8Array(8);
    for (let k = 0; k < 4; k++) {
      const t = mt[k], a = mt[4 + k], o = tileOffset(t, a), pal = pals[a & 7], ox = (k & 1) * 8, oy = (k >> 1) * 8;
      for (let y = 0; y < 8; y++) {
        const sy = a & 0x40 ? 7 - y : y, lo = vram[o + 2 * sy], hi = vram[o + 2 * sy + 1];
        for (let x = 0; x < 8; x++) {
          const sx = a & 0x20 ? 7 - x : x, v = ((lo >> (7 - sx)) & 1) | (((hi >> (7 - sx)) & 1) << 1), c = pal[v], p = ((oy + y) * 16 + ox + x) * 4;
          px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255;
        }
      }
    }
    return px;
  }
  // RGB bytes of the whole map (for tests; the editor draws through a metatile atlas)
  function renderRGB(H) {
    const W = cells(H) * 16, Hh = rows(H) * 16, out = new Uint8Array(W * Hh * 3), pals = palettes(H.bgpal), cache = new Map();
    for (let y = 0; y < rows(H); y++) for (let x = 0; x < cells(H); x++) {
      const id = cell(H, x, y);
      let px = cache.get(id);
      if (!px) { px = metatilePixels(H, id, pals); cache.set(id, px); }
      for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) {
        const s = (yy * 16 + xx) * 4, d = ((y * 16 + yy) * W + x * 16 + xx) * 3;
        out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2];
      }
    }
    return { w: W, h: Hh, data: out };
  }
  const api = { MAP_COUNT, WORLD, WORLD_SIZE, mapLists, header, headerLoc, load, cell, cellInfo, cells, rows, tileOffset, palettes, metatilePixels, renderRGB, worldPalette, worldCellOffset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3M = api;
})(typeof self !== 'undefined' ? self : this);
