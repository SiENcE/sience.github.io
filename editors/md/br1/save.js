// Save files (battery SRAM) of Buck Rogers: Countdown to Doomsday (Genesis). Verified from the code and a save
// written by the game in Genesis Plus GX (tools/verify_save_run.py):
// - 8 KB SRAM on the odd bytes of $200000 (boot test $1246 sets $CA21). A file may hold only those bytes or
//   both bytes of each word; both are accepted and written back in the same form.
// - SRAM byte (de-interleaved) 4 + k: status of slot k (menu "game k+2"; game 1 is always the pregenerated team
//   from the ROM): 0 oldest, 1 old, 2 newest, 3 empty (labels of the save/restore screen; slot 0 = 2 "newest" verified).
// - slot k data at byte 8 + k * $AA8 ($1956: $200011 + 2 * k * $AA8): one LZW stream (encoder $1F5E, the same
//   format as the ROM; our encoder reproduces the game's bits) of the RAM regions listed at $18A4:
//   $FFBA68 $6B0 (8 party records), $FFC470 $D0 (combat slots), $FF96F6 $A00 (script variables), $FFD5E6 $11.
(function (root) {
  'use strict';
  const C = typeof require !== 'undefined' ? require('./codec.js') : root.BRC;
  const SLOTS = 3, SLOT_SIZE = 0xAA8, SLOT0 = 8, STATUS0 = 4;
  const REGIONS = [['party', 0xBA68, 0x6B0], ['combat', 0xC470, 0xD0], ['vars', 0x96F6, 0xA00], ['extra', 0xD5E6, 0x11]];
  const TOTAL = REGIONS.reduce((n, r) => n + r[2], 0);

  // file -> { sram (de-interleaved bytes), layout ('odd' | 'plain' | 'even'), slots: [...] }
  function parse(file) {
    file = file instanceof Uint8Array ? file : new Uint8Array(file);
    let layout = 'plain', sram = file;
    if (file.length >= 16) {
      let evenVar = 0, oddVar = 0;
      for (let i = 0; i < Math.min(file.length, 4096); i += 2) { if (file[i] !== 0xFF && file[i] !== 0) evenVar++; if (file[i + 1] !== 0xFF && file[i + 1] !== 0) oddVar++; }
      if (oddVar > 8 && evenVar === 0) { layout = 'odd'; sram = file.filter((_, i) => i & 1); }
      else if (evenVar > 8 && oddVar === 0) { layout = 'even'; sram = file.filter((_, i) => !(i & 1)); }
    }
    const slots = [];
    for (let k = 0; k < SLOTS; k++) {
      const at = SLOT0 + k * SLOT_SIZE, status = sram[STATUS0 + k];
      const slot = { k, at, status, ok: false };
      if (at < sram.length && status < 3) {
        try {
          const s = C.stream(sram, at), b = s.bytes;
          if (b.length !== TOTAL) throw new Error('slot holds ' + b.length + ' bytes, expected ' + TOTAL);
          slot.ok = true; slot.bits = s.bit - at * 8; slot.data = b; slot.checksumOk = checksumOk(b);
          let p = 0; for (const [name, , n] of REGIONS) { slot[name] = b.subarray(p, p + n); p += n; }
        } catch (e) { slot.error = e.message; }
      }
      slots.push(slot);
    }
    return { file, layout, sram, slots };
  }

  // The $11 bytes at $FFD5E6 are block checksums ($18C2 writes, $18BE checks at boot and restore; a failing slot is
  // marked empty): byte k = (k + sum of slot bytes [256k, 256k+256)) mod 256, k = 0..16 over party + combat + vars.
  const CK_AT = TOTAL - 0x11;
  function checksums(data) { const o = []; for (let k = 0; k < 0x11; k++) { let v = k; for (let i = 0; i < 256; i++) v += data[k * 256 + i]; o.push(v & 0xFF); } return o; }
  function checksumOk(data) { const c = checksums(data); return c.every((v, k) => v === data[CK_AT + k]); }
  function fixChecksums(data) { data.set(checksums(data), CK_AT); return data; }

  // write slot data (Uint8Array of TOTAL bytes) into a copy of the file; returns the new file bytes
  function write(S, k, data) {
    if (data.length !== TOTAL) throw new Error('slot data must be ' + TOTAL + ' bytes');
    data = fixChecksums(Uint8Array.from(data));
    const enc = C.encode([data]);
    if (enc.bytes.length > SLOT_SIZE) throw new Error('slot ' + k + ' compresses to ' + enc.bytes.length + ' bytes, the slot holds ' + SLOT_SIZE);
    const sram = S.sram.slice();
    const at = SLOT0 + k * SLOT_SIZE;
    const need = at + enc.bytes.length;
    let out = sram.length >= need ? sram : (() => { const o = new Uint8Array(need).fill(0xFF); o.set(sram); return o; })();
    out.set(enc.bytes, at);
    if (out[STATUS0 + k] >= 3) out[STATUS0 + k] = 2;   // mark the slot used (newest) if it was empty
    if (S.layout === 'plain') return out;
    const f = new Uint8Array(Math.max(S.file.length, out.length * 2)).fill(0xFF);
    f.set(S.file);
    for (let i = 0; i < out.length; i++) f[2 * i + (S.layout === 'odd' ? 1 : 0)] = out[i];
    return f;
  }
  // RAM address ($FFxxxx low word) -> offset in the slot data, or -1
  function varOffset(addr) { let p = 0; for (const [, a, n] of REGIONS) { if (addr >= a && addr < a + n) return p + addr - a; p += n; } return -1; }

  const STATUS_NAMES = ['oldest', 'old', 'newest', 'empty'];
  const api = { STATUS_NAMES, parse, write, varOffset, checksums, checksumOk, fixChecksums, REGIONS, TOTAL, SLOTS, SLOT_SIZE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRS = api;
})(typeof self !== 'undefined' ? self : this);
