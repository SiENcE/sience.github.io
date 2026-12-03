// Battle tab: the animated battle background of an enemy group (or any layer) in the big main area, rendered from the ROM with the game's
// own animation (editor/battlebg.js, docs/formats/BATTLEBG.md); edits of the background tables (Data tab) show immediately. Exports root.EBBattle.
(function (root) {
  'use strict';
  const BG = root.EBBG;
  const tx = (s) => root.EBI.tx(s);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] === true) e.setAttribute(k, ''); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  const $ = (id) => document.getElementById(id);
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 1, '0');
  const s88 = (v) => { const x = v & 0x8000 ? v - 0x10000 : v; return (x / 256).toFixed(2); };
  const LCOL = ['#3987e5', '#d95926'];                 // layer 1 / layer 2 (validated chart slots 1 and 2)
  const DTYPES = { 0: 'none', 1: 'horizontal wave', 2: 'horizontal, interlaced', 3: 'vertical compression', 4: 'interlaced from the vertical value' };
  const FRAME_MS = 1000 / 60.0988;
  let host = null, group = 0x1AF, layers = [5, 0], useGroup = true, states = [], imgs = [], frame = 0, playing = true, speedDiv = 1, zoom = 2, letterbox = true, graph = true;
  let raf = 0, last = 0, acc = 0, builtVer = -1, off = null, shown = false, thumbsDone = 0, thumbTimer = 0, filter = '';

  const rom = () => host.model().work;
  const dat = () => host.model().data;
  function groupSummary(g) { return dat().groupList(g).filter(([c]) => c).map(([c, e]) => (c > 1 ? c + ' x ' : '') + dat().get('enemy', e, 'name')).join(', '); }
  function rebuild() {
    const r = rom();
    if (useGroup) layers = BG.groupBg(r, group);
    const ids = layers.filter((i) => i > 0 && i < BG.N_LAYERS);
    imgs = ids.map((i) => BG.layerImage(r, i)); states = ids.map((i, sl) => new BG.LayerState(r, i, sl));
    frame = 0; builtVer = host.version();
    step(1);
  }
  function step(n) { for (let k = 0; k < (n || 1); k++) { for (const st of states) st.step(); frame++; } draw(); }
  function box() { return useGroup && letterbox ? BG.groupLetterbox(rom(), group) : [0, 224]; }
  function draw() {
    const cv = $('bbCanvas'); if (!cv || !states.length) return;
    if (!off) { off = document.createElement('canvas'); off.width = 256; off.height = 224; }
    const g = off.getContext('2d'), img = g.createImageData(256, 224);
    BG.toRGBA(BG.render5(states, imgs, 224, box()), img.data); g.putImageData(img, 0, 0);
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(off, 0, 0, 256 * zoom, 224 * zoom);
    drawGraph(); drawInfo();
  }
  // scanline offsets: the value the HDMA writes per line minus the layer's plain scroll (= the wave)
  function drawGraph() {
    const cv = $('bbGraph'); if (!cv) return; cv.hidden = !graph; if (!graph) return;
    const W = 180, Hh = 224 * zoom, c = cv.getContext('2d'); c.clearRect(0, 0, W, Hh);
    c.fillStyle = '#161828'; c.fillRect(0, 0, W, Hh); c.strokeStyle = '#4a4e70'; c.beginPath(); c.moveTo(W / 2 + 0.5, 0); c.lineTo(W / 2 + 0.5, Hh); c.stroke();
    c.font = '11px system-ui, sans-serif'; c.fillStyle = '#aab'; c.fillText(tx('offset per scanline'), 6, 14);
    states.forEach((st, k) => {
      if (!st.dtype) return;
      const ln = st.lines(224), [h, v] = st.scroll, base = st.dtype === 3 ? v : st.dtype === 4 ? v : h;
      let mx = 8; for (const [a, b] of ln) { let d = ((st.dtype === 3 ? b : a) - base) & 0xFFFF; if (d & 0x8000) d -= 0x10000; mx = Math.max(mx, Math.abs(d)); }
      c.strokeStyle = LCOL[k]; c.lineWidth = 2; c.beginPath();
      ln.forEach(([a, b], y) => { let d = ((st.dtype === 3 ? b : a) - base) & 0xFFFF; if (d & 0x8000) d -= 0x10000; const X = W / 2 + d / mx * (W / 2 - 8), Y = (y + 0.5) * zoom; if (y) c.lineTo(X, Y); else c.moveTo(X, Y); });
      c.stroke(); c.fillStyle = LCOL[k]; c.fillRect(6, 22 + 14 * k, 10, 3); c.fillStyle = '#dde'; c.fillText(tx('layer') + ' ' + (k + 1) + ' ±' + mx + ' px', 20, 27 + 14 * k);
    });
  }
  function drawInfo() {
    const box = $('bbInfo'); if (!box) return; box.innerHTML = '';
    $('bbFrame') && ($('bbFrame').textContent = tx('frame') + ' ' + frame);
    states.forEach((st, k) => {
      const i = layers.filter((q) => q > 0)[k], L = st.L, pal = el('div', { class: 'bbpal' });
      st.prevPal.forEach((cc, j) => { const r = (cc & 31) << 3, g = (cc >> 5 & 31) << 3, b = (cc >> 10 & 31) << 3, inR = st.cycle && ((j >= L.c1a && j <= L.c1b) || (st.cycle === 2 && j >= L.c2a && j <= L.c2b));
        pal.append(el('span', { class: 'sw' + (inR ? ' cyc' : ''), title: j + ': $' + hx(cc, 4), style: 'background:rgb(' + r + ',' + g + ',' + b + ')' })); });
      const lnk = (t, id, s) => el('a', { class: 'lnk', onclick: () => host.openData(t, id) }, s);
      const mid = st.mids[st.midx], did = st.dids[st.didx];
      box.append(el('div', { class: 'props' }, el('h4', {}, el('span', { style: 'color:' + LCOL[k] }, '■ '), tx('layer') + ' ' + (k + 1) + ': ', lnk('bglayer', i, '#' + i), ' · ' + L.bpp + ' bpp · gfx ' + L.gfx + ' · pal ' + L.pal),
        pal, el('div', { class: 'hint' }, tx('palette cycle') + ': ' + tx(['none', 'rotate range 1', 'rotate both ranges', 'mirror range 1'][st.cycle] || '?') + (st.cycle ? ' · ' + tx('every') + ' ' + st.speed + ' ' + tx('frames') : '')),
        el('dl', {}, el('dt', {}, tx('movement')), el('dd', {}, mid ? lnk('bgmove', mid, '#' + mid) : '-', ' ' + tx('position') + ' ' + st.scroll.join(', ') + ' · v ' + s88(st.hv) + ', ' + s88(st.vv) + (st.mtimer ? ' · ' + st.mtimer + ' f' : '')),
          el('dt', {}, tx('distortion')), el('dd', {}, did ? lnk('bgdist', did, '#' + did) : '-', ' ' + tx(DTYPES[st.dtype] || '?') + (st.dtype ? ' · freq ' + s88(st.freq) + ' · amp ' + s88(st.amp) + ' · phase ' + st.phase + (st.dtype >= 3 ? ' · comp ' + s88(st.comp) : '') : '') + (st.dtimer ? ' · ' + st.dtimer + ' f' : '')))));
    });
    if (!states.length) box.append(el('div', { class: 'hint' }, tx('this group has no battle background')));
  }
  // --- animation loop
  function loop(t) {
    raf = 0; if (!shown) return;
    if (playing) { if (last) acc += Math.min(200, t - last); last = t; const n = Math.floor(acc / (FRAME_MS * speedDiv)); if (n) { acc -= n * FRAME_MS * speedDiv; step(Math.min(n, 8)); } }
    else last = 0;
    raf = requestAnimationFrame(loop);
  }
  function start() { if (!raf && shown) { last = 0; acc = 0; raf = requestAnimationFrame(loop); } }
  // --- UI
  function renderTools() {
    const t = $('bbtools'); if (!t) return; t.innerHTML = '';
    const gin = el('input', { type: 'text', size: 5, value: hx(group, 3), title: tx('enemy group (hex)') });
    gin.addEventListener('change', () => { const v = parseInt(gin.value, 16); if (v >= 0 && v < 484) select({ group: v }); });
    const lin = (k) => { const i = el('input', { type: 'number', class: 'num', min: 0, max: 326, value: layers[k] || 0, title: tx('layer id, 0 = none') }); i.addEventListener('change', () => { const ls = layers.slice(); ls[k] = Math.max(0, Math.min(326, +i.value | 0)); select({ layers: ls }); }); return i; };
    const sel = (opts, val, f) => { const s = el('select', {}); for (const [v, l] of opts) s.append(el('option', { value: v, selected: String(v) === String(val) }, l)); s.onchange = () => f(s.value); return s; };
    const chk = (label, on, f) => { const i = el('input', { type: 'checkbox' }); i.checked = on; i.onchange = () => f(i.checked); return el('label', {}, i, el('span', {}, label)); };
    t.append(el('div', { class: 'grp' }, el('span', {}, tx('group')), el('button', { title: tx('previous group with a background'), onclick: () => nextGroup(-1) }, '◀'), gin, el('button', { title: tx('next group with a background'), onclick: () => nextGroup(1) }, '▶')),
      el('div', { class: 'sep' }),
      el('div', { class: 'grp' }, el('span', {}, tx('layers')), lin(0), lin(1)),
      el('div', { class: 'sep' }),
      el('div', { class: 'grp' }, el('button', { id: 'bbPlay', title: 'Space', onclick: () => { playing = !playing; renderTools(); start(); } }, playing ? '⏸ ' + tx('Pause') : '▶ ' + tx('Play')),
        el('button', { title: tx('one frame') + ' (.)', onclick: () => { playing = false; step(1); renderTools(); } }, '⏭'), el('button', { title: tx('from the start of the battle'), onclick: () => rebuild() }, '⟲')),
      el('label', {}, tx('speed') + ' ', sel([[1, '1x'], [2, '1/2'], [4, '1/4'], [16, '1/16']], speedDiv, (v) => { speedDiv = +v; })),
      el('label', {}, tx('zoom') + ' ', sel([[1, '1x'], [2, '2x'], [3, '3x']], zoom, (v) => { zoom = +v; layout(); })),
      chk(tx('letterbox'), letterbox, (v) => { letterbox = v; draw(); }), chk(tx('scanline graph'), graph, (v) => { graph = v; layout(); }),
      el('span', { class: 'hint', id: 'bbFrame' }));
    const gs = $('bbGroupLine'); if (gs) gs.textContent = useGroup ? tx('group') + ' ' + hx(group, 3) + ': ' + (groupSummary(group) || '-') : tx('layers chosen by hand');
  }
  function layout() {
    const cv = $('bbCanvas'), g = $('bbGraph'); if (!cv) return;
    cv.width = 256 * zoom; cv.height = 224 * zoom; cv.style.width = cv.width + 'px'; cv.style.height = cv.height + 'px';
    if (g) { g.width = 180; g.height = 224 * zoom; }
    draw();
  }
  function nextGroup(d) { let g = group; for (let k = 0; k < 484; k++) { g = (g + d + 484) % 484; if (BG.groupBg(rom(), g)[0]) { select({ group: g }); return; } } }
  function select(s) {
    if (!host || !host.model()) return;
    if (s.group !== undefined) { group = s.group; useGroup = true; }
    if (s.layer !== undefined) { layers = [s.layer, 0]; useGroup = false; }
    if (s.layers) { layers = s.layers; useGroup = false; }
    rebuild(); renderTools(); renderSide();
  }
  function renderSide() {
    const p = $('p-battle'); if (!p || !host.model()) return;
    p.innerHTML = '';
    p.append(el('div', { class: 'hint' }, tx('Battle backgrounds rendered from the ROM with the game\'s own animation (palette cycling, movement, scanline distortion), verified frame by frame against the running game. Edit the tables in the Data tab (Battle backgrounds, BG layers, BG movement, BG distortion); the preview follows.')));
    const fin = el('input', { type: 'text', placeholder: tx('search enemy or #group'), value: filter, style: 'flex:1' });
    fin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { filter = fin.value.trim().toLowerCase(); renderSide(); } });
    p.append(el('div', { class: 'row' }, fin, el('button', { onclick: () => { filter = fin.value.trim().toLowerCase(); renderSide(); } }, tx('Find'))));
    const tb = el('tbody'); let n = 0;
    for (let g = 0; g < 484; g++) {
      const [a, b] = BG.groupBg(rom(), g); if (!a) continue;
      const s = groupSummary(g);
      if (filter && !(filter.replace('#', '') === hx(g, 3).toLowerCase() || filter.replace('#', '') === String(g) || s.toLowerCase().includes(filter))) continue;
      if (++n > 300) continue;
      tb.append(el('tr', { class: useGroup && g === group ? 'sel' : '', onclick: () => select({ group: g }) }, el('td', {}, hx(g, 3)), el('td', {}, s || '-'), el('td', {}, a + (b ? ' + ' + b : ''))));
    }
    p.append(el('div', { class: 'bbList' }, el('table', {}, tb)), el('div', { class: 'hint' }, n + ' ' + tx('groups')));
    p.append(el('h4', {}, tx('All layers')), el('div', { id: 'bbThumbs' }));
    thumbsDone = 0; clearTimeout(thumbTimer); thumbTimer = setTimeout(thumbs, 30);
  }
  // 64 x 64 thumbnails of the 327 layers (still image, palette of the record), built a few per tick
  function thumbs() {
    const box = $('bbThumbs'); if (!box || !shown) return;
    const r = rom(), t0 = performance.now();
    while (thumbsDone < BG.N_LAYERS && performance.now() - t0 < 12) {
      const i = thumbsDone++; if (!i) continue;
      const L = BG.layer(r, i), img = BG.layerImage(r, i), pal = BG.palette(r, L.pal, L.bpp === 2 ? 4 : 16), cv = el('canvas', { width: 64, height: 64, title: tx('layer') + ' ' + i, class: 'bbth' });
      const g = cv.getContext('2d'), id = g.createImageData(64, 64);
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const c = img[(y * 4) * 256 + x * 4], col = c ? pal[c] : 0, o = 4 * (y * 64 + x); id.data[o] = (col & 31) << 3; id.data[o + 1] = (col >> 5 & 31) << 3; id.data[o + 2] = (col >> 10 & 31) << 3; id.data[o + 3] = 255; }
      g.putImageData(id, 0, 0); cv.onclick = () => select({ layer: i }); box.append(cv);
    }
    if (thumbsDone < BG.N_LAYERS) thumbTimer = setTimeout(thumbs, 0);
  }
  function show(on) {
    const wrap = $('battlewrap'), mc = $('mapcol'); if (!wrap || !mc) return;
    shown = !!on && !!host && !!host.model();
    mc.classList.toggle('battle', shown); wrap.hidden = !shown;
    if (shown) { if (builtVer < 0) rebuild(); renderTools(); layout(); renderSide(); start(); }
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  // the model changed (an edit): rebuild from the work ROM, keep the frame count
  function changed() { if (!host || !host.model() || builtVer === host.version()) return; const f = frame; rebuild(); if (f > 1) step(f - 1); if (shown) renderSide(); }
  function reset() { builtVer = -1; group = 0x1AF; useGroup = true; filter = ''; }
  function onKey(e) {
    if (!shown || e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return false;
    if (e.key === ' ') { playing = !playing; renderTools(); start(); return true; }
    if (e.key === '.') { playing = false; step(1); renderTools(); return true; }
    return false;
  }
  function init(h) { host = h; }
  root.EBBattle = { init, show, select, changed, reset, onKey, step, get frame() { return frame; }, get states() { return states; }, get group() { return group; }, get layers() { return layers; } };
})(typeof self !== 'undefined' ? self : this);
