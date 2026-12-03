// Stats tab: statistics and visualisations of the decoded game data in the big main area (like the Music tab's tracker).
// Sections: Overview, Enemies, Party, Items, Enemy zones, ROM. Numbers: editor/stats.js (tested JS == Python, node tools/test_stats.js).
// Charts are drawn on canvases with a hover layer (tooltip) and a table view per card. Exports root.EBStatsTab.
(function (root) {
  'use strict';
  const S = root.EBSTATS, DT = root.EBDATA, R = root.EBR;
  const tx = (s) => root.EBI.tx(s);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] === true) e.setAttribute(k, ''); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  const $ = (id) => document.getElementById(id);
  // dark-mode chart palette (validated: categorical slots 1-5 on #10111a, the first 3 also all-pairs), sequential blue ramp dark -> light
  const COL = { s: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181'], ink: '#dde', ink2: '#aab', muted: '#778', grid: '#262a42', axis: '#4a4e70', surf: '#10111a', unk: '#2c3048' };
  const SEQ = ['#0d366b', '#104281', '#184f95', '#1c5cab', '#256abf', '#2a78d6', '#3987e5', '#5598e7', '#6da7ec', '#86b6ef', '#9ec5f4', '#b7d3f6', '#cde2fb'];
  const CHARS = ['Ness', 'Paula', 'Jeff', 'Poo'];
  const SECTIONS = [['overview', 'Overview'], ['enemies', 'Enemies'], ['party', 'Party'], ['items', 'Items'], ['zones', 'Enemy zones'], ['rom', 'ROM']];
  let host = null, sec = 'overview', cache = null, cacheVer = -1, romCache = null, romVer = -1, story = -1;
  const opt = { ey: 'exp', ex: 'hp', hide: {}, stat: 'offense', zm: 'exp', zst: 'clear', zlog: true, rl: 'banks', rm: 'both' };

  const nf = (v) => (Math.round(v)).toLocaleString(root.EBI.lang === 'de' ? 'de-DE' : 'en-US');
  const short = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(1) + 'k' : String(+(+v).toFixed(2)));
  const hex = (v, n) => '$' + v.toString(16).toUpperCase().padStart(n || 2, '0');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // --- data ------------------------------------------------------------------------------------------------------
  function get() {
    const m = host.model(); if (!m) return null;
    const v = host.version();
    if (cache && cacheVer === v) return cache;
    const d = m.data, ss = S.spawnStats(d);
    cache = { d, ss, use: S.enemyUse(d, ss), growth: S.growth(d), exp: S.expCurves(d), eq: S.equipment(d), story: S.storyStates(host.textObj()), zv: {} };
    cacheVer = v; return cache;
  }
  function romData() {
    const c = get(); if (!c) return null;
    if (romCache && romVer === cacheVer) return romCache;
    const rom = c.d.rom, B = 64, nb = rom.length / B;
    const regs = S.regions(c.d, host.textObj(), host.textRoots()), cov = S.coverage(rom.length, regs), ent = S.entropy(rom, B), fills = S.fillRuns(rom, 256);
    const kind = new Uint8Array(nb), reg = new Int32Array(nb).fill(-1), free = new Uint8Array(nb), cnt = new Uint32Array(S.KINDS.length + 1);
    for (let b = 0; b < nb; b++) { cnt.fill(0); for (let o = b * B; o < b * B + B; o++) cnt[cov[o]]++; let k = 0; for (let q = 1; q < cnt.length; q++) if (cnt[q] > cnt[k]) k = q; kind[b] = k; }
    regs.forEach((r, i) => { for (let b = Math.floor(r.off / B); b <= Math.floor((r.off + r.len - 1) / B); b++) if (reg[b] < 0) reg[b] = i; });
    for (const f of fills) for (let b = Math.ceil(f.off / B); b < Math.floor((f.off + f.len) / B); b++) free[b] = f.byte === 0 ? 1 : 2;
    const banks = []; for (let k = 0; k < rom.length / 0x10000; k++) { const t = new Array(S.KINDS.length + 1).fill(0); for (let o = k * 0x10000; o < (k + 1) * 0x10000; o++) t[cov[o]]++; banks.push(t); }
    romCache = { regs, totals: S.coverageTotals(cov), ent, fills, kind, reg, free, banks, B, nb, freeBytes: fills.reduce((a, f) => a + f.len, 0) };
    romVer = cacheVer; return romCache;
  }
  // story state (inferred, stats.js storyStates): -1 = off, 0 = new game, k = after debug progress script k
  function storyFlags(k) { const c = get(); k = k === undefined ? story : k; return c && k >= 0 && k < c.story.length ? c.story[k].flags : null; }
  function storyLabel(k) {
    const c = get(); k = k === undefined ? story : k; if (!c || k < 0) return tx('off');
    if (k === 0) return tx('new game'); const q = c.story[k]; if (!q) return '?';
    return tx('step') + ' ' + hex(q.step) + ' (' + k + '/' + (c.story.length - 1) + ')' + (S.STORY_NOTES[q.step] ? ': ' + tx(S.STORY_NOTES[q.step]) : '');
  }
  // the state the zone views use: 'clear' / 'set' = every record's flag, 'st<k>' = story state k
  const stateOf = (zst) => (zst === 'set' ? true : zst && zst.startsWith('st') ? storyFlags(+zst.slice(2)) || false : false);
  // zone values for the map overlay and the heatmap (cached per version / metric / state)
  function zones(metric, state) {
    const c = get(); if (!c) return null;
    const key = metric + '|' + (state instanceof Set ? 's' + c.story.findIndex((q) => q.flags === state) : state ? '1' : '0');
    if (!c.zv[key]) { const v = S.zoneValues(c.d, c.ss, metric, state); let mx = 0; for (const x of v) if (x > mx) mx = x; c.zv[key] = { v, max: mx }; }
    return c.zv[key];
  }
  const rampT = (v, max, log) => (max <= 0 ? 0 : log ? Math.log(1 + v) / Math.log(1 + max) : v / max);
  const rampColor = (t) => SEQ[Math.max(0, Math.min(SEQ.length - 1, Math.round(t * (SEQ.length - 1))))];
  // colour of zone cell c for the main map overlay (app.js), null = none
  function zoneColor(metric, state, c) {
    const z = zones(metric, state); if (!z) return null;
    const v = z.v[c]; if (Number.isNaN(v)) return null;
    return rampColor(rampT(v, z.max, metric !== 'rate'));
  }

  // --- canvas chart toolkit ------------------------------------------------------------------------------------------
  function mkCanvas(w, h) {
    const c = el('canvas', { class: 'stchart' }), dpr = root.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px';
    const g = c.getContext('2d'); g.scale(dpr, dpr); return [c, g];
  }
  function tip(e, html) { const t = $('stTip'); if (!t) return; t.innerHTML = html; t.hidden = false; const W = root.innerWidth, x = e.clientX + 14, y = e.clientY + 12; t.style.left = Math.min(x, W - t.offsetWidth - 8) + 'px'; t.style.top = Math.min(y, root.innerHeight - t.offsetHeight - 8) + 'px'; }
  function tipOff() { const t = $('stTip'); if (t) t.hidden = true; }
  // draw(g) paints, hit(x, y) -> { key, html, onClick, hl(g) } or null
  function chart(w, h, draw, hit) {
    const [c, g] = mkCanvas(w, h); let cur = null;
    const paint = () => { g.clearRect(0, 0, w, h); draw(g); if (cur && cur.hl) cur.hl(g); };
    paint();
    c.addEventListener('mousemove', (e) => {
      const r = c.getBoundingClientRect(), n = hit(e.clientX - r.left, e.clientY - r.top);
      if ((n && n.key) !== (cur && cur.key)) { cur = n; paint(); }
      if (cur) tip(e, cur.html); else tipOff(); c.style.cursor = cur && cur.onClick ? 'pointer' : 'default';
    });
    c.addEventListener('mouseleave', () => { cur = null; paint(); tipOff(); });
    c.addEventListener('click', () => { if (cur && cur.onClick) cur.onClick(); });
    return c;
  }
  function niceTicks(a, b, n) {
    const span = b - a || 1, st0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(st0))), st = [1, 2, 5, 10].map((q) => q * mag).find((q) => q >= st0);
    const out = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(10)); return out;
  }
  function scale(d0, d1, r0, r1, log) {
    const f = log ? (v) => Math.log10(Math.max(v, 1)) : (v) => v, a = f(d0), b = f(d1) <= a ? a + 1 : f(d1);
    const s = (v) => r0 + (f(v) - a) / (b - a) * (r1 - r0);
    s.ticks = () => { if (!log) return niceTicks(d0, d1, 5); const o = []; for (let p = 0; Math.pow(10, p) <= Math.max(d1, 1) * 1.0001; p++) o.push(Math.pow(10, p)); return o; };
    return s;
  }
  function axes(g, B, xs, ys, xl, yl) {
    g.font = '11px system-ui, sans-serif'; g.lineWidth = 1;
    for (const v of ys.ticks()) { const y = Math.round(ys(v)) + 0.5; if (y < B.t - 1 || y > B.b + 1) continue; g.strokeStyle = COL.grid; g.beginPath(); g.moveTo(B.l, y); g.lineTo(B.r, y); g.stroke(); g.fillStyle = COL.ink2; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(short(v), B.l - 5, y); }
    for (const v of xs.ticks()) { const x = Math.round(xs(v)) + 0.5; if (x < B.l - 1 || x > B.r + 1) continue; g.strokeStyle = COL.axis; g.beginPath(); g.moveTo(x, B.b); g.lineTo(x, B.b + 4); g.stroke(); g.fillStyle = COL.ink2; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(short(v), x, B.b + 6); }
    g.strokeStyle = COL.axis; g.beginPath(); g.moveTo(B.l, B.b + 0.5); g.lineTo(B.r, B.b + 0.5); g.stroke();
    g.fillStyle = COL.ink2; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(xl, (B.l + B.r) / 2, B.b + 34);
    g.textAlign = 'left'; g.textBaseline = 'bottom'; g.fillText(yl, B.l - 30, B.t - 8);
  }
  function marker(g, shape, x, y, r, fill, stroke) {
    g.beginPath();
    if (shape === 1) g.rect(x - r, y - r, 2 * r, 2 * r);
    else if (shape === 2) { g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.1, y + r * 0.8); g.lineTo(x - r * 1.1, y + r * 0.8); g.closePath(); }
    else g.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
  }
  // scatter: pts [{ x, y, c, shape, hollow, html, onClick }], legend [[c, shape, label, key]]
  function scatter(o) {
    const B = { l: 52, t: 26, r: o.w - 14, b: o.h - 42 }, vis = o.pts.filter((p) => !p.hidden);
    const xmax = Math.max(1, ...vis.map((p) => p.x)), ymax = Math.max(1, ...vis.map((p) => p.y)), ymin = o.ylog ? 1 : Math.min(0, ...vis.map((p) => p.y));
    const xs = scale(o.xlog ? 1 : 0, xmax, B.l, B.r, o.xlog), ys = scale(ymin, ymax, B.b, B.t, o.ylog);
    const P = vis.map((p) => ({ p, X: xs(p.x), Y: ys(p.y) }));
    const draw = (g) => {
      axes(g, B, xs, ys, o.xlabel, o.ylabel);
      if (!o.ylog && ymin < 0) { g.strokeStyle = COL.axis; g.beginPath(); g.moveTo(B.l, Math.round(ys(0)) + 0.5); g.lineTo(B.r, Math.round(ys(0)) + 0.5); g.stroke(); }
      for (const q of P) marker(g, q.p.shape || 0, q.X, q.Y, 4, q.p.hollow ? null : COL.s[q.p.c || 0], q.p.hollow ? COL.s[q.p.c || 0] : COL.surf);
    };
    const hit = (x, y) => {
      let best = null, bd = 100; for (const q of P) { const dd = (q.X - x) * (q.X - x) + (q.Y - y) * (q.Y - y); if (dd < bd) { bd = dd; best = q; } }
      return best && { key: best, html: best.p.html, onClick: best.p.onClick, hl: (g) => { marker(g, best.p.shape || 0, best.X, best.Y, 7, null, COL.ink); } };
    };
    return chart(o.w, o.h, draw, hit);
  }
  // lines with optional bands: series [{ label, c, ys, lo, hi }], x = x0 + index
  function lines(o) {
    const B = { l: 56, t: 26, r: o.w - 70, b: o.h - 42 }, n = o.series[0].ys.length;
    let ymax = 1; for (const s of o.series) for (const v of (s.hi || s.ys)) ymax = Math.max(ymax, v);
    const xs = scale(o.x0, o.x0 + n - 1, B.l, B.r, false), ys = scale(o.ylog ? 1 : 0, ymax, B.b, B.t, o.ylog);
    const draw = (g) => {
      axes(g, B, xs, ys, o.xlabel, o.ylabel);
      o.series.forEach((s) => {
        if (s.lo) { g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(xs(o.x0 + i), ys(s.hi[i])); for (let i = n - 1; i >= 0; i--) g.lineTo(xs(o.x0 + i), ys(s.lo[i])); g.closePath(); g.globalAlpha = 0.22; g.fillStyle = COL.s[s.c]; g.fill(); g.globalAlpha = 1; }
        g.beginPath(); for (let i = 0; i < n; i++) { if (o.ylog && s.ys[i] < 1) continue; g.lineTo(xs(o.x0 + i), ys(s.ys[i])); } g.strokeStyle = COL.s[s.c]; g.lineWidth = 2; g.stroke();
      });
      // direct labels at the right end, pushed apart
      const lab = o.series.map((s) => ({ s, y: ys(s.ys[n - 1]) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < 13) lab[i].y = lab[i - 1].y + 13;
      g.font = '12px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      for (const q of lab) { g.fillStyle = COL.s[q.s.c]; g.fillRect(B.r + 6, q.y - 1, 8, 2); g.fillStyle = COL.ink; g.fillText(q.s.label, B.r + 18, q.y); }
    };
    const hit = (x) => {
      if (x < B.l - 4 || x > B.r + 4) return null;
      const i = Math.max(0, Math.min(n - 1, Math.round((x - B.l) / (B.r - B.l) * (n - 1)))), X = xs(o.x0 + i);
      return { key: i, html: o.tip(i), hl: (g) => { g.strokeStyle = COL.ink2; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(X) + 0.5, B.t); g.lineTo(Math.round(X) + 0.5, B.b); g.stroke(); for (const s of o.series) if (!(o.ylog && s.ys[i] < 1)) marker(g, 0, X, ys(s.ys[i]), 4, COL.s[s.c], COL.surf); } };
    };
    return chart(o.w, o.h, draw, hit);
  }
  // ranked horizontal bars: rows [{ label, value, html, onClick }]
  function hbars(o) {
    const rh = 20, L = o.labelW || 190, h = o.rows.length * rh + 8, max = Math.max(1, ...o.rows.map((r) => r.value)), W = o.w - L - 70;
    const draw = (g) => {
      g.font = '12px system-ui, sans-serif'; g.textBaseline = 'middle';
      o.rows.forEach((r, i) => {
        const y = 4 + i * rh, bw = Math.max(1, r.value / max * W);
        g.fillStyle = COL.ink2; g.textAlign = 'right'; g.fillText(r.label.length > 28 ? r.label.slice(0, 27) + '…' : r.label, L - 8, y + rh / 2);
        g.fillStyle = COL.s[o.c || 0]; g.beginPath(); if (g.roundRect) g.roundRect(L, y + 3, bw, rh - 6, [0, 4, 4, 0]); else g.rect(L, y + 3, bw, rh - 6); g.fill();
        g.fillStyle = COL.ink; g.textAlign = 'left'; g.fillText(o.fmt ? o.fmt(r.value) : nf(r.value), L + bw + 6, y + rh / 2);
      });
    };
    const hit = (x, y) => { const i = Math.floor((y - 4) / rh); const r = o.rows[i]; return r ? { key: i, html: r.html, onClick: r.onClick, hl: (g) => { g.strokeStyle = COL.ink; g.lineWidth = 1; g.strokeRect(1.5, 4 + i * rh + 0.5, o.w - 3, rh - 1); } } : null; };
    return chart(o.w, h, draw, hit);
  }
  // 100 % stacked horizontal bars: rows [{ label, parts }], names / colors per part
  function stacked(o) {
    const rh = 24, L = o.labelW || 110, h = o.rows.length * rh + 8, W = o.w - L - 12;
    const geo = o.rows.map((r) => { const tot = r.parts.reduce((a, b) => a + b, 0) || 1; let x = L; return r.parts.map((v, k) => { const w = v / tot * W, s = { x, w, v, k, tot }; x += w; return s; }); });
    const draw = (g) => {
      g.font = '12px system-ui, sans-serif'; g.textBaseline = 'middle';
      o.rows.forEach((r, i) => {
        const y = 4 + i * rh; g.fillStyle = COL.ink2; g.textAlign = 'right'; g.fillText(r.label, L - 8, y + rh / 2);
        for (const s of geo[i]) { if (s.w <= 0) continue; g.fillStyle = o.colors[s.k]; g.fillRect(s.x, y + 3, Math.max(0, s.w - 2), rh - 6); if (s.w > 26) { g.fillStyle = o.inkOn ? o.inkOn[s.k] : COL.ink; g.textAlign = 'center'; g.fillText(String(s.v), s.x + s.w / 2 - 1, y + rh / 2); } }
      });
    };
    const hit = (x, y) => { const i = Math.floor((y - 4) / rh); if (!geo[i]) return null; const s = geo[i].find((q) => x >= q.x && x < q.x + q.w); return s ? { key: i * 16 + s.k, html: '<b>' + esc(o.rows[i].label) + '</b><br>' + esc(o.names[s.k]) + ': ' + s.v + ' (' + Math.round(s.v / s.tot * 100) + ' %)', hl: (g) => { g.strokeStyle = COL.ink; g.lineWidth = 1.5; g.strokeRect(s.x + 0.5, 4 + i * rh + 3.5, Math.max(1, s.w - 3), rh - 7); } } : null; };
    return chart(o.w, h, draw, hit);
  }
  function legend(items, onToggle) {
    return el('div', { class: 'stlg' }, ...items.map(([c, shape, label, key, hollow]) => {
      const [cv, g] = mkCanvas(14, 14); marker(g, shape, 7, 7, 4.5, hollow ? null : c, hollow ? c : null);
      return el('span', { class: 'stlgi' + (key && opt.hide[key] ? ' off' : ''), title: onToggle ? tx('click: show / hide') : '', onclick: onToggle && key ? () => onToggle(key) : null }, cv, label);
    }));
  }
  function rampLegend(max, log, fmt) {
    const [cv, g] = mkCanvas(220, 30); SEQ.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 220 / SEQ.length, 0, 220 / SEQ.length + 0.5, 12); });
    g.font = '11px system-ui, sans-serif'; g.fillStyle = COL.ink2; g.textBaseline = 'top'; g.textAlign = 'left'; g.fillText('0', 0, 15); g.textAlign = 'right'; g.fillText((fmt || short)(max) + (log ? ' (log)' : ''), 220, 15);
    if (log) { g.textAlign = 'center'; g.fillText((fmt || short)(Math.round(Math.exp(Math.log(1 + max) / 2) - 1)), 110, 15); }
    return cv;
  }
  // a card: title, subtitle, body, optional table view { head, rows }
  function card(title, sub, body, table, wide) {
    const box = el('div', { class: 'stc' + (wide ? ' wide' : '') });
    const hd = el('div', { class: 'sthd' }, el('h3', {}, title));
    let tbl = null;
    if (table) hd.append(el('button', { class: 'sttb', onclick: (e) => { if (!tbl) { tbl = tableView(table); box.append(tbl); e.target.classList.add('on'); } else { tbl.hidden = !tbl.hidden; e.target.classList.toggle('on', !tbl.hidden); } } }, tx('Table')));
    box.append(hd); if (sub) box.append(el('div', { class: 'hint' }, sub)); box.append(body);
    return box;
  }
  function tableView(t) {
    const tb = el('tbody'); for (const r of t.rows.slice(0, 2000)) tb.append(el('tr', { onclick: r.onClick || null }, ...r.cells.map((c) => el('td', {}, c))));
    return el('div', { class: 'sttbl' }, el('table', {}, el('thead', {}, el('tr', {}, ...t.head.map((h) => el('th', {}, h)))), tb));
  }
  function tile(value, label, note, go) { return el('div', { class: 'sttile' + (go ? ' go' : ''), onclick: go || null }, el('div', { class: 'stv' }, value), el('div', { class: 'stl' }, label), note ? el('div', { class: 'hint' }, note) : ''); }
  function select(id, val, opts, onch) { const s = el('select', { id }); for (const [v, l] of opts) { const o = el('option', { value: v }, l); if (String(v) === String(val)) o.selected = true; s.append(o); } s.onchange = () => onch(s.value); return s; }
  function check(label, on, onch) { const i = el('input', { type: 'checkbox' }); i.checked = !!on; i.onchange = () => onch(i.checked); return el('label', {}, i, el('span', {}, label)); }

  // --- selection box (side pane) ----------------------------------------------------------------------------------------
  function selBox(title, rows, acts) {
    const b = $('stSel'); if (!b) return; b.innerHTML = '';
    b.append(el('div', { class: 'props' }, el('h4', {}, title), el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])), acts && acts.length ? el('div', { class: 'acts' }, ...acts) : ''));
  }
  const enemyName = (d, e) => d.get('enemy', e, 'name');
  function selectEnemy(e) {
    const c = get(), d = c.d, u = c.use[e];
    const lnk = (t, i, s) => el('a', { class: 'chip', onclick: () => host.openData(t, i) }, s);
    selBox(enemyName(d, e) + ' (#' + e + ')', [[tx('HP / PP'), d.get('enemy', e, 'hp') + ' / ' + d.get('enemy', e, 'pp')], [tx('EXP / money'), nf(d.get('enemy', e, 'exp')) + ' / $' + nf(d.get('enemy', e, 'money'))],
      [tx('offense / defense'), d.get('enemy', e, 'offense') + ' / ' + d.get('enemy', e, 'defense')], [tx('speed / guts / IQ'), d.get('enemy', e, 'speed') + ' / ' + d.get('enemy', e, 'guts') + ' / ' + d.get('enemy', e, 'iq')],
      [tx('in groups'), u.groups.length ? el('span', {}, ...u.groups.slice(0, 24).map((g) => lnk('group', g, '#' + g))) : '-'], [tx('joins in'), u.joins.length ? el('span', {}, ...u.joins.slice(0, 24).map((g) => lnk('group', g, '#' + g))) : '-'],
      [tx('spawn records'), u.spawns.length ? el('span', {}, ...u.spawns.slice(0, 24).map((i) => lnk('spawn', i, '#' + i))) : '-'], [tx('zone cells'), String(u.cells)]],
    [el('button', { onclick: () => host.openData('enemy', e) }, tx('Open in the Data tab'))]);
  }

  // --- sections ---------------------------------------------------------------------------------------------------------
  function bodyWidth() { const b = $('stBody'); return Math.max(560, (b && b.clientWidth) || 900); }
  function renderOverview(body) {
    const c = get(), d = c.d, m = host.model(), use = c.use;
    const ne = DT.TABLES.enemy.count, inSpawn = use.filter((u, i) => i && u.spawns.length).length, noGroup = use.filter((u, i) => i && !u.groups.length && !u.joins.length).length;
    const unsold = c.eq.items.filter((x) => !x.shops.length).length;
    let bestEnemy = 1; for (let e = 1; e < ne; e++) if (d.get('enemy', e, 'hp') > d.get('enemy', bestEnemy, 'hp')) bestEnemy = e;
    let richItem = 1; for (let i = 1; i < DT.TABLES.item.count; i++) if (d.get('item', i, 'cost') > d.get('item', richItem, 'cost')) richItem = i;
    const reach = c.ss.spawns.filter((s) => s.halves.some((h) => h.rate > 0 && h.cover > 0)).length;
    const go = (s) => () => { sec = s; render(); };
    const tiles = el('div', { class: 'sttiles' },
      tile(nf(DT.TABLES.item.count - 1), tx('items'), c.eq.items.length + ' ' + tx('equipment'), go('items')),
      tile(nf(ne - 1), tx('enemies'), inSpawn + ' ' + tx('in random encounters'), go('enemies')),
      tile(nf(DT.TABLES.group.count), tx('enemy groups'), '', () => host.openData('group', 0)),
      tile(nf(reach), tx('spawn records that can start a battle'), tx('of') + ' ' + DT.TABLES.spawn.count, go('zones')),
      tile(nf(m.npcN), tx('NPC configurations'), m.doorList ? nf(m.doorList.length) + ' ' + tx('doors / hotspots') : ''),
      tile(String(root.EBAUDIO.SONGS), tx('songs'), '', () => host.switchTab('music')),
      tile(nf(unsold), tx('equipment sold in no shop'), tx('found, given or dropped'), go('items')),
      tile(nf(noGroup), tx('enemies in no enemy group'), tx('candidates for unused enemies'), go('enemies')),
      tile(esc(enemyName(d, bestEnemy)), tx('most HP'), nf(d.get('enemy', bestEnemy, 'hp')) + ' HP', () => selectEnemy(bestEnemy)),
      tile(esc(d.get('item', richItem, 'name')), tx('most expensive item'), '$' + nf(d.get('item', richItem, 'cost')), () => host.openData('item', richItem)));
    body.append(card(tx('At a glance'), tx('Click a tile to open the section or the record.'), tiles, null, true));
    // level-99 medians
    const rows = CHARS.map((n, k) => ({ cells: [n].concat(S.GROWTH_STATS.map((q) => String(c.growth[k][S.STAT_NAMES[q]][98].p50))) }));
    body.append(card(tx('Level 99 (median)'), tx('Exact distribution of the stat gains (formula $C1:D08B); vitality and IQ (HP / PP) are not decoded yet.'),
      tableView({ head: [''].concat(S.GROWTH_STATS.map((q) => tx(S.STAT_NAMES[q]))), rows })));
  }
  function renderEnemies(body, tools) {
    const c = get(), d = c.d, ne = DT.TABLES.enemy.count;
    const metrics = [['hp', 'HP'], ['pp', 'PP'], ['exp', 'EXP'], ['money', tx('money')], ['offense', tx('offense')], ['defense', tx('defense')], ['speed', tx('speed')], ['guts', tx('guts')], ['iq', 'IQ']];
    tools.append(el('label', {}, tx('x axis') + ' ', select('stEx', opt.ex, metrics, (v) => { opt.ex = v; render(); })), el('label', {}, tx('y axis') + ' ', select('stEy', opt.ey, metrics, (v) => { opt.ey = v; render(); })));
    const cat = (e) => (c.use[e].spawns.length ? 0 : c.use[e].groups.length || c.use[e].joins.length ? 1 : 2), CATN = [tx('random encounters (in a spawn record)'), tx('scripted battles, bosses or joiners only'), tx('in no enemy group')];
    const logm = (k) => ['hp', 'pp', 'exp', 'money', 'offense', 'defense'].includes(k);
    const pts = [];
    for (let e = 1; e < ne; e++) {
      if (!d.get('enemy', e, 'hp')) continue; const k = cat(e);
      pts.push({ x: d.get('enemy', e, opt.ex), y: d.get('enemy', e, opt.ey), c: k, shape: k, hidden: !!opt.hide['c' + k], onClick: () => selectEnemy(e),
        html: '<b>' + esc(enemyName(d, e)) + '</b> #' + e + '<br>' + opt.ex.toUpperCase() + ' ' + nf(d.get('enemy', e, opt.ex)) + ' · ' + opt.ey.toUpperCase() + ' ' + nf(d.get('enemy', e, opt.ey)) + '<br><span class="hint">' + esc(CATN[k]) + '</span>' });
    }
    const w = Math.min(760, bodyWidth() - 30);
    const sc = scatter({ w, h: 420, pts, xlog: logm(opt.ex), ylog: logm(opt.ey), xlabel: metrics.find((q) => q[0] === opt.ex)[1] + (logm(opt.ex) ? ' (log)' : ''), ylabel: metrics.find((q) => q[0] === opt.ey)[1] + (logm(opt.ey) ? ' (log)' : '') });
    const lg = legend([0, 1, 2].map((k) => [COL.s[k], k, CATN[k] + ' (' + pts.filter((p) => p.c === k).length + ')', 'c' + k]), (key) => { opt.hide[key] = !opt.hide[key]; render(); });
    body.append(card(tx('Enemies'), tx('Every enemy with HP; hover for the name, click for details (side panel). Colour and shape: where the enemy can be met.'), el('div', {}, lg, sc),
      { head: ['#', tx('name'), 'HP', 'PP', 'EXP', tx('money'), tx('offense'), tx('defense'), tx('speed'), tx('where')], rows: pts.map((p, i) => p).map((p) => { const e = +p.html.match(/#(\d+)/)[1]; return { onClick: () => selectEnemy(e), cells: [e, enemyName(d, e), d.get('enemy', e, 'hp'), d.get('enemy', e, 'pp'), d.get('enemy', e, 'exp'), d.get('enemy', e, 'money'), d.get('enemy', e, 'offense'), d.get('enemy', e, 'defense'), d.get('enemy', e, 'speed'), CATN[p.c]] }; }) }, true));
    // best EXP per HP among random encounters
    const eff = []; for (let e = 1; e < ne; e++) if (c.use[e].spawns.length && d.get('enemy', e, 'hp')) eff.push({ e, v: d.get('enemy', e, 'exp') / d.get('enemy', e, 'hp') });
    eff.sort((a, b) => b.v - a.v);
    const top = eff.slice(0, 15).map((q) => ({ label: enemyName(d, q.e), value: q.v, onClick: () => selectEnemy(q.e), html: '<b>' + esc(enemyName(d, q.e)) + '</b><br>' + nf(d.get('enemy', q.e, 'exp')) + ' EXP / ' + nf(d.get('enemy', q.e, 'hp')) + ' HP' }));
    body.append(card(tx('Most EXP per HP (random encounters)'), tx('EXP the enemy gives divided by its HP: the best targets for levelling.'), hbars({ w: Math.min(560, w), rows: top, fmt: (v) => v.toFixed(1) }),
      { head: [tx('name'), 'EXP / HP'], rows: eff.map((q) => ({ onClick: () => selectEnemy(q.e), cells: [enemyName(d, q.e), q.v.toFixed(2)] })) }));
    // resistances
    const RES = [['res0', 'PSI Fire'], ['res1', 'PSI Freeze'], ['res2', 'PSI Flash'], ['res3', tx('Paralysis')], ['res4', tx('Hypnosis')]];
    const rrows = RES.map(([f, n]) => { const p = [0, 0, 0, 0]; for (let e = 1; e < ne; e++) if (d.get('enemy', e, 'hp')) p[Math.min(3, d.get('enemy', e, f))]++; return { label: n, parts: p }; });
    body.append(card(tx('Resistances'), tx('Number of enemies per resistance level (0 = always affected ... 3 = hardly ever).'),
      el('div', {}, legend([0, 1, 2, 3].map((k) => [SEQ[12 - k * 4], 1, tx('level') + ' ' + k])), stacked({ w: Math.min(560, w), rows: rrows, colors: [0, 1, 2, 3].map((k) => SEQ[12 - k * 4]), inkOn: ['#10111a', '#10111a', COL.ink, COL.ink], names: [0, 1, 2, 3].map((k) => tx('level') + ' ' + k) })),
      { head: ['', tx('level') + ' 0', tx('level') + ' 1', tx('level') + ' 2', tx('level') + ' 3'], rows: rrows.map((r) => ({ cells: [r.label].concat(r.parts) })) }));
  }
  function renderParty(body, tools) {
    const c = get(), names = S.GROWTH_STATS.map((q) => [S.STAT_NAMES[q], tx(S.STAT_NAMES[q])]);
    tools.append(el('label', {}, tx('stat') + ' ', select('stStat', opt.stat, names, (v) => { opt.stat = v; render(); })));
    const w = Math.min(760, bodyWidth() - 30), k = opt.stat;
    const series = CHARS.map((n, i) => ({ label: n, c: i, ys: c.growth[i][k].map((x) => x.p50), lo: c.growth[i][k].map((x) => x.p10), hi: c.growth[i][k].map((x) => x.p90) }));
    const tipf = (i) => '<b>' + tx('level') + ' ' + (i + 1) + '</b> · ' + esc(tx(k)) + '<br>' + CHARS.map((n, q) => { const x = c.growth[q][k][i]; return n + ': ' + x.p50 + ' <span class="hint">(' + x.p10 + '-' + x.p90 + ', ' + tx('range') + ' ' + x.min + '-' + x.max + ')</span>'; }).join('<br>');
    body.append(card(tx('Stat growth') + ': ' + tx(k), tx('Median and 10-90 % band of the exact distribution, from level 1 with every stat 2 (seen in the game). Poo joins at level 15; the game\'s own values (31 / 26 / 11 / 6) lie inside the computed range.'),
      lines({ w, h: 380, x0: 1, series, xlabel: tx('level'), ylabel: tx(k), tip: tipf }),
      { head: [tx('level')].concat(CHARS.map((n) => n + ' (10 / 50 / 90 %)')), rows: c.growth[0][k].map((_, i) => ({ cells: [i + 1].concat(CHARS.map((n, q) => { const x = c.growth[q][k][i]; return x.p10 + ' / ' + x.p50 + ' / ' + x.p90; })) })) }, true));
    const es = CHARS.map((n, i) => ({ label: n, c: i, ys: c.exp[i].slice(1) }));
    body.append(card(tx('EXP needed per level'), tx('The EXP table (verified in the game): total EXP at which the character reaches the level.'),
      lines({ w, h: 340, x0: 1, series: es, ylog: true, xlabel: tx('level'), ylabel: 'EXP (log)', tip: (i) => '<b>' + tx('level') + ' ' + (i + 1) + '</b><br>' + CHARS.map((n, q) => n + ': ' + nf(c.exp[q][i + 1])).join('<br>') }),
      { head: [tx('level')].concat(CHARS), rows: c.exp[0].slice(1).map((_, i) => ({ cells: [i + 1].concat(CHARS.map((n, q) => nf(c.exp[q][i + 1]))) })) }, true));
  }
  function renderItems(body) {
    const c = get(), SL = [tx('weapon'), tx('body'), tx('arms'), tx('other')], eq = c.eq.items;
    const users = (u) => DT.describeUsers(u);
    const w = Math.min(380, Math.floor((bodyWidth() - 60) / 2));
    const grid = el('div', { class: 'stgrid' });
    for (let s = 0; s < 4; s++) {
      const it = eq.filter((x) => x.slot === s);
      const pts = it.map((x) => ({ x: x.cost, y: x.bonus, c: 0, hollow: !x.shops.length, onClick: () => host.openData('item', x.id),
        html: '<b>' + esc(x.name) + '</b> #' + x.id + '<br>$' + nf(x.cost) + ' · ' + tx('bonus') + ' ' + x.bonus + '<br>' + esc(users(x.users)) + '<br><span class="hint">' + (x.shops.length ? tx('shops') + ' ' + x.shops.join(', ') : tx('sold in no shop')) + '</span>' }));
      grid.append(el('div', {}, el('h4', {}, SL[s] + ' (' + it.length + ')'), scatter({ w, h: 260, pts, xlabel: tx('price') + ' ($)', ylabel: tx('bonus') })));
    }
    body.append(card(tx('Equipment: price and bonus'), tx('Bonus = the signed first parameter (offense for weapons, defense for the rest). Filled = sold in a shop, hollow = sold nowhere. Click opens the item in the Data tab.'),
      el('div', {}, legend([[COL.s[0], 0, tx('sold in a shop')], [COL.s[0], 0, tx('sold in no shop'), null, true]]), grid),
      { head: ['#', tx('name'), tx('slot'), tx('price'), tx('bonus'), tx('users'), tx('shops')], rows: eq.map((x) => ({ onClick: () => host.openData('item', x.id), cells: [x.id, x.name, SL[x.slot], x.cost, x.bonus, users(x.users), x.shops.join(', ') || '-'] })) }, true));
    // what the shops sell: number of shops per item
    const sold = [...c.eq.sold.entries()].map(([i, sh]) => ({ i, n: sh.length })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 15);
    body.append(card(tx('Sold in the most shops'), '', hbars({ w: 520, rows: sold.map((q) => ({ label: c.d.get('item', q.i, 'name'), value: q.n, onClick: () => host.openData('item', q.i), html: '<b>' + esc(c.d.get('item', q.i, 'name')) + '</b><br>' + tx('shops') + ' ' + c.eq.sold.get(q.i).join(', ') })) })));
  }
  function renderZones(body, tools) {
    const c = get(), d = c.d;
    const MET = [['exp', tx('EXP per battle')], ['money', tx('money per battle')], ['hp', tx('enemy HP per battle')], ['rate', tx('spawn chance %')], ['id', tx('placement id')]];
    tools.append(el('label', {}, tx('colour by') + ' ', select('stZm', opt.zm, MET, (v) => { opt.zm = v; render(); })),
      el('label', { title: tx('which half of each spawn record: before or after its flag, or the flags of a story step (inferred from the debug progress menu)') }, tx('state') + ' ', select('stZst', opt.zst, [['clear', tx('every flag clear')], ['set', tx('every flag set')]].concat(c.story.map((q, k) => ['st' + k, tx('story') + ': ' + storyLabel(k)])), (v) => { opt.zst = v; if (v.startsWith('st')) host.setStory(+v.slice(2)); render(); })),
      check(tx('log scale'), opt.zlog, (v) => { opt.zlog = v; render(); }),
      el('button', { onclick: () => host.showZonesOnMap(opt.zm, opt.zst) }, tx('Show on the map')));
    const state = stateOf(opt.zst), z = zones(opt.zm, state), cs = 4, W = S.ZW * cs, Hh = S.ZH * cs, log = opt.zlog && opt.zm !== 'rate' && opt.zm !== 'id';
    const off = document.createElement('canvas'); off.width = S.ZW; off.height = S.ZH; const og = off.getContext('2d'), img = og.createImageData(S.ZW, S.ZH);
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    for (let i = 0; i < z.v.length; i++) {
      const v = z.v[i]; let col;
      if (Number.isNaN(v)) { img.data.set([0, 0, 0, 0], i * 4); continue; }
      else if (opt.zm === 'id') { const h = (v * 47) % 360; col = rgb(rampColor(0.5)); col = [Math.round(128 + 100 * Math.cos(h * Math.PI / 180)), Math.round(128 + 100 * Math.cos((h - 120) * Math.PI / 180)), Math.round(128 + 100 * Math.cos((h + 120) * Math.PI / 180))]; }
      else col = rgb(rampColor(rampT(v, z.max, log)));
      img.data.set([col[0], col[1], col[2], 255], i * 4);
    }
    og.putImageData(img, 0, 0);
    const recOf = (i) => d.get('cell', i, 'id');
    const thumb = host.worldThumb ? host.worldThumb() : null;
    const draw = (g) => { g.fillStyle = '#0c0d14'; g.fillRect(0, 0, W, Hh); if (thumb) { g.globalAlpha = 0.45; g.imageSmoothingEnabled = true; g.drawImage(thumb, 0, 0, W, Hh); g.globalAlpha = 1; } g.imageSmoothingEnabled = false; g.drawImage(off, 0, 0, W, Hh); };
    const hit = (x, y) => {
      const zx = Math.floor(x / cs), zy = Math.floor(y / cs); if (zx < 0 || zy < 0 || zx >= S.ZW || zy >= S.ZH) return null;
      const i = zy * S.ZW + zx, id = recOf(i);
      let html = tx('zone cell') + ' ' + zx + ', ' + zy + ' · ' + tx('map cell') + ' ' + zx * 2 + ', ' + zy * 2;
      if (id) {
        const s = c.ss.spawns[id], fs = s.halves.length > 1 && (state instanceof Set ? state.has(s.flag) : state), hv = s.halves[fs ? 1 : 0];
        html = '<b>' + tx('spawn record') + ' #' + id + '</b>' + (s.flag ? ' (flag ' + hex(s.flag) + ' ' + (fs ? tx('set') : tx('clear')) + ')' : '') + '<br>' + html + '<br>' + (state instanceof Set && state.has(S.GATE_DONE) ? tx('no spawns: the game is completed (gate $49)') + '<br>' : '') + tx('chance') + ' ' + hv.rate + ' % · EXP ' + nf(hv.exp) + ' · $' + nf(hv.money) + ' · HP ' + nf(hv.hp) + '<br>' +
          hv.groups.map(([g, p]) => Math.round(p * 100) + ' % ' + esc(c.ss.groups[g].enemies.map((e) => enemyName(d, e)).join(', ') || tx('group') + ' ' + g)).join('<br>');
      }
      return { key: i, html, onClick: () => host.goToCell(zx * 2, zy * 2), hl: (g) => { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(zx * cs - 1, zy * cs - 1, cs + 2, cs + 2); } };
    };
    const lg = opt.zm === 'id' ? el('span', { class: 'hint' }, tx('one colour per placement id')) : rampLegend(z.max, log, (v) => (opt.zm === 'rate' ? v + ' %' : short(v)));
    body.append(card(tx('Enemy zones'), tx('The world in 64 x 64 px cells (128 x 160). Expected values per battle from the spawn records (weights x enemy groups; joiners not counted). Hover for the record, click to open the map there.'),
      el('div', {}, lg, chart(W, Hh, draw, hit))));
    // ranking of the spawn records
    const recs = []; c.ss.spawns.forEach((s, i) => s.halves.forEach((hv, h) => { if (hv.cover > 0 && i) recs.push({ i, h, hv }); }));
    const key = opt.zm === 'rate' || opt.zm === 'id' ? 'exp' : opt.zm; recs.sort((a, b) => b.hv[key] - a.hv[key]);
    const firstCell = (i) => { for (let q = 0; q < S.ZW * S.ZH; q++) if (recOf(q) === i) return q; return -1; };
    body.append(card(tx('Spawn records ranked') + ': ' + MET.find((q) => q[0] === key)[1], '', hbars({ w: 520, labelW: 150, rows: recs.slice(0, 18).map((q) => ({ label: '#' + q.i + (q.h ? ' (' + tx('flag set') + ')' : ''), value: q.hv[key], onClick: () => { const f = firstCell(q.i); if (f >= 0) host.goToCell((f % S.ZW) * 2, Math.floor(f / S.ZW) * 2); },
      html: '<b>#' + q.i + '</b> · ' + tx('chance') + ' ' + q.hv.rate + ' %<br>' + q.hv.groups.map(([g, p]) => Math.round(p * 100) + ' % ' + esc(c.ss.groups[g].enemies.map((e) => enemyName(d, e)).join(', '))).join('<br>') })) }),
    { head: ['#', tx('flag'), tx('chance'), 'EXP', tx('money'), 'HP'], rows: recs.map((q) => ({ cells: [q.i + (q.h ? ' *' : ''), c.ss.spawns[q.i].flag ? hex(c.ss.spawns[q.i].flag) : '-', q.hv.rate + ' %', nf(q.hv.exp), nf(q.hv.money), nf(q.hv.hp)] })) }));
  }
  function renderRom(body, tools) {
    const r = romData(), rom = get().d.rom, KN = [tx('not mapped yet (code, graphics, ...)')].concat([tx('data tables'), tx('text'), tx('audio'), tx('map'), tx('compressed graphics')]);
    const KC = [COL.unk].concat(COL.s);
    tools.append(el('label', {}, tx('layout') + ' ', select('stRl', opt.rl, [['banks', tx('one row per bank')], ['hilbert', tx('Hilbert curve')]], (v) => { opt.rl = v; render(); })),
      el('label', {}, tx('colour') + ' ', select('stRm', opt.rm, [['both', tx('known data + entropy')], ['kind', tx('known data')], ['entropy', tx('entropy')], ['free', tx('free space ($00 / $FF runs)')]], (v) => { opt.rm = v; render(); })));
    const pct = (v) => (v / rom.length * 100).toFixed(1) + ' %';
    const tiles = el('div', { class: 'sttiles' }, ...[1, 2, 3, 4, 5].map((k) => tile(pct(r.totals[k]), KN[k], nf(r.totals[k]) + ' ' + tx('bytes'))),
      tile(pct(r.totals[0]), KN[0], nf(r.totals[0]) + ' ' + tx('bytes')), tile(nf(r.freeBytes), tx('bytes of free space'), r.fills.length + ' ' + tx('runs of $00 / $FF >= 256 bytes'), () => { opt.rm = 'free'; render(); }));
    body.append(card(tx('What the editor understands'), tx('Share of the 3 MB ROM that the decoders read (verified formats). The rest is mostly code and graphics not decoded yet.'), tiles, null, true));
    // pixel colours
    const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], KR = KC.map(rgb), GREY = [154, 160, 180];
    const pix = (b) => {
      const e = r.ent[b] / 6, k = r.kind[b];
      if (opt.rm === 'kind') return KR[k];
      if (opt.rm === 'entropy') { const t = Math.min(1, e); return [Math.round(16 + 220 * t), Math.round(17 + 222 * t), Math.round(26 + 225 * t)]; }
      if (opt.rm === 'free') return r.free[b] === 1 ? [46, 200, 120] : r.free[b] === 2 ? [230, 200, 80] : [40, 43, 60];
      const base = k ? KR[k] : GREY, f = 0.25 + 0.75 * Math.min(1, e); return [Math.round(base[0] * f), Math.round(base[1] * f), Math.round(base[2] * f)];
    };
    let W, Hh, toBlock, draw;
    if (opt.rl === 'banks') {
      const L = 44, rowH = 7, cols = 0x10000 / r.B, rows = rom.length / 0x10000;
      W = L + cols; Hh = rows * rowH + 22;
      const off = document.createElement('canvas'); off.width = cols; off.height = rows; const og = off.getContext('2d'), img = og.createImageData(cols, rows);
      for (let b = 0; b < r.nb; b++) img.data.set(pix(b).concat(255), b * 4);
      og.putImageData(img, 0, 0);
      draw = (g) => {
        g.imageSmoothingEnabled = false; g.drawImage(off, L, 0, cols, rows * rowH);
        g.font = '10px monospace'; g.fillStyle = COL.ink2; g.textAlign = 'right'; g.textBaseline = 'middle';
        for (let k = 0; k < rows; k += 2) g.fillText(hex(0xC0 + k), L - 4, k * rowH + rowH / 2);
        g.textAlign = 'center'; g.textBaseline = 'top'; for (let a = 0; a <= 0x10000; a += 0x2000) g.fillText(hex(a === 0x10000 ? 0xFFFF : a, 4), L + Math.min(cols - 1, a / r.B), rows * rowH + 4);
      };
      toBlock = (x, y) => { const cx = Math.floor(x - L), ry = Math.floor(y / rowH); return cx >= 0 && cx < cols && ry >= 0 && ry < rows ? ry * cols + cx : -1; };
    } else {
      const n = 128, sc = 3, per = n * n, sq = rom.length / r.B / per; W = sq * (n * sc + 16); Hh = n * sc + 22;
      const off = document.createElement('canvas'); off.width = sq * n; off.height = n; const og = off.getContext('2d'), img = og.createImageData(sq * n, n), inv = new Int32Array(sq * n * n).fill(-1);
      for (let b = 0; b < r.nb; b++) { const s = Math.floor(b / per), [x, y] = S.hilbert(n, b % per), q = y * sq * n + s * n + x; inv[q] = b; img.data.set(pix(b).concat(255), q * 4); }
      og.putImageData(img, 0, 0);
      draw = (g) => {
        g.imageSmoothingEnabled = false;
        for (let s = 0; s < sq; s++) { g.drawImage(off, s * n, 0, n, n, s * (n * sc + 16), 0, n * sc, n * sc); g.font = '11px monospace'; g.fillStyle = COL.ink2; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(hex(0xC0 + 16 * s) + '-' + hex(0xC0 + 16 * s + 15), s * (n * sc + 16) + n * sc / 2, n * sc + 5); }
      };
      toBlock = (x, y) => { const s = Math.floor(x / (n * sc + 16)), lx = Math.floor((x - s * (n * sc + 16)) / sc), ly = Math.floor(y / sc); return s >= 0 && s < sq && lx >= 0 && lx < n && ly >= 0 && ly < n ? inv[ly * sq * n + s * n + lx] : -1; };
    }
    const hit = (x, y) => {
      const b = toBlock(x, y); if (b < 0) return null;
      const o = b * r.B, ri = r.reg[b], rg = ri >= 0 ? r.regs[ri] : null, cpu = 0xC00000 + o;
      const html = '<b>' + hex(cpu >> 16) + ':' + hex(cpu & 0xFFFF, 4) + '</b> · ' + tx('file') + ' ' + hex(o, 6) + '<br>' + tx('entropy') + ' ' + r.ent[b].toFixed(2) + ' / 6 ' + tx('bits') + (r.free[b] ? ' · ' + tx('free space') + ' (' + (r.free[b] === 1 ? '$00' : '$FF') + ')' : '') +
        '<br>' + (rg ? '<span style="color:' + KC[S.KINDS.indexOf(rg.kind) + 1] + '">■</span> ' + esc(rg.label) : '<span class="hint">' + tx('not mapped yet') + '</span>');
      const ln = rg && rg.link, onClick = !ln ? null : ln.text ? () => host.openText(ln.text) : ln.tab ? () => host.openData(ln.tab, ln.id) : ln.pack != null ? () => host.switchTab('music') : null;
      return { key: b, html, onClick, hl: null };
    };
    const lg = opt.rm === 'free' ? legend([['#2ec878', 1, '$00 ' + tx('runs')], ['#e6c850', 1, '$FF ' + tx('runs')]]) : opt.rm === 'entropy' ? el('span', { class: 'hint' }, tx('dark = repetitive / empty, bright = compressed or random-looking (max 6 bits per 64-byte block)')) : legend([1, 2, 3, 4, 5].map((k) => [KC[k], 1, KN[k]]).concat([[opt.rm === 'both' ? '#9aa0b4' : COL.unk, 1, KN[0]]]));
    body.append(card(tx('ROM map'), tx('Every pixel = 64 bytes. In "known data + entropy" the brightness is the entropy of the block. Hover for the address and the region, click a known region to open it.'), el('div', {}, lg, chart(W, Hh, draw, hit)), null, true));
    // per bank
    const brows = r.banks.map((t, k) => ({ label: hex(0xC0 + k), parts: [1, 2, 3, 4, 5, 0].map((q) => t[q]) }));
    body.append(card(tx('Banks'), tx('Known bytes per 64 KB bank.'), stackCols(brows, [1, 2, 3, 4, 5, 0].map((q) => KC[q === 0 ? 0 : q]), [1, 2, 3, 4, 5, 0].map((q) => KN[q])),
      { head: [tx('bank')].concat([1, 2, 3, 4, 5, 0].map((q) => KN[q])), rows: brows.map((b) => ({ cells: [b.label].concat(b.parts) })) }, true));
  }
  // stacked columns (one per bank)
  function stackCols(rows, colors, names) {
    const cw = 16, Hh = 150, L = 40, W = L + rows.length * cw + 10;
    const geo = rows.map((r) => { const tot = r.parts.reduce((a, b) => a + b, 0) || 1; let y = Hh; return r.parts.map((v, k) => { const h = v / tot * Hh, s = { y: y - h, h, v, k, tot }; y -= h; return s; }); });
    const draw = (g) => {
      g.font = '10px monospace'; g.fillStyle = COL.ink2; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const p of [0, 50, 100]) { const y = 4 + Hh - p / 100 * Hh; g.fillText(p + '%', L - 4, y); g.strokeStyle = COL.grid; g.beginPath(); g.moveTo(L, Math.round(y) + 0.5); g.lineTo(W, Math.round(y) + 0.5); g.stroke(); }
      rows.forEach((r, i) => { for (const s of geo[i]) { if (s.h <= 0) continue; g.fillStyle = colors[s.k]; g.fillRect(L + i * cw, 4 + s.y, cw - 2, Math.max(0, s.h - (s.k === 0 ? 0 : 1))); } if (i % 4 === 0) { g.fillStyle = COL.ink2; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(r.label, L + i * cw, Hh + 8); } });
    };
    const hit = (x) => { const i = Math.floor((x - L) / cw); if (!rows[i]) return null; return { key: i, html: '<b>' + tx('bank') + ' ' + rows[i].label + '</b><br>' + geo[i].map((s) => '<span style="color:' + colors[s.k] + '">■</span> ' + esc(names[s.k]) + ': ' + nf(s.v)).join('<br>'), hl: (g) => { g.strokeStyle = COL.ink; g.lineWidth = 1; g.strokeRect(L + i * cw - 0.5, 3.5, cw - 1, Hh + 1); } }; };
    return el('div', {}, legend(names.map((n, k) => [colors[k], 1, n])), chart(W, Hh + 24, draw, hit));
  }

  // --- frame ------------------------------------------------------------------------------------------------------------
  const RENDER = { overview: renderOverview, enemies: renderEnemies, party: renderParty, items: renderItems, zones: renderZones, rom: renderRom };
  function render() {
    const body = $('stBody'), tools = $('sttools'); if (!body || !tools || !host || !host.model()) return;
    tipOff(); tools.innerHTML = ''; body.innerHTML = '';
    tools.append(el('div', { class: 'grp' }, ...SECTIONS.map(([k, n]) => el('button', { class: k === sec ? 'on' : '', onclick: () => { sec = k; render(); } }, tx(n)))), el('div', { class: 'sep' }));
    const t0 = performance.now();
    try { RENDER[sec](body, tools); } catch (e) { body.append(el('div', { class: 'bad' }, String(e && e.stack || e))); }
    host.msg && host.msg(tx('Stats') + ': ' + tx(SECTIONS.find((q) => q[0] === sec)[1]) + ' (' + Math.round(performance.now() - t0) + ' ms)');
    renderSide();
  }
  function renderSide() {
    const p = $('p-stats'); if (!p) return;
    if (!p.firstChild) p.append(el('div', { id: 'stSide' }), el('div', { id: 'stSel' }));
    const sd = $('stSide'); sd.innerHTML = '';
    sd.append(el('h4', {}, tx('Stats')), el('div', { class: 'hint' }, tx('The big area shows statistics computed from the ROM (with your edits). Every number comes from the decoders that were checked against the game; the formulas are in docs/EDITOR.md "Stats".')),
      el('div', { class: 'row' }, ...SECTIONS.map(([k, n]) => el('button', { class: k === sec ? 'on' : '', onclick: () => { sec = k; render(); } }, tx(n)))));
  }
  function show(on) {
    const wrap = $('statswrap'), mc = $('mapcol'); if (!wrap || !mc) return;
    const ok = !!on && !!host && !!host.model();
    mc.classList.toggle('stats', ok); wrap.hidden = !ok;
    if (ok) render(); else tipOff();
  }
  function init(h) { host = h; }
  function refresh() { const w = $('statswrap'); if (w && !w.hidden) render(); }
  function setStory(k) { story = k; if (k >= 0) opt.zst = 'st' + k; else if (opt.zst.startsWith('st')) opt.zst = 'clear'; }
  root.EBStatsTab = { init, show, refresh, render, zoneColor, zones, storyFlags, storyLabel, setStory, stateOf, get story() { return story; }, get storyCount() { const c = get(); return c ? c.story.length : 0; }, select(s) { sec = s; render(); }, get section() { return sec; }, get cache() { return get(); }, get romData() { return romData(); } };
})(typeof self !== 'undefined' ? self : this);
