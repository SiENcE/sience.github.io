// Music tab: the 191 songs, played by the game's own N-SPC engine (editor/spc.js = SPC700 + DSP in the page, data from editor/audio.js) and shown as a tracker
// (editor/song.js). Like the Raiden editor, the tracker is the main view: while the tab is open it fills the big area (#musicwrap, where the map is) with a toolbar and a time grid
// (rows = ticks / row step, 8 voices x Note / Len / Ins / Fx, play cursor, in-place editing with the keyboard); the side panel keeps the song list, volume / scope,
// the edit box and the sound effects. Docs: docs/formats/AUDIO.md. Exports root.EBMusic.
(function (root) {
  'use strict';
  const AU = root.EBAUDIO, SG = root.EBSONG;
  const tx = (s) => root.EBI.tx(s);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] === true) e.setAttribute(k, ''); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  const $ = (id) => document.getElementById(id);
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const SHORT = { 0xE0: 'ins', 0xE1: 'pan', 0xE2: 'panfd', 0xE3: 'vib', 0xE4: 'vib0', 0xE5: 'mvol', 0xE6: 'mvolfd', 0xE7: 'tempo', 0xE8: 'tmpfd', 0xE9: 'trn', 0xEA: 'ctrn', 0xEB: 'trem', 0xEC: 'trem0', 0xED: 'vol', 0xEE: 'volfd',
    0xEF: 'call', 0xF0: 'vibfd', 0xF1: 'pe>', 0xF2: 'pe<', 0xF3: 'pe0', 0xF4: 'fine', 0xF5: 'echo', 0xF6: 'echo0', 0xF7: 'echop', 0xF8: 'echofd', 0xF9: 'slide', 0xFA: 'pbase' };
  const VCOL = ['#ee5555', '#44ccff', '#44dd66', '#ffcc44', '#cc88ff', '#ff8844', '#44ddcc', '#cccccc'];
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);

  let usage = null, host = { goTo: null, model: null, changed: null }, om = null, selCell = null, lastRev = -1, octave = 3, lastPitch = 24, rowStep = 0;
  let rom = null, eng = null, song = 0, filter = '', sec = 0, follow = true, mute = 0, rows = [];
  let info = null;            // decoded song: { a, np, po (play order), secs }
  let player = null, ac = null, node = null, gain = null, playing = false, raf = 0, lastScope = null;
  let ql = new Float32Array(0), qr = new Float32Array(0), frac = 0;

  // ---- audio output (WebAudio, pull from the emulator in the audio callback, resample 32 kHz -> context rate)
  function startAudio() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { root.EBMusic.msg(tx('no WebAudio in this browser'), 'warn'); return false; }
    if (!ac) { try { ac = new AC({ sampleRate: 32000 }); } catch (e) { ac = new AC(); } }
    if (ac.state === 'suspended') ac.resume().catch(() => { /* needs a user gesture */ });
    if (!node) {
      gain = ac.createGain(); gain.gain.value = volume(); gain.connect(ac.destination);
      node = ac.createScriptProcessor(4096, 0, 2);
      node.onaudioprocess = (ev) => {
        const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1);
        if (!player || !playing) { L.fill(0); R.fill(0); return; }
        fill(L, R, ac.sampleRate);
      };
      node.connect(gain);
    }
    return true;
  }
  const volume = () => { const v = $('muVol'); return v ? +v.value / 100 : 0.8; };
  function stopAudio() {
    playing = false;
    if (node) { try { node.disconnect(); } catch (e) { /* closed */ } node = null; }
    if (ac && ac.state === 'running') ac.suspend().catch(() => { /* ignore */ });
    cancelAnimationFrame(raf); raf = 0;
  }
  function fill(L, R, rate) {
    const n = L.length, step = 32000 / rate, need = Math.ceil(n * step + frac + 2);
    if (ql.length < need) {
      const more = player.render(need - ql.length + 1024), m = more.length >> 1, nl = new Float32Array(ql.length + m), nr = new Float32Array(qr.length + m);
      nl.set(ql); nr.set(qr);
      for (let i = 0; i < m; i++) { nl[ql.length + i] = more[2 * i] / 32768; nr[qr.length + i] = more[2 * i + 1] / 32768; }
      ql = nl; qr = nr;
    }
    let pos = frac;
    for (let i = 0; i < n; i++, pos += step) { const k = Math.floor(pos), t = pos - k; L[i] = ql[k] + (ql[k + 1] - ql[k]) * t; R[i] = qr[k] + (qr[k + 1] - qr[k]) * t; }
    const used = Math.floor(pos); frac = pos - used; lastScope = L.slice(0); ql = ql.subarray(used); qr = qr.subarray(used);
  }

  // ---- the player: a fresh engine per song (the packs of the song are put into ARAM, the engine started like after the game's upload)
  function applyMute() {
    if (!player) return;
    const dsp = player.apu.dsp;
    if (!dsp._muteHook) { const w0 = dsp.write.bind(dsp); dsp.write = function (adr, val) { return w0(adr, adr === 0x4C ? val & ~(player.muteMask || 0) : val); }; dsp._muteHook = true; }
    player.muteMask = mute;
  }
  function play(n) {
    stopAudio();
    if (!select(n, true)) return;
    player = new AU.Player(rom, n); ql = new Float32Array(0); qr = new Float32Array(0); frac = 0; applyMute();
    if (!startAudio()) return;
    playing = true; if (!raf) raf = requestAnimationFrame(frame);
    refreshButtons();
    root.EBMusic.msg(tx('playing song') + ' ' + n);
  }
  // an effect: through the running engine, or a quiet one (song 4 has no notes: only its sample set is loaded)
  function sfx(id, port) {
    if (!player) { stopAudio(); player = new AU.Player(rom, 4); ql = new Float32Array(0); qr = new Float32Array(0); frac = 0; applyMute(); player.render(16000); }
    player.sfx(id, port);
    if (!startAudio()) return;
    playing = true; if (!raf) raf = requestAnimationFrame(frame);
    root.EBMusic.msg(tx('sound effect') + ' ' + id + (port && port !== 3 ? ' (port ' + port + ')' : ''));
  }
  function stop() { stopAudio(); player = null; refreshButtons(); root.EBMusic.msg(tx('music stopped')); }

  // ---- decoding of the selected song
  function decode(n) {
    const a = AU.aramImage(rom, n), np = SG.nparams(a);
    let po; try { po = SG.playOrder(a, n, 120000, np); } catch (e) { return { err: String(e) }; }
    return { a, np, po, secs: po.secs, n };
  }
  function select(n) {
    if (n < 1 || n > AU.SONGS) return false;
    if (n !== song || !info) { song = n; info = decode(n); sec = firstSec(); mute = 0; selCell = null; om = AU.aramOffsets(rom, n); }
    if (info.err) { root.EBMusic.msg(info.err, 'warn'); }
    rows = []; if (!info.err) buildRows();
    refresh(true);
    return !info.err;
  }
  const firstSec = () => { const i = info && info.secs ? info.secs.findIndex((s) => s.t === 'sec') : 0; return i < 0 ? 0 : i; };

  // Time grid of the selected section: rows of `rf` ticks (the gcd of all positions and lengths, doubled while the grid would have more than 1500 rows).
  // rows[i] = { row, tick, ev: [8 arrays of the events that START in the row], cont: [8 flags: a note sounds on through the row] }; rows.len = ticks until the first track ends.
  function buildRows() {
    const s = info.secs[sec]; rows = [];
    if (!s || s.t !== 'sec') return;
    const lens = [], flat = [];
    s.tracks.forEach((p, v) => { if (!p) { lens.push(null); flat.push(null); return; } const f = SG.flatten(info.a, p, info.np); lens.push(f.total); flat.push(f); });
    const live = lens.filter((x) => x !== null), L = Math.max(1, live.length ? Math.min(...live) : 1), maxT = Math.max(1, live.length ? Math.max(...live) : 1);
    let g = 0;
    for (const f of flat) if (f) for (const e of f.out) { g = gcd(g, e.tick); if (e.dur) g = gcd(g, e.dur); }
    g = gcd(g, L); let rf = rowStep || g || 1;
    while (maxT / rf > 1500) rf *= 2;
    const n = Math.max(1, Math.ceil(maxT / rf));
    for (let i = 0; i < n; i++) rows.push({ row: i, tick: i * rf, ev: Array.from({ length: 8 }, () => []), cont: new Array(8).fill(false) });
    flat.forEach((f, v) => {
      if (!f) return;
      for (const e of f.out) {
        const r = Math.min(n - 1, Math.floor(e.tick / rf)); rows[r].ev[v].push(e);
        if (e.dur) for (let k = r + 1; k < n && k * rf < e.tick + e.dur; k++) rows[k].cont[v] = true;
      }
    });
    rows.len = L; rows.rf = rf; rows.lens = lens;
  }

  // ---- play cursor: engine tick -> (section, tick in section)
  function position() {
    if (!player || !info || info.err || player.ticks < 1) return null;
    const t = player.ticks - 1, order = info.po.order;
    let lo = 0, hi = order.length - 1, r = null;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (order[m].start <= t) { r = order[m]; lo = m + 1; } else hi = m - 1; }
    return r ? { sec: r.sec, tick: t - r.start } : null;
  }
  let lastRow = -1;
  function frame() {
    raf = 0;
    const cv = $('muScope');
    if (!playing || !player) return;
    if (cv) {
      const g = cv.getContext('2d'), w = cv.width, h = cv.height;
      g.fillStyle = '#10111a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#7cf'; g.beginPath();
      if (lastScope) for (let x = 0; x < w; x++) { const v = lastScope[Math.floor(x * lastScope.length / w)] || 0; const y = h * 0.35 - v * h * 0.33; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      const r = player.dspRegs();
      for (let v = 0; v < 8; v++) { const env = r[v * 16 + 8] / 127; g.fillStyle = env > 0.02 ? VCOL[v] : '#2a2f4c'; g.fillRect(4 + v * (w - 8) / 8, h - 6 - env * h * 0.4, (w - 8) / 8 - 3, 3 + env * h * 0.4); }
    }
    const p = position();
    if (p) {
      if (follow && p.sec !== sec && info.secs[p.sec].t === 'sec') { sec = p.sec; buildRows(); renderTracker(); renderToolbar(); }
      if (p.sec === sec && rows.length) {
        const k = Math.min(rows.length - 1, Math.floor(p.tick / rows.rf));
        if (k !== lastRow) {
          const tb = $('muTrk');
          if (tb && tb.tBodies[0]) {
            const old = tb.tBodies[0].querySelector('tr.cur'); if (old) old.classList.remove('cur');
            const tr = tb.tBodies[0].rows[k];
            if (tr) { tr.classList.add('cur'); const box = $('muGridBox'); if (box && follow) box.scrollTop = Math.max(0, tr.offsetTop - box.clientHeight / 2); }
          }
          lastRow = k;
        }
      }
      const ps = $('muPos'); if (ps) ps.textContent = tx('section') + ' ' + p.sec + ', tick ' + p.tick;
    }
    raf = requestAnimationFrame(frame);
  }

  // ---- the main-area stage: toolbar + tracker
  function stageShown() { const w = $('musicwrap'); return !!w && !w.hidden; }
  function renderToolbar() {
    const t = $('mutools'); if (!t) return;
    t.textContent = '';
    if (!rom) return;
    const ss = el('select', { id: 'muSong', onchange: (e) => select(+e.target.value) });
    for (let n = 1; n <= AU.SONGS; n++) {
      const pk = AU.songPacks(rom, n), us = usage && usage.get(n);
      ss.append(el('option', { value: n, selected: n === song }, n + '  ·  $' + hex(AU.songStart(eng, n), 4) + '  ·  ' + pk.map((k) => (k === 255 ? '-' : k)).join('/') + (us ? '  ·  ' + us.length + ' ' + tx('sectors') : '')));
    }
    if (!song) ss.insertBefore(el('option', { value: '', selected: true }, tx('choose a song')), ss.firstChild);
    t.append(ss);
    if (info && !info.err) {
      const idx = []; info.secs.forEach((s, i) => { if (s.t === 'sec') idx.push(i); });
      const sel = el('select', { id: 'muSec', title: tx('section'), onchange: (e) => { sec = +e.target.value; follow = false; const f = $('muFollow'); if (f) f.checked = false; selCell = null; buildRows(); renderTracker(); renderEdit(); } });
      for (const i of idx) { const o = info.po.order.find((x) => x.sec === i); sel.append(el('option', { value: i, selected: i === sec }, tx('section') + ' ' + i + (o ? ' (' + o.len + ' ticks)' : ''))); }
      t.append(sel);
    }
    t.append(el('button', { class: 'primary', id: 'muPlayBtn', onclick: () => { if (song) play(song); }, disabled: !song }, '▶ ' + tx('From start')), el('button', { id: 'muStopBtn', onclick: stop, disabled: !player }, '■ ' + tx('Stop')));
    const mt = el('span', { class: 'grp' });
    for (let v = 0; v < 8; v++) mt.append(el('button', { class: 'mute' + (mute & (1 << v) ? ' on' : ''), style: 'border-color:' + VCOL[v], title: tx('mute voice') + ' ' + (v + 1), onclick: (e) => { mute ^= (1 << v); e.currentTarget.classList.toggle('on', !!(mute & (1 << v))); applyMute(); } }, 'M' + (v + 1)));
    t.append(mt);
    const oc = el('select', { id: 'muOct', onchange: (e) => { octave = +e.target.value; } });
    for (let o = 1; o <= 6; o++) oc.append(el('option', { value: o, selected: o === octave }, String(o)));
    const rs = el('select', { id: 'muStep', title: tx('ticks per row'), onchange: (e) => { rowStep = +e.target.value; buildRows(); renderTracker(); renderEdit(); } });
    for (const v of [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 96]) rs.append(el('option', { value: v, selected: v === rowStep }, v ? String(v) : tx('auto')));
    t.append(el('label', {}, tx('Octave') + ' ', oc), el('label', {}, tx('Row step') + ' ', rs), el('label', {}, el('input', { id: 'muFollow', type: 'checkbox', checked: follow, onchange: (e) => { follow = e.target.checked; } }), ' ' + tx('follow')), el('span', { id: 'muPos', class: 'hint' }, ''));
  }
  function renderTracker() {
    const t = $('muTrk'); if (!t) return;
    if (!info || info.err || !rom) { t.innerHTML = ''; return; }
    const s = info.secs[sec];
    let h = '<thead><tr><th class="rn" rowspan="2">' + tx('Row') + '<br>÷' + (rows.rf || 1) + '</th>';
    for (let v = 0; v < 8; v++) h += '<th colspan="4" class="vh" style="border-top-color:' + VCOL[v] + '">' + tx('Voice') + ' ' + (v + 1) + '</th>';
    h += '</tr><tr>';
    for (let v = 0; v < 8; v++) h += '<th class="sh">' + tx('Note') + '</th><th class="sh">Ln</th><th class="sh">In</th><th class="sh">Fx</th>';
    h += '</tr></thead><tbody>';
    if (s && s.t === 'sec') {
      const L = rows.len || 0;
      for (const r of rows) {
        h += '<tr' + (r.tick >= L ? ' class="past"' : '') + '><td class="rn">' + r.tick + '</td>';
        for (let v = 0; v < 8; v++) {
          if (!s.tracks[v]) { h += '<td class="e" colspan="4"></td>'; continue; }
          const evs = r.ev[v], note = evs.find((e) => e.k === 'note' || e.k === 'perc' || e.k === 'tie' || e.k === 'rest');
          const ins = evs.find((e) => e.k === 'cmd' && e.code === 0xE0);
          const fx = evs.filter((e) => (e.k === 'cmd' && e.code !== 0xE0) || e.k === 'call').map((e) => (e.k === 'call' ? '>' + hex(e.target, 4) + 'x' + e.count : (SHORT[e.code] || hex(e.code, 2)) + (e.par.length ? e.par.join(',') : '')));
          const edited = evs.some(isEdited), cur = selCell && selCell.row === r.row && selCell.v === v;
          let nt = '', cls = 'nt';
          if (note) { nt = note.k === 'note' ? SG.noteName(note.n) : note.k === 'perc' ? 'P' + note.n : note.k === 'tie' ? '===' : '---'; cls += ' k' + note.k; if (note.sub) cls += ' sub'; } else if (r.cont[v]) { nt = '·'; cls += ' cont'; }
          if (edited) cls += ' ed'; if (cur) cls += ' selc';
          const d = 'data-r="' + r.row + '" data-v="' + v + '"';
          h += '<td class="' + cls + '" ' + d + ' title="' + esc(evs.map(cellTitle).join(' | ')) + '">' + nt + '</td>'
            + '<td class="ln" ' + d + '>' + (note ? note.dur : '') + '</td><td class="in" ' + d + '>' + (ins ? ins.par[0] : '') + '</td><td class="fx" ' + d + '>' + esc(fx.join(' ')) + '</td>';
        }
        h += '</tr>';
      }
    }
    t.innerHTML = h + '</tbody>';
    lastRow = -1;
  }
  const cellTitle = (e) => (e.k === 'note' ? SG.noteName(e.n) + ' len ' + e.dur + (e.qv != null ? ' q/v ' + e.qv : '') : e.k === 'perc' ? 'percussion ' + e.n + ' len ' + e.dur : e.k === 'tie' ? 'tie ' + e.dur : e.k === 'rest' ? 'rest ' + e.dur
    : e.k === 'call' ? 'call $' + hex(e.target, 4) + ' x' + e.count : (SG.CMD_NAMES[e.code] || hex(e.code, 2)) + ' ' + e.par.join(' '));

  // ---- editing: in-place byte edits of the song data (model op `au`); nothing moves, the structure of the song stays
  const model = () => (host.model ? host.model() : null);
  function isEdited(e) {
    const m = model(); if (!m || !om) return false;
    return [e.addr, e.durAddr, e.qvAddr].some((a) => a >= 0 && om[a] >= 0 && m.au.has(om[a])) || (e.k === 'cmd' && e.par.some((_, i) => m.au.has(om[e.addr + 1 + i])));
  }
  function selectRow(row, v) {
    if (!rows.length) return;
    row = Math.max(0, Math.min(rows.length - 1, row)); v = Math.max(0, Math.min(7, v));
    selCell = { row, v }; renderTracker(); renderEdit();
    const tr = $('muTrk') && $('muTrk').tBodies[0] && $('muTrk').tBodies[0].rows[row], box = $('muGridBox');
    if (tr && box && (tr.offsetTop < box.scrollTop + 40 || tr.offsetTop > box.scrollTop + box.clientHeight - 30)) box.scrollTop = Math.max(0, tr.offsetTop - box.clientHeight / 2);
  }
  // selectCell(tick, voice): by tick (tests, other tabs)
  function selectCell(tick, v) { selectRow(Math.floor(tick / (rows.rf || 1)), v); }
  function writeByte(addr, val) {
    const m = model(); if (!m || !om || addr < 0) return;
    const why = m.setSeqByte(om[addr], val);
    if (why) { root.EBMusic.msg(tx('Refused: ') + why, 'warn'); renderEdit(); return; }
    if (host.changed) host.changed(); else changed();
  }
  // after any model change (edit, undo, redo, project load): decode again and redraw
  function changed() {
    const m = model(); if (!m || !rom || !song) return;
    if (m.auRev === lastRev) return;
    lastRev = m.auRev;
    info = decode(song); if (info.err || sec >= info.secs.length) sec = firstSec();
    rows = []; if (!info.err) buildRows();
    renderTracker(); renderEdit();
  }
  const cellEvents = () => { if (!selCell) return []; const r = rows[selCell.row]; return r ? r.ev[selCell.v] : []; };
  function renderEdit() {
    const box = $('muEdit'); if (!box) return;
    box.textContent = '';
    const m = model(), evs = cellEvents();
    if (!selCell || !m) { box.append(el('div', { class: 'hint' }, tx('Click a cell of the tracker to edit it (values only: pitch, kind, length, velocity, parameters; nothing is inserted or removed).'))); return; }
    box.append(el('h4', {}, tx('Voice') + ' ' + (selCell.v + 1) + ', tick ' + (rows[selCell.row] ? rows[selCell.row].tick : '')));
    if (!evs.length) box.append(el('div', { class: 'hint' }, tx('nothing starts in this cell')));
    const num = (val, min, max, addr, dis) => el('input', { type: 'number', class: 'num', min, max, value: val, disabled: !!dis, onchange: (ev) => {
      const x = Math.round(+ev.target.value);
      if (!(x >= min && x <= max)) { root.EBMusic.msg(tx('out of range') + ' ' + min + '-' + max, 'warn'); renderEdit(); return; }
      writeByte(addr, x);
    } });
    const fld = (label, ...k) => el('div', { class: 'fld' }, el('label', {}, label), el('div', { class: 'v' }, ...k));
    for (const e of evs) {
      const where = '$' + hex(e.addr, 4) + (om && om[e.addr] >= 0 ? ' (ROM $' + hex(om[e.addr], 6) + ')' : '');
      if (e.k === 'cmd') {
        box.append(el('div', { class: 'hint' }, (SG.CMD_NAMES[e.code] || hex(e.code, 2)) + ' ' + where));
        e.par.forEach((pv, i) => box.append(fld(tx('parameter') + ' ' + (i + 1), num(pv, 0, 255, e.addr + 1 + i, e.code === 0xEF))));
        if (e.code === 0xEF) box.append(el('div', { class: 'hint' }, tx('subroutine calls cannot be changed here (the target and count would change the structure)')));
        continue;
      }
      if (e.k === 'call') continue;
      const kinds = { note: tx('note'), perc: tx('percussion'), tie: tx('tie'), rest: tx('rest') };
      const sel = el('select', { onchange: (ev) => {
        const k = ev.target.value;
        writeByte(e.addr, k === 'note' ? 0x80 + (e.k === 'note' ? e.n : lastPitch) : k === 'perc' ? 0xCA + (e.k === 'perc' ? e.n : 0) : k === 'tie' ? 0xC8 : 0xC9);
      } });
      for (const k in kinds) sel.append(el('option', { value: k, selected: k === e.k }, kinds[k]));
      box.append(el('div', { class: 'hint' }, where), fld(tx('kind'), sel));
      if (e.k === 'note') {
        const ps = el('select', { onchange: (ev) => { lastPitch = +ev.target.value; writeByte(e.addr, 0x80 + lastPitch); } });
        for (let n = 0; n < 72; n++) ps.append(el('option', { value: n, selected: n === e.n }, SG.noteName(n)));
        box.append(fld(tx('pitch'), ps));
      }
      if (e.k === 'perc') box.append(fld(tx('percussion'), num(e.n, 0, 21, e.addr, false)));
      if (e.durAddr >= 0) {
        let shared = 0;
        for (const r of rows) for (const q of r.ev) for (const x of q) if (x.durAddr === e.durAddr && x.k !== 'cmd' && x.k !== 'call') shared++;
        box.append(fld(tx('length (ticks)'), num(e.dur, 1, 127, e.durAddr), el('span', { class: 'hint' }, ' $' + hex(e.durAddr, 4) + ' · ' + tx('shared by') + ' ' + shared + ' ' + tx('events in this section'))));
      }
      if (e.qvAddr >= 0) box.append(fld(tx('quantization / velocity'), num(e.qv, 0, 127, e.qvAddr), el('span', { class: 'hint' }, ' $' + hex(e.qvAddr, 4))));
    }
    const n = m.au.size;
    box.append(el('div', { class: 'acts' }, el('button', { disabled: !n, onclick: () => { m.resetSeqBytes(); if (host.changed) host.changed(); else changed(); } }, tx('Reset audio edits') + ' (' + n + ')')));
  }

  // ---- keyboard in the tracker (like the Raiden tracker): arrows move, piano keys set the pitch of the note under the cursor, +/- transpose, Delete = rest, Space = play / stop
  const PIANO = { z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11, q: 12, 2: 13, w: 14, 3: 15, e: 16, r: 17, 5: 18, t: 19, 6: 20, y: 21, 7: 22, u: 23 };
  function noteEvent() { return cellEvents().find((e) => e.k === 'note' || e.k === 'perc' || e.k === 'tie' || e.k === 'rest'); }
  function nextStart(row, v, dir) { for (let r = row + dir; r >= 0 && r < rows.length; r += dir) if (rows[r].ev[v].some((e) => e.k === 'note' || e.k === 'perc' || e.k === 'tie' || e.k === 'rest')) return r; return row; }
  function onKey(ev) {
    if (!info || info.err || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key, lk = k.length === 1 ? k.toLowerCase() : k;
    const c = selCell || { row: 0, v: 0 };
    const tracks = info.secs[sec] && info.secs[sec].tracks || [];
    const step = (v, d) => { let x = v + d; while (x >= 0 && x < 8 && !tracks[x]) x += d; return x >= 0 && x < 8 ? x : v; };
    let handled = true;
    if (k === 'ArrowDown') selectRow(c.row + 1, c.v);
    else if (k === 'ArrowUp') selectRow(c.row - 1, c.v);
    else if (k === 'PageDown') selectRow(c.row + 16, c.v);
    else if (k === 'PageUp') selectRow(c.row - 16, c.v);
    else if (k === 'ArrowRight') selectRow(c.row, step(c.v, 1));
    else if (k === 'ArrowLeft') selectRow(c.row, step(c.v, -1));
    else if (k === 'Tab') selectRow(nextStart(c.row, c.v, ev.shiftKey ? -1 : 1), c.v);
    else if (k === 'Home') selectRow(0, c.v);
    else if (k === 'End') selectRow(rows.length - 1, c.v);
    else if (k === ' ') { if (player && playing) stop(); else if (song) play(song); }
    else if (k === 'Delete' || k === 'Backspace') { const e = noteEvent(); if (e) writeByte(e.addr, 0xC9); }
    else if (k === '+' || k === '=' || k === '-') { const e = noteEvent(); if (e && e.k === 'note') { const d = (k === '-' ? -1 : 1) * (ev.shiftKey ? 12 : 1), n = Math.max(0, Math.min(71, e.n + d)); lastPitch = n; writeByte(e.addr, 0x80 + n); } }
    else if (lk in PIANO && selCell) {
      const e = noteEvent();
      if (e) { const n = Math.min(71, (octave - 1) * 12 + PIANO[lk]); lastPitch = n; writeByte(e.addr, 0x80 + n); const nr = nextStart(selCell.row, selCell.v, 1); if (nr !== selCell.row) selectRow(nr, selCell.v); }
    } else handled = false;
    if (handled) { ev.preventDefault(); ev.stopPropagation(); }
  }

  // ---- side panel: transport, edit box, song list, sound effects
  function refreshButtons() { const b = $('muStopBtn'); if (b) b.disabled = !player; }
  function songRow(n) {
    const pk = AU.songPacks(rom, n), a0 = AU.songStart(eng, n);
    return [n, pk.map((k) => (k === 255 ? '-' : k)).join(' / '), '$' + hex(a0, 4)];
  }
  function refresh(force) {
    const p = $('p-music'); if (!p) return;
    const wrap = $('musicwrap');
    if (!rom) { p.textContent = ''; if (wrap) wrap.hidden = true; return; }
    if (!force && !p.classList.contains('on')) return;
    const keepFocus = document.activeElement && document.activeElement.id === 'muFilter';
    const oldList = p.querySelector('.muList'), keepTop = oldList ? oldList.scrollTop : 0;
    p.textContent = '';
    p.append(el('div', { class: 'hint' }, tx('The 191 songs, played by the game\'s own sound engine (N-SPC, run in the page). The tracker fills the big area; click a cell there to edit it, or use the keys listed above it.')));
    const vol = el('input', { id: 'muVol', type: 'range', min: 0, max: 100, value: Math.round(volume() * 100), oninput: () => { if (gain) gain.gain.value = volume(); } });
    p.append(el('div', { class: 'row' }, el('label', {}, tx('volume') + ' '), vol));
    p.append(el('canvas', { id: 'muScope', width: 420, height: 60 }));
    p.append(el('div', { id: 'muEdit', class: 'props muEdit' }));
    const filt = el('input', { id: 'muFilter', type: 'text', placeholder: tx('song number'), value: filter, size: 10, oninput: (e) => { filter = e.target.value; fillList(); } });
    p.append(el('div', { class: 'row' }, filt));
    p.append(el('div', { class: 'muList' }, el('table', { id: 'muList' })));
    fillList();
    const nl = p.querySelector('.muList'); if (nl) nl.scrollTop = keepTop;
    const fx = el('div', { class: 'props' }, el('h4', {}, tx('Sound effects') + ' (' + (AU.SFX_PORT3.length + AU.SFX_PORT2.length) + ')'),
      el('div', { class: 'hint' }, tx('Played through the same engine (port 3 = effects 1-126, port 2 = effect 2); they need no song, but play over the song that is running.')));
    const grid = el('div', {});
    for (const id of AU.SFX_PORT3) grid.append(el('button', { class: 'sfx', onclick: () => sfx(id, 3) }, String(id)));
    for (const id of AU.SFX_PORT2) grid.append(el('button', { class: 'sfx', title: 'port 2', onclick: () => sfx(id, 2) }, 'p2:' + id));
    fx.append(grid); p.append(fx);
    if (keepFocus) filt.focus();
    // the stage
    if (wrap) {
      wrap.hidden = !p.classList.contains('on');
      renderToolbar(); renderTracker(); renderEdit();
      const kh = $('muKeys'); if (kh) kh.innerHTML = tx('Keys: <kbd>↑↓←→</kbd> move · <kbd>Z S X D C V G B H N J M</kbd> / <kbd>Q 2 W 3 E R…</kbd> piano keys (octave box) · <kbd>+</kbd>/<kbd>-</kbd> pitch (<kbd>Shift</kbd> octave) · <kbd>Del</kbd> rest · <kbd>Tab</kbd> next note · <kbd>Space</kbd> play/stop · notes are changed in place, not inserted or deleted');
    }
    lastRow = -1;
  }
  function fillList() {
    const t = $('muList'); if (!t) return;
    t.textContent = '';
    t.append(el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, tx('packs')), el('th', {}, tx('start')), el('th', {}, tx('on the map')), el('th', {}, ''))));
    const tb = el('tbody', {});
    const q = filter.trim();
    for (let n = 1; n <= AU.SONGS; n++) {
      if (q && String(n).indexOf(q) < 0) continue;
      const r = songRow(n);
      const us = usage && usage.get(n);
      const mapc = us ? el('a', { class: 'lnk', title: tx('go to the first of these sectors'), onclick: (e) => { e.stopPropagation(); if (host.goTo) host.goTo((us[0] % 32) * 8 + 4, Math.floor(us[0] / 32) * 4 + 2); } }, us.length + ' ' + tx('sectors')) : el('span', { class: 'hint' }, '-');
      tb.append(el('tr', { class: n === song ? 'sel' : '', onclick: () => select(n) }, el('td', {}, r[0]), el('td', {}, r[1]), el('td', {}, r[2]), el('td', {}, mapc), el('td', {}, el('button', { onclick: (e) => { e.stopPropagation(); play(n); } }, '▶'))));
    }
    t.append(tb);
  }

  // the main area belongs to the tracker while the Music tab is open (app.js switchTab calls show(on))
  function show(on) {
    const wrap = $('musicwrap'), mc = $('mapcol'); if (!wrap || !mc) return;
    mc.classList.toggle('music', !!on && !!rom); wrap.hidden = !(on && rom);
    if (on && rom) { if (!song) select(1); else { renderToolbar(); renderTracker(); renderEdit(); } const gb = $('muGridBox'); if (gb) gb.focus(); }
  }
  function init(h) {
    host = h;
    const tb = $('muTrk');
    if (tb) tb.addEventListener('click', (e) => { const td = e.target.closest && e.target.closest('td[data-r]'); if (td) { selectRow(+td.dataset.r, +td.dataset.v); const gb = $('muGridBox'); if (gb) gb.focus(); } });
    const gb = $('muGridBox'); if (gb) gb.addEventListener('keydown', onKey);
  }

  function reset(r) {
    stopAudio(); player = null; om = null; selCell = null; lastRev = -1; rom = r; eng = AU.aramImage(rom); usage = AU.songUsage(rom); info = null; song = 0; sec = 0; mute = 0; rows = [];
    refresh(true);
  }
  root.EBMusic = { init, show, reset, refresh, play, stop, sfx, select, changed, selectCell, selectRow, onKey, msg: () => {}, get selCell() { return selCell; }, get info() { return info; }, get rows() { return rows; }, get player() { return player; }, get song() { return song; } };
})(typeof self !== 'undefined' ? self : this);
