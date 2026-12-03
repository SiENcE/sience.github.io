// Problems panel: everything in the edited state that the game will trip over, one list with a jump target per item.
// Pure functions (no DOM), used by app.js (Problems tab, footer counter) and tools/test_problems.js.
//
// Severity:  error = Save ROM refuses (the builder's own checks, project.js: map / object list / text space, object limit, field ranges, and what
//                    the game would crash on or trap the hero with: broken links, objects or hero entries outside the map, cells without a metatile,
//                    parameters past a script table, hero entries inside solid ground, bad start states, lines wider than the text box, bad sound ids)
//            warn  = the ROM saves and runs, but check it (an edited cell that an event-flag patch overwrites, an edited map that the game replaces,
//                    an area no connection reaches any more, a hero entry on a solid cell, a text page with more than 3 lines; the broken links and
//                    objects outside the map of the stock game itself)
//            info  = worth knowing (a map that moves to the free space of its bank, an active object of a type without a handler)
// Enemy stats (opts.code.stats): health 0 (warn: the first hit kills, the game never uses it), a value the type's code never reads (warn:
// the edit has no effect), contact damage 0 (info: harmless) or >= 32 (info: one touch empties the starting Life), a byte shared by
// several types (info). Target { kind: 'type', type }.
// Game tweaks (opts.code.tweaks): speeds above the game's own dash (info: untested), dash slower than walking, dash off, minimum life after
// loading above the starting maximum (warn), every kill drops, drop kinds that can never come up, the sword power applies to new games only.
// Target { kind: 'tweak', id }.
// Problems that the unmodified game has as well (opts.stock = the keys of check() on the unedited state) are marked `stock`.
// Item: { sev, cat, text, key, area, target: { kind: 'area' | 'obj' | 'ent' | 'cell' | 'script' | 'text', ... }, stock }
(function (root) {
  'use strict';
  const W = typeof require !== 'undefined' ? require('./world.js') : root.SYLW;
  const P = typeof require !== 'undefined' ? require('./project.js') : root.SYLP;
  const T = typeof require !== 'undefined' ? require('./text.js') : root.SYLT;
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');
  const MAP_RAM = 0xD100;                   // the decoded map (metatile indices) lives here; event-flag cell patches address it
  const DIRS = { up: 'up', down: 'down', left: 'left', right: 'right' };
  // owner and jump target of an enemy-stat byte: an object type, or a scene object (preset slot) of an area
  const statWho = s => [s.types.length ? 'type ' + s.types.map(t => '$' + hex(t)).join(' / ') : '', s.presets.length ? 'scene object ' + s.presets.map(u => `area ${u[0]} slot ${u[1]}`).join(', ') : '']
    .filter(Boolean).join(', ') + (s.child ? ` (child state $${hex(s.child, 4)})` : '');
  const statTarget = s => (s.types.length ? { kind: 'type', type: s.types[0], site: s.key } : { kind: 'preset', area: s.presets[0][0], slot: s.presets[0][1], site: s.key });
  const TWM = typeof require !== 'undefined' ? require('./tweaks.js') : root.SYLTW;
  const TWLABEL = {}; TWM.TWEAKS.forEach(t => { TWLABEL[t.id] = t.label; });

  // the edited state of every area in the shape world.js wants
  function areasView(model, edits) {
    return model.areas.map((A, i) => {
      const E = edits[i];
      return { width: A.width, height: A.height, main: A.objectMain, entries: E ? E.entries : A.entries, cells: E ? E.cells : A.cells,
        lists: E ? E.lists : Object.fromEntries(Object.entries(A.objectLists).map(([p, l]) => [p, l.records])) };
    });
  }

  const what = e => e.kind === 'exit' ? `exit ${DIRS[e.dir]}` : e.kind === 'door' ? 'door' : e.kind === 'warp' ? `warp object $${hex(e.type)}` : (e.walk ? 'WARPWALK' : 'WARP') + ` in script $${hex(e.script, 4)}`;

  // model, edits { area: editState }, texts { id: text }, scripts { opAddr: bytes };
  // opts: { scripts: { blocks, starters } (script view with the edited ops, for script warps), stock: Set of keys, build: false to skip the ROM build,
  //         code: { stats } (enemy-stat bytes, project.js) }
  function check(model, edits, texts, scripts, opts) {
    opts = opts || {}; edits = edits || {};
    const out = [], add = p => { p.stock = !!(opts.stock && opts.stock.has(p.key)); out.push(p); };
    const areas = areasView(model, edits), N = model.areas.length;
    const edges = W.collect(areas, opts.scripts);
    // records that differ from the stock game: gameChecks() reports those (as errors), the older items below are for the rest
    const freshCache = {};
    const fresh = (a, lp, i) => { const E = edits[a]; if (!E || !E.lists[lp]) return false; const k = a + ':' + lp; return (freshCache[k] || (freshCache[k] = P.nonStockRecords(model.areas[a], lp, E.lists[lp]))).has(i); };
    const changedOps = P.changedScripts(model, scripts);

    // ---- broken links: the destination area or hero entry does not exist (one item per object / script op)
    const seenOp = new Set();
    edges.forEach(e => {
      if (!e.broken) return;
      if (e.kind === 'script') {
        if (seenOp.has(e.op)) return; seenOp.add(e.op);
        if (e.op in changedOps) return;                                   // an edited op: the builder refuses it, with its own item below
        add({ sev: 'warn', cat: 'link', area: e.from, key: `broken:script:${e.op}:${e.to}.${e.entry}`, target: { kind: 'script', addr: e.op },
          text: `${what(e)} leads to ${e.to < N ? `area ${e.to} entry E${e.entry}, which does not exist` : `area ${e.to}, which does not exist`}` });
        return;
      }
      if (e.active && fresh(e.from, e.list, e.index)) return;
      const dest = e.to < N ? `area ${e.to} entry E${e.entry}, which does not exist (area ${e.to} has ${areas[e.to].entries.length})` : `area ${e.to}, which does not exist (0-${N - 1})`;
      add({ sev: e.active ? 'warn' : 'info', cat: 'link', area: e.from, key: `broken:${e.from}:${e.type}:${e.to}.${e.entry}`,
        target: { kind: 'obj', area: e.from, list: e.list, index: e.index },
        text: `area ${e.from} object #${e.index}: ${what(e)} leads to ${dest}` + (e.cond ? ' (event-flag list)' : '') + (e.active ? '' : ' (inactive record)') });
    });

    // ---- per area: objects and hero entries outside the map, object limit, map cells, event-flag patches over edited cells
    areas.forEach((A, a) => {
      const MA = model.areas[a], w = A.width * 16, h = A.height * 16, E = edits[a];
      for (const lp in A.lists) {
        const rs = A.lists[lp], cond = +lp !== A.main, lname = cond ? ' (event-flag list)' : '';
        if (rs.length > 32) add({ sev: 'error', cat: 'limit', area: a, key: `limit:${a}:${lp}`, target: { kind: 'obj', area: a, list: +lp, index: rs.length - 1 },
          text: `area ${a}: ${rs.length} objects${lname}, the game holds at most 32` });
        rs.forEach((r, i) => {
          if ((r.x > w || r.y > h) && !(r.pending && fresh(a, lp, i))) add({ sev: r.pending ? 'warn' : 'info', cat: 'object', area: a, key: `objoff:${a}:${r.type}:${r.x},${r.y}`, target: { kind: 'obj', area: a, list: +lp, index: i },
            text: `area ${a} object #${i} ($${hex(r.type)}) at (${r.x},${r.y}) is outside the ${w}×${h} map${lname}` + (r.pending ? '' : ' (inactive record)') });
          const t = model.types[r.type];
          if (r.pending && t && t.null) add({ sev: 'info', cat: 'object', area: a, key: `null:${a}:${r.type}:${r.x},${r.y}`, target: { kind: 'obj', area: a, list: +lp, index: i },
            text: `area ${a} object #${i}: type $${hex(r.type)} has no handler in the game (it does nothing)${lname}` });
        });
      }
      A.entries.forEach((e, i) => {
        if ((e.x > w || e.y > h) && !(E && (e.x !== MA.entries[i].x || e.y !== MA.entries[i].y))) add({ sev: 'warn', cat: 'entry', area: a, key: `entoff:${a}:${i}:${e.x},${e.y}`, target: { kind: 'ent', area: a, i },
          text: `area ${a} hero entry E${i} at (${e.x},${e.y}) is outside the ${w}×${h} map` });
      });
      if (!E) return;
      const changed = P.changes(MA, E);
      if (P.isChanged(changed)) P.gameChecks(model, a, E).forEach(c => add({ sev: c.sev, cat: c.cat, area: a, key: c.key, target: c.target, text: `area ${a}: ${c.text}` }));
      if (!changed.cells) return;
      MA.patches.forEach(pt => {
        if (pt.replaceMap) return;
        const hit = (pt.cellPatches || []).filter(c => { const i = c.addr - MAP_RAM; return i >= 0 && i < E.cells.length && E.cells[i] !== MA.cells[i]; });
        if (!hit.length) return;
        const i = hit[0].addr - MAP_RAM, x = i % MA.width, y = (i / MA.width) | 0;
        add({ sev: 'warn', cat: 'map', area: a, key: `patch:${a}:${pt.flag}:${pt.mask}`, target: { kind: 'cell', area: a, x, y },
          text: `area ${a}: ${hit.length} edited cell${hit.length === 1 ? ' is' : 's are'} overwritten when event flag $${hex(pt.flag, 4)} & $${hex(pt.mask)} is set (first at (${x},${y}))` });
      });
      if (MA.patchEnd === 'fe' || MA.patches.some(x => x.replaceMap)) add({ sev: 'warn', cat: 'map', area: a, key: `replaced:${a}`, target: { kind: 'area', area: a },
        text: `area ${a}: the map is edited, but the game replaces it with a stored ${MA.patchEnd === 'fe' ? 'variant' : 'event'} map at run time (the edit only shows while that does not happen)` });
    });

    // ---- reachability from area 0 (through objects and scripts; areas entered by game code are not reached)
    const reach = W.reachable(edges.filter(e => !e.broken && e.active), 0, N);     // inactive records never spawn, so they connect nothing
    for (let a = 0; a < N; a++) if (!reach.has(a)) add({ sev: 'warn', cat: 'reach', area: a, key: `unreach:${a}`, target: { kind: 'area', area: a },
      text: `area ${a} is not reached from area 0 by any exit, door, warp or script` });

    // ---- messages that do not fit the text box (edited ones only; the stock texts are what the game shows)
    const ct = P.changedTexts(model, texts);
    for (const k in ct) {
      let bytes; try { bytes = T.encode(ct[k]); } catch (e) { continue; }   // encoding errors come from the build below
      const ls = T.lineStats(bytes).filter(x => !/longer than/.test(x));    // a line wider than the box: the builder refuses it, with its own item below
      if (ls.length) add({ sev: 'warn', cat: 'text', area: null, key: `textbox:${k}`, target: { kind: 'text', id: +k }, text: `message ${k}: ${ls.join('; ')}` });
    }

    // ---- enemy stats
    const code = opts.code || {}, cst = model.statSites ? P.changedStats(model, code.stats) : {};
    for (const k in cst) {
      const s = model.statSites[k], v = cst[k], who = statWho(s), target = statTarget(s);
      const it = (sev, key, text) => add({ sev, cat: 'stats', area: s.types.length ? null : s.presets[0][0], key: key + ':' + k, target, text: `${who}: ` + text });
      if (P.validateStat(model, k, v).length) continue;                                  // range errors come from the build below
      if (s.read === false) it('warn', 'unread', `the code never reads its ${s.field === 'health' ? 'health' : 'contact damage'} (${k}): the edit has no effect`);
      if (s.field === 'health' && v === 0) it('warn', 'hp0', `health 0: the first hit kills it (the game never uses 0; health 1-4 does the same at the starting sword power)`);
      if (s.field === 'contact' && v === 0) it('info', 'dmg0', 'contact damage 0: touching it is harmless');
      if (s.field === 'contact' && v >= 32) it('info', 'dmgbig', `contact damage ${v}: one touch empties the starting Life (32)`);
      if (s.types.length + s.presets.length > 1) it('info', 'shared', `the byte at ${k} is shared: the change applies to all of them`);
    }

    // ---- game tweaks
    const ctw = model.tweaks ? P.changedTweaks(model, code.tweaks) : {};
    const tv = id => (id in ctw ? ctw[id] : model.tweaks[id] && model.tweaks[id].stock);
    const tw = (sev, id, key, text) => add({ sev, cat: 'tweak', area: null, key: 'tweak:' + key, target: { kind: 'tweak', id }, text });
    if (Object.keys(ctw).length) {
      const px = v => (v / 256).toFixed(2) + ' px/tick';
      ['walkSpeed', 'dashSpeed'].forEach(id => { const v = ctw[id]; if (Number.isInteger(v) && v > 0x0400) tw('info', id, id + ':fast', `${id === 'walkSpeed' ? 'walk' : 'dash'} speed ${px(v)}: faster than anything in the game (dash ${px(0x300)}); not tested against walls and slopes`); });
      if (('walkSpeed' in ctw || 'dashSpeed' in ctw) && tv('dashSpeed') < tv('walkSpeed')) tw('info', 'dashSpeed', 'dashslow', `the dash (${px(tv('dashSpeed'))}) is slower than walking (${px(tv('walkSpeed'))})`);
      if (ctw.dashWindow === 0) tw('info', 'dashWindow', 'nodash', 'dash window 0: the hero can no longer dash');
      const startLife = tv('startLife') || 32;
      if (Number.isInteger(tv('minLifeLoad')) && tv('minLifeLoad') > startLife && ('minLifeLoad' in ctw || 'startLife' in ctw)) tw('warn', 'minLifeLoad', 'minlife', `minimum life after loading ${tv('minLifeLoad')} is above the starting maximum life (${startLife}): a loaded game can start with more life than its maximum`);
      if ('startLife' in ctw) tw('info', 'startLife', 'startlife', `starting life ${ctw.startLife}: set when a new game starts (a save keeps its own maximum)`);
      if ('swingPower' in ctw) tw('info', 'swingPower', 'swing', `sword power ${ctw.swingPower}: set when a new game starts (a save keeps its own value); a swing deals ${2 * ctw.swingPower}`);
      if (ctw.dropChance === 0) tw('info', 'dropChance', 'always', 'every defeated monster drops a pickup');
      const t = tv('dropTable');
      if ('dropTable' in ctw && Array.isArray(t) && t.length === 9) {
        const cuts = [t[1], t[3], t[5], t[7]]; let lo = 0;
        cuts.forEach((c, k) => { if (c <= lo) tw('info', 'dropTable', 'never' + k, `drop table row ${k + 1} (kind $${hex(t[2 * k])}) can never come up (its cut ${c} is not above the previous one)`); lo = Math.max(lo, c); });
        if (t[7] === 255) tw('info', 'dropTable', 'never4', 'the last drop kind only comes up for a random byte of 255 (1 in 256)');
      }
    }

    // ---- the builder's own refusals (space in the banks, validation) and the maps that move to free space
    if (opts.build !== false && (Object.keys(edits).length || Object.keys(ct).length || Object.keys(P.changedScripts(model, scripts)).length || Object.keys(cst).length || Object.keys(ctw).length)) {
      let rep;
      try { rep = P.build(model.rom, model, edits, texts, scripts, code).report; } catch (e) { rep = { errors: ['build: ' + e.message], mapsRelocated: [] }; }
      const limitAreas = new Set(out.filter(p => p.cat === 'limit').map(p => p.area));
      const listed = new Set(out.filter(p => p.sev === 'error').map(p => p.text));   // gameChecks() items, which have a better jump target
      rep.errors.forEach(msg => {
        let m, target = null, area = null;
        if (listed.has(msg)) return;
        if ((m = /^area (\d+):/.exec(msg))) { area = +m[1]; target = { kind: 'area', area }; if (limitAreas.has(area) && /at most/.test(msg) && msg.split(';').length === 1) return; }
        else if ((m = /^message (\d+):/.exec(msg))) target = { kind: 'text', id: +m[1] };
        else if ((m = /^script op \$([0-9a-f]+):/i.exec(msg))) target = { kind: 'script', addr: parseInt(m[1], 16) };
        else if ((m = / at (\d+:[0-9A-F]{4})/.exec(msg)) && model.statSites && model.statSites[m[1]]) target = statTarget(model.statSites[m[1]]);
        else if (model.tweaks) { const id = Object.keys(TWLABEL).find(k => msg.startsWith(TWLABEL[k] + ':')) || (msg.startsWith('drop table:') ? 'dropTable' : null); if (id) target = { kind: 'tweak', id }; }
        add({ sev: 'error', cat: 'save', area, key: 'build:' + msg, target, text: msg });
      });
      (rep.mapsRelocated || []).forEach(r => add({ sev: 'info', cat: 'map', area: r.area, key: `moves:${r.area}`, target: { kind: 'area', area: r.area },
        text: r.sharedWith && r.sharedWith.length
          ? `area ${r.area}: shares its map with area${r.sharedWith.length === 1 ? '' : 's'} ${r.sharedWith.join(', ')}, so the edited map (${r.bytes} bytes) gets its own copy in the free space at the end of bank ${model.areas[r.area].bank}`
          : `area ${r.area}: the edited map (${r.bytes} bytes) is bigger than its slot and moves to the free space at the end of bank ${model.areas[r.area].bank}` }));
    }

    const rank = { error: 0, warn: 1, info: 2 };
    return out.sort((p, q) => rank[p.sev] - rank[q.sev] || (p.stock - q.stock) || ((p.area === null ? 1e9 : p.area) - (q.area === null ? 1e9 : q.area)));
  }

  // keys of the problems of the unmodified game (computed once per ROM)
  const stockKeys = (model, opts) => new Set(check(model, {}, {}, {}, { scripts: opts && opts.scripts, build: false }).map(p => p.key));
  const counts = list => { const c = { error: 0, warn: 0, info: 0, stock: 0 }; list.forEach(p => { if (p.stock) c.stock++; else c[p.sev]++; }); return c; };

  const api = { check, stockKeys, counts, areasView };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLPB = api;
})(typeof self !== 'undefined' ? self : this);
