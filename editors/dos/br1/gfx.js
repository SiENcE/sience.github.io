// Graphics records (BRG): port of tools/gfx.py (formats: docs/formats/GRAPHICS.md). Frames are flat Uint8Arrays of
// palette indices (row-major, width*8 pixels per row); Python keeps them as lists of rows.
(function (root) {
  'use strict';
  const KEY_COLOR = 13;
  // GDConsts.defaultPalette (8-bit EGA values in START.EXE; the DAC keeps the low 6 bits)
  const DEFAULT_PALETTE_8BIT = [[0, 0, 0], [0, 0, 0xAA], [0, 0xAA, 0], [0, 0xAA, 0xAA], [0xAA, 0, 0], [0xAA, 0, 0xAA], [0xAA, 0x55, 0], [0xAA, 0xAA, 0xAA],
    [0x55, 0x55, 0x55], [0x55, 0x55, 0xFF], [0x55, 0xFF, 0x55], [0x55, 0xFF, 0xFF], [0xFF, 0x55, 0x55], [0xFF, 0x55, 0xFF], [0xFF, 0xFF, 0x55], [0xFF, 0xFF, 0xFF]];
  const DEFAULT_PALETTE = DEFAULT_PALETTE_8BIT.map(c => c.map(v => v & 0x3f));

  function recordKind(archive, rid) {
    const a = archive.toUpperCase().replace(/\.DAX$/, '');
    if (a.startsWith('PIC') || a.startsWith('SPRIT')) return 'anim';
    if (a === '8X8D1' && rid === 201) return 'font';
    if (a === 'SHIPS' && rid >= 40 && rid < 128) return null; // ship statistics (FIRST_SHIP_RECORD = 40)
    if (/^(ECL|GEO|WALLDEF|MON|ITEM|MUSIC)/.test(a)) return null;
    return 'pic';
  }

  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const p16 = v => [v & 255, (v >> 8) & 255];
  function readPalette(b, o, n) { const pal = []; for (let i = 0; i < n; i++) pal.push([b[o + 3 * i], b[o + 3 * i + 1], b[o + 3 * i + 2]]); return [pal, o + 3 * n]; }
  function readNibbles(b, o, n) { const out = []; for (let i = 0; i < (n >> 1); i++) { out.push(b[o] >> 4, b[o] & 15); o++; } return [out, o]; }
  function readPairs(b, o, nbytes) { const out = []; for (let i = 0; i < nbytes; i++) { for (let j = 0; j < 4; j++) out.push((b[o] >> (6 - 2 * j)) & 3); o++; } return [out, o]; }
  function writeNibbles(nib) { const out = []; for (let i = 0; i + 1 < nib.length; i += 2) out.push(((nib[i] & 15) << 4) | (nib[i + 1] & 15)); return out; }
  function writePairs(p) { const out = []; for (let i = 0; i < p.length; i += 4) { let v = 0; for (let j = 0; j < 4; j++) v |= (p[i + j] & 3) << (6 - 2 * j); out.push(v); } return out; }

  // ------------------------------------------------------------------------------------------ 'pic'
  function decodePic(b) {
    const height = b[0], width = b[1], x = u16(b, 2), y = u16(b, 4), count = u16(b, 6), palFirst = b[8], n = b[9] + 1;
    let o, pal, nib, cga16, cgaPalette = null;
    [pal, o] = readPalette(b, 10, n); [nib, o] = readNibbles(b, o, n); [cga16, o] = readPairs(b, o, 4);
    if (palFirst === 0x20 && n === 112) [cgaPalette, o] = readPairs(b, o, n >> 2);
    const fsize = height * width * 8, end = o + count * fsize;
    if (end > b.length) throw new Error('picture needs ' + end + ' bytes, record has ' + b.length);
    const frames = []; for (let f = 0; f < count; f++) frames.push(b.slice(o + f * fsize, o + (f + 1) * fsize));
    return { kind: 'pic', height, width, x, y, count, palFirst, palette: pal, egaNibbles: nib, cga16, cgaPalette, frames, pixelOffset: o, leftover: b.length - end };
  }
  function encodePic(p) {
    const n = p.palette.length;
    const out = [p.height, p.width, ...p16(p.x), ...p16(p.y), ...p16(p.frames.length), p.palFirst, n - 1];
    for (const c of p.palette) out.push(...c);
    out.push(...writeNibbles(p.egaNibbles), ...writePairs(p.cga16));
    if (p.palFirst === 0x20 && n === 112) out.push(...writePairs(p.cgaPalette));
    const head = Uint8Array.from(out), fsize = p.height * p.width * 8, res = new Uint8Array(head.length + fsize * p.frames.length);
    res.set(head); p.frames.forEach((f, i) => res.set(f, head.length + i * fsize));
    return res;
  }

  // ------------------------------------------------------------------------------------------ 'anim'
  function rleFrameDecode(b, o, size, out) {
    const end = o + size; let k = 0;
    while (o < end) {
      const n = b[o];
      if (n <= 0x7f) { for (let i = 0; i <= n; i++) out[k++] = b[o + 1 + i]; o += n + 2; }
      else { const v = b[o + 1], r = 257 - n; for (let i = 0; i < r; i++) out[k++] = v; o += 2; }
    }
    if (o !== end) throw new Error('RLE frame overruns its encoded size');
    return k;
  }
  function rleFrameEncode(data) {
    const out = [], n = data.length; let lit = [], i = 0;
    const flush = () => { for (let k = 0; k < lit.length; k += 126) { const c = lit.slice(k, k + 126); out.push(c.length - 1, ...c); } lit = []; };
    while (i < n) {
      let j = i; while (j < n && data[j] === data[i] && j - i < 127) j++;
      const r = j - i;
      if (r >= 2) { flush(); out.push(257 - r, data[i]); i = j; }
      else if (i === n - 1) { flush(); out.push(0, data[i]); i++; }
      else { lit.push(data[i]); i++; }
    }
    flush(); return out;
  }
  function decodeAnim(b, isSprite) {
    const height = u16(b, 0), width = u16(b, 2), x = u16(b, 4), y = u16(b, 6), last = b[8], palFirst = b[9], n = b[10];
    let o, pal, nib, cga16;
    [pal, o] = readPalette(b, 11, n); [nib, o] = readNibbles(b, o, n); [cga16, o] = readPairs(b, o, 4);
    const keyFrame = b[o], loopStart = b[o + 1]; o += 2;
    const sizes = [], delays = [];
    for (let f = 0; f <= last; f++) { sizes.push(u16(b, o)); delays.push(b[o + 2]); o += 3; }
    const frameDataOffset = o, offs = [];
    for (const s of sizes) { offs.push(o); o += s; }
    if (o > b.length) throw new Error('animation frames lie outside the record');
    const fsize = height * width * 8, keyflat = new Uint8Array(fsize + 512);
    if (rleFrameDecode(b, offs[keyFrame], sizes[keyFrame], keyflat) !== fsize) throw new Error('key frame size differs');
    const frames = [];
    for (let f = 0; f <= last; f++) {
      let flat;
      if (f === keyFrame) flat = keyflat.slice(0, fsize);
      else {
        const d = new Uint8Array(fsize + 512);
        if (rleFrameDecode(b, offs[f], sizes[f], d) !== fsize) throw new Error('frame ' + f + ' size differs');
        flat = new Uint8Array(fsize); for (let i = 0; i < fsize; i++) flat[i] = d[i] ^ keyflat[i];
      }
      if (isSprite) for (let i = 0; i < fsize; i++) flat[i] = flat[i] === 0 ? KEY_COLOR : flat[i] === KEY_COLOR ? 0 : flat[i];
      frames.push(flat);
    }
    return { kind: 'anim', isSprite: !!isSprite, height, width, x, y, palFirst, palette: pal, egaNibbles: nib, cga16, keyFrame, loopStart, delays, frames, encodedSizes: sizes, frameDataOffset, leftover: b.length - o };
  }
  function encodeAnim(a) {
    const n = a.palette.length, key = a.keyFrame;
    const flats = a.frames.map(fr => a.isSprite ? Uint8Array.from(fr, v => v === KEY_COLOR ? 0 : v === 0 ? KEY_COLOR : v) : fr);
    const codes = flats.map((fl, f) => f === key ? rleFrameEncode(fl) : rleFrameEncode(Uint8Array.from(fl, (v, i) => v ^ flats[key][i])));
    const out = [...p16(a.height), ...p16(a.width), ...p16(a.x), ...p16(a.y), a.frames.length - 1, a.palFirst, n];
    for (const c of a.palette) out.push(...c);
    out.push(...writeNibbles(a.egaNibbles), ...writePairs(a.cga16), key, a.loopStart);
    codes.forEach((c, f) => out.push(...p16(c.length), a.delays[f]));
    for (const c of codes) for (const v of c) out.push(v);
    return Uint8Array.from(out);
  }

  // ------------------------------------------------------------------------------------------ 'font'
  function decodeFont(b) {
    const glyphs = [];
    for (let g = 0; g < (b.length >> 3); g++) { const fl = new Uint8Array(64); for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) fl[r * 8 + c] = (b[g * 8 + r] >> (7 - c)) & 1; glyphs.push(fl); }
    return { kind: 'font', glyphs, leftover: b.length % 8 };
  }
  function encodeFont(f) {
    const out = new Uint8Array(f.glyphs.length * 8);
    f.glyphs.forEach((g, i) => { for (let r = 0; r < 8; r++) { let v = 0; for (let c = 0; c < 8; c++) v |= (g[r * 8 + c] & 1) << (7 - c); out[i * 8 + r] = v; } });
    return out;
  }

  function decodeRecord(archive, rid, b) {
    const k = recordKind(archive, rid);
    if (k === 'pic') return decodePic(b);
    if (k === 'anim') return decodeAnim(b, /^SPRIT/i.test(archive));
    if (k === 'font') return decodeFont(b);
    return null;
  }
  function encodeRecord(rec) { return { pic: encodePic, anim: encodeAnim, font: encodeFont }[rec.kind](rec); }

  // ------------------------------------------------------------------------------------------ palettes
  function applyPalette(base, first, colors) { colors.forEach((c, i) => { if (first + i < 256) base[first + i] = c.slice(); }); return base; }
  function basePalette() { const p = DEFAULT_PALETTE.map(c => c.slice()); while (p.length < 256) p.push([0, 0, 0]); return p; }
  function displayPalette(rec, companions) {
    const pal = basePalette();
    for (const c of companions || []) applyPalette(pal, c.palFirst, c.palette);
    if (rec.palette) applyPalette(pal, rec.palFirst, rec.palette);
    return pal;
  }
  function egaDisplayPalette(rec, companions) {
    const nib = []; for (let i = 0; i < 256; i++) nib.push(i < 16 ? i : 0);
    for (const r of (companions || []).concat([rec])) (r.egaNibbles || []).forEach((v, i) => { if (r.palFirst + i < 256) nib[r.palFirst + i] = v; });
    return nib.map(v => DEFAULT_PALETTE[v].slice());
  }
  const toRgb8 = pal => pal.map(c => c.map(v => ((v << 2) | (v >> 4)) & 255));
  function transparentIndex(archive, rid) {
    const a = archive.toUpperCase().replace(/\.DAX$/, '');
    if (a.startsWith('SPRIT') || a.startsWith('8X8D') || a === 'BORDERS' || a === 'CURSOR') return KEY_COLOR;
    if (a === 'CHARS' || a === 'COMSPR' || a.startsWith('CPIC')) return 8;
    if (a === 'SHIPS' && rid >= 10 && rid <= 38) return rid === 10 || rid === 27 ? null : 0;
    return null;
  }
  // loader(archive, rid) -> raw bytes or null (archive without .DAX)
  function companionRecords(archive, rid, loader) {
    const a = archive.toUpperCase().replace(/\.DAX$/, ''), out = [];
    const add = (arc, i) => { const b = loader(arc, i); if (b) out.push(decodePic(b)); };
    add('8X8D1', 202);
    if (a.startsWith('BACK')) add('8X8D' + a.slice(4), rid & 0x7f);
    else if (a.startsWith('8X8D') && rid !== 202 && rid !== 201 && a !== '8X8D0') add('BACK' + a.slice(4), rid);
    return out;
  }

  // ------------------------------------------------------------------------------------------ drawing
  // -> ImageData-like {w, h, rgba} of one frame; pal8 = 256 x [r,g,b] 8-bit; transp = index drawn transparent or null
  function frameRgba(flat, w, h, pal8, transp) {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = flat[i], c = pal8[v];
      rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = v === transp ? 0 : 255;
    }
    return { w, h, rgba };
  }
  function fontRgba(glyph) { const rgba = new Uint8ClampedArray(64 * 4); for (let i = 0; i < 64; i++) { const v = glyph[i] ? 255 : 0; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = glyph[i] ? 255 : 0; } return { w: 8, h: 8, rgba }; }

  // builder check (BRB.addCheck): every edited graphic record must decode, frame sizes stay as in the original
  function check(E, E_) {
    const out = [];
    for (const k of Object.keys(E.edits.rec)) {
      const [file, idS] = k.split('#'), id = +idS;
      if (!recordKind(file, id)) continue;
      let cur, base;
      try { cur = decodeRecord(file, id, E_.getRecord(E, file, id)); } catch (e) { out.push({ sev: 'error', file, id, msg: 'the record no longer decodes: ' + e.message }); continue; }
      base = decodeRecord(file, id, E_.baseRecord(E, file, id));
      if (cur.kind !== 'font' && (cur.width !== base.width || cur.height !== base.height || cur.frames.length !== base.frames.length))
        out.push({ sev: 'error', file, id, msg: 'frame size differs from the original (the game reserves buffers by the original size)' });
    }
    return out;
  }

  const api = { check, KEY_COLOR, DEFAULT_PALETTE, recordKind, decodeRecord, encodeRecord, decodePic, encodePic, decodeAnim, encodeAnim, decodeFont, encodeFont,
    rleFrameDecode, rleFrameEncode, displayPalette, egaDisplayPalette, basePalette, toRgb8, transparentIndex, companionRecords, frameRgba, fontRgba };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRG = api;
})(this);
