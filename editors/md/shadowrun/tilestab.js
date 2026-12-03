// Tiles tab: the tilesets of the maps (editor/maps.js) and a raw view of the ROM. A tileset is what a group of areas
// loads: the same tile chunks (load list, uncompressed) and the same block definitions; the palette is the one of the
// chosen area. Tiles and blocks are linked both ways (a tile shows the blocks that use it, a block its 16 tiles), and a
// block can be taken to the Maps tab to paint with. The pixels of a tile can be painted (edit kind "tile"); everything
// here and in the Maps tab is drawn with the edited tiles. Registered by app.js with its UI helpers.
(function (root) {
  'use strict';
  const M = root.SRMAP, G = root.SRG, E_ = root.SRE, D = root.SRD;
  const TILE_COLS = 32, BLOCK_COLS = 16, DIM = 0.72;

  function init(ui, maps) {
    const { h, lnk, tx, hex, st, status, TABS, listTable } = ui;
    const $ = id => document.getElementById(id);
    const E = () => st.E;
    const V = () => st.tiles;

    // ---- tilesets: areas grouped by tile chunks and block definitions
    function tilesets() {
      if (st._tilesets && st._tilesets.rom === st.rom) return st._tilesets.list;
      const groups = new Map();
      for (const a of E().maps.areas) {
        const key = a.blocksAddr + '|' + a.chunks.map(c => c.join(',')).join(';');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(a.id);
      }
      const list = [...groups.values()].map((areas, i) => {
        const a = E().maps.areas[areas[0]], tiles = [];
        for (const [src, dst, n] of a.chunks) for (let t = 0; t < n >> 5; t++) tiles.push({ number: (dst >> 5) + t, rom: src + 32 * t });
        return { index: i, areas, first: a, tiles, blocksAddr: a.blocksAddr, packed: !!(a.blocksAddr & 1), original: E_.blockSets(E()).get(a.blocksAddr).words >> 4,
          get nBlocks() { return E_.blockCount(E(), this.blocksAddr); },
          get lines() { return usage(this).lines; }, get users() { return usage(this).users; } };
      });
      st._tilesets = { rom: st.rom, list };
      return list;
    }
    const setOfArea = k => tilesets().find(s => s.areas.includes(k));
    const version = () => E_.tileVersion(E()) + '/' + E_.blockVersion(E());
    const blocksData = s => E_.blockData(E(), s.blocksAddr);
    // tile -> [count per palette line], tile -> blocks that use it (with the block edits)
    function usage(s) {
      return cached('u' + s.index + '|' + E_.blockVersion(E()), () => {
        const d = blocksData(s), lines = new Map(), users = new Map();
        for (let b = 0; b < s.nBlocks; b++) for (let k = 0; k < 16; k++) {
          const v = d[32 * b + 2 * k] << 8 | d[32 * b + 2 * k + 1], t = v & 0x7FF;
          if (!lines.has(t)) lines.set(t, [0, 0, 0, 0]);
          lines.get(t)[v >> 13 & 3]++;
          if (!users.has(t)) users.set(t, new Set());
          users.get(t).add(b);
        }
        return { lines, users };
      });
    }
    // video memory of a tileset as the game loads it, with the tile edits
    function vramOf(s) {
      return cached('v' + s.index + '|' + version(), () => { const r = E_.tileRom(E()), v = new Uint8Array(0x10000); for (const [src, dst, n] of s.first.chunks) v.set(r.subarray(src, src + n), dst); return v; });
    }
    const blockWord = (s, b, k) => { const d = blocksData(s); return d[32 * b + 2 * k] << 8 | d[32 * b + 2 * k + 1]; };
    const colours = k => M.palette(st.rom, E().maps.areas[k]).map(w => G.rgb(w));
    // how often each block is used on the maps of the set (with the edits), per area
    function blockUse(s) {
      const per = new Map(), total = new Uint32Array(s.nBlocks);
      for (const k of s.areas) {
        const a = E().maps.areas[k], m = new Map();
        for (let layer = 0; layer < 2; layer++) for (let i = 0; i < a.width * a.height; i++) {
          const b = E_.cellValue(E(), a, layer, i);
          if (b < s.nBlocks) { total[b]++; m.set(b, (m.get(b) || 0) + 1); }
        }
        per.set(k, m);
      }
      return { per, total };
    }

    // ---- drawing
    const cache = new Map();
    function cached(key, make) { if (!cache.has(key)) { if (cache.size > 24) cache.clear(); cache.set(key, make()); } return cache.get(key); }
    function canvasOf(w, hgt, fill) { const c = document.createElement('canvas'); c.width = w; c.height = hgt; fill(c.getContext('2d')); return c; }
    // one 8 x 8 tile from video memory into image data at (ox, oy)
    function putTile(d, W, vram, number, pal, ox, oy, hf, vf) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const sx = hf ? 7 - x : x, sy = vf ? 7 - y : y, b = vram[32 * number + 4 * sy + (sx >> 1)], c = sx & 1 ? b & 15 : b >> 4;
        if (!c) continue;
        const p = ((oy + y) * W + ox + x) * 4, rgb = pal[c];
        d[p] = rgb[0]; d[p + 1] = rgb[1]; d[p + 2] = rgb[2]; d[p + 3] = 255;
      }
    }
    // the most used palette line of a tile, or the chosen one
    const lineOf = (s, t) => { const v = V(); if (v.line !== 'used') return +v.line; const l = s.lines.get(t); return l ? l.indexOf(Math.max(...l)) : 0; };
    function tileSheet(s, area) {
      const v = V();
      return cached('t' + s.index + '|' + area + '|' + v.line + '|' + version(), () => {
        const pal = colours(area), rows = Math.ceil(s.tiles.length / TILE_COLS), W = 8 * TILE_COLS;
        return canvasOf(W, 8 * rows, g => {
          const img = g.createImageData(W, 8 * rows);
          s.tiles.forEach((t, i) => { const line = lineOf(s, t.number); putTile(img.data, W, vramOf(s), t.number, pal.slice(16 * line, 16 * line + 16), 8 * (i % TILE_COLS), 8 * Math.floor(i / TILE_COLS)); });
          g.putImageData(img, 0, 0);
        });
      });
    }
    function blockSheet(s, area) {
      return cached('b' + s.index + '|' + area + '|' + version(), () => {
        const list = Array.from({ length: s.nBlocks }, (_, b) => b), sh = M.blockSheet(E_.tileRom(E()), Object.assign({}, s.first, { blocks: blocksData(s) }), list, BLOCK_COLS);
        return canvasOf(sh.width, sh.height, g => g.putImageData(maps.toImage(sh.pixels, sh.width, sh.height, colours(area)), 0, 0));
      });
    }
    // a sheet with overlays: dimmed (unused) cells, marked cells, the selected cell
    // drawn at display size, so that the frames are thin lines on the cell borders and hide no pixel of the cell
    function sheetCanvas(id, base, cell, cols, n, zoom, dim, marks, sel) {
      const cv = h('canvas', { id, class: 'pix sheet' }), c = cell * zoom;
      cv.width = base.width * zoom; cv.height = base.height * zoom;
      const g = cv.getContext('2d'), x0 = i => c * (i % cols), y0 = i => c * Math.floor(i / cols);
      g.imageSmoothingEnabled = false;
      g.drawImage(base, 0, 0, cv.width, cv.height);
      g.fillStyle = 'rgba(12,17,16,' + DIM + ')';
      for (let i = 0; i < n; i++) if (dim(i)) g.fillRect(x0(i), y0(i), c, c);
      if (V().grid) {
        g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1; g.beginPath();
        for (let x = c; x < cv.width; x += c) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, cv.height); }
        for (let y = c; y < cv.height; y += c) { g.moveTo(0, y + 0.5); g.lineTo(cv.width, y + 0.5); }
        g.stroke();
      }
      g.lineWidth = 1.5;
      g.strokeStyle = '#ffd54a';
      for (const i of marks) g.strokeRect(x0(i) + 0.75, y0(i) + 0.75, c - 1.5, c - 1.5);
      if (sel !== null && sel >= 0) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x0(sel) - 1, y0(sel) - 1, c + 2, c + 2); }
      return cv;
    }
    // the cell under the mouse (the canvas may be scaled by the page)
    const cellAt = (cv, ev, cell, cols) => { const r = cv.getBoundingClientRect(), cp = cv.width / cols * r.width / cv.width; return Math.floor((ev.clientY - r.top) / cp) * cols + Math.floor((ev.clientX - r.left) / cp); };
    // a block drawn large with its 4 x 4 tile grid
    function bigBlock(s, b, area, zoom) {
      const pal = colours(area), c = canvasOf(32, 32, g => {
        const img = g.createImageData(32, 32);
        for (let k = 0; k < 16; k++) { const v = blockWord(s, b, k), line = v >> 13 & 3; putTile(img.data, 32, vramOf(s), v & 0x7FF, pal.slice(16 * line, 16 * line + 16), 8 * (k % 4), 8 * (k >> 2), v & 0x800, v & 0x1000); }
        g.putImageData(img, 0, 0);
      });
      const out = h('canvas', { class: 'pix bigBlock', id: 'tileBlockBig', width: 32 * zoom, height: 32 * zoom });
      const g = out.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(c, 0, 0, 32 * zoom, 32 * zoom);
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(8 * zoom * i + 0.5, 0); g.lineTo(8 * zoom * i + 0.5, 32 * zoom); g.moveTo(0, 8 * zoom * i + 0.5); g.lineTo(32 * zoom, 8 * zoom * i + 0.5); g.stroke(); }
      return out;
    }
    function bigTile(s, t, line, area, zoom) {
      const pal = colours(area), c = canvasOf(8, 8, g => { const img = g.createImageData(8, 8); putTile(img.data, 8, vramOf(s), t, pal.slice(16 * line, 16 * line + 16), 0, 0); g.putImageData(img, 0, 0); });
      const out = h('canvas', { class: 'pix', width: 8 * zoom, height: 8 * zoom, title: tx('palette line') + ' ' + line });
      const g = out.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(c, 0, 0, 8 * zoom, 8 * zoom);
      return out;
    }

    // ---- actions
    function openSet(i) { const v = V(); if (v.set !== i) { v.set = i; v.tile = null; v.block = null; v.entry = null; v.area = tilesets()[i].areas[0]; } v.mode = 'set'; TABS.tiles.render(); }
    // from the Maps tab: the tileset of area k with block b selected
    function openBlock(k, b) {
      const s = setOfArea(k), v = V();
      v.mode = 'set'; v.set = s.index; v.area = k; v.block = b; v.tile = null;
      ui.showTab('tiles');
    }
    function paintWith(s, b) {
      const v = V(), k = s.areas.includes(st.map.area) ? st.map.area : v.area;
      st.map.tool = st.map.tool === 'paint2' ? 'paint2' : 'paint1'; st.map.block = b; st.map.blockPage = Math.floor(b / 128);
      maps.openArea(k);
    }

    // ---- the tileset view
    function renderSet(el) {
      const v = V(), sets = tilesets(), s = sets[v.set] || sets[0];
      if (!s.areas.includes(v.area)) v.area = s.areas[0];
      const use = blockUse(s), tileIndex = new Map(s.tiles.map((t, i) => [t.number, i]));
      const blockTiles = v.block !== null ? new Set(Array.from({ length: 16 }, (_, k) => blockWord(s, v.block, k) & 0x7FF)) : new Set();
      const tileBlocks = v.tile !== null && s.users.has(v.tile) ? [...s.users.get(v.tile)] : [];
      // header
      el.append(h('div', { class: 'tools' },
        h('b', null, tx('Tileset') + ' ' + (s.index + 1) + ' · ' + s.areas.length + ' ' + (s.areas.length === 1 ? tx('area') : tx('areas'))),
        tx('palette of'), h('select', { id: 'tileArea', onchange: e => { v.area = +e.target.value; TABS.tiles.render(); } }, s.areas.map(k => h('option', { value: k, selected: k === v.area }, k + ' ' + maps.areaName(k)))),
        tx('tile colours'), h('select', { id: 'tileLine', onchange: e => { v.line = e.target.value; TABS.tiles.render(); } },
          [['used', tx('as the blocks use them')], ['0', tx('line') + ' 0'], ['1', tx('line') + ' 1'], ['2', tx('line') + ' 2'], ['3', tx('line') + ' 3']].map(([k, l]) => h('option', { value: k, selected: k === v.line }, l))),
        tx('zoom'), h('select', { id: 'tileSetZoom', onchange: e => { v.zoom = +e.target.value; TABS.tiles.render(); } }, [1, 2, 3, 4].map(z => h('option', { value: z, selected: z === v.zoom }, z + '×'))),
        h('label', null, h('input', { type: 'checkbox', id: 'tileGrid', checked: v.grid, onchange: e => { v.grid = e.target.checked; TABS.tiles.render(); } }), ' ' + tx('grid'))));
      const pal = colours(v.area);
      el.append(h('div', { class: 'palRows' }, [0, 1, 2, 3].map(line => h('div', { class: 'swatches' }, h('span', { class: 'hint mono', style: 'width:auto;border:0;margin-right:4px' }, String(line)),
        pal.slice(16 * line, 16 * line + 16).map((c, i) => h('span', { style: 'background:rgb(' + c.join(',') + ')', title: tx('line') + ' ' + line + ' · ' + tx('colour') + ' ' + i }))))));
      // sheets and detail side by side
      const sheets = h('div', { class: 'tileSheets' }), info = h('div', { class: 'tileInfo', id: 'tileInfo' });
      el.append(h('div', { class: 'tileWork' }, sheets, info));
      const tcv = sheetCanvas('tileSetCv', tileSheet(s, v.area), 8, TILE_COLS, s.tiles.length, v.zoom, i => !s.users.has(s.tiles[i].number),
        [...blockTiles].map(t => tileIndex.get(t)).filter(i => i !== undefined), v.tile !== null && tileIndex.has(v.tile) ? tileIndex.get(v.tile) : null);
      tcv.onclick = ev => {
        const i = cellAt(tcv, ev, 8, TILE_COLS);
        if (i < 0 || i >= s.tiles.length) return;
        if (v.block !== null && v.entry !== null) { const w = blockWord(s, v.block, v.entry); setWord(s, v.block, v.entry, (w & ~0x7FF) | s.tiles[i].number); return; }
        v.tile = s.tiles[i].number; TABS.tiles.render();
      };
      tcv.onmousemove = ev => { const i = cellAt(tcv, ev, 8, TILE_COLS), t = s.tiles[i]; if (t) status(tx('tile') + ' ' + t.number + ' · ROM $' + hex(t.rom, 6) + ' · ' + (s.users.has(t.number) ? s.users.get(t.number).size : 0) + ' ' + tx('blocks')); };
      const bcv = sheetCanvas('tileBlockCv', blockSheet(s, v.area), 32, BLOCK_COLS, s.nBlocks, Math.max(1, v.zoom - 1), b => !use.total[b], tileBlocks, v.block);
      bcv.onclick = ev => { const b = cellAt(bcv, ev, 32, BLOCK_COLS); if (b >= 0 && b < s.nBlocks) { if (v.block !== b) v.entry = null; v.block = b; TABS.tiles.render(); } };
      bcv.onmousemove = ev => { const b = cellAt(bcv, ev, 32, BLOCK_COLS); if (b >= 0 && b < s.nBlocks) status(tx('block') + ' ' + b + ' · ' + use.total[b] + ' ' + tx('cells on the maps')); };
      bcv.ondblclick = ev => { const b = cellAt(bcv, ev, 32, BLOCK_COLS); if (b >= 0 && b < s.nBlocks) paintWith(s, b); };
      const unusedTiles = s.tiles.filter(t => !s.users.has(t.number)).length, unusedBlocks = use.total.filter(x => !x).length;
      sheets.append(h('h4', null, tx('Tiles') + ' ', h('span', { class: 'hint' }, s.tiles.length + ' · ' + s.first.chunks.map(([src, dst, n]) => '$' + hex(src, 6) + ' → VRAM $' + hex(dst, 4) + ' (' + (n >> 5) + ')').join(', ') + ' · ' + unusedTiles + ' ' + tx('not used by a block (dimmed)'))), tcv,
        h('h4', null, tx('Blocks') + ' ', h('span', { class: 'hint' }, s.nBlocks + (s.nBlocks > s.original ? ' (' + (s.nBlocks - s.original) + ' ' + tx('new') + ')' : '') + ' · ' + tx('definitions at') + ' $' + hex(s.blocksAddr & ~1, 6) + (s.packed ? ' (' + tx('packed') + ', ' + tx('at most') + ' ' + E_.BLOCKS_MAX + ')' : '') + ' · ' + unusedBlocks + ' ' + tx('not on any map (dimmed)') + ' · ' + tx('double-click: paint with it'))), bcv);
      // detail
      if (v.block === null && v.tile === null) info.append(h('div', { class: 'hint' }, tx('Click a tile to see the blocks that use it, or a block to see its 16 tiles and where the maps use it.')));
      if (v.block !== null) {
        const b = v.block;
        const big = bigBlock(s, b, v.area, 5), edited = Array.from({ length: 16 }, (_, k) => E_.isEdited(E(), 'block', E_.blockKey(s.blocksAddr, 16 * b + k)));
        big.onclick = ev => { const r = big.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left) * 4 / r.width), y = Math.floor((ev.clientY - r.top) * 4 / r.height); v.entry = v.entry === 4 * y + x ? null : 4 * y + x; TABS.tiles.render(); };
        if (v.entry !== null) { const g = big.getContext('2d'), z = big.width / 4; g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(z * (v.entry % 4) + 1, z * (v.entry >> 2) + 1, z - 2, z - 2); }
        const bit = (k, mask, label) => h('label', { title: label }, h('input', { type: 'checkbox', id: 'bw' + k + label[0], checked: !!(blockWord(s, b, k) & mask),
          onchange: e => { const w = blockWord(s, b, k); setWord(s, b, k, e.target.checked ? w | mask : w & ~mask); } }), label.length === 1 ? label : "");
        const room = s.packed ? E_.blockSets(E()).get(s.blocksAddr).room : 0, size = s.packed ? E_.packedBlocks(E(), s.blocksAddr).length : 0;
        info.append(s.packed ? h('div', { class: size > room ? 'bad' : 'hint', id: 'blockRoom' }, tx('packed set') + ': ' + size + ' ' + tx('of') + ' ' + room + ' ' + tx('bytes') + ' · ' + s.nBlocks + ' ' + tx('of') + ' ' + E_.BLOCKS_MAX + ' ' + tx('blocks') + ' · ' + tx('a copy of a block close to the end packs smallest')) : '');
        info.append(h('h4', null, tx('Block') + ' ' + b + (s.packed ? ' ' : ''), s.packed ? h('span', { class: 'hint' }, '(' + tx('packed set') + (b >= s.original ? ', ' + tx('new') : '') + ')') : ''), h('div', { class: 'tools' }, big),
          h('div', { class: 'hint' }, v.entry === null ? tx('Click an entry of the block (in the picture or #), then a tile in the tile sheet to put it there.') : tx('Entry') + ' ' + (v.entry % 4) + ',' + (v.entry >> 2) + ': ' + tx('click a tile in the tile sheet to put it here.')),
          h('div', { class: 'tools' }, h('button', { class: 'small', id: 'blockCopy', onclick: () => { v.clip = { kind: 'block', words: Array.from({ length: 16 }, (_, k) => blockWord(s, b, k)), from: b }; status(tx('block') + ' ' + b + ' ' + tx('copied')); TABS.tiles.render(); } }, tx('copy')),
            v.clip && v.clip.kind === 'block' ? h('button', { class: 'small', id: 'blockPaste', onclick: () => E_.setMany(E(), 'block', v.clip.words.map((w, k) => [E_.blockKey(s.blocksAddr, 16 * b + k), w])) }, tx('paste block') + ' ' + v.clip.from) : '',
            s.packed ? h('button', { class: 'small', id: 'blockAdd', disabled: s.nBlocks >= E_.BLOCKS_MAX, title: tx('a new block at the end of the set, a copy of this one (the set is packed again; RAM holds at most') + ' ' + E_.BLOCKS_MAX + ')',
              onclick: () => { const n = s.nBlocks; E_.setMany(E(), 'block', Array.from({ length: 16 }, (_, k) => [E_.blockKey(s.blocksAddr, 16 * n + k), blockWord(s, b, k)])); v.block = n; v.entry = null; TABS.tiles.render(); } }, tx('add a block')) : '',
            h('button', { class: 'small', id: 'blockFree', title: tx('the next block that no map of the set uses: paste into it to get a new block'), onclick: () => { const f = nextFree(use.total, b); if (f === null) status(tx('no unused block in this set'), 'bad'); else { v.block = f; v.entry = null; TABS.tiles.render(); } } }, tx('next unused block'))),
          h('div', { class: 'tools' }, h('button', { id: 'tilePaint', class: 'primary small', onclick: () => paintWith(s, b) }, tx('paint with this block')),
            edited.some(x => x) ? h('button', { class: 'small', id: 'blockRevert', onclick: () => E_.setMany(E(), 'block', Array.from({ length: 16 }, (_, k) => [E_.blockKey(s.blocksAddr, 16 * b + k), E_.base(E(), 'block', E_.blockKey(s.blocksAddr, 16 * b + k))])) }, tx('revert the block')) : '',
            h('button', { class: 'small', onclick: () => { v.block = null; v.entry = null; TABS.tiles.render(); } }, tx('close'))),
          h('table', { class: 'runTable', id: 'tileBlockWords' }, h('thead', null, h('tr', null, ['#', tx('tile'), '', tx('line'), tx('flip'), tx('front')].map(x => h('th', null, x)))),
            h('tbody', null, Array.from({ length: 16 }, (_, k) => {
              const w = blockWord(s, b, k), t = w & 0x7FF;
              return h('tr', { class: (k === v.entry ? 'sel' : t === v.tile ? 'sel' : '') + (edited[k] ? ' ed' : '') },
                h('td', { class: 'mono' }, lnk((k % 4) + ',' + (k >> 2), () => { v.entry = v.entry === k ? null : k; TABS.tiles.render(); }, tx('choose this entry'))),
                h('td', null, h('input', { type: 'number', id: 'bw' + k + 'Tile', min: 0, max: 2047, value: t, class: edited[k] ? 'edited' : '', style: 'width:5em',
                  onchange: e => setWord(s, b, k, (w & ~0x7FF) | (Math.max(0, Math.min(2047, Math.round(+e.target.value || 0))))) })),
                h('td', null, lnk('→', () => { v.tile = t; TABS.tiles.render(); }, tx('show the tile'))),
                h('td', null, h('select', { id: 'bw' + k + 'Line', onchange: e => setWord(s, b, k, (w & ~0x6000) | (+e.target.value << 13)) }, [0, 1, 2, 3].map(l => h('option', { value: l, selected: l === (w >> 13 & 3) }, String(l))))),
                h('td', { class: 'mono' }, bit(k, 0x800, 'H'), ' ', bit(k, 0x1000, 'V')), h('td', null, bit(k, 0x8000, 'front')));
            }))),
          h('div', { class: 'hint' }, tx('Used on the maps') + ': ' + (use.total[b] ? '' : tx('nowhere')),
            s.areas.filter(k => use.per.get(k).get(b)).map((k, i) => [i ? ', ' : '', lnk(maps.areaName(k) + ' ×' + use.per.get(k).get(b), () => maps.openArea(k))])));
      }
      if (v.tile !== null) {
        const t = v.tile, x = s.tiles.find(y => y.number === t), users = s.users.has(t) ? [...s.users.get(t)] : [];
        info.append(h('h4', null, tx('Tile') + ' ' + t), h('div', { class: 'tools' }, [0, 1, 2, 3].map(line => bigTile(s, t, line, v.area, 8))),
          h('div', { class: 'hint' }, (x ? 'ROM $' + hex(x.rom, 6) + ' · ' : tx('not loaded by this tileset') + ' · ') + 'VRAM $' + hex(32 * t, 4) + ' · ' + tx('in the four palette lines')),
          h('div', { class: 'hint', id: 'tileUsers' }, users.length + ' ' + tx('blocks use it') + (users.length ? ': ' : ''), users.slice(0, 40).map((b, i) => [i ? ' ' : '', lnk(String(b), () => { v.block = b; TABS.tiles.render(); })]), users.length > 40 ? ' …' : ''),
          x && sets.some(o => o !== s && o.tiles.some(y => y.rom === x.rom)) ? h('div', { class: 'warn' }, tx('Other tilesets load this tile too: a change shows in all of them.')) : '');
        if (x) info.append(painter(s, t, x.rom));
      }
    }

    const setWord = (s, b, k, w) => E_.set(E(), 'block', E_.blockKey(s.blocksAddr, 16 * b + k), w);
    // pixel (x, y) of the result comes from pixel f(x, y) of the tile (32 bytes, high nibble = left pixel)
    function transform(bytes, f) {
      const get = (x, y) => { const b = bytes[4 * y + (x >> 1)]; return x & 1 ? b & 15 : b >> 4; }, out = new Array(32).fill(0);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const [sx, sy] = f(x, y), c = get(sx, sy); out[4 * y + (x >> 1)] |= x & 1 ? c : c << 4; }
      return out;
    }
    // the next block after b (wrapping) that no map of the set uses
    function nextFree(total, b) {
      for (let i = 1; i <= total.length; i++) { const x = (b + i) % total.length; if (!total[x]) return x; }
      return null;
    }
    // the next tile after t (in sheet order, wrapping) that no block uses, that only this set loads and that shares no
    // bytes with other data
    function nextFreeTile(s, t) {
      const users = usage(s).users, over = E_.tileOverlaps(E()), sets = tilesets(), at = s.tiles.findIndex(x => x.number === t);
      for (let i = 1; i <= s.tiles.length; i++) {
        const x = s.tiles[(at + i) % s.tiles.length];
        if (users.has(x.number) || sets.some(o => o !== s && o.tiles.some(y => y.rom === x.rom))) continue;
        let clash = false;
        for (let k = 0; k < 32 && !clash; k++) clash = over.has(x.rom + k);
        if (!clash) return x.number;
      }
      return null;
    }

    // ---- the pixel editor of one tile: 8 x 8 pixels of 4 bits (high nibble = left pixel), colour 0 = transparent
    const PX = 26;
    function painter(s, t, addr) {
      const v = V(), line = v.paintLine === null || v.paintLine === undefined ? lineOf(s, t) : v.paintLine;
      const pal = colours(v.area).slice(16 * line, 16 * line + 16);
      const bytes = Array.from({ length: 32 }, (_, i) => E_.get(E(), 'tile', E_.tileKey(addr + i)));
      const edited = bytes.some((_, i) => E_.isEdited(E(), 'tile', E_.tileKey(addr + i)));
      const px = (x, y) => { const b = bytes[4 * y + (x >> 1)]; return x & 1 ? b & 15 : b >> 4; };
      const put = nb => E_.setMany(E(), 'tile', nb.map((b, i) => [E_.tileKey(addr + i), b]));
      const cv = h('canvas', { id: 'tilePaintCv', class: 'pix', width: 8 * PX, height: 8 * PX, title: tx('left: paint · right: take the colour') });
      const g = cv.getContext('2d');
      function draw() {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const c = px(x, y);
          if (c) { g.fillStyle = 'rgb(' + pal[c].join(',') + ')'; g.fillRect(x * PX, y * PX, PX, PX); }
          else { g.fillStyle = '#1b2624'; g.fillRect(x * PX, y * PX, PX, PX); g.fillStyle = '#26332f'; g.fillRect(x * PX, y * PX, PX / 2, PX / 2); g.fillRect(x * PX + PX / 2, y * PX + PX / 2, PX / 2, PX / 2); }
        }
        g.strokeStyle = 'rgba(255,255,255,0.12)';
        for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * PX + 0.5, 0); g.lineTo(i * PX + 0.5, 8 * PX); g.moveTo(0, i * PX + 0.5); g.lineTo(8 * PX, i * PX + 0.5); g.stroke(); }
      }
      draw();
      let down = false;
      const at = ev => { const r = cv.getBoundingClientRect(); return [Math.floor((ev.clientX - r.left) * 8 / r.width), Math.floor((ev.clientY - r.top) * 8 / r.height)]; };
      const paint = ev => {
        const [x, y] = at(ev);
        if (x < 0 || y < 0 || x > 7 || y > 7) return;
        const i = 4 * y + (x >> 1), c = v.colour & 15;
        bytes[i] = x & 1 ? (bytes[i] & 0xF0) | c : (bytes[i] & 0x0F) | c << 4;
        draw();
      };
      const commit = () => { if (!down) return; down = false; E_.setMany(E(), 'tile', bytes.map((b, i) => [E_.tileKey(addr + i), b])); };
      cv.oncontextmenu = ev => ev.preventDefault();
      cv.onmousedown = ev => {
        ev.preventDefault();
        if (ev.button === 2) { const [x, y] = at(ev); v.colour = px(x, y); TABS.tiles.render(); return; }
        down = true; paint(ev);
      };
      cv.onmousemove = ev => { if (down) paint(ev); };
      cv.onmouseup = commit; cv.onmouseleave = commit;
      const swatch = i => h('span', { class: 'sw' + (i === v.colour ? ' on' : ''), id: 'tileColour' + i, title: tx('colour') + ' ' + i + (i ? '' : ' (' + tx('transparent') + ')'),
        style: i ? 'background:rgb(' + pal[i].join(',') + ')' : '', onclick: () => { v.colour = i; TABS.tiles.render(); } }, i ? '' : '×');
      return h('div', { id: 'tilePainter' }, h('h4', null, tx('Paint the tile')),
        h('div', { class: 'tools' }, tx('palette line'), h('select', { id: 'tilePaintLine', onchange: e => { v.paintLine = e.target.value === '' ? null : +e.target.value; TABS.tiles.render(); } },
          h('option', { value: '', selected: v.paintLine === null || v.paintLine === undefined }, tx('as used') + ' (' + lineOf(s, t) + ')'), [0, 1, 2, 3].map(l => h('option', { value: l, selected: v.paintLine === l }, String(l))))),
        h('div', { class: 'paintSwatches' }, Array.from({ length: 16 }, (_, i) => swatch(i))), cv,
        h('div', { class: 'tools' },
          h('button', { class: 'small', id: 'tileCopy', onclick: () => { v.clip = { kind: 'tile', bytes: bytes.slice(), from: t }; status(tx('tile') + ' ' + t + ' ' + tx('copied')); TABS.tiles.render(); } }, tx('copy')),
          v.clip && v.clip.kind === 'tile' ? h('button', { class: 'small', id: 'tilePaste', onclick: () => put(v.clip.bytes) }, tx('paste tile') + ' ' + v.clip.from) : '',
          h('button', { class: 'small', id: 'tileMirrorH', title: tx('mirror left / right'), onclick: () => put(transform(bytes, (x, y) => [7 - x, y])) }, '⇋'),
          h('button', { class: 'small', id: 'tileMirrorV', title: tx('mirror up / down'), onclick: () => put(transform(bytes, (x, y) => [x, 7 - y])) }, '⇅'),
          h('button', { class: 'small', id: 'tileRotate', title: tx('rotate a quarter turn'), onclick: () => put(transform(bytes, (x, y) => [y, 7 - x])) }, '⟳'),
          h('button', { class: 'small', id: 'tileFree', title: tx('the next tile of this set that no block uses and no other data shares'), onclick: () => { const f = nextFreeTile(s, t); if (f === null) status(tx('no unused tile in this set'), 'bad'); else { v.tile = f; TABS.tiles.render(); } } }, tx('next unused tile'))),
        h('div', { class: 'tools' }, edited ? h('button', { class: 'small', id: 'tileRevert', onclick: () => E_.setMany(E(), 'tile', bytes.map((_, i) => [E_.tileKey(addr + i), E().rom[addr + i]])) }, tx('revert the tile')) : '',
          h('span', { class: 'hint' }, tx('The palette line only changes how you see the tile: the pixels are colour numbers 0-15, each block picks its own line.'))));
    }

    // ---- the raw ROM view (any address as 4-bit tiles)
    function knownPalettes() {
      const out = [[null, tx('grey')]], seen = new Set();
      for (const a of E().maps.areas) if (!seen.has(a.palette)) { seen.add(a.palette); out.push([a.palette, tx('area') + ' ' + a.id + ' ' + maps.areaName(a.id)]); }
      for (let l = 1; l < 4; l++) out.push([M.GLOBAL_PALETTE + 32 * (l - 1), tx('map line') + ' ' + l]);
      return out;
    }
    function renderRom(el) {
      const v = V();
      const go = a => { v.addr = Math.max(0, Math.min(st.rom.length - 32, a)); TABS.tiles.render(); };
      const hexField = (id, value, onset, title) => {
        const i = h('input', { type: 'text', id, class: 'mono', style: 'width:7em', value, title });
        i.onchange = () => { const m = /^\$?([0-9a-f]{0,6})$/i.exec(i.value.trim()); if (!m) { status(tx('enter a hex number'), 'bad'); return; } onset(m[1] ? parseInt(m[1], 16) : null); };
        return i;
      };
      const numSel = (id, list, val, onset) => h('select', { id, onchange: e => { onset(+e.target.value); TABS.tiles.render(); } }, list.map(x => h('option', { value: x, selected: x === val }, x)));
      const page = 32 * v.cols * v.rows, pals = knownPalettes();
      el.append(h('div', { class: 'hint' }, tx('Raw view of your ROM as uncompressed 4-bit tiles (32 bytes each). Compressed graphics show as noise: their format is not decoded yet.')),
        h('div', { class: 'tools' }, tx('address'), hexField('tileAddr', hex(v.addr, 6), a => go(a || 0)),
          h('button', { class: 'small', id: 'tilePrev', onclick: () => go(v.addr - page) }, '← ' + tx('page')), h('button', { class: 'small', id: 'tileNext', onclick: () => go(v.addr + page) }, tx('page') + ' →'),
          h('button', { class: 'small', onclick: () => go(v.addr - 2) }, '−2'), h('button', { class: 'small', onclick: () => go(v.addr + 2) }, '+2'),
          tx('columns'), numSel('tileCols', [8, 16, 24, 32, 40], v.cols, x => { v.cols = x; }),
          tx('sprite block'), numSel('tileBw', [1, 2, 3, 4], v.bw, x => { v.bw = x; }), '×', numSel('tileBh', [1, 2, 3, 4], v.bh, x => { v.bh = x; }),
          tx('zoom'), numSel('tileZoom', [1, 2, 3, 4, 6], v.scale, x => { v.scale = x; })),
        h('div', { class: 'tools' }, tx('palette'), h('select', { id: 'tilePalPick', onchange: e => { v.pal = e.target.value === '' ? null : +e.target.value; TABS.tiles.render(); } },
          pals.map(([a, l]) => h('option', { value: a === null ? '' : a, selected: a === v.pal }, l + (a === null ? '' : ' · $' + hex(a, 6)))), pals.some(([a]) => a === v.pal) ? '' : h('option', { value: v.pal, selected: true }, '$' + hex(v.pal, 6))),
          tx('palette address'), hexField('tilePal', v.pal === null ? '' : hex(v.pal, 6), a => { v.pal = a === null ? null : Math.min(st.rom.length - 32, a); TABS.tiles.render(); }, tx('16 colour words in the ROM; empty = grey'))));
      const pal = v.pal === null ? G.GREY : G.romPalette(st.rom, v.pal);
      el.append(h('div', { class: 'swatches' }, pal.map(c => h('span', { style: 'background:rgb(' + c.join(',') + ')' }))));
      const cv = h('canvas', { id: 'tileCv', class: 'pix' });
      G.drawTiles(cv, st.rom, v.addr, v.cols, v.rows, pal, v.bw, v.bh);
      cv.style.width = cv.width * v.scale + 'px';
      cv.onmousemove = ev => {
        const r = cv.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left) / (8 * v.scale)), y = Math.floor((ev.clientY - r.top) / (8 * v.scale));
        const bcols = Math.max(1, Math.floor(v.cols / v.bw)), t = (Math.floor(y / v.bh) * bcols + Math.floor(x / v.bw)) * v.bw * v.bh + (x % v.bw) * v.bh + y % v.bh;
        status('tile $' + hex(v.addr + 32 * t, 6));
      };
      el.append(cv);
    }

    function list() {
      const el = $('l-tiles'), v = V(), sets = tilesets();
      el.textContent = '';
      const rows = sets.map(s => ({ key: s.index, cells: [String(s.index + 1), s.areas.length > 3 ? s.areas[0] + '–' + s.areas[s.areas.length - 1] + ' (' + s.areas.length + ')' : s.areas.join(', '), maps.areaName(s.areas[0]), String(s.tiles.length), String(s.nBlocks)] }));
      el.append(h('div', { class: 'filters' }, h('button', { id: 'tileModeSet', class: 'small' + (v.mode === 'set' ? ' on' : ''), onclick: () => { v.mode = 'set'; TABS.tiles.render(); } }, tx('Tilesets')),
        h('button', { id: 'tileModeRom', class: 'small' + (v.mode === 'rom' ? ' on' : ''), onclick: () => { v.mode = 'rom'; TABS.tiles.render(); } }, tx('ROM (raw)'))),
        listTable([['#', 'mono'], [tx('areas'), 'mono'], [tx('name')], [tx('tiles'), 'mono'], [tx('blocks'), 'mono']], rows, v.mode === 'set' ? v.set : null, i => openSet(i), 'tilesetTable'));
    }

    TABS.tiles = {
      render() {
        const el = $('d-tiles'), v = V();
        el.textContent = '';
        list();
        el.append(h('h3', null, v.mode === 'set' ? tx('Tilesets of the maps') : tx('ROM as tiles')),
          v.mode === 'set' ? h('div', { class: 'hint' }, tx('Areas that load the same tiles and block definitions share a tileset. A block is 4 × 4 tiles; each of its 16 entries picks a tile, a palette line, flips and whether it is drawn in front. Click a tile to paint its pixels, a block to change its entries.')) : '');
        if (v.mode === 'set') renderSet(el); else renderRom(el);
      },
    };
    return { openBlock, tilesets, usage };
  }
  root.SRTilesTab = { init };
})(window);
