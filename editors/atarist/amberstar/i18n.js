// UI language: English by default, German via the EN/DE switch (remembered). tx('English text') returns the text of the
// current language; static markup uses data-i18n="English text". Every new tx() string goes into DE (tools/test_i18n.js checks).
(function (root) {
  'use strict';
  const DE = {
    // header, welcome, footer
    'Amberstar editor (Atari ST)': 'Amberstar-Editor (Atari ST)',
    'Open files / disk images…': 'Dateien / Disk-Images öffnen…',
    'Open folder…': 'Ordner öffnen…',
    'Choose a folder (e.g. AMBRFILE)…': 'Ordner wählen (z. B. AMBRFILE)…',
    'Choose files / disk images (.st)…': 'Dateien / Disk-Images (.st) wählen…',
    'Or drop the folder, the files or the disk images here.': 'Oder Ordner, Dateien oder Disk-Images hierher ziehen.',
    'several game folders found, using': 'mehrere Spielordner gefunden, benutze',
    'Open project…': 'Projekt öffnen…',
    'Save project': 'Projekt speichern',
    'Save changed files (ZIP)': 'Geänderte Dateien speichern (ZIP)',
    'unofficial fan tool, bring your own game files': 'inoffizielles Fan-Werkzeug, eigene Spieldateien mitbringen',
    'Open your own Amberstar game files': 'Eigene Amberstar-Spieldateien öffnen',
    'Amberstar (Thalion, Atari ST), German or English: the three disk images (.st), the files from the disks, or the game folder of the development build (game/de/AMBRFILE). Everything is decoded here in the browser; nothing is uploaded and no game data is part of this page.':
      'Amberstar (Thalion, Atari ST), deutsch oder englisch: die drei Disk-Images (.st), die Dateien von den Disketten oder der Spielordner des Entwicklungs-Builds (game/de/AMBRFILE). Alles wird hier im Browser dekodiert; nichts wird hochgeladen, und diese Seite enthält keine Spieldaten.',
    'These are not the Amberstar game files': 'Das sind nicht die Amberstar-Spieldateien',
    'Discard the unsaved edits and load other game files?': 'Ungespeicherte Änderungen verwerfen und andere Spieldateien laden?',
    'unknown version': 'unbekannte Version',
    'retail disks': 'Verkaufsdisketten',
    'development folder': 'Entwicklungsordner',
    'Game loaded': 'Spiel geladen',
    'Amberfiles': 'Amberfiles',
    'maps': 'Karten',
    'words': 'Wörter',
    'files known': 'Dateien bekannt',
    'edits': 'Änderungen',
    'Load the game files first': 'Zuerst die Spieldateien laden',
    'Project loaded': 'Projekt geladen',
    'Build refused': 'Erstellen abgelehnt',
    'No edits: nothing to save.': 'Keine Änderungen: nichts zu speichern.',
    'Saved': 'Gespeichert',
    'copy these files over your game files (back them up first)': 'diese Dateien über die Spieldateien kopieren (vorher sichern)',
    // tabs
    'Maps': 'Karten', 'Texts': 'Texte', 'Characters': 'Figuren', 'Chests & merchants': 'Truhen & Händler', 'Start party': 'Startgruppe',
    'Dictionary': 'Wörterbuch', 'Graphics': 'Grafik', 'Problems': 'Probleme', 'Info': 'Info',
    // common
    'Value out of range': 'Wert außerhalb des Bereichs', 'original': 'Original', 'Name': 'Name', 'Kind': 'Art', 'Size': 'Größe', 'Map': 'Karte', 'map': 'Karte',
    'none': 'keine', 'empty': 'leer', 'edited': 'geändert', 'Type': 'Typ', 'Field': 'Feld', 'Content': 'Inhalt', 'File': 'Datei', 'from': 'aus',
    'characters outside the Atari ST set': 'Zeichen außerhalb des Atari-ST-Zeichensatzes', 'not in the dictionary': 'nicht im Wörterbuch',
    'Zoom': 'Zoom', 'text': 'Text', 'Text': 'Text', 'texts': 'Texte', 'item': 'Gegenstand', 'Item': 'Gegenstand', 'items': 'Gegenstände', 'word': 'Wort', 'Word': 'Wort',
    'search': 'suchen', 'filter': 'filtern', 'unknown': 'unbekannt', 'language': 'Sprache', 'program': 'Programm',
    // maps
    // music
    'Song': 'Lied', 'Length': 'Länge', 'Play': 'Abspielen', 'Stop': 'Stopp', 'Volume': 'Lautstärke',
    'Export WAV': 'WAV exportieren', 'Export module': 'Modul exportieren', 'Module': 'Modul', 'Plays on': 'Läuft auf', 'nowhere': 'nirgends',
    'bytes': 'Bytes', 'at': 'bei', 'in the unpacked AMBRSTAR.68K': 'im entpackten AMBRSTAR.68K', 'frames at 50 Hz': 'Frames bei 50 Hz',
    'then it starts again': 'dann beginnt es von vorn',
    'started directly by the program': 'direkt vom Programm gestartet', 'silence': 'Stille', 'no such song': 'kein solches Lied',
    'wilderness: the travel mode chooses the song': 'Wildnis: die Reiseart wählt das Lied', 'WAV written': 'WAV geschrieben',
    'This browser cannot play sound': 'Dieser Browser kann keinen Ton abspielen',
    'The music is part of the retail program AMBRSTAR.68K: open the disk images (or add AMBRSTAR.68K). The development build has no music.':
      'Die Musik steckt im Verkaufsprogramm AMBRSTAR.68K: die Disk-Images öffnen (oder AMBRSTAR.68K dazunehmen). Der Entwicklungs-Build hat keine Musik.',
    'In this version the song list points at the module of song': 'In dieser Version zeigt die Liederliste auf das Modul von Lied',
    'the game plays that one here (as in the original).': 'das Spiel spielt hier jenes (wie im Original).',
    "Replay: Jochen Hippel's COSO routine from the program, ported frame for frame (tools/test_music.js). Sound: YM2149 emulation of the Atari ST. Map music: maps 65 and up use the music byte of their header, wilderness maps the travel mode.":
      'Abspielroutine: Jochen Hippels COSO-Routine aus dem Programm, Frame für Frame portiert (tools/test_music.js). Klang: YM2149-Emulation des Atari ST. Kartenmusik: Karten ab 65 nehmen das Musik-Byte ihres Kopfes, Wildniskarten die Reiseart.',
    // world tab
    'World': 'Welt', 'Lyramion': 'Lyramion', 'Connections': 'Verbindungen', 'map exit': 'Kartenausgang', 'travel exit': 'Reiseausgang',
    'teleporter': 'Teleporter', 'wind gate': 'Windtor', 'trap door': 'Falltür', 'only the selected map': 'nur die gewählte Karte',
    'pictures': 'Bilder', 'map borders': 'Kartengrenzen', 'names': 'Namen', 'Fit': 'Einpassen', 'Open map': 'Karte öffnen',
    'Places in Lyramion': 'Orte in Lyramion', 'the 64 wilderness maps as one': 'die 64 Wildniskarten als eine', 'ways': 'Wege',
    'Click a map to see its ways, double click opens it.': 'Eine Karte anklicken, um ihre Wege zu sehen; Doppelklick öffnet sie.',
    'Show Lyramion': 'Lyramion zeigen', 'Leads to': 'Führt nach', 'Reached from': 'Erreicht von', 'Show in Lyramion': 'In Lyramion zeigen',
    'The picture is only a diagram: the game stores no positions of the maps relative to each other.': 'Das Bild ist nur ein Schema: Das Spiel speichert keine Lage der Karten zueinander.',
    'The 64 wilderness maps (8×8 maps of 50×50). Far out the colours of the game\'s map view, close up the icons. Wheel = zoom, drag = move, click = choose, double click = open the map.':
      'Die 64 Wildniskarten (8×8 Karten zu 50×50). Von weitem die Farben der Kartenansicht des Spiels, von nahem die Icons. Rad = Zoom, Ziehen = Verschieben, Klick = Wählen, Doppelklick = Karte öffnen.',
    // 3D view
    '3D view': '3D-Ansicht', 'N': 'N', 'E': 'O', 'S': 'S', 'W': 'W', 'night': 'Nacht',
    'turn left': 'links drehen', 'turn right': 'rechts drehen', 'step forward': 'Schritt vor', 'step back': 'Schritt zurück',
    'step left': 'Schritt links', 'step right': 'Schritt rechts', 'blocked': 'versperrt',
    'arrival from': 'Ankunft von', 'start of the party': 'Startpunkt der Gruppe', 'in front of an exit': 'vor einem Ausgang', 'first free cell': 'erstes freies Feld',
    'Keys: W/↑ forward, S/↓ back, A/D sidestep, Q/E/←/→ turn (or 7 8 9 4 6 1 2 3 as in the game). Click a cell with the "select" layer to stand there.':
      'Tasten: W/↑ vor, S/↓ zurück, A/D seitwärts, Q/E/←/→ drehen (oder 7 8 9 4 6 1 2 3 wie im Spiel). Ein Feld mit der Ebene „auswählen“ anklicken, um dort zu stehen.',
    'The 3D view needs': 'Die 3D-Ansicht braucht',
    'Dark map: in the game this view is black without a light spell.': 'Dunkle Karte: im Spiel ist diese Ansicht ohne Lichtzauber schwarz.',
    'The sky colours are approximated: open the disk images (AMBRSTAR.68K) for the exact ones.': 'Die Himmelsfarben sind angenähert: für die genauen die Disk-Images (AMBRSTAR.68K) öffnen.',
    'Layer': 'Ebene', 'select': 'auswählen', 'underlay': 'Untergrund', 'overlay': 'Überlagerung', 'event': 'Ereignis', 'events': 'Ereignisse', 'block': 'Block',
    'persons': 'Personen', 'Events': 'Ereignisse', 'Map header': 'Kartenkopf', 'Persons on this map': 'Personen auf dieser Karte',
    'Choose an event in the list or a cell with the "select" layer.': 'Ein Ereignis in der Liste oder ein Feld mit der Ebene „auswählen“ wählen.',
    'Choose a layer to paint. Left click paints, right click picks the value under the mouse.': 'Zum Malen eine Ebene wählen. Linksklick malt, Rechtsklick übernimmt den Wert unter der Maus.',
    'Brush': 'Pinsel', '+ new event': '+ neues Ereignis', 'All 254 events of this map are in use': 'Alle 254 Ereignisse dieser Karte sind belegt',
    'Cell': 'Feld', 'The party now starts here': 'Die Gruppe startet jetzt hier', 'Start the party here': 'Gruppe hier starten',
    'cells': 'Felder', 'Event': 'Ereignis', 'on': 'auf', 'no text': 'kein Text', 'block does not exist': 'Textblock existiert nicht', 'no such map': 'keine solche Karte',
    'open chest': 'Truhe öffnen', 'open merchant': 'Händler öffnen',
    'Type 22/23 exist only in the retail data; the development engine does not know them.': 'Typ 22/23 gibt es nur in den Verkaufsdaten; die Entwicklungs-Engine kennt sie nicht.',
    'Music': 'Musik', 'Flags': 'Flags', 'no such sub-file': 'keine solche Unterdatei', 'Path steps': 'Pfadschritte', 'Character': 'Figur', 'Start': 'Start',
    '2D wilderness': '2D-Wildnis', '2D city/dungeon': '2D-Stadt/Dungeon', '3D city': '3D-Stadt', '3D dungeon': '3D-Dungeon',
    'path': 'Pfad', 'walker': 'Wanderer', 'monster': 'Monster', 'person': 'Person',
    'always light': 'immer hell', 'light by time of day': 'Licht nach Tageszeit', 'dark (needs light)': 'dunkel (braucht Licht)', 'map view allowed': 'Kartenansicht erlaubt',
    'camping allowed': 'Lagern erlaubt', 'wilderness': 'Wildnis', 'city': 'Stadt', 'bit 7 (unknown)': 'Bit 7 (unbekannt)',
    // event types and fields
    'Map exit': 'Kartenausgang', 'Door': 'Tür', 'Picture/text': 'Bild/Text', 'Chest': 'Truhe', 'Trap door': 'Falltür', 'Teleporter': 'Teleporter', 'Wind gate': 'Windtor',
    'Spinner': 'Dreher', 'Damage field': 'Schadensfeld', 'Anti-magic': 'Antimagie', 'LP regeneration': 'LP-Regeneration', 'SP regeneration': 'SP-Regeneration', 'Trap': 'Falle',
    'Riddle mouth': 'Rätselmund', 'Attribute change': 'Attributänderung', 'Change icon': 'Icon ändern', 'Encounter': 'Begegnung', 'Place': 'Ort', 'Event item': 'Ereignisgegenstand',
    'Door exit': 'Türausgang', 'Travel exit': 'Reiseausgang', 'unknown (retail only)': 'unbekannt (nur Verkaufsversion)',
    'direction': 'Richtung', 'target map': 'Zielkarte', 'lock % (100 = key only)': 'Schloss % (100 = nur Schlüssel)', 'trap 0..7': 'Falle 0..7', 'trap damage?': 'Fallenschaden?',
    'save nr': 'Speicher-Nr.', 'key item ID': 'Schlüssel-ID', 'picture (0 = text only)': 'Bild (0 = nur Text)', 'trigger 0 eye / 1 walk / 2 both': 'Auslöser 0 Auge / 1 Betreten / 2 beides',
    'keyword': 'Schlüsselwort', 'lock %': 'Schloss %', 'trap': 'Falle', 'hidden (needs searching)': 'versteckt (muss gesucht werden)', 'chest nr': 'Truhen-Nr.',
    '0 = ceiling hole, else fall': '0 = Deckenloch, sonst Sturz', 'max damage': 'max. Schaden', 'direction (4 = keep)': 'Richtung (4 = beibehalten)', 'map (same = in place)': 'Karte (gleiche = vor Ort)',
    'new direction (4+ = random)': 'neue Richtung (4+ = zufällig)', 'sex 0 m / 1 f / 2 both': 'Geschlecht 0 m / 1 w / 2 beide', '0 = all spells, n = spell': '0 = alle Zauber, n = Zauber',
    '0 = fill, n = add n': '0 = auffüllen, n = n dazu', 'trap 1..7': 'Falle 1..7', 'damage (trap 1)': 'Schaden (Falle 1)', 'X of icon to change': 'X des zu ändernden Icons',
    'question text': 'Fragetext', 'correct-answer text': 'Text bei richtiger Antwort', 'answer': 'Antwort', 'new icon (0 = none)': 'neues Icon (0 = keins)', 'attribute 1..10': 'Attribut 1..10',
    '0 add / 1 subtract': '0 addieren / 1 abziehen', 'random flag': 'Zufalls-Flag', '0 all / else active member': '0 alle / sonst aktives Mitglied', 'amount': 'Menge', 'new icon': 'neues Icon',
    'chance %': 'Chance %', 'quest bit required': 'nötiges Quest-Bit', 'text if quest bit set': 'Text bei gesetztem Quest-Bit', 'monster group': 'Monstergruppe',
    'open hour (0 = 24 h)': 'Öffnungsstunde (0 = 24 h)', 'close hour': 'Schließstunde', 'place type': 'Ortstyp', '"closed" text': 'Text „geschlossen“', 'place nr': 'Ort-Nr.',
    'WARESDAT nr': 'WARESDAT-Nr.', 'required item ID': 'nötige Gegenstands-ID', 'event run after opening': 'Ereignis nach dem Öffnen',
    // texts
    'Unknown words (the retail dictionary cannot grow)': 'Unbekannte Wörter (das Wörterbuch der Verkaufsversion kann nicht wachsen)',
    'at most 255 texts': 'höchstens 255 Texte', '+ text': '+ Text', 'remove last text': 'letzten Text entfernen',
    'Edit form: words separated by spaces, a new line is a line break, an empty line a blank line. ¶ at the end of a line is the paragraph mark of the data, which the engine shows wrongly (see Problems). Words must be in the dictionary;':
      'Bearbeitungsform: Wörter durch Leerzeichen getrennt, eine neue Zeile ist ein Zeilenumbruch, eine leere Zeile eine Leerzeile. ¶ am Zeilenende ist die Absatzmarke der Daten, die die Engine falsch anzeigt (siehe Probleme). Wörter müssen im Wörterbuch stehen;',
    'new words are added to it.': 'neue Wörter werden angehängt.', 'the retail dictionary is packed into the program and cannot grow.': 'das Wörterbuch der Verkaufsversion ist ins Programm gepackt und kann nicht wachsen.',
    'Preview width': 'Vorschaubreite', 'used by': 'benutzt von', 'Used by': 'Benutzt von',
    // characters
    'Race / class': 'Rasse / Klasse', 'Monster record (no portrait, no dialogue texts after the inventory)': 'Monster-Record (kein Porträt, keine Dialogtexte nach dem Inventar)', 'Person record': 'Personen-Record',
    'Derived fields': 'Abgeleitete Felder', 'differ': 'weichen ab', 'consistent': 'stimmig',
    'Weight, hands, rings and magic bonuses follow from the equipment (Equip_item in INVENT.S). Equipment edits recompute them.': 'Gewicht, Hände, Ringe und Magieboni folgen aus der Ausrüstung (Equip_item in INVENT.S). Änderungen an der Ausrüstung berechnen sie neu.',
    'This record is already inconsistent in the original data; it is kept as it is unless you press Recompute.': 'Dieser Record ist schon in den Originaldaten unstimmig; er bleibt so, außer man drückt „Neu berechnen“.',
    'Recompute': 'Neu berechnen', 'stored': 'gespeichert', 'computed': 'berechnet', 'Inventory': 'Inventar', 'Texts of the character': 'Texte der Figur', 'Slot': 'Platz', 'count': 'Anzahl',
    'a body slot holds one item': 'ein Körperplatz hält einen Gegenstand', 'Clear slot': 'Platz leeren', 'Item copied': 'Gegenstand kopiert', 'Copy': 'Kopieren', 'Paste': 'Einfügen',
    'General': 'Allgemein', 'Points': 'Punkte', 'Attributes': 'Attribute', 'Skills': 'Fähigkeiten', 'Class specials (1 levels per attack, 2 LP/level, 3 SP/level, 4 SLP/level)': 'Klassenwerte (1 Stufen pro Angriff, 2 LP/Stufe, 3 SP/Stufe, 4 SLP/Stufe)',
    'Combat (retail program only)': 'Kampf (nur im Verkaufsprogramm)',
    'type (0 person, 1 monster)': 'Typ (0 Person, 1 Monster)', 'sex (0 male, 1 female)': 'Geschlecht (0 männlich, 1 weiblich)', 'race': 'Rasse', 'class': 'Klasse', 'level': 'Stufe',
    'experience': 'Erfahrung', 'birth year': 'Geburtsjahr', 'languages (bit mask)': 'Sprachen (Bitmaske)', 'body conditions (bits)': 'Körperzustände (Bits)', 'mind conditions (bits)': 'Geisteszustände (Bits)',
    'join chance %': 'Beitrittschance %', 'dialogue quest': 'Dialog-Quest', 'possible classes (mask)': 'mögliche Klassen (Maske)', 'person save bit': 'Personen-Speicherbit',
    'gold': 'Gold', 'food rations': 'Rationen', 'spell learning points': 'Zauberlernpunkte', 'spell classes (bit mask)': 'Zauberklassen (Bitmaske)', 'base protection': 'Grundschutz', 'base damage': 'Grundschaden',
    'male': 'männlich', 'female': 'weiblich',
    'Human': 'Mensch', 'Elf': 'Elf', 'Dwarf': 'Zwerg', 'Gnome': 'Gnom', 'Halfling': 'Halbling', 'Half-elf': 'Halbelf', 'Half-orc': 'Halbork', 'Special': 'Spezial', 'Monster': 'Monster',
    'None': 'Keine', 'Warrior': 'Krieger', 'Paladin': 'Paladin', 'Ranger': 'Waldläufer', 'Thief': 'Dieb', 'Monk': 'Mönch', 'White mage': 'Weißmagier', 'Grey mage': 'Graumagier', 'Black mage': 'Schwarzmagier',
    'Attack': 'Attacke', 'Parry': 'Parade', 'Swim': 'Schwimmen', 'Listen': 'Lauschen', 'Find traps': 'Fallen finden', 'Disarm traps': 'Fallen entschärfen', 'Pick locks': 'Schlösser öffnen',
    'Search': 'Suchen', 'Read scrolls': 'Spruchrollen lesen', 'Use magic': 'Magie benutzen', 'STR': 'STÄ', 'INT': 'INT', 'DEX': 'GES', 'SPD': 'SCH', 'STA': 'KON', 'CHA': 'KAR', 'LUK': 'GLÜ', 'Age': 'Alter',
    'neck': 'Hals', 'head': 'Kopf', 'chest': 'Brust', 'right hand': 'rechte Hand', 'body': 'Körper', 'left hand': 'linke Hand', 'right finger': 'rechter Finger', 'feet': 'Füße', 'left finger': 'linker Finger',
    'stunned': 'betäubt', 'poisoned': 'vergiftet', 'petrified': 'versteinert', 'diseased': 'krank', 'aging': 'alternd', 'dead': 'tot', 'ashes': 'Asche', 'dust': 'Staub',
    'irritated': 'irritiert', 'mad': 'verrückt', 'asleep': 'schlafend', 'panic': 'Panik', 'blind': 'blind',
    'Orc': 'Ork', 'Animal': 'Tier', 'cursed': 'verflucht', 'droppable/sellable': 'ablegbar/verkäuflich', 'stackable': 'stapelbar', 'used up once': 'verbraucht sich', 'locked in combat': 'im Kampf gesperrt', 'identified': 'identifiziert',
    'white': 'weiß', 'grey': 'grau', 'black': 'schwarz', 'special': 'spezial',
    'Armour': 'Rüstung', 'Helmet': 'Helm', 'Shoes': 'Schuhe', 'Shield': 'Schild', 'Melee weapon': 'Nahkampfwaffe', 'Ranged weapon': 'Fernwaffe', 'Ammunition': 'Munition', 'Text scroll': 'Textrolle',
    'Spell scroll': 'Spruchrolle', 'Potion': 'Trank', 'Amulet': 'Amulett', 'Brooch': 'Brosche', 'Ring': 'Ring', 'Special item': 'Spezialgegenstand', 'Magic item': 'Magischer Gegenstand', 'Key': 'Schlüssel',
    'Monster item': 'Monstergegenstand', 'Magic disc': 'Zauberscheibe',
    'picture (item icon)': 'Bild (Gegenstandsicon)', 'type': 'Typ', 'hands': 'Hände', 'ring fingers': 'Ringfinger', 'LP max bonus': 'LP-max-Bonus', 'SP max bonus': 'SP-max-Bonus',
    'attribute (1-based, 0 none)': 'Attribut (ab 1, 0 keins)', 'attribute bonus': 'Attributbonus', 'skill (1-based, 0 none)': 'Fähigkeit (ab 1, 0 keine)', 'skill bonus': 'Fähigkeitsbonus',
    'spell class': 'Zauberklasse', 'spell nr': 'Zauber-Nr.', 'charges (255 = unlimited)': 'Ladungen (255 = unbegrenzt)', 'ammunition kind': 'Munitionsart', 'protection': 'Schutz', 'damage': 'Schaden',
    'body place 1-9 (0 none)': 'Körperplatz 1-9 (0 keiner)', 'weapon magic bonus': 'Waffen-Magiebonus', 'armour magic bonus': 'Rüstungs-Magiebonus', 'enchantment': 'Verzauberung', 'enchantment max': 'Verzauberung max.',
    'status bits': 'Statusbits', 'penalised skill 1': 'verminderte Fähigkeit 1', 'penalised skill 2': 'verminderte Fähigkeit 2', 'penalty 1': 'Abzug 1', 'penalty 2': 'Abzug 2',
    'classes allowed (bit mask)': 'erlaubte Klassen (Bitmaske)', 'price': 'Preis', 'weight (g)': 'Gewicht (g)', 'item ID': 'Gegenstands-ID', 'name (word nr)': 'Name (Wort-Nr.)',
    'hands occupied': 'belegte Hände', 'ring fingers occupied': 'belegte Ringfinger', 'weapon magic': 'Waffenmagie', 'armour magic': 'Rüstungsmagie', 'protection magic': 'Schutzmagie',
    'damage magic': 'Schadensmagie', 'LP max magic': 'LP-max-Magie', 'SP max magic': 'SP-max-Magie',
    // chests, merchants, party
    'Chests': 'Truhen', 'Merchants': 'Händler', 'Merchant': 'Händler', 'Gold in the chest (PARTYDAT.SAV)': 'Gold in der Truhe (PARTYDAT.SAV)', 'stock': 'Bestand',
    'A chest slot is only filled at the start of a game when its bit in PARTYDAT.SAV is set; the editor keeps the bit in step with the slot.': 'Ein Truhenplatz ist zu Spielbeginn nur gefüllt, wenn sein Bit in PARTYDAT.SAV gesetzt ist; der Editor hält das Bit passend zum Platz.',
    'in the chest at the start (PARTYDAT chest bit)': 'zu Spielbeginn in der Truhe (Truhenbit in PARTYDAT)', 'at start': 'bei Start',
    'The stock counts are part of PARTYDAT.SAV (the game counts sold items there).': 'Die Bestandszahlen stehen in PARTYDAT.SAV (das Spiel zählt dort verkaufte Gegenstände).',
    'start of a new game': 'Beginn eines neuen Spiels',
    'The game copies PARTYDAT.SAV and CHARDATA.AMB when a new game starts; edits here change the start.': 'Das Spiel kopiert PARTYDAT.SAV und CHARDATA.AMB beim Start eines neuen Spiels; Änderungen hier ändern den Start.',
    'Position and party': 'Position und Gruppe', 'Travel mode': 'Reiseart', 'Member': 'Mitglied', 'active': 'aktiv', 'Special items': 'Spezialgegenstände', 'Time and other fields': 'Zeit und weitere Felder',
    'forget': 'vergessen', 'Known words': 'Bekannte Wörter', 'learn': 'lernen', 'Map modifications': 'Kartenänderungen',
    'Icons changed by events during play; a new game starts with these.': 'Von Ereignissen im Spiel geänderte Icons; ein neues Spiel beginnt mit diesen.',
    'foot': 'zu Fuß', 'horse': 'Pferd', 'raft': 'Floß', 'ship': 'Schiff', 'magic disc': 'Zauberscheibe', 'eagle': 'Adler', 'superchicken (debug)': 'Superhuhn (Debug)',
    'compass': 'Kompass', 'Amberstar (doors)': 'Amberstern (Türen)', 'day/night': 'Tag/Nacht', 'wind chain': 'Windkette', 'coordinates': 'Koordinaten', 'clock': 'Uhr',
    'direction (0 N, 1 E, 2 S, 3 W)': 'Richtung (0 N, 1 O, 2 S, 3 W)', 'members': 'Mitglieder', 'active member': 'aktives Mitglied', 'travel mode': 'Reiseart', 'special item flags': 'Spezialgegenstand-Flags',
    'ammunition used (1 stone, 2 arrow, 3 bolt)': 'benutzte Munition (1 Stein, 2 Pfeil, 3 Bolzen)', 'sex: 0 both, 1 male, 2 female': 'Geschlecht: 0 beide, 1 männlich, 2 weiblich',
    'misc 1 (special item / CODETXT nr)': 'Sonstiges 1 (Spezialgegenstand / CODETXT-Nr.)', 'misc 2 (text nr)': 'Sonstiges 2 (Text-Nr.)',
    'year': 'Jahr', 'travelled days': 'gereiste Tage', 'years passed': 'vergangene Jahre', 'month': 'Monat', 'day': 'Tag', 'hour': 'Stunde', 'minute (5-min steps)': 'Minute (5-Minuten-Schritte)',
    'light spell duration': 'Dauer Lichtzauber', 'armour spell duration': 'Dauer Rüstungszauber', 'weapon spell duration': 'Dauer Waffenzauber', 'anti-magic duration': 'Dauer Antimagie',
    'clairvoyance duration': 'Dauer Hellsicht', 'invisibility duration': 'Dauer Unsichtbarkeit', 'music block': 'Musikblock', 'light strength': 'Stärke Licht', 'armour strength': 'Stärke Rüstung',
    'weapon strength': 'Stärke Waffe', 'anti-magic strength': 'Stärke Antimagie', 'clairvoyance strength': 'Stärke Hellsicht', 'invisibility strength': 'Stärke Unsichtbarkeit',
    // dictionary
    'first 400 matches': 'erste 400 Treffer',
    'Texts and item names store word numbers. Renaming a word changes every text that uses it; new words are appended, numbers never change.': 'Texte und Gegenstandsnamen speichern Wortnummern. Ein umbenanntes Wort ändert jeden Text, der es benutzt; neue Wörter werden angehängt, Nummern ändern sich nie.',
    'The retail program has the dictionary packed inside; it is shown here but cannot be changed. Open the development game folder (with DICTIONA.GER/ENG) to edit it.': 'Das Programm der Verkaufsversion enthält das Wörterbuch gepackt; es wird hier gezeigt, kann aber nicht geändert werden. Zum Bearbeiten den Spielordner des Entwicklungs-Builds (mit DICTIONA.GER/ENG) öffnen.',
    'New word': 'Neues Wort', 'one word, Atari ST characters': 'ein Wort, Atari-ST-Zeichen', 'Add': 'Hinzufügen', 'Rename': 'Umbenennen',
    // graphics, archives
    'frames': 'Bilder', 'Item icons': 'Gegenstandsicons', 'not found': 'nicht gefunden', 'Portraits': 'Porträts', 'icons': 'Icons',
    'The item icons are linked into the program: open the disk images (AMBRSTAR.68K) or add OBJECTS.ICN.': 'Die Gegenstandsicons sind ins Programm gelinkt: die Disk-Images (AMBRSTAR.68K) öffnen oder OBJECTS.ICN dazunehmen.',
    'packed': 'gepackt', 'sub-files': 'Unterdateien',
    'Raw unpacked sub-file bytes. Import replaces a whole sub-file; the format tabs check what they edit, this one does not.': 'Rohe, entpackte Bytes der Unterdatei. Import ersetzt eine ganze Unterdatei; die Format-Tabs prüfen, was sie ändern, dieser nicht.',
    'Sub-file imported': 'Unterdatei importiert', 'Export (.bin)': 'Exportieren (.bin)', 'Import (.bin)…': 'Importieren (.bin)…', 'Revert': 'Zurücksetzen', 'first 4096 bytes': 'erste 4096 Bytes',
    // problems, info
    'Problems of the edits': 'Probleme der Änderungen', 'No problems.': 'Keine Probleme.', 'Quirks of the original data': 'Eigenheiten der Originaldaten',
    'Found in the unedited game files and kept as they are; the game lives with them.': 'In den unveränderten Spieldateien gefunden und so belassen; das Spiel lebt damit.',
    'error': 'Fehler', 'warning': 'Warnung', 'quirk': 'Eigenheit',
    'Game files': 'Spieldateien', 'Using the edits': 'Die Änderungen benutzen',
    '"Save changed files (ZIP)" gives only the files that changed. Copy them over the game files (keep a backup).': '„Geänderte Dateien speichern (ZIP)“ liefert nur die geänderten Dateien. Über die Spieldateien kopieren (Sicherung behalten).',
    'Retail game: the files belong on the disk images (disk 1-3) or the hard-disk folder of the game; use a disk image tool to replace them.': 'Verkaufsversion: die Dateien gehören auf die Disk-Images (Diskette 1-3) oder in den Festplattenordner des Spiels; zum Ersetzen ein Disk-Image-Werkzeug benutzen.',
    'Development build: copy them into game/de/AMBRFILE (or game/en/AMBRFILE) and start run.cmd.': 'Entwicklungs-Build: nach game/de/AMBRFILE (oder game/en/AMBRFILE) kopieren und run.cmd starten.',
    '"Save project" stores only your edits (a small JSON file) and contains no game data.': '„Projekt speichern“ speichert nur die eigenen Änderungen (eine kleine JSON-Datei) und enthält keine Spieldaten.',
    // event pictures, combat (monster groups)
    'no such group': 'keine solche Gruppe', 'no such picture': 'kein solches Bild', 'group': 'Gruppe', 'Character / monster group': 'Figur / Monstergruppe',
    'In monster groups': 'In Monstergruppen', 'Event pictures': 'Ereignisbilder', 'Combat backgrounds': 'Kampfhintergründe', 'combat backgrounds': 'Kampfhintergründe',
    'pictures of 80×80 pixels, each with its own 16 colours': 'Bilder mit 80×80 Pixeln, jedes mit eigenen 16 Farben',
    'Event type 3 shows them; the program uses 12 (closed chest), 13 (door), 17 (riddle mouth) and 21 (opened chest) itself.': 'Ereignistyp 3 zeigt sie; das Programm selbst nutzt 12 (geschlossene Truhe), 13 (Tür), 17 (Rätselmund) und 21 (geöffnete Truhe).',
    'closed chest': 'geschlossene Truhe', 'door': 'Tür', 'riddle mouth': 'Rätselmund', 'opened chest': 'geöffnete Truhe', 'Picture': 'Bild', 'Monsters': 'Monster',
    'The combat screen exists only in the retail program; the development build has no combat.': 'Den Kampfbildschirm gibt es nur im Verkaufsprogramm; der Entwicklungsstand hat keinen Kampf.',
    'Colours and positions are those of AMBRSTAR.68K.': 'Farben und Positionen stammen aus AMBRSTAR.68K.',
    'Open the disk images (AMBRSTAR.68K) for the colours and positions of the combat screen: shown in grey, positions approximate.': 'Für Farben und Positionen des Kampfbildschirms die Disk-Images (AMBRSTAR.68K) öffnen: grau dargestellt, Positionen ungefähr.',
    'MON_DATA.AMB is missing: the monster groups are on disk 3 of the retail game.': 'MON_DATA.AMB fehlt: die Monstergruppen liegen auf Disk 3 des Verkaufsspiels.',
    'Uses': 'Verwendungen', 'Monster group': 'Monstergruppe', 'Background': 'Hintergrund', 'monster person': 'Monster-Person', 'Position': 'Position',
    'back row (far)': 'hintere Reihe (fern)', 'middle row': 'mittlere Reihe', 'front row (near)': 'vordere Reihe (nah)', 'front row': 'vordere Reihe', 'back row': 'hintere Reihe',
    'saved game': 'gespeichertes Spiel',
    'This PARTYDAT.SAV is a game saved by the retail program (encrypted, "YAY!"). It is shown and edited as plain data and written encrypted again with its own key. CHARDATA.AMB and AUTOMAP.AMB of the same folder belong to the save.': 'Diese PARTYDAT.SAV ist ein vom Verkaufsprogramm gespeichertes Spiel (verschlüsselt, „YAY!“). Sie wird entschlüsselt angezeigt und bearbeitet und mit ihrem eigenen Schlüssel wieder verschlüsselt geschrieben. CHARDATA.AMB und AUTOMAP.AMB desselben Ordners gehören zum Spielstand.',
    'key': 'Schlüssel',
    'Game rules': 'Spielregeln',
    'The game-rule tables (races, classes, spells, places, names and messages) are linked into the retail program. Open the retail disk images or AMBRSTAR.68K to edit them.': 'Die Tabellen der Spielregeln (Rassen, Klassen, Zauber, Orte, Namen und Meldungen) sind in das Verkaufsprogramm gelinkt. Öffne die Disk-Images des Verkaufsspiels oder AMBRSTAR.68K, um sie zu bearbeiten.',
    'show empty slots': 'leere Plätze zeigen',
    'Names': 'Namen',
    'Used for': 'Verwendet für',
    'These tables are part of the program': 'Diese Tabellen sind Teil des Programms',
    'offset': 'Offset',
    'Saving packs the program again; every table keeps its size and place. Names are dictionary words: the retail dictionary cannot grow, so pick existing words.': 'Beim Speichern wird das Programm wieder gepackt; jede Tabelle behält Größe und Platz. Namen sind Wörterbuchwörter: das Wörterbuch des Verkaufsspiels kann nicht wachsen, also vorhandene Wörter wählen.',
    'This program was packed with Pack-Ice ([cr Elite]): it is written unpacked and does not fit on its disk 1 any more; use it on a hard disk.': 'Dieses Programm war mit Pack-Ice gepackt ([cr Elite]): es wird entpackt geschrieben und passt nicht mehr auf seine Disk 1; auf einer Festplatte verwenden.',
    'Race': 'Rasse',
    'characters of this race in CHARDATA.AMB. A character copies the maxima when it is made; the records keep their own copy (Attr_max).': 'Figuren dieser Rasse in CHARDATA.AMB. Eine Figur übernimmt die Höchstwerte bei ihrer Erstellung; die Datensätze haben ihre eigene Kopie (Attr_max).',
    'possible classes': 'mögliche Klassen',
    'Class': 'Klasse',
    'Joining a guild of this class copies the skill maxima, the specials and the spell classes into the character; every level up adds the points below (PLACES.S Join_guild, Increase_level).': 'Der Beitritt zu einer Gilde dieser Klasse kopiert die Höchstwerte der Fähigkeiten, die Sonderwerte und die Zauberklassen in die Figur; jeder Stufenaufstieg addiert die Punkte unten (PLACES.S Join_guild, Increase_level).',
    'spell classes': 'Zauberklassen',
    'to level': 'bis Stufe',
    'Experience needed': 'Benötigte Erfahrung',
    'The first value is also what joining the guild needs. Levels stop at 20.': 'Der erste Wert ist auch das, was der Gildenbeitritt braucht. Die Stufen enden bei 20.',
    'Spell': 'Zauber',
    'Casting costs the SP and needs a use-magic roll; learning from a scroll needs the SLP and a read-magic roll (doc 04 §4).': 'Das Zaubern kostet die SP und braucht einen Wurf auf Magie benutzen; das Lernen aus einer Schriftrolle braucht die SLP und einen Wurf auf Magie lesen (Dok. 04 §4).',
    'where it works': 'wo er wirkt',
    'target': 'Ziel',
    'The target byte is only shown by the game; no code of the development source reads it.': 'Das Ziel-Byte zeigt das Spiel nur an; kein Code der Entwicklungsquellen liest es.',
    'Opened by': 'Geöffnet von',
    'No map event opens this place.': 'Kein Kartenereignis öffnet diesen Ort.',
    'not read for this place type by the development code': 'vom Entwicklungscode für diesen Ortstyp nicht gelesen',
    'show the transport target on the map': 'Ziel des Transportmittels auf der Karte zeigen',
    'Message table': 'Meldungstabelle',
    'UI texts of the program. Each table keeps its number of texts (the code asks for them by number) and may use at most the bytes it has now': 'Texte der Programmoberfläche. Jede Tabelle behält die Zahl ihrer Texte (der Code fragt sie nach Nummer ab) und darf höchstens die Bytes belegen, die sie jetzt hat',
    'PARTYDAT.SAV is a saved game of the retail program (encrypted); it is written encrypted again.': 'PARTYDAT.SAV ist ein Spielstand des Verkaufsprogramms (verschlüsselt); sie wird wieder verschlüsselt geschrieben.',
    'places': 'Orte',
    'Disk images': 'Disk-Images',
    'bytes free': 'Bytes frei',
    'Opened from disk images: the ZIP also holds all three disks with your changes (folder disk_images), ready to play: start AMBRSTAR.PRG on disk 1. Saved games go onto disk 3.':
      'Aus Disk-Images geöffnet: Das ZIP enthält auch alle drei Disketten mit den Änderungen (Ordner disk_images), direkt spielbar: AMBRSTAR.PRG auf Diskette 1 starten. Spielstände kommen auf Diskette 3.',
    'Retail game installed on a hard disk: AMBRSTAR.68K goes into the AMBRSTAR folder, the other files into its AMBRFILE folder.': 'Auf Festplatte installiertes Verkaufsspiel: AMBRSTAR.68K gehört in den Ordner AMBRSTAR, die anderen Dateien in dessen Ordner AMBRFILE.',
    'disk images': 'Disk-Images',
    'not written': 'nicht geschrieben',
    'Races': 'Rassen',
    'Classes': 'Klassen',
    'Spells': 'Zauber',
    'Places': 'Orte',
    'Messages': 'Meldungen',
    'attacks per round = level / this': 'Angriffe pro Runde = Stufe / dieser Wert',
    'LP per level (+ STA/10)': 'LP pro Stufe (+ STA/10)',
    'SP per level (+ INT/20)': 'SP pro Stufe (+ INT/20)',
    'SLP per level (+ INT/20)': 'SLP pro Stufe (+ INT/20)',
    'special 5 (retail only, meaning unknown)': 'Sonderwert 5 (nur Verkaufsversion, Bedeutung unbekannt)',
    'special 6 (not used)': 'Sonderwert 6 (nicht benutzt)',
    'special 7 (not used)': 'Sonderwert 7 (nicht benutzt)',
    'special 8 (not used)': 'Sonderwert 8 (nicht benutzt)',
    'special 9 (not used)': 'Sonderwert 9 (nicht benutzt)',
    'special 10 (not used)': 'Sonderwert 10 (nicht benutzt)',
    'special 11 (not used)': 'Sonderwert 11 (nicht benutzt)',
    'bit 5 (black magic)': 'Bit 5 (schwarze Magie)',
    'bit 6 (element?)': 'Bit 6 (Element?)',
    'bit 7 (element?)': 'Bit 7 (Element?)',
    'Attribute names': 'Namen der Attribute',
    'Skill names': 'Namen der Fähigkeiten',
    'Character screen labels (APR, LP, SP, SLP, ...)': 'Beschriftungen des Figurenbildschirms (APR, LP, SP, SLP, ...)',
    'Languages': 'Sprachen',
    'Body conditions': 'Körperzustände',
    'Mind conditions': 'Geisteszustände',
    'Item types': 'Gegenstandstypen',
    'Spell classes': 'Zauberklassen',
    'Spell areas': 'Zauberorte',
    'Spell targets': 'Zauberziele',
    'inventory': 'Inventar',
    'events: locks, traps, doors': 'Ereignisse: Schlösser, Fallen, Türen',
    'places: guilds, merchants, inn': 'Orte: Gilden, Händler, Gasthaus',
    'combat, level up, saving and loading': 'Kampf, Stufenaufstieg, Speichern und Laden',
    'camp': 'Lager',
    'dialogue': 'Gespräch',
    'magic': 'Magie',
    'monster magic, altars and more': 'Monstermagie, Altäre und mehr',
    'guild': 'Gilde',
    'merchant': 'Händler',
    'food merchant': 'Lebensmittelhändler',
    'horse merchant': 'Pferdehändler',
    'healer': 'Heiler',
    'sage': 'Weiser',
    'raft merchant': 'Floßhändler',
    'ship merchant': 'Schiffshändler',
    'inn': 'Gasthaus',
    'library': 'Bibliothek',
    'join price': 'Beitrittspreis',
    'level-up price': 'Preis für den Stufenaufstieg',
    'transport type': 'Art des Transportmittels',
    'ill': 'krank',
    'aged': 'gealtert',
    'remove curse (per item)': 'Fluch entfernen (pro Gegenstand)',
    'maximum age': 'Höchstalter',
    'SP cost': 'SP-Kosten',
    'SLP to learn': 'SLP zum Lernen',
    // help window (help.js)
    'Tip': 'Tipp',
    'Careful': 'Achtung',
    'Getting started': 'Erste Schritte',
    'This editor changes your own copy of <b>Amberstar</b> for the Atari ST, German or English. Everything runs in your browser: no file is uploaded, and the page contains no game data.':
      'Dieser Editor ändert deine eigene Kopie von <b>Amberstar</b> für den Atari ST, deutsch oder englisch. Alles läuft im Browser: Keine Datei wird hochgeladen, und die Seite enthält keine Spieldaten.',
    'The workflow': 'Der Ablauf',
    'Open the game: <b>Open files / disk images…</b> for the three <code>.st</code> images (select all three at once), <b>Open folder…</b> for a folder with the game files, or drop them on the page.':
      'Das Spiel öffnen: <b>Dateien / Disk-Images öffnen…</b> für die drei <code>.st</code>-Images (alle drei auf einmal auswählen), <b>Ordner öffnen…</b> für einen Ordner mit den Spieldateien, oder alles auf die Seite ziehen.',
    'Choose a tab and edit. Edited values are shown in <span class="ed">yellow</span>, with the original value beside them where there is room.':
      'Einen Reiter wählen und bearbeiten. Geänderte Werte erscheinen <span class="ed">gelb</span>, wo Platz ist mit dem Originalwert daneben.',
    'Look at the <b>Problems</b> tab: a red number counts errors, which block saving; a yellow one counts warnings.':
      'Den Reiter <b>Probleme</b> ansehen: Eine rote Zahl zählt Fehler, die das Speichern verhindern, eine gelbe Zahl Warnungen.',
    '<b>Save changed files (ZIP)</b> writes the changed game files and, if you opened disk images, a set of three disks ready to play.':
      '<b>Geänderte Dateien speichern (ZIP)</b> schreibt die geänderten Spieldateien und, wenn du Disk-Images geöffnet hast, drei spielbereite Disketten.',
    '<b>Save project</b> stores only your edits in a small file. To continue later, open the same game files and then <b>Open project…</b>.':
      '<b>Projekt speichern</b> sichert nur deine Änderungen in einer kleinen Datei. Um später weiterzumachen, dieselben Spieldateien öffnen und dann <b>Projekt öffnen…</b>.',
    'Save a project now and then. The browser asks before you leave the page with unsaved edits, but nothing is kept after a crash.':
      'Speichere ab und zu ein Projekt. Der Browser fragt nach, bevor du die Seite mit ungespeicherten Änderungen verlässt, aber nach einem Absturz ist nichts mehr da.',
    'Which files to open': 'Welche Dateien öffnen?',
    '<b>Disk images</b> give you everything. Dictionary, game rules, item icons, combat colours and music are inside the program <code>AMBRSTAR.68K</code> on disk 1.':
      '<b>Disk-Images</b> bieten alles. Wörterbuch, Spielregeln, Gegenstands-Icons, Kampffarben und Musik stecken im Programm <code>AMBRSTAR.68K</code> auf Diskette 1.',
    '<b>Loose files</b> work too: the <code>.AMB</code> files, <code>PARTYDAT.SAV</code> and <code>AMBRSTAR.68K</code>.':
      '<b>Einzelne Dateien</b> gehen auch: die <code>.AMB</code>-Dateien, <code>PARTYDAT.SAV</code> und <code>AMBRSTAR.68K</code>.',
    'The <b>development folder</b> (<code>game/de/AMBRFILE</code>) belongs to the 1991 version. It has no combat, no music and no game rules, but its dictionary can grow.':
      'Der <b>Entwicklungsordner</b> (<code>game/de/AMBRFILE</code>) gehört zur Version von 1991. Er hat keinen Kampf, keine Musik und keine Spielregeln, aber sein Wörterbuch kann wachsen.',
    'Two of the English disk sets in circulation have a damaged disk 3. Use their disks 1 and 2 with disk 3 of the set <code>[no title screen]</code>.':
      'Bei zwei der verbreiteten englischen Diskettensätze ist Diskette 3 beschädigt. Nimm ihre Disketten 1 und 2 zusammen mit Diskette 3 des Satzes <code>[no title screen]</code>.',
    'Good to know': 'Gut zu wissen',
    '<b>↶</b> and <b>↷</b> (<kbd>Ctrl</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd>) undo and redo. There is one history for all tabs.':
      '<b>↶</b> und <b>↷</b> (<kbd>Strg</kbd>+<kbd>Z</kbd>, <kbd>Strg</kbd>+<kbd>Y</kbd>) nehmen Änderungen zurück und stellen sie wieder her. Es gibt einen gemeinsamen Verlauf für alle Reiter.',
    'Blue underlined words are links: from an event to its chest, from a map to its music, from a monster to its groups.':
      'Blau unterstrichene Wörter sind Verweise: vom Ereignis zu seiner Truhe, von der Karte zu ihrer Musik, vom Monster zu seinen Gruppen.',
    'In most forms you can hover over a field name to see where the value is stored and what it was originally.':
      'In den meisten Formularen zeigt der Mauszeiger über einem Feldnamen, wo der Wert gespeichert ist und wie er im Original war.',
    'Choose a map in the list. <b>2D maps</b> consist of an underlay (ground), an overlay (things on top) and an event layer. <b>3D maps</b> (towns and dungeons) have one layer of blocks and the event layer.':
      'Wähle eine Karte in der Liste. <b>2D-Karten</b> bestehen aus Untergrund (Boden), Überlagerung (was darauf steht) und einer Ereignisebene. <b>3D-Karten</b> (Städte und Verliese) haben eine Ebene aus Blöcken und die Ereignisebene.',
    'Painting': 'Malen',
    'Choose a layer, pick an icon or block in the palette on the right, and paint with the <b>left mouse button</b>. One drag is one undo step.':
      'Eine Ebene wählen, rechts in der Palette ein Icon oder einen Block wählen und mit der <b>linken Maustaste</b> malen. Einmal Ziehen ist ein Schritt beim Zurücknehmen.',
    'The <b>right mouse button</b> takes the value under the mouse as the brush.':
      'Die <b>rechte Maustaste</b> übernimmt den Wert unter der Maus als Pinsel.',
    'On the overlay and event layers, brush <b>0</b> erases.': 'In den Ebenen Überlagerung und Ereignis löscht der Pinsel <b>0</b>.',
    'With the layer <b>select</b> a click only chooses a cell. If it has an event, the event editor opens below the map.':
      'Mit der Ebene <b>auswählen</b> wählt ein Klick nur ein Feld. Hat es ein Ereignis, öffnet sich unter der Karte der Ereignis-Editor.',
    'The checkboxes <b>events</b> and <b>persons</b> show or hide the red event cells and the frames around persons (blue) and monsters (red).':
      'Die Kästchen <b>Ereignisse</b> und <b>Personen</b> zeigen oder verbergen die roten Ereignisfelder und die Rahmen um Personen (blau) und Monster (rot).',
    'An event is an entry in the event list of the map: an exit, a text, a chest, a fight, a place … A map has room for 254. The event layer says on which cells it happens, and one event may lie on many cells.':
      'Ein Ereignis ist ein Eintrag in der Ereignisliste der Karte: ein Ausgang, ein Text, eine Truhe, ein Kampf, ein Ort … Eine Karte hat Platz für 254. Die Ereignisebene legt fest, auf welchen Feldern es eintritt; ein Ereignis kann auf vielen Feldern liegen.',
    'To create one, choose the layer <b>event</b>, click <b>+ new event</b>, set its type and fields in the event editor, and paint it onto the cells.':
      'Für ein neues Ereignis die Ebene <b>Ereignis</b> wählen, <b>+ neues Ereignis</b> anklicken, im Ereignis-Editor Typ und Felder einstellen und es auf die Felder der Karte malen.',
    'Field names say what the numbers mean. Texts are shown as a preview, and maps, chests, merchants, pictures and monster groups are links.':
      'Die Feldnamen sagen, was die Zahlen bedeuten. Texte erscheinen als Vorschau; Karten, Truhen, Händler, Bilder und Monstergruppen sind Verweise.',
    'Field <b>save nr</b>: the game remembers under this number that the event is done. Events that should be remembered separately need different numbers.':
      'Feld <b>Speicher-Nr.</b>: Unter dieser Nummer merkt sich das Spiel, dass das Ereignis erledigt ist. Ereignisse, die es sich getrennt merken soll, brauchen verschiedene Nummern.',
    'The 3D view': 'Die 3D-Ansicht',
    '3D maps show a first-person view, drawn like in the game. Click a cell with the layer <b>select</b> to stand there.':
      '3D-Karten zeigen die Sicht der Gruppe, gezeichnet wie im Spiel. Mit der Ebene <b>auswählen</b> auf ein Feld klicken, um dort zu stehen.',
    'Walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, turn with <kbd>Q</kbd> <kbd>E</kbd>, or use the cursor keys. Walls stop you like in the game.':
      'Gehen mit <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, drehen mit <kbd>Q</kbd> <kbd>E</kbd>, oder die Pfeiltasten benutzen. Wände halten dich auf wie im Spiel.',
    '<b>night</b> shows a town after dark.': '<b>Nacht</b> zeigt eine Stadt im Dunkeln.',
    '<b>Start the party here</b> puts the start of a new game on the chosen cell: the fastest way to see a change in the real game.':
      '<b>Gruppe hier starten</b> legt den Anfang eines neuen Spiels auf das gewählte Feld: der schnellste Weg, eine Änderung im echten Spiel zu sehen.',
    'The size of a map is fixed, and so is the number of maps.': 'Die Größe einer Karte liegt fest, ebenso die Anzahl der Karten.',
    'This tab shows how everything fits together. It changes nothing: a double click takes you to the map.':
      'Dieser Reiter zeigt, wie alles zusammenhängt. Er ändert nichts: Ein Doppelklick führt zur Karte.',
    'The 64 wilderness maps joined into one map of 400×400 cells. The <b>mouse wheel</b> zooms, dragging moves the map, <b>Fit</b> shows all of it.':
      'Die 64 Wildniskarten, zusammengesetzt zu einer Karte mit 400×400 Feldern. Das <b>Mausrad</b> zoomt, Ziehen verschiebt die Karte, <b>Einpassen</b> zeigt sie ganz.',
    'Zoomed out you see the colours of the map view in the game, zoomed in the real icons.':
      'Aus der Ferne siehst du die Farben der Kartenansicht im Spiel, aus der Nähe die echten Icons.',
    'Every way out is marked and listed on the right. Click a cell to see what is there, double click to open that map.':
      'Jeder Weg hinaus ist markiert und steht rechts in der Liste. Ein Klick auf ein Feld zeigt, was dort ist, ein Doppelklick öffnet die Karte.',
    'A diagram of all maps and the ways between them: exits, travel exits, teleporters, wind gates and trap doors. Switch each kind on or off above.':
      'Ein Schaubild aller Karten und der Wege zwischen ihnen: Ausgänge, Reiseausgänge, Teleporter, Windtore und Falltüren. Jede Art lässt sich oben ein- und ausschalten.',
    'Click a map to see where it leads and from where it is reached. <b>only the selected map</b> hides all other lines.':
      'Ein Klick auf eine Karte zeigt, wohin sie führt und von wo man sie erreicht. <b>nur die gewählte Karte</b> blendet alle anderen Linien aus.',
    'After changing exits, look at the diagram: a map without a line leading to it can no longer be reached.':
      'Sieh dir nach Änderungen an Ausgängen das Schaubild an: Eine Karte, zu der keine Linie führt, ist nicht mehr erreichbar.',
    'Texts and dictionary': 'Texte und Wörterbuch',
    '<b>MAPTEXT</b> holds the texts of each map, with the same number as the map. <b>CODETXT</b> holds the texts of scrolls. The texts of persons are in the Characters tab, the messages of the program in the Game rules tab.':
      '<b>MAPTEXT</b> enthält die Texte jeder Karte, mit derselben Nummer wie die Karte. <b>CODETXT</b> enthält die Texte von Schriftrollen. Die Texte der Personen stehen im Reiter Figuren, die Meldungen des Programms im Reiter Spielregeln.',
    'Editing a text': 'Einen Text bearbeiten',
    'Write words separated by spaces. Punctuation marks may follow a word directly.':
      'Wörter durch Leerzeichen trennen. Satzzeichen dürfen direkt am Wort stehen.',
    'A new line is a line break, an empty line a blank line. The preview beside it breaks the lines like the game does; leave the field to update it.':
      'Eine neue Zeile ist ein Zeilenumbruch, eine leere Zeile eine Leerzeile. Die Vorschau daneben bricht die Zeilen um wie das Spiel; sie wird neu gezeichnet, wenn du das Feld verlässt.',
    '<b>used by event …</b> tells you which events of the map show a text. Events refer to texts by number, so only the last text can be removed.':
      '<b>benutzt von Ereignis …</b> sagt dir, welche Ereignisse der Karte einen Text zeigen. Ereignisse nennen Texte mit ihrer Nummer, deshalb lässt sich nur der letzte Text entfernen.',
    'The dictionary': 'Das Wörterbuch',
    'Amberstar stores no letters in its texts, only numbers of words from one large dictionary. That has consequences:':
      'Amberstar speichert in seinen Texten keine Buchstaben, sondern nur die Nummern von Wörtern aus einem großen Wörterbuch. Das hat Folgen:',
    'With the <b>retail game</b> you can only use words that already exist. An unknown word is refused and named in the status line. Search the Dictionary tab for a similar one.':
      'Mit dem <b>Verkaufsspiel</b> kannst du nur Wörter benutzen, die es schon gibt. Ein unbekanntes Wort wird abgelehnt und in der Statuszeile genannt. Suche im Reiter Wörterbuch nach einem ähnlichen.',
    'With the <b>development folder</b> new words are added by themselves. In the Dictionary tab you can also add and rename words.':
      'Mit dem <b>Entwicklungsordner</b> kommen neue Wörter von selbst dazu. Im Reiter Wörterbuch kannst du auch Wörter hinzufügen und umbenennen.',
    'Renaming a word changes it everywhere. The tab lists where a word is used.':
      'Ein umbenanntes Wort ändert sich überall. Der Reiter zeigt, wo ein Wort benutzt wird.',
    'Do not use the paragraph mark ¶ in new texts. An error in the game prints the line before it twice and loses the text after it. An empty line does the same job.':
      'Benutze das Absatzzeichen ¶ nicht in neuen Texten. Durch einen Fehler im Spiel erscheint die Zeile davor doppelt, und der Text danach fehlt. Eine leere Zeile erfüllt denselben Zweck.',
    'The list holds heroes, the persons you meet and the monsters. Persons have a portrait and dialogue texts, monsters a combat picture.':
      'Die Liste enthält die Helden, die Personen im Spiel und die Monster. Personen haben ein Porträt und Gesprächstexte, Monster ein Kampfbild.',
    'Click a heading (General, Points …) to open its fields. Values are stored as the game uses them, for example the current and the maximum value of an attribute.':
      'Ein Klick auf eine Überschrift (Allgemein, Punkte …) öffnet ihre Felder. Die Werte stehen so da, wie das Spiel sie benutzt, zum Beispiel der aktuelle und der höchste Wert eines Attributs.',
    '<b>Inventory</b>: 9 body slots and 12 backpack slots. Click a slot to edit the item in it.':
      '<b>Inventar</b>: 9 Plätze am Körper und 12 im Rucksack. Ein Klick auf einen Platz öffnet den Gegenstand darin.',
    '<b>Texts of the character</b> are what a person says; they follow the same rules as all texts.':
      '<b>Texte der Figur</b> sind das, was eine Person sagt; für sie gelten dieselben Regeln wie für alle Texte.',
    'Weight, free hands and the bonuses from magic items follow from the equipment. The editor computes them again when you change the inventory. Some original records do not add up; they stay as they are until you press <b>Recompute</b>.':
      'Gewicht, freie Hände und die Boni magischer Gegenstände ergeben sich aus der Ausrüstung. Der Editor berechnet sie neu, wenn du das Inventar änderst. Einige Originaldatensätze gehen nicht auf; sie bleiben so, bis du <b>Neu berechnen</b> drückst.',
    'The party leader is member 1 in the Start party tab. Change that character to start the game with better values or other equipment.':
      'Der Anführer der Gruppe ist Mitglied 1 im Reiter Startgruppe. Ändere diese Figur, um das Spiel mit besseren Werten oder anderer Ausrüstung zu beginnen.',
    'A fight is always against a <b>monster group</b>: up to three types of monsters, one for each row, with six columns each.':
      'Gekämpft wird immer gegen eine <b>Monstergruppe</b>: bis zu drei Arten von Monstern, eine je Reihe, mit je sechs Spalten.',
    'Choose the monster of each row and tick the columns in which it stands. The picture shows the group as the combat screen draws it.':
      'Wähle das Monster jeder Reihe und kreuze die Spalten an, in denen es steht. Das Bild zeigt die Gruppe so, wie der Kampfbildschirm sie zeichnet.',
    '<b>Background</b> only changes the preview. In the game the cell of the map decides which background appears.':
      '<b>Hintergrund</b> ändert nur die Vorschau. Im Spiel bestimmt das Feld der Karte, welcher Hintergrund erscheint.',
    '<b>Used by</b> lists the places where the group fights: events of the type “Encounter” and monsters that walk on a map.':
      '<b>Benutzt von</b> nennt die Stellen, an denen die Gruppe kämpft: Ereignisse vom Typ „Begegnung“ und Monster, die auf einer Karte umherlaufen.',
    'The arrow beside a monster opens its record in the Characters tab: life points, attack, defence and so on.':
      'Der Pfeil neben einem Monster öffnet seinen Datensatz im Reiter Figuren: Lebenspunkte, Angriff, Verteidigung und so weiter.',
    'A group may be used in several places. Look at the list before you make it stronger.':
      'Eine Gruppe kann an mehreren Stellen vorkommen. Sieh in der Liste nach, bevor du sie stärker machst.',
    'Only the retail game has fights. In the development version of 1991 the combat part is still empty.':
      'Nur das Verkaufsspiel kennt Kämpfe. In der Entwicklungsversion von 1991 ist der Kampfteil noch leer.',
    'Every chest and every merchant has 12 slots. Click a slot to edit its item.':
      'Jede Truhe und jeder Händler hat 12 Plätze. Ein Klick auf einen Platz öffnet den Gegenstand.',
    'An item is a full record of its own, not a number from a list. Changing a sword in one chest does not change the same sword elsewhere.':
      'Ein Gegenstand ist ein eigener, vollständiger Datensatz, keine Nummer aus einer Liste. Wer ein Schwert in einer Truhe ändert, ändert nicht das gleiche Schwert an anderen Stellen.',
    '<b>Copy</b> and <b>Paste</b> carry an item from any slot to any other, also between chests, merchants and characters. This is the easiest way to place an item.':
      '<b>Kopieren</b> und <b>Einfügen</b> bringen einen Gegenstand von jedem Platz auf jeden anderen, auch zwischen Truhen, Händlern und Figuren. So lässt sich ein Gegenstand am einfachsten hinzufügen.',
    'The name must be a word of the dictionary.': 'Der Name muss ein Wort aus dem Wörterbuch sein.',
    'The column <b>at start</b> tells whether the item is in the chest when a new game begins. The editor keeps it in step with the slot. The gold of a chest is above the list.':
      'Die Spalte <b>bei Start</b> sagt, ob der Gegenstand zu Beginn eines neuen Spiels in der Truhe liegt. Der Editor hält sie passend zum Platz. Das Gold einer Truhe steht über der Liste.',
    '<b>stock</b> is how many pieces the merchant has. The <b>price</b> is part of the item. The name of the shop is a place in the Game rules tab, its opening hours are in the event of the map.':
      '<b>Bestand</b> ist die Stückzahl beim Händler. Der <b>Preis</b> gehört zum Gegenstand. Der Name des Ladens ist ein Ort im Reiter Spielregeln, die Öffnungszeiten stehen im Ereignis der Karte.',
    'To find out where a chest stands, look for its number in the events of the map; the event links back to the chest.':
      'Wo eine Truhe steht, verrät ihre Nummer in den Ereignissen der Karte; das Ereignis verweist zurück auf die Truhe.',
    'The file <code>PARTYDAT.SAV</code> is the state of the world when a new game begins: map and position, the members of the party, special items, the time and the words the party knows.':
      'Die Datei <code>PARTYDAT.SAV</code> ist der Zustand der Welt zu Beginn eines neuen Spiels: Karte und Position, die Mitglieder der Gruppe, Spezialgegenstände, die Zeit und die Wörter, die die Gruppe kennt.',
    'Set the members by character number; 0 is an empty place. Exactly one member is active.':
      'Die Mitglieder mit ihrer Figurennummer eintragen; 0 ist ein leerer Platz. Genau ein Mitglied ist aktiv.',
    '<b>Special items</b> such as the compass and the clock add displays to the game screen.':
      '<b>Spezialgegenstände</b> wie Kompass und Uhr ergänzen Anzeigen auf dem Spielbildschirm.',
    '<b>Known words</b> can be used in conversations from the start.':
      '<b>Bekannte Wörter</b> lassen sich von Anfang an in Gesprächen benutzen.',
    'Saved games': 'Spielstände',
    'A saved game is the same file. The retail game encrypts it; the editor opens it and encrypts it again when saving. Saving in the game also writes <code>CHARDATA.AMB</code> and <code>AUTOMAP.AMB</code>, so always open all the files of one set together.':
      'Ein Spielstand ist dieselbe Datei. Das Verkaufsspiel verschlüsselt sie; der Editor öffnet sie und verschlüsselt sie beim Speichern wieder. Beim Speichern im Spiel werden auch <code>CHARDATA.AMB</code> und <code>AUTOMAP.AMB</code> geschrieben, also immer alle Dateien eines Satzes zusammen öffnen.',
    'Keep one set of disks on which nobody has played. Changes to the start of the game belong there.':
      'Hebe einen Satz Disketten auf, mit dem niemand gespielt hat. Änderungen am Spielbeginn gehören dorthin.',
    'These tables are part of the program. You need the disk images or <code>AMBRSTAR.68K</code>.':
      'Diese Tabellen sind Teil des Programms. Du brauchst die Disk-Images oder <code>AMBRSTAR.68K</code>.',
    '<b>Races</b>: the highest attribute values, the maximum age and the classes a race may join.':
      '<b>Rassen</b>: die höchsten Attributwerte, das Höchstalter und die Klassen, die einer Rasse offenstehen.',
    '<b>Classes</b>: the highest skill values, the experience for each level, points per level and the kinds of magic.':
      '<b>Klassen</b>: die höchsten Fähigkeitswerte, die Erfahrung für jede Stufe, die Punkte je Stufe und die Arten der Magie.',
    '<b>Spells</b>: where a spell works, its cost and how many learning points it needs.':
      '<b>Zauber</b>: wo ein Zauber wirkt, was er kostet und wie viele Lernpunkte er braucht.',
    '<b>Places</b>: the names of all places and the prices of guilds, healers, sages and inns. The list tells you which event opens a place.':
      '<b>Orte</b>: die Namen aller Orte und die Preise von Gilden, Heilern, Weisen und Gasthäusern. Die Liste nennt das Ereignis, das einen Ort öffnet.',
    '<b>Names</b>: the words for attributes, skills, languages, conditions and so on.':
      '<b>Namen</b>: die Wörter für Attribute, Fähigkeiten, Sprachen, Zustände und so weiter.',
    '<b>Messages</b>: the texts of the program itself, in 8 tables.':
      '<b>Meldungen</b>: die Texte des Programms selbst, in 8 Tabellen.',
    'A table cannot grow. A message table may use at most the bytes shown beside it, so shorten one text if you need a longer one elsewhere.':
      'Eine Tabelle kann nicht wachsen. Eine Meldungstabelle darf höchstens so viele Bytes benutzen, wie daneben steht; für einen längeren Text also einen anderen kürzen.',
    'A character has its own copy of the highest values, made when it was created. After changing a race, change the characters too.':
      'Eine Figur hat ihre eigene Kopie der Höchstwerte, angelegt bei ihrer Erschaffung. Wer eine Rasse ändert, sollte auch die Figuren ändern.',
    'Graphics and music': 'Grafik und Musik',
    'All pictures of the game for looking up: icon sets, item icons, portraits, event pictures, combat backgrounds and monsters with all their frames. Click an event picture to see the events that show it. Pictures cannot be changed here yet.':
      'Alle Bilder des Spiels zum Nachschlagen: Icon-Sätze, Gegenstands-Icons, Porträts, Ereignisbilder, Kampfhintergründe und Monster mit allen Einzelbildern. Ein Klick auf ein Ereignisbild zeigt die Ereignisse, in denen es vorkommt. Ändern lassen sich Bilder hier noch nicht.',
    'Play the 19 songs of the retail game. The editor runs the original music routine and imitates the sound chip of the Atari ST.':
      'Die 19 Musikstücke des Verkaufsspiels anhören. Der Editor führt die originale Musikroutine aus und ahmt den Soundchip des Atari ST nach.',
    '<b>Export WAV</b> writes one full pass of a song, <b>Export module</b> the original data.':
      '<b>WAV exportieren</b> schreibt einen vollen Durchlauf eines Stücks, <b>Modul exportieren</b> die Originaldaten.',
    '<b>Plays on</b> lists the maps with this song. To change the song of a map, change the number in its header (Maps tab).':
      '<b>Läuft auf</b> nennt die Karten mit diesem Stück. Für eine andere Musik auf einer Karte die Nummer in ihrem Kartenkopf ändern (Reiter Karten).',
    'In the wilderness (maps 1 to 64) the number in the header has no effect: there the music depends on how the party travels.':
      'In der Wildnis (Karten 1 bis 64) hat die Nummer im Kartenkopf keine Wirkung: Dort hängt die Musik davon ab, wie die Gruppe reist.',
    'Amberfiles, problems, info': 'Amberfiles, Probleme, Info',
    'The raw contents of every <code>.AMB</code> file. Export a part as <code>.bin</code>, change it with another tool and import it again; changed bytes are yellow. Use it for what has no tab of its own.':
      'Der rohe Inhalt jeder <code>.AMB</code>-Datei. Einen Teil als <code>.bin</code> exportieren, mit einem anderen Werkzeug ändern und wieder importieren; geänderte Bytes sind gelb. Gedacht für alles, was keinen eigenen Reiter hat.',
    'An import is hardly checked. The other tabs know the meaning of the data and check what you do.':
      'Ein Import wird kaum geprüft. Die anderen Reiter kennen die Bedeutung der Daten und prüfen deine Eingaben.',
    '<b>Errors</b> would crash the game: a missing map, a word that does not exist, a party outside its map. They block saving until you fix them.':
      '<b>Fehler</b> würden das Spiel abstürzen lassen: eine fehlende Karte, ein Wort, das es nicht gibt, eine Gruppe außerhalb ihrer Karte. Sie verhindern das Speichern, bis sie behoben sind.',
    '<b>Warnings</b> do not block saving.': '<b>Warnungen</b> verhindern das Speichern nicht.',
    '<b>Quirks of the original data</b> are oddities that were already in the game. They are only listed, never repaired.':
      '<b>Eigenheiten der Originaldaten</b> sind Merkwürdigkeiten, die es schon im Spiel gab. Sie werden nur aufgelistet, nie repariert.',
    'Which files are loaded, whether they belong to a known version of the game, how much space is free on the disks, and how to use the saved files.':
      'Welche Dateien geladen sind, ob sie zu einer bekannten Version des Spiels gehören, wie viel Platz auf den Disketten frei ist und wie man die gespeicherten Dateien benutzt.',
    'Saving and testing': 'Speichern und Testen',
    '<b>Save changed files (ZIP)</b> checks your edits, writes the changed files and reads them back to make sure that they are correct.':
      '<b>Geänderte Dateien speichern (ZIP)</b> prüft deine Änderungen, schreibt die geänderten Dateien und liest sie zur Kontrolle wieder ein.',
    'Playing from disks': 'Von Disketten spielen',
    'Open the three disk images, edit, and save the ZIP.': 'Die drei Disk-Images öffnen, bearbeiten und das ZIP speichern.',
    'Unpack the ZIP. The folder <code>disk_images</code> holds all three disks with your changes.':
      'Das ZIP entpacken. Der Ordner <code>disk_images</code> enthält alle drei Disketten mit deinen Änderungen.',
    'Put disk 1 into drive A of the emulator and start <code>AMBRSTAR.PRG</code>. The game asks for the other disks. Saved games go onto disk 3, so do not write-protect it.':
      'Diskette 1 im Emulator in Laufwerk A einlegen und <code>AMBRSTAR.PRG</code> starten. Das Spiel fragt nach den anderen Disketten. Spielstände kommen auf Diskette 3, also keinen Schreibschutz einschalten.',
    'The disks on sale were only meant for installing: the game refuses them by their name. The editor therefore names its disks like the play disks that the installer makes.':
      'Die verkauften Disketten waren nur zum Installieren gedacht: Das Spiel lehnt sie wegen ihres Namens ab. Der Editor benennt seine Disketten deshalb so wie die Spieldisketten, die das Installationsprogramm anlegt.',
    'Playing from a hard disk': 'Von Festplatte spielen',
    'Copy <code>AMBRSTAR.68K</code> into the folder <code>AMBRSTAR</code> of the installed game and all other files into its folder <code>AMBRFILE</code>.':
      '<code>AMBRSTAR.68K</code> in den Ordner <code>AMBRSTAR</code> des installierten Spiels kopieren, alle anderen Dateien in dessen Ordner <code>AMBRFILE</code>.',
    'Development version': 'Entwicklungsversion',
    'Copy the files into <code>game/de/AMBRFILE</code> or <code>game/en/AMBRFILE</code> and start <code>run.cmd</code>.':
      'Die Dateien nach <code>game/de/AMBRFILE</code> oder <code>game/en/AMBRFILE</code> kopieren und <code>run.cmd</code> starten.',
    'Keep your original files. If a file became too big for its disk, that disk is missing from the ZIP and the status line says so. The German disk 2 (maps and texts) has only about 8 KB left.':
      'Hebe deine Originaldateien auf. Ist eine Datei zu groß für ihre Diskette geworden, fehlt diese Diskette im ZIP, und die Statuszeile sagt es. Auf der deutschen Diskette 2 (Karten und Texte) sind nur noch etwa 8 KB frei.',
    'Share the project file, not the game files: it contains only your edits, and everybody can apply it to their own copy of the same version.':
      'Gib die Projektdatei weiter, nicht die Spieldateien: Sie enthält nur deine Änderungen, und jeder kann sie auf die eigene Kopie derselben Version anwenden.',
    'Tips': 'Tipps',
    'Worth knowing before you change Amberstar:': 'Wissenswertes, bevor du Amberstar änderst:',
    'Shortcuts': 'Tastenkürzel',
    'About': 'Über',
    'This is an unofficial, non-commercial fan editor. It is not connected with the authors or the owners of the rights to Amberstar; all names belong to their owners.':
      'Dies ist ein inoffizieller, nicht kommerzieller Fan-Editor. Er steht in keiner Verbindung zu den Autoren oder den Rechteinhabern von Amberstar; alle Namen gehören ihren Eigentümern.',
    'No game material': 'Kein Spielmaterial',
    'The editor contains no pictures, texts, sounds or code data of the game. Everything you see comes from the files you open. You need your own copy of Amberstar.':
      'Der Editor enthält keine Bilder, Texte, Klänge oder Programmteile des Spiels. Alles, was du siehst, stammt aus den Dateien, die du öffnest. Du brauchst deine eigene Kopie von Amberstar.',
    'Privacy': 'Datenschutz',
    'The editor has no server: your files and edits stay on your computer. The browser remembers only the chosen language.':
      'Der Editor hat keinen Server: Deine Dateien und Änderungen bleiben auf deinem Rechner. Der Browser merkt sich nur die gewählte Sprache.',
    'Warranty': 'Gewährleistung',
    'There is none. Keep a backup of your game files.': 'Es gibt keine. Sichere deine Spieldateien.',
    'Everywhere': 'Überall',
    'Open the help for the current tab': 'Hilfe zum aktuellen Reiter öffnen',
    'Close the help': 'Hilfe schließen',
    'Undo / redo (not while typing in a field)': 'Rückgängig / Wiederholen (nicht beim Tippen in einem Feld)',
    'Left button': 'Linke Taste',
    'Paint; with the layer “select”: choose a cell': 'Malen; mit der Ebene „auswählen“: ein Feld wählen',
    'Right button': 'Rechte Taste',
    'Take the value under the mouse as the brush': 'Den Wert unter der Maus als Pinsel übernehmen',
    'Step forward / back': 'Schritt vor / zurück',
    'Step left / right': 'Schritt nach links / rechts',
    'Turn left / right': 'Nach links / rechts drehen',
    'The movement field of the game (1 and 3 turn around)': 'Das Bewegungsfeld des Spiels (1 und 3 drehen um)',
    'Mouse wheel': 'Mausrad',
    'Drag': 'Ziehen',
    'Move the map': 'Die Karte verschieben',
    'Click': 'Klick',
    'Show a cell or a map': 'Ein Feld oder eine Karte anzeigen',
    'Double click': 'Doppelklick',
    'Open the map': 'Die Karte öffnen',
    'Right click on the map to take over an icon, a block or an event as the brush.':
      'Ein Rechtsklick auf die Karte übernimmt ein Icon, einen Block oder ein Ereignis als Pinsel.',
    '<b>Start the party here</b> saves you a long walk when you want to test a map.':
      '<b>Gruppe hier starten</b> erspart dir einen langen Weg, wenn du eine Karte testen willst.',
    'To place an item, copy a similar one from a chest and change the copy.':
      'Für einen neuen Gegenstand einen ähnlichen aus einer Truhe kopieren und die Kopie ändern.',
    'An event that lies on no cell does not happen, unless a door starts it after opening. The event list shows how many cells each event has.':
      'Ein Ereignis, das auf keinem Feld liegt, tritt nicht ein, außer eine Tür startet es nach dem Öffnen. Die Ereignisliste zeigt, auf wie vielen Feldern jedes Ereignis liegt.',
    'Persons that walk around as monsters carry the number of a monster group, not of a character.':
      'Personen, die als Monster umherlaufen, tragen die Nummer einer Monstergruppe, nicht die einer Figur.',
    'A dark map is black in the game until somebody casts a light spell. The flags are in the map header.':
      'Eine dunkle Karte ist im Spiel schwarz, bis jemand Licht zaubert. Die Schalter dafür stehen im Kartenkopf.',
    'Event pictures 12, 13, 17 and 21 are also used by the program itself for chests, doors and riddles.':
      'Die Ereignisbilder 12, 13, 17 und 21 benutzt auch das Programm selbst, für Truhen, Türen und Rätsel.',
    'The same group of monsters may wait in several places. The Monsters tab lists them all.':
      'Dieselbe Monstergruppe kann an mehreren Orten warten. Der Reiter Monster zeigt alle.',
    'The messages of the program cannot get longer in total. A shorter text makes room for a longer one.':
      'Die Meldungen des Programms können zusammen nicht länger werden. Ein kürzerer Text schafft Platz für einen längeren.',
    'New words are only possible in the development version. The retail game has to make do with the words it has.':
      'Neue Wörter gibt es nur in der Entwicklungsversion. Das Verkaufsspiel muss mit seinen Wörtern auskommen.',
    'The music of a town or dungeon is one number in its map header. 0 is silence.':
      'Die Musik einer Stadt oder eines Verlieses ist eine Zahl im Kartenkopf. 0 ist Stille.',
    'Open the Connections view after changing exits to see whether every map can still be reached.':
      'Sieh nach Änderungen an Ausgängen in der Ansicht Verbindungen nach, ob jede Karte noch erreichbar ist.',
    'Edits that bring back the original value disappear from the project by themselves.':
      'Änderungen, die den Originalwert wiederherstellen, verschwinden von selbst aus dem Projekt.',
    'Help': 'Hilfe',
    'Next tip': 'Nächster Tipp'
  };
  let lang = 'en';
  try { lang = (root.localStorage && localStorage.getItem('amberstar.lang')) || 'en'; } catch (e) { /* storage off */ }
  function tx(s) { return lang === 'de' && DE[s] ? DE[s] : s; }
  function setLang(l) {
    lang = l === 'de' ? 'de' : 'en';
    try { localStorage.setItem('amberstar.lang', lang); } catch (e) { /* storage off */ }
    applyStatic();
  }
  function applyStatic() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = tx(e.getAttribute('data-i18n')); });
    document.documentElement.lang = lang;
    const en = document.getElementById('langEn'), de = document.getElementById('langDe');
    if (en && de) { en.classList.toggle('on', lang === 'en'); de.classList.toggle('on', lang === 'de'); }
  }
  const api = { tx, setLang, applyStatic, get lang() { return lang; }, DE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASI = api;
})(this);
