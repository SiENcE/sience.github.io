// Script VM bytecode decoder (docs/formats/SCRIPTS.md). JS port of tools/scripts.py;
// node tools/test_scripts.js proves JS == Python (build/ref/scripts_ref.json).
(function (root) {
  'use strict';
  const N_SCRIPTS = 937;
  const off = a => ((a >>> 16) & 0x7F) * 0x8000 + (a & 0x7FFF);
  const B = (rom, a) => rom[off(a)];
  const W = (rom, a) => B(rom, a) | (B(rom, a + 1) << 8);

  // opcode byte -> [mnemonic, operand kind, flow]; kinds: '' none, b imm8, sb s8, w imm16, L local, M WRAM abs16,
  // J code offset, S script id, N native id; flow: '' falls through, j jump, c conditional, g gosub, e ends
  const CORE = {
    0x00: ['PUSHB', 'b', ''], 0x02: ['PUSHLB', 'L', ''], 0x04: ['PUSHMB', 'M', ''],
    0x0A: ['PUSHSB', 'sb', ''], 0x0C: ['PUSHLSB', 'L', ''], 0x0E: ['PUSHMSB', 'M', ''],
    0x14: ['PUSHW', 'w', ''], 0x16: ['PUSHLW', 'L', ''], 0x18: ['PUSHMW', 'M', ''],
    0x2C: ['POPLB', 'L', ''], 0x2E: ['POPMB', 'M', ''], 0x34: ['POPLW', 'L', ''], 0x36: ['POPMW', 'M', ''],
    0x44: ['JZ', 'J', 'c'], 0x46: ['JNZ', 'J', 'c'], 0x48: ['JMP', 'J', 'j'], 0x4C: ['GOSUB', 'J', 'g'],
    0x50: ['RET', '', 'e'], 0x52: ['CALL', 'S', ''], 0x56: ['END', '', 'e'], 0x58: ['NATIVE', 'N', ''],
    0x5C: ['ADD', '', ''], 0x5E: ['SUB', '', ''],
    0x60: ['MUL.uu', '', ''], 0x62: ['MUL.su', '', ''], 0x64: ['MUL.us', '', ''], 0x66: ['MUL.ss', '', ''],
    0x68: ['DIV.uu', '', ''], 0x6A: ['DIV.su', '', ''], 0x6C: ['DIV.us', '', ''], 0x6E: ['DIV.ss', '', ''],
    0x70: ['MOD.uu', '', ''], 0x72: ['MOD.su', '', ''], 0x74: ['MOD.us', '', ''], 0x76: ['MOD.ss', '', ''],
    0x78: ['NEG', '', ''], 0x7A: ['SHL', '', ''], 0x7C: ['SHR', '', ''],
    0x7E: ['AND', '', ''], 0x80: ['OR', '', ''], 0x82: ['XOR', '', ''], 0x84: ['NOT', '', ''],
    0x86: ['INC', '', ''], 0x88: ['DEC', '', ''],
    0x8A: ['LT.uu', '', ''], 0x8C: ['LT.su', '', ''], 0x8E: ['LT.us', '', ''],
    0x92: ['LE.uu', '', ''], 0x94: ['LE.su', '', ''], 0x96: ['LE.us', '', ''],
    0x9A: ['GT.uu', '', ''], 0x9C: ['GT.su', '', ''], 0x9E: ['GT.us', '', ''],
    0xA2: ['GE.uu', '', ''], 0xA4: ['GE.su', '', ''], 0xA6: ['GE.us', '', ''],
    0xAA: ['EQ', '', ''], 0xAC: ['EQ.su', '', ''], 0xAE: ['EQ.us', '', ''], 0xB0: ['EQ', '', ''],
    0xB2: ['NE', '', ''], 0xB4: ['NE.su', '', ''], 0xB6: ['NE.us', '', ''], 0xB8: ['NE', '', ''],
    0xBA: ['DUP', '', ''], 0xBC: ['DROP', '', ''], 0xBE: ['BOOL', '', ''],
    0xC0: ['PUSH0', '', ''], 0xC2: ['PUSHL0', '', ''],
  };
  const OPLEN = { '': 0, b: 1, sb: 1, L: 1, N: 1, w: 2, M: 2, J: 2, S: 2 };

  class Script {
    constructor(rom, i) {
      this.id = i;
      this.bank = B(rom, 0x82DB28 + i);
      this.addr = W(rom, 0x82DED1 + 2 * i);
      this.ret = B(rom, 0x82E623 + i);
      this.argbytes = B(rom, 0x82E9CC + i);
      const a = (this.bank << 16) | this.addr;
      this.locals = B(rom, a);
      this.stack = B(rom, a + 1);
      this.code = a + 2;
      this.far = a;
    }
  }

  function scripts(rom) { return Array.from({ length: N_SCRIPTS }, (_, i) => new Script(rom, i)); }

  // one instruction at bank:(code+o); returns {op, name, kind, val, len, flow}
  function decode(rom, code, o) {
    const a = (code & 0xFF0000) | ((code + o) & 0xFFFF);
    const op = B(rom, a);
    const ent = CORE[op];
    if (!ent) return { op, name: '?' + op.toString(16).toUpperCase().padStart(2, '0'), kind: '', val: null, len: 1, flow: 'e' };
    const [name, kind, flow] = ent;
    const n = OPLEN[kind];
    let val = null;
    if (n === 1) { val = B(rom, a + 1); if (kind === 'sb' && val >= 0x80) val -= 0x100; }
    else if (n === 2) val = W(rom, a + 1);
    return { op, name, kind, val, len: 1 + n, flow };
  }

  // recursive descent from offset 0 -> Map(offset -> insn), Set of jump targets
  function walk(rom, sc) {
    const insns = new Map(), targets = new Set(), todo = [0];
    while (todo.length) {
      let o = todo.pop();
      while (!insns.has(o)) {
        const ins = decode(rom, sc.code, o);
        insns.set(o, ins);
        if (ins.kind === 'J') { targets.add(ins.val); todo.push(ins.val); }
        if (ins.flow === 'j' || ins.flow === 'e') break;
        o += ins.len;
      }
    }
    return { insns, targets };
  }

  function extent(insns) {
    let last = -1;
    for (const o of insns.keys()) if (o > last) last = o;
    return last + insns.get(last).len;
  }

  // ---- listing (same text as tools/scripts.py listing())
  const NAT = typeof require !== 'undefined' ? require('./natives.js') : root.SRN;
  const nativeName = n => (NAT && NAT[n] ? NAT[n].name : 'n' + String(n).padStart(3, '0'));
  const pad = (s, n) => String(s).padEnd(n, ' ');
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');

  // start of the next script after sc in the same bank (or -1)
  function nextStart(all, sc) {
    let best = -1;
    for (const s of all) if (s.far > sc.far && (best < 0 || s.far < best)) best = s.far;
    return best >= 0 && (best >>> 16) === sc.bank ? best : -1;
  }
  function tail(rom, all, sc, insns) {
    const nxt = nextStart(all, sc), out = new Map();
    if (nxt < 0) return out;
    const end = nxt - sc.code;
    for (let o = extent(insns); o < end;) { const ins = decode(rom, sc.code, o); out.set(o, ins); o += ins.len; }
    return out;
  }
  function fmt(rom, sc, o, ins, labels) {
    let raw = [];
    for (let k = 0; k < ins.len; k++) raw.push(hx(B(rom, (sc.code & 0xFF0000) | ((sc.code + o + k) & 0xFFFF)), 2));
    let arg = '';
    switch (ins.kind) {
      case 'J': arg = 'L' + hx(ins.val, 4); break;
      case 'M': arg = '$7E:' + hx(ins.val, 4); break;
      case 'L': arg = 'v' + hx(ins.val, 2); break;
      case 'S': arg = 'script_' + ins.val; break;
      case 'N': arg = nativeName(ins.val) + ' ; ' + B(rom, 0x82DA4C + ins.val) + ' args' + (B(rom, 0x82D970 + ins.val) ? ' -> result' : ''); break;
      case 'b': arg = '$' + hx(ins.val, 2); break;
      case 'w': arg = '$' + hx(ins.val, 4); break;
      case 'sb': arg = String(ins.val); break;
    }
    return pad(labels.has(o) ? 'L' + hx(o, 4) + ':' : '', 7) + ' ' + hx(o, 4) + '  ' + pad(raw.join(' '), 9) + ' ' + pad(ins.name, 8) + ' ' + arg;
  }
  function listing(rom, all, id) {
    const sc = all[id], { insns, targets } = walk(rom, sc);
    const out = ['; script ' + id + '  $' + hx(sc.bank, 2) + ':' + hx(sc.addr, 4) + '  locals=' + sc.locals + ' stack=' + sc.stack +
      ' args=' + sc.argbytes + ' ret=' + sc.ret + '  code $' + hx(sc.code, 6) + '..'];
    const sorted = m => [...m.keys()].sort((a, b) => a - b);
    for (const o of sorted(insns)) out.push(fmt(rom, sc, o, insns.get(o), targets));
    const dead = tail(rom, all, sc, insns);
    if (dead.size) {
      out.push('; --- bytes after the last reachable instruction (dead code / padding) ---');
      for (const o of sorted(dead)) out.push(fmt(rom, sc, o, dead.get(o), targets));
    }
    return out;
  }

  const api = { N_SCRIPTS, CORE, scripts, decode, walk, extent, listing, nativeName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRV = api;
})(typeof self !== 'undefined' ? self : this);
