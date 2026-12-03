// EarthBound editor: world map viewer, painting, sector attributes, tilesets, undo/redo, Problems, Save ROM / project.
// Layout and workflow follow the Shadowrun editor (header, tool bar, side tabs with property boxes, status line, help window).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const tx = (s) => EBI.tx(s);
  const { MAP_W, MAP_H, SEC_COLS, SEC_ROWS } = EBM;
  const ZOOMS = [0.125, 0.25, 0.5, 1, 2, 3];
  const COLL_COLORS = { 0x80: [255, 0, 0], 0x90: [255, 128, 0], 0x82: [255, 60, 120], 0x84: [255, 0, 160], 0x04: [0, 200, 0], 0x08: [0, 130, 255],
    0x0C: [0, 0, 255], 0x10: [255, 255, 0], 0x01: [200, 0, 200], 0x03: [255, 0, 255], 0x09: [0, 220, 220], 0x0F: [255, 160, 0], 0x0B: [120, 120, 255], 0x0D: [0, 120, 0] };
  const collCss = (b, a) => { const c = COLL_COLORS[b] || [255, 255, 255]; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a || 0.4) + ')'; };

  let model = null, map = null, ident = null, fileName = '';
  let zi = 3, vx = 0, vy = 0, tool = 'select', brush = 0, sel = null, hover = null, layer = 0, hlTileset = -1;
  let tsStats = [], editedList = [], lastBuildErrors = [], version = 0, worldOn = false;
  const secCache = new Map();
  let framePending = false;
  const cv = $('view'), ctx = cv.getContext('2d');
  const flags = { zoneMetric: 'id', zoneState: 'clear', zones: false, coll: false, sgrid: true, grid: true, tgrid: false, edits: true, npcs: true, npcIds: false, doors: true };

  // ---------------------------------------------------------------- helpers
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] === true) e.setAttribute(k, ''); else if (attrs[k] !== false) e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  const fld = (label, ...v) => el('div', { class: 'fld' }, el('label', {}, label), el('div', { class: 'v' }, ...v));
  const hex = (n, w) => '$' + n.toString(16).toUpperCase().padStart(w || 2, '0');
  function msg(s, cls) { const e = $('status'); e.textContent = s || ''; e.className = cls || ''; }
  function download(bytes, name, type) {
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([bytes], { type: type || 'application/octet-stream' }));
    a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  function schedule() { if (!framePending) { framePending = true; requestAnimationFrame(draw); } }

  // ---------------------------------------------------------------- sector cache + drawing
  function sectorCanvas(sx, sy, lyr) {
    const ly = lyr === undefined ? layer : lyr, k = ly * 10000 + sy * SEC_COLS + sx;
    let c = secCache.get(k);
    if (!c) {
      c = document.createElement('canvas'); c.width = 256; c.height = 128;
      const img = new ImageData(256, 128);
      map.renderRegion(sx * 8, sy * 4, 8, 4, new Uint32Array(img.data.buffer), ly);
      c.getContext('2d').putImageData(img, 0, 0);
      secCache.set(k, c);
    }
    return c;
  }
  function draw() {
    framePending = false;
    ctx.fillStyle = '#10111a'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (!model) return;
    const z = ZOOMS[zi], W = cv.width, H = cv.height;
    const X = (wx) => Math.round((wx - vx) * z), Y = (wy) => Math.round((wy - vy) * z);
    const sx0 = Math.max(0, Math.floor(vx / 256)), sx1 = Math.min(SEC_COLS - 1, Math.floor((vx + W / z) / 256));
    const sy0 = Math.max(0, Math.floor(vy / 128)), sy1 = Math.min(SEC_ROWS - 1, Math.floor((vy + H / z) / 128));
    const t0 = performance.now(); let more = false;
    ctx.imageSmoothingEnabled = z < 1;
    for (let sy = sy0; sy <= sy1; sy++) for (let sx = sx0; sx <= sx1; sx++) {
      const x0 = X(sx * 256), x1 = X((sx + 1) * 256), y0 = Y(sy * 128), y1 = Y((sy + 1) * 128);
      if (!secCache.has(layer * 10000 + sy * SEC_COLS + sx) && performance.now() - t0 > 12) { more = true; ctx.fillStyle = '#15171f'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); continue; }
      ctx.drawImage(sectorCanvas(sx, sy), x0, y0, x1 - x0, y1 - y0);
    }
    if (more) schedule();
    // sectors of the highlighted tileset
    if (hlTileset >= 0 && tsStats[hlTileset]) {
      ctx.fillStyle = 'rgba(124,204,255,.28)'; ctx.strokeStyle = 'rgba(124,204,255,.9)'; ctx.lineWidth = 1;
      for (const s of tsStats[hlTileset].sectors) {
        if (s.sx < sx0 || s.sx > sx1 || s.sy < sy0 || s.sy > sy1) continue;
        ctx.fillRect(X(s.sx * 256), Y(s.sy * 128), X((s.sx + 1) * 256) - X(s.sx * 256), Y((s.sy + 1) * 128) - Y(s.sy * 128));
        ctx.strokeRect(X(s.sx * 256) + .5, Y(s.sy * 128) + .5, X((s.sx + 1) * 256) - X(s.sx * 256) - 1, Y((s.sy + 1) * 128) - Y(s.sy * 128) - 1);
      }
    }
    // story state (the map's story slider wins over the zone state chosen in the Stats tab)
    // enemy zones: the 64 x 64 px cells of the overworld enemy placement map (docs/formats/DATA.md)
    if (flags.zones && z >= 0.125) {
      const zx0 = Math.max(0, Math.floor(vx / 64)), zx1 = Math.min(127, Math.floor((vx + W / z) / 64)), zy0 = Math.max(0, Math.floor(vy / 64)), zy1 = Math.min(159, Math.floor((vy + H / z) / 64));
      ctx.font = '11px monospace'; ctx.textBaseline = 'top';
      for (let zy = zy0; zy <= zy1; zy++) for (let zx = zx0; zx <= zx1; zx++) {
        const id = model.data.get('cell', zy * 128 + zx, 'id'); if (!id) continue;
        if (flags.zoneMetric === 'id') ctx.fillStyle = 'hsla(' + (id * 47) % 360 + ',85%,55%,.38)';
        else { const c = EBStatsTab.zoneColor(flags.zoneMetric, zoneState(), zy * 128 + zx); if (!c) continue; ctx.fillStyle = c; ctx.globalAlpha = 0.6; }
        ctx.fillRect(X(zx * 64), Y(zy * 64), X(zx * 64 + 64) - X(zx * 64), Y(zy * 64 + 64) - Y(zy * 64)); ctx.globalAlpha = 1;
        if (z >= 0.5) { let lab = String(id); if (flags.zoneMetric !== 'id') { const zv = EBStatsTab.zones(flags.zoneMetric, zoneState()).v[zy * 128 + zx]; lab = '#' + id + ' ' + (flags.zoneMetric === 'rate' ? zv + '%' : Math.round(zv)); } ctx.fillStyle = '#fff'; ctx.fillText(lab, X(zx * 64) + 3, Y(zy * 64) + 2); }
      }
      if (sel && z >= 0.25) { const zx = sel.x >> 1, zy = sel.y >> 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(X(zx * 64) + 1, Y(zy * 64) + 1, X(zx * 64 + 64) - X(zx * 64) - 2, Y(zy * 64 + 64) - Y(zy * 64) - 2); }
    }
    // collision overlay (zoom >= 100 %)
    if (flags.coll && z >= 1) {
      const mx0 = Math.max(0, Math.floor(vx / 32)), mx1 = Math.min(MAP_W - 1, Math.floor((vx + W / z) / 32));
      const my0 = Math.max(0, Math.floor(vy / 32)), my1 = Math.min(MAP_H - 1, Math.floor((vy + H / z) / 32));
      for (let my = my0; my <= my1; my++) for (let mx = mx0; mx <= mx1; mx++) {
        const Yt = map.tilesetOfGroup(map.sectorAttr(mx >> 3, my >> 2) >> 3); if (!Yt) continue;
        const blk = map.collisionBlock(Yt, map.metatile(mx, my));
        for (let i = 0; i < 16; i++) {
          const b = blk[i]; if (!b) continue;
          ctx.fillStyle = collCss(b);
          const wx = mx * 32 + (i & 3) * 8, wy = my * 32 + (i >> 2) * 8;
          ctx.fillRect(X(wx), Y(wy), X(wx + 8) - X(wx), Y(wy + 8) - Y(wy));
        }
      }
    }
    const lines = (step, color, ox, oy) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = Math.ceil(vx / step) * step; x < vx + W / z; x += step) { const p = X(x) + .5; ctx.moveTo(p, 0); ctx.lineTo(p, H); }
      for (let y = Math.ceil(vy / (oy || step)) * (oy || step); y < vy + H / z; y += (oy || step)) { const p = Y(y) + .5; ctx.moveTo(0, p); ctx.lineTo(W, p); }
      ctx.stroke();
    };
    if (flags.tgrid && z >= 2) lines(8, 'rgba(255,255,255,.08)');
    if (flags.grid && z >= 1) lines(32, 'rgba(255,255,255,.14)');
    if (flags.sgrid && z >= 0.25) lines(256, 'rgba(255,230,80,.45)', 0, 128);
    // edited sectors
    if (flags.edits && editedList.length) {
      ctx.strokeStyle = 'rgba(255,150,40,.95)'; ctx.lineWidth = 2;
      for (const e of editedList) { if (e.sx < sx0 || e.sx > sx1 || e.sy < sy0 || e.sy > sy1) continue; ctx.strokeRect(X(e.sx * 256) + 1, Y(e.sy * 128) + 1, X((e.sx + 1) * 256) - X(e.sx * 256) - 2, Y((e.sy + 1) * 128) - Y(e.sy * 128) - 2); }
    }
    if (flags.doors) drawDoors(X, Y, z, W, H);
    if (flags.npcs) drawNpcs(X, Y, z, W, H);
    const box = (cx, cy, w, h, col) => { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(X(cx * 32) + 1, Y(cy * 32) + 1, X((cx + w) * 32) - X(cx * 32) - 2, Y((cy + h) * 32) - Y(cy * 32) - 2); };
    if (sel) { box((sel.x >> 3) * 8, (sel.y >> 2) * 4, 8, 4, 'rgba(124,204,255,.75)'); box(sel.x, sel.y, 1, 1, '#fff'); }
    if (hover) { const n = tool === 'paint' ? +$('brushSize').value : 1, b = brushRect(hover.x, hover.y, n); box(b.x, b.y, n, n, tool === 'paint' ? '#fc6' : 'rgba(255,255,255,.6)'); }
  }
  function brushRect(cx, cy, n) { const o = Math.floor((n - 1) / 2); return { x: cx - o, y: cy - o }; }
  function invalidate(ops) {
    for (const op of ops) { if (op.t === 'rec') continue; const k = op.t === 'mt' ? (op.y >> 2) * SEC_COLS + (op.x >> 3) : op.sy * SEC_COLS + op.sx; for (let l = 0; l < 3; l++) secCache.delete(l * 10000 + k); }
  }

  // ---------------------------------------------------------------- view control
  function resize() { const r = $('stage').getBoundingClientRect(); cv.width = Math.max(1, Math.floor(r.width)); cv.height = Math.max(1, Math.floor(r.height)); schedule(); }
  function clampView() { const z = ZOOMS[zi]; vx = Math.min(MAP_W * 32 - 64, Math.max(64 - cv.width / z, vx)); vy = Math.min(MAP_H * 32 - 64, Math.max(64 - cv.height / z, vy)); }
  function goTo(x, y, select) {
    if (view !== 'map') setView('map');
    const z = ZOOMS[zi]; vx = x * 32 + 16 - cv.width / z / 2; vy = y * 32 + 16 - cv.height / z / 2; clampView(); if (select !== false) sel = { x, y }; refreshAll(); schedule();
  }
  function setZoom(n, mx, my) {
    n = Math.min(ZOOMS.length - 1, Math.max(0, n)); if (mx == null) { mx = cv.width / 2; my = cv.height / 2; }
    const z = ZOOMS[zi], wx = vx + mx / z, wy = vy + my / z; zi = n; vx = wx - mx / ZOOMS[zi]; vy = wy - my / ZOOMS[zi]; clampView(); $('zoom').value = String(zi); schedule();
  }
  function worldOverview() { zi = 0; $('zoom').value = '0'; vx = (MAP_W * 32 - cv.width / ZOOMS[0]) / 2; vy = 0; clampView(); schedule(); }
  function cellAt(ev) {
    const r = cv.getBoundingClientRect(), z = ZOOMS[zi], wx = vx + (ev.clientX - r.left) / z, wy = vy + (ev.clientY - r.top) / z;
    return { x: Math.floor(wx / 32), y: Math.floor(wy / 32), wx: Math.floor(wx), wy: Math.floor(wy) };
  }
  const inMap = (c) => c.x >= 0 && c.y >= 0 && c.x < MAP_W && c.y < MAP_H;

  // ---------------------------------------------------------------- mouse / keyboard
  let drag = null, spaceDown = false, painting = false, lastPaint = null, npcDrag = null, doorDrag = null;
  function paintCell(c) {
    const n = +$('brushSize').value, b = brushRect(c.x, c.y, n), cells = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push({ x: b.x + i, y: b.y + j });
    const m = model.paint(cells, brush); if (m) msg(tx('Refused: ') + m, 'warn');
  }
  function paintLine(a, b) {
    let x = a.x, y = a.y; const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1; let e = dx - dy;
    for (;;) { paintCell({ x, y }); if (x === b.x && y === b.y) break; const e2 = 2 * e; if (e2 > -dy) { e -= dy; x += sx; } if (e2 < dx) { e += dx; y += sy; } }
  }
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('mousedown', (e) => {
    if (!model) return;
    const c = cellAt(e);
    if (e.button === 1 || e.button === 2 || spaceDown) { drag = { x: e.clientX, y: e.clientY, vx, vy }; cv.classList.add('grab'); e.preventDefault(); return; }
    if (e.button !== 0 || !inMap(c)) return;
    if (e.altKey) { pick(c); return; }
    if (tool === 'paint') { model.beginStroke(); painting = true; lastPaint = c; paintCell(c); }
    else {
      const di = doorAt(c.wx, c.wy), ni = di >= 0 ? -1 : npcAt(c.wx, c.wy);
      if (di >= 0) { selDoor = di; selNpc = -1; const d = model.door(di); doorDrag = { i: di, wx: c.wx, wy: c.wy, cx: d.cx, cy: d.cy }; model.beginStroke(); sel = { x: d.cx >> 2, y: d.cy >> 2 }; }
      else if (ni >= 0) { selDoor = -1; selNpc = ni; const p = model.placement(ni); npcDrag = { i: ni, wx: c.wx, wy: c.wy, x: p.x, y: p.y }; model.beginStroke(); sel = { x: p.x >> 5, y: p.y >> 5 }; }
      else { selNpc = -1; selDoor = -1; sel = { x: c.x, y: c.y }; }
      refreshAll(); schedule();
    }
  });
  window.addEventListener('mousemove', (e) => {
    if (!model) return;
    if (doorDrag) {
      const c = cellAt(e), d = model.door(doorDrag.i);
      const ncx = Math.max(d.ax * 32, Math.min(d.ax * 32 + 31, doorDrag.cx + ((c.wx - doorDrag.wx) >> 3))), ncy = Math.max(d.ay * 32, Math.min(d.ay * 32 + 31, doorDrag.cy + ((c.wy - doorDrag.wy) >> 3)));
      model.moveDoor(doorDrag.i, ncx, ncy); schedule(); return;
    }
    if (npcDrag) {
      const c = cellAt(e), p = model.placement(npcDrag.i); let nx = npcDrag.x + c.wx - npcDrag.wx, ny = npcDrag.y + c.wy - npcDrag.wy;
      if (e.shiftKey) { nx = Math.round(nx / 8) * 8; ny = Math.round(ny / 8) * 8; }
      nx = Math.max(p.ax * 256, Math.min(p.ax * 256 + 255, nx)); ny = Math.max(p.ay * 256, Math.min(p.ay * 256 + 255, ny));
      model.editPlacement(npcDrag.i, { x: nx, y: ny }); schedule(); return;
    }
    if (drag) { const z = ZOOMS[zi]; vx = drag.vx - (e.clientX - drag.x) / z; vy = drag.vy - (e.clientY - drag.y) / z; clampView(); schedule(); return; }
    if (e.target !== cv && !painting) return;
    const c = cellAt(e); hover = inMap(c) ? c : null;
    if (hover) {
      const i = map.cellInfo(c.x, c.y), blk = i.Y ? map.collisionBlock(i.Y, i.mt) : null;
      $('cursor').textContent = 'x ' + c.x + ' y ' + c.y + ' | px ' + c.wx + ',' + c.wy + ' | sector ' + (c.x >> 3) + ',' + (c.y >> 2) + ' | tileset ' + i.Y + ' | metatile ' + i.mt + (blk ? ' | coll ' + hex(blk[((c.wy >> 3) & 3) * 4 + ((c.wx >> 3) & 3)]) : '') + (function () { const zid = model.data.get('cell', (c.wy >> 6) * 128 + (c.wx >> 6), 'id'); return zid ? ' | zone ' + zid : ''; })() + (function () { const ni = npcAt(c.wx, c.wy); const di = doorAt(c.wx, c.wy); return (ni >= 0 ? ' | NPC ' + model.placement(ni).npc : '') + (di >= 0 ? ' | ' + tx(EBD.TYPE_NAMES[model.door(di).type] || 'hotspot') : ''); })();
    }
    if (painting && hover) { paintLine(lastPaint, hover); lastPaint = hover; }
    schedule();
  });
  window.addEventListener('mouseup', () => { drag = null; cv.classList.remove('grab'); if (painting) { painting = false; model.endStroke(); refreshAll(); } if (npcDrag) { npcDrag = null; model.endStroke(); refreshAll(); schedule(); } if (doorDrag) { doorDrag = null; model.endStroke(); refreshAll(); schedule(); } });
  cv.addEventListener('mouseleave', () => { hover = null; schedule(); });
  cv.addEventListener('wheel', (e) => { if (!model) return; e.preventDefault(); const r = cv.getBoundingClientRect(); setZoom(zi + (e.deltaY < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  function pick(c) { brush = map.metatile(c.x, c.y); palKey = ''; refreshCell(); drawPalette(); msg(tx('Brush metatile') + ' ' + brush); }
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; });
  window.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (e.key === 'F1') { e.preventDefault(); toggleHelp(); return; }
    if (e.key === 'Escape' && $('help').hidden && view !== 'map' && !typing) { setView('map'); return; }
    if (!e.ctrlKey && !e.metaKey && EBBattle.onKey(e)) { e.preventDefault(); return; }
    if (worldOn && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) {
      if (e.key === 'w' || e.key === 'W') toggleWorld(false); else if (e.key === 'f' || e.key === 'F') EBWorld.fit();
      if (e.key !== 'F1') return;
    }
    if (e.key === 'Escape') { if (!$('help').hidden) { $('help').hidden = true; return; } if (sel || selNpc >= 0 || selDoor >= 0) { sel = null; selNpc = -1; selDoor = -1; refreshAll(); schedule(); } return; }
    if (!model) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 's') { e.preventDefault(); saveRom(); } else if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); }
      return;
    }
    if (typing) return;
    if (view !== 'map') return;          // the map keys only act on the map view
    if (e.code === 'Space') { spaceDown = true; e.preventDefault(); return; }
    if (selDoor >= 0 && /^Arrow/.test(e.key)) {
      const d = model.door(selDoor);
      const m = model.moveDoor(selDoor, d.cx + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0), d.cy + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0));
      if (m) msg(tx('Refused: ') + m, 'warn'); e.preventDefault(); refreshAll(); schedule(); return;
    }
    if (selNpc >= 0 && /^Arrow/.test(e.key)) {
      const p = model.placement(selNpc), d = e.shiftKey ? 8 : 1;
      const m = model.editPlacement(selNpc, { x: p.x + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0), y: p.y + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0) });
      if (m) msg(tx('Refused: ') + m, 'warn'); e.preventDefault(); refreshAll(); schedule(); return;
    }
    const step = 64 / ZOOMS[zi];
    if (e.key === 'ArrowLeft') vx -= step; else if (e.key === 'ArrowRight') vx += step; else if (e.key === 'ArrowUp') vy -= step; else if (e.key === 'ArrowDown') vy += step;
    else if (e.key === '+' || e.key === '=') setZoom(zi + 1); else if (e.key === '-') setZoom(zi - 1);
    else if (e.key === 'v' || e.key === 'V') setTool('select'); else if (e.key === 'b' || e.key === 'B') setTool('paint');
    else if (e.key === 'o' || e.key === 'O') worldOverview();
    else if (e.key === 'w' || e.key === 'W') { toggleWorld(true); return; }
    else if (e.key === 'e' || e.key === 'E') { $('cZones').checked = !$('cZones').checked; flags.zones = $('cZones').checked; }
    else if (e.key === 'c' || e.key === 'C') { $('cColl').checked = !$('cColl').checked; flags.coll = $('cColl').checked; }
    else if (e.key === 'g' || e.key === 'G') { $('cSgrid').checked = !$('cSgrid').checked; flags.sgrid = $('cSgrid').checked; $('cGrid').checked = flags.sgrid; flags.grid = flags.sgrid; }
    else if (e.key === 'l' || e.key === 'L') setLayer((layer + 1) % 3);
    else if (e.key === 'i' || e.key === 'I') { if (hover) pick(hover); }
    else if (e.key === 'n' || e.key === 'N') { $('cNpcs').checked = !$('cNpcs').checked; flags.npcs = $('cNpcs').checked; }
    else if (e.key === 'd' || e.key === 'D') { $('cDoors').checked = !$('cDoors').checked; flags.doors = $('cDoors').checked; }
    else if (e.key === 'Delete' && selDoor >= 0) { model.resetDoor(selDoor); refreshAll(); schedule(); return; }
    else if (e.key === 'Delete' && selNpc >= 0) { model.resetPlacement(selNpc); refreshAll(); schedule(); return; }
    else if (e.key === 'Delete') { if (sel) { model.resetCells([sel]); refreshAll(); schedule(); } return; }
    else if (/^[1-4]$/.test(e.key)) $('brushSize').value = e.key;
    clampView(); schedule();
  });
  window.addEventListener('beforeunload', (e) => { if (model && model.dirty()) { e.preventDefault(); e.returnValue = ''; } });
  function setTool(t) { tool = t; $('tSel').classList.toggle('on', t === 'select'); $('tPaint').classList.toggle('on', t === 'paint'); schedule(); }
  function setLayer(l) { layer = l; $('layerSel').value = String(l); schedule(); }

  // ---------------------------------------------------------------- side panel
  function refreshAll() {
    editedList = model ? model.editedSectors() : [];
    refreshCell(); drawPalette(); refreshProblems(); refreshInfo(); refreshNpcs(); updateButtons(); EBDataTab.refresh(); EBMusic.changed(); EBBattle.changed();
  }
  function updateButtons() {
    const has = !!model, d = has && model.dirty();
    $('bUndo').disabled = !has || !model.undoStack.length; $('bRedo').disabled = !has || !model.redoStack.length;
    $('bDebug').disabled = !has; $('bDebug').classList.toggle('on', has && model.patchOn('debugMenu'));
    $('bSaveRom').disabled = !d; $('bSaveProj').disabled = !d; $('bOpenProj').disabled = !has;
    $('edcount').textContent = d ? [[model.mt.size, tx('cells')], [model.sec.size, tx('sectors')], [model.pl.size, 'NPCs'], [model.dr.size + model.ds.size, tx('doors')], [model.rec.size, tx('data fields')], [model.pt.size, tx('patches')], [model.au.size, tx('song bytes')]].filter((q) => q[0]).map((q) => q[0] + ' ' + q[1]).join(', ') : '';
  }
  function metatileCanvas(g, v, m, scale) {
    const c = el('canvas', { class: 'px', width: 32, height: 32 }); c.style.width = c.style.height = 32 * scale + 'px';
    const img = new ImageData(32, 32); new Uint32Array(img.data.buffer).set(map.metatileImage(g, v, m)); c.getContext('2d').putImageData(img, 0, 0); return c;
  }
  function refreshCell() {
    const p = $('p-cell'); p.textContent = '';
    if (!model) return;
    p.append(el('div', { class: 'hint' }, tx('Select a cell on the map to see its properties.')));
    if (!sel) { p.append(brushBox(null)); return; }
    const i = map.cellInfo(sel.x, sel.y), ts = map.tileset(i.Y), sx = sel.x >> 3, sy = sel.y >> 2;
    p.firstChild.remove();
    if (selDoor >= 0) p.append(doorBox());
    if (selNpc >= 0) p.append(npcBox());
    // --- enemy zone box (64 x 64 px cell of the enemy placement map = 2 x 2 metatiles)
    const zx = sel.x >> 1, zy = sel.y >> 1, zi0 = zy * 128 + zx, zid = model.data.get('cell', zi0, 'id');
    const zIn = el('input', { type: 'number', class: 'num', min: 0, max: 202, value: zid, onchange: (e) => { const m = model.setField('cell', zi0, 'id', +e.target.value); if (m) msg(tx('Refused: ') + tx(m), 'warn'); refreshAll(); schedule(); } });
    const zbox = el('div', { class: 'props' }, el('h4', {}, tx('Enemy zone') + ' ' + zx + ', ' + zy),
      fld(tx('placement id'), zIn, ' / 202'),
      fld(tx('enemies'), (function () { if (!zid) return tx('none'); const r = model.data.record('spawn', zid), gs = Object.keys(r).filter((k) => k[0] === 'g').map((k) => model.data.groupList(r[k])[0]).map((q) => model.data.get('enemy', q[1], 'name')); return gs.join(', ') + ' (' + r.rate + ' % / ' + r.rateflag + ' %)'; })()));
    zbox.append(el('div', { class: 'acts' }, el('button', { disabled: !zid, onclick: () => EBDataTab.open('spawn', zid) }, tx('Open spawn record')),
      el('button', { disabled: !model.recEdited('cell', zi0), onclick: () => { model.resetRecord('cell', zi0); refreshAll(); schedule(); } }, tx('Reset zone')),
      el('label', {}, el('input', { type: 'checkbox', checked: flags.zones, onchange: (e) => { flags.zones = e.target.checked; $('cZones').checked = flags.zones; schedule(); } }), tx('show zones'))));
    // --- cell box
    const mtIn = el('input', { type: 'number', class: 'num', min: 0, max: 1023, value: i.mt, onchange: (e) => { const m = model.paint([sel], +e.target.value); if (m) msg(tx('Refused: ') + m, 'warn'); refreshAll(); schedule(); } });
    const cellBox = el('div', { class: 'props' }, el('h4', {}, tx('Cell') + ' ' + sel.x + ', ' + sel.y),
      fld(tx('world pixel'), sel.x * 32 + ', ' + sel.y * 32), fld(tx('metatile'), mtIn, ' / ' + Math.max(0, ts.nMts - 1)));
    if (ts.nMts && i.mt < ts.nMts) {
      const blk = map.collisionBlock(i.Y, i.mt), cg = el('div', { id: 'coll' });
      for (let k = 0; k < 16; k++) { const d = el('div', {}, blk[k] ? hex(blk[k]) : '.'); if (blk[k]) d.style.background = collCss(blk[k], 0.55); cg.append(d); }
      cellBox.append(el('div', { class: 'row' }, metatileCanvas(i.g, i.v, i.mt, 2), el('div', {}, el('div', { class: 'hint' }, tx('Collision of this metatile (4x4 cells of 8 px)')), cg)));
      const lg = el('div', { id: 'lay' });
      for (let k = 0; k < 16; k++) { const t = ts.mts[i.mt * 16 + k] & 0x3FF, fg = t < EBM.FG_TILES, d = el('div', { title: fg ? tx('foreground tile (also on BG2)') : tx('background tile (BG1 only)') }, t.toString(16).toUpperCase().padStart(3, '0')); if (fg) d.style.background = 'rgba(255,200,80,.3)'; lg.append(d); }
      cellBox.append(el('div', { class: 'hint' }, tx('Tiles of this metatile (tinted = also on BG2, tile below $180)')), lg);
    }
    const same = model.baseMap.metatile(sel.x, sel.y) === i.mt;
    cellBox.append(el('div', { class: 'acts' },
      el('button', { onclick: () => { brush = i.mt; palKey = ''; refreshAll(); } }, tx('Use as brush')),
      el('button', { disabled: same, onclick: () => { model.resetCells([sel]); refreshAll(); schedule(); msg(tx('Reset') + ': ' + sel.x + ',' + sel.y); } }, tx('Reset cell'))));
    p.append(cellBox, zbox);
    // --- sector box
    const gSel = el('select', { onchange: () => { model.setSector(sx, sy, +gSel.value, +vSel.value); refreshAll(); schedule(); } });
    for (let g = 0; g < 32; g++) { const Y = map.tilesetOfGroup(g); gSel.append(el('option', { value: g }, g + ' -> ' + tx('Tileset') + ' ' + Y + (Y ? ' (' + map.tileset(Y).nMts + ')' : ' (' + tx('no graphics') + ')'))); }
    gSel.value = i.g;
    const nv = model.variantCount(i.g), vSel = el('select', { onchange: () => { model.setSector(sx, sy, +gSel.value, +vSel.value); refreshAll(); schedule(); } });
    for (let v = 0; v < 8; v++) vSel.append(el('option', { value: v }, v + (v >= nv ? ' ' + tx('(not stored)') : '')));
    vSel.value = i.v;
    const secBox = el('div', { class: 'props' }, el('h4', {}, tx('Sector') + ' ' + sx + ', ' + sy + '  (' + hex(i.attr) + ')'),
      fld(tx('tileset group'), gSel), fld(tx('tileset'), i.Y ? i.Y + ' (' + ts.nMts + ' ' + tx('metatiles') + ', ' + ts.nTiles + ' ' + tx('tiles') + ')' : tx('no graphics')),
      fld(tx('palette variant'), vSel), fld(tx('variants stored'), '' + nv));
    const sdiff = model.sectorCells(sx, sy).some((c) => model.baseMap.metatile(c.x, c.y) !== map.metatile(c.x, c.y)) || model.baseMap.sectorAttr(sx, sy) !== i.attr;
    secBox.append(el('div', { class: 'acts' },
      el('button', { disabled: !ts.nMts || brush >= ts.nMts, onclick: () => { const m = model.fillSector(sx, sy, brush); msg(m ? tx('Refused: ') + m : tx('Filled') + ' ' + sx + ',' + sy, m ? 'warn' : ''); refreshAll(); schedule(); } }, tx('Fill sector with brush') + ' (' + brush + ')'),
      el('button', { disabled: !sdiff, class: 'danger', onclick: () => { model.resetSector(sx, sy); refreshAll(); schedule(); msg(tx('Reset') + ': ' + tx('Sector') + ' ' + sx + ',' + sy); } }, tx('Reset sector'))));
    p.append(secBox, brushBox(i));
  }
  function brushBox(i) {
    const b = el('div', { class: 'props' }, el('h4', {}, tx('Brush metatile') + ' ' + brush));
    const s = i || (sel ? map.cellInfo(sel.x, sel.y) : null) || (function () { const c = palSector(), a = map.sectorAttr(c.sx, c.sy); return { g: a >> 3, v: a & 7, Y: map.tilesetOfGroup(a >> 3) }; })();
    if (map.tileset(s.Y).nMts > brush) b.append(metatileCanvas(s.g, s.v, brush, 2));
    b.append(el('div', { class: 'hint' }, tx('Pick a brush metatile, switch to Paint (B) and drag on the map.')));
    return b;
  }
  // metatile palette of the selected sector's tileset
  const palCv = $('pal'); let palKey = '';
  function palSector() { if (sel) return { sx: sel.x >> 3, sy: sel.y >> 2 }; return { sx: Math.max(0, Math.min(31, Math.floor((vx + cv.width / ZOOMS[zi] / 2) / 256))), sy: Math.max(0, Math.min(79, Math.floor((vy + cv.height / ZOOMS[zi] / 2) / 128))) }; }
  function drawPalette() {
    if (!model) return;
    const s = palSector(), a = map.sectorAttr(s.sx, s.sy), g = a >> 3, v = a & 7, Y = map.tilesetOfGroup(g), ts = map.tileset(Y);
    $('tilesHint').textContent = tx('Tileset') + ' ' + Y + ' (' + ts.nMts + ' ' + tx('metatiles') + '), ' + tx('Sector') + ' ' + s.sx + ',' + s.sy + '. ' + tx('Pick a brush metatile, switch to Paint (B) and drag on the map.');
    const cols = 9, cell = 34, rows = Math.max(1, Math.ceil(ts.nMts / cols)), key = g + '_' + v + '_' + brush;
    if (key === palKey && palCv.height === rows * cell) return;
    palKey = key; palCv.width = cols * cell; palCv.height = rows * cell;
    const c = palCv.getContext('2d'); c.fillStyle = '#161828'; c.fillRect(0, 0, palCv.width, palCv.height);
    const img = new ImageData(32, 32), u = new Uint32Array(img.data.buffer);
    for (let m = 0; m < ts.nMts; m++) { u.set(map.metatileImage(g, v, m)); c.putImageData(img, (m % cols) * cell + 1, ((m / cols) | 0) * cell + 1); }
    if (brush < ts.nMts) { c.strokeStyle = '#fc6'; c.lineWidth = 2; c.strokeRect((brush % cols) * cell, ((brush / cols) | 0) * cell, cell, cell); }
  }
  palCv.addEventListener('click', (e) => {
    if (!model) return; const r = palCv.getBoundingClientRect(), s = palSector(), Y = map.tilesetOfGroup(map.sectorAttr(s.sx, s.sy) >> 3), n = map.tileset(Y).nMts;
    const id = (((e.clientY - r.top) / 34) | 0) * 9 + (((e.clientX - r.left) / 34) | 0); if (id < n) { brush = id; msg(tx('Brush metatile') + ' ' + id); palKey = ''; drawPalette(); refreshCell(); }
  });
  // --- Metatiles view: the metatiles of a tileset group / palette variant, big; hover = id, collision, uses; click = brush, double-click = brush + paint on the map
  let mtG = -1, mtV = 0, mtZoom = 2, mtCols = 16, mtHover = -1, mtUse = null, mtUseKey = '';
  function mtUses() {
    const key = version + '_' + mtG; if (mtUse && mtUseKey === key) return mtUse;
    const Y = map.tilesetOfGroup(mtG); mtUse = new Uint32Array(1024); mtUseKey = key;
    for (let sy = 0; sy < SEC_ROWS; sy++) for (let sx = 0; sx < SEC_COLS; sx++) {
      if (map.tilesetOfGroup(map.sectorAttr(sx, sy) >> 3) !== Y) continue;
      for (let y = sy * 4; y < sy * 4 + 4; y++) for (let x = sx * 8; x < sx * 8 + 8; x++) mtUse[map.metatile(x, y)]++;
    }
    return mtUse;
  }
  function showTiles(on) {
    $('mapcol').classList.toggle('tiles', on); $('tileswrap').hidden = !on; if (!on || !model) return;
    const s = palSector(), a = map.sectorAttr(s.sx, s.sy); mtG = a >> 3; mtV = a & 7; renderTilesView();
  }
  function renderTilesView() {
    const t = $('mttools'); if (!t || !model) return; t.innerHTML = '';
    const gSel = el('select', { onchange: () => { mtG = +gSel.value; mtV = 0; renderTilesView(); } });
    for (let g = 0; g < 32; g++) { const Y = map.tilesetOfGroup(g); gSel.append(el('option', { value: g }, g + ' -> ' + tx('Tileset') + ' ' + Y + (Y ? ' (' + map.tileset(Y).nMts + ')' : ' (' + tx('no graphics') + ')'))); }
    gSel.value = mtG;
    const nv = model.variantCount(mtG), vSel = el('select', { onchange: () => { mtV = +vSel.value; renderTilesView(); } });
    for (let v = 0; v < Math.max(1, nv); v++) vSel.append(el('option', { value: v }, String(v))); vSel.value = Math.min(mtV, Math.max(0, nv - 1)); mtV = +vSel.value;
    const zSel = el('select', { onchange: () => { mtZoom = +zSel.value; drawTilesView(); } }); for (const z of [1, 2, 3, 4]) zSel.append(el('option', { value: z }, z + 'x')); zSel.value = mtZoom;
    const s = palSector();
    t.append(el('label', {}, tx('tileset group') + ' ', gSel), el('label', {}, tx('palette variant') + ' ', vSel), el('label', {}, tx('zoom') + ' ', zSel),
      el('button', { title: tx('the group and palette of the selected sector'), onclick: () => { const a = map.sectorAttr(s.sx, s.sy); mtG = a >> 3; mtV = a & 7; renderTilesView(); } }, tx('Sector') + ' ' + s.sx + ',' + s.sy),
      el('label', {}, el('input', { type: 'checkbox', id: 'mtColl', checked: !!flags.mtColl, onchange: (e) => { flags.mtColl = e.target.checked; drawTilesView(); } }), el('span', {}, tx('collision'))),
      el('span', { class: 'hint' }, tx('click = brush, double-click = brush + paint on the map')));
    drawTilesView();
  }
  function drawTilesView() {
    const cvT = $('mtCanvas'); if (!cvT || !model) return;
    const Y = map.tilesetOfGroup(mtG), n = Y ? map.tileset(Y).nMts : 0, cs = 32 * mtZoom + 2, body = $('mtBody');
    mtCols = Math.max(4, Math.floor(((body && body.clientWidth) || 800) - 24) / cs | 0);
    cvT.width = mtCols * cs; cvT.height = Math.max(1, Math.ceil(n / mtCols)) * cs;
    const c = cvT.getContext('2d'); c.fillStyle = '#161828'; c.fillRect(0, 0, cvT.width, cvT.height); c.imageSmoothingEnabled = false;
    const img = new ImageData(32, 32), u = new Uint32Array(img.data.buffer), tmp = document.createElement('canvas'); tmp.width = 32; tmp.height = 32; const tc = tmp.getContext('2d');
    const uses = mtUses();
    for (let m = 0; m < n; m++) {
      u.set(map.metatileImage(mtG, mtV, m)); tc.putImageData(img, 0, 0);
      const x = (m % mtCols) * cs + 1, y = ((m / mtCols) | 0) * cs + 1; c.drawImage(tmp, x, y, 32 * mtZoom, 32 * mtZoom);
      if (flags.mtColl) { const blk = map.collisionBlock(Y, m); for (let k = 0; k < 16; k++) if (blk[k]) { c.fillStyle = collCss(blk[k], 0.5); c.fillRect(x + (k & 3) * 8 * mtZoom, y + (k >> 2) * 8 * mtZoom, 8 * mtZoom, 8 * mtZoom); } }
      if (!uses[m]) { c.fillStyle = 'rgba(16,17,26,.55)'; c.fillRect(x, y, 32 * mtZoom, 32 * mtZoom); }
      if (mtZoom >= 2) { c.font = '10px monospace'; c.fillStyle = '#000'; c.fillText(String(m), x + 3, y + 11); c.fillStyle = '#fff'; c.fillText(String(m), x + 2, y + 10); }
    }
    if (brush < n && map.tilesetOfGroup(map.sectorAttr(palSector().sx, palSector().sy) >> 3) === Y) { c.strokeStyle = '#fc6'; c.lineWidth = 2; c.strokeRect((brush % mtCols) * cs + 1, ((brush / mtCols) | 0) * cs + 1, cs - 2, cs - 2); }
    $('mtInfo').textContent = tx('Tileset') + ' ' + Y + ': ' + n + ' ' + tx('metatiles') + ', ' + Array.from(uses.subarray(0, n)).filter((x) => !x).length + ' ' + tx('not used on the map (dimmed)');
  }
  function mtAt(e) { const cvT = $('mtCanvas'), r = cvT.getBoundingClientRect(), cs = 32 * mtZoom + 2, m = ((e.clientY - r.top) / cs | 0) * mtCols + ((e.clientX - r.left) / cs | 0), Y = map.tilesetOfGroup(mtG); return Y && m < map.tileset(Y).nMts && e.clientX - r.left < mtCols * cs ? m : -1; }
  function pickMt(m, paint) {
    const s = palSector(), Ysec = map.tilesetOfGroup(map.sectorAttr(s.sx, s.sy) >> 3), Y = map.tilesetOfGroup(mtG);
    brush = m; palKey = ''; mtHover = m; renderTileSel(); drawTilesView(); refreshCell();
    msg(tx('Brush metatile') + ' ' + m + (Y !== Ysec ? ' · ' + tx('note: the selected sector uses tileset') + ' ' + Ysec : ''), Y !== Ysec ? 'warn' : '');
    if (paint) { setTool('paint'); setView('map'); }
  }
  $('mtCanvas').addEventListener('click', (e) => { const m = mtAt(e); if (m >= 0) pickMt(m, false); });
  $('mtCanvas').addEventListener('dblclick', (e) => { const m = mtAt(e); if (m >= 0) pickMt(m, true); });
  $('mtCanvas').addEventListener('mousemove', (e) => {
    const m = mtAt(e); if (m < 0 || !model) return; const Y = map.tilesetOfGroup(mtG), blk = map.collisionBlock(Y, m);
    $('cursor').textContent = tx('metatile') + ' ' + m + ' | ' + tx('used') + ' ' + mtUses()[m] + 'x | coll ' + Array.from(blk).map((b) => b.toString(16).padStart(2, '0')).join(' ');
  });
  // side pane of the Metatiles view: the brush metatile big with its collision
  function renderTileSel() {
    const box = $('mtSel'); if (!box || !model) return; box.innerHTML = '';
    const g = mtG >= 0 ? mtG : map.sectorAttr(palSector().sx, palSector().sy) >> 3, Y = map.tilesetOfGroup(g); if (!Y || brush >= map.tileset(Y).nMts) return;
    const big = document.createElement('canvas'); big.width = 128; big.height = 128; big.className = 'px';
    const img = new ImageData(32, 32); new Uint32Array(img.data.buffer).set(map.metatileImage(g, mtG >= 0 ? mtV : 0, brush));
    const tmp = document.createElement('canvas'); tmp.width = 32; tmp.height = 32; tmp.getContext('2d').putImageData(img, 0, 0);
    const bc = big.getContext('2d'); bc.imageSmoothingEnabled = false; bc.drawImage(tmp, 0, 0, 128, 128);
    const blk = map.collisionBlock(Y, brush), grid = el('div', { id: 'coll' });
    for (let k = 0; k < 16; k++) grid.append(el('div', { style: blk[k] ? 'background:' + collCss(blk[k], 0.85) : '' }, hex(blk[k])));
    box.append(el('div', { class: 'props' }, el('h4', {}, tx('Brush') + ': ' + tx('metatile') + ' ' + brush + ' (' + tx('Tileset') + ' ' + Y + ')'),
      el('div', { class: 'row' }, big, el('div', {}, el('div', { class: 'hint' }, tx('collision (4 x 4 cells of 8 px)')), grid)),
      el('div', { class: 'hint' }, tx('used') + ' ' + mtUses()[brush] + 'x ' + tx('on the map')),
      el('div', { class: 'acts' }, el('button', { onclick: () => { setTool('paint'); setView('map'); } }, tx('Paint with it on the map')))));
  }
  // tilesets tab
  function computeTilesets() {
    tsStats = []; const groups = {};
    for (let g = 0; g < 32; g++) (groups[map.tilesetOfGroup(g)] = groups[map.tilesetOfGroup(g)] || []).push(g);
    for (let Y = 0; Y < 20; Y++) tsStats.push({ Y, groups: groups[Y] || [], sectors: [], nMts: 0, nTiles: 0 });
    for (let sy = 0; sy < SEC_ROWS; sy++) for (let sx = 0; sx < SEC_COLS; sx++) { const Y = map.tilesetOfGroup(map.sectorAttr(sx, sy) >> 3); if (tsStats[Y]) tsStats[Y].sectors.push({ sx, sy }); }
    for (const t of tsStats) { const ts = map.tileset(t.Y); t.nMts = ts.nMts; t.nTiles = ts.nTiles; }
  }
  function refreshTilesets() {
    const p = $('p-tilesets'); p.textContent = '';
    if (!model) return;
    p.append(el('div', { class: 'hint' }, tx('Click a tileset to highlight the sectors that use it; a chip jumps to the sector.')));
    const tb = el('tbody');
    for (const t of tsStats) {
      tb.append(el('tr', { class: t.Y === hlTileset ? 'sel' : '', onclick: () => { hlTileset = t.Y === hlTileset ? -1 : t.Y; refreshTilesets(); schedule(); } },
        el('td', {}, '' + t.Y), el('td', {}, t.groups.join(', ') || '-'), el('td', {}, '' + t.sectors.length), el('td', {}, t.nMts ? '' + t.nMts : tx('no graphics')), el('td', {}, t.nTiles ? '' + t.nTiles : '')));
    }
    p.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, tx('tileset')), el('th', {}, tx('groups')), el('th', {}, tx('sectors')), el('th', {}, tx('metatiles')), el('th', {}, tx('tiles')))), tb));
    if (hlTileset >= 0 && tsStats[hlTileset]) {
      const t = tsStats[hlTileset];
      p.append(el('h4', {}, tx('Sectors using tileset') + ' ' + t.Y + ' (' + t.sectors.length + ')'), el('button', { onclick: () => { hlTileset = -1; refreshTilesets(); schedule(); } }, tx('Clear highlight')));
      const box = el('div', { style: 'margin-top:6px' });
      for (const s of t.sectors.slice(0, 400)) box.append(el('span', { class: 'chip', onclick: () => goTo(s.sx * 8 + 4, s.sy * 4 + 2) }, s.sx + ',' + s.sy));
      if (t.sectors.length > 400) box.append(el('span', { class: 'hint' }, ' ... ' + tx('and more')));
      p.append(box);
    }
  }
  function refreshProblems() {
    const p = $('p-prob'); p.textContent = '';
    if (!model) { $('badge').hidden = true; return; }
    const r = model.check(), n = r.errors.length + r.warnings.length;
    $('badge').hidden = !n; $('badge').textContent = n; $('badge').className = 'badge' + (r.errors.length ? '' : ' w');
    if (!n && !lastBuildErrors.length) p.append(el('div', { class: 'hint good' }, tx('No problems.')));
    const go = (it) => { if (it.at.song) { switchTab('music'); EBMusic.select(it.at.song); return; } if (it.at.rec) { const q = it.at.rec.split(','); EBDataTab.open(q[0], +q[1]); return; } if (it.at.x != null) goTo(it.at.x, it.at.y); else goTo(it.at.sx * 8 + 4, it.at.sy * 4 + 2); };
    for (const it of r.errors) p.append(el('div', { class: 'pb error', onclick: () => go(it) }, el('span', { class: 'sev' }, tx('error')), el('span', {}, it.msg)));
    for (const it of r.warnings) p.append(el('div', { class: 'pb warning', onclick: () => go(it) }, el('span', { class: 'sev' }, tx('warning')), el('span', {}, it.msg)));
    for (const m of lastBuildErrors) p.append(el('div', { class: 'pb error' }, el('span', { class: 'sev' }, tx('Builder')), el('span', {}, m)));
  }
  function refreshInfo() {
    const p = $('p-info'); p.textContent = '';
    if (!ident) return;
    p.append(el('h4', {}, 'ROM'), el('dl', {},
      el('dt', {}, tx('File')), el('dd', {}, fileName), el('dt', {}, tx('Size')), el('dd', {}, ident.rom.length + ' bytes'),
      el('dt', {}, 'CRC32'), el('dd', {}, ident.crc.toString(16).toUpperCase().padStart(8, '0') + (ident.known ? ' (EarthBound USA)' : ' (?)')),
      el('dt', {}, tx('Header')), el('dd', {}, ident.title + ', checksum ' + (ident.checksumOk ? 'valid' : 'invalid')),
      el('dt', {}, 'Map'), el('dd', {}, '256 x 320 cells, 32 x 80 sectors, 20 tilesets')));
    p.append(el('h4', {}, tx('Edits')), el('dl', {}, el('dt', {}, tx('cells changed')), el('dd', {}, '' + model.mt.size), el('dt', {}, tx('sectors changed')), el('dd', {}, '' + model.sec.size), el('dt', {}, tx('NPCs moved / changed')), el('dd', {}, '' + model.pl.size), el('dt', {}, tx('door entries moved')), el('dd', {}, '' + model.dr.size), el('dt', {}, tx('door destinations changed')), el('dd', {}, '' + model.ds.size), el('dt', {}, tx('data fields changed')), el('dd', {}, '' + model.rec.size), el('dt', {}, tx('Debug menu patch')), el('dd', {}, model.patchOn('debugMenu') ? tx('on') : tx('off'))));
    p.append(el('h4', {}, tx('Edited sectors')));
    if (!editedList.length) p.append(el('div', { class: 'hint' }, tx('none')));
    for (const e of editedList.slice(0, 300)) p.append(el('span', { class: 'chip', title: e.cells + ' ' + tx('cells') + (e.attr ? ' + attr' : ''), onclick: () => goTo(e.sx * 8 + 4, e.sy * 4 + 2) }, e.sx + ',' + e.sy));
  }


  // ---------------------------------------------------------------- NPCs (placements: docs/formats/NPC.md)
  const NPC_COL = { 1: '#7cf', 2: '#fc6', 3: '#7d9' };
  const npcCanvas = new Map();
  let selNpc = -1, npcFind = -1;
  function spriteCanvas(s, f) {
    const k = s * 32 + f; let c = npcCanvas.get(k);
    if (!c) {
      const im = model.npcs.renderFrame(s, f); c = document.createElement('canvas'); c.width = Math.max(1, im.w); c.height = Math.max(1, im.h);
      const d = new ImageData(c.width, c.height); if (im.px.length) new Uint32Array(d.data.buffer).set(im.px); c.getContext('2d').putImageData(d, 0, 0); npcCanvas.set(k, c);
    }
    return c;
  }
  // sprite box of placement i: the game draws the sprite map of the group's size class relative to the feet (x, y)
  function npcView(i) {
    const p = model.placement(i), cfg = model.npcs.npcConfig(p.npc), g = model.npcs.spriteGroup(cfg.sprite);
    if (!g || !g.frames.length) return { p, cfg, g: null, x0: p.x - 8, y0: p.y - 16, w: 16, h: 16 };
    return { p, cfg, g, f: model.npcs.frameIndex(g, cfg.direction), x0: p.x + g.ox, y0: p.y + g.oy, w: g.width * 8, h: g.height * 8 };
  }
  function npcAt(wx, wy) {
    if (!flags.npcs || !model) return -1;
    let best = -1, by = -1;
    for (let i = 0; i < model.places.length; i++) {
      const p = model.placement(i); if (Math.abs(p.x - wx) > 64 || Math.abs(p.y - wy) > 96) continue;
      const v = npcView(i);
      if (wx >= v.x0 && wx < v.x0 + v.w && wy >= v.y0 && wy < v.y0 + v.h && p.y > by) { best = i; by = p.y; }
    }
    return best;
  }
  // zone colours follow the story slider when it is on, else the state picked in the Stats tab ('clear' / 'set' / 'st<k>')
  function zoneState() { const f = EBStatsTab.storyFlags(); return f || EBStatsTab.stateOf(flags.zoneState); }
  function drawNpcs(X, Y, z, W, H) {
    const wx0 = vx - 64, wx1 = vx + W / z + 64, wy0 = vy - 64, wy1 = vy + H / z + 96, st = EBStatsTab.storyFlags();
    ctx.imageSmoothingEnabled = false; ctx.font = '11px monospace'; ctx.textBaseline = 'top';
    for (let i = 0; i < model.places.length; i++) {
      const p = model.placement(i); if (p.x < wx0 || p.x > wx1 || p.y < wy0 || p.y > wy1) continue;
      ctx.globalAlpha = st && !EBSTATS.npcShown(model.npcs.npcConfig(p.npc), st) ? 0.18 : 1;
      if (z < 0.5) { ctx.fillStyle = NPC_COL[model.npcs.npcConfig(p.npc).type] || '#fff'; ctx.fillRect(X(p.x) - 2, Y(p.y) - 2, 4, 4); continue; }
      const v = npcView(i), x0 = X(v.x0), y0 = Y(v.y0), w = X(v.x0 + v.w) - x0, h = Y(v.y0 + v.h) - y0;
      if (v.g) ctx.drawImage(spriteCanvas(v.cfg.sprite, v.f), x0, y0, w, h); else { ctx.strokeStyle = '#f0f'; ctx.lineWidth = 1; ctx.strokeRect(x0 + .5, y0 + .5, w - 1, h - 1); }
      if (model.pl.has(i)) { ctx.strokeStyle = 'rgba(255,150,40,.95)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + .5, y0 + .5, w - 1, h - 1); }
      if (flags.npcIds && z >= 1) { const t = '' + p.npc; ctx.fillStyle = '#000'; ctx.fillText(t, x0 + 1, y0 - 11); ctx.fillStyle = '#fc6'; ctx.fillText(t, x0, y0 - 12); }
    }
    ctx.globalAlpha = 1;
    if (selNpc >= 0) {
      const v = npcView(selNpc); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.strokeRect(X(v.x0) - 1, Y(v.y0) - 1, X(v.x0 + v.w) - X(v.x0) + 2, Y(v.y0 + v.h) - Y(v.y0) + 2); ctx.fillStyle = '#fff'; ctx.fillRect(X(v.p.x) - 2, Y(v.p.y) - 2, 4, 4);
    }
  }
  function condText(c) {
    if (c.show === 0) return tx('always');
    if (c.show === 1) return tx('while flag') + ' ' + c.flag + ' ' + tx('is clear');
    if (c.show === 2) return tx('once flag') + ' ' + c.flag + ' ' + tx('is set');
    return 'show ' + c.show + ', flag ' + c.flag;
  }
  function npcPreview(cfg, scale) {
    const g = model.npcs.spriteGroup(cfg.sprite); if (!g || !g.frames.length) return el('span', { class: 'hint' }, '-');
    const c = spriteCanvas(cfg.sprite, model.npcs.frameIndex(g, cfg.direction)), k = el('canvas', { class: 'px', width: c.width, height: c.height });
    k.style.width = c.width * scale + 'px'; k.style.height = c.height * scale + 'px'; k.getContext('2d').drawImage(c, 0, 0); return k;
  }
  function goToNpc(i) { const p = model.placement(i); selNpc = i; selDoor = -1; goTo(p.x >> 5, p.y >> 5); }
  function npcBox() {
    const i = selNpc, p = model.placement(i), cfg = model.npcs.npcConfig(p.npc), g = model.npcs.spriteGroup(cfg.sprite);
    const num = (val, f) => el('input', { type: 'number', class: 'num', value: val, onchange: (e) => { const m = model.editPlacement(i, f(+e.target.value)); if (m) msg(tx('Refused: ') + m, 'warn'); refreshAll(); schedule(); } });
    const b = el('div', { class: 'props' }, el('h4', {}, tx('NPC placement') + ' ' + p.ax + ',' + p.ay + ' #' + p.i));
    b.append(el('div', { class: 'row' }, npcPreview(cfg, 2), el('div', {},
      fld(tx('NPC id'), num(p.npc, (v) => ({ npc: v })), ' / ' + (model.npcN - 1)),
      fld('x', num(p.x, (v) => ({ x: v }))), fld('y', num(p.y, (v) => ({ y: v }))),
      fld(tx('area'), p.ax + ', ' + p.ay))));
    b.append(el('h4', {}, 'NPC ' + p.npc + ' ' + tx('(configuration, read-only)')),
      fld(tx('type'), (EBN.TYPE_NAMES[cfg.type] ? tx(EBN.TYPE_NAMES[cfg.type]) : '?') + ' (' + cfg.type + ')'),
      fld(tx('sprite'), cfg.sprite + (g ? '  (' + g.width * 8 + 'x' + g.height * 8 + ', ' + g.frames.length + ' ' + tx('frames') + ')' : '')),
      fld(tx('direction'), tx(EBN.DIRS[cfg.direction] || String(cfg.direction))),
      fld(tx('script'), '' + cfg.script), fld(tx('shown'), condText(cfg)),
      fld(tx('text pointer'), cfg.text ? hex(cfg.text & 0xFFFFFF, 6) : '-'), fld(tx('extra'), cfg.extra ? hex(cfg.extra, 8) : '-'),
      npcShopFld(p.npc));
    b.append(el('div', { class: 'acts' },
      el('button', { disabled: !model.pl.has(i), onclick: () => { model.resetPlacement(i); refreshAll(); schedule(); } }, tx('Reset NPC')),
      cfg.text && cfg.text < 0x1000000 ? el('button', { onclick: () => openText(cfg.text) }, tx('Show text')) : '',
      el('button', { onclick: () => goToNpc(i) }, tx('Go to')),
      el('button', { onclick: () => { selNpc = -1; refreshAll(); schedule(); } }, tx('Deselect'))));
    b.append(el('div', { class: 'hint' }, tx('Drag the NPC on the map (Shift = 8 px steps) or use the arrow keys; it stays inside its 256 x 256 px area.')));
    return b;
  }
  function npcShopFld(n) {
    const sh = EBDataTab.shopsOfNpc(n); if (!sh.length) return '';
    const v = el('span', {}); for (const s of sh) v.append(el('a', { class: 'chip', title: tx('open in the Data tab'), onclick: () => EBDataTab.open('shop', s) }, tx('shop') + ' ' + s));
    return fld(tx('Shop'), v);
  }
  function findNpc(n) { npcFind = n; switchTab('npcs'); refreshNpcs(); }
  function npcArea() {
    if (selDoor >= 0) { const d = model.door(selDoor); return { ax: d.ax, ay: d.ay }; }
    if (selNpc >= 0) { const c = model.placement(selNpc); return { ax: c.ax, ay: c.ay }; }
    if (sel) return { ax: sel.x >> 3, ay: sel.y >> 3 };
    return { ax: Math.max(0, Math.min(31, Math.floor((vx + cv.width / ZOOMS[zi] / 2) / 256))), ay: Math.max(0, Math.min(39, Math.floor((vy + cv.height / ZOOMS[zi] / 2) / 256))) };
  }
  function refreshNpcs() {
    const p = $('p-npcs'); p.textContent = ''; if (!model) return;
    const a = npcArea();
    p.append(el('div', { class: 'hint' }, model.places.length + ' ' + tx('placements') + ', ' + model.npcN + ' ' + tx('NPC configurations') + '. ' + tx('The world is cut into 32 x 40 areas of 256 x 256 px; each area has its own NPC list. Click a row to select the NPC.')));
    const findIn = el('input', { type: 'number', class: 'num', min: 0, value: npcFind >= 0 ? npcFind : '' });
    findIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { npcFind = findIn.value === '' ? -1 : +findIn.value; refreshNpcs(); } });
    p.append(el('div', { class: 'row' }, el('span', {}, tx('Find NPC id')), findIn,
      el('button', { onclick: () => { npcFind = findIn.value === '' ? -1 : +findIn.value; refreshNpcs(); } }, tx('Find')),
      el('button', { onclick: () => { npcFind = -1; refreshNpcs(); } }, tx('Clear'))));
    const rows = npcFind >= 0 ? model.places.map((q, i) => i).filter((i) => model.placement(i).npc === npcFind) : model.placementsIn(a.ax, a.ay);
    p.append(el('h4', {}, npcFind >= 0 ? tx('Placements of NPC') + ' ' + npcFind + ' (' + rows.length + ')' : tx('Area') + ' ' + a.ax + ', ' + a.ay + ' (' + rows.length + ')'));
    const tb = el('tbody');
    for (const i of rows) {
      const q = model.placement(i), cfg = model.npcs.npcConfig(q.npc);
      tb.append(el('tr', { class: i === selNpc ? 'sel' : '', onclick: () => goToNpc(i) },
        el('td', {}, (npcFind >= 0 ? q.ax + ',' + q.ay + ' ' : '') + '#' + q.i), el('td', {}, '' + q.npc + (model.pl.has(i) ? ' *' : '')),
        el('td', {}, tx(EBN.TYPE_NAMES[cfg.type] || '?')), el('td', {}, '' + cfg.sprite), el('td', {}, q.x + ',' + q.y), el('td', {}, condText(cfg))));
    }
    const doorList = npcFind >= 0 ? [] : model.doorsIn(a.ax, a.ay);
    if (doorList.length) p.append(el('h4', {}, tx('Doors and hotspots in area') + ' ' + a.ax + ', ' + a.ay + ' (' + doorList.length + ')'), doorRows(doorList));
    if (rows.length) p.append(el('h4', {}, 'NPCs'));
    p.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'NPC'), el('th', {}, tx('type')), el('th', {}, tx('sprite')), el('th', {}, 'x,y'), el('th', {}, tx('shown')))), tb));
  }


  // ---------------------------------------------------------------- doors and other hotspots (docs/formats/DOORS.md)
  const DOOR_COL = { 0: '#f0f', 1: '#8f8', 2: '#f80', 3: '#0ff', 4: '#0cf', 5: '#fff', 6: '#7cf' };
  let selDoor = -1;
  function doorAt(wx, wy) {
    if (!flags.doors || !model) return -1;
    const cx = wx >> 3, cy = wy >> 3, ax = cx >> 5, ay = cy >> 5;
    for (const i of model.doorsIn(ax, ay)) { const d = model.door(i); if (d.cx === cx && d.cy === cy) return i; }
    return -1;
  }
  function drawDoors(X, Y, z, W, H) {
    if (z < 0.25) return;
    const ax0 = Math.max(0, Math.floor(vx / 256)), ax1 = Math.min(31, Math.floor((vx + W / z) / 256));
    const ay0 = Math.max(0, Math.floor(vy / 256)), ay1 = Math.min(39, Math.floor((vy + H / z) / 256));
    ctx.lineWidth = 1;
    for (let ay = ay0; ay <= ay1; ay++) for (let ax = ax0; ax <= ax1; ax++) for (const i of model.doorsIn(ax, ay)) {
      const d = model.door(i), col = DOOR_COL[d.type] || '#888';
      if (z < 1) { ctx.fillStyle = col; ctx.fillRect(X(d.cx * 8 + 4) - 2, Y(d.cy * 8 + 4) - 2, 4, 4); continue; }
      const x0 = X(d.cx * 8), y0 = Y(d.cy * 8), w = X(d.cx * 8 + 8) - x0, h = Y(d.cy * 8 + 8) - y0;
      ctx.globalAlpha = 0.55; ctx.fillStyle = col; ctx.fillRect(x0, y0, w, h); ctx.globalAlpha = 1;
      ctx.strokeStyle = model.dr.has(i) || (d.type === 2 && model.ds.has(d.arg)) ? 'rgba(255,150,40,1)' : '#000'; ctx.strokeRect(x0 + .5, y0 + .5, w - 1, h - 1);
    }
    if (selDoor >= 0) {
      const d = model.door(selDoor), x0 = X(d.cx * 8), y0 = Y(d.cy * 8);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x0 - 2, y0 - 2, X(d.cx * 8 + 8) - x0 + 4, Y(d.cy * 8 + 8) - y0 + 4);
      if (d.type === 2) {
        const t = model.dest(d.arg), tx0 = X(t.cx * 8 + 4), ty0 = Y(t.cy * 8 + 4);
        ctx.setLineDash([6, 4]); ctx.strokeStyle = '#fc6'; ctx.beginPath(); ctx.moveTo(X(d.cx * 8 + 4), Y(d.cy * 8 + 4)); ctx.lineTo(tx0, ty0); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(tx0, ty0, Math.max(6, 8 * z), 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  function goToDoor(i) { const d = model.door(i); selDoor = i; selNpc = -1; goTo(d.cx >> 2, d.cy >> 2); }
  function goToDestination(i) { const d = model.door(i), t = model.dest(d.arg); selDoor = i; goTo(t.cx >> 2, t.cy >> 2); msg(tx('Destination') + ' ' + t.cx * 8 + ', ' + t.cy * 8); }
  function doorBox() {
    const i = selDoor, d = model.door(i), name = tx(EBD.TYPE_NAMES[d.type] || 'unknown type');
    const cell = (val, f) => el('input', { type: 'number', class: 'num', value: val, onchange: (e) => { const m = f(+e.target.value); if (m) msg(tx('Refused: ') + m, 'warn'); refreshAll(); schedule(); } });
    const b = el('div', { class: 'props' }, el('h4', {}, name + ' ' + d.ax + ',' + d.ay + ' #' + d.i + '  (' + tx('type') + ' ' + d.type + ')'),
      fld(tx('cell x'), cell(d.cx, (v) => model.moveDoor(i, v, d.cy)), '  = px ' + d.cx * 8),
      fld(tx('cell y'), cell(d.cy, (v) => model.moveDoor(i, d.cx, v)), '  = px ' + d.cy * 8));
    if (d.type === 2) {
      const t = model.dest(d.arg), users = model.destUsers(d.arg).length;
      const dirSel = el('select', { onchange: () => { const m = model.setDestination(d.arg, { dir: +dirSel.value }); if (m) msg(tx('Refused: ') + m, 'warn'); refreshAll(); schedule(); } });
      EBD.DIR4.forEach((n, k) => dirSel.append(el('option', { value: k }, k + ' ' + tx(n)))); dirSel.value = String(t.dir);
      b.append(el('h4', {}, tx('Destination') + ' $' + d.arg.toString(16).toUpperCase().padStart(4, '0')),
        fld(tx('cell x'), cell(t.cx, (v) => model.setDestination(d.arg, { cx: v })), '  = px ' + t.cx * 8),
        fld(tx('cell y'), cell(t.cy, (v) => model.setDestination(d.arg, { cy: v })), '  = px ' + t.cy * 8),
        fld(tx('direction'), dirSel), fld(tx('style'), '' + t.style), fld(tx('event flag'), t.flag ? '' + t.flag : '-'),
        fld(tx('text pointer'), t.text ? hex(t.text & 0xFFFFFF, 6) : '-'));
      if (users > 1) b.append(el('div', { class: 'hint warn' }, tx('This destination is shared by') + ' ' + users + ' ' + tx('door entries; changing it changes all of them.')));
    } else b.append(fld(tx('argument'), hex(d.arg, 4)));
    b.append(el('div', { class: 'acts' },
      d.type === 2 ? el('button', { class: 'primary', onclick: () => goToDestination(i) }, tx('Go to destination')) : '',
      d.type === 2 && model.dest(d.arg).text && model.dest(d.arg).text < 0x1000000 ? el('button', { onclick: () => openText(model.dest(d.arg).text) }, tx('Show text')) : '',
      el('button', { disabled: !(model.dr.has(i) || (d.type === 2 && model.ds.has(d.arg))), onclick: () => { model.resetDoor(i); refreshAll(); schedule(); } }, tx('Reset')),
      el('button', { onclick: () => goToDoor(i) }, tx('Go to')),
      el('button', { onclick: () => { toggleWorld(true); EBWorld.selectRegionAtCell(d.cx, d.cy); } }, tx('Show in world map')),
      el('button', { onclick: () => { selDoor = -1; refreshAll(); schedule(); } }, tx('Deselect'))));
    b.append(el('div', { class: 'hint' }, tx('Drag the entry on the map or use the arrow keys (one 8 px cell); it stays inside its area. The destination of a door can be any cell.')));
    return b;
  }
  function doorRows(list) {
    const tb = el('tbody');
    for (const i of list) {
      const d = model.door(i), t = d.type === 2 ? model.dest(d.arg) : null;
      tb.append(el('tr', { class: i === selDoor ? 'sel' : '', onclick: () => goToDoor(i) },
        el('td', {}, '#' + d.i), el('td', {}, tx(EBD.TYPE_NAMES[d.type] || '?') + (model.dr.has(i) || (t && model.ds.has(d.arg)) ? ' *' : '')),
        el('td', {}, d.cx * 8 + ',' + d.cy * 8), el('td', {}, t ? '-> ' + t.cx * 8 + ',' + t.cy * 8 : hex(d.arg, 4))));
    }
    return el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, tx('type')), el('th', {}, 'x,y'), el('th', {}, tx('leads to')))), tb);
  }


  // ---------------------------------------------------------------- text (docs/formats/TEXT.md)
  let textObj = null, textRoots = [], textBlocks = null, textCur = -1, textHist = [], textFilter = '', textPlain = null;
  function textUsers() {
    if (!textBlocks) {
      textRoots = [];
      for (let i = 0; i < model.npcN; i++) { const c = model.baseNpcs.npcConfig(i); if (c.text && c.text < 0x1000000) textRoots.push(['NPC ' + i, c.text]); }
      model.doorList.forEach((e) => { if (e.type === 2) { const t = model.baseDoors.destination(e.arg); if (t.text && t.text < 0x1000000) textRoots.push(['door ' + e.ax + ',' + e.ay + ' #' + e.i, t.text]); } });
      textBlocks = textObj.blocks(textRoots);
      textPlain = new Map(); for (const [a, u] of textBlocks) if (u.length) textPlain.set(a, plainText(a));
    }
    return textBlocks;
  }
  function plainText(a) { let s = ''; for (const i of textObj.decodeAt(EBR.hiromOff(a))) { if (i.kind === 'text' || i.kind === 'dict') s += textObj.chars(i.bytes); else if (i.kind === 'cc' && (i.code === 0x00 || i.code === 0x03)) s += ' '; } return s.replace(/@/g, '•'); }
  const hex6 = (a) => '$' + a.toString(16).toUpperCase().padStart(6, '0');
  // readable names for a few sub codes, shown in the viewer only (inferred from where they are used)
  const CC_NICK = { [0x1C * 256 + 0x02]: 'NAME', [0x1C * 256 + 0x01]: 'STAT', [0x1C * 256 + 0x05]: 'ITEM_NAME', [0x1C * 256 + 0x0A]: 'NUMBER', [0x1C * 256 + 0x0B]: 'MONEY',
    [0x1F * 256 + 0x02]: 'SOUND', [0x1F * 256 + 0x00]: 'MUSIC', [0x18 * 256 + 0x04]: 'CLOSE_WINDOWS', [0x18 * 256 + 0x01]: 'OPEN_WINDOW',
    [0x1B * 256 + 0x02]: 'JUMP_IF_FALSE', [0x1B * 256 + 0x03]: 'JUMP_IF_TRUE', [0x1D * 256 + 0x00]: 'GIVE_ITEM', [0x1D * 256 + 0x01]: 'TAKE_ITEM' };
  const CC_FLOW = new Set([0x06, 0x08, 0x09, 0x0A, 0x1B]), CC_FLAG = new Set([0x04, 0x05, 0x07]);
  function openText(a, push) {
    if (!model || !(a >= 0xC00000 && a < 0xF00000)) return;
    if (push !== false && textCur >= 0 && textCur !== a) textHist.push(textCur);
    textCur = a; switchTab('text'); refreshText();
  }
  function textView(a) {
    const box = el('div', { class: 'txv' });
    for (const i of textObj.decodeAt(EBR.hiromOff(a))) {
      if (i.kind === 'text') box.append(textObj.chars(i.bytes).replace(/@/g, '•'));
      else if (i.kind === 'dict') box.append(el('span', { class: 'dict', title: tx('dictionary entry') + ' ' + i.n }, textObj.chars(i.bytes).replace(/@/g, '•')));
      else if (i.kind === 'cc') {
        if (i.code === 0x00) { box.append('\n'); continue; }
        if (i.code === 0x03) { box.append(el('span', { class: 'cc end' }, '▼'), '\n'); continue; }
        const cls = 'cc' + (CC_FLOW.has(i.code) || (i.code === 0x1F && (i.sub === 0x63 || i.sub === 0x66 || i.sub === 0xC0)) ? ' flow' : CC_FLAG.has(i.code) ? ' flag' : i.code === 0x02 || i.code === 0x13 ? ' end' : '');
        const nick = CC_NICK[i.code * 256 + (i.sub === null ? 0x100 : i.sub)];
        const t = el('span', { class: cls, title: nick ? tx('name inferred, code') + ' ' + textObj.ccName(i) : '' }, nick || textObj.ccName(i));
        const vals = i.vals.filter((v) => !i.ptrs.includes(v));
        if (vals.length) t.append(' ' + vals.map((v) => v.toString(16).toUpperCase()).join(' '));
        for (const q of i.ptrs) { t.append(' '); t.append(el('a', { class: 'lnk', onclick: () => openText(q) }, hex6(q))); }
        const dl = EBDataTab.linkFor(i); if (dl) { t.append(' '); t.append(el('a', { class: 'lnk', title: tx('open in the Data tab'), onclick: () => EBDataTab.open(dl.tab, dl.id) }, '→ ' + EBDataTab.labelFor(dl))); }
        box.append(t);
      } else box.append(el('span', { class: 'cc' }, '?' + i.b.toString(16)));
    }
    return box;
  }
  function refreshText() {
    const p = $('p-text'); if (!p) return; p.textContent = ''; if (!model) return;
    const B = textUsers();
    const fin = el('input', { type: 'text', placeholder: tx('search text'), value: textFilter, style: 'flex:1' });
    fin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { textFilter = fin.value; refreshText(); } });
    const ain = el('input', { type: 'text', size: 9, placeholder: '$C66D3E' });
    ain.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = parseInt(ain.value.replace(/^\$/, ''), 16); if (v) openText(v); } });
    p.append(el('div', { class: 'hint' }, textPlain.size + ' ' + tx('texts used by NPCs and doors') + ', ' + B.size + ' ' + tx('blocks reachable through jumps and calls') + '. ' + tx('Read-only for now. The bullet is the game\'s line marker; tags are control codes, links follow jumps and calls.')));
    p.append(el('div', { class: 'row' }, fin, el('button', { onclick: () => { textFilter = fin.value; refreshText(); } }, tx('Find')), ain,
      el('button', { disabled: !textHist.length, onclick: () => { if (textHist.length) openText(textHist.pop(), false); } }, '◀ ' + tx('Back'))));
    const q = textFilter.toLowerCase(), tb = el('tbody'); let n = 0;
    for (const [a, u] of B) {
      if (!u.length) continue; const pt = textPlain.get(a);
      if (q && !pt.toLowerCase().includes(q) && !u.join(' ').toLowerCase().includes(q) && !hex6(a).toLowerCase().includes(q)) continue;
      if (++n > 400) continue;
      tb.append(el('tr', { class: a === textCur ? 'sel' : '', onclick: () => openText(a) }, el('td', {}, u.slice(0, 2).join(', ') + (u.length > 2 ? ' +' + (u.length - 2) : '')), pt ? el('td', {}, pt.slice(0, 60)) : el('td', { class: 'hint' }, tx('(only control codes, follow the jumps)'))));
    }
    p.append(el('div', { id: 'txList' }, el('table', {}, tb)), el('div', { class: 'hint' }, n + ' ' + tx('matches') + (n > 400 ? ' (' + tx('first 400 shown') + ')' : '')));
    if (textCur >= 0) {
      const u = B.get(textCur) || [];
      const users = el('span', {}); u.forEach((name, k) => { if (k) users.append(', '); users.append(el('a', { class: 'lnk', onclick: () => goToTextUser(name) }, name)); });
      p.append(el('h4', {}, hex6(textCur) + ' '), el('div', { class: 'hint' }, u.length ? tx('used by') + ' ' : tx('reached by a jump or call'), users), textView(textCur));
    }
  }
  function goToTextUser(name) {
    let m = /^NPC (\d+)$/.exec(name);
    if (m) { const id = +m[1], i = model.places.findIndex((q, k) => model.placement(k).npc === id); if (i >= 0) goToNpc(i); else msg(tx('This NPC is not placed on the map.'), 'warn'); return; }
    m = /^door (\d+),(\d+) #(\d+)$/.exec(name); if (m) { const i = model.doorIndex.get(m[1] + ',' + m[2] + ',' + m[3]); if (i !== undefined) goToDoor(i); }
  }

  // ---------------------------------------------------------------- actions
  function doUndo() { if (model && model.undo()) { refreshAll(); schedule(); } }
  // Patch button: the game's built-in debug menus (docs/formats/DEBUG.md). Toggles the one-instruction patch; the ROM is saved with the usual Save ROM.
  function toggleDebugMenu() {
    if (!model) return;
    const on = !model.patchOn('debugMenu'), why = model.setPatch('debugMenu', on);
    if (why) { msg(tx('Refused: ') + why, 'warn'); return; }
    msg(on ? tx('Debug menu patch ON: save the ROM, then press SELECT + R in the field (Apple > IBNT = story scenario list).') : tx('Debug menu patch off.'));
    refreshAll(); schedule();
  }
  function doRedo() { if (model && model.redo()) { refreshAll(); schedule(); } }
  function saveRom() {
    if (!model || !model.dirty()) return;
    const r = model.buildRom(); lastBuildErrors = r.ok ? [] : r.errors;
    if (!r.ok) { switchTab('prob'); refreshProblems(); msg(tx('Refused: ') + r.errors[0], 'bad'); return; }
    refreshProblems(); download(r.rom, fileName.replace(/\.(sfc|smc)$/i, '') + ' (edited).sfc'); msg(tx('Saved ROM') + ' (' + r.changedBytes + ' ' + tx('bytes changed') + ')', 'good');
  }
  function saveProject() { download(JSON.stringify(model.project(), null, 1), 'earthbound-project.json', 'application/json'); msg(tx('Saved project'), 'good'); }
  function openProject(file) {
    const fr = new FileReader();
    fr.onload = () => { try { const sk = model.loadProject(JSON.parse(fr.result)); msg(tx('Project loaded') + (sk.length ? ' (' + sk.length + ' ' + tx('skipped') + ')' : ''), sk.length ? 'warn' : 'good'); } catch (e) { msg(tx('Refused: ') + e.message, 'bad'); } refreshAll(); schedule(); };
    fr.readAsText(file);
  }
  function install(id, name) {
    ident = id; fileName = name; $('fname').textContent = name;
    model = new EBE.Model(id.rom); map = model.map; secCache.clear(); sel = null; lastBuildErrors = []; hlTileset = -1; palKey = '';
    model.on((ev) => { invalidate(ev.ops); version++; });
    version++; if (view !== 'map') setView('map');
    selNpc = -1; selDoor = -1; npcFind = -1; npcCanvas.clear(); textObj = new EBT.EbText(model.base); EBBattle.reset(); EBStatsTab.setStory(-1); $('story').value = -1; $('storyLbl').textContent = tx('off'); EBMusic.reset(model.work); textBlocks = null; textCur = -1; textHist = []; textFilter = ''; computeTilesets(); $('welcome').hidden = true; resize(); goTo(250, 30, false); setTool('select'); setLayer(0); refreshTilesets();
  }
  function loadRom(file) {
    const fr = new FileReader();
    fr.onload = () => {
      const id = EBR.identify(new Uint8Array(fr.result));
      if (!id.ok || !id.known) {
        const why = id.problems.length ? id.problems.join('; ') : tx('Unknown revision (CRC differs from the retail USA ROM); decoding may be wrong.');
        $('welcomeErr').textContent = tx('This ROM is not accepted: ') + why; msg(tx('This ROM is not accepted: ') + why, 'bad'); return;
      }
      $('welcomeErr').textContent = ''; install(id, file.name);
      msg(tx('ROM loaded') + ' (CRC32 ' + id.crc.toString(16).toUpperCase().padStart(8, '0') + ')', 'good');
    };
    fr.readAsArrayBuffer(file);
  }
  // --- views (header buttons, like the Raiden editor): the main area shows the map or one full-size view; the side bar shows only the
  // tabs that belong to the active view (Problems and Info in every view). Opening a tab the view does not have switches to its view.
  const PANES = {
    map: ['cell', 'npcs', 'text', 'data', 'tilesets', 'prob', 'info'], world: ['world', 'prob', 'info'], music: ['music', 'prob', 'info'],
    battle: ['battle', 'data', 'prob', 'info'], stats: ['stats', 'data', 'text', 'prob', 'info'], tiles: ['tiles', 'tilesets', 'prob', 'info'],
  };
  const VIEW_TABS = ['world', 'music', 'battle', 'stats', 'tiles'];
  let view = 'map', curTab = 'cell';
  function selectPane(t) {
    curTab = t;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'p-' + t));
    if (t === 'tiles') { palKey = ''; drawPalette(); renderTileSel(); } if (t === 'text') refreshText(); if (t === 'data') EBDataTab.refresh(true); if (t === 'music') EBMusic.refresh(true);
  }
  function markTabs(v) { document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('off', !PANES[v].includes(b.dataset.tab))); }
  function setView(v) {
    if (!model && v !== 'map') return;
    view = v; worldOn = v === 'world';
    document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    markTabs(v);
    EBWorld.show(v === 'world'); EBMusic.show(v === 'music'); EBStatsTab.show(v === 'stats'); EBBattle.show(v === 'battle'); showTiles(v === 'tiles');
    if (v !== 'map') selectPane(v);
    else { if (!PANES.map.includes(curTab)) selectPane('cell'); if (model) { resize(); schedule(); } }
  }
  function switchTab(t) {
    if (VIEW_TABS.includes(t)) { if (view !== t) setView(t); else selectPane(t); return; }
    if (!PANES[view].includes(t)) setView('map');
    selectPane(t);
  }

  // ---------------------------------------------------------------- help window
  let helpSec = 0;
  function renderHelp() {
    const h = $('help'), secs = EBH.sections(EBI.lang); h.textContent = '';
    const nav = el('nav'); secs.forEach((s, i) => nav.append(el('a', { class: i === helpSec ? 'on' : '', onclick: () => { helpSec = i; renderHelp(); } }, s[0])));
    const txt = el('div', { class: 'txt' }); txt.innerHTML = '<h3>' + secs[helpSec][0] + '</h3>' + secs[helpSec][1];
    h.append(el('div', { class: 'win' }, el('div', { class: 'hd' }, el('h2', {}, tx('Help window')), el('button', { title: 'Esc', onclick: () => { h.hidden = true; } }, '✕')), el('div', { class: 'bd' }, nav, txt)));
  }
  function toggleHelp() { const h = $('help'); if (h.hidden) { renderHelp(); h.hidden = false; } else h.hidden = true; }
  $('help').addEventListener('mousedown', (e) => { if (e.target === $('help')) $('help').hidden = true; });
  function applyLang() {
    document.querySelectorAll('[data-i]').forEach((e) => { e.textContent = tx(e.dataset.i); });
    $('langEn').classList.toggle('on', EBI.lang === 'en'); $('langDe').classList.toggle('on', EBI.lang === 'de');
    $('bDebug').title = tx('Patch the ROM so the built-in debug menu works: SELECT + R in the field opens it (Apple > IBNT = story scenario list)'); $('bUndo').title = tx('Undo (Ctrl+Z)'); $('bRedo').title = tx('Redo (Ctrl+Y)'); document.title = tx('EarthBound editor (SNES)'); document.documentElement.lang = EBI.lang;
    if (model) { refreshAll(); refreshTilesets(); EBStatsTab.refresh(); } if (!$('help').hidden) renderHelp();
  }

  // ---------------------------------------------------------------- wiring
  $('bLoad').onclick = () => $('fRom').click();
  $('fRom').onchange = (e) => { if (e.target.files[0]) loadRom(e.target.files[0]); e.target.value = ''; };
  const wel = $('welcome');
  wel.querySelector('.box').onclick = () => $('fRom').click();
  ['dragenter', 'dragover'].forEach((t) => window.addEventListener(t, (e) => { e.preventDefault(); wel.classList.add('drag'); }));
  window.addEventListener('dragleave', () => wel.classList.remove('drag'));
  window.addEventListener('drop', (e) => { e.preventDefault(); wel.classList.remove('drag'); if (e.dataTransfer.files[0]) loadRom(e.dataTransfer.files[0]); });
  $('bOpenProj').onclick = () => $('fProj').click();
  $('fProj').onchange = (e) => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ''; };
  $('bDebug').onclick = toggleDebugMenu; $('bSaveRom').onclick = saveRom; $('bSaveProj').onclick = saveProject; $('bUndo').onclick = doUndo; $('bRedo').onclick = doRedo;
  $('tSel').onclick = () => setTool('select'); $('tPaint').onclick = () => setTool('paint');
  $('zoom').onchange = (e) => setZoom(+e.target.value);
  $('layerSel').onchange = (e) => setLayer(+e.target.value);
  $('cColl').onchange = (e) => { flags.coll = e.target.checked; if (flags.coll && ZOOMS[zi] < 1) msg(tx('Zoom in to see the collision overlay.'), 'warn'); schedule(); };
  $('cSgrid').onchange = (e) => { flags.sgrid = e.target.checked; schedule(); };
  $('cGrid').onchange = (e) => { flags.grid = e.target.checked; schedule(); };
  $('cTgrid').onchange = (e) => { flags.tgrid = e.target.checked; if (flags.tgrid && ZOOMS[zi] < 2) msg(tx('Zoom in to see the tile grid.'), 'warn'); schedule(); };
  $('cNpcs').onchange = (e) => { flags.npcs = e.target.checked; schedule(); };
  $('cZones').onchange = (e) => { flags.zones = e.target.checked; schedule(); };
  $('zoneMetric').onchange = (e) => { flags.zoneMetric = e.target.value; if (!flags.zones) { flags.zones = true; $('cZones').checked = true; } schedule(); };
  function setStory(k, quiet) {
    k = Math.max(-1, Math.min(EBStatsTab.storyCount - 1, k | 0)); EBStatsTab.setStory(k); $('story').value = k;
    const st = EBStatsTab.storyFlags(); let shown = 0; if (st) for (let i = 0; i < model.places.length; i++) if (EBSTATS.npcShown(model.npcs.npcConfig(model.placement(i).npc), st)) shown++;
    $('storyLbl').textContent = EBStatsTab.storyLabel(k); $('storyLbl').title = st ? shown + ' / ' + model.places.length + ' ' + tx('NPC placements shown') : '';
    if (!quiet) msg(tx('Story') + ': ' + EBStatsTab.storyLabel(k) + (st ? ' · ' + shown + ' / ' + model.places.length + ' ' + tx('NPC placements shown') + (st.has(EBSTATS.GATE_DONE) ? ' · ' + tx('no enemy spawns (gate $49)') : '') : ''));
    schedule();
  }
  $('story').oninput = (e) => { if (model) setStory(+e.target.value); };
  // the whole world at 1/16 (512 x 640) for the Stats tab's zone heatmap
  let thumbC = null, thumbV = -1;
  function worldThumb() {
    if (!model) return null; if (thumbC && thumbV === version) return thumbC;
    const c = document.createElement('canvas'); c.width = SEC_COLS * 16; c.height = SEC_ROWS * 8; const g = c.getContext('2d'); g.imageSmoothingEnabled = true;
    for (let sy = 0; sy < SEC_ROWS; sy++) for (let sx = 0; sx < SEC_COLS; sx++) g.drawImage(sectorCanvas(sx, sy, 0), sx * 16, sy * 8, 16, 8);
    thumbC = c; thumbV = version; return c;
  }
  $('cDoors').onchange = (e) => { flags.doors = e.target.checked; schedule(); };
  $('cNpcIds').onchange = (e) => { flags.npcIds = e.target.checked; schedule(); };
  $('cEdits').onchange = (e) => { flags.edits = e.target.checked; schedule(); };
  $('bGo').onclick = () => { if (model) goTo(Math.max(0, Math.min(255, +$('gx').value | 0)), Math.max(0, Math.min(319, +$('gy').value | 0))); };
  ['gx', 'gy'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bGo').click(); }));
  document.querySelectorAll('#views button').forEach((b) => { b.onclick = () => { if (model) setView(b.dataset.view); }; });
  function toggleWorld(on) { if (model) setView(on ? 'world' : 'map'); }
  EBMusic.msg = msg; EBMusic.init({ goTo: (x, y) => { switchTab('cell'); goTo(x, y); }, model: () => model, changed: () => { refreshAll(); schedule(); } });
  EBStatsTab.init({ model: () => model, version: () => version, msg, switchTab, textObj: () => textObj, textRoots: () => { textUsers(); return textRoots; },
    openData: (t, i) => EBDataTab.open(t, i), openText: (a) => openText(a), goToCell: (x, y) => { switchTab('cell'); goTo(x, y); },
    setStory: (k) => setStory(k, true), worldThumb,
    showZonesOnMap: (m, zst) => { flags.zoneMetric = m; flags.zoneState = zst || 'clear'; $('zoneMetric').value = m; flags.zones = true; $('cZones').checked = true; switchTab('cell'); resize(); schedule(); } });
  EBBattle.init({ model: () => model, version: () => version, msg, switchTab, openData: (t, i) => EBDataTab.open(t, i) });
  EBDataTab.init({ model: () => model, openText, switchTab, findNpc, msg, showBattle: (sel) => { switchTab('battle'); EBBattle.select(sel); }, changed: () => { refreshAll(); schedule(); } });
  EBWorld.init({ model: () => model, version: () => version, sectorCanvas: (sx, sy) => sectorCanvas(sx, sy, 0),
    openOnMap: (x, y) => { toggleWorld(false); goTo(x, y); }, openDoor: (k) => { toggleWorld(false); goToDoor(k); } });
  $('langEn').onclick = () => { EBI.setLang('en'); applyLang(); }; $('langDe').onclick = () => { EBI.setLang('de'); applyLang(); };
  $('bHelp').onclick = toggleHelp;
  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
  markTabs('map');
  (function () {   // splitter: drag to resize, double-click = default / wide
    const sp = $('splitter'), side = $('side'); let on = false;
    try { const w = +localStorage.getItem('eb-side'); if (w >= 240 && w <= 900) side.style.width = w + 'px'; } catch (e) { /* ignore */ }
    const store = () => { try { localStorage.setItem('eb-side', parseInt(side.style.width, 10)); } catch (e) { /* ignore */ } };
    sp.addEventListener('mousedown', (e) => { on = true; sp.classList.add('drag'); document.body.classList.add('resizing'); e.preventDefault(); });
    window.addEventListener('mousemove', (e) => { if (!on) return; side.style.width = Math.max(300, Math.min(900, window.innerWidth - e.clientX)) + 'px'; resize(); });
    window.addEventListener('mouseup', () => { if (on) { on = false; sp.classList.remove('drag'); document.body.classList.remove('resizing'); store(); } });
    sp.addEventListener('dblclick', () => { side.style.width = parseInt(side.style.width, 10) > 420 ? '380px' : '640px'; store(); resize(); });
  })();
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe($('stage'));
  // scripted access for the tests (no file picker)
  window.EBApp = {
    get model() { return model; }, get view() { return { vx, vy, zi }; }, flags,
    loadBytes(bytes, name) { const id = EBR.identify(bytes); if (!id.ok || !id.known) return false; install(id, name || 'EarthBound.sfc'); return true; },
    toggleWorld, setView, get currentView() { return view; }, get worldOn() { return worldOn; }, openText, get textCur() { return textCur; }, get dataTab() { return EBDataTab; },
    get selDoor() { return selDoor; }, selectDoor(i) { goToDoor(i); }, goToDestination,
    get selNpc() { return selNpc; }, selectNpc(i) { goToNpc(i); }, npcScreen(i) { const v = npcView(i), z = ZOOMS[zi]; return { x: (v.p.x - vx) * z, y: (v.p.y - 4 - vy) * z }; },
    setLayer, setZoom(i) { setZoom(i); }, goTo, setTool, setBrush(b) { brush = b; palKey = ''; refreshAll(); }, redraw: draw, refreshAll, switchTab, toggleHelp, worldOverview,
  };
  applyLang(); resize();
})();
