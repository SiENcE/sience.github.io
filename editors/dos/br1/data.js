// Game folder identification and parsing. Data module BRD; uses BRCodec (codec.js).
(function (root) {
  'use strict';
  const C = root.BRCodec || (typeof require !== 'undefined' ? require('./codec.js') : null);

  // German release ("BuckRogers1_deutsch"), CRC32 + size of every file. START.EXE of this copy is patched against the
  // code-wheel question (see rom/BuckRogers1_deutsch/Liesmich.txt); the unpatched EXE is accepted with a warning.
  const KNOWN = {
    '8X8D0.DAX': [4571, 0xAEBACE2B], '8X8D1.DAX': [16016, 0x3C01A956], '8X8D2.DAX': [14360, 0xCF377B15],
    '8X8D3.DAX': [30102, 0xBD05A533], '8X8D4.DAX': [30720, 0x19E72DD5], '8X8D5.DAX': [31704, 0xE2B46AEB],
    '8X8D6.DAX': [15077, 0x4EAEAF3B], 'BACK1.DAX': [11510, 0x8ACAAFE6], 'BACK2.DAX': [7847, 0xBF63383D],
    'BACK3.DAX': [18651, 0x99BB5057], 'BACK4.DAX': [21907, 0x07BA98E9], 'BACK5.DAX': [22995, 0x305A1102],
    'BACK6.DAX': [7834, 0x34ADD67A], 'BIGPIC1.DAX': [60190, 0xEC3924A4], 'BIGPIC2.DAX': [35669, 0x011B8B65],
    'BIGPIC3.DAX': [24876, 0xD49EBD0C], 'BIGPIC4.DAX': [71190, 0x79127E0E], 'BIGPIC5.DAX': [37159, 0x9701E586],
    'BIGPIC6.DAX': [31665, 0x85092586], 'BORDERS.DAX': [671, 0x70C79F0B], 'CHARS.DAX': [32070, 0x702C2B21],
    'COMSPR.DAX': [16980, 0xAFC694FF], 'CPIC1.DAX': [2436, 0x3521793B], 'CPIC2.DAX': [8115, 0x9437FF3F],
    'CPIC3.DAX': [22507, 0xB26C52DE], 'CPIC4.DAX': [20777, 0xB7661444], 'CPIC5.DAX': [18797, 0x02DC69F6],
    'CPIC6.DAX': [11716, 0x3AD10D1D], 'CURSOR.DAX': [132, 0x8387C9AB], 'ECL1.DAX': [13170, 0xB60DC29B],
    'ECL2.DAX': [26532, 0xF6AC9FFE], 'ECL3.DAX': [31849, 0x42280E7E], 'ECL4.DAX': [36407, 0xEBA01DE4],
    'ECL5.DAX': [32435, 0x0A05E292], 'ECL6.DAX': [41240, 0xFDA02C2A], 'GAME.OVR': [208014, 0xDECA8E38],
    'GEO1.DAX': [629, 0x40076976], 'GEO2.DAX': [1170, 0xBC868287], 'GEO3.DAX': [4442, 0x7DA8D379],
    'GEO4.DAX': [2983, 0x9645BF79], 'GEO5.DAX': [1802, 0xCA9A12B3], 'GEO6.DAX': [2904, 0x50A0E705],
    'HITEK.DAX': [16523, 0xBD1FF358], 'ITEM0.DAX': [1534, 0x90D197C4], 'ITEMS': [351, 0x53C6B563],
    'LOTEK.DAX': [16267, 0xDDB1E2F4], 'MARSCOM.DAX': [15741, 0x10DB36FA], 'MON0CHA.DAX': [6134, 0xDB77CC19],
    'MON0ITM.DAX': [4650, 0xCF53D50F], 'MON0SPC.DAX': [1198, 0x5C42EE12], 'MUSIC.DAX': [19441, 0x0D0AFB34],
    'PIC1.DAX': [50856, 0xB5EBCDDF], 'PIC2.DAX': [58957, 0x22EA7E14], 'PIC3.DAX': [39309, 0x96748B16],
    'PIC4.DAX': [36612, 0xF0AD52C3], 'PIC5.DAX': [93566, 0xA0BBCEFC], 'PIC6.DAX': [73924, 0xFD449DA1],
    'PIC7.DAX': [15256, 0xA3CC30A9], 'PIC8.DAX': [20238, 0x079342D3], 'PIC9.DAX': [7802, 0x1A9E6E45],
    'SHIPS.DAX': [50598, 0x20BF5842], 'SPRIT1.DAX': [2333, 0xFE82697E], 'SPRIT2.DAX': [9087, 0x260C8C02],
    'SPRIT3.DAX': [27650, 0x6267768F], 'SPRIT4.DAX': [19245, 0x2995C3CB], 'SPRIT5.DAX': [18719, 0xD7104D96],
    'SPRIT6.DAX': [14076, 0x6870D153], 'START.EXE': [72240, 0x8BCCA702], 'TITLE.DAX': [27550, 0xC7779D55],
    'VENUSCOM.DAX': [16259, 0x0A652C95], 'WALLDEF1.DAX': [1342, 0xA66DD7D9], 'WALLDEF2.DAX': [1526, 0x00642561],
    'WALLDEF3.DAX': [2942, 0x7FB723D5], 'WALLDEF4.DAX': [3930, 0x07D7F538], 'WALLDEF5.DAX': [3478, 0xE22C1136],
    'WALLDEF6.DAX': [1624, 0xA3BE1AEE],
  };
  const REQUIRED = Object.keys(KNOWN);

  // What each archive holds (from the loaders in docs/buck-rogers-countdown-to-doomsday/src); details: docs/formats.
  const KINDS = [
    [/^ECL\d/, 'scripts (ECL)'], [/^GEO\d/, 'maps'], [/^WALLDEF\d/, 'wall sets'], [/^8X8D\d/, '8×8 wall tiles'],
    [/^BACK\d/, 'backdrops'], [/^BIGPIC\d/, 'big pictures'], [/^PIC\d/, 'pictures'], [/^CPIC\d/, 'combat icons'],
    [/^SPRIT\d/, 'sprites'], [/^CHARS$/, 'character icons'], [/^COMSPR$/, 'combat sprites'], [/^MON\dCHA$/, 'monsters'],
    [/^MON\dITM$/, 'monster items'], [/^MON\dSPC$/, 'monster effects'], [/^ITEM0$/, 'item data'], [/^SHIPS$/, 'ships'],
    [/^MUSIC$/, 'music'], [/^TITLE$/, 'title pictures'], [/^(HITEK|LOTEK|MARSCOM|VENUSCOM)$/, 'combat tiles'],
    [/^BORDERS$/, 'screen borders'], [/^CURSOR$/, 'cursor'],
  ];
  function kindOf(name) { const b = name.replace(/\.DAX$/i, ''); for (const [re, k] of KINDS) if (re.test(b)) return k; return ''; }

  const hex = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n || 2, '0');

  // files: {NAME: Uint8Array} (names upper-case, no directory). -> {ok, files, problems[], warnings[], known}
  function identify(files) {
    const problems = [], warnings = [];
    const missing = REQUIRED.filter(n => !files[n] && n !== 'START.EXE');
    if (missing.length) problems.push('missing files: ' + missing.join(', '));
    let known = 0, differ = [];
    for (const n of REQUIRED) {
      const f = files[n]; if (!f) continue;
      const [size, crc] = KNOWN[n];
      if (f.length === size && C.crc32(f) === crc) known++; else differ.push(n);
    }
    if (!files['START.EXE']) warnings.push('START.EXE not found (only needed for the text tables)');
    if (differ.length) warnings.push('differs from the known German release: ' + differ.join(', '));
    return { ok: !problems.length, files, problems, warnings, known, total: REQUIRED.length };
  }

  // -> P: {archives: {NAME: {name, kind, size, records: [{id, data, comp}]}}, raw: {NAME: Uint8Array}}
  function parse(files) {
    const archives = {}, errors = [];
    for (const n of Object.keys(files).sort()) {
      if (!/\.DAX$/.test(n)) continue;
      try { const d = C.daxParse(files[n]); archives[n] = { name: n, kind: kindOf(n), size: files[n].length, records: d.records }; }
      catch (e) { errors.push(n + ': ' + e.message); }
    }
    return { archives, raw: files, errors };
  }

  const api = { KNOWN, REQUIRED, identify, parse, kindOf, hex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRD = api;
})(this);
