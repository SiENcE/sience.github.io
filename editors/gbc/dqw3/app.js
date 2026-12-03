// Dragon Warrior III editor (GBC): UI. Decoders live in rom.js / text.js / gfx.js, the edit model and builder in edits.js.
(function () {
  'use strict';
  const R = window.DW3R, T = window.DW3T, G = window.DW3G, E = window.DW3E, I = window.DW3I, H = window.DW3H, MT = window.DW3MAPTAB;
  const tx = s => I.tx(s);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hx = R.hx;
  const S = { rom: null, model: null, name: '', view: 'text', tab: 'msg', sel: null, tileOff: null, bank: null, survey: null, textBanks: null, listLimit: 400 };
  const VIEW_TABS = { text: ['msg'], map: ['map', 'cell'], tiles: ['tile'], rommap: ['bank'] };

  function status(msg, cls) { const el = $('status'); el.textContent = msg; el.className = cls || ''; }

  // ---------- i18n ----------
  function applyLang() {
    document.querySelectorAll('[data-i]').forEach(el => { el.textContent = tx(el.getAttribute('data-i')); });
    document.querySelectorAll('[data-ph]').forEach(el => { el.placeholder = tx(el.getAttribute('data-ph')); });
    $('langEn').classList.toggle('on', I.lang === 'en'); $('langDe').classList.toggle('on', I.lang === 'de');
    document.title = tx('Dragon Warrior III editor (GBC)');
    if (S.model) { fillGroups(); refreshAll(); }
    if (!$('help').hidden) H.open($('help'), I.lang, H.current);
  }

  // ---------- ROM loading ----------
  function loadRomBytes(buf, name) {
    const id = R.identify(new Uint8Array(buf));
    if (!id.ok || !id.known) {
      const why = id.problems.slice();
      if (id.ok && !id.known) why.push(tx('CRC32 is') + ' ' + hx(id.crc, 8) + ', ' + tx('expected') + ' ' + hx(R.KNOWN_CRC, 8) + ' (' + tx('another revision or a modified ROM') + ')');
      $('welcomeErr').textContent = tx('This ROM is refused:') + ' ' + why.join('; ');
      $('welcome').hidden = false;
      return false;
    }
    S.rom = id.rom; S.name = name;
    S.model = new E.Model(S.rom);
    S.model.on(onModelChange);
    S.textBanks = new Set(S.model.msgs.map(m => m.bank));
    S.survey = G.survey(S.rom, S.textBanks);
    S.sel = null; S.tileOff = null; S.bank = null;
    $('welcome').hidden = true; $('welcomeErr').textContent = '';
    $('fname').textContent = name;
    ['bOpenProj', 'bSaveProj', 'bSaveRom'].forEach(b => { $(b).disabled = false; });
    fillGroups();
    MT.init(S.rom);
    const first = S.model.byId.get('5.5.1');
    S.sel = first ? first.offset : S.model.msgs[0].offset;
    refreshAll();
    status(tx('ROM loaded:') + ' ' + S.model.msgs.length + ' ' + tx('text ids') + ', ' + S.model.blocks.size + ' ' + tx('distinct texts'), 'good');
    return true;
  }
  function pickRom(file) {
    const fr = new FileReader();
    fr.onload = () => loadRomBytes(fr.result, file.name);
    fr.readAsArrayBuffer(file);
  }

  // ---------- model events ----------
  function onModelChange() { refreshAll(); }
  function refreshAll() {
    updateEditButtons();
    renderProblems();
    if (S.view === 'text') { renderTextList(); renderPreview(); }
    if (S.view === 'tiles') renderTiles();
    if (S.view === 'map') MT.draw();
    if (S.view === 'rommap') renderRomMap();
    renderSide();
  }
  function updateEditButtons() {
    const m = S.model;
    $('bUndo').disabled = !m || !m.undoStack.length;
    $('bRedo').disabled = !m || !m.redoStack.length;
    $('edcount').textContent = m && m.dirty() ? m.editCount() + ' ' + tx('edited texts') : '';
  }

  // ---------- views and tabs ----------
  function setView(v) {
    S.view = v;
    document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    ['text', 'map', 'tiles', 'rommap'].forEach(k => { $('v-' + k).hidden = k !== v; });
    const tabs = VIEW_TABS[v].concat(['prob', 'info']);
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('off', !tabs.includes(b.dataset.tab)));
    if (!tabs.includes(S.tab)) setTab(VIEW_TABS[v][0]); else refreshAll();
  }
  function setTab(t) {
    S.tab = t;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
    refreshAll();
  }
  function renderSide() {
    if (!S.model) return;
    if (S.tab === 'msg') renderMsgTab();
    if (S.tab === 'tile') renderTileTab();
    if (S.tab === 'map' || S.tab === 'cell') MT.renderSide(S.tab);
    if (S.tab === 'bank') renderBankTab();
    if (S.tab === 'info') renderInfo();
  }

  // ---------- Text view ----------
  function fillGroups() {
    const sel = $('txGroup'), cur = sel.value;
    const t = T.tables(S.rom);
    sel.innerHTML = '<option value="">' + esc(tx('all')) + '</option>' + t.map(g => '<option value="' + g.group + '">' + g.group + ' (' + tx('bank') + ' ' + hx(g.bank, 2) + ', ' + g.subs.reduce((n, s) => n + s.msgs.length, 0) + ')</option>').join('');
    sel.value = cur;
  }
  function filteredRows() {
    const m = S.model, q = $('txSearch').value.trim(), grp = $('txGroup').value, edOnly = $('txEdited').checked, distinct = $('txDistinct').checked;
    let addr = NaN;
    if (/^\$?[0-9a-f]{1,2}:[0-9a-f]{1,4}$/i.test(q)) addr = R.parse(q);
    const idq = /^\d+(\.\d+){0,2}\.?$/.test(q) ? q.replace(/\.$/, '') : null;
    const ql = q.toLowerCase();
    const seen = new Set(), rows = [];
    for (const msg of m.msgs) {
      if (grp !== '' && msg.group !== +grp) continue;
      if (distinct && seen.has(msg.offset)) continue;
      const text = m.textOf(msg.offset);
      if (edOnly && !m.edited(msg.offset)) continue;
      if (q) {
        if (!isNaN(addr)) { const b = m.block(msg.offset); if (!(addr >= b.offset && addr < b.offset + b.length)) continue; }
        else if (idq) { if (!(msg.id === idq || msg.id.startsWith(idq + '.'))) continue; }
        else if (!text.toLowerCase().includes(ql)) continue;
      }
      seen.add(msg.offset);
      rows.push(msg);
    }
    return rows;
  }
  function renderTextList() {
    const rows = filteredRows(), m = S.model, lim = S.listLimit;
    $('txCount').textContent = rows.length + ' ' + tx('texts');
    const html = [];
    for (const msg of rows.slice(0, lim)) {
      const text = m.textOf(msg.offset), b = m.block(msg.offset);
      const pv = text.replace(/\n/g, ' ↵ ').slice(0, 140);
      html.push('<tr data-o="' + msg.offset + '" class="' + (msg.offset === S.sel ? 'sel ' : '') + (m.edited(msg.offset) ? 'ed' : '') + '"><td class="id">' + msg.id + (b.ids.length > 1 ? ' <span class="hint">+' + (b.ids.length - 1) + '</span>' : '') + '</td><td class="ad">' + hx(msg.bank, 2) + ':' + hx(b.offset === msg.offset ? msg.addr : R.cpu(b.offset)[1], 4) + '</td><td class="pv">' + esc(pv) + '</td></tr>');
    }
    if (rows.length > lim) html.push('<tr data-more="1"><td colspan="3" class="hint">' + (rows.length - lim) + ' ' + tx('more - click to show them') + '</td></tr>');
    $('txList').innerHTML = html.join('');
  }
  function renderPreview() {
    const cv = $('txPrev');
    if (S.sel === null) { cv.width = cv.height = 1; return; }
    const m = S.model, b = m.block(S.sel);
    let bytes;
    try { bytes = m.encodeFor(S.sel, m.textOf(S.sel)); } catch (e) { bytes = S.rom.slice(b.offset, b.offset + b.length); }
    const lay = G.layout(bytes, 0, bytes.length, b.fixed);
    // the font is read from the ROM: render with a buffer that has the ROM's font
    const img = G.renderWindow(S.rom, lay), scale = 2;
    cv.width = img.w; cv.height = img.h;
    cv.style.width = img.w * scale + 'px'; cv.style.height = img.h * scale + 'px';
    cv.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
    $('txPrevHint').textContent = tx('as the game window shows it (orange = control code, red = line too long)') + ' - ' + lay.pages.length + ' ' + tx('page(s)');
  }

  // ---------- Message tab ----------
  function renderMsgTab() {
    const p = $('p-msg'), m = S.model;
    if (S.sel === null) { p.innerHTML = '<p class="hint">' + tx('Select a text in the list.') + '</p>'; return; }
    const b = m.block(S.sel), text = m.textOf(S.sel), ed = m.edited(S.sel);
    const sp = m.bankSpace(b.bank);
    let nowLen = b.length, err = '';
    try { nowLen = m.encodeFor(S.sel, text).length; } catch (e) { err = e.message; }
    const usedPct = sp.free ? Math.max(0, Math.min(100, 100 * sp.delta / sp.free)) : (sp.delta > 0 ? 100 : 0);
    p.innerHTML = '<div class="props"><h4>' + tx('Text') + ' ' + esc(b.ids[0]) + (ed ? ' <span class="warn">(' + tx('edited') + ')</span>' : '') + '</h4>' +
      '<dl><dt>' + tx('ids') + '</dt><dd>' + b.ids.map(i => '<span class="chip">' + i + '</span>').join('') + '</dd>' +
      '<dt>' + tx('address') + '</dt><dd>' + R.fmt(b.offset) + ' ($' + hx(b.offset, 6) + ')</dd>' +
      '<dt>' + tx('size') + '</dt><dd>' + b.length + ' ' + tx('bytes') + (b.fixed ? ' (' + tx('fixed-size record') + ')' : '') + (ed ? ' → ' + nowLen : '') + '</dd>' +
      '<dt>' + tx('pointer(s)') + '</dt><dd>' + b.ptrs.map(o => R.fmt(o)).join(' ') + '</dd></dl>' +
      '<h4>' + tx('Edit') + '</h4><textarea id="msgEd" spellcheck="false"></textarea>' +
      '<div class="hint" id="msgErr"></div>' +
      '<div class="acts"><button id="msgApply" class="primary" title="Ctrl+Enter">' + tx('Apply') + '</button><button id="msgReset"' + (ed ? '' : ' disabled') + '>' + tx('Reset to ROM') + '</button></div>' +
      '<h4>' + tx('Bank') + ' $' + hx(b.bank, 2) + '</h4><div class="bar' + (sp.left < 0 ? ' over' : '') + '"><div style="width:' + usedPct + '%"></div></div>' +
      '<div class="hint">' + tx('free space at the bank end') + ': ' + sp.free + ' ' + tx('bytes') + ', ' + tx('edits in this bank use') + ' ' + sp.delta + ' (' + (sp.left >= 0 ? sp.left + ' ' + tx('left') : '<span class="bad">' + (-sp.left) + ' ' + tx('too many') + '</span>') + ')</div></div>' +
      '<div class="hint">' + tx('Notation') + ': <code>\\n</code> = ' + tx('new line (Enter)') + ', <code>[wait]</code> ' + tx('wait for a button') + ', <code>[page]</code> ' + tx('new window page') + ', <code>[pause 40]</code>, <code>[E1]</code> ' + tx('other control codes with their argument bytes') + ', <code>{4B}</code> ' + tx('a raw tile (icons)') + ', <code>’s ’t ’r ’m ’v ’l ’d</code> ' + tx('ligature tiles') + ', <code>\'</code> ' + tx('the single apostrophe tile') + '.</div>';
    const ta = $('msgEd');
    ta.value = text;
    ta.classList.toggle('edited', ed);
    if (err) { $('msgErr').textContent = err; $('msgErr').className = 'bad'; }
    ta.addEventListener('input', () => {
      try { const n = m.encodeFor(S.sel, ta.value).length; $('msgErr').textContent = n + ' ' + tx('bytes') + (n !== b.length ? ' (' + (n > b.length ? '+' : '') + (n - b.length) + ')' : ''); $('msgErr').className = 'hint'; ta.classList.remove('err'); }
      catch (e) { $('msgErr').textContent = e.message; $('msgErr').className = 'bad'; ta.classList.add('err'); }
    });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); applyMsg(); } });
    $('msgApply').onclick = applyMsg;
    $('msgReset').onclick = () => { m.resetText(S.sel); status(tx('Text reset to the ROM.')); };
  }
  function applyMsg() {
    const ta = $('msgEd');
    try {
      const changed = S.model.setText(S.sel, ta.value);
      status(changed ? tx('Text changed.') : tx('No change.'), changed ? 'good' : '');
    } catch (e) { status(tx('Not applied:') + ' ' + e.message, 'bad'); }
  }

  // ---------- Tiles view ----------
  function renderTiles() {
    const bank = Math.max(0, Math.min(255, +$('tlBank').value | 0)), cols = +$('tlCols').value, z = +$('tlZoom').value;
    const pi = +$('tlPal').value;
    let pal = G.GREY;
    if (pi >= 0 && MT.V.H) { const H = MT.V.H; pal = window.DW3M.palettes(H.world ? window.DW3M.worldPalette(S.rom, MT.V.time) : H.bgpal)[pi]; }
    const img = G.sheet(S.rom, bank * R.BANK, R.BANK / 16, cols, pal);
    const cv = $('tlCanvas');
    cv.width = img.w; cv.height = img.h; cv.style.width = img.w * z + 'px'; cv.style.height = img.h * z + 'px';
    const ctx = cv.getContext('2d');
    ctx.putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
    if (S.tileOff !== null && Math.floor(S.tileOff / R.BANK) === bank) {
      const t = (S.tileOff - bank * R.BANK) >> 4;
      ctx.strokeStyle = '#7cf'; ctx.lineWidth = 1; ctx.strokeRect((t % cols) * 8 + 0.5, Math.floor(t / cols) * 8 + 0.5, 7, 7);
    }
    const s = S.survey[bank];
    $('tlInfo').textContent = tx('bank') + ' $' + hx(bank, 2) + ' (' + R.fmt(bank * R.BANK) + '-' + R.fmt(bank * R.BANK + R.BANK - 1) + ')' + (s.text ? ' - ' + tx('text bank') : '') + (bank === 1 ? ' - ' + tx('font at 01:5000') : '');
  }
  function tileAt(e) {
    const cv = $('tlCanvas'), r = cv.getBoundingClientRect(), z = +$('tlZoom').value, cols = +$('tlCols').value;
    const x = Math.floor((e.clientX - r.left) / z / 8), y = Math.floor((e.clientY - r.top) / z / 8);
    const t = y * cols + x;
    if (x < 0 || x >= cols || t < 0 || t >= R.BANK / 16) return null;
    return (+$('tlBank').value) * R.BANK + t * 16;
  }
  function renderTileTab() {
    const p = $('p-tile');
    if (S.tileOff === null) { p.innerHTML = '<p class="hint">' + tx('Click a tile in the Tiles view. Graphics are shown as 2bpp tiles in grey; most graphics of the game are uncompressed in banks $42-$49 and elsewhere (not mapped yet).') + '</p>'; return; }
    const o = S.tileOff, bytes = Array.from(S.rom.slice(o, o + 16)).map(v => hx(v, 2)).join(' ');
    const code = (o - G.FONT) / 16;
    const isFont = o >= G.FONT && o < G.FONT + 256 * 16;
    p.innerHTML = '<div class="props"><h4>' + tx('Tile') + ' ' + R.fmt(o) + '</h4><dl><dt>' + tx('offset') + '</dt><dd>$' + hx(o, 6) + '</dd><dt>' + tx('bytes') + '</dt><dd>' + bytes + '</dd>' +
      (isFont ? '<dt>' + tx('text code') + '</dt><dd>$' + hx(code, 2) + ' ' + esc(T.CHARS[code] !== undefined ? '"' + T.CHARS[code] + '"' : '') + '</dd>' : '') + '</dl><canvas id="tileBig" width="8" height="8" style="width:128px;height:128px;image-rendering:pixelated"></canvas></div>';
    const img = G.sheet(S.rom, o, 1, 1), cv = $('tileBig');
    cv.getContext('2d').putImageData(new ImageData(img.data, 8, 8), 0, 0);
  }

  // ---------- ROM map ----------
  const RM = { cw: 52, ch: 30, cols: 16 };
  function bankColour(s) {
    if (s.text) return '#3c8a50';
    if (s.bank === 0 || (s.bank === 1)) return '#3a6aa8';
    if (!s.idByte) return '#7a4a9a';
    return 'rgb(' + Math.round(40 + s.entropy * 14) + ',' + Math.round(44 + s.entropy * 12) + ',' + Math.round(70 + s.entropy * 10) + ')';
  }
  function renderRomMap() {
    $('rmTools').innerHTML = '<span class="lgd"><i style="background:#3c8a50"></i>' + tx('text') + '</span><span class="lgd"><i style="background:#3a6aa8"></i>' + tx('home bank / font') + '</span><span class="lgd"><i style="background:#7a4a9a"></i>' + tx('no bank-id byte (graphics?)') + '</span><span class="lgd"><i style="background:#6a6a96"></i>' + tx('other (brighter = higher entropy)') + '</span><span class="lgd"><i style="background:#c8b040"></i>' + tx('bar = zero-filled bank end') + '</span>';
    const cv = $('rmCanvas'), W = RM.cols * RM.cw, Hh = Math.ceil(S.survey.length / RM.cols) * RM.ch;
    cv.width = W; cv.height = Hh;
    const ctx = cv.getContext('2d');
    ctx.font = '11px monospace'; ctx.textBaseline = 'top';
    for (const s of S.survey) {
      const x = (s.bank % RM.cols) * RM.cw, y = Math.floor(s.bank / RM.cols) * RM.ch;
      ctx.fillStyle = bankColour(s); ctx.fillRect(x + 1, y + 1, RM.cw - 2, RM.ch - 2);
      const f = s.zeroTail / R.BANK;
      if (f > 0.002) { ctx.fillStyle = '#c8b040'; ctx.fillRect(x + 1, y + RM.ch - 5, Math.max(1, (RM.cw - 2) * f), 4); }
      ctx.fillStyle = '#eef'; ctx.fillText('$' + hx(s.bank, 2), x + 4, y + 4);
      if (S.model) { let e = 0; for (const o of S.model.text.keys()) if (Math.floor(o / R.BANK) === s.bank) e++; if (e) { ctx.fillStyle = '#fc6'; ctx.fillText('●' + e, x + 30, y + 4); } }
      if (S.bank === s.bank) { ctx.strokeStyle = '#7cf'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, RM.cw - 2, RM.ch - 2); }
    }
  }
  function renderBankTab() {
    const p = $('p-bank');
    if (S.bank === null) { p.innerHTML = '<p class="hint">' + tx('Click a bank in the ROM map.') + '</p>'; return; }
    const s = S.survey[S.bank], m = S.model;
    const groups = T.tables(S.rom).filter(t => t.bank === S.bank).map(t => t.group);
    const nMsg = new Set(m.msgs.filter(x => x.bank === S.bank).map(x => x.offset)).size;
    const free = T.bankFree(S.rom, S.bank);
    p.innerHTML = '<div class="props"><h4>' + tx('Bank') + ' $' + hx(S.bank, 2) + '</h4><dl>' +
      '<dt>' + tx('file range') + '</dt><dd>$' + hx(S.bank * R.BANK, 6) + '-$' + hx(S.bank * R.BANK + R.BANK - 1, 6) + '</dd>' +
      '<dt>' + tx('bank-id byte') + '</dt><dd>' + (s.idByte ? tx('yes ($4000 = bank number; code bank for far calls)') : tx('no')) + '</dd>' +
      '<dt>' + tx('entropy') + '</dt><dd>' + s.entropy.toFixed(2) + ' ' + tx('bits/byte') + '</dd>' +
      '<dt>' + tx('zero-filled end') + '</dt><dd>' + s.zeroTail + ' ' + tx('bytes') + '</dd>' +
      (s.text ? '<dt>' + tx('text groups') + '</dt><dd>' + groups.join(', ') + '</dd><dt>' + tx('texts') + '</dt><dd>' + nMsg + '</dd><dt>' + tx('free for text') + '</dt><dd>' + free.size + ' ' + tx('bytes') + '</dd>' : '') +
      '</dl><div class="acts"><button id="bkTiles">' + tx('Show as tiles') + '</button>' + (s.text ? '<button id="bkText">' + tx('Show its texts') + '</button>' : '') + '</div></div>';
    $('bkTiles').onclick = () => { $('tlBank').value = S.bank; setView('tiles'); };
    if (s.text) $('bkText').onclick = () => { $('txGroup').value = groups.length === 1 ? groups[0] : ''; $('txSearch').value = groups.length === 1 ? '' : hx(S.bank, 2) + ':4000'; setView('text'); };
  }

  // ---------- Problems / Info ----------
  function renderProblems() {
    const p = $('p-prob'), badge = $('badge');
    if (!S.model) { p.innerHTML = ''; return; }
    const probs = S.model.problems();
    const nErr = probs.filter(x => x.sev === 'error').length, nWarn = probs.filter(x => x.sev === 'warning').length;
    badge.hidden = !(nErr || nWarn); badge.textContent = nErr || nWarn; badge.className = 'badge' + (nErr ? '' : ' w');
    p.innerHTML = '<h4>' + tx('Builder') + '</h4>' + (probs.length ? probs.map((x, i) => '<div class="pb ' + x.sev + '" data-i="' + i + '"><span class="sev">' + tx(x.sev) + '</span><span>' + esc(x.msg) + '</span></div>').join('') : '<p class="hint">' + tx('No problems.') + '</p>') +
      '<p class="hint">' + tx('Errors stop Save ROM; warnings and notes do not.') + '</p>';
    p.querySelectorAll('.pb').forEach(el => { el.onclick = () => { const x = probs[+el.dataset.i]; if (x.off !== null) { S.sel = x.off; setView('text'); setTab('msg'); scrollToSel(); } }; });
  }
  function renderInfo() {
    const id = R.identify(S.rom), m = S.model;
    const bytes = [...m.blocks.values()].reduce((n, b) => n + b.length, 0);
    $('p-info').innerHTML = '<div class="props"><h4>ROM</h4><dl><dt>' + tx('file') + '</dt><dd>' + esc(S.name) + '</dd><dt>' + tx('title') + '</dt><dd>' + esc(id.title) + ' (' + esc(id.gameCode) + ')</dd><dt>CRC32</dt><dd>' + hx(id.crc, 8) + ' ' + (id.known ? '<span class="good">' + tx('known (USA)') + '</span>' : '') + '</dd><dt>' + tx('checksums') + '</dt><dd>' + (id.checksumOk ? '<span class="good">ok</span>' : '<span class="bad">' + tx('bad') + '</span>') + '</dd><dt>' + tx('mapper') + '</dt><dd>MBC5 + RAM + ' + tx('battery') + ', 4 MB, 32 KB SRAM, ' + tx('GBC only') + '</dd></dl></div>' +
      '<div class="props"><h4>' + tx('Decoded') + '</h4><dl><dt>' + tx('text ids') + '</dt><dd>' + m.msgs.length + '</dd><dt>' + tx('distinct texts') + '</dt><dd>' + m.blocks.size + ' (' + bytes + ' ' + tx('bytes') + ')</dd><dt>' + tx('text banks') + '</dt><dd>' + [...S.textBanks].sort((a, b) => a - b).map(b => hx(b, 2)).join(' ') + '</dd></dl></div>' +
      '<div class="props"><h4>' + tx('Keys') + '</h4><div class="keys">Ctrl+Z / Ctrl+Y ' + tx('undo / redo') + '<br>Ctrl+S Save ROM<br>Ctrl+Enter ' + tx('apply the text') + '<br>F1 ' + tx('help') + '<br>T / M / G / R ' + tx('views Text / Map / Tiles / ROM map') + '<br>' + tx('Map: arrows pan, + / - zoom, wheel zoom, right button or Shift + drag pans') + '<br>↑ ↓ ' + tx('previous / next text') + '</div></div>';
  }

  // ---------- saving ----------
  function download(data, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function saveRom() {
    if (!S.model) return;
    const r = S.model.build();
    if (!r.ok) { status(tx('Save ROM refused:') + ' ' + r.errors.join('; '), 'bad'); setTab('prob'); return; }
    download(r.rom, S.name.replace(/\.(gbc|gb|bin)$/i, '') + ' (edited).gbc', 'application/octet-stream');
    status(tx('ROM written') + ': ' + S.model.editCount() + ' ' + tx('edited texts') + ', ' + r.moved.length + ' ' + tx('moved to free space') + ', ' + tx('checksums fixed, read back ok'), 'good');
  }
  function saveProject() { download(JSON.stringify(S.model.toProject(), null, 1), 'dw3-project.json', 'application/json'); status(tx('Project saved.'), 'good'); }
  function openProject(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try { const r = S.model.loadProject(JSON.parse(fr.result)); status(tx('Project loaded:') + ' ' + r.applied + ' ' + tx('changes') + (r.warnings.length ? ' - ' + r.warnings.join('; ') : ''), r.warnings.length ? 'warn' : 'good'); }
      catch (e) { status(tx('Project not loaded:') + ' ' + e.message, 'bad'); }
    };
    fr.readAsText(file);
  }

  function scrollToSel() {
    const tr = document.querySelector('#txList tr.sel');
    if (tr) tr.scrollIntoView({ block: 'nearest' });
  }
  function moveSel(d) {
    const rows = [...document.querySelectorAll('#txList tr[data-o]')];
    const i = rows.findIndex(r => +r.dataset.o === S.sel);
    const n = rows[Math.max(0, Math.min(rows.length - 1, i + d))];
    if (n) { S.sel = +n.dataset.o; refreshAll(); scrollToSel(); }
  }

  // ---------- wiring ----------
  function init() {
    $('bLoad').onclick = () => $('fRom').click();
    $('fRom').onchange = e => { if (e.target.files[0]) pickRom(e.target.files[0]); e.target.value = ''; };
    const wel = $('welcome');
    wel.onclick = () => $('fRom').click();
    ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); wel.classList.add('drag'); }));
    document.addEventListener('dragleave', e => { if (!e.relatedTarget) wel.classList.remove('drag'); });
    document.addEventListener('drop', e => { e.preventDefault(); wel.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (!f) return; if (/\.json$/i.test(f.name) && S.model) openProject(f); else pickRom(f); });
    document.querySelectorAll('#views button').forEach(b => { b.onclick = () => setView(b.dataset.view); });
    document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => setTab(b.dataset.tab); });
    $('bUndo').onclick = () => S.model && S.model.undo();
    $('bRedo').onclick = () => S.model && S.model.redo();
    $('bSaveRom').onclick = saveRom;
    $('bSaveProj').onclick = saveProject;
    $('bOpenProj').onclick = () => $('fProj').click();
    $('fProj').onchange = e => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ''; };
    $('bHelp').onclick = () => H.open($('help'), I.lang);
    $('langEn').onclick = () => { I.setLang('en'); applyLang(); };
    $('langDe').onclick = () => { I.setLang('de'); applyLang(); };
    let tmr = null;
    $('txSearch').oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { S.listLimit = 400; renderTextList(); }, 150); };
    ['txGroup', 'txEdited', 'txDistinct'].forEach(id => { $(id).onchange = () => { S.listLimit = 400; renderTextList(); }; });
    $('txList').onclick = e => {
      const tr = e.target.closest('tr'); if (!tr) return;
      if (tr.dataset.more) { S.listLimit += 2000; renderTextList(); return; }
      S.sel = +tr.dataset.o; if (S.tab !== 'msg') setTab('msg'); else refreshAll();
    };
    ['tlBank', 'tlCols', 'tlZoom', 'tlPal'].forEach(id => { $(id).onchange = renderTiles; });
    $('tlPrev').onclick = () => { $('tlBank').value = Math.max(0, +$('tlBank').value - 1); renderTiles(); };
    $('tlNext').onclick = () => { $('tlBank').value = Math.min(255, +$('tlBank').value + 1); renderTiles(); };
    $('tlGo').onchange = () => { const o = R.parse($('tlGo').value); if (isNaN(o) || o >= R.ROM_SIZE) { status(tx('not an address'), 'bad'); return; } $('tlBank').value = Math.floor(o / R.BANK); S.tileOff = o & ~15; renderTiles(); setTab('tile'); };
    $('tlCanvas').onmousemove = e => { const o = tileAt(e); $('cursor').textContent = o === null ? '' : R.fmt(o) + '  $' + hx(o, 6); };
    $('tlCanvas').onclick = e => { const o = tileAt(e); if (o === null) return; S.tileOff = o; renderTiles(); setTab('tile'); };
    $('rmCanvas').onclick = e => {
      const r = $('rmCanvas').getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / RM.cw), y = Math.floor((e.clientY - r.top) / RM.ch);
      const b = y * RM.cols + x; if (b < 0 || b >= 256) return;
      S.bank = b; renderRomMap(); setTab('bank');
    };
    $('rmCanvas').onmousemove = e => { const r = $('rmCanvas').getBoundingClientRect(), b = Math.floor((e.clientY - r.top) / RM.ch) * RM.cols + Math.floor((e.clientX - r.left) / RM.cw); $('cursor').textContent = b >= 0 && b < 256 ? tx('bank') + ' $' + hx(b, 2) : ''; };
    // splitter
    const sp = $('splitter'), side = $('side');
    sp.onpointerdown = e => {
      sp.setPointerCapture(e.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing');
      const x0 = e.clientX, w0 = side.offsetWidth;
      sp.onpointermove = ev => { side.style.width = Math.max(300, Math.min(window.innerWidth - 300, w0 - (ev.clientX - x0))) + 'px'; };
      sp.onpointerup = () => { sp.onpointermove = null; sp.classList.remove('drag'); document.body.classList.remove('resizing'); };
    };
    sp.ondblclick = () => { side.style.width = side.offsetWidth > 450 ? '400px' : '620px'; };
    document.addEventListener('keydown', e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (e.key === 'F1') { e.preventDefault(); if ($('help').hidden) H.open($('help'), I.lang); else $('help').hidden = true; return; }
      if (e.key === 'Escape' && !$('help').hidden) { $('help').hidden = true; return; }
      if (!S.model) return;
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveRom(); return; }
      if (typing) return;
      if (e.ctrlKey && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); S.model.undo(); return; }
      if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); S.model.redo(); return; }
      if (e.ctrlKey || e.altKey) return;
      if (e.key === 't' || e.key === 'T') setView('text');
      else if (e.key === 'g' || e.key === 'G') setView('tiles');
      else if (e.key === 'm' || e.key === 'M') setView('map');
      else if (e.key === 'r' || e.key === 'R') setView('rommap');
      else if (S.view === 'map' && MT.key(e)) e.preventDefault();
      else if (S.view === 'text' && e.key === 'ArrowDown') { e.preventDefault(); moveSel(1); }
      else if (S.view === 'text' && e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1); }
    });
    MT.wire({ changed: () => renderSide(), select: () => { if (S.tab !== 'cell') setTab('cell'); else renderSide(); } });
    window.addEventListener('beforeunload', e => { if (S.model && S.model.dirty()) { e.preventDefault(); e.returnValue = ''; } });
    applyLang();
    setView('text');
  }
  window.DW3APP = { S, loadRomBytes, setView, setTab };
  init();
})();
