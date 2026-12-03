// The builder: base ROM + edits -> patched ROM. It refuses edits with errors (SRE.check), writes the strings where
// SRE.layout puts them, patches every reference of a moved string and the conversation links, fixes the header
// checksum, then reads the finished ROM back and compares it with the edits (readBack). An unedited build is
// byte-identical. Also: IPS patches.
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.SRD;
  const E_ = typeof require !== 'undefined' ? require('./edits.js') : root.SRE;
  const PL = typeof require !== 'undefined' ? require('./places.js') : root.SRPL;
  const M = typeof require !== 'undefined' ? require('./maps.js') : root.SRMAP;
  const IT = typeof require !== 'undefined' ? require('./items.js') : root.SRIT;
  const put = (rom, a, size, v) => { for (let i = size - 1; i >= 0; i--) { rom[a + i] = v & 0xFF; v = Math.floor(v / 256); } };

  function build(E) {
    const errors = E_.check(E).filter(p => p.level === 'error');
    if (errors.length) return { ok: false, errors, log: [] };
    const rom = E.rom.slice(), L = E_.layout(E), log = [];
    for (const w of L.writes) rom.set(w.bytes, w.at);
    for (const p of L.patches) D.w32(rom, p.site, p.value);
    for (const key in E.edits.link) {
      const [a, k] = key.split(':');
      D.w32(rom, D.nextSite(E.P.nodes.get(parseInt(a, 16)), +k), E.edits.link[key]);
    }
    for (const key in E.edits.cell) { const a = parseInt(key, 16), v = E.edits.cell[key]; rom[a] = v >> 8; rom[a + 1] = v & 255; }
    for (const key in E.edits.door) rom[parseInt(key, 16)] = E.edits.door[key];
    for (const key in E.edits.place) D.w32(rom, parseInt(key, 16) + 2, E.edits.place[key]);
    for (const key in E.edits.run) {
      const a = parseInt(key, 16), v = E.edits.run[key];
      if (E_.runIndex(E).get(a).size === 2) { rom[a] = v >> 8; rom[a + 1] = v & 255; } else rom[a] = v;
    }
    for (const key in E.edits.rect) {
      const [a, f] = key.split(':').map((x, i) => (i ? +x : parseInt(x, 16))), v = E.edits.rect[key];
      if (f < 4) { rom[a + 2 * f] = v >> 8; rom[a + 2 * f + 1] = v & 255; } else rom[a + 9] = v;
    }
    for (const key in E.edits.shop) { const a = parseInt(key, 16); put(rom, a, E_.shopIndex(E).get(a).size, E.edits.shop[key]); }
    for (const key in E.edits.tile) rom[parseInt(key, 16)] = E.edits.tile[key];
    // block definitions: plain sets in place, packed sets packed again into their old place
    for (const set of E_.editedSets(E)) {
      const s = E_.blockSets(E).get(set);
      if (s.packed) rom.set(E_.packedBlocks(E, set), set - 1);
      else rom.set(E_.blockData(E, set), set);
    }
    const sum = D.headerChecksum(rom);
    rom[D.A.HEADER_SUM] = sum >> 8; rom[D.A.HEADER_SUM + 1] = sum & 255;
    const moved = L.writes.filter(w => w.moved).length;
    log.push(L.writes.length + ' strings written (' + moved + ' moved, ' + L.patches.length + ' pointers patched), ' + Object.keys(E.edits.link).length + ' links');
    const cells = Object.keys(E.edits.cell).length, doors = Object.keys(E.edits.door).length;
    if (cells || doors) log.push(cells + ' map cells, ' + doors + ' door destinations');
    const runFields = Object.keys(E.edits.run).length;
    if (runFields) log.push(runFields + ' fields of the run tables');
    const rects = new Set(Object.keys(E.edits.rect).map(k => k.split(':')[0])).size;
    if (rects) log.push(rects + ' collision rectangles');
    const tileBytes = Object.keys(E.edits.tile).length;
    if (tileBytes) log.push(new Set(Object.keys(E.edits.tile).map(k => { const a = parseInt(k, 16), c = E_.chunkOf(E, a); return c.src + 32 * Math.floor((a - c.src) / 32); })).size + ' map tiles (' + tileBytes + ' bytes)');
    const blockSetsEdited = E_.editedSets(E);
    if (blockSetsEdited.length) log.push(Object.keys(E.edits.block).length + ' block entries in ' + blockSetsEdited.length + ' block sets' + blockSetsEdited.filter(x => x & 1).map(x => ' ($' + D.hex(x, 6) + ' packed: ' + E_.packedBlocks(E, x).length + ' of ' + E_.blockSets(E).get(x).room + ' bytes)').join(''));
    const shopFields = Object.keys(E.edits.shop).length;
    if (shopFields) log.push(shopFields + ' fields of the item and shop tables');
    const places = Object.keys(E.edits.place).length;
    if (places) log.push(places + ' conversations / scenes of the location code');
    log.push('header checksum $' + D.hex(sum, 4));
    const rb = readBack(E, rom);
    if (rb.length) return { ok: false, errors: rb.map(msg => ({ level: 'error', kind: 'readBack', key: '', msg })), log, rom };
    log.push('readBack: the finished ROM decodes to the edited data');
    return { ok: true, rom, log, errors: [] };
  }

  // Follow every reference in the finished ROM and compare with the edit model; make sure nothing else changed.
  function readBack(E, rom) {
    const P = E.P, L = E_.layout(E), bad = [];
    const mayChange = new Uint8Array(rom.length);
    const allow = (a, n) => mayChange.fill(1, a, a + n);
    allow(D.A.HEADER_SUM, 2);
    for (const w of L.writes) allow(w.at, w.bytes.length);
    for (const p of L.patches) allow(p.site, 4);
    const written = new Map(L.writes.map(w => [w.addr, w]));
    for (const a of P.order) {
      const s = P.strings.get(a), key = E_.skey(a), edited = E.edits.text[key] !== undefined;
      let at = a;
      if (s.refs.length) {
        const targets = new Set(s.refs.map(([site]) => D.u32(rom, site)));
        if (targets.size !== 1) { bad.push('string $' + key + ': its references differ'); continue; }
        at = [...targets][0];
      }
      if (!edited) {
        if (at !== a) bad.push('string $' + key + ' moved without being edited');
        // overwritten bytes of a string that was not edited
        else { const n = D.stringLen(rom, at); if (n !== s.len || rom.subarray(at, at + n).some((v, i) => v !== E.rom[a + i])) bad.push('string $' + key + ' changed without being edited'); }
        continue;
      }
      const n = D.stringLen(rom, at);
      let got = n === null ? null : D.decode(rom.subarray(at, at + n - 1));
      const w = written.get(a);
      if (got !== null && w && !w.moved && (s.chained || !s.refs.length)) got = got.slice(0, E.edits.text[key].length) + got.slice(E.edits.text[key].length).replace(/ +$/, '');
      if (got !== E.edits.text[key]) bad.push('string $' + key + ' does not read back at $' + D.hex(at, 6));
    }
    for (const a of P.nodeOrder) {
      const n = P.nodes.get(a);
      n.next.forEach((v, k) => {
        const want = E.edits.link[E_.lkey(a, k)] !== undefined ? E.edits.link[E_.lkey(a, k)] : v, site = D.nextSite(n, k);
        if (E.edits.link[E_.lkey(a, k)] !== undefined) allow(site, 4);
        if (D.u32(rom, site) !== want) bad.push('link of node $' + D.hex(a, 6) + ' choice ' + 'ABC'[k]);
      });
    }
    for (const key in E.edits.cell) {
      const a = parseInt(key, 16);
      allow(a, 2);
      if (D.u16(rom, a) !== E.edits.cell[key]) bad.push('map cell $' + key);
    }
    for (const key in E.edits.door) {
      const a = parseInt(key, 16);
      allow(a, 1);
      if (rom[a] !== E.edits.door[key]) bad.push('door destination $' + key);
    }
    // collision rectangles read from the finished ROM: every area that uses an edited one has the edited list
    const rectAreas = new Set();
    for (const key in E.edits.run) {
      const a = parseInt(key, 16), v = E.edits.run[key];
      if (E_.runIndex(E).get(a).size === 2) { rom[a] = v >> 8; rom[a + 1] = v & 255; } else rom[a] = v;
    }
    for (const key in E.edits.rect) {
      const [a, f] = key.split(':').map((x, i) => (i ? +x : parseInt(x, 16)));
      allow(f < 4 ? a + 2 * f : a + 9, f < 4 ? 2 : 1);
      for (const u of E_.mapIndex(E).rects.get(a)) rectAreas.add(u.area);
    }
    for (const k of rectAreas) {
      const a = E.maps.areas[k], got = M.rects(rom, a.collision), want = E_.rectsOf(E, a);
      if (got.length !== want.length || got.some((r, i) => r.join() !== want[i].join())) bad.push('collision rectangles of area ' + k);
    }
    // the run tables decoded from the finished ROM
    if (Object.keys(E.edits.run).length) {
      for (const key in E.edits.run) { const a = parseInt(key, 16); allow(a, E_.runIndex(E).get(a).size); }
      const got = PL.runs(rom), want = E_.runsEdited(E);
      if (JSON.stringify(got.offers) !== JSON.stringify(want.offers)) bad.push('run offers');
      if (JSON.stringify(got.kinds) !== JSON.stringify(want.kinds)) bad.push('run targets');
    }
    // map tiles: every edited byte, read through the load lists of the areas of the finished ROM
    if (Object.keys(E.edits.tile).length) {
      const chunks = M.parse(rom).areas.flatMap(a => a.chunks);
      for (const key in E.edits.tile) {
        const a = parseInt(key, 16);
        allow(a, 1);
        if (!chunks.some(([src, , n]) => a >= src && a < src + n)) bad.push('map tile byte $' + key + ' is no longer in a load list');
        else if (rom[a] !== E.edits.tile[key]) bad.push('map tile byte $' + key);
      }
    }
    // block definitions: every area of an edited set decodes (unpacks) to the edited words
    for (const set of E_.editedSets(E)) {
      const s = E_.blockSets(E).get(set);
      if (s.packed) allow(set - 1, E_.packedBlocks(E, set).length); else allow(set, s.data.length);
      for (const k of s.areas) {
        const got = M.area(rom, k).blocks;
        const exp = E_.blocksOf(E, E.maps.areas[k]);
        if (got.length !== exp.length || got.some((v, i) => v !== exp[i])) bad.push('block definitions of area ' + k);
      }
    }
    // the item and shop tables decoded from the finished ROM: every field has its edited or original value
    if (Object.keys(E.edits.shop).length) {
      for (const key in E.edits.shop) { const a = parseInt(key, 16); allow(a, E_.shopIndex(E).get(a).size); }
      const got = E_.shopFields(IT.shops(rom, E.places.entries));
      const want = E_.shopFields(E.items);
      if (got.length !== want.length) bad.push('item and shop tables: ' + got.length + ' fields instead of ' + want.length);
      else got.forEach((x, i) => {
        if (x.addr !== want[i].addr) bad.push('item and shop tables: field $' + D.hex(x.addr, 6) + ' instead of $' + D.hex(want[i].addr, 6));
        else if (x.value !== E_.shopValue(E, x.addr)) bad.push(x.what + ' at $' + D.hex(x.addr, 6) + ': ' + x.value + ' instead of ' + E_.shopValue(E, x.addr));
      });
    }
    // the location code decoded from the finished ROM: the same entries, with the edited nodes and scenes
    if (Object.keys(E.edits.place).length) {
      const now = PL.places(rom, P).entries, was = E.places.entries;
      for (const key in E.edits.place) allow(parseInt(key, 16) + 2, 4);
      if (now.length !== was.length) bad.push('location code: ' + now.length + ' entries instead of ' + was.length);
      else was.forEach((e, i) => {
        const n = now[i];
        for (const [site, field] of [['nodeSite', 'node'], ['sceneSite', 'scene']]) {
          const key = e[site] === null ? null : E_.placeKey(e[site]), want = key !== null && E.edits.place[key] !== undefined ? E.edits.place[key] : e[field];
          if (n[field] !== want || n[site] !== e[site]) bad.push('location code ' + e.area + '.' + e.door + ' ($' + D.hex(e.call, 6) + '): ' + field + ' $' + D.hex(n[field] || 0, 6) + ' instead of $' + D.hex(want || 0, 6));
        }
        if (n.area !== e.area || n.door !== e.door || n.run !== e.run) bad.push('location code ' + e.area + '.' + e.door + ' ($' + D.hex(e.call, 6) + ') changed');
      });
    }
    let stray = 0, first = -1;
    for (let i = 0; i < rom.length; i++) if (rom[i] !== E.rom[i] && !mayChange[i]) { stray++; if (first < 0) first = i; }
    if (stray) bad.push(stray + ' bytes changed outside the edits, first at $' + D.hex(first, 6));
    if (D.headerChecksum(rom) !== D.u16(rom, D.A.HEADER_SUM)) bad.push('header checksum');
    return bad;
  }

  // IPS patch of orig -> rom
  function ips(orig, rom) {
    const out = [0x50, 0x41, 0x54, 0x43, 0x48];
    let i = 0;
    while (i < rom.length) {
      if (orig[i] === rom[i]) { i++; continue; }
      let j = i;
      while (j < rom.length && j - i < 0xFFFF && (orig[j] !== rom[j] || (j + 1 < rom.length && orig[j + 1] !== rom[j + 1] && j + 1 - i < 0xFFFF))) j++;
      let s = i;
      if (s === 0x454F46) s--;   // "EOF" as an offset would end the patch
      out.push(s >> 16, (s >> 8) & 0xFF, s & 0xFF, (j - s) >> 8, (j - s) & 0xFF);
      for (let k = s; k < j; k++) out.push(rom[k]);
      i = j;
    }
    out.push(0x45, 0x4F, 0x46);
    return Uint8Array.from(out);
  }

  const api = { build, readBack, ips };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRB = api;
})(typeof self !== 'undefined' ? self : this);
