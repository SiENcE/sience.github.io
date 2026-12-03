// Data tab: items, enemies, PSI, battle actions and enemy groups (editor/data.js, docs/formats/DATA.md). Exports root.EBDataTab.
// Fields carry a status dot: game = observed in the running game, code = the game code that reads it was found, guess = from the data only, ? = unknown.
(function (root) {
  'use strict';
  const DT = root.EBDATA;
  let app = null, tab = 'item', filter = '', sel = { item: 177, enemy: 64, psi: 1, action: 10, group: 0x1AF, shop: 1, party: 0, growth: 0, exp: 2, place: 1, spawn: 6, groupbg: 0x1AF, bglayer: 5, bgmove: 0x47, bgdist: 0x49 }, builtFor = '';
  const tx = (s) => root.EBI.tx(s);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] === true) e.setAttribute(k, ''); else if (attrs[k] !== false) e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? '' : c));
    return e;
  }
  const hex6 = (a) => '$' + (a >>> 0).toString(16).toUpperCase().padStart(6, '0');
  const GREEK = { 1: 'α', 2: 'β', 3: 'γ', 4: 'σ', 5: 'Ω' };
  const TABS = [['item', 'Items'], ['enemy', 'Enemies'], ['psi', 'PSI'], ['action', 'Battle actions'], ['group', 'Enemy groups'], ['shop', 'Shops'], ['party', 'Party start'], ['growth', 'Stat growth'], ['exp', 'EXP levels'], ['place', 'Places'], ['spawn', 'Enemy spawns'], ['groupbg', 'Battle backgrounds'], ['bglayer', 'BG layers'], ['bgmove', 'BG movement'], ['bgdist', 'BG distortion']];
  const CHARS = ['Ness', 'Paula', 'Jeff', 'Poo'];
  const STATUS = { game: 'observed in the running game', code: 'the game code that reads it was found', guess: 'guessed from the data only', unknown: 'purpose unknown' };

  // field metadata: label, status, optional kind ('ref:item', 'ref:action', 'enum:NAME', 'users', 'type', 'ptr'), note
  const M = {
    item: {
      name: ['name', 'game'], type: ['type', 'code', 'type'], cost: ['price', 'guess'], users: ['who can use it', 'guess', 'users'], action: ['battle action', 'code', 'ref:action'],
      p0: ['strength (equipment: signed bonus)', 'code'], p1: ['parameter 1', 'unknown'], p2: ['parameter 2', 'unknown'], p3: ['parameter 3', 'unknown'], help: ['help text (Help!)', 'game', 'ptr'],
    },
    enemy: {
      the: ['"The" before the name', 'code', 'enum:YESNO'], name: ['name', 'game'], gender: ['gender', 'guess', 'enum:GENDERS'], kind: ['kind', 'guess', 'enum:KINDS'], sprite: ['battle sprite', 'code'],
      overworld: ['overworld sprite', 'guess'], flags: ['flags', 'unknown'], hp: ['HP', 'game'], pp: ['PP', 'game'], exp: ['EXP', 'game'], money: ['money', 'game'], u43: ['unknown 43', 'unknown'],
      encounter: ['encounter text', 'game', 'ptr'], death: ['defeat text', 'game', 'ptr'], palette: ['battle palette', 'code'], u54: ['unknown 54', 'unknown'], music: ['battle music', 'code'],
      offense: ['offense', 'code'], defense: ['defense', 'code'], speed: ['speed', 'code'], guts: ['guts', 'code'], iq: ['IQ', 'code'],
      res0: ['PSI Fire resistance (0 weak - 3 strong)', 'code'], res1: ['PSI Freeze resistance (0-3)', 'code'], res2: ['PSI Flash resistance (0-3)', 'code'], res3: ['Paralysis resistance (0-3)', 'code'], res4: ['Hypnosis resistance (0-3; Brain Shock = 3 - this)', 'code'],
      miss: ['miss rate (of 16)', 'code'], order: ['action order', 'code'], act0: ['action 1', 'code', 'ref:action'], act1: ['action 2', 'code', 'ref:action'], act2: ['action 3', 'code', 'ref:action'],
      act3: ['action 4', 'code', 'ref:action'], final: ['final action', 'guess', 'ref:action'], arg0: ['action 1 argument', 'code'], arg1: ['action 2 argument', 'code'], arg2: ['action 3 argument', 'code'],
      arg3: ['action 4 argument', 'code'], farg: ['final action argument', 'guess'], u85: ['unknown 85', 'unknown'], u86: ['unknown 86', 'unknown'], droprate: ['item drop rate (0-7)', 'code'],
      drop: ['item dropped', 'code', 'ref:item'], u89: ['unknown 89', 'unknown'], u90: ['unknown 90', 'unknown'], u91: ['unknown 91', 'unknown'], u92: ['unknown 92', 'unknown'], u93: ['unknown 93', 'unknown'],
    },
    action: { direction: ['direction', 'code', 'enum:DIRECTIONS'], target: ['target', 'code', 'enum:TARGETS'], kind: ['kind', 'code'], pp: ['PP cost', 'code'], text: ['battle text', 'game', 'ptr'], code: ['effect code', 'code', 'ptr'] },
    psi: { group: ['PSI group', 'guess'], level: ['level (1 α, 2 β, 3 γ, 4 σ, 5 Ω)', 'guess', 'enum:PSI_LEVELS'], category: ['category', 'guess', 'enum:PSI_CATEGORIES'], u3: ['unknown 3', 'unknown'],
      action: ['battle action', 'guess', 'ref:action'], ness: ['Ness learns at level', 'code'], paula: ['Paula learns at level', 'code'], poo: ['Poo learns at level', 'code'], u9: ['unknown 9', 'unknown'],
      u10: ['unknown 10', 'unknown'], text: ['help text', 'guess', 'ptr'] },
    shop: { s0: ['slot 1', 'code', 'ref:item'], s1: ['slot 2', 'code', 'ref:item'], s2: ['slot 3', 'code', 'ref:item'], s3: ['slot 4', 'code', 'ref:item'], s4: ['slot 5', 'code', 'ref:item'],
      s5: ['slot 6', 'code', 'ref:item'], s6: ['slot 7', 'code', 'ref:item'] },
    party: { u0: ['unknown 0 (Ness record: 1015)', 'unknown'], u2: ['unknown 2 (Ness record: 138)', 'unknown'], money: ['start money (Ness record only)', 'game'], level: ['start level', 'game'], u8: ['unknown 8', 'unknown'],
      i0: ['item 1', 'game', 'ref:item'], i1: ['item 2', 'game', 'ref:item'], i2: ['item 3', 'game', 'ref:item'], i3: ['item 4', 'game', 'ref:item'], i4: ['item 5', 'game', 'ref:item'],
      i5: ['item 6', 'game', 'ref:item'], i6: ['item 7', 'game', 'ref:item'], i7: ['item 8', 'game', 'ref:item'], i8: ['item 9', 'game', 'ref:item'], i9: ['item 10', 'game', 'ref:item'] },
    growth: { offense: ['offense growth', 'game'], defense: ['defense growth', 'game'], speed: ['speed growth', 'game'], guts: ['guts growth', 'game'], vitality: ['vitality growth', 'code'], iq: ['IQ growth', 'code'], luck: ['luck growth', 'game'] },
    exp: { exp: ['EXP needed for this level', 'game'] },
    spawn: Object.assign({ flag: ['event flag', 'code', 'flag'], rate: ['spawn chance %', 'game'], rateflag: ['spawn chance % after the flag', 'code'] },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ ['w' + k]: ['weight ' + (k + 1), 'game'], ['g' + k]: ['enemy group ' + (k + 1), 'game', 'ref:group'] }))),
    place: { name: ['name', 'code'], flag: ['event flag', 'guess'], x: ['x', 'unknown'], y: ['y', 'unknown'] },
    group: { list: ['enemy list', 'code', 'ptr'], b4: ['unknown 4', 'unknown'], b5: ['unknown 5', 'unknown'], b6: ['unknown 6', 'unknown'], b7: ['letterbox (0 full screen, 1-3 narrower)', 'game', 'enum:LETTERBOX'] },
    // battle backgrounds (docs/formats/BATTLEBG.md)
    groupbg: { l1: ['background layer 1', 'game', 'ref:bglayer'], l2: ['background layer 2 (0 = none)', 'game', 'ref:bglayer'] },
    bglayer: Object.assign({ gfx: ['graphics / arrangement', 'game'], pal: ['palette', 'game'], bpp: ['bits per pixel', 'game', 'enum:BPP'], cycle: ['palette cycle', 'game', 'enum:CYCLES'],
      c1a: ['cycle range 1: first colour', 'game'], c1b: ['cycle range 1: last colour', 'game'], c2a: ['cycle range 2: first colour', 'game'], c2b: ['cycle range 2: last colour', 'game'], speed: ['cycle speed (frames per step)', 'game'] },
    ...[0, 1, 2, 3].map((k) => ({ ['m' + k]: ['movement ' + (k + 1), 'game', 'ref:bgmove'], ['d' + k]: ['distortion ' + (k + 1), 'game', 'ref:bgdist'] }))),
    bgmove: { dur: ['duration (frames, 0 = forever)', 'game'], hv: ['h velocity (8.8, signed)', 'game', 's88'], vv: ['v velocity (8.8, signed)', 'game', 's88'], ha: ['h acceleration (8.8, signed)', 'game', 's88'], va: ['v acceleration (8.8, signed)', 'game', 's88'] },
    bgdist: { dur: ['duration (frames, 0 = forever)', 'game'], type: ['type', 'game', 'enum:DTYPES'], freq: ['frequency (8.8 phase step per line)', 'game', 's88'], amp: ['amplitude (8.8)', 'game', 's88'],
      phase: ['start phase', 'game'], comp: ['compression (type 3 / 4)', 'game', 's88'], facc: ['frequency acceleration', 'game', 's88'], aacc: ['amplitude acceleration', 'game', 's88'], speed: ['speed (phase step per frame)', 'game'], cacc: ['compression acceleration', 'game', 's88'] },
  };
  const ENUMS = { LETTERBOX: { 0: 'full screen', 1: 'rows 47-175', 2: 'rows 57-165', 3: 'rows 67-155' }, BPP: { 2: '2 bpp (two-layer backgrounds)', 4: '4 bpp' },
    CYCLES: { 0: 'none', 1: 'rotate range 1', 2: 'rotate both ranges', 3: 'mirror range 1' }, DTYPES: { 0: 'none', 1: 'horizontal wave', 2: 'horizontal, interlaced', 3: 'vertical compression', 4: 'interlaced from the vertical value' },
    YESNO: { 0: 'no', 1: 'yes' }, GENDERS: DT.GENDERS, KINDS: DT.KINDS, DIRECTIONS: DT.DIRECTIONS, TARGETS: DT.TARGETS, PSI_LEVELS: DT.PSI_LEVELS, PSI_CATEGORIES: DT.PSI_CATEGORIES };

  const model = () => app.model();
  const dat = () => model().data;
  const expTitle = (i) => CHARS[Math.floor(i / 100)] + ' level ' + (i % 100);
  const shopItems = (i) => [0, 1, 2, 3, 4, 5, 6].map((k) => dat().get('shop', i, 's' + k)).filter((v) => v).map((v) => dat().get('item', v, 'name'));
  const bgName = (t, i) => (t === 'groupbg' ? 'group ' + i : t === 'bglayer' ? 'layer ' + i : t === 'bgmove' ? 'movement ' + i : 'distortion ' + i);
  const nm = (t, i) => (t in BGROWS ? bgName(t, i) : t === 'psi' ? psiTitle(i) : t === 'action' ? 'action ' + i : t === 'group' ? 'group ' + i : t === 'shop' ? 'shop ' + i : t === 'spawn' ? 'placement ' + i : t === 'party' || t === 'growth' ? CHARS[i] : t === 'exp' ? expTitle(i) : dat().get(t, i, 'name'));
  function psiTitle(i) { const r = dat().record('psi', i); return r.group >= 1 && r.group <= 17 ? dat().psiName(r.group - 1).trim().replace(/^PSI\(\?\?\?\?\)$/, 'PSI [favorite thing]') + ' ' + (GREEK[r.level] || r.level) : '-'; }
  function groupSummary(g) { return dat().groupList(g).map(([c, e]) => (c ? c + ' x ' : '(joins) ') + dat().get('enemy', e, 'name')).join(', '); }
  function itemClass(r) { return tx(DT.describeType(r.type)); }
  const s88 = (v) => { const x = v & 0x8000 ? v - 0x10000 : v; return (x / 256).toFixed(2); };
  const BGROWS = {
    groupbg: (i) => { const r = dat().record('groupbg', i); return [i, groupSummary(i) || '-', 'BG ' + r.l1 + (r.l2 ? ' + ' + r.l2 : ''), '']; },
    bglayer: (i) => { const r = dat().record('bglayer', i); return [i, 'gfx ' + r.gfx + ' / pal ' + r.pal, r.bpp + ' bpp', [r.d0, r.d1, r.d2, r.d3].filter((v) => v).length + ' ' + tx('distortions')]; },
    bgmove: (i) => { const r = dat().record('bgmove', i); return [i, 'h ' + s88(r.hv) + ' v ' + s88(r.vv), r.dur ? r.dur + ' f' : '∞', '']; },
    bgdist: (i) => { const r = dat().record('bgdist', i); return [i, tx(ENUMS.DTYPES[r.type] || '?'), 'amp ' + s88(r.amp), r.dur ? r.dur + ' f' : '∞']; },
  };
  const rows = {
    groupbg: BGROWS.groupbg, bglayer: BGROWS.bglayer, bgmove: BGROWS.bgmove, bgdist: BGROWS.bgdist,
    item: (i) => { const r = dat().record('item', i); return [i, r.name, itemClass(r), r.cost]; },
    enemy: (i) => { const r = dat().record('enemy', i); return [i, r.name, 'HP ' + r.hp, 'EXP ' + r.exp]; },
    psi: (i) => { const r = dat().record('psi', i); return [i, psiTitle(i), r.category in DT.PSI_CATEGORIES ? tx(DT.PSI_CATEGORIES[r.category]) : '', 'PP ' + dat().get('action', r.action, 'pp')]; },
    action: (i) => { const r = dat().record('action', i); return [i, tx(DT.DIRECTIONS[r.direction] || '?') + ' / ' + tx(DT.TARGETS[r.target] || '?'), 'PP ' + r.pp, hex6(r.text & 0xFFFFFF)]; },
    group: (i) => [i, groupSummary(i), '', ''],
    shop: (i) => [i, shopItems(i).join(', ') || tx('(empty)'), '', ''],
    party: (i) => [i, CHARS[i], 'Lv ' + dat().get('party', i, 'level'), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => dat().get('party', i, 'i' + k)).filter((v) => v).map((v) => dat().get('item', v, 'name')).join(', ')],
    growth: (i) => [i, CHARS[i], [0, 1, 2, 3, 4, 5, 6].map((k) => dat().get('growth', i, ['offense', 'defense', 'speed', 'guts', 'vitality', 'iq', 'luck'][k])).join(' / '), ''],
    exp: (i) => [i, expTitle(i), String(dat().get('exp', i, 'exp')), ''],
    spawn: (i) => { const r = dat().record('spawn', i); return [i, Object.keys(r).filter((k) => k[0] === 'g').map((k) => dat().get('enemy', dat().groupList(r[k])[0][1], 'name')).join(', ') || tx('(no enemies)'), r.rate + ' %', r.flag ? 'flag ' + hex6(r.flag).slice(3) : '']; },
    place: (i) => [i, dat().get('place', i, 'name') || tx('(unnamed)'), 'flag ' + dat().get('place', i, 'flag'), ''],
  };
  const first = { groupbg: 0, bglayer: 0, bgmove: 0, bgdist: 0, spawn: 1, item: 1, enemy: 1, psi: 1, action: 0, group: 0, shop: 0, party: 0, growth: 0, exp: 0, place: 0 };
  const last = (t) => (t === 'psi' ? 52 : DT.TABLES[t].count - 1);
  const zoneCount = (id) => { let n = 0; for (let k = 0; k < 20480; k++) if (dat().get('cell', k, 'id') === id) n++; return n; };

  function matches(t, i, q) {
    if (!q) return true;
    if (/^#?\d+$/.test(q)) return String(i) === q.replace('#', '');
    const r = rows[t](i); return r.slice(1).join(' ').toLowerCase().includes(q);
  }
  function open(t, i) { if (!model()) return; tab = t; sel[t] = i; filter = ''; app.switchTab('data'); refresh(true); const li = document.querySelector('#dtList tr.sel'); if (li) li.scrollIntoView({ block: 'nearest' }); }

  // ---------------------------------------------------------------- the properties box
  function statusDot(s) { return el('span', { class: 'sd ' + s, title: tx(STATUS[s]) }, '●'); }
  function commit(t, i, f, v, redraw) {
    const why = model().setField(t, i, f, v);
    if (why) app.msg(tx('Refused: ') + tx(why), 'warn'); else app.msg('');
    app.changed(); if (redraw || why) refresh(true);
  }
  function control(t, i, x, meta, cur) {
    const base = model().baseData.get(t, i, x.name), kind = meta[2] || '';
    const mark = (e) => { if (cur !== base) e.classList.add('edited'); return e; };
    if (x.kind === 'text') {
      const inp = el('input', { type: 'text', maxlength: 24, value: cur, size: 26 });
      inp.addEventListener('change', () => commit(t, i, x.name, inp.value, true)); return mark(inp);
    }
    if (x.kind === 'ptr') {
      const inp = el('input', { type: 'text', size: 9, value: hex6(cur & 0xFFFFFF) });
      inp.addEventListener('change', () => { const v = parseInt(inp.value.replace(/^\$/, ''), 16); commit(t, i, x.name, Number.isNaN(v) ? -1 : v, true); });
      return mark(inp);
    }
    if (kind.startsWith('enum:')) {
      const en = ENUMS[kind.slice(5)], sl = el('select', {});
      const keys = Object.keys(en).map(Number); if (!keys.includes(cur)) keys.push(cur);
      for (const k of keys.sort((a, b) => a - b)) sl.append(el('option', { value: k, selected: k === cur }, k + ' ' + (en[k] ? tx(en[k]) : '?')));
      sl.addEventListener('change', () => commit(t, i, x.name, +sl.value, true)); return mark(sl);
    }
    if (kind === 'users') {
      const w = el('span', {});
      for (const [bit, name] of DT.USERS) {
        const cb = el('input', { type: 'checkbox', checked: !!(cur & bit) }); cb.addEventListener('change', () => commit(t, i, x.name, cb.checked ? cur | bit : cur & ~bit, true));
        w.append(el('label', { style: 'margin-right:6px;cursor:pointer' }, cb, name));
      }
      w.append(el('span', { class: 'hint' }, ' $' + cur.toString(16).toUpperCase().padStart(2, '0'))); return mark(w);
    }
    const lim = (DT.LIMITS[t] || {})[x.name], max = lim !== undefined ? lim : Math.pow(256, x.size) - 1;
    const inp = el('input', { type: 'number', class: 'num', min: 0, max, value: cur });
    inp.addEventListener('change', () => commit(t, i, x.name, inp.value === '' ? -1 : +inp.value, true)); return mark(inp);
  }
  // What the flags of the spawn records / the spawn gates mean (inferred from the texts that set and test them, DATA.md "Flags"); the story step = the debug progress menu.
  const FLAG_NOTES = {
    0x0B: 'story lock: set at the start of cutscene sequences, cleared afterwards (gate: no spawns while set)', 0x49: 'game completed: set by the ending script (gate: no spawns afterwards)',
    0x0E: 'Threed: the zombie tent texts test it', 0x0F: 'set in the scene where a kidnapper apologises; the wild-animals text shows while set', 0x11: 'set when Poo goes to learn Starstorm',
    0x39: 'Fourside department store (the announcement scene sets it)', 0x40: 'Frank of the Sharks is beaten', 0x47: 'set in the Master Belch scene', 0x7E: 'Stonehenge base cleared (Starman DX)',
    0x84: 'late game, just before the ending steps', 0xAF: 'set when the pencil-eraser machine is ready, cleared when the cabin key is given', 0x11A: 'set at story step 0x2A' };
  function extras(t, i, x, meta, cur) {
    const out = [], kind = meta[2] || '';
    if (kind === 'ref:action') out.push(el('a', { class: 'lnk', onclick: () => open('action', cur) }, '→ ' + tx('action') + ' ' + cur + ' (PP ' + (cur < 318 ? dat().get('action', cur, 'pp') : '?') + ')'));
    if (kind === 'ref:item') out.push(cur ? el('a', { class: 'lnk', onclick: () => open('item', cur) }, '→ ' + (cur < 254 ? dat().get('item', cur, 'name') : '?')) : el('span', { class: 'hint' }, tx('nothing')));
    if (kind === 'ref:bglayer' || kind === 'ref:bgmove' || kind === 'ref:bgdist') { const lt = kind.slice(4); out.push(cur ? el('a', { class: 'lnk', onclick: () => open(lt, cur) }, '→ ' + bgName(lt, cur)) : el('span', { class: 'hint' }, tx('none'))); }
    if (kind === 's88') out.push(el('span', { class: 'hint' }, '= ' + s88(cur)));
    if (kind === 'ref:group') out.push(el('a', { class: 'lnk', onclick: () => open('group', cur) }, '→ ' + groupSummary(cur)));
    if (kind === 'flag' && cur) {
      const st = new EBT.EbText(model().base).stepOf(cur), nt = FLAG_NOTES[cur];
      out.push(el('span', { class: 'hint' }, '0x' + cur.toString(16).toUpperCase() + (st !== null ? ' · ' + tx('story step') + ' 0x' + st.toString(16).toUpperCase() + ' / 0x44' : '') + (nt ? ' · ' + tx(nt) : '')));
    }
    if (kind === 'type') out.push(el('span', { class: 'hint' }, itemClass({ type: cur })));
    if (x.kind === 'ptr' && !(t === 'action' && x.name === 'code') && !(t === 'group') && cur) out.push(el('button', { onclick: () => app.openText(cur & 0xFFFFFF) }, tx('Show text')));
    return out;
  }
  function recordBox(t, i) {
    const m = model(), b = el('div', { class: 'props' }), edited = m.recEdited(t, i);
    b.append(el('h4', {}, tx(TABS.find((q) => q[0] === t)[1]) + ' ' + i + ': ' + nm(t, i) + (edited ? ' ●' : '')));
    if (t === 'shop') {
      const cl = clerks()[i] || [], box = el('div', { class: 'fld' }, el('label', {}, tx('clerks')), el('div', { class: 'v' }));
      for (const n of cl.slice(0, 40)) box.lastChild.append(el('a', { class: 'chip', title: tx('find the placements of this NPC'), onclick: () => app.findNpc(n) }, 'NPC ' + n));
      if (cl.length > 40) box.lastChild.append(' +' + (cl.length - 40));
      if (!cl.length) box.lastChild.append(el('span', { class: 'hint' }, tx('no NPC text opens this list')));
      b.append(box);
    }
    if (t === 'group') {
      const gl = dat().groupList(i), box = el('div', { class: 'fld' }, el('label', {}, tx('enemies')), el('div', { class: 'v' }));
      for (const [c, e] of gl) box.lastChild.append(el('a', { class: 'chip', onclick: () => open('enemy', e) }, (c ? c + ' x ' : tx('joins') + ': ') + dat().get('enemy', e, 'name')));
      b.append(box);
    }
    if (t === 'group' || t === 'groupbg' || t === 'bglayer') b.append(el('div', { class: 'acts' }, el('button', { onclick: () => app.showBattle(t === 'bglayer' ? { layer: i } : { group: i }) }, tx('Show in the Battle tab'))));
    if (t === 'psi') {
      const r = dat().record('psi', i), pp = dat().get('action', r.action, 'pp');
      b.append(el('div', { class: 'fld' }, el('label', {}, tx('PP cost')), el('div', { class: 'v' }, String(pp), ' ', el('span', { class: 'hint' }, '(' + tx('from the battle action') + ')'))));
    }
    if (t === 'spawn') b.append(el('div', { class: 'hint' }, tx('Used on') + ' ' + zoneCount(i) + ' ' + tx('map cells of 64 x 64 px (Enemy zones overlay on the map, key E). Per check the game rolls the chance; then a number 0-7 against the weights (8 more once the flag is set).')));
    const sp = el('div', { class: 'hint' }); b.append(sp);
    for (const x of DT.FIELDS[t]) {
      if (!dat().has(t, i, x.name)) continue;
      const meta = M[t][x.name] || [x.name, 'unknown'], cur = dat().get(t, i, x.name);
      b.append(el('div', { class: 'fld' }, el('label', { title: x.name + ' @' + x.off + ' (' + x.size + ')' }, tx(meta[0])), el('div', { class: 'v' }, control(t, i, x, meta, cur), ' ', statusDot(meta[1]), ' ', ...extras(t, i, x, meta, cur))));
    }
    // links to the other tables
    const links = [];
    if (t === 'item') for (let e = 1; e < 231; e++) if (dat().get('enemy', e, 'drop') === i && dat().get('enemy', e, 'droprate') >= 0) links.push(['enemy', e, dat().get('enemy', e, 'name')]);
    if (t === 'group') for (let k = 1; k < 203; k++) if (Object.keys(dat().record('spawn', k)).some((f) => f[0] === 'g' && dat().get('spawn', k, f) === i)) links.push(['spawn', k, 'placement ' + k]);
    if (t === 'item') {
      for (let sh = 0; sh < 66; sh++) if ([0, 1, 2, 3, 4, 5, 6].some((k) => dat().get('shop', sh, 's' + k) === i)) links.push(['shop', sh, 'shop ' + sh + ' (' + tx('sells it') + ')']);
      for (let c = 0; c < 4; c++) if ([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].some((k) => dat().get('party', c, 'i' + k) === i)) links.push(['party', c, CHARS[c] + ' (' + tx('starts with it') + ')']);
    }
    if (t === 'enemy') for (let g = 0; g < 484; g++) if (dat().groupList(g).some((q) => q[1] === i)) links.push(['group', g, 'group ' + g]);
    if (t === 'bglayer') for (let g = 0; g < 484; g++) if (dat().get('groupbg', g, 'l1') === i || dat().get('groupbg', g, 'l2') === i) links.push(['groupbg', g, 'group ' + g]);
    if (t === 'bgmove' || t === 'bgdist') { const f = t === 'bgmove' ? 'm' : 'd'; for (let k = 1; k < 327; k++) if ([0, 1, 2, 3].some((q) => dat().get('bglayer', k, f + q) === i)) links.push(['bglayer', k, 'layer ' + k]); }
    if (t === 'action') {
      for (let k = 1; k < 254; k++) if (dat().get('item', k, 'action') === i && (dat().get('item', k, 'type') & 0x30) >= 0x20) links.push(['item', k, dat().get('item', k, 'name')]);
      for (let k = 1; k < 53; k++) if (dat().get('psi', k, 'action') === i) links.push(['psi', k, psiTitle(k)]);
      for (let e = 1; e < 231; e++) if (['act0', 'act1', 'act2', 'act3', 'final'].some((f) => dat().get('enemy', e, f) === i)) links.push(['enemy', e, dat().get('enemy', e, 'name')]);
    }
    if (links.length) {
      const box = el('div', { class: 'fld' }, el('label', {}, tx(t === 'item' ? 'found in' : t === 'enemy' ? 'appears in' : 'used by')), el('div', { class: 'v' }));
      for (const [lt, li, name] of links.slice(0, 60)) box.lastChild.append(el('a', { class: 'chip', onclick: () => open(lt, li) }, name));
      if (links.length > 60) box.lastChild.append(' +' + (links.length - 60));
      b.append(box);
    }
    b.append(el('div', { class: 'acts' }, el('button', { disabled: !edited, onclick: () => { m.resetRecord(t, i); app.changed(); refresh(true); } }, tx('Reset record'))));
    b.append(el('div', { class: 'hint' }, tx('Dots: ●'), ' ', statusDot('game'), tx('observed in the game'), ' ', statusDot('code'), tx('game code found'), ' ', statusDot('guess'), tx('guessed'), ' ', statusDot('unknown'), tx('unknown')));
    return b;
  }

  // ---------------------------------------------------------------- the pane
  function refresh(force) {
    const p = document.getElementById('p-data'); if (!p) return;
    if (!model()) { p.textContent = ''; return; }
    if (!force && !p.classList.contains('on')) return;
    const keep = p.querySelector('#dtFilter') && document.activeElement && document.activeElement.id === 'dtFilter';
    if (keep) return;
    p.textContent = '';
    p.append(el('div', { class: 'hint' }, tx('Game data tables decoded from the ROM. Numbers, names and text pointers can be edited; every value stays the same size, so nothing has to move.')));
    const nav = el('div', { class: 'row' });
    for (const [k, label] of TABS) nav.append(el('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; filter = ''; refresh(true); } }, tx(label)));
    p.append(nav);
    const fin = el('input', { type: 'text', id: 'dtFilter', placeholder: tx('search name or #id'), value: filter, style: 'flex:1' });
    fin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { filter = fin.value.trim().toLowerCase(); refresh(true); } });
    p.append(el('div', { class: 'row' }, fin, el('button', { onclick: () => { filter = fin.value.trim().toLowerCase(); refresh(true); } }, tx('Find'))));
    const tb = el('tbody'); let n = 0, shown = 0;
    for (let i = first[tab]; i <= last(tab); i++) {
      if (!matches(tab, i, filter)) continue; n++; if (shown >= 500) continue; shown++;
      const r = rows[tab](i), edited = model().recEdited(tab, i);
      tb.append(el('tr', { class: i === sel[tab] ? 'sel' : '', onclick: () => { sel[tab] = i; refresh(true); } }, ...r.map((c, k) => el('td', {}, (k === 1 && edited ? '● ' : '') + c))));
    }
    p.append(el('div', { id: 'dtList' }, el('table', {}, tb)), el('div', { class: 'hint' }, n + ' ' + tx('matches') + (n > shown ? ' (' + tx('first 500 shown') + ')' : '')));
    p.append(recordBox(tab, sel[tab]));
  }
  // links from text codes: item ids (1C 05, 1D xx) and enemy groups (1F 23)
  function linkFor(i) {
    if (!model() || i.kind !== 'cc') return null;
    if (i.code === 0x1C && i.sub === 0x05 && i.vals[0] > 0 && i.vals[0] < 254) return { tab: 'item', id: i.vals[0] };
    if (i.code === 0x1D && [0, 1, 4, 5].includes(i.sub) && i.vals[1] > 0 && i.vals[1] < 254) return { tab: 'item', id: i.vals[1] };
    if (i.code === 0x1F && i.sub === 0x23 && i.vals[0] < 484) return { tab: 'group', id: i.vals[0] };
    if (i.code === 0x1A && i.sub === 0x06 && i.vals[0] < 66) return { tab: 'shop', id: i.vals[0] };
    return null;
  }
  function labelFor(l) { return l.tab === 'item' ? dat().get('item', l.id, 'name') : l.tab === 'shop' ? tx('shop') + ' ' + l.id + ': ' + shopItems(l.id).join(', ') : tx('enemy group') + ' ' + l.id; }
  // shop id -> [NPC ids] (the clerk's text sets a flag, the dispatcher $C5:D5AB maps it to [1A 06 N]; tools/eb_shop.py), built once per loaded ROM
  let clerkMap = null, clerkBase = null;
  function clerks() {
    const m = model(); if (clerkMap && clerkBase === m.base) return clerkMap;
    const t = new EBT.EbText(m.base); clerkMap = {}; clerkBase = m.base;
    for (let n = 0; n < m.npcN; n++) { const c = m.npcs.npcConfig(n); if (c.text && c.text < 0x1000000) for (const sh of t.shopsOf(c.text)) (clerkMap[sh] = clerkMap[sh] || []).push(n); }
    return clerkMap;
  }
  function shopsOfNpc(n) { const r = []; const c = clerks(); for (const k of Object.keys(c)) if (c[k].includes(n)) r.push(+k); return r; }
  function init(a) { app = a; }
  root.EBDataTab = { init, refresh, open, linkFor, labelFor, shopsOfNpc };
})(typeof self !== 'undefined' ? self : this);
