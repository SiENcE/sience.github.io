// Isometric area view: port of tools/iso_render.py (pixel-exact against the game's planes A/B in every settled
// emulator state, analysis/iso/verify.py). Draw routine $CFEA (plane A walls $D156, plane B floor $D252), corner
// tiles $15268, camera $8694. node tools/test_iso.js: JS == Python.
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.BRD;

  const T_HORIZ = 0xF170E, T_DIAG = 0xF1736, T_FLOOR = 0xF175E, T_PAL = 0xF16AA, T_PARTY = 0xBF6A;
  const SYSPAL = 0x9710, TPL_WALL = 0xD2A2, TPL_FLOOR = 0xD3E6, CORNER_DIAG = 0x15342, CORNER_HORZ = 0x1533B;
  const CELL_W = 9, CELL_H = 6, SHEAR = 6, WORLD_W = 0x7B0, WORLD_H = 0x330, VIEW_W = 0xB0, VIEW_H = 0xA8;
  const s16 = (d, a) => { const v = D.u16(d, a); return v & 0x8000 ? v - 0x10000 : v; };

  // NEWREGION script values (bwall, n, x1, y1, x2, y2 ...) -> rectangles as the game stores them ($3FB4).
  function regionsFromArgs(rects) { return rects.map(([x1, y1, x2, y2]) => [x1 - 1, y1 - 1, x2 + 1, y2 + 1]); }

  // $57DA run twice: walls / events outside the rectangles removed, border walls bwall, door plane computed.
  function regionClip(m0, door, regions, bwall) {
    const m = m0.slice();
    const dc = t => { const v = (door[t] + 1) & 0xFF; return v === 2 ? 1 : v; };
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 15; y >= 0; y--) for (let x = 15; x >= 0; x--) {
        const c = y * 16 + x;
        let keep = 0xFF, edge = 0;
        if (regions.length) {
          keep = 0;
          for (const [x1, y1, x2, y2] of regions) {
            if (x < x1 || (x === x1 && !(y1 < y && y < y2))) continue;
            if (x === x1) { edge |= 8; keep |= 2; continue; }
            if (y < y1) continue;
            if (y === y1) { if (x1 < x && x < x2) keep |= 4; continue; }
            if (x > x2) continue;
            if (x === x2) { if (y1 < y && y < y2) keep |= 8; continue; }
            if (y > y2) continue;
            if (y === y2) { if (x1 < x && x < x2) { keep |= 1; edge |= 4; } continue; }
            keep = 0xFF; edge |= 3;
          }
        }
        if (bwall) {
          const e = edge & (((edge << 2) & 0xFF) ^ 0xC);
          if (e & 8) { m[c] = (m[c] & 0xF0) | bwall; if (c + 0x101 < 1024) m[c + 0x101] = (m[c + 0x101] & 0xF0) | bwall; }
          if (e & 4) { const b = (bwall << 4) & 0xFF; m[c] = (m[c] & 0x0F) | b; m[c + 0xF0] = (m[c + 0xF0] & 0x0F) | b; }
        }
        if (!(keep & 1)) m[c] = !(keep & 2) ? 0 : m[c] & 0x0F;
        else if (!(keep & 2)) m[c] &= 0xF0;
        if (!(keep & 4)) m[c + 256] = !(keep & 8) ? 0 : m[c + 256] & 0x0F;
        else if (!(keep & 8)) m[c + 256] &= 0xF0;
        if (!(keep & 0x10)) m[c + 512] = 0;
        const p0 = m[c], p1 = m[c + 256];
        m[c + 768] = (dc(p0 >> 4) | dc(p0 & 15) << 2 | dc(p1 >> 4) << 4 | dc(p1 & 15) << 6) & 0xFF;
      }
    }
    return m;
  }

  // 64 CRAM indices (palette*16 + colour, 0 = transparent) of tilemap word w
  function tile(p, w, flips) {
    const t = w & 0x7FF, out = new Uint8Array(64);
    if (t >= p.tiles) return out;
    const pal = ((w >> 13) & 3) * 16, o = t * 32, hf = flips && (w & 0x800), vf = flips && (w & 0x1000);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const v = p.tiledata[o + y * 4 + (x >> 1)], c = x & 1 ? v & 15 : v >> 4;
      const X = hf ? 7 - x : x, Y = vf ? 7 - y : y;
      out[Y * 8 + X] = c ? pal + c : 0;
    }
    return out;
  }

  const artCache = new WeakMap();
  // The art of one wall-set group (LOADPIECES n / 3), as $15268 prepares it.
  function art(rom, group) {
    let byRom = artCache.get(rom);
    if (!byRom) { byRom = {}; artCache.set(rom, byRom); }
    if (byRom[group]) return byRom[group];
    const P = t => D.readPiece(rom, D.u32(rom, t + 4 * group));
    const pf = P(T_FLOOR), ph = P(T_HORIZ), pd = P(T_DIAG);
    const A = { floor: pf.map.map(w => tile(pf, w, true)), horiz: ph.map.map(w => tile(ph, w, true)), diag: pd.map.map(w => tile(pd, w, true)), corner: [] };
    const dofs = [], hofs = [];
    for (let k = 0; k < 7; k++) { dofs.push(rom[CORNER_DIAG + k]); const b = rom[CORNER_HORZ + k]; hofs.push(b > 127 ? b - 256 : b); }
    for (let wg = 0; wg < 8; wg++) for (let ng = 0; ng < 8; ng++) for (let k = 0; k < 7; k++) {
      const d = tile(pd, pd.map[(wg * 0x3A + dofs[k]) >> 1], false), h = tile(ph, ph.map[(ng * 0x42 + Math.abs(hofs[k])) >> 1], false);
      const [front, back] = hofs[k] < 0 ? [h, d] : [d, h];
      const t = new Uint8Array(64);
      for (let i = 0; i < 64; i++) t[i] = front[i] & 15 ? 0x20 | (front[i] & 15) : back[i] & 15 ? 0x20 | (back[i] & 15) : 0;
      A.corner.push(t);
    }
    return (byRom[group] = A);
  }

  // map: 1024 bytes (planes 0-2 used); wallset: LOADPIECES value; rects: [[x1,y1,x2,y2]] script values; bwall: boundary wall
  function create(rom, map, wallset, rects, bwall) {
    const group = Math.floor(wallset / 3);
    const rec = 0x51836 + D.u16(rom, 0x51836 + 2 * group);
    const gfx = Array.from(rom.subarray(rec, rec + 16)), door = Array.from(rom.subarray(rec + 16, rec + 32));
    const m = regionClip(map, door, regionsFromArgs(rects || []), bwall || 0);
    const A = art(rom, group);
    const twall = [], tfloor = [];
    for (let i = 0; i < 54; i++) {
      twall.push([s16(rom, TPL_WALL + 6 * i), s16(rom, TPL_WALL + 6 * i + 2), D.u16(rom, TPL_WALL + 6 * i + 4)]);
      tfloor.push([D.u16(rom, TPL_FLOOR + 6 * i), D.u16(rom, TPL_FLOOR + 6 * i + 2), D.u16(rom, TPL_FLOOR + 6 * i + 4)]);
    }
    const cells = new Map();
    const flag = (x, y) => (x >= 0 && x < 16 && y >= 0 && y < 16 && (m[512 + y * 16 + x] & 0x80)) ? 0x12 : 0;
    const art_ = t => (gfx[t] < 0x80 ? gfx[t] : null);
    function walls(x, y) {
      let W = null, E = null, N = null;
      if (y >= 0 && y < 16 && x >= 0 && x <= 16) W = art_(x === 16 ? m[y * 16 + 15] & 15 : m[256 + y * 16 + x] & 15);
      if (y - 1 >= 0 && y - 1 < 16 && x >= -1 && x < 16) E = art_(x === -1 ? m[256 + (y - 1) * 16] & 15 : m[(y - 1) * 16 + x] & 15);
      if (x >= 0 && x < 16 && y >= 0 && y <= 16) N = art_(y === 16 ? m[256 + 0xF0 + x] >> 4 : m[y * 16 + x] >> 4);
      return [W, E, N];
    }
    function cellTiles(cx, cy) {
      const key = cx * 1000 + cy;
      let r = cells.get(key);
      if (r) return r;
      const [W, E, N] = walls(cx, cy);
      const fl = { 0: flag(cx, cy), 2: flag(cx - 1, cy), 4: flag(cx + 1, cy - 1), 6: flag(cx, cy - 1) };
      const pa = [], pb = [];
      for (let i = 0; i < 54; i++) {
        const [d0, d1, f] = twall[i], side = f & 8 ? E : W;
        let t = null;
        if (f & 0x100) { if (N !== null) t = A.horiz[(d0 + N * 0x42) >> 1]; else if (d1 >= 0 && side !== null) t = A.diag[(d1 + side * 0x3A) >> 1]; }
        else if (f & 0x200) { if (side !== null) t = A.diag[(d1 + side * 0x3A) >> 1]; else if (d0 >= 0 && N !== null) t = A.horiz[(d0 + N * 0x42) >> 1]; }
        else if (f & 0x400) {
          if (N !== null) t = side !== null ? A.corner[side * 56 + N * 7 + ((f >> 4) & 7)] : A.horiz[(d0 + N * 0x42) >> 1];
          else if (side !== null) t = A.diag[(d1 + side * 0x3A) >> 1];
        }
        pa.push(t || null);
        const [off, , ff] = tfloor[i];
        pb.push(A.floor[(off + fl[ff & 6]) >> 1] || null);
      }
      r = [pa, pb]; cells.set(key, r);
      return r;
    }
    // CRAM-index canvas of playfield pixels [x0, x0+w) x [y0, y0+h): plane A over plane B
    function renderIndex(x0, y0, w, h) {
      const out = new Uint8Array(w * h);
      for (let ty = Math.floor(y0 / 8); ty <= Math.floor((y0 + h - 1) / 8); ty++) {
        const cy = Math.floor(ty / CELL_H), ry = ty - cy * CELL_H;
        for (let tx = Math.floor(x0 / 8); tx <= Math.floor((x0 + w - 1) / 8); tx++) {
          const u = tx - SHEAR * cy, cx = Math.floor(u / CELL_W), rx = u - cx * CELL_W;
          const [pa, pb] = cellTiles(cx, cy), a = pa[ry * CELL_W + rx], b = pb[ry * CELL_W + rx];
          if (!a && !b) continue;
          for (let yy = 0; yy < 8; yy++) {
            const Y = ty * 8 + yy - y0; if (Y < 0 || Y >= h) continue;
            for (let xx = 0; xx < 8; xx++) {
              const X = tx * 8 + xx - x0; if (X < 0 || X >= w) continue;
              let c = a ? a[yy * 8 + xx] : 0;
              if (!c && b) c = b[yy * 8 + xx];
              out[Y * w + X] = c;
            }
          }
        }
      }
      return out;
    }
    return { map: m, group, gfx, door, renderIndex, cellTiles };
  }

  // 64 CRAM words of the exploration screen: system colours + palette piece (line 2, colours 3..15).
  function cram(rom, palette) {
    const c = [];
    for (let i = 0; i < 32; i++) c.push(D.u16(rom, SYSPAL + 2 * i));
    for (let i = 0; i < 3; i++) c.push(D.u16(rom, SYSPAL + 64 + 2 * i)); for (let i = 0; i < 13; i++) c.push(0);
    for (let i = 0; i < 3; i++) c.push(D.u16(rom, SYSPAL + 70 + 2 * i)); for (let i = 0; i < 13; i++) c.push(0);
    const p = D.readPiece(rom, D.u32(rom, T_PAL + 4 * palette)).pals[2];
    if (p) for (let i = 3; i < 16; i++) c[32 + i] = p[i];
    return c;
  }
  const rgb = w => [((w >> 1) & 7) * 255 / 7 | 0, ((w >> 5) & 7) * 255 / 7 | 0, ((w >> 9) & 7) * 255 / 7 | 0];

  // Playfield pixel of a cell's centre (the party anchor of $C77E/$8694) and the game's camera for it.
  function cellPixel(x, y) { return [0x48 * x + 0x30 * y + 0x30 + 12, 0x30 * y + 0x18 + 12]; }
  function camera(x, y) {
    const [px, py] = cellPixel(x, y);
    return [Math.min(Math.max(px - VIEW_W / 2, 0), WORLD_W - VIEW_W), Math.min(Math.max(py - VIEW_H / 2, 0), WORLD_H - VIEW_H)];
  }
  // Which cell's floor is under playfield pixel (X, Y)? Inverse of cellPixel on the floor plane (for clicks).
  function pixelCell(X, Y) {
    const y = Math.floor((Y - 0x18 + 0x18) / 0x30), x = Math.floor((X - 0x30 * y - 0x30 + 0x24) / 0x48);
    return [x, y];
  }

  // ---------------------------------------------------------------------------------------------- sprites
  // A tile mirrored in a sprite tilemap goes through $B6EE, whose loop shifts once too often: the row moves one pixel
  // left and the last pixel becomes 0 (party figure and scripted figures alike; verified pixel for pixel).
  function spriteTile(p, w) {
    const t = tile(p, w & ~0x1800, false);
    if (!(w & 0x1800)) return t;
    const o = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sy = w & 0x1000 ? 7 - y : y;
      o[y * 8 + x] = w & 0x800 ? (x < 7 ? t[sy * 8 + 6 - x] : 0) : t[sy * 8 + x];
    }
    return o;
  }
  // The party figure ($BF6A: pieces facing N, E, S; W = E mirrored), 32 x 32 colour indices (palette line 0).
  function partySprite(rom, facing, frame) {
    const p = D.readPiece(rom, D.u32(rom, T_PARTY + 4 * (facing === 3 ? 1 : facing))), f = frame || 0;
    const spr = new Uint8Array(32 * 32);
    p.map.slice(f * 16, f * 16 + 16).forEach((w, k) => {
      const t = spriteTile(p, w), tx = k % 4, ty = k >> 2;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) spr[(ty * 8 + y) * 32 + tx * 8 + x] = t[y * 8 + x] & 15;
    });
    if (facing === 3) for (let y = 0; y < 32; y++) spr.subarray(y * 32, y * 32 + 32).reverse();
    return spr;
  }
  // Scripted figures (ADDFIGURE / ADDCORPSE -> $C1DE, ADDFIGURE2 / ADDCORPSE2 -> $C20E; drawn by $C3F8).
  const T_FIG_PARTY = 0x998C, T_FIG = 0x9A14, STEP = 0x146E0;
  // $C7CE (mode 8) + ($30, $18): playfield pixel of a figure placed on cell (x, y)
  function cellPos(x, y) { return [0x48 * x + 0x30 * y + 0x30, 0x30 * y + 0x18]; }
  // top-left playfield pixel of the figure: op $53/$54 (dir a, dist b, relative to the party cell) or $55/$56 (cell a, b)
  function figurePos(rom, op, a, b, party) {
    if (op === 0x55 || op === 0x56) return cellPos(a, b);
    const sb = v => (v > 127 ? v - 256 : v), sx = sb(rom[STEP + 2 * a]), sy = sb(rom[STEP + 11 + 2 * a]), n = b + 1, [px, py] = cellPos(party[0], party[1]);
    return [px + 0x18 * (sx + sy) * n, py + 0x18 * sy * n];
  }
  // [piece address, width, height (tiles), dy] of figure id fig, or null
  function figureSheet(rom, fig) {
    if (fig & 0x80) return [D.u32(rom, T_FIG_PARTY + 4 * (fig & 0x7F)), 3, 3, 0];
    let a = T_FIG;
    while (rom[a + 4] < 0x80 && rom[a + 4] !== fig) a += 8;
    if (rom[a + 4] !== fig) return null;
    if (rom[a + 5] / 2 === 9) return [D.u32(rom, a), 3, 3, 0];
    return rom[a + 7] >> 4 === 3 ? [D.u32(rom, a), 6, 3, 0] : [D.u32(rom, a), 3, 6, -24];
  }
  const figCache = new Map();
  // { w, h, dy, px: colour indices (line 0) } of frame & $3F of figure fig, or null; bit 7 (flip) is applied when drawing
  function figureSprite(rom, fig, frame) {
    const key = fig + ':' + (frame & 0x3F);
    if (figCache.has(key) && figCache.get(key).rom === rom) return figCache.get(key).s;
    let s = null;
    const sh = figureSheet(rom, fig);
    if (sh) {
      const [addr, w, h, dy] = sh, p = D.readPiece(rom, addr), per = w * h, f = frame & 0x3F, words = p.map.slice(f * per, (f + 1) * per);
      if (words.length === per) {
        const px = new Uint8Array(w * 8 * h * 8);
        words.forEach((wd, k) => {
          const t = spriteTile(p, wd), tx = k % w, ty = Math.floor(k / w);
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[(ty * 8 + y) * w * 8 + tx * 8 + x] = t[y * 8 + x] & 15;
        });
        s = { w: w * 8, h: h * 8, dy, px };
      }
    }
    figCache.set(key, { rom, s });
    return s;
  }
  // draw into an index canvas (origin x0, y0 in playfield pixels): the figure whose object is at (px, py)
  function drawFigure(can, cw, ch, x0, y0, rom, fig, frame, px, py) {
    const s = figureSprite(rom, fig, frame); if (!s) return false;
    const flip = frame & 0x80;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const c = s.px[y * s.w + (flip ? s.w - 1 - x : x)], X = px - x0 + x, Y = py + s.dy - y0 + y;
      if (c && X >= 0 && X < cw && Y >= 0 && Y < ch) can[Y * cw + X] = c;
    }
    return true;
  }
  // the party sprite at cell (x, y): anchor - (16, 20)
  function drawParty(can, cw, ch, x0, y0, rom, x, y, facing) {
    const [ax, ay] = cellPixel(x, y), spr = partySprite(rom, facing);
    for (let yy = 0; yy < 32; yy++) for (let xx = 0; xx < 32; xx++) {
      const c = spr[yy * 32 + xx], X = ax - 16 - x0 + xx, Y = ay - 20 - y0 + yy;
      if (c && X >= 0 && X < cw && Y >= 0 && Y < ch) can[Y * cw + X] = c;
    }
  }

  const api = { create, cram, rgb, cellPixel, pixelCell, camera, regionClip, regionsFromArgs, WORLD_W, WORLD_H, VIEW_W, VIEW_H, SHOW_H: 160,
    partySprite, cellPos, figurePos, figureSheet, figureSprite, drawFigure, drawParty };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRV = api;
})(typeof self !== 'undefined' ? self : this);
