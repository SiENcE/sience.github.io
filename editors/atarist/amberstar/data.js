// Game files (ASD): identify the user's files and parse them. Input: {PATH: Uint8Array} from a folder, single files or
// .st disk images (their FAT12 files are taken out). Needs: the Amberfiles (*.AMB), PARTYDAT.SAV and the word dictionary
// (DICTIONA.GER/ENG of the development build, or taken out of the retail program AMBRSTAR.68K). No game data is part of
// this file: only CRC32s to recognise known releases and offsets into the known retail programs.
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js'), F = root.ASF || require('./formats.js'), R = root.ASR || require('./records.js');
  const T = root.ASP || require('./program.js');

  // CRC32 of the shipped files -> disk set(s) (TOSEC names); save-game files differ between dumps
  const KNOWN = {
    'AMBRSTAR.68K': { '6544288a': 'a', '6938c89a': 'cr_euroswap|no_title_screen|original' },
    'AMBRSTAR.PRG': { '58fd4b2d': 'cr_elite', '8a4b243e': 'a', '66f6b7b8': 'cr_euroswap|no_title_screen' },   // Elite: the packed game; others: the loader
    'AUTOMAP.AMB': { '0937400c': 'original', '2bbfb546': 'no_title_screen', 'b087b489': 'a|cr_elite', 'ea7a38df': 'cr_euroswap' },
    'BACKGRND.AMB': { '9cb49bf6': 'a|cr_elite|cr_euroswap|no_title_screen|original' },
    'CHARDATA.AMB': { '2e86acf7': 'a', '9b04b2a6': 'no_title_screen', 'db94dbf3': 'cr_elite' },
    'CHESTDAT.AMB': { '3c629b7e': 'a', '490a833d': 'cr_euroswap', 'ab156e10': 'no_title_screen|original', 'e273a39b': 'cr_elite' },
    'CODETXT.AMB': { '0d98e228': 'cr_euroswap|no_title_screen|original', 'd9dbd0f8': 'a|cr_elite' },
    'COL_PALL.AMB': { 'fa4d8b09': 'a|cr_elite|cr_euroswap|no_title_screen|original' },
    'COM_BACK.AMB': { '2821e0ff': 'a|cr_elite|no_title_screen' },
    'ICON_DAT.AMB': { '261d17cd': 'cr_elite', 'f711362c': 'a|cr_euroswap|no_title_screen|original' },
    'LABBLOCK.AMB': { '3e38ae69': 'a|cr_elite|cr_euroswap|no_title_screen|original' },
    'LAB_DATA.AMB': { '0e3c75c4': 'a|cr_elite|cr_euroswap|no_title_screen|original' },
    'MAPTEXT.AMB': { '19bbf156': 'no_title_screen|original', '4f7d65c5': 'a', '5586f6ac': 'cr_elite', '876f13b0': 'cr_euroswap' },
    'MAP_DATA.AMB': { '1e4d7eae': 'a', '46f8ac25': 'cr_elite', '6c2845b5': 'cr_euroswap|no_title_screen|original' },
    'MON_DATA.AMB': { 'f0e33f1e': 'a|cr_elite|no_title_screen' },
    'MON_GFX.AMB': { '06965d98': 'a|cr_elite|no_title_screen' },
    'PARTYDAT.SAV': { '4a03b6e8': 'a|cr_elite', '6f1efcc3': 'no_title_screen' },
    'PICS80.AMB': { '310ca230': 'a|cr_elite|no_title_screen' },
    'WARESDAT.AMB': { '66558fb7': 'cr_elite', '7d21bc22': 'cr_euroswap|no_title_screen|original', 'e250b99b': 'a' },
  };
  const VARIANTS = { a: ['German', 'de'], cr_elite: ['German (cracked, Elite)', 'de'], no_title_screen: ['English', 'en'],
    original: ['English', 'en'], cr_euroswap: ['English (cracked, Euroswap)', 'en'] };
  // unpacked retail programs: language, where the item icons (128 x 16x16, 4 planes) and the 3D city sky line colours
  // (LAYOUT/DAY.PAL, NIGHT.PAL 168 bytes later: 83 ST colour words each) are linked in, the tables of the combat
  // screen (palette + colours per background, monster frame counts, slot positions; tools/tkeditor/combat.py) and the
  // game-rule tables (races ... messages, program.js; tools/tkeditor/progtables.py TABLES_AT)
  const PROGRAMS = {
    b7470c4e: { lang: 'de', objects: 263578, sky: 292906, combat: { palette: 198942, frames: 98288, slots: 98180 }, tables: 0x49A22 },
    b47312b6: { lang: 'en', objects: 253340, sky: 282668, combat: { palette: 188440, frames: 99888, slots: 99780 }, tables: 0x47224 },
    // [cr Elite]: an older German build (Jan 1992), packed with Pack-Ice instead of Thalion's packer
    '51e8da13': { lang: 'de', objects: 261904, sky: 291232, combat: { palette: 197404, frames: 97994, slots: 97886 }, tables: 0x49398 },
  };
  // disk 3 of a set holds these; some TOSEC dumps have a damaged disk 3 (docs/disk-images.md)
  const DISK3 = ['CHARDATA.AMB', 'PARTYDAT.SAV', 'PICS80.AMB', 'MON_DATA.AMB', 'MON_GFX.AMB', 'COM_BACK.AMB'];
  const SKY_LINES = 83;
  const skyWords = (d, o) => (d && d.length >= o + 2 * SKY_LINES) ? Array.from({ length: SKY_LINES }, (_, i) => C.u16(d, o + 2 * i) & 0x777) : null;
  const REQUIRED = ['MAP_DATA.AMB', 'MAPTEXT.AMB', 'ICON_DAT.AMB', 'CHARDATA.AMB', 'CHESTDAT.AMB', 'WARESDAT.AMB', 'PARTYDAT.SAV'];
  const OPTIONAL = ['AUTOMAP.AMB', 'BACKGRND.AMB', 'CODETXT.AMB', 'COL_PALL.AMB', 'COM_BACK.AMB', 'LABBLOCK.AMB', 'LAB_DATA.AMB',
    'MON_DATA.AMB', 'MON_GFX.AMB', 'PICS80.AMB'];
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');

  // dictionary: .w count, [len incl. this byte][chars] ..., 0
  function parseDictionary(d, off) {
    off = off || 0;
    const count = C.u16(d, off), words = []; let k = off + 2;
    while (k < d.length && d[k]) { words.push(C.decode(d.subarray(k + 1, k + d[k]))); k += d[k]; }
    if (words.length !== count) throw new Error('dictionary: ' + words.length + ' words, header says ' + count);
    return words;
  }
  function buildDictionary(words) {
    const parts = [new Uint8Array([words.length >> 8, words.length & 255])];
    for (const w of words) { const b = C.encode(w); if (b.length < 1 || b.length > 254) throw new Error('bad word length: ' + w); parts.push(new Uint8Array([b.length + 1]), b); }
    parts.push(new Uint8Array([0]));
    return C.concat(parts);
  }
  // the longest chain of [len][printable chars] records preceded by its count and followed by 0 (tools/extract_dictionary.py)
  function findDictionary(d) {
    let best = [0, 0, 0], s = 0; const n = d.length;
    while (s < n - 2) {
      let j = s, cnt = 0;
      for (;;) {
        if (j >= n) break;
        const L = d[j]; if (L < 2 || L > 40 || j + L > n) break;
        let okc = true; for (let q = j + 1; q < j + L; q++) if (d[q] < 0x20 || d[q] === 0x7F) { okc = false; break; }
        if (!okc) break;
        cnt++; j += L;
      }
      if (cnt > best[0]) best = [cnt, s, j];
      s = cnt > 20 ? j : s + 1;
    }
    const [cnt, start, end] = best;
    if (start < 2 || C.u16(d, start - 2) !== cnt || d[end] !== 0) return null;
    return { offset: start - 2, end: end + 1, count: cnt };
  }

  // entries [{path, data}] -> {files: {NAME: {data, path, image?, ipath?}}, images: [{name, data}], problems: []};
  // disk images are opened (a file taken from one remembers it: image = its name, ipath = its path on the disk)
  function collect(entries) {
    const files = {}, problems = [], dup = new Set(), images = [];
    const add = (p, data, from) => {
      const name = p.replace(/\\/g, '/').split('/').pop().toUpperCase();
      if (files[name]) { if (!C.eq(files[name].data, data)) dup.add(name); return; }
      files[name] = from ? { data, path: from + ':' + p, image: from, ipath: p } : { data, path: p };
    };
    for (const e of entries) {
      if (/\.ST$/i.test(e.path)) {
        const iname = e.path.replace(/\\/g, '/').split('/').pop();
        try { const fs = C.stFiles(e.data); if (!images.some(i => i.name === iname)) images.push({ name: iname, data: e.data }); for (const f of fs) add(f.path, f.data, iname); }
        catch (err) { problems.push(e.path + ': ' + err.message); }
      } else add(e.path, e.data);
    }
    for (const n of dup) problems.push(n + ' exists more than once with different contents; the first one is used');
    return { files, images, problems };
  }

  // -> {ok, problems[], warnings[], lang, variant, known, total}
  function identify(files) {
    const problems = [], warnings = [];
    const missing = REQUIRED.filter(n => !files[n]);
    const dict = Object.keys(files).find(n => /^DICTIONA\.(GER|ENG|FRA)$/.test(n));
    if (!dict && !files['AMBRSTAR.68K'] && !files['AMBRSTAR.PRG']) missing.push('DICTIONA.GER/ENG or AMBRSTAR.68K (for the word dictionary)');
    if (missing.length) problems.push('missing files: ' + missing.join(', '));
    if (missing.some(n => DISK3.includes(n)) && (files['AMBRSTAR.68K'] || files['AMBRSTAR.PRG']))
      problems.push('the files of disk 3 are missing: add disk 3 of the same language. The English disk 3 of the TOSEC dumps "original" and "[cr Euroswap]" is damaged; disk 3 of "[no title screen]" works with their disks 1 and 2');
    let known = 0, total = 0; const votes = {};
    for (const n of Object.keys(files)) {
      if (!KNOWN[n]) continue;
      total++;
      const v = KNOWN[n][C.crcHex(files[n].data)];
      if (v) { known++; for (const x of v.split('|')) votes[x] = (votes[x] || 0) + 1; }
      else if (n !== 'PARTYDAT.SAV' && n !== 'CHARDATA.AMB' && n !== 'AUTOMAP.AMB') warnings.push(n + ' is not from a known release (edited or another version)');
    }
    const variant = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || null;
    let lang = variant ? VARIANTS[variant][1] : null;
    if (dict) lang = { GER: 'de', ENG: 'en', FRA: 'fr' }[dict.split('.')[1]];
    if (files['PARTYDAT.SAV'] && R.isEncryptedSave(files['PARTYDAT.SAV'].data)) {
      try { R.decryptSave(files['PARTYDAT.SAV'].data); } catch (e) { problems.push(e.message); }
    }
    return { ok: !problems.length, problems, warnings, lang, variant, known, total };
  }

  function parse(files, images) {
    const id = identify(files);
    const P = { id, amb: {}, raw: {}, dict: null, program: null, objects: null, sky: null, combat: null, tables: null, save: null, images: [], lang: id.lang, warnings: id.warnings.slice() };
    for (const n of Object.keys(files)) {
      if (/\.AMB$/.test(n)) {
        try { const a = C.ambParse(files[n].data); P.amb[n] = { packed: a.packed, subs: a.subs, stored: a.stored, size: files[n].data.length, crc: C.crcHex(files[n].data) }; }
        catch (e) { P.warnings.push(n + ': ' + e.message); }
      }
    }
    // a save written by the retail game is encrypted ("YAY!"): edited as plain data, encrypted again with its key on saving
    const party = files['PARTYDAT.SAV'].data;
    if (R.isEncryptedSave(party)) { const s = R.decryptSave(party); P.raw['PARTYDAT.SAV'] = s.plain; P.save = { encrypted: true, key: s.key }; }
    else { P.raw['PARTYDAT.SAV'] = party; P.save = { encrypted: false }; }
    // the game program: AMBRSTAR.68K (Thalion's packer), or AMBRSTAR.PRG when that is the packed game itself ([cr Elite])
    const progName = files['AMBRSTAR.68K'] ? 'AMBRSTAR.68K' : files['AMBRSTAR.PRG'] ? 'AMBRSTAR.PRG' : null, progFile = progName && files[progName];
    if (progFile) {
      const u = C.unpackProgram(progFile.data);
      const data = u ? u.data : progFile.data, crc = C.crcHex(data), k = PROGRAMS[crc];
      P.program = { data, crc, known: !!k, name: progName, packed: progFile.data, kind: u ? u.kind : 'plain' };
      if (k) { P.objects = data.subarray(k.objects, k.objects + 16384); P.sky = { day: skyWords(data, k.sky), night: skyWords(data, k.sky + 168) }; P.combat = F.combatTables(data, k.combat); if (!P.lang) P.lang = k.lang; }
      // the game-rule tables are edited as byte patches of the unpacked program (edits.raw[program name])
      if (k && k.tables) {
        try { P.tables = T.parseTables(data, k.tables); P.raw[progName] = data; }
        catch (e) { P.warnings.push(progName + ': ' + e.message); }
      }
    }
    P.images = images || [];
    // development layout: the sky line colours are files of their own (src/LAYOUT/DAY.PAL, NIGHT.PAL)
    if (!P.sky && files['DAY.PAL'] && files['NIGHT.PAL']) P.sky = { day: skyWords(files['DAY.PAL'].data, 0), night: skyWords(files['NIGHT.PAL'].data, 0) };
    if (P.sky && !(P.sky.day && P.sky.night)) P.sky = null;
    // development layout: the item icons are a file of their own (src/LAYOUT/OBJECTS.ICN)
    if (!P.objects && files['OBJECTS.ICN'] && files['OBJECTS.ICN'].data.length >= 16384) P.objects = files['OBJECTS.ICN'].data.subarray(0, 16384);
    const dname = Object.keys(files).find(n => /^DICTIONA\.(GER|ENG|FRA)$/.test(n));
    if (dname) P.dict = { words: parseDictionary(files[dname].data), name: dname, source: dname };
    else if (P.program) {
      const f = findDictionary(P.program.data);
      if (!f) throw new Error('no word dictionary found in the program');
      const words = parseDictionary(P.program.data, f.offset);
      if (!P.lang) P.lang = words.includes('HALLO') ? 'de' : 'en';
      P.dict = { words, name: P.lang === 'de' ? 'DICTIONA.GER' : 'DICTIONA.ENG', source: progName };
    }
    P.lang = P.lang || 'de';
    P.baseDict = buildDictionary(P.dict.words);
    return P;
  }

  const api = { KNOWN, VARIANTS, PROGRAMS, DISK3, SKY_LINES, REQUIRED, OPTIONAL, collect, identify, parse, parseDictionary, buildDictionary, findDictionary, hex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASD = api;
})(this);
