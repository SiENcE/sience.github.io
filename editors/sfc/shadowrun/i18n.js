// UI language: English by default, German via the EN/DE switch. tx('English text') returns the
// current language's text; static markup uses data-i18n="English text". Add new strings to DE.
(function (root) {
  'use strict';
  const DE = {
    'Shadowrun editor (SNES)': 'Shadowrun-Editor (SNES)',
    'Load ROM…': 'ROM laden…',
    'Choose your own ROM': 'Wähle dein eigenes ROM',
    'Shadowrun (SNES, Germany), 1 048 576 bytes. Everything is decoded here in the browser; nothing is uploaded and no game data is part of this page.':
      'Shadowrun (SNES, deutsche Version), 1 048 576 Bytes. Alles wird hier im Browser dekodiert; nichts wird hochgeladen, und diese Seite enthält keine Spieldaten.',
    'Drop the .sfc / .smc file here or click to choose it.': 'Die .sfc-/.smc-Datei hier ablegen oder zum Auswählen klicken.',
    'Scenes': 'Szenen',
    'Info': 'Info',
    'Zoom': 'Zoom',
    'scene': 'Szene',
    'shape set': 'Formsatz',
    'pieces': 'Teile',
    'objects': 'Objekte',
    'size': 'Größe',
    'palettes': 'Paletten',
    'composite tiles': 'zusammengesetzte Kacheln',
    'stream': 'Datenstrom',
    'bytes': 'Bytes',
    'warnings': 'Warnungen',
    'none': 'keine',
    'This is not the supported ROM': 'Das ist nicht das unterstützte ROM',
    'ROM loaded': 'ROM geladen',
    'unknown revision (CRC differs), loaded anyway': 'unbekannte Version (CRC weicht ab), trotzdem geladen',
    'header checksum invalid': 'Header-Prüfsumme ungültig',
    'Filter': 'Filter',
    'rendered in': 'gerendert in',
    'BG palettes of this scene': 'BG-Paletten dieser Szene',
    'View only for now: scenes are rendered from your ROM exactly like the game builds them. Click an exit to follow it.':
      'Vorerst nur Ansicht: Die Szenen werden aus deinem ROM genau so gerendert, wie das Spiel sie aufbaut. Ein Klick auf einen Ausgang folgt ihm.',
    'Room': 'Raum', 'room': 'Raum', 'rooms': 'Räume', 'things': 'Dinge', 'Things': 'Dinge', 'thing': 'Ding', 'names': 'Namen', 'name': 'Name',
    'exits': 'Ausgänge', 'Exits': 'Ausgänge', 'exit': 'Ausgang', 'entrances': 'Eingänge', 'Entrances': 'Eingänge', 'entrance': 'Eingang',
    'triggers': 'Auslöser', 'Triggers': 'Auslöser', 'trigger': 'Auslöser', 'waypoints': 'Wegpunkte', 'waypoint': 'Wegpunkt',
    'solid boxes': 'feste Quader', 'script': 'Skript', 'box': 'Quader', 'facing': 'Blickrichtung', 'type': 'Typ',
    'music': 'Musik', 'keep the current song': 'aktuelles Lied behalten', 'camera bounds': 'Kameragrenzen',
    'no room uses this scene': 'kein Raum benutzt diese Szene', 'unused entrance': 'unbenutzter Eingang',
    'went through the exit to entrance': 'durch den Ausgang zu Eingang',
    'Scripts': 'Skripte', 'back': 'zurück', 'unreachable code after the last jump': 'unerreichbarer Code nach dem letzten Sprung',
    'args': 'Argumente', 'returns': 'Ergebnis', 'status': 'Status', 'built-in': 'Built-in',
    'hover a built-in for its description; click script_N to follow a call': 'Auf ein Built-in zeigen für die Beschreibung; script_N anklicken, um dem Aufruf zu folgen',
    'Text': 'Text', 'all strings': 'alle Texte', 'messages': 'Meldungen', 'dialogue': 'Dialoge', 'keywords': 'Stichwörter',
    'object names': 'Objektnamen', 'other (UI, menus)': 'Sonstiges (Oberfläche, Menüs)',
    'Pick a string. Edits are encoded with the original Huffman tree and must fit the old slot (strings are packed back to back).':
      'Wähle einen Text. Änderungen werden mit dem Original-Huffman-Baum kodiert und müssen in den alten Platz passen (die Texte liegen lückenlos hintereinander).',
    'Save patched ROM': 'Gepatchtes ROM speichern', 'Save project': 'Projekt speichern', 'Load project': 'Projekt laden',
    'first 600 shown – use the filter': 'die ersten 600 gezeigt – Filter benutzen', 'pointer': 'Zeiger', 'file offset': 'Dateiposition',
    'referenced by': 'verwendet von', 'code or tables not catalogued yet': 'Code oder Tabellen, noch nicht erfasst',
    'used by scripts': 'benutzt von Skripten', 'insert…': 'einfügen…', 'Revert': 'Zurücksetzen', 'edited': 'geändert', 'no edits': 'keine Änderungen',
    'too long': 'zu lang', 'over': 'zu viel', 'cannot encode': 'nicht kodierbar', 'blank': 'Leerraum', 'control code': 'Steuercode',
    'button icon (inferred)': 'Tastensymbol (abgeleitet)', 'no keyword matched': 'kein Stichwort passt', 'builder refused': 'Builder verweigert',
    'patched ROM written': 'gepatchtes ROM geschrieben', 'strings': 'Texte', 'checksum fixed': 'Prüfsumme korrigiert', 'project loaded': 'Projekt geladen', 'World': 'Weltkarte', 'iso 16 (cell edges)': 'iso 16 (Zellkanten)', 'iso 32': 'iso 32', 'cells 32×16 (4×2 tiles)': 'Zellen 32×16 (4×2 Kacheln)', 'tiles 8×8': 'Kacheln 8×8',
    'room coordinates at z': 'Raumkoordinaten bei z', 'song': 'Song', 'notes': 'Noten', 'tempo': 'Tempo', 'track': 'Spur', 'tracks': 'Spuren', 'voice mask': 'Stimmenmaske', 'tick': 'Tick', 'ticks': 'Ticks',
    'not released': 'nicht losgelassen', 'instrument': 'Instrument', 'velocity': 'Anschlagstärke', 'Play this song': 'Song abspielen', 'Samples': 'Samples', 'Instruments': 'Instrumente',
    'length': 'Länge', 'pitch': 'Tonhöhe', 'sample': 'Sample', 'loop': 'Schleife', 'play': 'abspielen', 'base samples': 'Basis-Samples', 'its sets': 'seine Sets',
    'save as WAV (32 kHz, with loop)': 'als WAV speichern (32 kHz, mit Schleife)', 'play this instrument through the game driver': 'dieses Instrument über den Spiel-Treiber spielen',
    'wheel = scroll, Ctrl + wheel = zoom, drag = pan; the white line is the estimated play position': 'Rad = scrollen, Strg + Rad = Zoom, Ziehen = verschieben; die weiße Linie ist die geschätzte Abspielposition',
    'The piano roll of the selected song is shown in the main area while this tab is open.': 'Die Notenansicht des gewählten Songs erscheint im Hauptbereich, solange dieser Tab offen ist.', 'Tiles': 'Kacheln', 'grid': 'Raster', 'tiles of this scene': 'Kacheln dieser Szene', 'all map tiles (6144)': 'alle Karten-Kacheln (6144)',
    'grid view': 'Rasteransicht', 'list view': 'Listenansicht', 'grey': 'Grau', 'scene palette (best fit)': 'Szenen-Palette (passend)', 'BG palette': 'BG-Palette',
    'all banks': 'alle Bänke', 'bank': 'Bank', 'block': 'Block', 'map tile': 'Karten-Kachel', 'scene tile': 'Szenen-Kachel', 'cells': 'Zellen', 'cell': 'Zelle',
    'tile': 'Kachel', 'colours': 'Farben', 'palette': 'Palette', 'map tiles': 'Karten-Kacheln', 'open a scene first': 'zuerst eine Szene öffnen', 'decoding tiles…': 'dekodiere Kacheln…',
    'Click a tile to see its details.': 'Kachel anklicken für Details.', 'block table entry': 'Block-Tabelleneintrag', '4bpp planar, 32 bytes after decompression': '4bpp planar, 32 Bytes nach der Dekompression',
    'used in': 'benutzt in', 'highlighted on the map': 'auf der Karte markiert', 'palette use': 'Palettenbenutzung', 'Music': 'Musik', 'Stop music': 'Musik stoppen', 'Restart sound engine': 'Klang-Engine neu starten', 'Volume': 'Lautstärke',
    'Songs': 'Songs', 'Sound effects': 'Soundeffekte', 'used in scenes': 'benutzt in Szenen', 'sound set': 'Klang-Set', 'play song': 'Song abspielen',
    'playing song': 'spiele Song', 'sound effect': 'Soundeffekt', 'music stopped': 'Musik gestoppt', 'sound engine restarted': 'Klang-Engine neu gestartet',
    'no WebAudio in this browser': 'kein WebAudio in diesem Browser',
    'The game\'s own sound driver runs on an SPC700 + DSP emulation in this page, loaded from your ROM. Click a song or an effect to play it. Effects only sound after a song has been started once (the driver needs it).': 'Der Original-Sound-Treiber des Spiels läuft auf einer SPC700-/DSP-Emulation in dieser Seite, geladen aus deinem ROM. Song oder Effekt anklicken zum Abspielen. Effekte klingen erst, nachdem einmal ein Song gestartet wurde (der Treiber braucht das).', 'World map': 'Weltkarte', 'Scene': 'Szene', 'Objects': 'Objekte', 'Open project…': 'Projekt öffnen…', 'Save ROM': 'ROM speichern',
    'unofficial fan tool, bring your own ROM': 'inoffizielles Fan-Werkzeug, bring dein eigenes ROM', 'only selected': 'nur Auswahl', 'links': 'Verbindungen',
    'Load a ROM first': 'Zuerst ein ROM laden', 'position': 'Position', 'initial state': 'Anfangszustand', 'record': 'Datensatz', 'Exit': 'Ausgang',
    'Entrance': 'Eingang', 'Trigger': 'Auslöser', 'Waypoint': 'Wegpunkt', 'target entrance': 'Zieleingang', 'target scene': 'Zielszene',
    'way back': 'Weg zurück', 'yes': 'ja', 'no (one-way exit)': 'nein (Einbahn-Ausgang)', 'Go through exit': 'Durch den Ausgang gehen',
    'Show in world map': 'In der Weltkarte zeigen', 'exits leading here': 'Ausgänge hierher',
    'none – reached by a script (or the new game)': 'keine – per Skript erreicht (oder neues Spiel)',
    'Click an object, exit, entrance or trigger on the map (or in the lists below) to see its properties.': 'Objekt, Ausgang, Eingang oder Auslöser auf der Karte (oder in den Listen unten) anklicken, um die Eigenschaften zu sehen.', 'script links': 'Skript-Verbindungen', 'thumbnails': 'Vorschaubilder',
    'scene numbers': 'Szenennummern', 'Fit': 'Einpassen', 'wheel = zoom, drag = pan, double-click = open': 'Rad = Zoom, Ziehen = Verschieben, Doppelklick = öffnen',
    'exit links': 'Ausgangs-Verbindungen', 'groups': 'Gruppen', 'exit both ways': 'Ausgang in beide Richtungen', 'one-way exit': 'Einbahn-Ausgang',
    'by script (inferred)': 'per Skript (abgeleitet)', 'Click a room to see its connections, double-click to open its scene.': 'Raum anklicken für seine Verbindungen, Doppelklick öffnet die Szene.',
    'Open scene': 'Szene öffnen', 'leads to': 'führt zu', 'reached from': 'erreichbar von', 'via': 'über', 'preview: game font, wrap at': 'Vorschau: Spielschrift, Umbruch bei',
  };
  Object.assign(DE, {
    'edit': 'ändern', 'add': 'hinzufügen', 'delete': 'löschen', 'Delete': 'Löschen', 'move': 'verschieben',
    'Shift = snap to 8': 'Umschalt = auf 8 einrasten', 'open script': 'Skript öffnen', 'read-only': 'nur lesbar',
    'height, the floor is 64': 'Höhe, der Boden liegt bei 64', 'solid box': 'fester Quader', 'Solid box': 'Fester Quader',
    'sight blocker': 'Sichtblocker', 'Sight blocker': 'Sichtblocker', 'sight blockers': 'Sichtblocker', 'solid': 'fester Quader', 'sight': 'Sichtblocker',
    'Waypoints': 'Wegpunkte', 'Boxes': 'Quader',
    'thing removed from the room; scripts that refer to it keep working but may wait for it (see Help)': 'Ding aus dem Raum entfernt; Skripte, die darauf verweisen, laufen weiter, warten aber eventuell darauf (siehe Hilfe)',
    'room record space': 'Platz der Raumdatensätze', 'bytes free': 'Bytes frei', 'bytes too many (delete something in this bank)': 'Bytes zu viel (in dieser Bank etwas löschen)',
    'The room records fill banks $99/$9A completely; adding an item needs bytes that another deletion freed in the same bank. The builder repacks the records.': 'Die Raumdatensätze füllen die Bänke $99/$9A vollständig; ein neuer Eintrag braucht Bytes, die eine andere Löschung in derselben Bank frei gemacht hat. Der Builder packt die Datensätze neu.',
    'Things that no room places (carried by someone, or created by scripts). A thing can only exist once.': 'Dinge, die kein Raum platziert (von jemandem getragen oder per Skript erzeugt). Ein Ding kann nur einmal existieren.',
    'Undo': 'Rückgängig', 'Redo': 'Wiederholen', 'undone': 'rückgängig', 'redone': 'wiederholt', 'edit text': 'Text ändern', 'open project': 'Projekt öffnen',
    'locations edited': 'Orte geändert', 'locations': 'Orte', 'skipped': 'übersprungen', 'errors': 'Fehler', 'room records': 'Raumdatensätze',
    'not a project file': 'keine Projektdatei', 'Help': 'Hilfe', 'Problems': 'Probleme', 'refused': 'abgelehnt', 'warning': 'Warnung', 'original': 'Original',
    'Check reachability': 'Erreichbarkeit prüfen', 'reachability checked': 'Erreichbarkeit geprüft',
    'Which rooms can no longer be reached from the new-game start (exits and inferred script links)? Takes a moment.': 'Welche Räume sind vom Start des neuen Spiels aus nicht mehr erreichbar (Ausgänge und abgeleitete Skript-Verbindungen)? Dauert einen Moment.',
    'Errors stop Save ROM (the builder never writes something the game could choke on); warnings are written but worth a look; "original" findings already exist in the unmodified game and are only listed.': 'Fehler stoppen ROM speichern (der Builder schreibt nie etwas, woran das Spiel scheitern könnte); Warnungen werden geschrieben, sind aber einen Blick wert; "Original"-Funde gibt es schon im unveränderten Spiel, sie werden nur aufgelistet.',
    'last build': 'letzter Bau', 'written, read back and compared: ok': 'geschrieben, zurückgelesen und verglichen: ok', 'no problems with your edits': 'keine Probleme mit deinen Änderungen',
    'Quirks of the original game': 'Eigenheiten des Originalspiels', 'Good practice': 'Empfehlung', 'Avoid': 'Vermeiden',
    'Click an object, exit, entrance or trigger on the map (or in the lists below) to see its properties. Drag it to move it; every change can be undone.': 'Objekt, Ausgang, Eingang oder Auslöser auf der Karte (oder in den Listen unten) anklicken, um die Eigenschaften zu sehen. Ziehen verschiebt es; jede Änderung lässt sich rückgängig machen.',
  });
  let lang = 'en';
  try { lang = (root.localStorage && localStorage.getItem('sr-lang')) || 'en'; } catch (e) { /* file:// */ }
  function tx(s) { return lang === 'de' && DE[s] ? DE[s] : s; }
  function setLang(l) {
    lang = l;
    try { localStorage.setItem('sr-lang', l); } catch (e) { /* ignore */ }
    if (typeof document !== 'undefined') applyStatic();
  }
  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = tx(el.dataset.i18n); });
    document.documentElement.lang = lang;
  }
  const api = { tx, setLang, getLang: () => lang, applyStatic, DE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else { root.SRI = api; root.tx = tx; }
})(typeof self !== 'undefined' ? self : this);
