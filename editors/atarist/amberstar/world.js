// World tab (ASW).
//  - Lyramion: the 64 wilderness maps (MAP_DATA 1..64, 8×8 sub-maps of 50×50, sub-map = World_Y*8 + World_X + 1,
//    MAP/2DWILD.S) drawn as one map. Far out it uses the colours of the game's own minimap (MAGIC.S, Minimap: 2×2 pixels
//    per cell, the underlay's Map_icon_color, the overlay's colour on the diagonal); close up the icons.
//  - Connections: a graph of how all maps connect (map exits, travel exits, teleporters, wind gates, trap doors; door
//    exits that run a map exit after opening count on their cells). The 64 wilderness maps are one node, "Lyramion".
// The model functions work in node (tools/test_world.js); init(ui) builds the tab in the browser.
(function (root) {
  'use strict';
  const F = root.ASF || (typeof require === 'function' ? require('./formats.js') : null);
  const WORLD = 8, SUB = 50, SIZE = WORLD * SUB, LYRAMION = 0;
  const KIND = { 1: 'exit', 21: 'travel', 6: 'teleport', 7: 'windgate', 5: 'trapdoor' };
  const ORDER = ['exit', 'travel', 'teleport', 'windgate', 'trapdoor'];
  const STYLE = {
    exit: { colour: '#38e070', dash: [], label: 'map exit' },
    travel: { colour: '#58a6ff', dash: [], label: 'travel exit' },
    teleport: { colour: '#ff4fd8', dash: [7, 5], label: 'teleporter' },
    windgate: { colour: '#ffd23c', dash: [7, 5], label: 'wind gate' },
    trapdoor: { colour: '#ff8040', dash: [3, 3], label: 'trap door' },
  };
  const isWild = (nr, m) => nr >= 1 && nr <= WORLD * WORLD && !!m && !m.is3d && !!(m.special & 0x20);
  const origin = nr => [((nr - 1) % WORLD) * SUB, Math.floor((nr - 1) / WORLD) * SUB];
  // world cell (1-based) -> sub-map number and the cell in it
  const subOf = (x, y) => ({ nr: Math.floor((y - 1) / SUB) * WORLD + Math.floor((x - 1) / SUB) + 1, x: (x - 1) % SUB + 1, y: (y - 1) % SUB + 1 });

  // ------------------------------------------------------------------------------------------ model
  // every way out of every map: [{kind, from, x, y, ev, to, tx, ty, dir}] (dir null = kept); maps[i] = parsed map i+1
  function connections(maps) {
    const out = [];
    maps.forEach((m, i) => {
      if (!m) return;
      const from = i + 1, cells = new Map();
      m.layers.event.forEach((n, k) => { if (n) { if (!cells.has(n)) cells.set(n, []); cells.get(n).push([k % m.w + 1, Math.floor(k / m.w) + 1]); } });
      m.events.forEach((e, j) => {
        const kind = KIND[e.type];
        if (!kind || e.w6 < 1 || e.w6 > maps.length || e.w6 === from) return;
        let at = cells.get(j + 1) || [];
        m.events.forEach((d, q) => { if (d.type === 20 && d.b4 === j + 1) at = at.concat(cells.get(q + 1) || []); });   // Do_extra_event
        for (const [x, y] of at) out.push({ kind, from, x, y, ev: j + 1, to: e.w6, tx: e.b1, ty: e.b2, dir: kind === 'trapdoor' || e.b3 > 3 ? null : e.b3 });
      });
    });
    return out;
  }
  // graph: nodes = Lyramion (0) + every other map; an edge per pair of nodes, with the connections each way
  function graph(maps, conns) {
    const node = nr => (isWild(nr, maps[nr - 1]) ? LYRAMION : nr);
    const nodes = [LYRAMION];
    maps.forEach((m, i) => { if (m && !isWild(i + 1, m)) nodes.push(i + 1); });
    const pairs = new Map();
    for (const c of conns) {
      const a = node(c.from), b = node(c.to);
      if (a === b) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b), k = lo + '|' + hi;
      if (!pairs.has(k)) pairs.set(k, { from: lo, to: hi, ab: [], ba: [] });
      const p = pairs.get(k); (a === lo ? p.ab : p.ba).push(c);
    }
    const edges = [...pairs.values()].map(p => {
      const kinds = new Set(p.ab.concat(p.ba).map(c => c.kind));
      return Object.assign(p, { kinds, kind: ORDER.find(k => kinds.has(k)), both: p.ab.length > 0 && p.ba.length > 0 });
    });
    return { nodes, edges, node };
  }
  // push overlapping boxes apart
  function separate(P, NW, NH) {
    const W = NW + 14, H = NH + 14;
    for (let it = 0; it < 200; it++) {
      let moved = false;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], ox = W - Math.abs(dx), oy = H - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox / W < oy / H) { const s = (ox / 2 + 0.5) * (dx < 0 ? -1 : 1); P[i][0] -= s; P[j][0] += s; }
        else { const s = (oy / 2 + 0.5) * (dy < 0 ? -1 : 1); P[i][1] -= s; P[j][1] += s; }
      }
      if (!moved) break;
    }
  }
  // deterministic force layout (Fruchterman-Reingold per connected group, the groups packed below the biggest one)
  function layout(nodes, edges, gap, NW, NH) {
    const parent = new Map(nodes.map(a => [a, a]));
    const find = a => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (const e of edges) parent.set(find(e.from), find(e.to));
    const groups = new Map();
    for (const a of nodes) { const k = find(a); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
    const parts = [...groups.values()].sort((a, b) => b.length - a.length || a[0] - b[0]).map(group => {
      const idx = new Map(group.map((a, i) => [a, i])), n = group.length;
      const P = group.map((a, i) => { const t = i * 2.399963, r = gap * 0.5 * Math.sqrt(i + 1); return [r * Math.cos(t), r * Math.sin(t)]; });
      const E = edges.filter(e => idx.has(e.from)).map(e => [idx.get(e.from), idx.get(e.to)]);
      const k = gap * 0.9;
      let t = Math.sqrt(n) * gap / 8;
      for (let it = 0; it < 400 && n > 1; it++) {
        const Fo = P.map(() => [0, 0]);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = Math.sqrt(dx * dx + dy * dy) || 0.1, f = k * k / d / d;
          Fo[i][0] += dx * f; Fo[i][1] += dy * f; Fo[j][0] -= dx * f; Fo[j][1] -= dy * f;
        }
        for (const [a, b] of E) {
          const dx = P[a][0] - P[b][0], dy = P[a][1] - P[b][1], d = Math.sqrt(dx * dx + dy * dy) || 0.1, f = d / k;
          Fo[a][0] -= dx * f; Fo[a][1] -= dy * f; Fo[b][0] += dx * f; Fo[b][1] += dy * f;
        }
        const cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n;
        for (let i = 0; i < n; i++) { Fo[i][0] += (cx - P[i][0]) * 0.25; Fo[i][1] += (cy - P[i][1]) * 0.45; }
        for (let i = 0; i < n; i++) { const d = Math.hypot(Fo[i][0], Fo[i][1]) || 0.1, s = Math.min(d, t); P[i][0] += Fo[i][0] / d * s; P[i][1] += Fo[i][1] / d * s; }
        t *= 0.987;
      }
      separate(P, NW, NH);
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
      return { group, P, x0, y0, w: Math.max(...xs) - x0 + gap, h: Math.max(...ys) - y0 + gap * 0.8 };
    });
    const pos = new Map();
    const place = (part, ox, oy) => part.group.forEach((a, i) => pos.set(a, [part.P[i][0] - part.x0 + ox + NW / 2, part.P[i][1] - part.y0 + oy + NH / 2]));
    place(parts[0], 0, 0);
    const widest = Math.max(parts[0].w, 5 * gap);
    let x = 0, y = parts[0].h, row = 0, width = parts[0].w;
    for (const part of parts.slice(1)) {
      if (x > 0 && x + part.w > widest) { x = 0; y += row; row = 0; }
      place(part, x, y);
      x += part.w; row = Math.max(row, part.h); width = Math.max(width, x);
    }
    return { pos, width, height: y + row };
  }
  // minimap pixels of map m into rgba (stride in pixels) at ox,oy: 2×2 per cell like the game's map view.
  // 2D: colours = Map_icon_color of the icon set, pal = its palette; 3D: colours = null (Lab_IC), pal = COL_PALL palette
  function paintMinimap(rgba, stride, ox, oy, m, pal, colours) {
    const put = (x, y, c) => { const p = pal[c] || [0, 0, 0], o = 4 * ((oy + y) * stride + ox + x); rgba[o] = p[0]; rgba[o + 1] = p[1]; rgba[o + 2] = p[2]; rgba[o + 3] = 255; };
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const i = y * m.w + x;
      if (m.is3d) { const v = m.layers.map[i], c = v ? m.labIc[v - 1] & 15 : 0; put(2 * x, 2 * y, c); put(2 * x + 1, 2 * y, c); put(2 * x, 2 * y + 1, c); put(2 * x + 1, 2 * y + 1, c); continue; }
      const u = m.layers.underlay[i], o = m.layers.overlay[i], cu = u ? colours[u - 1] & 15 : 0;
      put(2 * x, 2 * y, cu); put(2 * x + 1, 2 * y, cu); put(2 * x, 2 * y + 1, cu); put(2 * x + 1, 2 * y + 1, cu);
      if (o) { const co = colours[o - 1] & 15; put(2 * x, 2 * y, co); put(2 * x + 1, 2 * y + 1, co); }   // Set2_minimap_element
    }
  }
  function minimap(m, pal, colours) {
    const w = 2 * m.w, hh = 2 * m.h, rgba = new Uint8ClampedArray(4 * w * hh);
    paintMinimap(rgba, w, 0, 0, m, pal, colours);
    return { w, h: hh, rgba };
  }
  // all of Lyramion: 800×800 pixels (2 per cell); set = parsed ICON_DAT 1
  function lyramion(maps, set) {
    const w = 2 * SIZE, rgba = new Uint8ClampedArray(4 * w * w);
    for (let nr = 1; nr <= WORLD * WORLD; nr++) {
      const m = maps[nr - 1]; if (!isWild(nr, m)) continue;
      const [x, y] = origin(nr); paintMinimap(rgba, w, 2 * x, 2 * y, m, set.palette, set.mapColour);
    }
    return { w, h: w, rgba };
  }
  // names on the world map: the ways out of the wilderness, cells next to each other with the same target as one place
  function places(maps, conns) {
    const out = [];
    for (const c of conns) {
      if (!isWild(c.from, maps[c.from - 1])) continue;
      const [ox, oy] = origin(c.from), x = ox + c.x, y = oy + c.y;
      const p = out.find(q => q.to === c.to && q.cells.some(([a, b]) => Math.abs(a - x) <= 3 && Math.abs(b - y) <= 3));
      if (p) p.cells.push([x, y]); else out.push({ to: c.to, kind: c.kind, x, y, cells: [[x, y]], c });
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------ UI
  const NW = 120, NH = 84;
  function init(ui) {
    const { h, tx, st, status } = ui, $ = id => document.getElementById(id);
    st.world = st.world || { mode: 'lyramion', lv: { s: null, x: 0, y: 0 }, gv: { s: null, x: 0, y: 0 }, cell: null, sel: null,
      show: { exit: true, travel: true, teleport: true, windgate: true, trapdoor: true }, only: false, thumbs: true, grid: true, names: true };
    let C = null, hover = null, drag = null, queue = [], timer = 0;
    // everything derived from the game files; dropped after every edit
    function model() {
      if (C) return C;
      const maps = [];
      for (let i = 1; i <= ui.nSubs('MAP_DATA.AMB'); i++) { try { maps.push(F.parseMap(ui.sub('MAP_DATA.AMB', i))); } catch (e) { maps.push(null); } }
      const conns = connections(maps), g = graph(maps, conns), key = g.edges.map(e => e.from + '-' + e.to).join(',') + '/' + g.nodes.join(',');
      C = { maps, conns, g, places: places(maps, conns), thumbs: new Map(), lay: lastLay && lastLay.key === key ? lastLay : null, key };
      return C;
    }
    let lastLay = null;
    const lay = () => { const c = model(); if (!c.lay) { c.lay = Object.assign(layout(c.g.nodes, c.g.edges, 170, NW, NH), { key: c.key }); lastLay = c.lay; } return c.lay; };
    const canvasOfRgba = r => { const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const g = c.getContext('2d'), img = g.createImageData(r.w, r.h); img.data.set(r.rgba); g.putImageData(img, 0, 0); return c; };
    function overview() {
      const c = model();
      if (c.overview === undefined) { const set = ui.iconSet(1); c.overview = set ? canvasOfRgba(lyramion(c.maps, set)) : null; }
      return c.overview;
    }
    const nodeName = k => (k === LYRAMION ? 'Lyramion' : k + ' ' + ((model().maps[k - 1] || {}).headline || '?'));
    // where a way leads: a map, or a cell of Lyramion
    const wayName = c => (isWild(c.to, model().maps[c.to - 1]) ? tx(STYLE[c.kind].label) + ' → Lyramion ' + (origin(c.to)[0] + c.tx) + ',' + (origin(c.to)[1] + c.ty) : nodeName(c.to));
    const V = () => (st.world.mode === 'graph' ? st.world.gv : st.world.lv);
    const cv = () => $('worldCv');

    // ---- thumbnails of the graph (built a few at a time)
    function thumb(k) {
      const c = model();
      if (c.thumbs.has(k)) return c.thumbs.get(k);
      if (!queue.includes(k)) queue.push(k);
      if (!timer) timer = setTimeout(work, 0);
      return null;
    }
    function work() {
      timer = 0;
      const t0 = performance.now(), c = model();
      while (queue.length && performance.now() - t0 < 50) {
        const k = queue.shift(); let src = null;
        try {
          if (k === LYRAMION) src = overview();
          else {
            const m = c.maps[k - 1];
            if (m && m.is3d) { const pal = ui.labPalette(m); if (pal) src = canvasOfRgba(minimap(m, pal, null)); }
            else if (m) { const set = ui.iconSet(m.fileNr); if (set) src = canvasOfRgba(minimap(m, set.palette, set.mapColour)); }
          }
        } catch (e) { src = null; }
        let small = null;
        if (src) {
          small = document.createElement('canvas'); small.width = NW * 2; small.height = NH * 2;
          const g = small.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, small.width, small.height);
          const s = Math.min(small.width / src.width, small.height / src.height), w = src.width * s, hh = src.height * s;
          g.imageSmoothingEnabled = s < 1; g.drawImage(src, (small.width - w) / 2, (small.height - hh) / 2, w, hh);
        }
        c.thumbs.set(k, small);
      }
      draw();
      if (queue.length) timer = setTimeout(work, 0);
    }

    // ---- view
    function fit() {
      const c = cv(), v = V();
      if (st.world.mode === 'graph') {
        const L = lay(); v.s = Math.min((c.width - 30) / L.width, (c.height - 30) / L.height, 1.2);
        v.x = (c.width - L.width * v.s) / 2; v.y = 15;
      } else {
        v.s = Math.min((c.width - 20) / SIZE, (c.height - 20) / SIZE); v.x = (c.width - SIZE * v.s) / 2; v.y = (c.height - SIZE * v.s) / 2;
      }
    }
    function centre(wx, wy, s) {
      const c = cv(), v = V(); if (s) v.s = s;
      v.x = c.width / 2 - wx * v.s; v.y = c.height / 2 - wy * v.s;
    }
    function draw() {
      const c = cv(); if (!c || st.tab !== 'world' || !st.E) return;
      if (st.world.mode === 'graph') drawGraph(c); else drawWorld(c);
    }
    function drawWorld(c) {
      const g = c.getContext('2d'), v = st.world.lv, s = v.s, M = model();
      g.fillStyle = '#0c1211'; g.fillRect(0, 0, c.width, c.height);
      if (s >= 8) {      // close up: the icons of the visible cells
        const x0 = Math.max(1, Math.floor(-v.x / s) + 1), y0 = Math.max(1, Math.floor(-v.y / s) + 1);
        const x1 = Math.min(SIZE, Math.ceil((c.width - v.x) / s)), y1 = Math.min(SIZE, Math.ceil((c.height - v.y) / s));
        g.imageSmoothingEnabled = false;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const q = subOf(x, y), m = M.maps[q.nr - 1]; if (!isWild(q.nr, m)) continue;
          const i = (q.y - 1) * SUB + q.x - 1, px = v.x + (x - 1) * s, py = v.y + (y - 1) * s;
          const u = ui.icon(m.fileNr, m.layers.underlay[i], false); if (u) g.drawImage(u, px, py, s + 0.5, s + 0.5);
          const o = m.layers.overlay[i] && ui.icon(m.fileNr, m.layers.overlay[i], true); if (o) g.drawImage(o, px, py, s + 0.5, s + 0.5);
        }
      } else {
        const ov = overview();
        if (ov) { g.imageSmoothingEnabled = s < 2; g.drawImage(ov, v.x, v.y, SIZE * s, SIZE * s); }
      }
      if (st.world.grid) {
        g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.font = 'bold 12px system-ui';
        for (let k = 0; k <= WORLD; k++) {
          g.beginPath(); g.moveTo(v.x + k * SUB * s, v.y); g.lineTo(v.x + k * SUB * s, v.y + SIZE * s); g.stroke();
          g.beginPath(); g.moveTo(v.x, v.y + k * SUB * s); g.lineTo(v.x + SIZE * s, v.y + k * SUB * s); g.stroke();
        }
        if (SUB * s > 40) for (let nr = 1; nr <= WORLD * WORLD; nr++) {
          const [ox, oy] = origin(nr); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(v.x + ox * s + 2, v.y + oy * s + 2, 24, 15);
          g.fillStyle = '#fff'; g.fillText(String(nr), v.x + ox * s + 5, v.y + oy * s + 14);
        }
      }
      // ways out of the wilderness
      const sel = st.world.cell;
      for (const p of M.places) {
        if (!st.world.show[p.kind]) continue;
        g.strokeStyle = STYLE[p.kind].colour; g.lineWidth = 2;
        for (const [x, y] of p.cells) { const r = Math.max(3, s * 0.6); g.strokeRect(v.x + (x - 0.5) * s - r, v.y + (y - 0.5) * s - r, 2 * r, 2 * r); }
        if (st.world.names && s >= 1.2) {
          const label = wayName(p.c), lx = v.x + (p.x - 0.5) * s + Math.max(5, s), ly = v.y + (p.y - 0.5) * s - Math.max(5, s);
          g.font = 'bold 11px system-ui'; const w = g.measureText(label).width;
          g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(lx - 2, ly - 11, w + 4, 14);
          g.fillStyle = STYLE[p.kind].colour; g.fillText(label, lx, ly);
        }
      }
      // where the party starts
      const pt = ui.party();
      if (pt) {
        const nr = pt[26] << 8 | pt[27];
        if (isWild(nr, M.maps[nr - 1])) { const [ox, oy] = origin(nr), x = v.x + (ox + pt[4] - 0.5) * s, y = v.y + (oy + pt[5] - 0.5) * s, r = Math.max(5, s * 0.8);
          g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); }
      }
      if (sel) { g.strokeStyle = '#ff0'; g.lineWidth = 2; const r = Math.max(4, s * 0.5 + 2); g.strokeRect(v.x + (sel[0] - 0.5) * s - r, v.y + (sel[1] - 0.5) * s - r, 2 * r, 2 * r); }
    }
    const toScreen = p => { const v = st.world.gv; return [p[0] * v.s + v.x, p[1] * v.s + v.y]; };
    function drawGraph(c) {
      const g = c.getContext('2d'), v = st.world.gv, M = model(), L = lay(), hi = st.world.sel !== null ? st.world.sel : hover;
      g.fillStyle = '#0c1211'; g.fillRect(0, 0, c.width, c.height);
      const w = NW * v.s, hh = NH * v.s;
      for (const e of M.g.edges) {
        if (!ORDER.some(k => e.kinds.has(k) && st.world.show[k])) continue;
        const on = hi !== null && (e.from === hi || e.to === hi);
        if (st.world.only && !on) continue;
        const a = toScreen(L.pos.get(e.from)), b = toScreen(L.pos.get(e.to)), sy = STYLE[e.kind];
        g.strokeStyle = sy.colour; g.fillStyle = sy.colour; g.setLineDash(sy.dash);
        g.globalAlpha = hi === null ? 0.55 : on ? 1 : 0.1; g.lineWidth = on ? 2.5 : 1.2;
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        if (!e.both) {     // one way only: arrow head at the target
          const [p, q] = e.ab.length ? [a, b] : [b, a], dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
          const tx_ = Math.abs(ux) * hh > Math.abs(uy) * w ? w / 2 / Math.abs(ux) : hh / 2 / Math.abs(uy || 1e-9), hx = q[0] - ux * tx_, hy = q[1] - uy * tx_, z = 8;
          g.setLineDash([]); g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - ux * z + uy * z * 0.6, hy - uy * z - ux * z * 0.6); g.lineTo(hx - ux * z - uy * z * 0.6, hy - uy * z + ux * z * 0.6); g.fill();
        }
      }
      g.setLineDash([]); g.globalAlpha = 1;
      for (const k of M.g.nodes) {
        const p = toScreen(L.pos.get(k)), left = p[0] - w / 2, top = p[1] - hh / 2;
        if (left > c.width || top > c.height || left + w < 0 || top + hh < 0) continue;
        const th = st.world.thumbs && w > 12 ? thumb(k) : null;
        if (th) g.drawImage(th, left, top, w, hh); else { g.fillStyle = k === LYRAMION ? '#1c3a24' : '#233330'; g.fillRect(left, top, w, hh); }
        g.lineWidth = k === st.world.sel ? 3 : 1; g.strokeStyle = k === st.world.sel ? '#7ff' : k === hover ? '#fff' : '#4d6862';
        g.strokeRect(left, top, w, hh);
        if (w > 24) {
          const name = nodeName(k), room = Math.floor(w / 7) - 1, label = name.length > room ? name.slice(0, Math.max(2, room - 1)) + '…' : name;
          g.font = 'bold ' + Math.max(10, Math.min(15, w / 7)) + 'px system-ui';
          g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(left + 1, top + 1, g.measureText(label).width + 6, Math.max(12, Math.min(17, w / 6)));
          g.fillStyle = '#ffd23c'; g.fillText(label, left + 4, top + Math.max(11, Math.min(14, w / 7)));
        }
      }
    }
    function nodeAt(ev) {
      const r = cv().getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, v = st.world.gv, w = NW * v.s, hh = NH * v.s, L = lay();
      let found = null;
      for (const k of model().g.nodes) { const p = toScreen(L.pos.get(k)); if (Math.abs(mx - p[0]) <= w / 2 && Math.abs(my - p[1]) <= hh / 2) found = k; }
      return found;
    }
    function cellAt(ev) {
      const r = cv().getBoundingClientRect(), v = st.world.lv, x = Math.floor((ev.clientX - r.left - v.x) / v.s) + 1, y = Math.floor((ev.clientY - r.top - v.y) / v.s) + 1;
      return x >= 1 && y >= 1 && x <= SIZE && y <= SIZE ? [x, y] : null;
    }
    // the way out on a world cell (or next to it, for clicks far out)
    function wayAt(x, y, near) {
      const q = subOf(x, y);
      return model().conns.find(c => c.from === q.nr && Math.abs(c.x - q.x) <= near && Math.abs(c.y - q.y) <= near) || null;
    }
    const goto = (c, label) => ui.lnk(label, () => {
      if (!isWild(c.to, model().maps[c.to - 1])) { ui.openMap(c.to, c.tx >= 1 && c.ty >= 1 ? [c.tx, c.ty] : null, c.dir); return; }
      const x = origin(c.to)[0] + c.tx, y = origin(c.to)[1] + c.ty; st.world.cell = [x, y]; centre(x - 0.5, y - 0.5); side(); draw();
    });
    function cellInfo(x, y) {
      const q = subOf(x, y), m = model().maps[q.nr - 1]; if (!isWild(q.nr, m)) return '';
      const i = (q.y - 1) * SUB + q.x - 1;
      return 'Lyramion ' + x + ',' + y + ' – ' + tx('map') + ' ' + q.nr + ' ' + q.x + ',' + q.y + ': ' + tx('underlay') + ' ' + m.layers.underlay[i] + ', ' + tx('overlay') + ' ' + m.layers.overlay[i];
    }

    // ---- side panel
    function side() {
      const el = $('worldInfo'); if (!el) return; el.textContent = '';
      const M = model();
      if (st.world.mode === 'graph') return sideGraph(el, M);
      el.append(h('p', { class: 'hint' }, tx('The 64 wilderness maps (8×8 maps of 50×50). Far out the colours of the game\'s map view, close up the icons. Wheel = zoom, drag = move, click = choose, double click = open the map.')));
      const c = st.world.cell;
      if (c) {
        const q = subOf(c[0], c[1]), way = wayAt(c[0], c[1], 0);
        el.append(h('div', { class: 'box', id: 'worldCell' }, h('div', null, cellInfo(c[0], c[1])),
          h('button', { id: 'worldOpenSub', onclick: () => ui.openMap(q.nr, [q.x, q.y]) }, tx('Open map') + ' ' + q.nr),
          way ? h('div', null, h('span', { style: 'color:' + STYLE[way.kind].colour }, '● '), tx(STYLE[way.kind].label) + ' → ', goto(way, wayName(way) + (isWild(way.to, M.maps[way.to - 1]) ? '' : ' ' + way.tx + ',' + way.ty))) : null));
      }
      el.append(h('h4', null, tx('Places in Lyramion')));
      const list = M.places.slice().sort((a, b) => a.to - b.to || a.y - b.y || a.x - b.x);
      el.append(h('div', { id: 'worldPlaces' }, list.map(p => h('div', null, h('span', { style: 'color:' + STYLE[p.kind].colour }, '● '),
        ui.lnk(wayName(p.c), () => { st.world.cell = [p.x, p.y]; centre(p.x - 0.5, p.y - 0.5, Math.max(st.world.lv.s, 4)); side(); draw(); }),
        h('span', { class: 'hint' }, ' ' + p.x + ',' + p.y)))));
    }
    function sideGraph(el, M) {
      el.append(h('div', { class: 'hint' }, (M.g.nodes.length) + ' ' + tx('maps') + ' (' + tx('the 64 wilderness maps as one') + '), ' + M.conns.length + ' ' + tx('ways') + '. ' + tx('The picture is only a diagram: the game stores no positions of the maps relative to each other.')));
      const k = st.world.sel;
      if (k === null) { el.append(h('p', { class: 'hint' }, tx('Click a map to see its ways, double click opens it.'))); return; }
      el.append(h('h4', { id: 'worldSel' }, nodeName(k)));
      el.append(h('button', { id: 'worldOpen', onclick: () => openNode(k) }, k === LYRAMION ? tx('Show Lyramion') : tx('Open map')));
      const where = c => (isWild(c.from, M.maps[c.from - 1]) ? 'Lyramion ' + (origin(c.from)[0] + c.x) + ',' + (origin(c.from)[1] + c.y) : c.x + ',' + c.y);
      const row = (other, list) => h('div', null, h('span', { style: 'color:' + STYLE[list[0].kind].colour }, '● '), ui.lnk(nodeName(other), () => select(other, true)),
        h('span', { class: 'hint' }, ' – ' + [...new Set(list.map(c => tx(STYLE[c.kind].label)))].join(', ') + ' · ' + list.slice(0, 4).map(where).join(' ') + (list.length > 4 ? ' …' : '')));
      const out = [], inn = [];
      for (const e of M.g.edges) {
        if (e.from === k) { if (e.ab.length) out.push(row(e.to, e.ab)); if (e.ba.length) inn.push(row(e.to, e.ba)); }
        else if (e.to === k) { if (e.ba.length) out.push(row(e.from, e.ba)); if (e.ab.length) inn.push(row(e.from, e.ab)); }
      }
      el.append(h('h4', null, tx('Leads to')), h('div', { id: 'worldOut' }, out.length ? out : h('span', { class: 'hint' }, '–')));
      el.append(h('h4', null, tx('Reached from')), h('div', { id: 'worldIn' }, inn.length ? inn : h('span', { class: 'hint' }, '–')));
    }
    function select(k, centreIt) {
      st.world.sel = k;
      if (centreIt && k !== null) { const p = lay().pos.get(k); centre(p[0], p[1]); }
      side(); draw();
    }
    function openNode(k) {
      if (k !== LYRAMION) { ui.openMap(k, null); return; }
      st.world.mode = 'lyramion'; render();
    }
    // show a wilderness cell (from the Maps tab)
    function showWild(nr, cell) {
      const [ox, oy] = origin(nr), x = ox + (cell ? cell[0] : SUB / 2), y = oy + (cell ? cell[1] : SUB / 2);
      st.world.mode = 'lyramion'; st.world.cell = [x, y]; st.world.pending = [x - 0.5, y - 0.5];
    }

    function render() {
      const el = $('d-world'), w = st.world;
      el.textContent = '';
      const check = (id, on, set, label, colour) => h('label', null, h('input', { type: 'checkbox', id, checked: on ? true : null, onchange: e => { set(e.target.checked); draw(); } }), colour ? h('span', { style: 'color:' + colour }, '━ ') : '', tx(label));
      el.append(h('div', { class: 'bar' },
        h('button', { class: w.mode === 'lyramion' ? 'on' : '', id: 'worldModeL', onclick: () => { w.mode = 'lyramion'; render(); } }, tx('Lyramion')),
        h('button', { class: w.mode === 'graph' ? 'on' : '', id: 'worldModeG', onclick: () => { w.mode = 'graph'; render(); } }, tx('Connections')),
        h('span', { class: 'sep' }),
        ORDER.map(k => check('w-' + k, w.show[k], x => { w.show[k] = x; }, STYLE[k].label, STYLE[k].colour)),
        h('span', { class: 'sep' }),
        w.mode === 'graph' ? [check('w-only', w.only, x => { w.only = x; }, 'only the selected map'), check('w-thumbs', w.thumbs, x => { w.thumbs = x; }, 'pictures')]
          : [check('w-grid', w.grid, x => { w.grid = x; }, 'map borders'), check('w-names', w.names, x => { w.names = x; }, 'names')],
        h('button', { id: 'worldFit', onclick: () => { fit(); draw(); } }, tx('Fit'))));
      const c = h('canvas', { id: 'worldCv' }), wrap = h('div', { id: 'worldWrap' }, c);
      el.append(h('div', { id: 'worldRow' }, wrap, h('div', { id: 'worldInfo' })));
      const r = wrap.getBoundingClientRect();
      c.width = Math.max(300, Math.floor(r.width)); c.height = Math.max(300, Math.floor(r.height));
      const v = V();
      if (v.s === null || v.w !== c.width || v.h !== c.height) { fit(); v.w = c.width; v.h = c.height; }
      if (w.mode === 'lyramion' && w.pending) { centre(w.pending[0], w.pending[1], Math.max(v.s, 6)); w.pending = null; }
      c.onwheel = ev => {
        ev.preventDefault();
        const box = c.getBoundingClientRect(), mx = ev.clientX - box.left, my = ev.clientY - box.top, max = w.mode === 'graph' ? 3 : 48, min = w.mode === 'graph' ? 0.1 : 0.5;
        const s = Math.max(min, Math.min(max, v.s * Math.exp(-ev.deltaY * 0.0015)));
        v.x = mx - (mx - v.x) * s / v.s; v.y = my - (my - v.y) * s / v.s; v.s = s; draw();
      };
      c.onmousedown = ev => { drag = { x: ev.clientX, y: ev.clientY, vx: v.x, vy: v.y, moved: false }; };
      c.onmousemove = ev => {
        if (drag && ev.buttons & 1) { const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; v.x = drag.vx + dx; v.y = drag.vy + dy; draw(); return; }
        if (w.mode === 'graph') { const k = nodeAt(ev); if (k !== hover) { hover = k; c.style.cursor = k !== null ? 'pointer' : 'grab'; draw(); } if (k !== null) status(nodeName(k)); return; }
        const cell = cellAt(ev); if (!cell) return;
        const way = wayAt(cell[0], cell[1], v.s < 4 ? Math.ceil(4 / v.s) : 0);
        status(cellInfo(cell[0], cell[1]) + (way ? ' – ' + tx(STYLE[way.kind].label) + ' → ' + wayName(way) : ''));
      };
      c.onclick = ev => {
        if (drag && drag.moved) return;
        if (w.mode === 'graph') { select(nodeAt(ev), false); return; }
        const cell = cellAt(ev); if (!cell) return;
        const way = v.s < 4 ? wayAt(cell[0], cell[1], Math.ceil(4 / v.s)) : null;
        w.cell = way ? [origin(way.from)[0] + way.x, origin(way.from)[1] + way.y] : cell; side(); draw();
      };
      c.ondblclick = ev => {
        if (w.mode === 'graph') { const k = nodeAt(ev); if (k !== null) openNode(k); return; }
        const cell = cellAt(ev); if (!cell) return; const q = subOf(cell[0], cell[1]); ui.openMap(q.nr, [q.x, q.y]);
      };
      side(); draw();
    }
    window.addEventListener('mouseup', () => { setTimeout(() => { drag = null; }, 0); });
    window.addEventListener('resize', () => { if (st.tab === 'world' && st.E) render(); });
    return { render, reset: () => { C = null; queue = []; }, showWild, model, draw, centre, select, toScreen, lay };
  }

  const api = { WORLD, SUB, SIZE, LYRAMION, KIND, STYLE, isWild, origin, subOf, connections, graph, layout, minimap, lyramion, places, init };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASW = api;
})(this);
