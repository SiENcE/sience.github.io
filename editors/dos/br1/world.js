// World view (BRWORLD): what every ECL script loads and where it leads, read from the disassembly (editor/ecl.js).
// Sources (docs/buck-rogers-countdown-to-doomsday/src):
//  - NEWECL n loads script n from ECL<dataSet> (eclvm.pas:568, eclmenu.pas:383); scripts change the data set by writing
//    GBVM $7F12 (zone 1 cell $312 -> DaxIo.PushState, eclmenu.pas:584), always right before the NEWECL. Script ids are
//    mostly 16 * data set + n, but ECL6 also holds 94/95 ($5E/$5F), so the data set comes from the $7F12 write only
//    (checked by tools/test_world.js).
//  - LOADFILES (1) = GEO map id, 127 none / 255 keep (eclvm.pas:595); LOADPIECES (1)..(3) = wall sets, 127 start set,
//    255 none.
//  - SETPICMODE mode, picture: 0 3-D, 1 (picture in the view), 2 orbit map, 3 picture screen, 4 wilderness
//    (eclvm.pas:1737); PICTURE n / picture operands: >= 112 BIGPIC<ds>, else PIC<ds> except 105/64 PIC7, 72/92/74 PIC8,
//    62 PIC9 (portrait.pas:138-149, 304-316); 255 = none.
//  - SETUPMONSTER sprite (SPRIT<ds>), max distance, close-up picture (PIC), approach (eclvm.pas:312, eclmenu.pas:440-470).
//  - LOADMONSTER creature (MON0CHA), count, combat icon (CPIC<ds>, record id and id + 128; maptiles.pas:90-104).
//  - ADDNPC creature, morale; TREASURE credits, count, item templates (ITEM0); SHOP list; SHIPCOMBAT enemy ship.
//  - Battle maps are not stored: CombatSt.CombatStart builds the arena when a fight begins (combatst.pas:620-650). The
//    area kind (zone 0 $4BE6, eclmenu.pas:231, c_area.pas) that a script writes picks the tiles and the builder:
//    $A8 MARSCOM / $A2 VENUSCOM -> wilderness arena scattered from terrainProfiles by the wilderness terrain
//    ($4BB7, types.pas:769; +10 when the kind's low nibble is 8); $88/$82 LOTEK, any other HITEK -> dungeon arena laid
//    from the walls of the 13 x 5 map squares around the party, bit $40 = random tile groups, seeded with the script id
//    (combatst.pas:214-335); bit $10 = zero gravity.
(function (root) {
  'use strict';
  const L = root.BRECL || require('./ecl.js');
  const DATASET_CELL = 0x7F12, AREA_KIND_CELL = 0x4BE6, WILD_TERRAIN_CELL = 0x4BB7, NO_PIC = 255;
  const MODE_NAMES = { 0: '3-D view', 1: 'picture in the view', 2: 'orbit map', 3: 'picture screen', 4: 'wilderness' };
  const isConst = op => op && (op.type === 0 || op.type === 2 || op.type === 4);
  const val = op => (isConst(op) ? op.value : null);

  // picture id -> {file, id} (file without .DAX) or null for "none"
  function pictureRef(ds, id) {
    if (id === null || id === undefined || id === NO_PIC) return null;
    if (id >= 112) return { file: 'BIGPIC' + ds, id };
    const special = { 105: 7, 64: 7, 72: 8, 92: 8, 74: 8, 62: 9 }[id];
    return { file: 'PIC' + (special || ds), id };
  }

  // area kind -> how a ground combat there builds its arena (CombatSt.LoadCombatTileSet, combatst.pas:620)
  function combatArena(kind) {
    if (kind === null || kind === undefined) return null;
    const wild = kind === 0xA8 || kind === 0xA2;
    return { kind, tiles: kind === 0xA8 ? 'MARSCOM' : kind === 0xA2 ? 'VENUSCOM' : kind === 0x88 || kind === 0x82 ? 'LOTEK' : 'HITEK',
      builder: wild ? 'wilderness' : 'walls', orbit: kind === 0x70, scatter: !wild && !!(kind & 0x40), zeroG: !!(kind & 0x10),
      floor: wild ? null : kind === 0x88 || kind === 0x82 ? 7 : 45 };
  }

  // one script record -> facts; ds = data set of its ECL file
  function analyzeScript(ds, id, record) {
    const dis = L.disassemble(record), s = { ds, id, file: 'ECL' + ds, entries: dis.entries, size: record.length - L.HEADER_SIZE,
      maps: [], wallsets: [], modes: [], pictures: [], sprites: [], monsters: [], npcs: [], treasure: [], shops: [], ships: [],
      newecl: [], programs: [], vars: [], areaKinds: [], wildTerrain: [] };
    let pendingDs = null, lastLabelBreak = true;
    const add = (list, o) => list.push(o);
    dis.items.forEach((it, i) => {
      if (it.kind !== 'code') { pendingDs = null; return; }
      if (dis.labels && dis.labels.has && dis.labels.has(it.addr)) pendingDs = null; // other paths may join here
      const name = L.OPCODES[it.op].name, ops = it.operands, a = it.addr;
      const v = k => val(ops[k]), varNote = k => { if (ops[k] && !isConst(ops[k])) s.vars.push({ addr: a, op: name, operand: k + 1 }); };
      switch (name) {
        case 'SAVE':
          if (ops[1] && ops[1].type === 1 && ops[1].value === DATASET_CELL) { pendingDs = v(0); add(s.programs, { addr: a, kind: 'dataset', value: v(0) }); }
          if (ops[1] && ops[1].type === 1 && ops[1].value === AREA_KIND_CELL) add(s.areaKinds, { addr: a, value: v(0), arena: combatArena(v(0)) });
          if (ops[1] && ops[1].type === 1 && ops[1].value === WILD_TERRAIN_CELL) add(s.wildTerrain, { addr: a, value: v(0) });
          break;
        case 'NEWECL': {
          const t = v(0); varNote(0);
          add(s.newecl, { addr: a, target: t, ds: pendingDs !== null ? pendingDs : ds, viaDataSetWrite: pendingDs !== null });
          pendingDs = null; break;
        }
        case 'LOADFILES': varNote(0); if (v(0) !== null && v(0) !== 127 && v(0) !== 255) add(s.maps, { addr: a, geo: v(0) }); break;
        case 'LOADPIECES': for (let k = 0; k < 3; k++) { varNote(k); const w = v(k); if (w !== null && w !== 127 && w !== 255) add(s.wallsets, { addr: a, slot: k, id: w }); } break;
        case 'SETPICMODE': varNote(1); add(s.modes, { addr: a, mode: v(0), picture: pictureRef(ds, v(1)) }); if (pictureRef(ds, v(1))) add(s.pictures, { addr: a, via: name, ref: pictureRef(ds, v(1)) }); break;
        case 'PICTURE': varNote(0); if (pictureRef(ds, v(0))) add(s.pictures, { addr: a, via: name, ref: pictureRef(ds, v(0)) }); break;
        case 'SETUPMONSTER':
          varNote(0); varNote(2);
          if (v(0) !== null) add(s.sprites, { addr: a, ref: { file: 'SPRIT' + ds, id: v(0) } });
          if (pictureRef(ds, v(2))) add(s.pictures, { addr: a, via: name, ref: pictureRef(ds, v(2)) });
          break;
        case 'LOADMONSTER': varNote(0); add(s.monsters, { addr: a, monster: v(0), count: v(1), icon: v(2) === null || v(2) === NO_PIC ? null : { file: 'CPIC' + ds, id: v(2) } }); break;
        case 'ADDNPC': varNote(0); add(s.npcs, { addr: a, monster: v(0), morale: v(1) }); break;
        case 'TREASURE': add(s.treasure, { addr: a, credits: v(0), items: ops.slice(2).map(val) }); break;
        case 'SHOP': varNote(0); add(s.shops, { addr: a, list: v(0) }); break;
        case 'SHIPCOMBAT': varNote(0); add(s.ships, { addr: a, ship: v(0) }); break;
        case 'PROGRAM': add(s.programs, { addr: a, kind: 'program', value: v(0) }); break;
      }
      void i; void lastLabelBreak;
    });
    // kind of place: what its SETPICMODE / LOADFILES say
    const modes = new Set(s.modes.map(m => m.mode));
    s.kind = s.maps.length ? '3-D map' : modes.has(4) ? 'wilderness' : modes.has(2) ? 'orbit map' : modes.has(3) ? 'picture screen' : 'script';
    return s;
  }

  // getRecord(file 'ECLn.DAX', id) -> bytes; ids: {file: [ids]}; exists(file, id) -> bool (for resource checks)
  function analyze(eclFiles, getRecord, exists) {
    const scripts = [];
    for (const file of Object.keys(eclFiles).sort()) {
      const ds = +file.replace(/\D/g, '');
      for (const id of eclFiles[file]) scripts.push(analyzeScript(ds, id, getRecord(file, id)));
    }
    const byKey = new Map(scripts.map(s => [s.ds + ':' + s.id, s]));
    const edges = [], problems = [];
    for (const s of scripts) {
      for (const n of s.newecl) {
        if (n.target === null) { problems.push({ sev: 'info', script: s, addr: n.addr, msg: 'NEWECL with a variable operand' }); continue; }
        const t = byKey.get(n.ds + ':' + n.target);
        edges.push({ from: s, to: t || null, ds: n.ds, target: n.target, addr: n.addr, viaDataSetWrite: n.viaDataSetWrite });
        if (!t) problems.push({ sev: 'error', script: s, addr: n.addr, msg: 'NEWECL ' + n.target + ': ECL' + n.ds + ' has no such record' });
      }
      if (exists) {
        const chk = (ref, what, addr) => { if (ref && !exists(ref.file + '.DAX', ref.id)) problems.push({ sev: 'warn', script: s, addr, msg: what + ' ' + ref.file + ' #' + ref.id + ' does not exist' }); };
        for (const m of s.maps) chk({ file: 'GEO' + s.ds, id: m.geo }, 'map', m.addr);
        for (const w of s.wallsets) { chk({ file: 'WALLDEF' + s.ds, id: w.id }, 'wall set', w.addr); }
        for (const p of s.pictures) chk(p.ref, 'picture', p.addr);
        for (const p of s.sprites) chk(p.ref, 'sprite', p.addr);
        for (const m of s.monsters) { if (m.monster !== null) chk({ file: 'MON0CHA', id: m.monster }, 'monster', m.addr); if (m.icon) chk(m.icon, 'combat icon', m.addr); }
        for (const m of s.npcs) if (m.monster !== null) chk({ file: 'MON0CHA', id: m.monster }, 'NPC', m.addr);
      }
    }
    for (const e of edges) if (e.to) (e.to.incoming = e.to.incoming || []).push(e);
    return { scripts, edges, problems, byKey };
  }

  // GEO map -> wall set pairs as the scripts load them (LOADFILES followed by LOADPIECES slot 0 in the same script)
  function mapWallSets(world) {
    const out = {};
    for (const s of world.scripts) for (const m of s.maps) {
      const w = s.wallsets.find(x => x.slot === 0 && x.addr > m.addr) || s.wallsets.filter(x => x.slot === 0 && x.addr < m.addr).pop();
      if (!w) continue;
      const k = s.ds + ':' + m.geo; (out[k] = out[k] || new Set()).add(w.id);
    }
    const res = {}; for (const k of Object.keys(out)) res[k] = [...out[k]].sort((a, b) => a - b);
    return res;
  }

  const api = { DATASET_CELL, AREA_KIND_CELL, WILD_TERRAIN_CELL, MODE_NAMES, pictureRef, combatArena, analyzeScript, analyze, mapWallSets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRWORLD = api;
})(this);
