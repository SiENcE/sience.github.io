// Dialogue text of Dragon Warrior III (GBC): charset, message tables, decoder and encoder.
// Port of tools/dw3_text.py (node tools/test_text.js proves JS == Python). Format: docs/formats/TEXT.md.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.DW3R;
  const GROUP_TABLE = R.off(0x02, 0x4083), GROUP_COUNT = 26, END = 0xF0;

  const CHARS = {};
  for (let i = 0; i < 10; i++) CHARS[i] = String.fromCharCode(48 + i);
  for (let i = 0; i < 26; i++) { CHARS[0x0A + i] = String.fromCharCode(65 + i); CHARS[0x24 + i] = String.fromCharCode(97 + i); }
  Object.assign(CHARS, {
    0x3E: '’s', 0x3F: '’m', 0x40: '’r', 0x41: '’t', 0x42: '’v', 0x43: '’l', 0x44: '’d',
    0x45: 'Ⅰ', 0x46: 'Ⅱ', 0x47: '&', 0x48: '→', 0x49: '*', 0x4A: '□',
    0x92: 'Ⅲ', 0x93: '⸴', 0x94: '※', 0x95: '「', 0x96: '」', 0x97: '?', 0x98: '!', 0x99: '…',
    0x9A: '‥', 0x9B: '~', 0x9C: '—', 0x9D: '/', 0x9E: '・', 0x9F: ':',
    0xA2: '-', 0xA3: '©', 0xA5: '♂', 0xA6: '♀', 0xA7: "'", 0xA8: ',', 0xA9: '.', 0xAA: ';', 0xAB: '+',
    0xAC: 'Ⅳ', 0xAD: '"', 0xDB: ' ',
  });
  const CTRL_ARGS = { 0xE8: 1, 0xE9: 1, 0xF9: 1, 0xFC: 1 };
  const CTRL_NAMES = { 0xF0: 'end', 0xF1: 'n', 0xF7: 'wait', 0xFA: 'page', 0xFC: 'pause' };
  const CTRL_BY_NAME = {}; for (const k in CTRL_NAMES) CTRL_BY_NAME[CTRL_NAMES[k]] = +k;
  const ENC = Object.keys(CHARS).map(k => [CHARS[k], +k]).sort((a, b) => b[0].length - a[0].length);
  const hx2 = v => v.toString(16).toUpperCase().padStart(2, '0');
  const word = (rom, o) => rom[o] | (rom[o + 1] << 8);

  function groups(rom) {
    const out = [];
    for (let g = 0; g < GROUP_COUNT; g++) {
      const bank = rom[GROUP_TABLE + g], o = R.off(bank, 0x4002);
      if (rom[o] !== 0x21) throw new Error('group ' + g + ': bank ' + hx2(bank) + ' has no lookup routine');
      out.push([bank, word(rom, o + 1)]);
    }
    return out;
  }
  // [{group, bank, subTable, subs: [{list, msgs: [addr]}]}]; counts inferred like dw3_text.tables()
  function tables(rom) {
    const res = [];
    groups(rom).forEach(([bank, subTab], g) => {
      const lists = [];
      let p = subTab, lowest = 0x8000;
      while (p < lowest) {
        const w = word(rom, R.off(bank, p));
        if (!(w >= 0x4000 && w < 0x8000)) break;
        lists.push(w); lowest = Math.min(lowest, w); p += 2;
      }
      let firstMsg = 0x8000;
      for (const L of lists) firstMsg = Math.min(firstMsg, word(rom, R.off(bank, L)));
      const bounds = [...new Set(lists.concat([firstMsg]))].sort((a, b) => a - b);
      const subs = lists.map(L => {
        const above = bounds.filter(b => b > L);
        const end = above.length ? above[0] : firstMsg;
        const msgs = [];
        for (let a = L; a < end; a += 2) msgs.push(word(rom, R.off(bank, a)));
        return { list: L, msgs };
      });
      res.push({ group: g, bank, subTable: subTab, subs });
    });
    return res;
  }
  // bytes at file offset o (up to and including F0) -> [{k:'chr'|'ctl', c, args, o}]
  function tokens(rom, o, limit) {
    const out = [], start = o;
    limit = limit || 4096;
    while (o - start < limit && o < rom.length) {
      const c = rom[o];
      if (c >= 0xE0) {
        const n = CTRL_ARGS[c] || 0;
        out.push({ k: 'ctl', c, args: Array.from(rom.slice(o + 1, o + 1 + n)), o });
        o += 1 + n;
        if (c === END) break;
      } else { out.push({ k: 'chr', c, args: [], o }); o += 1; }
    }
    return out;
  }
  function toText(toks) {
    let s = '';
    for (const t of toks) {
      if (t.k === 'chr') s += t.c in CHARS ? CHARS[t.c] : '{' + hx2(t.c) + '}';
      else if (t.c === 0xF1) s += '\n';
      else if (t.c === END) { /* implicit */ }
      else s += '[' + (CTRL_NAMES[t.c] || hx2(t.c)) + t.args.map(a => ' ' + hx2(a)).join('') + ']';
    }
    return s;
  }
  // text -> Uint8Array (F0 appended); fixed = N: fixed-size record (no F0, padded with spaces to N bytes).
  // Throws Error('... at N') with the character position.
  function encode(text, fixed) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\n') { out.push(0xF1); i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '[' || ch === '{') {
        const close = ch === '[' ? ']' : '}', j = text.indexOf(close, i);
        if (j < 0) throw new Error('unclosed ' + ch + ' at ' + i);
        const parts = text.slice(i + 1, j).trim().split(/\s+/).filter(Boolean);
        if (!parts.length) throw new Error('empty ' + ch + close + ' at ' + i);
        const hex = s => { if (!/^[0-9a-f]{1,2}$/i.test(s)) throw new Error('"' + s + '" is not a hex byte at ' + i); return parseInt(s, 16); };
        if (ch === '{') {
          if (parts.length !== 1) throw new Error('{XX} takes one byte at ' + i);
          out.push(hex(parts[0]));
        } else {
          let code = CTRL_BY_NAME[parts[0]];
          if (code === undefined) { code = hex(parts[0]); if (code < 0xE0) throw new Error('[' + parts[0] + '] is not a control code ($E0-$FF) at ' + i); }
          const args = parts.slice(1).map(hex), need = CTRL_ARGS[code] || 0;
          if (args.length !== need) throw new Error('[' + parts[0] + '] needs ' + need + ' argument byte(s) at ' + i);
          if (code === END) throw new Error('[end] is added automatically at ' + i);
          out.push(code, ...args);
        }
        i = j + 1; continue;
      }
      let hit = false;
      for (const [t, code] of ENC) if (text.startsWith(t, i)) { out.push(code); i += t.length; hit = true; break; }
      if (!hit) throw new Error('character "' + ch + '" has no tile at ' + i);
    }
    if (fixed !== undefined && fixed !== null) {
      if (out.length > fixed) throw new Error(out.length + ' bytes, the record holds ' + fixed);
      while (out.length < fixed) out.push(0xDB);
      return Uint8Array.from(out);
    }
    out.push(END);
    return Uint8Array.from(out);
  }
  // all messages: [{id, group, sub, index, bank, addr, offset, length, ptr, fixed, text}]  (ptr = file offset of its
  // pointer word). A message whose F0 span runs into the next message of its bank is a fixed-size record (fixed = true).
  function messages(rom) {
    const out = [];
    for (const t of tables(rom)) {
      t.subs.forEach((sub, s) => sub.msgs.forEach((addr, i) => {
        const o = R.off(t.bank, addr), toks = tokens(rom, o), last = toks[toks.length - 1];
        out.push({ id: t.group + '.' + s + '.' + i, group: t.group, sub: s, index: i, bank: t.bank, addr, offset: o,
          length: last.o + 1 + last.args.length - o, ends: last.c === END, ptr: R.off(t.bank, sub.list + 2 * i), fixed: false, text: toText(toks) });
      }));
    }
    const starts = [...new Set(out.map(m => m.offset))].sort((a, b) => a - b), nxt = new Map();
    for (let i = 0; i + 1 < starts.length; i++) nxt.set(starts[i], starts[i + 1]);
    for (const m of out) {
      const n = nxt.get(m.offset);
      if (n !== undefined && Math.floor(n / R.BANK) === Math.floor(m.offset / R.BANK) && m.offset + m.length > n) {
        m.length = n - m.offset; m.fixed = true; m.ends = true;
        m.text = toText(tokens(rom, m.offset, m.length));
      }
    }
    return out;
  }
  // free space of a bank: the run of $00 at the bank end, minus a 16-byte guard after the last non-zero byte
  function bankFree(rom, bank) {
    const end = (bank + 1) * R.BANK;
    let o = end;
    while (o > bank * R.BANK && rom[o - 1] === 0) o--;
    const start = Math.min(end, o + 16);
    return { start, end, size: end - start };
  }
  const api = { CHARS, CTRL_ARGS, CTRL_NAMES, END, GROUP_TABLE, GROUP_COUNT, groups, tables, tokens, toText, encode, messages, bankFree };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3T = api;
})(typeof self !== 'undefined' ? self : this);
