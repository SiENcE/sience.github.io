// ROM data of Shadowrun (Sega Genesis / Mega Drive): identification, checksum, strings, word wrap, conversation
// nodes and the string catalogue. Port of tools/srdata.py (python -I tools/gen_ref.py && node tools/test_data.js
// proves JS == Python). Formats: docs/formats/FORMATS.md. No game data in here: everything is read from the ROM.
(function (root) {
  'use strict';

  const ROM_SIZE = 0x200000;
  const ROMS = { 0xFBB92909: 'USA', 0xD32199F7: 'Japan' };   // the two differ in 12 header bytes only
  const SERIAL = 'GM MK-1352 -00';
  const A = {
    CODE_START: 0x200, CODE_END: 0x60000,   // code and its tables (references to strings / nodes are searched here)
    DATA: 0x5C000,                          // strings and conversation nodes live above this
    FONT_TABLE: 0xC1320,                    // u16 name-table word per glyph (printers $C0DA / $C168)
    ACTIONS: 0x12CCB4,                      // u32 handler per conversation action code
    HEADLESS_FLAG: 0xFFF10C,
    HEADER_SUM: 0x18E,
  };
  const N_ACTIONS = 0xFA, END_CODE = 0xFA;
  const FREE_END = [0x1FFE36, 0x200000];    // $FF padding at the end of the ROM
  const NPC_WIDTH = 27, NPC_LINES = 15, CHOICE_WIDTH = 34, CHOICE_ROWS = 3;

  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
  const u16 = (d, a) => d[a] << 8 | d[a + 1];
  const u32 = (d, a) => ((d[a] << 24) | (d[a + 1] << 16) | (d[a + 2] << 8) | d[a + 3]) >>> 0;
  function w32(d, a, v) { d[a] = v >>> 24; d[a + 1] = (v >>> 16) & 255; d[a + 2] = (v >>> 8) & 255; d[a + 3] = v & 255; }

  const CRC_T = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(d) { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC_T[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function headerChecksum(d) { let s = 0; for (let i = 0x200; i < d.length - 1; i += 2) s = (s + ((d[i] << 8) | d[i + 1])) & 0xFFFF; return s; }

  const latin1 = b => { let s = ''; for (const c of b) s += String.fromCharCode(c); return s; };

  // buf: ArrayBuffer or Uint8Array -> { ok, rom, crc, region, problems }
  function identify(buf) {
    const rom = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (rom.length !== ROM_SIZE) return { ok: false, rom, crc: null, region: null, problems: ['size is ' + rom.length + ' bytes, expected ' + ROM_SIZE] };
    const problems = [], crc = crc32(rom);
    if (latin1(rom.subarray(0x180, 0x18E)) !== SERIAL) problems.push('header serial is not ' + SERIAL);
    if (!ROMS[crc]) problems.push('CRC32 ' + hex(crc, 8) + ' is not a known unmodified dump (' + Object.keys(ROMS).map(k => hex(+k, 8) + ' ' + ROMS[k]).join(', ') + ')');
    return { ok: !problems.length, rom, crc, region: ROMS[crc] || null, problems };
  }

  // ------------------------------------------------------------------------------------------ strings
  // Length including the terminator, or null. $20-$7E text, $80-$BF new line, $C0-$FF end.
  function stringLen(d, a, limit) {
    if (!(a >= 0x200 && a < d.length)) return null;
    const end = Math.min(a + (limit || 900), d.length);
    for (let i = a; i < end; i++) {
      const c = d[i];
      if (c >= 0xC0) return i + 1 - a;
      if (c < 0x20 || c === 0x7F) return null;
    }
    return null;
  }
  const body = (d, a) => d.subarray(a, a + stringLen(d, a) - 1);
  // string bytes -> editor text ('$' is the yen glyph of the game's font)
  function decode(b) {
    let s = '';
    for (const c of b) s += c === 0x80 ? '\n' : c > 0x80 ? '{' + hex(c) + '}' : c === 0x24 ? '¥' : String.fromCharCode(c);
    return s;
  }
  // editor text -> { bytes, bad: [characters without a byte] }
  function encode(s) {
    const out = [], bad = [];
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\n') { out.push(0x80); continue; }
      if (ch === '¥' || ch === '$') { out.push(0x24); continue; }
      if (ch === '{') {
        const m = /^\{([0-9A-Fa-f]{2})\}/.exec(s.slice(i, i + 4));
        if (m) { const v = parseInt(m[1], 16); if (v >= 0x81 && v <= 0xBF) { out.push(v); i += 3; continue; } }
      }
      const c = ch.charCodeAt(0);
      if (c >= 0x20 && c <= 0x7E) out.push(c); else bad.push(ch);
    }
    return { bytes: Uint8Array.from(out), bad };
  }

  // The word wrap of $C134 + $C168 for the string bytes b (without terminator) in a box of `width`:
  // the printed lines (arrays of bytes), or null when a word does not fit (the game would run wild).
  function wrap(b, width) {
    const buf = [];
    for (const c of b) buf.push(c < 0x80 ? c : 0x80);
    buf.push(0x20, 0xFF);
    const lines = [];
    let i = 0;
    for (;;) {
      let j = i, n = 0, cut = 0;
      for (;;) {
        const c = buf[j]; j++; n++;
        if (c >= 0x80) break;
        if (c !== 0x20) continue;
        if (width > n) { cut = n; continue; }
        break;
      }
      if (!(width < n)) cut = n;
      if (cut === 0) return null;
      const seg = buf.slice(i, i + cut); i += cut;
      lines.push(seg.filter(c => c < 0x80));
      if (seg[seg.length - 1] === 0xFF) {
        if (!lines[lines.length - 1].length) lines.pop();
        return lines;
      }
    }
  }

  // ------------------------------------------------------------------------------------------ code refs
  // Map target -> [operand addresses] of lea abs.l,An / move.l #imm,<ea> / pea abs.l in the code area.
  function codeRefs(d) {
    const refs = new Map();
    for (let a = A.CODE_START; a < A.CODE_END; a += 2) {
      const op = u16(d, a);
      if ((op & 0xF1FF) === 0x41F9 || (op & 0xF03F) === 0x203C || op === 0x4879) {
        const v = u32(d, a + 2);
        if (v >= A.DATA && v < d.length) { if (!refs.has(v)) refs.set(v, []); refs.get(v).push(a + 2); }
      }
    }
    return refs;
  }
  const loadsAddress = (d, site) => { const op = u16(d, site - 2) & 0xF1FF; return op === 0x41F9 || op === 0x207C; };

  // ------------------------------------------------------------------------------------------ nodes
  const isRam = v => v >= 0xFF0000 && v <= 0xFFFFFF;
  const textAt = (d, v) => isRam(v) || stringLen(d, v) !== null;
  // Conversation node ($1F3C4) or null; see srdata.node_at.
  function nodeAt(d, a, headless) {
    if (a & 1 || !(a >= A.DATA && a < d.length - 28)) return null;
    let p = a, text = null;
    if (!headless) {
      text = u32(d, a);
      if (!textAt(d, text)) return null;
      if (u32(d, a + 4) >= 0x80000000) return { addr: a, size: 8, text, choices: [], next: [], headless: false };
      p += 4;
    }
    const first = u32(d, p);
    if (!textAt(d, first)) return null;
    const b = u32(d, p + 4);
    let choices, size;
    if (b === 0) { choices = [first]; size = 16; } else {
      if (!textAt(d, b)) return null;
      const c = u32(d, p + 8);
      if (c && !textAt(d, c)) return null;
      if (c) { choices = [first, b, c]; size = 24; } else { choices = [first, b]; size = 20; }
    }
    const next = choices.map((_, k) => u32(d, p + 12 + 4 * k));
    for (const v of next) if (v >= END_CODE && !(v >= A.DATA && v < d.length && !(v & 1))) return null;
    return { addr: a, size: size + p - a, text, choices, next, headless: !!headless };
  }
  // ROM string pointers of a node as [field, address]: field 0 = text, 1-3 = choices A-C
  function nodeStrings(n) {
    const out = n.text === null ? [] : [[0, n.text]];
    n.choices.forEach((c, k) => out.push([k + 1, c]));
    return out.filter(([, v]) => !isRam(v));
  }
  const fieldSite = (n, f) => n.addr + 4 * (n.headless ? f - 1 : f);
  // ROM address of the "next" pointer of choice k
  const nextSite = (n, k) => n.addr + (n.headless ? 12 : 16) + 4 * k;

  function headlessRoots(d, refs) {
    const flags = [];
    for (let a = A.CODE_START; a < A.CODE_END; a += 2) if (u16(d, a) === 0x13FC && d[a + 3] && u32(d, a + 4) === A.HEADLESS_FLAG) flags.push(a);
    const out = [];
    for (const [v, sites] of refs)
      if (sites.some(s => loadsAddress(d, s) && flags.some(f => f - s >= -0x30 && f - s <= 0x30)))
        if (nodeAt(d, v, true) && !nodeAt(d, v)) out.push(v);
    return out;
  }

  const sorted = it => [...it].sort((x, y) => x - y);

  function findNodes(d, refs) {
    const nodes = new Map(), inside = new Set();
    function walk(rootAddr, headless) {
      const todo = [[rootAddr, !!headless]];
      while (todo.length) {
        const [a, hl] = todo.pop();
        if (nodes.has(a)) continue;
        const n = nodeAt(d, a, hl);
        if (!n) continue;
        nodes.set(a, n);
        for (let x = a; x < a + n.size; x++) inside.add(x);
        for (const v of n.next) if (v >= END_CODE) todo.push([v, false]);
      }
    }
    // every "next" of a real node is an action code or another node (string tables can look like nodes)
    function prune() {
      for (;;) {
        const dead = [...nodes.values()].filter(n => n.next.some(v => v >= END_CODE && !nodes.has(v)));
        if (!dead.length) break;
        for (const n of dead) nodes.delete(n.addr);
      }
      inside.clear();
      for (const n of nodes.values()) for (let x = n.addr; x < n.addr + n.size; x++) inside.add(x);
    }
    const roots = new Set();
    for (const [v, sites] of refs) if (sites.some(s => loadsAddress(d, s)) && nodeAt(d, v)) roots.add(v);
    for (const r of sorted(roots)) walk(r);
    const hroots = headlessRoots(d, refs);
    for (const r of sorted(hroots)) walk(r, true);
    for (const r of hroots) roots.add(r);
    prune();
    // a run of 5 or more longwords that all point to strings is a string table, not a node
    const memo = new Map();
    const pointsToString = a => {
      let r = memo.get(a);
      if (r === undefined) { const v = u32(d, a); r = v >= A.DATA && v < d.length && d[v - 1] >= 0xC0 && (stringLen(d, v) || 0) > 3; memo.set(a, r); }
      return r;
    };
    const tabled = new Set();
    for (let a = A.DATA; a < d.length - 3;) {
      let b = a;
      while (b < d.length - 3 && pointsToString(b)) b += 4;
      if (b - a >= 20) { for (let x = a; x < b; x++) tabled.add(x); a = b; } else a += 2;
    }
    const pointed = new Set();
    for (let a = 0x200; a < d.length - 3; a += 2) { const v = u32(d, a); if (v >= A.DATA && v < d.length && !(v & 1)) pointed.add(v); }
    for (let it = 0; it < 8; it++) {
      const before = nodes.size;
      const known = new Set();
      for (const n of nodes.values()) for (const [, t] of nodeStrings(n)) known.add(t);
      const strict = a => {
        const n = nodeAt(d, a);
        if (!n || tabled.has(a)) return false;
        const st = nodeStrings(n);
        return st.length > 0 && st.every(([, t]) => t >= A.DATA && (d[t - 1] >= 0xC0 || known.has(t)) && stringLen(d, t) > 3);
      };
      const cand = new Set(pointed);
      for (let a = A.DATA; a < d.length - 3; a += 2) if (known.has(u32(d, a))) { cand.add(a); cand.add(a - 4); cand.add(a - 8); cand.add(a - 12); }
      for (const [a, n] of nodes) cand.add(a + n.size);
      for (const c of sorted(cand)) {
        if (nodes.has(c) || inside.has(c) || !strict(c)) continue;
        const size = nodeAt(d, c).size;
        let free = true;
        for (let x = c; x < c + size; x++) if (inside.has(x)) { free = false; break; }
        if (free) walk(c);
      }
      if (nodes.size === before) break;
    }
    prune();
    return { nodes, roots: new Set([...roots].filter(r => nodes.has(r))) };
  }

  // ------------------------------------------------------------------------------------------ catalogue
  function plausible(d, a) {
    const n = stringLen(d, a);
    if (n === null || n < 3 || d[a + n - 1] !== 0xFF) return false;
    let letters = 0;
    for (let i = a; i < a + n - 1; i++) { const c = d[i]; if ((c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || (c >= 0x30 && c <= 0x39) || c === 0x20) letters++; }
    return letters * 10 >= (n - 1) * 7;
  }

  // ------------------------------------------------------------------------------------------ actions
  const NUYEN = 0xFFFBFE;                           // long: the party's money (verified in the game)
  const KARMA = [0xFF018D, 0xFF028D, 0xFF038D];
  const FLAG_AREAS = [[0xFFFC12, 0xFFFC40], [0xFF018F, 0xFF0190]];
  // routines the handlers use -> [effect, register holding its argument or null, fixed argument or null]
  const ROUTINES = {
    0x021A4E: ['payfn', 'd1', null], 0x059C34: ['karma', 'd0', null], 0x02196C: ['plot', null, null],
    0x000DBA: ['dice', 'd4', null], 0x000D3A: ['random', 'd1', null], 0x01E1FC: ['enemies', 'a6', null],
    0x01F292: ['scene', 'a5', null], 0x0136DE: ['travel', 'd0', null], 0x002A94: ['travel', null, 9],
    0x002AFA: ['travel', null, 3], 0x0530DE: ['sound', 'd0', null], 0x01E04A: ['alarm', null, null],
    0x022874: ['slot', null, null], 0x01E69C: ['newrun', null, null], 0x01E68C: ['droprun', null, null],
    0x023750: ['teamstat', null, null], 0x024252: ['teamstat', null, null],
    0x05D130: ['story', null, 3], 0x05D172: ['story', null, 3],    // story milestones: cutscene + 3 karma
  };
  const DRAWING = [0x00C0DA, 0x00C134, 0x00C216, 0x003404, 0x01098E, 0x01F5A8];   // routines that only draw
  const disassembler = () => (typeof require !== 'undefined' ? require('./m68k.js') : root.SRM);

  function splitOps(text) {
    const out = [];
    let depth = 0, cur = '';
    for (const ch of text) {
      depth += (ch === '(') - (ch === ')');
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  // address of an absolute operand ($1234.w / $12345678.l / $1234(pc)), else null
  function opAbs(o) {
    const m = /^\$([0-9a-f]+)(\.w|\.l|\(pc\))$/.exec(o);
    if (!m) return null;
    let v = parseInt(m[1], 16);
    if (m[2] === '.w' && v & 0x8000) v += 0xFF0000;
    return v % 0x1000000;
  }
  const opImm = o => o.startsWith('#$') ? parseInt(o.slice(2), 16) : o.startsWith('#-$') ? -parseInt(o.slice(3), 16) : null;
  const inFlags = a => FLAG_AREAS.some(([x, y]) => a >= x && a < y);
  const isReg = o => /^[da][0-7]$/.test(o);

  // What a conversation action handler can do, read from its code (see srdata.action_effects): sorted [kind, a, b].
  function actionEffects(d, handler, nodes) {
    const M = disassembler(), out = new Map(), todo = [[handler, {}]], seen = new Set();
    const add = (k, a, b) => { const e = [k, a, b]; out.set(JSON.stringify(e), e); };
    const NONE = [null];
    function flag(kind, v, size, bit) {
      if (bit === null) { if (inFlags(v)) add(kind, v, null); return; }
      const n = ((bit % (8 * size)) + 8 * size) % (8 * size), a = v + size - 1 - (n >> 3);
      if (inFlags(a)) add(kind, a, n % 8);
    }
    function routine(target, reg) {
      const [kind, arg, fixed] = ROUTINES[target];
      const v = (arg !== null && reg[arg]) || NONE;
      const value = arg === null ? fixed : v[0] === 'imm' ? v[1] : null;
      if (kind === 'payfn') add('pay', value, v[0] === 'var' ? v[1] : null);
      else if (kind === 'plot') {
        const bit = reg.plot ? reg.plot[1] : null;
        if (bit === null) add('plot', null, null); else flag('set', 0xFFFC1E, 4, bit);
      }
      else if (kind === 'story') { add('karma', fixed, null); add('cutscene', null, null); }
      else add(kind, value, null);
    }
    while (todo.length && seen.size < 600) {
      let [a, reg] = todo.pop();
      while (!seen.has(a) && a >= 0x200 && a < A.CODE_END && seen.size < 600) {
        seen.add(a);
        const [ln, mn, ops, info] = M.dis(d, a), o = splitOps(ops), kind = info.kind, target = info.target;
        if (kind === 'ret' || kind === 'bad') break;
        if (kind === 'call' || kind === 'jump' || kind === 'branch') {
          const leaves = kind === 'jump' || mn.startsWith('bra');
          if (target !== null && ROUTINES[target]) {
            routine(target, reg);
            if (leaves) break;
            if (kind === 'call') { delete reg.d0; delete reg.d1; }
          } else if (kind === 'call') {
            if (target !== null && !DRAWING.includes(target)) add('call', target, null);
            delete reg.d0; delete reg.d1;
          } else if (target === null) {
            if (leaves) break;
          } else if (leaves) {
            a = target;
            continue;
          } else todo.push([target, Object.assign({}, reg)]);
          a += ln;
          continue;
        }
        const parts = mn.split('.'), base = parts[0], size = { b: 1, w: 2, l: 4 }[parts[parts.length - 1]] || 2;
        let src = o.length ? o[0] : '', dst = o.length ? o[o.length - 1] : '';
        let sa = opAbs(src), da = opAbs(dst), si = opImm(src), sreg = reg[src] || NONE;
        if (si === null && sreg[0] === 'imm') si = sreg[1];
        if (['lea', 'movea', 'move', 'moveq'].includes(base)) {
          const value = base === 'lea' ? sa : opImm(src);
          if (value !== null && nodes.has(value)) add('node', value, null);
        }
        const isAddSub = ['add', 'addi', 'addq', 'sub', 'subi', 'subq'].includes(base), money = base.startsWith('add') ? 'gain' : 'pay';
        const isMove = ['move', 'moveq', 'movea', 'lea', 'clr'].includes(base);
        if (['btst', 'bset', 'bclr', 'bchg'].includes(base)) {
          const what = { btst: 'test', bset: 'set', bclr: 'clear', bchg: 'set' }[base];
          if (da !== null) flag(what, da, 1, si);
          else { const v = reg[dst] || NONE; if (v[0] === 'var') flag(what, v[1], v[2], si); }
        } else if (['cmp', 'cmpi', 'cmpa'].includes(base) && (sa === NUYEN || da === NUYEN)) {
          const other = da === NUYEN ? src : dst, v = reg[other] || NONE, n = opImm(other);
          add('need', n !== null ? n : v[0] === 'imm' ? v[1] : null, v[0] === 'var' ? v[1] : null);
        } else if (isAddSub && isReg(dst) && reg[dst] && reg[dst][0] === 'var' && reg[dst][1] === NUYEN) {
          // the money is changed in a register and stored back later
          add(money, si, sreg[0] === 'var' ? sreg[1] : null);
        } else if (isAddSub && da !== null) {
          if (da === NUYEN) add(money, si, sreg[0] === 'var' ? sreg[1] : null);
          else if (KARMA.includes(da) && base.startsWith('add')) add('karma', si, null);
          else if (da >= 0xFF0000) add('write', da, null);
        } else if (isMove) {
          if (base === 'clr') { si = 0; sa = null; sreg = NONE; dst = src; da = opAbs(src); }
          if (isReg(dst)) {
            if (base === 'lea') reg[dst] = sa !== null ? ['imm', sa] : NONE;
            else if (si !== null) reg[dst] = ['imm', si];
            else if (sa !== null && sa >= 0xFF0000) reg[dst] = ['var', sa, size];
            else reg[dst] = sreg;
          } else if (da !== null && da >= 0xFF0000) {
            if (da === 0xFFDD64) reg.plot = ['imm', si];       // the bit number for the run flag routine
            else if (!(sreg[0] === 'var' && sreg[1] === da)) {  // a changed variable written back is no new effect
              if (da === NUYEN) add('gain', null, null);        // any other value stored into the money
              else add('write', da, si);
            }
          }
        } else if (!['cmp', 'cmpi', 'cmpa', 'tst'].includes(base)) {
          if (isReg(dst)) delete reg[dst];
          else if (da !== null && da >= 0xFF0000) add('write', da, null);
        }
        a += ln;
      }
    }
    const n = v => v === null ? -2 : v;
    return [...out.values()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : n(x[1]) - n(y[1]) || n(x[2]) - n(y[2])));
  }

  // { nodes: Map, roots: [], strings: Map addr -> {addr, len, refs [[site, kind]], unknown, inner, shared, chained,
  //   movable}, order: [addr], actions: [{handler, nodes}] }
  function catalogue(d) {
    const refs = codeRefs(d);
    const { nodes, roots } = findNodes(d, refs);
    const strings = new Map();
    function add(a, site, kind) {
      let s = strings.get(a);
      if (!s) { s = { addr: a, len: stringLen(d, a), refs: [] }; strings.set(a, s); }
      if (site !== undefined && !s.refs.some(r => r[0] === site && r[1] === kind)) s.refs.push([site, kind]);
    }
    const nodeBytes = new Set();
    for (const a of sorted(nodes.keys())) {
      const n = nodes.get(a);
      for (let x = a; x < a + n.size; x++) nodeBytes.add(x);
      for (const [f, t] of nodeStrings(n)) add(t, fieldSite(n, f), 'node');
    }
    // strings loaded by the code
    for (const v of sorted(refs.keys())) {
      if (nodeBytes.has(v)) continue;
      if (strings.has(v) || (plausible(d, v) && d[v - 1] >= 0xC0)) for (const s of refs.get(v)) add(v, s, 'code');
    }
    // string tables: 3 or more consecutive longwords pointing to string starts, most of them text-like
    // a string start: after a terminator, or (the first string behind a table) after a longword that points to one
    const starts = (v, afterTable = true) => {
      if (!(v >= A.DATA && v < d.length)) return false;
      if (strings.has(v)) return true;
      const n = stringLen(d, v);
      if (n === null || d[v + n - 1] !== 0xFF) return false;
      return d[v - 1] >= 0xC0 || (afterTable && starts(u32(d, v - 4), false));
    };
    for (let a = A.DATA; a < d.length - 3;) {
      let b = a;
      while (b < d.length - 3 && !nodeBytes.has(b) && starts(u32(d, b))) b += 4;
      const n = (b - a) / 4;
      let good = 0;
      if (n >= 3) for (let x = a; x < b; x += 4) { const v = u32(d, x); if (strings.has(v) || plausible(d, v)) good++; }
      if (n >= 3 && good * 3 >= n * 2) { for (let x = a; x < b; x += 4) add(u32(d, x), x, 'table'); a = b; } else a += 2;
    }
    // strings without a reference, filling the whole space between two known strings
    let order = sorted(strings.keys());
    for (let i = 0; i + 1 < order.length; i++) {
      const x = order[i], y = order[i + 1];
      let p = x + strings.get(x).len;
      const found = [];
      while (p < y && plausible(d, p) && p + stringLen(d, p) <= y) { found.push(p); p += stringLen(d, p); }
      if (p === y) for (const f of found) add(f);
    }
    const where = new Map();
    for (let a = 0; a < d.length - 3; a += 2) { const v = u32(d, a); if (strings.has(v)) { if (!where.has(v)) where.set(v, []); where.get(v).push(a); } }
    order = sorted(strings.keys());
    let end = 0;
    order.forEach((a, i) => {
      const s = strings.get(a);
      s.refs.sort((p, q) => p[0] - q[0] || (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : 0));
      s.inner = i + 1 < order.length && order[i + 1] < a + s.len;
      s.shared = a < end;
      end = Math.max(end, a + s.len);
      const known = new Set(s.refs.map(r => r[0]));
      s.unknown = (where.get(a) || []).filter(w => !known.has(w));
      const nxt = strings.get(a + s.len);
      s.chained = !!nxt && !nxt.refs.length;
      s.movable = known.size > 0 && !s.unknown.length && !s.chained;
    });
    const actions = [];
    for (let k = 0; k < N_ACTIONS; k++) {
      const handler = u32(d, A.ACTIONS + 4 * k), effects = actionEffects(d, handler, nodes);
      actions.push({ handler, effects, nodes: effects.filter(e => e[0] === 'node').map(e => e[1]) });
    }
    return { nodes, roots: sorted(roots), strings, order, actions };
  }

  // Parsed ROM: the catalogue plus the character set of the original texts.
  function parse(rom) {
    const P = catalogue(rom);
    const used = new Set();
    for (const s of P.strings.values()) if (s.refs.length) for (let i = s.addr; i < s.addr + s.len - 1; i++) if (rom[i] < 0x80) used.add(rom[i]);
    for (const c of ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') used.add(c.charCodeAt(0));
    P.charset = used;
    P.nodeOrder = sorted(P.nodes.keys());
    // parents: node -> nodes that link to it
    P.parents = new Map();
    for (const n of P.nodes.values()) for (const v of n.next) if (v >= END_CODE && P.nodes.has(v)) { if (!P.parents.has(v)) P.parents.set(v, new Set()); P.parents.get(v).add(n.addr); }
    return P;
  }

  const api = { ROM_SIZE, ROMS, A, N_ACTIONS, END_CODE, FREE_END, NPC_WIDTH, NPC_LINES, CHOICE_WIDTH, CHOICE_ROWS,
    hex, u16, u32, w32, crc32, headerChecksum, latin1, identify, stringLen, body, decode, encode, wrap, codeRefs,
    NUYEN, KARMA, FLAG_AREAS, inFlags, splitOps, opAbs, opImm, isReg, actionEffects, isRam, nodeAt, nodeStrings, fieldSite, nextSite, plausible, catalogue, parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRD = api;
})(typeof self !== 'undefined' ? self : this);
