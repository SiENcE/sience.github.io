// Text tab: browse every string of the game with its pointers, edit with live Huffman encoding, save a patched ROM / project.
// Data: text.js (tools/textdb.py), builder: build.js. Glue to the page comes from app.js (ctx).
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const T = root.SRT, B = root.SRB;
  let ctx = null, db = null;
  const edits = new Map();          // ptr -> edited display text
  let sel = null;                   // selected ptr
  let lastWrap = 160;
  const GROUPS = [['all', 'all strings'], ['msg', 'messages'], ['dlg', 'dialogue'], ['kw', 'keywords'], ['type', 'object names'], ['other', 'other (UI, menus)']];
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const cpu = s => '$' + hex(s.bank, 2) + ':' + hex(s.addr, 4);

  function load(rom) {
    const { tree, strings } = T.allStrings(rom);
    const by = new Map(strings.map(s => [s.ptr, s]));
    const sources = T.sources(rom), refs = new Map();
    for (const [k, i, j, p] of sources) {
      if (!refs.has(p)) refs.set(p, []);
      refs.get(p).push([k, i, j]);
    }
    const dlg = T.dialogueRecords(rom);
    const use = T.usage(rom, root.SRV);
    db = { rom, tree, strings, by, sources, refs, dlg, useMsg: new Map(use.msg), useDlg: new Map(use.dlg) };
    edits.clear();
    sel = null;
  }

  const cur = s => edits.has(s.ptr) ? edits.get(s.ptr) : s.text;
  const keyName = k => k < T.N_KW ? (db.by.get(db.rom[T.off(0x8D, 0x8000 + 2 * k)] | (db.rom[T.off(0x8D, 0x8001 + 2 * k)] << 8)) || {}).text || '?'
    : k === 0xFD ? tx('no keyword matched') : '$' + hex(k, 2);

  function rowsFor(group) {
    const rows = [], S = s => db.by.get(s);
    const push = (ptr, label) => { const s = S(ptr); if (s) rows.push({ ptr, label, s }); };
    if (group === 'all') for (const s of db.strings) { if (s.text !== '' || db.refs.has(s.ptr)) rows.push({ ptr: s.ptr, label: cpu(s), s }); }
    else if (group === 'other') for (const s of db.strings) { if (!db.refs.has(s.ptr) && s.text !== '') rows.push({ ptr: s.ptr, label: cpu(s), s }); }
    else for (const [k, i, j, p] of db.sources) {
      if (k !== group) continue;
      if (k === 'msg') push(p, 'msg ' + i);
      else if (k === 'kw') push(p, 'kw ' + i);
      else if (k === 'type') push(p, 'type ' + i);
      else if (k === 'dlg') push(p, 'dlg ' + i + '.' + j + ' ' + keyName(db.dlg[i].ents[j].key));
    }
    return rows;
  }

  function renderList() {
    const group = $('txGroup').value, q = $('txFilter').value.trim().toLowerCase();
    let rows = rowsFor(group);
    if (q) rows = rows.filter(r => (r.label + ' ' + cur(r.s)).toLowerCase().includes(q));
    $('txCount').textContent = rows.length + ' / ' + db.strings.length;
    const box = $('txList');
    box.textContent = '';
    const t = document.createElement('table'), tb = document.createElement('tbody');
    const shown = rows.slice(0, 600);
    for (const r of shown) {
      const tr = document.createElement('tr');
      if (r.ptr === sel) tr.className = 'sel';
      const c1 = document.createElement('td'), c2 = document.createElement('td'), c3 = document.createElement('td');
      c1.textContent = r.label;
      c2.textContent = (edits.has(r.ptr) ? '✎ ' : '') + cur(r.s).replace(/\|/g, '').slice(0, 70);
      c3.textContent = r.s.n;
      tr.append(c1, c2, c3);
      tr.onclick = () => select(r.ptr);
      tb.appendChild(tr);
    }
    t.appendChild(tb);
    box.appendChild(t);
    if (rows.length > shown.length) { const p = document.createElement('div'); p.className = 'hint'; p.textContent = tx('first 600 shown – use the filter'); box.appendChild(p); }
  }

  // preview in the game's own font (text.js layout(): 1bpp 8x8 glyphs from $8C:F8EA, widths from $81:AC0C, bold word after '|')
  function preview(text, box) {
    box.textContent = '';
    let lines;
    try { lines = T.layout(db.rom, text, +$('txWrap').value || 160); } catch (e) { box.textContent = e.message; return; }
    const scale = 3, pitch = 9;
    const wpx = Math.max(...lines.map(l => l[0].length)) + 8, hpx = lines.length * pitch + 6;
    const cv = document.createElement('canvas');
    cv.id = 'txCanvas'; cv.width = wpx * scale; cv.height = hpx * scale;
    const g = cv.getContext('2d');
    g.fillStyle = '#2a0000'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#f4f0e8';
    lines.forEach((rows, li) => rows.forEach((row, r) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '1') g.fillRect((x + 4) * scale, (li * pitch + 3 + r) * scale, scale, scale);
    }));
    box.appendChild(cv);
  }

  function check(text, s) {
    const st = { ok: true, msg: '', bytes: 0 };
    try {
      const enc = T.encode(db.tree, text, true);
      st.bytes = enc.length;
      if (enc.length > s.n) { st.ok = false; st.msg = tx('too long') + ': ' + enc.length + ' > ' + s.n + ' ' + tx('bytes') + ' (' + (enc.length - s.n) + ' ' + tx('over') + ')'; }
      else st.msg = enc.length + ' / ' + s.n + ' ' + tx('bytes');
    } catch (e) { st.ok = false; st.msg = tx('cannot encode') + ': ' + e.message; }
    return st;
  }

  function select(ptr) {
    sel = ptr;
    const s = db.by.get(ptr), d = $('txDetail');
    if (!s) { d.textContent = ''; return; }
    d.textContent = '';
    const h = document.createElement('div');
    h.className = 'hint';
    h.textContent = tx('pointer') + ' $' + hex(ptr, 4) + '  →  ' + cpu(s) + '  (' + tx('file offset') + ' 0x' + hex(T.off(s.bank, s.addr), 5) + ', ' + s.n + ' ' + tx('bytes') + ')';
    d.appendChild(h);
    const refs = (db.refs.get(ptr) || []).map(([k, i, j]) => k === 'dlg' ? 'dlg ' + i + '.' + j : k + ' ' + i);
    const rl = document.createElement('div');
    rl.className = 'hint';
    rl.textContent = tx('referenced by') + ': ' + (refs.length ? refs.join(', ') : tx('code or tables not catalogued yet'));
    d.appendChild(rl);
    // scripts that show this message / start this dialogue record
    const users = new Set();
    for (const [k, i] of db.refs.get(ptr) || []) {
      const u = k === 'msg' ? db.useMsg.get(i) : k === 'dlg' ? db.useDlg.get(i) : null;
      if (u) u.forEach(x => users.add(x));
    }
    if (users.size) {
      const ul = document.createElement('div');
      ul.className = 'hint';
      ul.append(tx('used by scripts') + ': ');
      [...users].sort((a, b) => a - b).slice(0, 24).forEach((id, n) => {
        const a = document.createElement('a'); a.className = 'lnk'; a.textContent = id; a.onclick = () => ctx.openScript(id);
        if (n) ul.append(', ');
        ul.appendChild(a);
      });
      d.appendChild(ul);
    }
    const ta = document.createElement('textarea');
    ta.id = 'txEdit'; ta.rows = 5; ta.spellcheck = false; ta.value = cur(s);
    d.appendChild(ta);
    const info = document.createElement('div'); info.id = 'txInfo'; d.appendChild(info);
    const pv = document.createElement('div'); pv.id = 'txPreview'; pv.className = 'tx-preview'; d.appendChild(pv);
    const wr = document.createElement('div'); wr.className = 'hint';
    wr.append(tx('preview: game font, wrap at') + ' ');
    const wi = document.createElement('input'); wi.id = 'txWrap'; wi.type = 'number'; wi.min = 40; wi.max = 240; wi.value = lastWrap; wi.style.width = '4.5em';
    wi.oninput = () => { lastWrap = wi.value; ta.oninput(); };
    wr.append(wi, ' px');
    d.appendChild(wr);
    const bar = document.createElement('div'); bar.className = 'grp'; bar.style.marginTop = '4px';
    const ins = document.createElement('select');
    ins.innerHTML = '<option value="">' + tx('insert…') + '</option>' + ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü', '|', '<8>', '<4>', '<1>', '<16>', '<17>'].map(c => '<option>' + c + '</option>').join('');
    ins.onchange = () => { if (ins.value) { const p = ta.selectionStart; ta.setRangeText(ins.value, p, ta.selectionEnd, 'end'); ta.focus(); ta.oninput(); } ins.value = ''; };
    const rev = document.createElement('button'); rev.textContent = tx('Revert'); rev.onclick = () => { if (ctx.textBefore) ctx.textBefore('t' + ptr); edits.delete(ptr); ta.value = s.text; ta.oninput(); renderList(); updateBar(); };
    bar.append(ins, rev);
    d.appendChild(bar);
    const upd = () => {
      const c = check(ta.value, s);
      info.textContent = c.msg; info.className = c.ok ? 'good' : 'bad';
      preview(ta.value, pv);
      if (ta.value === s.text) edits.delete(ptr); else if (c.ok) edits.set(ptr, ta.value); else edits.delete(ptr);
      updateBar();
    };
    ta.oninput = () => { if (ctx.textBefore) ctx.textBefore('t' + ptr); upd(); renderRow(); };
    upd();
    renderList();
  }
  function renderRow() { /* the list is redrawn on selection / filter; keep typing cheap */ }

  function updateBar() {
    const n = edits.size;
    $('txEdits').textContent = n ? n + ' ' + tx('edited') : tx('no edits');
    if (ctx && ctx.editsChanged) ctx.editsChanged();
  }

  function build() {
    const r = B.buildText(db.rom, edits);
    const msgs = r.problems.map(p => '$' + hex(p.ptr, 4) + ': ' + p.kind + ' ' + p.detail);
    if (!r.readBack.ok) msgs.push('readBack: ' + r.readBack.errors.join('; '));
    return { result: r, messages: msgs };
  }
  const projectObject = () => ({ format: 'shadowrun-editor-project', version: 1, rom_crc32: 'e420e96f',
    text: Object.fromEntries([...edits.entries()].sort((a, b) => a[0] - b[0]).map(([p, t]) => ['$' + hex(p, 4), t])) });
  function loadProject(obj) {
    if (!obj || obj.format !== 'shadowrun-editor-project') throw new Error('not a project file');
    let n = 0;
    for (const [k, t] of Object.entries(obj.text || {})) {
      const p = parseInt(k.replace('$', ''), 16);
      if (db.by.has(p) && typeof t === 'string') { edits.set(p, t); n++; }
    }
    renderList(); updateBar();
    return n;
  }

  function init(c) {
    ctx = c;
    $('txGroup').innerHTML = GROUPS.map(([v, l]) => '<option value="' + v + '">' + tx(l) + '</option>').join('');
    $('txGroup').onchange = renderList;
    $('txFilter').oninput = renderList;
  }
  function show() { if (db) { renderList(); updateBar(); if (sel !== null) select(sel); } }
  function reset(rom) { try { load(rom); } catch (e) { db = null; ctx.status('text: ' + e.message, 'bad'); } }

  root.SRTab = { init, show, reset, edits, build, select, projectObject, loadProject, get db() { return db; } };
})(window);
