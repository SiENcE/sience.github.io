// Z80 instruction decoder: a line-by-line port of tools/z80dis.py (tools/test_types.js compares the two on every opcode form).
// decode(rd, pc) -> { addr, length, text, ops, flow, target, canon }
//   rd(addr) = byte at a CPU address; text = template with '{}' per operand in ops (Zilog syntax as pasmo writes it);
//   ops = [kind, value]: 'n8' immediate byte, 'n16' immediate word, 'addr' jp / call target, 'mem' ld (nn) address, 'rel' jr target (absolute),
//   'port', 'disp' index displacement (signed); flow = null | jp cjp jr cjr call ccall ret cret jpind rst halt; target = static jump / call target.
(function (root) {
  'use strict';
  const R8 = ['b', 'c', 'd', 'e', 'h', 'l', '(hl)', 'a'], RP = ['bc', 'de', 'hl', 'sp'], RP2 = ['bc', 'de', 'hl', 'af'];
  const CC = ['nz', 'z', 'nc', 'c', 'po', 'pe', 'p', 'm'], ALU = ['add a,', 'adc a,', 'sub ', 'sbc a,', 'and ', 'xor ', 'or ', 'cp '];
  const ROT = ['rlc', 'rrc', 'rl', 'rr', 'sla', 'sra', 'sll', 'srl'];
  const BLOCK = [['ldi', 'cpi', 'ini', 'outi'], ['ldd', 'cpd', 'ind', 'outd'], ['ldir', 'cpir', 'inir', 'otir'], ['lddr', 'cpdr', 'indr', 'otdr']];
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const s8 = v => (v > 127 ? v - 256 : v);
  const insn = (addr, length, text, ops, flow, target, canon) => ({ addr, length, text, ops: ops || [], flow: flow || null, target: target === undefined ? null : target, canon: canon === undefined ? true : canon });

  function plain(kind, v) {
    if (kind === 'disp') return v >= 0 ? '+$' + hx(v, 2) : '-$' + hx(-v, 2);
    if (kind === 'n8' || kind === 'port') return '$' + hx(v, 2);
    return '$' + hx(v, 4);
  }
  // the instruction text with plain numbers or with fmt(kind, value) for each operand
  function render(i, fmt) { const f = fmt || plain; let k = 0; return i.text.replace(/\{\}/g, () => { const o = i.ops[k++]; return f(o[0], o[1]); }); }

  function decode(rd, pc) {
    const op = rd(pc);
    if (op === 0xCB) return cb(rd, pc);
    if (op === 0xED) return ed(rd, pc);
    if (op === 0xDD || op === 0xFD) return index(rd, pc, op === 0xDD ? 'ix' : 'iy');
    return main(rd, pc, op, null);
  }

  function main(rd, pc, op, ix) {
    const x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = (op >> 4) & 3, q = (op >> 3) & 1;
    const base = pc + (ix ? 1 : 0);
    const n8 = (k = 1) => rd((base + k) & 0xFFFF), n16 = (k = 1) => rd((base + k) & 0xFFFF) | (rd((base + k + 1) & 0xFFFF) << 8);
    let L = 1 + (ix ? 1 : 0);
    const uses = { hl: false, mem: false, h: false };
    const r = i => { if (i === 6) { uses.mem = true; return '(hl)'; } if (i === 4 || i === 5) uses.h = true; return R8[i]; };
    const rp = (i, tab = RP) => { if (i === 2) uses.hl = true; return tab[i]; };
    let text = null, ops = [], flow = null, target = null;
    if (x === 0) {
      if (z === 0) {
        if (y === 0) text = 'nop';
        else if (y === 1) text = "ex af,af'";
        else {
          const t = (base + 2 + s8(n8())) & 0xFFFF;
          text = y === 2 ? 'djnz {}' : y === 3 ? 'jr {}' : 'jr ' + CC[y - 4] + ',{}';
          ops = [['rel', t]]; flow = y === 3 ? 'jr' : 'cjr'; target = t; L += 1;
        }
      } else if (z === 1) {
        if (q === 0) { text = 'ld ' + rp(p) + ',{}'; ops = [['n16', n16()]]; L += 2; } else { text = 'add hl,' + rp(p); uses.hl = true; }
      } else if (z === 2) {
        if (p === 0) text = q === 0 ? 'ld (bc),a' : 'ld a,(bc)';
        else if (p === 1) text = q === 0 ? 'ld (de),a' : 'ld a,(de)';
        else if (p === 2) { uses.hl = true; text = q === 0 ? 'ld ({}),hl' : 'ld hl,({})'; ops = [['mem', n16()]]; L += 2; }
        else { text = q === 0 ? 'ld ({}),a' : 'ld a,({})'; ops = [['mem', n16()]]; L += 2; }
      } else if (z === 3) text = (q === 0 ? 'inc ' : 'dec ') + rp(p);
      else if (z === 4) text = 'inc ' + r(y);
      else if (z === 5) text = 'dec ' + r(y);
      else if (z === 6) {
        text = 'ld ' + r(y) + ',{}';
        ops = [['n8', ix && y === 6 ? rd((base + 2) & 0xFFFF) : n8()]];   // ld (ix+d),n: displacement before the immediate
        L += 1;
      } else text = ['rlca', 'rrca', 'rla', 'rra', 'daa', 'cpl', 'scf', 'ccf'][y];
    } else if (x === 1) {
      if (y === 6 && z === 6) { text = 'halt'; flow = 'halt'; }
      else {
        let a, b;
        if (ix && (y === 6 || z === 6)) { a = y !== 6 ? R8[y] : r(6); b = z !== 6 ? R8[z] : r(6); } else { a = r(y); b = r(z); }
        text = 'ld ' + a + ',' + b;
      }
    } else if (x === 2) text = ALU[y] + r(z);
    else {
      if (z === 0) { text = 'ret ' + CC[y]; flow = 'cret'; }
      else if (z === 1) {
        if (q === 0) text = 'pop ' + rp(p, RP2);
        else if (p === 0) { text = 'ret'; flow = 'ret'; }
        else if (p === 1) text = 'exx';
        else if (p === 2) { uses.hl = true; text = 'jp (hl)'; flow = 'jpind'; }
        else { uses.hl = true; text = 'ld sp,hl'; }
      } else if (z === 2) { text = 'jp ' + CC[y] + ',{}'; target = n16(); ops = [['addr', target]]; flow = 'cjp'; L += 2; }
      else if (z === 3) {
        if (y === 0) { text = 'jp {}'; target = n16(); ops = [['addr', target]]; flow = 'jp'; L += 2; }
        else if (y === 2) { text = 'out ({}),a'; ops = [['port', n8()]]; L += 1; }
        else if (y === 3) { text = 'in a,({})'; ops = [['port', n8()]]; L += 1; }
        else if (y === 4) { uses.hl = true; text = 'ex (sp),hl'; }
        else if (y === 5) text = 'ex de,hl';
        else if (y === 6) text = 'di';
        else if (y === 7) text = 'ei';
      } else if (z === 4) { text = 'call ' + CC[y] + ',{}'; target = n16(); ops = [['addr', target]]; flow = 'ccall'; L += 2; }
      else if (z === 5) {
        if (q === 0) text = 'push ' + rp(p, RP2);
        else { text = 'call {}'; target = n16(); ops = [['addr', target]]; flow = 'call'; L += 2; }
      } else if (z === 6) { text = ALU[y] + '{}'; ops = [['n8', n8()]]; L += 1; }
      else { text = 'rst $' + hx(y * 8, 2); flow = 'rst'; target = y * 8; }
    }
    if (!ix) return insn(pc, L, text, ops, flow, target);
    // index prefix: hl -> ix, (hl) -> (ix+d), h / l -> ixh / ixl; a prefix on an instruction without HL is ignored by the CPU
    if (!(uses.hl || uses.mem || uses.h) || text === 'ex de,hl') return insn(pc, 1, 'db $' + hx(rd(pc), 2), [], null, null, false);
    if (uses.mem) {
      const d = s8(rd((base + 1) & 0xFFFF)); L += 1;
      return insn(pc, L, text.replace('(hl)', '(' + ix + '{})'), [['disp', d]].concat(ops), flow, target);
    }
    let t = text, canon = true;
    if (uses.hl) t = t.split('hl').join(ix);
    if (uses.h) { t = t.replace(/\bh\b/g, ix + 'h').replace(/\bl\b/g, ix + 'l'); canon = false; }
    return insn(pc, L, t, ops, flow, target, canon);
  }

  function cb(rd, pc) {
    const op = rd((pc + 1) & 0xFFFF), x = op >> 6, y = (op >> 3) & 7, z = op & 7;
    const t = x === 0 ? ROT[y] + ' ' + R8[z] : ['', 'bit', 'res', 'set'][x] + ' ' + y + ',' + R8[z];
    return insn(pc, 2, t, [], null, null, !(x === 0 && y === 6));
  }

  function index(rd, pc, ix) {
    const op2 = rd((pc + 1) & 0xFFFF);
    if (op2 === 0xDD || op2 === 0xFD || op2 === 0xED) return insn(pc, 1, 'db $' + hx(rd(pc), 2), [], null, null, false);
    if (op2 === 0xCB) {
      const d = s8(rd((pc + 2) & 0xFFFF)), op = rd((pc + 3) & 0xFFFF), x = op >> 6, y = (op >> 3) & 7, z = op & 7, m = '(' + ix + '{})';
      const t = x === 0 ? ROT[y] + ' ' + m : ['', 'bit', 'res', 'set'][x] + ' ' + y + ',' + m;
      return insn(pc, 4, t, [['disp', d]], null, null, z === 6 && !(x === 0 && y === 6));
    }
    return main(rd, pc, op2, ix);
  }

  function ed(rd, pc) {
    const op = rd((pc + 1) & 0xFFFF), x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = (op >> 4) & 3, q = (op >> 3) & 1;
    const n16 = () => rd((pc + 2) & 0xFFFF) | (rd((pc + 3) & 0xFFFF) << 8);
    const bad = () => insn(pc, 2, 'db $ED,$' + hx(op, 2), [], null, null, false);
    if (x === 1) {
      if (z === 0) return y !== 6 ? insn(pc, 2, 'in ' + R8[y] + ',(c)') : insn(pc, 2, 'in f,(c)', [], null, null, false);
      if (z === 1) return y !== 6 ? insn(pc, 2, 'out (c),' + R8[y]) : insn(pc, 2, 'out (c),0', [], null, null, false);
      if (z === 2) return insn(pc, 2, (q === 0 ? 'sbc hl,' : 'adc hl,') + RP[p]);
      if (z === 3) return insn(pc, 4, q === 0 ? 'ld ({}),' + RP[p] : 'ld ' + RP[p] + ',({})', [['mem', n16()]], null, null, p !== 2);
      if (z === 4) return insn(pc, 2, 'neg', [], null, null, y === 0);
      if (z === 5) return y === 1 ? insn(pc, 2, 'reti', [], 'ret') : insn(pc, 2, 'retn', [], 'ret', null, y === 0);
      if (z === 6) return insn(pc, 2, 'im ' + [0, 0, 1, 2, 0, 0, 1, 2][y], [], null, null, [0, 2, 3].includes(y));
      if (z === 7) return y >= 6 ? bad() : insn(pc, 2, ['ld i,a', 'ld r,a', 'ld a,i', 'ld a,r', 'rrd', 'rld'][y]);
    }
    if (x === 2 && z <= 3 && y >= 4) return insn(pc, 2, BLOCK[y - 4][z]);
    return bad();
  }

  const api = { decode, render, plain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLZ = api;
})(typeof self !== 'undefined' ? self : this);
