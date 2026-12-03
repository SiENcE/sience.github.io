// ROM data of Buck Rogers: Countdown to Doomsday (Genesis): identification, checksums, tables, script modules,
// maps, monsters, items, shops, graphics pieces. Port of tools/brdata.py (node tools/test_data.js: JS == Python).
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.BRC;

  const ROM_SIZE = 0x100000, ROM_CRC = 0x44E3BFFF;
  const A = {
    ECL_TABLE: 0x38CE2, TEXT_TABLE: 0x42B0A, OPNAMES: 0x446E, N_OPS: 94,
    MONSTERS: 0x9E77C, MONSTER_PTR: 0x48F2, MAP_PTR: 0x5770,
    STATS: 0x779E, ITEMS: 0xF17CC, N_ITEMS: 0x5C, ITEM_PTRS: [0xBF0, 0x16254, 0x1628C],
    WORDS: 0x11DC4, WORDS_END: 0x13268, WORD_PTRS: [0x11BA2, 0x11BE6, 0x11C90, 0x13716], SHOP_OFFS: 0x3D76, N_SHOPS: 16, AVAIL: 0xA829, ICONS: 0xA802, XP: 0x0C16,
    SHIPS: 0x17722, N_SHIPS: 6, PREGENS: 0x6BAAD, PREGEN_PTR: 0x1F34, N_PREGENS: 8, MAPS: 0x8FA8D, WALLSETS: 0x51836, N_WALLSETS: 10,
    GAME_SUM: 0xFFFCC, HEADER_SUM: 0x18E, SYSPAL: 0x9710,
  };
  const REC = 214;
  const GFX_TABLES = { pictures: [0x51360, 57, 4], icons: [0xF14F2, 185, 4], party: [0x998C, 12, 4], creatures: [0x9A14, 52, 8], scenes: [0x5130A, 7, 4] };

  const u16 = (d, a) => (d[a] << 8) | d[a + 1];
  const u32 = (d, a) => ((d[a] << 24) | (d[a + 1] << 16) | (d[a + 2] << 8) | d[a + 3]) >>> 0;
  function cstr(d, a) { let e = a; while (d[e] !== 0) e++; return latin1(d.subarray(a, e)); }
  function latin1(b) { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');

  // ---------------------------------------------------------------------------------------------- ROM
  function gameChecksum(rom) {
    let s = 0;
    for (let a = 0; a < 0xFFFB0; a += 4) if (a !== 0x18C) s = (s + u32(rom, a)) >>> 0;
    return s;
  }
  function headerChecksum(rom) { let s = 0; for (let a = 0x200; a < rom.length; a += 2) s = (s + u16(rom, a)) & 0xFFFF; return s; }
  // Game checksum first: the header sum covers it.
  function fixChecksums(rom) {
    const g = gameChecksum(rom);
    rom[A.GAME_SUM] = g >>> 24; rom[A.GAME_SUM + 1] = (g >> 16) & 0xFF; rom[A.GAME_SUM + 2] = (g >> 8) & 0xFF; rom[A.GAME_SUM + 3] = g & 0xFF;
    const h = headerChecksum(rom);
    rom[A.HEADER_SUM] = h >> 8; rom[A.HEADER_SUM + 1] = h & 0xFF;
    return { game: g, header: h };
  }

  // Accepts the plain .md/.bin dump. A 512-byte copier header (.smd) is removed only if the rest is not interleaved;
  // interleaved dumps are refused. Returns { rom, ok, known, crc, problems[], title }.
  function identify(input) {
    let rom = input instanceof Uint8Array ? input : new Uint8Array(input);
    const problems = [];
    if ((rom.length & 0x3FFF) === 0x200) rom = rom.slice(0x200);
    if (rom.length !== ROM_SIZE) problems.push('size is ' + rom.length + ' bytes, expected 1048576');
    const sys = rom.length > 0x110 ? latin1(rom.subarray(0x100, 0x10C)) : '';
    if (sys !== 'SEGA GENESIS') problems.push('no "SEGA GENESIS" header at $100 (headered/interleaved .smd dumps are not supported)');
    const title = rom.length > 0x180 ? latin1(rom.subarray(0x120, 0x140)).trim() : '';
    if (sys === 'SEGA GENESIS' && !/BUCK RODGERS/.test(title)) problems.push('header title is "' + title + '", expected "BUCK RODGERS COUNTDOWN TO DOOMSD"');
    const crc = C.crc32(rom);
    if (!problems.length && crc !== ROM_CRC) problems.push('CRC32 ' + hex(crc, 8) + ', expected ' + hex(ROM_CRC, 8) + ' (Buck Rogers - Countdown to Doomsday (USA, Europe), unmodified)');
    return { rom, ok: problems.length === 0, known: crc === ROM_CRC, crc, problems, title };
  }

  // ---------------------------------------------------------------------------------------------- tables
  // Word table (item names, UI words): u16 offsets from the table start, NUL-terminated strings; some words share
  // bytes (a word can be the tail of another). Found through the lea operand at $11BA2 (4 sites, WORD_PTRS).
  function wordTable(rom) { return u32(rom, A.WORD_PTRS[0]); }
  function readWords(rom) {
    const W = wordTable(rom), n = u16(rom, W) / 2, out = [];
    for (let i = 0; i < n; i++) out.push(cstr(rom, W + u16(rom, W + 2 * i)));
    return out;
  }
  function opnames(rom) {
    const out = [];
    for (let k = 0; k < A.N_OPS; k++) out.push(cstr(rom, A.OPNAMES + u16(rom, A.OPNAMES + 2 * k)));
    return out;
  }
  function moduleTable(rom, t) {
    const base = u32(rom, t), out = [];
    for (let i = t + 4, k = 0; rom[i] !== 0xFF; i++, k++) out.push([rom[i], base + u32(rom, base + 4 * k)]);
    return out;
  }
  function modules(rom) {
    const res = {};
    for (const [kind, t] of [['ecl', A.ECL_TABLE], ['text', A.TEXT_TABLE]]) {
      const tab = moduleTable(rom, t);
      tab.forEach(([m, a], k) => {
        const d = C.tolerant(rom, a);
        const r = res[m] || (res[m] = { id: m });
        r[kind] = d.bytes; r[kind + '_addr'] = a; r[kind + '_bits'] = d.clean ? d.bit - a * 8 : null;
        r[kind + '_slot'] = k;
      });
    }
    return res;
  }
  function textStrings(t) {
    const out = []; let p = 0;
    while (p < t.length) {
      let e = p; while (e < t.length && t[e] !== 0) e++;
      out.push([p, latin1(t.subarray(p, e))]);
      p = e + 1;
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- ECL
  const ECL_BASE = 0x6AF6;
  const CNT = {0x00: 0, 0x01: 1, 0x02: 1, 0x03: 2, 0x04: 3, 0x05: 3, 0x06: 3, 0x07: 3, 0x08: 2, 0x09: 2, 0x0A: 1,
    0x0B: 3, 0x0C: 4, 0x0D: 0, 0x0E: 1, 0x0F: 2, 0x10: 2, 0x11: 1, 0x12: 1, 0x13: 0, 0x14: 4, 0x16: 0,
    0x17: 0, 0x18: 0, 0x19: 0, 0x1A: 0, 0x1B: 0, 0x1C: 0, 0x1F: 4, 0x20: 1, 0x21: 3, 0x22: 3, 0x23: 3,
    0x24: 0, 0x29: 0, 0x2A: 3, 0x2C: 0, 0x2D: 0, 0x2E: 5, 0x2F: 3, 0x30: 3, 0x32: 1, 0x33: 0, 0x35: 3,
    0x36: 2, 0x37: 1, 0x38: 1, 0x39: 1, 0x3A: 0, 0x3D: 0, 0x3E: 0, 0x40: 2, 0x41: 2, 0x42: 0, 0x43: 1,
    0x44: 0, 0x45: 2, 0x46: 2, 0x47: 0, 0x48: 1, 0x49: 6, 0x4A: 0, 0x4B: 1, 0x4C: 2, 0x4E: 0, 0x4F: 0,
    0x50: 0, 0x51: 1, 0x52: 0, 0x53: 4, 0x54: 3, 0x55: 4, 0x56: 3, 0x57: 1, 0x58: 0, 0x59: 1, 0x5A: 0,
    0x5B: 0, 0x5C: 6};
  // (CNT = the fetches of each handler; SKILLDAMAGE 6 and the unused JOURNAL 2 / ANIMATE 0 verified from the handlers)
  CNT[0x3F] = 2; CNT[0x4D] = 0;
  // never used and not implemented: the handler jumps to $4022 ("command not supported!")
  const UNSUPPORTED = new Set([0x10, 0x15, 0x1D, 0x1E, 0x28, 0x34, 0x35, 0x3B, 0x3C]);   // SAVETABLE ($35): used once, in the debug module 00
  // a false IF skips the next instruction with the counts of the table $482E ($3748), which are wrong for SPACECOMBAT,
  // ADDNPC and the variable-length opcodes
  const SKIP_TABLE = 0x482E;
  function ifSkipQuirks(rom, mods, names) {
    const T = rom.subarray(SKIP_TABLE, SKIP_TABLE + 94), out = [];
    for (const m of Object.keys(mods).map(Number).sort((a, b) => a - b)) {
      const rows = mods[m].listing.filter(r => r.ops);
      for (let i = 0; i + 1 < rows.length; i++) { const a = rows[i], b = rows[i + 1]; if (a.op >= 0x16 && a.op <= 0x1B && T[b.op] !== b.ops.length) out.push([m, a.addr, b.name, T[b.op], b.ops.length]); }
    }
    return out;
  }
  const VAR = new Set([0x25, 0x26, 0x27, 0x2B, 0x31]);
  const TERM = new Set([0x00, 0x01, 0x13, 0x20, 0x42]);
  const isIf = op => op >= 0x16 && op <= 0x1B;
  const ENTRY_NAMES = ['run', 'search', 'precamp', 'campint', 'init'];
  class EclBad extends Error {}

  function eclOperand(d, p) {
    if (p + 1 >= d.length) throw new EclBad('eof');
    const c = d[p], lo = d[p + 1];
    if (![0, 1, 2, 3, 0x80, 0x81].includes(c)) throw new EclBad('bad operand type');
    if (c === 0) return [[c, lo], p + 2];
    if (p + 2 >= d.length) throw new EclBad('eof');
    return [[c, lo | d[p + 2] << 8], p + 3];
  }
  function eclInstr(d, p) {
    const op = d[p];
    if (op === 0x5C) {   // NEWREGION boundary, n, then n rectangles x1,y1,x2,y2 (handler $3FB4)
      let [a, q] = eclOperand(d, p + 1); let n; [n, q] = eclOperand(d, q);
      if (n[0] !== 0) throw new EclBad('NEWREGION count not immediate');
      const ops = [a, n];
      for (let i = 0; i < 4 * n[1]; i++) { let o; [o, q] = eclOperand(d, q); ops.push(o); }
      return [op, ops, q];
    }
    if (VAR.has(op)) {
      let [a, q] = eclOperand(d, p + 1); let n; [n, q] = eclOperand(d, q);
      if (n[0] !== 0) throw new EclBad('count operand not immediate');
      const ops = [a, n];
      for (let i = 0; i < n[1]; i++) { let o; [o, q] = eclOperand(d, q); ops.push(o); }
      return [op, ops, q];
    }
    if (!(op in CNT)) throw new EclBad('opcode without operand count');
    const ops = []; let q = p + 1;
    for (let i = 0; i < CNT[op]; i++) { let o; [o, q] = eclOperand(d, q); ops.push(o); }
    return [op, ops, q];
  }
  function eclJumps(op, ops) {
    if (op === 1 || op === 2) return [ops[0][1]];
    if (op === 0x25 || op === 0x26) return ops.slice(2).map(o => o[1]);
    return [];
  }
  // Flow walk from the 5 entry GOTOs (same order as the Python walker, so the results are identical).
  function eclWalk(d) {
    const todo = [0, 4, 8, 12, 16], seen = new Map(), labels = new Set();
    const ends = new Map();   // next -> op of the instruction ending there (for the IF test)
    while (todo.length) {
      let p = todo.pop();
      while (p >= 0 && p < d.length && !seen.has(p)) {
        let r;
        try { r = eclInstr(d, p); } catch (e) { if (e instanceof EclBad) break; throw e; }
        const [op, ops, q] = r;
        seen.set(p, r);
        if (!ends.has(q)) ends.set(q, []);
        ends.get(q).push(op);
        for (const t of eclJumps(op, ops)) { labels.add(t - ECL_BASE); todo.push(t - ECL_BASE); }
        if (TERM.has(op) && !(ends.get(p) || []).some(isIf)) break;
        p = q;
      }
    }
    return { seen, labels };
  }
  function eclFmt(o) {
    const [c, v] = o;
    return c === 0 ? String(v) : c === 1 ? '[' + hex(v, 4) + ']' : c === 2 ? '#' + v : c === 3 ? '&' + hex(v, 4)
      : c === 0x80 ? 'T' + hex(v, 4) : 'S' + hex(v, 4);
  }
  function eclListing(d, names) {
    const { seen, labels } = eclWalk(d);
    const rows = []; let p = 0;
    while (p < d.length) {
      if (seen.has(p)) {
        const [op, ops, q] = seen.get(p);
        const args = ops.map((o, k) => (op === 1 || op === 2 || ((op === 0x25 || op === 0x26) && k >= 2)) ? 'L' + hex(o[1], 4) : eclFmt(o));
        rows.push({ addr: p + ECL_BASE, label: labels.has(p), len: q - p, op, name: names[op], args, ops: ops.map(o => [o[0], o[1]]) });
        p = q;
      } else {
        let j = p; while (j < d.length && !seen.has(j)) j++;
        rows.push({ addr: p + ECL_BASE, data: j - p });
        p = j;
      }
    }
    return rows;
  }

  // ---------------------------------------------------------------------------------------------- game data
  const STAT_FIELDS = ['class', 'type', 'rof2', 'dice', 'sides', 'bonus', 'flag', 'range'];
  function readStats(rom) { const o = {}; for (let i = 1; i < 0x27; i++) o[i] = Array.from(rom.subarray(A.STATS + 8 * i, A.STATS + 8 * i + 8)); return o; }
  function itemName(words, r) { return [words[r[3]], words[r[2]], words[r[1]]].filter(w => w).join(' '); }
  function readItems(rom, words) {
    const o = {};
    for (let i = 1; i < A.N_ITEMS; i++) {
      const r = Array.from(rom.subarray(A.ITEMS + 10 * i, A.ITEMS + 10 * i + 10));
      o[i] = { rec: r, base: r[0], name: itemName(words, r), tier: r[4], price: (r[6] << 8) | r[7] };
    }
    return o;
  }
  function readShops(rom) {
    const out = [];
    for (let k = 0; k < A.N_SHOPS; k++) {
      const a = A.SHOP_OFFS + u16(rom, A.SHOP_OFFS + 2 * k), n = rom[a];
      out.push({ addr: a, items: Array.from(rom.subarray(a + 1, a + 1 + n)) });
    }
    return out;
  }
  // The files are found through the code that loads them (lea operands at $48F2 / $5770), so a ROM whose
  // files were moved by the builder parses too.
  function readMonsters(rom, addr) {
    addr = addr || u32(rom, A.MONSTER_PTR);
    const s = C.stream(rom, addr), b = s.bytes, n = u16(b, 0);
    const ids = Array.from(b.subarray(2, 2 + n)), recs = [], names = [];
    for (let k = 0; k < n; k++) {
      const r = b.subarray(2 + n + k * REC, 2 + n + (k + 1) * REC);
      recs.push(Array.from(r));
      let e = 0; while (e < 16 && r[e]) e++;
      names.push(latin1(r.subarray(0, e)));
    }
    return { addr, segs: s.segs.map(x => x.length), bits: s.bit - addr * 8, ids, recs, names };
  }
  // The pregenerated team: one LZW stream (lea operand at $1F34) -> $FFBA68: 8 x 214-byte records, then $D0 bytes.
  function readPregens(rom, addr) {
    addr = addr || u32(rom, A.PREGEN_PTR);
    const s = C.stream(rom, addr), b = s.bytes, recs = [];
    for (let k = 0; k < A.N_PREGENS; k++) recs.push(Array.from(b.subarray(k * REC, (k + 1) * REC)));
    return { addr, segs: s.segs.map(x => x.length), bits: s.bit - addr * 8, recs, tail: Array.from(b.subarray(A.N_PREGENS * REC)) };
  }
  function readXp(rom) { const o = []; for (let k = 0; k < 4; k++) { const l = []; for (let j = 0; j < 8; j++) l.push(u32(rom, A.XP + 32 * k + 4 * j)); o.push(l); } return o; }
  // Combat tables: name -> [address, bytes, signed]; readers verified in the code ($0B98 attack value =
  // [8 * (career - 1) + level - 2], $0B20 hit die [career - 1] + CON bonus [CON], $6E9E STR [STR], $6EBC DEX [DEX]).
  const COMBAT_TABLES = { attack: [0x0BB0, 32, false], hitdie: [0x0B78, 4, false], con: [0x0B7C, 22, true],
    strdmg: [0x7741, 23, true], strhit: [0x7758, 23, true], dex: [0x776F, 23, true], init: [0x7786, 23, true] };
  function readCombat(rom) {
    const o = {};
    for (const k in COMBAT_TABLES) { const [a, n, s] = COMBAT_TABLES[k]; o[k] = Array.from(rom.subarray(a, a + n), b => s && b > 127 ? b - 256 : b); }
    return o;
  }
  // Space-combat ship types: 6 records of 34 bytes, copied by $19C60 when a ship is created (type 5 = the party's ship)
  function readShips(rom) { const o = []; for (let k = 0; k < A.N_SHIPS; k++) o.push(Array.from(rom.subarray(A.SHIPS + 34 * k, A.SHIPS + 34 * (k + 1)))); return o; }
  function readMaps(rom, addr) {
    addr = addr || u32(rom, A.MAP_PTR);
    const s = C.stream(rom, addr), b = s.bytes, n = u16(b, 0);
    const ids = Array.from(b.subarray(2, 2 + n)), maps = [];
    for (let k = 0; k < n; k++) maps.push(Array.from(b.subarray(2 + n + k * 0x400, 2 + n + (k + 1) * 0x400)));
    return { addr, segs: s.segs.map(x => x.length), bits: s.bit - addr * 8, ids, maps };
  }
  function readWallsets(rom) {
    const o = [];
    for (let i = 0; i < A.N_WALLSETS; i++) {
      const a = A.WALLSETS + u16(rom, A.WALLSETS + 2 * i);
      o.push({ addr: a, gfx: Array.from(rom.subarray(a, a + 16)), door: Array.from(rom.subarray(a + 16, a + 32)) });
    }
    return o;
  }
  // Door bits as the game computes them at $57DA (region clipping not applied): per side door class + 1, 2 -> 1.
  function doorPlane(m, door) {
    const f = t => { const v = (door[t] + 1) & 0xFF; return v === 2 ? 1 : v; };
    const out = [];
    for (let c = 0; c < 256; c++) {
      const p0 = m[c], p1 = m[256 + c];
      out.push(f(p0 >> 4) | f(p0 & 15) << 2 | f(p1 >> 4) << 4 | f(p1 & 15) << 6);
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- pieces
  // [u16 tiles][u16 map bytes][u16 palette mask][tilemap][32-byte palette per mask bit][tiles * 32 bytes]
  function readPiece(rom, addr) {
    const s = C.stream(rom, addr), b = s.bytes;
    const ntiles = u16(b, 0), mapb = u16(b, 2), pmask = u16(b, 4);
    let p = 6;
    const map = []; for (let i = 0; i < mapb / 2; i++) map.push(u16(b, p + 2 * i));
    p += mapb;
    const pals = {};
    for (let k = 0; k < 4; k++) if (pmask >> k & 1) { const l = []; for (let i = 0; i < 16; i++) l.push(u16(b, p + 2 * i)); pals[k] = l; p += 32; }
    return { addr, bits: s.bit - addr * 8, tiles: ntiles, map, pals, tiledata: b.slice(p, p + ntiles * 32), rest: b.length - p - ntiles * 32 };
  }
  // pictures loaded from single code sites (lea operands): the overland maps of screen mode 1 ($83F4 / $8400)
  const GFX_SITES = { overland: [0x83FA, 0x8406] };
  function gfxEntries(rom, name) {
    if (GFX_SITES[name]) return GFX_SITES[name].map(s => ({ addr: u32(rom, s), raw: Array.from(rom.subarray(s, s + 4)) }));
    const [t, n, size] = GFX_TABLES[name], o = [];
    for (let i = 0; i < n; i++) o.push({ addr: u32(rom, t + size * i), raw: Array.from(rom.subarray(t + size * i, t + size * (i + 1))) });
    return o;
  }

  // ---------------------------------------------------------------------------------------------- piece table $F14F2
  // The 185 pointers at $F14F2 (gfx 'icons'): 0-109 icons (system palette); the rest is reached only through six base
  // pointers, indexed by the wall-set group [$B419] = LOADPIECES n / 3 (art) or by a palette number (port of brdata.py).
  const PIECE_TABLE = 0xF14F2, PIECE_COUNT = 185;
  const BF_ROWS = 0x30D8, BF_NROWS = 22;   // battlefield feature rows (the lists at $300E use rows 1-22)
  const PIECE_KINDS = [['palette', 0x976E], ['wall_ns', 0x1531C], ['wall_we', 0x1532C], ['floor', 0x1530C], ['battle_a', 0x15580], ['battle_b', 0x15590]];
  const BATTLE_FRAMES = { battle_a: 0x154A9, battle_b: 0x154ED };   // moveq #frames-1,d7 before the two $15798 calls
  const TPL_WALL = 0xD2A2;
  // (col, row) per tilemap word of a wall art frame, from the cell template $D2A2 (W/E: flag bit 3 = one block lower)
  function wallShapes(rom) {
    const ns = {}, we = {};
    for (let k = 0; k < 54; k++) {
      const a = TPL_WALL + 6 * k, h = s16(u16(rom, a)), d = s16(u16(rom, a + 2)), f = u16(rom, a + 4), c = k % 9, r = Math.floor(k / 9);
      if (h >= 0) ns[h >> 1] = [c, r];
      if (d >= 0) we[d >> 1] = f & 8 ? [c - 3, r + 6] : [c, r];
    }
    const out = {};
    for (const [name, m] of [['ns', ns], ['we', we]]) {
      const cells = Object.keys(m).map((_, i) => m[i]);
      const x0 = Math.min(...cells.map(v => v[0])), y0 = Math.min(...cells.map(v => v[1]));
      out[name] = cells.map(([c, r]) => [c - x0, r - y0]);
    }
    return out;
  }
  function pieceTable(rom) {
    const starts = PIECE_KINDS.map(([k, a]) => [(u32(rom, a) - PIECE_TABLE) / 4, k]).sort((x, y) => x[0] - y[0]);
    const pal0 = starts.find(s => s[1] === 'palette')[0];
    const bounds = [[0, 'icon']].concat(starts, [[PIECE_COUNT, null]]), out = [];
    for (let j = 0; j + 1 < bounds.length; j++) {
      const [s, k] = bounds[j], e = bounds[j + 1][0];
      for (let i = s; i < e; i++) {
        const g = k === 'icon' ? null : i - s;
        out.push({ kind: k, group: g, palette: k === 'palette' ? i : k === 'icon' ? null : pal0 + g, frames: BATTLE_FRAMES[k] ? rom[BATTLE_FRAMES[k]] + 1 : null });
      }
    }
    return out;
  }
  // Code that loads an area palette through $976C with a constant: [use, code address, immediate byte]
  const PALETTE_SITES = [['fight_venus', 0x150E0, 0x150E3], ['fight_mars', 0x15108, 0x1510B], ['save_screen', 0x1B5E, 0x1B5F], ['space_ship', 0x1737A, 0x1737B]];
  const SPACE_PAL = [0x17C2C, 0x17C2D, 0x17C3B];   // space combat: palette $10 + (5 or ship type [$9924])
  function paletteCodeUses(rom) {
    const out = PALETTE_SITES.map(([use, site, imm]) => [rom[imm], use, site]);
    const [site, own, base] = SPACE_PAL;
    for (let t = 0; t <= rom[own]; t++) out.push([rom[base] + t, 'space_type' + t, site]);
    // sorted like Python's list sort: palette, then use, then site
    return out.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) || a[2] - b[2]);
  }

  // ---------------------------------------------------------------------------------------------- overland maps
  // Screen mode 1 (modules 40 / 50, VIEW 4,$71 / $72). The loader $8360 (jump table $83D8) picks the picture and puts
  // its terrain table into $B556: Venus (lea $2F9A at $83F4, picture $83FA), Mars (lea $2FC6 at $8400, $8406).
  // Table = (u16 last tile, u16 priority) ranges; the class of a tile = index of its range.
  const OVERLAND = [['Venus', 0x83F6, 0x83FA, 0x72], ['Mars', 0x8402, 0x8406, 0x71]];
  const OV_SIZE = 64, OV_MAXPOS = 62;   // 64 x 64 tiles; the move routine $4B20 refuses x or y >= $3E
  // the tables have no count ($CD16 walks until tile <= last); they lie back to back: Venus $2F9A (11 ranges) ends at
  // the Mars table $2FC6 (12), which ends at the battlefield type lists $2FF6. Edits keep these sizes.
  const OV_RANGES = { Venus: 11, Mars: 12 };
  // tile index as $CCF4 gets it from VRAM: (word & $7FF) - base, where $9DD4 stored (w & $FC00) | (w & $3FF) + base
  const overlandTile = w => w & 0x3FF;
  function rangeOf(ranges, t) { let i = 0; while (i < ranges.length - 1 && t > ranges[i][0]) i++; return i; }
  // [97AD] for the party at tile (x, y) ($CCB6): the 2 x 2 tiles (x,y) (x+1,y) (x+1,y+1) (x,y+1), the class of the
  // tile with the highest priority (signed word compare, start -1 with class 0; ties: the later tile). A table that does not cover a tile: the game would read on
  // past its end; here the last range is used (the editor refuses such tables).
  function overlandClass(ranges, map, x, y) {
    let best = -1, cls = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const i = rangeOf(ranges, overlandTile(map[(y + dy) * OV_SIZE + x + dx])), p = ranges[i][1];
      if (!(best > p)) { best = p; cls = i; }
    }
    return cls;
  }
  function overlandClasses(ranges, map) {
    const tileClass = map.map(w => rangeOf(ranges, overlandTile(w))), posClass = [];
    for (let y = 0; y < OV_MAXPOS; y++) for (let x = 0; x < OV_MAXPOS; x++) posClass.push(overlandClass(ranges, map, x, y));
    return { tileClass, posClass };
  }
  function readOverland(rom) {
    return OVERLAND.map(([name, tlea, plea, view]) => {
      const table = u16(rom, tlea), addr = u32(rom, plea), p = readPiece(rom, addr);
      let top = 0; for (const w of p.map) top = Math.max(top, overlandTile(w));
      const ranges = Array.from({ length: OV_RANGES[name] }, (_, k) => [u16(rom, table + 4 * k), s16(u16(rom, table + 4 * k + 2))]);
      const c = overlandClasses(ranges, p.map);
      return { name, view, addr, table, tablePtr: tlea, tiles: p.tiles, top, ranges, tileClass: c.tileClass, posClass: c.posClass };
    });
  }

  // ---------------------------------------------------------------------------------------------- solar system map
  // Module 22, VIEW 2,92 = screen mode 6 (builder $87D0, background $EA350). $B91C runs once per frame while flying:
  // time [9BBA] += 1; 6 rings (radius $BE5E, speed $BE6A, bodies $BE76, gravity $BE82, sprite attribute $BE8E), a
  // start phase per body ($BE9A: high byte = angle of 256 per turn, low byte = interpolation). Body k -> object
  // $B0B4 + $12 k; arriving there sets [979B] = k + 1. Editable: [address, count, type] (sun = gravity immediate at
  // $BC1C; encRoll / encChance / encCooldown = the random-encounter roll at $BBA4).
  const SPACE_TABLES = { radius: [0xBE5E, 6, 's16'], speed: [0xBE6A, 6, 'u16'], gravity: [0xBE82, 6, 's16'], phase: [0xBE9A, 13, 'u16'],
    sun: [0xBC1C, 1, 's16'], encRoll: [0xBBB9, 1, 'u8'], encChance: [0xBBC3, 1, 'u8'], encCooldown: [0xBBC8, 1, 'u16'],
    scan: [0xD69A, 78, 'u16'] };   // scan panel $D52A: per body 6 word ids (name, population, atmosphere, gravity, revolution, rotation / diameter)
  const SPACE_CENTRE = 0xF8;
  const s16 = v => (v & 0x8000 ? v - 0x10000 : v);
  function readSpace(rom) {
    const o = {};
    for (const k in SPACE_TABLES) {
      const [a, n, t] = SPACE_TABLES[k], v = [];
      for (let i = 0; i < n; i++) v.push(t === 'u8' ? rom[a + i] : t === 's16' ? s16(u16(rom, a + 2 * i)) : u16(rom, a + 2 * i));
      o[k] = v;
    }
    o.count = []; o.attr = []; o.sine = [];
    for (let i = 0; i < 6; i++) { o.count.push(u16(rom, 0xBE76 + 2 * i)); o.attr.push(u16(rom, 0xBE8E + 2 * i)); }
    for (let i = 0; i < 65; i++) o.sine.push(s16(u16(rom, 0x6B54 + 2 * i)));
    return o;
  }
  function spaceSin(sine, a) { a &= 0xFF; if (a >= 0x80) return -spaceSin(sine, a - 0x80); if (a > 0x40) a = 0x80 - a; return sine[a]; }
  // positions [x, y] of the 13 bodies at time [9BBA] (after the increment), exactly as $B91C computes them
  function spacePositions(t, time) {
    const out = []; let k = 0;
    for (let r = 0; r < 6; r++) {
      const d5 = (time * t.speed[r]) & 0xFFFF;
      for (let j = 0; j < t.count[r]; j++, k++) {
        const a = (d5 + t.phase[k]) & 0xFFFF, i = a >> 8, f = a & 0xFF;
        let x = (spaceSin(t.sine, i + 0x40) * (0xFF - f) + spaceSin(t.sine, i + 0x41) * f) >> 8;
        let y = (spaceSin(t.sine, i) * (0xFF - f) + spaceSin(t.sine, i + 1) * f) >> 8;
        x = Math.floor(s16(x & 0xFFFF) * t.radius[r] / 16384); y = Math.floor(s16(y & 0xFFFF) * t.radius[r] / 16384);
        out.push([s16((x + SPACE_CENTRE) & 0xFFFF), s16((y + SPACE_CENTRE) & 0xFFFF)]);
      }
    }
    return out;
  }
  // ring of each body (0..5)
  function spaceRings(t) { const o = []; t.count.forEach((n, r) => { for (let j = 0; j < n; j++) o.push(r); }); return o; }

  // Icon of an item record, as $A7BC + $A850 compute it: id = table $A802[base]; ids >= $80 (not $FF) get + tier * $12;
  // ids $13/$14 get + $59 when record byte 5 & $30. Result: id < $80 = index into the icon table $F14F2;
  // $80-$8B = a party figure; >= $8C = icon index 8 + (id - $8C) mod $12 drawn in colour variant (id - $8C) / $12
  // (0-4, the racial tier). Returns { id, index, tier, figure } (index null = no icon).
  function itemIcon(P, rec) {
    let id = P.icons[rec[0]];
    if (id === undefined) return { id: 0xFF, index: null };
    if (id === 0x13 || id === 0x14) { if (rec[5] & 0x30) id += 0x59; }
    else if (id >= 0x80 && id !== 0xFF) id = (id + rec[4] * 0x12) & 0xFF;
    if (id === 0xFF) return { id, index: null };
    if (id < 0x80) return { id, index: id, tier: 0 };
    if (id < 0x8C) return { id, index: null, figure: id - 0x80 };
    const n = id - 0x8C;
    return { id, index: 8 + n % 0x12, tier: Math.min(Math.floor(n / 0x12), 4) };
  }

  // Picture ids (PICTURE n, LOADMONSTER's 3rd operand): $B7B4 looks n up in the id list $51326 (-> table $51360),
  // ids >= $70 in $51302 (-> $5130A, large 36 x 15 pictures). Lists end with a byte >= $80.
  function pictureIds(rom) {
    const lst = a => { const o = []; while (rom[a] < 0x80) o.push(rom[a++]); return o; };
    return { pictures: lst(0x51326), scenes: lst(0x51302) };
  }
  // picture id -> { cat, index } or null
  function pictureById(P, id) {
    for (const cat of ['pictures', 'scenes']) { const i = P.picids[cat].indexOf(id); if (i >= 0) return { cat, index: i }; }
    return null;
  }

  // ---------------------------------------------------------------------------------------------- animation
  // Encounter picture animation (port of brdata.picture_anim_*; verified in the game, tools/verify_anim_run.py):
  // $51444 + 4i -> [n][n offsets]; n = 0: one track at +1, else track j (frame byte $B4D0 + j) at base + byte[1 + j].
  // Tracks are (frame, duration) pairs, a byte >= $80 jumps by its signed value, $FF holds. $DFF2 runs once per call
  // of the frame routine $DF18 (once per frame while the game waits, screen modes 1, 6, 8, 11, 15).
  const PIC_ANIM = 0x51444;
  function pictureAnims(rom) {
    const out = [];
    for (let i = 0; i < GFX_TABLES.pictures[1]; i++) {
      const a = u32(rom, PIC_ANIM + 4 * i), n = rom[a];
      out.push({ addr: a, n, tracks: n === 0 ? [a + 1] : Array.from({ length: n }, (_, j) => a + rom[a + 1 + j]) });
    }
    return out;
  }
  const pictureAnimState = anim => ({ pos: anim.tracks.slice(), cnt: anim.tracks.map(() => 0), cur: anim.tracks.map(() => 0) });
  // one call of $DFF2 (st is changed); true when a track read a new frame (the picture is redrawn)
  function pictureAnimStep(rom, st) {
    let changed = false;
    for (let j = 0; j < st.pos.length; j++) {
      let c = (st.cnt[j] - 1) & 0xFFFF;
      if (c & 0x8000) {
        let p = st.pos[j];
        for (;;) {
          const b = rom[p++];
          if (b & 0x80) { p += b - 256; if (b === 0xFF) break; continue; }
          let d = rom[p++]; if (d & 0x80) d |= 0xFF00;            // ext.w + mulu.w #6
          c = (c + d * 6) & 0xFFFF; st.cur[j] = b; changed = true;
          break;
        }
        st.pos[j] = p;
      }
      st.cnt[j] = c;
    }
    return changed;
  }
  function pictureAnimRun(rom, anim, frames) {
    const st = pictureAnimState(anim), out = [];
    for (let t = 0; t < frames; t++) out.push(pictureAnimStep(rom, st) ? st.cur.slice() : null);
    return out;
  }
  // tilemap words ($950E) for the track frames cur: n = 0 the frame itself, else frame of track n-1 overlaid by the
  // words of tracks n-2..0 (frame != 0) that differ from frame 0
  function pictureCompose(map, n, cur, per = 121) {
    if (n === 0) return Array.from(map.slice(cur[0] * per, cur[0] * per + per));
    const out = Array.from(map.slice(cur[n - 1] * per, cur[n - 1] * per + per));
    for (let j = n - 2; j >= 0; j--) {
      if (!cur[j]) continue;
      for (let k = 0; k < per; k++) { const w = map[cur[j] * per + k]; if (w !== map[k]) out[k] = w; }
    }
    return out;
  }
  // Area palette cycle ($E048, mode 8): acc [D85E] += [9BCB] per frame; at >= $780 the last [9BCA] (= 3) colours of
  // palette line 2 rotate one place towards colour 13. Speeds come from the scripts (SAVE 96 / 32 / 0,[9BCB]).
  const PAL_CYCLE = { count: 0x11AD, period: 0xE05C };     // move.b #3,$9BCA / cmp.w #$780,d0 immediates
  const paletteCycle = rom => ({ count: rom[PAL_CYCLE.count], period: u16(rom, PAL_CYCLE.period) });
  function paletteCycleStep(line, count) {
    if (count <= 1) return line.slice();
    const k = 16 - count;
    return line.slice(0, k).concat(line.slice(k + 1), [line[k]]);
  }
  function paletteCycleSteps(speed, frames, acc = 0, period = 0x780) {
    const out = []; let n = 0;
    for (let t = 0; t < frames; t++) { acc += speed; if (acc >= period) { acc -= period; n++; } out.push(n); }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- sound
  // Port of brdata.read_sound (EA's Z80 driver "SHayes1991"): SOUND n / code call $1B900 with id n (0..$4B); the class
  // byte $1B9D4[n]: bit 7 music c & $7F (songs $1BAC0, the song at $388DA = song 0 plays first), bit 6 sample c & $3F
  // ($1BA20 + rate $1BAA0; 0 = cancel: clears the Z80 command byte $0B), else effect c & $3F ($1BAF4, 23 bytes to Z80 $3A; 0 = nothing).
  const SND = { class: 0x1B9D4, n: 0x4C, songs: 0x1BAC0, nsongs: 13, samples: 0x1BA20, rates: 0x1BAA0, nsamples: 32,
    effects: 0x1BAF4, neffects: 44, silence: 0x1B998, call: 0x1B900 };
  function soundKind(c) {
    if (c & 0x80) return ['music', c & 0x7F];
    if (c & 0x40) return c & 0x3F ? ['sample', c & 0x3F] : ['cancel', 0];
    return c & 0x3F ? ['effect', c & 0x3F] : ['none', 0];
  }
  // code sites jsr $1B900 with a constant id just before (moveq #n,d0 / move.w #n,d0 / move.b #n,d0) -> [[n, addr]]
  function soundCodeUsers(rom) {
    const out = [];
    for (let a = 0x200; a < 0x40000; a++) {
      if (rom[a] !== 0x4E || rom[a + 1] !== 0xB9 || rom[a + 2] !== 0 || rom[a + 3] !== 1 || rom[a + 4] !== 0xB9 || rom[a + 5] !== 0) continue;
      if (rom[a - 2] === 0x70) out.push([rom[a - 1], a]);
      else if ((rom[a - 4] === 0x30 || rom[a - 4] === 0x10) && rom[a - 3] === 0x3C && rom[a - 2] === 0) out.push([rom[a - 1], a]);
    }
    return out;
  }
  // samples (verified in the game): [u16 BE recorded Hz][u16 BE n][start][0][n - 2 bytes of 4-bit DPCM, high nibble
  // first]; each nibble adds the signed delta at driver + $2C2 to an 8-bit accumulator (the DAC value). Rate byte b =
  // delay loop: 2 * 3579545 / (485 + 34 b) per second, ~94 % of it in the game (3 400 cycles per frame of sync, measured)
  const Z80_CLOCK = 3579545, SND_DELTAS = 0x19D86 + 0x2C2, SND_FRAME_CYCLES = 59720, SND_PAUSE = 3400;
  const sampleHeader = (rom, a) => ({ hz: u16(rom, a), n: u16(rom, a + 2), start: rom[a + 4], pad: rom[a + 5] });
  function sampleDecode(rom, a, nbytes) {
    const h = sampleHeader(rom, a), delta = Array.from(rom.subarray(SND_DELTAS, SND_DELTAS + 16), d => d > 127 ? d - 256 : d);
    const n = nbytes === undefined ? h.n - 2 : nbytes, out = new Uint8Array(2 * Math.max(0, n));
    let acc = h.start, k = 0;
    for (let i = 0; i < n; i++) { const b = rom[a + 6 + i]; acc = (acc + delta[b >> 4]) & 0xFF; out[k++] = acc; acc = (acc + delta[b & 15]) & 0xFF; out[k++] = acc; }
    return out;
  }
  const sampleRate = b => 2 * Z80_CLOCK / (485 + 34 * (b || 1));
  const sampleRateGame = b => sampleRate(b) * (1 - SND_PAUSE / SND_FRAME_CYCLES);
  function readSound(rom) {
    return { class: Array.from(rom.subarray(SND.class, SND.class + SND.n)),
      songs: Array.from({ length: SND.nsongs }, (_, k) => u32(rom, SND.songs + 4 * k)),
      samples: Array.from({ length: SND.nsamples }, (_, k) => [u32(rom, SND.samples + 4 * k), rom[SND.rates + k]]),
      effects: Array.from({ length: SND.neffects }, (_, k) => u32(rom, SND.effects + 4 * k)),
      silence: u32(rom, SND.silence), code: soundCodeUsers(rom) };
  }
  // Song / instrument / effect formats of the driver: port of brdata.song_events, instrument, note_freq, effect_record,
  // effect_freqs, read_music (format notes there and in docs/formats/FORMATS.md "Sound"; verified in the game).
  const DRV = 0x19D86;
  const SND_DRV = { instr: DRV + 0x392, ninstr: 48, fnumLo: DRV + 0x3F2, fnumHi: DRV + 0x446, nnotes: 84, run0: DRV + 0xE7, prog0: DRV + 0x14D, regs: DRV + 0xBAC };
  const SND_DRUM_VOICES = [[0x0BC0, 0x075A, 0x075F, 0x1034], [0x0C2C, 0x077E, 0x0783, 0x0C5A], [0x0C08, 0x07A2, 0x07A2, 0x0E38], [0x0BE4, 0x07BE, 0x07C3, null]];
  const SND_DRUMS = { 0x24: 0, 0x29: 0, 0x26: 1, 0x2D: 1, 0x36: 2, 0x30: 2, 0x2A: 2, 0x2C: 2, 0x31: 3, 0x33: 3, 0x2E: 3 };
  function songEvents(rom, start, maxTicks) {
    const end = u32(rom, start - 4), n = end - start, wraps = n % 0x100 === 0, lim = maxTicks === undefined ? null : maxTicks;
    const byte = q => rom[start + (wraps ? q % n : q)];
    let p = byte(0) < 0x80 ? 1 : 0, run = rom[SND_DRV.run0], t = 1;
    const ev = [];
    for (;;) {
      const pos = p;
      if (byte(p) & 0x80) run = byte(p++);
      const st = run, hi = st & 0xF0;
      if (hi === 0x80 || hi === 0x90 || hi === 0xC0) ev.push([t, pos, st, byte(p++)]);
      else if (st === 0xFC) {
        ev.push([t, pos, st, byte(p)]);
        if (byte(p) !== 0x80) return { events: ev, end: 'end', bytes: p + 1, ticks: t };
        p++;
        while (p % 0x100) p++;
      } else { ev.push([t, pos, st, null]); return { events: ev, end: 'hang', bytes: p, ticks: t }; }
      t += byte(p++);
      if ((lim === null && wraps && p > n) || (lim !== null && t > lim) || ev.length > 100000) return { events: ev, end: 'loop', bytes: n, ticks: t - 1 };
    }
  }
  function instrumentRegs(rom, a) {
    const out = [];
    for (let i = SND_DRV.regs; rom[i]; i++) out.push([rom[i], rom[DRV + a + (rom[i] >> 2)]]);
    return out;
  }
  function instrument(rom, k) {
    const a = rom[SND_DRV.instr + 2 * k] | rom[SND_DRV.instr + 2 * k + 1] << 8;
    return { addr: a, regs: instrumentRegs(rom, a), bytes: instrumentBytes(rom, a) };
  }
  // editable bytes of an instrument record: offsets 12-35, 44 (FB/ALG), 45 (L/R/AMS/FMS); 40 / 41 belong to the note-on
  const INSTR_OFFSETS = Array.from({ length: 24 }, (_, i) => 12 + i).concat([44, 45]);
  const instrumentBytes = (rom, a) => INSTR_OFFSETS.map(o => rom[DRV + a + o]);
  function noteFreq(rom, key) {
    while (key < 12) key += 12;
    while (key >= 0x60) key -= 12;
    return rom[SND_DRV.fnumHi + key - 12] << 8 | rom[SND_DRV.fnumLo + key - 12];
  }
  function effectRecord(rom, a) {
    const steps = []; let i = 2;
    while (i < 22 && rom[a + i]) { const d = rom[a + i + 1]; steps.push([rom[a + i], d > 127 ? d - 256 : d]); i += 2; }
    return { prog: rom[a], key: rom[a + 1], steps, ended: i < 23 && rom[a + i] === 0, size: i + 1, bytes: Array.from(rom.subarray(a, a + i + 1)) };
  }
  function effectFreqs(rom, a) {
    const e = effectRecord(rom, a);
    let f = noteFreq(rom, e.key);
    const out = [f];
    for (const [n, d] of e.steps) for (let k = 0; k < n; k++) {
      let g = (f + d) & 0xFFFF;
      if ((g ^ f) & 0x800) g = (g & 0xFF) | (((g >> 8) + (d >= 0 ? 4 : -4)) & 0xFF) << 8;
      f = g; out.push(f);
    }
    return out;
  }
  function readMusic(rom) {
    const S = readSound(rom);
    return {
      songs: S.songs.map(a => { const s = songEvents(rom, a); return { end: s.end, bytes: s.bytes, ticks: s.ticks, events: s.events }; }),
      instruments: Array.from({ length: SND_DRV.ninstr }, (_, k) => instrument(rom, k)),
      drums: SND_DRUM_VOICES.map(([b, lo, hi, psg]) => ({ addr: b, regs: instrumentRegs(rom, b), bytes: instrumentBytes(rom, b), freq: rom[DRV + hi] << 8 | rom[DRV + lo], psg })),
      drumKeys: Object.keys(SND_DRUMS).map(Number).sort((x, y) => x - y).map(k => [k, SND_DRUMS[k]]),
      effects: S.effects.map(a => a ? effectRecord(rom, a) : null),
      notes: Array.from({ length: SND_DRV.nnotes }, (_, i) => rom[SND_DRV.fnumHi + i] << 8 | rom[SND_DRV.fnumLo + i]),
    };
  }

  // ---------------------------------------------------------------------------------------------- parse
  function parse(rom) {
    const words = readWords(rom), names = opnames(rom), mods = modules(rom);
    for (const m in mods) {
      const r = mods[m];
      r.strings = textStrings(r.text);
      r.listing = eclListing(r.ecl, names);
    }
    const gfx = {};
    for (const k of Object.keys(GFX_TABLES).concat(Object.keys(GFX_SITES))) gfx[k] = gfxEntries(rom, k);
    const syspal = []; for (let i = 0; i < 32; i++) syspal.push(u16(rom, A.SYSPAL + 2 * i));
    return {
      words, opnames: names, items: readItems(rom, words), stats: readStats(rom), shops: readShops(rom),
      avail: Array.from(rom.subarray(A.AVAIL, A.AVAIL + 0x27)), icons: Array.from(rom.subarray(A.ICONS, A.ICONS + 0x27)),
      monsters: readMonsters(rom), pregens: readPregens(rom), xp: readXp(rom), ships: readShips(rom), combat: readCombat(rom), maps: readMaps(rom), wallsets: readWallsets(rom), picids: pictureIds(rom),
      overland: readOverland(rom), space: readSpace(rom), skip: Array.from(rom.subarray(SKIP_TABLE, SKIP_TABLE + 94)), ifskip: ifSkipQuirks(rom, mods, names),
      treasureDrop: Array.from(rom.subarray(0x3978, 0x3978 + 34)),   // TREASURE ($392C) drops these item ids (verified in the game)
      pieces: pieceTable(rom), wallShapes: wallShapes(rom), paletteUses: paletteCodeUses(rom),
      bfRows: Array.from({ length: BF_NROWS }, (_, k) => Array.from(rom.subarray(BF_ROWS + 11 * k, BF_ROWS + 11 * k + 11))),   // battlefield feature rows ($149BA)
      picAnims: pictureAnims(rom), palCycle: paletteCycle(rom),
      sound: readSound(rom),   // SOUND n -> music / sample / effect ($1B900)
      music: readMusic(rom),   // song events, instruments, drum voices, effect records of the Z80 driver   // encounter picture tracks ($51444), area palette cycle ($E048)
      modules: mods, gfx, syspal,
    };
  }

  const api = { A, REC, GFX_TABLES, ROM_SIZE, ROM_CRC, ECL_BASE, CNT, VAR, TERM, ENTRY_NAMES, STAT_FIELDS,
    u16, u32, cstr, latin1, hex, gameChecksum, headerChecksum, fixChecksums, identify,
    readWords, wordTable, opnames, moduleTable, modules, textStrings, eclInstr, eclWalk, eclListing, eclFmt, eclOperand,
    readStats, readItems, itemName, readShops, readMonsters, readPregens, readXp, readShips, readCombat, COMBAT_TABLES, readMaps, readWallsets, doorPlane,
    readPiece, gfxEntries, OVERLAND, OV_SIZE, OV_MAXPOS, OV_RANGES, overlandTile, overlandClass, overlandClasses, readOverland, SPACE_TABLES, readSpace, spacePositions, spaceRings, UNSUPPORTED, SKIP_TABLE, ifSkipQuirks, itemIcon, pictureIds, pictureById, pictureAnims, pictureAnimState, pictureAnimStep, pictureAnimRun, pictureCompose, paletteCycle, paletteCycleStep, paletteCycleSteps, SND, soundKind, soundCodeUsers, readSound, SND_DRV, SND_DRUMS, songEvents, instrument, instrumentRegs, instrumentBytes, INSTR_OFFSETS, DRV, noteFreq, effectRecord, effectFreqs, readMusic, sampleHeader, sampleDecode, sampleRate, sampleRateGame, PIECE_TABLE, pieceTable, wallShapes, paletteCodeUses, BF_ROWS, BF_NROWS, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRD = api;
})(typeof self !== 'undefined' ? self : this);
