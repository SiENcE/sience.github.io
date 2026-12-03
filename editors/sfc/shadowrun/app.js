// Shadowrun editor: UI glue. Formats live in codec.js / rom.js / scene.js / rooms.js.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const R = window.SRR, S = window.SRS, I = window.SRI, L = window.SRL, V = window.SRV, N = window.SRN, E = window.SRE, B = window.SRB, W = window.SRW, T = window.SRT;
  const st = { rom: null, tiles: null, scene: null, idx: 101, room: null, zoom: 2, cache: new Map(), meta: [],
               loc: null, base: null, model: null, problems: [], hits: [], mark: null, sel: null, fname: '', scripts: null, scId: 0, scHist: [] };
  const LAYERS = ['things', 'names', 'exits', 'entrances', 'triggers', 'waypoints', 'solid', 'sight'];
  const COLORS = { things: '#ffd23c', exits: '#38e070', entrances: '#ff4fd8', triggers: '#ff9a30',
                   waypoints: '#3cc8ff', solid: 'rgba(255,80,80,.8)', sight: 'rgba(190,120,255,.85)' };

  function status(msg, cls) { const el = $('status'); el.textContent = msg; el.className = cls || ''; }
  const hex = (v, n) => '$' + v.toString(16).toUpperCase().padStart(n, '0');

  // ---- ROM loading
  function loadFile(file) {
    const fr = new FileReader();
    fr.onload = () => { st.fname = file.name; openRom(new Uint8Array(fr.result)); };
    fr.readAsArrayBuffer(file);
  }
  function openRom(bytes) {
    const id = R.identify(bytes);
    if (!id.ok) {
      $('welcomeErr').textContent = tx('This is not the supported ROM') + ': ' + id.problems.join('; ');
      $('welcome').hidden = false;
      return;
    }
    st.rom = id.rom;
    st.tiles = new S.MapTiles(st.rom);
    st.cache.clear();
    try { st.loc = L.parse(st.rom); } catch (e) { st.loc = null; status('rooms: ' + e.message, 'bad'); }
    st.base = st.loc; st.facts = null; st.problems = []; st.sel = null;
    st.model = st.loc ? new E.Model(st.base) : null;
    if (st.model) {
      st.model.onchange = onModelChange;
      st.model.extra = { get: () => (window.SRTab ? Object.fromEntries(window.SRTab.edits) : {}),
                         set: o => { if (window.SRTab) { window.SRTab.edits.clear(); for (const [k, v] of Object.entries(o || {})) window.SRTab.edits.set(+k, v); window.SRTab.show(); } } };
    }
    $('welcome').hidden = true;
    let msg = tx('ROM loaded') + ' (CRC32 ' + id.crc.toString(16).toUpperCase().padStart(8, '0') + ')';
    let cls = 'good';
    if (!id.known) { msg += ' – ' + tx('unknown revision (CRC differs), loaded anyway'); cls = 'warn'; }
    if (!id.checksumOk) { msg += ' – ' + tx('header checksum invalid'); cls = 'warn'; }
    status(msg, cls);
    $('romname').textContent = st.fname;
    buildList();
    showScene(st.idx);
    if (window.SRTab) window.SRTab.reset(st.rom);
    if (window.SRWorld) window.SRWorld.reset();
    if (window.SRMusic) window.SRMusic.reset(st.rom);
    if (window.SRTiles) window.SRTiles.reset(st.rom);
    if (window.SRSongView) window.SRSongView.reset(st.rom);
    updateEditUi(); scheduleProblems();
  }

  // ---- scene list
  function buildList() {
    st.meta = [];
    for (let i = 0; i < S.N_SCENES; i++) {
      const { stream, addr } = S.sceneStream(st.rom, i);
      const rooms = st.loc && st.loc.byScene.get(i) || [];
      st.meta.push({ i, addr, set: stream[2], len: stream.length, rooms: rooms.length });
    }
    const ss = $('sceneSel');
    ss.textContent = '';
    for (const m of st.meta) {
      const o = document.createElement('option');
      o.value = m.i; o.textContent = m.i + (m.rooms ? '' : ' ·');
      ss.appendChild(o);
    }
    renderList();
  }
  function renderList() {
    const f = $('filter').value.trim().toLowerCase();
    const tb = $('sceneList');
    tb.textContent = '';
    for (const m of st.meta) {
      const text = m.i + ' ' + hex(m.addr, 6) + ' ' + m.set;
      if (f && !text.toLowerCase().includes(f)) continue;
      const tr = document.createElement('tr');
      tr.dataset.i = m.i;
      if (m.i === st.idx) tr.className = 'sel';
      for (const v of [m.i, hex(m.addr, 6), m.set, m.rooms, m.len + ' B']) {
        const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      }
      tr.onclick = () => showScene(m.i);
      tb.appendChild(tr);
    }
  }

  // ---- scene view
  function getScene(i) {
    if (!st.cache.has(i)) {
      const t0 = performance.now();
      const sc = new S.Scene(st.rom, i, st.tiles);
      sc.pixels = sc.rgba(sc.render());
      sc.ms = performance.now() - t0;
      st.cache.set(i, sc);
    }
    return st.cache.get(i);
  }
  // Show scene i; room = a room record address using it (default: the first one).
  function showScene(i, room, mark) {
    st.idx = i;
    if (window.SRWorld && st.worldOn) setWorld(false);
    $('sceneSel').value = i;
    let sc;
    try { sc = getScene(i); } catch (e) { status(tx('scene') + ' ' + i + ': ' + e.message, 'bad'); return; }
    st.scene = sc;
    const rooms = st.loc && st.loc.byScene.get(i) || [];
    st.room = rooms.find(r => r.addr === room) || rooms[0] || null;
    st.mark = mark || null;
    st.sel = null; st.tileHi = null;
    if (window.SRTiles) window.SRTiles.sceneChanged();
    const sel = $('roomSel');
    sel.textContent = '';
    for (const r of rooms) {
      const o = document.createElement('option');
      o.value = r.addr;
      o.textContent = tx('room') + ' ' + hex(r.addr, 6) + ' (' + tx('entrances') + ' ' + r.entrances.join(', ') + ')';
      sel.appendChild(o);
    }
    if (!rooms.length) { const o = document.createElement('option'); o.textContent = tx('no room uses this scene'); sel.appendChild(o); }
    if (st.room) sel.value = st.room.addr;
    const cv = $('view');
    cv.width = S.WIDTH; cv.height = S.HEIGHT;
    cv.getContext('2d').putImageData(new ImageData(sc.pixels, S.WIDTH, S.HEIGHT), 0, 0);
    applyZoom();
    document.querySelectorAll('#sceneList tr').forEach(tr => {
      const on = +tr.dataset.i === i;
      tr.classList.toggle('sel', on);
      if (on) tr.scrollIntoView({ block: 'nearest' });
    });
    showInfo(sc);
    showRoom();
    if (mark && mark.pos) scrollToMap(mark.pos);
  }
  function applyZoom() {
    const z = st.zoom, w = S.WIDTH * z, h = S.HEIGHT * z;
    for (const id of ['view', 'ov']) { const c = $(id); c.style.width = w + 'px'; c.style.height = h + 'px'; }
    $('zoom').value = String(z);
    drawOverlay();
  }
  function scrollToMap([x, y]) {
    const wrap = $('mapwrap');
    wrap.scrollLeft = x * st.zoom - wrap.clientWidth / 2;
    wrap.scrollTop = y * st.zoom - wrap.clientHeight / 2;
  }

  // ---- overlay
  const on = k => $('ly-' + k).checked;
  function boxPoly(b) {
    const [x0, y0, z0, x1, y1] = b;
    return [L.mapPos(x0, y0, z0), L.mapPos(x1, y0, z0), L.mapPos(x1, y1, z0), L.mapPos(x0, y1, z0)];
  }
  function thingName(t) {
    const rec = st.loc.things[t.thing], ty = rec && st.loc.types[rec.type];
    return ty && ty.name ? ty.name : (tx('type') + ' ' + (rec ? rec.type : '?'));
  }
  // ---- grids. The game's floor cells are squares turned by 45 degrees in room space: centres at multiples of 16 on the floor
  // (z = 64), cell edges along x = 16k + 8 and y = 16k + 8 (verified on the morgue: the diagonal edge cuts of the floor shapes lie
  // there; on screen a cell is a 32x16 rectangle of 4x2 tiles at (32c, 16r)). Iso grid lines follow the room axes (slope 1:2).
  const gridZ = () => +$('gridZ').value || 0;
  // screen point of a floor point -> room x, y (inverse of L.mapPos at height z)
  function floorXY(px, py, zf) {
    const s = 2 * (768 - zf - py), d = px - 384;
    return [(s - d) / 2, (s + d) / 2];
  }
  function drawGrid(g, z, cv) {
    const type = $('gridType').value, W = S.WIDTH, H = S.HEIGHT;
    const line = (x0, y0, x1, y1, strong) => {
      g.strokeStyle = strong ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.13)';
      g.beginPath(); g.moveTo(x0 * z + .5, y0 * z + .5); g.lineTo(x1 * z + .5, y1 * z + .5); g.stroke();
    };
    g.lineWidth = 1;
    if (type === 'tile8') {
      for (let x = 0; x <= W; x += 8) line(x, 0, x, H, x % 32 === 0);
      for (let y = 0; y <= H; y += 8) line(0, y, W, y, y % 32 === 0);
    } else if (type === 'cell') {
      for (let x = 0; x <= W; x += 32) line(x, 0, x, H, x % 128 === 0);
      for (let y = 0; y <= H; y += 16) line(0, y, W, y, y % 64 === 0);
    } else {
      const step = type === 'iso32' ? 32 : 16, off = step / 2, zf = gridZ(), lo = -64, hi = 1100;
      for (let k = Math.floor((lo - off) / step); off + step * k <= hi; k++) {
        const v = off + step * k, strong = ((v - off) / step) % 4 === 0;
        let a = L.mapPos(v, lo, zf), b = L.mapPos(v, hi, zf);
        line(a[0], a[1], b[0], b[1], strong);
        a = L.mapPos(lo, v, zf); b = L.mapPos(hi, v, zf);
        line(a[0], a[1], b[0], b[1], strong);
      }
      // the iso cell under the mouse
      if (st.hoverPx) {
        const [x, y] = floorXY(st.hoverPx[0], st.hoverPx[1], zf), kx = Math.floor((x - off) / step), ky = Math.floor((y - off) / step);
        const x0 = off + step * kx, y0 = off + step * ky;
        const c = [L.mapPos(x0, y0, zf), L.mapPos(x0 + step, y0, zf), L.mapPos(x0 + step, y0 + step, zf), L.mapPos(x0, y0 + step, zf)];
        g.beginPath(); c.forEach(([px, py], i) => (i ? g.lineTo(px * z, py * z) : g.moveTo(px * z, py * z))); g.closePath();
        g.fillStyle = 'rgba(255,230,60,.22)'; g.fill(); g.strokeStyle = 'rgba(255,230,60,.9)'; g.stroke();
      }
    }
  }

  function drawOverlay() {
    const cv = $('ov'), z = st.zoom;
    cv.width = S.WIDTH * z; cv.height = S.HEIGHT * z;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    st.hits = [];
    if ($('ly-grid').checked) drawGrid(g, z, cv);
    if (st.tileHi !== null && st.tileHi !== undefined && window.SRTiles && window.SRTiles.stats) {
      const u = window.SRTiles.stats.get(st.tileHi);
      g.fillStyle = 'rgba(255,230,60,.45)';
      if (u) for (const [cx, cy] of u.cells) g.fillRect(cx * 8 * z, cy * 8 * z, 8 * z, 8 * z);
    }
    const r = st.room;
    if (!r) return;
    g.lineWidth = Math.max(1, z / 2);
    g.font = (10 + z) + 'px system-ui, sans-serif';
    const poly = (pts, color, fill) => {
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x * z, y * z) : g.moveTo(x * z, y * z)));
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      g.strokeStyle = color; g.stroke();
    };
    const label = (s, x, y, color) => {
      g.fillStyle = 'rgba(0,0,0,.65)';
      const w = g.measureText(s).width;
      g.fillRect(x * z + 5, y * z - 8 - z, w + 4, 12 + z);
      g.fillStyle = color; g.fillText(s, x * z + 7, y * z + 2);
    };
    const lowHits = [];
    if (on('solid')) r.solid.forEach((b, k) => { const p = boxPoly(b); poly(p, COLORS.solid); lowHits.push({ kind: 'solid', k, poly: p, text: tx('solid box') + ' ' + k + ' (' + b.join(' ') + ')' }); });
    if (on('sight')) r.sight_blockers.forEach((b, k) => { const p = boxPoly(b); poly(p, COLORS.sight); lowHits.push({ kind: 'sight', k, poly: p, text: tx('sight blocker') + ' ' + k + ' (' + b.join(' ') + ')' }); });
    if (on('triggers')) r.triggers.forEach((t, k) => {
      const p = boxPoly(t.box);
      poly(p, COLORS.triggers, 'rgba(255,154,48,.18)');
      st.hits.push({ kind: 'trigger', k, poly: p, text: tx('trigger') + ' → ' + tx('script') + ' ' + t.script });
    });
    if (on('exits')) r.exits.forEach((e, k) => {
      const p = boxPoly(e.box);
      poly(p, COLORS.exits, 'rgba(56,224,112,.22)');
      const tgt = st.loc.entrances[e.entrance], tr = tgt && st.loc.rooms.get(tgt.room);
      const s = tx('exit') + ' → ' + e.entrance + (tr ? ' (' + tx('scene') + ' ' + tr.scene + ')' : ' (' + tx('unused entrance') + ')');
      label(s, p[0][0], p[0][1], COLORS.exits);
      st.hits.push({ kind: 'exit', k, poly: p, text: s, go: tr ? { scene: tr.scene, room: tr.addr, entrance: e.entrance } : null });
    });
    if (on('waypoints')) r.waypoints.forEach((w, k) => {
      const [x, y] = L.mapPos(w[0], w[1], w[2]);
      g.fillStyle = COLORS.waypoints; g.fillRect(x * z - 2, y * z - 2, 5, 5);
      st.hits.push({ kind: 'waypoint', k, pt: [x, y], text: tx('waypoint') + ' ' + k + ' (' + w.join(', ') + ')' });
    });
    if (on('entrances')) for (const i of r.entrances) {
      const e = st.loc.entrances[i], [x, y] = L.mapPos(e.x, e.y, e.z);
      const marked = st.mark && st.mark.entrance === i;
      g.strokeStyle = COLORS.entrances; g.lineWidth = marked ? 3 : Math.max(1, z / 2);
      g.strokeRect(x * z - 5, y * z - 5, 11, 11);
      g.lineWidth = Math.max(1, z / 2);
      label('E' + i, x, y, COLORS.entrances);
      st.hits.push({ kind: 'entrance', k: i, pt: [x, y], text: tx('entrance') + ' ' + i + ' (' + e.x + ', ' + e.y + ', ' + e.z + '), ' + tx('facing') + ' ' + L.FACING[e.facing] });
    }
    if (on('things')) r.things.forEach((t, k) => {
      const [x, y] = L.mapPos(t.x, t.y, t.z);
      g.strokeStyle = COLORS.things;
      g.beginPath(); g.arc(x * z, y * z, 4, 0, 2 * Math.PI); g.stroke();
      const name = thingName(t);
      if (on('names')) label(name, x, y, COLORS.things);
      st.hits.push({ kind: 'thing', k, pt: [x, y], text: name + ' (' + tx('thing') + ' ' + t.thing + ', ' + t.x + ', ' + t.y + ', ' + t.z + ')' });
    });
    st.hits.push(...lowHits);
    const sh = st.sel && st.hits.find(h => h.kind === st.sel.kind && h.k === st.sel.k);
    if (sh) {
      g.lineWidth = 2;
      if (sh.poly) poly(sh.poly, '#fff');
      else { g.strokeStyle = '#fff'; g.strokeRect(sh.pt[0] * z - 9, sh.pt[1] * z - 9, 19, 19); }
    }
  }
  function inPoly([px, py], pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function hitAt(ev) {
    const rect = $('ov').getBoundingClientRect();
    const p = [(ev.clientX - rect.left) / st.zoom, (ev.clientY - rect.top) / st.zoom];
    let best = null, bd = 6;
    for (const h of st.hits) {
      if (h.pt) { const d = Math.hypot(h.pt[0] - p[0], h.pt[1] - p[1]); if (d < bd) { bd = d; best = h; } }
    }
    return best || st.hits.find(h => h.poly && inPoly(p, h.poly)) || null;
  }
  function gotoExit(go) {
    const tgt = st.loc.entrances[go.entrance];
    showScene(go.scene, go.room, { entrance: go.entrance, pos: L.mapPos(tgt.x, tgt.y, tgt.z) });
    status(tx('went through the exit to entrance') + ' ' + go.entrance + ', ' + tx('scene') + ' ' + go.scene);
  }

  // ---- side panels
  function showInfo(sc) {
    const b = sc.b, dl = $('info');
    dl.textContent = '';
    const rows = [
      [tx('scene'), sc.idx], ['ROM', hex(sc.addr, 6)], [tx('stream'), sc.stream.length + ' ' + tx('bytes')],
      [tx('shape set'), b.setIdx], [tx('pieces'), b.npieces], [tx('objects'), b.nA + ' + ' + b.nB],
      [tx('palettes'), b.palSlots.join(', ')], [tx('composite tiles'), sc.tiles.size + ' / 1024'],
      [tx('warnings'), b.warnings.length ? b.warnings.join('; ') : tx('none')],
      [tx('rendered in'), sc.ms.toFixed(0) + ' ms'],
    ];
    fillDl(dl, rows);
    const pc = $('palette').getContext('2d');
    sc.cgram.forEach((c, i) => {
      const [r, g, bl] = S.bgr555(c);
      pc.fillStyle = `rgb(${r},${g},${bl})`;
      pc.fillRect((i % 16) * 16, Math.floor(i / 16) * 16, 16, 16);
    });
  }
  function fillDl(dl, rows) {
    for (const [k, v] of rows) {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    }
  }
  function table(parent, head, rows, onRow) {
    const t = document.createElement('table'), th = document.createElement('thead'), tb = document.createElement('tbody');
    const hr = document.createElement('tr');
    for (const h of head) { const c = document.createElement('th'); c.textContent = h; hr.appendChild(c); }
    th.appendChild(hr);
    rows.forEach((r, k) => {
      const tr = document.createElement('tr');
      for (const v of r) {
        const c = document.createElement('td');
        if (v && typeof v === 'object') {
          const a = document.createElement('a'); a.className = 'lnk'; a.textContent = v.text;
          a.onclick = ev => { ev.stopPropagation(); v.click(); };
          c.appendChild(a);
        } else c.textContent = v;
        tr.appendChild(c);
      }
      if (onRow) tr.onclick = () => onRow(k);
      tb.appendChild(tr);
    });
    t.append(th, tb);
    parent.appendChild(t);
  }
  function h4(parent, s) { const h = document.createElement('h4'); h.textContent = s; parent.appendChild(h); }
  function showRoom() {
    const p = $('roomInfo');
    p.textContent = '';
    const r = st.room;
    if (!r) { p.textContent = tx('no room uses this scene'); drawOverlay(); return; }
    const dl = document.createElement('dl');
    fillDl(dl, [[tx('room'), hex(r.addr, 6)], [tx('camera bounds'), r.camera.length ? r.camera.join(', ') : tx('none')]]);
    p.appendChild(dl);
    const R0 = r.addr;
    numFld(p, tx('scene'), r.scene, (m, v) => { m.room(R0).scene = v; }, 'r:scene', '0-164');
    selFld(p, tx('music'), [[255, tx('keep the current song')]].concat(Array.from({ length: 12 }, (_, i) => [i + 1, tx('song') + ' ' + (i + 1)])), r.music, (m, v) => { m.room(R0).music = v; }, 'r:music');
    if (r.music !== 0xFF && window.SRMusic) {
      const pb = document.createElement('button');
      pb.textContent = '▶ ' + tx('play song') + ' ' + r.music;
      pb.onclick = () => window.SRMusic.playSong(r.music);
      p.appendChild(pb);
    }
    if (st.model) {
      const free = E.budget(st.base, st.loc), bk = R0 >>> 16 === 0x99 ? 0x99 : 0x9A;
      const bd = document.createElement('div'); bd.className = 'hint' + (free[bk] < 0 ? ' bad' : '');
      bd.textContent = tx('room record space') + ' ' + hex(bk, 2) + ': ' + (free[bk] >= 0 ? free[bk] + ' ' + tx('bytes free') : -free[bk] + ' ' + tx('bytes too many (delete something in this bank)'));
      bd.title = tx('The room records fill banks $99/$9A completely; adding an item needs bytes that another deletion freed in the same bank. The builder repacks the records.');
      p.appendChild(bd);
      const add = document.createElement('div'); add.className = 'acts';
      for (const [k, lbl] of [['exit', '+ ' + tx('exit')], ['trigger', '+ ' + tx('trigger')], ['waypoint', '+ ' + tx('waypoint')], ['solid', '+ ' + tx('solid box')], ['sight', '+ ' + tx('sight blocker')]]) {
        const b = document.createElement('button'); b.textContent = lbl; b.onclick = () => addItem(k); add.appendChild(b);
      }
      const un = unplacedThings(), us = document.createElement('select');
      us.innerHTML = '<option value="">+ ' + tx('thing') + '…</option>' + un.map(t => '<option value="' + t.thing + '">#' + t.thing + ' ' + (st.loc.types[t.type] && st.loc.types[t.type].name || tx('type') + ' ' + t.type) + ' (' + tx('script') + ' ' + t.script + ')</option>').join('');
      us.title = tx('Things that no room places (carried by someone, or created by scripts). A thing can only exist once.');
      us.onchange = () => { if (us.value) addItem('thing', +us.value); };
      add.appendChild(us);
      p.appendChild(add);
    }
    h4(p, tx('Entrances') + ' (' + r.entrances.length + ')');
    table(p, ['#', 'x', 'y', 'z', tx('facing')], r.entrances.map(i => {
      const e = st.loc.entrances[i]; return [i, e.x, e.y, e.z, L.FACING[e.facing]];
    }), k => { const e = st.loc.entrances[r.entrances[k]]; select('entrance', r.entrances[k]); scrollToMap(L.mapPos(e.x, e.y, e.z)); });
    h4(p, tx('Exits') + ' (' + r.exits.length + ')');
    table(p, [tx('entrance'), tx('scene'), tx('box')], r.exits.map(e => {
      const t = st.loc.entrances[e.entrance], tr = t && st.loc.rooms.get(t.room);
      return [e.entrance, tr ? tr.scene : '–', e.box.join(' ')];
    }), k => { select('exit', k); scrollToMap(L.mapPos(r.exits[k].box[0], r.exits[k].box[1], r.exits[k].box[2])); });
    if (r.triggers.length) {
      h4(p, tx('Triggers') + ' (' + r.triggers.length + ')');
      table(p, [tx('script'), tx('box')], r.triggers.map(t => [scriptLink(t.script), t.box.join(' ')]), k => select('trigger', k));
    }
    if (r.waypoints.length) {
      h4(p, tx('Waypoints') + ' (' + r.waypoints.length + ')');
      table(p, ['#', 'x', 'y', 'z'], r.waypoints.map((w, k) => [k, w[0], w[1], w[2]]), k => { select('waypoint', k); scrollToMap(L.mapPos(...r.waypoints[k])); });
    }
    if (r.solid.length || r.sight_blockers.length) {
      h4(p, tx('Boxes') + ' (' + tx('solid box') + ' ' + r.solid.length + ', ' + tx('sight blocker') + ' ' + r.sight_blockers.length + ')');
      table(p, [tx('type'), tx('box')], r.solid.map(b => [tx('solid box'), b.join(' ')]).concat(r.sight_blockers.map(b => [tx('sight blocker'), b.join(' ')])),
        k => { const sk = k < r.solid.length ? 'solid' : 'sight', kk = k < r.solid.length ? k : k - r.solid.length, b = (sk === 'solid' ? r.solid : r.sight_blockers)[kk]; $('ly-' + sk).checked = true; select(sk, kk); scrollToMap(L.mapPos(b[0], b[1], b[2])); });
    }
    h4(p, tx('Things') + ' (' + r.things.length + ')');
    table(p, ['#', tx('name'), 'x', 'y', 'z', tx('script')], r.things.map(t => [t.thing, thingName(t), t.x, t.y, t.z, scriptLink(st.loc.things[t.thing].script)]),
          k => { const t = r.things[k]; select('thing', k); scrollToMap(L.mapPos(t.x, t.y, t.z)); });
    showProps();
    drawOverlay();
  }

  // ---- editing: every change is one undoable step of the edit model (editor/edits.js); the builder checks it on save
  const edit = (label, fn, key) => { if (st.model) st.model.commit(label, fn, key ? { coalesce: key } : undefined); };
  function numFld(parent, label, value, set, key, hint) {
    const d = document.createElement('div'); d.className = 'fld';
    const l = document.createElement('label'); l.textContent = label;
    const inp = document.createElement('input'); inp.type = 'number'; inp.value = value; inp.step = 1; inp.className = 'num';
    if (hint) inp.title = hint;
    inp.onchange = () => {
      const v = parseInt(inp.value, 10);
      if (!Number.isFinite(v)) { inp.value = value; return; }
      if (v !== value) edit(tx('edit') + ' ' + label, m => set(m, v), key);
    };
    d.append(l, inp); parent.appendChild(d);
    return inp;
  }
  function boxFld(parent, box, set, key) {
    const d = document.createElement('div'); d.className = 'boxfld';
    ['x0', 'y0', 'z0', 'x1', 'y1', 'z1'].forEach((n, i) => {
      const w = document.createElement('label'); w.textContent = n + ' ';
      const inp = document.createElement('input'); inp.type = 'number'; inp.value = box[i]; inp.className = 'num';
      inp.onchange = () => { const v = parseInt(inp.value, 10); if (!Number.isFinite(v)) { inp.value = box[i]; return; } if (v !== box[i]) edit(tx('edit') + ' ' + n, m => set(m, i, v), key + ':' + i); };
      w.appendChild(inp); d.appendChild(w);
    });
    parent.appendChild(d);
  }
  function selFld(parent, label, options, value, set, key) {
    const d = document.createElement('div'); d.className = 'fld';
    const l = document.createElement('label'); l.textContent = label;
    const sl = document.createElement('select');
    for (const [v, t] of options) { const o = document.createElement('option'); o.value = v; o.textContent = t; sl.appendChild(o); }
    sl.value = value;
    sl.onchange = () => { const v = +sl.value; if (v !== value) edit(tx('edit') + ' ' + label, m => set(m, v), key); };
    d.append(l, sl); parent.appendChild(d);
  }
  // centre of the visible map as a floor point (room x, y at z = 64) for new items
  function viewCenter() {
    const o = $('ov').getBoundingClientRect(), w = $('mapwrap').getBoundingClientRect();
    const px = Math.max(0, Math.min(S.WIDTH, (w.left + w.width / 2 - o.left) / st.zoom)), py = Math.max(0, Math.min(S.HEIGHT, (w.top + w.height / 2 - o.top) / st.zoom));
    const [x, y] = floorXY(px, py, 64);
    return [Math.max(16, Math.min(2030, Math.round(x))), Math.max(16, Math.min(2030, Math.round(y)))];
  }
  const LISTS = { exit: 'exits', trigger: 'triggers', waypoint: 'waypoints', solid: 'solid', sight: 'sight_blockers', thing: 'things' };
  function addItem(kind, thingId) {
    const r = st.room; if (!r) return;
    const [x, y] = viewCenter(), box = () => [x - 8, y - 8, 64, x + 8, y + 8, 112];
    let idx = -1;
    edit(tx('add') + ' ' + tx(kind), m => {
      const rec = m.room(r.addr), list = rec[LISTS[kind]];
      if (kind === 'exit') list.push({ box: box(), entrance: r.entrances.length ? r.entrances[0] : 0 });
      else if (kind === 'trigger') list.push({ box: box(), script: 0 });
      else if (kind === 'waypoint') list.push([x, y, 64]);
      else if (kind === 'thing') list.push({ x, y, z: 64, type_off: thingId * 7, thing: thingId });
      else list.push(box());
      idx = list.length - 1;
    });
    if (idx >= 0) { select(kind, idx); scrollToMap(L.mapPos(x, y, 64)); }
  }
  function deleteSel() {
    const sel = st.sel, r = st.room;
    if (!sel || !r || !LISTS[sel.kind]) return false;
    const was = sel.kind === 'thing' ? r.things[sel.k].thing : -1;
    edit(tx('delete') + ' ' + tx(sel.kind), m => { m.room(r.addr)[LISTS[sel.kind]].splice(sel.k, 1); });
    select(null);
    if (was >= 0) status(tx('thing removed from the room; scripts that refer to it keep working but may wait for it (see Help)'), 'warn');
    return true;
  }
  const unplacedThings = () => {
    const used = new Set(); for (const rm of st.loc.rooms.values()) for (const t of rm.things) used.add(t.thing);
    return st.loc.things.filter(t => !used.has(t.thing));
  };

  // ---- properties of the selected item (right panel, like the Sylvan Tale editor)
  function select(kind, k) {
    st.sel = kind ? { kind, k } : null;
    showProps();
    drawOverlay();
  }
  function fld(parent, label, value) {
    const d = document.createElement('div'); d.className = 'fld';
    const l = document.createElement('label'); l.textContent = label;
    const v = document.createElement('span'); v.className = 'v';
    if (value && typeof value === 'object') { const a = document.createElement('a'); a.className = 'lnk'; a.textContent = value.text; a.onclick = value.click; v.appendChild(a); }
    else v.textContent = value;
    d.append(l, v); parent.appendChild(d);
  }
  function showProps() {
    const p = $('props');
    p.textContent = '';
    const r = st.room, sel = st.sel;
    if (!r || !sel || !LISTS[sel.kind] && sel.kind !== 'entrance') {
      const h = document.createElement('div'); h.className = 'hint';
      h.textContent = tx('Click an object, exit, entrance or trigger on the map (or in the lists below) to see its properties. Drag it to move it; every change can be undone.');
      p.appendChild(h);
      return;
    }
    const box = document.createElement('div'); box.className = 'props';
    const h = document.createElement('h4'); box.appendChild(h);
    const acts = document.createElement('div'); acts.className = 'acts';
    const btn = (label, fn, cls) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; if (cls) b.className = cls; acts.appendChild(b); };
    const xyz = (x, y, z) => x + ', ' + y + ', ' + z;
    const R0 = r.addr, k = sel.k;
    const key = f => 'p:' + sel.kind + ':' + k + ':' + f;
    if (sel.kind === 'thing') {
      const t = r.things[k], tr = st.loc.things[t.thing], ty = st.loc.types[tr.type];
      h.textContent = thingName(t);
      fld(box, tx('thing'), '#' + t.thing);
      selFld(box, tx('type'), st.loc.types.map(x => [x.type, x.type + (x.name ? ' ' + x.name : '')]), tr.type, (m, v) => { m.thing(t.thing).type = v; }, key('type'));
      numFld(box, 'x', t.x, (m, v) => { m.room(R0).things[k].x = v; }, key('x'));
      numFld(box, 'y', t.y, (m, v) => { m.room(R0).things[k].y = v; }, key('y'));
      numFld(box, 'z', t.z, (m, v) => { m.room(R0).things[k].z = v; }, key('z'), tx('height, the floor is 64'));
      numFld(box, tx('script'), tr.script, (m, v) => { m.thing(t.thing).script = v; }, key('script'), '0-936');
      fld(box, tx('open script'), scriptLink(tr.script));
      fld(box, tx('initial state'), hex(tr.state, 4) + ', b0 ' + hex(tr.b0, 2) + ' (' + tx('read-only') + ')'); fld(box, tx('record'), hex(0x8D929D + 7 * t.thing, 6));
      btn(tx('Delete'), deleteSel, 'danger');
    } else if (sel.kind === 'exit') {
      const e = r.exits[k], tgt = st.loc.entrances[e.entrance], tr = tgt && st.loc.rooms.get(tgt.room);
      h.textContent = tx('Exit') + ' ' + k;
      boxFld(box, e.box, (m, i, v) => { m.room(R0).exits[k].box[i] = v; }, key('box'));
      numFld(box, tx('target entrance'), e.entrance, (m, v) => { m.room(R0).exits[k].entrance = v; }, key('entrance'), '0-497');
      fld(box, '', tgt ? xyz(tgt.x, tgt.y, tgt.z) + ', ' + tx('facing') + ' ' + L.FACING[tgt.facing] : tx('unused entrance'));
      if (tr) {
        fld(box, tx('target scene'), tr.scene + ', ' + tx('room') + ' ' + hex(tr.addr, 6));
        const back = tr.exits.some(x => { const en = st.loc.entrances[x.entrance]; return en && en.room === r.addr; });
        fld(box, tx('way back'), back ? tx('yes') : tx('no (one-way exit)'));
        btn(tx('Go through exit'), () => gotoExit({ scene: tr.scene, room: tr.addr, entrance: e.entrance }));
      }
      btn(tx('Show in world map'), () => { setWorld(true); window.SRWorld.select(r.addr, true); });
      btn(tx('Delete'), deleteSel, 'danger');
    } else if (sel.kind === 'entrance') {
      const e = st.loc.entrances[k];
      h.textContent = tx('Entrance') + ' ' + k;
      numFld(box, 'x', e.x, (m, v) => { m.entrance(k).x = v; }, key('x'));
      numFld(box, 'y', e.y, (m, v) => { m.entrance(k).y = v; }, key('y'));
      numFld(box, 'z', e.z, (m, v) => { m.entrance(k).z = v; }, key('z'), tx('height, the floor is 64'));
      selFld(box, tx('facing'), L.FACING.map((f, i) => [i, f + ' (' + i + ')']), e.facing, (m, v) => { m.entrance(k).facing = v; }, key('facing'));
      let from = 0;
      for (const rm of st.loc.rooms.values()) for (const x of rm.exits) if (x.entrance === k) from++;
      fld(box, tx('exits leading here'), from ? String(from) : tx('none – reached by a script (or the new game)'));
    } else if (sel.kind === 'trigger') {
      const t = r.triggers[k];
      h.textContent = tx('Trigger') + ' ' + k;
      boxFld(box, t.box, (m, i, v) => { m.room(R0).triggers[k].box[i] = v; }, key('box'));
      numFld(box, tx('script'), t.script, (m, v) => { m.room(R0).triggers[k].script = v; }, key('script'), '0-936');
      fld(box, tx('open script'), scriptLink(t.script));
      btn(tx('Delete'), deleteSel, 'danger');
    } else if (sel.kind === 'waypoint') {
      const w = r.waypoints[k];
      h.textContent = tx('Waypoint') + ' ' + k;
      ['x', 'y', 'z'].forEach((n, i) => numFld(box, n, w[i], (m, v) => { m.room(R0).waypoints[k][i] = v; }, key(n)));
      btn(tx('Delete'), deleteSel, 'danger');
    } else if (sel.kind === 'solid' || sel.kind === 'sight') {
      const list = sel.kind === 'solid' ? r.solid : r.sight_blockers, f = LISTS[sel.kind];
      h.textContent = (sel.kind === 'solid' ? tx('Solid box') : tx('Sight blocker')) + ' ' + k;
      boxFld(box, list[k], (m, i, v) => { m.room(R0)[f][k][i] = v; }, key('box'));
      btn(tx('Delete'), deleteSel, 'danger');
    }
    if (acts.childNodes.length) box.appendChild(acts);
    p.appendChild(box);
  }

  // ---- dragging items on the map: things, entrances, waypoints move on their floor plane, boxes move as a whole
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function dragGeom(h) {
    const r = st.room;
    if (h.kind === 'thing') { const t = r.things[h.k]; return { z: t.z, v: [t.x, t.y] }; }
    if (h.kind === 'entrance') { const e = st.loc.entrances[h.k]; return { z: e.z, v: [e.x, e.y] }; }
    if (h.kind === 'waypoint') { const w = r.waypoints[h.k]; return { z: w[2], v: [w[0], w[1]] }; }
    const b = h.kind === 'exit' ? r.exits[h.k].box : h.kind === 'trigger' ? r.triggers[h.k].box : h.kind === 'solid' ? r.solid[h.k] : h.kind === 'sight' ? r.sight_blockers[h.k] : null;
    return b ? { z: b[2], v: b.slice(0, 6) } : null;
  }
  function dragApply(m, h, g0, dx, dy) {
    const R0 = st.room.addr, rec = m.room(R0), o = g0.v;
    if (h.kind === 'entrance') { const e = m.entrance(h.k); e.x = clamp(o[0] + dx, 0, 2047); e.y = clamp(o[1] + dy, 0, 2047); return; }
    if (h.kind === 'thing' || h.kind === 'waypoint') {
      const t = h.kind === 'thing' ? rec.things[h.k] : rec.waypoints[h.k], nx = clamp(o[0] + dx, 0, 2047), ny = clamp(o[1] + dy, 0, 2047);
      if (h.kind === 'thing') { t.x = nx; t.y = ny; } else { t[0] = nx; t[1] = ny; }
      return;
    }
    const b = h.kind === 'exit' ? rec.exits[h.k].box : h.kind === 'trigger' ? rec.triggers[h.k].box : h.kind === 'solid' ? rec.solid[h.k] : rec.sight_blockers[h.k];
    const ddx = clamp(dx, -Math.min(o[0], o[3]), 2047 - Math.max(o[0], o[3])), ddy = clamp(dy, -Math.min(o[1], o[4]), 2047 - Math.max(o[1], o[4]));
    b[0] = o[0] + ddx; b[3] = o[3] + ddx; b[1] = o[1] + ddy; b[4] = o[4] + ddy;
  }
  function dragStart(ev) {
    if (ev.button !== 0 || !st.model || st.worldOn || (st.tab === 'tiles')) return;
    const h = hitAt(ev);
    if (!h || h.k === undefined || h.kind === 'solidx') return;
    const g = dragGeom(h);
    if (!g) return;
    const r0 = $('ov').getBoundingClientRect();
    st.drag = { h, g, x0: ev.clientX, y0: ev.clientY, p0: [(ev.clientX - r0.left) / st.zoom, (ev.clientY - r0.top) / st.zoom], moved: false };
  }
  function dragMove(ev) {
    const d = st.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 4) return;
      d.moved = true; st.model.begin();
      if (!st.sel || st.sel.kind !== d.h.kind || st.sel.k !== d.h.k) { st.sel = { kind: d.h.kind, k: d.h.k }; }
    }
    const r0 = $('ov').getBoundingClientRect();
    const p = [(ev.clientX - r0.left) / st.zoom, (ev.clientY - r0.top) / st.zoom];
    const f0 = floorXY(d.p0[0], d.p0[1], d.g.z), f1 = floorXY(p[0], p[1], d.g.z);
    let dx = Math.round(f1[0] - f0[0]), dy = Math.round(f1[1] - f0[1]);
    if (ev.shiftKey && d.g.v.length === 2) { dx = Math.round((d.g.v[0] + dx) / 8) * 8 - d.g.v[0]; dy = Math.round((d.g.v[1] + dy) / 8) * 8 - d.g.v[1]; }
    st.model.live(m => dragApply(m, d.h, d.g, dx, dy));
    st.loc = st.model.loc; st.room = st.loc.rooms.get(st.room.addr);
    drawOverlay();
    const g2 = dragGeom(d.h);
    status(tx(d.h.kind) + ' → ' + g2.v.join(', ') + (ev.shiftKey ? '' : '   (' + tx('Shift = snap to 8') + ')'));
  }
  function dragEnd() {
    const d = st.drag;
    st.drag = null;
    if (!d || !d.moved) return;
    st.suppressClick = true;
    st.model.end(tx('move') + ' ' + tx(d.h.kind));
    select(d.h.kind, d.h.k); st.tab = 'room'; showPane('room');
  }

  // ---- scripts tab (bytecode listing, tools/scripts.py == editor/scripts.js)
  const scriptLink = id => ({ text: id, click: () => openScript(id) });
  let natDoc = null;
  function nativeDoc(name) {
    if (!natDoc) { natDoc = new Map(); for (const n of N) natDoc.set(n.name, n); }
    return natDoc.get(name);
  }
  function openScript(id) {
    document.querySelector('#tabs button[data-tab="scripts"]').click();
    showScript(id, true);
  }
  function showScript(id, push) {
    if (!st.rom) return;
    id = Math.max(0, Math.min(V.N_SCRIPTS - 1, id | 0));
    if (!st.scripts) st.scripts = V.scripts(st.rom);
    if (push && st.scId !== id) st.scHist.push(st.scId);
    st.scId = id;
    $('scId').value = id;
    const sc = st.scripts[id], lines = V.listing(st.rom, st.scripts, id), box = $('scView');
    box.textContent = '';
    $('scHead').textContent = '$' + sc.bank.toString(16).toUpperCase() + ':' + sc.addr.toString(16).toUpperCase().padStart(4, '0') +
      ' ' + tx('args') + ' ' + sc.argbytes / 2 + ' ' + tx('returns') + ' ' + (sc.ret ? '✓' : '–');
    for (const ln of lines) {
      const d = document.createElement('div');
      let m;
      if (ln[0] === ';') { d.className = 'hint'; d.textContent = ln.startsWith('; ---') ? tx('unreachable code after the last jump') : ln; box.appendChild(d); continue; }
      if ((m = /^(.{0,7} .{4}  .{9} )(NATIVE   )(\S+)(.*)$/.exec(ln))) {
        d.append(m[1] + m[2]);
        const sp = document.createElement('span'); sp.className = 'nat'; sp.textContent = m[3];
        const nd = nativeDoc(m[3]);
        if (nd) sp.onmouseover = () => { $('scDoc').textContent = nd.name + '(' + nd.args + ') → ' + nd.result + ' [' + nd.status + '] ' + nd.effect; };
        d.append(sp, m[4]);
      } else if ((m = /^(.*CALL     )script_(\d+)(.*)$/.exec(ln))) {
        d.append(m[1]);
        const sp = document.createElement('span'); sp.className = 'call'; sp.textContent = 'script_' + m[2];
        sp.onclick = () => showScript(+m[2], true);
        d.append(sp, m[3]);
      } else d.textContent = ln;
      box.appendChild(d);
    }
    if (!$('scDoc').textContent) $('scDoc').textContent = tx('hover a built-in for its description; click script_N to follow a call');
  }

  // ---- wiring
  $('scGo').onclick = () => showScript(parseInt($('scId').value, 10) || 0, true);
  $('scId').onkeydown = e => { if (e.key === 'Enter') $('scGo').click(); };
  $('scPrev').onclick = () => showScript(st.scId - 1, true);
  $('scNext').onclick = () => showScript(st.scId + 1, true);
  $('scBack').onclick = () => { if (st.scHist.length) showScript(st.scHist.pop(), false); };
  $('btnLoad').onclick = () => $('file').click();
  $('file').onchange = e => { if (e.target.files[0]) loadFile(e.target.files[0]); };
  const wel = $('welcome');
  wel.onclick = () => $('file').click();
  wel.ondragover = e => { e.preventDefault(); wel.classList.add('drag'); };
  wel.ondragleave = () => wel.classList.remove('drag');
  wel.ondrop = e => { e.preventDefault(); wel.classList.remove('drag'); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  $('zoom').onchange = () => { st.zoom = +$('zoom').value; applyZoom(); };
  $('sceneSel').onchange = () => showScene(+$('sceneSel').value);
  $('prev').onclick = () => st.rom && showScene((st.idx + S.N_SCENES - 1) % S.N_SCENES);
  $('next').onclick = () => st.rom && showScene((st.idx + 1) % S.N_SCENES);
  $('filter').oninput = renderList;
  $('roomSel').onchange = () => { st.room = st.loc.rooms.get(+$('roomSel').value) || null; st.mark = null; showRoom(); };
  for (const k of LAYERS.concat(['grid'])) $('ly-' + k).onchange = drawOverlay;
  $('gridType').onchange = drawOverlay; $('gridZ').onchange = drawOverlay;
  $('ov').onmouseleave = () => { st.hoverPx = null; if ($('ly-grid').checked) drawOverlay(); };
  $('ov').onmousemove = ev => {
    if ($('ly-grid').checked && $('gridType').value.startsWith('iso')) {
      const r0 = $('ov').getBoundingClientRect();
      st.hoverPx = [(ev.clientX - r0.left) / st.zoom, (ev.clientY - r0.top) / st.zoom];
      if (!st.gridRaf) st.gridRaf = requestAnimationFrame(() => { st.gridRaf = 0; drawOverlay(); });
    }
    const h = hitAt(ev); $('ov').style.cursor = h ? 'pointer' : 'crosshair'; if (h) status(h.text); else if ($('ly-grid').checked && st.hoverPx && $('gridType').value.startsWith('iso')) {
      const zf = gridZ(), step = $('gridType').value === 'iso32' ? 32 : 16, off = step / 2, [x, y] = floorXY(st.hoverPx[0], st.hoverPx[1], zf);
      const kx = Math.floor((x - off) / step), ky = Math.floor((y - off) / step);
      status(tx('room coordinates at z') + ' ' + zf + ': x ' + Math.round(x) + ', y ' + Math.round(y) + ' – ' + tx('cell') + ' x ' + (off + step * kx) + '…' + (off + step * (kx + 1)) + ', y ' + (off + step * ky) + '…' + (off + step * (ky + 1)));
    } else if (window.SRTiles) { const r = $('ov').getBoundingClientRect(), cx = Math.floor((ev.clientX - r.left) / st.zoom / 8), cy = Math.floor((ev.clientY - r.top) / st.zoom / 8); status(window.SRTiles.cellText(cx, cy)); } };
  $('ov').onmousedown = dragStart;
  document.addEventListener('mousemove', dragMove);
  document.addEventListener('mouseup', dragEnd);
  $('ov').onclick = ev => {
    if (st.suppressClick) { st.suppressClick = false; return; }
    const h = hitAt(ev);
    if (h && h.k !== undefined) { select(h.kind, h.k); st.tab = 'room'; showPane('room'); }
    else if (st.tab === 'tiles' && window.SRTiles) { const r = $('ov').getBoundingClientRect(); window.SRTiles.pickCell(Math.floor((ev.clientX - r.left) / st.zoom / 8), Math.floor((ev.clientY - r.top) / st.zoom / 8)); }
    else select(null);
  };
  $('ov').ondblclick = ev => {
    const h = hitAt(ev);
    if (!h) return;
    if (h.kind === 'exit' && h.go) gotoExit(h.go);
    else if (h.kind === 'thing') openScript(st.loc.things[st.room.things[h.k].thing].script);
    else if (h.kind === 'trigger') openScript(st.room.triggers[h.k].script);
  };
  // ---- side tabs and the world map toggle (header button, like the Sylvan Tale editor)
  st.tab = 'room'; st.worldOn = false;
  function showPane(name) {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === name));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + name));
    if (window.SRSongView) window.SRSongView.view(name === 'music' && !!st.rom);   // piano roll replaces the map while the Music tab is open
  }
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    st.tab = b.dataset.tab;
    if (st.worldOn && st.tab === 'music') setWorld(false);
    showPane(st.tab);
    if (st.tab === 'scripts' && st.rom) showScript(st.scId, false);
    if (st.tab === 'text' && st.rom && window.SRTab) window.SRTab.show();
    if (st.tab === 'music' && st.rom && window.SRMusic) window.SRMusic.show();
    if (st.tab === 'tiles' && st.rom && window.SRTiles) window.SRTiles.show();
    if (st.tab === 'problems' && window.SRProblems) window.SRProblems.render();
  });
  function setWorld(on) {
    if (on && !st.rom) return;
    st.worldOn = on;
    $('btnworld').classList.toggle('on', on);
    $('worldtools').hidden = !on;
    if (window.SRWorld) window.SRWorld.show(on);
    if (on) showPane('world'); else showPane(st.tab);
  }
  $('btnworld').onclick = () => setWorld(!st.worldOn);
  // side panel width: drag the splitter (remembered), double-click = default / wide
  {
    const sp = $('splitter'), side = $('side'), DEF = 380, KEY = 'shadowrun.sideWidth';
    const clamp = w => Math.max(300, Math.min(window.innerWidth - 320, Math.round(w)));
    const setW = (w, save) => { side.style.width = clamp(w) + 'px'; if (save) try { localStorage.setItem(KEY, String(clamp(w))); } catch (e) { /* storage off */ } };
    try { const w = +localStorage.getItem(KEY); if (w) setW(w, false); } catch (e) { /* storage off */ }
    let drag = null;
    sp.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, w: side.getBoundingClientRect().width }; sp.setPointerCapture(ev.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing'); });
    sp.addEventListener('pointermove', ev => { if (drag) setW(drag.w + (drag.x - ev.clientX), false); });
    const end = () => { if (!drag) return; drag = null; sp.classList.remove('drag'); document.body.classList.remove('resizing'); setW(side.getBoundingClientRect().width, true); };
    sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => setW(side.getBoundingClientRect().width > DEF + 20 ? DEF : Math.max(DEF, window.innerWidth * 0.5), true));
    window.addEventListener('resize', () => { if (side.style.width) side.style.width = clamp(parseFloat(side.style.width)) + 'px'; });
  }
  const setLang = l => { I.setLang(l); if (st.scene) showScene(st.idx, st.room && st.room.addr, st.mark); };
  $('langEn').onclick = () => setLang('en');
  $('langDe').onclick = () => setLang('de');
  document.addEventListener('keydown', e => {
    if (e.key === 'F1') { e.preventDefault(); if (window.SRHelp) window.SRHelp.toggle(); return; }
    if ((e.ctrlKey || e.metaKey) && st.model && !/^(TEXTAREA|SELECT)$/.test(e.target.tagName) && !(e.target.tagName === 'INPUT' && e.target.type === 'text')) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); return; }
      if (k === 's') { e.preventDefault(); saveRom(); return; }
    }
    if (!st.rom || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'w' || e.key === 'W') { setWorld(!st.worldOn); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && deleteSel()) { e.preventDefault(); return; }
    if (e.key === 'Escape' && st.worldOn) { setWorld(false); return; }
    if (e.key === 'f' && st.worldOn) { $('wl-fit').click(); return; }
    if (st.worldOn) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { showScene(Math.min(S.N_SCENES - 1, st.idx + 1)); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { showScene(Math.max(0, st.idx - 1)); e.preventDefault(); }
    if (e.key === '+') { st.zoom = Math.min(6, st.zoom + 1); applyZoom(); }
    if (e.key === '-') { st.zoom = Math.max(1, st.zoom - 1); applyZoom(); }
    if (e.key === 'Escape') select(null);
  });
  // ---- model changes, undo/redo, problems, save / open
  function updateEditUi() {
    const m = st.model, nt = window.SRTab ? window.SRTab.edits.size : 0, any = !!(m && m.edited) || nt > 0;
    $('btnUndo').disabled = !(m && m.undoStack.length); $('btnRedo').disabled = !(m && m.redoStack.length);
    $('btnUndo').title = tx('Undo') + ' (Ctrl+Z)' + (m && m.undoStack.length ? ': ' + m.undoStack[m.undoStack.length - 1].label : '');
    $('btnRedo').title = tx('Redo') + ' (Ctrl+Y)' + (m && m.redoStack.length ? ': ' + m.redoStack[m.redoStack.length - 1].label : '');
    $('saverom').disabled = !any; $('saveproj').disabled = !any;
    const n = m ? Object.keys(m.edits.entrances).length + Object.keys(m.edits.things).length + Object.keys(m.edits.rooms).length : 0;
    $('edcount').textContent = any ? n + ' ' + tx('locations edited') + (nt ? ', ' + nt + ' ' + tx('strings') : '') : '';
  }
  function onModelChange() {
    st.loc = st.model.loc;
    st.room = st.room ? st.loc.rooms.get(st.room.addr) || null : null;
    if (st.sel && st.room) {
      const lst = { thing: st.room.things, exit: st.room.exits, trigger: st.room.triggers, waypoint: st.room.waypoints, solid: st.room.solid, sight: st.room.sight_blockers }[st.sel.kind];
      if (lst && st.sel.k >= lst.length) st.sel = null;
    }
    if (window.SRWorld) window.SRWorld.invalidate();
    if (st.room && st.scene && st.room.scene !== st.idx) showScene(st.room.scene, st.room.addr);
    else {
      if (st.room) { for (const o of $('roomSel').options) { const r = st.loc.rooms.get(+o.value); if (r) o.textContent = tx('room') + ' ' + hex(r.addr, 6) + ' (' + tx('entrances') + ' ' + r.entrances.join(', ') + ')'; } }
      showRoom();
    }
    if (window.SRTab && st.tab === 'text') window.SRTab.show();
    updateEditUi(); scheduleProblems();
  }
  let probTimer = 0;
  function scheduleProblems() { clearTimeout(probTimer); probTimer = setTimeout(() => computeProblems(false), 200); }
  function reachFn() {
    if (!st.facts) st.facts = { facts: W.scriptFacts(st.rom, V), recScripts: T.dialogueRecords(st.rom).map(r => [...new Set(r.ents.filter(e => e.script !== null).map(e => e.script))].sort((a, b) => a - b)) };
    return loc => E.reachable(W.build(st.rom, loc, V, T, st.facts), loc);
  }
  function computeProblems(withReach) {
    st.problems = st.model ? E.check(st.base, st.model.loc, withReach ? { reach: reachFn() } : undefined) : [];
    st.problemsReach = !!withReach;
    if (window.SRProblems) window.SRProblems.render();
  }
  function doUndo() { if (st.model) { const l = st.model.undo(); if (l) status(tx('undone') + ': ' + l); } }
  function doRedo() { if (st.model) { const l = st.model.redo(); if (l) status(tx('redone') + ': ' + l); } }
  // text edits take part in undo: the text tab calls this before it changes anything
  function textBefore(key) { if (st.model) { st.model.mark(tx('edit text'), key); updateEditUi(); } }
  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function buildNow(withReach) {
    return B.buildAll(st.rom, { text: window.SRTab ? window.SRTab.edits : new Map(), base: st.base, loc: st.model.loc, reach: withReach ? reachFn() : undefined });
  }
  function saveRom() {
    if (!st.model || $('saverom').disabled) return;
    const t0 = performance.now();
    const res = buildNow(true);
    st.problems = res.problems; st.lastBuild = res; st.problemsReach = true;
    if (window.SRProblems) window.SRProblems.render();
    const errs = res.problems.filter(p => p.sev === 'error').length, warns = res.problems.filter(p => p.sev === 'warning').length;
    if (res.refused || !res.readBack.ok) {
      document.querySelector('#tabs button[data-tab="problems"]').click();
      status(tx('builder refused') + ': ' + (errs ? errs + ' ' + tx('errors') : '') + (res.readBack.ok ? '' : ' readBack: ' + res.readBack.errors.join('; ')), 'bad');
      return;
    }
    download('shadowrun_patched.sfc', res.rom);
    if (warns) document.querySelector('#tabs button[data-tab="problems"]').click();
    status(tx('patched ROM written') + ' (' + (res.textChanged || []).length + ' ' + tx('strings') + ', ' + res.stats.records + ' ' + tx('room records') + ', ' + tx('checksum fixed') + ', readBack ok' + (warns ? ', ' + warns + ' ' + tx('warnings') : '') + ', ' + Math.round(performance.now() - t0) + ' ms)', warns ? 'warn' : 'good');
  }
  function projectObject() {
    const tp = window.SRTab ? window.SRTab.projectObject() : { text: {} };
    return Object.assign({ format: 'shadowrun-editor-project', version: 2, rom_crc32: 'e420e96f', text: tp.text }, E.toProject(st.model));
  }
  function loadProjectObject(obj) {
    if (!obj || obj.format !== 'shadowrun-editor-project') throw new Error(tx('not a project file'));
    let nt = 0, r = null;
    st.model.commit(tx('open project'), m => { nt = window.SRTab ? window.SRTab.loadProject(obj) : 0; r = E.applyProject(m, obj); });
    updateEditUi();
    return { nt, nl: r.n, skipped: r.skipped };
  }
  $('btnUndo').onclick = doUndo; $('btnRedo').onclick = doRedo;
  $('saverom').onclick = saveRom;
  $('saveproj').onclick = () => download('shadowrun_project.json', JSON.stringify(projectObject(), null, 1), 'application/json');
  $('btnproj').onclick = () => { if (st.model) $('projfile').click(); else status(tx('Load a ROM first'), 'warn'); };
  $('projfile').onchange = e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const r = loadProjectObject(JSON.parse(fr.result));
        status(tx('project loaded') + ': ' + r.nl + ' ' + tx('locations') + ', ' + r.nt + ' ' + tx('strings') + (r.skipped.length ? ' – ' + r.skipped.length + ' ' + tx('skipped') + ': ' + r.skipped.slice(0, 3).join('; ') : ''), r.skipped.length ? 'warn' : 'good');
      } catch (err) { status(err.message, 'bad'); }
    };
    fr.readAsText(f);
  };
  $('btnHelp').onclick = () => window.SRHelp && window.SRHelp.toggle();
  window.addEventListener('beforeunload', ev => { if (st.model && (st.model.edited || (window.SRTab && window.SRTab.edits.size))) { ev.preventDefault(); ev.returnValue = ''; } });
  I.applyStatic();
  if (window.SRTab) window.SRTab.init({ st, status, openScript, textBefore, editsChanged: updateEditUi });
  if (window.SRTiles) window.SRTiles.init({ st, status, redrawOverlay: () => drawOverlay() });
  if (window.SRMusic) window.SRMusic.init({ st, status, showScene });
  if (window.SRSongView) window.SRSongView.init({ st, status, playSong: n => window.SRMusic.playSong(n), playInstrument: (i, p) => window.SRMusic.playInstrument(i, p) });
  if (window.SRWorld) window.SRWorld.init({ st, status, showScene, getScene, S, setWorld: on => setWorld(on) });
  if (window.SRProblems) window.SRProblems.init({ st, goto: p => {
    if (p.room !== null && st.loc.rooms.has(p.room)) {
      const rm = st.loc.rooms.get(p.room);
      showScene(rm.scene, rm.addr);
      if (p.sel && p.sel.kind !== 'text' && p.sel.kind !== 'thingrec') { $('ly-' + ({ solid: 'solid', sight: 'sight' }[p.sel.kind] || 'things')).checked = true; select(p.sel.kind, p.sel.k); }
      st.tab = 'room'; showPane('room');
    } else if (p.sel && p.sel.kind === 'thingrec') {
      const rm = [...st.loc.rooms.values()].find(r => r.things.some(t => t.thing === p.sel.k));
      if (rm) { showScene(rm.scene, rm.addr); select('thing', rm.things.findIndex(t => t.thing === p.sel.k)); st.tab = 'room'; showPane('room'); }
    } else if (p.sel && p.sel.kind === 'text') { document.querySelector('#tabs button[data-tab="text"]').click(); window.SRTab.select(p.sel.k); }
  }, recheck: () => computeProblems(true), getBuild: () => st.lastBuild });
  window.SR_APP = { openRom, showScene, gotoExit, openScript, showScript, select, setWorld, state: st, doUndo, doRedo, edit, addItem, deleteSel, saveRom, buildNow, projectObject, loadProjectObject, computeProblems, dragStart, dragMove, dragEnd };
   // for tests
})();
