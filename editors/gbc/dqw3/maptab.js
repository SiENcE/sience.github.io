// Map view of the DW3 editor: map / sub map choice, canvas drawn through a metatile atlas (zoom, pan), grid, layer
// overlay, world time of day; side tabs "Map" (header) and "Cell" (selected cell, its metatile). View-only in v0.2.
(function (root) {
  'use strict';
  const R = root.DW3R, M = root.DW3M, I = root.DW3I;
  const tx = s => I.tx(s);
  const $ = id => document.getElementById(id);
  const hx = R.hx;
  const ZOOMS = [0.25, 0.5, 1, 2, 3, 4];
  const V = { rom: null, lists: null, m: 0, s: 0, H: null, atlas: null, zi: 3, vx: 0, vy: 0, sel: null, hover: null, overlay: 'none', grid: true, time: 0, cache: new Map(), onCell: null };

  function overlayValue(H, x, y) {
    const c = M.cellInfo(H, x, y);
    switch (V.overlay) {
      case 'l1': return c.l1; case 'l3': return c.l3; case 'l4': return c.l4;
      case 'flags': return H.world ? c.flags : (c.l1 & 0xFE);
      default: return null;
    }
  }
  function overlayColour(v) { const h = (v * 47) % 360; return 'hsla(' + h + ',80%,55%,0.45)'; }

  function load(m, s) {
    const key = m + '.' + s;
    let H = V.cache.get(key);
    if (!H) { H = M.load(V.rom, m, s); V.cache.set(key, H); if (V.cache.size > 12) V.cache.delete(V.cache.keys().next().value); }
    V.m = m; V.s = s; V.H = H; V.sel = null;
    buildAtlas();
    const z = ZOOMS[V.zi], cv = $('mapCanvas');
    V.vx = Math.max(0, (M.cells(H) * 16 * z - cv.clientWidth) / 2); V.vy = Math.max(0, (M.rows(H) * 16 * z - cv.clientHeight) / 2);
    fillSubs();
    $('mapTime').parentElement.hidden = !H.world;
  }
  function buildAtlas() {
    const H = V.H, n = H.metatiles.length;
    const pal = H.world ? M.worldPalette(V.rom, V.time) : H.bgpal, pals = M.palettes(pal);
    const cols = 64, rows = Math.ceil(n / cols);
    const cv = document.createElement('canvas');
    cv.width = cols * 16; cv.height = Math.max(1, rows) * 16;
    const ctx = cv.getContext('2d');
    for (let i = 0; i < n; i++) ctx.putImageData(new ImageData(M.metatilePixels(H, i, pals), 16, 16), (i % cols) * 16, Math.floor(i / cols) * 16);
    V.atlas = cv; V.atlasCols = cols;
  }
  function draw() {
    const cv = $('mapCanvas'), H = V.H;
    if (!H) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d'), z = ZOOMS[V.zi], cs = 16 * z;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#10111a'; ctx.fillRect(0, 0, w, h);
    const W = M.cells(H), Hh = M.rows(H);
    V.vx = Math.max(-w / 2, Math.min(V.vx, W * cs - w / 2)); V.vy = Math.max(-h / 2, Math.min(V.vy, Hh * cs - h / 2));
    const x0 = Math.max(0, Math.floor(V.vx / cs)), y0 = Math.max(0, Math.floor(V.vy / cs));
    const x1 = Math.min(W, Math.ceil((V.vx + w) / cs)), y1 = Math.min(Hh, Math.ceil((V.vy + h) / cs));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const id = M.cell(H, x, y), dx = Math.round(x * cs - V.vx), dy = Math.round(y * cs - V.vy);
      ctx.drawImage(V.atlas, (id % V.atlasCols) * 16, Math.floor(id / V.atlasCols) * 16, 16, 16, dx, dy, Math.ceil(cs), Math.ceil(cs));
      if (V.overlay !== 'none') {
        const v = overlayValue(H, x, y);
        if (v) { ctx.fillStyle = overlayColour(v); ctx.fillRect(dx, dy, Math.ceil(cs), Math.ceil(cs)); if (cs >= 24) { ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.fillText(hx(v, 2), dx + 2, dy + 11); } }
      }
    }
    if (V.grid && cs >= 8) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = x0; x <= x1; x++) { const px = Math.round(x * cs - V.vx) + 0.5; ctx.moveTo(px, Math.round(y0 * cs - V.vy)); ctx.lineTo(px, Math.round(y1 * cs - V.vy)); }
      for (let y = y0; y <= y1; y++) { const py = Math.round(y * cs - V.vy) + 0.5; ctx.moveTo(Math.round(x0 * cs - V.vx), py); ctx.lineTo(Math.round(x1 * cs - V.vx), py); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,80,0.35)'; ctx.beginPath();   // screens of 10 x 9 cells are not aligned; mark 16-cell blocks
      for (let x = Math.ceil(x0 / 16) * 16; x <= x1; x += 16) { const px = Math.round(x * cs - V.vx) + 0.5; ctx.moveTo(px, Math.round(y0 * cs - V.vy)); ctx.lineTo(px, Math.round(y1 * cs - V.vy)); }
      for (let y = Math.ceil(y0 / 16) * 16; y <= y1; y += 16) { const py = Math.round(y * cs - V.vy) + 0.5; ctx.moveTo(Math.round(x0 * cs - V.vx), py); ctx.lineTo(Math.round(x1 * cs - V.vx), py); }
      ctx.stroke();
    }
    if (V.sel) { ctx.strokeStyle = '#7cf'; ctx.lineWidth = 2; ctx.strokeRect(Math.round(V.sel[0] * cs - V.vx) + 1, Math.round(V.sel[1] * cs - V.vy) + 1, cs - 2, cs - 2); }
  }
  function cellAt(e) {
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect(), cs = 16 * ZOOMS[V.zi];
    const x = Math.floor((e.clientX - r.left + V.vx) / cs), y = Math.floor((e.clientY - r.top + V.vy) / cs);
    return V.H && x >= 0 && y >= 0 && x < M.cells(V.H) && y < M.rows(V.H) ? [x, y] : null;
  }
  function fillMaps() {
    const sel = $('mapSel');
    sel.innerHTML = V.lists.map(([a, n], m) => {
      const H = M.header(V.rom, m, 0);
      return '<option value="' + m + '">' + (m === M.WORLD ? tx('world map') : tx('map') + ' ' + m) + ' (' + n + ')</option>';
    }).join('');
    sel.value = V.m;
  }
  function fillSubs() {
    const n = V.lists[V.m][1], sel = $('mapSub');
    let html = '';
    for (let s = 0; s < n; s++) {
      const H = M.header(V.rom, V.m, s);
      html += '<option value="' + s + '">' + s + ': ' + (V.m === M.WORLD ? (s ? 'Alefgard' : tx('upper world')) : (H.w * 16) + ' x ' + (H.h * 16)) + '</option>';
    }
    sel.innerHTML = html; sel.value = V.s;
  }

  function headerHtml() {
    const H = V.H;
    const f = (k, v) => '<dt>' + tx(k) + '</dt><dd>' + v + '</dd>';
    return '<div class="props"><h4>' + (H.world ? tx('world map') : tx('map') + ' ' + V.m) + ' / ' + V.s + '</h4><dl>' +
      f('header', hx(H.bank, 2) + ':' + hx(H.addr, 4)) +
      f('size', M.cells(H) + ' x ' + M.rows(H) + ' ' + tx('cells') + ' (' + M.cells(H) * 16 + ' x ' + M.rows(H) * 16 + ' px)') +
      f('metatiles', H.metatiles.length + ' @ ' + hx(H.bank, 2) + ':' + hx(H.meta, 4)) +
      f('tiles', hx(H.tbank, 2) + ':' + hx(H.tiles0, 4) + ' / ' + hx(H.tbank, 2) + ':' + hx(H.tiles1, 4)) +
      (H.world ? f('cells at', tx('banks') + ' $' + (V.s ? 'C8-CF' : 'C0-C7') + ', 2 ' + tx('bytes') + ' ' + tx('per cell')) + f('palette', tx('time of day table') + ' 0C:6D7C')
        : f('layers', H.layers.map(a => hx(H.bank, 2) + ':' + hx(a, 4)).join(' ')) + f('palette', hx(H.bank, 2) + ':' + hx(H.pal, 4))) +
      f('raw header', Array.from(H.raw).map(v => hx(v, 2)).join(' ')) +
      '</dl>' + (H.problems.length ? '<div class="warn">' + H.problems.join('<br>') + '</div>' : '') + '</div>' +
      '<p class="hint">' + tx('Layer 2 (+ bit 0 of layer 1) is the metatile of a cell. The meaning of layers 3 and 4 and of the other bits is not known yet: use the overlay to look at them.') + '</p>';
  }
  function cellHtml() {
    if (!V.sel) return '<p class="hint">' + tx('Click a cell on the map.') + '</p>';
    const H = V.H, [x, y] = V.sel, c = M.cellInfo(H, x, y), mt = H.metatiles[c.id] || new Uint8Array(8);
    const vals = H.world ? '<dt>' + tx('word') + '</dt><dd>$' + hx(c.word, 4) + '</dd><dt>' + tx('flags') + '</dt><dd>$' + hx(c.flags, 2) + '</dd>'
      : ['l1', 'l2', 'l3', 'l4'].map((k, i) => '<dt>' + tx('layer') + ' ' + (i + 1) + '</dt><dd>$' + hx(c[k], 2) + '</dd>').join('');
    return '<div class="props"><h4>' + tx('Cell') + ' ' + x + ', ' + y + '</h4><dl><dt>' + tx('metatile') + '</dt><dd>' + c.id + ' ($' + hx(c.id, 3) + ')</dd>' + vals +
      '<dt>' + tx('tiles') + '</dt><dd>' + Array.from(mt.slice(0, 4)).map(v => hx(v, 2)).join(' ') + '</dd><dt>' + tx('attributes') + '</dt><dd>' +
      Array.from(mt.slice(4)).map(a => hx(a, 2) + ' (' + tx('pal') + ' ' + (a & 7) + (a & 8 ? ', ' + tx('bank') + ' 1' : '') + (a & 0x20 ? ', x-flip' : '') + (a & 0x40 ? ', y-flip' : '') + (a & 0x80 ? ', ' + tx('priority') : '') + ')').join('<br>') +
      '</dd></dl><canvas id="mtBig" width="16" height="16" style="width:128px;height:128px;image-rendering:pixelated;border:1px solid #3a3f5c"></canvas></div>';
  }
  function renderSide(tab) {
    if (!V.H) return;
    if (tab === 'map') $('p-map').innerHTML = headerHtml();
    if (tab === 'cell') {
      $('p-cell').innerHTML = cellHtml();
      if (V.sel) {
        const id = M.cell(V.H, V.sel[0], V.sel[1]), pal = V.H.world ? M.worldPalette(V.rom, V.time) : V.H.bgpal;
        $('mtBig').getContext('2d').putImageData(new ImageData(M.metatilePixels(V.H, id, M.palettes(pal)), 16, 16), 0, 0);
      }
    }
  }

  function init(rom, hooks) {
    V.rom = rom; V.lists = M.mapLists(rom); V.cache.clear(); V.hooks = hooks;
    fillMaps();
    load(0, 0);
  }
  function wire(hooks) {
    V.hooks = hooks;
    $('mapSel').onchange = () => { load(+$('mapSel').value, 0); draw(); hooks.changed(); };
    $('mapSub').onchange = () => { load(V.m, +$('mapSub').value); draw(); hooks.changed(); };
    $('mapZoom').onchange = () => { zoomAt(+$('mapZoom').value, null); };
    $('mapGrid').onchange = () => { V.grid = $('mapGrid').checked; draw(); };
    $('mapOverlay').onchange = () => { V.overlay = $('mapOverlay').value; draw(); };
    $('mapTime').onchange = () => { V.time = +$('mapTime').value; buildAtlas(); draw(); hooks.changed(); };
    const cv = $('mapCanvas');
    let drag = null;
    cv.onmousedown = e => {
      if (e.button === 1 || e.button === 2 || e.shiftKey) { drag = { x: e.clientX, y: e.clientY, vx: V.vx, vy: V.vy, moved: false }; e.preventDefault(); return; }
      const c = cellAt(e); if (!c) return;
      drag = { x: e.clientX, y: e.clientY, vx: V.vx, vy: V.vy, moved: false, click: c };
    };
    cv.oncontextmenu = e => e.preventDefault();
    window.addEventListener('mousemove', e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        if (drag.moved) { V.vx = drag.vx - dx; V.vy = drag.vy - dy; draw(); }
      }
      if (e.target === cv) {
        const c = cellAt(e);
        if (c && V.H) { const i = M.cellInfo(V.H, c[0], c[1]); $('cursor').textContent = 'x ' + c[0] + ' y ' + c[1] + '  ' + tx('metatile') + ' ' + i.id + (V.H.world ? '  flags $' + hx(i.flags, 2) : '  L1 ' + hx(i.l1, 2) + ' L3 ' + hx(i.l3, 2) + ' L4 ' + hx(i.l4, 2)); }
      }
    });
    window.addEventListener('mouseup', () => {
      if (drag && !drag.moved && drag.click) { V.sel = drag.click; draw(); hooks.select(); }
      drag = null;
    });
    cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.max(0, Math.min(ZOOMS.length - 1, V.zi + (e.deltaY < 0 ? 1 : -1))), e); }, { passive: false });
    window.addEventListener('resize', () => { if (!$('v-map').hidden) draw(); });
  }
  function zoomAt(zi, e) {
    const cv = $('mapCanvas'), r = cv.getBoundingClientRect();
    const px = e ? e.clientX - r.left : cv.clientWidth / 2, py = e ? e.clientY - r.top : cv.clientHeight / 2;
    const z0 = ZOOMS[V.zi], z1 = ZOOMS[zi];
    V.vx = (V.vx + px) / z0 * z1 - px; V.vy = (V.vy + py) / z0 * z1 - py; V.zi = zi;
    $('mapZoom').value = zi; draw();
  }
  function key(e) {
    const step = 64;
    if (e.key === 'ArrowLeft') V.vx -= step; else if (e.key === 'ArrowRight') V.vx += step;
    else if (e.key === 'ArrowUp') V.vy -= step; else if (e.key === 'ArrowDown') V.vy += step;
    else if (e.key === '+') return zoomAt(Math.min(ZOOMS.length - 1, V.zi + 1), null), true;
    else if (e.key === '-') return zoomAt(Math.max(0, V.zi - 1), null), true;
    else return false;
    draw(); return true;
  }
  function goTo(m, s, x, y) {
    if (m !== V.m || s !== V.s) { $('mapSel').value = m; load(m, s); }
    if (x !== undefined) { const cs = 16 * ZOOMS[V.zi], cv = $('mapCanvas'); V.sel = [x, y]; V.vx = x * cs - cv.clientWidth / 2; V.vy = y * cs - cv.clientHeight / 2; }
    draw();
  }
  root.DW3MAPTAB = { V, init, wire, draw, renderSide, key, goTo, load, ZOOMS };
})(typeof self !== 'undefined' ? self : this);
