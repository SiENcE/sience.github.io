// Sylvan Tale map editor: UI. The data model, codecs and ROM builder live in codec.js / rom.js / sylvan.js / project.js
// (pure functions, tested in node by tools/test_model.js and tools/test_project.js). This file only wires them to the page.
(function () {
  'use strict';
  const SYLLINK = window.SYLLINK || { sceneScripts: {}, codeSites: {} }, W = window.SYLW, SCR = window.SYLSCR, SND = window.SYLSND, S = window.SYL, P = window.SYLP, R = window.SYLR, K = window.SYLK, SP = window.SYLS, SPT = window.SYLSPR, TX = window.SYLT, PB = window.SYLPB, TC = window.SYLTC, TW = window.SYLTW, CD = window.SYLCODE, SYM = window.SYLSYM || { rom: {}, ram: {}, port: {} };
  const $ = id => document.getElementById(id);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]); }
    kids.flat().forEach(c => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  };
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');

  let ROM = null, MODEL = null, romName = '', edits = {}, cur = 0, tool = 'paint', brush = 1, zoom = 2, listPtr = null;
  let texts = {}, curText = 0, textFilter = '', msgUsers = null;
  let sndCache = {}, audioCtx = null, playing = null, curSnd = 0x97;
  let scrBlocks = [], scrInfo = null, curScr = 0x8000, scrFilter = '', scripts = {}, curOp = null, scrProblems = [];
  let scrBack = [], scrFwd = [], scrEditedOnly = false;   // Scripts tab: history of { scr, op } for branch / link jumps
  let stats = {};                                   // enemy-stat bytes { "bank:ADDR": value } (project.js, MODEL.statSites)
  let tweaks = {};                                  // game tweaks { id: value } (tweaks.js, MODEL.tweaks)
  let codeAt = null, codeBack = [], codeFwd = [], codeBytes = false, codeMarks = null;   // Code tab: current { bank, addr }, history
  let codeXref = null, codeQuickOpen = true;                                             // cross references (built when first needed)
  const codeEdits = () => ({ stats, tweaks });
  let art = null, sel = { kind: null, i: -1 }, undoStack = [], redoStack = [], stroke = null, drag = null, fitTimer = null, newType = 2;
  let probs = [], probStock = null, probTimer = null, probStockOpen = false, mark = null;
  const metaCache = {};
  let sideWidth = () => 380;                          // set up with the splitter below (test hook)

  // ------------------------------------------------------------------ loading
  function loadRom(bytes, name) {
    const id = R.identify(bytes);
    const msg = $('welcomemsg'); msg.textContent = '';
    if (!id.ok) { msg.textContent = 'This does not look like the Sylvan Tale ROM: ' + id.problems.join('; '); return false; }
    if (!id.known && !confirm('The CRC32 of this file (' + hex(id.crc, 8) + ') is not the known one (016E83E0, English v1.01). The editor reads fixed table addresses and may produce garbage or fail. Continue anyway?')) return false;
    try { MODEL = S.load(bytes); } catch (e) { msg.textContent = 'Could not decode this ROM: ' + e.message; return false; }
    ROM = bytes; romName = name || 'rom.gg'; stopAudio(); sndCache = {}; for (const k in colCache) delete colCache[k]; edits = {}; texts = {}; scripts = {}; stats = {}; tweaks = {}; codeAt = null; codeBack = []; codeFwd = []; codeMarks = null; codeXref = null; curOp = null; scrProblems = []; curText = 0; msgUsers = null; undoStack = []; redoStack = []; for (const k in metaCache) delete metaCache[k];
    $('welcome').style.display = 'none'; $('romname').textContent = romName + (id.known ? '' : ' (unknown CRC)');
    ['saveproj', 'saverom'].forEach(b => $(b).disabled = false);
    scrBlocks = SCR.listing(ROM); scrInfo = SCR.analyse(ROM, scrBlocks, MODEL.areas, TX.recordScript); curScr = scrBlocks[1].addr;
    wLayout = null; wThumbs = {}; wQueue = []; wFitted = false; wHover = null;
    probStock = PB.stockKeys(MODEL, { scripts: scriptView() }); mark = null;
    fillAreaSelect(); selectArea(0); buildTextPane(); buildMusicPane(); buildScriptPane(); buildTweakPane(); buildCodePane(); updateProblems();
    if (worldOn) setWorld(true);
    const tips = window.SYLHELP ? window.SYLHELP.tips() : []; if (tips.length) status('Tip: ' + tips[Math.floor(Math.random() * tips.length)] + '  (F1: help)');
    return true;
  }

  function fillAreaSelect() {
    const sel_ = $('areasel'), keep = cur; sel_.innerHTML = '';
    MODEL.areas.forEach((a, i) => {
      const changed = edits[i] && P.isChanged(P.changes(a, edits[i]));
      sel_.append(h('option', { value: i }, `${String(i).padStart(3, '0')}  ${a.width}×${a.height}  bank ${a.bank}${changed ? '  *' : ''}`));
    });
    sel_.value = keep;
  }

  const area = () => MODEL.areas[cur];
  function ed() { return edits[cur] || (edits[cur] = P.cloneEdit(area())); }
  const isDirty = () => MODEL && (Object.keys(edits).some(a => P.isChanged(P.changes(MODEL.areas[a], edits[a]))) || Object.keys(P.changedTexts(MODEL, texts)).length > 0 || Object.keys(P.changedScripts(MODEL, scripts)).length > 0 || Object.keys(P.changedStats(MODEL, stats)).length > 0 || Object.keys(P.changedTweaks(MODEL, tweaks)).length > 0);

  // ------------------------------------------------------------------ rendering
  function buildArt(a) {
    if (metaCache[a]) return metaCache[a];
    const A = MODEL.areas[a], vram = S.buildVram(MODEL, A), pal = S.buildPalette(MODEL, A).map(c => [c[0] * 17, c[1] * 17, c[2] * 17]);
    const n = A.metatiles.length >> 3, metas = [];
    const tileCache = {};
    const tile = t => tileCache[t] || (tileCache[t] = (() => {
      const o = (t * 32) & 0x3FFF, px = new Uint8Array(64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = 7 - x; px[y * 8 + x] = ((vram[o + y * 4] >> b) & 1) | (((vram[o + y * 4 + 1] >> b) & 1) << 1) | (((vram[o + y * 4 + 2] >> b) & 1) << 2) | (((vram[o + y * 4 + 3] >> b) & 1) << 3);
      }
      return px;
    })());
    for (let m = 0; m < n; m++) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 16; const ctx = cv.getContext('2d'), im = ctx.createImageData(16, 16);
      for (let q = 0; q < 4; q++) {
        const tn = A.metatiles[m * 8 + q * 2], at = A.metatiles[m * 8 + q * 2 + 1], px = tile(tn | ((at & 1) << 8)), base = at & 8 ? 16 : 0;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const sx = at & 2 ? 7 - x : x, sy = at & 4 ? 7 - y : y, c = pal[(base + px[sy * 8 + sx]) & 31], d = ((((q >> 1) * 8 + y) * 16) + (q & 1) * 8 + x) * 4;
          im.data[d] = c[0]; im.data[d + 1] = c[1]; im.data[d + 2] = c[2]; im.data[d + 3] = 255;
        }
      }
      ctx.putImageData(im, 0, 0); metas.push(cv);
    }
    return (metaCache[a] = { metas, pal, vram, spr: {} });
  }

  // Object picture: the metasprite the game itself shows for this type (table measured from the running game, editor/sprite_table.js),
  // drawn from the VRAM tiles / sprite palette of the area where it was measured (the current area if it appears there).
  function spriteFor(r) {
    const rows = SPT && SPT.SPRITES[r.type]; if (!rows || !ROM) return null;
    const key = r.type + ':' + r.p1; if (art.spr[key] !== undefined) return art.spr[key];
    const row = rows.find(x => x[0] === cur && x[1] === r.p1) || rows.find(x => x[1] === r.p1) || rows.find(x => x[0] === cur) || rows[0];
    const base = row[0] === cur ? art : buildArt(row[0]), img = SP.render(SP.parseMeta(ROM, row[2], row[3]), base.vram, base.pal, row[4]);
    let out = null;
    if (img) { const cv = document.createElement('canvas'); cv.width = img.w; cv.height = img.h; cv.getContext('2d').putImageData(new ImageData(img.rgba, img.w, img.h), 0, 0); out = { cv, ox: img.ox, oy: img.oy }; }
    return (art.spr[key] = out);
  }
  const objHit = (r, px, py) => {
    const s = $('chkspr').checked ? spriteFor(r) : null;
    if (s && px >= r.x - s.ox - 2 && px <= r.x - s.ox + s.cv.width + 2 && py >= r.y - s.oy - 2 && py <= r.y - s.oy + s.cv.height + 2) return true;
    return Math.abs(r.x - px) <= 7 && Math.abs(r.y - py) <= 7;
  };
  const typeLabel = t => K.NAMES[t] || (K.GUESS[t] ? '≈ ' + K.GUESS[t] : '');

  function drawCell(x, y) {
    const A = area(), E = ed(), ctx = $('map').getContext('2d'), m = E.cells[y * A.width + x];
    if (art.metas[m]) ctx.drawImage(art.metas[m], x * 16, y * 16);
    else { ctx.fillStyle = '#f0f'; ctx.fillRect(x * 16, y * 16, 16, 16); }
  }
  function drawMap() {
    const A = area(), cv = $('map'); cv.width = A.width * 16; cv.height = A.height * 16;
    cv.style.width = cv.width * zoom + 'px'; cv.style.height = cv.height * zoom + 'px';
    for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) drawCell(x, y);
  }

  const objColour = r => (K.isExit(r.type) ? '#6af' : '#f66');
  // one 16x16 canvas per collision class: fully solid = red, partial shapes (slopes, half blocks) = orange
  const colCache = {};
  function colCanvas(c) {
    if (colCache[c]) return colCache[c];
    const m = MODEL.collision[c], cv = document.createElement('canvas'); cv.width = cv.height = 16;
    const g = cv.getContext('2d'), im = g.createImageData(16, 16); let n = 0; m.forEach(v => { n += v; });
    for (let i = 0; i < 256; i++) if (m[i]) { const o = i * 4; im.data[o] = 255; im.data[o + 1] = n === 256 ? 40 : 150; im.data[o + 2] = 30; im.data[o + 3] = 120; }
    g.putImageData(im, 0, 0); return (colCache[c] = cv);
  }
  function drawOverlay() {
    const A = area(), E = ed(), ov = $('ov'), W = A.width * 16 * zoom, H = A.height * 16 * zoom;
    if (ov.width !== W || ov.height !== H) { ov.width = W; ov.height = H; }
    ov.style.width = W + 'px'; ov.style.height = H + 'px';
    const g = ov.getContext('2d'); g.clearRect(0, 0, W, H); g.font = '10px monospace'; g.textBaseline = 'top';
    const S16 = 16 * zoom;
    if ($('chkcol').checked) {
      g.imageSmoothingEnabled = false;
      for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) { const c = A.props[E.cells[y * A.width + x]] & 0x3F; if (c) g.drawImage(colCanvas(c), x * S16, y * S16, S16, S16); }
    }
    if ($('chkgrid').checked) { g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= A.width; x++) { g.moveTo(x * S16 + .5, 0); g.lineTo(x * S16 + .5, H); } for (let y = 0; y <= A.height; y++) { g.moveTo(0, y * S16 + .5); g.lineTo(W, y * S16 + .5); } g.stroke(); }
    if ($('chkid').checked && zoom >= 2) { g.fillStyle = 'rgba(255,255,255,.8)'; for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) g.fillText(hex(E.cells[y * A.width + x]), x * S16 + 2, y * S16 + 2); }
    if ($('chkobj').checked) {
      const recs = curRecords();
      recs.forEach((r, i) => {
        const x = r.x * zoom, y = r.y * zoom, s = sel.kind === 'obj' && sel.i === i;
        const sp = $('chkspr').checked ? spriteFor(r) : null;
        g.globalAlpha = r.pending ? 1 : .45;
        if (sp) {
          g.imageSmoothingEnabled = false; g.drawImage(sp.cv, x - sp.ox * zoom, y - sp.oy * zoom, sp.cv.width * zoom, sp.cv.height * zoom);
          g.strokeStyle = s ? '#fff' : objColour(r); g.lineWidth = s ? 2 : 1; g.strokeRect(x - sp.ox * zoom - 1, y - sp.oy * zoom - 1, sp.cv.width * zoom + 2, sp.cv.height * zoom + 2);
          g.fillStyle = s ? '#fff' : objColour(r); g.fillRect(x - 1, y - 1, 3, 3);
          g.fillText(hex(r.type), x - sp.ox * zoom, y - sp.oy * zoom - 11);
        } else {
          g.strokeStyle = s ? '#fff' : objColour(r); g.lineWidth = s ? 3 : 2; g.strokeRect(x - 5, y - 5, 10, 10);
          g.fillStyle = s ? '#fff' : objColour(r); g.fillText(hex(r.type) + (K.isExit(r.type) ? '→' + r.p2 + '.' + r.p3 : ''), x + 7, y - 5);
        }
        g.globalAlpha = 1;
      });
    }
    if ($('chkent').checked) {
      E.entries.forEach((e, i) => {
        const x = e.x * zoom, y = e.y * zoom, s = sel.kind === 'ent' && sel.i === i;
        g.strokeStyle = s ? '#fff' : '#4f4'; g.lineWidth = s ? 3 : 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke();
        const dx = { 1: [0, -1], 2: [0, 1], 4: [-1, 0], 8: [1, 0] }[e.dir]; if (dx) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx[0] * 12, y + dx[1] * 12); g.stroke(); }
        g.fillStyle = s ? '#fff' : '#4f4'; g.fillText('E' + i, x + 8, y + 4);
      });
    }
    if (mark && mark.area === cur) { g.strokeStyle = '#fd3'; g.lineWidth = 2; g.setLineDash([4, 3]); g.strokeRect(mark.x * S16 - 2, mark.y * S16 - 2, S16 + 4, S16 + 4); g.setLineDash([]); }
  }

  function drawPalette() {
    const cv = $('palette'), n = art.metas.length, cols = 8, cell = 36;
    cv.width = cols * cell; cv.height = Math.ceil(n / cols) * cell;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#10111a'; g.fillRect(0, 0, cv.width, cv.height);
    art.metas.forEach((m, i) => {
      const x = (i % cols) * cell, y = Math.floor(i / cols) * cell; g.drawImage(m, x + 2, y + 2, 32, 32);
      if (i === brush) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, 34, 34); }
    });
    const A = area(), pb = A.props[brush] === undefined ? 0 : A.props[brush], solid = MODEL.collision[pb & 0x3F].reduce((s, v) => s + v, 0);
    $('brushinfo').textContent = `Brush: metatile $${hex(brush)}  (collision class $${hex(pb)}: ${solid === 0 ? 'open' : solid === 256 ? 'solid' : solid + '/256 px solid'}),  ${n} metatiles in this area`;
  }

  // ------------------------------------------------------------------ area switching
  function selectArea(n, keepSel, noCenter) {
    if (mark && mark.area !== n) mark = null;
    cur = n; art = buildArt(n); ed();
    const A = area(); listPtr = A.objectMain; if (!keepSel) sel = { kind: null, i: -1 };
    if (brush >= art.metas.length) brush = 0;
    $('areasel').value = n; drawMap(); drawOverlay(); drawPalette(); buildObjPane(); buildEntPane(); buildInfoPane(); updateFit(); updateButtons();
    status(`Area ${n}: ${A.width}×${A.height} metatiles (${A.width * 16}×${A.height * 16} px), bank ${A.bank}`);
    if (worldOn) { if (!noCenter) worldCenter(n); drawWorld(); }
  }

  const curRecords = () => ed().lists[listPtr] || ed().lists[area().objectMain];
  function updateButtons() { $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; document.title = (isDirty() ? '* ' : '') + 'Sylvan Tale map editor'; }
  function status(t) { $('status').textContent = t; }

  // ------------------------------------------------------------------ undo / redo
  function pushUndo(entry) { entry.area = cur; undoStack.push(entry); if (undoStack.length > 500) undoStack.shift(); redoStack = []; afterChange(); }
  function doUndo(from, to) {
    const e = from.pop(); if (!e) return;
    if (e.area !== cur) selectArea(e.area);
    (to === redoStack ? e.undo : e.redo)(); to.push(e); afterChange(true);
  }
  function afterChange(refresh) {
    if (refresh) { drawMap(); }
    if (MODEL) { delete wThumbs[cur]; if (worldOn) { computeWorld(false); drawWorld(); } }
    drawOverlay(); buildObjPane(); buildEntPane(); buildTextPane(); buildInfoPane(); buildMusicPane(); buildScriptPane(); buildTweakPane(); scheduleFit(); scheduleProblems(); updateButtons(); fillAreaSelect(); $('areasel').value = cur;
  }
  // the area's song (one byte of the table at bank 1 $76FC); undoable like every other edit
  function setMusic(v) {
    const E = ed(), before = E.music, a = cur; if (v === before) return;
    E.music = v;
    pushUndo({ undo: () => { edits[a].music = before; }, redo: () => { edits[a].music = v; } });
  }

  // ------------------------------------------------------------------ map editing
  function setCells(list) {            // list of [index, newValue]; returns the undo record
    const E = ed(), A = area(), old = list.map(([i]) => [i, E.cells[i]]);
    list.forEach(([i, v]) => { E.cells[i] = v; drawCell(i % A.width, (i / A.width) | 0); });
    return old;
  }
  function floodFill(x, y, v) {
    const A = area(), E = ed(), w = A.width, from = E.cells[y * w + x]; if (from === v) return [];
    const out = [], seen = new Uint8Array(E.cells.length), q = [[x, y]]; seen[y * w + x] = 1;
    while (q.length) {
      const [cx, cy] = q.pop(); out.push([cy * w + cx, v]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= A.height) continue;
        const i = ny * w + nx; if (!seen[i] && E.cells[i] === from) { seen[i] = 1; q.push([nx, ny]); }
      }
    }
    return out;
  }

  const mapPx = ev => { const r = $('ov').getBoundingClientRect(); return [(ev.clientX - r.left) / zoom, (ev.clientY - r.top) / zoom]; };
  // Everything under the pointer. Entries often sit right on top of exits, so: the item that is already selected keeps priority
  // (so it can be dragged), otherwise objects win, and Alt-click prefers hero entries.
  function hit(px, py, preferEntry) {
    const all = [];
    if ($('chkobj').checked) { const rs = curRecords(); for (let i = rs.length - 1; i >= 0; i--) if (objHit(rs[i], px, py)) all.push({ kind: 'obj', i }); }
    if ($('chkent').checked) { const es = ed().entries; for (let i = es.length - 1; i >= 0; i--) if (Math.abs(es[i].x - px) <= 8 && Math.abs(es[i].y - py) <= 8) all.push({ kind: 'ent', i }); }
    if (!all.length) return null;
    const cur_ = all.find(t => t.kind === sel.kind && t.i === sel.i);
    if (cur_ && !preferEntry) return cur_;
    return all.find(t => t.kind === (preferEntry ? 'ent' : 'obj')) || all[0];
  }
  function target(sk) { return sk.kind === 'obj' ? curRecords()[sk.i] : ed().entries[sk.i]; }

  function onDown(ev) {
    if (!MODEL) return;
    const [px, py] = mapPx(ev), A = area(), cx = Math.floor(px / 16), cy = Math.floor(py / 16);
    const inMap = cx >= 0 && cy >= 0 && cx < A.width && cy < A.height;
    if (mark) { mark = null; drawOverlay(); }
    if (ev.button === 2 && inMap) { brush = ed().cells[cy * A.width + cx]; drawPalette(); return; }
    if (tool === 'paint' && inMap) { stroke = { old: new Map() }; paintAt(cx, cy); }
    else if (tool === 'fill' && inMap) { const list = floodFill(cx, cy, brush); if (list.length) { const old = setCells(list); pushUndo(cellUndo(old, list)); } }
    else if (tool === 'pick' && inMap) { brush = ed().cells[cy * A.width + cx]; drawPalette(); }
    else if (tool === 'move') {
      const t = hit(px, py, ev.altKey);
      sel = t || { kind: null, i: -1 };
      if (t) { const r = target(t); drag = { sk: t, before: { ...r }, dx: px - r.x, dy: py - r.y }; showTab(t.kind === 'obj' ? 'p-obj' : 'p-ent'); }
      drawOverlay(); buildObjPane(); buildEntPane();
    } else if (tool === 'add') addObject(Math.round(px), Math.round(py));
  }
  function paintAt(cx, cy) {
    const A = area(), E = ed(), i = cy * A.width + cx;
    if (cx < 0 || cy < 0 || cx >= A.width || cy >= A.height || E.cells[i] === brush) return;
    if (!stroke.old.has(i)) stroke.old.set(i, E.cells[i]);
    E.cells[i] = brush; drawCell(cx, cy);
  }
  const cellUndo = (old, list) => ({
    undo() { old.forEach(([i, v]) => ed().cells[i] = v); },
    redo() { list.forEach(([i, v]) => ed().cells[i] = v); },
  });
  function onMove(ev) {
    if (worldOn) return;
    if (!MODEL) return;
    const [px, py] = mapPx(ev), A = area(), cx = Math.floor(px / 16), cy = Math.floor(py / 16);
    if (cx >= 0 && cy >= 0 && cx < A.width && cy < A.height) status(`cell (${cx},${cy}) = $${hex(ed().cells[cy * A.width + cx])}   pixel (${Math.round(px)},${Math.round(py)})`);
    if (stroke && tool === 'paint') paintAt(cx, cy);
    if (drag) {
      const r = target(drag.sk); let nx = Math.round(px - drag.dx), ny = Math.round(py - drag.dy);
      if (ev.shiftKey) { nx = Math.round(nx / 8) * 8; ny = Math.round(ny / 8) * 8; }
      r.x = Math.max(0, Math.min(A.width * 16, nx)); r.y = Math.max(0, Math.min(A.height * 16, ny)); drawOverlay();
    }
  }
  function onUp() {
    if (stroke) {
      const E = ed(), old = [...stroke.old.entries()], now = old.map(([i]) => [i, E.cells[i]]);
      stroke = null; if (old.length) pushUndo(cellUndo(old, now));
    }
    if (drag) {
      const sk = drag.sk, r = target(sk), before = drag.before, after = { ...r }; drag = null;
      if (before.x !== after.x || before.y !== after.y) pushUndo(recUndo(sk, before, after)); else drawOverlay();
      buildObjPane(); buildEntPane();
    }
  }
  const recUndo = (sk, before, after) => ({ undo() { Object.assign(target(sk), before); }, redo() { Object.assign(target(sk), after); } });

  // ------------------------------------------------------------------ objects
  function addObject(x, y) {
    const rs = curRecords(); if (rs.length >= S.MAX_OBJECTS) { status(`An area can hold at most ${S.MAX_OBJECTS} objects.`); return; }
    const r = { pending: true, type: newType, ...P.defaultParams(MODEL, newType), x, y }; rs.push(r); const i = rs.length - 1, lp = listPtr;
    sel = { kind: 'obj', i };
    pushUndo({ undo() { ed().lists[lp].pop(); sel = { kind: null, i: -1 }; }, redo() { ed().lists[lp].push({ ...r }); sel = { kind: 'obj', i }; } });
    showTab('p-obj');
  }
  function deleteSelected() {
    if (sel.kind !== 'obj') return; const rs = curRecords(), i = sel.i, r = rs[i], lp = listPtr;
    if (rs.length <= 1) { status('A list must keep at least one record (make it "inactive" instead).'); return; }
    rs.splice(i, 1); sel = { kind: null, i: -1 };
    pushUndo({ undo() { ed().lists[lp].splice(i, 0, { ...r }); }, redo() { ed().lists[lp].splice(i, 1); sel = { kind: null, i: -1 }; } });
  }
  function duplicateSelected() {
    if (sel.kind !== 'obj') return; const rs = curRecords(); if (rs.length >= S.MAX_OBJECTS) return;
    const r = { ...rs[sel.i], x: rs[sel.i].x + 8, y: rs[sel.i].y + 8 }, lp = listPtr; rs.push(r); sel = { kind: 'obj', i: rs.length - 1 };
    pushUndo({ undo() { ed().lists[lp].pop(); sel = { kind: null, i: -1 }; }, redo() { ed().lists[lp].push({ ...r }); } });
  }
  function setField(sk, field, value) {
    const r = target(sk), before = { ...r }; if (r[field] === value) return; r[field] = value; pushUndo(recUndo(sk, before, { ...r }));
  }

  const num = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
  function numField(label, value, max, onchange) {
    return h('div', { class: 'fld' }, h('label', {}, label), h('input', { type: 'number', min: 0, max, value, onchange: e => onchange(num(e.target.value, max)) }));
  }

  function buildObjPane() {
    const p = $('p-obj'); if (!MODEL) return; p.innerHTML = '';
    const A = area(), rs = curRecords(), lists = Object.keys(A.objectLists);
    if (lists.length > 1) {
      p.append(h('div', { class: 'fld' }, h('label', {}, 'Object list'), h('select', { onchange: e => { listPtr = +e.target.value; sel = { kind: null, i: -1 }; drawOverlay(); buildObjPane(); } },
        lists.map(k => { const l = A.objectLists[k], c = Object.values(A.objectLists).find(o => o.conds.some(cc => cc.ptr === +k)), cond = c ? c.conds.find(cc => cc.ptr === +k) : null;
          return h('option', { value: k, selected: +k === listPtr }, (+k === A.objectMain ? 'default' : 'when $' + hex(cond.flag, 4) + ' & $' + hex(cond.mask)) + ` (${l.records.length})`); }))));
      p.append(h('div', { class: 'hint' }, 'Alternate lists replace the default one when an event flag is set; each is edited separately.'));
    }
    if (A.objectLists[listPtr].shared) p.append(h('div', { class: 'hint' }, 'This list is shared with another area; saving gives this area its own copy.'));
    const tb = h('tbody'); rs.forEach((r, i) => tb.append(h('tr', { class: sel.kind === 'obj' && sel.i === i ? 'sel' : '', onclick: () => { sel = { kind: 'obj', i }; drawOverlay(); buildObjPane(); } },
      h('td', {}, i), h('td', {}, thumb(r)), h('td', {}, hex(r.type) + (r.pending ? '' : ' ○')), h('td', {}, typeLabel(r.type)), h('td', { class: 'stat' }, statText(r.type)), h('td', {}, `${r.p1},${r.p2},${r.p3}`), h('td', {}, `${r.x},${r.y}`))));
    p.append(h('table', {}, h('thead', {}, h('tr', {}, ['#', '', 'type', 'name', 'hp/dmg', 'p1,p2,p3', 'x,y'].map(t => h('th', { title: t === 'hp/dmg' ? 'health / contact damage, from the type\'s code (edited values included)' : '' }, t)))), tb));
    p.append(h('div', { class: 'fld' }, h('button', { onclick: () => { tool = 'add'; syncToolButtons(); status('Click the map to place a new object.'); } }, 'Add…'),
      h('button', { disabled: sel.kind !== 'obj', onclick: duplicateSelected }, 'Duplicate'), h('button', { disabled: sel.kind !== 'obj', onclick: deleteSelected }, 'Delete'),
      h('span', { class: 'hint' }, `${rs.length}/${S.MAX_OBJECTS}`)));
    p.append(h('div', { class: 'fld' }, h('label', {}, 'New object type'), typeSelect(newType, v => { newType = v; buildObjPane(); })));
    p.append(gallery());
    if (!(sel.kind === 'obj' && rs[sel.i])) p.append(typeBlock(newType));
    if (sel.kind === 'obj' && rs[sel.i]) {
      const r = rs[sel.i], sk = { kind: 'obj', i: sel.i };
      p.append(h('h4', {}, `Object ${sel.i}`));
      p.append(h('div', { class: 'fld' }, h('label', {}, 'Type'), typeSelect(r.type, v => setField(sk, 'type', v))));
      p.append(typeBlock(r.type));
      p.append(h('div', { class: 'fld' }, h('label', {}, 'Active'), h('input', { type: 'checkbox', checked: r.pending ? 'checked' : false, onchange: e => setField(sk, 'pending', e.target.checked) }), h('span', { class: 'hint' }, 'inactive records never spawn')));
      if (K.isExit(r.type)) {
        const dest = MODEL.areas[r.p2];
        p.append(h('div', { class: 'fld' }, h('label', {}, 'Leads to area'), h('select', { onchange: e => { setField(sk, 'p2', +e.target.value); setField(sk, 'p3', 0); } },
          MODEL.areas.map((a, i) => h('option', { value: i, selected: i === r.p2 }, `${i}  (${a.width}×${a.height})`)))));
        p.append(h('div', { class: 'fld' }, h('label', {}, 'Arrives at entry'), h('select', { onchange: e => setField(sk, 'p3', +e.target.value) },
          (dest ? dest.entries : []).map(en => h('option', { value: en.id, selected: en.id === r.p3 }, `E${en.id} (${en.x},${en.y})`))), h('button', { onclick: () => selectArea(r.p2) }, 'Go')));
        p.append(numField('p1 (exit value)', r.p1, 255, v => setField(sk, 'p1', v)));
      } else {
        p.append(numField('p1', r.p1, 255, v => setField(sk, 'p1', v)), numField('p2', r.p2, 255, v => setField(sk, 'p2', v)), numField('p3', r.p3, 255, v => setField(sk, 'p3', v)));
        p.append(h('div', { class: 'hint' }, 'The meaning of p1-p3 for this type is not known yet.'));
      }
      p.append(numField('X (pixels)', r.x, 65535, v => setField(sk, 'x', v)), numField('Y (pixels)', r.y, 65535, v => setField(sk, 'y', v)));
      const sc = TX.recordScript(r, ROM);
      if (sc) {
        p.append(h('h4', {}, `Says (script $${hex(sc, 4)}) `, h('a', { href: '#', onclick: ev => { ev.preventDefault(); openScript(sc); } }, 'open script')));
        TX.scriptMessages(ROM, sc).slice(0, 8).forEach(id => p.append(h('div', { class: 'hint' }, h('a', { href: '#', onclick: ev => { ev.preventDefault(); curText = id; buildTextPane(); showTab('p-text'); } }, `message ${id}`), ': ' + firstLine(id).slice(0, 70))));
      }
    }
  }
  function thumb(r) {
    const sp = spriteFor(r); if (!sp) return '';
    const k = Math.min(1, 28 / Math.max(sp.cv.width, sp.cv.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sp.cv.width * k)); c.height = Math.max(1, Math.round(sp.cv.height * k));
    c.getContext('2d').drawImage(sp.cv, 0, 0, c.width, c.height); return c;
  }
  // ---- object types from the code (editor/typecode.js): first state, health / contact damage (editable), swings to kill
  // SwingPower ($C0AB): 2 in the stock game, set once by the new-game init; the Tweaks tab can change it
  const tweakVal = id => (tweaks[id] !== undefined ? tweaks[id] : MODEL.tweaks[id] && MODEL.tweaks[id].stock);
  const swingPower = () => tweakVal('swingPower') || 2;
  const statVal = site => (stats[site.key] !== undefined ? stats[site.key] : site.value);
  const typeSites = t => Object.values(MODEL.statSites).filter(s => s.types.includes(t));
  // "health/contact" of a type as the game will have it (edited bytes included); '' for types without either
  function statText(t) {
    const ti = MODEL.typeInfo[t]; if (!ti || ti.null) return '';
    const own = typeSites(t).filter(s => !s.child), hs = own.find(s => s.field === 'health'), cs = own.find(s => s.field === 'contact');
    if (!hs && !cs) return ti.children.length ? '–/' + typeSites(t).filter(s => s.child && s.field === 'contact').map(statVal).join(',') : '';
    return (hs ? statVal(hs) : '–') + '/' + (cs ? statVal(cs) : '–');
  }
  const symAt = (bank, addr) => SYM.rom[bank + ':' + hex(addr, 4)];
  function setStat(key, v) {
    const before = stats[key]; if ((before !== undefined ? before : MODEL.statSites[key].value) === v) return;
    const apply = x => { if (x === undefined || x === MODEL.statSites[key].value) delete stats[key]; else stats[key] = x; };
    apply(v);
    pushUndo({ undo: () => apply(before), redo: () => apply(v) });
  }
  function typeBlock(t) {
    const box = h('div', { class: 'typeinfo', id: 'typeinfo' }), ti = MODEL.typeInfo[t];
    box.append(h('h4', {}, `Type $${hex(t)} ${typeLabel(t)}: from the code`));
    if (!ti || ti.null) { box.append(h('div', { class: 'hint' }, 'No handler (the type table points at the empty handler $186D): the object does nothing.')); return box; }
    const name = symAt(ti.bank, ti.addr);
    box.append(h('div', { class: 'hint' }, `First state: bank ${ti.bank} $${hex(ti.addr, 4)}` + (name ? ` (${name})` : '') + ` · ${ti.states} state${ti.states === 1 ? '' : 's'} reachable` +
      (ti.word & 0x8000 ? ' · overlay bank (type word bit 15) ' : ' '), h('a', { href: '#', class: 'codelink', onclick: ev => { ev.preventDefault(); openCode(ti.bank, ti.addr); } }, 'code')));
    const sites = typeSites(t), own = sites.filter(s => !s.child), sm = TC.summary(ti, swingPower());
    if (!sites.length) { box.append(h('div', { class: 'hint' }, ti.health.length || ti.contact.length ? 'Health / contact damage are computed at run time (not a constant in the code).' : 'No health / logic object: its code sets neither health (+$22) nor contact damage (+$26).')); return box; }
    const row = s => statRow(s, { type: t, healthRead: sm.healthRead });
    own.forEach(s => box.append(row(s)));
    if (!own.some(s => s.field === 'health')) box.append(h('div', { class: 'hint' }, sm.healthRead ? 'Health is never set: it starts at 0, so the first hit kills it.' : 'No health: the sword does not kill it.'));
    const kids = sites.filter(s => s.child);
    if (kids.length) { box.append(h('div', { class: 'hint' }, 'Child objects it spawns (shots, parts) set their own values:')); kids.forEach(s => box.append(row(s))); }
    box.append(h('div', { class: 'hint' }, `Readers: health ${ti.reads.health.join(', ') || '–'} · contact ${ti.reads.contact.join(', ') || '–'}. Patched in place (the instruction's immediate byte).`));
    return box;
  }
  // one editable stat byte: number field + notes (swings to kill, stock value, unread / unknown readers, sharing, child state, direct damage)
  function statRow(s, ctx) {
    const v = statVal(s), changed = stats[s.key] !== undefined, f = s.field === 'health' ? 'Health' : s.via === 'call' ? 'Contact damage (direct)' : 'Contact damage';
    const el = numField(s.child ? `${f} (child)` : f, v, 255, x => setStat(s.key, x));
    el.classList.add('statfld'); el.dataset.site = s.key; el.querySelector('input').dataset.site = s.key;
    const notes = [];
    if (s.field === 'health' && (ctx.healthRead || s.read)) { const n = TC.swings(v, swingPower()); notes.push(`${n} swing${n === 1 ? '' : 's'} to kill`); }
    if (changed) notes.push(`stock ${s.value}`);
    if (s.read === false) notes.push('never read by the code');
    if (s.read === null) notes.push('reader not found statically');
    const others = s.types.filter(x => x !== ctx.type).map(x => '$' + hex(x)).concat(s.presets.filter(u => !(u[0] === ctx.area && u[1] === ctx.slot)).map(u => `area ${u[0]}.${u[1]}`));
    if (others.length) notes.push('shared with ' + others.join(', '));
    if (s.via === 'call') notes.push('ld a,n before ContactHurtHero');
    if (s.child) notes.push(`state $${hex(s.child, 4)}`);
    el.append(h('span', { class: 'hint' + (changed ? ' chg' : '') }, notes.join(' · ')));
    return el;
  }
  // jump target of the Problems tab for a scene object (boss): its row in the Info tab (field marked)
  function showPreset(area, site) {
    if (worldOn) setWorld(false);
    if (cur !== area) selectArea(area);
    buildInfoPane(); showTab('p-info');
    const f = site && document.querySelector(`#p-info .statfld[data-site="${site}"]`); if (f) { f.classList.add('flash'); f.scrollIntoView({ block: 'nearest' }); }
  }
  // jump target of the Problems tab: the type's block in the Objects tab (field marked)
  function showType(t, site) {
    if (worldOn) setWorld(false);
    newType = t; sel = { kind: null, i: -1 }; drawOverlay(); buildObjPane(); showTab('p-obj');
    const f = site && document.querySelector(`#typeinfo .statfld[data-site="${site}"]`); if (f) { f.classList.add('flash'); f.scrollIntoView({ block: 'nearest' }); }
  }

  // ------------------------------------------------------------------ Code tab (editor/code.js): read-only disassembly of the user's ROM, static flow
  const symName = (bank, addr) => { const n = SYM.rom[bank + ':' + hex(addr, 4)]; return n ? n.replace(/\?$/, '') : null; };
  function marksFor() {                                  // ROM offset -> what the editor can change there (enemy stats, tweaks)
    if (codeMarks) return codeMarks;
    const m = {};
    Object.values(MODEL.statSites).forEach(s => { m[s.offset] = { text: `${s.field === 'health' ? 'health' : 'contact damage'} of ${S.statOwner(s)}`, go: () => (s.types.length ? showType(s.types[0], s.key) : showPreset(s.presets[0][0], s.key)) }; });
    TW.TWEAKS.forEach(t => { const st = MODEL.tweaks[t.id]; if (st.ok) st.sites.forEach(x => { for (let k = 0; k < x.size; k++) m[x.offset + k] = { text: 'tweak: ' + t.label, go: () => showTweak(t.id) }; }); });
    return (codeMarks = m);
  }
  // the routine that holds a code byte: the nearest name at or before it (up to $100 back) whose static flow reaches it; else the byte itself
  function routineOf(bank, addr) {
    for (let a = addr; a >= Math.max(bank ? 0x4000 : 0, addr - 0x100); a--) {
      if (!symName(bank, a)) continue;
      if (CD.listing(ROM, bank, a, { limit: 400 }).rows.some(r => !r.gap && r.addr <= addr && addr < r.addr + r.bytes.length)) return { bank, addr: a };
    }
    return { bank, addr };
  }
  function openCode(bank, addr, noHistory, focus) {
    if (worldOn) setWorld(false);
    if (codeAt && !noHistory && !(codeAt.bank === bank && codeAt.addr === addr)) { codeBack.push(codeAt); codeFwd = []; }
    codeAt = { bank, addr, focus: focus === undefined ? null : focus }; buildCodePane(); showTab('p-code');
  }
  function codeNav(dir) {                                 // -1 back, +1 forward
    const from = dir < 0 ? codeBack : codeFwd, to = dir < 0 ? codeFwd : codeBack; if (!from.length) return;
    to.push(codeAt); const t = from.pop(); openCode(t.bank, t.addr, true, t.focus);
  }
  function codeGo(text) {
    const t = CD.parseTarget(text, SYM, codeAt ? codeAt.bank || 1 : 1, MODEL.typeInfo);
    if (!t) { status(`Code: "${text}" is not an address (bank:addr, $addr) or a known name`); return; }
    openCode(t.bank, t.addr);
  }
  function buildCodePane() {
    const p = $('p-code'); if (!p || !MODEL) return; p.innerHTML = '';
    const head = h('div', { class: 'head' }), body = h('div', { class: 'body' });
    p.append(head, body);
    const names = Object.keys(SYM.rom).map(k => SYM.rom[k].replace(/\?$/, '')).concat(MODEL.typeInfo.filter(t => !t.null).map(t => 'type_' + hex(t.type)));
    const inp = h('input', { type: 'text', id: 'codego', list: 'codenames', placeholder: 'name, bank:addr or $addr', onkeydown: e => { if (e.key === 'Enter') codeGo(e.target.value); } });
    head.append(h('div', { class: 'fld' }, h('button', { class: 'navbtn', disabled: !codeBack.length, title: 'back (Alt+←)', onclick: () => codeNav(-1) }, '◀'),
      h('button', { class: 'navbtn', disabled: !codeFwd.length, title: 'forward (Alt+→)', onclick: () => codeNav(1) }, '▶'),
      inp, h('datalist', { id: 'codenames' }, names.map(n => h('option', { value: n }))), h('button', { onclick: () => codeGo(inp.value) }, 'Go'),
      h('label', { class: 'hint' }, h('input', { type: 'checkbox', checked: codeBytes ? 'checked' : false, onchange: e => { codeBytes = e.target.checked; buildCodePane(); } }), 'bytes')));
    const quick = (title, list) => h('div', { class: 'hint codequick' }, title + ': ', list.filter(n => CD.addrOf(SYM, n)).map(n => [h('a', { href: '#', onclick: ev => { ev.preventDefault(); const a = CD.addrOf(SYM, n); openCode(a.bank, a.addr); } }, n), ' ']).flat());
    const det = h('details', { open: codeQuickOpen ? 'open' : false, ontoggle: () => { codeQuickOpen = det.open; } }, h('summary', {}, 'Quick links'),
      quick('Script VM', ['ScriptRun', 'ScriptNextOp', 'OpMsg', 'OpHero', 'OpIf', 'OpWarp', 'OpHeal', 'OpLifeUp']),
      quick('Hero', ['HeroStand', 'HeroStandLoop', 'HeroStartWalk', 'HeroWalk', 'HeroStartDash', 'HeroAction', 'HeroSwing2', 'HeroCharge', 'HeroHurt']),
      quick('Combat', ['MonsterFrame', 'MonsterHitReaction', 'MonsterContact', 'SwingHit', 'ContactHurtHero', 'MaybeDropItem', 'Random']),
      h('div', { class: 'fld' }, h('label', {}, 'Object type'), h('select', { onchange: e => { const t = MODEL.typeInfo[+e.target.value]; if (t && !t.null) openCode(t.bank, t.addr); } },
        h('option', { value: -1 }, '(first state of a type)'), MODEL.typeInfo.filter(t => !t.null).map(t => h('option', { value: t.type }, `$${hex(t.type)} ${typeLabel(t.type)}  ${t.bank}:$${hex(t.addr, 4)}`)))));
    head.append(det);
    if (!codeAt) { body.append(h('div', { class: 'hint' }, 'Read-only disassembly of your ROM (static flow from the chosen routine; calls are links). Names come from tools/disasm_symbols.txt. Highlighted bytes are what the editor can change (click: go there). Alt+← / Alt+→: back / forward.')); return; }
    const L = CD.listing(ROM, codeAt.bank, codeAt.addr, { sym: SYM, types: MODEL.typeInfo, marks: marksFor() });
    const nm = symName(codeAt.bank, codeAt.addr) || (CD.typeLabels(MODEL.typeInfo)[codeAt.bank + ':' + hex(codeAt.addr, 4)]) || '';
    head.append(h('h4', { id: 'codetitle' }, `bank ${codeAt.bank} $${hex(codeAt.addr, 4)} ${nm}`));
    // who refers to this address (calls, tail jumps, state pointers), grouped by the routine they are in
    if (!codeXref) codeXref = CD.xrefs(ROM, SYM, MODEL.typeInfo);
    const refs = codeXref.get(codeAt.bank + ':' + hex(codeAt.addr, 4)) || [];
    const xr = h('div', { class: 'hint xref', id: 'codexref' });
    if (!refs.length) xr.append('No static references found (reached through a table, a pointer in data, or a task word).');
    else {
      xr.append(`Referenced by ${refs.length}: `);
      const kindTxt = { call: 'call', jump: 'jp', state: 'state' };
      refs.slice().sort((a, b) => a.bank - b.bank || a.at - b.at).slice(0, 60).forEach(r => {
        const rn = symName(r.root.bank, r.root.addr) || CD.typeLabels(MODEL.typeInfo)[r.root.bank + ':' + hex(r.root.addr, 4)] || `${r.root.bank}:$${hex(r.root.addr, 4)}`;
        xr.append(h('a', { href: '#', title: `${kindTxt[r.kind]} at bank ${r.bank} $${hex(r.at, 4)}` + (r.guess ? ' (bank 0 code calling $4000+: the main task\'s bank, assumed bank 1)' : ''), onclick: ev => { ev.preventDefault(); openCode(r.root.bank, r.root.addr, false, r.at); } }, `${rn}${r.kind === 'state' ? ' (state)' : ''} @${hex(r.at, 4)}`));
      });
      if (refs.length > 60) xr.append(`… +${refs.length - 60}`);
    }
    head.append(xr);
    const tb = h('tbody');
    L.rows.forEach(r => {
      if (r.gap) { tb.append(h('tr', { class: 'gap' }, h('td', { colspan: 5 }, `… $${hex(r.from, 4)}-$${hex(r.to - 1, 4)} not on this path`))); return; }
      const cell = h('td', { class: 'i' }); let k = 0;
      r.text.split('{}').forEach((part, i) => { cell.append(part); if (i < r.ops.length) { const o = r.ops[k++], txt = o.label || SYLZ_plain(o.kind, o.value);
        cell.append(o.link ? h('a', { href: '#', title: `bank ${o.link.bank} $${hex(o.link.addr, 4)}` + (o.link.guess ? ' (bank 0 code: $4000+ is the main task\'s bank, bank 1 in the field)' : ''), onclick: ev => { ev.preventDefault(); openCode(o.link.bank, o.link.addr); } }, txt) : txt); } });
      const tr = h('tr', { id: 'cop-' + r.addr, class: (r.mark ? 'mark ' : '') + (r.end ? 'end ' : '') + (r.addr === codeAt.addr ? 'entry ' : '') + (r.addr === codeAt.focus ? 'focus' : '') }, h('td', { class: 'l' }, r.labels.join(' ')), h('td', { class: 'a' }, hex(r.addr, 4)),
        codeBytes ? h('td', { class: 'b' }, r.bytes.map(v => hex(v)).join(' ')) : h('td', { class: 'b' }), cell, h('td', { class: 'm' }, r.mark ? '← ' + r.mark.text : ''));
      if (r.mark) { tr.title = 'editable: ' + r.mark.text + ' (click)'; tr.onclick = ev => { if (ev.target.tagName !== 'A') r.mark.go(); }; }
      tb.append(tr);
    });
    body.append(h('table', { class: 'code' }, tb));
    if (L.truncated) body.append(h('div', { class: 'hint' }, 'Listing cut at 800 instructions.'));
    const fr = body.querySelector(codeAt.focus !== null ? 'tr.focus' : 'tr.entry');
    if (fr && (codeAt.focus !== null || L.rows[0].addr !== codeAt.addr)) setTimeout(() => fr.scrollIntoView({ block: 'center' }), 0);
  }
  const SYLZ_plain = (k, v) => window.SYLZ.plain(k, v);

  // ------------------------------------------------------------------ game tweaks (editor/tweaks.js): verified code constants, patched in place
  function setTweak(id, v) {
    const before = tweaks[id], stock = MODEL.tweaks[id].stock; if (TW.same(before !== undefined ? before : stock, v)) return;
    const apply = x => { if (x === undefined || TW.same(x, stock)) delete tweaks[id]; else tweaks[id] = Array.isArray(x) ? x.slice() : x; };
    apply(v);
    pushUndo({ undo: () => apply(before), redo: () => apply(v) });
  }
  function showTweak(id) {
    if (worldOn) setWorld(false);
    buildTweakPane(); showTab('p-tweak');
    const r = document.querySelector(`#p-tweak .tw[data-id="${id}"]`); if (r) { r.classList.add('flash'); r.scrollIntoView({ block: 'nearest' }); }
  }
  function buildTweakPane() {
    const p = $('p-tweak'); if (!p || !MODEL) return; p.innerHTML = '';
    p.append(h('div', { class: 'hint' }, 'Constants of the game\'s code, checked against your ROM (an unexpected instruction or value disables the tweak) and patched in place. ' +
      'Undoable, saved in the project as "tweaks". Verified in the game: tools/scripts/verify_tweaks_patched_run.sh.'));
    let group = null;
    TW.TWEAKS.forEach(t => {
      if (t.group !== group) { group = t.group; p.append(h('h4', {}, group)); }
      const st = MODEL.tweaks[t.id], v = tweakVal(t.id), changed = tweaks[t.id] !== undefined, row = h('div', { class: 'tw' + (changed ? ' chg' : ''), 'data-id': t.id });
      if (!st.ok) { row.append(h('div', { class: 'fld' }, h('label', {}, t.label), h('span', { class: 'hint bad' }, 'not available: ' + st.reason))); p.append(row); return; }
      const input = (val, attrs, onchange) => h('input', Object.assign({ type: 'number', value: val, 'data-tw': t.id, onchange: e => onchange(e.target.value) }, attrs));
      let ctl, note = '';
      if (t.unit === 'speed') {
        ctl = input((v / 256).toFixed(4).replace(/0+$/, '').replace(/\.$/, ''), { step: 1 / 16, min: t.min / 256, max: t.max / 256 }, x => { const n = Math.round(Number(x) * 256); if (Number.isFinite(n)) setTweak(t.id, Math.max(t.min, Math.min(t.max, n))); else buildTweakPane(); });
        note = `px/tick ($${hex(v, 4)}, 8.8; a game tick = 2 video frames)`;
      } else if (t.unit === 'mask') {
        ctl = h('select', { 'data-tw': t.id, onchange: e => setTweak(t.id, +e.target.value) }, TW.MASKS.map(m => h('option', { value: m, selected: m === v }, m === 0 ? 'every kill' : `1 kill in ${m + 1}`)));
      } else if (t.unit === 'table') {
        const tb = h('tbody'), odds = TW.dropOdds(tweakVal('dropChance'), v), cuts = [v[1], v[3], v[5], v[7], 256];
        let lo = 0;
        for (let k = 0; k < 5; k++) {
          const hi = Math.max(lo, cuts[k]), share = ((hi - lo) / 256 * 100).toFixed(1), kk = k;
          tb.append(h('tr', {}, h('td', {}, k < 4 ? `random < ` : 'otherwise'),
            h('td', {}, k < 4 ? input(v[2 * k + 1], { min: 0, max: 255, 'data-row': k, class: 'cut' }, x => { const n = Math.max(0, Math.min(255, Math.floor(Number(x)))); const nv = v.slice(); nv[2 * kk + 1] = Number.isFinite(n) ? n : v[2 * kk + 1]; setTweak(t.id, nv); }) : ''),
            h('td', {}, h('select', { 'data-row': k, class: 'kind', onchange: e => { const nv = v.slice(); nv[2 * kk] = +e.target.value; setTweak(t.id, nv); } },
              Object.keys(TW.DROP_KINDS).map(Number).map(c => h('option', { value: c, selected: c === v[2 * k] }, `$${hex(c)} ${TW.DROP_KINDS[c]}`)))),
            h('td', { class: 'hint' }, `${share} % of drops`)));
          lo = hi;
        }
        ctl = h('table', { class: 'droptab' }, tb);
        note = 'per kill: ' + odds.map(o => `$${hex(o.kind)} ${(o.p * 100).toFixed(1)} %`).join(', ');
      } else {
        ctl = input(v, { min: t.min, max: t.max, step: 1 }, x => { const n = Math.floor(Number(x)); if (Number.isFinite(n)) setTweak(t.id, Math.max(t.min, Math.min(t.max, n))); else buildTweakPane(); });
        note = t.unit === 'ticks' ? `game ticks (${2 * v} video frames)` : '';
        if (t.id === 'swingPower') note = `a swing deals ${2 * v}, the charged attack ${4 * v}`;
      }
      const stockTxt = Array.isArray(st.stock) ? '' : t.unit === 'speed' ? `stock ${st.stock / 256}` : t.unit === 'mask' ? `stock 1 in ${st.stock + 1}` : `stock ${st.stock}`;
      row.append(h('div', { class: 'fld' }, h('label', {}, t.label), t.unit === 'table' ? '' : ctl, h('span', { class: 'hint' + (changed ? ' chg' : '') }, [note, changed ? stockTxt : ''].filter(Boolean).join(' · '))));
      if (t.unit === 'table') row.append(ctl);
      if (changed) row.append(h('button', { class: 'small', onclick: () => setTweak(t.id, Array.isArray(st.stock) ? st.stock.slice() : st.stock) }, 'stock value'));
      row.append(h('div', { class: 'hint where' }, t.where, ' ', h('a', { href: '#', class: 'codelink', onclick: ev => { ev.preventDefault(); const r = routineOf(t.sites[0].bank, t.sites[0].addr); openCode(r.bank, r.addr); } }, 'code')));
      p.append(row);
    });
  }

  // pictures of the object types that have one (click = use as the new object type)
  function gallery() {
    const box = h('div', { class: 'gal' });
    if (!SPT) return box;
    Object.keys(SPT.SPRITES).map(Number).sort((a, b) => a - b).forEach(t => {
      const sp = spriteFor({ type: t, p1: SPT.SPRITES[t][0][1] }); if (!sp) return;
      const k = Math.min(1, 30 / Math.max(sp.cv.width, sp.cv.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sp.cv.width * k)); c.height = Math.max(1, Math.round(sp.cv.height * k));
      c.getContext('2d').drawImage(sp.cv, 0, 0, c.width, c.height);
      const st = statText(t);
      box.append(h('div', { class: 'cell' + (t === newType ? ' on' : ''), 'data-type': t, title: `$${hex(t)} ${typeLabel(t)}` + (st ? `\nhealth / contact damage ${st}` : ''), onclick: () => { newType = t; sel = { kind: null, i: -1 }; drawOverlay(); buildObjPane(); status(`New object type: $${hex(t)} ${typeLabel(t)} - use "Add object" and click the map.`); } }, c, st ? h('span', { class: 'st' }, st) : ''));
    });
    return box;
  }
  function typeSelect(value, onchange) {
    return h('select', { onchange: e => onchange(+e.target.value) }, MODEL.types.map(t => {
      const used = !t.null || t.type === value;
      const st = statText(t.type);
      return used ? h('option', { value: t.type, selected: t.type === value }, `$${hex(t.type)}  ${typeLabel(t.type)}${t.null ? '  (unused)' : '  [' + t.space + ']'}${st ? '  ' + st : ''}`) : null;
    }).filter(Boolean));
  }

  // ------------------------------------------------------------------ dialogue text
  // Messages (bank 7), their preview in the game's own font, who shows them (event scripts, NPC / sign objects). docs/TEXT.md
  const textOf = id => texts[id] !== undefined ? texts[id] : MODEL.text.messages[id].text;
  const firstLine = id => textOf(id).replace(/\{banner:([^}]*)\}/g, '$1').replace(/\{[^}]*\}/g, '').split('\n').map(x => x.trim()).filter(Boolean).join(' / ') || '(empty)';
  function computeUsers() {                      // message id -> [{ script, area, list, index, record }]; scripts started by a record (NPCs, signs, pickups)
    const users = {}; MODEL.text.messages.forEach(m => { users[m.id] = []; });
    MODEL.areas.forEach((A, ai) => Object.keys(A.objectLists).forEach(lp => A.objectLists[lp].records.forEach((r, ri) => {
      const sc = TX.recordScript(r, ROM); if (!sc) return;
      TX.scriptMessages(ROM, sc).forEach(id => { if (users[id]) users[id].push({ script: sc, area: ai, list: +lp, index: ri, record: r }); });
    })));
    const blocks = TX.scriptBlocks(ROM);          // scripts that no record in the object lists is known to start
    blocks.forEach(b => b.messages.forEach(id => { if (users[id] && !users[id].some(u => u.script === b.addr)) users[id].push({ script: b.addr }); }));
    return users;
  }
  const glyphCache = {};
  function glyphCanvas(code, colour) {
    const k = code + ':' + colour; if (glyphCache[k]) return glyphCache[k];
    const rows = TX.glyphRows(ROM, code), cv = document.createElement('canvas'); cv.width = cv.height = 8; const g = cv.getContext('2d'), im = g.createImageData(8, 8);
    const pal = [[238, 238, 255], [255, 200, 90], [120, 230, 120], [140, 170, 255]], c = pal[colour] || pal[0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((rows[y] >> (7 - x)) & 1) { const d = (y * 8 + x) * 4; im.data[d] = c[0]; im.data[d + 1] = c[1]; im.data[d + 2] = c[2]; im.data[d + 3] = 255; }
    g.putImageData(im, 0, 0); return (glyphCache[k] = cv);
  }
  // text colour: the {color:nn} mask nn = 0x11 * colour index (default $44); index 7 = narrator
  const colourOf = mask => ({ 0x44: 0, 0x77: 3, 0xBB: 1, 0xDD: 2, 0x55: 0 })[mask] || 0;
  function previewBoxes(bytes) {
    const wrap = h('div', {});
    TX.pages(bytes).forEach(pg => {
      const cv = document.createElement('canvas'); cv.className = 'box'; cv.width = TX.BOX.cols * 8; cv.height = TX.BOX.lines * 10 + 2; cv.style.width = cv.width * 1.5 + 'px';
      const g = cv.getContext('2d'); pg.slice(0, 4).forEach((line, y) => line.forEach((c, x) => g.drawImage(glyphCanvas(c.code, colourOf(c.color)), x * 8, y * 10 + 1)));
      wrap.append(cv);
    });
    return wrap;
  }
  function setText(id, value, quiet) {
    const before = texts[id]; if (before === value) return;
    if (value === MODEL.text.messages[id].text) delete texts[id]; else texts[id] = value;
    const after = texts[id];
    if (!quiet) pushUndo({ undo() { if (before === undefined) delete texts[id]; else texts[id] = before; curText = id; }, redo() { if (after === undefined) delete texts[id]; else texts[id] = after; curText = id; } });
  }
  function textInfo(id) {
    let bytes = null, err = '';
    try { bytes = TX.encode(textOf(id)); } catch (e) { err = e.message; }
    return { bytes, err };
  }
  function buildTextPane() {
    const p = $('p-text'); if (!MODEL) return; p.innerHTML = '';
    if (!msgUsers) msgUsers = computeUsers();
    const nEdited = Object.keys(P.changedTexts(MODEL, texts)).length, m = MODEL.text.messages[curText];
    p.append(h('div', { class: 'hint' }, `${m ? MODEL.text.messages.length : 0} messages in bank 7. ${nEdited ? nEdited + ' edited. ' : ''}A message that grows beyond its old space moves into free space (${TX.freeBytes(MODEL)} bytes in total; shorter messages free their tail), the story scripts cannot be changed.`));
    const filter = h('input', { type: 'text', placeholder: 'filter text or id…', value: textFilter, oninput: e => { textFilter = e.target.value; fillList(); } });
    p.append(h('div', { class: 'fld' }, h('label', {}, 'Messages'), filter));
    const listBox = h('div', { class: 'msglist' }); p.append(listBox);
    function fillList() {
      const f = textFilter.toLowerCase(), tb = h('tbody');
      MODEL.text.messages.forEach(mm => {
        const t = firstLine(mm.id); if (f && !(String(mm.id) === f || t.toLowerCase().includes(f))) return;
        tb.append(h('tr', { class: mm.id === curText ? 'sel' : '', onclick: () => { curText = mm.id; buildTextPane(); } }, h('td', { class: texts[mm.id] !== undefined ? 'mod' : '' }, mm.id + (texts[mm.id] !== undefined ? '*' : '')), h('td', {}, t)));
      });
      listBox.innerHTML = ''; listBox.append(h('table', {}, tb));
    }
    fillList();
    if (!m) return;
    const id = curText, info = h('div', { class: 'hint' }), prev = h('div', {}), probs = h('div', { class: 'bad' });
    const refresh = () => {
      const { bytes, err } = textInfo(id), mm = MODEL.text.messages[id];
      if (bytes) {
        const grow = bytes.length + 1 - mm.len;
        info.textContent = `pointer $${hex(mm.ptr, 4)}, ${bytes.length + 1} bytes (was ${mm.len})` + (grow > 0 ? `, ${grow} more: needs free space` : '');
        prev.innerHTML = ''; prev.append(previewBoxes(bytes)); probs.textContent = TX.lineStats(bytes).join('; ');
      } else { info.textContent = ''; probs.textContent = err; }
    };
    const ta = h('textarea', { spellcheck: 'false', value: textOf(id) });
    ta.value = textOf(id);
    ta.addEventListener('input', () => { setText(id, ta.value, true); refresh(); fillList(); updateButtons(); scheduleProblems(); });
    let startVal = textOf(id);
    ta.addEventListener('focus', () => { startVal = textOf(id); });
    ta.addEventListener('change', () => { const now = ta.value; if (now === startVal) return; const keep = texts[id]; // undo entry for the whole edit
      const before = startVal === MODEL.text.messages[id].text ? undefined : startVal, after = keep;
      pushUndo({ undo() { if (before === undefined) delete texts[id]; else texts[id] = before; curText = id; }, redo() { if (after === undefined) delete texts[id]; else texts[id] = after; curText = id; } }); });
    p.append(h('h4', {}, `Message ${id}`), ta, prev, probs, info);
    p.append(h('div', { class: 'fld' }, h('button', { onclick: () => { setText(id, MODEL.text.messages[id].text); }, disabled: texts[id] === undefined }, 'Revert this message'),
      h('span', { class: 'hint' }, 'codes: {wait} page break, {color:77}, {speed:00}, {sfx:CD}, {choice}, {home}, {clear}, {pause}; max 18 cells x 3 lines per page')));
    const us = msgUsers[id] || [];
    if (us.length) {
      p.append(h('h4', {}, 'Shown by'));
      us.slice(0, 12).forEach(u => p.append(h('div', { class: 'hint' }, u.area === undefined ? `script $${hex(u.script, 4)}` :
        h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(u.area); listPtr = u.list; sel = { kind: 'obj', i: u.index }; drawOverlay(); buildObjPane(); showTab('p-obj'); } }, `area ${u.area}, object ${u.index} (type $${hex(u.record.type)} ${typeLabel(u.record.type)}) via script $${hex(u.script, 4)}`))));
    } else p.append(h('div', { class: 'hint' }, 'No script found that shows this message (unused, or started by scene code).'));
    refresh();
  }

  // ------------------------------------------------------------------ hero entries
  function buildEntPane() {
    const p = $('p-ent'); if (!MODEL) return; p.innerHTML = '';
    const E = ed(), tb = h('tbody');
    E.entries.forEach((e, i) => tb.append(h('tr', { class: sel.kind === 'ent' && sel.i === i ? 'sel' : '', onclick: () => { sel = { kind: 'ent', i }; drawOverlay(); buildEntPane(); } },
      h('td', {}, 'E' + i), h('td', {}, `${e.x},${e.y}`), h('td', {}, K.DIRS[e.dir] || e.dir), h('td', {}, '$' + hex(e.state)))));
    p.append(h('div', { class: 'hint' }, 'A hero entry is where the hero appears when arriving through an exit (or when the game starts the area). The number of entries is fixed.'));
    p.append(h('table', {}, h('thead', {}, h('tr', {}, ['id', 'x,y', 'facing', 'state'].map(t => h('th', {}, t)))), tb));
    if (sel.kind === 'ent' && E.entries[sel.i]) {
      const e = E.entries[sel.i], sk = { kind: 'ent', i: sel.i };
      p.append(h('h4', {}, `Entry E${sel.i}`));
      p.append(numField('X (pixels)', e.x, 65535, v => setField(sk, 'x', v)), numField('Y (pixels)', e.y, 65535, v => setField(sk, 'y', v)));
      p.append(h('div', { class: 'fld' }, h('label', {}, 'Facing'), h('select', { onchange: ev => setField(sk, 'dir', +ev.target.value) },
        [0, 1, 2, 4, 8].map(d => h('option', { value: d, selected: d === e.dir }, d ? K.DIRS[d] : '0 (default: down)')))));
      // the state is an index into a jump table of the game (PlaceHero): only the values it can take, plus what the original entry has
      { const orig = area().entries[sel.i].state, opts = [...new Set([...P.HERO_STATES, orig, e.state])].sort((x, y) => x - y);
        p.append(h('div', { class: 'fld' }, h('label', {}, 'Start state'), h('select', { onchange: ev => setField(sk, 'state', +ev.target.value) },
          opts.map(v => h('option', { value: v, selected: v === e.state }, v + (v === 2 ? ' (walks in: most entries)' : '') + (P.HERO_STATES.includes(v) ? '' : ' (as in the original)')))))); }
      const users = entryUsers(sel.i);
      p.append(h('div', { class: 'hint' }, users.length ? 'Leads here:' : 'No exit, door, warp or script leads to this entry (entered by game code, or unused).'));
      users.forEach(u => p.append(h('div', { class: 'conn' }, '← ', u.from === null ? (u.code ? 'game code ' + u.code : 'reward / item') : h('a', { href: '#', onclick: ev => { ev.preventDefault(); openEdgeSource(u); } }, edgeText(u).split('\n')[0]))));
    }
  }

  // ------------------------------------------------------------------ info + map fit
  function buildInfoPane() {
    const p = $('p-info'); if (!MODEL) return; p.innerHTML = ''; const A = area();
    const replaced = A.patchEnd === 'fe' || A.patches.some(x => x.replaceMap);
    if (replaced) p.append(h('div', { class: 'bad' }, 'Warning: at run time the game replaces the map of this area with another stored map (variant / event map). Edits to the map shown here only apply while that does not happen.'));
    if (A.patches.some(x => x.cellPatches)) p.append(h('div', { class: 'hint' }, 'Event-flag patches overwrite single cells by address (see below); they are not moved when you edit the map.'));
    p.append(h('h4', {}, `Area ${cur}`), h('div', {}, `Map ${A.width}×${A.height} metatiles = ${A.width * 16}×${A.height * 16} px`), h('div', {}, `Metatiles: ${A.metatiles.length >> 3}, tileset: ${A.tileset.length / 32} tiles (${A.tilesetMode}), data bank ${A.bank}`));
    const E = ed(), songUse = id => MODEL.areas.filter((x, i) => (edits[i] ? edits[i].music : x.music) === id).length;
    p.append(h('h4', {}, 'Music'), h('div', { class: 'fld' }, h('label', {}, 'Song'), h('select', { id: 'musicsel', onchange: ev => setMusic(+ev.target.value) },
      [0, ...Array.from({ length: 31 }, (_, k) => 0x81 + k), 0xD7, 0xD8].map(v => h('option', { value: v, selected: v === E.music },
        v === 0 ? "0  keep the previous music" : v === 0xD7 ? '$D7  fade out' : v === 0xD8 ? '$D8  silence' : `$${hex(v)}  song ${v - 0x80} (${songUse(v)} area${songUse(v) === 1 ? '' : 's'})`)))),
      h('div', { class: 'hint' }, (E.music !== A.music ? `changed (game: ${A.music ? '$' + hex(A.music) : '0'}). ` : '') + 'Played when the area starts. Listen to the songs in the Music tab.'));
    p.append(h('h4', {}, 'Palette'), h('div', {}, art.pal.slice(0, 32).map((c, i) => h('span', { class: 'sw', style: `background:rgb(${c});${i === 16 ? 'margin-left:8px' : ''}`, title: '#' + i }))));
    p.append(h('h4', {}, 'Graphics sets loaded'), h('div', { class: 'hint' }, A.gfxLoads.map(l => `set ${l.set} → tile ${l.dest}`).join(', ') || 'none'));
    p.append(h('h4', {}, 'Event-flag map patches (read only)'));
    if (!A.patches.length && A.patchEnd !== 'fe') p.append(h('div', { class: 'hint' }, 'none'));
    A.patches.forEach(pt => p.append(h('div', { class: 'hint' }, `flag $${hex(pt.flag, 4)} & $${hex(pt.mask)}: ` + (pt.replaceMap ? 'replaces the whole map' : pt.cellPatches.map(c => `$${hex(c.addr, 4)}=$${hex(c.value)}`).join(' ')))));
    if (A.patchEnd === 'fe') p.append(h('div', { class: 'hint' }, 'ends with a variant-map marker: one of 3 stored maps is chosen by flag bits at run time (not editable yet).'));
    const scene = scrInfo ? scrInfo.scene[cur] : [];
    p.append(h('h4', {}, 'Scene objects (preset slots)'));
    if (!scene.length) p.append(h('div', { class: 'hint' }, 'none: this area has only the objects of its object list.'));
    else p.append(h('div', { class: 'hint' }, 'Objects the game creates when the area starts (NPCs, captives, bosses; table at bank 3 $44B0). State = the routine that runs them.'),
      ...scene.map(o => { const lk = (SYLLINK.sceneScripts[cur + ':' + o.slot] || []).filter(x => x[0] !== '8005'), [cb, ca] = TC.presetBank(cur, o.state); return h('div', { class: 'hint' }, `slot ${o.slot}: state $${hex(o.state, 4)} (bank ${cb}) `, h('a', { href: '#', class: 'codelink', onclick: ev => { ev.preventDefault(); openCode(cb, ca); } }, 'code'), lk.length ? ' starts ' : '',
        lk.map(x => h('a', { href: '#', onclick: ev => { ev.preventDefault(); openScript(parseInt(x[0], 16)); } }, '$' + x[0] + ' '))); }));
    // health / contact damage of the scene objects (bosses): the bytes of their code, editable like the object types
    scene.forEach(o => {
      const ss = Object.values(MODEL.statSites).filter(x => x.presets.some(u => u[0] === cur && u[1] === o.slot)); if (!ss.length) return;
      p.append(h('div', { class: 'typeinfo' }, h('div', { class: 'hint' }, `slot ${o.slot}: stats from its code`), ss.filter(x => !x.child).concat(ss.filter(x => x.child)).map(x => statRow(x, { area: cur, slot: o.slot }))));
    });
    connectionsSection(p);
    const fr = P.freeRegion(MODEL);
    p.append(h('h4', {}, 'Cartridge space'), h('div', { class: 'hint' }, `Free space for a map that outgrows its slot: ${P.freeBytes(MODEL, A.bank)} bytes at the end of bank ${A.bank}. Free space for grown object lists: ${fr.end - fr.start} bytes in bank 27.`));
  }
  function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(updateFit, 120); }
  function updateFit() {
    if (!MODEL) return; const f = P.mapFit(area(), ed().cells, MODEL, edits), el = $('fit'), sb = $('fitshare'), sw = f.sharedWith, sws = `area${sw.length === 1 ? '' : 's'} ${sw.join(', ')}`;
    sb.style.display = sw.length ? '' : 'none'; sb.textContent = 'same map for ' + sws;
    sb.title = `this map is one block in the cartridge, shared with ${sws}: use your edited map there too (it can then stay in its slot if it fits)`;
    el.textContent = `map data ${f.used}/${f.slot} bytes` + (f.moves ? (sw.length ? ' (own copy in free space)' : ' (moves to free space)') : '');
    el.className = f.fits ? 'good' : f.moves ? 'warn' : 'bad';
    el.title = f.fits ? 'the edited map fits its slot in the cartridge' : f.moves ? `the map is bigger than its slot; on saving it is copied to the free space at the end of bank ${area().bank} (${f.free} bytes free)` : `too many different cells: bank ${area().bank} has only ${f.free} free bytes, so this map cannot be saved until it compresses smaller`;
  }

  // ------------------------------------------------------------------ music / sound effects (the game's own engine runs in sound.js)
  function sndData(id) {
    if (!sndCache[id]) { const r = SND.runRequest(ROM, id); r.audio = SND.render(r.frames, { loopStart: r.loopStart }); sndCache[id] = r; }
    return sndCache[id];
  }
  function stopAudio() {
    if (playing) { try { playing.src.onended = null; playing.src.stop(); } catch (e) { /* already stopped */ } playing = null; }
    if ($('p-music')) refreshMusicBar();
  }
  function playSound(id) {
    if (!MODEL) return; stopAudio();
    const r = sndData(id), a = r.audio, AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { alert('This browser has no Web Audio.'); return; }
    audioCtx = audioCtx || new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const buf = audioCtx.createBuffer(2, a.left.length, a.rate); buf.copyToChannel(a.left, 0); buf.copyToChannel(a.right, 1);
    const src = audioCtx.createBufferSource(); src.buffer = buf; src.connect(audioCtx.destination);
    if (a.loopStartSample !== null) { src.loop = true; src.loopStart = a.loopStartSample / a.rate; src.loopEnd = a.left.length / a.rate; }
    src.onended = () => { if (playing && playing.src === src) { playing = null; refreshMusicBar(); } };
    src.start(); playing = { id, src }; curSnd = id; refreshMusicBar();
  }
  const fmtTime = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const soundAreas = id => id < 0xA0 ? MODEL.areas.map((a, i) => (edits[i] ? edits[i].music : a.music) === id ? i : -1).filter(i => i >= 0) : [];
  function refreshMusicBar() {
    const el = $('musicbar'); if (!el) return;
    el.textContent = playing ? 'Playing $' + hex(playing.id) + (sndCache[playing.id].loopStart !== null ? ' (loops)' : '') : 'Stopped';
    document.querySelectorAll('#p-music tr.snd').forEach(tr => tr.classList.toggle('sel', +tr.dataset.id === curSnd));
  }
  function saveSound(id, kind) {
    const r = sndData(id), name = 'sylvan_' + (id < 0xA0 ? 'song' : 'sfx') + '_' + hex(id);
    if (kind === 'vgm') download(SND.vgm(r.frames, r.loopStart), name + '.vgm');
    else download(SND.wav(SND.render(r.frames, { loopStart: r.loopStart, passes: r.loopStart !== null ? 2 : 1 })), name + '.wav', 'audio/wav');
  }
  function buildMusicPane() {
    const p = $('p-music'); if (!MODEL) return; p.innerHTML = '';
    p.append(h('div', { class: 'hint' }, 'The game\'s own sound engine runs here, on your ROM (31 songs, 55 effects). Songs play from the start and loop where the game loops. Areas pick their song in the Info tab.'));
    p.append(h('div', { class: 'grp' }, h('button', { id: 'musicstop', onclick: stopAudio }, '■ Stop'), h('span', { id: 'musicbar', class: 'hint' }, 'Stopped')));
    const rows = (from, n, label) => Array.from({ length: n }, (_, k) => {
      const id = from + k, areas = soundAreas(id);
      return h('tr', { class: 'snd' + (id === curSnd ? ' sel' : ''), 'data-id': id, onclick: () => { curSnd = id; refreshMusicBar(); buildMusicDetail(); } },
        h('td', {}, '$' + hex(id)), h('td', {}, label(k)), h('td', {}, id < 0xA0 ? (areas.length ? areas.length + ' area' + (areas.length === 1 ? '' : 's') : '-') : ''),
        h('td', {}, h('button', { onclick: ev => { ev.stopPropagation(); curSnd = id; playSound(id); buildMusicDetail(); } }, '▶')));
    });
    p.append(h('div', { id: 'musicdetail' }));
    p.append(h('div', { class: 'msglist' }, h('table', {}, h('thead', {}, h('tr', {}, ['id', 'name', 'used by', ''].map(t => h('th', {}, t)))),
      h('tbody', {}, rows(0x81, 31, k => 'song ' + (k + 1)), rows(0xA0, 55, k => 'effect ' + k)))));
    buildMusicDetail(); refreshMusicBar();
  }
  function buildMusicDetail() {
    const el = $('musicdetail'); if (!el) return; el.innerHTML = '';
    const id = curSnd, areas = soundAreas(id);
    el.append(h('h4', {}, (id < 0xA0 ? 'Song ' + (id - 0x80) : 'Effect ' + (id - 0xA0)) + '  ($' + hex(id) + ')'));
    const r = sndData(id), secs = r.frames.length / 60;
    el.append(h('div', { class: 'hint' }, `${fmtTime(secs)} (${r.frames.length} frames)` + (r.loopStart !== null ? `, loops from ${fmtTime(r.loopStart / 60)}` : ', plays once')));
    el.append(h('div', { class: 'grp' }, h('button', { onclick: () => playSound(id) }, '▶ Play'), h('button', { onclick: () => saveSound(id, 'vgm') }, 'Save VGM'), h('button', { onclick: () => saveSound(id, 'wav') }, 'Save WAV')));
    if (areas.length) el.append(h('div', { class: 'hint' }, 'Areas: ', areas.map(a => h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(a); showTab('p-info'); } }, a + ' '))));
  }

  // ------------------------------------------------------------------ event scripts (read only view, scripts.js)
  const blockOf = a => scrBlocks.find(b => a >= b.addr && a <= b.end);
  // ops with the user's edits applied (an edited op is re-decoded from its new bytes)
  const opNow = o => scripts[o.addr] ? SCR.decode(x => (x >= o.addr && x < o.addr + o.len) ? scripts[o.addr][x - o.addr] : 0, o.addr) : o;
  const opsOf = b => b.ops.map(opNow);
  const origOp = addr => { for (const b of scrBlocks) for (const o of b.ops) if (o.addr === addr) return o; return null; };
  function setScriptOp(addr, bytes) {
    const o = origOp(addr), bad = SCR.validate(bytes, addr, MODEL.scriptCtx);
    scrProblems = bad; if (bad.length) { buildScriptPane(); return; }
    const before = scripts[addr] ? scripts[addr].slice() : undefined, same = bytes.length === o.len && o.bytes.every((v, i) => v === bytes[i]);
    const after = same ? undefined : bytes.slice();
    if (JSON.stringify(before) === JSON.stringify(after)) { buildScriptPane(); return; }
    const put = v => { if (v === undefined) delete scripts[addr]; else scripts[addr] = v.slice(); curOp = addr; curScr = blockOf(addr).addr; };
    put(after);
    pushUndo({ undo() { put(before); }, redo() { put(after); } });
  }
  function openScript(addr, noHistory) {
    const b = blockOf(addr); if (!b) return;
    if (!noHistory && (curScr !== b.addr || (curOp !== null && curOp !== addr))) { scrBack.push({ scr: curScr, op: curOp }); scrFwd = []; }
    curScr = b.addr; if (addr !== b.addr && opsOf(b).some(o => o.addr === addr)) { curOp = addr; scrProblems = []; }
    buildScriptPane(); showTab('p-script');
    const row = document.getElementById('sop-' + addr);
    if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1200); }
  }
  function scriptNav(dir) {                               // -1 back, +1 forward through the Scripts tab history
    const from = dir < 0 ? scrBack : scrFwd, to = dir < 0 ? scrFwd : scrBack; if (!from.length) return;
    to.push({ scr: curScr, op: curOp }); const t = from.pop(); curScr = t.scr; curOp = t.op; scrProblems = []; buildScriptPane();
    const row = document.getElementById('sop-' + (t.op !== null ? t.op : t.scr)); if (row) row.scrollIntoView({ block: 'center' });
  }
  function selectScriptOp(addr) {                         // select an op (null = none) and keep it in view
    curOp = addr; scrProblems = []; buildScriptPane();
    const row = addr !== null && document.getElementById('sop-' + addr), er = document.querySelector('#p-script tr.editrow');
    if (er) er.scrollIntoView({ block: 'nearest' }); if (row) row.scrollIntoView({ block: 'nearest' });   // the whole editor, then its op, in view
  }
  const msgLine = id => textOf(id).replace(/\{banner:([^}]*)\}/g, '$1').replace(/\{[^}]*\}/g, '').split('\n').map(x => x.trim()).filter(Boolean).join(' ');
  function scriptSummary(b) {
    const m = b.ops.find(o => o.op === 'MSG');
    return m ? '“' + msgLine(m.args.msg).slice(0, 60) + '”' : b.ops.filter(o => o.op !== 'END').map(o => o.op).join(' ').slice(0, 60) || '(empty)';
  }
  function flagRefs(o) {
    const a = o.args, bits = []; const mask = o.op === 'CLRBITS' ? ~a.mask & 255 : o.op === 'SETBITS' || o.op === 'IF2' ? (o.op === 'IF2' ? a.value : a.mask) : 255;
    for (let i = 0; i < 8; i++) if (mask & (1 << i)) bits.push(hex(a.flag) + '.' + i);
    return bits.map(k => { const f = scrInfo.flags[k]; if (!f) return ''; const fmt = l => l.map(x => '$' + hex(x, 4)).join(' ') || '-'; return `$C0${k.replace('.', ' bit ')}: set by ${fmt(f.set)}; cleared by ${fmt(f.clear)}; tested by ${fmt(f.test)}`; }).filter(Boolean).join('\n');
  }
  // hex number input (value 0..max)
  function hexField(label, value, max, onchange, width) {
    return h('div', { class: 'fld' }, h('label', {}, label), h('input', { type: 'text', value: '$' + hex(value, max > 255 ? 4 : 2), size: 6, style: width ? 'width:' + width : '',
      onchange: e => { const v = parseInt(e.target.value.replace('$', '').replace('0x', ''), 16); onchange(Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : value); } }));
  }
  function buildOpEditor(addr) {
    const orig = origOp(addr), cur_ = opNow(orig), box = h('div', { id: 'scredit' }), next = orig.addr + orig.len;
    const spec = () => ({ op: cur_.op, args: { ...cur_.args }, jumps: cur_.jumps.map(j => j.to) });
    const apply = s => setScriptOp(addr, SCR.encode(s));
    box.append(h('h4', {}, `Op $${hex(addr, 4)} (${orig.len} byte${orig.len === 1 ? '' : 's'})` + (scripts[addr] ? ' - edited' : '')));
    { const hn = CD.OP_HANDLER[cur_.op], ha = hn && CD.addrOf(SYM, hn), hs = cur_.op === 'HERO' ? CD.heroState(ROM, SYM, cur_.args.state) : null;
      if (ha) box.append(h('div', { class: 'hint' }, 'Interpreter: ', h('a', { href: '#', class: 'codelink', onclick: ev => { ev.preventDefault(); openCode(ha.bank, ha.addr); } }, hn),
        hs ? [' · hero state ' + cur_.args.state + ': ', h('a', { href: '#', class: 'codelink', onclick: ev => { ev.preventDefault(); openCode(hs.bank, hs.addr); } }, symName(hs.bank, hs.addr) || '$' + hex(hs.addr, 4))] : '')); }
    const fam = SCR.familyOf(cur_.op);
    if (fam.length > 1) box.append(h('div', { class: 'fld' }, h('label', {}, 'Operation'), h('select', { onchange: e => { const op = e.target.value; apply(SCR.blank(op, next)); } },
      fam.map(op => h('option', { value: op, selected: op === (cur_.op === 'HOLD' ? 'WAIT' : cur_.op) }, op)))));
    else box.append(h('div', { class: 'hint' }, cur_.op + ': this op cannot be swapped (block structure / length).'));
    const A = cur_.args, S_ = spec(), set = (k, v) => { const s = spec(); s.args[k] = v; apply(s); };
    switch (cur_.op) {
      case 'MSG': box.append(numField('Message', A.msg, 220, v => set('msg', v)), h('div', { class: 'hint' }, '“' + msgLine(A.msg).slice(0, 80) + '”')); break;
      case 'WAIT': case 'HOLD': box.append(numField('Frames', cur_.op === 'HOLD' ? 255 : A.frames, 255, v => set('frames', v)), h('div', { class: 'hint' }, '255 = wait until the game code continues the script (HOLD)')); break;
      case 'SFX': box.append(hexField('Sound id', A.id, 255, v => set('id', v)), h('div', { class: 'fld' }, h('label', {}, ''), h('span', { class: 'hint' }, SCR.soundName(A.id) + ' '),
        h('button', { onclick: () => { if ((A.id >= 0x81 && A.id <= 0x9F) || (A.id >= 0xA0 && A.id <= 0xD6)) playSound(A.id); } }, '▶'))); break;
      case 'HEAL': box.append(numField('Hearts - 1', A.n, 255, v => set('n', v)), h('div', { class: 'hint' }, A.n === 255 ? 'heals fully' : 'heals ' + (A.n + 1) + ' hearts (255 = full)')); break;
      case 'LIFEUP': box.append(numField('Max life +', A.n, 255, v => set('n', v))); break;
      case 'HERO': box.append(hexField('Pose', A.pose, 255, v => set('pose', v)), numField('State (0-4)', A.state, 4, v => set('state', v))); break;
      case 'SETBITS': case 'CLRBITS': {
        const clr = cur_.op === 'CLRBITS', sel_ = clr ? ~A.mask & 255 : A.mask;
        box.append(hexField('Flag byte $C0..', A.flag, 255, v => set('flag', v)));
        box.append(h('div', { class: 'fld' }, h('label', {}, clr ? 'Clear bits' : 'Set bits'), Array.from({ length: 8 }, (_, i) => h('label', { style: 'width:auto;margin-right:4px' }, h('input', { type: 'checkbox', checked: !!(sel_ & (1 << i)),
          onchange: e => { const m = (sel_ & ~(1 << i)) | (e.target.checked ? 1 << i : 0); set('mask', clr ? ~m & 255 : m); } }), i))));
        const f = scrInfo.flags[hex(A.flag) + '.' + Math.max(0, Math.log2(sel_ & -sel_ || 1) | 0)];
        if (f) box.append(h('div', { class: 'hint' }, 'same bit: set by ' + (f.set.map(x => '$' + hex(x, 4)).join(' ') || '-') + '; cleared by ' + (f.clear.map(x => '$' + hex(x, 4)).join(' ') || '-') + '; tested by ' + (f.test.map(x => '$' + hex(x, 4)).join(' ') || '-')));
        break;
      }
      case 'POKE': box.append(hexField('Address', A.addr, 0xFFFF, v => set('addr', v)), hexField('Value', A.value, 255, v => set('value', v)), h('div', { class: 'hint' }, (SCR.POKE_NAMES[A.addr] || 'RAM') + ' ($C000-$DFFF only)')); break;
      case 'WARP': case 'WARPWALK': {
        const ar = MODEL.areas[A.area];
        box.append(h('div', { class: 'fld' }, h('label', {}, 'Area'), h('select', { onchange: e => { const s = spec(), v = +e.target.value; s.args.area = v; if (!MODEL.scriptCtx.entryOk(v, s.args.entry)) s.args.entry = MODEL.areas[v].entries.findIndex((x, i) => MODEL.scriptCtx.entryOk(v, i)); apply(s); } }, MODEL.areas.map((x, i) => h('option', { value: i, selected: i === A.area }, `${String(i).padStart(3, '0')}  ${x.width}×${x.height}`)))),
          numField('Entry', A.entry, 255, v => set('entry', v)), numField('Fade c', A.fade, 255, v => set('fade', v)));
        box.append(h('div', { class: 'hint' }, ar ? `area ${A.area} has ${ar.entries.length} hero entries` + (A.entry >= ar.entries.length ? ' - entry ' + A.entry + ' does not exist!' : '') : ''),
          h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(A.area); } }, 'show area'));
        break;
      }
      case 'IF1': case 'IF2': case 'IF3': case 'IFCHOICE': {
        const jl = cur_.jumps;
        if (cur_.op !== 'IFCHOICE') box.append(hexField('Flag byte $C0..', A.flag, 255, v => set('flag', v)), hexField(cur_.op === 'IF2' ? 'Mask' : 'Value', A.value, 255, v => set('value', v)));
        jl.forEach((j, i) => box.append(hexField(j.label, j.to, 0xFFFF, v => { const s = spec(); s.jumps[i] = v; apply(s); }),
          h('div', { class: 'hint' }, scriptOpText(j.to))));
        break;
      }
      default: break;
    }
    if (scrProblems.length) box.append(h('div', { class: 'bad' }, scrProblems.join('; ')));
    box.append(h('div', { class: 'fld' }, h('button', { disabled: !scripts[addr], onclick: () => setScriptOp(addr, orig.bytes.slice()) }, 'Revert this op')));
    return box;
  }
  function scriptOpText(addr) { const o = scrBlocks.flatMap(b => b.ops).find(x => x.addr === addr); return o ? '→ ' + opNow(o).text : '→ not the start of an op'; }
  function buildScriptPane() {
    const p = $('p-script'); if (!MODEL) return;
    const old = p.querySelector('.body'), keep = old && +old.dataset.scr === curScr ? old.scrollTop : null, oldList = p.querySelector('.blist'), listTop = oldList ? oldList.scrollTop : 0;
    p.innerHTML = '';
    const head = h('div', { class: 'head' }), lst = h('div', { class: 'blist' }), body = h('div', { class: 'body', id: 'scrdetail', 'data-scr': curScr });
    const count = h('span', { class: 'hint' });
    head.append(h('div', { class: 'fld' },
      h('button', { class: 'navbtn', disabled: !scrBack.length, title: 'back (Alt+←)', onclick: () => scriptNav(-1) }, '◀'),
      h('button', { class: 'navbtn', disabled: !scrFwd.length, title: 'forward (Alt+→)', onclick: () => scriptNav(1) }, '▶'),
      h('input', { type: 'text', id: 'scrfilter', value: scrFilter, style: 'flex:1;min-width:0', placeholder: 'filter: address, text, op, area 12...', title: 'filters the block list by address, message text, op names or "area N" (blocks started in that area)', oninput: ev => { scrFilter = ev.target.value; fillList(); } }),
      h('label', { class: 'hint', title: 'only blocks with edited ops' }, h('input', { type: 'checkbox', checked: scrEditedOnly ? 'checked' : false, onchange: ev => { scrEditedOnly = ev.target.checked; fillList(); } }), 'edited'), count));
    p.append(head, lst, body);
    const startedIn = b => [...new Set((scrInfo.starters[b.addr] || []).filter(u => u.area !== undefined).map(u => u.area))];
    function fillList() {
      const f = scrFilter.trim().toLowerCase().replace('$', ''), tb = h('tbody'), am = /^area\s*(\d+)$/.exec(f);
      let n = 0;
      scrBlocks.forEach(b => {
        const edited = opsOf(b).some(o => scripts[o.addr]);
        if (scrEditedOnly && !edited) return;
        const sm = scriptSummary(b), areas = startedIn(b), cds = (scrInfo.starters[b.addr] || []).some(u => u.code);
        if (am) { if (!areas.includes(+am[1])) return; }
        else if (f) { const hay = (hex(b.addr, 4) + ' ' + sm + ' ' + b.ops.map(o => o.op + ' ' + o.text + (o.op === 'MSG' ? ' ' + msgLine(o.args.msg) : '')).join(' ')).toLowerCase(); if (!hay.includes(f)) return; }
        const who = areas.length ? 'area ' + areas.slice(0, 3).join(', ') + (areas.length > 3 ? ' +' + (areas.length - 3) : '') : cds ? 'game code' : '';
        n++;
        tb.append(h('tr', { class: b.addr === curScr ? 'sel' : '', 'data-addr': b.addr, onclick: () => { if (b.addr !== curScr) { scrBack.push({ scr: curScr, op: curOp }); scrFwd = []; } curScr = b.addr; curOp = null; buildScriptPane(); } },
          h('td', {}, (edited ? '*' : '') + '$' + hex(b.addr, 4)), h('td', { title: sm }, sm), h('td', { class: 'hint' }, who)));
      });
      lst.innerHTML = ''; lst.append(h('table', {}, h('thead', {}, h('tr', {}, ['addr', 'what', 'started in'].map(t => h('th', {}, t)))), tb));
      count.textContent = n + '/' + scrBlocks.length;
    }
    fillList();
    lst.scrollTop = listTop;
    const sr = lst.querySelector('tr.sel'); if (sr && (sr.offsetTop < lst.scrollTop || sr.offsetTop > lst.scrollTop + lst.clientHeight - 20)) sr.scrollIntoView({ block: 'nearest' });
    const b = blockOf(curScr) || scrBlocks[0], targets = new Set(); scrBlocks.forEach(x => x.ops.forEach(o => o.jumps.forEach(j => targets.add(j.to))));
    body.append(h('h4', {}, `Script $${hex(b.addr, 4)} - $${hex(b.end, 4)}  (${b.end - b.addr + 1} bytes, ${b.ops.length} ops)`));
    const st = scrInfo.starters[b.addr] || [];
    if (st.length) {
      const recs = st.filter(u => u.rec), scn = st.filter(u => u.scene), cds = st.filter(u => u.code);
      if (recs.length) body.append(h('div', { class: 'hint' }, 'Started by object: ', recs.slice(0, 8).map(u => h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(u.area); listPtr = u.list; sel = { kind: 'obj', i: u.index }; drawOverlay(); buildObjPane(); showTab('p-obj'); } }, `area ${u.area} object ${u.index} (type $${hex(u.rec.type)}) `)), recs.length > 8 ? `... (${recs.length})` : ''));
      if (scn.length) body.append(h('div', { class: 'hint' }, 'Started by scene object (preset slot, not editable): ', scn.map(u => h('a', { href: '#', title: 'evidence: ' + u.evidence, onclick: ev => { ev.preventDefault(); selectArea(u.area); showTab('p-info'); } }, `area ${u.area} slot ${u.slot} (state $${hex(u.state, 4)}) `))));
      if (cds.length) body.append(h('div', { class: 'hint' }, 'Started by game code: ' + cds.map(u => u.code).join(', ')));
    }
    else body.append(h('div', { class: 'hint' }, 'No object record is known to start this block directly (it may be a branch target of another script, or started by scene code).'));
    const tb = h('tbody'), refLinks = j => h('a', { href: '#', onclick: ev => { ev.preventDefault(); openScript(j.to); } }, '$' + hex(j.to, 4));
    opsOf(b).forEach(o => {
      const cell = h('td', {});
      if (o.op === 'MSG') { cell.append('show message ', h('a', { href: '#', onclick: ev => { ev.preventDefault(); curText = o.args.msg; buildTextPane(); showTab('p-text'); } }, String(o.args.msg))); }
      else if (o.op === 'WARP' || o.op === 'WARPWALK') cell.append('warp to area ', h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(o.args.area); } }, String(o.args.area)), ', entry ' + o.args.entry + (o.op === 'WARPWALK' ? ' when the hero walks out' : ''));
      else if (o.jumps.length) {
        const k = o.args.cond;
        const pre = o.op === 'IFCHOICE' ? 'player answer' : k && k.kind === '&' ? 'if ' + SCR.flagBits(k.flag, k.value) + ' is set' : k && k.kind === '==' ? 'if $C0' + hex(k.flag) + ' == $' + hex(k.value) : 'if $C0' + hex(k.flag) + ' < $' + hex(k.value);
        cell.append(pre + ': ');
        o.jumps.forEach((j, i) => cell.append(i ? ', ' : '', j.label + ' → ', refLinks(j)));
      } else cell.append(o.text);
      const xr = o.op === 'SETBITS' || o.op === 'CLRBITS' || o.op.startsWith('IF') && o.op !== 'IFCHOICE' ? flagRefs(o) : '';
      if (xr) cell.title = xr;
      const tr = h('tr', { id: 'sop-' + o.addr, class: (targets.has(o.addr) ? 'tgt ' : '') + (curOp === o.addr ? 'sel' : ''), title: 'click: edit · ↑/↓: next op · Esc: close the editor',
        onclick: ev => { if (ev.target.tagName === 'A') return; selectScriptOp(curOp === o.addr ? null : o.addr); } },
        h('td', { class: 'a' }, (scripts[o.addr] ? '*' : targets.has(o.addr) ? '▸' : '') + hex(o.addr, 4)), h('td', { class: 'b' }, o.bytes.map(v => hex(v)).join(' ')), h('td', {}, h('b', {}, o.op)), cell);
      tb.append(tr);
      if (o.op === 'MSG') tb.append(h('tr', {}, h('td', { colspan: 4 }, h('div', { class: 'msgq' }, '“' + textOf(o.args.msg).replace(/\{wait\}/g, '↵').replace(/\n/g, ' / ') + '”'))));
      if (curOp === o.addr) tb.append(h('tr', { class: 'editrow' }, h('td', { colspan: 4 }, buildOpEditor(curOp))));   // the editor right under its op
    });
    body.append(h('table', { class: 'sops' }, tb));
    body.append(h('div', { class: 'hint' }, 'Click an op to edit it in place (same byte length: operands, or an op of the same size; docs/TEXT.md 5). Hover a flag operation for the other scripts that use the bit. ▸ = branch target, * = edited.'));
    if (keep !== null) body.scrollTop = keep;
  }

  // ------------------------------------------------------------------ files
  function download(bytes, name, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: type || 'application/octet-stream' })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function buildRom() {
    const res = P.build(ROM, MODEL, edits, texts, scripts, codeEdits());
    return res;
  }
  // an area's map can be one block shared with other areas: give them the edited map too (undoable)
  function applyMapToSharers() {
    const others = P.mapSharers(MODEL, cur), cells = Uint8Array.from(ed().cells), before = {};
    others.forEach(i => { before[i] = Uint8Array.from((edits[i] || MODEL.areas[i]).cells); });
    const put = c => others.forEach(i => { (edits[i] || (edits[i] = P.cloneEdit(MODEL.areas[i]))).cells = Uint8Array.from(c ? c[i] : cells); });
    put(null); pushUndo({ undo: () => put(before), redo: () => put(null) });
    status(`Areas ${others.join(', ')} now use the map of area ${cur}.`);
  }
  function saveRom() {
    const res = buildRom();
    if (!res.rom) { alert('The ROM cannot be saved:\n\n' + res.report.errors.join('\n')); updateProblems(); showTab('p-prob'); return null; }
    const base = romName.replace(/\.[^.]+$/, '');
    download(res.rom, base + ' (edited).gg');
    const n = Object.keys(res.report.areas).length, rl = res.report.relocated.length, ml = res.report.mapsRelocated.length, nt = (res.report.texts || []).length, ns = (res.report.stats || []).length, ntw = (res.report.tweaks || []).length;
    updateProblems(); const warned = PB.counts(probs).warn;
    status((warned ? `(${warned} warning${warned === 1 ? '' : 's'}: see Problems) ` : '') + `Saved ROM with ${n} edited area${n === 1 ? '' : 's'}${nt ? `, ${nt} edited message${nt === 1 ? '' : 's'}` : ''}${ns ? `, ${ns} enemy stat${ns === 1 ? '' : 's'}` : ''}${ntw ? `, ${ntw} game tweak${ntw === 1 ? '' : 's'}` : ''}${rl ? `, ${rl} object list${rl === 1 ? '' : 's'} moved to free space` : ''}${ml ? `, ${ml} map${ml === 1 ? '' : 's'} moved to free space` : ''}.`);
    return res;
  }
  function projectJson() { return JSON.stringify(P.toProject(MODEL, edits, texts, scripts, codeEdits())); }
  function saveProject() { download(projectJson(), 'sylvan_project.json', 'application/json'); status('Project saved (only your changes, no game data).'); }
  function openProject(text) {
    try {
      const pj = JSON.parse(text), e = P.fromProject(MODEL, pj), tx = P.textsFromProject(MODEL, pj), sc = P.scriptsFromProject(MODEL, pj), cd = P.codeFromProject(MODEL, pj);
      if (isDirty() && !confirm('Replace the current unsaved edits with the project?')) return;
      edits = e; texts = tx; scripts = sc; stats = cd.stats; tweaks = cd.tweaks; wThumbs = {}; wQueue = []; curOp = null; scrProblems = []; undoStack = []; redoStack = []; fillAreaSelect(); selectArea(cur); buildTextPane(); buildMusicPane(); buildScriptPane(); buildTweakPane(); updateProblems(); status('Project loaded: ' + Object.keys(e).length + ' edited area(s), ' + Object.keys(tx).length + ' edited message(s).');
    } catch (err) { alert('Could not open the project: ' + err.message); }
  }

  // ------------------------------------------------------------------ world map: how the areas connect (editor/world.js)
  // Areas joined by edge exits are stitched together like the game's screens; every other connection (doors, warps, exits into the middle of
  // a map, script warps) is an arrow from the object to the hero entry it leads to. Works on the edited state (objects, entries, cells, scripts).
  let worldOn = false, wLayout = null, wEdges = [], wAdj = new Set(), wReach = null, wView = { s: 0.2, ox: 20, oy: 20 }, wFitted = false;
  let wHover = null, wDrag = null, wThumbs = {}, wQueue = [], wTimer = null, wRaf = 0;
  const DIRBIT = { up: 1, down: 2, left: 4, right: 8 };
  function worldAreas() {
    return MODEL.areas.map((A, i) => {
      const E = edits[i];
      return { width: A.width, height: A.height, main: A.objectMain, entries: E ? E.entries : A.entries,
        lists: E ? E.lists : Object.fromEntries(Object.entries(A.objectLists).map(([p, l]) => [p, l.records])) };
    });
  }
  const scriptView = () => ({ blocks: scrBlocks.map(b => ({ addr: b.addr, ops: opsOf(b) })), starters: scrInfo.starters });
  function worldEdges(areas) { return W.collect(areas || worldAreas(), scriptView()); }
  function computeWorld(relayout) {
    const areas = worldAreas(); wEdges = worldEdges(areas);
    if (relayout || !wLayout) wLayout = W.layout(areas, wEdges);
    wAdj = W.adjacency(areas, wEdges, wLayout.pos);
    wReach = W.reachable(wEdges.filter(e => !e.broken), 0, MODEL.areas.length);
    const n = f => wEdges.filter(f).length, broken = n(e => e.broken);
    $('wstat').textContent = `${wLayout.regions.length} regions · ${n(e => e.kind === 'exit')} exits, ${n(e => e.kind === 'door' || e.kind === 'warp')} doors/warps, ${n(e => e.kind === 'script')} script warps · ` +
      `${MODEL.areas.length - wReach.size} unreachable from area 0` + (broken ? ` · ${broken} broken` : '');
  }
  // thumbnails: the edited map at half size, built a few at a time so the page stays responsive
  function worldThumb(a) {
    if (wThumbs[a]) return wThumbs[a];
    if (!wQueue.includes(a)) wQueue.push(a);
    if (!wTimer) wTimer = setTimeout(buildThumbs, 0);
    return null;
  }
  function buildThumbs() {
    wTimer = null; const t0 = performance.now();
    while (wQueue.length && performance.now() - t0 < 30) {
      const a = wQueue.shift(); if (wThumbs[a] || !MODEL) continue;
      const A = MODEL.areas[a], cells = edits[a] ? edits[a].cells : A.cells, ar = buildArt(a), cv = document.createElement('canvas');
      cv.width = A.width * 8; cv.height = A.height * 8; const g = cv.getContext('2d');
      for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) { const m = ar.metas[cells[y * A.width + x]]; if (m) g.drawImage(m, x * 8, y * 8, 8, 8); }
      wThumbs[a] = cv;
    }
    drawWorld();
    if (wQueue.length) wTimer = setTimeout(buildThumbs, 0);
  }
  const wFocus = () => wHover && wHover.kind === 'area' ? wHover.a : cur;
  function wVisible() {
    const only = $('wonly').checked, f = wFocus(), out = [];
    wEdges.forEach((e, i) => {
      const on = e.kind === 'exit' ? $('wexit').checked : e.kind === 'script' ? $('wscript').checked : $('wdoor').checked;
      if (!on || (e.cond && !$('wcond').checked)) return;
      if (only && e.from !== f && e.to !== f) return;
      out.push(i);
    });
    return out;
  }
  // world-space geometry of a connection: p = the object (or a point above the target for game-code / reward warps), q = the hero entry, c = curve control
  function edgeGeom(e) {
    const P = wLayout.pos, T = P[e.to];
    const q = e.broken ? { x: T.x + T.w / 2, y: T.y + T.h / 2 } : { x: T.x + e.tx, y: T.y + e.ty };
    if (e.from === null) return { p: { x: q.x - 60, y: q.y - 200 }, q, c: { x: q.x - 70, y: q.y - 80 }, dangling: true };
    const F = P[e.from], p = { x: F.x + e.sx, y: F.y + e.sy }, dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    if (len < 24) return { p, q, c: { x: p.x + 60, y: p.y - 60 } };                      // a warp inside the same map: a small loop
    const k = Math.min(0.2, 400 / len);
    return { p, q, c: { x: (p.x + q.x) / 2 - dy * k, y: (p.y + q.y) / 2 + dx * k } };
  }
  const edgeColour = e => e.broken ? '#f55' : e.cond ? '#fc6' : e.kind === 'exit' ? '#5ce' : e.kind === 'script' ? '#c8f' : e.kind === 'warp' ? '#e8f' : '#79f';
  function drawWorld() { if (!worldOn || wRaf) return; wRaf = requestAnimationFrame(() => { wRaf = 0; paintWorld(); }); }
  function paintWorld() {
    const cv = $('world'), wrap = $('worldwrap'), dpr = window.devicePixelRatio || 1, cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#10111a'; g.fillRect(0, 0, cw, ch);
    if (!wLayout) return;
    const { s, ox, oy } = wView, P = wLayout.pos, X = x => x * s + ox, Y = y => y * s + oy;
    const hoverArea = wHover && wHover.kind === 'area' ? wHover.a : null, f = wFocus(), vis = wVisible();
    const linked = new Set([f]); wEdges.forEach(e => { if (e.from === f) linked.add(e.to); if (e.to === f && e.from !== null) linked.add(e.from); });
    // stitched regions get a common background
    wLayout.regions.forEach(R => { if (R.areas.length < 2) return; g.fillStyle = '#181b2c'; g.fillRect(X(R.x) - 5, Y(R.y) - 5, R.w * s + 10, R.h * s + 10); });
    g.imageSmoothingEnabled = s < 0.5; g.textBaseline = 'top';
    P.forEach((p, a) => {
      const x = X(p.x), y = Y(p.y), w = p.w * s, hh = p.h * s;
      if (x > cw || y > ch || x + w < 0 || y + hh < 0) return;
      const t = worldThumb(a);
      if (t) g.drawImage(t, x, y, w, hh); else { g.fillStyle = '#262a40'; g.fillRect(x, y, w, hh); }
      if ($('wreach').checked && !wReach.has(a)) { g.fillStyle = 'rgba(255,50,50,.38)'; g.fillRect(x, y, w, hh); }
      if (hoverArea !== null && !linked.has(a)) { g.fillStyle = 'rgba(8,9,16,.55)'; g.fillRect(x, y, w, hh); }
      g.strokeStyle = a === cur ? '#fff' : a === hoverArea ? '#fd6' : '#3a3f5c'; g.lineWidth = a === cur || a === hoverArea ? 2 : 1; g.strokeRect(x + .5, y + .5, w - 1, hh - 1);
      if (w >= 18) {
        const changed = edits[a] && P_changed(a), label = a + (changed ? '*' : ''), fs = Math.max(9, Math.min(16, w / 6));
        g.font = `${fs}px system-ui, sans-serif`; const tw = g.measureText(label).width;
        g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x + 1, y + 1, tw + 6, fs + 4); g.fillStyle = changed ? '#fc6' : '#fff'; g.fillText(label, x + 4, y + 3);
      }
    });
    // connections: faint ones first, the focused area's (or the hovered connection) on top
    const strongOf = i => (wHover && wHover.kind === 'edge') ? wHover.i === i : (wEdges[i].from === f || wEdges[i].to === f);
    const order = vis.filter(i => !strongOf(i)).concat(vis.filter(strongOf));
    order.forEach(i => {
      const e = wEdges[i], strong = strongOf(i), col = edgeColour(e);
      g.globalAlpha = strong ? 1 : (wHover && wHover.kind === 'edge' ? .15 : .3);
      if (wAdj.has(i)) {                                                       // shared border: a small arrow at the exit
        const F = P[e.from], x = X(F.x + e.sx), y = Y(F.y + e.sy), d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[e.dir], r = strong ? 6 : 4;
        g.fillStyle = col; g.beginPath(); g.moveTo(x + d[0] * r * 1.6, y + d[1] * r * 1.6); g.lineTo(x - d[1] * r, y + d[0] * r); g.lineTo(x + d[1] * r, y - d[0] * r); g.closePath(); g.fill();
        g.globalAlpha = 1; return;
      }
      const G = edgeGeom(e), px = X(G.p.x), py = Y(G.p.y), qx = X(G.q.x), qy = Y(G.q.y), cx = X(G.c.x), cy = Y(G.c.y);
      g.strokeStyle = col; g.lineWidth = strong ? 2 : 1; g.setLineDash(e.kind === 'script' || e.cond || e.broken ? [5, 4] : []);
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(cx, cy, qx, qy); g.stroke(); g.setLineDash([]);
      const ang = Math.atan2(qy - cy, qx - cx), r = strong ? 9 : 6;            // arrow head at the hero entry
      g.fillStyle = col; g.beginPath(); g.moveTo(qx, qy); g.lineTo(qx - r * Math.cos(ang - .4), qy - r * Math.sin(ang - .4)); g.lineTo(qx - r * Math.cos(ang + .4), qy - r * Math.sin(ang + .4)); g.closePath(); g.fill();
      if (G.dangling) { g.font = '12px system-ui, sans-serif'; g.fillText(e.code ? '⚙' : '★', px - 6, py - 14); }
      else { g.beginPath(); g.arc(px, py, strong ? 3 : 2, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    });
  }
  function P_changed(a) { return P.isChanged(P.changes(MODEL.areas[a], edits[a])); }
  function worldHit(mx, my) {
    const { s, ox, oy } = wView, X = x => x * s + ox, Y = y => y * s + oy;
    // inside a map the map wins unless the pointer is right on an arrow (3 px); between maps arrows are easier to catch (6 px)
    const wx0 = (mx - ox) / s, wy0 = (my - oy) / s, inside = wLayout.pos.some(p => wx0 >= p.x && wx0 < p.x + p.w && wy0 >= p.y && wy0 < p.y + p.h);
    let best = null, bd = inside ? 3 : 6;
    wVisible().forEach(i => {
      const e = wEdges[i]; let d;
      if (wAdj.has(i)) { const F = wLayout.pos[e.from]; d = Math.hypot(X(F.x + e.sx) - mx, Y(F.y + e.sy) - my) - 2; }
      else {
        const G = edgeGeom(e); d = 1e9;
        for (let k = 0; k <= 24; k++) { const t = k / 24, u = 1 - t, x = u * u * G.p.x + 2 * u * t * G.c.x + t * t * G.q.x, y = u * u * G.p.y + 2 * u * t * G.c.y + t * t * G.q.y; d = Math.min(d, Math.hypot(X(x) - mx, Y(y) - my)); }
      }
      if (d < bd) { bd = d; best = i; }
    });
    if (best !== null) return { kind: 'edge', i: best };
    const wx = (mx - ox) / s, wy = (my - oy) / s, P = wLayout.pos;
    for (let a = P.length - 1; a >= 0; a--) { const p = P[a]; if (wx >= p.x && wx < p.x + p.w && wy >= p.y && wy < p.y + p.h) return { kind: 'area', a }; }
    return null;
  }
  function edgeText(e) {
    const what = e.kind === 'exit' ? `Exit ${K.DIRS[DIRBIT[e.dir]]}` : e.kind === 'door' ? 'Door' : e.kind === 'warp' ? `Warp object (type $${hex(e.type)})` : `${e.walk ? 'WARPWALK' : 'WARP'} in script $${hex(e.script, 4)}`;
    const src = e.from === null ? (e.code ? `game code ${e.code}` : 'no known starter (boss reward / item)')
      : `area ${e.from}` + (e.index !== null && e.index !== undefined ? `, object #${e.index}` : e.slot !== null && e.slot !== undefined ? `, scene object (slot ${e.slot})` : '');
    return `${what}: ${src} → area ${e.to}, entry E${e.entry}` + (e.cond ? '\nalternate object list: only while its event flag is set' : '') + (e.active ? '' : '\ninactive record: never spawns') +
      (e.broken ? `\nBROKEN: area ${e.to} has no entry E${e.entry}` : '');
  }
  function worldTip(hit, mx, my) {
    const tip = $('wtip'); if (!hit) { tip.style.display = 'none'; return; }
    let t;
    if (hit.kind === 'area') {
      const a = hit.a, A = MODEL.areas[a], out = wEdges.filter(e => e.from === a).length, inn = wEdges.filter(e => e.to === a && e.from !== a).length;
      t = `Area ${a}  ·  ${A.width}×${A.height} metatiles  ·  bank ${A.bank}\n${out} connection${out === 1 ? '' : 's'} out, ${inn} in` + (wReach.has(a) ? '' : '\nnot reachable from area 0 through objects or scripts (entered by game code?)') +
        '\nclick: select (Info tab lists the connections) · double-click: edit the map';
    } else { const e = wEdges[hit.i]; t = edgeText(e) + '\nclick: ' + (e.kind === 'script' ? 'open the script' : e.index !== null && e.index !== undefined ? 'edit the object' : 'open the area'); }
    tip.textContent = t; tip.style.display = 'block';
    const wrap = $('worldwrap'), tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.min(mx + 14, wrap.clientWidth - tw - 4) + 'px'; tip.style.top = Math.min(my + 14, wrap.clientHeight - th - 4) + 'px';
  }
  function worldFit() {
    const wrap = $('worldwrap'), cw = wrap.clientWidth, ch = wrap.clientHeight, P = wLayout.pos;
    const ww = Math.max(...P.map(p => p.x + p.w)), wh = Math.max(...P.map(p => p.y + p.h)), s = Math.max(0.02, Math.min((cw - 30) / ww, (ch - 30) / wh));
    wView = { s, ox: (cw - ww * s) / 2, oy: (ch - wh * s) / 2 };
  }
  function worldCenter(a) {
    const p = wLayout.pos[a], wrap = $('worldwrap');
    if (wView.s < 0.25) wView.s = 0.25;
    wView.ox = wrap.clientWidth / 2 - (p.x + p.w / 2) * wView.s; wView.oy = wrap.clientHeight / 2 - (p.y + p.h / 2) * wView.s;
  }
  function setWorld(on) {
    if (!MODEL) return;
    worldOn = on; $('btnworld').classList.toggle('on', on);
    $('mapwrap').hidden = on; document.querySelector('#mapcol > .tools').hidden = on; $('worldtools').hidden = !on; $('worldwrap').hidden = !on;
    if (on) {
      computeWorld(false);
      if (!wFitted) { worldFit(); wFitted = true; }
      drawWorld(); status('World map: drag to pan, wheel to zoom, hover an area or arrow for details, click to select, double-click to edit the map (W / Esc: back).');
    } else { $('wtip').style.display = 'none'; wHover = null; selectArea(cur, true); }
  }
  // jump to whatever creates a connection: the object record (map view, object selected), the script, or the area
  function openEdgeSource(e) {
    if (e.kind === 'script') { if (e.from !== null && e.from !== cur) selectArea(e.from, false, true); openScript(e.script); return; }
    if (worldOn) setWorld(false);
    selectArea(e.from); listPtr = e.list; sel = { kind: 'obj', i: e.index }; drawOverlay(); buildObjPane(); showTab('p-obj');
    const r = curRecords()[e.index]; if (r) scrollMapTo(r.x, r.y);
  }
  function scrollMapTo(x, y) { const wrap = $('mapwrap'); wrap.scrollTo({ left: x * zoom - wrap.clientWidth / 2, top: y * zoom - wrap.clientHeight / 2 }); }
  // Info tab: the connections of the current area (also used in the world view's side panel)
  function connectionsSection(p) {
    if (!scrInfo) return;
    const E = worldEdges(), out = E.filter(e => e.from === cur), inn = E.filter(e => e.to === cur && e.from !== cur);
    const goArea = n => h('a', { href: '#', onclick: ev => { ev.preventDefault(); selectArea(n, false, false); if (worldOn) drawWorld(); } }, 'area ' + n);
    const what = e => e.kind === 'exit' ? 'exit ' + K.DIRS[DIRBIT[e.dir]].split(' ')[0] : e.kind === 'door' ? 'door' : e.kind === 'warp' ? 'warp $' + hex(e.type) : e.walk ? 'WARPWALK' : 'WARP';
    const srcLink = e => e.kind === 'script' ? h('a', { href: '#', onclick: ev => { ev.preventDefault(); openScript(e.script); } }, 'script $' + hex(e.script, 4))
      : h('a', { href: '#', onclick: ev => { ev.preventDefault(); openEdgeSource(e); } }, 'object #' + e.index);
    const flags = e => (e.cond ? ' (event-flag list)' : '') + (e.active ? '' : ' (inactive)');
    p.append(h('h4', {}, 'Connections ', h('a', { href: '#', onclick: ev => { ev.preventDefault(); setWorld(true); worldCenter(cur); drawWorld(); } }, '(world map)')));
    if (!out.length && !inn.length) p.append(h('div', { class: 'hint' }, 'none: no object or script leads in or out of this area.'));
    out.forEach(e => p.append(h('div', { class: 'conn' + (e.broken ? ' bad' : '') }, h('span', { class: 'k' }, '→ ' + what(e)), ' ', srcLink(e), ' to ', goArea(e.to), ` E${e.entry}`, flags(e), e.broken ? ' - no such entry!' : '')));
    inn.forEach(e => p.append(h('div', { class: 'conn' + (e.broken ? ' bad' : '') }, h('span', { class: 'k' }, '← ' + what(e)), ' ',
      e.from === null ? [e.code ? `game code ${e.code} ` : 'reward / item ', srcLink(e)] : [goArea(e.from), ' ', srcLink(e)], ` → E${e.entry}`, flags(e), e.broken ? ' - no such entry!' : '')));
    if (!W.reachable(E.filter(e => !e.broken), 0, MODEL.areas.length).has(cur)) p.append(h('div', { class: 'warn' }, 'No connection from area 0 reaches this area (it is entered by game code, or not at all).'));
  }
  // incoming connections of one hero entry (Entries tab)
  function entryUsers(entry) {
    return worldEdges().filter(e => e.to === cur && e.entry === entry);
  }

  // ------------------------------------------------------------------ problems (editor/problems.js): one list of what the game will trip over
  function scheduleProblems() { clearTimeout(probTimer); probTimer = setTimeout(updateProblems, 250); }
  function updateProblems() {
    clearTimeout(probTimer); if (!MODEL) return;
    probs = PB.check(MODEL, edits, texts, scripts, { scripts: scriptView(), stock: probStock, code: codeEdits() });
    const c = PB.counts(probs), el = $('probs'), badge = $('probbadge'), n = c.error + c.warn;
    const plural = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
    el.textContent = n ? [c.error ? plural(c.error, 'error') : '', c.warn ? plural(c.warn, 'warning') : ''].filter(Boolean).join(', ') : '✓ no problems';
    el.className = c.error ? 'bad' : c.warn ? 'warn' : 'good';
    el.title = (n ? 'problems in your edits' : 'nothing in your edits that the game will trip over') + (c.info ? `, ${plural(c.info, 'note')}` : '') + ` (+${c.stock} in the original game). Click: Problems tab`;
    badge.textContent = n ? String(n) : ''; badge.className = 'badge' + (c.error ? '' : ' warn');
    buildProbPane();
  }
  function buildProbPane() {
    const p = $('p-prob'); if (!MODEL) return; p.innerHTML = '';
    const mine = probs.filter(x => !x.stock), stock = probs.filter(x => x.stock);
    p.append(h('div', { class: 'hint' }, 'Everything in the edited state that the game will trip over; click an item to jump to it. ' +
      '✖ = Save ROM refuses, ⚠ = the ROM saves but the game misbehaves, ℹ = note. Updated after every edit.'));
    const item = x => h('div', { class: 'prob ' + x.sev }, h('span', { class: 'ic' }, { error: '✖', warn: '⚠', info: 'ℹ' }[x.sev]),
      x.target ? h('a', { href: '#', onclick: ev => { ev.preventDefault(); goProblem(x); } }, x.text) : h('span', {}, x.text));
    if (!mine.length) p.append(h('div', { class: 'good', style: 'margin:6px 0' }, '✓ No problems in your edits.'));
    [['error', 'Save ROM refuses'], ['warn', 'Warnings'], ['info', 'Notes']].forEach(([sev, title]) => {
      const l = mine.filter(x => x.sev === sev); if (!l.length) return;
      p.append(h('h4', {}, `${title} (${l.length})`), ...l.map(item));
    });
    if (stock.length) {
      const d = h('details', { open: probStockOpen ? 'open' : false, ontoggle: () => { probStockOpen = d.open; } }, h('summary', {}, `Also in the original game (${stock.length}): areas entered only by game code, a stale exit, placeholder entries`), ...stock.map(item));
      p.append(d);
    }
  }
  // jump to what a problem is about: the object / hero entry (selected, map scrolled to it), a map cell (marked), the area (Info tab), a script op, a message
  function goProblem(x) {
    const t = x.target; if (!t) return;
    if (t.kind === 'script') { openScript(t.addr); return; }
    if (t.kind === 'text') { curText = t.id; buildTextPane(); showTab('p-text'); return; }
    if (t.kind === 'type') { showType(t.type, t.site); return; }
    if (t.kind === 'preset') { showPreset(t.area, t.site); return; }
    if (t.kind === 'tweak') { showTweak(t.id); return; }
    if (t.kind === 'area') { selectArea(t.area); showTab('p-info'); return; }
    if (worldOn) setWorld(false);
    if (t.kind === 'obj') {
      selectArea(t.area); listPtr = t.list; sel = { kind: 'obj', i: t.index }; drawOverlay(); buildObjPane(); showTab('p-obj');
      const r = curRecords()[t.index]; if (r) scrollMapTo(r.x, r.y);
    } else if (t.kind === 'ent') {
      selectArea(t.area); sel = { kind: 'ent', i: t.i }; drawOverlay(); buildEntPane(); showTab('p-ent');
      const e = ed().entries[t.i]; if (e) scrollMapTo(e.x, e.y);
    } else if (t.kind === 'cell') {
      selectArea(t.area); mark = { area: t.area, x: t.x, y: t.y }; drawOverlay(); scrollMapTo(t.x * 16 + 8, t.y * 16 + 8); status(x.text);
    }
  }

  // ------------------------------------------------------------------ wiring
  const activePane = () => { const p = document.querySelector('.pane.on'); return p ? p.id : null; };
  function showTab(id) { document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.pane === id)); document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === id)); }
  function syncToolButtons() { document.querySelectorAll('#toolbtns button').forEach(b => b.classList.toggle('on', b.dataset.tool === tool)); }
  function readFile(file, asText, cb) { const r = new FileReader(); r.onload = () => cb(asText ? r.result : new Uint8Array(r.result)); asText ? r.readAsText(file) : r.readAsArrayBuffer(file); }

  $('btnrom').onclick = $('welcomeload').onclick = () => $('romfile').click();
  $('romfile').onchange = e => { const f = e.target.files[0]; if (f) readFile(f, false, b => loadRom(b, f.name)); e.target.value = ''; };
  $('btnproj').onclick = () => { if (MODEL) $('projfile').click(); };
  $('projfile').onchange = e => { const f = e.target.files[0]; if (f) readFile(f, true, openProject); e.target.value = ''; };
  $('saverom').onclick = saveRom; $('saveproj').onclick = saveProject; $('fitshare').onclick = applyMapToSharers;
  $('probs').onclick = () => { if (MODEL) { updateProblems(); showTab('p-prob'); } };
  $('btnworld').onclick = () => setWorld(!worldOn);
  ['wexit', 'wdoor', 'wscript', 'wcond', 'wonly', 'wreach'].forEach(id => $(id).onchange = drawWorld);
  $('wfit').onclick = () => { worldFit(); drawWorld(); };
  $('wrelayout').onclick = () => { computeWorld(true); worldFit(); drawWorld(); };
  const wc = $('world');
  wc.addEventListener('mousedown', ev => { if (ev.button !== 0 || !wLayout) return; wDrag = { x: ev.clientX, y: ev.clientY, ox: wView.ox, oy: wView.oy, moved: false }; wc.classList.add('pan'); });
  window.addEventListener('mousemove', ev => {
    if (!worldOn) return;
    if (wDrag) {
      const dx = ev.clientX - wDrag.x, dy = ev.clientY - wDrag.y; if (Math.abs(dx) + Math.abs(dy) > 3) wDrag.moved = true;
      if (wDrag.moved) { wView.ox = wDrag.ox + dx; wView.oy = wDrag.oy + dy; $('wtip').style.display = 'none'; drawWorld(); }
      return;
    }
    if (ev.target !== wc) return;
    const r = wc.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, hit = worldHit(mx, my);
    const same = JSON.stringify(hit) === JSON.stringify(wHover); wHover = hit; worldTip(hit, mx, my); if (!same) drawWorld();
  });
  window.addEventListener('mouseup', ev => {
    if (!wDrag) return; const d = wDrag; wDrag = null; wc.classList.remove('pan'); if (d.moved) return;
    const r = wc.getBoundingClientRect(), hit = worldHit(ev.clientX - r.left, ev.clientY - r.top); if (!hit) return;
    if (hit.kind === 'area') { selectArea(hit.a, false, true); showTab('p-info'); }
    else {
      const e = wEdges[hit.i];
      if (e.from === null) openScript(e.script);
      else if (e.kind === 'script' || (e.index !== null && e.index !== undefined)) openEdgeSource(e);
      else { selectArea(e.from, false, true); showTab('p-info'); }
    }
  });
  wc.addEventListener('dblclick', ev => { const r = wc.getBoundingClientRect(), hit = worldHit(ev.clientX - r.left, ev.clientY - r.top); if (hit && hit.kind === 'area') { selectArea(hit.a, false, true); setWorld(false); } });
  wc.addEventListener('mouseleave', () => { if (wHover) { wHover = null; $('wtip').style.display = 'none'; drawWorld(); } });
  wc.addEventListener('wheel', ev => {
    ev.preventDefault(); const r = wc.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const s0 = wView.s, s1 = Math.max(0.02, Math.min(4, s0 * Math.exp(-ev.deltaY * 0.0015)));
    wView.ox = mx - (mx - wView.ox) * s1 / s0; wView.oy = my - (my - wView.oy) * s1 / s0; wView.s = s1; drawWorld();
  }, { passive: false });
  window.addEventListener('resize', drawWorld);
  // side panel width: drag the splitter (remembered), double-click = default / wide
  { const sp = $('splitter'), side = $('side'), DEF = 380, KEY = 'sylvan.sideWidth';
    const clamp = w => Math.max(300, Math.min(window.innerWidth - 320, Math.round(w)));
    const setW = (w, save) => { side.style.width = clamp(w) + 'px'; if (save) try { localStorage.setItem(KEY, String(clamp(w))); } catch (e) { /* storage off */ } if (worldOn) drawWorld(); };
    try { const w = +localStorage.getItem(KEY); if (w) setW(w, false); } catch (e) { /* storage off */ }
    let drag = null;
    sp.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, w: side.getBoundingClientRect().width }; sp.setPointerCapture(ev.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing'); });
    sp.addEventListener('pointermove', ev => { if (drag) setW(drag.w + (drag.x - ev.clientX), false); });
    const end = () => { if (!drag) return; drag = null; sp.classList.remove('drag'); document.body.classList.remove('resizing'); setW(side.getBoundingClientRect().width, true); };
    sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => setW(side.getBoundingClientRect().width > DEF + 20 ? DEF : Math.max(DEF, window.innerWidth * 0.5), true));
    window.addEventListener('resize', () => { if (side.style.width) side.style.width = clamp(parseFloat(side.style.width)) + 'px'; });
    sideWidth = w => { if (w === undefined) return side.getBoundingClientRect().width; setW(w, true); return side.getBoundingClientRect().width; };
  }
  $('areasel').onchange = e => selectArea(+e.target.value);
  $('prev').onclick = () => MODEL && selectArea((cur + MODEL.areas.length - 1) % MODEL.areas.length);
  $('next').onclick = () => MODEL && selectArea((cur + 1) % MODEL.areas.length);
  $('undo').onclick = () => doUndo(undoStack, redoStack); $('redo').onclick = () => doUndo(redoStack, undoStack);
  $('zoom').onchange = e => { zoom = +e.target.value; if (MODEL) { drawMap(); drawOverlay(); } };
  ['chkgrid', 'chkobj', 'chkspr', 'chkent', 'chkid', 'chkcol'].forEach(id => $(id).onchange = () => MODEL && drawOverlay());
  document.querySelectorAll('#toolbtns button').forEach(b => b.onclick = () => { tool = b.dataset.tool; syncToolButtons(); });
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.pane));
  $('palette').onclick = e => { const r = $('palette').getBoundingClientRect(), i = Math.floor((e.clientY - r.top) / 36) * 8 + Math.floor((e.clientX - r.left) / 36); if (art && i >= 0 && i < art.metas.length) { brush = i; drawPalette(); } };
  const ov = $('ov'); ov.addEventListener('mousedown', onDown); window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp); ov.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    if (!MODEL || /INPUT|SELECT|TEXTAREA/.test((e.target.tagName || ''))) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z') { e.preventDefault(); doUndo(undoStack, redoStack); } else if (e.ctrlKey && (k === 'y' || (e.shiftKey && k === 'z'))) { e.preventDefault(); doUndo(redoStack, undoStack); }
    else if (e.ctrlKey && k === 's') { e.preventDefault(); saveProject(); }
    else if (!e.ctrlKey && k === 'w') setWorld(!worldOn);
    else if (worldOn && k === 'escape') setWorld(false);
    else if (worldOn && k === 'f') { worldFit(); drawWorld(); }
    else if (worldOn) return;
    else if (!e.ctrlKey && { b: 'paint', g: 'fill', i: 'pick', v: 'move', a: 'add' }[k]) { tool = { b: 'paint', g: 'fill', i: 'pick', v: 'move', a: 'add' }[k]; syncToolButtons(); }
    else if (activePane() === 'p-script' && e.altKey && (k === 'arrowleft' || k === 'arrowright')) { e.preventDefault(); scriptNav(k === 'arrowleft' ? -1 : 1); }
    else if (activePane() === 'p-code' && e.altKey && (k === 'arrowleft' || k === 'arrowright')) { e.preventDefault(); codeNav(k === 'arrowleft' ? -1 : 1); }
    else if (activePane() === 'p-script' && curOp !== null && (k === 'arrowup' || k === 'arrowdown')) {
      e.preventDefault(); const ops = opsOf(blockOf(curScr)), i = ops.findIndex(o => o.addr === curOp), j = i + (k === 'arrowup' ? -1 : 1);
      if (j >= 0 && j < ops.length) selectScriptOp(ops[j].addr);
    }
    else if (activePane() === 'p-script' && curOp !== null && k === 'escape') selectScriptOp(null);
    else if (k === 'delete') deleteSelected();
    else if (k.startsWith('arrow') && sel.kind) { e.preventDefault(); const s = e.shiftKey ? 8 : 1, r = target(sel), before = { ...r }; r.x += { arrowleft: -s, arrowright: s }[k] || 0; r.y += { arrowup: -s, arrowdown: s }[k] || 0; pushUndo(recUndo(sel, before, { ...r })); }
    else if (k === '+' || k === '=') { const z = Math.min(4, zoom + 1); $('zoom').value = z; zoom = z; drawMap(); drawOverlay(); } else if (k === '-') { const z = Math.max(1, zoom - 1); $('zoom').value = z; zoom = z; drawMap(); drawOverlay(); }
  });
  window.addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  const wl = $('welcome');
  ['dragover', 'dragenter'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); if (!MODEL) wl.classList.add('drag'); }));
  document.addEventListener('dragleave', () => wl.classList.remove('drag'));
  document.addEventListener('drop', e => { e.preventDefault(); wl.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (!f) return; readFile(f, /\.json$/i.test(f.name), d => /\.json$/i.test(f.name) ? (MODEL ? openProject(d) : alert('Load the ROM first.')) : loadRom(d, f.name)); });

  // ------------------------------------------------------------------ help (editor/help.js): F1 / ? / Help button, opens at the current tab
  const HELP = window.SYLHELP;
  let helpCur = 'start';
  function helpOpen(id) {
    const w = $('help'), q = $('helpq');
    if (!id) { const p = document.querySelector('.pane.on'); id = MODEL && p ? HELP.forTab(p.id).id : 'start'; if (worldOn) id = 'worldmap'; }
    w.hidden = false; q.value = ''; helpRender('', id); q.focus();
  }
  function helpClose() { $('help').hidden = true; }
  function helpRender(query, id) {
    const nav = $('helpnav'), body = $('helpbody'), list = query ? HELP.search(query) : HELP.SECTIONS, here = document.querySelector('.pane.on');
    const hereId = MODEL && here ? HELP.forTab(here.id).id : null;
    nav.innerHTML = ''; body.innerHTML = '';
    if (!list.length) { body.append(h('div', { class: 'none' }, 'Nothing found for "' + query + '".')); return; }
    list.forEach(s => nav.append(h('a', { href: '#', 'data-id': s.id, class: (s.id === hereId ? 'here' : ''), title: s.id === hereId ? 'the tab you are on' : '', onclick: ev => { ev.preventDefault(); helpGo(s.id); } }, s.title)));
    body.innerHTML = list.map(HELP.sectionHtml).join('');
    helpGo(list.some(s => s.id === id) ? id : list[0].id, true);
  }
  function helpGo(id, instant) {
    helpCur = id;
    document.querySelectorAll('#helpnav a').forEach(a => a.classList.toggle('on', a.dataset.id === id));
    const t = document.getElementById('help-' + id); if (t) t.scrollIntoView({ block: 'start', behavior: instant ? 'auto' : 'smooth' });
  }
  $('btnhelp').onclick = () => helpOpen(); $('tabhelp').onclick = () => helpOpen(); $('helpclose').onclick = helpClose;
  $('welcomehelp').onclick = ev => { ev.preventDefault(); helpOpen('start'); };
  $('help').addEventListener('mousedown', ev => { if (ev.target === $('help')) helpClose(); });
  $('helpq').addEventListener('input', ev => helpRender(ev.target.value.trim(), helpCur));
  $('helpbody').addEventListener('click', ev => { const a = ev.target.closest('a[data-help]'); if (a) { ev.preventDefault(); if ($('helpq').value) helpRender('', a.dataset.help); else helpGo(a.dataset.help); } });
  $('helpbody').addEventListener('scroll', () => {            // the section in view is marked in the contents
    const b = $('helpbody'), hs = [...b.querySelectorAll('h3')]; let id = null;
    for (const x of hs) if (x.offsetTop - b.offsetTop <= b.scrollTop + 30) id = x.id.slice(5);
    if (id) document.querySelectorAll('#helpnav a').forEach(a => a.classList.toggle('on', a.dataset.id === id));
  });
  window.addEventListener('keydown', e => {                   // works before a ROM is loaded, too
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName || '');
    if (!$('help').hidden) { e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); helpClose(); } else if (e.key === 'F1') e.preventDefault(); return; }   // no editor shortcuts while the help is open
    if (e.key === 'F1' || (e.key === '?' && !typing)) { e.preventDefault(); e.stopImmediatePropagation(); helpOpen(); }
  }, true);

  // test / scripting hooks (used by tools/test_editor.js)
  window.ED = {
    setText: (id, v) => { setText(id, v); buildTextPane(); }, get texts() { return texts; }, selectText: id => { curText = id; buildTextPane(); },
    world: { set: setWorld, get on() { return worldOn; }, get edges() { return wEdges; }, get layout() { return wLayout; }, get adjacent() { return wAdj; }, get view() { return wView; }, hit: worldHit, fit: worldFit, centre: worldCenter, get thumbs() { return Object.keys(wThumbs).length; } },
    loadRom, selectArea, spriteFor: r => { const s = spriteFor(r); return s && { w: s.cv.width, h: s.cv.height, ox: s.ox, oy: s.oy }; }, setTool: t => { tool = t; syncToolButtons(); }, setBrush: b => { brush = b; drawPalette(); },
    get state() { return { cur, tool, brush, zoom, listPtr, sel, undo: undoStack.length, redo: redoStack.length, dirty: isDirty() }; },
    get model() { return MODEL; }, get edits() { return edits; }, cell: (x, y) => ed().cells[y * area().width + x],
    select: (kind, i) => { sel = { kind, i }; drawOverlay(); buildObjPane(); buildEntPane(); },
    get problems() { return probs; }, updateProblems, updateFit, applyMapToSharers, goProblem, get mark() { return mark; },
    sideWidth: w => sideWidth(w), scriptNav, selectScriptOp, get scriptHistory() { return { back: scrBack.length, fwd: scrFwd.length }; }, codeNav, get codeXrefs() { return codeXref; },
    help: { open: helpOpen, close: helpClose, go: helpGo, get open_() { return !$('help').hidden; }, get current() { return helpCur; } },
    get stats() { return stats; }, setStat, showType, showPreset, get tweaks() { return tweaks; }, setTweak, showTweak, openCode, get codeAt() { return codeAt; }, codeGo,
    openScript, get scriptBlocks() { return scrBlocks; }, get scripts() { return scripts; }, setScriptOp, selectOp: a => selectScriptOp(a), setMusic, play: playSound, stop: stopAudio, sound: sndData, get playing() { return playing && playing.id; }, buildRom, projectJson, openProject, addObject, deleteSelected, undo: () => doUndo(undoStack, redoStack), redo: () => doUndo(redoStack, undoStack),
    pointer: (type, mx, my) => { const r = $('ov').getBoundingClientRect(); const ev = { clientX: r.left + mx * zoom, clientY: r.top + my * zoom, button: 0, shiftKey: false }; ({ down: onDown, move: onMove, up: onUp })[type](ev); },
  };
})();
