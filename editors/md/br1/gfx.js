// Drawing helpers of the editor UI: CRAM colours, graphics pieces (pictures, icons, party and creature sheets) to
// canvases, PNG export, and the top-down map view (walls on cell edges, events, regions). Uses BRD (data.js).
(function (root) {
  'use strict';
  const D = root.BRD;

  // CRAM word (----BBB-GGG-RRR-) -> [r, g, b]
  function rgb(w) { const s = v => Math.round(v * 255 / 7); return [s((w >> 1) & 7), s((w >> 5) & 7), s((w >> 9) & 7)]; }
  function css(w) { const c = rgb(w); return 'rgb(' + c.join(',') + ')'; }
  const GREY = Array.from({ length: 16 }, (_, i) => { const v = Math.round(i * 7 / 15); return v << 1 | v << 5 | v << 9; });

  // ------------------------------------------------------------------------------------------ pieces
  let cache = new Map(), cacheRom = null;
  function piece(rom, addr) {
    if (cacheRom !== rom) { cache = new Map(); cacheRom = rom; }
    if (!cache.has(addr)) {
      let p;
      try { p = D.readPiece(rom, addr); } catch (e) { p = { error: e.message, tiles: 0, map: [], pals: {}, tiledata: new Uint8Array(0) }; }
      cache.set(addr, p);
    }
    return cache.get(addr);
  }

  // Frame layout of an entry: { w, h (tiles), frames, note }
  function layout(P, cat, idx, p, custom) {
    const e = P.gfx[cat][idx], n = p.map.length;
    if (cat === 'pictures') return { w: 11, h: 11, frames: Math.max(1, Math.floor(n / 121)) };
    if (cat === 'scenes') return { w: 36, h: 15, frames: Math.max(1, Math.floor(n / 540)) };
    if (cat === 'overland') return { w: 64, h: 64, frames: 1 };
    if (cat === 'party') return { w: 3, h: 3, frames: Math.max(1, Math.floor(n / 9)) };
    if (cat === 'creatures') {
      const per = e.raw[5] / 2;
      if (per === 9) return { w: 3, h: 3, frames: Math.floor(n / 9) };
      const m = P.monsters.ids.indexOf(e.raw[4]);
      const wide = m >= 0 ? P.monsters.recs[m][35] === 3 : e.raw[6] === 2;
      return { w: wide ? 6 : 3, h: wide ? 3 : 6, frames: Math.floor(n / per), note: (wide ? 'wide' : 'tall') + (m >= 0 ? ' (size type of the monster record)' : ' (guessed)') };
    }
    // piece table ($F14F2): art layouts from the code (BRD.pieceTable); icons: no frame size stored, 3x3 when the map
    // divides, else one frame (the width can be changed in the view)
    if (!n) return { w: 0, h: 0, frames: 0, note: 'palette only' };
    if (custom && custom.w > 0) { const per = custom.w * custom.h; return { w: custom.w, h: custom.h, frames: Math.max(1, Math.floor(n / per)), note: 'layout chosen by you' }; }
    const k = P.pieces && P.pieces[idx] ? P.pieces[idx].kind : 'icon';
    if (k === 'wall_ns' || k === 'wall_we') {   // tiles placed like the cell template $D2A2 places them
      const cells = P.wallShapes[k === 'wall_ns' ? 'ns' : 'we'];
      return { w: Math.max(...cells.map(c => c[0])) + 1, h: Math.max(...cells.map(c => c[1])) + 1, frames: Math.floor(n / cells.length), cells, note: 'shape of the cell template $D2A2' };
    }
    if (k === 'floor' || k === 'battle_a' || k === 'battle_b') return { w: 3, h: 3, frames: Math.floor(n / 9), note: k === 'floor' ? 'floor frames 0 / 1' : 'battlefield frames (code $15436)' };
    if (n % 9 === 0) return { w: 3, h: 3, frames: n / 9, note: 'layout guessed' };
    const w = n % 8 === 0 ? 8 : n % 6 === 0 ? 6 : 4;
    return { w, h: Math.ceil(n / w), frames: 1, note: 'layout unknown (shown as one block)' };
  }

  // Four palette lines (arrays of 16 CRAM words) for a piece. extra: palette used for lines the piece does not carry
  // besides the system palette (lines 0/1); null = grey.
  function palettes(P, p, mode, extra) {
    const out = [];
    for (let l = 0; l < 4; l++) {
      if (mode === 'grey') { out.push(GREY); continue; }
      if (p.pals[l]) out.push(p.pals[l]);
      else if (l < 2) out.push(P.syspal.slice(l * 16, l * 16 + 16));
      else out.push(extra || GREY);
    }
    return out;
  }

  // One frame -> canvas (1 px per pixel). Colour 0 transparent.
  function frameCanvas(p, lay, f, pals, cvs) {
    const W = lay.w * 8, H = lay.h * 8;
    const c = cvs || document.createElement('canvas');
    c.width = Math.max(1, W); c.height = Math.max(1, H);
    if (!W || !H) return c;
    const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    const per = lay.cells ? lay.cells.length : lay.w * lay.h, base = f * per, td = p.tiledata;
    for (let k = 0; k < per; k++) {
      const w = p.map[base + k];
      if (w === undefined) continue;
      const t = w & 0x7FF, hf = w & 0x800, vf = w & 0x1000, pal = pals[(w >> 13) & 3];
      if (t >= p.tiles) continue;
      const tx0 = (lay.cells ? lay.cells[k][0] : k % lay.w) * 8, ty0 = (lay.cells ? lay.cells[k][1] : Math.floor(k / lay.w)) * 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = td[t * 32 + y * 4 + (x >> 1)], v = x & 1 ? b & 15 : b >> 4;
        if (!v) continue;
        const px = tx0 + (hf ? 7 - x : x), py = ty0 + (vf ? 7 - y : y), o = (py * W + px) * 4, col = rgb(pal[v]);
        d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // ------------------------------------------------------------------------------------------ map view
  const WALL_COLORS = ['#000', '#e6e6e6', '#ff5050', '#50c8ff', '#ffd23c', '#5adc5a', '#ff8cdc', '#ff9a3c', '#a08cff',
    '#3cdcb4', '#c8a064', '#ff3ca0', '#a0ff3c', '#6478ff', '#b4b4b4', '#ffe6a0'];
  const MARGIN = 18;
  // o: { map[1024], cs, door[16], events, regions[], sel {x,y}, hover {x,y}, tested Set(event ids), coords }
  function drawMap(cvs, o) {
    const cs = o.cs, M = o.coords ? MARGIN : 2, S = 16 * cs;
    cvs.width = S + M + 2; cvs.height = S + M + 2;
    const g = cvs.getContext('2d');
    g.fillStyle = '#10111a'; g.fillRect(0, 0, cvs.width, cvs.height);
    g.save(); g.translate(M, M);
    g.fillStyle = '#181b2a'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#2a2e48'; g.lineWidth = 1;
    for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * cs + .5, 0); g.lineTo(i * cs + .5, S); g.moveTo(0, i * cs + .5); g.lineTo(S, i * cs + .5); g.stroke(); }
    if (o.coords) {
      g.fillStyle = '#889'; g.font = '10px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 16; i++) { g.fillText(String(i), i * cs + cs / 2, -M / 2); g.fillText(String(i), -M / 2, i * cs + cs / 2); }
    }
    if (o.hover) { g.fillStyle = 'rgba(120,140,255,.15)'; g.fillRect(o.hover.x * cs, o.hover.y * cs, cs, cs); }
    // regions (NEWREGION rectangles, inclusive cells)
    if (o.regions) o.regions.forEach((r, i) => {
      const [a, b, x1, y1, x2, y2] = r.args;
      const xa = Math.min(x1, x2), ya = Math.min(y1, y2), xb = Math.max(x1, x2), yb = Math.max(y1, y2);
      g.strokeStyle = 'rgba(255,80,220,.85)'; g.setLineDash([5, 3]); g.lineWidth = 1.5;
      g.strokeRect(xa * cs + 3 + i % 3, ya * cs + 3 + i % 3, (xb - xa + 1) * cs - 6 - 2 * (i % 3), (yb - ya + 1) * cs - 6 - 2 * (i % 3));
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,80,220,.9)'; g.font = '9px monospace'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText('R' + a + ',' + b, xa * cs + 5, ya * cs + 5 + 9 * (i % 3));
    });
    // walls: each cell draws its own four walls slightly inside the cell, so a wall stored in only one of the two cells
    // that share an edge is visible as a single line
    const ins = Math.max(2, Math.round(cs * 0.1)), lw = Math.max(2, Math.round(cs / 11));
    g.lineWidth = lw; g.lineCap = 'butt';
    const m = o.map, door = o.door || [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = y * 16 + x, x0 = x * cs, y0 = y * cs, x1 = x0 + cs, y1 = y0 + cs;
      const sides = [[m[c] >> 4, x0 + ins, y0 + ins, x1 - ins, y0 + ins], [m[c] & 15, x1 - ins, y0 + ins, x1 - ins, y1 - ins],
        [m[256 + c] >> 4, x0 + ins, y1 - ins, x1 - ins, y1 - ins], [m[256 + c] & 15, x0 + ins, y0 + ins, x0 + ins, y1 - ins]];
      for (const [t, ax, ay, bx, by] of sides) {
        if (!t) continue;
        const dc = door[t];
        g.strokeStyle = WALL_COLORS[t];
        g.setLineDash(dc === 2 ? [Math.max(3, cs / 6), Math.max(3, cs / 8)] : dc === 0xFF ? [1, 3] : []);
        g.globalAlpha = dc === 0xFF ? 0.6 : 1;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      }
    }
    g.setLineDash([]); g.globalAlpha = 1;
    if (o.events) {
      g.font = 'bold ' + Math.max(9, Math.round(cs / 3.2)) + 'px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let c = 0; c < 256; c++) {
        const ev = m[512 + c];
        if (!ev) continue;
        g.fillStyle = o.tested && o.tested.has(ev) ? '#ffd23c' : '#9aa0c0';
        g.fillText(String(ev), (c % 16) * cs + cs / 2, Math.floor(c / 16) * cs + cs / 2);
      }
    }
    if (o.sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(o.sel.x * cs + 1, o.sel.y * cs + 1, cs - 2, cs - 2); }
    g.restore();
    return { margin: M };
  }
  function cellAt(cvs, o, ev) {
    const r = cvs.getBoundingClientRect(), M = o.coords ? MARGIN : 2;
    const sx = cvs.width / r.width, sy = cvs.height / r.height;
    const x = Math.floor(((ev.clientX - r.left) * sx - M) / o.cs), y = Math.floor(((ev.clientY - r.top) * sy - M) / o.cs);
    return x >= 0 && x < 16 && y >= 0 && y < 16 ? { x, y } : null;
  }

  root.BRG = { rgb, css, GREY, piece, layout, palettes, frameCanvas, WALL_COLORS, drawMap, cellAt };
})(typeof self !== 'undefined' ? self : this);
