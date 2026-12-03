// Code view: disassembles the user's ROM in the page (editor/z80dis.js), static flow only, with our names (editor/symbols.js), labels from the
// type table, and links between routines. Pure functions, no DOM (app.js draws the Code tab; tools/test_code.js checks it).
//
// listing(rom, bank, addr, ctx) -> { bank, addr, rows: [...], truncated }
//   follows the flow from (bank, addr): jumps and both ways of a branch inside the code window, calls are links (not followed), it ends at
//   ret / jp (hl) / a jump out of the window; rows are sorted by address with a gap row where the flow skips bytes.
//   row = { addr, bytes: [..], text (template with '{}'), ops: [{ kind, value, label, link: { bank, addr } | null }], labels: [names], mark, gap }
// ctx = { sym: SYLSYM, types: model.typeInfo (labels type_XX), marks: { romOffset: text } (editable bytes), limit }
(function (root) {
  'use strict';
  const Z = typeof require !== 'undefined' ? require('./z80dis.js') : root.SYLZ;
  const BANK = 0x4000;
  const SET_STATE = new Set([0x1737, 0x1739, 0x1740, 0x1742]);       // SetStateBank / SetState / ...IY: `ld hl,STATE` before them is a code pointer
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
  const inWindow = (bank, a) => (bank ? a >= BANK && a < 0x8000 : a < BANK);
  const romOffset = (bank, a) => (a < BANK ? a : bank * BANK + (a & 0x3FFF));
  const reader = (rom, bank) => a => { a &= 0xFFFF; return a < BANK ? rom[a] : a < 0x8000 ? rom[bank * BANK + a - BANK] : 0; };

  // where a code address used by code of `bank` lives: bank 0 for $0000-$3FFF, the same bank for $4000-$7FFF (bank 0 code: the main task's
  // bank, bank 1 in the field, marked as a guess), nothing for slot 2 (data)
  function resolve(bank, a) {
    if (a < BANK) return { bank: 0, addr: a, guess: false };
    if (a < 0x8000) return bank ? { bank, addr: a, guess: false } : { bank: 1, addr: a, guess: true };
    return null;
  }
  // object state words: bit 15 = overlay bank 3 (bank 3 code only), else like resolve
  function resolveState(bank, w, setsBit15) {
    if (w & 0x8000 || setsBit15) return bank >= 3 && bank <= 5 ? { bank, addr: w & 0x7FFF, guess: false } : null;   // the overlay that is mapped
    return resolve(bank, w);
  }

  function nameOf(ctx, bank, a) {
    const s = ctx.sym && ctx.sym.rom[bank + ':' + hx(a, 4)];
    if (s) return s.replace(/\?$/, '');
    const tl = ctx.typeLabels && ctx.typeLabels[bank + ':' + hx(a, 4)];
    return tl || null;
  }
  function ramName(ctx, a) {
    if (!ctx.sym) return null;
    if (ctx.sym.ram[hx(a, 4)]) return ctx.sym.ram[hx(a, 4)].replace(/\?$/, '');
    for (let d = 1; d <= 0x40; d++) { const n = ctx.sym.ram[hx(a - d, 4)]; if (n) return n.replace(/\?$/, '') + '+$' + hx(d); }
    return null;
  }
  function typeLabels(types) {
    const out = {};
    (types || []).forEach(t => { if (!t.null && !out[t.bank + ':' + hx(t.addr, 4)]) out[t.bank + ':' + hx(t.addr, 4)] = 'type_' + hx(t.type); });
    return out;
  }

  // reachable instructions from the entry (static flow inside the window); a jump to another named routine (a tail call such as
  // `jp SetState`) is a link, not followed
  function flow(rom, bank, entry, limit, named) {
    const rd = reader(rom, bank), insns = new Map(), todo = [entry];
    while (todo.length && insns.size < limit) {
      let pc = todo.pop();
      while (inWindow(bank, pc) && !insns.has(pc) && insns.size < limit) {
        const ins = Z.decode(rd, pc); insns.set(pc, ins);
        const t = ins.target, fl = ins.flow;
        if ((fl === 'cjp' || fl === 'cjr' || fl === 'jp' || fl === 'jr') && t !== null && inWindow(bank, t) && !(named && t !== entry && named(t))) todo.push(t);
        if (fl === 'jp' || fl === 'jr' || fl === 'ret' || fl === 'jpind' || fl === 'halt') break;
        pc += ins.length;
      }
    }
    return { insns, truncated: todo.length > 0 || insns.size >= limit };
  }

  function listing(rom, bank, entry, ctx) {
    ctx = ctx || {};
    if (!ctx.typeLabels) ctx.typeLabels = typeLabels(ctx.types);
    const limit = ctx.limit || 800, rd = reader(rom, bank), f = flow(rom, bank, entry, limit, a => !!(ctx.sym && ctx.sym.rom[bank + ':' + hx(a, 4)]));
    const addrs = [...f.insns.keys()].sort((x, y) => x - y), targets = new Set([entry]);
    f.insns.forEach(ins => { if (ins.target !== null && f.insns.has(ins.target)) targets.add(ins.target); });
    const rows = [];
    let prevEnd = null, prev = null;
    addrs.forEach(a => {
      const ins = f.insns.get(a);
      if (prevEnd !== null && a !== prevEnd) rows.push({ gap: true, from: prevEnd, to: a });
      const labels = [], nm = nameOf(ctx, bank, a);
      if (nm) labels.push(nm); else if (targets.has(a)) labels.push((a === entry ? 'entry_' : 'loc_') + hx(bank) + '_' + hx(a, 4));
      const next = f.insns.get(a + ins.length);
      const isStatePtr = ins.text === 'ld hl,{}' && next && SET_STATE.has(next.target);
      const ops = ins.ops.map(([kind, value]) => {
        let link = null, label = null;
        if (kind === 'addr' || kind === 'rel') { link = resolve(bank, value); label = link ? (nameOf(ctx, link.bank, link.addr) || (f.insns.has(value) && link.bank === bank ? 'loc_' + hx(bank) + '_' + hx(value, 4) : null)) : null; }
        else if (kind === 'n16' && isStatePtr) { link = resolveState(bank, value, next.target === 0x1737 || next.target === 0x1740); if (link) label = (nameOf(ctx, link.bank, link.addr) || 'loc_' + hx(link.bank) + '_' + hx(link.addr, 4)) + (value & 0x8000 ? '+$8000' : ''); }
        else if (kind === 'mem' && value >= 0xC000) label = ramName(ctx, value);
        else if (kind === 'n16' && value >= 0xC000 && value < 0xE000) label = ramName(ctx, value);
        else if (kind === 'port' && ctx.sym) label = ctx.sym.port[hx(value)] || null;
        return { kind, value, label, link };
      });
      const bytes = []; for (let k = 0; k < ins.length; k++) bytes.push(rd(a + k));
      let mark = null;
      if (ctx.marks) for (let k = 0; k < ins.length; k++) { const m = ctx.marks[romOffset(bank, a + k)]; if (m) { mark = m; break; } }
      rows.push({ addr: a, bytes, text: ins.text, ops, labels, mark, flow: ins.flow, end: ['ret', 'jp', 'jr', 'jpind'].includes(ins.flow) });
      prevEnd = a + ins.length; prev = ins;
    });
    // targets of state pointers inside this listing get their label too
    const byAddr = new Map(); rows.forEach(r => { if (!r.gap) byAddr.set(r.addr, r); });
    rows.forEach(r => (r.ops || []).forEach(o => { if (o.link && o.link.bank === bank && byAddr.has(o.link.addr)) { const t = byAddr.get(o.link.addr); if (!t.labels.length) t.labels.push('loc_' + hx(bank) + '_' + hx(o.link.addr, 4)); } }));
    return { bank, addr: entry, rows, truncated: f.truncated };
  }

  // Cross references: who calls / jumps to / installs (state pointer) which address. A recursive descent over banks 0-5 from every named
  // routine and every type's first state; the targets of calls, tail jumps to other routines and state pointers become new roots.
  // -> Map "bank:ADDR" -> [{ bank, at (instruction address), root: { bank, addr } (the listing it was found in), kind: 'call' | 'jump' | 'state', guess }]
  function xrefs(rom, sym, types) {
    const named = (b, a) => !!(sym && sym.rom[b + ':' + hx(a, 4)]);
    const out = new Map(), seen = new Set(), roots = [];
    const root = (b, a) => { const k = b + ':' + hx(a, 4); if (!seen.has(k) && b <= 5) { seen.add(k); roots.push({ bank: b, addr: a }); } };
    if (sym) Object.keys(sym.rom).forEach(k => { const [b, a] = k.split(':'); if (+b <= 5) root(+b, parseInt(a, 16)); });
    (types || []).forEach(t => { if (!t.null) root(t.bank, t.addr); });
    const add = (r, ref) => { const k = r.bank + ':' + hx(r.addr, 4), l = out.get(k) || []; if (!l.some(x => x.bank === ref.bank && x.at === ref.at)) l.push(ref); out.set(k, l); };
    while (roots.length) {
      const R = roots.pop(), f = flow(rom, R.bank, R.addr, 400, a => named(R.bank, a));
      f.insns.forEach((ins, a) => {
        const fl = ins.flow, t = ins.target;
        if ((fl === 'call' || fl === 'ccall') && t !== null) { const r = resolve(R.bank, t); if (r) { add(r, { bank: R.bank, at: a, root: R, kind: 'call', guess: r.guess }); if (!r.guess) root(r.bank, r.addr); } }
        else if ((fl === 'jp' || fl === 'cjp' || fl === 'jr' || fl === 'cjr') && t !== null && !f.insns.has(t)) { const r = resolve(R.bank, t); if (r) { add(r, { bank: R.bank, at: a, root: R, kind: 'jump', guess: r.guess }); if (!r.guess) root(r.bank, r.addr); } }
        else if (ins.text === 'ld hl,{}') {
          const n = f.insns.get(a + ins.length);
          if (n && SET_STATE.has(n.target)) { const r = resolveState(R.bank, ins.ops[0][1], n.target === 0x1737 || n.target === 0x1740); if (r) { add(r, { bank: R.bank, at: a, root: R, kind: 'state', guess: r.guess }); if (!r.guess) root(r.bank, r.addr); } }
        }
      });
    }
    return out;
  }

  // text of a row with labels (for the tests and copy / paste)
  function rowText(r) {
    if (r.gap) return '    ...';
    let k = 0;
    return r.text.replace(/\{\}/g, () => { const o = r.ops[k++]; return o.label || Z.plain(o.kind, o.value); });
  }

  // "bank:addr", "addr" (bank 0 below $4000, else `defBank`) or a name -> { bank, addr } | null
  function parseTarget(s, sym, defBank, types) {
    s = String(s || '').trim(); if (!s) return null;
    let m = /^(\d{1,2}):\$?([0-9a-f]{1,4})$/i.exec(s);
    if (m) return { bank: +m[1], addr: parseInt(m[2], 16) };
    m = /^\$?([0-9a-f]{1,4})$/i.exec(s);
    if (m && /^\$|^[0-9]/.test(s) && /[0-9]/.test(s)) { const a = parseInt(m[1], 16); return { bank: a < BANK ? 0 : (defBank || 1), addr: a }; }
    m = /^type_([0-9a-f]{2})$/i.exec(s);
    if (m && types) { const t = types[parseInt(m[1], 16)]; if (t && !t.null) return { bank: t.bank, addr: t.addr }; }
    if (sym) for (const k in sym.rom) if (sym.rom[k].replace(/\?$/, '').toLowerCase() === s.toLowerCase()) { const [b, a] = k.split(':'); return { bank: +b, addr: parseInt(a, 16) }; }
    return null;
  }
  // address of a routine by its name in symbols.js
  function addrOf(sym, name) { for (const k in sym.rom) if (sym.rom[k].replace(/\?$/, '') === name) { const [b, a] = k.split(':'); return { bank: +b, addr: parseInt(a, 16) }; } return null; }

  // script op (scripts.js op name) -> its handler in the interpreter (names in symbols.js)
  const OP_HANDLER = { END: 'OpEnd', MSG: 'OpMsg', CLOSE: 'OpClose', WAIT: 'OpWait', HOLD: 'OpWait', HERO: 'OpHero', IF1: 'OpIfEqual', IF2: 'OpIfAnd', IF3: 'OpIfLess',
    IFCHOICE: 'OpIf', SETBITS: 'OpSetBits', CLRBITS: 'OpClrBits', POKE: 'OpPoke', WARP: 'OpWarp', STOP: 'OpStop', WARPWALK: 'OpWarpWalk', SFX: 'OpSfx',
    HUDICON: 'OpHudIcon', HEAL: 'OpHeal', INC80: 'OpInc80', LIFEUP: 'OpLifeUp' };
  // the hero state the HERO op's second operand selects: the word at HeroStateTable + 2*b (read from the ROM)
  function heroState(rom, sym, b) {
    const t = addrOf(sym, 'HeroStateTable'); if (!t || b > 4) return null;
    const o = romOffset(t.bank, t.addr) + 2 * b, w = rom[o] | (rom[o + 1] << 8);
    return resolve(0, w);
  }

  const api = { listing, rowText, flow, resolve, xrefs, parseTarget, addrOf, typeLabels, OP_HANDLER, heroState };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLCODE = api;
})(typeof self !== 'undefined' ? self : this);
