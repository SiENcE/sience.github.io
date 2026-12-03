// UI of the Buck Rogers DOS editor: game folder loading, tabs, undo/redo, project JSON, ZIP of changed files.
// Data: BRD (data.js), edits: BRE (edits.js), builder: BRB (build.js), codec: BRCodec, language: BRI (i18n.js).
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.BRCodec, D = window.BRD, E_ = window.BRE, B = window.BRB, I = window.BRI, G = window.BRG, L = window.BRECL, GEO = window.BRGEO, R = window.BRREC, W = window.BRWORLD;
  const tx = s => I.tx(s), hex = D.hex;

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    const add = c => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else e.append(c instanceof Node ? c : String(c)); };
    kids.forEach(add);
    return e;
  }

  const st = { tab: 'maps', id: null, P: null, E: null, savedSnap: '', arch: { file: null, rec: null, all: false },
    gfx: { file: null, rec: null, frame: 0, scale: 3, ega: false, anim: false, timer: null },
    map: { m: null, x: 7, y: 13, facing: 0, events: true, mirror: true },
    scr: { file: null, id: null, hi: null }, text: { file: 'all', q: '', sel: null },
    mon: { id: null, openItem: null }, items: { i: 1 }, exe: { t: null }, world: { sel: null }, save: null };
  const TABS_WITH_LIST = { save: true, archives: true, gfx: true, maps: true, scripts: true, text: true, monsters: true, items: true, exetext: true };

  function status(msg, cls) { const s = $('status'); s.textContent = msg; s.className = cls || ''; s.title = msg; }
  const snap = () => st.E ? JSON.stringify(st.E.edits) : '';
  const dirty = () => !!st.E && snap() !== st.savedSnap;
  function download(name, data, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ============================================================================================ loading
  // entries: [{path, file}] with paths relative to the chosen folder; the game files are the top level of the folder
  // that holds START.EXE / GAME.OVR (so choosing a parent folder works too)
  async function openEntries(entries) {
    const norm = entries.map(e => ({ parts: e.path.replace(/\\/g, '/').split('/').filter(Boolean), file: e.file }));
    const anchor = norm.find(e => /^(GAME\.OVR|START\.EXE|ECL1\.DAX)$/i.test(e.parts[e.parts.length - 1]));
    const dirDepth = anchor ? anchor.parts.length - 1 : 0, prefix = anchor ? anchor.parts.slice(0, dirDepth).join('/') : '';
    const files = {};
    for (const e of norm) {
      if (e.parts.slice(0, dirDepth).join('/') !== prefix) continue;
      const rel = e.parts.slice(dirDepth).join('/').toUpperCase();
      if (rel.split('/').length > 2) continue;
      files[rel] = new Uint8Array(await e.file.arrayBuffer());
    }
    const id = D.identify(files);
    if (!id.ok) {
      const msg = tx('This is not a supported game folder') + ':\n' + id.problems.map(p => '• ' + p).join('\n');
      $('welcomeErr').textContent = msg; status(msg.replace(/\n/g, ' '), 'bad'); return;
    }
    if (dirty() && !confirm(tx('Discard the unsaved edits and load another game folder?'))) return;
    const t0 = performance.now();
    const P = D.parse(files), E = E_.create(P);
    st.id = id; st.P = P; st.E = E; st.arch = { file: Object.keys(P.archives)[0], rec: null, all: false }; st.map.m = null; st.scr.file = null; st.text = { file: 'all', q: '', sel: null }; st.gfxCache = {}; st.eclCache = {}; st.textBase = {}; st.namesKey = undefined; st.mon = { id: null, openItem: null }; st.items = { i: 1 }; st.exe = { t: null }; st.world = { sel: null }; st.worldKey = undefined; st.save = null;
    E.listeners.push(onChange);
    st.savedSnap = snap();
    $('welcome').hidden = true; $('welcomeErr').textContent = '';
    $('gamename').textContent = prefix || '(folder)';
    ['btnproj', 'saveproj', 'savezip'].forEach(b => { $(b).disabled = false; });
    updateEditUi(); showTab(st.tab);
    const nrec = Object.values(P.archives).reduce((a, x) => a + x.records.length, 0);
    status(tx('Game loaded') + ': ' + Object.keys(P.archives).length + ' ' + tx('archives') + ', ' + nrec + ' ' + tx('records') + ', ' +
      id.known + '/' + id.total + ' ' + tx('files known') + (id.warnings.length ? ' – ' + id.warnings.join('; ') : '') +
      ' (' + Math.round(performance.now() - t0) + ' ms)', id.warnings.length || P.errors.length ? 'warn' : 'good');
  }
  function fromFileList(list) { return [...list].map(f => ({ path: f.webkitRelativePath || f.name, file: f })); }
  async function fromDrop(dt) {
    const out = [], walk = async (entry, path) => {
      if (entry.isFile) { const f = await new Promise((res, rej) => entry.file(res, rej)); out.push({ path: path + entry.name, file: f }); }
      else if (entry.isDirectory) {
        const rd = entry.createReader(); let batch;
        do { batch = await new Promise((res, rej) => rd.readEntries(res, rej)); for (const e of batch) await walk(e, path + entry.name + '/'); } while (batch.length);
      }
    };
    const items = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (items.length) { for (const e of items) await walk(e, ''); return out; }
    return fromFileList(dt.files);
  }

  // ============================================================================================ edits
  function onChange() { updateEditUi(); render(); }
  function updateEditUi() {
    const E = st.E;
    $('btnUndo').disabled = !E || !E.undo.length; $('btnRedo').disabled = !E || !E.redo.length;
    $('edcount').textContent = E && E_.count(E) ? E_.count(E) + ' ' + tx('edits') : '';
    const pr = E ? B.problems(E) : [], err = pr.filter(p => p.sev === 'error').length, warn = pr.length - err;
    const tb = document.querySelector('#tabs button[data-tab=problems]');
    tb.textContent = tx('Problems');
    if (err) tb.append(h('span', { class: 'badge' }, err)); else if (warn) tb.append(h('span', { class: 'badge w' }, warn));
  }

  // ============================================================================================ tabs
  function showTab(t) {
    st.tab = t;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('#side .pane').forEach(p => p.classList.toggle('on', p.id === 'l-' + t));
    document.querySelectorAll('#detail .pane').forEach(p => p.classList.toggle('on', p.id === 'd-' + t));
    $('main').classList.toggle('nolist', !TABS_WITH_LIST[t]);
    render();
  }
  function render() {
    if (!st.P) return;
    if (st.gfx.timer && st.tab !== 'gfx') { clearInterval(st.gfx.timer); st.gfx.timer = null; st.gfx.anim = false; }
    ({ save: renderSave, world: renderWorld, monsters: renderMonsters, items: renderItems, exetext: renderExeText, maps: renderMaps, scripts: renderScripts, text: renderText, archives: renderArchives, gfx: renderGfx, problems: renderProblems, info: renderInfo })[st.tab]();
  }

  // ---------------------------------------------------------------------------------------- archives (raw records)
  function renderArchives() {
    const P = st.P, E = st.E, a = st.arch;
    const l = $('l-archives'); l.textContent = '';
    const tb = h('tbody');
    for (const name of Object.keys(P.archives)) {
      const x = P.archives[name], ed = x.records.some(r => E_.isEdited(E, name, r.id));
      tb.append(h('tr', { class: name === a.file ? 'sel' : '', onclick: () => { a.file = name; a.rec = null; a.all = false; render(); } },
        h('td', { class: ed ? 'ed' : '' }, name), h('td', null, tx(x.kind)), h('td', { class: 'num' }, x.records.length)));
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', null, tx('Archive')), h('th', null, tx('Content')), h('th', { class: 'num' }, '#'))), tb));

    const d = $('d-archives'); d.textContent = '';
    const x = P.archives[a.file]; if (!x) return;
    d.append(h('h3', null, x.name + ' – ' + tx(x.kind) + ', ' + x.size + ' bytes'));
    const rt = h('tbody');
    for (const r of x.records) {
      const cur = E_.getRecord(E, x.name, r.id), ed = E_.isEdited(E, x.name, r.id);
      rt.append(h('tr', { class: r.id === a.rec ? 'sel' : '', onclick: () => { a.rec = r.id; a.all = false; render(); } },
        h('td', { class: 'num' + (ed ? ' ed' : '') }, r.id), h('td', { class: 'num' }, cur.length), h('td', { class: 'num' }, r.comp.length), h('td', { class: 'ed' }, ed ? tx('edited') : '')));
    }
    d.append(h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', { class: 'num' }, tx('Record')), h('th', { class: 'num' }, tx('Size')), h('th', { class: 'num' }, tx('packed')), h('th'))), rt));
    if (a.rec === null) return;
    const base = E_.baseRecord(E, x.name, a.rec), cur = E_.getRecord(E, x.name, a.rec);
    const imp = h('input', { type: 'file', hidden: true, onchange: async ev => {
      const f = ev.target.files[0]; if (!f) return; ev.target.value = '';
      E_.setRecord(E, x.name, a.rec, new Uint8Array(await f.arrayBuffer())); status(tx('Record imported') + ': ' + x.name + ' #' + a.rec, 'good');
    } });
    d.append(h('h4', null, x.name + ' #' + a.rec + ' (' + cur.length + ' bytes)'),
      h('div', { class: 'grp' },
        h('button', { onclick: () => download(x.name.replace('.DAX', '') + '_' + a.rec + '.bin', cur) }, tx('Export record (.bin)')),
        h('button', { onclick: () => imp.click() }, tx('Import record (.bin)…')), imp,
        h('button', { disabled: !E_.isEdited(E, x.name, a.rec), onclick: () => E_.revertRecord(E, x.name, a.rec) }, tx('Revert record'))),
      h('p', { class: 'hint' }, tx('Raw decompressed record bytes. Import replaces the whole record; the format tabs check what they edit, this one only checks the size.')),
      hexView(cur, base, a.all ? cur.length : 4096));
    if (!a.all && cur.length > 4096) d.append(h('p', { class: 'hint' }, '4096 ' + tx('shown') + ', ' + (cur.length - 4096) + ' ' + tx('more bytes') + ' – ', h('a', { class: 'lnk', onclick: () => { a.all = true; render(); } }, tx('show all'))));
  }
  function hexView(cur, base, limit) {
    const pre = h('div', { class: 'hex' });
    for (let o = 0; o < Math.min(cur.length, limit); o += 16) {
      const row = [h('span', { style: 'color:#778' }, o.toString(16).padStart(5, '0') + '  ')];
      let asc = '';
      for (let i = 0; i < 16; i++) {
        const p = o + i;
        if (p >= cur.length) { row.push('   '); continue; }
        const v = cur[p], chg = !base || p >= base.length || base[p] !== v;
        row.push(h('span', { class: chg ? 'chg' : '' }, v.toString(16).padStart(2, '0')), i === 7 ? '  ' : ' ');
        asc += v >= 32 && v < 127 ? String.fromCharCode(v) : '.';
      }
      row.push(' ' + asc + '\n'); pre.append(...row);
    }
    return pre;
  }

  // ---------------------------------------------------------------------------------------- graphics
  const gfxArchives = () => Object.keys(st.P.archives).filter(n => st.P.archives[n].records.some(r => G.recordKind(n, r.id)));
  const rawLoader = (arc, id) => E_.getRecord(st.E, arc + '.DAX', id);
  function gfxDecoded(file, id) {
    const key = file + '#' + id + '#' + (E_.isEdited(st.E, file, id) ? st.E.edits.rec[file + '#' + id].length + ':' + st.E.edits.rec[file + '#' + id].slice(-24) : 'o');
    st.gfxCache = st.gfxCache || {};
    if (!(key in st.gfxCache)) {
      try { st.gfxCache[key] = G.decodeRecord(file, id, E_.getRecord(st.E, file, id)); } catch (e) { st.gfxCache[key] = { error: e.message }; }
    }
    return st.gfxCache[key];
  }
  function gfxPalette(file, id, rec) {
    const comp = G.companionRecords(file, id, rawLoader);
    return G.toRgb8(st.gfx.ega ? G.egaDisplayPalette(rec, comp) : G.displayPalette(rec, comp));
  }
  function drawFrame(rec, i, pal8, transp, scale) {
    const font = rec.kind === 'font', w = font ? 8 : rec.width * 8, h = font ? 8 : rec.height;
    const img = font ? G.fontRgba(rec.glyphs[i]) : G.frameRgba(rec.frames[i], w, h, pal8, transp);
    const cv = h_canvas(w, h, img), out = document.createElement('canvas');
    out.width = w * scale; out.height = h * scale;
    const cx = out.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(cv, 0, 0, out.width, out.height);
    return out;
  }
  function h_canvas(w, h, img) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').putImageData(new ImageData(img.rgba, w, h), 0, 0); return cv;
  }
  function renderGfx() {
    const g = st.gfx, P = st.P, E = st.E;
    const files = gfxArchives();
    if (!g.file || !files.includes(g.file)) { g.file = files[0]; g.rec = null; }
    const l = $('l-gfx'); l.textContent = '';
    const tb = h('tbody');
    for (const name of files) {
      const x = P.archives[name];
      for (const r of x.records) {
        if (!G.recordKind(name, r.id)) continue;
        const ed = E_.isEdited(E, name, r.id), d = gfxDecoded(name, r.id), sel = name === g.file && r.id === g.rec;
        const desc = d.error ? d.error : d.kind === 'font' ? 'font, ' + d.glyphs.length + ' glyphs' : (d.width * 8) + '×' + d.height + (d.frames.length > 1 ? ' ×' + d.frames.length : '');
        tb.append(h('tr', { class: sel ? 'sel' : '', onclick: () => { g.file = name; g.rec = r.id; g.frame = 0; stopAnim(); render(); } },
          h('td', { class: ed ? 'ed' : '' }, name.replace('.DAX', '')), h('td', { class: 'num' + (ed ? ' ed' : '') }, r.id), h('td', { class: d.error ? 'bad' : '' }, desc)));
      }
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', null, tx('Archive')), h('th', { class: 'num' }, tx('Record')), h('th', null, tx('Size')))), tb));
    const sel = l.querySelector('tr.sel'); if (sel && !g.scrolled) { sel.scrollIntoView({ block: 'center' }); g.scrolled = true; }

    const d = $('d-gfx'); d.textContent = '';
    if (g.rec === null) { d.append(h('p', { class: 'hint' }, tx('Choose a picture on the left.'))); return; }
    const rec = gfxDecoded(g.file, g.rec);
    if (rec.error) { d.append(h('p', { class: 'bad' }, rec.error)); return; }
    const transp = G.transparentIndex(g.file, g.rec), pal8 = rec.kind === 'font' ? null : gfxPalette(g.file, g.rec, rec);
    const n = rec.kind === 'font' ? rec.glyphs.length : rec.frames.length;
    if (g.frame >= n) g.frame = 0;
    const kindTxt = { pic: tx('picture / tile set'), anim: rec.isSprite ? tx('3-D sprite (distance 1-3)') : tx('animation'), font: tx('font') }[rec.kind];
    d.append(h('h3', null, g.file + ' #' + g.rec + ' – ' + kindTxt + (E_.isEdited(E, g.file, g.rec) ? ' (' + tx('edited') + ')' : '')));
    const scaleSel = h('select', { onchange: ev => { g.scale = +ev.target.value; render(); } }, [1, 2, 3, 4, 6].map(s => h('option', { value: s, selected: s === g.scale }, s + '×')));
    const tools = h('div', { class: 'grp' }, tx('Zoom'), scaleSel);
    if (rec.kind !== 'font') tools.append(h('label', null, h('input', { type: 'checkbox', checked: g.ega, onchange: ev => { g.ega = ev.target.checked; render(); } }), ' ' + tx('EGA colours')));
    if (rec.kind === 'anim' && !rec.isSprite && n > 1) tools.append(h('button', { class: g.anim ? 'on' : '', onclick: () => { g.anim ? stopAnim() : startAnim(rec); render(); } }, g.anim ? tx('Stop') : tx('Play')));
    if (rec.kind !== 'font') {
      tools.append(h('button', { onclick: () => exportFrame(rec, pal8, transp) }, tx('Export frame (PNG)')));
      const imp = h('input', { type: 'file', accept: 'image/png', hidden: true, onchange: ev => { const f = ev.target.files[0]; ev.target.value = ''; if (f) importFrame(f, rec, pal8, transp); } });
      tools.append(h('button', { onclick: () => imp.click() }, tx('Import frame (PNG)…')), imp);
      tools.append(h('button', { disabled: !E_.isEdited(E, g.file, g.rec), onclick: () => E_.revertRecord(E, g.file, g.rec) }, tx('Revert record')));
    }
    d.append(tools);
    // big view of the current frame
    d.append(h('div', { style: 'margin:6px 0' }, drawFrame(rec, g.frame, pal8, transp, rec.kind === 'font' ? 6 : g.scale)));
    const info = [];
    if (rec.kind !== 'font') {
      info.push(tx('Frame') + ' ' + g.frame + ' / ' + n + ' · ' + (rec.width * 8) + '×' + rec.height + ' px · ' + tx('colours') + ' ' + hex(rec.palFirst) + '–' + hex(rec.palFirst + rec.palette.length - 1) + (transp !== null ? ' · ' + tx('transparent') + ' ' + transp : ''));
      if (rec.kind === 'anim') info.push(tx('key frame') + ' ' + rec.keyFrame + ' · ' + tx('loop from') + ' ' + rec.loopStart + ' · ' + tx('delays') + ' ' + rec.delays.join(', ') + ' (×10 ' + tx('ticks') + ')');
    } else info.push(tx('Glyph') + ' ' + g.frame + ' (' + hex(g.frame) + ')');
    d.append(h('p', { class: 'hint' }, info.join(' · ')));
    // all frames
    const fr = h('div', { id: 'gfxFrames' });
    const tscale = rec.kind === 'font' ? 3 : (rec.width * 8 > 160 ? 1 : 2), max = Math.min(n, 400);
    for (let i = 0; i < max; i++) {
      const c = drawFrame(rec, i, pal8, transp, tscale); c.title = String(i);
      if (i === g.frame) c.classList.add('sel');
      c.onclick = () => { g.frame = i; stopAnim(); render(); };
      fr.append(c);
    }
    d.append(fr);
    if (n > max) d.append(h('p', { class: 'hint' }, max + ' / ' + n + ' ' + tx('shown')));
    if (pal8) {
      const sw = h('div', { class: 'swatches' });
      for (let i = 0; i < rec.palette.length; i++) { const v = pal8[rec.palFirst + i]; sw.append(h('span', { title: hex(rec.palFirst + i) + ': ' + rec.palette[i].join(','), style: 'background:rgb(' + v.join(',') + ')' })); }
      d.append(h('h4', null, tx('Palette of the record')), sw);
    }
  }
  function stopAnim() { const g = st.gfx; if (g.timer) clearTimeout(g.timer); g.timer = null; g.anim = false; }
  function startAnim(rec) {
    const g = st.gfx; g.anim = true;
    // MenuCore's loop: frame shows delay*10 ticks (BIOS timer, 18.2 Hz – inferred), then next; after the last back to loopStart
    const step = () => {
      if (!g.anim) return;
      g.frame = g.frame + 1 >= rec.frames.length ? rec.loopStart : g.frame + 1;
      render();
      g.timer = setTimeout(step, Math.max(55, rec.delays[g.frame] * 10 * 55));
    };
    g.timer = setTimeout(step, Math.max(55, rec.delays[g.frame] * 10 * 55));
  }
  function exportFrame(rec, pal8, transp) {
    const g = st.gfx, w = rec.width * 8, cv = h_canvas(w, rec.height, G.frameRgba(rec.frames[g.frame], w, rec.height, pal8, transp));
    cv.toBlob(b => download(g.file.replace('.DAX', '') + '_' + g.rec + '_' + g.frame + '.png', b, 'image/png'));
  }
  // PNG -> palette indices: every opaque pixel must have exactly a colour of the record's range (or 0-15); transparent
  // pixels become the key colour. Where several indices share a colour, the original pixel's index is kept.
  async function importFrame(file, rec, pal8, transp) {
    const g = st.gfx, w = rec.width * 8, hgt = rec.height;
    const bmp = await createImageBitmap(file);
    if (bmp.width !== w || bmp.height !== hgt) { status(tx('The PNG must have the frame size') + ' ' + w + '×' + hgt + ' (' + bmp.width + '×' + bmp.height + ')', 'bad'); return; }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
    const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0); const px = cx.getImageData(0, 0, w, hgt).data;
    const allowed = []; for (let i = 0; i < 16; i++) allowed.push(i); for (let i = 0; i < rec.palette.length; i++) allowed.push(rec.palFirst + i);
    const byColour = new Map(); for (const i of allowed) { const k = pal8[i].join(','); if (!byColour.has(k)) byColour.set(k, []); byColour.get(k).push(i); }
    const old = rec.frames[g.frame], out = new Uint8Array(w * hgt); let badPx = 0;
    for (let i = 0; i < w * hgt; i++) {
      if (px[i * 4 + 3] < 128) { if (transp === null) badPx++; else out[i] = transp; continue; }
      const c = byColour.get(px[i * 4] + ',' + px[i * 4 + 1] + ',' + px[i * 4 + 2]);
      if (!c) { badPx++; continue; }
      out[i] = c.includes(old[i]) ? old[i] : c.find(v => v !== transp) !== undefined ? c.find(v => v !== transp) : c[0];
    }
    if (badPx) { status(badPx + ' ' + tx('pixels have colours outside the record\'s palette (or are transparent in an opaque picture); nothing imported'), 'bad'); return; }
    const nrec = Object.assign({}, rec, { frames: rec.frames.slice() }); nrec.frames[g.frame] = out;
    E_.setRecord(st.E, g.file, g.rec, G.encodeRecord(nrec));
    status(tx('Frame imported') + ': ' + g.file + ' #' + g.rec + ' ' + tx('Frame') + ' ' + g.frame, 'good');
  }

  // ---------------------------------------------------------------------------------------- maps
  const mapList = () => { const out = []; for (const n of Object.keys(st.P.archives)) if (/^GEO\d\.DAX$/.test(n)) for (const r of st.P.archives[n].records) out.push({ file: n, id: r.id, ds: +n[3] }); return out; };
  const curGeo = (file, id) => GEO.parseGeo(E_.getRecord(st.E, file, id));
  function mapAssets(m) {
    const ws = GEO.wallSetFor(m.ds, m.id); if (ws === null) return null;
    const rec = (f, id) => { try { return E_.getRecord(st.E, f, id); } catch (e) { return null; } };
    return { ws, walldef: rec('WALLDEF' + m.ds + '.DAX', ws), tiles: rec('8X8D' + m.ds + '.DAX', ws), backs: [rec('BACK' + m.ds + '.DAX', ws), rec('BACK' + m.ds + '.DAX', ws + 0x80)], auto: rec('8X8D1.DAX', 202) };
  }
  const SIDE_NAMES = ['N', 'E', 'S', 'W'];
  const KIND_COL = { solid: '#d8dcf0', door: '#5ad06a', barrier: '#f07050' };
  function renderMaps() {
    const s = st.map, maps = mapList();
    if (!s.m) s.m = maps[0];
    const l = $('l-maps'); l.textContent = '';
    const tb = h('tbody');
    for (const m of maps) {
      const ed = E_.isEdited(st.E, m.file, m.id), ws = GEO.wallSetFor(m.ds, m.id);
      tb.append(h('tr', { class: m.file === s.m.file && m.id === s.m.id ? 'sel' : '', onclick: () => { s.m = m; render(); } },
        h('td', { class: ed ? 'ed' : '' }, m.file.replace('.DAX', '')), h('td', { class: 'num' + (ed ? ' ed' : '') }, m.id), h('td', { class: 'num' }, ws === null ? '–' : ws),
        h('td', null, ecl_has(m.ds, m.id) ? h('a', { class: 'lnk', onclick: ev => { ev.stopPropagation(); gotoScript('ECL' + m.ds + '.DAX', m.id); } }, 'ECL ' + m.id) : '')));
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', null, tx('Map')), h('th', { class: 'num' }, 'Id'), h('th', { class: 'num' }, tx('Wall set')), h('th', null, tx('Script')))), tb),
      h('p', { class: 'hint' }, tx('Wall set = LOAD PIECES of the map\'s script (the map itself does not name it).')));

    const d = $('d-maps'); d.textContent = '';
    const m = s.m, g = curGeo(m.file, m.id), A = mapAssets(m), CS = 30, M = 18;
    d.append(h('h3', null, m.file + ' #' + m.id + (A ? ' – ' + tx('wall set') + ' ' + A.ws : '') + (E_.isEdited(st.E, m.file, m.id) ? ' (' + tx('edited') + ')' : '')));
    const cv = h('canvas', { id: 'mapCv', width: M + 16 * CS + 2, height: M + 16 * CS + 2, style: 'cursor:crosshair' });
    const cx = cv.getContext('2d'), dr = GEO.mapDrawing(g);
    cx.fillStyle = '#10121c'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.font = '10px monospace'; cx.fillStyle = '#778'; cx.textAlign = 'center';
    for (let i = 0; i < 16; i++) { cx.fillText(String(i), M + i * CS + CS / 2, 12); cx.fillText(String(i), 9, M + i * CS + CS / 2 + 4); }
    for (const c of dr.cells) {
      const X = M + c.x * CS, Y = M + c.y * CS;
      cx.fillStyle = c.sky ? '#1a2238' : '#22202a'; cx.fillRect(X + 1, Y + 1, CS - 2, CS - 2);
      if (c.label && s.events) { cx.fillStyle = c.variant ? '#f9a' : '#fc6'; cx.fillText(c.label, X + CS / 2, Y + CS / 2 + 4); }
    }
    for (const sg of dr.segments) {
      cx.strokeStyle = KIND_COL[sg.kind]; cx.lineWidth = sg.kind === 'solid' ? 2 : 3;
      cx.setLineDash(sg.oneWay ? [3, 3] : []);
      cx.beginPath(); cx.moveTo(M + sg.x1 * CS, M + sg.y1 * CS); cx.lineTo(M + sg.x2 * CS, M + sg.y2 * CS); cx.stroke();
    }
    cx.setLineDash([]); cx.strokeStyle = '#7cf'; cx.lineWidth = 2; cx.strokeRect(M + s.x * CS + 1, M + s.y * CS + 1, CS - 2, CS - 2);
    // facing arrow
    const ax = M + s.x * CS + CS / 2, ay = M + s.y * CS + CS / 2, f = s.facing;
    cx.fillStyle = '#7cf'; cx.beginPath();
    const dx = GEO.DIR_STEP_X[f], dy = GEO.DIR_STEP_Y[f];
    cx.moveTo(ax + dx * 9, ay + dy * 9); cx.lineTo(ax - dy * 5 - dx * 3, ay + dx * 5 - dy * 3); cx.lineTo(ax + dy * 5 - dx * 3, ay - dx * 5 - dy * 3); cx.fill();
    const cellAt = ev => { const r = cv.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left - M) / CS), y = Math.floor((ev.clientY - r.top - M) / CS); return x >= 0 && x < 16 && y >= 0 && y < 16 ? { x, y } : null; };
    cv.onclick = ev => { const c = cellAt(ev); if (c) { s.x = c.x; s.y = c.y; render(); } };
    cv.onmousemove = ev => { const c = cellAt(ev); if (!c) return; const cc = g.cells[c.y][c.x]; status('x ' + c.x + ', y ' + c.y + ' · ' + tx('walls') + ' ' + cc.walls.map((w, i) => SIDE_NAMES[i] + w + (w ? '/' + cc.barriers[i] : '')).join(' ') + ' · ' + tx('event') + ' ' + hex(cc.event)); };
    const legend = h('div', { class: 'hint' }, h('span', { style: 'color:' + KIND_COL.solid }, '━ ' + tx('wall')), '  ', h('span', { style: 'color:' + KIND_COL.door }, '━ ' + tx('door / passable')), '  ',
      h('span', { style: 'color:' + KIND_COL.barrier }, '━ ' + tx('barrier 2/3')), '  ┅ ' + tx('one-way'), '  ', h('span', { style: 'color:#fc6' }, 'XX ' + tx('event byte')), '  · ' + tx('dark blue = sky backdrop (event bit 7 clear)'));
    const evToggle = h('label', null, h('input', { type: 'checkbox', checked: s.events, onchange: e => { s.events = e.target.checked; render(); } }), ' ' + tx('event bytes'));

    // properties of the selected square
    const c = g.cells[s.y][s.x], props = h('div', { id: 'mapProps', style: 'min-width:320px' });
    props.append(h('h4', null, tx('Square') + ' ' + s.x + ', ' + s.y));
    const mirror = h('input', { type: 'checkbox', checked: s.mirror, onchange: e => { s.mirror = e.target.checked; } });
    const grid = h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('Side')), h('th', null, tx('Wall type')), h('th', null, tx('Passage')))));
    const tbody = h('tbody'); grid.append(tbody);
    const maxT = A && A.walldef ? GEO.parseWalldef(A.walldef).types.length : 15;
    for (let side = 0; side < 4; side++) {
      const wsel = h('select', { id: 'mapW' + SIDE_NAMES[side], onchange: e => editSide(side, +e.target.value, undefined) },
        Array.from({ length: 16 }, (_, t) => h('option', { value: t, selected: t === c.walls[side] }, t === 0 ? tx('none') : t + (t > maxT ? ' (!)' : ''))));
      const bsel = h('select', { id: 'mapB' + SIDE_NAMES[side], disabled: !c.walls[side], onchange: e => editSide(side, c.walls[side], +e.target.value) },
        [[0, tx('blocked (wall)')], [1, tx('passable (door)')], [2, tx('blocked (2)')], [3, tx('blocked (3)')]].map(([v, t]) => h('option', { value: v, selected: v === c.barriers[side] }, t)));
      tbody.append(h('tr', null, h('td', null, SIDE_NAMES[side]), h('td', null, wsel), h('td', null, bsel)));
    }
    function editSide(side, wt, barrier) {
      const ng = GEO.cloneGeo(g);
      GEO.setSide(ng, s.x, s.y, side * 2, wt, barrier === undefined ? (wt ? (c.walls[side] ? c.barriers[side] : 0) : 0) : barrier, { mirror: s.mirror, wrap: false });
      E_.setRecord(st.E, m.file, m.id, GEO.encodeGeo(ng));
    }
    const evIn = h('input', { type: 'number', id: 'mapEv', min: 0, max: 255, value: c.event, style: 'width:5em', onchange: e => {
      const v = +e.target.value; if (!(v >= 0 && v <= 255)) { status(tx('event must be 0..255'), 'bad'); render(); return; }
      const ng = GEO.cloneGeo(g); GEO.setEvent(ng, s.x, s.y, v); E_.setRecord(st.E, m.file, m.id, GEO.encodeGeo(ng)); } });
    props.append(grid, h('label', { class: 'hint', style: 'display:block' }, mirror, ' ' + tx('also set the neighbour\'s opposite side')),
      h('div', { class: 'grp', style: 'margin:6px 0' }, tx('Event byte'), evIn, h('span', { class: 'hint' }, tx('id') + ' ' + (c.event & 63) + (c.event & 0x80 ? ' · ' + tx('bit 7: ceiling backdrop') : ' · ' + tx('sky backdrop')) + (c.event & 0x40 ? ' · bit 6' : ''))),
      h('p', { class: 'hint' }, tx('Scripts read the event byte (mostly AND 63) and the position; squares have no trigger table of their own.')));
    // 3-D view
    if (A && A.walldef && A.tiles) {
      const facBtns = h('div', { class: 'grp' }, tx('Facing'), ...[0, 2, 4, 6].map(fc => h('button', { class: fc === s.facing ? 'on' : '', onclick: () => { s.facing = fc; render(); } }, SIDE_NAMES[fc >> 1])),
        h('button', { title: tx('step forward (if passable)'), onclick: () => { if (GEO.canStep(g, s.x, s.y, s.facing, m.id)) { s.x = (s.x + GEO.DIR_STEP_X[s.facing] + 16) % 16; s.y = (s.y + GEO.DIR_STEP_Y[s.facing] + 16) % 16; render(); } else status(tx('blocked'), 'warn'); } }, '↑'));
      let view;
      try { view = GEO.renderView(g, s.x, s.y, s.facing, A.walldef, A.tiles, A.backs, { auto: A.auto, script: m.id }); } catch (e) { view = null; props.append(h('p', { class: 'bad' }, String(e.message))); }
      if (view) {
        const vc = h('canvas', { id: 'mapView', width: 88, height: 88, style: 'width:264px;height:264px;border:1px solid #333a58' });
        vc.getContext('2d').putImageData(new ImageData(view.rgba, 88, 88), 0, 0);
        props.append(h('h4', null, tx('3-D view (game view)')), facBtns, h('div', { style: 'margin-top:4px' }, vc), h('p', { class: 'hint' }, tx('Drawn like the engine from WALLDEF, 8X8D and BACK of the wall set.')));
      }
    }
    // problems of this map (new ones vs the original)
    const base = new Set(GEO.validate(E_.baseRecord(st.E, m.file, m.id), { walldef: A && A.walldef }).map(p => p.msg));
    const probs = GEO.validate(E_.getRecord(st.E, m.file, m.id), { walldef: A && A.walldef }).filter(p => p.sev !== 'info');
    if (probs.length) props.append(h('h4', null, tx('Notes')), h('div', { style: 'max-height:180px;overflow:auto' }, probs.map(p => h('div', { class: 'pb ' + (p.sev === 'error' ? 'error' : base.has(p.msg) ? 'info' : 'warn') },
      h('span', { class: 'sev' }, base.has(p.msg) ? tx('original') : tx(p.sev === 'error' ? 'error' : 'warning')), h('a', { class: 'lnk', onclick: () => { if (p.x !== null) { s.x = p.x; s.y = p.y; s.facing = p.facing; render(); } } }, p.msg)))));
    d.append(h('div', { class: 'grp' }, evToggle, h('button', { disabled: !E_.isEdited(st.E, m.file, m.id), onclick: () => E_.revertRecord(st.E, m.file, m.id) }, tx('Revert map'))),
      h('div', { style: 'display:flex;gap:16px;align-items:flex-start;margin-top:6px' }, h('div', null, cv, legend), props));
  }
  function mapsKey(ev) {
    const s = st.map, k = ev.key;
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (mv) { ev.preventDefault(); s.x = (s.x + mv[0] + 16) % 16; s.y = (s.y + mv[1] + 16) % 16; render(); }
  }
  function geoCheck(E) {
    const out = [];
    for (const k of Object.keys(E.edits.rec)) {
      const [file, idS] = k.split('#'), id = +idS; if (!/^GEO\d/.test(file)) continue;
      const A = mapAssets({ file, id, ds: +file[3] }), opt = { walldef: A && A.walldef };
      const base = new Set(GEO.validate(E_.baseRecord(E, file, id), opt).map(p => p.msg));
      for (const p of GEO.validate(E_.getRecord(E, file, id), opt)) if (p.sev !== 'info' && !base.has(p.msg)) out.push({ sev: p.sev, file, id, msg: p.msg });
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------- scripts (ECL)
  const eclList = () => { const out = []; for (const n of Object.keys(st.P.archives)) if (/^ECL\d\.DAX$/.test(n)) for (const r of st.P.archives[n].records) out.push({ file: n, id: r.id }); return out; };
  const ecl_has = (ds, id) => !!E_.baseRecord(st.E, 'ECL' + ds + '.DAX', id);
  function eclDis(file, id) {
    const rec = E_.getRecord(st.E, file, id), key = file + '#' + id + '#' + (E_.isEdited(st.E, file, id) ? st.E.edits.rec[file + '#' + id] : 'o');
    st.eclCache = st.eclCache || {};
    if (!st.eclCache[key]) { const dis = L.disassemble(rec); st.eclCache[key] = { rec, dis, rows: L.listingRows(dis), strings: L.strings(dis) }; }
    return st.eclCache[key];
  }
  function gotoScript(file, id, addr) { st.scr.file = file; st.scr.id = id; st.scr.hi = addr === undefined ? null : addr; showTab('scripts'); }
  function renderScripts() {
    const s = st.scr, list = eclList();
    if (!s.file) { s.file = list[0].file; s.id = list[0].id; }
    const l = $('l-scripts'); l.textContent = '';
    const tb = h('tbody');
    for (const e of list) {
      const x = eclDis(e.file, e.id), ed = E_.isEdited(st.E, e.file, e.id), size = x.rec.length - L.HEADER_SIZE;
      tb.append(h('tr', { class: e.file === s.file && e.id === s.id ? 'sel' : '', onclick: () => { s.file = e.file; s.id = e.id; s.hi = null; render(); } },
        h('td', { class: ed ? 'ed' : '' }, e.file.replace('.DAX', '')), h('td', { class: 'num' + (ed ? ' ed' : '') }, e.id), h('td', { class: 'num' }, size), h('td', { class: 'num' }, L.MAX_SCRIPT - size), h('td', { class: 'num' }, x.strings.length)));
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', null, tx('Archive')), h('th', { class: 'num' }, 'Id'), h('th', { class: 'num' }, tx('Size')), h('th', { class: 'num' }, tx('free')), h('th', { class: 'num' }, tx('texts')))), tb),
      h('p', { class: 'hint' }, tx('free = bytes left in script memory ($8000-$A400, 9217 bytes).')));

    const d = $('d-scripts'); d.textContent = '';
    const x = eclDis(s.file, s.id), dis = x.dis;
    const ds = +s.file[3], geoHere = E_.baseRecord(st.E, 'GEO' + ds + '.DAX', s.id);
    d.append(h('h3', null, s.file + ' #' + s.id + ' – ' + dis.items.length + ' ' + tx('lines') + ', ' + x.strings.length + ' ' + tx('texts') + (E_.isEdited(st.E, s.file, s.id) ? ' (' + tx('edited') + ')' : '')),
      h('div', { class: 'grp' }, tx('Entry points') + ':', ...dis.entries.map((a, i) => h('a', { class: 'lnk', title: L.ENTRY_NAMES[i], onclick: () => { s.hi = a; render(); } }, (i + 1) + ' → ' + L.hex(a, 4))),
        geoHere ? h('a', { class: 'lnk', onclick: () => { st.map.m = { file: 'GEO' + ds + '.DAX', id: s.id, ds }; showTab('maps'); } }, tx('map') + ' GEO' + ds + ' #' + s.id) : '',
        h('a', { class: 'lnk', onclick: () => { st.text.file = s.file + '#' + s.id; showTab('text'); } }, tx('edit texts'))));
    if (dis.problems.length) d.append(h('p', { class: 'warn' }, dis.problems.join('; ')));
    const pre = h('div', { id: 'scView', class: 'hex' });
    let hiEl = null;
    for (const r of x.rows) {
      const line = h('div', { class: 'r' + (r.addr === s.hi ? ' hi' : ''), 'data-addr': r.addr, style: r.reach && r.reach !== 'flow' ? 'opacity:.6' : '' });
      if (r.label || r.dataLabel) line.append(h('span', { class: 'lab' }, (r.label || r.dataLabel) + ':' + (r.labelKinds && r.labelKinds.length ? '   ; ' + r.labelKinds.join(', ') : '')), '\n');
      line.append(h('span', { style: 'color:#667' }, L.hex(r.addr, 4).slice(1) + '  '));
      if (r.kind === 'data') {
        line.append(h('span', { class: 'data' }, 'DATA ' + Array.from(r.bytes.slice ? r.bytes.slice(0, 32) : Object.values(r.bytes).slice(0, 32), v => v.toString(16).padStart(2, '0')).join(' ') + (r.bytes.length > 32 ? ' …' : '')));
      } else {
        line.append(h('span', { class: 'opn', title: (r.doc || '') + (r.src ? '  (' + r.src + ')' : '') }, r.name.padEnd(12)));
        r.operands.forEach((op, i) => {
          if (i) line.append(', ');
          if (op.kind === 'address' && op.target !== undefined) line.append(h('span', { class: 'jmp', onclick: () => { s.hi = op.target; render(); } }, op.text));
          else if (op.kind === 'string') line.append(h('span', { class: 'str' }, '"' + op.text + '"'));
          else if (op.kind === 'variable') line.append(h('span', { class: 'ref', title: tx('game variable / memory address') }, op.text));
          else line.append(op.text);
        });
      }
      if (r.addr === s.hi) hiEl = line;
      pre.append(line);
    }
    d.append(pre);
    if (hiEl) setTimeout(() => hiEl.scrollIntoView({ block: 'center' }), 0);
  }

  // ---------------------------------------------------------------------------------------- text (script strings)
  function renderText() {
    const t = st.text, list = eclList();
    const l = $('l-text'); l.textContent = '';
    const sel = h('select', { onchange: e => { t.file = e.target.value; t.sel = null; render(); } }, h('option', { value: 'all', selected: t.file === 'all' }, tx('all scripts')),
      list.map(e => h('option', { value: e.file + '#' + e.id, selected: t.file === e.file + '#' + e.id }, e.file.replace('.DAX', '') + ' #' + e.id)));
    const q = h('input', { type: 'search', placeholder: tx('search'), value: t.q, oninput: e => { t.q = e.target.value; clearTimeout(t.qt); t.qt = setTimeout(render, 200); } });
    l.append(h('div', { class: 'grp', style: 'margin-bottom:6px' }, sel, q),
      h('p', { class: 'hint' }, tx('Script texts are packed 6-bit: capitals, digits and punctuation only. Ä Ö Ü ß are written AE OE UE SS (as in the German release).')));
    const d = $('d-text'); d.textContent = '';
    const rows = [], qq = t.q.toUpperCase();
    for (const e of list) {
      if (t.file !== 'all' && t.file !== e.file + '#' + e.id) continue;
      const x = eclDis(e.file, e.id), bx = st.textBase && st.textBase[e.file + '#' + e.id] || textBase(e);
      x.strings.forEach((sr, i) => { if (!qq || sr.text.includes(qq)) rows.push({ e, i, sr, changed: bx[i] !== sr.text }); });
    }
    // editor of the selected string
    if (t.sel) {
      const e = t.sel.e, x = eclDis(e.file, e.id), sr = x.strings[t.sel.i];
      if (sr) {
        const free = L.MAX_SCRIPT - (x.rec.length - L.HEADER_SIZE);
        const ta = h('textarea', { id: 'txEdit', rows: 4, style: 'width:100%;box-sizing:border-box;background:#161828;color:#eef;border:1px solid #333a58;font:13px monospace' }); ta.value = sr.text;
        const info = h('span', { class: 'hint' });
        const upd = () => { const tl = L.transliterate(ta.value), bad = L.badChars(ta.value), nb = Math.floor((tl.length * 6 + 7) / 8);
          info.textContent = tl.length + ' ' + tx('characters') + ', ' + nb + ' ' + tx('bytes') + ' (' + (nb - sr.bytes >= 0 ? '+' : '') + (nb - sr.bytes) + '), ' + tx('free in script') + ' ' + free + (bad.length ? ' – ' + tx('not available') + ': ' + bad.join(' ') : '');
          info.className = bad.length || nb - sr.bytes > free || tl.length > 255 ? 'bad' : 'hint'; };
        ta.oninput = upd; upd();
        const base = textBase(e)[t.sel.i];
        d.append(h('div', { class: 'box' }, h('h4', null, e.file + ' #' + e.id + ' · ' + L.hex(sr.addr, 4) + ' ' + sr.name + ' · ' + tx('text') + ' ' + (t.sel.i + 1) + '/' + x.strings.length,
          ' ', h('a', { class: 'lnk', onclick: () => gotoScript(e.file, e.id, sr.addr) }, tx('show in script'))), ta,
          h('div', { class: 'grp', style: 'margin-top:4px' }, h('button', { class: 'primary', id: 'txApply', onclick: () => applyText(e, t.sel.i, ta.value) }, tx('Apply')),
            base !== sr.text ? h('button', { onclick: () => applyText(e, t.sel.i, base) }, tx('Original text')) : '', info),
          base !== sr.text ? h('div', { class: 'hint' }, tx('Original') + ': ' + base) : ''));
      }
    }
    const tb = h('tbody');
    for (const r of rows.slice(0, 1500)) {
      const sel = t.sel && t.sel.e.file === r.e.file && t.sel.e.id === r.e.id && t.sel.i === r.i;
      tb.append(h('tr', { class: sel ? 'sel' : '', onclick: () => { t.sel = { e: r.e, i: r.i }; render(); } },
        h('td', { class: 'mono' + (r.changed ? ' ed' : ''), style: 'white-space:nowrap' }, r.e.file.replace('.DAX', '') + '#' + r.e.id + ' ' + L.hex(r.sr.addr, 4).slice(1)), h('td', { class: r.changed ? 'ed' : '' }, r.sr.text)));
    }
    d.append(h('p', { class: 'hint' }, rows.length + ' ' + tx('texts') + (rows.length > 1500 ? ' (1500 ' + tx('shown') + ')' : '')), h('table', { class: 'list', id: 'txList' }, tb));
  }
  function textBase(e) {
    st.textBase = st.textBase || {};
    const k = e.file + '#' + e.id;
    if (!st.textBase[k]) st.textBase[k] = L.strings(L.disassemble(E_.baseRecord(st.E, e.file, e.id))).map(s => s.text);
    return st.textBase[k];
  }
  function applyText(e, i, text) {
    const bad = L.badChars(text);
    if (bad.length) { status(tx('not available') + ': ' + bad.join(' '), 'bad'); return; }
    const x = eclDis(e.file, e.id), sr = x.strings[i];
    let rec;
    try { rec = L.applyTexts(x.rec, [{ addr: sr.addr, index: sr.index, text }]); } catch (err) { status(String(err.message || err), 'bad'); return; }
    E_.setRecord(st.E, e.file, e.id, rec);
    status(tx('Text changed') + ': ' + e.file + ' #' + e.id, 'good');
  }

  // ---------------------------------------------------------------------------------------- world (script graph)
  function world() {
    const key = Object.keys(st.E.edits.rec).filter(k => /^ECL/.test(k)).map(k => k + st.E.edits.rec[k].length + st.E.edits.rec[k].slice(-16)).join('|');
    if (st.worldKey !== key) {
      st.worldKey = key;
      const files = {}; for (const n of Object.keys(st.P.archives)) if (/^ECL\d\.DAX$/.test(n)) files[n] = st.P.archives[n].records.map(r => r.id);
      st.worldCur = W.analyze(files, (f, id) => E_.getRecord(st.E, f, id), (f, id) => !!(st.P.archives[f] && st.P.archives[f].records.some(r => r.id === id)));
    }
    return st.worldCur;
  }
  // battle maps: not stored, the game builds the arena when a fight starts, by the area kind the script writes
  function arenaSec(sc) {
    const hx = v => v === null ? tx('variable') : '$' + v.toString(16).toUpperCase().padStart(2, '0');
    const kinds = []; for (const k of sc.areaKinds) if (!kinds.some(x => x.value === k.value)) kinds.push(k);
    const rows = kinds.map(k => {
      const a = k.arena, terr = sc.wildTerrain.map(t => t.value === null ? tx('variable') : t.value + ((k.value & 0xF) === 8 ? 10 : 0)).join('/');
      const how = !a ? tx('set at run time') : a.orbit ? tx('orbit (orbit map, no ground arena)')
        : a.builder === 'wilderness' ? a.tiles + ' – ' + tx('wilderness arena, scattered from the terrain profiles') + (terr ? ' (' + tx('terrain') + ' ' + terr + ')' : '')
        : a.tiles + ' – ' + tx('laid from the walls of the 13 × 5 map squares around the party') + (a.scatter ? ', ' + tx('random tile groups') : '') + (a.zeroG ? ', ' + tx('zero gravity') : '');
      return h('div', null, h('a', { class: 'lnk', onclick: () => gotoScript(sc.file + '.DAX', sc.id, k.addr) }, L.hex(k.addr, 4)), ' ' + tx('area kind') + ' ' + hx(k.value) + ': ' + how);
    });
    if (!rows.length) rows.push(h('div', { class: 'hint' }, tx('The script does not set the area kind: the one of the script before stays (and with it the combat tiles).')));
    return [h('h4', null, tx('Battle maps')), h('p', { class: 'hint' }, tx('Not stored in the game files: a fight builds its arena when it starts (CombatSt), from the area kind the script writes to $4BE6.')), ...rows];
  }
  const KIND_FILL = { '3-D map': '#24345a', 'wilderness': '#2f4a2a', 'orbit map': '#4a2f5a', 'picture screen': '#4a3a24', 'script': '#30324a' };
  function renderWorld() {
    const s = st.world, w = world(), N = names();
    if (!s.sel || !w.byKey.get(s.sel)) s.sel = '1:16';
    const d = $('d-world'); d.textContent = '';
    d.append(h('h3', null, tx('World') + ' – ' + w.scripts.length + ' ' + tx('scripts') + ', ' + w.edges.length + ' ' + tx('links')),
      h('p', { class: 'hint' }, tx('Columns = data sets (ECL1..6). Arrows = NEWECL (a script loads the next one; a switch of data set is written to $7F12 first). Click a box for what the script loads.')));
    // layout
    const cols = {}; for (const sc of w.scripts) (cols[sc.ds] = cols[sc.ds] || []).push(sc);
    const BW = 132, BH = 40, GX = 44, GY = 16, X0 = 10, Y0 = 26, pos = new Map();
    let maxRows = 0;
    Object.keys(cols).sort().forEach((ds, ci) => { cols[ds].sort((a, b) => a.id - b.id).forEach((sc, ri) => pos.set(sc, { x: X0 + ci * (BW + GX), y: Y0 + ri * (BH + GY) })); maxRows = Math.max(maxRows, cols[ds].length); });
    const W_ = X0 * 2 + Object.keys(cols).length * (BW + GX) - GX, H_ = Y0 + maxRows * (BH + GY) + 10;
    const NS = 'http://www.w3.org/2000/svg', el = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt !== undefined) e.textContent = txt; return e; };
    const svg = el('svg', { width: W_, height: H_, id: 'worldSvg', style: 'background:#141624;border:1px solid #333a58;font:11px system-ui' });
    const defs = el('defs'); ['#556', '#7cf', '#fc6'].forEach((c, i) => { const m = el('marker', { id: 'ar' + i, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto' }); m.append(el('path', { d: 'M0,0 L8,4 L0,8 z', fill: c })); defs.append(m); }); svg.append(defs);
    Object.keys(cols).sort().forEach((ds, ci) => svg.append(el('text', { x: X0 + ci * (BW + GX) + BW / 2, y: 16, 'text-anchor': 'middle', fill: '#99a' }, tx('data set') + ' ' + ds + ' (ECL' + ds + ')')));
    const selSc = w.byKey.get(s.sel), seen = new Set();
    let maxX = W_; // links within one column loop out to the right of it; the last column's loops widen the picture
    for (const e of w.edges) {
      if (!e.to) continue;
      const k = e.from.ds + ':' + e.from.id + '>' + e.to.ds + ':' + e.to.id; if (seen.has(k)) continue; seen.add(k);
      const a = pos.get(e.from), b = pos.get(e.to), hot = e.from === selSc ? 1 : e.to === selSc ? 2 : 0;
      let x1, x2; if (b.x > a.x) { x1 = a.x + BW; x2 = b.x; } else if (b.x < a.x) { x1 = a.x; x2 = b.x + BW; } else { x1 = a.x + BW; x2 = b.x + BW; }
      const y1 = a.y + BH / 2 + (hot === 2 ? 4 : 0), y2 = b.y + BH / 2, bend = b.x === a.x ? 40 + Math.abs(y2 - y1) / 6 : (x2 - x1) / 2;
      if (b.x === a.x) maxX = Math.max(maxX, x1 + 0.75 * bend + 10);
      svg.append(el('path', { d: `M${x1},${y1} C${x1 + (b.x === a.x ? bend : bend)},${y1} ${x2 - (b.x === a.x ? -bend : bend)},${y2} ${x2},${y2}`, fill: 'none', stroke: ['#556', '#7cf', '#fc6'][hot], 'stroke-width': hot ? 2 : 1, 'marker-end': 'url(#ar' + hot + ')', opacity: hot || !selSc ? 1 : 0.55 }));
    }
    for (const sc of w.scripts) {
      const p = pos.get(sc), k = sc.ds + ':' + sc.id, g = el('g', { style: 'cursor:pointer', 'data-key': k });
      const ed = E_.isEdited(st.E, sc.file + '.DAX', sc.id);
      g.append(el('rect', { x: p.x, y: p.y, width: BW, height: BH, rx: 4, fill: KIND_FILL[sc.kind] || '#333', stroke: k === s.sel ? '#7cf' : ed ? '#fc6' : '#556', 'stroke-width': k === s.sel ? 2.5 : 1 }));
      g.append(el('text', { x: p.x + 6, y: p.y + 15, fill: '#eef', 'font-weight': 600 }, 'ECL' + sc.ds + ' #' + sc.id + (sc.maps.length ? ' · GEO ' + [...new Set(sc.maps.map(m => m.geo))].join('/') : '')));
      g.append(el('text', { x: p.x + 6, y: p.y + 31, fill: '#aab' }, tx(sc.kind) + ' · ' + sc.monsters.length + ' ' + tx('fights') + (sc.shops.length ? ' · ' + tx('shop') : '')));
      g.onclick = () => { s.sel = k; render(); };
      svg.append(g);
    }
    svg.setAttribute('width', Math.ceil(maxX));
    const legend = h('div', { class: 'hint' }, Object.keys(KIND_FILL).map(k => h('span', { style: 'margin-right:12px' }, h('span', { style: 'display:inline-block;width:12px;height:12px;vertical-align:middle;background:' + KIND_FILL[k] }), ' ' + tx(k))),
      h('span', { style: 'color:#7cf' }, '→ ' + tx('leads to')), '  ', h('span', { style: 'color:#fc6' }, '→ ' + tx('comes from')));
    // details
    const sc = selSc, det = h('div', { id: 'worldInfo', style: 'flex:1 1 340px;min-width:340px;max-width:620px' });
    const scrLink = (x, addr, label) => h('a', { class: 'lnk', onclick: () => gotoScript(x.file + '.DAX', x.id, addr) }, label || L.hex(addr, 4));
    const gfxLink = ref => h('a', { class: 'lnk', onclick: () => { st.gfx.file = ref.file + '.DAX'; st.gfx.rec = ref.id; st.gfx.frame = 0; st.gfx.scrolled = false; showTab('gfx'); } }, ref.file + ' #' + ref.id);
    const sec = (title, items) => items.length ? [h('h4', null, title + ' (' + items.length + ')'), h('div', { class: 'chips', style: 'line-height:1.7' }, items)] : [];
    const uniq = (list, keyf) => { const m = new Map(); for (const x of list) { const k = keyf(x); if (!m.has(k)) m.set(k, { x, addrs: [] }); m.get(k).addrs.push(x.addr); } return [...m.values()]; };
    det.append(h('h3', null, 'ECL' + sc.ds + ' #' + sc.id + ' – ' + tx(sc.kind)), h('p', { class: 'hint' }, sc.size + ' ' + tx('bytes') + ((sc.incoming || []).length ? '' : ' · ' + tx('no NEWECL leads here (start script, or reached from a saved game)'))),
      h('div', { class: 'grp' }, scrLink(sc, sc.entries[4], tx('show script')), h('a', { class: 'lnk', onclick: () => { st.text.file = sc.file + '.DAX#' + sc.id; showTab('text'); } }, tx('texts'))));
    const tpl = (() => { try { return R.decodeTemplates(E_.getRecord(st.E, 'ITEM0.DAX', 1)); } catch (e) { return []; } })();
    const monName = id => { try { return R.decodeMonster(E_.getRecord(st.E, 'MON0CHA.DAX', id)).name; } catch (e) { return '?'; } };
    det.append(...sec(tx('Maps'), uniq(sc.maps, m => m.geo).map(u => h('span', null, h('a', { class: 'lnk', onclick: () => { st.map.m = { file: 'GEO' + sc.ds + '.DAX', id: u.x.geo, ds: sc.ds }; showTab('maps'); } }, 'GEO' + sc.ds + ' #' + u.x.geo), ' '))),
      ...sec(tx('Wall sets'), uniq(sc.wallsets, x => x.id).map(u => h('span', null, 'WALLDEF' + sc.ds + ' #' + u.x.id + '  '))),
      ...sec(tx('Screen modes'), uniq(sc.modes, x => x.mode).map(u => h('span', null, tx(W.MODE_NAMES[u.x.mode] || ('mode ' + u.x.mode)) + ' (' + u.addrs.length + ')  '))),
      ...sec(tx('Pictures'), uniq(sc.pictures, x => x.ref.file + x.ref.id).map(u => h('span', null, gfxLink(u.x.ref), ' '))),
      ...sec(tx('Sprites'), uniq(sc.sprites, x => x.ref.id).map(u => h('span', null, gfxLink(u.x.ref), ' '))),
      ...arenaSec(sc),
      ...sec(tx('Encounters (LOADMONSTER)'), sc.monsters.map(m => h('div', null, scrLink(sc, m.addr), ' ', m.monster === null ? tx('variable') : h('a', { class: 'lnk', onclick: () => { st.mon.id = m.monster; showTab('monsters'); } }, m.monster + ' ' + monName(m.monster)), ' × ' + (m.count === null ? '?' : m.count)))),
      ...sec(tx('NPCs (ADDNPC)'), sc.npcs.map(m => h('div', null, scrLink(sc, m.addr), ' ', m.monster === null ? tx('variable') : m.monster + ' ' + monName(m.monster)))),
      ...sec(tx('Treasure'), sc.treasure.map(t => h('div', null, scrLink(sc, t.addr), ' ', (t.credits || 0) + ' ' + tx('credits') + (t.items.length ? ', ' + t.items.map(i => i === null ? '?' : tpl[i] ? R.itemName(tpl[i], N, true) : '#' + i).join(', ') : '')))),
      ...sec(tx('Shops'), sc.shops.map(x => h('span', null, scrLink(sc, x.addr, tx('list') + ' ' + (x.list === null ? tx('variable') : x.list)), '  '))),
      ...sec(tx('Space combat'), sc.ships.map(x => h('span', null, scrLink(sc, x.addr, tx('ship') + ' ' + (x.ship === null ? tx('variable') : x.ship)), '  '))),
      ...sec(tx('Leads to'), sc.newecl.map(n => { const t = w.byKey.get(n.ds + ':' + n.target); return h('div', null, scrLink(sc, n.addr), ' → ', t ? h('a', { class: 'lnk', onclick: () => { s.sel = n.ds + ':' + n.target; render(); } }, 'ECL' + n.ds + ' #' + n.target + ' (' + tx(t.kind) + ')') : h('span', { class: 'bad' }, n.ds + ':' + n.target)); })),
      ...sec(tx('Comes from'), (sc.incoming || []).map(e => h('div', null, h('a', { class: 'lnk', onclick: () => { s.sel = e.from.ds + ':' + e.from.id; render(); } }, 'ECL' + e.from.ds + ' #' + e.from.id), ' @ ', scrLink(e.from, e.addr)))));
    const probs = w.problems.filter(p => p.script === sc && p.sev !== 'info');
    if (probs.length) det.append(h('h4', null, tx('Notes')), probs.map(p => h('div', { class: 'pb warn' }, h('span', { class: 'sev' }, tx('original')), h('span', null, scrLink(sc, p.addr), ' ' + p.msg))));
    d.append(h('div', { style: 'display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start' }, h('div', null, svg, legend), det));
  }

  // ---------------------------------------------------------------------------------------- records (generic form)
  // German names from START.EXE (with the current text edits)
  function names() {
    const key = JSON.stringify((st.E.edits.raw || {})['START.EXE'] || null);
    if (st.namesKey !== key) { st.namesKey = key; const exe = E_.getFile(st.E, 'START.EXE'); st.namesCur = R.makeNames(exe ? R.findTextTables(exe) : null); }
    return st.namesCur;
  }
  const isArr = t => /\*\d+$/.test(t);
  // form for one layout; obj is changed in place and commit() is called after each change
  function fieldForm(layout, obj, commit, opts) {
    opts = opts || {};
    const N = names(), grid = h('div', { class: 'form' });
    for (const f of layout) {
      if (f.role === 'stale' || f.role === 'unused' || f.type === 'ptr') continue;
      if (f.type === 'rec' || /^hex/.test(f.type)) continue; // nested records are rendered by the caller
      const ro = f.role === 'derived' || opts.readonly;
      const lab = h('label', { title: f.desc + ' (offset ' + hex(f.off) + ')' }, f.name);
      let ctl;
      const numIn = (v, set, cls) => h('input', { type: 'number', value: v, disabled: ro, class: cls || 'n5', min: f.min, max: f.max, style: 'width:' + (/16|32/.test(f.type) ? '6.5em' : '4.5em'),
        onchange: e => { const n = Math.trunc(+e.target.value); if (!Number.isFinite(n)) { render(); return; } set(n); commit(); } });
      if (/^str:/.test(f.type)) {
        const max = +f.type.slice(4);
        ctl = h('input', { type: 'text', value: obj[f.name] || '', maxlength: max, disabled: ro, style: 'width:' + Math.min(max + 2, 34) + 'ch', onchange: e => { obj[f.name] = e.target.value; commit(); } });
      } else if (isArr(f.type)) {
        const arr = obj[f.name], lbl = f.labels ? R.enumOptions(f.labels, N) : null, en = f.enum ? R.enumOptions(f.enum, N) : null;
        ctl = h('div', { style: 'display:flex;flex-wrap:wrap;gap:2px 8px' }, arr.map((v, i) => en ? h('select', { disabled: ro, onchange: e => { arr[i] = +e.target.value; commit(); } },
          h('option', { value: 0, selected: v === 0 }, '–'), en.filter(o => o.value).map(o => h('option', { value: o.value, selected: o.value === v }, o.value + ' ' + o.name)))
          : h('span', { style: 'white-space:nowrap', class: 'hint' }, (lbl && lbl[i] ? lbl[i].name : i) + ' ', numIn(v, n => { arr[i] = n; }))));
        if (f.labels === 'skill') ctl = h('details', null, h('summary', null, arr.filter(v => v).length + ' ' + tx('skills set')), ctl);
      } else if (f.enum) {
        const en = R.enumOptions(f.enum, N), v = obj[f.name];
        ctl = h('select', { disabled: ro, onchange: e => { obj[f.name] = +e.target.value; commit(); } }, en.map(o => h('option', { value: o.value, selected: o.value === v }, o.value + ' ' + o.name)),
          en.some(o => o.value === v) ? null : h('option', { value: v, selected: true }, v + ' ?'));
      } else if (f.flags) {
        const fl = R.FLAGS[f.flags] || {}, v = obj[f.name];
        ctl = h('span', null, Object.keys(fl).map(b => h('label', { style: 'margin-right:8px' }, h('input', { type: 'checkbox', disabled: ro, checked: !!(v & +b), onchange: e => { obj[f.name] = e.target.checked ? obj[f.name] | +b : obj[f.name] & ~+b; commit(); } }), ' ' + fl[b])),
          h('span', { class: 'hint' }, ' = ' + v));
      } else ctl = numIn(obj[f.name], n => { obj[f.name] = n; });
      grid.append(lab, h('div', null, ctl, f.role === 'derived' ? h('span', { class: 'st' }, tx('recomputed by the game')) : null));
    }
    return grid;
  }

  // ---------------------------------------------------------------------------------------- saved games
  // The save files have their own edit model (plain files patched in place) and their own undo, apart from the game's.
  function openSaves(files, origin) {
    const SE = E_.create({ raw: files, archives: {} });
    SE.listeners.push(() => { if (st.tab === 'save') render(); });
    const names = Object.keys(files).sort();
    st.save = { E: SE, origin, names, sel: names.find(n => /^SAVGAM.\.DAT$/.test(n)) || names.find(n => /\.(SAV|WHO)$/.test(n)) || null, openItem: null };
  }
  function savesFromGame() {
    const f = {}; for (const n of Object.keys(st.P.raw)) if (/^SAVE\//.test(n)) f[n.slice(5)] = st.P.raw[n];
    openSaves(f, 'SAVE');
  }
  async function pickSaveFolder(list) {
    const f = {};
    for (const file of list) { const name = (file.webkitRelativePath || file.name).split('/').pop().toUpperCase(); if (/^(SAVGAM.\.DAT|.*\.(SAV|STF|HID|SFX|WHO))$/.test(name)) f[name] = new Uint8Array(await file.arrayBuffer()); }
    if (!Object.keys(f).length) { status(tx('No save files (SAVGAMx.DAT, *.SAV, *.WHO) in that folder'), 'bad'); return; }
    if (st.save && E_.count(st.save.E) && !confirm(tx('Discard the unsaved save-file edits?'))) return;
    openSaves(f, list[0].webkitRelativePath ? list[0].webkitRelativePath.split('/')[0] : tx('chosen files'));
    render();
  }
  const stem = n => n.replace(/\.[^.]+$/, '');
  function saveProblems(SE) {
    const out = [];
    for (const name of E_.editedRawFiles(SE)) {
      const ext = name.slice(-4), kind = { '.DAT': 'savegame', '.SAV': 'character', '.WHO': 'character', '.STF': 'items', '.HID': 'items', '.SFX': 'effects' }[ext];
      if (!kind) continue;
      const base = new Set(R.validateRecord(kind, SE.P.raw[name]).map(p => p.msg));
      for (const p of R.validateRecord(kind, E_.getFile(SE, name))) if (!base.has(p.msg) && p.sev !== 'info') out.push({ sev: p.sev, file: name, msg: (p.field ? p.field + ': ' : '') + p.msg });
    }
    return out;
  }
  function renderSave() {
    if (!st.save) savesFromGame();
    const S = st.save, SE = S.E, N = names();
    const l = $('l-save'); l.textContent = '';
    const pick = h('input', { id: 'savepick', type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: e => { if (e.target.files.length) pickSaveFolder([...e.target.files]); e.target.value = ''; } });
    l.append(h('div', { class: 'grp', style: 'margin-bottom:6px' }, h('button', { onclick: () => pick.click() }, tx('Open save folder…')), pick),
      h('p', { class: 'hint' }, tx('Source') + ': ' + S.origin + ' · ' + S.names.length + ' ' + tx('files')));
    const tb = h('tbody'), row = (name, label, indent) => {
      const ed = [name, stem(name) + '.STF', stem(name) + '.HID', stem(name) + '.SFX'].some(n => (SE.edits.raw || {})[n]);
      tb.append(h('tr', { class: name === S.sel ? 'sel' : '', onclick: () => { S.sel = name; S.openItem = null; render(); } }, h('td', { class: ed ? 'ed' : '', style: indent ? 'padding-left:18px' : 'font-weight:600' }, label), h('td', { class: 'mono hint' }, name)));
    };
    const shown = new Set();
    for (const g of S.names.filter(n => /^SAVGAM.\.DAT$/.test(n))) {
      row(g, tx('Saved game') + ' ' + g[6], false); shown.add(g);
      let gd; try { gd = R.decodeSavegame(E_.getFile(SE, g)); } catch (e) { continue; }
      for (let i = 1; i <= Math.min(gd.characterCount, 8); i++) {
        const f = (gd['characterName' + i] || '').toUpperCase() + '.SAV';
        if (SE.P.raw[f]) { let nm = f; try { nm = R.decodeCharacter(E_.getFile(SE, f)).name; } catch (e) { /* keep file name */ } row(f, nm, true); shown.add(f); }
      }
    }
    const rest = S.names.filter(n => /\.(SAV|WHO)$/.test(n) && !shown.has(n));
    if (rest.length) { tb.append(h('tr', null, h('td', { colspan: 2, class: 'hint' }, tx('Single characters')))); for (const f of rest) { let nm = f; try { nm = R.decodeCharacter(E_.getFile(SE, f)).name; } catch (e) { /* */ } row(f, nm, true); } }
    l.append(h('table', { class: 'list' }, tb));

    const d = $('d-save'); d.textContent = '';
    const probs = saveProblems(SE), err = probs.some(p => p.sev === 'error');
    d.append(h('div', { class: 'grp', style: 'margin-bottom:6px' },
      h('button', { disabled: !SE.undo.length, onclick: () => E_.undo(SE) }, '↶ ' + tx('Undo')), h('button', { disabled: !SE.redo.length, onclick: () => E_.redo(SE) }, '↷ ' + tx('Redo')),
      h('span', { class: 'hint' }, E_.count(SE) + ' ' + tx('changed files')),
      h('button', { class: 'primary', id: 'saveZipSaves', disabled: !E_.count(SE) || err, onclick: () => {
        const files = E_.editedRawFiles(SE).map(n => ({ name: n, data: E_.getFile(SE, n) }));
        download('buckrogers_save_files.zip', B.zip(files), 'application/zip');
        status(tx('Saved') + ': ' + files.map(f => f.name).join(', ') + ' – ' + tx('copy them into the game\'s SAVE folder (back it up first)'), 'good');
      } }, tx('Save changed save files (ZIP)'))),
      h('p', { class: 'hint' }, tx('Save files are edited apart from the game files (own undo, own ZIP). Fields marked "recomputed by the game" are rebuilt when the game loads.')));
    for (const p of probs) d.append(h('div', { class: 'pb ' + p.sev }, h('span', { class: 'sev' }, tx(p.sev === 'error' ? 'error' : 'warning')), h('span', null, p.file + ': ' + p.msg)));
    if (!S.sel) { d.append(h('p', { class: 'hint' }, tx('No save files found. The game folder has no SAVE folder with saved games; open one with the button on the left.'))); return; }
    const name = S.sel;
    if (/^SAVGAM/.test(name)) {
      const g = R.decodeSavegame(E_.getFile(SE, name)), commit = () => E_.setBytes(SE, name, 0, R.encodeSavegame(g));
      const top = R.SAVEGAME.filter(f => !/^characterName/.test(f.name) && !/^hex/.test(f.type));
      d.append(h('h3', null, tx('Saved game') + ' ' + name[6] + ' (' + name + ')'),
        h('p', { class: 'hint' }, tx('Party at') + ' ' + g.mapX + ', ' + g.mapY + ' · ' + tx('data set') + ' ' + g.dataSet + ' · ' + g.characterCount + ' ' + tx('characters') + ': ' +
          Array.from({ length: Math.min(g.characterCount, 8) }, (_, i) => g['characterName' + (i + 1)]).join(', ')),
        h('h4', null, tx('Position and state')), h('div', { class: 'box' }, fieldForm(top, g, commit)),
        h('h4', null, tx('Game state (zone 0)')), h('div', { class: 'box' }, fieldForm(R.ZONE0, g.zone0, commit)),
        h('details', { class: 'box' }, h('summary', null, tx('Party ship')), fieldForm(R.SHIP, g.zone0.partyShip, commit)),
        h('h4', null, tx('Rules and party (zone 1)')), h('div', { class: 'box' }, fieldForm(R.ZONE1, g.zone1, commit)));
    } else {
      const c = R.decodeCharacter(E_.getFile(SE, name));
      d.append(h('h3', null, c.name + ' (' + name + ')'),
        h('p', { class: 'hint' }, tx('Note: "Modify character" in the main menu only accepts a character whose experience still equals the start value of its career (chargen.pas:526); "View character" always works.')),
        h('div', { class: 'box' }, fieldForm(R.CHARACTER, c, () => E_.setBytes(SE, name, 0, R.encodeCharacter(c)))));
      for (const [ext, title] of [['.STF', tx('Items')], ['.HID', tx('Stashed items')]]) {
        const f = stem(name) + ext; if (!SE.P.raw[f]) continue;
        const items = R.decodeItems(E_.getFile(SE, f));
        d.append(h('h4', null, title + ' (' + f + ')'));
        items.forEach((it, k) => d.append(h('details', { class: 'box', open: S.openItem === f + k, ontoggle: e => { if (e.target.open) S.openItem = f + k; } },
          h('summary', null, R.itemName(it.template, N, true) + ' – ' + tx('type') + ' ' + it.template.itemType), fieldForm(R.TEMPLATE, it.template, () => E_.setBytes(SE, f, 0, R.encodeItems(items))))));
      }
      const fx = stem(name) + '.SFX';
      if (SE.P.raw[fx]) {
        const effs = R.decodeEffects(E_.getFile(SE, fx));
        d.append(h('h4', null, tx('Effects') + ' (' + fx + ')'), effs.map(ef => h('div', { class: 'box' }, fieldForm(R.EFFECT, ef, () => E_.setBytes(SE, fx, 0, R.encodeEffects(effs))))));
      }
    }
  }

  // ---------------------------------------------------------------------------------------- monsters
  function renderMonsters() {
    const s = st.mon, N = names(), cha = st.P.archives['MON0CHA.DAX'];
    const l = $('l-monsters'); l.textContent = '';
    const tb = h('tbody');
    for (const r of cha.records) {
      const m = R.decodeMonster(E_.getRecord(st.E, 'MON0CHA.DAX', r.id)), ed = ['MON0CHA', 'MON0ITM', 'MON0SPC'].some(a => E_.baseRecord(st.E, a + '.DAX', r.id) && E_.isEdited(st.E, a + '.DAX', r.id));
      tb.append(h('tr', { class: r.id === s.id ? 'sel' : '', onclick: () => { s.id = r.id; render(); } }, h('td', { class: 'num' + (ed ? ' ed' : '') }, r.id), h('td', { class: ed ? 'ed' : '' }, m.name),
        h('td', { class: 'num' }, m.level), h('td', { class: 'num' }, m.hitPointMaximum), h('td', null, N.career(m.career))));
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', { class: 'num' }, 'Id'), h('th', null, tx('Name')), h('th', { class: 'num' }, tx('Lvl')), h('th', { class: 'num' }, tx('HP')), h('th', null, tx('Career')))), tb));
    const d = $('d-monsters'); d.textContent = '';
    if (s.id === null) s.id = cha.records[0].id;
    const id = s.id, m = R.decodeMonster(E_.getRecord(st.E, 'MON0CHA.DAX', id));
    d.append(h('h3', null, tx('Monster') + ' ' + id + ' – ' + m.name), h('p', { class: 'hint' }, tx('LOADMONSTER n in a script loads record n of MON0CHA (with its items from MON0ITM and effects from MON0SPC). Hover a field name for its meaning.')));
    d.append(h('div', { class: 'box' }, fieldForm(R.MONSTER, m, () => E_.setRecord(st.E, 'MON0CHA.DAX', id, R.encodeMonster(m)))));
    const itB = E_.getRecord(st.E, 'MON0ITM.DAX', id);
    if (itB) {
      const items = R.decodeItems(itB);
      d.append(h('h4', null, tx('Items') + ' (MON0ITM #' + id + ')'));
      items.forEach((it, k) => {
        const tpl = it.template, commit = () => E_.setRecord(st.E, 'MON0ITM.DAX', id, R.encodeItems(items));
        d.append(h('details', { class: 'box', open: s.openItem === k, ontoggle: e => { if (e.target.open) s.openItem = k; } }, h('summary', null, R.itemName(tpl, N, true) + ' – ' + tx('type') + ' ' + tpl.itemType),
          fieldForm(R.TEMPLATE, tpl, commit)));
      });
    } else d.append(h('p', { class: 'hint' }, tx('No items record.')));
    const efB = E_.getRecord(st.E, 'MON0SPC.DAX', id);
    if (efB) {
      const effs = R.decodeEffects(efB);
      d.append(h('h4', null, tx('Effects') + ' (MON0SPC #' + id + ')'));
      effs.forEach(ef => d.append(h('div', { class: 'box' }, fieldForm(R.EFFECT, ef, () => E_.setRecord(st.E, 'MON0SPC.DAX', id, R.encodeEffects(effs))))));
    }
  }

  // ---------------------------------------------------------------------------------------- items (ITEM0 templates + ITEMS types)
  function renderItems() {
    const s = st.items, N = names();
    const tpls = R.decodeTemplates(E_.getRecord(st.E, 'ITEM0.DAX', 1)), types = R.decodeItemTypes(E_.getFile(st.E, 'ITEMS'));
    const l = $('l-items'); l.textContent = '';
    const tb = h('tbody');
    tpls.forEach((t, i) => tb.append(h('tr', { class: i === s.i ? 'sel' : '', onclick: () => { s.i = i; render(); } }, h('td', { class: 'num' }, i), h('td', null, t.itemType === 255 ? '(' + tx('empty') + ')' : R.itemName(t, N, true)), h('td', { class: 'num' }, t.itemType === 255 ? '' : t.itemType))));
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', { class: 'num' }, '#'), h('th', null, tx('Name')), h('th', { class: 'num' }, tx('Type')))), tb));
    const d = $('d-items'); d.textContent = '';
    const t = tpls[s.i];
    d.append(h('h3', null, tx('Item template') + ' ' + s.i + ' – ' + (t.itemType === 255 ? tx('empty') : R.itemName(t, N, true))),
      h('p', { class: 'hint' }, tx('ITEM0.DAX: the item templates scripts and shops hand out. The name is built from three words of the EXE word table (shown last word first).')),
      h('div', { class: 'box' }, fieldForm(R.TEMPLATE, t, () => E_.setRecord(st.E, 'ITEM0.DAX', 1, R.encodeTemplates(tpls)))));
    if (t.itemType !== 255 && types[t.itemType]) {
      const row = types[t.itemType];
      d.append(h('h4', null, tx('Item type') + ' ' + t.itemType + ' (ITEMS)'), h('p', { class: 'hint' }, tx('Shared by every item of this type (ITEMS file, 9 bytes per type).')),
        h('div', { class: 'box' }, fieldForm(R.ITEM_TYPE, row, () => E_.setBytes(st.E, 'ITEMS', 0, R.encodeItemTypes(types)))));
    }
  }

  // ---------------------------------------------------------------------------------------- EXE texts
  function renderExeText() {
    const s = st.exe, exe = E_.getFile(st.E, 'START.EXE');
    const l = $('l-exetext'); l.textContent = '';
    if (!exe) { l.append(h('p', { class: 'bad' }, 'START.EXE ' + tx('not found'))); return; }
    const T = R.findTextTables(exe), base = R.findTextTables(st.P.raw['START.EXE']);
    if (!s.t || !T[s.t]) s.t = Object.keys(T)[0];
    const tb = h('tbody');
    for (const k of Object.keys(T)) {
      const ed = T[k].strings.some((x, i) => x !== base[k].strings[i]);
      tb.append(h('tr', { class: k === s.t ? 'sel' : '', onclick: () => { s.t = k; render(); } }, h('td', { class: ed ? 'ed' : '' }, k), h('td', { class: 'num' }, T[k].count), h('td', { class: 'num' }, T[k].maxLen)));
    }
    l.append(h('table', { class: 'list' }, h('thead', null, h('tr', null, h('th', null, tx('Table')), h('th', { class: 'num' }, '#'), h('th', { class: 'num' }, tx('max')))), tb),
      h('p', { class: 'hint' }, tx('Text tables in START.EXE (Pascal String[n], changed in place: a text cannot be longer than its field).')));
    const d = $('d-exetext'); d.textContent = '';
    const tab = T[s.t];
    d.append(h('h3', null, s.t + ' – ' + tab.count + ' × String[' + tab.maxLen + '] @ ' + hex(tab.offset, 5)));
    const rows = h('tbody');
    tab.strings.forEach((str, k) => {
      const orig = base[s.t].strings[k];
      const inp = h('input', { type: 'text', value: str, maxlength: tab.maxLen, style: 'width:' + (tab.maxLen + 3) + 'ch', class: str !== orig ? 'ed' : '', 'data-k': k, onchange: e => {
        try { const r = R.encodeTextEntry(E_.getFile(st.E, 'START.EXE').slice(), tab, k, e.target.value); E_.setBytes(st.E, 'START.EXE', r.offset, r.bytes); }
        catch (err) { status(String(err.message || err), 'bad'); render(); } } });
      rows.append(h('tr', null, h('td', { class: 'num' }, k), h('td', null, inp), h('td', { class: 'hint' }, str !== orig ? tx('Original') + ': ' + orig : '')));
    });
    d.append(h('table', { class: 'list', style: 'width:auto' }, rows));
  }

  // ---------------------------------------------------------------------------------------- problems / info
  function renderProblems() {
    const d = $('d-problems'); d.textContent = '';
    const list = B.problems(st.E).concat(st.P.errors.map(m => ({ sev: 'error', msg: m })), st.id.warnings.map(m => ({ sev: 'warn', msg: m })));
    if (!list.length) { d.append(h('p', { class: 'good' }, tx('No problems.'))); return; }
    for (const p of list) d.append(h('div', { class: 'pb ' + p.sev }, h('span', { class: 'sev' }, tx(p.sev === 'error' ? 'error' : p.sev === 'warn' ? 'warning' : p.sev)), h('span', null, (p.file ? p.file + (p.id !== undefined ? ' #' + p.id : '') + ': ' : '') + p.msg)));
  }
  function renderInfo() {
    const d = $('d-info'); d.textContent = '';
    const id = st.id;
    d.append(h('h3', null, tx('Game files')),
      h('p', { class: id.known === id.total ? 'good' : 'warn' }, id.known === id.total ? tx('German release recognised') + ' (' + id.known + '/' + id.total + ')' : tx('Unknown version: the formats may differ, test edits carefully.') + ' (' + id.known + '/' + id.total + ')'));
    const tb = h('tbody');
    for (const n of Object.keys(st.P.raw).sort()) {
      const f = st.P.raw[n], k = D.KNOWN[n], crc = C.crc32(f), ok = k && k[0] === f.length && k[1] === crc;
      tb.append(h('tr', null, h('td', { class: 'mono' }, n), h('td', { class: 'num' }, f.length), h('td', { class: 'mono ' + (k ? (ok ? 'good' : 'warn') : '') }, hex(crc, 8))));
    }
    d.append(h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, 'File'), h('th', { class: 'num' }, tx('Size')), h('th', null, 'CRC32'))), tb));
  }

  // ============================================================================================ header actions
  function saveZip() {
    let r;
    try { r = B.build(st.E); } catch (e) { status(String(e.message || e), 'bad'); return; }
    if (!r.ok) { status(tx('Build refused') + ': ' + r.problems.filter(p => p.sev === 'error').map(p => p.msg).join('; '), 'bad'); showTab('problems'); return; }
    if (!r.files.length) { status(tx('No edits: nothing to save.'), 'warn'); return; }
    download('buckrogers_changed_files.zip', B.zip(r.files), 'application/zip');
    status(tx('Saved') + ': ' + r.files.map(f => f.name).join(', ') + ' – ' + tx('Copy these files over your game folder (back it up first)'), 'good');
  }
  function saveProject() {
    download('buckrogers_project.json', JSON.stringify(E_.toProject(st.E), null, 1), 'application/json');
    st.savedSnap = snap(); status(tx('Saved') + ': buckrogers_project.json', 'good');
  }
  async function openProject(file) {
    if (!st.E) { status(tx('Load a game folder first'), 'warn'); return; }
    let json; try { json = JSON.parse(await file.text()); } catch (e) { status(String(e), 'bad'); return; }
    const r = E_.loadProject(st.E, json);
    if (!r.ok) { status(r.problems.join('; '), 'bad'); return; }
    st.savedSnap = snap(); status(tx('Project loaded') + (r.problems.length ? ' – ' + r.problems.join('; ') : ''), r.problems.length ? 'warn' : 'good');
  }

  function init() {
    I.applyStatic();
    B.addCheck(E => G.check(E, E_)); B.addCheck(E => L.check(E, E_)); B.addCheck(geoCheck); B.addCheck(E => R.check(E, E_));
    document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
    $('btnLoad').onclick = () => $('dirpick').click();
    $('dirpick').onchange = ev => { if (ev.target.files.length) openEntries(fromFileList(ev.target.files)); ev.target.value = ''; };
    const w = $('welcome');
    w.onclick = () => $('dirpick').click();
    for (const el of [w, document.body]) {
      el.addEventListener('dragover', ev => { ev.preventDefault(); w.classList.add('drag'); });
      el.addEventListener('dragleave', () => w.classList.remove('drag'));
      el.addEventListener('drop', async ev => {
        ev.preventDefault(); w.classList.remove('drag');
        const dt = ev.dataTransfer;
        if (st.E && dt.files.length === 1 && /\.json$/i.test(dt.files[0].name)) { openProject(dt.files[0]); return; }
        openEntries(await fromDrop(dt));
      });
    }
    $('btnUndo').onclick = () => E_.undo(st.E); $('btnRedo').onclick = () => E_.redo(st.E);
    $('saveproj').onclick = saveProject; $('savezip').onclick = saveZip;
    $('btnproj').onclick = () => $('projfile').click();
    $('projfile').onchange = ev => { if (ev.target.files[0]) openProject(ev.target.files[0]); ev.target.value = ''; };
    $('langEn').onclick = () => { I.setLang('en'); updateEditUi(); render(); };
    $('langDe').onclick = () => { I.setLang('de'); updateEditUi(); render(); };
    document.addEventListener('keydown', ev => {
      if (!st.E || (ev.target.matches && ev.target.matches('input, textarea, select'))) return;
      if (st.tab === 'maps' && !ev.ctrlKey) mapsKey(ev);
      const UE = st.tab === 'save' && st.save ? st.save.E : st.E;
      if (ev.ctrlKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); E_.undo(UE); }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'y') { ev.preventDefault(); E_.redo(UE); }
    });
    window.addEventListener('beforeunload', ev => { if (dirty() || (st.save && E_.count(st.save.E))) { ev.preventDefault(); ev.returnValue = ''; } });
  }
  init();
  window.BRAPP = { st, openEntries };
})();
