// World map tab: the graph of how the areas connect (editor/maps.js ways + the travel screen), with a thumbnail of every
// area. Wheel = zoom, drag = pan, click = select, double click = open the area. Registered by app.js.
(function (root) {
  'use strict';
  const M = root.SRMAP;
  const NW = 120, NH = 84, TRAVEL = 'travel';         // node size in world units; the travel screen is a node of its own
  const STYLE = {
    door: { colour: '#38e070', dash: [], label: 'door (and back)' },
    edge: { colour: '#58a6ff', dash: [], label: 'map edge' },
    link: { colour: '#ffd23c', dash: [], label: 'path' },
    floor: { colour: '#b0b8c8', dash: [3, 3], label: 'lift / stairs' },
    travel: { colour: '#ff4fd8', dash: [7, 5], label: 'travel screen' },
  };

  // push overlapping boxes apart
  function separate(P) {
    const W = NW + 14, H = NH + 14;
    for (let it = 0; it < 200; it++) {
      let moved = false;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], ox = W - Math.abs(dx), oy = H - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (ox / W < oy / H) { const m = (ox / 2 + 0.5) * (dx < 0 ? -1 : 1); P[i][0] -= m; P[j][0] += m; }
        else { const m = (oy / 2 + 0.5) * (dy < 0 ? -1 : 1); P[i][1] -= m; P[j][1] += m; }
      }
      if (!moved) break;
    }
  }
  // deterministic force layout (Fruchterman-Reingold per connected group, groups packed below the biggest)
  function layout(nodes, edges, gap) {
    const parent = new Map(nodes.map(a => [a, a]));
    const find = a => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (const e of edges) parent.set(find(e.from), find(e.to));
    const groups = new Map();
    for (const a of nodes) { const k = find(a); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
    const parts = [...groups.values()].sort((a, b) => b.length - a.length).map(group => {
      const idx = new Map(group.map((a, i) => [a, i])), n = group.length;
      const P = group.map((a, i) => { const angle = i * 2.399963, r = gap * 0.5 * Math.sqrt(i + 1); return [r * Math.cos(angle), r * Math.sin(angle)]; });
      const E = edges.filter(e => idx.has(e.from) && e.from !== e.to).map(e => [idx.get(e.from), idx.get(e.to)]);
      const k = gap * 0.9;
      let t = Math.sqrt(n) * gap / 8;
      for (let it = 0; it < 400 && n > 1; it++) {
        const F = P.map(() => [0, 0]);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d = Math.sqrt(dx * dx + dy * dy) || 0.1, f = k * k / d / d;
          F[i][0] += dx * f; F[i][1] += dy * f; F[j][0] -= dx * f; F[j][1] -= dy * f;
        }
        for (const [a, b] of E) {
          const dx = P[a][0] - P[b][0], dy = P[a][1] - P[b][1], d = Math.sqrt(dx * dx + dy * dy) || 0.1, f = d / k;
          F[a][0] -= dx * f; F[a][1] -= dy * f; F[b][0] += dx * f; F[b][1] += dy * f;
        }
        const cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n;
        for (let i = 0; i < n; i++) { F[i][0] += (cx - P[i][0]) * 0.25; F[i][1] += (cy - P[i][1]) * 0.45; }     // pull long chains in; wider than high
        for (let i = 0; i < n; i++) { const d = Math.hypot(F[i][0], F[i][1]) || 0.1, m = Math.min(d, t); P[i][0] += F[i][0] / d * m; P[i][1] += F[i][1] / d * m; }
        t *= 0.987;
      }
      separate(P);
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

  function init(ui, maps) {
    const { h, lnk, tx, st, status, TABS } = ui;
    const $ = id => document.getElementById(id);
    let model = null, thumbs = new Map(), queue = [], timer = 0, hover = null, drag = null;

    function build() {
      const ways = maps.ways(), travel = st.E.maps.travel;
      const key = st.fileName + JSON.stringify(ways);
      if (model && model.key === key) return model;
      const nodes = st.E.maps.areas.map(a => a.id).concat(TRAVEL), pairs = new Map();
      const add = (kind, from, to, door) => {
        const k = kind + '|' + [from, to].sort().join('|');
        if (!pairs.has(k)) pairs.set(k, { kind, from, to, doors: [], back: false });
        const e = pairs.get(k);
        if (e.from === to && e.to === from && from !== to) e.back = true;
        if (e.from === from) e.doors.push(door);
      };
      for (const [kind, from, door, to] of ways) if (to < M.N_AREAS) add(kind, from, to, door);
      for (const k of travel) add('travel', TRAVEL, k, null);
      const edges = [...pairs.values()];
      const old = model && model.rom === st.rom ? model.lay : null;          // edits keep the picture where it is
      model = { key, rom: st.rom, nodes, edges, ways, lay: old || layout(nodes, edges, 170) };
      return model;
    }
    const V = () => st.world;
    const toScreen = p => [p[0] * V().s + V().x, p[1] * V().s + V().y];
    function fit() {
      const c = $('worldCv'), L = model.lay;
      V().s = Math.min((c.width - 30) / L.width, (c.height - 30) / L.height, 1.2);
      V().x = (c.width - L.width * V().s) / 2; V().y = 15;
    }
    function thumbnail(k) {
      if (thumbs.has(k)) return thumbs.get(k);
      if (!queue.includes(k)) queue.push(k);
      if (!timer) timer = setTimeout(work, 0);
      return null;
    }
    function work() {
      timer = 0;
      const t0 = performance.now();
      while (st.E && queue.length && performance.now() - t0 < 60) {
        const k = queue.shift(), a = st.E.maps.areas[k];
        const full = document.createElement('canvas');
        full.width = 32 * a.width; full.height = 32 * a.height;
        full.getContext('2d').putImageData(maps.toImage(M.pixels(st.rom, a), full.width, full.height, maps.colours(a)), 0, 0);
        const small = document.createElement('canvas');
        small.width = NW * 2; small.height = NH * 2;
        const g = small.getContext('2d');
        g.fillStyle = '#000'; g.fillRect(0, 0, small.width, small.height);
        const scale = Math.min(small.width / full.width, small.height / full.height), w = full.width * scale, hh = full.height * scale;
        g.drawImage(full, (small.width - w) / 2, (small.height - hh) / 2, w, hh);
        thumbs.set(k, small);
      }
      draw();
      if (queue.length && st.E) timer = setTimeout(work, 0);
    }
    function draw() {
      const c = $('worldCv');
      if (!c || st.tab !== 'world' || !model) return;
      const g = c.getContext('2d'), v = V(), hi = v.sel !== null ? v.sel : hover;
      g.fillStyle = '#0c1211'; g.fillRect(0, 0, c.width, c.height);
      for (const e of model.edges) {
        if (!v.show[e.kind]) continue;
        const on = hi !== null && (e.from === hi || e.to === hi);
        if (v.only && !on) continue;
        const a = toScreen(model.lay.pos.get(e.from)), b = toScreen(model.lay.pos.get(e.to)), s = STYLE[e.kind];
        g.strokeStyle = s.colour; g.fillStyle = s.colour; g.setLineDash(s.dash);
        g.globalAlpha = hi === null ? 0.5 : on ? 1 : 0.1; g.lineWidth = on ? 2.5 : 1.2;
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        if (e.kind === 'link' && !e.back && e.from !== e.to) {          // one way only: arrow head
          const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, hx = b[0] - ux * NW * v.s * 0.55, hy = b[1] - uy * NH * v.s * 0.65, z = 7;
          g.setLineDash([]); g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - ux * z + uy * z * 0.6, hy - uy * z - ux * z * 0.6); g.lineTo(hx - ux * z - uy * z * 0.6, hy - uy * z + ux * z * 0.6); g.fill();
        }
      }
      g.setLineDash([]); g.globalAlpha = 1;
      const w = NW * v.s, hh = NH * v.s;
      for (const k of model.nodes) {
        const p = toScreen(model.lay.pos.get(k)), left = p[0] - w / 2, top = p[1] - hh / 2;
        if (left > c.width || top > c.height || left + w < 0 || top + hh < 0) continue;
        const th = k !== TRAVEL && v.thumbs && w > 12 ? thumbnail(k) : null;
        if (th) g.drawImage(th, left, top, w, hh);
        else { g.fillStyle = k === TRAVEL ? '#4a1c40' : '#233330'; g.fillRect(left, top, w, hh); }
        g.lineWidth = k === v.sel ? 3 : 1; g.strokeStyle = k === v.sel ? '#7ff' : k === hover ? '#fff' : '#4d6862';
        g.strokeRect(left, top, w, hh);
        if (w > 24) {
          const name = k === TRAVEL ? '' : maps.placeLabel(k), room = Math.floor(w / 7) - 3;
          const label = k === TRAVEL ? tx('travel') : String(k) + (name && room > 3 ? ' ' + (name.length > room ? name.slice(0, room - 1) + '…' : name) : '');
          g.font = 'bold ' + Math.max(10, Math.min(15, w / 6)) + 'px system-ui';
          g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(left + 1, top + 1, g.measureText(label).width + 6, Math.max(12, Math.min(17, w / 5)));
          g.fillStyle = '#ffd23c'; g.fillText(label, left + 4, top + Math.max(11, Math.min(14, w / 6)));
        }
      }
    }
    function nodeAt(ev) {
      const r = $('worldCv').getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, w = NW * V().s, hh = NH * V().s;
      let found = null;
      for (const k of model.nodes) { const p = toScreen(model.lay.pos.get(k)); if (Math.abs(mx - p[0]) <= w / 2 && Math.abs(my - p[1]) <= hh / 2) found = k; }
      return found;
    }
    const nodeName = k => (k === TRAVEL ? tx('travel screen') : maps.areaName(k));
    function side() {
      const el = $('worldInfo'), v = V();
      el.textContent = '';
      el.append(h('div', { class: 'hint' }, (model.nodes.length - 1) + ' ' + tx('areas') + ', ' + model.ways.length + ' ' + tx('ways') + '. ' + tx('The picture is only a diagram: the game stores no positions of the areas relative to each other.')));
      if (v.sel === null) { el.append(h('p', { class: 'hint' }, tx('Click an area to see its ways, double click opens its map.'))); return; }
      el.append(h('h4', { id: 'worldSel' }, nodeName(v.sel)));
      if (v.sel !== TRAVEL) el.append(h('button', { class: 'small', id: 'worldOpen', onclick: () => maps.openArea(v.sel) }, tx('Open map')));
      // the doors of an edge, with their names from the ROM
      const doorNames = e => e.kind !== 'door' || e.from === TRAVEL ? '' : e.doors.map(n => tx('door') + ' ' + n + (maps.doorName(e.from, n) ? ' ' + maps.doorName(e.from, n) : '')).join(', ');
      const row = (k, e) => h('div', null, h('span', { style: 'color:' + STYLE[e.kind].colour }, '● '), lnk(nodeName(k), () => select(k, true)), ' – ' + tx(STYLE[e.kind].label),
        doorNames(e) ? h('span', { class: 'hint' }, ' · ' + doorNames(e)) : '');
      const out = model.edges.filter(e => e.from === v.sel || (e.to === v.sel && (e.back || e.kind === 'door' || e.kind === 'floor')));
      const inn = model.edges.filter(e => e.to === v.sel && !out.includes(e));
      el.append(h('h4', null, tx('Leads to')), h('div', { id: 'worldOut' }, out.length ? out.map(e => row(e.from === v.sel ? e.to : e.from, e)) : h('span', { class: 'hint' }, '–')));
      if (inn.length) el.append(h('h4', null, tx('Reached from')), h('div', null, inn.map(e => row(e.from, e))));
    }
    function select(k, centre) {
      V().sel = k;
      if (centre && k !== null) { const c = $('worldCv'), p = model.lay.pos.get(k); V().x = c.width / 2 - p[0] * V().s; V().y = c.height / 2 - p[1] * V().s; }
      side(); draw();
    }

    TABS.world = {
      render() {
        const el = $('d-world'), v = V();
        const fresh = !model || model.rom !== st.rom;
        if (fresh) { thumbs = new Map(); queue = []; }
        build();
        el.textContent = '';
        const check = (id, on, set, label, colour) => h('label', null, h('input', { type: 'checkbox', id, checked: on, onchange: e => { set(e.target.checked); draw(); } }), colour ? h('span', { style: 'color:' + colour }, '━ ') : '', tx(label));
        el.append(h('div', { class: 'tools' }, Object.keys(STYLE).map(k => check('w-' + k, v.show[k], x => { v.show[k] = x; }, STYLE[k].label, STYLE[k].colour)),
          check('w-only', v.only, x => { v.only = x; }, 'only the selected area'), check('w-thumbs', v.thumbs, x => { v.thumbs = x; }, 'pictures'),
          h('button', { class: 'small', id: 'worldFit', onclick: () => { fit(); draw(); } }, tx('Fit'))));
        const c = h('canvas', { id: 'worldCv' }), wrap = h('div', { id: 'worldWrap' }, c);
        el.append(h('div', { id: 'worldRow' }, wrap, h('div', { id: 'worldInfo' })));
        const r = wrap.getBoundingClientRect();
        c.width = Math.max(300, Math.floor(r.width)); c.height = Math.max(300, Math.floor(r.height));
        if (fresh || v.s === null) fit();
        c.onwheel = ev => {
          ev.preventDefault();
          const box = c.getBoundingClientRect(), mx = ev.clientX - box.left, my = ev.clientY - box.top, s = Math.max(0.1, Math.min(3, v.s * Math.exp(-ev.deltaY * 0.0015)));
          v.x = mx - (mx - v.x) * s / v.s; v.y = my - (my - v.y) * s / v.s; v.s = s; draw();
        };
        c.onmousedown = ev => { drag = { x: ev.clientX, y: ev.clientY, vx: v.x, vy: v.y, moved: false }; };
        c.onmousemove = ev => {
          if (drag && ev.buttons & 1) { const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; v.x = drag.vx + dx; v.y = drag.vy + dy; draw(); return; }
          const k = nodeAt(ev);
          if (k !== hover) { hover = k; c.style.cursor = k !== null ? 'pointer' : 'grab'; draw(); }
          if (k !== null) status(nodeName(k));
        };
        c.onclick = ev => { if (!(drag && drag.moved)) select(nodeAt(ev), false); };
        c.ondblclick = ev => { const k = nodeAt(ev); if (k !== null && k !== TRAVEL) maps.openArea(k); };
        side(); draw();
      },
    };
    root.addEventListener('mouseup', () => { setTimeout(() => { drag = null; }, 0); });
    return { select, model: () => model, screen: k => toScreen(model.lay.pos.get(k)) };
  }
  root.SRWorldTab = { init, layout };
})(window);
