// Editing model, project files and the ROM builder for the Sylvan Tale map editor.
// An "edit state" of an area = { cells, lists: { listPtr: [records] }, entries: [{x,y,dir,state}], music } (deep copies of the decoded data).
// music = the byte of the per-area song table (bank 1 $76FC, docs/AUDIO.md), written in place.
// build() writes the changes into a copy of the cart:
//   map cells     re-encoded (optimal LZSS) into the original slot; the encoder never exceeded the original size on the 125 stock maps,
//                 an edit that does not fit is rejected with the exact numbers
//   hero entries  in place (fixed 8-byte records)
//   area music    the one byte of the area's song table entry
//   object lists  in place when the list does not grow and is not shared, otherwise copied into the free space of bank 27 and the
//                 pointer (area table word or conditional header) of THIS area is redirected
//   messages      (optional 4th argument { id: text }) in place when they fit, otherwise into free gaps of bank 7's string area (text.js)
//   scripts       (optional 5th argument { opAddress: [bytes] }) in-place replacement of single event-script ops by ops of the same length (scripts.js)
//   code          (optional 6th argument { stats: { "bank:ADDR": value } }) enemy health / contact damage: the immediate byte of the
//                 instruction that sets it (model.statSites, decoded from the object code by typecode.js), written in place after checking
//                 that the cart still holds the stock value there; { tweaks: { id: value } } game tweaks (tweaks.js: verified code constants,
//                 each site checked against the documented stock instruction before writing)
// The header checksum is recomputed. Nothing from the game is embedded in this file.
//
// build() is the one gate every saved ROM passes, whatever the source of the edits (the UI, a project file): validate() refuses values that cannot
// be written, gameChecks() refuses edits the game would crash on or trap the hero with (only what differs from the stock game: its own quirks are
// left alone), maps shared by several areas stay correct for each of them, and the finished ROM is decoded again and compared with what was asked for.
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SYLC;
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.SYLR;
  const S = typeof require !== 'undefined' ? require('./sylvan.js') : root.SYL;
  const T = typeof require !== 'undefined' ? require('./text.js') : root.SYLT;
  const SCR = typeof require !== 'undefined' ? require('./scripts.js') : root.SYLSCR;
  const TW = typeof require !== 'undefined' ? require('./tweaks.js') : root.SYLTW;
  const FORMAT = 'sylvan-tale-editor-project';

  const cloneRecords = rs => rs.map(r => ({ pending: !!r.pending, type: r.type, p1: r.p1, p2: r.p2, p3: r.p3, x: r.x, y: r.y }));
  const cloneEntries = es => es.map(e => ({ x: e.x, y: e.y, dir: e.dir, state: e.state }));

  function cloneEdit(area) {
    const lists = {};
    for (const p in area.objectLists) lists[p] = cloneRecords(area.objectLists[p].records);
    return { cells: Uint8Array.from(area.cells), lists, entries: cloneEntries(area.entries), music: area.music };
  }

  const sameRecords = (a, b) => a.length === b.length && a.every((r, i) => r.pending === b[i].pending && r.type === b[i].type &&
    r.p1 === b[i].p1 && r.p2 === b[i].p2 && r.p3 === b[i].p3 && r.x === b[i].x && r.y === b[i].y);
  const sameEntries = (a, b) => a.length === b.length && a.every((e, i) => e.x === b[i].x && e.y === b[i].y && e.dir === b[i].dir && e.state === b[i].state);

  // which parts of an edit differ from the ROM data: { cells, lists: [ptr], entries } (falsy parts = unchanged)
  function changes(area, edit) {
    const ch = { cells: !(edit.cells.length === area.cells.length && edit.cells.every((v, i) => v === area.cells[i])), lists: [], entries: !sameEntries(edit.entries, area.entries), music: edit.music !== area.music };
    for (const p in edit.lists) if (!sameRecords(edit.lists[p], area.objectLists[p].records)) ch.lists.push(+p);
    return ch;
  }
  const isChanged = ch => ch.cells || ch.entries || ch.music || ch.lists.length > 0;

  // ---- project file (only the differences) ----
  // only the messages whose text differs from the ROM
  function changedTexts(model, texts) {
    const out = {};
    for (const k in texts || {}) if (model.text.messages[k] && texts[k] !== model.text.messages[k].text) out[k] = texts[k];
    return out;
  }

  // event-script ops whose bytes differ from the ROM: { address: [bytes] }
  const opAt = (model, addr) => { for (const b of model.scripts) for (const o of b.ops) if (o.addr === addr) return o; return null; };
  function changedScripts(model, scripts) {
    const out = {};
    for (const k in scripts || {}) { const o = opAt(model, +k); if (o && !(o.bytes.length === scripts[k].length && o.bytes.every((v, i) => v === scripts[k][i]))) out[k] = scripts[k]; }
    return out;
  }
  const hexBytes = bs => bs.map(v => v.toString(16).padStart(2, '0')).join('');

  // enemy-stat bytes whose value differs from the ROM: { "bank:ADDR": value }
  function changedStats(model, stats) {
    const out = {};
    for (const k in stats || {}) { const s = model.statSites[k]; if (s && stats[k] !== s.value) out[k] = stats[k]; }
    return out;
  }
  // game tweaks whose value differs from the stock one: { id: value } (tweaks the ROM does not support are kept so the build can refuse them)
  function changedTweaks(model, tweaks) {
    const out = {};
    for (const id in tweaks || {}) { const st = model.tweaks && model.tweaks[id]; if (!st || !st.ok || !TW.same(tweaks[id], st.stock)) out[id] = tweaks[id]; }
    return out;
  }
  const statKeyOrder = (a, b) => { const [ba, aa] = a.split(':'), [bb, ab] = b.split(':'); return (+ba - +bb) || (parseInt(aa, 16) - parseInt(ab, 16)); };
  // problems of one stat value that make the builder refuse it (range); the game-level checks (health 0, unread fields) are in problems.js
  function validateStat(model, key, v) {
    const s = model.statSites[key];
    if (!s) return ['no health / contact-damage byte at ' + key];
    if (!(Number.isInteger(v) && v >= 0 && v <= 255)) return [`${s.field === 'health' ? 'health' : 'contact damage'} at ${key} must be 0-255 (got ${v})`];
    return [];
  }

  function toProject(model, edits, texts, scripts, code) {
    const out = { format: FORMAT, version: 1, rom: { crc32: R.KNOWN_CRC }, areas: {} };
    const tw = changedTweaks(model, code && code.tweaks); if (Object.keys(tw).length) out.tweaks = tw;
    const st = changedStats(model, code && code.stats); if (Object.keys(st).length) { out.stats = {}; Object.keys(st).sort(statKeyOrder).forEach(k => { out.stats[k] = st[k]; }); }
    const ct = changedTexts(model, texts); if (Object.keys(ct).length) out.texts = ct;
    const cs = changedScripts(model, scripts); if (Object.keys(cs).length) { out.scripts = {}; Object.keys(cs).sort((a, b) => a - b).forEach(k => { out.scripts['$' + (+k).toString(16).toUpperCase()] = hexBytes(cs[k]); }); }
    for (const a in edits) {
      const area = model.areas[a], ch = changes(area, edits[a]);
      if (!isChanged(ch)) continue;
      const e = {};
      if (ch.cells) e.cells = Array.from(edits[a].cells);
      if (ch.lists.length) { e.lists = {}; ch.lists.forEach(p => e.lists[p] = edits[a].lists[p]); }
      if (ch.entries) e.entries = edits[a].entries;
      if (ch.music) e.music = edits[a].music;
      out.areas[a] = e;
    }
    return out;
  }

  function fromProject(model, proj) {
    if (!proj || proj.format !== FORMAT) throw new Error('not a Sylvan Tale editor project file');
    if (proj.version !== 1) throw new Error('unsupported project version ' + proj.version);
    const edits = {};
    for (const a in proj.areas) {
      const area = model.areas[a];
      if (!area) throw new Error('project refers to unknown area ' + a);
      const e = cloneEdit(area), pe = proj.areas[a];
      if (pe.cells) {
        if (pe.cells.length !== area.cells.length) throw new Error(`area ${a}: map has ${pe.cells.length} cells, expected ${area.cells.length}`);
        if (!Array.from(pe.cells).every(v => Number.isInteger(v) && v >= 0 && v <= 255)) throw new Error(`area ${a}: a map cell is not a byte`);   // Uint8Array.from would wrap it silently
        e.cells = Uint8Array.from(pe.cells);
      }
      if (pe.lists) for (const p in pe.lists) { if (!(p in e.lists)) throw new Error(`area ${a}: unknown object list ${p}`); e.lists[p] = cloneRecords(pe.lists[p]); }
      if (pe.entries) { if (pe.entries.length !== area.entries.length) throw new Error(`area ${a}: entry count changed`); e.entries = cloneEntries(pe.entries); }
      if ('music' in pe) e.music = pe.music;
      const bad = validate(model, a, e); if (bad.length) throw new Error(`area ${a}: ` + bad.join('; '));
      edits[a] = e;
    }
    return edits;
  }

  function textsFromProject(model, proj) {
    const out = {};
    for (const k in proj.texts || {}) {
      if (!model.text.messages[k]) throw new Error('project refers to unknown message ' + k);
      if (typeof proj.texts[k] !== 'string') throw new Error('message ' + k + ' is not a string');
      try { T.encode(proj.texts[k]); } catch (e) { throw new Error('message ' + k + ': ' + e.message); }
      out[k] = proj.texts[k];
    }
    return out;
  }

  // { stats: { key: value } } from a project file (keys must be stat bytes of this ROM)
  function codeFromProject(model, proj) {
    const stats = {};
    for (const k in proj.stats || {}) {
      if (!model.statSites[k]) throw new Error('project refers to ' + k + ', which is not a health / contact-damage byte of this ROM');
      const bad = validateStat(model, k, proj.stats[k]); if (bad.length) throw new Error(bad.join('; '));
      stats[k] = proj.stats[k];
    }
    const tweaks = {};
    for (const id in proj.tweaks || {}) {
      if (!TW.byId[id]) throw new Error('project refers to an unknown game tweak ' + id);
      const bad = TW.validate(id, proj.tweaks[id]); if (bad.length) throw new Error(bad.join('; '));
      if (!model.tweaks[id].ok) throw new Error(`game tweak ${id} is not available on this ROM: ${model.tweaks[id].reason}`);
      tweaks[id] = Array.isArray(proj.tweaks[id]) ? proj.tweaks[id].slice() : proj.tweaks[id];
    }
    return { stats, tweaks };
  }

  function scriptsFromProject(model, proj) {
    const out = {};
    for (const k in proj.scripts || {}) {
      const addr = parseInt(k.replace('$', ''), 16), o = opAt(model, addr), hx = proj.scripts[k];
      if (!o) throw new Error('project refers to script address ' + k + ', which is not the start of an op');
      if (typeof hx !== 'string' || !/^([0-9a-f]{2})+$/i.test(hx)) throw new Error('script op ' + k + ' is not a hex string');
      const bytes = hx.match(/../g).map(x => parseInt(x, 16));
      if (bytes.length !== o.len) throw new Error(`script op ${k} must stay ${o.len} bytes (got ${bytes.length})`);
      const bad = SCR.validate(bytes, addr, model.scriptCtx); if (bad.length) throw new Error(`script op ${k}: ` + bad.join('; '));
      out[addr] = bytes;
    }
    return out;
  }

  // ---- validation (returns a list of problems) ----
  function validate(model, a, edit) {
    const area = model.areas[a], bad = [], b8 = v => Number.isInteger(v) && v >= 0 && v <= 255, b16 = v => Number.isInteger(v) && v >= 0 && v <= 0xFFFF;
    if (edit.cells.length !== area.cells.length) bad.push(`the map has ${edit.cells.length} cells, the area needs ${area.cells.length}`);
    edit.cells.forEach((v, i) => { if (!b8(v)) bad.push('map cell ' + i + ' out of range'); });
    for (const p in edit.lists) {
      const rs = edit.lists[p];
      if (rs.length < 1) bad.push(`object list $${(+p).toString(16)} must keep at least one record (a count of 0 would make the game copy 256 records; use a non-pending record)`);
      if (rs.length > S.MAX_OBJECTS) bad.push(`object list $${(+p).toString(16)} has ${rs.length} records, the game holds at most ${S.MAX_OBJECTS}`);
      // the type table has model.types.length words: a larger type makes the game jump through whatever follows the table
      rs.forEach((r, i) => { if (!(Number.isInteger(r.type) && r.type >= 0 && r.type < model.types.length && b8(r.p1) && b8(r.p2) && b8(r.p3) && b16(r.x) && b16(r.y))) bad.push(`object ${i} of list $${(+p).toString(16)} has an out-of-range field`); });
    }
    if (!S.musicValid(edit.music)) bad.push('music id $' + (+edit.music).toString(16) + ' is not 0, a song ($81-$9F), $D7 (fade out) or $D8 (stop)');
    edit.entries.forEach((e, i) => { if (!(b16(e.x) && b16(e.y) && b8(e.dir) && b8(e.state))) bad.push('hero entry ' + i + ' has an out-of-range field'); });
    return bad;
  }

  // ---- what the game would trip over (the stock game's own quirks are left alone) ----
  const LINK_TYPES = new Set([1, 2, 3, 4, 6, 14, 37, 68]);            // p2 = destination area, p3 = hero entry (world.js)
  const SCRIPT_TABLE_TYPES = new Set([11, 16, 24, 25, 32, 41, 50]);   // a parameter indexes a table of script addresses (text.js recordScript)
  const HERO_DIRS = [0, 1, 2, 4, 8];                                  // PlaceHero: 0 means down
  // PlaceHero jumps through an 8-word table with the start state. 0 freezes the hero for the opening scene, 5 is only on a placeholder entry: stock values stay, new ones are 1-4.
  const HERO_STATES = [1, 2, 3, 4];
  const CLASS_SOLID = 1;                                              // collision class solid in every row and column (docs/ARCHITECTURE.md 8A.5)
  const hx2 = v => v.toString(16).toUpperCase().padStart(2, '0');
  const recKey = r => [!!r.pending, r.type, r.p1, r.p2, r.p3, r.x, r.y].join();

  // indices of the records of an edited list that are not stock records of that list (moved, changed or added)
  function nonStockRecords(area, ptr, records) {
    const left = {}, out = new Set(), list = area.objectLists[ptr];
    (list ? list.records : []).forEach(r => { const k = recKey(r); left[k] = (left[k] || 0) + 1; });
    records.forEach((r, i) => { const k = recKey(r); if (left[k]) left[k]--; else out.add(i); });
    return out;
  }
  // object parameters the stock game uses itself are fine for that type anywhere (type 50 with p3 = 0 is in the game, though its p3 selects no script)
  const stockCombos = new WeakMap();
  const paramKey = r => [r.type, r.p1, r.p2, r.p3].join();
  function stockParams(model) {
    let s = stockCombos.get(model);
    if (!s) { s = new Set(); model.areas.forEach(A => { for (const p in A.objectLists) A.objectLists[p].records.forEach(r => s.add(paramKey(r))); }); stockCombos.set(model, s); }
    return s;
  }
  // parameters for a new object: the first active record of that type in the game (p1-p3 are links or table indices for many types, 0 is not valid for all)
  function defaultParams(model, type) {
    for (const A of model.areas) for (const p in A.objectLists) for (const r of A.objectLists[p].records) if (r.pending && r.type === type) return { p1: r.p1, p2: r.p2, p3: r.p3 };
    return { p1: 0, p2: 0, p3: 0 };
  }
  // an area whose map is the same block in the cartridge
  const mapSharers = (model, a) => model.areas.map((A, i) => i).filter(i => i !== a && model.areas[i].rom.mapStart === model.areas[a].rom.mapStart);

  // items { sev: 'error' (the builder refuses) | 'warn' (Problems tab only), cat, key, text, target } for one edited area
  function gameChecks(model, a, edit) {
    const area = model.areas[a], out = [], N = model.areas.length, W = area.width, H = area.height, w = W * 16, h = H * 16;
    const item = (sev, cat, key, target, text) => out.push({ sev, cat, key: `check:${a}:${key}`, target, text });

    const nMeta = area.metatiles.length >> 3; let first = -1, count = 0;
    edit.cells.forEach((v, i) => { if (v >= nMeta && v !== area.cells[i]) { count++; if (first < 0) first = i; } });
    if (count) item('error', 'map', 'meta', { kind: 'cell', area: a, x: first % W, y: (first / W) | 0 }, `${count} cell${count === 1 ? '' : 's'} use a metatile the area does not have (it has ${nMeta}; first at (${first % W},${(first / W) | 0}))`);

    for (const p in edit.lists) {
      const rs = edit.lists[p], fresh = nonStockRecords(area, p, rs);
      rs.forEach((r, i) => {
        if (!fresh.has(i) || !r.pending) return;      // inactive records never spawn
        const target = { kind: 'obj', area: a, list: +p, index: i }, who = `object #${i} ($${hx2(r.type)})`;
        if (r.x > w || r.y > h) item('error', 'object', `off:${p}:${i}`, target, `${who} at (${r.x},${r.y}) is outside the ${w}×${h} map`);
        if (LINK_TYPES.has(r.type)) {
          const D = model.areas[r.p2];
          if (!D) item('error', 'link', `link:${p}:${i}`, target, `${who} leads to area ${r.p2}, which does not exist (0-${N - 1})`);
          else if (!D.entries[r.p3]) item('error', 'link', `link:${p}:${i}`, target, `${who} leads to area ${r.p2} entry E${r.p3}, which does not exist (area ${r.p2} has ${D.entries.length})`);
          else if (D.entries[r.p3].dir === 0xFF) item('error', 'link', `link:${p}:${i}`, target, `${who} leads to area ${r.p2} entry E${r.p3}, which is an unused placeholder`);
        }
        if (SCRIPT_TABLE_TYPES.has(r.type) && T.recordScript(r, model.rom) === null && !stockParams(model).has(paramKey(r))) item('error', 'object', `script:${p}:${i}`, target, `${who}: parameters ${r.p1}, ${r.p2}, ${r.p3} select no script for this type (the game would run whatever follows its table)`);
      });
    }

    const solid = (x, y) => ((area.props[edit.cells[y * W + x]] || 0) & 0x3F) === CLASS_SOLID;
    const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const STEPS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    edit.entries.forEach((e, i) => {
      const st = area.entries[i], moved = e.x !== st.x || e.y !== st.y, target = { kind: 'ent', area: a, i };
      if (e.dir !== st.dir && !HERO_DIRS.includes(e.dir)) item('error', 'entry', `dir:${i}`, target, `hero entry E${i}: facing ${e.dir} is not 1 (up), 2 (down), 4 (left), 8 (right) or 0 (default)`);
      if (e.state !== st.state && !HERO_STATES.includes(e.state)) item('error', 'entry', `state:${i}`, target, `hero entry E${i}: start state ${e.state} is not one of ${HERO_STATES.join(', ')}`);
      if (e.x > w || e.y > h) { if (moved) item('error', 'entry', `off:${i}`, target, `hero entry E${i} at (${e.x},${e.y}) is outside the ${w}×${h} map`); return; }
      const cx = Math.min(W - 1, e.x >> 4), cy = Math.min(H - 1, e.y >> 4);
      const touched = moved || STEPS.some(([dx, dy]) => inMap(cx + dx, cy + dy) && edit.cells[(cy + dy) * W + cx + dx] !== area.cells[(cy + dy) * W + cx + dx]);
      if (!touched || !solid(cx, cy)) return;
      // measured in the game: a hero placed in a solid cell surrounded by solid cells cannot leave it; next to an open cell it can, the stock game does that for walk-ins
      if (STEPS.slice(1).every(([dx, dy]) => inMap(cx + dx, cy + dy) && solid(cx + dx, cy + dy))) item('error', 'entry', `trap:${i}`, target, `hero entry E${i} at (${e.x},${e.y}) is inside solid ground: the hero cannot get out`);
      else item('warn', 'entry', `solid:${i}`, target, `hero entry E${i} at (${e.x},${e.y}) is on a solid cell: fine for a walk-in towards an open cell, otherwise the hero may be stuck`);
    });
    return out;
  }

  function serializeList(conds, records) {
    const out = [];
    conds.forEach(c => out.push(0xFF, c.flag & 255, c.mask, c.ptr & 255, c.ptr >> 8));
    out.push(records.length);
    records.forEach(r => out.push((r.pending ? 0x80 : 0) | r.type, r.p1, r.p2, r.p3, r.x & 255, r.x >> 8, r.y & 255, r.y >> 8));
    return Uint8Array.from(out);
  }

  // map block size check for the UI: { used, slot, fits (in place), moves (fits after being copied to the bank's free space), free,
  // sharedWith (areas that use the same block and would keep the old map: the edited map then needs its own copy in the free space) }
  function mapFit(area, cells, model, edits) {
    const used = C.lzssEncode(cells).length + 2, slot = area.rom.mapSlot, free = model ? freeBytes(model, area.bank) : 0;
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const edited = !same(cells, area.cells);
    const sharedWith = edited && model ? mapSharers(model, area.index).filter(i => !same((edits && edits[i] ? edits[i] : model.areas[i]).cells, cells)) : [];
    const keepsOld = sharedWith.some(i => same((edits && edits[i] ? edits[i] : model.areas[i]).cells, area.cells));   // another map must stay in the slot
    const inSlot = used <= slot && !keepsOld;
    return { used, slot, fits: inSlot, moves: !inSlot && used <= free, free, sharedWith };
  }

  // free space for relocated object lists: after the last stock list in bank 27 up to the end of the bank (all $FF in the stock cart)
  // (a small "empty" list at $A0BF, used by three spare table words, sits behind the last real list, so scan back from the bank end)
  function freeRegion(model) {
    let end = 0;
    model.areas.forEach(a => { for (const p in a.objectLists) end = Math.max(end, a.objectLists[p].romEnd); });
    const bankEnd = (S.OBJ_BANK + 1) * R.BANK, rom = model.rom;
    let last = bankEnd - 1; while (last > end && rom[last] === 0xFF) last--;
    return { start: Math.max(end, last + 1), end: bankEnd };
  }

  // trailing run of $FF at the end of an area bank (padding in the stock cart); the first two bytes are left alone as a safety margin
  function bankFree(model, bank, alloc) {
    if (!alloc) alloc = {};
    if (!alloc[bank]) {
      const rom = model.rom, end = (bank + 1) * R.BANK; let last = end - 1;
      while (last >= bank * R.BANK && rom[last] === 0xFF) last--;
      alloc[bank] = { next: last + 1 + 2, end };
    }
    return alloc[bank];
  }
  function freeBytes(model, bank) { const f = bankFree(model, bank); return Math.max(0, f.end - f.next); }

  const eqBytes = (a, b) => { if (a === b) return true; if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

  // decode the finished ROM and compare it with what was asked for: the last line of defence against a mistake in the builder itself
  function readBack(out, model, edits, texts, scripts) {
    const bad = []; let M2;
    try { M2 = S.load(out); } catch (e) { return ['the finished ROM does not decode: ' + e.message]; }
    if (!R.identify(out).checksumOk) bad.push('the header checksum is wrong');
    model.areas.forEach((A, i) => {
      const B = M2.areas[i], E = edits[i], who = `area ${i}`;
      if (!eqBytes(B.cells, E ? E.cells : A.cells)) bad.push(`${who}: the map reads back different`);
      if (!eqBytes(B.metatiles, A.metatiles) || !eqBytes(B.props, A.props) || !eqBytes(B.tileset, A.tileset)) bad.push(`${who}: the graphics changed`);
      if (B.music !== (E ? E.music : A.music)) bad.push(`${who}: the music reads back different`);
      if (!sameEntries(B.entries, E ? E.entries : A.entries)) bad.push(`${who}: the hero entries read back different`);
      const seen = new Set();
      const walk = (pa, pb) => {                     // lists can move: follow the main list and the conditional ones side by side
        if (seen.has(pa)) return; seen.add(pa);
        const la = A.objectLists[pa], lb = B.objectLists[pb], want = E && E.lists[pa] ? E.lists[pa] : la.records;
        if (!lb || !sameRecords(lb.records, want)) { bad.push(`${who}: object list $${pa.toString(16)} reads back different`); return; }
        la.conds.forEach((c, k) => { if (lb.conds[k]) walk(c.ptr, lb.conds[k].ptr); else bad.push(`${who}: a conditional list header is gone`); });
      };
      walk(A.objectMain, B.objectMain);
    });
    model.text.messages.forEach((m, k) => {
      let want = m.raw; if (texts && k in texts) { try { want = T.encode(texts[k]); } catch (e) { return; } }
      if (!eqBytes(M2.text.messages[k].raw, want)) bad.push(`message ${k} reads back different`);
    });
    const ops = new Map(); M2.scripts.forEach(b => b.ops.forEach(o => ops.set(o.addr, o)));
    model.scripts.forEach(b => b.ops.forEach(o => { const g = ops.get(o.addr), w = scripts && scripts[o.addr] ? scripts[o.addr] : o.bytes; if (!g || !eqBytes(g.bytes, w)) bad.push(`script op $${o.addr.toString(16)} reads back different`); }));
    return bad;
  }

  function build(rom, model, edits, texts, scripts, code) {
    const out = new Uint8Array(rom), report = { areas: {}, relocated: [], mapsRelocated: [], freeUsed: 0, errors: [] }, bankAlloc = {};
    const fr = freeRegion(model); let alloc = fr.start;
    for (let o = fr.start; o < fr.end; o++) if (rom[o] !== 0xFF) throw new Error('bank 27 free space is not empty at 0x' + o.toString(16) + ': unexpected ROM version');
    const good = [];        // the areas that pass the checks
    for (const a of Object.keys(edits).map(Number).sort((x, y) => x - y)) {
      const area = model.areas[a], edit = edits[a], ch = changes(area, edit);
      if (!isChanged(ch)) continue;
      const bad = validate(model, a, edit);
      if (bad.length) { report.errors.push(`area ${a}: ` + bad.join('; ')); continue; }
      const refused = gameChecks(model, a, edit).filter(c => c.sev === 'error');
      if (refused.length) { refused.forEach(c => report.errors.push(`area ${a}: ${c.text}`)); continue; }
      report.areas[a] = {}; good.push({ a, area, edit, ch });
    }
    // maps: areas that share a block in the cartridge are handled together. Each different map needs its own place: an area that keeps the stock map keeps
    // the slot, so the edited maps go to the free space of the bank; areas edited alike share one copy.
    const doneGroup = new Set();
    for (const g of good) {
      if (!g.ch.cells || doneGroup.has(g.area.rom.mapStart)) continue;
      const area = g.area; doneGroup.add(area.rom.mapStart);
      const members = [g.a, ...mapSharers(model, g.a)].sort((x, y) => x - y), byCells = new Map(), stockKey = area.cells.join();
      members.forEach(m => { const e = good.find(x => x.a === m), cells = e ? e.edit.cells : model.areas[m].cells, k = cells.join(); if (!byCells.has(k)) byCells.set(k, { cells, members: [] }); byCells.get(k).members.push(m); });
      let slotFree = !byCells.has(stockKey);
      for (const [k, c] of byCells) {
        if (k === stockKey) continue;
        const stream = C.lzssEncode(c.cells), block = new Uint8Array(stream.length + 2), first = c.members[0];
        block[0] = area.width; block[1] = area.height; block.set(stream, 2);
        c.members.forEach(m => { report.areas[m].map = { used: block.length, slot: area.rom.mapSlot }; });
        if (slotFree && block.length <= area.rom.mapSlot) { out.set(block, area.rom.mapStart); slotFree = false; continue; }
        // does not fit its slot, or the slot stays with another map: copy the block into the free space at the end of the bank and redirect the area table's map pointer
        const bf = bankFree(model, area.bank, bankAlloc), others = members.filter(m => !c.members.includes(m));
        if (block.length > bf.end - bf.next) {
          report.errors.push(others.length
            ? `area ${first}: the map is shared with area${others.length === 1 ? '' : 's'} ${others.join(', ')}, which would keep a different map, so the edited map (${block.length} bytes) needs its own copy, and bank ${area.bank} has only ${bf.end - bf.next} free bytes left: give all of them the same map (button next to the map size), or edit less`
            : `area ${first}: the edited map needs ${block.length} bytes but its slot holds ${area.rom.mapSlot}, and bank ${area.bank} has only ${bf.end - bf.next} free bytes left (${block.length - area.rom.mapSlot} too many for the slot: simplify the map or use more repeated cells)`);
          continue;
        }
        const np = 0x8000 + (bf.next - area.bank * R.BANK);
        out.set(block, bf.next); bf.next += block.length;
        c.members.forEach(m => {
          const A = model.areas[m]; out[A.tableOffset + 6] = np & 255; out[A.tableOffset + 7] = np >> 8;
          report.areas[m].map.relocatedTo = np; report.mapsRelocated.push({ area: m, from: A.mapPtr, to: np, bytes: block.length, sharedWith: others });
        });
      }
    }
    for (const { a, area, edit, ch } of good) {
      const rep = report.areas[a];
      if (ch.music) out[area.musicOffset] = edit.music;
      if (ch.entries) edit.entries.forEach((e, i) => {
        const o = area.entries[i].romOffset;
        out[o] = e.x & 255; out[o + 1] = e.x >> 8; out[o + 2] = e.y & 255; out[o + 3] = e.y >> 8; out[o + 4] = e.dir; out[o + 5] = e.state;
      });
      for (const p of ch.lists) {
        const list = area.objectLists[p], bytes = serializeList(list.conds, edit.lists[p]), oldLen = list.romEnd - list.romStart;
        if (bytes.length <= oldLen && !list.shared) { out.set(bytes, list.romStart); (rep.lists = rep.lists || []).push({ ptr: +p, inPlace: true, bytes: bytes.length }); continue; }
        if (alloc + bytes.length > fr.end) { report.errors.push(`area ${a}: no free space left in bank 27 for object list $${(+p).toString(16)}`); continue; }
        const np = 0x8000 + (alloc - S.OBJ_BANK * R.BANK);
        out.set(bytes, alloc); alloc += bytes.length;
        (list.refs || []).forEach(ro => { out[ro] = np & 255; out[ro + 1] = np >> 8; });
        report.relocated.push({ area: a, from: +p, to: np, bytes: bytes.length });
        (rep.lists = rep.lists || []).push({ ptr: +p, inPlace: false, to: np, bytes: bytes.length });
      }
    }
    report.freeUsed = alloc - fr.start;
    const ct = changedTexts(model, texts); if (Object.keys(ct).length) T.applyTexts(out, model, ct, report);
    const cs = changedScripts(model, scripts);
    for (const k of Object.keys(cs).map(Number).sort((a, b) => a - b)) {
      const o = opAt(model, k), bad = o.bytes.length !== cs[k].length ? ['length changed'] : SCR.validate(cs[k], k, model.scriptCtx);
      if (bad.length) { report.errors.push(`script op $${k.toString(16)}: ` + bad.join('; ')); continue; }
      out.set(cs[k], 7 * R.BANK + (k - 0x8000)); (report.scripts = report.scripts || []).push({ addr: k, bytes: cs[k].length });
    }
    const st = changedStats(model, code && code.stats);
    for (const k of Object.keys(st).sort(statKeyOrder)) {
      const s = model.statSites[k], bad = validateStat(model, k, st[k]);
      if (!bad.length && rom[s.offset] !== s.value) bad.push(`the cart holds $${rom[s.offset].toString(16)} at ${k}, not the stock value $${s.value.toString(16)}`);
      if (bad.length) { report.errors.push(bad.join('; ')); continue; }
      out[s.offset] = st[k]; (report.stats = report.stats || []).push({ key: k, field: s.field, types: s.types, from: s.value, to: st[k] });
    }
    const tw = changedTweaks(model, code && code.tweaks);
    if (Object.keys(tw).length) { const r = TW.apply(out, rom, tw, model.tweaks); report.errors.push(...r.errors); if (r.applied.length) report.tweaks = r.applied; }
    if (report.errors.length) return { rom: null, report };
    R.fixChecksum(out);
    const back = readBack(out, model, edits, texts, scripts);
    if (back.length) { report.errors.push(...back.map(x => 'internal check, please report this: ' + x)); return { rom: null, report }; }
    return { rom: out, report };
  }

  const api = { FORMAT, freeBytes, cloneEdit, changes, isChanged, toProject, fromProject, textsFromProject, changedTexts, changedScripts, scriptsFromProject,
    changedStats, validateStat, changedTweaks, codeFromProject, validate, gameChecks, nonStockRecords, defaultParams, mapSharers, HERO_STATES, serializeList, mapFit, freeRegion, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLP = api;
})(typeof self !== 'undefined' ? self : this);
