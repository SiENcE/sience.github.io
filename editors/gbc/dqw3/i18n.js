// EN/DE UI strings. English text is the key; tx(en) returns the German text when the language is DE.
// node tools/test_i18n.js checks that every tx() / data-i string of the editor has a German entry.
(function (root) {
  'use strict';
  const DE = {
    'Dragon Warrior III editor (GBC)': 'Dragon Warrior III Editor (GBC)',
    'Load ROM...': 'ROM laden...', 'Help': 'Hilfe', 'Open project...': 'Projekt öffnen...', 'Save project': 'Projekt speichern', 'Save ROM': 'ROM speichern',
    'Text': 'Text', 'Tiles': 'Kacheln', 'ROM map': 'ROM-Karte', 'Message': 'Nachricht', 'Tile': 'Kachel', 'Bank': 'Bank', 'Problems': 'Probleme', 'Info': 'Info',
    'unofficial fan tool, bring your own ROM': 'inoffizielles Fan-Tool, bring deine eigene ROM',
    'Choose your own ROM': 'Wähle deine eigene ROM',
    'Dragon Warrior III (Game Boy Color, USA), 4 194 304 bytes. Everything is decoded here in the browser; nothing is uploaded and no game data is part of this page.':
      'Dragon Warrior III (Game Boy Color, USA), 4 194 304 Bytes. Alles wird hier im Browser dekodiert; nichts wird hochgeladen und es sind keine Spieldaten Teil dieser Seite.',
    'Drop the .gbc file here or click to choose it.': 'Die .gbc-Datei hierher ziehen oder anklicken zum Auswählen.',
    'This ROM is refused:': 'Diese ROM wird abgelehnt:', 'CRC32 is': 'CRC32 ist', 'expected': 'erwartet', 'another revision or a modified ROM': 'andere Revision oder veränderte ROM',
    'ROM loaded:': 'ROM geladen:', 'text ids': 'Text-IDs', 'distinct texts': 'verschiedene Texte', 'edited texts': 'geänderte Texte',
    // text view
    'search text, id (5.5.1) or address (65:5A6F)': 'Text, ID (5.5.1) oder Adresse (65:5A6F) suchen',
    'group': 'Gruppe', 'all': 'alle', 'edited only': 'nur geänderte', 'hide repeats': 'Wiederholungen ausblenden', 'texts': 'Texte',
    'address': 'Adresse', 'text': 'Text', 'more - click to show them': 'weitere - anklicken zum Anzeigen',
    'as the game window shows it (orange = control code, red = line too long)': 'wie das Spielfenster es zeigt (orange = Steuercode, rot = Zeile zu lang)',
    'page(s)': 'Seite(n)',
    // message tab
    'Select a text in the list.': 'Wähle einen Text in der Liste.', 'edited': 'geändert', 'ids': 'IDs', 'size': 'Größe', 'bytes': 'Bytes',
    'fixed-size record': 'Datensatz fester Größe', 'pointer(s)': 'Zeiger', 'Edit': 'Bearbeiten', 'Apply': 'Übernehmen', 'Reset to ROM': 'Auf ROM zurücksetzen',
    'free space at the bank end': 'freier Platz am Bankende', 'edits in this bank use': 'Änderungen in dieser Bank brauchen', 'left': 'übrig', 'too many': 'zu viel',
    'Notation': 'Schreibweise', 'new line (Enter)': 'neue Zeile (Enter)', 'wait for a button': 'auf Tastendruck warten', 'new window page': 'neue Fensterseite',
    'other control codes with their argument bytes': 'andere Steuercodes mit ihren Argument-Bytes', 'a raw tile (icons)': 'eine rohe Kachel (Symbole)',
    'ligature tiles': 'Ligatur-Kacheln', 'the single apostrophe tile': 'die einzelne Apostroph-Kachel',
    'Text reset to the ROM.': 'Text auf die ROM zurückgesetzt.', 'Text changed.': 'Text geändert.', 'No change.': 'Keine Änderung.', 'Not applied:': 'Nicht übernommen:',
    // tiles
    'bank': 'Bank', 'columns': 'Spalten', 'zoom': 'Zoom', 'go to': 'gehe zu', 'text bank': 'Textbank', 'font at 01:5000': 'Schrift bei 01:5000',
    'Click a tile in the Tiles view. Graphics are shown as 2bpp tiles in grey; most graphics of the game are uncompressed in banks $42-$49 and elsewhere (not mapped yet).':
      'Klicke eine Kachel in der Kachel-Ansicht an. Grafik wird als 2bpp-Kacheln in Grau gezeigt; die meiste Grafik des Spiels liegt unkomprimiert in den Banks $42-$49 und anderswo (noch nicht kartiert).',
    'offset': 'Offset', 'text code': 'Textcode', 'not an address': 'keine Adresse',
    // rom map
    'home bank / font': 'Heimbank / Schrift', 'no bank-id byte (graphics?)': 'kein Bank-ID-Byte (Grafik?)', 'other (brighter = higher entropy)': 'sonstige (heller = höhere Entropie)',
    'bar = zero-filled bank end': 'Balken = mit Nullen gefülltes Bankende', 'Click a bank in the ROM map.': 'Klicke eine Bank in der ROM-Karte an.',
    'file range': 'Dateibereich', 'bank-id byte': 'Bank-ID-Byte', 'yes ($4000 = bank number; code bank for far calls)': 'ja ($4000 = Banknummer; Codebank für Fernaufrufe)', 'no': 'nein',
    'entropy': 'Entropie', 'bits/byte': 'Bit/Byte', 'zero-filled end': 'mit Nullen gefülltes Ende', 'text groups': 'Textgruppen', 'free for text': 'frei für Text',
    'Show as tiles': 'Als Kacheln zeigen', 'Show its texts': 'Ihre Texte zeigen',
    // problems / info
    'Builder': 'Builder', 'No problems.': 'Keine Probleme.', 'error': 'Fehler', 'warning': 'Warnung', 'note': 'Hinweis',
    'Errors stop Save ROM; warnings and notes do not.': 'Fehler verhindern ROM speichern; Warnungen und Hinweise nicht.',
    'file': 'Datei', 'title': 'Titel', 'known (USA)': 'bekannt (USA)', 'checksums': 'Prüfsummen', 'bad': 'falsch', 'mapper': 'Mapper', 'battery': 'Batterie', 'GBC only': 'nur GBC',
    'Decoded': 'Dekodiert', 'text banks': 'Textbanks', 'Keys': 'Tasten', 'undo / redo': 'rückgängig / wiederholen', 'apply the text': 'Text übernehmen', 'help': 'Hilfe',
    'views Text / Tiles / ROM map': 'Ansichten Text / Kacheln / ROM-Karte', 'previous / next text': 'vorheriger / nächster Text',
    // saving
    'Save ROM refused:': 'ROM speichern abgelehnt:', 'ROM written': 'ROM geschrieben', 'moved to free space': 'in freien Platz verschoben',
    'checksums fixed, read back ok': 'Prüfsummen korrigiert, Rücklesen ok', 'Project saved.': 'Projekt gespeichert.', 'Project loaded:': 'Projekt geladen:',
    'changes': 'Änderungen', 'Project not loaded:': 'Projekt nicht geladen:',
    'Help window': 'Hilfe-Fenster', 'Close': 'Schließen',
    // map view
    'Map': 'Karte', 'map': 'Karte', 'part': 'Teil', 'grid': 'Raster', 'overlay': 'Überlagerung', 'none': 'keine', 'layer 1': 'Ebene 1', 'layer 3': 'Ebene 3',
    'layer 4': 'Ebene 4', 'flag bits': 'Flag-Bits', 'time of day': 'Tageszeit', 'world map': 'Weltkarte', 'upper world': 'obere Welt',
    'drag with the right button or Shift to pan, wheel = zoom': 'mit rechter Taste oder Shift ziehen zum Verschieben, Mausrad = Zoom',
    'views Text / Map / Tiles / ROM map': 'Ansichten Text / Karte / Kacheln / ROM-Karte',
    'Map: arrows pan, + / - zoom, wheel zoom, right button or Shift + drag pans': 'Karte: Pfeile verschieben, + / - Zoom, Mausrad Zoom, rechte Taste oder Shift + Ziehen verschiebt',
    'cells': 'Zellen', 'banks': 'Banks', 'per cell': 'pro Zelle', 'time of day table': 'Tageszeit-Tabelle', 'header': 'Kopf', 'metatiles': 'Metakacheln',
    'tiles': 'Kacheln', 'cells at': 'Zellen in', 'palette': 'Palette', 'layers': 'Ebenen', 'raw header': 'Kopf roh',
    'Layer 2 (+ bit 0 of layer 1) is the metatile of a cell. The meaning of layers 3 and 4 and of the other bits is not known yet: use the overlay to look at them.':
      'Ebene 2 (+ Bit 0 von Ebene 1) ist die Metakachel einer Zelle. Die Bedeutung der Ebenen 3 und 4 und der anderen Bits ist noch nicht bekannt: die Überlagerung zeigt sie.',
    'Click a cell on the map.': 'Klicke eine Zelle auf der Karte an.', 'word': 'Wort', 'flags': 'Flags', 'layer': 'Ebene', 'Cell': 'Zelle',
    'grey': 'Grau', 'metatile': 'Metakachel', 'attributes': 'Attribute', 'pal': 'Pal.', 'priority': 'Priorität',
  };
  let lang = 'en';
  try { lang = (root.localStorage && root.localStorage.getItem('dw3-lang')) || 'en'; } catch (e) { /* file:// without storage */ }
  const api = {
    tx(s) { return lang === 'de' && DE[s] ? DE[s] : s; },
    get lang() { return lang; },
    setLang(l) { lang = l; try { root.localStorage.setItem('dw3-lang', l); } catch (e) { /* ignore */ } },
    DE,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DW3I = api;
})(typeof self !== 'undefined' ? self : this);
