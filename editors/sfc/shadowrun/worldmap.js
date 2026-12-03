/* World map: the graph of how the room records connect (docs/formats/WORLDMAP.md). Port of tools/worldmap.py
   (build) + a deterministic force layout. Exports root.SRW. */
(function (root) {
  'use strict';
  const TRANS = { 86: [1, 0], 84: [3, 0], 125: [5, 3] };
  const TALK = { 181: [2, 0], 149: [2, 0] };
  const PUSH_IMM = ['PUSHB', 'PUSHSB', 'PUSHW'];

  function scriptFacts(rom, V) {
    return V.scripts(rom).map(sc => {
      const { insns } = V.walk(rom, sc);
      const order = [...insns.keys()].sort((a, b) => a - b);
      const f = { calls: new Set(), trans: [], talk: new Set() };
      order.forEach((o, k) => {
        const ins = insns.get(o);
        if (ins.kind === 'S') f.calls.add(ins.val);
        if (ins.kind !== 'N' || (!TRANS[ins.val] && !TALK[ins.val])) return;
        const [n, idx] = TRANS[ins.val] || TALK[ins.val];
        const p = k >= n ? insns.get(order[k - n + idx]) : null;
        const c = p && PUSH_IMM.includes(p.name) ? p.val : null;
        if (TRANS[ins.val]) f.trans.push([ins.val, c]);
        else if (c !== null) f.talk.add(c);
      });
      return f;
    });
  }

  // loc = SRL.parse(rom), V = SRV (scripts.js), T = SRT (text.js, for the dialogue records' scripts)
  // pre = { facts, recScripts } (optional, from scriptFacts / T.dialogueRecords) so repeated builds do not re-walk all scripts
  function build(rom, loc, V, T, pre) {
    const entRoom = new Map();
    for (const e of loc.entrances) if (e && loc.rooms.has(e.room)) entRoom.set(e.index, e.room);
    const facts = pre ? pre.facts : scriptFacts(rom, V);
    const recScripts = pre ? pre.recScripts : T.dialogueRecords(rom).map(r => [...new Set(r.ents.filter(e => e.script !== null).map(e => e.script))].sort((a, b) => a - b));
    const edges = new Map();
    const add = (kind, src, ent, via) => {
      if (!entRoom.has(ent)) return;
      const key = kind + '|' + src + '|' + entRoom.get(ent) + '|' + ent;
      if (!edges.has(key)) edges.set(key, { kind, from: src, to: entRoom.get(ent), entrance: ent, scripts: new Set() });
      if (via !== undefined) edges.get(key).scripts.add(via);
    };
    const attributed = new Set();
    for (const [addr, r] of loc.rooms) {
      for (const e of r.exits) add('exit', addr, e.entrance);
      const roots = r.things.map(t => loc.things[t.thing].script).concat(r.triggers.map(t => t.script));
      const seen = new Set(), recs = new Set(), todo = roots.slice();
      while (todo.length) {
        const s = todo.pop();
        if (seen.has(s) || s >= facts.length) continue;
        seen.add(s);
        for (const c of facts[s].calls) todo.push(c);
        for (const rec of facts[s].talk) if (rec < recScripts.length && !recs.has(rec)) { recs.add(rec); for (const x of recScripts[rec]) todo.push(x); }
      }
      for (const s of seen) for (const [, ent] of facts[s].trans) if (ent !== null) { add('script', addr, ent, s); attributed.add(s); }
    }
    const es = [...edges.values()].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || a.from - b.from || a.to - b.to || a.entrance - b.entrance);
    for (const e of es) e.scripts = [...e.scripts].sort((a, b) => a - b);
    const rooms = [...loc.rooms.keys()].sort((a, b) => a - b);
    const parent = new Map(rooms.map(a => [a, a]));
    const find = a => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    for (const e of es) parent.set(find(e.from), find(e.to));
    const comps = new Map();
    for (const a of rooms) { const k = find(a); if (!comps.has(k)) comps.set(k, []); comps.get(k).push(a); }
    const components = [...comps.values()].map(c => c.sort((a, b) => a - b)).sort((a, b) => b.length - a.length || a[0] - b[0]);
    const uniq = k => [...new Set(es.filter(e => e.kind === k).map(e => e.entrance))].sort((a, b) => a - b);
    const unattributed = [];
    let nonconst = 0;
    facts.forEach((f, i) => {
      if (f.trans.some(([, c]) => c !== null) && !attributed.has(i)) unattributed.push(i);
      for (const [, c] of f.trans) if (c === null) nonconst++;
    });
    return { rooms, edges: es, components, exit_targets: uniq('exit'), script_targets: uniq('script'),
      unattributed_scripts: unattributed, nonconst_calls: nonconst };
  }

  // deterministic force layout (Fruchterman-Reingold per component, components in a grid). Returns Map(room -> [x, y]).
  function layout(g, opts) {
    opts = opts || {};
    const gap = opts.gap || 260, iters = opts.iters || 350;
    const pos = new Map();
    const parts = [];
    g.components.forEach(comp => {
      const idx = new Map();
      const n = comp.length;
      const side = Math.sqrt(n) * gap;
      const P = comp.map((a, i) => { const ang = i * 2.399963, r = gap * 0.5 * Math.sqrt(i + 1); return [r * Math.cos(ang), r * Math.sin(ang)]; });
      comp.forEach((a, i) => idx.set(a, i));
      const E = g.edges.filter(e => idx.has(e.from) && e.from !== e.to).map(e => [idx.get(e.from), idx.get(e.to)]);
      const k = gap * 0.9;
      let t = side / 8;
      for (let it = 0; it < iters && n > 1; it++) {
        const D = P.map(() => [0, 0]);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          let dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2);
          const f = (k * k) / d, fx = dx / d * f, fy = dy / d * f;
          D[i][0] += fx; D[i][1] += fy; D[j][0] -= fx; D[j][1] -= fy;
        }
        for (const [a, b] of E) {
          const dx = P[a][0] - P[b][0], dy = P[a][1] - P[b][1], d = Math.sqrt(dx * dx + dy * dy) || 0.01, f = (d * d) / k;
          D[a][0] -= dx / d * f; D[a][1] -= dy / d * f; D[b][0] += dx / d * f; D[b][1] += dy / d * f;
        }
        for (let i = 0; i < n; i++) {
          const d = Math.sqrt(D[i][0] ** 2 + D[i][1] ** 2) || 0.01, m = Math.min(d, t);
          P[i][0] += D[i][0] / d * m; P[i][1] += D[i][1] / d * m;
        }
        t *= 0.985;
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      parts.push({ comp, P, x0, y0, w: x1 - x0 + gap, h: y1 - y0 + gap });
    });
    // the biggest component at the origin, the others packed in rows below it
    const place = (part, ox, oy) => part.comp.forEach((a, i) => pos.set(a, [part.P[i][0] - part.x0 + ox, part.P[i][1] - part.y0 + oy]));
    place(parts[0], 0, 0);
    const maxW = Math.max(parts[0].w, 4 * gap);
    let x = 0, y = parts[0].h + gap * 0.5, rowH = 0, W = parts[0].w;
    for (const part of parts.slice(1)) {
      if (x > 0 && x + part.w > maxW) { x = 0; y += rowH; rowH = 0; }
      place(part, x, y);
      x += part.w; rowH = Math.max(rowH, part.h); W = Math.max(W, x);
    }
    return { pos, width: W, height: y + rowH };
  }

  root.SRW = { build, layout, scriptFacts };
  if (typeof module !== 'undefined') module.exports = root.SRW;
})(typeof window !== 'undefined' ? window : globalThis);
