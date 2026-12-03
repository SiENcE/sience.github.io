// Places of Shadowrun (Genesis): names of the districts and doors, and the location code $1F5CA that runs before a door
// is used (conversations, scene pictures, shut doors). Port of tools/srplace.py (node tools/test_data.js proves
// JS == Python). Format: docs/formats/MAPS.md "Places". No game data in here: everything is read from the ROM.
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.SRD;
  const disassembler = () => (typeof require !== 'undefined' ? require('./m68k.js') : root.SRM);

  const DISTRICT_PHRASES = 0x0F1E58, DISTRICTS = 7, PHRASE_SKIP = 3, DOOR_NAMES = 0x0F1F1A, NAMED_AREAS = 6, DOORS_MAX = 16;
  const CHAIN = 0x01F5CA, CONVERSATION = 0x01F246, RUN_ROUTINE = 0x01EEDC;
  const TABLES = new Map([[RUN_ROUTINE, [0x0F3E56, 6, null]], [0x053A78, [0x15FD5C, 23, ['d1', 0xFFFC1E]]]]);
  const AREA = 0xFFFBF8, DOOR = 0xFFFBF9, RUN_STATE = 0xFFF0D5, SCENE_FROM_VARIANT = 0xFFF0B5, VARIANT = 0xFFF0B4, VARIANT_SCENES = 0x12D0EC;
  const TARGETS = new Set([0xFFFBEE, 0xFFFBEF, 0xFFFBF1, 0xFFFBF2]), RANDOM = 0x000D3A, UNKNOWN = [-1, 0, 1];
  const NEG = { eq: 'ne', ne: 'eq', lt: 'ge', ge: 'lt', gt: 'le', le: 'gt', lo: 'hs', hs: 'lo', hi: 'ls', ls: 'hi' };
  const BRANCH = { eq: 'eq', ne: 'ne', mi: 'lt', pl: 'ge', lt: 'lt', ge: 'ge', gt: 'gt', le: 'le', cs: 'lo', cc: 'hs', hi: 'hi', ls: 'ls' };
  const LIMIT = 40000;
  const LINKED = [6, 7, 8, 9, 44, 45, 46, 47, 48, 49], REGION = 6;
  const SCENE_W = 7, SCENE_H = 9, SCENE_TILES = 0x57A0, SCENE_PRIORITY = 0x6000;
  const unpacker = () => (typeof require !== 'undefined' ? require('./maps.js') : root.SRMAP);

  const s8 = v => { v &= 0xFF; return v & 0x80 ? v - 256 : v; };
  const holds = (op, a, b) => ({ eq: a === b, ne: a !== b, lt: a < b, ge: a >= b, gt: a > b, le: a <= b, lo: a < b, hs: a >= b, hi: a > b, ls: a <= b })[op];
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const has = (list, x) => list.some(y => same(y, x));

  // District phrases and door names, as ROM addresses (see srplace.names).
  function names(d, strings) {
    const districts = [];
    for (let k = 0; k < DISTRICTS; k++) {
      const p = D.u32(d, DISTRICT_PHRASES + 4 * k);
      districts.push({ area: k, phrase: p, name: p + PHRASE_SKIP, len: Math.max(0, (D.stringLen(d, p) || 0) - PHRASE_SKIP - 2) });
    }
    const lists = Array.from({ length: NAMED_AREAS }, (_, k) => D.u32(d, DOOR_NAMES + 4 * k)), doors = [];
    lists.forEach((t, k) => {
      let n = 0, end = t + 4 * DOORS_MAX;
      while (t + 4 * n < end && strings.has(D.u32(d, t + 4 * n))) {
        const v = D.u32(d, t + 4 * n);
        doors.push([k, n, v, t + 4 * n]);
        if (v > t) end = Math.min(end, v);
        n++;
      }
    });
    const count = new Map();
    for (const [k, , a] of doors) { if (!count.has(a)) count.set(a, new Set()); count.get(a).add(k); }
    return { districts, doors: doors.map(([k, n, a, s]) => ({ area: k, door: n, name: a, site: s, placeholder: count.get(a).size > 1 })) };
  }

  // The routines the location code calls, in order.
  function chain(d) {
    const M = disassembler(), out = [];
    for (let a = CHAIN; ;) {
      const [ln, , , info] = M.dis(d, a);
      if (info.kind === 'ret') return out;
      if (info.kind === 'call' && info.target !== null) out.push(info.target);
      a += ln;
    }
  }

  // RAM bytes the conversation from `node` may write, through the actions it can reach: Map address -> [values].
  function reachWrites(P, node) {
    const seen = new Set(), todo = [node], codes = new Set();
    while (todo.length) {
      const a = todo.pop();
      if (seen.has(a) || !P.nodes.has(a)) continue;
      seen.add(a);
      for (const x of P.nodes.get(a).next) {
        if (x >= D.END_CODE) todo.push(x);
        else if (!codes.has(x)) { codes.add(x); for (const e of P.actions[x].effects) if (e[0] === 'node') todo.push(e[1]); }
      }
    }
    const out = new Map();
    for (const c of [...codes].sort((x, y) => x - y)) for (const e of P.actions[c].effects) {
      if (e[0] !== 'write') continue;
      if (!out.has(e[1])) out.set(e[1], []);
      const vs = out.get(e[1]);
      for (const v of e[2] === null ? UNKNOWN : [s8(e[2])]) if (!vs.includes(v)) vs.push(v);
    }
    return out;
  }

  // Every path through one routine of the location code (see srplace.walk).
  function walk(d, P, rootAddr, kind, regs0) {
    const M = disassembler(), entries = [], variants = [], marks = [];
    const start = { pc: rootAddr, area: null, door: null, notArea: [], notDoor: [], vars: new Map(), regs: Object.assign({}, regs0), cc: null, conds: [],
      effects: [], writes: [], sites: {}, tested: new Map(), d6: 0, rec: null, then: [] };
    const todo = [start];
    let steps = 0;
    const copy = s => Object.assign({}, s, { notArea: s.notArea.slice(), notDoor: s.notDoor.slice(), conds: s.conds.slice(), effects: s.effects.slice(),
      writes: s.writes.slice(), then: s.then.slice(), vars: new Map(s.vars), regs: Object.assign({}, s.regs), sites: Object.assign({}, s.sites), tested: new Map(s.tested) });
    const effect = (s, e) => { const lst = s.rec !== null ? s.then : s.effects; if (!has(lst, e)) lst.push(e); };
    const bitOf = (v, size, n) => { n %= 8 * size; return [v + size - 1 - Math.floor(n / 8), n % 8]; };
    const reg = (s, r) => s.regs[r] || [null];

    function fork(s, op, target) {
      const cc = s.cc, out = [];
      for (const taken of [true, false]) {
        const t = copy(s), o = taken ? op : NEG[op];
        t.pc = taken ? target : null;
        if (cc === null) t.conds.push(['?', s.pc, taken ? 1 : 0]);
        else if (cc[0] === 'area' || cc[0] === 'door') {
          const key = cc[0], no = key === 'area' ? 'notArea' : 'notDoor';
          if (o === 'eq') {
            if ((t[key] !== null && t[key] !== cc[1]) || t[no].includes(cc[1])) continue;
            t[key] = cc[1];
          } else if (o === 'ne') {
            if (t[key] === cc[1]) continue;
            if (t[key] === null && !t[no].includes(cc[1])) t[no].push(cc[1]);
          } else t.conds.push(['cmp', key === 'area' ? AREA : DOOR, o, cc[1]]);
        } else if (cc[0] === 'tst') {
          const vs = (t.vars.has(cc[1]) ? t.vars.get(cc[1]) : UNKNOWN).filter(v => holds(o, v, 0));
          if (!vs.length) continue;
          t.vars.set(cc[1], vs);
          if (t.rec === null) t.tested.set(cc[1], vs);
        } else if (cc[0] === 'd6') {
          if (t.d6 !== null && !holds(o, t.d6, 0)) continue;
        } else if (cc[0] === 'bit') {
          const want = o === 'eq' ? 0 : 1;
          if (has(t.conds, ['flag', cc[1], cc[2], 1 - want])) continue;
          if (!has(t.conds, ['flag', cc[1], cc[2], want])) t.conds.push(['flag', cc[1], cc[2], want]);
        } else if (cc[0] === 'same') {
          if (o === 'eq') t.conds.push(['same', cc[1], cc[2]]);
          else if (o !== 'ne') t.conds.push(['?', s.pc, taken ? 1 : 0]);
        } else if (cc[0] === 'cmp') t.conds.push(['cmp', cc[1], o, cc[2]]);
        else if (cc[0] === 'rand') t.conds.push(['random', cc[1], o, cc[2]]);
        out.push(t);
      }
      return out;
    }
    function finish(s) {
      if (s.rec !== null) {
        const e = entries[s.rec], out = s.d6 === null ? 'unknown' : s.d6 < 0 ? 'stay' : 'enter';
        if (!e.outs.includes(out)) e.outs.push(out);
        for (const x of s.then) if (!has(e.then, x)) e.then.push(x);
      } else {
        for (const [addr, v] of s.writes) {
          const x = [s.area, s.door, v];
          if (addr === VARIANT && x[0] !== null && x[1] !== null && !has(variants, x)) variants.push(x);
          const m = { routine: rootAddr, conds: s.conds, run: s8(v), types: null };
          if (addr === RUN_STATE && !has(marks, m)) marks.push(m);
        }
      }
    }

    while (todo.length) {
      let s = todo.pop();
      while (s.pc !== null && steps < LIMIT) {
        steps++;
        const a = s.pc, [ln, mn, ops, info] = M.dis(d, a), k = info.kind, target = info.target, nxt = a + ln;
        const o = D.splitOps(ops), parts = mn.split('.'), base = parts[0];
        const size = { b: 1, w: 2, l: 4 }[parts[parts.length - 1]] || 2;
        let src = o.length ? o[0] : '', dst = o.length ? o[o.length - 1] : '';
        let sa = D.opAbs(src), da = D.opAbs(dst), si = D.opImm(src);
        if (k === 'ret' || k === 'bad') { finish(s); break; }
        if (k === 'branch' && !mn.startsWith('bra') && !mn.startsWith('bsr')) {
          const cond = BRANCH[mn.slice(1).split('.')[0]];
          if (cond === undefined) { finish(s); break; }
          s.pc = a;
          const forks = fork(s, cond, target);
          for (const t of forks) if (t.pc === null) t.pc = nxt;
          if (!forks.length) break;
          s = forks[forks.length - 1];
          for (const t of forks.slice(0, -1)) todo.push(t);
          continue;
        }
        if (k === 'call') {
          if (target === CONVERSATION) {
            const node = reg(s, 'a0')[0] === 'imm' ? s.regs.a0[1] : null, scene = reg(s, 'a5')[0] === 'imm' ? s.regs.a5[1] : null;
            const rec = { routine: rootAddr, kind, types: null, call: a, area: s.area, door: s.door, run: null, conds: [], node,
              nodeSite: s.sites.a0 === undefined ? null : s.sites.a0, scene, sceneSite: s.sites.a5 === undefined ? null : s.sites.a5,
              variant: false, effects: s.effects.slice(), writes: s.writes.map(w => w.slice()), outs: [], then: [] };
            const rv = s.tested.get(RUN_STATE);
            if (rv !== undefined && rv.length === 1) rec.run = rv[0];
            for (const c of s.conds) rec.conds.push(c.slice());
            for (const [addr, vs] of s.tested) if (addr !== RUN_STATE) rec.conds.push(['sign', addr, vs.slice()]);
            rec.variant = s.writes.some(w => w[0] === SCENE_FROM_VARIANT && w[1]);
            entries.push(rec);
            if (s.rec !== null) { effect(s, ['next', entries.length - 1]); finish(s); }
            s.rec = entries.length - 1;
            s.then = [];
            if (rec.node !== null) for (const [addr, vs] of reachWrites(P, rec.node)) {
              const cur = s.vars.has(addr) ? s.vars.get(addr) : UNKNOWN.slice();
              s.vars.set(addr, cur.concat(vs.filter(v => !cur.includes(v))));
            }
          } else if (target === RANDOM) {
            const r = reg(s, 'd1');
            s.regs.d0 = ['random', r[0] === 'imm' ? r[1] : null];
            delete s.regs.d1;
          } else {
            effect(s, ['call', target]);
            delete s.regs.d0; delete s.regs.d1;
          }
          s.cc = null; s.pc = nxt;
          continue;
        }
        if (k === 'jump' || mn.startsWith('bra')) {
          if (target === null) { finish(s); break; }
          s.pc = target;
          continue;
        }
        // flag-setting instructions we model
        let cc = null;
        if (base === 'cmpi' || base === 'cmp') {
          if (si !== null && da === AREA) cc = ['area', si];
          else if (si !== null && da === DOOR) cc = ['door', si];
          else if (si !== null && da !== null && da >= 0xFF0000) cc = ['cmp', da, si];
          else if (si !== null && D.isReg(dst) && reg(s, dst)[0] === 'random') cc = ['rand', s.regs[dst][1], si];
          else if (TARGETS.has(sa) && D.isReg(dst) && reg(s, dst)[0] === 'var' && (s.regs[dst][1] === AREA || s.regs[dst][1] === DOOR)) cc = ['same', s.regs[dst][1], sa];
        } else if (base === 'tst') {
          if (sa !== null && sa >= 0xFF0000) cc = ['tst', sa];
          else if (src === 'd6') cc = ['d6'];
        } else if (['btst', 'bset', 'bclr', 'bchg'].includes(base) && si !== null) {
          let where = null;
          if (da !== null) where = [da, si % 8];
          else { const r = reg(s, dst); if (r[0] === 'var') where = bitOf(r[1], r[2], si); }
          if (where !== null) {
            if (base === 'btst') cc = ['bit', where[0], where[1]];
            else effect(s, [base === 'bset' ? 'set' : 'clear', where[0], where[1]]);
          }
        }
        s.cc = cc;
        // data flow
        if (base === 'lea' && D.isReg(dst)) {
          s.regs[dst] = sa !== null ? ['imm', sa] : [null];
          s.sites[dst] = a;
        } else if (['move', 'moveq', 'movea', 'clr'].includes(base)) {
          if (base === 'clr') { si = 0; sa = null; dst = src; da = D.opAbs(src); }
          if (dst === 'd6') s.d6 = si === null ? null : si & 0x8000 ? (si & 0xFFFF) - 0x10000 : si & 0xFFFF;
          if (D.isReg(dst)) {
            if (si !== null) s.regs[dst] = ['imm', si];
            else if (sa !== null && sa >= 0xFF0000) s.regs[dst] = ['var', sa, size];
            else delete s.regs[dst];
          } else if (da !== null && da >= 0xFF0000) {
            if (si !== null) {
              s.vars.set(da + size - 1, [s8(si)]);
              s.writes = s.writes.filter(w => w[0] !== da).concat([[da, si]]);
            } else if (!(D.isReg(src) && reg(s, src)[0] === 'var' && s.regs[src][1] === da)) s.vars.delete(da);
          }
        } else if (!['cmp', 'cmpi', 'cmpa', 'tst', 'btst', 'bset', 'bclr', 'bchg'].includes(base) && D.isReg(dst)) delete s.regs[dst];
        s.pc = nxt;
      }
    }
    for (const e of entries) {
      e.after = e.outs.length === 1 ? e.outs[0] : e.outs.length ? 'choice' : 'stay';
      delete e.outs;
    }
    return [entries, variants, marks];
  }

  // Names, location entries, scene variants and run marks (see srplace.places).
  function places(d, P) {
    const nm = names(d, P.strings), entries = [], variants = [], marks = [], roots = [];
    for (const r of chain(d)) {
      let todo = [], kind, regs0;
      if (TABLES.has(r)) {
        const [table, n, rg] = TABLES.get(r);
        for (let i = 0; i < n; i++) { const h = D.u32(d, table + 4 * i); if (!roots.includes(h) && !todo.includes(h)) todo.push(h); }
        kind = r === RUN_ROUTINE ? 'run' : 'story';
        regs0 = rg ? { [rg[0]]: ['var', rg[1], 4] } : {};
      } else { todo = [r]; kind = 'door'; regs0 = {}; }
      for (const h of todo) {
        roots.push(h);
        const [e, v, m] = walk(d, P, h, kind, regs0);
        if (kind === 'run') {
          const [table, n] = TABLES.get(r), types = [];
          for (let i = 0; i < n; i++) if (D.u32(d, table + 4 * i) === h) types.push(i);
          for (const x of e.concat(m)) x.types = types;
        }
        entries.push(...e);
        for (const x of v) if (!has(variants, x)) variants.push(x);
        marks.push(...m);
      }
    }
    const scenes = [];
    for (let a = VARIANT_SCENES; D.u32(d, a) && scenes.length < 16; a += 4) scenes.push(D.u32(d, a));
    return { districts: nm.districts, doors: nm.doors, entries, variants, variantScenes: scenes, marks, roots };
  }

  // The tile map format of $1728 (see srplace.tilemap): name-table words, row by row.
  function tilemap(d, a, width = SCENE_W, rows = SCENE_H) {
    const base = D.u16(d, a), out = [];
    a += 2;
    while (out.length < width * rows) {
      const c = d[a++];
      if (c === 0) break;
      const n = c & 0x1F;
      if (c > 0xC0) {
        for (let i = Math.max(n, 1); i > 0; i--) {
          let v;
          if (c & 0x20) { v = D.u16(d, a); a += 2; } else v = d[a++];
          out.push((v + base) & 0xFFFF);
        }
      } else {
        const step = c > 0x80 ? 1 : c > 0x40 ? 0 : -1;
        let v = 0;
        if (c & 0x20) v = d[a++] << 8;
        v = (v | d[a++]) + base;
        for (let i = 0; i <= n; i++) { out.push(v & 0xFFFF); v += step; }
      }
    }
    return out.slice(0, width * rows);
  }
  // A scene picture (see srplace.scene).
  function scene(d, header) {
    const pal = D.u32(d, header), tiles = D.u32(d, header + 4), mp = D.u32(d, header + 8);
    return { header, palette: Array.from({ length: 16 }, (_, i) => D.u16(d, pal + 2 * i)), paletteAddr: pal, tilesAddr: tiles,
      tiles: unpacker().unpack(d, tiles), mapAddr: mp, cells: tilemap(d, mp) };
  }
  // The picture as palette indices 0-15, 56 x 72.
  function scenePixels(sc) {
    const w = 8 * SCENE_W, h = 8 * SCENE_H, out = new Uint8Array(w * h), first = SCENE_TILES / 32, n = sc.tiles.length >> 5;
    sc.cells.forEach((v, i) => {
      const t = (v & 0x7FF) - first;
      if (t < 0 || t >= n) return;
      const ox = 8 * (i % SCENE_W), oy = 8 * Math.floor(i / SCENE_W);
      for (let y = 0; y < 8; y++) {
        const row = 32 * t + 4 * (v & 0x1000 ? 7 - y : y);
        for (let x = 0; x < 8; x++) {
          const sx = v & 0x800 ? 7 - x : x, b = sc.tiles[row + (sx >> 1)];
          out[(oy + y) * w + ox + x] = sx & 1 ? b & 15 : b >> 4;
        }
      }
    });
    return out;
  }
  // Every scene header the location code uses, sorted.
  const sceneHeaders = pl => [...new Set(pl.entries.filter(e => e.scene !== null && !e.variant).map(e => e.scene).concat(pl.variantScenes))].sort((x, y) => x - y);

  // ---- runs (see srplace.runs): the generator $1E69C, its offers, kinds, target lists and givers
  const RUN_GENERATOR = 0x01E69C, GIVERS = 5, GIVER_AREAS_SITE = 0x00ED2E, GIVER_AREA_FIRST = 10, LEVEL = 0xFF018C, RUN_KINDS = 13;
  const SETUPS = new Map([
    [0x01E744, ['area', { giver0: 0x01E759, n: 0x01E761 }]],
    [0x01E9C0, ['doors', { giver0: 0x01E9CF, areas: 0x01E9D9, per: 0x01E9EA, table: 0x01EA02 }]],
    [0x01EC56, ['pairs', { n: 0x01EC57, table: 0x01EC64 }]],
    [0x01E810, ['pairs', { n: 0x01E811, table: 0x01E814 }]],
    [0x01E81C, ['pairs', { n: 0x01E81D, table: 0x01E820, kinds4: [0x01E827, 0x01E833], type4: 0x01E83F, type5: 0x01E84B }]],
    [0x01E7D0, ['fixed', { area: 0x01E7D3, door: 0x01E7DB, kinds4: [0x01E7E3, 0x01E7EF], type4: 0x01E7FB, type5: 0x01E807 }]],
    [0x01ED18, ['special', { type: 0x01EDEB }]], [0x01ED24, ['special', { type: 0x01EDEB }]], [0x01ED2C, ['special', { type: 0x01EDEB }]],   // move.b #6,$FFFBED
  ]);
  function runs(d) {
    const offersAt = D.u32(d, RUN_GENERATOR + 0x10), setupAt = D.u32(d, RUN_GENERATOR + 0x0A), perGiver = d[RUN_GENERATOR + 0x1F];
    const giverSize = D.u16(d, RUN_GENERATOR + 0x2E), size = D.u16(d, RUN_GENERATOR + 0x32), offers = [];
    for (let g = 0; g < GIVERS; g++) for (let i = 0; i < perGiver; i++) {
      const a = offersAt + giverSize * g + size * i;
      offers.push({ giver: g, index: i, addr: a, kind: d[a], karma: d[a + 1], pay: D.u16(d, a + 2), range: D.u16(d, a + 4) });
    }
    const kinds = [], lists = [];
    let doorTable = null;
    for (let k = 0; k < RUN_KINDS; k++) {
      const h = D.u32(d, setupAt + 4 * k), [how, sites] = SETUPS.get(h) || ['special', {}];
      const x = { kind: k, handler: h, setup: how, type: k, targets: null, giver0: null, list: null };
      if (sites.type) x.type = d[sites.type];
      if (sites.kinds4) x.type = sites.kinds4.map(s => d[s]).includes(k) ? d[sites.type4] : d[sites.type5];
      if (how === 'area') {
        x.targets = Array.from({ length: d[sites.n] }, (_, a) => [a, null]);
        x.giver0 = [[d[sites.giver0], null]];
      } else if (how === 'doors') {
        const t = D.u32(d, sites.table), n = d[sites.areas], per = D.u16(d, sites.per), g0 = d[sites.giver0];
        doorTable = { addr: t, areas: n, per };
        x.targets = [];
        for (let a = 0; a < n; a++) for (let i = 0; i < per; i++) x.targets.push([a, d[t + per * a + i]]);
        x.giver0 = Array.from({ length: per }, (_, i) => [g0, d[t + per * g0 + i]]);
      } else if (how === 'pairs') {
        const t = D.u32(d, sites.table), n = d[sites.n];
        x.targets = Array.from({ length: n }, (_, i) => [d[t + 2 * i], d[t + 2 * i + 1]]);
        x.list = t;
        if (!lists.some(l => l.addr === t)) lists.push({ addr: t, n });
      } else if (how === 'fixed') x.targets = [[d[sites.area], d[sites.door]]];
      kinds.push(x);
    }
    for (const l of lists) l.kinds = kinds.filter(x => x.list === l.addr).map(x => x.kind);
    lists.sort((p, q) => p.addr - q.addr);
    const giverAreas = D.u32(d, GIVER_AREAS_SITE + 2), givers = [];
    for (let g = 0; g < GIVERS; g++) {
      let areas = [];
      for (let i = 1; i < 11; i++) if (d[giverAreas + i] === g) areas.push(GIVER_AREA_FIRST + i);
      if (g === d[0x00ED11] || g === d[0x00ED25]) areas = [GIVER_AREA_FIRST].concat(areas);
      givers.push({ giver: g, areas });
    }
    return { offers, kinds, lists, doorTable, givers, level: LEVEL };
  }
  function runTargets(rn, kind, giver) {
    const x = rn.kinds[kind];
    if (x.targets === null) return null;
    return giver === 0 && x.giver0 !== null ? x.giver0 : x.targets;
  }

  // What each area is called (see srplace.area_names): district, entrances (named doors leading there), the building
  // whose floor it is, or the region of the linked wilderness.
  function areaNames(pl, ways, nAreas) {
    const out = [];
    const nameOf = (k, n) => { const x = pl.doors.find(y => y.area === k && y.door === n && !y.placeholder); return x ? x.name : null; };
    for (let k = 0; k < nAreas; k++) {
      const district = pl.districts.find(x => x.area === k);
      const entrances = [];
      for (const w of ways) if (w[0] === 'door' && w[3] === k && w[1] !== k) { const a = nameOf(w[1], w[2]); if (a !== null && !has(entrances, [w[1], w[2], a])) entrances.push([w[1], w[2], a]); }
      out.push({ area: k, district: district ? district.area : null, entrances, floorOf: null, floor: 0, region: null });
    }
    for (const w of ways) if (w[0] === 'floor') {                  // floors follow each other: inherit the first one
      const x = out[w[3]], from = out[w[1]];
      if (x.floorOf === null && !x.entrances.length) { x.floorOf = from.floorOf === null ? w[1] : from.floorOf; x.floor = from.floor + 1; }
    }
    for (const k of LINKED) if (out[k].district === null && !out[k].entrances.length) out[k].region = REGION;
    return out;
  }

  const api = { DISTRICT_PHRASES, DISTRICTS, PHRASE_SKIP, DOOR_NAMES, CHAIN, CONVERSATION, RUN_STATE, VARIANT_SCENES, SCENE_W, SCENE_H, SCENE_TILES,
    SCENE_PRIORITY, names, chain, walk, places, areaNames, holds, tilemap, scene, scenePixels, sceneHeaders, RUN_GENERATOR, RUN_KINDS, runs, runTargets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRPL = api;
})(typeof self !== 'undefined' ? self : this);
