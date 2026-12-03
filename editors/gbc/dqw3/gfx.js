// Game Boy graphics for the DW3 editor: 2bpp tiles, the text font (01:5000, tile n = character code n),
// a text window renderer, and a bank survey for the ROM map. Port of tools/gbgfx.py where they overlap.
(function (root) {
  'use strict';
  const R = typeof require !== 'undefined' ? require('./rom.js') : root.DW3R;
  const T = typeof require !== 'undefined' ? require('./text.js') : root.DW3T;
  const FONT = R.off(0x01, 0x5000);
  const GREY = [[255, 255, 255], [170, 170, 170], [85, 85, 85], [0, 0, 0]];
  // the font is drawn with plane 0 set: paper = index 1, ink = index 3 -> white paper, black ink like the game window
  const WINDOW = [[248, 248, 248], [248, 248, 248], [120, 120, 120], [16, 16, 16]];

  // 8x8 tile at data[o..o+15] -> Uint8Array(64) of colour indices
  function tile(data, o) {
    const px = new Uint8Array(64);
    for (let y = 0; y < 8; y++) {
      const lo = data[o + 2 * y], hi = data[o + 2 * y + 1];
      for (let x = 0; x < 8; x++) px[y * 8 + x] = ((lo >> (7 - x)) & 1) | (((hi >> (7 - x)) & 1) << 1);
    }
    return px;
  }
  function putTile(img, W, tx, ty, px, pal) {
    for (let i = 0; i < 64; i++) {
      const p = ((ty + (i >> 3)) * W + tx + (i & 7)) * 4, c = pal[px[i]];
      img[p] = c[0]; img[p + 1] = c[1]; img[p + 2] = c[2]; img[p + 3] = 255;
    }
  }
  // RGBA pixels of `count` tiles from data[o], `cols` per row -> {w, h, data}
  function sheet(data, o, count, cols, pal) {
    pal = pal || GREY;
    const rows = Math.ceil(count / cols), w = cols * 8, h = rows * 8, img = new Uint8ClampedArray(w * h * 4);
    for (let t = 0; t < count; t++) {
      if (o + t * 16 + 16 > data.length) break;
      putTile(img, w, (t % cols) * 8, Math.floor(t / cols) * 8, tile(data, o + t * 16), pal);
    }
    return { w, h, data: img };
  }

  // Layout of a message as the window shows it: pages of lines of character codes.
  // [page] / [wait] end a page, \n a line; fixed records wrap every 18 tiles.
  // -> {pages: [[{codes:[], long:bool}]], ctl: count}
  function layout(rom, msgOffset, length, fixed) {
    const toks = T.tokens(rom, msgOffset, length);
    const pages = [[{ codes: [] }]];
    let cur = pages[0][0], ctl = 0;
    const newline = () => { cur = { codes: [] }; pages[pages.length - 1].push(cur); };
    for (const t of toks) {
      if (t.k === 'chr') {
        if (fixed && cur.codes.length === 18) newline();
        cur.codes.push(t.c);
      } else if (t.c === 0xF1) newline();
      else if (t.c === 0xFA || t.c === 0xF7 || t.c === 0xED || t.c === 0xF2) {
        if (cur.codes.length || pages[pages.length - 1].length > 1) { cur = { codes: [] }; pages.push([cur]); }
        ctl++;
      } else if (t.c !== T.END) { cur.codes.push(-t.c); ctl++; }
    }
    for (const p of pages) for (const L of p) L.long = L.codes.filter(c => c >= 0).length > 19;
    while (pages.length > 1 && pages[pages.length - 1].length === 1 && !pages[pages.length - 1][0].codes.length) pages.pop();
    return { pages, ctl };
  }
  // Render a laid-out message into RGBA: each page as a game window (inner width 18 tiles + frame),
  // control codes as small orange marks. -> {w, h, data}
  function renderWindow(rom, lay) {
    const INNER = 18, lines = lay.pages.reduce((n, p) => n + Math.max(2, p.length), 0);
    const w = (INNER + 2) * 8 + 8;   // a little extra for long lines
    const h = lay.pages.reduce((n, p) => n + (Math.max(2, p.length) * 16 + 16) + 4, 0);
    const img = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < img.length; i += 4) { img[i] = 16; img[i + 1] = 17; img[i + 2] = 26; img[i + 3] = 255; }
    const fill = (x0, y0, ww, hh, c) => {
      for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + ww; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const p = (y * w + x) * 4; img[p] = c[0]; img[p + 1] = c[1]; img[p + 2] = c[2]; img[p + 3] = 255;
      }
    };
    let y = 0;
    for (const page of lay.pages) {
      const n = Math.max(2, page.length), ph = n * 16 + 16;
      fill(0, y, (INNER + 2) * 8, ph, [16, 16, 16]);
      fill(2, y + 2, (INNER + 2) * 8 - 4, ph - 4, [248, 248, 248]);
      fill(3, y + 3, (INNER + 2) * 8 - 6, ph - 6, [16, 16, 16]);
      fill(4, y + 4, (INNER + 2) * 8 - 8, ph - 8, [248, 248, 248]);
      page.forEach((L, li) => {
        let x = 8;
        const ty = y + 8 + li * 16;
        for (const c of L.codes) {
          if (c < 0) { fill(x, ty + 1, 2, 6, [255, 160, 40]); x += 3; continue; }
          if (x + 8 > w) break;
          putTile(img, w, x, ty, tile(rom, FONT + c * 16), WINDOW);
          x += 8;
        }
        if (L.long) fill((INNER + 1) * 8, ty, 2, 8, [230, 40, 40]);
      });
      y += ph + 4;
    }
    return { w, h, data: img, lines };
  }

  // Bank survey for the ROM map: per bank {id: byte at $4000 == bank, zeroTail, entropy, text}
  function survey(rom, textBanks) {
    const out = [];
    for (let b = 0; b < rom.length / R.BANK; b++) {
      const o = b * R.BANK, end = o + R.BANK, hist = new Uint32Array(256);
      for (let i = o; i < end; i++) hist[rom[i]]++;
      let ent = 0;
      for (const n of hist) if (n) { const p = n / R.BANK; ent -= p * Math.log2(p); }
      let z = end; while (z > o && rom[z - 1] === 0) z--;
      let f = end; while (f > o && rom[f - 1] === 0xFF) f--;
      out.push({ bank: b, idByte: b > 0 && rom[o] === b, zeroTail: end - z, ffTail: end - f, entropy: ent, text: textBanks.has(b) });
    }
    return out;
  }
  const api = { tile, sheet, layout, renderWindow, survey, FONT, GREY, WINDOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3G = api;
})(typeof self !== 'undefined' ? self : this);
