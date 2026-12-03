// Sylvan Tale data model: decodes areas, graphics sets, palettes, patches, hero entries and object lists from the ROM.
// Port of tools/catalog.py + tools/objects.py (tests compare the two). Every table address is documented in
// docs/ARCHITECTURE.md (8A, 8B). Pure functions, no DOM.
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SYLC;
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.SYLR;
  const TX = typeof require !== 'undefined' ? require('./text.js') : root.SYLT;
  const SCR = typeof require !== 'undefined' ? require('./scripts.js') : root.SYLSCR;
  const TC = typeof require !== 'undefined' ? require('./typecode.js') : root.SYLTC;
  const TW = typeof require !== 'undefined' ? require('./tweaks.js') : root.SYLTW;
  const off = R.off;

  const AREA_COUNT = 125;
  const T = {
    area: [2, 0x678F], gfxSrc: [3, 0x40A5], areaSets: [21, 0xB0A6], patch: [2, 0x6B77], variant: [2, 0x6760],
    entry: [21, 0xB4F5], objects: [27, 0x8360], types: [3, 0x4399], palette: [7, 0xB283],
    collision: [21, 0xA122],   // 16 bytes per class (one per pixel column of a cell), see collisionMask
    music: [1, 0x76FC],      // one song id per area, read by the area-start routine $76EF (docs/AUDIO.md)
  };
  const COMMON_TILES = [22, 0x8000, 0x0180], VARIANT_BANK = 13, PALETTE_BANK = 7, OBJ_BANK = 27, MAX_OBJECTS = 32;
  const u16 = (rom, o) => rom[o] | (rom[o + 1] << 8);
  // valid values of the per-area music byte: 0 = leave the music alone, a song id $81-$9F, $D7 = fade out, $D8 = stop
  const musicValid = v => v === 0 || (v >= 0x81 && v <= 0x9F) || v === 0xD7 || v === 0xD8;

  function areaEntry(rom, i) {
    const o = off(T.area[0], T.area[1]) + i * 8;
    return { palPtr: u16(rom, o), bank: rom[o + 2], b3: rom[o + 3], tilesPtr: u16(rom, o + 4), mapPtr: u16(rom, o + 6), tableOffset: o };
  }

  function gfxSets(rom) {
    const sets = {};
    for (let id = 1; id <= 128; id++) {
      const o = off(T.gfxSrc[0], T.gfxSrc[1]) + (id - 1) * 3;
      const bank = rom[o], addr = u16(rom, o + 1), pos = off(bank, addr), r = C.decodeAsset(rom, pos);
      sets[id] = { id, bank, addr, mode: r.mode, data: r.data, romStart: pos, romEnd: r.end };
    }
    return sets;
  }

  function areaSets(rom) {
    const out = [], base = off(T.areaSets[0], T.areaSets[1]);
    for (let a = 0; a < AREA_COUNT; a++) {
      const p = u16(rom, base + a * 2); let o = off(21, p); const loads = [];
      while (rom[o] !== 0) { loads.push({ dest: rom[o], set: rom[o + 1] }); o += 2; }
      out.push({ ptr: p, loads });
    }
    return out;
  }

  // chain of palette records [first][byte count][GG colours] starting at bank 7 $B283
  function palettes(rom) {
    const recs = []; let p = T.palette[1];
    while (p < 0xB890) {
      const o = off(PALETTE_BANK, p), first = rom[o], cnt = rom[o + 1];
      if (cnt === 0 || cnt % 2 || first >= 32 || first * 2 + cnt > 64) break;
      recs.push({ addr: p, first, colours: readColours(rom, o + 2, cnt) });
      p += 2 + cnt;
    }
    return recs;
  }
  function readColours(rom, o, cnt) {
    const cols = [];
    for (let k = 0; k < cnt; k += 2) cols.push([rom[o + k] & 15, (rom[o + k] >> 4) & 15, rom[o + k + 1] & 15]);
    return cols;
  }

  function patches(rom) {
    const base = off(...T.patch), res = [];
    for (let a = 0; a < AREA_COUNT; a++) {
      let o = off(2, u16(rom, base + a * 2)); const entries = []; let end = 'ff';
      for (;;) {
        const f = rom[o];
        if (f === 0xFF) { o++; break; }
        if (f === 0xFE) { end = 'fe'; o++; break; }
        const n = rom[o + 1], mask = rom[o + 2]; o += 3;
        if (n & 0x80) { entries.push({ flag: 0xC000 + f, mask, replaceMap: { ptr: u16(rom, o), bank: rom[o + 2] } }); o += 3; }
        else { const ps = []; for (let k = 0; k < n; k++) { ps.push({ addr: u16(rom, o), value: rom[o + 2] }); o += 3; } entries.push({ flag: 0xC000 + f, mask, cellPatches: ps }); }
      }
      res.push({ entries, end });
    }
    return res;
  }

  // hero entry points: per area an array of 8-byte records (count = distance to the next distinct pointer / 8)
  function entries(rom) {
    const base = off(...T.entry), ptrs = [];
    for (let a = 0; a < AREA_COUNT; a++) ptrs.push(u16(rom, base + a * 2));
    const order = [...new Set(ptrs)].sort((x, y) => x - y), res = [];
    ptrs.forEach((p, a) => {
      const nxt = order.find(q => q > p), n = nxt !== undefined ? (nxt - p) >> 3 : 8, o = off(21, p), list = [];
      for (let i = 0; i < n; i++) {
        const q = o + 8 * i;
        list.push({ id: i, x: u16(rom, q), y: u16(rom, q + 2), dir: rom[q + 4], state: rom[q + 5], rest: [rom[q + 6], rom[q + 7]], romOffset: q });
      }
      res.push({ ptr: p, entries: list, tableOffset: base + a * 2 });
    });
    return res;
  }

  // object lists: header* count record*count. Returns per area { ptr, tableOffset, lists: { ptr -> list } }.
  function objectLists(rom) {
    const base = off(...T.objects), res = [];
    for (let a = 0; a < AREA_COUNT; a++) {
      const lists = {}, refs = {};
      const walk = (p, refOffset) => {
        (refs[p] = refs[p] || []).push(refOffset);
        if (lists[p]) return;
        let o = off(OBJ_BANK, p); const conds = [];
        while (rom[o] === 0xFF) { conds.push({ flag: 0xC000 + rom[o + 1], mask: rom[o + 2], ptr: u16(rom, o + 3), ptrOffset: o + 3 }); o += 5; }
        const n = rom[o], records = [];
        for (let i = 0; i < n; i++) {
          const q = o + 1 + 8 * i, t = rom[q];
          records.push({ pending: !!(t & 0x80), type: t & 0x7F, p1: rom[q + 1], p2: rom[q + 2], p3: rom[q + 3], x: u16(rom, q + 4), y: u16(rom, q + 6) });
        }
        lists[p] = { ptr: p, conds, records, romStart: off(OBJ_BANK, p), romEnd: o + 1 + 8 * n };
        conds.forEach(c => walk(c.ptr, c.ptrOffset));
      };
      const p = u16(rom, base + a * 2);
      walk(p, base + a * 2);
      for (const k in lists) lists[k].refs = refs[k];
      res.push({ ptr: p, tableOffset: base + a * 2, lists });
    }
    return res;
  }

  function typeTable(rom, max) {
    const base = off(...T.types), out = [];
    for (let t = 0; t <= max; t++) {
      const h = u16(rom, base + 2 * t);
      out.push({ type: t, handler: h & 0x8000 ? h & 0x7FFF : h, space: h & 0x8000 ? 'bank3' : h >= 0x4000 ? 'bank1' : 'fixed', null: h === 0x186D });
    }
    return out;
  }

  // Collision classes (docs/ARCHITECTURE.md 8A.5): the property byte of a metatile (low 6 bits) selects 16 bytes, one per pixel column x of the 16x16 cell:
  // $FF = open, t < $80 = solid for rows y < t, t >= $80 = solid for rows y >= t-$80. Returns 64 masks of 256 bytes (1 = solid, index y*16+x).
  function collisionMasks(rom) {
    const base = off(...T.collision), out = [];
    for (let c = 0; c < 64; c++) {
      const m = new Uint8Array(256);
      for (let x = 0; x < 16; x++) { const t = rom[base + 16 * c + x]; if (t === 0xFF) continue; for (let y = 0; y < 16; y++) if (t & 0x80 ? y >= (t & 0x7F) : y < t) m[y * 16 + x] = 1; }
      out.push(m);
    }
    out[0].fill(0);                  // class 0 is never looked up: open
    return out;
  }

  // Everything for one area: tileset, metatile table, property table, map, palette, patch-resolved variant maps
  function decodeArea(rom, i) {
    const e = areaEntry(rom, i), bank = e.bank, pos = off(bank, e.tilesPtr);
    const ts = C.decodeAsset(rom, pos);
    const A = C.lzssDecode(rom, ts.end), B = C.lzssDecode(rom, A.end);
    const mpos = off(bank, e.mapPtr), w = rom[mpos], h = rom[mpos + 1];
    const M = C.lzssDecode(rom, mpos + 2);
    const po = off(PALETTE_BANK, e.palPtr), first = rom[po], cnt = rom[po + 1];
    return {
      index: i, bank, tableOffset: e.tableOffset, mapPtr: e.mapPtr, width: w, height: h, tilesetMode: ts.mode, tileset: ts.data, metatiles: A.data, props: B.data, cells: M.data,
      paletteFirst: first, palette: readColours(rom, po + 2, cnt), palPtr: e.palPtr,
      rom: { tilesStart: pos, layersEnd: B.end, mapStart: mpos, mapEnd: M.end, mapSlot: M.end - mpos },
    };
  }

  // The whole ROM as one model (used by the editor and the tests)
  function load(rom) {
    const sets = gfxSets(rom), as = areaSets(rom), pal = palettes(rom), pt = patches(rom), en = entries(rom), ol = objectLists(rom);
    const common = C.decodeAsset(rom, off(COMMON_TILES[0], COMMON_TILES[1])).data;
    const users = {};                                   // an object list can be referenced by several areas (53 and 54 share one)
    ol.forEach((x, a) => { for (const p in x.lists) (users[p] = users[p] || new Set()).add(a); });
    ol.forEach(x => { for (const p in x.lists) x.lists[p].shared = users[p].size > 1; });
    const areas = [];
    for (let i = 0; i < AREA_COUNT; i++) {
      const a = decodeArea(rom, i);
      a.gfxLoads = as[i].loads; a.patches = pt[i].entries; a.patchEnd = pt[i].end;
      a.music = rom[off(...T.music) + i]; a.musicOffset = off(...T.music) + i;
      a.entries = en[i].entries; a.entryTableOffset = en[i].tableOffset; a.objectLists = ol[i].lists; a.objectMain = ol[i].ptr; a.objectTableOffset = ol[i].tableOffset;
      areas.push(a);
    }
    const variants = [0, 1, 2].map(k => { const p = u16(rom, off(...T.variant) + k * 2); return C.lzssDecode(rom, off(VARIANT_BANK, p)).data; });
    const scripts = SCR.listing(rom), starts = new Set(); scripts.forEach(b => b.ops.forEach(o => starts.add(o.addr)));
    const typeInfo = TC.typeInfo(rom), presetInfo = TC.presetInfo(rom);
    return { rom, sets, palettes: pal, common, collision: collisionMasks(rom), areas, variants, scripts, scriptCtx: { starts, messages: TX.MSG_COUNT, areas: AREA_COUNT, entryOk: (a, e) => !!(areas[a] && areas[a].entries[e] && areas[a].entries[e].dir !== 0xFF) }, types: typeTable(rom, 0x78), text: TX.load(rom),
      typeInfo, presetInfo, statSites: statSites(typeInfo, presetInfo), tweaks: TW.read(rom) };
  }

  // Editable enemy-stat bytes (health +$22 / contact damage +$26 immediates in the object code, or the `ld a,n` before `call ContactHurtHero`;
  // docs/DESIGN.md 3.5d), keyed by the byte's "bank:ADDR" (CPU address): { key, bank, addr, offset, field, value, via, types: [type],
  // presets: [[area, slot]] (scene objects / bosses), child: state address | null, read: true / false (types: the code reads the field or not) /
  // null (scene presets without a reader found: unknown) }. One byte can serve several types ($63 / $64 run the same first state).
  function statSites(typeInfo, presetInfo) {
    const out = {};
    const take = (owner, top) => [top].concat(top.children).forEach((slot, k) => ['health', 'contact', 'direct'].forEach(f => (slot[f] || []).forEach(s => {
      if (s.offset === null) return;
      const field = f === 'health' ? 'health' : 'contact', bank = s.offset < 0x4000 ? 0 : s.offset >> 14, addr = bank ? 0x4000 + (s.offset & 0x3FFF) : s.offset;
      const key = bank + ':' + addr.toString(16).toUpperCase().padStart(4, '0');
      const o = out[key] || (out[key] = { key, bank, addr, offset: s.offset, field, value: s.value, types: [], presets: [], child: k ? slot.addr : null, via: s.via, read: owner.type !== undefined ? false : null });
      if (owner.type !== undefined && !o.types.includes(owner.type)) o.types.push(owner.type);
      if (owner.users) owner.users.forEach(u => { if (!o.presets.some(x => x[0] === u[0] && x[1] === u[1])) o.presets.push(u); });
      if (f === 'direct' || slot.reads[field].length) o.read = true;
    })));
    typeInfo.forEach(t => { if (!t.null) take({ type: t.type }, t); });
    (presetInfo || []).forEach(p => { if (!p.null) take({ users: p.users }, p); });
    return out;
  }
  // who a stat byte belongs to, for messages: "type $56 / $59", "scene object area 100 slot 0" (+ "(child state $xxxx)")
  function statOwner(s) {
    const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
    const t = s.types.length ? 'type ' + s.types.map(x => '$' + hx(x)).join(' / ') : '';
    const p = s.presets.length ? 'scene object ' + s.presets.map(u => `area ${u[0]} slot ${u[1]}`).join(', ') : '';
    return [t, p].filter(Boolean).join(', ') + (s.child ? ` (child state $${hx(s.child, 4)})` : '');
  }

  // VRAM image for an area: common tiles, the area's graphics sets, then its tileset at $2000 (tile numbers 256+)
  function buildVram(model, area) {
    const v = new Uint8Array(0x4000);
    v.set(model.common, COMMON_TILES[2]);
    for (const l of area.gfxLoads) v.set(model.sets[l.set].data, l.dest * 32);
    v.set(area.tileset, 0x2000);
    return v;
  }

  // 32-entry RGB palette (4-bit channels): BG colours from the area's record, 16..31 = global sprite palette
  function buildPalette(model, area) {
    const pal = new Array(32).fill(null).map(() => [0, 0, 0]);
    area.palette.forEach((c, k) => { if (area.paletteFirst + k < 32) pal[area.paletteFirst + k] = c; });
    model.palettes[0].colours.forEach((c, k) => { pal[16 + k] = c; });
    return pal;
  }

  const api = { AREA_COUNT, T, musicValid, collisionMasks, COMMON_TILES, OBJ_BANK, MAX_OBJECTS, VARIANT_BANK, PALETTE_BANK, u16, areaEntry, gfxSets, areaSets, palettes, patches, entries,
    objectLists, typeTable, statSites, statOwner, decodeArea, load, buildVram, buildPalette };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYL = api;
})(typeof self !== 'undefined' ? self : this);
