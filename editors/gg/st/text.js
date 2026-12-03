// Dialogue text of Sylvan Tale (English v1.01): decoder/encoder for the message strings, the 1bpp font, event-script scanning and the
// free-space allocator used when messages are edited. Port of tools/text.py (tests: tools/test_text.js). Format: docs/TEXT.md.
//   bank 7  $8A5E        message pointer table, 221 words (ids 0-220)
//   bank 7  $8C18-$BFCE  message strings: glyph codes < $F0, control codes >= $F0, each message ends with $FF
//   bank 7  $8000-$8A5D  event scripts (they show messages with `FE n`)
//   bank 21 $804A        font: 8x8 1bpp, 8 bytes per glyph, glyph index = text code
// Pure functions, no DOM.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.SYLR;
  const MSG_BANK = 7, MSG_TABLE = 0x8A5E, MSG_COUNT = 221, STR_START = 0x8C18, STR_END = 0xC000, FONT = [21, 0x804A], SCRIPT_START = 0x8000, SCRIPT_END = 0x8A5E;
  const BOX = { cols: 18, lines: 3 };
  // bank 7 also holds the palette records $B283-$B88F (tools/catalog.py, docs 8A.4) inside the block of leftover Japanese text: never free
  const PROTECTED = [[0xB283, 0xB890]];

  const GLYPH = { 0x00: ' ' };
  for (let i = 0; i < 10; i++) GLYPH[0x01 + i] = String(i);
  for (let i = 0; i < 26; i++) { GLYPH[0x0B + i] = String.fromCharCode(65 + i); GLYPH[0x33 + i] = String.fromCharCode(97 + i); }
  Object.assign(GLYPH, {
    0x25: '-', 0x26: '“', 0x27: '”', 0x28: '!', 0x29: '?', 0x2D: ',', 0x2E: '.', 0x2F: "'", 0x30: ':', 0x31: '…', 0x32: '&',
    0x4D: "'s", 0x4E: "'t", 0x4F: "'ll", 0x50: "'v", 0x51: "'d", 0x52: "'r", 0x53: "'e", 0x54: "'p",
    0x57: 'il', 0x58: 'li', 0x59: 'll', 0x5A: "' ", 0x5B: " '", 0x5C: 'il',
    0xA3: '!?', 0xA4: '!!', 0xA5: '~', 0xA6: '♥', 0xA7: '○', 0xA8: '×', 0xA9: '△', 0xAA: '□',
  });
  const BANNER = { 0x74: 'Verda', 0x79: 'Flora', 0x7E: 'Sylva?' };      // first of 5 consecutive banner tiles
  const CONTROLS = { 0xF4: ['sfx', 1], 0xF5: ['clear', 0], 0xF6: ['choice', 0], 0xF7: ['home', 0], 0xF8: ['speed', 1], 0xF9: ['F9', 0], 0xFA: ['FA', 0],
    0xFB: ['color', 1], 0xFC: ['pause', 0], 0xFD: ['wait', 0], 0xFE: ['nl', 0], 0xFF: ['end', 0] };
  const NAME2CODE = {}; for (const c in CONTROLS) NAME2CODE[CONTROLS[c][0]] = +c;
  const hex2 = v => v.toString(16).toUpperCase().padStart(2, '0');

  function decode(bytes) {
    let out = '', i = 0;
    while (i < bytes.length) {
      const c = bytes[i++];
      if (CONTROLS[c]) {
        const [name, n] = CONTROLS[c], args = bytes.slice(i, i + n); i += n;
        if (c === 0xFE) out += '\n'; else if (n) out += '{' + name + ':' + Array.from(args, hex2).join('') + '}'; else out += '{' + name + '}';
      } else if (GLYPH[c] !== undefined) out += GLYPH[c];
      else if (BANNER[c] && [1, 2, 3, 4].every(k => bytes[i + k - 1] === c + k)) { out += '{banner:' + BANNER[c] + '}'; i += 4; }
      else out += '{' + hex2(c) + '}';
    }
    return out;
  }

  const SINGLE = {}, MULTI = [];
  for (const k in GLYPH) { const v = GLYPH[k], c = +k; if (v.length === 1 && c !== 0x5C) SINGLE[v] = c; else if (v.length > 1 && c !== 0x57 && c !== 0x5C) MULTI.push([v, c]); }
  MULTI.sort((a, b) => b[0].length - a[0].length);

  // text -> bytes (no final $FF); throws Error('...') with the offending character
  function encode(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n') { out.push(0xFE); i++; continue; }
      if (ch === '{') {
        const j = s.indexOf('}', i); if (j < 0) throw new Error('unterminated { tag');
        const tag = s.slice(i + 1, j); i = j + 1;
        if (tag.startsWith('banner:')) { const base = Object.keys(BANNER).find(k => BANNER[k] === tag.slice(7)); if (base === undefined) throw new Error('unknown banner ' + tag); for (let k = 0; k < 5; k++) out.push(+base + k); continue; }
        const [name, arg] = tag.split(':');
        if (NAME2CODE[name] !== undefined) {
          out.push(NAME2CODE[name]);
          const n = CONTROLS[NAME2CODE[name]][1];
          if (n) { if (!/^([0-9a-fA-F]{2}){1}$/.test(arg || '')) throw new Error('{' + name + '} needs a 2-digit hex argument, e.g. {' + name + ':77}'); out.push(parseInt(arg, 16)); }
          continue;
        }
        if (/^[0-9a-fA-F]{2}$/.test(tag)) { out.push(parseInt(tag, 16)); continue; }
        throw new Error('unknown tag {' + tag + '}');
      }
      let hit = false;
      for (const [v, k] of MULTI) if (s.startsWith(v, i)) { out.push(k); i += v.length; hit = true; break; }
      if (hit) continue;
      if (s.startsWith('il', i)) { const nx = s[i + 2]; out.push(nx === 'l' || nx === 'i' ? 0x5C : 0x57); i += 2; continue; }
      if (SINGLE[ch] === undefined) throw new Error('the font has no glyph for "' + ch + '"');
      out.push(SINGLE[ch]); i++;
    }
    return Uint8Array.from(out);
  }

  const b7 = (rom, a) => rom[MSG_BANK * R.BANK + a - 0x8000];
  const w7 = (rom, a) => b7(rom, a) | (b7(rom, a + 1) << 8);

  // bytes of the message at CPU address ptr (bank 7), without the final $FF; $FF can also be an argument byte
  function rawAt(rom, ptr) {
    const out = []; let a = ptr;
    for (;;) {
      const c = b7(rom, a++); if (c === 0xFF) break;
      out.push(c);
      if (CONTROLS[c]) for (let k = 0; k < CONTROLS[c][1]; k++) out.push(b7(rom, a++));
    }
    return Uint8Array.from(out);
  }

  // all messages + the unreferenced gaps of the string area (free space for edits)
  function load(rom) {
    const messages = [];
    for (let id = 0; id < MSG_COUNT; id++) {
      const ptr = w7(rom, MSG_TABLE + 2 * id), raw = rawAt(rom, ptr);
      messages.push({ id, ptr, raw, text: decode(raw), len: raw.length + 1 });
    }
    return { messages, gaps: freeGaps(messages) };
  }

  // byte ranges [start, end) (CPU addresses) in $8C18-$BFFF not covered by any message; each gap is trimmed to what is really unreferenced
  function freeGaps(messages) {
    const used = [...new Set(messages.map(m => m.ptr))].map(p => [p, p + messages.find(m => m.ptr === p).len]).sort((a, b) => a[0] - b[0]);
    const gaps = []; let at = STR_START;
    for (const [s, e] of used) { if (s > at) gaps.push([at, s]); at = Math.max(at, e); }
    if (at < STR_END) gaps.push([at, STR_END]);
    const out = [];
    for (const g of gaps) {                                   // cut the protected data out of the gaps
      let parts = [g.slice()];
      for (const [ps, pe] of PROTECTED) parts = parts.flatMap(([a, b]) => (pe <= a || ps >= b) ? [[a, b]] : [[a, Math.min(b, ps)], [Math.max(a, pe), b]].filter(x => x[1] > x[0]));
      out.push(...parts);
    }
    return out.filter(g => g[1] - g[0] >= 4);
  }

  // ---- font ----
  const glyphRows = (rom, code) => { const o = R.off(FONT[0], FONT[1]) + code * 8; return rom.subarray(o, o + 8); };

  // paginate a message for the preview: pages of lines of glyph codes (box 18 x 3); {wait} / {home} / {clear} start a new page
  function pages(bytes) {
    const out = []; let page = [[]], i = 0;
    const flush = () => { if (page.some(l => l.length) || !out.length) out.push(page); page = [[]]; };
    let color = 0x44, speed = 4;
    while (i < bytes.length) {
      const c = bytes[i++];
      if (CONTROLS[c]) {
        const n = CONTROLS[c][1], arg = n ? bytes[i] : 0; i += n;
        if (c === 0xFE) page.push([]);
        else if (c === 0xFD || c === 0xF5 || c === 0xF7) flush();
        else if (c === 0xFB) color = arg;
      } else page[page.length - 1].push({ code: c, color });
    }
    flush();
    return out;
  }
  const lineStats = bytes => { // problems against the 18 x 3 text box
    const probs = []; let line = 0, col = 0, i = 0, pg = 1, ln = 1;
    while (i < bytes.length) {
      const c = bytes[i++];
      if (CONTROLS[c]) {
        const n = CONTROLS[c][1]; i += n;
        if (c === 0xFE) { ln++; col = 0; if (ln > BOX.lines) probs.push('page ' + pg + ' has more than ' + BOX.lines + ' lines'); }
        else if (c === 0xFD || c === 0xF5 || c === 0xF7) { pg++; ln = 1; col = 0; }
      } else { col++; if (col > BOX.cols) { probs.push('page ' + pg + ' line ' + ln + ' is longer than ' + BOX.cols + ' cells'); col = -1e9; } }
    }
    return [...new Set(probs)];
  };

  // what makes the builder refuse a message: a line wider than the box, a sound id the engine has no table entry for, an end code inside the text
  const soundOk = id => id === 0 || (id >= 0x81 && id <= 0xD9);
  const textErrors = bytes => {
    const probs = lineStats(bytes).filter(p => /longer than/.test(p));
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      if (c === 0xFF) { probs.push('it contains an end code ($FF) inside the text'); break; }
      if (CONTROLS[c]) { if (c === 0xF4 && !soundOk(bytes[i + 1])) probs.push(`{sfx:${hex2(bytes[i + 1])}} is not a song ($81-$9F), an effect ($A0-$D6) or a sound command ($D7-$D9)`); i += CONTROLS[c][1]; }
    }
    return [...new Set(probs)];
  };

  // ---- event scripts ----
  // length of the op at a, and the branch targets it has
  function opAt(rom, a) {
    const c = b7(rom, a), arg = k => b7(rom, a + k);
    switch (c) {
      case 0xFF: case 0xF5: return { len: 1, end: true };
      case 0xFE: return { len: 2, msg: arg(1) };
      case 0xFC: case 0xFB: case 0xF3: case 0xF1: case 0xEF: return { len: c === 0xFB ? 3 : 2 };
      case 0xFA: { const t = arg(1); return t >= 1 && t <= 3 ? { len: 8, jumps: [w7(rom, a + 4), w7(rom, a + 6)] } : { len: 6, jumps: [w7(rom, a + 2), w7(rom, a + 4)] }; }
      case 0xF9: case 0xF8: return { len: 3 };
      case 0xF7: case 0xF6: case 0xF4: return { len: 4 };
      default: return { len: 1 };
    }
  }
  // messages a script can show, following its branches (in discovery order)
  function scriptMessages(rom, start) {
    const msgs = [], seen = new Set(), todo = [start];
    while (todo.length) {
      let a = todo.pop();
      while (a >= SCRIPT_START && a < SCRIPT_END && !seen.has(a)) {
        seen.add(a); const op = opAt(rom, a);
        if (op.msg !== undefined && !msgs.includes(op.msg)) msgs.push(op.msg);
        if (op.jumps) op.jumps.slice().reverse().forEach(j => todo.push(j));
        if (op.end) break;
        a += op.len;
      }
    }
    return msgs;
  }
  // the script blocks (start..END) of $8000-$8A5D: [{ addr, end, messages (linear) }]
  function scriptBlocks(rom) {
    const blocks = []; let a = SCRIPT_START, start = a, msgs = [];
    while (a < SCRIPT_END) {
      const op = opAt(rom, a); if (op.msg !== undefined) msgs.push(op.msg);
      a += op.len;
      if (op.end) { blocks.push({ addr: start, end: a - 1, messages: msgs }); start = a; msgs = []; }
    }
    return blocks;
  }

  // Which script an object record starts (docs/TEXT.md 6, 8): measured by playing the game / read from the handlers. null = unknown.
  const NPC16 = { 0: 0x801D, 1: 0x8037, 2: 0x8051, 3: 0x895C, 4: 0x80D3, 5: 0x80DC, 6: 0x8109 };   // type 16, p1 = NPC id
  const TYPE_SCRIPT = { 15: 0x8965, 22: 0x8484, 28: 0x8245, 62: 0x87AF };                          // one script per type
  // rom (optional) enables the rules that read a word table of the game: type 11 (area banner, p2 -> $1986), 24 (art scrolls, p2 -> 1:$53AD),
  // 25 (Lamp / Compass, p1 -> 1:$5463), 41 / 50 (treasure chest, p3-$12 -> $28E6, docs/TEXT.md 8), 63 (p1 = 0 -> $87F6, else $8812)
  function recordScript(r, rom) {
    if (r.type === 16) return NPC16[r.p1] || null;
    if (r.type === 32) return r.p2 <= 5 ? 0x843B + 9 * r.p2 : null;                                // signs: p2 selects consecutive 9-byte scripts
    const ok = w => w >= SCRIPT_START && w < SCRIPT_END && w !== 0x8000 ? w : null, word = (a, i) => rom[a + 2 * i] | (rom[a + 2 * i + 1] << 8);   // banks 0 and 1 sit at file offset = CPU address
    if (rom) {
      if (r.type === 11) return r.p2 < 11 ? ok(word(0x1986, r.p2)) : null;
      if (r.type === 24) return r.p2 < 7 ? ok(word(0x53AD, r.p2)) : null;
      if (r.type === 25) return r.p1 < 2 ? ok(word(0x5463, r.p1)) : null;
      if (r.type === 41 || r.type === 50) { const k = r.p3 - 0x12; return k >= 0 && k < 40 ? ok(word(0x28E6, k)) : null; }
      if (r.type === 63) return r.p1 === 0 ? 0x87F6 : 0x8812;
    }
    return TYPE_SCRIPT[r.type] || null;
  }

  // ---- edits: write changed messages into a copy of the cart ----
  // texts = { id: string }. A message is rewritten in place when it fits its old space and its pointer is not shared with other ids
  // (41 unused ids share one placeholder string); otherwise it goes into a free gap of the string area and its table entry is redirected.
  function applyTexts(out, model, texts, report) {
    const msgs = model.text.messages, base = MSG_BANK * R.BANK - 0x8000, gaps = model.text.gaps.map(g => g.slice());
    const shared = {}; msgs.forEach(m => { shared[m.ptr] = (shared[m.ptr] || 0) + 1; });
    // a string that overlaps another one (message 119 is the tail of 117) must not be rewritten in place either
    const spans = [...new Set(msgs.map(m => m.ptr))].map(p => [p, p + msgs.find(m => m.ptr === p).len]);
    const overlapped = m => spans.some(([s, e]) => s !== m.ptr && s < m.ptr + m.len && m.ptr < e);
    const encoded = [];
    for (const k of Object.keys(texts).map(Number).sort((a, b) => a - b)) {
      if (!(k >= 0 && k < MSG_COUNT)) { report.errors.push('text: unknown message id ' + k); continue; }
      let bytes; try { bytes = encode(texts[k]); } catch (e) { report.errors.push('message ' + k + ': ' + e.message); continue; }
      if (bytes.length === msgs[k].raw.length && bytes.every((v, i) => v === msgs[k].raw[i])) continue;     // unchanged
      const stockBad = textErrors(msgs[k].raw), bad = textErrors(bytes).filter(p => !stockBad.includes(p));  // (message 42 has a long line in the stock game)
      if (bad.length) { bad.forEach(p => report.errors.push(`message ${k}: ${p}`)); continue; }
      encoded.push({ id: k, bytes: Uint8Array.from([...bytes, 0xFF]) });
    }
    const moved = [];
    for (const e of encoded) {                                                   // in place first
      const m = msgs[e.id];
      if (shared[m.ptr] === 1 && !overlapped(m) && e.bytes.length <= m.len) {
        out.set(e.bytes, base + m.ptr); (report.texts = report.texts || []).push({ id: e.id, inPlace: true, bytes: e.bytes.length });
        if (m.len - e.bytes.length >= 4) gaps.push([m.ptr + e.bytes.length, m.ptr + m.len]);      // the freed tail can hold relocated messages
      }
      else moved.push(e);
    }
    moved.sort((a, b) => b.bytes.length - a.bytes.length);                      // first fit, longest first
    for (const e of moved) {
      const g = gaps.find(x => x[1] - x[0] >= e.bytes.length);
      if (!g) { report.errors.push(`message ${e.id}: ${e.bytes.length} bytes do not fit into the free space of bank 7 (${gaps.reduce((s, x) => s + x[1] - x[0], 0)} bytes left in the largest gaps)`); continue; }
      out.set(e.bytes, base + g[0]);
      const tp = base + MSG_TABLE + 2 * e.id; out[tp] = g[0] & 255; out[tp + 1] = g[0] >> 8;
      (report.texts = report.texts || []).push({ id: e.id, inPlace: false, to: g[0], bytes: e.bytes.length });
      g[0] += e.bytes.length;
    }
  }
  const freeBytes = model => model.text.gaps.reduce((s, g) => s + g[1] - g[0], 0);

  const api = { MSG_COUNT, BOX, PROTECTED, GLYPH, CONTROLS, decode, encode, rawAt, load, freeGaps, glyphRows, pages, lineStats, textErrors, opAt, scriptMessages, scriptBlocks, recordScript, NPC16, TYPE_SCRIPT, applyTexts, freeBytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLT = api;
})(typeof self !== 'undefined' ? self : this);
