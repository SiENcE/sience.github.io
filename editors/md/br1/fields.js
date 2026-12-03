// Field definitions for the editor: 214-byte character/monster record, stat table, item record, names.
// Sources: docs/BuckRogersCtD/docs/RECORD-FIELDS.md, ROM-FORMATS.md, SHOPS.md (status tags kept: v = verified,
// p = from the port/code, i = inferred). Big-endian multi-byte values.
(function (root) {
  'use strict';
  const RACES = ['other', 'human', 'desert runner', 'tinker', 'robot', 'Leander/Zane'];
  const CAREERS = ['engineer', 'rocket jock', 'medic', 'warrior', 'rogue'];
  const SEXES = ['male', 'female'];
  const SIZES = { 1: 'normal', 2: 'tall (1x2)', 3: 'wide (2x1)' };
  const SKILLS = ['zero-G', 'perception', 'demolition', 'stealth', 'climbing', 'fast talk', 'first aid',
    'repair rocket', 'library search', 'programming'];
  const CAREER_SKILLS = ['jury-rig', 'pilot rocket', 'treat wounds', 'tactics/leadership', 'bypass security'];

  // [offset, size, key, label, kind, status, extra]; kind: str16 | u8 | u16 | u32 | enum | s8
  const RECORD = [
    [0, 16, 'name', 'Name', 'str16', 'v'],
    [16, 1, 'str', 'STR', 'u8', 'v'], [17, 1, 'dex', 'DEX', 'u8', 'v'], [18, 1, 'con', 'CON', 'u8', 'v'],
    [19, 1, 'cha', 'CHA', 'u8', 'v'], [20, 1, 'tech', 'TECH', 'u8', 'v'],
    [21, 1, 'save', 'Saving-throw target', 'u8', 'p'],
    [22, 1, 'sex', 'Sex', 'enum', 's', SEXES],
    [23, 1, 'race', 'Race', 'enum', 'c', RACES],
    [24, 1, 'career', 'Career', 'enum', 'v', CAREERS],
    [25, 1, 'level', 'Level', 'u8', 'v'],
    [26, 4, 'credits', 'Credits carried', 'u32', 'p'],
    [30, 4, 'xp', 'XP total', 'u32', 'v'],
    [34, 1, 'attack', 'Attack value (THAC0 table $0BB0)', 'u8', 'v'],
    [35, 1, 'size', 'Size type', 'enum', 'p', SIZES],
    [36, 1, 'move', 'Movement', 'u8', 'v'],
    [37, 1, 'armor', 'Base armor (AC = armor - 50 ...)', 'u8', 'v'],
    [38, 1, 'att1n', 'Attack 1: attacks x2', 'u8', 'c'], [40, 1, 'att1d', 'Attack 1: dice', 'u8', 'c'],
    [42, 1, 'att1s', 'Attack 1: die sides', 'u8', 'c'], [44, 1, 'att1b', 'Attack 1: damage bonus', 'u8', 'c'],
    [39, 1, 'att2n', 'Attack 2: attacks x2', 'u8', 'c'], [41, 1, 'att2d', 'Attack 2: dice', 'u8', 'c'],
    [43, 1, 'att2s', 'Attack 2: die sides', 'u8', 'c'], [45, 1, 'att2b', 'Attack 2: damage bonus (unused)', 'u8', 'c'],
    [46, 1, 'hp', 'Hit points', 'u8', 'v'],
    [47, 1, 'flags', 'Flags (bit 2: rockets special 75 %, bit 1: 50 %)', 'u8', 'p'],
    ...CAREER_SKILLS.map((s, i) => [48 + i, 1, 'cs' + i, 'Career skill: ' + s, 'u8', 'v']),
    ...SKILLS.map((s, i) => [53 + i, 1, 'sk' + i, 'Skill: ' + s, 'u8', 'i']),
    [63, 1, 'ammo', 'Ammo saving', 'u8', 'p'],
    [64, 2, 'xpreward', 'XP reward', 'u16', 'v'],
    [66, 1, 'figure', 'Figure key (bit 7: party sheet, else creature token)', 'u8', 'v'],
    [67, 10, 'effects', 'Special-effect list', 'bytes', 'p'],
    [77, 5, 'spec', 'Warrior weapon specializations (item ids)', 'bytes', 'v'],
    [82, 1, 'noxp', 'Bit 0: gives no XP when defeated', 'u8', 'p'],
  ];
  const GEAR = 84, GEAR_SLOTS = 13, GEAR_LEN = 10;

  const STATS = [
    ['class', 'Class (0 weapon/grenade, 1 armor, 2-8 other)'], ['type', 'Weapon type / armor value'],
    ['rof2', 'Attacks per round x2'], ['dice', 'Damage dice'], ['sides', 'Die sides'], ['bonus', 'Bonus (meaning not tested)'],
    ['flag', 'Flag (heavy weapons)'], ['range', 'Range'],
  ];
  const WEAPON_TYPES = ['melee', 'needle/bolt/crossbow', 'rocket', 'laser', 'cover gun', 'heat gun', 'sonic stunner',
    'rocket launcher', 'grenade', 'plasma thrower'];
  const ITEM_BYTES = [
    ['Base item id (stat table)', 'v'], ['Name word 3 (last)', 'v'], ['Name word 2', 'v'], ['Name word 1 (first)', 'v'],
    ['Racial tier (+damage / +armor)', 'v'], ['Byte 5 (unknown)', '?'], ['Price hi', 'v'], ['Price lo', 'v'],
    ['Byte 8 (1 = consumable?)', 'i'], ['Byte 9 (grenade effect?)', 'i'],
  ];
  const SHOP_NAMES = { 1: 'Salvation (2x)', 3: 'Hielo (4x)', 5: 'New Elysium (2x)', 9: 'Tycho (2x)', 10: 'Pavonis (2x)',
    11: 'Psyche (2x)', 12: 'Juno (4x)', 13: 'Hygeia (2x)', 14: 'Aurora (2x)', 15: 'Thule (2x)',
    0: 'unused (shares Salvation)', 2: 'unused', 4: 'unused', 6: 'unused', 7: 'unused', 8: 'monster loot table' };
  const CAREER_XP = ['rocket jock', 'medic', 'warrior', 'rogue'];
  const MODULE_NAMES = { 0x00: 'debug jumper', 0x01: 'intro', 0x03: 'opening lore', 0x10: 'Chicagorg', 0x11: 'Salvation',
    0x20: 'RAM spy ship', 0x21: 'spy ship (2)', 0x22: 'ship hub / solar system', 0x23: 'asteroid base', 0x30: 'evacuation, Milo',
    0x31: 'killer gennies', 0x32: 'space / pirate ambush', 0x34: 'pirate ship', 0x40: 'Mars arrival', 0x41: 'Desert Runner village',
    0x42: 'Gradivus Mons', 0x43: 'Mars RAM base', 0x50: 'Venus arrival', 0x51: 'Lowlander village', 0x52: 'Venus RAM base',
    0x53: 'cave of twisted girders', 0x5E: '"you cannot land"', 0x5F: 'Mercury approach', 0x60: 'Mariposa embarkation',
    0x61: 'Mariposa core', 0x62: 'Mariposa interior/finale', 0x63: 'starports / restricted RAM areas' };

  // Overland terrain classes ([97AD], range index of the tile tables $2F9A / $2FC6), keyed by VIEW 4,n (n = $71 Mars,
  // $72 Venus). [name, source]: 's' = the module's script text says it, 'p' = only from the picture (inferred), 'c' = from the code.
  const OVERLAND_CLASSES = {
    0x71: [['rocket (landing site)', 's'], ['blue rock', 's'], ['RAM base', 's'], ['burned patch (field of ash)', 's'], ['canyon', 's'],
      ['destroyed village', 's'], ['walled village (Desert Runners)', 's'], ['mountains', 's'], ['open desert', 'p'], ['rocks', 'p'], ['sand flat', 'p'], ['crater', 's']],
    0x72: [['forest', 's'], ['mountains', 's'], ['swamp', 's'], ['Lowlander village', 's'], ['ruins (cave of girders)', 's'], ['shallow water', 's'],
      ['your ship', 's'], ['RAM base', 's'], ['forest / swamp edge', 'p'], ['(not reached: priority 0)', 'c'], ['acid lake', 's']],
  };

  // Space-combat ship record (34 bytes, $17722; docs/BuckRogersCtD/docs/SPACE-COMBAT.md, code-derived, not play-tested)
  const SHIP_TYPES = ['RAM scout cruiser', 'RAM medium cruiser', 'RAM heavy cruiser', 'pirate medium cruiser', 'Mercurian medium cruiser', 'Maelstrom Rider (party)'];
  const SHIP_WEAPONS = ['beam laser', 'pumped laser', 'gyrocannon', 'missile', 'heavy missile', 'K-cannon', 'light acceleration gun', 'heavy acceleration gun'];
  const SHIP = [
    [0, 2, 'hull', 'Hull points', 'u16', 'i'], [2, 2, 'w2', 'Word +2 (unknown)', 'u16', '?'], [4, 2, 'w4', 'Word +4 (unknown)', 'u16', '?'],
    [6, 2, 'w6', 'Word +6 (unknown, = +4)', 'u16', '?'], [8, 1, 'b8', 'Byte +8 (unknown)', 'u8', '?'], [9, 1, 'b9', 'Byte +9 (unknown)', 'u8', '?'],
    [10, 1, 'class', 'Class (0 scout, 1 medium, 2 heavy)', 'u8', 'i'], [11, 1, 'b11', 'Byte +11 (unknown)', 'u8', '?'],
    [32, 1, 'b32', 'Byte +32 (unknown)', 'u8', '?'], [33, 1, 'b33', 'Byte +33 (unknown)', 'u8', '?'],
  ];
  const SHIP_MOUNT = 12, SHIP_MOUNTS = 4, SHIP_MOUNT_FIELDS = ['weapon', 'count', 'count 2', 'ammo', 'unknown'];

  function getField(rec, f) {
    const [o, n, , , kind] = f;
    if (kind === 'str16') { let s = ''; for (let i = 0; i < n && rec[o + i]; i++) s += String.fromCharCode(rec[o + i]); return s; }
    if (kind === 'bytes') return rec.slice(o, o + n);
    let v = 0; for (let i = 0; i < n; i++) v = v * 256 + rec[o + i];
    return v;
  }
  function setField(rec, f, v) {
    const [o, n, , , kind] = f;
    if (kind === 'str16') { for (let i = 0; i < n; i++) rec[o + i] = i < v.length && i < n - 1 ? v.charCodeAt(i) & 0xFF : 0; return; }
    if (kind === 'bytes') { for (let i = 0; i < n; i++) rec[o + i] = v[i] & 0xFF; return; }
    for (let i = n - 1; i >= 0; i--) { rec[o + i] = v % 256; v = Math.floor(v / 256); }
  }
  const fieldByKey = Object.fromEntries(RECORD.map(f => [f[2], f]));

  const api = { SHIP_TYPES, SHIP_WEAPONS, SHIP, SHIP_MOUNT, SHIP_MOUNTS, SHIP_MOUNT_FIELDS, RACES, CAREERS, SEXES, SIZES, SKILLS, CAREER_SKILLS, RECORD, GEAR, GEAR_SLOTS, GEAR_LEN, STATS, WEAPON_TYPES,
    ITEM_BYTES, SHOP_NAMES, CAREER_XP, MODULE_NAMES, OVERLAND_CLASSES, getField, setField, fieldByKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRF = api;
})(typeof self !== 'undefined' ? self : this);
