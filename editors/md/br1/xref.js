// Cross references from the script listings: which module loads which map / wall set / regions, which scripts test a
// map event id, where monsters, items, pictures and shops are used. Inferred from the scripts (LOADFILES,
// LOADPIECES, PALETTE, NEWREGION, COMPARE [9AF9], LOADMONSTER, TREASURE, PICTURE, STORE).
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.BRD;

  function build(P) {
    const X = { mapModules: {}, wallsetOf: {}, regions: {}, events: {}, eventJumps: {}, monsters: {}, items: {}, pictures: {}, stores: {}, newecl: {}, palettes: {}, groups: {}, wallsetPal: {} };
    const push = (o, k, v) => (o[k] || (o[k] = [])).push(v);
    for (const m in P.modules) {
      const mod = P.modules[m], rows = mod.listing.filter(r => r.op !== undefined);
      let curMap = null;
      rows.forEach((r, i) => {
        const at = { module: +m, addr: r.addr };
        const imm = k => (r.ops[k] && r.ops[k][0] === 0) ? r.ops[k][1] : null;
        switch (r.name) {
          case 'LOADFILES': { const v = imm(0); if (v !== null && v !== 127) { curMap = v; push(X.mapModules, v, at); } break; }
          case 'LOADPIECES': { // wall-set group n / 3 selects the art pieces and area palette n / 3 ($3AD8 -> $158BA)
            const v = imm(0);
            if (v !== null && curMap !== null) { (X.wallsetOf[curMap] || (X.wallsetOf[curMap] = new Set())).add(v); }
            if (v !== null) { const g = Math.floor(v / 3), o = Object.assign({ how: 'LOADPIECES ' + v, map: curMap }, at); push(X.groups, g, o); push(X.palettes, g, o); }
            // a PALETTE p in the same straight-line block overrides the area palette (modules 31, 42, 43: LOADPIECES; VIEW 0,255; PALETTE p)
            if (v !== null && curMap !== null) for (let j = i + 1; j < Math.min(rows.length, i + 16) && !rows[j].label; j++) {
              const q = rows[j];
              if (['LOADPIECES', 'GOTO', 'EXIT', 'RETURN', 'NEWECL', 'ONGOTO', 'ENCEXIT'].includes(q.name) || /^IF/.test(q.name)) break;
              if (q.name === 'PALETTE' && q.ops[0][0] === 0) { (X.wallsetPal[curMap] || (X.wallsetPal[curMap] = {}))[v] = q.ops[0][1]; break; }
            }
            break;
          }
          case 'PALETTE': { const v = imm(0); if (v !== null) push(X.palettes, v, Object.assign({ how: 'PALETTE ' + v, map: curMap }, at)); break; }
          case 'NEWREGION':   // boundary wall, n, then n rectangles; one entry per rectangle (args = [bwall, n, x1, y1, x2, y2])
            if (curMap !== null && r.ops.every(o => o[0] === 0)) {
              const v = r.ops.map(o => o[1]);
              for (let k = 0; k < v[1]; k++) push(X.regions, curMap, Object.assign({ args: [v[0], v[1]].concat(v.slice(2 + 4 * k, 6 + 4 * k)), rect: k }, at));
            }
            break;
          case 'AND': {
            // event dispatch: AND [9AF9],63,[X] (either order) then ONGOTO/ONGOSUB [X], n, targets (0-based, handler $38EA):
            // a square whose event byte & 63 == v runs target v
            const a = r.ops[0], b = r.ops[1], d = r.ops[2];
            const ev = (a[0] === 1 && a[1] === 0x9AF9 && b[0] === 0) ? b[1] : (b[0] === 1 && b[1] === 0x9AF9 && a[0] === 0) ? a[1] : null;
            if (ev === null || curMap === null || d[0] !== 1) break;
            const isVar = o => o[0] === 1 && o[1] === d[1];
            for (let j = i + 1; j < Math.min(rows.length, i + 400); j++) {
              const q = rows[j];
              if ((q.name === 'ONGOTO' || q.name === 'ONGOSUB') && isVar(q.ops[0])) {
                q.ops.slice(2).forEach((t, v) => push(X.eventJumps, curMap + ':' + (v & ev), { module: +m, addr: t[1], via: q.addr, how: q.name, mask: ev }));
                break;
              }
              // chain: COMPARE [X],v / COMPAREAND [X],v,[9AFA],f  IFEQ  GOTO|GOSUB L
              if ((q.name === 'COMPARE' || q.name === 'COMPAREAND') && rows[j + 1] && rows[j + 1].name === 'IFEQ' && rows[j + 2] && (rows[j + 2].name === 'GOTO' || rows[j + 2].name === 'GOSUB')) {
                const [o0, o1] = q.ops, v = isVar(o0) && o1[0] === 0 ? o1[1] : isVar(o1) && o0[0] === 0 ? o0[1] : null;
                if (v !== null) {
                  let face = null;
                  if (q.name === 'COMPAREAND') { const [o2, o3] = q.ops.slice(2); if (o2[0] === 1 && o2[1] === 0x9AFA && o3[0] === 0) face = o3[1]; else if (o3[0] === 1 && o3[1] === 0x9AFA && o2[0] === 0) face = o2[1]; else continue; }
                  push(X.eventJumps, curMap + ':' + v, { module: +m, addr: rows[j + 2].ops[0][1], via: q.addr, how: rows[j + 2].name, mask: ev, facing: face });
                }
                continue;
              }
              // the chain ends where X is overwritten or the path ends unconditionally
              if (q.ops.length && q.ops[q.ops.length - 1][0] === 1 && q.ops[q.ops.length - 1][1] === d[1] && ['AND', 'SAVE', 'ADD', 'SUBTRACT', 'RANDOM', 'OR'].includes(q.name)) break;
              if (['EXIT', 'GOTO', 'RETURN', 'NEWECL', 'ENCEXIT'].includes(q.name) && !(rows[j - 1] && /^IF/.test(rows[j - 1].name))) break;
            }
            break;
          }
          case 'COMPARE': case 'COMPAREAND': {
            // COMPARE a, b: one side [9AF9] (event of the current square), the other an immediate
            const a = r.ops[0], b = r.ops[1];
            let ev = null;
            if (a[0] === 1 && a[1] === 0x9AF9 && b[0] === 0) ev = b[1];
            if (b[0] === 1 && b[1] === 0x9AF9 && a[0] === 0) ev = a[1];
            if (ev !== null && curMap !== null) push(X.events, curMap + ':' + ev, Object.assign({ how: r.name }, at));
            break;
          }
          case 'LOADMONSTER': { const v = imm(0); if (v !== null) push(X.monsters, v, Object.assign({ count: D.eclFmt(r.ops[1]) }, at)); break; }
          case 'TREASURE': for (const o of r.ops.slice(2)) if (o[0] === 0) push(X.items, o[1], Object.assign({ how: 'TREASURE' }, at)); break;
          case 'PICTURE': { const v = imm(0); if (v !== null) push(X.pictures, v, at); break; }
          case 'STORE': { const v = imm(0); if (v !== null) push(X.stores, v, at); break; }
          case 'NEWECL': { const v = imm(0); if (v !== null) push(X.newecl, v, at); break; }
        }
      });
    }
    for (const k in X.wallsetOf) X.wallsetOf[k] = [...X.wallsetOf[k]].sort((a, b) => a - b);
    overland(P, X, push);
    figures(P, X);
    // solar system: arriving at body k sets [979B] = k + 1, module 22 dispatches ONGOTO [979B] (0 = random encounter)
    X.arrivals = {};
    for (const m in P.modules) for (const r of P.modules[m].listing) {
      if (r.op === undefined || (r.name !== 'ONGOTO' && r.name !== 'ONGOSUB') || r.ops[0][0] !== 1 || r.ops[0][1] !== 0x979B) continue;
      r.ops.slice(2).forEach((t, k) => push(X.arrivals, k, { module: +m, addr: t[1], via: r.addr, how: r.name }));
    }
    return X;
  }

  // Scripted figures on the area maps (handlers $3ED0 / $3F00 / $3F1A / $3F54 -> $C1DE / $C20E): ADDFIGURE dir, dist,
  // figure, frame and ADDCORPSE dir, dist, figure are placed relative to the party (absolute direction dir of the step
  // table $146E0, distance dist + 1 cells), ADDFIGURE2 x, y, figure, frame / ADDCORPSE2 x, y, figure at a cell.
  // X.figureScenes[map] = [{ cell: [x, y] (the event square whose script reaches the line; null for absolute lines
  // reached from nowhere known), module, addr, name, ops }]: a flow walk from each event square's branch
  // (eventJumps) follows GOTO, both sides of IFs, GOSUB and ONGOTO targets until EXIT / ENCEXIT / NEWECL / RETURN.
  const FIG = { 0x53: 'ADDFIGURE', 0x54: 'ADDCORPSE', 0x55: 'ADDFIGURE2', 0x56: 'ADDCORPSE2' };
  function figures(P, X) {
    X.figureScenes = {};
    const reach = {};   // "module:addr" -> figure rows reached from there (cached)
    function walk(m, start) {
      const k = m + ':' + start; if (reach[k]) return reach[k];
      const rows = P.modules[m].listing.filter(r => r.op !== undefined), at = {}; rows.forEach((r, i) => { at[r.addr] = i; });
      const out = [], seen = new Set(), todo = [start];
      while (todo.length && seen.size < 2000) {
        const a = todo.pop(); if (seen.has(a) || at[a] === undefined) continue; seen.add(a);
        const i = at[a], r = rows[i], nx = rows[i + 1] ? rows[i + 1].addr : null, prevIf = i > 0 && rows[i - 1].op >= 0x16 && rows[i - 1].op <= 0x1B;
        if (FIG[r.op]) out.push(r);
        if (r.name === 'GOTO') { todo.push(r.ops[0][1]); if (prevIf && nx !== null) todo.push(nx); continue; }
        if (r.name === 'GOSUB') todo.push(r.ops[0][1]);
        if (r.name === 'ONGOTO' || r.name === 'ONGOSUB') r.ops.slice(2).forEach(t => todo.push(t[1]));
        if (['EXIT', 'ENCEXIT', 'NEWECL', 'RETURN'].includes(r.name) && !prevIf) continue;
        if (r.op >= 0x16 && r.op <= 0x1B && rows[i + 2]) todo.push(rows[i + 2].addr);
        if (nx !== null) todo.push(nx);
      }
      return (reach[k] = out);
    }
    for (const key in X.eventJumps) {
      const [map, ev] = key.split(':').map(Number);
      const mp = P.maps.maps[P.maps.ids.indexOf(map)]; if (!mp) continue;
      for (const j of X.eventJumps[key]) {
        const rows = walk(j.module, j.addr); if (!rows.length) continue;
        for (let c = 0; c < 256; c++) {
          const e = mp[512 + c]; if (!e || (e & (j.mask === undefined ? 0xFF : j.mask)) !== ev) continue;
          for (const r of rows) (X.figureScenes[map] || (X.figureScenes[map] = [])).push({ cell: [c & 15, c >> 4], module: j.module, addr: r.addr, name: r.name, ops: r.ops, via: j.addr, facing: j.facing });
        }
      }
    }
  }

  // Overland screens (VIEW 4,$71 Mars / 4,$72 Venus): the party's terrain class [97AD] (set by $CCB6 after every
  // step) is tested with ONGOTO/ONGOSUB [97AD] (0-based) or COMPARE [97AD],v + IFEQ + GOTO/GOSUB. Keys "view:class".
  // Start positions: SAVE x,[97B9] + SAVE y,[97BA]. Targets that only RETURN / EXIT are left out.
  function overland(P, X, push) {
    X.terrainJumps = {}; X.overlandStarts = {}; X.overlandModules = {};
    const isV = o => o && o[0] === 1 && o[1] === 0x97AD;
    for (const m in P.modules) {
      const rows = P.modules[m].listing.filter(r => r.op !== undefined), byAddr = {};
      rows.forEach((r, i) => { byAddr[r.addr] = i; });
      const v = rows.find(r => r.name === 'VIEW' && r.ops[0][0] === 0 && r.ops[0][1] === 4 && r.ops[1][0] === 0 && (r.ops[1][1] === 0x71 || r.ops[1][1] === 0x72));
      if (!v) continue;
      const view = v.ops[1][1];
      push(X.overlandModules, view, +m);
      const empty = a => { const r = rows[byAddr[a]]; return !r || r.name === 'RETURN' || r.name === 'EXIT'; };
      rows.forEach((r, i) => {
        if ((r.name === 'ONGOTO' || r.name === 'ONGOSUB') && isV(r.ops[0])) {
          const tg = r.ops.slice(2);
          tg.forEach((t, c) => { if (!empty(t[1])) push(X.terrainJumps, view + ':' + c, { module: +m, addr: t[1], via: r.addr, how: r.name }); });
          // ONGOTO out of range falls through to the next line ($38EA)
          const ov = (P.overland || []).find(o => o.view === view), nx = rows[i + 1];
          if (r.name === 'ONGOTO' && ov && nx) for (let c = tg.length; c < ov.ranges.length; c++) push(X.terrainJumps, view + ':' + c, { module: +m, addr: nx.addr, via: r.addr, how: 'ONGOTO', fall: true });
        }
        if (r.name === 'COMPARE' && rows[i + 1] && rows[i + 1].name === 'IFEQ' && rows[i + 2] && (rows[i + 2].name === 'GOTO' || rows[i + 2].name === 'GOSUB')) {
          const [a, b] = r.ops, c = isV(a) && b[0] === 0 ? b[1] : isV(b) && a[0] === 0 ? a[1] : null;
          if (c !== null && !empty(rows[i + 2].ops[0][1])) push(X.terrainJumps, view + ':' + c, { module: +m, addr: rows[i + 2].ops[0][1], via: r.addr, how: rows[i + 2].name });
        }
        if (r.name === 'SAVE' && r.ops[0][0] === 0 && r.ops[1][0] === 1 && r.ops[1][1] === 0x97B9) {
          const n = rows[i + 1];
          if (n && n.name === 'SAVE' && n.ops[0][0] === 0 && n.ops[1][0] === 1 && n.ops[1][1] === 0x97BA)
            push(X.overlandStarts, view, { module: +m, addr: r.addr, x: r.ops[0][1], y: n.ops[0][1] });
        }
      });
    }
  }

  const api = { build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRX = api;
})(typeof self !== 'undefined' ? self : this);
