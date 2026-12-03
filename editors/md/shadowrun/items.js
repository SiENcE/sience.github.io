// Items and shops of Shadowrun (Genesis): the item table, the shop names, the stock lists of every kind of shop and
// their prices. Port of tools/sritems.py (node tools/test_data.js proves JS == Python). Format: docs/formats/FORMATS.md
// "Items and shops". No game data in here: every table address is read from the instruction that uses it.
(function (root) {
  'use strict';
  const D = typeof require !== 'undefined' ? require('./data.js') : root.SRD;

  const SHOP = 0x056AC0, CLINIC = 0x00C928, SHOP_NO = 0xFFF0B6, SHOP_KIND = 0xFFF0B7;
  const SITES = {
    items: 0x057A4A, spellItems: 0x0588B8, names: 0x056B4A, skill: 0x057B0C, weapons: 0x058854, armour: 0x05886E, equipment: 0x058864,
    magicItems: 0x0588A4, foci: 0x05889C, spells: 0x0588AC, accessories: 0x058634, accessoryNames: 0x0586AA, cyberPrices: 0x057F42,
    cyberNames: 0x058034, essence: 0x057FA6, decks: 0x0589A2, deckNames: 0x058234, programs: 0x057654, programNames: 0x0580A8,
    upgrades: 0x057688, upgradeNames: 0x058350,
  };
  const ITEM_SIZE = 48, ITEMS = 64, SPELL_FIRST = 50, NAME_LEN = 26, SHOPS = 12, ROWS = 8;
  const GEAR_SHOPS = [0, 1, 2], MAGIC_SHOPS = [3, 4, 5], CYBER_SHOPS = [7, 8, 9, 10, 11], DECK_SHOPS = [[6], [2]];
  const PROGRAM_CATS = 3, PROGRAMS = 12, UPGRADES = 4, ACCESSORIES = 6, CYBER_ROWS = 8, ESSENCE_BITS = 15;
  const AMMO = 0x45, EMPTY = 0xFF, LIST_SIZE = 0x18, DECK_SIZE = 14, DECK_LIST = 0x70, PROGRAM_LIST = 0x30, PROGRAM_CAT = 0x10;
  const CYBER_LIST = 0x20, ACCESSORY_LIST = 0x0C, SPELL_SIZE = 4, SPELL_LIST = 0x20;
  const DECK_FIELDS = [[6, 1, 'MPCP'], [7, 1, 'hardening'], [8, 2, 'memory'], [10, 2, 'storage'], [12, 1, 'load'], [13, 1, 'response']];
  const MOVE_B_IMM_ABS = 0x13FC, SCAN_AFTER = 32;
  const GEAR_LISTS = ['weapons', 'armour', 'equipment'], MAGIC_LISTS = ['magicItems', 'foci'];

  const table = (d, what) => D.u32(d, SITES[what]);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  function items(d) {
    const base = table(d, 'items'), out = [];
    for (let i = 0; i < ITEMS; i++) {
      const a = base + ITEM_SIZE * i;
      out.push({ id: i, addr: a, icon: D.u32(d, a + 26), info: D.u32(d, a + 30), price: D.u16(d, a + 34), values: Array.from(d.subarray(a + 36, a + ITEM_SIZE)), spell: i >= SPELL_FIRST });
    }
    return out;
  }
  function stock(d, what, shops, first) {
    const base = table(d, what);
    return shops.map(s => {
      const a = base + LIST_SIZE * (s - first);
      return { what, shop: s, addr: a, rows: Array.from({ length: ROWS }, (_, i) => ({ addr: a + 3 * i, item: d[a + 3 * i], count: d[a + 3 * i + 1], factor: d[a + 3 * i + 2] })) };
    });
  }
  // [shop, area, door, menu] for the doors whose conversation leads into a shop or a clinic (see sritems.shop_doors)
  function shopDoors(d, entries) {
    const out = [];
    for (const e of entries) {
      const menu = e.then.some(x => same(x, ['call', SHOP])) ? 'shop' : e.then.some(x => same(x, ['call', CLINIC])) ? 'clinic' : null;
      if (menu === null || e.kind !== 'door') continue;
      let n = null;
      for (const [addr, v] of e.writes) if (addr === SHOP_NO) n = v;
      for (let a = e.call + 4; n === null && a < e.call + 4 + SCAN_AFTER; a += 2)
        if (D.u16(d, a) === MOVE_B_IMM_ABS && D.u32(d, a + 4) === SHOP_NO) n = d[a + 3];
      const x = [n, e.area, e.door, menu];
      if (n !== null && !out.some(y => same(y, x))) out.push(x);
    }
    return out.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  }
  function shops(d, entries) {
    const names = table(d, 'names'), skill = table(d, 'skill'), sh = [];
    for (let s = 0; s < SHOPS; s++) {
      const rec = D.u32(d, names + 4 * s);
      sh.push({ shop: s, record: rec, cell: D.u32(d, rec), name: rec + 4, skillAddr: skill + 2 * s, skill: d[skill + 2 * s] });
    }
    let lists = [];
    for (const w of GEAR_LISTS) lists = lists.concat(stock(d, w, GEAR_SHOPS, GEAR_SHOPS[0]));
    for (const w of MAGIC_LISTS) lists = lists.concat(stock(d, w, MAGIC_SHOPS, MAGIC_SHOPS[0]));
    let base = table(d, 'spells');
    const spells = MAGIC_SHOPS.map(s => {
      const a = base + SPELL_LIST * (s - MAGIC_SHOPS[0]);
      return { shop: s, addr: a, rows: Array.from({ length: ROWS }, (_, i) => { const r = a + SPELL_SIZE * i; return { addr: r, spell: d[r], b1: d[r + 1], price: D.u16(d, r + 2) }; }) };
    });
    base = table(d, 'accessories');
    const accessories = GEAR_SHOPS.map(s => { const a = base + ACCESSORY_LIST * (s - GEAR_SHOPS[0]); return { shop: s, addr: a, prices: Array.from({ length: ACCESSORIES }, (_, i) => D.u16(d, a + 2 * i)) }; });
    base = table(d, 'cyberPrices');
    const cyberware = CYBER_SHOPS.map(s => { const a = base + CYBER_LIST * (s - CYBER_SHOPS[0]); return { shop: s, addr: a, prices: Array.from({ length: CYBER_ROWS }, (_, i) => D.u32(d, a + 4 * i)) }; });
    base = table(d, 'decks');
    const decks = DECK_SHOPS.map((who, k) => {
      const a = base + DECK_LIST * k;
      return { shops: who.slice(), addr: a, rows: Array.from({ length: ROWS }, (_, i) => {
        const r = a + DECK_SIZE * i;
        return { addr: r, model: d[r], price: D.u32(d, r + 2), stats: DECK_FIELDS.map(([o, n]) => (n === 2 ? D.u16(d, r + o) : d[r + o])) };
      }) };
    });
    base = table(d, 'programs');
    const programs = [];
    DECK_SHOPS.forEach((who, k) => {
      for (let c = 0; c < PROGRAM_CATS; c++) {
        const a = base + PROGRAM_LIST * k + PROGRAM_CAT * c;
        programs.push({ shops: who.slice(), cat: c, addr: a, rows: Array.from({ length: ROWS }, (_, i) => ({ addr: a + 2 * i, program: d[a + 2 * i], b1: d[a + 2 * i + 1] })) });
      }
    });
    const up = table(d, 'upgrades'), ess = table(d, 'essence');
    return {
      items: items(d), shops: sh, lists, spells, accessories, cyberware, decks, programs,
      upgrades: Array.from({ length: UPGRADES }, (_, i) => ({ addr: up + 2 * i, price: D.u16(d, up + 2 * i), name: table(d, 'upgradeNames') + 20 * i })),
      names: {
        accessories: Array.from({ length: ACCESSORIES }, (_, i) => table(d, 'accessoryNames') + 22 * i),
        cyberware: Array.from({ length: CYBER_ROWS }, (_, i) => table(d, 'cyberNames') + 24 * i),
        decks: Array.from({ length: 5 }, (_, i) => table(d, 'deckNames') + 24 * i),
        programs: Array.from({ length: PROGRAMS }, (_, i) => table(d, 'programNames') + 10 * i),
      },
      essence: Array.from(d.subarray(ess, ess + ESSENCE_BITS)),
      doors: entries ? shopDoors(d, entries) : [],
    };
  }
  // price of a stock row before the shop's discounts ($57A44)
  function listPrice(it, row) {
    if (row.item === AMMO) return row.factor;
    const p = it[row.item].price;
    return row.factor ? Math.floor(p * row.factor / 10) : p;
  }
  // the name of an item or a table entry as text (two lines joined)
  function text(d, a) {
    const n = D.stringLen(d, a);
    return n ? D.decode(d.subarray(a, a + n - 1)).replace(/\s+/g, ' ').trim() : '?';
  }

  const api = { SHOP, CLINIC, SHOP_NO, SHOP_KIND, SITES, ITEM_SIZE, ITEMS, SPELL_FIRST, NAME_LEN, SHOPS, ROWS, GEAR_SHOPS, MAGIC_SHOPS, CYBER_SHOPS, DECK_SHOPS,
    PROGRAMS, AMMO, EMPTY, DECK_FIELDS, GEAR_LISTS, MAGIC_LISTS, items, shops, shopDoors, listPrice, text };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SRIT = api;
})(typeof self !== 'undefined' ? self : this);
