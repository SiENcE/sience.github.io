// Builder (ASB): checks the edits, rebuilds every edited Amberfile (unchanged sub-files keep their packed bytes, new packs
// must unpack in place), packs an edited program again (its game-rule tables), encrypts a retail save again, parses the
// result again (readBack) and puts the changed files into a ZIP to copy over the game files. Game files opened from
// .st disk images are also written back onto copies of those images. An unedited build produces no files. The original
// data's own quirks are listed apart (quirks), never fixed.
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js'), D = root.ASD || require('./data.js'), E_ = root.ASE || require('./edits.js');
  const F = root.ASF || require('./formats.js'), R = root.ASR || require('./records.js');
  const M = root.ASM || require('./music.js'), T = root.ASP || require('./program.js');
  const MUST_STAY_UNPACKED = ['CHARDATA.AMB', 'AUTOMAP.AMB'];
  const KNOWN_WORD_BITS = R.WD_LEN * 8;      // the save game has 5008 "known word" bits

  // checks of one sub-file -> [{sev, msg}]; base = true checks the original (for comparison)
  function checkSub(E, file, nr, d, base) {
    const nw = E_.words(E).length, nMaps = E.P.amb['MAP_DATA.AMB'].subs.length, nChests = E.P.amb['CHESTDAT.AMB'].subs.length, nWares = E.P.amb['WARESDAT.AMB'].subs.length;
    const out = [], add = (sev, f, n, msg) => out.push({ sev, msg });
    const para = E_.words(E).indexOf('$');
    const checkBlock = (b, f, n, what) => {
      const hi = b.find(w => w >= nw); if (hi !== undefined) add('error', f, n, what + ': word number ' + hi + ' does not exist');
      if (para >= 0 && b.includes(para)) add('warn', f, n, what + ': the paragraph mark ¶ ($) makes the engine repeat the line before it and lose the text after it (WORDS.S Prepare_text_block does not reset its line buffer); use an empty line instead');
    };
    const sub = (f, n) => (base ? E_.baseSub(E, f, n) : E_.getSub(E, f, n));
    const nOf = f => (E.P.amb[f] ? E.P.amb[f].subs.length : 0), nChars = nOf('CHARDATA.AMB'), nGroups = nOf('MON_DATA.AMB');
    const nPics = nOf('PICS80.AMB') >> 1, nGfx = nOf('MON_GFX.AMB');
    try {
      if (file === 'MAP_DATA.AMB') {
        const m = F.parseMap(d), texts = E.P.amb['MAPTEXT.AMB'] ? F.parseText(sub('MAPTEXT.AMB', nr)).blocks.length : 0;
        const used = new Set(m.layers.event);
        m.events.forEach((e, i) => {
          if (!e.type || !used.has(i + 1)) return;
          const where = 'event ' + (i + 1);
          if (e.type > 23) add('error', file, nr, where + ': type ' + e.type + ' does not exist (the engine stops with an error)');
          (F.EVENT_FIELDS[e.type] || []).forEach((f, k) => {
            if (!f || F.fieldUnused(e, F.FIELDS[k])) return; const v = e[F.FIELDS[k]];
            if (f[1] === 'text' && v >= 128) add('error', file, nr, where + ': text ' + v + ' passes the signed "no text" test (use 26 for no text)');
            else if (f[1] === 'text' && v < F.NO_TEXT && v >= texts) add('warn', file, nr, where + ': text block ' + v + ' does not exist (map has ' + texts + ')');
            if (f[1] === 'map' && (v < 1 || v > nMaps)) add('error', file, nr, where + ': map ' + v + ' does not exist');
            if (f[1] === 'chest' && (v < 1 || v > nChests)) add('error', file, nr, where + ': chest ' + v + ' does not exist');
            if (f[1] === 'wares' && e.b3 === 9 && (v < 1 || v > nWares)) add('error', file, nr, where + ': merchant ' + v + ' does not exist');
            if (f[1] === 'word' && v && v >= Math.min(nw, KNOWN_WORD_BITS)) add('error', file, nr, where + ': word ' + v + ' cannot become a known word (limit ' + Math.min(nw, KNOWN_WORD_BITS) + ')');
            if ((f[1] === 'x' && v > m.w) || (f[1] === 'y' && v > m.h)) if ([14, 16, 19].includes(e.type)) add('error', file, nr, where + ': position outside the map');
            if (f[1] === 'pic' && v && nPics && v > nPics) add('error', file, nr, where + ': picture ' + v + ' does not exist (PICS80 has ' + nPics + ')');
            if (f[1] === 'group' && nGroups && (v < 1 || v > nGroups)) add('error', file, nr, where + ': monster group ' + v + ' does not exist (MON_DATA has ' + nGroups + ')');
          });
        });
        for (const v of used) if (v && (v > F.N_EVENTS || !m.events[v - 1].type)) add('warn', file, nr, 'cells use event ' + v + ', which is empty');
        if (!m.is3d) for (const L of ['underlay', 'overlay']) { const bad = m.layers[L].findIndex(v => v > 250 || (L === 'underlay' && v === 0)); if (bad >= 0) add('error', file, nr, L + ' icon ' + m.layers[L][bad] + ' at ' + (bad % m.w + 1) + ',' + ((bad / m.w | 0) + 1) + ' is not 1..250'); }
        else { const nb = m.blockStats.length, bad = m.layers.map.findIndex(v => v < 1 || v > nb); if (bad >= 0) add('error', file, nr, 'block ' + m.layers.map[bad] + ' does not exist (map has ' + nb + ')'); }
        if (nGroups) for (const q of F.npcPositions(m)) { const g = F.charNr(m, q.slot); if (q.kind === 'monster' && g > nGroups) add('error', file, nr, 'person ' + (q.slot + 1) + ': monster group ' + g + ' does not exist (MON_DATA has ' + nGroups + ')'); }
        if (C.encode(C.upper(m.headline)).length > 30) add('error', file, nr, 'map name longer than 30 characters');
        if (nr > 64 && m.music > 19) add('warn', file, nr, 'music ' + m.music + ' does not exist: the game knows songs 1..19 and shows an error message instead');
      } else if (file === 'MAPTEXT.AMB' || file === 'CODETXT.AMB') {
        F.parseText(d).blocks.forEach((b, k) => checkBlock(b, file, nr, 'text ' + k));
      } else if (file === 'CHARDATA.AMB') {
        const t = F.parseText(d.subarray(R.textOffset(d)));
        t.blocks.forEach((b, k) => checkBlock(b, file, nr, 'text ' + k));
        for (let s = 1; s <= 21; s++) { const it = R.item(d, s); if (!R.itemEmpty(it) && C.u16(it, 38) >= nw) add('error', file, nr, 'slot ' + s + ': item name word does not exist'); if (s <= 9 && R.count(d, s) > 1) add('error', file, nr, 'body slot ' + s + ' holds more than one item'); if (R.count(d, s) > 99) add('error', file, nr, 'slot ' + s + ': more than 99 items'); }
        if (R.derivedMismatch(d).length) add('warn', file, nr, 'derived fields (weight, bonuses) do not match the equipment: use "Recompute"');
        if (nGfx && d[2] === 1 && (d[62] < 1 || d[62] > nGfx)) add('error', file, nr, 'monster picture ' + d[62] + ' does not exist (MON_GFX has ' + nGfx + '): the combat screen loads it');
      } else if (file === 'MON_DATA.AMB') {
        if (d.length !== 9) add('error', file, nr, 'must be 9 bytes');
        const g = F.parseGroup(d);
        g.types.forEach((t, k) => {
          const what = 'type ' + (k + 1);
          if (t > nChars) add('error', file, nr, what + ': character ' + t + ' does not exist');
          else if (t) { const c = sub('CHARDATA.AMB', t); if (c[2] !== 1) add('error', file, nr, what + ': character ' + t + ' is not a monster (the combat screen loads its MON_GFX picture)'); }
          if (t && !(g.masks[k] & 0x3f)) add('warn', file, nr, what + ' has no column: it does not take part');
          if (!t && g.masks[k]) add('warn', file, nr, what + ' is empty but has columns');
          if (g.masks[k] > 0x3f) add('warn', file, nr, what + ': mask bits 6 and 7 are ignored (6 columns)');
        });
        if (!F.groupSlots(g).length) add('error', file, nr, 'the group has no monster');
      } else if (file === 'CHESTDAT.AMB' || file === 'WARESDAT.AMB') {
        if (d.length !== 480) add('error', file, nr, 'must be 12 items of 40 bytes');
        R.itemList(d).forEach((it, k) => { if (!R.itemEmpty(it) && C.u16(it, 38) >= nw) add('error', file, nr, 'slot ' + (k + 1) + ': item name word does not exist'); });
      }
    } catch (e) { add('error', file, nr, 'does not parse: ' + e.message); }
    return out;
  }

  // the game-rule tables of the program -> [{sev, msg}] (nr: table section for the Problems tab)
  function checkTables(E, t, base) {
    const out = [], nw = E_.words(E).length, nMaps = E.P.amb['MAP_DATA.AMB'].subs.length, para = E_.words(E).indexOf('$');
    const add = (sev, msg) => out.push({ sev, msg });
    const word = (v, what) => { if (v >= nw) add('error', what + ': word number ' + v + ' does not exist'); };
    t.races.forEach((r, k) => word(r.name, 'race ' + k + ' name'));
    t.attr_names.forEach((v, k) => word(v, 'attribute name ' + (k + 1)));
    t.class_names.forEach((v, k) => word(v, 'class/skill name ' + k));
    t.misc.forEach((v, k) => word(v, 'name list word ' + k));
    t.spell_words.forEach((v, k) => word(v, 'spell name list word ' + k));
    t.classes.forEach((c, k) => { for (let L = 1; L < 20; L++) if (c.exp[L] < c.exp[L - 1]) { add('warn', 'class ' + k + ': level ' + (L + 1) + ' needs less experience than level ' + L); break; } });
    t.places.forEach((x, k) => {
      if (!C.canEncode(T.placeName(x))) add('error', 'place ' + (k + 1) + ': name has characters outside the Atari ST set');
      const types = placeTypes(E).get(k + 1) || [];
      if (types.some(y => [12, 15, 16].includes(y)) && (x.data[3] < 1 || x.data[3] > nMaps)) add('error', 'place ' + (k + 1) + ': transport map ' + x.data[3] + ' does not exist');
    });
    t.messages.forEach((m, k) => {
      if (base && m.blocks.length !== base.messages[k].blocks.length) add('error', 'message table ' + (k + 1) + ': the program uses ' + base.messages[k].blocks.length + ' texts by number; it must keep them all');
      try { T.messageBytes(m, k); } catch (e) { add('error', e.message + ' (it cannot grow inside the program)'); }
      m.blocks.forEach((b, i) => {
        const hi = b.find(w => w >= nw); if (hi !== undefined) add('error', 'message table ' + (k + 1) + ' text ' + i + ': word number ' + hi + ' does not exist');
        if (para >= 0 && b.includes(para)) add('warn', 'message table ' + (k + 1) + ' text ' + i + ': the paragraph mark ¶ ($) makes the engine repeat the line before it and lose the text after it');
      });
    });
    return out;
  }
  // place number -> place types of the type-18 events that open it (b3 = place type, w6 = place number)
  function placeTypes(E) {
    const out = new Map();
    E.P.amb['MAP_DATA.AMB'].subs.forEach((s, i) => {
      const m = F.parseMap(E_.getSub(E, 'MAP_DATA.AMB', i + 1));
      m.events.forEach(e => { if (e.type === 18) { const a = out.get(e.w6) || []; if (!a.includes(e.b3)) a.push(e.b3); out.set(e.w6, a); } });
    });
    return out;
  }
  // the tables of the edited program (null if the program has none or is not edited)
  function tablesOf(E) { const P = E.P; if (!P.tables || !E.edits.raw[P.program.name]) return null; return T.parseTables(E_.getFile(E, P.program.name), P.tables.offset, P.tables); }

  // -> [{sev: 'error'|'warn', file, nr, msg}]; errors block the build
  function problems(E) {
    const out = [], words = E_.words(E), nw = words.length;
    const add = (sev, file, nr, msg) => out.push({ sev, file, nr, msg });
    // dictionary
    if (E_.dictEdited(E)) {
      if (nw > 65535) add('error', E.P.dict.name, null, 'more than 65 535 words');
      words.forEach((w, i) => { if (!w || !C.canEncode(w) || C.encode(w).length > 254) add('error', E.P.dict.name, null, 'word ' + i + ' ' + JSON.stringify(w) + ' is empty, too long or has characters outside the Atari ST set'); });
      if (E.P.dict.source !== E.P.dict.name) add('error', E.P.dict.name, null, 'the retail game has its dictionary packed inside ' + E.P.dict.source + ': new or renamed words need the development build, which loads ' + E.P.dict.name + ' (open a game folder with ' + E.P.dict.name + ')');
      else if (E.edits.dict.add.length) add('warn', E.P.dict.name, null, 'new words exist only in ' + E.P.dict.name + ': the development build (build.cmd) loads it, the retail program does not');
    }
    const nMaps = E.P.amb['MAP_DATA.AMB'].subs.length;
    // a problem the original sub-file has too is a quirk of the game data: reported, never blocking
    for (const file of E_.editedAmbs(E)) for (const nr of E_.editedSubs(E, file)) {
      const orig = new Set(checkSub(E, file, nr, E_.baseSub(E, file, nr), true).map(p => p.msg));
      for (const p of checkSub(E, file, nr, E_.getSub(E, file, nr), false)) add(orig.has(p.msg) ? 'warn' : p.sev, file, nr, orig.has(p.msg) ? p.msg + ' (as in the original)' : p.msg);
    }
    // chest contents vs. the chest slot bits of the start party file (problems new to the edits only)
    if (E.edits.raw['PARTYDAT.SAV'] || E_.editedSubs(E, 'CHESTDAT.AMB').length) {
      const orig = new Set(chestProblems(E.P.amb['CHESTDAT.AMB'].subs, E.P.raw['PARTYDAT.SAV']).map(q => q.nr + q.msg)), p = E_.getFile(E, 'PARTYDAT.SAV');
      const cur = chestProblems(E.P.amb['CHESTDAT.AMB'].subs.map((d, k) => E_.getSub(E, 'CHESTDAT.AMB', k + 1)), p);
      for (const q of cur) if (!orig.has(q.nr + q.msg)) add('warn', 'CHESTDAT.AMB', q.nr, q.msg);
    }
    const checkParty = p => {
      const out = [], add = (sev, f, n, msg) => out.push({ sev, msg });
      if (C.u16(p, 26) < 1 || C.u16(p, 26) > nMaps) add('error', 'PARTYDAT.SAV', null, 'start map ' + C.u16(p, 26) + ' does not exist');
      const m = R.members(p), nc = E.P.amb['CHARDATA.AMB'].subs.length;
      if (m.some(c => c > nc)) add('error', 'PARTYDAT.SAV', null, 'a party member is not a character number 1..' + nc);
      if (p[13] !== m.filter(Boolean).length) add('warn', 'PARTYDAT.SAV', null, 'header "members" (' + p[13] + ') differs from the member list (' + m.filter(Boolean).length + ')');
      if (p[14] < 1 || p[14] > 6 || !m[p[14] - 1]) add('error', 'PARTYDAT.SAV', null, 'the active member slot is empty');
      if (p[15] > 6) add('error', 'PARTYDAT.SAV', null, 'travel mode must be 0..6');
      const mp = F.parseMap(E_.getSub(E, 'MAP_DATA.AMB', C.u16(p, 26)) || new Uint8Array(3000));
      if (p[4] < 1 || p[4] > mp.w || p[5] < 1 || p[5] > mp.h) add('error', 'PARTYDAT.SAV', null, 'start position ' + p[4] + ',' + p[5] + ' is outside map ' + C.u16(p, 26));
      return out;
    };
    if (E.edits.raw['PARTYDAT.SAV']) {
      const orig = new Set(checkParty(E.P.raw['PARTYDAT.SAV']).map(p => p.msg));
      for (const p of checkParty(E_.getFile(E, 'PARTYDAT.SAV'))) add(orig.has(p.msg) ? 'warn' : p.sev, 'PARTYDAT.SAV', null, orig.has(p.msg) ? p.msg + ' (as in the original)' : p.msg);
    }
    let t = null;
    try { t = tablesOf(E); } catch (e) { add('error', E.P.program.name, null, 'game-rule tables: ' + e.message); }
    if (t) {
      const orig = new Set(checkTables(E, E.P.tables, null).map(p => p.msg));
      for (const p of checkTables(E, t, E.P.tables)) add(orig.has(p.msg) ? 'warn' : p.sev, E.P.program.name, null, orig.has(p.msg) ? p.msg + ' (as in the original)' : p.msg);
      if (E.P.program.kind === 'ice') add('warn', E.P.program.name, null, 'this program was packed with Pack-Ice ([cr Elite]); the editor writes it unpacked (' + E.P.program.data.length + ' bytes), which needs more disk space');
    }
    return out;
  }

  // chests whose items and PARTYDAT chest bits disagree -> [{nr, msg}]
  function chestProblems(chests, p) {
    const out = [];
    chests.forEach((d, i) => {
      const bits = R.chestBits(p, i + 1);
      R.itemList(d).forEach((it, j) => {
        const on = (bits >> j) & 1;
        if (!R.itemEmpty(it) && !on) out.push({ nr: i + 1, msg: 'slot ' + (j + 1) + ' holds an item that is not in the chest at the start (PARTYDAT chest bit clear)' });
        if (R.itemEmpty(it) && on) out.push({ nr: i + 1, msg: 'slot ' + (j + 1) + ' is empty but marked as full in PARTYDAT' });
      });
    });
    return out;
  }
  // the original data's own inconsistencies (shown in the Problems tab, never changed)
  function quirks(P) {
    const out = [], E = E_.create(P);
    for (const file of ['MAP_DATA.AMB', 'MAPTEXT.AMB', 'CODETXT.AMB', 'CHARDATA.AMB', 'CHESTDAT.AMB', 'WARESDAT.AMB', 'MON_DATA.AMB']) if (P.amb[file]) P.amb[file].subs.forEach((d, k) => {
      if (d.length) for (const p of checkSub(E, file, k + 1, d, true)) if (!/^derived fields/.test(p.msg)) out.push({ file, nr: k + 1, msg: p.msg });
    });
    for (const q of chestProblems(P.amb['CHESTDAT.AMB'].subs, P.raw['PARTYDAT.SAV'])) out.push({ file: 'CHESTDAT.AMB', nr: q.nr, msg: q.msg });
    P.amb['CHARDATA.AMB'].subs.forEach((c, i) => { const m = R.derivedMismatch(c); if (m.length) out.push({ file: 'CHARDATA.AMB', nr: i + 1, msg: R.charName(c) + ': stored derived fields differ from the equipment (offsets ' + m.join(', ') + ')' }); });
    // music: entries of the song list that point at the module of another song (English release: songs 6 and 15)
    const mu = P.program && M.fromProgram(P.program.data);
    if (mu) mu.info.modules.forEach((m, k) => { const j = mu.info.modules.findIndex(o => o.offset === m.offset); if (j < k) out.push({ file: P.program.name || 'AMBRSTAR.68K', nr: k + 1, msg: 'song ' + (k + 1) + ' (' + m.name + ') plays the module of song ' + (j + 1) + ' (' + mu.info.modules[j].name + ')' }); });
    P.amb['MAP_DATA.AMB'].subs.forEach((s, i) => { const m = F.parseMap(s), used = new Set(m.layers.event); m.events.forEach((e, k) => { if (used.has(k + 1) && e.type > 21) out.push({ file: 'MAP_DATA.AMB', nr: i + 1, msg: 'event ' + (k + 1) + ' has type ' + e.type + ', unknown to the development engine' }); }); });
    return out;
  }

  // -> {ok, files: [{name, data}], problems, log[]}
  function build(E) {
    const probs = problems(E), log = [];
    if (probs.some(p => p.sev === 'error')) return { ok: false, files: [], problems: probs, log };
    const files = [];
    for (const name of E_.editedAmbs(E)) {
      const a = E.P.amb[name];
      if (MUST_STAY_UNPACKED.includes(name) && a.packed) throw new Error(name + ' must stay unpacked');
      const subs = a.subs.map((s, k) => E_.getSub(E, name, k + 1));
      const { data, blobs } = C.ambBuild(subs, a.packed, a);
      if (a.packed) blobs.forEach((b, k) => { if (b !== a.stored[k] && b.length && C.lobInplaceMargin(b) < 0) throw new Error(name + ' #' + (k + 1) + ' cannot be unpacked in place'); });
      const back = C.ambParse(data);   // readBack: the game's loader must see exactly the edited sub-files
      if (back.subs.length !== subs.length || back.subs.some((s, k) => !C.eq(s, subs[k]))) throw new Error('readBack failed: ' + name);
      log.push(name + ': ' + a.size + ' → ' + data.length + ' bytes');
      files.push({ name, data });
    }
    for (const name of Object.keys(E.edits.raw)) {
      let data = E_.getFile(E, name);
      if (name === 'PARTYDAT.SAV' && E.P.save && E.P.save.encrypted) {
        const plain = data; data = R.encryptSave(plain, E.P.save.key);
        if (!C.eq(R.decryptSave(data).plain, plain)) throw new Error('readBack failed: PARTYDAT.SAV');
        log.push(name + ': patched in place, encrypted again like the retail game saves it');
      } else if (E.P.program && name === E.P.program.name) {
        const prg = data;
        if (E.P.program.kind === 'lz5') {
          data = C.packProgram(E.P.program.packed, prg);
          const back = C.unpackProgram(data);
          if (!back || !C.eq(back.data, prg)) throw new Error('readBack failed: ' + name);
          log.push(name + ': game-rule tables changed, packed again (-lz5-): ' + E.P.program.packed.length + ' → ' + data.length + ' bytes');
        } else log.push(name + ': game-rule tables changed, written unpacked (' + data.length + ' bytes)');
      } else log.push(name + ': patched in place');
      files.push({ name, data });
    }
    if (E_.dictEdited(E)) {
      const data = D.buildDictionary(E_.words(E));
      if (D.parseDictionary(data).join('\n') !== E_.words(E).join('\n')) throw new Error('readBack failed: dictionary');
      files.push({ name: E.P.dict.name, data }); log.push(E.P.dict.name + ': ' + E_.words(E).length + ' words');
    }
    const images = writeImages(E, files, log);
    return { ok: true, files, images, playDisks: playDisks(E, images, log), problems: probs, log };
  }
  // the changed files onto copies of the disk images they came from -> [{name, data}]; a file that does not fit leaves
  // its image out (reported in the log); the images are read again and must hold exactly the new files
  function writeImages(E, files, log) {
    const P = E.P, out = [];
    if (!P.images || !P.images.length || !P.files) return out;
    for (const img of P.images) {
      const mine = files.filter(f => P.files[f.name] && P.files[f.name].image === img.name);
      if (!mine.length) continue;
      let d = img.data, bad = null;
      for (const f of mine) { try { d = C.stReplace(d, P.files[f.name].ipath, f.data); } catch (e) { bad = e; break; } }
      if (bad) { log.push(img.name + ': NOT written – ' + bad.message + (bad.missing ? ' (' + C.stFree(img.data) + ' bytes free)' : '')); out.push({ name: img.name, error: bad.message }); continue; }
      const back = new Map(C.stFiles(d).map(x => [x.path.toUpperCase(), x.data]));
      for (const f of mine) if (!C.eq(back.get(P.files[f.name].ipath.toUpperCase()) || new Uint8Array(0), f.data)) throw new Error('readBack failed: ' + f.name + ' on ' + img.name);
      log.push(img.name + ': ' + mine.map(f => f.name).join(', ') + ' replaced, ' + C.stFree(d) + ' bytes free');
      out.push({ name: img.name, data: d });
    }
    return out;
  }

  // the whole set of disks, ready to play -> [{name, data}]: the changed images plus the others as they are. The retail
  // disks are install disks labelled ORIGINAL.A/B/C; the game only accepts play disks, which INSTALL.PRG labels
  // AMBER.A/B/C (tools/make_retail_disks.py does the same). Empty when no image changed; images that failed are left out.
  function playDisks(E, images, log) {
    if (!images.some(i => i.data)) return [];
    return E.P.images.filter(i => !images.some(x => x.name === i.name && x.error)).map(i => {
      const d = (images.find(x => x.name === i.name) || i).data, m = /^ORIGINAL\.([ABC])$/.exec(C.stLabel(d));
      if (m) log.push(i.name + ': play disk AMBER.' + m[1]);
      return { name: i.name, data: m ? C.stSetLabel(d, 'AMBER.' + m[1]) : d };
    });
  }

  const api = { problems, quirks, checkSub, checkTables, placeTypes, tablesOf, chestProblems, build, writeImages, playDisks, zip: files => C.zipStore(files) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASB = api;
})(this);
