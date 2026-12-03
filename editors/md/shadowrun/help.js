// Help window (F1 or the Help button): one section per tab with good-practice / avoid boxes. EN + DE.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const S = [
    { id: 'start', tabs: [],
      en: ['Getting started', [
        ['p', 'Load your own ROM of Shadowrun for the Sega Genesis (USA, CRC32 FBB92909) or Mega Drive (Japan, CRC32 D32199F7), 2 MB. The two differ only in the header. Everything is decoded in this page; nothing is uploaded and no game data is part of the editor. Other files are refused with the reasons.'],
        ['p', 'Your changes are kept as edits on top of the original data. Save them as a small project file (only your changes), as an edited ROM or as an IPS patch.'],
        ['h', 'Keys'],
        ['p', 'Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo (outside text fields), Ctrl+S Save ROM, F1 this window, Esc closes it.'],
        ['h', 'Testing your edits in the game'],
        ['p', 'Start the edited ROM from power-on. An emulator save state holds the old screen and the old pointers in RAM.'],
        ['good', 'Save the project JSON regularly. It only holds your changes and works with both supported ROMs.'],
        ['avoid', 'Do not share the edited ROM: it contains the game. Share the project JSON or the IPS patch instead.']]],
      de: ['Erste Schritte', [
        ['p', 'Lade dein eigenes ROM von Shadowrun für Sega Genesis (USA, CRC32 FBB92909) oder Mega Drive (Japan, CRC32 D32199F7), 2 MB. Beide unterscheiden sich nur im Header. Alles wird in dieser Seite dekodiert; nichts wird hochgeladen, und der Editor enthält keine Spieldaten. Andere Dateien werden mit Begründung abgelehnt.'],
        ['p', 'Deine Änderungen liegen als Edits über den Originaldaten. Speichere sie als kleine Projektdatei (nur deine Änderungen), als bearbeitetes ROM oder als IPS-Patch.'],
        ['h', 'Tasten'],
        ['p', 'Strg+Z rückgängig, Strg+Y oder Strg+Umschalt+Z wiederholen (außerhalb von Textfeldern), Strg+S ROM speichern, F1 dieses Fenster, Esc schließt es.'],
        ['h', 'Änderungen im Spiel testen'],
        ['p', 'Starte das bearbeitete ROM vom Einschalten an. Ein Savestate des Emulators enthält den alten Bildschirm und die alten Zeiger im RAM.'],
        ['good', 'Speichere die Projekt-JSON regelmäßig. Sie enthält nur deine Änderungen und funktioniert mit beiden unterstützten ROMs.'],
        ['avoid', 'Gib das bearbeitete ROM nicht weiter: es enthält das Spiel. Teile stattdessen die Projekt-JSON oder den IPS-Patch.']]] },
    { id: 'dialogs', tabs: ['dialogs'],
      en: ['Dialogs', [
        ['p', 'A conversation is a graph of nodes. A node has a text for the upper box and up to three choices (buttons A, B, C). Each choice leads to another node or to an action code (00-F9): a routine of the game that does something (money, jobs, shops ...) and often continues the conversation at a node.'],
        ['p', '"Entry points" lists the nodes the game code starts conversations with; "all nodes" lists everything. Search looks in the texts of a node and in its address. The outline below shows what can be reached from the current node.'],
        ['p', 'The green box shows the text wrapped exactly like the game wraps it. Red lines do not fit: the upper box has 15 lines of 26 characters, a choice 33 characters per line.'],
        ['p', '"next" can be changed to another node address or an action code: the way to rewire a conversation.'],
        ['good', 'Many texts are shared (for example prompts); the editor says how often. Editing a shared text changes every place.'],
        ['avoid', 'Action routines expect to be reached from certain places. Rewiring to an action elsewhere can give money, jobs or story steps at the wrong time: test it in the game.']]],
      de: ['Dialoge', [
        ['p', 'Ein Gespräch ist ein Graph aus Knoten. Ein Knoten hat einen Text für den oberen Kasten und bis zu drei Antworten (Tasten A, B, C). Jede Antwort führt zu einem anderen Knoten oder zu einem Aktionscode (00-F9): eine Routine des Spiels, die etwas tut (Geld, Aufträge, Läden ...) und das Gespräch oft an einem Knoten fortsetzt.'],
        ['p', '„Einstiegspunkte“ listet die Knoten, mit denen der Spielcode Gespräche beginnt; „alle Knoten“ listet alles. Die Suche durchsucht die Texte eines Knotens und seine Adresse. Die Gliederung darunter zeigt, was vom aktuellen Knoten aus erreichbar ist.'],
        ['p', 'Der grüne Kasten zeigt den Text genau so umbrochen wie im Spiel. Rote Zeilen passen nicht: der obere Kasten hat 15 Zeilen zu 26 Zeichen, eine Antwort 33 Zeichen je Zeile.'],
        ['p', '„weiter“ lässt sich auf eine andere Knotenadresse oder einen Aktionscode ändern: so wird ein Gespräch neu verdrahtet.'],
        ['good', 'Viele Texte werden mehrfach genutzt (z. B. Aufforderungen); der Editor sagt wie oft. Eine Änderung wirkt an jeder Stelle.'],
        ['avoid', 'Aktions-Routinen erwarten bestimmte Aufrufstellen. Eine Aktion woanders einzuhängen kann Geld, Aufträge oder Story-Schritte zur falschen Zeit auslösen: im Spiel testen.']]] },
    { id: 'actions', tabs: ['actions'],
      en: ['Actions', [
        ['p', 'A choice of a conversation leads to a node or to one of 250 action codes. An action is a routine of the game: it takes or gives money, gives karma, changes story flags, lets enemies appear, and usually continues the conversation at a node.'],
        ['p', 'The editor reads this from the routine in your ROM and lists everything it can do on any path. The conditions (enough money, a dice test, a flag) are not shown: open the routine in the Code tab to see them. In an emulator run of all codes, every change of money, karma and flags was one of those listed.'],
        ['p', 'A flag is named by its RAM byte and bit, e.g. FC33.5. Click it to see which actions set, clear and test it, and which code uses the variable.'],
        ['avoid', 'Not every routine the actions call is understood (dashed "calls" and "writes"). Test a rewired conversation in the game.']]],
      de: ['Aktionen', [
        ['p', 'Eine Antwort im Gespräch führt zu einem Knoten oder zu einem von 250 Aktionscodes. Eine Aktion ist eine Routine des Spiels: sie nimmt oder gibt Geld, vergibt Karma, ändert Story-Flags, lässt Gegner erscheinen und setzt das Gespräch meist an einem Knoten fort.'],
        ['p', 'Der Editor liest das aus der Routine in deinem ROM und listet alles auf, was sie auf irgendeinem Weg tun kann. Die Bedingungen (genug Geld, eine Würfelprobe, ein Flag) werden nicht gezeigt: dafür die Routine im Code-Tab ansehen. In einem Emulatorlauf aller Codes war jede Änderung von Geld, Karma und Flags eine der aufgelisteten.'],
        ['p', 'Ein Flag heißt nach seinem RAM-Byte und Bit, z. B. FC33.5. Ein Klick zeigt, welche Aktionen es setzen, löschen und prüfen und welcher Code die Variable benutzt.'],
        ['avoid', 'Nicht jede von den Aktionen aufgerufene Routine ist verstanden (gestrichelt: „ruft auf“ und „schreibt“). Ein neu verdrahtetes Gespräch im Spiel testen.']]] },
    { id: 'text', tabs: ['text'],
      en: ['Text', [
        ['p', 'Every text the editor found, including those the game code prints directly and those in tables. New line = Enter. "¥" (or "$") is the yen sign. Only characters of the game\'s font are accepted.'],
        ['p', 'A text that fits its old slot is written there. A longer one is moved into free space and every reference is patched. The ROM has only a few hundred unused bytes; shortening or moving texts frees more. The meter shows how much is used.'],
        ['p', 'A text without a known reference (or followed by one) keeps its place and cannot grow.'],
        ['good', 'If the space runs out, shorten other long texts: their free tails are reused automatically.'],
        ['avoid', 'Boxes of texts printed by the code have unknown sizes: the editor only warns when a line gets longer than the original. Check those in the game.']]],
      de: ['Text', [
        ['p', 'Alle gefundenen Texte, auch die, die der Spielcode direkt ausgibt, und die in Tabellen. Neue Zeile = Enter. „¥“ (oder „$“) ist das Yen-Zeichen. Nur Zeichen der Spielschrift werden angenommen.'],
        ['p', 'Ein Text, der in seinen alten Platz passt, wird dort geschrieben. Ein längerer wird in freien Platz verschoben und jeder Verweis angepasst. Das ROM hat nur wenige hundert unbenutzte Bytes; gekürzte oder verschobene Texte schaffen mehr. Der Balken zeigt die Belegung.'],
        ['p', 'Ein Text ohne bekannten Verweis (oder mit einem solchen direkt dahinter) bleibt an seinem Platz und kann nicht wachsen.'],
        ['good', 'Wird der Platz knapp, andere lange Texte kürzen: ihre freien Enden werden automatisch genutzt.'],
        ['avoid', 'Die Kastengröße vom Code ausgegebener Texte ist unbekannt: der Editor warnt nur, wenn eine Zeile länger als im Original wird. Diese im Spiel prüfen.']]] },
    { id: 'maps', tabs: ['maps'],
      en: ['Maps', [
        ['p', 'The 56 areas of the game, drawn from your ROM: city districts (0-5), wilderness (6-9, 44-49), interiors (10-20), run buildings (21-43) and further places. A map has two layers of blocks of 32 × 32 pixels, a list of collision rectangles and, in the districts and wilderness, a table that says to which area each door leads.'],
        ['p', 'Overlays: collision (red = walls, other colours = doors and special cells) and the doors with their destination. In "look" mode a click on a door opens the area behind it.'],
        ['p', 'Painting: choose "paint layer 1" or "paint layer 2", pick a block (or right click on the map to take one), then click or drag. Undo takes back a whole stroke. The door table changes where a door leads.'],
        ['good', 'Some areas share their map data (for example floors of the same building). The side panel says so: painting changes all of them.'],
        ['p', 'Names come from your ROM: the districts from the table the run descriptions and the travel screen use, the doors of the districts from the list of run targets. Other areas are named after the doors that lead there (inferred).'],
        ['p', 'At the doors: before a door is used, the location code of the game decides what happens. Each case shows when it applies (visit, run target, story flags, chance), the conversation with its scene picture, and whether the door is used afterwards. You can give a case another conversation (a node address) or another picture (the portrait beside the conversation box, drawn from your ROM). A click on the conversation opens it in Dialogs; Dialogs lists the doors where a node appears.'],
        ['p', 'Collision: the tool "edit collision" shows the rectangles that decide where one can walk and where doors and special cells are. A click selects the rectangle the game uses at that cell, dragging moves it, dragging its lower right corner resizes it. The panel sets the cells, the type (free, wall, special) and the number; it says what the number does in this area (which door, lift, map edge ...).'],
        ['avoid', 'Painting changes the picture only, collision changes only where one can walk: change both together. The number of rectangles is fixed; make one you do not need free or move it elsewhere. Lead a door into the same kind of area and test it in the game.'],
        ['avoid', 'A conversation that belongs to another place may expect what that place sets up (for example the room price of a hotel). One scene operand often serves the visit and the run cases of a door together.']]],
      de: ['Karten', [
        ['p', 'Die 56 Gebiete des Spiels, aus deinem ROM gezeichnet: Stadtteile (0-5), Wildnis (6-9, 44-49), Innenräume (10-20), Run-Gebäude (21-43) und weitere Orte. Eine Karte hat zwei Ebenen aus Blöcken zu 32 × 32 Pixeln, eine Liste von Kollisionsrechtecken und, in Stadtteilen und Wildnis, eine Tabelle, die sagt, in welches Gebiet jede Tür führt.'],
        ['p', 'Überlagerungen: Kollision (rot = Wände, andere Farben = Türen und Sonderfelder) und die Türen mit ihrem Ziel. Im Modus „ansehen“ öffnet ein Klick auf eine Tür das Gebiet dahinter.'],
        ['p', 'Malen: „Ebene 1 malen“ oder „Ebene 2 malen“ wählen, einen Block aussuchen (oder per Rechtsklick auf der Karte übernehmen), dann klicken oder ziehen. Rückgängig nimmt einen ganzen Strich zurück. Die Türtabelle ändert, wohin eine Tür führt.'],
        ['good', 'Manche Gebiete teilen sich ihre Kartendaten (z. B. Etagen desselben Gebäudes). Die Seitenleiste sagt das: Malen ändert alle.'],
        ['p', 'Die Namen stammen aus deinem ROM: die Stadtteile aus der Tabelle der Run-Beschreibungen und des Reisebildschirms, die Türen der Stadtteile aus der Liste der Run-Ziele. Andere Gebiete heißen nach den Türen, die hineinführen (abgeleitet).'],
        ['p', 'An den Türen: bevor eine Tür benutzt wird, entscheidet der Ortscode des Spiels, was passiert. Jeder Fall zeigt, wann er gilt (Besuch, Run-Ziel, Story-Flags, Zufall), das Gespräch mit seinem Szenenbild und ob die Tür danach benutzt wird. Ein Fall kann ein anderes Gespräch (Knotenadresse) oder ein anderes Bild bekommen (das Porträt neben dem Gesprächskasten, aus deinem ROM gezeichnet). Ein Klick auf das Gespräch öffnet es unter Dialoge; dort steht, an welchen Türen ein Knoten erscheint.'],
        ['p', 'Kollision: das Werkzeug „Kollision bearbeiten“ zeigt die Rechtecke, die bestimmen, wo man gehen kann und wo Türen und Sonderfelder liegen. Ein Klick wählt das Rechteck, das das Spiel an diesem Feld benutzt, Ziehen verschiebt es, Ziehen an der unteren rechten Ecke ändert die Größe. Die Leiste setzt Felder, Art (frei, Wand, Sonderfeld) und Nummer und sagt, was die Nummer in diesem Gebiet tut (welche Tür, Aufzug, Kartenrand ...).'],
        ['avoid', 'Malen ändert nur das Bild, Kollision nur, wo man gehen kann: beides zusammen ändern. Die Zahl der Rechtecke ist fest; ein nicht gebrauchtes frei machen oder woanders hinlegen. Eine Tür in ein Gebiet derselben Art führen und im Spiel testen.'],
        ['avoid', 'Ein Gespräch, das zu einem anderen Ort gehört, erwartet vielleicht, was dieser Ort vorbereitet (z. B. den Zimmerpreis eines Hotels). Ein Szenen-Operand gilt oft für den Besuch und die Run-Fälle einer Tür zugleich.']]] },
    { id: 'world', tabs: ['world'],
      en: ['World map', [
        ['p', 'A diagram of how the areas connect: doors (green, the way back is implied), map edges (blue), paths of the wilderness (yellow), lifts and stairs between building floors (grey) and the travel screen (magenta). The game stores no positions of the areas relative to each other, so the arrangement is only for reading.'],
        ['p', 'Wheel zooms, drag moves, a click selects an area and lists its ways, a double click opens its map. Door destinations you change in the Maps tab show up here.'],
        ['avoid', 'Some areas have no way in the diagram: the story code leads there. The wilderness paths depend on where you are in the grid, so one area can appear with several of them.']]],
      de: ['Weltkarte', [
        ['p', 'Ein Diagramm, wie die Gebiete zusammenhängen: Türen (grün, der Rückweg ist mitgedacht), Kartenränder (blau), Pfade der Wildnis (gelb), Aufzüge und Treppen zwischen Etagen (grau) und der Reisebildschirm (magenta). Das Spiel speichert keine Lage der Gebiete zueinander, die Anordnung dient nur der Lesbarkeit.'],
        ['p', 'Das Mausrad zoomt, Ziehen verschiebt, ein Klick wählt ein Gebiet und listet seine Wege, ein Doppelklick öffnet seine Karte. Im Karten-Tab geänderte Türziele erscheinen hier.'],
        ['avoid', 'Manche Gebiete haben im Diagramm keinen Zugang: dorthin führt der Story-Code. Die Pfade der Wildnis hängen davon ab, wo im Gitter man ist, daher kann ein Gebiet mehrere davon haben.']]] },
    { id: 'runs', tabs: ['runs'],
      en: ['Runs', [
        ['p', 'The jobs ("runs") the game offers, read from your ROM. A giver sits in an interior; when the team asks for work, one of the 8 offers of the giver is chosen at random. An offer has a kind, karma and the pay: base + 5 × a random number up to range × the level of the team leader.'],
        ['p', 'The kind decides the run type and the targets: a district, two doors of the door table (pick up and deliver), one pair of a target list, or a fixed door. Kinds 6-8 use special targets that are not decoded yet. You can change kind, karma and pay of every offer, the target lists and the door table.'],
        ['good', 'Targets must be named doors of a district: the run description prints their name, and the location code of that door shows the run conversations. The editor checks that, and that the pay cannot overflow.'],
        ['avoid', 'A door that exists in the name list but not on the map can never be reached: the editor warns. Test new targets in the game.']]],
      de: ['Runs', [
        ['p', 'Die Aufträge („Runs“), die das Spiel anbietet, aus deinem ROM gelesen. Ein Auftraggeber sitzt in einem Innenraum; fragt das Team nach Arbeit, wird eines seiner 8 Angebote zufällig gewählt. Ein Angebot hat eine Art, Karma und die Bezahlung: Grundbetrag + 5 × eine Zufallszahl bis Spanne × Stufe des Anführers.'],
        ['p', 'Die Art bestimmt den Run-Typ und die Ziele: ein Stadtteil, zwei Türen der Türtabelle (abholen und abliefern), ein Paar einer Zielliste oder eine feste Tür. Die Arten 6-8 benutzen besondere Ziele, die noch nicht entschlüsselt sind. Art, Karma und Bezahlung jedes Angebots, die Ziellisten und die Türtabelle lassen sich ändern.'],
        ['good', 'Ziele müssen benannte Türen eines Stadtteils sein: die Run-Beschreibung druckt ihren Namen, und der Ortscode dieser Tür zeigt die Run-Gespräche. Der Editor prüft das, und dass die Bezahlung nicht überläuft.'],
        ['avoid', 'Eine Tür, die in der Namensliste steht, aber nicht auf der Karte liegt, ist nie erreichbar: der Editor warnt. Neue Ziele im Spiel testen.']]] },
    { id: 'shops', tabs: ['shops'],
      en: ['Shops', [
        ['p', 'The twelve shops and clinics, read from your ROM, with the doors that lead into them. Gun shops (0-2) and magic shops (3-5) sell from lists of 8 rows: an item, a count (charges, the rating of a focus, or accessory bits a gun comes with) and a price factor in tenths. Spells, gun accessories, cyberware (shop 7 and the clinics), decks, programs and deck upgrades have tables of their own.'],
        ['p', 'You can change every price, the item / count / factor of each stock row, the spells and programs on offer. The item table below lists all 64 items with their price; changing an item price changes it in every shop that sells it.'],
        ['good', 'The editor refuses items the shop cannot show (totems, spell records), spell and program numbers that do not exist and prices the game\'s arithmetic cannot hold.'],
        ['avoid', 'Discounts by the leader\'s skill and by story flags come on top. Where an item lands, what it does and its stats (the 12 value bytes) are not decoded yet.']]],
      de: ['Läden', [
        ['p', 'Die zwölf Läden und Kliniken, aus deinem ROM gelesen, mit den Türen, die hineinführen. Waffenläden (0-2) und Magieläden (3-5) verkaufen aus Listen mit 8 Zeilen: ein Gegenstand, eine Anzahl (Ladungen, die Stufe eines Fokus oder Zubehör-Bits, mit denen eine Waffe kommt) und ein Preisfaktor in Zehnteln. Zauber, Waffenzubehör, Cyberware (Laden 7 und die Kliniken), Decks, Programme und Deck-Aufrüstungen haben eigene Tabellen.'],
        ['p', 'Jeder Preis, Gegenstand / Anzahl / Faktor jeder Warenzeile sowie die angebotenen Zauber und Programme lassen sich ändern. Die Gegenstandstabelle unten listet alle 64 Gegenstände mit Preis; ein geänderter Gegenstandspreis gilt in jedem Laden, der ihn verkauft.'],
        ['good', 'Der Editor lehnt Gegenstände ab, die der Laden nicht zeigen kann (Totems, Zauber-Einträge), Zauber- und Programmnummern, die es nicht gibt, und Preise, die die Rechnung des Spiels nicht fassen kann.'],
        ['avoid', 'Rabatte durch die Fertigkeit des Anführers und durch Story-Flags kommen hinzu. Wo ein Gegenstand landet, was er bewirkt und seine Werte (die 12 Wert-Bytes) sind noch nicht entschlüsselt.']]] },
    { id: 'tiles', tabs: ['tiles'],
      en: ['Tiles', [
        ['p', 'Tilesets: the 56 maps use 10 sets of tiles and block definitions. Pick a set on the left; the palette comes from one of its areas. The upper sheet shows its tiles as the game loads them, the lower one its 32 × 32 blocks (4 × 4 tiles each). Tiles no block uses and blocks no map uses are dimmed.'],
        ['p', 'Click a tile to frame the blocks that use it; click a block to see its 16 entries (tile, palette line, flips, drawn in front) and where the maps use it. "Paint with this block" (or a double click) opens the Maps tab with that block picked; the block picker there leads back with "show in Tiles".'],
        ['p', 'ROM (raw): any address as 8 × 8 tiles with 16 colours, for looking around. "sprite block" arranges tiles column by column as sprites do. The palette is one of the known ones or 16 colour words at any address.'],
        ['p', 'Paint a tile: click it, choose a colour (right click on a pixel takes its colour) and paint with the left button; one stroke is one undo step. The pixels are colour numbers 0-15 (0 = transparent); each block that uses the tile shows it in its own palette line. The tile sheet, the blocks and the maps in the Maps tab show the change at once.'],
        ['p', 'Change a block: click it, choose one of its 16 entries (in the large picture or the # column), then click a tile in the tile sheet to put it there. The table sets tile number, palette line, mirroring (H, V) and whether the entry is drawn in front of the team.'],
        ['good', 'Need a new block or tile? "next unused block" / "next unused tile" jump to one no map (no block) uses; copy one you like, paste it there and change it. Tiles can be mirrored and rotated. Packed block sets can also grow: "add a block" appends a copy (at most 640 blocks fit the game\'s memory, and the set must still pack into its place).'],
        ['avoid', 'A tile is shared by every area of its set; the tiles of the common chunk (VRAM $B000) by all maps: the editor warns. Packed block sets are packed again when you edit a block; the editor refuses a set that no longer fits.']]],
      de: ['Kacheln', [
        ['p', 'Kachelsätze: die 56 Karten benutzen 10 Sätze aus Kacheln und Blockdefinitionen. Links einen Satz wählen; die Palette kommt von einem seiner Gebiete. Oben stehen seine Kacheln, wie das Spiel sie lädt, unten seine 32 × 32-Blöcke (je 4 × 4 Kacheln). Kacheln, die kein Block benutzt, und Blöcke, die keine Karte benutzt, sind abgedunkelt.'],
        ['p', 'Eine Kachel anklicken rahmt die Blöcke ein, die sie benutzen; ein Block zeigt seine 16 Einträge (Kachel, Palettenzeile, Spiegelungen, vorne gezeichnet) und wo die Karten ihn benutzen. „Mit diesem Block malen“ (oder ein Doppelklick) öffnet den Karten-Tab mit diesem Block; dessen Blockauswahl führt mit „in Kacheln zeigen“ zurück.'],
        ['p', 'ROM (roh): jede Adresse als 8 × 8-Kacheln mit 16 Farben zum Stöbern. „Sprite-Block“ ordnet die Kacheln spaltenweise wie bei Sprites. Die Palette ist eine der bekannten oder 16 Farbwörter an beliebiger Adresse.'],
        ['p', 'Eine Kachel malen: anklicken, eine Farbe wählen (Rechtsklick auf ein Pixel nimmt seine Farbe) und mit der linken Taste malen; ein Strich ist ein Rückgängig-Schritt. Die Pixel sind Farbnummern 0-15 (0 = durchsichtig); jeder Block, der die Kachel benutzt, zeigt sie in seiner eigenen Palettenzeile. Kachelbogen, Blöcke und die Karten im Karten-Tab zeigen die Änderung sofort.'],
        ['p', 'Einen Block ändern: anklicken, einen seiner 16 Einträge wählen (im großen Bild oder in der Spalte #), dann eine Kachel im Kachelbogen anklicken, um sie dort einzusetzen. Die Tabelle setzt Kachelnummer, Palettenzeile, Spiegelung (H, V) und ob der Eintrag vor dem Team gezeichnet wird.'],
        ['good', 'Einen neuen Block oder eine neue Kachel gebraucht? „nächster freier Block“ / „nächste freie Kachel“ springen zu einem, den keine Karte (keiner der Blöcke) benutzt; einen passenden kopieren, dort einfügen und ändern. Kacheln lassen sich spiegeln und drehen. Gepackte Blocksätze können auch wachsen: „Block anfügen“ hängt eine Kopie an (höchstens 640 Blöcke passen in den Speicher des Spiels, und der Satz muss noch an seinen Platz passen).'],
        ['avoid', 'Eine Kachel teilen sich alle Gebiete ihres Satzes; die Kacheln des gemeinsamen Abschnitts (VRAM $B000) alle Karten: der Editor warnt. Gepackte Blocksätze werden beim Ändern eines Blocks neu gepackt; ein Satz, der nicht mehr passt, wird abgelehnt.']]] },
    { id: 'code', tabs: ['code'],
      en: ['Code', [
        ['p', 'A disassembly of the game code in your ROM, read-only. Enter an address (hex, e.g. 1F246) or a symbol name (e.g. conversation, vblank, action_00) and press Enter or Go, or pick a symbol. Jump and call targets are links; references to texts and conversation nodes link to their tabs.'],
        ['good', 'The decoder works like a real 68000 and was compared with the disassembler capstone.'],
        ['avoid', 'The listing runs straight on: behind the end of a routine (rts) it may show data as instructions, and a caller found in data can be false.']]],
      de: ['Code', [
        ['p', 'Eine Disassembly des Spielcodes in deinem ROM, nur zum Ansehen. Eine Adresse (hex, z. B. 1F246) oder einen Symbolnamen (z. B. conversation, vblank, action_00) eingeben und Enter oder Los drücken, oder ein Symbol wählen. Sprung- und Aufrufziele sind Links; Verweise auf Texte und Gesprächsknoten führen in deren Tabs.'],
        ['good', 'Der Decoder arbeitet wie ein echter 68000 und wurde mit dem Disassembler capstone verglichen.'],
        ['avoid', 'Die Liste läuft geradeaus weiter: hinter dem Ende einer Routine (rts) zeigt sie eventuell Daten als Befehle, und ein in Daten gefundener Aufrufer kann falsch sein.']]] },
    { id: 'problems', tabs: ['problems', 'info'],
      en: ['Problems, saving, info', [
        ['p', 'The Problems tab runs the same checks as the builder. Errors stop Save ROM – nothing is written. Click a row to jump to the entry.'],
        ['p', 'Save ROM writes the texts, patches their references and the conversation links, fixes the header checksum, then reads the finished ROM back and compares it with your edits. An unedited build is byte-identical to your ROM. Save IPS writes the same result as a patch.'],
        ['avoid', 'A successful build does not prove that the story still works. Play the changed parts in an emulator.']]],
      de: ['Probleme, Speichern, Info', [
        ['p', 'Der Problem-Tab führt dieselben Prüfungen wie der Builder aus. Fehler stoppen „ROM speichern“ – es wird nichts geschrieben. Ein Klick auf eine Zeile springt zum Eintrag.'],
        ['p', '„ROM speichern“ schreibt die Texte, passt ihre Verweise und die Gesprächs-Verknüpfungen an, korrigiert die Header-Prüfsumme, liest das fertige ROM zurück und vergleicht es mit deinen Änderungen. Ein unveränderter Bau ist byte-identisch mit deinem ROM. „IPS speichern“ schreibt dasselbe Ergebnis als Patch.'],
        ['avoid', 'Ein erfolgreicher Bau beweist nicht, dass die Geschichte noch funktioniert. Die geänderten Teile in einem Emulator spielen.']]] },
  ];
  let cur = 'start';
  function render() {
    const el = $('help'), de = root.SRI.getLang() === 'de', tx = root.SRI.tx;
    el.textContent = '';
    const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const win = make('div', 'win'), hd = make('div', 'hd'), bd = make('div', 'bd'), nav = make('nav'), txt = make('div', 'txt');
    const x = make('button', '', '✕'); x.title = 'Esc'; x.onclick = () => toggle(false);
    hd.append(make('h2', '', tx('Help')), x);
    for (const s of S) {
      const a = make('a', s.id === cur ? 'on' : '', (de ? s.de : s.en)[0]);
      a.onclick = () => { cur = s.id; render(); };
      nav.appendChild(a);
      if (s.id !== cur) continue;
      txt.appendChild(make('h3', '', (de ? s.de : s.en)[0]));
      for (const [k, v] of (de ? s.de : s.en)[1]) {
        const prefix = k === 'good' ? (de ? 'Gute Praxis: ' : 'Good practice: ') : k === 'avoid' ? (de ? 'Vermeiden: ' : 'Avoid: ') : '';
        txt.appendChild(make(k === 'h' ? 'h3' : 'p', k === 'good' || k === 'avoid' ? k : '', prefix + v));
      }
    }
    bd.append(nav, txt); win.append(hd, bd); el.appendChild(win);
    el.onclick = ev => { if (ev.target === el) toggle(false); };
  }
  // toggle(on?, tab?): opens the section of the given tab
  function toggle(on, tab) {
    const el = $('help');
    on = on === undefined ? el.hidden : on;
    if (on) { const s = tab && S.find(x => x.tabs.includes(tab)); if (s) cur = s.id; render(); }
    el.hidden = !on;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('help').hidden) { toggle(false); e.stopPropagation(); } }, true);
  root.SRHelp = { toggle, render, sections: S };
})(window);
