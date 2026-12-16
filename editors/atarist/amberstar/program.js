// Game-rule tables of the retail program (ASP): races, classes, item type and condition names, spells, places and the
// UI message texts, linked into AMBRSTAR.68K one after the other (doc 04 §5). Port of tools/tkeditor/progtables.py.
// The offset of the first table per known program is in data.js PROGRAMS (tables). Every table keeps its size and
// place; a message table may get shorter (zero bytes fill the rest), never longer, and keeps its number of texts.
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js'), F = root.ASF || require('./formats.js');
  const N_RACES = 15, N_CLASSES = 11, N_SPELLS = 210, N_MESSAGES = 8;
  const RACE_SIZE = 380, CLASS_SIZE = 4398, MISC_SIZE = 110, SPELL_SIZE = 1306, CLASS_REC = 394, N_EXP = 90, PLACE_NAME = 30;
  // where the word lists inside a table start (indices into misc, spellWords, classNames)
  const MISC = { languages: 0, body: 8, mind: 16, itemTypes: 24 }, N_ITEM_TYPES = 19;
  const SPELL_WORDS = { classes: 0, names: 7, areas: 217, targets: 225 };
  const CLASS_NAMES = { classes: 0, skills: 11, labels: 21 };     // labels: APR, L-P, S-P, SLP, the retail extra word
  // place record words by place type (event type 18 b3; doc 03 §8.4); other words are not read by the development code.
  // Healer: PLACES.S .Price_indices maps the condition bits (mind 0-7, body 8-15) to these words
  const PLACE_TYPES = { 1: 'guild', 9: 'merchant', 10: 'food merchant', 12: 'horse merchant', 13: 'healer', 14: 'sage', 15: 'raft merchant',
    16: 'ship merchant', 17: 'inn', 18: 'library' };
  for (let k = 2; k <= 8; k++) PLACE_TYPES[k] = 'guild';
  const TRANSPORT_WORDS = ['price', 'X', 'Y', 'map', 'transport type'];
  const PLACE_WORDS = { guild: ['join price', 'level-up price'], 'food merchant': ['price'], 'horse merchant': TRANSPORT_WORDS, 'raft merchant': TRANSPORT_WORDS,
    'ship merchant': TRANSPORT_WORDS, healer: ['stunned', 'poisoned', 'petrified', 'ill', 'aged', 'mad', 'blind', 'dead', 'ashes', 'dust', 'remove curse (per item)'],
    sage: ['price'], inn: ['price'] };

  // UI labels (shown through tx; tools/test_i18n.js checks them)
  const SECTIONS = [['races', 'Races'], ['classes', 'Classes'], ['spells', 'Spells'], ['places', 'Places'], ['names', 'Names'], ['messages', 'Messages']];
  const SPECIAL_LABELS = ['attacks per round = level / this', 'LP per level (+ STA/10)', 'SP per level (+ INT/20)', 'SLP per level (+ INT/20)',
    'special 5 (retail only, meaning unknown)', 'special 6 (not used)', 'special 7 (not used)', 'special 8 (not used)', 'special 9 (not used)', 'special 10 (not used)', 'special 11 (not used)'];
  const SPELL_BYTE_BITS = ['bit 5 (black magic)', 'bit 6 (element?)', 'bit 7 (element?)'];
  // word lists of the name tables: [label, table key, first index, count]
  const NAME_GROUPS = [['Attribute names', 'attr_names', 0, 10], ['Skill names', 'class_names', 11, 10], ['Character screen labels (APR, LP, SP, SLP, ...)', 'class_names', 21, 11],
    ['Languages', 'misc', 0, 8], ['Body conditions', 'misc', 8, 8], ['Mind conditions', 'misc', 16, 8], ['Item types', 'misc', 24, 31],
    ['Spell classes', 'spell_words', 0, 7], ['Spell areas', 'spell_words', 217, 8], ['Spell targets', 'spell_words', 225, 8]];
  const MESSAGE_USES = ['inventory', 'events: locks, traps, doors', 'places: guilds, merchants, inn', 'combat, level up, saving and loading', 'camp', 'dialogue', 'magic',
    'monster magic, altars and more'];

  const words = (d, o, n) => Array.from({ length: n }, (_, i) => C.u16(d, o + 2 * i));
  // base: the tables of the original program, whose message table sizes are the places (an edited table may be shorter)
  function parseTables(d, offset, base) {
    let p = offset;
    const r = d.subarray(p, p + RACE_SIZE), t = { offset };
    t.races = Array.from({ length: N_RACES }, (_, k) => ({ attr_max: words(r, 20 * k, 10), classes: C.u16(r, 0x12C + 2 * k), name: C.u16(r, 0x14A + 2 * k) }));
    t.attr_names = words(r, 0x168, 10);
    p += RACE_SIZE;
    const c = d.subarray(p, p + CLASS_SIZE);
    t.classes = Array.from({ length: N_CLASSES }, (_, k) => {
      const b = k * CLASS_REC;
      return { skill_max: Array.from(c.subarray(b, b + 10)), exp: Array.from({ length: N_EXP }, (_, i) => C.u32(c, b + 10 + 4 * i)),
        special: words(c, b + 370, 11), spells: c[b + 392], pad: c[b + 393] };
    });
    t.class_names = words(c, N_CLASSES * CLASS_REC, 32);
    p += CLASS_SIZE;
    t.misc = words(d, p, MISC_SIZE / 2);
    p += MISC_SIZE;
    const s = d.subarray(p, p + SPELL_SIZE);
    t.spells = Array.from({ length: N_SPELLS }, (_, k) => Array.from(s.subarray(4 * k, 4 * k + 4)));
    t.spell_words = words(s, 0x348, (SPELL_SIZE - 0x348) / 2);
    p += SPELL_SIZE;
    const n = C.u16(d, p);
    if (!(n > 0 && n < 1000)) throw new Error('no place list at 0x' + p.toString(16));
    t.places = Array.from({ length: n }, (_, k) => ({ data: words(d, p + 2 + 24 * k, 12), name: d.slice(p + 2 + 24 * n + PLACE_NAME * k, p + 2 + 24 * n + PLACE_NAME * (k + 1)) }));
    p += 2 + 54 * n;
    t.messages = [];
    for (let k = 0; k < N_MESSAGES; k++) {
      const cnt = d[p], size = 2 + 2 * (cnt + 1) + 2 * C.u16(d, p + 2 + 2 * cnt), cap = base ? base.messages[k].capacity : size;
      const raw = d.subarray(p, p + size), tf = F.parseText(raw);
      if (size > cap || !C.eq(F.buildText(tf), raw)) throw new Error('message table ' + (k + 1) + ' does not parse');
      t.messages.push({ capacity: cap, blocks: tf.blocks, pad: tf.pad });
      p += cap;
    }
    t.size = p - offset;
    return t;
  }
  // a message table -> its bytes (without the zero fill); throws when it outgrows its place
  function messageBytes(m, k) {
    const b = F.buildText({ blocks: m.blocks, pad: m.pad, empty: new Uint8Array(4) });
    if (b.length > m.capacity) throw new Error('message table ' + (k + 1) + ' needs ' + b.length + ' bytes, it has ' + m.capacity);
    return b;
  }
  function buildTables(t) {
    const out = new Uint8Array(t.size); let p = 0;
    t.races.forEach((x, k) => { x.attr_max.forEach((v, i) => C.put16(out, 20 * k + 2 * i, v)); C.put16(out, 0x12C + 2 * k, x.classes); C.put16(out, 0x14A + 2 * k, x.name); });
    t.attr_names.forEach((v, i) => C.put16(out, 0x168 + 2 * i, v));
    p = RACE_SIZE;
    t.classes.forEach((x, k) => {
      const b = p + k * CLASS_REC;
      out.set(x.skill_max, b); x.exp.forEach((v, i) => C.put32(out, b + 10 + 4 * i, v)); x.special.forEach((v, i) => C.put16(out, b + 370 + 2 * i, v));
      out[b + 392] = x.spells; out[b + 393] = x.pad;
    });
    t.class_names.forEach((v, i) => C.put16(out, p + N_CLASSES * CLASS_REC + 2 * i, v));
    p += CLASS_SIZE;
    t.misc.forEach((v, i) => C.put16(out, p + 2 * i, v));
    p += MISC_SIZE;
    t.spells.forEach((x, k) => out.set(x, p + 4 * k));
    t.spell_words.forEach((v, i) => C.put16(out, p + 0x348 + 2 * i, v));
    p += SPELL_SIZE;
    const n = t.places.length; C.put16(out, p, n);
    t.places.forEach((x, k) => { x.data.forEach((v, i) => C.put16(out, p + 2 + 24 * k + 2 * i, v)); if (x.name.length !== PLACE_NAME) throw new Error('a place name has 30 bytes'); out.set(x.name, p + 2 + 24 * n + PLACE_NAME * k); });
    p += 2 + 54 * n;
    t.messages.forEach((m, k) => { out.set(messageBytes(m, k), p); p += m.capacity; });
    if (p !== t.size) throw new Error('table area: ' + p + ' bytes, expected ' + t.size);
    return out;
  }
  // the program with a new table area
  function applyTables(prg, t) { const out = prg.slice(); out.set(buildTables(t), t.offset); return out; }
  // the form tools/tkeditor/progtables.py writes into build/ref (place names as hex)
  const toJSON = t => ({ offset: t.offset, size: t.size, races: t.races, attr_names: t.attr_names, classes: t.classes, class_names: t.class_names, misc: t.misc,
    spells: t.spells, spell_words: t.spell_words, places: t.places.map(x => ({ data: x.data, name: Array.from(x.name, v => v.toString(16).padStart(2, '0')).join('') })),
    messages: t.messages });
  const clone = t => Object.assign(JSON.parse(JSON.stringify(Object.assign({}, t, { places: [] }))), { places: t.places.map(x => ({ data: x.data.slice(), name: x.name.slice() })) });
  // place name: 30 bytes, Atari charset, space padded
  const placeName = x => C.decode(x.name).replace(/[\0 ]+$/, '');
  function setPlaceName(x, s) { const b = C.encode(C.upper(s)); if (b.length > PLACE_NAME) throw new Error('a place name has at most 30 characters'); const n = new Uint8Array(PLACE_NAME).fill(32); n.set(b); x.name = n; }

  const api = { N_RACES, N_CLASSES, N_SPELLS, N_MESSAGES, N_EXP, MISC, N_ITEM_TYPES, SPELL_WORDS, CLASS_NAMES, PLACE_TYPES, PLACE_WORDS, PLACE_NAME,
    SECTIONS, SPECIAL_LABELS, SPELL_BYTE_BITS, NAME_GROUPS, MESSAGE_USES,
    parseTables, buildTables, applyTables, messageBytes, toJSON, clone, placeName, setPlaceName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASP = api;
})(this);
