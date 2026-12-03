// World map view: the connection graph of rooms (walkable regions) and doors (editor/worldmap.js), drawn with map thumbnails.
// Modelled on the Shadowrun editor's World map. Exports root.EBWorld.
(function (root) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let app = null, g = null, lay = null, layKind = 'graph', builtFor = -1, active = false, sel = -1, raf = 0;
  let view = { x: 0, y: 0, s: 1 }, drag = null;
  const thumbs = new Map(), queue = [];
  const NODE = 72;

  function tx(s) { return EBI.tx(s); }
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  function ensure() {
    const m = app.model(); if (!m) return false;
    if (!g || builtFor !== app.version()) {
      g = EBW.build(m.map, m.doors); builtFor = app.version(); thumbs.clear(); queue.length = 0; lay = null;
      if (sel >= 0 && !g.nodes.includes(sel)) sel = -1;
    }
    if (!lay) {
      if (layKind === 'geo') { lay = { pos: new Map(), width: 0, height: 0 }; for (const a of g.nodes) { const b = g.boxes[a]; lay.pos.set(a, [(b[0] + b[2]) / 2 * 4, (b[1] + b[3]) / 2 * 4]); } lay.width = EBW.W * 4; lay.height = EBW.H * 4; }
      else lay = EBW.layout(g, { gap: 120 });
    }
    return true;
  }
  function boxSize(a) { const b = g.boxes[a], w = b[2] - b[0] + 1, h = b[3] - b[1] + 1, r = h / w; return r > 1 ? [Math.max(28, NODE / r), NODE] : [NODE, Math.max(24, NODE * r)]; }
  function fit() {
    if (!ensure()) return; const cv = $('wv'), pad = 60;
    view.s = Math.min((cv.width - pad) / (lay.width + NODE), (cv.height - pad) / (lay.height + NODE)) || 1;
    view.x = -pad / 2 / view.s; view.y = -pad / 2 / view.s; redraw();
  }
  // ---- thumbnails: the region's bounding box from the map, cells of other regions darkened
  function thumb(a) {
    if (thumbs.has(a)) return thumbs.get(a);
    if (!queue.includes(a)) queue.push(a);
    return null;
  }
  function work() {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 10) {
      const a = queue.shift(), b = g.boxes[a], pw = (b[2] - b[0] + 1) * 8, ph = (b[3] - b[1] + 1) * 8, sc = Math.min(1, 160 / Math.max(pw, ph));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(pw * sc)); c.height = Math.max(1, Math.round(ph * sc));
      const cx = c.getContext('2d'); cx.imageSmoothingEnabled = true;
      const px0 = b[0] * 8, py0 = b[1] * 8;
      for (let sy = py0 >> 7; sy <= (py0 + ph - 1) >> 7; sy++) for (let sx = px0 >> 8; sx <= (px0 + pw - 1) >> 8; sx++) {
        cx.drawImage(app.sectorCanvas(sx, sy), (sx * 256 - px0) * sc, (sy * 128 - py0) * sc, 256 * sc, 128 * sc);
      }
      const mw = b[2] - b[0] + 1, mh = b[3] - b[1] + 1, mk = document.createElement('canvas'); mk.width = mw; mk.height = mh;
      const id = new ImageData(mw, mh), u = new Uint32Array(id.data.buffer);
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (g.lab[(b[1] + y) * EBW.W + b[0] + x] !== a) u[y * mw + x] = 0xB0100A0A;
      mk.getContext('2d').putImageData(id, 0, 0); cx.drawImage(mk, 0, 0, c.width, c.height);
      thumbs.set(a, c);
    }
    if (queue.length) redraw();
  }
  function redraw() { if (!raf && active) raf = requestAnimationFrame(draw); }
  const S = (p) => [(p[0] - view.x) * view.s, (p[1] - view.y) * view.s];
  function draw() {
    raf = 0; if (!active || !ensure()) return;
    const cv = $('wv'), ctx = cv.getContext('2d');
    ctx.fillStyle = '#10111a'; ctx.fillRect(0, 0, cv.width, cv.height);
    const two = $('wl-two').checked, one = $('wl-one').checked, only = $('wl-only').checked, showThumb = $('wl-thumbs').checked, showLabel = $('wl-labels').checked;
    const touches = (e) => e.src === sel || e.dst === sel;
    ctx.lineWidth = 1.5;
    for (const e of g.edges) {
      if (e.src === e.dst || (e.twoWay ? !two : !one) || (only && sel >= 0 && !touches(e))) continue;
      if (e.twoWay && e.src > e.dst && g.edges.some((f) => f.src === e.dst && f.dst === e.src)) continue;   // draw a two-way pair once
      const a = S(lay.pos.get(e.src)), b = S(lay.pos.get(e.dst)), hi = sel >= 0 && touches(e);
      ctx.strokeStyle = e.twoWay ? (hi ? '#5f8' : 'rgba(60,170,100,.7)') : (hi ? '#fb4' : 'rgba(220,140,40,.8)');
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      if (!e.twoWay) {   // arrow head near the target
        const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, bs = boxSize(e.dst), back = Math.min(d / 2, (Math.max(bs[0], bs[1]) / 2) * view.s + 4);
        const tx0 = b[0] - ux * back, ty0 = b[1] - uy * back;
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(tx0 - ux * 8 - uy * 4, ty0 - uy * 8 + ux * 4); ctx.lineTo(tx0 - ux * 8 + uy * 4, ty0 - uy * 8 - ux * 4); ctx.fill();
      }
    }
    ctx.font = '11px monospace'; ctx.textBaseline = 'top';
    for (const a of g.nodes) {
      const p = S(lay.pos.get(a)), bs = boxSize(a), k = Math.max(view.s, 20 / NODE), w = bs[0] * k, h = bs[1] * k, x0 = p[0] - w / 2, y0 = p[1] - h / 2;
      if (x0 > cv.width || y0 > cv.height || x0 + w < 0 || y0 + h < 0) continue;
      const th = showThumb && w >= 16 ? thumb(a) : null;
      if (th) ctx.drawImage(th, x0, y0, w, h); else { ctx.fillStyle = '#2c3350'; ctx.fillRect(x0, y0, w, h); }
      ctx.strokeStyle = a === sel ? '#fff' : '#555a7a'; ctx.lineWidth = a === sel ? 2.5 : 1; ctx.strokeRect(x0, y0, w, h);
      if (showLabel && w > 22) { const t = '' + a; ctx.fillStyle = '#000'; ctx.fillText(t, x0 + 2, y0 + h + 2); ctx.fillStyle = '#cde'; ctx.fillText(t, x0 + 1, y0 + h + 1); }
    }
    if (queue.length) setTimeout(work, 0);
  }
  function nodeAt(mx, my) {
    let best = -1, bd = Infinity;
    for (const a of g.nodes) {
      const p = S(lay.pos.get(a)), bs = boxSize(a), k = Math.max(view.s, 20 / NODE), w = bs[0] * k / 2 + 3, h = bs[1] * k / 2 + 3;
      if (Math.abs(mx - p[0]) <= w && Math.abs(my - p[1]) <= h) { const d = Math.hypot(mx - p[0], my - p[1]); if (d < bd) { bd = d; best = a; } }
    }
    return best;
  }
  // ---- side panel
  function side() {
    const p = $('p-world'); p.textContent = '';
    if (!app.model() || !ensure()) return;
    const conn = g.components.filter((c) => c.length > 1).length;
    p.append(el('div', { class: 'hint' }, g.nodes.length + ' ' + tx('rooms with doors') + ', ' + g.edges.length + ' ' + tx('links') + ', ' + g.components.length + ' ' + tx('groups') + ' (' + conn + ' ' + tx('with more than one room') + '), ' + g.unresolved.length + ' ' + tx('doors not on a walkable cell') + '. ' + tx('A room is a connected walkable area of one tileset; doors link rooms. Click a room, double-click to open it on the map.')));
    if (sel < 0) return;
    const b = g.boxes[sel], m = app.model();
    p.append(el('h4', {}, tx('Room') + ' ' + sel),
      el('dl', {}, el('dt', {}, tx('tileset')), el('dd', {}, '' + g.tilesets[sel]), el('dt', {}, tx('size')), el('dd', {}, g.sizes[sel] + ' ' + tx('cells of 8 px')),
        el('dt', {}, tx('area on the map')), el('dd', {}, 'x ' + b[0] * 8 + '-' + (b[2] * 8 + 7) + ', y ' + b[1] * 8 + '-' + (b[3] * 8 + 7))),
      el('button', { class: 'primary', onclick: () => open(sel) }, tx('Open on the map')));
    const list = (title, edges, other) => {
      if (!edges.length) return;
      const tb = el('tbody');
      for (const e of edges) for (const k of e.doors) {
        const d = g.entries[k], to = other(e);
        tb.append(el('tr', { onclick: () => select(to, true) }, el('td', {}, d.ax + ',' + d.ay + ' #' + d.i), el('td', {}, d.cx * 8 + ',' + d.cy * 8), el('td', {}, (e.twoWay ? '<-> ' : '-> ') + tx('room') + ' ' + to),
          el('td', {}, el('button', { onclick: (ev) => { ev.stopPropagation(); app.openDoor(k); } }, tx('door')))));
      }
      p.append(el('h4', {}, title), el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, tx('door entry')), el('th', {}, 'x,y'), el('th', {}, tx('room')), el('th', {}, ''))), tb));
    };
    list(tx('Doors leading out'), g.edges.filter((e) => e.src === sel && e.dst !== sel), (e) => e.dst);
    list(tx('Doors leading in'), g.edges.filter((e) => e.dst === sel && e.src !== sel), (e) => e.src);
    const self = g.edges.filter((e) => e.src === sel && e.dst === sel); if (self.length) p.append(el('div', { class: 'hint' }, self.reduce((n, e) => n + e.doors.length, 0) + ' ' + tx('doors lead back into the same room')));
    void m;
  }
  function select(a, center) {
    sel = a; if (center && a >= 0) { const p = lay.pos.get(a), cv = $('wv'); view.x = p[0] - cv.width / 2 / view.s; view.y = p[1] - cv.height / 2 / view.s; }
    side(); redraw();
  }
  function open(a) { const b = g.boxes[a]; app.openOnMap(Math.round((b[0] + b[2]) / 8), Math.round((b[1] + b[3]) / 8)); }
  function resize() { const r = $('worldwrap').getBoundingClientRect(), cv = $('wv'); cv.width = Math.max(1, Math.floor(r.width)); cv.height = Math.max(1, Math.floor(r.height)); redraw(); }
  function stat() { $('wl-stat').textContent = g ? g.nodes.length + ' ' + tx('rooms') + ', ' + g.edges.length + ' ' + tx('links') : ''; }
  function init(hooks) {
    app = hooks; const cv = $('wv');
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, f = e.deltaY < 0 ? 1.25 : 0.8;
      const wx = view.x + mx / view.s, wy = view.y + my / view.s; view.s = Math.max(0.02, Math.min(8, view.s * f)); view.x = wx - mx / view.s; view.y = wy - my / view.s; redraw(); }, { passive: false });
    cv.addEventListener('mousedown', (e) => { const r = cv.getBoundingClientRect(), a = nodeAt(e.clientX - r.left, e.clientY - r.top); if (a >= 0 && e.button === 0) { select(a); return; } drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; cv.style.cursor = 'grabbing'; });
    window.addEventListener('mousemove', (e) => {
      if (drag) { view.x = drag.vx - (e.clientX - drag.x) / view.s; view.y = drag.vy - (e.clientY - drag.y) / view.s; redraw(); return; }
      if (!active || e.target !== cv) return; const r = cv.getBoundingClientRect(), a = nodeAt(e.clientX - r.left, e.clientY - r.top);
      if (a >= 0) { const b = g.boxes[a]; $('cursor').textContent = tx('room') + ' ' + a + ' | ' + tx('tileset') + ' ' + g.tilesets[a] + ' | x ' + b[0] * 8 + ' y ' + b[1] * 8 + ' | ' + g.sizes[a] + ' ' + tx('cells of 8 px'); }
    });
    window.addEventListener('mouseup', () => { if (drag) { drag = null; cv.style.cursor = ''; } });
    cv.addEventListener('dblclick', (e) => { const r = cv.getBoundingClientRect(), a = nodeAt(e.clientX - r.left, e.clientY - r.top); if (a >= 0) open(a); });
    for (const id of ['wl-two', 'wl-one', 'wl-only', 'wl-thumbs', 'wl-labels']) $(id).onchange = redraw;
    $('wl-layout').onchange = (e) => { layKind = e.target.value; lay = null; ensure(); fit(); };
    $('wl-fit').onclick = fit;
    new ResizeObserver(resize).observe($('worldwrap'));
  }
  function show(on) {
    active = on; $('mapcol').classList.toggle('world', on); $('worldtools').hidden = !on; $('worldwrap').hidden = !on;
    if (on) { const first = !g; resize(); ensure(); stat(); if (first || builtFor !== app.version()) fit(); side(); redraw(); }
  }
  function selectRegionAtCell(cx, cy) { if (!ensure()) return; const a = EBW.near(g.lab, cx, cy); if (a !== null && g.nodes.includes(a)) select(a, true); }
  root.EBWorld = { init, show, fit, select, selectRegionAtCell, get graph() { return g; }, get sel() { return sel; }, get active() { return active; }, get view() { return view; }, draw: () => draw() };
})(typeof self !== 'undefined' ? self : this);
