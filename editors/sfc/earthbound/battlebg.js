// Battle backgrounds: tables, per-frame animation and rendering (port of tools/eb_battlebg.py, docs/formats/BATTLEBG.md).
// Test: node tools/test_battlebg.js (after python -I tools/gen_battlebg_ref.py): layer images, animation states, scanline tables and frames == Python.
(function (root) {
  'use strict';
  const req = typeof require !== 'undefined';
  const R = req ? require('./rom.js') : root.EBR;
  const C = req ? require('./codec.js') : root.EBC;
  const H = R.hiromOff;
  const GROUP_BG = 0xCBD89A, LAYERS = 0xCADCA1, GFX_PTRS = 0xCAD7A1, ARR_PTRS = 0xCAD93D, PAL_PTRS = 0xCADAD9, MOVES = 0xCAF258, DISTS = 0xCAF708, SINE = 0xC0B425, GROUPS = 0xD0C60D;
  const N_LAYERS = 327, N_GFX = 103, N_PAL = 114, N_MOVES = 120, N_DISTS = 135;
  const LAYER_FIELDS = ['gfx', 'pal', 'bpp', 'cycle', 'c1a', 'c1b', 'c2a', 'c2b', 'speed', 'm0', 'm1', 'm2', 'm3', 'd0', 'd1', 'd2', 'd3'];
  const LETTERBOX = { 0: [0, 224], 1: [0x2F, 0xB0], 2: [0x39, 0xA6], 3: [0x43, 0x9C] };
  const w16 = (b, o) => b[o] | b[o + 1] << 8;
  const ptr = (rom, a) => { const o = H(a); return H(rom[o] | rom[o + 1] << 8 | rom[o + 2] << 16); };

  const groupBg = (rom, g) => { const o = H(GROUP_BG) + 4 * g; return [w16(rom, o), w16(rom, o + 2)]; };
  const groupLetterbox = (rom, g) => LETTERBOX[rom[H(GROUPS) + 8 * g + 7] & 3];
  function layer(rom, i) { const o = H(LAYERS) + 17 * i, L = {}; LAYER_FIELDS.forEach((n, k) => { L[n] = rom[o + k]; }); return L; }
  function move(rom, k) { const o = H(MOVES) + 10 * k; return { dur: w16(rom, o), hv: w16(rom, o + 2), vv: w16(rom, o + 4), ha: w16(rom, o + 6), va: w16(rom, o + 8) }; }
  function dist(rom, k) {
    const o = H(DISTS) + 17 * k;
    return { dur: w16(rom, o), type: rom[o + 2], freq: w16(rom, o + 3), amp: w16(rom, o + 5), phase: rom[o + 7], comp: w16(rom, o + 8), facc: w16(rom, o + 10), aacc: w16(rom, o + 12), speed: rom[o + 14], cacc: w16(rom, o + 15) };
  }
  const graphics = (rom, i) => [C.decompress(rom, ptr(rom, GFX_PTRS + 4 * i)).data, C.decompress(rom, ptr(rom, ARR_PTRS + 4 * i)).data];
  function palette(rom, i, n) { const o = ptr(rom, PAL_PTRS + 4 * i), out = []; for (let k = 0; k < (n || 16); k++) out.push(w16(rom, o + 2 * k)); return out; }
  function sine(rom) { const o = H(SINE), s = new Int8Array(256); for (let k = 0; k < 256; k++) s[k] = rom[o + k] << 24 >> 24; return s; }

  // 256 x 256 colour indices (0 = transparent) of layer i; cached per ROM object
  function layerImage(rom, i) {
    const L = layer(rom, i), [gfx, arr] = graphics(rom, L.gfx), bpp = L.bpp, img = new Uint8Array(65536), cache = new Map();
    const tile = (t) => {
      if (cache.has(t)) return cache.get(t);
      const px = new Uint8Array(64), sz = 8 * bpp, b = t * sz;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const s = 7 - x; let v = 0;
        for (let p = 0; p < bpp; p += 2) if (b + p * 8 + 2 * y + 1 < gfx.length) v |= ((gfx[b + p * 8 + 2 * y] >> s) & 1) << p | ((gfx[b + p * 8 + 2 * y + 1] >> s) & 1) << (p + 1);
        px[y * 8 + x] = v;
      }
      cache.set(t, px); return px;
    };
    for (let ty = 0; ty < 32; ty++) for (let tx = 0; tx < 32; tx++) {
      const w = w16(arr, 2 * (ty * 32 + tx)), px = tile(w & 0x3FF);
      for (let y = 0; y < 8; y++) { const sy = w & 0x8000 ? 7 - y : y; for (let x = 0; x < 8; x++) img[(ty * 8 + y) * 256 + tx * 8 + x] = px[sy * 8 + (w & 0x4000 ? 7 - x : x)]; }
    }
    return img;
  }

  // the game's layer struct ($7E:ADD4 + $77 * slot), updated like $C2:C92D
  function LayerState(rom, i, slot) {
    const L = layer(rom, i); this.rom = rom; this.L = L; this.slot = slot || 0;
    this.orig = palette(rom, L.pal, L.bpp === 2 ? 4 : 16); this.pal = this.orig.slice();
    this.cycle = L.cycle; this.c1 = 0; this.c2 = 0; this.speed = L.speed;
    this.timer = 1;                                   // every timer starts at 1 (seen in WRAM): the first update switches to the NEXT entry
    this.mids = [L.m0, L.m1, L.m2, L.m3]; this.midx = 0; this.mtimer = 1;
    this.hpos = this.vpos = this.hv = this.vv = this.ha = this.va = 0; this.prev = [0, 0]; this.prev2 = [0, 0]; this.prevPal = this.pal.slice();
    this.dids = [L.d0, L.d1, L.d2, L.d3]; this.didx = 0; this.dtimer = 1;
    this.dtype = this.freq = this.amp = this.phase = this.comp = this.facc = this.aacc = this.dspeed = this.cacc = 0;
  }
  const P = LayerState.prototype;
  P.loadMove = function (k) { const m = move(this.rom, k); this.mtimer = m.dur; this.hv = m.hv; this.vv = m.vv; this.ha = m.ha; this.va = m.va; };
  P.loadDist = function (k) {
    const d = dist(this.rom, k); this.dtimer = d.dur; this.dtype = d.type; this.freq = d.freq; this.amp = d.amp; this.phase = d.phase; this.comp = d.comp;
    this.facc = d.facc; this.aacc = d.aacc; this.dspeed = d.speed; this.cacc = d.cacc;
  };
  P.rotate = function (a, b, c) { const n = b - a + 1; for (let x = 0; x < n; x++) this.pal[a + x] = this.orig[a + (x < c ? x + n - c : x - c)]; c++; return c >= n ? 0 : c; };
  P.mirror = function (a, b, c) {
    const n = b - a + 1;
    for (let y = 0; y < n; y++) { let s = y + c; if (s >= 2 * n) s -= 2 * n; else if (s >= n) s = 2 * n - 1 - s; this.pal[a + y] = this.orig[a + s]; }
    c++; return c >= 2 * n ? 0 : c;
  };
  Object.defineProperty(P, 'scroll', { get() { return [this.hpos >> 8, this.vpos >> 8]; } });
  P.step = function () {
    const L = this.L; this.prev2 = this.prev; this.prev = this.scroll; this.prevPal = this.pal.slice();
    if (this.timer) {
      this.timer--;
      if (!this.timer) {
        this.timer = this.speed;
        if (this.cycle === 2) this.c2 = this.rotate(L.c2a, L.c2b, this.c2);
        if (this.cycle === 1 || this.cycle === 2) this.c1 = this.rotate(L.c1a, L.c1b, this.c1);
        else if (this.cycle === 3) this.c1 = this.mirror(L.c1a, L.c1b, this.c1);
      }
    }
    if (this.mtimer) {
      this.mtimer--;
      if (!this.mtimer) { this.midx = (this.midx + 1) & 3; let k = this.mids[this.midx]; if (!k) { this.midx = 0; k = this.mids[0]; } if (k) this.loadMove(k); }
    }
    this.hv = (this.hv + this.ha) & 0xFFFF; this.hpos = (this.hpos + this.hv) & 0xFFFF; this.vv = (this.vv + this.va) & 0xFFFF; this.vpos = (this.vpos + this.vv) & 0xFFFF;
    if (this.dtimer) {
      this.dtimer--;
      if (!this.dtimer) { this.didx = (this.didx + 1) & 3; let k = this.dids[this.didx]; if (!k) { this.didx = 0; k = this.dids[0]; } if (k) this.loadDist(k); }
    }
    if (this.dtype) {
      this.freq = (this.freq + this.facc) & 0xFFFF; this.amp = (this.amp + this.aacc) & 0xFFFF; this.phase = (this.phase + this.dspeed) & 0xFF; this.comp = (this.comp + this.cacc) & 0xFFFF;
    }
  };
  // the scanline table of $C0:AE5A as (h, v) per line (the active register replaced)
  P.lines = function (n) {
    n = n || 224; const [h, v] = this.scroll, out = [];
    if (!this.dtype) { for (let i = 0; i < n; i++) out.push([h, v]); return out; }
    const S = this._sine || (this._sine = sine(this.rom)), typ = this.dtype - 1, X = this.amp >> 8, A = this.freq, amp = X & 0x8000 ? X - 0x10000 : X;
    const mul = (s) => ((amp * s) >> 8) & 0xFFFF;
    let acc = this.phase << 8;
    if (typ < 2) {
      acc = ((((acc >> 8) + v) & 0xFF) << 8) | (acc & 0xFF);
      for (let i = 0; i < n; i++) { const m = mul(S[acc >> 8 & 0xFF]); out.push([typ === 1 && i & 1 ? (h - m) & 0xFFFF : (m + h) & 0xFFFF, v]); acc = (acc + A) & 0xFFFF; }
    } else {
      let v5 = (v << 8) & 0xFF00;
      for (let i = 0; i < n; i++) {
        const m = mul(S[acc >> 8 & 0xFF]); v5 = (v5 + this.comp) & 0xFFFF; const hi = v5 >> 8, val = typ === 3 && i & 1 ? (hi - m) & 0xFFFF : (hi + m) & 0xFFFF;
        out.push(typ === 2 ? [h, val] : [val, v]); acc = (acc + A) & 0xFFFF;
      }
    }
    return out;
  };
  // on screen: the table of this update, the other scroll register of two updates ago (BATTLEBG.md "On screen")
  P.screenLines = function (n) {
    const [ph, pv] = this.prev2;
    if (!this.dtype) { const o = []; for (let i = 0; i < (n || 224); i++) o.push([ph, pv]); return o; }
    return this.lines(n).map(([h, v]) => (this.dtype !== 3 ? [h, pv] : [ph, v]));
  };

  // 5-bit (r, g, b) per pixel as Uint8Array(256 * n * 3): one layer = its colour or black; two layers = colour math add + half (BATTLEBG.md)
  function render5(states, imgs, n, box) {
    n = n || 224; box = box || [0, 224];
    const out = new Uint8Array(256 * n * 3), lines = states.map((s) => s.screenLines(n));
    const c5 = states.map((s) => s.prevPal.map((c) => [c & 31, c >> 5 & 31, c >> 10 & 31]));
    for (let y = 0; y < n; y++) {
      if (y < box[0] || y >= box[1]) continue;
      const rows = states.map((s, k) => { const [h, v] = lines[k][y]; return [imgs[k], ((y + v + 1) & 255) * 256, h]; });
      for (let x = 0; x < 256; x++) {
        const o = 3 * (y * 256 + x);
        const ca = rows[0][0][rows[0][1] + ((x + rows[0][2]) & 255)];
        if (rows.length === 1) { if (ca) { const c = c5[0][ca]; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; } continue; }
        const cb = rows[1][0][rows[1][1] + ((x + rows[1][2]) & 255)];
        if (!cb) { if (ca) { const c = c5[0][ca]; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; } continue; }
        const a = ca ? c5[0][ca] : [0, 0, 0], b = c5[1][cb];
        out[o] = (a[0] + b[0]) >> 1; out[o + 1] = (a[1] + b[1]) >> 1; out[o + 2] = (a[2] + b[2]) >> 1;
      }
    }
    return out;
  }
  // into RGBA (canvas ImageData data), 5-bit -> 8-bit like the SNES DAC (c << 3 | c >> 2)
  function toRGBA(px5, data) { for (let i = 0, j = 0; i < px5.length; i += 3, j += 4) { data[j] = px5[i] << 3 | px5[i] >> 2; data[j + 1] = px5[i + 1] << 3 | px5[i + 1] >> 2; data[j + 2] = px5[i + 2] << 3 | px5[i + 2] >> 2; data[j + 3] = 255; } return data; }

  const api = { groupBg, groupLetterbox, layer, move, dist, graphics, palette, sine, layerImage, LayerState, render5, toRGBA, LETTERBOX, LAYER_FIELDS, N_LAYERS, N_GFX, N_PAL, N_MOVES, N_DISTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBBG = api;
})(typeof self !== 'undefined' ? self : this);
