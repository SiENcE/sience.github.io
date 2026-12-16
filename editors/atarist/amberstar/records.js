// Characters, items and the party file (ASR). JS port of tools/tkeditor/chars.py;
// docs/architecture/04-characters-items-magic.md.
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js');

  const ATTRS = ['STR', 'INT', 'DEX', 'SPD', 'STA', 'CHA', 'LUK', 'Anti-magic', 'Age', '(unused)'];
  const SKILLS = ['Attack', 'Parry', 'Swim', 'Listen', 'Find traps', 'Disarm traps', 'Pick locks', 'Search', 'Read scrolls', 'Use magic'];
  const RACES = ['Human', 'Elf', 'Dwarf', 'Gnome', 'Halfling', 'Half-elf', 'Half-orc', '7', '8', '9', '10', '11', '12', 'Special', 'Monster'];
  const CLASSES = ['None', 'Warrior', 'Paladin', 'Ranger', 'Thief', 'Monk', 'White mage', 'Grey mage', 'Black mage', 'Special', 'Monster'];
  const ITEM_TYPES = ['Armour', 'Helmet', 'Shoes', 'Shield', 'Melee weapon', 'Ranged weapon', 'Ammunition', 'Text scroll', 'Spell scroll',
    'Potion', 'Amulet', 'Brooch', 'Ring', 'Special item', 'Magic item', 'Key', 'Item', 'Monster item', 'Magic disc'];
  const SLOTS = ['neck', 'head', 'chest', 'right hand', 'body', 'left hand', 'right finger', 'feet', 'left finger'].concat(Array.from({ length: 12 }, (_, i) => 'backpack ' + (i + 1)));
  const BODY = ['stunned', 'poisoned', 'petrified', 'diseased', 'aging', 'dead', 'ashes', 'dust'];
  const MIND = ['irritated', 'mad', 'asleep', 'panic', 'blind', '-', '-', '-'];
  const LANGUAGES = ['Human', 'Elf', 'Dwarf', 'Gnome', 'Halfling', 'Orc', 'Animal', '-'];
  const ITEM_BITS = ['cursed', 'droppable/sellable', 'stackable', 'used up once', 'locked in combat', 'bit 5', 'bit 6', 'identified'];
  // palettes from the program source (INVENT.S Inv2_target_hbl): portraits and item icons
  const PORTRAIT_PAL = [0, 0x750, 0x333, 0x222, 0x111, 0x742, 0x631, 0x200, 0x566, 0x345, 0x754, 0x643, 0x532, 0x421, 0x310, 0x765];
  const OBJECT_PAL = [0, 0x651, 0x333, 0x222, 0x111, 0x531, 0x421, 0x124, 0x236, 0x610, 0x310, 0x541, 0x340, 0x451, 0x444, 0x765];

  // [offset, format, label, hint] format: B b H h I
  const ITEM_FIELDS = [
    [0, 'B', 'picture (item icon)'], [1, 'B', 'type', 'itemtype'], [2, 'B', 'ammunition used (1 stone, 2 arrow, 3 bolt)'], [3, 'B', 'sex: 0 both, 1 male, 2 female'],
    [4, 'B', 'hands'], [5, 'B', 'ring fingers'], [6, 'b', 'LP max bonus'], [7, 'b', 'SP max bonus'], [8, 'B', 'attribute (1-based, 0 none)', 'attr1'],
    [9, 'b', 'attribute bonus'], [10, 'B', 'skill (1-based, 0 none)', 'skill1'], [11, 'b', 'skill bonus'], [12, 'B', 'spell class'], [13, 'B', 'spell nr'],
    [14, 'B', 'charges (255 = unlimited)'], [15, 'B', 'ammunition kind'], [16, 'b', 'protection'], [17, 'b', 'damage'], [18, 'B', 'body place 1-9 (0 none)', 'slot1'],
    [19, 'b', 'weapon magic bonus'], [20, 'b', 'armour magic bonus'], [21, 'B', 'misc 1 (special item / CODETXT nr)'], [22, 'B', 'enchantment'],
    [23, 'B', 'enchantment max'], [24, 'B', 'status bits', 'itembits'], [25, 'B', 'penalised skill 1', 'skill1'], [26, 'B', 'penalised skill 2', 'skill1'],
    [27, 'b', 'penalty 1'], [28, 'b', 'penalty 2'], [29, 'B', 'misc 2 (text nr)'], [30, 'H', 'classes allowed (bit mask)', 'classes'],
    [32, 'H', 'price'], [34, 'H', 'weight (g)'], [36, 'H', 'item ID'], [38, 'H', 'name (word nr)', 'word'],
  ];
  const CHAR_SECTIONS = [
    ['General', [[2, 'B', 'type (0 person, 1 monster)', 'chartype'], [3, 'B', 'sex (0 male, 1 female)', 'sex'], [4, 'B', 'race', 'race'], [5, 'B', 'class', 'class'],
      [27, 'B', 'level'], [204, 'I', 'experience'], [202, 'H', 'birth year'], [55, 'B', 'languages (bit mask)', 'languages'], [58, 'B', 'body conditions (bits)', 'body'],
      [59, 'B', 'mind conditions (bits)', 'mind'], [60, 'B', 'join chance %'], [61, 'B', 'dialogue quest'], [70, 'H', 'possible classes (mask)', 'classes'],
      [196, 'H', 'person save bit'], [56, 'B', 'byte $38 (unknown)']]],
    ['Points', [[134, 'H', 'LP'], [136, 'H', 'LP max'], [138, 'H', 'SP'], [140, 'H', 'SP max'], [142, 'H', 'spell learning points'], [144, 'H', 'gold'],
      [146, 'H', 'food rations'], [26, 'B', 'spell classes (bit mask)', 'spellclasses'], [30, 'B', 'base protection'], [31, 'B', 'base damage']]],
    ['Attributes', ATTRS.map((a, i) => [72 + 2 * i, 'H', a]).concat(ATTRS.map((a, i) => [92 + 2 * i, 'H', a + ' max']))],
    ['Skills', SKILLS.map((a, i) => [6 + i, 'B', a]).concat(SKILLS.map((a, i) => [16 + i, 'B', a + ' max']))],
    ['Class specials (1 levels per attack, 2 LP/level, 3 SP/level, 4 SLP/level)', Array.from({ length: 11 }, (_, i) => [112 + 2 * i, 'H', 'special ' + (i + 1)])],
    ['Combat (retail program only)', [[62, 'B', 'monster picture (MON_GFX)'], [63, 'B', 'spell chance %'], [64, 'B', 'magic to-hit'], [65, 'B', 'retreat %'],
      [66, 'B', 'battle position'], [67, 'B', 'attacks per round'], [68, 'B', 'monster type status'], [69, 'B', 'elemental status'], [198, 'H', 'battle experience'],
      [200, 'H', 'SP use per round']]],
  ];
  const DERIVED = [[28, 'B', 'hands occupied'], [29, 'B', 'ring fingers occupied'], [32, 'b', 'weapon magic'], [33, 'b', 'armour magic'], [148, 'h', 'protection magic'],
    [150, 'h', 'damage magic'], [152, 'h', 'LP max magic'], [154, 'h', 'SP max magic'], [236, 'I', 'weight (g)']]
    .concat(ATTRS.map((a, i) => [156 + 2 * i, 'h', a + ' magic'])).concat(SKILLS.map((a, i) => [176 + 2 * i, 'h', a + ' magic']));
  const INV = 306, COUNTS = 34, PORTRAIT = 1706, PERSON_TEXT = 2256, MONSTER_TEXT = 1706;
  const RANGE = { B: [0, 255], b: [-128, 127], H: [0, 65535], h: [-32768, 32767], I: [0, 4294967295] };

  function get(b, o, f) { switch (f) { case 'B': return b[o]; case 'b': return C.s8(b[o]); case 'H': return C.u16(b, o); case 'h': return C.s16(C.u16(b, o)); case 'I': return C.u32(b, o); } throw new Error(f); }
  function put(b, o, f, v) { switch (f) { case 'B': case 'b': b[o] = v & 255; return; case 'H': case 'h': C.put16(b, o, v & 0xFFFF); return; case 'I': C.put32(b, o, v >>> 0); return; } throw new Error(f); }
  const clamp = (f, v) => Math.max(RANGE[f][0], Math.min(RANGE[f][1], v));

  // ------------------------------------------------------------------------------------------- items (40 bytes)
  const itemEmpty = it => it.every(v => v === 0);
  const itemName = (it, words) => (itemEmpty(it) ? '' : (words[C.u16(it, 38)] || '?'));
  const itemList = d => Array.from({ length: Math.floor(d.length / 40) }, (_, i) => d.slice(i * 40, i * 40 + 40));

  // ------------------------------------------------------------------------------------------- characters
  const isMonster = c => c[2] === 1 || c.length < PERSON_TEXT;
  const charName = c => C.decode(c.subarray(240, 256)).split('\0')[0];
  function setCharName(c, s) { const b = C.encode(C.upper(s)).subarray(0, 15); c.set(b, 240); c[240 + b.length] = 0; } // bytes after the NUL stay
  const item = (c, s) => c.slice(INV + 40 * (s - 1), INV + 40 * s);
  const count = (c, s) => c[COUNTS - 1 + s];
  function setItem(c, s, it, n) { c.set(it, INV + 40 * (s - 1)); c[COUNTS - 1 + s] = n; }
  const textOffset = c => (isMonster(c) ? MONSTER_TEXT : PERSON_TEXT);
  // the record with another text table (persons/monsters keep everything before it)
  function withTextTable(c, t) { const o = textOffset(c), out = new Uint8Array(o + t.length); out.set(c.subarray(0, o)); out.set(t, o); return out; }
  // fields that follow from the equipped items, gold and food (Equip_item / Positive_boni, INVENT.S) -> {offset: value}
  function derived(c) {
    let hands = 0, rings = 0, mbw = 0, mba = 0, prot = 0, dmg = 0, lp = 0, sp = 0; const attr = new Array(10).fill(0), skill = new Array(10).fill(0);
    for (let s = 1; s <= 9; s++) {
      if (!count(c, s)) continue;
      const r = item(c, s); if (itemEmpty(r)) continue;
      const sign = r[24] & 1 ? -1 : 1, sb = o => C.s8(r[o]);
      hands += r[4]; rings += r[5]; mbw += sb(19); mba += sb(20);
      for (const [k, m] of [[25, 27], [26, 28]]) if (r[k] >= 1 && r[k] <= 10) skill[r[k] - 1] -= sb(m);
      lp += sign * sb(6); sp += sign * sb(7);
      if (r[8] >= 1 && r[8] <= 10) attr[r[8] - 1] += sign * sb(9);
      if (r[10] >= 1 && r[10] <= 10) skill[r[10] - 1] += sign * sb(11);
      prot += sign * sb(16); dmg += sign * sb(17);
    }
    let weight = 0;
    for (let s = 1; s <= 21; s++) { const r = item(c, s); if (!itemEmpty(r)) weight += C.u16(r, 34) * count(c, s); }
    weight += C.u16(c, 144) * 10 + C.u16(c, 146) * 250;
    const out = { 28: hands, 29: rings, 32: mbw, 33: mba, 148: prot, 150: dmg, 152: lp, 154: sp, 236: weight };
    for (let i = 0; i < 10; i++) { out[156 + 2 * i] = attr[i]; out[176 + 2 * i] = skill[i]; }
    return out;
  }
  function storedDerived(c) { const out = {}; for (const [o, f] of DERIVED) out[o] = get(c, o, f); return out; }
  function derivedMismatch(c) { const d = derived(c), s = storedDerived(c); return Object.keys(d).filter(o => d[o] !== s[o]).map(Number); }
  function recomputeDerived(c) { const d = derived(c); for (const [o, f] of DERIVED) put(c, o, f, clamp(f, d[o])); }
  const portrait = c => (isMonster(c) ? null : c.subarray(PORTRAIT + 6, PORTRAIT + 6 + 544));

  // ------------------------------------------------------------------------------------------- PARTYDAT.SAV
  const PARTY_HEADER = ['month', 'day', 'hour', 'minute (5-min steps)', 'X', 'Y', 'direction (0 N, 1 E, 2 S, 3 W)', 'light spell duration', 'armour spell duration',
    'weapon spell duration', 'anti-magic duration', 'clairvoyance duration', 'invisibility duration', 'members', 'active member', 'travel mode',
    'special item flags', 'music block', 'light strength', 'armour strength', 'weapon strength', 'anti-magic strength', 'clairvoyance strength', 'invisibility strength'];
  const PARTY_MAIN = [[24, 'H', 'year'], [26, 'H', 'map nr', 'map'], [28, 'H', 'member 1 (character nr)', 'char'], [30, 'H', 'member 2', 'char'], [32, 'H', 'member 3', 'char'],
    [34, 'H', 'member 4', 'char'], [36, 'H', 'member 5', 'char'], [38, 'H', 'member 6', 'char'], [40, 'H', 'travelled days'], [42, 'H', 'years passed']];
  const TRAVEL = ['foot', 'horse', 'raft', 'ship', 'magic disc', 'eagle', 'superchicken (debug)'];
  const SPECIAL_ITEMS = ['compass', 'Amberstar (doors)', 'day/night', 'wind chain', 'coordinates', 'clock'];
  const WD_OFF = 5792, WD_LEN = 626, CHEST_GOLD = 7918, WARE_COUNT = 9918;
  // chest slot bits (Init_chest, EVENTS.S): slot j of chest n = bit 1 + 12(n-1) + j of an LSB-first stream at CHEST_BITS;
  // only slots with their bit set are in the chest when a new game starts
  const CHEST_BITS = 6418, N_CHEST_BITS = 1500 * 8;
  function chestBits(p, n) { let m = 0; for (let j = 0; j < 12; j++) { const b = 1 + 12 * (n - 1) + j; if ((p[CHEST_BITS + (b >> 3)] >> (b & 7)) & 1) m |= 1 << j; } return m; }
  function setChestBits(p, n, m) { for (let j = 0; j < 12; j++) { const b = 1 + 12 * (n - 1) + j, o = CHEST_BITS + (b >> 3); if ((m >> j) & 1) p[o] |= 1 << (b & 7); else p[o] &= ~(1 << (b & 7)) & 255; } }
  const knownWords = p => { const out = []; for (let n = 0; n < WD_LEN * 8; n++) if ((p[WD_OFF + (n >> 3)] >> (n & 7)) & 1) out.push(n); return out; };
  function setKnown(p, n, on) { if (n < 0 || n >= WD_LEN * 8) throw new Error('word number out of range'); if (on) p[WD_OFF + (n >> 3)] |= 1 << (n & 7); else p[WD_OFF + (n >> 3)] &= ~(1 << (n & 7)) & 255; }
  function modifications(p) { const out = []; let o = 11124; while (o + 2 <= p.length && C.u16(p, o)) { out.push({ map: C.u16(p, o), x: p[o + 2], y: p[o + 3], icon: C.s16(C.u16(p, o + 4)) }); o += 6; } return out; }
  const members = p => [0, 1, 2, 3, 4, 5].map(i => C.u16(p, 28 + 2 * i));
  // saves written by the retail game (doc 04 §6.4; decrypt_partydat / encrypt_partydat in its appendix):
  // 'YAY!' | 'JH' ^ key | payload, every big-endian word XORed with key, key = key * 17 + 0x57 after each word
  const SAVE_MAGIC = 0x59415921, SAVE_JH = 0x4A48;
  function xorStream(b, key) { const out = b.slice(); for (let i = 0; i + 1 < out.length; i += 2) { const w = ((out[i] << 8) | out[i + 1]) ^ key; out[i] = w >> 8; out[i + 1] = w & 255; key = (key * 17 + 0x57) & 0xFFFF; } return out; }
  const isEncryptedSave = b => b.length >= 6 && C.u32(b, 0) === SAVE_MAGIC;
  // -> {plain, key}. The check word 'JH' always decrypts right (the key is stored as 'JH' ^ key), so it proves nothing;
  // a save shorter than the 24 + 11100 bytes that Load_party_data reads is refused
  const PARTY_MIN = 24 + 11100;
  function decryptSave(b) {
    const key = C.u16(b, 4) ^ SAVE_JH, x = xorStream(b.subarray(4), key);
    if (x.length - 2 < PARTY_MIN) throw new Error('PARTYDAT.SAV: "YAY!" save of ' + (x.length - 2) + ' bytes, the game reads ' + PARTY_MIN);
    return { plain: x.subarray(2), key };
  }
  function encryptSave(plain, key) { const p = new Uint8Array(plain.length + 2); p[0] = 0x4A; p[1] = 0x48; p.set(plain, 2); return C.concat([Uint8Array.from([0x59, 0x41, 0x59, 0x21]), xorStream(p, key)]); }

  const api = { ATTRS, SKILLS, RACES, CLASSES, ITEM_TYPES, SLOTS, BODY, MIND, LANGUAGES, ITEM_BITS, PORTRAIT_PAL, OBJECT_PAL, ITEM_FIELDS, CHAR_SECTIONS, DERIVED, RANGE,
    INV, COUNTS, PERSON_TEXT, MONSTER_TEXT, get, put, clamp, itemEmpty, itemName, itemList, isMonster, charName, setCharName, item, count, setItem, textOffset,
    withTextTable, derived, storedDerived, derivedMismatch, recomputeDerived, portrait,
    PARTY_HEADER, PARTY_MAIN, TRAVEL, SPECIAL_ITEMS, WD_OFF, WD_LEN, CHEST_GOLD, WARE_COUNT, CHEST_BITS, chestBits, setChestBits, knownWords, setKnown, modifications, members,
    isEncryptedSave, decryptSave, encryptSave };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASR = api;
})(this);
