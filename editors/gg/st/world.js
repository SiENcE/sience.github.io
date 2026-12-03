// Sylvan Tale world map: which areas lead where, and a geographic layout of the 125 areas.
// Pure functions (no DOM), used by app.js (World view, Info tab "Connections") and tools/test_world.js.
//
// Connections (docs/ARCHITECTURE.md 8B.4, docs/DESIGN.md 3.3):
//   exit    object types 1-4: edge exit zones (up / down / left / right); p2 = destination area, p3 = destination hero entry
//   door    type 6: door / entrance trigger, same parameters
//   warp    types 14, 37, 68: other warp objects, same parameters (handlers $220F / $1AF1 / $1CA3 reach the warp stores $225D / $1BBE / $1D08)
//   script  WARP / WARPWALK ops of the bank-7 event scripts (F6 / F4 area entry fade); the source areas are the areas of the objects
//           that start the script (records, scene objects) or a script that jumps to it
// Records of an event-flag (alternate) object list are marked `cond`. A destination entry that does not exist is `broken`.
(function (root) {
  'use strict';
  const EXIT_DIR = { 1: 'up', 2: 'down', 3: 'left', 4: 'right' };
  const KIND = t => EXIT_DIR[t] ? 'exit' : t === 6 ? 'door' : (t === 14 || t === 37 || t === 68) ? 'warp' : null;
  const WARP_TYPES = [1, 2, 3, 4, 6, 14, 37, 68];

  // areas[i] = { width, height, entries: [{x, y, dir}], main: listPtr, lists: { ptr: records[] } }  (the edited state)
  // scripts (optional) = { blocks: [{ addr, ops: [{ addr, op, args, jumps }] }], starters: { scriptAddr: [{ area, list, index, rec } | { scene, area, slot } | { code }] } }
  function collect(areas, scripts) {
    const edges = [];
    areas.forEach((A, a) => {
      for (const lp in A.lists) {
        const cond = +lp !== A.main;
        A.lists[lp].forEach((r, i) => {
          const kind = KIND(r.type); if (!kind) return;
          const T = areas[r.p2], ent = T && T.entries[r.p3];
          edges.push({ kind, type: r.type, dir: EXIT_DIR[r.type] || null, from: a, list: +lp, index: i, cond, active: !!r.pending, sx: r.x, sy: r.y,
            to: r.p2, entry: r.p3, tx: ent ? ent.x : null, ty: ent ? ent.y : null, broken: !ent });
        });
      }
    });
    if (scripts) {
      const { blocks, starters } = scripts, blockOf = {};
      blocks.forEach(b => b.ops.forEach(o => { blockOf[o.addr] = b.addr; }));
      // block -> blocks that jump into it (so a warp in a continuation block inherits the starters of the block it is reached from)
      const into = {};
      blocks.forEach(b => b.ops.forEach(o => (o.jumps || []).forEach(j => { const t = blockOf[j.to]; if (t !== undefined && t !== b.addr) (into[t] = into[t] || new Set()).add(b.addr); })));
      const sourcesOf = addr => {
        const seen = new Set([addr]), todo = [addr], out = [];
        while (todo.length) {
          const x = todo.pop();
          (starters[x] || []).forEach(s => { if (!s.code) out.push({ ...s, via: x }); else out.push({ code: s.code, via: x }); });
          (into[x] || []).forEach(y => { if (!seen.has(y)) { seen.add(y); todo.push(y); } });
        }
        return out;
      };
      blocks.forEach(b => b.ops.forEach(o => {
        if (o.op !== 'WARP' && o.op !== 'WARPWALK') return;
        const to = o.args.area, entry = o.args.entry, T = areas[to], ent = T && T.entries[entry];
        const src = sourcesOf(b.addr), keyed = new Set();
        src.forEach(s => {
          const from = s.code ? null : s.area, k = from + ':' + (s.rec ? s.list + '.' + s.index : s.scene ? 's' + s.slot : 'c');
          if (keyed.has(k)) return; keyed.add(k);
          const A = from === null ? null : areas[from];
          edges.push({ kind: 'script', type: null, dir: null, from, script: b.addr, op: o.addr, walk: o.op === 'WARPWALK',
            list: s.rec ? s.list : null, index: s.rec ? s.index : null, slot: s.scene ? s.slot : null, code: s.code || null,
            cond: false, active: true,
            sx: s.rec ? s.rec.x : A ? A.width * 8 : 0, sy: s.rec ? s.rec.y : A ? A.height * 8 : 0,
            to, entry, tx: ent ? ent.x : null, ty: ent ? ent.y : null, broken: !ent });
        });
        if (!src.length) edges.push({ kind: 'script', type: null, from: null, script: b.addr, op: o.addr, walk: o.op === 'WARPWALK', orphan: true, cond: false, active: true,
          sx: 0, sy: 0, to, entry, tx: ent ? ent.x : null, ty: ent ? ent.y : null, broken: !ent });
      }));
    }
    return edges;
  }

  // where the other map goes when the map of one end of exit `e` sits at p: aIsFrom = that map is e.from (the exit's own map), else e.to
  function placeOf(areas, e, aIsFrom, p) {
    const fw = areas[e.from].width * 16, fh = areas[e.from].height * 16, tw = areas[e.to].width * 16, th = areas[e.to].height * 16;
    const o = aIsFrom ? { up: [e.sx - e.tx, -th], down: [e.sx - e.tx, fh], left: [-tw, e.sy - e.ty], right: [fw, e.sy - e.ty] }[e.dir]
      : { up: [e.tx - e.sx, th], down: [e.tx - e.sx, -fh], left: [tw, e.ty - e.sy], right: [-fw, e.ty - e.sy] }[e.dir];
    return { x: p.x + o[0], y: p.y + o[1] };
  }
  // exits drawn as a shared border: both maps in the same region and the destination exactly where the exit puts it (recomputed after every edit,
  // edge indices change when objects are added or removed)
  function adjacency(areas, edges, pos) {
    const out = new Set();
    edges.forEach((e, i) => {
      if (e.kind !== 'exit' || e.broken || e.from === null || e.from === e.to) return;
      const a = pos[e.from], b = pos[e.to]; if (!a || !b || a.region !== b.region) return;
      const p = placeOf(areas, e, true, a); if (p.x === b.x && p.y === b.y) out.add(i);
    });
    return out;
  }

  // Geographic layout: areas joined by edge exits (types 1-4, main lists) are stitched together, the destination placed against the side the exit
  // leads to and shifted so the exit position lines up with the destination entry. A placement that would overlap an already placed map is refused
  // (the link is then drawn as an arrow). Each connected group is a "region"; regions are packed in rows, biggest first.
  // Returns { pos: [{ x, y, w, h, region }], regions: [{ id, areas, x, y, w, h }], adjacent: Set of edge indices drawn as a shared border }.
  function layout(areas, edges, opts) {
    opts = opts || {};
    const N = areas.length, pos = new Array(N).fill(null), GAP = opts.gap || 48;
    const size = a => [areas[a].width * 16, areas[a].height * 16];
    // only true screen-edge transitions are stitched: the exit sits at the side of its map it leads to, and the destination entry near the opposite side
    // (an exit at the edge of a small house map that leads into the middle of the overworld is drawn as an arrow instead)
    const SRC_TOL = opts.srcTol || 32, DST_TOL = opts.dstTol || 96;
    const edgeLike = e => {
      const [fw, fh] = size(e.from), [tw, th] = size(e.to);
      const sd = { up: e.sy, down: fh - e.sy, left: e.sx, right: fw - e.sx }[e.dir], td = { up: th - e.ty, down: e.ty, left: tw - e.tx, right: e.tx }[e.dir];
      return sd <= SRC_TOL && td <= DST_TOL;
    };
    const ex = edges.map((e, i) => ({ e, i })).filter(({ e }) => e.kind === 'exit' && !e.cond && !e.broken && e.from !== null && e.from !== e.to && edgeLike(e));
    const byArea = {}; ex.forEach(x => { (byArea[x.e.from] = byArea[x.e.from] || []).push(x); (byArea[x.e.to] = byArea[x.e.to] || []).push(x); });
    const place = (e, aIsFrom, p) => placeOf(areas, e, aIsFrom, p);
    const overlaps = (r, members) => members.some(m => { const q = pos[m]; return r.x < q.x + q.w - 8 && q.x < r.x + r.w - 8 && r.y < q.y + q.h - 8 && q.y < r.y + r.h - 8; });
    const regions = [], adjacent = new Set();
    for (let s = 0; s < N; s++) {
      if (pos[s]) continue;
      const id = regions.length, members = [s], [w0, h0] = size(s); pos[s] = { x: 0, y: 0, w: w0, h: h0, region: id };
      const queue = [s];
      while (queue.length) {
        const a = queue.shift();
        // deterministic order: edges by index
        for (const { e, i } of (byArea[a] || []).slice().sort((p, q) => p.i - q.i)) {
          const aIsFrom = e.from === a, b = aIsFrom ? e.to : e.from;
          const p = place(e, aIsFrom, pos[a]), [w, h] = size(b), r = { x: p.x, y: p.y, w, h };
          if (pos[b]) { if (pos[b].region === id && pos[b].x === r.x && pos[b].y === r.y) adjacent.add(i); continue; }
          if (overlaps(r, members)) continue;
          pos[b] = { ...r, region: id }; members.push(b); queue.push(b); adjacent.add(i);
        }
      }
      // normalise the region to (0,0)
      const x0 = Math.min(...members.map(m => pos[m].x)), y0 = Math.min(...members.map(m => pos[m].y));
      members.forEach(m => { pos[m].x -= x0; pos[m].y -= y0; });
      const w = Math.max(...members.map(m => pos[m].x + pos[m].w)), h = Math.max(...members.map(m => pos[m].y + pos[m].h));
      regions.push({ id, areas: members.sort((p, q) => p - q), x: 0, y: 0, w, h });
    }
    // a second pass: an adjacency that was refused for one direction may still hold when both maps ended in the same region
    adjacency(areas, edges, pos).forEach(i => adjacent.add(i));
    // links between regions (every connection that is not a shared border), weighted by count
    const link = {};
    edges.forEach((e, i) => {
      if (e.from === null || e.broken || adjacent.has(i)) return;
      const a = pos[e.from].region, b = pos[e.to].region; if (a === b) return;
      const k = Math.min(a, b) + ':' + Math.max(a, b); link[k] = (link[k] || 0) + 1;
    });
    // start: regions in breadth-first order from the region of area 0 (over the links), packed in rows
    const nb = {}; for (const k in link) { const [a, b] = k.split(':').map(Number); (nb[a] = nb[a] || []).push(b); (nb[b] = nb[b] || []).push(a); }
    const order = [], seen = new Set();
    const bySize = regions.slice().sort((p, q) => q.areas.length - p.areas.length || p.areas[0] - q.areas[0]).map(R => R.id);
    for (const s of [pos[0].region, ...bySize]) {
      if (seen.has(s)) continue; seen.add(s); const q = [s];
      while (q.length) { const r = q.shift(); order.push(regions[r]); (nb[r] || []).slice().sort((p, q2) => p - q2).forEach(t => { if (!seen.has(t)) { seen.add(t); q.push(t); } }); }
    }
    const ROW = opts.rowWidth || Math.sqrt(regions.reduce((t, R) => t + (R.w + GAP) * (R.h + GAP), 0)) * 1.3;
    let x = 0, y = 0, rowH = 0;
    order.forEach(R => {
      if (x > 0 && x + R.w > ROW) { x = 0; y += rowH + GAP; rowH = 0; }
      R.x = x; R.y = y; x += R.w + GAP; rowH = Math.max(rowH, R.h);
    });
    if (opts.arrange !== 'rows') arrange(regions, link, GAP, opts.iterations || 400);
    regions.forEach(R => R.areas.forEach(m => { pos[m].x += R.x; pos[m].y += R.y; }));
    return { pos, regions, adjacent };
  }

  // Force-directed refinement of the region positions (rigid rectangles): linked regions attract, overlapping ones are pushed apart along the
  // axis of least overlap; a final pass removes every remaining overlap. Deterministic (no randomness), so the map looks the same every time.
  function arrange(regions, link, GAP, iters) {
    const R = regions, n = R.length, pairs = Object.entries(link).map(([k, w]) => { const [a, b] = k.split(':').map(Number); return [a, b, w]; });
    const cx = i => R[i].x + R[i].w / 2, cy = i => R[i].y + R[i].h / 2;
    const separate = (strength) => {
      let moved = false;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const A = R[i], B = R[j];
        const ox = Math.min(A.x + A.w + GAP, B.x + B.w + GAP) - Math.max(A.x, B.x), oy = Math.min(A.y + A.h + GAP, B.y + B.h + GAP) - Math.max(A.y, B.y);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox < oy) { const d = ox * strength / 2 * (cx(i) < cx(j) ? -1 : 1); A.x += d; B.x -= d; }
        else { const d = oy * strength / 2 * (cy(i) < cy(j) ? -1 : 1); A.y += d; B.y -= d; }
      }
      return moved;
    };
    for (let it = 0; it < iters; it++) {
      const t = 1 - it / iters, fx = new Array(n).fill(0), fy = new Array(n).fill(0);
      pairs.forEach(([a, b, w]) => {
        const dx = cx(b) - cx(a), dy = cy(b) - cy(a), d = Math.hypot(dx, dy) || 1;
        const rest = (Math.max(R[a].w, R[a].h) + Math.max(R[b].w, R[b].h)) / 2 + GAP, f = Math.min(1, 0.02 * Math.sqrt(w)) * (d - rest);
        if (f <= 0) return;
        fx[a] += dx / d * f; fy[a] += dy / d * f; fx[b] -= dx / d * f; fy[b] -= dy / d * f;
      });
      // weak gravity towards the common centre keeps unlinked regions from drifting away
      const mx = R.reduce((t, r, i) => t + cx(i), 0) / n, my = R.reduce((t, r, i) => t + cy(i), 0) / n;
      for (let i = 0; i < n; i++) { fx[i] += (mx - cx(i)) * 0.01; fy[i] += (my - cy(i)) * 0.01; }
      for (let i = 0; i < n; i++) { const s = 1 / Math.sqrt(R[i].areas.length); R[i].x += fx[i] * t * s; R[i].y += fy[i] * t * s; }
      separate(0.5);
    }
    for (let k = 0; k < 2000 && separate(1); k++);
    // integer coordinates, top-left at (0,0)
    const x0 = Math.min(...R.map(r => r.x)), y0 = Math.min(...R.map(r => r.y));
    R.forEach(r => { r.x = Math.round(r.x - x0); r.y = Math.round(r.y - y0); });
    for (let k = 0; k < 200 && separate(1); k++) R.forEach(r => { r.x = Math.round(r.x); r.y = Math.round(r.y); });
    const x1 = Math.min(...R.map(r => r.x)), y1 = Math.min(...R.map(r => r.y));
    R.forEach(r => { r.x -= x1; r.y -= y1; });
  }

  // areas reachable from `start` over the given edges (null source = game code: those destinations are treated as reachable from the start too)
  function reachable(edges, start, N) {
    const out = {}; edges.forEach(e => { const k = e.from === null ? 'code' : e.from; (out[k] = out[k] || []).push(e.to); });
    const seen = new Set([start]), todo = [start, ...(out.code || [])];
    (out.code || []).forEach(t => seen.add(t));
    while (todo.length) { const a = todo.pop(); (out[a] || []).forEach(t => { if (t < N && !seen.has(t)) { seen.add(t); todo.push(t); } }); }
    return seen;
  }

  const api = { EXIT_DIR, WARP_TYPES, KIND, collect, layout, adjacency, placeOf, reachable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLW = api;
})(typeof self !== 'undefined' ? self : this);
