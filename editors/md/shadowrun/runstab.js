// Runs tab: the run generator of the game (editor/places.js runs): the 8 offers of each giver with kind, karma and pay,
// the run kinds with their targets, the target lists and the door table of the pick-up runs. Offers, target lists and
// the door table are editable (edit kind "run"). Registered by app.js with its UI helpers.
(function (root) {
  'use strict';
  const PL = root.SRPL, E_ = root.SRE;

  function init(ui, maps) {
    const { h, lnk, tx, hex, st, TABS } = ui;
    const $ = id => document.getElementById(id);
    const E = () => st.E;
    const SETUP = { area: 'a district', doors: 'two doors (pick up, deliver)', pairs: 'one door of a list', fixed: 'a fixed door', special: 'special targets (not decoded)' };
    const doorLabel = (k, n) => (maps.districtName(k) || tx('area') + ' ' + k) + ' · ' + tx('door') + ' ' + n + (maps.doorName(k, n) ? ' ' + maps.doorName(k, n) : '');
    const doorLink = (k, n) => (n === null ? lnk(maps.districtName(k) || String(k), () => maps.openArea(k)) : lnk(doorLabel(k, n), () => maps.openDoor(k, n)));
    const edited = addr => E_.isEdited(E(), 'run', E_.runKey(addr));
    const val = addr => E_.runValue(E(), addr);
    function num(id, addr, max, width) {
      return h('input', { type: 'number', id, min: 0, max, value: val(addr), class: edited(addr) ? 'edited' : '', style: 'width:' + (width || 6) + 'em',
        onchange: e => E_.set(E(), 'run', E_.runKey(addr), Math.max(0, Math.round(+e.target.value || 0))) });
    }
    // area and door of a target, as two selects (only districts 0-5 have door names)
    function doorPick(id, areaAddr, doorAddr, fixedArea) {
      const k = fixedArea !== undefined ? fixedArea : val(areaAddr), n = val(doorAddr);
      const doors = E().places.doors.filter(x => x.area === k);
      const out = [];
      if (fixedArea === undefined) out.push(h('select', { id: id + 'A', class: edited(areaAddr) ? 'edited' : '', onchange: e => E_.set(E(), 'run', E_.runKey(areaAddr), +e.target.value) },
        E().places.districts.filter(x => x.area < 6).map(x => h('option', { value: x.area, selected: x.area === k }, x.area + ' ' + maps.districtName(x.area)))));
      out.push(h('select', { id: id + 'D', class: edited(doorAddr) ? 'edited' : '', onchange: e => E_.set(E(), 'run', E_.runKey(doorAddr), +e.target.value) },
        doors.map(x => h('option', { value: x.door, selected: x.door === n }, x.door + ' ' + (x.placeholder ? '(' + tx('no name') + ')' : maps.doorName(k, x.door) || ''))),
        doors.some(x => x.door === n) ? '' : h('option', { value: n, selected: true }, n + ' ?')));
      out.push(' ', lnk('→', () => maps.openDoor(k, n), tx('open the door in the Maps tab')));
      return out;
    }
    function targetsText(R, kind, giver) {
      const t = PL.runTargets(R, kind, giver);
      if (t === null) return h('span', { class: 'hint' }, tx('special targets (not decoded)'));
      const k = R.kinds[kind];
      if (k.setup === 'doors') return h('span', null, (giver === 0 ? maps.districtName(k.giver0[0][0]) : t.length / R.doorTable.per + ' ' + tx('districts')) + ', ' + tx('two doors of the door table'));
      return h('span', { class: 'chips' }, t.slice(0, 6).map(([a, n]) => doorLink(a, n)), t.length > 6 ? '…' : '');
    }

    TABS.runs = {
      render() {
        const el = $('d-runs'), R = E_.runsEdited(E());
        el.textContent = '';
        el.append(h('h3', null, tx('Runs')), h('div', { class: 'hint' }, tx('The game makes a run offer with routine $1E69C: the giver (who sits in the interior the team is in) has 8 offers, one is chosen at random. Pay = base + 5 × a random number up to range × the level byte $FF018C of the team leader. The kind decides the run type and how the targets are chosen. Checked in the game with the generator itself.')));
        // offers per giver
        const kindOpts = v => R.kinds.map(k => h('option', { value: k.kind, selected: k.kind === v }, k.kind + ' · ' + tx('type') + ' ' + k.type + ' · ' + tx(SETUP[k.setup])));
        for (const g of R.givers) {
          const rows = R.offers.filter(o => o.giver === g.giver).map(o => {
            const kind = o.kind, id = 'run' + g.giver + '_' + o.index;
            return h('tr', null, h('td', { class: 'mono' }, String(o.index)),
              h('td', null, h('select', { id: id + 'Kind', class: edited(o.addr) ? 'edited' : '', onchange: e => E_.set(E(), 'run', E_.runKey(o.addr), +e.target.value) }, kindOpts(kind))),
              h('td', null, num(id + 'Karma', o.addr + 1, 255, 4)),
              h('td', null, num(id + 'Pay', o.addr + 2, 65535), ' + 5 × ', num(id + 'Range', o.addr + 4, 65535, 4), ' × ' + tx('level')),
              h('td', null, kind < R.kinds.length ? targetsText(R, kind, g.giver) : '?'));
          });
          el.append(h('h4', { id: 'giver' + g.giver }, tx('Giver') + ' ' + g.giver, g.areas.length ? h('span', { class: 'hint' }, ' · ' + tx('in') + ' ', g.areas.map((k, i) => [i ? ', ' : '', lnk(maps.areaName(k), () => maps.openArea(k))])) : ''),
            h('table', { class: 'runTable', id: 'giverTable' + g.giver }, h('thead', null, h('tr', null, ['#', tx('kind'), tx('karma'), tx('pay (¥)'), tx('targets')].map(x => h('th', null, x)))), h('tbody', null, rows)));
        }
        // kinds
        el.append(h('h4', null, tx('Run kinds')), h('table', { class: 'runTable', id: 'kindTable' }, h('thead', null, h('tr', null, [tx('kind'), tx('run type'), tx('targets'), tx('setup routine')].map(x => h('th', null, x)))),
          h('tbody', null, R.kinds.map(k => h('tr', null, h('td', { class: 'mono' }, String(k.kind)), h('td', { class: 'mono' }, String(k.type)), h('td', null, tx(SETUP[k.setup]), k.setup === 'special' ? '' : [': ', targetsText(R, k.kind, 1)]),
            h('td', null, lnk('$' + hex(k.handler, 6), () => root.SR_APP.openCode(k.handler))))))));
        // target lists
        el.append(h('h4', null, tx('Target lists')), h('div', { class: 'hint' }, tx('One pair is chosen at random. A target must be a named door of a district: its name goes into the run description, and the location code reacts when the team walks into it.')));
        for (const l of R.lists) {
          el.append(h('div', { class: 'box runList', id: 'runList' + hex(l.addr, 6) }, h('b', null, '$' + hex(l.addr, 6)), h('span', { class: 'hint' }, ' · ' + tx('kinds') + ' ' + l.kinds.join(', ')),
            Array.from({ length: l.n }, (_, i) => h('div', { class: 'tools' }, String(i), doorPick('runList' + hex(l.addr, 6) + '_' + i, l.addr + 2 * i, l.addr + 2 * i + 1)))));
        }
        // door table of the pick-up runs
        const t = R.doorTable;
        if (t) {
          el.append(h('h4', null, tx('Door table of kinds 1 and 2')), h('div', { class: 'hint' }, tx('For each district one of these doors is chosen at random, once for the pick-up and once for the delivery (in another district).')));
          for (let a = 0; a < t.areas; a++) el.append(h('div', { class: 'tools runDoors' }, h('b', { style: 'min-width:12em' }, a + ' ' + maps.districtName(a)),
            Array.from({ length: t.per }, (_, i) => h('span', { class: 'runDoor' }, doorPick('runDoor' + a + '_' + i, null, t.addr + t.per * a + i, a)))));
        }
      },
    };
    return {};
  }
  root.SRRunsTab = { init };
})(window);
