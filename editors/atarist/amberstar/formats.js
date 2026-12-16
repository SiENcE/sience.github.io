// World formats (ASF): MAP_DATA maps + events, text files (MAPTEXT/CODETXT/character texts), ICON_DAT tile sets, ST
// palettes and bitplanes, event pictures and combat data. JS port of tools/tkeditor/formats.py and combat.py;
// docs/architecture/03-world-maps-events.md, 04-characters-items-magic.md §7.
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js');
  const HEADER = 2757, N_EVENTS = 254, N_CHARS = 24, NO_TEXT = 26;

  const EVENT_TYPES = { 1: 'Map exit', 2: 'Door', 3: 'Picture/text', 4: 'Chest', 5: 'Trap door', 6: 'Teleporter', 7: 'Wind gate',
    8: 'Spinner', 9: 'Damage field', 10: 'Anti-magic', 11: 'LP regeneration', 12: 'SP regeneration', 13: 'Trap', 14: 'Riddle mouth',
    15: 'Attribute change', 16: 'Change icon', 17: 'Encounter', 18: 'Place', 19: 'Event item', 20: 'Door exit', 21: 'Travel exit',
    22: 'unknown (retail only)', 23: 'unknown (retail only)' };
  const FIELDS = ['b1', 'b2', 'b3', 'b4', 'save', 'w6', 'w8'];
  // field meaning per type: [label, kind] kind: map/text/word/chest/x/y/icon/item/place/wares/pic/group/num (null = unused)
  const F = (l, k) => [l, k || 'num'];
  const EVENT_FIELDS = {
    1: [F('X', 'x'), F('Y', 'y'), F('direction'), null, null, F('target map', 'map'), null],
    2: [F('lock % (100 = key only)'), F('trap 0..7'), F('trap damage?'), null, F('save nr', 'save'), F('key item ID', 'item'), null],
    3: [F('picture (0 = text only)', 'pic'), F('text', 'text'), F('trigger 0 eye / 1 walk / 2 both'), null, F('save nr', 'save'), F('keyword', 'word'), null],
    4: [F('lock %'), F('trap'), F('trap damage?'), F('hidden (needs searching)'), F('save nr', 'save'), F('chest nr', 'chest'), F('text', 'text')],
    5: [F('X', 'x'), F('Y', 'y'), F('0 = ceiling hole, else fall'), F('text', 'text'), null, F('target map', 'map'), F('max damage')],
    6: [F('X', 'x'), F('Y', 'y'), F('direction (4 = keep)'), F('text', 'text'), null, F('map (same = in place)', 'map'), null],
    7: [F('X', 'x'), F('Y', 'y'), F('direction (4 = keep)'), F('text', 'text'), null, F('map', 'map'), null],
    8: [F('new direction (4+ = random)'), null, null, F('text', 'text'), null, null, null],
    9: [F('max damage'), F('sex 0 m / 1 f / 2 both'), null, F('text', 'text'), null, null, null],
    10: [F('0 = all spells, n = spell'), null, null, F('text', 'text'), null, null, null],
    11: [F('0 = fill, n = add n'), null, null, F('text', 'text'), null, null, null],
    12: [F('0 = fill, n = add n'), null, null, F('text', 'text'), null, null, null],
    13: [F('trap 1..7'), null, F('damage (trap 1)'), F('text', 'text'), null, null, null],
    14: [F('X of icon to change', 'x'), F('Y', 'y'), F('question text', 'text'), F('correct-answer text', 'text'), F('save nr', 'save'), F('answer', 'word'), F('new icon (0 = none)', 'icon')],
    15: [F('attribute 1..10'), F('0 add / 1 subtract'), F('random flag'), F('text', 'text'), null, F('0 all / else active member'), F('amount')],
    16: [F('X', 'x'), F('Y', 'y'), null, F('text', 'text'), F('save nr', 'save'), F('new icon', 'icon'), null],
    17: [F('chance %'), F('quest bit required'), F('text if quest bit set', 'text'), F('text', 'text'), null, F('monster group', 'group'), null],
    18: [F('open hour (0 = 24 h)'), F('close hour'), F('place type'), F('"closed" text', 'text'), null, F('place nr', 'place'), F('WARESDAT nr', 'wares')],
    19: [F('X', 'x'), F('Y', 'y'), null, F('text', 'text'), F('save nr', 'save'), F('required item ID', 'item'), F('new icon', 'icon')],
    20: [F('lock %'), F('trap'), F('trap damage?'), F('event run after opening'), F('save nr', 'save'), F('key item ID', 'item'), null],
    21: [F('X', 'x'), F('Y', 'y'), F('direction'), null, null, F('map', 'map'), null],
  };
  const SPECIAL_BITS = ['always light', 'light by time of day', 'dark (needs light)', 'map view allowed', 'camping allowed', 'wilderness', 'city', 'bit 7 (unknown)'];
  const ICON_BITS = { 0: 'wave animation', 1: 'blocks vision', 2: 'overlay icon', 3: 'icon change when occupied', 4: 'random animation start',
    5: 'underlay priority', 6: 'drawn above the party', 7: 'blocked', 8: 'passable on foot', 9: 'horse', 10: 'raft', 11: 'ship', 12: 'magic disc',
    13: 'eagle', 14: 'superchicken / swim', 15: 'underlay over the party', 31: 'poison' };

  // ------------------------------------------------------------------------------------------- events
  function parseEvent(b, o) { return { type: b[o], b1: b[o + 1], b2: b[o + 2], b3: b[o + 3], b4: b[o + 4], save: b[o + 5], w6: C.u16(b, o + 6), w8: C.u16(b, o + 8) }; }
  function writeEvent(b, o, e) { b.set([e.type, e.b1, e.b2, e.b3, e.b4, e.save], o); C.put16(b, o + 6, e.w6); C.put16(b, o + 8, e.w8); }
  const FIELD_MAX = { b1: 255, b2: 255, b3: 255, b4: 255, save: 255, w6: 65535, w8: 65535 };
  // fields that are not read in this event (encounter: the quest text only counts with a quest bit, EVENTS.S Encounter)
  const fieldUnused = (e, k) => e.type === 17 && k === 'b3' && !e.b2;
  // text blocks (0-based MAPTEXT blocks) an event shows
  function eventTexts(e) {
    if (e.type === 3) return [e.b2];
    const out = [];
    (EVENT_FIELDS[e.type] || []).forEach((f, i) => { if (f && f[1] === 'text' && !fieldUnused(e, FIELDS[i])) { const v = e[FIELDS[i]]; if (v < NO_TEXT) out.push(v); } });
    return out;
  }

  // ------------------------------------------------------------------------------------------- maps
  // layers: Uint8Array per layer, index (y-1)*w + x-1. The rest of the file is kept as raw bytes.
  function parseMap(d) {
    const m = { raw: d, fileNr: C.u16(d, 2), type: d[4], special: d[5], music: d[6], w: d[7], h: d[8] };
    m.headline = C.decode(d.subarray(9, 40)).split('\0')[0].replace(/ +$/, '');
    m.events = []; for (let i = 0; i < N_EVENTS; i++) m.events.push(parseEvent(d, 40 + 10 * i));
    m.chars = d.slice(2580, 2748);
    m.maxSteps = C.u16(d, 2748);
    const size = m.w * m.h; let o = HEADER;
    m.is3d = m.type !== 0;
    if (m.is3d) {
      const nb = d[o++]; m.blockStats = []; for (let k = 0; k < nb; k++) m.blockStats.push(C.u32(d, o + 4 * k)); o += 4 * nb;
      m.inb = d.slice(o, o + nb); o += nb; m.ouh = d.slice(o, o + nb); o += nb; m.labIc = d.slice(o, o + nb); o += nb;
      m.layers = { map: d.slice(o, o + size), event: d.slice(o + size, o + 2 * size) }; o += 2 * size;
    } else {
      m.layers = { underlay: d.slice(o, o + size), overlay: d.slice(o + size, o + 2 * size), event: d.slice(o + 2 * size, o + 3 * size) }; o += 3 * size;
    }
    m.layerEnd = o;
    m.kind = m.type === 0 ? (m.special & 0x20 ? '2D wilderness' : '2D city/dungeon') : (m.special & 0x40 ? '3D city' : '3D dungeon');
    return m;
  }
  function charNr(m, i) { return C.u16(m.chars, 2 * i); }
  // [{slot, x, y, kind}]: start positions (path persons: position at step 0)
  function npcPositions(m) {
    const out = [], d = m.raw; let o = m.layerEnd;
    for (let i = 0; i < N_CHARS; i++) {
      if (!charNr(m, i)) continue;
      const st = m.chars[96 + i];
      if ((st & 3) === 0) { out.push({ slot: i, x: d[o], y: d[o + m.maxSteps], kind: 'path' }); o += 2 * m.maxSteps; }
      else { out.push({ slot: i, x: d[o], y: d[o + 1], kind: st & 1 ? 'monster' : 'walker' }); o += 2; }
    }
    return out;
  }
  function buildMap(m) {
    const d = m.raw.slice();
    C.put16(d, 2, m.fileNr); d[4] = m.type; d[5] = m.special; d[6] = m.music;
    const name = C.encode(C.upper(m.headline)).subarray(0, 30), head = new Uint8Array(31).fill(32); head.set(name); head[30] = 0; d.set(head, 9);
    m.events.forEach((e, i) => writeEvent(d, 40 + 10 * i, e));
    d.set(m.chars, 2580);
    const size = m.w * m.h; let o = HEADER;
    if (m.is3d) { o += 1 + 4 * m.blockStats.length; d.set(m.inb, o); o += m.inb.length; d.set(m.ouh, o); o += m.ouh.length; d.set(m.labIc, o); o += m.labIc.length; d.set(m.layers.map, o); d.set(m.layers.event, o + size); }
    else { d.set(m.layers.underlay, o); d.set(m.layers.overlay, o + size); d.set(m.layers.event, o + 2 * size); }
    return d;
  }
  const cell = (m, layer, x, y) => m.layers[layer][(y - 1) * m.w + x - 1];
  function eventCells(m, n) { const out = [], ev = m.layers.event; for (let i = 0; i < ev.length; i++) if (ev[i] === n) out.push([i % m.w + 1, ((i / m.w) | 0) + 1]); return out; }

  // ------------------------------------------------------------------------------------------- texts
  // .b N, .b pad, (N+1) cumulative word offsets, word stream. Empty: "00 00" (MAPTEXT) or "00 00 00 00" (characters).
  function parseText(d) {
    const t = { blocks: [], pad: d.length > 1 ? d[1] : 0, empty: d.length && !d[0] ? d.slice() : new Uint8Array(4) };
    if (d.length >= 2 && d[0]) {
      const n = d[0], offs = []; for (let i = 0; i <= n; i++) offs.push(C.u16(d, 2 + 2 * i));
      const base = 4 + 2 * n;
      for (let i = 0; i < n; i++) { const b = []; for (let k = offs[i]; k < offs[i + 1]; k++) b.push(C.u16(d, base + 2 * k)); t.blocks.push(b); }
    }
    return t;
  }
  function buildText(t) {
    const n = t.blocks.length;
    if (!n) return t.empty.slice();
    if (n > 255) throw new Error('more than 255 text blocks');
    const words = t.blocks.reduce((a, b) => a + b.length, 0), d = new Uint8Array(4 + 2 * n + 2 * words);
    d[0] = n; d[1] = t.pad; let k = 0; C.put16(d, 2, 0);
    t.blocks.forEach((b, i) => { k += b.length; C.put16(d, 4 + 2 * i, k); });
    let o = 4 + 2 * n; for (const b of t.blocks) for (const w of b) { C.put16(d, o, w); o += 2; }
    return d;
  }
  const END_PUNCT = ['!', ')', "'", ',', ':', ';', '.', '?'], PARA = '¶';
  // layout as Prepare_text_block does it: '#' new line, '$' paragraph, end punctuation sticks to the word before
  function renderText(block, words, width) {
    const out = []; let line = '';
    const flush = () => { out.push(line.replace(/ +$/, '')); line = ''; };
    for (const w of block) {
      const s = w < words.length ? words[w] : '<' + w + '?>';
      if (s === '#') { flush(); continue; }
      if (s === '$') { flush(); out.push(''); continue; }
      if (s === '(') { line += s; continue; }
      if (END_PUNCT.includes(s) && line.endsWith(' ')) line = line.slice(0, -1);
      line += s + ' ';
      if (width && line.length > width) { const cut = line.replace(/ +$/, '').lastIndexOf(' '); if (cut > 0) { out.push(line.slice(0, cut)); line = line.slice(cut + 1); } }
    }
    if (line.trim()) flush();
    return out.join('\n');
  }
  // lossless edit form: words separated by spaces, '#' = line break, '$' = line ending in the pilcrow
  function editText(block, words) {
    const out = [];
    for (const w of block) {
      const s = w < words.length ? words[w] : '<' + w + '?>';
      if (s === '#') out.push('\n');
      else if (s === '$') out.push(PARA + '\n');
      else {
        const last = out.length ? out[out.length - 1] : null;
        if (last !== null && !last.endsWith('\n') && (last !== '(' || END_PUNCT.includes(s))) out.push(' ');
        out.push(s);
      }
    }
    return out.join('');
  }
  // edit form -> {block, unknown[]}; dictionary: {words}; addWord(w) -> number appends a word (or null = report only)
  function encodeText(text, words, addWord) {
    const index = new Map(); words.forEach((w, i) => { if (!index.has(w)) index.set(w, i); });
    const block = [], unknown = [];
    const word = w => {
      if (index.has(w)) block.push(index.get(w));
      else if (addWord) { const n = addWord(w); index.set(w, n); block.push(n); }
      else { if (!unknown.includes(w)) unknown.push(w); block.push(0); }
    };
    const lines = C.upper(text.replace(/\r/g, '').replace(/\u00b6[ \t]*\n?/g, '\u00b6\n').replace(/\u00b6\n$/, '\u00b6')).split('\n');   // a pilcrow anywhere ends a paragraph
    lines.forEach((line0, li) => {
      const t = line0.replace(/\s+$/, ''), para = t.endsWith(PARA), line = para ? t.slice(0, -1) : t;
      for (let tok of line.split(/\s+/).filter(Boolean)) {
        if (index.has(tok)) { word(tok); continue; }
        const pre = [], post = [];
        while (tok.startsWith('(') && tok.length > 1 && index.has('(')) { pre.push('('); tok = tok.slice(1); }
        while (tok.length > 1 && !index.has(tok) && END_PUNCT.includes(tok[tok.length - 1]) && index.has(tok[tok.length - 1])) { post.unshift(tok[tok.length - 1]); tok = tok.slice(0, -1); }
        for (const p of [...pre, tok, ...post]) word(p);
      }
      if (para) word('$'); else if (li < lines.length - 1) word('#');
    });
    return { block, unknown };
  }

  // ------------------------------------------------------------------------------------------- graphics
  // ST palette word $0RGB (STE: low bit in bit 3) -> [r, g, b]
  function stColour(w) { return [8, 4, 0].map(s => { const n = (w >> s) & 15; return (((n & 7) << 1) | (n >> 3)) * 17; }); }
  // IFF-style palette: .w count, count x (R.w, G.b, B.b), values 0..7
  function iffPalette(d, off) { const n = C.u16(d, off), p = []; for (let i = 0; i < n; i++) { const o = off + 2 + 4 * i; p.push([C.u16(d, o), d[o + 2], d[o + 3]].map(v => Math.floor(Math.min(v, 7) * 255 / 7))); } return p; }
  // interleaved bitplanes (ST screen format): per 16 pixels `planes` words -> Uint8Array of colour indices
  function planar(d, off, w, h, planes) {
    planes = planes || 4; const groups = (w + 15) >> 4, out = new Uint8Array(w * h); let p = off;
    for (let y = 0; y < h; y++) for (let g = 0; g < groups; g++) {
      const ws = []; for (let k = 0; k < planes; k++) { ws.push(C.u16(d, p)); p += 2; }
      for (let bit = 15; bit >= 0; bit--) { const x = g * 16 + 15 - bit; if (x >= w) continue; let c = 0; for (let k = 0; k < planes; k++) c |= ((ws[k] >> bit) & 1) << k; out[y * w + x] = c; }
    }
    return out;
  }
  // ICON_DAT sub-file: 250 icons; frame k (1-based) at 2068 + 134(k-1), 6-byte header + 16 lines x 4 planes
  function parseIconSet(d) {
    const s = { data: d, travelStart: d[1], frames: Array.from(d.subarray(2, 252)), hold: [], stats: [], mapColour: Array.from(d.subarray(1752, 2002)), palette: iffPalette(d, 2002), nFrames: Math.floor((d.length - 2068) / 134) };
    for (let i = 0; i < 250; i++) { s.hold.push(C.u16(d, 252 + 2 * i)); s.stats.push(C.u32(d, 752 + 4 * i)); }
    return s;
  }
  const iconFrame = (s, k) => (k >= 1 && k <= s.nFrames ? planar(s.data, 2068 + 134 * (k - 1) + 6, 16, 16, 4) : null);
  const iconImage = (s, n) => (n >= 1 && n <= 250 ? iconFrame(s, s.hold[n - 1]) : null);

  // ------------------------------------------------------------------------------------------- 3D (docs 03 §5, 3DMAP.S)
  // GET block: w-1.w, h-1.w, planes.w (4), interleaved bitplanes; -> {w, h, px: Uint8Array w*h}
  function getBlock(d, o) {
    const w = C.u16(d, o) + 1, h = C.u16(d, o + 2) + 1, planes = C.u16(d, o + 4);
    if (planes !== 4) return null;
    return { w, h, px: planar(d, o + 6, w, h, 4) };
  }
  // chain of [.l L][L bytes] elements from `o` to the end (or `max` elements)
  function elementChain(d, o, max) {
    const out = [];
    while (o + 4 <= d.length && (max === undefined || out.length < max)) { const L = C.u32(d, o); if (!L || o + 4 + L > d.length) break; out.push(o + 4); o += 4 + L; }
    return { offsets: out, end: o };
  }
  // LAB_DATA: .w ?, .b n, n LABBLOCK numbers, 3 bytes, ceiling, floor, 1, COL_PALL
  function parseLabData(d) {
    const n = d[2], blocks = Array.from(d.subarray(3, 3 + n));
    return { n, blocks, ceiling: d[6 + n], floor: d[7 + n], palette: d[9 + n] };
  }
  // LABBLOCK: type 1 wall, 2 overlay, 3 object; `number` elements per frame, `frames` frames; X/Y per size index 1..17
  function parseLabBlock(d) {
    const b = { type: d[1], number: d[2], frames: d[3], x: [], y: [], special: null };
    for (let i = 0; i < 17; i++) { b.x.push(C.s16(C.u16(d, 4 + 2 * i))); b.y.push(C.s16(C.u16(d, 38 + 2 * i))); }
    let o = 72;
    if (b.type === 3) { b.special = [C.s16(C.u16(d, 72)), C.s16(C.u16(d, 74))]; o = 76; }
    const ch = elementChain(d, o); b.elements = ch.offsets; b.end = ch.end; b.data = d;
    return b;
  }
  // BACKGRND: .l ?, .b count, pad, chain of elements
  function parseBackground(d) { return { count: d[4], elements: elementChain(d, 6, d[4]).offsets, data: d }; }
  const CUT_3D = [[-1, -3, 1, -3, 0, -3, -1, -2, 1, -2, 0, -2, -1, -1, 1, -1, 0, -1, -1, 0, 1, 0, 0, 0],
    [3, -1, 3, 1, 3, 0, 2, -1, 2, 1, 2, 0, 1, -1, 1, 1, 1, 0, 0, -1, 0, 1, 0, 0],
    [1, 3, -1, 3, 0, 3, 1, 2, -1, 2, 0, 2, 1, 1, -1, 1, 0, 1, 1, 0, -1, 0, 0, 0],
    [-3, 1, -3, -1, -3, 0, -2, 1, -2, -1, -2, 0, -1, 1, -1, -1, -1, 0, 0, 1, 0, -1, 0, 0]];
  const EXTRA_OVERLAY = [12, 13, 0, 14, 15, 0, 16, 17, 0, 0, 0, 0];
  const OD_SIZE = [1, 1, 1, 2, 2, 2, 3, 3, 3, 0, 0, 4], OD_LANE = [0, 2, 1, 0, 2, 1, 0, 2, 1, 0, 2, 1];   // lane 0 left, 1 centre, 2 right
  // the 12 map values the party sees from x,y (1-based) looking dir (0 N, 1 E, 2 S, 3 W), as Cut_from_3D_map
  // (linear map offsets like the original; outside the map -> 1 = empty)
  function cut3D(m, x, y, dir) {
    const t = CUT_3D[dir & 3], out = [];
    for (let i = 0; i < 12; i++) { const o = (y - 1 + t[2 * i + 1]) * m.w + (x - 1 + t[2 * i]); out.push(o >= 0 && o < m.layers.map.length ? m.layers.map[o] : 1); }
    return out;
  }
  // -> {px: Uint8Array 144*144 (colour indices), palette}; env: {m, lab, blocks: [parsed LABBLOCK by lab list index 1..n],
  // ceiling, floor (parsed BACKGRND), palette, city, night, x, y, dir}; cells (optional) replaces the cut from the map
  function render3D(env, cells) {
    const W = 144, px = new Uint8Array(W * W), m = env.m;
    cells = cells || cut3D(m, env.x, env.y, env.dir);
    const blot = (blk, x0, y0, mode, mirror) => {   // mode: 'masked' | 'unmasked' | 'left' | 'right'
      if (!blk) return;
      let c0 = 0, c1 = blk.w, dx = x0;
      if (mode === 'unmasked') c1 = blk.w & ~15 || blk.w;
      if (mode === 'left') { const d4 = blk.w - (blk.w >> 1); c0 = d4; dx = -d4; }
      if (mode === 'right') { c1 = blk.w >> 1; dx = W - c1; }
      for (let yy = 0; yy < blk.h; yy++) {
        const sy = y0 + yy; if (sy < 0 || sy >= W) continue;
        for (let c = c0; c < c1; c++) {
          const sx = dx + c; if (sx < 0 || sx >= W) continue;
          const v = blk.px[yy * blk.w + (mirror ? c1 - 1 - c + c0 : c)];
          if (v || mode === 'unmasked') px[sy * W + sx] = v;
        }
      }
    };
    const elem = (b, frame, size) => { const k = frame * b.number + size - 1; return k < b.elements.length ? getBlock(b.data, b.elements[k]) : null; };
    const block = v => { const i = m.inb[v - 1]; return i >= 1 && i <= env.blocks.length ? env.blocks[i - 1] : null; };
    // background
    const mir = ((env.x ^ env.y) & 1) === 1;
    let top = 0;
    const skyEl = env.ceiling && (env.city && env.ceiling.elements.length > 1 ? env.ceiling.elements[env.night ? 0 : 1] : env.ceiling.elements[0]);
    if (skyEl !== undefined && skyEl !== null) { const b = getBlock(env.ceiling.data, skyEl); blot(b, 0, 0, 'unmasked', env.city ? (env.dir & 1) === 1 : mir); if (b) top = b.h; }
    if (env.floor && env.floor.elements.length) blot(getBlock(env.floor.data, env.floor.elements[0]), 0, top, 'unmasked', !mir);
    const displayElement = (b, size) => { if (b && size >= 1 && size <= 17) blot(elem(b, 0, size), b.x[size - 1], b.y[size - 1], 'masked'); };
    const displayObject = (b, cell) => {
      const size = OD_SIZE[cell - 1]; if (!size) return;
      blot(elem(b, 0, size), b.x[size - 1], b.y[size - 1], ['left', 'masked', 'right'][OD_LANE[cell - 1]]);
    };
    for (let cell = 1; cell <= 11; cell++) {
      const v = cells[cell - 1], b = block(v); if (!b) continue;
      if (b.type === 1) displayElement(b, cell);
      else if (b.type === 2) {
        displayElement(block(m.ouh[v - 1]), cell); displayElement(b, cell);
        if (EXTRA_OVERLAY[cell - 1]) displayElement(b, EXTRA_OVERLAY[cell - 1]);
      } else displayObject(b, cell);
    }
    const own = block(cells[11]);
    if (own && own.type === 3) {
      if (own.frames === 1) displayObject(own, 12);
      else { blot(elem(own, 0, 4), own.x[3], own.y[3], 'masked'); if (own.special) blot(elem(own, 1, 4), own.special[0], own.special[1], 'masked'); }
    }
    // 3D city: colour 11 changes every sky line (HBL interrupt, 3DCITY.S): line y gets word y of DAY.PAL / NIGHT.PAL.
    // env.skyLines = those 83 words (from the program, ASD); without them the key colours of the tables are interpolated
    let sky = null;
    if (env.city) {
      const rgb = w => [(w >> 8) & 7, (w >> 4) & 7, w & 7].map(v => Math.floor(v * 255 / 7));
      sky = { index: 11, rows: [], exact: !!env.skyLines };
      const keys = env.night ? [[0, 0x011], [82, 0x017]] : [[0, 0x056], [16, 0x057], [22, 0x157], [46, 0x757], [48, 0x756], [82, 0x750]];
      for (let r = 0; r < Math.min(top, 83); r++) {
        if (env.skyLines) { sky.rows.push(rgb(env.skyLines[r])); continue; }
        let k = 0; while (k < keys.length - 2 && r > keys[k + 1][0]) k++;
        const [r0, w0] = keys[k], [r1, w1] = keys[k + 1], t = r1 > r0 ? Math.min(1, Math.max(0, (r - r0) / (r1 - r0))) : 0;
        const c = i => { const a = (w0 >> (8 - 4 * i)) & 7, b = (w1 >> (8 - 4 * i)) & 7; return Math.floor(Math.round(a + (b - a) * t) * 255 / 7); };
        sky.rows.push([c(0), c(1), c(2)]);
      }
    }
    return { px, palette: env.palette || [], sky };
  }
  // -> RGBA bytes of a render3D result
  function rgba3D(r) {
    const out = new Uint8ClampedArray(144 * 144 * 4);
    for (let i = 0; i < r.px.length; i++) {
      const v = r.px[i], row = (i / 144) | 0;
      const c = r.sky && v === r.sky.index && row < r.sky.rows.length ? r.sky.rows[row] : (r.palette[v] || [255, 0, 255]);
      out[4 * i] = c[0]; out[4 * i + 1] = c[1]; out[4 * i + 2] = c[2]; out[4 * i + 3] = 255;
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------- event pictures, combat
  // (tools/tkeditor/combat.py; the combat screen exists only in the retail program, doc 04 §7)
  const PIC80 = 80, BACK_W = 176, BACK_H = 112, COMBAT_ROWS = 3, COMBAT_COLUMNS = 6, N_BACKGROUNDS = 14, N_MON_PICS = 21;
  // PICS80 picture n (1-based) = sub-file 2n-1 (bitplanes) + 2n (16 ST colours) -> {px, palette} or null
  function pic80(subs, n) {
    const img = subs[2 * n - 2], pal = subs[2 * n - 1];
    if (n < 1 || !img || !pal || img.length < 3200 || pal.length < 32) return null;
    return { px: planar(img, 0, PIC80, PIC80, 4), palette: Array.from({ length: 16 }, (_, i) => stColour(C.u16(pal, 2 * i))) };
  }
  const combatBackground = d => (d && d.length >= 9856 ? planar(d, 0, BACK_W, BACK_H, 4) : null);
  // MON_GFX sub-file: u32 frame offsets (first = table size); frame .w width in words, .w height, bitplanes
  function monsterFrames(d) {
    const n = C.u32(d, 0) >> 2, out = [];
    for (let k = 0; k < n; k++) { const o = C.u32(d, 4 * k), w = C.u16(d, o) * 16, h = C.u16(d, o + 2); out.push({ w, h, px: planar(d, o + 4, w, h, 4) }); }
    return out;
  }
  // MON_DATA sub-file: 3 CHARDATA numbers, 3 column masks (type k stands in row 2-k; bit 5 = column 0)
  const parseGroup = d => ({ types: [C.u16(d, 0), C.u16(d, 2), C.u16(d, 4)], masks: [d[6], d[7], d[8]] });
  function buildGroup(g) { const d = new Uint8Array(9); g.types.forEach((t, k) => C.put16(d, 2 * k, t)); d.set(g.masks, 6); return d; }
  // [[k, row, column]]: row 0 = back ... 2 = front
  function groupSlots(g) {
    const out = [];
    for (let k = 0; k < 3; k++) if (g.types[k]) for (let c = 0; c < COMBAT_COLUMNS; c++) if (g.masks[k] & (0x20 >> c)) out.push([k, 2 - k, c]);
    return out;
  }
  // tables of the combat screen in the retail program; off = {palette, frames, slots} (data.js PROGRAMS)
  function combatTables(d, off) {
    if (!d || !off || d.length < off.palette + 32 + 6 * N_BACKGROUNDS) return null;
    const words = (o, n) => Array.from({ length: n }, (_, i) => C.u16(d, o + 2 * i)), s16 = v => (v > 32767 ? v - 65536 : v);
    return {
      palette: words(off.palette, 16),
      back: Array.from({ length: N_BACKGROUNDS }, (_, k) => words(off.palette + 32 + 6 * k, 3)),
      frames: Array.from({ length: N_MON_PICS }, (_, k) => Array.from(d.subarray(off.frames + 4 * k, off.frames + 4 * k + 4))),
      slots: Array.from({ length: COMBAT_ROWS }, (_, r) => Array.from({ length: COMBAT_COLUMNS }, (_, c) => words(off.slots + 36 * r + 6 * c, 3).map(s16))),
    };
  }
  // ST colour words of the combat screen with background b (1..14): colours 12..14 come with the background
  function combatColours(t, b) { const p = t.palette.slice(); if (b >= 1 && b <= N_BACKGROUNDS) p.splice(12, 3, ...t.back[b - 1]); return p; }
  // frame index (0-based) of monster picture 1..21 in row size class 0..2; without the program: runs of equal frame size
  function monsterFrame(t, frames, pic, size, phase) {
    let counts = t && t.frames[pic - 1];
    if (!counts) { counts = []; frames.forEach((f, i) => { if (i && f.w === frames[i - 1].w && f.h === frames[i - 1].h) counts[counts.length - 1]++; else counts.push(1); }); }
    let k = phase || 0; for (let i = 0; i < size; i++) k += counts[i] || 0;
    return Math.min(k, frames.length - 1);
  }

  // combat background 1..14 at a map cell (CombatYes, PERSONS.S): the lowest of the status bits 16..29, else 1. 2D: the
  // overlay icon's status unless there is none (status 0) or it has underlay priority (bit 5); 3D: the block's status.
  // stats = the icon status array of the map's ICON_DAT set (2D)
  function combatBackAt(m, stats, x, y) {
    const i = (y - 1) * m.w + x - 1; let s = 0;
    if (m.is3d) { const v = m.layers.map[i]; s = v ? m.blockStats[v - 1] || 0 : 0; }
    else { const u = m.layers.underlay[i], o = m.layers.overlay[i], so = o && stats ? stats[o - 1] || 0 : 0; s = u && stats ? stats[u - 1] || 0 : 0; if (so && !(so & 0x20)) s = so; }
    for (let b = 16; b < 30; b++) if (s & (1 << b)) return b - 15;
    return 1;
  }

  const api = { HEADER, N_EVENTS, N_CHARS, NO_TEXT, EVENT_TYPES, FIELDS, EVENT_FIELDS, FIELD_MAX, fieldUnused, SPECIAL_BITS, ICON_BITS, PARA, END_PUNCT,
    parseEvent, writeEvent, eventTexts, parseMap, buildMap, npcPositions, charNr, cell, eventCells,
    parseText, buildText, renderText, editText, encodeText, stColour, iffPalette, planar, parseIconSet, iconFrame, iconImage,
    getBlock, elementChain, parseLabData, parseLabBlock, parseBackground, cut3D, render3D, rgba3D, CUT_3D,
    PIC80, BACK_W, BACK_H, COMBAT_ROWS, COMBAT_COLUMNS, N_BACKGROUNDS, N_MON_PICS, pic80, combatBackground, monsterFrames, parseGroup, buildGroup,
    groupSlots, combatTables, combatColours, monsterFrame, combatBackAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASF = api;
})(this);
