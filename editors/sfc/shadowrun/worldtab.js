// World tab: the graph of how the rooms connect (editor/worldmap.js == tools/worldmap.py), drawn with scene thumbnails.
// Wheel = zoom, drag = pan, click = select (side panel), double-click = open the scene.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const W = root.SRW, L = root.SRL;
  const NW = 88, NH = 58;                      // node size in world units
  let ctx = null, g = null, lay = null, byRoom = null;
  const view = { s: 0.15, x: 0, y: 0 };
  let sel = null, hover = null, active = false;
  const thumbs = new Map();                    // scene -> canvas
  const queue = [];
  let dragging = null, raf = 0, timer = 0;
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');

  function ensure() {
    if (g || !ctx.st.rom || !ctx.st.loc) return !!g;
    g = W.build(ctx.st.rom, ctx.st.loc, root.SRV, root.SRT);
    lay = W.layout(g, { gap: 120 });
    byRoom = new Map(g.rooms.map(a => [a, { room: ctx.st.loc.rooms.get(a), out: [], inn: [] }]));
    for (const e of g.edges) { byRoom.get(e.from).out.push(e); byRoom.get(e.to).inn.push(e); }
    fit();
    return true;
  }
  function invalidate() { g = null; lay = null; byRoom = null; if (active) { try { ensure(); if (!raf) raf = requestAnimationFrame(draw); } catch (e) { /* redrawn on the next show */ } } }
  function reset() { g = null; lay = null; thumbs.clear(); queue.length = 0; sel = null; }

  function canvas() { return $('wv'); }
  function fit() {
    const c = canvas(), pad = 30;
    view.s = Math.min((c.width - pad) / lay.width, (c.height - pad) / lay.height, 1);
    view.x = (c.width - lay.width * view.s) / 2;
    view.y = pad / 2;
  }
  const toScreen = p => [p[0] * view.s + view.x, p[1] * view.s + view.y];

  // ---- thumbnails (rendered lazily with the scene renderer, scaled down)
  function thumb(scene) {
    if (thumbs.has(scene)) return thumbs.get(scene);
    if (!queue.includes(scene)) queue.push(scene);
    if (!timer) timer = setTimeout(work, 0);
    return null;
  }
  function work() {
    timer = 0;
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 30) {
      const sc = queue.shift();
      try {
        const s = ctx.getScene(sc);
        const full = document.createElement('canvas');
        full.width = ctx.S.WIDTH; full.height = ctx.S.HEIGHT;
        full.getContext('2d').putImageData(new ImageData(s.pixels, ctx.S.WIDTH, ctx.S.HEIGHT), 0, 0);
        const small = document.createElement('canvas');
        small.width = NW * 2; small.height = NH * 2;
        const g2 = small.getContext('2d');
        g2.imageSmoothingEnabled = true;
        // crop to the non-black content (scenes are mostly black border), keep the aspect ratio
        const px = s.pixels, WW = ctx.S.WIDTH, HH = ctx.S.HEIGHT;
        let x0 = WW, y0 = HH, x1 = 0, y1 = 0;
        for (let y = 0; y < HH; y += 2) for (let x = 0; x < WW; x += 2) {
          const i = (y * WW + x) * 4;
          if (px[i] | px[i + 1] | px[i + 2]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = WW; y1 = HH; }
        x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); x1 = Math.min(WW, x1 + 6); y1 = Math.min(HH, y1 + 6);
        const cw = x1 - x0, ch = y1 - y0, sc2 = Math.min(small.width / cw, small.height / ch);
        const dw = cw * sc2, dh = ch * sc2;
        g2.fillStyle = '#000'; g2.fillRect(0, 0, small.width, small.height);
        g2.drawImage(full, x0, y0, cw, ch, (small.width - dw) / 2, (small.height - dh) / 2, dw, dh);
        thumbs.set(sc, small);
      } catch (e) { thumbs.set(sc, null); }
    }
    draw();
    if (queue.length) timer = setTimeout(work, 0);
  }

  // ---- drawing
  function nodeCenter(a) { return lay.pos.get(a); }
  function edgeStyle(e, one) {
    if (e.kind === 'script') return { c: '#ff4fd8', d: [6, 4] };
    return one ? { c: '#ff9a30', d: [] } : { c: '#38e070', d: [] };
  }
  function draw() {
    raf = 0;
    if (!active || !g) return;
    const c = canvas(), x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#10111a'; x.fillRect(0, 0, c.width, c.height);
    const showExit = $('wl-exit').checked, showScript = $('wl-script').checked, only = $('wl-only').checked, showThumb = $('wl-thumbs').checked, showLabel = $('wl-labels').checked;
    // merge edges per unordered pair
    const pairs = new Map();
    for (const e of g.edges) {
      if (e.kind === 'script' && !showScript) continue;
      if (e.kind === 'exit' && !showExit) continue;
      if (e.from === e.to) continue;
      if (only && (sel === null ? hover : sel) !== e.from && (sel === null ? hover : sel) !== e.to) continue;
      const k = e.kind + '|' + Math.min(e.from, e.to) + '|' + Math.max(e.from, e.to);
      if (!pairs.has(k)) pairs.set(k, { e, fwd: 0, back: 0 });
      pairs.get(k)[e.from < e.to ? 'fwd' : 'back']++;
    }
    const hi = sel !== null ? sel : hover;
    for (const { e, fwd, back } of pairs.values()) {
      const a = toScreen(nodeCenter(e.from)), b = toScreen(nodeCenter(e.to));
      const one = e.kind === 'exit' && (fwd === 0 || back === 0);
      const st = edgeStyle(e, one), on = hi !== null && (e.from === hi || e.to === hi);
      x.strokeStyle = st.c; x.globalAlpha = hi === null ? 0.55 : on ? 1 : 0.12;
      x.lineWidth = on ? 2 : 1; x.setLineDash(st.d);
      x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      if (one || e.kind === 'script') {            // arrow head near the target
        const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const hx = b[0] - ux * NW * view.s * 0.6, hy = b[1] - uy * NH * view.s * 0.6, sz = Math.max(4, 8 * Math.min(1, view.s * 4));
        x.setLineDash([]); x.beginPath(); x.moveTo(hx, hy);
        x.lineTo(hx - ux * sz + uy * sz * 0.5, hy - uy * sz - ux * sz * 0.5); x.lineTo(hx - ux * sz - uy * sz * 0.5, hy - uy * sz + ux * sz * 0.5);
        x.closePath(); x.fillStyle = st.c; x.fill();
      }
    }
    x.setLineDash([]); x.globalAlpha = 1;
    const w = NW * view.s, h = NH * view.s;
    for (const a of g.rooms) {
      const p = toScreen(nodeCenter(a));
      if (p[0] < -w || p[1] < -h || p[0] > c.width + w || p[1] > c.height + h) continue;
      const r = byRoom.get(a).room, left = p[0] - w / 2, top = p[1] - h / 2;
      const th = showThumb && w > 14 ? thumb(r.scene) : null;
      if (th) x.drawImage(th, left, top, w, h);
      else { x.fillStyle = '#2a2f4c'; x.fillRect(left, top, w, h); }
      x.lineWidth = a === sel ? 3 : 1;
      x.strokeStyle = a === sel ? '#7cf' : a === hover ? '#fff' : '#555a7a';
      x.strokeRect(left, top, w, h);
      if (showLabel && w > 28) {
        x.font = Math.max(9, Math.min(13, w / 7)) + 'px system-ui'; x.fillStyle = '#ffd23c';
        x.fillText(String(r.scene), left + 2, top + Math.max(10, h * 0.2));
      }
    }
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };

  function nodeAt(mx, my) {
    const w = NW * view.s, h = NH * view.s;
    let best = null;
    for (const a of g.rooms) {
      const p = toScreen(nodeCenter(a));
      if (Math.abs(mx - p[0]) <= w / 2 && Math.abs(my - p[1]) <= h / 2) best = a;
    }
    return best;
  }

  // ---- side panel
  function table(parent, head, rows) {
    const t = document.createElement('table'), tb = document.createElement('tbody');
    const hr = document.createElement('tr');
    for (const x of head) { const th = document.createElement('th'); th.textContent = x; hr.appendChild(th); }
    t.appendChild(hr);
    for (const r of rows) {
      const tr = document.createElement('tr');
      r.forEach(v => {
        const td = document.createElement('td');
        if (v && typeof v === 'object') { const a = document.createElement('a'); a.className = 'lnk'; a.textContent = v.text; a.onclick = v.click; td.appendChild(a); }
        else td.textContent = v;
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    }
    t.appendChild(tb); parent.appendChild(t);
  }
  function side() {
    const p = $('worldInfo');
    p.textContent = '';
    const ex = g.edges.filter(e => e.kind === 'exit').length, sc = g.edges.length - ex;
    const sum = document.createElement('div'); sum.className = 'hint';
    sum.textContent = g.rooms.length + ' ' + tx('rooms') + ', ' + ex + ' ' + tx('exit links') + ', ' + sc + ' ' + tx('script links') + ', ' +
      g.components.length + ' ' + tx('groups') + ' (' + g.components.map(c => c.length).slice(0, 8).join(', ') + '…)';
    p.appendChild(sum);
    const leg = document.createElement('div'); leg.className = 'hint';
    leg.innerHTML = '<span style="color:#38e070">━</span> ' + tx('exit both ways') + ' &nbsp; <span style="color:#ff9a30">➞</span> ' + tx('one-way exit') +
      ' &nbsp; <span style="color:#ff4fd8">┅➞</span> ' + tx('by script (inferred)');
    p.appendChild(leg);
    if (sel === null) { const h = document.createElement('p'); h.className = 'hint'; h.textContent = tx('Click a room to see its connections, double-click to open its scene.'); p.appendChild(h); return; }
    const n = byRoom.get(sel), r = n.room;
    const h = document.createElement('h4'); h.textContent = tx('room') + ' $' + hex(sel, 6) + ' – ' + tx('scene') + ' ' + r.scene; p.appendChild(h);
    const open = document.createElement('button'); open.textContent = tx('Open scene'); open.onclick = () => openRoom(sel); p.appendChild(open);
    const link = (a) => ({ text: '$' + hex(a, 6) + ' (' + tx('scene') + ' ' + byRoom.get(a).room.scene + ')', click: () => select(a, true) });
    const via = e => e.kind === 'exit' ? tx('exit') : tx('script') + ' ' + e.scripts.join(', ');
    const h1 = document.createElement('h4'); h1.textContent = tx('leads to') + ' (' + n.out.length + ')'; p.appendChild(h1);
    table(p, [tx('room'), tx('entrance'), tx('via')], n.out.map(e => [link(e.to), e.entrance, via(e)]));
    const h2 = document.createElement('h4'); h2.textContent = tx('reached from') + ' (' + n.inn.length + ')'; p.appendChild(h2);
    table(p, [tx('room'), tx('entrance'), tx('via')], n.inn.map(e => [link(e.from), e.entrance, via(e)]));
  }
  function select(a, center) {
    sel = a;
    if (center) { const p = nodeCenter(a), c = canvas(); view.x = c.width / 2 - p[0] * view.s; view.y = c.height / 2 - p[1] * view.s; }
    side(); redraw();
  }
  function openRoom(a) {
    const r = byRoom.get(a).room;
    ctx.showScene(r.scene, a);
  }

  // ---- wiring
  function resize() {
    const c = canvas(), r = $('worldwrap').getBoundingClientRect();
    c.width = Math.max(100, Math.floor(r.width)); c.height = Math.max(100, Math.floor(r.height));
    if (g) redraw();
  }
  function init(c) {
    ctx = c;
    const cv = canvas();
    cv.onwheel = e => {
      if (!g) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.exp(-e.deltaY * 0.0015), ns = Math.max(0.03, Math.min(2.5, view.s * k));
      view.x = mx - (mx - view.x) * ns / view.s; view.y = my - (my - view.y) * ns / view.s; view.s = ns;
      redraw();
    };
    cv.onmousedown = e => { dragging = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; };
    window.addEventListener('mouseup', () => { dragging = null; });
    cv.onmousemove = e => {
      if (!g) return;
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      if (dragging) {
        const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) dragging.moved = true;
        view.x = dragging.vx + dx; view.y = dragging.vy + dy; redraw();
        return;
      }
      const a = nodeAt(mx, my);
      if (a !== hover) { hover = a; cv.style.cursor = a !== null ? 'pointer' : 'grab'; redraw(); }
      if (a !== null) { const r2 = byRoom.get(a).room; ctx.status(tx('room') + ' $' + hex(a, 6) + ', ' + tx('scene') + ' ' + r2.scene + ', ' + byRoom.get(a).out.length + ' ' + tx('exits') + ', ' + tx('entrances') + ' ' + r2.entrances.join(', ')); }
    };
    cv.onclick = e => {
      if (!g || (dragging && dragging.moved)) return;
      const r = cv.getBoundingClientRect(), a = nodeAt(e.clientX - r.left, e.clientY - r.top);
      select(a, false);
    };
    cv.ondblclick = e => {
      if (!g) return;
      const r = cv.getBoundingClientRect(), a = nodeAt(e.clientX - r.left, e.clientY - r.top);
      if (a !== null) openRoom(a);
    };
    for (const id of ['wl-exit', 'wl-script', 'wl-only', 'wl-thumbs', 'wl-labels']) $(id).onchange = redraw;
    $('wl-fit').onclick = () => { if (g) { fit(); redraw(); } };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (active) resize(); }).observe($('worldwrap'));
  }
  function show(on) {
    active = on;
    $('mapcol').classList.toggle('world', on);
    $('worldwrap').hidden = !on;
    $('worldtools').hidden = !on;
    if (!on) return;
    resize();
    if (ensure()) {
      fit(); side(); redraw();
      const ex = g.edges.filter(e => e.kind === 'exit').length;
      $('wl-stat').textContent = g.rooms.length + ' ' + tx('rooms') + ', ' + ex + ' + ' + (g.edges.length - ex) + ' ' + tx('links') + ', ' + g.components.length + ' ' + tx('groups');
    }
  }

  root.SRWorld = { init, show, reset, invalidate, select, get graph() { return g; }, get layout() { return lay; }, view, get sel() { return sel; } };
})(window);
