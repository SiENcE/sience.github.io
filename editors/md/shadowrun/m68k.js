// 68000 disassembler for the Code tab: port of tools/m68k.py (decodes like a 68000; text style of capstone).
// node tools/test_m68k.js: JS == Python for every opcode word and the ROM's code area; tools/gen_m68k_ref.py checks
// the Python reference against capstone.
// dis(rom, pc) -> [length, mnemonic, operands, info]; info = { kind: 'call' | 'jump' | 'branch' | 'ret' | 'trap' |
// 'bad' | '', target: branch / jump / call target or null, refs: absolute addresses in the operands (24 bit) }.
(function (root) {
  'use strict';
  const COND = ['t', 'f', 'hi', 'ls', 'cc', 'cs', 'ne', 'eq', 'vc', 'vs', 'pl', 'mi', 'ge', 'lt', 'gt', 'le'];
  const SZ = ['b', 'w', 'l'];
  const [DN, AN, IND, POST, PRE, D16, IDX, ABSW, ABSL, PCD, PCX, IMM] = Array.from({ length: 12 }, (_, i) => 1 << i);
  const ALL = (1 << 12) - 1, DATA = ALL & ~AN, CTRL = IND | D16 | IDX | ABSW | ABSL | PCD | PCX;
  const ALT = DN | AN | IND | POST | PRE | D16 | IDX | ABSW | ABSL, DALT = ALT & ~AN, MALT = ALT & ~(DN | AN), CALT = CTRL & ~(PCD | PCX);
  const BAD = {};
  const hx = v => '$' + v.toString(16);
  const shx = v => v < 0 ? '-$' + (-v).toString(16) : '$' + v.toString(16);
  const s8 = v => v > 127 ? v - 256 : v, s16 = v => v > 32767 ? v - 65536 : v;

  class Dec {
    constructor(rom, pc) { this.rom = rom; this.pc0 = pc; this.p = pc + 2; this.refs = []; this.ext020 = false; }
    w() { if (this.p + 1 >= this.rom.length) throw BAD; const v = this.rom[this.p] << 8 | this.rom[this.p + 1]; this.p += 2; return v; }
    l() { return (this.w() * 65536 + this.w()); }
    ea(mode, reg, size, allowed) {
      const m = mode < 7 ? mode : 7 + reg;
      if (m > 11 || !(allowed >> m & 1)) throw BAD;
      switch (mode) {
        case 0: return 'd' + reg;
        case 1: if (size === 'b') throw BAD; return 'a' + reg;
        case 2: return '(a' + reg + ')';
        case 3: return '(a' + reg + ')+';
        case 4: return '-(a' + reg + ')';
        case 5: return shx(s16(this.w())) + '(a' + reg + ')';
        case 6: return this.index('a' + reg, null);
      }
      if (reg === 0) { const v = this.w(); this.refs.push(s16(v) & 0xFFFFFF); return hx(v) + '.w'; }
      if (reg === 1) { const v = this.l(); this.refs.push(v % 0x1000000); return hx(v) + '.l'; }
      if (reg === 2) { const base = this.p, t = (base + s16(this.w())) & 0xFFFFFF; this.refs.push(t); return hx(t) + '(pc)'; }
      if (reg === 3) return this.index('pc', this.p);
      if (size === 'b') return '#' + hx(this.w() & 0xFF);
      if (size === 'w') return '#' + hx(this.w());
      return '#' + hx(this.l());
    }
    index(base, pcbase) {
      const e = this.w();
      if (e & 0x700) this.ext020 = true;
      const xr = (e & 0x8000 ? 'a' : 'd') + (e >> 12 & 7) + (e & 0x800 ? '.l' : '.w'), d = s8(e & 0xFF);
      if (pcbase !== null) { const t = (pcbase + d) & 0xFFFFFF; this.refs.push(t); return hx(t) + '(pc, ' + xr + ')'; }
      return d ? shx(d) + '(' + base + ', ' + xr + ')' : '(' + base + ', ' + xr + ')';
    }
  }

  function reglist(mask, predec) {
    if (predec) { let r = 0; for (let i = 0; i < 16; i++) if (mask >> i & 1) r |= 1 << (15 - i); mask = r; }
    const out = [];
    for (const [bank, off] of [['d', 0], ['a', 8]]) {
      let i = 0;
      while (i < 8) {
        if (mask >> (off + i) & 1) {
          let j = i;
          while (j + 1 < 8 && mask >> (off + j + 1) & 1) j++;
          out.push(bank + i + (j > i ? '-' + bank + j : ''));
          i = j + 1;
        } else i++;
      }
    }
    return out.join('/');
  }

  const R = (mn, ops, kind = '', target = null) => [mn, ops, kind, target];

  function decode(d, op) {
    const hi = op >> 12, mode = op >> 3 & 7, reg = op & 7, rx = op >> 9 & 7;
    if (hi === 0) {
      if (op & 0x100) {
        const t = op >> 6 & 3;
        if (mode === 1) {
          const sz = t === 0 || t === 2 ? 'w' : 'l', disp = shx(s16(d.w())) + '(a' + reg + ')';
          return R('movep.' + sz, t < 2 ? disp + ', d' + rx : 'd' + rx + ', ' + disp);
        }
        const name = ['btst', 'bchg', 'bclr', 'bset'][t], dst = d.ea(mode, reg, 'b', t === 0 ? DATA : DALT);
        return R(name + '.' + (mode === 0 ? 'l' : 'b'), 'd' + rx + ', ' + dst);
      }
      if (rx === 4) {
        const t = op >> 6 & 3, n = d.w() & 0xFF, name = ['btst', 'bchg', 'bclr', 'bset'][t];
        const dst = d.ea(mode, reg, 'b', t === 0 ? DATA & ~IMM : DALT);
        return R(name + '.' + (mode === 0 ? 'l' : 'b'), '#' + hx(n) + ', ' + dst);
      }
      const names = { 0: 'ori', 1: 'andi', 2: 'subi', 3: 'addi', 5: 'eori', 6: 'cmpi' };
      if (!(rx in names)) throw BAD;
      const s = op >> 6 & 3;
      if (s === 3) throw BAD;
      if ((rx === 0 || rx === 1 || rx === 5) && mode === 7 && reg === 4) {
        if (s === 0) return R(names[rx] + '.b', '#' + hx(d.w() & 0xFF) + ', ccr');
        if (s === 1) return R(names[rx] + '.w', '#' + hx(d.w()) + ', sr');
        throw BAD;
      }
      const sz = SZ[s], imm = d.ea(7, 4, sz, IMM);
      return R(names[rx] + '.' + sz, imm + ', ' + d.ea(mode, reg, sz, DALT));
    }
    if (hi >= 1 && hi <= 3) {
      const sz = { 1: 'b', 3: 'w', 2: 'l' }[hi], dmode = op >> 6 & 7, src = d.ea(mode, reg, sz, ALL);
      if (dmode === 1) { if (sz === 'b') throw BAD; return R('movea.' + sz, src + ', a' + rx); }
      return R('move.' + sz, src + ', ' + d.ea(dmode, rx, sz, DALT));
    }
    if (hi === 4) return line4(d, op, mode, reg, rx);
    if (hi === 5) {
      const s = op >> 6 & 3;
      if (s === 3) {
        const c = op >> 8 & 15;
        if (mode === 1) { const t = (d.p + s16(d.w())) & 0xFFFFFF; return R('db' + (c === 1 ? 'ra' : COND[c]), 'd' + reg + ', ' + hx(t), 'branch', t); }
        return R('s' + COND[c] + '.b', d.ea(mode, reg, 'b', DALT));
      }
      const sz = SZ[s];
      return R((op & 0x100 ? 'subq.' : 'addq.') + sz, '#' + hx(rx || 8) + ', ' + d.ea(mode, reg, sz, sz !== 'b' ? ALT : DALT));
    }
    if (hi === 6) {
      const c = op >> 8 & 15, d8 = op & 0xFF, base = d.p;
      let t, sz;
      if (d8 === 0) { t = (base + s16(d.w())) & 0xFFFFFF; sz = 'w'; } else { t = (base + s8(d8)) & 0xFFFFFF; sz = 'b'; }
      const name = c === 0 ? 'bra' : c === 1 ? 'bsr' : 'b' + COND[c];
      return R(name + '.' + sz, hx(t), c === 1 ? 'call' : c === 0 ? 'jump' : 'branch', t);
    }
    if (hi === 7) {
      if (op & 0x100) throw BAD;
      return R('moveq', '#' + shx(s8(op & 0xFF)) + ', d' + rx);
    }
    if (hi === 8 || hi === 0xC) {
      const om = op >> 6 & 7;
      if (om === 3 || om === 7) {
        const name = hi === 8 ? (om === 3 ? 'divu' : 'divs') : (om === 3 ? 'mulu' : 'muls');
        return R(name + '.w', d.ea(mode, reg, 'w', DATA) + ', d' + rx);
      }
      if (om === 4 && mode <= 1) return R((hi === 8 ? 'sbcd' : 'abcd') + '.b', mode === 0 ? 'd' + reg + ', d' + rx : '-(a' + reg + '), -(a' + rx + ')');
      if (hi === 0xC && (om === 5 || om === 6) && mode <= 1) {
        if (om === 5 && mode === 0) return R('exg.l', 'd' + rx + ', d' + reg);
        if (om === 5 && mode === 1) return R('exg.l', 'a' + rx + ', a' + reg);
        if (om === 6 && mode === 1) return R('exg.l', 'd' + rx + ', a' + reg);
        throw BAD;
      }
      const name = hi === 8 ? 'or' : 'and', sz = SZ[om & 3];
      if (om < 4) return R(name + '.' + sz, d.ea(mode, reg, sz, DATA) + ', d' + rx);
      return R(name + '.' + sz, 'd' + rx + ', ' + d.ea(mode, reg, sz, MALT));
    }
    if (hi === 9 || hi === 0xD) {
      const name = hi === 9 ? 'sub' : 'add', om = op >> 6 & 7;
      if (om === 3 || om === 7) { const sz = om === 3 ? 'w' : 'l'; return R(name + 'a.' + sz, d.ea(mode, reg, sz, ALL) + ', a' + rx); }
      const sz = SZ[om & 3];
      if (om >= 4 && mode <= 1) return R(name + 'x.' + sz, mode === 0 ? 'd' + reg + ', d' + rx : '-(a' + reg + '), -(a' + rx + ')');
      if (om < 4) return R(name + '.' + sz, d.ea(mode, reg, sz, ALL) + ', d' + rx);
      return R(name + '.' + sz, 'd' + rx + ', ' + d.ea(mode, reg, sz, MALT));
    }
    if (hi === 0xB) {
      const om = op >> 6 & 7;
      if (om === 3 || om === 7) { const sz = om === 3 ? 'w' : 'l'; return R('cmpa.' + sz, d.ea(mode, reg, sz, ALL) + ', a' + rx); }
      const sz = SZ[om & 3];
      if (om < 4) return R('cmp.' + sz, d.ea(mode, reg, sz, ALL) + ', d' + rx);
      if (mode === 1) return R('cmpm.' + sz, '(a' + reg + ')+, (a' + rx + ')+');
      return R('eor.' + sz, 'd' + rx + ', ' + d.ea(mode, reg, sz, DALT));
    }
    if (hi === 0xE) {
      const s = op >> 6 & 3, names = ['as', 'ls', 'rox', 'ro'];
      if (s === 3) {
        if (op & 0x800) throw BAD;
        return R(names[op >> 9 & 3] + (op & 0x100 ? 'l' : 'r') + '.w', d.ea(mode, reg, 'w', MALT));
      }
      const cnt = op & 0x20 ? 'd' + rx : '#' + hx(rx || 8);
      return R(names[op >> 3 & 3] + (op & 0x100 ? 'l' : 'r') + '.' + SZ[s], cnt + ', d' + reg);
    }
    throw BAD;
  }

  function line4(d, op, mode, reg, rx) {
    if (op === 0x4AFC) return R('illegal', '', 'trap');
    if ((op & 0x1C0) === 0x1C0) return R('lea.l', d.ea(mode, reg, 'l', CTRL) + ', a' + rx);
    if ((op & 0x1C0) === 0x180) return R('chk.w', d.ea(mode, reg, 'w', DATA) + ', d' + rx);
    if (op & 0x100) throw BAD;
    const s = op >> 6 & 3;
    if (rx <= 3) {
      if (s === 3) {
        if (rx === 0) return R('move.w', 'sr, ' + d.ea(mode, reg, 'w', DALT));
        if (rx === 2) return R('move.w', d.ea(mode, reg, 'w', DATA) + ', ccr');
        if (rx === 3) return R('move.w', d.ea(mode, reg, 'w', DATA) + ', sr');
        throw BAD;
      }
      return R(['negx', 'clr', 'neg', 'not'][rx] + '.' + SZ[s], d.ea(mode, reg, SZ[s], DALT));
    }
    if (rx === 4) {
      if (s === 0) return R('nbcd.b', d.ea(mode, reg, 'b', DALT));
      if (s === 1) return mode === 0 ? R('swap', 'd' + reg) : R('pea.l', d.ea(mode, reg, 'l', CTRL));
      if (mode === 0) return R('ext.' + (s === 2 ? 'w' : 'l'), 'd' + reg);
      const mask = d.w();
      return R('movem.' + (s === 2 ? 'w' : 'l'), reglist(mask, mode === 4) + ', ' + d.ea(mode, reg, 'l', CALT | PRE));
    }
    if (rx === 5) return s === 3 ? R('tas.b', d.ea(mode, reg, 'b', DALT)) : R('tst.' + SZ[s], d.ea(mode, reg, SZ[s], DALT));
    if (rx === 6) {
      if (s === 2 || s === 3) { const mask = d.w(); return R('movem.' + (s === 2 ? 'w' : 'l'), d.ea(mode, reg, 'l', CTRL | POST) + ', ' + reglist(mask, false)); }
      throw BAD;
    }
    if (s === 1) {
      const sub = op & 0x3F;
      if (sub < 0x10) return R('trap', '#' + hx(sub), 'trap');
      if (sub < 0x18) return R('link.w', 'a' + reg + ', #' + hx(d.w()));
      if (sub < 0x20) return R('unlk', 'a' + reg);
      if (sub < 0x28) return R('move', 'a' + reg + ', usp');
      if (sub < 0x30) return R('move', 'usp, a' + reg);
      const simple = { 0x30: ['reset', ''], 0x31: ['nop', ''], 0x33: ['rte', 'ret'], 0x35: ['rts', 'ret'], 0x36: ['trapv', ''], 0x37: ['rtr', 'ret'] };
      if (simple[sub]) return R(simple[sub][0], '', simple[sub][1]);
      if (sub === 0x32) return R('stop', '#' + hx(d.w()));
      throw BAD;
    }
    if (s === 2 || s === 3) {
      const start = d.refs.length, o = d.ea(mode, reg, 'l', CTRL);
      const t = d.refs.length > start && mode === 7 && reg <= 2 ? d.refs[d.refs.length - 1] : null;
      return R(s === 2 ? 'jsr' : 'jmp', o, s === 2 ? 'call' : 'jump', t);
    }
    throw BAD;
  }

  function dis(rom, pc) {
    if (pc + 1 >= rom.length) return [1, 'dc.b', pc < rom.length ? hx(rom[pc]) : '', { kind: 'bad', target: null, refs: [] }];
    const op = rom[pc] << 8 | rom[pc + 1], d = new Dec(rom, pc);
    let r;
    try { r = decode(d, op); } catch (e) { if (e !== BAD) throw e; return [2, 'dc.w', hx(op), { kind: 'bad', target: null, refs: [] }]; }
    return [d.p - pc, r[0], r[1], { kind: r[2], target: r[3], refs: d.refs }];
  }
  function listing(rom, pc, n) {
    const out = [];
    for (let i = 0; i < n; i++) { const r = dis(rom, pc); out.push([pc].concat(r)); pc += r[0]; }
    return out;
  }

  const api = { dis, listing, COND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRM = api;
})(typeof self !== 'undefined' ? self : this);
