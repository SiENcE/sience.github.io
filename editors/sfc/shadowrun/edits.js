/* Edit model for the locations data (entrances, things table, room records) and the checks the builder applies.
   The ROM is never changed here: `base` = SRL.parse(rom) stays as decoded, `edits` holds only what the user changed
   (the project JSON), `loc` = base with the edits applied (what the views draw). Undo/redo = snapshots of the edits.
   Exports root.SRE. Test: node tools/test_locedit.js */
(function (root) {
  'use strict';
  const L = root.SRL || (typeof require !== 'undefined' ? require('./rooms.js') : null);
  const clone = o => JSON.parse(JSON.stringify(o));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const ROOM_FIELDS = ['scene', 'music', 'things', 'solid', 'triggers', 'exits', 'waypoints', 'sight_blockers', 'camera'];
  const ENT_FIELDS = ['facing', 'x', 'y', 'z'], THING_FIELDS = ['b0', 'state', 'type', 'script'];
  const pick = (o, f) => { const r = {}; for (const k of f) r[k] = o[k]; return r; };
  const N_SCRIPTS = 937, N_SCENES = 165, MAX_THINGS = 44, N_SONGS = 12, START_ENTRANCE = 3;

  // ---- model ---------------------------------------------------------------------------------------------------------
  class Model {
    constructor(base) {
      this.base = base;
      this.edits = { entrances: {}, things: {}, rooms: {} };
      this.undoStack = []; this.redoStack = [];
      this.loc = base;
      this.extra = { get: () => ({}), set: () => {} };   // other edit sets (text) that take part in undo/redo
      this.onchange = null;
      this.pending = null;
    }
    snapshot() { return JSON.stringify({ e: this.edits, x: this.extra.get() }); }
    restore(s) { const o = JSON.parse(s); this.edits = o.e; this.extra.set(o.x); this.derive(); }
    get edited() { const e = this.edits; return !!(Object.keys(e.entrances).length || Object.keys(e.things).length || Object.keys(e.rooms).length); }
    // draft accessors: editable copies stored in `edits` (created from the current state on first use)
    room(addr) { const r = this.edits.rooms; if (!r[addr]) r[addr] = clone(pick(this.loc.rooms.get(addr), ROOM_FIELDS)); return r[addr]; }
    entrance(i) { const r = this.edits.entrances; if (!r[i]) r[i] = pick(this.loc.entrances[i], ENT_FIELDS); return r[i]; }
    thing(i) { const r = this.edits.things; if (!r[i]) r[i] = pick(this.loc.things[i], THING_FIELDS); return r[i]; }
    normalize() {
      const b = this.base, e = this.edits;
      for (const k of Object.keys(e.entrances)) if (same(e.entrances[k], pick(b.entrances[k], ENT_FIELDS))) delete e.entrances[k];
      for (const k of Object.keys(e.things)) if (same(e.things[k], pick(b.things[k], THING_FIELDS))) delete e.things[k];
      for (const k of Object.keys(e.rooms)) if (same(e.rooms[k], pick(b.rooms.get(+k), ROOM_FIELDS))) delete e.rooms[k];
    }
    derive() {
      const b = this.base, e = this.edits;
      if (!this.edited) { this.loc = b; return; }
      const entrances = b.entrances.map((x, i) => (x && e.entrances[i] ? Object.assign({}, x, clone(e.entrances[i])) : x));
      const things = b.things.map((x, i) => (e.things[i] ? Object.assign({}, x, e.things[i]) : x));
      const rooms = new Map(), byScene = new Map();
      for (const [a, r] of b.rooms) {
        const rec = e.rooms[a] ? Object.assign({}, r, clone(e.rooms[a])) : r;
        rooms.set(a, rec);
        if (!byScene.has(rec.scene)) byScene.set(rec.scene, []);
        byScene.get(rec.scene).push(rec);
      }
      this.loc = { entrances, things, types: b.types, rooms, byScene };
    }
    // one undoable step: fn(model) edits through room()/entrance()/thing(). opts.coalesce = key: consecutive steps with the
    // same key (typing in a field, nudging) share one undo entry.
    commit(label, fn, opts) {
      const before = this.snapshot();
      fn(this);
      this.normalize();
      const after = this.snapshot();
      if (after === before) { this.edits = JSON.parse(before).e; this.derive(); return false; }
      const key = opts && opts.coalesce;
      const top = this.undoStack[this.undoStack.length - 1];
      if (!(key && top && top.key === key && Date.now() - top.t < 1500)) this.undoStack.push({ s: before, label, key, t: 0 });
      this.undoStack[this.undoStack.length - 1].t = Date.now();
      if (this.undoStack.length > 300) this.undoStack.shift();
      this.redoStack = [];
      this.derive();
      if (this.onchange) this.onchange(label);
      return true;
    }
    // an undo point for an edit made outside the model (text tab): call BEFORE changing anything. Same key within 1.5 s = same step.
    mark(label, key) {
      const top = this.undoStack[this.undoStack.length - 1];
      if (key && top && top.key === key && Date.now() - top.t < 1500) { top.t = Date.now(); return; }
      this.undoStack.push({ s: this.snapshot(), label, key: key || null, t: Date.now() });
      this.redoStack = [];
    }
    // continuous edits (dragging): begin() once, live() many times, end() pushes one undo step
    begin() { this.pending = this.snapshot(); }
    live(fn) { fn(this); this.normalize(); this.derive(); }
    end(label) {
      const p = this.pending; this.pending = null;
      if (p === null || p === this.snapshot()) return false;
      this.undoStack.push({ s: p, label, key: null, t: 0 }); this.redoStack = [];
      if (this.onchange) this.onchange(label);
      return true;
    }
    undo() {
      const t = this.undoStack.pop();
      if (!t) return null;
      this.redoStack.push({ s: this.snapshot(), label: t.label });
      this.restore(t.s);
      if (this.onchange) this.onchange('undo');
      return t.label;
    }
    redo() {
      const t = this.redoStack.pop();
      if (!t) return null;
      this.undoStack.push({ s: this.snapshot(), label: t.label, key: null, t: 0 });
      this.restore(t.s);
      if (this.onchange) this.onchange('redo');
      return t.label;
    }
    clear() { this.edits = { entrances: {}, things: {}, rooms: {} }; this.undoStack = []; this.redoStack = []; this.derive(); }
  }

  // ---- project JSON (only the changes) -----------------------------------------------------------------------------------
  const isInt = v => Number.isInteger(v);
  const intList = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every(isInt);
  // a project holds, per room, only the fields that differ from the original; missing fields keep the original value
  function cleanRoom(o, baseRec) {
    if (!o || typeof o !== 'object') return null;
    const r = clone(pick(baseRec, ROOM_FIELDS));
    const lists = (k, f) => { if (o[k] === undefined) return true; if (!Array.isArray(o[k])) return false; const out = o[k].map(f); if (out.some(x => x === null)) return false; r[k] = out; return true; };
    if (o.scene !== undefined) { if (!isInt(o.scene)) return null; r.scene = o.scene; }
    if (o.music !== undefined) { if (!isInt(o.music)) return null; r.music = o.music; }
    if (!lists('things', t => t && isInt(t.x) && isInt(t.y) && isInt(t.z) && isInt(t.thing) ? { x: t.x, y: t.y, z: t.z, type_off: t.thing * 7, thing: t.thing } : null)) return null;
    if (!lists('solid', b => intList(b, 6) ? b.slice(0, 6) : null)) return null;
    if (!lists('triggers', t => t && intList(t.box, 6) && isInt(t.script) ? { box: t.box.slice(0, 6), script: t.script } : null)) return null;
    if (!lists('exits', t => t && intList(t.box, 6) && isInt(t.entrance) ? { box: t.box.slice(0, 6), entrance: t.entrance } : null)) return null;
    if (!lists('waypoints', w => intList(w, 3) ? w.slice(0, 3) : null)) return null;
    if (!lists('sight_blockers', b => intList(b, 6) ? b.slice(0, 6) : null)) return null;
    if (o.camera !== undefined) { if (!Array.isArray(o.camera) || !o.camera.every(isInt)) return null; r.camera = o.camera.slice(); }
    return r;
  }
  const keyNum = k => parseInt(String(k).replace('$', ''), 16);
  // project object (without the text part, which the caller adds)
  function toProject(model) {
    const e = model.edits, o = { entrances: {}, things: {}, rooms: {} };
    for (const k of Object.keys(e.entrances).sort((a, b) => a - b)) o.entrances[k] = e.entrances[k];
    for (const k of Object.keys(e.things).sort((a, b) => a - b)) o.things[k] = e.things[k];
    for (const k of Object.keys(e.rooms).sort((a, b) => a - b)) {
      const b = pick(model.base.rooms.get(+k), ROOM_FIELDS), d = {};
      for (const f of ROOM_FIELDS) if (!same(e.rooms[k][f], b[f])) d[f] = e.rooms[k][f];
      o.rooms['$' + hex(+k, 6)] = d;
    }
    return o;
  }
  // applies the location part of a project object to the model's edits (call inside commit); returns { n, skipped:[reason] }
  function applyProject(m, obj) {
    const skipped = [], base = m.base;
    let n = 0;
    for (const [k, v] of Object.entries(obj.entrances || {})) {
      const i = +k;
      if (!(i >= 0 && i < base.entrances.length) || !base.entrances[i]) { skipped.push('entrance ' + k + ' does not exist'); continue; }
      if (!v || !ENT_FIELDS.every(f => isInt(v[f]))) { skipped.push('entrance ' + k + ' malformed'); continue; }
      m.edits.entrances[i] = pick(v, ENT_FIELDS); n++;
    }
    for (const [k, v] of Object.entries(obj.things || {})) {
      const i = +k;
      if (!(i >= 0 && i < base.things.length)) { skipped.push('thing ' + k + ' does not exist'); continue; }
      if (!v || !THING_FIELDS.every(f => isInt(v[f]))) { skipped.push('thing ' + k + ' malformed'); continue; }
      m.edits.things[i] = pick(v, THING_FIELDS); n++;
    }
    for (const [k, v] of Object.entries(obj.rooms || {})) {
      const a = keyNum(k);
      if (!base.rooms.has(a)) { skipped.push('room ' + k + ' does not exist'); continue; }
      const r = cleanRoom(v, base.rooms.get(a));
      if (!r) { skipped.push('room ' + k + ' malformed'); continue; }
      m.edits.rooms[a] = r; n++;
    }
    return { n, skipped };
  }
  function fromProject(model, obj) {
    let res = null;
    model.commit('open project', m => { res = applyProject(m, obj); });
    return res;
  }

  // ---- checks (the builder refuses on `error`, shows `warning`; findings that already exist in the original are `note`) ----
  const inBox = (b, x, y, z) => b[0] <= x && x <= b[3] && b[1] <= y && y <= b[4] && b[2] <= z && z <= b[5];
  const inRange = (v, hi) => isInt(v) && v >= 0 && v <= hi;
  // opts.reach(loc) -> Set of room addresses reachable from the start (optional, needs the scripts)
  function rawCheck(loc, opts) {
    const out = [];
    const add = (sev, kind, room, detail, sel) => out.push({ sev, kind, room, detail, sel: sel || null });
    const nEnt = loc.entrances.length;
    const placed = new Map();
    for (const r of loc.rooms.values()) {
      const where = '$' + hex(r.addr, 6);
      if (!inRange(r.scene, N_SCENES - 1)) add('error', 'bad_scene', r.addr, 'room ' + where + ': scene ' + r.scene + ' does not exist');
      if (!((r.music >= 1 && r.music <= N_SONGS) || r.music === 0xFF)) add('error', 'bad_music', r.addr, 'room ' + where + ': song ' + r.music + ' does not exist (1-' + N_SONGS + ' or 255 = keep)');
      for (const [name, list] of [['things', r.things], ['solid', r.solid], ['triggers', r.triggers], ['exits', r.exits], ['waypoints', r.waypoints], ['sight_blockers', r.sight_blockers]])
        if (list.length > 255) add('error', 'too_many', r.addr, 'room ' + where + ': ' + list.length + ' ' + name + ' (a record holds at most 255)');
      if (r.things.length > MAX_THINGS) add('error', 'too_many_things', r.addr, 'room ' + where + ': ' + r.things.length + ' things, the game has 44 object slots');
      r.things.forEach((t, k) => {
        const sel = { kind: 'thing', k };
        if (!inRange(t.x, 0x7FF) || !inRange(t.y, 0x7FF) || !inRange(t.z, 0x3FF)) add('error', 'thing_range', r.addr, 'room ' + where + ' thing ' + t.thing + ': position (' + [t.x, t.y, t.z] + ') outside x,y 0-2047 / z 0-1023', sel);
        if (!inRange(t.thing, loc.things.length - 1)) add('error', 'thing_index', r.addr, 'room ' + where + ': thing record ' + t.thing + ' does not exist', sel);
        else {
          if (placed.has(t.thing)) add('error', 'thing_twice', r.addr, 'thing record ' + t.thing + ' is placed twice (rooms $' + hex(placed.get(t.thing), 6) + ' and ' + where + '): the object would exist twice with one state', sel);
          placed.set(t.thing, r.addr);
        }
      });
      const box = (b, name, k, strict) => {
        const sel = { kind: name, k };
        if (!b.every(v => inRange(v, 0x7FF))) add('error', 'box_range', r.addr, 'room ' + where + ' ' + name + ' ' + k + ': coordinates outside 0-2047', sel);
        else if (strict && (b[0] > b[3] || b[1] > b[4] || b[2] > b[5])) add('error', 'box_inverted', r.addr, 'room ' + where + ' ' + name + ' ' + k + ': the box is inverted (low corner above the high corner), the player could never enter it', sel);
      };
      r.solid.forEach((b, k) => box(b, 'solid', k, true));
      r.sight_blockers.forEach((b, k) => box(b, 'sight', k, false));
      r.triggers.forEach((t, k) => {
        box(t.box, 'trigger', k, true);
        if (!inRange(t.script, N_SCRIPTS - 1)) add('error', 'script_index', r.addr, 'room ' + where + ' trigger ' + k + ': script ' + t.script + ' does not exist (0-' + (N_SCRIPTS - 1) + ')', { kind: 'trigger', k });
      });
      r.exits.forEach((e, k) => {
        const sel = { kind: 'exit', k };
        box(e.box, 'exit', k, true);
        if (!inRange(e.entrance, nEnt - 1)) add('error', 'exit_target', r.addr, 'room ' + where + ' exit ' + k + ': entrance ' + e.entrance + ' does not exist', sel);
        else if (!loc.entrances[e.entrance]) add('error', 'exit_unused', r.addr, 'room ' + where + ' exit ' + k + ': entrance ' + e.entrance + ' is unused (no room), the game would load garbage', sel);
      });
      r.waypoints.forEach((w, k) => { if (!inRange(w[0], 0x7FF) || !inRange(w[1], 0x7FF) || !inRange(w[2], 0x3FF)) add('error', 'waypoint_range', r.addr, 'room ' + where + ' waypoint ' + k + ': outside the room coordinates', { kind: 'waypoint', k }); });
      for (const i of r.entrances) {
        const e = loc.entrances[i];
        const sel = { kind: 'entrance', k: i };
        if (!inRange(e.facing, 7)) add('error', 'facing', r.addr, 'entrance ' + i + ': facing ' + e.facing + ' (0-7)', sel);
        if (!inRange(e.x, 0x7FF) || !inRange(e.y, 0x7FF) || !inRange(e.z, 0x3FF)) add('error', 'entrance_range', r.addr, 'entrance ' + i + ': position outside the room coordinates', sel);
        r.exits.forEach((x, k) => { if (inBox(x.box, e.x, e.y, e.z)) add('error', 'entrance_in_exit', r.addr, 'entrance ' + i + ' lies inside exit ' + k + ' of its own room: the player would be sent away the moment the room loads (endless loop)', sel); });
        r.solid.forEach((b, k) => { if (inBox(b, e.x, e.y, e.z)) add('warning', 'entrance_in_solid', r.addr, 'entrance ' + i + ' lies inside solid box ' + k + ': the player may start stuck', sel); });
      }
    }
    loc.things.forEach((t, i) => {
      if (!inRange(t.type, L.N_TYPES - 1)) add('error', 'thing_type', null, 'thing record ' + i + ': type ' + t.type + ' does not exist (0-' + (L.N_TYPES - 1) + ')', { kind: 'thingrec', k: i });
      if (!inRange(t.script, N_SCRIPTS - 1)) add('error', 'script_index', null, 'thing record ' + i + ': script ' + t.script + ' does not exist (0-' + (N_SCRIPTS - 1) + ')', { kind: 'thingrec', k: i });
    });
    if (opts && opts.reach) {
      const set = opts.reach(loc), all = [...loc.rooms.keys()];
      for (const a of all) if (!set.has(a)) add('warning', 'unreachable', a, 'room $' + hex(a, 6) + ' cannot be reached from the start any more (exits and inferred script links)');
    }
    return out;
  }
  // Problems relative to the original: what the original already has (same finding) is demoted to 'note' (quirks of the game,
  // never blocking). An edited value changes the detail text, so warnings also match on kind + room + item.
  const pkey = p => p.kind + '|' + p.room + '|' + (p.sel ? p.sel.kind + p.sel.k : '') + '|' + p.detail;
  function checkRelative(base, loc, opts) {
    const now = rawCheck(loc, opts), o = rawCheck(base, opts);
    const key2 = p => p.kind + '|' + p.room + '|' + (p.sel ? p.sel.kind + ':' + p.sel.k : '');
    const orig = new Set(o.map(key2)), origDetail = new Set(o.map(pkey));
    const out = now.map(p => (origDetail.has(pkey(p)) || (p.sev !== 'error' && orig.has(key2(p))) ? Object.assign({}, p, { sev: 'note' }) : p));
    const free = budget(base, loc);
    for (const bank of [0x99, 0x9A]) if (free[bank] < 0)
      out.push({ sev: 'error', kind: 'bank_full', room: null, sel: null, detail: 'bank $' + hex(bank, 2) + ': the room records need ' + (-free[bank]) + ' bytes more than the original uses (the data behind them cannot move); delete or shrink something in this bank' });
    return out;
  }

  // BFS over the world-map graph (SRW.build edges) from the room of the new-game entrance
  function reachable(graph, loc) {
    const start = loc.entrances[START_ENTRANCE], seen = new Set();
    if (!start) return seen;
    const adj = new Map();
    for (const e of graph.edges) { if (!adj.has(e.from)) adj.set(e.from, []); adj.get(e.from).push(e.to); }
    const todo = [start.room];
    while (todo.length) { const a = todo.pop(); if (seen.has(a)) continue; seen.add(a); for (const b of adj.get(a) || []) todo.push(b); }
    return seen;
  }

  // free bytes of the room-record runs after the edits (negative = does not fit); the data behind each run cannot move
  function budget(base, loc) {
    const free = { 0x99: 0, 0x9A: 0 };
    for (const [a, r] of base.rooms) free[a >>> 16] += L.recSize(r) - L.recSize(loc.rooms.get(a));
    return free;
  }

  const api = { Model, budget, toProject, fromProject, applyProject, check: checkRelative, rawCheck, reachable, pick, clone, ROOM_FIELDS, ENT_FIELDS, THING_FIELDS,
    N_SCRIPTS, N_SCENES, MAX_THINGS, START_ENTRANCE, inBox };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRE = api;
})(typeof window !== 'undefined' ? window : globalThis);
