// Help window of the Amberstar editor: one section per tab (opens at the tab you are on), saving and testing, tips, shortcuts.
// All texts go through tx() (i18n.js; tools/test_i18n.js checks them) and are rendered when the window opens or the language changes.
// Every tab must have a section: TAB_SECTION (tools/test_editor.js checks).
(function () {
  'use strict';
  const $ = id => document.getElementById(id), tx = s => window.ASI.tx(s);
  const P = s => '<p>' + s + '</p>', L = items => '<ul>' + items.map(i => '<li>' + i + '</li>').join('') + '</ul>', O = items => '<ol>' + items.map(i => '<li>' + i + '</li>').join('') + '</ol>';
  const H = s => '<h4>' + s + '</h4>';
  const TIP = s => '<div class="callout tip"><b>' + tx('Tip') + '</b> ' + s + '</div>', WARN = s => '<div class="callout warn"><b>' + tx('Careful') + '</b> ' + s + '</div>';
  const TAB_SECTION = { maps: 'maps', world: 'world', texts: 'texts', dict: 'texts', chars: 'chars', monsters: 'monsters', items: 'items', party: 'party', rules: 'rules',
    gfx: 'media', music: 'media', archives: 'files', problems: 'files', info: 'files' };

  function sections() {
    return [
      { id: 'start', icon: '🚀', title: tx('Getting started'), html: () =>
        P(tx('This editor changes your own copy of <b>Amberstar</b> for the Atari ST, German or English. Everything runs in your browser: no file is uploaded, and the page contains no game data.')) +
        H(tx('The workflow')) +
        O([tx('Open the game: <b>Open files / disk images…</b> for the three <code>.st</code> images (select all three at once), <b>Open folder…</b> for a folder with the game files, or drop them on the page.'),
          tx('Choose a tab and edit. Edited values are shown in <span class="ed">yellow</span>, with the original value beside them where there is room.'),
          tx('Look at the <b>Problems</b> tab: a red number counts errors, which block saving; a yellow one counts warnings.'),
          tx('<b>Save changed files (ZIP)</b> writes the changed game files and, if you opened disk images, a set of three disks ready to play.'),
          tx('<b>Save project</b> stores only your edits in a small file. To continue later, open the same game files and then <b>Open project…</b>.')]) +
        TIP(tx('Save a project now and then. The browser asks before you leave the page with unsaved edits, but nothing is kept after a crash.')) +
        H(tx('Which files to open')) +
        L([tx('<b>Disk images</b> give you everything. Dictionary, game rules, item icons, combat colours and music are inside the program <code>AMBRSTAR.68K</code> on disk 1.'),
          tx('<b>Loose files</b> work too: the <code>.AMB</code> files, <code>PARTYDAT.SAV</code> and <code>AMBRSTAR.68K</code>.'),
          tx('The <b>development folder</b> (<code>game/de/AMBRFILE</code>) belongs to the 1991 version. It has no combat, no music and no game rules, but its dictionary can grow.'),
          tx('Two of the English disk sets in circulation have a damaged disk 3. Use their disks 1 and 2 with disk 3 of the set <code>[no title screen]</code>.')]) +
        H(tx('Good to know')) +
        L([tx('<b>↶</b> and <b>↷</b> (<kbd>Ctrl</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd>) undo and redo. There is one history for all tabs.'),
          tx('Blue underlined words are links: from an event to its chest, from a map to its music, from a monster to its groups.'),
          tx('In most forms you can hover over a field name to see where the value is stored and what it was originally.')]) },

      { id: 'maps', icon: '🗺', title: tx('Maps'), html: () =>
        P(tx('Choose a map in the list. <b>2D maps</b> consist of an underlay (ground), an overlay (things on top) and an event layer. <b>3D maps</b> (towns and dungeons) have one layer of blocks and the event layer.')) +
        H(tx('Painting')) +
        L([tx('Choose a layer, pick an icon or block in the palette on the right, and paint with the <b>left mouse button</b>. One drag is one undo step.'),
          tx('The <b>right mouse button</b> takes the value under the mouse as the brush.'),
          tx('On the overlay and event layers, brush <b>0</b> erases.'),
          tx('With the layer <b>select</b> a click only chooses a cell. If it has an event, the event editor opens below the map.'),
          tx('The checkboxes <b>events</b> and <b>persons</b> show or hide the red event cells and the frames around persons (blue) and monsters (red).')]) +
        H(tx('Events')) +
        L([tx('An event is an entry in the event list of the map: an exit, a text, a chest, a fight, a place … A map has room for 254. The event layer says on which cells it happens, and one event may lie on many cells.'),
          tx('To create one, choose the layer <b>event</b>, click <b>+ new event</b>, set its type and fields in the event editor, and paint it onto the cells.'),
          tx('Field names say what the numbers mean. Texts are shown as a preview, and maps, chests, merchants, pictures and monster groups are links.'),
          tx('Field <b>save nr</b>: the game remembers under this number that the event is done. Events that should be remembered separately need different numbers.')]) +
        H(tx('The 3D view')) +
        L([tx('3D maps show a first-person view, drawn like in the game. Click a cell with the layer <b>select</b> to stand there.'),
          tx('Walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, turn with <kbd>Q</kbd> <kbd>E</kbd>, or use the cursor keys. Walls stop you like in the game.'),
          tx('<b>night</b> shows a town after dark.')]) +
        TIP(tx('<b>Start the party here</b> puts the start of a new game on the chosen cell: the fastest way to see a change in the real game.')) +
        WARN(tx('The size of a map is fixed, and so is the number of maps.')) },

      { id: 'world', icon: '🌍', title: tx('World'), html: () =>
        P(tx('This tab shows how everything fits together. It changes nothing: a double click takes you to the map.')) +
        H('Lyramion') +
        L([tx('The 64 wilderness maps joined into one map of 400×400 cells. The <b>mouse wheel</b> zooms, dragging moves the map, <b>Fit</b> shows all of it.'),
          tx('Zoomed out you see the colours of the map view in the game, zoomed in the real icons.'),
          tx('Every way out is marked and listed on the right. Click a cell to see what is there, double click to open that map.')]) +
        H(tx('Connections')) +
        L([tx('A diagram of all maps and the ways between them: exits, travel exits, teleporters, wind gates and trap doors. Switch each kind on or off above.'),
          tx('Click a map to see where it leads and from where it is reached. <b>only the selected map</b> hides all other lines.')]) +
        TIP(tx('After changing exits, look at the diagram: a map without a line leading to it can no longer be reached.')) },

      { id: 'texts', icon: '📜', title: tx('Texts and dictionary'), html: () =>
        P(tx('<b>MAPTEXT</b> holds the texts of each map, with the same number as the map. <b>CODETXT</b> holds the texts of scrolls. The texts of persons are in the Characters tab, the messages of the program in the Game rules tab.')) +
        H(tx('Editing a text')) +
        L([tx('Write words separated by spaces. Punctuation marks may follow a word directly.'),
          tx('A new line is a line break, an empty line a blank line. The preview beside it breaks the lines like the game does; leave the field to update it.'),
          tx('<b>used by event …</b> tells you which events of the map show a text. Events refer to texts by number, so only the last text can be removed.')]) +
        H(tx('The dictionary')) +
        P(tx('Amberstar stores no letters in its texts, only numbers of words from one large dictionary. That has consequences:')) +
        L([tx('With the <b>retail game</b> you can only use words that already exist. An unknown word is refused and named in the status line. Search the Dictionary tab for a similar one.'),
          tx('With the <b>development folder</b> new words are added by themselves. In the Dictionary tab you can also add and rename words.'),
          tx('Renaming a word changes it everywhere. The tab lists where a word is used.')]) +
        WARN(tx('Do not use the paragraph mark ¶ in new texts. An error in the game prints the line before it twice and loses the text after it. An empty line does the same job.')) },

      { id: 'chars', icon: '🧙', title: tx('Characters'), html: () =>
        P(tx('The list holds heroes, the persons you meet and the monsters. Persons have a portrait and dialogue texts, monsters a combat picture.')) +
        L([tx('Click a heading (General, Points …) to open its fields. Values are stored as the game uses them, for example the current and the maximum value of an attribute.'),
          tx('<b>Inventory</b>: 9 body slots and 12 backpack slots. Click a slot to edit the item in it.'),
          tx('<b>Texts of the character</b> are what a person says; they follow the same rules as all texts.')]) +
        H(tx('Derived fields')) +
        P(tx('Weight, free hands and the bonuses from magic items follow from the equipment. The editor computes them again when you change the inventory. Some original records do not add up; they stay as they are until you press <b>Recompute</b>.')) +
        TIP(tx('The party leader is member 1 in the Start party tab. Change that character to start the game with better values or other equipment.')) },

      { id: 'monsters', icon: '🐉', title: tx('Monsters'), html: () =>
        P(tx('A fight is always against a <b>monster group</b>: up to three types of monsters, one for each row, with six columns each.')) +
        L([tx('Choose the monster of each row and tick the columns in which it stands. The picture shows the group as the combat screen draws it.'),
          tx('<b>Background</b> only changes the preview. In the game the cell of the map decides which background appears.'),
          tx('<b>Used by</b> lists the places where the group fights: events of the type “Encounter” and monsters that walk on a map.'),
          tx('The arrow beside a monster opens its record in the Characters tab: life points, attack, defence and so on.')]) +
        WARN(tx('A group may be used in several places. Look at the list before you make it stronger.')) +
        P(tx('Only the retail game has fights. In the development version of 1991 the combat part is still empty.')) },

      { id: 'items', icon: '🎒', title: tx('Chests & merchants'), html: () =>
        P(tx('Every chest and every merchant has 12 slots. Click a slot to edit its item.')) +
        L([tx('An item is a full record of its own, not a number from a list. Changing a sword in one chest does not change the same sword elsewhere.'),
          tx('<b>Copy</b> and <b>Paste</b> carry an item from any slot to any other, also between chests, merchants and characters. This is the easiest way to place an item.'),
          tx('The name must be a word of the dictionary.')]) +
        H(tx('Chests')) +
        P(tx('The column <b>at start</b> tells whether the item is in the chest when a new game begins. The editor keeps it in step with the slot. The gold of a chest is above the list.')) +
        H(tx('Merchants')) +
        P(tx('<b>stock</b> is how many pieces the merchant has. The <b>price</b> is part of the item. The name of the shop is a place in the Game rules tab, its opening hours are in the event of the map.')) +
        TIP(tx('To find out where a chest stands, look for its number in the events of the map; the event links back to the chest.')) },

      { id: 'party', icon: '🛡', title: tx('Start party'), html: () =>
        P(tx('The file <code>PARTYDAT.SAV</code> is the state of the world when a new game begins: map and position, the members of the party, special items, the time and the words the party knows.')) +
        L([tx('Set the members by character number; 0 is an empty place. Exactly one member is active.'),
          tx('<b>Special items</b> such as the compass and the clock add displays to the game screen.'),
          tx('<b>Known words</b> can be used in conversations from the start.')]) +
        H(tx('Saved games')) +
        P(tx('A saved game is the same file. The retail game encrypts it; the editor opens it and encrypts it again when saving. Saving in the game also writes <code>CHARDATA.AMB</code> and <code>AUTOMAP.AMB</code>, so always open all the files of one set together.')) +
        TIP(tx('Keep one set of disks on which nobody has played. Changes to the start of the game belong there.')) },

      { id: 'rules', icon: '⚖', title: tx('Game rules'), html: () =>
        P(tx('These tables are part of the program. You need the disk images or <code>AMBRSTAR.68K</code>.')) +
        L([tx('<b>Races</b>: the highest attribute values, the maximum age and the classes a race may join.'),
          tx('<b>Classes</b>: the highest skill values, the experience for each level, points per level and the kinds of magic.'),
          tx('<b>Spells</b>: where a spell works, its cost and how many learning points it needs.'),
          tx('<b>Places</b>: the names of all places and the prices of guilds, healers, sages and inns. The list tells you which event opens a place.'),
          tx('<b>Names</b>: the words for attributes, skills, languages, conditions and so on.'),
          tx('<b>Messages</b>: the texts of the program itself, in 8 tables.')]) +
        WARN(tx('A table cannot grow. A message table may use at most the bytes shown beside it, so shorten one text if you need a longer one elsewhere.')) +
        TIP(tx('A character has its own copy of the highest values, made when it was created. After changing a race, change the characters too.')) },

      { id: 'media', icon: '🎨', title: tx('Graphics and music'), html: () =>
        H(tx('Graphics')) +
        P(tx('All pictures of the game for looking up: icon sets, item icons, portraits, event pictures, combat backgrounds and monsters with all their frames. Click an event picture to see the events that show it. Pictures cannot be changed here yet.')) +
        H(tx('Music')) +
        L([tx('Play the 19 songs of the retail game. The editor runs the original music routine and imitates the sound chip of the Atari ST.'),
          tx('<b>Export WAV</b> writes one full pass of a song, <b>Export module</b> the original data.'),
          tx('<b>Plays on</b> lists the maps with this song. To change the song of a map, change the number in its header (Maps tab).')]) +
        TIP(tx('In the wilderness (maps 1 to 64) the number in the header has no effect: there the music depends on how the party travels.')) },

      { id: 'files', icon: '🗄', title: tx('Amberfiles, problems, info'), html: () =>
        H(tx('Amberfiles')) +
        P(tx('The raw contents of every <code>.AMB</code> file. Export a part as <code>.bin</code>, change it with another tool and import it again; changed bytes are yellow. Use it for what has no tab of its own.')) +
        WARN(tx('An import is hardly checked. The other tabs know the meaning of the data and check what you do.')) +
        H(tx('Problems')) +
        L([tx('<b>Errors</b> would crash the game: a missing map, a word that does not exist, a party outside its map. They block saving until you fix them.'),
          tx('<b>Warnings</b> do not block saving.'),
          tx('<b>Quirks of the original data</b> are oddities that were already in the game. They are only listed, never repaired.')]) +
        H(tx('Info')) +
        P(tx('Which files are loaded, whether they belong to a known version of the game, how much space is free on the disks, and how to use the saved files.')) },

      { id: 'save', icon: '💾', title: tx('Saving and testing'), html: () =>
        P(tx('<b>Save changed files (ZIP)</b> checks your edits, writes the changed files and reads them back to make sure that they are correct.')) +
        H(tx('Playing from disks')) +
        O([tx('Open the three disk images, edit, and save the ZIP.'),
          tx('Unpack the ZIP. The folder <code>disk_images</code> holds all three disks with your changes.'),
          tx('Put disk 1 into drive A of the emulator and start <code>AMBRSTAR.PRG</code>. The game asks for the other disks. Saved games go onto disk 3, so do not write-protect it.')]) +
        P(tx('The disks on sale were only meant for installing: the game refuses them by their name. The editor therefore names its disks like the play disks that the installer makes.')) +
        H(tx('Playing from a hard disk')) +
        P(tx('Copy <code>AMBRSTAR.68K</code> into the folder <code>AMBRSTAR</code> of the installed game and all other files into its folder <code>AMBRFILE</code>.')) +
        H(tx('Development version')) +
        P(tx('Copy the files into <code>game/de/AMBRFILE</code> or <code>game/en/AMBRFILE</code> and start <code>run.cmd</code>.')) +
        WARN(tx('Keep your original files. If a file became too big for its disk, that disk is missing from the ZIP and the status line says so. The German disk 2 (maps and texts) has only about 8 KB left.')) +
        TIP(tx('Share the project file, not the game files: it contains only your edits, and everybody can apply it to their own copy of the same version.')) },

      { id: 'tips', icon: '💡', title: tx('Tips'), html: () => P(tx('Worth knowing before you change Amberstar:')) + '<ul class="tips">' + TIPS().map(t => '<li>' + t + '</li>').join('') + '</ul>' },
      { id: 'keys', icon: '⌨', title: tx('Shortcuts'), html: shortcuts },
      { id: 'about', icon: 'ℹ', title: tx('About'), html: () =>
        P(tx('This is an unofficial, non-commercial fan editor. It is not connected with the authors or the owners of the rights to Amberstar; all names belong to their owners.')) +
        H(tx('No game material')) +
        P(tx('The editor contains no pictures, texts, sounds or code data of the game. Everything you see comes from the files you open. You need your own copy of Amberstar.')) +
        H(tx('Privacy')) +
        P(tx('The editor has no server: your files and edits stay on your computer. The browser remembers only the chosen language.')) +
        H(tx('Warranty')) +
        P(tx('There is none. Keep a backup of your game files.')) },
    ];
  }

  function shortcuts() {
    const rows = (title, list) => H(title) + '<table class="keys">' + list.map(([k, d]) => '<tr><td>' + k + '</td><td>' + d + '</td></tr>').join('') + '</table>';
    const k = s => s.split(' ').map(x => '<kbd>' + x + '</kbd>').join(' ');
    return rows(tx('Everywhere'), [
      [k('F1') + ' / ' + k('?'), tx('Open the help for the current tab')], [k('Esc'), tx('Close the help')],
      [k('Ctrl+Z') + ' / ' + k('Ctrl+Y'), tx('Undo / redo (not while typing in a field)')]]) +
      rows(tx('Maps'), [
        [tx('Left button'), tx('Paint; with the layer “select”: choose a cell')], [tx('Right button'), tx('Take the value under the mouse as the brush')]]) +
      rows(tx('3D view'), [
        [k('W S') + ' / ' + k('↑ ↓'), tx('Step forward / back')], [k('A D'), tx('Step left / right')], [k('Q E') + ' / ' + k('← →'), tx('Turn left / right')],
        [k('7 8 9 4 6 1 2 3'), tx('The movement field of the game (1 and 3 turn around)')]]) +
      rows(tx('World'), [
        [tx('Mouse wheel'), tx('Zoom')], [tx('Drag'), tx('Move the map')], [tx('Click'), tx('Show a cell or a map')], [tx('Double click'), tx('Open the map')]]);
  }

  const TIPS = () => [
    tx('Right click on the map to take over an icon, a block or an event as the brush.'),
    tx('<b>Start the party here</b> saves you a long walk when you want to test a map.'),
    tx('To place an item, copy a similar one from a chest and change the copy.'),
    tx('An event that lies on no cell does not happen, unless a door starts it after opening. The event list shows how many cells each event has.'),
    tx('Persons that walk around as monsters carry the number of a monster group, not of a character.'),
    tx('A dark map is black in the game until somebody casts a light spell. The flags are in the map header.'),
    tx('Event pictures 12, 13, 17 and 21 are also used by the program itself for chests, doors and riddles.'),
    tx('The same group of monsters may wait in several places. The Monsters tab lists them all.'),
    tx('The messages of the program cannot get longer in total. A shorter text makes room for a longer one.'),
    tx('New words are only possible in the development version. The retail game has to make do with the words it has.'),
    tx('The music of a town or dungeon is one number in its map header. 0 is silence.'),
    tx('Open the Connections view after changing exits to see whether every map can still be reached.'),
    tx('Edits that bring back the original value disappear from the project by themselves.'),
  ];

  let tipIdx = Math.floor(Math.random() * TIPS().length), current = 'start', before = null;
  const showTip = () => { const t = TIPS(); $('helptip').innerHTML = '💡 ' + t[tipIdx % t.length]; };
  const isOpen = () => !$('helpmodal').hidden;
  function render(id) {
    const S = sections(), sec = S.find(s => s.id === (id || current)) || S[0], same = sec.id === current && $('helpcontent').firstChild;
    current = sec.id;
    $('helpnav').innerHTML = S.map(s => `<button data-sec="${s.id}" class="${s === sec ? 'on' : ''}"><span class="ico">${s.icon}</span> ${s.title}</button>`).join('');
    const c = $('helpcontent'), top = same ? c.scrollTop : 0;
    c.innerHTML = `<h3>${sec.icon} ${sec.title}</h3>` + sec.html(); c.scrollTop = top;
    const on = $('helpnav').querySelector('button.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    showTip();
  }
  // without an id: the section of the current tab, or the first one while no game is loaded
  function open(id) {
    const st = window.ASAPP && window.ASAPP.st;
    if (!isOpen()) before = document.activeElement;
    $('helpmodal').hidden = false; render(id || (st && st.P ? TAB_SECTION[st.tab] : 'start')); $('helpclose').focus();
  }
  function close() { $('helpmodal').hidden = true; if (before && before.focus) before.focus(); before = null; }
  function init() {
    $('helpbtn').onclick = () => open(); $('welcomehelp').onclick = () => open('start'); $('helpclose').onclick = close;
    $('helpmodal').addEventListener('mousedown', e => { if (e.target === $('helpmodal')) close(); });
    $('helpnav').addEventListener('click', e => { const b = e.target.closest('button[data-sec]'); if (b) { render(b.dataset.sec); $('helpnav').querySelector('button.on').focus(); } });
    $('helpnext').onclick = () => { tipIdx++; showTip(); };
    // capture phase: while the window is open no key reaches the editor behind it
    window.addEventListener('keydown', e => {
      if (isOpen()) { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'F1') { e.preventDefault(); close(); } return; }
      const typing = e.target.matches && e.target.matches('input, textarea, select');
      if (e.key === 'F1' || (e.key === '?' && !typing)) { e.preventDefault(); e.stopPropagation(); open(); }
    }, true);
    for (const b of ['langEn', 'langDe']) $(b).addEventListener('click', () => { if (isOpen()) render(); });
  }
  init();
  window.ASHELP = { open, close, isOpen, render, sections, TAB_SECTION };
})();
