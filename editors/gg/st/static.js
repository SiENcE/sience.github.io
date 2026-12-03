// Static knowledge about the game that is not game data: names for the object types whose role is verified
// (docs/ARCHITECTURE.md 8B.4). Everything else is shown as its type number.
(function (root) {
  'use strict';
  const NAMES = { 1: 'Exit ↑ (up)', 2: 'Exit ↓ (down)', 3: 'Exit ← (left)', 4: 'Exit → (right)', 6: 'Door / entrance', 14: 'Warp ($0E)', 37: 'Warp ($25)', 68: 'Warp ($44)' };
  // What the type's sprite looks like (tools/sprite_catalog.py renders every type in the game's own VRAM/palette; assets/catalog/sprites/object_sprites.png).
  // These are descriptions of the picture, NOT verified roles: shown as "≈ ..." in the editor.
  const GUESS = {
    16: 'person (NPC)', 18: 'stone slab', 19: 'magic circle', 20: 'flame', 21: 'rubble block', 24: 'shadow', 28: 'big flame', 31: 'vines', 32: 'open book',
    36: 'spiked ball', 38: 'spiked ball', 39: 'spiked ball', 41: 'treasure chest', 42: 'wooden crate', 45: 'lever', 48: 'boulder', 50: 'small boulder',
    54: 'waterfall', 60: 'big iron ball', 64: 'black ball', 85: 'water drop', 86: 'yellow slime', 88: 'blue plant', 89: 'blue slime', 90: 'fire',
    91: 'turtle', 92: 'ghost', 96: 'dust puff', 98: 'spider', 99: 'jellyfish', 100: 'jellyfish', 101: 'crab', 112: 'spiked green orb', 113: 'wall cannon',
    114: 'capsule machine', 116: 'black ball', 120: 'light orb',
  };
  // p2 = destination area, p3 = destination entry (verified). 14 / 37 / 68: other warp objects; their handlers ($220F, $1AF1, $1CA3) reach the
  // warp stores $225D / $1BBE / $1D08 and all 21 records hold a valid area + entry (docs/ARCHITECTURE.md 8B.4); what they look like is not known
  const EXIT_TYPES = [1, 2, 3, 4, 6, 14, 37, 68];
  const api = {
    NAMES, GUESS, EXIT_TYPES,
    typeName: t => NAMES[t] || 'Type $' + t.toString(16).toUpperCase().padStart(2, '0'),
    isExit: t => EXIT_TYPES.indexOf(t) >= 0,
    DIRS: { 1: '↑ up', 2: '↓ down', 4: '← left', 8: '→ right' },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLK = api;
})(typeof self !== 'undefined' ? self : this);
