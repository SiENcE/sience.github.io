// Entrances, room records, things, type names (docs/formats/ROOMS.md). JS port of tools/rooms.py and
// tools/text.py; node tools/test_rooms.js proves JS == Python (assets/rooms/rooms.json).
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.SRC;
  const ENTRANCES = 0x8BDD97, N_ENTRANCES = 498, THINGS = 0x8D929D, N_THINGS = 1190;
  const TYPES = 0x8CF0E8, N_TYPES = 275, TEXT_TREE = 0x9D8000;
  const UMLAUT = { 0x85: 'ö', 0x86: 'ä', 0x87: 'ß', 0x90: 'ü', 0x94: 'Ü', 0x95: 'Ä', 0x96: 'Ö' };

  const off = a => ((a >>> 16) & 0x7F) * 0x8000 + (a & 0x7FFF);
  const B = (rom, a) => rom[off(a)];
  const W = (rom, a) => B(rom, a) | (B(rom, a + 1) << 8);
  const box = (rom, p) => [0, 1, 2, 3, 4, 5].map(k => W(rom, p + 2 * k));

  // Huffman text ($80:FDD4 / $81:AF1B), see tools/text.py
  function text(rom, p, maxc) {
    maxc = maxc || 400;
    let a = ((p & 0x8000 ? 0x9E : 0x9D) << 16) | (p | 0x8000);
    let bits = 0, n = 0;
    const out = [];
    while (out.length < maxc) {
      let x = 0, e;
      for (;;) {
        if (n === 0) { const v = W(rom, a); bits = ((v & 0xFF) << 8) | (v >> 8); n = 16; a += 2; }
        n--;
        if ((bits >> n) & 1) x += 2;
        e = W(rom, TEXT_TREE + x);
        if (e & 0x8000) break;
        x = e;
      }
      e &= 0x7F7F;
      for (let c of [e >> 8, e & 0xFF]) {
        if (c === 0x0A) return out.join('');
        if (c === 0) continue;
        if (out.length && out[out.length - 1] === '^') {
          c += 0x1F;
          out[out.length - 1] = UMLAUT[c] || ('\\x' + c.toString(16).toUpperCase().padStart(2, '0'));
        } else out.push(String.fromCharCode(c));
      }
    }
    return out.join('') + '...';
  }

  function parseRoom(rom, a) {
    let p = a + 4;
    const rec = { addr: a, scene: B(rom, a), music: B(rom, a + 1), W: W(rom, a + 2) };
    let n = B(rom, p++);
    rec.things = [];
    for (let k = 0; k < n; k++, p += 6) {
      const wx = W(rom, p), wy = W(rom, p + 2), z = (wx >> 11) | ((wy >> 11) << 5), to = W(rom, p + 4);
      rec.things.push({ x: wx & 0x7FF, y: wy & 0x7FF, z, type_off: to, thing: Math.floor(to / 7) });
    }
    n = B(rom, p++);
    rec.solid = [];
    for (let k = 0; k < n; k++, p += 12) rec.solid.push(box(rom, p));
    rec.triggers = [];
    n = B(rom, p++);
    for (let k = 0; k < n; k++, p += 14) rec.triggers.push({ box: box(rom, p), script: W(rom, p + 12) });
    rec.exits = [];
    n = B(rom, p++);
    for (let k = 0; k < n; k++, p += 14) rec.exits.push({ box: box(rom, p), entrance: W(rom, p + 12) });
    n = B(rom, p++);
    rec.waypoints = [];
    for (let k = 0; k < n; k++, p += 6) rec.waypoints.push([W(rom, p), W(rom, p + 2), W(rom, p + 4)]);
    n = B(rom, p++);
    rec.sight_blockers = [];
    for (let k = 0; k < n; k++, p += 12) rec.sight_blockers.push(box(rom, p));
    if ((p & 0xFFFF) !== rec.W) throw new Error('room ' + C.hex6(a) + ': framing ends at ' + C.hex6(p));
    let q = (a & 0xFF0000) | rec.W;
    rec.camera = [];
    while (W(rom, q) !== 0xFFFF) { rec.camera.push(W(rom, q)); q += 2; }
    return rec;
  }

  function parse(rom) {
    const entrances = [], rooms = new Map();
    for (let i = 0; i < N_ENTRANCES; i++) {
      const a = ENTRANCES + 9 * i, p = W(rom, a);
      if (p === 0xFFFF) { entrances.push(null); continue; }
      const room = ((0x99 + (p >> 15)) << 16) | (p | 0x8000);
      entrances.push({ index: i, room, facing: B(rom, a + 2), x: W(rom, a + 3), y: W(rom, a + 5), z: W(rom, a + 7) });
      rooms.set(room, null);
    }
    for (const a of [...rooms.keys()].sort((x, y) => x - y)) {
      const rec = parseRoom(rom, a);
      rec.entrances = entrances.filter(e => e && e.room === a).map(e => e.index);
      rooms.set(a, rec);
    }
    const things = [];
    for (let i = 0; i < N_THINGS; i++) {
      const a = THINGS + 7 * i;
      things.push({ thing: i, b0: B(rom, a), state: W(rom, a + 1), type: W(rom, a + 3), script: W(rom, a + 5) });
    }
    const types = [];
    for (let t = 0; t < N_TYPES; t++) {
      const a = TYPES + 6 * t, p = W(rom, a);
      types.push({ type: t, name_ptr: p, flags: W(rom, a + 4), name: p !== 0xFFFF ? text(rom, p) : '' });
    }
    // scene -> rooms using it
    const byScene = new Map();
    for (const r of rooms.values()) { if (!byScene.has(r.scene)) byScene.set(r.scene, []); byScene.get(r.scene).push(r); }
    return { entrances, rooms, things, types, byScene };
  }

  // World-map pixel of a room-space position (sprite formula, docs/formats/ROOMS.md).
  function mapPos(x, y, z) { return [(0x600 + 4 * y - 4 * x) >> 2, (0xC00 - 2 * (x + y) - 4 * z) >> 2]; }
  const FACING = ['+y', '+x+y', '+x', '+x−y', '−y', '−x−y', '−x', '−x+y'];


  // ---- encoders (inverse of parse; used by the builder, node tools/test_locedit.js proves parse(encode(x)) == x and an unedited rebuild is byte-identical)
  const u16 = v => [v & 0xFF, (v >> 8) & 0xFF];
  const boxBytes = b => b.slice(0, 6).flatMap(u16);
  function recSize(rec) {
    return 4 + 1 + 6 * rec.things.length + 1 + 12 * rec.solid.length + 1 + 14 * rec.triggers.length + 1 + 14 * rec.exits.length +
      1 + 6 * rec.waypoints.length + 1 + 12 * rec.sight_blockers.length + 2 * rec.camera.length + 2;
  }
  // bytes of a room record placed at CPU address `addr` (bank $99/$9A); W (camera pointer) is recomputed for that address
  function encodeRoom(rec, addr) {
    const o = [rec.scene, rec.music, 0, 0];
    o.push(rec.things.length);
    for (const t of rec.things) o.push(...u16((t.x & 0x7FF) | ((t.z & 31) << 11)), ...u16((t.y & 0x7FF) | ((t.z >> 5) << 11)), ...u16(t.thing * 7));
    o.push(rec.solid.length); for (const b of rec.solid) o.push(...boxBytes(b));
    o.push(rec.triggers.length); for (const t of rec.triggers) o.push(...boxBytes(t.box), ...u16(t.script));
    o.push(rec.exits.length); for (const e of rec.exits) o.push(...boxBytes(e.box), ...u16(e.entrance));
    o.push(rec.waypoints.length); for (const w of rec.waypoints) o.push(...w.flatMap(u16));
    o.push(rec.sight_blockers.length); for (const b of rec.sight_blockers) o.push(...boxBytes(b));
    const w = (addr & 0xFFFF) + o.length;
    o[2] = w & 0xFF; o[3] = w >> 8;
    for (const c of rec.camera) o.push(...u16(c));
    o.push(0xFF, 0xFF);
    return Uint8Array.from(o);
  }
  const encodeEntrance = (e, p) => Uint8Array.from([...u16(p), e.facing, ...u16(e.x), ...u16(e.y), ...u16(e.z)]);
  const encodeThing = t => Uint8Array.from([t.b0, ...u16(t.state), ...u16(t.type), ...u16(t.script)]);
  // entrance pointer P of a room record address
  const roomPtr = a => (a >>> 16) === 0x99 ? (a & 0x7FFF) : (a & 0xFFFF);
  // the record runs of banks $99 / $9A in address order: referenced records plus the unreferenced ones that sit in the gaps
  // (parsed and kept like the others). Returns { banks: Map(bank -> {start, end, spans:[{addr, size, rec, orphan}]}) }
  function layout(rom, loc) {
    const banks = new Map();
    for (const bank of [0x99, 0x9A]) {
      const recs = [...loc.rooms.values()].filter(r => (r.addr >>> 16) === bank).sort((a, b) => a.addr - b.addr);
      const spans = [];
      let pos = bank << 16 | 0x8000;
      for (const r of recs) {
        while (pos < r.addr) {           // a gap: an unreferenced record
          const o = parseRoom(rom, pos), sz = recSize(o);
          if (pos + sz > r.addr) throw new Error('layout: gap record at ' + C.hex6(pos) + ' overlaps ' + C.hex6(r.addr));
          spans.push({ addr: pos, size: sz, rec: o, orphan: true }); pos += sz;
        }
        if (pos !== r.addr) throw new Error('layout: records overlap at ' + C.hex6(r.addr));
        const sz = recSize(r); spans.push({ addr: r.addr, size: sz, rec: r, orphan: false }); pos += sz;
      }
      banks.set(bank, { start: bank << 16 | 0x8000, end: pos, spans });
    }
    return { banks };
  }

  const api = { parse, parseRoom, text, mapPos, FACING, N_ENTRANCES, ENTRANCES, THINGS, N_THINGS, N_TYPES, recSize, encodeRoom, encodeEntrance, encodeThing, roomPtr, layout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRL = api;
})(typeof self !== 'undefined' ? self : this);
