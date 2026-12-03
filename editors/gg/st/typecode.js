// Object types from the game's code (port of tools/type_stats.py; tools/test_types.js checks that both give the same result for every type).
// Per type: first state (bank, address from the type table bank 3 $4399), the stores of health (+$22) and contact damage (+$26) in it,
// whether the type's code ever reads them, and the child states (projectiles, parts) it installs into other slots with their own stores.
// Rules: docs/DESIGN.md 3.5d and the header of tools/type_stats.py. Static flow only; the ROM is the user's, nothing is embedded.
(function (root) {
  'use strict';
  const Z = typeof require !== 'undefined' ? require('./z80dis.js') : root.SYLZ;
  const TYPE_TABLE = [3, 0x4399], TYPE_COUNT = 0x79, NULL_HANDLER = 0x186D;
  const SET_STATE = new Set([0x1737, 0x1739]), SET_STATE_IY = new Set([0x1740, 0x1742]), CONTACT_HURT = 0x2E30;   // ContactHurtHero: A = damage
  const MONSTER_FRAME = 0x484A, MONSTER_HIT = 0x484D, MONSTER_CONTACT = 0x482C;
  const FIELDS = { 0x22: 'health', 0x26: 'contact' }, LIMIT = 2000;
  const A_KEEP = /^(or a|and a|cp .*|ld \((ix|iy)[^)]*\),a|ld \(\$?[0-9A-F{}]+\),a|ld \((hl|bc|de)\),a|bit .*|push af)$/;
  const A_WRITE = /^(ld a,|add a,|adc a,|sub |sbc a,|and |xor |or |inc a$|dec a$|pop af|ex af|rlca|rrca|rla|rra|daa|cpl|neg|in a,|(rlc|rrc|rl|rr|sla|sra|sll|srl) a$|(set|res) \d,a$|ld a,)/;

  const codeWindow = w => (w & 0x8000 ? [3, w & 0x7FFF] : [w >= 0x4000 ? 1 : 0, w]);
  const reader = (rom, bank) => a => { a &= 0xFFFF; return a < 0x4000 ? rom[a] : a < 0x8000 ? rom[bank * 0x4000 + a - 0x4000] : 0; };
  const inWindow = (bank, a) => (bank ? a >= 0x4000 && a < 0x8000 : a < 0x4000);
  const romOffset = (bank, a) => (a < 0x4000 ? a : bank * 0x4000 + a - 0x4000);

  // [displacement, isStore, source] for an instruction on (ix+d)
  function ixField(ins) {
    if (!ins.text.includes('(ix{})')) return null;
    const d = ins.ops[0][1], t = ins.text, pre = 'ld (ix{}),';
    if (t.startsWith(pre)) { const src = t.slice(pre.length); return [d, true, src === '{}' ? 'n' : src]; }
    return [d, false, null];
  }

  function firstState(rom, bank, entry) {
    const rd = reader(rom, bank), out = { health: [], contact: [] }, seen = new Set(); let count = 0;
    const same = (a, b) => a.at === b.at && a.offset === b.offset && a.value === b.value && a.via === b.via;
    function scan(pc0, a0, inCall) {
      const stack = [[pc0, a0]];
      while (stack.length) {
        let [pc, a] = stack.pop();
        for (;;) {
          const key = pc + (inCall ? ':c' : '');
          if (seen.has(key) || count > LIMIT || !inWindow(bank, pc)) break;
          seen.add(key); count++;
          const ins = Z.decode(rd, pc), f = ixField(ins);
          if (f && f[1] && FIELDS[f[0]]) {
            const k = FIELDS[f[0]];
            const site = f[2] === 'n' ? { at: pc, offset: romOffset(bank, pc) + 3, value: ins.ops[1][1], via: 'imm' }
              : f[2] === 'a' && a ? { at: pc, offset: a[1], value: a[0], via: 'a' } : { at: pc, offset: null, value: null, via: f[2] };
            if (!out[k].some(s => same(s, site))) out[k].push(site);
          }
          if (ins.text === 'ld a,{}') a = [ins.ops[0][1], romOffset(bank, pc) + 1];
          else if (ins.flow === 'call' || ins.flow === 'ccall' || ins.flow === 'rst' || (A_WRITE.test(ins.text) && !A_KEEP.test(ins.text))) a = null;
          const fl = ins.flow, t = ins.target;
          if (fl === 'call' || fl === 'ccall') {
            if (SET_STATE.has(t)) break;
            if (inWindow(bank, t)) scan(t, null, true);
          } else if (fl === 'jp' || fl === 'jr') {
            if (SET_STATE.has(t)) break;
            pc = t; continue;
          } else if (fl === 'cjp' || fl === 'cjr') {
            if (!SET_STATE.has(t)) stack.push([t, a]);
          } else if (fl === 'ret' || fl === 'jpind' || fl === 'halt') break;
          pc += ins.length;
        }
      }
    }
    scan(entry, null, false);
    for (const k in out) out[k].sort((x, y) => x.at - y.at);
    return out;
  }

  function stateTarget(bank, word, setsBit15) {
    if (bank >= 3 && bank <= 5) { if (!(word & 0x8000 || setsBit15)) return null; word &= 0x7FFF; }   // overlay banks: bit 15 = the same overlay
    else if (word & 0x8000 || setsBit15) return null;
    return inWindow(bank, word) ? word : null;
  }

  // everything reachable from one state (its later states too): who reads health / contact damage, the states, the child states
  // installed into other slots, and direct contact damage (`ld a,n` right before `call ContactHurtHero`: bosses and traps pass it that way)
  function readers(rom, bank, entry) {
    const rd = reader(rom, bank), why = { health: new Set(), contact: new Set() }, direct = [];
    const seen = new Set(), todo = [entry], states = new Set([entry]), children = new Set();
    while (todo.length && seen.size < 20 * LIMIT) {
      let pc = todo.pop(), prev = null;
      while (inWindow(bank, pc) && !seen.has(pc)) {
        seen.add(pc);
        const ins = Z.decode(rd, pc), f = ixField(ins), t = ins.target, fl = ins.flow;
        if (f && !f[1] && FIELDS[f[0]]) why[FIELDS[f[0]]].add('ix+$' + f[0].toString(16).toUpperCase().padStart(2, '0'));
        if ((fl === 'call' || fl === 'ccall' || fl === 'jp' || fl === 'cjp') && bank === 3) {
          if (t === MONSTER_FRAME || t === MONSTER_HIT) why.health.add(t === MONSTER_FRAME ? 'MonsterFrame' : 'MonsterHitReaction');
          if (t === MONSTER_FRAME || t === MONSTER_CONTACT) why.contact.add(t === MONSTER_FRAME ? 'MonsterFrame' : 'MonsterContact');
        }
        if ((fl === 'call' || fl === 'jp') && t === CONTACT_HURT && prev && prev.text === 'ld a,{}') {
          const at = pc - prev.length, site = { at, offset: romOffset(bank, at) + 1, value: prev.ops[0][1], via: 'call' };
          if (!direct.some(d => d.at === at)) direct.push(site);
        }
        if (['call', 'ccall', 'jp', 'cjp', 'jr', 'cjr'].includes(fl) && prev && prev.text === 'ld hl,{}') {
          if (SET_STATE.has(t)) { const s = stateTarget(bank, prev.ops[0][1], t === 0x1737); if (s !== null && !states.has(s)) { states.add(s); todo.push(s); } }
          else if (SET_STATE_IY.has(t)) { const s = stateTarget(bank, prev.ops[0][1], t === 0x1740); if (s !== null) children.add(s); }
        }
        if (prev && prev.text === 'ld (iy{}),{}' && prev.ops[0][1] === 0 && ins.text === 'ld (iy{}),{}' && ins.ops[0][1] === 1) {
          const s = stateTarget(bank, prev.ops[1][1] | (ins.ops[1][1] << 8), false); if (s !== null) children.add(s);
        }
        if ((fl === 'call' || fl === 'ccall' || fl === 'cjp' || fl === 'cjr') && t !== null && inWindow(bank, t)) todo.push(t);
        if (fl === 'jp' || fl === 'jr') { if (t !== null && inWindow(bank, t)) todo.push(t); break; }
        if (fl === 'ret' || fl === 'jpind' || fl === 'halt') break;
        prev = ins; pc += ins.length;
      }
    }
    const srt = s => [...s].sort();
    return [{ health: srt(why.health), contact: srt(why.contact) }, [...states].sort((x, y) => x - y), [...children].filter(c => !states.has(c)).sort((x, y) => x - y), direct.sort((x, y) => x.at - y.at)];
  }

  function slotInfo(rom, bank, addr) {
    const st = firstState(rom, bank, addr), [rdr, states, children, direct] = readers(rom, bank, addr);
    return [{ bank, addr, health: st.health, contact: st.contact, direct, reads: rdr, states: states.length }, children];
  }
  // slot info + the child states (shots, parts) that store or pass damage themselves
  function withChildren(rom, bank, addr) {
    const [info, todo] = slotInfo(rom, bank, addr), kids = [], done = new Set([addr]);
    while (todo.length) {
      const c = todo.shift(); if (done.has(c)) continue; done.add(c);
      const [ci, more] = slotInfo(rom, bank, c); todo.push(...more);
      if (ci.health.length || ci.contact.length || ci.direct.length) kids.push(ci);
    }
    info.children = kids.sort((x, y) => x.addr - y.addr);
    return info;
  }

  // all types: [{ type, word, null, bank, addr, health: [site], contact: [site], reads, states, children: [...] }]; site = { at, offset, value, via }
  function typeInfo(rom) {
    const base = TYPE_TABLE[0] * 0x4000 + TYPE_TABLE[1] - 0x4000, res = [];
    for (let t = 0; t < TYPE_COUNT; t++) {
      const w = rom[base + 2 * t] | (rom[base + 2 * t + 1] << 8);
      if (w === NULL_HANDLER) { res.push({ type: t, word: w, null: true }); continue; }
      const [bank, addr] = codeWindow(w);
      res.push(Object.assign({ type: t, word: w, null: false }, withChildren(rom, bank, addr)));
    }
    return res;
  }

  // scene objects (preset slots: NPCs, captives, bosses): bank 3 $44B0 + 2*area -> [count][state word]*count; bit-15 states run in the
  // area's overlay bank (5: areas 6 10 107 110 113, 4: 100 101 108 111 112 114, else 3), other words in bank 1 / bank 0.
  const PRESET_TABLE = 0x44B0, OVERLAY_5 = new Set([6, 10, 107, 110, 113]), OVERLAY_4 = new Set([100, 101, 108, 111, 112, 114]);
  const presetBank = (area, w) => (w & 0x8000 ? [OVERLAY_5.has(area) ? 5 : OVERLAY_4.has(area) ? 4 : 3, w & 0x7FFF] : [w >= 0x4000 ? 1 : 0, w]);
  // every distinct preset state, sorted by (bank, address): { bank, addr, word, users: [[area, slot]], null, ...like a type }
  function presetInfo(rom) {
    const base = 3 * 0x4000 - 0x4000, seen = new Map();
    for (let a = 0; a < 125; a++) {
      const p = rom[base + PRESET_TABLE + 2 * a] | (rom[base + PRESET_TABLE + 2 * a + 1] << 8), o = base + p;
      for (let i = 0; i < rom[o]; i++) {
        const w = rom[o + 1 + 2 * i] | (rom[o + 2 + 2 * i] << 8), [bank, addr] = presetBank(a, w), k = bank * 0x10000 + addr;
        if (!seen.has(k)) seen.set(k, { bank, addr, word: w, users: [] });
        seen.get(k).users.push([a, i]);
      }
    }
    return [...seen.keys()].sort((x, y) => x - y).map(k => {
      const v = seen.get(k);
      if (v.bank === 0 && v.addr === NULL_HANDLER) return { bank: v.bank, addr: v.addr, word: v.word, users: v.users, null: true };
      return Object.assign({ word: v.word, users: v.users, null: false }, withChildren(rom, v.bank, v.addr));
    });
  }

  // sword swings that bring `health` to 0: SwingHit subtracts 2 x SwingPower ($C0AB, 2 at the start), the hit reaction kills at 0
  const swings = (health, power = 2) => Math.max(1, Math.ceil(health / (2 * power)));

  // every editable byte of the type's stats: [{ key, field, offset, value, child }] (child = the child state's address or null).
  // key = 'H' / 'C' + ROM offset (one byte can be shared by several types: $59 / $56 and $63 / $64 run the same instructions)
  function statSites(info) {
    const out = [], add = (slot, child) => ['health', 'contact', 'direct'].forEach(f => (slot[f] || []).forEach(s => {
      const field = f === 'health' ? 'health' : 'contact';
      if (s.offset !== null) out.push({ key: (f === 'health' ? 'H' : 'C') + s.offset.toString(16).toUpperCase(), field, offset: s.offset, value: s.value, child, via: s.via });
    }));
    add(info, null); (info.children || []).forEach(c => add(c, c.addr));
    return out;
  }

  // summary for the UI: { health, contact, swings, healthRead, contactRead, kind } (values of the first site; null = not set)
  function summary(info, power = 2) {
    if (!info || info.null) return { kind: 'none' };
    const h = info.health.find(s => s.value !== null), c = info.contact.find(s => s.value !== null) || (info.direct || [])[0];
    const hr = info.reads.health.length > 0, cr = info.reads.contact.length > 0 || (info.direct || []).length > 0;
    const kind = h ? 'monster' : (c || info.children.length) ? 'hazard' : 'logic';
    return { kind, health: h ? h.value : null, contact: c ? c.value : null, swings: h && hr ? swings(h.value, power) : null, healthRead: hr, contactRead: cr };
  }

  const api = { TYPE_TABLE, TYPE_COUNT, NULL_HANDLER, codeWindow, firstState, readers, typeInfo, presetInfo, presetBank, swings, statSites, summary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLTC = api;
})(typeof self !== 'undefined' ? self : this);
