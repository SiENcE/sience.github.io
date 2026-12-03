// Maps of Shadowrun (Genesis): the 56 areas with their two block layers, block definitions, tiles, palette, collision
// rectangles and the ways between them. Port of tools/srmap.py (node tools/test_data.js proves JS == Python).
// Format: docs/formats/MAPS.md. No game data in here: everything is read from the ROM.
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.SRD;

  const AREAS = 0x3232, N_AREAS = 56, OUTDOOR = 10, DOORS = 12, GRID = 64, CELL = 32;
  const GLOBAL_PALETTE = 0x0C8A80;
  const LINK_AREAS = 0x2E42, LINK_NEXT = 0x2E72, LINK_NODES = 24, LINKED = [6, 7, 8, 9, 44, 45, 46, 47, 48, 49];
  const EDGE_DOOR = 16, EDGE_SITES = { '0 east': 0x318C, '0 west': 0x31A4, other: 0x31C4, 5: 0x31D8 };
  const WALL = 0x60, SPECIAL_DOOR = [4, 6], TRAVEL = 0x0D445D, TRAVEL_COUNT = 7, LAYER_LOAD = 2 * 0xE10;
  const isBuilding = k => k >= 21 && k < 44;

  // The unpacker $1610: u16 length - 1, then groups of 8 items led by a flag byte (MSB first).
  function unpack(d, a) {
    const n = D.u16(d, a) + 1, out = [];
    a += 2;
    let bits = 0, flags = 0;
    while (out.length < n) {
      if (!bits) { flags = d[a++]; bits = 8; }
      bits--;
      if (flags & 0x80) {
        const c = d[a++];
        if (c & 0x80) {
          const off = ((d[a++] << 3) | (c >> 4 & 7)) & 0x7FF;
          for (let i = (c & 15) + 3; i > 0; i--) out.push(off > 0 && off <= out.length ? out[out.length - off] : 0);
        } else {
          const v = d[a++];
          for (let i = (c & 0x7F) + 3; i > 0; i--) out.push(v);
        }
      } else out.push(d[a++]);
      flags = (flags << 1) & 0xFF;
    }
    return Uint8Array.from(out);
  }

  // Bytes the packed data at a takes in the ROM (the length word included).
  function packedSize(d, a) {
    const n = D.u16(d, a) + 1, start = a;
    let out = 0, bits = 0, flags = 0;
    a += 2;
    while (out < n) {
      if (!bits) { flags = d[a++]; bits = 8; }
      bits--;
      if (flags & 0x80) { const c = d[a++]; a++; out += c & 0x80 ? (c & 15) + 3 : (c & 0x7F) + 3; } else { a++; out++; }
      flags = (flags << 1) & 0xFF;
    }
    return a - start;
  }
  // The packer for the format of unpack (editor only, the game has none): an optimal parse in bits (literal 9, run or
  // copy 17), copies found through a hash chain of 3-byte prefixes. unpack(pack(x)) == x.
  const MAX_COPY = 18, MAX_RUN = 130, WINDOW = 0x7FF, CHAIN = 512;
  function pack(src) {
    const n = src.length, cost = new Float64Array(n + 1), how = new Int32Array(n), len = new Int32Array(n);
    // candidates: for each position the best copy (length, distance) found
    const head = new Int32Array(1 << 16).fill(-1), prev = new Int32Array(n).fill(-1), bestLen = new Int32Array(n), bestDist = new Int32Array(n);
    const hash = i => ((src[i] << 8) ^ (src[i + 1] << 4) ^ src[i + 2]) & 0xFFFF;
    for (let i = 0; i < n; i++) {
      if (i + 2 < n) {
        const hv = hash(i);
        let j = head[hv], tries = 0;
        while (j >= 0 && i - j <= WINDOW && tries++ < CHAIN) {
          let l = 0;
          while (l < MAX_COPY && i + l < n && src[j + l] === src[i + l]) l++;
          if (l > bestLen[i]) { bestLen[i] = l; bestDist[i] = i - j; if (l === MAX_COPY) break; }
          j = prev[j];
        }
        prev[i] = head[hv]; head[hv] = i;
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      cost[i] = 9 + cost[i + 1]; how[i] = 0; len[i] = 1;
      let r = 1;
      while (r < MAX_RUN && i + r < n && src[i + r] === src[i]) r++;
      for (let l = 3; l <= r; l++) if (17 + cost[i + l] < cost[i]) { cost[i] = 17 + cost[i + l]; how[i] = 1; len[i] = l; }
      for (let l = 3; l <= bestLen[i]; l++) if (17 + cost[i + l] < cost[i]) { cost[i] = 17 + cost[i + l]; how[i] = 2; len[i] = l; }
    }
    const out = [(n - 1) >> 8, (n - 1) & 0xFF];
    let flagAt = -1, bit = 0;
    for (let i = 0; i < n; i += len[i]) {
      if (!bit) { flagAt = out.length; out.push(0); bit = 8; }
      bit--;
      if (how[i] === 0) out.push(src[i]);
      else {
        out[flagAt] |= 1 << bit;
        if (how[i] === 1) out.push(len[i] - 3, src[i]);
        else { const dist = bestDist[i]; out.push(0x80 | (dist & 7) << 4 | (len[i] - 3), dist >> 3); }
      }
    }
    return Uint8Array.from(out);
  }

  // Collision rectangles [x1, x2, y1, y2, attribute] in pixels, ended by a negative word ($EE10).
  function rects(d, a) {
    const out = [];
    while (!(D.u16(d, a) & 0x8000) && out.length < 1000) {
      out.push([D.u16(d, a), D.u16(d, a + 2), D.u16(d, a + 4), D.u16(d, a + 6), d[a + 9]]);
      a += 10;
    }
    return out;
  }
  // The collision map the game builds from the rectangles (later ones overwrite earlier ones).
  function collision(rs) {
    const g = new Uint8Array(GRID * GRID);
    for (const [x1, x2, y1, y2, v] of rs) {
      let row = (y1 & ~0x1F) * 2 + (x1 >> 5), y = y1;
      for (;;) {
        let c = row, x = x1;
        for (;;) {
          if (c < g.length) g[c] = v;
          c++; x += CELL;
          if (x2 < x) break;
        }
        row += GRID; y += CELL;
        if (y2 < y) break;
      }
    }
    return g;
  }

  function area(d, k) {
    const h = D.u32(d, AREAS + 4 * k);
    const layer1 = D.u32(d, h + 0x14), blocksAddr = D.u32(d, h + 0x18), layer2 = D.u32(d, h + 0x1C);
    const stride = D.u16(d, h + 0x24), size = Math.abs(layer2 - layer1);
    const width = stride >> 1, height = Math.floor(size / stride);
    const cells = [layer1, layer2].map(a => Array.from({ length: width * height }, (_, i) => D.u16(d, a + 2 * i)));
    let blocks;
    if (blocksAddr & 1) blocks = unpack(d, blocksAddr - 1);
    else {
      let top = 0;                            // as far as the cells the game loads reach (see srmap.area)
      for (const c of cells) for (let i = 0; i < Math.min(c.length, LAYER_LOAD >> 1); i++) if (c[i] > top) top = c[i];
      blocks = d.slice(blocksAddr, blocksAddr + 32 * (top + 1));
    }
    const load = D.u32(d, h + 0x34), chunks = [];
    for (let a = load + 16; D.u32(d, a); a += 12) chunks.push([D.u32(d, a), D.u32(d, a + 4), D.u32(d, a + 8)]);
    const rs = rects(d, D.u32(d, h + 0x26)), table = D.u32(d, h + 0x4E);
    const doors = k < OUTDOOR && table ? Array.from(d.subarray(table, table + DOORS)) : [];
    const floors = [], info = D.u32(d, h + 0x58);
    if (isBuilding(k) && info) { const q = D.u32(d, info); for (let i = 0; i < D.u16(d, q); i++) floors.push(D.u16(d, q + 2 + 2 * i)); }
    return { id: k, floors, header: h, width, height, layers: [layer1, layer2], cells, blocksAddr, blocks, palette: D.u32(d, load + 4), chunks,
      collision: D.u32(d, h + 0x26), rects: rs, doors, doorTable: doors.length ? table : 0, music: D.u16(d, h + 0x40) };
  }

  // Door numbers in [low, high) that some rectangle of the area carries (walls excluded).
  function doorNumbers(a, low, high) {
    const s = new Set();
    for (const r of a.rects) { const t = r[4] & 0xE0, n = r[4] & 0x1F; if (t !== 0 && t !== WALL && n >= low && n < high) s.add(n); }
    return [...s].sort((x, y) => x - y);
  }
  // Every way from one area to another that the map code knows: [kind, from, door, to].
  function ways(d, areas) {
    const out = [], seen = new Set();
    const add = w => { const key = w.join(); if (!seen.has(key)) { seen.add(key); out.push(w); } };
    for (const a of areas) {
      const k = a.id;
      if (a.doors.length) for (const n of doorNumbers(a, 0, LINKED.includes(k) ? 8 : DOORS)) if (!(k === SPECIAL_DOOR[0] && n === SPECIAL_DOOR[1])) out.push(['door', k, n, a.doors[n]]);
      if (k < OUTDOOR && doorNumbers(a, EDGE_DOOR, EDGE_DOOR + 1).length)
        for (const name of k === 0 ? ['0 east', '0 west'] : k === 5 ? ['5'] : ['other']) out.push(['edge', k, EDGE_DOOR, D.u16(d, EDGE_SITES[name] + 2)]);
    }
    for (const w of out) seen.add(w.join());
    for (let node = 0; node < LINK_NODES; node++) {
      const k = D.u16(d, LINK_AREAS + 2 * node);
      for (const n of doorNumbers(areas[k], 8, 12)) {
        const target = d[LINK_NEXT + 4 * node + n - 8];
        if (target < LINK_NODES) add(['link', k, n, D.u16(d, LINK_AREAS + 2 * target)]);
      }
    }
    for (const a of areas) for (let i = 0; i + 1 < a.floors.length; i++) add(['floor', a.floors[i], 0, a.floors[i + 1]]);
    return out;
  }

  // The whole area as palette indices 0-63, 32 * width by 32 * height. layers: bit 0 = layer 1 (behind), bit 1 =
  // layer 2; tiles with priority cover the others, layer 2's priority bit is inverted by the drawing code.
  function pixels(d, a, layers) {
    if (layers === undefined) layers = 3;
    const vram = new Uint8Array(0x10000);
    for (const [src, dst, n] of a.chunks) vram.set(d.subarray(src, src + n), dst);
    const w = 32 * a.width, out = new Uint8Array(w * 32 * a.height);
    for (let high = 0; high < 2; high++) for (let layer = 0; layer < 2; layer++) {
      if (!(layers >> layer & 1)) continue;
      for (let cy = 0; cy < a.height; cy++) for (let cx = 0; cx < a.width; cx++) {
        const block = a.cells[layer][cy * a.width + cx];
        if (32 * block + 32 > a.blocks.length) continue;
        drawBlock(vram, a.blocks, block, layer, high, out, w, 32 * cx, 32 * cy);
      }
    }
    return out;
  }
  function drawBlock(vram, blocks, block, layer, high, out, w, left, top) {
    for (let t = 0; t < 16; t++) {
      const v = blocks[32 * block + 2 * t] << 8 | blocks[32 * block + 2 * t + 1];
      if (((v >> 15) ^ layer) !== high) continue;
      const tile = (v & 0x7FF) * 32, pal = (v >> 13 & 3) * 16, ox = left + 8 * (t % 4), oy = top + 8 * (t >> 2);
      for (let y = 0; y < 8; y++) {
        const row = tile + 4 * (v & 0x1000 ? 7 - y : y), at = (oy + y) * w + ox;
        for (let x = 0; x < 8; x++) {
          const sx = v & 0x800 ? 7 - x : x, b = vram[row + (sx >> 1)], c = sx & 1 ? b & 15 : b >> 4;
          if (c) out[at + x] = pal + c;
        }
      }
    }
  }
  // Sheet of the blocks `list`, `cols` per row, as palette indices (for the block picker).
  function blockSheet(d, a, list, cols) {
    const vram = new Uint8Array(0x10000);
    for (const [src, dst, n] of a.chunks) vram.set(d.subarray(src, src + n), dst);
    const w = 32 * cols, h = 32 * Math.ceil(list.length / cols), out = new Uint8Array(w * h);
    list.forEach((b, i) => { for (let high = 0; high < 2; high++) drawBlock(vram, a.blocks, b, 0, high, out, w, 32 * (i % cols), 32 * (i / cols | 0)); });
    return { pixels: out, width: w, height: h };
  }
  // 64 CRAM words: line 0 of the area, lines 1-3 shared by all maps.
  const palette = (d, a) => Array.from({ length: 64 }, (_, i) => D.u16(d, i < 16 ? a.palette + 2 * i : GLOBAL_PALETTE + 2 * (i - 16)));

  function parse(d) {
    const areas = Array.from({ length: N_AREAS }, (_, k) => area(d, k));
    return { areas, ways: ways(d, areas), travel: Array.from(d.subarray(TRAVEL, TRAVEL + TRAVEL_COUNT)) };
  }

  const api = { GLOBAL_PALETTE, N_AREAS, OUTDOOR, DOORS, GRID, CELL, LINKED, WALL, LAYER_LOAD, SPECIAL_DOOR, isBuilding, unpack, rects, collision, area,
    doorNumbers, ways, pixels, blockSheet, palette, parse, pack, packedSize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRMAP = api;
})(typeof self !== 'undefined' ? self : this);
