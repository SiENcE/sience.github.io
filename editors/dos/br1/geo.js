// 3-D maps (BRGEO): port of tools/geo.py (format: docs/formats/MAPS.md). GEO<n> maps, WALLDEF<n> wall sets, the 3-D
// view (walls from 8X8D<n> tiles over a BACK<n> backdrop) and editing / drawing / validation helpers for the editor.
// Facing is the engine's direction 0 N, 2 E, 4 S, 6 W; side index = facing / 2 (walls/barriers arrays are [N, E, S, W]).
(function (root) {
  'use strict';
  const MAP_W = 16, MAP_H = 16, GEO_SIZE = 2 + 4 * MAP_W * MAP_H, GEO_HEADER = 0x1101;
  const SLICE_SIZE = 156, TYPES_PER_BANK = 5, BANK_SIZE = TYPES_PER_BANK * SLICE_SIZE, WALLDEF_SIZE = 3 * BANK_SIZE;
  const NORTH = 0, EAST = 2, SOUTH = 4, WEST = 6, FACINGS = [NORTH, EAST, SOUTH, WEST];
  const DIR_STEP_X = [0, 1, 1, 1, 0, -1, -1, -1, 0], DIR_STEP_Y = [-1, -1, 0, 1, 1, 1, 0, -1, 0];
  const SIDES = ['n', 'e', 's', 'w'];
  const UNWRAPPED_MAP_SCRIPT = 80;
  const VIEW_W = 88, VIEW_H = 88, VIEW_CELLS = 11, KEY_COLOR = 13;
  // GDConsts.viewWallSlots (gdconsts.pas:415-421)
  const VIEW_SLOTS = [
    ['far front (2 ahead)', 0, 1, 2, 5, 4], ['far left side (2 ahead)', 2, 1, 4, 4, 3], ['far right side (2 ahead)', 6, 1, 4, 6, 3],
    ['mid front (1 ahead)', 10, 3, 4, 4, 3], ['mid left side (1 ahead)', 22, 2, 8, 2, 1], ['mid right side (1 ahead)', 38, 2, 8, 7, 1],
    ['near front (own square)', 54, 7, 8, 2, 1], ['near left side (own square)', 110, 2, 11, 0, 0], ['near right side (own square)', 132, 2, 11, 9, 0],
    ['far edge (2 ahead, wall end)', 154, 1, 2, 5, 4],
  ].map(([name, start, cols, rows, xCol, yRow]) => ({ name, start, cols, rows, xCol, yRow }));
  // GEO map -> WALLDEF/8X8D/BACK record id, key 'dataSet:geoId' (LOAD FILES / LOAD PIECES pairs in ECL1..6)
  const GEO_WALLSET = { '1:16': 7, '2:32': 1, '2:35': 1, '3:48': 4, '3:49': 4, '3:50': 7, '3:51': 7, '3:52': 7,
    '4:65': 10, '4:66': 4, '4:67': 4, '5:81': 16, '5:82': 13, '6:96': 19, '6:97': 19, '6:98': 19, '6:99': 19 };
  const wallSetFor = (dataSet, geoId) => { const v = GEO_WALLSET[dataSet + ':' + geoId]; return v === undefined ? null : v; };

  const gfx = () => (typeof module !== 'undefined' && module.exports ? require('./gfx.js') : root.BRG);
  const isBytes = v => v instanceof Uint8Array || (typeof Buffer !== 'undefined' && v instanceof Buffer) || Array.isArray(v);

  // ------------------------------------------------------------------------------------------ GEO
  // bytes -> {header, cells[y][x] = {walls: [N,E,S,W] 0..15, barriers: [N,E,S,W] 0..3, event}}
  function parseGeo(b) {
    if (b.length !== GEO_SIZE) throw new Error('GEO record is ' + b.length + ' bytes, not ' + GEO_SIZE);
    const cells = [];
    for (let y = 0; y < MAP_H; y++) {
      const row = [];
      for (let x = 0; x < MAP_W; x++) {
        const i = 2 + y * MAP_W + x, ne = b[i], sw = b[i + 256], ev = b[i + 512], br = b[i + 768];
        row.push({ walls: [ne >> 4, ne & 15, sw >> 4, sw & 15], barriers: [br & 3, (br >> 2) & 3, (br >> 4) & 3, br >> 6], event: ev });
      }
      cells.push(row);
    }
    return { header: b[0] | (b[1] << 8), cells };
  }
  function encodeGeo(g) {
    const out = new Uint8Array(GEO_SIZE);
    out[0] = g.header & 255; out[1] = (g.header >> 8) & 255;
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const c = g.cells[y][x], [n, e, s, w] = c.walls, [bn, be, bs, bw] = c.barriers, i = 2 + y * MAP_W + x;
      out[i] = ((n & 15) << 4) | (e & 15); out[i + 256] = ((s & 15) << 4) | (w & 15);
      out[i + 512] = c.event & 255; out[i + 768] = (bn & 3) | ((be & 3) << 2) | ((bs & 3) << 4) | ((bw & 3) << 6);
    }
    return out;
  }
  const asGeo = g => (isBytes(g) ? parseGeo(g) : g);
  const cloneGeo = g => ({ header: g.header, cells: g.cells.map(r => r.map(c => ({ walls: c.walls.slice(), barriers: c.barriers.slice(), event: c.event }))) });
  const valid = (x, y) => x >= 0 && x < MAP_W && y >= 0 && y < MAP_H;

  // the engine's off-map rule: null in unwrapped scripts (script null or 80), else wrapped one step (geo.py _wrap;
  // like geo.py, script 0 is the default "some map script" and wraps)
  function wrap(x, y, script) {
    if (valid(x, y)) return [x, y];
    if (script === null || script === UNWRAPPED_MAP_SCRIPT) return null;
    if (x > MAP_W - 1) x = 0; else if (x < 0) x = MAP_W - 1;
    if (y > MAP_H - 1) y = 0; else if (y < 0) y = MAP_H - 1;
    return [x, y];
  }
  const scr = s => (s === undefined ? 0 : s);
  function wallType(g, x, y, facing, script) { const p = wrap(x, y, scr(script)); return p ? g.cells[p[1]][p[0]].walls[facing >> 1] : 0; }
  function barrierType(g, x, y, facing, script) {
    const p = wrap(x, y, scr(script)); if (!p) return 0;
    const c = g.cells[p[1]][p[0]];
    return c.walls[facing >> 1] === 0 ? 1 : c.barriers[facing >> 1];
  }
  function mapEvent(g, x, y, script) { const p = wrap(x, y, scr(script)); return p ? g.cells[p[1]][p[0]].event : 0; }
  const canStep = (g, x, y, facing, script) => barrierType(g, x, y, facing, script) === 1;
  // View3D.DrawAutoMap: {rows: 11x11 symbols (1 N, 2 E, 4 S, 8 W), partyCol, partyRow}
  function automapTiles(g, x, y, script) {
    const xlo = Math.min(Math.max(x - 5, 0), 5), ylo = Math.min(Math.max(y - 5, 0), 5), rows = [];
    for (let wy = 0; wy < 11; wy++) {
      const row = [];
      for (let wx = 0; wx < 11; wx++) {
        let s = 0;
        [[1, NORTH], [2, EAST], [4, SOUTH], [8, WEST]].forEach(([bit, f]) => { if (wallType(g, wx + xlo, wy + ylo, f, script) > 0) s |= bit; });
        row.push(s);
      }
      rows.push(row);
    }
    return { rows, partyCol: x - xlo, partyRow: y - ylo };
  }

  // ------------------------------------------------------------------------------------------ editing
  // the square across side `facing` ({x, y} or null off the map unless wrap)
  function neighbour(x, y, facing, wrapEdge) {
    let nx = x + DIR_STEP_X[facing], ny = y + DIR_STEP_Y[facing];
    if (!valid(nx, ny)) { if (!wrapEdge) return null; nx = (nx + MAP_W) % MAP_W; ny = (ny + MAP_H) % MAP_H; }
    return { x: nx, y: ny, facing: (facing + 4) % 8 };
  }
  // Set one side; opts.mirror: also the neighbour's opposite side (opts.wrap: across the map edge too).
  // barrier undefined keeps the side's barrier bits; wallType 0 with opts.clearBarrier (default true) zeroes them.
  // Returns the sides changed: [{x, y, facing}]. Mutates g (a parsed GEO).
  function setSide(g, x, y, facing, wallType_, barrier, opts) {
    opts = opts || {};
    if (!(wallType_ >= 0 && wallType_ <= 15)) throw new Error('wall type must be 0..15');
    if (barrier !== undefined && !(barrier >= 0 && barrier <= 3)) throw new Error('barrier must be 0..3');
    const changed = [], one = (cx, cy, f) => {
      const c = g.cells[cy][cx], s = f >> 1;
      c.walls[s] = wallType_;
      if (barrier !== undefined) c.barriers[s] = barrier;
      else if (wallType_ === 0 && opts.clearBarrier !== false) c.barriers[s] = 0;
      changed.push({ x: cx, y: cy, facing: f });
    };
    one(x, y, facing);
    if (opts.mirror) { const o = neighbour(x, y, facing, opts.wrap); if (o) one(o.x, o.y, o.facing); }
    return changed;
  }
  const setWall = (g, x, y, facing, wt, opts) => setSide(g, x, y, facing, wt, 0, opts);         // solid wall (barrier 0)
  const setDoor = (g, x, y, facing, wt, opts) => setSide(g, x, y, facing, wt, 1, opts);         // passable (barrier 1)
  const clearSide = (g, x, y, facing, opts) => setSide(g, x, y, facing, 0, 0, opts);
  function setBarrier(g, x, y, facing, barrier, opts) {
    const changed = [{ x, y, facing }]; g.cells[y][x].barriers[facing >> 1] = barrier & 3;
    if (opts && opts.mirror) { const o = neighbour(x, y, facing, opts.wrap); if (o) { g.cells[o.y][o.x].barriers[o.facing >> 1] = barrier & 3; changed.push(o); } }
    return changed;
  }
  function setEvent(g, x, y, ev) { if (!(ev >= 0 && ev <= 255)) throw new Error('event must be 0..255'); g.cells[y][x].event = ev; }

  // ------------------------------------------------------------------------------------------ WALLDEF
  // bytes -> {banks, types: [15 x {slots: [10 x [rows][cols] tile numbers]}]}
  function parseWalldef(b) {
    if (b.length % BANK_SIZE) throw new Error('WALLDEF record is ' + b.length + ' bytes, not a multiple of ' + BANK_SIZE);
    const types = [];
    for (let t = 0; t < b.length / SLICE_SIZE; t++) {
      const o = t * SLICE_SIZE;
      types.push({ slots: VIEW_SLOTS.map(s => { const rows = []; for (let r = 0; r < s.rows; r++) rows.push(Array.prototype.slice.call(b, o + s.start + r * s.cols, o + s.start + (r + 1) * s.cols)); return rows; }) });
    }
    return { banks: b.length / BANK_SIZE, types };
  }
  function encodeWalldef(wd) {
    const out = new Uint8Array(wd.types.length * SLICE_SIZE);
    wd.types.forEach((t, ti) => VIEW_SLOTS.forEach((s, k) => { for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) out[ti * SLICE_SIZE + s.start + r * s.cols + c] = t.slots[k][r][c]; }));
    return out;
  }
  const asWalldef = w => (isBytes(w) ? parseWalldef(w) : w);
  const wallSlice = (wd, wt, slot) => wd.types[wt - 1].slots[slot];
  const typeIsEmpty = (wd, wt) => !wd.types[wt - 1].slots.some(s => s.some(r => r.some(v => v)));

  // ------------------------------------------------------------------------------------------ 3-D view
  // View3D.Display3DMapView (view3d.pas:276-463), walls only: DrawWallSlice calls [viewCol, viewRow, wallType, slot]
  function viewDrawList(g, wd, x, y, facing, script) {
    const calls = [], draw = (cx, cy, wt, slot) => calls.push([cx, cy, wt, slot]);
    const xc = VIEW_SLOTS.map(s => s.xCol), yr = VIEW_SLOTS.map(s => s.yRow);
    const fl = (facing + 6) % 8, fb = (facing + 4) % 8, fr = (facing + 2) % 8, sx = DIR_STEP_X, sy = DIR_STEP_Y;
    const W = (a, b, f) => wallType(g, a, b, f, script);
    let cx = x + 2 * sx[facing], cy = y + 2 * sy[facing];
    for (const dist of [2, 1, 0]) {
      if (dist === 2) {
        for (const [along, other, sgn] of [[fl, fr, -1], [fr, fl, 1]]) {
          let wx = cx, wy = cy, sym = 0, prev = 0;
          for (let side = 0; side < 4; side++) {
            const front = W(wx, wy, facing);
            if (!valid(wx, wy) && W(wx, wy, other) === 0) prev = 0;
            if (front !== 0) {
              if (prev > 0) draw(xc[9] + sym - sgn, yr[9], prev, 9);
              prev = front;
              draw(xc[0] + sym, yr[0], front, 0);
            } else {
              if (prev > 0 && W(wx - sx[along], wy - sy[along], along) !== 0) draw(xc[9] + sym - sgn, yr[9], prev, 9);
              prev = 0;
            }
            sym += 2 * sgn; wx += sx[along]; wy += sy[along];
          }
        }
        for (const [along, slot, sgn] of [[fl, 1, -1], [fr, 2, 1]]) {
          let wx = cx, wy = cy, sym = 0;
          for (let side = 0; side < 3; side++) {
            const ws = W(wx, wy, along);
            if (ws !== 0) draw(xc[slot] + sym + (side === 0 ? 0 : sgn), yr[slot], ws, slot);
            sym += 2 * sgn; wx += sx[along]; wy += sy[along];
          }
        }
      } else {
        // dist 1: front slot 3 + sides 4/5 of 3 squares each way; dist 0: front slot 6 + sides 7/8 of 2 squares each way
        const [mul, fslot, sides] = dist === 1 ? [2, 3, 3] : [1, 6, 2];
        const spec = dist === 1 ? [[fl, fl, fr, 4, -6, 3], [fr, fr, fl, 5, 6, -3]] : [[fl, fl, fr, 7, -7, 7], [fr, fr, fl, 8, 7, -7]];
        for (const [startDir, sideDir, walk, slot, sym0, dsym] of spec) {
          let wx = cx + mul * sx[startDir], wy = cy + mul * sy[startDir], sym = sym0;
          for (let side = 0; side < sides; side++) {
            const front = W(wx, wy, facing);
            if (front !== 0) draw(xc[fslot] + sym, yr[fslot], front, fslot);
            const ws = W(wx, wy, sideDir);
            if (ws !== 0) draw(xc[slot] + sym, yr[slot], ws, slot);
            sym += dsym; wx += sx[walk]; wy += sy[walk];
          }
        }
      }
      cx += sx[fb]; cy += sy[fb];
    }
    return calls;
  }
  // 11x11 [row][col] tile numbers the walls leave (0 = backdrop shows); layers = every tile drawn per cell, in order
  function viewTiles(g, wd, x, y, facing, script) {
    const grid = [], layers = [];
    for (let r = 0; r < 11; r++) { grid.push(new Array(11).fill(0)); layers.push(Array.from({ length: 11 }, () => [])); }
    for (const [vx, vy, wt, slot] of viewDrawList(g, wd, x, y, facing, script)) {
      if (wt - 1 >= wd.types.length) continue;
      wallSlice(wd, wt, slot).forEach((line, r) => line.forEach((t, c) => {
        const col = vx + c, row = vy + r;
        if (row >= 0 && row <= 10 && col >= 0 && col <= 10 && t > 0) { grid[row][col] = t; layers[row][col].push(t); }
      }));
    }
    return { grid, layers };
  }
  // DrawBackdrop: BACK<n> record under the walls (bit 7 set: the wall-set id, else id + 128)
  const backdropRecord = (wallsetId, event) => (event & 0x80 ? wallsetId : wallsetId + 0x80);

  const asPic = p => (p == null ? null : isBytes(p) ? gfx().decodePic(p instanceof Uint8Array ? p : Uint8Array.from(p)) : p);
  // The game's 88x88 3-D view at (x, y, facing), as geo.py render_view_png.
  //   geo: GEO bytes or parsed; walldef: WALLDEF bytes or parsed; tiles: 8X8D<n> record (bytes or BRG.decodePic);
  //   backs: [BACK record <id> (event bit 7 set), BACK record <id + 128> (bit 7 clear)] (bytes / decoded / null), or one
  //   record to use regardless; opts.auto: 8X8D1 #202 (sets palette 16..31, used by some wall tiles); opts.script.
  // -> {w: 88, h: 88, pixels: Uint8Array palette indices, palette: 256 x [r,g,b] 6-bit, rgba: Uint8ClampedArray,
  //     backIndex: 0 / 1 (which of backs was drawn), drawList}
  function renderView(geo, x, y, facing, walldef, tiles, backs, opts) {
    opts = opts || {};
    const G = gfx(), g = asGeo(geo), wd = asWalldef(walldef), tp = asPic(tiles), auto = asPic(opts.auto);
    const ev = mapEvent(g, x, y, opts.script), backIndex = ev & 0x80 ? 0 : 1;
    const back = asPic(Array.isArray(backs) && !(backs.length && typeof backs[0] === 'number') ? backs[backIndex] : backs);
    const pixels = new Uint8Array(VIEW_W * VIEW_H);
    if (back) pixels.set(back.frames[0].subarray(0, VIEW_W * VIEW_H));
    const drawList = viewDrawList(g, wd, x, y, facing, opts.script), tw = tp.width * 8, th = tp.height;
    for (const [vx, vy, wt, slot] of drawList) {
      wallSlice(wd, wt, slot).forEach((line, r) => line.forEach((t, c) => {
        const col = vx + c, row = vy + r;
        if (!(row >= 0 && row <= 10 && col >= 0 && col <= 10 && t > 0)) return;
        const fr = tp.frames[t];
        for (let py = 0; py < 8 && py < th; py++) for (let px = 0; px < 8 && px < tw; px++) {
          const v = fr[py * tw + px];
          if (v !== KEY_COLOR) pixels[(row * 8 + py) * VIEW_W + col * 8 + px] = v;
        }
      }));
    }
    const palette = G.displayPalette(back || { palette: null }, [auto, tp].filter(Boolean));
    const pal8 = G.toRgb8(palette), rgba = new Uint8ClampedArray(VIEW_W * VIEW_H * 4);
    for (let i = 0; i < pixels.length; i++) { const c = pal8[pixels[i]]; rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; }
    return { w: VIEW_W, h: VIEW_H, pixels, palette, rgba, backIndex, drawList };
  }

  // ------------------------------------------------------------------------------------------ top-down map
  // Drawing model for a canvas, in square units (x right, y down, north up), as geo.py render_map_png: each wall is a
  // segment just inside its own square (inset, default 0.06), so one-way walls show.
  // -> {w: 16, h: 16, cells: [{x, y, event, eventId (event & 63), label (hex or ''), sky (bit 7 clear), variant (bit 6)}],
  //     segments: [{x, y, facing, side, wallType, barrier, kind: 'solid' | 'door' | 'barrier', oneWay, x1, y1, x2, y2}]}
  function mapDrawing(geo, opts) {
    opts = opts || {};
    const g = asGeo(geo), k = opts.inset === undefined ? 0.06 : opts.inset, cells = [], segments = [];
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const c = g.cells[y][x], ev = c.event;
      cells.push({ x, y, event: ev, eventId: ev & 63, label: ev & 0x7f ? ev.toString(16).toUpperCase().padStart(2, '0') : '', sky: !(ev & 0x80), variant: !!(ev & 0x40) });
      for (let s = 0; s < 4; s++) {
        const wt = c.walls[s]; if (!wt) continue;
        const b = c.barriers[s], o = neighbour(x, y, 2 * s, false);
        const [x1, y1, x2, y2] = [[x + k, y + k, x + 1 - k, y + k], [x + 1 - k, y + k, x + 1 - k, y + 1 - k], [x + k, y + 1 - k, x + 1 - k, y + 1 - k], [x + k, y + k, x + k, y + 1 - k]][s];
        segments.push({ x, y, facing: 2 * s, side: SIDES[s], wallType: wt, barrier: b, kind: b === 0 ? 'solid' : b === 1 ? 'door' : 'barrier',
          oneWay: !!o && g.cells[o.y][o.x].walls[(s + 2) % 4] === 0, x1, y1, x2, y2 });
      }
    }
    return { w: MAP_W, h: MAP_H, cells, segments };
  }

  // ------------------------------------------------------------------------------------------ validation
  // Problems for the builder: [{sev: 'error' | 'warn' | 'info', code, x, y, facing, msg}].
  // opts.walldef (bytes / parsed): wall types are checked against the map's wall set.
  //  error: record size, wall type beyond the wall set; warn: wall type with no tiles (invisible wall), one-way wall
  //  inside the map, barrier 2/3; info: header not 0x1101, one-way across the wrap-around edge, barrier bits on a side
  //  without wall (ignored by the engine), both sides walled with differing barrier.
  function validate(geoBytes, opts) {
    opts = opts || {};
    const out = [], add = (sev, code, x, y, facing, msg) => out.push({ sev, code, x, y, facing, msg });
    if (!geoBytes || geoBytes.length !== GEO_SIZE) { add('error', 'size', null, null, null, 'GEO record is ' + (geoBytes ? geoBytes.length : 0) + ' bytes, the engine stops on anything but ' + GEO_SIZE); return out; }
    const g = parseGeo(geoBytes), wd = opts.walldef ? asWalldef(opts.walldef) : null;
    if (g.header !== GEO_HEADER) add('info', 'header', null, null, null, 'header word is 0x' + g.header.toString(16) + ', every original map has 0x1101 (never read)');
    const where = (x, y, f) => '(' + x + ',' + y + ') ' + 'NESW'[f >> 1];
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const c = g.cells[y][x];
      for (let s = 0; s < 4; s++) {
        const f = 2 * s, wt = c.walls[s], b = c.barriers[s];
        const inside = valid(x + DIR_STEP_X[f], y + DIR_STEP_Y[f]), o = neighbour(x, y, f, true), oc = g.cells[o.y][o.x];
        const ow = oc.walls[(s + 2) % 4], ob = oc.barriers[(s + 2) % 4];
        if (!wt) { if (b) add('info', 'barrierNoWall', x, y, f, where(x, y, f) + ': barrier bits ' + b + ' on a side without wall (ignored)'); continue; }
        if (wd && wt > wd.types.length) add('error', 'wallType', x, y, f, where(x, y, f) + ': wall type ' + wt + ' but the wall set has ' + wd.types.length + ' types');
        else if (wd && typeIsEmpty(wd, wt)) add('warn', 'emptyType', x, y, f, where(x, y, f) + ': wall type ' + wt + ' has no tiles in the wall set (invisible wall)');
        if (b >= 2) add('warn', 'barrier', x, y, f, where(x, y, f) + ': barrier ' + b + ' (blocks like 0; used once in the original data)');
        if (!ow) add(inside ? 'warn' : 'info', inside ? 'oneWay' : 'oneWayEdge', x, y, f, where(x, y, f) + ': one-way wall, the square across has no wall' + (inside ? '' : ' (across the wrap-around edge)'));
        else if (ob !== b) add('info', 'barrierAsym', x, y, f, where(x, y, f) + ': barrier ' + b + ', the square across has ' + ob);
      }
    }
    return out;
  }

  const api = { MAP_W, MAP_H, GEO_SIZE, GEO_HEADER, SLICE_SIZE, TYPES_PER_BANK, BANK_SIZE, WALLDEF_SIZE, NORTH, EAST, SOUTH, WEST, FACINGS,
    DIR_STEP_X, DIR_STEP_Y, SIDES, UNWRAPPED_MAP_SCRIPT, VIEW_W, VIEW_H, VIEW_CELLS, VIEW_SLOTS, GEO_WALLSET, wallSetFor,
    parseGeo, encodeGeo, cloneGeo, wallType, barrierType, mapEvent, canStep, automapTiles,
    neighbour, setSide, setWall, setDoor, clearSide, setBarrier, setEvent,
    parseWalldef, encodeWalldef, wallSlice, typeIsEmpty, viewDrawList, viewTiles, backdropRecord, renderView, mapDrawing, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRGEO = api;
})(this);
