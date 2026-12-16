// UI of the Amberstar editor: loading (game folder, files or the .st disk images), tabs, undo/redo, project JSON, ZIP.
// Data: ASD (data.js), edits: ASE (edits.js), builder: ASB (build.js), formats: ASF, records: ASR, codec: ASCodec, language: ASI.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const C = window.ASCodec, D = window.ASD, E_ = window.ASE, B = window.ASB, F = window.ASF, R = window.ASR, I = window.ASI, M = window.ASM, W = window.ASW, PT = window.ASP;
  const tx = s => I.tx(s), hex = D.hex;

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e[k] = v;
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    const add = c => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else e.append(c instanceof Node ? c : String(c)); };
    kids.forEach(add);
    return e;
  }

  const st = { tab: 'maps', P: null, E: null, id: null, savedSnap: '', quirks: null,
    map: { nr: 1, layer: 'select', value: 1, scale: 2, ev: null, cell: null, events: true, npcs: true, work: null, dir: 0, night: false },
    text: { file: 'MAPTEXT.AMB', nr: 1, width: 40 }, chr: { nr: 1, slot: null }, items: { file: 'CHESTDAT.AMB', nr: 1, slot: null },
    dict: { q: '', sel: null, uses: null }, gfx: { set: 'ICON_DAT.AMB#1', scale: 3 }, arch: { file: 'MAP_DATA.AMB', nr: null }, party: { wq: '' },
    music: { nr: 1, volume: 0.6 }, mon: { nr: 1, back: null, scale: 3 }, rules: { sec: 'races', k: 0, empty: false } };
  const TABS_WITH_LIST = { maps: true, texts: true, chars: true, items: true, dict: true, gfx: true, music: true, archives: true, monsters: true, rules: true };
  const cache = { icons: {}, sets: {}, v3d: {}, music: undefined, gfx: {}, groupUses: null };

  function status(msg, cls) { const s = $('status'); s.textContent = msg; s.className = cls || ''; s.title = msg; }
  const snap = () => (st.E ? JSON.stringify(st.E.edits) : '');
  const snapDict = () => st.P.id.variant + st.P.dict.words.length + JSON.stringify(st.E.edits.dict);
  const dirty = () => !!st.E && snap() !== st.savedSnap;
  function download(name, data, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const sub = (file, nr) => E_.getSub(st.E, file, nr);
  const nSubs = file => (st.P.amb[file] ? st.P.amb[file].subs.length : 0);
  const words = () => E_.words(st.E);
  const devDict = () => st.P.dict.source === st.P.dict.name;
  const party = () => E_.getFile(st.E, 'PARTYDAT.SAV');
  const mapName = nr => { try { return F.parseMap(sub('MAP_DATA.AMB', nr)).headline; } catch (e) { return '?'; } };
  const charName = nr => (nr >= 1 && nr <= nSubs('CHARDATA.AMB') ? R.charName(sub('CHARDATA.AMB', nr)) : '');
  const lnk = (label, fn) => h('a', { class: 'lnk', onclick: fn }, label);
  function tryEdit(fn) { try { fn(); } catch (e) { st.map.work = null; status(String(e.message || e), 'bad'); render(); } }

  // ============================================================================================ graphics helpers
  // indices -> canvas; pal: [[r,g,b]...]; transparent: colour 0 is see-through
  function canvasOf(idx, w, hgt, pal, transparent, scale) {
    const c = h('canvas', { width: w, height: hgt }), g = c.getContext('2d'), img = g.createImageData(w, hgt);
    for (let i = 0; i < idx.length; i++) { const p = pal[idx[i]] || [255, 0, 255]; img.data.set([p[0], p[1], p[2], transparent && !idx[i] ? 0 : 255], 4 * i); }
    g.putImageData(img, 0, 0);
    if (scale) { c.style.width = w * scale + 'px'; c.style.height = hgt * scale + 'px'; }
    return c;
  }
  function iconSet(nr) {
    const k = 'I' + nr;
    if (!cache.sets[k]) { const d = sub('ICON_DAT.AMB', nr); cache.sets[k] = d && d.length > 2068 ? F.parseIconSet(d) : null; }
    return cache.sets[k];
  }
  // 16x16 canvas of icon n of ICON_DAT set nr (null if none)
  function icon(nr, n, transparent) {
    const k = nr + ':' + n + ':' + (transparent ? 1 : 0);
    if (!(k in cache.icons)) { const s = iconSet(nr), px = s && F.iconImage(s, n); cache.icons[k] = px ? canvasOf(px, 16, 16, s.palette, transparent) : null; }
    return cache.icons[k];
  }
  const OBJ_PAL = R.OBJECT_PAL.map(F.stColour), PORTRAIT_PAL = R.PORTRAIT_PAL.map(F.stColour);
  function itemIcon(pic, scale) {
    if (!st.P.objects || pic > 127) return h('span', { class: 'noicon' });
    return canvasOf(F.planar(st.P.objects, pic * 128, 16, 16, 4), 16, 16, OBJ_PAL, true, scale || 2);
  }
  // colour of a 3D block / event number
  const hue = v => 'hsl(' + ((v * 67) % 360) + ',55%,' + (v ? 45 : 12) + '%)';

  // ============================================================================================ event pictures, combat
  // (formats.js; the combat screen exists only in the retail program: its palette and slot table come from AMBRSTAR.68K)
  const GREY = Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]);
  const nPics80 = () => nSubs('PICS80.AMB') >> 1;
  const combatPal = b => (st.P.combat ? F.combatColours(st.P.combat, b).map(F.stColour) : GREY);
  function memo(k, fn) { if (!(k in cache.gfx)) { try { cache.gfx[k] = fn(); } catch (e) { cache.gfx[k] = null; } } return cache.gfx[k]; }
  function pic80Canvas(n, scale) {
    const p = memo('P' + n, () => (st.P.amb['PICS80.AMB'] ? F.pic80(st.P.amb['PICS80.AMB'].subs, n) : null));
    return p ? canvasOf(p.px, 80, 80, p.palette, false, scale) : h('span', { class: 'noicon' });
  }
  const backPx = b => memo('B' + b, () => F.combatBackground(sub('COM_BACK.AMB', b)));
  const monFrames = pic => memo('G' + pic, () => (pic >= 1 && pic <= nSubs('MON_GFX.AMB') ? F.monsterFrames(sub('MON_GFX.AMB', pic)) : null));
  function monFrame(pic, size, phase) { const fr = monFrames(pic); return fr && fr.length ? fr[F.monsterFrame(st.P.combat, fr, pic, size, phase)] : null; }
  function monCanvas(pic, size, phase, back, scale) { const f = monFrame(pic, size, phase); return f ? canvasOf(f.px, f.w, f.h, combatPal(back), true, scale) : h('span', { class: 'noicon' }); }
  const group = nr => (nr >= 1 && nr <= nSubs('MON_DATA.AMB') ? F.parseGroup(sub('MON_DATA.AMB', nr)) : null);
  // "Riesenratte ×3, Rattenkönig"
  function groupLabel(nr) {
    const g = group(nr); if (!g) return tx('no such group');
    const n = {}; for (const [k] of F.groupSlots(g)) n[g.types[k]] = (n[g.types[k]] || 0) + 1;
    return Object.keys(n).map(t => charName(+t) + (n[t] > 1 ? ' ×' + n[t] : '')).join(', ') || '-';
  }
  // feet position of a slot: the table of the program, else an even spread (approximate)
  function slotPos(row, col) {
    if (st.P.combat) { const q = st.P.combat.slots[row][col]; return { x: q[0], y: q[1], size: q[2] }; }
    return { x: Math.round(88 + (col - 2.5) * [14, 17, 19][row]), y: [70, 85, 110][row], size: row };
  }
  // the combat screen area (176x112) with group g on background b, drawn back row first like the program ($17de6)
  function combatScene(g, b, scale) {
    const bg = backPx(b), W = F.BACK_W, H = F.BACK_H, px = bg ? bg.slice() : new Uint8Array(W * H);
    const slots = g ? F.groupSlots(g).sort((p, q) => p[1] - q[1] || p[2] - q[2]) : [];
    for (const [k, row, col] of slots) {
      const c = sub('CHARDATA.AMB', g.types[k]); if (!c) continue;
      const pos = slotPos(row, col), f = monFrame(c[62], pos.size, 0); if (!f) continue;
      const x0 = pos.x - f.w / 2, y0 = pos.y - f.h;
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const v = f.px[y * f.w + x], X = x0 + x, Y = y0 + y; if (v && X >= 0 && X < W && Y >= 0 && Y < H) px[Y * W + X] = v; }
    }
    return canvasOf(px, W, H, combatPal(b), false, scale);
  }
  // where the monster groups fight: encounter events on cells and monster persons -> {group: [{map, what, x, y, back}]}
  function groupUses() {
    if (cache.groupUses) return cache.groupUses;
    const out = {}, add = (g, u) => (out[g] = out[g] || []).push(u);
    for (let nr = 1; nr <= nSubs('MAP_DATA.AMB'); nr++) {
      let m; try { m = F.parseMap(sub('MAP_DATA.AMB', nr)); } catch (e) { continue; }
      const set = m.is3d ? null : iconSet(m.fileNr), stats = set ? set.stats : null;
      const back = (x, y) => (x >= 1 && y >= 1 && x <= m.w && y <= m.h ? F.combatBackAt(m, stats, x, y) : 1);
      for (const q of F.npcPositions(m)) if (q.kind === 'monster') add(F.charNr(m, q.slot), { map: nr, what: 'person', n: q.slot + 1, x: q.x, y: q.y, back: back(q.x, q.y) });
      const first = {}; m.layers.event.forEach((v, i) => { if (v && !(v in first)) first[v] = i; });
      m.events.forEach((e, k) => { if (e.type === 17 && (k + 1) in first) { const i = first[k + 1], x = i % m.w + 1, y = (i / m.w | 0) + 1; add(e.w6, { map: nr, what: 'event', n: k + 1, x, y, back: back(x, y) }); } });
    }
    return (cache.groupUses = out);
  }
  function openGroup(nr, back) { st.mon.nr = nr; st.mon.back = back || null; showTab('monsters'); }

  // ============================================================================================ 3D view
  const V3D_FILES = ['LAB_DATA.AMB', 'LABBLOCK.AMB', 'BACKGRND.AMB', 'COL_PALL.AMB'];
  // graphics of a 3D map (LAB_DATA set, its blocks, backgrounds, palette), cached per LAB_DATA number; null if files are missing
  function lab3D(m) {
    if (V3D_FILES.some(f => !nSubs(f))) return null;
    const k = 'L' + m.fileNr;
    if (!(k in cache.v3d)) {
      try {
        const lab = F.parseLabData(sub('LAB_DATA.AMB', m.fileNr)), bg = n => (n >= 1 && n <= nSubs('BACKGRND.AMB') ? F.parseBackground(sub('BACKGRND.AMB', n)) : null);
        cache.v3d[k] = { lab, blocks: lab.blocks.map(b => (b >= 1 && b <= nSubs('LABBLOCK.AMB') ? F.parseLabBlock(sub('LABBLOCK.AMB', b)) : null)),
          ceiling: bg(lab.ceiling), floor: bg(lab.floor), palette: lab.palette >= 1 && lab.palette <= nSubs('COL_PALL.AMB') ? F.iffPalette(sub('COL_PALL.AMB', lab.palette), 0) : [] };
      } catch (e) { cache.v3d[k] = null; }
    }
    return cache.v3d[k];
  }
  function env3D(m, x, y, dir, night) {
    const g = lab3D(m); if (!g) return null;
    const city = m.kind === '3D city', sky = st.P.sky;
    return Object.assign({ m, x, y, dir, city, night: city && night, skyLines: city && sky ? (night ? sky.night : sky.day) : null }, g);
  }
  // 144x144 canvas of a render3D result
  function canvas3D(r, css) {
    const c = h('canvas', { width: 144, height: 144, style: css || '' }), g = c.getContext('2d'), img = g.createImageData(144, 144);
    img.data.set(F.rgba3D(r)); g.putImageData(img, 0, 0); return c;
  }
  // thumbnail of map value v: the block alone, one step ahead
  function thumb3D(m, v) {
    const g = lab3D(m); if (!g) return null;
    const k = 'T' + m.fileNr + ':' + (m.inb[v - 1] || 0) + ':' + (m.kind === '3D city' ? 1 : 0);
    if (!(k in cache.v3d)) {
      const cells = new Array(12).fill(0); cells[8] = v;
      try { cache.v3d[k] = F.render3D(env3D(m, 2, 2, 0, false), cells); } catch (e) { cache.v3d[k] = null; }
    }
    return cache.v3d[k] ? canvas3D(cache.v3d[k], 'width:48px;height:48px') : null;
  }
  const DIRS = ['N', 'E', 'S', 'W'];
  const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];   // D3_forward .Forward: N E S W
  // the game's movement check (Movement_check_3D): a cell is blocked by status bit 7 of its map value; the map edge blocks too
  const free3D = (m, x, y) => { if (x < 1 || y < 1 || x > m.w || y > m.h) return false; const v = m.layers.map[(y - 1) * m.w + x - 1]; return !v || !((m.blockStats[v - 1] || 0) & 0x80); };
  // cells where the party arrives on map nr: exits of other maps that lead here (map exit / travel exit: X, Y, direction;
  // teleporter / wind gate: direction 4 = keep; trap door: none), map exits first
  const ENTRY_TYPES = [1, 21, 6, 7, 5];
  function entries3D(nr) {
    if (!cache.entries) cache.entries = {};
    if (cache.entries[nr]) return cache.entries[nr];
    const out = [];
    for (let i = 1; i <= nSubs('MAP_DATA.AMB'); i++) {
      if (i === nr) continue;
      let o; try { o = F.parseMap(sub('MAP_DATA.AMB', i)); } catch (e) { continue; }
      o.events.forEach(e => { if (ENTRY_TYPES.includes(e.type) && e.w6 === nr) out.push({ x: e.b1, y: e.b2, dir: e.type === 5 || e.b3 > 3 ? 0 : e.b3, from: i, type: e.type }); });
    }
    out.sort((a, b) => ENTRY_TYPES.indexOf(a.type) - ENTRY_TYPES.indexOf(b.type) || a.from - b.from);
    return (cache.entries[nr] = out);
  }
  // default position on a 3D map: where the party arrives from another map (in front of the way out), else the party's
  // start, else in front of an exit of this map, else the first free cell
  function default3D(m, nr) {
    for (const e of entries3D(nr)) if (free3D(m, e.x, e.y)) return { cell: [e.x, e.y], dir: e.dir, from: tx('arrival from') + ' ' + tx('map') + ' ' + e.from + ' (' + mapName(e.from) + ')' };
    const p = party(); if (p && C.u16(p, 26) === nr && free3D(m, p[4], p[5])) return { cell: [p[4], p[5]], dir: 0, from: tx('start of the party') };
    for (let i = 0; i < m.layers.event.length; i++) {
      const e = m.layers.event[i] && m.events[m.layers.event[i] - 1];
      if (!e || ![1, 20, 21].includes(e.type)) continue;
      const x = i % m.w + 1, y = Math.floor(i / m.w) + 1;
      for (let d = 0; d < 4; d++) { const fx = x - STEP[d][0], fy = y - STEP[d][1]; if (free3D(m, fx, fy)) return { cell: [fx, fy], dir: d, from: tx('in front of an exit') }; }
    }
    for (let y = 1; y <= m.h; y++) for (let x = 1; x <= m.w; x++) if (free3D(m, x, y)) return { cell: [x, y], dir: 0, from: tx('first free cell') };
    return { cell: [1, 1], dir: 0, from: '' };
  }
  // walking: 'fwd' 'back' 'left' 'right' (sidesteps) 'tl' 'tr' (turn) 'ul' 'ur' (half turn, the game's 1 and 3)
  function move3D(m, what) {
    const s = st.map; let bump = false;
    if (what === 'tl' || what === 'ul') s.dir = (s.dir + (what === 'ul' ? 2 : 3)) & 3;
    else if (what === 'tr' || what === 'ur') s.dir = (s.dir + (what === 'ur' ? 2 : 1)) & 3;
    else {
      const d = STEP[(s.dir + { fwd: 0, right: 1, back: 2, left: 3 }[what]) & 3], x = s.cell[0] + d[0], y = s.cell[1] + d[1];
      if (free3D(m, x, y)) s.cell = [x, y]; else bump = true;
    }
    s.from = null; refresh3D(m, bump);
  }
  // redraw the view, the map cursor and the cell box without re-rendering the page
  function refresh3D(m, bump) {
    const v = $('view3d'), cv = $('mapCanvas'), cb = $('cellBox');
    if (!v || !cv) { render(); return; }
    v.replaceWith(view3D(m, bump)); drawMap(cv, m); if (cb) cb.replaceWith(mapCellBox(m));
    const info = $('mapCellInfo'); if (info) info.textContent = st.map.cell[0] + ',' + st.map.cell[1];
    showCell(m);
  }
  // scroll the map so that the selected cell is visible
  function showCell(m) {
    const s = st.map, w = document.querySelector('#d-maps .mapwrap'); if (!w || !s.cell) return;
    const z = 16 * s.scale, x = (s.cell[0] - 1) * z, y = (s.cell[1] - 1) * z;
    if (x < w.scrollLeft || x + z > w.scrollLeft + w.clientWidth) w.scrollLeft = x - w.clientWidth / 2;
    if (y < w.scrollTop || y + z > w.scrollTop + w.clientHeight) w.scrollTop = y - w.clientHeight / 2;
  }
  const KEYS3D = { w: 'fwd', arrowup: 'fwd', 8: 'fwd', s: 'back', arrowdown: 'back', 2: 'back', a: 'left', 4: 'left', d: 'right', 6: 'right',
    q: 'tl', arrowleft: 'tl', 7: 'tl', e: 'tr', arrowright: 'tr', 9: 'tr', 1: 'ul', 3: 'ur' };
  function key3D(ev) {
    if (st.tab !== 'maps' || ev.ctrlKey || ev.altKey || ev.metaKey) return false;
    const what = KEYS3D[ev.key.toLowerCase()]; if (!what) return false;
    const m = curMap(); if (!m.is3d || !st.map.cell) return false;
    ev.preventDefault(); move3D(m, what); return true;
  }
  function view3D(m, bump) {
    const s = st.map;
    const e = env3D(m, s.cell[0], s.cell[1], s.dir, s.night);
    if (!e) return h('div', { class: 'box', id: 'view3d' }, h('p', { class: 'hint' }, tx('The 3D view needs') + ' ' + V3D_FILES.join(', ') + '.'));
    let r; try { r = F.render3D(e); } catch (err) { return h('div', { class: 'box', id: 'view3d' }, h('p', { class: 'bad' }, tx('3D view') + ': ' + (err.message || err))); }
    const b = (what, title, label) => h('button', { title: tx(title), 'data-v3d': what, onclick: () => move3D(m, what) }, label);
    const ev = m.layers.event[(s.cell[1] - 1) * m.w + s.cell[0] - 1], evt = ev && m.events[ev - 1];
    const box = h('div', { class: 'box', id: 'view3d' },
      h('div', null, h('b', null, tx('3D view')), ' ' + s.cell[0] + ',' + s.cell[1] + ' ' + tx(DIRS[s.dir]),
        bump ? h('span', { class: 'bad' }, ' – ' + tx('blocked')) : null, s.from ? h('span', { class: 'hint' }, ' – ' + s.from) : null),
      canvas3D(r, 'width:288px;height:288px;image-rendering:pixelated;display:block;margin:4px 0'),
      h('div', { class: 'bar v3dpad' },
        b('tl', 'turn left', '↶'), b('fwd', 'step forward', '↑'), b('tr', 'turn right', '↷'),
        b('left', 'step left', '←'), b('back', 'step back', '↓'), b('right', 'step right', '→'),
        e.city ? h('label', null, h('input', { type: 'checkbox', 'data-v3d': 'night', checked: s.night ? true : null, onchange: ev2 => { s.night = ev2.target.checked; refresh3D(m); } }), tx('night')) : null),
      h('div', { class: 'hint' }, tx('Keys: W/↑ forward, S/↓ back, A/D sidestep, Q/E/←/→ turn (or 7 8 9 4 6 1 2 3 as in the game). Click a cell with the "select" layer to stand there.')),
      evt && evt.type ? h('div', null, tx('event') + ' ' + ev + ': ' + tx(F.EVENT_TYPES[evt.type] || '-')) : null);
    if (m.special & 4) box.append(h('p', { class: 'hint' }, tx('Dark map: in the game this view is black without a light spell.')));
    if (e.city && !e.skyLines) box.append(h('p', { class: 'hint' }, tx('The sky colours are approximated: open the disk images (AMBRSTAR.68K) for the exact ones.')));
    return box;
  }

  // ============================================================================================ loading
  const WANTED = /\.(ST|AMB|SAV|ICN)$|^(DAY|NIGHT)\.PAL$|^(DICTIONA\.(GER|ENG|FRA)|AMBRSTAR\.(68K|PRG))$/i;
  async function openEntries(entries) {
    const list = [], dirOf = e => e.path.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    const gameDirs = [...new Set(entries.filter(e => /(^|\/)MAP_DATA\.AMB$/i.test(e.path.replace(/\\/g, '/'))).map(dirOf))].sort();
    let note = '';
    if (gameDirs.length > 1) { entries = entries.filter(e => dirOf(e) === gameDirs[0]); note = tx('several game folders found, using') + ' ' + gameDirs[0]; }
    for (const e of entries) { const name = e.path.replace(/\\/g, '/').split('/').pop(); if (WANTED.test(name)) list.push({ path: e.path, data: new Uint8Array(await e.file.arrayBuffer()) }); }
    const col = D.collect(list), id = D.identify(col.files);
    if (!id.ok) {
      const msg = tx('These are not the Amberstar game files') + ':\n' + id.problems.concat(col.problems).map(p => '• ' + p).join('\n');
      $('welcomeErr').textContent = msg; status(msg.replace(/\n/g, ' '), 'bad'); return;
    }
    if (dirty() && !confirm(tx('Discard the unsaved edits and load other game files?'))) return;
    const t0 = performance.now();
    let P; try { P = D.parse(col.files, col.images); } catch (e) { $('welcomeErr').textContent = String(e.message || e); status(String(e.message || e), 'bad'); return; }
    P.collectProblems = col.problems; P.files = col.files;
    st.P = P; st.E = E_.create(P); st.id = id; st.quirks = null;
    st.map = Object.assign(st.map, { nr: 1, ev: null, cell: null, work: null }); st.text.nr = 1; st.chr = { nr: 1, slot: null }; st.items = { file: 'CHESTDAT.AMB', nr: 1, slot: null };
    st.dict = { q: '', sel: null, uses: null }; st.arch = { file: 'MAP_DATA.AMB', nr: null };
    cache.icons = {}; cache.sets = {}; cache.v3d = {}; cache.entries = null; cache.music = undefined; cache.gfx = {}; cache.groupUses = null; stopMusic(); st.music.nr = 1;
    st.mon = { nr: 1, back: null, scale: 3 }; st.gfx.pic = null; st.rules = { sec: 'races', k: 0, empty: false }; cache.tables = null; cache.tablesKey = null; cache.placeUses = null;
    world.reset(); Object.assign(st.world, { cell: null, sel: null, pending: null }); st.world.lv.s = null; st.world.gv.s = null;
    st.E.listeners.push(onChange);
    st.savedSnap = snap();
    $('welcome').hidden = true; $('welcomeErr').textContent = '';
    const v = id.variant ? D.VARIANTS[id.variant][0] : tx('unknown version');
    $('gamename').textContent = v + ' · ' + (P.dict.source !== P.dict.name ? tx('retail disks') : tx('development folder'));
    ['btnproj', 'saveproj', 'savezip'].forEach(b => { $(b).disabled = false; });
    updateEditUi(); showTab(st.tab);
    const warn = P.warnings.concat(col.problems, note ? [note] : []);
    status(tx('Game loaded') + ': ' + Object.keys(P.amb).length + ' ' + tx('Amberfiles') + ', ' + nSubs('MAP_DATA.AMB') + ' ' + tx('maps') + ', ' + P.dict.words.length + ' ' + tx('words') + ', ' +
      id.known + '/' + id.total + ' ' + tx('files known') + (warn.length ? ' – ' + warn.join('; ') : '') + ' (' + Math.round(performance.now() - t0) + ' ms)', warn.length ? 'warn' : 'good');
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
  function onChange(what) {
    if (!what || what.file === 'ICON_DAT.AMB') { cache.icons = {}; cache.sets = {}; }
    if (!what || V3D_FILES.includes(what.file)) cache.v3d = {};
    if (!what || what.file === 'MAP_DATA.AMB') { cache.entries = null; cache.groupUses = null; cache.placeUses = null; }
    if (!what || ['ICON_DAT.AMB', 'CHARDATA.AMB'].includes(what.file)) cache.groupUses = null;
    world.reset();
    if (!what || what.dict) st.dict.uses = null;
    st.map.work = null;
    updateEditUi(); render();
  }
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
    // the word list for item names and known words (datalist), rebuilt after dictionary edits
    const dl = $('wordlist'), key = snapDict();
    if (dl.dataset.key !== key) { dl.textContent = ''; for (const x of words()) dl.append(h('option', { value: x })); dl.dataset.key = key; }
    ({ maps: renderMaps, texts: renderTexts, chars: renderChars, items: renderItems, party: renderParty, dict: renderDict, gfx: renderGfx,
      music: renderMusic, world: () => world.render(), monsters: renderMonsters, archives: renderArchives, problems: renderProblems, info: renderInfo, rules: renderRules })[st.tab]();
  }
  function listTable(cols, rows, sel, onpick) {
    const tb = h('tbody');
    for (const r of rows) tb.append(h('tr', { class: r.key === sel ? 'sel' : '', 'data-key': r.key, onclick: () => onpick(r.key) }, r.cells.map((c, i) => h('td', { class: (cols[i].num ? 'num' : '') + (r.ed && i === 0 ? ' ed' : '') }, c))));
    return h('table', { class: 'list' }, h('thead', null, h('tr', null, cols.map(c => h('th', { class: c.num ? 'num' : '' }, c.t)))), tb);
  }
  const scrollSel = pane => { const s = pane.querySelector('tr.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' }); };
  // number input bound to a getter/setter; fmt: B b H h I
  function numInput(value, fmt, onset, attrs) {
    const [lo, hi] = R.RANGE[fmt || 'H'];
    return h('input', Object.assign({ type: 'number', min: lo, max: hi, value, style: 'width:7em', onchange: e => {
      const v = Number(e.target.value);
      if (!Number.isInteger(v) || v < lo || v > hi) { status(tx('Value out of range') + ' ' + lo + '..' + hi, 'bad'); e.target.value = value; return; }
      tryEdit(() => onset(v));
    } }, attrs || {}));
  }
  function selectInput(value, names, onset, base) {
    base = base || 0;
    const s = h('select', { onchange: e => tryEdit(() => onset(Number(e.target.value))) }, names.map((n, i) => h('option', { value: i + base }, (i + base) + ' ' + tx(n))));
    if (value - base >= names.length || value < base) s.append(h('option', { value }, value + ' ?'));
    s.value = value; return s;
  }
  function bitsInput(value, names, onset) {
    return h('span', { class: 'bits' }, names.map((n, i) => n === '-' ? null : h('label', { title: 'bit ' + i }, h('input', { type: 'checkbox', checked: (value >> i) & 1 ? true : null, onchange: e => tryEdit(() => onset(e.target.checked ? value | (1 << i) : value & ~(1 << i))) }), tx(n))));
  }
  const HINTS = { race: R.RACES, class: R.CLASSES, itemtype: R.ITEM_TYPES, sex: ['male', 'female'], chartype: ['person', 'monster'] };
  const HINTS1 = { attr1: R.ATTRS, skill1: R.SKILLS, slot1: R.SLOTS.slice(0, 9) };
  const BITS = { body: R.BODY, mind: R.MIND, languages: R.LANGUAGES, itembits: R.ITEM_BITS, spellclasses: ['white', 'grey', 'black', 'special', 'bit 4', 'bit 5', 'bit 6', 'bit 7'],
    classes: R.CLASSES.slice(0, 10).map(c => c) };
  // a form of [offset, fmt, label, hint] fields over the bytes `rec`; save(newBytes)
  function fieldForm(fields, rec, orig, save) {
    const f = h('div', { class: 'form' });
    for (const [o, fmt, label, hint] of fields) {
      const v = R.get(rec, o, fmt), ov = orig ? R.get(orig, o, fmt) : v, set = nv => { const r = rec.slice(); R.put(r, o, fmt, nv); save(r); };
      let inp;
      if (HINTS[hint]) inp = selectInput(v, HINTS[hint], set);
      else if (HINTS1[hint]) inp = selectInput(v, ['none'].concat(HINTS1[hint]), set);
      else if (BITS[hint]) inp = h('span', null, numInput(v, fmt, set, { style: 'width:5em' }), ' ', bitsInput(v, BITS[hint], set));
      else if (hint === 'word') inp = h('span', null, numInput(v, fmt, set), ' ', h('span', { class: 'hint' }, words()[v] || '?'));
      else inp = numInput(v, fmt, set);
      if (v !== ov) (inp.tagName === 'SPAN' ? inp.firstChild : inp).classList.add('ed');
      f.append(h('label', { title: '+' + o + ' (' + fmt + ')' + (v !== ov ? ' – ' + tx('original') + ': ' + ov : '') }, tx(label)), h('div', null, inp, v !== ov ? h('span', { class: 'st' }, tx('original') + ' ' + ov) : null));
    }
    return f;
  }

  // ============================================================================================ maps
  function curMap() {
    const s = st.map;
    if (!s.work || s.work.nr !== s.nr) s.work = { nr: s.nr, m: F.parseMap(sub('MAP_DATA.AMB', s.nr)) };
    return s.work.m;
  }
  const saveMap = m => E_.setSub(st.E, 'MAP_DATA.AMB', st.map.nr, F.buildMap(m));
  function renderMaps() {
    const s = st.map, l = $('l-maps'); l.textContent = '';
    if (s.nr > nSubs('MAP_DATA.AMB')) s.nr = 1;
    const rows = [];
    for (let i = 1; i <= nSubs('MAP_DATA.AMB'); i++) {
      const d = sub('MAP_DATA.AMB', i); let m; try { m = F.parseMap(d); } catch (e) { rows.push({ key: i, cells: [i, '?', '', ''], ed: E_.isEdited(st.E, 'MAP_DATA.AMB', i) }); continue; }
      rows.push({ key: i, cells: [i, m.headline, tx(m.kind), m.w + '×' + m.h], ed: E_.isEdited(st.E, 'MAP_DATA.AMB', i) || E_.isEdited(st.E, 'MAPTEXT.AMB', i) });
    }
    l.append(listTable([{ t: '#', num: true }, { t: tx('Name') }, { t: tx('Kind') }, { t: tx('Size') }], rows, s.nr, k => { s.nr = k; s.ev = null; s.cell = null; render(); }));
    scrollSel(l);

    const d = $('d-maps'), ow = d.querySelector('.mapwrap'), keep = ow && s.shown === s.nr ? [ow.scrollLeft, ow.scrollTop] : null; d.textContent = '';
    const m = curMap(), nr = s.nr;
    if (m.is3d && (!s.cell || s.cell[0] > m.w || s.cell[1] > m.h)) { const p = default3D(m, nr); s.cell = p.cell; s.dir = p.dir; s.from = p.from; }
    const layers = m.is3d ? ['select', 'map', 'event'] : ['select', 'underlay', 'overlay', 'event'];
    if (!layers.includes(s.layer)) s.layer = 'select';
    d.append(h('h3', null, tx('Map') + ' ' + nr + ': ' + m.headline + ' – ' + tx(m.kind) + ', ' + m.w + '×' + m.h + (m.is3d ? ', LAB_DATA ' + m.fileNr : ', ICON_DAT ' + m.fileNr),
      W.isWild(nr, m) ? h('button', { id: 'btnLyramion', style: 'margin-left:10px', onclick: () => { world.showWild(nr, s.cell); showTab('world'); } }, tx('Show in Lyramion')) : null));
    // toolbar
    const bar = h('div', { class: 'bar' },
      h('span', null, tx('Layer') + ' '), layers.map(L => h('button', { class: s.layer === L ? 'on' : '', 'data-layer': L, onclick: () => { s.layer = L; if (L === 'event' && s.value > 254) s.value = 0; if (L === 'map' && !s.value) s.value = 1; render(); } }, tx(L))),
      h('span', { class: 'sep' }),
      h('label', null, h('input', { type: 'checkbox', checked: s.events ? true : null, onchange: e => { s.events = e.target.checked; render(); } }), tx('events')),
      h('label', null, h('input', { type: 'checkbox', checked: s.npcs ? true : null, onchange: e => { s.npcs = e.target.checked; render(); } }), tx('persons')),
      h('span', { class: 'sep' }), tx('Zoom') + ' ', [1, 2, 3].map(z => h('button', { class: s.scale === z ? 'on' : '', onclick: () => { s.scale = z; render(); } }, z + '×')),
      h('span', { class: 'sep' }), h('span', { id: 'mapCellInfo', class: 'hint' }, s.cell ? s.cell[0] + ',' + s.cell[1] : ''));
    d.append(bar);
    const wrap = h('div', { class: 'mapwrap' });
    const cv = h('canvas', { id: 'mapCanvas', width: m.w * 16, height: m.h * 16, style: 'width:' + m.w * 16 * s.scale + 'px;height:' + m.h * 16 * s.scale + 'px' });
    wrap.append(cv); d.append(h('div', { class: 'maprow' + (m.is3d ? ' m3d' : '') }, wrap, m.is3d ? view3D(m) : null, h('div', { class: 'mapside' }, mapPalette(m), mapCellBox(m))));
    drawMap(cv, m);
    if (keep) { wrap.scrollLeft = keep[0]; wrap.scrollTop = keep[1]; }
    if (s.cell && s.shown !== s.nr) showCell(m);
    s.shown = s.nr;
    mapMouse(cv, m);
    d.append(h('h4', null, tx('Events')), eventList(m), s.ev ? eventEditor(m, s.ev) : h('p', { class: 'hint' }, tx('Choose an event in the list or a cell with the "select" layer.')));
    d.append(h('h4', null, tx('Map header')), mapHeader(m));
    d.append(h('h4', null, tx('Persons on this map')), npcTable(m));
  }
  function drawMap(cv, m, only) {
    const g = cv.getContext('2d'), s = st.map; g.imageSmoothingEnabled = false;
    const cells = only ? [only] : null;
    const each = fn => { if (cells) fn(cells[0][0], cells[0][1]); else for (let y = 1; y <= m.h; y++) for (let x = 1; x <= m.w; x++) fn(x, y); };
    g.font = '8px monospace'; g.textBaseline = 'top';
    each((x, y) => {
      const i = (y - 1) * m.w + x - 1, px = (x - 1) * 16, py = (y - 1) * 16;
      g.fillStyle = '#000'; g.fillRect(px, py, 16, 16);
      if (m.is3d) { const v = m.layers.map[i]; g.fillStyle = hue(v); g.fillRect(px, py, 16, 16); g.fillStyle = '#fff'; g.fillText(String(v), px + 1, py + 1); }
      else {
        const u = icon(m.fileNr, m.layers.underlay[i], false); if (u) g.drawImage(u, px, py);
        const o = m.layers.overlay[i] ? icon(m.fileNr, m.layers.overlay[i], true) : null; if (o) g.drawImage(o, px, py);
      }
      const ev = m.layers.event[i];
      if (s.events && ev) { g.fillStyle = s.ev === ev ? 'rgba(255,220,80,.55)' : 'rgba(255,60,60,.35)'; g.fillRect(px, py, 16, 16); g.fillStyle = '#fff'; g.fillText(String(ev), px + 1, py + 8); }
    });
    if (!only && s.npcs) for (const n of F.npcPositions(m)) if (n.x >= 1 && n.y >= 1) { g.strokeStyle = n.kind === 'monster' ? '#f44' : '#4cf'; g.lineWidth = 2; g.strokeRect((n.x - 1) * 16 + 2, (n.y - 1) * 16 + 2, 12, 12); }
    if (s.cell && (!only || (only[0] === s.cell[0] && only[1] === s.cell[1]))) {
      const cx = (s.cell[0] - 1) * 16, cy = (s.cell[1] - 1) * 16;
      g.strokeStyle = '#ff0'; g.lineWidth = 1; g.strokeRect(cx + .5, cy + .5, 15, 15);
      if (m.is3d) {   // viewing direction of the 3D view
        const t = F.CUT_3D[s.dir], fx = t[16], fy = t[17];
        g.fillStyle = '#ff0'; g.beginPath(); g.moveTo(cx + 8 + fx * 7, cy + 8 + fy * 7);
        g.lineTo(cx + 8 - fy * 4 - fx * 2, cy + 8 + fx * 4 - fy * 2); g.lineTo(cx + 8 + fy * 4 - fx * 2, cy + 8 - fx * 4 - fy * 2); g.fill();
      }
    }
  }
  function layerMax(m, L) { return L === 'event' ? F.N_EVENTS : L === 'map' ? m.blockStats.length : 250; }
  function mapMouse(cv, m) {
    const s = st.map; let down = false, changed = false;
    const at = ev => { const r = cv.getBoundingClientRect(); const x = Math.floor((ev.clientX - r.left) / (16 * s.scale)) + 1, y = Math.floor((ev.clientY - r.top) / (16 * s.scale)) + 1; return x >= 1 && y >= 1 && x <= m.w && y <= m.h ? [x, y] : null; };
    const paint = c => {
      const L = s.layer, i = (c[1] - 1) * m.w + c[0] - 1;
      if (m.layers[L][i] === s.value) return;
      if (L === 'underlay' && !s.value) return;
      m.layers[L][i] = s.value; changed = true; drawMap(cv, m, c);
    };
    cv.oncontextmenu = ev => ev.preventDefault();
    cv.onmousedown = ev => {
      const c = at(ev); if (!c) return; ev.preventDefault();
      const i = (c[1] - 1) * m.w + c[0] - 1;
      if (ev.button === 2) { if (s.layer !== 'select') { s.value = m.layers[s.layer][i]; render(); } return; }   // right click: pick
      if (s.layer === 'select') { s.cell = c; s.from = null; const e = m.layers.event[i]; if (e) s.ev = e; render(); return; }
      down = true; changed = false; paint(c);
    };
    cv.onmousemove = ev => { const c = at(ev), info = $('mapCellInfo'); if (c && info) info.textContent = c[0] + ',' + c[1] + ' ' + cellText(m, c); if (down && c) paint(c); };
    const up = () => { if (!down) return; down = false; if (changed) tryEdit(() => saveMap(m)); };
    cv.onmouseup = up; cv.onmouseleave = up;
  }
  function cellText(m, c) {
    const i = (c[1] - 1) * m.w + c[0] - 1, ev = m.layers.event[i];
    const t = m.is3d ? tx('block') + ' ' + m.layers.map[i] : tx('underlay') + ' ' + m.layers.underlay[i] + ', ' + tx('overlay') + ' ' + m.layers.overlay[i];
    return t + (ev ? ', ' + tx('event') + ' ' + ev + ' (' + tx(F.EVENT_TYPES[m.events[ev - 1].type] || '-') + ')' : '');
  }
  function mapPalette(m) {
    const s = st.map, box = h('div', { class: 'palette' });
    if (s.layer === 'select') { box.append(h('p', { class: 'hint' }, tx('Choose a layer to paint. Left click paints, right click picks the value under the mouse.'))); return box; }
    const max = layerMax(m, s.layer), lo = s.layer === 'underlay' ? 1 : s.layer === 'map' ? 1 : 0;
    box.append(h('div', { class: 'hint' }, tx('Brush') + ': ' + s.value + (s.layer === 'event' && s.value ? ' – ' + tx(F.EVENT_TYPES[m.events[s.value - 1].type] || 'empty') : '')));
    const grid = h('div', { class: 'pgrid' });
    if (!m.is3d && s.layer !== 'event') {
      for (let n = lo; n <= max; n++) {
        const ic = n ? icon(m.fileNr, n, s.layer === 'overlay') : null;
        const c = h('canvas', { width: 16, height: 16, class: n === s.value ? 'sel' : '', title: String(n), 'data-v': n, onclick: () => { s.value = n; render(); } });
        if (ic) c.getContext('2d').drawImage(ic, 0, 0); grid.append(c);
      }
    } else {
      const used = new Set(m.layers[s.layer]);
      for (let n = lo; n <= max; n++) {
        if (s.layer === 'event' && n && !m.events[n - 1].type && !used.has(n)) continue;
        const th = s.layer === 'map' ? thumb3D(m, n) : null;
        if (th) { grid.append(h('button', { class: 'pthumb' + (n === s.value ? ' on' : ''), 'data-v': n, title: tx('block') + ' ' + n, onclick: () => { s.value = n; render(); } }, th, h('span', null, n))); continue; }
        grid.append(h('button', { class: 'pnum' + (n === s.value ? ' on' : ''), style: 'background:' + hue(n), 'data-v': n, title: s.layer === 'event' && n ? tx(F.EVENT_TYPES[m.events[n - 1].type] || 'empty') : '', onclick: () => { s.value = n; render(); } }, n));
      }
      if (s.layer === 'event') grid.append(h('button', { onclick: () => newEvent(m) }, tx('+ new event')));
    }
    box.append(grid);
    return box;
  }
  function newEvent(m) {
    const k = m.events.findIndex(e => !e.type);
    if (k < 0) { status(tx('All 254 events of this map are in use'), 'bad'); return; }
    m.events[k] = { type: 3, b1: 0, b2: F.NO_TEXT, b3: 0, b4: 0, save: 0, w6: 0, w8: 0 };
    st.map.value = k + 1; st.map.ev = k + 1; tryEdit(() => saveMap(m));
  }
  function mapCellBox(m) {
    const s = st.map; if (!s.cell) return h('div', { id: 'cellBox' });
    const [x, y] = s.cell;
    return h('div', { class: 'box', id: 'cellBox' }, h('div', null, tx('Cell') + ' ' + x + ',' + y + ': ' + cellText(m, s.cell)),
      h('button', { id: 'btnStartHere', onclick: () => tryEdit(() => { const p = party(); C.put16(p, 26, s.nr); p[4] = x; p[5] = y; E_.setFile(st.E, 'PARTYDAT.SAV', p); status(tx('The party now starts here') + ': ' + tx('map') + ' ' + s.nr + ' ' + x + ',' + y, 'good'); }) }, tx('Start the party here')));
  }
  function eventList(m) {
    const s = st.map, used = {};
    m.layers.event.forEach(v => { if (v) used[v] = (used[v] || 0) + 1; });
    const rows = [];
    m.events.forEach((e, i) => { if (e.type || used[i + 1]) rows.push({ key: i + 1, cells: [i + 1, e.type + ' ' + tx(F.EVENT_TYPES[e.type] || 'empty'), used[i + 1] || 0, F.eventTexts(e).filter(t => t < F.NO_TEXT).join(', ')] }); });
    const t = listTable([{ t: '#', num: true }, { t: tx('Type') }, { t: tx('cells'), num: true }, { t: tx('texts') }], rows, s.ev, k => { s.ev = k; const c = F.eventCells(m, k)[0]; if (c) s.cell = c; render(); });
    return h('div', { class: 'evlist' }, t);
  }
  function eventEditor(m, n) {
    const e = m.events[n - 1], texts = F.parseText(sub('MAPTEXT.AMB', st.map.nr) || new Uint8Array(2)).blocks, w = words();
    const orig = F.parseMap(E_.baseSub(st.E, 'MAP_DATA.AMB', st.map.nr)).events[n - 1];
    const set = (k, v) => { e[k] = v; saveMap(m); };
    const box = h('div', { class: 'box', id: 'eventEditor' }, h('b', null, tx('Event') + ' ' + n), ' ', tx('on') + ' ' + F.eventCells(m, n).map(c => c.join(',')).slice(0, 12).join(' ') + ' ');
    const types = Object.keys(F.EVENT_TYPES).map(Number).filter(t => t <= 21 || t === e.type);
    const ts = h('select', { onchange: ev => tryEdit(() => { const t = Number(ev.target.value); m.events[n - 1] = { type: t, b1: 0, b2: 0, b3: 0, b4: 0, save: 0, w6: 0, w8: 0 }; (F.EVENT_FIELDS[t] || []).forEach((f, k) => { if (f && f[1] === 'text') m.events[n - 1][F.FIELDS[k]] = F.NO_TEXT; }); saveMap(m); }) },
      h('option', { value: 0 }, '0 ' + tx('empty')), types.map(t => h('option', { value: t }, t + ' ' + tx(F.EVENT_TYPES[t]))));
    ts.value = e.type;
    const form = h('div', { class: 'form' }, h('label', null, tx('Type')), h('div', null, ts));
    const fields = F.EVENT_FIELDS[e.type] || F.FIELDS.map(k => [k, 'num']);
    F.FIELDS.forEach((k, i) => {
      const f = fields[i]; if (!f) return;
      const v = e[k], extra = [];
      if (f[1] === 'text') extra.push(v >= F.NO_TEXT ? tx('no text') : h('span', { class: 'preview' }, texts[v] ? F.renderText(texts[v], w, 40).split('\n').slice(0, 3).join(' / ') : tx('block does not exist')));
      if (f[1] === 'map') extra.push(v >= 1 && v <= nSubs('MAP_DATA.AMB') ? h('a', { class: 'lnk', onclick: () => { st.map.nr = v; st.map.ev = null; st.map.cell = null; render(); } }, mapName(v)) : h('span', { class: 'bad' }, tx('no such map')));
      if (f[1] === 'word') extra.push(v ? (w[v] || '?') : '-');
      if (f[1] === 'chest') extra.push(h('a', { class: 'lnk', onclick: () => { st.items = { file: 'CHESTDAT.AMB', nr: v, slot: null }; showTab('items'); } }, tx('open chest')));
      if (f[1] === 'wares' && e.b3 === 9) extra.push(h('a', { class: 'lnk', onclick: () => { st.items = { file: 'WARESDAT.AMB', nr: v, slot: null }; showTab('items'); } }, tx('open merchant')));
      if (f[1] === 'pic' && v) extra.push(v <= nPics80() ? h('a', { class: 'lnk', title: tx('Graphics'), onclick: () => { st.gfx.set = 'pics80'; st.gfx.pic = v; showTab('gfx'); } }, pic80Canvas(v, 1)) : h('span', { class: 'bad' }, tx('no such picture')));
      if (f[1] === 'group' && nSubs('MON_DATA.AMB')) { const u = (groupUses()[v] || []).find(q => q.map === st.map.nr && q.what === 'event' && q.n === n), bk = u ? u.back : null; extra.push(group(v) ? lnk(groupLabel(v), () => openGroup(v, bk)) : h('span', { class: 'bad' }, tx('no such group'))); }
      if (f[1] === 'icon' && v && !m.is3d) { const ic = icon(m.fileNr, v, false); if (ic) { const c = h('canvas', { width: 16, height: 16, style: 'width:32px;height:32px;vertical-align:middle' }); c.getContext('2d').drawImage(ic, 0, 0); extra.push(c); } }
      const inp = numInput(v, k === 'w6' || k === 'w8' ? 'H' : 'B', nv => set(k, nv), { 'data-field': k, class: orig && orig.type === e.type && orig[k] !== v ? 'ed' : '' });
      form.append(h('label', { title: k }, tx(f[0])), h('div', null, inp, ' ', extra));
    });
    box.append(form);
    if (e.type > 21) box.append(h('p', { class: 'warn' }, tx('Type 22/23 exist only in the retail data; the development engine does not know them.')));
    return box;
  }
  function mapHeader(m) {
    const set = fn => tryEdit(() => { fn(); saveMap(m); });
    const f = h('div', { class: 'form' },
      h('label', null, tx('Name')), h('div', null, h('input', { type: 'text', value: m.headline, maxlength: 30, style: 'width:24em', onchange: e => set(() => { if (!C.canEncode(e.target.value)) throw new Error(tx('characters outside the Atari ST set')); m.headline = C.upper(e.target.value); }) })),
      h('label', null, tx('Music')), h('div', null, numInput(m.music, 'B', v => set(() => { m.music = v; })), ' ', musicLabel(m)),
      h('label', null, tx('Flags')), h('div', null, bitsInput(m.special, F.SPECIAL_BITS, v => set(() => { m.special = v; }))),
      h('label', null, m.is3d ? 'LAB_DATA' : 'ICON_DAT'), h('div', null, numInput(m.fileNr, 'H', v => set(() => { if (v < 1 || v > nSubs(m.is3d ? 'LAB_DATA.AMB' : 'ICON_DAT.AMB')) throw new Error(tx('no such sub-file')); m.fileNr = v; }))),
      h('label', null, tx('Path steps')), h('div', null, m.maxSteps));
    return f;
  }
  function npcTable(m) {
    // a monster person carries a monster group number (PERSONS.S Battle_check: VChar_nr -> mongroup_nr), not a character
    const rows = F.npcPositions(m).map(n => { const c = F.charNr(m, n.slot); return h('tr', null, h('td', { class: 'num' }, n.slot + 1),
      h('td', null, n.kind === 'monster' ? lnk(tx('group') + ' ' + c + ': ' + groupLabel(c), () => openGroup(c)) : lnk(c + ' ' + charName(c), () => { st.chr.nr = c; showTab('chars'); })), h('td', null, tx(n.kind)), h('td', null, n.x + ',' + n.y)); });
    if (!rows.length) return h('p', { class: 'hint' }, tx('none'));
    return h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, tx('Character / monster group')), h('th', null, tx('Kind')), h('th', null, tx('Start')))), h('tbody', null, rows));
  }

  // ============================================================================================ texts
  // an editor of the text blocks of `data` (text-file bytes); save(newBytes)
  // fixed: the number of texts may not change (the program's message tables)
  function textBlocks(data, baseData, save, uses, fixed) {
    const t = F.parseText(data), base = baseData ? F.parseText(baseData) : null, w = words(), out = h('div');
    const encode = (k, val) => {
      let unknown = [];
      const ok = E_.batch(st.E, () => {
        const add = devDict() ? nw => E_.addWord(st.E, nw) : null;
        const r = F.encodeText(val, E_.words(st.E), add); unknown = r.unknown;
        if (unknown.length) return;
        const t2 = F.parseText(data); t2.blocks[k] = r.block; save(F.buildText(t2));
      }, { text: true });
      if (unknown.length) { status(tx('Unknown words (the retail dictionary cannot grow)') + ': ' + unknown.join(' '), 'bad'); render(); }
      return ok;
    };
    t.blocks.forEach((b, k) => {
      const ed = !base || !base.blocks[k] || base.blocks[k].join() !== b.join();
      const ta = h('textarea', { rows: Math.min(10, Math.max(2, F.editText(b, w).split('\n').length + 1)), cols: 60, class: ed && base ? 'ed' : '', 'data-block': k, onchange: e => tryEdit(() => encode(k, e.target.value)) }, F.editText(b, w));
      out.append(h('div', { class: 'tblock' }, h('div', { class: 'thead' }, h('b', null, tx('Text') + ' ' + k), uses && uses[k] ? ' – ' + uses[k] : '', ed && base ? h('span', { class: 'ed' }, ' ' + tx('edited')) : ''),
        h('div', { class: 'trow' }, ta, h('pre', { class: 'preview' }, F.renderText(b, w, st.text.width)))));
    });
    if (!fixed) out.append(h('div', { class: 'bar' },
      h('button', { onclick: () => tryEdit(() => { if (t.blocks.length >= 255) throw new Error(tx('at most 255 texts')); t.blocks.push([]); save(F.buildText(t)); }) }, tx('+ text')),
      h('button', { disabled: !t.blocks.length ? true : null, onclick: () => tryEdit(() => { t.blocks.pop(); save(F.buildText(t)); }) }, tx('remove last text'))));
    return out;
  }
  function renderTexts() {
    const s = st.text, l = $('l-texts'); l.textContent = '';
    const files = ['MAPTEXT.AMB', 'CODETXT.AMB'].filter(f => st.P.amb[f]);
    l.append(h('div', { class: 'bar' }, files.map(f => h('button', { class: s.file === f ? 'on' : '', onclick: () => { s.file = f; s.nr = 1; render(); } }, f))));
    const rows = [];
    for (let i = 1; i <= nSubs(s.file); i++) { const n = F.parseText(sub(s.file, i)).blocks.length; rows.push({ key: i, cells: [i, s.file === 'MAPTEXT.AMB' ? mapName(i) : '', n], ed: E_.isEdited(st.E, s.file, i) }); }
    l.append(listTable([{ t: '#', num: true }, { t: s.file === 'MAPTEXT.AMB' ? tx('Map') : '' }, { t: tx('texts'), num: true }], rows, s.nr, k => { s.nr = k; render(); }));
    scrollSel(l);
    const d = $('d-texts'); d.textContent = '';
    if (!nSubs(s.file)) return;
    d.append(h('h3', null, s.file + ' #' + s.nr + (s.file === 'MAPTEXT.AMB' ? ' – ' + mapName(s.nr) : '')),
      h('p', { class: 'hint' }, tx('Edit form: words separated by spaces, a new line is a line break, an empty line a blank line. ¶ at the end of a line is the paragraph mark of the data, which the engine shows wrongly (see Problems). Words must be in the dictionary;') + ' ' +
        (devDict() ? tx('new words are added to it.') : tx('the retail dictionary is packed into the program and cannot grow.'))),
      h('div', { class: 'bar' }, tx('Preview width') + ' ', numInput(s.width, 'B', v => { s.width = Math.max(10, v); render(); }, { style: 'width:4em' })));
    let uses = null;
    if (s.file === 'MAPTEXT.AMB') {
      uses = {}; const m = F.parseMap(sub('MAP_DATA.AMB', s.nr)), used = new Set(m.layers.event);
      m.events.forEach((e, i) => { if (e.type && used.has(i + 1)) for (const t of F.eventTexts(e)) uses[t] = (uses[t] ? uses[t] + ', ' : tx('used by') + ' ') + tx('event') + ' ' + (i + 1); });
    }
    d.append(textBlocks(sub(s.file, s.nr), E_.baseSub(st.E, s.file, s.nr), data => E_.setSub(st.E, s.file, s.nr, data), uses));
  }

  // ============================================================================================ characters
  function renderChars() {
    const s = st.chr, l = $('l-chars'); l.textContent = '';
    const n = nSubs('CHARDATA.AMB'); if (s.nr > n || s.nr < 1) s.nr = 1;
    const rows = [];
    for (let i = 1; i <= n; i++) { const c = sub('CHARDATA.AMB', i); rows.push({ key: i, cells: [i, R.charName(c), R.isMonster(c) ? tx('monster') : tx('person'), tx(R.RACES[c[4]] || String(c[4])) + ' / ' + tx(R.CLASSES[c[5]] || String(c[5]))], ed: E_.isEdited(st.E, 'CHARDATA.AMB', i) }); }
    l.append(listTable([{ t: '#', num: true }, { t: tx('Name') }, { t: tx('Kind') }, { t: tx('Race / class') }], rows, s.nr, k => { s.nr = k; s.slot = null; render(); }));
    scrollSel(l);

    const d = $('d-chars'); d.textContent = '';
    const c = sub('CHARDATA.AMB', s.nr), orig = E_.baseSub(st.E, 'CHARDATA.AMB', s.nr), wasOk = !R.derivedMismatch(orig).length;
    // equipment changes recompute the derived fields, unless the original record is already inconsistent
    const save = (nc, equip) => { if (equip && wasOk) R.recomputeDerived(nc); E_.setSub(st.E, 'CHARDATA.AMB', s.nr, nc); };
    const head = h('div', { class: 'charhead' });
    const pt = R.portrait(c); if (pt) head.append(canvasOf(F.planar(pt, 0, 32, 34, 4), 32, 34, PORTRAIT_PAL, false, 3));
    if (R.isMonster(c) && nSubs('MON_GFX.AMB')) head.append(h('a', { class: 'lnk', title: 'MON_GFX ' + c[62], onclick: () => { st.gfx.set = 'mongfx#' + c[62]; showTab('gfx'); } }, monCanvas(c[62], 2, 0, 1, 2)));
    head.append(h('div', null, h('h3', null, s.nr + ': ' + R.charName(c)),
      h('div', null, tx('Name') + ' ', h('input', { type: 'text', id: 'charName', value: R.charName(c), maxlength: 15, onchange: e => tryEdit(() => { if (!C.canEncode(e.target.value)) throw new Error(tx('characters outside the Atari ST set')); const nc = c.slice(); R.setCharName(nc, e.target.value); save(nc); }) })),
      h('div', { class: 'hint' }, R.isMonster(c) ? tx('Monster record (no portrait, no dialogue texts after the inventory)') : tx('Person record')),
      R.isMonster(c) && nSubs('MON_DATA.AMB') ? h('div', null, tx('In monster groups') + ': ', (() => { const gs = []; for (let i = 1; i <= nSubs('MON_DATA.AMB'); i++) if (group(i).types.includes(s.nr)) gs.push(i); return gs.length ? gs.map((g, k) => [k ? ', ' : '', lnk(String(g), () => openGroup(g))]) : '-'; })()) : null));
    d.append(head);
    for (const [title, fields] of R.CHAR_SECTIONS) d.append(h('details', { class: 'box', open: title === 'General' || title === 'Points' ? true : null }, h('summary', null, tx(title)), fieldForm(fields, c, orig, nc => save(nc, false))));
    // derived
    const der = R.derived(c), stored = R.storedDerived(c), mism = R.derivedMismatch(c);
    const dt = h('tbody');
    for (const [o, , label] of R.DERIVED) dt.append(h('tr', { class: der[o] !== stored[o] ? 'warnrow' : '' }, h('td', null, tx(label)), h('td', { class: 'num' }, stored[o]), h('td', { class: 'num' }, der[o])));
    d.append(h('details', { class: 'box', open: mism.length ? true : null }, h('summary', null, tx('Derived fields') + (mism.length ? ' – ' + mism.length + ' ' + tx('differ') : ' – ' + tx('consistent'))),
      h('p', { class: 'hint' }, tx('Weight, hands, rings and magic bonuses follow from the equipment (Equip_item in INVENT.S). Equipment edits recompute them.') + (wasOk ? '' : ' ' + tx('This record is already inconsistent in the original data; it is kept as it is unless you press Recompute.'))),
      h('button', { id: 'btnRecompute', disabled: mism.length ? null : true, onclick: () => tryEdit(() => { const nc = c.slice(); R.recomputeDerived(nc); E_.setSub(st.E, 'CHARDATA.AMB', s.nr, nc); }) }, tx('Recompute')),
      h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('Field')), h('th', { class: 'num' }, tx('stored')), h('th', { class: 'num' }, tx('computed')))), dt)));
    // inventory
    d.append(h('h4', null, tx('Inventory')), inventory(c, orig, save));
    // texts
    const to = R.textOffset(c);
    d.append(h('details', { class: 'box', open: true }, h('summary', null, tx('Texts of the character')),
      textBlocks(c.subarray(to), orig.subarray(R.textOffset(orig)), t => { E_.setSub(st.E, 'CHARDATA.AMB', s.nr, R.withTextTable(c, t)); }, null)));
  }
  function inventory(c, orig, save) {
    const s = st.chr, tb = h('tbody'), w = words();
    for (let k = 1; k <= 21; k++) {
      const it = R.item(c, k), n = R.count(c, k), empty = R.itemEmpty(it), ed = !C.eq(it, R.item(orig, k)) || n !== R.count(orig, k);
      tb.append(h('tr', { class: s.slot === k ? 'sel' : '', onclick: () => { s.slot = s.slot === k ? null : k; render(); } },
        h('td', { class: ed ? 'ed' : '' }, tx(R.SLOTS[k - 1])), h('td', null, empty ? '' : itemIcon(it[0], 1)), h('td', null, empty ? '–' : R.itemName(it, w)), h('td', { class: 'num' }, empty ? '' : n)));
    }
    const out = h('div', { class: 'inv' }, h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('Slot')), h('th'), h('th', null, tx('Item')), h('th', { class: 'num' }, tx('count')))), tb));
    if (s.slot) {
      const k = s.slot, it = R.item(c, k), n = R.count(c, k);
      const setIt = (nit, nn) => { const nc = c.slice(); R.setItem(nc, k, nit, nn); save(nc, true); };
      out.append(itemEditor(it, R.item(orig, k), nit => setIt(nit, R.itemEmpty(nit) ? 0 : Math.max(1, n)),
        h('div', null, tx('count') + ' ', numInput(n, 'B', v => { if (k <= 9 && v > 1) throw new Error(tx('a body slot holds one item')); setIt(it, v); }, { style: 'width:5em', id: 'itemCount' }))));
    }
    return out;
  }
  // edits one 40-byte item; set(newItem)
  function itemEditor(it, orig, set, extra) {
    const w = words(), box = h('div', { class: 'box itemed' });
    const nameIn = h('input', { type: 'text', value: R.itemEmpty(it) ? '' : R.itemName(it, w), list: 'wordlist', style: 'width:16em', onchange: e => tryEdit(() => {
      const v = C.upper(e.target.value.trim()), n = words().indexOf(v);
      if (n < 0) throw new Error(tx('not in the dictionary') + ': ' + v);
      const nit = it.slice(); C.put16(nit, 38, n); set(nit);
    }) });
    box.append(h('div', { class: 'bar' }, R.itemEmpty(it) ? null : itemIcon(it[0], 2), ' ', tx('Name') + ' ', nameIn, ' ', extra,
      h('button', { onclick: () => tryEdit(() => set(new Uint8Array(40))) }, tx('Clear slot')),
      h('button', { onclick: () => { st.clip = it.slice(); status(tx('Item copied'), 'good'); } }, tx('Copy')),
      h('button', { disabled: st.clip ? null : true, onclick: () => tryEdit(() => set(st.clip.slice())) }, tx('Paste'))));
    box.append(fieldForm(R.ITEM_FIELDS, it, orig, set));
    return box;
  }

  // ============================================================================================ items (chests, merchants)
  function renderItems() {
    const s = st.items, l = $('l-items'); l.textContent = '';
    l.append(h('div', { class: 'bar' }, [['CHESTDAT.AMB', 'Chests'], ['WARESDAT.AMB', 'Merchants']].map(([f, t]) => h('button', { class: s.file === f ? 'on' : '', onclick: () => { s.file = f; s.nr = 1; s.slot = null; render(); } }, tx(t)))));
    const n = nSubs(s.file); if (s.nr < 1 || s.nr > n) s.nr = 1;
    const p = party(), w = words(), rows = [];
    for (let i = 1; i <= n; i++) {
      const list = R.itemList(sub(s.file, i)), full = list.filter(x => !R.itemEmpty(x));
      rows.push({ key: i, cells: [i, full.length, full.slice(0, 3).map(x => R.itemName(x, w)).join(', ') + (s.file === 'CHESTDAT.AMB' && C.u16(p, R.CHEST_GOLD + 2 * i) ? ' + ' + C.u16(p, R.CHEST_GOLD + 2 * i) + ' ' + tx('gold') : '')], ed: E_.isEdited(st.E, s.file, i) });
    }
    l.append(listTable([{ t: '#', num: true }, { t: tx('items'), num: true }, { t: tx('Content') }], rows, s.nr, k => { s.nr = k; s.slot = null; render(); }));
    scrollSel(l);

    const d = $('d-items'); d.textContent = '';
    const data = sub(s.file, s.nr), orig = E_.baseSub(st.E, s.file, s.nr), list = R.itemList(data), chest = s.file === 'CHESTDAT.AMB';
    d.append(h('h3', null, tx(chest ? 'Chest' : 'Merchant') + ' ' + s.nr));
    const setP = (o, fmt, v) => { const q = party(); R.put(q, o, fmt, v); E_.setFile(st.E, 'PARTYDAT.SAV', q); };
    if (chest) d.append(h('div', { class: 'bar' }, tx('Gold in the chest (PARTYDAT.SAV)') + ' ', numInput(C.u16(p, R.CHEST_GOLD + 2 * s.nr), 'H', v => setP(R.CHEST_GOLD + 2 * s.nr, 'H', v))));
    const counts = chest ? null : R.WARE_COUNT + (s.nr - 1) * 12, bits = chest ? R.chestBits(p, s.nr) : 0;
    const tb = h('tbody');
    list.forEach((it, k) => {
      const empty = R.itemEmpty(it), ed = !C.eq(it, orig.subarray(k * 40, k * 40 + 40));
      tb.append(h('tr', { class: s.slot === k ? 'sel' : '', onclick: () => { s.slot = s.slot === k ? null : k; render(); } }, h('td', { class: 'num' + (ed ? ' ed' : '') }, k + 1), h('td', null, empty ? '' : itemIcon(it[0], 2)),
        h('td', null, empty ? '–' : R.itemName(it, w)), counts !== null ? h('td', { class: 'num' }, p[counts + k]) : null, h('td', { class: 'num' }, empty ? '' : C.u16(it, 32)),
        chest ? h('td', { class: ((bits >> k) & 1) === (empty ? 0 : 1) ? '' : 'warn' }, (bits >> k) & 1 ? '✓' : '') : null));
    });
    d.append(h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th'), h('th', null, tx('Item')), counts !== null ? h('th', { class: 'num' }, tx('stock')) : null, h('th', { class: 'num' }, tx('price')), chest ? h('th', { title: tx('in the chest at the start (PARTYDAT chest bit)') }, tx('at start')) : null)), tb));
    if (chest) d.append(h('p', { class: 'hint' }, tx('A chest slot is only filled at the start of a game when its bit in PARTYDAT.SAV is set; the editor keeps the bit in step with the slot.')));
    if (s.slot !== null) {
      const k = s.slot, set = nit => E_.batch(st.E, () => {
        const nd = data.slice(); nd.set(nit, k * 40); E_.setSub(st.E, s.file, s.nr, nd);
        if (chest) { const q = party(), b = R.chestBits(q, s.nr), nb = R.itemEmpty(nit) ? b & ~(1 << k) : b | (1 << k); if (nb !== b) { R.setChestBits(q, s.nr, nb); E_.setFile(st.E, 'PARTYDAT.SAV', q); } }
      }, { file: s.file });
      d.append(itemEditor(list[k], orig.subarray(k * 40, k * 40 + 40), set, counts !== null ? h('span', null, tx('stock') + ' ', numInput(p[counts + k], 'B', v => setP(counts + k, 'B', v), { style: 'width:5em' })) : null));
    }
    if (!chest) d.append(h('p', { class: 'hint' }, tx('The stock counts are part of PARTYDAT.SAV (the game counts sold items there).')));
  }

  // ============================================================================================ party
  function renderParty() {
    const d = $('d-party'); d.textContent = '';
    const p = party(), orig = st.P.raw['PARTYDAT.SAV'], save = np => E_.setFile(st.E, 'PARTYDAT.SAV', np);
    const sv = st.P.save && st.P.save.encrypted;
    d.append(h('h3', null, 'PARTYDAT.SAV – ' + (sv ? tx('saved game') : tx('start of a new game'))),
      sv ? h('p', { class: 'warn', id: 'saveNote' }, tx('This PARTYDAT.SAV is a game saved by the retail program (encrypted, "YAY!"). It is shown and edited as plain data and written encrypted again with its own key. CHARDATA.AMB and AUTOMAP.AMB of the same folder belong to the save.') + ' (' + tx('key') + ' 0x' + st.P.save.key.toString(16).toUpperCase().padStart(4, '0') + ')')
        : h('p', { class: 'hint' }, tx('The game copies PARTYDAT.SAV and CHARDATA.AMB when a new game starts; edits here change the start.')));
    const main = R.PARTY_MAIN.map(([o, f, l, hint]) => [o, f, l, hint]);
    const f = fieldForm(main.filter(x => !x[3]), p, orig, save);
    d.append(h('div', { class: 'box' }, h('h4', null, tx('Position and party')),
      h('div', { class: 'form' },
        h('label', null, tx('Map')), h('div', null, numInput(C.u16(p, 26), 'H', v => { const q = p.slice(); C.put16(q, 26, v); save(q); }, { id: 'partyMap' }), ' ', h('a', { class: 'lnk', onclick: () => { st.map.nr = C.u16(p, 26); st.map.cell = [p[4], p[5]]; showTab('maps'); } }, mapName(C.u16(p, 26)))),
        h('label', null, 'X, Y'), h('div', null, numInput(p[4], 'B', v => { const q = p.slice(); q[4] = v; save(q); }, { style: 'width:5em' }), ' ', numInput(p[5], 'B', v => { const q = p.slice(); q[5] = v; save(q); }, { style: 'width:5em' })),
        h('label', null, tx('Travel mode')), h('div', null, selectInput(p[15], R.TRAVEL, v => { const q = p.slice(); q[15] = v; save(q); })),
        R.members(p).map((c, i) => [h('label', null, tx('Member') + ' ' + (i + 1)), h('div', null, numInput(c, 'H', v => {
          const q = p.slice(); C.put16(q, 28 + 2 * i, v); q[13] = R.members(q).filter(Boolean).length; if (!q[14] || !R.members(q)[q[14] - 1]) q[14] = R.members(q).findIndex(Boolean) + 1; save(q);
        }, { style: 'width:5em', 'data-member': i }), ' ', c ? h('a', { class: 'lnk', onclick: () => { st.chr.nr = c; showTab('chars'); } }, charName(c)) : '-', ' ',
          c ? h('label', null, h('input', { type: 'radio', name: 'active', checked: p[14] === i + 1 ? true : null, onchange: () => { const q = p.slice(); q[14] = i + 1; save(q); } }), tx('active')) : null)]),
        h('label', null, tx('Special items')), h('div', null, bitsInput(p[16], R.SPECIAL_ITEMS, v => { const q = p.slice(); q[16] = v; save(q); })))),
      h('details', { class: 'box' }, h('summary', null, tx('Time and other fields')), f,
        fieldForm(R.PARTY_HEADER.map((l, i) => [i, 'B', l]).filter(x => ![4, 5, 13, 14, 15, 16].includes(x[0])), p, orig, save)));
    // known words
    const known = R.knownWords(p), w = words(), q = st.party.wq;
    const kl = h('div', { class: 'words' }, known.filter(n => !q || (w[n] || '').includes(q.toUpperCase())).map(n => h('span', { class: 'chip' }, n + ' ' + (w[n] || '?'), h('a', { class: 'lnk', title: tx('forget'), onclick: () => tryEdit(() => { const z = p.slice(); R.setKnown(z, n, false); save(z); }) }, ' ×'))));
    const addIn = h('input', { type: 'text', list: 'wordlist', placeholder: tx('word'), style: 'width:14em' });
    d.append(h('div', { class: 'box' }, h('h4', null, tx('Known words') + ' (' + known.length + ')'),
      h('div', { class: 'bar' }, h('input', { type: 'search', placeholder: tx('filter'), value: q, oninput: e => { st.party.wq = e.target.value; render(); const x = document.querySelector('#d-party input[type=search]'); if (x) { x.focus(); x.selectionStart = x.value.length; } } }),
        addIn, h('button', { onclick: () => tryEdit(() => { const v = C.upper(addIn.value.trim()), n = /^\d+$/.test(v) ? +v : words().indexOf(v); if (n < 0) throw new Error(tx('not in the dictionary') + ': ' + v); const z = p.slice(); R.setKnown(z, n, true); save(z); }) }, tx('learn'))), kl));
    const mods = R.modifications(p);
    d.append(h('details', { class: 'box' }, h('summary', null, tx('Map modifications') + ' (' + mods.length + ')'), h('p', { class: 'hint' }, tx('Icons changed by events during play; a new game starts with these.')),
      h('table', { class: 'list', style: 'width:auto' }, h('tbody', null, mods.map(x => h('tr', null, h('td', null, tx('map') + ' ' + x.map + ' ' + mapName(x.map)), h('td', null, x.x + ',' + x.y), h('td', { class: 'num' }, x.icon)))))));
  }

  // ============================================================================================ game rules (program tables)
  // races, classes, spells, places, names and UI messages: tables inside the retail program (program.js), edited as byte
  // patches of the unpacked program; the builder packs it again
  const progName = () => st.P.program && st.P.program.name;
  function tables() {
    const key = JSON.stringify(st.E.edits.raw[progName()] || null);
    if (cache.tablesKey !== key) { cache.tables = st.E.edits.raw[progName()] ? PT.parseTables(E_.getFile(st.E, progName()), st.P.tables.offset, st.P.tables) : st.P.tables; cache.tablesKey = key; }
    return cache.tables;
  }
  function setTables(fn) { const t = PT.clone(tables()); fn(t); E_.setFile(st.E, progName(), PT.applyTables(E_.getFile(st.E, progName()), t)); }
  // place number -> [{map, ev, type}] of the type-18 events on the maps
  function placeUses() {
    if (cache.placeUses) return cache.placeUses;
    const u = new Map();
    for (let i = 1; i <= nSubs('MAP_DATA.AMB'); i++) { const m = F.parseMap(sub('MAP_DATA.AMB', i)), used = new Set(m.layers.event); m.events.forEach((e, k) => { if (e.type === 18 && used.has(k + 1)) { if (!u.has(e.w6)) u.set(e.w6, []); u.get(e.w6).push({ map: i, ev: k + 1, type: e.b3 }); } }); }
    return (cache.placeUses = u);
  }
  const wordName = n => (words()[n] !== undefined ? words()[n] : '#' + n);
  // a dictionary word by its text (or #number); onset(number)
  function wordInput(v, ov, onset, attrs) {
    return h('span', null, h('input', Object.assign({ type: 'text', list: 'wordlist', value: wordName(v), class: v !== ov ? 'ed' : '', style: 'width:15em', onchange: e => tryEdit(() => {
      const q = C.upper(e.target.value.trim()), n = /^#?\d+$/.test(q) ? +q.replace('#', '') : words().indexOf(q);
      if (n < 0 || n >= words().length) throw new Error(tx('not in the dictionary') + ': ' + q);
      onset(n);
    }) }, attrs || {})), ' ', h('span', { class: 'hint' }, '#' + v + (v !== ov ? ' – ' + tx('original') + ': ' + wordName(ov) : '')));
  }
  // a number field of the tables; onset(v)
  function tabNum(v, ov, fmt, onset, attrs) { const i = numInput(v, fmt, onset, Object.assign({ style: 'width:6.5em' }, attrs || {})); if (v !== ov) i.classList.add('ed'); return i; }
  const formRow = (label, inp, title) => [h('label', { title: title || null }, label), h('div', null, inp)];
  function renderRules() {
    const s = st.rules, l = $('l-rules'), d = $('d-rules'); l.textContent = ''; d.textContent = '';
    if (!st.P.tables) {
      d.append(h('h3', null, tx('Game rules')), h('p', { class: 'hint' }, tx('The game-rule tables (races, classes, spells, places, names and messages) are linked into the retail program. Open the retail disk images or AMBRSTAR.68K to edit them.')));
      return;
    }
    const t = tables(), b = st.P.tables, same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    l.append(h('div', { class: 'bar' }, PT.SECTIONS.map(([k, label]) => h('button', { class: s.sec === k ? 'on' : '', 'data-sec': k, onclick: () => { s.sec = k; s.k = 0; render(); } }, tx(label)))));
    let rows = [], cols = [];
    if (s.sec === 'races') { cols = [{ t: '#', num: true }, { t: tx('Name') }]; rows = t.races.map((r, k) => ({ key: k, cells: [k, wordName(r.name)], ed: !same(r, b.races[k]) })); }
    else if (s.sec === 'classes') { cols = [{ t: '#', num: true }, { t: tx('Name') }]; rows = t.classes.map((c, k) => ({ key: k, cells: [k, wordName(t.class_names[k])], ed: !same(c, b.classes[k]) || t.class_names[k] !== b.class_names[k] })); }
    else if (s.sec === 'spells') {
      cols = [{ t: '#' }, { t: tx('Name') }, { t: 'SP', num: true }];
      rows = t.spells.map((x, k) => ({ key: k, cells: [((k / 30 | 0) + 1) + '.' + String(k % 30 + 1).padStart(2, '0'), t.spell_words[7 + k] ? wordName(t.spell_words[7 + k]) : '–', x[1]], ed: !same(x, b.spells[k]) || t.spell_words[7 + k] !== b.spell_words[7 + k] }))
        .filter(r => s.empty || t.spell_words[7 + r.key] || t.spells[r.key].some(Boolean) || r.ed);
      l.append(h('label', { class: 'hint' }, h('input', { type: 'checkbox', checked: s.empty ? true : null, onchange: e => { s.empty = e.target.checked; render(); } }), tx('show empty slots')));
    } else if (s.sec === 'places') {
      const u = placeUses();
      cols = [{ t: '#', num: true }, { t: tx('Name') }, { t: tx('Type') }];
      rows = t.places.map((x, k) => ({ key: k, cells: [k + 1, PT.placeName(x), [...new Set((u.get(k + 1) || []).map(e => tx(PT.PLACE_TYPES[e.type] || String(e.type))))].join(', ')], ed: !same(x.data, b.places[k].data) || !C.eq(x.name, b.places[k].name) }));
    } else if (s.sec === 'names') {
      cols = [{ t: tx('Names') }]; rows = PT.NAME_GROUPS.map((g, k) => ({ key: k, cells: [tx(g[0])], ed: !same(t[g[1]].slice(g[2], g[2] + g[3]), b[g[1]].slice(g[2], g[2] + g[3])) }));
    } else if (s.sec === 'messages') {
      cols = [{ t: '#', num: true }, { t: tx('Used for') }, { t: tx('bytes'), num: true }];
      rows = t.messages.map((m, k) => { let n = 0; try { n = PT.messageBytes(m, k).length; } catch (e) { n = '!'; } return { key: k, cells: [k + 1, tx(PT.MESSAGE_USES[k]), n + '/' + m.capacity], ed: !same(m.blocks, b.messages[k].blocks) }; });
    }
    if (!rows.some(r => r.key === s.k) && rows.length) s.k = rows[0].key;
    l.append(listTable(cols, rows, s.k, k => { s.k = k; render(); }));
    scrollSel(l);
    d.append(h('p', { class: 'hint' }, tx('These tables are part of the program') + ' ' + progName() + ' (' + tx('offset') + ' 0x' + b.offset.toString(16).toUpperCase() + ', ' + b.size + ' bytes). ' +
      tx('Saving packs the program again; every table keeps its size and place. Names are dictionary words: the retail dictionary cannot grow, so pick existing words.') +
      (st.P.program.kind === 'ice' ? ' ' + tx('This program was packed with Pack-Ice ([cr Elite]): it is written unpacked and does not fit on its disk 1 any more; use it on a hard disk.') : '')));
    const k = s.k, w = words();
    const field = (label, v, ov, fmt, set, title) => formRow(tx(label), tabNum(v, ov, fmt, set), title);
    if (s.sec === 'races') {
      const r = t.races[k], o = b.races[k], nc = (() => { let n = 0; for (let i = 1; i <= nSubs('CHARDATA.AMB'); i++) if (sub('CHARDATA.AMB', i)[4] === k) n++; return n; })();
      d.append(h('h3', null, tx('Race') + ' ' + k + ': ' + wordName(r.name)), h('p', { class: 'hint' }, nc + ' ' + tx('characters of this race in CHARDATA.AMB. A character copies the maxima when it is made; the records keep their own copy (Attr_max).')));
      const f = h('div', { class: 'form' });
      f.append(...formRow(tx('Name'), wordInput(r.name, o.name, v => setTables(x => { x.races[k].name = v; }))));
      r.attr_max.forEach((v, i) => f.append(...field(i === 8 ? 'maximum age' : (R.ATTRS[i] || 'attribute ' + (i + 1)), v, o.attr_max[i], 'H', nv => setTables(x => { x.races[k].attr_max[i] = nv; }), wordName(t.attr_names[i]))));
      f.append(...formRow(tx('possible classes'), bitsInput(r.classes, t.class_names.slice(0, 11).map(wordName), v => setTables(x => { x.races[k].classes = v; }))));
      d.append(h('div', { class: 'box' }, f));
    } else if (s.sec === 'classes') {
      const c = t.classes[k], o = b.classes[k];
      d.append(h('h3', null, tx('Class') + ' ' + k + ': ' + wordName(t.class_names[k])), h('p', { class: 'hint' }, tx('Joining a guild of this class copies the skill maxima, the specials and the spell classes into the character; every level up adds the points below (PLACES.S Join_guild, Increase_level).')));
      const f = h('div', { class: 'form' });
      f.append(...formRow(tx('Name'), wordInput(t.class_names[k], b.class_names[k], v => setTables(x => { x.class_names[k] = v; }))));
      c.skill_max.forEach((v, i) => f.append(...field(R.SKILLS[i] || 'skill ' + (i + 1), v, o.skill_max[i], 'B', nv => setTables(x => { x.classes[k].skill_max[i] = nv; }), wordName(t.class_names[11 + i]))));
      c.special.forEach((v, i) => f.append(...field(PT.SPECIAL_LABELS[i], v, o.special[i], 'H', nv => setTables(x => { x.classes[k].special[i] = nv; }))));
      f.append(...formRow(tx('spell classes'), bitsInput(c.spells, ['-'].concat(t.spell_words.slice(0, 7).map((n, i) => n ? wordName(n) : String(i + 1))), v => setTables(x => { x.classes[k].spells = v; }))));
      d.append(h('div', { class: 'box' }, f));
      const ex = h('div', { class: 'form' });
      for (let L = 0; L < 20; L++) ex.append(...field(tx('to level') + ' ' + (L + 1), c.exp[L], o.exp[L], 'I', nv => setTables(x => { x.classes[k].exp[L] = nv; })));
      d.append(h('details', { class: 'box', open: true }, h('summary', null, tx('Experience needed')), h('p', { class: 'hint' }, tx('The first value is also what joining the guild needs. Levels stop at 20.')), ex));
    } else if (s.sec === 'spells') {
      const x0 = t.spells[k], o = b.spells[k], nameIdx = 7 + k, cls = (k / 30 | 0) + 1;
      d.append(h('h3', null, tx('Spell') + ' ' + cls + '.' + String(k % 30 + 1).padStart(2, '0') + ': ' + wordName(t.spell_words[nameIdx]) + ' (' + wordName(t.spell_words[cls - 1]) + ')'),
        h('p', { class: 'hint' }, tx('Casting costs the SP and needs a use-magic roll; learning from a scroll needs the SLP and a read-magic roll (doc 04 §4).')));
      const f = h('div', { class: 'form' });
      f.append(...formRow(tx('Name'), wordInput(t.spell_words[nameIdx], b.spell_words[nameIdx], v => setTables(x => { x.spell_words[nameIdx] = v; }))));
      f.append(...formRow(tx('where it works'), bitsInput(x0[0], t.spell_words.slice(PT.SPELL_WORDS.areas, PT.SPELL_WORDS.areas + 5).map(wordName).concat(PT.SPELL_BYTE_BITS), v => setTables(x => { x.spells[k][0] = v; }))));
      f.append(...field('SP cost', x0[1], o[1], 'B', v => setTables(x => { x.spells[k][1] = v; })));
      f.append(...field('SLP to learn', x0[2], o[2], 'B', v => setTables(x => { x.spells[k][2] = v; })));
      f.append(...formRow(tx('target'), bitsInput(x0[3], t.spell_words.slice(PT.SPELL_WORDS.targets, PT.SPELL_WORDS.targets + 8).map((n, i) => (n ? wordName(n) : 'bit ' + i)), v => setTables(x => { x.spells[k][3] = v; }))));
      if (x0[0] !== o[0] || x0[3] !== o[3]) f.append(h('label'), h('div', { class: 'st' }, tx('original') + ': ' + o[0] + ' / ' + o[3]));
      d.append(h('div', { class: 'box' }, f), h('p', { class: 'hint' }, tx('The target byte is only shown by the game; no code of the development source reads it.')));
    } else if (s.sec === 'places') {
      const x0 = t.places[k], o = b.places[k], uses = placeUses().get(k + 1) || [], type = uses.length ? uses[0].type : null, kind = PT.PLACE_TYPES[type], labels = PT.PLACE_WORDS[kind] || [];
      d.append(h('h3', null, tx('Place') + ' ' + (k + 1) + ': ' + PT.placeName(x0)));
      d.append(h('p', null, uses.length ? [tx('Opened by') + ': ', uses.map((e, i) => [i ? ', ' : '', lnk(tx('map') + ' ' + e.map + ' ' + tx('event') + ' ' + e.ev, () => { st.map.nr = e.map; st.map.ev = e.ev; showTab('maps'); }), ' (' + tx(PT.PLACE_TYPES[e.type] || 'type ' + e.type) + ')'])] : tx('No map event opens this place.')));
      const f = h('div', { class: 'form' });
      f.append(...formRow(tx('Name'), h('input', { type: 'text', id: 'placeName', maxlength: 30, value: PT.placeName(x0), class: C.eq(x0.name, o.name) ? '' : 'ed', style: 'width:22em', onchange: e => tryEdit(() => setTables(x => { PT.setPlaceName(x.places[k], e.target.value); })) })));
      x0.data.forEach((v, i) => f.append(...field(labels[i] || tx('word') + ' ' + i, v, o.data[i], 'H', nv => setTables(x => { x.places[k].data[i] = nv; }), labels[i] ? null : tx('not read for this place type by the development code'))));
      d.append(h('div', { class: 'box' }, f));
      if (kind && /merchant$/.test(kind) && kind !== 'merchant' && kind !== 'food merchant') d.append(h('p', null, lnk(tx('show the transport target on the map'), () => { st.map.nr = x0.data[3]; st.map.cell = [x0.data[1], x0.data[2]]; showTab('maps'); })));
    } else if (s.sec === 'names') {
      const [label, key, first, count] = PT.NAME_GROUPS[k], f = h('div', { class: 'form' });
      d.append(h('h3', null, tx(label)));
      for (let i = first; i < first + count; i++) f.append(...formRow(String(i - first + (key === 'attr_names' ? 1 : 0)), wordInput(t[key][i], b[key][i], v => setTables(x => { x[key][i] = v; }))));
      d.append(h('div', { class: 'box' }, f));
    } else if (s.sec === 'messages') {
      const m = t.messages[k], bm = b.messages[k], mk = mm => F.buildText({ blocks: mm.blocks, pad: mm.pad, empty: new Uint8Array(4) });
      let used = '!'; try { used = PT.messageBytes(m, k).length; } catch (e) { /* shown as ! */ }
      d.append(h('h3', null, tx('Message table') + ' ' + (k + 1) + ' (CODE000' + (k + 1) + '.SYS): ' + tx(PT.MESSAGE_USES[k])),
        h('p', { class: 'hint' }, tx('UI texts of the program. Each table keeps its number of texts (the code asks for them by number) and may use at most the bytes it has now') + ': ' + used + ' / ' + m.capacity + ' bytes.'),
        h('div', { class: 'bar' }, tx('Preview width') + ' ', numInput(st.text.width, 'B', v => { st.text.width = Math.max(10, v); render(); }, { style: 'width:4em' })));
      d.append(textBlocks(mk(m), mk(bm), data => setTables(x => { x.messages[k].blocks = F.parseText(data).blocks; }), null, true));
    }
  }

  // ============================================================================================ dictionary
  function wordUses() {
    if (st.dict.uses) return st.dict.uses;
    const u = new Map(), add = (n, where) => { if (!u.has(n)) u.set(n, []); const a = u.get(n); if (a.length < 30 && a[a.length - 1] !== where) a.push(where); };
    for (const f of ['MAPTEXT.AMB', 'CODETXT.AMB']) for (let i = 1; i <= nSubs(f); i++) F.parseText(sub(f, i)).blocks.forEach((b, k) => b.forEach(n => add(n, f + ' #' + i + ' ' + tx('text') + ' ' + k)));
    for (let i = 1; i <= nSubs('CHARDATA.AMB'); i++) { const c = sub('CHARDATA.AMB', i); F.parseText(c.subarray(R.textOffset(c))).blocks.forEach((b, k) => b.forEach(n => add(n, 'CHARDATA #' + i + ' ' + tx('text') + ' ' + k))); for (let s = 1; s <= 21; s++) { const it = R.item(c, s); if (!R.itemEmpty(it)) add(C.u16(it, 38), 'CHARDATA #' + i + ' ' + tx('item')); } }
    for (const f of ['CHESTDAT.AMB', 'WARESDAT.AMB']) for (let i = 1; i <= nSubs(f); i++) R.itemList(sub(f, i)).forEach(it => { if (!R.itemEmpty(it)) add(C.u16(it, 38), f + ' #' + i); });
    return (st.dict.uses = u);
  }
  function renderDict() {
    const s = st.dict, w = words(), base = st.P.dict.words.length, l = $('l-dict'); l.textContent = '';
    const q = C.upper(s.q || '');
    const hits = []; for (let i = 0; i < w.length && hits.length < 400; i++) if (!q || w[i].includes(q) || String(i) === q) hits.push(i);
    l.append(h('input', { type: 'search', id: 'dictSearch', placeholder: tx('search'), value: s.q, style: 'width:95%', oninput: e => { s.q = e.target.value; render(); const x = $('dictSearch'); x.focus(); x.selectionStart = x.value.length; } }));
    l.append(listTable([{ t: '#', num: true }, { t: tx('Word') }], hits.map(i => ({ key: i, cells: [i, w[i]], ed: i >= base || E_.words(st.E)[i] !== st.P.dict.words[i] })), s.sel, k => { s.sel = k; render(); }));
    if (hits.length >= 400) l.append(h('p', { class: 'hint' }, tx('first 400 matches')));
    const d = $('d-dict'); d.textContent = '';
    d.append(h('h3', null, tx('Dictionary') + ': ' + w.length + ' ' + tx('words') + ' (' + st.P.dict.source + ')'),
      h('p', { class: 'hint' }, devDict() ? tx('Texts and item names store word numbers. Renaming a word changes every text that uses it; new words are appended, numbers never change.') : tx('The retail program has the dictionary packed inside; it is shown here but cannot be changed. Open the development game folder (with DICTIONA.GER/ENG) to edit it.')));
    if (devDict()) {
      const ni = h('input', { type: 'text', id: 'newWord', style: 'width:14em' });
      d.append(h('div', { class: 'bar' }, tx('New word') + ' ', ni, h('button', { onclick: () => tryEdit(() => { const v = C.upper(ni.value.trim()); if (!v || /\s/.test(v) || !C.canEncode(v)) throw new Error(tx('one word, Atari ST characters')); s.sel = E_.addWord(st.E, v); s.q = v; }) }, tx('Add'))));
    }
    if (s.sel !== null && s.sel < w.length) {
      const n = s.sel, uses = wordUses().get(n) || [];
      d.append(h('div', { class: 'box' }, h('h4', null, tx('Word') + ' ' + n + ': ' + w[n] + (n < base && w[n] !== st.P.dict.words[n] ? ' (' + tx('original') + ': ' + st.P.dict.words[n] + ')' : '')),
        devDict() ? h('div', { class: 'bar' }, tx('Rename') + ' ', h('input', { type: 'text', value: w[n], onchange: e => tryEdit(() => { const v = C.upper(e.target.value.trim()); if (!v || !C.canEncode(v)) throw new Error(tx('one word, Atari ST characters')); E_.renameWord(st.E, n, v); }) })) : null,
        h('p', null, tx('Used by') + ' (' + uses.length + (uses.length >= 30 ? '+' : '') + '): ' + (uses.join(', ') || '-'))));
    }
  }

  // ============================================================================================ graphics (view)
  function renderGfx() {
    const s = st.gfx, l = $('l-gfx'); l.textContent = '';
    const rows = [];
    for (let i = 1; i <= nSubs('ICON_DAT.AMB'); i++) { const set = iconSet(i); rows.push({ key: 'ICON_DAT.AMB#' + i, cells: ['ICON_DAT ' + i, set ? set.nFrames + ' ' + tx('frames') : '-'] }); }
    rows.push({ key: 'objects', cells: [tx('Item icons'), st.P.objects ? '128' : tx('not found')] });
    rows.push({ key: 'portraits', cells: [tx('Portraits'), ''] });
    if (nPics80()) rows.push({ key: 'pics80', cells: [tx('Event pictures'), nPics80()] });
    if (nSubs('COM_BACK.AMB')) rows.push({ key: 'comback', cells: [tx('Combat backgrounds'), nSubs('COM_BACK.AMB')] });
    for (let i = 1; i <= nSubs('MON_GFX.AMB'); i++) { const fr = monFrames(i); rows.push({ key: 'mongfx#' + i, cells: ['MON_GFX ' + i, (fr ? fr.length : 0) + ' ' + tx('frames') + ' · ' + monstersWithPic(i).map(charName).join(', ')] }); }
    l.append(listTable([{ t: tx('Graphics') }, { t: '' }], rows, s.set, k => { s.set = k; render(); }));
    const d = $('d-gfx'); d.textContent = '';
    d.append(h('div', { class: 'bar' }, tx('Zoom') + ' ', [1, 2, 3, 4].map(z => h('button', { class: s.scale === z ? 'on' : '', onclick: () => { s.scale = z; render(); } }, z + '×'))));
    const grid = h('div', { class: 'gfxgrid' });
    if (s.set.startsWith('ICON_DAT')) {
      const nr = +s.set.split('#')[1], set = iconSet(nr); if (!set) return;
      d.append(h('h3', null, 'ICON_DAT ' + nr + ': 250 ' + tx('icons') + ', ' + set.nFrames + ' ' + tx('frames')), h('div', { class: 'swatches' }, set.palette.map(c => h('span', { style: 'background:rgb(' + c + ')' }))));
      for (let n = 1; n <= 250; n++) { const px = F.iconImage(set, n); if (px) grid.append(h('figure', null, canvasOf(px, 16, 16, set.palette, false, s.scale), h('figcaption', null, n))); }
    } else if (s.set === 'pics80') {
      d.append(h('h3', null, 'PICS80: ' + nPics80() + ' ' + tx('pictures of 80×80 pixels, each with its own 16 colours')), h('p', { class: 'hint' }, tx('Event type 3 shows them; the program uses 12 (closed chest), 13 (door), 17 (riddle mouth) and 21 (opened chest) itself.')));
      const uses = {}; for (let nr = 1; nr <= nSubs('MAP_DATA.AMB'); nr++) { const m = F.parseMap(sub('MAP_DATA.AMB', nr)), used = new Set(m.layers.event); m.events.forEach((e, k) => { if (e.type === 3 && e.b1 && used.has(k + 1)) (uses[e.b1] = uses[e.b1] || []).push([nr, k + 1]); }); }
      const fixed = { 12: tx('closed chest'), 13: tx('door'), 17: tx('riddle mouth'), 21: tx('opened chest') };
      for (let n = 1; n <= nPics80(); n++) grid.append(h('figure', { class: s.pic === n ? 'sel' : '', onclick: () => { s.pic = n; render(); } }, pic80Canvas(n, Math.max(1, s.scale - 1)), h('figcaption', null, n + (fixed[n] ? ' ' + fixed[n] : '') + (uses[n] ? ' · ' + uses[n].length + '×' : ''))));
      d.append(grid);
      if (s.pic) d.append(h('div', { class: 'box', id: 'picUses' }, h('h4', null, tx('Picture') + ' ' + s.pic + ': ' + tx('events'), fixed[s.pic] ? ' + ' + fixed[s.pic] : ''),
        (uses[s.pic] || []).length ? (uses[s.pic] || []).map(([nr, ev], k) => [k ? ', ' : '', lnk(nr + ' ' + mapName(nr) + ' / ' + tx('event') + ' ' + ev, () => { st.map.nr = nr; st.map.ev = ev; st.map.cell = null; showTab('maps'); })]) : tx('none')));
      return;
    } else if (s.set === 'comback') {
      d.append(h('h3', null, 'COM_BACK: ' + tx('combat backgrounds') + ' (176×112)'), combatHint());
      for (let n = 1; n <= nSubs('COM_BACK.AMB'); n++) grid.append(h('figure', null, combatScene(null, n, Math.max(1, s.scale - 1)), h('figcaption', null, n)));
    } else if (s.set.startsWith('mongfx#')) {
      const pic = +s.set.split('#')[1], fr = monFrames(pic) || [];
      d.append(h('h3', null, 'MON_GFX ' + pic + ': ' + fr.length + ' ' + tx('frames')), combatHint(),
        h('p', null, tx('Monsters') + ': ', monstersWithPic(pic).map((c, k) => [k ? ', ' : '', lnk(c + ' ' + charName(c), () => { st.chr.nr = c; showTab('chars'); })])));
      ['back row (far)', 'middle row', 'front row (near)'].forEach((label, size) => {
        const row = h('div', { class: 'gfxgrid' }), f0 = F.monsterFrame(st.P.combat, fr, pic, size, 0), f1 = size < 2 ? F.monsterFrame(st.P.combat, fr, pic, size + 1, 0) : fr.length;
        for (let k = f0; k < f1; k++) row.append(h('figure', null, canvasOf(fr[k].px, fr[k].w, fr[k].h, combatPal(1), true, s.scale), h('figcaption', null, (k + 1) + ' · ' + fr[k].w + '×' + fr[k].h)));
        d.append(h('h4', null, tx(label)), row);
      });
      return;
    } else if (s.set === 'objects') {
      if (!st.P.objects) { d.append(h('p', { class: 'hint' }, tx('The item icons are linked into the program: open the disk images (AMBRSTAR.68K) or add OBJECTS.ICN.'))); return; }
      for (let n = 0; n < 128; n++) grid.append(h('figure', null, itemIcon(n, s.scale), h('figcaption', null, n)));
    } else {
      for (let i = 1; i <= nSubs('CHARDATA.AMB'); i++) { const c = sub('CHARDATA.AMB', i), pt = R.portrait(c); if (pt) grid.append(h('figure', { onclick: () => { st.chr.nr = i; showTab('chars'); } }, canvasOf(F.planar(pt, 0, 32, 34, 4), 32, 34, PORTRAIT_PAL, false, s.scale), h('figcaption', null, i + ' ' + R.charName(c)))); }
    }
    d.append(grid);
  }

  const monstersWithPic = pic => { const out = []; for (let i = 1; i <= nSubs('CHARDATA.AMB'); i++) { const c = sub('CHARDATA.AMB', i); if (R.isMonster(c) && c[62] === pic) out.push(i); } return out; };
  const combatHint = () => h('p', { class: 'hint' }, tx('The combat screen exists only in the retail program; the development build has no combat.') + ' ' +
    (st.P.combat ? tx('Colours and positions are those of AMBRSTAR.68K.') : tx('Open the disk images (AMBRSTAR.68K) for the colours and positions of the combat screen: shown in grey, positions approximate.')));

  // ============================================================================================ monster groups (MON_DATA)
  function renderMonsters() {
    const s = st.mon, l = $('l-monsters'); l.textContent = '';
    const d = $('d-monsters'); d.textContent = '';
    const n = nSubs('MON_DATA.AMB');
    if (!n) { d.append(h('p', { class: 'hint' }, tx('MON_DATA.AMB is missing: the monster groups are on disk 3 of the retail game.'))); return; }
    if (s.nr < 1 || s.nr > n) s.nr = 1;
    const uses = groupUses();
    const rows = []; for (let i = 1; i <= n; i++) rows.push({ key: i, cells: [i, groupLabel(i), (uses[i] || []).length || ''], ed: E_.isEdited(st.E, 'MON_DATA.AMB', i) });
    l.append(listTable([{ t: '#', num: true }, { t: tx('Monsters') }, { t: tx('Uses'), num: true }], rows, s.nr, k => { s.nr = k; s.back = null; render(); }));
    scrollSel(l);
    const g = group(s.nr), my = uses[s.nr] || [], back = s.back || (my[0] ? my[0].back : 1);
    const save = () => tryEdit(() => E_.setSub(st.E, 'MON_DATA.AMB', s.nr, F.buildGroup(g)));
    d.append(h('h3', null, tx('Monster group') + ' ' + s.nr + ': ' + groupLabel(s.nr)), combatHint());
    const bar = h('div', { class: 'bar' }, tx('Background') + ' ', h('select', { id: 'monBack', onchange: e => { s.back = +e.target.value; render(); } },
      Array.from({ length: nSubs('COM_BACK.AMB') }, (_, k) => h('option', { value: k + 1, selected: k + 1 === back ? true : null }, 'COM_BACK ' + (k + 1)))),
    ' ', tx('Zoom') + ' ', [2, 3, 4].map(z => h('button', { class: s.scale === z ? 'on' : '', onclick: () => { s.scale = z; render(); } }, z + '×')),
    E_.isEdited(st.E, 'MON_DATA.AMB', s.nr) ? h('button', { onclick: () => E_.revertSub(st.E, 'MON_DATA.AMB', s.nr) }, tx('Revert')) : null);
    d.append(bar, h('div', { id: 'monScene' }, combatScene(g, back, s.scale)));
    // the three types: type 1 stands in the front row, type 3 in the back row; bit 5 of a mask = column 1 (left)
    const monsters = []; for (let i = 1; i <= nSubs('CHARDATA.AMB'); i++) if (R.isMonster(sub('CHARDATA.AMB', i))) monsters.push(i);
    const tb = h('tbody');
    ['front row', 'middle row', 'back row'].forEach((label, k) => {
      const t = g.types[k], sel = h('select', { 'data-type': k, onchange: e => { g.types[k] = +e.target.value; save(); } }, h('option', { value: 0 }, '0 ' + tx('none')),
        monsters.concat(t && !monsters.includes(t) ? [t] : []).map(i => h('option', { value: i, selected: i === t ? true : null }, i + ' ' + charName(i))));
      const cols = Array.from({ length: F.COMBAT_COLUMNS }, (_, c) => h('td', null, h('input', { type: 'checkbox', 'data-col': k + ':' + c, checked: g.masks[k] & (0x20 >> c) ? true : null,
        onchange: e => { g.masks[k] = e.target.checked ? g.masks[k] | (0x20 >> c) : g.masks[k] & ~(0x20 >> c); save(); } })));
      const c = t && sub('CHARDATA.AMB', t);
      tb.append(h('tr', null, h('td', null, (k + 1) + ' · ' + tx(label)), h('td', null, sel, ' ', t ? lnk('→', () => { st.chr.nr = t; showTab('chars'); }) : null), cols,
        h('td', null, c && R.isMonster(c) ? monCanvas(c[62], 2 - k, 0, back, 1) : null)));
    });
    d.append(h('table', { class: 'list grouptab', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('Type')), h('th', null, tx('Monster')),
      Array.from({ length: F.COMBAT_COLUMNS }, (_, c) => h('th', null, String(c + 1))), h('th', null, ''))), tb));
    // where this group fights
    const ut = h('tbody');
    for (const u of my) ut.append(h('tr', null, h('td', null, lnk(u.map + ' ' + mapName(u.map), () => openMap(u.map, u.x >= 1 ? [u.x, u.y] : null))),
      h('td', null, u.what === 'event' ? tx('Encounter') + ' (' + tx('event') + ' ' + u.n + ')' : tx('monster person') + ' ' + u.n), h('td', null, u.x + ',' + u.y),
      h('td', null, lnk('COM_BACK ' + u.back, () => { s.back = u.back; render(); }))));
    d.append(h('h4', null, tx('Used by') + ' (' + my.length + ')'), my.length ? h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('Map')), h('th', null, tx('Kind')), h('th', null, tx('Position')), h('th', null, tx('Background')))), ut) : h('p', { class: 'hint' }, tx('none')));
  }

  // ============================================================================================ archives (raw sub-files)
  function hexDump(data, base, max) {
    const out = h('div', { class: 'hex' }), n = Math.min(data.length, max);
    for (let o = 0; o < n; o += 16) {
      const row = h('div', null, hex(o, 6) + '  ');
      for (let i = o; i < o + 16; i++) { if (i < n) row.append(base && (i >= base.length || base[i] !== data[i]) ? h('span', { class: 'chg' }, hex(data[i])) : hex(data[i])); else row.append('  '); row.append(' '); }
      row.append(' ' + Array.from(data.subarray(o, Math.min(o + 16, n)), b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''));
      out.append(row);
    }
    return out;
  }
  function renderArchives() {
    const a = st.arch, l = $('l-archives'); l.textContent = '';
    const names = Object.keys(st.P.amb).sort();
    l.append(listTable([{ t: tx('File') }, { t: '#', num: true }, { t: '' }], names.map(n => ({ key: n, cells: [n, nSubs(n), st.P.amb[n].packed ? tx('packed') : ''], ed: E_.editedSubs(st.E, n).length > 0 })), a.file, k => { a.file = k; a.nr = null; render(); }));
    const d = $('d-archives'); d.textContent = '';
    const x = st.P.amb[a.file]; if (!x) return;
    d.append(h('h3', null, a.file + ' – ' + (x.packed ? 'AMPC (' + tx('packed') + ')' : 'AMBR') + ', ' + x.subs.length + ' ' + tx('sub-files') + ', ' + x.size + ' bytes'),
      h('p', { class: 'hint' }, tx('Raw unpacked sub-file bytes. Import replaces a whole sub-file; the format tabs check what they edit, this one does not.')));
    const rt = h('tbody');
    x.subs.forEach((s0, k) => { const cur = sub(a.file, k + 1), ed = E_.isEdited(st.E, a.file, k + 1);
      rt.append(h('tr', { class: a.nr === k + 1 ? 'sel' : '', onclick: () => { a.nr = k + 1; render(); } }, h('td', { class: 'num' + (ed ? ' ed' : '') }, k + 1), h('td', { class: 'num' }, cur.length), h('td', { class: 'num' }, x.stored[k].length), h('td', { class: 'ed' }, ed ? tx('edited') : ''))); });
    d.append(h('div', { class: 'archrow' }, h('div', { class: 'archlist' }, h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', { class: 'num' }, '#'), h('th', { class: 'num' }, tx('Size')), h('th', { class: 'num' }, tx('stored')), h('th'))), rt)), a.nr ? archDetail(x, a) : h('div')));
  }
  function archDetail(x, a) {
    const cur = sub(a.file, a.nr), base = E_.baseSub(st.E, a.file, a.nr);
    const imp = h('input', { type: 'file', hidden: true, onchange: async ev => { const f = ev.target.files[0]; if (!f) return; ev.target.value = ''; const data = new Uint8Array(await f.arrayBuffer()); tryEdit(() => { E_.setSub(st.E, a.file, a.nr, data); status(tx('Sub-file imported') + ': ' + a.file + ' #' + a.nr, 'good'); }); } });
    return h('div', { class: 'archdetail' }, h('div', { class: 'bar' },
      h('button', { onclick: () => download(a.file.replace('.AMB', '') + '_' + a.nr + '.bin', cur) }, tx('Export (.bin)')),
      h('button', { onclick: () => imp.click() }, tx('Import (.bin)…')), imp,
      h('button', { disabled: E_.isEdited(st.E, a.file, a.nr) ? null : true, onclick: () => E_.revertSub(st.E, a.file, a.nr) }, tx('Revert'))),
      hexDump(cur, base, 4096), cur.length > 4096 ? h('p', { class: 'hint' }, tx('first 4096 bytes')) : null);
  }

  // ============================================================================================ problems / info
  function renderProblems() {
    const d = $('d-problems'); d.textContent = '';
    const list = B.problems(st.E).concat((st.P.collectProblems || []).map(m => ({ sev: 'warn', msg: m })), st.P.warnings.map(m => ({ sev: 'warn', msg: m })));
    const row = p => h('div', { class: 'pb ' + p.sev }, h('span', { class: 'sev' }, tx(p.sev === 'error' ? 'error' : p.sev === 'warn' ? 'warning' : 'quirk')), h('span', null, (p.file ? p.file + (p.nr ? ' #' + p.nr : '') + ': ' : '') + p.msg));
    d.append(h('h3', null, tx('Problems of the edits')));
    if (!list.length) d.append(h('p', { class: 'good' }, tx('No problems.'))); else list.forEach(p => d.append(row(p)));
    if (!st.quirks) st.quirks = B.quirks(st.P);
    d.append(h('h3', null, tx('Quirks of the original data') + ' (' + st.quirks.length + ')'), h('p', { class: 'hint' }, tx('Found in the unedited game files and kept as they are; the game lives with them.')));
    st.quirks.forEach(q => d.append(row(Object.assign({ sev: 'info' }, q))));
  }
  // ============================================================================================ music
  // the 19 songs: COSO modules + Jochen Hippel's replay routine inside the retail program (music.js); null without it
  function music() {
    if (cache.music === undefined) {
      const mu = st.P.program && M.fromProgram(st.P.program.data);
      cache.music = mu ? Object.assign(mu, { lens: mu.info.modules.map(m => M.songLength(mu.img, mu.info, m.nr)) }) : null;
    }
    return cache.music;
  }
  const TRAVEL = ['foot', 'horse', 'raft', 'ship', 'magic disc', 'eagle', 'superchicken (debug)'];
  const DIRECT_SONGS = [6, 13, 16, 17, 18, 19];      // Music(n) with a constant n in the program code
  const mmss = f => { const t = Math.round(f / M.RATE); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const songName = n => { const mu = music(); return mu && mu.info.modules[n - 1] ? mu.info.modules[n - 1].name : ''; };
  function musicLabel(m) {
    if (st.map.nr <= 64) return h('span', { class: 'hint' }, tx('wilderness: the travel mode chooses the song'));
    if (!m.music) return h('span', { class: 'hint' }, tx('silence'));
    const n = songName(m.music);
    return n ? h('a', { class: 'lnk', onclick: () => { st.music.nr = m.music; showTab('music'); } }, n) : h('span', { class: m.music > 19 ? 'bad' : 'hint' }, m.music > 19 ? tx('no such song') : '');
  }
  // playback: the replay and the synthesizer run live in a ScriptProcessor, so songs loop like in the game
  const audio = { ctx: null, node: null, gain: null, nr: 0, f: 0, timer: null };
  function stopMusic() {
    if (audio.node) { audio.node.onaudioprocess = null; audio.node.disconnect(); audio.node = null; }
    if (audio.timer) { clearInterval(audio.timer); audio.timer = null; }
    audio.nr = 0; audio.f = 0;
    const b = $('musicPlay'); if (b) b.textContent = '▶ ' + tx('Play');
  }
  function playMusic(nr) {
    stopMusic();
    const mu = music(); if (!mu) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { status(tx('This browser cannot play sound'), 'bad'); return; }
    if (!audio.ctx) audio.ctx = new Ctx();
    if (audio.ctx.resume) audio.ctx.resume();
    const sr = audio.ctx.sampleRate, p = M.Player(mu.img, mu.info), sy = M.Synth(sr), per = sr / M.RATE;
    try { p.start(nr); } catch (e) { status(String(e.message || e), 'bad'); return; }
    let f = 0, n = 0, next = 0;
    const node = audio.ctx.createScriptProcessor(4096, 0, 1), g = audio.ctx.createGain();
    g.gain.value = st.music.volume;
    node.onaudioprocess = e => {
      const out = e.outputBuffer.getChannelData(0);
      try {
        for (let i = 0; i < out.length;) {
          if (n >= next) { sy.frame(p.frame()); f++; next = Math.round(f * per); }
          const to = Math.min(out.length, i + (next - n)); sy.render(out, i, to); n += to - i; i = to;
        }
      } catch (err) { out.fill(0); status(String(err.message || err), 'bad'); setTimeout(stopMusic, 0); }
      audio.f = f;
    };
    node.connect(g); g.connect(audio.ctx.destination);
    Object.assign(audio, { node, gain: g, nr });
    const b = $('musicPlay'); if (b) b.textContent = '■ ' + tx('Stop');
    audio.timer = setInterval(() => { const t = $('musicTime'); if (t && audio.nr) { const L = music().lens[audio.nr - 1]; t.textContent = mmss(L ? audio.f % L : audio.f) + ' / ' + (L ? mmss(L) : '?'); } }, 250);
  }
  function renderMusic() {
    const s = st.music, l = $('l-music'), d = $('d-music'), mu = music();
    l.textContent = ''; d.textContent = '';
    if (!mu) { d.append(h('p', { class: 'hint' }, tx('The music is part of the retail program AMBRSTAR.68K: open the disk images (or add AMBRSTAR.68K). The development build has no music.'))); return; }
    const mods = mu.info.modules;
    if (s.nr > mods.length) s.nr = 1;
    const maps = {};
    for (let i = 65; i <= nSubs('MAP_DATA.AMB'); i++) { try { const m = F.parseMap(sub('MAP_DATA.AMB', i)); (maps[m.music] = maps[m.music] || []).push(i); } catch (e) { /* listed in Problems */ } }
    l.append(listTable([{ t: '#', num: true }, { t: tx('Name') }, { t: tx('Length'), num: true }, { t: tx('Maps'), num: true }],
      mods.map(m => ({ key: m.nr, cells: [m.nr, m.name, mu.lens[m.nr - 1] ? mmss(mu.lens[m.nr - 1]) : '?', (maps[m.nr] || []).length || ''] })), s.nr, k => { s.nr = k; render(); }));
    scrollSel(l);
    const m = mods[s.nr - 1], len = mu.lens[s.nr - 1], dup = mods.findIndex(o => o.offset === m.offset);
    d.append(h('h3', null, tx('Song') + ' ' + m.nr + ': ' + m.name));
    const playing = audio.nr === m.nr;
    d.append(h('div', { class: 'bar' },
      h('button', { id: 'musicPlay', onclick: () => { if (audio.nr === m.nr) stopMusic(); else playMusic(m.nr); } }, playing ? '■ ' + tx('Stop') : '▶ ' + tx('Play')),
      h('span', { id: 'musicTime', class: 'hint' }, playing ? '' : '0:00 / ' + (len ? mmss(len) : '?')),
      h('span', { class: 'sep' }), tx('Volume') + ' ',
      h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume, oninput: e => { s.volume = Number(e.target.value); if (audio.gain) audio.gain.gain.value = s.volume; } }),
      h('span', { class: 'sep' }),
      h('button', { id: 'musicWav', onclick: () => exportWav(m, len) }, tx('Export WAV')),
      h('button', { id: 'musicModule', onclick: () => download('song_' + String(m.nr).padStart(2, '0') + '_' + m.name.replace(/[^A-Z0-9]+/gi, '_') + '.coso', mu.img.slice(m.offset, m.offset + m.length)) }, tx('Export module'))));
    const where = [];
    (maps[m.nr] || []).forEach(n => where.push(h('a', { class: 'lnk', onclick: () => { st.map.nr = n; st.map.ev = null; st.map.cell = null; showTab('maps'); } }, n + ' ' + mapName(n))));
    M.TRAVEL_SONG.forEach((sn, mode) => { if (sn === m.nr && TRAVEL[mode]) where.push(h('span', null, tx('wilderness') + ', ' + tx(TRAVEL[mode]))); });
    if (DIRECT_SONGS.includes(m.nr)) where.push(h('span', null, tx('started directly by the program')));
    const f = h('div', { class: 'form' },
      h('label', null, tx('Length')), h('div', null, len ? mmss(len) + ' (' + len + ' ' + tx('frames at 50 Hz') + '), ' + tx('then it starts again') : '?'),
      h('label', null, tx('Module')), h('div', null, 'COSO, ' + m.length + ' ' + tx('bytes') + ' ' + tx('at') + ' $' + hex(m.offset + 28, 5) + ' ' + tx('in the unpacked AMBRSTAR.68K')),
      h('label', null, tx('Plays on')), h('div', { class: 'wherelist' }, where.length ? where.map((w, i) => [i ? ', ' : '', w]) : tx('nowhere')));
    d.append(f);
    if (dup !== m.nr - 1) d.append(h('p', { class: 'warn' }, tx('In this version the song list points at the module of song') + ' ' + (dup + 1) + ' (' + mods[dup].name + '): ' + tx('the game plays that one here (as in the original).')));
    d.append(h('p', { class: 'hint' }, tx('Replay: Jochen Hippel\'s COSO routine from the program, ported frame for frame (tools/test_music.js). Sound: YM2149 emulation of the Atari ST. Map music: maps 65 and up use the music byte of their header, wilderness maps the travel mode.')));
  }
  function exportWav(m, len) {
    const mu = music(), p = M.Player(mu.img, mu.info), frames = [];
    try { p.start(m.nr); for (let i = 0; i < (len || Math.round(120 * M.RATE)); i++) frames.push(p.frame()); } catch (e) { status(String(e.message || e), 'bad'); return; }
    download('song_' + String(m.nr).padStart(2, '0') + '_' + m.name.replace(/[^A-Z0-9]+/gi, '_') + '.wav', M.wav(M.synth(frames, 44100), 44100), 'audio/wav');
    status(tx('WAV written') + ': ' + m.name + ' (' + mmss(frames.length) + ')', 'good');
  }

  function renderInfo() {
    const d = $('d-info'); d.textContent = '';
    const id = st.id, P = st.P;
    d.append(h('h3', null, tx('Game files')),
      h('p', { class: id.known === id.total ? 'good' : 'warn' }, (id.variant ? D.VARIANTS[id.variant][0] : tx('unknown version')) + ' – ' + id.known + '/' + id.total + ' ' + tx('files known') + ', ' + tx('language') + ' ' + P.lang),
      h('p', null, tx('Dictionary') + ': ' + P.dict.source + ', ' + P.dict.words.length + ' ' + tx('words') + (P.program ? ' · ' + tx('program') + ' ' + P.program.crc + (P.program.known ? '' : ' (' + tx('unknown') + ')') : '')));
    const tb = h('tbody');
    for (const n of Object.keys(P.files).sort()) {
      const f = P.files[n], crc = C.crcHex(f.data), k = D.KNOWN[n], ok = k && k[crc];
      tb.append(h('tr', null, h('td', { class: 'mono' }, n), h('td', { class: 'num' }, f.data.length), h('td', { class: 'mono ' + (k ? (ok ? 'good' : 'warn') : '') }, crc), h('td', { class: 'hint' }, f.path)));
    }
    d.append(h('table', { class: 'list', style: 'width:auto' }, h('thead', null, h('tr', null, h('th', null, tx('File')), h('th', { class: 'num' }, tx('Size')), h('th', null, 'CRC32'), h('th', null, tx('from')))), tb));
    if (P.save && P.save.encrypted) d.append(h('p', { class: 'warn' }, tx('PARTYDAT.SAV is a saved game of the retail program (encrypted); it is written encrypted again.')));
    if (P.tables) d.append(h('p', null, tx('Game rules') + ': ' + P.program.name + ', ' + tx('offset') + ' 0x' + P.tables.offset.toString(16).toUpperCase() + ' (' + P.tables.places.length + ' ' + tx('places') + ')'));
    if (P.images && P.images.length) d.append(h('p', null, tx('Disk images') + ': ' + P.images.map(i => i.name + ' (' + C.stFree(i.data) + ' ' + tx('bytes free') + ')').join(', ')));
    d.append(h('h3', null, tx('Using the edits')), h('ul', null,
      h('li', null, tx('"Save changed files (ZIP)" gives only the files that changed. Copy them over the game files (keep a backup).')),
      h('li', null, tx('Opened from disk images: the ZIP also holds all three disks with your changes (folder disk_images), ready to play: start AMBRSTAR.PRG on disk 1. Saved games go onto disk 3.')),
      h('li', null, tx('Retail game installed on a hard disk: AMBRSTAR.68K goes into the AMBRSTAR folder, the other files into its AMBRFILE folder.')),
      h('li', null, tx('Development build: copy them into game/de/AMBRFILE (or game/en/AMBRFILE) and start run.cmd.')),
      h('li', null, tx('"Save project" stores only your edits (a small JSON file) and contains no game data.'))));
  }

  // ============================================================================================ header actions
  function saveZip() {
    let r;
    try { r = B.build(st.E); } catch (e) { status(String(e.message || e), 'bad'); return; }
    if (!r.ok) { status(tx('Build refused') + ': ' + r.problems.filter(p => p.sev === 'error').map(p => p.msg).join('; '), 'bad'); showTab('problems'); return; }
    if (!r.files.length) { status(tx('No edits: nothing to save.'), 'warn'); return; }
    const imgs = r.playDisks || [], notFit = (r.images || []).filter(i => i.error);
    download('amberstar_changed_files.zip', B.zip(r.files.concat(imgs.map(i => ({ name: 'disk_images/' + i.name, data: i.data })))), 'application/zip');
    status(tx('Saved') + ': ' + r.files.map(f => f.name).join(', ') + (imgs.length ? ' + ' + imgs.length + ' ' + tx('disk images') : '') + ' – ' + tx('copy these files over your game files (back them up first)') +
      (notFit.length ? ' – ' + tx('not written') + ': ' + notFit.map(i => i.name + ': ' + i.error).join('; ') : ''), notFit.length ? 'warn' : 'good');
    st.lastBuild = r;
  }
  function saveProject() {
    download('amberstar_project.json', JSON.stringify(E_.toProject(st.E), null, 1), 'application/json');
    st.savedSnap = snap(); status(tx('Saved') + ': amberstar_project.json', 'good');
  }
  async function openProject(file) {
    if (!st.E) { status(tx('Load the game files first'), 'warn'); return; }
    let json; try { json = JSON.parse(await file.text()); } catch (e) { status(String(e), 'bad'); return; }
    const r = E_.loadProject(st.E, json);
    if (!r.ok) { status(r.problems.join('; '), 'bad'); return; }
    st.savedSnap = snap(); status(tx('Project loaded') + (r.problems.length ? ' – ' + r.problems.join('; ') : ''), r.problems.length ? 'warn' : 'good');
  }

  function init() {
    I.applyStatic();
    document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
    $('btnLoad').onclick = () => $('dirpick').click();
    $('btnFiles').onclick = () => $('filepick').click();
    for (const id of ['dirpick', 'filepick']) $(id).onchange = ev => { if (ev.target.files.length) openEntries(fromFileList(ev.target.files)); ev.target.value = ''; };
    const w = $('welcome');
    $('welcomeFolder').onclick = () => $('dirpick').click();
    $('welcomeFiles').onclick = () => $('filepick').click();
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
      if (key3D(ev)) return;
      if (ev.ctrlKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); E_.undo(st.E); }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'y') { ev.preventDefault(); E_.redo(st.E); }
    });
    window.addEventListener('beforeunload', ev => { if (dirty()) { ev.preventDefault(); ev.returnValue = ''; } });
  }
  // ============================================================================================ world (world.js)
  function openMap(nr, cell, dir) {
    Object.assign(st.map, { nr, ev: null, cell: cell || null, from: null });
    if (dir !== null && dir !== undefined) st.map.dir = dir;
    showTab('maps');
  }
  const world = W.init({ h, tx, st, status, sub, nSubs, iconSet, icon, party, lnk, openMap,
    labPalette: m => { const g = lab3D(m); return g && g.palette.length ? g.palette : null; } });

  init();
  window.ASAPP = { st, openEntries, render, audio, music, world, showTab };
})();
