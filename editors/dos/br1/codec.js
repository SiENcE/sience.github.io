// DAX archives, CRC32, ZIP (store) writer. Port of tools/dax.py (see there for the format).
(function (root) {
  'use strict';

  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }

  // count byte c: 0..126 copy c+1 bytes, 129..255 repeat next byte 256-c times
  function rleDecode(buf, pos, total) {
    const out = new Uint8Array(total); let o = 0;
    while (o < total) {
      const c = buf[pos++];
      if (c < 0x7f) {
        const n = c + 1;
        if (o + n > total) throw new Error('record overruns its size');
        out.set(buf.subarray(pos, pos + n), o); o += n; pos += n;
      } else if (c === 0x7f || c === 0x80) {
        throw new Error('count byte ' + c.toString(16) + ' at ' + (pos - 1));
      } else {
        const n = 256 - c;
        if (o + n > total) throw new Error('record overruns its size');
        out.fill(buf[pos++], o, o + n); o += n;
      }
    }
    return { data: out, end: pos };
  }

  // the original packer: runs >= 2 -> repeat (max 127), literals max 126, lone last byte -> repeat of 1
  function rleEncode(data) {
    const n = data.length, out = []; let lit = [], i = 0;
    const flush = () => { for (let k = 0; k < lit.length; k += 126) { const c = lit.slice(k, k + 126); out.push(c.length - 1); for (const x of c) out.push(x); } lit = []; };
    while (i < n) {
      let j = i;
      while (j < n && data[j] === data[i] && j - i < 127) j++;
      const r = j - i;
      if (r >= 2 || i === n - 1) { flush(); out.push(256 - r, data[i]); i = j; }
      else { lit.push(data[i]); i++; }
    }
    flush();
    return Uint8Array.from(out);
  }

  // -> { records: [{id, data, comp}] } (comp = original compressed bytes, kept so unchanged records are copied)
  function daxParse(buf) {
    const isz = u16(buf, 0);
    if (isz % 9) throw new Error('index size ' + isz + ' is not a multiple of 9');
    const base = isz + 2, records = [];
    for (let p = 2; p < base; p += 9) {
      const id = buf[p], off = u32(buf, p + 1), raw = u16(buf, p + 5), comp = u16(buf, p + 7);
      if (base + off + comp > buf.length) throw new Error('record ' + id + ' lies outside the file');
      const r = rleDecode(buf, base + off, raw);
      if (r.end - base - off !== comp) throw new Error('record ' + id + ': compressed size differs from the index');
      records.push({ id, data: r.data, comp: buf.slice(base + off, r.end) });
    }
    return { records };
  }

  function daxGet(dax, id) { for (const r of dax.records) if (r.id === id) return r.data; return null; }

  // records: [{id, data}] ; re-encodes every record (the packer is byte-exact, so unchanged files come out identical)
  function daxBuild(records) {
    const comps = records.map(r => rleEncode(r.data));
    const isz = records.length * 9, total = 2 + isz + comps.reduce((a, c) => a + c.length, 0);
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint16(0, isz, true);
    let off = 0, p = 2, q = 2 + isz;
    records.forEach((r, k) => {
      if (r.data.length > 0xffff) throw new Error('record ' + r.id + ' is larger than 65535 bytes');
      out[p] = r.id; dv.setUint32(p + 1, off, true); dv.setUint16(p + 5, r.data.length, true); dv.setUint16(p + 7, comps[k].length, true);
      out.set(comps[k], q); q += comps[k].length; off += comps[k].length; p += 9;
    });
    return out;
  }

  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  // files: [{name, data}] -> Uint8Array of a ZIP archive (method 0 = stored, DOS time 2000-01-01)
  function zipStore(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    const T = 0, D = (20 << 9) | (1 << 5) | 1;
    for (const f of files) {
      const nm = enc.encode(f.name), crc = crc32(f.data), h = new Uint8Array(30 + nm.length), v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(10, T, true); v.setUint16(12, D, true);
      v.setUint32(14, crc, true); v.setUint32(18, f.data.length, true); v.setUint32(22, f.data.length, true); v.setUint16(26, nm.length, true);
      h.set(nm, 30); parts.push(h, f.data);
      const c = new Uint8Array(46 + nm.length), w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(12, T, true); w.setUint16(14, D, true);
      w.setUint32(16, crc, true); w.setUint32(20, f.data.length, true); w.setUint32(24, f.data.length, true); w.setUint16(28, nm.length, true);
      w.setUint32(42, off, true); c.set(nm, 46); cen.push(c);
      off += h.length + f.data.length;
    }
    const csz = cen.reduce((a, c) => a + c.length, 0), e = new Uint8Array(22), ev = new DataView(e.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, csz, true); ev.setUint32(16, off, true);
    const all = parts.concat(cen, [e]), out = new Uint8Array(all.reduce((a, c) => a + c.length, 0)); let q = 0;
    for (const a of all) { out.set(a, q); q += a.length; }
    return out;
  }

  const api = { u16, u32, rleDecode, rleEncode, daxParse, daxGet, daxBuild, crc32, zipStore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRCodec = api;
})(this);
