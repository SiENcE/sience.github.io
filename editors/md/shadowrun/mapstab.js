// Maps tab: an area drawn from the user's ROM (editor/maps.js), collision and door overlays, painting of map blocks and
// editing of door destinations; names of areas and doors and the location code at each door (editor/places.js), whose
// conversation and scene picture can be changed. Registered by app.js with its UI helpers.
(function (root) {
  'use strict';
  const M = root.SRMAP, G = root.SRG, E_ = root.SRE, PL = root.SRPL, D = root.SRD;
  const KINDS = [['district', 'city district'], ['interior', 'interior'], ['building', 'run building'], ['outside', 'wilderness and other']];
  const kindOf = k => (k < 6 ? 'district' : k >= 10 && k < 21 ? 'interior' : M.isBuilding(k) ? 'building' : 'outside');

  function init(ui) {
    const { h, lnk, tx, hex, st, status, TABS } = ui;
    const $ = id => document.getElementById(id);
    const E = () => st.E;
    const areaOf = k => E().maps.areas[k];
    // the area with the edits applied
    function edited(k) {
      const a = areaOf(k);
      return Object.assign({}, a, { blocks: E_.blocksOf(E(), a), cells: a.cells.map((c, layer) => c.map((_, i) => E_.cellValue(E(), a, layer, i))), doors: a.doors.map((_, n) => E_.doorValue(E(), a, n)), rects: E_.rectsOf(E(), a) });
    }
    const ways = () => M.ways(st.rom, E().maps.areas.map(a => Object.assign({}, a, { doors: a.doors.map((_, n) => E_.doorValue(E(), a, n)), rects: E_.rectsOf(E(), a) })));
    const colours = a => M.palette(st.rom, a).map(w => G.rgb(w));
    const kindName = k => tx(KINDS.find(x => x[0] === kindOf(k))[1]);

    // ---- names (read from the ROM, with the text edits) and the location code
    const textAt = a => E_.get(E(), 'text', E_.skey(a));
    // the district name as the travel screen shows it: the phrase from its 4th character, without the last one
    function districtName(k) {
      const x = E().places.districts.find(d => d.area === k);
      if (!x) return null;
      const t = textAt(x.phrase);
      return t.length > PL.PHRASE_SKIP + 1 ? t.slice(PL.PHRASE_SKIP, -1) : t;
    }
    function doorName(k, n) {
      const x = E().places.doors.find(d => d.area === k && d.door === n && !d.placeholder);
      return x ? textAt(x.name) : null;
    }
    let namesCache = null;
    function areaInfo(k) {
      const key = JSON.stringify(E().edits.door);
      if (!namesCache || namesCache.E !== E() || namesCache.key !== key) namesCache = { E: E(), key, list: PL.areaNames(E().places, ways(), M.N_AREAS) };
      return namesCache.list[k];
    }
    // short name of an area: district, first entrance (+ how many more), floor of a building, region
    function placeLabel(k, depth) {
      const x = areaInfo(k);
      if (x.district !== null) return districtName(k);
      if (x.entrances.length) return textAt(x.entrances[0][2]) + (x.entrances.length > 1 ? ' +' + (x.entrances.length - 1) : '');
      if (x.floorOf !== null && !depth) return placeLabel(x.floorOf, 1) + ', ' + tx('floor') + ' ' + (x.floor + 1);
      if (x.region !== null) return districtName(x.region);
      return '';
    }
    const areaName = k => { const l = placeLabel(k); return tx('area') + ' ' + k + ' · ' + (l || kindName(k)); };
    // location entries of a door (one row per distinct case), and the run handlers that apply to any run target
    function entriesAt(k, n) {
      const out = [], seen = new Set();
      E().places.entries.forEach((e, i) => {
        if (e.area !== k || e.door !== n) return;
        const id = JSON.stringify([e.kind, e.run, e.nodeSite, e.sceneSite, e.after, e.conds.filter(c => c[0] !== '?')]);
        if (!seen.has(id)) { seen.add(id); out.push(Object.assign({ index: i }, e)); }
      });
      return out;
    }
    const runEntries = () => E().places.entries.filter((e, i, all) => e.kind === 'run' && all.findIndex(x => x.kind === 'run' && x.node === e.node && x.types.join() === e.types.join()) === i);
    const app = () => root.SR_APP;
    const flagLabel = (a, bit) => D.hex(a & 0xFFFF, 4) + '.' + bit;
    function condText(c) {
      switch (c[0]) {
        case 'flag': return lnk(tx('flag') + ' ' + flagLabel(c[1], c[2]) + ' ' + tx(c[3] ? 'set' : 'clear'), () => app().openFlag(flagLabel(c[1], c[2])));
        case 'random': return tx('random') + ' ' + c[2].replace('lt', '<').replace('ge', '≥').replace('gt', '>').replace('le', '≤') + ' ' + c[3] + ' / ' + c[1];
        case 'cmp': return '$' + hex(c[1], 6) + ' ' + ({ eq: '=', ne: '≠', lt: '<', ge: '≥', gt: '>', le: '≤', lo: '<', hs: '≥', hi: '>', ls: '≤' })[c[2]] + ' ' + c[3];
        case 'same': return tx('this door is a target of the run');
        case 'sign': return '$' + hex(c[1], 6) + ' ' + c[2].map(v => (v < 0 ? '<0' : v > 0 ? '>0' : '0')).join('/');
        default: return tx('another condition');
      }
    }
    const WHEN = { 0: 'visit', '-1': 'run: first target here', 1: 'run: second target here' };
    const AFTER = { stay: 'the door stays shut', enter: 'then the door is used', choice: 'the conversation decides whether the door is used', unknown: '?' };
    function whenText(e) {
      const parts = [];
      if (e.kind === 'story') parts.push(tx('story'));
      if (e.kind === 'run') parts.push(tx('run type') + ' ' + e.types.join(', '));
      else if (e.run !== null) parts.push(tx(WHEN[e.run]));
      else if (e.kind === 'door') parts.push(tx('always'));
      return parts.join(' · ');
    }
    // the picture of a scene header (palette, tiles, tile map of $1F292), as a canvas; cached per ROM and header
    const sceneCache = new Map();
    function scenePicture(header, scale) {
      const key = st.fileName + ':' + header;
      if (!sceneCache.has(key)) {
        const sc = PL.scene(st.rom, header), w = 8 * PL.SCENE_W, hh = 8 * PL.SCENE_H, c = document.createElement('canvas');
        c.width = w; c.height = hh;
        c.getContext('2d').putImageData(toImage(PL.scenePixels(sc), w, hh, sc.palette.map(x => G.rgb(x))), 0, 0);
        sceneCache.set(key, c);
      }
      const src = sceneCache.get(key), out = h('canvas', { class: 'scenePic', title: tx('picture') + ' $' + hex(header, 6), style: 'width:' + src.width * (scale || 1) + 'px;height:' + src.height * (scale || 1) + 'px' });
      out.width = src.width; out.height = src.height;
      out.getContext('2d').drawImage(src, 0, 0);
      return out;
    }
    // one location entry: when, conditions, the conversation (editable), the scene (editable), what happens after
    function entryRow(e, idPrefix) {
      const Ed = E(), nodeKey = e.nodeSite !== null ? E_.placeKey(e.nodeSite) : null, sceneKey = e.sceneSite !== null ? E_.placeKey(e.sceneSite) : null;
      const editable = key => key !== null && E_.base(Ed, 'place', key) !== undefined;
      const node = nodeKey !== null && editable(nodeKey) ? E_.get(Ed, 'place', nodeKey) : e.node;
      const nodeCell = [];
      if (editable(nodeKey)) {
        const input = h('input', { type: 'text', id: idPrefix + 'Node', class: 'mono' + (E_.isEdited(Ed, 'place', nodeKey) ? ' edited' : ''), value: hex(node, 6), style: 'width:6.5em',
          title: tx('node address (6 hex digits)') });
        input.onchange = () => {
          const m = /^\$?([0-9a-f]{1,6})$/i.exec(input.value.trim()), v = m ? parseInt(m[1], 16) : null, why = v === null ? tx('enter a hex number') : E_.placeProblem(Ed, nodeKey, v);
          if (why) { status(why, 'bad'); input.value = hex(node, 6); return; }
          E_.set(Ed, 'place', nodeKey, v);
        };
        nodeCell.push(input, ' ');
      }
      const n = st.P.nodes.get(node);
      nodeCell.push(n ? lnk('→ $' + hex(node, 6) + ' ' + (n.text !== null && !D.isRam(n.text) ? textAt(n.text).replace(/\n+/g, ' ').slice(0, 48) : ''), () => app().openDialog(node)) : '$' + hex(node || 0, 6));
      let sceneCell, picture = null;
      if (e.variant) sceneCell = h('span', { class: 'hint' }, tx('scene of the door (variant table)'));
      else if (editable(sceneKey)) {
        const v = E_.get(Ed, 'place', sceneKey);
        sceneCell = h('select', { id: idPrefix + 'Scene', class: E_.isEdited(Ed, 'place', sceneKey) ? 'edited' : '', onchange: ev => E_.set(Ed, 'place', sceneKey, +ev.target.value) },
          E_.placeIndex(Ed).scenes.map(x => h('option', { value: x, selected: x === v }, '$' + hex(x, 6))));
        picture = scenePicture(v);
      } else {
        sceneCell = e.scene !== null ? '$' + hex(e.scene, 6) : '–';
        if (e.scene !== null) picture = scenePicture(e.scene);
      }
      const conds = e.conds.filter(c => c[0] !== '?' || !e.conds.some(x => x[0] !== '?'));
      return h('div', { class: 'place', id: idPrefix }, picture ? h('div', { class: 'placePic' }, picture) : '',
        h('div', null, h('b', null, whenText(e)), conds.length ? h('span', { class: 'hint' }, ' · ', conds.map((c, i) => [i ? ', ' : '', condText(c)])) : ''),
        h('div', { class: 'next' }, tx('conversation'), nodeCell),
        h('div', { class: 'next' }, tx('picture'), sceneCell, h('span', { class: 'hint' }, tx(AFTER[e.after]))), h('div', { style: 'clear:both' }));
    }
    const isEdited = k => { const a = areaOf(k); return Object.keys(E().edits.cell).concat(Object.keys(E().edits.door), Object.keys(E().edits.rect)).some(key => { const x = parseInt(key, 16); return a.layers.some(l => x >= l && x < l + 2 * a.width * a.height) || (a.doorTable && x >= a.doorTable && x < a.doorTable + M.DOORS) || (x >= a.collision && x < a.collision + 10 * a.rects.length); }); };

    function openArea(k, cell) {
      if (k !== st.map.area) st.map.rect = null;
      st.map.area = k; st.map.mark = cell === undefined ? null : cell; st.map.door = null;
      if (st.tab !== 'maps') ui.showTab('maps'); else { TABS.maps.render(); $('d-maps').scrollTop = 0; }
    }
    // open an area with one of its doors marked and its location code in view
    function openDoor(k, n) {
      const a = areaOf(k), d = doorCells(edited(k)).find(x => x.number === n);
      st.map.area = k; st.map.door = n; st.map.mark = d ? d.y * a.width + d.x : null;
      if (st.tab !== 'maps') ui.showTab('maps'); else TABS.maps.render();
      const row = $('placeDoor' + n);
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    }

    // indices -> ImageData
    function toImage(pix, w, hgt, pal) {
      const img = new ImageData(w, hgt), d = img.data;
      for (let i = 0; i < pix.length; i++) { const c = pal[pix[i]]; d[4 * i] = c[0]; d[4 * i + 1] = c[1]; d[4 * i + 2] = c[2]; d[4 * i + 3] = 255; }
      return img;
    }
    // the rendered picture of an area (cached until its cells or the layer switches change)
    let cache = null;
    function picture(a) {
      const V = st.map, layers = (V.back ? 1 : 0) | (V.front ? 2 : 0), key = [st.rom && st.fileName, a.id, layers, a.cells[0].join(), a.cells[1].join(), E_.tileVersion(E()), E_.blockVersion(E())].join('|');
      if (!cache || cache.key !== key) {
        const c = document.createElement('canvas');
        c.width = 32 * a.width; c.height = 32 * a.height;
        c.getContext('2d').putImageData(toImage(M.pixels(E_.tileRom(E()), a, layers), c.width, c.height, colours(a)), 0, 0);
        cache = { key, canvas: c };
      }
      return cache.canvas;
    }
    const COLL = { 0x20: '#40c0ff', 0x40: '#c040ff', 0x60: '#ff3030', 0x80: '#ff9000', 0xA0: '#30ff60', 0xC0: '#ffe000', 0xE0: '#ff60c0', 0: '#ffffff' };
    function draw() {
      const cv = $('mapCv');
      if (!cv) return;
      const V = st.map, a = edited(V.area), z = V.zoom;
      cv.width = Math.round(32 * a.width * z); cv.height = Math.round(32 * a.height * z);
      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = z < 1;
      g.drawImage(picture(a), 0, 0, cv.width, cv.height);
      const cell = 32 * z, grid = M.collision(a.rects);
      if (V.coll || V.tool === 'coll') for (let y = 0; y < Math.min(M.GRID, a.height); y++) for (let x = 0; x < Math.min(M.GRID, a.width); x++) {
        const v = grid[y * M.GRID + x];
        if (!v) continue;
        g.fillStyle = COLL[v & 0xE0]; g.globalAlpha = (v & 0xE0) === M.WALL ? 0.28 : 0.5;
        g.fillRect(x * cell, y * cell, cell, cell);
      }
      g.globalAlpha = 1;
      if (V.grid) {
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.beginPath();
        for (let x = 0; x <= a.width; x++) { g.moveTo(x * cell + 0.5, 0); g.lineTo(x * cell + 0.5, cv.height); }
        for (let y = 0; y <= a.height; y++) { g.moveTo(0, y * cell + 0.5); g.lineTo(cv.width, y * cell + 0.5); }
        g.stroke();
      }
      if (V.doors) {
        g.font = 'bold ' + Math.max(10, Math.round(11 * Math.max(1, z))) + 'px system-ui';
        for (const d of doorCells(a)) {
          g.strokeStyle = d.number === V.door ? '#ffffff' : '#ffe000'; g.lineWidth = d.number === V.door ? 4 : 2; g.strokeRect(d.x * cell + 1, d.y * cell + 1, cell - 2, cell - 2);
          const nm = a.id < M.OUTDOOR ? doorName(a.id, d.number) : null;
          const label = d.number + (d.to === null ? '' : ' → ' + d.to) + (nm ? ' · ' + nm : ''), w = g.measureText(label).width + 6;
          g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(d.x * cell, d.y * cell - 14, w, 14);
          g.fillStyle = '#ffe000'; g.fillText(label, d.x * cell + 3, d.y * cell - 3);
        }
      }
      if (V.tool === 'coll' && V.rect !== null && V.rect < a.rects.length) {        // the selected rectangle and its size handle
        const r = a.rects[V.rect], x = (r[0] >> 5) * cell, y = (r[2] >> 5) * cell, w = ((r[1] >> 5) - (r[0] >> 5) + 1) * cell, hh = ((r[3] >> 5) - (r[2] >> 5) + 1) * cell;
        g.strokeStyle = '#000'; g.lineWidth = 5; g.strokeRect(x, y, w, hh);
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, y, w, hh);
        g.fillStyle = '#fff'; g.fillRect(x + w - Math.max(6, cell / 3), y + hh - Math.max(6, cell / 3), Math.max(6, cell / 3), Math.max(6, cell / 3));
      }
      if (V.mark !== null) {
        const x = V.mark % a.width, y = Math.floor(V.mark / a.width);
        g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x * cell, y * cell, cell, cell);
      }
    }
    // one label per door number of the area: its first cell and where it leads
    function doorCells(a) {
      const grid = M.collision(a.rects), out = [], seen = new Set(), w = ways().filter(x => x[1] === a.id);
      for (let c = 0; c < grid.length; c++) {
        const v = grid[c], type = v & 0xE0, number = v & 0x1F;
        if (!type || type === M.WALL || seen.has(number)) continue;
        const way = w.find(x => x[2] === number && x[0] !== 'floor');
        if (number >= 24 && !way) continue;          // special cells (lifts, objects)
        seen.add(number);
        out.push({ x: c % M.GRID, y: Math.floor(c / M.GRID), number, to: way ? way[3] : null });
      }
      return out;
    }

    // ---- block picker
    function drawPicker(a) {
      const cv = $('blockCv');
      if (!cv) return;
      const n = a.blocks.length >> 5, cols = 8, first = st.map.blockPage * 128, list = [];
      for (let b = first; b < Math.min(n, first + 128); b++) list.push(b);
      const s = M.blockSheet(E_.tileRom(E()), a, list, cols);
      const off = document.createElement('canvas');
      off.width = s.width; off.height = s.height;
      off.getContext('2d').putImageData(toImage(s.pixels, s.width, s.height, colours(a)), 0, 0);
      cv.width = s.width; cv.height = s.height;
      const g = cv.getContext('2d');
      g.drawImage(off, 0, 0);
      const i = st.map.block - first;
      if (i >= 0 && i < list.length) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(32 * (i % cols) + 1, 32 * Math.floor(i / cols) + 1, 30, 30); }
    }
    function setBlock(b) {
      const a = areaOf(st.map.area);
      st.map.block = Math.max(0, Math.min((a.blocks.length >> 5) - 1, b));
      st.map.blockPage = Math.floor(st.map.block / 128);
      TABS.maps.render();
    }

    // ---- list
    function list() {
      const el = $('l-maps'), V = st.map, rows = [];
      el.textContent = '';
      const filter = h('select', { id: 'mapKind', onchange: e => { V.filter = e.target.value; list(); } }, h('option', { value: 'all' }, tx('all areas')), KINDS.map(([v, l]) => h('option', { value: v, selected: V.filter === v }, tx(l))));
      for (const a of E().maps.areas) {
        if (V.filter !== 'all' && kindOf(a.id) !== V.filter) continue;
        rows.push({ key: a.id, cells: [String(a.id), placeLabel(a.id) || '–', kindName(a.id), a.width + ' × ' + a.height], cls: isEdited(a.id) ? 'ed' : '' });
      }
      el.append(h('div', { class: 'filters' }, filter), ui.listTable([[tx('area'), 'mono'], [tx('name')], [tx('kind')], [tx('blocks'), 'mono']], rows, V.area, k => openArea(k), 'mapTable'));
    }

    function side(a) {
      const V = st.map, all = ways(), box = h('div', { id: 'mapSide' });
      const chip = k => lnk(String(k), () => openArea(k), areaName(k));
      const shared = E().maps.areas.filter(x => x.id !== a.id && x.layers.some(l => a.layers.includes(l))).map(x => x.id);
      const info = areaInfo(a.id);
      box.append(h('h4', null, areaName(a.id)),
        info.district !== null ? h('div', { class: 'hint', id: 'areaNameInfo' }, tx('Name from the district table of the ROM (run descriptions, travel screen).'))
          : info.entrances.length ? h('div', { class: 'hint', id: 'areaNameInfo' }, tx('Entered through') + ' ', info.entrances.map(([k, n, x], i) => [i ? ', ' : '', lnk(textAt(x), () => openDoor(k, n), areaName(k) + ' · ' + tx('door') + ' ' + n)]))
            : info.floorOf !== null ? h('div', { class: 'hint', id: 'areaNameInfo' }, tx('Floor') + ' ' + (info.floor + 1) + ' ' + tx('of the building of') + ' ', lnk(areaName(info.floorOf), () => openArea(info.floorOf)))
              : info.region !== null ? h('div', { class: 'hint', id: 'areaNameInfo' }, tx('Part of the wilderness around') + ' ' + districtName(info.region)) : '',
        h('div', { class: 'hint' }, a.width + ' × ' + a.height + ' ' + tx('blocks of 32 pixels') + ' · ' + (a.blocks.length >> 5) + ' ' + tx('block types') + ' · ' + tx('music') + ' ' + a.music + ' · header $' + hex(a.header, 6)),
        shared.length ? h('div', { class: 'warn' }, tx('Shares map layers with area') + ' ' + shared.join(', ')) : '');
      if (V.tool === 'coll') box.append(rectPanel(a));
      if (a.doors.length) {
        box.append(h('h4', null, tx('Doors')), h('table', { id: 'doorTable' }, h('thead', null, h('tr', null, [tx('door'), tx('place'), tx('leads to'), tx('on the map')].map(x => h('th', null, x)))),
          h('tbody', null, a.doors.map((v, n) => {
            const on = a.rects.some(r => (r[4] & 0x1F) === n && (r[4] & 0xE0) && (r[4] & 0xE0) !== M.WALL), key = E_.doorKey(areaOf(a.id), n);
            const s = h('select', { id: 'door' + n, class: E_.isEdited(E(), 'door', key) ? 'edited' : '', onchange: e => E_.set(E(), 'door', key, +e.target.value) },
              Array.from({ length: M.N_AREAS }, (_, k) => h('option', { value: k, selected: k === v }, areaName(k))));
            const nm = doorName(a.id, n), here = entriesAt(a.id, n).length;
            return h('tr', { class: (on ? '' : 'unused') + (n === V.door ? ' sel' : '') }, h('td', null, String(n)),
              h('td', { class: 'doorName', title: nm || '' }, nm || (here ? '' : '–'), here ? [' ', lnk('💬', () => openDoor(a.id, n), tx('conversations at this door'))] : ''),
              h('td', null, s, ' ', lnk('→', () => openArea(v), tx('go to') + ' ' + areaName(v))), h('td', null, on ? tx('yes') : '–'));
          }))));
      }
      // the location code at the doors of this area
      const doorsHere = [...new Set(E().places.entries.filter(e => e.area === a.id && e.door !== null).map(e => e.door))].sort((x, y) => x - y);
      if (doorsHere.length) {
        box.append(h('h4', { id: 'placeHead' }, tx('At the doors')), h('div', { class: 'hint' }, tx('What the location code ($1F5CA) does when the team walks into a door: the first case whose conditions hold shows its conversation with the scene picture. Conversation and scene can be changed.')));
        const runDoors = new Set(E().places.entries.filter(e => e.area === a.id && (e.run === -1 || e.run === 1)).map(e => e.door));
        for (const n of doorsHere) {
          const nm = doorName(a.id, n);
          box.append(h('div', { class: 'placeDoor' + (n === V.door ? ' sel' : ''), id: 'placeDoor' + n }, h('h5', null, tx('door') + ' ' + n + (nm ? ' · ' + nm : '')),
            entriesAt(a.id, n).map((e, i) => entryRow(e, 'place' + n + '_' + i)),
            runDoors.has(n) ? h('div', { class: 'hint' }, tx('On a run that targets this door, the run handlers come first:') + ' ', runEntries().map((e, i) => [i ? ', ' : '', lnk(tx('type') + ' ' + e.types.join('/') + ' $' + hex(e.node, 6), () => app().openDialog(e.node))])) : ''));
        }
      }
      const other = all.filter(w => w[1] === a.id && w[0] !== 'door'), inn = all.filter(w => w[3] === a.id);
      const KIND = { edge: 'map edge', link: 'path', floor: 'lift / stairs' };
      if (other.length) box.append(h('h4', null, tx('Other ways out')), h('div', null, other.map(w => h('div', null, tx(KIND[w[0]]) + (w[0] === 'floor' ? ' ' : ' (' + tx('door') + ' ' + w[2] + ') ') + '→ ', chip(w[3])))));
      box.append(h('h4', null, tx('Reached from')), h('div', { class: 'chips' }, inn.length ? inn.map(w => chip(w[1])) : h('span', { class: 'hint' }, E().maps.travel.includes(a.id) ? tx('the travel screen') : tx('no way found in the map data (the story code leads there)'))),
        E().maps.travel.includes(a.id) && inn.length ? h('div', { class: 'hint' }, tx('Also a destination of the travel screen.')) : '');
      const tool = V.tool;
      if (tool === 'paint1' || tool === 'paint2') {
        const n = a.blocks.length >> 5;
        const num = h('input', { type: 'number', id: 'blockNum', value: V.block, min: 0, max: n - 1, style: 'width:6em', onchange: e => setBlock(+e.target.value || 0) });
        const cv = h('canvas', { id: 'blockCv' });
        cv.onclick = ev => { const r = cv.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left) * cv.width / r.width / 32), y = Math.floor((ev.clientY - r.top) * cv.height / r.height / 32); setBlock(V.blockPage * 128 + 8 * y + x); };
        box.append(h('h4', null, tx('Block to paint')), h('div', { class: 'tools' }, num,
          h('button', { class: 'small', id: 'blockPrev', disabled: V.blockPage <= 0, onclick: () => { V.blockPage--; TABS.maps.render(); } }, '←'),
          h('button', { class: 'small', id: 'blockNext', disabled: 128 * (V.blockPage + 1) >= n, onclick: () => { V.blockPage++; TABS.maps.render(); } }, '→'),
          h('span', { class: 'hint' }, tx('right click on the map takes its block')),
          lnk(tx('show in Tiles'), () => root.SR_APP.tiles.openBlock(a.id, V.block), tx('the block with its tiles in the Tiles tab'))), cv);
      }
      return box;
    }

    // ---- collision rectangles
    const TYPES = [[0x00, 'free'], [M.WALL, 'wall'], [0x80, 'special $80'], [0xA0, 'special $A0'], [0xC0, 'special $C0'], [0xE0, 'special $E0']];
    const inside = (r, x, y) => x >= r[0] >> 5 && x <= r[1] >> 5 && y >= r[2] >> 5 && y <= r[3] >> 5;
    // what a cell with this attribute does in area k (see formats/MAPS.md)
    function meaning(k, v) {
      const type = v & 0xE0, n = v & 0x1F, a = edited(k);
      if (type === 0) return tx('free');
      if (type === M.WALL) return tx('wall');
      if (M.LINKED.includes(k) && n >= 8 && n < 12) return tx('path of the wilderness');
      if (n < M.DOORS && a.doors.length) return tx('door') + ' ' + n + ' → ' + areaName(a.doors[n]) + (doorName(k, n) ? ' (' + doorName(k, n) + ')' : '');
      if (n === 16) return tx('map edge');
      if (n === 28 || n === 29) return tx('lift / stairs');
      if (n >= 24) return tx('special cell') + ' ' + n;
      return tx('door') + ' ' + n + ' (' + tx('leads back where the team came from') + ')';
    }
    function rectPanel(a) {
      const V = st.map, box = h('div', { id: 'rectPanel' }, h('h4', null, tx('Collision rectangle')));
      if (V.rect === null || V.rect >= a.rects.length) {
        box.append(h('div', { class: 'hint' }, tx('Click a cell to select the rectangle the game uses there (the last one that covers it). Drag it to move it, drag its corner to resize it.')));
        return box;
      }
      const i = V.rect, base = areaOf(a.id), r = a.rects[i];
      const set = pairs => E_.setMany(E(), 'rect', pairs.map(([f, v]) => [E_.rectKey(base, i, f), v]));
      const cellIn = (id, f, label) => h('label', null, tx(label), h('input', { type: 'number', id, value: r[f] >> 5, min: 0, max: M.GRID - 1, style: 'width:4.5em',
        onchange: e => set([[f, (Math.max(0, +e.target.value || 0) << 5) | (r[f] & 31)]]) }));
      const shift = (dx, dy) => set([[0, r[0] + 32 * dx], [1, r[1] + 32 * dx], [2, r[2] + 32 * dy], [3, r[3] + 32 * dy]].filter(([f, v]) => v >= 0).length === 4
        ? [[0, r[0] + 32 * dx], [1, r[1] + 32 * dx], [2, r[2] + 32 * dy], [3, r[3] + 32 * dy]] : []);
      const types = TYPES.some(([t]) => t === (r[4] & 0xE0)) ? TYPES : TYPES.concat([[r[4] & 0xE0, '$' + hex(r[4] & 0xE0, 2)]]);
      const edited_ = Array.from({ length: E_.RECT_FIELDS }, (_, f) => E_.isEdited(E(), 'rect', E_.rectKey(base, i, f))).some(x => x);
      const shared = E_.mapIndex(E()).rects.get(base.collision + 10 * i).map(u => u.area).filter(k => k !== a.id);
      box.append(
        h('div', { class: 'tools' }, h('button', { class: 'small', id: 'rectPrev', disabled: i === 0, onclick: () => { V.rect--; TABS.maps.render(); } }, '←'),
          h('b', { id: 'rectTitle' }, tx('rectangle') + ' ' + i + ' / ' + a.rects.length), h('button', { class: 'small', id: 'rectNext', disabled: i + 1 >= a.rects.length, onclick: () => { V.rect++; TABS.maps.render(); } }, '→'),
          edited_ ? h('button', { class: 'small', id: 'rectRevert', onclick: () => set([0, 1, 2, 3, 4].map(f => [f, base.rects[i][f]])) }, tx('revert')) : ''),
        h('div', { class: 'hint mono' }, 'x ' + r[0] + '-' + r[1] + ', y ' + r[2] + '-' + r[3] + ' px · $' + hex(base.collision + 10 * i, 6)),
        h('div', { class: 'tools rectCells' }, cellIn('rectX1', 0, 'x from'), cellIn('rectX2', 1, 'to'), cellIn('rectY1', 2, 'y from'), cellIn('rectY2', 3, 'to')),
        h('div', { class: 'tools' }, tx('move'), ...[['←', -1, 0], ['→', 1, 0], ['↑', 0, -1], ['↓', 0, 1]].map(([l, dx, dy]) => h('button', { class: 'small', onclick: () => shift(dx, dy) }, l))),
        h('div', { class: 'tools' }, h('label', null, tx('type'), h('select', { id: 'rectType', class: E_.isEdited(E(), 'rect', E_.rectKey(base, i, 4)) ? 'edited' : '', onchange: e => set([[4, +e.target.value | (r[4] & 0x1F)]]) },
          types.map(([t, l]) => h('option', { value: t, selected: t === (r[4] & 0xE0) }, tx(l))))),
          h('label', null, tx('number'), h('input', { type: 'number', id: 'rectNum', value: r[4] & 0x1F, min: 0, max: 31, style: 'width:4em', onchange: e => set([[4, (r[4] & 0xE0) | (Math.max(0, Math.min(31, +e.target.value || 0)))]]) }))),
        h('div', { id: 'rectMeaning' }, meaning(a.id, r[4])),
        shared.length ? h('div', { class: 'warn' }, tx('The same rectangle list belongs to area') + ' ' + shared.join(', ')) : '',
        h('div', { class: 'hint' }, tx('The game fills its collision map with the rectangles in order: a later one covers earlier ones, "free" clears the cells below it. Their number is fixed (there is no room for more); a rectangle you do not need can be made free or moved onto another one.')));
      return box;
    }
    let rdrag = null, rstroke = 0;
    function rectDown(ev, c) {
      const V = st.map, a = edited(V.area), r = V.rect !== null ? a.rects[V.rect] : null;
      if (r && inside(r, c.x, c.y)) {
        const z = 32 * V.zoom, cv = $('mapCv').getBoundingClientRect(), fx = (ev.clientX - cv.left) / z - c.x, fy = (ev.clientY - cv.top) / z - c.y;
        const corner = c.x === r[1] >> 5 && c.y === r[3] >> 5 && fx > 0.6 && fy > 0.6;
        rdrag = { mode: corner ? 'size' : 'move', x: c.x, y: c.y, orig: r.slice(), stroke: ++rstroke };
        return;
      }
      let found = null;
      a.rects.forEach((x, i) => { if (inside(x, c.x, c.y)) found = i; });
      V.rect = found;
      TABS.maps.render();
    }
    function rectMove(c) {
      const V = st.map, o = rdrag.orig, dx = c.x - rdrag.x, dy = c.y - rdrag.y, base = areaOf(V.area);
      let v;
      if (rdrag.mode === 'move') v = [o[0] + 32 * Math.max(dx, -(o[0] >> 5)), o[1] + 32 * Math.max(dx, -(o[0] >> 5)), o[2] + 32 * Math.max(dy, -(o[2] >> 5)), o[3] + 32 * Math.max(dy, -(o[2] >> 5))];
      else v = [o[0], Math.max(o[1] + 32 * dx, (o[0] & ~31) | (o[1] & 31)), o[2], Math.max(o[3] + 32 * dy, (o[2] & ~31) | (o[3] & 31))];
      E_.setMany(E(), 'rect', v.map((x, f) => [E_.rectKey(base, V.rect, f), x]), 'rect ' + rdrag.stroke);
    }

    function cellAt(ev, a) {
      const cv = $('mapCv'), r = cv.getBoundingClientRect(), x = Math.floor((ev.clientX - r.left) / (32 * st.map.zoom)), y = Math.floor((ev.clientY - r.top) / (32 * st.map.zoom));
      return x >= 0 && y >= 0 && x < a.width && y < a.height ? { x, y, i: y * a.width + x } : null;
    }
    let stroke = 0;
    function paint(c) {
      const a = areaOf(st.map.area), layer = st.map.tool === 'paint1' ? 0 : 1;
      E_.set(E(), 'cell', E_.cellKey(a, layer, c.i), st.map.block, 'paint ' + stroke);
    }

    TABS.maps = {
      render() {
        list();
        const el = $('d-maps'), V = st.map, a = edited(V.area);
        const keep = $('mapWrap') ? [$('mapWrap').scrollLeft, $('mapWrap').scrollTop, +$('mapWrap').dataset.area] : null;
        el.textContent = '';
        const check = (id, key, label) => h('label', null, h('input', { type: 'checkbox', id, checked: V[key], onchange: e => { V[key] = e.target.checked; draw(); } }), tx(label));
        const bar = h('div', { class: 'tools' },
          h('h3', { id: 'mapTitle', style: 'margin:0' }, areaName(a.id)),
          h('label', null, tx('tool'), h('select', { id: 'mapTool', onchange: e => { V.tool = e.target.value; TABS.maps.render(); } },
            [['look', 'look'], ['paint1', 'paint layer 1 (behind)'], ['paint2', 'paint layer 2 (in front)'], ['coll', 'edit collision']].map(([v, l]) => h('option', { value: v, selected: V.tool === v }, tx(l))))),
          h('label', null, tx('zoom'), h('select', { id: 'mapZoom', onchange: e => { V.zoom = +e.target.value; draw(); } }, [0.25, 0.5, 1, 2].map(z => h('option', { value: z, selected: V.zoom === z }, z * 100 + ' %')))),
          check('mapBack', 'back', 'layer 1'), check('mapFront', 'front', 'layer 2'), check('mapColl', 'coll', 'collision'), check('mapDoors', 'doors', 'doors'), check('mapGrid', 'grid', 'grid'));
        const cv = h('canvas', { id: 'mapCv' });
        const wrap = h('div', { id: 'mapWrap' }, cv);
        wrap.dataset.area = a.id;
        cv.oncontextmenu = ev => { ev.preventDefault(); const c = cellAt(ev, a); if (c && (V.tool === 'paint1' || V.tool === 'paint2')) setBlock(edited(V.area).cells[V.tool === 'paint1' ? 0 : 1][c.i]); };
        cv.onmousedown = ev => {
          if (ev.button !== 0) return;
          const c = cellAt(ev, a);
          if (!c) return;
          if (V.tool === 'look') { const d = V.doors && doorCells(edited(V.area)).find(x => x.x === c.x && x.y === c.y && x.to !== null); if (d) openArea(d.to); return; }
          if (V.tool === 'coll') { rectDown(ev, c); return; }
          stroke++; st.map.painting = true; paint(c);
        };
        cv.onmousemove = ev => {
          const now = edited(V.area), c = cellAt(ev, now);
          if (!c) return;
          const v = c.x < M.GRID && c.y < M.GRID ? M.collision(now.rects)[c.y * M.GRID + c.x] : 0;
          status('x ' + c.x + ', y ' + c.y + ' · ' + tx('layer 1') + ': ' + now.cells[0][c.i] + ' · ' + tx('layer 2') + ': ' + now.cells[1][c.i] + ' · ' + tx('collision') + ' $' + hex(v) + (v ? ' (' + ((v & 0xE0) === M.WALL ? tx('wall') : tx('door') + ' ' + (v & 0x1F)) + ')' : ''));
          if (st.map.painting && ev.buttons & 1) paint(c);
          if (rdrag && ev.buttons & 1) rectMove(c);
        };
        el.append(bar, h('div', { class: 'hint' }, V.tool === 'coll' ? tx('Collision decides where one can walk and where doors are. Painted blocks only change the picture: keep both in step.')
          : tx('Painted blocks change how the map looks, not where one can walk: edit the collision rectangles with the tool "edit collision".')),
          h('div', { id: 'mapRow' }, wrap, side(a)));
        draw();
        drawPicker(a);
        if (keep && keep[2] === a.id) { wrap.scrollLeft = keep[0]; wrap.scrollTop = keep[1]; }
      },
    };
    root.addEventListener('mouseup', () => { if (st.map) st.map.painting = false; rdrag = null; });
    return { openArea, openDoor, scenePicture, ways, kindOf, areaName, placeLabel, districtName, doorName, entriesAt, whenText, toImage, colours, edited, KINDS };
  }
  root.SRMapsTab = { init };
})(window);
