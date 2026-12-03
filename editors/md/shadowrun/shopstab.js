// Shops tab: the item table and the shops of the game (editor/items.js): which door leads to which shop, the stock
// lists with their prices, spells, accessories, cyberware, decks, programs and deck upgrades. Prices and the stock rows
// are editable (edit kind "shop"). Registered by app.js with its UI helpers.
(function (root) {
  'use strict';
  const IT = root.SRIT, E_ = root.SRE;

  function init(ui, maps) {
    const { h, lnk, tx, hex, st, TABS } = ui;
    const $ = id => document.getElementById(id);
    const E = () => st.E;
    const name = a => IT.text(E().rom, a);
    const edited = addr => E_.isEdited(E(), 'shop', E_.shopKey(addr));
    const val = addr => E_.shopValue(E(), addr);
    const setVal = (addr, v) => E_.set(E(), 'shop', E_.shopKey(addr), v);
    function num(id, addr, width) {
      const x = E_.shopIndex(E()).get(addr);
      return h('input', { type: 'number', id, min: 0, max: x.max, value: val(addr), class: edited(addr) ? 'edited' : '', style: 'width:' + (width || 7) + 'em',
        onchange: e => setVal(addr, Math.max(0, Math.round(+e.target.value || 0))) });
    }
    const MENUS = { weapons: 'Weapons', armour: 'Armour', equipment: 'Equipment', magicItems: 'Magic items', foci: 'Magic foci' };
    const shopName = s => name(E().items.shops[s].name);
    const itemName = id => (id === IT.AMMO ? tx('gun clips') : id === IT.EMPTY ? '—' : E().items.items[id] ? name(E().items.items[id].addr) : '?');
    // the items a stock row may hold: gear with a description, and the gun clips
    const sellable = () => E().items.items.filter(it => !it.spell && it.info !== 0xFFFFFFFF);
    function itemSelect(id, addr) {
      const v = val(addr), opts = [[IT.EMPTY, '— ' + tx('empty')], [IT.AMMO, '$45 ' + tx('gun clips')]].concat(sellable().map(it => [it.id, it.id + ' ' + name(it.addr)]));
      return h('select', { id, class: edited(addr) ? 'edited' : '', onchange: e => setVal(addr, +e.target.value) },
        opts.map(([k, t]) => h('option', { value: k, selected: k === v }, t)), opts.some(([k]) => k === v) ? '' : h('option', { value: v, selected: true }, v + ' ?'));
    }
    const doorsOf = s => E().items.doors.filter(x => x[0] === s);
    const doorLinks = s => doorsOf(s).map(([, k, n, menu], i) => [i ? ', ' : '', lnk((maps.districtName(k) || tx('area') + ' ' + k) + ' · ' + tx('door') + ' ' + n + (menu === 'clinic' ? ' (' + tx('clinic') + ')' : ''), () => maps.openDoor(k, n), tx('open the door in the Maps tab'))]);
    const price = n => n.toLocaleString('en-US').replace(/,/g, ' ') + '¥';

    function stockTable(l) {
      const its = E_.itemsEdited(E()), id = 'stock' + hex(l.addr, 6) + '_';
      return h('table', { class: 'runTable', id: id + 'T' }, h('thead', null, h('tr', null, ['#', tx('item'), tx('count / rating'), tx('factor'), tx('price')].map(x => h('th', null, x)))),
        h('tbody', null, l.rows.map((r0, i) => {
          const r = E_.rowValue(E(), r0), empty = r.item === IT.EMPTY, okItem = r.item === IT.AMMO || (its[r.item] && !its[r.item].spell);
          return h('tr', null, h('td', { class: 'mono' }, String(i + 1)), h('td', null, itemSelect(id + i + 'Item', r0.addr)),
            h('td', null, num(id + i + 'Count', r0.addr + 1, 4)), h('td', null, num(id + i + 'Factor', r0.addr + 2, 4)),
            h('td', { class: 'mono', id: id + i + 'Price' }, empty || !okItem ? '' : price(IT.listPrice(its, r))));
        })));
    }

    TABS.shops = {
      render() {
        const el = $('d-shops'), SH = E().items, its = E_.itemsEdited(E());
        el.textContent = '';
        el.append(h('h3', null, tx('Shops')), h('div', { class: 'hint' }, tx('The shop menu $56AC0 sells from lists of 8 rows: item, count (charges, rating, or the accessory bits of a gun) and a factor. Price = item price × factor / 10 (factor 0: the item price; gun clips: the factor is the price). Then the shop takes off (skill $8C of the leader − the shop\'s skill, at most 10) / 32 of it, and some shops give a fixed discount for a story flag. Checked in the game by buying every row.')));
        // shops
        el.append(h('h4', null, tx('Shops and doors')), h('table', { class: 'runTable', id: 'shopTable' }, h('thead', null, h('tr', null, ['#', tx('name'), tx('sells'), tx('door'), tx('skill')].map(x => h('th', null, x)))),
          h('tbody', null, SH.shops.map(s => {
            const sells = [];
            if (IT.GEAR_SHOPS.includes(s.shop)) sells.push(tx('weapons, armour, equipment, accessories'));
            if (IT.MAGIC_SHOPS.includes(s.shop)) sells.push(tx('spells, magic items, foci'));
            if (IT.DECK_SHOPS.some(x => x.includes(s.shop))) sells.push(tx('decks, programs, upgrades'));
            if (IT.CYBER_SHOPS.includes(s.shop)) sells.push(tx('cyberware'));
            return h('tr', null, h('td', { class: 'mono' }, String(s.shop)), h('td', null, name(s.name)), h('td', null, sells.join('; ')), h('td', null, doorLinks(s.shop)), h('td', { class: 'mono' }, String(s.skill)));
          }))));
        // stock lists
        el.append(h('h4', null, tx('Stock lists')));
        for (const l of SH.lists)
          el.append(h('div', { class: 'box', id: 'list' + hex(l.addr, 6) }, h('b', null, shopName(l.shop) + ' · ' + tx(MENUS[l.what])), h('span', { class: 'hint' }, ' · $' + hex(l.addr, 6)), stockTable(l)));
        // spells
        el.append(h('h4', null, tx('Spells')), h('div', { class: 'hint' }, tx('A spell costs its price × the rating it is raised to; only magicians may buy. The second byte of a row (6 everywhere) is not read by the shop.')));
        const spellOpts = v => [[IT.EMPTY, '— ' + tx('empty')]].concat(its.filter(it => it.spell).map(it => [it.id - IT.SPELL_FIRST, (it.id - IT.SPELL_FIRST) + ' ' + name(it.addr)]))
          .map(([k, t]) => h('option', { value: k, selected: k === v }, t));
        for (const l of SH.spells)
          el.append(h('div', { class: 'box' }, h('b', null, shopName(l.shop)), h('table', { class: 'runTable', id: 'spells' + l.shop }, h('tbody', null, l.rows.map((r, i) =>
            h('tr', null, h('td', { class: 'mono' }, String(i + 1)),
              h('td', null, h('select', { id: 'spell' + l.shop + '_' + i, class: edited(r.addr) ? 'edited' : '', onchange: e => setVal(r.addr, +e.target.value) }, spellOpts(val(r.addr)))),
              h('td', null, num('spell' + l.shop + '_' + i + 'Price', r.addr + 2), ' × ' + tx('rating'))))))));
        // accessories
        el.append(h('h4', null, tx('Gun accessories')), h('table', { class: 'runTable', id: 'accTable' }, h('thead', null, h('tr', null, [h('th', null, '')].concat(SH.names.accessories.map(a => h('th', null, name(a)))))),
          h('tbody', null, SH.accessories.map(l => h('tr', null, h('td', null, shopName(l.shop)), l.prices.map((_, i) => h('td', null, num('acc' + l.shop + '_' + i, l.addr + 2 * i, 6))))))));
        // cyberware
        el.append(h('h4', null, tx('Cyberware')), h('div', { class: 'hint' }, tx('Prices per clinic. The essence cost and what may be combined are decided by the code ($571B2).')),
          h('table', { class: 'runTable', id: 'cyberTable' }, h('thead', null, h('tr', null, [h('th', null, '')].concat(SH.names.cyberware.map(a => h('th', null, name(a)))))),
            h('tbody', null, SH.cyberware.map(l => h('tr', null, h('td', null, shopName(l.shop)), l.prices.map((_, i) => h('td', null, num('cyber' + l.shop + '_' + i, l.addr + 4 * i, 7))))))));
        // decks
        el.append(h('h4', null, tx('Cyberdecks')), h('div', { class: 'hint' }, tx('A deck is sold only if its model is above the deck the team has. Prices from 65 536 on get the discount of $57B42.')));
        SH.decks.forEach((l, k) => el.append(h('div', { class: 'box' }, h('b', null, l.shops.map(shopName).join(', ')), h('table', { class: 'runTable', id: 'decks' + k },
          h('thead', null, h('tr', null, [tx('model'), tx('price')].concat(IT.DECK_FIELDS.map(f => f[2])).map(x => h('th', null, x)))),
          h('tbody', null, l.rows.filter(r => r.model !== IT.EMPTY).map((r, i) => h('tr', null, h('td', null, name(SH.names.decks[r.model] || 0)),
            h('td', null, num('deck' + k + '_' + i, r.addr + 2, 8)), r.stats.map(v => h('td', { class: 'mono' }, String(v))))))))));
        // programs
        el.append(h('h4', null, tx('Programs')), h('div', { class: 'hint' }, tx('The price of a program is computed by the code ($19538) from the program and its rating.')));
        const progOpts = v => [[IT.EMPTY, '— ' + tx('empty')]].concat(SH.names.programs.map((a, i) => [i, i + ' ' + name(a)])).map(([k, t]) => h('option', { value: k, selected: k === v }, t));
        for (const l of SH.programs)
          el.append(h('div', { class: 'tools' }, h('b', { style: 'min-width:14em' }, l.shops.map(shopName).join(', ') + ' · ' + tx('category') + ' ' + l.cat),
            l.rows.map((r, i) => h('select', { id: 'prog' + hex(l.addr, 6) + '_' + i, class: edited(r.addr) ? 'edited' : '', onchange: e => setVal(r.addr, +e.target.value) }, progOpts(val(r.addr))))));
        // upgrades
        el.append(h('h4', null, tx('Deck upgrades')), h('div', { class: 'tools', id: 'upgrades' }, SH.upgrades.map((u, i) => h('span', null, name(u.name) + ' ', num('upgrade' + i, u.addr, 6)))));
        // items
        el.append(h('h4', null, tx('Items')), h('div', { class: 'hint' }, tx('The item table ($D4540, 48 bytes per item): name, picture, description, price and 12 bytes of values whose meaning is not decoded yet. Items 50-63 are the spells; the totems have no price.')),
          h('table', { class: 'runTable', id: 'itemTable' }, h('thead', null, h('tr', null, ['#', tx('name'), tx('price'), tx('values'), tx('sold by')].map(x => h('th', null, x)))),
            h('tbody', null, its.map(it => {
              const by = [];
              for (const l of SH.lists) l.rows.forEach(r => { if (val(r.addr) === it.id && !by.includes(l.shop)) by.push(l.shop); });
              return h('tr', null, h('td', { class: 'mono' }, String(it.id)), h('td', null, name(it.addr)),
                h('td', null, E_.shopIndex(E()).has(it.addr + 34) ? num('itemPrice' + it.id, it.addr + 34) : ''),
                h('td', { class: 'mono' }, it.values.map(v => hex(v, 2)).join(' ')), h('td', null, by.map(shopName).join(', ')));
            }))));
      },
    };
    return {};
  }
  root.SRShopsTab = { init };
})(window);
