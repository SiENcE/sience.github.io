// Sprite rendering for Sylvan Tale objects. Port of tools/sprites.py (the game's own renderer is the fixed-bank routine at $0F6A).
// A metasprite is [n] then n x ([dy][dx][tile]); the VDP tile number is (tile + slot tileBase) & $FF, sprite tiles live at VRAM $0000-$1FFF
// (VDP register 6 = $FB), colours from the sprite palette (16..31). Pure functions, no DOM.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.SYLR;

  // bank mapped at $8000-$BFFF, pointer $8000-$BFFF -> [{dy, dx, t}] with signed dy/dx
  function parseMeta(rom, bank, ptr) {
    if (!ptr) return [];
    const o = R.off(bank, ptr), n = rom[o], out = [];
    for (let i = 0; i < n; i++) {
      const dy = rom[o + 1 + i * 3], dx = rom[o + 2 + i * 3];
      out.push({ dy: dy > 127 ? dy - 256 : dy, dx: dx > 127 ? dx - 256 : dx, t: rom[o + 3 + i * 3] });
    }
    return out;
  }

  function bounds(frame) {
    if (!frame.length) return null;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of frame) { x0 = Math.min(x0, s.dx); y0 = Math.min(y0, s.dy); x1 = Math.max(x1, s.dx + 8); y1 = Math.max(y1, s.dy + 8); }
    return { x0, y0, w: x1 - x0, h: y1 - y0 };
  }

  // vram: Uint8Array(0x4000); pal: 32 x [r,g,b] (0-255); returns { w, h, ox, oy, rgba } (ox/oy = object origin inside the image) or null
  function render(frame, vram, pal, tileBase) {
    const b = bounds(frame);
    if (!b) return null;
    const rgba = new Uint8ClampedArray(b.w * b.h * 4);
    for (let i = frame.length - 1; i >= 0; i--) {      // lower sprite numbers are drawn on top
      const s = frame[i], o = (((s.t + (tileBase || 0)) & 0xFF) * 32) & 0x3FFF;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const k = 7 - x, c = ((vram[o + y * 4] >> k) & 1) | (((vram[o + y * 4 + 1] >> k) & 1) << 1) | (((vram[o + y * 4 + 2] >> k) & 1) << 2) | (((vram[o + y * 4 + 3] >> k) & 1) << 3);
        if (!c) continue;
        const p = ((s.dy - b.y0 + y) * b.w + (s.dx - b.x0 + x)) * 4, col = pal[16 + c];
        rgba[p] = col[0]; rgba[p + 1] = col[1]; rgba[p + 2] = col[2]; rgba[p + 3] = 255;
      }
    }
    return { w: b.w, h: b.h, ox: -b.x0, oy: -b.y0, rgba };
  }

  const api = { parseMeta, bounds, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLS = api;
})(typeof self !== 'undefined' ? self : this);
