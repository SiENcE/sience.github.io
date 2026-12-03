// In-editor help: the sections shown by the Help window (button "Help", F1 or ?), with good practice and what to avoid per tab.
// Plain text with a little markup: **bold**, `code`, [[section-id|link text]]. Pure data + a renderer (no DOM); tools/test_help.js checks
// that every tab has a section and every link resolves. Facts come from docs/EDITOR.md and docs/DESIGN.md.
(function (root) {
  'use strict';
  const S = [
    { id: 'start', title: 'Getting started', body: [
      'This editor changes **Sylvan Tale** (Game Gear, English v1.01 patch): maps, objects, exits, hero entries, dialogue, event scripts, area music, enemy and boss stats and a few game constants. Everything is decoded in your browser from **your own ROM**; nothing from the game is part of the tool and nothing is uploaded.',
      '1. **Load ROM…** (or drop the `.gg` file on the page). Expected: 524 288 bytes, CRC32 `016E83E0`. A different file is refused or asked about.',
      '2. Choose an area in the header (◀ ▶ step through the 125 areas) or open the **World map** (`W`) to see how they connect.',
      '3. Edit with the tools above the map and the tabs on the right. Every change can be undone (`Ctrl+Z`).',
      '4. **Save project** often: a small JSON file with only your changes. **Save ROM** writes a patched copy of the cartridge.',
      'The side panel can be made wider: drag the bar between the map and the panel (double-click: default / half the window).',
      'New here? Read [[workflow|Safe workflow]] and [[avoid|What to avoid]] first.',
    ] },
    { id: 'workflow', title: 'Safe workflow (good practice)', body: [
      'The editor always works from the **original ROM plus your project**. Keep that pair and you can rebuild your hack any time, also with a newer version of the editor.',
    ], do: [
      'Keep an untouched copy of the original ROM; load that one, never a cartridge the editor already patched.',
      'Save the project after every working session (`Ctrl+S`), with a date or version in the file name.',
      'Make small changes, **Save ROM**, and try them in an emulator before going on. The patched carts are checked in a test harness, but nobody has played a hack through yet.',
      'Keep the footer at **✓ no problems**: open the [[problems|Problems tab]] whenever the counter shows something.',
      'Use the [[worldmap|World map]] after changing exits or doors: every area you can enter must still have a way out.',
      'Start a **new game** to test changes to starting values (sword power, starting life): a save file keeps its own values.',
      'Share your hack as the **project file**: it contains no game data. Players load their own ROM and the project, then Save ROM.',
    ] },
    { id: 'avoid', title: 'What to avoid', body: ['The things that most often break a hack, and what the editor does about them:'], avoid: [
      'Loading an already patched ROM: the tweaks refuse it and the stock checks fail. Always start from the original and open your project.',
      'Distributing the ROM itself: it is copyrighted. Share the project file instead.',
      'Leaving an area with no way back (a soft lock): the Problems tab warns. Exits, doors or warps to an entry that does not exist are refused when saving the ROM.',
      'Deleting the last record of a list (make it **inactive** instead). Objects or hero entries beyond the map edge, more than 32 objects in an area and object parameters the game has no script for are refused when saving the ROM.',
      'Painting cells that an event-flag patch overwrites later, or editing the maps of areas 51, 52, 87 and 62, which the game replaces at run time.',
      'Very busy maps with many different metatiles: they compress worse and may not fit (the map moves to free space, or Save ROM refuses).',
      'Long text: bank 7 has only 237 free bytes for longer messages, and every page must fit the 18 × 3 text box.',
      'Health 0 (the first hit kills), contact damage of 32 or more (one touch empties the starting life), or editing a value the code never reads.',
      'Hero speeds above 4 px per game tick: faster than anything in the game, collisions with walls and slopes are untested.',
      'Testing starting values with an old save: saves keep their own sword power, life and story flags.',
    ] },
    { id: 'tiles', tab: 'p-tiles', title: 'Map and tiles (Tiles tab)', body: [
      'An area map is a grid of 16 × 16 metatiles. The Tiles tab shows the metatiles of the current area; click one to make it the brush.',
      '**Paint** (`B`) draws with the brush, **Fill** (`G`) flood-fills, **Pick** (`I`, or right click on the map) takes the cell under the pointer as the brush.',
      'Overlays: **grid**, **cell ids** (zoom 2× or more), **collision** (red = solid, orange = slopes / half blocks; from the metatile\'s property byte).',
      'The footer shows how big the map is after compression against the space the original had (`map data 206/209 bytes`).',
    ], do: [
      'Turn on **collision** before reshaping paths: a cell that looks like floor can still be solid.',
      'Reuse the metatiles the area already uses; repeated patterns compress best.',
      'Some areas share one map in the cartridge (a note next to the map size names them, e.g. 6, 112, 114). They keep separate maps only if the edited one fits the free space of the bank; otherwise give them all the same map with the button there.',
      'Keep map edges and exits where the neighbouring area expects them (screen-edge exits continue in the next map).',
    ], avoid: [
      'Cells under an event-flag patch (listed in the Info tab): the game overwrites them when the flag is set; the Problems tab marks them.',
      'Areas 51, 52, 87, 62: the game swaps in another map, your edits to the base map may never be seen.',
      'Tile graphics, metatile definitions and the collision byte cannot be edited yet.',
    ] },
    { id: 'objects', tab: 'p-obj', title: 'Objects (Objects tab)', body: [
      'Objects are the records the game spawns in an area: monsters, NPCs, signs, chests, exits (types 1-4), doors (6), warps (14, 37, 68) and invisible logic objects.',
      'Select with the **Select** tool (`V`) and drag; arrow keys move the selection by 1 pixel (Shift: 8); Shift while dragging snaps to 8 pixels. **Add object** (`A`) places the type chosen in the gallery; **Duplicate**, **Delete** (`Del`).',
      'Exits, doors and warps get a destination picker (area + hero entry) and a **Go** button. Areas with event-flag variants have several object lists (list menu at the top); each is edited separately.',
      'The **type block** shows what the game\'s code does with the type: its first state (with a **code** link), health, swings to kill, contact damage, the shots or parts it spawns. These values are editable: see [[stats|Enemy and boss stats]].',
      'Monsters only appear when they come into the border just outside the screen, so an object placed in view at the area start may only show up after the camera moves.',
    ], do: [
      'Use **inactive** to switch a record off instead of deleting it; a list must keep at least one record.',
      'Place NPCs and chests on walkable cells (collision overlay) and not on top of exits.',
      'Check the [[worldmap|World map]] after changing an exit: the arrow shows where it leads.',
    ], avoid: [
      'More than 32 objects in an area (the game\'s spawn table holds 32).',
      'Types without a handler (marked "unused" in the type menu): they do nothing.',
      'Changing p1-p3 of types whose meaning is unknown (the editor says so); for exits p2 = area, p3 = entry.',
      'Shared lists (areas 53 and 54 share one): saving gives the edited area its own copy, the other keeps the original.',
    ] },
    { id: 'stats', title: 'Enemy and boss stats', body: [
      'Health (`+$22`) and contact damage (`+$26`) are constants in each monster\'s code. The editor finds the instruction that sets them and patches its value byte; 107 such bytes in 38 object types and the scene objects (bosses).',
      'Edit monsters in the **type block** of the Objects tab, bosses in the Info tab under **Scene objects** of their area. A sword swing deals 2 × sword power (4 at the start); **swings to kill** follows the sword power tweak.',
      '"Contact damage (direct)" is damage passed straight to the hero (`ld a,n` before the damage routine) instead of being stored; traps and some bosses use it.',
    ], do: [
      'Watch the notes next to each field: **shared with** means the same byte serves several types; **never read by the code** means the edit has no effect.',
      'Keep boss health in proportion: the strongest stock boss has 150.',
    ], avoid: [
      'Health 0: the first hit kills (the game never uses 0).',
      'Contact damage of 32 or more: one touch empties the starting life (a story flag, presumably the armour, halves contact damage later in the game).',
    ] },
    { id: 'entries', tab: 'p-ent', title: 'Hero entries (Entries tab)', body: [
      'Hero entries are where the hero appears when arriving in an area (green circles on the map), each with a facing direction and a start state. Exits, doors, warps and scripts lead to an entry number.',
      'Drag them or edit the fields; **Alt-click** selects an entry that sits under an object. The tab lists everything that leads to the selected entry.',
    ], do: [
      'Put an entry a little inside the map, next to the exit that leads back, facing away from it, so the hero does not walk straight out again.',
    ], avoid: [
      'Entries inside walls or beyond the map edge.',
      'The number of entries per area is fixed: you cannot add or remove one yet.',
    ] },
    { id: 'worldmap', title: 'World map', body: [
      '**World map** (`W`) shows all 125 areas and how they connect: screen-edge exits are stitched into regions, doors and warps are arrows, script warps dashed violet, event-flag lists amber, broken links red.',
      'Hover an area or arrow for details, drag to pan, wheel to zoom, `F` fits everything, double-click an area to edit it, `Esc` goes back.',
      '**unreachable** tints the 19 areas that no connection reaches from the start (the game enters them by code: intro, endings, special scenes).',
    ], do: ['Look here after any exit, door or warp edit; a red arrow or a newly tinted area means something is cut off.'], avoid: ['Re-layout after every small change is not needed; the arrangement is only a view.'] },
    { id: 'text', tab: 'p-text', title: 'Dialogue (Text tab)', body: [
      'All 221 messages, with a preview in the game\'s own font (one box per page, 18 characters × 3 lines) and who shows them.',
      'Markup: `{wait}` page break, `{color:77}`, `{speed:00}`, `{sfx:CD}`, `{choice}`, `{pause}`; a line break is a new line in the box.',
      'A message that grows is moved into the free space of bank 7 automatically.',
    ], do: [
      'Check the preview: a line wider than the box (18 cells) is refused when saving the ROM, a page with more than 3 lines scrolls and is only a warning.',
      'Shorten other messages if you need room: freed bytes become available for others.',
    ], avoid: [
      'Long rewrites: only 237 bytes are free for longer messages, Save ROM refuses when they run out.',
      'Characters the font does not have (the editor refuses them) and removing `{wait}` / `{choice}` codes that a script relies on.',
      'Message 119 is the end of message 117, and 41 ids share one placeholder: editing one changes the other ids too (the editor copies when needed).',
    ] },
    { id: 'scripts', tab: 'p-script', title: 'Event scripts (Scripts tab)', body: [
      'The 141 event scripts tell NPCs, signs, chests and events what to do: show messages, test and set story flags, warp, heal, raise max life.',
      'Filter the list by address, text, op name or `area N`; click an op to edit it right below; `↑`/`↓` next op, `Esc` closes, `Alt+←`/`Alt+→` back / forward. Links lead to messages, areas, branch targets and the interpreter code.',
      'Edits keep the byte length: change operands, or swap an op for another of the same size.',
    ], do: [
      'Hover a flag operation to see which other scripts set, clear or test the same flag before changing it.',
      'Test a changed warp: a destination entry that does not exist is refused when saving the ROM.',
    ], avoid: [
      'Changing story-flag logic you do not fully follow: a wrong branch can make the game unwinnable.',
      'Inserting or deleting ops and growing scripts is not possible yet.',
    ] },
    { id: 'music', tab: 'p-music', title: 'Music and sound (Music tab)', body: [
      'Plays the 31 songs and 55 effects with the game\'s own sound engine running in the page, and saves them as VGM or WAV.',
      'The song an area plays is chosen in the Info tab (**Music**): 0 keeps the current song, `$D7` fades out, `$D8` is silence.',
    ], do: ['Give neighbouring areas of one region the same song, or the music restarts at every screen edge.'], avoid: ['The songs themselves cannot be edited.'] },
    { id: 'tweaks', tab: 'p-tweak', title: 'Game tweaks (Tweaks tab)', body: [
      'Constants of the game\'s code: starting life, walk and dash speed, dash window, sword power, minimum life after loading, drop chance and drop table. Each is offered only if your ROM has exactly the original instruction there.',
      'Speeds are pixels per **game tick**: the game logic runs every second video frame, so 2 px per tick = 60 px per second. The dash window counts ticks too.',
      'Every tweak has a **code** link to the instruction it changes.',
    ], do: [
      'Change one tweak at a time and test it.',
      'Start a new game to test starting life and sword power; minimum life after loading should stay below the starting life.',
    ], avoid: [
      'Speeds above 4 px per tick (untested against walls and slopes) or a dash slower than walking.',
      'A drop table with a cut that does not grow: that row can never come up.',
      'A dash window of 0 switches dashing off.',
    ] },
    { id: 'code', tab: 'p-code', title: 'Game code (Code tab)', body: [
      'A read-only disassembly of your ROM, made in the page. Type a name, `bank:addr` or `$addr` (suggestions as you type), or use the quick links and the type menu.',
      'The listing follows the code from the chosen routine; calls and jumps are links. **Referenced by** lists who calls the routine. Highlighted rows are bytes the editor can change (click: go to the field).',
      '`Alt+←`/`Alt+→` back / forward; **bytes** shows the instruction bytes.',
    ], do: ['Use it to understand what a value does before changing it (follow the readers of a stat, the routine of a tweak).'], avoid: ['Names ending in "?" and "reader not found" notes are guesses: the static view cannot see code reached through tables or data pointers.'] },
    { id: 'info', tab: 'p-info', title: 'Area information (Info tab)', body: [
      'Size, tileset, the area\'s **music**, palette, graphics sets, event-flag map patches, **scene objects** (NPCs, captives and bosses the game creates at the area start, with their scripts, code links and editable stats), connections in both directions and the free space left in the area\'s bank.',
    ], do: ['Check the event-flag patches before painting: those cells change later in the game.'], avoid: ['Scene objects themselves (which ones appear) cannot be changed, only their stats.'] },
    { id: 'problems', tab: 'p-prob', title: 'Problems tab', body: [
      'Checks the whole edited game after every change. ✖ = Save ROM refuses: the game would crash or the hero would be trapped, or something does not fit. ⚠ = the ROM saves and runs, but check it. ℹ = worth knowing. Click an item to jump to the object, entry, cell, area, script op, message, stat or tweak.',
      'The footer shows the count; the quirks the original game already has (19 areas entered only by code, one stale exit, placeholder entries) are listed apart.',
    ], do: ['Fix warnings before testing in an emulator; they are the usual causes of soft locks and crashes.'], avoid: ['Ignoring "unreachable area" or "entry does not exist": the player gets stuck.'] },
    { id: 'saving', title: 'Saving, space and files', body: [
      '**Save project**: JSON with only your changes (maps, objects, entries, music, texts, scripts, stats, tweaks). **Open project** loads it onto the ROM you loaded.',
      '**Save ROM**: a patched copy (`… (edited).gg`) with a corrected header checksum. It is refused with an explanation when something does not fit or would break the game, also for a project file edited by hand. The finished ROM is decoded again and compared with your edits before it is saved.',
      'Space: a changed map is compressed into its old place; if it is larger it moves to the free space at the end of its bank. Object lists that grow move to bank 27 (8 KB free). Text has 237 free bytes. Script edits keep their length.',
    ], do: ['Keep the original ROM and the project together; rebuild the ROM from them whenever you need it.'], avoid: ['Opening a project on a different ROM version or editing the saved ROM again with the editor.'] },
    { id: 'keys', title: 'Keyboard and mouse', keys: [
      ['F1 or ?', 'this help (opens at the current tab)'], ['B / G / I / V / A', 'paint / fill / pick / select / add object'], ['right click', 'pick the cell under the pointer'],
      ['Ctrl+Z, Ctrl+Y', 'undo, redo'], ['Ctrl+S', 'save project'], ['arrow keys', 'move the selected object or entry by 1 px (Shift: 8)'], ['Shift + drag', 'snap to 8 px'],
      ['Alt + click', 'select a hero entry under an object'], ['Del', 'delete the selected object'], ['+ / -', 'zoom'], ['W', 'world map (F fit, Esc back)'],
      ['↑ / ↓, Esc', 'Scripts tab: next / previous op, close the op editor'], ['Alt+← / Alt+→', 'Scripts and Code tabs: back / forward'], ['drag the panel border', 'resize the side panel (double-click: default / wide)'],
    ] },
    { id: 'testing', title: 'Testing your hack', body: [
      'Load the saved ROM in any Game Gear emulator. Start a **new game** for starting values; to reach a changed area quickly, use the emulator\'s save states.',
      'Battery saves made with one version of your hack keep their story flags, life, sword power and position; after bigger changes start a fresh save.',
    ], do: ['Walk through every exit you changed in both directions.', 'Keep the Problems tab at zero before each test build.'], avoid: ['Judging an edit only from the editor: some effects (spawn border, flag patches, scripts) only show in the running game.'] },
    { id: 'terms', title: 'Terms', keys: [
      ['area', 'one map of the game (0-124), with its tileset, objects and hero entries'], ['metatile', '16 × 16 pixel block made of 4 tiles; the map is a grid of them'],
      ['entry', 'a place where the hero arrives in an area (E0, E1, ...)'], ['record / object', 'one entry of an area\'s object list: type, p1-p3, position'],
      ['scene object', 'an object the game creates at the area start (NPC, captive, boss), not from the object list'], ['story flag', 'bytes `$C080-$C09F` that remember progress; scripts test and set them'],
      ['game tick', 'one step of the game logic = 2 video frames (30 per second)'], ['bank', 'a 16 KB part of the cartridge; addresses are written bank:address'],
    ] },
  ];

  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // **bold**, `code`, [[id|text]] -> HTML (text is escaped first)
  function inline(t) {
    return esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[\[([a-z]+)\|([^\]]+)\]\]/g, '<a href="#" data-help="$1">$2</a>');
  }
  function sectionHtml(s) {
    let o = `<h3 id="help-${s.id}">${esc(s.title)}</h3>`;
    (s.body || []).forEach(p => { o += `<p>${inline(p)}</p>`; });
    if (s.keys) o += '<table class="keys">' + s.keys.map(([k, v]) => `<tr><td>${inline(k)}</td><td>${inline(v)}</td></tr>`).join('') + '</table>';
    if (s.do && s.do.length) o += `<div class="do"><b>Good practice</b><ul>${s.do.map(x => `<li>${inline(x)}</li>`).join('')}</ul></div>`;
    if (s.avoid && s.avoid.length) o += `<div class="avoid"><b>Avoid</b><ul>${s.avoid.map(x => `<li>${inline(x)}</li>`).join('')}</ul></div>`;
    return o;
  }
  const plain = s => [s.title].concat(s.body || [], s.do || [], s.avoid || [], (s.keys || []).map(k => k.join(' '))).join(' ').toLowerCase();
  // sections matching a search (all words must occur)
  const search = q => { const w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); return S.filter(s => w.every(x => plain(s).includes(x))); };
  const forTab = pane => S.find(s => s.tab === pane) || S[0];
  const links = () => { const out = []; S.forEach(s => plain(s) && JSON.stringify(s).replace(/\[\[([a-z]+)\|/g, (m, id) => { out.push([s.id, id]); return m; })); return out; };

  // the good-practice items as plain text (markup removed), for the tip in the status bar
  const tips = () => [].concat(...S.map(s => s.do || [])).map(t => t.replace(/\*\*|`/g, '').replace(/\[\[[a-z]+\|([^\]]+)\]\]/g, '$1'));

  const api = { SECTIONS: S, sectionHtml, inline, search, forTab, links, tips };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SYLHELP = api;
})(typeof self !== 'undefined' ? self : this);
