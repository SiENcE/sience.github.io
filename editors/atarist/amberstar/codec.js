// Byte-level codecs (ASCodec): Amberfile containers + LOB packer (port of tools/amb.py, byte-exact), the -lz5- unpacker
// and packer for the retail program AMBRSTAR.68K (tools/unpack_lz5.py), FAT12 .st disk images: read and replace files
// (tools/stfat.py), the Atari ST character set (tools/atari_charset.py), CRC32 and a ZIP (store) writer.
// Formats: docs/architecture/01-engine-core.md.
(function (root) {
  'use strict';
  const u16 = (b, p) => (b[p] << 8) | b[p + 1];
  const u32 = (b, p) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
  const s8 = v => (v & 0x80 ? v - 256 : v);
  const s16 = v => (v & 0x8000 ? v - 65536 : v);
  const le16 = (b, p) => b[p] | (b[p + 1] << 8);
  const le32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  function put16(b, p, v) { b[p] = (v >> 8) & 255; b[p + 1] = v & 255; }
  function put32(b, p, v) { b[p] = (v >>> 24) & 255; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }
  const eq = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  function concat(parts) {
    let n = 0; for (const p of parts) n += p.length;
    const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
  }

  // ------------------------------------------------------------------------------------------- CRC32 + ZIP
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const crcHex = u8 => crc32(u8).toString(16).padStart(8, '0');

  // files: [{name, data}] -> ZIP (method 0 = stored)
  function zipStore(files) {
    const enc = s => Uint8Array.from(s, ch => ch.charCodeAt(0) & 255);
    const locals = [], central = []; let off = 0;
    for (const f of files) {
      const name = enc(f.name), crc = crc32(f.data), n = f.data.length;
      const lh = new Uint8Array(30 + name.length), dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(8, 0, true);
      dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true); dv.setUint32(14, crc, true); dv.setUint32(18, n, true); dv.setUint32(22, n, true);
      dv.setUint16(26, name.length, true); lh.set(name, 30);
      const ch = new Uint8Array(46 + name.length), cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, n, true); cv.setUint32(24, n, true); cv.setUint16(28, name.length, true); cv.setUint32(42, off, true); ch.set(name, 46);
      locals.push(lh, f.data); central.push(ch); off += lh.length + n;
    }
    const cd = concat(central), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cd.length, true); ev.setUint32(16, off, true);
    return concat([...locals, cd, end]);
  }

  // ------------------------------------------------------------------------------------------- LOB packer
  // packed sub-file: .b blocks (1) 'LOB', per block: .b method (6) .b[3] unpacked length, .l packed length, stream:
  // flag bytes MSB first, 1 = literal, 0 = match b1 b2: distance ((b1>>4)<<8)|b2 back, length (b1&15)+3
  function lobUnpack(buf) {
    if (buf[1] !== 0x4C || buf[2] !== 0x4F || buf[3] !== 0x42) throw new Error('not a LOB packed sub-file');
    const parts = []; let pos = 4;
    for (let blk = 0; blk < buf[0]; blk++) {
      const method = buf[pos], ulen = (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3], plen = u32(buf, pos + 4);
      if (method !== 6) throw new Error('unknown LOB method ' + method);
      parts.push(lzDecode(buf.subarray(pos + 8, pos + 8 + plen), ulen)); pos += 8 + plen;
    }
    return parts.length === 1 ? parts[0] : concat(parts);
  }
  function lzDecode(src, outlen) {
    const out = new Uint8Array(outlen); let o = 0, i = 0;
    while (o < outlen) {
      const flags = src[i++];
      for (let bit = 7; bit >= 0 && o < outlen; bit--) {
        if (flags & (1 << bit)) out[o++] = src[i++];
        else {
          const b1 = src[i], b2 = src[i + 1]; i += 2;
          const start = o - (((b1 >> 4) << 8) | b2), len = (b1 & 15) + 3;
          if (start < 0) throw new Error('LOB match before start');
          for (let k = 0; k < len && o < outlen; k++) out[o++] = out[start + k];
        }
      }
    }
    return out;
  }
  // greedy LZ77 (4 KB window, length 3..18): byte-identical to tools/amb.py lob_pack
  function lobPack(data) {
    const n = data.length, out = []; const head = new Map(); let i = 0;
    const key = k => (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
    while (i < n) {
      const flagPos = out.length; out.push(0); let flags = 0;
      for (let bit = 7; bit >= 0; bit--) {
        if (i >= n) break;
        let bestLen = 0, bestDist = 0;
        if (i + 3 <= n) {
          const lst = head.get(key(i));
          if (lst) for (let q = lst.length - 1; q >= 0; q--) {
            const j = lst[q], dist = i - j;
            if (dist > 4095) break;
            let L = 3; while (L < 18 && i + L < n && data[j + L] === data[i + L]) L++;
            if (L > bestLen) { bestLen = L; bestDist = dist; if (L === 18) break; }
          }
        }
        let step;
        if (bestLen >= 3) { out.push(((bestDist >> 8) << 4) | (bestLen - 3), bestDist & 255); step = bestLen; }
        else { flags |= 1 << bit; out.push(data[i]); step = 1; }
        for (let k = i; k < i + step; k++) if (k + 3 <= n) { const kk = key(k); let l = head.get(kk); if (!l) head.set(kk, l = []); l.push(k); }
        i += step;
      }
      out[flagPos] = flags;
    }
    const res = new Uint8Array(12 + out.length);
    res.set([1, 0x4C, 0x4F, 0x42, 6, (n >> 16) & 255, (n >> 8) & 255, n & 255]); put32(res, 8, out.length); res.set(out, 12);
    return res;
  }
  // the game unpacks in place: stream at the end of a buffer of unpacked+2048 bytes, output from the start.
  // Returns the smallest reader-writer gap (must stay >= 0).
  const SAFETY = 2048;
  function lobInplaceMargin(packed) {
    const U = (packed[5] << 16) | (packed[6] << 8) | packed[7], P = u32(packed, 8), src = packed.subarray(12, 12 + P);
    const gap0 = SAFETY + U - P; let worst = gap0, out = 0, i = 0;
    while (out < U) {
      const flags = src[i++];
      for (let bit = 7; bit >= 0 && out < U; bit--) {
        if (flags & (1 << bit)) { out += 1; i += 1; } else { out += (src[i] & 15) + 3; i += 2; }
        worst = Math.min(worst, gap0 - (out - i));
      }
    }
    return worst;
  }

  // ------------------------------------------------------------------------------------------- Amberfiles
  // 'AMBR' | 'AMPC', .w N, .l len[N], sub-files. -> {packed, subs: [unpacked], stored: [as in file]}
  function ambParse(d) {
    const magic = String.fromCharCode(d[0], d[1], d[2], d[3]);
    if (magic !== 'AMBR' && magic !== 'AMPC') throw new Error('not an Amberfile');
    const n = u16(d, 4); let off = 6 + 4 * n;
    if (off > d.length) throw new Error('Amberfile header truncated');
    const subs = [], stored = [];
    for (let k = 0; k < n; k++) {
      const L = u32(d, 6 + 4 * k), raw = d.subarray(off, off + L);
      if (off + L > d.length) throw new Error('sub-file ' + (k + 1) + ' truncated');
      off += L; stored.push(raw);
      subs.push(magic === 'AMPC' && L && raw[1] === 0x4C && raw[2] === 0x4F && raw[3] === 0x42 ? lobUnpack(raw) : raw);
    }
    return { packed: magic === 'AMPC', subs, stored };
  }
  // subs: unpacked sub-files; base (optional): the parsed original, whose packed form is reused for unchanged sub-files
  function ambBuild(subs, packed, base) {
    const blobs = subs.map((s, k) => {
      if (!packed || !s.length) return s;
      if (base && base.packed && base.subs[k] && eq(base.subs[k], s)) return base.stored[k];
      return lobPack(s);
    });
    const head = new Uint8Array(6 + 4 * blobs.length);
    head.set(packed ? [0x41, 0x4D, 0x50, 0x43] : [0x41, 0x4D, 0x42, 0x52]); put16(head, 4, blobs.length);
    blobs.forEach((b, k) => put32(head, 6 + 4 * k, b.length));
    return { data: concat([head, ...blobs]), blobs };
  }

  // ------------------------------------------------------------------------------------------- retail program
  // AMBRSTAR.68K: 556-byte stub + LHA level-0 -lz5- member in its data segment (LZSS, 4 KB ring of spaces,
  // flags LSB first, pos = lo | (hi & 0xF0) << 4, len = (hi & 15) + 3)
  function lz5Decode(src, outlen) {
    const N = 4096, F = 18, ring = new Uint8Array(N).fill(32), out = new Uint8Array(outlen);
    let r = N - F, o = 0, i = 0;
    while (o < outlen) {
      const flags = src[i++];
      for (let bit = 0; bit < 8 && o < outlen; bit++) {
        if (flags & (1 << bit)) { const c = src[i++]; out[o++] = c; ring[r] = c; r = (r + 1) & (N - 1); }
        else {
          const lo = src[i], hi = src[i + 1]; i += 2;
          const pos = lo | ((hi & 0xF0) << 4), len = (hi & 15) + 3;
          for (let k = 0; k < len && o < outlen; k++) { const c = ring[(pos + k) & (N - 1)]; out[o++] = c; ring[r] = c; r = (r + 1) & (N - 1); }
        }
      }
    }
    return out;
  }
  // greedy LZSS for -lz5- (the search of lobPack): matches of 3..18 bytes at most 4095 back; it only refers to bytes
  // already written, never to the ring's space pre-fill. Byte-identical to tools/unpack_lz5.py lz5_encode.
  function lz5Encode(data) {
    const N = 4096, F = 18, n = data.length, out = []; const head = new Map(); let i = 0;
    const key = k => (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
    while (i < n) {
      const flagPos = out.length; out.push(0); let flags = 0;
      for (let bit = 0; bit < 8; bit++) {
        if (i >= n) break;
        let bestLen = 0, bestDist = 0;
        if (i + 3 <= n) {
          const lst = head.get(key(i));
          if (lst) for (let q = lst.length - 1; q >= 0; q--) {
            const j = lst[q], dist = i - j;
            if (dist > 4095) break;
            let L = 3; while (L < F && i + L < n && data[j + L] === data[i + L]) L++;
            if (L > bestLen) { bestLen = L; bestDist = dist; if (L === F) break; }
          }
        }
        let step;
        if (bestLen >= 3) { const pos = (N - F + i - bestDist) & (N - 1); out.push(pos & 255, ((pos >> 4) & 0xF0) | (bestLen - 3)); step = bestLen; }
        else { flags |= 1 << bit; out.push(data[i]); step = 1; }
        for (let k = i; k < i + step; k++) if (k + 3 <= n) { const kk = key(k); let l = head.get(kk); if (!l) head.set(kk, l = []); l.push(k); }
        i += step;
      }
      out[flagPos] = flags;
    }
    return Uint8Array.from(out);
  }
  // LHA CRC-16 (reflected 0xA001, start 0)
  const CRC16 = (() => { const t = new Uint16Array(256); for (let b = 0; b < 256; b++) { let c = b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xA001 : c >>> 1; t[b] = c; } return t; })();
  function crc16(u8) { let c = 0; for (let i = 0; i < u8.length; i++) c = (c >>> 8) ^ CRC16[(c ^ u8[i]) & 255]; return c; }
  // the original packed program (LArc's PFX stub + LHA level-0 -lz5- member) around a changed program: same stub, new
  // stream, LHA sizes, CRC-16 and header checksum, TOS data length; text + data + bss stay the same (tools/unpack_lz5.py)
  function packProgram(packed, prg) {
    if (packed[0] !== 0x60 || packed[1] !== 0x1A) throw new Error('not a TOS program');
    const tlen = u32(packed, 2), dlen = u32(packed, 6), blen = u32(packed, 10), lha = packed.subarray(28 + tlen);
    if (String.fromCharCode(...lha.subarray(2, 7)) !== '-lz5-') throw new Error('no -lz5- member');
    const hsize = lha[0], body = lz5Encode(prg), head = lha.slice(0, hsize + 2);
    const le = (b, p, v) => { b[p] = v & 255; b[p + 1] = (v >>> 8) & 255; b[p + 2] = (v >>> 16) & 255; b[p + 3] = (v >>> 24) & 255; };
    le(head, 7, body.length); le(head, 11, prg.length);
    const c = crc16(prg); head[hsize] = c & 255; head[hsize + 1] = c >> 8;
    let sum = 0; for (let i = 2; i < hsize + 2; i++) sum += head[i]; head[1] = sum & 255;
    const mlen = head.length + body.length + ((head.length + body.length) & 1);
    const out = new Uint8Array(28 + tlen + mlen + (packed.length - (28 + tlen + dlen)));
    out.set(packed.subarray(0, 28 + tlen)); put32(out, 6, mlen); put32(out, 10, Math.max(0, blen + dlen - mlen));
    out.set(head, 28 + tlen); out.set(body, 28 + tlen + head.length); out.set(packed.subarray(28 + tlen + dlen), 28 + tlen + mlen);
    return out;
  }
  // packed program -> {name, data} or null if it is not an -lz5- packed program
  // Pack-Ice 2.x ("ICE!", .l packed length incl. header, .l unpacked length): read backwards from the end with a byte
  // bit buffer (sentinel bit), literal runs and back references; port of tools/unpack_ice.py
  const ICE_DIRECT = [[2, 3, 1], [2, 3, 4], [3, 7, 7], [8, 255, 14], [15, 0x7FFF, 269]];
  function iceUnpack(d, off) {
    off = off || 0;
    if (String.fromCharCode(d[off], d[off + 1], d[off + 2], d[off + 3]) !== 'ICE!') throw new Error('no ICE! header');
    const size = u32(d, off + 8); let p = off + u32(d, off + 4) - 1, b = d[p], o = size;
    if (p >= d.length) throw new Error('ICE: packed length beyond the data');
    const out = new Uint8Array(size);
    const bit = () => { let c = (b >> 7) & 1; b = (b << 1) & 0xFF; if (!b) { const nb = d[--p]; b = ((nb << 1) | c) & 0xFF; c = (nb >> 7) & 1; } return c; };
    const bits = n => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | bit(); return v; };
    for (;;) {
      if (bit()) {
        let n = 0;
        if (bit()) { for (const [nb, top, base] of ICE_DIRECT) { n = bits(nb) + base; if (n - base !== top) break; } }
        for (let i = 0; i <= n; i++) { if (o <= 0) throw new Error('ICE: output overrun'); out[--o] = d[--p]; }
      }
      if (o <= 0) break;
      let k = 3; while (k >= 0 && bit()) k--;
      const extra = [9, 1, 0, -1, -1][k + 1], n = [8, 4, 2, 1, 0][k + 1] + (extra >= 0 ? bits(extra + 1) : 0);
      let dist;
      if (!n) dist = bit() ? bits(9) + 0x3F : bits(6) - 1;
      else { k = 1; while (k >= 0 && bit()) k--; dist = bits([12, 5, 8][k + 1]) + [0x11F, -1, 0x1F][k + 1]; if (dist < 0) dist -= n; }
      let src = o + 2 + n + dist;
      for (let i = 0; i < n + 2; i++) { if (o <= 0 || src <= 0) throw new Error('ICE: output overrun'); out[--o] = out[--src]; }
    }
    if (bit()) throw new Error('ICE: picture mode is not supported');
    return out;
  }
  // packed retail programs: Thalion's stub with an LHA -lz5- member, or a Pack-Ice program (the [cr Elite] release)
  function unpackProgram(d) {
    if (d[0] !== 0x60 || d[1] !== 0x1A) return null;
    for (let i = 28; i < Math.min(d.length - 12, 2048); i++) if (d[i] === 0x49 && d[i + 1] === 0x43 && d[i + 2] === 0x45 && d[i + 3] === 0x21) {
      const out = iceUnpack(d, i); return out[0] === 0x60 && out[1] === 0x1A ? { name: 'AMBRSTAR.PRG', data: out, kind: 'ice' } : null;
    }
    const lha = d.subarray(28 + u32(d, 2));
    if (String.fromCharCode(...lha.subarray(2, 7)) !== '-lz5-') return null;
    const hsize = lha[0], packed = le32(lha, 7), orig = le32(lha, 11), nl = lha[21];
    return { name: String.fromCharCode(...lha.subarray(22, 22 + nl)), data: lz5Decode(lha.subarray(hsize + 2, hsize + 2 + packed), orig), kind: 'lz5' };
  }

  // ------------------------------------------------------------------------------------------- .st disk images
  // -> [{path, data}] (FAT12, sub-directories walked); throws if the boot sector has no sane BPB
  function stFiles(d) {
    const bps = le16(d, 11), spc = d[13], reserved = le16(d, 14), nfats = d[16], ndirent = le16(d, 17), spf = le16(d, 22);
    if (bps !== 512 || spc < 1 || spc > 8 || !spf) throw new Error('no FAT12 boot sector');
    const fatOff = reserved * bps, rootOff = fatOff + nfats * spf * bps, dataOff = rootOff + ndirent * 32, cl = spc * bps;
    const fat = n => { const o = fatOff + ((n * 3) >> 1), v = d[o] | (d[o + 1] << 8); return n & 1 ? v >> 4 : v & 0xFFF; };
    const read = (start, size) => {
      const parts = [], seen = new Set(); let c = start;
      while (c >= 2 && c < 0xFF0 && !seen.has(c)) { seen.add(c); const o = dataOff + (c - 2) * cl; if (o >= d.length) break; parts.push(d.subarray(o, o + cl)); c = fat(c); }
      const all = concat(parts); return size === undefined ? all : all.subarray(0, size);
    };
    const out = [];
    const walk = (raw, prefix, depth) => {
      for (let i = 0; i + 32 <= raw.length; i += 32) {
        const e = raw.subarray(i, i + 32);
        if (e[0] === 0) break;
        if (e[0] === 0xE5 || e[11] === 0x0F || e[11] & 0x08) continue;
        const nm = String.fromCharCode(...e.subarray(0, 8)).trimEnd(), ext = String.fromCharCode(...e.subarray(8, 11)).trimEnd();
        const name = nm + (ext ? '.' + ext : ''), start = le16(e, 26), size = le32(e, 28);
        if (name === '.' || name === '..') continue;
        if (e[11] & 0x10) { if (depth < 4) walk(read(start), prefix + name + '/', depth + 1); }
        else out.push({ path: prefix + name, data: read(start, size).slice() });
      }
    };
    walk(d.subarray(rootOff, dataOff), '', 0);
    return out;
  }

  // replace the contents of an existing file on a FAT12 image -> new image (the input stays as it is). Port of
  // tools/stfat.py StDisk.replace: the first clusters are reused when the file does not grow; a growing file moves to the
  // first run of free clusters that holds it, else to the first free clusters; every FAT copy gets the same entries.
  // Throws an Error with .missing (bytes) when the disk is too full.
  function stGeometry(d) {
    const bps = le16(d, 11), spc = d[13], reserved = le16(d, 14), nfats = d[16], ndirent = le16(d, 17), nsect = le16(d, 19), spf = le16(d, 22);
    if (bps !== 512 || spc < 1 || spc > 8 || !spf) throw new Error('no FAT12 boot sector');
    const fatOff = reserved * bps, rootOff = fatOff + nfats * spf * bps, dataOff = rootOff + ndirent * 32, cl = spc * bps;
    let n = Math.floor(((nsect || Math.floor(d.length / bps)) - dataOff / bps) / spc);
    n = Math.min(n, Math.floor((d.length - dataOff) / cl));
    return { bps, spc, nfats, ndirent, spf, fatOff, rootOff, dataOff, cl, maxCluster: Math.min(n + 1, 0xFEF) };
  }
  const fatGet = (d, g, n) => { const o = g.fatOff + ((n * 3) >> 1), v = d[o] | (d[o + 1] << 8); return n & 1 ? v >> 4 : v & 0xFFF; };
  function fatSet(d, g, n, v) {
    for (let k = 0; k < g.nfats; k++) {
      const o = g.fatOff + k * g.spf * g.bps + ((n * 3) >> 1);
      if (n & 1) { d[o] = (d[o] & 0x0F) | ((v << 4) & 0xF0); d[o + 1] = (v >> 4) & 0xFF; }
      else { d[o] = v & 0xFF; d[o + 1] = (d[o + 1] & 0xF0) | ((v >> 8) & 0x0F); }
    }
  }
  function fatChain(d, g, start) { const out = [], seen = new Set(); let c = start; while (c >= 2 && c < 0xFF0 && !seen.has(c)) { seen.add(c); out.push(c); c = fatGet(d, g, c); } return out; }
  const stFreeClusters = (d, g) => { const out = []; for (let c = 2; c <= g.maxCluster; c++) if (fatGet(d, g, c) === 0) out.push(c); return out; };
  function stFree(d) { const g = stGeometry(d); return stFreeClusters(d, g).length * g.cl; }
  // image offset of the directory entry of path ('DIR/NAME.EXT'), or -1
  function stFindEntry(d, g, path) {
    const parts = path.toUpperCase().replace(/\\/g, '/').split('/');
    let offs = Array.from({ length: g.ndirent }, (_, i) => g.rootOff + 32 * i);
    for (let depth = 0; depth < parts.length; depth++) {
      let hit = -1;
      for (const o of offs) {
        if (d[o] === 0) break;
        if (d[o] === 0xE5 || d[o + 11] === 0x0F || d[o + 11] & 0x08) continue;
        const nm = String.fromCharCode(...d.subarray(o, o + 8)).trimEnd(), ext = String.fromCharCode(...d.subarray(o + 8, o + 11)).trimEnd();
        if ((nm + (ext ? '.' + ext : '')).toUpperCase() === parts[depth]) { hit = o; break; }
      }
      if (hit < 0) return -1;
      if (depth === parts.length - 1) return hit;
      if (!(d[hit + 11] & 0x10)) return -1;
      offs = []; for (const c of fatChain(d, g, le16(d, hit + 26))) for (let i = 0; i < g.cl; i += 32) offs.push(g.dataOff + (c - 2) * g.cl + i);
    }
    return -1;
  }
  function stReplace(img, path, data) {
    const d = img.slice(), g = stGeometry(d), e = stFindEntry(d, g, path);
    if (e < 0) throw new Error(path + ' is not on the disk');
    const start = le16(d, e + 26), old = start ? fatChain(d, g, start) : [], need = Math.ceil(data.length / g.cl);
    let nw;
    if (need <= old.length) { nw = old.slice(0, need); for (const c of old.slice(need)) fatSet(d, g, c, 0); }
    else {
      for (const c of old) fatSet(d, g, c, 0);
      const free = stFreeClusters(d, g);
      if (free.length < need) { const err = new Error(path + ' does not fit on the disk: ' + (need - free.length) * g.cl + ' bytes too few free'); err.missing = (need - free.length) * g.cl; throw err; }
      nw = null;
      for (let i = 0; i + need <= free.length; i++) if (free[i + need - 1] - free[i] === need - 1) { nw = free.slice(i, i + need); break; }
      if (!nw) nw = free.slice(0, need);
    }
    nw.forEach((c, k) => {
      fatSet(d, g, c, k + 1 < nw.length ? nw[k + 1] : 0xFFF);
      const o = g.dataOff + (c - 2) * g.cl; d.fill(0, o, o + g.cl); d.set(data.subarray(k * g.cl, (k + 1) * g.cl), o);
    });
    const s0 = nw.length ? nw[0] : 0; d[e + 26] = s0 & 255; d[e + 27] = s0 >> 8;
    d[e + 28] = data.length & 255; d[e + 29] = (data.length >>> 8) & 255; d[e + 30] = (data.length >>> 16) & 255; d[e + 31] = (data.length >>> 24) & 255;
    return d;
  }

  // the volume label ('AMBER.A'), '' without one; stSetLabel -> new image. Port of tools/stfat.py set_label
  function stLabelEntry(d) {
    const g = stGeometry(d);
    for (let i = 0; i < g.ndirent; i++) { const o = g.rootOff + 32 * i; if (d[o] === 0) break; if (d[o] !== 0xE5 && d[o + 11] & 0x08 && d[o + 11] !== 0x0F) return o; }
    return -1;
  }
  function stLabel(d) {
    const o = stLabelEntry(d); if (o < 0) return '';
    const nm = String.fromCharCode(...d.subarray(o, o + 8)).trimEnd(), ext = String.fromCharCode(...d.subarray(o + 8, o + 11)).trimEnd();
    return nm + (ext ? '.' + ext : '');
  }
  function stSetLabel(img, label) {
    const o = stLabelEntry(img); if (o < 0) throw new Error('the disk has no label');
    const d = img.slice(), [nm, ext] = label.split('.'), s = nm.padEnd(8) + (ext || '').padEnd(3);
    for (let i = 0; i < 11; i++) d[o + i] = s.charCodeAt(i);
    return d;
  }

  // ------------------------------------------------------------------------------------------- Atari charset
  const ATARI_HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥ßƒáíóúñÑªº¿⌐¬½¼¡«»ãõØøœŒÀÃÕ¨´†¶©®™';
  const UNI = new Map([...ATARI_HIGH].map((ch, i) => [ch, 0x80 + i]));
  function decode(b) { let s = ''; for (const c of b) s += c < 0x80 ? String.fromCharCode(c) : c < 0xC0 ? ATARI_HIGH[c - 0x80] : '�'; return s; }
  // -> Uint8Array or throws on a character outside the Atari ST set
  function encode(s) {
    const out = [];
    for (const ch of s) { const c = ch.charCodeAt(0); if (c < 0x80) out.push(c); else if (UNI.has(ch)) out.push(UNI.get(ch)); else throw new Error('character ' + JSON.stringify(ch) + ' is not in the Atari ST character set'); }
    return Uint8Array.from(out);
  }
  const canEncode = s => { try { encode(s); return true; } catch (e) { return false; } };
  // uppercase that keeps ß (the game's texts are upper case, ß has no upper form in the font)
  const upper = s => [...s].map(c => (c === 'ß' ? c : c.toUpperCase())).join('');

  const api = { u16, u32, s8, s16, put16, put32, eq, concat, crc32, crcHex, zipStore, lobUnpack, lobPack, lobInplaceMargin, SAFETY,
    ambParse, ambBuild, lz5Decode, lz5Encode, crc16, packProgram, iceUnpack, unpackProgram, stFiles, stReplace, stFree, stLabel, stSetLabel, decode, encode, canEncode, upper };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASCodec = api;
})(this);
