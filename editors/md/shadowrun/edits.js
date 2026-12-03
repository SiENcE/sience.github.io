// Edit model: base data (SRD.parse of the user's ROM) + edits (only the changes), undo / redo, project JSON, the
// placement of edited strings and the checks. The builder (build.js) turns base + edits into a ROM; the same checks
// gate it (errors = nothing is written).
// Kinds:  text  key = string address (6 hex digits)      value = editor text (new line = \n, yen sign = ¥)
//         link  key = node address (6 hex digits):choice  value = node address or action code (< $FA)
//         cell  key = ROM address of a map layer word      value = block number
//         door  key = ROM address of a door table byte     value = area number
//         place key = ROM address of a lea abs.l,a0 / a5 of the location code   value = node / scene header address
//         rect  key = ROM address of a collision rectangle:field (0 x1, 1 x2, 2 y1, 3 y2 in pixels, 4 attribute)
//         run   key = ROM address of a field of the run tables (offer kind / karma / pay / range, target area / door)
//         block key = block set (the header's pointer, odd = packed, 6 hex digits):word index   value = name-table word
//               (tile, palette line, flips, priority) of an entry of a block definition (16 words per block)
//         tile  key = ROM address of a byte of a map tile chunk (two 4-bit pixels, high nibble left)   value = byte
//         shop  key = ROM address of a field of the item and shop tables (item price, stock row item / count / factor,
//               spell row, accessory / cyberware / deck / upgrade price, program of a list)
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.SRD;
  const M = typeof require !== 'undefined' ? require('./maps.js') : root.SRMAP;
  const PL = typeof require !== 'undefined' ? require('./places.js') : root.SRPL;
  const IT = typeof require !== 'undefined' ? require('./items.js') : root.SRIT;
  const LEA_A0 = 0x41F9, LEA_A5 = 0x4BF9;                   // lea abs.l,a0 / lea abs.l,a5: the address follows the word

  const FORMAT = 'shadowrun-genesis-editor-project', VERSION = 1;
  const KINDS = ['text', 'link', 'cell', 'door', 'place', 'rect', 'run', 'shop', 'tile', 'block'];
  const PAY_LEVEL_MAX = 255;                                // [$FF018C] is a byte: pay + 5 * range * 255 must fit 16 bits
  const KARMA_WARN = 10;
  const MAP_PIXELS = M.GRID * M.CELL;                       // the collision map $FF1700 covers 64 x 64 cells of 32 pixels
  const MAX_BYTES = 880;      // string_len() reads at most 900 bytes; the wrap buffer at $FFB740 holds 2 KB

  const emptyEdits = () => ({ text: {}, link: {}, cell: {}, door: {}, place: {}, rect: {}, run: {}, shop: {}, tile: {}, block: {} });
  const skey = a => D.hex(a, 6);
  const lkey = (a, k) => D.hex(a, 6) + ':' + k;

  function create(rom, P) {
    P = P || D.parse(rom);
    const places = PL.places(rom, P);
    return { rom, P, maps: M.parse(rom), places, runs: PL.runs(rom), items: IT.shops(rom, places.entries), edits: emptyEdits(), undoStack: [], redoStack: [], listeners: [], lastKey: null, lastTime: 0 };
  }
  // The editable operands of the location code: site of a lea -> {reg: 'a0' | 'a5', entries: [entry indices]}, and the
  // scene headers the code uses anywhere (a5 of an entry or the variant table $12D0EC).
  function placeIndex(E) {
    if (E._placeIndex) return E._placeIndex;
    const sites = new Map(), scenes = new Set(E.places.variantScenes);
    E.places.entries.forEach((e, i) => {
      for (const [field, reg] of [['nodeSite', 'a0'], ['sceneSite', 'a5']]) {
        const site = e[field];
        if (site === null || D.u16(E.rom, site) !== (reg === 'a0' ? LEA_A0 : LEA_A5)) continue;
        if (!sites.has(site)) sites.set(site, { reg, entries: [] });
        sites.get(site).entries.push(i);
      }
      if (e.scene !== null && !e.variant) scenes.add(e.scene);
    });
    return (E._placeIndex = { sites, scenes: [...scenes].sort((x, y) => x - y) });
  }
  const placeKey = site => skey(site);
  // the editable fields of the run tables: address -> {what, size, offer | list | area}
  function runIndex(E) {
    if (E._runIndex) return E._runIndex;
    const m = new Map(), R = E.runs;
    for (const o of R.offers) {
      m.set(o.addr, { what: 'kind', size: 1, offer: o }); m.set(o.addr + 1, { what: 'karma', size: 1, offer: o });
      m.set(o.addr + 2, { what: 'pay', size: 2, offer: o }); m.set(o.addr + 4, { what: 'range', size: 2, offer: o });
    }
    for (const l of R.lists) for (let i = 0; i < l.n; i++) {
      m.set(l.addr + 2 * i, { what: 'area', size: 1, list: l, pair: i }); m.set(l.addr + 2 * i + 1, { what: 'door', size: 1, list: l, pair: i });
    }
    const t = R.doorTable;
    if (t) for (let a = 0; a < t.areas; a++) for (let i = 0; i < t.per; i++) m.set(t.addr + t.per * a + i, { what: 'door', size: 1, area: a });
    return (E._runIndex = m);
  }
  const runKey = addr => skey(addr);
  // a field of the run tables with the edits applied
  function runValue(E, addr) {
    const e = E.edits.run[runKey(addr)];
    if (e !== undefined) return e;
    const x = runIndex(E).get(addr);
    return x.size === 2 ? D.u16(E.rom, addr) : E.rom[addr];
  }
  // the run tables with the edits applied (offers, target lists, door table), in the form of SRPL.runs
  function runsEdited(E) {
    const R = E.runs, v = a => runValue(E, a);
    const offers = R.offers.map(o => Object.assign({}, o, { kind: v(o.addr), karma: v(o.addr + 1), pay: v(o.addr + 2), range: v(o.addr + 4) }));
    const pairs = l => Array.from({ length: l.n }, (_, i) => [v(l.addr + 2 * i), v(l.addr + 2 * i + 1)]);
    const t = R.doorTable;
    const kinds = R.kinds.map(k => {
      const x = Object.assign({}, k);
      if (k.setup === 'pairs') x.targets = pairs(R.lists.find(l => l.addr === k.list));
      if (k.setup === 'doors') {
        x.targets = [];
        for (let a = 0; a < t.areas; a++) for (let i = 0; i < t.per; i++) x.targets.push([a, v(t.addr + t.per * a + i)]);
        const g0 = k.giver0[0][0];
        x.giver0 = Array.from({ length: t.per }, (_, i) => [g0, v(t.addr + t.per * g0 + i)]);
      }
      return x;
    });
    return Object.assign({}, R, { offers, kinds });
  }
  // ---- items and shops: every editable field, address -> {what, size, max, ...where it is}
  const SHOP_PRICE16 = 0xFFFF;
  const CYBER_PRICE_MAX = 0x1FFFFF;      // $57A6E: price / 100 (divu.w) and (price >> 5) x skill (mulu.w) must fit 16 bits
  const DECK_PRICE_MAX = 0xFFFFFF;       // decks from $10000 on use $57B42: (price >> 8) x skill (mulu.w)
  const SPELLS = 14;
  function shopFields(sh) {
    const out = [];
    const f = (addr, size, what, max, value, at) => out.push(Object.assign({ addr, size, what, max, value }, at));
    for (const it of sh.items) if (!it.spell && it.info !== 0xFFFFFFFF) f(it.addr + 34, 2, 'price', SHOP_PRICE16, it.price, { item: it.id });
    for (const l of sh.lists) l.rows.forEach((r, row) => {
      f(r.addr, 1, 'item', 0xFF, r.item, { list: l, row }); f(r.addr + 1, 1, 'count', 0xFF, r.count, { list: l, row }); f(r.addr + 2, 1, 'factor', 0xFF, r.factor, { list: l, row });
    });
    for (const l of sh.spells) l.rows.forEach((r, row) => { f(r.addr, 1, 'spell', 0xFF, r.spell, { spells: l, row }); f(r.addr + 2, 2, 'spellPrice', SHOP_PRICE16, r.price, { spells: l, row }); });
    for (const l of sh.accessories) l.prices.forEach((v, i) => f(l.addr + 2 * i, 2, 'accessoryPrice', SHOP_PRICE16, v, { shop: l.shop, row: i }));
    for (const l of sh.cyberware) l.prices.forEach((v, i) => f(l.addr + 4 * i, 4, 'cyberPrice', CYBER_PRICE_MAX, v, { shop: l.shop, row: i }));
    sh.decks.forEach((l, k) => l.rows.forEach((r, row) => { if (r.model !== IT.EMPTY) f(r.addr + 2, 4, 'deckPrice', DECK_PRICE_MAX, r.price, { deckList: k, row }); }));
    for (const l of sh.programs) l.rows.forEach((r, row) => f(r.addr, 1, 'program', 0xFF, r.program, { programs: l, row }));
    for (const u of sh.upgrades) f(u.addr, 2, 'upgradePrice', SHOP_PRICE16, u.price, { upgrade: sh.upgrades.indexOf(u) });
    return out;
  }
  function shopIndex(E) {
    if (!E._shopIndex) E._shopIndex = new Map(shopFields(E.items).map(x => [x.addr, x]));
    return E._shopIndex;
  }
  const shopKey = addr => skey(addr);
  const readField = (rom, addr, size) => (size === 4 ? D.u32(rom, addr) : size === 2 ? D.u16(rom, addr) : rom[addr]);
  function shopValue(E, addr) {
    const e = E.edits.shop[shopKey(addr)];
    return e !== undefined ? e : readField(E.rom, addr, shopIndex(E).get(addr).size);
  }
  // a stock row with the edits applied
  const rowValue = (E, r) => ({ addr: r.addr, item: shopValue(E, r.addr), count: shopValue(E, r.addr + 1), factor: shopValue(E, r.addr + 2) });
  const itemsEdited = E => E.items.items.map(it => Object.assign({}, it, shopIndex(E).has(it.addr + 34) ? { price: shopValue(E, it.addr + 34) } : {}));
  // Problems of the shop edits
  function shopProblems(E) {
    const out = [], idx = shopIndex(E), its = itemsEdited(E), rows = new Set();
    const push = (level, key, msg) => out.push({ level, kind: 'shop', key, msg });
    const shopName = s => IT.text(E.rom, E.items.shops[s].name);
    const rowCheck = (key, l, row) => {
      const r = rowValue(E, l.rows[row]), where = shopName(l.shop) + ', ' + l.what + ' row ' + (row + 1) + ': ';
      if (r.item === IT.EMPTY) return;
      if (r.item === IT.AMMO) return;
      const it = its[r.item];
      if (!it || it.spell || it.info === 0xFFFFFFFF) return push('error', key, where + 'item ' + r.item + ' cannot be sold (only items 0-' + (IT.SPELL_FIRST - 1) + ' with a description, or $45 gun clips)');
      if (r.factor && it.price * r.factor / 10 > 0xFFFF) push('error', key, where + 'price ' + it.price + ' × ' + r.factor + ' / 10 does not fit 16 bits (the division in $57A44 would overflow)');
    };
    for (const key of Object.keys(E.edits.shop).sort()) {
      const a = parseInt(key, 16), x = idx.get(a), v = E.edits.shop[key];
      if (!Number.isInteger(v) || v < 0 || v > x.max) { push('error', key, x.what + ' ' + v + ' is out of range (0-' + x.max + ')'); continue; }
      if (x.list && !rows.has(x.list.rows[x.row].addr)) { rows.add(x.list.rows[x.row].addr); rowCheck(key, x.list, x.row); }
      if (x.what === 'price')                                   // the lists that sell this item at a factor
        for (const l of E.items.lists) l.rows.forEach((r, row) => { if (!rows.has(r.addr) && shopValue(E, r.addr) === x.item) { rows.add(r.addr); rowCheck(key, l, row); } });
      if (x.what === 'spell' && v !== IT.EMPTY && v >= SPELLS) push('error', key, shopName(x.spells.shop) + ', spell row ' + (x.row + 1) + ': there is no spell ' + v + ' (0-' + (SPELLS - 1) + ')');
      if (x.what === 'program' && v !== IT.EMPTY && v >= IT.PROGRAMS) push('error', key, 'program list $' + D.hex(x.programs.addr, 6) + ' row ' + (x.row + 1) + ': there is no program ' + v + ' (0-' + (IT.PROGRAMS - 1) + ')');
    }
    return out;
  }
  // ---- map tiles: the uncompressed chunks of the load lists, [{src, n, dst, areas}] (one entry per distinct chunk)
  function tileChunks(E) {
    if (E._tileChunks) return E._tileChunks;
    const m = new Map();
    for (const a of E.maps.areas) for (const [src, dst, n] of a.chunks) {
      const key = src + ',' + n;
      if (!m.has(key)) m.set(key, { src, n, dst, areas: [] });
      m.get(key).areas.push(a.id);
    }
    return (E._tileChunks = [...m.values()].sort((x, y) => x.src - y.src));
  }
  const chunkOf = (E, addr) => tileChunks(E).find(c => addr >= c.src && addr < c.src + c.n) || null;
  const tileKey = addr => skey(addr);
  // the ROM with the tile edits applied (for drawing); E.rom itself when there are none
  function tileRom(E) {
    const keys = Object.keys(E.edits.tile);
    if (!keys.length) return E.rom;
    if (!E._tileRom) { const r = E.rom.slice(); for (const k of keys) r[parseInt(k, 16)] = E.edits.tile[k]; E._tileRom = r; }
    return E._tileRom;
  }
  // changes whenever the tile edits change (cache keys of pictures)
  const tileVersion = E => Object.keys(E.edits.tile).length + ':' + Object.entries(E.edits.tile).reduce((h, [k, v]) => (h * 31 + parseInt(k, 16) * 7 + v) % 1000000007, 0);
  // the areas that load the chunks of these tile sets differ: a tile edit shows wherever its chunk is loaded
  // conversation nodes and strings whose bytes lie inside a tile chunk (the data overlaps): address -> what
  function tileOverlaps(E) {
    if (E._tileOverlaps) return E._tileOverlaps;
    const plain = [...blockSets(E).values()].filter(s => !s.packed);
    const m = new Map(), inChunk = a => chunkOf(E, a) !== null || plain.some(s => a >= s.addr && a < s.addr + s.data.length);
    for (const n of E.P.nodes.values()) for (let a = n.addr; a < n.addr + n.size; a++) if (inChunk(a)) m.set(a, 'conversation node $' + D.hex(n.addr, 6));
    for (const s of E.P.strings.values()) for (let a = s.addr; a < s.addr + s.len; a++) if (inChunk(a)) m.set(a, 'text $' + D.hex(s.addr, 6));
    return (E._tileOverlaps = m);
  }
  function tileProblems(E) {
    const out = [], tiles = new Map(), over = tileOverlaps(E);
    for (const key of Object.keys(E.edits.tile).sort()) {
      const a = parseInt(key, 16), v = E.edits.tile[key];
      if (!Number.isInteger(v) || v < 0 || v > 255) { out.push({ level: 'error', kind: 'tile', key, msg: 'byte ' + v + ' is out of range (0-255)' }); continue; }
      if (over.has(a)) { out.push({ level: 'error', kind: 'tile', key, msg: 'tile byte $' + key + ' is also part of ' + over.get(a) + ': the data overlaps, this byte cannot change' }); continue; }
      const c = chunkOf(E, a), t = c.src + 32 * Math.floor((a - c.src) / 32);
      if (!tiles.has(t)) tiles.set(t, { key, c });
    }
    for (const [t, { key, c }] of tiles) {
      const sets = new Set(c.areas.map(k => E.maps.areas[k].blocksAddr));
      if (sets.size > 1) out.push({ level: 'warn', kind: 'tile', key, msg: 'tile $' + D.hex(t, 6) + ' (VRAM $' + D.hex(c.dst + t - c.src, 4) + ') is loaded by ' + c.areas.length + ' areas with ' + sets.size + ' different tilesets: the change shows in all of them' });
    }
    return out;
  }
  // ---- block definitions: per set (the header pointer; odd = packed at address - 1) the areas, the decoded words and,
  // for packed sets, the bytes the packed data takes. A plain set is as long as the highest block its areas use.
  function blockSets(E) {
    if (E._blockSets) return E._blockSets;
    const m = new Map();
    for (const a of E.maps.areas) {
      if (!m.has(a.blocksAddr)) m.set(a.blocksAddr, { addr: a.blocksAddr, packed: !!(a.blocksAddr & 1), areas: [], data: a.blocks });
      const s = m.get(a.blocksAddr);
      s.areas.push(a.id);
      if (a.blocks.length > s.data.length) s.data = a.blocks;
    }
    for (const s of m.values()) {
      if (!s.packed) {                       // as far as the cells the game loads ($E10 words per layer) reach
        let top = 0;
        for (const k of s.areas) for (const c of E.maps.areas[k].cells) for (let i = 0; i < Math.min(c.length, M.LAYER_LOAD >> 1); i++) if (c[i] > top) top = c[i];
        s.data = E.rom.slice(s.addr, s.addr + 32 * (top + 1));
      }
      s.words = s.data.length >> 1; s.room = s.packed ? M.packedSize(E.rom, s.addr - 1) : s.data.length;
    }
    return (E._blockSets = m);
  }
  const blockKey = (set, word) => skey(set) + ':' + word;
  // a packed set unpacks to $FF6700; $16A14 clears $FFB700-$FFB73F and the text buffer starts at $FFB740
  const BLOCK_RAM = 0xFF6700, BLOCK_RAM_END = 0xFFB700, BLOCKS_MAX = (BLOCK_RAM_END - BLOCK_RAM) >> 5;
  // number of blocks of a set with the edits (a packed set grows when words beyond its end are edited)
  function blockCount(E, set) {
    const s = blockSets(E).get(set), pre = skey(set) + ':';
    let top = s.words - 1;
    for (const k in E.edits.block) if (k.startsWith(pre)) top = Math.max(top, +k.slice(pre.length));
    return (top >> 4) + 1;
  }
  // the words of a block set with the edits applied (Uint8Array, big-endian words), cached until the edits change
  function blockData(E, set) {
    if (!E._blocks) E._blocks = new Map();
    if (!E._blocks.has(set)) {
      const s = blockSets(E).get(set), d = new Uint8Array(32 * blockCount(E, set)), pre = skey(set) + ':';
      d.set(s.data);
      for (const k in E.edits.block) if (k.startsWith(pre)) { const w = +k.slice(pre.length), v = E.edits.block[k]; d[2 * w] = v >> 8; d[2 * w + 1] = v & 0xFF; }
      E._blocks.set(set, d);
    }
    return E._blocks.get(set);
  }
  // the block definitions of area a with the edits (as long as the area's own)
  function blocksOf(E, a) {
    if (!Object.keys(E.edits.block).length) return a.blocks;
    const d = blockData(E, a.blocksAddr);
    if (a.blocksAddr & 1) return d;                 // every area of a packed set gets all of it
    if (a.blocks.length <= d.length) return d.subarray(0, a.blocks.length);
    const c = a.blocks.slice();                 // an area whose unloaded cells reach further: only the set's part changes
    c.set(d);
    return c;
  }
  const blockVersion = E => Object.keys(E.edits.block).length + ':' + Object.entries(E.edits.block).reduce((h, [k, v]) => { for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 1000000007; return (h * 31 + v) % 1000000007; }, 0);
  const editedSets = E => [...new Set(Object.keys(E.edits.block).map(k => parseInt(k.split(':')[0], 16)))];
  // the packed bytes of an edited packed set (cached with the data)
  function packedBlocks(E, set) {
    if (!E._blocks) E._blocks = new Map();
    const key = 'p' + set;
    if (!E._blocks.has(key)) E._blocks.set(key, M.pack(blockData(E, set)));
    return E._blocks.get(key);
  }
  const tileLoaded = (a, t) => a.chunks.some(([, dst, n]) => 32 * t >= dst && 32 * t < dst + n);
  function blockProblems(E) {
    const out = [], sets = blockSets(E);
    for (const key of Object.keys(E.edits.block).sort()) {
      const [sk, w] = key.split(':'), s = sets.get(parseInt(sk, 16)), v = E.edits.block[key], b = Math.floor(+w / 16);
      const where = 'block ' + b + ' entry ' + (+w % 16) + ' (areas ' + s.areas.join(', ') + '): ';
      if (!Number.isInteger(v) || v < 0 || v > 0xFFFF) { out.push({ level: 'error', kind: 'block', key, msg: where + 'word ' + v + ' does not fit 16 bits' }); continue; }
      const t = v & 0x7FF, miss = s.areas.filter(k => !tileLoaded(E.maps.areas[k], t));
      if (miss.length) out.push({ level: 'error', kind: 'block', key, msg: where + 'tile ' + t + ' is not loaded by area ' + miss.join(', ') + ' (the block would show other graphics)' });
      if (!s.packed) {
        const over = tileOverlaps(E), a = s.addr + 2 * +w;
        if (over.has(a) || over.has(a + 1)) out.push({ level: 'error', kind: 'block', key, msg: where + 'the word is also part of ' + (over.get(a) || over.get(a + 1)) });
      }
    }
    for (const set of editedSets(E)) {
      const s = sets.get(set);
      if (!s.packed) continue;
      // every entry of a new block must show a tile the areas load (a block left half empty shows tile 0)
      const d = blockData(E, set), count = d.length >> 5;
      for (let b = s.words >> 4; b < count; b++) for (let k = 0; k < 16; k++) {
        const w = d[32 * b + 2 * k] << 8 | d[32 * b + 2 * k + 1], t = w & 0x7FF, key = blockKey(set, 16 * b + k);
        if (E.edits.block[key] === undefined && s.areas.some(a => !tileLoaded(E.maps.areas[a], t))) { out.push({ level: 'error', kind: 'block', key, msg: 'new block ' + b + ' entry ' + k + ': tile ' + t + ' is not loaded by the areas (fill every entry of a new block)' }); break; }
      }
      const n = packedBlocks(E, set).length;
      if (n > s.room) out.push({ level: 'error', kind: 'block', key: blockKey(set, 0), msg: 'the edited block set $' + D.hex(set, 6) + ' packs to ' + n + ' bytes, ' + s.room + ' are available' });
    }
    return out;
  }
  const placeValue = (E, site) => { const e = E.edits.place[placeKey(site)]; return e === undefined ? D.u32(E.rom, site + 2) : e; };
  // ROM address -> where the maps use it (areas may share layers and door tables):
  // cells: [{area, layer, index}], doors: [{area, door}], rects: rectangle address -> [{area, index}]
  function mapIndex(E) {
    if (E._mapIndex) return E._mapIndex;
    const cells = new Map(), doors = new Map(), rects = new Map();
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    for (const a of E.maps.areas) {
      a.layers.forEach((base, layer) => a.cells[layer].forEach((_, index) => push(cells, base + 2 * index, { area: a.id, layer, index })));
      a.doors.forEach((_, door) => push(doors, a.doorTable + door, { area: a.id, door }));
      a.rects.forEach((_, index) => push(rects, a.collision + 10 * index, { area: a.id, index }));
    }
    return (E._mapIndex = { cells, doors, rects });
  }
  // collision rectangles: key of one field, the rectangle [x1, x2, y1, y2, attribute] with the edits applied
  const RECT_FIELDS = 5;
  const rectKey = (a, index, field) => skey(a.collision + 10 * index) + ':' + field;
  const rectValue = (E, a, index) => a.rects[index].map((v, f) => { const e = E.edits.rect[rectKey(a, index, f)]; return e === undefined ? v : e; });
  const rectsOf = (E, a) => a.rects.map((_, i) => rectValue(E, a, i));
  // the collision attribute types the original game uses
  function rectTypes(E) {
    if (!E._rectTypes) E._rectTypes = new Set(E.maps.areas.flatMap(a => a.rects.map(r => r[4] & 0xE0)));
    return E._rectTypes;
  }
  const cellKey = (a, layer, index) => skey(a.layers[layer] + 2 * index);
  const doorKey = (a, door) => skey(a.doorTable + door);
  // block number / door destination with the edits applied
  const cellValue = (E, a, layer, index) => { const e = E.edits.cell[cellKey(a, layer, index)]; return e === undefined ? a.cells[layer][index] : e; };
  const doorValue = (E, a, door) => { const e = E.edits.door[doorKey(a, door)]; return e === undefined ? a.doors[door] : e; };

  function base(E, kind, key) {
    if (kind === 'text') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16);
      return E.P.strings.has(a) ? D.decode(D.body(E.rom, a)) : undefined;
    }
    if (kind === 'link') {
      const m = /^([0-9A-F]{6}):([0-2])$/.exec(key);
      if (!m) return undefined;
      const n = E.P.nodes.get(parseInt(m[1], 16));
      return n ? n.next[+m[2]] : undefined;
    }
    if (kind === 'cell' || kind === 'door') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16), uses = mapIndex(E)[kind + 's'].get(a);
      return uses ? (kind === 'cell' ? D.u16(E.rom, a) : E.rom[a]) : undefined;
    }
    if (kind === 'place') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16);
      return placeIndex(E).sites.has(a) ? D.u32(E.rom, a + 2) : undefined;
    }
    if (kind === 'run') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16), x = runIndex(E).get(a);
      return x ? (x.size === 2 ? D.u16(E.rom, a) : E.rom[a]) : undefined;
    }
    if (kind === 'block') {
      const m = /^([0-9A-F]{6}):(\d+)$/.exec(key);
      if (!m) return undefined;
      const s = blockSets(E).get(parseInt(m[1], 16)), w = +m[2];
      if (!s) return undefined;
      if (w < s.words) return s.data[2 * w] << 8 | s.data[2 * w + 1];
      return s.packed && w < 16 * BLOCKS_MAX ? 0 : undefined;     // a new block of a packed set
    }
    if (kind === 'tile') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16);
      return chunkOf(E, a) ? E.rom[a] : undefined;
    }
    if (kind === 'shop') {
      if (!/^[0-9A-F]{6}$/.test(key)) return undefined;
      const a = parseInt(key, 16), x = shopIndex(E).get(a);
      return x ? readField(E.rom, a, x.size) : undefined;
    }
    if (kind === 'rect') {
      const m = /^([0-9A-F]{6}):([0-4])$/.exec(key);
      if (!m) return undefined;
      const a = parseInt(m[1], 16), f = +m[2];
      if (!mapIndex(E).rects.has(a)) return undefined;
      return f < 4 ? D.u16(E.rom, a + 2 * f) : E.rom[a + 9];
    }
    throw new Error('unknown kind ' + kind);
  }
  function get(E, kind, key) { const e = E.edits[kind][key]; return e === undefined ? base(E, kind, key) : e; }
  const isEdited = (E, kind, key) => E.edits[kind][key] !== undefined;
  // one spelling per byte, so that typing the original text again removes the edit
  const normalize = s => s.replace(/\r\n?/g, '\n').replace(/\$/g, '¥').replace(/\{([0-9a-fA-F]{2})\}/g, (m, h) => '{' + h.toUpperCase() + '}');

  const snapshot = E => JSON.stringify(E.edits);
  function pushUndo(E, coalesce) {
    const now = Date.now();
    if (coalesce && coalesce === E.lastKey && now - E.lastTime < 1500) { E.lastTime = now; return; }
    E.undoStack.push(snapshot(E)); E.redoStack = [];
    if (E.undoStack.length > 500) E.undoStack.shift();
    E.lastKey = coalesce || null; E.lastTime = now;
  }
  function changed(E) { E._layout = null; E._tileRom = null; E._blocks = null; for (const f of E.listeners) f(); }

  // coalesce: repeated sets within 1.5 s with the same key form one undo step (typing in a field)
  function set(E, kind, key, value, coalesce) {
    const b = base(E, kind, key);
    if (b === undefined) throw new Error('no such entry: ' + kind + ' ' + key);
    if (kind === 'text') value = normalize(value);
    const nv = value === b ? undefined : value;
    if (nv === E.edits[kind][key]) return false;
    pushUndo(E, coalesce);
    if (nv === undefined) delete E.edits[kind][key]; else E.edits[kind][key] = nv;
    changed(E);
    return true;
  }
  // several values as one undo step (moving a rectangle changes four fields)
  function setMany(E, kind, pairs, coalesce) {
    const next = [];
    for (const [key, value] of pairs) {
      const b = base(E, kind, key);
      if (b === undefined) throw new Error('no such entry: ' + kind + ' ' + key);
      const nv = value === b ? undefined : value;
      if (nv !== E.edits[kind][key]) next.push([key, nv]);
    }
    if (!next.length) return false;
    pushUndo(E, coalesce);
    for (const [key, nv] of next) { if (nv === undefined) delete E.edits[kind][key]; else E.edits[kind][key] = nv; }
    changed(E);
    return true;
  }
  function undo(E) { if (!E.undoStack.length) return false; E.redoStack.push(snapshot(E)); E.edits = JSON.parse(E.undoStack.pop()); E.lastKey = null; changed(E); return true; }
  function redo(E) { if (!E.redoStack.length) return false; E.undoStack.push(snapshot(E)); E.edits = JSON.parse(E.redoStack.pop()); E.lastKey = null; changed(E); return true; }
  const count = E => KINDS.reduce((n, k) => n + Object.keys(E.edits[k]).length, 0);

  // ------------------------------------------------------------------------------------------ project JSON
  function toProject(E) {
    const out = { format: FORMAT, version: VERSION, rom: { crc32: D.hex(D.crc32(E.rom), 8) } };
    for (const k of KINDS) if (Object.keys(E.edits[k]).length) out[k] = Object.assign({}, E.edits[k]);
    return out;
  }
  // Loads only well-formed entries; returns { loaded, skipped: [reasons] }. One undo step.
  function loadProject(E, obj) {
    if (!obj || obj.format !== FORMAT) throw new Error('not a ' + FORMAT + ' file');
    const skipped = [], ne = emptyEdits();
    if (obj.version > VERSION) skipped.push('project version ' + obj.version + ' is newer than this editor (' + VERSION + ')');
    let loaded = 0;
    for (const kind of KINDS) {
      const src = obj[kind] || {};
      for (const key in src) {
        const b = base(E, kind, key), v = src[key];
        if (b === undefined) { skipped.push(kind + ' ' + key + ': no such entry'); continue; }
        if (kind === 'text' ? typeof v !== 'string' : !(Number.isInteger(v) && v >= 0 && v <= 0xFFFFFF)) { skipped.push(kind + ' ' + key + ': malformed'); continue; }
        const nv = kind === 'text' ? normalize(v) : v;
        if (nv !== b) ne[kind][key] = nv;
        loaded++;
      }
    }
    pushUndo(E);
    E.edits = ne;
    changed(E);
    return { loaded, skipped };
  }

  // ------------------------------------------------------------------------------------------ text boxes
  // How string `a` is shown by the conversation engine: [{node, field, width, rows}] (rows = lines available).
  function boxes(P, a) {
    const s = P.strings.get(a), out = [];
    if (!s) return out;
    for (const [site, kind] of s.refs) {
      if (kind !== 'node') continue;
      for (const back of [0, 4, 8, 12]) {
        const n = P.nodes.get(site - back);
        if (!n) continue;
        const f = D.nodeStrings(n).find(([field, t]) => t === a && D.fieldSite(n, field) === site);
        if (!f) continue;
        const field = f[0], last = field === n.choices.length;
        out.push({ node: n.addr, field, width: field === 0 ? D.NPC_WIDTH : D.CHOICE_WIDTH,
          rows: field === 0 ? D.NPC_LINES : last ? (4 - field) * D.CHOICE_ROWS : D.CHOICE_ROWS });
        break;
      }
    }
    return out;
  }
  const rawLines = s => s.split('\n');

  // Problems of one string value -> [{level: 'error' | 'warn', msg}]
  function textProblems(E, a, text) {
    const P = E.P, out = [], err = msg => out.push({ level: 'error', msg }), warn = msg => out.push({ level: 'warn', msg });
    const e = D.encode(text);
    const bad = new Set(e.bad);
    for (const c of e.bytes) if (c < 0x80 && !P.charset.has(c)) bad.add(String.fromCharCode(c));
    if (bad.size) { err('characters the font does not have: ' + [...bad].join(' ')); return out; }
    if (e.bytes.length > MAX_BYTES) err('longer than ' + MAX_BYTES + ' characters');
    const orig = D.body(E.rom, a);
    const bx = boxes(P, a);
    const found = new Map();          // one message per reason, however many nodes share the text
    for (const b of bx) {
      const where = 'node $' + D.hex(b.node, 6) + (b.field ? ' choice ' + 'ABC'[b.field - 1] : ' text');
      const lines = D.wrap(e.bytes, b.width), o = D.wrap(orig, b.width), max = Math.max(b.rows, o ? o.length : 0);
      const why = !lines ? 'a word is longer than ' + (b.width - 1) + ' characters (the game would run wild)'
        : lines.length > max ? lines.length + ' lines, the box has ' + max : null;
      if (!why) continue;
      if (!found.has(why)) found.set(why, []);
      found.get(why).push(where);
    }
    for (const [why, places] of found) err(places[0] + (places.length > 1 ? ' (and ' + (places.length - 1) + ' more places)' : '') + ': ' + why);
    if (!bx.length) {
      const o = rawLines(D.decode(orig)), n = rawLines(text);
      const ow = Math.max(...o.map(l => l.length)), nw = Math.max(...n.map(l => l.length));
      if (nw > ow) warn('longest line ' + nw + ' characters, the original has ' + ow + ' (may not fit its box)');
      if (n.length > o.length) warn(n.length + ' lines, the original has ' + o.length + ' (may not fit its box)');
    }
    if (!e.bytes.length) warn('empty string');
    const district = E.places.districts.find(x => x.phrase === a);
    if (district) {
      // the travel screen ($207B0) prints the phrase from its 4th character and replaces the last one by '?'
      if (e.bytes.length < PL.PHRASE_SKIP + 2) err('district phrase of area ' + district.area + ': the travel screen leaves out the first ' + PL.PHRASE_SKIP + ' characters and replaces the last one by "?"; at least ' + (PL.PHRASE_SKIP + 2) + ' characters are needed');
      else {
        if (e.bytes[PL.PHRASE_SKIP - 1] !== 0x20) warn('district phrase of area ' + district.area + ': the travel screen leaves out the first ' + PL.PHRASE_SKIP + ' characters (the original starts with "in " or "on ")');
        if (e.bytes[e.bytes.length - 1] !== 0x2E) warn('district phrase of area ' + district.area + ': the travel screen replaces the last character by "?" (the original ends with ".")');
      }
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------ placement
  // Why a string cannot be moved (null if it can).
  function pinned(s) {
    if (!s.refs.length) return 'no reference to it is known';
    if (s.unknown.length) return 'its address also occurs where its meaning is unknown ($' + D.hex(s.unknown[0], 6) + ')';
    if (s.chained) return 'the following text has no reference of its own and may be read on from this one';
    return null;
  }
  // Longest text (in bytes) that can be written without moving the string; -1 if it can never be written in place.
  const inPlaceRoom = s => (s.inner || s.shared ? -1 : s.len - 1);

  // Where the edited strings go. In place when the new text fits its slot; else moved into free space: the padding at
  // the end of the ROM, the tails of shortened strings and the old slots of moved strings.
  // -> { writes: [{addr, at, bytes, moved}], patches: [{site, value}], errors, free: {total, used, largest} }
  function layout(E) {
    if (E._layout) return E._layout;
    const P = E.P, errors = [], writes = [], patches = [], move = [], free = [D.FREE_END.slice()];
    for (const key of Object.keys(E.edits.text).sort()) {
      const a = parseInt(key, 16), s = P.strings.get(a), enc = D.encode(E.edits.text[key]);
      if (enc.bad.length) continue;                       // reported by textProblems
      const n = enc.bytes.length, room = inPlaceRoom(s);
      if (n <= room) {
        // strings that may be read sequentially keep their end position: padded with spaces
        const keep = s.chained || !s.refs.length, bytes = new Uint8Array(keep ? s.len : n + 1).fill(0x20);
        bytes.set(enc.bytes); bytes[bytes.length - 1] = 0xFF;
        writes.push({ addr: a, at: a, bytes, moved: false });
        if (!keep && n + 1 < s.len) free.push([a + n + 1, a + s.len]);
      } else if (!pinned(s)) {
        const bytes = new Uint8Array(n + 1); bytes.set(enc.bytes); bytes[n] = 0xFF;
        move.push({ addr: a, bytes, refs: s.refs });
        if (room >= 0) free.push([a, a + s.len]);
      } else {
        errors.push({ kind: 'text', key, msg: (room < 0 ? 'shares bytes with another string and cannot be moved: ' : 'at most ' + room + ' characters, it cannot be moved: ') + pinned(s) });
      }
    }
    free.sort((x, y) => x[0] - y[0]);
    const blocks = [];
    for (const [x, y] of free) { const l = blocks[blocks.length - 1]; if (l && x <= l[1]) l[1] = Math.max(l[1], y); else blocks.push([x, y]); }
    const total = blocks.reduce((t, b) => t + b[1] - b[0], 0);
    let used = 0;
    move.sort((x, y) => y.bytes.length - x.bytes.length || x.addr - y.addr);
    for (const m of move) {
      let best = null;                                     // best fit keeps the large blocks for large strings
      for (const b of blocks) if (b[1] - b[0] >= m.bytes.length && (!best || b[1] - b[0] < best[1] - best[0])) best = b;
      if (!best) {
        const largest = blocks.reduce((t, b) => Math.max(t, b[1] - b[0]), 0);
        errors.push({ kind: 'text', key: skey(m.addr), msg: 'no room: needs ' + m.bytes.length + ' bytes, the largest free block has ' + largest + ' (shorten this or other texts)' });
        continue;
      }
      writes.push({ addr: m.addr, at: best[0], bytes: m.bytes, moved: true });
      for (const [site] of m.refs) patches.push({ site, value: best[0] });
      best[0] += m.bytes.length; used += m.bytes.length;
    }
    const largest = blocks.reduce((t, b) => Math.max(t, b[1] - b[0]), 0);
    return (E._layout = { writes, patches, errors, free: { total, used, largest } });
  }

  // ------------------------------------------------------------------------------------------ checks
  function linkProblem(E, key, v) {
    const m = /^([0-9A-F]{6}):([0-2])$/.exec(key), n = E.P.nodes.get(parseInt(m[1], 16));
    if (v === n.next[+m[2]]) return null;
    if (v < D.END_CODE) return null;
    const t = E.P.nodes.get(v);
    if (!t) return '$' + D.hex(v, 6) + ' is not a conversation node (and not an action code below $FA)';
    if (t.headless) return 'node $' + D.hex(v, 6) + ' has no text of its own (it is entered by game code only)';
    return null;
  }
  // Why a location operand may not take the value v (null if it may).
  function placeProblem(E, key, v) {
    const site = parseInt(key, 16), x = placeIndex(E).sites.get(site);
    if (!x) return 'not an operand of the location code';
    if (v === D.u32(E.rom, site + 2)) return null;
    if (x.reg === 'a0') {
      const n = E.P.nodes.get(v);
      if (!n) return '$' + D.hex(v, 6) + ' is not a conversation node';
      if (n.headless) return 'node $' + D.hex(v, 6) + ' has no text of its own (it is entered by game code only)';
      return null;
    }
    return placeIndex(E).scenes.includes(v) ? null : '$' + D.hex(v, 6) + ' is not a scene header the game uses (palette, tiles, tile map)';
  }
  const category = k => (k < 10 ? 'district' : k < 21 ? 'interior' : k < 44 ? 'building' : 'outside');
  function mapProblems(E) {
    const out = [], idx = mapIndex(E), areas = E.maps.areas;
    for (const key of Object.keys(E.edits.cell).sort()) {
      const v = E.edits.cell[key], uses = idx.cells.get(parseInt(key, 16));
      const small = uses.find(u => v >= blocksOf(E, areas[u.area]).length >> 5);
      if (small) out.push({ level: 'error', kind: 'cell', key, msg: 'area ' + small.area + ' has no block ' + v + ' (0-' + ((blocksOf(E, areas[small.area]).length >> 5) - 1) + ')' });
      if (uses.every(u => 2 * u.index >= M.LAYER_LOAD)) out.push({ level: 'warn', kind: 'cell', key, msg: 'area ' + uses[0].area + ': the game copies only the first ' + M.LAYER_LOAD + ' bytes of a layer, this cell is never shown' });
    }
    for (const key of Object.keys(E.edits.door).sort()) {
      const v = E.edits.door[key], uses = idx.doors.get(parseInt(key, 16)), u = uses[0];
      if (v >= M.N_AREAS) out.push({ level: 'error', kind: 'door', key, msg: 'area ' + u.area + ' door ' + u.door + ': there is no area ' + v + ' (0-' + (M.N_AREAS - 1) + ')' });
      else if (category(v) !== category(E.rom[parseInt(key, 16)])) out.push({ level: 'warn', kind: 'door', key, msg: 'area ' + u.area + ' door ' + u.door + ' now leads to another kind of area (' + category(v) + ' instead of ' + category(E.rom[parseInt(key, 16)]) + '): check it in the game' });
    }
    // collision rectangles: one message per edited rectangle (its first edited field is the key)
    const done = new Set();
    for (const key of Object.keys(E.edits.rect).sort()) {
      const addr = parseInt(key, 16);
      if (done.has(addr)) continue;
      done.add(addr);
      const uses = idx.rects.get(addr), u = uses[0], a = areas[u.area], r = rectValue(E, a, u.index);
      const where = 'area ' + uses.map(x => x.area).join(' / ') + ' rectangle ' + u.index + ': ';
      const push = (level, msg) => out.push({ level, kind: 'rect', key, msg: where + msg });
      if (r.slice(0, 4).some(v => !Number.isInteger(v) || v < 0 || v > 0xFFFF) || !Number.isInteger(r[4]) || r[4] < 0 || r[4] > 0xFF) { push('error', 'a value is out of range'); continue; }
      if (r[0] > r[1] || r[2] > r[3]) push('error', 'empty: the left edge is right of the right edge or the top below the bottom');
      else if (r[1] >= MAP_PIXELS || r[3] >= MAP_PIXELS) push('error', 'reaches beyond the collision map of 64 x 64 cells (the game would overwrite other memory)');
      else if (uses.some(x => r[1] >= M.CELL * areas[x.area].width || r[3] >= M.CELL * areas[x.area].height)) push('warn', 'reaches beyond the area');
      if (!rectTypes(E).has(r[4] & 0xE0)) push('warn', 'type $' + D.hex(r[4] & 0xE0, 2) + ' is not used anywhere in the original game');
    }
    return out;
  }
  // Problems of the run table edits: offers (kind, karma, pay) and target doors (they must have a name)
  function runProblems(E) {
    const out = [], idx = runIndex(E), R = E.runs, places = E.places, areas = E.maps.areas;
    const names = (k, n) => places.doors.find(x => x.area === k && x.door === n);
    const onMap = (k, n) => M.doorNumbers(Object.assign({}, areas[k], { rects: rectsOf(E, areas[k]) }), 0, 32).includes(n);
    const target = (key, k, n, where) => {
      const nm = k < 6 ? names(k, n) : null;
      if (k >= 6) return out.push({ level: 'error', kind: 'run', key, msg: where + 'area ' + k + ': only the districts 0-5 have door names for the run description' });
      if (!nm) return out.push({ level: 'error', kind: 'run', key, msg: where + 'area ' + k + ' has no door name ' + n + ' (the run description would read past its name list)' });
      if (nm.placeholder) out.push({ level: 'warn', kind: 'run', key, msg: where + 'door ' + k + '.' + n + ' has only the placeholder name' });
      if (!onMap(k, n)) out.push({ level: 'warn', kind: 'run', key, msg: where + 'area ' + k + ' has no door ' + n + ' on its map: the run cannot be finished' });
    };
    const offers = new Set(), pairs = new Set();
    for (const key of Object.keys(E.edits.run).sort()) {
      const a = parseInt(key, 16), x = idx.get(a), v = E.edits.run[key];
      if (!Number.isInteger(v) || v < 0 || v >= (x.size === 2 ? 0x10000 : 0x100)) { out.push({ level: 'error', kind: 'run', key, msg: x.what + ' ' + v + ' does not fit its ' + 8 * x.size + ' bits' }); continue; }
      if (x.offer && !offers.has(x.offer.addr)) {
        offers.add(x.offer.addr);
        const o = x.offer, where = 'giver ' + o.giver + ' offer ' + o.index + ': ';
        const kind = runValue(E, o.addr), karma = runValue(E, o.addr + 1), pay = runValue(E, o.addr + 2), range = runValue(E, o.addr + 4);
        if (kind >= R.kinds.length) out.push({ level: 'error', kind: 'run', key, msg: where + 'there is no run kind ' + kind + ' (0-' + (R.kinds.length - 1) + ')' });
        if (pay + 5 * range * PAY_LEVEL_MAX > 0xFFFF) out.push({ level: 'error', kind: 'run', key, msg: where + 'pay ' + pay + ' + 5 × ' + range + ' × level can exceed 65535 (16 bits)' });
        if (karma > KARMA_WARN) out.push({ level: 'warn', kind: 'run', key, msg: where + karma + ' karma, the original gives at most 6' });
      }
      if (x.list && !pairs.has(x.list.addr + 2 * x.pair)) {
        pairs.add(x.list.addr + 2 * x.pair);
        target(key, runValue(E, x.list.addr + 2 * x.pair), runValue(E, x.list.addr + 2 * x.pair + 1), 'target list $' + D.hex(x.list.addr, 6) + ' pair ' + x.pair + ': ');
      }
      if (x.area !== undefined) target(key, x.area, v, 'door table of area ' + x.area + ': ');
    }
    return out;
  }
  // All problems of the edits: [{level, kind, key, msg}]
  function check(E) {
    const out = [];
    for (const key of Object.keys(E.edits.text).sort())
      for (const p of textProblems(E, parseInt(key, 16), E.edits.text[key])) out.push({ level: p.level, kind: 'text', key, msg: p.msg });
    for (const key of Object.keys(E.edits.link).sort()) {
      const msg = linkProblem(E, key, E.edits.link[key]);
      if (msg) out.push({ level: 'error', kind: 'link', key, msg });
    }
    for (const key of Object.keys(E.edits.place).sort()) {
      const msg = placeProblem(E, key, E.edits.place[key]);
      if (msg) out.push({ level: 'error', kind: 'place', key, msg });
    }
    for (const e of layout(E).errors) out.push(Object.assign({ level: 'error' }, e));
    return out.concat(mapProblems(E), runProblems(E), shopProblems(E), tileProblems(E), blockProblems(E));
  }
  const api = { FORMAT, VERSION, KINDS, MAX_BYTES, create, base, get, set, isEdited, undo, redo, count, normalize, toProject,
    loadProject, boxes, textProblems, pinned, inPlaceRoom, layout, linkProblem, check, skey, lkey,
    mapIndex, cellKey, doorKey, cellValue, doorValue, placeIndex, placeKey, placeValue, placeProblem,
    setMany, RECT_FIELDS, MAP_PIXELS, rectKey, rectValue, rectsOf, rectTypes, runIndex, runKey, runValue, runsEdited, runProblems, PAY_LEVEL_MAX,
    shopFields, shopIndex, shopKey, shopValue, rowValue, itemsEdited, shopProblems, readField, CYBER_PRICE_MAX, DECK_PRICE_MAX,
    tileChunks, chunkOf, tileKey, tileRom, tileVersion, tileProblems, tileOverlaps,
    blockSets, blockKey, blockData, blocksOf, blockVersion, blockCount, BLOCKS_MAX, packedBlocks, blockProblems, tileLoaded, editedSets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRE = api;
})(typeof self !== 'undefined' ? self : this);
