// Event scripts of Sylvan Tale (bank 7 `$8000-$8A5D`, 141 blocks): decoder, listing and cross references. Port of tools/text.py (scripts());
// semantics verified against the interpreter at `$0D34` (docs/TEXT.md 5). Pure functions, no DOM.
// An op is { addr, len, op, bytes:[..], args:{..}, jumps:[addr..], end:bool, text }. Branch targets are listed as jumps with a label.
(function (root) {
  'use strict';
  const START = 0x8000, END = 0x8A5E, BANK = 7;
  const b7 = (rom, a) => rom[BANK * 0x4000 + (a - 0x8000)];
  // decoding works on a byte getter so that edited bytes can be decoded without copying the ROM
  const getter = rom => typeof rom === 'function' ? rom : a => b7(rom, a);
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, '0');

  // a flag byte $C0xx and a mask -> "$C084.0" (bit numbers) or "$C084&$05"
  function flagBits(f, mask) {
    const bits = []; for (let i = 0; i < 8; i++) if (mask & (1 << i)) bits.push(i);
    return '$C0' + hex(f) + (bits.length === 1 ? '.' + bits[0] : '&$' + hex(mask));
  }
  const POKE_NAMES = { 0xC2A1: 'hero lock', 0xC0A3: 'item slot A', 0xC0A4: 'item slot B' };
  const soundName = n => n < 0x81 ? '$' + hex(n) : n < 0xA0 ? 'song ' + (n - 0x80) : n <= 0xD6 ? 'effect ' + (n - 0xA0) : n === 0xD7 ? 'fade out' : n === 0xD8 ? 'stop' : '$' + hex(n);

  function decode(rom, a) {
    const get = getter(rom), w7 = (_, x) => get(x) | (get(x + 1) << 8);
    const c = get(a), p = k => get(a + k);
    const o = { addr: a, len: 1, op: 'DB', args: {}, jumps: [], end: false };
    switch (c) {
      case 0xFF: o.op = 'END'; o.end = true; break;
      case 0xF5: o.op = 'STOP'; o.end = true; break;
      case 0xFE: o.op = 'MSG'; o.len = 2; o.args = { msg: p(1) }; break;
      case 0xFD: o.op = 'CLOSE'; break;
      case 0xFC: o.len = 2; if (p(1) === 0xFF) o.op = 'HOLD'; else { o.op = 'WAIT'; o.args = { frames: p(1) }; } break;
      case 0xFB: o.op = 'HERO'; o.len = 3; o.args = { pose: p(1), state: p(2) }; break;
      case 0xFA: {
        const t = p(1);
        if (t >= 1 && t <= 3) {
          o.op = 'IF' + t; o.len = 8; o.args = { flag: p(2), value: p(3) };
          const A = w7(rom, a + 4), B = w7(rom, a + 6);
          // t=1: [f]==v ? B : A ; t=2: [f]&m ? B : A ; t=3: [f]<v ? A : B   (interpreter $0DF2)
          o.jumps = [{ to: A, label: t === 3 ? 'below' : 'else' }, { to: B, label: t === 3 ? 'else' : 'then' }];
          o.args.cond = t === 1 ? { kind: '==', flag: p(2), value: p(3) } : t === 2 ? { kind: '&', flag: p(2), value: p(3) } : { kind: '<', flag: p(2), value: p(3) };
        } else { o.op = 'IFCHOICE'; o.len = 6; o.jumps = [{ to: w7(rom, a + 2), label: 'first answer' }, { to: w7(rom, a + 4), label: 'second answer' }]; }
        break;
      }
      case 0xF9: o.op = 'SETBITS'; o.len = 3; o.args = { flag: p(1), mask: p(2) }; break;
      case 0xF8: o.op = 'CLRBITS'; o.len = 3; o.args = { flag: p(1), mask: p(2) }; break;
      case 0xF7: o.op = 'POKE'; o.len = 4; o.args = { addr: w7(rom, a + 1), value: p(3) }; break;
      case 0xF6: o.op = 'WARP'; o.len = 4; o.args = { area: p(1), entry: p(2), fade: p(3) }; break;
      case 0xF4: o.op = 'WARPWALK'; o.len = 4; o.args = { area: p(1), entry: p(2), fade: p(3) }; break;
      case 0xF3: o.op = 'SFX'; o.len = 2; o.args = { id: p(1) }; break;
      case 0xF2: o.op = 'HUDICON'; break;
      case 0xF1: o.op = 'HEAL'; o.len = 2; o.args = { n: p(1) }; break;
      case 0xF0: o.op = 'INC80'; break;
      case 0xEF: o.op = 'LIFEUP'; o.len = 2; o.args = { n: p(1) }; break;
      default: o.args = { byte: c };
    }
    o.bytes = []; for (let i = 0; i < o.len; i++) o.bytes.push(p(i));
    o.text = text(o);
    return o;
  }

  // one-line description (no message text; the UI adds that)
  function text(o) {
    const a = o.args;
    switch (o.op) {
      case 'END': return 'end of script';
      case 'STOP': return 'stop';
      case 'MSG': return 'show message ' + a.msg;
      case 'CLOSE': return 'close the message window';
      case 'WAIT': return 'wait ' + a.frames + ' frames';
      case 'HOLD': return 'wait until the game code continues the script';
      case 'HERO': return 'hero pose $' + hex(a.pose) + ', state ' + a.state;
      case 'IF1': case 'IF2': case 'IF3': {
        const k = a.cond, A = '$' + hex(o.jumps[0].to, 4), B = '$' + hex(o.jumps[1].to, 4);
        if (k.kind === '<') return 'if $C0' + hex(k.flag) + ' < $' + hex(k.value) + ' go to ' + A + ' else ' + B;
        return 'if ' + (k.kind === '&' ? flagBits(k.flag, k.value) + ' is set' : '$C0' + hex(k.flag) + ' == $' + hex(k.value)) + ' go to ' + B + ' else ' + A;
      }
      case 'IFCHOICE': return 'player answer: first -> $' + hex(o.jumps[0].to, 4) + ', second -> $' + hex(o.jumps[1].to, 4);
      case 'SETBITS': return 'set ' + flagBits(a.flag, a.mask);
      case 'CLRBITS': return 'clear ' + flagBits(a.flag, ~a.mask & 255);
      case 'POKE': return (POKE_NAMES[a.addr] ? POKE_NAMES[a.addr] + ' ' : '') + '[$' + hex(a.addr, 4) + '] = $' + hex(a.value);
      case 'WARP': return 'warp to area ' + a.area + ', entry ' + a.entry;
      case 'WARPWALK': return 'warp to area ' + a.area + ', entry ' + a.entry + ' when the hero walks out';
      case 'SFX': return 'play ' + soundName(a.id);
      case 'HUDICON': return 'redraw the HUD item icon';
      case 'HEAL': return a.n === 0xFF ? 'heal fully' : 'heal ' + (a.n + 1) + ' hearts';
      case 'INC80': return 'increment $C080 (talk counter)';
      case 'LIFEUP': return 'max life +' + a.n;
      default: return 'data $' + hex(a.byte);
    }
  }

  // the whole script area as blocks (each ends with END / STOP): [{ addr, end, ops }]
  function listing(rom) {
    const blocks = []; let a = START, cur = [];
    while (a < END) {
      const o = decode(rom, a); cur.push(o); a += o.len;
      if (o.end) { blocks.push({ addr: cur[0].addr, end: a - 1, ops: cur }); cur = []; }
    }
    if (cur.length) blocks.push({ addr: cur[0].addr, end: a - 1, ops: cur });
    return blocks;
  }

  // preset scene objects of an area (bank 3 $44B0 + 2*area -> [count][state word]*count; the words go to the object slots $C2B0, $C2E0, ... at area start)
  function presets(rom) {
    const base = 3 * 0x4000, out = [];
    for (let a = 0; a < 125; a++) {
      const tp = base + 0x44B0 - 0x4000 + 2 * a, p = rom[tp] | (rom[tp + 1] << 8), o = base + p - 0x4000, n = rom[o], list = [];
      for (let i = 0; i < n; i++) list.push({ slot: i, state: rom[o + 1 + 2 * i] | (rom[o + 2 + 2 * i] << 8) });
      out.push(list);
    }
    return out;
  }

  // Cross references. starters: script address -> [{ area, list, index, rec }] (objects whose handler starts it, via text.js recordScript);
  // flags: "C084" -> { bit(0..7) or 'all' -> { set:[block addr], clear:[], test:[] } } with scripts attributed to their block.
  function analyse(rom, blocks, areas, recordScript) {
    const blockOf = a => { for (const b of blocks) if (a >= b.addr && a <= b.end) return b.addr; return null; };
    const starters = {};
    if (areas && recordScript) areas.forEach((ar, ai) => { for (const lp in ar.objectLists) ar.objectLists[lp].records.forEach((r, i) => { const s = recordScript(r, rom); if (s) (starters[s] = starters[s] || []).push({ area: ai, list: +lp, index: i, rec: r }); }); });
    // scene objects (preset slots) and code sites from the generated script_links.js
    const link = root.SYLLINK || (typeof require !== 'undefined' ? (() => { try { return require('./script_links.js'); } catch (e) { return null; } })() : null), scene = presets(rom);
    if (link) {
      for (const k in link.sceneScripts) { const [a, s] = k.split(':').map(Number), st = (scene[a][s] || {}).state; for (const [sc, ev] of link.sceneScripts[k]) (starters[parseInt(sc, 16)] = starters[parseInt(sc, 16)] || []).push({ scene: true, area: a, slot: s, state: st, evidence: ev }); }
      for (const sc in link.codeSites) for (const w of link.codeSites[sc]) (starters[parseInt(sc, 16)] = starters[parseInt(sc, 16)] || []).push({ code: w });
    }
    const flags = {};
    const add = (f, mask, kind, at) => {
      for (let i = 0; i < 8; i++) if (mask & (1 << i)) { const k = hex(f) + '.' + i; (flags[k] = flags[k] || { set: [], clear: [], test: [] })[kind].push(at); }
    };
    for (const b of blocks) for (const o of b.ops) {
      if (o.op === 'SETBITS') add(o.args.flag, o.args.mask, 'set', b.addr);
      else if (o.op === 'CLRBITS') add(o.args.flag, ~o.args.mask & 255, 'clear', b.addr);
      else if (o.op === 'IF2') add(o.args.flag, o.args.value, 'test', b.addr);
      else if (o.op === 'IF1' || o.op === 'IF3') add(o.args.flag, 255, 'test', b.addr);
    }
    for (const k in flags) for (const kind of ['set', 'clear', 'test']) flags[k][kind] = [...new Set(flags[k][kind])];
    return { starters, flags, blockOf, scene };
  }

  // ---- editing: encode an op back to bytes, same-length op families, validation ----
  // spec = { op, args, jumps: [addr, ...] } (jump order as in decode(): IF1/IF2: [else, then], IF3: [below, else], IFCHOICE: [first, second])
  const u16 = v => [v & 255, (v >> 8) & 255];
  function encode(spec) {
    const a = spec.args || {}, j = spec.jumps || [];
    switch (spec.op) {
      case 'END': return [0xFF];
      case 'STOP': return [0xF5];
      case 'MSG': return [0xFE, a.msg];
      case 'CLOSE': return [0xFD];
      case 'WAIT': return [0xFC, a.frames];
      case 'HOLD': return [0xFC, 0xFF];
      case 'HERO': return [0xFB, a.pose, a.state];
      case 'IF1': case 'IF2': case 'IF3': return [0xFA, +spec.op[2], a.flag, a.value, ...u16(j[0]), ...u16(j[1])];
      case 'IFCHOICE': return [0xFA, 0, ...u16(j[0]), ...u16(j[1])];
      case 'SETBITS': return [0xF9, a.flag, a.mask];
      case 'CLRBITS': return [0xF8, a.flag, a.mask];
      case 'POKE': return [0xF7, ...u16(a.addr), a.value];
      case 'WARP': return [0xF6, a.area, a.entry, a.fade];
      case 'WARPWALK': return [0xF4, a.area, a.entry, a.fade];
      case 'SFX': return [0xF3, a.id];
      case 'HUDICON': return [0xF2];
      case 'HEAL': return [0xF1, a.n];
      case 'INC80': return [0xF0];
      case 'LIFEUP': return [0xEF, a.n];
      default: throw new Error('cannot encode op ' + spec.op);
    }
  }
  // ops that can replace each other without changing the byte length or the block structure (END/STOP stay block ends)
  const FAMILIES = [['CLOSE', 'HUDICON', 'INC80'], ['MSG', 'WAIT', 'SFX', 'HEAL', 'LIFEUP'], ['HERO', 'SETBITS', 'CLRBITS'], ['POKE', 'WARP', 'WARPWALK'], ['IF1', 'IF2', 'IF3'], ['END', 'STOP']];
  const familyOf = op => FAMILIES.find(f => f.includes(op === 'HOLD' ? 'WAIT' : op)) || [op];
  // a neutral op of the given kind at address `at` (branches fall through to the next op: `next`)
  function blank(op, next) {
    const args = { MSG: { msg: 0 }, WAIT: { frames: 1 }, SFX: { id: 0xA0 }, HEAL: { n: 7 }, LIFEUP: { n: 2 }, HERO: { pose: 0, state: 3 }, SETBITS: { flag: 0x80, mask: 0 }, CLRBITS: { flag: 0x80, mask: 0xFF },
      POKE: { addr: 0xC2A1, value: 0 }, WARP: { area: 0, entry: 0, fade: 0 }, WARPWALK: { area: 0, entry: 0, fade: 1 }, IF1: { flag: 0x80, value: 0 }, IF2: { flag: 0x80, value: 1 }, IF3: { flag: 0x80, value: 1 } }[op] || {};
    return { op, args, jumps: op.startsWith('IF') ? [next, next] : [] };
  }
  // problems of a replacement for the op at `addr` (bytes must decode to an op of the same length; ctx = { starts:Set of op addresses, messages, areas, entryCount(area) })
  function validate(bytes, addr, ctx) {
    const bad = [], byte = v => Number.isInteger(v) && v >= 0 && v <= 255;
    if (!bytes.every(byte)) return ['a byte is out of range'];
    const o = decode(x => (x >= addr && x < addr + bytes.length) ? bytes[x - addr] : 0, addr);
    if (o.len !== bytes.length || o.op === 'DB') bad.push('not a valid op of ' + bytes.length + ' bytes');
    const a = o.args;
    if (o.op === 'MSG' && !(a.msg < ctx.messages)) bad.push('message ' + a.msg + ' does not exist (0-' + (ctx.messages - 1) + ')');
    if ((o.op === 'WARP' || o.op === 'WARPWALK') && !(a.area < ctx.areas)) bad.push('area ' + a.area + ' does not exist (0-' + (ctx.areas - 1) + ')');
    else if ((o.op === 'WARP' || o.op === 'WARPWALK') && ctx.entryOk && !ctx.entryOk(a.area, a.entry)) bad.push('area ' + a.area + ' has no usable hero entry E' + a.entry);
    if (o.op === 'SFX' && !(a.id === 0 || (a.id >= 0x81 && a.id <= 0xD9))) bad.push('sound $' + hex(a.id) + ' is not a song ($81-$9F), an effect ($A0-$D6) or a sound command ($D7-$D9)');
    if (o.op === 'HERO' && a.state > 4) bad.push('hero state ' + a.state + ' is not one of the 5 handlers (0-4)');
    if (o.op === 'POKE' && !(a.addr >= 0xC000 && a.addr < 0xE000)) bad.push('POKE writes to RAM only ($C000-$DFFF)');
    if ((o.op === 'SETBITS' || o.op === 'CLRBITS' || o.op === 'IF1' || o.op === 'IF2' || o.op === 'IF3') && !(a.flag >= 0x80 && a.flag <= 0xCF)) bad.push('flag byte $C0' + hex(a.flag) + ' is outside the story flag area ($C080-$C0CF)');
    o.jumps.forEach(j => { if (!ctx.starts.has(j.to)) bad.push('branch target $' + hex(j.to, 4) + ' is not the start of an op'); });
    return bad;
  }

  const api = { START, END, decode, text, listing, presets, analyse, flagBits, soundName, encode, validate, blank, FAMILIES, familyOf, POKE_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLSCR = api;
})(typeof self !== 'undefined' ? self : this);
