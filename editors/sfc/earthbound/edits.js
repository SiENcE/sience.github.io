// Edit model + builder for the EarthBound map editor.
//  base  = the user's ROM, never changed          work = base + edits (what all views draw)
//  edits = only the differences: metatile ids per map cell, attribute byte per sector, NPC placements (id, position).
// Every edit fits in place (the map arrays have a fixed size), so nothing has to be moved or re-packed.
// Builder (buildRom): refuses edits that would show garbage or crash, writes the ROM, fixes the header checksum and
// reads the finished ROM back (readBack), also proving that nothing outside the map arrays changed.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const M = typeof require !== 'undefined' ? require('./map.js') : root.EBM;
  const N = typeof require !== 'undefined' ? require('./npc.js') : root.EBN;
  const D = typeof require !== 'undefined' ? require('./doors.js') : root.EBD;
  const DT = typeof require !== 'undefined' ? require('./data.js') : root.EBDATA;
  const T = typeof require !== 'undefined' ? require('./text.js') : root.EBT;
  const AU = typeof require !== 'undefined' ? require('./audio.js') : root.EBAUDIO;
  const SG = typeof require !== 'undefined' ? require('./song.js') : root.EBSONG;
  const FORMAT = 'earthbound-editor-project';
  // Code patches (docs/formats/DEBUG.md): fixed-size byte replacements at a CPU address, switched on / off as a whole.
  //  debugMenu: the game's init routine clears the debug flag ($7E:436C) with STZ $436C; INC $436C (same 3 bytes) leaves it set, which enables the built-in debug menus (SELECT + R in the field).
  const PATCHES = { debugMenu: { addr: 0xC0B9B4, orig: [0x9C, 0x6C, 0x43], nw: [0xEE, 0x6C, 0x43] } };

  function Model(baseRom) {
    this.base = baseRom;
    this.work = baseRom.slice();
    this.baseMap = new M.EbMap(this.base);
    this.map = new M.EbMap(this.work);
    this.undoStack = []; this.redoStack = [];
    this.mt = new Map();    // 'x,y' -> new id (only where different from the base)
    this.sec = new Map();   // 'sx,sy' -> new attribute byte (only where different from the base)
    this.npcs = new N.EbNpc(this.work); this.baseNpcs = new N.EbNpc(this.base);
    this.places = this.baseNpcs.placements();          // fixed structure; values are read from work
    this.placeIndex = new Map(this.places.map((p, i) => [p.ax + ',' + p.ay + ',' + p.i, i]));
    this.npcN = this.baseNpcs.npcCount();
    this.pl = new Map();    // placement index -> { npc, x, y } (only where different from the base)
    this.doors = new D.EbDoors(this.work); this.baseDoors = new D.EbDoors(this.base);
    this.doorList = this.baseDoors.entries();          // fixed structure; values are read from work
    this.doorIndex = new Map(this.doorList.map((e, i) => [e.ax + ',' + e.ay + ',' + e.i, i]));
    this.destArgs = [...new Set(this.doorList.filter((e) => e.type === 2).map((e) => e.arg))];
    this.dr = new Map();    // door entry index -> { cx, cy }
    this.ds = new Map();    // destination arg -> { cx, cy, dir }
    this.data = new DT.EbData(this.work); this.baseData = new DT.EbData(this.base);
    this.rec = new Map();   // 'tab,i,field' -> new value (only where different from the base): item / enemy / action / PSI / group fields
    this.pt = new Map();    // patch name -> on / off (only where different from the base)
    this.auRev = 0;
    this.au = new Map();    // ROM file offset -> new byte of song data (only where different from the base): in-place edits of the sequence data
    this.listeners = [];
  }
  const P = Model.prototype;
  P.on = function (fn) { this.listeners.push(fn); };
  P._emit = function (ev) { for (const f of this.listeners) f(ev); };

  P.metatileCount = function (x, y) {
    const a = this.map.sectorAttr(x >> 3, y >> 2);
    return this.map.tileset(this.map.tilesetOfGroup(a >> 3)).nMts;
  };
  // Number of palette variants (6 subpalettes, $C0 bytes each) stored for group g: distance to the next palette in ROM order.
  P.variantCount = function (g) {
    const m = this.map, o = R.hiromOff(0xEF10FB);
    const starts = new Set(); for (let i = 0; i < 32; i++) starts.add(m.ptr(o + 4 * i));
    const sorted = [...starts].sort((a, b) => a - b), p = m.ptr(o + 4 * g), i = sorted.indexOf(p);
    const next = i + 1 < sorted.length ? sorted[i + 1] : p + 8 * 0xC0;
    return Math.min(8, Math.floor((next - p) / 0xC0));
  };

  // Current values of placement i: { ax, ay, i, off, npc, x, y } (world pixels, the feet).
  P.placement = function (i) {
    const b = this.places[i], w = this.work;
    return { ax: b.ax, ay: b.ay, i: b.i, off: b.off, npc: w[b.off] | w[b.off + 1] << 8, x: b.ax * 256 + w[b.off + 3], y: b.ay * 256 + w[b.off + 2] };
  };
  // Current values of door entry i: { ax, ay, i, off, cx, cy, type, arg } (cx, cy: 8 px cells in the world).
  P.door = function (i) {
    const b = this.doorList[i], w = this.work;
    return { ax: b.ax, ay: b.ay, i: b.i, off: b.off, type: b.type, arg: b.arg, cx: b.ax * 32 + w[b.off + 1], cy: b.ay * 32 + w[b.off] };
  };
  P.dest = function (arg) { return this.doors.destination(arg); };
  P.destUsers = function (arg) { const a = []; this.doorList.forEach((e, i) => { if (e.type === 2 && e.arg === arg) a.push(i); }); return a; };
  P.collisionAt = function (x, y) {   // collision byte of the 8 px cell under world pixel (x, y)
    const mx = x >> 5, my = y >> 5; if (mx < 0 || my < 0 || mx >= M.MAP_W || my >= M.MAP_H) return 0x80;
    const Y = this.map.tilesetOfGroup(this.map.sectorAttr(mx >> 3, my >> 2) >> 3); if (!Y) return 0x80;
    return this.map.collisionBlock(Y, this.map.metatile(mx, my))[((y >> 3) & 3) * 4 + ((x >> 3) & 3)];
  };

  // --- primitive ops. op = { t: 'mt', x, y, old, nw } | { t: 'sec', sx, sy, old, nw } | { t: 'pl', i, old: {npc,x,y}, nw: {npc,x,y} }
  P._set = function (op, val) {
    if (op.t === 'au') {
      this.auRev++; this.work[op.off] = val;
      if (val === this.base[op.off]) this.au.delete(op.off); else this.au.set(op.off, val);
      return;
    }
    if (op.t === 'patch') {
      const p = PATCHES[op.name], o = R.hiromOff(p.addr), b = val ? p.nw : p.orig;
      for (let k = 0; k < b.length; k++) this.work[o + k] = b[k];
      if (val === this._patchBase(op.name)) this.pt.delete(op.name); else this.pt.set(op.name, val);
      return;
    }
    if (op.t === 'rec') {
      DT.put(this.work, op.tab, op.i, op.f, val);
      const key = op.tab + ',' + op.i + ',' + op.f;
      if (val === this.baseData.get(op.tab, op.i, op.f)) this.rec.delete(key); else this.rec.set(key, val);
      return;
    }
    if (op.t === 'dr') {
      const b = this.doorList[op.i], w = this.work;
      w[b.off] = val.cy - b.ay * 32; w[b.off + 1] = val.cx - b.ax * 32;
      if (val.cx === b.cx && val.cy === b.cy) this.dr.delete(op.i); else this.dr.set(op.i, { cx: val.cx, cy: val.cy });
      return;
    }
    if (op.t === 'ds') {
      const d = this.baseDoors.destination(op.arg), w = this.work, yw = val.cy | val.dir << 14;
      w[d.off + 6] = yw & 0xFF; w[d.off + 7] = yw >> 8; w[d.off + 8] = val.cx & 0xFF; w[d.off + 9] = val.cx >> 8;
      if (val.cx === d.cx && val.cy === d.cy && val.dir === d.dir) this.ds.delete(op.arg); else this.ds.set(op.arg, { cx: val.cx, cy: val.cy, dir: val.dir });
      return;
    }
    if (op.t === 'pl') {
      const b = this.places[op.i], w = this.work;
      w[b.off] = val.npc & 0xFF; w[b.off + 1] = val.npc >> 8; w[b.off + 2] = val.y - b.ay * 256; w[b.off + 3] = val.x - b.ax * 256;
      if (val.npc === b.npc && val.x === b.x && val.y === b.y) this.pl.delete(op.i); else this.pl.set(op.i, { npc: val.npc, x: val.x, y: val.y });
      return;
    }
    const key = op.t === 'mt' ? op.x + ',' + op.y : op.sx + ',' + op.sy;
    if (op.t === 'mt') {
      this.map.setMetatile(op.x, op.y, val);
      if (val === this.baseMap.metatile(op.x, op.y)) this.mt.delete(key); else this.mt.set(key, val);
    } else {
      this.map.setSectorAttr(op.sx, op.sy, val);
      if (val === this.baseMap.sectorAttr(op.sx, op.sy)) this.sec.delete(key); else this.sec.set(key, val);
    }
  };
  P._apply = function (ops, record) {
    if (!ops.length) return;
    for (const op of ops) this._set(op, op.nw);
    if (record) { if (this._stroke) this._stroke.push(...ops); else this.undoStack.push(ops); this.redoStack = []; }
    this._emit({ type: 'edit', ops });
  };
  P.undo = function () { const ops = this.undoStack.pop(); if (!ops) return false; for (const op of ops.slice().reverse()) this._set(op, op.old); this.redoStack.push(ops); this._emit({ type: 'undo', ops }); return true; };
  P.redo = function () { const ops = this.redoStack.pop(); if (!ops) return false; for (const op of ops) this._set(op, op.nw); this.undoStack.push(ops); this._emit({ type: 'redo', ops }); return true; };
  // A paint drag is one undo step: beginStroke(), several paint() calls, endStroke().
  P.beginStroke = function () { this._stroke = []; };
  P.endStroke = function () { const s = this._stroke; this._stroke = null; if (s && s.length) this.undoStack.push(s); };
  P.dirty = function () { return this.mt.size + this.sec.size + this.pl.size + this.dr.size + this.ds.size + this.rec.size + this.pt.size + this.au.size > 0; };

  // --- song data (docs/formats/AUDIO.md): in-place byte edits of the sequence data (notes, durations, command parameters). Nothing moves; the check proves the structure stays.
  P._auOffsets = function () { return this._auSet || (this._auSet = AU.packOffsetSet(this.base)); };
  P._auReason = function (off, v) {
    if (!Number.isInteger(off) || off < 0 || off >= this.base.length || !this._auOffsets()[off]) return 'not song data';
    if (!Number.isInteger(v) || v < 0 || v > 255) return 'a byte is 0-255';
    return '';
  };
  P.setSeqByte = function (off, v) {
    const why = this._auReason(off, v); if (why) return why;
    if (this.work[off] !== v) this._apply([{ t: 'au', off, old: this.work[off], nw: v }], true);
    return '';
  };
  P.resetSeqBytes = function () { const ops = []; for (const off of this.au.keys()) ops.push({ t: 'au', off, old: this.work[off], nw: this.base[off] }); this._apply(ops, true); return ops.length; };
  // songs whose memory image contains an edited offset (the packs that hold it; the engine pack = the songs that live inside the engine)
  P._auSongs = function () {
    const songs = new Set(), offs = [...this.au.keys()]; if (!offs.length) return songs;
    const hit = new Map(); const packs = new Set([AU.ENGINE_PACK]);
    for (let n = 1; n <= AU.SONGS; n++) for (const k of AU.songPacks(this.base, n)) if (k !== 255) packs.add(k);
    for (const k of packs) { const bl = AU.packBlocks(this.base, k); if (offs.some((o) => bl.some((b) => o >= b.off && o < b.off + b.len))) hit.set(k, true); }
    const eng = AU.aramImage(this.base);
    for (let n = 1; n <= AU.SONGS; n++) {
      if (hit.has(AU.ENGINE_PACK) && AU.songStart(eng, n) < 0x4690) songs.add(n);
      for (const k of AU.songPacks(this.base, n)) if (k !== 255 && hit.has(k)) songs.add(n);
    }
    return songs;
  };
  P._auStructure = function () {
    const errors = [];
    for (const n of this._auSongs()) {
      let a0, a1;
      try { a0 = SG.signature(AU.aramImage(this.base, n), n); } catch (e) { continue; }          // a song that does not parse in the base is not checked
      try { a1 = SG.signature(AU.aramImage(this.work, n), n); } catch (e) { errors.push({ at: { song: n }, msg: 'song ' + n + ': the edits make it unreadable (' + e.message + ')' }); continue; }
      if (a0 !== a1) errors.push({ at: { song: n }, msg: 'song ' + n + ': the edits change the structure of the song (a length byte became a note or the reverse, a command code changed, an end byte moved); only values may change' });
    }
    return errors;
  };

  // --- code patches
  const same = (rom, p, b) => b.every((v, k) => rom[R.hiromOff(p.addr) + k] === v);
  P._patchBase = function (name) { return same(this.base, PATCHES[name], PATCHES[name].nw); };
  P.patchOn = function (name) { return same(this.work, PATCHES[name], PATCHES[name].nw); };
  P._patchReason = function (name) {
    const p = PATCHES[name]; if (!p) return 'unknown patch ' + name;
    if (!same(this.base, p, p.orig) && !same(this.base, p, p.nw)) return 'this ROM has other code at $' + p.addr.toString(16).toUpperCase() + ' (not the stock EarthBound USA ROM), the patch cannot be applied';
    return '';
  };
  // Switches a patch on / off; returns '' or the reason it was refused.
  P.setPatch = function (name, on) {
    const why = this._patchReason(name); if (why) return why;
    if (this.patchOn(name) !== !!on) this._apply([{ t: 'patch', name, old: this.patchOn(name), nw: !!on }], true);
    return '';
  };

  // --- game data records (items, enemies, battle actions, PSI, enemy groups): one field at a time, all fixed size, nothing moves
  P.recGet = function (tab, i, f) { return this.data.get(tab, i, f); };
  P._recReason = function (tab, i, f, v) {
    if (!DT.TABLES[tab] || !Number.isInteger(i) || i < 0 || i >= DT.TABLES[tab].count) return 'no such record';
    if (!DT.SPEC[tab] || !DT.SPEC[tab][f]) return 'no such field';
    if (!DT.hasField(this.base, tab, i, f)) return 'no such entry in this record';
    return DT.reason(tab, f, v);
  };
  P.setField = function (tab, i, f, v) {
    const why = this._recReason(tab, i, f, v); if (why) return why;
    const old = this.data.get(tab, i, f);
    if (old !== v) this._apply([{ t: 'rec', tab, i, f, old, nw: v }], true);
    return '';
  };
  P.resetRecord = function (tab, i) {
    const ops = [];
    for (const x of DT.FIELDS[tab]) { if (!DT.hasField(this.base, tab, i, x.name)) continue; const b = this.baseData.get(tab, i, x.name), c = this.data.get(tab, i, x.name); if (b !== c) ops.push({ t: 'rec', tab, i, f: x.name, old: c, nw: b }); }
    this._apply(ops, true); return ops.length;
  };
  P.recEdited = function (tab, i) { for (const k of this.rec.keys()) { const p = k.split(','); if (p[0] === tab && +p[1] === i) return true; } return false; };
  P.editedRecords = function () {
    const seen = new Map();
    for (const k of this.rec.keys()) { const p = k.split(','), kk = p[0] + ',' + p[1]; if (!seen.has(kk)) seen.set(kk, { tab: p[0], i: +p[1], fields: 0 }); seen.get(kk).fields++; }
    return [...seen.values()];
  };

  // --- doors and other hotspots. An entry stays in its area (cells 0-31 of its list); a door destination is any map cell.
  P._drReason = function (i, v) {
    const b = this.doorList[i];
    if (!b) return 'no such door entry';
    if (![v.cx, v.cy].every(Number.isInteger)) return 'positions are whole 8 px cells';
    if (v.cx < b.ax * 32 || v.cx > b.ax * 32 + 31 || v.cy < b.ay * 32 || v.cy > b.ay * 32 + 31)
      return 'an entry must stay inside its area (cells x ' + b.ax * 32 + '-' + (b.ax * 32 + 31) + ', y ' + b.ay * 32 + '-' + (b.ay * 32 + 31) + ')';
    return '';
  };
  P._dsReason = function (arg, v) {
    if (!this.destArgs.includes(arg)) return 'no such door destination';
    if (![v.cx, v.cy, v.dir].every(Number.isInteger)) return 'destination values must be whole numbers';
    if (v.cx < 0 || v.cx >= M.MAP_W * 4 || v.cy < 0 || v.cy >= M.MAP_H * 4) return 'destination must be inside the map (cells x 0-1023, y 0-1279)';
    if (v.dir < 0 || v.dir > 3) return 'direction is 0-3';
    return '';
  };
  P.moveDoor = function (i, cx, cy) {
    const cur = this.door(i), nw = { cx, cy }, why = this._drReason(i, nw); if (why) return why;
    if (cx !== cur.cx || cy !== cur.cy) this._apply([{ t: 'dr', i, old: { cx: cur.cx, cy: cur.cy }, nw }], true);
    return '';
  };
  P.setDestination = function (arg, change) {
    const cur = this.dest(arg), nw = { cx: cur.cx, cy: cur.cy, dir: cur.dir };
    for (const k of ['cx', 'cy', 'dir']) if (change[k] !== undefined) nw[k] = change[k];
    const why = this._dsReason(arg, nw); if (why) return why;
    if (nw.cx !== cur.cx || nw.cy !== cur.cy || nw.dir !== cur.dir) this._apply([{ t: 'ds', arg, old: { cx: cur.cx, cy: cur.cy, dir: cur.dir }, nw }], true);
    return '';
  };
  P.resetDoor = function (i) {
    const b = this.doorList[i], ops = [], cur = this.door(i);
    if (cur.cx !== b.cx || cur.cy !== b.cy) ops.push({ t: 'dr', i, old: { cx: cur.cx, cy: cur.cy }, nw: { cx: b.cx, cy: b.cy } });
    if (b.type === 2) { const d0 = this.baseDoors.destination(b.arg), d = this.dest(b.arg); if (d.cx !== d0.cx || d.cy !== d0.cy || d.dir !== d0.dir) ops.push({ t: 'ds', arg: b.arg, old: { cx: d.cx, cy: d.cy, dir: d.dir }, nw: { cx: d0.cx, cy: d0.cy, dir: d0.dir } }); }
    this._apply(ops, true); return ops.length;
  };
  P.doorsIn = function (ax, ay) { const out = []; this.doorList.forEach((e, i) => { if (e.ax === ax && e.ay === ay) out.push(i); }); return out; };

  // --- NPC placements. A placement stays in its 256 x 256 px area (the list it lives in); position = the feet.
  P._plReason = function (i, v) {
    const b = this.places[i];
    if (!b) return 'no such placement';
    if (![v.npc, v.x, v.y].every(Number.isInteger)) return 'NPC id and position must be whole numbers';
    if (v.npc < 0 || v.npc >= this.npcN) return 'NPC id must be 0-' + (this.npcN - 1);
    if (v.x < b.ax * 256 || v.x > b.ax * 256 + 255 || v.y < b.ay * 256 || v.y > b.ay * 256 + 255)
      return 'an NPC must stay inside its area (x ' + b.ax * 256 + '-' + (b.ax * 256 + 255) + ', y ' + b.ay * 256 + '-' + (b.ay * 256 + 255) + ')';
    return '';
  };
  P.editPlacement = function (i, change) {
    const cur = this.placement(i), nw = { npc: cur.npc, x: cur.x, y: cur.y };
    for (const k of ['npc', 'x', 'y']) if (change[k] !== undefined) nw[k] = change[k];
    const why = this._plReason(i, nw); if (why) return why;
    if (nw.npc !== cur.npc || nw.x !== cur.x || nw.y !== cur.y) this._apply([{ t: 'pl', i, old: { npc: cur.npc, x: cur.x, y: cur.y }, nw }], true);
    return '';
  };
  P.resetPlacement = function (i) { const b = this.places[i]; return this.editPlacement(i, { npc: b.npc, x: b.x, y: b.y }); };
  P.placementsIn = function (ax, ay) { const out = []; this.places.forEach((p, i) => { if (p.ax === ax && p.ay === ay) out.push(i); }); return out; };

  // --- edits. Return '' on success or the reason the edit was refused.
  P.paint = function (cells, id) {
    if (!Number.isInteger(id) || id < 0 || id > 1023) return 'metatile id must be 0-1023';
    const ops = []; let refused = '';
    for (const c of cells) {
      if (c.x < 0 || c.y < 0 || c.x >= M.MAP_W || c.y >= M.MAP_H) continue;
      const n = this.metatileCount(c.x, c.y);
      if (id >= n) { refused = 'metatile ' + id + ' does not exist in this sector\'s tileset (it has ' + n + ')'; continue; }
      const old = this.map.metatile(c.x, c.y);
      if (old !== id) ops.push({ t: 'mt', x: c.x, y: c.y, old, nw: id });
    }
    this._apply(ops, true);
    return ops.length ? '' : refused;
  };
  // Reset to the ROM's original values. Return the number of changed items.
  P.resetCells = function (cells) {
    const ops = [];
    for (const c of cells) { const b = this.baseMap.metatile(c.x, c.y), cur = this.map.metatile(c.x, c.y); if (b !== cur) ops.push({ t: 'mt', x: c.x, y: c.y, old: cur, nw: b }); }
    this._apply(ops, true); return ops.length;
  };
  P.sectorCells = function (sx, sy) { const a = []; for (let y = sy * 4; y < sy * 4 + 4; y++) for (let x = sx * 8; x < sx * 8 + 8; x++) a.push({ x, y }); return a; };
  P.resetSector = function (sx, sy) {
    const ops = [], b = this.baseMap.sectorAttr(sx, sy), cur = this.map.sectorAttr(sx, sy);
    if (b !== cur) ops.push({ t: 'sec', sx, sy, old: cur, nw: b });
    for (const c of this.sectorCells(sx, sy)) { const bm = this.baseMap.metatile(c.x, c.y), cm = this.map.metatile(c.x, c.y); if (bm !== cm) ops.push({ t: 'mt', x: c.x, y: c.y, old: cm, nw: bm }); }
    this._apply(ops, true); return ops.length;
  };
  P.fillSector = function (sx, sy, id) { return this.paint(this.sectorCells(sx, sy), id); };
  // Sectors with edits (attribute or cells), sorted: [{sx, sy, cells, attr}]
  P.editedSectors = function () {
    const m = new Map(), get = (sx, sy) => { const k = sy * 32 + sx; if (!m.has(k)) m.set(k, { sx, sy, cells: 0, attr: false }); return m.get(k); };
    for (const k of this.mt.keys()) { const [x, y] = k.split(',').map(Number); get(x >> 3, y >> 2).cells++; }
    for (const k of this.sec.keys()) { const [sx, sy] = k.split(',').map(Number); get(sx, sy).attr = true; }
    return [...m.values()].sort((a, b) => a.sy - b.sy || a.sx - b.sx);
  };
  // Change a sector's tileset group g (0-31) and/or palette variant v (0-7).
  P.setSector = function (sx, sy, g, v) {
    if (g < 0 || g > 31 || v < 0 || v > 7) return 'group 0-31, palette variant 0-7';
    const old = this.map.sectorAttr(sx, sy), nw = g << 3 | v;
    if (old === nw) return '';
    this._apply([{ t: 'sec', sx, sy, old, nw }], true);
    return '';
  };

  // --- checks shared by the Problems tab and the builder
  P.check = function () {
    const errors = [], warnings = [], m = this.map;
    for (const [key, id] of this.mt) {
      const [x, y] = key.split(',').map(Number), n = this.metatileCount(x, y);
      if (id >= n) errors.push({ at: { x, y }, msg: 'cell ' + x + ',' + y + ': metatile ' + id + ' does not exist in the tileset of its sector (' + n + ' metatiles)' });
    }
    for (const [key, a] of this.sec) {
      const [sx, sy] = key.split(',').map(Number), g = a >> 3, v = a & 7, Y = m.tilesetOfGroup(g);
      if (!Y) { errors.push({ at: { sx, sy }, msg: 'sector ' + sx + ',' + sy + ': group ' + g + ' has no tileset (no graphics)' }); continue; }
      if (v >= this.variantCount(g)) warnings.push({ at: { sx, sy }, msg: 'sector ' + sx + ',' + sy + ': palette variant ' + v + ' is beyond the ' + this.variantCount(g) + ' stored for group ' + g + ' (reads the next palette\'s data)' });
      // cells of this sector that no longer fit the new tileset
      const n = m.tileset(Y).nMts; let bad = 0;
      for (let y = sy * 4; y < sy * 4 + 4; y++) for (let x = sx * 8; x < sx * 8 + 8; x++) if (m.metatile(x, y) >= n) bad++;
      if (bad) errors.push({ at: { sx, sy }, msg: 'sector ' + sx + ',' + sy + ': ' + bad + ' cells use metatile ids that tileset ' + Y + ' (' + n + ' metatiles) does not have' });
    }
    for (const [i, v] of this.pl) {
      const b = this.places[i], at = { x: v.x >> 5, y: v.y >> 5 }, name = 'NPC placement ' + b.ax + ',' + b.ay + ' #' + b.i;
      const why = this._plReason(i, v); if (why) { errors.push({ at, msg: name + ': ' + why }); continue; }
      const t0 = m.tilesetOfGroup(m.sectorAttr(b.x >> 8, b.y >> 7) >> 3), t1 = m.tilesetOfGroup(m.sectorAttr(v.x >> 8, v.y >> 7) >> 3);
      if (t0 !== t1) warnings.push({ at, msg: name + ': now stands in a sector with tileset ' + t1 + ' (was ' + t0 + '); the game only spawns it while that tileset is loaded' });
      if (this.collisionAt(v.x, v.y) & 0x80) warnings.push({ at, msg: name + ': its feet are on a solid cell' });
    }
    for (const [i, v] of this.dr) {
      const b = this.doorList[i], why = this._drReason(i, v);
      if (why) errors.push({ at: { x: v.cx >> 2, y: v.cy >> 2 }, msg: 'door entry ' + b.ax + ',' + b.ay + ' #' + b.i + ': ' + why });
    }
    for (const [arg, v] of this.ds) {
      const at = { x: v.cx >> 2, y: v.cy >> 2 }, name = 'door destination $' + arg.toString(16).toUpperCase().padStart(4, '0');
      const why = this._dsReason(arg, v); if (why) { errors.push({ at, msg: name + ': ' + why }); continue; }
      if (!m.tilesetOfGroup(m.sectorAttr(v.cx >> 5, v.cy >> 4) >> 3)) warnings.push({ at, msg: name + ': leads into a sector without a tileset (empty map)' });
      else if (this.collisionAt(v.cx * 8 + 4, v.cy * 8 + 4) & 0x80) warnings.push({ at, msg: name + ': leads onto a solid cell' });
      const users = this.destUsers(arg).length; if (users > 1) warnings.push({ at, msg: name + ': shared by ' + users + ' door entries, all of them now lead there' });
    }
    for (const off of this.au.keys()) { const why = this._auReason(off, this.work[off]); if (why) errors.push({ at: { au: off }, msg: 'song byte at $' + off.toString(16).toUpperCase() + ': ' + why }); }
    for (const e of this._auStructure()) errors.push(e);
    for (const k of this.pt.keys()) { const why = this._patchReason(k); if (why) errors.push({ at: { patch: k }, msg: 'patch ' + k + ': ' + why }); }
    const tx = new T.EbText(this.work);
    for (const [key, v] of this.rec) {
      const [tab, i, f] = key.split(','), name = tab + ' ' + i + ' ' + f, why = this._recReason(tab, +i, f, v);
      if (why) { errors.push({ at: { rec: key }, msg: name + ': ' + why }); continue; }
      if (DT.SPEC[tab][f].kind === 'ptr' && !(tab === 'action' && f === 'code')) {
        const ins = tx.decodeAt(R.hiromOff(v)); if (!ins.length || ins.some((q) => q.kind === 'bad')) warnings.push({ at: { rec: key }, msg: name + ': $' + v.toString(16).toUpperCase() + ' does not look like text (unknown control codes)' });
      }
    }
    return { errors, warnings };
  };

  // --- builder
  P._allowed = function () {
    const m = this.baseMap, ranges = [[R.HEADER + 0x1C, 4], [m.sectorTab, 2560], [m.packed[0], 0x2800], [m.packed[1], 0x2800]];
    for (const s of m.strips) ranges.push([s, 0x2800]);
    for (const p of this.places) ranges.push([p.off, 4]);
    for (const e of this.doorList) ranges.push([e.off, 2]);
    for (const a of this.destArgs) ranges.push([this.baseDoors.destination(a).off + 6, 4]);
    for (const off of this.au.keys()) ranges.push([off, 1]);
    for (const k of this.pt.keys()) ranges.push([R.hiromOff(PATCHES[k].addr), PATCHES[k].nw.length]);
    for (const k of this.rec.keys()) { const [tab, i, f] = k.split(','), x = DT.SPEC[tab][f]; ranges.push([DT.recOff(tab, +i, this.base) + x.off, x.size]); }
    return ranges;
  };
  // Returns { ok, errors[], warnings[], rom, changedBytes }.
  P.buildRom = function () {
    const chk = this.check();
    if (chk.errors.length) return { ok: false, errors: chk.errors.map((e) => e.msg), warnings: chk.warnings.map((w) => w.msg) };
    const rom = this.work.slice(); R.fixChecksum(rom);
    const errors = [], bm = new M.EbMap(rom);
    for (const [key, id] of this.mt) { const [x, y] = key.split(',').map(Number); if (bm.metatile(x, y) !== id) errors.push('readBack: cell ' + key); }
    for (const [key, a] of this.sec) { const [sx, sy] = key.split(',').map(Number); if (bm.sectorAttr(sx, sy) !== a) errors.push('readBack: sector ' + key); }
    const bp = new N.EbNpc(rom).placements();
    if (bp.length !== this.places.length) errors.push('readBack: placement count');
    else for (const [i, v] of this.pl) { const q = bp[i]; if (q.npc !== v.npc || q.x !== v.x || q.y !== v.y) errors.push('readBack: NPC placement ' + i); }
    const bd = new D.EbDoors(rom), be = bd.entries();
    if (be.length !== this.doorList.length) errors.push('readBack: door entry count');
    else for (const [i, v] of this.dr) if (be[i].cx !== v.cx || be[i].cy !== v.cy) errors.push('readBack: door entry ' + i);
    for (const [arg, v] of this.ds) { const q = bd.destination(arg); if (q.cx !== v.cx || q.cy !== v.cy || q.dir !== v.dir) errors.push('readBack: door destination ' + arg); }
    for (const [off, v] of this.au) if (rom[off] !== v) errors.push('readBack: song byte ' + off.toString(16));
    for (const [k, v] of this.pt) if (same(rom, PATCHES[k], PATCHES[k].nw) !== v) errors.push('readBack: patch ' + k);
    const bdt = new DT.EbData(rom);
    for (const [k, v] of this.rec) { const [tab, i, f] = k.split(','); if (bdt.get(tab, +i, f) !== v) errors.push('readBack: ' + tab + ' ' + i + ' ' + f); }
    const allowed = new Uint8Array(rom.length); for (const [o, n] of this._allowed()) allowed.fill(1, o, o + n);
    let changed = 0;
    for (let i = 0; i < rom.length; i++) if (rom[i] !== this.base[i]) { changed++; if (!allowed[i]) { errors.push('readBack: byte outside the map arrays changed at ' + i.toString(16)); break; } }
    if (!R.checksumOk(rom)) errors.push('readBack: header checksum');
    return { ok: !errors.length, errors, warnings: chk.warnings.map((w) => w.msg), rom, changedBytes: changed };
  };

  // --- project JSON (only the user's changes)
  P.project = function () {
    const o = { format: FORMAT, version: 1, rom: { size: this.base.length, crc32: root_crc(this.base) }, cells: {}, sectors: {}, npcs: {}, doors: {}, destinations: {}, records: {}, patches: {}, audio: {} };
    for (const [k, v] of this.mt) o.cells[k] = v;
    for (const [i, v] of this.pl) { const b = this.places[i]; o.npcs[b.ax + ',' + b.ay + ',' + b.i] = { npc: v.npc, x: v.x, y: v.y }; }
    for (const [i, v] of this.dr) { const b = this.doorList[i]; o.doors[b.ax + ',' + b.ay + ',' + b.i] = { cx: v.cx, cy: v.cy }; }
    for (const [a, v] of this.ds) o.destinations['$' + a.toString(16).toUpperCase().padStart(4, '0')] = { cx: v.cx, cy: v.cy, dir: v.dir };
    for (const [k, v] of this.sec) o.sectors[k] = v;
    for (const [k, v] of this.rec) { const p = k.split(','); o.records[p[0] + ':' + p[1] + ':' + p[2]] = v; }
    for (const [k, v] of this.pt) o.patches[k] = v;
    for (const [off, v] of this.au) o.audio['0x' + off.toString(16).toUpperCase()] = v;
    return o;
  };
  // Applies a project as one undo step. Returns the list of skipped entries (with reasons).
  P.loadProject = function (obj) {
    const skipped = [], ops = [];
    if (!obj || obj.format !== FORMAT) return ['not an EarthBound editor project'];
    for (const [k, id] of Object.entries(obj.sectors || {})) {
      const p = k.split(',').map(Number);
      if (p.length !== 2 || p[0] < 0 || p[0] >= M.SEC_COLS || p[1] < 0 || p[1] >= M.SEC_ROWS || !Number.isInteger(id) || id < 0 || id > 255) { skipped.push('sector ' + k); continue; }
      const old = this.map.sectorAttr(p[0], p[1]); if (old !== id) ops.push({ t: 'sec', sx: p[0], sy: p[1], old, nw: id });
    }
    for (const [k, id] of Object.entries(obj.cells || {})) {
      const p = k.split(',').map(Number);
      if (p.length !== 2 || p[0] < 0 || p[0] >= M.MAP_W || p[1] < 0 || p[1] >= M.MAP_H || !Number.isInteger(id) || id < 0 || id > 1023) { skipped.push('cell ' + k); continue; }
      const old = this.map.metatile(p[0], p[1]); if (old !== id) ops.push({ t: 'mt', x: p[0], y: p[1], old, nw: id });
    }
    for (const [k, v] of Object.entries(obj.npcs || {})) {
      const i = this.placeIndex.get(k);
      if (i === undefined || !v || typeof v !== 'object' || this._plReason(i, v)) { skipped.push('npc ' + k); continue; }
      const cur = this.placement(i);
      if (cur.npc !== v.npc || cur.x !== v.x || cur.y !== v.y) ops.push({ t: 'pl', i, old: { npc: cur.npc, x: cur.x, y: cur.y }, nw: { npc: v.npc, x: v.x, y: v.y } });
    }
    for (const [k, v] of Object.entries(obj.doors || {})) {
      const i = this.doorIndex.get(k);
      if (i === undefined || !v || typeof v !== 'object' || this._drReason(i, v)) { skipped.push('door ' + k); continue; }
      const cur = this.door(i); if (cur.cx !== v.cx || cur.cy !== v.cy) ops.push({ t: 'dr', i, old: { cx: cur.cx, cy: cur.cy }, nw: { cx: v.cx, cy: v.cy } });
    }
    for (const [k, v] of Object.entries(obj.destinations || {})) {
      const arg = /^\$[0-9A-Fa-f]{1,4}$/.test(k) ? parseInt(k.slice(1), 16) : -1;
      if (arg < 0 || !v || typeof v !== 'object' || this._dsReason(arg, v)) { skipped.push('destination ' + k); continue; }
      const cur = this.dest(arg); if (cur.cx !== v.cx || cur.cy !== v.cy || cur.dir !== v.dir) ops.push({ t: 'ds', arg, old: { cx: cur.cx, cy: cur.cy, dir: cur.dir }, nw: { cx: v.cx, cy: v.cy, dir: v.dir } });
    }
    for (const [k, v] of Object.entries(obj.records || {})) {
      const p = k.split(':'), tab = p[0], i = +p[1], f = p[2];
      if (p.length !== 3 || this._recReason(tab, i, f, v)) { skipped.push('record ' + k); continue; }
      const cur = this.data.get(tab, i, f); if (cur !== v) ops.push({ t: 'rec', tab, i, f, old: cur, nw: v });
    }
    for (const [k, v] of Object.entries(obj.audio || {})) {
      const off = /^0x[0-9A-Fa-f]{1,8}$/.test(k) ? parseInt(k, 16) : -1;
      if (this._auReason(off, v)) { skipped.push('audio ' + k); continue; }
      if (this.work[off] !== v) ops.push({ t: 'au', off, old: this.work[off], nw: v });
    }
    for (const [k, v] of Object.entries(obj.patches || {})) {
      if (typeof v !== 'boolean' || this._patchReason(k)) { skipped.push('patch ' + k); continue; }
      if (this.patchOn(k) !== v) ops.push({ t: 'patch', name: k, old: this.patchOn(k), nw: v });
    }
    this._apply(ops, true);
    return skipped;
  };
  function root_crc(b) { const C = typeof require !== 'undefined' ? require('./codec.js') : root.EBC; return C.crc32(b); }

  const api = { Model, FORMAT, PATCHES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBE = api;
})(typeof self !== 'undefined' ? self : this);
