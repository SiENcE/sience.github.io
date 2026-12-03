// UI of the Buck Rogers editor: header actions, tabs (maps, items, shops, monsters, team, scripts, text, graphics,
// tables, problems, info), undo/redo, project / ROM / IPS saving. Data: BRD (data.js), edits: BRE (edits.js),
// builder: BRB (build.js), cross references: BRX (xref.js), drawing: BRG (gfx.js), language: BRI (i18n.js).
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const OPD = window.BROP || null;
  const D = window.BRD, F = window.BRF, E_ = window.BRE, B = window.BRB, XR = window.BRX, G = window.BRG, I = window.BRI;
  const hex = (v, n) => D.hex(v, n);
  const tx = s => I.tx(s);

  // tiny DOM builder: h('div', {class: 'x', onclick: f}, 'text', child, [more])
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e[k] = v;
      else if (k in e && typeof e[k] !== 'function' && k !== 'list') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    const add = c => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else e.append(c instanceof Node ? c : String(c)); };
    kids.forEach(add);
    return e;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const opt = (value, label, sel) => h('option', { value: String(value), selected: !!sel }, label);
  const lnk = (label, fn, title) => h('a', { class: 'lnk', onclick: fn, title }, label);

  const st = {
    tab: 'maps', rom: null, E: null, P: null, X: null, fileName: '', savedSnap: '', lastBuild: null, problems: [],
    map: { k: 0, sel: { x: 0, y: 0 }, cs: 32, events: true, regions: true, coords: true, ws: 0, sync: true, hover: null, view: 'grid', reg: 0, isoZoom: 1, party: true, facing: 2, figs: true, cyc: -1 },
    item: 1, itemQ: '', shop: 1, mon: 0, team: 0,
    scr: { m: 0x11, hist: [], hi: null },
    text: { m: 'all', q: '', key: null },
    gfx: { cat: 'pictures', i: 0, f: 0, anim: false, scale: 4, icoPal: 'auto', custom: {} },
    ov: { i: 1, zoom: 1, layer: 'pos', starts: true, sel: null, hiClass: null },
    snd: null,
    sp: { time: 448, zoom: 1, boxes: true, sel: 2 },
    bf: { reg: 1, row: null, area: 'mars', type: 19, seed: 1, zoom: 1, flags: true, grid: false, sel: null, map: 0, x: 5, y: 4, facing: 3, ambush: false, ws: 0 },
  };

  function status(msg, cls) { const s = $('status'); s.textContent = msg; s.className = cls || ''; s.title = msg; }
  const snap = () => st.E ? JSON.stringify(st.E.edits) : '';
  const dirty = () => !!st.E && snap() !== st.savedSnap;

  // ============================================================================================ loading
  function loadFile(file) {
    if (/\.json$/i.test(file.name)) { if (st.E) readProjectFile(file); else status(tx('Load a ROM first'), 'warn'); return; }
    file.arrayBuffer().then(buf => openRom(buf, file.name), err => status(String(err), 'bad'));
  }
  function openRom(buf, name) {
    const id = D.identify(buf);
    if (!id.ok) {
      const msg = tx('This is not the supported ROM') + ' (' + name + '):\n' + id.problems.map(p => '• ' + p).join('\n');
      $('welcomeErr').textContent = msg;
      status(msg.replace(/\n/g, ' '), 'bad');
      return false;
    }
    if (dirty() && !confirm(tx('Discard the unsaved edits and load the new ROM?'))) return false;
    const t0 = performance.now();
    const P = D.parse(id.rom), E = E_.create(id.rom, P);
    st.rom = id.rom; st.P = P; st.E = E; st.X = XR.build(P); st.fileName = name; st.lastBuild = null;
    st.map.k = 0; st.map.sel = { x: 0, y: 0 }; st.map.ws = 0; st.item = 1; st.shop = 1; st.mon = 0; st.team = 0;
    st.scr = { m: 0x11, hist: [], hi: null }; st.text = { m: 'all', q: '', key: null }; st.gfx.i = 0; st.gfx.f = 0; st.thumbs = {};
    E.listeners.push(onChange);
    document.querySelectorAll('#side .pane, #detail .pane').forEach(p => { p.textContent = ''; });
    st.savedSnap = snap();
    $('welcome').hidden = true; $('welcomeErr').textContent = '';
    $('romname').textContent = name;
    computeProblems(); updateEditUi();
    showTab(st.tab);
    status(tx('ROM loaded') + ': ' + name + ' – CRC32 ' + hex(id.crc, 8) + ', ' + Object.keys(P.modules).length + ' ' + tx('script modules') + ', ' +
      P.maps.ids.length + ' ' + tx('maps') + ', ' + P.monsters.recs.length + ' ' + tx('monsters') + ' (' + Math.round(performance.now() - t0) + ' ms)', 'good');
    return true;
  }

  // ============================================================================================ edit helpers
  // kind 'save' = a party record of the loaded save file (st.save), not part of the ROM edits
  const get = (kind, key) => kind === 'save' ? saveRec(key) : E_.get(st.E, kind, key);
  function setRec(kind, key, fn, ck) { const r = get(kind, key); fn(r); if (kind === 'save') return saveSet(key, r); return E_.set(st.E, kind, key, r, ck); }
  const isEd = (kind, key) => kind === 'save' ? false : E_.isEdited(st.E, kind, key);
  const itemRec = id => get('items', id);
  // current word table (base + word edits), cached per edit state
  function words() {
    const key = JSON.stringify(st.E.edits.words);
    if (st.wordsKey !== key) { st.wordsKey = key; st.wordsCur = st.P.words.map((w, i) => st.E.edits.words[i] !== undefined ? st.E.edits.words[i] : w); }
    return st.wordsCur;
  }
  const itemName = id => D.itemName(words(), itemRec(id)) || '(' + tx('no name') + ')';
  const baseLabel = b => hex(b) + ' ' + (st.P.items[b] ? itemName(b) : '');
  // number input; commits on change (Enter / leaving the field / spinner)
  function num(id, val, max, onset, cls, min) {
    min = min || 0;
    const i = h('input', { type: 'number', id, min, max, value: val, class: cls || (max > 65535 ? 'n10' : max > 255 ? 'n5' : 'n3') });
    i.onchange = () => {
      const v = Number(i.value);
      if (!Number.isInteger(v) || v < min || v > max) { status(tx('value out of range') + ' (' + min + '–' + max + ')', 'bad'); i.value = val; return; }
      onset(v);
    };
    return i;
  }
  function sel(id, options, value, onset, title) {
    const s = h('select', { id, title });
    let found = false;
    for (const [v, l] of options) { const o = opt(v, l, v === value); if (v === value) found = true; s.appendChild(o); }
    if (!found) s.appendChild(opt(value, tx('other') + ' (' + value + ')', true));
    s.onchange = () => onset(isNaN(+s.value) ? s.value : +s.value);
    return s;
  }
  const hexBytes = a => a.map(b => hex(b)).join(' ');
  function parseHexBytes(s, n) {
    const p = s.trim().split(/[\s,]+/).filter(x => x);
    if (p.length !== n || !p.every(x => /^[0-9a-f]{1,2}$/i.test(x))) return null;
    return p.map(x => parseInt(x, 16));
  }

  // ============================================================================================ tabs
  const NOLIST = new Set(['tables', 'problems', 'info', 'enc', 'world', 'overland', 'space', 'battle', 'save', 'sound', 'code']);
  const TABS = {};
  function showTab(name) {
    st.tab = name;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('#side .pane, #detail .pane').forEach(p => p.classList.toggle('on', p.id === 'l-' + name || p.id === 'd-' + name));
    $('main').classList.toggle('nolist', NOLIST.has(name));
    if (name !== 'gfx') stopAnim();
    if (st.E) TABS[name].render();
  }
  // re-render the current tab, keeping focus, caret and scroll positions
  function keepState(fn) {
    const a = document.activeElement, id = a && a.id;
    let s0 = null, s1 = null;
    try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) { /* not a text field */ }
    const scr = [...document.querySelectorAll('.pane.on, .pane.on [data-scr]')].map(e => [e.id || e.dataset.scr, e.scrollTop, e.scrollLeft]);
    fn();
    for (const [k, t, l] of scr) { const e = $(k) || document.querySelector('[data-scr="' + k + '"]'); if (e) { e.scrollTop = t; e.scrollLeft = l; } }
    if (id) { const n = $(id); if (n && n !== a) { n.focus(); try { if (s0 !== null) n.setSelectionRange(s0, s1); } catch (e) { /* number */ } } }
  }
  function refresh() { const t = TABS[st.tab]; if (st.E && t) keepState(() => (t.refresh || t.render).call(t)); }
  function onChange() { updateEditUi(); scheduleProblems(); refresh(); }

  // list table: rows [{key, cells[], cls}], onpick(key)
  function listTable(head, rows, selKey, onpick, id) {
    const tb = h('tbody');
    for (const r of rows) {
      const tr = h('tr', { class: (r.key === selKey ? 'sel ' : '') + (r.cls || '') }, r.cells.map((c, i) => h('td', { class: head[i] && head[i][1] }, c)));
      tr.onclick = () => onpick(r.key);
      tr.dataset.key = r.key;
      tb.appendChild(tr);
    }
    return h('table', { class: 'list', id }, h('thead', null, h('tr', null, head.map(([l, c]) => h('th', { class: c }, l)))), tb);
  }
  function scrollSel(container) { const s = container.querySelector('tr.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }

  // ============================================================================================ maps
  const mapId = k => st.P.maps.ids[k];
  const mapModules = k => [...new Set((st.X.mapModules[mapId(k)] || []).map(r => r.module))];
  const modName = m => hex(m) + (F.MODULE_NAMES[m] ? ' ' + F.MODULE_NAMES[m] : '');
  const mapWallsets = k => st.X.wallsetOf[mapId(k)] || [];
  function mapDoor() { const l = mapWallsets(st.map.k), v = l[Math.min(st.map.ws, l.length - 1)]; return v === undefined ? null : st.P.wallsets[Math.floor(v / 3)] || null; }
  const DOORN = { 255: 'no wall', 0: 'solid', 1: 'solid (1)', 2: 'doorway' };
  const doorName = d => d === undefined ? '?' : tx(DOORN[d] || 'class ' + d);
  // scripts that react to event value ev on map k: direct compares + the ONGOTO dispatch of (ev & mask)
  function eventScripts(k, ev, zero) {
    if (!ev && !zero) return [];
    const out = (st.X.events[mapId(k) + ':' + ev] || []).map(r => ({ module: r.module, addr: r.addr, label: r.how + ' ' + ev }));
    for (const key in st.X.eventJumps) {
      const [mp, v] = key.split(':').map(Number);
      if (mp !== mapId(k)) continue;
      for (const j of st.X.eventJumps[key]) if ((ev & j.mask) === v) out.push({ module: j.module, addr: j.addr, label: (j.how === 'ONGOTO' || j.how === 'ONGOSUB' ? j.how + ' #' + v : '#' + v + (j.facing !== null && j.facing !== undefined ? ' ' + tx('facing') + ' ' + 'NESW'[j.facing & 3] : '') + ' ' + j.how) + ' → L' + hex(j.addr, 4) });
    }
    return out;
  }
  function testedEvents(k) { const s = new Set(), m = get('maps', k); for (let c = 0; c < 256; c++) { const e = m[512 + c]; if (e && eventScripts(k, e).length) s.add(e); } return s; }
  function mapOpts() {
    const ws = mapDoor();
    return { map: get('maps', st.map.k), cs: st.map.cs, door: ws ? ws.door : null, events: st.map.events, regions: st.map.regions ? st.X.regions[mapId(st.map.k)] || [] : null,
      sel: st.map.sel, hover: st.map.hover, tested: testedEvents(st.map.k), coords: st.map.coords };
  }
  function drawMapNow() { if (st.map.view === 'iso') return drawIsoNow(); const c = $('mapCv'); if (c) { st.map.lastOpts = mapOpts(); G.drawMap(c, st.map.lastOpts); } }
  // ---- isometric game view (editor/iso.js, pixel-exact port of the game's draw routine)
  // NEWREGION instructions of the modules that load this map, one entry per instruction: [{label, rects, bwall}]
  function regionSets(k) {
    const by = new Map();
    for (const r of st.X.regions[mapId(k)] || []) {
      const key = r.module + ':' + r.addr;
      if (!by.has(key)) by.set(key, { label: 'NEWREGION ' + hex(r.module) + ':' + hex(r.addr, 4), rects: [], bwall: r.args[0] });
      by.get(key).rects.push(r.args.slice(2));
    }
    return [{ label: tx('none (whole map)'), rects: [], bwall: 0 }].concat([...by.values()]);
  }
  // area palette of the iso view: LOADPIECES v selects palette v / 3, unless the module follows it with PALETTE p
  function mapPalette(k, v) { const o = st.X.wallsetPal[mapId(k)]; return o && o[v] !== undefined ? o[v] : Math.floor(v / 3); }
  function isoView() {
    const k = st.map.k, wl = mapWallsets(k), wsv = wl.length ? wl[Math.min(st.map.ws, wl.length - 1)] : 1;
    const rs = regionSets(k), rg = rs[Math.min(st.map.reg, rs.length - 1)];
    const m = get('maps', k), key = JSON.stringify([k, wsv, rg.rects, rg.bwall]) + m.join(',');
    if (st.map.isoKey !== key) {
      const v = BRV.create(st.rom, m, wsv, rg.rects, rg.bwall);
      const can = v.renderIndex(0, 0, BRV.WORLD_W, BRV.WORLD_H), cram = BRV.cram(st.rom, mapPalette(k, wsv)), pal = cram.map(BRV.rgb);
      const img = new ImageData(BRV.WORLD_W, BRV.WORLD_H), cyc = [];
      for (let i = 0; i < can.length; i++) { const c = can[i] ? pal[can[i]] : [8, 8, 16]; img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255; if (can[i] >= 48 - st.P.palCycle.count && can[i] < 48) cyc.push(i); }
      const off = document.createElement('canvas'); off.width = BRV.WORLD_W; off.height = BRV.WORLD_H; off.getContext('2d').putImageData(img, 0, 0);
      st.map.isoKey = key; st.map.isoImg = off; st.map.isoClip = v.map;
      Object.assign(st.map, { isoCan: can, isoData: img, isoCram: cram, isoCycPix: cyc, isoCycStep: 0 });
    }
    return st.map.isoImg;
  }
  // ---- area palette cycle ($E048, verified in the game): colours 13-15 of line 2 rotate every $780 / [9BCB] frames.
  // The speeds are the SAVE n,[9BCB] lines of the modules that load the map.
  function cycleSpeeds(k) {
    const out = [];
    for (const m of mapModules(k)) for (const r of st.P.modules[m].listing)
      if (r.name === 'SAVE' && r.ops && r.ops[1] && r.ops[1][0] === 1 && r.ops[1][1] === 0x9BCB && r.ops[0][0] === 0) out.push({ module: m, addr: r.addr, speed: E_.get(st.E, 'ecl', E_.eclKey(m, r.addr, 0)) ?? r.ops[0][1] });
    return out;
  }
  const cycleEvery = v => v ? Math.round(st.P.palCycle.period / v * 10) / 10 : 0;
  function isoCyclePaint(step) {
    const n = st.P.palCycle.count; let line = st.map.isoCram.slice(32, 48);
    for (let i = 0; i < step % n; i++) line = D.paletteCycleStep(line, n);
    const d = st.map.isoData.data;
    for (const i of st.map.isoCycPix) { const c = BRV.rgb(line[st.map.isoCan[i] - 32]); d[4 * i] = c[0]; d[4 * i + 1] = c[1]; d[4 * i + 2] = c[2]; }
    st.map.isoImg.getContext('2d').putImageData(st.map.isoData, 0, 0);
    st.map.isoCycStep = step % n;
  }
  let cycTimer = 0;
  function cycleStop() { if (cycTimer) { clearInterval(cycTimer); cycTimer = 0; } if (st.map.isoCycStep && st.map.isoData) { isoCyclePaint(0); drawIsoNow(); } }
  function cycleStart(speed) {
    cycleStop();
    if (!speed) return;
    const t0 = performance.now();
    cycTimer = setInterval(() => {
      if (!$('mapCv') || st.map.view !== 'iso' || st.tab !== 'maps') return cycleStop();
      isoView();
      const steps = Math.floor(Math.floor((performance.now() - t0) * 60 / 1000) * speed / st.P.palCycle.period) % st.P.palCycle.count;
      if (steps !== st.map.isoCycStep) { isoCyclePaint(steps); drawIsoNow(); }
    }, 16);
  }
  // Scripted figures to draw: the absolute ones (ADDFIGURE2 / ADDCORPSE2) of every module that loads the map, and
  // the relative ones (ADDFIGURE / ADDCORPSE) whose script the selected square reaches (BRX figureScenes), placed
  // from that square. Lines with variable operands cannot be placed statically ({ skip: true }).
  const FIG_OPS = { 0x53: 1, 0x54: 1, 0x55: 1, 0x56: 1 };
  function mapFigures(k) {
    const id = mapId(k), out = [], seen = new Set(), { x, y } = st.map.sel;
    const imm = r => r.ops.slice(0, r.op === 0x54 || r.op === 0x56 ? 3 : 4).every(o => o[0] === 0);
    const add = (m, r, cell) => {
      const key = m + ':' + r.addr + ':' + (cell ? cell.join(',') : ''); if (seen.has(key)) return; seen.add(key);
      if (!imm(r)) { out.push({ module: m, row: r, cell, skip: true }); return; }
      const v = r.ops.map(o => o[1]), corpse = r.op === 0x54 || r.op === 0x56;
      const [px, py] = BRV.figurePos(st.rom, r.op, v[0], v[1], cell || [0, 0]);
      out.push({ module: m, row: r, cell, fig: v[2], frame: corpse ? 0x10 : v[3], px, py, abs: r.op >= 0x55 });
    };
    for (const lm of st.X.mapModules[id] || []) for (const r of st.P.modules[lm.module].listing) if (r.op === 0x55 || r.op === 0x56) add(lm.module, r, null);
    for (const f of (st.X.figureScenes[id] || [])) if (f.cell[0] === x && f.cell[1] === y && (f.ops.length && (f.name === 'ADDFIGURE' || f.name === 'ADDCORPSE')))
      add(f.module, st.P.modules[f.module].listing.find(r => r.addr === f.addr && r.op !== undefined), [x, y]);
    return out;
  }
  // sprite layer (party + figures) as a playfield-sized canvas, cached
  function isoSprites(k) {
    const figs = st.map.figs ? mapFigures(k).filter(f => !f.skip) : [], { x, y } = st.map.sel;
    const wl = mapWallsets(k), wsv = wl.length ? wl[Math.min(st.map.ws, wl.length - 1)] : 1;
    const key = JSON.stringify([k, st.map.party && [x, y, st.map.facing], figs.map(f => [f.fig, f.frame, f.px, f.py]), wsv]);
    if (st.map.sprKey === key) return st.map.sprImg;
    const W = BRV.WORLD_W, H = BRV.WORLD_H, can = new Uint8Array(W * H);
    if (st.map.party) BRV.drawParty(can, W, H, 0, 0, st.rom, x, y, st.map.facing);
    for (const f of figs) BRV.drawFigure(can, W, H, 0, 0, st.rom, f.fig, f.frame, f.px, f.py);
    const pal = BRV.cram(st.rom, Math.floor(wsv / 3)).map(BRV.rgb), img = new ImageData(W, H);
    for (let i = 0; i < can.length; i++) if (can[i]) { const c = pal[can[i]]; img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255; }
    const off = document.createElement('canvas'); off.width = W; off.height = H; off.getContext('2d').putImageData(img, 0, 0);
    st.map.sprKey = key; st.map.sprImg = off;
    return off;
  }
  // floor parallelogram of cell (x, y) in playfield pixels: top edge (X0, Y0)-(X0+$48, Y0), bottom edge shifted by ($30, $30)
  const isoCell = (x, y) => [0x48 * x + 0x30 * y, 0x30 * y + 12];
  function isoAt(cv, ev) {
    const r = cv.getBoundingClientRect(), z = st.map.isoZoom, X = (ev.clientX - r.left) / z, Y = (ev.clientY - r.top) / z;
    const y = Math.floor((Y - 12) / 0x30); if (y < 0 || y > 15) return null;
    const x = Math.floor((X - (Y - (0x30 * y + 12)) - 0x30 * y) / 0x48);
    return x >= 0 && x < 16 ? { x, y } : null;
  }
  function drawIsoNow() {
    const cv = $('mapCv'); if (!cv) return;
    const img = isoView(), z = st.map.isoZoom;
    cv.width = BRV.WORLD_W * z; cv.height = BRV.WORLD_H * z;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, cv.width, cv.height);
    if (st.map.party || st.map.figs) g.drawImage(isoSprites(st.map.k), 0, 0, cv.width, cv.height);
    const poly = (x, y, col, w) => { const [X, Y] = isoCell(x, y); g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      g.moveTo(X * z, Y * z); g.lineTo((X + 0x48) * z, Y * z); g.lineTo((X + 0x78) * z, (Y + 0x30) * z); g.lineTo((X + 0x30) * z, (Y + 0x30) * z); g.closePath(); g.stroke(); };
    const m = st.map.isoClip, tested = testedEvents(st.map.k);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (st.map.events) {
      g.font = (10 * z) + 'px monospace';
      for (let c = 0; c < 256; c++) { const e = m[512 + c]; if (!e) continue; const [X, Y] = isoCell(c & 15, c >> 4);
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect((X + 0x3C - 11) * z, (Y + 0x18 - 6) * z, 22 * z, 12 * z);
        g.fillStyle = tested.has(e) ? '#ffd84a' : '#aab'; g.fillText(String(e), (X + 0x3C) * z, (Y + 0x18) * z); }
    }
    if (st.map.coords) { g.font = (9 * z) + 'px monospace'; g.fillStyle = '#8f9ad0';
      for (let i = 0; i < 16; i++) { let [X, Y] = isoCell(i, 0); g.fillText('x' + i, (X + 0x24) * z, (Y - 6) * z); [X, Y] = isoCell(0, i); g.fillText('y' + i, (X + 6) * z, (Y + 0x18) * z); } }
    if (st.map.hover) poly(st.map.hover.x, st.map.hover.y, 'rgba(255,255,255,.55)', 1);
    poly(st.map.sel.x, st.map.sel.y, '#fff', 2);
  }
  const WALLS = ['N', 'E', 'S', 'W'];
  function wallsOf(m, c) { return [m[c] >> 4, m[c] & 15, m[256 + c] >> 4, m[256 + c] & 15]; }
  function putWall(m, c, side, t) {
    if (side === 0) m[c] = (t << 4) | (m[c] & 15);
    else if (side === 1) m[c] = (m[c] & 0xF0) | t;
    else if (side === 2) m[256 + c] = (t << 4) | (m[256 + c] & 15);
    else m[256 + c] = (m[256 + c] & 0xF0) | t;
  }
  function setWall(side, t) {
    const { x, y } = st.map.sel, c = y * 16 + x;
    setRec('maps', st.map.k, m => {
      putWall(m, c, side, t);
      if (st.map.sync) {
        const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side], nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < 16 && ny >= 0 && ny < 16) putWall(m, ny * 16 + nx, (side + 2) % 4, t);
      }
    });
  }
  function cellInfo(x, y) {
    const m = get('maps', st.map.k), c = y * 16 + x, w = wallsOf(m, c), ev = m[512 + c], ws = mapDoor();
    let s = 'x ' + x + ', y ' + y + ' · ' + w.map((t, i) => WALLS[i] + ' ' + t + (t && ws ? ' (' + doorName(ws.door[t]) + ')' : '')).join(' ') + ' · ' + tx('event') + ' ' + ev;
    const refs = eventScripts(st.map.k, ev);
    if (refs.length) s += ' – ' + refs.map(r => hex(r.module) + ':' + hex(r.addr, 4) + ' ' + r.label).join(', ');
    else if (ev) s += ' – ' + tx('no script compares [9AF9] with this value');
    return s;
  }
  TABS.maps = {
    render() { this.list(); this.detail(); },
    refresh() { this.list(); this.props(); drawMapNow(); },
    list() {
      const rows = st.P.maps.ids.map((id, k) => ({ key: k, cls: isEd('maps', k) ? 'ed' : '',
        cells: [String(k), hex(id), mapModules(k).map(modName).join(', ') || '–', mapWallsets(k).map(v => Math.floor(v / 3)).join(', ') || '–'] }));
      const el = $('l-maps'); el.textContent = '';
      el.append(h('div', { class: 'hint' }, tx('The 18 maps of the map file (16 × 16 cells). Modules = scripts that load the map (LOADFILES); wall sets from LOADPIECES.')),
        listTable([['#', 'num'], ['id'], [tx('modules')], [tx('wall sets')]], rows, st.map.k, k => { st.map.k = k; st.map.ws = 0; st.map.reg = regionSets(k).length > 1 ? 1 : 0; this.render(); }));
      scrollSel(el);
    },
    detail() {
      const el = $('d-maps'); el.textContent = '';
      const k = st.map.k, wl = mapWallsets(k);
      const zoom = sel('mapZoom', [16, 20, 24, 32, 40, 48].map(v => [v, v + ' px']), st.map.cs, v => { st.map.cs = v; drawMapNow(); });
      const chk = (id, key, label) => h('label', null, h('input', { type: 'checkbox', id, checked: st.map[key], onchange: e => { st.map[key] = e.target.checked; drawMapNow(); if (key === 'sync') this.props(); } }), tx(label));
      const wsSel = sel('mapWs', wl.map((v, i) => [i, 'LOADPIECES ' + v + ' → ' + tx('wall set') + ' ' + Math.floor(v / 3) + (mapPalette(k, v) !== Math.floor(v / 3) ? ' · PALETTE ' + mapPalette(k, v) : '')]), Math.min(st.map.ws, Math.max(0, wl.length - 1)), v => { st.map.ws = v; this.detail(); }, tx('wall set whose door classes are shown'));
      if (!wl.length) wsSel.disabled = true;
      el.append(h('div', { class: 'tools' },
        h('b', null, tx('Map') + ' ' + hex(mapId(k)) + ' (#' + k + ')'), h('span', { class: 'hint' }, mapModules(k).map(modName).join(', ')),
        sel('mapView', [['grid', tx('top-down grid')], ['iso', tx('isometric (game view)')]], st.map.view, v => { st.map.view = v; this.detail(); }),
        st.map.view === 'iso' ? h('label', null, tx('Zoom'), ' ', sel('mapIsoZoom', [[1, '1×'], [2, '2×'], [3, '3×']], st.map.isoZoom, v => { st.map.isoZoom = v; drawMapNow(); }))
          : h('label', null, tx('Cell size'), ' ', zoom),
        chk('mapEv', 'events', 'event ids'), st.map.view === 'iso' ? null : chk('mapReg', 'regions', 'regions (NEWREGION)'), chk('mapCo', 'coords', 'coordinates'),
        st.map.view === 'iso' ? chk('mapParty', 'party', 'party') : null,
        st.map.view === 'iso' ? sel('mapFacing', [[0, tx('facing N')], [1, tx('facing E')], [2, tx('facing S')], [3, tx('facing W')]], st.map.facing, v => { st.map.facing = v; drawMapNow(); }, tx('facing of the party figure')) : null,
        st.map.view === 'iso' ? chk('mapFigs', 'figs', 'script figures') : null,
        st.map.view === 'iso' ? (() => { const sp = cycleSpeeds(k), cur = Math.min(st.map.cyc, sp.length - 1);
          const c = sel('mapCycle', [[-1, tx('palette cycle off')]].concat(sp.map((r, i) => [i, tx('palette cycle') + ': SAVE ' + r.speed + ',[9BCB] ' + hex(r.module) + ':' + hex(r.addr, 4) + ' – ' + (r.speed ? tx('every') + ' ' + cycleEvery(r.speed) + ' ' + tx('frames') : tx('off'))])), cur,
            v => { st.map.cyc = v; cycleStart(v >= 0 ? sp[v].speed : 0); }, tx('colours 13-15 of the area palette rotate while the game waits ($E048); speed = the SAVE n,[9BCB] lines of the modules that load this map'));
          if (cur >= 0) setTimeout(() => cycleStart(sp[cur].speed), 0); else cycleStop();
          return c; })() : null,
        h('label', null, wsSel),
        st.map.view === 'iso' ? h('label', null, sel('mapRegSel', regionSets(k).map((r, i) => [i, r.label + (r.rects.length ? ' (' + r.rects.length + ')' : '')]), Math.min(st.map.reg, regionSets(k).length - 1), v => { st.map.reg = v; drawMapNow(); }, tx('regions the script sets before the map is drawn (walls and events outside them are removed)'))) : null));
      const ws = mapDoor(), lg = h('div', { id: 'legend' });
      for (let t = 1; t < 16; t++) {
        const d = ws ? ws.door[t] : undefined;
        lg.appendChild(h('span', { title: tx('wall type') + ' ' + t + ': ' + doorName(d) }, h('span', { class: 'sw' + (d === 2 ? ' dash' : ''), style: 'border-top-color:' + G.WALL_COLORS[t] + (d === 255 ? ';opacity:.5;border-top-style:dotted' : '') }), t + ' ' + doorName(d)));
      }
      const cv = h('canvas', { id: 'mapCv' });
      const cellAt = ev => st.map.view === 'iso' ? isoAt(cv, ev) : G.cellAt(cv, st.map.lastOpts, ev);
      cv.onmousemove = ev => {
        const c = cellAt(ev);
        if (!c) { if (st.map.hover) { st.map.hover = null; drawMapNow(); } return; }
        if (!st.map.hover || st.map.hover.x !== c.x || st.map.hover.y !== c.y) { st.map.hover = c; drawMapNow(); status(cellInfo(c.x, c.y)); }
      };
      cv.onmouseleave = () => { st.map.hover = null; drawMapNow(); };
      cv.onclick = ev => { const c = cellAt(ev); if (c) selectCell(c.x, c.y); };
      el.append(h('div', { id: 'mapRow' }, h('div', { id: 'mapWrap' }, cv, lg,
        h('div', { class: 'hint' }, tx('Each cell draws its own four walls just inside its edges, so a wall stored in only one of the two cells that share an edge shows as a single line. Dashed = doorway (door class 2 of the selected wall set), dotted = wall type without a door class (no wall in the game). Yellow event ids are tested by a script, grey ones are not.'))),
      h('div', { id: 'mapProps' })));
      drawMapNow(); this.props();
    },
    props() {
      const el = $('mapProps'); if (!el) return;
      el.textContent = '';
      const k = st.map.k, { x, y } = st.map.sel, c = y * 16 + x, m = get('maps', k), w = wallsOf(m, c), ev = m[512 + c], ws = mapDoor();
      const box = h('div', { class: 'box' }, h('h4', null, tx('Cell') + ' ' + x + ', ' + y), h('div', { class: 'hint' }, tx('arrow keys move the selection')));
      const form = h('div', { class: 'form' });
      const wopts = Array.from({ length: 16 }, (_, t) => [t, t === 0 ? '0 – ' + tx('no wall') : t + ' – ' + (ws ? doorName(ws.door[t]) : '?')]);
      WALLS.forEach((n, i) => form.append(h('label', null, tx(['North wall', 'East wall', 'South wall', 'West wall'][i])), sel('mapW' + n, wopts, w[i], t => setWall(i, t))));
      form.append(h('label', null, tx('Event id')), num('mapEvId', ev, 255, v => setRec('maps', k, mm => { mm[512 + c] = v; }, 'map:' + k + ':ev:' + c)));
      box.append(form, h('label', { style: 'display:block;margin-top:6px' }, h('input', { type: 'checkbox', id: 'mapSync', checked: st.map.sync, onchange: e => { st.map.sync = e.target.checked; } }), ' ', tx('keep shared walls in sync')));
      // neighbours' view of the shared edges
      const nb = [[0, -1, 2], [1, 0, 3], [0, 1, 0], [-1, 0, 1]].map(([dx, dy, s], i) => {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx > 15 || ny < 0 || ny > 15) return WALLS[i] + ': ' + tx('map border');
        const t = wallsOf(m, ny * 16 + nx)[s];
        return WALLS[i] + ': ' + tx('neighbour has') + ' ' + t + (t !== w[i] ? ' ≠' : '');
      });
      box.append(h('div', { class: 'hint' }, nb.join(' · ')));
      el.append(box);
      const refs = eventScripts(k, ev, true);
      const eb = h('div', { class: 'box' }, h('h4', null, tx('Scripts testing event') + ' ' + ev + (ev ? ' ($' + hex(ev) + ')' : '')),
        h('div', { class: 'hint', id: 'mapEvBits' }, tx('id (bits 0-5)') + ' ' + (ev & 63) + (ev & 0x40 ? ' · ' + tx('bit 6 set: not used by the game') : '') + ' · ' + (ev & 0x80 ? tx('bit 7: floor frame 1') : tx('bit 7 clear: floor frame 0'))));
      if (!refs.length) eb.append(h('div', { class: 'hint' }, ev ? tx('no script compares [9AF9] with this value') : tx('no event in this cell')));
      else eb.append(h('div', { class: 'chips' }, refs.map(r => lnk(hex(r.module) + ':' + hex(r.addr, 4) + ' ' + r.label, () => openScript(r.module, r.addr)))));
      const regs = (st.X.regions[mapId(k)] || []).filter(r => { const [, , x1, y1, x2, y2] = r.args; return x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2); });
      if (regs.length) eb.append(h('h4', null, tx('Regions containing the cell')), h('div', { class: 'chips' }, regs.map(r => lnk('NEWREGION ' + r.args.join(','), () => openScript(r.module, r.addr)))));
      eb.append(h('div', { class: 'chips' }, lnk(tx('battlefield of a fight on this square'), () => { Object.assign(st.bf, { area: 'indoor', map: k, x, y, ws: st.map.ws, reg: st.map.reg, facing: st.map.facing, sel: null }); showTab('battle'); })));
      el.append(eb);
      if (st.map.view === 'iso') {   // scripted figures of this square (relative) and of the map (absolute)
        const fl = mapFigures(k), fb = h('div', { class: 'box', id: 'mapFigBox' }, h('h4', null, tx('Script figures')));
        const line = f => lnk(hex(f.module) + ':' + hex(f.row.addr, 4) + ' ' + f.row.name + ' ' + f.row.args.join(',') + (f.skip ? ' – ' + tx('variable operands, not drawn') : ''), () => openScript(f.module, f.row.addr));
        const here = fl.filter(f => f.cell), abs = fl.filter(f => !f.cell);
        fb.append(h('div', { class: 'hint' }, tx('placed when the party stands on this square') + ':'), h('div', { class: 'chips' }, here.length ? here.map(line) : h('span', { class: 'hint' }, tx('none'))));
        if (abs.length) fb.append(h('div', { class: 'hint' }, tx('at fixed cells (ADDFIGURE2 / ADDCORPSE2)') + ':'), h('div', { class: 'chips' }, abs.map(line)));
        fb.append(h('div', { class: 'hint' }, tx('Drawn like the game (positions and pixels verified with tools/verify_figures_run.py). Which lines run depends on the script (conditions); corpses are drawn unflipped (the game flips them at random).')));
        el.append(fb);
      }
      const ml = h('div', { class: 'box' }, h('h4', null, tx('Loaded by')));
      ml.append(h('div', { class: 'chips' }, (st.X.mapModules[mapId(k)] || []).map(r => lnk(modName(r.module) + ' @' + hex(r.addr, 4), () => openScript(r.module, r.addr)))));
      el.append(ml);
    },
  };
  function selectCell(x, y) { st.map.sel = { x, y }; TABS.maps.props(); drawMapNow(); status(cellInfo(x, y)); }

  // ============================================================================================ items
  function gearSlots(rec) { const out = []; for (let s = 0; s < F.GEAR_SLOTS; s++) { const o = F.GEAR + s * F.GEAR_LEN, g = rec.slice(o, o + F.GEAR_LEN); if (!g[0]) break; out.push(g); } return out; }
  // the item of the current table a gear slot is a copy of (same base id and name), 0 = none
  function slotItem(g) {
    const n = D.itemName(words(), g);
    for (let i = 1; i < 0x5C; i++) { const r = itemRec(i); if (r[0] === g[0] && D.itemName(words(), r) === n) return i; }
    return 0;
  }
  function carriers(id) {
    const out = [], r0 = itemRec(id), n0 = D.itemName(words(), r0);
    for (const [kind, recs] of [['monsters', st.P.monsters.recs], ['pregens', st.P.pregens.recs]]) recs.forEach((_, k) => {
      const g = gearSlots(get(kind, k)).filter(s => s[0] === r0[0] && D.itemName(words(), s) === n0);
      if (g.length) out.push([kind, k]);
    });
    return out;
  }
  const charName = (kind, k) => F.getField(get(kind, k), F.fieldByKey.name) || '(' + tx('empty slot') + ')';
  function availOptions() {
    const o = [[0, tx('never sold')], [255, tx('sold')]];
    for (let b = 1; b < 0x27; b++) o.push([b, tx('replaced by base') + ' ' + baseLabel(b)]);
    return o;
  }
  function availText(v) { return v === 0 ? tx('never sold') : v >= 0x80 ? tx('sold') + (v !== 255 ? ' ($' + hex(v) + ')' : '') : tx('replaced by base') + ' ' + baseLabel(v); }
  TABS.items = {
    render() { this.list(); this.detail(); },
    list() {
      const el = $('l-items');
      let inp = $('itFilter');
      if (!inp) {
        el.textContent = '';
        inp = h('input', { type: 'search', id: 'itFilter', placeholder: tx('Filter (name or id)'), style: 'width:100%;box-sizing:border-box;margin-bottom:4px' });
        inp.oninput = () => { st.itemQ = inp.value; this.list(); };
        el.append(inp, h('div', { id: 'itList' }));
      }
      inp.value = st.itemQ;
      const q = st.itemQ.trim().toLowerCase(), rows = [];
      for (let i = 1; i < 0x5C; i++) {
        const r = itemRec(i), nm = D.itemName(words(), r);
        if (q && !nm.toLowerCase().includes(q) && hex(i).toLowerCase() !== q && String(i) !== q) continue;
        rows.push({ key: i, cls: isEd('items', i) || isEd('stats', r[0]) ? 'ed' : '', cells: [hex(i), nm, String((r[6] << 8) | r[7])] });
      }
      const box = $('itList'); box.textContent = '';
      box.append(listTable([['id'], [tx('name')], [tx('price'), 'num']], rows, st.item, i => { st.item = i; this.render(); }));
      scrollSel(el);
    },
    detail() {
      const el = $('d-items'); el.textContent = '';
      const id = st.item, r = itemRec(id), P = st.P, base = r[0];
      const set = (fn, ck) => setRec('items', id, fn, ck);
      const wordOpts = words().map((w, i) => [i, i + ': ' + (w || '–')]);
      el.append(h('h3', null, tx('Item') + ' ' + hex(id) + ': ', h('span', { class: 'good' }, D.itemName(words(), r) || '(' + tx('no name') + ')'), isEd('items', id) ? h('span', { class: 'ed' }, ' • ' + tx('edited')) : null));
      const form = h('div', { class: 'form' });
      const baseOpts = []; for (let b = 1; b < 0x27; b++) baseOpts.push([b, baseLabel(b)]);
      form.append(h('label', null, F.ITEM_BYTES[0][0]), sel('it-base', baseOpts, base, v => set(x => { x[0] = v; })));
      for (const [b, lab] of [[3, F.ITEM_BYTES[3][0]], [2, F.ITEM_BYTES[2][0]], [1, F.ITEM_BYTES[1][0]]]) form.append(h('label', null, lab), sel('it-w' + b, wordOpts, r[b], v => set(x => { x[b] = v; })));
      form.append(h('label', null, F.ITEM_BYTES[4][0]), num('it-tier', r[4], 255, v => set(x => { x[4] = v; }, 'it:' + id + ':4')));
      form.append(h('label', null, tx('Price (credits)')), num('it-price', (r[6] << 8) | r[7], 65535, v => set(x => { x[6] = v >> 8; x[7] = v & 255; }, 'it:' + id + ':p')));
      for (const b of [5, 8, 9]) form.append(h('label', null, F.ITEM_BYTES[b][0], h('span', { class: 'st' }, '[' + F.ITEM_BYTES[b][1] + ']')), num('it-b' + b, r[b], 255, v => set(x => { x[b] = v; }, 'it:' + id + ':' + b)));
      form.append(h('label', null, tx('Record bytes')), h('span', { class: 'mono' }, hexBytes(r)));
      const left = h('div', null, h('h4', null, tx('Item record (10 bytes)')), form);
      // base item stats
      const sr = get('stats', base), sf = h('div', { class: 'form' });
      F.STATS.forEach(([k, lab], j) => sf.append(h('label', null, lab), h('span', null, num('st-' + k, sr[j], 255, v => setRec('stats', base, s => { s[j] = v; }, 'st:' + base + ':' + j)),
        k === 'type' && sr[0] === 0 && F.WEAPON_TYPES[sr[1]] ? h('span', { class: 'hint' }, ' ' + F.WEAPON_TYPES[sr[1]]) : null)));
      const sharing = []; for (let i = 1; i < 0x5C; i++) if (itemRec(i)[0] === base) sharing.push(i);
      const right = h('div', null, h('h4', null, tx('Stat record of base') + ' ' + baseLabel(base) + (isEd('stats', base) ? ' •' : '')), sf,
        h('div', { class: 'hint' }, tx('shared by all items with base') + ' ' + hex(base) + ': ', h('span', { class: 'chips' }, sharing.map(i => lnk(hex(i) + ' ' + itemName(i), () => { st.item = i; this.render(); })))));
      right.append(h('h4', null, tx('Availability of base') + ' ' + hex(base)), h('div', { class: 'form' }, h('label', null, tx('in shops')), sel('it-avail', availOptions(), get('avail', base), v => E_.set(st.E, 'avail', base, v))),
        h('div', { class: 'hint' }, tx('0 = never sold, $80 or more = sold, a small number n = the shop offers base item n instead (per base id, shared by all items with this base).')));
      const icn = D.itemIcon(P, r), ic = icn.index;
      if (ic !== null && P.gfx.icons[ic]) {
        const p = G.piece(st.rom, P.gfx.icons[ic].addr), lay = G.layout(P, 'icons', ic, p);
        const c = G.frameCanvas(p, lay, 0, G.palettes(P, p, 'sys', iconPal(ic))); c.style.cssText = 'width:' + lay.w * 16 + 'px;height:' + lay.h * 16 + 'px;background:#0c0d14;border:1px solid #333a58';
        right.append(h('h4', null, tx('Icon')), h('div', null, c, ' ', lnk(tx('icon') + ' ' + ic, () => openGfx('icons', ic)),
          h('span', { class: 'hint' }, ' (id $' + hex(icn.id) + (icn.tier ? ', ' + tx('colour variant') + ' ' + icn.tier : '') + '; ' + tx('system palette') + ')')));
      }
      el.append(h('div', { class: 'cols' }, left, right));
      // where used
      const shops = st.P.shops.map((_, k) => k).filter(k => get('shops', k).includes(id));
      const car = carriers(id), tre = st.X.items[id] || [];
      el.append(h('h4', null, tx('Where used')), h('div', { class: 'form' },
        h('label', null, tx('Shops selling it')), h('div', { class: 'chips' }, shops.length ? shops.map(k => lnk(k + ' ' + (F.SHOP_NAMES[k] || ''), () => { st.shop = k; showTab('shops'); })) : '–'),
        h('label', null, tx('Carried by (gear)')), h('div', { class: 'chips' }, car.length ? car.map(([kind, k]) => lnk(charName(kind, k), () => openChar(kind, k))) : '–'),
        h('label', null, 'TREASURE'), h('div', { class: 'chips' }, tre.length ? tre.map(r => lnk(hex(r.module) + ':' + hex(r.addr, 4), () => openScript(r.module, r.addr))) : '–')),
      h('div', { class: 'hint' }, tx('Gear slots of monsters and team members are copies of item records; they match this item when base id and name are the same. Changing the item table does not change those copies.')));
    },
  };

  // ============================================================================================ shops
  const SHOP_CAP = E_.SHOP_REGION[1] - E_.SHOP_REGION[0];
  function shopUsage() { let n = 0; const l1 = get('shops', 1).join(); for (let k = 0; k < 16; k++) { const l = get('shops', k); if (k === 0 && l.join() === l1) continue; n += 1 + l.length; } return n; }
  TABS.shops = {
    render() { this.list(); this.detail(); },
    list() {
      const el = $('l-shops'); el.textContent = '';
      const rows = st.P.shops.map((_, k) => ({ key: k, cls: isEd('shops', k) ? 'ed' : '', cells: [String(k), F.SHOP_NAMES[k] || '', String(get('shops', k).length), (st.X.stores[k] || []).length ? '✓' : ''] }));
      el.append(h('div', { class: 'hint' }, tx('16 shop lists; STORE n in a script opens list n.')), listTable([['#', 'num'], [tx('name')], [tx('items'), 'num'], ['STORE']], rows, st.shop, k => { st.shop = k; this.render(); }));
    },
    detail() {
      const el = $('d-shops'); el.textContent = '';
      const k = st.shop, l = get('shops', k), used = shopUsage();
      const save = nl => E_.set(st.E, 'shops', k, nl);
      el.append(h('h3', null, tx('Shop list') + ' ' + k + ': ' + (F.SHOP_NAMES[k] || '')));
      const meter = h('div', { class: 'meter' + (used > SHOP_CAP ? ' over' : '') }, h('div', { style: 'width:' + Math.min(100, used * 100 / SHOP_CAP) + '%' }));
      el.append(h('div', { class: 'box' },
        h('div', null, tx('Items in this list') + ': ', h('b', { class: l.length > E_.SHOP_MAX ? 'bad' : '' }, l.length + ' / ' + E_.SHOP_MAX)),
        h('div', null, tx('Shared storage of all lists') + ': ', meter, ' ', h('b', { id: 'shopUse', class: used > SHOP_CAP ? 'bad' : '' }, used + ' / ' + SHOP_CAP + ' ' + tx('bytes'))),
        h('div', { class: 'hint' }, tx('All 16 lists are packed into one 66-byte region (1 count byte + 1 byte per item each). Lists 0 and 1 share their storage while they are identical. Adding an item elsewhere may need a removal somewhere else.'))));
      const tb = h('tbody');
      l.forEach((id, j) => {
        const r = st.P.items[id] ? itemRec(id) : null;
        tb.append(h('tr', null, h('td', { class: 'num' }, String(j + 1)), h('td', { class: 'mono' }, hex(id)),
          h('td', null, r ? lnk(itemName(id), () => { st.item = id; showTab('items'); }) : h('span', { class: 'bad' }, tx('no such item'))),
          h('td', { class: 'num' }, r ? String((r[6] << 8) | r[7]) : ''),
          h('td', null, h('button', { class: 'small', title: tx('up'), disabled: j === 0, onclick: () => { const n = l.slice(); [n[j - 1], n[j]] = [n[j], n[j - 1]]; save(n); } }, '↑'),
            h('button', { class: 'small', title: tx('down'), disabled: j === l.length - 1, onclick: () => { const n = l.slice(); [n[j + 1], n[j]] = [n[j], n[j + 1]]; save(n); } }, '↓'),
            h('button', { class: 'small', title: tx('remove'), id: 'shopDel' + j, onclick: () => { const n = l.slice(); n.splice(j, 1); save(n); } }, '✕'))));
      });
      el.append(h('table', { class: 'list', style: 'max-width:640px' }, h('thead', null, h('tr', null, ['#', 'id', tx('name'), tx('price'), ''].map(x => h('th', null, x)))), tb));
      const io = []; for (let i = 1; i < 0x5C; i++) io.push([i, hex(i) + ' ' + itemName(i)]);
      const add = h('select', { id: 'shopAddSel' }, io.map(([v, t]) => opt(v, t)));
      el.append(h('div', { class: 'grp', style: 'margin-top:8px' }, add, h('button', { id: 'shopAdd', disabled: l.length >= E_.SHOP_MAX, onclick: () => save(l.concat([+add.value])) }, tx('Add item'))));
      const refs = st.X.stores[k] || [];
      el.append(h('h4', null, tx('Opened by')), h('div', { class: 'chips' }, refs.length ? refs.map(r => lnk(hex(r.module) + ':' + hex(r.addr, 4) + ' STORE ' + k, () => openScript(r.module, r.addr))) : h('span', { class: 'hint' }, tx('no STORE with this list number in the scripts'))));
      if (isEd('shops', k)) el.append(h('div', { class: 'grp', style: 'margin-top:8px' }, h('button', { onclick: () => save(st.P.shops[k].items.slice()) }, tx('Revert this list')), h('span', { class: 'hint mono' }, tx('original') + ': ' + st.P.shops[k].items.map(i => hex(i)).join(' '))));
    },
  };

  // ============================================================================================ monsters / team
  function figureOf(kind, k) {
    const r = get(kind, k), key = r[66];
    if (key & 0x80) { const n = key & 0x7F; return st.P.gfx.party[n] ? { cat: 'party', i: n, how: tx('party sheet') + ' ' + n + ' (' + tx('byte 66') + ' = $' + hex(key) + ')' } : null; }
    let ck = key, how = tx('creature key') + ' ' + key + ' (' + tx('byte 66') + ')';
    if (kind === 'monsters' && !key) { ck = st.P.monsters.ids[k]; how = tx('byte 66 is 0 in the monster file; token looked up by the monster id') + ' ' + ck + ' (' + tx('assumed') + ')'; }
    const i = st.P.gfx.creatures.findIndex(e => e.raw[4] === ck);
    return i >= 0 ? { cat: 'creatures', i, how } : { cat: null, how: how + ' – ' + tx('no creature sheet with this key') };
  }
  function figureBox(kind, k) {
    const f = figureOf(kind, k), box = h('div', { class: 'fig' }, h('h4', null, tx('Figure')));
    if (!f || !f.cat) { box.append(h('div', { class: 'hint' }, f ? f.how : tx('no figure'))); return box; }
    const P = st.P, p = G.piece(st.rom, P.gfx[f.cat][f.i].addr), lay = G.layout(P, f.cat, f.i, p), pals = G.palettes(P, p, 'sys');
    const big = G.frameCanvas(p, lay, 0, pals); big.style.cssText = 'width:' + lay.w * 32 + 'px;height:' + lay.h * 32 + 'px';
    const strip = h('div');
    for (let j = 0; j < lay.frames; j++) { const c = G.frameCanvas(p, lay, j, pals); c.style.cssText = 'width:' + lay.w * 16 + 'px;height:' + lay.h * 16 + 'px'; c.title = tx('frame') + ' ' + j; strip.append(c); }
    box.append(h('div', null, big), strip, h('div', { class: 'hint' }, f.how + ' · ', lnk(tx(f.cat === 'party' ? 'party sheet' : 'creature sheet') + ' ' + f.i, () => openGfx(f.cat, f.i))));
    return box;
  }
  function fieldInput(kind, k, f) {
    const [o, n, key, , ftype, , ev] = f, r = get(kind, k), v = F.getField(r, f), id = 'f-' + kind + '-' + key, ck = kind + ':' + k + ':' + key;
    const set = nv => setRec(kind, k, rr => F.setField(rr, f, nv), ck);
    if (ftype === 'str16') { const i = h('input', { type: 'text', id, value: v, maxLength: n - 1, style: 'width:12em;font-family:monospace' }); i.oninput = () => set(i.value.replace(/[^\x20-\xFF]/g, '')); return i; }
    if (ftype === 'enum') { const ops = Array.isArray(ev) ? ev.map((l, j) => [j, j + ' ' + l]) : Object.keys(ev).map(j => [+j, j + ' ' + ev[j]]); return sel(id, ops, v, set); }
    if (ftype === 'bytes') {
      const i = h('input', { type: 'text', id, value: hexBytes(v), style: 'width:' + (n * 2.4 + 1) + 'em;font-family:monospace', title: tx('hex bytes separated by spaces') });
      i.onchange = () => { const b = parseHexBytes(i.value, n); if (!b) { status(tx('expected') + ' ' + n + ' ' + tx('hex bytes'), 'bad'); i.value = hexBytes(v); return; } set(b); };
      return i;
    }
    return num(id, v, Math.pow(256, n) - 1, set);
  }
  function renderChar(kind, k, into) {
    const el = into || $(kind === 'monsters' ? 'd-monsters' : 'd-team'); el.textContent = '';
    const r = get(kind, k), empty = (kind === 'pregens' || kind === 'save') && r.every(b => !b), P = st.P;
    el.append(h('h3', null, (kind === 'monsters' ? tx('Monster') + ' ' + k + ' (id ' + P.monsters.ids[k] + ')' : tx('Team member') + ' ' + (k + 1)) + ': ', h('span', { class: 'good' }, charName(kind, k)), isEd(kind, k) ? h('span', { class: 'ed' }, ' • ' + tx('edited')) : null));
    if (empty) el.append(h('div', { class: 'hint' }, tx('Empty slot of the pregenerated team (all bytes 0). The game ignores it; fill in a name, career and stats to add a seventh/eighth character (untested).')));
    const form = h('div', { class: 'form' });
    for (const f of F.RECORD) form.append(h('label', { title: '+' + f[0] + ' (' + f[1] + ' ' + tx('bytes') + ')' }, f[3], h('span', { class: 'st' }, '[' + f[5] + ']')), fieldInput(kind, k, f));
    const left = h('div', null, h('h4', null, tx('Record (214 bytes)')), form, h('div', { class: 'hint' }, tx('Status: v = verified, p = from the code, c / s = checked, i = inferred.')));
    // gear
    const gt = h('tbody'), slots = gearSlots(r), io = [[0, '— ' + tx('none') + ' —']]; for (let i = 1; i < 0x5C; i++) io.push([i, hex(i) + ' ' + itemName(i)]);
    for (let s = 0; s < F.GEAR_SLOTS; s++) {
      const o = F.GEAR + s * F.GEAR_LEN, g = r.slice(o, o + F.GEAR_LEN), live = s < slots.length, next = s === slots.length;
      const cur = live ? slotItem(g) : 0;
      const sl = h('select', { id: 'gear-' + kind + '-' + s, disabled: !live && !next });
      for (const [v, t] of io) sl.append(opt(v, t, v === cur));
      if (live && !cur) sl.append(opt(-1, tx('own record') + ': ' + (D.itemName(words(), g) || '?'), true));
      sl.onchange = () => {
        const v = +sl.value; if (v < 0) return;
        setRec(kind, k, rr => {
          const n = gearSlots(rr).length;
          if (v === 0) {   // remove: shift the following slots up
            for (let j = s; j < F.GEAR_SLOTS; j++) for (let b = 0; b < F.GEAR_LEN; b++) rr[F.GEAR + j * F.GEAR_LEN + b] = j + 1 < Math.min(n, F.GEAR_SLOTS) ? rr[F.GEAR + (j + 1) * F.GEAR_LEN + b] : 0;
          } else {
            const ir = itemRec(v), old = rr.slice(o, o + F.GEAR_LEN);
            for (let b = 0; b < F.GEAR_LEN; b++) rr[o + b] = ir[b];
            if (s < n) { rr[o + 5] = old[5]; rr[o + 8] = old[8]; }
          }
        });
      };
      gt.append(h('tr', { class: live ? '' : 'hint' }, h('td', { class: 'num' }, String(s)), h('td', null, sl), h('td', { class: 'mono' }, live ? hexBytes(g) : '')));
    }
    const gear = h('div', null, h('h4', null, tx('Gear (13 slots, 10-byte item record copies)')), h('table', null, gt),
      h('div', { class: 'hint' }, tx('Choosing an item copies its current 10-byte record into the slot; bytes +5 and +8 of the old slot are kept (byte 5 bit 7 = readied, presumably). "none" removes the slot and moves the following ones up; the list ends at the first empty slot.')));
    const right = h('div', null, figureBox(kind, k), gear);
    if (kind === 'monsters') {
      const refs = st.X.monsters[P.monsters.ids[k]] || [];
      right.append(h('h4', null, tx('Where used (LOADMONSTER)')), h('div', { class: 'chips' }, refs.length ? refs.map(x => lnk(hex(x.module) + ':' + hex(x.addr, 4) + ' ×' + x.count, () => openScript(x.module, x.addr))) : h('span', { class: 'hint' }, tx('not loaded by any script'))));
    } else if (kind === 'pregens') right.append(h('div', { class: 'hint', style: 'margin-top:8px' }, tx('The pregenerated team is loaded in the game with "Restore game 1" on the title menu. Start a new game after editing.')));
    el.append(h('div', { class: 'cols' }, left, right));
  }
  function charList(kind) {
    const el = $(kind === 'monsters' ? 'l-monsters' : 'l-team'); el.textContent = '';
    const P = st.P, recs = kind === 'monsters' ? P.monsters.recs : P.pregens.recs, cur = kind === 'monsters' ? st.mon : st.team;
    const rows = recs.map((_, k) => { const r = get(kind, k); return { key: k, cls: isEd(kind, k) ? 'ed' : '', cells: kind === 'monsters' ? [String(k), String(P.monsters.ids[k]), charName(kind, k), String(r[46])] : [String(k + 1), charName(kind, k), r.every(b => !b) ? '' : F.CAREERS[r[24]] || r[24], r.every(b => !b) ? '' : String(r[25])] }; });
    const head = kind === 'monsters' ? [['#', 'num'], ['id', 'num'], [tx('name')], ['HP', 'num']] : [['#', 'num'], [tx('name')], [tx('career')], [tx('level'), 'num']];
    el.append(listTable(head, rows, cur, k => { if (kind === 'monsters') st.mon = k; else st.team = k; charList(kind); renderChar(kind, k); }));
    scrollSel(el);
  }
  TABS.monsters = { render() { charList('monsters'); renderChar('monsters', st.mon); } };
  TABS.team = { render() { charList('pregens'); renderChar('pregens', st.team); } };
  function openChar(kind, k) { if (kind === 'monsters') { st.mon = k; showTab('monsters'); } else { st.team = k; showTab('team'); } }

  // ============================================================================================ scripts
  const modIds = () => Object.keys(st.P.modules).map(Number).sort((a, b) => a - b);
  function strOf(m, off) { const k = hex(m) + ':' + hex(off, 4), mod = st.P.modules[m]; if (!mod.strings.some(s => s[0] === off)) return null; return get('text', k); }
  TABS.scripts = {
    render() { this.list(); this.detail(); },
    list() {
      const el = $('l-scripts'); el.textContent = '';
      const rows = modIds().map(m => { const mod = st.P.modules[m]; return { key: m, cells: [hex(m), F.MODULE_NAMES[m] || '', String(mod.ecl.length), String(mod.listing.filter(r => r.op !== undefined).length)] }; });
      el.append(h('div', { class: 'hint' }, tx('27 script (ECL) modules. Immediate values are editable (click a line).')), listTable([['id'], [tx('name')], [tx('bytes'), 'num'], [tx('lines'), 'num']], rows, st.scr.m, m => { st.scr.hist.push({ m: st.scr.m, hi: st.scr.hi }); st.scr.m = m; st.scr.hi = null; this.render(); }));
      scrollSel(el);
    },
    detail() {
      const el = $('d-scripts'); el.textContent = '';
      const m = st.scr.m, mod = st.P.modules[m], P = st.P;
      const go = h('input', { type: 'text', id: 'scGo', size: 6, placeholder: '6B0A', title: tx('address (hex)') });
      go.onkeydown = e => { if (e.key === 'Enter') { const a = parseInt(go.value, 16); if (a) jumpTo(a, true); } };
      el.append(h('div', { class: 'tools' }, h('button', { id: 'scBack', disabled: !st.scr.hist.length, onclick: () => { const b = st.scr.hist.pop(); if (b) { st.scr.m = b.m; st.scr.hi = b.hi; this.render(); scrollHi(); } } }, '◀ ' + tx('Back')),
        h('b', null, tx('Module') + ' ' + modName(m)), h('span', { class: 'hint' }, 'ECL $' + hex(mod.ecl_addr, 5) + ', ' + mod.ecl.length + ' ' + tx('bytes') + ' · ' + tx('text') + ' $' + hex(mod.text_addr, 5) + ', ' + mod.strings.length + ' ' + tx('strings')),
        h('label', null, tx('Go to'), ' ', go)));
      el.append(h('div', { class: 'hint' }, tx('Entry points: the first five GOTOs are run, search, precamp, campint, init. Click Lxxxx to follow a jump, a text operand to open the string, a picture number to open the Graphics tab.')));
      const out = [];
      for (const r of mod.listing) {
        const a = hex(r.addr, 4);
        if (r.data !== undefined) { out.push('<div class="r" id="sr-' + a + '"><span class="data">' + a + '        ; ' + r.data + ' ' + esc(tx('bytes not reached by the flow walk (data or dead code)')) + '</span></div>'); continue; }
        const args = r.args.map((s, j) => {
          let o = r.ops[j];
          if (/^L[0-9A-F]{4}$/.test(s)) return '<span class="jmp" data-j="' + s.slice(1) + '">' + s + '</span>';
          if (o && (o[0] === 0 || o[0] === 2) && st.E.edits.ecl[opKey(m, r.addr, j)] !== undefined) {
            const v = st.E.edits.ecl[opKey(m, r.addr, j)];
            s = (o[0] === 2 ? '#' : '') + v; o = [o[0], v];
            if (!(j === 0 && r.name === 'LOADMONSTER')) return '<span class="edop" title="' + esc(tx('original') + ': ' + r.args[j]) + '">' + s + '</span>';
          }
          if (o && o[0] === 0x80) {
            const t = strOf(m, o[1]);
            if (t === null) return esc(s);
            const short = t.length > 48 ? t.slice(0, 46) + '…' : t;
            return '<span class="str ref" data-t="' + hex(m) + ':' + hex(o[1], 4) + '" title="' + esc(t) + '">' + s + ' "' + esc(short) + '"</span>';
          }
          if (j === 0 && o && o[0] === 0) {
            if (r.name === 'LOADMONSTER') { const k = P.monsters.ids.indexOf(o[1]), ed = st.E.edits.ecl[opKey(m, r.addr, 0)] !== undefined; if (k >= 0) return (ed ? '<span class="edop">' + s + '</span>' : s) + ' <span class="mon ref" data-m="' + k + '">(' + esc(charName('monsters', k)) + ')</span>'; }
            if (r.name === 'PICTURE' && o[1] !== 255) return '<span class="ref" data-p="' + o[1] + '" title="' + esc(tx('opens picture table entry with this number (link between the operand and the table not verified)')) + '">' + s + '</span>';
            if (r.name === 'STORE') return '<span class="ref" data-s="' + o[1] + '">' + s + '</span>';
            if (r.name === 'SOUND' && o[1] < D.SND.n) return '<span class="ref" data-snd="' + o[1] + '" title="' + esc(tx('opens the Sound tab')) + '">' + s + ' (' + esc(soundLabel(o[1])) + ')</span>';
            if (r.name === 'LOADFILES' && P.maps.ids.indexOf(o[1]) >= 0) return '<span class="ref" data-map="' + P.maps.ids.indexOf(o[1]) + '">' + s + '</span>';
          }
          return esc(s);
        }).join(', ');
        const insCode = st.E.edits.insert[hex(m) + ':' + a];
        if (insCode) out.push('<div class="r ins">▶ ' + esc(tx('inserted before') + ' ' + a + ': ' + insCode.replace(/\s*[;\n]\s*/g, '; ')) + '</div>');
        out.push('<div class="r' + (st.scr.hi === r.addr ? ' hi' : '') + '" id="sr-' + a + '" data-a="' + a + '">' + a + (r.label ? ' <span class="lab">L</span>' : '  ') + '  <span class="opn" title="' + esc(OPD ? OPD.text(r.op, r.name) : r.name || '') + '">' + (r.name || '?').padEnd(13) + '</span>' + args + '</div>');
      }
      const v = h('div', { id: 'scView' }); v.innerHTML = out.join('');
      v.onclick = e => {
        const t = e.target.closest('[data-j],[data-t],[data-m],[data-p],[data-s],[data-map],[data-snd]');
        if (t && t.dataset.snd !== undefined) { openSound(+t.dataset.snd); return; }
        if (!t) { const row = e.target.closest('.r[data-a]'); if (row) { jumpTo(parseInt(row.dataset.a, 16), false); this.opEditor(); } return; }
        if (t.dataset.j) jumpTo(parseInt(t.dataset.j, 16), true);
        else if (t.dataset.t) openText(t.dataset.t);
        else if (t.dataset.m) openChar('monsters', +t.dataset.m);
        else if (t.dataset.p) { const pi = D.pictureById(st.P, +t.dataset.p); if (pi) openGfx(pi.cat, pi.index); else status(tx('no picture with this id') + ' ' + t.dataset.p, 'warn'); }
        else if (t.dataset.s) { st.shop = +t.dataset.s; showTab('shops'); }
        else if (t.dataset.map) { st.map.k = +t.dataset.map; showTab('maps'); }
      };
      el.append(h('div', { id: 'scOps' }), v);
      this.opEditor();
    },
    // editor of the selected line's operands (above the listing)
    opEditor() {
      const box = $('scOps'); if (!box) return;
      box.textContent = '';
      const m = st.scr.m, row = st.scr.hi === null ? null : st.P.modules[m].listing.find(r => r.addr === st.scr.hi && r.op !== undefined);
      if (!row) { box.append(h('div', { class: 'hint' }, tx('Click a line to edit its immediate values (monster ids, counts, treasure, shop numbers …).'))); return; }
      const f = h('div', { class: 'grp' }, h('b', { class: 'mono' }, hex(row.addr, 4) + ' ' + row.name));
      if (!row.ops.length) f.append(h('span', { class: 'hint' }, tx('no operands')));
      row.ops.forEach((o, k) => f.append(opControl(m, row, k, 'scOp' + k)));
      box.append(f);
      const doc = OPD && OPD.DOCS[row.op];
      if (doc) box.append(h('div', { id: 'scDoc', class: 'opdoc' }, h('b', { class: 'mono' }, row.name + (doc.args ? ' ' + doc.args : '')), ' – ', doc.effect,
        doc.notes ? h('div', { class: 'hint' }, doc.notes) : '', h('div', { class: 'hint' }, tx('status') + ': ' + doc.status + ' · ' + tx('handler') + ' ', ...doc.handler.split(' -> ').flatMap((x, i) => [i ? ' -> ' : '', lnk(x, () => openCode(parseInt(x.slice(1), 16)), tx('show in the Code tab'))]), ' · docs/formats/OPCODES.md')));
      // insert new code before this line
      const key = hex(m) + ':' + hex(row.addr, 4), cur = st.E.edits.insert[key] || '';
      const ta = h('textarea', { id: 'scIns', rows: cur ? 3 : 1, spellcheck: false, placeholder: tx('insert before this line, e.g. SAVE 1,[9DC1]  or  PRINTCLEAR T"TEXT"; CONTINUE  (; or new line between instructions)') });
      ta.value = cur;
      const info = h('div', { id: 'scInsInfo', class: 'hint' });
      const showInfo = () => {
        const L = E_.textLayout(st.E, m), errs = L.errors.filter(e => e.key === 'insert ' + key || e.key === 'insert ' + hex(m));
        const ins = (L.inserted || []).find(i => i.key === key);
        info.textContent = errs.length ? errs.map(e => e.msg).join(' · ') : ins ? tx('new code') + ': ' + ins.code + ' ' + tx('bytes at') + ' ' + hex(ins.at, 4) + ', ' + ins.displaced + ' ' + tx('bytes displaced (moved behind the new code)') : '';
        info.className = errs.length ? 'bad' : 'hint';
      };
      ta.oninput = () => { E_.set(st.E, 'insert', key, ta.value.trim() ? ta.value : '', 'ins:' + key); showInfo(); };
      box.append(h('div', { class: 'grp', style: 'margin-top:4px;align-items:flex-start' }, h('label', { for: 'scIns' }, tx('Insert')), ta), info);
      showInfo();
    },
    refresh() { keepState(() => this.detail()); },
  };
  function scrollHi() { const r = st.scr.hi !== null && $('sr-' + hex(st.scr.hi, 4)); if (r) r.scrollIntoView({ block: 'center' }); }
  function jumpTo(addr, push) {
    if (push) st.scr.hist.push({ m: st.scr.m, hi: st.scr.hi });
    st.scr.hi = addr;
    document.querySelectorAll('#scView .r.hi').forEach(r => r.classList.remove('hi'));
    const r = $('sr-' + hex(addr, 4));
    if (r) { r.classList.add('hi'); r.scrollIntoView({ block: 'center' }); } else status(tx('no line starts at') + ' ' + hex(addr, 4), 'warn');
    const b = $('scBack'); if (b) b.disabled = !st.scr.hist.length;
  }
  function openScript(m, addr) {
    if (st.scr.m !== m || st.scr.hi !== addr) st.scr.hist.push({ m: st.scr.m, hi: st.scr.hi });
    st.scr.m = m; st.scr.hi = addr === undefined ? null : addr;
    showTab('scripts'); scrollHi();
  }


  // ============================================================================================ script operands
  // Immediate operands (byte / word) of script lines can be edited in place (BRE kind 'ecl'); same length, no
  // address moves. BRE.operandInfo says which ones (not jumps, list counts, memory / text operands).
  const opKey = (m, addr, k) => E_.eclKey(m, addr, k);
  const opVal = (m, row, k) => { const key = opKey(m, row.addr, k), e = st.E.edits.ecl[key]; return e === undefined ? row.ops[k][1] : e; };
  function opControl(m, row, k, id) {
    const info = E_.operandInfo(st.E, m, row.addr, k), key = opKey(m, row.addr, k), v = opVal(m, row, k), P = st.P;
    if (!info.ok) return h('span', { class: 'mono hint', title: tx(info.why) }, row.args[k]);
    const set = nv => E_.set(st.E, 'ecl', key, nv, 'ecl:' + key);
    let c;
    if (info.role === 'monster') c = sel(id, P.monsters.ids.map((mid, i) => [mid, mid + ': ' + charName('monsters', i)]), v, set);
    else if (info.role === 'item') { const o = [], dr = new Set(st.P.treasureDrop); for (let i = 1; i < 0x5C; i++) o.push([i, hex(i) + ' ' + itemName(i) + (row.name === 'TREASURE' && dr.has(i) ? ' – ' + tx('dropped by the game') : '')]); c = sel(id, o, v, set); }
    else if (info.role === 'shop') c = sel(id, Array.from({ length: 16 }, (_, i) => [i, i + ' ' + tx(F.SHOP_NAMES[i] || '')]), v, set);
    else if (info.role === 'module') c = sel(id, modIds().map(x => [x, modName(x)]), v, set);
    else if (info.role === 'map') c = sel(id, [[127, '127 – ' + tx('none')]].concat(P.maps.ids.map(x => [x, hex(x) + ' ' + (F.MODULE_NAMES[x] || '')])), v, set);
    else c = num(id, v, info.max, set);
    if (st.E.edits.ecl[key] !== undefined) c.classList.add('edited');
    c.title = (info.role ? tx(info.role) + ' · ' : '') + tx('original') + ': ' + row.ops[k][1];
    return c;
  }
  // fights: CLEARMONSTERS ... LOADMONSTER* ... COMBAT, per reached line order of each module
  function fights() {
    if (st.fights) return st.fights;
    const out = [];
    for (const m of modIds()) {
      let cur = [], surprise = null;
      for (const r of st.P.modules[m].listing) {
        if (r.op === undefined) continue;
        if (r.name === 'CLEARMONSTERS') { cur = []; surprise = null; }
        else if (r.name === 'LOADMONSTER') cur.push(r);
        else if (r.name === 'SAVE' && r.ops[1][0] === 1 && r.ops[1][1] === 0x9DC1 && r.ops[0][0] === 0) surprise = r;
        else if (r.name === 'COMBAT' && cur.length) { out.push({ m, addr: r.addr, mons: cur, surpriseRow: surprise }); cur = []; surprise = null; }
      }
    }
    return (st.fights = out);
  }
  // surprise of a fight ([9DC1]: 1 party surprised, 2 enemies surprised): the fight's own SAVE n,[9DC1] is edited in
  // place; a fight without one gets "SAVE n,[9DC1]" inserted before its first LOADMONSTER
  function surpriseControl(f, i) {
    const opts = [[0, tx('none')], [1, tx('party surprised')], [2, tx('enemies surprised')]];
    if (f.surpriseRow) {
      const key = opKey(f.m, f.surpriseRow.addr, 0);
      return sel('enc-' + i + '-s', opts.slice(1), opVal(f.m, f.surpriseRow, 0), v => E_.set(st.E, 'ecl', key, v));
    }
    const key = hex(f.m) + ':' + hex(f.mons[0].addr, 4), cur = st.E.edits.insert[key], mm = /^SAVE ([12]),\[9DC1\]$/.exec(cur || '');
    if (cur && !mm) return h('span', { class: 'hint' }, tx('own insertion'));
    const s = sel('enc-' + i + '-s', opts, mm ? +mm[1] : 0, v => E_.set(st.E, 'insert', key, v ? 'SAVE ' + v + ',[9DC1]' : ''));
    if (mm) s.classList.add('edited');
    return s;
  }
  TABS.enc = {
    render() {
      const el = $('d-enc'); el.textContent = '';
      const P = st.P, F_ = fights();
      el.append(h('div', { class: 'hint' }, tx('Scripted fights (CLEARMONSTERS … LOADMONSTER … COMBAT) and treasure. Monster ids, fixed counts and treasure items/credits can be changed in place; counts read from memory ([9Exx], random or set earlier) are shown but not editable here. Edited values are highlighted.')));
      const flt = h('input', { type: 'text', id: 'encFilter', placeholder: tx('Filter (name or id)'), value: st.encFilter || '' });
      flt.oninput = () => { st.encFilter = flt.value; keepState(() => this.render()); };
      el.append(h('div', { class: 'tools' }, flt, h('span', { class: 'hint' }, F_.length + ' ' + tx('fights'))));
      const q = (st.encFilter || '').toLowerCase();
      const tb = h('tbody');
      F_.forEach((f, i) => {
        const names = f.mons.map(r => { const v = opVal(f.m, r, 0), k = P.monsters.ids.indexOf(v); return k >= 0 ? charName('monsters', k) : String(v); }).join(' ');
        if (q && !(modName(f.m) + ' ' + names + ' ' + hex(f.addr, 4)).toLowerCase().includes(q)) return;
        const mons = h('div', { class: 'encm' });
        f.mons.forEach((r, j) => mons.append(h('div', { class: 'grp' }, opControl(f.m, r, 0, 'enc-' + i + '-' + j + '-m'), ' ×', opControl(f.m, r, 1, 'enc-' + i + '-' + j + '-c'))));
        tb.append(h('tr', { class: f.mons.some(r => [0, 1, 2].some(k => st.E.edits.ecl[opKey(f.m, r.addr, k)] !== undefined)) ? 'ed' : '' },
          h('td', null, lnk(modName(f.m), () => openScript(f.m, f.addr))), h('td', { class: 'mono' }, lnk(hex(f.mons[0].addr, 4), () => openScript(f.m, f.mons[0].addr))),
          h('td', null, mons), h('td', null, surpriseControl(f, i))));
      });
      el.append(h('table', { class: 'list wide', id: 'encTable' }, h('thead', null, h('tr', null, [tx('module'), tx('address'), tx('monsters × count'), tx('surprise')].map(t => h('th', null, t)))), tb));
      // treasure
      el.append(h('h3', null, tx('Treasure (TREASURE credits, n, items)')));
      const tt = h('tbody');
      for (const m of modIds()) for (const r of st.P.modules[m].listing) {
        if (r.name !== 'TREASURE') continue;
        const items = h('div', { class: 'encm' });
        for (let k = 2; k < r.ops.length; k++) items.append(opControl(m, r, k, 'tr-' + hex(m) + hex(r.addr, 4) + '-' + k));
        tt.append(h('tr', null, h('td', null, lnk(modName(m), () => openScript(m, r.addr))), h('td', { class: 'mono' }, hex(r.addr, 4)),
          h('td', null, opControl(m, r, 0, 'tr-' + hex(m) + hex(r.addr, 4) + '-0')), h('td', null, items)));
      }
      el.append(h('table', { class: 'list wide', id: 'trTable' }, h('thead', null, h('tr', null, [tx('module'), tx('address'), tx('credits'), tx('items')].map(t => h('th', null, t)))), tt));
    },
  };


  // ============================================================================================ world
  // Module graph: NEWECL m (immediate) hands the game over to module m. Columns = high nibble (planet / area),
  // rows = order inside the column. Click = select, double-click = open the script.
  const WORLD_COLS = ['debug / intro', 'Earth', 'spy ship, ship hub', 'asteroids, space', 'Mars', 'Venus, Mercury approach', 'Mercury (Mariposa)'];
  function worldGraph() {
    if (st.world) return st.world;
    const nodes = {}, edges = [];
    const cols = {};
    for (const m of modIds()) {
      const c = m === 0x5E || m === 0x5F ? 5 : m >> 4;
      (cols[c] || (cols[c] = [])).push(m);
    }
    for (const c in cols) cols[c].forEach((m, i) => { nodes[m] = { m, x: 30 + c * 150, y: 60 + i * 74, w: 128, h: 46 }; });
    const seen = {};
    for (const t in st.X.newecl) for (const r of st.X.newecl[t]) {
      const k = r.module + '>' + t;
      if (!seen[k]) { seen[k] = { from: r.module, to: +t, at: [] }; edges.push(seen[k]); }
      seen[k].at.push(r.addr);
    }
    return (st.world = { nodes, edges, sel: null });
  }
  function drawWorld() {
    const cv = $('worldCv'); if (!cv) return;
    const W = worldGraph(), g = cv.getContext('2d');
    cv.width = 30 + 7 * 150; cv.height = 60 + 6 * 74 + 20;
    g.fillStyle = '#10111a'; g.fillRect(0, 0, cv.width, cv.height);
    g.font = '11px system-ui'; g.textAlign = 'center';
    WORLD_COLS.forEach((t, c) => { g.fillStyle = '#6f7aa8'; g.fillText(tx(t), 30 + c * 150 + 64, 34); });
    const ctr = n => [n.x + n.w / 2, n.y + n.h / 2];
    const sel = W.sel;
    for (const e of W.edges) {
      const a = W.nodes[e.from], b = W.nodes[e.to]; if (!a || !b) continue;
      const [x1, y1] = ctr(a), [x2, y2] = ctr(b), both = W.edges.some(f => f.from === e.to && f.to === e.from);
      const hl = sel !== null && (e.from === sel || e.to === sel);
      g.strokeStyle = hl ? (e.from === sel ? '#ffd84a' : '#7fd1ff') : 'rgba(140,150,200,.35)'; g.lineWidth = hl ? 2 : 1;
      // curve so that A->B and B->A do not overlap
      const mx = (x1 + x2) / 2 + (both ? (y2 - y1) * 0.12 : 0) + (x1 === x2 ? 40 : 0), my = (y1 + y2) / 2 - (both ? (x2 - x1) * 0.12 : 0);
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
      // arrow head at the border of b
      const t = 0.82, px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2, py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
      const ang = Math.atan2(y2 - py, x2 - px), hx = x2 - Math.cos(ang) * 30, hy = y2 - Math.sin(ang) * 26;
      g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - 8 * Math.cos(ang - 0.4), hy - 8 * Math.sin(ang - 0.4)); g.lineTo(hx - 8 * Math.cos(ang + 0.4), hy - 8 * Math.sin(ang + 0.4)); g.fill();
    }
    for (const k in W.nodes) {
      const n = W.nodes[k], m = n.m, maps = Object.keys(st.X.mapModules).filter(id => st.X.mapModules[id].some(r => r.module === m));
      g.fillStyle = m === sel ? '#3f4a8a' : '#272a3d'; g.strokeStyle = m === sel ? '#fff' : '#555a7a'; g.lineWidth = 1;
      g.fillRect(n.x, n.y, n.w, n.h); g.strokeRect(n.x + .5, n.y + .5, n.w, n.h);
      g.fillStyle = '#eef'; g.font = 'bold 12px system-ui'; g.fillText(hex(m), n.x + n.w / 2, n.y + 15);
      g.font = '10px system-ui'; g.fillStyle = '#aab';
      const name = (F.MODULE_NAMES[m] || '').slice(0, 24); g.fillText(name, n.x + n.w / 2, n.y + 28);
      if (maps.length) { g.fillStyle = '#8fd08f'; g.fillText(tx('map') + ' ' + maps.map(id => hex(+id)).join(', '), n.x + n.w / 2, n.y + 40); }
    }
  }
  function worldAt(ev) {
    const cv = $('worldCv'), r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) * cv.width / r.width, y = (ev.clientY - r.top) * cv.height / r.height;
    const W = worldGraph();
    for (const k in W.nodes) { const n = W.nodes[k]; if (x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h) return n.m; }
    return null;
  }
  TABS.world = {
    render() {
      const el = $('d-world'); el.textContent = '';
      el.append(h('div', { class: 'hint' }, tx('How the 27 script modules hand over to each other (NEWECL n). Yellow = leads to, blue = reached from the selected module; green = map it loads (LOADFILES). Click a module for its links, double-click to open its script.')));
      const cv = h('canvas', { id: 'worldCv' });
      cv.onclick = ev => { const m = worldAt(ev); worldGraph().sel = m; drawWorld(); this.info(); };
      cv.ondblclick = ev => { const m = worldAt(ev); if (m !== null) openScript(m); };
      el.append(h('div', { id: 'worldRow' }, cv, h('div', { id: 'worldInfo' })));
      drawWorld(); this.info();
    },
    info() {
      const box = $('worldInfo'); if (!box) return;
      box.textContent = '';
      const W = worldGraph(), m = W.sel;
      if (m === null) { box.append(h('div', { class: 'hint' }, tx('Click a module.'))); return; }
      box.append(h('h3', null, modName(m)));
      const out = W.edges.filter(e => e.from === m), inc = W.edges.filter(e => e.to === m);
      const line = (mod, a, label) => lnk(label + ' (' + hex(mod) + ':' + hex(a, 4) + ')', () => openScript(mod, a));
      box.append(h('h4', null, tx('Leads to')), h('div', { class: 'chips' }, out.length ? out.flatMap(e => e.at.map(a => line(m, a, modName(e.to)))) : tx('none')));
      box.append(h('h4', null, tx('Reached from')), h('div', { class: 'chips' }, inc.length ? inc.flatMap(e => e.at.map(a => line(e.from, a, modName(e.from)))) : tx('none')));
      const maps = Object.keys(st.X.mapModules).filter(id => st.X.mapModules[id].some(r => r.module === m));
      if (maps.length) box.append(h('h4', null, tx('Loads map')), h('div', { class: 'chips' }, maps.map(id => lnk(tx('map') + ' ' + hex(+id) + (st.X.wallsetOf[id] ? ' · ' + tx('wall sets') + ' ' + st.X.wallsetOf[id].map(v => Math.floor(v / 3)).join(', ') : ''), () => { st.map.k = st.P.maps.ids.indexOf(+id); showTab('maps'); }))));
    },
  };


  // ============================================================================================ overland
  // Screen mode 1 (modules 40 Mars / 50 Venus): the 64 x 64-tile picture, the terrain class [97AD] the game computes
  // at every party position ($CCB6, verified in the game), which script lines run for a class (BRX terrainJumps) and
  // the start positions (SAVE x,[97B9] / SAVE y,[97BA]).
  const OV_EDIT_HINT = 'Editable in place: the last tile of each range and its priority (the table keeps its 11 / 12 ranges). A tile belongs to the first range whose last tile is not below it; of the 2 × 2 tiles under the party the highest priority wins (signed; ties: the later tile). The ranges must reach the highest tile of the picture – the game has no end check (refused otherwise). The map and the counts follow at once; the scripts test class numbers, so moving tiles to another class moves the hotspots.';
  const OV_COLS = ['#ff3b3b', '#2ee6e6', '#ff3bff', '#ffe23b', '#3bdc3b', '#3b8cff', '#ff9a2e', '#9a5bff', '#e8e8e8', '#202020', '#9aff9a', '#ff8cc6'];
  // the planet with its terrain table as edited (classes recomputed like $CCB6)
  function ovMap() {
    const o = st.P.overland[st.ov.i];
    if (!isEd('overland', o.name)) return o;
    const v = get('overland', o.name), key = o.name + ':' + v.join(',');
    if (st.ovEd && st.ovEd.key === key) return st.ovEd.o;
    const ranges = []; for (let i = 0; i < v.length; i += 2) ranges.push([v[i], v[i + 1]]);
    const c = D.overlandClasses(ranges, G.piece(st.rom, o.addr).map);
    st.ovEd = { key, o: Object.assign({}, o, { ranges, tileClass: c.tileClass, posClass: c.posClass }) };
    return st.ovEd.o;
  }
  const setOv = (o, i, v) => setRec('overland', o.name, x => { x[i] = v; }, 'ov:' + o.name + ':' + i);
  function ovClassName(o, c) { const l = (F.OVERLAND_CLASSES[o.view] || [])[c]; return l ? tx(l[0]) + (l[1] === 'p' ? ' (' + tx('by look') + ')' : '') : tx('class') + ' ' + c; }
  function ovBase() {
    const o = ovMap(), key = o.addr;
    st.ovImg = st.ovImg || {};
    if (!st.ovImg[key]) { const p = G.piece(st.rom, o.addr); st.ovImg[key] = G.frameCanvas(p, { w: 64, h: 64, frames: 1 }, 0, G.palettes(st.P, p, 'sys', null)); }
    return st.ovImg[key];
  }
  // battlefield type for a fight started here ($150C6 / $150E8): Venus (combat screen mode 4) = class, Mars (5) = class + 11
  const ovField = (o, c) => o.view === 0x71 ? c + 11 : c;
  function drawOverland() {
    const cv = $('ovCv'); if (!cv) return;
    const o = ovMap(), z = st.ov.zoom, g = cv.getContext('2d');
    cv.width = 512 * z; cv.height = 512 * z;
    g.imageSmoothingEnabled = false;
    g.drawImage(ovBase(), 0, 0, 512 * z, 512 * z);
    const hi = st.ov.hiClass;
    if (st.ov.layer !== 'none') {
      g.globalAlpha = 0.45;
      if (st.ov.layer === 'pos') o.posClass.forEach((c, i) => { if (hi !== null && c !== hi) return; g.fillStyle = OV_COLS[c % OV_COLS.length]; g.fillRect(((i % 62) * 8 + 4) * z, (Math.floor(i / 62) * 8 + 4) * z, 8 * z, 8 * z); });
      else o.tileClass.forEach((c, i) => { if (hi !== null && c !== hi) return; g.fillStyle = OV_COLS[c % OV_COLS.length]; g.fillRect((i % 64) * 8 * z, Math.floor(i / 64) * 8 * z, 8 * z, 8 * z); });
      g.globalAlpha = 1;
    }
    if (st.ov.starts) for (const s of st.X.overlandStarts[o.view] || []) {
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(s.x * 8 * z + 1, s.y * 8 * z + 1, 16 * z - 2, 16 * z - 2);
      g.fillStyle = '#fff'; g.font = 'bold ' + (10 * z) + 'px system-ui'; g.fillText('S', s.x * 8 * z + 4 * z, s.y * 8 * z + 12 * z);
    }
    const s = st.ov.sel;
    if (s) { g.strokeStyle = '#ffd84a'; g.lineWidth = 2; g.strokeRect(s.x * 8 * z, s.y * 8 * z, 16 * z, 16 * z); }
  }
  // party position under the mouse: the party covers tiles x..x+1, y..y+1, so the position square is offset by 4 px
  function ovAt(ev) {
    const cv = $('ovCv'), r = cv.getBoundingClientRect(), z = st.ov.zoom;
    const px = (ev.clientX - r.left) * cv.width / r.width / z, py = (ev.clientY - r.top) * cv.height / r.height / z;
    const c = v => Math.max(0, Math.min(D.OV_MAXPOS - 1, Math.floor((v - 4) / 8)));
    return { x: c(px), y: c(py) };
  }
  function ovPosText(o, p) { const c = o.posClass[p.y * D.OV_MAXPOS + p.x]; return '(' + p.x + ', ' + p.y + ') · ' + tx('class') + ' ' + c + ' ' + ovClassName(o, c); }
  function ovJumpLinks(o, c) {
    const l = st.X.terrainJumps[o.view + ':' + c] || [];
    return l.map(r => lnk(hex(r.module) + ':' + hex(r.addr, 4) + ' ' + (r.fall ? tx('after') + ' ONGOTO' : r.how), () => openScript(r.module, r.addr),
      (r.fall ? tx('ONGOTO out of range: falls through to the next line') : r.how) + ' @ ' + hex(r.module) + ':' + hex(r.via, 4)));
  }
  TABS.overland = {
    render() {
      const el = $('d-overland'); el.textContent = '';
      const o = ovMap();
      el.append(h('div', { class: 'hint' }, tx('Overland screens (modules 40 Mars / 50 Venus, VIEW 4,$71 / $72). After every step the game takes the 2 × 2 tiles under the party, looks each tile up in the terrain table (tile ranges; class = range number) and keeps the class with the highest priority in [97AD] ($CCB6). The scripts branch on that class: villages, bases and the ship are classes, not positions. Coloured squares = class at each party position (verified in the game). Terrain does not block movement.')));
      const ps = h('select', { id: 'ovPlanet' }, st.P.overland.map((m, i) => opt(i, tx(m.name) + ' (' + tx('module') + ' ' + (st.X.overlandModules[m.view] || []).map(v => hex(v)).join(', ') + ')', i === st.ov.i)));
      ps.onchange = () => { st.ov.i = +ps.value; st.ov.sel = null; st.ov.hiClass = null; this.render(); };
      const ls = h('select', { id: 'ovLayer' }, opt('pos', tx('class at party position'), st.ov.layer === 'pos'), opt('tile', tx('class of each tile'), st.ov.layer === 'tile'), opt('none', tx('no overlay'), st.ov.layer === 'none'));
      ls.onchange = () => { st.ov.layer = ls.value; drawOverland(); };
      const zs = h('select', { id: 'ovZoom' }, [1, 2].map(v => opt(v, v + '×', v === st.ov.zoom)));
      zs.onchange = () => { st.ov.zoom = +zs.value; drawOverland(); };
      const sc = h('input', { type: 'checkbox', id: 'ovStarts', checked: st.ov.starts });
      sc.onchange = () => { st.ov.starts = sc.checked; drawOverland(); };
      el.append(h('div', { class: 'tools' }, ps, h('label', null, tx('overlay'), ' ', ls), h('label', null, tx('Zoom'), ' ', zs), h('label', null, sc, tx('start positions'))));
      const cv = h('canvas', { id: 'ovCv' });
      cv.onclick = ev => { st.ov.sel = ovAt(ev); drawOverland(); this.info(); };
      cv.onmousemove = ev => status(ovPosText(o, ovAt(ev)));
      el.append(h('div', { id: 'ovRow' }, cv, h('div', { id: 'ovInfo' })));
      // legend: one row per class
      const cnt = c => o.posClass.filter(v => v === c).length;
      const tb = h('tbody');
      const orig = st.P.overland[st.ov.i].ranges;
      o.ranges.forEach(([last, pri], c) => {
        const first = c ? Math.max(...o.ranges.slice(0, c).map(r => r[0])) + 1 : 0, ed = last !== orig[c][0] || pri !== orig[c][1];
        const tr = h('tr', { class: (st.ov.hiClass === c ? 'sel ' : '') + (ed ? 'ed' : ''), title: tx('click: show only this class') },
          h('td', null, h('span', { class: 'sw', style: 'background:' + OV_COLS[c % OV_COLS.length] })), h('td', { class: 'mono' }, String(c)), h('td', null, ovClassName(o, c)),
          h('td', { class: 'mono' }, (first <= last ? first + '–' : tx('none') + ' ≤ '), num('ov-l-' + c, last, 65535, v => setOv(o, 2 * c, v), 'n5')),
          h('td', null, num('ov-p-' + c, pri, 32767, v => setOv(o, 2 * c + 1, v), 'n5', -32768)), h('td', { class: 'mono' }, String(cnt(c))), h('td', { class: 'mono' }, lnk(String(ovField(o, c)), () => openBattle(o.view === 0x71 ? 'mars' : 'venus', ovField(o, c)))),
          h('td', { class: 'chips' }, ovJumpLinks(o, c)));
        tr.onclick = ev => { if (ev.target.tagName === 'A' || ev.target.tagName === 'INPUT') return; st.ov.hiClass = st.ov.hiClass === c ? null : c; this.render(); };
        tb.append(tr);
      });
      el.append(h('h4', null, tx('Terrain classes') + ' – ' + tx('table') + ' $' + hex(o.table, 4) + ' (lea @ $' + hex(o.tablePtr - 2, 4) + ')',
          isEd('overland', o.name) ? h('button', { class: 'small', id: 'ovRevert', style: 'margin-left:8px', onclick: () => E_.set(st.E, 'overland', o.name, st.P.overland[st.ov.i].ranges.flat()) }, tx('Revert')) : null),
        h('table', { class: 'list', id: 'ovLegend' }, h('thead', null, h('tr', null, ['', tx('class'), tx('name'), tx('tiles') + ' (' + tx('last tile') + ')', tx('priority'), tx('positions'), tx('battlefield'), tx('script lines')].map(t => h('th', null, t)))), tb),
        h('div', { class: 'hint' }, tx('tiles = range of tile numbers of the picture; priority decides which of the 2 × 2 tiles counts; positions = party positions with this class; battlefield = type for $149BA when a fight starts here (Venus: class, Mars: class + 11; from the code). Names marked "by look" come from the picture only.')),
        h('div', { class: 'hint' }, tx(OV_EDIT_HINT)));
      drawOverland(); this.info();
    },
    info() {
      const box = $('ovInfo'); if (!box) return;
      box.textContent = '';
      const o = ovMap(), s = st.ov.sel;
      box.append(h('h3', null, tx(o.name)));
      const starts = st.X.overlandStarts[o.view] || [];
      box.append(h('h4', null, tx('Start positions')), h('div', { class: 'chips' }, starts.length ? starts.map(p => lnk('(' + p.x + ', ' + p.y + ') @ ' + hex(p.module) + ':' + hex(p.addr, 4), () => openScript(p.module, p.addr))) : tx('none')));
      if (!s) { box.append(h('div', { class: 'hint' }, tx('Click the map: the class at that party position, its four tiles and the script lines.'))); return; }
      const c = o.posClass[s.y * D.OV_MAXPOS + s.x], p = G.piece(st.rom, o.addr);
      box.append(h('h4', null, tx('Party position') + ' (' + s.x + ', ' + s.y + ')'),
        h('div', { id: 'ovSelClass' }, tx('class') + ' ' + c + ': ', h('b', null, ovClassName(o, c))),
        h('div', { class: 'hint' }, tx('battlefield type') + ' ', lnk(String(ovField(o, c)), () => openBattle(o.view === 0x71 ? 'mars' : 'venus', ovField(o, c)))));
      const tb = h('tbody');
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([dx, dy]) => {
        const k = (s.y + dy) * D.OV_SIZE + s.x + dx, t = D.overlandTile(p.map[k]), tc = o.tileClass[k];
        tb.append(h('tr', { class: tc === c ? 'sel' : '' }, h('td', { class: 'mono' }, (s.x + dx) + ',' + (s.y + dy)), h('td', { class: 'mono' }, String(t)), h('td', null, tc + ' ' + ovClassName(o, tc)), h('td', { class: 'mono' }, String(o.ranges[tc][1]))));
      });
      box.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, [tx('tile x,y'), tx('tile'), tx('class'), tx('priority')].map(t => h('th', null, t)))), tb));
      const j = ovJumpLinks(o, c);
      box.append(h('h4', null, tx('Script lines for this class')), h('div', { class: 'chips', id: 'ovSelLinks' }, j.length ? j : h('span', { class: 'hint' }, tx('none (the default path of the script runs)'))));
    },
  };


  // ============================================================================================ space (solar system map)
  // Module 22, screen mode 6: 13 bodies on 6 rings around the sun at ($F8, $F8), positions from time [9BBA] (+1 per
  // flight frame, verified in the game), D.spacePositions. Arriving at body k sets [979B] = k + 1 (BRX arrivals).
  const SP_COLS = ['#d9a066', '#f3e07a', '#5aa6ff', '#ff6a4a', '#b0b0b0', '#c9c9ff'];
  const spT = () => { const t = {}; for (const k in D.SPACE_TABLES) t[k] = get('space', k); t.count = st.P.space.count; t.sine = st.P.space.sine; return t; };
  const spWord = i => { const w = words()[i]; return w === undefined ? '?' + i : w; };
  const spName = (t, k) => spWord(t.scan[6 * k]);
  function spBg() {
    if (!st.spImg) { const p = G.piece(st.rom, 0xEA350); st.spImg = G.frameCanvas(p, { w: 64, h: 64, frames: 1 }, 0, G.palettes(st.P, p, 'sys', null)); }
    return st.spImg;
  }
  function drawSpace() {
    const cv = $('spCv'); if (!cv) return;
    const t = spT(), z = st.sp.zoom, g = cv.getContext('2d'), pos = D.spacePositions(t, st.sp.time), rings = D.spaceRings(t), C = 0xF8;
    cv.width = 512 * z; cv.height = 512 * z;
    g.imageSmoothingEnabled = false;
    g.drawImage(spBg(), 0, 0, 512 * z, 512 * z);
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; g.setLineDash([4 * z, 3 * z]);
    g.strokeRect(0.5, 0.5, 492 * z, 492 * z);                 // the ship stays inside x, y <= $1EC
    g.setLineDash([]);
    t.radius.forEach((r, i) => { g.strokeStyle = SP_COLS[i] + '88'; g.beginPath(); g.arc(C * z, C * z, Math.abs(r) * z, 0, 2 * Math.PI); g.stroke(); });
    g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(C * z, C * z, 7 * z, 0, 2 * Math.PI); g.fill();
    g.font = (10 * z) + 'px system-ui'; g.textAlign = 'center';
    pos.forEach(([x, y], k) => {
      const sel = st.sp.sel === k;
      if (st.sp.boxes) { g.strokeStyle = sel ? '#ffd84a' : 'rgba(255,255,255,.35)'; g.strokeRect((x - 28) * z, (y - 28) * z, 56 * z, 56 * z); g.strokeStyle = sel ? '#ffd84a' : 'rgba(120,255,120,.7)'; g.strokeRect((x - 12) * z, (y - 12) * z, 24 * z, 24 * z); }
      g.fillStyle = SP_COLS[rings[k]]; g.beginPath(); g.arc(x * z, y * z, (sel ? 6 : 4.5) * z, 0, 2 * Math.PI); g.fill();
      if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; }
      g.fillStyle = '#fff'; g.fillText((k + 1) + ' ' + spName(t, k), x * z, (y - 9) * z);
    });
    $('spTime').textContent = st.sp.time + ' (' + (st.sp.time / 60).toFixed(1) + ' s)';
  }
  function spAt(ev) {
    const cv = $('spCv'), r = cv.getBoundingClientRect(), z = st.sp.zoom;
    const x = (ev.clientX - r.left) * cv.width / r.width / z, y = (ev.clientY - r.top) * cv.height / r.height / z;
    let best = null, bd = 30 * 30;
    D.spacePositions(spT(), st.sp.time).forEach(([bx, by], k) => { const d = (bx - x) ** 2 + (by - y) ** 2; if (d < bd) { bd = d; best = k; } });
    return { best, x: Math.round(x), y: Math.round(y) };
  }
  let spTimer = 0;
  function spStop() { if (spTimer) { clearInterval(spTimer); spTimer = 0; } }
  // landing menu options of an arrival branch: HMENU strings until the end of the branch
  function spMenu(at) {
    const mod = st.P.modules[at.module], rows = mod.listing.filter(r => r.op !== undefined), i0 = rows.findIndex(r => r.addr === at.addr), out = [];
    for (let i = i0; i >= 0 && i < Math.min(rows.length, i0 + 40); i++) {
      const r = rows[i];
      if (r.name === 'HMENU') for (const o of r.ops.slice(2)) if (o[0] === 0x80) { const s = mod.strings.find(x => x[0] === o[1]); if (s && !out.includes(s[1])) out.push(s[1]); }
      if (i > i0 && (r.name === 'EXIT' || r.name === 'GOTO' || r.name === 'NEWECL') && !/^IF/.test(rows[i - 1].name) && out.length) break;
    }
    return out;
  }
  TABS.space = {
    render() {
      spStop();
      const el = $('d-space'); el.textContent = '';
      const t = spT(), rings = D.spaceRings(t);
      el.append(h('div', { class: 'hint' }, tx('Solar system map (module 22, VIEW 2,92 = screen mode 6). 13 bodies move on circles around the sun; their angle is the time [9BBA] (+1 per frame while flying) × the ring speed + the body\'s start phase (256 = a full turn per $10000). Inner box (±12 px): C lands, [979B] = body number and module 22 runs its landing menu; outer box (±28 px): the scan panel. Bodies and gravity pull the ship. Positions verified in the game.')));
      const tr = h('input', { type: 'range', id: 'spT', min: 0, max: 65535, value: st.sp.time, style: 'width:260px' });
      tr.oninput = () => { st.sp.time = +tr.value; drawSpace(); };
      const play = h('input', { type: 'checkbox', id: 'spPlay' });
      play.onchange = () => { spStop(); if (play.checked) spTimer = setInterval(() => { if (!$('spCv')) return spStop(); st.sp.time = (st.sp.time + 8) & 0xFFFF; tr.value = st.sp.time; drawSpace(); }, 33); };
      const zs = h('select', { id: 'spZoom' }, [1, 2].map(v => opt(v, v + '×', v === st.sp.zoom)));
      zs.onchange = () => { st.sp.zoom = +zs.value; drawSpace(); };
      const bx = h('input', { type: 'checkbox', id: 'spBoxes', checked: st.sp.boxes });
      bx.onchange = () => { st.sp.boxes = bx.checked; drawSpace(); };
      el.append(h('div', { class: 'tools' }, h('label', null, tx('time'), ' ', tr, ' ', h('span', { id: 'spTime', class: 'mono' })), h('label', null, play, tx('play (8× speed)')),
        h('label', null, tx('Zoom'), ' ', zs), h('label', null, bx, tx('landing / scan boxes'))));
      const cv = h('canvas', { id: 'spCv' });
      cv.onclick = ev => { const a = spAt(ev); if (a.best !== null) { st.sp.sel = a.best; drawSpace(); this.info(); } };
      cv.onmousemove = ev => { const a = spAt(ev); status('x ' + a.x + ', y ' + a.y + (a.best !== null ? ' · ' + (a.best + 1) + ' ' + spName(t, a.best) : '')); };
      el.append(h('div', { id: 'spRow' }, cv, h('div', { id: 'spInfo' })));
      // rings
      const rb = h('tbody');
      t.radius.forEach((r, i) => {
        const names = rings.map((x, k) => x === i ? spName(t, k) : null).filter(x => x !== null).join(', '), sp = t.speed[i];
        rb.append(h('tr', { class: isEd('space', 'radius') || isEd('space', 'speed') || isEd('space', 'gravity') ? 'ed' : '' },
          h('td', null, h('span', { class: 'sw', style: 'background:' + SP_COLS[i] }), ' ', String(i)), h('td', null, names),
          h('td', null, num('sp-r-' + i, r, 244, v => setRec('space', 'radius', x => { x[i] = v; }, 'sp:r:' + i))),
          h('td', null, num('sp-s-' + i, sp, 65535, v => setRec('space', 'speed', x => { x[i] = v; }, 'sp:s:' + i), 'n5')),
          h('td', { class: 'mono' }, sp ? Math.round(65536 / sp) + ' (' + (65536 / sp / 60).toFixed(0) + ' s)' : '–'),
          h('td', null, num('sp-g-' + i, t.gravity[i], 32767, v => setRec('space', 'gravity', x => { x[i] = v; }, 'sp:g:' + i), 'n5', -32768))));
      });
      el.append(h('h4', null, tx('Rings') + ' ($BE5E radius, $BE6A speed, $BE82 gravity)'),
        h('table', { class: 'list', id: 'spRings' }, h('thead', null, h('tr', null, ['', tx('bodies'), tx('radius'), tx('speed'), tx('one turn (frames)'), tx('gravity')].map(x => h('th', null, x)))), rb),
        h('div', { class: 'grp' }, tx('gravity of the sun') + ' ($BC1C) ', num('sp-sun', t.sun[0], 32767, v => setRec('space', 'sun', x => { x[0] = v; }), 'n5', -32768)),
        h('div', { class: 'hint' }, tx('Radius 0..244 (further out the ship, kept inside 0..492, cannot reach the body). Gravity pulls the ship towards a body in reach (distance² / 8 ≤ $6400); 0 = none, negative pushes away; the ship\'s speed is capped. One turn = 65536 / speed frames.')));
      // bodies
      const bb = h('tbody');
      for (let k = 0; k < 13; k++) {
        const arr = (st.X.arrivals[k + 1] || [])[0];
        const tr2 = h('tr', { class: (st.sp.sel === k ? 'sel ' : '') + (isEd('space', 'phase') ? 'ed' : '') },
          h('td', { class: 'mono' }, String(k + 1)), h('td', null, spName(t, k)), h('td', { class: 'mono' }, String(rings[k])),
          h('td', null, num('sp-p-' + k, t.phase[k], 65535, v => setRec('space', 'phase', x => { x[k] = v; }, 'sp:p:' + k), 'n5'), ' ', h('span', { class: 'hint' }, (t.phase[k] * 360 / 65536).toFixed(0) + '°')),
          h('td', { class: 'chips' }, arr ? lnk(hex(arr.module) + ':' + hex(arr.addr, 4), () => openScript(arr.module, arr.addr), 'ONGOTO [979B] @ ' + hex(arr.module) + ':' + hex(arr.via, 4)) : '–'),
          h('td', null, arr ? spMenu(arr).join(' · ') : ''));
        tr2.onclick = ev => { if (ev.target.tagName === 'A' || ev.target.tagName === 'INPUT') return; st.sp.sel = k; this.render(); };
        bb.append(tr2);
      }
      el.append(h('h4', null, tx('Bodies') + ' ($BE9A start phase)'),
        h('table', { class: 'list', id: 'spBodies' }, h('thead', null, h('tr', null, ['[979B]', tx('name'), tx('ring'), tx('start phase'), tx('arrival script'), tx('landing menu')].map(x => h('th', null, x)))), bb));
      // random encounters
      const r1 = t.encRoll[0], r2 = t.encChance[0], cd = t.encCooldown[0];
      const p = (r1 >= 1 && r1 <= 100 ? 0.01 : 0) * Math.min(r2, 100) / 100;
      const enc = (st.X.arrivals[0] || [])[0];
      el.append(h('h4', null, tx('Random encounters') + ' ($BBA4)'),
        h('div', { class: 'grp', id: 'spEnc' }, tx('first d100 must equal'), ' ', num('sp-e1', r1, 255, v => setRec('space', 'encRoll', x => { x[0] = v; })),
          ' ', tx('then d100 ≤'), ' ', num('sp-e2', r2, 255, v => setRec('space', 'encChance', x => { x[0] = v; })),
          ' ', tx('cooldown (frames)'), ' ', num('sp-e3', cd, 65535, v => setRec('space', 'encCooldown', x => { x[0] = v; }), 'n5'),
          ' ', enc ? lnk(tx('encounter script') + ' ' + hex(enc.module) + ':' + hex(enc.addr, 4), () => openScript(enc.module, enc.addr)) : ''),
        h('div', { class: 'hint', id: 'spEncP' }, p ? tx('chance per flight frame') + ' ' + (p * 100).toFixed(2) + ' % ≈ ' + tx('one encounter every') + ' ' + Math.round(1 / p + cd) + ' ' + tx('frames') + ' (' + ((1 / p + cd) / 60).toFixed(0) + ' s)' : tx('random encounters are off')),
        h('div', { class: 'hint' }, tx('The d100 is 1..100 ($6D06). Original: 1 and 10 = 0.1 % per frame, then 300 frames without encounters. No roll while the ship is over a body. Enter 0 as the first value to switch random encounters off (scripted fights stay).')));
      drawSpace(); this.info();
    },
    info() {
      const box = $('spInfo'); if (!box) return;
      box.textContent = '';
      const t = spT(), k = st.sp.sel;
      if (k === null) { box.append(h('div', { class: 'hint' }, tx('Click a body.'))); return; }
      const big = k >= 4, labels = ['name', 'population:', 'atmosphere:', 'gravity:', 'revolution:', big ? 'diameter:' : 'rotation:'];
      box.append(h('h3', null, (k + 1) + ' ' + spName(t, k)));
      const opts = words().map((w, i) => [i, i + ' ' + w]);
      const f = h('div', { class: 'form' });
      labels.forEach((l, j) => f.append(h('label', null, j ? spWord(labels[j] === 'diameter:' ? 344 : 338 + j) : tx('name')),
        sel('sp-scan-' + j, opts, t.scan[6 * k + j], v => setRec('space', 'scan', x => { x[6 * k + j] = v; }))));
      box.append(h('h4', null, tx('Scan panel') + ' ($D69A)'), f,
        h('div', { class: 'hint' }, tx('Word ids of the word table (Tables tab); renaming a word there changes it everywhere. The asteroids (bodies 5-13) show "diameter:" instead of "rotation:" ($D5E6).')));
    },
  };


  // ============================================================================================ save file
  // Battery save (.srm), editor/save.js: 3 slots = menu "game 2..4" (game 1 is the ROM's pregenerated team).
  // Edits stay in st.save (separate from the ROM project); "Save file" writes the slot with fixed checksums.
  const SAVE_VARS = [[0x9AF7, 'party X'], [0x9AF6, 'party Y'], [0x9AFA, 'facing (0-3 N E S W)'], [0x9BD4, 'map (LOADFILES)'],
    [0x97E8, 'module started on load'], [0x9BBE, 'wall set (LOADPIECES)'], [0x9AFB, 'area palette'], [0x9BCB, 'palette cycle speed (0 = off)'], [0x9E08, 'CURDISK'], [0x9DC1, 'surprise']];
  function saveRec(k) { const sv = st.save, d = sv.work[sv.slot]; return Array.from(d.subarray(k * 214, (k + 1) * 214)); }
  function saveSet(k, rec) { const sv = st.save, d = sv.work[sv.slot]; d.set(rec, k * 214); sv.dirty = true; TABS.save.render(); }
  function openSave(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const S = BRS.parse(new Uint8Array(rd.result));
        const work = S.slots.map(s => s.ok ? Uint8Array.from(s.data) : null);
        const first = S.slots.findIndex(s => s.ok);
        st.save = { S, name: file.name, work, slot: first < 0 ? 0 : first, member: 0, dirty: false };
        status(tx('save file loaded') + ': ' + file.name + ' (' + S.slots.filter(s => s.ok).length + ' ' + tx('used slots') + ')', 'good');
      } catch (e) { status(tx('not a save file') + ': ' + e.message, 'bad'); }
      showTab('save');
    };
    rd.readAsArrayBuffer(file);
  }
  function saveFile() {
    const sv = st.save; if (!sv) return;
    let out = sv.S.file;
    try {
      sv.S.slots.forEach((s, k) => { if (sv.work[k] && (!s.ok || sv.work[k].some((b, i) => b !== s.data[i]))) { out = BRS.write(Object.assign({}, sv.S, { file: out, sram: BRS.parse(out).sram }), k, sv.work[k]); } });
    } catch (e) { status(e.message, 'bad'); return; }
    sv.lastWritten = out;
    download(sv.name.replace(/(\.[^.]*)?$/, '') + ' (edited).srm', out, 'application/octet-stream');
    status(tx('save file written') + ' (' + tx('checksums fixed') + ')', 'good');
  }

  // ============================================================================================ battlefields
  // The 21 x 21 combat map (BRT, editor/battle.js): overland fights from the generator $149BA (type = Venus class /
  // Mars class + 11, random: a seed fills the RNG), indoor fights from the area map around the party ($B100).
  const BF_FLAG = [[0x20, 'impassable', '#ff4040'], [0x40, 'blocks the line of fire', '#40a0ff'], [0x80, 'cover (-2 to hit)', '#ffd23c']];
  // ROM bytes with the edited feature rows written in (the generator reads its tables from the ROM)
  function bfRom() {
    const key = JSON.stringify(st.E.edits.battle);
    if (st.bfRomKey !== key) { const r = st.rom.slice(); for (const k in st.E.edits.battle) r.set(get('battle', k), D.BF_ROWS + 11 * k); st.bfRomKey = key; st.bfRomCur = r; }
    return st.bfRomCur;
  }
  const BF_ROW_FIELDS = [['chance (d100 <=)', 100], ['dice count', 255], ['dice sides', 255], ['3 × 3 area free', 1], ['radius', 255], ['random radius 1..n', 255],
    ['flags', 63], ['tile', 255], ['second tile (0 = none)', 255], ['random tile addition 0..n-1', 255], ['random second-tile addition', 255]];
  const bfMode = () => st.bf.area === 'venus' ? 4 : st.bf.area === 'mars' ? 5 : 6;
  function bfTypeName(t) {
    if (t >= 23) return tx('type') + ' ' + t + ' (' + tx('never used') + ')';
    const venus = t < 11, c = venus ? t : t - 11, l = (F.OVERLAND_CLASSES[venus ? 0x72 : 0x71] || [])[c];
    return t + ' · ' + tx(venus ? 'Venus' : 'Mars') + ' ' + tx('class') + ' ' + c + (l ? ' ' + tx(l[0]) : '');
  }
  // the indoor inputs: map, wall set, position, facing, flags (BRT.arenaInputs from the map as the game holds it)
  function bfIndoor() {
    const k = st.bf.map, wl = mapWallsets(k), v = wl.length ? wl[Math.min(st.bf.ws, wl.length - 1)] : 1;
    return { k, v, group: Math.floor(v / 3), palette: mapPalette(k, v) };
  }
  function bfCells() {
    const b = st.bf, key = JSON.stringify([b.area, b.type, b.seed, b.map, b.x, b.y, b.facing, b.ambush, b.ws, b.reg, JSON.stringify(st.E.edits.battle || null)]);
    if (st.bfKey === key) return st.bfCur;
    let cells, frames, palette;
    if (b.area !== 'indoor') {
      const mode = bfMode();
      cells = BRT.generate(bfRom(), b.type, BRT.seedState(b.seed));
      frames = BRT.overlandFrames(st.rom, mode);
      palette = mode === 4 ? 14 : 15;
    } else {
      const I = bfIndoor(), rs = regionSets(I.k), rg = rs[Math.min(b.reg, rs.length - 1)], ws = st.P.wallsets[I.group];
      const planes = BRV.regionClip(get('maps', I.k), ws.door, BRV.regionsFromArgs(rg.rects), rg.bwall);   // the map as the game holds it ($57DA)
      cells = BRT.arena(st.rom, BRT.arenaInputs(planes, ws, b.x, b.y, b.facing, b.ambush, 0));
      frames = BRT.indoorFrames(st.rom, I.group);
      palette = I.palette;
    }
    st.bfKey = key; st.bfCur = { cells, frames, palette, mode: bfMode() };
    return st.bfCur;
  }
  function bfFlags(mode, v) { const t = BRT.TERRAIN[mode], i = (v & 0x7F) - 2; return st.rom[t + (i < 0 ? -1 : i)]; }
  function bfFrameName(mode, v) {
    v &= 0x7F;
    if (v < 2) return tx(v ? 'aerosol cloud (lasers ÷ 8)' : 'chaff cloud (rockets ÷ 8)') + ' ($6B888)';
    if (mode !== 6) return tx('frame') + ' ' + (v - 2) + ' ' + tx('of') + ' $' + hex(BRT.OVERLAND_ART[mode], 5);
    if (v < 4) return tx('floor frame') + ' ' + (v - 2);
    if (v < 6) return tx('floor transition') + ' ' + (v - 4);
    if (v < 42) return tx('art A') + ' ' + ((v - 6) % 18) + ' ' + tx('over floor') + ' ' + Math.floor((v - 6) / 18);
    if (v < 102) return tx('art B') + ' ' + ((v - 42) % 30) + ' ' + tx('over floor') + ' ' + Math.floor((v - 42) / 30);
    return tx(v < 106 ? 'composed frame ($15686)' : 'composed frame ($15612)');
  }
  function drawBattle() {
    const cv = $('bfCv'); if (!cv) return;
    const B = bfCells(), z = st.bf.zoom, W = 504;
    const cram = st.P.syspal.slice(0, 32).concat(G.piece(st.rom, st.P.gfx.icons[110 + B.palette].addr).pals[2] || new Array(16).fill(0), new Array(16).fill(0));
    const idx = BRT.render(B.cells, B.frames), img = new ImageData(W, W);
    for (let i = 0; i < idx.length; i++) { const c = idx[i] ? G.rgb(cram[idx[i]]) : [8, 8, 16]; img.data[4 * i] = c[0]; img.data[4 * i + 1] = c[1]; img.data[4 * i + 2] = c[2]; img.data[4 * i + 3] = 255; }
    const off = document.createElement('canvas'); off.width = W; off.height = W; off.getContext('2d').putImageData(img, 0, 0);
    cv.width = W * z; cv.height = W * z;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(off, 0, 0, W * z, W * z);
    const cs = 24 * z;
    if (st.bf.flags) for (let c = 0; c < 441; c++) {
      const f = bfFlags(B.mode, B.cells[c]), x = (c % 21) * cs, y = Math.floor(c / 21) * cs;
      if (f & 0x20) { g.strokeStyle = '#ff4040'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 4, y + 4); g.lineTo(x + cs - 4, y + cs - 4); g.moveTo(x + cs - 4, y + 4); g.lineTo(x + 4, y + cs - 4); g.stroke(); }
      if (f & 0x40) { g.strokeStyle = '#40a0ff'; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, cs - 4, cs - 4); }
      if (f & 0x80) { g.fillStyle = '#ffd23c'; g.beginPath(); g.arc(x + cs - 6, y + 6, 3, 0, 7); g.fill(); }
    }
    if (st.bf.grid) {
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1;
      for (let i = 0; i <= 21; i++) { g.beginPath(); g.moveTo(i * cs + .5, 0); g.lineTo(i * cs + .5, W * z); g.moveTo(0, i * cs + .5); g.lineTo(W * z, i * cs + .5); g.stroke(); }
      g.fillStyle = '#fff'; g.font = (8 * z) + 'px monospace'; g.textBaseline = 'top';
      for (let c = 0; c < 441; c++) g.fillText(String(B.cells[c] & 0x7F), (c % 21) * cs + 2, Math.floor(c / 21) * cs + 2);
    }
    if (st.bf.sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(st.bf.sel.x * cs + 1, st.bf.sel.y * cs + 1, cs - 2, cs - 2); }
  }
  function bfAt(ev) { const cv = $('bfCv'), r = cv.getBoundingClientRect(), cs = r.width / 21; const x = Math.floor((ev.clientX - r.left) / cs), y = Math.floor((ev.clientY - r.top) / cs); return x >= 0 && x < 21 && y >= 0 && y < 21 ? { x, y } : null; }
  function bfCellText(B, p) {
    const v = B.cells[p.y * 21 + p.x], f = bfFlags(B.mode, v);
    return 'x ' + p.x + ', y ' + p.y + ' · ' + tx('cell') + ' ' + (v & 0x7F) + ' · ' + bfFrameName(B.mode, v) + ' · ' + tx('move cost') + ' ' + (f & 0x1F) +
      BF_FLAG.filter(([b]) => f & b).map(([, n]) => ' · ' + tx(n)).join('');
  }
  TABS.battle = {
    render() {
      const el = $('d-battle'); el.textContent = '';
      const b = st.bf;
      el.append(h('div', { class: 'hint' }, tx('Battlefields: the 21 × 21 combat map. Fights on Venus and Mars get a random field from the generator $149BA: a coin per cell (Venus tiles 8/9, Mars $16/$17), then the feature list of the type (Venus class, Mars class + 11) stamps groups of tiles. Indoor fights take the area map around the party ($B100). Each cell is drawn as a 3 × 3-tile frame ($FEF8); its terrain flags decide movement, line of fire and cover. Verified in the game.')));
      const area = sel('bfArea', [['venus', tx('Venus (overland fight)')], ['mars', tx('Mars (overland fight)')], ['indoor', tx('indoor (area map)')]], b.area, v => {
        b.area = v; if (v === 'venus' && b.type > 10) b.type = 0; if (v === 'mars' && (b.type < 11 || b.type > 22)) b.type = 19; b.sel = null; this.render(); });
      const tools = h('div', { class: 'tools' }, h('label', null, tx('fight'), ' ', area));
      if (b.area !== 'indoor') {
        const types = b.area === 'venus' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
        tools.append(h('label', null, tx('type'), ' ', sel('bfType', types.map(t => [t, bfTypeName(t)]), b.type, v => { b.type = v; this.render(); })),
          h('label', null, tx('sample'), ' ', num('bfSeed', b.seed, 999999, v => { b.seed = v; drawBattle(); this.info(); }, 'n10')),
          h('button', { class: 'small', id: 'bfNext', onclick: () => { b.seed = (b.seed + 1) % 1000000; $('bfSeed').value = b.seed; drawBattle(); this.info(); } }, tx('next')));
      } else {
        const maps = st.P.maps.ids.map((id, k) => [k, tx('map') + ' ' + hex(id)]);
        const I = bfIndoor(), wl = mapWallsets(I.k);
        const rs = regionSets(I.k);
        tools.append(h('label', null, sel('bfMap', maps, b.map, v => { b.map = v; b.ws = 0; b.reg = regionSets(v).length > 1 ? 1 : 0; this.render(); })),
          rs.length > 1 ? h('label', null, tx('region'), ' ', sel('bfReg', rs.map((r, i) => [i, r.label]), Math.min(b.reg, rs.length - 1), v => { b.reg = v; drawBattle(); this.info(); })) : null,
          h('label', null, tx('wall set'), ' ', sel('bfWs', wl.map((v, i) => [i, 'LOADPIECES ' + v + (mapPalette(I.k, v) !== Math.floor(v / 3) ? ' · PALETTE ' + mapPalette(I.k, v) : '')]), Math.min(b.ws, Math.max(0, wl.length - 1)), v => { b.ws = v; this.render(); })),
          h('label', null, 'x ', num('bfX', b.x, 15, v => { b.x = v; drawBattle(); this.info(); })), h('label', null, 'y ', num('bfY', b.y, 15, v => { b.y = v; drawBattle(); this.info(); })),
          h('label', null, sel('bfFacing', [[0, tx('facing N')], [1, tx('facing E')], [2, tx('facing S')], [3, tx('facing W')]], b.facing, v => { b.facing = v; drawBattle(); this.info(); })),
          h('label', null, h('input', { type: 'checkbox', id: 'bfAmbush', checked: b.ambush, onchange: e => { b.ambush = e.target.checked; drawBattle(); this.info(); } }), tx('ambush')));
      }
      const zs = sel('bfZoom', [[1, '1×'], [2, '2×']], b.zoom, v => { b.zoom = v; drawBattle(); });
      tools.append(h('label', null, tx('Zoom'), ' ', zs),
        h('label', null, h('input', { type: 'checkbox', id: 'bfFlags', checked: b.flags, onchange: e => { b.flags = e.target.checked; drawBattle(); } }), tx('terrain flags')),
        h('label', null, h('input', { type: 'checkbox', id: 'bfGrid', checked: b.grid, onchange: e => { b.grid = e.target.checked; drawBattle(); } }), tx('grid + cell values')));
      el.append(tools);
      const cv = h('canvas', { id: 'bfCv' });
      cv.onclick = ev => { b.sel = bfAt(ev); drawBattle(); this.info(); };
      cv.onmousemove = ev => { const p = bfAt(ev); if (p) status(bfCellText(bfCells(), p)); };
      el.append(h('div', { id: 'bfRow' }, cv, h('div', { id: 'bfInfo' })));
      el.append(h('div', { class: 'hint' }, BF_FLAG.map(([bit, n, c]) => h('span', { style: 'color:' + c + ';margin-right:12px' }, '■ ' + tx(n) + ' ($' + hex(bit) + ')')), tx('move cost = flags & $1F (terrain table, $144EA).')));
      drawBattle(); this.info();
    },
    info() {
      const box = $('bfInfo'); if (!box) return;
      box.textContent = '';
      const B = bfCells(), b = st.bf;
      if (b.sel) box.append(h('h4', null, tx('Cell')), h('div', { id: 'bfSelText' }, bfCellText(B, b.sel)));
      // tiles used on this field
      const cnt = {}; for (const v of B.cells) cnt[v & 0x7F] = (cnt[v & 0x7F] || 0) + 1;
      const tb = h('tbody');
      for (const v of Object.keys(cnt).map(Number).sort((x, y) => x - y)) {
        const f = bfFlags(B.mode, v);
        tb.append(h('tr', null, h('td', { class: 'mono' }, String(v)), h('td', { class: 'mono' }, String(cnt[v])), h('td', null, bfFrameName(B.mode, v)),
          h('td', { class: 'mono' }, String(f & 0x1F)), h('td', null, BF_FLAG.filter(([bit]) => f & bit).map(([, n]) => tx(n)).join(', '))));
      }
      box.append(h('h4', null, tx('Cells on this field')), h('table', { class: 'list', id: 'bfTiles' },
        h('thead', null, h('tr', null, [tx('cell'), tx('count'), tx('frame'), tx('move cost'), tx('flags')].map(t => h('th', null, t)))), tb));
      if (b.area === 'indoor') {
        box.append(h('div', { class: 'hint' }, tx('Area palette') + ' ' + B.palette + ' · ' + tx('wall-set group') + ' ' + bfIndoor().group));
        return;
      }
      // feature list of the type
      const lt = h('tbody');
      let fixed = false;
      for (const it of BRT.typeList(bfRom(), b.type)) {
        if (it[0] !== 'row') { fixed = it[0] === 'fix'; lt.append(h('tr', null, h('td', { colspan: 11, class: 'hint' }, it[0] === 'fix' ? tx('$7F: the following rows use one fixed radius 3..6') : tx('$7E: radius from the rows again')))); continue; }
        const r = BRT.rowBytes(bfRom(), it[1]);
        const rk = it[1] - 1;
        lt.append(h('tr', { class: (isEd('battle', rk) ? 'ed' : '') + (st.bf.row === rk ? ' sel' : ''), title: tx('click: edit this row'), onclick: () => { st.bf.row = rk; this.info(); } }, h('td', { class: 'mono' }, String(it[1])), h('td', { class: 'mono' }, String(it[2])), h('td', { class: 'mono' }, r[0] + '%'),
          h('td', { class: 'mono' }, r[1] + 'd' + r[2]), h('td', { class: 'mono' }, r[3] ? '3×3' : ''), h('td', { class: 'mono' }, fixed ? '(3..6)' : r[4] + (r[5] ? '+1..' + r[5] : '')),
          h('td', { class: 'mono' }, '$' + hex(r[6])), h('td', { class: 'mono' }, r[7] + (r[9] ? '+0..' + (r[9] - 1) + (r[6] & 8 ? '×2' : '') : '')),
          h('td', { class: 'mono' }, r[8] ? r[8] + (r[6] & 4 ? '+=' : r[10] ? '+0..' + (r[10] - 1) + (r[6] & 8 ? '×2' : '') : '') + (r[6] & 1 ? ' ↓' : ' →') : '')));
      }
      box.append(h('h4', null, tx('Feature list of type') + ' ' + b.type + ' ($' + hex(0x300E + st.rom[0x2FF6 + b.type], 4) + ')'),
        h('table', { class: 'list', id: 'bfList' }, h('thead', null, h('tr', null, [tx('row'), tx('tries'), tx('chance'), tx('stamps'), tx('area'), tx('radius'), tx('flags'), tx('tile'), tx('second tile')].map(t => h('th', null, t)))), lt),
        this.rowEditor(),
        h('div', { class: 'hint' }, tx('Each try: a d100 roll <= chance places a group around a random centre: "stamps" tiles at random distances up to the radius; a stamp lands only on base ground (and its 3 × 3 area / the second tile\'s cell). Flags: bit 0 second tile below, 1 tiles chosen once per group, 2 same random addition, 3 additions doubled, 4 keep the centre, 5 fixed distance (ring).')));
    },
  };
  TABS.battle.rowEditor = function () {
    const k = st.bf.row;
    if (k === null || k === undefined) return h('div', { class: 'hint' }, tx('Click a row to edit its 11 bytes (in place at $30D8; shared by every type that lists the row).'));
    const r = get('battle', k), users = [];
    for (let t = 0; t < 23; t++) if (BRT.typeList(st.rom, t).some(it => it[0] === 'row' && it[1] === k + 1)) users.push(t);
    const box = h('div', { class: 'form', id: 'bfRowEd' });
    BF_ROW_FIELDS.forEach(([label, max], i) => box.append(h('label', null, '+' + i + ' ' + tx(label)),
      num('bfR-' + i, r[i], max, v => { setRec('battle', k, a => { a[i] = v; }, 'bf:' + k + ':' + i); })));
    return h('div', null, h('h4', null, tx('Row') + ' ' + (k + 1) + ' ($' + hex(D.BF_ROWS + 11 * k, 4) + ')' + (isEd('battle', k) ? ' · ' + tx('edited') : '')),
      h('div', { class: 'hint' }, tx('used by types') + ' ' + (users.length ? users.join(', ') : '–') + ' · ' + tx('tiles it can place') + ': ' + BRT.rowTiles(r).join(', ')), box,
      isEd('battle', k) ? h('button', { class: 'small', id: 'bfRowRevert', onclick: () => { E_.set(st.E, 'battle', k, st.P.bfRows[k].slice()); } }, tx('Revert')) : null);
  };
  function openBattle(area, type) { st.bf.area = area; st.bf.type = type; st.bf.sel = null; showTab('battle'); }
  // ============================================================================================ sound
  // SOUND n / code calls of $1B900 (verified in the game, tools/verify_sound_run.py): the class byte $1B9D4[n] picks
  // music (songs $1BAC0), a sample ($1BA20 + rate $1BAA0) or an effect ($1BAF4); the table is editable in place.
  const SND_KINDS = ['none', 'music', 'sample', 'cancel', 'effect'];
  const sndClass = () => get('sound', 'class');
  function soundLabel(n) { const [k, i] = D.soundKind(sndClass()[n]); return k === 'none' || k === 'cancel' ? tx(k === 'none' ? 'nothing' : 'cancel song start') : tx(k) + ' ' + i; }
  function soundByte(kind, i) { return kind === 'music' ? 0x80 | i : kind === 'sample' ? 0x40 | i : kind === 'cancel' ? 0x40 : kind === 'effect' ? i : 0; }
  // script lines SOUND n with an immediate id, per id
  function soundScripts() {
    const out = {};
    for (const m in st.P.modules) for (const r of st.P.modules[m].listing) if (r.name === 'SOUND' && r.ops && r.ops[0] && r.ops[0][0] === 0) {
      const n = E_.get(st.E, 'ecl', E_.eclKey(+m, r.addr, 0)) ?? r.ops[0][1];
      (out[n] = out[n] || []).push({ module: +m, addr: r.addr });
    }
    return out;
  }
  function openSound(n) { st.snd = n; showTab('sound'); }
  // ---- samples: decoded like the Z80 driver (BRD.sampleDecode), played / exported as the DAC outputs them
  let audioCtx = null, audioSrc = null;
  function playPcm(pcm, rate) {
    if (audioSrc) { try { audioSrc.stop(); } catch (e) { /* already stopped */ } audioSrc = null; }
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const k = Math.max(1, Math.ceil(8000 / rate)), buf = audioCtx.createBuffer(1, pcm.length * k, rate * k), d = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) for (let j = 0; j < k; j++) d[i * k + j] = (pcm[i] - 128) / 128;   // zero-order hold like the DAC
    audioSrc = audioCtx.createBufferSource(); audioSrc.buffer = buf; audioSrc.connect(audioCtx.destination); audioSrc.start();
    return pcm.length / rate;
  }
  // songs and effects: the game's own driver (editor/z80.js, verified frame by frame against the game) + the FM / PSG
  // synthesis (editor/ym2612.js, verified against the game's recorded audio)
  const SONG_SECS = 45, FX_SECS = 4;
  function soundRom() {
    const e = st.E.edits;
    if (!Object.keys(e.instr).length && !Object.keys(e.fx).length && !Object.keys(e.music).length) return st.rom;
    const key = JSON.stringify([e.instr, e.fx, e.music]);
    if (st.sndRomKey !== key) { st.sndRomKey = key; st.sndRom = B.writeSoundData(st.E, st.rom.slice()); }
    return st.sndRom;
  }
  function renderSound(kind, i, secs) {
    const S = st.P.sound, snd = new BRZ.Sound(soundRom());
    if (kind === 'music') snd.startSong(S.songs[i]);
    else { snd.startSong(S.songs[0]); for (let f = 0; f < 5; f++) snd.runFrame(); snd.effect(S.effects[i]); }
    const c0 = snd.z.cyc, logs = [];
    for (let f = 0; f < secs * 60; f++) logs.push(snd.runFrame());
    return BRY.render(logs, c0);
  }
  function playStereo(o, offSec) {
    if (audioSrc) { try { audioSrc.stop(); } catch (e) { /* already stopped */ } audioSrc = null; }
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    let peak = 1; for (let i = 0; i < o.L.length; i++) peak = Math.max(peak, Math.abs(o.L[i]), Math.abs(o.R[i]));
    const k = Math.min(1 / 16384, 0.9 / peak), buf = audioCtx.createBuffer(2, o.L.length, o.rate), l = buf.getChannelData(0), r = buf.getChannelData(1);
    for (let i = 0; i < o.L.length; i++) { l[i] = o.L[i] * k; r[i] = o.R[i] * k; }
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.connect(audioCtx.destination); src.start(0, Math.min(offSec || 0, buf.duration));
    src.onended = () => { if (audioSrc === src) audioSrc = null; };
    audioSrc = src;
  }
  function stopSound() { if (audioSrc) { try { audioSrc.stop(); } catch (e) { /* already stopped */ } audioSrc = null; } }
  // 16-bit stereo WAV (peak-normalised)
  function wav16(o) {
    const n = o.L.length, b = new Uint8Array(44 + 4 * n), v = new DataView(b.buffer);
    let peak = 1; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(o.L[i]), Math.abs(o.R[i]));
    const k = Math.min(1, 30000 / peak), str = (q, s) => { for (let i = 0; i < s.length; i++) b[q + i] = s.charCodeAt(i); };
    str(0, 'RIFF'); v.setUint32(4, 36 + 4 * n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, o.rate, true); v.setUint32(28, o.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, 4 * n, true);
    for (let i = 0; i < n; i++) { v.setInt16(44 + 4 * i, Math.round(o.L[i] * k), true); v.setInt16(46 + 4 * i, Math.round(o.R[i] * k), true); }
    return b;
  }
  function playSound(kind, i) {
    status(tx('rendering…'));
    setTimeout(() => { const t0 = performance.now(), o = renderSound(kind, i, kind === 'music' ? SONG_SECS : FX_SECS); playStereo(o); status(tx(kind) + ' ' + i + ': ' + (o.L.length / o.rate).toFixed(0) + ' s ' + tx('rendered in') + ' ' + Math.round(performance.now() - t0) + ' ms'); }, 10);
  }
  // decoded song / instrument data (D.readMusic, verified in the game)
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const keyName = k => NOTE_NAMES[k % 12] + (Math.floor(k / 12) - 1);
  const foldKey = k => { while (k < 12) k += 12; while (k >= 0x60) k -= 12; return k; };   // the driver plays keys 12..95 ($05F2)
  const melodicKey = k => keyName(k) + ' (' + k + ')' + (foldKey(k) !== k ? ' → ' + keyName(foldKey(k)) : '');
  const DRUM_NAMES = { 0x24: 'kick', 0x29: 'low floor tom', 0x26: 'snare', 0x2D: 'low tom', 0x36: 'tambourine', 0x30: 'hi-mid tom', 0x2A: 'closed hi-hat', 0x2C: 'pedal hi-hat', 0x31: 'crash', 0x33: 'ride', 0x2E: 'open hi-hat' };
  const CH_COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#fffac8', '#aaffc3', '#808000'];
  // channels (programs, notes, key range) and the notes as bars [ch, key, from, to] of song k (one pass)
  function songInfo(k) {
    const m = songData(k), prog = Array.from(st.rom.subarray(D.SND_DRV.prog0, D.SND_DRV.prog0 + 16));
    const chans = new Map(), bars = [], open = new Map();
    const chan = c => { if (!chans.has(c)) chans.set(c, { progs: new Set(), notes: 0, lo: 999, hi: -1, prog: 0 }); return chans.get(c); };
    const close = (key, t) => { const o = open.get(key); if (o !== undefined) { bars.push([key >> 8, key & 255, o, t]); open.delete(key); } };
    for (const [t, , s, v] of m.events) {
      const c = s & 15, hi = s & 0xF0;
      if (hi === 0xC0) { prog[c] = v; chan(c); }
      else if (hi === 0x90) { const x = chan(c), f = c === 9 ? v : foldKey(v); x.notes++; x.lo = Math.min(x.lo, f); x.hi = Math.max(x.hi, f); if (c !== 9) x.progs.add(prog[c]); close(c << 8 | f, t); open.set(c << 8 | f, t); }
      else if (hi === 0x80) close(c << 8 | (c === 9 ? v : foldKey(v)), t);
      else if (s === 0xFC) for (const key of [...open.keys()]) close(key, t);
    }
    for (const key of [...open.keys()]) close(key, m.ticks + 1);
    return { m, chans, bars };
  }
  // song k as it plays now (edits included): { end, ticks, events }
  function songData(k) { const s = D.songEvents(soundRom(), st.P.sound.songs[k]); return { end: s.end, ticks: s.ticks, events: s.events }; }
  function eventText(s, v) {
    const c = s & 15, hi = s & 0xF0;
    if (hi === 0x90) return tx('note on') + '  ch ' + c + '  ' + (c === 9 ? (DRUM_NAMES[v] || tx('no drum')) + ' (' + v + ')' : melodicKey(v));
    if (hi === 0x80) return tx('note off') + ' ch ' + c + '  ' + (c === 9 ? (DRUM_NAMES[v] || tx('no drum')) + ' (' + v + ')' : melodicKey(v));
    if (hi === 0xC0) return tx('program') + '  ch ' + c + '  ' + tx('instrument') + ' ' + v;
    if (s === 0xFC) return v === 0x80 ? tx('notes off, next page (loop)') : tx('notes off, end');
    return tx('hangs the driver');
  }
  // instrument registers -> {alg, fb, pan, ops: [{mul, dt, tl, ks, ar, am, d1r, d2r, d1l, rr}] in operator order 1-4}
  const SLOT_OP = [0, 2, 1, 3];
  function instrFields(regs) {
    const ops = [0, 1, 2, 3].map(() => ({})), o = { alg: 0, fb: 0, pan: 0, ops };
    for (const [r, v] of regs) {
      if (r >= 0xB0 && r < 0xB4) { o.fb = v >> 3 & 7; o.alg = v & 7; continue; }
      if (r >= 0xB4) { o.pan = v >> 6; continue; }
      if (r >= 0xA0) continue;
      const p = ops[SLOT_OP[(r >> 2) & 3]], g = r & 0xF0;
      if (g === 0x30) { p.dt = v >> 4 & 7; p.mul = v & 15; } else if (g === 0x40) p.tl = v & 0x7F;
      else if (g === 0x50) { p.ks = v >> 6; p.ar = v & 31; } else if (g === 0x60) { p.am = v >> 7; p.d1r = v & 31; }
      else if (g === 0x70) p.d2r = v & 31; else if (g === 0x80) { p.d1l = v >> 4; p.rr = v & 15; }
    }
    return o;
  }
  const CARRIERS = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];
  // one note of an instrument through the synthesis (YM channel 1, key on 1 s, then the release); freq = A4 << 8 | A0
  function renderInstrument(regs, freq) {
    const log = [], logs = [];
    let cyc = 100;
    for (const [r, v] of regs) if (r !== 0xA0 && r !== 0xA4) log.push([cyc += 30, 0, r, v]);
    log.push([cyc += 30, 0, 0xA4, freq >> 8], [cyc += 30, 0, 0xA0, freq & 0xFF], [cyc += 30, 0, 0x28, 0xF0]);
    logs.push(log);
    for (let f = 1; f < 120; f++) logs.push(f === 60 ? [[f * 59720 + 100, 0, 0x28, 0x00]] : []);
    return BRY.render(logs, 0);
  }
  // instrument editor: the 26 bytes of kind 'instr' (D.INSTR_OFFSETS: 6 groups of 4 operator bytes in YM slot order, FB/ALG, L/R)
  const OP_SLOT = [0, 2, 1, 3];
  const INSTR_FIELDS = [['MUL', 0, 0, 15, 'multiple (0 = ½)'], ['DT', 0, 4, 7, 'detune (4-7 = down)'], ['TL', 1, 0, 127, 'total level (higher = quieter)'], ['AR', 2, 0, 31, 'attack rate'],
    ['D1R', 3, 0, 31, 'decay 1 rate'], ['D2R', 4, 0, 31, 'decay 2 rate'], ['D1L', 5, 4, 15, 'sustain level'], ['RR', 5, 0, 15, 'release rate'], ['KS', 2, 6, 3, 'key scaling'], ['AM', 3, 7, 1, 'amplitude modulation (no effect: LFO off)']];
  function instrEditor(key, label, addr, freq, pfx) {
    pfx = pfx || 'ie';
    const v = get('instr', key), car = CARRIERS[v[24] & 7], ck = 'instr' + key;
    const setByte = (i, mask, val) => setRec('instr', key, b => { b[i] = (b[i] & ~mask & 0xFF) | (val & mask); }, ck);
    const grid = h('table', { class: 'grid', id: pfx === 'ie' ? 'instrEdit' : pfx + 'Edit' }, h('tr', null, h('th', null, ''), ...[0, 1, 2, 3].map(o => h('th', { style: car.includes(o) ? 'color:#fff' : 'color:#99a' }, 'op ' + (o + 1) + (car.includes(o) ? ' (' + tx('carrier') + ')' : '')))),
      ...INSTR_FIELDS.map(([name, g, sh, mx, title]) => h('tr', null, h('th', { title: tx(title) }, name), ...[0, 1, 2, 3].map(o => {
        const i = 4 * g + OP_SLOT[o];
        return h('td', null, num(pfx + '-' + name + '-' + o, (v[i] >> sh) & mx, mx, x => setByte(i, mx << sh, x << sh)));
      }))));
    const algs = Array.from({ length: 8 }, (_, a) => [a, a + ' (' + tx('carriers') + ' ' + CARRIERS[a].map(o => o + 1).join('+') + ')']);
    return h('div', { class: 'edpanel' },
      h('div', { class: 'tools' }, h('b', null, (/^d/.test(key) ? label : tx('Instrument') + ' ' + label) + ' · $' + hex(addr, 4)), ' ',
        tx('algorithm'), ' ', sel(pfx + '-alg', algs, v[24] & 7, x => setByte(24, 7, x)), ' ',
        tx('feedback'), ' ', sel(pfx + '-fb', Array.from({ length: 8 }, (_, f) => [f, String(f)]), v[24] >> 3 & 7, x => setByte(24, 0x38, x << 3)), ' ',
        tx('output'), ' ', sel(pfx + '-pan', [[3, 'L+R'], [2, 'L'], [1, 'R'], [0, tx('off')]], v[25] >> 6, x => setByte(25, 0xC0, x << 6)), ' ',
        h('button', { class: 'small', id: pfx + '-play', onclick: () => playStereo(renderInstrument(D.instrumentRegs(soundRom(), addr), freq)) }, '▶ ' + tx('test note')), ' ',
        h('button', { class: 'small', id: pfx + '-revert', disabled: !isEd('instr', key), onclick: () => E_.set(st.E, 'instr', key, E_.base(st.E, 'instr', key).slice()) }, tx('Revert'))),
      grid,
      h('div', { class: 'hint' }, tx('Written in place into the driver image (the record\'s bytes 12-35, 44, 45); every song and effect using this instrument changes. The note-on sets the frequency itself; the music volume is added to the carriers\' TL. Rates 0-31 (release 0-15): higher = faster.')));
  }
  // effect editor: kind 'fx' under the first effect index of the record's address (shared records are edited once)
  function fxEditor(k0, shared) {
    const v = get('fx', k0), ck = 'fx' + k0, setB = (i, x) => setRec('fx', k0, b => { b[i] = x & 0xFF; }, ck);
    const steps = [];
    for (let i = 2; i < v.length - 1; i += 2) steps.push(h('span', { style: 'margin-right:14px;white-space:nowrap' }, tx('step') + ' ' + (i / 2) + ': ',
      num('fe-t-' + (i / 2), v[i], 255, x => setB(i, x), 'n3', 1), ' × ', num('fe-d-' + (i / 2), v[i + 1] > 127 ? v[i + 1] - 256 : v[i + 1], 127, x => setB(i + 1, x), 'n3', -128)));
    return h('div', { class: 'edpanel' },
      h('div', { class: 'tools' }, h('b', null, tx('Effect') + ' ' + shared.join(' = ') + ' · $' + hex(st.P.sound.effects[k0], 5)), ' ',
        tx('instrument'), ' ', sel('fe-prog', st.P.music.instruments.map((x, i) => [i, String(i)]), v[0], x => setB(0, x)), ' ',
        tx('key'), ' ', num('fe-key', v[1], 127, x => setB(1, x)), ' ' + keyName(v[1]), ' ',
        h('button', { class: 'small', id: 'fe-play', onclick: () => playSound('effect', k0) }, '▶'), ' ',
        h('button', { class: 'small', id: 'fe-revert', disabled: !isEd('fx', k0), onclick: () => E_.set(st.E, 'fx', k0, E_.base(st.E, 'fx', k0).slice()) }, tx('Revert'))),
      h('div', null, steps),
      h('div', { class: 'hint' }, tx('Written in place (same length): each step changes the frequency word (block · 2048 + fnum) by its value per tick for its ticks; at the end the note is released. A step cannot have 0 ticks. Upward sweeps carry into the next block (smooth); downward the pitch falls with the fnum inside its block and jumps when the block changes (as in the game).') + (shared.length > 1 ? ' ' + tx('Shared by the effects') + ' ' + shared.join(', ') + '.' : '')));
  }
  function drawRoll(cv, info) {
    const { m, bars } = info, mel = bars.filter(b => b[0] !== 9), drums = [...new Set(bars.filter(b => b[0] === 9).map(b => b[1]))].sort((a, b) => b - a);
    const lo = Math.min(...mel.map(b => b[1]), 127), hi = Math.max(...mel.map(b => b[1]), 0), rows = mel.length ? hi - lo + 1 : 0;
    const RH = 3, DH = 5, W = m.ticks + 2, H = rows * RH + (drums.length ? drums.length * DH + 6 : 0) + 2;
    cv.width = W; cv.height = Math.max(H, 8);
    const g = cv.getContext('2d'); g.fillStyle = '#0c0d14'; g.fillRect(0, 0, W, cv.height);
    g.fillStyle = '#1b1f30'; for (let k = lo; k <= hi; k++) if (k % 12 === 0) g.fillRect(0, (hi - k) * RH + 1, W, RH);
    for (const [c, key, a, b] of mel) { g.fillStyle = CH_COLORS[c]; g.fillRect(a, (hi - key) * RH + 1, Math.max(1, b - a), RH - 1); }
    const y0 = rows * RH + 6;
    for (const [c, key, a] of bars.filter(b => b[0] === 9)) { g.fillStyle = CH_COLORS[9]; g.fillRect(a, y0 + drums.indexOf(key) * DH, 2, DH - 1); }
    g.fillStyle = '#556'; for (let t = 0; t < W; t += 60) g.fillRect(t, 0, 1, 2);
    return { lo, hi, drums };
  }
  // 8-bit unsigned mono WAV
  function wavBytes(pcm, rate) {
    const n = pcm.length, b = new Uint8Array(44 + n), v = new DataView(b.buffer), r = Math.round(rate);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, r, true); v.setUint32(28, r, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true);
    b.set(pcm, 44);
    return b;
  }
  function sampleWav(k, recorded) {
    const [a, r] = st.P.sound.samples[k], h = D.sampleHeader(st.rom, a);
    return wavBytes(D.sampleDecode(st.rom, a), recorded ? h.hz : D.sampleRateGame(r));
  }
  // ============================================================================================ Music tab
  // Songs as a tracker (editor/tracker.js, modelled on the music editor of the Raiden Lynx editor) or a piano roll;
  // played from the cursor by the game's driver (editor/z80.js) + synthesis; edits in place (kind 'music', BRE.songLayout).
  const MUS_RF = [1, 2, 3, 4, 6, 8, 12], MUS_AHEAD = 60 * 60;
  const mus = () => st.mus || (st.mus = { song: 9, view: 'trk', mutes: new Set(), rf: 1, octave: 4, follow: true, note: null, dom: null });
  const musLayout = () => E_.songLayout(soundRom(), st.P.sound.songs[mus().song]);
  // the ROM to play: the edits, and the muted channels' note-ons turned into note-offs (their status bytes $9n -> $8n)
  function musRom() {
    const M_ = mus(); let rom = soundRom();
    if (M_.mutes.size) { rom = rom.slice(); for (const e of E_.songLayout(rom, st.P.sound.songs[M_.song]).events) if (e.kind === 'on' && e.status >= 0 && M_.mutes.has(e.ch)) rom[e.status] = 0x80 | e.ch; }
    return rom;
  }
  function renderSong(k, frames, rom) {
    const snd = new BRZ.Sound(rom || soundRom()); snd.startSong(st.P.sound.songs[k]);
    const c0 = snd.z.cyc, logs = []; for (let f = 0; f < frames; f++) logs.push(snd.runFrame());
    return BRY.render(logs, c0);
  }
  let musPlay = null;
  function musHead(t) { const d = $('musRollHead'); if (d) { d.hidden = t === null; if (t !== null) { d.style.left = t + 'px'; d.style.height = ($('musRoll') || {}).height + 'px'; } } }
  function musStop() { stopSound(); if (musPlay) cancelAnimationFrame(musPlay.raf); musPlay = null; if (st.trk) st.trk.setPlayTick(null); musHead(null); }
  function musPlayFrom(tick) {
    const M_ = mus(), m = songData(M_.song), frames = Math.max(tick + 600, Math.min(tick + MUS_AHEAD, m.ticks + 120));
    musStop(); status(tx('rendering…'));
    setTimeout(() => {
      const t0 = performance.now(), o = renderSong(M_.song, frames, musRom()), off = tick / 59.94;
      playStereo(o, off);
      musPlay = { t0: audioCtx.currentTime, off, raf: 0 };
      const loop = () => {
        if (!musPlay) return;
        if (!audioSrc) { musStop(); return; }
        const t = (musPlay.off + audioCtx.currentTime - musPlay.t0) * 59.94;
        if (st.trk) st.trk.setPlayTick(t); musHead(t);
        musPlay.raf = requestAnimationFrame(loop);
      };
      loop();
      status(tx('Song') + ' ' + M_.song + ': ' + tx('from tick') + ' ' + tick + ', ' + (o.L.length / o.rate).toFixed(0) + ' s ' + tx('rendered in') + ' ' + Math.round(performance.now() - t0) + ' ms');
    }, 10);
  }
  // edit operations for the tracker and the note panel (kind 'music': ROM address -> byte, one undo step each)
  function musSetKey(notes, keyOf) {
    const ev = musLayout().events;
    E_.batch(st.E, set => { for (const n of notes) { const k = keyOf(n); set('music', E_.musicKey(ev[n.i].data), k); if (n.off >= 0) set('music', E_.musicKey(ev[n.off].data), k); } });
  }
  // a note's length: its note off moves between the event before it and the event after it (one delta grows, the next shrinks)
  function musLenRange(n) {
    if (n.off < 0) return [n.end - n.t, n.end - n.t];
    const ev = musLayout().events, off = ev[n.off], prev = ev[n.off - 1], next = ev[n.off + 1];
    const lo = Math.max(prev.t, n.off - 1 === n.i ? n.t + 1 : prev.t, next ? next.t - 255 : 0), hi = Math.min(next ? next.t : off.t, prev.t + 255);
    return [lo - n.t, hi - n.t];
  }
  function musSetLen(n, len) {
    const ev = musLayout().events, off = ev[n.off], prev = ev[n.off - 1], shift = n.t + len - off.t;
    if (!shift) return;
    E_.batch(st.E, set => { set('music', E_.musicKey(prev.delta), prev.d + shift); set('music', E_.musicKey(off.delta), off.d - shift); });
  }
  function musSetProg(n, v) { const e = musLayout().events[n.progEv]; E_.set(st.E, 'music', E_.musicKey(e.data), v); }
  function musNote() { const M_ = mus(); return M_.note === null ? null : BRTRK.model(musLayout(), musProg0(), 1).notes.find(n => n.i === M_.note) || null; }
  const musProg0 = () => Array.from(st.rom.subarray(D.SND_DRV.prog0, D.SND_DRV.prog0 + 16));
  function openMusic(k) { mus().song = k; mus().note = null; musStop(); showTab('music'); if (st.trk) { st.trk.rebuild(null); st.trk.go(0, 0, 0); } }
  function musSide() {
    const el = $('l-music'); el.textContent = '';
    const M_ = mus(), S = st.P.sound, cls = sndClass();
    const rows = S.songs.map((a, k) => {
      const m = st.P.music.songs[k], ids = cls.map((c, n) => [n, D.soundKind(c)]).filter(([, [kd, i]]) => kd === 'music' && i === k).map(([n]) => n);
      const ed = Object.keys(st.E.edits.music).some(x => (E_.musicBytes(st.E).get(parseInt(x, 16)) || []).some(u => S.songs[u.song] === a));
      return { key: k, cls: ed ? 'ed' : '', cells: [String(k), (m.ticks / 59.94).toFixed(0) + ' s', a === S.silence ? tx('silence') : m.end === 'end' ? tx('ends') : tx('loops'), ids.join(', ') || '–'] };
    });
    el.append(listTable([['#', 'num'], [tx('length'), 'num'], ['', ''], [tx('sound ids'), '']], rows, M_.song, k => openMusic(k), 'musSongs'));
    const n = musNote(), box = h('div', { id: 'musNote', style: 'margin-top:8px' });
    el.append(box);
    if (!n) { box.append(h('div', { class: 'hint' }, tx('Click a note in the tracker or the piano roll to see and change it here.'))); return; }
    const ev = musLayout().events, on = ev[n.i], off = n.off >= 0 ? ev[n.off] : null, drum = n.ch === 9;
    const keyOpts = drum ? [[0, '— ' + tx('no drum') + ' (0)']].concat(BRTRK.DRUM_KEYS.map(k => [k, DRUM_NAMES[k] + ' (' + k + ')'])) : Array.from({ length: 128 }, (_, k) => [k, melodicKey(k)]);
    const [lo, hi] = musLenRange(n), secs = t => Math.floor(t / 59.94 / 60) + ':' + (t / 59.94 % 60).toFixed(2).padStart(5, '0');
    const prog = n.progEv >= 0 && !drum ? sel('musProg', st.P.music.instruments.map((x, i) => [i, String(i)]), n.prog, v => musSetProg(n, v)) : h('span', { class: 'hint' }, drum ? tx('drum voices') : tx('default') + ' ' + n.prog + ' (' + tx('no program change before this note') + ')');
    box.append(h('h4', null, tx('Note') + ' · ch ' + n.ch + (drum ? ' (' + tx('drums') + ')' : '')),
      h('div', { class: 'form' },
        h('label', null, tx('key')), sel('musKey', keyOpts, n.key, v => musSetKey([n], () => v)),
        h('label', null, tx('length')), h('span', null, n.off >= 0 ? num('musLen', n.end - n.t, hi, v => musSetLen(n, v), 'n5', lo) : String(n.end - n.t), ' ' + tx('ticks') + ' (' + lo + '–' + hi + ')'),
        h('label', null, tx('instrument')), h('span', null, prog, n.progEv >= 0 && !drum ? h('span', { class: 'hint' }, ' ' + tx('program change at tick') + ' ' + ev[n.progEv].t + ' (' + tx('all notes of the channel up to the next one') + ')') : ''),
        h('label', null, tx('start')), h('span', null, tx('tick') + ' ' + n.t + ' (' + secs(n.t) + ')'),
        h('label', null, tx('bytes')), h('span', { class: 'mono hint' }, 'on $' + hex(on.data, 5) + (off ? ' · off $' + hex(off.data, 5) : ' · ' + tx('no note off')) + (off ? ' · Δ $' + hex(ev[n.off - 1].delta, 5) + ', $' + hex(off.delta, 5) : ''))),
      h('div', { class: 'tools' }, h('button', { class: 'small', id: 'musNotePlay', onclick: () => musPlayFrom(Math.max(0, n.t - 30)) }, '▶ ' + tx('from here'))));
    if (!drum) { const x = st.P.music.instruments[n.prog]; if (x) box.append(instrEditor(String(n.prog), String(n.prog), x.addr, D.noteFreq(st.rom, foldKey(n.key)), 'mie')); }
  }
  function musRoll() {
    const wrap = $('musRollWrap'); if (!wrap) return;
    wrap.textContent = '';
    const info = songInfo(mus().song), cv = h('canvas', { id: 'musRoll' }), r = drawRoll(cv, info);
    cv.onclick = e => {
      const b = cv.getBoundingClientRect(), t = Math.round(e.clientX - b.left), y = e.clientY - b.top;
      const notes = BRTRK.model(musLayout(), musProg0(), 1).notes;
      let best = null, bd = 1e9;
      for (const n of notes) {
        if (t < n.t - 2 || t > n.end + 2) continue;
        const k = n.ch === 9 ? null : foldKey(n.key), yy = k === null ? (r.hi - r.lo + 1) * 3 + 6 + Math.max(0, r.drums.indexOf(n.key)) * 5 + 2 : (r.hi - k) * 3 + 2;
        const d = Math.abs(yy - y); if (d < bd) { bd = d; best = n; }
      }
      if (best && bd < 8) { mus().note = best.i; if (st.trk) st.trk.goNote(best.i); musSide(); }
    };
    wrap.append(cv, h('div', { id: 'musRollHead', hidden: true }));
  }
  TABS.music = {
    render() {
      const M_ = mus(), el = $('d-music');
      if (M_.dom !== st.E) {                 // build once per loaded ROM; edits only refresh
        el.textContent = ''; M_.dom = st.E;
        const songSel = sel('musSong', st.P.sound.songs.map((a, k) => [k, tx('Song') + ' ' + k + (a === st.P.sound.silence ? ' (' + tx('silence') + ')' : '')]), M_.song, v => openMusic(v));
        const view = (v, l) => h('button', { id: 'musV-' + v, class: M_.view === v ? 'on' : '', onclick: () => { M_.view = v; TABS.music.layoutView(); } }, l);
        const mutes = h('span', { class: 'grp', id: 'musMutes' });
        el.append(h('div', { class: 'tools', id: 'musTools' }, songSel, ' ', h('span', { class: 'grp' }, view('trk', tx('Tracker')), view('roll', tx('Piano roll')), view('ev', tx('Events'))), ' ',
          h('span', { class: 'grp' }, h('button', { id: 'musPlay', title: tx('Play from the cursor row (Space)'), onclick: () => musPlayFrom(st.trk ? st.trk.state().cur.row * st.trk.state().rf : 0) }, '▶ ' + tx('From cursor')),
            h('button', { id: 'musPlayAll', title: tx('Play from the start (Enter)'), onclick: () => musPlayFrom(0) }, '▶▶ ' + tx('From start')),
            h('button', { id: 'musStop', title: tx('Stop (Esc)'), onclick: musStop }, '■ ' + tx('Stop'))), ' ', mutes, ' ',
          h('label', { class: 'trkonly' }, tx('Octave') + ' ', sel('musOct', [1, 2, 3, 4, 5, 6, 7].map(o => [o, String(o)]), M_.octave, v => { M_.octave = v; if (st.trk) { st.trk.setOctave(v); st.trk.focus(); } })), ' ',
          h('label', { class: 'trkonly' }, h('input', { type: 'checkbox', id: 'musFollow', checked: M_.follow, onchange: e => { M_.follow = e.target.checked; if (st.trk) st.trk.setFollow(M_.follow); } }), ' ' + tx('follow')), ' ',
          h('label', { class: 'trkonly', title: tx('ticks (frames) per tracker row') }, tx('row') + ' ', sel('musRf', MUS_RF.map(r => [r, r + ' ' + tx('ticks')]), M_.rf, v => { M_.rf = v; if (st.trk) st.trk.setRf(v); })), ' ',
          h('button', { id: 'musWav', title: tx('the song from the start, with the edits and mutes, one pass'), onclick: () => { status(tx('rendering…')); setTimeout(() => download('song_' + M_.song + '.wav', wav16(renderSong(M_.song, songData(M_.song).ticks + 120, musRom())), 'audio/wav'), 10); } }, 'WAV'), ' ',
          h('span', { id: 'musInfo', class: 'hint' })),
          h('div', { class: 'hint trkonly', id: 'musKeys' }, tx('Keys: ↑↓←→ move · Z S X D C V G B H N J M / Q 2 W 3 E R… piano keys (octave F2–F7; on the drum lane Z… = the drums) · + / − note, length (one row) or instrument · Del on the drum lane: no drum · Shift+↑↓ select · Ctrl+↑↓ transpose (+Shift octave) · Ctrl+C/V copy/paste keys · Space play/stop · Enter from the start · click a channel header to mute it. Songs change in place: notes cannot be inserted or deleted; a length moves the note off between its neighbouring events.')),
          h('div', { id: 'musTrk', class: 'trkonly' }), h('div', { id: 'musRollWrap', class: 'rollonly' }), h('pre', { id: 'musEvents', class: 'mono evonly', style: 'flex:1;min-height:0;overflow:auto;background:#0c0d14;padding:4px;margin:0' }));
        st.trk = BRTRK.create($('musTrk'), {
          layout: musLayout, prog0: musProg0, setKey: musSetKey, setLen: musSetLen, lenRange: musLenRange, setProg: musSetProg, maxProg: st.P.music.instruments.length,
          play: musPlayFrom, stop: musStop, playing: () => !!musPlay, muted: ch => M_.mutes.has(ch), toggleMute: ch => { if (M_.mutes.has(ch)) M_.mutes.delete(ch); else M_.mutes.add(ch); TABS.music.mutes(); },
          select: n => { const i = n ? n.i : null; if (i !== M_.note) { M_.note = i; musSide(); } }, say: t => status(t), octave: v => { M_.octave = v; $('musOct').value = v; },
        });
        st.trk.setRf(M_.rf); st.trk.setOctave(M_.octave); st.trk.setFollow(M_.follow);
      }
      this.refresh();
    },
    refresh() {
      const M_ = mus();
      $('musSong').value = M_.song;
      const m = songData(M_.song);
      $('musInfo').textContent = (m.end === 'loop' ? tx('loops after') : m.end === 'end' ? tx('ends after') : tx('hangs the driver')) + ' ' + m.ticks + ' ' + tx('ticks') + ' (' + (m.ticks / 59.94).toFixed(1) + ' s) · ' + m.events.length + ' ' + tx('events');
      this.mutes(); this.layoutView(); musSide();
    },
    mutes() {
      const M_ = mus(), box = $('musMutes'); box.textContent = '';
      const chans = [...new Set(songData(M_.song).events.filter(e => (e[2] & 0xF0) === 0x90).map(e => e[2] & 15))].sort((a, b) => a - b);
      for (const c of chans) box.append(h('button', { class: 'mute' + (M_.mutes.has(c) ? ' on' : ''), id: 'musMute-' + c, style: 'border-color:' + CH_COLORS[c], title: tx('mute / unmute channel') + ' ' + c,
        onclick: () => { if (M_.mutes.has(c)) M_.mutes.delete(c); else M_.mutes.add(c); this.mutes(); } }, c === 9 ? 'M ' + tx('drums') : 'M' + c));
      if (st.trk) st.trk.draw();
    },
    layoutView() {
      const M_ = mus(), v = M_.view;
      for (const x of ['trk', 'roll', 'ev']) { $('musV-' + x).classList.toggle('on', v === x); document.querySelectorAll('#d-music .' + x + 'only').forEach(e => { e.style.display = v === x ? '' : 'none'; }); }
      if (v === 'roll') musRoll();
      else if (v === 'ev') {
        const S = st.P.sound, a = S.songs[M_.song], sr = soundRom();
        $('musEvents').textContent = tx('tick') + '     ' + tx('pos') + '   ' + tx('st') + '  ' + tx('event') + '\n' + songData(M_.song).events.map(([t, pos, s, x]) => String(t).padStart(6) + '  +' + hex(pos, 4) + '  ' + (sr[a + pos] & 0x80 ? hex(s) : '··') + '  ' + eventText(s, x)).join('\n');
      } else if (st.trk) st.trk.rebuild();
    },
  };
  TABS.sound = {
    render() {
      const el = $('d-sound'); el.textContent = '';
      const S = st.P.sound, cls = sndClass(), refs = soundScripts(), code = {};
      for (const [n, a] of S.code) (code[n] = code[n] || []).push(a);
      el.append(h('div', { class: 'hint' }, tx('Sound ids (SOUND n in the scripts, constant ids in the code): the class byte $1B9D4[n] chooses music (13 songs, $1BAC0; song 0 at $388DA = silence, played before every song), a sample (32 entries $1BA20 with a rate byte $1BAA0; sample 0 = cancel a pending song start) or an effect (44 entries $1BAF4, 23 bytes each for the Z80). Played by EA\'s Z80 driver ("SHayes1991"). The table is editable in place, and so are the effects and instruments below (click a row); songs are shown read-only. Verified in the game for all 76 ids.')),
        h('div', { class: 'tools' }, isEd('sound', 'class') ? h('button', { class: 'small', id: 'sndRevert', onclick: () => E_.set(st.E, 'sound', 'class', S.class.slice()) }, tx('Revert')) : null));
      const tb = h('tbody');
      cls.forEach((c, n) => {
        const [kind, i] = D.soundKind(c), ed = c !== S.class[n];
        const ks = sel('snd-k-' + n, SND_KINDS.map(k => [k, tx(k === 'none' ? 'nothing' : k === 'cancel' ? 'cancel song start' : k)]), kind, v => setRec('sound', 'class', x => { x[n] = soundByte(v, v === 'music' ? 0 : 1); }));
        const max = { music: S.songs.length, sample: S.samples.length, effect: S.effects.length }[kind];
        const is = max ? sel('snd-i-' + n, Array.from({ length: max - (kind === 'music' ? 0 : 1) }, (_, j) => { const v = kind === 'music' ? j : j + 1; return [v, String(v)]; }), Math.min(i, max - 1), v => setRec('sound', 'class', x => { x[n] = soundByte(kind, v); })) : h('span', null, '');
        const tgt = kind === 'music' ? '$' + hex(S.songs[i] || 0, 5) + (S.songs[i] === S.silence ? ' (' + tx('silence') + ')' : '')
          : kind === 'sample' ? '$' + hex((S.samples[i] || [0])[0], 5) + ' · ' + tx('rate') + ' ' + (S.samples[i] || [0, 0])[1]
          : kind === 'effect' ? '$' + hex(S.effects[i] || 0, 5) : '';
        const play = kind === 'music' && i < S.songs.length ? h('span', null, h('button', { class: 'small', style: 'margin-left:6px', title: tx('as the game plays it'), onclick: () => playSound(kind, i) }, '▶'), ' ', lnk(tx('Music'), () => openMusic(i), tx('open the song in the Music tab')))
          : kind === 'effect' && i < S.effects.length && S.effects[i] ? h('button', { class: 'small', style: 'margin-left:6px', title: tx('as the game plays it'), onclick: () => playSound(kind, i) }, '▶')
          : kind === 'sample' && S.samples[i] ? h('button', { class: 'small', style: 'margin-left:6px', title: tx('as the game plays it'), onclick: () => playPcm(D.sampleDecode(st.rom, S.samples[i][0]), D.sampleRateGame(S.samples[i][1])) }, '▶') : null;
        const users = (refs[n] || []).map(r => lnk(hex(r.module) + ':' + hex(r.addr, 4), () => openScript(r.module, r.addr)));
        const tr = h('tr', { class: (st.snd === n ? 'sel ' : '') + (ed ? 'ed' : ''), id: 'snd-row-' + n },
          h('td', { class: 'num' }, String(n)), h('td', { class: 'mono' }, '$' + hex(c)), h('td', null, ks), h('td', null, is), h('td', { class: 'mono', style: 'white-space:nowrap' }, tgt, play),
          h('td', { class: 'chips' }, users.length ? users : h('span', { class: 'hint' }, '–')),
          h('td', { class: 'mono hint' }, (code[n] || []).map(a => '$' + hex(a, 5)).join(' ')));
        tb.append(tr);
      });
      // samples: the distinct sample data of the 32 entries
      const stb = h('tbody'), byAddr = new Map();
      S.samples.forEach(([a, r], k) => { if (!byAddr.has(a)) byAddr.set(a, []); byAddr.get(a).push(k); });
      for (const [a, ks] of byAddr) {
        const hd = D.sampleHeader(st.rom, a), ents = ks.map(k => k + ' (' + tx('rate') + ' ' + S.samples[k][1] + ')');
        const k0 = ks[0], rate = D.sampleRateGame(S.samples[k0][1]), pcm = () => D.sampleDecode(st.rom, a);
        const ids = cls.map((c, n) => [n, D.soundKind(c)]).filter(([, [kd, i]]) => kd === 'sample' && ks.includes(i)).map(([n]) => n);
        stb.append(h('tr', null, h('td', { class: 'mono' }, '$' + hex(a, 5)), h('td', null, ents.join(', ')), h('td', { class: 'num' }, String(hd.hz)),
          h('td', { class: 'num' }, String(hd.n - 2)), h('td', { class: 'num' }, (2 * (hd.n - 2) / rate).toFixed(2) + ' s'), h('td', null, ids.join(', ') || '–'),
          h('td', null, h('button', { class: 'small', id: 'smpPlay-' + k0, title: tx('as the game plays it') + ' (' + Math.round(rate) + ' Hz)', onclick: () => playPcm(pcm(), rate) }, '▶ ' + Math.round(rate) + ' Hz'), ' ',
            h('button', { class: 'small', title: tx('at the rate in the sample header (recorded)'), onclick: () => playPcm(pcm(), hd.hz) }, '▶ ' + hd.hz + ' Hz'), ' ',
            h('button', { class: 'small', id: 'smpWav-' + k0, onclick: () => download('sample_' + hex(a, 5) + '.wav', sampleWav(k0), 'audio/wav') }, 'WAV'))));
      }
      // songs (Music tab) use these instruments too
      const M = st.P.music, instrUse = M.instruments.map(() => []), secs = t => (t / 59.94).toFixed(1) + ' s';
      S.songs.forEach((a, k) => { for (const [, x] of songInfo(k).chans) for (const p of x.progs) if (!instrUse[p].includes('song ' + k)) instrUse[p].push('song ' + k); });
      const fxT = h('tbody'), sr = soundRom();
      S.effects.forEach((a, k) => {
        if (!a) return;
        const ids = cls.map((c, n) => [n, D.soundKind(c)]).filter(([, [kd, i]]) => kd === 'effect' && i === k).map(([n]) => n), e = D.effectRecord(sr, a);
        const ticks = e.steps.reduce((s, x) => s + x[0], 0), k0 = S.effects.indexOf(a);
        if (e.prog < instrUse.length && !instrUse[e.prog].includes('fx ' + k)) instrUse[e.prog].push('fx ' + k);
        fxT.append(h('tr', { id: 'fx-row-' + k, class: (st.fx === k ? 'sel ' : '') + (isEd('fx', k0) ? 'ed' : ''), onclick: ev => { if (ev.target.closest('button, a, input, select')) return; st.fx = st.fx === k ? null : k; TABS.sound.render(); } },
          h('td', { class: 'num' }, String(k)), h('td', { class: 'mono' }, '$' + hex(a, 5)),
          h('td', { class: 'num' }, lnk(String(e.prog), () => { const r = $('instr-row-' + e.prog); if (r) r.scrollIntoView({ block: 'center' }); })), h('td', null, melodicKey(e.key)),
          h('td', { class: 'mono' }, e.steps.map(([n, d]) => n + '×' + (d > 0 ? '+' : '') + d).join(', ') + (e.ended ? '' : ' …')), h('td', { class: 'num' }, ticks + ' (' + secs(ticks) + ')'),
          h('td', null, ids.join(', ') || '–'),
          h('td', { style: 'white-space:nowrap' }, h('button', { class: 'small', id: 'fxPlay-' + k, onclick: () => playSound('effect', k) }, '▶'), ' ',
            h('button', { class: 'small', onclick: () => download('effect_' + k + '.wav', wav16(renderSound('effect', k, FX_SECS)), 'audio/wav') }, 'WAV'))));
        if (st.fx === k) fxT.append(h('tr', { class: 'edrow' }, h('td', { colspan: 8 }, fxEditor(k0, S.effects.map((b, j) => b === a ? j : -1).filter(j => j >= 0)))));
      });
      el.append(h('div', { class: 'hint' }, tx('The songs are in the Music tab.'), ' ', lnk(tx('Music'), () => showTab('music'))));
      el.append(h('h4', null, tx('Effects') + ' (' + fxT.children.length + ')'),
        h('div', { class: 'hint' }, tx('An effect is one note: instrument, key, then steps (ticks × change of the frequency word per tick), ended by 0. It plays on MIDI channel 14 with a voice the music cannot take. Effects are only taken while a song runs (the game keeps the silent song 0 playing); after a song that ends they wait for the next song.')),
        h('table', { class: 'list', id: 'fxTable' }, h('thead', null, h('tr', null, ['#', tx('address'), tx('instrument'), tx('key'), tx('steps'), tx('ticks'), tx('sound ids'), ''].map(t => h('th', null, t)))), fxT));
      // instruments: 48 records of YM2612 register values, + the 4 fixed drum voices
      const opCell = (p, car) => h('td', { class: 'mono', style: car ? 'color:#fff' : 'color:#99a' }, '×' + (p.mul || '½') + ' d' + p.dt + ' TL' + p.tl + ' ' + p.ar + '/' + p.d1r + '/' + p.d2r + '/' + p.rr + ' SL' + p.d1l + (p.ks ? ' KS' + p.ks : '') + (p.am ? ' AM' : ''));
      const instRow = (id, key, label, addr, freq, users) => {
        const regs = D.instrumentRegs(sr, addr), f = instrFields(regs), car = CARRIERS[f.alg];
        const tr = h('tr', { id, class: (st.instr === key ? 'sel ' : '') + (isEd('instr', key) ? 'ed' : ''), onclick: ev => { if (ev.target.closest('button, a, input, select')) return; st.instr = st.instr === key ? null : key; TABS.sound.render(); } }, h('td', null, label), h('td', { class: 'mono' }, '$' + hex(addr, 4)), h('td', { class: 'num' }, String(f.alg)), h('td', { class: 'num' }, String(f.fb)),
          ...f.ops.map((p, i) => opCell(p, car.includes(i))), h('td', null, users),
          h('td', null, h('button', { class: 'small', id: id + '-play', title: tx('one note through the synthesis'), onclick: () => playStereo(renderInstrument(regs, freq)) }, '▶')));
        return st.instr === key ? [tr, h('tr', { class: 'edrow' }, h('td', { colspan: 10 }, instrEditor(key, label, addr, freq)))] : [tr];
      };
      const instT = h('tbody');
      M.instruments.forEach((x, k) => instT.append(...instRow('instr-row-' + k, String(k), String(k), x.addr, D.noteFreq(st.rom, 60), instrUse[k].join(', ') || '–')));
      M.drums.forEach((x, k) => instT.append(...instRow('drum-row-' + k, 'd' + k, tx('drum') + ' ' + (k + 1), x.addr, x.freq,
        M.drumKeys.filter(([, v]) => v === k).map(([key]) => DRUM_NAMES[key] + ' (' + key + ')').join(', ') + (x.psg ? ' · PSG $' + hex(x.psg, 4) : ''))));
      el.append(h('h4', null, tx('Instruments') + ' (' + M.instruments.length + ' + ' + M.drums.length + ' ' + tx('drum voices') + ')'),
        h('div', { class: 'hint' }, tx('YM2612 register values per instrument ($0392 pointers, driver addresses; records 36 bytes apart, overlapping). Per operator 1-4: multiple (×), detune, total level (TL, higher = quieter), attack / decay 1 / decay 2 / release rates, sustain level, key scaling; white = carrier (heard, the music volume is added to its TL). ▶ plays C4 (drum voices: their fixed frequency) for one second. The 4 drum voices are played by channel 9 keys, three of them with a PSG volume sample.')),
        h('table', { class: 'list', id: 'instrTable' }, h('thead', null, h('tr', null, ['#', tx('address'), 'ALG', 'FB', 'op 1', 'op 2', 'op 3', 'op 4', tx('used by'), ''].map(t => h('th', null, t)))), instT));
      el.append(h('h4', null, tx('Samples') + ' (' + byAddr.size + ')'),
        h('div', { class: 'hint' }, tx('4-bit DPCM (the driver adds a delta from its table at $2C2 per nibble to an 8-bit DAC value). The game plays a sample with the rate byte of its entry, often much slower than recorded (header). Decoder and rate verified in the game.')),
        h('table', { class: 'list', id: 'smpTable' }, h('thead', null, h('tr', null, [tx('address'), tx('entries'), tx('recorded Hz'), tx('bytes'), tx('length'), tx('sound ids'), ''].map(t => h('th', null, t)))), stb),
        h('h4', null, tx('Sound ids')));
      el.append(h('table', { class: 'list', id: 'sndTable' }, h('thead', null, h('tr', null, ['id', tx('class byte'), tx('kind'), tx('entry'), tx('data'), tx('script lines (SOUND n)'), tx('code (jsr $1B900)')].map(t => h('th', null, t)))), tb));
      const s = $('snd-row-' + st.snd); if (s) s.scrollIntoView({ block: 'nearest' });
    },
  };
  TABS.save = {
    render() {
      const el = $('d-save'); el.textContent = '';
      const inp = h('input', { type: 'file', id: 'saveIn', accept: '.srm,.sav,.bin', hidden: true });
      inp.onchange = () => { if (inp.files[0]) openSave(inp.files[0]); inp.value = ''; };
      const sv = st.save;
      el.append(h('div', { class: 'tools' }, inp, h('button', { id: 'saveOpen', onclick: () => inp.click() }, tx('Open save file…')),
        sv ? h('span', null, sv.name + (sv.dirty ? ' *' : '')) : null,
        sv ? h('button', { id: 'saveWrite', class: 'primary', onclick: saveFile }, tx('Save file…')) : null));
      el.append(h('div', { class: 'hint' }, tx('The battery save of the game (.srm from an emulator or flash cart; 8 KB on the odd bytes, both forms are read and written back the same way). 3 slots = "game 2-4" of the restore screen (game 1 is always the pregenerated team from the ROM). A slot holds the 8 party records, the combat slots, the script variables ($FF96F6-$FFA0F5: position, story flags …) and 17 block checksums, which the editor fixes; the game marks a slot with wrong checksums as empty. Verified: an edited save restores in the game.')));
      if (!sv) return;
      const sl = sel('saveSlot', sv.S.slots.map((s, k) => [k, tx('game') + ' ' + (k + 2) + ' – ' + tx(BRS.STATUS_NAMES[Math.min(s.status, 3)] || '?') + (s.ok ? (s.checksumOk ? '' : ' (' + tx('checksums wrong') + ')') : s.error ? ' (' + s.error + ')' : '')]), sv.slot, v => { sv.slot = v; this.render(); });
      el.append(h('div', { class: 'tools' }, h('label', null, tx('Slot'), ' ', sl)));
      const d = sv.work[sv.slot];
      if (!d) { el.append(h('div', { class: 'hint' }, tx('This slot is empty. Save a game into it first (the editor does not create new slots).'))); return; }
      // game state
      const gs = h('div', { class: 'form' });
      for (const [a, label] of SAVE_VARS) {
        const o = BRS.varOffset(a);
        gs.append(h('label', { title: '$' + hex(a, 4) }, tx(label) + ' [' + hex(a, 4) + ']'), num('sv-' + hex(a, 4), d[o], 255, v => { d[o] = v; sv.dirty = true; this.render(); }));
      }
      const va = h('input', { type: 'text', id: 'svAddr', size: 6, placeholder: '9876' }), vv = h('span', { class: 'mono' });
      const vin = h('input', { type: 'number', id: 'svVal', min: 0, max: 255, class: 'n3' });
      const look = () => { const a = parseInt(va.value, 16), o = BRS.varOffset(a); if (o < 0 || a < 0x96F6 || a >= 0xA0F6) { vv.textContent = tx('address outside $96F6-$A0F5'); vin.disabled = true; return; } vin.disabled = false; vin.value = d[o]; vv.textContent = ''; };
      va.oninput = look;
      vin.onchange = () => { const a = parseInt(va.value, 16), o = BRS.varOffset(a), v = +vin.value; if (o >= 0 && v >= 0 && v < 256) { d[o] = v; sv.dirty = true; status('[' + hex(a, 4) + '] = ' + v, 'good'); } };
      const box = h('div', { class: 'box' }, h('h4', null, tx('Game state')), gs,
        h('div', { class: 'grp', style: 'margin-top:6px' }, h('label', null, tx('any script variable'), ' $'), va, vin, vv),
        h('div', { class: 'hint' }, tx('Script variables are the [xxxx] operands of the scripts (Scripts tab); e.g. story flags set with SAVE 1,[98A1]. Changing the map or module of a save can leave the party inside a wall: keep them consistent.')));
      // party list
      const names = []; for (let k = 0; k < 8; k++) { const r = saveRec(k); names.push([k, (k + 1) + ' ' + (F.getField(r, F.fieldByKey.name) || '(' + tx('empty slot') + ')')]); }
      el.append(h('div', { class: 'cols' }, box, h('div', null, h('h4', null, tx('Party')), sel('saveMember', names, sv.member, v => { sv.member = v; this.render(); }))));
      const holder = h('div', { id: 'd-savechar' }); el.append(holder);
      renderChar('save', sv.member, holder);
    },
  };

  // ============================================================================================ text
  const textKey = (m, off) => hex(m) + ':' + hex(off, 4);
  const READONLY_TEXT = 0x61;
  function textRefs(m, off) { return st.P.modules[m].listing.filter(r => r.ops && r.ops.some(o => o[0] === 0x80 && o[1] === off)); }
  TABS.text = {
    render() { this.list(); this.detail(); },
    refresh() { this.list(); if (document.activeElement && document.activeElement.id === 'txEdit') this.info(); else this.detail(); },
    list() {
      const el = $('l-text');
      if (!$('txMod')) {
        el.textContent = '';
        const ms = h('select', { id: 'txMod' }, opt('all', tx('all modules')), modIds().map(m => opt(m, modName(m))));
        ms.onchange = () => { st.text.m = ms.value === 'all' ? 'all' : +ms.value; this.list(); };
        const q = h('input', { type: 'search', id: 'txQ', placeholder: tx('Search text'), style: 'flex:1;min-width:80px' });
        q.oninput = () => { st.text.q = q.value; this.list(); };
        el.append(h('div', { class: 'grp', style: 'flex-wrap:nowrap' }, ms, q), h('div', { id: 'txCount', class: 'hint' }), h('div', { id: 'txList', 'data-scr': 'txList' }));
      }
      $('txMod').value = String(st.text.m); $('txQ').value = st.text.q;
      const q = st.text.q.trim().toUpperCase(), rows = [];
      let n = 0;
      for (const m of (st.text.m === 'all' ? modIds() : [st.text.m])) for (const [off] of st.P.modules[m].strings) {
        const k = textKey(m, off), s = get('text', k);
        if (q && !s.toUpperCase().includes(q) && !k.includes(q)) continue;
        n++;
        if (rows.length < 1500) rows.push({ key: k, cls: isEd('text', k) ? 'ed' : '', cells: [k, s.length > 90 ? s.slice(0, 88) + '…' : s] });
      }
      $('txCount').textContent = n + ' ' + tx('strings') + (n > rows.length ? ' (' + tx('first') + ' ' + rows.length + ' ' + tx('shown') + ')' : '');
      const box = $('txList'); box.textContent = '';
      box.append(listTable([[tx('module:offset')], [tx('text')]], rows, st.text.key, k => { st.text.key = k; this.list(); this.detail(); }));
    },
    detail() {
      const el = $('d-text'); el.textContent = '';
      const k = st.text.key;
      if (!k) { el.append(h('p', { class: 'hint' }, tx('Pick a string on the left. Strings that fit their old slot are written in place; longer ones are appended to the module and the script operands that point to them are repointed.'))); return; }
      const [ms, os] = k.split(':'), m = parseInt(ms, 16), off = parseInt(os, 16), orig = E_.base(st.E, 'text', k), ro = m === READONLY_TEXT;
      el.append(h('h3', null, tx('String') + ' ' + k, h('span', { class: 'hint' }, ' – ' + tx('module') + ' ' + modName(m))));
      el.append(h('h4', null, tx('Original')), h('div', { class: 'orig' }, orig));
      const ta = h('textarea', { id: 'txEdit', disabled: ro, spellcheck: false, rows: 5 });
      ta.value = get('text', k);
      ta.oninput = () => E_.set(st.E, 'text', k, ta.value.replace(/\n/g, ' '), 'text:' + k);
      el.append(h('h4', null, tx('Edit')), ta, h('div', { id: 'txInfo', class: 'hint' }));
      el.append(h('div', { class: 'grp', style: 'margin-top:4px' }, h('button', { id: 'txRevert', disabled: !isEd('text', k), onclick: () => E_.set(st.E, 'text', k, orig) }, tx('Revert'))));
      if (ro) el.append(h('div', { class: 'warn' }, tx('Text module 61 is truncated in the original ROM (no end code); it cannot be rebuilt, so its strings are read-only.')));
      const refs = textRefs(m, off);
      el.append(h('h4', null, tx('Referenced by') + ' (' + refs.length + ')'), h('div', { class: 'chips' }, refs.length ? refs.map(r => lnk(hex(m) + ':' + hex(r.addr, 4) + ' ' + r.name, () => openScript(m, r.addr))) : h('span', { class: 'hint' }, tx('no reached script line uses this offset (it may be part of a longer string or reached another way)'))));
      this.info();
    },
    info() {
      const k = st.text.key, el = $('txInfo'); if (!k || !el) return;
      const m = parseInt(k, 16), s = get('text', k), orig = E_.base(st.E, 'text', k);
      const parts = [h('span', { class: s.length > orig.length ? 'warn' : '' }, s.length + ' / ' + orig.length + ' ' + tx('characters (slot)'))];
      const bad = [...s].find(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) > 255);
      if (bad) parts.push(h('div', { class: 'bad' }, tx('character cannot be stored') + ': "' + bad + '"'));
      if (isEd('text', k)) {
        const L = E_.textLayout(st.E, m), mv = L.moved.find(x => x.key === k);
        if (mv) parts.push(h('div', { class: 'warn' }, tx('longer than its slot: will be appended at offset') + ' ' + hex(mv.to, 4) + ' ' + tx('and') + ' ' + mv.refs + ' ' + tx('script references repointed')));
        const mod = st.P.modules[m], tot = L.ecl.length + L.text.length;
        parts.push(h('div', null, tx('module script + text') + ': ' + tot + ' / ' + E_.LOAD_LIMIT + ' ' + tx('bytes') + ' (' + tx('original') + ' ' + (mod.ecl.length + mod.text.length) + ')'));
        for (const e of L.errors) parts.push(h('div', { class: 'bad' }, e.msg));
      }
      if (/[a-z]/.test(s)) parts.push(h('div', { class: 'hint' }, tx('Note: the game text is upper case; check lower-case letters in the game.')));
      el.textContent = ''; el.append(...parts);
      const rv = $('txRevert'); if (rv) rv.disabled = !isEd('text', k);
    },
  };
  function openText(k) { st.text.key = k; const m = parseInt(k, 16); if (st.text.m !== 'all' && st.text.m !== m) st.text.m = m; showTab('text'); scrollSel($('txList')); }

  // ============================================================================================ graphics
  const GFX_CATS = ['pictures', 'scenes', 'overland', 'party', 'creatures', 'icons'];
  // piece table $F14F2 (category 'icons'): kinds from BRD.pieceTable; palette entries = kind 'palette'
  const PAL_ICONS = () => st.P.pieces.map((e, i) => [e, i]).filter(([e]) => e.kind === 'palette').map(x => x[1]);
  const PIECE_KIND = { icon: 'icons (system palette)', palette: 'area palettes (line 2)', wall_ns: 'N/S wall art', wall_we: 'W/E wall art', floor: 'floor art', battle_a: 'battlefield art A', battle_b: 'battlefield art B' };
  // palette entry used for line 2 of piece i: 'auto' = the area palette of the art's group, else the chosen entry
  function iconPalEntry(i) { const c = st.gfx.icoPal; if (c === 'sys' || c === 'grey') return null; if (c === 'auto') { const e = st.P.pieces[i]; return e && e.kind !== 'palette' ? e.palette : null; } return +c; }
  function iconPal(i) { const j = iconPalEntry(i); if (j === null) return null; const l = G.piece(st.rom, st.P.gfx.icons[j].addr).pals[2]; return l || null; }
  function gfxPals(cat, p, i) { return G.palettes(st.P, p, cat === 'icons' && st.gfx.icoPal === 'grey' ? 'grey' : 'sys', cat === 'icons' ? iconPal(i) : null); }
  function pieceRange(kind) { const l = st.P.pieces.map((e, i) => e.kind === kind ? i : -1).filter(i => i >= 0); return l[0] + '-' + l[l.length - 1]; }
  const PAL_USE = { fight_venus: 'overland fights on Venus (combat screen mode 4, $150E0)', fight_mars: 'overland fights on Mars (combat screen mode 5, $15108)', save_screen: 'save / restore screen ($1B5E)', space_ship: 'space combat ($1737A)' };
  function palUseText(u) { const m = /^space_type(\d)$/.exec(u); return m ? tx('space combat, ship type') + ' ' + m[1] + ' ($17C2C)' : tx(PAL_USE[u] || u); }
  function openMapIso(id, v) { const k = st.P.maps.ids.indexOf(id); if (k < 0) return; st.map.k = k; st.map.view = 'iso'; st.map.ws = Math.max(0, mapWallsets(k).indexOf(v)); st.map.reg = regionSets(k).length > 1 ? 1 : 0; showTab('maps'); }
  function gfxLayout(cat, i, p) { return G.layout(st.P, cat, i, p, cat === 'icons' ? st.gfx.custom[i] : null); }
  // the tracks of an encounter picture ($51444) as text: frame × frames shown (6 per duration unit), loop / hold
  function picAnimText(a) {
    const rom = st.rom, tr = a.tracks.map((p0, j) => {
      const seen = new Map(), out = []; let p = p0;
      for (let g = 0; g < 64; g++) {
        const b = rom[p];
        if (b === 0xFF) { out.push(tx('hold')); break; }
        if (b & 0x80) { const t = p + 1 + b - 256; out.push('↻ ' + (seen.has(t) ? seen.get(t) + 1 : '?')); break; }
        seen.set(p, out.length); out.push(b + '×' + rom[p + 1] * 6); p += 2;
      }
      return (a.n ? 'T' + j + ': ' : '') + out.join(' ');
    });
    return '$' + hex(a.addr, 5) + ' · ' + (a.n ? a.n + ' ' + tx('tracks (frame 0 + the parts of each track that differ from it)') : tx('1 track')) + ' — ' + tr.join(' | ') + ' (' + tx('frame × frames') + ')';
  }
  let animTimer = 0;
  function stopAnim() { if (animTimer) { clearInterval(animTimer); animTimer = 0; } st.gfx.anim = false; }
  TABS.gfx = {
    render() { this.list(); this.detail(); },
    list() {
      const el = $('l-gfx'); el.textContent = '';
      const cs = h('select', { id: 'gfxCat' }, GFX_CATS.map(c => opt(c, tx({ pictures: 'encounter pictures (57)', scenes: 'large pictures (7)', overland: 'overland maps (2)', party: 'party sheets (12)', creatures: 'creature sheets (52)', icons: 'piece table $F14F2 (185): icons, palettes, art' }[c]), c === st.gfx.cat)));
      cs.onchange = () => { stopAnim(); st.gfx.cat = cs.value; st.gfx.i = 0; st.gfx.f = 0; this.render(); };
      const tools = h('div', { class: 'grp' }, cs);
      if (st.gfx.cat === 'icons') {
        const ps = h('select', { id: 'gfxPal', title: tx('the pieces carry no palette; lines 0/1 = system palette, line 2 = this choice') }, opt('auto', tx('line 2: area palette of the group (as in the game)'), st.gfx.icoPal === 'auto'),
          opt('sys', tx('system palette, line 2 grey'), st.gfx.icoPal === 'sys'), opt('grey', tx('grey'), st.gfx.icoPal === 'grey'),
          PAL_ICONS().map(i => opt(i, tx('line 2 = area palette') + ' ' + st.P.pieces[i].group + ' (' + tx('entry') + ' ' + i + ')', String(i) === String(st.gfx.icoPal))));
        ps.onchange = () => { st.gfx.icoPal = ps.value; st.thumbs = {}; this.render(); };
        tools.append(ps);
      }
      el.append(tools, h('div', { class: 'hint' }, st.gfx.cat === 'icons' ? tx('The piece table $F14F2: icons 0-109 use only palette lines 0/1 = the system palette (verified on the item screen); 110-134 are the 25 area palettes (line 2); 135-184 are the wall, floor and battlefield art of the 10 wall-set groups (LOADPIECES n: group n / 3), drawn with line 2 = the area palette of their group ("auto", verified in the game).') : tx('Click a picture for the large view.')));
      const grid = h('div', { id: 'gfxGrid' });
      el.append(grid);
      const list = st.P.gfx[st.gfx.cat], cat = st.gfx.cat, key = cat + ':' + st.gfx.icoPal;
      st.thumbs = st.thumbs || {};
      const cache = st.thumbs[key] || (st.thumbs[key] = {});
      st.gfxDone = false;
      const make = i => {
        const p = G.piece(st.rom, list[i].addr), lay = gfxLayout(cat, i, p);
        let c;
        if (cache[i]) c = cache[i];
        else if (!lay.frames) { c = h('canvas', { width: 16, height: 4 }); const g = c.getContext('2d'); (Object.values(p.pals)[0] || []).forEach((w, j) => { g.fillStyle = G.css(w); g.fillRect(j, 0, 1, 4); }); cache[i] = c; }
        else c = cache[i] = G.frameCanvas(p, lay, 0, gfxPals(cat, p, i));
        const sc = cat === 'pictures' || cat === 'scenes' ? 1 : cat === 'overland' ? 0.25 : 2, w = Math.min(lay.w * 8 * sc || 64, 96);
        c.style.width = w + 'px'; c.style.height = (lay.frames ? Math.round(w * lay.h / (lay.w || 1)) : 16) + 'px';
        const pk = cat === 'icons' ? st.P.pieces[i] : null;
        if (pk && (i === 0 || st.P.pieces[i - 1].kind !== pk.kind)) grid.append(h('div', { class: 'gfxSec' }, pieceRange(pk.kind) + ' · ' + tx(PIECE_KIND[pk.kind])));
        const d = h('div', { class: 'th' + (i === st.gfx.i ? ' sel' : ''), title: tx('entry') + ' ' + i + ' $' + hex(list[i].addr, 5) + (pk ? ' · ' + tx(PIECE_KIND[pk.kind]) + (pk.group !== null ? ' ' + pk.group : '') : '') }, c, String(i) + (pk && pk.kind !== 'icon' ? ' · ' + (pk.kind === 'palette' ? 'p' : 'g') + pk.group : ''));
        d.onclick = () => { stopAnim(); st.gfx.i = i; st.gfx.f = 0; grid.querySelectorAll('.th.sel').forEach(x => x.classList.remove('sel')); d.classList.add('sel'); this.detail(); };
        grid.append(d);
      };
      // build the thumbnails in slices so the page stays responsive
      let i = 0;
      const step = () => { if (st.tab !== 'gfx' || st.gfx.cat !== cat || !grid.isConnected) return; const t0 = performance.now(); while (i < list.length && performance.now() - t0 < 30) make(i++); if (i < list.length) setTimeout(step, 0); else { st.gfxDone = true; const s = grid.querySelector('.th.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); } };
      step();
    },
    detail() {
      const el = $('d-gfx'); el.textContent = '';
      const cat = st.gfx.cat, i = st.gfx.i, P = st.P, e = P.gfx[cat][i];
      if (!e) return;
      const p = G.piece(st.rom, e.addr), lay = gfxLayout(cat, i, p), pals = gfxPals(cat, p, i), pk = cat === 'icons' ? P.pieces[i] : null;
      st.gfx.f = Math.min(st.gfx.f, Math.max(0, lay.frames - 1));
      el.append(h('h3', null, tx({ pictures: 'Encounter picture', scenes: 'Large picture', overland: 'Overland map', party: 'Party sheet', creatures: 'Creature sheet', icons: pk && pk.kind !== 'icon' ? 'Piece' : 'Icon' }[cat]) + ' ' + i + (pk && pk.kind !== 'icon' ? ' · ' + tx(PIECE_KIND[pk.kind]) + ' ' + pk.group : '') + (st.P.picids[cat] ? ' · ' + tx('picture id') + ' ' + st.P.picids[cat][i] + ' ($' + hex(st.P.picids[cat][i]) + ')' : '')));
      const info = h('div', { class: 'form' },
        h('label', null, tx('address')), h('span', { class: 'mono' }, '$' + hex(e.addr, 5) + (p.error ? ' – ' + p.error : '')),
        h('label', null, tx('tiles')), h('span', null, String(p.tiles)),
        h('label', null, tx('frames')), h('span', null, lay.frames + ' × ' + lay.w + '×' + lay.h + ' ' + tx('tiles') + (lay.note ? ' (' + tx(lay.note) + ')' : '')),
        h('label', null, tx('palette')), h('span', null, Object.keys(p.pals).length ? tx('own palette, line') + ' ' + Object.keys(p.pals).join(', ') + (cat === 'pictures' ? '; ' + tx('lines 0/1 = system palette') : '') : cat === 'icons' ? (pk.palette !== null && pk.kind !== 'palette' ? tx('lines 0/1 = system palette, line 2 = area palette') + ' ' + P.pieces[pk.palette].group + ' (' + tx('entry') + ' ' + pk.palette + ')' : pk.kind === 'icon' ? tx('system palette (lines 0/1)') : '–') : tx('system palette (lines 0/1)')));
      if (cat === 'pictures') info.append(h('label', null, tx('animation')), h('span', { class: 'mono', id: 'gfxAnimInfo' }, picAnimText(P.picAnims[i])));
      if (cat === 'creatures') info.append(h('label', null, tx('entry bytes')), h('span', { class: 'mono' }, hexBytes(e.raw) + ' – ' + tx('monster id') + ' ' + e.raw[4] + ', ' + tx('anim set') + ' ' + e.raw[6]));
      el.append(info);
      if (pk && pk.kind !== 'icon') info.append(h('label', null, tx('kind')), h('span', null, tx(PIECE_KIND[pk.kind]) + ' · ' + (pk.kind === 'palette' ? tx('palette') : tx('group')) + ' ' + pk.group));
      if (cat === 'icons' && pk.kind === 'icon' && lay.frames) {
        const cw = h('input', { type: 'number', id: 'gfxW', min: 1, max: 32, value: lay.w, class: 'n3' }), ch = h('input', { type: 'number', id: 'gfxH', min: 1, max: 64, value: lay.h, class: 'n3' });
        const ap = () => { const w = +cw.value, hh = +ch.value; if (w > 0 && hh > 0) { st.gfx.custom[i] = { w, h: hh }; this.detail(); } };
        cw.onchange = ap; ch.onchange = ap;
        el.append(h('div', { class: 'grp', style: 'margin:4px 0' }, tx('frame size (tiles)'), cw, '×', ch, h('button', { class: 'small', onclick: () => { delete st.gfx.custom[i]; this.detail(); } }, tx('guess'))));
      }
      if (!lay.frames) {
        el.append(h('h4', null, tx('Palette')), swatches(Object.values(p.pals)[0] || []), h('div', { class: 'hint' }, tx('This entry holds only a palette (line 2; the exploration screen takes colours 3-15). The game loads it with $976C; the palette selector on the left applies it to the other pieces.')));
        if (pk) this.pieceUses(el, i, pk);
        return;
      }
      const sc = h('select', { id: 'gfxScale' }, [1, 2, 3, 4, 6, 8].map(v => opt(v, v + '×', v === st.gfx.scale)));
      sc.onchange = () => { st.gfx.scale = +sc.value; draw(); };
      const fr = h('input', { type: 'range', id: 'gfxFrame', min: 0, max: Math.max(0, lay.frames - 1), value: st.gfx.f, style: 'width:200px' });
      const fl = h('span', { id: 'gfxFl', class: 'mono' });
      fr.oninput = () => { st.gfx.f = +fr.value; draw(); };
      const an = h('input', { type: 'checkbox', id: 'gfxAnim', checked: st.gfx.anim });
      const pa = cat === 'pictures' ? P.picAnims[i] : null;
      an.onchange = () => {
        if (!an.checked) { stopAnim(); draw(); return; }
        st.gfx.anim = true;
        if (!pa) { animTimer = setInterval(() => { st.gfx.f = (st.gfx.f + 1) % lay.frames; draw(); }, 180); return; }
        // encounter pictures: the game's tracks ($DFF2) at 60 calls per second, composite drawn like $950E
        const ast = D.pictureAnimState(pa), t0 = performance.now(); let done = 0;
        const show = () => { G.frameCanvas(Object.assign({}, p, { map: D.pictureCompose(p.map, pa.n, ast.cur.slice()) }), { w: 11, h: 11, frames: 1 }, 0, pals, big);
          fl.textContent = ' ' + tx('tracks') + ' ' + ast.cur.join(' · '); };
        animTimer = setInterval(() => {
          if (!big.isConnected) return stopAnim();
          const due = Math.floor((performance.now() - t0) * 60 / 1000); let ch = false;
          while (done < due) { ch = D.pictureAnimStep(st.rom, ast) || ch; done++; }
          if (ch) show();
        }, 16);
      };
      el.append(h('div', { class: 'tools' }, h('label', null, tx('Zoom'), ' ', sc), h('label', null, tx('frame'), ' ', fr, fl), h('label', null, an, tx('animate')),
        h('button', { id: 'gfxPng', onclick: () => exportPng(cat, i) }, tx('Export PNG'))));
      const big = h('canvas', { id: 'gfxBig' });
      const strip = h('div', { id: 'gfxFrames' });
      if (lay.frames > 1 && lay.frames <= 40) for (let j = 0; j < lay.frames; j++) {
        const c = G.frameCanvas(p, lay, j, pals), s = cat === 'pictures' ? 0.75 : cat === 'scenes' ? 0.5 : cat === 'overland' ? 0.25 : 2; c.style.cssText = 'width:' + lay.w * 8 * s + 'px;height:' + lay.h * 8 * s + 'px'; c.title = tx('frame') + ' ' + j;
        c.onclick = () => { st.gfx.f = j; fr.value = j; draw(); }; strip.append(c);
      }
      el.append(big, strip);
      const draw = () => {
        G.frameCanvas(p, lay, st.gfx.f, pals, big);
        big.style.width = lay.w * 8 * st.gfx.scale + 'px'; big.style.height = lay.h * 8 * st.gfx.scale + 'px';
        fl.textContent = ' ' + st.gfx.f + ' / ' + (lay.frames - 1);
        strip.querySelectorAll('canvas').forEach((c, j) => c.classList.toggle('sel', j === st.gfx.f));
        if ($('gfxFrame')) $('gfxFrame').value = st.gfx.f;
      };
      draw();
      if (st.gfx.anim) { an.checked = false; stopAnim(); }
      el.append(h('h4', null, tx('Palettes')));
      pals.forEach((l, j) => el.append(h('div', { class: 'grp' }, h('span', { class: 'hint', style: 'width:5em' }, tx('line') + ' ' + j), swatches(l), h('span', { class: 'hint' }, p.pals[j] ? tx('from the piece') : j < 2 && !(cat === 'icons' && st.gfx.icoPal === 'grey') ? tx('system palette') : cat === 'icons' && iconPal(i) && j === 2 ? (st.gfx.icoPal === 'auto' ? tx('area palette of the group') : tx('chosen')) + ' (' + tx('entry') + ' ' + iconPalEntry(i) + ')' : tx('grey (unknown)')))));
      // used by
      const used = [];
      if (cat === 'creatures') P.monsters.recs.forEach((_, k) => { const f = figureOf('monsters', k); if (f && f.cat === 'creatures' && f.i === i) used.push(lnk(charName('monsters', k), () => openChar('monsters', k))); });
      if (cat === 'party') P.pregens.recs.forEach((_, k) => { const f = figureOf('pregens', k); if (f && f.cat === 'party' && f.i === i) used.push(lnk(charName('pregens', k), () => openChar('pregens', k))); });
      if (cat === 'pictures' || cat === 'scenes') { const pid = st.P.picids[cat][i]; for (const r of st.X.pictures[pid] || []) used.push(lnk((r.how || 'PICTURE') + ' ' + pid + ' @ ' + hex(r.module) + ':' + hex(r.addr, 4), () => openScript(r.module, r.addr))); }
      if (cat === 'icons') for (let b = 1; b < 0x5C; b++) { const r = itemRec(b); if (D.itemIcon(P, r).index === i) used.push(lnk(tx('item') + ' ' + hex(b) + ' ' + itemName(b), () => { st.item = b; showTab('items'); })); }
      if (pk && pk.kind !== 'icon') this.pieceUses(el, i, pk);
      else el.append(h('h4', null, tx('Used by')), h('div', { class: 'chips' }, used.length ? used : h('span', { class: 'hint' }, '–')));
      if (cat === 'overland') el.append(h('div', { class: 'hint' }, tx('Overland maps of screen mode 1 (VIEW 4,$71 Mars / $72 Venus; modules 40 and 50): one 64 x 64-tile picture each (512 x 512 pixels), loaded by $83F4 (Venus, $EF2EA) and $8400 (Mars, $9CF13). Their terrain classes come from the tile-range tables $2F9A / $2FC6.')));
      if (cat === 'pictures' || cat === 'scenes') el.append(h('div', { class: 'hint' }, tx('PICTURE n is a picture id: the game looks it up in the id list $51326 (ids >= $70: $51302; $B7B4 / $B766). All 41 ids used by PICTURE lines are in the lists. (The third value of LOADMONSTER is read and ignored by the game.)')));
    },
    // piece table entries 110-184: who selects the palette / loads the art (script lines, game code, maps)
    pieceUses(el, i, pk) {
      const P = st.P, X = st.X, sc = r => lnk(r.how + ' @ ' + hex(r.module) + ':' + hex(r.addr, 4), () => openScript(r.module, r.addr));
      if (pk.kind === 'palette') {
        const lines = X.palettes[pk.group] || [], code = P.paletteUses.filter(u => u[0] === pk.group);
        el.append(h('h4', null, tx('Selected by')));
        if (pk.group < 10) el.append(h('div', { class: 'hint' }, tx('Area palette of wall-set group') + ' ' + pk.group + ': ' + tx('LOADPIECES n with n / 3 = the group sets [9AFB]; the exploration view and indoor fights use it (verified in the game).')));
        if (lines.length) el.append(h('div', { class: 'chips' }, lines.map(sc)));
        if (code.length) el.append(h('div', { class: 'chips', id: 'gfxPalCode' }, code.map(u => h('span', { class: 'chip' }, palUseText(u[1])))));
        if (!lines.length && !code.length) el.append(h('div', { class: 'hint' }, tx('No script and no game code selects this palette (only the debug tool at $DC30 can).')));
        return;
      }
      const g = pk.group, lines = X.groups[g] || [], maps = [];
      for (const id of P.maps.ids) for (const v of X.wallsetOf[id] || []) if (Math.floor(v / 3) === g) maps.push([id, v]);
      el.append(h('h4', null, tx('Loaded with')), h('div', { class: 'chips' }, lines.length ? lines.map(sc) : h('span', { class: 'hint' }, tx('no LOADPIECES line selects this group'))));
      if (pk.kind !== 'battle_a' && pk.kind !== 'battle_b') el.append(h('h4', null, tx('Maps drawn with it')), h('div', { class: 'chips', id: 'gfxMaps' }, maps.length ? maps.map(([id, v]) => lnk(tx('map') + ' ' + hex(id) + ' (LOADPIECES ' + v + ', ' + tx('isometric') + ')', () => openMapIso(id, v))) : h('span', { class: 'hint' }, '–')));
      const note = {
        wall_ns: 'N/S walls: 8 frames; the wall-set record ($51836) maps each wall type to a frame. The tiles are shown where the cell template $D2A2 puts them (rows 0-2 of a cell block and part of row 3).',
        wall_we: 'W/E walls: 8 frames of 29 tiles, shown where the cell template $D2A2 puts them: the upper part in the cell block of the wall, the lower part (flag bit 3) in the block one row down, so the wall runs diagonally.',
        floor: 'Floor: frame 0, or frame 1 where the event byte of the cell has bit 7 set. The battle screen of indoor fights loads it too and derives two more frames from it ($15436).',
        battle_a: 'Battlefield art of indoor fights (combat screen mode 6; $15436, screen loader entry 6): 18 frames of 3 x 3 tiles. The game merges each frame tile by tile over floor frame 0 and over floor frame 1 of the same group ($15798), so the transparent parts show the floor. Line 2 = the area palette [9AFB] (verified in the game).',
        battle_b: 'Battlefield art of indoor fights (combat screen mode 6, $15436): 30 frames of 3 x 3 tiles (blocks with diagonal edges), merged over floor frames 0 and 1 of the same group ($15798). Line 2 = the area palette [9AFB] (verified in the game).' }[pk.kind];
      el.append(h('div', { class: 'hint' }, tx(note)));
    },
  };
  function swatches(l) { return h('div', { class: 'swatches' }, l.map((w, j) => h('span', { style: 'background:' + G.css(w), title: j + ': $' + hex(w, 4) }))); }
  function exportPng(cat, i) {
    const p = G.piece(st.rom, st.P.gfx[cat][i].addr), lay = gfxLayout(cat, i, p);
    const c = G.frameCanvas(p, lay, st.gfx.f, gfxPals(cat, p, i));
    c.toBlob(b => { download(cat + '_' + i + '_frame' + st.gfx.f + '.png', b, 'image/png'); status(tx('PNG exported') + ': ' + cat + ' ' + i + ' ' + tx('frame') + ' ' + st.gfx.f, 'good'); }, 'image/png');
  }
  function openGfx(cat, i) { stopAnim(); st.gfx.cat = cat; st.gfx.i = Math.min(i, st.P.gfx[cat].length - 1); st.gfx.f = 0; showTab('gfx'); if (i >= st.P.gfx[cat].length) status(tx('no entry') + ' ' + i + ' ' + tx('in this table') + ' (' + st.P.gfx[cat].length + ')', 'warn'); }

  // ============================================================================================ tables
  const CAP = 0xFFFFFFFF;
  TABS.tables = {
    render() {
      const el = $('d-tables'); el.textContent = '';
      el.append(h('h3', null, tx('XP thresholds')), h('div', { class: 'hint' }, tx('XP needed for levels 2-9 per career ("cap" = the level cannot be reached). The engineer career has no table of its own here.')));
      const xt = h('tbody');
      for (let c = 0; c < 4; c++) {
        const l = get('xp', c);
        xt.append(h('tr', { class: isEd('xp', c) ? 'ed' : '' }, h('td', null, F.CAREER_XP[c]), l.map((v, j) => {
          const i = h('input', { type: 'text', id: 'xp-' + c + '-' + j, value: v === CAP ? 'cap' : String(v), class: 'wide' });
          i.onchange = () => {
            const s = i.value.trim().toLowerCase(), nv = s === 'cap' || s === '' ? CAP : Number(s);
            if (!Number.isInteger(nv) || nv < 0 || nv > CAP) { status(tx('enter a number or "cap"'), 'bad'); i.value = v === CAP ? 'cap' : String(v); return; }
            setRec('xp', c, x => { x[j] = nv; });
          };
          return h('td', null, i);
        })));
      }
      el.append(h('table', { class: 'grid' }, h('thead', null, h('tr', null, h('th', null, tx('career')), [2, 3, 4, 5, 6, 7, 8, 9].map(l => h('th', null, tx('level') + ' ' + l)))), xt));
      el.append(h('h3', { style: 'margin-top:16px' }, tx('Stat table of the 38 base items')), h('div', { class: 'hint' }, tx('One 8-byte record per base id, shared by every item with that base. Class 0 = weapon/grenade (type = weapon type), 1 = armour (type = armour value).')));
      const tb = h('tbody'), ao = availOptions();
      for (let b = 1; b < 0x27; b++) {
        const r = get('stats', b);
        tb.append(h('tr', { class: isEd('stats', b) || isEd('avail', b) ? 'ed' : '' }, h('td', { class: 'mono' }, hex(b)), h('td', null, lnk(st.P.items[b] ? itemName(b) : '', () => { st.item = b; showTab('items'); })),
          F.STATS.map(([k], j) => h('td', null, num('sg-' + b + '-' + j, r[j], 255, v => setRec('stats', b, s => { s[j] = v; }, 'st:' + b + ':' + j)))),
          h('td', { class: 'hint' }, r[0] === 0 ? F.WEAPON_TYPES[r[1]] || '' : r[0] === 1 ? tx('armour') : ''),
          h('td', null, sel('av-' + b, ao, get('avail', b), v => E_.set(st.E, 'avail', b, v)))));
      }
      el.append(h('table', { class: 'grid' }, h('thead', null, h('tr', null, h('th', null, 'id'), h('th', null, tx('item with this id')), F.STATS.map(([k, l]) => h('th', { title: l }, k)), h('th', null, ''), h('th', null, tx('availability')))), tb));
      // combat tables
      el.append(h('h3', null, tx('Combat tables')), h('div', { class: 'hint' }, tx('Read by the game code (addresses verified): attack value ($0BB0) by career and level, hit die per level ($0B78), and per ability score the CON HP bonus ($0B7C, capped at +2 except warriors), STR damage ($7741) and to-hit ($7758), the first DEX table ($776F) and initiative ($7786). Signed values. Original quirk: the CON table has 22 entries, so CON 22 would read the next code byte (+112).')));
      const ct = h('tbody'), atk = get('combat', 'attack'), hd = get('combat', 'hitdie');
      F.CAREER_XP.forEach((c, r) => ct.append(h('tr', { class: isEd('combat', 'attack') || isEd('combat', 'hitdie') ? 'ed' : '' }, h('td', null, tx(c)),
        num('cb-hd-' + r, hd[r], 20, v => setRec('combat', 'hitdie', x => { x[r] = v; }), 'n3'),
        ...atk.slice(r * 8, r * 8 + 8).map((v, j) => h('td', null, num('cb-at-' + r + '-' + j, v, 255, nv => setRec('combat', 'attack', x => { x[r * 8 + j] = nv; }, 'cb:at:' + r + ':' + j), 'n3'))))));
      el.append(h('table', { class: 'grid', id: 'atkTable' }, h('thead', null, h('tr', null, h('th', null, tx('career')), h('th', null, tx('hit die')), [2, 3, 4, 5, 6, 7, 8, 9].map(l => h('th', null, tx('level') + ' ' + l)))), ct));
      const at = h('tbody'), rows = [['con', 'CON: HP bonus'], ['strdmg', 'STR: damage'], ['strhit', 'STR: to-hit'], ['dex', 'DEX ($776F)'], ['init', 'DEX: initiative']];
      for (const [t, label] of rows) {
        const v = get('combat', t);
        at.append(h('tr', { class: isEd('combat', t) ? 'ed' : '' }, h('td', null, tx(label)),
          ...Array.from({ length: 23 }, (_, i) => h('td', null, i < v.length ? num('cb-' + t + '-' + i, v[i], 127, nv => setRec('combat', t, x => { x[i] = nv; }, 'cb:' + t + ':' + i), 'n3', -128) : ''))));
      }
      el.append(h('div', { style: 'overflow-x:auto' }, h('table', { class: 'grid', id: 'abilTable' }, h('thead', null, h('tr', null, h('th', null, tx('score')), Array.from({ length: 23 }, (_, i) => h('th', null, String(i))))), at)));
      // word table
      el.append(h('h3', null, tx('Word table')), h('div', { class: 'hint' }, tx('393 words ($11DC4): item names are built from three of them (word 3 + word 2 + word 1), other words are UI texts. Changing a word renames every item that uses it. Shorter words are written in place; a longer one is appended and the table moves to free space (the 4 code pointers are patched). Word 0 must stay empty; \\r = line break.')));
      const wf = h('input', { type: 'text', id: 'wordFilter', placeholder: tx('Filter (name or id)'), value: st.wordFilter || '' });
      wf.oninput = () => { st.wordFilter = wf.value; keepState(() => this.render()); };
      el.append(h('div', { class: 'tools' }, wf));
      const wq = (st.wordFilter || '').toLowerCase(), wt = h('tbody'), cw = words();
      const usedBy = i => { const o = []; for (let it = 1; it < 0x5C; it++) { const r = itemRec(it); if (r[1] === i || r[2] === i || r[3] === i) o.push(it); } return o; };
      cw.forEach((w, i) => {
        if (wq && !(String(i) === wq || w.toLowerCase().includes(wq) || st.P.words[i].toLowerCase().includes(wq))) return;
        const inp = h('input', { type: 'text', id: 'word-' + i, value: w.replace(/\r/g, '\\r'), class: 'wide' + (isEd('words', i) ? ' edited' : '') });
        inp.onchange = () => E_.set(st.E, 'words', i, inp.value.replace(/\\r/g, '\r'));
        const u = usedBy(i);
        wt.append(h('tr', { class: isEd('words', i) ? 'ed' : '' }, h('td', { class: 'mono' }, String(i)), h('td', null, inp),
          h('td', null, u.length ? h('span', { class: 'chips' }, u.slice(0, 6).map(it => lnk(hex(it) + ' ' + itemName(it), () => { st.item = it; showTab('items'); })), u.length > 6 ? ' +' + (u.length - 6) : '') : '')));
      });
      el.append(h('div', { id: 'wordBox' }, h('table', { class: 'grid', id: 'wordTable' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, tx('word')), h('th', null, tx('items')))), wt)));
      // space-combat ships ($17722, 6 x 34 bytes)
      el.append(h('h3', null, tx('Space-combat ships')), h('div', { class: 'hint' }, tx('6 ship types ($17722, 34 bytes each), copied when a space fight starts (type 5 = the party\'s Maelstrom Rider). Field meanings are code-derived and not play-tested; unknown words and bytes are shown raw. Weapon mounts: weapon (255 = empty), count, second count, ammo, unknown byte.')));
      const stb = h('tbody'), wopts = [[255, '– ' + tx('empty')]].concat(F.SHIP_WEAPONS.map((w, i) => [i, i + ' ' + tx(w)]));
      for (let k = 0; k < st.P.ships.length; k++) {
        const r = get('ships', k), cells = [h('td', null, k + ' ' + tx(F.SHIP_TYPES[k]))];
        for (const f of F.SHIP) cells.push(h('td', null, num('sh-' + k + '-' + f[2], F.getField(r, f), f[1] === 2 ? 65535 : 255, v => setRec('ships', k, x => F.setField(x, f, v), 'sh:' + k + ':' + f[2]))));
        for (let w = 0; w < F.SHIP_MOUNTS; w++) {
          const o = F.SHIP_MOUNT + 5 * w, box = h('div', { class: 'grp' });
          box.append(sel('sh-' + k + '-m' + w, wopts, r[o], v => setRec('ships', k, x => { x[o] = v; })));
          for (let j = 1; j < 5; j++) box.append(num('sh-' + k + '-m' + w + '-' + j, r[o + j], 255, v => setRec('ships', k, x => { x[o + j] = v; }, 'sh:' + k + ':' + (o + j)), 'n3'));
          cells.push(h('td', null, box));
        }
        stb.append(h('tr', { class: isEd('ships', k) ? 'ed' : '' }, cells));
      }
      el.append(h('div', { style: 'overflow-x:auto' }, h('table', { class: 'grid', id: 'shipTable' }, h('thead', null, h('tr', null, h('th', null, tx('type')), F.SHIP.map(f => h('th', { title: tx(f[3]) }, f[2])),
        [0, 1, 2, 3].map(w => h('th', { title: F.SHIP_MOUNT_FIELDS.join(', ') }, tx('mount') + ' ' + w)))), stb)));
    },
  };

  // ============================================================================================ problems
  let probTimer = 0;
  function scheduleProblems() { clearTimeout(probTimer); probTimer = setTimeout(computeProblems, 150); }
  function computeProblems() {
    clearTimeout(probTimer);
    st.problems = st.E ? E_.problems(st.E) : [];
    const tab = document.querySelector('#tabs button[data-tab="problems"]');
    tab.querySelectorAll('.badge').forEach(b => b.remove());
    const errs = st.problems.filter(p => !p.original && p.level === 'error').length, warns = st.problems.filter(p => !p.original && p.level === 'warn').length;
    if (errs || warns) tab.appendChild(h('span', { class: 'badge' + (errs ? '' : ' w'), title: errs + ' ' + tx('errors') + ', ' + warns + ' ' + tx('warnings') }, String(errs || warns)));
    if (st.tab === 'problems') TABS.problems.render();
  }
  function gotoProblem(p) {
    const k = p.key;
    switch (p.kind) {
      case 'items': st.item = +k; showTab('items'); break;
      case 'stats': case 'avail': st.item = +k; showTab('items'); break;
      case 'shops': if (k !== 'all') st.shop = +k; showTab('shops'); break;
      case 'monsters': openChar('monsters', +k); break;
      case 'pregens': openChar('pregens', +k); break;
      case 'maps': st.map.k = +k; showTab('maps'); break;
      case 'battle': st.bf.row = /^\d+$/.test(k) ? +k : null; if (st.bf.area === 'indoor' && st.bf.row !== null) st.bf.area = 'mars'; showTab('battle'); break;
      case 'xp': case 'ships': case 'words': case 'combat': showTab('tables'); break;
      case 'space': showTab('space'); break;
      case 'sound': showTab('sound'); break;
      case 'overland': st.ov.i = Math.max(0, st.P.overland.findIndex(o => o.name === k)); showTab('overland'); break;
      case 'ecl': { const [mm, aa] = E_.parseEclKey(k); openScript(mm, aa); break; }
      case 'insert': { const [mm, aa] = k.split(':').map(x => parseInt(x, 16)); openScript(mm, aa || undefined); break; }
      case 'text': if (/^[0-9A-F]{2}:[0-9A-F]{4}$/.test(k)) openText(k); else { st.text.m = parseInt(k, 16); st.text.key = null; showTab('text'); } break;
      default: break;
    }
  }
  TABS.problems = {
    render() {
      const el = $('d-problems'); el.textContent = '';
      const list = st.problems, mine = list.filter(p => !p.original), orig = list.filter(p => p.original);
      const errs = mine.filter(p => p.level === 'error'), warns = mine.filter(p => p.level === 'warn');
      el.append(h('h3', null, tx('Problems')), h('div', { class: 'hint' }, errs.length + ' ' + tx('errors') + ', ' + warns.length + ' ' + tx('warnings') + ' – ' +
        tx('errors stop Save ROM (nothing is written); warnings are written but worth a look; findings that the unmodified game has too are listed apart and never block.')));
      const row = p => { const d = h('div', { class: 'pb ' + (p.original ? 'orig' : p.level) }, h('span', { class: 'sev' }, tx(p.original ? 'original' : p.level === 'error' ? 'error' : 'warning')), h('span', { class: 'hint mono', style: 'width:7em;flex:none' }, p.kind + ' ' + p.key), h('span', null, p.msg)); d.onclick = () => gotoProblem(p); return d; };
      if (st.lastBuild && !st.lastBuild.ok) el.append(h('div', { class: 'box bad' }, h('b', null, tx('Last build refused') + ':'), st.lastBuild.errors.map(e => h('div', null, e.msg))));
      else if (st.lastBuild) el.append(h('div', { class: 'box good' }, tx('Last build') + ': ' + st.lastBuild.log.join(' · ')));
      if (!mine.length) el.append(h('div', { class: 'good', style: 'margin:6px 0' }, tx('no problems with your edits')));
      const box = h('div', { id: 'pbList' }); errs.concat(warns).forEach(p => box.append(row(p))); el.append(box);
      if (orig.length) el.append(h('details', { style: 'margin-top:10px' }, h('summary', null, tx('Also in the original game') + ' (' + orig.length + ')'), orig.map(row)));
    },
  };

  // ============================================================================================ info
  // ============================================================================================ Code tab
  // Read-only 68000 disassembly of the user's ROM: editor/m68k.js (port of tools/m68k.py; capstone checks the reference),
  // symbols: editor/symbols.js + the script opcode handlers (word offsets $336E) + the vectors of the ROM header.
  const CODE_STEP = 200;
  function codeSymbols() {
    if (st.codeSyms && st.codeSymsRom === st.rom) return st.codeSyms;
    const m = new Map(), rom = st.rom;
    for (const s of BRSYM.SYMBOLS.values()) m.set(s.addr, s);
    for (const [v, name] of [[1, 'reset'], [28, 'hblank'], [30, 'vblank']]) {
      const a = D.u32(rom, 4 * v) & 0xFFFFFF;
      if (a && a < rom.length && !m.has(a)) m.set(a, { addr: a, kind: 'code', name, note: tx('vector') + ' ' + v + ' ($' + hex(4 * v, 2) + ')', via: '' });
    }
    for (let k = 0; k < st.P.opnames.length; k++) {
      const a = 0x336E + D.u16(rom, 0x336E + 2 * k), nm = st.P.opnames[k] || String(k), s = m.get(a);
      if (s && s.op) s.note += ', ' + nm;
      else if (!s) m.set(a, { addr: a, kind: 'code', name: 'op_' + nm.toLowerCase(), note: tx('script opcode handler') + ' ' + k + ': ' + nm, via: 'table', op: true });
    }
    st.codeSyms = m; st.codeSymsRom = rom; st.codeXref = null;
    return m;
  }
  // call / jump / branch sites per target (linear sweep of the whole ROM from $200; data can give false sites)
  function codeXrefs() {
    if (st.codeXref) return st.codeXref;
    const x = new Map(), rom = st.rom;
    for (let a = 0x200; a < rom.length;) { const r = BRM.dis(rom, a); const t = r[3].target; if (t !== null) { if (!x.has(t)) x.set(t, []); x.get(t).push(a); } a += r[0]; }
    return (st.codeXref = x);
  }
  function codeResolve(s) {
    s = s.trim();
    const syms = codeSymbols();
    for (const v of syms.values()) if (v.name.toLowerCase() === s.toLowerCase()) return v.addr;
    const m = /^(?:\$|0x)?([0-9a-f]{1,6})$/i.exec(s);
    if (!m) return null;
    const a = parseInt(m[1], 16);
    return a < st.rom.length ? a : null;
  }
  function openCode(a) {
    st.code = st.code || { addr: 0x200, n: CODE_STEP, hist: [], callers: false };
    if (st.tab === 'code' && st.code.addr !== a) st.code.hist.push(st.code.addr);
    st.code.addr = a & ~1; st.code.n = CODE_STEP; st.code.callers = false;
    showTab('code');
  }
  const symLabel = s => s.name + (s.kind === 'ram' ? '' : ' ($' + hex(s.addr, s.addr > 0xFFFF ? 5 : 4) + ')');
  TABS.code = {
    render() {
      const el = $('d-code'); el.textContent = '';
      st.code = st.code || { addr: 0x200, n: CODE_STEP, hist: [], callers: false };
      const C = st.code, rom = st.rom, syms = codeSymbols();
      const go = a => { if (a !== C.addr) C.hist.push(C.addr); C.addr = a & ~1; C.n = CODE_STEP; C.callers = false; TABS.code.render(); };
      const input = h('input', { id: 'codeAddr', class: 'n10', value: '$' + hex(C.addr, 5), title: tx('address (hex) or symbol name') });
      const submit = () => { const a = codeResolve(input.value); if (a === null) status(tx('unknown address or symbol') + ': ' + input.value, 'bad'); else go(a); };
      input.onkeydown = e => { if (e.key === 'Enter') submit(); };
      const list = [...syms.values()].filter(s => s.kind !== 'ram').sort((a, b) => a.addr - b.addr);
      const pick = h('select', { id: 'codeSym', onchange: e => { if (e.target.value) go(+e.target.value); } }, h('option', { value: '' }, tx('symbols') + ' (' + list.length + ')'),
        ...[['code', tx('routines')], ['data', tx('tables')]].map(([k, l]) => h('optgroup', { label: l }, ...list.filter(s => s.kind === k).map(s => h('option', { value: s.addr }, symLabel(s))))));
      el.append(h('div', { class: 'hint' }, tx('Read-only 68000 disassembly of your ROM (decoded like a 68000; checked against capstone over all opcodes and the code area). Names come from our symbol file (docs/ARCHITECTURE.md), the script opcode handlers and the vectors. Click a jump / call target to follow it; Back returns. The listing runs straight on from the address, so it shows data as instructions where the code ends.')),
        h('div', { class: 'tools' }, input, ' ', h('button', { class: 'small', id: 'codeGo', onclick: submit }, tx('Go')), ' ',
          h('button', { class: 'small', id: 'codeBack', disabled: !C.hist.length, onclick: () => { C.addr = C.hist.pop(); C.n = CODE_STEP; C.callers = false; TABS.code.render(); } }, '← ' + tx('Back')), ' ', pick, ' ',
          h('button', { class: 'small', id: 'codeCallers', onclick: () => { C.callers = !C.callers; TABS.code.render(); } }, tx('callers of') + ' $' + hex(C.addr, 5))));
      if (C.callers) {
        const sites = codeXrefs().get(C.addr) || [];
        el.append(h('div', { id: 'codeCallerList', class: 'chips', style: 'margin:4px 0' }, sites.length ? sites.map(a => {
          const r = BRM.dis(rom, a), own = [...syms.values()].filter(s => s.kind === 'code' && s.addr <= a).reduce((b, s) => !b || s.addr > b.addr ? s : b, null);
          return lnk('$' + hex(a, 5) + ' ' + r[1] + (own ? ' (' + own.name + (a > own.addr ? '+$' + (a - own.addr).toString(16) : '') + ')' : ''), () => go(a));
        }) : h('span', { class: 'hint' }, tx('no call / jump / branch to this address found'))));
      }
      const tb = h('tbody');
      let pc = C.addr;
      for (let i = 0; i < C.n && pc < rom.length; i++) {
        const [ln, mn, ops, info] = BRM.dis(rom, pc), s = syms.get(pc);
        if (s) tb.append(h('tr', { class: 'lbl' }, h('td', { colspan: 5 }, s.name + ':', h('span', { class: 'hint' }, '  ' + (s.kind === 'data' ? '[' + tx('table') + '] ' : '') + s.note))));
        const names = [];
        for (const a of (info.target !== null ? [info.target] : []).concat(info.refs)) { const t = syms.get(a); if (t && !names.includes(t.name)) names.push(t.name); }
        const opsCell = info.target !== null && info.target < rom.length ? lnk(ops, () => go(info.target), tx('go to') + ' $' + hex(info.target, 5)) : ops;
        tb.append(h('tr', { id: 'code-' + pc.toString(16), class: (pc === C.addr ? 'here ' : '') + (info.kind === 'bad' ? 'bad' : '') },
          h('td', { class: 'mono' }, hex(pc, 6)), h('td', { class: 'mono bytes' }, Array.from(rom.subarray(pc, pc + ln), b => hex(b)).join('')),
          h('td', { class: 'mono' }, mn), h('td', { class: 'mono' }, opsCell), h('td', { class: 'mono cmt' }, names.length ? '; ' + names.join(', ') : '')));
        pc += ln;
      }
      el.append(h('table', { id: 'codeList', class: 'mono' }, tb),
        h('div', { class: 'tools' }, h('button', { class: 'small', id: 'codeMore', onclick: () => { C.n += CODE_STEP; TABS.code.render(); } }, tx('more') + ' (+' + CODE_STEP + ')')));
    },
  };
  TABS.info = {
    render() {
      const el = $('d-info'); el.textContent = '';
      const rom = st.rom, P = st.P, crc = window.BRC.crc32(rom);
      const gs = D.gameChecksum(rom), gst = D.u32(rom, D.A.GAME_SUM), hs = D.headerChecksum(rom), hst = D.u16(rom, D.A.HEADER_SUM);
      const ok = (a, b) => h('span', { class: a === b ? 'good' : 'bad' }, a === b ? ' ✓' : ' ✗');
      el.append(h('h3', null, tx('ROM')), h('div', { class: 'form' },
        h('label', null, tx('file')), h('span', null, st.fileName),
        h('label', null, tx('size')), h('span', null, rom.length + ' ' + tx('bytes')),
        h('label', null, 'CRC32'), h('span', { class: 'mono' }, hex(crc, 8), crc === D.ROM_CRC ? h('span', { class: 'good' }, ' ' + tx('(known, unmodified)')) : h('span', { class: 'warn' }, ' ' + tx('(unknown)'))),
        h('label', null, tx('header title')), h('span', { class: 'mono' }, D.latin1(rom.subarray(0x150, 0x170)).trim() || D.latin1(rom.subarray(0x120, 0x140)).trim()),
        h('label', null, tx('header checksum ($18E)')), h('span', { class: 'mono' }, tx('stored') + ' ' + hex(hst, 4) + ', ' + tx('computed') + ' ' + hex(hs, 4), ok(hs, hst)),
        h('label', null, tx('game checksum ($FFFCC)')), h('span', { class: 'mono' }, tx('stored') + ' ' + hex(gst, 8) + ', ' + tx('computed') + ' ' + hex(gs, 8), ok(gs, gst)),
        h('label', null, tx('monster file')), h('span', { class: 'mono' }, '$' + hex(P.monsters.addr, 5) + ', ' + P.monsters.recs.length + ' ' + tx('records') + ', ' + Math.ceil(P.monsters.bits / 8) + ' ' + tx('bytes packed')),
        h('label', null, tx('map file')), h('span', { class: 'mono' }, '$' + hex(P.maps.addr, 5) + ', ' + P.maps.ids.length + ' ' + tx('maps') + ', ' + Math.ceil(P.maps.bits / 8) + ' ' + tx('bytes packed')),
        h('label', null, tx('pregenerated team')), h('span', { class: 'mono' }, '$' + hex(P.pregens.addr, 5) + ', ' + Math.ceil(P.pregens.bits / 8) + ' ' + tx('bytes packed')),
        h('label', null, tx('free space for moved files')), h('span', { class: 'mono' }, '$' + hex(B.FREE[0], 5) + '–$' + hex(B.FREE[1], 5) + ' (' + (B.FREE[1] - B.FREE[0]) + ' ' + tx('bytes') + ')')));
      el.append(h('h3', { style: 'margin-top:14px' }, tx('Script and text modules')), h('div', { class: 'hint' }, tx('Script (ECL) and text of a module are unpacked back to back into a buffer of $2C00 = 11264 bytes; edited modules include the appended strings.')));
      const tb = h('tbody');
      for (const m of modIds()) {
        const mod = P.modules[m], L = E_.textLayout(st.E, m), tot = L.ecl.length + L.text.length, pct = tot * 100 / E_.LOAD_LIMIT;
        const maps = Object.keys(st.X.mapModules).filter(id => st.X.mapModules[id].some(r => r.module === m)).map(id => hex(+id));
        tb.append(h('tr', { class: L.edited ? 'ed' : '' }, h('td', { class: 'mono' }, hex(m)), h('td', null, lnk(F.MODULE_NAMES[m] || '–', () => openScript(m))),
          h('td', { class: 'num' }, '$' + hex(mod.ecl_addr, 5)), h('td', { class: 'num' }, String(mod.ecl.length)), h('td', { class: 'num' }, '$' + hex(mod.text_addr, 5)), h('td', { class: 'num' }, String(L.text.length) + (mod.text_bits === null ? ' ⚠' : '')),
          h('td', { class: 'num' }, String(tot)), h('td', null, h('div', { class: 'meter' + (tot > E_.LOAD_LIMIT ? ' over' : ''), style: 'width:120px' }, h('div', { style: 'width:' + Math.min(100, pct) + '%' })), ' ' + Math.round(pct) + ' %'),
          h('td', null, maps.join(', '))));
      }
      el.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, ['id', tx('name'), tx('ECL address'), tx('ECL bytes'), tx('text address'), tx('text bytes'), tx('total'), tx('of $2C00'), tx('maps')].map((x, j) => h('th', { class: j >= 2 && j <= 6 ? 'num' : '' }, x)))), tb),
        h('div', { class: 'hint' }, '⚠ ' + tx('text module 61 has no end code in the original ROM (its last string is cut).')));
      if (st.lastBuild) el.append(h('h3', { style: 'margin-top:14px' }, tx('Last build')), h('div', { class: 'box mono' }, (st.lastBuild.ok ? st.lastBuild.log : st.lastBuild.errors.map(e => e.msg)).map(l => h('div', null, l))));
    },
  };

  // ============================================================================================ header actions
  function updateEditUi() {
    const E = st.E, n = E ? E_.count(E) : 0;
    $('btnUndo').disabled = !(E && E.undoStack.length); $('btnRedo').disabled = !(E && E.redoStack.length);
    $('saverom').disabled = !E; $('saveips').disabled = !n; $('saveproj').disabled = !n;
    $('edcount').textContent = E ? n + ' ' + tx(n === 1 ? 'edit' : 'edits') + (dirty() ? ' *' : '') : '';
    $('edcount').title = tx('number of edited records / strings; * = not saved yet');
  }
  function doUndo() { if (st.E && E_.undo(st.E)) status(tx('undone')); }
  function doRedo() { if (st.E && E_.redo(st.E)) status(tx('redone')); }
  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // the code path of Save ROM / Save IPS: build (refuses on errors), remember the result
  function buildRom() {
    const t0 = performance.now();
    const r = B.build(st.E);
    r.ms = Math.round(performance.now() - t0);
    st.lastBuild = r;
    if (!r.ok) {
      computeProblems(); showTab('problems');
      status(tx('Builder refused') + ': ' + r.errors.slice(0, 3).map(e => e.msg).join('; ') + (r.errors.length > 3 ? ' …' : ''), 'bad');
    }
    return r;
  }
  function saveRom() {
    if (!st.E) return null;
    const r = buildRom();
    if (!r.ok) return r;
    download('Buck Rogers (edited).md', r.rom);
    st.savedSnap = snap(); updateEditUi();
    status(tx('ROM written') + ' (' + E_.count(st.E) + ' ' + tx('edits') + ', ' + tx('checksums fixed') + ', readBack ok, ' + r.ms + ' ms): ' + r.log.join(' · '), 'good');
    if (st.tab === 'info' || st.tab === 'problems') TABS[st.tab].render();
    return r;
  }
  function saveIps() {
    if (!st.E) return null;
    const r = buildRom();
    if (!r.ok) return r;
    const p = B.ips(st.E.rom, r.rom);
    download('Buck Rogers (edited).ips', p);
    status(tx('IPS patch written') + ': ' + p.length + ' ' + tx('bytes'), 'good');
    return r;
  }
  function saveProject() {
    if (!st.E) return;
    download('buckrogers_project.json', JSON.stringify(E_.toProject(st.E), null, 1), 'application/json');
    st.savedSnap = snap(); updateEditUi();
    status(tx('project saved') + ': ' + E_.count(st.E) + ' ' + tx('edits'), 'good');
  }
  function loadProjectObject(obj) {
    const r = E_.loadProject(st.E, obj);
    st.savedSnap = snap(); updateEditUi();
    status(tx('project loaded') + ': ' + r.loaded + ' ' + tx('entries') + (r.skipped.length ? ' – ' + r.skipped.length + ' ' + tx('skipped') + ': ' + r.skipped.slice(0, 3).join('; ') : ''), r.skipped.length ? 'warn' : 'good');
    return r;
  }
  function readProjectFile(f) {
    const fr = new FileReader();
    fr.onload = () => { try { loadProjectObject(JSON.parse(fr.result)); } catch (err) { status(tx('project not loaded') + ': ' + err.message, 'bad'); } };
    fr.readAsText(f);
  }

  // ============================================================================================ wiring
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('btnLoad').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); };
  const wel = $('welcome');
  wel.onclick = () => $('file').click();
  wel.ondragover = e => { e.preventDefault(); wel.classList.add('drag'); };
  wel.ondragleave = () => wel.classList.remove('drag');
  wel.ondrop = e => { e.preventDefault(); e.stopPropagation(); wel.classList.remove('drag'); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); });
  $('btnUndo').onclick = doUndo; $('btnRedo').onclick = doRedo;
  $('saverom').onclick = saveRom; $('saveips').onclick = saveIps; $('saveproj').onclick = saveProject;
  $('btnproj').onclick = () => { if (st.E) $('projfile').click(); else status(tx('Load a ROM first'), 'warn'); };
  $('projfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readProjectFile(f); };
  $('btnHelp').onclick = () => window.BRHelp && window.BRHelp.toggle(undefined, st.tab);
  const setLang = l => { I.setLang(l); $('langEn').classList.toggle('on', l === 'en'); $('langDe').classList.toggle('on', l === 'de'); updateEditUi(); if (st.E) { ['itFilter', 'txMod'].forEach(id => { const e = $(id); if (e) e.closest('.pane').textContent = ''; }); showTab(st.tab); computeProblems(); } if (window.BRHelp && !$('help').hidden) window.BRHelp.render(); };
  $('langEn').onclick = () => setLang('en'); $('langDe').onclick = () => setLang('de');
  // list panel width: drag the splitter (remembered), double-click = default / wide
  {
    const sp = $('splitter'), side = $('side'), DEF = 340, KEY = 'buckrogers.sideWidth';
    const clamp = w => Math.max(220, Math.min(window.innerWidth - 400, Math.round(w)));
    const setW = (w, save) => { side.style.width = clamp(w) + 'px'; if (save) try { localStorage.setItem(KEY, String(clamp(w))); } catch (e) { /* storage off */ } };
    try { const w = +localStorage.getItem(KEY); if (w) setW(w, false); } catch (e) { /* storage off */ }
    let drag = null;
    sp.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, w: side.getBoundingClientRect().width }; sp.setPointerCapture(ev.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing'); });
    sp.addEventListener('pointermove', ev => { if (drag) setW(drag.w + (ev.clientX - drag.x), false); });
    const end = () => { if (!drag) return; drag = null; sp.classList.remove('drag'); document.body.classList.remove('resizing'); setW(side.getBoundingClientRect().width, true); };
    sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => setW(side.getBoundingClientRect().width > DEF + 20 ? DEF : Math.max(DEF, window.innerWidth * 0.45), true));
    window.addEventListener('resize', () => { if (side.style.width) side.style.width = clamp(parseFloat(side.style.width)) + 'px'; });
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'F1') { e.preventDefault(); if (window.BRHelp) window.BRHelp.toggle(undefined, st.tab); return; }
    const tag = e.target.tagName, typing = tag === 'TEXTAREA' || (tag === 'INPUT' && /^(text|search|number)$/.test(e.target.type));
    if ((e.ctrlKey || e.metaKey) && st.E) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); saveRom(); return; }
      if (!typing && k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
      if (!typing && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); return; }
    }
    if (!st.E || typing || tag === 'SELECT' || !$('help').hidden) return;
    if (st.tab === 'maps' && /^Arrow/.test(e.key)) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], s = st.map.sel;
      selectCell(Math.max(0, Math.min(15, s.x + d[0])), Math.max(0, Math.min(15, s.y + d[1])));
      e.preventDefault();
    }
  });
  window.addEventListener('beforeunload', ev => { if (dirty()) { ev.preventDefault(); ev.returnValue = ''; } });
  I.applyStatic();
  $('langEn').classList.toggle('on', I.getLang() === 'en'); $('langDe').classList.toggle('on', I.getLang() === 'de');
  status(tx('Load your ROM to start.'));
  window.BR_APP = { openMusic, musPlayFrom, musStop, musState: () => mus(), trk: () => st.trk, openCode, codeResolve, sampleWav, renderSound, renderInstrument, songInfo, wav16, openBattle, openSave, saveFile, state: st, openRom, showTab, selectCell, setWall, doUndo, doRedo, buildRom, saveRom, saveIps, saveProject, loadProjectObject, openScript, openText, openGfx, openChar, jumpTo, computeProblems, dirty };
})();
