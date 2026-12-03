// UI of the Shadowrun editor: header actions, tabs (dialogs, actions, text, maps and world map from mapstab.js /
// worldtab.js, tiles, code, problems, info), undo / redo,
// project / ROM / IPS saving. Data: SRD (data.js), edits: SRE (edits.js), builder: SRB (build.js), disassembler: SRM
// (m68k.js, symbols.js), tiles: SRG (gfx.js), language: SRI (i18n.js).
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const D = window.SRD, E_ = window.SRE, B = window.SRB, G = window.SRG, I = window.SRI;
  const hex = (v, n) => D.hex(v, n);
  const tx = s => I.tx(s);
  const A6 = a => '$' + hex(a, 6);

  // tiny DOM builder: h('div', {class: 'x', onclick: f}, 'text', child, [more])
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e[k] = v;
      else if (k in e && typeof e[k] !== 'function' && k !== 'list') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    const add = c => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else e.append(c instanceof Node ? c : String(c)); };
    kids.forEach(add);
    return e;
  }
  const lnk = (label, fn, title) => h('a', { class: 'lnk', onclick: fn, title }, label);

  const PAGE = 300;
  const fresh = () => ({
    dlg: { node: null, hist: [], q: '', all: false, n: PAGE },
    text: { sel: null, q: '', filter: 'all', n: PAGE },
    tiles: { addr: 0x60000, cols: 16, rows: 24, scale: 3, pal: null, bw: 1, bh: 1, mode: 'set', set: 0, area: 0, line: 'used', zoom: 2, grid: false, tile: null, block: null, entry: null, colour: 1, paintLine: null, clip: null },
    code: { addr: 0x1F246, n: 200, hist: [], callers: false },
    act: { q: '', group: 'all', flag: null },
    map: { area: 2, zoom: 0.5, back: true, front: true, coll: false, doors: true, grid: false, tool: 'look', block: 0, blockPage: 0, filter: 'all', mark: null, door: null, rect: null, painting: false },
    world: { sel: null, s: null, x: 0, y: 0, only: false, thumbs: true, show: { door: true, edge: true, link: true, floor: true, travel: true } },
  });
  const st = Object.assign({ tab: 'dialogs', rom: null, E: null, P: null, fileName: '', savedSnap: '', lastBuild: null, problems: [] }, fresh());

  function status(msg, cls) { const s = $('status'); s.textContent = msg; s.className = cls || ''; s.title = msg; }
  const snap = () => st.E ? JSON.stringify(st.E.edits) : '';
  const dirty = () => !!st.E && snap() !== st.savedSnap;

  // ============================================================================================ loading
  function loadFile(file) {
    if (/\.json$/i.test(file.name)) { if (st.E) readProjectFile(file); else status(tx('Load a ROM first'), 'warn'); return; }
    file.arrayBuffer().then(buf => openRom(buf, file.name), err => status(String(err), 'bad'));
  }
  function openRom(buf, name) {
    const id = D.identify(buf);
    if (!id.ok) {
      const msg = tx('This is not a supported ROM') + ' (' + name + '):\n' + id.problems.map(p => '• ' + p).join('\n');
      $('welcomeErr').textContent = msg;
      status(msg.replace(/\n/g, ' '), 'bad');
      return false;
    }
    if (dirty() && !confirm(tx('Discard the unsaved edits and load the new ROM?'))) return false;
    const t0 = performance.now();
    const P = D.parse(id.rom), E = E_.create(id.rom, P);
    Object.assign(st, fresh(), { rom: id.rom, region: id.region, P, E, fileName: name, lastBuild: null, codeSyms: null, codeXref: null, loads: null, flagRefs: null });
    st.dlg.node = P.roots.includes(0x0F4AFC) ? 0x0F4AFC : P.roots[0];
    st.text.sel = P.order[0];
    E.listeners.push(onChange);
    document.querySelectorAll('#side .pane, #detail .pane').forEach(p => { p.textContent = ''; });
    st.savedSnap = snap();
    $('welcome').hidden = true; $('welcomeErr').textContent = '';
    $('romname').textContent = name;
    computeProblems(); updateEditUi();
    showTab(st.tab);
    status(tx('ROM loaded') + ': ' + name + ' (' + id.region + ', CRC32 ' + hex(id.crc, 8) + ') – ' + P.nodes.size + ' ' + tx('conversation nodes') + ', ' +
      P.strings.size + ' ' + tx('texts') + ' (' + Math.round(performance.now() - t0) + ' ms)', 'good');
    return true;
  }

  // ============================================================================================ shared helpers
  const textOf = a => E_.get(st.E, 'text', E_.skey(a));
  const isEdited = a => E_.isEdited(st.E, 'text', E_.skey(a));
  const oneLine = s => s.replace(/\n+/g, ' ');
  const nodeLabel = n => n.text === null ? '(' + tx('text drawn by the code') + ')' : D.isRam(n.text) ? '(' + tx('text from RAM') + ' ' + A6(n.text) + ')' : oneLine(textOf(n.text));
  const nodeEdited = n => D.nodeStrings(n).some(([, a]) => isEdited(a)) || n.next.some((_, k) => E_.isEdited(st.E, 'link', E_.lkey(n.addr, k)));
  // node address -> code operand addresses that load it
  function codeLoads(a) { st.loads = st.loads || D.codeRefs(st.rom); return st.loads.get(a) || []; }

  // The text as the game wraps it in a box of `width` x `rows` cells.
  function gameBox(text, width, rows, id) {
    const lines = D.wrap(D.encode(text).bytes, width);
    const el = h('div', { class: 'game', id, style: 'width:' + (width - 1) + 'ch' });
    if (!lines) { el.append(h('span', { class: 'over' }, tx('a word does not fit'))); return el; }
    lines.forEach((l, i) => el.append(h('div', { class: i >= rows ? 'over' : '' }, D.decode(l) || ' ')));
    return el;
  }
  // Editor for one string: textarea, game box(es), where it is used, problems.
  function stringEditor(a, opts) {
    const E = st.E, s = st.P.strings.get(a), key = E_.skey(a), text = textOf(a), id = opts.id;
    const bx = E_.boxes(st.P, a);
    const box = opts.box || bx[0];
    const ta = h('textarea', { id, class: isEdited(a) ? 'edited' : '', rows: Math.min(14, Math.max(2, text.split('\n').length + Math.ceil(text.length / 70))), spellcheck: false });
    ta.value = text;
    ta.oninput = () => E_.set(E, 'text', key, ta.value, 'text ' + key);
    const info = h('div', { class: 'hint' });
    const room = E_.inPlaceRoom(s), pin = E_.pinned(s), len = D.encode(text).bytes.length;
    info.append(lnk(A6(a), () => openText(a), tx('open in the Text tab')), ' · ', len + ' ' + tx('characters'), ' · ',
      room >= 0 ? tx('fits in place up to') + ' ' + room : tx('cannot be written in place'), pin ? ' · ' + tx('cannot be moved') + ': ' + tx(pin.replace(/ \(\$.*\)$/, '')) : ' · ' + tx('can be moved'));
    if (s.refs.length > 1) info.append(' · ', h('span', { class: 'warn' }, tx('shared: used in') + ' ' + s.refs.length + ' ' + tx('places')));
    const probs = isEdited(a) ? E_.textProblems(E, a, text).concat(E_.layout(E).errors.filter(e => e.key === key).map(e => ({ level: 'error', msg: e.msg }))) : [];
    const revert = isEdited(a) ? h('button', { class: 'small', id: id + 'Revert', onclick: () => E_.set(E, 'text', key, E_.base(E, 'text', key)) }, tx('revert')) : null;
    return h('div', { class: 'ed' }, ta, info, revert, probs.map(p => h('div', { class: p.level === 'error' ? 'bad' : 'warn' }, p.msg)), opts.after || null,
      h('div', { style: 'margin-top:4px' }, box ? gameBox(text, box.width, box.rows, id + 'Box') : null));
  }

  // ============================================================================================ tabs
  const NOLIST = new Set(['actions', 'world', 'runs', 'shops', 'code', 'problems', 'info']);
  const TABS = {};
  function showTab(name) {
    st.tab = name;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('#side .pane, #detail .pane').forEach(p => p.classList.toggle('on', p.id === 'l-' + name || p.id === 'd-' + name));
    $('main').classList.toggle('nolist', NOLIST.has(name));
    if (st.E) TABS[name].render();
  }
  // re-render, keeping focus, caret and scroll positions
  function keepState(fn) {
    const a = document.activeElement, id = a && a.id;
    let s0 = null, s1 = null;
    try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) { /* not a text field */ }
    const scr = [...document.querySelectorAll('.pane.on')].map(e => [e.id, e.scrollTop, e.scrollLeft]);
    fn();
    for (const [k, t, l] of scr) { const e = $(k); if (e) { e.scrollTop = t; e.scrollLeft = l; } }
    if (id) { const n = $(id); if (n && n !== a) { n.focus(); try { if (s0 !== null) n.setSelectionRange(s0, s1); } catch (e) { /* number */ } } }
  }
  function refresh() { if (st.E) keepState(() => TABS[st.tab].render()); }
  function onChange() { updateEditUi(); computeProblems(); refresh(); }

  // list table: rows [{key, cells[], cls}], onpick(key)
  function listTable(head, rows, selKey, onpick, id) {
    const tb = h('tbody');
    for (const r of rows) {
      const tr = h('tr', { class: (r.key === selKey ? 'sel ' : '') + (r.cls || '') }, r.cells.map((c, i) => h('td', { class: head[i] && head[i][1] }, c)));
      tr.onclick = () => onpick(r.key);
      tr.dataset.key = r.key;
      tb.appendChild(tr);
    }
    return h('table', { class: 'list', id }, h('thead', null, h('tr', null, head.map(([l, c]) => h('th', { class: c }, l)))), tb);
  }
  // search field + optional controls above a list; the list is rebuilt while typing
  function searchBox(id, value, onInput, extra) {
    const i = h('input', { type: 'search', id, value, placeholder: tx('search text or address') });
    i.oninput = () => onInput(i.value);
    return h('div', { class: 'filters' }, i, extra || null);
  }
  const matches = (q, addr, text) => !q || hex(addr, 6).includes(q.replace(/^\$/, '').toUpperCase()) || text.toLowerCase().includes(q.toLowerCase());

  // ============================================================================================ dialogs
  function openDialog(a) {
    if (!st.P.nodes.has(a)) return;
    if (st.dlg.node !== null && st.dlg.node !== a) st.dlg.hist.push(st.dlg.node);
    st.dlg.node = a;
    if (st.tab !== 'dialogs') showTab('dialogs'); else { TABS.dialogs.render(); $('d-dialogs').scrollTop = 0; }
  }
  // "next" value of a choice -> description with links
  function nextInfo(v) {
    if (v < D.END_CODE) {
      const act = st.P.actions[v];
      return h('span', { class: 'act' }, lnk(tx('action') + ' $' + hex(v), () => openAction(v)), ' ', effectChips(v),
        act.nodes.length ? [' ' + tx('may continue at') + ' ', h('span', { class: 'chips' }, act.nodes.map(a => lnk(A6(a), () => openDialog(a), nodeLabel(st.P.nodes.get(a)))))] : '');
    }
    const n = st.P.nodes.get(v);
    return n ? lnk('→ ' + A6(v) + ' ' + nodeLabel(n).slice(0, 60), () => openDialog(v)) : h('span', { class: 'bad' }, tx('not a conversation node'));
  }
  function linkEditor(n, k) {
    const E = st.E, key = E_.lkey(n.addr, k), v = E_.get(E, 'link', key), id = 'next' + k;
    const input = h('input', { type: 'text', id, class: E_.isEdited(E, 'link', key) ? 'edited mono' : 'mono', value: v < D.END_CODE ? hex(v) : hex(v, 6),
      title: tx('node address (6 hex digits) or action code (00-F9)') });
    input.onchange = () => {
      const m = /^\$?([0-9a-f]{1,6})$/i.exec(input.value.trim());
      const nv = m ? parseInt(m[1], 16) : null, why = nv === null ? tx('enter a hex number') : E_.linkProblem(E, key, nv);
      if (why) { status(why, 'bad'); input.value = v < D.END_CODE ? hex(v) : hex(v, 6); return; }
      E_.set(E, 'link', key, nv);
    };
    return h('div', { class: 'next' }, tx('next'), input, nextInfo(v));
  }
  // the nodes reachable from `root` (breadth first), as an indented list
  function outline(rootAddr) {
    const seen = new Set([rootAddr]), rows = [[rootAddr, 0]];
    const walk = (a, depth) => {
      const n = st.P.nodes.get(a);
      n.next.forEach((_, k) => {
        const v = E_.get(st.E, 'link', E_.lkey(a, k));
        if (v >= D.END_CODE && st.P.nodes.has(v) && !seen.has(v) && rows.length < 80) { seen.add(v); rows.push([v, depth + 1, 'ABC'[k]]); walk(v, depth + 1); }
      });
    };
    walk(rootAddr, 0);
    return h('div', { class: 'outline', id: 'dlgOutline' }, rows.map(([a, depth, via]) => h('div', { style: 'padding-left:' + Math.min(depth, 20) * 14 + 'px' },
      via ? via + ' ' : '', lnk(A6(a), () => openDialog(a)), ' ' + nodeLabel(st.P.nodes.get(a)))));
  }
  // where the location code shows node `a` (with the place edits): [[entry, label]]
  function placesOf(a) {
    const out = [], seen = new Set();
    for (const e of st.E.places.entries) {
      const v = e.nodeSite !== null && E_.base(st.E, 'place', E_.placeKey(e.nodeSite)) !== undefined ? E_.placeValue(st.E, e.nodeSite) : e.node;
      if (v !== a) continue;
      const label = e.area === null ? tx('the target door of a run') + ' (' + tx('run type') + ' ' + e.types.join(', ') + ')'
        : maps.areaName(e.area) + ' · ' + tx('door') + ' ' + e.door + (maps.doorName(e.area, e.door) ? ' (' + maps.doorName(e.area, e.door) + ')' : '') + ' · ' + maps.whenText(e);
      if (!seen.has(label)) { seen.add(label); out.push([e, label]); }
    }
    return out;
  }
  function dialogList() {
    const el = $('l-dialogs'), V = st.dlg, rows = [];
    const addrs = V.all ? st.P.nodeOrder : st.P.roots;
    let hits = 0;
    for (const a of addrs) {
      const n = st.P.nodes.get(a), label = nodeLabel(n);
      const all = V.q ? D.nodeStrings(n).map(([, s]) => oneLine(textOf(s))).join(' ') : '';
      if (!matches(V.q, a, all)) continue;
      if (hits++ < V.n) rows.push({ key: a, cells: [hex(a, 6), label.slice(0, 90)], cls: nodeEdited(n) ? 'ed' : '' });
    }
    let list = $('dlgRows');
    if (!list) {
      const all = h('select', { id: 'dlgAll', onchange: e => { V.all = e.target.value === '1'; V.n = PAGE; dialogList(); } },
        h('option', { value: '0' }, tx('entry points')), h('option', { value: '1', selected: V.all }, tx('all nodes')));
      list = h('div', { id: 'dlgRows' });
      el.append(searchBox('dlgSearch', V.q, q => { V.q = q; V.n = PAGE; dialogList(); }, all), list);
    }
    list.textContent = '';
    list.append(h('div', { class: 'hint' }, hits + ' ' + tx('of') + ' ' + addrs.length),
      listTable([[tx('node'), 'mono'], [tx('text')]], rows, V.node, a => openDialog(a), 'dlgTable'),
      hits > rows.length ? h('button', { class: 'small', onclick: () => { V.n += PAGE; dialogList(); } }, tx('more')) : '');
  }
  TABS.dialogs = {
    render() {
      dialogList();
      const el = $('d-dialogs'), V = st.dlg, n = st.P.nodes.get(V.node);
      el.textContent = '';
      if (!n) return;
      const parents = [...(st.P.parents.get(n.addr) || [])], loads = codeLoads(n.addr);
      el.append(h('div', { class: 'tools' },
        h('button', { class: 'small', id: 'dlgBack', disabled: !V.hist.length, onclick: () => { V.node = V.hist.pop(); refresh(); } }, '← ' + tx('Back')),
        h('h3', { id: 'dlgTitle', style: 'margin:0' }, tx('Node') + ' ' + A6(n.addr)),
        parents.length ? h('span', { class: 'chips' }, tx('reached from') + ' ', parents.slice(0, 12).map(a => lnk(A6(a), () => openDialog(a), nodeLabel(st.P.nodes.get(a))))) : '',
        loads.length ? h('span', { class: 'chips' }, tx('loaded by code at') + ' ', loads.slice(0, 8).map(s => lnk(A6(s - 2), () => openCode(s - 2)))) : ''));
      const at = placesOf(n.addr);
      if (at.length) {
        // the pictures the location code draws with this node (scene headers, with the place edits)
        const pics = [...new Set(at.map(([e]) => (e.sceneSite !== null && E_.base(st.E, 'place', E_.placeKey(e.sceneSite)) !== undefined ? E_.placeValue(st.E, e.sceneSite) : e.scene)).filter(x => x !== null))];
        el.append(h('div', { id: 'dlgPlaces' }, h('div', { class: 'dlgPics' }, pics.slice(0, 4).map(x => maps.scenePicture(x, 1.5))),
          h('div', { class: 'chips' }, tx('shown at') + ' ', at.map(([e, label]) => e.area === null
            ? h('span', { class: 'chip' }, label)
            : lnk(label, () => maps.openDoor(e.area, e.door), tx('open the door in the Maps tab')))), h('div', { style: 'clear:both' })));
      }
      const boxOf = (field, a) => E_.boxes(st.P, a).find(b => b.node === n.addr && b.field === field);
      const slot = (label, field, a, after) => h('div', { class: 'slot' }, h('div', { class: 'lbl' }, label),
        D.isRam(a) ? h('div', { class: 'ed' }, h('div', { class: 'hint' }, tx('The code fills this text at run time') + ' (RAM ' + A6(a) + ').'), after)
          : stringEditor(a, { id: 'dlgText' + field, box: boxOf(field, a), after }));
      if (n.text !== null) el.append(slot(tx('Text'), 0, n.text));
      else el.append(h('div', { class: 'hint' }, tx('This node has no text of its own: the code draws the upper box and enters at the choices.')));
      if (!n.choices.length) el.append(h('div', { class: 'hint', id: 'dlgEnd' }, tx('End of the conversation (no choices).')));
      n.choices.forEach((c, k) => el.append(slot(tx('Choice') + ' ' + 'ABC'[k], k + 1, c, linkEditor(n, k))));
      el.append(h('h4', null, tx('Conversation from here')), outline(n.addr));
    },
  };

  // ============================================================================================ actions
  // effects of an action handler (SRD.actionEffects): what it can do on any path; the conditions are not shown
  const flagName = (a, bit) => hex(a & 0xFFFF, 4) + '.' + bit;
  const GROUPS = [['all', 'all actions'], ['money', 'money'], ['karma', 'karma'], ['flags', 'story flags'], ['enemies', 'enemies'], ['dice', 'dice and chance'], ['other', 'travel and runs']];
  const GROUP_OF = { pay: 'money', gain: 'money', need: 'money', karma: 'karma', set: 'flags', clear: 'flags', test: 'flags', plot: 'flags',
    enemies: 'enemies', alarm: 'enemies', dice: 'dice', random: 'dice', teamstat: 'dice', scene: 'other', travel: 'other', cutscene: 'other', newrun: 'other', droprun: 'other', slot: 'other', sound: 'other' };
  const ORDER = ['need', 'pay', 'gain', 'karma', 'cutscene', 'newrun', 'droprun', 'slot', 'teamstat', 'dice', 'random', 'enemies', 'alarm', 'travel', 'scene', 'sound', 'test', 'set', 'clear', 'plot', 'write', 'call'];
  function effectText([kind, a, b]) {
    const yen = ' ¥', from = v => '$' + hex(v, 6);
    const amount = (verb, other) => a !== null ? tx(verb) + ' ' + a + yen : b !== null ? tx(verb) + ' ' + tx('the amount in') + ' ' + from(b) : tx(other);
    switch (kind) {
      case 'pay': return amount('pays', 'pays a computed amount');
      case 'gain': return amount('gets', 'gets a computed amount');
      case 'need': return amount('checks for', 'checks the money');
      case 'karma': return a !== null ? '+' + a + ' ' + tx('karma') : tx('gives karma');
      case 'set': case 'clear': case 'test': {
        const verb = tx(kind === 'set' ? 'sets flag' : kind === 'clear' ? 'clears flag' : 'tests flag');
        return b === null ? verb + ' ' + tx('chosen at run time in') + ' ' + from(a) : lnk(verb + ' ' + flagName(a, b), () => openFlag(flagName(a, b)));
      }
      case 'plot': return tx('marks the flag of the current run');
      case 'dice': return tx('dice test') + (a !== null ? ' (' + tx('target') + ' ' + a + ')' : '');
      case 'random': return tx('random choice') + (a !== null ? ' (1/' + a + ')' : '');
      case 'enemies': return tx('enemies may appear') + (a !== null ? ' (' + tx('list') + ' ' + from(a) + ')' : '');
      case 'alarm': return tx('may raise the alarm');
      case 'scene': return tx('draws another scene');
      case 'travel': return a !== null ? lnk(tx('travels to area') + ' ' + a, () => maps.openArea(a)) : tx('travels to another area');
      case 'sound': return tx('plays sound') + (a !== null ? ' ' + a : '');
      case 'slot': return tx('needs a free gear slot');
      case 'teamstat': return tx('uses a team value');
      case 'newrun': return tx('offers a new run');
      case 'droprun': return tx('drops the current run');
      case 'cutscene': return tx('story cutscene');
      case 'write': return tx('writes') + ' ' + from(a) + (b !== null ? ' = ' + b : '');
      case 'call': return lnk(tx('calls') + ' ' + from(a), () => openCode(a));
    }
    return kind;
  }
  function effectChips(k) {
    const list = st.P.actions[k].effects.filter(e => e[0] !== 'node').sort((x, y) => ORDER.indexOf(x[0]) - ORDER.indexOf(y[0]));
    if (!list.length) return h('span', { class: 'hint' }, tx('only continues the conversation'));
    return h('span', { class: 'fx' }, list.map(e => h('span', { class: 'chip ' + (GROUP_OF[e[0]] || 'tech') }, effectText(e))));
  }
  // action code -> [[node, choice]] with the edited links
  function actionUsers() {
    const m = new Map();
    for (const a of st.P.nodeOrder) st.P.nodes.get(a).next.forEach((_, k) => {
      const v = E_.get(st.E, 'link', E_.lkey(a, k));
      if (v < D.END_CODE) { if (!m.has(v)) m.set(v, []); m.get(v).push([a, k]); }
    });
    return m;
  }
  function openAction(k) { st.act.q = '$' + hex(k); st.act.group = 'all'; st.act.flag = null; showTab('actions'); }
  function openFlag(name) { st.act.flag = name; st.act.q = ''; st.act.group = 'all'; showTab('actions'); $('d-actions').scrollTop = 0; }
  // code that touches the variable holding flag byte `addr` (any instruction, not only action handlers)
  function flagCode(addr) {
    if (!st.flagRefs) {
      st.flagRefs = [];
      for (let a = D.A.CODE_START; a < D.A.CODE_END;) { const r = SRM.dis(st.rom, a); for (const v of r[3].refs) if (D.inFlags(v)) st.flagRefs.push([a, v]); a += r[0]; }
    }
    return st.flagRefs.filter(([, v]) => v <= addr && addr < v + 4);
  }
  TABS.actions = {
    render() {
      const el = $('d-actions'), V = st.act, users = actionUsers();
      el.textContent = '';
      const q = h('input', { type: 'search', id: 'actSearch', value: V.q, placeholder: tx('code, e.g. $06') });
      q.oninput = () => { V.q = q.value; refresh(); };
      const group = h('select', { id: 'actGroup', onchange: e => { V.group = e.target.value; refresh(); } }, GROUPS.map(([v, l]) => h('option', { value: v, selected: v === V.group }, tx(l))));
      el.append(h('div', { class: 'hint' }, tx('What each action code of a conversation can do, read from its routine in your ROM. A routine often does only part of it, depending on money, dice or flags.')),
        h('div', { class: 'tools' }, q, group, V.flag ? h('button', { class: 'small', id: 'actAllFlags', onclick: () => { V.flag = null; refresh(); } }, '✕ ' + tx('flag') + ' ' + V.flag) : ''));
      const touches = k => !V.flag || st.P.actions[k].effects.some(e => ['set', 'clear', 'test'].includes(e[0]) && e[2] !== null && flagName(e[1], e[2]) === V.flag);
      if (V.flag) {
        const [a, bit] = V.flag.split('.'), addr = 0xFF0000 | parseInt(a, 16);
        const by = kind => st.P.actions.map((x, k) => k).filter(k => st.P.actions[k].effects.some(e => e[0] === kind && e[2] === +bit && e[1] === addr));
        el.append(h('div', { class: 'box', id: 'flagBox' }, h('b', null, tx('Flag') + ' $' + hex(addr, 6) + ' ' + tx('bit') + ' ' + bit),
          [['set', 'set by'], ['clear', 'cleared by'], ['test', 'tested by']].map(([kind, label]) => h('div', { class: 'chips' }, tx(label) + ': ', by(kind).length ? by(kind).map(k => lnk('$' + hex(k), () => openAction(k))) : '–')),
          h('div', { class: 'chips' }, tx('code using this variable') + ': ', flagCode(addr).slice(0, 80).map(([site]) => lnk('$' + hex(site, 5), () => openCode(site))))));
      }
      const m = /^\$?([0-9a-f]{1,2})$/i.exec(V.q.trim()), only = m ? parseInt(m[1], 16) : null;
      const rows = [];
      for (let k = 0; k < D.N_ACTIONS; k++) {
        const x = st.P.actions[k];
        if ((only !== null && k !== only) || !touches(k) || (V.group !== 'all' && !x.effects.some(e => GROUP_OF[e[0]] === V.group))) continue;
        const u = users.get(k) || [];
        rows.push(h('tr', { id: 'act' + hex(k) }, h('td', { class: 'mono' }, '$' + hex(k)), h('td', null, effectChips(k)),
          h('td', { class: 'chips' }, u.slice(0, 6).map(([a, c]) => lnk(hex(a, 6) + ' ' + 'ABC'[c], () => openDialog(a), nodeLabel(st.P.nodes.get(a)))), u.length > 6 ? '… (' + u.length + ')' : u.length ? '' : '–'),
          h('td', { class: 'chips' }, x.nodes.map(a => lnk(hex(a, 6), () => openDialog(a), nodeLabel(st.P.nodes.get(a))))),
          h('td', { class: 'mono' }, lnk(hex(x.handler, 6), () => openCode(x.handler)))));
      }
      el.append(h('div', { class: 'hint', id: 'actCount' }, rows.length + ' ' + tx('of') + ' ' + D.N_ACTIONS),
        h('table', { class: 'wide', id: 'actTable' }, h('thead', null, h('tr', null, ['code', 'can do', 'chosen in', 'continues at', 'routine'].map(l => h('th', null, tx(l))))), h('tbody', null, rows)));
    },
  };

  // ============================================================================================ text
  function openText(a) {
    st.text.sel = a;
    if (st.tab !== 'text') showTab('text'); else { TABS.text.render(); $('d-text').scrollTop = 0; }
  }
  const FILTERS = [['all', 'all texts'], ['node', 'used by conversations'], ['code', 'loaded by code'], ['table', 'in string tables'], ['none', 'without a known reference'], ['edited', 'edited']];
  function textList() {
    const el = $('l-text'), V = st.text, rows = [];
    let hits = 0;
    for (const a of st.P.order) {
      const s = st.P.strings.get(a);
      if (V.filter === 'edited' ? !isEdited(a) : V.filter === 'none' ? s.refs.length : V.filter !== 'all' && !s.refs.some(r => r[1] === V.filter)) continue;
      const t = oneLine(textOf(a));
      if (!matches(V.q, a, t)) continue;
      if (hits++ < V.n) rows.push({ key: a, cells: [hex(a, 6), t.slice(0, 90)], cls: isEdited(a) ? 'ed' : '' });
    }
    let list = $('txRows');
    if (!list) {
      const f = h('select', { id: 'txFilter', onchange: e => { V.filter = e.target.value; V.n = PAGE; textList(); } },
        FILTERS.map(([v, l]) => h('option', { value: v, selected: v === V.filter }, tx(l))));
      list = h('div', { id: 'txRows' });
      el.append(searchBox('txSearch', V.q, q => { V.q = q; V.n = PAGE; textList(); }, f), list);
    }
    list.textContent = '';
    list.append(h('div', { class: 'hint', id: 'txCount' }, hits + ' ' + tx('of') + ' ' + st.P.order.length),
      listTable([[tx('address'), 'mono'], [tx('text')]], rows, V.sel, a => openText(a), 'txTable'),
      hits > rows.length ? h('button', { class: 'small', onclick: () => { V.n += PAGE; textList(); } }, tx('more')) : '');
  }
  function freeMeter() {
    const L = E_.layout(st.E), pct = L.free.total ? L.free.used * 100 / L.free.total : 0;
    return h('div', { class: 'hint', id: 'freeMeter' }, tx('Free space for moved texts') + ': ',
      h('span', { class: 'meter' + (L.errors.length ? ' over' : '') }, h('div', { style: 'width:' + Math.min(100, pct) + '%' })),
      ' ' + L.free.used + ' ' + tx('of') + ' ' + L.free.total + ' ' + tx('bytes used') + ', ' + tx('largest free block') + ' ' + L.free.largest);
  }
  TABS.text = {
    render() {
      textList();
      const el = $('d-text'), a = st.text.sel, s = st.P.strings.get(a);
      el.textContent = '';
      if (!s) return;
      const i = st.P.order.indexOf(a);
      el.append(h('div', { class: 'tools' },
        h('button', { class: 'small', disabled: i <= 0, onclick: () => openText(st.P.order[i - 1]) }, '↑ ' + tx('previous')),
        h('button', { class: 'small', disabled: i >= st.P.order.length - 1, onclick: () => openText(st.P.order[i + 1]) }, '↓ ' + tx('next text')),
        h('h3', { id: 'txTitle', style: 'margin:0' }, tx('Text') + ' ' + A6(a))), freeMeter());
      const bx = E_.boxes(st.P, a);
      el.append(h('div', { class: 'slot' }, stringEditor(a, { id: 'txEdit', box: bx[0] })));
      el.append(h('h4', null, tx('Original')), h('div', { class: 'game', id: 'txOrig', style: 'white-space:pre-wrap' }, E_.base(st.E, 'text', E_.skey(a))));
      el.append(h('h4', null, tx('References') + ' (' + s.refs.length + ')'));
      if (!s.refs.length) el.append(h('div', { class: 'hint' }, tx('No reference found: the text can only be changed in place (it keeps its length, padded with spaces).')));
      const items = s.refs.slice(0, 200).map(([site, kind]) => {
        if (kind === 'code') return lnk(tx('code') + ' ' + A6(site - 2), () => openCode(site - 2));
        if (kind === 'node') { const b = bx.find(x => D.fieldSite(st.P.nodes.get(x.node), x.field) === site); return b ? lnk(tx('node') + ' ' + A6(b.node) + (b.field ? ' ' + 'ABC'[b.field - 1] : ''), () => openDialog(b.node)) : h('span', null, A6(site)); }
        return h('span', { style: 'margin-right:8px' }, tx('table entry') + ' ' + A6(site));
      });
      el.append(h('div', { class: 'chips', id: 'txRefs' }, items), s.refs.length > 200 ? h('div', { class: 'hint' }, '…') : '');
    },
  };

  // ============================================================================================ tiles
  // ============================================================================================ code
  // Read-only 68000 disassembly of the user's ROM: editor/m68k.js (port of tools/m68k.py), symbols: editor/symbols.js,
  // the conversation action handlers and the vectors of the ROM header.
  const CODE_STEP = 200;
  function codeSymbols() {
    if (st.codeSyms) return st.codeSyms;
    const m = new Map(), rom = st.rom;
    for (const s of SRSYM.SYMBOLS.values()) m.set(s.addr, s);
    for (const [v, name] of [[1, 'reset'], [28, 'hblank'], [30, 'vblank']]) {
      const a = D.u32(rom, 4 * v) & 0xFFFFFF;
      if (a && a < rom.length && !m.has(a)) m.set(a, { addr: a, kind: 'code', name, note: tx('vector') + ' ' + v });
    }
    st.P.actions.forEach((x, k) => {
      const s = m.get(x.handler);
      if (!s && x.handler < rom.length) m.set(x.handler, { addr: x.handler, kind: 'code', name: 'action_' + hex(k).toLowerCase(), note: tx('conversation action') + ' $' + hex(k) });
    });
    return (st.codeSyms = m);
  }
  // call / jump / branch sites per target (linear sweep of the code area; data in it can give false sites)
  function codeXrefs() {
    if (st.codeXref) return st.codeXref;
    const x = new Map();
    for (let a = D.A.CODE_START; a < D.A.CODE_END;) { const r = SRM.dis(st.rom, a), t = r[3].target; if (t !== null) { if (!x.has(t)) x.set(t, []); x.get(t).push(a); } a += r[0]; }
    return (st.codeXref = x);
  }
  function codeResolve(s) {
    s = s.trim();
    for (const v of codeSymbols().values()) if (v.name.toLowerCase() === s.toLowerCase()) return v.addr;
    const m = /^(?:\$|0x)?([0-9a-f]{1,6})$/i.exec(s);
    if (!m) return null;
    const a = parseInt(m[1], 16);
    return a < st.rom.length ? a : null;
  }
  function openCode(a) {
    const C = st.code;
    if (C.addr !== a) C.hist.push(C.addr);
    C.addr = a & ~1; C.n = CODE_STEP; C.callers = false;
    showTab('code');
    $('d-code').scrollTop = 0;
  }
  TABS.code = {
    render() {
      const el = $('d-code'); el.textContent = '';
      const C = st.code, rom = st.rom, syms = codeSymbols();
      const go = a => openCode(a);
      const input = h('input', { type: 'text', id: 'codeAddr', class: 'mono', style: 'width:12em', value: '$' + hex(C.addr, 5), title: tx('address (hex) or symbol name') });
      const submit = () => { const a = codeResolve(input.value); if (a === null) status(tx('unknown address or symbol') + ': ' + input.value, 'bad'); else go(a); };
      input.onkeydown = e => { if (e.key === 'Enter') submit(); };
      const list = [...syms.values()].filter(s => s.kind !== 'ram').sort((a, b) => a.addr - b.addr);
      const pick = h('select', { id: 'codeSym', onchange: e => { if (e.target.value) go(+e.target.value); } }, h('option', { value: '' }, tx('symbols') + ' (' + list.length + ')'),
        [['code', tx('routines')], ['data', tx('tables')]].map(([k, l]) => h('optgroup', { label: l }, list.filter(s => s.kind === k).map(s => h('option', { value: s.addr }, s.name + ' ($' + hex(s.addr, 5) + ')')))));
      el.append(h('div', { class: 'hint' }, tx('Read-only 68000 disassembly of your ROM. Names come from our symbol file (docs/ARCHITECTURE.md), the conversation action handlers and the vectors. Click a jump / call target to follow it. The listing runs straight on from the address, so it shows data as instructions where the code ends.')),
        h('div', { class: 'tools' }, input, h('button', { class: 'small', id: 'codeGo', onclick: submit }, tx('Go')),
          h('button', { class: 'small', id: 'codeBack', disabled: !C.hist.length, onclick: () => { C.addr = C.hist.pop(); C.n = CODE_STEP; C.callers = false; TABS.code.render(); } }, '← ' + tx('Back')), pick,
          h('button', { class: 'small', id: 'codeCallers', onclick: () => { C.callers = !C.callers; TABS.code.render(); } }, tx('callers of') + ' $' + hex(C.addr, 5))));
      if (C.callers) {
        const sites = codeXrefs().get(C.addr) || [];
        el.append(h('div', { id: 'codeCallerList', class: 'chips' }, sites.length ? sites.map(a => lnk('$' + hex(a, 5) + ' ' + SRM.dis(rom, a)[1], () => go(a)))
          : h('span', { class: 'hint' }, tx('no call / jump / branch to this address found'))));
      }
      const tb = h('tbody');
      let pc = C.addr;
      for (let i = 0; i < C.n && pc < rom.length - 1; i++) {
        const [ln, mn, ops, info] = SRM.dis(rom, pc), s = syms.get(pc);
        if (s) tb.append(h('tr', { class: 'lbl' }, h('td', { colSpan: 5 }, s.name + ':', h('span', { class: 'hint' }, '  ' + (s.kind === 'data' ? '[' + tx('table') + '] ' : '') + s.note))));
        const notes = [];
        for (const a of (info.target !== null ? [info.target] : []).concat(info.refs)) {
          const t = syms.get(a);
          if (t) { if (!notes.some(x => x === t.name)) notes.push(t.name); }
          else if (st.P.nodes.has(a)) notes.push(lnk(tx('node') + ' ' + A6(a), () => openDialog(a)));
          else if (st.P.strings.has(a)) notes.push(lnk('"' + oneLine(textOf(a)).slice(0, 40) + '"', () => openText(a)));
        }
        const opsCell = info.target !== null && info.target < rom.length ? lnk(ops, () => go(info.target)) : ops;
        tb.append(h('tr', { class: (pc === C.addr ? 'here ' : '') + (info.kind === 'bad' ? 'bad' : '') },
          h('td', { class: 'mono' }, hex(pc, 6)), h('td', { class: 'mono bytes' }, Array.from(rom.subarray(pc, pc + ln), b => hex(b)).join('')),
          h('td', { class: 'mono' }, mn), h('td', { class: 'mono' }, opsCell), h('td', { class: 'mono cmt' }, notes.length ? ['; ', notes.map((x, j) => [j ? ', ' : '', x])] : '')));
        pc += ln;
      }
      el.append(h('table', { id: 'codeList' }, tb), h('div', { class: 'tools' }, h('button', { class: 'small', id: 'codeMore', onclick: () => { C.n += CODE_STEP; TABS.code.render(); } }, tx('more') + ' (+' + CODE_STEP + ')')));
    },
  };

  // ============================================================================================ problems / info
  function computeProblems() {
    st.problems = st.E ? E_.check(st.E) : [];
    const btn = document.querySelector('#tabs button[data-tab=problems]');
    btn.querySelectorAll('.badge').forEach(b => b.remove());
    for (const [level, cls] of [['error', ''], ['warn', 'w']]) {
      const n = st.problems.filter(p => p.level === level).length;
      if (n) btn.append(h('span', { class: 'badge ' + cls }, n));
    }
  }
  function jumpTo(p) {
    if (p.kind === 'text') openText(parseInt(p.key, 16));
    else if (p.kind === 'link') openDialog(parseInt(p.key, 16));
    else if (p.kind === 'place') {
      const x = E_.placeIndex(st.E).sites.get(parseInt(p.key, 16)), e = x && st.E.places.entries[x.entries[0]];
      if (e && e.area !== null) maps.openDoor(e.area, e.door); else if (e) openDialog(e.node);
    } else if (p.kind === 'run') showTab('runs');
    else if (p.kind === 'shop') showTab('shops');
    else if (p.kind === 'rect') {
      const u = E_.mapIndex(st.E).rects.get(parseInt(p.key, 16))[0];
      st.map.tool = 'coll'; maps.openArea(u.area); st.map.rect = u.index; TABS.maps.render();
    } else if (p.kind === 'cell' || p.kind === 'door') {
      const u = E_.mapIndex(st.E)[p.kind + 's'].get(parseInt(p.key, 16))[0];
      maps.openArea(u.area, p.kind === 'cell' ? u.index : undefined);
    }
  }
  TABS.problems = {
    render() {
      const el = $('d-problems'); el.textContent = '';
      const row = p => h('div', { class: 'pb ' + p.level, onclick: () => jumpTo(p) }, h('span', { class: 'sev' }, tx(p.level === 'error' ? 'Error' : 'Warning')),
        h('span', { class: 'mono' }, (p.kind || '') + ' ' + (p.key || '')), h('span', null, p.msg));
      el.append(h('h3', null, tx('Problems')), h('div', { class: 'hint' }, tx('The builder runs the same checks. Errors stop Save ROM; warnings are written.')));
      if (!st.problems.length) el.append(h('div', { class: 'good', id: 'pbNone' }, tx('No problems in your edits.')));
      el.append(...[...st.problems].sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1)).map(row));
    },
  };
  TABS.info = {
    render() {
      const el = $('d-info'); el.textContent = '';
      const rom = st.rom, P = st.P, sum = D.headerChecksum(rom), stored = D.u16(rom, D.A.HEADER_SUM);
      const latin = (a, n) => D.latin1(rom.subarray(a, a + n)).trim();
      const kinds = k => [...P.strings.values()].filter(s => k ? s.refs.some(r => r[1] === k) : !s.refs.length).length;
      const pairs = [
        ['file', st.fileName], ['region', st.region], ['size', rom.length + ' ' + tx('bytes')], ['CRC32', hex(D.crc32(rom), 8)],
        ['header title', latin(0x150, 0x30)], ['serial', latin(0x180, 14)],
        ['header checksum ($18E)', tx('stored') + ' ' + hex(stored, 4) + ', ' + tx('computed') + ' ' + hex(sum, 4) + (sum === stored ? ' ✓' : ' ✗')],
        ['conversation nodes', P.nodes.size + ' (' + P.roots.length + ' ' + tx('entry points') + ')'],
        ['texts', P.strings.size + ' (' + [...P.strings.values()].reduce((t, s) => t + s.len, 0) + ' ' + tx('bytes') + ')'],
        ['used by conversations', kinds('node')], ['loaded by code', kinds('code')], ['in string tables', kinds('table')], ['without a known reference', kinds(null)],
        ['can be moved', [...P.strings.values()].filter(s => s.movable).length],
      ];
      el.append(h('h3', null, tx('ROM')), h('div', { class: 'form', id: 'infoForm' }, pairs.map(([k, v]) => [h('label', null, tx(k)), h('span', { class: 'mono' }, v)])), freeMeter());
      if (st.lastBuild) el.append(h('h4', null, tx('Last build')), h('div', { class: 'box mono', id: 'buildLog' }, (st.lastBuild.ok ? st.lastBuild.log : st.lastBuild.errors.map(e => e.msg)).map(l => h('div', null, l))));
    },
  };

  // ============================================================================================ maps, world map
  const UI = { h, lnk, tx, hex, st, status, showTab, refresh, listTable, TABS };
  const maps = window.SRMapsTab.init(UI), world = window.SRWorldTab.init(UI, maps);
  window.SRRunsTab.init(UI, maps);
  window.SRShopsTab.init(UI, maps);
  const tiles = window.SRTilesTab.init(UI, maps);

  // ============================================================================================ header actions
  function updateEditUi() {
    const E = st.E, n = E ? E_.count(E) : 0;
    $('btnUndo').disabled = !(E && E.undoStack.length); $('btnRedo').disabled = !(E && E.redoStack.length);
    $('saverom').disabled = !E; $('saveips').disabled = !n; $('saveproj').disabled = !n;
    $('edcount').textContent = E ? n + ' ' + tx(n === 1 ? 'edit' : 'edits') + (dirty() ? ' *' : '') : '';
    $('edcount').title = tx('number of edits; * = not saved yet');
  }
  function doUndo() { if (st.E && E_.undo(st.E)) status(tx('undone')); }
  function doRedo() { if (st.E && E_.redo(st.E)) status(tx('redone')); }
  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // the code path of Save ROM / Save IPS: build (refuses on errors), remember the result
  function buildRom() {
    const r = B.build(st.E);
    st.lastBuild = r;
    if (!r.ok) {
      computeProblems(); showTab('problems');
      status(tx('Builder refused') + ': ' + r.errors.slice(0, 3).map(e => e.msg).join('; ') + (r.errors.length > 3 ? ' …' : ''), 'bad');
    }
    return r;
  }
  function saveRom() {
    if (!st.E) return null;
    const r = buildRom();
    if (!r.ok) return r;
    download('Shadowrun (edited).bin', r.rom);
    st.savedSnap = snap(); updateEditUi();
    status(tx('ROM written') + ' (' + E_.count(st.E) + ' ' + tx('edits') + '): ' + r.log.join(' · '), 'good');
    if (st.tab === 'info' || st.tab === 'problems') TABS[st.tab].render();
    return r;
  }
  function saveIps() {
    if (!st.E) return null;
    const r = buildRom();
    if (!r.ok) return r;
    const p = B.ips(st.E.rom, r.rom);
    download('Shadowrun (edited).ips', p);
    status(tx('IPS patch written') + ': ' + p.length + ' ' + tx('bytes'), 'good');
    return r;
  }
  function saveProject() {
    if (!st.E) return;
    download('shadowrun_project.json', JSON.stringify(E_.toProject(st.E), null, 1), 'application/json');
    st.savedSnap = snap(); updateEditUi();
    status(tx('project saved') + ': ' + E_.count(st.E) + ' ' + tx('edits'), 'good');
  }
  function loadProjectObject(obj) {
    const r = E_.loadProject(st.E, obj);
    st.savedSnap = snap(); updateEditUi();
    status(tx('project loaded') + ': ' + r.loaded + ' ' + tx('entries') + (r.skipped.length ? ' – ' + r.skipped.length + ' ' + tx('skipped') + ': ' + r.skipped.slice(0, 3).join('; ') : ''), r.skipped.length ? 'warn' : 'good');
    return r;
  }
  function readProjectFile(f) {
    f.text().then(t => loadProjectObject(JSON.parse(t))).catch(err => status(tx('project not loaded') + ': ' + err.message, 'bad'));
  }

  // ============================================================================================ wiring
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('btnLoad').onclick = () => $('file').click();
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); };
  const wel = $('welcome');
  wel.onclick = () => $('file').click();
  wel.ondragover = e => { e.preventDefault(); wel.classList.add('drag'); };
  wel.ondragleave = () => wel.classList.remove('drag');
  wel.ondrop = e => { e.preventDefault(); e.stopPropagation(); wel.classList.remove('drag'); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); });
  $('btnUndo').onclick = doUndo; $('btnRedo').onclick = doRedo;
  $('saverom').onclick = saveRom; $('saveips').onclick = saveIps; $('saveproj').onclick = saveProject;
  $('btnproj').onclick = () => { if (st.E) $('projfile').click(); else status(tx('Load a ROM first'), 'warn'); };
  $('projfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readProjectFile(f); };
  $('btnHelp').onclick = () => window.SRHelp.toggle(undefined, st.tab);
  const setLang = l => {
    I.setLang(l); $('langEn').classList.toggle('on', l === 'en'); $('langDe').classList.toggle('on', l === 'de'); updateEditUi();
    if (st.E) { document.querySelectorAll('#side .pane').forEach(p => { p.textContent = ''; }); computeProblems(); showTab(st.tab); }
    if (!$('help').hidden) window.SRHelp.render();
  };
  $('langEn').onclick = () => setLang('en'); $('langDe').onclick = () => setLang('de');
  // list panel width: drag the splitter (remembered), double-click = default / wide
  {
    const sp = $('splitter'), side = $('side'), DEF = 380, KEY = 'shadowrun-genesis.sideWidth';
    const clamp = w => Math.max(220, Math.min(window.innerWidth - 400, Math.round(w)));
    const setW = (w, save) => { side.style.width = clamp(w) + 'px'; if (save) try { localStorage.setItem(KEY, String(clamp(w))); } catch (e) { /* storage off */ } };
    try { const w = +localStorage.getItem(KEY); if (w) setW(w, false); } catch (e) { /* storage off */ }
    let drag = null;
    sp.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, w: side.getBoundingClientRect().width }; sp.setPointerCapture(ev.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing'); });
    sp.addEventListener('pointermove', ev => { if (drag) setW(drag.w + (ev.clientX - drag.x), false); });
    const end = () => { if (!drag) return; drag = null; sp.classList.remove('drag'); document.body.classList.remove('resizing'); setW(side.getBoundingClientRect().width, true); };
    sp.addEventListener('pointerup', end); sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => setW(side.getBoundingClientRect().width > DEF + 20 ? DEF : Math.max(DEF, window.innerWidth * 0.45), true));
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'F1') { e.preventDefault(); window.SRHelp.toggle(undefined, st.tab); return; }
    const tag = e.target.tagName, typing = tag === 'TEXTAREA' || (tag === 'INPUT' && /^(text|search|number)$/.test(e.target.type));
    if ((e.ctrlKey || e.metaKey) && st.E) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); saveRom(); return; }
      if (!typing && k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
      if (!typing && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); }
    }
  });
  window.addEventListener('beforeunload', ev => { if (dirty()) { ev.preventDefault(); ev.returnValue = ''; } });
  I.applyStatic();
  $('langEn').classList.toggle('on', I.getLang() === 'en'); $('langDe').classList.toggle('on', I.getLang() === 'de');
  status(tx('Load your ROM to start.'));
  window.SR_APP = { state: st, maps, world, tiles, openRom, showTab, openDialog, openText, openAction, openFlag, openCode, codeResolve, doUndo, doRedo, buildRom, saveRom, saveIps, saveProject, loadProjectObject, dirty };
})();
