/* Shadowrun text: Huffman decoder + encoder, string table, pointer tables. Port of tools/textdb.py (tested JS == Python
   by tools/test_text.js). Format: docs/formats/TEXT.md.  Exports root.SRT. */
(function (root) {
  'use strict';
  const TREE = [0x9D, 0x8000];
  const RUN = { 0x9D: [0x85D4, 0x10000], 0x9E: [0x8000, 0xC81F] };   // contiguous string runs, end exclusive
  const UML = { 0x85: 'ö', 0x86: 'ä', 0x87: 'ß', 0x90: 'ü', 0x94: 'Ü', 0x95: 'Ä', 0x96: 'Ö' };
  const UML_REV = {};
  for (const k of Object.keys(UML)) UML_REV[UML[k]] = +k;
  const N_NODES = 373, N_MSG = 599, N_KW = 64, N_TYPES = 275, N_DLG = 139;

  const off = (bank, addr) => (bank & 0x7F) * 0x8000 + (addr - 0x8000);
  const w = (rom, bank, addr) => { const o = off(bank, addr); return rom[o] | (rom[o + 1] << 8); };

  class Tree {
    constructor(rom) {
      const o = off(TREE[0], TREE[1]);
      this.nodes = [];
      for (let i = 0; i < 2 * N_NODES; i++) this.nodes.push(rom[o + 2 * i] | (rom[o + 2 * i + 1] << 8));
      this.single = new Map();   // char -> code (bit string)
      this.pair = new Map();     // hi*256+lo -> code
      const stack = [[0, '']];
      let n = 0;
      while (stack.length) {
        const [x, path] = stack.pop();
        n++;
        for (let b = 0; b < 2; b++) {
          const e = this.nodes[(x >> 1) + b];
          if (e & 0x8000) {
            const hi = (e >> 8) & 0x7F, lo = e & 0x7F, code = path + b;
            if (hi === 0) continue;
            const d = lo === 0 ? this.single : this.pair, key = lo === 0 ? hi : hi * 256 + lo;
            if (!d.has(key) || code.length < d.get(key).length) d.set(key, code);
          } else stack.push([e, path + b]);
        }
      }
      if (n !== N_NODES) throw new Error('text tree: ' + n + ' nodes');
    }
    // game char codes (after the '^' rule) and bytes used, from a byte buffer
    decodeCodes(buf, o) {
      let bit = 0;
      const out = [];
      while (out.length < 4000) {
        let x = 0, e;
        for (;;) {
          const b = (buf[o + (bit >> 3)] >> (7 - (bit & 7))) & 1;
          bit++;
          e = this.nodes[(x >> 1) + b];
          if (e & 0x8000) break;
          x = e;
        }
        e &= 0x7F7F;
        for (const c of [e >> 8, e & 0xFF]) {
          if (c === 0x0A) return { codes: rawToCodes(out), n: (bit + 7) >> 3 };
          if (c === 0) continue;
          out.push(c);
        }
      }
      throw new Error('text without terminator');
    }
  }

  function rawToCodes(raw) {
    const out = [];
    let pending = false;
    for (const c of raw) {
      if (pending) { out.push((c + 0x1F) & 0xFF); pending = false; }
      else if (c === 0x5E) pending = true;
      else out.push(c);
    }
    if (pending) out.push(0x5E);
    return out;
  }

  function codesToText(codes) {
    let s = '';
    for (const c of codes) {
      if (UML[c]) s += UML[c];
      else if (c >= 0x20 && c < 0x7F) s += String.fromCharCode(c);
      else s += '<' + c + '>';
    }
    return s;
  }

  // display text -> the character stream the tree encodes (with '^' escapes), no terminator
  function textToRaw(text) {
    const raw = [];
    const re = /<(\d{1,3})>/y;
    let i = 0;
    while (i < text.length) {
      re.lastIndex = i;
      const m = re.exec(text);
      let c;
      if (m) { c = +m[1]; i = re.lastIndex; }
      else { const ch = text[i++]; c = UML_REV[ch] !== undefined ? UML_REV[ch] : ch.charCodeAt(0); }
      if (c === 0x5E) { raw.push(0x5E); continue; }
      if (c > 0x7F) {
        if (!(c - 0x1F >= 0x20 && c - 0x1F < 0x7F)) throw new Error('code ' + c + ' not encodable');
        raw.push(0x5E, c - 0x1F);
        continue;
      }
      raw.push(c);
    }
    return raw;
  }

  // the original encoder (verified byte-identical to all 1592 ROM strings): two-character leaf first
  function greedyBits(tree, raw) {
    const seq = raw.concat([0x0A]);
    const bits = [];
    let i = 0;
    while (i < seq.length) {
      const pc = i + 1 < seq.length ? tree.pair.get(seq[i] * 256 + seq[i + 1]) : undefined;
      if (pc !== undefined) { bits.push(pc); i += 2; }
      else {
        const sc = tree.single.get(seq[i]);
        if (sc === undefined) throw new Error('character ' + seq[i] + ' is not in the tree');
        bits.push(sc); i++;
      }
    }
    return bits.join('');
  }

  // fewest bits (dynamic programming over the same leaves); the game decodes it like any other text
  function optimalBits(tree, raw) {
    const seq = raw.concat([0x0A]), n = seq.length, INF = 1e9;
    const best = new Array(n + 1).fill(INF), how = new Array(n + 1).fill(null);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
      if (best[i] >= INF) continue;
      const sc = tree.single.get(seq[i]);
      if (sc === undefined) throw new Error('character ' + seq[i] + ' is not in the tree');
      if (best[i] + sc.length < best[i + 1]) { best[i + 1] = best[i] + sc.length; how[i + 1] = [i, sc]; }
      if (i + 1 < n) {
        const pc = tree.pair.get(seq[i] * 256 + seq[i + 1]);
        if (pc !== undefined && best[i] + pc.length < best[i + 2]) { best[i + 2] = best[i] + pc.length; how[i + 2] = [i, pc]; }
      }
    }
    const bits = [];
    for (let j = n; j > 0;) { const [i, code] = how[j]; bits.push(code); j = i; }
    return bits.reverse().join('');
  }

  function encode(tree, text, optimal) {
    const raw = textToRaw(text);
    let bits = optimal ? optimalBits(tree, raw) : greedyBits(tree, raw);
    while (bits.length % 8) bits += '0';
    const out = new Uint8Array(bits.length / 8);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.substr(8 * i, 8), 2);
    return out;
  }

  function decode(tree, rom, bank, addr) {
    const r = tree.decodeCodes(rom, off(bank, addr));
    return { text: codesToText(r.codes), n: r.n };
  }

  function parseRun(tree, rom, bank) {
    const [a0, a1] = RUN[bank];
    const out = [];
    let a = a0;
    while (a < a1) {
      const r = decode(tree, rom, bank, a);
      out.push({ bank, addr: a, ptr: bank === 0x9E ? a : a & 0x7FFF, n: r.n, text: r.text });
      a += r.n;
    }
    if (a !== a1) throw new Error('text run ' + bank.toString(16) + ' ends at ' + a.toString(16));
    return out;
  }

  function allStrings(rom) {
    const tree = new Tree(rom);
    return { tree, strings: parseRun(tree, rom, 0x9D).concat(parseRun(tree, rom, 0x9E)) };
  }

  // table $80:94FB -> records in bank $8D: 4 byte header, entries {key,len,flags,learn..,[script],ptr}, ended by key $F8
  function dialogueRecords(rom) {
    const recs = [];
    for (let r = 0; r < N_DLG; r++) {
      const a = w(rom, 0x80, 0x94FB + 2 * r), o = off(0x8D, a);
      const hdr = Array.from(rom.slice(o, o + 4));
      const ents = [];
      let y = 4;
      while (rom[o + y] !== 0xF8) {
        const key = rom[o + y], len = rom[o + y + 1], fl = rom[o + y + 2], n = fl & 15;
        const learn = Array.from(rom.slice(o + y + 3, o + y + 3 + n));
        let yy = y + 3 + n, script = null;
        if (fl & 0x80) { script = rom[o + yy] | (rom[o + yy + 1] << 8); yy += 2; }
        const ptr = rom[o + yy] | (rom[o + yy + 1] << 8);
        if (len !== yy + 2 - y - 1) throw new Error('dialogue record ' + r + ' entry at ' + y);
        ents.push({ key, flags: fl, learn, script, ptr, at: a + yy });
        y += len + 1;
      }
      recs.push({ addr: a, hdr, ents });
    }
    return recs;
  }

  // every pointer in the tables we know: [kind, index, sub, ptr]
  function sources(rom) {
    const out = [];
    for (let i = 0; i < N_MSG; i++) out.push(['msg', i, 0, w(rom, 0x80, 0xD97A + 2 * i)]);
    for (let i = 0; i < N_KW; i++) out.push(['kw', i, 0, w(rom, 0x8D, 0x8000 + 2 * i)]);
    for (let t = 0; t < N_TYPES; t++) {
      const p = w(rom, 0x8C, 0xF0E8 + 6 * t);
      if (p !== 0xFFFF) out.push(['type', t, 0, p]);
    }
    dialogueRecords(rom).forEach((rec, r) => rec.ents.forEach((e, j) => out.push(['dlg', r, j, e.ptr])));
    return out;
  }

  // which scripts show which message / start which dialogue record (constant arguments only; port of tools/text_usage.py)
  const USERS = { 200: ['msg', 1], 154: ['msg', 0], 215: ['msg', 0], 109: ['msg', 0], 149: ['dlg', 0], 181: ['dlg', 0] };
  function usage(rom, V) {
    const msg = new Map(), dlg = new Map();
    for (const sc of V.scripts(rom)) {
      const { insns } = V.walk(rom, sc);
      const order = [...insns.keys()].sort((a, b) => a - b);
      order.forEach((o, k) => {
        const ins = insns.get(o);
        if (ins.kind !== 'N' || !USERS[ins.val]) return;
        const [what, idx] = USERS[ins.val];
        const nargs = rom[off(0x82, 0xDA4C) + ins.val];
        if (k < nargs) return;
        const p = insns.get(order[k - nargs + idx]);
        if (!['PUSHB', 'PUSHSB', 'PUSHW'].includes(p.name)) return;
        const m = what === 'msg' ? msg : dlg;
        if (!m.has(p.val)) m.set(p.val, new Set());
        m.get(p.val).add(sc.id);
      });
    }
    const out = m => [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]);
    return { msg: out(msg), dlg: out(dlg) };
  }

  // preview in the game font (port of tools/textdb.py layout): lines of 8 pixel rows, each row a string of 0/1
  const FONT = [0x8C, 0xF8EA], WIDTH = [0x81, 0xAC0C];
  function layout(rom, text, wrap) {
    wrap = wrap || 168;
    const fo = off(FONT[0], FONT[1]), wo = off(WIDTH[0], WIDTH[1]);
    const toks = [];
    let bold = false;
    for (const c of rawToCodes(textToRaw(text))) {
      if (c === 0x7C) bold = true;
      else if (c === 0x20) { bold = false; toks.push([c, false]); }
      else toks.push([c, bold]);
    }
    const words = [];
    let cur = [];
    for (const t of toks) { if (t[0] === 0x20) { words.push(cur); cur = []; } else cur.push(t); }
    words.push(cur);
    const adv = t => rom[wo + t[0]] + (t[1] ? 1 : 0);
    const lines = [];
    let line = [], x = 0;
    for (const wd of words) {
      const wpx = wd.reduce((a, t) => a + adv(t), 0);
      if (line.length && x + rom[wo + 0x20] + wpx > wrap) { lines.push(line); line = []; x = 0; }
      else if (line.length) { line.push([0x20, false, x]); x += rom[wo + 0x20]; }
      for (const t of wd) { line.push([t[0], t[1], x]); x += adv(t); }
    }
    lines.push(line);
    return lines.map(ln => {
      let wpx = 1;
      for (const [c, b, lx] of ln) wpx = Math.max(wpx, lx + adv([c, b]));
      const rows = Array.from({ length: 8 }, () => new Array(wpx).fill('0'));
      for (const [c, b, lx] of ln) {
        const wd = rom[wo + c] + (b ? 1 : 0);
        for (let r = 0; r < 8; r++) {
          let g = rom[fo + c * 8 + r];
          if (b) g = ((g << 1) & 0xFF) | g;
          for (let k = 0; k < wd; k++) { const bit = wd - 1 - k; if (bit <= 7 && ((g >> bit) & 1)) rows[r][lx + k] = '1'; }
        }
      }
      return rows.map(r => r.join(''));
    });
  }

  root.SRT = { layout, usage, Tree, RUN, UML, off, rawToCodes, codesToText, textToRaw, greedyBits, optimalBits, encode, decode, parseRun,
    allStrings, dialogueRecords, sources, N_MSG, N_KW, N_TYPES, N_DLG };
  if (typeof module !== 'undefined') module.exports = root.SRT;
})(typeof window !== 'undefined' ? window : globalThis);
