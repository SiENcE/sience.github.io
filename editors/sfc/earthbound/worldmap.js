// World map: connection graph of walkable regions linked by doors (port of tools/eb_world.py + a deterministic force layout,
// docs/formats/WORLDMAP.md). A region = 4-connected walkable 8 px cells of one tileset; an edge = a door from region to region.
(function (root) {
  'use strict';
  const M = typeof require !== 'undefined' ? require('./map.js') : root.EBM;
  const D = typeof require !== 'undefined' ? require('./doors.js') : root.EBD;
  const W = M.MAP_W * 4, H = M.MAP_H * 4, NEAR = 3;

  function cellGrids(map) {
    const coll = new Uint8Array(W * H), ts = new Uint8Array(W * H);
    for (let y = 0; y < M.MAP_H; y++) for (let x = 0; x < M.MAP_W; x++) {
      const Y = map.tilesetOfGroup(map.sectorAttr(x >> 3, y >> 2) >> 3); if (!Y) continue;
      const blk = map.collisionBlock(Y, map.metatile(x, y));
      for (let r = 0; r < 4; r++) { const o = (y * 4 + r) * W + x * 4; for (let c = 0; c < 4; c++) { coll[o + c] = blk[r * 4 + c]; ts[o + c] = Y; } }
    }
    return { coll, ts };
  }
  function regions(map) {
    const { coll, ts } = cellGrids(map), lab = new Int32Array(W * H).fill(-1), sizes = [], tilesets = [], boxes = [], q = new Int32Array(W * H);
    for (let s = 0; s < W * H; s++) {
      if (lab[s] >= 0 || !ts[s] || coll[s] & 0x80) continue;
      const n = sizes.length, t = ts[s]; let qh = 0, qt = 0, cnt = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
      lab[s] = n; q[qt++] = s;
      while (qh < qt) {
        const i = q[qh++], y = (i / W) | 0, x = i - y * W; cnt++;
        if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
        const nb = [[i + W, y + 1 < H], [i - W, y > 0], [i + 1, x + 1 < W], [i - 1, x > 0]];
        for (const [j, ok] of nb) if (ok && lab[j] < 0 && ts[j] === t && !(coll[j] & 0x80)) { lab[j] = n; q[qt++] = j; }
      }
      sizes.push(cnt); tilesets.push(t); boxes.push([x0, y0, x1, y1]);
    }
    return { lab, sizes, tilesets, boxes };
  }
  function near(lab, cx, cy) {
    for (let d = 0; d <= NEAR; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < W && y >= 0 && y < H && lab[y * W + x] >= 0) return lab[y * W + x];
    }
    return null;
  }
  // map = EbMap, doors = EbDoors (both on the same ROM bytes)
  function build(map, doors) {
    const R = regions(map), E = doors.entries(), edges = new Map(), unresolved = [];
    E.forEach((e, k) => {
      if (e.type !== 2) return;
      const d = doors.destination(e.arg), a = near(R.lab, e.cx, e.cy), b = near(R.lab, d.cx, d.cy);
      if (a === null || b === null) { unresolved.push(k); return; }
      const key = a + '>' + b; if (!edges.has(key)) edges.set(key, { src: a, dst: b, doors: [] }); edges.get(key).doors.push(k);
    });
    const es = [...edges.values()], set = new Set(); for (const e of es) { set.add(e.src); set.add(e.dst); }
    const nodes = [...set].sort((a, b) => a - b), pair = new Set(es.map((e) => e.src + '>' + e.dst));
    for (const e of es) e.twoWay = e.src !== e.dst && pair.has(e.dst + '>' + e.src);
    // connected groups (edges as undirected), biggest first
    const parent = new Map(nodes.map((a) => [a, a])), find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (const e of es) { const a = find(e.src), b = find(e.dst); if (a !== b) parent.set(a, b); }
    const groups = new Map(); for (const a of nodes) { const r = find(a); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(a); }
    const components = [...groups.values()].sort((a, b) => b.length - a.length || a[0] - b[0]);
    return { regions: R.sizes.length, lab: R.lab, sizes: R.sizes, tilesets: R.tilesets, boxes: R.boxes, nodes, edges: es, unresolved, components, entries: E };
  }
  // Deterministic force layout per connected group, groups packed below the biggest (same scheme as the Shadowrun editor).
  function layout(g, opts) {
    opts = opts || {}; const gap = opts.gap || 120, iters = opts.iters || 300, pos = new Map(), parts = [];
    for (const comp of g.components) {
      const n = comp.length, idx = new Map(comp.map((a, i) => [a, i])), side = Math.sqrt(n) * gap;
      const P = comp.map((a, i) => { const ang = i * 2.399963, r = gap * 0.5 * Math.sqrt(i + 1); return [r * Math.cos(ang), r * Math.sin(ang)]; });
      const E = g.edges.filter((e) => idx.has(e.src) && e.src !== e.dst).map((e) => [idx.get(e.src), idx.get(e.dst)]);
      const k = gap * 0.9; let t = side / 8;
      for (let it = 0; it < iters && n > 1; it++) {
        const Dx = new Float64Array(n), Dy = new Float64Array(n);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = Math.sqrt(dx * dx + dy * dy) || 0.01, f = (k * k) / d;
          Dx[i] += dx / d * f; Dy[i] += dy / d * f; Dx[j] -= dx / d * f; Dy[j] -= dy / d * f;
        }
        for (const [a, b] of E) {
          const dx = P[a][0] - P[b][0], dy = P[a][1] - P[b][1], d = Math.sqrt(dx * dx + dy * dy) || 0.01, f = (d * d) / k;
          Dx[a] -= dx / d * f; Dy[a] -= dy / d * f; Dx[b] += dx / d * f; Dy[b] += dy / d * f;
        }
        for (let i = 0; i < n; i++) { const d = Math.sqrt(Dx[i] * Dx[i] + Dy[i] * Dy[i]) || 0.01, m = Math.min(d, t); P[i][0] += Dx[i] / d * m; P[i][1] += Dy[i] / d * m; }
        t *= 0.985;
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      parts.push({ comp, P, x0, y0, w: x1 - x0 + gap, h: y1 - y0 + gap });
    }
    if (!parts.length) return { pos, width: 0, height: 0 };
    const place = (part, ox, oy) => part.comp.forEach((a, i) => pos.set(a, [part.P[i][0] - part.x0 + ox, part.P[i][1] - part.y0 + oy]));
    place(parts[0], 0, 0);
    const maxW = Math.max(parts[0].w, 4 * gap); let x = 0, y = parts[0].h + gap * 0.5, rowH = 0, Wd = parts[0].w;
    for (const part of parts.slice(1)) {
      if (x > 0 && x + part.w > maxW) { x = 0; y += rowH; rowH = 0; }
      place(part, x, y); x += part.w; rowH = Math.max(rowH, part.h); Wd = Math.max(Wd, x);
    }
    return { pos, width: Wd, height: y + rowH };
  }

  const api = { build, layout, regions, near, W, H };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBW = api;
})(typeof self !== 'undefined' ? self : this);
