// ECL scripts (BRECL): port of tools/ecl.py (format: docs/formats/ECL.md). Disassembler, string codec (6-bit packing,
// German transliteration), re-assembler with relayout (text edits that change a string's length), listing rows for
// the editor, and validate() for the builder. Records are Uint8Arrays (u16 header + script loaded at GBVM $8000).
(function (root) {
  'use strict';
  const BASE = 0x8000;          // GBVM address of the script's first byte (EclInit: eclIp := $8000)
  const HEADER_SIZE = 2;        // TEclRecord.header, skipped by LoadEclScript
  const ZONE3_LAST = 0xA400;    // TZone3 = array[$8000..$A400]
  const MAX_SCRIPT = ZONE3_LAST - BASE + 1;   // 9217 bytes

  // ---------------------------------------------------------------------------------------------------- opcodes
  // code -> [name, fixed operand count, index (1-based) of the count operand or 0, source line, doc (ECL.md)]
  const OPCODE_TABLE = [
    [0x00, 'EXIT', 0, 0, 'eclvm.pas:173', 'ends the script; restores a LOADCHARACTER\'d character, empties the GOSUB stack'],
    [0x01, 'GOTO', 1, 0, 'eclvm.pas:193', 'IP := address operand'],
    [0x02, 'GOSUB', 1, 0, 'eclvm.pas:199', 'push return IP, jump'],
    [0x03, 'COMPARE', 2, 0, 'eclvm.pas:205', 'set the 6 flags (=,<>,<,>,<=,>=) for a vs b; as strings if either is type >= $80'],
    [0x04, 'ADD', 3, 0, 'eclvm.pas:224', 'dest := a + b'],
    [0x05, 'SUBTRACT', 3, 0, 'eclvm.pas:224', 'dest := b - a'],
    [0x06, 'DIVIDE', 3, 0, 'eclvm.pas:224', 'dest := a div b; remainder to zone 1 divisionRemainder'],
    [0x07, 'MULTIPLY', 3, 0, 'eclvm.pas:224', 'dest := a * b'],
    [0x08, 'RANDOM', 2, 0, 'eclvm.pas:249', 'dest := random 0..a (0..254 when a = 255)'],
    [0x09, 'SAVE', 2, 0, 'eclvm.pas:263', 'dest := a (number, or string if type >= $80)'],
    [0x0A, 'LOADCHARACTER', 1, 0, 'eclvm.pas:277', 'current character := party member (a and $7F); bit 7: remove it'],
    [0x0B, 'LOADMONSTER', 3, 0, 'eclvm.pas:330', 'append count (2) copies of MON creature (1), combat icon CPIC (3)'],
    [0x0C, 'SETUPMONSTER', 4, 0, 'eclvm.pas:312', 'sprite, max distance, close-up PIC, approach; draw the monster'],
    [0x0D, 'APPROACH', 0, 0, 'eclvm.pas:425', 'monster one step closer'],
    [0x0E, 'PICTURE', 1, 0, 'eclvm.pas:472', 'show picture (>= 112 big picture, else PIC)'],
    [0x0F, 'INPUTNUMBER', 2, 0, 'eclvm.pas:478', 'read a number into dest (2); operand 1 unused'],
    [0x10, 'INPUTSTRING', 2, 0, 'eclvm.pas:491', 'read up to 40 chars into dest (2); operand 1 unused'],
    [0x11, 'PRINT', 1, 0, 'eclvm.pas:506', 'print text/number in the message window, continuing'],
    [0x12, 'PRINTCLEAR', 1, 0, 'eclvm.pas:506', 'print, clearing the window first'],
    [0x13, 'RETURN', 0, 0, 'eclvm.pas:528', 'pop GOSUB stack; empty stack = EXIT'],
    [0x14, 'COMPAREAND', 4, 0, 'eclvm.pas:540', 'equal flag if a = b and c = d, else not-equal'],
    [0x15, 'VMENU', 3, 3, 'eclvm.pas:700', 'vertical menu: dest (1), prompt, count (3), N item strings'],
    [0x16, 'IFEQ', 0, 0, 'eclvm.pas:555', 'skip next command unless the = flag is set'],
    [0x17, 'IFNE', 0, 0, 'eclvm.pas:555', 'skip next command unless the <> flag is set'],
    [0x18, 'IFLT', 0, 0, 'eclvm.pas:555', 'skip next command unless the < flag is set'],
    [0x19, 'IFGT', 0, 0, 'eclvm.pas:555', 'skip next command unless the > flag is set'],
    [0x1A, 'IFLE', 0, 0, 'eclvm.pas:555', 'skip next command unless the <= flag is set'],
    [0x1B, 'IFGE', 0, 0, 'eclvm.pas:555', 'skip next command unless the >= flag is set'],
    [0x1C, 'CLEARMONSTERS', 0, 0, 'eclvm.pas:783', 'forget loaded monsters, treasure money and items'],
    [0x1D, 'SETSPEAKER', 2, 0, 'eclvm.pas:801', 'clear zone-0 cells $4BB4/$4BB5'],
    [0x1E, 'CHECKPARTY', 6, 0, 'eclvm.pas:816', 'party min/max/avg of an attribute to (3)..(6)'],
    [0x1F, 'SHIPCOMBAT', 4, 0, 'shipcbt.pas:1205', 'space combat: enemy ship (1), arg 2, pilot skill, to-hit'],
    [0x20, 'NEWECL', 1, 0, 'eclvm.pas:568', 'load script record (1), stop'],
    [0x21, 'LOADFILES', 3, 0, 'eclvm.pas:595', 'load 3-D map GEO (1) (127 = none)'],
    [0x22, 'SKILL', 3, 0, 'eclvm.pas:906', 'roll skill (1) at scale (3) for current char / party (2)'],
    [0x23, 'PRINTSKILL', 3, 0, 'eclvm.pas:906', 'as SKILL, showing the result text'],
    [0x24, 'COMBAT', 0, 0, 'eclvm.pas:958', 'ground combat with the loaded monsters'],
    [0x25, 'ONGOTO', 2, 2, 'eclvm.pas:1042', 'jump to target number (1) of N (2); out of range: fall through'],
    [0x26, 'ONGOSUB', 2, 2, 'eclvm.pas:1042', 'as ONGOTO, as GOSUB'],
    [0x27, 'TREASURE', 2, 2, 'eclvm.pas:1071', 'add credits (1) to the pool, N item templates'],
    [0x28, 'ROB', 3, 0, 'eclvm.pas:1105', 'whole party (1), take money % (2), item chance (3)'],
    [0x29, 'CONTINUE', 0, 0, 'eclvm.pas:1136', 'continue prompt, wait'],
    [0x2A, 'GETTABLE', 3, 0, 'eclvm.pas:668', 'dest (3) := GBVM[address (1) + index (2)]'],
    [0x2B, 'HMENU', 2, 2, 'eclvm.pas:746', 'horizontal menu of N strings, choice to dest (1)'],
    [0x2C, 'GETYN', 0, 0, 'eclvm.pas:1147', 'Yes/No: equal flag = yes'],
    [0x2D, 'CALL', 1, 0, 'eclvm.pas:1374', 'built-in routine (address - $7FFF)'],
    [0x2E, 'DAMAGE', 5, 0, 'eclvm.pas:1208', 'flags, dice count, sides, bonus, save/to-hit'],
    [0x2F, 'AND', 3, 0, 'eclvm.pas:649', 'dest := byte(a and b); flags as COMPARE 0, result'],
    [0x30, 'OR', 3, 0, 'eclvm.pas:649', 'dest := byte(a or b); flags as COMPARE 0, result'],
    [0x31, 'WHMENU', 2, 2, 'eclvm.pas:746', '\'what do you do?\' + horizontal menu'],
    [0x32, 'FINDITEM', 1, 0, 'eclvm.pas:1162', 'equal flag if a party member carries item type (1)'],
    [0x33, 'PRINTRETURN', 0, 0, 'eclvm.pas:1315', 'text cursor to next line'],
    [0x34, 'CLOCK', 2, 0, 'eclvm.pas:1303', 'advance time by (1) of unit (2)'],
    [0x35, 'SAVETABLE', 3, 0, 'eclvm.pas:685', 'GBVM[address (2) + index (3)] := (1)'],
    [0x36, 'ADDNPC', 2, 0, 'eclvm.pas:1353', 'add MON creature (1) as NPC, morale (2)/2'],
    [0x37, 'LOADPIECES', 3, 0, 'eclvm.pas:595', 'load wall sets (1)..(3) (127 start set, 255 none)'],
    [0x38, 'PROGRAM', 1, 0, 'eclvm.pas:1410', '0 main menu, 9 rest menu, others nothing'],
    [0x39, 'WHO', 1, 0, 'eclvm.pas:1335', 'pick a party member with prompt string (1)'],
    [0x3A, 'DELAY', 0, 0, 'eclvm.pas:1192', 'wait the message delay'],
    [0x3B, 'OP3B', 3, 0, 'eclvm.pas:1815', 'empty dispatch arm: IP not moved, the VM hangs (SkipEclCmd: 3 operands)'],
    [0x3C, 'NOOP', 1, 0, 'eclvm.pas:1436', 'does nothing, IP not moved, the VM hangs (SkipEclCmd: 1 operand)'],
    [0x3D, 'CLEARBOX', 0, 0, 'eclvm.pas:1323', 'redraw party list and status'],
    [0x3E, 'DUMP', 0, 0, 'eclvm.pas:1440', 'remove current character from the party'],
    [0x3F, 'LOGBOOK', 2, 0, 'eclvm.pas:1452', '"... record (1) as logbook entry (2)", wait'],
    [0x40, 'DESTROYITEMS', 2, 0, 'eclvm.pas:1470', 'remove items of type (2) from current char / party (1)'],
    [0x41, 'ADDEXP', 2, 0, 'eclvm.pas:1520', 'give (2) XP to party (1 <> 0) or current char'],
    [0x42, 'CLEARSTOP', 0, 0, 'eclvm.pas:1552', 'clear text window, refresh view, EXIT'],
    [0x43, 'SOUND', 1, 0, 'eclvm.pas:1561', 'play eclSoundCommands[(1)]'],
    [0x44, 'SKIP', 0, 0, 'eclvm.pas:1572', 'does nothing'],
    [0x45, 'HOWFAR', 2, 0, 'eclvm.pas:1578', 'dest (1) := free distance toward facing quarter (2)'],
    [0x46, 'FOR', 2, 0, 'eclvm.pas:1592', 'loop start at the next command, counter (1), limit (2)'],
    [0x47, 'ENDFOR', 0, 0, 'eclvm.pas:1601', 'counter + 1; jump back while <= limit'],
    [0x48, 'HIDEITEMS', 1, 0, 'eclvm.pas:1610', 'move items to / from the alternate list (0 = stash)'],
    [0x49, 'SKILLDAMAGE', 6, 0, 'eclvm.pas:1647', 'skill (1) for current/party (2), scale (3); failures take (4)d(5)+(6)'],
    [0x4A, 'SOLOCOMBAT', 0, 0, 'eclvm.pas:1689', 'COMBAT with only the current character'],
    [0x4B, 'SHOP', 1, 0, 'eclvm.pas:1696', 'stock shop item list (1), run the shop'],
    [0x4C, 'SETPICMODE', 2, 0, 'eclvm.pas:1737', 'screen mode (1) (0 3-D, 2 orbit, 3 picture, 4 wilderness), picture (2)'],
  ];
  const OPCODES = {}, OPCODE_BY_NAME = {};
  for (const [c, name, fixed, countIdx, src, doc] of OPCODE_TABLE) { OPCODES[c] = { name, fixed, countIdx, src, doc }; OPCODE_BY_NAME[name] = c; }

  // Operand counts SkipEclCmd (eclmenu.pas:1005) loads when an IF is false; any opcode not listed moves IP by one byte.
  const SKIP_COUNTS = {};
  for (const c of [1, 2, 0xA, 0xE, 0x11, 0x12, 0x20, 0x2D, 0x32, 0x34, 0x36, 0x38, 0x39, 0x3C, 0x43, 0x48, 0x4B]) SKIP_COUNTS[c] = 1;
  for (const c of [3, 8, 9, 0xF, 0x10, 0x1F, 0x41, 0x40, 0x1D, 0x3F, 0x45, 0x46, 0x4C]) SKIP_COUNTS[c] = 2;
  for (const c of [4, 5, 6, 7, 0xB, 0xC, 0x21, 0x28, 0x2A, 0x2F, 0x30, 0x35, 0x37, 0x3B, 0x22, 0x23]) SKIP_COUNTS[c] = 3;
  SKIP_COUNTS[0x14] = 4; SKIP_COUNTS[0x2E] = 5; SKIP_COUNTS[0x1E] = 6; SKIP_COUNTS[0x49] = 6;

  const NO_FALLTHROUGH = [0x00, 0x01, 0x13, 0x20, 0x42, 0x3B, 0x3C];   // EXIT GOTO RETURN NEWECL CLEARSTOP, the two hangs
  const IF_OPCODES = [0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B];
  const JUMP_OPCODES = [0x01, 0x02];          // operand 1 is a code address
  const TABLE_JUMP_OPCODES = [0x25, 0x26];    // operands 3.. are code addresses

  // ---------------------------------------------------------------------------------------------------- operands
  // LoadEclVars (eclmenu.pas:263): type byte, low byte, then types 1,2,3,5,$81: high byte; 4: three more; $80: <low> bytes
  const OPERAND_TYPES = {
    0x00: 'byte value', 0x01: 'byte at GBVM address', 0x02: 'word value', 0x03: 'word at GBVM address',
    0x04: 'long value', 0x05: 'long at GBVM address', 0x80: 'packed string', 0x81: 'string at GBVM address',
  };
  const WORD_TYPES = [1, 2, 3, 5, 0x81];
  const VAR_TYPES = [1, 3, 5, 0x81];

  function operandSize(t, lo) {
    if (WORD_TYPES.includes(t)) return 3;
    if (t === 4) return 5;
    if (t === 0x80) return 2 + lo;
    return 2;
  }

  // operand at script offset p -> object, or null when it runs past the script
  function decodeOperand(s, p) {
    if (p + 2 > s.length) return null;
    const t = s[p], lo = s[p + 1], n = operandSize(t, lo);
    if (p + n > s.length) return null;
    const op = { type: t, size: n };
    if (t === 0) op.value = lo;
    else if (WORD_TYPES.includes(t)) op.value = lo | (s[p + 2] << 8);
    else if (t === 4) op.value = (lo | (s[p + 2] << 8) | (s[p + 3] << 16) | (s[p + 4] << 24)) >>> 0;
    else if (t === 0x80) { op.codes = unpack6(s.subarray(p + 2, p + n)); op.text = codesToText(op.codes); }
    else op.value = lo;      // unknown type: the VM reads type and low byte only
    return op;
  }

  function encodeOperand(op) {
    const t = op.type;
    if (t === 0x80) {
      let data;
      if (op.codes && codesToText(op.codes) === op.text) data = pack6(op.codes);
      else data = encodeString(op.text);
      if (data.length > 255) throw new Error('string too long (' + data.length + ' bytes packed, 255 max)');
      const out = new Uint8Array(2 + data.length); out[0] = 0x80; out[1] = data.length; out.set(data, 2); return out;
    }
    const v = op.value;
    if (t === 0) return Uint8Array.of(0, v & 0xFF);
    if (WORD_TYPES.includes(t)) return Uint8Array.of(t, v & 0xFF, (v >>> 8) & 0xFF);
    if (t === 4) return Uint8Array.of(4, v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF);
    return Uint8Array.of(t, v & 0xFF);
  }

  // ---------------------------------------------------------------------------------------------------- strings
  // 6-bit packing (ConvGbString, eclmenu.pas:761; DecodeGameCharacter, eclmenu.pas:480): three bytes hold four codes,
  // most significant first; L bytes -> floor(L*8/6) codes; code 0 skipped; 1..31 = 'A'..'_', 32..63 = ' '..'?'.
  function unpack6(data) {
    const codes = []; let bits = 0, nbits = 0;
    for (const b of data) {
      bits = (bits << 8) | b; nbits += 8;
      while (nbits >= 6) { nbits -= 6; codes.push((bits >> nbits) & 0x3F); }
      bits &= (1 << nbits) - 1;
    }
    return codes;
  }
  // inverse of unpack6 for a code list whose length is a valid floor(L*8/6) (pads with zero bits)
  function pack6(codes) {
    const out = []; let bits = 0, nbits = 0;
    for (const c of codes) {
      bits = (bits << 6) | (c & 0x3F); nbits += 6;
      while (nbits >= 8) { nbits -= 8; out.push((bits >> nbits) & 0xFF); }
      bits &= (1 << nbits) - 1;
    }
    if (nbits) out.push((bits << (8 - nbits)) & 0xFF);
    return Uint8Array.from(out);
  }
  const codeToChar = c => String.fromCharCode(c > 31 ? c : c + 64);
  function charToCode(ch) {
    const o = ch.charCodeAt(0);
    if (ch.length === 1 && o >= 65 && o <= 95) return o - 64;     // '@' (64) would be code 0, which the VM drops
    if (ch.length === 1 && o >= 32 && o <= 63) return o;
    throw new Error('character ' + JSON.stringify(ch) + ' cannot be packed (6-bit set is ASCII 32..95, upper case)');
  }
  function codesToText(codes) { let s = ''; for (const c of codes) if (c) s += codeToChar(c); return s; }
  function textToCodes(text) {
    const codes = Array.from(text.toUpperCase(), charToCode);
    const nbytes = Math.floor((codes.length * 6 + 7) / 8);
    while (codes.length < Math.floor(nbytes * 8 / 6)) codes.push(0);
    return codes;
  }
  // packs text as the original tool did: ceil(n*6/8) bytes, zero padding
  function encodeString(text) { return pack6(textToCodes(text)); }

  // German text: no umlauts in the 6-bit set or the font; the German scripts spell them AE OE UE and SS.
  const GERMAN_TRANSLIT = { 'Ä': 'AE', 'Ö': 'OE', 'Ü': 'UE', 'ä': 'AE', 'ö': 'OE', 'ü': 'UE', 'ß': 'SS' };
  function transliterate(text) { return Array.from(text, ch => GERMAN_TRANSLIT[ch] || ch).join('').toUpperCase(); }
  // characters of (transliterated) text that cannot be packed
  function badChars(text) { const out = []; for (const ch of transliterate(text)) { try { charToCode(ch); } catch (e) { if (!out.includes(ch)) out.push(ch); } } return out; }

  // ---------------------------------------------------------------------------------------------------- instructions
  function decodeInstr(s, p) {
    if (p >= s.length) return { addr: BASE + p, error: 'past end' };
    const code = s[p], ins = { addr: BASE + p, op: code, operands: [] }, info = OPCODES[code];
    if (!info) { ins.error = 'unknown opcode ' + hex(code, 2); return ins; }
    ins.name = info.name;
    let q = p + 1;
    for (let i = 0; i < info.fixed; i++) {
      const op = decodeOperand(s, q);
      if (!op) { ins.error = 'truncated'; return ins; }
      ins.operands.push(op); q += op.size;
    }
    if (info.countIdx) {
      const cnt = ins.operands[info.countIdx - 1];
      if (cnt.type !== 0) { ins.error = 'count operand is not an immediate byte'; return ins; }
      for (let i = 0; i < cnt.value; i++) {
        const op = decodeOperand(s, q);
        if (!op) { ins.error = 'truncated'; return ins; }
        ins.operands.push(op); q += op.size;
      }
    }
    ins.size = q - p;
    return ins;
  }
  function encodeInstr(ins) {
    const parts = [Uint8Array.of(ins.op)]; let n = 1;
    for (const op of ins.operands) { const b = encodeOperand(op); parts.push(b); n += b.length; }
    return concat(parts, n);
  }
  // bytes SkipEclCmd steps over at script offset p (a false IF); null when it runs past the script
  function skipSize(s, p) {
    const n = SKIP_COUNTS[s[p]];
    if (n === undefined) return 1;
    let q = p + 1;
    for (let i = 0; i < n; i++) { const op = decodeOperand(s, q); if (!op) return null; q += op.size; }
    return q - p;
  }
  // operand indices holding code addresses
  function isTargetIndex(opc, i) { return (JUMP_OPCODES.includes(opc) && i === 0) || (TABLE_JUMP_OPCODES.includes(opc) && i >= 2); }
  // code addresses the instruction may transfer to (operands of type 1/2 holding an address)
  function codeTargets(ins) {
    const out = [];
    if (!JUMP_OPCODES.includes(ins.op) && !TABLE_JUMP_OPCODES.includes(ins.op)) return out;
    ins.operands.forEach((op, i) => { if (isTargetIndex(ins.op, i) && (op.type === 1 || op.type === 2)) out.push(op.value); });
    return out;
  }
  const scriptBytes = record => record.subarray(HEADER_SIZE);

  // ---------------------------------------------------------------------------------------------------- disassembler
  // -> {header, entries, items, labels: Map(addr -> Set kinds), datalabels: Set, problems: [string], size}
  // items: ordered, non-overlapping, covering the script: {kind:'code', addr, op, name, operands, size, reach
  // ('flow'|'sweep'), skipMismatch?} or {kind:'data', addr, bytes}.
  function disassemble(record) {
    const s = scriptBytes(record), n = s.length, problems = [], code = new Map(), owner = new Int32Array(n).fill(-1);
    const entries = [], labels = new Map(), work = [];
    const addLabel = (addr, kind) => { if (!labels.has(addr)) labels.set(addr, new Set()); labels.get(addr).add(kind); };
    for (let i = 0; i < 5; i++) work.push(i * 4);
    // entry points: the operands of the five header GOTOs (EclInit, eclmenu.pas:350-359)
    for (let i = 0; i < 5; i++) {
      const ins = decodeInstr(s, i * 4);
      if (ins.error || ins.op !== 1) { problems.push('header instruction ' + (i + 1) + ' is not a GOTO'); entries.push(null); }
      else entries.push(ins.operands[0].value);
    }
    while (work.length) {
      const p = work.pop();
      if (p < 0 || p >= n) { problems.push('flow leaves the script at ' + hex(BASE + p, 4)); continue; }
      if (code.has(p)) continue;
      if (owner[p] >= 0) { problems.push('flow into the middle of the instruction at ' + hex(BASE + owner[p], 4) + ' (at ' + hex(BASE + p, 4) + ')'); continue; }
      const ins = decodeInstr(s, p);
      if (ins.error) { problems.push(hex(BASE + p, 4) + ': ' + ins.error); continue; }
      let clash = -1;
      for (let x = p; x < p + ins.size; x++) if (owner[x] >= 0) { clash = x; break; }
      if (clash >= 0) { problems.push('instruction at ' + hex(BASE + p, 4) + ' overlaps the one at ' + hex(BASE + owner[clash], 4)); continue; }
      ins.reach = 'flow';
      code.set(p, ins);
      for (let x = p; x < p + ins.size; x++) owner[x] = p;
      const nxt = p + ins.size;
      for (const t of codeTargets(ins)) { addLabel(t, ins.op === 0x02 || ins.op === 0x26 ? 'sub' : 'jump'); work.push(t - BASE); }
      if (IF_OPCODES.includes(ins.op) && nxt < n) {
        const sk = skipSize(s, nxt);
        if (sk === null) problems.push(hex(BASE + p, 4) + ': false IF skips past the end');
        else {
          work.push(nxt + sk);
          const nx = decodeInstr(s, nxt);
          if (!nx.error && sk !== nx.size) {
            ins.skipMismatch = sk;
            problems.push(hex(BASE + p, 4) + ': IF before ' + nx.name + ': SkipEclCmd steps ' + sk + ' bytes, the command is ' + nx.size);
          }
        }
      }
      if (!NO_FALLTHROUGH.includes(ins.op)) work.push(nxt);
    }
    entries.forEach((e, i) => { if (e !== null) addLabel(e, 'entry' + (i + 1)); });

    // gaps: decode linearly where a whole run of valid instructions fills the gap exactly (unreached code), else data
    const items = [];
    let p = 0;
    while (p < n) {
      if (code.has(p)) { const c = code.get(p); items.push(Object.assign({}, c, { kind: 'code' })); p += c.size; continue; }
      let g = p;
      while (g < n && owner[g] < 0) g++;
      for (const it of fillGap(s, p, g)) items.push(it);
      p = g;
    }
    // labels for jumps in unreached code that land on an instruction
    const starts = new Set(items.filter(it => it.kind === 'code').map(it => it.addr));
    for (const it of items) if (it.kind === 'code' && it.reach === 'sweep') for (const t of codeTargets(it)) if (starts.has(t)) addLabel(t, 'jump-unreached');
    // data labels: zone-3 addresses used as GBVM operands (tables, script variables, string references)
    const datalabels = new Set();
    for (const it of items) {
      if (it.kind !== 'code') continue;
      const jt = new Set(codeTargets(it));
      for (const op of it.operands) if (VAR_TYPES.includes(op.type) && op.value >= BASE && op.value <= ZONE3_LAST && !jt.has(op.value)) datalabels.add(op.value);
    }
    return { header: record.slice(0, HEADER_SIZE), entries, items, labels, datalabels, problems, size: n };
  }

  // heuristic for unreached bytes: only operand types the VM knows, code targets inside the script
  function plausible(ins) {
    for (const op of ins.operands) if (!(op.type in OPERAND_TYPES)) return false;
    for (const t of codeTargets(ins)) if (!(t >= BASE && t <= ZONE3_LAST)) return false;
    if (JUMP_OPCODES.includes(ins.op) && ins.operands[0].type !== 1) return false;
    return true;
  }
  // items for the uncovered script range [a, b)
  function fillGap(s, a, b) {
    let q = a; const run = [];
    while (q < b) {
      const ins = decodeInstr(s, q);
      if (ins.error || q + ins.size > b || !plausible(ins)) break;
      run.push(ins); q += ins.size;
    }
    if (q === b && run.length && !run.every(i => i.op === 0)) { for (const ins of run) { ins.kind = 'code'; ins.reach = 'sweep'; } return run; }
    return [{ kind: 'data', addr: BASE + a, bytes: s.slice(a, b) }];
  }

  // ---------------------------------------------------------------------------------------------------- editing
  // After operands changed size (edited strings): new addresses for every item, every reference into the script
  // (entry points, jump targets, zone-3 GBVM operands) follows the item it points into. Throws when the script
  // outgrows zone 3 (nothing is changed then). Addresses outside the script are left alone.
  function relayout(dis) {
    const items = dis.items, old = [];   // [old start, old size, new start]
    let a = BASE;
    for (const it of items) {
      const sizeOld = it.kind === 'code' ? it.size : it.bytes.length;
      const sizeNew = it.kind === 'code' ? encodeInstr(it).length : it.bytes.length;
      old.push([it.addr, sizeOld, a]); a += sizeNew;
    }
    if (a - BASE > MAX_SCRIPT) throw new Error('script is ' + (a - BASE) + ' bytes, zone 3 holds ' + MAX_SCRIPT);
    const endOld = old.length ? old[old.length - 1][0] + old[old.length - 1][1] : BASE;
    const remap = addr => {
      if (addr < BASE || addr >= endOld) return addr;
      let lo = 0, hi = old.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (old[mid][0] <= addr) lo = mid; else hi = mid - 1; }
      return old[lo][2] + (addr - old[lo][0]);
    };
    for (const it of items) {
      if (it.kind !== 'code') continue;
      it.operands.forEach((op, i) => {
        if (VAR_TYPES.includes(op.type) || (op.type === 2 && isTargetIndex(it.op, i))) op.value = remap(op.value);
      });
    }
    dis.entries = dis.entries.map(e => e !== null ? remap(e) : null);
    const labels = new Map(); for (const [k, v] of dis.labels) labels.set(remap(k), v); dis.labels = labels;
    dis.datalabels = new Set([...dis.datalabels].map(remap));
    items.forEach((it, i) => { it.addr = old[i][2]; if (it.kind === 'code') it.size = encodeInstr(it).length; });
    dis.size = a - BASE;
    return dis;
  }
  // replaces the text of string operand number index (0-based among the instruction's operands); no transliteration
  // here (call transliterate() on editor input first, as ecl.py's callers do)
  function setText(ins, index, text) {
    const op = ins.operands[index];
    if (op.type !== 0x80) throw new Error('operand ' + index + ' is not a packed string');
    op.codes = textToCodes(text); op.text = codesToText(op.codes);
    return op;
  }
  // bytes of the record from a disassembly (header + items in order)
  function assemble(dis) {
    const parts = [dis.header]; let n = dis.header.length;
    for (const it of dis.items) {
      if (BASE + n - HEADER_SIZE !== it.addr) throw new Error('item at ' + hex(it.addr, 4) + ' does not follow on (' + hex(BASE + n - HEADER_SIZE, 4) + ')');
      const b = it.kind === 'data' ? it.bytes : encodeInstr(it); parts.push(b); n += b.length;
    }
    return concat(parts, n);
  }
  // convenience for the editor: record bytes with string edits applied. edits: [{addr, index, text}] (addr = the
  // instruction's address in the unedited record, index = operand index; text is transliterated). -> Uint8Array
  function applyTexts(record, edits) {
    const dis = disassemble(record), byAddr = new Map();
    for (const it of dis.items) if (it.kind === 'code') byAddr.set(it.addr, it);
    for (const e of edits) {
      const it = byAddr.get(e.addr); if (!it) throw new Error('no instruction at ' + hex(e.addr, 4));
      setText(it, e.index, transliterate(e.text));
    }
    relayout(dis);
    return assemble(dis);
  }

  // ---------------------------------------------------------------------------------------------------- listing
  function labelName(addr, labels) {
    const kinds = labels.get(addr) || new Set();
    const isSub = kinds.has('sub');
    if ([...kinds].some(k => k.startsWith('entry')) || isSub) return (isSub ? 'S_' : 'L_') + hex(addr, 4);
    return 'L_' + hex(addr, 4);
  }
  // -> {kind: 'string'|'address'|'variable'|'number', text, type, value?, target?}
  function operandRow(op, ins, idx, dis) {
    const t = op.type;
    if (t === 0x80) return { kind: 'string', type: t, text: '"' + op.text.replace(/"/g, '\\"') + '"', value: op.text };
    const v = op.value, isTarget = isTargetIndex(ins.op, idx) && (t === 1 || t === 2);
    if (isTarget) return { kind: 'address', type: t, value: v, target: v, text: dis.labels.has(v) ? labelName(v, dis.labels) : fmtPlain(t, v) };
    if (VAR_TYPES.includes(t)) return { kind: 'variable', type: t, value: v, text: fmtPlain(t, v), inScript: dis.datalabels.has(v) };
    return { kind: 'number', type: t, value: v, text: fmtPlain(t, v) };
  }
  function fmtPlain(t, v) {
    if (t === 0) return String(v);
    if (t === 2) return '#' + v;
    if (t === 4) return '##' + v;
    if (t === 1) return '[' + hex(v, 4) + ']';
    if (t === 3) return '[' + hex(v, 4) + '].w';
    if (t === 5) return '[' + hex(v, 4) + '].l';
    if (t === 0x81) return 'S[' + hex(v, 4) + ']';
    return '?' + hex(t, 2) + ':' + hex(v, 2);
  }
  function formatOperand(op, ins, idx, dis) { return operandRow(op, ins, idx, dis).text; }

  const ENTRY_NAMES = ['entry 1 (each turn after the menu choice, before the move)', 'entry 2 (after the move; on look)',
    'entry 3 (read, never run)', 'entry 4 (read, never run)', 'entry 5 (on load)'];
  // structured listing: one row per item ->
  // {itemIndex, addr, kind: 'code'|'data', label (name or null), labelKinds [sorted], dataLabel ('D_xxxx' or null),
  //  name, op, doc, src, operands [operandRow], bytes (Uint8Array, encoded), reach, skipMismatch, endsFlow}
  function listingRows(dis) {
    return dis.items.map((it, i) => {
      const a = it.addr, row = { itemIndex: i, addr: a, kind: it.kind, label: null, labelKinds: [], dataLabel: null };
      if (dis.labels.has(a)) { row.label = labelName(a, dis.labels); row.labelKinds = [...dis.labels.get(a)].sort(); }
      else if (dis.datalabels.has(a)) row.dataLabel = 'D_' + hex(a, 4);
      if (it.kind === 'data') { row.bytes = it.bytes; return row; }
      const info = OPCODES[it.op];
      Object.assign(row, { name: it.name, op: it.op, doc: info.doc, src: info.src, bytes: encodeInstr(it), reach: it.reach,
        skipMismatch: it.skipMismatch || 0, endsFlow: NO_FALLTHROUGH.includes(it.op), operands: it.operands.map((op, k) => operandRow(op, it, k, dis)) });
      return row;
    });
  }
  // text listing, identical to tools/ecl.py listing()
  function listing(dis, rid) {
    const lines = [];
    if (rid !== undefined && rid !== null)
      lines.push('; ECL record ' + rid + ': ' + (dis.size + HEADER_SIZE) + ' bytes, header ' + Array.from(dis.header, b => b.toString(16).padStart(2, '0')).join('') +
        ', loaded at ' + hex(BASE, 4) + '..' + hex(BASE + dis.size - 1, 4));
    dis.entries.forEach((e, i) => lines.push(';   ' + ENTRY_NAMES[i] + ': ' + (e !== null ? 'L_' + hex(e, 4) : '?')));
    for (const pr of dis.problems) lines.push('; !! ' + pr);
    lines.push('');
    for (const r of listingRows(dis)) {
      const a = r.addr;
      if (r.label) lines.push(r.label + ':   ; ' + r.labelKinds.join(', '));
      else if (r.dataLabel) lines.push(r.dataLabel + ':');
      if (r.kind === 'data') {
        for (let k = 0; k < r.bytes.length; k += 16) lines.push(hex(a + k, 4) + '  db ' + Array.from(r.bytes.subarray(k, k + 16), x => hex(x, 2)).join(' '));
        continue;
      }
      const raw = r.bytes, hx = Array.from(raw.subarray(0, 6), x => hex(x, 2)).join(' ') + (raw.length > 6 ? ' ..' : '');
      let mark = r.reach === 'flow' ? '' : '  ; unreached';
      if (r.skipMismatch) mark += '  ; false IF skips ' + r.skipMismatch + ' bytes';
      lines.push(hex(a, 4) + '  ' + hx.padEnd(20) + ' ' + r.name.padEnd(13) + ' ' + r.operands.map(o => o.text).join(', ') + mark);
      if (r.endsFlow) lines.push('');
    }
    return lines.join('\n') + '\n';
  }
  // every packed string: [{addr (instruction), index (operand), itemIndex, name (opcode), text, bytes (packed length), reach}]
  function strings(dis) {
    const out = [];
    dis.items.forEach((it, itemIndex) => {
      if (it.kind !== 'code') return;
      it.operands.forEach((op, index) => {
        if (op.type === 0x80) out.push({ addr: it.addr, index, itemIndex, name: it.name, text: op.text, bytes: Math.floor((op.codes.length * 6 + 7) / 8), reach: it.reach });
      });
    });
    return out;
  }
  // coverage numbers as ecl.py --check prints them
  function coverage(dis) {
    const cov = { flow: 0, sweep: 0, data: 0, strings: 0, instrs: 0, unaligned: [] };
    const starts = new Set(dis.items.filter(it => it.kind === 'code').map(it => it.addr));
    for (const it of dis.items) {
      if (it.kind === 'data') { cov.data += it.bytes.length; continue; }
      cov[it.reach] += it.size; cov.instrs++;
      for (const t of codeTargets(it)) if (!starts.has(t)) cov.unaligned.push(t);
      for (const op of it.operands) if (op.type === 0x80) cov.strings++;
    }
    return cov;
  }

  // ---------------------------------------------------------------------------------------------------- checks
  // problems of a record as the game would load it: [{sev: 'error'|'warn', addr?, msg}]
  function validate(record) {
    const out = [];
    if (!record || record.length < HEADER_SIZE + 20) return [{ sev: 'error', msg: 'record is too short for the header and the five entry GOTOs' }];
    const n = record.length - HEADER_SIZE;
    if (n > MAX_SCRIPT) out.push({ sev: 'error', msg: 'script is ' + n + ' bytes, zone 3 holds ' + MAX_SCRIPT + ' ($8000..$A400)' });
    let dis;
    try { dis = disassemble(record); } catch (e) { return out.concat([{ sev: 'error', msg: 'the script does not decode: ' + e.message }]); }
    for (const pr of dis.problems) out.push({ sev: /SkipEclCmd steps/.test(pr) ? 'warn' : 'error', msg: pr });
    const starts = new Set(dis.items.filter(it => it.kind === 'code').map(it => it.addr));
    for (const it of dis.items) {
      if (it.kind !== 'code') continue;
      for (const t of codeTargets(it)) if (!starts.has(t))
        out.push({ sev: it.reach === 'flow' ? 'error' : 'warn', addr: it.addr, msg: hex(it.addr, 4) + ' ' + it.name + ': jump target ' + hex(t, 4) + ' is not on an instruction start' + (it.reach === 'flow' ? '' : ' (unreached code)') });
      it.operands.forEach((op, i) => {
        if (op.type === 0x80 && op.text.length > 255) out.push({ sev: 'warn', addr: it.addr, msg: hex(it.addr, 4) + ' ' + it.name + ': string ' + (i + 1) + ' has ' + op.text.length + ' characters, the game cuts it at 255' });
      });
    }
    return out;
  }
  // builder check over edited ECL records (E = edit model, E_ = BRE); problems already in the original are skipped
  function check(E, E_) {
    const out = [];
    for (const k of Object.keys(E.edits.rec)) {
      const [file, idS] = k.split('#'), id = +idS;
      if (!/^ECL\d/i.test(file)) continue;
      const base = new Set(validate(E_.baseRecord(E, file, id)).map(p => p.msg));
      for (const p of validate(E_.getRecord(E, file, id))) if (!base.has(p.msg)) out.push(Object.assign({ file, id }, p));
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------------- relocation test
  // what must survive a relayout: per item kind, opcode, operand types, and the item index each in-script reference
  // points into (with the offset inside it). Returned as a JSON string for comparison.
  function shape(dis) {
    const starts = dis.items.map(it => it.addr);
    const where = v => {
      if (v < BASE || v >= BASE + dis.size) return ['abs', v];
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= v) lo = mid; else hi = mid - 1; }
      return ['item', lo, v - starts[lo]];
    };
    return JSON.stringify(dis.items.map(it => {
      if (it.kind === 'data') return ['data', Array.from(it.bytes)];
      return [it.op, it.operands.map(op => op.type === 0x80 ? ['s'] : VAR_TYPES.includes(op.type) ? [op.type, where(op.value)] : [op.type, op.value])];
    }));
  }
  function editForTest(text, j, grow) {
    if (grow && j % 2 === 0) return text + '!';
    return text.length > 1 ? text.slice(0, -1) : text;
  }
  // tools/ecl.py relocation_test: edit every string (+1 / -1 char; all shorter when that does not fit), relayout,
  // re-disassemble and compare shape + texts; restore and get the same bytes. -> {ok, grow, moved}
  function relocationTest(data) {
    let dis, ref, texts, grow, done = false;
    for (grow of [true, false]) {
      dis = disassemble(data); ref = shape(dis); texts = [];
      for (const it of dis.items) if (it.kind === 'code') it.operands.forEach((op, i) => {
        if (op.type === 0x80) { texts.push(op.text); setText(it, i, editForTest(op.text, texts.length - 1, grow)); }
      });
      try { relayout(dis); } catch (e) { continue; }
      done = true; break;
    }
    if (!done) return { ok: false, grow, moved: null };
    const moved = assemble(dis), dis2 = disassemble(moved);
    const got = strings(dis2).map(x => x.text), want = texts.map((t, j) => editForTest(t, j, grow));
    if (JSON.stringify(got) !== JSON.stringify(want) || shape(dis2) !== ref || dis2.problems.length) return { ok: false, grow, moved };
    let k = 0;
    for (const it of dis2.items) if (it.kind === 'code') it.operands.forEach((op, i) => { if (op.type === 0x80) setText(it, i, texts[k++]); });
    relayout(dis2);
    const back = assemble(dis2);
    return { ok: back.length === data.length && back.every((v, i) => v === data[i]), grow, moved };
  }

  // ---------------------------------------------------------------------------------------------------- helpers
  function hex(v, w) { return v.toString(16).toUpperCase().padStart(w, '0'); }
  function concat(parts, n) { const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }

  const api = {
    BASE, HEADER_SIZE, ZONE3_LAST, MAX_SCRIPT, OPCODES, OPCODE_BY_NAME, SKIP_COUNTS, NO_FALLTHROUGH, IF_OPCODES, JUMP_OPCODES,
    TABLE_JUMP_OPCODES, OPERAND_TYPES, GERMAN_TRANSLIT, ENTRY_NAMES,
    operandSize, decodeOperand, encodeOperand, unpack6, pack6, codeToChar, charToCode, codesToText, textToCodes, encodeString,
    transliterate, badChars, decodeInstr, encodeInstr, skipSize, codeTargets, isTargetIndex, scriptBytes, disassemble, plausible,
    fillGap, relayout, setText, assemble, applyTexts, labelName, formatOperand, operandRow, listingRows, listing, strings, coverage,
    validate, check, shape, editForTest, relocationTest, hex,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRECL = api;
})(this);
