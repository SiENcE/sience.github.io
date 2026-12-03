// Edit model and builder for the DW3 editor: base ROM + user edits, undo/redo, project JSON, checks,
// buildRom (place edited text in its own bank, fix pointers, checksums) and readBack.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.DW3R;
  const T = typeof require !== 'undefined' ? require('./text.js') : root.DW3T;
  const FORMAT = 'dw3-editor-project', VERSION = 1;
  const MAX_LINE = 19;   // dialogue lines of the original: up to 18 tiles, 19 with the speaker '*'

  function Model(baseRom) {
    this.base = baseRom;
    this.msgs = T.messages(baseRom);
    this.byId = new Map();
    this.blocks = new Map();   // offset -> {offset, length, bank, addr, ids[], ptrs[], text}
    for (const m of this.msgs) {
      this.byId.set(m.id, m);
      let b = this.blocks.get(m.offset);
      if (!b) { b = { offset: m.offset, length: m.length, bank: m.bank, addr: m.addr, fixed: m.fixed, ids: [], ptrs: [], text: m.text }; this.blocks.set(m.offset, b); }
      b.ids.push(m.id);
      if (!b.ptrs.includes(m.ptr)) b.ptrs.push(m.ptr);
    }
    this.text = new Map();     // offset -> edited text
    this.undoStack = []; this.redoStack = []; this.listeners = [];
  }
  const P = Model.prototype;
  P.on = function (fn) { this.listeners.push(fn); };
  P._emit = function (ev) { for (const f of this.listeners) f(ev); };
  P.block = function (off) { return this.blocks.get(off); };
  // bytes of a text for the block at off (fixed-size records are padded, others get the F0)
  P.encodeFor = function (off, text) { const b = this.blocks.get(off); return T.encode(text, b.fixed ? b.length : undefined); };
  P.textOf = function (off) { return this.text.has(off) ? this.text.get(off) : this.blocks.get(off).text; };
  P.edited = function (off) { return this.text.has(off); };
  P.dirty = function () { return this.text.size > 0; };
  P.editCount = function () { return this.text.size; };
  P._set = function (op, val) {
    if (val === null || val === this.blocks.get(op.off).text) this.text.delete(op.off); else this.text.set(op.off, val);
  };
  P._apply = function (ops) {
    if (!ops.length) return;
    for (const op of ops) this._set(op, op.nw);
    this.undoStack.push(ops); this.redoStack = [];
    this._emit({ type: 'edit', ops });
  };
  P.undo = function () { const ops = this.undoStack.pop(); if (!ops) return false; for (const op of ops.slice().reverse()) this._set(op, op.old); this.redoStack.push(ops); this._emit({ type: 'undo', ops }); return true; };
  P.redo = function () { const ops = this.redoStack.pop(); if (!ops) return false; for (const op of ops) this._set(op, op.nw); this.undoStack.push(ops); this._emit({ type: 'redo', ops }); return true; };
  // Set the text of a message block. Throws on text that cannot be encoded (message names the position).
  P.setText = function (off, text) {
    const b = this.blocks.get(off);
    if (!b) throw new Error('no message at ' + R.fmt(off));
    const enc = this.encodeFor(off, text);
    if (b.fixed) text = T.toText(T.tokens(enc, 0, enc.length));   // padded form, as the ROM will read back
    const old = this.text.has(off) ? this.text.get(off) : null;
    const nw = text === b.text ? null : text;
    if (old === nw) return false;
    this._apply([{ t: 'text', off, old, nw }]);
    return true;
  };
  P.resetText = function (off) { if (!this.text.has(off)) return false; this._apply([{ t: 'text', off, old: this.text.get(off), nw: null }]); return true; };
  P.resetAll = function () { const ops = [...this.text.entries()].map(([off, v]) => ({ t: 'text', off, old: v, nw: null })); this._apply(ops); return ops.length; };

  // line lengths in tiles of a window text (one with line breaks, waits, pages or pauses). [ED] and [F2] also start
  // a new line (battle messages; inferred: with them as breaks no original line is longer than 19 tiles)
  function longLines(text) {
    if (!/\[wait\]|\[page\]|\[pause|\n/.test(text)) return [];
    const res = [];
    text.split(/\n|\[page\]|\[wait\]|\[ED\]|\[F2\]/).forEach((line, i) => {
      let n = 0;
      try { const enc = T.encode(line); for (let k = 0; k < enc.length; k++) { const c = enc[k]; if (c < 0xE0) n++; else k += T.CTRL_ARGS[c] || 0; } } catch (e) { return; }
      if (n > MAX_LINE) res.push({ line: i + 1, tiles: n });
    });
    return res;
  }
  // space per bank: free run at the bank end + what edits free or need
  P.bankSpace = function (bank) {
    const free = T.bankFree(this.base, bank);
    let need = 0;
    for (const [off, text] of this.text) {
      const b = this.blocks.get(off);
      if (b.bank !== bank) continue;
      need += this.encodeFor(off, text).length - b.length;
    }
    return { free: free.size, delta: need, left: free.size - need };
  };
  // problems: [{sev:'error'|'warning'|'note', msg, off}]
  P.problems = function () {
    const out = [], banks = new Set();
    for (const [off, text] of this.text) {
      const b = this.blocks.get(off);
      banks.add(b.bank);
      for (const L of longLines(text)) out.push({ sev: 'warning', off, msg: b.ids[0] + ': line ' + L.line + ' is ' + L.tiles + ' tiles wide (the window shows ' + (MAX_LINE - 1) + ', 19 with the leading *)' });
      if (b.ids.length > 1) out.push({ sev: 'note', off, msg: b.ids[0] + ': this text is shared by ' + b.ids.length + ' ids (' + b.ids.slice(0, 6).join(', ') + (b.ids.length > 6 ? ', ...' : '') + '); the edit changes all of them' });
    }
    for (const bank of [...banks].sort((a, b) => a - b)) {
      const s = this.bankSpace(bank);
      if (s.left < 0) out.push({ sev: 'error', off: null, msg: 'bank $' + R.hx(bank, 2) + ': the edited texts need ' + (-s.left) + ' bytes more than the free space (' + s.free + ' bytes) allows' });
    }
    return out;
  };

  // ---- builder ----
  // Edited texts stay in their bank: in place when they fit, otherwise first-fit into the free run at the
  // bank end or into slots freed by moved texts; all pointer words of the block are rewritten.
  function buildRom(model) {
    const rom = new Uint8Array(model.base);
    const errors = [], moved = [], changed = new Uint8Array(rom.length);
    const byBank = new Map();
    for (const [off, text] of model.text) {
      const b = model.blocks.get(off);
      if (!byBank.has(b.bank)) byBank.set(b.bank, []);
      byBank.get(b.bank).push({ b, bytes: model.encodeFor(off, text), text });
    }
    const mark = (o, n) => { for (let i = 0; i < n; i++) changed[o + i] = 1; };
    for (const [bank, list] of byBank) {
      const fr = T.bankFree(model.base, bank);
      const free = fr.size > 0 ? [[fr.start, fr.end]] : [];
      const grow = [];
      for (const e of list) {
        if (e.bytes.length <= e.b.length) {
          rom.set(e.bytes, e.b.offset); mark(e.b.offset, e.b.length);
          rom.fill(0, e.b.offset + e.bytes.length, e.b.offset + e.b.length);
          if (e.bytes.length < e.b.length) free.push([e.b.offset + e.bytes.length, e.b.offset + e.b.length]);
        } else grow.push(e);
      }
      for (const e of grow) { free.push([e.b.offset, e.b.offset + e.b.length]); rom.fill(0, e.b.offset, e.b.offset + e.b.length); mark(e.b.offset, e.b.length); }
      grow.sort((x, y) => y.bytes.length - x.bytes.length || x.b.offset - y.b.offset);
      for (const e of grow) {
        free.sort((x, y) => x[0] - y[0]);
        const slot = free.find(f => f[1] - f[0] >= e.bytes.length);
        if (!slot) { errors.push('bank $' + R.hx(bank, 2) + ': no room for ' + e.b.ids[0] + ' (' + e.bytes.length + ' bytes)'); continue; }
        const at = slot[0];
        slot[0] += e.bytes.length;
        rom.set(e.bytes, at); mark(at, e.bytes.length);
        const addr = R.cpu(at)[1];
        for (const p of e.b.ptrs) { rom[p] = addr & 0xFF; rom[p + 1] = addr >> 8; mark(p, 2); }
        moved.push({ id: e.b.ids[0], from: e.b.offset, to: at });
      }
    }
    R.fixChecksums(rom); mark(0x14D, 3);
    return { rom, errors, moved, changed };
  }
  // decode the built ROM again: every message must read back as expected and nothing else may differ
  function readBack(model, built) {
    const errs = [];
    let ms;
    try { ms = T.messages(built.rom); } catch (e) { return ['readBack: tables do not decode: ' + e.message]; }
    if (ms.length !== model.msgs.length) errs.push('readBack: ' + ms.length + ' messages, expected ' + model.msgs.length);
    for (let i = 0; i < Math.min(ms.length, model.msgs.length); i++) {
      const want = model.textOf(model.msgs[i].offset);
      if (ms[i].id !== model.msgs[i].id || ms[i].text !== want || !ms[i].ends) { errs.push('readBack: ' + model.msgs[i].id + ' differs'); if (errs.length > 20) break; }
    }
    let other = 0;
    for (let i = 0; i < built.rom.length; i++) if (built.rom[i] !== model.base[i] && !built.changed[i]) other++;
    if (other) errs.push('readBack: ' + other + ' bytes changed outside the edited texts and pointers');
    if (!R.checksumsOk(built.rom)) errs.push('readBack: checksums not valid');
    return errs;
  }
  P.build = function () {
    const errs = this.problems().filter(p => p.sev === 'error').map(p => p.msg);
    if (errs.length) return { ok: false, errors: errs };
    const built = buildRom(this);
    if (built.errors.length) return { ok: false, errors: built.errors };
    const rb = readBack(this, built);
    return { ok: rb.length === 0, errors: rb, rom: built.rom, moved: built.moved };
  };

  // ---- project JSON (only the user's changes) ----
  P.toProject = function () {
    const text = {};
    for (const [off, t] of [...this.text].sort((a, b) => a[0] - b[0])) text[this.blocks.get(off).ids[0]] = t;
    return { format: FORMAT, version: VERSION, rom: { crc32: R.hx(R.crc32(this.base), 8) }, text };
  };
  P.loadProject = function (obj) {
    if (!obj || obj.format !== FORMAT) throw new Error('not a ' + FORMAT + ' file');
    if (obj.version > VERSION) throw new Error('project version ' + obj.version + ' is newer than this editor (' + VERSION + ')');
    const ops = [], warn = [];
    for (const id of Object.keys(obj.text || {})) {
      const m = this.byId.get(id);
      if (!m) { warn.push('unknown text id ' + id); continue; }
      const t = obj.text[id];
      try { this.encodeFor(m.offset, t); } catch (e) { warn.push(id + ': ' + e.message); continue; }
      const old = this.text.has(m.offset) ? this.text.get(m.offset) : null;
      const nw = t === this.blocks.get(m.offset).text ? null : t;
      if (old !== nw) ops.push({ t: 'text', off: m.offset, old, nw });
    }
    this._apply(ops);
    return { applied: ops.length, warnings: warn };
  };

  const api = { Model, buildRom, readBack, longLines, FORMAT, VERSION, MAX_LINE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3E = api;
})(typeof self !== 'undefined' ? self : this);
