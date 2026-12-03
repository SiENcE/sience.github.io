// Shadowrun scene builder + renderer: JS port of tools/scene_render.py (docs/formats/SCENES.md).
// The build is modelled on a 128 KB WRAM image like the game ($81:A117); node tools/test_scene.js
// proves JS == Python for all 165 scenes (world maps, palette slots, warnings, rendered pixels).
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SRC;

  const SCENE_TABLE = 0x8BDBA8, N_SCENES = 165;
  const SHAPE_TILES = 0x8DD417, SHAPE_PALS = 0x8DD423, SHAPE_COUNTS = [128, 80, 80, 24, 80, 104];
  const OBJ_DEFS = 0x8ABB2C, N_OBJ_DEFS = 548, PART_GFX = 0x96A884;
  const MAPTILE_TABLE = 0x8BEF19, N_MAPTILES = 6144, PALETTES = 0x8DD431;
  const WORLD_COLS = 96, WORLD_ROWS = 64;
  // WRAM offsets (bank $7E = 0x00000, $7F = 0x10000)
  const SB = 0x1CA14, SB_UP = 0x1C994, BUCKETS = 0x1C780, PALMAP = 0x1C980;
  const BG2MAP = 0x076A3, BG1MAP = 0x046A3;
  const TRI = [0x0A6A3, 0x0AEA3, 0x0B6A3];
  const NEXT = 0x0BEA3, PREV = 0x0C6A3, REF = 0x0CEA3, FREE = 0x0D6A3;
  const DEPTH_IDX = 0x10000, DEPTH = 0x10C00, MASK = 0x169C0, DEPTH_LIMIT = 0x5DC0;
  const DEST = [0x000, 0x080, 0x100, 0x180, 0x002, 0x082, 0x102, 0x182];

  function romB(rom, a) { return rom[C.loromOff(a)]; }
  function romW(rom, a) { const o = C.loromOff(a); return rom[o] | (rom[o + 1] << 8); }

  function sceneStream(rom, idx) {
    const e = SCENE_TABLE + 3 * idx;
    const addr = romW(rom, e) | (romB(rom, e + 2) << 16);
    return { stream: C.decompress(rom, addr).data, addr };
  }

  class Wram {
    constructor() { this.m = new Uint8Array(0x20000); }
    rw(a) { a &= 0x1FFFF; return this.m[a] | (this.m[(a + 1) & 0x1FFFF] << 8); }
    ww(a, v) { a &= 0x1FFFF; this.m[a] = v & 0xFF; this.m[(a + 1) & 0x1FFFF] = (v >> 8) & 0xFF; }
  }

  class SceneBuilder {
    constructor(rom, stream) {
      this.rom = rom; this.s = stream; this.w = new Wram();
      this.warnings = []; this.palSlots = []; this.allocs = []; this.passname = 'bg2';
      this.d23max = 0; this.ncalls = 0;
    }
    warn(msg) { if (!this.warnings.includes(msg)) this.warnings.push(msg); }

    header() {
      const s = this.s;
      this.backdrop = s[0] | (s[1] << 8);
      this.setIdx = s[2];
      if (this.setIdx >= SHAPE_COUNTS.length) throw new Error('shape set ' + this.setIdx + ' out of range');
      this.p11 = 0x8D0000 | romW(this.rom, SHAPE_TILES + 2 * this.setIdx);
      this.p14 = 0x8D0000 | romW(this.rom, SHAPE_PALS + 2 * this.setIdx);
      this.npieces = s[3];
      this.pos = 4;
    }

    // ---- $81:8DE2 and helpers
    put(x, v) { if ((x & 0xFFFF) < 0x0FFF) this.w.ww(SB + (x & 0xFFFF), v); }
    line7e(x, code, n) { while (n >= 0) { this.put(x, code); x = (x + 0x7E) & 0xFFFF; n--; } return x; }
    line82(x, code, n) { while (n >= 0) { this.put(x, code); x = (x + 0x82) & 0xFFFF; n--; } return x; }
    fill(x, code, a, b) {
      for (;;) {
        this.line7e(x, code, a);
        b--;
        if (b < 0) return;
        this.line7e((x + 0x80) & 0xFFFF, code, a - 1);
        x = (x + 0x82) & 0xFFFF;
      }
    }
    frame(x, code, a, b) {
      let c = code + 1;
      if ((x & 0xFFFF) >= 0x80) this.w.ww(SB_UP + (x & 0xFFFF), (c + 6) & 0xFFFF);
      const x0 = x;
      x = this.line7e((x - 2) & 0xFFFF, c, a - 1);
      c++;
      if (x < 0x0FFF) this.w.ww(SB + x, (c + 3) & 0xFFFF);
      x = this.line82((x + 0x82) & 0xFFFF, c, b - 1);
      c++;
      let x2 = this.line82((x0 + 2) & 0xFFFF, c, b - 1);
      c++;
      if (x2 < 0x0FFF) this.w.ww(SB + x2, (c + 2) & 0xFFFF);
      x2 = this.line7e((x2 + 0x7E) & 0xFFFF, c, a - 1);
      if (x2 < 0x0FFF) this.w.ww(SB + x2, (c + 4) & 0xFFFF);
    }
    renderPieces() {
      for (let i = 0; i < 0x1000; i += 2) this.w.ww(SB + i, 0);
      let n = this.npieces, y = this.pos;
      const s = this.s;
      while (n) {
        const w0 = s[y] | (s[y + 1] << 8);
        y += 2;
        const x = w0 & 0x3FFE;
        if (!(w0 & 0x8000)) {
          const code = s[y], ln = s[y + 1];
          y += 2;
          if (w0 & 0x4000) this.line82(x, code, ln); else this.line7e(x, code, ln);
        } else {
          const code = s[y], a = s[y + 1], b = s[y + 2];
          y += 3;
          if (w0 & 0x4000) this.frame(x, code, a, b);
          this.fill(x, code, a, b);
        }
        n--;
      }
      this.pos = y;
    }

    // ---- cache
    cacheInit(ascending) {
      const w = this.w;
      let a = 2;
      for (let x = 0x7FE; x > 0; x -= 2) {
        if (ascending) { w.ww(FREE - 2 + x, a); a += 2; }
        else { w.ww(FREE - 2 + x, x); w.ww(REF + x, 0xFFFF); }
      }
      w.ww(REF, 0xFFFF);
      w.ww(FREE + 0x7FE, 0);
      this.sp20 = 0x7FE;
      this.freeLeft = 0x400;
      for (let x = 0; x < 0x200; x += 2) w.ww(BUCKETS + x, 0xFFFF);
      this.cache(0, 0, 0);
    }
    cache(t1a, t1c, t1e) {
      const w = this.w;
      this.ncalls++;
      let s = t1a + t1c;
      s = (s & 0xFFFF) + t1e + (s >> 16);
      const x = (s & 0xFF) << 1;
      let y = w.rw(BUCKETS + x);
      while (!(y & 0x8000)) {
        const f = w.rw(TRI[0] + y) ^ t1a;
        if ((f & 0x3FFF) === 0) {
          let ok = true;
          if ((w.rw(TRI[1] + y) | t1c) !== 0) {
            if ((w.rw(TRI[1] + y) ^ t1c) !== f) ok = false;
            else if ((w.rw(TRI[2] + y) | t1e) !== 0 && (w.rw(TRI[2] + y) ^ t1e) !== f) ok = false;
          }
          if (ok) { w.ww(REF + y, w.rw(REF + y) + 1); return (y >> 1) | f; }
        }
        y = w.rw(NEXT + y);
      }
      const sp = this.sp20;
      y = w.rw(FREE + sp);
      this.sp20 = (sp - 2) & 0xFFFF;
      this.freeLeft--;
      if (this.freeLeft < 0) this.warn('cache: more than 1024 composite tiles (free stack underflow)');
      this.allocs.push([this.passname, y >> 1]);
      w.ww(REF + y, 0);
      w.ww(PREV + y, x | 0x8000);
      w.ww(TRI[0] + y, t1a);
      w.ww(TRI[1] + y, t1c);
      w.ww(TRI[2] + y, t1e);
      const old = w.rw(BUCKETS + x);
      w.ww(NEXT + y, old);
      w.ww(BUCKETS + x, y);
      w.ww(PREV + old, y);
      return y >> 1;
    }
    release(entry) {
      const w = this.w;
      const x = (entry & 0x3FF) << 1;
      const r = (w.rw(REF + x) - 1) & 0xFFFF;
      w.ww(REF + x, r);
      if (!(r & 0x8000)) return;
      this.sp20 = (this.sp20 + 2) & 0xFFFF;
      this.freeLeft++;
      w.ww(FREE + this.sp20, x);
      const nxt = w.rw(NEXT + x), prv = w.rw(PREV + x);
      if (prv & 0x8000) w.ww(0x14780 + prv, nxt); else w.ww(NEXT + prv, nxt);
      if (!(nxt & 0x8000)) w.ww(PREV + nxt, prv);
    }

    // ---- palettes
    palInit() { for (let x = 0; x < 0x94; x += 2) this.w.ww(PALMAP + x, 0xFFFF); this.palSlots = []; }
    palSlot(pid) {
      if (pid >= 74) this.warn('palette id ' + pid + ' >= 74 (outside the $7F:C980 map)');
      const v = this.w.rw(PALMAP + 2 * pid);
      if (!(v & 0x8000)) return v;
      this.palSlots.push(pid);
      const n = this.palSlots.length;
      if (n > 7) this.warn(n + ' BG palette slots (> 7): slot bits spill into the priority bit');
      this.w.ww(PALMAP + 2 * pid, n);
      return n;
    }

    // ---- $81:8EDF
    cellsToMap() {
      const w = this.w, rom = this.rom;
      const nshapes = SHAPE_COUNTS[this.setIdx];
      let x = 0x0BBE;
      for (;;) {
        const code = w.rw(SB + 0x400 + x);
        if (code) {
          if (code >= nshapes) this.warn('shape id ' + code + ' >= ' + nshapes + ' shapes in set ' + this.setIdx);
          const pal = (this.palSlot(romB(rom, this.p14 + code)) << 10) & 0xFFFF;
          const y = (code << 4) & 0xFFFF;
          const dst = ((x & 0x3F) << 1) | (((x & 0xFF80) << 2) & 0xFFFF);
          for (let k = 0; k < 8; k++) {
            const t = romW(rom, this.p11 + y + 2 * k);
            if (t) w.ww(BG2MAP + dst + DEST[k], this.cache(t, 0, 0) | pal);
          }
        }
        x -= 2;
        if (x < 0) break;
        x &= 0xFFBF;
      }
    }
    depthInit() { this.d23 = 0; for (let x = 0; x < 0xC00; x += 2) this.w.ww(DEPTH_IDX + x, 0xFFFF); }

    // ---- $81:903E
    objects(tmap, or65, count) {
      const rom = this.rom, s = this.s;
      let y = this.pos;
      for (let i = 0; i < count; i++) {
        const wd = s[y] | (s[y + 1] << 8);
        const idx = wd & 0x1FFF;
        if (idx >= N_OBJ_DEFS) throw new Error('object id ' + idx + ' >= ' + N_OBJ_DEFS);
        const p11 = 0x8A0000 | romW(rom, OBJ_DEFS + 2 * idx);
        const f29 = wd & 0x8000 ? 0x4000 : 0;
        const h38 = wd & 0x4000 ? 0xFF00 : 0;
        const h35 = wd & 0x2000 ? 0xFF00 : 0;
        let z = s[y + 2];
        if (z & 0x80) z |= 0xFF00;
        const z3b = (z << 3) & 0xFFFF;
        const u = ((s[y + 3] | h35) << 2) & 0xFFFF;
        const v = ((s[y + 4] | h38) << 2) & 0xFFFF;
        y += 5;
        let d2f = ((u + v) & 0xFFFF) >> 1;
        let a = (d2f + z3b - 0x300) & 0xFFFF;
        a = (((a ^ 0xFFFF) + 1) & 0xFFFF) >> 3;
        if (a & 0x1000) a |= 0xE000;
        let p2c = (a << 1) & 0xFFFF;
        a = ((((v - u) & 0xFFFF) + 0x280) & 0xFFFF) >> 3;
        p2c = (p2c + (((a >> 8) | (a << 8)) & 0xFFFF)) & 0xFFFF;
        p2c = (p2c + romW(rom, p11 + (f29 ? 3 : 1))) & 0xFFFF;
        d2f = (d2f + romW(rom, p11 + 5)) & 0xFFFF;
        let py = 8;
        const nparts = romB(rom, p11);
        for (let pp = 0; pp < nparts; pp++) {
          const pw = romW(rom, p11 + py);
          const xx = (3 * pw) & 0x7FFF;
          const p14 = (romB(rom, PART_GFX + 2 + xx) << 16) | romW(rom, PART_GFX + xx);
          const f35 = (pw & 0x8000 ? 0x4000 : 0) ^ f29;
          const o = romW(rom, p11 + py + 2);
          let a38 = ((o & 0xFF) + p2c) & 0xFFFF;
          a38 = f29 ? (a38 - (o & 0xFF00)) & 0xFFFF : (a38 + (o & 0xFF00)) & 0xFFFF;
          let p38 = a38, p3b = a38;
          const p3e = (romB(rom, p11 + py + 4) + d2f) & 0xFFFF;
          let p50 = p3e;
          py += 5;
          const h = romB(rom, p14);
          let n41 = h & 0x0F;
          const n44 = h >> 4;
          let n47 = n44;
          const h1 = romB(rom, p14 + 1);
          let d14 = h1 & 0x80 ? 0x7FFE : 0;
          const pal = (this.palSlot(h1 & 0x7F) << 10) & 0xFFFF;
          let ty = 2;
          for (;;) {                                         // $81:9193
            d14 = (d14 + 1) & 0xFFFF;
            if (!(d14 & 0x8000)) { p50 = (romB(rom, p14 + ty) + p3e) & 0xFFFF; ty += 1; }
            if (p38 < 0x2000 || p38 >= 0x8000 || (p38 & 0x80)) {
              ty += 2;                                       // off the world map: skipped
            } else {
              const t = romW(rom, p14 + ty);
              ty += 2;
              if (t) this.putTile(tmap, or65, p38, p50, t ^ f35, pal);
            }
            n47--;
            if (n47 >= 0) { p38 = (p38 + 2) & 0xFFFF; continue; }
            if (((d14 + 1) & 0xFFFF) & 0x8000) d14 = 0x7FFE;
            n41--;
            if (n41 < 0) break;
            n47 = n44;
            p3b = f35 ? (p3b - 0x100) & 0xFFFF : (p3b + 0x100) & 0xFFFF;
            p38 = p3b;
          }
        }
      }
      this.pos = y;
    }

    putTile(tmap, or65, p38, p50, t4d, pal4a) {
      const w = this.w;
      const p59 = ((((p38 & 0xFF00) >> 1) | (p38 & 0x7F)) - 0x1000) & 0xFFFF;
      const x = (p59 & 0xFFF8) >> 2;
      const k56 = (p59 & 6) * 3;
      let rec = w.rw(DEPTH_IDX + x);
      if (rec & 0x8000) {
        rec = this.d23;
        w.ww(DEPTH_IDX + x, rec);
        this.d23 = (this.d23 + 0x18) & 0xFFFF;
        if (this.d23 > DEPTH_LIMIT) this.warn('depth records overrun $7F:69C0');
        this.d23max = Math.max(this.d23max, this.d23);
        for (const o of [0, 6, 12, 18]) w.ww(DEPTH + rec + o, 0xFFFF);
      }
      const D = DEPTH + ((rec + k56) & 0xFFFF);
      const old = w.rw(tmap + p59);
      const L = [0, 0, 0];
      let i, pal;
      if (old === 0) {
        w.ww(D + 2, 0xFFFF);
        i = 0;
        pal = pal4a;
      } else {
        const sx = (old & 0x3FF) << 1;
        pal = old & 0x1C00;
        const f = old & 0xC000;
        L[0] = w.rw(TRI[0] + sx) ^ f;
        let n = 1;
        if (w.rw(TRI[1] + sx)) {
          L[1] = w.rw(TRI[1] + sx) ^ f;
          n = 2;
          if (w.rw(TRI[2] + sx)) { L[2] = w.rw(TRI[2] + sx) ^ f; n = 3; }
        }
        const full = n === 3;
        i = 0;
        while (i < n && p50 < w.rw(D + 2 * i)) i++;
        if (i === n) pal = pal4a;
        if (full) {
          if (i === 0) return;
          if (i === 1) i = 0;
          else if (i === 2) { L[0] = L[1]; w.ww(D, w.rw(D + 2)); i = 1; }
          else {
            L[0] = L[1]; L[1] = L[2];
            w.ww(D, w.rw(D + 2));
            w.ww(D + 2, w.rw(D + 4));
            pal = pal4a;
            i = 2;
          }
        } else if (i === 2) {
          pal = pal4a;
        } else if (i === 1) {
          w.ww(D + 4, w.rw(D + 2));
          L[2] = L[1];
        } else {
          w.ww(D + 4, w.rw(D + 2));
          w.ww(D + 2, w.rw(D));
          L[2] = L[1];
          L[1] = L[0];
        }
      }
      w.ww(D + 2 * i, p50);
      L[i] = t4d;
      if (old) this.release(old);
      w.ww(tmap + p59, this.cache(L[0], L[1], L[2]) | pal | or65);
    }

    // ---- $81:940A
    overlayPass() {
      const w = this.w;
      let x = 0x0BFE, y = 0x2FFE;
      while (x >= 0) {
        const rec = w.rw(DEPTH_IDX + x);
        if (rec & 0x8000) {
          y -= 8;
        } else {
          let ox = rec + 0x12;
          for (let k = 0; k < 4; k++) {
            const e = w.rw(BG1MAP + y);
            if (e === 0) {
              w.ww(MASK + ox, 0);
            } else {
              w.ww(MASK + ox, e & 0xC3FF);
              const f = e & 0xC000;
              const sx = (e & 0x3FF) << 1;
              const o1 = w.rw(TRI[1] + sx);
              if (o1) {
                const o2 = w.rw(TRI[2] + sx);
                const a1c = o2 ? (o2 ^ f) : 0;
                w.ww(MASK + ox + 2, this.cache(o1 ^ f, a1c, 0));
                if (a1c) w.ww(MASK + ox + 4, this.cache(a1c, 0, 0));
              }
            }
            y -= 2;
            ox -= 6;
          }
        }
        x -= 2;
      }
    }

    run() {
      this.header();
      this.renderPieces();
      this.cacheInit(false);
      this.palInit();
      for (let i = 0; i < 0x6000; i += 2) this.w.ww(BG1MAP + i, 0);    // $81:9022
      this.cellsToMap();
      this.depthInit();
      this.nA = this.s[this.pos++];
      if (this.nA) { this.objects(BG2MAP, 0, this.nA); this.depthInit(); }
      this.nB = this.s[this.pos++];
      if (this.nB) { this.passname = 'bg1'; this.cacheInit(true); this.objects(BG1MAP, 0x2000, this.nB); }
      this.passname = 'overlay';
      this.overlayPass();
      if (this.pos !== this.s.length) this.warn('stream: ' + this.pos + ' bytes parsed of ' + this.s.length);
      this.checkSlots();
      return this;
    }
    checkSlots() {
      const bg2 = new Set(), later = new Set();
      for (const [p, s] of this.allocs) if (s) (p === 'bg2' ? bg2 : later).add(s);
      let both = 0;
      for (const s of bg2) if (later.has(s)) both++;
      if (both) this.warn(both + ' cache slots allocated in the BG2 pass and again later (BG1 pass ' +
                          'overwrites them, the game shows the same)');
    }

    // World map words [row][col] -> Uint16Array(64*96), row-major.
    worldMap(base) {
      const out = new Uint16Array(WORLD_ROWS * WORLD_COLS);
      for (let c = 0; c < WORLD_COLS; c++)
        for (let r = 0; r < WORLD_ROWS; r++) out[r * WORLD_COLS + c] = this.w.rw(base + c * 0x80 + r * 2);
      return out;
    }
    slotTriples() {
      const out = new Map();
      for (let t = 0; t < 1024; t++)
        if (this.w.rw(REF + 2 * t) !== 0xFFFF) out.set(t, TRI.map(o => this.w.rw(o + 2 * t)));
      return out;
    }
  }

  // ---- graphics
  class MapTiles {
    constructor(rom) { this.rom = rom; this.blk = new Map(); }
    tile(tid) {
      tid &= 0x3FFF;
      if (tid >= N_MAPTILES) throw new Error('map tile id $' + tid.toString(16) + ' >= ' + N_MAPTILES);
      const b = tid >> 2;
      let d = this.blk.get(b);
      if (!d) {
        const p = romW(this.rom, MAPTILE_TABLE + 2 * b);
        d = C.decompressShort(this.rom, ((0x82 + (b >> 8)) << 16) | ((p + 2) & 0xFFFF)).data;
        this.blk.set(b, d);
      }
      const o = (tid & 3) * 32, px = new Uint8Array(64);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          let v = 0;
          for (let p = 0; p < 4; p++) v |= ((d[o + p * 8 + y] >> (7 - x)) & 1) << p;
          px[y * 8 + x] = v;
        }
      return px;
    }
  }
  function flip(img, w) {
    if (!(w & 0xC000)) return img;
    const out = new Uint8Array(64);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const sx = w & 0x4000 ? 7 - x : x, sy = w & 0x8000 ? 7 - y : y;
        out[y * 8 + x] = img[sy * 8 + sx];
      }
    return out;
  }
  function composite(tiles, triple) {
    const img = flip(tiles.tile(triple[0]), triple[0]).slice();
    for (const ov of triple.slice(1)) {
      if (!ov) continue;
      const o = flip(tiles.tile(ov), ov);
      for (let i = 0; i < 64; i++) if (o[i]) img[i] = o[i];
    }
    return img;
  }
  function cgram(rom, backdrop, palSlots) {
    const c = new Array(128).fill(0);
    c[0] = backdrop;
    palSlots.forEach((p, i) => {
      const s = i + 1;
      if (s > 7) return;
      for (let k = 1; k < 16; k++) c[16 * s + k] = romW(rom, PALETTES + 32 * p + 2 * (k - 1));
    });
    return c;
  }
  function bgr555(c) {
    const r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31;
    return [(r << 3) | (r >> 2), (g << 3) | (g >> 2), (b << 3) | (b >> 2)];
  }

  class Scene {
    constructor(rom, idx, tiles) {
      this.idx = idx;
      const { stream, addr } = sceneStream(rom, idx);
      this.stream = stream; this.addr = addr;
      this.b = new SceneBuilder(rom, stream).run();
      this.bg1 = this.b.worldMap(BG1MAP);
      this.bg2 = this.b.worldMap(BG2MAP);
      this.cgram = cgram(rom, this.b.backdrop, this.b.palSlots);
      tiles = tiles || new MapTiles(rom);
      this.tiles = new Map();
      for (const [t, tr] of this.b.slotTriples()) this.tiles.set(t, composite(tiles, tr));
    }
    // World map words -> colour index (pal*16+c, 0 = empty) and priority per pixel (512 x 768).
    layerPixels(m) {
      const H = WORLD_ROWS * 8, W = WORLD_COLS * 8;
      const col = new Uint8Array(H * W), pri = new Uint8Array(H * W);
      for (let r = 0; r < WORLD_ROWS; r++)
        for (let c = 0; c < WORLD_COLS; c++) {
          const w = m[r * WORLD_COLS + c];
          if (!w) continue;
          let t = this.tiles.get(w & 0x3FF);
          if (!t) { this.b.warn('map word ' + w.toString(16).toUpperCase().padStart(4, '0') + ' uses an unreferenced slot'); continue; }
          t = flip(t, w);
          const pl = ((w >> 10) & 7) * 16, pr = (w >> 13) & 1;
          for (let y = 0; y < 8; y++)
            for (let x = 0; x < 8; x++) {
              const i = (r * 8 + y) * W + c * 8 + x, v = t[y * 8 + x];
              col[i] = v ? pl + v : 0;
              pri[i] = pr;
            }
        }
      return { col, pri };
    }
    // Mode-1 order for the two map layers: BG1 hi, BG2 hi, BG1 lo, BG2 lo, backdrop. Returns indices.
    render() {
      const l1 = this.layerPixels(this.bg1), l2 = this.layerPixels(this.bg2);
      const n = l1.col.length, out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (l1.col[i] && l1.pri[i]) out[i] = l1.col[i];
        else if (l2.col[i] && l2.pri[i]) out[i] = l2.col[i];
        else if (l1.col[i] && !l1.pri[i]) out[i] = l1.col[i];
        else if (l2.col[i] && !l2.pri[i]) out[i] = l2.col[i];
      }
      this.c1 = l1.col; this.c2 = l2.col;
      return out;
    }
    // RGBA pixels for a canvas (width 768, height 512).
    rgba(indices) {
      indices = indices || this.render();
      const pal = this.cgram.map(bgr555), out = new Uint8ClampedArray(indices.length * 4);
      for (let i = 0; i < indices.length; i++) {
        const c = pal[indices[i]] || [0, 0, 0];
        out[4 * i] = c[0]; out[4 * i + 1] = c[1]; out[4 * i + 2] = c[2]; out[4 * i + 3] = 255;
      }
      return out;
    }
  }

  const api = { Scene, SceneBuilder, MapTiles, composite, cgram, bgr555, sceneStream,
                N_SCENES, WORLD_COLS, WORLD_ROWS, WIDTH: WORLD_COLS * 8, HEIGHT: WORLD_ROWS * 8 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRS = api;
})(typeof self !== 'undefined' ? self : this);
