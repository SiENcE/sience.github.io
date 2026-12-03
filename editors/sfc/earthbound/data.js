// EarthBound game data tables: items, enemies, battle actions, PSI, enemy groups (port of tools/eb_data.py, docs/formats/DATA.md).
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const H = R.hiromOff;
  const TABLES = {
    item: { base: 0xD55000, size: 39, count: 254 }, enemy: { base: 0xD59589, size: 94, count: 231 }, action: { base: 0xD57B68, size: 12, count: 318 },
    psi: { base: 0xD58A50, size: 15, count: 53 }, group: { base: 0xD0C60D, size: 8, count: 484 },
    shop: { base: 0xD576B2, size: 7, count: 66 }, party: { base: 0xD5F5F5, size: 20, count: 4 }, growth: { base: 0xD5EA5B, size: 7, count: 4 }, exp: { base: 0xD58F49, size: 4, count: 400 }, place: { base: 0xD57880, size: 31, count: 24 },
    cell: { base: 0xD01880, size: 2, count: 20480 }, spawn: { ptrs: 0xD0B880, end: 0xD0C60D, count: 203 },
    // battle backgrounds (docs/formats/BATTLEBG.md)
    groupbg: { base: 0xCBD89A, size: 4, count: 484 }, bglayer: { base: 0xCADCA1, size: 17, count: 327 }, bgmove: { base: 0xCAF258, size: 10, count: 120 }, bgdist: { base: 0xCAF708, size: 17, count: 135 },
  };
  const SPAWN_MAX = 8;
  const PSI_NAMES = { base: 0xD58D7A, size: 25, count: 17 };
  const NAME_LEN = 25;
  // { name, off, size, kind }  kinds: u unsigned LE, text = 25 name bytes, ptr = 4 bytes (24-bit address + 0)
  const f = (name, off, size, kind) => ({ name, off, size, kind: kind || 'u' });
  const FIELDS = {
    item: [f('name', 0, 25, 'text'), f('type', 25, 1), f('cost', 26, 2), f('users', 28, 1), f('action', 29, 2), f('p0', 31, 1), f('p1', 32, 1), f('p2', 33, 1),
      f('p3', 34, 1), f('help', 35, 4, 'ptr')],
    enemy: [f('the', 0, 1), f('name', 1, 25, 'text'), f('gender', 26, 1), f('kind', 27, 1), f('sprite', 28, 2), f('overworld', 30, 2), f('flags', 32, 1),
      f('hp', 33, 2), f('pp', 35, 2), f('exp', 37, 4), f('money', 41, 2), f('u43', 43, 2), f('encounter', 45, 4, 'ptr'), f('death', 49, 4, 'ptr'),
      f('palette', 53, 1), f('u54', 54, 1), f('music', 55, 1), f('offense', 56, 2), f('defense', 58, 2), f('speed', 60, 1), f('guts', 61, 1), f('iq', 62, 1),
      f('res0', 63, 1), f('res1', 64, 1), f('res2', 65, 1), f('res3', 66, 1), f('res4', 67, 1), f('miss', 68, 1), f('order', 69, 1), f('act0', 70, 2),
      f('act1', 72, 2), f('act2', 74, 2), f('act3', 76, 2), f('final', 78, 2), f('arg0', 80, 1), f('arg1', 81, 1), f('arg2', 82, 1), f('arg3', 83, 1),
      f('farg', 84, 1), f('u85', 85, 1), f('u86', 86, 1), f('droprate', 87, 1), f('drop', 88, 1), f('u89', 89, 1), f('u90', 90, 1), f('u91', 91, 1),
      f('u92', 92, 1), f('u93', 93, 1)],
    action: [f('direction', 0, 1), f('target', 1, 1), f('kind', 2, 1), f('pp', 3, 1), f('text', 4, 4, 'ptr'), f('code', 8, 4, 'ptr')],
    psi: [f('group', 0, 1), f('level', 1, 1), f('category', 2, 1), f('u3', 3, 1), f('action', 4, 2), f('ness', 6, 1), f('paula', 7, 1), f('poo', 8, 1),
      f('u9', 9, 1), f('u10', 10, 1), f('text', 11, 4, 'ptr')],
    group: [f('list', 0, 4, 'ptr'), f('b4', 4, 1), f('b5', 5, 1), f('b6', 6, 1), f('b7', 7, 1)],
    shop: [0, 1, 2, 3, 4, 5, 6].map((k) => f('s' + k, k, 1)),
    party: [f('u0', 0, 2), f('u2', 2, 2), f('money', 4, 2), f('level', 6, 2), f('u8', 8, 2)].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => f('i' + k, 10 + k, 1))),
    growth: ['offense', 'defense', 'speed', 'guts', 'vitality', 'iq', 'luck'].map((n, k) => f(n, k, 1)),
    exp: [f('exp', 0, 4)],
    cell: [f('id', 0, 2)],
    spawn: [f('flag', 0, 2), f('rate', 2, 1), f('rateflag', 3, 1)].concat([0, 1, 2, 3, 4, 5, 6, 7].reduce((a, k) => a.concat([f('w' + k, 4 + 3 * k, 1), f('g' + k, 5 + 3 * k, 2)]), [])),
    place: [f('name', 0, 25, 'text'), f('flag', 25, 2), f('x', 27, 2), f('y', 29, 2)],
    groupbg: [f('l1', 0, 2), f('l2', 2, 2)],
    bglayer: ['gfx', 'pal', 'bpp', 'cycle', 'c1a', 'c1b', 'c2a', 'c2b', 'speed', 'm0', 'm1', 'm2', 'm3', 'd0', 'd1', 'd2', 'd3'].map((n, k) => f(n, k, 1)),
    bgmove: ['dur', 'hv', 'vv', 'ha', 'va'].map((n, k) => f(n, 2 * k, 2)),
    bgdist: [f('dur', 0, 2), f('type', 2, 1), f('freq', 3, 2), f('amp', 5, 2), f('phase', 7, 1), f('comp', 8, 2), f('facc', 10, 2), f('aacc', 12, 2), f('speed', 14, 1), f('cacc', 15, 2)],
  };
  // value limits the editor enforces (ids that index other tables)
  const itemRefs = (o, names) => { for (const n of names) o[n] = 253; return o; };
  const LIMITS = { cell: { id: 202 }, spawn: { g0: 483, g1: 483, g2: 483, g3: 483, g4: 483, g5: 483, g6: 483, g7: 483 }, shop: itemRefs({}, [0, 1, 2, 3, 4, 5, 6].map((k) => 's' + k)), party: itemRefs({ level: 99 }, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => 'i' + k)), item: { action: 317, users: 255 }, psi: { action: 317, group: 17, level: 5 }, action: { direction: 1, target: 4 },
    groupbg: { l1: 326, l2: 326 }, bgdist: { type: 4 },
    bglayer: { gfx: 102, pal: 113, bpp: 4, cycle: 3, c1a: 15, c1b: 15, c2a: 15, c2b: 15, m0: 119, m1: 119, m2: 119, m3: 119, d0: 134, d1: 134, d2: 134, d3: 134 },
    enemy: { act0: 317, act1: 317, act2: 317, act3: 317, final: 317, drop: 253, gender: 3, kind: 2, the: 1, droprate: 7, miss: 16, order: 3 } };
  const SPEC = {}; for (const t in FIELDS) { SPEC[t] = {}; for (const x of FIELDS[t]) SPEC[t][x.name] = x; }
  const TYPE_CLASS = { 0x00: 'other', 0x10: 'equipment', 0x20: 'food / drink', 0x30: 'tool / key item' };
  const SLOTS = ['weapon', 'body', 'arms', 'other'];
  const USERS = [[1, 'Ness'], [2, 'Paula'], [4, 'Jeff'], [8, 'Poo']];
  const GENDERS = { 1: 'male', 2: 'female', 3: 'neutral' }, KINDS = { 0: 'normal', 1: 'insect', 2: 'metal' };
  const DIRECTIONS = { 0: 'party', 1: 'enemy' }, TARGETS = { 0: 'none', 1: 'one', 2: 'random', 3: 'row', 4: 'all' };
  const PSI_LEVELS = { 1: 'alpha', 2: 'beta', 3: 'gamma', 4: 'sigma', 5: 'omega' }, PSI_CATEGORIES = { 1: 'attack', 2: 'recover', 4: 'support', 8: 'teleport' };

  const chars = (raw) => { let s = ''; for (const b of raw) { if (b === 0) break; s += b >= 0x50 && b < 0xB0 ? String.fromCharCode(b - 0x30) : '[' + b.toString(16).toUpperCase().padStart(2, '0') + ']'; } return s; };
  // string -> fixed-length zero padded bytes, or null when it cannot be encoded (printable ASCII only, at most length-1 characters)
  function encodeName(s, length) {
    length = length || NAME_LEN;
    if (s.length >= length) return null;
    const out = new Uint8Array(length);
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 0x20 || c >= 0x80) return null; out[i] = c + 0x30; }
    return out;
  }
  // spawn records are contiguous and addressed through a pointer table: { off, len } of record i
  function spawnSpan(rom, i) {
    const t = TABLES.spawn, po = H(t.ptrs), ptr = (k) => (k < t.count ? H(rom[po + 4 * k] | rom[po + 4 * k + 1] << 8 | rom[po + 4 * k + 2] << 16) : H(t.end));
    return { off: ptr(i), len: ptr(i + 1) - ptr(i) };
  }
  const spawnEntries = (rom, i) => (spawnSpan(rom, i).len - 4) / 3;
  const recOff = (tab, i, rom) => (tab === 'spawn' ? spawnSpan(rom, i).off : H(TABLES[tab].base) + TABLES[tab].size * i);
  // does record i have this field (spawn records have 0-8 entries)
  const hasField = (rom, tab, i, name) => { if (tab !== 'spawn') return true; const x = SPEC.spawn[name]; return x.off < 4 || (x.off - 4) / 3 < spawnEntries(rom, i); };

  function EbData(rom) { this.rom = rom; }
  const P = EbData.prototype;
  P.get = function (tab, i, name) {
    const x = SPEC[tab][name], r = this.rom, o = recOff(tab, i, r) + x.off;
    if (x.kind === 'text') return chars(r.subarray(o, o + x.size));
    let v = 0; for (let k = x.size - 1; k >= 0; k--) v = v * 256 + r[o + k];
    return v;
  };
  P.record = function (tab, i) { const o = {}; for (const x of FIELDS[tab]) if (hasField(this.rom, tab, i, x.name)) o[x.name] = this.get(tab, i, x.name); return o; };
  P.has = function (tab, i, name) { return hasField(this.rom, tab, i, name); };
  P.count = (tab) => TABLES[tab].count;
  P.psiName = function (k) { const o = H(PSI_NAMES.base) + 25 * k; return chars(this.rom.subarray(o, o + 25)); };
  P.groupList = function (g) {
    const r = this.rom, out = []; let q = H(this.get('group', g, 'list') & 0xFFFFFF);
    while (r[q] !== 0xFF && out.length < 32) { out.push([r[q], r[q + 1] | r[q + 2] << 8]); q += 3; }
    return out;
  };
  // write a field into a work ROM (bytes); text takes a string, others a number
  function put(rom, tab, i, name, v) {
    const x = SPEC[tab][name], o = recOff(tab, i, rom) + x.off;
    if (x.kind === 'text') { rom.set(encodeName(v), o); return; }
    for (let k = 0; k < x.size; k++) { rom[o + k] = v % 256; v = Math.floor(v / 256); }
  }
  // validation of a value for a field: '' when fine
  function reason(tab, name, v) {
    const x = SPEC[tab] && SPEC[tab][name]; if (!x) return 'no such field';
    if (x.kind === 'text') return typeof v === 'string' && v.length > 0 && encodeName(v) ? '' : 'a name has 1-24 printable ASCII characters';
    if (!Number.isInteger(v) || v < 0) return 'must be a whole number';
    if (x.kind === 'ptr') return v >= 0xC00000 && v < 0x1000000 ? '' : 'a text pointer is a ROM address $C00000-$FFFFFF';
    if (v >= Math.pow(256, x.size)) return 'must be at most ' + (Math.pow(256, x.size) - 1);
    const lim = LIMITS[tab] && LIMITS[tab][name]; if (lim !== undefined && v > lim) return 'must be at most ' + lim;
    return '';
  }
  const describeType = (t) => (t & 0x30) === 0x10 ? 'equipment: ' + SLOTS[(t >> 2) & 3] + (t & 1 ? ', ranged' : '') : (TYPE_CLASS[t & 0x30] || '?');
  const describeUsers = (u) => USERS.filter((q) => u & q[0]).map((q) => q[1]).join(', ') || 'nobody';
  const api = { hasField, spawnEntries, EbData, TABLES, PSI_NAMES, FIELDS, SPEC, LIMITS, recOff, chars, encodeName, put, reason, describeType, describeUsers, TYPE_CLASS, SLOTS, USERS, GENDERS, KINDS,
    DIRECTIONS, TARGETS, PSI_LEVELS, PSI_CATEGORIES, NAME_LEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBDATA = api;
})(typeof self !== 'undefined' ? self : this);
