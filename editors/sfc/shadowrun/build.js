/* Builder: turns the user's edits into a patched ROM, or refuses. The builder is the gate (CLAUDE.md): it never writes
   something the game could choke on, then decodes its own output again (readBack) and compares.
   Text edits (port of tools/textdb.py build_text) and location edits (entrances, things table, room records, repacked inside
   banks $99/$9A). Exports root.SRB. */
(function (root) {
  'use strict';
  const T = root.SRT || (typeof require !== 'undefined' ? require('./text.js') : null);
  const R = root.SRR || (typeof require !== 'undefined' ? require('./rom.js') : null);
  const L = root.SRL || (typeof require !== 'undefined' ? require('./rooms.js') : null);
  const E = root.SRE || (typeof require !== 'undefined' ? require('./edits.js') : null);
  const hx = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const offOf = a => ((a >>> 16) & 0x7F) * 0x8000 + (a & 0x7FFF);
  const FILLER = 0x90;   // one byte = the empty string, fills the unused tail of a slot so the string run keeps parsing

  // edits: Map or object ptr -> display text. Returns { rom, problems:[{ptr, kind, detail}], changed:[ptr], readBack:{ok, errors[]} }
  // problem kinds: unknown_pointer, bad_text (a character the game's text tree can not encode), too_long (does not fit the old slot)
  function buildText(rom, edits) {
    const ed = edits instanceof Map ? [...edits.entries()] : Object.entries(edits).map(([k, v]) => [+k, v]);
    ed.sort((a, b) => a[0] - b[0]);
    const { tree, strings } = T.allStrings(rom);
    const by = new Map(strings.map(s => [s.ptr, s]));
    const out = new Uint8Array(rom);
    const problems = [], changed = [], want = new Map();
    for (const [ptr, text] of ed) {
      const s = by.get(ptr);
      if (!s) { problems.push({ ptr, kind: 'unknown_pointer', detail: '' }); continue; }
      if (text === s.text) continue;
      let enc;
      try { enc = T.encode(tree, text, true); }
      catch (e) { problems.push({ ptr, kind: 'bad_text', detail: e.message }); continue; }
      if (enc.length > s.n) { problems.push({ ptr, kind: 'too_long', detail: enc.length + ' > ' + s.n }); continue; }
      const o = T.off(s.bank, s.addr);
      out.fill(FILLER, o, o + s.n);
      out.set(enc, o);
      changed.push(ptr);
      want.set(ptr, text);
    }
    R.fixChecksum(out);
    return { rom: out, problems, changed, readBack: readBackText(rom, out, by, want) };
  }

  // decode the finished ROM again: the string run must still parse exactly, every changed string must read back as the
  // wanted text, every other string must be byte-identical, and nothing outside the text slots may differ (except the checksum).
  function readBackText(orig, out, by, want) {
    const errors = [];
    let strings;
    try { strings = T.allStrings(out).strings; } catch (e) { return { ok: false, errors: ['text run no longer parses: ' + e.message] }; }
    const touched = new Uint8Array(orig.length);
    for (const ptr of want.keys()) {
      const s = by.get(ptr), o = T.off(s.bank, s.addr);
      touched.fill(1, o, o + s.n);
    }
    const tree = new T.Tree(out);
    for (const [ptr, text] of want) {
      const s = by.get(ptr), got = T.decode(tree, out, s.bank, s.addr).text;
      if (got !== text) errors.push('ptr ' + ptr.toString(16) + ': reads back as ' + JSON.stringify(got));
    }
    for (let i = 0; i < orig.length; i++) {
      if (orig[i] !== out[i] && !touched[i] && !(i >= 0x7FDC && i <= 0x7FDF)) { errors.push('unexpected change at file offset ' + i.toString(16)); break; }
    }
    // every original string that was not edited decodes to the same text
    const now = new Map(strings.map(s => [s.ptr, s]));
    for (const [ptr, s] of by) {
      if (want.has(ptr)) continue;
      const n = now.get(ptr);
      if (!n || n.text !== s.text) { errors.push('string ' + ptr.toString(16) + ' changed'); break; }
    }
    return { ok: errors.length === 0, errors };
  }


  // ---- locations: entrances $8B:DD97, things $8D:929D, room records $99/$9A --------------------------------------------------
  // base = L.parse(rom) of the ORIGINAL ROM (the model's base), loc = base + edits (E.Model.loc), rom = the ROM to patch.
  // opts.reach(loc) -> Set of reachable rooms (optional). Returns { rom, problems:[{sev,kind,room,detail,sel}], refused, stats, readBack }.
  // sev 'error' = refused (nothing written), 'warning' = written, 'note' = already true in the original ROM.
  function buildLoc(rom, base, loc, opts) {
    const problems = E.check(base, loc, opts);
    const out = new Uint8Array(rom);
    const res = { rom: out, problems, refused: false, stats: { records: 0, bytes: 0, free: 0 }, readBack: { ok: true, errors: [] } };
    if (problems.some(p => p.sev === 'error')) { res.refused = true; return res; }
    const lay = L.layout(rom, base);
    const newAddr = new Map(), plan = [];
    for (const [bank, bk] of lay.banks) {
      let pos = bk.start;
      for (const s of bk.spans) {
        const rec = s.orphan ? s.rec : loc.rooms.get(s.addr);
        newAddr.set(s.addr, pos);
        plan.push({ rec, at: pos });
        pos += L.recSize(rec);
      }
      res.stats.free += bk.end - pos;
      if (pos > bk.end && !problems.some(p => p.kind === 'bank_full' && p.detail.includes('$' + hx(bank, 2)))) {
        problems.push({ sev: 'error', kind: 'bank_full', room: null, detail: 'bank $' + hx(bank, 2) + ' room records need ' + (pos - bk.end) + ' bytes more than the ' + (bk.end - bk.start) + ' the original uses (the data behind them cannot move); delete or shrink something in this bank', sel: null });
      }
      if (pos > bk.end) res.refused = true;
    }
    if (res.refused) return res;
    for (const bk of lay.banks.values()) {
      out.fill(0, offOf(bk.start), offOf(bk.end - 1) + 1);       // freed bytes at the end of the run
    }
    for (const p of plan) { out.set(L.encodeRoom(p.rec, p.at), offOf(p.at)); res.stats.records++; }
    loc.entrances.forEach((e, i) => { if (e) out.set(L.encodeEntrance(e, L.roomPtr(newAddr.get(e.room))), offOf(L.ENTRANCES + 9 * i)); });
    loc.things.forEach((t, i) => out.set(L.encodeThing(t), offOf(L.THINGS + 7 * i)));
    R.fixChecksum(out);
    res.readBack = readBackLoc(rom, out, base, loc, lay, newAddr);
    res.newAddr = newAddr;
    return res;
  }

  const roomCore = r => JSON.stringify({ scene: r.scene, music: r.music, things: r.things.map(t => [t.x, t.y, t.z, t.thing]), solid: r.solid, triggers: r.triggers.map(t => [t.box, t.script]),
    exits: r.exits.map(e => [e.box, e.entrance]), waypoints: r.waypoints, sight_blockers: r.sight_blockers, camera: r.camera });
  function readBackLoc(orig, out, base, loc, lay, newAddr) {
    const errors = [];
    let now;
    try { now = L.parse(out); L.layout(out, now); } catch (e) { return { ok: false, errors: ['locations no longer parse: ' + e.message] }; }
    loc.entrances.forEach((e, i) => {
      const g = now.entrances[i];
      if (!e || !g) { if (!!e !== !!g) errors.push('entrance ' + i + ' presence changed'); return; }
      if (g.room !== newAddr.get(e.room) || g.facing !== e.facing || g.x !== e.x || g.y !== e.y || g.z !== e.z) errors.push('entrance ' + i + ' reads back differently');
    });
    loc.things.forEach((t, i) => { const g = now.things[i]; if (g.b0 !== t.b0 || g.state !== t.state || g.type !== t.type || g.script !== t.script) errors.push('thing record ' + i + ' reads back differently'); });
    for (const [a, r] of loc.rooms) {
      const g = now.rooms.get(newAddr.get(a));
      if (!g) errors.push('room $' + hx(a, 6) + ' is missing after the rebuild');
      else if (roomCore(g) !== roomCore(r)) errors.push('room $' + hx(a, 6) + ' reads back differently');
      else if (g.entrances.join() !== r.entrances.join()) errors.push('room $' + hx(a, 6) + ' lost an entrance');
    }
    if (now.rooms.size !== loc.rooms.size) errors.push('room count changed');
    // bytes outside the three tables must be untouched (except the header checksum)
    const touched = new Uint8Array(orig.length);
    touched.fill(1, offOf(L.ENTRANCES), offOf(L.ENTRANCES) + 9 * L.N_ENTRANCES);
    touched.fill(1, offOf(L.THINGS), offOf(L.THINGS) + 7 * L.N_THINGS);
    for (const bk of lay.banks.values()) touched.fill(1, offOf(bk.start), offOf(bk.end - 1) + 1);
    for (let i = 0; i < orig.length; i++) {
      if (orig[i] !== out[i] && !touched[i] && !(i >= 0x7FDC && i <= 0x7FDF)) { errors.push('unexpected change at file offset ' + i.toString(16)); break; }
    }
    return { ok: errors.length === 0, errors };
  }

  // text + locations in one go. input: { text: Map|object, base, loc, reach }. Returns the buildLoc result plus textChanged.
  function buildAll(rom, input) {
    const tx = input.text instanceof Map ? input.text.size : Object.keys(input.text || {}).length;
    let cur = rom, textProblems = [], changed = [], tbRead = { ok: true, errors: [] };
    if (tx) {
      const t = buildText(rom, input.text);
      textProblems = t.problems.map(p => ({ sev: 'error', kind: p.kind, room: null, detail: '$' + hx(p.ptr, 4) + ' ' + p.detail, sel: { kind: 'text', k: p.ptr } }));
      cur = t.rom; changed = t.changed; tbRead = t.readBack;
    }
    const r = buildLoc(cur, input.base, input.loc, { reach: input.reach });
    r.problems = textProblems.concat(r.problems);
    if (textProblems.length) { r.refused = true; r.rom = new Uint8Array(rom); }
    r.textChanged = changed;
    if (!tbRead.ok) r.readBack = { ok: false, errors: tbRead.errors.concat(r.readBack.errors) };
    return r;
  }

  root.SRB = { buildText, buildLoc, buildAll, FILLER };
  if (typeof module !== 'undefined') module.exports = root.SRB;
})(typeof window !== 'undefined' ? window : globalThis);
