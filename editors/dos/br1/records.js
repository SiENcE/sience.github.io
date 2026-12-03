// Records (BRREC): port of tools/records.py (format: docs/formats/RECORDS.md). Characters, monsters (MON0CHA/ITM/SPC),
// items, effects, item templates (ITEM0.DAX), item types (ITEMS), ships (SHIPS.DAX 40..44, 50), saved games, the
// German text tables of START.EXE. Every record is a LAYOUT: a list of fields {name, off, type, size, desc, ...meta};
// decode(layout, bytes) -> plain object (same shape as the Python dicts), encode(layout, obj, size, base) -> Uint8Array.
// Types: 'u8' 's8' 'u16' 's16' 'u32' 's32' (little-endian), 'ptr' (far pointer as 'SSSS:OOOO'), 'str:N' (Pascal
// String[N], CP437; non-canonical bytes kept as '<field>__raw' hex), 'hex:N', 'u8*N' 's8*N' 's16*N' 'u16*N' (arrays),
// 'rec' (sub-records: field.layout, field.recSize, field.count). Field meta used by forms and validate:
// min/max (+ sev, default 'warn'), mask (applied before the range check), enum (ENUMS / enumOptions kind),
// flags (FLAGS kind), labels + labelBase (names of array elements), role ('derived' | 'stale' | 'unused').
// Difference to Python: encode refuses text that is too long or not CP437 (Python truncates).
(function (root) {
  'use strict';

  // ------------------------------------------------------------------------------------------------ CP437
  const CP437_HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  const CP437_REV = new Map(); for (let i = 0; i < 128; i++) CP437_REV.set(CP437_HIGH[i], 128 + i);
  function decodeText(b, o, n) { let s = ''; for (let i = 0; i < n; i++) { const c = b[o + i]; s += c < 128 ? String.fromCharCode(c) : CP437_HIGH[c - 128]; } return s; }
  // -> Uint8Array; throws for a character CP437 does not have
  function encodeText(s) {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], c = ch.charCodeAt(0);
      if (c < 128) out[i] = c; else if (CP437_REV.has(ch)) out[i] = CP437_REV.get(ch); else throw new Error('character "' + ch + '" is not in code page 437');
    }
    return out;
  }
  // Python str.isprintable() for the characters CP437 decodes to
  const isPrintable = s => { for (const ch of s) { const c = ch.charCodeAt(0); if (c < 32 || c === 127 || c === 0xA0) return false; } return true; };
  // -> message or null: the problem the game would have with this text in a String[maxLen]
  function validateText(text, maxLen) {
    if (typeof text !== 'string') return 'not a text';
    try { encodeText(text); } catch (e) { return e.message; }
    if (text.length > maxLen) return 'text "' + text + '" is ' + text.length + ' characters, the field holds ' + maxLen;
    return null;
  }

  // ------------------------------------------------------------------------------------------------ primitives
  const INT = { u8: [1, false], s8: [1, true], u16: [2, false], s16: [2, true], u32: [4, false], s32: [4, true] };
  const intRange = t => { const [n, s] = INT[t], m = 2 ** (8 * n); return s ? [-m / 2, m / 2 - 1] : [0, m - 1]; };
  function rdInt(b, o, t) { const [n, s] = INT[t]; let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + b[o + i]; if (s && v >= 2 ** (8 * n - 1)) v -= 2 ** (8 * n); return v; }
  function wrInt(out, o, t, v) {
    const [n] = INT[t], [lo, hi] = intRange(t);
    if (!Number.isInteger(v) || v < lo || v > hi) throw new Error('value ' + v + ' does not fit ' + t);
    if (v < 0) v += 2 ** (8 * n);
    for (let i = 0; i < n; i++) { out[o + i] = v % 256; v = Math.floor(v / 256); }
  }
  const toHex = u8 => Array.from(u8, v => v.toString(16).padStart(2, '0')).join('');
  function fromHex(s) {
    if (typeof s !== 'string' || s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error('not a hex string');
    const u = new Uint8Array(s.length >> 1); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u;
  }
  const h4 = v => v.toString(16).toUpperCase().padStart(4, '0');

  const TYPES = {};
  function parseType(t) {
    if (TYPES[t]) return TYPES[t];
    let r;
    if (INT[t]) r = { kind: 'int', t, size: INT[t][0] };
    else if (t === 'ptr') r = { kind: 'ptr', size: 4 };
    else if (t.startsWith('str:')) r = { kind: 'str', maxLen: +t.slice(4), size: +t.slice(4) + 1 };
    else if (t.startsWith('hex:')) r = { kind: 'hex', size: +t.slice(4) };
    else { const [base, n] = t.split('*'); const bt = parseType(base); r = { kind: 'arr', base, n: +n, size: bt.size * +n }; }
    return (TYPES[t] = r);
  }
  const fieldSize = f => f.type === 'rec' ? f.recSize * f.count : parseType(f.type).size;

  function decodePstr(b, o, maxLen) {
    const n = b[o], text = decodeText(b, o + 1, Math.min(n, maxLen));
    let canonical = n <= maxLen;
    for (let i = o + 1 + n; canonical && i < o + 1 + maxLen; i++) if (b[i]) canonical = false;
    return { text, raw: canonical ? null : toHex(b.subarray(o, o + 1 + maxLen)) };
  }
  function encodePstr(text, maxLen, raw) {
    if (raw !== undefined && raw !== null) {
      const rb = fromHex(raw);
      if (rb.length === maxLen + 1 && decodePstr(rb, 0, maxLen).text === text) return rb;
    }
    const p = validateText(text, maxLen); if (p) throw new Error(p);
    const tb = encodeText(text), out = new Uint8Array(maxLen + 1); out[0] = tb.length; out.set(tb, 1); return out;
  }

  function decodeValue(t, b, o) {
    const T = parseType(t);
    if (T.kind === 'int') return rdInt(b, o, t);
    if (T.kind === 'ptr') return h4(rdInt(b, o + 2, 'u16')) + ':' + h4(rdInt(b, o, 'u16'));
    if (T.kind === 'hex') return toHex(b.subarray(o, o + T.size));
    const st = parseType(T.base).size, out = [];
    for (let i = 0; i < T.n; i++) out.push(decodeValue(T.base, b, o + i * st));
    return out;
  }
  function encodeValue(t, v, out, o) {
    const T = parseType(t);
    if (T.kind === 'int') return wrInt(out, o, t, v);
    if (T.kind === 'ptr') {
      const m = /^([0-9a-fA-F]{1,4}):([0-9a-fA-F]{1,4})$/.exec(String(v)); if (!m) throw new Error('pointer "' + v + '" is not SSSS:OOOO');
      wrInt(out, o, 'u16', parseInt(m[2], 16)); wrInt(out, o + 2, 'u16', parseInt(m[1], 16)); return;
    }
    if (T.kind === 'hex') { const b = fromHex(v); if (b.length !== T.size) throw new Error('hex field has ' + b.length + ' bytes, wants ' + t); out.set(b, o); return; }
    if (!Array.isArray(v) || v.length !== T.n) throw new Error('array wants ' + T.n + ' entries, has ' + (v && v.length));
    const st = parseType(T.base).size;
    v.forEach((x, i) => encodeValue(T.base, x, out, o + i * st));
  }

  // layout -> object (fields as in Python; strings may add '<name>__raw')
  function decode(layout, b, off) {
    off = off || 0; const d = {};
    for (const f of layout) {
      if (f.type === 'rec') { const l = []; for (let i = 0; i < f.count; i++) l.push(decode(f.layout, b, off + f.off + i * f.recSize)); d[f.name] = l; }
      else if (f.type.startsWith('str:')) { const r = decodePstr(b, off + f.off, parseType(f.type).maxLen); d[f.name] = r.text; if (r.raw !== null) d[f.name + '__raw'] = r.raw; }
      else d[f.name] = decodeValue(f.type, b, off + f.off);
    }
    return d;
  }
  // bytes of a record; fields missing from d keep base's bytes (zeros without base)
  function encode(layout, d, size, base) {
    const out = base ? Uint8Array.from(base) : new Uint8Array(size);
    if (out.length !== size) throw new Error('base has ' + out.length + ' bytes, the record ' + size);
    for (const f of layout) {
      const v = d[f.name]; if (v === undefined) continue;
      if (f.type === 'rec') {
        if (!Array.isArray(v) || v.length !== f.count) throw new Error(f.name + ' wants ' + f.count + ' records');
        v.forEach((x, i) => out.set(encode(f.layout, x, f.recSize), f.off + i * f.recSize));
      } else if (f.type.startsWith('str:')) out.set(encodePstr(v, parseType(f.type).maxLen, d[f.name + '__raw']), f.off);
      else encodeValue(f.type, v, out, f.off);
    }
    return out;
  }
  function checkLayout(layout, size, name, partial) {
    const used = new Uint8Array(size);
    for (const f of layout) for (let i = f.off; i < f.off + f.size; i++) { if (i >= size || used[i]) throw new Error(name + '.' + f.name + ' overlaps or overruns at ' + i); used[i] = 1; }
    if (!partial && used.some(v => !v)) throw new Error(name + ' leaves bytes uncovered');
  }

  // ------------------------------------------------------------------------------------------------ names / enums
  const EN = {
    career: ['None', 'Rocket Jock', 'Medic', 'Warrior', 'Engineer', 'Rogue', 'Scout'],
    race: ['Monster', 'Terran', 'Martian', 'Venusian', 'Mercurian', 'Tinker', 'Desert Runner', 'lunarian', 'lowlander'],
    gender: ['Male', 'Female'],
    status: ['No status', 'Okay', 'Gone', 'Dead', 'Dying', 'Unconc', 'Fleeing', 'Poisoned', 'Comatose', 'Not here', 'Dodging', 'Sprinting', 'Failed ZeroG', 'Used Jetpack', 'Using Jetpac'],
    ability: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA', 'TCH'],
    skill: [null, 'Repair Electrical', 'Repair Mechanical', 'Repair Nuclear Engine', 'Repair Life Support', 'Repair Rocket Hull', 'Jury Rig', 'Bypass Security', 'Open Lock',
      'Commo Operation', 'Sensor Operation', 'Demolitions', 'Cook', 'First Aid', 'Repair Weapon', 'Repair Computer', 'Life Suspension Tech', 'Treat Light Wounds',
      'Treat Serious Wounds', 'Treat Critical Wounds', 'Treat Poisoning', 'Treat Stun/Paralysis', 'Treat Disease', 'Diagnose', 'General Knowledge', 'Ship Lore', 'Composition',
      'Mathematics', 'Physics', 'Geology', 'Planetology', 'Battle Tactics', 'Chemistry', 'Biology', 'Design Engineering', 'History', 'Astronomy', 'Botany', 'Literature',
      'Economics', 'Metallurgy', 'Speak/Read Lang.', 'Law', 'Programming', 'Crytography', 'Library Search', 'Astrogation', 'Navigation', 'Mimic', 'Memorize', 'Disguise',
      'Pilot Rocket', 'Pilot Fixed Wing', 'Drive Ground Car', 'Pilot Rotor Wing', 'Drive Motorcycle', 'Use Jetpack', 'Pilot Ship/Sub', 'Drive Hvy Grnd Vehc', 'Drive Jetcar',
      'Animal Riding', 'Hide in Shadows', 'Move Silently', 'Pick Pockets', 'Acrobatics', 'Climb', 'Swimming', 'Maneuver in 0G', 'Play Instrumnt', 'Paint/Draw', 'Hypnosis', 'Act',
      'Intimidate', 'Leadership', 'Befriend Animal', 'Animal Training', 'Fast Talk/Convince', 'Singing', 'Distract', 'Etiquette', 'Tracking', 'Shadowing', 'Read Lips', 'Notice',
      'Planetary Survival'],
    itemNamePart: [null, 'Knife', 'Mono', 'Cutlass', 'Sword', 'D.R. X-bow', 'Needle', 'Gun', 'Bolt', 'Laser', 'Pistol', 'Rocket', 'Microwave', 'Rifle', 'Heat', 'Sonic Stunner',
      'Grenade', 'Lnchr.', 'Plasma Thrwr', 'Martian', 'Venusian', 'Mercurian', 'Lunarian', 'Spacesuit', 'Smartsuit', 'Heavy Body', 'Armor', 'Battle armor', 'w/fields',
      'Explosive', 'Gas', 'Stun', 'Dazzle', 'Chaff', 'Aerosol Mist', 'Demo Charge', 'ECM package', 'Protective', 'Goggles', 'Breathing Mask', 'Rope', 'Jetpack',
      'Poison Antidote', 'Polearm', 'mini'],
    shipType: [null, 'Fighter', 'Asterover', 'Scout cruiser', 'Lt freighter', 'Hv freighter', 'Md cruiser', 'Lt transport', 'Hv transport', 'Hv cruiser', 'Space liner', 'Battler'],
    shipWeapon: [null, 'Beam laser', 'Pumped laser', 'Gyrocannon', 'Missile mount', 'Heavy missile mount', 'K-cannon', 'Light acceleration gun', 'Heavy acceleration gun'],
  };
  // effect numbers (includes/c_effect.pas); effectHandlers[1..32], others have no constant
  const EFFECT_NAMES = { 1: 'HELPLESS', 2: 'SCARED', 3: 'UNKILLABLE', 13: 'BLIND', 14: 'STUNNED', 16: 'BLOCK_SCARED', 18: 'IMMUNE_TO_MICROWAVE', 19: 'BLOCK_HELPLESS',
    20: 'IMMUNE_TO_ROCKET', 21: 'BLOCK_DAZZLE_GRENADE', 22: 'BLOCK_STUN_WEAPONS', 23: 'IMMUNE_TO_HEAT_AND_PLASMA', 24: 'IMMUNE_TO_LASER', 25: 'DODGE_SLUG_HITS',
    26: 'RESIST_RANGED_HITS', 27: 'RESIST_MELEE_HITS', 28: 'DIZZYING_POISON', 29: 'DIZZY', 30: 'LETHAL_POISON', 31: 'STRIKE_ADJACENT', 32: 'SPIT_ACID' };
  const SLOT_NAMES = { 0: 'weapon', 1: 'armor', 2: 'jetpack', 3: 'goggles', 4: 'breathing mask', 6: 'grenade launcher', 7: 'ECM', 8: 'misc' };
  const WEAPON_CLASS_NAMES = { 0: 'melee', 1: 'slug', 2: 'rocket', 3: 'laser', 4: 'microwave', 5: 'heat', 6: 'sonic', 7: 'rocket launcher', 8: 'grenade', 9: 'plasma' };
  const ITEM_FLAGS = { 0x80: 'readied', 0x40: 'notTreasure', 0x20: 'notJoinable' };
  const FLAGS = {
    item: ITEM_FLAGS,
    armor: { 0x08: 'goggles', 0x10: 'ECM', 0x20: 'fields', 0x40: 'body armor', 0x80: 'breathing mask' },
    npc: { 0x80: 'non-player (low 7 bits: morale)' },
    shipWeaponKind: { 0x80: 'crew-operated mount (low 7 bits: shipWeapons 1..8)' },
  };
  const listEnum = (a, first) => { const o = {}; a.forEach((v, i) => { if (v !== null && i >= (first || 0)) o[i] = v; }); return o; };
  const effectEnum = () => { const o = {}; for (let i = 1; i <= 32; i++) o[i] = EFFECT_NAMES[i] || 'effect ' + i; return o; };
  // static English enums {value: name}; race/career/... get the German names through enumOptions(kind, names)
  const ENUMS = {
    gender: listEnum(EN.gender), race: listEnum(EN.race), career: listEnum(EN.career), status: listEnum(EN.status), skill: listEnum(EN.skill, 1),
    itemNamePart: Object.assign({ 0: '(none)' }, listEnum(EN.itemNamePart, 1)), shipType: listEnum(EN.shipType, 1), shipWeapon: listEnum(EN.shipWeapon, 1),
    effect: effectEnum(), slot: SLOT_NAMES, weaponClass: WEAPON_CLASS_NAMES, side: { 0: 'team', 1: 'hostile' },
    difficulty: { 0: 'Novice', 1: 'Cadet', 2: 'Trooper', 3: 'Veteran', 4: 'Ace' },
    direction: { 0: 'N', 1: 'NE', 2: 'E', 3: 'SE', 4: 'S', 5: 'SW', 6: 'W', 7: 'NW' },
    ability: listEnum(EN.ability),
  };

  // name lookup: German tables from START.EXE when given (findTextTables result), English from the source otherwise
  function makeNames(tables) {
    const get = (table, enKey, i) => {
      if (tables && tables[table]) { const tb = tables[table], k = i - tb.first; if (k >= 0 && k < tb.count) return tb.strings[k]; }
      const l = EN[enKey] || [];
      return i >= 0 && i < l.length && l[i] !== null ? l[i] : '#' + i;
    };
    return {
      tables: tables || null,
      career: i => i === 0 ? EN.career[0] : get('careerNames', 'career', i),
      race: i => get('raceNames', 'race', i), gender: i => get('genderNames', 'gender', i), status: i => get('statusNames', 'status', i),
      skill: i => get('skillDefinitions', 'skill', i), part: i => get('itemNameParts', 'itemNamePart', i), shipType: i => get('shipTypeNames', 'shipType', i),
      shipWeapon: i => (tables && tables.shipWeapons && i >= 1 && i <= 8) ? tables.shipWeapons.strings[i - 1] : (i >= 1 && i <= 8 ? EN.shipWeapon[i] : '#' + i),
      ability: i => get('abilityAbbreviations', 'ability', i),
    };
  }
  // -> [{value, name}] for a form's select; names = makeNames(tables) or null (English)
  function enumOptions(kind, names) {
    const N = names || makeNames(null), r = (a, b, fn) => { const o = []; for (let i = a; i <= b; i++) o.push({ value: i, name: fn(i) }); return o; };
    switch (kind) {
      case 'gender': return r(0, 1, N.gender);
      case 'race': return r(0, 8, N.race);
      case 'career': return r(0, 6, N.career);
      case 'status': return r(0, 14, N.status);
      case 'skill': return r(1, 84, N.skill);
      case 'itemNamePart': return [{ value: 0, name: '(none)' }].concat(r(1, 44, N.part));
      case 'shipType': return r(1, 11, N.shipType);
      case 'shipWeapon': return [{ value: 0, name: '(none)' }].concat(r(1, 8, N.shipWeapon));
      case 'ability': return r(0, 6, N.ability);
    }
    const e = ENUMS[kind]; if (!e) return [];
    return Object.keys(e).map(k => ({ value: +k, name: e[k] }));
  }
  // the name CharHlp.PrintItemString builds (see records.py item_name)
  function itemName(template, names, withQuantity) {
    if (withQuantity === undefined) withQuantity = true;
    let s = '';
    for (const p of template.nameIds) if (p) s = names.part(p) + ' ' + s;
    if (withQuantity && template.quantity > 0) {
      const q = template.quantity;
      if (template.flags & 0x20) s = s + '(' + q + ')';
      else { s = q + ' ' + s; if (q > 1) s = s.slice(0, -1) + 's'; }
    }
    return s;
  }

  // ------------------------------------------------------------------------------------------------ layouts (types.pas)
  function F(name, off, type, desc, meta) { const f = Object.assign({ name, off, type, desc: desc || '' }, meta || {}); f.size = fieldSize(f); return f; }
  const STALE = { role: 'stale' }, DERIVED = { role: 'derived' }, UNUSED = { role: 'unused' };

  const CHARACTER_SIZE = 0x103;
  const CHAR_HEAD = [
    F('name', 0x00, 'str:15', 'name (upper case)'),
    F('abilities', 0x10, 'u8*7', 'abilities STR DEX CON INT WIS CHA TCH; the charhlp tables cover 1..22', { labels: 'ability', min: 1, max: 22 }),
    F('currentAbilities', 0x17, 'u8*7', 'current abilities (monsters: all 10, never initialised)', { labels: 'ability', min: 1, max: 22 }),
    F('saves', 0x1E, 'u8*8', 'saving throws: d20 target per save type'),
    F('gender', 0x26, 'u8', 'gender (TGender)', { enum: 'gender', max: 1 }),
    F('race', 0x27, 'u8', 'race (TRace, raceNames 0..8)', { enum: 'race', max: 8 }),
    F('career', 0x28, 'u8', 'career (TCareer, careerNames 1..6)', { enum: 'career', max: 6 }),
    F('level', 0x29, 's8', 'level'),
    F('levelTail', 0x2A, 'u8', 'unused, 0', UNUSED),
    F('creditTotal', 0x2B, 's32', 'credits'),
    F('experience', 0x2F, 's32', 'experience points'),
    F('baseCombat', 0x33, 'u8', 'base combat value (THAC0 shown = 60 - attackBonus)'),
    F('iconDimensions', 0x34, 'u8', 'combat icon size (low bits; 1..3 in the data)'),
    F('iconDimensionsTail', 0x35, 'u8', 'unused, 0', UNUSED),
    F('baseMovement', 0x36, 'u8', 'base movement'),
    F('baseArmorClass', 0x37, 's8', 'base armor class: 50 = AC 10, AC shown = |armorClass - 60|'),
    F('age', 0x38, 'u8', 'age'),
    F('ageTail', 0x39, 'u8*2', '[0] 0; [1] 0..4 in MON0CHA, meaning unknown'),
    F('baseScale', 0x3B, 'u8', 'unarmed attacks per round x2 (slot 1)'),
    F('scale', 0x3C, 'u8', 'unarmed attacks per round x2 (slot 2)'),
    F('unarmedRolls', 0x3D, 'u8*2', 'unarmed damage dice per slot'),
    F('unarmedDice', 0x3F, 'u8*2', 'unarmed die sides per slot'),
    F('unarmedModifiers', 0x41, 's8*2', 'unarmed damage bonus per slot'),
    F('unarmedModifiersTail', 0x43, 'u8*2', 'unused, 0', UNUSED),
    F('hitPointMaximum', 0x45, 'u16', 'maximum hit points'),
    F('hitPointMaximumTail', 0x47, 'u8', 'unused, 0', UNUSED),
    F('armorFlags', 0x48, 'u8', 'worn gear bits, rebuilt by RecalcStats', Object.assign({ flags: 'armor' }, DERIVED)),
    F('armorFlagsTail', 0x49, 'u8*3', 'unused, 0', UNUSED),
    F('isCompanion', 0x4C, 'u8', 'quickfight companion (monsters: 1)'),
    F('skillLevels', 0x4D, 'u8*84', 'skill levels, skill 1..84', { labels: 'skill', labelBase: 1 }),
    F('skillLevelsTail', 0xA1, 'u8*17', 'unused, 0', UNUSED),
    F('xpAward', 0xB2, 'u16', 'experience awarded for defeating it'),
    F('alternateItems', 0xB4, 'ptr', 'stale pointer (nil on load)', STALE),
    F('icon', 0xB8, 'u8', 'CHARS/CPIC icon id'),
    F('orderNumber', 0xB9, 'u8', 'icon slot (stale in MON0CHA)'),
    F('weaponSpecializations', 0xBA, 'u8*10', 'item types trained (<= 3 of one type); [8] > 127 hides a .WHO from the roster'),
    F('iconSequence', 0xC4, 'u8*16', 'icon editor colours'),
    F('status', 0xD4, 'u8', 'status (TStatus, statusNames 0..14)', { enum: 'status', max: 14 }),
    F('isEnabled', 0xD5, 'u8', 'enabled (1)'),
    F('side', 0xD6, 's8', 'side: 0 team, 1 hostile', { enum: 'side' }),
    F('isQuickfight', 0xD7, 'u8', 'quickfight (monsters: 1)'),
    F('attackBonus', 0xD8, 'u8', 'attack bonus', DERIVED),
    F('armorClass', 0xD9, 'u8*2', 'armor class [front, rear]', DERIVED),
    F('attacks', 0xDB, 'u8*2', 'attacks per slot', DERIVED),
    F('currentRolls', 0xDD, 'u8*2', 'damage dice per slot', DERIVED),
    F('currentDice', 0xDF, 'u8*2', 'die sides per slot', DERIVED),
    F('currentModifiers', 0xE1, 's8*2', 'damage bonus per slot', DERIVED),
    F('hitPoints', 0xE3, 'u16', 'hit points (= maximum in all monsters)'),
    F('currentMovement', 0xE5, 'u8', 'current movement', DERIVED),
    F('currentMovementTail', 0xE6, 'u8', 'unused, 0', UNUSED),
    F('npc', 0xE7, 'u8', 'bit $80 non-player, low 7 bits morale', { flags: 'npc' }),
    F('encumbrance', 0xE8, 'u16', 'encumbrance', DERIVED),
    F('isPilot', 0xEA, 'u8', 'ship pilot flag'),
  ];
  const CHARACTER = CHAR_HEAD.concat([
    F('readiedWeapon', 0xEB, 'ptr', 'stale pointer', STALE), F('readiedArmor', 0xEF, 'ptr', 'stale pointer', STALE),
    F('combatState', 0xF3, 'ptr', 'stale pointer', STALE), F('itemList', 0xF7, 'ptr', 'stale pointer', STALE),
    F('effectList', 0xFB, 'ptr', 'stale pointer', STALE), F('next', 0xFF, 'ptr', 'stale pointer', STALE),
  ]);
  const MONSTER_SIZE = 263;
  const MONSTER = CHAR_HEAD.concat([
    F('pointers', 0xEB, 'hex:16', 'pointer block, always 0', STALE),
    F('itemList', 0xFB, 'ptr', 'stale pointer, non-nil when MON0ITM has items', STALE),
    F('effectList', 0xFF, 'ptr', 'stale pointer, non-nil when MON0SPC has effects', STALE),
    F('next', 0x103, 'ptr', 'never read (past the 259 bytes the loader moves)', STALE),
  ]);

  const TEMPLATE_SIZE = 16;
  const TEMPLATE = [
    F('itemType', 0, 'u8', 'ITEMS row (0..38); 255 = empty template'),
    F('nameIds', 1, 'u8*3', 'itemNameParts words 1..44, 0 none; shown as [2] [1] [0]', { enum: 'itemNamePart', max: 44 }),
    F('plus', 4, 's8', 'enchantment: to-hit and damage, armor class for armor'),
    F('saveBonus', 5, 's8', 'save bonus (0 in all data)'),
    F('flags', 6, 'u8', '$80 readied, $40 not treasure, $20 not joinable', { flags: 'item' }),
    F('unidentifiedMask', 7, 'u8', 'unidentified mask (0 in all data)'),
    F('weight', 8, 'u16', 'weight (per unit for joinable items)'),
    F('quantity', 10, 'u8', 'quantity: 0 single item, else ammo/charges'),
    F('value', 11, 'u16', 'value in credits'),
    F('special', 13, 'u8*3', '[1] projectile kind (5..12, 17), fired while [2] <> 0'),
  ];
  const ITEM_SIZE = 62;
  const ITEM = [
    F('name', 0, 'str:40', 'display cache, rebuilt by the game whenever shown (garbage in most MON0ITM items)', { overflowSev: 'warn' }),
    F('isLabel', 41, 'u8', 'menu label flag (0)'),
    F('next', 42, 'ptr', 'stale pointer, last item nil', STALE),
    F('template', 46, 'rec', 'item template', { layout: TEMPLATE, recSize: TEMPLATE_SIZE, count: 1 }),
  ];
  const EFFECT_SIZE = 9;
  const EFFECT = [
    F('effectId', 0, 'u8', 'effect handler number (effectHandlers 1..32)', { enum: 'effect', min: 1, max: 32, sev: 'error' }),
    F('duration', 1, 'u16', 'game minutes, 0 = permanent'),
    F('strength', 3, 'u8', 'saving-throw modifier (255 in MON0SPC)'),
    F('callsOnRemove', 4, 'u8', 'calls the handler on removal (0)'),
    F('next', 5, 'ptr', 'stale pointer, last nil', STALE),
  ];
  const ITEM_TYPE_SIZE = 9;
  const ITEM_TYPE = [
    F('slot', 0, 'u8', 'equipment slot (C_Equip)', { enum: 'slot' }),
    F('attacksDoubled', 1, 'u8', 'attacks per round x2'),
    F('weaponClass', 2, 'u8', 'weapons: weapon class (C_WClass 0..9); armor: armor class bonus + 50', { enum: 'weaponClass' }),
    F('isHeavy', 3, 'u8', 'readying it ends the turn'),
    F('diceCount', 4, 'u8', 'damage dice'),
    F('diceSides', 5, 'u8', 'die sides'),
    F('damageBonus', 6, 's8', 'added to damage'),
    F('range', 7, 'u8', 'range in cells; > 1 = ranged'),
    F('isConsumable', 8, 'u8', 'consumed when used (grenades)'),
  ];
  const SHIP_WEAPON = [
    F('kind', 0, 'u8', 'low 7 bits: shipWeapons 1..8 (0 none); bit 7: crew-operated mount', { enum: 'shipWeapon', flags: 'shipWeaponKind', mask: 0x7F, max: 8 }),
    F('maxStatus', 1, 'u8', 'maximum status'),
    F('status', 2, 'u8', 'status'),
    F('statusTail', 3, 'u8', '1 in slot 0, else 0'),
    F('ammo', 4, 'u8', 'ammunition'),
    F('reloads', 5, 'u8', 'reloads'),
  ];
  const SHIP_SIZE = 0x6C;
  const SHIP = [
    F('name', 0, 'str:15', 'name (overwritten on load)'),
    F('tonnage', 16, 's16', 'tonnage'), F('shipLength', 18, 's16', 'length'), F('shipWidth', 20, 's16', 'width'),
    F('systemStatus', 22, 's16*6', 'hull, sensors, control, life support, fuel, engines'),
    F('systemMaximum', 34, 's16*6', 'maximum per system'),
    F('cargo', 46, 's16', 'cargo'), F('crew', 48, 's16', 'crew'),
    F('armorClass', 50, 's8', 'armor class'),
    F('alternateSkill', 51, 'u8', 'Pilot Rocket value without crew'),
    F('systemSkill', 52, 'u8', 'system skill'),
    F('systemValue', 53, 'u8', 'gunnery without crew'),
    F('baseSpeed', 54, 's8', 'base speed'), F('reaction', 55, 's8', 'reaction'),
    F('maneuver', 56, 'u8', 'maneuver (254/255 mean -2/-1)'),
    F('shipType', 57, 'u8', 'ship type (shipTypeNames 1..11)', { enum: 'shipType', min: 1, max: 11 }),
    F('race', 58, 'u8', 'race (TRace)', { enum: 'race', max: 8 }),
    F('raceTail', 59, 'u8', 'unused, 0', UNUSED),
    F('weapons', 60, 'rec', '8 weapon mounts', { layout: SHIP_WEAPON, recSize: 6, count: 8 }),
  ];
  const FIRST_SHIP_RECORD = 40;

  const ZONE0_BASE = 0x4B00, ZONE1_BASE = 0x7C00, ZONE2_BASE = 0x7A00;
  const Z = (base, l) => l.map(a => F(a[0], a[1] - base, a[2], a[3] || '', a[4]));
  const ZONE0 = Z(ZONE0_BASE, [
    ['skipsTreatment', 0x4B80, 'u8'], ['orbitBodyPositions', 0x4B85, 'u8*26'], ['planet', 0x4BA5, 'u8'], ['pictureMode', 0x4BA6, 'u8'],
    ['preservesHostiles', 0x4BAA, 'u8'], ['speakerCells', 0x4BB4, 'u8*2'], ['difficulty', 0x4BB6, 'u8', 'difficulty 0 Novice..4 Ace', { enum: 'difficulty', max: 4 }],
    ['wildernessTerrain', 0x4BB7, 'u8'], ['areItemsStashed', 0x4BB8, 'u8'], ['orbitTick', 0x4BB9, 'u8'], ['shipCombatOutcome', 0x4BBA, 'u8'], ['orbitPhase', 0x4BBB, 'u8'],
    ['orbitRocketIcon', 0x4BBD, 'u8'], ['orbitRocketX', 0x4BBE, 'u8'], ['orbitRocketY', 0x4BBF, 'u8'], ['wildernessX', 0x4BC3, 'u8'], ['wildernessY', 0x4BC4, 'u8'],
    ['geoMapId', 0x4BC5, 'u8'], ['clock', 0x4BC6, 'u8*7'], ['antimagic', 0x4BE5, 'u8'], ['areaKind', 0x4BE6, 'u8'], ['mapGraphics1', 0x4BE7, 'u8'], ['mapGraphics2', 0x4BE8, 'u8'],
    ['previousX', 0x4BF0, 'u8'], ['previousY', 0x4BF1, 'u8'], ['savedEclId', 0x4BF2, 'u8'], ['isAutomapLocked', 0x4BFB, 'u8'], ['messageSpeed', 0x4BFC, 'u8'],
    ['skyIndexLo', 0x4BFD, 'u8'], ['skyIndexHi', 0x4BFE, 'u8'], ['displayOptions', 0x4BFF, 'u8'], ['medicalSupplies', 0x4C63, 'u8'], ['eclLoopCounter', 0x4CF6, 'u8'],
    ['eclLoopLimit', 0x4CF7, 'u8'], ['readoutX', 0x4CFD, 'u8'], ['readoutY', 0x4CFE, 'u8'], ['directionOffset', 0x4CFF, 'u8'],
    ['partyShip', 0x4D00, 'rec', 'the party ship (TShip)', { layout: SHIP, recSize: SHIP_SIZE, count: 1 }],
    ['savedSystemStatus', 0x4D6C, 's16*6'], ['savedShipType', 0x4D78, 'u8'], ['savedCrewLo', 0x4D79, 'u8'], ['savedCrewHi', 0x4D7A, 'u8'], ['savedSystemValue', 0x4D7B, 'u8'],
    ['postCombatMode', 0x4D7C, 'u8'], ['savedWeaponCount', 0x4D81, 'u8'], ['postCombatFlag', 0x4D82, 'u8'], ['shipNameCounts', 0x4D91, 'u8*5'],
  ]);
  const ZONE1 = Z(ZONE1_BASE, [
    ['trainingMask', 0x7EA8, 'u8'], ['monsterMaxDistance', 0x7EC0, 'u8'], ['monsterDistance', 0x7EC1, 'u8'], ['moraleBase', 0x7EC6, 'u8'], ['combatResult', 0x7EC7, 'u8'],
    ['monstersDefeated', 0x7EC8, 'u8'], ['moveBlocked', 0x7EC9, 'u8'], ['searchFlags', 0x7ECA, 'u8'], ['sideMask', 0x7ECB, 'u8'], ['restSafeTime', 0x7ED2, 'u8'],
    ['restInterruptChance', 0x7ED3, 'u8'], ['hasLeftMap', 0x7ED5, 'u8'], ['skipsCombatItems', 0x7EE3, 'u8'], ['revivesParty', 0x7EE6, 'u8'],
    ['savedDataSet', 0x7F12, 'u8', 'data set (= SAVGAM dataSet)'], ['hasAttackedAlly', 0x7F33, 'u8'], ['partyCount', 0x7F3E, 'u8', 'party size', { max: 8 }],
    ['divisionRemainder', 0x7F3F, 's32'], ['priceMultiplier', 0x7F6D, 'u8'], ['monsterThac0Modifier', 0x7F70, 'u8'], ['partyThac0Modifier', 0x7F71, 'u8'], ['movementBonus', 0x7F72, 'u8'],
  ]);
  const SAVEGAME_SIZE = 2901;
  const SAVEGAME = [
    F('dataSet', 0x000, 'u8', 'data set: ECL/GEO archive digit 1..6', { min: 1, max: 6, sev: 'error' }),
    F('zone0', 0x001, 'hex:1024', 'GBVM $4B00..$4EFF, see ZONE0'),
    F('zone1', 0x401, 'hex:1024', 'GBVM $7C00..$7FFF, see ZONE1'),
    F('zone2', 0x801, 'hex:512', 'GBVM $7A00..$7BFF (ECL variables)'),
    F('mapX', 0xA01, 's8', 'party x'), F('mapY', 0xA02, 's8', 'party y'),
    F('facing', 0xA03, 'u8', 'facing 0..7', { enum: 'direction', max: 7 }),
    F('wallAhead', 0xA04, 'u8', 'wall ahead'), F('mapEvent', 0xA05, 'u8', 'map event'),
    F('previousInterfaceState', 0xA06, 'u8', 'previous interface state'), F('interfaceState', 0xA07, 'u8', 'interface state'),
    F('wallSetFileId', 0xA08, 's16', 'wallSets[0].fileId'), F('wallSetSlot', 0xA0A, 'u16', 'wallSets[0].slot'),
    F('characterCount', 0xA0C, 'u8', 'characters in the party (<= 8)', { max: 8, sev: 'error' }),
  ];
  for (let i = 1; i <= 8; i++) SAVEGAME.push(F('characterName' + i, 0xA0D + 41 * (i - 1), 'str:40', "character file name 'CHRDAT' + slot + n"));

  [[CHARACTER, CHARACTER_SIZE, 'CHARACTER'], [MONSTER, MONSTER_SIZE, 'MONSTER'], [TEMPLATE, TEMPLATE_SIZE, 'TEMPLATE'], [ITEM, ITEM_SIZE, 'ITEM'],
    [EFFECT, EFFECT_SIZE, 'EFFECT'], [ITEM_TYPE, ITEM_TYPE_SIZE, 'ITEM_TYPE'], [SHIP, SHIP_SIZE, 'SHIP'], [SAVEGAME, SAVEGAME_SIZE, 'SAVEGAME']].forEach(a => checkLayout(a[0], a[1], a[2]));
  checkLayout(ZONE0, 1024, 'ZONE0', true); checkLayout(ZONE1, 1024, 'ZONE1', true);

  // ------------------------------------------------------------------------------------------------ record codecs
  function need(b, n, what) { if (b.length !== n) throw new Error(what + ' is ' + b.length + ' bytes, wants ' + n); }
  function decodeList(b, layout, size, what) {
    if (b.length % size) throw new Error((what || 'list') + ' of ' + size + '-byte records is ' + b.length + ' bytes');
    const out = []; for (let o = 0; o < b.length; o += size) out.push(decode(layout, b, o)); return out;
  }
  function joinList(parts, size) { const out = new Uint8Array(parts.length * size); parts.forEach((p, i) => out.set(p, i * size)); return out; }

  const decodeCharacter = b => { need(b, CHARACTER_SIZE, 'character record'); return decode(CHARACTER, b); };
  const encodeCharacter = d => encode(CHARACTER, d, CHARACTER_SIZE);
  const decodeMonster = b => { need(b, MONSTER_SIZE, 'MON0CHA record'); return decode(MONSTER, b); };
  const encodeMonster = d => encode(MONSTER, d, MONSTER_SIZE);
  // .STF/.HID file or MON0ITM record: TItem after TItem (template unwrapped to an object)
  const decodeItems = b => decodeList(b, ITEM, ITEM_SIZE, 'item list').map(it => { it.template = it.template[0]; return it; });
  const encodeItems = items => joinList(items.map(it => encode(ITEM, Object.assign({}, it, { template: [it.template] }), ITEM_SIZE)), ITEM_SIZE);
  // .SFX file or MON0SPC record
  const decodeEffects = b => decodeList(b, EFFECT, EFFECT_SIZE, 'effect list');
  const encodeEffects = l => joinList(l.map(e => encode(EFFECT, e, EFFECT_SIZE)), EFFECT_SIZE);
  // ITEM0.DAX record 1: itemTemplates[1..] (the engine loads at most 127)
  const decodeTemplates = b => decodeList(b, TEMPLATE, TEMPLATE_SIZE, 'template list');
  const encodeTemplates = l => joinList(l.map(t => encode(TEMPLATE, t, TEMPLATE_SIZE)), TEMPLATE_SIZE);
  // the ITEMS file: itemTypes[0..] (the engine reads up to 129 rows)
  const decodeItemTypes = b => decodeList(b, ITEM_TYPE, ITEM_TYPE_SIZE, 'item type list');
  const encodeItemTypes = l => joinList(l.map(r => encode(ITEM_TYPE, r, ITEM_TYPE_SIZE)), ITEM_TYPE_SIZE);
  const decodeShip = b => { need(b, SHIP_SIZE, 'ship record'); return decode(SHIP, b); };
  const encodeShip = d => encode(SHIP, d, SHIP_SIZE);

  function decodeZone(layout, raw) { const z = decode(layout, fromHex(raw)); z.raw = raw; return z; }
  const encodeZone = (layout, z) => toHex(encode(layout, z, 1024, fromHex(z.raw)));
  function decodeSavegame(b) {
    need(b, SAVEGAME_SIZE, 'SAVGAM .DAT');
    const d = decode(SAVEGAME, b);
    d.zone0 = decodeZone(ZONE0, d.zone0); d.zone0.partyShip = d.zone0.partyShip[0];
    d.zone1 = decodeZone(ZONE1, d.zone1);
    return d;
  }
  function encodeSavegame(d) {
    d = Object.assign({}, d);
    d.zone0 = encodeZone(ZONE0, Object.assign({}, d.zone0, { partyShip: [d.zone0.partyShip] }));
    d.zone1 = encodeZone(ZONE1, d.zone1);
    return encode(SAVEGAME, d, SAVEGAME_SIZE);
  }

  // dax = BRCodec.daxParse result (or {records:[{id,data}]}) -> the creatures with their items and effects
  function loadMonsters(cha, itm, spc) {
    const get = (d, id) => { const r = d && d.records.find(r => r.id === id); return r ? r.data : new Uint8Array(0); };
    return cha.records.map(r => { const m = decodeMonster(r.data); m.id = r.id; m.items = decodeItems(get(itm, r.id)); m.effects = decodeEffects(get(spc, r.id)); return m; });
  }
  // files: {UPPERNAME: Uint8Array} of a save directory -> {games: {SAVGAMx.DAT: ...}, characters: {NAME.SAV: ...}}
  function loadSaveDir(files) {
    const res = { games: {}, characters: {} }, names = Object.keys(files).map(n => n.toUpperCase()).sort(), byUp = {};
    for (const n of Object.keys(files)) byUp[n.toUpperCase()] = files[n];
    for (const up of names) if (up.startsWith('SAVGAM') && up.endsWith('.DAT')) res.games[up] = decodeSavegame(byUp[up]);
    for (const up of names) {
      const dot = up.lastIndexOf('.'), stem = dot >= 0 ? up.slice(0, dot) : up, ext = dot >= 0 ? up.slice(dot) : '';
      if (ext !== '.SAV' && ext !== '.WHO') continue;
      const c = decodeCharacter(byUp[up]);
      if (byUp[stem + '.STF']) c.itemsFile = decodeItems(byUp[stem + '.STF']);
      if (byUp[stem + '.HID']) c.alternateItemsFile = decodeItems(byUp[stem + '.HID']);
      if (byUp[stem + '.SFX']) c.effectsFile = decodeEffects(byUp[stem + '.SFX']);
      res.characters[up] = c;
    }
    return res;
  }

  // ------------------------------------------------------------------------------------------------ START.EXE text tables
  function findBytes(b, pat, from) {
    const n = pat.length, last = b.length - n;
    outer: for (let p = from || 0; p <= last; p++) { for (let i = 0; i < n; i++) if (b[p + i] !== pat[i]) continue outer; return p; }
    return -1;
  }
  const pstrBytes = s => { const t = encodeText(s), o = new Uint8Array(t.length + 1); o[0] = t.length; o.set(t, 1); return o; };
  function tableAt(exe, off, count, stride, extra, textOffset) {
    const out = [], maxLen = stride - 1 - (extra || 0) - (textOffset || 0);
    for (let i = 0; i < count; i++) {
      const p = off + i * stride + (textOffset || 0), n = exe[p];
      if (n > maxLen) throw new Error('entry ' + i + ' at 0x' + p.toString(16) + ' is ' + n + ' long, longer than the stride allows');
      out.push(decodeText(exe, p + 1, n));
    }
    return out;
  }
  function findAnchor(exe, first, second, stride) {
    const a = pstrBytes(first), b = pstrBytes(second);
    for (let p = findBytes(exe, a); p >= 0; p = findBytes(exe, a, p + 1)) if (findBytes(exe.subarray(p + stride, p + stride + b.length), b) === 0) return p;
    throw new Error("anchor '" + first + "'/'" + second + "' not found");
  }
  const SHIP_WEAPON_DEF = [F('maxRange', 0, 'u8'), F('maxRangeTail', 1, 'u8'), F('reloadAmmo', 2, 'u8'), F('damage', 3, 'u8'), F('targetBonus', 4, 's8'),
    F('targetBonusTail', 5, 'u16*2'), F('name', 9, 'str:24')];
  // -> {table: {offset, stride, count, first (index of entry 0), maxLen, textOffset (of the String inside an entry),
  //     strings[], entries[] (= strings; shipWeapons: decoded records), isOffered[]/group[] for skillDefinitions}}
  function findTextTables(exe) {
    const t = {};
    function put(name, off, count, stride, first, extra) {
      const strings = tableAt(exe, off, count, stride, extra);
      t[name] = { offset: off, stride, count, first: first || 0, maxLen: stride - 1 - (extra || 0), textOffset: 0, strings, entries: strings.slice() };
      return off + count * stride;
    }
    let p = findAnchor(exe, 'Van Allen', 'Hubble', 11);
    p = put('shipNames', p, 25, 11);
    p = put('weaponShortNames', p, 8, 9, 1);
    p = put('systemShortNames', p, 7, 5);
    p = put('shipSystemNames', p, 6, 18);
    p = put('shipTypeNames', p, 11, 18, 1);
    p = put('careerNames', p, 6, 12, 1);
    const gender = put('raceNames', p, 9, 14);
    const e = findAnchor(exe, 'Evil', 'Nuclear', 21), skills = e - 84 * 27, groups = skills - 7 * 21, status = groups - 15 * 13;
    const gstride = Math.floor((status - gender) / 2);
    if (gstride * 2 !== status - gender || gstride < 2 || gstride > 41) throw new Error('gap between raceNames and statusNames is ' + (status - gender) + ' bytes');
    put('genderNames', gender, 2, gstride);
    put('statusNames', status, 15, 13);
    put('skillGroupNames', groups, 7, 21);
    put('skillDefinitions', skills, 84, 27, 1, 2);
    t.skillDefinitions.isOffered = []; t.skillDefinitions.group = [];
    for (let i = 0; i < 84; i++) { t.skillDefinitions.isOffered.push(exe[skills + i * 27 + 25]); t.skillDefinitions.group.push(exe[skills + i * 27 + 26]); }
    p = put('epithetWords', e, 10, 21);
    p = put('itemNameParts', p, 44, 21, 1);
    put('directionNames', p, 8, 3);
    const blanks = findBytes(exe, Uint8Array.from([15].concat(new Array(15).fill(32))));
    if (blanks >= 0) put('abilityAbbreviations', blanks + 16, 7, 5);
    const sw = findBytes(exe, Uint8Array.from([6, 1, 0, 10, 1, 0, 0, 0, 0]));
    if (sw >= 0) {
      put('diskPrompts', sw - 7 * 30, 7, 30);
      const entries = []; for (let i = 0; i < 8; i++) entries.push(decode(SHIP_WEAPON_DEF, exe, sw + 34 * i));
      t.shipWeapons = { offset: sw, stride: 34, count: 8, first: 1, maxLen: 24, textOffset: 9, strings: entries.map(x => x.name), entries };
    }
    // effectStatusNames [1..32] of String[40]: the only such array with exactly entries 1, 2, 13, 14, 29 non-empty
    const want = '0,1,12,13,28';
    for (let q = 0; q < exe.length - 32 * 41; q++) {
      if (exe[q] && exe[q + 41] && !exe[q + 82] && exe[q + 12 * 41] && exe[q + 28 * 41]) {
        let ent; try { ent = tableAt(exe, q, 32, 41); } catch (err) { continue; }
        const ne = []; ent.forEach((s, i) => { if (s) ne.push(i); });
        if (ne.join(',') === want && ent.every(isPrintable)) { put('effectStatusNames', q, 32, 41, 1); break; }
      }
    }
    return t;
  }
  // writes entry k (0-based, game index = k + table.first) of a text table into exe IN PLACE (same String[n] slot);
  // an unchanged text keeps its bytes. Throws for too-long / non-CP437 text. -> {offset, bytes} (for BRE.setBytes)
  function encodeTextEntry(exe, table, k, text) {
    if (!(k >= 0 && k < table.count)) throw new Error('entry ' + k + ' is outside the table (0..' + (table.count - 1) + ')');
    const p = table.offset + k * table.stride + (table.textOffset || 0);
    const err = validateText(text, table.maxLen); if (err) throw new Error(err);
    const cur = decodePstr(exe, p, table.maxLen);
    if (exe[p] > table.maxLen || cur.text !== text) {
      const tb = encodeText(text); exe[p] = tb.length; exe.set(tb, p + 1); exe.fill(0, p + 1 + tb.length, p + 1 + table.maxLen);
    }
    return { offset: p, bytes: exe.slice(p, p + 1 + table.maxLen) };
  }
  // all entries (strings.length must equal table.count); validates everything before writing. -> [{offset, bytes}]
  function encodeTextTable(exe, table, strings) {
    if (!Array.isArray(strings) || strings.length !== table.count) throw new Error('the table has ' + table.count + ' entries, got ' + (strings && strings.length));
    strings.forEach((s, k) => { const e = validateText(s, table.maxLen); if (e) throw new Error('entry ' + k + ': ' + e); });
    return strings.map((s, k) => encodeTextEntry(exe, table, k, s));
  }

  // ------------------------------------------------------------------------------------------------ validation
  // -> [{sev, field, msg}] for a decoded record against its layout (types, text lengths, min/max meta)
  function validate(layout, d, prefix) {
    const out = [], pre = prefix ? prefix + '.' : '';
    const add = (sev, field, msg) => out.push({ sev, field, msg: field + ': ' + msg });
    const intProblems = (f, t, v, path) => {
      const [lo, hi] = intRange(t);
      if (!Number.isInteger(v)) return add('error', path, 'not a whole number');
      if (v < lo || v > hi) return add('error', path, v + ' does not fit ' + t + ' (' + lo + '..' + hi + ')');
      const x = f.mask !== undefined ? v & f.mask : v;
      if ((f.min !== undefined && x < f.min) || (f.max !== undefined && x > f.max)) {
        add(f.sev || 'warn', path, v + ' is outside ' + (f.min !== undefined ? f.min : 0) + '..' + f.max + ' (' + f.desc + ')');
      }
    };
    for (const f of layout) {
      const v = d[f.name], path = pre + f.name; if (v === undefined) continue;
      if (f.type === 'rec') {
        if (!Array.isArray(v) || v.length !== f.count) { add('error', path, 'wants ' + f.count + ' records'); continue; }
        v.forEach((x, i) => out.push(...validate(f.layout, x, path + (f.count > 1 ? '[' + i + ']' : ''))));
        continue;
      }
      const T = parseType(f.type);
      if (T.kind === 'str') {
        const raw = d[f.name + '__raw'];
        if (raw && fromHex(raw).length === T.size && decodePstr(fromHex(raw), 0, T.maxLen).text === v) { // raw bytes are kept as they are
          const n = fromHex(raw)[0];
          if (n > T.maxLen) add(f.overflowSev || 'error', path, 'length byte ' + n + ' is longer than String[' + T.maxLen + ']');
          continue;
        }
        const e = validateText(v, T.maxLen); if (e) add('error', path, e);
        else if (!isPrintable(v)) add('warn', path, 'text contains control characters');
      } else if (T.kind === 'int') intProblems(f, f.type, v, path);
      else if (T.kind === 'arr') {
        if (!Array.isArray(v) || v.length !== T.n) { add('error', path, 'wants ' + T.n + ' entries'); continue; }
        v.forEach((x, i) => intProblems(f, T.base, x, path + '[' + i + ']'));
      } else if (T.kind === 'ptr') { if (!/^[0-9a-fA-F]{1,4}:[0-9a-fA-F]{1,4}$/.test(String(v))) add('error', path, 'pointer "' + v + '" is not SSSS:OOOO'); }
      else if (T.kind === 'hex') { let b = null; try { b = fromHex(v); } catch (e) { /* reported below */ } if (!b || b.length !== T.size) add('error', path, 'wants ' + T.size + ' bytes of hex'); }
    }
    return out;
  }
  // template rules the layout meta cannot express; ctx.itemTypeCount = rows in ITEMS (39)
  function validateTemplate(t, ctx, prefix) {
    const out = validate(TEMPLATE, t, prefix), n = (ctx && ctx.itemTypeCount) || 39, path = (prefix ? prefix + '.' : '') + 'itemType';
    if (t.itemType !== 255) {
      if (t.itemType > 128) out.push({ sev: 'error', field: path, msg: path + ': ' + t.itemType + ' is past itemTypes[0..128] (255 = empty)' });
      else if (t.itemType >= n) out.push({ sev: 'warn', field: path, msg: path + ': ' + t.itemType + ' has no row in ITEMS (0..' + (n - 1) + '), the type is all zero' });
    }
    return out;
  }
  function validateItemTypeRow(r, prefix) {
    const out = validate(ITEM_TYPE, r, prefix), pre = prefix ? prefix + '.' : '';
    if (!(r.slot in SLOT_NAMES)) out.push({ sev: 'warn', field: pre + 'slot', msg: pre + 'slot: ' + r.slot + ' is no C_Equip slot (0..4, 6..8)' });
    if (r.slot === 0 && r.weaponClass > 9) out.push({ sev: 'warn', field: pre + 'weaponClass', msg: pre + 'weaponClass: ' + r.weaponClass + ' is no weapon class (0..9)' });
    return out;
  }
  const RECORD_KINDS = {
    monster: { size: MONSTER_SIZE, what: 'MON0CHA records' }, character: { size: CHARACTER_SIZE, what: 'character records' }, ship: { size: SHIP_SIZE, what: 'ship records' },
    savegame: { size: SAVEGAME_SIZE, what: 'saved games' }, items: { entry: ITEM_SIZE }, effects: { entry: EFFECT_SIZE }, templates: { entry: TEMPLATE_SIZE }, itemTypes: { entry: ITEM_TYPE_SIZE },
  };
  // raw bytes of a record of the given kind -> [{sev, field, msg}] (size first, then the decoded fields)
  function validateRecord(kind, b, ctx) {
    const K = RECORD_KINDS[kind]; if (!K) throw new Error('unknown record kind ' + kind);
    if (K.size && b.length !== K.size) return [{ sev: 'error', field: '', msg: 'record is ' + b.length + ' bytes, ' + K.what + ' are ' + K.size + ' (the loader moves a fixed size)' }];
    if (K.entry && b.length % K.entry) return [{ sev: 'error', field: '', msg: 'record is ' + b.length + ' bytes, not a multiple of the ' + K.entry + '-byte entry (the loader would read past it)' }];
    const out = [];
    switch (kind) {
      case 'monster': out.push(...validate(MONSTER, decodeMonster(b))); break;
      case 'character': out.push(...validate(CHARACTER, decodeCharacter(b))); break;
      case 'ship': out.push(...validate(SHIP, decodeShip(b))); break;
      case 'savegame': {
        const g = decodeSavegame(b);
        out.push(...validate(SAVEGAME.filter(f => f.name !== 'zone0' && f.name !== 'zone1'), g), ...validate(ZONE0.filter(f => f.name !== 'partyShip'), g.zone0, 'zone0'),
          ...validate(SHIP, g.zone0.partyShip, 'zone0.partyShip'), ...validate(ZONE1, g.zone1, 'zone1'));
        if (g.zone1.savedDataSet !== g.dataSet) out.push({ sev: 'warn', field: 'zone1.savedDataSet', msg: 'zone1.savedDataSet ' + g.zone1.savedDataSet + ' differs from dataSet ' + g.dataSet });
        break;
      }
      case 'items': decodeItems(b).forEach((it, i) => { const pre = 'item ' + (i + 1); out.push(...validate(ITEM.slice(0, 3), it, pre), ...validateTemplate(it.template, ctx, pre + '.template')); }); break;
      case 'effects': decodeEffects(b).forEach((e, i) => out.push(...validate(EFFECT, e, 'effect ' + (i + 1)))); break;
      case 'templates': {
        const l = decodeTemplates(b);
        l.forEach((t, i) => out.push(...validateTemplate(t, ctx, 'template ' + (i + 1))));
        if (l.length > 127) out.push({ sev: 'warn', field: '', msg: l.length + ' templates: the game loads only the first 127' });
        break;
      }
      case 'itemTypes': {
        const l = decodeItemTypes(b);
        l.forEach((r, i) => out.push(...validateItemTypeRow(r, 'row ' + i)));
        if (l.length > 129) out.push({ sev: 'warn', field: '', msg: l.length + ' rows: the game reads only 129' });
        break;
      }
    }
    return out;
  }
  // which record kind an archive record holds (null = not a record of this module)
  function recordKind(file, id, size) {
    const a = file.toUpperCase().replace(/\.DAX$/, '');
    if (/^MON\dCHA$/.test(a)) return 'monster';
    if (/^MON\dITM$/.test(a)) return 'items';
    if (/^MON\dSPC$/.test(a)) return 'effects';
    if (a === 'ITEM0' && id === 1) return 'templates';
    if (a === 'SHIPS' && id >= FIRST_SHIP_RECORD && id < 128 && (size === undefined || size === SHIP_SIZE)) return 'ship';
    if (a === 'ITEMS') return 'itemTypes';
    return null;
  }

  // builder check (BRB.addCheck(E => BRREC.check(E, BRE))): new problems of edited records and START.EXE / ITEMS patches
  function check(E, E_) {
    const out = [], items = E_.getFile(E, 'ITEMS'), ctx = { itemTypeCount: items ? Math.floor(items.length / ITEM_TYPE_SIZE) : 39 };
    const newProblems = (kind, cur, base) => {
      let have; try { have = new Set(base ? validateRecord(kind, base, ctx).map(p => p.msg) : []); } catch (e) { have = new Set(); }
      let probs; try { probs = validateRecord(kind, cur, ctx); } catch (e) { probs = [{ sev: 'error', msg: 'the record no longer decodes: ' + e.message }]; }
      return probs.filter(p => !have.has(p.msg));
    };
    for (const k of Object.keys(E.edits.rec)) {
      const [file, idS] = k.split('#'), id = +idS, base = E_.baseRecord(E, file, id);
      const kind = recordKind(file, id, base ? base.length : undefined); if (!kind) continue;
      for (const p of newProblems(kind, E_.getRecord(E, file, id), base)) out.push({ sev: p.sev, file, id, msg: p.msg });
    }
    const raw = E.edits.raw || {};
    if (raw.ITEMS) for (const p of newProblems('itemTypes', E_.getFile(E, 'ITEMS'), E.P.raw.ITEMS)) out.push({ sev: p.sev, file: 'ITEMS', msg: p.msg });
    if (raw['START.EXE']) {
      const base = E.P.raw['START.EXE'], cur = E_.getFile(E, 'START.EXE');
      let tables = null; try { tables = findTextTables(base); } catch (e) { out.push({ sev: 'warn', file: 'START.EXE', msg: 'text tables not found (' + e.message + '); patches unchecked' }); }
      for (const name of Object.keys(tables || {})) {
        const tb = tables[name];
        for (let k = 0; k < tb.count; k++) {
          const p = tb.offset + k * tb.stride + tb.textOffset; let same = true;
          for (let i = p; i <= p + tb.maxLen; i++) if (cur[i] !== base[i]) { same = false; break; }
          if (same) continue;
          const where = name + '[' + (k + tb.first) + ']';
          if (cur[p] > tb.maxLen) { out.push({ sev: 'error', file: 'START.EXE', msg: where + ' is ' + cur[p] + ' characters, the String holds ' + tb.maxLen }); continue; }
          const s = decodeText(cur, p + 1, cur[p]);
          if (!isPrintable(s)) out.push({ sev: 'warn', file: 'START.EXE', msg: where + ' "' + s + '" contains control characters' });
        }
      }
    }
    return out;
  }

  const api = {
    // layouts and sizes
    CHARACTER, CHARACTER_SIZE, MONSTER, MONSTER_SIZE, TEMPLATE, TEMPLATE_SIZE, ITEM, ITEM_SIZE, EFFECT, EFFECT_SIZE, ITEM_TYPE, ITEM_TYPE_SIZE,
    SHIP_WEAPON, SHIP, SHIP_SIZE, FIRST_SHIP_RECORD, ZONE0, ZONE1, ZONE0_BASE, ZONE1_BASE, ZONE2_BASE, SAVEGAME, SAVEGAME_SIZE, SHIP_WEAPON_DEF,
    // names
    EN, EFFECT_NAMES, SLOT_NAMES, WEAPON_CLASS_NAMES, ITEM_FLAGS, FLAGS, ENUMS, makeNames, enumOptions, itemName,
    // generic codec
    decode, encode, decodeValue, encodeValue, decodePstr, encodePstr, decodeText, encodeText, isPrintable, typeSize: t => parseType(t).size, checkLayout, toHex, fromHex,
    // records
    decodeCharacter, encodeCharacter, decodeMonster, encodeMonster, decodeItems, encodeItems, decodeEffects, encodeEffects, decodeTemplates, encodeTemplates,
    decodeItemTypes, encodeItemTypes, decodeShip, encodeShip, decodeSavegame, encodeSavegame, loadMonsters, loadSaveDir,
    // text tables
    findTextTables, encodeTextEntry, encodeTextTable, validateText,
    // validation
    validate, validateTemplate, validateItemTypeRow, validateRecord, recordKind, check,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRREC = api;
})(this);
