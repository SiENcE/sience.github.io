// Tiles tab: the 6144 map tiles of the game (docs/formats/MAPTILES.md) and the composite tiles of the current scene,
// as a grid or a list, with a palette choice. Clicking a scene tile marks every cell of the map that uses it.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const S = root.SRS;
  const N_TILES = 6144;
  let ctx = null, rom = null, all = null, decoded = 0, timer = 0;
  let sel = null;                                // { kind: 'map'|'scene', id }
  let stats = null;                              // scene: slot -> { n, pal: [8 counts], cells: [] }
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const GRAY = Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]);

  function reset(r) {
    rom = r; all = new Uint8Array(N_TILES * 64); decoded = 0; sel = null; stats = null;
    clearTimeout(timer);
  }
  // decode the 6144 map tiles lazily in slices so the page stays responsive
  function decodeSome(ms) {
    const t0 = performance.now();
    while (decoded < N_TILES && performance.now() - t0 < ms) {
      all.set(ctx.st.tiles.tile(decoded), decoded * 64);
      decoded++;
    }
  }
  function ensureAll(done) {
    if (decoded >= N_TILES) { done(); return; }
    decodeSome(20);
    $('tiProgress').textContent = Math.round(decoded * 100 / N_TILES) + ' %';
    timer = setTimeout(() => ensureAll(done), 0);
  }

  function palette() {
    const v = $('tiPal').value, sc = ctx.st.scene;
    if (v === 'gray' || v === 'auto' || !sc) return GRAY;   // map tiles have no palette of their own (the map assigns it per cell)
    const p = +v;
    return sc.cgram.slice(p * 16, p * 16 + 16).map(S.bgr555);
  }
  function drawTile(g, px, pal, x, y, scale, transparent) {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const v = px[j * 8 + i];
      if (!v && transparent) { g.fillStyle = (i + j) & 1 ? '#242438' : '#1c1c2c'; }
      else { const c = pal[v] || [0, 0, 0]; g.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
      g.fillRect(x + i * scale, y + j * scale, scale, scale);
    }
  }
  function tileInfo(id) {
    const b = id >> 2;
    return { id, bank: 0x82 + (b >> 8), block: b & 0xFF, sub: id & 3, table: 0x8BEF19 + 2 * b };
  }

  // scene composite tiles: slot -> usage
  function sceneStats() {
    const sc = ctx.st.scene;
    stats = new Map();
    if (!sc) return;
    const W = S.WORLD_COLS;
    for (const m of [sc.bg1, sc.bg2]) {
      for (let i = 0; i < m.length; i++) {
        const w = m[i];
        if (!w) continue;
        const slot = w & 0x3FF;
        let e = stats.get(slot);
        if (!e) { e = { n: 0, pal: new Array(8).fill(0), cells: [] }; stats.set(slot, e); }
        e.n++; e.pal[(w >> 10) & 7]++; e.cells.push([i % W, Math.floor(i / W)]);
      }
    }
  }
  const bestPal = e => e.pal.indexOf(Math.max(...e.pal));
  function sceneSlots() {
    const sc = ctx.st.scene;
    if (!sc) return [];
    if (!stats) sceneStats();
    return [...sc.tiles.keys()].sort((a, b) => a - b).map(slot => ({ slot, img: sc.tiles.get(slot), use: stats.get(slot) || { n: 0, pal: new Array(8).fill(0), cells: [] } }));
  }

  let tripCache = null;
  function triples() { if (!tripCache || tripCache.sc !== ctx.st.scene) tripCache = { sc: ctx.st.scene, map: ctx.st.scene.b.slotTriples() }; return tripCache.map; }
  const tripText = t => t.filter((x, i) => i === 0 || x).map(x => '$' + hex(x & 0x3FFF, 4) + (x & 0x4000 ? 'h' : '')).join(' + ');

  // ---- views
  function render() {
    if (!rom || !ctx.st.scene && $('tiSet').value === 'scene') { $('tiView').textContent = tx('open a scene first'); return; }
    const set = $('tiSet').value, mode = $('tiMode').value;
    const box = $('tiView');
    if (set === 'map') {
      $('tiProgress').textContent = '';
      if (decoded < N_TILES) { box.textContent = tx('decoding tiles…'); ensureAll(render); return; }
      mode === 'grid' ? gridMap(box) : listMap(box);
    } else {
      mode === 'grid' ? gridScene(box) : listScene(box);
    }
    showDetail();
  }
  const scale = () => +$('tiScale').value;

  function gridCanvas(box, n, cols, getImg, getPal, getId, hoverText) {
    const sc = scale(), cell = 8 * sc + (sc > 1 ? 1 : 0), rows = Math.ceil(n / cols);
    const cv = document.createElement('canvas');
    cv.width = cols * cell; cv.height = rows * cell;
    cv.style.cssText = 'image-rendering:pixelated;cursor:pointer;display:block';
    const g = cv.getContext('2d');
    g.fillStyle = '#10111a'; g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < n; i++) drawTile(g, getImg(i), getPal(i), (i % cols) * cell, Math.floor(i / cols) * cell, sc, true);
    const mark = () => {
      if (!sel) return;
      const k = getId.index(sel);
      if (k < 0) return;
      g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.strokeRect((k % cols) * cell + 1, Math.floor(k / cols) * cell + 1, cell - 2, cell - 2);
    };
    mark();
    const at = ev => { const r = cv.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left) / cell), y = Math.floor((ev.clientY - r.top) / cell); const i = y * cols + x; return x < cols && i < n ? i : -1; };
    cv.onmousemove = ev => { const i = at(ev); if (i >= 0) ctx.status(hoverText(i)); };
    cv.onclick = ev => { const i = at(ev); if (i >= 0) { select(getId.sel(i)); } };
    box.textContent = '';
    box.appendChild(cv);
  }

  function gridMap(box) {
    const cols = Math.max(8, Math.floor(($('p-tiles').clientWidth - 24) / (8 * scale() + (scale() > 1 ? 1 : 0))));
    const bank = $('tiBank').value, first = bank === 'all' ? 0 : (+bank) * 1024, n = bank === 'all' ? N_TILES : 1024;
    gridCanvas(box, n, cols, i => all.subarray((first + i) * 64, (first + i) * 64 + 64), () => palette(),
      { sel: i => ({ kind: 'map', id: first + i }), index: s => s.kind === 'map' && s.id >= first && s.id < first + n ? s.id - first : -1 },
      i => { const t = tileInfo(first + i); return tx('map tile') + ' $' + hex(t.id, 4) + ' – ' + tx('bank') + ' $' + hex(t.bank, 2) + ', ' + tx('block') + ' $' + hex(t.block, 2) + ' #' + t.sub; });
  }
  function gridScene(box) {
    const slots = sceneSlots();
    const cols = Math.max(8, Math.floor(($('p-tiles').clientWidth - 24) / (8 * scale() + (scale() > 1 ? 1 : 0))));
    gridCanvas(box, slots.length, cols, i => slots[i].img, i => scenePal(slots[i]),
      { sel: i => ({ kind: 'scene', id: slots[i].slot }), index: s => s.kind === 'scene' ? slots.findIndex(x => x.slot === s.id) : -1 },
      i => tx('scene tile') + ' ' + slots[i].slot + ' – ' + slots[i].use.n + ' ' + tx('cells'));
  }
  function scenePal(s) {
    const v = $('tiPal').value;
    if (v === 'gray') return GRAY;
    if (v === 'auto') return ctx.st.scene.cgram.slice(bestPal(s.use) * 16, bestPal(s.use) * 16 + 16).map(S.bgr555);
    return palette();
  }

  function listCanvas(img, pal) {
    const c = document.createElement('canvas'); c.width = 24; c.height = 24; c.style.imageRendering = 'pixelated';
    drawTile(c.getContext('2d'), img, pal, 0, 0, 3, true);
    return c;
  }
  let page = 0;
  function pager(box, total, per) {
    const bar = document.createElement('div'); bar.className = 'grp';
    const prev = document.createElement('button'); prev.textContent = '◀'; prev.onclick = () => { page = Math.max(0, page - 1); render(); };
    const next = document.createElement('button'); next.textContent = '▶'; next.onclick = () => { page = Math.min(Math.ceil(total / per) - 1, page + 1); render(); };
    const lab = document.createElement('span'); lab.className = 'hint'; lab.textContent = (page * per) + ' – ' + Math.min(total, (page + 1) * per - 1) + ' / ' + total;
    bar.append(prev, next, lab); box.appendChild(bar);
  }
  function listMap(box) {
    const per = 128, bank = $('tiBank').value, first = bank === 'all' ? 0 : (+bank) * 1024, total = bank === 'all' ? N_TILES : 1024;
    page = Math.min(page, Math.ceil(total / per) - 1);
    box.textContent = '';
    pager(box, total, per);
    const t = document.createElement('table'), tb = document.createElement('tbody');
    const hr = document.createElement('tr');
    for (const h of ['', tx('tile'), tx('bank'), tx('block'), 'ROM', tx('colours')]) { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); }
    t.appendChild(hr);
    const pal = palette();
    for (let k = 0; k < per && page * per + k < total; k++) {
      const id = first + page * per + k, info = tileInfo(id), px = all.subarray(id * 64, id * 64 + 64);
      const tr = document.createElement('tr');
      if (sel && sel.kind === 'map' && sel.id === id) tr.className = 'sel';
      const c0 = document.createElement('td'); c0.appendChild(listCanvas(px, pal));
      tr.appendChild(c0);
      const used = new Set(px); used.delete(0);
      for (const v of ['$' + hex(id, 4), '$' + hex(info.bank, 2), '$' + hex(info.block, 2) + ' #' + info.sub, '$8B:' + hex(info.table & 0xFFFF, 4), used.size]) {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      }
      tr.onclick = () => select({ kind: 'map', id });
      tb.appendChild(tr);
    }
    t.appendChild(tb); box.appendChild(t);
  }
  function listScene(box) {
    const slots = sceneSlots(), sc = ctx.st.scene;
    box.textContent = '';
    const t = document.createElement('table'), tb = document.createElement('tbody');
    const hr = document.createElement('tr');
    for (const h of ['', 'slot', tx('map tiles'), tx('cells'), tx('palette')]) { const th = document.createElement('th'); th.textContent = h; hr.appendChild(th); }
    t.appendChild(hr);
    for (const s of slots) {
      const tr = document.createElement('tr');
      if (sel && sel.kind === 'scene' && sel.id === s.slot) tr.className = 'sel';
      const trip = triples().get(s.slot);
      const c0 = document.createElement('td'); c0.appendChild(listCanvas(s.img, scenePal(s)));
      tr.appendChild(c0);
      for (const v of [s.slot, trip ? tripText(trip) : '', s.use.n, s.use.n ? bestPal(s.use) : '–']) {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      }
      tr.onclick = () => select({ kind: 'scene', id: s.slot });
      tb.appendChild(tr);
    }
    t.appendChild(tb); box.appendChild(t);
  }

  // ---- selection + detail
  function select(s) {
    sel = s;
    ctx.st.tileHi = s && s.kind === 'scene' ? s.id : null;
    ctx.redrawOverlay();
    render();
  }
  function showDetail() {
    const d = $('tiDetail');
    d.textContent = '';
    if (!sel) { d.textContent = tx('Click a tile to see its details.'); d.className = 'hint'; return; }
    d.className = '';
    const big = document.createElement('canvas'); big.width = 8 * 12; big.height = 8 * 12; big.style.cssText = 'image-rendering:pixelated;float:left;margin-right:8px;border:1px solid #333a58';
    const lines = [];
    if (sel.kind === 'map') {
      const t = tileInfo(sel.id);
      drawTile(big.getContext('2d'), all.subarray(sel.id * 64, sel.id * 64 + 64), palette(), 0, 0, 12, true);
      lines.push(tx('map tile') + ' $' + hex(sel.id, 4) + ' (' + sel.id + ')', tx('bank') + ' $' + hex(t.bank, 2) + ', ' + tx('block') + ' $' + hex(t.block, 2) + ', #' + t.sub,
        tx('block table entry') + ' $' + hex(t.table >> 16, 2) + ':' + hex(t.table & 0xFFFF, 4), tx('4bpp planar, 32 bytes after decompression'));
    } else {
      const sc = ctx.st.scene, img = sc.tiles.get(sel.id), use = stats.get(sel.id) || { n: 0, pal: [], cells: [] };
      drawTile(big.getContext('2d'), img, scenePal({ use }), 0, 0, 12, true);
      const trip = triples().get(sel.id);
      lines.push(tx('scene tile') + ' ' + sel.id, tx('map tiles') + ': ' + (trip ? tripText(trip) : '?'), tx('used in') + ' ' + use.n + ' ' + tx('cells') + ' (' + tx('highlighted on the map') + ')',
        tx('palette use') + ': ' + use.pal.map((n, i) => n ? i + '×' + n : '').filter(Boolean).join(' '));
    }
    d.appendChild(big);
    for (const l of lines) { const p = document.createElement('div'); p.textContent = l; p.style.fontFamily = 'monospace'; d.appendChild(p); }
    const clr = document.createElement('div'); clr.style.clear = 'both'; d.appendChild(clr);
  }

  // a scene cell was clicked on the map: show its tile
  function pickCell(cx, cy) {
    const sc = ctx.st.scene;
    if (!sc) return;
    const W = S.WORLD_COLS;
    const w = sc.bg1[cy * W + cx] || sc.bg2[cy * W + cx];
    if (!w) return;
    $('tiSet').value = 'scene';
    if (!stats) sceneStats();
    select({ kind: 'scene', id: w & 0x3FF });
  }
  function cellText(cx, cy) {
    const sc = ctx.st.scene;
    if (!sc) return '';
    const W = S.WORLD_COLS, a = sc.bg1[cy * W + cx], b = sc.bg2[cy * W + cx];
    const f = w => w ? 'slot ' + (w & 0x3FF) + ' pal ' + ((w >> 10) & 7) + (w & 0x4000 ? ' h' : '') + (w & 0x8000 ? ' v' : '') : '–';
    return tx('cell') + ' ' + cx + ',' + cy + ': BG1 ' + f(a) + ' | BG2 ' + f(b);
  }

  function sceneChanged() { stats = null; if (sel && sel.kind === 'scene') sel = null; if (ctx && ctx.st.tab === 'tiles') render(); }

  function init(c) {
    ctx = c;
    const pals = '<option value="gray">' + tx('grey') + '</option><option value="auto">' + tx('scene palette (best fit)') + '</option>' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => '<option value="' + i + '">' + tx('BG palette') + ' ' + i + '</option>').join('');
    $('tiPal').innerHTML = pals; $('tiPal').value = 'auto';
    $('tiBank').innerHTML = '<option value="all">' + tx('all banks') + '</option>' + [0, 1, 2, 3, 4, 5].map(i => '<option value="' + i + '">' + tx('bank') + ' $' + hex(0x82 + i, 2) + '</option>').join('');
    for (const id of ['tiSet', 'tiMode', 'tiPal', 'tiScale', 'tiBank']) $(id).onchange = () => { page = 0; sel = id === 'tiSet' ? null : sel; ctx.st.tileHi = null; ctx.redrawOverlay(); render(); };
  }
  function show() { if (rom) render(); }

  root.SRTiles = { init, reset, show, sceneChanged, pickCell, cellText, select, get stats() { return stats; }, sceneSlots, get selection() { return sel; } };
})(window);
