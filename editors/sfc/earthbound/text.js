// EarthBound text: characters, dictionary compression, control codes (port of tools/eb_text.py, docs/formats/TEXT.md).
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.EBR;
  const H = R.hiromOff, DICT = 0xC8CDED;
  const CC = {
    0x00: ['LINE', []], 0x01: ['NEWLINE', []], 0x02: ['END', []], 0x03: ['PROMPT', []], 0x04: ['SET_FLAG', [2]], 0x05: ['CLEAR_FLAG', [2]],
    0x06: ['JUMP_IF_FLAG', [2, 'P']], 0x07: ['GET_FLAG', [2]], 0x08: ['CALL', ['P']], 0x09: ['JUMP_MULTI', ['N']], 0x0A: ['JUMP', ['P']],
    0x0B: ['TEST_EQ', [1]], 0x0C: ['TEST_NE', [1]], 0x0D: ['COPY_TO_ARG', [1]], 0x0E: ['STORE_SEC', [1]], 0x0F: ['INC_SEC', []],
    0x10: ['PAUSE', [1]], 0x11: ['MENU', []], 0x12: ['CLEAR_LINE', []], 0x13: ['HALT', []], 0x14: ['PROMPT_ALWAYS', []],
  };
  const CC_SUB = {
    0x18: { 0x00: [], 0x01: [1], 0x02: [], 0x03: [1], 0x04: [], 0x05: [1, 1], 0x06: [], 0x07: [4, 1], 0x08: [1], 0x09: [1], 0x0A: [], 0x0D: [1, 1] },
    0x19: { 0x02: [], 0x04: [], 0x05: [1, 2], 0x10: [1], 0x11: [1], 0x14: [], 0x16: [1, 1], 0x18: [1], 0x19: [2], 0x1A: [1], 0x1B: [1], 0x1C: [1, 1],
      0x1D: [1, 1], 0x1E: [], 0x1F: [], 0x20: [], 0x21: [1], 0x22: [2, 1, 1], 0x23: [2, 2, 1], 0x24: [2, 2], 0x25: [1], 0x26: [1], 0x27: [1], 0x28: [1] },
    0x1A: { 0x00: ['P', 'P', 'P', 'P', 1], 0x01: ['P', 'P', 'P', 'P', 1], 0x05: [1, 1], 0x06: [1], 0x07: [], 0x0A: [], 0x0B: [] },
    0x1B: { 0x00: [], 0x01: [], 0x02: ['P'], 0x03: ['P'], 0x04: [], 0x05: [], 0x06: [] },
    0x1C: { 0x00: [1], 0x01: [1], 0x02: [1], 0x03: [1], 0x04: [], 0x05: [1], 0x06: [1], 0x07: [1], 0x08: [1], 0x09: [], 0x0A: [4], 0x0B: [4], 0x0C: [1],
      0x0D: [], 0x0E: [], 0x0F: [], 0x11: [1], 0x12: [1], 0x13: [1, 1], 0x14: [1], 0x15: [1] },
    0x1D: { 0x00: [1, 1], 0x01: [1, 1], 0x02: [1], 0x03: [1], 0x04: [1, 1], 0x05: [1, 1], 0x06: [4], 0x07: [4], 0x08: [2], 0x09: [2], 0x0A: [1], 0x0B: [1],
      0x0C: [2], 0x0D: [1, 2], 0x0E: [1, 1], 0x0F: [2], 0x10: [2], 0x11: [2], 0x12: [2], 0x13: [2], 0x14: [4], 0x15: [2], 0x17: [4], 0x18: [1], 0x19: [1],
      0x20: [], 0x21: [1], 0x22: [], 0x23: [1], 0x24: [1] },
    0x1E: { 0x00: [1, 1], 0x01: [1, 1], 0x02: [1, 1], 0x03: [1, 1], 0x04: [1, 1], 0x05: [1, 1], 0x06: [1, 1], 0x07: [1, 1], 0x08: [1, 1], 0x09: [1, 4],
      0x0A: [4], 0x0B: [4], 0x0C: [1, 1], 0x0D: [1, 1], 0x0E: [1, 1] },
    0x1F: { 0x00: [1, 1], 0x01: [1], 0x02: [1], 0x03: [], 0x04: [1], 0x05: [], 0x06: [], 0x07: [1], 0x11: [1], 0x12: [1], 0x13: [1, 1], 0x14: [1],
      0x15: [2, 2, 1], 0x16: [2, 1], 0x17: [2, 2, 1], 0x18: [1, 1, 1, 1, 1, 1, 1], 0x19: [1, 1, 1, 1, 1, 1, 1], 0x1A: [2, 1], 0x1B: [2], 0x1C: [1, 1],
      0x1D: [1], 0x1E: [2, 1], 0x1F: [2, 1], 0x20: [1, 1], 0x21: [1], 0x23: [2], 0x30: [], 0x31: [], 0x41: [1], 0x50: [], 0x51: [], 0x52: [1], 0x60: [1],
      0x61: [], 0x62: [1], 0x63: ['P'], 0x64: [], 0x65: [], 0x66: [1, 1, 'P'], 0x67: [1], 0x68: [], 0x69: [], 0x71: [1, 1], 0x81: [1, 1], 0x83: [1, 1],
      0x90: [], 0xA0: [], 0xA1: [], 0xA2: [], 0xB0: [], 0xC0: ['N'], 0xD0: [1], 0xD1: [], 0xD2: [1], 0xD3: [1], 0xE1: [2, 1], 0xE4: [2, 1], 0xE5: [1],
      0xE6: [2], 0xE7: [2], 0xE8: [1], 0xE9: [2], 0xEA: [2], 0xEB: [1, 1], 0xEC: [1, 1], 0xED: [], 0xEE: [2], 0xEF: [2], 0xF0: [], 0xF1: [2, 2],
      0xF2: [2, 2], 0xF3: [2, 1], 0xF4: [2] },
  };
  const char = (b) => (b >= 0x50 && b < 0xB0 ? String.fromCharCode(b - 0x30) : null);
  const hex = (v) => v.toString(16).toUpperCase();

  function EbText(rom) { this.rom = rom; this.dict = new Map(); }
  const P = EbText.prototype;
  P.dictEntry = function (n) {
    if (this.dict.has(n)) return this.dict.get(n);
    const r = this.rom, o = H(DICT) + 4 * n; let p = H(r[o] | r[o + 1] << 8 | r[o + 2] << 16); const s = [];
    while (r[p]) s.push(r[p++]);
    const u = Uint8Array.from(s); this.dict.set(n, u); return u;
  };
  P._args = function (o, spec) {
    const r = this.rom, vals = [], ptrs = [], p4 = () => { const v = (r[o] | r[o + 1] << 8 | r[o + 2] << 16 | r[o + 3] << 24) >>> 0; o += 4; return v; };
    for (const a of spec) {
      if (a === 'P') { const v = p4(); vals.push(v); ptrs.push(v); }
      else if (a === 'N') { const n = r[o++]; vals.push(n); for (let i = 0; i < n; i++) { const v = p4(); vals.push(v); ptrs.push(v); } }
      else if (a === 1) vals.push(r[o++]);
      else { vals.push(r[o] | r[o + 1] << 8); o += 2; }
    }
    return { o, vals, ptrs };
  };
  // Instructions from file offset off until END or an unconditional jump: [{ o, kind: 'text'|'dict'|'cc'|'bad', ..., end }]
  P.decodeAt = function (off, limit) {
    const r = this.rom, out = [], end = Math.min(r.length, off + (limit || 4096)); let o = off, label = false;   // label: after [19 02] the next END ends only the menu label
    while (o < end) {
      const b = r[o];
      if (b >= 0x20) { const s = o; while (o < end && r[o] >= 0x20) o++; out.push({ o: s, kind: 'text', bytes: r.subarray(s, o), end: o }); continue; }
      if (b >= 0x15 && b <= 0x17) { const n = (b - 0x15) * 256 + r[o + 1]; out.push({ o, kind: 'dict', n, bytes: this.dictEntry(n), end: o + 2 }); o += 2; continue; }
      if (CC[b]) { const a = this._args(o + 1, CC[b][1]); out.push({ o, kind: 'cc', code: b, sub: null, vals: a.vals, ptrs: a.ptrs, end: a.o }); o = a.o; if (b === 0x02 && label) { label = false; continue; } if (b === 0x02 || b === 0x0A) break; continue; }
      if (CC_SUB[b]) {
        const sub = r[o + 1]; if (!(sub in CC_SUB[b])) { out.push({ o, kind: 'bad', b, end: o + 1 }); break; }
        const a = this._args(o + 2, CC_SUB[b][sub]); out.push({ o, kind: 'cc', code: b, sub, vals: a.vals, ptrs: a.ptrs, end: a.o }); o = a.o;
        if (b === 0x19 && sub === 0x02) label = true;
        if (b === 0x1F && sub === 0x63) break; continue;
      }
      out.push({ o, kind: 'bad', b, end: o + 1 }); break;
    }
    return out;
  };
  P.ccName = function (i) { return CC[i.code] ? CC[i.code][0] : hex(i.code).padStart(2, '0') + ' ' + hex(i.sub).padStart(2, '0'); };
  const chars = (bytes) => Array.from(bytes, (b) => char(b) || '[' + hex(b).padStart(2, '0') + ']').join('');
  P.chars = chars;
  // Same readable form as tools/eb_text.py to_string().
  P.toString = function (ins) {
    let s = '';
    for (const i of ins) {
      if (i.kind === 'text' || i.kind === 'dict') s += chars(i.bytes);
      else if (i.kind === 'cc') {
        if (i.code === 0x00) s += '\n'; else if (i.code === 0x03) s += ' [prompt]\n'; else if (i.code === 0x02) s += ' [end]';
        else s += '[' + this.ccName(i) + (i.vals.length ? ' ' + i.vals.map(hex).join(' ') : '') + ']';
      } else s += '[?' + hex(i.b).padStart(2, '0') + ']';
    }
    return s;
  };
  // Every block start reachable from roots [[name, addr24]]: Map addr -> [users], sorted by address.
  P.blocks = function (roots) {
    const users = new Map(), todo = [];
    for (const [name, p] of roots) if (p >= 0xC00000 && p < 0xF00000) { if (!users.has(p)) users.set(p, []); users.get(p).push(name); todo.push(p); }
    const seen = new Set();
    while (todo.length) {
      const p = todo.pop(); if (seen.has(p)) continue; seen.add(p);
      for (const i of this.decodeAt(H(p))) if (i.kind === 'cc') for (const q of i.ptrs) if (q >= 0xC00000 && q < 0xF00000) { if (!users.has(q)) users.set(q, []); todo.push(q); }
    }
    return new Map([...users.entries()].sort((a, b) => a[0] - b[0]));
  };
  // Which shop a clerk opens (docs/formats/DATA.md "Shops", port of tools/eb_shop.py): a text sets a flag, the dispatcher block $C5:D5AB maps flag -> [1A 06 N].
  const SHOP_TABLE = 0xC5D5AB;
  P.shopFlags = function () {
    if (this._shopFlags) return this._shopFlags;
    const out = new Map();
    for (const i of this.decodeAt(H(SHOP_TABLE))) if (i.kind === 'cc' && i.code === 0x06) for (const j of this.decodeAt(H(i.ptrs[0]))) if (j.kind === 'cc' && j.code === 0x1A && j.sub === 0x06) out.set(i.vals[0], j.vals[0]);
    return (this._shopFlags = out);
  };
  // Sorted shop ids a text can open (only texts that reach the dispatcher block count).
  P.shopsOf = function (ptr) {
    const flags = this.shopFlags(), seen = new Set(), todo = [ptr], sets = new Set(); let hit = false;
    const dc = this._dc || (this._dc = new Map());
    while (todo.length) {
      const q = todo.pop(); if (seen.has(q) || q < 0xC00000 || q >= 0xF00000) continue; seen.add(q);
      if (q === SHOP_TABLE) hit = true;
      let ins = dc.get(q); if (!ins) { ins = this.decodeAt(H(q)); dc.set(q, ins); }
      for (const i of ins) if (i.kind === 'cc') { if (i.code === 0x04 && flags.has(i.vals[0])) sets.add(flags.get(i.vals[0])); for (const x of i.ptrs) todo.push(x); }
    }
    return hit ? [...sets].sort((a, b) => a - b) : [];
  };
  // The debug progress menu $C5:908C..$C5:9895 (port of tools/eb_flags.py): 34 scripts [SET/CLEAR_FLAG ...][18 07 N 0], step N ascending in story order.
  P.progressSteps = function () {
    if (this._steps) return this._steps;
    const out = []; let a = 0xC5908C;
    while (a < 0xC59895) {
      const ins = this.decodeAt(H(a)); if (!ins.length) break;
      const sets = [], clears = []; let step = null;
      for (const i of ins) if (i.kind === 'cc') { if (i.code === 0x04) sets.push(i.vals[0]); else if (i.code === 0x05) clears.push(i.vals[0]); else if (i.code === 0x18 && i.sub === 0x07) step = i.vals[0]; }
      if (step !== null) out.push({ step, addr: a, sets, clears });
      a = 0xC00000 | ins[ins.length - 1].end;
    }
    return (this._steps = out);
  };
  P.stepOf = function (flag) { const s = this.progressSteps().find((q) => q.sets.includes(flag)); return s ? s.step : null; };
  const api = { EbText, CC, CC_SUB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBT = api;
})(typeof self !== 'undefined' ? self : this);
