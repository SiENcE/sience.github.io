// Battlefields: the 21 x 21 combat map, its frame lists and terrain flags. Port of tools/battlefield.py
// (node tools/test_battle.js: JS == Python). The painter $FEF8 draws cell v as frame (v & $7F) of one frame list:
// 0-1 piece $6B888 (clouds), then Venus $ECFCE / Mars $9B47A (overland fights, combat screen modes 4 / 5) or the
// floor / battlefield art of the wall-set group built by $15436 (indoor fights, mode 6).
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.BRD;
  const SIZE = 21, CLOUDS = 0x6B888, OVERLAND_ART = { 4: 0xECFCE, 5: 0x9B47A };
  const TERRAIN = { 4: 0x31F5, 5: 0x31CB, 6: 0x3297 }, BLAST = { 4: 0x325A, 5: 0x3231 };
  const DESC_FLOOR = 0x15570, DESC_A = 0x15580, DESC_B = 0x15590, DERIVE_OFF = 0x1553A, DERIVE_MASK = 0x1555E;
  const N_A = 0x154A9, N_B = 0x154ED, SCRIPT_15686 = 0x1578E, TABLE_15612 = 0x1563E;
  const s16 = v => (v & 0x8000 ? v - 0x10000 : v);

  function tilePx(p, w) {   // 64 stored (unflipped) pixels of the piece tile of word w
    const t = w & 0x7FF, out = new Uint8Array(64);
    if (t >= p.tiles) return out;
    for (let i = 0; i < 32; i++) { const b = p.tiledata[t * 32 + i]; out[2 * i] = b >> 4; out[2 * i + 1] = b & 15; }
    return out;
  }
  function shown(px, h, v) {
    if (!h && !v) return px;
    const o = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) o[y * 8 + x] = px[(v ? 7 - y : y) * 8 + (h ? 7 - x : x)];
    return o;
  }
  // a word = { px (stored), h, v, pal }; frames = [[ [shown px, pal] x 9 ]]
  const word = (p, w) => ({ px: tilePx(p, w), h: w >> 11 & 1, v: w >> 12 & 1, pal: w >> 13 & 3 });
  const over = (top, bot) => top.map((t, i) => t || bot[i]);
  const triangle = (own, other) => own.map((o, i) => ((i & 7) >= (i >> 3) && o) ? o : other[i]);
  function toFrames(W) { const out = []; for (let f = 0; f + 9 <= W.length; f += 9) out.push(W.slice(f, f + 9).map(w => [shown(w.px, w.h, w.v), w.pal])); return out; }
  function pieceWords(rom, addr) { const p = D.readPiece(rom, addr); return p.map.map(w => word(p, w)); }

  function overlandFrames(rom, mode) { return toFrames(pieceWords(rom, CLOUDS).concat(pieceWords(rom, OVERLAND_ART[mode]))); }

  // indoor: $15436 (see tools/battlefield.py floor_list)
  function artPiece(rom, desc, group) { return D.readPiece(rom, D.u32(rom, D.u32(rom, desc) + 4 * group)); }
  function floorList(rom, group) {
    const floor = artPiece(rom, DESC_FLOOR, group);
    const L = floor.map.map(w => word(floor, w));
    for (let i = 0; i < 18; i++) L.push(null);
    for (let i = 0; i < 18; i++) {   // $15468: frames 2 and 3
      const off = s16(D.u16(rom, DERIVE_OFF + 2 * i)), mask = rom[DERIVE_MASK + i], dest = i + 18 + off / 2;
      if (mask) { const other = 17 - i <= 8 ? L[i - 9] : L[i + 9]; L[dest] = { px: triangle(L[i].px, other.px), h: 0, v: 0, pal: 2 }; }
      else L[dest] = L[i];
    }
    for (const [desc, nb] of [[DESC_A, N_A], [DESC_B, N_B]]) {   // $15798
      const art = artPiece(rom, desc, group), n = rom[nb] + 1;
      for (let ff = 0; ff < 2; ff++) for (let f = 0; f < n; f++) for (let k = 0; k < 9; k++) {
        const aw = art.map[f * 9 + k];
        L.push({ px: over(tilePx(art, aw), L[ff * 9 + k].px), h: aw >> 11 & 1, v: aw >> 12 & 1, pal: 2 });
      }
    }
    const artB = artPiece(rom, DESC_B, group), imm = a => D.u16(rom, a);   // $15686
    const x0 = imm(0x1569E), xstep = imm(0x15770), xmax = imm(0x15774), y0 = imm(0x156A4), ystep = imm(0x1575A), ymax = imm(0x1575E), bstep = imm(0x15750);
    const script = Array.from(rom.subarray(SCRIPT_15686, SCRIPT_15686 + 9));
    for (let x = x0; ; x += xstep) {
      for (let y = y0, b = 0; ; y += ystep) {
        for (let k = 0; k < 9; k++) {
          const c = script[k];
          if (c === 0) L.push({ px: over(tilePx(artB, artB.map[b / 2 + k]), L[x / 2 + k].px), h: 0, v: 0, pal: 2 });
          else L.push(c < 0x80 ? L[x / 2 + k] : L[y / 2 + k]);
        }
        b = bstep;
        if (y + ystep > ymax) break;
      }
      if (x + xstep > xmax) break;
    }
    for (let k = 0; k < 36; k++) L.push(L[D.u16(rom, TABLE_15612 + 2 * k) / 2]);   // $15612
    return L;
  }
  function indoorFrames(rom, group) { return toFrames(pieceWords(rom, CLOUDS).concat(floorList(rom, group))); }

  // 504 x 504 indices (line << 4 | colour), 0 = transparent
  function render(cells, frames) {
    const W = SIZE * 24, img = new Uint8Array(W * W);
    for (let c = 0; c < SIZE * SIZE; c++) {
      const fr = frames[cells[c] & 0x7F];
      if (!fr) continue;
      const x0 = (c % SIZE) * 24, y0 = Math.floor(c / SIZE) * 24;
      fr.forEach(([px, line], k) => {
        const tx = x0 + (k % 3) * 8, ty = y0 + Math.floor(k / 3) * 8;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = px[y * 8 + x]; if (v) img[(ty + y) * W + tx + x] = line << 4 | v; }
      });
    }
    return img;
  }

  // ------------------------------------------------------------------------------------------ overland generator $149BA
  const TYPE_TABLE = 0x2FF6, LISTS = 0x300E, ROWS = 0x30D8, N_TYPES = 24, W = 21;
  const s8 = v => { v &= 0xFF; return v & 0x80 ? v - 0x100 : v; };
  const s16w = v => { v &= 0xFFFF; return v & 0x8000 ? v - 0x10000 : v; };
  function rngNext(st, n) {   // $6C94
    const div = s8(n) & 0xFFFF;
    if (!div) return 0;
    const x = st.words, i = st.index & 0xFF;
    st.index = (i + 1) & 0xFF;
    const w = x[(i - 0x67) & 0xFF] ^ x[(i - 0xCD) & 0xFF] ^ x[i];
    x[i] = w;
    return w % div;
  }
  function rngBack(st) { const x = st.words, i = (st.index - 1) & 0xFF; st.index = i; x[i] ^= x[(i - 0x67) & 0xFF] ^ x[(i - 0xCD) & 0xFF]; }
  const rng1 = (st, n) => (rngNext(st, n) + 1) & 0xFFFF;
  function dice(st, count, sides) { let s = 0; for (let k = 0; k < (count & 0xFF); k++) s = (s + rng1(st, sides)) & 0xFFFF; return s; }
  function sqrt68(w) {   // $6BD6, 68000 semantics (divu overflow leaves d2 unchanged)
    let d0 = s16w(w) >>> 0;
    const d1 = d0;
    d0 = ((d0 | 0) >> 1) >>> 0;
    let d2 = 0;
    for (let it = 0; it < 1000; it++) {
      d2 = ((d2 & 0xFFFF0000) >>> 0) + (d0 & 0xFFFF);
      if ((d0 & 0xFFFF) === 0) return d0 & 0xFFFF;
      d2 = (d2 & 0xFFFF) * (d0 & 0xFFFF);
      d2 = (d2 + d1) >>> 0;
      d2 = (d2 + d0) >>> 0;
      const div = d0 & 0xFFFF, q = Math.floor(d2 / div), r = d2 % div;
      if (q <= 0xFFFF) d2 = (r * 0x10000 + q) >>> 0;
      const lo = (s16w(d2) >> 1) & 0xFFFF;
      d2 = ((d2 & 0xFFFF0000) >>> 0) + lo;
      if (lo === (d0 & 0xFFFF)) return d0 & 0xFFFF;
      d0 = s16w(lo) >>> 0;
    }
    throw new Error('sqrt68: no convergence');
  }
  function typeList(rom, btype) {
    let p = LISTS + rom[TYPE_TABLE + btype];
    const out = [];
    for (;;) {
      const b = rom[p++];
      if (b & 0x80) return out;
      if (b === 0x7F) out.push(['fix']); else if (b === 0x7E) out.push(['free']); else out.push(['row', b, rom[p++]]);
    }
  }
  function rowBytes(rom, row) { const a = (ROWS + s16w(((row - 1) & 0xFFFF) * 11)) & 0xFFFFFF; return Array.from(rom.subarray(a, a + 11)); }
  function isBase(cells, btype, x, y) {   // $14C2C
    if (!(x >= 0 && x < W && y >= 0 && y < W)) return false;
    const c = cells[(((y & 0xFFFF) * W) + x) & 0xFFFF];
    return (btype & 0xFF) < 11 ? c === 8 || c === 9 : c === 0x18 || c === 0x16 || c === 0x17;
  }
  function generate(rom, btype, st, centre) {   // $149BA
    btype &= 0xFF;
    const base = btype < 11 ? 8 : 0x16, cells = new Uint8Array(441);
    for (let k = 0; k < 441; k++) cells[k] = (base + (rng1(st, 2) & 1)) & 0xFF;
    const g = { d8ce: 0xFFFF, cx: (centre ? centre[0] : 0) & 0xFF, cy: (centre ? centre[1] : 0) & 0xFF, t1: 0, t2: 0 };
    for (const it of typeList(rom, btype)) {
      if (it[0] === 'fix') g.d8ce = (rng1(st, 4) + 2) & 0xFFFF;
      else if (it[0] === 'free') g.d8ce = 0xFFFF;
      else feature(rom, btype, st, cells, g, it[1], it[2]);
    }
    return cells;
  }
  function feature(rom, btype, st, cells, g, row, count) {   // $14A30
    const r = rowBytes(rom, row), n = ((s8(count) - 1) & 0xFFFF) + 1;
    for (let k = 0; k < n; k++) if ((rng1(st, 100) & 0xFF) <= r[0]) group(rom, btype, st, cells, g, r);
  }
  function group(rom, btype, st, cells, g, r) {   // $14A5E
    const k = dice(st, r[1], r[2]);
    let first = true, d6 = r[4];
    if (!(r[6] & 0x10)) { g.cx = rng1(st, 0x15) & 0xFF; g.cy = rng1(st, 0x15) & 0xFF; }
    if (r[5]) d6 = (d6 + rng1(st, r[5])) & 0xFF;
    if (!(g.d8ce & 0x8000)) d6 = g.d8ce & 0xFF;
    for (let j = 0; j < k; j++) first = stamp(btype, st, cells, g, r, d6, first);
  }
  function stamp(btype, st, cells, g, r, d6, first) {   // $14AC4
    const f = r[6];
    if (first || !(f & 2)) {
      let t1 = r[7], d0 = r[9];
      if (d0) { d0 = rngNext(st, d0) & 0xFF; if (f & 8) d0 = (d0 << 1) & 0xFF; t1 = (t1 + d0) & 0xFF; }
      let t2 = r[8];
      if (t2) {
        if (f & 4) t2 = (t2 + d0) & 0xFF;
        else if (r[10]) { d0 = rngNext(st, r[10]) & 0xFF; if (f & 8) d0 = (d0 << 1) & 0xFF; t2 = (t2 + d0) & 0xFF; }
      }
      g.t1 = t1; g.t2 = t2; first = false;
    }
    d6 &= 0xFF;
    let x, y;
    if (d6 === 0) { x = g.cx; y = g.cy; }
    else {
      let d7 = d6;
      if (!(f & 0x20)) d7 = rngNext(st, (d7 + 1) & 0xFF) & 0xFF;
      const d4 = rngNext(st, 0x81) & 0xFF;   // $14B42: the byte $81 sign-extends (original quirk)
      const d5 = sqrt68((0x3FFF - d4 * d4) & 0xFFFF);
      const d7w = s8(d7) & 0xFFFF, dirn = rngNext(st, 4);
      let px = s16w(d4 * d7w) >> 7, py = s16w(d5 * d7w) >> 7;
      if (dirn & 1) px = -px;
      if (dirn & 2) py = -py;
      x = (px + g.cx) & 0xFF; y = (py + g.cy) & 0xFF;
    }
    x = s8(x); y = s8(y);
    const t1 = g.t1, t2 = g.t2;
    let ok = true;
    if (r[3]) { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ok = isBase(cells, btype, s16w(x + dx), s16w(y + dy)) && ok; }
    else {
      ok = isBase(cells, btype, x, y);
      if (t2) ok = (f & 1 ? isBase(cells, btype, x, s16w(y + 1)) : isBase(cells, btype, s16w(x + 1), y)) && ok;
    }
    if (ok) { const i = s16w(((y & 0xFFFF) * W + x) & 0xFFFF); cells[i] = t1; if (t2) cells[i + (f & 1 ? W : 1)] = t2; }
    return first;
  }
  // ------------------------------------------------------------------------------------------ indoor arena $B100
  const T_START = 0xB332, T_CELLS = 0xB33C;
  function evFlag(p2, x, y) { if ((x & 0xFF) >= 16 || (y & 0xFF) >= 16) return 0; return p2[s16w(((y << 4) + x) & 0xFFFF)] & 0x80 ? 0x12 : 0; }   // $B3D4
  function cls(inp, t) { const c = s8(inp.cls[t]); return inp.art[t] < 0x80 ? c : -1; }
  function wallClasses(inp, x, y) {   // $B3FA: (n, e, w)
    const p0 = inp.p0, p1 = inp.p1, ux = x & 0xFFFF, uy = y & 0xFFFF;
    let w, e, n;
    if (uy >= 16 || ux > 16) w = -1; else w = cls(inp, ux === 16 ? p0[uy * 16 + 15] & 15 : p1[uy * 16 + ux] & 15);
    const uy1 = (y - 1) & 0xFFFF;
    if (uy1 >= 16) e = -1; else if (ux === 0xFFFF) e = cls(inp, p1[uy1 * 16] & 15); else if (ux >= 16) e = -1; else e = cls(inp, p0[uy1 * 16 + ux] & 15);
    if (ux >= 16 || uy > 16) n = -1; else n = cls(inp, uy === 16 ? p1[0xF0 + ux] >> 4 : p0[uy * 16 + ux] >> 4);
    return [n, e, w];
  }
  function cellValue(e0, e1, e2, n, e, w, fl) {   // $B1BA-$B2E2
    const [w22, w20, w1e, w1c] = fl;
    const floor = () => {
      if (e2 === 4 || e2 === 5) { const [a, b] = e2 === 4 ? [w22, w20] : [w1e, w1c]; return !a ? (!b ? 0 : 3) : (!b ? 2 : 1); }
      return fl[e2] ? 1 : 0;
    };
    let d;
    if (e1 >= 0 && n >= 0) d = e0 === 0 && w >= 0 ? 100 + (n === 1 ? 2 : 0) + (w === 1 ? 1 : 0) : n * 6 + e1 + (w1c ? 0x12 : 0) + 4;
    else if (e0 < 0) d = floor();
    else {
      const c = e0 === 9 ? e : w;
      if (c < 0) d = floor();
      else if (c === 2 && e2 === 4 && e0 === 5) d = floor();
      else if (c === 2 && e2 === 4 && w22 !== w20 && (e0 === 3 || e0 === 7)) d = (e0 === 3 ? 0x69 : 0x6B) - (w22 ? 1 : 0);
      else { const k = e2 === 4 ? 1 : e2 === 5 ? 3 : e2; d = e0 + c * 10 + (fl[k] ? 30 : 0) + 40; }
    }
    return (d + 2) & 0xFF;
  }
  function arena(rom, inp) {
    const tpl = []; for (let i = 0; i < 30; i++) tpl.push([s8(rom[T_CELLS + 3 * i]), s8(rom[T_CELLS + 3 * i + 1]), s8(rom[T_CELLS + 3 * i + 2])]);
    const f = (inp.ambush & 0xFF) && !(inp.d8cc & 0xFF) ? inp.facing & 0xFF : 4;
    let mx0 = s8(inp.x + rom[T_START + f]), my = s8(inp.y + rom[T_START + 5 + f]), bx0 = -3, by = -2;
    const out = new Uint8Array(441), p2 = inp.p2;
    for (;;) {
      let mx = mx0, bx = bx0, w22 = evFlag(p2, mx - 1, my), w1e = evFlag(p2, mx, my - 1);
      for (;;) {
        const w20 = w22, w1c = w1e;
        w22 = evFlag(p2, mx, my); w1e = evFlag(p2, mx + 1, my - 1);
        const [n, e, w] = wallClasses(inp, mx, my), fl = [w22, w20, w1e, w1c];
        for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
          const cx = bx + c, cy = by + r;
          if ((cx & 0xFFFF) < 21 && (cy & 0xFFFF) < 21) { const t = tpl[r * 6 + c]; out[cy * 21 + cx] = cellValue(t[0], t[1], t[2], n, e, w, fl); }
        }
        mx++; bx += 6;
        if (bx >= 21) break;
      }
      my++; mx0--; by += 5; bx0--;
      if ((by & 0xFFFF) >= 21) break;
    }
    return out;
  }
  // inp from the map planes as the game holds them (after region clipping) and the wall-set record {gfx, door}
  function arenaInputs(planes, ws, x, y, facing, ambush, d8cc) {
    return { x, y, facing: facing || 0, ambush: ambush ? 1 : 0, d8cc: d8cc || 0, p0: planes.slice(0, 256), p1: planes.slice(256, 512), p2: planes.slice(512, 768), art: ws.gfx, cls: ws.door };
  }

  // every tile a feature row can place (tile + random additions, second tile), as the generator computes them
  function rowTiles(r) {
    const f = r[6], mul = f & 8 ? 2 : 1, out = new Set();
    const add1 = r[9] ? Array.from({ length: r[9] }, (_, a) => (a * mul) & 0xFF) : [0];
    for (const a of add1) out.add((r[7] + a) & 0xFF);
    if (r[8]) { const add2 = f & 4 ? add1 : r[10] ? Array.from({ length: r[10] }, (_, a) => (a * mul) & 0xFF) : [0]; for (const a of add2) out.add((r[8] + a) & 0xFF); }
    return [...out].sort((x, y) => x - y);
  }
  // frames of an overland fight's list: 2 clouds + the planet's piece
  function frameCount(rom, mode) { return 2 + D.readPiece(rom, OVERLAND_ART[mode]).map.length / 9; }
  function seedState(seed) {   // LCG fill (tools/battlefield.py seed_state)
    let x = seed & 0x7FFFFFFF;
    const words = [];
    for (let i = 0; i < 256; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7FFFFFFF; words.push(x >> 8 & 0xFFFF); }
    return { words, index: seed & 0xFF };
  }

  const api = { SIZE, CLOUDS, OVERLAND_ART, TERRAIN, BLAST, overlandFrames, indoorFrames, render,
    N_TYPES, rngNext, rngBack, sqrt68, typeList, rowBytes, rowTiles, frameCount, generate, seedState, arena, arenaInputs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRT = api;
})(typeof self !== 'undefined' ? self : this);
