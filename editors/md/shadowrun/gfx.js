// Drawing helpers: CRAM colours and raw 4bpp Genesis tiles from the user's ROM (Tiles tab).
(function (root) {
  'use strict';
  // CRAM word 0000BBB0GGG0RRR0 -> [r, g, b]
  function rgb(w) { const s = v => Math.round(v * 255 / 7); return [s((w >> 1) & 7), s((w >> 5) & 7), s((w >> 9) & 7)]; }
  const GREY = Array.from({ length: 16 }, (_, i) => { const v = Math.round(i * 255 / 15); return [v, v, v]; });
  function romPalette(rom, addr) { return Array.from({ length: 16 }, (_, i) => rgb(rom[addr + 2 * i] << 8 | rom[addr + 2 * i + 1])); }

  // Draw rows of tiles from `addr` (32 bytes each) onto the canvas. blockH > 1: tiles in column-major blocks of
  // blockW x blockH (the order of Genesis sprites). Colour 0 is transparent.
  function drawTiles(cvs, rom, addr, cols, rows, pal, blockW, blockH) {
    const W = cols * 8, H = rows * 8;
    cvs.width = W; cvs.height = H;
    const g = cvs.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    blockW = blockW || 1; blockH = blockH || 1;
    const perBlock = blockW * blockH, bcols = Math.max(1, Math.floor(cols / blockW));
    const n = bcols * blockW * rows;
    for (let t = 0; t < n; t++) {
      const b = Math.floor(t / perBlock), i = t % perBlock;
      const tx = (b % bcols) * blockW + Math.floor(i / blockH), ty = Math.floor(b / bcols) * blockH + i % blockH;
      if (ty >= rows) continue;
      const src = addr + 32 * t;
      if (src < 0 || src + 32 > rom.length) continue;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const v = rom[src + 4 * y + (x >> 1)], c = x & 1 ? v & 15 : v >> 4;
        if (!c) continue;
        const p = ((ty * 8 + y) * W + tx * 8 + x) * 4;
        d[p] = pal[c][0]; d[p + 1] = pal[c][1]; d[p + 2] = pal[c][2]; d[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  const api = { rgb, GREY, romPalette, drawTiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRG = api;
})(typeof self !== 'undefined' ? self : this);
