// Builder: original ROM + edits -> patched ROM. Refuses on check errors, re-encodes the LZW files that changed
// (monster file, map file, script/text modules), places them in their old slot or in the free space, fixes both
// checksums, then parses the finished ROM again and compares it with the model (readBack).
// An unedited build is byte-identical to the original (node tools/test_build.js).
(function (root) {
  'use strict';
  const req = typeof require !== 'undefined';
  const C = req ? require('./codec.js') : root.BRC;
  const D = req ? require('./data.js') : root.BRD;
  const E_ = req ? require('./edits.js') : root.BRE;

  const FREE = [0xF2000, 0xFFFB0];     // 0xFF-filled block before the boot checksum code ($F1FD8-$FFFAF)
  const PTR = { monsters: 0x48F2, maps: 0x5770, pregens: 0x1F34 };   // lea $xxxxxx.l,a0 operands that load the files

  function w32(rom, a, v) { rom[a] = v >>> 24; rom[a + 1] = (v >> 16) & 0xFF; rom[a + 2] = (v >> 8) & 0xFF; rom[a + 3] = v & 0xFF; }

  // Free-space allocator over FREE; checks that the original bytes are 0xFF.
  function allocator(orig) {
    let next = FREE[0];
    return function alloc(n, what) {
      const a = next;
      if (a + n > FREE[1]) throw new Error('not enough free space for ' + what + ' (' + n + ' bytes; ' + (FREE[1] - a) + ' left)');
      for (let i = a; i < a + n; i++) if (orig[i] !== 0xFF) throw new Error('free space at $' + D.hex(i, 5) + ' is not empty');
      next = (a + n + 1) & ~1;
      return a;
    };
  }

  // Split `bytes` like the original segments (same lengths while they fit; the rest goes into the last segment).
  function splitLike(bytes, lens) {
    const segs = []; let p = 0;
    for (let i = 0; i < lens.length; i++) {
      const n = i === lens.length - 1 ? bytes.length - p : Math.min(lens[i], bytes.length - p);
      segs.push(bytes.subarray(p, p + n)); p += n;
    }
    return segs;
  }

  // Encode and place a stream. slotBytes = bytes the original occupied. Returns { addr, bytes, moved }.
  function place(rom, alloc, addr, slotBytes, segs, what, log) {
    const enc = C.encode(segs);
    if (enc.bytes.length <= slotBytes) {
      rom.set(enc.bytes, addr);
      log.push(what + ': ' + enc.bytes.length + ' bytes in place at $' + D.hex(addr, 5) + ' (slot ' + slotBytes + ')');
      return { addr, bytes: enc.bytes.length, moved: false };
    }
    const a = alloc(enc.bytes.length, what);
    rom.set(enc.bytes, a);
    log.push(what + ': ' + enc.bytes.length + ' bytes (slot ' + slotBytes + ') moved to free space $' + D.hex(a, 5));
    return { addr: a, bytes: enc.bytes.length, moved: true };
  }

  function build(E) {
    const errors = E_.blocking(E);
    if (errors.length) return { ok: false, errors, log: [] };
    const orig = E.rom, P = E.P, ed = E.edits;
    const rom = orig.slice();
    const log = [], alloc = allocator(orig);
    try {
      // in-place tables
      for (const k in ed.items) rom.set(E_.get(E, 'items', k), D.A.ITEMS + 10 * k);
      for (const k in ed.stats) rom.set(E_.get(E, 'stats', k), D.A.STATS + 8 * k);
      for (const k in ed.avail) rom[D.A.AVAIL + +k] = E_.get(E, 'avail', k);
      for (const k in ed.xp) E_.get(E, 'xp', k).forEach((v, j) => w32(rom, D.A.XP + 32 * k + 4 * j, v));
      for (const k in ed.ships) rom.set(E_.get(E, 'ships', k), D.A.SHIPS + 34 * k);
      for (const k in ed.battle) rom.set(E_.get(E, 'battle', k), D.BF_ROWS + 11 * k);   // battlefield feature rows
      if (ed.sound.class) rom.set(E_.get(E, 'sound', 'class'), D.SND.class);   // sound id -> music / sample / effect
      writeSoundData(E, rom);   // instrument records (driver image) and effect records, in place
      for (const k in ed.overland) {   // overland terrain tables: (u16 last tile, s16 priority) pairs in place
        const t = E.P.overland.find(o => o.name === k).table;
        E_.get(E, 'overland', k).forEach((v, i) => { rom[t + 2 * i] = (v >> 8) & 0xFF; rom[t + 2 * i + 1] = v & 0xFF; });
      }
      for (const k in ed.combat) rom.set(E_.get(E, 'combat', k).map(v => v & 0xFF), D.COMBAT_TABLES[k][0]);
      for (const k in ed.space) {   // solar system tables and code immediates, in place
        const [a, , t] = D.SPACE_TABLES[k];
        E_.get(E, 'space', k).forEach((v, i) => { if (t === 'u8') rom[a + i] = v & 0xFF; else { rom[a + 2 * i] = (v >> 8) & 0xFF; rom[a + 2 * i + 1] = v & 0xFF; } });
      }
      const nItems = Object.keys(ed.items).length + Object.keys(ed.stats).length + Object.keys(ed.avail).length + Object.keys(ed.xp).length + Object.keys(ed.ships).length + Object.keys(ed.combat).length + Object.keys(ed.space).length + Object.keys(ed.battle).length + Object.keys(ed.overland).length + Object.keys(ed.sound).length + Object.keys(ed.instr).length + Object.keys(ed.fx).length + Object.keys(ed.music).length;
      if (nItems) log.push('tables written in place: ' + nItems + ' records');
      // shop lists: repacked into the original region in the original order; lists 0 and 1 stay shared while equal
      if (Object.keys(ed.shops).length) {
        const [r0, r1] = E_.SHOP_REGION;
        const order = P.shops.map((s, k) => [s.addr, k]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[1]);
        let p = r0; const at = {};
        for (const k of order) {
          const l = E_.get(E, 'shops', k);
          const shareWith = order.find(j => j !== k && at[j] !== undefined && P.shops[j].addr === P.shops[k].addr && E_.get(E, 'shops', j).join() === l.join());
          if (shareWith !== undefined) { at[k] = at[shareWith]; continue; }
          at[k] = p; rom[p++] = l.length; for (const id of l) rom[p++] = id;
        }
        if (p > r1) throw new Error('shop lists do not fit');
        for (; p < r1; p++) rom[p] = 0;   // unused tail of the region (only reachable through the table)
        for (let k = 0; k < 16; k++) { const o = at[k] - D.A.SHOP_OFFS; rom[D.A.SHOP_OFFS + 2 * k] = o >> 8; rom[D.A.SHOP_OFFS + 2 * k + 1] = o & 0xFF; }
        log.push('shop lists repacked: ' + (p - r0) + ' of ' + (r1 - r0) + ' bytes used');
      }
      // monster file
      if (Object.keys(ed.monsters).length) {
        const M = P.monsters, n = M.ids.length;
        const blob = new Uint8Array(2 + n + n * D.REC);
        blob[0] = n >> 8; blob[1] = n & 0xFF; blob.set(M.ids, 2);
        for (let k = 0; k < n; k++) blob.set(E_.get(E, 'monsters', k), 2 + n + k * D.REC);
        const r = place(rom, alloc, D.A.MONSTERS, Math.ceil(M.bits / 8), splitLike(blob, M.segs), 'monster file', log);
        if (r.moved) w32(rom, PTR.monsters, r.addr);
      }
      // word table
      if (Object.keys(ed.words).length) {
        const L = E_.wordsLayout(E);
        if (L.errors.length) throw new Error(L.errors[0].msg);
        if (L.fits) { rom.set(L.bytes, D.A.WORDS); log.push('word table: ' + L.bytes.length + ' bytes in place' + (L.appended.length ? ', ' + L.appended.length + ' word(s) appended' : '')); }
        else {
          const a = alloc(L.bytes.length, 'word table');
          rom.set(L.bytes, a);
          for (const p of D.A.WORD_PTRS) w32(rom, p, a);
          log.push('word table: ' + L.bytes.length + ' bytes moved to free space $' + D.hex(a, 5) + ' (4 code pointers patched), ' + L.appended.length + ' word(s) appended');
        }
      }
      // pregenerated team
      if (Object.keys(ed.pregens).length) {
        const G = P.pregens, n = G.recs.length;
        const blob = new Uint8Array(n * D.REC + G.tail.length);
        for (let k = 0; k < n; k++) blob.set(E_.get(E, 'pregens', k), k * D.REC);
        blob.set(G.tail, n * D.REC);
        const r = place(rom, alloc, G.addr, Math.ceil(G.bits / 8), splitLike(blob, G.segs), 'pregenerated team', log);
        if (r.moved) w32(rom, PTR.pregens, r.addr);
      }
      // map file
      if (Object.keys(ed.maps).length) {
        const M = P.maps, n = M.ids.length;
        const blob = new Uint8Array(2 + n + n * 0x400);
        blob[0] = n >> 8; blob[1] = n & 0xFF; blob.set(M.ids, 2);
        for (let k = 0; k < n; k++) blob.set(E_.get(E, 'maps', k), 2 + n + k * 0x400);
        const r = place(rom, alloc, D.A.MAPS, Math.ceil(M.bits / 8), splitLike(blob, M.segs), 'map file', log);
        if (r.moved) w32(rom, PTR.maps, r.addr);
      }
      // script/text modules with text or operand edits
      const mods = [...new Set(Object.keys(ed.text).concat(Object.keys(ed.ecl), Object.keys(ed.insert)).map(k => parseInt(k.split(':')[0], 16)))].sort((a, b) => a - b);
      for (const m of mods) {
        const L = E_.textLayout(E, m), mod = P.modules[m];
        if (L.errors.length) throw new Error(L.errors[0].msg);
        for (const ins of L.inserted) log.push('insertion at ' + ins.key + ': ' + ins.code + ' bytes of new code at ' + D.hex(ins.at, 4) + ', ' + ins.displaced + ' bytes displaced');
        for (const mv of L.moved) log.push('text ' + mv.key + ' longer than its slot: appended at ' + D.hex(mv.to, 4) + ', ' + mv.refs + ' script operand(s) repointed');
        if (L.textChanged) {
          const segText = C.tolerant(orig, mod.text_addr).segs.map(s => s.length);
          const rt = place(rom, alloc, mod.text_addr, Math.ceil(mod.text_bits / 8), splitLike(L.text, segText), 'text module ' + D.hex(m), log);
          if (rt.moved) setModuleAddr(rom, D.A.TEXT_TABLE, mod.text_slot, rt.addr);
        }
        if (L.eclChanged) {
          const segEcl = C.tolerant(orig, mod.ecl_addr).segs.map(s => s.length);
          const re = place(rom, alloc, mod.ecl_addr, Math.ceil(mod.ecl_bits / 8), splitLike(L.ecl, segEcl), 'script module ' + D.hex(m), log);
          if (re.moved) setModuleAddr(rom, D.A.ECL_TABLE, mod.ecl_slot, re.addr);
        }
      }
    } catch (e) {
      return { ok: false, errors: [{ level: 'error', kind: 'build', key: '', msg: e.message }], log };
    }
    const sums = D.fixChecksums(rom);
    log.push('checksums: game $' + D.hex(sums.game, 8) + ', header $' + D.hex(sums.header, 4));
    const rb = readBack(E, rom);
    if (rb.length) return { ok: false, errors: rb.map(msg => ({ level: 'error', kind: 'readBack', key: '', msg })), log, rom };
    log.push('readBack: the finished ROM decodes to the edited data');
    return { ok: true, rom, log, errors: [] };
  }

  function setModuleAddr(rom, table, slot, addr) {
    const base = D.u32(rom, table);
    w32(rom, base + 4 * slot, addr - base);
  }

  // Edited instruments (bytes at D.INSTR_OFFSETS of the record in the driver image) and effect records, in place; also
  // used by the editor to play the edited sounds.
  function writeSoundData(E, rom) {
    const M = E.P.music;
    for (const k in E.edits.instr) {
      const a = /^d/.test(k) ? M.drums[+k[1]].addr : M.instruments[+k].addr;
      E_.get(E, 'instr', k).forEach((v, i) => { rom[D.DRV + a + D.INSTR_OFFSETS[i]] = v; });
    }
    for (const k in E.edits.fx) rom.set(E_.get(E, 'fx', k), E.P.sound.effects[+k]);
    for (const k in E.edits.music) rom[parseInt(k, 16)] = E_.get(E, 'music', k);   // song bytes (note keys, instruments, deltas)
    return rom;
  }

  // Parse the finished ROM and compare everything with the model. Returns a list of mismatches.
  function readBack(E, rom) {
    const bad = [];
    let Q;
    try { Q = D.parse(rom); } catch (e) { return ['the finished ROM does not parse: ' + e.message]; }
    // module/text streams may have moved: re-read through the tables (parse does that)
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (let i = 0; i < E.P.words.length; i++) if (Q.words[i] !== E_.get(E, 'words', i)) { bad.push('word ' + i); break; }
    if (D.A.WORD_PTRS.some(p => D.u32(rom, p) !== D.u32(rom, D.A.WORD_PTRS[0]))) bad.push('word table pointers differ');
    for (let i = 1; i < 0x5C; i++) if (!eq(Q.items[i].rec, E_.get(E, 'items', i))) bad.push('item ' + D.hex(i));
    for (let i = 1; i < 0x27; i++) if (!eq(Q.stats[i], E_.get(E, 'stats', i))) bad.push('stat ' + D.hex(i));
    for (let i = 0; i < 0x27; i++) if (Q.avail[i] !== E_.get(E, 'avail', i)) bad.push('availability ' + D.hex(i));
    for (let k = 0; k < 16; k++) if (!eq(Q.shops[k].items, E_.get(E, 'shops', k))) bad.push('shop list ' + k);
    for (let k = 0; k < 4; k++) if (!eq(Q.xp[k], E_.get(E, 'xp', k))) bad.push('XP table ' + k);
    for (let k = 0; k < Q.ships.length; k++) if (!eq(Q.ships[k], E_.get(E, 'ships', k))) bad.push('ship ' + k);
    for (let k = 0; k < Q.bfRows.length; k++) if (!eq(Q.bfRows[k], E_.get(E, 'battle', k))) bad.push('battlefield row ' + (k + 1));
    for (const t in Q.combat) if (!eq(Q.combat[t], E_.get(E, 'combat', t))) bad.push('combat table ' + t);
    for (const t in D.SPACE_TABLES) if (!eq(Q.space[t], E_.get(E, 'space', t))) bad.push('solar system ' + t);
    if (!eq(Q.sound.class, E_.get(E, 'sound', 'class'))) bad.push('sound table');
    Q.music.instruments.forEach((x, k) => { if (!eq(x.bytes, E_.get(E, 'instr', k))) bad.push('instrument ' + k); });
    Q.music.drums.forEach((x, k) => { if (!eq(x.bytes, E_.get(E, 'instr', 'd' + k))) bad.push('drum voice ' + (k + 1)); });
    if (Object.keys(E.edits.music).length) {   // the songs decode to the edited events, with the original structure
      const want = D.readMusic(writeSoundData(E, E.rom.slice())).songs;
      Q.music.songs.forEach((s, k) => { if (!eq(s, want[k]) || !eq(s.events.map(e => [e[1], e[2]]), E.P.music.songs[k].events.map(e => [e[1], e[2]]))) bad.push('song ' + k); });
    }
    E.P.sound.effects.forEach((a, k) => { if (a && E.P.sound.effects.indexOf(a) === k && !eq(Q.music.effects[k].bytes, E_.get(E, 'fx', k))) bad.push('effect ' + k); });
    for (const o of Q.overland) if (!eq(o.ranges.flat(), E_.get(E, 'overland', o.name))) bad.push(o.name + ' terrain table');
    for (let k = 0; k < E.P.pregens.recs.length; k++) if (!eq(Q.pregens.recs[k], E_.get(E, 'pregens', k))) bad.push('pregenerated character ' + k);
    // the relocated files are found through the patched pointers
    const mAddr = D.u32(rom, PTR.monsters), pAddr = D.u32(rom, PTR.maps);
    let M, Mp;
    try { M = D.readMonsters(rom, mAddr); } catch (e) { bad.push('monster file: ' + e.message); }
    try { Mp = D.readMaps(rom, pAddr); } catch (e) { bad.push('map file: ' + e.message); }
    if (M) for (let k = 0; k < E.P.monsters.recs.length; k++) if (!eq(M.recs[k], E_.get(E, 'monsters', k))) bad.push('monster ' + k);
    if (Mp) for (let k = 0; k < E.P.maps.maps.length; k++) if (!eq(Mp.maps[k], E_.get(E, 'maps', k))) bad.push('map ' + k);
    for (const m in E.P.modules) {
      const a = E.P.modules[m], b = Q.modules[m];
      if (!b) { bad.push('module ' + D.hex(+m) + ' missing'); continue; }
      const L = E_.textLayout(E, +m);
      if (L.edited) {
        if (!eq(Array.from(b.text), Array.from(L.text))) bad.push('text module ' + D.hex(+m));
        if (!eq(Array.from(b.ecl), Array.from(L.ecl))) bad.push('script module ' + D.hex(+m));
      } else if (a.text_bits !== null && (!eq(Array.from(b.text), Array.from(a.text)) || !eq(Array.from(b.ecl), Array.from(a.ecl)))) bad.push('module ' + D.hex(+m) + ' changed');
    }
    if (D.gameChecksum(rom) !== D.u32(rom, D.A.GAME_SUM)) bad.push('game checksum');
    if (D.headerChecksum(rom) !== D.u16(rom, D.A.HEADER_SUM)) bad.push('header checksum');
    return bad;
  }

  // IPS patch of orig -> rom (for players who want a patch file).
  function ips(orig, rom) {
    const out = [0x50, 0x41, 0x54, 0x43, 0x48];
    let i = 0;
    while (i < rom.length) {
      if (orig[i] === rom[i]) { i++; continue; }
      let j = i;
      while (j < rom.length && j - i < 0xFFFF && (orig[j] !== rom[j] || (j + 1 < rom.length && orig[j + 1] !== rom[j + 1] && j + 1 - i < 0xFFFF))) j++;
      let s = i;
      if (s === 0x454F46) s--;   // "EOF" as an offset would end the patch
      out.push(s >> 16, (s >> 8) & 0xFF, s & 0xFF, (j - s) >> 8, (j - s) & 0xFF);
      for (let k = s; k < j; k++) out.push(rom[k]);
      i = j;
    }
    out.push(0x45, 0x4F, 0x46);
    return Uint8Array.from(out);
  }

  const api = { build, readBack, ips, FREE, PTR, splitLike, writeSoundData };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRB = api;
})(typeof self !== 'undefined' ? self : this);
