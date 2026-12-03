// Statistics computed from the decoded game data (Stats tab). Everything here is derived from the tested decoders
// (data.js, map.js, text.js, audio.js, npc.js, doors.js, codec.js); tools/gen_stats_ref.py computes the same numbers in Python
// and node tools/test_stats.js compares them (JS == Python). Docs: docs/EDITOR.md "Stats".
(function (root) {
  'use strict';
  const req = typeof require !== 'undefined';
  const R = req ? require('./rom.js') : root.EBR;
  const DT = req ? require('./data.js') : root.EBDATA;
  const C = req ? require('./codec.js') : root.EBC;
  const AU = req ? require('./audio.js') : root.EBAUDIO;
  const H = R.hiromOff;

  // --- enemy groups and spawn records -------------------------------------------------------------------------
  // totals of a group's starting enemies (count > 0; enemies with count 0 only join later and are not counted)
  function groupTotals(d, g) {
    const t = { exp: 0, money: 0, hp: 0, n: 0, enemies: [], joiners: [] };
    for (const [n, e] of d.groupList(g)) {
      if (e <= 0 || e >= DT.TABLES.enemy.count) continue;
      if (!n) { t.joiners.push(e); continue; }
      t.n += n; t.enemies.push(e);
      t.exp += n * d.get('enemy', e, 'exp'); t.money += n * d.get('enemy', e, 'money'); t.hp += n * d.get('enemy', e, 'hp');
    }
    return t;
  }
  // The game rolls 0-7 (flag clear) or 8-15 (flag set) against the cumulative weights (docs/formats/DATA.md "Enemy zones").
  // half h: { rate, groups: [[group, probability]], cover (sum of the probabilities), exp / money / hp = expected value per battle }
  function spawnHalves(d, i, gt) {
    const n = DT.spawnEntries(d.rom, i), flag = d.get('spawn', i, 'flag'), halves = [];
    for (let h = 0; h < (flag ? 2 : 1); h++) {
      const lo = 8 * h, hi = lo + 8, groups = []; let c = 0, cover = 0, exp = 0, money = 0, hp = 0;
      for (let k = 0; k < n; k++) {
        const w = d.get('spawn', i, 'w' + k), g = d.get('spawn', i, 'g' + k), a = Math.max(c, lo), b = Math.min(c + w, hi); c += w;
        if (b <= a || g >= DT.TABLES.group.count) continue;
        const p = (b - a) / 8, t = gt[g]; groups.push([g, p]); cover += p; exp += p * t.exp; money += p * t.money; hp += p * t.hp;
      }
      const norm = cover > 0 ? 1 / cover : 0;
      halves.push({ rate: d.get('spawn', i, h ? 'rateflag' : 'rate'), groups, cover, exp: exp * norm, money: money * norm, hp: hp * norm });
    }
    return { flag, halves };
  }
  function spawnStats(d) {
    const gt = []; for (let g = 0; g < DT.TABLES.group.count; g++) gt.push(groupTotals(d, g));
    const sp = []; for (let i = 0; i < DT.TABLES.spawn.count; i++) sp.push(spawnHalves(d, i, gt));
    return { groups: gt, spawns: sp };
  }
  // per 64 x 64 px zone cell (128 x 160): metric of its spawn record; NaN = no placement. metric: exp | money | hp | rate | id.
  // state: true / false = every record's flag set / clear, or a Set of flags (a story state): then each record uses its own flag, and the
  // spawn gate $49 (game completed) stops all spawns (docs/formats/DATA.md "Flags").
  const ZW = 128, ZH = 160, GATE_DONE = 0x49;
  const halfOf = (s, st) => (s.halves.length < 2 ? 0 : st instanceof Set ? (st.has(s.flag) ? 1 : 0) : st ? 1 : 0);
  function zoneValues(d, ss, metric, st) {
    const out = new Float64Array(ZW * ZH), gated = st instanceof Set && st.has(GATE_DONE) && metric !== 'id';
    for (let c = 0; c < ZW * ZH; c++) {
      const id = d.get('cell', c, 'id');
      if (!id || id >= ss.spawns.length || gated) { out[c] = NaN; continue; }
      if (metric === 'id') { out[c] = id; continue; }
      const s = ss.spawns[id], hv = s.halves[halfOf(s, st)];
      out[c] = metric === 'rate' ? hv.rate : hv.cover > 0 ? hv[metric] : NaN;
    }
    return out;
  }
  // where every enemy appears: groups (start / joins), spawn records, zone cells
  function enemyUse(d, ss) {
    const ne = DT.TABLES.enemy.count, use = [];
    for (let e = 0; e < ne; e++) use.push({ groups: [], joins: [], spawns: [], cells: 0 });
    ss.groups.forEach((t, g) => { for (const e of new Set(t.enemies)) use[e].groups.push(g); for (const e of new Set(t.joiners)) use[e].joins.push(g); });
    const recOfGroup = new Map();
    ss.spawns.forEach((s, i) => { for (const hv of s.halves) for (const [g] of hv.groups) { if (!recOfGroup.has(g)) recOfGroup.set(g, new Set()); recOfGroup.get(g).add(i); } });
    const cellsOf = new Map(); for (let c = 0; c < ZW * ZH; c++) { const id = d.get('cell', c, 'id'); if (id) cellsOf.set(id, (cellsOf.get(id) || 0) + 1); }
    use.forEach((u) => { const recs = new Set(); for (const g of u.groups) for (const i of recOfGroup.get(g) || []) recs.add(i); u.spawns = [...recs].sort((a, b) => a - b); u.cells = u.spawns.reduce((a, i) => a + (cellsOf.get(i) || 0), 0); });
    return use;
  }

  // --- story states (inferred) -------------------------------------------------------------------------------------
  // The debug progress menu $C5:908C..$C5:9895 (docs/formats/DATA.md "Flags", DEBUG.md): 34 scripts in story order, each [SET_FLAG / CLEAR_FLAG ...] [18 07 N 0].
  // State 0 = a new game (no flags); state k = state k - 1 with script k applied in its own order. Whether the menu really applies the scripts
  // cumulatively is inferred, not traced.
  const STORY = [0xC5908C, 0xC59895];
  const STORY_NOTES = { 0x0E: 'Frank beaten (flag $40)', 0x16: 'pencil-eraser machine ready ($AF)', 0x22: 'Threed zombies ($0E)', 0x28: 'Master Belch scene ($47)', 0x2B: 'Fourside store announcement ($39)',
    0x2D: 'tame animals turn wild ($0F)', 0x36: 'Poo leaves for the Starstorm ($11)', 0x3E: 'Starman DX beaten ($7E)', 0x41: 'late game Onett ($84)', 0x43: 'the ending ($49)' };
  function storyStates(textObj) {
    const out = [{ step: null, addr: null, flags: new Set(), sets: 0, clears: 0 }]; let cur = out[0].flags, a = STORY[0];
    while (a < STORY[1]) {
      const ins = textObj.decodeAt(H(a)); if (!ins.length) break;
      const nx = new Set(cur); let step = null, ns = 0, nc = 0;
      for (const i of ins) if (i.kind === 'cc') { if (i.code === 0x04) { nx.add(i.vals[0]); ns++; } else if (i.code === 0x05) { nx.delete(i.vals[0]); nc++; } else if (i.code === 0x18 && i.sub === 0x07) step = i.vals[0]; }
      if (step !== null) { out.push({ step, addr: a, flags: nx, sets: ns, clears: nc }); cur = nx; }
      a = 0xC00000 | ins[ins.length - 1].end;
    }
    return out;
  }
  // NPC show condition (docs/formats/NPC.md): 0 always, 1 while the flag is clear, 2 once it is set
  const npcShown = (cfg, flags) => (cfg.show === 1 ? !flags.has(cfg.flag) : cfg.show === 2 ? flags.has(cfg.flag) : true);

  // --- party ------------------------------------------------------------------------------------------------------
  // Exact distribution of a stat over the levels (docs/formats/DATA.md "Stat growth"): from level 1 with stat 2 (seen in WRAM: every stat is 2
  // on level 1), each level-up L -> L + 1 adds  diff = L * g - 10 * (stat - 2);  gain = diff <= 0 ? 0 : floor(diff * (T[(L + 1) % 4] + r - 1) / 50),
  // r = 0..3 equally likely (RNG mod 4; uniform: inferred). Returns levels 1..99: { min, p10, p50, p90, max, mean }.
  const GROWTH_T = 0xC3F2B1, STAT_NAMES = ['offense', 'defense', 'speed', 'guts', 'vitality', 'iq', 'luck'], GROWTH_STATS = [0, 1, 2, 3, 6];
  const pct = (dist, q) => { let c = 0; for (let v = 0; v < dist.length; v++) { c += dist[v]; if (c >= q - 1e-12) return v; } return dist.length - 1; };
  function growthCurve(rom, g) {
    const t = H(GROWTH_T), T = [rom[t], rom[t + 1], rom[t + 2], rom[t + 3]], N = 1024;
    let dist = new Float64Array(N); dist[2] = 1;
    const out = [];
    for (let L = 1; L <= 99; L++) {
      let mean = 0, mn = -1, mx = 0; for (let v = 0; v < N; v++) if (dist[v] > 0) { mean += v * dist[v]; if (mn < 0) mn = v; mx = v; }
      out.push({ min: mn, p10: pct(dist, 0.1), p50: pct(dist, 0.5), p90: pct(dist, 0.9), max: mx, mean });
      if (L === 99) break;
      const nx = new Float64Array(N);
      for (let v = 0; v < N; v++) {
        if (!(dist[v] > 0)) continue;
        const diff = L * g - 10 * (v - 2);
        if (diff <= 0) { nx[v] += dist[v]; continue; }
        for (let r = 0; r < 4; r++) nx[Math.min(N - 1, v + Math.floor(diff * (T[(L + 1) % 4] + r - 1) / 50))] += dist[v] / 4;
      }
      dist = nx;
    }
    return out;
  }
  function growth(d) {
    const out = [];
    for (let c = 0; c < 4; c++) { const o = {}; for (const k of GROWTH_STATS) o[STAT_NAMES[k]] = growthCurve(d.rom, d.get('growth', c, STAT_NAMES[k])); out.push(o); }
    return out;
  }
  const expCurves = (d) => [0, 1, 2, 3].map((c) => Array.from({ length: 100 }, (_, l) => d.get('exp', c * 100 + l, 'exp')));

  // --- items --------------------------------------------------------------------------------------------------------
  // equipment (type & $30 = $10): slot, ranged, cost, signed bonus p0 (offense / defense), users, shops that sell it
  function equipment(d) {
    const sold = new Map();
    for (let s = 0; s < DT.TABLES.shop.count; s++) for (let k = 0; k < 7; k++) { const it = d.get('shop', s, 's' + k); if (it) { if (!sold.has(it)) sold.set(it, []); if (!sold.get(it).includes(s)) sold.get(it).push(s); } }
    const out = [];
    for (let i = 1; i < DT.TABLES.item.count; i++) {
      const t = d.get('item', i, 'type'); if ((t & 0x30) !== 0x10 || t === 0xFF) continue;
      const p0 = d.get('item', i, 'p0');
      out.push({ id: i, name: d.get('item', i, 'name'), slot: (t >> 2) & 3, ranged: t & 1, cost: d.get('item', i, 'cost'), bonus: p0 < 128 ? p0 : p0 - 256, users: d.get('item', i, 'users'), shops: sold.get(i) || [] });
    }
    return { items: out, sold };
  }

  // --- ROM -------------------------------------------------------------------------------------------------------------
  // Shannon entropy (bits per byte) of each block of `size` bytes
  function entropy(rom, size) {
    const n = Math.ceil(rom.length / size), out = new Float64Array(n), h = new Uint32Array(256);
    for (let b = 0; b < n; b++) {
      h.fill(0); const s = b * size, e = Math.min(rom.length, s + size);
      for (let o = s; o < e; o++) h[rom[o]]++;
      let x = 0; for (let v = 0; v < 256; v++) if (h[v]) { const p = h[v] / (e - s); x -= p * Math.log2(p); }
      out[b] = x;
    }
    return out;
  }
  // runs of one repeated byte ($00 or $FF) of at least `min` bytes: [{ off, len, byte }]
  function fillRuns(rom, min) {
    const out = []; let o = 0;
    while (o < rom.length) {
      const b = rom[o]; let e = o + 1; while (e < rom.length && rom[e] === b) e++;
      if ((b === 0 || b === 0xFF) && e - o >= min) out.push({ off: o, len: e - o, byte: b });
      o = e;
    }
    return out;
  }
  // Known regions of the ROM (file offsets) from the decoders: [{ off, len, kind, label, link }], kind: data | text | audio | map | gfx.
  // textRoots = [[name, address]] (NPC / door texts, as the Text tab), optional.
  const KINDS = ['data', 'text', 'audio', 'map', 'gfx'];
  function regions(d, textObj, textRoots) {
    const rom = d.rom, out = [], add = (off, len, kind, label, link) => { if (len > 0) out.push({ off, len, kind, label, link: link || null }); };
    for (const tab of ['item', 'enemy', 'action', 'psi', 'group', 'shop', 'party', 'growth', 'exp', 'place', 'cell', 'groupbg', 'bglayer', 'bgmove', 'bgdist']) {
      const t = DT.TABLES[tab]; add(H(t.base), t.size * t.count, 'data', tab + ' table (' + t.count + ' x ' + t.size + ')', { tab, id: 0 });
    }
    add(H(DT.PSI_NAMES.base), DT.PSI_NAMES.size * DT.PSI_NAMES.count, 'data', 'PSI names', { tab: 'psi', id: 1 });
    add(H(DT.TABLES.spawn.ptrs), 4 * DT.TABLES.spawn.count, 'data', 'spawn record pointers', { tab: 'spawn', id: 0 });
    { const a = DT.recOff('spawn', 0, rom); add(a, H(DT.TABLES.spawn.end) - a, 'data', 'spawn records (203)', { tab: 'spawn', id: 0 }); }
    const gl = new Set();
    for (let g = 0; g < DT.TABLES.group.count; g++) { const p = H(d.get('group', g, 'list') & 0xFFFFFF); if (gl.has(p)) continue; gl.add(p); add(p, 3 * d.groupList(g).length + 1, 'data', 'enemy group list ' + g, { tab: 'group', id: g }); }
    // map: 8 strips of the low bytes, 2 packed high-bit arrays, the sector table, tileset graphics + arrangements (compressed)
    { const t = H(0xC42F64); for (let i = 0; i < 8; i++) add(H(rom[t + 4 * i] | rom[t + 4 * i + 1] << 8 | rom[t + 4 * i + 2] << 16), 40 * 256, 'map', 'map strip ' + i + ' (metatile low bytes)', { map: 1 }); }
    add(H(0xD75000), 40 * 256, 'map', 'map high bits (rows 0-3 of 8)', { map: 1 }); add(H(0xD78000), 40 * 256, 'map', 'map high bits (rows 4-7 of 8)', { map: 1 }); add(H(0xD7A800), 32 * 80, 'map', 'sector attributes', { map: 1 });
    const ptr = (o) => H(rom[o] | rom[o + 1] << 8 | rom[o + 2] << 16);
    const seenStream = new Set();
    for (let y = 0; y < 20; y++) for (const [tb, what] of [[0xEF105B, 'tileset graphics'], [0xEF10AB, 'metatile arrangement']]) {
      const g = H(tb) + 4 * y; if (!(rom[g] | rom[g + 1] | rom[g + 2])) continue;
      const src = ptr(g); if (seenStream.has(src)) continue; seenStream.add(src);
      add(src, C.decompress(rom, src).used, 'gfx', what + ' ' + y + ' (compressed)', { map: 1 });
    }
    // battle backgrounds (BATTLEBG.md): pointer tables, compressed graphics + arrangements, palettes
    add(H(0xCAD7A1), 4 * 103, 'data', 'battle BG graphics pointers', { tab: 'bglayer', id: 1 }); add(H(0xCAD93D), 4 * 103, 'data', 'battle BG arrangement pointers', { tab: 'bglayer', id: 1 });
    add(H(0xCADAD9), 4 * 114, 'data', 'battle BG palette pointers', { tab: 'bglayer', id: 1 }); add(H(0xC0B425), 256, 'data', 'sine table (battle BG distortion)', null);
    for (let k = 0; k < 103; k++) for (const [tb, what] of [[0xCAD7A1, 'battle BG graphics'], [0xCAD93D, 'battle BG arrangement']]) {
      const src = ptr(H(tb) + 4 * k); if (seenStream.has(src)) continue; seenStream.add(src);
      add(src, C.decompress(rom, src).used, 'gfx', what + ' ' + k + ' (compressed)', { tab: 'bglayer', id: 1 });
    }
    { const seenPal = new Set(); for (let k = 0; k < 114; k++) { const o = ptr(H(0xCADAD9) + 4 * k); if (seenPal.has(o)) continue; seenPal.add(o); add(o, 32, 'data', 'battle BG palette ' + k, { tab: 'bglayer', id: 1 }); } }
    // audio packs (block lists: u16 length, u16 ARAM address, data; u16 0 ends)
    const packs = new Set([AU.ENGINE_PACK]); for (let n = 1; n <= AU.SONGS; n++) for (const k of AU.songPacks(rom, n)) if (k !== 255) packs.add(k);
    for (const k of [...packs].sort((a, b) => a - b)) {
      const bl = AU.packBlocks(rom, k); if (!bl.length) continue;
      const s = H(AU.packAddr(rom, k)), last = bl[bl.length - 1]; add(s, last.off + last.len + 2 - s, 'audio', 'audio pack ' + k, { pack: k });
    }
    // text blocks reachable from the roots
    if (textObj && textRoots) for (const [a] of textObj.blocks(textRoots)) {
      const ins = textObj.decodeAt(H(a)); if (!ins.length) continue;
      add(H(a), ins[ins.length - 1].end - H(a), 'text', 'text $' + a.toString(16).toUpperCase(), { text: a });
    }
    out.sort((a, b) => a.off - b.off || b.len - a.len);
    return out;
  }
  // per byte: index into KINDS + 1 (0 = not mapped); overlapping regions: the first kind wins
  function coverage(len, regs) {
    const m = new Uint8Array(len);
    for (const r of regs) { const k = KINDS.indexOf(r.kind) + 1; for (let o = r.off; o < Math.min(len, r.off + r.len); o++) if (!m[o]) m[o] = k; }
    return m;
  }
  function coverageTotals(m) { const t = new Array(KINDS.length + 1).fill(0); for (let i = 0; i < m.length; i++) t[m[i]]++; return t; }

  // Hilbert curve: index d (0 .. n*n-1) -> [x, y] in an n x n square
  function hilbert(n, d) {
    let x = 0, y = 0, t = d;
    for (let s = 1; s < n; s *= 2) {
      const rx = 1 & (t >> 1), ry = 1 & (t ^ rx);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const q = x; x = y; y = q; }
      x += s * rx; y += s * ry; t >>= 2;
    }
    return [x, y];
  }

  const api = { storyStates, npcShown, STORY_NOTES, GATE_DONE, groupTotals, spawnStats, zoneValues, enemyUse, growthCurve, growth, expCurves, equipment, entropy, fillRuns, regions, coverage, coverageTotals, hilbert,
    STAT_NAMES, GROWTH_STATS, KINDS, ZW, ZH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBSTATS = api;
})(typeof self !== 'undefined' ? self : this);
