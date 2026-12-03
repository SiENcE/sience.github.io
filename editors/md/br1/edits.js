// Edit model: base data (BRD.parse of the user's ROM) + edits (only the changes), undo/redo, project JSON, checks.
// The builder (build.js) turns base + edits into a ROM; the same checks gate it (errors = nothing is written).
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.BRD;
  const F = typeof require !== 'undefined' ? require('./fields.js') : root.BRF;
  const T = typeof require !== 'undefined' ? require('./battle.js') : root.BRT;

  const FORMAT = 'buckrogers-editor-project', VERSION = 1;
  const LOAD_LIMIT = 0x2C00;        // ECL + text of a module are decoded back to back into $FF6AF6..$FF96F6
  const SHOP_REGION = [0x3D96, 0x3DD8], SHOP_MAX = 14;
  // kind -> how it is stored: 'arr' = whole value, 'diff' = {byte offset: value} against the base array
  const KINDS = { items: 'arr', stats: 'arr', avail: 'val', shops: 'arr', xp: 'arr', monsters: 'diff', pregens: 'diff', maps: 'diff', text: 'val', ecl: 'val', insert: 'val', ships: 'arr', words: 'val', combat: 'arr', space: 'arr', battle: 'arr', overland: 'arr', sound: 'arr', instr: 'arr', fx: 'arr', music: 'val' };
  // sound driver instruments: carriers per algorithm (operator 1-4 = 0-3), byte of operator o in a group of 4 (YM slot order)
  const CARRIERS = [[3], [3], [3], [3], [1, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]], OP_SLOT = [0, 2, 1, 3];

  const clone = v => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function create(rom, P) {
    P = P || D.parse(rom);
    const E = { rom, P, edits: emptyEdits(), undoStack: [], redoStack: [], listeners: [], lastKey: null, lastTime: 0 };
    return E;
  }
  function emptyEdits() { const e = {}; for (const k in KINDS) e[k] = {}; return e; }

  // ------------------------------------------------------------------------------------------ base values
  function base(E, kind, key) {
    const P = E.P;
    switch (kind) {
      case 'items': return P.items[key].rec;
      case 'stats': return P.stats[key];
      case 'avail': return P.avail[key];
      case 'shops': return P.shops[key].items;
      case 'xp': return P.xp[key];
      case 'ships': return P.ships[key];
      case 'battle': return P.bfRows[key];
      case 'sound': return key === 'class' ? P.sound.class : undefined;   // $1B9D4: class byte per sound id
      case 'instr': {   // instrument k (0-47) or drum voice dN: the 26 editable record bytes (D.INSTR_OFFSETS)
        const m = /^d([0-3])$/.exec(key), i = Number(key);
        if (m) return P.music.drums[+m[1]].bytes;
        return Number.isInteger(i) && i >= 0 && i < P.music.instruments.length && String(i) === String(key) ? P.music.instruments[i].bytes : undefined;
      }
      case 'music': {   // a song byte that can change in place (songLayout): ROM address (hex) -> byte
        const a = parseInt(key, 16);
        return /^[0-9A-F]{5}$/.test(String(key)) && musicBytes(E).has(a) ? E.rom[a] : undefined;
      }
      case 'fx': {      // effect record (program, key, steps, 0) under the first effect index of its address
        const k = Number(key), a = P.sound.effects[k];
        return Number.isInteger(k) && String(k) === String(key) && a && P.sound.effects.indexOf(a) === k ? P.music.effects[k].bytes : undefined;
      }
      case 'overland': { const o = P.overland.find(x => x.name === key); return o ? o.ranges.flat() : undefined; }   // [last, priority] × 11 / 12
      case 'combat': return P.combat[key];
      case 'space': return D.SPACE_TABLES[key] ? P.space[key] : undefined;
      case 'words': return P.words[key];
      case 'monsters': return P.monsters.recs[key];
      case 'pregens': return P.pregens.recs[key];
      case 'maps': return P.maps.maps[key];
      case 'ecl': return operandBase(E, key);
      case 'insert': { const [m, a] = key.split(':').map(x => parseInt(x, 16)); return E.P.modules[m] && eclRow(E, m, a) ? '' : undefined; }
      case 'text': { const [m, off] = key.split(':'); const s = P.modules[parseInt(m, 16)].strings.find(x => x[0] === parseInt(off, 16)); return s ? s[1] : undefined; }
    }
    throw new Error('unknown kind ' + kind);
  }
  function get(E, kind, key) {
    const b = base(E, kind, key), e = E.edits[kind][key];
    if (e === undefined) return clone(b);
    if (KINDS[kind] === 'diff') { const v = clone(b); for (const o in e) v[o] = e[o]; return v; }
    return clone(e);
  }
  function isEdited(E, kind, key) { return E.edits[kind][key] !== undefined; }

  function snapshot(E) { return JSON.stringify(E.edits); }
  function pushUndo(E, coalesce) {
    const now = Date.now();
    if (coalesce && coalesce === E.lastKey && now - E.lastTime < 1500) { E.lastTime = now; return; }
    E.undoStack.push(snapshot(E)); E.redoStack = [];
    if (E.undoStack.length > 500) E.undoStack.shift();
    E.lastKey = coalesce || null; E.lastTime = now;
  }
  function changed(E) { for (const f of E.listeners) f(); }

  // Set a value (whole value; for 'diff' kinds the full array). coalesce: a key; repeated sets within 1.5 s with the
  // same key form one undo step (typing in a field).
  function set(E, kind, key, value, coalesce) {
    const b = base(E, kind, key);
    let nv;
    if (KINDS[kind] === 'diff') {
      const d = {};
      for (let i = 0; i < b.length; i++) if (value[i] !== b[i]) d[i] = value[i] & 0xFF;
      nv = Object.keys(d).length ? d : undefined;
    } else nv = same(value, b) ? undefined : clone(value);
    if (same(nv, E.edits[kind][key])) return false;
    pushUndo(E, coalesce);
    if (nv === undefined) delete E.edits[kind][key]; else E.edits[kind][key] = nv;
    changed(E);
    return true;
  }
  // Several sets as one undo step: fn(setter) with setter(kind, key, value).
  function batch(E, fn) {
    const before = snapshot(E);
    let any = false;
    const saveListeners = E.listeners; E.listeners = [];
    const saveUndo = E.undoStack.length;
    fn((kind, key, value) => { if (set(E, kind, key, value)) any = true; });
    E.listeners = saveListeners;
    E.undoStack.length = saveUndo;
    if (any) { E.undoStack.push(before); E.redoStack = []; E.lastKey = null; changed(E); }
    return any;
  }
  function undo(E) { if (!E.undoStack.length) return false; E.redoStack.push(snapshot(E)); E.edits = JSON.parse(E.undoStack.pop()); E.lastKey = null; changed(E); return true; }
  function redo(E) { if (!E.redoStack.length) return false; E.undoStack.push(snapshot(E)); E.edits = JSON.parse(E.redoStack.pop()); E.lastKey = null; changed(E); return true; }
  function count(E) { let n = 0; for (const k in E.edits) n += Object.keys(E.edits[k]).length; return n; }
  function reset(E) { if (!count(E)) return; pushUndo(E); E.edits = emptyEdits(); changed(E); }

  // ------------------------------------------------------------------------------------------ project JSON
  function toProject(E) {
    const out = { format: FORMAT, version: VERSION, rom: { crc32: D.hex(D.ROM_CRC, 8) } };
    for (const k in KINDS) if (Object.keys(E.edits[k]).length) out[k] = clone(E.edits[k]);
    return out;
  }
  // allowed values of an 'arr' entry (project loading): unsigned bytes unless the table says otherwise
  function valueRange(kind, key) {
    if (kind === 'xp') return [0, 0xFFFFFFFF];
    if (kind === 'combat' && D.COMBAT_TABLES[key] && D.COMBAT_TABLES[key][2]) return [-128, 127];
    if (kind === 'overland') return [-32768, 65535];          // per pair: u16 last tile, s16 priority (checked by position)
    if (kind === 'space' && D.SPACE_TABLES[key]) { const t = D.SPACE_TABLES[key][2]; return t === 's16' ? [-32768, 32767] : t === 'u16' ? [0, 65535] : [0, 255]; }
    return [0, 255];
  }
  // Loads only well-formed entries; returns { loaded, skipped: [reasons] }. One undo step.
  function loadProject(E, obj) {
    const skipped = [];
    if (!obj || obj.format !== FORMAT) throw new Error('not a ' + FORMAT + ' file');
    if (obj.version > VERSION) skipped.push('project version ' + obj.version + ' is newer than this editor (' + VERSION + ')');
    const ne = emptyEdits();
    let loaded = 0;
    for (const kind in KINDS) {
      const src = obj[kind]; if (!src) continue;
      for (const key in src) {
        let b;
        try { b = base(E, kind, key); } catch (e) { b = undefined; }
        if (b === undefined) { skipped.push(kind + ' ' + key + ': no such entry'); continue; }
        const v = src[key];
        if (KINDS[kind] === 'diff') {
          if (typeof v !== 'object' || Array.isArray(v)) { skipped.push(kind + ' ' + key + ': malformed'); continue; }
          const d = {};
          for (const o in v) if (+o >= 0 && +o < b.length && Number.isInteger(v[o]) && v[o] >= 0 && v[o] < 256) d[o] = v[o]; else skipped.push(kind + ' ' + key + ' byte ' + o + ': malformed');
          if (Object.keys(d).length) { ne[kind][key] = d; loaded++; }
        } else if (kind === 'text') {
          if (typeof v !== 'string') { skipped.push('text ' + key + ': malformed'); continue; }
          ne.text[key] = v; loaded++;
        } else if (kind === 'words') {
          if (typeof v !== 'string') { skipped.push('words ' + key + ': malformed'); continue; }
          ne.words[key] = v; loaded++;
        } else if (kind === 'insert') {
          if (typeof v !== 'string') { skipped.push('insert ' + key + ': malformed'); continue; }
          ne.insert[key] = v; loaded++;
        } else if (kind === 'ecl') {
          if (!Number.isInteger(v)) { skipped.push('ecl ' + key + ': malformed'); continue; }
          ne.ecl[key] = v; loaded++;
        } else if (kind === 'music') {
          if (!Number.isInteger(v) || v < 0 || v > 255) { skipped.push('music ' + key + ': malformed'); continue; }
          ne.music[key] = v; loaded++;
        } else if (kind === 'avail') {
          if (!Number.isInteger(v) || v < 0 || v > 255) { skipped.push('avail ' + key + ': malformed'); continue; }
          ne.avail[key] = v; loaded++;
        } else {
          const [lo, hi] = valueRange(kind, key);
          if (!Array.isArray(v) || !v.every(x => Number.isInteger(x) && x >= lo && x <= hi)) { skipped.push(kind + ' ' + key + ': malformed'); continue; }
          if (kind !== 'shops' && v.length !== b.length) { skipped.push(kind + ' ' + key + ': wrong length'); continue; }
          ne[kind][key] = v.slice(); loaded++;
        }
      }
    }
    pushUndo(E);
    E.edits = ne;
    changed(E);
    return { loaded, skipped };
  }


  // ------------------------------------------------------------------------------------------ script operands
  // Kind 'ecl', key 'MM:AAAA:k' (module, instruction address, operand index) -> value. Only immediate operands
  // (type 0 byte, type 2 word) of reached instructions, written in place: no address moves.
  function eclRow(E, m, addr) {
    const P = E.P, cache = E._rows || (E._rows = {});
    if (!cache[m]) { cache[m] = new Map(); for (const r of P.modules[m].listing) if (r.op !== undefined) cache[m].set(r.addr, r); }
    return cache[m].get(addr);
  }
  function parseEclKey(key) { const [m, a, k] = key.split(':'); return [parseInt(m, 16), parseInt(a, 16), +k]; }
  const eclKey = (m, addr, k) => D.hex(m) + ':' + D.hex(addr, 4) + ':' + k;
  // Can operand k of the instruction at addr be edited? { ok, max, why, role }
  function operandInfo(E, m, addr, k) {
    const r = eclRow(E, m, addr);
    if (!r || !r.ops[k]) return { ok: false, why: 'no such operand' };
    const [t] = r.ops[k], name = r.name;
    if (t !== 0 && t !== 2) return { ok: false, why: 'not an immediate value (memory, address, text or string operand)' };
    if ((D.VAR.has(r.op) || r.op === 0x5C) && k === 1) return { ok: false, why: 'count of a variable-length list (changing it would move code)' };
    if (r.op === 1 || r.op === 2 || ((r.op === 0x25 || r.op === 0x26) && k >= 2)) return { ok: false, why: 'jump target' };
    const max = t === 0 ? 255 : 65535;
    let role = null;
    if (name === 'LOADMONSTER') role = ['monster', 'count', 'unused'][k];   // 3rd value read and ignored ($3544 -> $48E8 overwrites d0)
    else if (name === 'TREASURE') role = k === 0 ? 'credits' : 'item';
    else if (name === 'STORE') role = 'shop';
    else if (name === 'PICTURE') role = 'picture';
    else if (name === 'NEWECL') role = 'module';
    else if (name === 'LOADFILES' && k === 0) role = 'map';
    else if (name === 'LOADPIECES') role = 'wallset';
    else if (name === 'ADDEP') role = k === 1 ? 'xp' : null;
    return { ok: true, max, role, type: t };
  }
  function operandBase(E, key) { const [m, a, k] = parseEclKey(key), r = eclRow(E, m, a); return r && r.ops[k] ? r.ops[k][1] : undefined; }
  // semantic checks of an edited operand value -> error message or null
  function operandProblem(E, key, v) {
    const [m, a, k] = parseEclKey(key), info = operandInfo(E, m, a, k), P = E.P;
    if (!info.ok) return 'operand ' + key + ' cannot be edited: ' + info.why;
    if (!Number.isInteger(v) || v < 0 || v > info.max) return 'operand ' + key + ': value ' + v + ' out of range 0-' + info.max;
    switch (info.role) {
      case 'monster': return P.monsters.ids.includes(v) ? null : 'LOADMONSTER ' + key + ': monster id ' + v + ' is not in the monster file';
      case 'count': return v <= 50 ? null : 'LOADMONSTER ' + key + ': count ' + v + ' (0-50; the original uses up to 25, 0 = template filled at run time)';
      case 'item': return v >= 1 && v < 0x5C ? null : 'TREASURE ' + key + ': item id ' + v + ' does not exist';
      case 'shop': return v < 16 ? null : 'STORE ' + key + ': shop list ' + v + ' does not exist (0-15)';
      case 'module': return P.modules[v] ? null : 'NEWECL ' + key + ': module ' + D.hex(v) + ' does not exist';
      case 'map': return v === 127 || P.maps.ids.includes(v) ? null : 'LOADFILES ' + key + ': map ' + D.hex(v) + ' is not in the map file';
      case 'wallset': return Math.floor(v / 3) < 10 ? null : 'LOADPIECES ' + key + ': wall set ' + v + ' (0-29)';
      case 'picture': return v === 255 || D.pictureById(P, v) ? null : 'picture ' + key + ': id ' + v + ' is not in the picture id lists ($51326 / $51302)';
    }
    return null;
  }


  // ------------------------------------------------------------------------------------------ script insertion
  // Kind 'insert', key 'MM:AAAA' -> code (assembler lines separated by ';' or new lines). Method of the kit's
  // ecl_patch.py (used for the v1.0 courier reward): the whole instructions at AAAA (>= 4 bytes) are replaced by
  // GOTO <new code> (+ EXIT padding); the new code is appended to the module and followed by the displaced
  // instructions and GOTO back. No address moves. Syntax per operand: 5 (byte) | #500 (word) | [9DC1] (memory) |
  // &9E71 (address) | T001A (text offset) | T"NEW TEXT" (adds a string) | S0001 (string var) | L6B40 (jump target).
  class AsmError extends Error {}
  function splitTop(s, sep) {
    const out = []; let cur = '', q = false;
    for (const ch of s) { if (ch === '"') q = !q; if ((sep.includes(ch)) && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur);
    return out.map(x => x.trim()).filter(x => x);
  }
  function asmOperand(tok, textAdd) {
    tok = tok.trim();
    let m = /^T"(.*)"$/.exec(tok);
    if (m) { const off = textAdd(m[1].toUpperCase()); return [0x80, off & 0xFF, off >> 8]; }
    for (const [pre, code] of [['[', 1], ['&', 3], ['#', 2], ['T', 0x80], ['S', 0x81], ['L', 1]]) {
      if (!tok.startsWith(pre)) continue;
      const body = pre === '[' ? tok.slice(1, -1) : tok.slice(1);
      if (pre === '[' && !tok.endsWith(']')) throw new AsmError('missing ] in ' + tok);
      const v = pre === '#' ? parseInt(body, 10) : parseInt(body, 16);
      if (!/^[0-9A-Fa-f]+$/.test(body) || !(v >= 0 && v <= 0xFFFF)) throw new AsmError('bad operand ' + tok);
      return [code, v & 0xFF, v >> 8];
    }
    if (!/^(0x[0-9A-Fa-f]+|\d+)$/.test(tok)) throw new AsmError('bad operand ' + tok);
    const v = Number(tok);
    if (v > 255) throw new AsmError('byte operand out of range (use #n for words): ' + tok);
    return [0, v];
  }
  // one line -> { bytes, op, ops: [[type, value]] }
  function assemble(E, line, textAdd) {
    const m = /^([A-Z][A-Z0-9]*)\s*(.*)$/.exec(line.trim().toUpperCase().replace(/T"([^"]*)"/g, (x) => x));
    if (!m) throw new AsmError('cannot read "' + line + '"');
    const name = m[1], op = E.P.opnames.indexOf(name);
    if (op < 0) throw new AsmError('unknown instruction ' + name);
    // keep the original case inside T"..." (the game prints upper case; we upper-case the whole line anyway)
    const args = splitTop(line.trim().slice(name.length), ',');
    if (D.VAR.has(op)) {
      if (args.length < 2 || Number(args[1]) !== args.length - 2) throw new AsmError(name + ' needs: first operand, count n, then n operands');
    } else if (op === 0x5C) {
      if (args.length < 2 || args.length !== 2 + 4 * Number(args[1])) throw new AsmError('NEWREGION needs: boundary wall, n, then n x (x1, y1, x2, y2)');
    } else if (D.UNSUPPORTED.has(op)) throw new AsmError(name + ' is not implemented in this game (its handler prints "command not supported!")');
    else if (!(op in D.CNT)) throw new AsmError(name + ': operand count unknown (never used in the game)');
    else if (args.length !== D.CNT[op]) throw new AsmError(name + ' takes ' + D.CNT[op] + ' operand(s), got ' + args.length);
    const bytes = [op], ops = [];
    for (const a of args) { const b = asmOperand(a.toUpperCase().startsWith('T"') ? 'T' + a.trim().slice(1) : a.toUpperCase(), textAdd); bytes.push(...b); ops.push([b[0], b[0] === 0 ? b[1] : b[1] | b[2] << 8]); }
    return { bytes, op, ops, name };
  }
  // semantic checks of an assembled instruction (same rules as operand edits)
  function asmProblem(E, ins) {
    const P = E.P, im = k => ins.ops[k] && ins.ops[k][0] === 0 ? ins.ops[k][1] : null;
    if (ins.name === 'LOADMONSTER' && im(0) !== null && !P.monsters.ids.includes(im(0))) return 'LOADMONSTER: monster id ' + im(0) + ' is not in the monster file';
    if (ins.name === 'TREASURE') for (const o of ins.ops.slice(2)) if (o[0] === 0 && (o[1] < 1 || o[1] >= 0x5C)) return 'TREASURE: item id ' + o[1] + ' does not exist';
    if (ins.name === 'STORE' && im(0) !== null && im(0) > 15) return 'STORE: shop list ' + im(0) + ' does not exist';
    if (ins.name === 'NEWECL' && im(0) !== null && !P.modules[im(0)]) return 'NEWECL: module ' + D.hex(im(0)) + ' does not exist';
    return null;
  }
  // Apply the insertions of module m to ecl (array, after operand edits); new strings go through textAdd.
  function applyInsertions(E, m, ecl, textAdd, errors, log) {
    const hx = D.hex(m);
    const keys = Object.keys(E.edits.insert).filter(k => k.startsWith(hx + ':')).sort();
    for (const key of keys) {
      const site = parseInt(key.split(':')[1], 16), p = site - D.ECL_BASE;
      const fail = msg => errors.push({ key: 'insert ' + key, msg: 'insertion at ' + key + ': ' + msg });
      const { seen, labels } = D.eclWalk(Uint8Array.from(ecl));
      if (!seen.has(p)) { fail(D.hex(site, 4) + ' is not the start of a reached script line'); continue; }
      let prevIf = false; for (const [, v] of seen) if (v[2] === p && v[0] >= 0x16 && v[0] <= 0x1B) prevIf = true;
      if (prevIf) { fail('the line before is an IF (it would only skip the GOTO); insert one line earlier'); continue; }
      let q = p; const moved = []; let bad = null;
      while (q - p < 4) {
        if (!seen.has(q)) { bad = 'cannot displace 4 bytes (bytes after ' + D.hex(D.ECL_BASE + q, 4) + ' are not reached code)'; break; }
        const [op, , nq] = seen.get(q);
        if (op >= 0x16 && op <= 0x1B) { bad = 'an IF (' + D.hex(D.ECL_BASE + q, 4) + ') would be displaced; choose another line'; break; }
        if (q !== p && labels.has(q)) { bad = 'jump target ' + D.hex(D.ECL_BASE + q, 4) + ' inside the displaced bytes; choose another line'; break; }
        moved.push(ecl.slice(q, nq)); q = nq;
      }
      if (bad) { fail(bad); continue; }
      const code = [];
      let lines;
      try { lines = splitTop(E.edits.insert[key], ';\n'); if (!lines.length) throw new AsmError('no instructions'); }
      catch (e) { fail(e.message); continue; }
      let ok = true; const seq = [];
      for (const l of lines) {
        try { const ins = assemble(E, l, textAdd); const pr = asmProblem(E, ins); if (pr) throw new AsmError(pr); code.push(...ins.bytes); seq.push([ins.op, ins.ops.length, ins.name]); }
        catch (e) { if (!(e instanceof AsmError)) throw e; fail('"' + l + '": ' + e.message); ok = false; break; }
      }
      if (!ok) continue;
      if (moved.length) { const d = D.eclInstr(Uint8Array.from(moved[0]), 0); seq.push([d[0], d[1].length, E.P.opnames[d[0]]]); }
      for (let i = 0; i + 1 < seq.length && !E.allowIfSkip; i++) {
        const [a] = seq[i], [b, n, name] = seq[i + 1];
        if (a >= 0x16 && a <= 0x1B && E.P.skip[b] !== n) { fail('an IF before ' + name + ': the game skips only ' + E.P.skip[b] + ' of its ' + n + ' operands when the IF is false (table $482E) and runs the rest as code'); ok = false; break; }
      }
      if (!ok) continue;
      const at = ecl.length, back = D.ECL_BASE + q, to = D.ECL_BASE + at;
      for (const b of code) ecl.push(b);
      for (const mv of moved) ecl.push(...mv);
      ecl.push(0x01, 0x01, back & 0xFF, back >> 8, 0, 0);          // GOTO back + 2 padding bytes (the game overwrites a module's last byte)
      ecl.splice(p, q - p, 0x01, 0x01, to & 0xFF, to >> 8, ...new Array(q - p - 4).fill(0));
      log.push({ key, code: code.length, displaced: q - p, at: to });
    }
    if (keys.length) {   // every jump target of the edited module must still land on a line
      const { seen, labels } = D.eclWalk(Uint8Array.from(ecl));
      for (const l of labels) if (!seen.has(l)) errors.push({ key: 'insert ' + hx, msg: 'module ' + hx + ': jump target ' + D.hex(D.ECL_BASE + l, 4) + ' is not on a line after the insertions' });
    }
  }


  // ------------------------------------------------------------------------------------------ word table
  // Kind 'words', key = index -> string. Original layout kept: an edited word is written in place (NUL-padded) when
  // it fits and shares no bytes with another word; otherwise it is appended (the builder moves the table to free
  // space when it outgrows $11DC4-$13267 and patches the 4 lea operands).
  function wordsLayout(E) {
    const rom = E.rom, W = D.A.WORDS, n = E.P.words.length, errors = [], appended = [];
    const offs = []; for (let i = 0; i < n; i++) offs.push(D.u16(rom, W + 2 * i));
    let end = 0; for (let i = 0; i < n; i++) { let e = W + offs[i]; while (rom[e]) e++; end = Math.max(end, e + 1 - W); }
    const out = Array.from(rom.subarray(W, W + end));
    const keys = Object.keys(E.edits.words).map(Number).sort((a, b) => a - b);
    for (const i of keys) {
      const s = E.edits.words[i], o = offs[i], len = E.P.words[i].length;
      if (i === 0 && s !== '') { errors.push({ key: String(i), msg: 'word 0 must stay empty (item names use it for "no word")' }); continue; }
      const bad = [...s].find(ch => { const c = ch.charCodeAt(0); return !(c === 13 || (c >= 32 && c <= 126)); });
      if (bad !== undefined) { errors.push({ key: String(i), msg: 'word ' + i + ': character "' + bad + '" cannot be stored (printable ASCII and \\r only)' }); continue; }
      const shared = offs.some((p, j) => j !== i && ((p > o && p <= o + len) || (p < o && p + E.P.words[j].length >= o)));
      if (s.length <= len && !shared) {
        for (let k = 0; k <= len; k++) out[o + k] = k < s.length ? s.charCodeAt(k) : 0;
      } else {
        const at = out.length;
        for (let k = 0; k < s.length; k++) out.push(s.charCodeAt(k)); out.push(0);
        out[2 * i] = at >> 8; out[2 * i + 1] = at & 0xFF;
        appended.push(i);
      }
    }
    if (out.length > 0xFFFF) errors.push({ key: 'all', msg: 'word table larger than 64 KB' });
    return { bytes: Uint8Array.from(out), errors, appended, fits: W + out.length <= D.A.WORDS_END };
  }

  // ------------------------------------------------------------------------------------------ text layout
  // New text + ECL bytes of a module with its string edits applied. A string that fits its old slot is written in
  // place (rest NUL-padded, offsets unchanged); a longer one is appended to the module and every reached ECL text
  // operand that pointed at the old offset is repointed. Refused when unreached ECL bytes could hold a reference.
  function textLayout(E, m) {
    const mod = E.P.modules[m], hx = D.hex(m);
    const text = Array.from(mod.text), ecl = Array.from(mod.ecl);
    const errors = [], moved = [];
    const keys = Object.keys(E.edits.text).filter(k => k.startsWith(hx + ':'));
    const ekeys = Object.keys(E.edits.ecl).filter(k => k.startsWith(hx + ':'));
    const ikeys = Object.keys(E.edits.insert).filter(k => k.startsWith(hx + ':'));
    if (!keys.length && !ekeys.length && !ikeys.length) return { text: mod.text, ecl: mod.ecl, errors, moved, edited: false, textChanged: false, eclChanged: false };
    const inserted = [];
    if (keys.length && mod.text_bits === null) errors.push({ key: 'text ' + hx, msg: 'text module ' + hx + ' is truncated in the original ROM (no END code); it cannot be rebuilt' });
    const strs = new Map(mod.strings);
    // reached text operands: [ecl byte position of the operand value, value]
    const refs = [];
    for (const r of mod.listing) {
      if (r.data !== undefined) continue;
      let p = r.addr - D.ECL_BASE + 1;
      const ops = r.ops;
      for (const o of ops) { if (o[0] === 0x80) refs.push([p + 1, o[1]]); p += o[0] === 0 ? 2 : 3; }
    }
    const unreached = [];
    for (const r of mod.listing) if (r.data !== undefined) unreached.push([r.addr - D.ECL_BASE, r.data]);
    for (const key of keys.sort()) {
      const off = parseInt(key.split(':')[1], 16), old = strs.get(off), s = E.edits.text[key];
      for (const ch of s) if (ch.charCodeAt(0) > 255 || ch.charCodeAt(0) < 32) { errors.push({ key: 'text ' + key, msg: 'character "' + ch + '" cannot be stored (Latin-1 printable only)' }); break; }
      if (s.length <= old.length) {
        for (let i = 0; i <= old.length; i++) text[off + i] = i < s.length ? s.charCodeAt(i) & 0xFF : 0;
      } else {
        const lo = off & 0xFF, hi = off >> 8;
        const risky = unreached.some(([a, n]) => { for (let i = a; i + 2 < a + n; i++) if (ecl[i] === 0x80 && ecl[i + 1] === lo && ecl[i + 2] === hi) return true; return false; });
        if (risky) { errors.push({ key: 'text ' + key, msg: 'string ' + key + ' may be referenced from unreached script bytes; keep it at most ' + old.length + ' characters' }); continue; }
        const at = text.length;
        for (let i = 0; i < s.length; i++) text.push(s.charCodeAt(i) & 0xFF);
        text.push(0);
        let n = 0;
        for (const [p, v] of refs) if (v === off) { ecl[p] = at & 0xFF; ecl[p + 1] = at >> 8; n++; }
        moved.push({ key, from: off, to: at, refs: n });
      }
    }
    for (const key of ekeys) {          // immediate operands, in place
      const [, a, k] = parseEclKey(key), r = eclRow(E, m, a), v = E.edits.ecl[key];
      const pr = operandProblem(E, key, v);
      if (pr) { errors.push({ key: 'ecl ' + key, msg: pr }); continue; }
      let p = a - D.ECL_BASE + 1;
      for (let i = 0; i < k; i++) p += r.ops[i][0] === 0 ? 2 : 3;
      if (r.ops[k][0] === 0) ecl[p + 1] = v; else { ecl[p + 1] = v & 0xFF; ecl[p + 2] = v >> 8; }
    }
    let added = 0;
    const textAdd = s => {
      if (mod.text_bits === null) throw new AsmError('text module ' + hx + ' cannot take new strings (truncated in the original ROM)');
      for (const ch of s) if (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 255) throw new AsmError('character "' + ch + '" cannot be stored');
      const at = text.length; for (let i = 0; i < s.length; i++) text.push(s.charCodeAt(i) & 0xFF); text.push(0); added++; return at;
    };
    if (ikeys.length) applyInsertions(E, m, ecl, textAdd, errors, inserted);
    if (moved.length || added) text.push(0);   // spare NUL: the decoder may write one byte past the end
    const total = ecl.length + text.length;
    if (total > LOAD_LIMIT) errors.push({ key: 'text ' + hx, msg: 'module ' + hx + ': script + text = ' + total + ' bytes, the load buffer holds ' + LOAD_LIMIT });
    const T = Uint8Array.from(text), Ec = Uint8Array.from(ecl);
    return { text: T, ecl: Ec, errors, moved, inserted, edited: true, textChanged: T.length !== mod.text.length || T.some((b, i) => b !== mod.text[i]),
      eclChanged: Ec.length !== mod.ecl.length || Ec.some((b, i) => b !== mod.ecl[i]) };
  }

  // ------------------------------------------------------------------------------------------ checks
  // Returns [{level: 'error'|'warn', kind, key, msg, original}] - 'original' = the unedited game has it too.
  function check(E, opts) {
    opts = opts || {};
    const out = [];
    const add = (level, kind, key, msg) => out.push({ level, kind, key: String(key), msg });
    const nw = E.P.words.length;
    for (let i = 1; i < 0x5C; i++) {
      const r = get(E, 'items', i);
      if (r[0] < 1 || r[0] > 0x26) add('error', 'items', i, 'item ' + D.hex(i) + ': base id ' + D.hex(r[0]) + ' has no stat record (1-26)');
      for (const k of [1, 2, 3]) if (r[k] >= nw) add('error', 'items', i, 'item ' + D.hex(i) + ': name word ' + r[k] + ' does not exist (0-' + (nw - 1) + ')');
    }
    let shopBytes = 0;
    const seenAddr = new Map();
    for (let k = 0; k < 16; k++) {
      const l = get(E, 'shops', k);
      if (l.length > SHOP_MAX) add('error', 'shops', k, 'shop list ' + k + ': ' + l.length + ' items, the game loads at most ' + SHOP_MAX);
      for (const id of l) if (id < 1 || id >= 0x5C) add('error', 'shops', k, 'shop list ' + k + ': item id ' + D.hex(id) + ' does not exist');
      const sig = l.join(',');
      if (!(k === 0 && sig === get(E, 'shops', 1).join(','))) shopBytes += 1 + l.length;
      seenAddr.set(k, sig);
    }
    const cap = SHOP_REGION[1] - SHOP_REGION[0];
    if (shopBytes > cap) add('error', 'shops', 'all', 'shop lists need ' + shopBytes + ' bytes, the packed region holds ' + cap + ' (remove ' + (shopBytes - cap) + ' items elsewhere)');
    for (const kind of ['monsters', 'pregens']) {
      const n = (kind === 'monsters' ? E.P.monsters : E.P.pregens).recs.length;
      for (let k = 0; k < n; k++) {
        if (!isEdited(E, kind, k) && !opts.all) continue;
        const r = get(E, kind, k), name = F.getField(r, F.fieldByKey.name);
        if (kind === 'pregens' && r.every(x => !x)) continue;      // empty team slot
        if (!name) add('error', kind, k, kind + ' ' + k + ': empty name');
        if (r[46] === 0) add('warn', kind, k, name + ': 0 hit points');
        if (r[23] > 5) add('warn', kind, k, name + ': race ' + r[23] + ' is not a known race (0-5)');
        if (r[24] > 4) add('error', kind, k, name + ': career ' + r[24] + ' does not exist (0-4)');
        for (let s = 0; s < F.GEAR_SLOTS; s++) {
          const id = r[F.GEAR + s * F.GEAR_LEN];
          if (id === 0) break;
          if (id >= 0x5C) add('error', kind, k, name + ': gear slot ' + s + ' holds item id ' + D.hex(id) + ', which does not exist');
        }
      }
    }
    for (let k = 0; k < 4; k++) {
      const l = get(E, 'xp', k);
      for (let j = 1; j < l.length; j++) if (l[j] <= l[j - 1] && l[j - 1] !== 0xFFFFFFFF) { add('warn', 'xp', k, F.CAREER_XP[k] + ': XP for level ' + (j + 2) + ' is not above level ' + (j + 1)); break; }
    }
    if (Object.keys(E.edits.words).length) for (const e of wordsLayout(E).errors) add('error', 'words', e.key, e.msg);
    for (const t in E.edits.combat) {
      const [, , sg] = D.COMBAT_TABLES[t], v = get(E, 'combat', t);
      if (v.some(x => !Number.isInteger(x) || (sg ? x < -128 || x > 127 : x < 0 || x > 255))) add('error', 'combat', t, 'combat table ' + t + ': values must be ' + (sg ? '-128..127' : '0..255'));
      if (t === 'hitdie' && v.some(x => x < 1)) add('error', 'combat', t, 'hit die 0: the random roll divides by it');
    }
    // TREASURE items the game drops (list $3978, handler $392C): warnings; the original's own uses are listed apart
    const drop = new Set(E.P.treasureDrop);
    for (const m in E.P.modules) for (const r of E.P.modules[m].listing) {
      if (r.name !== 'TREASURE') continue;
      for (let k = 2; k < r.ops.length; k++) {
        const key = eclKey(+m, r.addr, k), ev = E.edits.ecl[key], v = ev !== undefined ? ev : r.ops[k][0] === 0 ? r.ops[k][1] : null;
        if (v !== null && drop.has(v)) add('warn', 'ecl', key, 'module ' + D.hex(+m) + ' line ' + D.hex(r.addr, 4) + ': TREASURE item ' + v + ' is in the game\'s drop list $3978; the game discards it');
      }
    }
    for (const key in E.edits.insert) {
      for (const l of splitTop(E.edits.insert[key] || '', ';\n')) {
        let ins; try { ins = assemble(E, l, () => 0); } catch (e) { continue; }
        if (ins.name === 'TREASURE') for (const o of ins.ops.slice(2)) if (o[0] === 0 && drop.has(o[1])) add('warn', 'insert', key, 'insertion at ' + key + ': TREASURE item ' + o[1] + ' is in the game\'s drop list $3978; the game discards it');
      }
    }
    for (const t in E.edits.space) {
      const [lo, hi] = valueRange('space', t), v = get(E, 'space', t);
      if (v.some(x => !Number.isInteger(x) || x < lo || x > hi)) { add('error', 'space', t, 'solar system ' + t + ': values must be ' + lo + '..' + hi); continue; }
      // the ship is kept inside x, y <= $1EC (492, $BB42) around the sun at ($F8, $F8): a body further out than 244 cannot be reached
      if (t === 'radius') v.forEach((r, i) => { if (r < 0 || r > 244) add('error', 'space', t, 'solar system ring ' + i + ': radius ' + r + ' (0..244; further out the ship cannot reach the bodies)'); });
      if (t === 'gravity' || t === 'sun') v.forEach((g, i) => { if (Math.abs(g) > 64) add('warn', 'space', t, (t === 'sun' ? 'sun' : 'ring ' + i) + ': gravity ' + g + ' is far above the original (max 15); the ship may not get away'); });
      if (t === 'scan') v.forEach((w, i) => { if (w >= E.P.words.length) add('error', 'space', t, 'scan panel of body ' + (Math.floor(i / 6) + 1) + ': word ' + w + ' does not exist (0..' + (E.P.words.length - 1) + ')'); });
      if (t === 'encRoll' && (v[0] < 1 || v[0] > 100)) add('warn', 'space', t, 'random space encounters are off: the first d100 (1..100) never equals ' + v[0]);
    }
    // sound table $1B9D4: every class byte must point into its table (music 0..12, sample 0..31, effect 0..43);
    // beyond them the game reads other data as a pointer (code / the next table)
    if (E.edits.sound.class) {
      const v = get(E, 'sound', 'class'), S = D.SND;
      if (!Array.isArray(v) || v.length !== S.n || v.some(x => !Number.isInteger(x) || x < 0 || x > 255)) add('error', 'sound', 'class', 'sound table: ' + S.n + ' bytes 0..255');
      else v.forEach((c, n) => {
        const [kind, k] = D.soundKind(c), max = { music: S.nsongs, sample: S.nsamples, effect: S.neffects }[kind];
        if (max !== undefined && k >= max) add('error', 'sound', 'class', 'sound ' + n + ': ' + kind + ' ' + k + ' does not exist (0..' + (max - 1) + '); the game would read a wrong pointer');
      });
    }
    // instruments ($0392 records, in place): every byte is a valid register value; warnings for silent or useless settings
    for (const k in E.edits.instr) {
      const v = get(E, 'instr', k), name = /^d/.test(k) ? 'drum voice ' + (+k[1] + 1) : 'instrument ' + k;
      if (!Array.isArray(v) || v.length !== 26 || v.some(x => !Number.isInteger(x) || x < 0 || x > 255)) { add('error', 'instr', k, name + ': 26 bytes 0..255'); continue; }
      if (!(v[25] & 0xC0)) add('warn', 'instr', k, name + ': left and right output off ($B4): its notes are silent');
      if (CARRIERS[v[24] & 7].every(o => (v[4 + OP_SLOT[o]] & 0x7F) === 0x7F)) add('warn', 'instr', k, name + ': every carrier at total level 127: its notes are silent');
      if (v.slice(12, 16).some(x => x & 0x80) || (v[25] & 0x37)) add('warn', 'instr', k, name + ': AM / AMS / FMS set: no effect (the driver never switches the LFO on, register $22)');
    }
    // song bytes (in place): note keys 0..127, instruments 0..47 (else the driver reads a pointer beyond $0392); a note on
    // whose note off no longer has the same key is not released there (warning)
    if (Object.keys(E.edits.music).length) {
      const mb = musicBytes(E), songsHit = new Set();
      for (const k in E.edits.music) {
        const a = parseInt(k, 16), v = E.edits.music[k], uses = mb.get(a);
        if (!uses || !Number.isInteger(v) || v < 0 || v > 255) { add('error', 'music', k, 'song byte $' + k + ': not a note key, instrument or delta of a song (or not 0..255)'); continue; }
        for (const u of uses) {
          songsHit.add(u.song);
          if (u.what === 'key' && v > 127) add('error', 'music', k, 'song ' + u.song + ' byte $' + k + ': key ' + v + ' (0..127)');
          if (u.what === 'prog' && v >= E.P.music.instruments.length) add('error', 'music', k, 'song ' + u.song + ' byte $' + k + ': instrument ' + v + ' does not exist (0..' + (E.P.music.instruments.length - 1) + '); the driver would read a pointer beyond its table $0392');
        }
      }
      const rom = E.rom.slice();
      for (const k in E.edits.music) rom[parseInt(k, 16)] = E.edits.music[k] & 0xFF;
      for (const s of songsHit) {
        const baseEv = songLayout(E.rom, E.P.sound.songs[s]).events;
        songLayout(rom, E.P.sound.songs[s]).events.forEach((e, i, ev) => {
          if (e.kind === 'on' && e.pair < 0 && baseEv[i].pair >= 0) add('warn', 'music', musicKey(e.data), 'song ' + s + ' tick ' + e.t + ' channel ' + e.ch + ': the note on (key ' + e.v + ') and its note off (key ' + ev[baseEv[i].pair].v + ') differ: the note is not released there');
        });
      }
    }
    // effect records (in place, same length): program < 48 (else the driver reads a pointer beyond $0392), key 0..127,
    // every step at least 1 tick (0 ends the effect), the last byte 0 (else the driver reads on into the next record)
    for (const k in E.edits.fx) {
      const v = get(E, 'fx', k), b = base(E, 'fx', k);
      if (!b || !Array.isArray(v) || v.length !== b.length || v.some(x => !Number.isInteger(x) || x < 0 || x > 255)) { add('error', 'fx', k, 'effect ' + k + ': ' + (b ? b.length : '?') + ' bytes 0..255'); continue; }
      if (v[0] >= E.P.music.instruments.length) add('error', 'fx', k, 'effect ' + k + ': instrument ' + v[0] + ' does not exist (0..' + (E.P.music.instruments.length - 1) + '); the driver would read a pointer beyond its table $0392');
      if (v[1] > 127) add('error', 'fx', k, 'effect ' + k + ': key ' + v[1] + ' (0..127)');
      for (let i = 2; i < v.length - 1; i += 2) if (v[i] === 0) add('error', 'fx', k, 'effect ' + k + ': step ' + (i / 2) + ' has 0 ticks: the effect would end there');
      if (v[v.length - 1] !== 0) add('error', 'fx', k, 'effect ' + k + ': the record must end with 0 (else the driver reads on into the next record)');
    }
    // overland terrain tables ($CCB6, in place): the walk $CD16 has no end, so the ranges must reach every tile of the
    // picture; ranges that an earlier one hides and classes that no longer occur anywhere are only warnings
    for (const name in E.edits.overland) {
      const o = E.P.overland.find(x => x.name === name), v = get(E, 'overland', name);
      if (!o || !Array.isArray(v) || v.length !== 2 * D.OV_RANGES[name]) { add('error', 'overland', name, name + ' terrain table: ' + D.OV_RANGES[name] + ' pairs (last tile, priority)'); continue; }
      const ranges = []; for (let i = 0; i < v.length; i += 2) ranges.push([v[i], v[i + 1]]);
      if (ranges.some(([l, p]) => !Number.isInteger(l) || !Number.isInteger(p) || l < 0 || l > 0xFFFF || p < -32768 || p > 32767)) { add('error', 'overland', name, name + ' terrain table: last tile 0..65535, priority -32768..32767'); continue; }
      const max = Math.max(...ranges.map(r => r[0]));
      if (max < o.top) add('error', 'overland', name, name + ' terrain table: tiles ' + (max + 1) + '..' + o.top + ' of the picture are in no range; the game ($CD16) would read on past the table (into ' + (name === 'Venus' ? 'the Mars table' : 'the battlefield type lists $2FF6') + ')');
      ranges.forEach(([l], i) => { if (i && ranges.slice(0, i).some(r => r[0] >= l)) add('warn', 'overland', name, name + ' terrain class ' + i + ' (last tile ' + l + ') is never chosen: an earlier range already ends at tile ' + Math.max(...ranges.slice(0, i).map(r => r[0])) + ' or later'); });
      if (max >= o.top) {
        const now = new Set(D.overlandClasses(ranges, D.readPiece(E.rom, o.addr).map).posClass);
        for (const c of new Set(o.posClass)) if (!now.has(c)) add('warn', 'overland', name, name + ' terrain class ' + c + ' no longer occurs at any party position (the script lines testing [97AD] = ' + c + ' cannot run)');
      }
    }
    // battlefield feature rows ($149BA): every tile a row can place must be a frame of the planet's frame list
    for (const k in E.edits.battle) {
      const r = get(E, 'battle', k), row = +k + 1, users = [];
      if (!Array.isArray(r) || r.length !== 11 || r.some(x => !Number.isInteger(x) || x < 0 || x > 255)) { add('error', 'battle', k, 'battlefield row ' + row + ': 11 bytes 0..255'); continue; }
      for (let t = 0; t < 23; t++) if (T.typeList(E.rom, t).some(it => it[0] === 'row' && it[1] === row)) users.push(t);
      if (!users.length) add('warn', 'battle', k, 'battlefield row ' + row + ' is not used by any type');
      if (r[0] === 0) add('warn', 'battle', k, 'battlefield row ' + row + ': chance 0, never placed');
      if (r[6] & 0xC0) add('warn', 'battle', k, 'battlefield row ' + row + ': flag bits 6/7 are not used by the game');
      const tiles = T.rowTiles(r);
      for (const planet of [4, 5]) {
        if (!users.some(t => (t < 11) === (planet === 4))) continue;
        const n = T.frameCount(E.rom, planet), bad = tiles.filter(v => v >= n);
        if (bad.length) add('error', 'battle', k, 'battlefield row ' + row + ' (' + (planet === 4 ? 'Venus' : 'Mars') + ' types ' + users.filter(t => (t < 11) === (planet === 4)).join(', ') + ') can place tile ' + bad.join(', ') + '; the frame list has only ' + n + ' frames (0..' + (n - 1) + '), the game would draw garbage');
      }
    }
    for (let k = 0; k < E.P.ships.length; k++) {
      if (!isEdited(E, 'ships', k)) continue;
      const r = get(E, 'ships', k);
      for (let w = 0; w < F.SHIP_MOUNTS; w++) { const id = r[F.SHIP_MOUNT + 5 * w]; if (id !== 0xFF && id > 7) add('error', 'ships', k, F.SHIP_TYPES[k] + ': weapon mount ' + w + ' holds weapon ' + id + ' (0-7 or 255 = empty)'); }
      if (!((r[0] << 8) | r[1])) add('warn', 'ships', k, F.SHIP_TYPES[k] + ': 0 hull points');
    }
    E.P.maps.ids.forEach((mid, k) => {
      if (!isEdited(E, 'maps', k) && !opts.all) return;
      const m = get(E, 'maps', k), name = 'map ' + D.hex(mid);
      const N = c => m[c] >> 4, Ee = c => m[c] & 15, S = c => m[256 + c] >> 4, W = c => m[256 + c] & 15;
      let open = 0, mism = 0;
      for (let i = 0; i < 16; i++) {
        if (!N(i)) open++; if (!S(240 + i)) open++; if (!W(i * 16)) open++; if (!Ee(i * 16 + 15)) open++;
      }
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const c = y * 16 + x;
        if (x < 15 && Ee(c) !== W(c + 1)) mism++;
        if (y < 15 && S(c) !== N(c + 16)) mism++;
      }
      if (open) add('error', 'maps', k, name + ': ' + open + ' edges of the map border have no wall (the party could walk off the map)');
      if (mism) add('warn', 'maps', k, name + ': ' + mism + ' walls differ between the two cells that share them');
      // event byte: bits 0-5 = the scripts' event id (AND 63), bit 7 = floor frame 1; bit 6 is set in no original map
      // and read by no code ($4220, $B3D4, $58D0): AND 63 drops it, but full-byte compares (COMPARE [9AF9],130 ...) see it
      const b6 = []; for (let c = 0; c < 256; c++) if ((m[512 + c] & 0x40) && !(E.P.maps.maps[k][512 + c] & 0x40)) b6.push((c & 15) + ',' + (c >> 4));
      if (b6.length) add('warn', 'maps', k, name + ': event byte with bit 6 set at ' + b6.slice(0, 6).join(' ') + (b6.length > 6 ? ' …' : '') + ' – the game does not use bit 6; scripts that compare the whole byte will not match');
    });
    const mods = new Set(Object.keys(E.edits.text).concat(Object.keys(E.edits.ecl), Object.keys(E.edits.insert)).map(k => parseInt(k.split(':')[0], 16)));
    for (const m of mods) for (const e of textLayout(E, m).errors) add('error', e.key.startsWith('ecl ') ? 'ecl' : e.key.startsWith('insert ') ? 'insert' : 'text', e.key.replace(/^(text|ecl|insert) /, ''), e.msg);
    return out;
  }
  // Problems of the unedited game, to mark matching messages as 'original'.
  // ------------------------------------------------------------------------------------------ songs (in place)
  // The events of song k with the ROM address of every byte that can change without changing the stream's structure
  // (status bytes stay): the key of a note on / off, the instrument of a program change, the delta after an event.
  // rom: the bytes to read the values from (base or edited); start: the song's address. One pass of the song.
  // event: { t, pos, st, v, ch, kind: 'on' | 'off' | 'prog' | 'loop' | 'end' | 'hang', status (address or -1), data, delta
  // (addresses or -1), d (delta value), pair (index of the note off of a note on / the note on of a note off, or -1) }
  function songLayout(rom, start) {
    const end = D.u32(rom, start - 4), n = end - start, wraps = n % 0x100 === 0;
    const addr = q => start + (wraps ? q % n : q);
    const evs = D.songEvents(rom, start).events.map(([t, pos, st, v]) => {
      const hasStatus = rom[addr(pos)] >= 0x80, dp = pos + (hasStatus ? 1 : 0), hi = st & 0xF0;
      const kind = hi === 0x90 ? 'on' : hi === 0x80 ? 'off' : hi === 0xC0 ? 'prog' : st === 0xFC ? (v === 0x80 ? 'loop' : 'end') : 'hang';
      let deltaPos = -1;
      if (kind === 'on' || kind === 'off' || kind === 'prog') deltaPos = dp + 1;
      else if (kind === 'loop') deltaPos = (Math.floor(dp / 0x100) + 1) * 0x100;
      return { t, pos, st, v, ch: st & 15, kind, status: hasStatus ? addr(pos) : -1, data: kind === 'hang' ? -1 : addr(dp), delta: deltaPos < 0 ? -1 : addr(deltaPos), d: deltaPos < 0 ? 0 : rom[addr(deltaPos)], pair: -1 };
    });
    const open = new Map();
    evs.forEach((e, i) => {
      const key = e.ch << 8 | e.v;
      if (e.kind === 'on') open.set(key, i);
      else if (e.kind === 'off' && open.has(key)) { const j = open.get(key); evs[j].pair = i; e.pair = j; open.delete(key); }
      else if (e.kind === 'loop' || e.kind === 'end') open.clear();
    });
    return { start, end, wraps, events: evs };
  }
  // address -> [{ song, i, what: 'key' | 'prog' | 'delta' }] for all songs (songs that share an address are listed once)
  function musicBytes(E) {
    if (E._musicBytes) return E._musicBytes;
    const m = new Map(), seen = new Set();
    E.P.sound.songs.forEach((a, k) => {
      if (seen.has(a)) return; seen.add(a);
      songLayout(E.rom, a).events.forEach((e, i) => {
        const add = (ad, what) => { if (ad < 0) return; if (!m.has(ad)) m.set(ad, []); m.get(ad).push({ song: k, i, what }); };
        if (e.kind === 'on' || e.kind === 'off') add(e.data, 'key');
        if (e.kind === 'prog') add(e.data, 'prog');
        add(e.delta, 'delta');
      });
    });
    return (E._musicBytes = m);
  }
  const musicKey = a => a.toString(16).toUpperCase().padStart(5, '0');

  function originalQuirks(E) {
    if (E._quirks) return E._quirks;
    const save = E.edits; E.edits = emptyEdits();
    const q = check(E, { all: true });
    E.edits = save;
    q.push({ level: 'warn', kind: 'text', key: '61', msg: 'text module 61 has no END code: its last string is cut ("A F...") and the game decodes garbage after it' });
    q.push({ level: 'warn', kind: 'text', key: '61', msg: 'module 61: 6 messages (script $7436-$745D) point past the cut end of its text and print garbage in the game' });
    // scripts using an opcode the game does not implement ($4022: "command not supported!", then ILLEGAL = the game stops)
    for (const m in E.P.modules) for (const r of E.P.modules[m].listing) if (r.op !== undefined && D.UNSUPPORTED.has(r.op))
      q.push({ level: 'warn', kind: 'ecl', key: D.hex(+m) + ':' + D.hex(r.addr, 4), msg: 'module ' + D.hex(+m) + ' line ' + D.hex(r.addr, 4) + ': ' + r.name + ' is not implemented in this game; reaching it stops the game ("command not supported!")' });
    for (const [m, a, name, t, n] of E.P.ifskip) q.push({ level: 'warn', kind: 'ecl', key: D.hex(m) + ':' + D.hex(a, 4), msg: 'module ' + D.hex(m) + ' line ' + D.hex(a, 4) + ': a false IF skips only ' + t + ' of the ' + n + ' operands of the next ' + name + ' (skip table $482E); the rest runs as code (here: EXIT, so the lines after it never run)' });
    // battlefields (code, tools/battlefield.py; FORMATS.md "Battlefields")
    q.push({ level: 'warn', kind: 'battle', key: 'q', msg: 'battlefields: the door posts of indoor fights (cells $6A-$6D) read their terrain flags past the end of the table $3297 (104 bytes), from the bytes 00 48 E7 3F at $32FF (code): passable / blocks the line of fire / impassable + cover / impassable' });
    q.push({ level: 'warn', kind: 'battle', key: 'q', msg: 'battlefields: the overland generator passes #$81 to the random number routine at $14B42, which sign-extends it (divisor 65409 instead of 129): about half of the stamps do not land on the intended circle (horizontal streaks)' });
    q.push({ level: 'warn', kind: 'battle', key: 'q', msg: 'battlefields: Mars tile $18 counts as free ground ($14C2C), so the ash discs of row 14 can be overwritten by later stamps' });
    q.push({ level: 'warn', kind: 'battle', key: 'q', msg: 'battlefields: the indoor frames 102 / 103 of wall-set groups 0 and 6 show one art word mirrored ($15686 merges tiles by number and ignores the flip bit of frame 6)' });
    // sound driver (FORMATS.md "Sound"): effects are taken only by the music loop $0922
    const ends = E.P.music.songs.map((s, k) => s.end === 'end' ? k : -1).filter(k => k >= 0);
    if (ends.length) q.push({ level: 'warn', kind: 'sound', key: 'music', msg: 'sound: songs ' + ends.join(', ') + ' end ($FC) instead of looping; afterwards the Z80 driver waits in its main loop and takes no effects (only the music loop $0922 reads [$0C]): an effect played then is not heard (it waits, and the next song start reloads the driver and clears the 68000 queue $D8F4)' });
    E._quirks = q;
    return q;
  }
  // check() + the original game's quirks; the quirks check() does not find itself are added (all listed apart)
  function problems(E) {
    const quirks = originalQuirks(E), orig = new Set(quirks.map(p => p.msg));
    const out = check(E, { all: true }).map(p => Object.assign(p, { original: orig.has(p.msg) }));
    const seen = new Set(out.map(p => p.msg));
    for (const p of quirks) if (!seen.has(p.msg)) out.push(Object.assign({}, p, { original: true }));
    return out;
  }

  const api = { wordsLayout, assemble, applyInsertions, operandInfo, operandProblem, eclKey, parseEclKey, eclRow, blocking: E => problems(E).filter(p => p.level === 'error' && !p.original), FORMAT, VERSION, KINDS, LOAD_LIMIT, SHOP_REGION, SHOP_MAX, create, base, get, set, batch, isEdited, undo, redo, count, reset,
    toProject, loadProject, textLayout, check, problems, originalQuirks, songLayout, musicBytes, musicKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRE = api;
})(typeof self !== 'undefined' ? self : this);
