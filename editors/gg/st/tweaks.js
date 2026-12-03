// Game tweaks: verified code constants of Sylvan Tale, patched in place (the operand of one instruction each).
// Every site is described by its address, the instruction form (z80dis.js template) and the documented stock operand; a tweak is only
// offered when the user's ROM decodes to exactly that instruction with that value at every site (a different ROM / an already patched
// cart is refused). Sources: docs/DESIGN.md 3.5b (hero), 3.5d (sword, drops), 3.6 (loading). Nothing from the ROM is embedded: the
// stock values below are the constants documented there.
// Values: a number per tweak (all sites get it), except dropTable: [kind0, cut0, kind1, cut1, kind2, cut2, kind3, cut3, kind4]
// (MaybeDropItem: second random byte r < cut0 -> kind0, < cut1 -> kind1, ..., else kind4).
(function (root) {
  'use strict';
  const Z = typeof require !== 'undefined' ? require('./z80dis.js') : root.SYLZ;
  const BANK = 0x4000;
  const DROP_KINDS = { 0x33: 'small heal (9)', 0x34: 'heal (17)', 0x13: 'big heal', 0x1C: 'Apple' };   // the pickups MaybeDropItem gives (docs/TEXT.md 8)
  const MASKS = [0, 1, 3, 7, 15, 31, 63, 127, 255];                                                 // `and n` -> 1 kill in n+1 drops
  const site = (bank, addr, insn, stock, next) => ({ bank, addr, insn, stock, next: next || null });
  const TWEAKS = [
    { id: 'walkSpeed', group: 'Hero', label: 'Walk speed', unit: 'speed', min: 0x40, max: 0x800, sites: [site(0, 0x3333, 'ld hl,{}', 0x0200)],
      where: 'HeroStartWalk 0:$3333 ld hl,$0200 (8.8 fixed point, pixels per game tick: the hero runs every second video frame; the per-direction table makes $01FC on an axis)' },
    { id: 'dashSpeed', group: 'Hero', label: 'Dash speed', unit: 'speed', min: 0x40, max: 0x800, sites: [site(0, 0x33F3, 'ld hl,{}', 0x0300)],
      where: 'HeroStartDash 0:$33F3 ld hl,$0300' },
    { id: 'dashWindow', group: 'Hero', label: 'Dash window', unit: 'ticks', min: 0, max: 255, sites: [site(0, 0x332B, 'ld a,{}', 8, ['ld ({}),a', 0xC0AC])],
      where: 'HeroStartWalk 0:$332B ld a,$08 / ld (DashWindow),a: the facing direction pressed again while it counts down (one per game tick = 2 video frames) = dash (0 = no dash)' },
    { id: 'swingPower', group: 'Sword', label: 'Sword power', unit: 'n', min: 1, max: 63, sites: [site(2, 0x5061, 'ld a,{}', 2, ['ld ({}),a', 0xC0AB])],
      where: 'new-game init 2:$5061 ld a,$02 / ld (SwingPower),a; a swing deals 2x, the charged attack 4x (max 63). Nothing else changes it in the game; a save keeps its own value' },
    { id: 'startLife', group: 'Life', label: 'Starting life', unit: 'n', min: 1, max: 128, sites: [site(2, 0x5059, 'ld a,{}', 32, ['ld ({}),a', 0xC0A6])],
      where: 'new-game init 2:$5059 ld a,$20 / ld (MaxLife),a / ld (Life),a: maximum and current life of a new game (LIFEUP caps the maximum at 128; the HUD bar grows with it)' },
    { id: 'minLifeLoad', group: 'Life', label: 'Minimum life after loading', unit: 'n', min: 1, max: 255, sites: [site(2, 0x4B17, 'cp {}', 12), site(2, 0x4B1B, 'ld a,{}', 12)],
      where: 'LoadGame 2:$4B17 cp $0C / 2:$4B1B ld a,$0C (both bytes)' },
    { id: 'dropChance', group: 'Drops', label: 'Drop chance', unit: 'mask', allowed: MASKS, sites: [site(0, 0x2737, 'and {}', 3)],
      where: 'MaybeDropItem 0:$2737 and $03: a kill drops when Random & mask = 0' },
    { id: 'dropTable', group: 'Drops', label: 'Drop table', unit: 'table', sites: [
      site(0, 0x2743, 'ld d,{}', 0x33), site(0, 0x2745, 'cp {}', 0x64), site(0, 0x2749, 'ld d,{}', 0x34), site(0, 0x274B, 'cp {}', 0xB4),
      site(0, 0x274F, 'ld d,{}', 0x13), site(0, 0x2751, 'cp {}', 0xCD), site(0, 0x2755, 'ld d,{}', 0x1C), site(0, 0x2757, 'cp {}', 0xEC), site(0, 0x275B, 'ld d,{}', 0x33)],
      where: 'MaybeDropItem 0:$2743-$275C: ld d,KIND / cp CUT / jr c chain on a second random byte' },
  ];
  const byId = {}; TWEAKS.forEach(t => { byId[t.id] = t; });

  const romOff = (bank, a) => (a < BANK ? a : bank * BANK + (a & 0x3FFF));
  const reader = (rom, bank) => a => { a &= 0xFFFF; return a < BANK ? rom[a] : a < 0x8000 ? rom[bank * BANK + a - BANK] : 0; };
  // the operand of the instruction at the site: { value, offset (ROM offset of the operand), size } or { error }
  function operand(rom, s) {
    const rd = reader(rom, s.bank), ins = Z.decode(rd, s.addr);
    if (ins.text !== s.insn) return { error: `${s.bank}:$${hx(s.addr, 4)} is "${Z.render(ins)}", expected "${s.insn.replace('{}', fmt(s))}"` };
    const op = ins.ops[ins.ops.length - 1], size = op[0] === 'n16' ? 2 : 1;
    if (s.next) {
      const n = Z.decode(rd, s.addr + ins.length);
      if (n.text !== s.next[0] || n.ops[0][1] !== s.next[1]) return { error: `${s.bank}:$${hx(s.addr + ins.length, 4)} is "${Z.render(n)}", expected "${s.next[0].replace('{}', '$' + hx(s.next[1], 4))}"` };
    }
    return { value: op[1], offset: romOff(s.bank, s.addr) + ins.length - size, size };
  }
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
  const fmt = s => '$' + hx(s.stock, s.insn === 'ld hl,{}' ? 4 : 2);

  // which tweaks this ROM supports: { id: { ok, reason, stock: value, sites: [{ offset, size }] } }
  function read(rom) {
    const out = {};
    TWEAKS.forEach(t => {
      const ops = t.sites.map(s => operand(rom, s)), err = ops.find(o => o.error);
      const wrong = !err && t.sites.findIndex((s, k) => ops[k].value !== s.stock);
      out[t.id] = err ? { ok: false, reason: err.error }
        : wrong >= 0 ? { ok: false, reason: `${t.sites[wrong].bank}:$${hx(t.sites[wrong].addr, 4)} holds ${ops[wrong].value}, not the stock ${t.sites[wrong].stock} (a different or already patched ROM)` }
          : { ok: true, stock: stockValue(t), sites: ops.map(o => ({ offset: o.offset, size: o.size })) };
    });
    return out;
  }
  const stockValue = t => (t.id === 'dropTable' ? t.sites.map(s => s.stock) : t.sites[0].stock);
  const same = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]) : a === b);

  // problems that make the builder refuse a value
  function validate(id, v) {
    const t = byId[id]; if (!t) return ['unknown tweak ' + id];
    const int8 = x => Number.isInteger(x) && x >= 0 && x <= 255;
    if (t.id === 'dropTable') {
      if (!Array.isArray(v) || v.length !== 9 || !v.every(int8)) return ['drop table: 9 bytes expected'];
      const bad = [];
      [0, 2, 4, 6, 8].forEach(k => { if (!(v[k] in DROP_KINDS)) bad.push(`drop table: kind $${hx(v[k])} is not one of the drop pickups (${Object.keys(DROP_KINDS).map(x => '$' + hx(+x)).join(' ')})`); });
      for (let k = 3; k <= 7; k += 2) if (v[k] < v[k - 2]) bad.push('drop table: the cut values must not decrease');
      return bad;
    }
    if (!Number.isInteger(v)) return [`${t.label}: a whole number expected`];
    if (t.allowed && !t.allowed.includes(v)) return [`${t.label}: ${v} is not one of ${t.allowed.join(', ')}`];
    if (t.min !== undefined && (v < t.min || v > t.max)) return [`${t.label}: ${v} is outside ${t.min}-${t.max}`];
    return [];
  }

  // write the tweaks into `out` (a copy of `rom`); returns { errors, applied: [{ id, from, to }] }
  function apply(out, rom, tweaks, info) {
    const res = { errors: [], applied: [] };
    for (const id of Object.keys(tweaks || {})) {
      const t = byId[id], st = info[id], v = tweaks[id];
      if (!t) { res.errors.push('unknown tweak ' + id); continue; }
      if (!st.ok) { res.errors.push(`${t.label}: not available on this ROM: ${st.reason}`); continue; }
      if (same(v, st.stock)) continue;
      const bad = validate(id, v); if (bad.length) { res.errors.push(...bad); continue; }
      const vals = Array.isArray(v) ? v : t.sites.map(() => v);
      st.sites.forEach((s, k) => { out[s.offset] = vals[k] & 255; if (s.size === 2) out[s.offset + 1] = (vals[k] >> 8) & 255; });
      res.applied.push({ id, from: st.stock, to: v });
    }
    return res;
  }

  // what the values mean for the player
  const pxPerFrame = v => v / 256;
  function dropOdds(mask, table) {                 // [{ kind, p }] per kill (p in 0..1), mask = dropChance
    const chance = 1 / (mask + 1), cuts = [table[1], table[3], table[5], table[7], 256], out = [];
    let lo = 0;
    for (let k = 0; k < 5; k++) { const hi = Math.max(lo, cuts[k]), p = (hi - lo) / 256; const kind = table[2 * k]; const e = out.find(x => x.kind === kind); if (e) e.p += p * chance; else out.push({ kind, p: p * chance }); lo = hi; }
    return out;
  }

  const api = { TWEAKS, byId, DROP_KINDS, MASKS, read, validate, apply, same, stockValue, pxPerFrame, dropOdds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLTW = api;
})(typeof self !== 'undefined' ? self : this);
