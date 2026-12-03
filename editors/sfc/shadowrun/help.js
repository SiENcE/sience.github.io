// Help window (F1 or the Help button): one section per tab with good-practice / avoid boxes. EN + DE.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const S = [
    { id: 'start',
      en: ['Getting started', [
        ['p', 'Load your own ROM (Shadowrun, SNES, Germany, 1 MB). Everything is decoded in this page; nothing is uploaded and no game data is part of the editor. Edits are kept as a small project file (only your changes) or written into a patched copy of your ROM.'],
        ['h', 'What can be edited'],
        ['p', 'Objects tab: position, type and script of things; exit boxes and their target entrance; entrance position and facing; trigger boxes and scripts; waypoints; solid boxes; line-of-sight blockers; the room\'s song and scene. Items can be added and deleted. Text tab: all game strings. Everything else (scripts, music, graphics) is view-only for now.'],
        ['h', 'Keys'],
        ['p', 'Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Delete removes the selected item, Ctrl+S Save ROM, F1 this window, W world map, arrows up/down previous/next scene, + / - zoom, Esc deselect.'],
        ['good', 'Save the project JSON regularly. It only holds your changes, so it also works after you load a different copy of the same ROM.'],
        ['avoid', 'Do not share the patched ROM: it contains the game. Share the project JSON instead.']]],
      de: ['Erste Schritte', [
        ['p', 'Lade dein eigenes ROM (Shadowrun, SNES, deutsche Version, 1 MB). Alles wird in dieser Seite dekodiert; nichts wird hochgeladen, und der Editor enthält keine Spieldaten. Änderungen bleiben als kleine Projektdatei (nur deine Änderungen) oder landen in einer gepatchten Kopie deines ROMs.'],
        ['h', 'Was sich bearbeiten lässt'],
        ['p', 'Objekte-Tab: Position, Typ und Skript von Dingen; Ausgangsquader und ihr Zieleingang; Position und Blickrichtung der Eingänge; Auslöser-Quader und -Skripte; Wegpunkte; feste Quader; Sichtblocker; Song und Szene des Raums. Einträge lassen sich hinzufügen und löschen. Text-Tab: alle Spieltexte. Alles andere (Skripte, Musik, Grafik) ist vorerst nur Ansicht.'],
        ['h', 'Tasten'],
        ['p', 'Strg+Z rückgängig, Strg+Y oder Strg+Umschalt+Z wiederholen, Entf löscht den gewählten Eintrag, Strg+S ROM speichern, F1 dieses Fenster, W Weltkarte, Pfeil hoch/runter vorherige/nächste Szene, + / - Zoom, Esc Auswahl aufheben.'],
        ['good', 'Speichere die Projekt-JSON regelmäßig. Sie enthält nur deine Änderungen und funktioniert daher auch mit einer anderen Kopie desselben ROMs.'],
        ['avoid', 'Gib das gepatchte ROM nicht weiter: es enthält das Spiel. Teile stattdessen die Projekt-JSON.']]] },
    { id: 'objects',
      en: ['Objects tab (map editing)', [
        ['p', 'Click an item on the map or in a list to see its properties; change a number and press Enter or leave the field. Drag things, entrances and waypoints to move them on their floor plane (hold Shift to snap to 8); drag an exit, trigger or box to move the whole box. Every change is one undo step.'],
        ['p', 'Add: the buttons under the room facts put a new exit, trigger, waypoint or box in the middle of the visible map; the "+ thing" list offers thing records that no room places. A thing record can exist only once, so a thing that is already placed cannot be added again.'],
        ['h', 'Coordinates'],
        ['p', 'x and y are room coordinates 0-2047, z is the height (the floor is 64). Exit and trigger boxes are tested inclusive on all six sides against the player\'s centre; the low corner must not be above the high corner. Turn on the grid (iso 16) to see the cells of the floor.'],
        ['h', 'Room record space'],
        ['p', 'The room records fill the ROM banks $99/$9A completely (sound data follows them). The line "room record space" shows how many bytes are free. Adding an item needs bytes that you freed in the same bank by deleting something; the builder repacks the records and fixes every entrance that points to a moved record.'],
        ['good', 'An exit needs a way back: give the target room an exit to the entrance next to your new door. The Exit properties say whether the way back exists.'],
        ['good', 'Put an entrance a little in front of the door, not inside the exit box: the game checks exits every frame, so an entrance inside an exit box sends the player away at once (the builder refuses this).'],
        ['avoid', 'Do not delete a thing that scripts wait for (a door that opens a story script, an NPC a quest needs). The scripts keep running but may wait forever. Check the script links of a thing (double-click it) first.'],
        ['avoid', 'Do not point exits at entrances 472 and 478: they have no room.']]],
      de: ['Objekte-Tab (Karte bearbeiten)', [
        ['p', 'Einen Eintrag auf der Karte oder in einer Liste anklicken, um seine Eigenschaften zu sehen; eine Zahl ändern und Enter drücken oder das Feld verlassen. Dinge, Eingänge und Wegpunkte lassen sich in ihrer Bodenebene ziehen (Umschalt = auf 8 einrasten); ein Ausgang, Auslöser oder Quader wird als Ganzes verschoben. Jede Änderung ist ein Rückgängig-Schritt.'],
        ['p', 'Hinzufügen: die Knöpfe unter den Raumdaten setzen einen neuen Ausgang, Auslöser, Wegpunkt oder Quader in die Mitte der sichtbaren Karte; die Liste "+ Ding" bietet Datensätze an, die kein Raum platziert. Ein Datensatz kann nur einmal existieren, ein bereits platziertes Ding lässt sich daher nicht noch einmal hinzufügen.'],
        ['h', 'Koordinaten'],
        ['p', 'x und y sind Raumkoordinaten 0-2047, z ist die Höhe (Boden = 64). Ausgangs- und Auslöser-Quader werden auf allen sechs Seiten einschließlich gegen den Mittelpunkt des Spielers geprüft; die untere Ecke darf nicht über der oberen liegen. Mit dem Raster (iso 16) siehst du die Zellen des Bodens.'],
        ['h', 'Platz der Raumdatensätze'],
        ['p', 'Die Raumdatensätze füllen die ROM-Bänke $99/$9A vollständig (dahinter liegen Sounddaten). Die Zeile "Platz der Raumdatensätze" zeigt die freien Bytes. Ein neuer Eintrag braucht Bytes, die du in derselben Bank durch Löschen frei gemacht hast; der Builder packt die Datensätze neu und korrigiert jeden Eingang, der auf einen verschobenen Datensatz zeigt.'],
        ['good', 'Ein Ausgang braucht einen Rückweg: gib dem Zielraum einen Ausgang zum Eingang neben deiner neuen Tür. Die Ausgangs-Eigenschaften zeigen, ob es den Rückweg gibt.'],
        ['good', 'Setze einen Eingang ein Stück vor die Tür, nicht in den Ausgangsquader: das Spiel prüft die Ausgänge in jedem Bild, ein Eingang im Ausgangsquader schickt den Spieler sofort weg (der Builder lehnt das ab).'],
        ['avoid', 'Lösche kein Ding, auf das Skripte warten (eine Tür, die ein Story-Skript öffnet, einen NSC, den eine Quest braucht). Die Skripte laufen weiter, warten aber eventuell ewig. Prüfe vorher die Skript-Verbindungen des Dings (Doppelklick).'],
        ['avoid', 'Zeige keinen Ausgang auf die Eingänge 472 und 478: sie haben keinen Raum.']]] },
    { id: 'scripts',
      en: ['Scripts tab', [
        ['p', 'The bytecode of all 937 scripts as a listing. Built-ins show their documentation when you hover; script_N calls are links (Back returns). Thing and trigger rows of the Objects tab open their script here. View-only: a script editor needs a stack-balance check in the builder first (the game\'s VM does not check for overflow).'],
        ['good', 'Entries tagged "inferred" in the documentation are not yet confirmed in the running game.']]],
      de: ['Skripte-Tab', [
        ['p', 'Der Bytecode aller 937 Skripte als Listing. Built-ins zeigen beim Darüberfahren ihre Dokumentation; script_N-Aufrufe sind Links (Zurück springt zurück). Die Zeilen der Dinge und Auslöser im Objekte-Tab öffnen ihr Skript hier. Nur Ansicht: ein Skript-Editor braucht zuerst eine Stack-Prüfung im Builder (die VM des Spiels prüft nicht auf Überlauf).'],
        ['good', 'Einträge mit "inferred" (abgeleitet) in der Dokumentation sind noch nicht im laufenden Spiel bestätigt.']]] },
    { id: 'text',
      en: ['Text tab', [
        ['p', 'All 1592 strings with their pointers and the scripts that show them. The edit box encodes live with the game\'s Huffman tree and shows size / slot. A string must fit its old slot (strings are packed back to back); characters the game cannot encode are reported. "|" marks a bold word, <8> inserts blanks; the preview uses the game font.'],
        ['good', 'Shorten rather than lengthen: German text is usually already tight. Abbreviate a word if a line is a few bytes too long.'],
        ['avoid', 'Do not remove control codes (<n>, |) from a string unless you know what they do; they position and highlight text.']]],
      de: ['Text-Tab', [
        ['p', 'Alle 1592 Texte mit ihren Zeigern und den Skripten, die sie anzeigen. Das Eingabefeld kodiert live mit dem Huffman-Baum des Spiels und zeigt Größe / Platz. Ein Text muss in seinen alten Platz passen (die Texte liegen lückenlos hintereinander); Zeichen, die das Spiel nicht kodieren kann, werden gemeldet. "|" markiert ein fettes Wort, <8> fügt Leerraum ein; die Vorschau nutzt die Spielschrift.'],
        ['good', 'Lieber kürzen als verlängern: deutsche Texte sind meist schon knapp. Kürze ein Wort ab, wenn eine Zeile nur wenige Bytes zu lang ist.'],
        ['avoid', 'Entferne keine Steuercodes (<n>, |) aus einem Text, wenn du ihre Wirkung nicht kennst; sie positionieren und betonen den Text.']]] },
    { id: 'music',
      en: ['Music, Tiles, World map', [
        ['p', 'Music: the game\'s own sound driver runs on an SPC700 emulation; click a song or effect to play it; the piano roll shows the song; samples can be exported as WAV. Tiles: all 6144 map tiles and the tiles of the scene, with the grid overlay. World map (W): how the 189 rooms connect; exit links are verified, script links are inferred. All three are view-only; the world map follows your exit edits.'],
        ['good', 'Use the world map after editing exits to see whether a room became a dead end.']]],
      de: ['Musik, Kacheln, Weltkarte', [
        ['p', 'Musik: der Original-Sound-Treiber läuft auf einer SPC700-Emulation; Song oder Effekt anklicken zum Abspielen; die Notenansicht zeigt den Song; Samples lassen sich als WAV exportieren. Kacheln: alle 6144 Karten-Kacheln und die Kacheln der Szene mit Rasteransicht. Weltkarte (W): wie die 189 Räume zusammenhängen; Ausgangs-Verbindungen sind geprüft, Skript-Verbindungen abgeleitet. Alle drei sind nur Ansicht; die Weltkarte folgt deinen Ausgangs-Änderungen.'],
        ['good', 'Nutze die Weltkarte nach dem Ändern von Ausgängen, um zu sehen, ob ein Raum zur Sackgasse wurde.']]] },
    { id: 'problems',
      en: ['Problems tab and saving', [
        ['p', 'The builder is the gate. Save ROM first checks every edit; an error stops the build and nothing is written. Errors: coordinates out of range, inverted boxes, scripts/types/entrances/scenes/songs that do not exist, an entrance inside an exit box of its own room, a thing placed twice, more than 44 things in a room, room records that no longer fit their bank. Warnings are written anyway: an entrance inside a solid box, rooms that cannot be reached any more (press "Check reachability"; Save ROM always checks it). "Original" lists quirks the unmodified game already has; they never block.'],
        ['p', 'After writing, the builder decodes the finished ROM again and compares it with your edits and the original (readBack). The header checksum is fixed. A patched ROM that you load again is a valid input; an unedited rebuild is byte-identical to the original.'],
        ['good', 'Fix errors from the top of the list; a row jumps to the item.'],
        ['avoid', 'A passing build does not prove the story still works: the builder cannot see what scripts expect. Play the changed rooms in an emulator.']]],
      de: ['Problems-Tab und Speichern', [
        ['p', 'Der Builder ist das Tor. ROM speichern prüft zuerst jede Änderung; ein Fehler stoppt den Bau, es wird nichts geschrieben. Fehler: Koordinaten außerhalb des Bereichs, umgekehrte Quader, Skripte/Typen/Eingänge/Szenen/Songs, die es nicht gibt, ein Eingang im Ausgangsquader seines eigenen Raums, ein doppelt platziertes Ding, mehr als 44 Dinge in einem Raum, Raumdatensätze, die nicht mehr in ihre Bank passen. Warnungen werden trotzdem geschrieben: ein Eingang in einem festen Quader, nicht mehr erreichbare Räume ("Erreichbarkeit prüfen"; ROM speichern prüft sie immer). "Original" listet Eigenheiten, die das unveränderte Spiel schon hat; sie blockieren nie.'],
        ['p', 'Nach dem Schreiben dekodiert der Builder das fertige ROM erneut und vergleicht es mit deinen Änderungen und dem Original (readBack). Die Header-Prüfsumme wird korrigiert. Ein gepatchtes ROM, das du erneut lädst, ist eine gültige Eingabe; ein unveränderter Neubau ist byte-identisch mit dem Original.'],
        ['good', 'Behebe Fehler von oben nach unten; eine Zeile springt zum Eintrag.'],
        ['avoid', 'Ein erfolgreicher Bau beweist nicht, dass die Geschichte noch funktioniert: der Builder sieht nicht, was Skripte erwarten. Spiele die geänderten Räume in einem Emulator.']]] },
  ];
  let cur = 'start';
  function render() {
    const el = $('help'), de = root.SRI && root.SRI.getLang() === 'de';
    el.textContent = '';
    const win = document.createElement('div'); win.className = 'win';
    const hd = document.createElement('div'); hd.className = 'hd';
    const h2 = document.createElement('h2'); h2.textContent = tx('Help');
    const x = document.createElement('button'); x.textContent = '✕'; x.onclick = () => toggle(false);
    hd.append(h2, x);
    const bd = document.createElement('div'); bd.className = 'bd';
    const nav = document.createElement('nav'), txt = document.createElement('div'); txt.className = 'txt';
    for (const s of S) {
      const a = document.createElement('a'); a.textContent = (de ? s.de : s.en)[0]; if (s.id === cur) a.className = 'on';
      a.onclick = () => { cur = s.id; render(); };
      nav.appendChild(a);
      if (s.id !== cur) continue;
      for (const [k, t] of (de ? s.de : s.en)[1]) {
        const n = document.createElement(k === 'h' ? 'h3' : 'div');
        n.textContent = (k === 'good' ? tx('Good practice') + ': ' : k === 'avoid' ? tx('Avoid') + ': ' : '') + t;
        if (k === 'good' || k === 'avoid') n.className = k;
        txt.appendChild(n);
      }
    }
    bd.append(nav, txt); win.append(hd, bd); el.appendChild(win);
    el.onclick = ev => { if (ev.target === el) toggle(false); };
  }
  function toggle(on) {
    const el = $('help');
    on = on === undefined ? el.hidden : on;
    if (on) render();
    el.hidden = !on;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('help').hidden) { toggle(false); e.stopPropagation(); } }, true);
  root.SRHelp = { toggle, render, sections: S };
})(window);
