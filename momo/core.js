/* Shared game rules, also used by the dependency-free tests. */
(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.Wiese = core;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  /*
   * How each letter sounds at the start of a German word (Anlaut), not its
   * name: "mmm" instead of "Emm". Browser voices can only spell letter names,
   * so sounds are human recordings in audio/laute/<letter>.wav (imported from
   * KDE's KLettres by tools/import-klettres.cjs; see audio/laute/QUELLE.md).
   * "say" and "example" help adults who read aloud and the file-less fallback.
   */
  const LAUTE = {
    A: { say: "aaa", example: "Apfel" },
    B: { say: "b (kurz)", example: "Ball" },
    C: { say: "k wie Clown – oder z wie Circus", example: "Clown" },
    D: { say: "d (kurz)", example: "Dose" },
    E: { say: "eee", example: "Esel" },
    F: { say: "fff", example: "Fisch" },
    G: { say: "g (kurz)", example: "Gabel" },
    H: { say: "h (gehaucht)", example: "Hase" },
    I: { say: "iii", example: "Igel" },
    J: { say: "jjj", example: "Jacke" },
    K: { say: "k (kurz)", example: "Katze" },
    L: { say: "lll", example: "Löwe" },
    M: { say: "mmm", example: "Maus" },
    N: { say: "nnn", example: "Nase" },
    O: { say: "ooo", example: "Oma" },
    P: { say: "p (kurz)", example: "Pilz" },
    Q: { say: "kw", example: "Qualle" },
    R: { say: "rrr", example: "Rose" },
    S: { say: "sss (summend)", example: "Sonne" },
    T: { say: "t (kurz)", example: "Tiger" },
    U: { say: "uuu", example: "Ufo" },
    V: { say: "fff wie Vogel – oder w wie Vase", example: "Vogel" },
    W: { say: "www", example: "Wal" },
    X: { say: "ks", example: "Xylofon" },
    Y: { say: "üüü wie Typ – oder j wie Yak", example: "Yak" },
    Z: { say: "ts", example: "Zebra" },
  };
  // Never asked as a sound: several sounds (C, V, Y) or letter combinations
  // (Q = kw, X = ks); the recordings of these say the letter name.
  const AMBIGUOUS_LAUTE = "CQVXY";
  // Pressing a letter that can make the same sound also counts as right.
  const SAME_SOUND = { F: "V", W: "V", K: "C", Z: "C", J: "Y" };
  const ROUND_GOAL = 3;
  const ROUND_MAX_TASKS = 6;

  /*
   * School grades. The grade is only the entry point: every game says from
   * which level on its tasks belong to a grade (grade → first level of that
   * grade). A child starts at the levels of its grade, then progression moves
   * freely up into higher grades and back down below the start. Statistics
   * record the grade of every task, so adults see how far the child is.
   * A game appears from its first grade on. A grade without games is listed
   * for adults but cannot be chosen yet; games naming it make it available.
   * Vorschule (preschool) is the grade before grade 1. Its id is -1, because
   * 0 means "not chosen yet". Preschool children cannot read: app.js reads
   * everything aloud for them, whatever the speech settings say.
   */
  const PRESCHOOL = -1;
  const GRADES = [
    { id: PRESCHOOL, title: "Vorschule", short: "Vorschule", icon: "🧸" },
    { id: 1, title: "1. Klasse", short: "Kl. 1" },
    { id: 2, title: "2. Klasse", short: "Kl. 2" },
    { id: 3, title: "3. Klasse", short: "Kl. 3" },
    { id: 4, title: "4. Klasse", short: "Kl. 4" },
  ];
  // Short grade name for level lists ("Kl. 2", "Vorschule").
  const gradeShort = (id) => GRADES.find((x) => x.id === id)?.short || `Kl. ${id}`;
  const ACTIVITIES = [
    { id: "rhyme", icon: "🎵", title: "Reime finden", color: "rose", grades: { [PRESCHOOL]: 0, 1: 3 } },
    { id: "clap", icon: "👏", title: "Klatsch mit!", color: "peach", grades: { [PRESCHOOL]: 0 } },
    { id: "tapcount", icon: "👆", title: "Zähl mit Momo", color: "mint", grades: { [PRESCHOOL]: 0 } },
    { id: "glance", icon: "🎲", title: "Auf einen Blick", color: "sky", grades: { [PRESCHOOL]: 0 } },
    { id: "where", icon: "🧭", title: "Wo ist Momo?", color: "lavender", grades: { [PRESCHOOL]: 0 } },
    { id: "digits", icon: "🚀", title: "Zahlen bis 10", color: "rose", grades: { [PRESCHOOL]: 0 } },
    { id: "addup", icon: "➕", title: "Dazu und weg", color: "yellow", grades: { [PRESCHOOL]: 0 } },
    { id: "tenbox", icon: "🥚", title: "Zehner-Karton", color: "peach", grades: { [PRESCHOOL]: 0 } },
    { id: "pattern", icon: "🌈", title: "Was kommt dann?", color: "mint", grades: { [PRESCHOOL]: 0 } },
    { id: "oddone", icon: "🤔", title: "Was passt nicht?", color: "rose", grades: { [PRESCHOOL]: 0 } },
    { id: "shadow", icon: "👤", title: "Schatten-Rätsel", color: "lavender", grades: { [PRESCHOOL]: 0 } },
    { id: "quiz", icon: "🌍", title: "Was weißt du?", color: "yellow", grades: { [PRESCHOOL]: 0 } },
    { id: "story", icon: "🐛", title: "Der Reihe nach", color: "sky", grades: { [PRESCHOOL]: 0 } },
    { id: "type", icon: "⌨️", title: "Hören & tippen", color: "peach", grades: { 1: 0, 2: 4 } },
    { id: "initial", icon: "🦊", title: "Anlaut-Detektiv", color: "mint", grades: { 1: 0, 2: 4 } },
    { id: "blend", icon: "🪄", title: "Laute-Zauber", color: "rose", grades: { 1: 0, 2: 3 } },
    { id: "merk", icon: "🧠", title: "Merkwörter", color: "yellow", grades: { 2: 0 } },
    { id: "missing", icon: "🧩", title: "Wer fehlt?", color: "yellow", grades: { 1: 0, 2: 4 } },
    { id: "neighbor", icon: "🐛", title: "ABC-Nachbarn", color: "sky", grades: { 1: 0, 2: 4 } },
    { id: "order", icon: "🔤", title: "ABC-Werkstatt", color: "lavender", grades: { 1: 0, 2: 4 } },
    { id: "abcwords", icon: "📚", title: "ABC-Wörter", color: "mint", grades: { 2: 0, 3: 5 } },
    { id: "memory", icon: "🎒", title: "Wörter-Rucksack", color: "rose", together: true, grades: { 1: 0, 2: 3 } },
    { id: "echo", icon: "🦜", title: "Quatschwort-Echo", color: "lavender", together: true, grades: { 1: 0, 2: 3 } },
    { id: "movement", icon: "👏", title: "Mitmach-Spiel", color: "peach", together: true, grades: { 1: 0, 2: 3 } },
    { id: "bundle", icon: "👀", title: "Zahlen-Blick", color: "sky", grades: { 1: 0, 2: 1 } },
    { id: "place", icon: "🏠", title: "Zahlenhaus", color: "mint", grades: { 2: 0, 3: 6 } },
    { id: "build", icon: "🏗️", title: "Zahlen bauen", color: "peach", grades: { 1: 0, 2: 1 } },
    { id: "line", icon: "📏", title: "Zahlenstrahl", color: "sky", grades: { 1: 0, 2: 1 } },
    { id: "chart", icon: "🟩", title: "Hundertertafel", color: "mint", grades: { 2: 0 } },
    { id: "steps", icon: "👣", title: "Weiterzählen", color: "yellow", grades: { 2: 0, 3: 7, 4: 9 } },
    { id: "compare", icon: "🐊", title: "Krokodil-Vergleich", color: "mint", grades: { 2: 0, 3: 6, 4: 8 } },
    { id: "sort", icon: "🪜", title: "Zahlen ordnen", color: "lavender", grades: { 2: 0 } },
    { id: "adjacent", icon: "🏘️", title: "Zahlen-Nachbarn", color: "peach", grades: { 2: 0, 3: 4 } },
    { id: "calc", icon: "🔟", title: "Zehner rechnen", color: "rose", grades: { 2: 0, 3: 7, 4: 10 } },
    { id: "graph", icon: "📶", title: "Säulen lesen", color: "yellow", grades: { 1: 0, 2: 4 } },
    { id: "count", icon: "✋", title: "Wie viele?", color: "peach", grades: { 1: 0, 2: 5 } },
    { id: "more", icon: "🍎", title: "Mehr oder weniger?", color: "rose", grades: { 1: 0, 2: 5 } },
    { id: "venn", icon: "⭕", title: "Mengen-Kreise", color: "lavender", grades: { 1: 0, 2: 3 } },
    { id: "cross", icon: "🌉", title: "Über den Zehner", color: "sky", grades: { 1: 0, 2: 2, 3: 5 } },
    { id: "times", icon: "🔵", title: "Malfelder", color: "lavender", grades: { 2: 0, 3: 7, 4: 10 } },
    { id: "blitz", icon: "⚡", title: "Blitzrechnen", color: "yellow", grades: { 2: 0 } },
    { id: "complete", icon: "🎯", title: "Ergänzen", color: "mint", grades: { 2: 0, 3: 6 } },
    { id: "double", icon: "🦋", title: "Doppelt und halb", color: "lavender", grades: { 2: 0, 3: 6 } },
    { id: "family", icon: "🔄", title: "Tausch und Umkehr", color: "peach", grades: { 2: 0 } },
    { id: "mix", icon: "🔀", title: "Rechen-Mix", color: "yellow", grades: { 3: 0 } },
    { id: "abacus", icon: "🧮", title: "Rechenrahmen", color: "lavender", grades: { 1: 0, 2: 2 } },
    { id: "packets", icon: "🎁", title: "Rechen-Päckchen", color: "mint", grades: { 1: 0, 2: 1 } },
    { id: "dots", icon: "✏️", title: "Punktebild", color: "peach", grades: { 1: 0, 2: 1 } },
    { id: "column", icon: "🧾", title: "Schriftlich rechnen", color: "sky", grades: { 3: 0, 4: 4 } },
    { id: "units", icon: "📏", title: "Umrechnen", color: "peach", grades: { 3: 0, 4: 4 } },
    { id: "money", icon: "🪙", title: "Geld zählen", color: "yellow", grades: { 1: 0, 2: 1 } },
    { id: "clock", icon: "🕒", title: "Uhr lesen", color: "mint", grades: { 1: 0, 2: 2 } },
    { id: "syllables", icon: "🥁", title: "Silben klatschen", color: "peach", grades: { 1: 0, 2: 4 } },
    { id: "extend", icon: "🐍", title: "Wörter verlängern", color: "mint", grades: { 2: 0 } },
    { id: "spell", icon: "🔍", title: "Schreib-Detektiv", color: "lavender", grades: { 2: 0, 3: 3, 4: 6 } },
    { id: "capital", icon: "🔠", title: "Groß oder klein?", color: "rose", grades: { 2: 0, 3: 4 } },
    { id: "ending", icon: "🐞", title: "el, en oder er?", color: "sky", grades: { 2: 0, 3: 4 } },
    { id: "fixit", icon: "🕵️", title: "Fehler-Detektiv", color: "lavender", grades: { 2: 0, 3: 3 } },
    { id: "wordtype", icon: "🏷️", title: "Wortarten", color: "sky", grades: { 2: 0, 3: 3, 4: 6 } },
    { id: "tense", icon: "⏳", title: "Zeitformen", color: "rose", grades: { 3: 0, 4: 3 } },
    { id: "article", icon: "🏷️", title: "der, die, das", color: "mint", grades: { 1: 0, 2: 2 } },
    { id: "plural", icon: "🍒", title: "Einzahl und Mehrzahl", color: "peach", grades: { 1: 0, 2: 1 } },
    { id: "opposite", icon: "⚖️", title: "Gegenteile", color: "mint", grades: { 1: 0, 2: 2 } },
    { id: "adjective", icon: "🎁", title: "Adjektive einsetzen", color: "yellow", grades: { 2: 0, 3: 5 } },
    { id: "tenfold", icon: "📦", title: "Immer zehn", color: "peach", grades: { 2: 0, 3: 2, 4: 4 } },
    { id: "placetable", icon: "🧱", title: "Stellentafel", color: "sky", grades: { 2: 0, 3: 2, 4: 5 } },
    { id: "lay", icon: "🔘", title: "Zahlen legen", color: "mint", grades: { 2: 0, 3: 2, 4: 5 } },
    { id: "enwords", icon: "🎧", title: "Hör und zeig", color: "sky", grades: { 1: 0, 2: 5 } },
    { id: "enmissing", icon: "🙈", title: "Was fehlt?", color: "rose", grades: { 1: 0, 2: 3 } },
    { id: "enpattern", icon: "🔁", title: "Muster-Reihe", color: "lavender", grades: { 1: 0, 2: 3 } },
    { id: "encolors", icon: "🎨", title: "Farben und Formen", color: "peach", grades: { 1: 0, 2: 5 } },
    { id: "ennumbers", icon: "🔢", title: "Zahlen auf Englisch", color: "yellow", grades: { 1: 0, 2: 4 } },
    { id: "ensimon", icon: "🙋", title: "Mach mit!", color: "mint", together: true, grades: { 1: 0, 2: 4 } },
    { id: "ensay", icon: "🗣️", title: "Sag es auf Englisch", color: "rose", together: true, grades: { 1: 0, 2: 4 } },
  ];
  // Menu: subject → category → game. "report" names the category for adults.
  const SUBJECTS = [
    { id: "deutsch", icon: "📖", title: "Deutsch", color: "mint" },
    { id: "mathe", icon: "🔢", title: "Mathe", color: "sky" },
    { id: "englisch", icon: "💬", title: "Englisch", color: "rose" },
    // Preschool only: hidden from grade 1 on.
    { id: "wissen", icon: "🦉", title: "Rätsel und Wissen", color: "yellow" },
  ];
  const CATEGORIES = [
    {
      id: "hearing",
      subject: "deutsch",
      icon: "👂",
      title: "Laute üben",
      report: "Laute hören",
      color: "peach",
      games: ["rhyme", "clap", "type", "initial", "blend"],
    },
    {
      id: "abc",
      subject: "deutsch",
      icon: "🔤",
      title: "ABC üben",
      report: "ABC & Reihenfolge",
      color: "lavender",
      games: ["missing", "neighbor", "order", "abcwords"],
    },
    {
      id: "spelling",
      subject: "deutsch",
      icon: "✏️",
      title: "Richtig schreiben",
      report: "Rechtschreiben",
      color: "yellow",
      games: ["syllables", "extend", "merk", "spell", "capital", "ending", "fixit"],
    },
    {
      id: "grammar",
      subject: "deutsch",
      icon: "🧩",
      title: "Wörter und Sätze",
      report: "Wortarten & Zeitformen",
      color: "sky",
      games: ["article", "plural", "opposite", "wordtype", "adjective", "tense"],
    },
    {
      id: "memory",
      subject: "deutsch",
      icon: "👥",
      title: "Zu zweit",
      report: "Merken & Nachsprechen",
      color: "rose",
      games: ["memory", "echo", "movement"],
    },
    {
      id: "sets",
      subject: "mathe",
      icon: "🧺",
      title: "Mengen",
      report: "Mengen & Zählen",
      color: "peach",
      games: ["tapcount", "glance", "digits", "count", "more", "venn"],
    },
    {
      id: "position",
      subject: "mathe",
      icon: "🧭",
      title: "Oben und unten",
      report: "Raum-Lage",
      color: "lavender",
      games: ["where"],
    },
    {
      id: "tens",
      subject: "mathe",
      icon: "🧮",
      title: "Zehner und Einer",
      report: "Zehner & Einer",
      color: "sky",
      games: ["tenbox", "bundle", "place", "build", "abacus"],
    },
    {
      id: "space",
      subject: "mathe",
      icon: "🔎",
      title: "Zahlen finden",
      report: "Zahlenstrahl & Hundertertafel",
      color: "mint",
      games: ["line", "chart", "steps"],
    },
    {
      id: "compare",
      subject: "mathe",
      icon: "⚖️",
      title: "Vergleichen",
      report: "Vergleichen & Ordnen",
      color: "lavender",
      games: ["compare", "sort", "adjacent"],
    },
    {
      id: "big",
      subject: "mathe",
      icon: "🐘",
      title: "Große Zahlen",
      report: "Stellenwerte bis zur Million",
      color: "peach",
      games: ["tenfold", "placetable", "lay"],
    },
    {
      id: "mental",
      subject: "mathe",
      icon: "💡",
      title: "Kopfrechnen",
      report: "Kopfrechnen bis 20",
      color: "mint",
      games: ["blitz", "complete", "double", "family"],
    },
    {
      id: "calc",
      subject: "mathe",
      icon: "➕",
      title: "Rechnen",
      report: "Rechnen",
      color: "rose",
      games: ["addup", "calc", "cross", "packets", "dots", "mix", "column"],
    },
    {
      id: "times",
      subject: "mathe",
      icon: "✖️",
      title: "Einmaleins",
      report: "Einmaleins & Teilen",
      color: "lavender",
      games: ["times"],
    },
    {
      id: "measure",
      subject: "mathe",
      icon: "📏",
      title: "Messen",
      report: "Größen umrechnen",
      color: "peach",
      games: ["units"],
    },
    {
      id: "sizes",
      subject: "mathe",
      icon: "👛",
      title: "Geld und Uhr",
      report: "Größen: Geld & Uhrzeit",
      color: "yellow",
      games: ["money", "clock"],
    },
    {
      id: "charts",
      subject: "mathe",
      icon: "📊",
      title: "Diagramme",
      report: "Diagramme lesen",
      color: "yellow",
      games: ["graph"],
    },
    {
      id: "enlisten",
      subject: "englisch",
      icon: "🎧",
      title: "Hören und zeigen",
      report: "Englisch: Wörter hören",
      color: "sky",
      games: ["enwords", "enmissing", "enpattern"],
    },
    {
      id: "encolors",
      subject: "englisch",
      icon: "🎨",
      title: "Farben und Zahlen",
      report: "Englisch: Farben, Formen, Zahlen",
      color: "peach",
      games: ["encolors", "ennumbers"],
    },
    {
      id: "entogether",
      subject: "englisch",
      icon: "👥",
      title: "Zu zweit",
      report: "Englisch: Sprechen & Mitmachen",
      color: "rose",
      games: ["ensimon", "ensay"],
    },
    {
      id: "logic",
      subject: "wissen",
      icon: "🧩",
      title: "Rätsel",
      report: "Logik & Muster",
      color: "mint",
      games: ["pattern", "oddone", "shadow"],
    },
    {
      id: "knowledge",
      subject: "wissen",
      icon: "🌍",
      title: "Wissen",
      report: "Wissen & Reihenfolge",
      color: "yellow",
      games: ["quiz", "story"],
    },
  ];
  const MATH_GAMES = CATEGORIES.filter((x) => x.subject === "mathe").flatMap(
    (x) => x.games,
  );
  const ENGLISH_GAMES = CATEGORIES.filter((x) => x.subject === "englisch").flatMap(
    (x) => x.games,
  );
  function categoryOf(mode) {
    return CATEGORIES.find((category) => category.games.includes(mode)) || null;
  }
  // [grade, first level] pairs of a game, lowest grade first.
  function gradeSteps(mode) {
    const activity = ACTIVITIES.find((x) => x.id === mode);
    return Object.entries(activity?.grades || {})
      .map(([grade, from]) => [Number(grade), from])
      .sort((a, b) => a[0] - b[0]);
  }
  // The grade a level of a game belongs to.
  function levelGrade(mode, level) {
    const steps = gradeSteps(mode);
    let grade = steps[0]?.[0] || 0;
    for (const [id, from] of steps) if (level >= from) grade = id;
    return grade;
  }
  // Where a child of this grade starts: the first level of the highest grade
  // the game has up to the chosen one.
  function gradeStart(mode, grade) {
    let start = 0;
    for (const [id, from] of gradeSteps(mode)) if (id <= grade) start = from;
    return Math.min(start, LEVELS[mode].length - 1);
  }
  const firstGrade = (mode) => gradeSteps(mode)[0]?.[0] || 0;
  const lastGrade = (mode) => gradeSteps(mode).at(-1)?.[0] || 0;
  const subjectOf = (mode) => categoryOf(mode)?.subject;
  /*
   * A game belongs to the grades from its lowest to its highest one; above
   * that it is too easy and hidden. Only a subject without any game of the
   * grade (English from grade 3: beginners) keeps its games of lower grades.
   * Grade 0 means "not chosen yet": every game.
   */
  function inGrade(mode, grade) {
    const first = firstGrade(mode);
    if (!(first !== 0 && (!grade || first <= grade))) return false;
    if (!grade || lastGrade(mode) >= grade) return true;
    // Preschool games never stay for school children.
    if (lastGrade(mode) < 1) return false;
    return !ACTIVITIES.some(
      (x) => subjectOf(x.id) === subjectOf(mode) && firstGrade(x.id) <= grade && lastGrade(x.id) >= grade,
    );
  }
  // Highest level a game has reached: the stored record or the level now.
  const reachedLevel = (state, mode) =>
    Math.max(state.reached?.[mode] || 0, state.levels?.[mode] || 0);
  /*
   * A game of a higher grade opens early once the child has played through
   * all tasks of its own grade in a related game, i.e. reached the levels of
   * that higher grade there. Related: the games of the same category with
   * levels of that grade; if the category has none, those of the subject.
   * Returns the games that opened it (empty = still closed).
   */
  function unlockedBy(state, mode) {
    const grade = firstGrade(mode);
    const category = categoryOf(mode);
    if (!category) return [];
    const lower = (ids) =>
      ids.filter(
        (id) =>
          id !== mode &&
          firstGrade(id) < grade &&
          gradeSteps(id).some(([id2]) => id2 === grade),
      );
    let related = lower(category.games);
    if (!related.length)
      related = lower(
        CATEGORIES.filter((x) => x.subject === category.subject).flatMap((x) => x.games),
      );
    return related.filter((id) => reachedLevel(state, id) >= gradeStart(id, grade));
  }
  // Shown in the menu: games of the grade, plus games opened early by progress.
  // Preschool children only get preschool games: school games need reading,
  // so adults move them on by choosing grade 1.
  function isOpen(mode, grade, state = null) {
    if (inGrade(mode, grade)) return true;
    // Opening early is only for games of a higher grade, never for easy ones.
    return Boolean(state && grade > 0 && firstGrade(mode) > grade && unlockedBy(state, mode).length);
  }
  function openGames(state) {
    return ACTIVITIES.filter((x) => isOpen(x.id, state.settings.grade, state)).map((x) => x.id);
  }
  const availableGrades = () =>
    GRADES.filter((grade) => ACTIVITIES.some((x) => grade.id in x.grades));
  // Categories of a subject with only the open games; empty ones dropped.
  // Without a state only the games of the grade count (grade cards).
  // Games added together with the "Neu" mark: new for every older save.
  const MARKED_NEW = ["abcwords", "capital", "ending"];
  function categoriesFor(subject, grade, state = null) {
    return CATEGORIES.filter((x) => x.subject === subject)
      .map((x) => ({ ...x, games: x.games.filter((id) => isOpen(id, grade, state)) }))
      .filter((x) => x.games.length);
  }
  function subjectsFor(grade, state = null) {
    return SUBJECTS.filter((subject) => categoriesFor(subject.id, grade, state).length);
  }

  // English topics (words in EN_WORDS below), needed by the levels.
  const EN_TOPICS = {
    animals: "Tiere",
    school: "Schulsachen",
    toys: "Spielzeug",
    food: "Essen",
    body: "Körper",
    clothes: "Kleidung",
    family: "Familie",
    nature: "Draußen",
  };
  const EN_ALL = Object.keys(EN_TOPICS);
  // Every game gets gradually harder. Each first-try success climbs one step.
  // Merkwort rules, with the plain words (written as they sound) as contrast.
  const MERK_ALL = ["qu", "vf", "vw", "x", "c", "cz", "yi", "yu", "yj", "plainf", "plainw", "plaink", "plaini"];
  const LEVELS = {
    // Bundling: ten of a place make one of the next (index into PLACES).
    tenfold: [
      { ask: ["bundle"], from: 0, to: 2, choices: 3, label: "10 Einer, 10 Zehner bündeln" },
      { ask: ["count"], from: 0, to: 2, span: 2, choices: 3, label: "Wie viele Einer hat ein Hunderter?" },
      { ask: ["bundle", "name"], from: 1, to: 3, choices: 3, label: "10 Hunderter sind 1 Tausender" },
      { ask: ["count"], from: 0, to: 3, span: 3, choices: 4, label: "Wie viele Einer hat ein Tausender?" },
      { ask: ["bundle", "name"], from: 2, to: 5, choices: 4, label: "Zehntausender, Hunderttausender" },
      { ask: ["bundle", "name"], from: 3, to: 6, choices: 4, label: "bis zur Million" },
      { ask: ["count"], from: 2, to: 6, span: 3, choices: 4, label: "Wie viele Tausender hat eine Million?" },
      { ask: ["bundle", "name", "count"], from: 0, to: 6, span: 6, choices: 4, label: "alles gemischt" },
    ],
    // Laying dots in the chart; ten in a column are bundled automatically.
    lay: [
      { ask: ["lay"], places: 3, min: 11, max: 100, label: "bis 100 legen" },
      { ask: ["change"], places: 3, max: 100, change: [1, -1, 10, -10], label: "1 oder 10 mehr, auch bündeln" },
      { ask: ["lay"], places: 3, digits: [3], zeros: true, label: "bis 1000 legen, mit Nullen" },
      { ask: ["change"], places: 4, max: 1000, change: [1, -1, 10, -10, 100, -100], label: "100 mehr oder weniger, bündeln" },
      { ask: ["lay"], places: 3, digits: [3], zeros: true, hidden: true, label: "Zahl nur hören, bis 1000" },
      { ask: ["lay"], places: 5, digits: [4, 5], zeros: true, label: "bis 100 000 legen" },
      {
        ask: ["change"],
        places: 7,
        max: 1000000,
        change: [1, -1, 1000, -1000, 10000, -10000, 100000],
        label: "große Schritte, auch bündeln",
      },
      { ask: ["lay"], places: 7, digits: [5, 6], zeros: true, hidden: true, label: "Zahl nur hören, bis zur Million" },
    ],
    // Place-value chart: "places" columns, numbers with "digits" digits.
    placetable: [
      { ask: ["read"], places: 3, min: 11, max: 100, choices: 3, label: "Stellentafel bis 100" },
      { ask: ["digit"], places: 3, min: 11, max: 100, choices: 3, label: "Zehner und Einer ablesen" },
      { ask: ["read"], places: 3, digits: [3], choices: 3, label: "Hunderter: bis 1000" },
      { ask: ["read", "compose"], places: 3, digits: [3], zeros: true, choices: 4, label: "mit Nullen: 405, 730" },
      { ask: ["digit", "split"], places: 3, digits: [3], zeros: true, choices: 4, label: "zerlegen: 405 = 400 + 5" },
      { ask: ["read", "compose"], places: 5, digits: [4, 5], zeros: true, choices: 4, label: "Tausender: bis 100 000" },
      { ask: ["read", "compose"], places: 7, digits: [5, 6], zeros: true, choices: 4, label: "bis zur Million" },
      { ask: ["digit", "split"], places: 7, digits: [4, 5, 6], zeros: true, choices: 4, label: "große Zahlen zerlegen" },
    ],
    type: [
      { range: "ABCDEFGH", keys: 5, label: "A–H, 5 Tasten" },
      { range: "ABCDEFGH", keys: 7, label: "A–H, alle Tasten" },
      { range: "IJKLMNOP", keys: 6, label: "I–P, 6 Tasten" },
      { range: "QRSTUVWXYZ", keys: 6, label: "Q–Z, 6 Tasten" },
      { range: ALPHABET, keys: 8, label: "ganzes ABC, 8 Tasten" },
      { range: ALPHABET, keys: 12, label: "ganzes ABC, 12 Tasten" },
      { range: ALPHABET, keys: 18, label: "ganzes ABC, 18 Tasten" },
      { range: ALPHABET, keys: 26, label: "ganzes ABC, alle Tasten" },
      {
        range: ALPHABET,
        keys: 26,
        lower: true,
        label: "kleine Buchstaben, alle Tasten",
      },
      {
        range: "BPDTGKMNFWLR",
        keys: 26,
        label: "ähnliche Laute (B/P, D/T, G/K …)",
      },
    ],
    order: [
      { count: 3, range: "ABCDEFGHIJKLM", label: "3 Buchstaben, A–M" },
      { count: 4, range: "ABCDEFGHIJKLM", label: "4 Buchstaben, A–M" },
      { count: 4, range: ALPHABET, label: "4 Buchstaben, ganzes ABC" },
      { count: 5, range: ALPHABET, label: "5 Buchstaben" },
      { count: 3, gaps: true, range: ALPHABET, label: "3 mit Lücken" },
      { count: 4, gaps: true, range: ALPHABET, label: "4 mit Lücken" },
      { count: 3, reverse: true, range: ALPHABET, label: "3 rückwärts" },
      { count: 4, reverse: true, range: ALPHABET, label: "4 rückwärts" },
      { count: 5, gaps: true, range: ALPHABET, label: "5 mit Lücken" },
    ],
    // Word cards in ABC order; "prefix" letters are the same, the next decides.
    abcwords: [
      { count: 3, picture: true, label: "3 Wörter mit Bild" },
      { count: 4, picture: true, label: "4 Wörter mit Bild" },
      { count: 4, picture: false, label: "4 Wörter ohne Bild" },
      { count: 3, prefix: 1, picture: true, label: "gleicher Anfang: der 2. Buchstabe zählt" },
      { count: 5, picture: false, label: "5 Wörter" },
      { count: 4, prefix: 1, picture: false, label: "4 Wörter mit gleichem Anfang" },
      { count: 5, pair: true, picture: false, label: "gemischt: 1. und 2. Buchstabe" },
      { count: 3, prefix: 2, picture: false, label: "der 3. Buchstabe zählt" },
      { count: 5, pair: true, prefix: 2, picture: false, label: "gemischt: bis zum 3. Buchstaben" },
    ],
    neighbor: [
      { dir: "after", range: "ABCDEFGHIJKLM", choices: 3, label: "danach, A–M" },
      { dir: "after", range: ALPHABET, choices: 3, label: "danach, ganzes ABC" },
      { dir: "before", range: "ABCDEFGHIJKLM", choices: 3, label: "davor, A–M" },
      { dir: "before", range: ALPHABET, choices: 3, label: "davor, ganzes ABC" },
      { dir: "mixed", range: ALPHABET, choices: 3, label: "davor oder danach" },
      { dir: "mixed", range: ALPHABET, choices: 4, label: "gemischt, 4 Karten" },
      { dir: "between", range: ALPHABET, choices: 4, label: "dazwischen" },
      { dir: "any", range: ALPHABET, choices: 5, label: "alles, 5 Karten" },
    ],
    missing: [
      { length: 4, gaps: 1, choices: 3, label: "4er-Reihe, 1 Lücke" },
      { length: 5, gaps: 1, choices: 3, label: "5er-Reihe, 1 Lücke" },
      { length: 6, gaps: 1, choices: 4, label: "6er-Reihe, 1 Lücke" },
      { length: 5, gaps: 2, choices: 4, label: "5er-Reihe, 2 Lücken" },
      { length: 6, gaps: 2, choices: 4, label: "6er-Reihe, 2 Lücken" },
      { length: 7, gaps: 2, choices: 5, label: "7er-Reihe, 2 Lücken" },
      { length: 7, gaps: 3, choices: 5, label: "7er-Reihe, 3 Lücken" },
      { length: 8, gaps: 3, choices: 6, label: "8er-Reihe, 3 Lücken" },
    ],
    initial: [
      { choices: 3, picture: true, far: true, label: "3 Karten mit Bild" },
      { choices: 3, picture: true, label: "3 Karten mit Bild, gemischt" },
      { choices: 4, picture: true, label: "4 Karten mit Bild" },
      { reverse: true, choices: 3, label: "Laut hören, Bild wählen" },
      { choices: 3, picture: false, label: "3 Karten ohne Bild" },
      {
        choices: 4,
        picture: true,
        confusable: true,
        label: "4 Karten, ähnliche Laute",
      },
      {
        reverse: true,
        choices: 4,
        confusable: true,
        label: "Laut hören, 4 Bilder, ähnliche Laute",
      },
      { choices: 4, picture: false, label: "4 Karten ohne Bild" },
      {
        choices: 4,
        picture: false,
        confusable: true,
        label: "ohne Bild, ähnliche Laute",
      },
    ],
    // Shorter pauses between the sounds make blending easier.
    blend: [
      { min: 3, max: 3, choices: 3, gap: 250, label: "3 Laute, 3 Bilder" },
      { min: 3, max: 4, choices: 3, gap: 300, label: "3–4 Laute" },
      {
        min: 4,
        max: 4,
        choices: 3,
        similar: true,
        gap: 350,
        label: "4 Laute, ähnliche Wörter",
      },
      { min: 4, max: 5, choices: 4, gap: 400, label: "4–5 Laute, 4 Bilder" },
      {
        min: 5,
        max: 6,
        choices: 4,
        similar: true,
        gap: 450,
        label: "5–6 Laute, ähnliche Wörter",
      },
      {
        min: 3,
        max: 4,
        choices: 3,
        written: true,
        gap: 400,
        label: "Wörter lesen statt Bilder",
      },
      {
        min: 4,
        max: 6,
        choices: 4,
        written: true,
        similar: true,
        gap: 450,
        label: "lesen, ähnliche Wörter",
      },
    ],
    // Special letters are learned through whole words (Merkwörter).
    merk: [
      { rules: ["qu"], label: "Qu: Qualle, quaken" },
      { rules: ["vf"], label: "V klingt wie F: Vogel, Vater" },
      { rules: ["x"], label: "x klingt wie ks: Taxi, Hexe" },
      { rules: ["c"], label: "C klingt wie K: Clown, Cola" },
      { rules: ["yi"], label: "y am Ende: Baby, Pony" },
      // From here on words that are written as they sound are mixed in
      // (Fisch, Katze, Kiwi), so the special letter is not always right.
      { rules: ["vf", "vw", "plainf", "plainw"], label: "V wie F oder W: Vogel, Vase – oder Fisch, Wolke" },
      { rules: ["c", "cz", "yi", "yu", "yj", "plaink", "plaini"], label: "C und Y gemischt – oder Katze, Kiwi" },
      { rules: MERK_ALL, label: "alle Merkwörter" },
      {
        rules: MERK_ALL,
        picture: false,
        label: "alle Merkwörter, ohne Bild",
      },
    ],
    memory: [
      { length: 2, label: "2 Wörter" },
      { length: 3, label: "3 Wörter" },
      { length: 2, reverse: true, label: "2 Wörter rückwärts" },
      { length: 4, label: "4 Wörter" },
      { length: 3, reverse: true, label: "3 Wörter rückwärts" },
      { length: 5, label: "5 Wörter" },
      { length: 4, reverse: true, label: "4 Wörter rückwärts" },
    ],
    echo: [
      { syllables: 2, label: "2 Silben" },
      { syllables: 3, label: "3 Silben" },
      { syllables: 2, clusters: true, label: "2 Silben, schwierige Laute" },
      { syllables: 4, label: "4 Silben" },
      { syllables: 3, clusters: true, label: "3 Silben, schwierige Laute" },
      { syllables: 5, label: "5 Silben" },
      { syllables: 2, words: 2, clusters: true, label: "2 Quatschwörter" },
    ],
    movement: [
      { length: 2, label: "2 Bewegungen" },
      { length: 3, label: "3 Bewegungen" },
      { length: 4, label: "4 Bewegungen" },
      { length: 3, reverse: true, label: "3 Bewegungen rückwärts" },
      { length: 5, label: "5 Bewegungen" },
      { length: 4, reverse: true, label: "4 Bewegungen rückwärts" },
    ],
    // Base-ten blocks (rods of ten, single cubes) → pick the number.
    bundle: [
      { min: 11, max: 20, choices: 3, label: "bis 20, 3 Karten" },
      { min: 20, max: 50, choices: 3, label: "bis 50" },
      { min: 10, max: 99, choices: 3, label: "bis 99" },
      { min: 10, max: 99, choices: 4, swap: true, label: "bis 99, mit Zahlendreher" },
      {
        min: 10,
        max: 99,
        choices: 4,
        swap: true,
        mixed: true,
        label: "Einer manchmal vor den Zehnern",
      },
      {
        min: 10,
        max: 100,
        choices: 4,
        swap: true,
        mixed: true,
        round: true,
        label: "auch volle Zehner und 100",
      },
    ],
    // Place value: digits ↔ tens and ones.
    place: [
      { ask: ["tens"], min: 11, max: 50, choices: 3, label: "Zehner finden, bis 50" },
      { ask: ["ones"], min: 11, max: 50, choices: 3, label: "Einer finden, bis 50" },
      { ask: ["tens", "ones"], min: 11, max: 99, choices: 4, label: "Zehner oder Einer, bis 99" },
      { ask: ["compose"], min: 11, max: 99, choices: 3, label: "Zehner und Einer → Zahl" },
      { ask: ["swapped"], min: 11, max: 99, choices: 4, label: "erst die Einer, dann die Zehner" },
      {
        ask: ["tens", "ones", "compose", "swapped"],
        min: 10,
        max: 99,
        choices: 4,
        label: "alles gemischt",
      },
      { ask: ["bundle"], choices: 4, label: "mehr als 9 Einer bündeln" },
      { ask: ["split"], min: 11, max: 99, choices: 4, label: "zerlegen: 47 = 40 + 7" },
      {
        ask: ["tens", "ones", "compose", "swapped", "bundle", "split"],
        min: 10,
        max: 99,
        choices: 4,
        label: "alles gemischt, auch zerlegen",
      },
    ],
    // Lay a number with rods and cubes in the place-value house.
    build: [
      { min: 11, max: 20, label: "bis 20 legen" },
      { min: 20, max: 50, label: "bis 50 legen" },
      { min: 10, max: 99, label: "bis 99 legen" },
      { min: 10, max: 99, hidden: true, label: "Zahl nur hören" },
      { change: [10, -10], label: "10 mehr oder 10 weniger" },
      { change: [1, -1], label: "1 mehr oder 1 weniger" },
      { change: [1, -1, 10, -10], hidden: true, label: "gemischt, Zahl nicht sichtbar" },
    ],
    // A balloon on a number line: which number is it?
    line: [
      { span: 20, labels: 10, at: "any", from: 0, choices: 3, label: "0 bis 20" },
      { span: 100, labels: 50, at: "tens", choices: 3, label: "0 bis 100, volle Zehner" },
      { span: 100, labels: 10, at: "fives", choices: 3, label: "0 bis 100, Fünfer" },
      { span: 20, labels: 10, at: "any", choices: 3, label: "Ausschnitt, 20 Zahlen" },
      { span: 20, labels: 20, at: "any", choices: 4, label: "nur Anfang und Ende beschriftet" },
      { span: 30, labels: 30, at: "any", choices: 4, label: "30 Zahlen, nur Anfang und Ende" },
      { span: 50, labels: 10, at: "any", choices: 4, label: "50 Zahlen" },
    ],
    // Pieces of the hundred chart: right is 1 more, down is 10 more.
    chart: [
      { shape: "row", max: 50, choices: 3, label: "Reihe: 1 mehr, 1 weniger" },
      { shape: "column", choices: 3, label: "Spalte: 10 mehr, 10 weniger" },
      { shape: "cross", choices: 3, label: "Kreuz um eine Zahl" },
      { shape: "window", choices: 4, label: "3×3-Ausschnitt" },
      { shape: "corner", choices: 4, label: "Ecken: schräg daneben" },
      { shape: "sparse", choices: 4, label: "nur eine Zahl gegeben" },
    ],
    // Counting on and back in steps.
    steps: [
      { steps: [1], length: 4, choices: 3, label: "immer 1 weiter" },
      { steps: [-1], length: 4, choices: 3, label: "immer 1 zurück" },
      { steps: [10, -10], length: 4, choices: 3, label: "10er-Schritte" },
      { steps: [2], length: 4, choices: 3, label: "2er-Schritte" },
      { steps: [5, -5], length: 4, choices: 4, label: "5er-Schritte" },
      { steps: [1, -1, 2, -2, 10], length: 5, gap: true, choices: 4, label: "Lücke in der Reihe" },
      { steps: [2, -2, 3, 5, -5, 10, -10], length: 5, gap: true, choices: 4, label: "alles gemischt" },
      { steps: [100, -100], length: 5, max: 1000, align: 10, choices: 3, label: "100er-Schritte bis 1000" },
      { steps: [20, -20, 25, 50, -50], length: 5, max: 1000, align: 5, gap: true, choices: 4, label: "20er, 25er, 50er bis 1000" },
      { steps: [1000, -1000, 500], length: 5, max: 10000, align: 100, choices: 4, label: "1000er-Schritte bis 10 000" },
      {
        steps: [250, -250, 10000, -10000, 100000],
        length: 5,
        max: 1000000,
        align: 1000,
        gap: true,
        choices: 4,
        label: "große Schritte bis zur Million",
      },
    ],
    // The crocodile always eats the bigger number: <, > (and =).
    compare: [
      { kind: "far", choices: 2, label: "ganz verschiedene Zehner" },
      { kind: "near", choices: 2, label: "Zehner direkt nebeneinander" },
      { kind: "sameTens", choices: 2, label: "gleiche Zehner" },
      { kind: "swapped", choices: 2, label: "Zahlendreher: 62 und 26" },
      { kind: "mixed", equal: true, choices: 3, label: "gemischt, auch =" },
      { kind: "sum", equal: true, choices: 3, label: "30 + 5 mit einer Zahl vergleichen" },
      // Bigger numbers: more places means bigger, else compare from the front.
      { kind: "big", digits: [3], choices: 2, label: "bis 1000: Hunderter vergleichen" },
      { kind: "bigMixed", digits: [3], equal: true, choices: 3, label: "bis 1000, Zahlendreher, auch =" },
      { kind: "bigMixed", digits: [4, 5], choices: 2, label: "bis 100 000, auch verschieden lang" },
      { kind: "bigMixed", digits: [5, 6], equal: true, choices: 3, label: "bis zur Million" },
    ],
    // Tap the numbers in order.
    sort: [
      { count: 3, far: true, label: "3 Zahlen" },
      { count: 4, label: "4 Zahlen" },
      { count: 4, sameTens: true, label: "4 Zahlen, manche mit gleichen Zehnern" },
      { count: 5, label: "5 Zahlen" },
      { count: 4, swap: true, label: "mit Zahlendreher (46, 64)" },
      { count: 4, reverse: true, label: "von der größten zur kleinsten" },
      { count: 6, swap: true, sameTens: true, label: "6 Zahlen" },
    ],
    // Predecessor, successor and the neighbouring tens.
    adjacent: [
      { ask: ["after"], max: 50, choices: 3, label: "danach (Nachfolger), bis 50" },
      { ask: ["before"], max: 50, choices: 3, label: "davor (Vorgänger), bis 50" },
      { ask: ["after", "before"], cross: true, choices: 3, label: "über den Zehner: 39, 40" },
      { ask: ["between"], choices: 4, label: "dazwischen" },
      { ask: ["tenBelow"], choices: 3, label: "Nachbarzehner davor" },
      { ask: ["tenAbove"], choices: 3, label: "Nachbarzehner danach" },
      {
        ask: ["tenBelow", "tenAbove", "after", "before"],
        cross: true,
        choices: 4,
        label: "alles gemischt",
      },
    ],
    // Adding and subtracting tens, and on to the next full ten.
    calc: [
      { ops: ["T+T"], choices: 3, label: "Zehner plus Zehner: 50 + 30" },
      { ops: ["T-T"], choices: 3, label: "Zehner minus Zehner: 70 − 20" },
      { ops: ["N+T"], choices: 3, label: "Zahl plus Zehner: 52 + 30" },
      { ops: ["N-T"], choices: 3, label: "Zahl minus Zehner: 76 − 20" },
      { ops: ["fillUp"], choices: 4, label: "bis zum Nachbarzehner: 32 + _ = 40" },
      { ops: ["fillDown"], choices: 4, label: "zurück zum Nachbarzehner: 33 − _ = 30" },
      {
        ops: ["T+T", "T-T", "N+T", "N-T", "fillUp", "fillDown"],
        choices: 4,
        label: "alles gemischt",
      },
      // The same steps with hundreds (grade 3), thousands and more (grade 4).
      { ops: ["T+T", "T-T"], unit: 100, choices: 3, label: "Hunderter: 300 + 400, 700 − 200" },
      { ops: ["N+T", "N-T"], unit: 100, choices: 4, label: "Zahl und Hunderter: 352 + 300" },
      { ops: ["fillUp", "fillDown"], unit: 100, choices: 4, label: "bis zum Nachbarhunderter: 370 + _ = 400" },
      { ops: ["T+T", "T-T"], unit: 1000, choices: 4, label: "Tausender: 3000 + 4000" },
      { ops: ["N+T", "N-T", "fillUp", "fillDown"], unit: 1000, choices: 4, label: "Tausender, bis zum Nachbartausender" },
      { ops: ["T+T", "T-T", "N+T", "N-T"], unit: 100000, choices: 4, label: "Hunderttausender: 300 000 + 400 000" },
    ],
    // Bar charts with one box per child.
    // Grasp a quantity: ten frames, dice, tally marks, scattered things.
    // Preschool: tap every thing once (Momo counts along), then: how many?
    tapcount: [
      { min: 2, max: 4, say: true, dots: true, choices: 3, label: "bis 4, Momo zählt mit" },
      { min: 3, max: 6, say: true, dots: true, choices: 3, label: "bis 6, Momo zählt mit" },
      { min: 4, max: 8, say: true, choices: 3, label: "bis 8, Momo zählt mit" },
      { min: 3, max: 6, say: false, dots: true, choices: 3, label: "bis 6, leise mitzählen" },
      { min: 4, max: 10, say: false, choices: 3, label: "bis 10, leise mitzählen" },
      { min: 5, max: 10, say: false, choices: 4, label: "bis 10, 4 Karten" },
    ],
    // Preschool: dots shown briefly, recognised without counting one by one.
    glance: [
      { show: "dice", max: 3, flash: 3000, dots: true, choices: 3, label: "Würfel bis 3" },
      { show: "dice", max: 5, flash: 2500, dots: true, choices: 3, label: "Würfel bis 5" },
      { show: "dice", max: 6, flash: 2000, choices: 3, label: "Würfel bis 6, nur Ziffern" },
      { show: "frame", max: 5, flash: 2000, choices: 3, label: "Fünferreihe bis 5" },
      { show: "scatter", max: 5, flash: 2000, choices: 3, label: "durcheinander bis 5" },
      { show: "frame", max: 8, flash: 2500, choices: 4, label: "Fünferreihe bis 8" },
    ],
    // Preschool: where is Momo? auf, unter, neben, vor, hinter, in.
    where: [
      { preps: ["auf", "unter"], choices: 2, label: "auf oder unter" },
      { preps: ["auf", "unter", "neben"], choices: 3, label: "auf, unter, neben" },
      { preps: ["vor", "hinter"], choices: 2, label: "vor oder hinter" },
      { preps: ["auf", "unter", "neben", "vor", "hinter"], choices: 3, label: "alle außer in" },
      { preps: ["auf", "unter", "neben", "vor", "hinter", "in"], choices: 3, label: "auch in" },
      { preps: ["auf", "unter", "neben", "vor", "hinter", "in"], choices: 4, label: "alles, 4 Bilder" },
    ],
    // Preschool, logic: which picture continues (or completes) the row?
    pattern: [
      { units: ["AB"], colours: true, say: true, choices: 2, label: "zwei Farben im Wechsel" },
      { units: ["AB"], choices: 3, label: "zwei Bilder im Wechsel" },
      { units: ["AAB", "ABB"], choices: 3, label: "zwei gleiche, ein anderes" },
      { units: ["ABC"], choices: 3, label: "drei Bilder im Wechsel" },
      { units: ["AABB", "ABAC"], choices: 3, label: "längere Muster" },
      { units: ["AB", "AAB", "ABB", "ABC"], gap: true, choices: 4, label: "Lücke in der Mitte, 4 Bilder" },
    ],
    // Preschool, logic: three belong together, one does not.
    oddone: [
      { kinds: ["far"], groups: ["animals", "fruit", "vehicles"], choices: 3, label: "Tiere, Obst, Fahrzeuge, 3 Bilder" },
      { kinds: ["far"], groups: ["animals", "fruit", "vehicles", "clothes"], choices: 4, label: "auch Kleidung, 4 Bilder" },
      { kinds: ["far"], groups: ["animals", "fruit", "clothes", "music", "tools"], choices: 4, label: "auch Instrumente und Werkzeug" },
      { kinds: ["near"], choices: 4, label: "ähnliche Gruppen: Obst und Gemüse" },
      { kinds: ["feature"], choices: 4, label: "eine Eigenschaft: kann fliegen, ist rot" },
      { kinds: ["near", "feature"], choices: 4, label: "alles gemischt" },
    ],
    // Preschool, logic: shadows.
    shadow: [
      { asks: ["picture"], choices: 2, label: "Schatten, 2 Bilder" },
      { asks: ["picture"], choices: 3, label: "Schatten, 3 Bilder" },
      { asks: ["shadow"], choices: 3, label: "Bild, 3 Schatten" },
      { asks: ["shadow"], choices: 4, label: "Bild, 4 Schatten" },
      { asks: ["picture"], similar: true, choices: 3, label: "ähnliche Schatten, 3 Bilder" },
      { asks: ["picture", "shadow"], similar: true, choices: 4, label: "ähnliche Schatten, 4 Karten" },
    ],
    // Preschool, knowledge: spoken questions, pictures as answers.
    quiz: [
      { topics: ["animals"], choices: 2, label: "Tiere, 2 Bilder" },
      { topics: ["home"], choices: 3, label: "Dinge zu Hause" },
      { topics: ["nature"], choices: 3, label: "Natur und Wetter" },
      { topics: ["body"], choices: 3, label: "Körper, Gesundheit, Gefühle" },
      { topics: ["people"], choices: 3, label: "Berufe und Straßenverkehr" },
      { topics: ["animals", "home", "nature", "body", "people"], choices: 4, label: "alles gemischt, 4 Bilder" },
    ],
    // Preschool, knowledge: tap the pictures in order.
    story: [
      { kind: "size", count: 3, label: "3 Größen ordnen" },
      { kind: "size", count: 4, label: "4 Größen ordnen" },
      { kind: "story", count: 3, label: "Geschichten mit 3 Bildern" },
      { kind: "animals", count: 3, label: "3 Tiere nach der Größe" },
      { kind: "story", count: 4, label: "Geschichten mit 4 Bildern" },
      { kind: "animals", count: 4, label: "4 Tiere nach der Größe" },
    ],
    // Preschool: the digits 1 to 10.
    digits: [
      { ask: "hear", max: 5, dots: true, choices: 3, label: "Zahlen bis 5 hören, mit Punkten" },
      { ask: "hear", max: 10, twins: true, choices: 4, label: "Zahlen bis 10 hören" },
      { ask: "quantity", max: 6, choices: 3, label: "Zahl und Menge bis 6" },
      { ask: "next", max: 10, choices: 3, label: "Welche Zahl kommt danach?" },
      { ask: "gap", max: 10, choices: 4, label: "Welche Zahl fehlt?" },
      { ask: "back", max: 10, choices: 4, label: "rückwärts wie eine Rakete" },
    ],
    // Preschool: first plus and minus as little stories.
    addup: [
      { ops: ["+"], max: 5, dots: true, choices: 3, label: "Plus bis 5" },
      { ops: ["-"], max: 5, dots: true, choices: 3, label: "Minus bis 5" },
      { ops: ["+", "-"], max: 5, equation: true, choices: 3, label: "Plus und Minus bis 5 mit Rechenzeichen" },
      { ops: ["+"], min: 6, max: 10, equation: true, choices: 3, label: "Plus bis 10" },
      { ops: ["-"], min: 6, max: 10, equation: true, choices: 3, label: "Minus bis 10" },
      { ops: ["+", "-"], min: 4, max: 10, equation: true, pictures: false, choices: 4, label: "bis 10 nur mit Zahlen" },
    ],
    // Preschool: ten eggs fill a carton – how tens and ones make a number.
    tenbox: [
      { ask: "pack", min: 10, max: 12, dots: true, choices: 3, label: "Karton füllen, bis 12" },
      { ask: "pack", min: 11, max: 15, dots: true, choices: 3, label: "Karton füllen, bis 15" },
      { ask: "count", min: 11, max: 19, choices: 3, label: "ein Karton und einzelne Eier, bis 19" },
      { ask: "count", tens: [1, 5], ones: [0, 0], choices: 4, label: "nur volle Kartons: 10, 20, 30" },
      { ask: "count", tens: [2, 3], ones: [1, 9], swap: true, choices: 4, label: "bis 39, mit Zahlendrehern" },
      { ask: "find", tens: [1, 4], ones: [1, 4], swap: true, choices: 3, label: "Zahl gegeben: 12 oder 21?" },
    ],
    count: [
      { show: "frame", max: 10, choices: 3, label: "bis 10 im Zehnerfeld" },
      { show: "frame", max: 20, choices: 3, label: "bis 20 im Zwanzigerfeld" },
      { show: "dice", choices: 3, label: "zwei Würfel" },
      { show: "tally", max: 20, choices: 3, label: "Strichliste bis 20" },
      { show: "scatter", max: 15, choices: 4, label: "durcheinander bis 15" },
      { show: "tally", max: 50, choices: 4, label: "Strichliste bis 50" },
      { show: "missing", choices: 4, label: "Wie viele fehlen bis 20?" },
    ],
    // Compare two sets: more, fewer, equal – and by how many.
    more: [
      { max: 10, gap: 3, ask: ["more"], choices: 2, label: "Wo sind mehr? bis 10" },
      { max: 10, gap: 2, ask: ["fewer"], choices: 2, label: "Wo sind weniger?" },
      { max: 10, gap: 1, ask: ["more", "fewer"], equal: true, choices: 3, label: "auch gleich viele" },
      { max: 20, gap: 1, ask: ["more", "fewer"], equal: true, choices: 3, label: "bis 20" },
      {
        max: 12,
        gap: 1,
        ask: ["more", "fewer"],
        equal: true,
        trap: true,
        choices: 3,
        label: "Achtung: groß heißt nicht viel",
      },
      { max: 10, gap: 1, ask: ["diff"], choices: 4, label: "Wie viele mehr? bis 10" },
      { max: 20, gap: 1, ask: ["diff"], trap: true, choices: 4, label: "Wie viele mehr? bis 20" },
    ],
    // Sorting into rings by two properties (set diagram with an intersection).
    // Adding and subtracting across a ten, best in steps via the full ten.
    cross: [
      { ops: ["E+E"], choices: 3, label: "über die 10: 7 + 5" },
      { ops: ["E-E"], choices: 3, label: "zurück über die 10: 13 − 5" },
      { ops: ["N+E"], choices: 3, label: "über den Zehner: 38 + 5" },
      { ops: ["N-E"], choices: 3, label: "zurück über den Zehner: 52 − 7" },
      { ops: ["step+", "step-"], choices: 4, label: "in Schritten: 38 + 2 + 3" },
      { ops: ["N+N"], carry: false, choices: 4, label: "zweistellig: 34 + 25" },
      { ops: ["N+N", "N-N"], carry: true, choices: 4, label: "mit Übergang: 38 + 25, 62 − 27" },
      {
        ops: ["E+E", "E-E", "N+E", "N-E", "N+N", "N-N"],
        carry: true,
        choices: 4,
        label: "alles gemischt",
      },
    ],
    // Times tables from dot arrays: core tasks (2, 5, 10), neighbours, swaps.
    times: [
      { ask: "count", rows: [2, 5, 10], max: 5, choices: 3, label: "Punktefeld: 2er, 5er, 10er" },
      { ask: "task", rows: [2, 5, 10], max: 5, choices: 3, label: "Welche Malaufgabe passt?" },
      { ask: "result", rows: [2, 5, 10], max: 10, choices: 3, label: "Kernaufgaben: 2er, 5er, 10er" },
      { ask: "result", rows: [2, 3, 4, 5, 10], max: 10, choices: 4, label: "2er bis 5er und 10er" },
      { ask: "neighbor", rows: [2, 3, 4, 5, 10], max: 10, choices: 4, label: "Nachbaraufgaben: 6 · 5 = 5 · 5 + 5" },
      { ask: "swap", rows: [3, 4, 6, 7, 8, 9], max: 10, choices: 4, label: "Tauschaufgaben: 4 · 7 = 7 · 4" },
      { ask: "result", rows: [2, 3, 4, 5, 6, 7, 8, 9, 10], max: 10, choices: 4, label: "alle Reihen" },
      // Grade 3: dividing as the reverse of multiplying.
      { ask: "divide", rows: [2, 5, 10], max: 10, choices: 3, label: "Geteiltaufgaben: 2er, 5er, 10er" },
      { ask: "divide", rows: [2, 3, 4, 5, 6, 7, 8, 9, 10], max: 10, choices: 4, label: "geteilt, alle Reihen: 42 : 7" },
      { ask: "missing", rows: [2, 3, 4, 5, 6, 7, 8, 9, 10], max: 10, choices: 4, label: "Was fehlt? _ · 7 = 42" },
      // Grade 4: tens, splitting a factor, division with remainder.
      { ask: "tens", rows: [2, 3, 4, 5, 6, 7, 8, 9], max: 9, choices: 4, label: "Zehnereinmaleins: 3 · 40, 120 : 4" },
      { ask: "split", rows: [2, 3, 4, 5, 6, 7, 8, 9], max: 9, choices: 4, label: "zerlegen: 4 · 23 = 4 · 20 + 4 · 3" },
      { ask: "remainder", rows: [2, 3, 4, 5, 6, 7, 8, 9], max: 9, choices: 4, label: "mit Rest: 23 : 5 = 4 R 3" },
    ],
    // Mental arithmetic up to 20, one level per workbook page.
    blitz: [
      { ops: ["plus01"], choices: 3, label: "Plus mit 0, 1 und 10" },
      { ops: ["plus5", "double"], choices: 3, label: "Plus mit 5 und Verdoppeln" },
      { ops: ["plus10"], choices: 3, label: "Plusaufgaben bis 10" },
      { ops: ["plusTeen"], choices: 3, label: "Plus bis 20 ohne Zehnerübergang: 14 + 3" },
      { ops: ["plusCross"], choices: 4, label: "Plus bis 20 mit Zehnerübergang: 8 + 5" },
      { ops: ["plus10", "plusTeen", "plusCross"], choices: 4, label: "Plus bis 20 – gemischt" },
      { ops: ["minus01"], choices: 3, label: "Minus mit 1 und 0" },
      { ops: ["minus5_10"], choices: 3, label: "Minus mit 10 und 5" },
      { ops: ["minusHalf"], choices: 3, label: "Minus – Zerlegen und Halbieren: 10 − 4, 14 − 7" },
      { ops: ["minus10"], choices: 3, label: "Minusaufgaben bis 10" },
      { ops: ["minusTeen"], choices: 4, label: "Minus bis 20 ohne Zehnerübergang: 17 − 4" },
      { ops: ["minusCross"], choices: 4, label: "Minus bis 20 mit Zehnerübergang: 13 − 5" },
      { ops: ["minus10", "minusTeen", "minusCross"], choices: 4, label: "Minus bis 20 – gemischt" },
      { ops: ["plus10", "plusTeen", "minus10", "minusTeen"], choices: 4, label: "Plus und Minus ohne Zehnerübergang" },
      { ops: ["plusCross", "minusCross"], choices: 4, label: "Plus und Minus mit Zehnerübergang" },
      {
        ops: ["plus10", "plusTeen", "plusCross", "minus10", "minusTeen", "minusCross"],
        choices: 4,
        label: "Plus und Minus – gemischt A",
      },
      { ops: ["chain"], choices: 4, label: "Plus und Minus – gemischt B: drei Zahlen" },
      { ops: ["terms"], choices: 3, label: "Terme vergleichen: 7 + 5 ○ 6 + 6" },
    ],
    // Completing to 8, 9, 10 and 20.
    complete: [
      { targets: [10], choices: 3, label: "Ergänzen bis 10: 6 + _ = 10" },
      { targets: [8, 9], choices: 3, label: "bis 8 oder 9: 5 + _ = 9" },
      { targets: [8, 9, 10], choices: 4, label: "bis 8, 9 oder 10" },
      { targets: [20], from: "teen", choices: 3, label: "bis 20: 14 + _ = 20" },
      { targets: [20], from: "small", choices: 4, label: "bis 20 über die 10: 7 + _ = 20" },
      { targets: [10, 20], choices: 4, label: "bis 10 oder 20" },
      // Grade 3: up to 100, over the next full ten.
      { targets: [100], from: "tens", choices: 3, label: "Ergänzen bis 100: 70 + _ = 100" },
      { targets: [100], from: "any", choices: 4, label: "bis 100: 37 + _ = 100" },
      { targets: [50, 100], from: "any", choices: 4, label: "bis 50 oder 100" },
    ],
    // Doubling and halving; "max" is the biggest number in the task.
    double: [
      { asks: ["double"], max: 10, choices: 3, label: "Verdoppeln bis 5" },
      { asks: ["double"], max: 20, choices: 3, label: "Verdoppeln bis 10" },
      { asks: ["half"], max: 10, choices: 3, label: "Halbieren bis 10" },
      { asks: ["half"], max: 20, choices: 4, label: "Halbieren bis 20" },
      { asks: ["double", "half"], max: 20, choices: 4, label: "Verdoppeln und Halbieren" },
      { asks: ["near"], max: 20, choices: 4, label: "Fast verdoppeln: 6 + 7 = 6 + 6 + 1" },
      // Grade 3: das Doppelte und die Hälfte up to 100, tens and ones apart.
      { asks: ["double"], max: 100, carry: false, choices: 4, label: "Das Doppelte bis 100: 34 → 68" },
      { asks: ["half"], max: 100, carry: false, choices: 4, label: "Die Hälfte bis 100: 86 → 43" },
      { asks: ["double", "half"], max: 100, carry: true, choices: 4, label: "mit Übergang: 37 → 74, 70 → 35" },
    ],
    // All four operations up to 100, with gaps (Platzhalter).
    mix: [
      { ops: ["divGap"], choices: 3, label: "Geteilt mit Platzhalter: 42 : _ = 6" },
      { ops: ["times", "divide"], choices: 4, label: "Mal und Geteilt gemischt" },
      { ops: ["timesGap", "divGap"], choices: 4, label: "Mal und Geteilt mit Platzhaltern" },
      { ops: ["plusGap", "minusGap"], choices: 4, label: "Plus und Minus mit Platzhaltern: 34 + _ = 61" },
      { ops: ["plus", "minus", "times", "divide"], choices: 4, label: "Alle Rechenoperationen" },
      { ops: ["plusGap", "minusGap", "timesGap", "divGap"], choices: 4, label: "Alle Rechenoperationen mit Platzhaltern" },
    ],
    // The bead frame (Rechenrahmen): 2 rows (20) or 10 rows (100) of ten beads.
    abacus: [
      { asks: ["read"], max: 20, choices: 3, label: "Zahl ablesen bis 20" },
      { asks: ["task"], max: 20, choices: 3, label: "Aufgabe ablesen bis 20: 4 + 3" },
      { asks: ["read"], max: 100, choices: 4, label: "Zahl ablesen bis 100" },
      { asks: ["set"], max: 100, label: "Zahl einstellen" },
      { asks: ["task"], max: 100, choices: 4, label: "Aufgabe ablesen bis 100: 24 + 3" },
      { asks: ["toTen"], max: 100, choices: 4, label: "zurück und vor zum Nachbarzehner: 46 − 6, 46 + 4" },
      { asks: ["pattern"], max: 100, choices: 4, label: "Welche Zahl passt? Immer 2 zurück zum Nachbarzehner" },
      { asks: ["read", "set", "task", "toTen", "pattern"], max: 100, choices: 4, label: "alles gemischt" },
    ],
    // Packets of tasks (Päckchen): the small sister 4 + 3 helps with 34 + 3.
    packets: [
      { asks: ["sister"], ops: ["+", "-"], max: 20, choices: 3, label: "Schwesteraufgabe bis 20: 3 + 4 → 13 + 4" },
      { asks: ["sister"], ops: ["+"], choices: 3, label: "kleine Schwester: 4 + 3 = 7 → 34 + 3" },
      { asks: ["sister"], ops: ["-"], choices: 3, label: "kleine Schwester minus: 7 − 5 = 2 → 37 − 5" },
      { asks: ["plain"], ops: ["+", "-"], choices: 4, label: "ohne Schwester: 34 + 3, 37 − 5" },
      { asks: ["continue"], ops: ["+", "-"], choices: 4, label: "Päckchen rechnen: 5 + 4, 15 + 4, 35 + 4" },
      { asks: ["fit"], ops: ["+", "-"], choices: 4, label: "Welche Aufgabe passt ins Päckchen?" },
      { asks: ["gap"], ops: ["+", "-"], choices: 4, label: "Päckchen mit Lücke: _ + 6 = 77" },
      { asks: ["plain", "continue", "fit", "gap"], ops: ["+", "-"], choices: 4, label: "alles gemischt" },
    ],
    // Dot-to-dot pictures: the results of five tasks, joined in order.
    dots: [
      { ops: ["+", "-"], max: 20, choices: 7, label: "bis 20: 12 + 3, 17 − 4" },
      { ops: ["+"], choices: 7, label: "plus bis 100: 34 + 3" },
      { ops: ["-"], choices: 7, label: "minus bis 100: 37 − 5" },
      { ops: ["+", "-"], choices: 8, label: "plus und minus" },
      { ops: ["N+T", "N-T"], choices: 8, label: "mit Zehnern: 34 + 20, 57 − 30" },
      { ops: ["cross+", "cross-"], choices: 8, label: "über den Zehner: 38 + 5, 52 − 7" },
      { ops: ["+", "-", "N+T", "N-T", "cross+", "cross-"], choices: 8, label: "alles gemischt" },
    ],
    // Swapped tasks and inverse tasks: find them, then use them.
    family: [
      { asks: ["findSwap"], max: 10, choices: 3, label: "Tauschaufgabe finden: 3 + 5 → 5 + 3" },
      { asks: ["useSwap"], max: 20, choices: 3, label: "Tauschaufgabe nutzen: 2 + 9 = 9 + 2" },
      { asks: ["findInverse"], max: 10, choices: 3, label: "Umkehraufgabe finden: 7 + 2 → 9 − 2" },
      { asks: ["useInverse"], max: 20, choices: 3, label: "Umkehraufgabe nutzen: 13 − 7, denn 6 + 7 = 13" },
      { asks: ["findSwap", "findInverse"], max: 20, choices: 4, label: "Tausch oder Umkehr finden, bis 20" },
      { asks: ["useSwap", "useInverse"], max: 20, choices: 4, label: "Tausch und Umkehr nutzen, bis 20" },
    ],
    // Written addition and subtraction in columns, with carries.
    column: [
      { ops: ["+"], digits: [3], carries: [1, 1], choices: 3, label: "plus, ein Übertrag (bis 1000)" },
      { ops: ["+"], digits: [3], carries: [2, 3], choices: 4, label: "plus, mehrere Überträge" },
      { ops: ["-"], digits: [3], carries: [1, 1], choices: 4, label: "minus, ein Übertrag" },
      { ops: ["-"], digits: [3], carries: [2, 3], choices: 4, label: "minus, mehrere Überträge" },
      { ops: ["+"], digits: [4, 5], carries: [1, 4], choices: 4, label: "plus bis 100 000" },
      { ops: ["-"], digits: [4, 5], carries: [1, 4], choices: 4, label: "minus bis 100 000" },
      { ops: ["+"], digits: [3, 4], terms: 3, carries: [1, 4], choices: 4, label: "drei Zahlen plus" },
      { ops: ["+", "-"], digits: [5, 6], carries: [1, 5], choices: 4, label: "plus und minus bis zur Million" },
    ],
    // Converting units: length, money, time, weight, volume.
    units: [
      { kinds: ["down"], pairs: ["m_cm", "euro_ct"], choices: 3, label: "3 m = 300 cm, 2 € = 200 ct" },
      { kinds: ["up"], pairs: ["m_cm", "euro_ct", "cm_mm"], choices: 3, label: "400 cm = 4 m, 50 mm = 5 cm" },
      { kinds: ["down", "up"], pairs: ["h_min", "min_s"], choices: 4, label: "Stunden, Minuten, Sekunden" },
      { kinds: ["mixed"], pairs: ["m_cm", "euro_ct", "h_min"], choices: 4, label: "3 m 25 cm = 325 cm" },
      { kinds: ["down", "up"], pairs: ["kg_g", "km_m", "l_ml"], choices: 4, label: "kg, km und l: 2 kg = 2000 g" },
      { kinds: ["half"], choices: 4, label: "½ kg, ¼ h, ¾ l" },
      { kinds: ["comma"], choices: 4, label: "mit Komma: 2,50 € = 250 ct" },
      {
        kinds: ["down", "up", "mixed", "half", "comma"],
        pairs: ["m_cm", "euro_ct", "cm_mm", "h_min", "min_s", "kg_g", "km_m", "l_ml"],
        choices: 4,
        label: "alles gemischt",
      },
    ],
    // Coins and notes: count, pay exactly, change.
    money: [
      { coins: [1, 2, 5, 10], max: 20, unit: "ct", ask: "count", choices: 3, label: "Cent bis 20" },
      { coins: [1, 2, 5, 10, 20, 50], max: 100, unit: "ct", ask: "count", choices: 3, label: "Cent bis 100" },
      { coins: [1, 2, 5, 10], max: 30, unit: "€", ask: "count", choices: 3, label: "Euro bis 30" },
      { coins: [1, 2, 5, 10, 20, 50], max: 100, unit: "€", ask: "count", choices: 4, label: "Euro bis 100" },
      { coins: [1, 2, 5, 10, 20, 50], max: 100, unit: "ct", ask: "pay", choices: 3, label: "passend bezahlen" },
      { unit: "ct", ask: "change", choices: 4, label: "Rückgeld" },
      { coins: [1, 2, 5, 10, 20, 50], max: 100, unit: "€", ask: "pay", choices: 3, label: "passend bezahlen in Euro" },
    ],
    // Reading an analog clock: full, half, quarter hours, five-minute steps.
    clock: [
      { kinds: ["full"], choices: 3, label: "volle Stunden" },
      { kinds: ["full", "half"], choices: 3, label: "volle und halbe Stunden" },
      { kinds: ["half"], choices: 4, label: "halbe Stunden: halb 4" },
      { kinds: ["quarterPast", "quarterTo"], choices: 4, label: "Viertel nach, Viertel vor" },
      {
        kinds: ["full", "half", "quarterPast", "quarterTo"],
        digital: true,
        choices: 4,
        label: "auch als Digitalzeit: 3:30",
      },
      { kinds: ["five"], choices: 4, label: "5-Minuten-Schritte: 10 nach 3" },
      {
        kinds: ["full", "half", "quarterPast", "quarterTo", "five"],
        digital: true,
        choices: 4,
        label: "alles gemischt",
      },
    ],
    // Rhymes (preschool, grade 1): which picture rhymes with the word, later
    // which of three does not rhyme. Everything is heard, nothing is read.
    rhyme: [
      { ask: "match", choices: 2, label: "Was reimt sich? 2 Bilder" },
      { ask: "match", choices: 3, label: "Was reimt sich? 3 Bilder" },
      { ask: "match", choices: 3, sameStart: true, label: "Achtung, gleicher Anfang: Maus – Mücke" },
      { ask: "odd", choices: 3, label: "Was reimt sich nicht?" },
      { ask: "match", choices: 4, sameStart: true, picture: false, label: "nur hören, 4 Bilder" },
      { ask: "odd", choices: 4, label: "Was reimt sich nicht? 4 Bilder" },
    ],
    // Preschool: clap the syllables of a picture word, the cards show claps.
    clap: [
      { sizes: [1, 2], choices: 2, label: "1 oder 2 Silben, 2 Karten" },
      { sizes: [1, 2], choices: 3, label: "1 oder 2 Silben, 3 Karten" },
      { sizes: [1, 2, 3], choices: 3, label: "bis 3 Silben" },
      { sizes: [2, 3], choices: 3, label: "2 oder 3 Silben" },
      { sizes: [1, 2, 3, 4], choices: 4, label: "bis 4 Silben" },
      { sizes: [1, 2, 3, 4], picture: false, choices: 4, label: "nur hören, bis 4 Silben" },
    ],
    // Syllables: count them (clapping), then find a missing one.
    syllables: [
      { ask: "count", sizes: [1, 2], choices: 3, label: "1 oder 2 Silben" },
      { ask: "count", sizes: [1, 2, 3], choices: 3, label: "bis 3 Silben" },
      { ask: "count", sizes: [2, 3, 4], choices: 4, label: "bis 4 Silben" },
      { ask: "count", sizes: [1, 2, 3, 4, 5], picture: false, choices: 4, label: "nur hören, bis 5 Silben" },
      { ask: "gap", sizes: [2, 3], choices: 3, label: "Welche Silbe fehlt?" },
      { ask: "gap", sizes: [3, 4, 5], choices: 4, label: "Silbe fehlt, lange Wörter" },
    ],
    // Final d/t, g/k, b/p: lengthen the word and the ending can be heard.
    extend: [
      { ends: ["d", "t"], kinds: ["noun"], choices: 2, label: "d oder t: Hund, Brot" },
      { ends: ["g", "k", "b", "p"], kinds: ["noun"], choices: 2, label: "g oder k, b oder p" },
      { ends: ["d", "t", "g", "k", "b", "p"], kinds: ["noun"], choices: 2, label: "alle gemischt" },
      { ends: ["d", "t", "g", "k", "b", "p"], kinds: ["noun"], picture: false, choices: 2, label: "ohne Bild" },
      { ends: ["d", "t", "g", "k", "b", "p"], kinds: ["adjective"], choices: 2, label: "Eigenschaftswörter: gelb, rund" },
      {
        ends: ["d", "t", "g", "k", "b", "p"],
        kinds: ["noun", "adjective"],
        picture: false,
        choices: 2,
        label: "alles, ohne Bild",
      },
      { ends: ["d", "t", "g", "k", "b", "p"], phrase: true, choices: 2, label: "mit Nomen: Wasser – das flüssige Wasser" },
      { ends: ["d", "t", "g", "k", "b", "p"], phrase: "mix", kinds: ["noun", "adjective"], picture: false, choices: 2, label: "alles gemischt, ohne Bild" },
    ],
    // Spelling rules: which letters fill the gap? Never spoken as letters.
    spell: [
      { rules: ["double"], picture: true, choices: 2, label: "doppelt oder einfach: Sonne, Hose" },
      { rules: ["ie"], picture: true, choices: 2, label: "i oder ie: Kind, Biene" },
      { rules: ["double", "ie"], picture: false, choices: 2, label: "doppelt oder ie, ohne Bild" },
      { rules: ["ck", "tz"], picture: false, choices: 2, label: "ck oder k, tz oder z" },
      { rules: ["ae"], picture: false, choices: 2, label: "ä oder e, äu oder eu: Baum – Bäume" },
      { rules: ["double", "ie", "ck", "tz", "ae"], picture: false, choices: 2, label: "alles bis zur 3. Klasse" },
      { rules: ["ss"], picture: false, choices: 2, label: "ss oder ß: Wasser, Fuß" },
      { rules: ["dass"], picture: false, choices: 2, label: "das oder dass" },
      {
        rules: ["double", "ie", "ck", "tz", "ae", "ss", "dass"],
        picture: false,
        choices: 2,
        label: "alles gemischt",
      },
    ],
    // Capital letters: tap the words of a lower-case sentence that are written
    // with a capital (nouns, names, the start, verbs used as nouns).
    capital: [
      { min: 1, max: 1, label: "ein Nomen im Satz" },
      { min: 2, max: 3, label: "mehrere Nomen" },
      { min: 1, max: 3, names: true, label: "auch Namen: Lea, Paul" },
      { min: 2, max: 4, names: true, start: true, label: "auch der Satzanfang" },
      { min: 1, max: 2, tricky: true, label: "Achtung: das Schwimmen, die Freude" },
      { min: 2, max: 4, names: true, start: true, tricky: true, label: "alles gemischt" },
    ],
    // Find the mistakes in a phrase: a noun in lower case ("small"), an
    // adjective or verb with a capital ("big"), a letter one hears only when
    // lengthening ("end": flüssike, Hunt).
    fixit: [
      { kinds: ["small"], errors: 1, max: 3, label: "ein Nomen klein geschrieben" },
      { kinds: ["small", "big"], errors: 1, max: 3, label: "groß oder klein?" },
      { kinds: ["end"], errors: 1, max: 3, label: "verlängern: Hunt oder Hund?" },
      { kinds: ["small", "big", "end"], errors: 1, max: 4, label: "alles gemischt" },
      { kinds: ["small", "big", "end"], errors: 2, max: 4, label: "zwei Fehler" },
      { kinds: ["small", "big", "end"], errors: 2, min: 4, max: 4, label: "zwei Fehler, längere Wortgruppen" },
    ],
    // Words with -el, -en, -er at the end ("Ich höre nur Regn"): the ending in
    // the gap, or the right spelling among Vogel, Vogl, Vogle.
    ending: [
      { ask: "ending", kinds: ["noun"], picture: true, choices: 3, label: "Nomen mit Bild: Vog? – el, en oder er?" },
      { ask: "ending", kinds: ["noun"], picture: false, choices: 3, label: "Nomen ohne Bild" },
      { ask: "word", kinds: ["noun"], picture: true, choices: 3, label: "richtig geschrieben? Vogel, Vogl, Vogle" },
      { ask: "ending", kinds: ["noun", "other"], picture: false, choices: 3, label: "auch andere Wörter: lesen, dunkel, hinter" },
      { ask: "word", kinds: ["noun", "other"], picture: false, choices: 3, label: "richtig geschrieben, ohne Bild" },
      { ask: "both", kinds: ["noun", "other", "long"], picture: false, choices: 3, label: "lange Wörter, alles gemischt" },
    ],
    // Word types: noun, verb, adjective, later pronoun and article, in sentences.
    // Articles: der, die, das (also in the plural), ein or eine, and the groups
    // person, animal, thing, plant of the workbook page.
    article: [
      { asks: ["article"], picture: true, choices: 3, label: "der, die oder das? mit Bild" },
      { asks: ["indefinite"], picture: true, choices: 2, label: "ein oder eine?" },
      { asks: ["group"], picture: true, choices: 4, label: "Person, Tier, Ding oder Pflanze?" },
      { asks: ["article"], picture: false, choices: 3, label: "der, die oder das? ohne Bild" },
      { asks: ["pluralArticle"], picture: true, choices: 3, label: "Begleiter in der Mehrzahl: die Hunde" },
      { asks: ["article", "pluralArticle"], picture: false, choices: 3, label: "Einzahl und Mehrzahl gemischt, ohne Bild" },
    ],
    // Singular and plural: one or many, the plural (also with umlaut), the
    // singular, the plural with its article.
    // Opposites: pick the opposite of a word ("one"), then find the pairs in a
    // grid of words ("pairs", like the workbook table).
    opposite: [
      { ask: "one", choices: 3, label: "Was ist das Gegenteil? mit Bild" },
      { ask: "one", choices: 4, label: "vier Karten" },
      { ask: "pairs", pairs: 3, picture: true, choices: 6, label: "Paare finden, mit Bild" },
      { ask: "pairs", pairs: 4, choices: 8, label: "vier Paare: flüssig – fest" },
      { ask: "pairs", pairs: 5, choices: 10, label: "fünf Paare" },
      { ask: "pairs", pairs: 6, choices: 12, label: "sechs Paare" },
    ],
    // Adjectives on a wish list: which one fits (ask "which"), which ending
    // ("ending"), or both; the last level asks the accusative.
    adjective: [
      { ask: "which", choices: 3, label: "Welches Adjektiv passt? ein süßer Honig" },
      { ask: "which", choices: 4, label: "Welches Adjektiv passt? vier Karten" },
      { ask: "ending", plural: false, choices: 3, label: "die Endung: ein leiser, eine leise, ein leises" },
      { ask: "ending", plural: true, choices: 3, label: "Endung, auch viele: bequeme Turnschuhe" },
      { ask: "both", plural: true, choices: 4, label: "Adjektiv und Endung" },
      { ask: "ending", plural: true, accusative: true, choices: 4, label: "Ich wünsche mir einen leisen …" },
    ],
    plural: [
      { asks: ["count"], picture: true, choices: 2, label: "eins oder viele?" },
      { asks: ["plural"], picture: true, choices: 3, label: "Mehrzahl finden: Hund – Hunde" },
      { asks: ["plural"], umlaut: true, picture: true, choices: 3, label: "Mehrzahl mit Umlaut: Hand – Hände" },
      { asks: ["singular"], picture: true, choices: 3, label: "Einzahl finden: Bilder – Bild" },
      { asks: ["withArticle"], picture: true, choices: 3, label: "mit Begleiter: der Ball – die Bälle" },
      { asks: ["plural"], picture: false, choices: 3, label: "Mehrzahl ohne Bild" },
      { asks: ["plural", "singular", "withArticle"], picture: false, choices: 3, label: "alles gemischt" },
    ],
    wordtype: [
      { types: ["N", "V"], picture: true, choices: 2, label: "Nomen oder Verb? mit Bild" },
      { types: ["N", "A"], picture: true, choices: 2, sort: [3, 3], label: "Nomen oder Adjektiv? mit Bild, auch sortieren" },
      { types: ["N", "V", "A"], picture: true, choices: 3, label: "Nomen, Verb, Adjektiv" },
      { types: ["N", "V", "A"], picture: false, choices: 3, sort: [4, 5], label: "ohne Bild, auch sortieren" },
      { types: ["N", "V", "A"], sentence: true, choices: 3, label: "im Satz" },
      { types: ["N", "V", "A", "P"], sentence: true, choices: 4, label: "im Satz, auch Pronomen" },
      { types: ["N", "V", "A", "P"], sentence: true, tricky: true, choices: 4, label: "Achtung: das Schwimmen, beim Lesen" },
      { types: ["N", "V", "A", "P", "R"], sentence: true, tricky: true, choices: 4, label: "alle Wortarten, auch Artikel" },
    ],
    // Tenses: past forms, participles, haben or sein, naming the tense.
    tense: [
      { ask: ["past"], strong: false, choices: 3, label: "Vergangenheit: spielen – spielte" },
      { ask: ["past"], strong: true, choices: 3, label: "unregelmäßig: gehen – ging" },
      { ask: ["name"], tenses: ["present", "past"], choices: 2, label: "Gegenwart oder Vergangenheit?" },
      { ask: ["part"], choices: 3, label: "Perfekt: habe gespielt, bin gegangen" },
      { ask: ["aux"], choices: 2, label: "habe oder bin?" },
      { ask: ["name"], tenses: ["present", "past", "perfect", "future"], choices: 4, label: "Welche Zeitform? alle vier" },
      { ask: ["past", "part"], choices: 3, label: "alles gemischt" },
    ],
    // English: hear a word, tap its picture. Topic by topic, then mixed and
    // finally words that sound almost the same (cat – hat – cap).
    enwords: [
      { topics: ["animals"], choices: 3, label: "Tiere, 3 Bilder" },
      { topics: ["toys", "school"], choices: 3, label: "Spielzeug und Schulsachen" },
      { topics: ["food"], choices: 4, label: "Essen, 4 Bilder" },
      { topics: ["body", "clothes"], choices: 4, label: "Körper und Kleidung" },
      { topics: ["family", "nature"], choices: 4, label: "Familie und draußen" },
      { topics: EN_ALL, choices: 4, label: "alles gemischt" },
      { topics: EN_ALL, choices: 6, label: "alles, 6 Bilder" },
      { similar: true, choices: 3, label: "ähnlich klingend: cat, hat, cap" },
      { similar: true, choices: 4, label: "ähnlich klingend, 4 Bilder" },
    ],
    // Momo names all pictures but one: which one was not said?
    enmissing: [
      { topics: ["animals"], choices: 3, label: "3 Bilder, Tiere" },
      { topics: ["toys", "school"], choices: 3, label: "3 Bilder, Spielzeug" },
      { topics: ["food"], choices: 4, label: "4 Bilder, Essen" },
      { topics: EN_ALL, choices: 4, label: "4 Bilder, gemischt" },
      { topics: EN_ALL, choices: 5, label: "5 Bilder" },
      { topics: EN_ALL, choices: 6, label: "6 Bilder" },
      { similar: true, choices: 4, label: "4 Bilder, ähnlich klingend" },
    ],
    // A row of pictures repeats; Momo names them. What comes next?
    enpattern: [
      { patterns: ["AB"], choices: 2, label: "AB-Muster, 2 Karten" },
      { patterns: ["AB"], choices: 3, label: "AB-Muster, 3 Karten" },
      { patterns: ["AAB", "ABB"], choices: 3, label: "AAB und ABB" },
      { patterns: ["ABC"], choices: 3, label: "ABC-Muster" },
      { patterns: ["AABB", "ABAC"], choices: 3, label: "AABB und ABAC" },
      { patterns: ["AAB", "ABB", "ABC", "AABB"], choices: 4, label: "gemischt, 4 Karten" },
      { patterns: ["ABCD", "AABC", "ABCC"], choices: 4, label: "lange Muster" },
    ],
    encolors: [
      { ask: "colour", colours: ["red", "blue", "yellow", "green"], choices: 3, label: "4 Farben" },
      {
        ask: "colour",
        colours: ["red", "blue", "yellow", "green", "orange", "pink", "purple"],
        choices: 4,
        label: "7 Farben",
      },
      { ask: "colour", choices: 4, label: "alle 10 Farben" },
      { ask: "shape", shapes: ["circle", "square", "triangle"], choices: 3, label: "Formen: circle, square, triangle" },
      { ask: "shape", choices: 4, label: "alle Formen" },
      {
        ask: "both",
        colours: ["red", "blue", "yellow", "green"],
        shapes: ["circle", "square", "triangle"],
        choices: 4,
        label: "Farbe und Form: a red circle",
      },
      { ask: "both", choices: 4, label: "Farbe und Form, alle" },
      { ask: "count", max: 5, colours: ["red", "blue", "yellow", "green", "orange", "pink"], choices: 4, label: "two blue stars (bis 5)" },
      { ask: "count", max: 10, choices: 4, label: "Zahl, Farbe und Form bis 10" },
    ],
    ennumbers: [
      { min: 1, max: 5, show: "dots", choices: 3, label: "1–5, Würfelbilder" },
      { min: 1, max: 6, show: "digits", choices: 3, label: "1–6, Ziffern" },
      { min: 1, max: 10, show: "digits", choices: 4, label: "1–10" },
      { min: 1, max: 10, show: "things", choices: 3, label: "1–10, Dinge zählen" },
      { min: 6, max: 12, show: "digits", choices: 4, label: "6–12" },
      { min: 11, max: 20, show: "digits", choices: 4, label: "11–20" },
      { min: 1, max: 20, show: "digits", similar: true, choices: 4, label: "three oder thirteen?" },
      { min: 1, max: 20, show: "digits", similar: true, choices: 6, label: "1–20, 6 Karten" },
    ],
    ensimon: [
      { length: 1, label: "1 Befehl" },
      { length: 2, label: "2 Befehle" },
      { length: 1, touch: true, label: "Körper: Touch your …!" },
      { length: 2, touch: true, label: "2 × Touch your …!" },
      { length: 3, label: "3 Befehle" },
      { length: 3, touch: true, label: "3 × Touch your …!" },
      { length: 4, label: "4 Befehle" },
    ],
    ensay: [
      { topics: ["animals"], count: 1, label: "1 Bild, Tiere" },
      { topics: ["toys", "school"], count: 1, label: "1 Bild, Spielzeug" },
      { topics: ["food"], count: 1, label: "1 Bild, Essen" },
      { topics: ["body", "clothes"], count: 1, label: "1 Bild, Körper und Kleidung" },
      { topics: EN_ALL, count: 2, label: "2 Bilder" },
      { topics: EN_ALL, count: 3, label: "3 Bilder" },
    ],
    venn: [
      { rings: 1, sets: [0], choices: 2, label: "ein Kreis: drin oder draußen" },
      { rings: 2, sets: [0], noBoth: true, choices: 4, label: "zwei Kreise" },
      { rings: 2, sets: [0], choices: 4, label: "zwei Kreise, auch die Mitte" },
      { rings: 2, sets: [1, 2], choices: 4, label: "fliegen, Wasser, Tiere" },
      { rings: 2, sets: [0, 1, 2], ask: ["ring"], choices: 4, label: "Wie viele sind im Kreis?" },
      {
        rings: 2,
        sets: [0, 1, 2],
        ask: ["both", "none", "only"],
        choices: 4,
        label: "Mitte, nur ein Kreis, draußen",
      },
    ],
    graph: [
      { bars: 3, ask: ["value"], choices: 3, label: "3 Säulen ablesen" },
      { bars: 4, ask: ["value"], choices: 4, label: "4 Säulen ablesen" },
      { bars: 3, ask: ["most", "least"], choices: 3, label: "am meisten, am wenigsten" },
      { bars: 4, ask: ["value", "most", "least"], choices: 4, label: "gemischt, 4 Säulen" },
      { bars: 3, ask: ["diff"], choices: 3, label: "Wie viele mehr?" },
      { bars: 3, ask: ["sum"], choices: 3, label: "Wie viele zusammen?" },
      {
        bars: 4,
        ask: ["value", "most", "least", "diff", "sum"],
        choices: 4,
        label: "alles gemischt",
      },
    ],
  };

  const WORDS = [
    { word: "Maus", initial: "M", icon: "🐭" },
    { word: "Mond", initial: "M", icon: "🌙" },
    { word: "Fisch", initial: "F", icon: "🐟" },
    { word: "Feder", initial: "F", icon: "🪶" },
    { word: "Sonne", initial: "S", icon: "☀️" },
    { word: "Seife", initial: "S", icon: "🧼" },
    { word: "Ball", initial: "B", icon: "⚽" },
    { word: "Banane", initial: "B", icon: "🍌" },
    { word: "Hase", initial: "H", icon: "🐰" },
    { word: "Hund", initial: "H", icon: "🐶" },
    { word: "Nase", initial: "N", icon: "👃" },
    { word: "Nuss", initial: "N", icon: "🌰" },
    { word: "Lampe", initial: "L", icon: "💡" },
    { word: "Löwe", initial: "L", icon: "🦁" },
    { word: "Rose", initial: "R", icon: "🌹" },
    { word: "Rakete", initial: "R", icon: "🚀" },
    { word: "Apfel", initial: "A", icon: "🍎" },
    { word: "Affe", initial: "A", icon: "🐒" },
    { word: "Igel", initial: "I", icon: "🦔" },
    { word: "Insel", initial: "I", icon: "🏝️" },
    { word: "Oma", initial: "O", icon: "👵" },
    { word: "Ohr", initial: "O", icon: "👂" },
    { word: "Uhr", initial: "U", icon: "🕒" },
    { word: "Ufo", initial: "U", icon: "🛸" },
    { word: "Ente", initial: "E", icon: "🦆" },
    { word: "Elefant", initial: "E", icon: "🐘" },
    { word: "Tiger", initial: "T", icon: "🐯" },
    { word: "Tasse", initial: "T", icon: "☕" },
    { word: "Kuh", initial: "K", icon: "🐮" },
    { word: "Katze", initial: "K", icon: "🐱" },
    { word: "Dose", initial: "D", icon: "🥫" },
    { word: "Dino", initial: "D", icon: "🦕" },
    { word: "Wolke", initial: "W", icon: "☁️" },
    { word: "Wal", initial: "W", icon: "🐳" },
    { word: "Pilz", initial: "P", icon: "🍄" },
    { word: "Pinguin", initial: "P", icon: "🐧" },
    { word: "Gabel", initial: "G", icon: "🍴" },
    { word: "Giraffe", initial: "G", icon: "🦒" },
    { word: "Zebra", initial: "Z", icon: "🦓" },
    { word: "Zitrone", initial: "Z", icon: "🍋" },
  ];
  // Letters whose sounds are easily mixed up; used as harder distractors.
  const CONFUSABLE = {
    M: "N",
    N: "M",
    B: "P",
    P: "B",
    D: "T",
    T: "D",
    F: "W",
    W: "F",
    G: "K",
    K: "G",
    I: "E",
    E: "I",
    O: "U",
    U: "O",
    S: "Z",
    Z: "S",
    L: "R",
    R: "L",
    A: "O",
    H: "A",
  };
  /*
   * Words for blending sounds. "sounds" lists one recorded Laut per letter as
   * they are heard (Mond → M-O-N-T), using only unambiguous sounds and avoiding
   * sch, ch, ei, au, eu.
   */
  const BLEND_WORDS = [
    { word: "Oma", sounds: "OMA", icon: "👵" },
    { word: "Opa", sounds: "OPA", icon: "👴" },
    { word: "Ufo", sounds: "UFO", icon: "🛸" },
    { word: "Hut", sounds: "HUT", icon: "🎩" },
    { word: "Bus", sounds: "BUS", icon: "🚌" },
    { word: "Lok", sounds: "LOK", icon: "🚂" },
    { word: "Wal", sounds: "WAL", icon: "🐳" },
    { word: "Ball", sounds: "BAL", icon: "⚽" },
    { word: "Affe", sounds: "AFE", icon: "🐒" },
    { word: "Lama", sounds: "LAMA", icon: "🦙" },
    { word: "Sofa", sounds: "SOFA", icon: "🛋️" },
    { word: "Nase", sounds: "NASE", icon: "👃" },
    { word: "Rose", sounds: "ROSE", icon: "🌹" },
    { word: "Hose", sounds: "HOSE", icon: "👖" },
    { word: "Dose", sounds: "DOSE", icon: "🥫" },
    { word: "Hase", sounds: "HASE", icon: "🐰" },
    { word: "Limo", sounds: "LIMO", icon: "🥤" },
    { word: "Lupe", sounds: "LUPE", icon: "🔍" },
    { word: "Igel", sounds: "IGEL", icon: "🦔" },
    { word: "Mond", sounds: "MONT", icon: "🌙" },
    { word: "Dino", sounds: "DINO", icon: "🦕" },
    { word: "Kiwi", sounds: "KIWI", icon: "🥝" },
    { word: "Brot", sounds: "BROT", icon: "🍞" },
    { word: "Ente", sounds: "ENTE", icon: "🦆" },
    { word: "Hund", sounds: "HUNT", icon: "🐶" },
    { word: "Pilz", sounds: "PILZ", icon: "🍄" },
    { word: "Gabel", sounds: "GABEL", icon: "🍴" },
    { word: "Zebra", sounds: "ZEBRA", icon: "🦓" },
    { word: "Tiger", sounds: "TIGER", icon: "🐯" },
    { word: "Krone", sounds: "KRONE", icon: "👑" },
    { word: "Blume", sounds: "BLUME", icon: "🌼" },
    { word: "Salat", sounds: "SALAT", icon: "🥗" },
    { word: "Kamel", sounds: "KAMEL", icon: "🐪" },
    { word: "Wolke", sounds: "WOLKE", icon: "☁️" },
    { word: "Tomate", sounds: "TOMATE", icon: "🍅" },
    { word: "Banane", sounds: "BANANE", icon: "🍌" },
    { word: "Rakete", sounds: "RAKETE", icon: "🚀" },
    { word: "Melone", sounds: "MELONE", icon: "🍉" },
    { word: "Pinsel", sounds: "PINSEL", icon: "🖌️" },
    { word: "Ananas", sounds: "ANANAS", icon: "🍍" },
  ];
  /*
   * C, Q, V, X and Y have no sound of their own, so children learn them as
   * Merkwörter: words spelled differently than they sound. "spelled" marks the
   * part to find in brackets. Rules: "text" is shown; "speech" is spoken and
   * may name letters (Fau, Iks …) – the only place letter names are used,
   * because these spellings cannot be heard.
   */
  const MERK_GROUPS = { qu: "Qu", v: "V", x: "X", c: "C", y: "Y" };
  const MERK_RULES = {
    qu: {
      group: "qu",
      text: "Nach Q kommt immer ein u: Man hört „kw“ und schreibt Qu.",
      speech: "Man hört kw und schreibt Kuh U.",
    },
    vf: {
      group: "v",
      text: "Man hört „f“, schreibt aber V. Das muss man sich merken: Vogel, Vater, vier.",
      speech: "Man hört f, schreibt aber Fau. Das muss man sich merken.",
    },
    vw: {
      group: "v",
      text: "Hier klingt V wie W – so wie in Vase, Vulkan und Video.",
      speech: "Hier klingt das Fau wie ein We.",
    },
    x: {
      group: "x",
      text: "Man hört „ks“ und schreibt x: Taxi, Hexe, Box.",
      speech: "Man hört ks und schreibt Iks.",
    },
    c: {
      group: "c",
      text: "In Wörtern aus anderen Sprachen schreibt man oft C, obwohl man „k“ hört.",
      speech: "Man hört k, schreibt aber Zeh.",
    },
    cz: {
      group: "c",
      text: "In Cent klingt C wie Z.",
      speech: "Hier klingt das Zeh wie Zett.",
    },
    yi: {
      group: "y",
      text: "Am Ende hört man „i“, schreibt aber y: Baby, Pony, Handy.",
      speech: "Am Ende hört man i, schreibt aber Ypsilon.",
    },
    yu: {
      group: "y",
      text: "Hier hört man „ü“, schreibt aber y: Pyramide, Zylinder.",
      speech: "Hier hört man ü, schreibt aber Ypsilon.",
    },
    yj: {
      group: "y",
      text: "In Yoga klingt Y wie J.",
      speech: "Hier klingt das Ypsilon wie Jott.",
    },
  };
  // Not a Merkwort: written as it sounds. These keep the child listening.
  Object.assign(MERK_RULES, {
    plainf: {
      group: "v",
      plain: true,
      text: "Kein Merkwort: Man hört „f“ und schreibt auch F – wie bei Fisch und Feder.",
      speech: "Das ist kein Merkwort. Man schreibt es so, wie man es hört: mit Eff.",
    },
    plainw: {
      group: "v",
      plain: true,
      text: "Kein Merkwort: Man hört „w“ und schreibt auch W – wie bei Wolke und Wal.",
      speech: "Das ist kein Merkwort. Man schreibt es so, wie man es hört: mit We.",
    },
    plaink: {
      group: "c",
      plain: true,
      text: "Kein Merkwort: Man hört „k“ und schreibt auch K – wie bei Katze und Kino.",
      speech: "Das ist kein Merkwort. Man schreibt es so, wie man es hört: mit Ka.",
    },
    plaini: {
      group: "y",
      plain: true,
      text: "Kein Merkwort: Am Ende hört man „i“ und schreibt auch i – wie bei Kiwi und Omi.",
      speech: "Das ist kein Merkwort. Man schreibt es so, wie man es hört.",
    },
  });
  const MERK_WORDS = [
    { spelled: "[F]isch", icon: "🐟", rule: "plainf", choices: ["F", "V", "W"] },
    { spelled: "[F]eder", icon: "🪶", rule: "plainf", choices: ["F", "V", "W"] },
    { spelled: "[F]euer", icon: "🔥", rule: "plainf", choices: ["F", "V", "W"] },
    { spelled: "[W]olke", icon: "☁️", rule: "plainw", choices: ["W", "V", "F"] },
    { spelled: "[W]al", icon: "🐳", rule: "plainw", choices: ["W", "V", "F"] },
    { spelled: "[W]urm", icon: "🪱", rule: "plainw", choices: ["W", "V", "F"] },
    { spelled: "[K]atze", icon: "🐱", rule: "plaink", choices: ["K", "C", "G"] },
    { spelled: "[K]ino", icon: "🎬", rule: "plaink", choices: ["K", "C", "G"] },
    { spelled: "[K]eks", icon: "🍪", rule: "plaink", choices: ["K", "C", "G"] },
    { spelled: "[K]amel", icon: "🐪", rule: "plaink", choices: ["K", "C", "G"] },
    { spelled: "Kiw[i]", icon: "🥝", rule: "plaini", choices: ["i", "y", "ie"] },
    { spelled: "Om[i]", icon: "👵", rule: "plaini", choices: ["i", "y", "ie"] },
    { spelled: "Bikin[i]", icon: "👙", rule: "plaini", choices: ["i", "y", "ie"] },
    { spelled: "[Qu]adrat", icon: "🟥", rule: "qu", choices: ["Qu", "K", "Kw"] },
    { spelled: "[Qu]atsch", icon: "🤪", rule: "qu", choices: ["Qu", "K", "Kw"] },
    { spelled: "[qu]aken", icon: "🐸", rule: "qu", choices: ["qu", "k", "kw"] },
    { spelled: "[Qu]iz", icon: "❓", rule: "qu", choices: ["Qu", "K", "Kw"] },
    { spelled: "[V]ogel", icon: "🐦", rule: "vf", choices: ["V", "F", "W"] },
    { spelled: "[V]ater", icon: "👨", rule: "vf", choices: ["V", "F", "W"] },
    { spelled: "[v]ier", icon: "4️⃣", rule: "vf", choices: ["v", "f", "w"] },
    { spelled: "[V]orsicht", icon: "⚠️", rule: "vf", choices: ["V", "F", "W"] },
    { spelled: "[V]ulkan", icon: "🌋", rule: "vw", choices: ["V", "W", "F"] },
    { spelled: "[V]ase", icon: "🏺", rule: "vw", choices: ["V", "W", "F"] },
    { spelled: "[V]ampir", icon: "🧛", rule: "vw", choices: ["V", "W", "F"] },
    { spelled: "[V]ideo", icon: "📹", rule: "vw", choices: ["V", "W", "F"] },
    { spelled: "Ta[x]i", icon: "🚕", rule: "x", choices: ["x", "ks", "chs"] },
    { spelled: "He[x]e", icon: "🧙", rule: "x", choices: ["x", "ks", "chs"] },
    { spelled: "Bo[x]", icon: "📦", rule: "x", choices: ["x", "ks", "chs"] },
    { spelled: "Ni[x]e", icon: "🧜", rule: "x", choices: ["x", "ks", "chs"] },
    { spelled: "A[x]t", icon: "🪓", rule: "x", choices: ["x", "ks", "chs"] },
    { spelled: "[C]lown", icon: "🤡", rule: "c", choices: ["C", "K", "G"] },
    { spelled: "[C]omputer", icon: "💻", rule: "c", choices: ["C", "K", "G"] },
    { spelled: "[C]ola", icon: "🥤", rule: "c", choices: ["C", "K", "G"] },
    { spelled: "[C]amping", icon: "⛺", rule: "c", choices: ["C", "K", "G"] },
    { spelled: "[C]ent", icon: "🪙", rule: "cz", choices: ["C", "Z", "S"] },
    { spelled: "Bab[y]", icon: "👶", rule: "yi", choices: ["y", "i", "ie"] },
    { spelled: "Pon[y]", icon: "🐴", rule: "yi", choices: ["y", "i", "ie"] },
    { spelled: "Hand[y]", icon: "📱", rule: "yi", choices: ["y", "i", "ie"] },
    { spelled: "Tedd[y]", icon: "🧸", rule: "yi", choices: ["y", "i", "ie"] },
    { spelled: "Part[y]", icon: "🎉", rule: "yi", choices: ["y", "i", "ie"] },
    { spelled: "P[y]ramide", icon: "🔺", rule: "yu", choices: ["y", "ü", "i"] },
    { spelled: "Z[y]linder", icon: "🎩", rule: "yu", choices: ["y", "ü", "i"] },
    { spelled: "[Y]oga", icon: "🧘", rule: "yj", choices: ["Y", "J", "I"] },
  ];
  const MEMORY_WORDS = [
    "Hund",
    "Ball",
    "Sonne",
    "Maus",
    "Buch",
    "Baum",
    "Auto",
    "Hut",
    "Apfel",
    "Blume",
    "Katze",
    "Brot",
    "Schuh",
    "Fisch",
    "Bett",
    "Stern",
    "Tisch",
    "Vogel",
  ];
  const MOVES = [
    { word: "Klatschen", icon: "👏" },
    { word: "Winken", icon: "👋" },
    { word: "Arme hoch", icon: "🙌" },
    { word: "Stampfen", icon: "🦶" },
    { word: "Drehen", icon: "🔄" },
    { word: "Hüpfen", icon: "🐇" },
    { word: "Nicken", icon: "🙂" },
    { word: "Auf die Knie klopfen", icon: "🦵" },
  ];
  const ECHO_CONSONANTS = "mnlfstpkbdr";
  const ECHO_CLUSTERS = ["bl", "br", "fl", "fr", "kl", "kr", "pl", "pr", "tr", "gr"];
  const ECHO_VOWELS = "aeiou";
  const ECHO_REAL_WORDS = new Set([
    ...(
      "dame name rabe foto kilo puma mode tofu lisa timo nase rose limo mofa bude dose tube note pate rate rute " +
      "bote lupe nabe made robe sole mole mine papa mama popo tuba soda lila rosa dino tina lena mona nina sara " +
      "dora toni tara kuba kuli bali peru lira rune pole pose mate tote melone banane kanone limone rakete " +
      "panama kimono domino kasino marine rosine parade pomade krone blume bluse klima krise probe blase brise " +
      "klebe krake krume plane prosa trabi frida flora klara greta prima grube brote"
    ).split(" "),
    "sofa",
    "kino",
    "lama",
    "tomate",
    "salami",
    "pute",
    "rose",
    "dose",
    "nase",
    "made",
    "limo",
    "tube",
    "lupe",
    "pudel",
  ]);

  /*
   * Food for Momo. Prices, growing times and how much a food fills Momo are
   * balanced so that a 10-minute session (20–30 stars) buys a few plants,
   * not a full larder: the beds and real growing time are the limit, and
   * spare stars go into Momo's treasure chest (WARDROBE).
   */
  const CROPS = [
    { id: "carrot", name: "Möhre", plural: "Möhren", one: "eine Möhre", dative: "einer Möhre", icon: "🥕", cost: 3, grow: 240000, yield: 2, full: 10, joy: 3, unlock: 0 },
    { id: "salad", name: "Salat", plural: "Salatköpfe", one: "einen Salat", dative: "einem Salat", icon: "🥬", cost: 4, grow: 360000, yield: 2, full: 14, joy: 4, unlock: 10 },
    { id: "strawberry", name: "Erdbeere", plural: "Erdbeeren", one: "eine Erdbeere", dative: "einer Erdbeere", icon: "🍓", cost: 6, grow: 480000, yield: 3, full: 5, joy: 10, unlock: 25 },
    { id: "pumpkin", name: "Kürbis", plural: "Kürbisse", one: "einen Kürbis", dative: "einem Kürbis", icon: "🎃", cost: 8, grow: 720000, yield: 2, full: 25, joy: 8, unlock: 45 },
    { id: "apple", name: "Apfel", plural: "Äpfel", one: "einen Apfel", dative: "einem Apfel", icon: "🍎", cost: 10, grow: 900000, yield: 3, full: 10, joy: 12, unlock: 70 },
  ];
  // Momo's treasure chest: things to wear (one per slot) and a ball to play with.
  const WARDROBE = [
    { id: "flower", icon: "🌼", name: "Blume", slot: "ear", cost: 8 },
    { id: "bow", icon: "🎀", name: "Schleife", slot: "ear", cost: 12 },
    { id: "ball", icon: "⚽", name: "Ball", slot: "toy", cost: 15 },
    { id: "scarf", icon: "🧣", name: "Schal", slot: "neck", cost: 18 },
    { id: "glasses", icon: "🕶️", name: "Sonnenbrille", slot: "face", cost: 25 },
    { id: "cap", icon: "🧢", name: "Kappe", slot: "head", cost: 30 },
    { id: "tophat", icon: "🎩", name: "Zauberhut", slot: "head", cost: 45 },
    { id: "crown", icon: "👑", name: "Krone", slot: "head", cost: 70 },
  ];
  // Momo wishes for one food at a time; the wish changes every few hours.
  const WISH_WINDOW = 3 * 3600000;
  const WISH_BONUS = 15;
  const BEDS = [0, 0, 0, 10, 40, 80];
  const DECOR = [
    { at: 20, icon: "🦋", name: "Ein Schmetterling", x: 30, y: 30 },
    { at: 25, icon: "🌻", name: "Eine Sonnenblume", x: 88, y: 62 },
    { at: 50, icon: "🐞", name: "Ein Glückskäfer", x: 12, y: 82 },
    { at: 75, icon: "🍄", name: "Ein Pilzhaus", x: 8, y: 66 },
    { at: 100, icon: "🏡", name: "Momos Häuschen", x: 80, y: 50 },
    { at: 150, icon: "🌈", name: "Ein Regenbogen", x: 50, y: 18 },
  ];
  const UNLOCKS = [
    ...CROPS.filter((crop) => crop.unlock > 0).map((crop) => ({
      at: crop.unlock,
      icon: crop.icon,
      name: `${crop.name}-Samen`,
    })),
    ...BEDS.filter((at) => at > 0).map((at) => ({
      at,
      icon: "🟫",
      name: "Ein neues Beet",
    })),
    ...DECOR.map(({ at, icon, name }) => ({ at, icon, name })),
  ].sort((a, b) => a.at - b.at);
  const PET_DECAY = { full: 3, joy: 2 }; // points per hour
  const PET_PETTING_LIMIT = 60;
  // Playing ball cheers Momo up more than cuddling, but also only so far.
  const PET_PLAY_LIMIT = 85;

  function shuffle(items, random = Math.random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function pick(items, random) {
    return items[Math.floor(random() * items.length)];
  }
  function alphabetical(letters) {
    return [...letters].sort(
      (a, b) => ALPHABET.indexOf(a) - ALPHABET.indexOf(b),
    );
  }
  function maxLevel(mode) {
    return LEVELS[mode].length - 1;
  }
  function clampLevel(mode, level) {
    const value = Number.isInteger(level) ? level : 0;
    return Math.max(0, Math.min(maxLevel(mode), value));
  }
  function helpSegment(letters) {
    const indexes = [...letters].map((x) => ALPHABET.indexOf(x));
    const from = Math.max(0, Math.min(...indexes) - 1);
    const to = Math.min(25, Math.max(...indexes) + 1);
    return ALPHABET.slice(from, to + 1);
  }
  // The closest letters around a position make believable distractors.
  function nearLetters(index, exclude, count = 6) {
    return [...ALPHABET]
      .filter((x) => !exclude.includes(x))
      .sort(
        (a, b) =>
          Math.abs(ALPHABET.indexOf(a) - index) -
          Math.abs(ALPHABET.indexOf(b) - index),
      )
      .slice(0, count);
  }
  function withChoices(answers, distractors, count, random) {
    const extra = shuffle(
      [...new Set(distractors)].filter((x) => !answers.includes(x)),
      random,
    ).slice(0, count - answers.length);
    return shuffle([...answers, ...extra], random);
  }
  function echoWord(config, random) {
    let word;
    do {
      const parts = [];
      for (let i = 0; i < config.syllables; i++) {
        let syllable;
        do {
          const start =
            config.clusters && i === 0
              ? pick(ECHO_CLUSTERS, random)
              : config.clusters && random() < 0.35
                ? pick(ECHO_CLUSTERS, random)
                : pick([...ECHO_CONSONANTS], random);
          syllable = start + pick([...ECHO_VOWELS], random);
        } while (syllable === parts.at(-1));
        parts.push(syllable);
      }
      word = parts;
    } while (ECHO_REAL_WORDS.has(word.join("")));
    return word;
  }
  const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

  /*
   * Numbers are spoken as German words, so every voice says them the same
   * way. German says the ones first ("sieben-und-vierzig") but writes the tens
   * first – the classic source of swapped digits (74 for 47).
   */
  const UNIT_WORDS = ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"];
  const TEEN_WORDS = ["zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
  const TEN_WORDS = ["", "zehn", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
  function numberWord(n) {
    if (!Number.isInteger(n) || n < 0 || n > 1000000) return String(n);
    if (n === 1000000) return "eine Million";
    if (n >= 1000) {
      const thousands = Math.floor(n / 1000);
      const rest = n % 1000;
      // 101000: "hunderteintausend", not "hunderteinstausend".
      const head = thousands === 1 ? "" : numberWord(thousands).replace(/eins$/, "ein");
      // 1100: "tausendeinhundert", not "tausendhundert".
      const tail = rest >= 100 && rest < 200 ? `ein${numberWord(rest)}` : rest ? numberWord(rest) : "";
      return `${head}tausend${tail}`;
    }
    if (n > 100) {
      const hundreds = Math.floor(n / 100);
      const rest = n % 100;
      return `${hundreds === 1 ? "" : UNIT_WORDS[hundreds]}hundert${rest ? numberWord(rest) : ""}`;
    }
    if (n === 100) return "hundert";
    if (n < 10) return UNIT_WORDS[n];
    if (n < 20) return TEEN_WORDS[n - 10];
    const ones = n % 10;
    const tens = TEN_WORDS[Math.floor(n / 10)];
    return ones ? `${ones === 1 ? "ein" : UNIT_WORDS[ones]}und${tens}` : tens;
  }
  // "ein Zehner", "vier Einer"
  const countWord = (n) => (n === 1 ? "ein" : numberWord(n));
  // From 10 000 on digits are grouped in threes with a thin space (452 318).
  const formatNumber = (n) =>
    n >= 10000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F") : String(n);

  /*
   * The places of our number system, small to large. Shapes and names repeat
   * in threes: cube, rod, plate – Einer, Zehner, Hunderter; Tausender,
   * Zehntausender, Hunderttausender; then the Million. Every place is ten
   * times the one before.
   */
  const PLACES = [
    { id: "E", name: "Einer", plural: "Einer", dativePlural: "Einern", one: "ein Einer", dative: "einem Einer", value: 1 },
    { id: "Z", name: "Zehner", plural: "Zehner", dativePlural: "Zehnern", one: "ein Zehner", dative: "einem Zehner", value: 10 },
    { id: "H", name: "Hunderter", plural: "Hunderter", dativePlural: "Hundertern", one: "ein Hunderter", dative: "einem Hunderter", value: 100 },
    { id: "T", name: "Tausender", plural: "Tausender", dativePlural: "Tausendern", one: "ein Tausender", dative: "einem Tausender", value: 1000 },
    { id: "ZT", name: "Zehntausender", plural: "Zehntausender", dativePlural: "Zehntausendern", one: "ein Zehntausender", dative: "einem Zehntausender", value: 10000 },
    { id: "HT", name: "Hunderttausender", plural: "Hunderttausender", dativePlural: "Hunderttausendern", one: "ein Hunderttausender", dative: "einem Hunderttausender", value: 100000 },
    { id: "M", name: "Million", plural: "Millionen", dativePlural: "Millionen", one: "eine Million", dative: "einer Million", value: 1000000 },
  ];
  // "3 Tausender", "1 Million", "2 Millionen" and the spoken twin.
  const placeCount = (digit, place) => ({
    text: `${digit} ${digit === 1 ? place.name : place.plural}`,
    speech: `${digit === 1 ? (place.id === "M" ? "eine" : "ein") : numberWord(digit)} ${digit === 1 ? place.name : place.plural}`,
  });
  // Digits of n by place, ones first (3052 → [2, 5, 0, 3]).
  const digitsOf = (n) => [...String(n)].reverse().map(Number);
  // "3052 = 3 Tausender, 0 Hunderter, 5 Zehner, 2 Einer" (all places, zeros too).
  function placesExplain(n, places = digitsOf(n).length) {
    const digits = digitsOf(n);
    const parts = Array.from({ length: places }, (_, i) => placeCount(digits[i] || 0, PLACES[i])).reverse();
    return {
      text: `${formatNumber(n)} = ${parts.map((x) => x.text).join(", ")}.`,
      speech: `${capitalize(numberWord(n))}: ${parts.slice(0, -1).map((x) => x.speech).join(", ")} und ${parts.at(-1).speech}.`,
    };
  }
  /*
   * Answer plus distractors in the given order of priority (typical mistakes
   * first); only whole numbers from 0 to a million, each once.
   */
  function bigOptions(answer, candidates, count, random) {
    const options = [];
    for (const x of candidates)
      if (Number.isInteger(x) && x >= 0 && x <= 1000000 && x !== answer && !options.includes(x))
        options.push(x);
    for (let k = 1; options.length < count - 1; k++)
      for (const x of [answer + k, answer - k])
        if (x >= 0 && !options.includes(x) && options.length < count - 1) options.push(x);
    return shuffle([answer, ...options.slice(0, count - 1)], random).map(String);
  }
  // A number with a given count of digits; with "zeros" at least one inner 0.
  function bigNumber(config, random) {
    if (config.max) return between(config.min, config.max, random);
    const length = pick(config.digits, random);
    for (;;) {
      const digits = Array.from({ length }, (_, i) =>
        i === 0 ? between(1, 9, random) : config.zeros && random() < 0.35 ? 0 : between(1, 9, random),
      );
      const inner = digits.slice(1).includes(0);
      if (Boolean(config.zeros) === inner || length < 3) return Number(digits.join(""));
    }
  }
  // Value of laid dots (ones first).
  const layValue = (laid) => Object.values(laid).reduce((sum, d, i) => sum + d * 10 ** i, 0);
  /*
   * One + or − in a column of the chart. Ten dots in a column are bundled
   * into one of the next column (again and again: 999 + 1); taking from an
   * empty column first changes one of the next column into ten (unbundling).
   * Returns the new dots and what was bundled, or null when not possible
   * (no column left, below 0, above a million).
   */
  function layStep(laid, place, step, places) {
    const dots = Array.from({ length: places }, (_, i) => laid[i] || 0);
    const events = [];
    if (step > 0) {
      dots[place]++;
      for (let i = place; dots[i] === 10; i++) {
        if (i + 1 >= places) return null;
        dots[i] = 0;
        dots[i + 1]++;
        events.push({ type: "bundle", from: i });
      }
    } else {
      let j = place;
      while (j < places && dots[j] === 0) j++;
      if (j >= places) return null;
      for (; j > place; j--) {
        dots[j]--;
        dots[j - 1] += 10;
        events.push({ type: "unbundle", from: j });
      }
      dots[place]--;
    }
    if (layValue(dots) > 1000000) return null;
    return { dots, events };
  }
  function generateBig(mode, config, random) {
    const kind = pick(config.ask, random);
    if (mode === "lay") {
      const empty = Array(config.places).fill(0);
      if (kind === "lay") {
        const number = bigNumber(config, random);
        return {
          kind,
          number,
          answer: String(number),
          places: config.places,
          start: empty,
          target: digitsOf(number),
          hidden: Boolean(config.hidden),
          shown: formatNumber(number),
          speech: numberWord(number),
          explain: placesExplain(number),
          cue: `Zahl: ${formatNumber(number)}`,
        };
      }
      // "Lege 100 mehr": half of the tasks need bundling (299 + 1, 3000 − 1).
      const delta = pick(config.change, random);
      const at = String(Math.abs(delta)).length - 1;
      const cross = random() < 0.5;
      let start;
      let number;
      // Not every step can cross (10 less up to 100): then a plain task.
      let tries = 0;
      do {
        start = between(10, config.max - 1, random);
        if (cross && tries++ < 100) {
          const digits = digitsOf(start);
          while (digits.length <= at) digits.push(0);
          digits[at] = delta > 0 ? 9 : 0;
          if (delta > 0 && at > 0 && random() < 0.5) digits[at - 1] = 9;
          start = Number([...digits].reverse().join(""));
        }
        number = start + delta;
      } while (
        start < 1 ||
        number < 1 ||
        number > config.max ||
        String(number).length > config.places ||
        String(start).length > config.places
      );
      const amount = Math.abs(delta);
      const before = digitsOf(start);
      const after = digitsOf(number);
      const bundled = Array.from({ length: config.places }, (_, i) => i).some(
        (i) => i !== at && (before[i] || 0) !== (after[i] || 0),
      );
      const sign = delta > 0 ? "+" : "−";
      return {
        kind,
        number,
        answer: String(number),
        places: config.places,
        start: Array.from({ length: config.places }, (_, i) => digitsOf(start)[i] || 0),
        startNumber: start,
        target: digitsOf(number),
        delta,
        at,
        bundled,
        shown: formatNumber(number),
        explain: {
          text: `${formatNumber(start)} ${sign} ${formatNumber(amount)} = ${formatNumber(number)}.${bundled ? (delta > 0 ? " Dabei wird gebündelt." : " Dabei wird entbündelt.") : ""}`,
          speech: `${capitalize(numberWord(start))} ${delta > 0 ? "plus" : "minus"} ${numberWord(amount)} ist ${numberWord(number)}.${bundled ? (delta > 0 ? " Dabei wird gebündelt." : " Dabei wird entbündelt.") : ""}`,
        },
        cue: `Es liegt ${formatNumber(start)}. Gesucht: ${formatNumber(amount)} ${delta > 0 ? "mehr" : "weniger"} – Lösung: ${formatNumber(number)}`,
      };
    }
    if (mode === "tenfold") {
      if (kind === "count") {
        // How many of a small place fit into a big one: 10, 100, 1000 …
        const small = between(config.from, config.to - 1, random);
        const big = between(small + 1, Math.min(config.to, small + config.span), random);
        const answer = 10 ** (big - small);
        const powers = [10, 100, 1000, 10000, 100000, 1000000].sort(
          (a, b) => Math.abs(Math.log10(a / answer)) - Math.abs(Math.log10(b / answer)),
        );
        return {
          kind,
          key: `count${small}-${big}`,
          small,
          big,
          answer: String(answer),
          choices: bigOptions(answer, powers, config.choices, random),
          explain: {
            text: `${capitalize(PLACES[big].one)} hat ${formatNumber(answer)} ${PLACES[small].plural}. Jede Stelle ist 10-mal so groß wie die davor.`,
            speech: `${capitalize(PLACES[big].one)} hat ${numberWord(answer)} ${PLACES[small].plural}. Jede Stelle ist zehnmal so groß wie die davor.`,
          },
          cue: `Vorlesen: Wie viele ${PLACES[small].plural} hat ${PLACES[big].one}?`,
        };
      }
      // Ten pieces of one place are bundled: how much is it, what is it called?
      const from = between(config.from, config.to - 1, random);
      const unit = PLACES[from];
      const next = PLACES[from + 1];
      const explain = {
        text: `10 ${unit.plural} sind ${next.one}: 10 · ${formatNumber(unit.value)} = ${formatNumber(next.value)}.`,
        speech: `Zehn ${unit.plural} sind ${next.one}. Zehn mal ${numberWord(unit.value)} ist ${numberWord(next.value)}.`,
      };
      if (kind === "name") {
        const names = [PLACES[from + 2], unit, PLACES[from - 1], PLACES[from + 3], PLACES[from - 2]]
          .filter(Boolean)
          .map((x) => x.name);
        return {
          kind,
          key: `name${from}`,
          from,
          answer: next.name,
          choices: shuffle([next.name, ...names.slice(0, config.choices - 1)], random),
          explain,
          cue: `Vorlesen: Aus 10 ${unit.dativePlural} wird ein neues Teil. Wie heißt es?`,
        };
      }
      return {
        kind,
        key: `bundle${from}`,
        from,
        answer: String(next.value),
        // One piece only, the ten pieces counted, a zero too many, added up.
        choices: bigOptions(
          next.value,
          [unit.value, 10 * next.value, 10, unit.value + 10],
          config.choices,
          random,
        ),
        explain,
        cue: `Vorlesen: 10 ${unit.plural} – wie viel ist das?`,
      };
    }
    // placetable
    let number = bigNumber(config, random);
    // Splitting needs at least two parts (not 300 = ?).
    while (kind === "split" && digitsOf(number).filter(Boolean).length < 2) number = bigNumber(config, random);
    const digits = digitsOf(number);
    const places = Math.max(config.places, digits.length);
    const base = { kind, number, digits, places, shown: formatNumber(number) };
    if (kind === "digit") {
      // Which digit stands at a place? Typical slip: reading the neighbour.
      const at = between(0, digits.length - 1, random);
      const answer = digits[at];
      const pool = [digits[at + 1], digits[at - 1], answer + 1, answer - 1, ...digits]
        .filter((x) => Number.isInteger(x) && x >= 0 && x <= 9 && x !== answer);
      const options = [...new Set(pool)];
      for (let d = 0; options.length < config.choices - 1; d++) if (d !== answer && !options.includes(d)) options.push(d);
      return {
        ...base,
        at,
        answer: String(answer),
        choices: shuffle([answer, ...options.slice(0, config.choices - 1)], random).map(String),
        speech: numberWord(number),
        explain: {
          text: `${formatNumber(number)} hat ${placeCount(answer, PLACES[at]).text}.`,
          speech: `${capitalize(numberWord(number))} hat ${placeCount(answer, PLACES[at]).speech}.`,
        },
        cue: `Zahl: ${formatNumber(number)}`,
      };
    }
    if (kind === "split") {
      // 3052 = 3000 + ? + 2: the parts with a digit, one of them is the gap.
      const parts = digits
        .map((d, i) => ({ d, i, value: d * 10 ** i }))
        .filter((x) => x.d)
        .reverse();
      const gapIndex = between(0, parts.length - 1, random);
      const gapPart = parts[gapIndex];
      const answer = gapPart.value;
      return {
        ...base,
        parts: parts.map((x) => x.value),
        gap: gapIndex,
        answer: String(answer),
        // Zeros forgotten, one place too far right or left.
        choices: bigOptions(answer, [gapPart.d, answer / 10, answer * 10, answer + gapPart.d], config.choices, random),
        speech: `${numberWord(number)} ist ${parts.map((x, i) => (i === gapIndex ? "wie viel" : numberWord(x.value))).join(" plus ")}?`,
        explain: {
          text: `${formatNumber(number)} = ${parts.map((x) => formatNumber(x.value)).join(" + ")}.`,
          speech: `${capitalize(numberWord(number))} ist ${parts.map((x) => numberWord(x.value)).join(" plus ")}.`,
        },
        cue: `Vorlesen: ${formatNumber(number)} = ${parts.map((x, i) => (i === gapIndex ? "?" : formatNumber(x.value))).join(" + ")}`,
      };
    }
    // read (dots in the chart) or compose (3 Tausender, 5 Zehner, 2 Einer).
    const noZeros = Number(String(number).replace(/0/g, ""));
    const swapAt = digits.findIndex((d, i) => i > 0 && d && digits[i - 1] && d !== digits[i - 1]);
    const swapped =
      swapAt > 0
        ? Number(
            [...digits]
              .map((d, i) => (i === swapAt ? digits[swapAt - 1] : i === swapAt - 1 ? digits[swapAt] : d))
              .reverse()
              .join(""),
          )
        : null;
    const sum = digits.reduce((a, b) => a + b, 0);
    const shift = number * 10 <= 1000000 ? number * 10 : Math.floor(number / 10);
    const chips = digits
      .map((d, i) => ({ d, place: PLACES[i] }))
      .filter((x) => x.d)
      .reverse()
      .map((x) => placeCount(x.d, x.place));
    return {
      ...base,
      answer: String(number),
      swap: swapped == null ? undefined : String(swapped),
      zeroSlip: noZeros !== number ? String(noZeros) : undefined,
      choices: bigOptions(
        number,
        [noZeros, swapped, kind === "read" ? sum : shift, shift, number + 10 ** between(0, digits.length - 1, random)],
        config.choices,
        random,
      ),
      chips: chips.map((x) => x.text),
      speech: kind === "compose" ? chips.map((x) => x.speech).join(", ") : undefined,
      explain: placesExplain(number),
      cue:
        kind === "compose"
          ? `Vorlesen: ${chips.map((x) => x.text).join(", ")}`
          : "Vorlesen: Welche Zahl steht in der Stellentafel?",
    };
  }

  const between = (min, max, random) => min + Math.floor(random() * (max - min + 1));
  const placeOf = (n) => ({ tens: Math.floor(n / 10), ones: n % 10 });
  function placeExplain(n) {
    const { tens, ones } = placeOf(n);
    return {
      text: `${n} = ${tens} Zehner und ${ones} Einer.`,
      speech: `${capitalize(numberWord(n))} sind ${countWord(tens)} Zehner und ${countWord(ones)} Einer.`,
    };
  }
  /*
   * Typical mistakes make the best distractors: swapped digits (74 for 47),
   * every piece counted as a one (4 + 7 = 11), one ten or one one off.
   * "forced" distractors are always included.
   */
  function numberChoices(n, forced, count, random) {
    const { tens, ones } = placeOf(n);
    return numberOptions(
      n,
      forced,
      [n + 1, n - 1, n + 10, n - 10, tens + ones, ones * 10 + tens],
      count,
      random,
    );
  }
  /*
   * Answer, forced typical mistakes, then distractors from the pool (1 to
   * "max", 100 by default).
   * Near the ends of the number range the pool can run short; then the
   * closest free numbers fill up (never one of "exclude", e.g. shown ones).
   */
  function numberOptions(answer, forced, pool, count, random, exclude = [], max = 100) {
    const free = (x) =>
      Number.isInteger(x) && x >= 1 && x <= max && x !== answer && !exclude.includes(x);
    const must = [
      ...new Set(forced.filter((x) => Number.isInteger(x) && x >= 0 && x !== answer)),
    ].slice(0, count - 1);
    const rest = shuffle(
      [...new Set(pool.filter(free))].filter((x) => !must.includes(x)),
      random,
    );
    for (let k = 1; must.length + rest.length < count - 1 && k < 100; k++)
      for (const x of [answer + k, answer - k])
        if (free(x) && !must.includes(x) && !rest.includes(x)) rest.push(x);
    return shuffle([answer, ...must, ...rest.slice(0, count - 1 - must.length)], random).map(
      String,
    );
  }
  const sign = (n) => (n < 0 ? "−" : "+");
  const signWord = (n) => (n < 0 ? "minus" : "plus");
  // "34 + 10 = 44." with the spoken twin.
  function sumExplain(from, delta, result) {
    return {
      text: `${formatNumber(from)} ${sign(delta)} ${formatNumber(Math.abs(delta))} = ${formatNumber(result)}.`,
      speech: `${capitalize(numberWord(from))} ${signWord(delta)} ${numberWord(Math.abs(delta))} ist ${numberWord(result)}.`,
    };
  }
  /*
   * Rhyme families for "Reime finden": [icon, word] pairs that rhyme with
   * each other and with no word of another family. Every icon is unique and
   * shows what a five-year-old would call it; the words are spoken anyway.
   */
  const RHYME_WORDS = [
    [["🐭", "Maus"], ["🏠", "Haus"]],
    [["🐶", "Hund"], ["👄", "Mund"]],
    [["👖", "Hose"], ["🌹", "Rose"], ["🥫", "Dose"]],
    [["🍵", "Tee"], ["🧚", "Fee"], ["☘️", "Klee"]],
    [["🦵", "Bein"], ["🐷", "Schwein"], ["🪨", "Stein"]],
    [["🐄", "Kuh"], ["👟", "Schuh"]],
    [["🍦", "Eis"], ["⭕", "Kreis"], ["🍚", "Reis"]],
    [["🐐", "Ziege"], ["🪰", "Fliege"]],
    [["🧦", "Socke"], ["🔔", "Glocke"]],
    [["🐋", "Wal"], ["🧣", "Schal"]],
    [["🐓", "Hahn"], ["🦷", "Zahn"]],
    [["🪱", "Wurm"], ["🗼", "Turm"]],
    [["🍝", "Nudel"], ["🐩", "Pudel"]],
    [["👓", "Brille"], ["🦗", "Grille"]],
    [["👑", "Krone"], ["🍋", "Zitrone"]],
    [["🚀", "Rakete"], ["🎺", "Trompete"]],
    [["🍞", "Brot"], ["⛵", "Boot"]],
    [["👂", "Ohr"], ["🥅", "Tor"]],
    [["🚌", "Bus"], ["🥜", "Nuss"]],
    [["⛺", "Zelt"], ["💰", "Geld"]],
    [["🐰", "Hase"], ["👃", "Nase"]],
    [["🦔", "Igel"], ["🪞", "Spiegel"]],
    [["🍌", "Banane"], ["🚩", "Fahne"]],
    [["🧒", "Kind"], ["🌬️", "Wind"]],
    [["🕊️", "Taube"], ["🍇", "Traube"]],
    [["🌉", "Brücke"], ["🦟", "Mücke"]],
  ];
  // The first sound as heard: Schuh, Stein and Spiegel all start with "sch".
  const firstSound = (word) => (/^s[ctp]/i.test(word) ? "sch" : word[0].toLowerCase());
  // Syllables are separated by "-"; every syllable has at least two letters,
  // so the voice never has to say a single letter.
  const SYLLABLE_WORDS = [
    ["🐶", "Hund"], ["🐭", "Maus"], ["⚽", "Ball"], ["🐑", "Schaf"], ["🌳", "Baum"], ["🏠", "Haus"],
    ["🌙", "Mond"], ["🐟", "Fisch"], ["🐮", "Kuh"], ["🍞", "Brot"], ["⭐", "Stern"], ["🚆", "Zug"],
    ["🚌", "Bus"], ["🎩", "Hut"],
    ["🐱", "Kat-ze"], ["☀️", "Son-ne"], ["☁️", "Wol-ke"], ["🌼", "Blu-me"], ["🍰", "Ku-chen"],
    ["🍐", "Bir-ne"], ["🦁", "Lö-we"], ["🐯", "Ti-ger"], ["🦓", "Ze-bra"], ["🌹", "Ro-se"],
    ["👃", "Na-se"], ["🛋️", "So-fa"], ["🍎", "Ap-fel"], ["🚲", "Fahr-rad"], ["🐰", "Ha-se"],
    ["☕", "Tas-se"], ["🎻", "Gei-ge"], ["🖌️", "Pin-sel"], ["⛄", "Schnee-mann"], ["🐪", "Ka-mel"],
    ["🍌", "Ba-na-ne"], ["🍅", "To-ma-te"], ["🚀", "Ra-ke-te"], ["🍉", "Me-lo-ne"], ["🦒", "Gi-raf-fe"],
    ["🐧", "Pin-gu-in"], ["🐊", "Kro-ko-dil"], ["☎️", "Te-le-fon"], ["🦜", "Pa-pa-gei"],
    ["🦋", "Schmet-ter-ling"], ["🥕", "Ka-rot-te"], ["🚁", "Hub-schrau-ber"], ["🍔", "Ham-bur-ger"],
    ["🍫", "Scho-ko-la-de"], ["🛁", "Ba-de-wan-ne"], ["🌈", "Re-gen-bo-gen"], ["🌻", "Son-nen-blu-me"],
    ["🐞", "Ma-ri-en-kä-fer"], ["🚂", "Lo-ko-mo-ti-ve"], ["🚒", "Feu-er-wehr-au-to"],
  ];
  /*
   * Words with a hard-sounding ending: [icon, word, lengthened form, kind].
   * The written ending is the last letter; lengthening makes it audible.
   */
  const EXTEND_WORDS = [
    ["🐶", "Hund", "Hunde", "noun"], ["🌙", "Mond", "Monde", "noun"], ["🧒", "Kind", "Kinder", "noun"],
    ["✋", "Hand", "Hände", "noun"], ["🌲", "Wald", "Wälder", "noun"], ["🖼️", "Bild", "Bilder", "noun"],
    ["🐴", "Pferd", "Pferde", "noun"], ["👕", "Hemd", "Hemden", "noun"], ["🚲", "Fahrrad", "Fahrräder", "noun"],
    ["🍞", "Brot", "Brote", "noun"], ["🎩", "Hut", "Hüte", "noun"], ["⛺", "Zelt", "Zelte", "noun"],
    ["⛵", "Boot", "Boote", "noun"], ["📦", "Paket", "Pakete", "noun"], ["🥗", "Salat", "Salate", "noun"],
    ["🐘", "Elefant", "Elefanten", "noun"],
    ["⛰️", "Berg", "Berge", "noun"], ["🚆", "Zug", "Züge", "noun"], ["✈️", "Flugzeug", "Flugzeuge", "noun"],
    ["🏰", "Burg", "Burgen", "noun"], ["🛤️", "Weg", "Wege", "noun"],
    ["🎁", "Geschenk", "Geschenke", "noun"], ["🥤", "Getränk", "Getränke", "noun"],
    ["🧺", "Korb", "Körbe", "noun"], ["🦹", "Dieb", "Diebe", "noun"], ["🪄", "Zauberstab", "Zauberstäbe", "noun"],
    ["🔭", "Teleskop", "Teleskope", "noun"], ["🔬", "Mikroskop", "Mikroskope", "noun"],
    ["🟡", "gelb", "gelbe", "adjective"], ["🔵", "rund", "runde", "adjective"], ["🐗", "wild", "wilde", "adjective"],
    ["🧊", "kalt", "kalte", "adjective"], ["📢", "laut", "laute", "adjective"], ["🎨", "bunt", "bunte", "adjective"],
    ["💖", "lieb", "liebe", "adjective"], ["🦉", "klug", "kluge", "adjective"], ["💪", "stark", "starke", "adjective"],
    ["🤒", "krank", "kranke", "adjective"], ["🦛", "plump", "plumpe", "adjective"],
  ];
  /*
   * Lengthening with a noun (workbook page "Wir üben richtig schreiben":
   * "Wasser → flüssi g/k → das flüssige Wasser"): [icon, adjective, article,
   * noun]. With der, die or das the adjective gets an e, so the ending can be
   * heard. Many end in -ig; "weit" and "breit" end in t either way.
   */
  const EXTEND_PHRASES = [
    ["💧", "flüssig", "das", "Wasser"], ["🛤️", "breit", "der", "Weg"], ["🤒", "krank", "das", "Kind"],
    ["🏙️", "fremd", "die", "Stadt"], ["👧", "mutig", "das", "Mädchen"], ["👖", "weit", "die", "Hose"],
    ["🤡", "lustig", "der", "Clown"], ["🦉", "klug", "die", "Eule"], ["🐻", "stark", "der", "Bär"],
    ["🐭", "flink", "die", "Maus"], ["🦁", "wild", "der", "Löwe"], ["🏰", "alt", "die", "Burg"],
    ["🍦", "kalt", "das", "Eis"], ["🎈", "rund", "der", "Ballon"], ["🎨", "bunt", "das", "Bild"],
    ["🍋", "gelb", "die", "Zitrone"], ["🐞", "winzig", "der", "Käfer"], ["🦒", "riesig", "die", "Giraffe"],
    ["☀️", "sonnig", "der", "Tag"], ["😢", "traurig", "der", "Junge"], ["🧸", "lieb", "der", "Teddy"],
    ["🍬", "klebrig", "das", "Bonbon"], ["🐘", "plump", "der", "Elefant"],
  ];
  /*
   * Spelling detective: [icon, word with the [gap], related word]. The
   * other choice comes from the rule (nn ↔ n, ie ↔ i, ck ↔ k, tz ↔ z,
   * ä ↔ e, äu ↔ eu, ss ↔ ß, dass ↔ das). Choices are never spoken.
   */
  const SPELL_WORDS = {
    double: [
      ["☀️", "So[nn]e"], ["⚽", "Ba[ll]"], ["🍽️", "Te[ll]er"], ["🪆", "Pu[pp]e"], ["💧", "Wa[ss]er"],
      ["☕", "Ta[ss]e"], ["🧳", "Ko[ff]er"], ["🛏️", "Be[tt]"], ["🚢", "Schi[ff]"], ["👓", "Bri[ll]e"],
      ["🧶", "Wo[ll]e"], ["🍲", "Su[pp]e"], ["🌲", "Ta[nn]e"], ["🔨", "Ha[mm]er"], ["🍳", "Pfa[nn]e"],
      ["🐒", "A[ff]e"], ["🥄", "Lö[ff]el"], ["🧈", "Bu[tt]er"], ["🛴", "Ro[ll]er"], ["", "Mu[tt]er"],
      ["", "Ka[mm]"], ["", "Hi[mm]el"], ["", "So[mm]er"], ["", "Zi[mm]er"], ["", "Ka[nn]e"],
      ["👖", "Ho[s]e"], ["👃", "Na[s]e"], ["🌹", "Ro[s]e"], ["🐰", "Ha[s]e"], ["🥫", "Do[s]e"],
      ["🫏", "E[s]el"], ["👑", "Kro[n]e"], ["🏫", "Schu[l]e"], ["🍅", "Toma[t]e"], ["", "Na[m]e"],
      ["", "Ta[f]el"], ["", "O[f]en"],
    ],
    ie: [
      ["🐝", "B[ie]ne"], ["✉️", "Br[ie]f"], ["🪞", "Sp[ie]gel"], ["🐐", "Z[ie]ge"], ["🪰", "Fl[ie]ge"],
      ["🎲", "Sp[ie]l"], ["🦹", "D[ie]b"], ["📄", "Pap[ie]r"], ["", "T[ie]r"],
      ["", "v[ie]l"], ["", "W[ie]se"], ["", "R[ie]se"], ["", "Kn[ie]"],
      ["🧒", "K[i]nd"], ["🐟", "F[i]sch"], ["🖼️", "B[i]ld"], ["💡", "L[i]cht"], ["🥛", "M[i]lch"],
      ["💍", "R[i]ng"], ["🍒", "K[i]rsche"], ["🎪", "Z[i]rkus"], ["🍄", "P[i]lz"], ["✏️", "St[i]ft"],
      ["", "T[i]sch"], ["", "W[i]nd"], ["", "K[i]ste"],
    ],
    ck: [
      ["🧥", "Ja[ck]e"], ["🔔", "Glo[ck]e"], ["🧦", "So[ck]e"], ["🐌", "Schne[ck]e"], ["🌉", "Brü[ck]e"],
      ["⏰", "We[ck]er"], ["🔌", "Ste[ck]er"], ["🦟", "Mü[ck]e"], ["", "De[ck]e"], ["", "Zu[ck]er"],
      ["", "Bä[ck]er"], ["", "Rü[ck]en"],
      ["☁️", "Wol[k]e"], ["🥁", "Pau[k]e"], ["🥒", "Gur[k]e"], ["🪝", "Ha[k]en"], ["👻", "Spu[k]"],
      ["", "On[k]el"], ["", "Schau[k]el"], ["", "Ban[k]"], ["", "Schran[k]"],
    ],
    tz: [
      ["🐱", "Ka[tz]e"], ["🧢", "Mü[tz]e"], ["🐦", "Spa[tz]"], ["🥵", "Hi[tz]e"], ["⚡", "Bli[tz]"],
      ["🐾", "Ta[tz]e"], ["🥅", "Ne[tz]"], ["💉", "Spri[tz]e"], ["", "Pfü[tz]e"], ["", "Pla[tz]"],
      ["", "Wi[tz]"], ["", "Sa[tz]"],
      ["❤️", "Her[z]"], ["🪵", "Hol[z]"], ["🧂", "Sal[z]"], ["🍄", "Pil[z]"], ["🕯️", "Ker[z]e"],
      ["🥨", "Bre[z]el"], ["🌾", "Wei[z]en"], ["", "Wur[z]el"], ["", "Schmer[z]"], ["", "Hei[z]ung"],
    ],
    ae: [
      ["🌳", "B[äu]me", "Baum"], ["🏠", "H[äu]ser", "Haus"], ["🐭", "M[äu]se", "Maus"],
      ["", "Tr[äu]me", "Traum"], ["", "Z[äu]ne", "Zaun"], ["", "l[äu]ft", "laufen"],
      ["", "R[ä]der", "Rad"], ["", "H[ä]nde", "Hand"], ["", "Gl[ä]ser", "Glas"], ["", "Bl[ä]tter", "Blatt"],
      ["", "W[ä]lder", "Wald"], ["", "L[ä]nder", "Land"], ["", "K[ä]lte", "kalt"], ["", "B[ä]cker", "backen"],
      ["", "F[ä]hre", "fahren"], ["", "N[ä]chte", "Nacht"], ["", "G[ä]rten", "Garten"], ["", "B[ä]lle", "Ball"],
      ["", "F[e]der"], ["", "F[e]nster"], ["", "H[e]ft"], ["", "K[e]tte"], ["", "B[e]cher"], ["", "M[e]sser"],
      ["", "N[e]st"], ["", "W[e]lt"], ["", "F[e]ld"],
      ["", "t[eu]er"], ["", "F[eu]er"], ["", "Fr[eu]nd"], ["", "Kr[eu]z"], ["", "B[eu]tel"], ["", "n[eu]n"],
    ],
    ss: [
      ["🦶", "Fu[ß]"], ["", "Stra[ß]e"], ["", "Spa[ß]"], ["", "Gru[ß]"], ["", "Klo[ß]"], ["", "gro[ß]"],
      ["", "So[ß]e"], ["", "Flo[ß]"], ["", "hei[ß]"], ["", "wei[ß]"], ["", "Strau[ß]"], ["", "drau[ß]en"],
      ["", "sü[ß]"], ["", "flie[ß]en"],
      ["💧", "Wa[ss]er"], ["", "Ki[ss]en"], ["🔑", "Schlü[ss]el"], ["", "Kla[ss]e"], ["", "Flu[ss]"],
      ["🏰", "Schlo[ss]"], ["", "Nu[ss]"], ["", "na[ss]"], ["", "e[ss]en"], ["", "be[ss]er"],
      ["", "Me[ss]er"], ["", "Fa[ss]"],
    ],
    // Sentences: das (dieses, welches would fit) or dass (a joining word).
    dass: [
      ["", "Ich hoffe, [dass] du morgen kommst."], ["", "Ich glaube, [dass] es gleich regnet."],
      ["", "Weißt du, [dass] Momo Möhren mag?"], ["", "Mama sagt, [dass] wir jetzt gehen."],
      ["", "Ich finde es schön, [dass] du da bist."], ["", "Es ist gut, [dass] wir Zeit haben."],
      ["", "Tim freut sich, [dass] die Sonne scheint."],
      ["", "Ich sehe [das] Pferd auf der Wiese."], ["", "Wo ist [das] Buch von Lena?"],
      ["", "Momo frisst [das] frische Gras."], ["", "Hier ist ein Kind, [das] laut lacht."],
      ["", "Ich mag [das] Bild an der Wand."], ["", "Das ist das Auto, [das] so schnell fährt."],
      ["", "Wir kaufen [das] große Eis."],
    ],
  };
  /*
   * Words ending in -el, -en, -er, split into syllables (workbook page
   * "Wörter mit -el, -en, -er am Ende"): [icon or "", "Vo-gel", kind]. Every
   * syllable has two letters or more, so Momo can clap the word with the
   * voice. Kinds: noun, other (verbs, adjectives, small words), long.
   */
  const ENDING_WORDS = [
    ["🐦", "Vo-gel"], ["🍎", "Ap-fel"], ["🚦", "Am-pel"], ["🍴", "Ga-bel"], ["🪡", "Na-del"],
    ["🐚", "Mu-schel"], ["🧅", "Zwie-bel"], ["🥄", "Löf-fel"], ["🔑", "Schlüs-sel"], ["🪞", "Spie-gel"],
    ["🥨", "Bre-zel"], ["🎲", "Wür-fel"], ["🖌️", "Pin-sel"], ["🧥", "Man-tel"], ["🔮", "Ku-gel"],
    ["", "Ta-fel"], ["", "Ne-bel"], ["", "Him-mel"], ["", "In-sel"], ["", "Flü-gel"],
    ["", "Schau-kel"], ["", "Wur-zel"], ["", "On-kel"], ["", "De-ckel"],
    ["🌧️", "Re-gen"], ["🍰", "Ku-chen"], ["🧹", "Be-sen"], ["🚃", "Wa-gen"], ["🎒", "Ran-zen"],
    ["🦴", "Kno-chen"], ["🪝", "Ha-ken"], ["🛷", "Schlit-ten"], ["⛲", "Brun-nen"], ["🧵", "Fa-den"],
    ["", "Bo-den"], ["", "Gar-ten"], ["", "Kis-sen"], ["", "Ha-fen"], ["", "Ra-sen"],
    ["", "La-den"], ["", "Ma-gen"], ["", "Rü-cken"],
    ["🐞", "Kä-fer"], ["🍽️", "Tel-ler"], ["🪟", "Fens-ter"], ["🔨", "Ham-mer"], ["🧳", "Kof-fer"],
    ["🪣", "Ei-mer"], ["🧈", "But-ter"], ["💧", "Was-ser"], ["🔪", "Mes-ser"], ["🐯", "Ti-ger"],
    ["⏰", "We-cker"], ["🪜", "Lei-ter"], ["🪶", "Fe-der"], ["🩹", "Pflas-ter"], ["🤒", "Fie-ber"],
    ["", "Bru-der"], ["", "Fei-er"], ["", "Kör-per"], ["", "Zu-cker"], ["", "Som-mer"],
    ["", "Win-ter"], ["", "Bau-er"],
    ["", "le-sen", "other"], ["", "sa-gen", "other"], ["", "ko-chen", "other"], ["", "lau-fen", "other"],
    ["", "ma-len", "other"], ["", "sin-gen", "other"], ["", "dun-kel", "other"], ["", "sau-ber", "other"],
    ["", "mun-ter", "other"], ["", "lei-der", "other"], ["", "wie-der", "other"], ["", "hin-ter", "other"],
    ["", "un-ten", "other"], ["", "un-ter", "other"], ["", "mor-gen", "other"], ["", "im-mer", "other"],
    ["", "sie-ben", "other"], ["", "hin-ten", "other"],
    ["", "Re-gen-bo-gen", "long"], ["", "Kar-tof-fel", "long"], ["", "Zau-be-rer", "long"],
    ["", "Sonn-tag-mor-gen", "long"], ["", "Ta-schen-mes-ser", "long"], ["", "Kin-der-gar-ten", "long"],
  ]
    .map(([icon, split, kind = "noun"]) => {
      const syllables = split.split("-");
      const word = syllables.join("");
      return { icon, word, syllables, kind, end: word.slice(-2), stem: word.slice(0, -2) };
    });
  // Stems that make a word with two of the endings (unten – unter, Regen –
  // Regel, Hafen – Hafer, Messer – messen). Without a picture the gap would
  // have two right cards, so these words are only asked as whole words.
  const ENDING_TWINS = new Set([
    "Regen", "Hafen", "Rasen", "Laden", "Magen", "Leiter", "Messer", "Wecker", "Zucker", "Deckel", "Bauer",
    "Brezel", "Gabel", "Nebel", "Würfel", "leider", "unten", "unter", "hinten", "hinter",
  ]);
  const ENDING_TIPS = {
    // Example words for the three endings; the endings themselves are not spoken.
    ending: {
      text: "Sprich das Wort langsam in Silben und hör auf das Ende: wie bei Vogel, Regen oder Käfer?",
      speech: "Sprich das Wort langsam in Silben und hör genau auf das Ende. Klingt es wie bei Vogel, wie bei Regen oder wie bei Käfer?",
    },
    word: {
      text: "Jede Silbe braucht einen Selbstlaut: Re-gen. Sprich das Wort langsam in Silben.",
      speech: "Jede Silbe braucht einen Selbstlaut. Sprich das Wort langsam in Silben und klatsche dazu.",
    },
  };
  // The other spelling for the gap, by rule.
  const SPELL_TWINS = {
    ie: "i", i: "ie", ck: "k", k: "ck", tz: "z", z: "tz", ä: "e", e: "ä", äu: "eu", eu: "äu",
    ss: "ß", ß: "ss", das: "dass", dass: "das",
  };
  const SPELL_VOWELS = "aeiouäöü";
  const SPELL_DIPHTHONGS = ["ei", "ai", "au", "eu", "äu"];
  // Hints per rule; the voice never gets the letters.
  const SPELL_TIPS = {
    double: {
      text: "Sprich das Wort langsam. Ist der Selbstlaut vor der Lücke kurz, kommt oft ein doppelter Mitlaut.",
      speech: "Sprich das Wort langsam. Ist der Selbstlaut vor der Lücke kurz, kommt oft ein doppelter Mitlaut.",
    },
    ie: {
      text: "Hör genau: Klingt der Laut in der Lücke lang, schreibt man meistens ie. Kurz: nur i.",
      speech: "Hör genau: Klingt der Laut in der Lücke lang oder kurz?",
    },
    ck: {
      text: "Kurzer Selbstlaut davor: ck. Nach einem Mitlaut, nach au, ei, eu oder einem langen Selbstlaut: nur k.",
      speech: "Ist der Selbstlaut davor kurz, schreibt man doppelt. Nach einem Mitlaut, nach einem Zwielaut oder einem langen Selbstlaut nie.",
    },
    tz: {
      text: "Kurzer Selbstlaut davor: tz. Nach einem Mitlaut, nach au, ei, eu oder einem langen Selbstlaut: nur z.",
      speech: "Ist der Selbstlaut davor kurz, schreibt man doppelt. Nach einem Mitlaut, nach einem Zwielaut oder einem langen Selbstlaut nie.",
    },
    ae: {
      text: "Such ein verwandtes Wort: Gibt es eins mit a oder au? Dann schreibt man ä oder äu.",
      speech: "Such ein verwandtes Wort. Kennst du eins, das ähnlich klingt?",
    },
    ss: {
      text: "Kurzer Selbstlaut davor: ss. Langer Selbstlaut oder au, ei, eu davor: ß.",
      speech: "Sprich das Wort langsam. Ist der Laut vor der Lücke kurz oder lang?",
    },
    dass: {
      text: "Kannst du „dieses“ oder „welches“ einsetzen? Dann schreibt man das, sonst dass.",
      speech: "Kannst du dieses oder welches einsetzen?",
    },
  };

  /*
   * Word types. Words: [icon, word, type, probe]. The probe proves the type:
   * "der Hund", "ich laufe", "sehr groß".
   */
  const WORD_TYPES = {
    N: { name: "Nomen", rule: "Nomen sind Namen für Menschen, Tiere, Pflanzen und Dinge. Man schreibt sie groß." },
    V: { name: "Verb", rule: "Verben sagen, was jemand tut oder was geschieht." },
    A: { name: "Adjektiv", rule: "Adjektive sagen, wie etwas ist." },
    P: { name: "Pronomen", rule: "Pronomen wie ich, du, er, sie, es, wir, ihr stehen für Personen oder Dinge." },
    R: { name: "Artikel", rule: "Artikel wie der, die, das, ein, eine stehen vor einem Nomen." },
  };
  // Nouns with article, plural and group (person, animal, thing, plant; null =
  // food, which fits more than one group). Every icon is unique. Plurals equal
  // to the singular (Mädchen) are never asked as plural tasks.
  const NOUNS = [
    ["🧒", "das", "Kind", "Kinder", "person"], ["👦", "der", "Junge", "Jungen", "person"],
    ["👧", "das", "Mädchen", "Mädchen", "person"], ["🤴", "der", "König", "Könige", "person"],
    ["👸", "die", "Prinzessin", "Prinzessinnen", "person"], ["👵", "die", "Oma", "Omas", "person"],
    ["👴", "der", "Opa", "Opas", "person"], ["🧑‍🍳", "der", "Koch", "Köche", "person"],
    ["🧑‍⚕️", "der", "Arzt", "Ärzte", "person"], ["👮", "der", "Polizist", "Polizisten", "person"],
    ["🧑‍🏫", "die", "Lehrerin", "Lehrerinnen", "person"], ["🧙", "der", "Zauberer", "Zauberer", "person"],
    ["🐶", "der", "Hund", "Hunde", "animal"], ["🐱", "die", "Katze", "Katzen", "animal"],
    ["🐴", "das", "Pferd", "Pferde", "animal"], ["🐭", "die", "Maus", "Mäuse", "animal"],
    ["🐟", "der", "Fisch", "Fische", "animal"], ["🐦", "der", "Vogel", "Vögel", "animal"],
    ["🐄", "die", "Kuh", "Kühe", "animal"], ["🐑", "das", "Schaf", "Schafe", "animal"],
    ["🐷", "das", "Schwein", "Schweine", "animal"], ["🐸", "der", "Frosch", "Frösche", "animal"],
    ["🦆", "die", "Ente", "Enten", "animal"], ["🐰", "der", "Hase", "Hasen", "animal"],
    ["🦁", "der", "Löwe", "Löwen", "animal"], ["🐻", "der", "Bär", "Bären", "animal"],
    ["🐝", "die", "Biene", "Bienen", "animal"], ["🐘", "der", "Elefant", "Elefanten", "animal"],
    ["🏠", "das", "Haus", "Häuser", "thing"], ["⚽", "der", "Ball", "Bälle", "thing"],
    ["📖", "das", "Buch", "Bücher", "thing"], ["🚗", "das", "Auto", "Autos", "thing"],
    ["🚆", "der", "Zug", "Züge", "thing"], ["👕", "das", "Hemd", "Hemden", "thing"],
    ["🖼️", "das", "Bild", "Bilder", "thing"], ["🧺", "der", "Korb", "Körbe", "thing"],
    ["🚦", "die", "Ampel", "Ampeln", "thing"], ["🎩", "der", "Hut", "Hüte", "thing"],
    ["🛏️", "das", "Bett", "Betten", "thing"], ["🪑", "der", "Stuhl", "Stühle", "thing"],
    ["☕", "die", "Tasse", "Tassen", "thing"], ["🔑", "der", "Schlüssel", "Schlüssel", "thing"],
    ["⛵", "das", "Boot", "Boote", "thing"], ["🧤", "der", "Handschuh", "Handschuhe", "thing"],
    ["🥚", "das", "Ei", "Eier", "thing"], ["🧦", "die", "Socke", "Socken", "thing"],
    ["✏️", "der", "Stift", "Stifte", "thing"], ["🪥", "die", "Zahnbürste", "Zahnbürsten", "thing"],
    ["🌳", "der", "Baum", "Bäume", "plant"], ["🌼", "die", "Blume", "Blumen", "plant"],
    ["🌹", "die", "Rose", "Rosen", "plant"], ["🌷", "die", "Tulpe", "Tulpen", "plant"],
    ["🌲", "die", "Tanne", "Tannen", "plant"], ["🍃", "das", "Blatt", "Blätter", "plant"],
    ["🌻", "die", "Sonnenblume", "Sonnenblumen", "plant"],
    ["🍎", "der", "Apfel", "Äpfel", null], ["🍌", "die", "Banane", "Bananen", null],
    ["🍓", "die", "Erdbeere", "Erdbeeren", null], ["🥕", "die", "Möhre", "Möhren", null],
    ["🍰", "der", "Kuchen", "Kuchen", null],
  ].map(([icon, article, word, plural, group]) => ({ icon, article, word, plural, group }));
  const NOUN_GROUPS = {
    person: { label: "🧑 Person", say: "Person", one: "eine Person", rule: "Personen sind Menschen." },
    animal: { label: "🐾 Tier", say: "Tier", one: "ein Tier", rule: "Tiere leben und bewegen sich selbst." },
    thing: { label: "🧸 Ding", say: "Ding", one: "ein Ding", rule: "Dinge leben nicht." },
    plant: { label: "🌱 Pflanze", say: "Pflanze", one: "eine Pflanze", rule: "Pflanzen wachsen aus der Erde." },
  };
  const indefinite = (article) => (article === "die" ? "eine" : "ein");
  const UMLAUT = { a: "ä", o: "ö", u: "ü", au: "äu", A: "Ä", O: "Ö", U: "Ü", Au: "Äu" };
  // The stressed a, o, u or au as umlaut: Hand → Händ, Haus → Häus, Katze →
  // Kätze. Only a single vowel in the last syllable of the stem (before an
  // ending -e, -el, -er, -en) can change: never Boot (Boöt) or Polizist.
  function withUmlaut(word) {
    const ending = /(e|el|er|en)$/.exec(word);
    const stem = ending ? word.slice(0, ending.index) : word;
    const match = /(?<![aeiouäöüAEIOUÄÖÜ])(Au|au|[aouAOU])(?=[^aeiouäöüy]*$)/.exec(stem);
    return match ? word.slice(0, match.index) + UMLAUT[match[1]] + word.slice(match.index + match[1].length) : word;
  }
  // The plural gets an umlaut the singular does not have (Hand – Hände).
  const newUmlaut = (noun) => /[äöüÄÖÜ]/.test(noun.plural) && !/[äöüÄÖÜ]/.test(noun.word);
  const withoutUmlaut = (word) => word.replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/Ä/g, "A").replace(/Ö/g, "O").replace(/Ü/g, "U");
  /*
   * Plurals as children make them up: the umlaut forgotten (Hande), an umlaut
   * too many (Hünde), the wrong ending (Hunds, Hunden, Hunder). The real
   * plural is never among them.
   */
  function pluralSlips(noun) {
    const s = noun.word;
    const soft = /(e|el|er|en)$/.test(s);
    // No change at all (viele Ente) is a typical slip for words ending in e, el, er, en.
    const endings = s.endsWith("e") ? ["n", "s", ""] : soft ? ["n", "s", ""] : ["e", "en", "er", "s"];
    const first = newUmlaut(noun) ? [withoutUmlaut(noun.plural)] : [];
    const rest = [
      ...endings.map((x) => s + x),
      ...(s.endsWith("e") ? [withUmlaut(s) + "n"] : soft ? [withUmlaut(s)] : [withUmlaut(s) + "e", withUmlaut(s) + "er"]),
    ];
    return { first, rest: rest.filter((x) => x !== noun.plural && (soft || x !== s) && !first.includes(x)) };
  }
  // Singulars made up from a plural: an ending kept (Bilde), the plural itself.
  function singularSlips(noun) {
    const s = noun.word;
    const p = noun.plural;
    return [p.slice(0, -1), newUmlaut(noun) ? withoutUmlaut(p) : null, p, withUmlaut(s), s.endsWith("e") ? null : s + "e", s + "s", s + "en"].filter(
      (x, i, all) => x && x !== s && x.length > 1 && all.indexOf(x) === i,
    );
  }

  const WORDTYPE_WORDS = [
    ["🐶", "Hund", "N", "der Hund"], ["🐱", "Katze", "N", "die Katze"], ["🌳", "Baum", "N", "der Baum"],
    ["🏠", "Haus", "N", "das Haus"], ["⚽", "Ball", "N", "der Ball"], ["🌼", "Blume", "N", "die Blume"],
    ["🚗", "Auto", "N", "das Auto"], ["🍎", "Apfel", "N", "der Apfel"], ["📖", "Buch", "N", "das Buch"],
    ["☀️", "Sonne", "N", "die Sonne"], ["🐟", "Fisch", "N", "der Fisch"], ["👟", "Schuh", "N", "der Schuh"],
    ["🍞", "Brot", "N", "das Brot"], ["⭐", "Stern", "N", "der Stern"], ["☕", "Tasse", "N", "die Tasse"],
    ["🚆", "Zug", "N", "der Zug"], ["🍰", "Kuchen", "N", "der Kuchen"], ["🏫", "Schule", "N", "die Schule"],
    ["🐴", "Pferd", "N", "das Pferd"], ["🛏️", "Bett", "N", "das Bett"],
    ["🏃", "laufen", "V", "ich laufe"], ["🏊", "schwimmen", "V", "ich schwimme"], ["😴", "schlafen", "V", "ich schlafe"],
    ["🥤", "trinken", "V", "ich trinke"], ["🎤", "singen", "V", "ich singe"],
    ["🎨", "malen", "V", "ich male"], ["💃", "tanzen", "V", "ich tanze"], ["😂", "lachen", "V", "ich lache"],
    ["😢", "weinen", "V", "ich weine"], ["🦘", "springen", "V", "ich springe"], ["🍳", "kochen", "V", "ich koche"],
    ["✍️", "schreiben", "V", "ich schreibe"], ["📚", "lesen", "V", "ich lese"], ["🧱", "bauen", "V", "ich baue"],
    ["👋", "winken", "V", "ich winke"], ["🧗", "klettern", "V", "ich klettere"],
    ["🦒", "groß", "A", "sehr groß"], ["🐜", "klein", "A", "sehr klein"], ["🔥", "heiß", "A", "sehr heiß"],
    ["🧊", "kalt", "A", "sehr kalt"], ["🐆", "schnell", "A", "sehr schnell"], ["🐌", "langsam", "A", "sehr langsam"],
    ["🤫", "leise", "A", "sehr leise"], ["💧", "nass", "A", "sehr nass"],
    ["🍬", "süß", "A", "sehr süß"], ["🍋", "sauer", "A", "sehr sauer"], ["🥱", "müde", "A", "sehr müde"],
    ["🤡", "lustig", "A", "sehr lustig"], ["😞", "traurig", "A", "sehr traurig"], ["💡", "hell", "A", "sehr hell"],
    ["🌑", "dunkel", "A", "sehr dunkel"], ["🧸", "weich", "A", "sehr weich"], ["🪨", "hart", "A", "sehr hart"],
    ["💪", "stark", "A", "sehr stark"], ["🔵", "rund", "A", "ganz rund"],
  ];
  /*
   * Sorting into baskets (workbook page "Wir üben richtig schreiben":
   * SCHWESTER • SCHWARZ • SCHNELL …). The words of a group start alike, so
   * only the word type tells them apart; they are shown in capitals.
   */
  const WORDTYPE_SORT = [
    {
      nouns: ["die Schwester", "die Schere", "die Schrift", "der Schnee", "die Schule", "der Schrank", "das Schaf", "der Schuh"],
      adjectives: ["schwarz", "schnell", "schwer", "schlau", "schön", "schief", "schmal"],
    },
    {
      nouns: ["der Stern", "der Stuhl", "die Straße", "der Stein", "der Stift", "der Stiefel"],
      adjectives: ["stark", "still", "steil", "stolz", "streng", "stumpf"],
    },
    {
      nouns: ["der Spiegel", "die Spinne", "das Spiel", "der Spaß", "die Spur", "der Spatz"],
      adjectives: ["spitz", "spät", "spannend", "sparsam", "spaßig"],
    },
    {
      nouns: ["die Klasse", "das Kleid", "die Klingel", "der Klee", "das Klavier", "die Klette"],
      adjectives: ["klein", "klug", "klar", "klebrig", "klitzeklein"],
    },
    {
      nouns: ["die Flasche", "der Fluss", "die Flöte", "die Fliege", "der Flügel", "das Floß"],
      adjectives: ["flach", "flink", "flüssig", "flauschig", "fleißig"],
    },
    {
      nouns: ["das Gras", "der Grill", "die Gruppe", "die Großmutter", "die Grenze", "der Griff"],
      adjectives: ["groß", "grün", "grau", "grob", "grimmig"],
    },
  ];

  /*
   * Sentences with tagged words: [word|type]. "Nv" is a verb used as a noun
   * (das Schwimmen), "Ng" a noun for a feeling or thought (die Freude); both
   * only on the tricky levels.
   */
  const WORDTYPE_SENTENCES = [
    "[Der|R] [Hund|N] [bellt|V] [laut|A].",
    "[Die|R] [kleine|A] [Katze|N] [schläft|V] im Korb.",
    "[Ich|P] [esse|V] [einen|R] [roten|A] [Apfel|N].",
    "[Momo|N] [hüpft|V] [schnell|A] über die Wiese.",
    "[Wir|P] [bauen|V] [eine|R] [große|A] [Burg|N].",
    "[Er|P] [liest|V] [ein|R] [spannendes|A] [Buch|N].",
    "[Die|R] [Sonne|N] [scheint|V] [hell|A].",
    "[Sie|P] [malt|V] [ein|R] [buntes|A] [Bild|N].",
    "[Der|R] [Ball|N] [ist|V] [rund|A].",
    "[Du|P] [trinkst|V] [kalten|A] [Saft|N].",
    "[Das|R] [Pferd|N] [läuft|V] auf der [grünen|A] [Wiese|N].",
    "[Ihr|P] [singt|V] [ein|R] [lustiges|A] [Lied|N].",
    "[Es|P] [ist|V] heute sehr [kalt|A].",
    "[Die|R] [Kinder|N] [spielen|V] [fröhlich|A] im [Garten|N].",
    "[Der|R] [alte|A] [Mann|N] [geht|V] [langsam|A] nach Hause.",
    "[Wir|P] [fahren|V] mit dem [neuen|A] [Fahrrad|N].",
    "[Sie|P] [kocht|V] [eine|R] [heiße|A] [Suppe|N].",
    "[Er|P] [schwimmt|V] im [tiefen|A] [See|N].",
    "Das [Schwimmen|Nv] [macht|V] [großen|A] [Spaß|Ng].",
    "Beim [Lesen|Nv] [bin|V] [ich|P] [leise|A].",
    "Zum [Spielen|Nv] [gehen|V] [wir|P] nach draußen.",
    "Momo [liebt|V] das [Hüpfen|Nv].",
    "Beim [Essen|Nv] [reden|V] [wir|P] über den [Tag|N].",
    "[Die|R] [Freude|Ng] [ist|V] [groß|A].",
    "[Ich|P] [habe|V] [große|A] [Angst|Ng] vor [Gewittern|N].",
    "Das [Malen|Nv] [macht|V] [mich|P] [froh|A].",
  ];

  /*
   * ABC words (workbook pages "Das Abc üben", "Wörter mit -el, -en, -er"):
   * [icon or "", noun]. Icons are unique; no umlauts or ß, so the order is
   * plain ABC order. Words without an icon only appear on levels without
   * pictures.
   */
  const ABC_WORDS = [
    ["🐒", "Affe"], ["🍎", "Apfel"], ["🐜", "Ameise"], ["🚗", "Auto"], ["🍍", "Ananas"], ["💪", "Arm"],
    ["⚓", "Anker"], ["🚦", "Ampel"],
    ["⚽", "Ball"], ["🍌", "Banane"], ["🌳", "Baum"], ["🐝", "Biene"], ["🍞", "Brot"], ["📖", "Buch"],
    ["🚌", "Bus"], ["🌸", "Blume"], ["🧹", "Besen"], ["🛏️", "Bett"], ["🍐", "Birne"], ["⛵", "Boot"],
    ["🥦", "Brokkoli"], ["", "Bauer"], ["", "Boden"], ["", "Bruder"],
    ["🦕", "Dino"], ["🐉", "Drache"], ["🥫", "Dose"], ["🐬", "Delfin"],
    ["🦆", "Ente"], ["🫏", "Esel"], ["🐘", "Elefant"], ["🍦", "Eis"], ["🦉", "Eule"], ["🍓", "Erdbeere"],
    ["🪣", "Eimer"],
    ["🐟", "Fisch"], ["🦊", "Fuchs"], ["🐸", "Frosch"], ["🪶", "Feder"], ["🚲", "Fahrrad"], ["🪟", "Fenster"],
    ["✈️", "Flugzeug"], ["🚩", "Fahne"], ["", "Farbe"], ["", "Feier"],
    ["🦒", "Giraffe"], ["🥒", "Gurke"], ["🍴", "Gabel"], ["🎁", "Geschenk"], ["🔔", "Glocke"], ["🎸", "Gitarre"],
    ["👻", "Gespenst"], ["🦍", "Gorilla"], ["", "Garten"],
    ["🐶", "Hund"], ["🏠", "Haus"], ["🐰", "Hase"], ["❤️", "Herz"], ["🎩", "Hut"], ["🐓", "Hahn"],
    ["📒", "Heft"], ["🍯", "Honig"], ["🔨", "Hammer"], ["🚁", "Hubschrauber"], ["🦈", "Hai"], ["", "Himmel"],
    ["", "Hemd"],
    ["🦔", "Igel"], ["🏝️", "Insel"],
    ["🧥", "Jacke"], ["🪀", "Jojo"],
    ["🐱", "Katze"], ["🐄", "Kuh"], ["🕯️", "Kerze"], ["🥝", "Kiwi"], ["👑", "Krone"], ["🍰", "Kuchen"],
    ["🧳", "Koffer"], ["🐪", "Kamel"], ["🍒", "Kirsche"], ["🥔", "Kartoffel"], ["🦀", "Krebs"], ["🐨", "Koala"],
    ["🍪", "Keks"], ["", "Kind"], ["", "Kleid"],
    ["💡", "Lampe"], ["🪜", "Leiter"], ["🔍", "Lupe"], ["🦙", "Lama"], ["🍭", "Lolli"], ["🚂", "Lok"],
    ["🐭", "Maus"], ["🌙", "Mond"], ["🥛", "Milch"], ["🍉", "Melone"], ["🐚", "Muschel"], ["🌽", "Mais"],
    ["🧲", "Magnet"], ["🔪", "Messer"], ["🎭", "Maske"], ["🎤", "Mikrofon"],
    ["👃", "Nase"], ["🪺", "Nest"], ["🥜", "Nuss"], ["🪡", "Nadel"], ["🍜", "Nudel"], ["", "Nebel"],
    ["👵", "Oma"], ["👴", "Opa"], ["🍊", "Orange"], ["👂", "Ohr"], ["🦦", "Otter"], ["🐙", "Oktopus"],
    ["🐴", "Pferd"], ["🍄", "Pilz"], ["🐧", "Pinguin"], ["🪆", "Puppe"], ["📦", "Paket"], ["🐼", "Panda"],
    ["🦜", "Papagei"], ["🍕", "Pizza"], ["🌴", "Palme"],
    ["🚀", "Rakete"], ["🌹", "Rose"], ["🌧️", "Regen"], ["💍", "Ring"], ["🦭", "Robbe"], ["🐛", "Raupe"],
    ["🌈", "Regenbogen"], ["🤖", "Roboter"], ["🎒", "Ranzen"], ["", "Regal"],
    ["☀️", "Sonne"], ["🐑", "Schaf"], ["🏫", "Schule"], ["⭐", "Stern"], ["🧦", "Socke"], ["✂️", "Schere"],
    ["🥗", "Salat"], ["🛋️", "Sofa"], ["🐌", "Schnecke"], ["🐷", "Schwein"], ["🧼", "Seife"], ["🕷️", "Spinne"],
    ["🍲", "Suppe"], ["🪑", "Stuhl"], ["🛷", "Schlitten"], ["", "Schaukel"],
    ["🐯", "Tiger"], ["🍅", "Tomate"], ["🍽️", "Teller"], ["👜", "Tasche"], ["🌷", "Tulpe"], ["🥁", "Trommel"],
    ["🕊️", "Taube"], ["☕", "Tasse"], ["🍵", "Tee"], ["🚜", "Traktor"], ["", "Tunnel"], ["", "Tafel"],
    ["", "Tisch"],
    ["⌚", "Uhr"], ["🛸", "Ufo"],
    ["🐦", "Vogel"], ["🌋", "Vulkan"], ["🏺", "Vase"],
    ["🐳", "Wal"], ["☁️", "Wolke"], ["🪱", "Wurm"], ["🐺", "Wolf"], ["💧", "Wasser"], ["🌭", "Wurst"],
    ["🧇", "Waffel"], ["🌊", "Welle"], ["🍇", "Weintraube"], ["", "Wagen"],
    ["🦓", "Zebra"], ["🚆", "Zug"], ["🦷", "Zahn"], ["🍋", "Zitrone"], ["⛺", "Zelt"], ["🧅", "Zwiebel"],
    ["🐐", "Ziege"], ["🎪", "Zirkus"],
  ].map(([icon, word]) => ({ icon, word }));

  /*
   * Capital letters (workbook pages "Menschen, Tiere, Pflanzen und Dinge",
   * "Menschen haben Namen"): a capital after the first word marks a noun.
   * Tags: [Lea|E] a name, [Schwimmen|Nv] a verb used as a noun, [Freude|Ng]
   * a feeling or thought. The child sees the sentence in lower case.
   */
  /*
   * Fehler-Detektiv (workbook page "Wir üben richtig schreiben", task 3:
   * "meine schwester schneidet", "flüssike Limonade", "eine Fremde schrift").
   * Phrases written correctly; tagged words may get a mistake: [word|N] a
   * noun, A an adjective, V a verb. (g) marks a letter that is heard clearly
   * only in the lengthened word, given after a second bar when the letter is
   * at the end: [Hun(d)|N|Hunde]. A swapped letter must not make a real word.
   */
  const FIX_PHRASES = [
    "meine [Schwester|N] [schnei(d)et|V]", "die [flüssi(g)e|A] [Limonade|N]", "eine [frem(d)e|A] [Schrift|N]",
    "der [erste|A] [Schnee|N]", "der [Hun(d)|N|Hunde] [bellt|V]", "das [Kin(d)|N|Kinder] [lacht|V]",
    "ein [lusti(g)er|A] [Clown|N]", "ein [run(d)er|A] [Ball|N]", "das [Bil(d)|N|Bilder] [ist|V] [bunt|A]",
    "der [Zu(g)|N|Züge] [fährt|V] [schnell|A]", "die [Bur(g)|N|Burgen] [ist|V] [alt|A]", "ein [gel(b)es|A] [Klei(d)|N|Kleider]",
    "die [flin(k)e|A] [Maus|N]", "das [Bro(t)|N|Brote] [schmeckt|V] [lecker|A]", "der [Ber(g)|N|Berge] [ist|V] [hoch|A]",
    "ein [lie(b)er|A] [Teddy|N]", "die [Han(d)|N|Hände] [ist|V] [kal(t)|A|kalte]", "der [Kor(b)|N|Körbe] [ist|V] [voll|A]",
    "das [Pfer(d)|N|Pferde] [läuft|V] [schnell|A]", "ein [wil(d)er|A] [Löwe|N]", "meine [Schwester|N] [ist|V] [muti(g)|A|mutige]",
    "mein [Freun(d)|N|Freunde] [ist|V] [kran(k)|A|kranke]", "das [Geschen(k)|N|Geschenke] [ist|V] [groß|A]", "der [Die(b)|N|Diebe] [rennt|V] weg",
    "die [klu(g)e|A] [Eule|N]", "ein [star(k)er|A] [Bär|N]", "der [We(g)|N|Wege] [ist|V] [lang|A]",
    "die [Sonne|N] [scheint|V] [hell|A]", "wir [spielen|V] im [Gras|N]", "die [Katze|N] [schläft|V] [ruhi(g)|A|ruhige]",
    "das [Fenster|N] [ist|V] [offen|A]", "ein [gel(b)er|A] [Stern|N] [leuchtet|V]",
  ];
  // "[Hun(d)|N|Hunde]" → { word: "Hund", type: "N", at: 3, long: "Hunde" }.
  function parseFix(phrase) {
    return phrase.split(" ").map((token) => {
      const tagged = token.match(/^\[([^|\]]+)\|(\w)(?:\|([^\]]+))?\]$/);
      if (!tagged) return { word: token, type: null, at: -1, long: null };
      const at = tagged[1].indexOf("(");
      return { word: tagged[1].replace(/[()]/g, ""), type: tagged[2], at, long: tagged[3] || null };
    });
  }
  const FIX_KINDS = {
    small: (x) => x.type === "N",
    big: (x) => x.type === "A" || x.type === "V",
    end: (x) => x.at >= 0,
  };
  function fixWrong(token, kind) {
    if (kind === "small") return token.word[0].toLowerCase() + token.word.slice(1);
    if (kind === "big") return token.word[0].toUpperCase() + token.word.slice(1);
    const letter = token.word[token.at];
    return token.word.slice(0, token.at) + SOUND_TWINS[letter] + token.word.slice(token.at + 1);
  }
  function fixExplain(token, kind) {
    const word = token.word;
    if (kind === "small")
      return { text: `${word} ist ein Nomen: groß.`, speech: [`${word} ist ein Nomen. Nomen schreibt man groß.`] };
    if (kind === "big") {
      const name = token.type === "A" ? "Adjektiv" : "Verb";
      return { text: `${word} ist ein ${name}: klein.`, speech: [`${word} ist ein ${name}. ${name === "Verb" ? "Verben" : "Adjektive"} schreibt man klein.`] };
    }
    // The letter is only played as a sound, never named.
    const letter = token.word[token.at];
    const long = token.long || word;
    return {
      text: token.long ? `${word} – ${long}: Beim Verlängern hört man das ${letter}.` : `${word}: Hier hört man das ${letter}.`,
      speech: [token.long ? `${word}. Verlängert: ${long}. Da hört man es:` : `${word}. Da hört man es:`, { laut: letter.toUpperCase() }],
    };
  }
  function generateFixit(config, previous, random) {
    const phrases = FIX_PHRASES.map((phrase) => ({ phrase, tokens: parseFix(phrase) })).filter(({ phrase, tokens }) => {
      const open = tokens.filter((x) => config.kinds.some((kind) => FIX_KINDS[kind](x)));
      return phrase !== previous?.key && tokens.length <= config.max && tokens.length >= (config.min || 2) && open.length >= config.errors;
    });
    // Every kind of the level equally often: first the kind, then a word.
    let item;
    let errors;
    do {
      item = pick(phrases, random);
      errors = [];
      for (let n = 0; n < config.errors; n++) {
        const free = (kind) => item.tokens.flatMap((x, i) => (FIX_KINDS[kind](x) && !errors.some((e) => e.index === i) ? [i] : []));
        const kinds = config.kinds.filter((kind) => free(kind).length);
        if (!kinds.length) break;
        const kind = pick(kinds, random);
        errors.push({ index: pick(free(kind), random), kind });
      }
    } while (errors.length < config.errors);
    errors.sort((a, b) => a.index - b.index);
    const tokens = item.tokens.map((x, i) => {
      const error = errors.find((e) => e.index === i);
      return { word: x.word, shown: error ? fixWrong(x, error.kind) : x.word, kind: error?.kind || null };
    });
    const parts = errors.map((e) => fixExplain(item.tokens[e.index], e.kind));
    const answers = errors.map((e) => String(e.index));
    return {
      tokens,
      answers,
      taps: tokens.map((_, i) => String(i)),
      kinds: [...new Set(errors.map((e) => e.kind))],
      levelKinds: config.kinds,
      errors: errors.length,
      answer: answers.join(" "),
      key: item.phrase,
      speech: tokens.map((x) => x.word).join(" "),
      explain: { text: parts.map((x) => x.text).join(" "), speech: parts.flatMap((x) => x.speech) },
      cue: `Richtig: „${tokens.map((x) => x.word).join(" ")}“`,
    };
  }
  /*
   * Gegenteile (workbook page "Bist du fit?": flüssig – fest, leise – laut,
   * hart – weich, leicht – schwer). Every word in only one pair.
   */
  const OPPOSITES = [
    [["laut", "📢"], ["leise", "🤫"]], [["hart", "🪨"], ["weich", "🧸"]], [["leicht", "🪶"], ["schwer", "🏋️"]],
    [["flüssig", "💧"], ["fest", "🧊"]], [["groß", "🐘"], ["klein", "🐭"]], [["heiß", "🔥"], ["kalt", "❄️"]],
    [["hell", "☀️"], ["dunkel", "🌑"]], [["voll", "🔋"], ["leer", "🪫"]], [["nass", "💦"], ["trocken", "🏜️"]],
    [["schnell", "🐆"], ["langsam", "🐌"]], [["alt", "👴"], ["jung", "👶"]], [["süß", "🍬"], ["sauer", "🍋"]],
    [["traurig", "😢"], ["fröhlich", "😄"]], [["sauber", "🛁"], ["schmutzig", "🐷"]], [["oben", "⬆️"], ["unten", "⬇️"]],
    [["früh", "🌅"], ["spät", "🌙"]], [["wach", "👀"], ["müde", "😴"]], [["dick", "🎃"], ["dünn", "🥢"]],
  ];
  const aloud = (text) => ({ text, speech: text });
  function generateOpposite(config, previous, random) {
    const icons = Object.fromEntries(OPPOSITES.flat());
    if (config.ask === "pairs") {
      // The workbook's four pairs come first in the pool now and then.
      const pairs = shuffle(OPPOSITES, random)
        .slice(0, config.pairs)
        .map(([a, b]) => [a[0], b[0]]);
      const words = shuffle(pairs.flat(), random);
      return {
        ask: "pairs",
        pairs,
        choices: words,
        answers: words,
        icons,
        picture: Boolean(config.picture),
        answer: pairs.map((x) => x.join("–")).join(" "),
        key: words.join(" "),
        speech: null,
        explain: aloud(pairs.map(([a, b]) => `${a} – ${b}`).join(", ") + "."),
        cue: `Paare: ${pairs.map(([a, b]) => `${a} – ${b}`).join(", ")}`,
      };
    }
    const pair = pick(OPPOSITES.filter((x) => !x.flat().includes(previous?.word)), random);
    const [given, wanted] = shuffle(pair, random).map((x) => x[0]);
    // The other cards come from other pairs, never both words of one pair.
    const others = shuffle(OPPOSITES.filter((x) => x !== pair), random)
      .slice(0, config.choices - 1)
      .map((x) => pick(x, random)[0]);
    const choices = shuffle([wanted, ...others], random);
    return {
      ask: "one",
      word: given,
      icon: icons[given],
      icons,
      answer: wanted,
      choices,
      key: given,
      speech: [`${given}.`, ...choices.map((x) => ({ de: `${x}?`, highlight: `[data-answer="${x}"]` }))],
      explain: aloud(`${given} – ${wanted}: Das sind Gegenteile.`),
      cue: `Wort: „${given}“`,
    };
  }
  /*
   * Adjektive einsetzen (workbook page "Bist du fit?": a wish list, "ein
   * spannendes Buch", "eine süße Torte", "blaue Turnschuhe"). [icon, noun,
   * gender m/f/n/pl, adjective that fits, adjectives that clearly do not].
   */
  const ADJ_ITEMS = [
    ["📖", "Buch", "n", "spannend", ["saftig", "flüssig", "sauer"]],
    ["🎂", "Torte", "f", "süß", ["leise", "spannend", "schnell"]],
    ["💐", "Blumenstrauß", "m", "bunt", ["leise", "sauer", "schnell"]],
    ["👟", "Turnschuhe", "pl", "bequem", ["saftig", "sauer", "flüssig"]],
    ["🍋", "Zitrone", "f", "sauer", ["leise", "spannend", "schnell"]],
    ["🚀", "Rakete", "f", "schnell", ["saftig", "sauer", "weich"]],
    ["🧸", "Teddy", "m", "weich", ["sauer", "spannend", "flüssig"]],
    ["🍉", "Melone", "f", "saftig", ["leise", "spannend", "schnell"]],
    ["🐌", "Schnecke", "f", "langsam", ["sauer", "flüssig", "spannend"]],
    ["🔥", "Feuer", "n", "heiß", ["sauer", "leise", "weich"]],
    ["🧊", "Eiswürfel", "m", "kalt", ["heiß", "saftig", "spannend"]],
    ["🐜", "Ameise", "f", "winzig", ["schwer", "riesig", "flüssig"]],
    ["🎺", "Trompete", "f", "laut", ["saftig", "weich", "sauer"]],
    ["🦒", "Giraffe", "f", "groß", ["winzig", "flüssig", "sauer"]],
    ["🌙", "Mond", "m", "rund", ["sauer", "laut", "saftig"]],
    ["🍯", "Honig", "m", "süß", ["laut", "eckig", "schnell"]],
    ["💡", "Lampe", "f", "hell", ["sauer", "saftig", "langsam"]],
    ["🦔", "Igel", "m", "stachelig", ["glatt", "flüssig", "saftig"]],
    ["🎈", "Luftballon", "m", "leicht", ["schwer", "sauer", "saftig"]],
    ["🪨", "Stein", "m", "hart", ["weich", "saftig", "flüssig"]],
    ["🥛", "Milch", "f", "kalt", ["eckig", "laut", "spannend"]],
    ["🍞", "Brot", "n", "frisch", ["laut", "spannend", "flüssig"]],
    ["🐱", "Kätzchen", "n", "klein", ["riesig", "flüssig", "sauer"]],
    ["🧦", "Socken", "pl", "warm", ["sauer", "flüssig", "schnell"]],
    ["🍒", "Kirschen", "pl", "rot", ["blau", "laut", "eckig"]],
    ["🌻", "Sonnenblume", "f", "gelb", ["blau", "laut", "sauer"]],
    ["🚗", "Auto", "n", "schnell", ["saftig", "sauer", "weich"]],
    ["🛏️", "Bett", "n", "weich", ["sauer", "schnell", "spannend"]],
    ["🐘", "Elefant", "m", "schwer", ["winzig", "flüssig", "sauer"]],
    ["🎵", "Lied", "n", "fröhlich", ["saftig", "eckig", "flüssig"]],
  ];
  const ADJ_GENDER = { m: "der", f: "die", n: "das", pl: "die" };
  // Nominative after ein/eine (none in the plural), or accusative after einen/eine/ein.
  const ADJ_ARTICLE = { nom: { m: "ein", f: "eine", n: "ein", pl: "" }, acc: { m: "einen", f: "eine", n: "ein", pl: "" } };
  const ADJ_ENDING = { nom: { m: "er", f: "e", n: "es", pl: "e" }, acc: { m: "en", f: "e", n: "es", pl: "e" } };
  // sauer → saure, dunkel → dunkle: an e falls out before the ending.
  const ADJ_STEMS = { sauer: "saur", teuer: "teur", dunkel: "dunkl" };
  const adjForm = (base, ending) => (ADJ_STEMS[base] || (base.endsWith("e") ? base.slice(0, -1) : base)) + ending;
  function generateAdjective(config, previous, random) {
    const items = ADJ_ITEMS.map(([icon, noun, gender, word, not]) => ({ icon, noun, gender, word, not })).filter(
      (x) => (config.plural || x.gender !== "pl") && x.noun !== previous?.noun,
    );
    const item = pick(items, random);
    const kase = config.accusative ? "acc" : "nom";
    const article = ADJ_ARTICLE[kase][item.gender];
    const ending = ADJ_ENDING[kase][item.gender];
    const answer = adjForm(item.word, ending);
    const ask = config.ask;
    let choices;
    if (ask === "which")
      choices = [answer, ...shuffle(item.not, random).slice(0, config.choices - 1).map((x) => adjForm(x, ending))];
    else if (ask === "ending") {
      const endings = config.accusative ? ["er", "en", "e", "es"] : ["er", "e", "es"];
      choices = [...new Set(endings.map((x) => adjForm(item.word, x)))];
    } else {
      // Both: the right word with wrong endings, a wrong word with the right one.
      const wrongEnds = shuffle(["er", "e", "es"].filter((x) => adjForm(item.word, x) !== answer), random);
      choices = [answer, ...wrongEnds.map((x) => adjForm(item.word, x)), adjForm(pick(item.not, random), ending)].slice(0, config.choices);
    }
    const phrase = [config.accusative ? "Ich wünsche mir" : "", article, answer, item.noun].filter(Boolean).join(" ");
    const rule = {
      m: `Es heißt der ${item.noun}. Dann sagt man ${config.accusative ? "einen …en" : "ein …er"}.`,
      f: `Es heißt die ${item.noun}. Dann sagt man eine …e.`,
      n: `Es heißt das ${item.noun}. Dann sagt man ein …es.`,
      pl: `Es sind viele ${item.noun}. Dann endet das Adjektiv auf e.`,
    }[item.gender];
    return {
      ask,
      icon: item.icon,
      noun: item.noun,
      gender: item.gender,
      base: item.word,
      article,
      accusative: Boolean(config.accusative),
      answer,
      choices: shuffle(choices, random),
      key: `${item.noun}|${ask}`,
      speech: `${ADJ_GENDER[item.gender]} ${item.noun}`,
      rule,
      explain: { text: `${phrase}. ${ask === "which" ? `${item.noun}: ${item.word}.` : rule}`, speech: `${phrase}.` },
      cue: `Richtig: „${phrase}“`,
    };
  }
  const CAPITAL_SENTENCES = [
    "Der Hund bellt laut.",
    "Die Katze schläft.",
    "Die Blätter werden bunt.",
    "Sie sammeln Kastanien.",
    "Daraus basteln sie lustige Tiere.",
    "Heute feiern wir ein Fest.",
    "Alle backen sich ein Stockbrot.",
    "Der Kürbis ist groß und rund.",
    "Drachen fliegen hoch im Wind.",
    "Heute besucht uns Oma.",
    "Mama kocht eine Suppe.",
    "Im Herbst werden die Tage immer kürzer.",
    "Der Wind bläst kräftig über die Felder.",
    "Wir laufen mit dem Drachen über die Wiese.",
    "Mein Bruder hat einen Ball.",
    "Viele Kinder mögen den Herbst.",
    "Auf dem Tisch liegt ein Apfel.",
    "Im Schulhof brennt ein Lagerfeuer.",
    "Der Igel sucht Futter.",
    "Am Morgen liegt Nebel auf der Wiese.",
    "Der Regen tropft auf das Dach.",
    "Die Lehrerin liest eine Geschichte vor.",
    "Im Wald wachsen viele Pilze.",
    "Ein Eichhörnchen versteckt Nüsse.",
    "Die Vögel fliegen in den Süden.",
    "Papa schenkt mir einen Ballon.",
    "Die Sonne scheint hell.",
    "Das Kind lacht.",
    "Ein Vogel singt schön.",
    "Der Zug fährt schnell.",
    "Wir malen ein Bild.",
    "Die Maus ist klein.",
    "Heute fällt viel Schnee.",
    "Er trinkt kalten Saft.",
    "Sie liest ein Buch.",
    "Die Blume riecht gut.",
    "Wir bauen eine Höhle.",
    "Ich esse gern Nudeln.",
    "Dort wächst ein Baum.",
    "Sie tragen einen Korb.",
    "Die Kinder spielen im Garten.",
    "Der Hase frisst eine Möhre.",
    "Auf der Wiese steht ein Pferd.",
    "Die Katze jagt eine Maus.",
    "Mein Opa liest die Zeitung.",
    "Im Winter bauen wir einen Schneemann.",
    "Der Bus hält vor der Schule.",
    "Die Ente schwimmt auf dem Teich.",
    "In der Pause essen wir unser Brot.",
    "Der Bäcker backt Brot und Kuchen.",
    "Meine Schwester hat einen Hamster.",
    "Am Abend leuchten die Sterne am Himmel.",
    "Die Biene fliegt von Blume zu Blume.",
    "Der Frosch springt in den Teich.",
    "Wir packen Hefte und Stifte in den Ranzen.",
    "Die Bäuerin füttert die Hühner mit Körnern.",
    "[Tom|E] füttert seinen Hund.",
    "[Anni|E] und [Leon|E] bauen eine Burg.",
    "Heute kommt [Sofie|E] zu Besuch.",
    "[Linus|E] fährt mit dem Rad zur Schule.",
    "Wir fahren im Sommer nach [Hamburg|E].",
    "Der Hund von [Maria|E] heißt [Bello|E].",
    "[Mia|E] gibt [Ben|E] einen Stift.",
    "Meine Freundin [Lina|E] wohnt neben uns.",
    "Am Sonntag besucht [Emil|E] seinen Opa.",
    "Die Katze von [Paula|E] schläft im Korb.",
    "[Karl|E] und [Levin|E] sammeln Äpfel im Garten.",
    "[Lea|E] räumt ihr Zimmer auf.",
    "[Paul|E] singt ein Lied.",
    "[Momo|E] frisst gern Möhren.",
    "Heute spielt [Ella|E] mit [Noah|E].",
    "Papa schenkt [Milla|E] einen Ballon.",
    "Unsere Tante wohnt in [Berlin|E].",
    "Mein Freund [Malik|E] hat heute Geburtstag.",
    "[Rosalie|E] malt ein Bild für ihre Oma.",
    "Das [Schwimmen|Nv] macht großen [Spaß|Ng].",
    "Beim [Lesen|Nv] bin ich leise.",
    "Zum [Spielen|Nv] gehen wir nach draußen.",
    "[Momo|E] liebt das [Hüpfen|Nv].",
    "Die [Freude|Ng] ist groß.",
    "Ich habe [Angst|Ng] vor Gewittern.",
    "Beim [Essen|Nv] reden wir über den Tag.",
    "Das [Malen|Nv] macht mich froh.",
    "Nach dem [Turnen|Nv] habe ich großen [Hunger|Ng].",
    "Wir haben viel [Glück|Ng] gehabt.",
    "Zum [Basteln|Nv] brauchen wir Kastanien.",
    "Das [Lachen|Nv] steckt alle an.",
    "Beim [Rechnen|Nv] hilft mir mein Bruder.",
    "Das [Singen|Nv] macht uns [Freude|Ng].",
    "Ich habe eine gute [Idee|Ng].",
    "Der [Mut|Ng] der Maus ist groß.",
    "Vor [Wut|Ng] stampft er auf den Boden.",
    "Zum [Schlafen|Nv] braucht [Momo|E] sein Kissen.",
    "Das [Tanzen|Nv] gefällt mir sehr.",
    "Mein [Traum|Ng] war heute schön.",
    "Nach dem [Baden|Nv] bin ich sauber.",
    "Sie hat großes [Heimweh|Ng].",
    "Beim [Klettern|Nv] passe ich gut auf.",
    "Die [Liebe|Ng] zu Tieren ist wichtig.",
    "Das [Warten|Nv] dauert mir zu lange.",
    "Er hat [Durst|Ng] nach dem [Rennen|Nv].",
  ];

  /*
   * Tenses: [infinitive, ich (present), ich (past), participle, haben or
   * sein, words after the verb, irregular]. Sentences: "Heute spiele ich
   * Fußball." – "Gestern spielte ich Fußball." – "Gestern habe ich Fußball
   * gespielt." – "Morgen werde ich Fußball spielen."
   */
  const TENSE_VERBS = [
    ["spielen", "spiele", "spielte", "gespielt", "habe", "Fußball", false],
    ["malen", "male", "malte", "gemalt", "habe", "ein Bild", false],
    ["kochen", "koche", "kochte", "gekocht", "habe", "Nudeln", false],
    ["bauen", "baue", "baute", "gebaut", "habe", "eine Burg", false],
    ["lachen", "lache", "lachte", "gelacht", "habe", "laut", false],
    ["tanzen", "tanze", "tanzte", "getanzt", "habe", "im Garten", false],
    ["kaufen", "kaufe", "kaufte", "gekauft", "habe", "ein Eis", false],
    ["suchen", "suche", "suchte", "gesucht", "habe", "meinen Ball", false],
    ["machen", "mache", "machte", "gemacht", "habe", "Hausaufgaben", false],
    ["lernen", "lerne", "lernte", "gelernt", "habe", "Englisch", false],
    ["putzen", "putze", "putzte", "geputzt", "habe", "die Zähne", false],
    ["hüpfen", "hüpfe", "hüpfte", "gehüpft", "bin", "über die Pfütze", false],
    ["gehen", "gehe", "ging", "gegangen", "bin", "in die Schule", true],
    ["laufen", "laufe", "lief", "gelaufen", "bin", "schnell", true],
    ["schwimmen", "schwimme", "schwamm", "geschwommen", "bin", "über den See", true],
    ["fahren", "fahre", "fuhr", "gefahren", "bin", "mit dem Rad", true],
    ["kommen", "komme", "kam", "gekommen", "bin", "spät nach Hause", true],
    ["springen", "springe", "sprang", "gesprungen", "bin", "ins Wasser", true],
    ["essen", "esse", "aß", "gegessen", "habe", "einen Apfel", true],
    ["trinken", "trinke", "trank", "getrunken", "habe", "Saft", true],
    ["singen", "singe", "sang", "gesungen", "habe", "ein Lied", true],
    ["lesen", "lese", "las", "gelesen", "habe", "ein Buch", true],
    ["schreiben", "schreibe", "schrieb", "geschrieben", "habe", "einen Brief", true],
    ["sehen", "sehe", "sah", "gesehen", "habe", "einen Vogel", true],
    ["finden", "finde", "fand", "gefunden", "habe", "einen Stein", true],
    ["schlafen", "schlafe", "schlief", "geschlafen", "habe", "lange", true],
    ["helfen", "helfe", "half", "geholfen", "habe", "Oma", true],
    ["werfen", "werfe", "warf", "geworfen", "habe", "den Ball", true],
  ].map(([inf, present, past, part, aux, rest, strong]) => ({ inf, present, past, part, aux, rest, strong }));
  const TENSES = {
    present: { label: "Gegenwart (Präsens)", speech: "Gegenwart, Präsens" },
    past: { label: "Vergangenheit (Präteritum)", speech: "Vergangenheit, Präteritum" },
    perfect: { label: "Perfekt", speech: "Perfekt" },
    future: { label: "Zukunft (Futur)", speech: "Zukunft, Futur" },
  };
  // "Ich spielte Fußball." – sentences without a time word (for naming the tense).
  function tenseSentence(verb, tense, when = "") {
    const start = when ? `${when} ` : "";
    const subject = when ? " ich" : "Ich";
    const lead = (word) => (when ? `${start}${word}${subject}` : `${subject} ${word}`);
    if (tense === "present") return `${lead(verb.present)} ${verb.rest}.`;
    if (tense === "past") return `${lead(verb.past)} ${verb.rest}.`;
    if (tense === "perfect") return `${lead(verb.aux)} ${verb.rest} ${verb.part}.`;
    return `${lead("werde")} ${verb.rest} ${verb.inf}.`;
  }
  // Endings that sound alike at the end of a word.
  const SOUND_TWINS = { d: "t", t: "d", g: "k", k: "g", b: "p", p: "b" };
  const SHOP_ITEMS = [
    { icon: "🍦", word: "Das Eis" },
    { icon: "🥨", word: "Die Brezel" },
    { icon: "🍎", word: "Der Apfel" },
    { icon: "🍬", word: "Das Bonbon" },
    { icon: "✏️", word: "Der Stift" },
    { icon: "🎈", word: "Der Luftballon" },
  ];
  const SET_ICONS = ["🍎", "⭐", "🐞", "🌸", "🍓", "⚽", "🐟", "🦋", "🍄", "🐥"];
  /*
   * Set diagrams: two properties ("rings") and things with [icon, article,
   * word, in ring 1, in ring 2]. Only clear cases, so every thing has one place.
   */
  const TIER = { label: "Tier", icon: "🐾", ask: "Ist es ein Tier?", yes: "ist ein Tier", no: "ist kein Tier" };
  const VENN_SETS = [
    {
      rings: [
        { label: "rot", icon: "🔴", ask: "Ist es rot?", yes: "ist rot", no: "ist nicht rot" },
        { label: "Obst", icon: "🧺", ask: "Ist es Obst?", yes: "ist Obst", no: "ist kein Obst" },
      ],
      items: [
        ["🍎", "der", "Apfel", 1, 1],
        ["🍓", "die", "Erdbeere", 1, 1],
        ["🍒", "die", "Kirsche", 1, 1],
        ["🍅", "die", "Tomate", 1, 0],
        ["🚒", "das", "Feuerwehrauto", 1, 0],
        ["🌹", "die", "Rose", 1, 0],
        ["🐞", "der", "Marienkäfer", 1, 0],
        ["🍌", "die", "Banane", 0, 1],
        ["🍐", "die", "Birne", 0, 1],
        ["🍇", "die", "Traube", 0, 1],
        ["🍋", "die", "Zitrone", 0, 1],
        ["🥦", "der", "Brokkoli", 0, 0],
        ["⚽", "der", "Ball", 0, 0],
        ["🐸", "der", "Frosch", 0, 0],
        ["🌳", "der", "Baum", 0, 0],
      ],
    },
    {
      rings: [
        { label: "kann fliegen", icon: "🪶", ask: "Kann es fliegen?", yes: "kann fliegen", no: "kann nicht fliegen" },
        TIER,
      ],
      items: [
        ["🐦", "der", "Vogel", 1, 1],
        ["🦋", "der", "Schmetterling", 1, 1],
        ["🐝", "die", "Biene", 1, 1],
        ["🦆", "die", "Ente", 1, 1],
        ["✈️", "das", "Flugzeug", 1, 0],
        ["🚁", "der", "Hubschrauber", 1, 0],
        ["🎈", "der", "Luftballon", 1, 0],
        ["🚀", "die", "Rakete", 1, 0],
        ["🐶", "der", "Hund", 0, 1],
        ["🐱", "die", "Katze", 0, 1],
        ["🐢", "die", "Schildkröte", 0, 1],
        ["🐘", "der", "Elefant", 0, 1],
        ["🚗", "das", "Auto", 0, 0],
        ["⚽", "der", "Ball", 0, 0],
        ["🏠", "das", "Haus", 0, 0],
        ["🧸", "der", "Teddy", 0, 0],
      ],
    },
    {
      rings: [
        { label: "im Wasser", icon: "💧", ask: "Ist es im Wasser?", yes: "ist im Wasser", no: "ist nicht im Wasser" },
        TIER,
      ],
      items: [
        ["🐟", "der", "Fisch", 1, 1],
        ["🐳", "der", "Wal", 1, 1],
        ["🐙", "der", "Krake", 1, 1],
        ["🦀", "der", "Krebs", 1, 1],
        ["⛵", "das", "Segelboot", 1, 0],
        ["🚢", "das", "Schiff", 1, 0],
        ["🛶", "das", "Kanu", 1, 0],
        ["🐶", "der", "Hund", 0, 1],
        ["🐴", "das", "Pferd", 0, 1],
        ["🐘", "der", "Elefant", 0, 1],
        ["🐱", "die", "Katze", 0, 1],
        ["🚗", "das", "Auto", 0, 0],
        ["🏠", "das", "Haus", 0, 0],
        ["⚽", "der", "Ball", 0, 0],
        ["🌳", "der", "Baum", 0, 0],
      ],
    },
  ];
  const GRAPH_TOPICS = [
    {
      title: "Lieblingsobst",
      items: [
        { word: "Apfel", plural: "Äpfel", icon: "🍎" },
        { word: "Banane", plural: "Bananen", icon: "🍌" },
        { word: "Erdbeere", plural: "Erdbeeren", icon: "🍓" },
        { word: "Birne", plural: "Birnen", icon: "🍐" },
        { word: "Trauben", plural: "Trauben", icon: "🍇" },
      ],
    },
    {
      title: "Lieblingstiere",
      items: [
        { word: "Hund", plural: "Hunde", icon: "🐶" },
        { word: "Katze", plural: "Katzen", icon: "🐱" },
        { word: "Hase", plural: "Hasen", icon: "🐰" },
        { word: "Pferd", plural: "Pferde", icon: "🐴" },
        { word: "Fisch", plural: "Fische", icon: "🐟" },
      ],
    },
    {
      title: "Lieblingssport",
      items: [
        { word: "Fußball", plural: "Fußball", icon: "⚽" },
        { word: "Schwimmen", plural: "Schwimmen", icon: "🏊" },
        { word: "Tanzen", plural: "Tanzen", icon: "💃" },
        { word: "Judo", plural: "Judo", icon: "🥋" },
        { word: "Turnen", plural: "Turnen", icon: "🤸" },
      ],
    },
  ];
  /*
   * English (grades 1–2): listening first, as in the workbooks (listen and
   * point, colour and say, numbers, patterns, action songs). The English
   * word is spoken by an English voice ({ en: "cat" } in the speech queue);
   * instructions and help stay German. Pictures are emoji; colours and
   * shapes are drawn, so the child never has to read English.
   */
  // [English word, icon, German word, topic]
  const EN_WORDS = [
    ["cat", "🐱", "Katze", "animals"], ["dog", "🐶", "Hund", "animals"], ["mouse", "🐭", "Maus", "animals"],
    ["rabbit", "🐰", "Hase", "animals"], ["bird", "🐦", "Vogel", "animals"], ["fish", "🐟", "Fisch", "animals"],
    ["duck", "🦆", "Ente", "animals"], ["horse", "🐴", "Pferd", "animals"], ["cow", "🐮", "Kuh", "animals"],
    ["pig", "🐷", "Schwein", "animals"], ["frog", "🐸", "Frosch", "animals"], ["lion", "🦁", "Löwe", "animals"],
    ["elephant", "🐘", "Elefant", "animals"], ["monkey", "🐵", "Affe", "animals"], ["bear", "🐻", "Bär", "animals"],
    ["snake", "🐍", "Schlange", "animals"], ["bee", "🐝", "Biene", "animals"], ["goat", "🐐", "Ziege", "animals"],
    ["hen", "🐔", "Huhn", "animals"],
    ["schoolbag", "🎒", "Schulranzen", "school"], ["pencil", "✏️", "Bleistift", "school"], ["book", "📕", "Buch", "school"],
    ["scissors", "✂️", "Schere", "school"], ["ruler", "📏", "Lineal", "school"], ["crayon", "🖍️", "Wachsmalstift", "school"],
    ["pen", "🖊️", "Kuli", "school"],
    ["ball", "⚽", "Ball", "toys"], ["car", "🚗", "Auto", "toys"], ["plane", "✈️", "Flugzeug", "toys"],
    ["train", "🚂", "Zug", "toys"], ["teddy", "🧸", "Teddy", "toys"], ["kite", "🪁", "Drachen", "toys"],
    ["boat", "⛵", "Boot", "toys"], ["robot", "🤖", "Roboter", "toys"], ["balloon", "🎈", "Luftballon", "toys"],
    ["bike", "🚲", "Fahrrad", "toys"],
    ["apple", "🍎", "Apfel", "food"], ["banana", "🍌", "Banane", "food"], ["orange", "🍊", "Orange", "food"],
    ["pear", "🍐", "Birne", "food"], ["strawberry", "🍓", "Erdbeere", "food"], ["grapes", "🍇", "Trauben", "food"],
    ["carrot", "🥕", "Möhre", "food"], ["bread", "🍞", "Brot", "food"], ["cake", "🍰", "Kuchen", "food"],
    ["milk", "🥛", "Milch", "food"], ["egg", "🥚", "Ei", "food"], ["cheese", "🧀", "Käse", "food"],
    ["ice cream", "🍦", "Eis", "food"], ["pizza", "🍕", "Pizza", "food"],
    ["nose", "👃", "Nase", "body"], ["ear", "👂", "Ohr", "body"], ["eye", "👁️", "Auge", "body"],
    ["mouth", "👄", "Mund", "body"], ["hand", "✋", "Hand", "body"], ["foot", "🦶", "Fuß", "body"],
    ["leg", "🦵", "Bein", "body"], ["arm", "💪", "Arm", "body"], ["tooth", "🦷", "Zahn", "body"],
    ["hat", "🎩", "Hut", "clothes"], ["T-shirt", "👕", "T-Shirt", "clothes"], ["shoe", "👟", "Schuh", "clothes"],
    ["sock", "🧦", "Socke", "clothes"], ["dress", "👗", "Kleid", "clothes"], ["coat", "🧥", "Mantel", "clothes"],
    ["trousers", "👖", "Hose", "clothes"], ["scarf", "🧣", "Schal", "clothes"], ["cap", "🧢", "Kappe", "clothes"],
    ["gloves", "🧤", "Handschuhe", "clothes"],
    ["mum", "👩", "Mama", "family"], ["dad", "👨", "Papa", "family"], ["baby", "👶", "Baby", "family"],
    ["grandma", "👵", "Oma", "family"], ["grandpa", "👴", "Opa", "family"], ["girl", "👧", "Mädchen", "family"],
    ["boy", "👦", "Junge", "family"],
    ["sun", "☀️", "Sonne", "nature"], ["moon", "🌙", "Mond", "nature"], ["star", "⭐", "Stern", "nature"],
    ["tree", "🌳", "Baum", "nature"], ["flower", "🌸", "Blume", "nature"], ["house", "🏠", "Haus", "nature"],
    ["cloud", "☁️", "Wolke", "nature"], ["rain", "🌧️", "Regen", "nature"],
  ].map(([en, icon, de, topic]) => ({ en, icon, de, topic }));
  const EN_BY_WORD = Object.fromEntries(EN_WORDS.map((item) => [item.en, item]));
  // Words that sound almost the same: careful listening (cat – hat – cap).
  const EN_SIMILAR = [
    ["cat", "hat", "cap"],
    ["bear", "pear"],
    ["mouse", "mouth", "house"],
    ["boat", "coat", "goat"],
    ["snake", "cake"],
    ["frog", "dog"],
    ["car", "star"],
    ["bee", "tree"],
    ["pen", "hen"],
  ];
  // "stem" takes the German adjective endings (roter Kreis, rotes Herz, rote Sterne).
  const EN_COLOURS = [
    { en: "red", de: "rot", stem: "rot", hex: "#e0383e" },
    { en: "blue", de: "blau", stem: "blau", hex: "#2f6fdf" },
    { en: "yellow", de: "gelb", stem: "gelb", hex: "#f7cf1f" },
    { en: "green", de: "grün", stem: "grün", hex: "#2e9e4f" },
    { en: "orange", de: "orange", stem: "orang", hex: "#f58220" },
    { en: "pink", de: "rosa", hex: "#f48fbf" },
    { en: "purple", de: "lila", hex: "#8e4fc9" },
    { en: "brown", de: "braun", stem: "braun", hex: "#8a5a32" },
    { en: "black", de: "schwarz", stem: "schwarz", hex: "#2b2b2b" },
    { en: "white", de: "weiß", stem: "weiß", hex: "#ffffff" },
  ];
  const EN_SHAPES = [
    { en: "circle", plural: "circles", de: "Kreis", dePlural: "Kreise", gender: "m" },
    { en: "square", plural: "squares", de: "Quadrat", dePlural: "Quadrate", gender: "n" },
    { en: "triangle", plural: "triangles", de: "Dreieck", dePlural: "Dreiecke", gender: "n" },
    { en: "star", plural: "stars", de: "Stern", dePlural: "Sterne", gender: "m" },
    { en: "heart", plural: "hearts", de: "Herz", dePlural: "Herzen", gender: "n" },
  ];
  const EN_NUMBERS = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
  ];
  // Action commands (total physical response): Momo says it, the child does it.
  const EN_ACTIONS = [
    { en: "Clap your hands!", de: "Klatsch in die Hände!", icon: "👏" },
    { en: "Stamp your feet!", de: "Stampf mit den Füßen!", icon: "👣" },
    { en: "Jump!", de: "Spring hoch!", icon: "🐇" },
    { en: "Turn around!", de: "Dreh dich um!", icon: "🔄" },
    { en: "Wave!", de: "Wink!", icon: "👋" },
    { en: "Sit down!", de: "Setz dich hin!", icon: "🪑" },
    { en: "Stand up!", de: "Steh auf!", icon: "🧍" },
    { en: "Hands up!", de: "Hände hoch!", icon: "🙌" },
    { en: "Nod your head!", de: "Nick mit dem Kopf!", icon: "🙂" },
    { en: "Close your eyes!", de: "Mach die Augen zu!", icon: "😌" },
    { en: "Be quiet!", de: "Sei ganz leise!", icon: "🤫" },
    { en: "Touch your nose!", de: "Fass deine Nase an!", icon: "👃", touch: true },
    { en: "Touch your ears!", de: "Fass deine Ohren an!", icon: "👂", touch: true },
    { en: "Touch your head!", de: "Fass deinen Kopf an!", icon: "🙆", touch: true },
    { en: "Touch your toes!", de: "Fass deine Zehen an!", icon: "🦶", touch: true },
    { en: "Touch your knees!", de: "Fass deine Knie an!", icon: "🦵", touch: true },
    { en: "Touch your mouth!", de: "Fass deinen Mund an!", icon: "👄", touch: true },
  ];
  const enArticle = (word) => (/^[aeiou]/.test(word) ? "an" : "a");
  function enWordPool(config) {
    return EN_WORDS.filter((item) => (config.topics || EN_ALL).includes(item.topic));
  }
  // English and German name of a coloured shape card (colour, shape, count).
  function shapeNames(card, ask) {
    const colour = EN_COLOURS.find((x) => x.en === card.colour);
    const shape = EN_SHAPES.find((x) => x.en === card.shape);
    const adjective = (ending) => (colour.stem ? colour.stem + ending : colour.de);
    if (ask === "colour") return { en: colour.en, de: colour.de };
    if (ask === "shape") return { en: `a ${shape.en}`, de: `ein ${shape.de}` };
    const one = { en: `${enArticle(colour.en)} ${colour.en} ${shape.en}`, de: `ein ${adjective(shape.gender === "m" ? "er" : "es")} ${shape.de}` };
    if (ask === "both") return one;
    if (card.count === 1) return { en: `one ${colour.en} ${shape.en}`, de: one.de };
    return {
      en: `${EN_NUMBERS[card.count]} ${colour.en} ${shape.plural}`,
      de: `${numberWord(card.count)} ${adjective("e")} ${shape.dePlural}`,
    };
  }
  // Picture cards for word games: value is the English word.
  const wordItems = (words) =>
    words.map((en) => ({ value: en, icon: EN_BY_WORD[en].icon, de: EN_BY_WORD[en].de }));
  const wordExplain = (item, before = "") => ({
    text: `${before}${item.en} = ${item.de}.`,
    speech: [{ en: item.en }, `heißt ${item.de}.`],
  });
  // Pictures a child may name with the same word (the rain cloud is a cloud,
  // the teddy a bear) never share a task.
  const EN_LOOKALIKE = [
    ["cloud", "rain"], ["bear", "teddy"], ["mum", "girl", "grandma"], ["dad", "boy", "grandpa"],
    ["pen", "pencil", "crayon"],
  ];
  const lookAlike = (a, b) => a !== b && EN_LOOKALIKE.some((group) => group.includes(a) && group.includes(b));
  // Keeps the order and drops every word that looks like an earlier one.
  const apartWords = (words) => words.filter((word, i) => !words.slice(0, i).some((x) => lookAlike(x, word)));
  // A sound-alike group first, filled up with other sound-alike words.
  function similarWords(answer, count, random) {
    const group = EN_SIMILAR.find((x) => x.includes(answer));
    const others = shuffle(EN_SIMILAR.flat().filter((x) => !group.includes(x)), random);
    return [answer, ...group.filter((x) => x !== answer), ...others].slice(0, count);
  }
  function generateEnglish(mode, config, previous, random) {
    if (mode === "enwords") {
      const pool = config.similar
        ? EN_SIMILAR.flat().map((en) => EN_BY_WORD[en])
        : enWordPool(config);
      const item = pick(pool.filter((x) => x.en !== previous?.answer), random);
      const words = config.similar
        ? similarWords(item.en, config.choices, random)
        : apartWords([item.en, ...shuffle(pool.filter((x) => x !== item), random).map((x) => x.en)]).slice(0, config.choices);
      const choices = shuffle(words, random);
      return {
        answer: item.en,
        word: item.en,
        de: item.de,
        icon: item.icon,
        choices,
        items: wordItems(choices),
        speech: [{ en: item.en }],
        cue: `Englisch: „${item.en}“ (${item.de})`,
        explain: wordExplain(item),
      };
    }
    if (mode === "enmissing") {
      let words;
      if (config.similar) {
        const group = pick(EN_SIMILAR, random);
        const rest = shuffle(EN_WORDS.filter((x) => !group.includes(x.en)), random).map((x) => x.en);
        words = [...group, ...rest].slice(0, config.choices);
      } else words = apartWords(shuffle(enWordPool(config), random).map((x) => x.en)).slice(0, config.choices);
      // In sound-alike rounds the missing word is one of the look-alikes.
      const candidates = (config.similar ? words.slice(0, 2) : words).filter((x) => x !== previous?.answer);
      const answer = pick(candidates.length ? candidates : words, random);
      const said = shuffle(words.filter((x) => x !== answer), random);
      const choices = shuffle(words, random);
      return {
        answer,
        choices,
        items: wordItems(choices),
        said,
        speech: said.map((en) => ({ en, gap: 700 })),
        cue: `Englisch vorlesen: ${said.join(", ")}`,
        explain: {
          text: `Momo hat „${answer}“ nicht gesagt. ${answer} = ${EN_BY_WORD[answer].de}.`,
          speech: [{ en: answer }, `hat Momo nicht gesagt. Das heißt ${EN_BY_WORD[answer].de}.`],
        },
      };
    }
    if (mode === "enpattern") {
      const pattern = pick(config.patterns, random);
      const letters = [...new Set(pattern)];
      const topic = pick(["toys", "animals", "food", "nature"], random);
      const words = apartWords(shuffle(EN_WORDS.filter((x) => x.topic === topic), random).map((x) => x.en)).slice(
        0,
        Math.max(letters.length, config.choices),
      );
      const unit = [...pattern].map((letter) => words[letters.indexOf(letter)]);
      const period = unit.length;
      const length = Math.min(10, Math.max(5, 2 * period + between(0, period, random)));
      const row = Array.from({ length }, (_, i) => unit[i % period]);
      const answer = unit[length % period];
      const choices = shuffle(words.slice(0, config.choices), random);
      return {
        answer,
        key: `${row.join(",")}>${answer}`,
        row,
        period,
        choices,
        items: wordItems(choices),
        speech: [
          ...row.map((en, i) => ({ en, gap: 250, highlight: `[data-slot="${i}"]` })),
          "Und dann?",
        ],
        cue: `Englisch vorlesen: ${row.join(", ")} … und dann?`,
        explain: {
          text: `Dann kommt ${answer}: ${unit.join(" – ")}, immer wieder.`,
          speech: ["Dann kommt", { en: answer }],
        },
      };
    }
    if (mode === "encolors") {
      const colours = config.colours || EN_COLOURS.map((x) => x.en);
      const shapes = config.shapes || EN_SHAPES.map((x) => x.en);
      const ask = config.ask;
      const card = (count, colour, shape) => ({ value: `${count}-${colour}-${shape}`, count, colour, shape });
      const other = (list, not) => pick(list.filter((x) => x !== not), random);
      let answer;
      let candidates;
      if (ask === "colour") {
        answer = card(1, pick(colours, random), "blob");
        candidates = shuffle(colours, random).map((c) => card(1, c, "blob"));
      } else if (ask === "shape") {
        // One colour for all cards, so only the shape tells them apart.
        const colour = pick(colours, random);
        answer = card(1, colour, pick(shapes, random));
        candidates = shuffle(shapes, random).map((s) => card(1, colour, s));
      } else {
        const count = ask === "count" ? between(1, config.max, random) : 1;
        const colour = pick(colours, random);
        const shape = pick(shapes, random);
        answer = card(count, colour, shape);
        const anyCount = () => (ask === "count" ? between(1, config.max, random) : 1);
        // The typical mix-ups first: same colour, other shape – and the reverse.
        candidates = [
          ...(ask === "count"
            ? [card(count === config.max ? count - 1 : count + 1, colour, shape)]
            : []),
          card(count, colour, other(shapes, shape)),
          card(count, other(colours, colour), shape),
          ...Array.from({ length: 12 }, () =>
            card(anyCount(), pick(colours, random), pick(shapes, random)),
          ),
        ];
      }
      const cards = [answer];
      for (const x of candidates)
        if (cards.length < config.choices && !cards.some((y) => y.value === x.value)) cards.push(x);
      for (let i = 0; cards.length < config.choices && i < 50; i++) {
        const x = card(answer.count, pick(colours, random), ask === "colour" ? "blob" : pick(shapes, random));
        if (!cards.some((y) => y.value === x.value)) cards.push(x);
      }
      const items = shuffle(cards, random).map((x) => ({ ...x, ...shapeNames(x, ask) }));
      const names = shapeNames(answer, ask);
      return {
        answer: answer.value,
        ask,
        choices: items.map((x) => x.value),
        items,
        speech: [{ en: names.en }],
        cue: `Englisch: „${names.en}“ (${names.de})`,
        explain: { text: `${names.en} = ${names.de}.`, speech: [{ en: names.en }, `heißt ${names.de}.`] },
      };
    }
    if (mode === "ennumbers") {
      let n;
      do n = between(config.min, config.max, random);
      while (String(n) === previous?.answer);
      const inRange = (x) => x >= config.min && x <= config.max;
      // three – thirteen, four – fourteen: the classic mix-up.
      const pool = (config.similar ? [n + 10, n - 10, n + 1, n - 1, n + 2] : [n + 1, n - 1, n + 2, n - 2]).filter(inRange);
      const forced = config.similar ? [n + 10, n - 10].filter((x) => inRange(x) && x > 0) : [];
      // Fill up inside the level only: beyond twenty there is no English word.
      const choices = numberOptions(n, forced, pool, config.choices, random, [], config.max);
      return {
        answer: String(n),
        show: config.show,
        icon: pick(SET_ICONS, random),
        choices,
        speech: [{ en: EN_NUMBERS[n] }],
        cue: `Englisch: „${EN_NUMBERS[n]}“ (${n})`,
        explain: { text: `${EN_NUMBERS[n]} = ${n}.`, speech: [{ en: EN_NUMBERS[n] }, `heißt ${numberWord(n)}.`] },
      };
    }
    if (mode === "ensimon") {
      const actions = shuffle(
        EN_ACTIONS.filter((x) => !config.touch || x.touch),
        random,
      ).slice(0, config.length);
      return {
        actions,
        answer: actions.map((x) => x.en).join(" – "),
        speech: actions.map((x) => ({ en: x.en, gap: 1200 })),
        cue: `Englisch vorlesen: ${actions.map((x) => x.en).join(" – ")}`,
      };
    }
    if (mode === "ensay") {
      const words = shuffle(
        enWordPool(config).filter((x) => x.en !== previous?.words?.[0]?.en),
        random,
      ).slice(0, config.count);
      return {
        words,
        answer: words.map((x) => x.en).join(" – "),
        // Nothing is read out: the child names the pictures in English.
        speech: null,
        solution: words.map((x) => ({ en: x.en, gap: 600 })),
        cue: `Lösung (Englisch): ${words.map((x) => `${x.en} = ${x.de}`).join(", ")}`,
      };
    }
    throw new Error("Unbekanntes Spiel: " + mode);
  }
  // Distractors beyond 100: typical mistakes first, then the shuffled pool.
  const wideOptions = (answer, forced, pool, count, random) =>
    bigOptions(answer, [...forced, ...shuffle(pool, random)], count, random);

  // Two numbers to compare with the given counts of digits (grades 3 and 4).
  function bigComparison(config, random, side) {
    const kinds =
      config.kind === "big"
        ? ["lead", "same"]
        : ["lead", "same", "swap", ...(config.digits.length > 1 ? ["length"] : [])];
    const kind = pick(kinds, random);
    const length = pick(config.digits, random);
    const digitsOfLength = (n) => Array.from({ length: n }, (_, i) => between(i ? 0 : 1, 9, random));
    const value = (digits) => Number(digits.join(""));
    let a = digitsOfLength(length);
    let b;
    let swapped = false;
    if (config.equal && random() < 0.2) b = [...a];
    else if (kind === "lead") {
      b = digitsOfLength(length);
      while (b[0] === a[0]) b[0] = between(1, 9, random);
    } else if (kind === "same") {
      // The same digits in front; the first difference comes later.
      const at = between(1, length - 1, random);
      b = a.map((d, i) => (i < at ? d : between(0, 9, random)));
      while (b[at] === a[at]) b[at] = between(0, 9, random);
    } else if (kind === "swap") {
      // The same digits, two of them swapped (352 and 325).
      let i;
      let j;
      do {
        a = digitsOfLength(length);
        i = between(0, length - 2, random);
        j = between(i + 1, length - 1, random);
      } while (a[i] === a[j] || (i === 0 && a[j] === 0));
      b = [...a];
      [b[i], b[j]] = [b[j], b[i]];
      swapped = true;
    } else {
      // Fewer places but a big first digit: 9876 against 12 345.
      a = digitsOfLength(Math.min(...config.digits));
      a[0] = between(7, 9, random);
      b = digitsOfLength(Math.max(...config.digits));
      b[0] = between(1, 3, random);
    }
    let [x, y] = [value(a), value(b)];
    if (random() < 0.5) [x, y] = [y, x];
    return { left: side(x), right: side(y), swapped };
  }

  /*
   * Times tables in grades 3 and 4: dividing (42 : 7), the missing factor,
   * tens (3 · 40, 120 : 4), splitting (4 · 23 = 4 · 20 + 4 · 3) and division
   * with a remainder (23 : 5 = 4 R 3). "parts" is the equation, null the gap.
   */
  const TIMES_MORE = ["divide", "missing", "tens", "split", "remainder"];
  function timesMore(config, previous, random) {
    const times = (x, y) => `${x} · ${y}`;
    const timesWord = (x, y) => `${numberWord(x)} mal ${numberWord(y)}`;
    const count = config.choices;
    let question;
    do {
      const k = pick(config.rows, random);
      const n = between(2, config.max, random);
      const product = n * k;
      let q;
      if (config.ask === "divide" || config.ask === "missing") {
        const divide = config.ask === "divide";
        q = {
          key: `${n}x${k}`,
          parts: divide ? [product, ":", k, "=", null] : [null, "·", k, "=", product],
          number: n,
          choices: numberOptions(n, [], [n + 1, n - 1, n + 2, n - 2, k], count, random),
          speech: divide
            ? `${numberWord(product)} geteilt durch ${numberWord(k)}`
            : `Wie viel mal ${numberWord(k)} ist ${numberWord(product)}?`,
          explain: divide
            ? {
                text: `${product} : ${k} = ${n}, denn ${times(n, k)} = ${product}.`,
                speech: `${capitalize(numberWord(product))} geteilt durch ${numberWord(k)} ist ${numberWord(n)}, denn ${timesWord(n, k)} ist ${numberWord(product)}.`,
              }
            : { text: `${times(n, k)} = ${product}.`, speech: `${capitalize(timesWord(n, k))} ist ${numberWord(product)}.` },
        };
      } else if (config.ask === "tens") {
        const tens = 10 * k;
        const result = n * tens;
        // Forgetting the zero (3 · 40 = 12) or adding one too many (1200).
        q =
          random() < 0.5
            ? {
                key: `${result}:${n}`,
                parts: [result, ":", n, "=", null],
                number: tens,
                choices: wideOptions(tens, [k, tens * 10], [tens + 10, tens - 10, tens + 1], count, random),
                speech: `${numberWord(result)} geteilt durch ${numberWord(n)}`,
                helpText: `Ohne die Null: ${n * k} : ${n}`,
                explain: {
                  text: `${n * k} : ${n} = ${k}, also ${result} : ${n} = ${tens}.`,
                  speech: `${capitalize(numberWord(n * k))} geteilt durch ${numberWord(n)} ist ${numberWord(k)}. Also ist ${numberWord(result)} geteilt durch ${numberWord(n)} ${numberWord(tens)}.`,
                },
              }
            : {
                key: `${n}x${tens}`,
                parts: [n, "·", tens, "=", null],
                number: result,
                choices: wideOptions(result, [n * k, result * 10], [result + 10, result - 10, result + tens, result - tens], count, random),
                speech: timesWord(n, tens),
                helpText: `Ohne die Null: ${times(n, k)}`,
                explain: {
                  text: `${times(n, k)} = ${n * k}, also ${times(n, tens)} = ${result}.`,
                  speech: `${capitalize(timesWord(n, k))} ist ${numberWord(n * k)}. Also ist ${timesWord(n, tens)} ${numberWord(result)}.`,
                },
              };
      } else if (config.ask === "split") {
        let m;
        do m = between(12, 49, random);
        while (m % 10 === 0);
        const high = m - (m % 10);
        const low = m % 10;
        const result = n * m;
        // Forgetting to multiply the ones (4 · 23 = 83) or the zero (20).
        q = {
          key: `${n}x${m}`,
          parts: [n, "·", m, "=", null],
          number: result,
          choices: wideOptions(
            result,
            [n * high + low, n * (high / 10) + n * low],
            [result + 10, result - 10, result + n, result - n],
            count,
            random,
          ),
          speech: timesWord(n, m),
          helpText: `${times(n, m)} = ${times(n, high)} + ${times(n, low)}`,
          explain: {
            text: `${times(n, high)} = ${n * high}, ${times(n, low)} = ${n * low}, zusammen ${result}.`,
            speech: `${capitalize(timesWord(n, high))} ist ${numberWord(n * high)}, ${timesWord(n, low)} ist ${numberWord(n * low)}, zusammen ${numberWord(result)}.`,
          },
        };
      } else {
        // Division with remainder: the classic slip is a remainder that is too big.
        const r = between(1, k - 1, random);
        const dividend = n * k + r;
        const label = ([x, y]) => `${x} R ${y}`;
        const answer = label([n, r]);
        const wrong = [
          [n - 1, r + k],
          ...shuffle(
            [
              [n, r + 1],
              [n + 1, r],
              [n, r - 1],
              [n - 1, r],
              [n + 1, 0],
            ],
            random,
          ),
        ]
          .filter(([x, y]) => x >= 1 && y >= 0 && !(x === n && y === r))
          .map(label);
        const choices = shuffle([answer, ...[...new Set(wrong)].slice(0, count - 1)], random);
        q = {
          key: `${dividend}:${k}`,
          parts: [dividend, ":", k, "=", null],
          number: n,
          answer,
          choices,
          say: Object.fromEntries(
            choices.map((choice) => {
              const [x, , y] = choice.split(" ");
              return [choice, `${numberWord(Number(x))} Rest ${numberWord(Number(y))}`];
            }),
          ),
          speech: `${numberWord(dividend)} geteilt durch ${numberWord(k)}`,
          helpText: `${times(n, k)} = ${n * k}, ${times(n + 1, k)} = ${(n + 1) * k}`,
          explain: {
            text: `${times(n, k)} = ${n * k}, bis ${dividend} ${r === 1 ? "fehlt" : "fehlen"} noch ${r}: ${dividend} : ${k} = ${answer}.`,
            speech: `${capitalize(timesWord(n, k))} ist ${numberWord(n * k)}. Bis ${numberWord(dividend)} ${r === 1 ? "fehlt" : "fehlen"} noch ${numberWord(r)}. Also ${numberWord(n)} Rest ${numberWord(r)}.`,
          },
        };
      }
      question = {
        ask: config.ask,
        rows: n,
        cols: k,
        answer: String(q.number),
        ...q,
        key: `${q.key}|${config.ask}`,
        cue: `Vorlesen: ${q.parts.map((x) => (x === null ? "?" : x)).join(" ")}`,
      };
    } while (question.key === previous?.key);
    return question;
  }

  /*
   * Written addition and subtraction in columns. Carries are counted per
   * column; the distractors are the classic slips: a forgotten carry, the
   * smaller digit taken from the bigger one, a forgotten borrow.
   */
  function columnDigits(n) {
    return [...String(n)].reverse().map(Number);
  }
  function columnSum(terms) {
    const length = Math.max(...terms.map((x) => String(x).length));
    const carries = [0];
    let carry = 0;
    let noCarry = 0;
    for (let i = 0; i < length; i++) {
      const sum = terms.reduce((total, x) => total + (columnDigits(x)[i] || 0), 0);
      noCarry += (sum % 10) * 10 ** i;
      carry = Math.floor((sum + carry) / 10);
      carries.push(carry);
    }
    return { carries, noCarry };
  }
  function columnDifference(a, b) {
    const da = columnDigits(a);
    const db = columnDigits(b);
    const carries = [0];
    let borrow = 0;
    let flipped = 0;
    let noBorrow = 0;
    for (let i = 0; i < da.length; i++) {
      const top = da[i];
      const bottom = db[i] || 0;
      flipped += Math.abs(top - bottom) * 10 ** i;
      noBorrow += ((top - bottom + 10) % 10) * 10 ** i;
      borrow = top - bottom - borrow < 0 ? 1 : 0;
      carries.push(borrow);
    }
    return { carries, flipped, noBorrow };
  }
  function generateColumn(config, previous, random) {
    const limit = 10 ** Math.max(...config.digits);
    const numberOf = (length) => between(10 ** (length - 1), 10 ** length - 1, random);
    let question;
    for (;;) {
      const op = pick(config.ops, random);
      const length = pick(config.digits, random);
      let terms;
      let result;
      let carries;
      let forced;
      if (op === "+") {
        const count = config.terms || 2;
        terms = Array.from({ length: count }, (_, i) =>
          numberOf(i && random() < 0.3 ? Math.max(2, length - 1) : length),
        );
        result = terms.reduce((sum, x) => sum + x, 0);
        const sum = columnSum(terms);
        carries = sum.carries;
        forced = [sum.noCarry];
      } else {
        let b;
        const a = numberOf(length);
        do b = numberOf(random() < 0.3 ? Math.max(2, length - 1) : length);
        while (b >= a);
        terms = [a, b];
        result = a - b;
        const difference = columnDifference(a, b);
        carries = difference.carries;
        forced = [difference.noBorrow, difference.flipped];
      }
      const used = carries.filter(Boolean).length;
      if (result >= limit || used < config.carries[0] || used > config.carries[1]) continue;
      if (String(result) === previous?.answer) continue;
      const sign = op === "+" ? "+" : "−";
      const word = op === "+" ? "plus" : "minus";
      const width = Math.max(...terms.map((x) => String(x).length)) + (op === "+" ? 1 : 0);
      // The ones column as worked example (third help step).
      const ones = terms.map((x) => x % 10);
      const onesResult = result % 10;
      const first =
        op === "+"
          ? (() => {
              const sum = ones.reduce((total, x) => total + x, 0);
              return {
                text: `Einer: ${ones.join(" + ")} = ${sum}. Schreibe ${sum % 10}${sum >= 10 ? `, der Übertrag ${Math.floor(sum / 10)} kommt zu den Zehnern` : ""}.`,
                speech: `Einer: ${ones.map(numberWord).join(" plus ")} ist ${numberWord(sum)}. Schreibe ${numberWord(sum % 10)}${sum >= 10 ? `, der Übertrag ${numberWord(Math.floor(sum / 10))} kommt zu den Zehnern` : ""}.`,
              };
            })()
          : ones[0] >= ones[1]
            ? {
                text: `Einer: ${ones[0]} − ${ones[1]} = ${onesResult}. Schreibe ${onesResult}.`,
                speech: `Einer: ${numberWord(ones[0])} minus ${numberWord(ones[1])} ist ${numberWord(onesResult)}. Schreibe ${numberWord(onesResult)}.`,
              }
            : {
                text: `Einer: ${ones[0]} − ${ones[1]} geht nicht. Mit Übertrag: ${ones[0] + 10} − ${ones[1]} = ${onesResult}. Schreibe ${onesResult}.`,
                speech: `Einer: ${numberWord(ones[0])} minus ${numberWord(ones[1])} geht nicht. Mit Übertrag: ${numberWord(ones[0] + 10)} minus ${numberWord(ones[1])} ist ${numberWord(onesResult)}. Schreibe ${numberWord(onesResult)}.`,
              };
      question = {
        op,
        terms,
        result,
        carries,
        width,
        first,
        number: result,
        answer: String(result),
        choices: wideOptions(
          result,
          forced,
          [result + 10, result - 10, result + 100, result - 100, result + 1, result - 1, result + 1000],
          config.choices,
          random,
        ),
        speech: terms.map(numberWord).join(` ${word} `),
        explain: {
          text: `${terms.map(formatNumber).join(` ${sign} `)} = ${formatNumber(result)}.`,
          speech: `${capitalize(terms.map(numberWord).join(` ${word} `))} ist ${numberWord(result)}.`,
        },
        cue: `Vorlesen: ${terms.map(formatNumber).join(` ${sign} `)}`,
      };
      return question;
    }
  }

  /*
   * Units: "m_cm" means 1 m = 100 cm. Spoken with words ("drei Meter"),
   * shown with the short signs.
   */
  const UNITS = {
    m: ["ein Meter", "Meter"],
    cm: ["ein Zentimeter", "Zentimeter"],
    mm: ["ein Millimeter", "Millimeter"],
    km: ["ein Kilometer", "Kilometer"],
    "€": ["ein Euro", "Euro"],
    ct: ["ein Cent", "Cent"],
    h: ["eine Stunde", "Stunden"],
    min: ["eine Minute", "Minuten"],
    s: ["eine Sekunde", "Sekunden"],
    kg: ["ein Kilogramm", "Kilogramm"],
    g: ["ein Gramm", "Gramm"],
    l: ["ein Liter", "Liter"],
    ml: ["ein Milliliter", "Milliliter"],
  };
  const UNIT_PAIRS = {
    m_cm: { big: "m", small: "cm", factor: 100 },
    euro_ct: { big: "€", small: "ct", factor: 100 },
    cm_mm: { big: "cm", small: "mm", factor: 10 },
    h_min: { big: "h", small: "min", factor: 60 },
    min_s: { big: "min", small: "s", factor: 60 },
    kg_g: { big: "kg", small: "g", factor: 1000 },
    km_m: { big: "km", small: "m", factor: 1000 },
    l_ml: { big: "l", small: "ml", factor: 1000 },
  };
  // Halves and quarters: [shown, pair, fraction, spoken].
  const UNIT_PARTS = [
    ["½ m", "m_cm", 1 / 2, "ein halber Meter"],
    ["½ kg", "kg_g", 1 / 2, "ein halbes Kilogramm"],
    ["¼ kg", "kg_g", 1 / 4, "ein viertel Kilogramm"],
    ["¾ kg", "kg_g", 3 / 4, "drei viertel Kilogramm"],
    ["½ l", "l_ml", 1 / 2, "ein halber Liter"],
    ["¼ l", "l_ml", 1 / 4, "ein viertel Liter"],
    ["¾ l", "l_ml", 3 / 4, "drei viertel Liter"],
    ["½ km", "km_m", 1 / 2, "ein halber Kilometer"],
    ["½ h", "h_min", 1 / 2, "eine halbe Stunde"],
    ["¼ h", "h_min", 1 / 4, "eine Viertelstunde"],
    ["¾ h", "h_min", 3 / 4, "eine Dreiviertelstunde"],
    ["½ min", "min_s", 1 / 2, "eine halbe Minute"],
  ];
  const amountWord = (n, unit) => (n === 1 ? UNITS[unit][0] : `${numberWord(n)} ${UNITS[unit][1]}`);
  function generateUnits(config, previous, random) {
    const kind = pick(config.kinds, random);
    let pairId;
    let left;
    let leftSpeech;
    let unit;
    let answer;
    let forced = [];
    let pool;
    let steps = null;
    if (kind === "half") {
      const [shown, id, part, spoken] = pick(UNIT_PARTS, random);
      pairId = id;
      const { factor, small } = UNIT_PAIRS[id];
      answer = factor * part;
      left = shown;
      leftSpeech = spoken;
      unit = small;
      // Thinking 1 h = 100 min (½ h = 50 min), or 1 kg = 100 g.
      forced = [factor === 60 ? 100 * part : factor === 1000 ? 100 * part : 1000 * part];
      pool = UNIT_PARTS.filter((x) => x[1] === id).map((x) => UNIT_PAIRS[id].factor * x[2]);
      pool.push(answer + 10 ** Math.floor(Math.log10(answer)), answer / 2);
    } else if (kind === "comma") {
      const decimals = pick(["euro_ct", "m_cm", "km_m", "kg_g", "l_ml"].filter((x) => !config.pairs || config.pairs.includes(x)), random);
      pairId = decimals;
      const { big, small, factor } = UNIT_PAIRS[decimals];
      unit = small;
      const whole = between(1, 9, random);
      if (factor === 100) {
        // 2,50 € = 250 ct; 3,05 m = 305 cm (spoken like on a price tag).
        const rest = random() < 0.3 ? between(1, 9, random) : 5 * between(2, 19, random);
        answer = whole * 100 + rest;
        left = `${whole},${String(rest).padStart(2, "0")} ${big}`;
        leftSpeech = `${amountWord(whole, big)} ${numberWord(rest)}`;
        forced = [Number(`${whole}${rest}`), whole * 1000 + rest];
      } else {
        // 1,5 km = 1500 m.
        const tenth = between(1, 9, random);
        answer = whole * 1000 + tenth * 100;
        left = `${whole},${tenth} ${big}`;
        leftSpeech = `${numberWord(whole)} Komma ${numberWord(tenth)} ${UNITS[big][1]}`;
        forced = [whole * 1000 + tenth, whole * 100 + tenth * 10];
      }
      pool = [answer + 10, answer - 10, answer + 100, answer - 100];
    } else {
      pairId = pick(
        config.pairs.filter((x) => kind !== "mixed" || UNIT_PAIRS[x].factor !== 1000),
        random,
      );
      const { big, small, factor } = UNIT_PAIRS[pairId];
      const n = between(1, factor === 60 ? 5 : 9, random);
      if (kind === "down") {
        answer = n * factor;
        left = `${n} ${big}`;
        leftSpeech = amountWord(n, big);
        unit = small;
        // A wrong factor: 1 h = 100 min, or one zero too few or too many.
        forced = factor === 60 ? [n * 100] : [n * factor * 10, (n * factor) / 10];
        pool = [answer + factor, answer - factor, answer + 10];
        steps = { text: `${n} · ${factor} ${small}`, speech: `Rechne ${numberWord(n)} mal ${numberWord(factor)}.` };
      } else if (kind === "up") {
        answer = n;
        left = `${n * factor} ${small}`;
        leftSpeech = amountWord(n * factor, small);
        unit = big;
        forced = [(n * factor) / 10, n * 10];
        pool = [n + 1, n - 1, n + 2];
        steps = {
          text: `${n * factor} : ${factor}`,
          speech: `Wie oft passen ${numberWord(factor)} in ${numberWord(n * factor)}?`,
        };
      } else {
        // 3 m 25 cm = 325 cm; the trap: writing the numbers side by side.
        const rest =
          factor === 10 || (factor === 100 && random() < 0.3)
            ? between(1, 9, random)
            : between(factor === 60 ? 5 : 11, factor - 1, random);
        answer = n * factor + rest;
        left = `${n} ${big} ${rest} ${small}`;
        leftSpeech = `${amountWord(n, big)} und ${amountWord(rest, small)}`;
        unit = small;
        forced = [Number(`${n}${rest}`), factor === 60 ? n * 100 + rest : n * factor * 10 + rest];
        pool = [answer + 10, answer - 10, answer + factor, answer - factor];
        steps = {
          text: `${n} · ${factor} ${small} + ${rest} ${small}`,
          speech: `Rechne ${numberWord(n)} mal ${numberWord(factor)} und dann plus ${numberWord(rest)}.`,
        };
      }
    }
    const { big, small, factor } = UNIT_PAIRS[pairId];
    const fact = {
      text: `1 ${big} = ${factor} ${small}`,
      speech: `${capitalize(UNITS[big][0])} hat ${amountWord(factor, small)}.`,
    };
    const factQuestion = {
      text: `Wie viele ${small} hat 1 ${big}?`,
      speech: `Wie viele ${UNITS[small][1]} hat ${UNITS[big][0]}?`,
    };
    return {
      kind,
      pair: pairId,
      left,
      unit,
      fact,
      factQuestion,
      steps,
      number: answer,
      key: `${left}|${unit}`,
      answer: String(answer),
      choices: wideOptions(answer, forced.filter(Number.isInteger), pool.filter(Number.isInteger), config.choices, random),
      speech: `Wie viele ${UNITS[unit][1]} sind ${leftSpeech}?`,
      explain: {
        text: `${left} = ${answer} ${unit}, denn ${fact.text}.`,
        speech: `${capitalize(leftSpeech)} sind ${amountWord(answer, unit)}. ${fact.speech}`,
      },
      cue: `Vorlesen: ${left} = ? ${unit}`,
    };
  }

  /* ---------- German: spelling, word types, tenses ---------- */
  // "So[nn]e" → { before: "So", unit: "nn", after: "e", word: "Sonne" }.
  function gapWord(text) {
    const [, before, unit, after] = text.match(/^(.*)\[(.+)\](.*)$/);
    return { before, unit, after, word: before + unit + after };
  }
  // What comes right before the gap: a consonant, a diphthong or a vowel.
  function soundBefore(before) {
    const low = before.toLowerCase();
    if (SPELL_DIPHTHONGS.some((x) => low.endsWith(x))) return "diphthong";
    return SPELL_VOWELS.includes(low.at(-1)) ? "vowel" : "consonant";
  }
  function spellExplain(rule, item) {
    const { word, unit, before } = item;
    const doubled = unit.length === 2 && unit[0] === unit[1];
    const sound = soundBefore(before);
    if (rule === "double")
      return doubled
        ? { text: `${word}: kurzer Selbstlaut, darum ${unit}.`, speech: `${word}. Der Selbstlaut ist kurz, darum doppelt.` }
        : { text: `${word}: langer Selbstlaut, darum nur ein ${unit}.`, speech: `${word}. Der Selbstlaut ist lang, darum nicht doppelt.` };
    if (rule === "ie")
      return unit === "ie"
        ? { text: `${word}: langes i, darum ie.`, speech: `${word}. Hörst du? Der Laut ist lang.` }
        : { text: `${word}: kurzes i, darum nur i.`, speech: `${word}. Hörst du? Der Laut ist kurz.` };
    if (rule === "ck" || rule === "tz" || rule === "ss") {
      if (["ck", "tz", "ss"].includes(unit))
        return { text: `${word}: kurzer Selbstlaut, darum ${unit}.`, speech: `${word}. Der Selbstlaut ist kurz, darum doppelt.` };
      if (sound === "consonant")
        return { text: `${word}: Nach einem Mitlaut steht nur ${unit}.`, speech: `${word}. Nach einem Mitlaut schreibt man nie doppelt.` };
      if (sound === "diphthong")
        return { text: `${word}: Nach au, ei, eu steht ${unit}.`, speech: `${word}. Nach einem Zwielaut schreibt man nie doppelt.` };
      return { text: `${word}: langer Selbstlaut, darum ${unit}.`, speech: `${word}. Der Selbstlaut ist lang, darum nicht doppelt.` };
    }
    if (rule === "ae")
      return item.related
        ? { text: `${word} kommt von ${item.related}, darum ${unit}.`, speech: `${word} kommt von ${item.related}. Darum mit Umlaut.` }
        : { text: `${word}: Hier hilft kein verwandtes Wort mit a oder au, darum ${unit}.`, speech: `${word}. Hier hilft kein verwandtes Wort, darum ohne Umlaut.` };
    return unit === "das"
      ? { text: "Hier passt auch „dieses“ oder „welches“, darum das.", speech: "Hier passt auch dieses oder welches." }
      : { text: "Hier passt weder „dieses“ noch „welches“, darum dass.", speech: "Hier passt weder dieses noch welches. Es verbindet zwei Satzteile." };
  }
  function generateSpell(config, previous, random) {
    const items = config.rules.flatMap((rule) =>
      SPELL_WORDS[rule].map(([icon, text, related]) => ({ rule, icon, related, ...gapWord(text) })),
    );
    const item = pick(
      items.filter((x) => (!config.picture || x.icon) && x.word !== previous?.word),
      random,
    );
    const twin =
      item.rule === "double"
        ? item.unit.length === 2
          ? item.unit[0]
          : item.unit + item.unit
        : SPELL_TWINS[item.unit];
    const sentence = item.rule === "dass";
    return {
      rule: item.rule,
      icon: item.icon,
      picture: Boolean(config.picture && item.icon),
      sentence,
      before: item.before,
      after: item.after,
      word: item.word,
      related: item.related || null,
      key: item.word,
      answer: item.unit,
      choices: shuffle([item.unit, twin], random),
      speech: item.word,
      tip: SPELL_TIPS[item.rule],
      explain: spellExplain(item.rule, item),
      cue: sentence ? `Satz: „${item.word}“` : `Wort: „${item.word}“`,
    };
  }
  // A tagged sentence: words with their types and the plain text.
  function parseTagged(sentence) {
    const words = [];
    const text = sentence.replace(/\[([^|\]]+)\|([A-Za-z]+)\]/g, (_, word, type) => {
      words.push({ word, type });
      return word;
    });
    return { text, words };
  }
  // Nouns whose plural can be asked: a plural of its own, no plural in -s
  // after a vowel (Omas, Autos), and no plural with two right forms.
  const pluralNouns = () => NOUNS.filter((x) => x.plural !== x.word && !/[aiouy]$/.test(x.word));
  /*
   * der, die, das: the article of a noun (with or without its picture), ein or
   * eine, the group (person, animal, thing, plant) as on the workbook page, and
   * the article of a plural (always die).
   */
  function generateArticle(config, previous, random) {
    const ask = pick(config.asks, random);
    // Without a picture "Mädchen" may be one or many (das or die), so nouns
    // with the same form in the plural need the picture.
    const sameForm = (x) => x.plural === x.word;
    const pool = NOUNS.filter(
      (x) =>
        x.word !== previous?.word &&
        (ask !== "group" || x.group) &&
        (ask !== "pluralArticle" || !sameForm(x)) &&
        (ask !== "article" || config.picture || !sameForm(x)),
    );
    const noun = pick(pool, random);
    const base = { ask, word: noun.word, icon: noun.icon, picture: Boolean(config.picture), article: noun.article };
    if (ask === "group") {
      const groups = Object.keys(NOUN_GROUPS);
      return {
        ...base,
        answer: noun.group,
        choices: shuffle(groups, random),
        labels: Object.fromEntries(groups.map((x) => [x, NOUN_GROUPS[x].label])),
        say: Object.fromEntries(groups.map((x) => [x, NOUN_GROUPS[x].say])),
        key: `group|${noun.word}`,
        shown: `${noun.article} ${noun.word}`,
        speech: `${noun.article} ${noun.word}`,
        explain: {
          text: `${noun.article} ${noun.word}: ${NOUN_GROUPS[noun.group].say}. ${NOUN_GROUPS[noun.group].rule}`,
          speech: `${capitalize(noun.article)} ${noun.word} ist ${NOUN_GROUPS[noun.group].one}. ${NOUN_GROUPS[noun.group].rule}`,
        },
        cue: `Wort: „${noun.article} ${noun.word}“`,
      };
    }
    if (ask === "indefinite") {
      const answer = indefinite(noun.article);
      return {
        ...base,
        answer,
        choices: shuffle(["ein", "eine"], random),
        key: `indefinite|${noun.word}`,
        shown: noun.word,
        speech: noun.word,
        explain: {
          text: `${answer} ${noun.word} – ${noun.article} ${noun.word}.`,
          speech: `${capitalize(answer)} ${noun.word}. ${capitalize(noun.article)} ${noun.word}.`,
        },
        cue: `Wort: „${noun.word}“`,
      };
    }
    const plural = ask === "pluralArticle" && random() < 0.5;
    const shown = plural ? noun.plural : noun.word;
    const answer = plural ? "die" : noun.article;
    return {
      ...base,
      plural,
      answer,
      choices: shuffle(["der", "die", "das"], random),
      key: `${ask}|${shown}`,
      shown,
      speech: shown,
      explain: plural
        ? {
            text: `die ${noun.plural} – in der Mehrzahl heißt es immer die. In der Einzahl: ${noun.article} ${noun.word}.`,
            speech: `Die ${noun.plural}. In der Mehrzahl heißt es immer die. In der Einzahl: ${noun.article} ${noun.word}.`,
          }
        : { text: `${noun.article} ${noun.word}`, speech: `${capitalize(noun.article)} ${noun.word}.` },
      cue: `Wort: „${shown}“`,
    };
  }
  /*
   * Einzahl und Mehrzahl: one or many (picture), the plural of a noun (also
   * with umlaut), the singular of a plural, and the plural with its article.
   * Wrong cards are plurals as children make them up (Hande, Hunds).
   */
  function generatePlural(config, previous, random) {
    const ask = pick(config.asks, random);
    let pool = pluralNouns().filter((x) => x.word !== previous?.word);
    if (config.umlaut) pool = pool.filter(newUmlaut);
    const noun = pick(pool, random);
    const one = indefinite(noun.article);
    const base = { ask, word: noun.word, plural: noun.plural, icon: noun.icon, picture: Boolean(config.picture), article: noun.article };
    const explain = {
      text: `${one} ${noun.word} – viele ${noun.plural}`,
      speech: `${capitalize(one)} ${noun.word}. Viele ${noun.plural}.`,
    };
    // The first wrong cards are the most typical slips (Hande for Hände).
    const offer = (answer, wrong) =>
      shuffle([answer, ...[...new Set(wrong)].filter((x) => x !== answer).slice(0, config.choices - 1)], random);
    const slips = () => {
      const { first, rest } = pluralSlips(noun);
      return [...first, ...shuffle([...new Set(rest)], random)];
    };
    if (ask === "count") {
      const many = random() < 0.5;
      return {
        ...base,
        many,
        answer: many ? noun.plural : noun.word,
        choices: shuffle([noun.word, noun.plural], random),
        key: `count|${noun.word}|${many}`,
        explain: many ? { text: `viele ${noun.plural}`, speech: `Viele ${noun.plural}.` } : { text: `${one} ${noun.word}`, speech: `${capitalize(one)} ${noun.word}.` },
        cue: many ? "Bild: viele" : "Bild: eins",
      };
    }
    if (ask === "singular")
      return {
        ...base,
        answer: noun.word,
        choices: offer(noun.word, singularSlips(noun)),
        key: `singular|${noun.word}`,
        speech: `Viele ${noun.plural}. ${capitalize(one)} …?`,
        explain,
        cue: `Vorlesen: viele ${noun.plural} – ${one} …?`,
      };
    if (ask === "withArticle") {
      const wrongArticle = noun.article === "die" ? pick(["der", "das"], random) : noun.article;
      const [slip] = slips();
      const answer = `die ${noun.plural}`;
      return {
        ...base,
        answer,
        choices: shuffle([answer, `${wrongArticle} ${noun.plural}`, `die ${slip}`], random).slice(0, config.choices),
        key: `withArticle|${noun.word}`,
        speech: `${capitalize(noun.article)} ${noun.word}. Und viele?`,
        explain: {
          text: `${noun.article} ${noun.word} – die ${noun.plural}. In der Mehrzahl heißt es immer die.`,
          speech: `${capitalize(noun.article)} ${noun.word}. Die ${noun.plural}. In der Mehrzahl heißt es immer die.`,
        },
        cue: `Vorlesen: ${noun.article} ${noun.word} – Mehrzahl?`,
      };
    }
    return {
      ...base,
      answer: noun.plural,
      choices: offer(noun.plural, slips()),
      key: `plural|${noun.word}`,
      speech: `${capitalize(one)} ${noun.word}. Viele …?`,
      explain,
      cue: `Vorlesen: ${one} ${noun.word} – viele …?`,
    };
  }

  // Several words, one basket each: Nomen or Adjektiv (`order` = the baskets in turn).
  function generateWordSort([nouns, adjectives], previous, random) {
    const groups = WORDTYPE_SORT.filter((x) => x.nouns[0] !== previous?.group);
    const group = pick(groups, random);
    const words = shuffle(
      [
        ...shuffle(group.nouns, random)
          .slice(0, nouns)
          .map((x) => ({ word: x.split(" ")[1], type: "Nomen", probe: x })),
        ...shuffle(group.adjectives, random)
          .slice(0, adjectives)
          .map((x) => ({ word: x, type: "Adjektiv", probe: `sehr ${x}` })),
      ],
      random,
    );
    const list = (type) => words.filter((x) => x.type === type).map((x) => x.word);
    return {
      ask: "sort",
      group: group.nouns[0],
      words,
      shown: words.map((x) => x.word.toUpperCase()),
      order: words.map((x) => x.type),
      choices: ["Nomen", "Adjektiv"],
      counts: { Nomen: nouns, Adjektiv: adjectives },
      answer: words.map((x) => x.word).join(" "),
      key: words.map((x) => x.word).join(" "),
      speech: null,
      explain: {
        text: `Nomen: ${list("Nomen").join(", ")}. Adjektive: ${list("Adjektiv").join(", ")}. Nomen schreibt man groß, Adjektive klein.`,
        speech: "Nomen schreibt man groß, Adjektive klein.",
      },
      cue: `Wörter: ${words.map((x) => x.word).join(", ")}`,
    };
  }
  function generateWordtype(config, previous, random) {
    // Some tasks of a level sort several words at once, never two in a row.
    if (config.sort && previous && previous.ask !== "sort" && random() < 0.35)
      return generateWordSort(config.sort, previous, random);
    const names = (type) => WORD_TYPES[type].name;
    let item;
    if (config.sentence) {
      const candidates = WORDTYPE_SENTENCES.flatMap((sentence) => {
        const { text, words } = parseTagged(sentence);
        return words.map((word, index) => ({ ...word, index, text, sentence }));
      }).filter((x) => {
        const tricky = x.type.length > 1;
        return config.types.includes(x.type[0]) && (config.tricky || !tricky);
      });
      // Tricky levels: every second task is a verb used as a noun or a feeling.
      const tricky = config.tricky && random() < 0.5;
      const pool = candidates.filter(
        (x) => (!tricky || x.type.length > 1) && `${x.text}|${x.word}` !== previous?.key,
      );
      item = pick(pool, random);
    } else {
      const words = WORDTYPE_WORDS.map(([icon, word, type, probe]) => ({ icon, word, type, probe })).filter(
        (x) => config.types.includes(x.type) && x.word !== previous?.word,
      );
      item = pick(words, random);
    }
    const type = item.type[0];
    const answer = names(type);
    const others = shuffle(config.types.filter((x) => x !== type), random).slice(0, config.choices - 1);
    const choices = shuffle([type, ...others], random).map(names);
    const rule = WORD_TYPES[type].rule;
    let explain;
    if (item.type === "Nv")
      explain = {
        text: `„${item.word}“ ist hier ein Nomen: Mit das, beim oder zum davor wird ein Verb zum Nomen. Dann schreibt man es groß.`,
        speech: `${item.word} ist hier ein Nomen. Mit das, beim oder zum davor wird ein Verb zum Nomen. Dann schreibt man es groß.`,
      };
    else if (item.type === "Ng")
      explain = {
        text: `„${item.word}“ ist ein Nomen. Auch Gefühle und Gedanken sind Nomen, man schreibt sie groß.`,
        speech: `${item.word} ist ein Nomen. Auch Gefühle und Gedanken sind Nomen. Man schreibt sie groß.`,
      };
    else if (item.probe)
      explain = { text: `${item.probe}: „${item.word}“ ist ein ${answer}. ${rule}`, speech: `${item.probe}. ${item.word} ist ein ${answer}. ${rule}` };
    else explain = { text: `„${item.word}“ ist ein ${answer}. ${rule}`, speech: `${item.word} ist ein ${answer}. ${rule}` };
    const base = {
      word: item.word,
      type,
      tricky: item.type.length > 1,
      answer,
      choices,
      explain,
    };
    if (config.sentence) {
      // The word to name is shown in capitals, so its spelling gives nothing away.
      let seen = -1;
      const marked = item.sentence.replace(/\[([^|\]]+)\|[A-Za-z]+\]/g, (_, word) => {
        seen++;
        return seen === item.index ? "\u0000" : word;
      });
      const [before, after] = marked.split("\u0000");
      return {
        ...base,
        sentence: true,
        before,
        after,
        shown: item.word.toUpperCase(),
        key: `${item.text}|${item.word}`,
        speech: [`${item.text}`, `Das Wort: ${item.word}.`],
        cue: `Satz: „${item.text}“ – Wort: „${item.word}“`,
      };
    }
    return {
      ...base,
      sentence: false,
      icon: item.icon,
      picture: Boolean(config.picture),
      shown: item.word.toUpperCase(),
      key: item.word,
      speech: item.word,
      cue: `Wort: „${item.word}“`,
    };
  }
  /*
   * el, en oder er? The ending is hard to hear ("Ich höre nur Regn"), so the
   * child picks it, or the right spelling among the word without the e
   * (Vogl) and with the letters swapped (Vogle). Choices are never spoken.
   */
  /*
   * Reime finden: "match" shows (or only says) a word and asks which picture
   * rhymes with it; "odd" shows pictures of one family and one other and asks
   * which does not rhyme. The pictures are named in the task speech, each
   * lighting up while it is said ({ de, highlight }), so a child who cannot
   * read knows which word belongs to which picture.
   */
  function generateRhyme(config, previous, random) {
    const families = RHYME_WORDS.map((family, index) =>
      family.map(([icon, word]) => ({ icon, word, family: index })),
    );
    const said = (items) =>
      items.map((x) => ({ de: `${x.word}?`, highlight: `[data-answer="${x.word}"]` }));
    const fresh = families.filter((family) => family[0].family !== previous?.family);
    // One word of each other family (never two that rhyme with each other),
    // first one that starts with the wanted sound if there is one.
    const others = (index, count, wanted = null) => {
      const pool = shuffle(families.filter((family) => family[0].family !== index), random);
      const first = wanted ? pool.flat().find((x) => firstSound(x.word) === wanted) : null;
      const rest = pool
        .filter((family) => family[0].family !== first?.family)
        .map((family) => pick(family, random));
      return [...(first ? [first] : []), ...rest].slice(0, count);
    };
    const icons = (items) => Object.fromEntries(items.map((x) => [x.word, x.icon]));
    if (config.ask === "odd") {
      const family = pick(fresh.filter((x) => x.length >= config.choices - 1), random);
      const rhyming = shuffle(family, random).slice(0, config.choices - 1);
      const odd = others(family[0].family, 1)[0];
      const cards = shuffle([...rhyming, odd], random);
      const words = rhyming.map((x) => x.word).join(", ");
      return {
        ask: "odd",
        family: family[0].family,
        rhyming: rhyming.map((x) => x.word),
        answer: odd.word,
        choices: cards.map((x) => x.word),
        icons: icons(cards),
        speech: ["Was reimt sich nicht?", ...said(cards)],
        cue: `Was reimt sich nicht? Bilder: ${cards.map((x) => x.word).join(", ")}`,
        explain: {
          text: `${words} reimen sich. ${odd.word} nicht.`,
          speech: `${words}. Das reimt sich. ${odd.word} reimt sich nicht.`,
        },
      };
    }
    const family = pick(fresh, random);
    const [target, partner] = shuffle(family, random);
    const wrong = others(target.family, config.choices - 1, config.sameStart ? firstSound(target.word) : null);
    const cards = shuffle([partner, ...wrong], random);
    return {
      ask: "match",
      family: target.family,
      word: target.word,
      icon: target.icon,
      picture: config.picture !== false,
      answer: partner.word,
      choices: cards.map((x) => x.word),
      icons: icons(cards),
      speech: [`Was reimt sich auf ${target.word}?`, ...said(cards)],
      cue: `Was reimt sich auf „${target.word}“? Bilder: ${cards.map((x) => x.word).join(", ")}`,
      explain: {
        text: `${target.word} – ${partner.word}: Das reimt sich!`,
        speech: `${target.word}, ${partner.word}. Das reimt sich!`,
      },
    };
  }
  /*
   * Preschool games. Nothing to read: pictures, dots and claps; number cards
   * show a digit (with as many dots on the first levels).
   */
  // A row of neighbouring counts (1 … max) around n, in order; where n sits
  // in the row is random, so the right card is not always the first or last.
  function nearCounts(n, count, max, random) {
    const start = between(Math.max(1, n - count + 1), Math.max(1, Math.min(n, max - count + 1)), random);
    return Array.from({ length: count }, (_, i) => String(start + i));
  }
  // Spots on a grid, a little shaken, never on top of each other (percent).
  function gridSpots(count, cols, rows, random) {
    return shuffle([...Array(cols * rows).keys()], random)
      .slice(0, count)
      .map((cell) => ({
        x: Math.round((((cell % cols) + 0.5 + (random() - 0.5) * 0.4) / cols) * 1000) / 10,
        y: Math.round(((Math.floor(cell / cols) + 0.5 + (random() - 0.5) * 0.4) / rows) * 1000) / 10,
      }));
  }
  const COUNT_THINGS = [
    ["🍎", "Äpfel"], ["🍓", "Erdbeeren"], ["🐞", "Marienkäfer"], ["🐟", "Fische"], ["⭐", "Sterne"],
    ["🌸", "Blumen"], ["🍪", "Kekse"], ["🎈", "Luftballons"], ["🐣", "Küken"], ["🦋", "Schmetterlinge"],
  ];
  // Klatsch mit! The syllables of a picture word, answered with clap cards.
  function generateClap(config, previous, random) {
    const words = SYLLABLE_WORDS.map(([icon, spelled]) => ({
      icon,
      syllables: spelled.split("-"),
      word: spelled.replace(/-/g, ""),
    }));
    const item = pick(
      words.filter((x) => config.sizes.includes(x.syllables.length) && x.word !== previous?.word),
      random,
    );
    const count = item.syllables.length;
    return {
      ...item,
      ask: "count",
      // Few possible answers: the word must not repeat, the count may.
      key: item.word,
      picture: config.picture !== false,
      answer: String(count),
      choices: nearCounts(count, config.choices, 5, random),
      speech: item.word,
      cue: `Wort: „${item.word}“`,
      explain: {
        text: `${item.syllables.join(" – ")}: ${count} ${count === 1 ? "Silbe" : "Silben"}.`,
        speech: `${item.word} hat ${count === 1 ? "eine Silbe" : `${numberWord(count)} Silben`}.`,
      },
    };
  }
  // Zähl mit Momo: every thing is tapped once, then the number is chosen.
  function generateTapcount(config, previous, random) {
    const number = between(config.min, config.max, random);
    const [icon, plural] = pick(COUNT_THINGS.filter(([x]) => x !== previous?.icon), random);
    return {
      number,
      icon,
      plural,
      say: config.say,
      dots: Boolean(config.dots),
      points: gridSpots(number, 4, 3, random),
      answer: String(number),
      // Cards go at most one past the level's biggest number.
      choices: nearCounts(number, config.choices, Math.min(10, config.max + 1), random),
      speech: `Wie viele ${plural} sind es?`,
      cue: `Jedes Ding einmal antippen, dann: Wie viele ${plural} sind es?`,
      explain: { text: `Es sind ${number} ${plural}.`, speech: `Es sind ${numberWord(number)} ${plural}.` },
    };
  }
  // Auf einen Blick: a dice face, a row of five or scattered dots, shown briefly.
  function generateGlance(config, random) {
    const number = between(1, config.max, random);
    return {
      show: config.show,
      number,
      flash: config.flash,
      dots: Boolean(config.dots),
      points: config.show === "scatter" ? gridSpots(number, 3, 3, random) : null,
      answer: String(number),
      choices: nearCounts(number, config.choices, Math.min(10, config.max + 1), random),
      speech: "Wie viele Punkte sind es?",
      cue: "Punkte kurz anschauen: Wie viele sind es?",
      explain: {
        text: `Es sind ${number} ${number === 1 ? "Punkt" : "Punkte"}.`,
        speech: number === 1 ? "Es ist ein Punkt." : `Es sind ${numberWord(number)} Punkte.`,
      },
    };
  }
  /*
   * Wo ist Momo? Momo sits auf, unter, neben, vor, hinter or in a thing;
   * the child picks the picture that fits the spoken sentence. "in" and
   * "hinter" look alike (only Momo's head shows), so they never meet.
   */
  const WHERE_THINGS = [
    { icon: "🪑", at: "dem Stuhl", preps: ["auf", "unter", "neben", "vor", "hinter"] },
    { icon: "🛏️", at: "dem Bett", preps: ["auf", "unter", "neben", "vor", "hinter"] },
    { icon: "🚗", at: "dem Auto", preps: ["auf", "unter", "neben", "vor", "hinter"] },
    { icon: "🌳", at: "dem Baum", preps: ["auf", "neben", "vor", "hinter"] },
    { icon: "🏠", at: "dem Haus", preps: ["auf", "neben", "vor", "hinter"] },
    { icon: "📦", at: "der Kiste", preps: ["auf", "neben", "vor", "hinter", "in"] },
    { icon: "🧺", at: "dem Korb", preps: ["auf", "neben", "vor", "hinter", "in"] },
  ];
  function generateWhere(config, random) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const thing = pick(WHERE_THINGS, random);
      const usable = config.preps.filter((prep) => thing.preps.includes(prep));
      if (usable.length < config.choices) continue;
      const answer = pick(usable, random);
      const others = [];
      for (const prep of shuffle(usable, random)) {
        const taken = [answer, ...others];
        if (prep === answer) continue;
        if ((prep === "in" && taken.includes("hinter")) || (prep === "hinter" && taken.includes("in"))) continue;
        others.push(prep);
      }
      if (others.length < config.choices - 1) continue;
      const choices = shuffle([answer, ...others.slice(0, config.choices - 1)], random);
      return {
        thing: thing.icon,
        at: thing.at,
        // Only a few places: the whole picture must not repeat, the place may.
        key: `${thing.icon} ${answer}`,
        answer,
        choices,
        speech: `Momo ist ${answer} ${thing.at}.`,
        cue: `Momo ist ${answer} ${thing.at}.`,
        explain: { text: `Momo ist ${answer} ${thing.at}.`, speech: `Richtig, Momo ist ${answer} ${thing.at}.` },
      };
    }
    throw new Error("Wo ist Momo: keine passende Aufgabe");
  }
  /*
   * More preschool games (views in vorschule.js): logic (pattern, oddone,
   * shadow), knowledge (quiz, story) and first maths (digits, addup, tenbox).
   * Words are only spoken (help) or accessible names, never to be read.
   */
  const pictured = (items) => ({
    choices: items.map(([, word]) => word),
    icons: Object.fromEntries(items.map(([icon, word]) => [word, icon])),
  });
  const PATTERN_COLOURS = [["🔴", "rot"], ["🔵", "blau"], ["🟡", "gelb"], ["🟢", "grün"]];
  const PATTERN_THINGS = [
    [["🍎", "Apfel"], ["🍌", "Banane"], ["🍇", "Traube"], ["🍐", "Birne"]],
    [["🐶", "Hund"], ["🐱", "Katze"], ["🐸", "Frosch"], ["🐷", "Schwein"]],
    [["🚗", "Auto"], ["🚲", "Fahrrad"], ["🚂", "Zug"], ["⛵", "Boot"]],
    [["🌸", "Blume"], ["🦋", "Schmetterling"], ["🐞", "Käfer"], ["🍄", "Pilz"]],
    [["⭐", "Stern"], ["🌙", "Mond"], ["❤️", "Herz"], ["☁️", "Wolke"]],
  ];
  // Was kommt dann? A unit (AB, AAB, ABC …) repeats; one place is open.
  function generatePattern(config, random) {
    const unit = pick(config.units, random);
    const set = shuffle(config.colours ? PATTERN_COLOURS : pick(PATTERN_THINGS, random), random);
    const kinds = new Set(unit).size;
    // Red next to green is hard to tell apart for some children.
    if (config.colours && kinds === 2 && set.slice(0, 2).every(([, word]) => word === "rot" || word === "grün"))
      [set[1], set[2]] = [set[2], set[1]];
    const token = (i) => set["ABC".indexOf(unit[i % unit.length])];
    // At least two whole units are shown, so the rule can be seen.
    const whole = unit.length * 2;
    const length = whole + 1 + (config.gap ? 0 : between(0, Math.min(unit.length - 1, 9 - whole), random));
    const row = Array.from({ length }, (_, i) => token(i));
    const gap = config.gap ? between(1, length - 2, random) : length - 1;
    const words = row.map(([, word]) => word);
    const rule = `Immer wieder: ${words.slice(0, unit.length).join(", ")}.`;
    return {
      row: row.map(([icon]) => icon),
      words,
      gap,
      key: `${words.join(" ")} ${gap}`,
      answer: words[gap],
      ...pictured(shuffle(set.slice(0, config.choices), random)),
      speech: config.say
        ? words.slice(0, gap).map((word, i) => ({ de: capitalize(word), highlight: `[data-tile="${i}"]` }))
        : null,
      cue: `Reihe: ${words.map((word, i) => (i === gap ? "?" : word)).join(", ")}`,
      explain: { text: rule, speech: rule },
    };
  }

  // Was passt nicht dazu? "say" completes "Alle anderen …".
  const ODD_GROUPS = {
    animals: {
      say: "sind Tiere",
      items: [["🐶", "Hund"], ["🐱", "Katze"], ["🐄", "Kuh"], ["🐷", "Schwein"], ["🐴", "Pferd"], ["🐰", "Hase"], ["🐘", "Elefant"], ["🦁", "Löwe"]],
    },
    fruit: {
      say: "sind Obst",
      items: [["🍎", "Apfel"], ["🍌", "Banane"], ["🍓", "Erdbeere"], ["🍇", "Traube"], ["🍐", "Birne"], ["🍊", "Orange"]],
    },
    vehicles: {
      say: "sind zum Fahren",
      items: [["🚗", "Auto"], ["🚌", "Bus"], ["🚲", "Fahrrad"], ["🚂", "Zug"], ["🚜", "Traktor"]],
    },
    clothes: {
      say: "sind zum Anziehen",
      items: [["👕", "T-Shirt"], ["👖", "Hose"], ["👗", "Kleid"], ["🧦", "Socke"], ["🧥", "Jacke"], ["🧤", "Handschuh"]],
    },
    music: {
      say: "machen Musik",
      items: [["🥁", "Trommel"], ["🎸", "Gitarre"], ["🎺", "Trompete"], ["🎹", "Klavier"], ["🎻", "Geige"]],
    },
    tools: {
      say: "sind Werkzeuge",
      items: [["🔨", "Hammer"], ["🔧", "Schraubenschlüssel"], ["🪚", "Säge"], ["🪛", "Schraubenzieher"]],
    },
    vegetables: {
      say: "sind Gemüse",
      items: [["🥕", "Karotte"], ["🥒", "Gurke"], ["🥦", "Brokkoli"], ["🧅", "Zwiebel"]],
    },
    birds: {
      say: "sind Vögel",
      items: [["🦆", "Ente"], ["🦉", "Eule"], ["🐧", "Pinguin"], ["🦜", "Papagei"], ["🐔", "Huhn"]],
    },
    water: {
      say: "leben im Wasser",
      items: [["🐟", "Fisch"], ["🐙", "Krake"], ["🐬", "Delfin"], ["🐋", "Wal"], ["🦈", "Hai"]],
    },
    insects: {
      say: "sind ganz kleine Tiere",
      items: [["🐝", "Biene"], ["🐞", "Marienkäfer"], ["🐜", "Ameise"], ["🕷️", "Spinne"]],
    },
    land: {
      say: "leben an Land",
      items: [["🐘", "Elefant"], ["🦁", "Löwe"], ["🐄", "Kuh"], ["🐷", "Schwein"], ["🐴", "Pferd"]],
    },
  };
  // Groups close to each other: [the three, the odd one].
  const ODD_NEAR = [
    ["fruit", "vegetables"], ["vegetables", "fruit"], ["birds", "land"], ["water", "land"],
    ["land", "water"], ["insects", "land"],
  ];
  /*
   * One thing in common: three that share it and one that does not. Written by
   * hand so that no second way of sorting leaves another odd one out
   * (aeroplane, eagle, butterfly and dog would: three animals, one machine).
   */
  const ODD_FEATURES = [
    { say: "können fliegen", items: [["✈️", "Flugzeug"], ["🚁", "Hubschrauber"], ["🦅", "Adler"]], odd: ["🐶", "Hund"] },
    { say: "können fliegen", items: [["🦋", "Schmetterling"], ["🦉", "Eule"], ["🚁", "Hubschrauber"]], odd: ["🚌", "Bus"] },
    { say: "können fliegen", items: [["🐝", "Biene"], ["🦋", "Schmetterling"], ["🦅", "Adler"]], odd: ["🐘", "Elefant"] },
    { say: "haben Räder", items: [["🚗", "Auto"], ["🚲", "Fahrrad"], ["🛴", "Roller"]], odd: ["⛵", "Boot"] },
    { say: "haben Räder", items: [["🚌", "Bus"], ["🚜", "Traktor"], ["🚂", "Zug"]], odd: ["🚀", "Rakete"] },
    { say: "sind rot", items: [["🍎", "Apfel"], ["🚒", "Feuerwehrauto"], ["🌹", "Rose"]], odd: ["🍌", "Banane"] },
    { say: "sind rot", items: [["🍒", "Kirsche"], ["🐞", "Marienkäfer"], ["❤️", "Herz"]], odd: ["🐸", "Frosch"] },
    { say: "halten warm", items: [["🧤", "Handschuh"], ["🧣", "Schal"], ["🧥", "Jacke"]], odd: ["🕶️", "Sonnenbrille"] },
    { say: "leuchten", items: [["☀️", "Sonne"], ["💡", "Lampe"], ["🕯️", "Kerze"]], odd: ["☁️", "Wolke"] },
    { say: "leuchten", items: [["🌙", "Mond"], ["⭐", "Stern"], ["🔦", "Taschenlampe"]], odd: ["☂️", "Regenschirm"] },
    { say: "sind kalt", items: [["🍦", "Eis"], ["⛄", "Schneemann"], ["❄️", "Schneeflocke"]], odd: ["🔥", "Feuer"] },
    { say: "schwimmen im Wasser", items: [["🦆", "Ente"], ["🐟", "Fisch"], ["⛵", "Boot"]], odd: ["🚗", "Auto"] },
    { say: "wachsen", items: [["🌳", "Baum"], ["🌷", "Tulpe"], ["🌵", "Kaktus"]], odd: ["🏠", "Haus"] },
  ];
  function generateOddone(config, previous, random) {
    const kind = pick(config.kinds, random);
    let items;
    let odd;
    let say;
    if (kind === "feature") ({ items, odd, say } = pick(ODD_FEATURES.filter((x) => x.odd[1] !== previous?.answer), random));
    else {
      const [group, other] = kind === "near" ? pick(ODD_NEAR, random) : shuffle(config.groups, random);
      ({ items, say } = ODD_GROUPS[group]);
      odd = pick(ODD_GROUPS[other].items.filter(([, word]) => word !== previous?.answer), random);
    }
    const cards = shuffle([...shuffle(items, random).slice(0, config.choices - 1), odd], random);
    const text = `${odd[1]} passt nicht dazu. Alle anderen ${say}.`;
    return {
      say,
      answer: odd[1],
      ...pictured(cards),
      speech: null,
      cue: `Bilder: ${cards.map(([, word]) => word).join(", ")}`,
      explain: { text, speech: text },
    };
  }

  // Schatten-Rätsel: things with a clear outline; "similar" groups look alike.
  const SHADOW_THINGS = [
    ["🐘", "Elefant"], ["🦒", "Giraffe"], ["🐢", "Schildkröte"], ["🦋", "Schmetterling"], ["🐍", "Schlange"],
    ["🐙", "Krake"], ["✂️", "Schere"], ["🔑", "Schlüssel"], ["🚲", "Fahrrad"], ["🎸", "Gitarre"],
    ["✈️", "Flugzeug"], ["🍌", "Banane"], ["🌵", "Kaktus"], ["☂️", "Regenschirm"], ["🪑", "Stuhl"],
  ];
  const SHADOW_SIMILAR = [
    [["🐈", "Katze"], ["🐎", "Pferd"], ["🐄", "Kuh"], ["🐘", "Elefant"], ["🐖", "Schwein"]],
    [["🦆", "Ente"], ["🐓", "Hahn"], ["🦉", "Eule"], ["🦜", "Papagei"], ["🐧", "Pinguin"]],
    [["🚗", "Auto"], ["🚲", "Fahrrad"], ["🚜", "Traktor"], ["🚂", "Zug"], ["🛴", "Roller"]],
    [["🍎", "Apfel"], ["🍌", "Banane"], ["🍐", "Birne"], ["🍇", "Traube"], ["🍒", "Kirsche"]],
  ];
  function generateShadow(config, previous, random) {
    const ask = pick(config.asks, random);
    const pool = config.similar ? pick(SHADOW_SIMILAR, random) : SHADOW_THINGS;
    const [target, ...others] = shuffle(pool.filter(([, word]) => word !== previous?.answer), random);
    const cards = shuffle([target, ...others.slice(0, config.choices - 1)], random);
    return {
      ask,
      icon: target[0],
      answer: target[1],
      ...pictured(cards),
      speech: null,
      cue: `Gesucht: ${target[1]}`,
      explain: { text: `${target[1]}: Der Schatten passt genau.`, speech: `${target[1]}! Der Schatten passt genau.` },
    };
  }

  /*
   * Was weißt du? Questions with one clearly right picture; the wrong ones are
   * chosen by hand, because a second picture must never be right as well.
   */
  const QUIZ = {
    animals: [
      { ask: "Welches Tier macht muh?", yes: ["🐄", "Kuh"], no: [["🐑", "Schaf"], ["🐷", "Schwein"], ["🐴", "Pferd"]], fact: "Die Kuh macht muh." },
      { ask: "Welches Tier bellt?", yes: ["🐶", "Hund"], no: [["🐱", "Katze"], ["🐰", "Hase"], ["🐟", "Fisch"]], fact: "Der Hund bellt." },
      { ask: "Welches Tier macht Honig?", yes: ["🐝", "Biene"], no: [["🦋", "Schmetterling"], ["🐞", "Marienkäfer"], ["🐜", "Ameise"]], fact: "Bienen machen Honig." },
      { ask: "Welches Tier hat einen Rüssel?", yes: ["🐘", "Elefant"], no: [["🦒", "Giraffe"], ["🦁", "Löwe"], ["🐴", "Pferd"]], fact: "Der Elefant greift mit dem Rüssel." },
      { ask: "Welches Tier legt Eier?", yes: ["🐔", "Huhn"], no: [["🐱", "Katze"], ["🐶", "Hund"], ["🐰", "Hase"]], fact: "Hühner legen Eier." },
      { ask: "Welches Tier hat einen ganz langen Hals?", yes: ["🦒", "Giraffe"], no: [["🐘", "Elefant"], ["🐷", "Schwein"], ["🐭", "Maus"]], fact: "Die Giraffe hat den längsten Hals." },
      { ask: "Welches Tier trägt sein Haus auf dem Rücken?", yes: ["🐌", "Schnecke"], no: [["🐝", "Biene"], ["🐭", "Maus"], ["🐸", "Frosch"]], fact: "Die Schnecke hat ihr Haus immer dabei." },
      { ask: "Welches Tier lebt im Wasser?", yes: ["🐟", "Fisch"], no: [["🐱", "Katze"], ["🐴", "Pferd"], ["🐔", "Huhn"]], fact: "Der Fisch lebt im Wasser." },
      { ask: "Von welchem Tier kommt die Wolle?", yes: ["🐑", "Schaf"], no: [["🐷", "Schwein"], ["🐸", "Frosch"], ["🐔", "Huhn"]], fact: "Schafe geben uns Wolle." },
      { ask: "Welches Tier ist in der Nacht wach?", yes: ["🦉", "Eule"], no: [["🐔", "Huhn"], ["🦋", "Schmetterling"], ["🐝", "Biene"]], fact: "Die Eule jagt in der Nacht." },
      { ask: "Welches Tier hüpft und quakt?", yes: ["🐸", "Frosch"], no: [["🐌", "Schnecke"], ["🐟", "Fisch"], ["🐷", "Schwein"]], fact: "Der Frosch hüpft und quakt." },
    ],
    home: [
      { ask: "Womit putzt du die Zähne?", yes: ["🪥", "Zahnbürste"], no: [["✂️", "Schere"], ["🥄", "Löffel"], ["🔨", "Hammer"]], fact: "Zähne putzen wir morgens und abends." },
      { ask: "Womit schneidest du Papier?", yes: ["✂️", "Schere"], no: [["🥄", "Löffel"], ["✏️", "Stift"], ["🧼", "Seife"]], fact: "Die Schere schneidet Papier." },
      { ask: "Was ziehst du an die Füße?", yes: ["🧦", "Socke"], no: [["🧤", "Handschuh"], ["🧣", "Schal"], ["👕", "T-Shirt"]], fact: "Socken halten die Füße warm." },
      { ask: "Womit isst du Suppe?", yes: ["🥄", "Löffel"], no: [["✂️", "Schere"], ["✏️", "Stift"], ["🪥", "Zahnbürste"]], fact: "Suppe isst man mit dem Löffel." },
      { ask: "Was hält dich im Regen trocken?", yes: ["☂️", "Regenschirm"], no: [["🕶️", "Sonnenbrille"], ["🍦", "Eis"], ["⚽", "Ball"]], fact: "Unter dem Regenschirm bleibst du trocken." },
      { ask: "Was zeigt uns, wie spät es ist?", yes: ["⏰", "Wecker"], no: [["🪑", "Stuhl"], ["🧸", "Teddy"], ["🔑", "Schlüssel"]], fact: "Eine Uhr zeigt, wie spät es ist." },
      { ask: "Womit schließt du die Tür auf?", yes: ["🔑", "Schlüssel"], no: [["🥄", "Löffel"], ["✏️", "Stift"], ["🧦", "Socke"]], fact: "Der Schlüssel öffnet die Tür." },
      { ask: "Worin schläfst du?", yes: ["🛏️", "Bett"], no: [["🪑", "Stuhl"], ["🛁", "Badewanne"], ["🚲", "Fahrrad"]], fact: "Im Bett schläft man gut." },
      { ask: "Was macht deine Hände sauber?", yes: ["🧼", "Seife"], no: [["🧀", "Käse"], ["✏️", "Stift"], ["🔑", "Schlüssel"]], fact: "Mit Seife werden die Hände sauber." },
      { ask: "Was macht es im Dunkeln hell?", yes: ["💡", "Lampe"], no: [["🪑", "Stuhl"], ["🧦", "Socke"], ["🥄", "Löffel"]], fact: "Die Lampe macht Licht." },
    ],
    nature: [
      { ask: "Was scheint am Tag und macht uns warm?", yes: ["☀️", "Sonne"], no: [["🌙", "Mond"], ["❄️", "Schneeflocke"], ["☁️", "Wolke"]], fact: "Die Sonne macht es hell und warm." },
      { ask: "Was fällt im Winter vom Himmel?", yes: ["❄️", "Schneeflocke"], no: [["🍎", "Apfel"], ["🌸", "Blüte"], ["☀️", "Sonne"]], fact: "Im Winter kann es schneien." },
      { ask: "Woran wachsen Äpfel?", yes: ["🌳", "Baum"], no: [["🌵", "Kaktus"], ["🌷", "Tulpe"], ["🥕", "Karotte"]], fact: "Äpfel wachsen am Baum." },
      { ask: "Was braucht eine Blume zum Wachsen?", yes: ["💧", "Wasser"], no: [["🍫", "Schokolade"], ["🧦", "Socke"], ["🔑", "Schlüssel"]], fact: "Blumen brauchen Wasser und Licht." },
      { ask: "Es regnet und die Sonne scheint. Was siehst du am Himmel?", yes: ["🌈", "Regenbogen"], no: [["🌙", "Mond"], ["⛄", "Schneemann"], ["⭐", "Stern"]], fact: "Regen und Sonne machen einen Regenbogen." },
      { ask: "Wer schmilzt in der Sonne?", yes: ["⛄", "Schneemann"], no: [["🌳", "Baum"], ["🏠", "Haus"], ["🚗", "Auto"]], fact: "In der Sonne wird Schnee zu Wasser." },
      { ask: "Was wächst unter der Erde?", yes: ["🥕", "Karotte"], no: [["🍎", "Apfel"], ["🍌", "Banane"], ["🍒", "Kirsche"]], fact: "Karotten wachsen unter der Erde." },
      { ask: "Was leuchtet in der Nacht am Himmel?", yes: ["🌙", "Mond"], no: [["🌈", "Regenbogen"], ["☀️", "Sonne"], ["☁️", "Wolke"]], fact: "In der Nacht leuchten Mond und Sterne." },
      { ask: "Was ist ganz heiß?", yes: ["🔥", "Feuer"], no: [["❄️", "Schneeflocke"], ["🍦", "Eis"], ["⛄", "Schneemann"]], fact: "Feuer ist heiß. Nicht anfassen!" },
      { ask: "Welches Obst ist gelb und krumm?", yes: ["🍌", "Banane"], no: [["🍎", "Apfel"], ["🍇", "Traube"], ["🍓", "Erdbeere"]], fact: "Die Banane ist gelb und krumm." },
    ],
    body: [
      { ask: "Womit hörst du?", yes: ["👂", "Ohr"], no: [["👃", "Nase"], ["👀", "Augen"], ["✋", "Hand"]], fact: "Mit den Ohren hören wir." },
      { ask: "Womit riechst du?", yes: ["👃", "Nase"], no: [["👂", "Ohr"], ["👀", "Augen"], ["✋", "Hand"]], fact: "Mit der Nase riechen wir." },
      { ask: "Womit siehst du?", yes: ["👀", "Augen"], no: [["👂", "Ohr"], ["👃", "Nase"], ["🦶", "Fuß"]], fact: "Mit den Augen sehen wir." },
      { ask: "Womit schmeckst du?", yes: ["👅", "Zunge"], no: [["👂", "Ohr"], ["👀", "Augen"], ["🦶", "Fuß"]], fact: "Mit der Zunge schmecken wir." },
      { ask: "Womit winkst du?", yes: ["✋", "Hand"], no: [["👂", "Ohr"], ["👃", "Nase"], ["👅", "Zunge"]], fact: "Mit der Hand winken wir." },
      { ask: "Worauf stehst du?", yes: ["🦶", "Fuß"], no: [["👂", "Ohr"], ["👃", "Nase"], ["👀", "Augen"]], fact: "Wir stehen auf den Füßen." },
      { ask: "Was davon ist gesund?", yes: ["🍎", "Apfel"], no: [["🍭", "Lutscher"], ["🍫", "Schokolade"], ["🍩", "Donut"]], fact: "Obst ist gesund." },
      { ask: "Was kommt auf eine kleine Wunde?", yes: ["🩹", "Pflaster"], no: [["🧦", "Socke"], ["✏️", "Stift"], ["🍪", "Keks"]], fact: "Ein Pflaster schützt die Wunde." },
      { ask: "Welches Gesicht ist traurig?", yes: ["😢", "traurig"], no: [["😀", "fröhlich"], ["😡", "wütend"], ["😴", "müde"]], fact: "Wer traurig ist, dem tut Trösten gut." },
      { ask: "Welches Gesicht ist wütend?", yes: ["😡", "wütend"], no: [["😀", "fröhlich"], ["😢", "traurig"], ["😴", "müde"]], fact: "Jeder ist einmal wütend." },
      { ask: "Welches Gesicht ist müde?", yes: ["😴", "müde"], no: [["😀", "fröhlich"], ["😡", "wütend"], ["😢", "traurig"]], fact: "Wer müde ist, braucht Schlaf." },
    ],
    people: [
      { ask: "Wer löscht das Feuer?", yes: ["🧑‍🚒", "Feuerwehr"], no: [["🧑‍🍳", "Koch"], ["🧑‍🌾", "Bauer"], ["🧑‍🚀", "Astronaut"]], fact: "Die Feuerwehr löscht das Feuer." },
      { ask: "Wer kocht im Restaurant das Essen?", yes: ["🧑‍🍳", "Koch"], no: [["🧑‍🚒", "Feuerwehr"], ["🧑‍🌾", "Bauer"], ["🧑‍🚀", "Astronaut"]], fact: "Köche kochen das Essen." },
      { ask: "Wer fliegt ins Weltall?", yes: ["🧑‍🚀", "Astronaut"], no: [["🧑‍🍳", "Koch"], ["🧑‍🌾", "Bauer"], ["🧑‍🚒", "Feuerwehr"]], fact: "Ins Weltall fliegt man mit einer Rakete." },
      { ask: "Bei welcher Farbe darfst du über die Straße gehen?", yes: ["🟢", "grün"], no: [["🔴", "rot"], ["🔵", "blau"], ["🟣", "lila"]], fact: "Bei Grün darfst du gehen. Schau trotzdem nach links und rechts." },
      { ask: "Bei welcher Farbe bleibst du an der Ampel stehen?", yes: ["🔴", "rot"], no: [["🟢", "grün"], ["🔵", "blau"], ["🟣", "lila"]], fact: "Bei Rot bleibst du stehen." },
      { ask: "Was fährt auf Schienen?", yes: ["🚂", "Zug"], no: [["🚗", "Auto"], ["🚲", "Fahrrad"], ["⛵", "Boot"]], fact: "Der Zug fährt auf Schienen." },
      { ask: "Was fliegt am Himmel?", yes: ["✈️", "Flugzeug"], no: [["🚌", "Bus"], ["🚲", "Fahrrad"], ["⛵", "Boot"]], fact: "Das Flugzeug fliegt hoch am Himmel." },
      { ask: "Was schwimmt auf dem Wasser?", yes: ["⛵", "Boot"], no: [["🚗", "Auto"], ["🚂", "Zug"], ["🚜", "Traktor"]], fact: "Das Boot schwimmt auf dem Wasser." },
      { ask: "Welches Auto hilft, wenn jemand verletzt ist?", yes: ["🚑", "Krankenwagen"], no: [["🚜", "Traktor"], ["🚌", "Bus"], ["🚕", "Taxi"]], fact: "In der Not rufst du 112 an. Dann kommt der Krankenwagen.", say: "In der Not rufst du eins, eins, zwei an. Dann kommt der Krankenwagen." },
      { ask: "Was fährt auf dem Feld?", yes: ["🚜", "Traktor"], no: [["🚑", "Krankenwagen"], ["🚕", "Taxi"], ["⛵", "Boot"]], fact: "Der Traktor hilft auf dem Feld." },
    ],
  };
  function generateQuiz(config, previous, random) {
    const item = pick(config.topics.flatMap((topic) => QUIZ[topic]).filter((x) => x.ask !== previous?.key), random);
    const cards = shuffle([item.yes, ...shuffle(item.no, random).slice(0, config.choices - 1)], random);
    return {
      key: item.ask,
      answer: item.yes[1],
      ...pictured(cards),
      speech: item.ask,
      cue: item.ask,
      // The fact is what the child learns: said after every task.
      explain: { text: item.fact, speech: item.say || item.fact, always: true },
    };
  }

  // Der Reihe nach: what happens first? "tell" is the little story at the end.
  const STORIES = [
    { steps: [["🥚", "Ei"], ["🐣", "Küken"], ["🐔", "Huhn"]], tell: "Aus dem Ei schlüpft ein Küken. Das wird ein Huhn." },
    { steps: [["🥚", "Ei"], ["🐛", "Raupe"], ["🦋", "Schmetterling"]], tell: "Aus dem Ei schlüpft eine Raupe. Die wird ein Schmetterling." },
    { steps: [["🐑", "Schaf"], ["🧶", "Wolle"], ["🧣", "Schal"]], tell: "Das Schaf gibt Wolle. Daraus wird ein Schal." },
    { steps: [["🌳", "Baum"], ["🪵", "Holz"], ["🪑", "Stuhl"]], tell: "Der Baum gibt Holz. Daraus wird ein Stuhl." },
    { steps: [["🐄", "Kuh"], ["🥛", "Milch"], ["🧀", "Käse"]], tell: "Die Kuh gibt Milch. Daraus wird Käse." },
    { steps: [["🧱", "Steine"], ["🏗️", "Baustelle"], ["🏠", "Haus"]], tell: "Auf der Baustelle wird aus Steinen ein Haus." },
    { steps: [["👶", "Baby"], ["🧒", "Kind"], ["🧓", "Oma oder Opa"]], tell: "Aus dem Baby wird ein Kind. Viel später wird man alt." },
    { steps: [["🥣", "Teig"], ["🎂", "Torte"], ["🍰", "Stück Torte"]], tell: "Aus Teig wird eine Torte. Dann gibt es ein Stück." },
    { steps: [["🥚", "Ei"], ["🐣", "Schlüpfen"], ["🐥", "Küken"], ["🐔", "Huhn"]], tell: "Das Küken schlüpft aus dem Ei, wächst und wird ein Huhn." },
    { steps: [["👶", "Baby"], ["🧒", "Kind"], ["🧑", "Erwachsene"], ["🧓", "Oma oder Opa"]], tell: "Erst ist man ein Baby, dann ein Kind, dann erwachsen, dann alt." },
    { steps: [["🌱", "Pflänzchen"], ["🌳", "Baum"], ["🌸", "Blüte"], ["🍎", "Apfel"]], tell: "Das Pflänzchen wird ein Baum. Er blüht, dann wachsen Äpfel." },
    { steps: [["🌾", "Getreide"], ["🥣", "Teig"], ["🍞", "Brot"], ["🥪", "Butterbrot"]], tell: "Aus Getreide wird Teig, dann Brot, dann ein Butterbrot." },
    { steps: [["🐄", "Kuh"], ["🥛", "Milch"], ["🧀", "Käse"], ["🥪", "Käsebrot"]], tell: "Die Kuh gibt Milch. Daraus wird Käse. Der kommt aufs Brot." },
    { steps: [["🥣", "Teig"], ["🎂", "Torte"], ["🍰", "Stück Torte"], ["🍽️", "leerer Teller"]], tell: "Aus Teig wird eine Torte. Am Ende ist der Teller leer." },
  ];
  // From small to big, with clear steps between them.
  const ANIMAL_SIZES = [["🐜", "Ameise"], ["🐭", "Maus"], ["🐱", "Katze"], ["🐴", "Pferd"], ["🐘", "Elefant"], ["🐋", "Wal"]];
  const SIZE_THINGS = [["🎈", "Luftballon"], ["🌳", "Baum"], ["⭐", "Stern"], ["🐟", "Fisch"], ["🍎", "Apfel"], ["🧸", "Teddy"], ["⛄", "Schneemann"], ["🏠", "Haus"]];
  const SIZE_NAMES = { 3: ["klein", "mittel", "groß"], 4: ["ganz klein", "klein", "groß", "ganz groß"] };
  function generateStory(config, previous, random) {
    let steps;
    let thing = null;
    let tell;
    if (config.kind === "size") {
      thing = pick(SIZE_THINGS.filter(([, word]) => word !== previous?.thing), random);
      steps = SIZE_NAMES[config.count].map((word) => [thing[0], word]);
      tell = "Vom Kleinsten bis zum Größten!";
    } else if (config.kind === "animals") {
      steps = shuffle([...ANIMAL_SIZES.keys()], random).slice(0, config.count).sort((a, b) => a - b).map((i) => ANIMAL_SIZES[i]);
      tell = `Am kleinsten: ${steps[0][1]}. Am größten: ${steps.at(-1)[1]}.`;
    } else ({ steps, tell } = pick(STORIES.filter((x) => x.steps.length === config.count && x.tell !== previous?.tell), random));
    const order = steps.map(([, word]) => word);
    let cards = shuffle(order, random);
    if (cards.join() === order.join()) cards = [...cards.slice(1), cards[0]];
    return {
      kind: config.kind,
      thing: thing?.[1] ?? null,
      tell,
      order,
      cards,
      icons: Object.fromEntries(steps.map(([icon, word]) => [word, icon])),
      answer: order.join(", "),
      key: `${thing?.[1] ?? ""} ${order.join()}`,
      speech: null,
      cue: `Reihenfolge: ${order.join(", ")}`,
      explain: { text: tell, speech: tell, always: config.kind === "story" },
    };
  }

  // Digits that look alike; offered as wrong cards first.
  const DIGIT_TWINS = { 1: [7, 10], 2: [5, 7], 3: [8, 5], 4: [1, 9], 5: [2, 3], 6: [9, 8], 7: [1, 2], 8: [3, 6], 9: [6, 8], 10: [1, 9] };
  // Zahlen bis 10: hear a digit, match it with a quantity, rows of numbers.
  function generateDigits(config, random) {
    if (config.ask === "hear" || config.ask === "quantity") {
      const n = between(1, config.max, random);
      const others = shuffle(Array.from({ length: config.max }, (_, i) => i + 1), random);
      const twins = config.twins ? DIGIT_TWINS[n].filter((x) => x <= config.max) : [];
      const wrong = [...new Set([...twins, ...others])].filter((x) => x !== n).slice(0, config.choices - 1);
      const name = capitalize(numberWord(n));
      const hear = config.ask === "hear";
      return {
        ask: config.ask,
        number: n,
        icon: hear ? null : pick(COUNT_THINGS, random)[0],
        dots: Boolean(config.dots),
        answer: String(n),
        choices: shuffle([n, ...wrong], random).map(String),
        speech: hear ? `Wo ist die ${name}?` : null,
        cue: hear ? `Wo ist die ${name}?` : `Die Zahl ist ${n}. Wo sind genauso viele?`,
        explain: { text: `Das ist die ${n}.`, speech: `Das ist die ${name}.` },
      };
    }
    // A row with one gap: the next number, one in between, or counting down.
    const down = config.ask === "back";
    const next = config.ask === "next";
    const length = next ? 4 : 5;
    const start = between(1, config.max - length + 1, random);
    const row = Array.from({ length }, (_, i) => (down ? start + length - 1 - i : start + i));
    const gap = next ? length - 1 : between(1, length - 1, random);
    const value = row[gap];
    return {
      ask: config.ask,
      number: value,
      row: row.map((x, i) => (i === gap ? null : x)),
      gap,
      key: `${row.join()} ${gap}`,
      answer: String(value),
      choices: nearCounts(value, config.choices, config.max, random),
      speech: null,
      cue: `Reihe: ${row.map((x, i) => (i === gap ? "?" : x)).join(", ")}`,
      explain: { text: `${row.join(", ")}.`, speech: `${capitalize(row.map(numberWord).join(", "))}.` },
    };
  }

  /*
   * Dazu und weg: the first sums as little stories. Each thing has its one
   * form, its plural and the way it leaves the picture.
   */
  const SUM_THINGS = [
    ["🍎", "ein Apfel", "Äpfel", "kommt weg", "kommen weg"],
    ["🍓", "eine Erdbeere", "Erdbeeren", "kommt weg", "kommen weg"],
    ["🍪", "ein Keks", "Kekse", "kommt weg", "kommen weg"],
    ["🐟", "ein Fisch", "Fische", "schwimmt weg", "schwimmen weg"],
    ["🎈", "ein Luftballon", "Luftballons", "fliegt weg", "fliegen weg"],
    ["🦋", "ein Schmetterling", "Schmetterlinge", "fliegt weg", "fliegen weg"],
    ["🐞", "ein Marienkäfer", "Marienkäfer", "fliegt weg", "fliegen weg"],
    ["🐣", "ein Küken", "Küken", "läuft weg", "laufen weg"],
  ];
  function generateAddup(config, previous, random) {
    const plus = pick(config.ops, random) === "+";
    const total = between(config.min || 2, config.max, random);
    const part = between(1, total - 1, random);
    const [a, b, result] = plus ? [part, total - part, total] : [total, part, total - part];
    const [icon, one, many, goes, go] = pick(SUM_THINGS.filter(([x]) => x !== previous?.icon), random);
    const some = (n) => (n === 1 ? one : `${numberWord(n)} ${many}`);
    const change = plus ? (b === 1 ? "kommt dazu" : "kommen dazu") : b === 1 ? goes : go;
    const pictures = config.pictures !== false;
    const sum = `${numberWord(a)} ${plus ? "plus" : "minus"} ${numberWord(b)}`;
    const first = `Da ${a === 1 ? "ist" : "sind"} ${some(a)}.`;
    const then = `${capitalize(some(b))} ${change}.`;
    return {
      op: plus ? "+" : "-",
      a,
      b,
      number: result,
      icon,
      withPictures: pictures,
      equation: Boolean(config.equation),
      dots: Boolean(config.dots),
      key: `${a}${plus ? "+" : "-"}${b}`,
      answer: String(result),
      choices: nearCounts(result, config.choices, 10, random),
      speech: pictures
        ? [
            { de: first, highlight: ".sum-a" },
            { de: then, highlight: ".sum-b" },
            "Wie viele sind es jetzt?",
          ]
        : `Wie viel ist ${sum}?`,
      cue: pictures ? `${first} ${then} Wie viele sind es jetzt?` : `Wie viel ist ${sum}?`,
      explain: {
        text: `${a} ${plus ? "+" : "−"} ${b} = ${result}`,
        speech: `${capitalize(sum)} ist ${numberWord(result)}.`,
      },
    };
  }

  /*
   * Der Zehner-Karton: how our numbers are built. Ten eggs fill a carton (one
   * ten), the rest stays single; the front digit counts the cartons, the back
   * one the single eggs. "pack": the child fills the carton egg by egg;
   * "count": the cartons are full already; "find": the number is given.
   */
  function generateTenbox(config, random) {
    let n;
    if (config.tens) {
      const tens = between(config.tens[0], config.tens[1], random);
      let ones = between(config.ones[0], config.ones[1], random);
      // 22 reads the same both ways: nothing to learn about the places.
      while (config.swap && ones === tens) ones = between(config.ones[0], config.ones[1], random);
      n = tens * 10 + ones;
    } else n = between(config.min, config.max, random);
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    const swap = config.swap ? ones * 10 + tens : null;
    let choices;
    if (config.swap) {
      const near = shuffle([n + 1, n - 1, n + 10, n - 10], random).filter((x) => x > 10 && x !== swap);
      choices = shuffle([n, swap, ...near].slice(0, config.choices), random);
    } else if (config.ones)
      // Counting the cartons only (3 for 30) is the typical mistake here.
      choices = shuffle([tens, ...nearCounts(tens, config.choices - 1, 6, random).map((x) => x * 10)], random);
    else choices = nearCounts(n, config.choices, 20, random);
    const front = tens === 1 ? "ein voller Karton" : `${numberWord(tens)} volle Kartons`;
    const back = ones === 0 ? "kein einzelnes Ei" : ones === 1 ? "ein einzelnes Ei" : `${numberWord(ones)} einzelne Eier`;
    const find = config.ask === "find";
    return {
      ask: config.ask,
      number: n,
      tens,
      ones,
      swap: swap === null ? null : String(swap),
      dots: Boolean(config.dots),
      answer: String(n),
      choices: choices.map(String),
      speech: find ? `Wo sind ${numberWord(n)} Eier?` : "Wie viele Eier sind es zusammen?",
      cue: find ? `Wo sind ${n} Eier?` : "Wie viele Eier sind es zusammen? In jedem Karton sind zehn.",
      // Said after the first task of a round and after mistakes.
      explain: {
        text: `${n}: ${front}, ${back}.`,
        speech: `Vorne die ${capitalize(numberWord(tens))}: ${front}. Hinten die ${capitalize(numberWord(ones))}: ${back}. Das ist ${numberWord(n)}.`,
        once: true,
      },
    };
  }

  function generateEnding(config, previous, random) {
    const ask = config.ask === "both" ? pick(["ending", "word"], random) : config.ask;
    const items = ENDING_WORDS.filter(
      (x) =>
        config.kinds.includes(x.kind) &&
        (!config.picture || x.icon) &&
        x.word !== previous?.word &&
        (ask !== "ending" || config.picture || !ENDING_TWINS.has(x.word)),
    );
    const item = pick(items, random);
    const choices =
      ask === "ending"
        ? shuffle(["el", "en", "er"], random)
        : shuffle([item.word, item.stem + item.end[1], item.stem + item.end[1] + item.end[0]], random);
    const answer = ask === "ending" ? item.end : item.word;
    const shown = item.syllables.join("-");
    return {
      ask,
      word: item.word,
      icon: item.icon,
      picture: Boolean(config.picture && item.icon),
      stem: item.stem,
      syllables: item.syllables,
      key: item.word,
      answer,
      choices,
      speech: item.word,
      tip: ask === "ending" ? ENDING_TIPS.ending : ENDING_TIPS.word,
      explain: {
        text: `${shown}: Am Ende steht ${item.end}. Jede Silbe braucht einen Selbstlaut, auch wenn man ihn kaum hört.`,
        speech: `${item.word}. Jede Silbe braucht einen Selbstlaut, auch wenn man ihn kaum hört.`,
      },
      cue: `Wort: „${item.word}“`,
    };
  }

  /* ---------- German: ABC words, capital letters ---------- */
  // Index of the first letter where two words differ (or the shorter length).
  function firstDifference(a, b) {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    let i = 0;
    while (i < x.length && i < y.length && x[i] === y[i]) i++;
    return i;
  }
  const abcCompare = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);
  // Words that share their first `prefix` letters and differ in the next one.
  function abcGroups(pool, prefix, size) {
    const groups = {};
    for (const item of pool) {
      const low = item.word.toLowerCase();
      if (low.length <= prefix) continue;
      const start = low.slice(0, prefix);
      ((groups[start] ??= {})[low[prefix]] ??= []).push(item);
    }
    return Object.values(groups).filter((group) => Object.keys(group).length >= size);
  }
  function abcGroupPick(pool, prefix, size, random) {
    const group = pick(abcGroups(pool, prefix, size), random);
    return shuffle(Object.keys(group), random)
      .slice(0, size)
      .map((next) => pick(group[next], random));
  }
  /*
   * Word cards to tap in ABC order. Plain levels: different first letters.
   * "prefix": all words share their first letters, the next one decides.
   * "pair": two words share the first (prefix) letters, the others differ.
   */
  function generateAbcWords(config, previous, random) {
    const pool = ABC_WORDS.filter((x) => !config.picture || x.icon);
    let words;
    if (config.prefix && !config.pair) words = abcGroupPick(pool, config.prefix, config.count, random);
    else {
      words = config.pair ? abcGroupPick(pool, config.prefix || 1, 2, random) : [];
      const used = new Set(words.map((x) => x.word[0]));
      for (const item of shuffle(pool, random)) {
        if (words.length >= config.count) break;
        if (used.has(item.word[0])) continue;
        used.add(item.word[0]);
        words.push(item);
      }
    }
    const order = words.map((x) => x.word).sort(abcCompare);
    // The letter that decides each word's place is marked in the help.
    const marks = Object.fromEntries(
      order.map((word, i) => [
        word,
        Math.max(
          i > 0 ? firstDifference(order[i - 1], word) : 0,
          i < order.length - 1 ? firstDifference(word, order[i + 1]) : 0,
        ),
      ]),
    );
    let cards = shuffle(order, random);
    if (cards.join() === order.join()) cards = [...cards.slice(1), cards[0]];
    // The neighbours with the longest common start explain the rule.
    const shared = order.slice(1).map((word, i) => ({ a: order[i], b: word, n: firstDifference(order[i], word) }));
    const closest = shared.sort((x, y) => y.n - x.n)[0];
    const counts = ["erste", "zweite", "dritte", "vierte"];
    const explain =
      closest.n > 0
        ? (() => {
            const text = `${closest.a} kommt vor ${closest.b}: ${closest.n === 1 ? "Der erste Buchstabe ist gleich" : `Die ersten ${numberWord(closest.n)} Buchstaben sind gleich`}, darum zählt der ${counts[closest.n]}.`;
            return { text, speech: text };
          })()
        : null;
    return {
      order,
      cards,
      icons: Object.fromEntries(words.map((x) => [x.word, x.icon])),
      picture: Boolean(config.picture),
      marks,
      shared: closest.n,
      help: helpSegment(order.map((word) => (word[marks[word]] || word.at(-1)).toUpperCase())),
      answer: order.join(" "),
      key: order.join(" "),
      speech: null,
      ...(explain ? { explain } : {}),
      cue: `Wörter: ${cards.join(", ")}`,
    };
  }
  // "Der [Hund|N] bellt." → tokens with the word, punctuation and why it is
  // written with a capital: S start, N noun, E name, Nv verb as noun, Ng feeling.
  function parseCapital(sentence) {
    return sentence.split(" ").map((token, i) => {
      const tagged = token.match(/^\[([^|\]]+)\|(\w+)\](.*)$/);
      const plain = tagged ? null : token.match(/^([\p{L}-]+)(.*)$/u);
      const word = tagged ? tagged[1] : plain[1];
      const punct = tagged ? tagged[3] : plain[2];
      const capital = word[0] !== word[0].toLowerCase();
      const type = tagged ? tagged[2] : capital ? "N" : null;
      return { word, punct, type, kind: i === 0 ? "S" : type };
    });
  }
  const listWords = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} und ${words.at(-1)}` : words[0]);
  const CAPITAL_RULES = {
    S: "Am Satzanfang schreibt man groß.",
    N: "Nomen schreibt man groß.",
    E: "Namen schreibt man groß.",
    Nv: "Mit einem Begleiter wie das, dem, beim oder zum davor wird ein Verb zum Nomen.",
    Ng: "Auch Gefühle und Gedanken sind Nomen.",
  };
  // One sentence per reason, in the order the words appear.
  function capitalExplain(targets) {
    const kinds = [...new Set(targets.map((x) => x.kind))];
    const text = kinds
      .map((kind) => `${listWords(targets.filter((x) => x.kind === kind).map((x) => x.word))}: ${CAPITAL_RULES[kind]}`)
      .join(" ");
    return { text, speech: text };
  }
  /*
   * Groß oder klein? The sentence is shown in lower case; the child taps the
   * words written with a capital. Without "start" the first word is given.
   */
  function generateCapital(config, previous, random) {
    const items = CAPITAL_SENTENCES.map((sentence) => {
      const tokens = parseCapital(sentence);
      const targets = tokens.filter((x, i) => x.kind && (i > 0 || config.start));
      return { sentence, tokens, targets };
    }).filter(({ tokens, targets }) => {
      const later = tokens.slice(1);
      if (!config.names && later.some((x) => x.type === "E")) return false;
      if (!config.tricky && later.some((x) => x.type === "Nv" || x.type === "Ng")) return false;
      return targets.length >= config.min && targets.length <= config.max;
    });
    // Every second sentence shows what the level is about: a name, or a verb
    // used as a noun or a feeling.
    const focus = [
      ...(config.names ? [["E"]] : []),
      ...(config.tricky ? [["Nv", "Ng"]] : []),
    ];
    const wanted = focus.length && random() < 0.5 ? pick(focus, random) : null;
    const pool = items.filter(
      (x) => (!wanted || x.targets.some((t) => wanted.includes(t.type))) && x.sentence !== previous?.key,
    );
    const item = pick(pool.length ? pool : items, random);
    const tokens = item.tokens.map((x, i) => {
      const tappable = i > 0 || Boolean(config.start);
      const target = Boolean(x.kind) && tappable;
      return { ...x, tappable, target, shown: tappable ? x.word.toLowerCase() : x.word };
    });
    const answers = tokens.flatMap((x, i) => (x.target ? [String(i)] : []));
    const plain = item.tokens.map((x) => x.word + x.punct).join(" ");
    const shown = tokens.map((x) => x.shown + x.punct).join(" ");
    return {
      tokens,
      answers,
      // Every word that can be tapped (the first one only with "start").
      taps: tokens.flatMap((x, i) => (x.tappable ? [String(i)] : [])),
      answer: answers.join(" "),
      key: item.sentence,
      sentenceStart: Boolean(config.start),
      names: Boolean(config.names),
      tricky: Boolean(config.tricky),
      speech: plain,
      explain: capitalExplain(tokens.filter((x) => x.target)),
      cue: `Satz: „${shown}“`,
    };
  }

  function generateTense(config, previous, random) {
    const kind = pick(config.ask, random);
    const verbs = TENSE_VERBS.filter(
      (x) => (config.strong == null || x.strong === config.strong) && x.inf !== previous?.verb,
    );
    const verb = pick(verbs, random);
    const stem = verb.inf.slice(0, -2);
    // Regular endings on an irregular verb: "gehte", "gegeht".
    const regularPast = stem + (/[dt]$/.test(stem) ? "ete" : "te");
    const regularPart = `ge${stem}${/[dt]$/.test(stem) ? "et" : "t"}`;
    const present = tenseSentence(verb, "present", "Heute");
    // An example with another verb of the same kind (second help step).
    const other = pick(
      TENSE_VERBS.filter((x) => x.strong === verb.strong && x.inf !== verb.inf),
      random,
    );
    const base = { kind, verb: verb.inf, strong: verb.strong, key: `${kind}|${verb.inf}` };
    if (kind === "past" || kind === "part") {
      const past = kind === "past";
      const answer = past ? verb.past : verb.part;
      const wrong = past
        ? verb.strong
          ? [regularPast, verb.part, verb.present]
          : [verb.present, verb.part]
        : verb.strong
          ? [regularPart, verb.past]
          : [`ge${stem}en`, verb.past];
      const sentence = past
        ? { before: "Gestern", after: `ich ${verb.rest}.` }
        : { before: `Gestern ${verb.aux} ich ${verb.rest}`, after: "." };
      const full = tenseSentence(verb, past ? "past" : "perfect", "Gestern");
      const example = past
        ? [tenseSentence(other, "present", "Heute"), tenseSentence(other, "past", "Gestern")]
        : [tenseSentence(other, "present", "Heute"), tenseSentence(other, "perfect", "Gestern")];
      return {
        ...base,
        present,
        ...sentence,
        answer,
        choices: shuffle([answer, ...wrong.slice(0, config.choices - 1)], random),
        example,
        speech: [present, `${sentence.before} …${sentence.after === "." ? "" : ` ${sentence.after}`}`],
        explain: { text: `${present} ${full}`, speech: [present, full] },
        cue: `Vorlesen: ${present} ${sentence.before} … ${sentence.after}`,
      };
    }
    if (kind === "aux") {
      const full = tenseSentence(verb, "perfect", "Gestern");
      return {
        ...base,
        present,
        before: "Gestern",
        after: `ich ${verb.rest} ${verb.part}.`,
        answer: verb.aux,
        choices: shuffle(["habe", "bin"], random),
        speech: [present, `Gestern … ich ${verb.rest} ${verb.part}.`],
        explain: {
          text: `${full} ${verb.aux === "bin" ? "Bei Bewegung von einem Ort zum anderen (gehen, laufen, fahren) sagt man bin." : "Die meisten Verben bilden das Perfekt mit habe."}`,
          speech: [full],
        },
        cue: `Vorlesen: ${present} Gestern … ich ${verb.rest} ${verb.part}.`,
      };
    }
    // Name the tense of a sentence without a time word.
    const tense = pick(config.tenses, random);
    const sentence = tenseSentence(verb, tense);
    const choices = shuffle([...config.tenses], random).slice(0, config.choices);
    if (!choices.includes(tense)) choices[0] = tense;
    return {
      ...base,
      key: `${tense}|${verb.inf}`,
      tense,
      sentence,
      answer: tense,
      choices: shuffle(choices, random),
      labels: Object.fromEntries(Object.entries(TENSES).map(([id, x]) => [id, x.label])),
      say: Object.fromEntries(Object.entries(TENSES).map(([id, x]) => [id, x.speech])),
      forms: config.tenses.map((id) => ({ id, label: TENSES[id].label, text: tenseSentence(other, id) })),
      speech: sentence,
      explain: {
        text: `„${sentence}“ – ${TENSES[tense].label}.`,
        speech: [sentence, `Das ist ${TENSES[tense].speech}.`],
      },
      cue: `Satz: „${sentence}“`,
    };
  }

  /*
   * Mental arithmetic up to 20 (grade 2): quick plus and minus tasks of the
   * workbook kinds ("blitz"), completing to 8, 9, 10 and 20 ("complete"),
   * doubling and halving ("double"), swapped and inverse tasks ("family").
   * "parts" is the equation, null the gap. Speech comes from the shown text.
   */
  const mathSpeech = (text) =>
    capitalize(
      text
        // "1 Zehner" is "ein Zehner", never "eins Zehner".
        .replace(/\b1 (?=(Einer|Zehner|Hunderter|Tausender)\b)/g, "ein ")
        .replace(/\d+/g, (n) => numberWord(Number(n)))
        .replace(/(^|\s)\?(?=\s|$)/g, "$1wie viel")
        .replace(/ · /g, " mal ")
        .replace(/ : /g, " geteilt durch ")
        .replace(/ \+ /g, " plus ")
        .replace(/ − /g, " minus ")
        .replace(/ = /g, " ist "),
    );
  // Speech parts in the middle of a sentence start in lower case.
  const mathWords = (text) => mathSpeech(text).replace(/^./, (x) => x.toLowerCase());
  const said = (text) => ({ text, speech: mathSpeech(text) });
  const signOf = (minus) => (minus ? "−" : "+");
  const BLITZ_KINDS = ["plus10", "plusTeen", "plusCross", "minus10", "minusTeen", "minusCross"];
  // One task of a kind: { a, b, minus, special, sub } with a result from 1 to 20.
  function blitzPair(kind, random) {
    const d = (min, max) => between(min, max, random);
    const swap = (a, b, p = 0.3) => (random() < p ? { a: b, b: a } : { a, b });
    switch (kind) {
      case "plus01": {
        const special = pick([0, 1, 10], random);
        return { ...swap(d(2, special === 10 ? 10 : 19), special), minus: false, special };
      }
      case "plus5":
        return { ...swap(d(1, 10), 5, 0.5), minus: false, special: 5 };
      case "double": {
        const n = d(2, 10);
        return { a: n, b: n, minus: false };
      }
      case "plus10": {
        const a = d(1, 9);
        return { a, b: d(1, 10 - a), minus: false };
      }
      case "plusTeen": {
        const a = 10 + d(1, 8);
        return { ...swap(a, d(1, 9 - (a % 10))), minus: false };
      }
      case "plusCross": {
        let a;
        let b;
        do [a, b] = [d(2, 9), d(2, 9)];
        while (a + b <= 10);
        return { a, b, minus: false };
      }
      case "minus01": {
        const special = pick([0, 1], random);
        return { a: d(2, 20), b: special, minus: true, special };
      }
      case "minus5_10": {
        const special = pick([5, 10], random);
        return { a: special === 10 ? d(11, 20) : d(6, 20), b: special, minus: true, special };
      }
      case "minusHalf": {
        // Halving (14 − 7), splitting the ten (10 − 4), taking all ones (17 − 7).
        const sub = pick(["half", "ten", "ones"], random);
        if (sub === "half") {
          const n = d(2, 10);
          return { a: 2 * n, b: n, minus: true, sub };
        }
        if (sub === "ten") return { a: 10, b: d(1, 9), minus: true, sub };
        const a = d(11, 19);
        return { a, b: a % 10, minus: true, sub };
      }
      case "minus10": {
        const a = d(3, 10);
        return { a, b: d(1, a - 1), minus: true };
      }
      case "minusTeen": {
        const a = 10 + d(2, 9);
        const ones = a % 10;
        // Mostly a single digit (17 − 4), sometimes a teen (17 − 13).
        if (random() < 0.25) return { a, b: 10 + d(1, ones - 1), minus: true };
        return { a, b: d(1, ones), minus: true };
      }
      default: {
        // minusCross: 13 − 5, back over the ten.
        let a;
        let b;
        do [a, b] = [d(11, 18), d(2, 9)];
        while (a % 10 >= b);
        return { a, b, minus: true };
      }
    }
  }
  // The explanation said after solving; the steps over the ten also help.
  function blitzExplain(kind, { a, b, minus, sub }, result) {
    if (kind === "plusCross") {
      const first = 10 - a;
      return said(`${a} + ${first} = 10, 10 + ${b - first} = ${result}.`);
    }
    if (kind === "minusCross") {
      const first = a % 10;
      return said(`${a} − ${first} = 10, 10 − ${b - first} = ${result}.`);
    }
    if (kind === "plusTeen") {
      // The ones first, in the order of the task: 14 + 3 → 4 + 3, 3 + 14 → 3 + 4.
      const ones = a > b ? `${a % 10} + ${b}` : `${a} + ${b % 10}`;
      return said(`${ones} = ${result - 10}, also ${a} + ${b} = ${result}.`);
    }
    if (kind === "minusTeen") {
      if (b > 10) return said(`${a} − 10 = ${a - 10}, ${a - 10} − ${b - 10} = ${result}.`);
      return said(`${a % 10} − ${b} = ${(a % 10) - b}, also ${a} − ${b} = ${result}.`);
    }
    if (kind === "double") return said(`${a} + ${b} = ${result}. Das Doppelte von ${a} ist ${result}.`);
    if (sub === "half") return said(`${a} − ${b} = ${result}. Die Hälfte von ${a} ist ${b}.`);
    return said(`${a} ${signOf(minus)} ${b} = ${result}.`);
  }
  // Typical slips: forgetting the ten, counting the start number, the wrong sign.
  function blitzSlips(kind, { a, b, minus, special }, result) {
    if (kind === "plus01" || kind === "minus01")
      return special === 0 ? [minus ? result - 1 : result + 1] : [a === special ? b : a];
    if (kind === "minus5_10") return special === 10 ? [a - 1] : [result + 1];
    if (kind === "plusCross" || kind === "plusTeen") return [result - 10, result - 1];
    // 13 − 5: the smaller ones digit taken from the bigger one (5 − 3 = 2 → 12).
    if (kind === "minusCross") return [10 + b - (a % 10), result + 1];
    if (kind === "minusTeen") return b > 10 ? [a - (b - 10)] : [result - 10, result + 1];
    return minus ? [result + 1, a + b] : [result - 1, result + 1];
  }
  // Two terms to compare (Terme vergleichen): at most two apart, often equal.
  function termsQuestion(random) {
    const term = () => {
      const pair = blitzPair(pick(BLITZ_KINDS, random), random);
      const text = `${pair.a} ${signOf(pair.minus)} ${pair.b}`;
      return { text, value: pair.minus ? pair.a - pair.b : pair.a + pair.b, speech: mathWords(text) };
    };
    const left = term();
    const equal = random() < 0.35;
    let right;
    do right = term();
    while (
      right.text === left.text ||
      (equal ? right.value !== left.value : right.value === left.value || Math.abs(right.value - left.value) > 2)
    );
    const answer = left.value < right.value ? "<" : left.value > right.value ? ">" : "=";
    const words = { "<": "ist kleiner als", ">": "ist größer als", "=": "ist genauso viel wie" };
    return {
      kind: "terms",
      left,
      right,
      key: `${left.text}|${right.text}`,
      answer,
      choices: ["<", "=", ">"],
      speech: `${left.speech} und ${right.speech}`,
      explain: {
        text: `${left.text} = ${left.value}, ${right.text} = ${right.value}. ${left.value} ${words[answer]} ${right.value}.`,
        speech: `${capitalize(left.speech)} ist ${numberWord(left.value)}, ${right.speech} ist ${numberWord(right.value)}. ${capitalize(numberWord(left.value))} ${words[answer]} ${numberWord(right.value)}.`,
      },
      cue: `Vorlesen: ${left.text} und ${right.text}`,
    };
  }
  // Three numbers (gemischt B): 7 + 5 − 3, every step stays from 1 to 20.
  function chainQuestion(config, random) {
    let a;
    let b;
    let c;
    let ops;
    let middle;
    let result;
    do {
      [a, b, c] = [between(2, 20, random), between(1, 9, random), between(1, 9, random)];
      ops = [random() < 0.5, random() < 0.5];
      middle = ops[0] ? a - b : a + b;
      result = ops[1] ? middle - c : middle + c;
    } while (middle < 1 || middle > 20 || result < 1 || result > 20 || result === a);
    const [s1, s2] = ops.map(signOf);
    // Slip: the second sign read like the first one.
    const sameSign = ops[0] ? middle - c : middle + c;
    return {
      kind: "chain",
      a,
      b,
      c,
      middle,
      result,
      parts: [a, s1, b, s2, c, "=", null],
      number: result,
      answer: String(result),
      key: `${a}${s1}${b}${s2}${c}`,
      choices: numberOptions(result, [sameSign], [result + 1, result - 1, result + 2, result - 2], config.choices, random, [], 20),
      first: said(`${a} ${s1} ${b} = ${middle}`),
      speech: mathWords(`${a} ${s1} ${b} ${s2} ${c}`),
      explain: said(`${a} ${s1} ${b} = ${middle}, ${middle} ${s2} ${c} = ${result}.`),
      cue: `Vorlesen: ${a} ${s1} ${b} ${s2} ${c} = ?`,
    };
  }
  function generateBlitz(config, random) {
    const kind = pick(config.ops, random);
    if (kind === "terms") return termsQuestion(random);
    if (kind === "chain") return chainQuestion(config, random);
    const pair = blitzPair(kind, random);
    const { a, b, minus } = pair;
    const result = minus ? a - b : a + b;
    const sign = signOf(minus);
    return {
      kind,
      ...pair,
      result,
      parts: [a, sign, b, "=", null],
      number: result,
      answer: String(result),
      key: `${a}${sign}${b}`,
      choices: numberOptions(
        result,
        blitzSlips(kind, pair, result),
        [result + 1, result - 1, result + 2, result - 2, minus ? a + b : result + 10],
        config.choices,
        random,
        [],
        20,
      ),
      speech: mathWords(`${a} ${sign} ${b}`),
      explain: blitzExplain(kind, pair, result),
      cue: `Vorlesen: ${a} ${sign} ${b} = ?`,
    };
  }
  /*
   * Grade 3 tasks up to 100 carry their own stepped help: "tip" after the
   * first mistake, "help" (shown) after the second, "help2" after the third.
   */
  // Completing to 50 or 100: first to the next full ten, then on.
  function completeBig(config, target, random) {
    const tens = config.from === "tens";
    let a;
    // Full tens from 20 on, so the help never says "1 Zehner".
    do a = tens ? 10 * between(2, target / 10 - 1, random) : between(11, target - 2, random);
    while (!tens && a % 10 === 0);
    const b = target - a;
    const next = Math.ceil(a / 10) * 10;
    // 93 + ? = 100: the next ten is the target already, so only the ones count.
    const near = next === target;
    // Slip: each digit completed to 10 (37 + 73 = 100), or the count of tens.
    const slips = tens ? [b / 10] : [b + 10];
    return {
      a,
      b,
      target,
      parts: [a, "+", null, "=", target],
      number: b,
      answer: String(b),
      key: `${a}|${target}`,
      choices: numberOptions(b, slips, [b + 1, b - 1, b + 10, b - 10, b + 2], config.choices, random, [], 100),
      speech: `${numberWord(a)} plus wie viel ist ${numberWord(target)}?`,
      tip: tens
        ? said(`Wie viele Zehner fehlen bis ${target}?`)
        : near
          ? said(`Schau auf die Einer: Wie viele fehlen bis zum nächsten Zehner?`)
          : said(`Rechne erst bis zum nächsten Zehner, dann bis ${target}.`),
      help: tens
        ? said(`${a / 10} Zehner + ? Zehner = ${target / 10} Zehner`)
        : near
          ? said(`${a % 10} + ? = 10`)
          : said(`${a} + ${next - a} = ${next}`),
      help2: tens || near ? null : said(`${a} + ${next - a} = ${next}, ${next} + ${target - next} = ${target}`),
      explain: tens || near
        ? said(`${a} + ${b} = ${target}.`)
        : said(`${a} + ${next - a} = ${next}, ${next} + ${target - next} = ${target}. Also ${a} + ${b} = ${target}.`),
      cue: `Vorlesen: ${a} + ? = ${target}`,
    };
  }
  // Das Doppelte und die Hälfte up to 100: tens and ones apart.
  function doubleBig(config, ask, random) {
    const double = ask === "double";
    const ok = (x) => {
      const [t, o] = [Math.floor(x / 10), x % 10];
      if (double) return config.carry ? o >= 5 : o <= 4;
      // Odd tens from 30 on (12 to 18 split into 0 + 14 makes no sense).
      return x % 2 === 0 && (config.carry ? t % 2 === 1 && t >= 3 : t % 2 === 0);
    };
    let n;
    do n = double ? between(11, 49, random) : 2 * between(6, 49, random);
    while (!ok(n));
    const result = double ? 2 * n : n / 2;
    const t = n - (n % 10);
    const o = n % 10;
    if (double) {
      return {
        ask,
        n,
        number: result,
        answer: String(result),
        key: `${ask}|${n}`,
        // Slips: the carry forgotten (37 → 64), only the tens doubled (34 → 64).
        choices: numberOptions(
          result,
          [config.carry ? 2 * t + ((2 * o) % 10) : 2 * t + o],
          [result + 10, result - 10, result + 1, result - 1, result + 2],
          config.choices,
          random,
          [n],
          100,
        ),
        speech: `Das Doppelte von ${numberWord(n)}`,
        tip: said(o ? "Verdopple erst die Zehner, dann die Einer." : "Verdopple die Zehner."),
        help: o ? said(`${t} + ${t} = ${2 * t}, ${o} + ${o} = ${2 * o}`) : said(`${t / 10} Zehner + ${t / 10} Zehner = ${t / 5} Zehner`),
        explain: o
          ? said(`Das Doppelte von ${n}: ${t} + ${t} = ${2 * t}, ${o} + ${o} = ${2 * o}, zusammen ${result}.`)
          : said(`Das Doppelte von ${n} ist ${result}: ${n} + ${n} = ${result}.`),
        cue: `Vorlesen: das Doppelte von ${n}`,
      };
    }
    // Odd tens: split so both parts halve well (74 = 60 + 14).
    const [first, second] = config.carry ? [t - 10, o + 10] : [t, o];
    return {
      ask,
      n,
      number: result,
      answer: String(result),
      key: `${ask}|${n}`,
      // Slips: the tens halved and rounded down (74 → 32), the ones kept (86 → 46).
      choices: numberOptions(
        result,
        [config.carry ? Math.floor(t / 20) * 10 + o / 2 : t / 2 + o],
        [result + 10, result - 10, result + 1, result - 1, result + 5],
        config.choices,
        random,
        [n],
        100,
      ),
      speech: `Die Hälfte von ${numberWord(n)}`,
      tip: config.carry
        ? said(`Zerlege ${n} so, dass sich beide Teile gut halbieren lassen.`)
        : said(o ? "Halbiere erst die Zehner, dann die Einer." : "Halbiere die Zehner."),
      help: config.carry
        ? said(`${n} = ${first} + ${second}. Die Hälfte von ${first} ist ${first / 2}, die Hälfte von ${second} ist ${second / 2}.`)
        : o
          ? said(`Die Hälfte von ${t} ist ${t / 2}, die Hälfte von ${o} ist ${o / 2}.`)
          : said(`Die Hälfte von ${t / 10} Zehnern sind ${t / 20} Zehner.`),
      explain: said(`Die Hälfte von ${n} ist ${result}, denn ${result} + ${result} = ${n}.`),
      cue: `Vorlesen: die Hälfte von ${n}`,
    };
  }
  /*
   * Rechen-Mix (grade 3): plus and minus up to 100, times and divided, each
   * also with a gap (Platzhalter) anywhere in the equation.
   */
  const tensOf = (x) => x - (x % 10);
  // Digits taken apart without borrowing (61 − 34 → 33): a typical slip.
  const digitGap = (x, y) => Math.abs(tensOf(x) - tensOf(y)) + Math.abs((x % 10) - (y % 10));
  function mixTask(op, random) {
    const d = (min, max) => between(min, max, random);
    if (["times", "divide", "timesGap", "divGap"].includes(op)) {
      const [n, k] = [d(2, 10), d(2, 10)];
      const p = n * k;
      const because = `${p} : ${k} = ${n}, denn ${n} · ${k} = ${p}.`;
      if (op === "times")
        return {
          parts: [n, "·", k, "=", null],
          answer: p,
          slips: [n + k, p + k, p - k],
          tip: "Denk an eine Kernaufgabe: mal 2, mal 5 oder mal 10.",
          help: n > 5 ? `5 · ${k} = ${5 * k}, dazu noch ${n - 5} · ${k}` : `${k}, ${2 * k}, ${3 * k} …`,
          explain: `${n} · ${k} = ${p}.`,
        };
      if (op === "divide")
        return {
          parts: [p, ":", k, "=", null],
          answer: n,
          slips: [n + 1, n - 1, k],
          tip: `Denk an die Malaufgabe: ? · ${k} = ${p}.`,
          help: `Zähle in ${k}er-Schritten bis ${p}.`,
          explain: because,
        };
      if (op === "timesGap") {
        const firstGap = random() < 0.5;
        const [known, missing] = firstGap ? [k, n] : [n, k];
        return {
          parts: firstGap ? [null, "·", k, "=", p] : [n, "·", null, "=", p],
          answer: missing,
          slips: [p - known, missing + 1, missing - 1],
          tip: firstGap ? `Welche Zahl mal ${k} ist ${p}?` : `${n} mal welche Zahl ist ${p}?`,
          help: `Rechne geteilt: ${p} : ${known} = ?`,
          explain: `${n} · ${k} = ${p}.`,
        };
      }
      // divGap: 42 : _ = 6 or _ : 7 = 6.
      if (random() < 0.5)
        return {
          parts: [p, ":", null, "=", n],
          answer: k,
          slips: [n === k ? k + 1 : n, k + 1, k - 1],
          tip: `Durch welche Zahl teilst du ${p}, damit ${n} herauskommt?`,
          help: `${n} · ? = ${p}`,
          explain: because,
        };
      return {
        parts: [null, ":", k, "=", n],
        answer: p,
        slips: [n + k, p + k, p - k],
        tip: "Rechne mit der Umkehraufgabe: mal statt geteilt.",
        help: `${n} · ${k} = ?`,
        explain: because,
      };
    }
    // Plus and minus up to 100: two two-digit numbers.
    let a;
    let b;
    do [a, b] = [d(11, 89), d(11, 89)];
    while (a + b > 100 || a === b);
    const s = a + b;
    const stepTip = "Rechne erst mit den Zehnern, dann mit den Einern.";
    if (op === "plus") {
      const mid = a + tensOf(b);
      return {
        parts: [a, "+", b, "=", null],
        answer: s,
        // Slips: the carry forgotten, only the tens added.
        slips: [(a % 10) + (b % 10) >= 10 ? s - 10 : s + 10, mid],
        tip: stepTip,
        help: `${a} + ${tensOf(b)} = ${mid}`,
        explain: b % 10 ? `${a} + ${tensOf(b)} = ${mid}, ${mid} + ${b % 10} = ${s}.` : `${a} + ${b} = ${s}.`,
      };
    }
    if (op === "minus") {
      const mid = s - tensOf(b);
      return {
        parts: [s, "−", b, "=", null],
        answer: a,
        slips: [digitGap(s, b), mid],
        tip: stepTip,
        help: `${s} − ${tensOf(b)} = ${mid}`,
        explain: b % 10 ? `${s} − ${tensOf(b)} = ${mid}, ${mid} − ${b % 10} = ${a}.` : `${s} − ${b} = ${a}.`,
      };
    }
    if (op === "plusGap") {
      const firstGap = random() < 0.3;
      const [known, missing] = firstGap ? [b, a] : [a, b];
      return {
        parts: firstGap ? [null, "+", b, "=", s] : [a, "+", null, "=", s],
        answer: missing,
        slips: [digitGap(s, known), missing + 10, missing - 10],
        tip: "Rechne mit der Umkehraufgabe: minus statt plus.",
        help: `${s} − ${known} = ?`,
        explain: `${a} + ${b} = ${s}, denn ${s} − ${known} = ${missing}.`,
      };
    }
    // minusGap: 61 − _ = 27 or _ − 34 = 27.
    if (random() < 0.5)
      return {
        parts: [s, "−", null, "=", a],
        answer: b,
        slips: [digitGap(s, a), b + 10, b - 10],
        tip: `Wie viel musst du von ${s} wegnehmen, damit ${a} übrig bleibt?`,
        help: `${s} − ${a} = ?`,
        explain: `${s} − ${b} = ${a}, denn ${a} + ${b} = ${s}.`,
      };
    return {
      parts: [null, "−", b, "=", a],
      answer: s,
      slips: [Math.abs(a - b), s + 10, s - 10],
      tip: "Rechne mit der Umkehraufgabe: plus statt minus.",
      help: `${a} + ${b} = ?`,
      explain: `${s} − ${b} = ${a}, denn ${a} + ${b} = ${s}.`,
    };
  }
  function generateMix(config, random) {
    const op = pick(config.ops, random);
    const task = mixTask(op, random);
    const text = task.parts.map((x) => (x === null ? "?" : x)).join(" ");
    // A gap at the end is the result: "34 plus 27"; else "34 plus wie viel ist 61".
    const spoken = task.parts.at(-1) === null ? text.replace(/ = \?$/, "") : text;
    return {
      op,
      parts: task.parts,
      gapAt: task.parts.indexOf(null),
      number: task.answer,
      answer: String(task.answer),
      key: text,
      choices: numberOptions(
        task.answer,
        task.slips,
        [task.answer + 1, task.answer - 1, task.answer + 10, task.answer - 10, task.answer + 2],
        config.choices,
        random,
        [],
        100,
      ),
      speech: mathWords(spoken),
      tip: said(task.tip),
      help: said(task.help),
      explain: said(task.explain),
      cue: `Vorlesen: ${text}`,
    };
  }
  // Completing: 6 + _ = 10, 5 + _ = 9, 14 + _ = 20, 7 + _ = 20.
  function generateComplete(config, random) {
    const target = pick(config.targets, random);
    if (target > 20) return completeBig(config, target, random);
    const from = target < 20 ? "small" : config.from;
    const a =
      target < 20
        ? between(1, target - 1, random)
        : from === "teen"
          ? between(11, 19, random)
          : from === "small"
            ? between(1, 9, random)
            : between(1, 19, random);
    const b = target - a;
    // To 8 or 9: the partner to 10 instead; to 20: the ten forgotten (7 + 3)
    // or the ones digit of the shown number (14 + 4).
    const slips = target < 10 ? [10 - a] : target === 20 ? [a < 10 ? 10 - a : a % 10] : [];
    return {
      a,
      b,
      target,
      parts: [a, "+", null, "=", target],
      number: b,
      answer: String(b),
      key: `${a}|${target}`,
      choices: numberOptions(b, slips, [b + 1, b - 1, b + 2, b - 2], config.choices, random, [], 20),
      speech: `${numberWord(a)} plus wie viel ist ${numberWord(target)}?`,
      explain:
        target === 20 && a < 10
          ? said(`${a} + ${10 - a} = 10, 10 + 10 = 20. Also ${a} + ${b} = 20.`)
          : said(`${a} + ${b} = ${target}.`),
      cue: `Vorlesen: ${a} + ? = ${target}`,
    };
  }
  // Doubling (4 → 8), halving (14 → 7) and nearly doubling (6 + 7 = 6 + 6 + 1).
  function generateDouble(config, random) {
    const ask = pick(config.asks, random);
    if (ask === "near") {
      const n = between(2, Math.floor((config.max - 1) / 2), random);
      const [a, b] = random() < 0.5 ? [n, n + 1] : [n + 1, n];
      const result = a + b;
      return {
        ask,
        n,
        a,
        b,
        number: result,
        answer: String(result),
        key: `near|${a}|${b}`,
        parts: [a, "+", b, "=", null],
        // Slips: the double without the one more, or one more on both sides.
        choices: numberOptions(result, [2 * n, 2 * n + 2], [result + 1, result - 1, result + 2], config.choices, random, [], 20),
        speech: mathWords(`${a} + ${b}`),
        explain: said(`${n} + ${n} = ${2 * n}, 1 mehr: ${a} + ${b} = ${result}.`),
        cue: `Vorlesen: ${a} + ${b} = ?`,
      };
    }
    if (config.max > 20) return doubleBig(config, ask, random);
    const double = ask === "double";
    const n = double ? between(1, config.max / 2, random) : 2 * between(1, config.max / 2, random);
    const result = double ? 2 * n : n / 2;
    return {
      ask,
      n,
      number: result,
      answer: String(result),
      key: `${ask}|${n}`,
      // Doubling: 2 added instead (4 → 6); halving: 2 taken away (14 → 12).
      choices: numberOptions(
        result,
        double ? [n + 2] : [n - 2],
        [result + 1, result - 1, result + 2, result - 2],
        config.choices,
        random,
        [n],
        20,
      ),
      speech: double ? `Das Doppelte von ${numberWord(n)}` : `Die Hälfte von ${numberWord(n)}`,
      explain: double
        ? said(`Das Doppelte von ${n} ist ${result}: ${n} + ${n} = ${result}.`)
        : said(`Die Hälfte von ${n} ist ${result}: ${result} + ${result} = ${n}.`),
      cue: `Vorlesen: ${double ? "das Doppelte" : "die Hälfte"} von ${n}`,
    };
  }
  /*
   * Swapped tasks (3 + 5 = 5 + 3) and inverse tasks (7 + 5 = 12 → 12 − 5 = 7).
   * Finding them offers expressions; 12 − 7 (the inverse of the swapped task)
   * and 5 + 7 for 12 − 5 are never offered, so exactly one card is right.
   */
  function generateFamily(config, random) {
    const ask = pick(config.asks, random);
    const d = (min, max) => between(min, max, random);
    const offer = (answer, wrong) => {
      const others = [...new Set(wrong)].filter((x) => x !== answer).slice(0, config.choices - 1);
      const choices = shuffle([answer, ...others], random);
      return { answer, choices, say: Object.fromEntries(choices.map((x) => [x, mathWords(x)])) };
    };
    let a;
    let b;
    do [a, b] = [d(1, config.max - 1), d(1, config.max - 1)];
    while (a === b || a + b > config.max);
    const s = a + b;
    if (ask === "findSwap") {
      const wrong = shuffle([`${s} − ${b}`, `${a} + ${s}`, `${a} + ${b + 1}`, `${Math.max(a, b)} − ${Math.min(a, b)}`], random);
      return {
        ask,
        a,
        b,
        s,
        known: said(`${a} + ${b} = ${s}`),
        key: `${ask}|${a}+${b}`,
        ...offer(`${b} + ${a}`, wrong),
        speech: mathSpeech(`${a} + ${b} = ${s}.`),
        explain: said(`${a} + ${b} = ${b} + ${a} = ${s}. Tauschaufgaben haben das gleiche Ergebnis.`),
        cue: `Vorlesen: ${a} + ${b} = ${s}. Tauschaufgabe?`,
      };
    }
    if (ask === "findInverse") {
      // From plus to minus or from minus to plus.
      const fromPlus = random() < 0.5;
      const known = fromPlus ? `${a} + ${b} = ${s}` : `${s} − ${b} = ${a}`;
      const answer = fromPlus ? `${s} − ${b}` : `${a} + ${b}`;
      const wrong = fromPlus
        ? shuffle([`${b} + ${a}`, `${s} + ${b}`, `${s} + ${a}`], random)
        : shuffle([`${s} + ${b}`, `${s} + ${a}`, `${Math.max(a, b)} − ${Math.min(a, b)}`], random);
      return {
        ask,
        a,
        b,
        s,
        fromPlus,
        known: said(known),
        key: `${ask}|${known}`,
        ...offer(answer, wrong),
        speech: mathSpeech(`${known}.`),
        explain: fromPlus
          ? said(`${a} + ${b} = ${s}, also ${s} − ${b} = ${a}. Die Umkehraufgabe rechnet zurück.`)
          : said(`${s} − ${b} = ${a}, also ${a} + ${b} = ${s}. Die Umkehraufgabe rechnet zurück.`),
        cue: `Vorlesen: ${known}. Umkehraufgabe?`,
      };
    }
    if (ask === "useSwap") {
      // The small number first: counting on from the big one is easier.
      const [small, big] = [Math.min(a, b), Math.max(a, b)];
      return {
        ask,
        a: small,
        b: big,
        s,
        parts: [small, "+", big, "=", big, "+", small, "=", null],
        number: s,
        answer: String(s),
        key: `${ask}|${small}+${big}`,
        // Slips: counting the start number, minus instead of plus.
        choices: numberOptions(s, [s - 1, big - small], [s + 1, s + 2, s - 2], config.choices, random, [], 20),
        speech: mathWords(`${small} + ${big}`),
        explain: said(`${big} + ${small} = ${s}, also ${small} + ${big} = ${s}.`),
        cue: `Vorlesen: ${small} + ${big} = ${big} + ${small} = ?`,
      };
    }
    // useInverse: 13 − 7 = ?, because ? + 7 = 13.
    return {
      ask,
      a,
      b,
      s,
      parts: [s, "−", b, "=", null],
      check: [null, "+", b, "=", s],
      number: a,
      answer: String(a),
      key: `${ask}|${s}-${b}`,
      // Slips: the number taken away, plus instead of minus.
      choices: numberOptions(a, [b, s + b], [a + 1, a - 1, a + 2], config.choices, random, [], 20),
      speech: mathWords(`${s} − ${b}`),
      explain: said(`${a} + ${b} = ${s}, also ${s} − ${b} = ${a}.`),
      cue: `Vorlesen: ${s} − ${b} = ?, denn ? + ${b} = ${s}`,
    };
  }

  // 47 → 74; null when the swap gives no other two-digit number (40, 44).
  const swapDigits = (n) =>
    n >= 10 && n < 100 && n % 10 && n % 10 !== Math.floor(n / 10) ? (n % 10) * 10 + Math.floor(n / 10) : null;
  // Expression cards ("24 + 3"): the answer, the first wrong ones, spoken twins.
  function offerTerms(answer, wrong, count, random) {
    const others = [...new Set(wrong)].filter((x) => x && x !== answer).slice(0, count - 1);
    const choices = shuffle([answer, ...others], random);
    return { answer, choices, say: Object.fromEntries(choices.map((x) => [x, mathWords(x)])) };
  }
  const rowsWord = (n) => (n === 1 ? "eine volle Reihe" : `${n} volle Reihen`);
  const beadsWord = (n) => (n === 1 ? "eine Kugel" : `${n} Kugeln`);
  // "46 sind 4 volle Reihen und 6 Kugeln." – on the bead frame a ten is a row.
  function abacusExplain(n) {
    const { tens, ones } = placeOf(n);
    const parts = [tens && rowsWord(tens), ones && beadsWord(ones)].filter(Boolean).join(" und ");
    return {
      text: tens && ones ? `${n} = ${tens} Zehner und ${ones} Einer: ${parts}.` : `${n}: ${parts}.`,
      speech: `${capitalize(numberWord(n))} sind ${parts.replace(/\d+/g, (x) => numberWord(Number(x)))}.`,
    };
  }
  /*
   * The bead frame (Rechenrahmen): ten beads per row, 2 rows up to 20 and 10
   * rows up to 100. "beads" are pushed to the left, "add" more come after them
   * (24 + 3). Reading, setting (like "build": tens = rows, ones = beads),
   * reading a task, back and on to the next full ten, and the pattern "always
   * 2 back to the next full ten" (32, 22, 62).
   */
  function generateAbacus(config, random) {
    const ask = pick(config.asks, random);
    const max = config.max;
    const rows = max / 10;
    const d = (min, top) => between(min, top, random);
    if (ask === "read") {
      const n = max === 20 ? d(3, 20) : d(11, 99);
      // Slips: one bead off, a row off, five off (one colour block), swapped digits.
      const forced = (max === 20 ? [n < 20 ? n + 1 : n - 1] : [swapDigits(n), n + 10]).filter((x) => x <= max);
      return {
        ask,
        rows,
        beads: n,
        number: n,
        answer: String(n),
        key: `read|${n}`,
        choices: numberOptions(n, forced, [n - 1, n + 1, n - 10, n + 10, n - 5, n + 5], config.choices, random, [], max),
        explain: abacusExplain(n),
        cue: "Vorlesen: Wie viele Kugeln sind nach links geschoben?",
      };
    }
    if (ask === "set") {
      const n = d(11, 99);
      return {
        ask,
        rows,
        number: n,
        answer: String(n),
        key: `set|${n}`,
        start: { tens: 0, ones: 0 },
        target: placeOf(n),
        speech: numberWord(n),
        explain: abacusExplain(n),
        cue: `Vorlesen: ${n}`,
      };
    }
    if (ask === "task") {
      // The second number stays in the same row: no crossing of the ten.
      let a;
      do a = max === 20 ? d(1, 19) : d(11, 89);
      while (a % 10 === 0);
      const b = d(1, Math.min(9, 10 - (a % 10)));
      const term = (x, y) => (x >= 1 && y >= 1 && x + y <= max ? `${x} + ${y}` : null);
      // Slips: one bead of either part miscounted, a row too many or too few,
      // the first number with swapped digits.
      const wrong =
        max === 20
          ? [
              ...shuffle([term(a, b + 1), term(a + 1, b), term(a, b - 1), term(a - 1, b)], random),
              ...shuffle([term(a - 10, b), term(a + 10, b), term(a - 2, b), term(a, b + 2)], random),
            ]
          : [
              ...shuffle([term(a + 10, b), term(a - 10, b), term(swapDigits(a), b)], random).slice(0, 2),
              ...shuffle([term(a, b + 1), term(a + 1, b), term(a, b - 1), term(a - 1, b)], random),
            ];
      return {
        ask,
        rows,
        beads: a,
        add: b,
        a,
        b,
        key: `task|${a}+${b}`,
        ...offerTerms(`${a} + ${b}`, wrong, config.choices, random),
        explain: said(`${a} + ${b} = ${a + b}.`),
        cue: "Vorlesen: Welche Plusaufgabe zeigt der Rechenrahmen?",
      };
    }
    if (ask === "toTen") {
      let n;
      do n = d(11, 99);
      while (n % 10 === 0);
      const ones = n % 10;
      const up = random() < 0.5;
      const target = up ? n - ones + 10 : n - ones;
      const answer = up ? 10 - ones : ones;
      const sign = up ? "+" : "−";
      return {
        ask,
        rows,
        beads: n,
        up,
        parts: [n, sign, null, "=", target],
        number: answer,
        answer: String(answer),
        key: `toTen|${n}|${up}`,
        // Slip: the way in the other direction (4 instead of 6).
        choices: numberOptions(answer, [up ? ones : 10 - ones], [answer + 1, answer - 1, 10, answer + 2], config.choices, random, [], 10),
        speech: mathWords(`${n} ${sign} ? = ${target}`),
        explain: said(`${n} ${sign} ${answer} = ${target}.`),
        cue: `Vorlesen: ${n} ${sign} ? = ${target}`,
      };
    }
    // pattern: "always 2 back to the next full ten" – all numbers ending in 2.
    const k = d(1, 4);
    const back = random() < 0.5;
    const ones = back ? k : 10 - k;
    // The tens digit of the answer differs from its ones, so its swap never fits.
    const tens = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9].filter((x) => x !== ones), random).slice(0, 3);
    const [first, second, n] = tens.map((t) => t * 10 + ones);
    const way = back ? "zurück" : "vor";
    const rule = `Immer ${k} ${way} zum Nachbarzehner`;
    return {
      ask,
      rows,
      k,
      back,
      examples: [first, second],
      rule,
      beads: first,
      number: n,
      answer: String(n),
      key: `pattern|${n}`,
      // Slips: the other direction (38 for 32), swapped digits, one off.
      choices: numberOptions(
        n,
        [n - ones + (10 - ones), swapDigits(n)],
        [n + 1, n - 1],
        config.choices,
        random,
        [first, second],
        99,
      ),
      speech: `${rule.replace(/\d+/, (x) => numberWord(Number(x)))}: ${numberWord(first)}, ${numberWord(second)}.`,
      explain: back ? said(`${n} − ${k} = ${n - k}.`) : said(`${n} + ${k} = ${n + k}.`),
      cue: `Vorlesen: ${rule}: ${first}, ${second} – welche Zahl passt?`,
    };
  }

  // A small sister without crossing the ten: 4 + 3 = 7, 7 − 5 = 2.
  function sisterPair(minus, random) {
    const s = minus ? between(2, 9, random) : between(1, 8, random);
    const b = minus ? between(1, s - 1, random) : between(1, 9 - s, random);
    return { s, b, r: minus ? s - b : s + b, sign: minus ? "−" : "+" };
  }
  /*
   * Päckchen: tasks that share their ones (5 + 4, 15 + 4, 35 + 4). The small
   * sister 4 + 3 = 7 helps with 34 + 3; whole packets are continued, a fitting
   * task is found, or the first number of a task is missing.
   */
  function generatePackets(config, random) {
    const ask = pick(config.asks, random);
    const minus = pick(config.ops, random) === "-";
    const { s, b, r, sign } = sisterPair(minus, random);
    const other = minus ? "+" : "−";
    const row = (tens, gapAt = null) => {
      const parts = [tens + s, sign, b, "=", tens + r];
      if (gapAt != null) parts[gapAt] = null;
      return parts;
    };
    const text = (parts) => parts.map((x) => (x === null ? "?" : x)).join(" ");
    const swap = (n) => swapDigits(n);
    if (ask === "sister" || ask === "plain") {
      const T = config.max === 20 ? 10 : 10 * between(2, 9, random);
      const a = T + s;
      const result = T + r;
      const known = `${s} ${sign} ${b} = ${r}`;
      const sister = ask === "sister";
      return {
        ask,
        a,
        b,
        minus,
        known: sister ? said(known) : null,
        parts: [a, sign, b, "=", null],
        number: result,
        answer: String(result),
        key: `${ask}|${a}${sign}${b}`,
        // Slips: a ten too many or too few, swapped digits, the other sign;
        // without the sister also the tens forgotten (34 + 3 = 7).
        choices: numberOptions(
          result,
          (sister ? [result + 10, swap(result)] : [r, swap(result)]).filter((x) => x <= (config.max || 100)),
          [result - 10, result + 10, result + 1, result - 1, minus ? a + b : a - b],
          config.choices,
          random,
          [],
          config.max || 100,
        ),
        speech: sister
          ? `${mathSpeech(known)}. Und ${mathWords(`${a} ${sign} ${b}`)}?`
          : mathWords(`${a} ${sign} ${b}`),
        tip: sister
          ? said("Die Einer rechnest du wie bei der kleinen Schwester. Die Zehner bleiben gleich.")
          : said("Rechne erst mit den Einern. Die Zehner bleiben gleich."),
        help: said(sister ? `${a} = ${T} + ${s}. Rechne ${s} ${sign} ${b}.` : `Die kleine Schwester: ${s} ${sign} ${b} = ${r}.`),
        help2: said(`${s} ${sign} ${b} = ${r}. ${T === 10 ? "Dazu kommt ein Zehner." : `Dazu kommen ${T / 10} Zehner.`}`),
        explain: said(`${known}, also ${a} ${sign} ${b} = ${result}.`),
        cue: `Vorlesen: ${sister ? `${known}. ` : ""}${a} ${sign} ${b} = ?`,
      };
    }
    // Packets start with the small sister; the tens grow from task to task.
    const [t2, t3, t4] = [...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random).slice(0, 3)].sort((x, y) => x - y).map((t) => 10 * t);
    const shown = [row(0), row(t2), row(t3)];
    const spoken = (rows) => rows.map((parts) => `${mathSpeech(text(parts))}${parts.includes(null) ? "?" : "."}`).join(" ");
    const base = {
      ask,
      minus,
      s,
      b,
      tip: said("Schau genau: Was bleibt in jeder Aufgabe gleich? Was ändert sich?"),
      help: said(`In jeder Aufgabe rechnest du hinten ${s} ${sign} ${b} = ${r}. Nur die Zehner ändern sich.`),
    };
    if (ask === "continue") {
      const result = t3 + r;
      const rows = [row(0), row(t2), row(t3, 4)];
      return {
        ...base,
        rows,
        number: result,
        answer: String(result),
        key: `continue|${text(rows[2])}`,
        // Slips: the packet continued by one ten (19 → 29), a ten off, the other sign.
        choices: numberOptions(
          result,
          [t2 + r + 10, result + 10].filter((x) => x <= 100),
          [result - 10, result + 1, result - 1, minus ? t3 + s + b : t3 + s - b],
          config.choices,
          random,
          [],
          100,
        ),
        speech: spoken(rows),
        help2: said(`${s} ${sign} ${b} = ${r}. Dazu kommen ${t3 / 10} Zehner.`),
        explain: said(`${t3 + s} ${sign} ${b} = ${result}. Hinten immer ${s} ${sign} ${b} = ${r}.`),
        cue: `Vorlesen: ${rows.map(text).join(", ")}`,
      };
    }
    if (ask === "fit") {
      const a = t4 + s;
      const term = (x, op, y) => (x >= 1 && y >= 1 && x <= 99 ? `${x} ${op} ${y}` : null);
      const near = (x) => (x % 10 < 9 ? x + 1 : x - 1);
      // Wrong: other ones in the first number, another second number, the other sign.
      const wrong = shuffle([term(near(a), sign, b), term(a, sign, b < 9 ? b + 1 : b - 1), term(a, other, b)], random);
      const offer = offerTerms(`${a} ${sign} ${b}`, wrong, config.choices, random);
      return {
        ...base,
        rows: shown,
        ...offer,
        key: `fit|${offer.answer}`,
        speech: spoken(shown),
        help2: said(`Die passende Aufgabe hat vorne ${s} Einer und rechnet ${sign} ${b}.`),
        explain: said(`${a} ${sign} ${b} = ${t4 + r}. Hinten wieder ${s} ${sign} ${b} = ${r}.`),
        cue: `Vorlesen: ${shown.map(text).join(", ")} – welche Aufgabe passt dazu?`,
      };
    }
    // gap: ? + 6 = 77 → 71.
    const a = t4 + s;
    const result = t4 + r;
    const rows = [...shown, row(t4, 0)];
    return {
      ...base,
      rows,
      number: a,
      answer: String(a),
      key: `gap|${text(rows[3])}`,
      // Slips: calculated the wrong way (77 + 6), swapped digits, a ten off.
      choices: numberOptions(
        a,
        [minus ? result - b : result + b, swap(a)].filter((x) => x <= 100),
        [a + 10, a - 10, a + 1, a - 1, result],
        config.choices,
        random,
        [],
        100,
      ),
      speech: spoken(rows),
      help2: said(`Die Zahl hat ${s} Einer, wie die anderen im Päckchen.`),
      explain: said(`${a} ${sign} ${b} = ${result}.`),
      cue: `Vorlesen: ${rows.map(text).join(", ")}`,
    };
  }

  /*
   * One task of the dot pictures: plus or minus without crossing (34 + 3),
   * with tens (34 + 20) or across the ten (38 + 5); slips are typical wrong
   * results, used as extra dots.
   */
  function dotTask(op, max, random) {
    const d = (min, top) => between(min, top, random);
    const nonRound = (min, top) => {
      let x;
      do x = d(min, top);
      while (x % 10 === 0);
      return x;
    };
    let a;
    let b;
    let slips;
    const minus = op.includes("-");
    if (op === "+") {
      do a = max === 20 ? d(11, 18) : d(11, 98);
      while (a % 10 === 0 || a % 10 === 9);
      b = d(1, 9 - (a % 10));
    } else if (op === "-") {
      do a = max === 20 ? d(12, 19) : d(12, 99);
      while (a % 10 < 2);
      b = d(1, (a % 10) - 1);
    } else if (op === "N+T") {
      a = nonRound(11, 89);
      b = 10 * d(1, Math.floor((99 - a) / 10));
    } else if (op === "N-T") {
      a = nonRound(21, 99);
      b = 10 * d(1, Math.floor(a / 10) - 1);
    } else if (op === "cross+") {
      do [a, b] = [nonRound(11, 89), d(2, 9)];
      while ((a % 10) + b <= 10);
    } else {
      do [a, b] = [nonRound(21, 99), d(2, 9)];
      while (a % 10 >= b);
    }
    const result = minus ? a - b : a + b;
    const sign = minus ? "−" : "+";
    const tens = a - (a % 10);
    let tip;
    let help;
    if (op === "+" || op === "-") {
      // Slips: a ten off, swapped digits, one off.
      slips = [result + 10, result - 10, swapDigits(result), result + 1, result - 1];
      tip = said("Rechne erst mit den Einern. Die Zehner bleiben gleich.");
      help = said(`Die kleine Schwester: ${a % 10} ${sign} ${b} = ${minus ? (a % 10) - b : (a % 10) + b}.`);
    } else if (op === "N+T" || op === "N-T") {
      // Slips: the tens added to the ones (34 + 20 = 36), a ten off.
      slips = [minus ? a - b / 10 : a + b / 10, result + 10, result - 10, swapDigits(result)];
      tip = said("Nur die Zehner ändern sich. Die Einer bleiben gleich.");
      help = said(`${tens} ${sign} ${b} = ${minus ? tens - b : tens + b}. ${a % 10 === 1 ? "Der Einer bleibt." : `Die ${a % 10} Einer bleiben.`}`);
    } else {
      // Slips: the ten forgotten when crossing it, one off.
      slips = [minus ? result + 10 : result - 10, result + 1, result - 1, swapDigits(result)];
      const first = minus ? a % 10 : 10 - (a % 10);
      const middle = minus ? tens : tens + 10;
      tip = said(minus ? "Rechne erst zurück bis zum vollen Zehner, dann weiter." : "Rechne erst bis zum vollen Zehner, dann weiter.");
      help = said(`Erst ${a} ${sign} ${first} = ${middle}. Dann noch ${b - first} ${minus ? "weg" : "dazu"}.`);
    }
    const term = `${a} ${sign} ${b}`;
    return { op, a, b, minus, result, text: term, speech: mathWords(term), tip, help, slips };
  }
  // Shapes on a 100 × 100 board: "path" is the drawing order (the star is
  // drawn as a pentagram), "spare" the places for extra dots off the lines.
  const DOT_SHAPES = [
    {
      id: "star",
      icon: "⭐",
      name: "ein Stern",
      path: [[50, 12], [74.7, 88], [10.1, 41], [89.9, 41], [25.3, 88]],
      spare: [[12, 12], [88, 12], [50, 92]],
    },
    {
      id: "house",
      icon: "🏠",
      name: "ein Haus",
      path: [[18, 90], [18, 46], [50, 12], [82, 46], [82, 90]],
      spare: [[50, 64], [12, 14], [88, 14]],
    },
    {
      id: "rocket",
      icon: "🚀",
      name: "eine Rakete",
      path: [[50, 8], [76, 40], [76, 90], [24, 90], [24, 40]],
      spare: [[50, 62], [12, 12], [88, 12]],
    },
    {
      id: "diamond",
      icon: "💎",
      name: "ein Diamant",
      path: [[28, 14], [72, 14], [92, 40], [50, 90], [8, 40]],
      spare: [[50, 44], [14, 84], [86, 84]],
    },
    {
      id: "letter",
      icon: "✉️",
      name: "ein Brief",
      path: [[10, 24], [50, 58], [90, 24], [90, 86], [10, 86]],
      spare: [[50, 12], [32, 70], [68, 70]],
    },
  ];
  const DOT_TASKS = 5;
  /*
   * Dot pictures (Punktebild): five tasks, their results are dots on a board.
   * The child taps the results in the order of the tasks; each tap draws a
   * line, the last one closes the shape. Extra dots carry typical wrong
   * results. "order" lists the results; "speech" is the first task, app.js
   * speaks the task that is currently asked (game.speech).
   */
  function generateDots(config, previous, random) {
    const max = config.max || 100;
    const shape = pick(DOT_SHAPES.filter((x) => x.id !== previous?.shape), random);
    let tasks;
    do tasks = Array.from({ length: DOT_TASKS }, () => dotTask(pick(config.ops, random), max, random));
    while (new Set(tasks.map((t) => t.result)).size < DOT_TASKS);
    const results = tasks.map((t) => t.result);
    const free = (x) => Number.isInteger(x) && x >= 1 && x <= max && !results.includes(x);
    const extra = [];
    for (const x of shuffle(tasks.flatMap((t) => t.slips), random))
      if (free(x) && !extra.includes(x)) extra.push(x);
    for (let k = 2; extra.length < config.choices - DOT_TASKS && k < 200; k++)
      for (const x of [results[0] + k, results[0] - k]) if (free(x) && !extra.includes(x)) extra.push(x);
    const spare = extra.slice(0, config.choices - DOT_TASKS);
    const dots = [
      ...results.map((value, i) => ({ value: String(value), x: shape.path[i][0], y: shape.path[i][1] })),
      ...spare.map((value, i) => ({ value: String(value), x: shape.spare[i][0], y: shape.spare[i][1] })),
    ];
    const order = results.map(String);
    return {
      shape: shape.id,
      icon: shape.icon,
      name: shape.name,
      path: shape.path,
      tasks: tasks.map(({ slips, ...task }) => task),
      dots,
      order,
      answers: order,
      answer: order.join(" "),
      key: shape.id,
      choices: dots.map((dot) => dot.value),
      speech: tasks[0].speech,
      explain: { text: `Fertig: ${shape.name}! ${shape.icon}`, speech: `Fertig! Das ist ${shape.name}.` },
      cue: `Vorlesen: ${tasks.map((t) => `${t.text} = ?`).join(", ")}`,
    };
  }

  function digitChoices(answer, other, count, random) {
    // The other digit of the number is the typical mix-up; near digits fill up.
    const pool = [...Array(10).keys()]
      .filter((x) => x !== answer && x !== other)
      .sort((a, b) => Math.abs(a - answer) - Math.abs(b - answer))
      .slice(0, count);
    return withChoices([answer, other], pool, count, random).map(String);
  }

  function makeQuestion(mode, level = 0, previous = null, random = Math.random) {
    if (!LEVELS[mode]) throw new Error("Unbekanntes Spiel: " + mode);
    const config = LEVELS[mode][clampLevel(mode, level)];
    for (let attempt = 0; attempt < 8; attempt++) {
      const question = generate(mode, config, previous, random);
      // Merkwörter share letters; tasks with few possible answers (<, >, links,
      // rechts …) carry a "key" and must not repeat the whole task instead.
      const same =
        mode === "merk"
          ? question.word === previous?.word
          : question.key != null
            ? question.key === previous?.key
            : question.answer === previous?.answer;
      if (!previous || !same)
        return { ...question, mode, level: clampLevel(mode, level) };
    }
    return {
      ...generate(mode, config, null, random),
      mode,
      level: clampLevel(mode, level),
    };
  }
  function generate(mode, config, previous, random) {
    if (ENGLISH_GAMES.includes(mode)) return generateEnglish(mode, config, previous, random);
    if (["tenfold", "placetable", "lay"].includes(mode)) return generateBig(mode, config, random);
    if (mode === "column") return generateColumn(config, previous, random);
    if (mode === "units") return generateUnits(config, previous, random);
    if (mode === "times" && TIMES_MORE.includes(config.ask)) return timesMore(config, previous, random);
    if (mode === "blitz") return generateBlitz(config, random);
    if (mode === "complete") return generateComplete(config, random);
    if (mode === "double") return generateDouble(config, random);
    if (mode === "family") return generateFamily(config, random);
    if (mode === "mix") return generateMix(config, random);
    if (mode === "abacus") return generateAbacus(config, random);
    if (mode === "packets") return generatePackets(config, random);
    if (mode === "dots") return generateDots(config, previous, random);
    if (mode === "spell") return generateSpell(config, previous, random);
    if (mode === "abcwords") return generateAbcWords(config, previous, random);
    if (mode === "capital") return generateCapital(config, previous, random);
    if (mode === "fixit") return generateFixit(config, previous, random);
    if (mode === "adjective") return generateAdjective(config, previous, random);
    if (mode === "opposite") return generateOpposite(config, previous, random);
    if (mode === "ending") return generateEnding(config, previous, random);
    if (mode === "rhyme") return generateRhyme(config, previous, random);
    if (mode === "clap") return generateClap(config, previous, random);
    if (mode === "tapcount") return generateTapcount(config, previous, random);
    if (mode === "glance") return generateGlance(config, random);
    if (mode === "where") return generateWhere(config, random);
    if (mode === "digits") return generateDigits(config, random);
    if (mode === "addup") return generateAddup(config, previous, random);
    if (mode === "tenbox") return generateTenbox(config, random);
    if (mode === "pattern") return generatePattern(config, random);
    if (mode === "oddone") return generateOddone(config, previous, random);
    if (mode === "shadow") return generateShadow(config, previous, random);
    if (mode === "quiz") return generateQuiz(config, previous, random);
    if (mode === "story") return generateStory(config, previous, random);
    if (mode === "wordtype") return generateWordtype(config, previous, random);
    if (mode === "article") return generateArticle(config, previous, random);
    if (mode === "plural") return generatePlural(config, previous, random);
    if (mode === "tense") return generateTense(config, previous, random);
    if (mode === "type") {
      const clear = (letters) =>
        [...letters].filter((x) => !AMBIGUOUS_LAUTE.includes(x));
      const answer = pick(
        clear(config.range).filter((x) => x !== previous?.answer),
        random,
      );
      const keys =
        config.keys >= 26
          ? [...ALPHABET]
          : alphabetical([
              answer,
              ...shuffle(
                clear(config.range).filter((x) => x !== answer),
                random,
              ).slice(0, config.keys - 1),
            ]);
      const laut = LAUTE[answer];
      return {
        answer,
        keys,
        accept: [...(SAME_SOUND[answer] || "")].filter((x) => keys.includes(x)),
        lower: Boolean(config.lower),
        speech: { laut: answer },
        cue: `Laut: „${laut.say}“ wie am Anfang von „${laut.example}“`,
      };
    }
    if (mode === "order") {
      const source = config.range;
      let letters;
      do {
        if (config.gaps) {
          const span = Math.min(source.length, config.count * 3);
          const start = Math.floor(random() * (source.length - span + 1));
          const picked = shuffle([...Array(span).keys()], random)
            .slice(0, config.count)
            .sort((a, b) => a - b);
          letters = picked.map((i) => source[start + i]);
        } else {
          const start = Math.floor(
            random() * (source.length - config.count + 1),
          );
          letters = [...source.slice(start, start + config.count)];
        }
      } while (
        config.gaps &&
        ALPHABET.indexOf(letters.at(-1)) - ALPHABET.indexOf(letters[0]) ===
          config.count - 1
      );
      const ordered = config.reverse ? [...letters].reverse() : letters;
      let cards = shuffle(ordered, random);
      if (cards.join("") === ordered.join(""))
        cards = [...cards.slice(1), cards[0]];
      return {
        answer: ordered.join(""),
        cards,
        reverse: Boolean(config.reverse),
        help: helpSegment(letters),
      };
    }
    if (mode === "neighbor") {
      let dir = config.dir;
      if (dir === "mixed") dir = random() < 0.5 ? "after" : "before";
      if (dir === "any") dir = pick(["after", "before", "between"], random);
      let pool = [...config.range];
      if (dir === "after") pool = pool.filter((x) => x !== "Z");
      if (dir === "before") pool = pool.filter((x) => x !== "A");
      if (dir === "between") pool = pool.filter((x) => x !== "A" && x !== "Z");
      const target = pick(
        pool.filter((x) => x !== previous?.target),
        random,
      );
      const index = ALPHABET.indexOf(target);
      const answer =
        dir === "after"
          ? ALPHABET[index + 1]
          : dir === "before"
            ? ALPHABET[index - 1]
            : target;
      const question = {
        dir,
        target,
        answer,
        choices: withChoices(
          [answer],
          nearLetters(ALPHABET.indexOf(answer), [answer, target]),
          config.choices,
          random,
        ),
        help: helpSegment([target, answer]),
      };
      if (dir === "between") {
        question.left = ALPHABET[index - 1];
        question.right = ALPHABET[index + 1];
        question.target = `${question.left}${question.right}`;
      }
      return question;
    }
    if (mode === "missing") {
      const start = Math.floor(random() * (26 - config.length + 1));
      const row = [...ALPHABET.slice(start, start + config.length)];
      const holes = shuffle([...row.keys()], random)
        .slice(0, config.gaps)
        .sort((a, b) => a - b);
      const answers = holes.map((i) => row[i]);
      const outside = nearLetters(
        start + Math.floor(config.length / 2),
        row,
        Math.max(4, config.choices),
      );
      return {
        answer: answers.join(""),
        answers,
        row: row.map((letter, i) => (holes.includes(i) ? null : letter)),
        full: row.join(""),
        choices: withChoices(answers, outside, config.choices, random),
        help: row.join(""),
      };
    }
    if (mode === "merk") {
      const item = pick(
        MERK_WORDS.filter(
          (x) => config.rules.includes(x.rule) && x.spelled.replace(/[[\]]/g, "") !== previous?.word,
        ),
        random,
      );
      const [, before, answer, after] = item.spelled.match(/^(.*)\[(.+)\](.*)$/);
      const word = before + answer + after;
      return {
        word,
        before,
        after,
        answer,
        icon: item.icon,
        picture: config.picture !== false,
        choices: shuffle(item.choices, random),
        rule: item.rule,
        group: MERK_RULES[item.rule].group,
        speech: word,
        cue: `Wort: „${word}“ – Lösung: ${answer}`,
      };
    }
    if (mode === "initial" && config.reverse) {
      // Hear a sound, pick the picture that starts with it.
      const item = pick(
        WORDS.filter((x) => x.word !== previous?.word),
        random,
      );
      const others = shuffle(
        WORDS.filter((x) => x.initial !== item.initial),
        random,
      );
      const twin = config.confusable
        ? others.find((x) => x.initial === CONFUSABLE[item.initial])
        : null;
      const pictures = [item];
      for (const other of twin ? [twin, ...others] : others)
        if (
          pictures.length < config.choices &&
          !pictures.some((x) => x.initial === other.initial)
        )
          pictures.push(other);
      return {
        ...item,
        reverse: true,
        answer: item.initial,
        pictures: shuffle(pictures, random),
        speech: { laut: item.initial },
        cue: `Laut: „${LAUTE[item.initial].say}“ – Lösung: ${item.word}`,
      };
    }
    if (mode === "blend") {
      const fits = (x) =>
        x.sounds.length >= config.min && x.sounds.length <= config.max;
      const item = pick(
        BLEND_WORDS.filter((x) => fits(x) && x.word !== previous?.answer),
        random,
      );
      // Similar words share sounds in the same places (Rose, Hose, Dose).
      const likeness = (x) =>
        [...x.sounds].filter((sound, i) => item.sounds[i] === sound).length +
        (x.sounds.slice(-3) === item.sounds.slice(-3) ? 2 : 0);
      let pool = shuffle(
        BLEND_WORDS.filter(
          (x) =>
            x !== item && Math.abs(x.sounds.length - item.sounds.length) <= 1,
        ),
        random,
      );
      if (config.similar)
        pool = [...pool.sort((a, b) => likeness(b) - likeness(a)).slice(0, 5)];
      const choices = shuffle(
        [item, ...shuffle(pool, random).slice(0, config.choices - 1)],
        random,
      );
      return {
        answer: item.word,
        icon: item.icon,
        sounds: [...item.sounds],
        written: Boolean(config.written),
        choices: choices.map(({ word, icon }) => ({ word, icon })),
        gap: config.gap,
        speech: [...item.sounds].map((laut, dot) => ({
          laut,
          dot,
          gap: config.gap,
        })),
        cue: `Laute: ${[...item.sounds].map((x) => LAUTE[x].say.split(" ")[0]).join(" – ")} (Wort: ${item.word})`,
      };
    }
    if (mode === "initial") {
      const item = pick(
        WORDS.filter((x) => x.word !== previous?.word),
        random,
      );
      const initials = [...new Set(WORDS.map((x) => x.initial))].filter(
        (x) => x !== item.initial,
      );
      const twin = CONFUSABLE[item.initial];
      const pool = config.far
        ? initials.filter((x) => x !== twin && CONFUSABLE[x] !== item.initial)
        : initials;
      let choices = withChoices([item.initial], pool, config.choices, random);
      if (config.confusable && twin && !choices.includes(twin))
        choices = shuffle(
          [item.initial, twin, ...choices.filter((x) => x !== item.initial)].slice(
            0,
            config.choices,
          ),
          random,
        );
      return {
        ...item,
        answer: item.initial,
        picture: config.picture,
        choices,
        speech: item.word,
        cue: `Wort: „${item.word}“`,
      };
    }
    if (mode === "memory") {
      const words = shuffle(MEMORY_WORDS, random).slice(0, config.length);
      const expected = config.reverse ? [...words].reverse() : words;
      return {
        words,
        expected,
        reverse: Boolean(config.reverse),
        speech: words.join(". ") + ".",
        answer: expected.join(" – "),
        cue: `Vorlesen: ${words.join(", ")}`,
      };
    }
    if (mode === "echo") {
      const words = Array.from({ length: config.words || 1 }, () =>
        echoWord(config, random),
      );
      const text = words.map((parts) => capitalize(parts.join(""))).join(" ");
      return {
        answer: text,
        parts: words.map((parts) => parts.join(" – ")),
        speech: text,
        cue: `Vorlesen: ${text}`,
      };
    }
    if (mode === "movement") {
      const moves = shuffle(MOVES, random).slice(0, config.length);
      const expected = config.reverse ? [...moves].reverse() : moves;
      return {
        moves,
        expected,
        reverse: Boolean(config.reverse),
        speech: moves.map((x) => x.word).join(". ") + ".",
        answer: expected.map((x) => x.word).join(" – "),
        cue: `Vorlesen: ${moves.map((x) => x.word).join(", ")}`,
      };
    }
    if (mode === "bundle") {
      const roundTens = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].filter(
        (x) => x >= config.min && x <= config.max,
      );
      let number;
      do
        number =
          config.round && random() < 0.3
            ? pick(roundTens, random)
            : between(config.min, Math.min(config.max, 99), random);
      while (String(number) === previous?.answer);
      const { tens, ones } = placeOf(number);
      const swap = ones * 10 + tens;
      return {
        answer: String(number),
        number,
        tens,
        ones,
        onesFirst: Boolean(config.mixed) && random() < 0.5,
        swap: String(swap),
        choices: numberChoices(number, config.swap ? [swap] : [], config.choices, random),
        explain:
          number === 100
            ? { text: "100 = 10 Zehner.", speech: "Hundert sind zehn Zehner." }
            : placeExplain(number),
      };
    }
    if (mode === "place") {
      let question;
      do {
        const kind = pick(config.ask, random);
        let tens;
        let ones;
        if (kind === "bundle") {
          // More than nine ones: ten of them make one more ten (3 Z + 12 E = 42).
          tens = between(1, 8, random);
          ones = between(10, 19, random);
        } else
          do ({ tens, ones } = placeOf(between(config.min, config.max, random)));
          while (tens === ones || (["swapped", "split"].includes(kind) && ones === 0));
        const number = tens * 10 + ones;
        if (kind === "split") {
          // 47 = 40 + ? or 47 = ? + 7. Typical slips: 4 for 40, swapped digits.
          const findTens = random() < 0.5;
          const answer = findTens ? tens * 10 : ones;
          question = {
            kind,
            tens,
            ones,
            number,
            findTens,
            answer: String(answer),
            swap: String(findTens ? ones * 10 : tens),
            choices: numberOptions(
              answer,
              [tens, ones * 10],
              findTens ? [answer + 10, answer - 10, number] : [ones + 1, ones - 1, 10 - ones],
              config.choices,
              random,
            ),
            speech: findTens
              ? `${numberWord(number)} ist wie viel plus ${numberWord(ones)}?`
              : `${numberWord(number)} ist ${numberWord(tens * 10)} plus wie viel?`,
            explain: {
              text: `${number} = ${tens * 10} + ${ones}.`,
              speech: `${capitalize(numberWord(number))} ist ${numberWord(tens * 10)} plus ${numberWord(ones)}.`,
            },
            cue: `Vorlesen: ${number} = ${findTens ? "?" : tens * 10} + ${findTens ? ones : "?"}`,
          };
        } else if (kind === "tens" || kind === "ones") {
          const answer = kind === "tens" ? tens : ones;
          const other = kind === "tens" ? ones : tens;
          question = {
            kind,
            tens,
            ones,
            number,
            answer: String(answer),
            swap: String(other),
            choices: digitChoices(answer, other, config.choices, random),
            speech: numberWord(number),
            explain: placeExplain(number),
            cue: `Zahl: ${number}`,
          };
        } else {
          const swap = kind === "bundle" ? Number(`${tens}${ones}`) : ones * 10 + tens;
          const parts = [
            { n: tens, text: `${tens} Zehner`, speech: `${countWord(tens)} Zehner` },
            { n: ones, text: `${ones} Einer`, speech: `${countWord(ones)} Einer` },
          ];
          if (kind === "swapped") parts.reverse();
          question = {
            kind,
            tens,
            ones,
            number,
            answer: String(number),
            swap: String(swap),
            choices: numberChoices(
              number,
              kind === "bundle" ? [swap, number - 10] : [swap],
              config.choices,
              random,
            ),
            speech: `${parts[0].speech} und ${parts[1].speech}`,
            explain:
              kind === "bundle"
                ? {
                    text: `${tens} Zehner und ${ones} Einer sind ${number}. Denn 10 Einer sind 1 Zehner.`,
                    speech: `${capitalize(countWord(tens))} Zehner und ${numberWord(ones)} Einer sind ${numberWord(number)}. Denn zehn Einer sind ein Zehner.`,
                  }
                : placeExplain(number),
            cue: `Vorlesen: ${parts[0].text} und ${parts[1].text}`,
          };
        }
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "build") {
      let start = 0;
      let delta = 0;
      let number;
      do {
        if (config.change) {
          delta = pick(config.change, random);
          // ±1 never crosses a ten here, so no rod has to be broken up.
          const fits = (from) =>
            from + delta >= 10 &&
            from + delta <= 99 &&
            (Math.abs(delta) === 10 || placeOf(from).tens === placeOf(from + delta).tens);
          do start = between(11, 99, random);
          while (!fits(start));
          number = start + delta;
        } else number = between(config.min, config.max, random);
      } while (String(number) === previous?.answer);
      const target = placeOf(number);
      const amount = Math.abs(delta);
      return {
        answer: String(number),
        number,
        startNumber: start,
        start: placeOf(start),
        target,
        delta,
        hidden: Boolean(config.hidden),
        swap: target.tens !== target.ones ? String(target.ones * 10 + target.tens) : null,
        speech: delta ? null : numberWord(number),
        explain: delta
          ? {
              text: `${start} ${delta > 0 ? "+" : "−"} ${amount} = ${number}.`,
              speech: `${capitalize(numberWord(start))} ${delta > 0 ? "plus" : "minus"} ${numberWord(amount)} ist ${numberWord(number)}.`,
            }
          : placeExplain(number),
        cue: delta
          ? `Es liegt ${start}. Gesucht: ${amount} ${delta > 0 ? "mehr" : "weniger"} – Lösung: ${number}`
          : `Zahl: ${number}`,
      };
    }
    if (mode === "line") {
      const span = config.span;
      const from = config.from ?? (span >= 100 ? 0 : 10 * between(0, (100 - span) / 10, random));
      const to = from + span;
      const step = { tens: 10, fives: 5 }[config.at] || 1;
      const labelled = (x) => (x - from) % config.labels === 0;
      const spots = [];
      for (let x = from + step; x < to; x += step)
        if (!labelled(x) && (config.at !== "fives" || x % 10)) spots.push(x);
      const number = pick(
        spots.filter((x) => String(x) !== previous?.answer),
        random,
      );
      const labels = [];
      for (let x = from; x <= to; x += config.labels) labels.push(x);
      // Help shows every ten and five; the nearest one below is where to count on.
      const helpLabels = [];
      for (let x = from; x <= to; x += 5)
        if (!labels.includes(x) && x !== number) helpLabels.push(x);
      const base = Math.max(...[...labels, ...helpLabels].filter((x) => x <= number));
      return {
        from,
        to,
        ticks: span > 50 ? 5 : 1,
        labels,
        helpLabels,
        base,
        number,
        answer: String(number),
        choices: numberOptions(
          number,
          [],
          [number + step, number - step, number + 2 * step, number - 2 * step, number + 10, number - 10, number + 1, number - 1].filter(
            (x) => x >= from && x <= to && x % step === 0,
          ),
          config.choices,
          random,
        ),
        explain: {
          text: `Der Ballon zeigt ${number}.`,
          speech: `Der Ballon zeigt ${numberWord(number)}.`,
        },
      };
    }
    if (mode === "chart") {
      const shapes = {
        row: [[0, -1], [0, 0], [0, 1]],
        column: [[-1, 0], [0, 0], [1, 0]],
        cross: [[-1, 0], [0, -1], [0, 0], [0, 1], [1, 0]],
      };
      const all = [];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) all.push([dr, dc]);
      const corners = all.filter(([dr, dc]) => dr && dc);
      let question;
      do {
        const row =
          config.shape === "row" ? between(0, (config.max || 100) / 10 - 1, random) : between(1, 8, random);
        const col = config.shape === "column" ? between(0, 9, random) : between(1, 8, random);
        const value = ([dr, dc]) => (row + dr) * 10 + col + dc + 1;
        const key = ([dr, dc]) => `${dr},${dc}`;
        let shown;
        let gap;
        if (shapes[config.shape]) {
          const cells = shapes[config.shape];
          gap = pick(config.shape === "cross" ? cells.filter(([dr, dc]) => dr || dc) : cells, random);
          shown = cells.filter((cell) => cell !== gap);
        } else if (config.shape === "window") {
          gap = pick(all, random);
          shown = all.filter((cell) => cell !== gap);
        } else if (config.shape === "corner") {
          gap = pick(corners, random);
          shown = shapes.cross;
        } else {
          gap = pick(all.filter(([dr, dc]) => dr || dc), random);
          shown = [[0, 0]];
        }
        const shownKeys = shown.map(key);
        // A single given number still shows the whole 3×3 window around it.
        const frame = config.shape === "sparse" ? all : [...shown, gap];
        const rows = [...new Set(frame.map(([dr]) => dr))].sort((a, b) => a - b);
        const cols = [...new Set(frame.map(([, dc]) => dc))].sort((a, b) => a - b);
        // A full rectangle, so empty cells keep the chart's shape.
        const grid = [];
        for (let dr = rows[0]; dr <= rows.at(-1); dr++) {
          const line = [];
          for (let dc = cols[0]; dc <= cols.at(-1); dc++) {
            const cell = [dr, dc];
            line.push({
              n: value(cell),
              state:
                key(cell) === key(gap) ? "gap" : shownKeys.includes(key(cell)) ? "shown" : "empty",
            });
          }
          grid.push(line);
        }
        // Explain from the centre if shown, else from the first shown cell.
        const ref = shownKeys.includes("0,0") ? [0, 0] : shown[0];
        const answer = value(gap);
        const [odr, odc] = [gap[0] - ref[0], gap[1] - ref[1]];
        // Typical slip: rows and columns mixed up (1 instead of 10).
        const confused = value(ref) + odr + odc * 10;
        question = {
          grid,
          answer: String(answer),
          number: answer,
          ref: value(ref),
          shown: shown.map(value),
          choices: numberOptions(
            answer,
            confused !== answer && confused >= 1 && confused <= 100 ? [confused] : [],
            [answer + 1, answer - 1, answer + 10, answer - 10, answer + 11, answer - 11, answer + 9, answer - 9],
            config.choices,
            random,
          ),
          explain: sumExplain(value(ref), answer - value(ref), answer),
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "steps") {
      // Grades 3 and 4 count in bigger steps up to "max" (100 by default);
      // "align" makes starts round enough (multiples of 10, 100 …).
      const max = config.max || 100;
      let question;
      do {
        const step = pick(config.steps, random);
        const size = Math.abs(step);
        const span = size * (config.length - 1);
        const align = config.align ? Math.min(config.align, size) : [2, 5].includes(size) ? size : 1;
        const low = step > 0 ? 1 : span + 1;
        const high = step > 0 ? max - span : max;
        const start = align * between(Math.ceil(low / align), Math.floor(high / align), random);
        const sequence = Array.from({ length: config.length }, (_, i) => start + i * step);
        const gap = config.gap ? between(1, config.length - 2, random) : config.length - 1;
        const answer = sequence[gap];
        const words = sequence.map((x, i) =>
          i === gap ? (gap === config.length - 1 ? "und dann?" : "Lücke") : numberWord(x),
        );
        // Small steps: one or ten off. Big steps: off by the next smaller place.
        const place = 10 ** Math.floor(Math.log10(size));
        const near = size < 20 ? [1, 10] : [place / 10, place];
        question = {
          sequence,
          gap,
          step,
          number: answer,
          answer: String(answer),
          choices: numberOptions(
            answer,
            [],
            [answer + step, answer - 2 * step, ...near.flatMap((d) => [answer + d, answer - d])],
            config.choices,
            random,
            sequence,
            max,
          ),
          speech: words.join(", "),
          explain: {
            text: `Immer ${sign(step)} ${formatNumber(size)}: ${formatNumber(answer)}.`,
            speech: `Immer ${signWord(step)} ${numberWord(size)}. Also ${numberWord(answer)}.`,
          },
          cue: `Vorlesen: ${sequence.map((x, i) => (i === gap ? "?" : formatNumber(x))).join(", ")}`,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "compare") {
      const kind =
        config.kind === "mixed" ? pick(["far", "near", "sameTens", "swapped"], random) : config.kind;
      const digit = () => between(1, 9, random);
      const side = (value) => ({ text: formatNumber(value), value, speech: numberWord(value) });
      let left;
      let right;
      let swapped = false;
      if (config.digits) ({ left, right, swapped } = bigComparison(config, random, side));
      else if (kind === "sum") {
        // 30 + 5 against 35 (equal), 53 (swapped digits) or a near number.
        let tens;
        let ones;
        do [tens, ones] = [digit(), digit()];
        while (tens === ones);
        const value = tens * 10 + ones;
        left = {
          text: `${tens * 10} + ${ones}`,
          value,
          speech: `${numberWord(tens * 10)} plus ${numberWord(ones)}`,
        };
        const other = pick([value, ones * 10 + tens, value + 1, value - 1], random);
        swapped = other === ones * 10 + tens;
        right = side(other);
      } else {
        let a;
        let b;
        if (config.equal && random() < 0.2) a = b = between(10, 99, random);
        else if (kind === "swapped") {
          let tens;
          let ones;
          do [tens, ones] = [digit(), digit()];
          while (tens === ones);
          [a, b] = [tens * 10 + ones, ones * 10 + tens];
          swapped = true;
        } else {
          let ta;
          let tb;
          do [ta, tb] = [digit(), digit()];
          while (
            kind === "far" ? Math.abs(ta - tb) < 3 : kind === "near" ? Math.abs(ta - tb) !== 1 : ta !== tb
          );
          let oa;
          let ob;
          do [oa, ob] = [between(0, 9, random), between(0, 9, random)];
          // Near tens: the smaller number gets the bigger ones (37 and 41).
          while (
            (kind === "sameTens" && oa === ob) ||
            (kind === "near" && (ta < tb ? oa <= ob : oa >= ob))
          );
          [a, b] = [ta * 10 + oa, tb * 10 + ob];
        }
        if (random() < 0.5) [a, b] = [b, a];
        left = side(a);
        right = side(b);
      }
      const answer = left.value < right.value ? "<" : left.value > right.value ? ">" : "=";
      const words = { "<": "ist kleiner als", ">": "ist größer als", "=": "ist genauso viel wie" };
      return {
        kind,
        big: Boolean(config.digits),
        left,
        right,
        key: `${left.text}|${right.text}`,
        answer,
        swap: swapped && answer !== "=" ? (answer === "<" ? ">" : "<") : null,
        choices: config.equal ? ["<", "=", ">"] : ["<", ">"],
        speech: `${left.speech} und ${right.speech}`,
        explain: {
          text: `${left.text} ${words[answer]} ${right.text}.`,
          speech: `${capitalize(left.speech)} ${words[answer]} ${right.speech}.`,
        },
        cue: `Vorlesen: ${left.text} und ${right.text}`,
      };
    }
    if (mode === "sort") {
      const set = new Set();
      const tensUsed = () => [...set].map((x) => Math.floor(x / 10));
      if (config.swap) {
        let tens;
        let ones;
        do [tens, ones] = [between(1, 9, random), between(1, 9, random)];
        while (tens === ones);
        set.add(tens * 10 + ones).add(ones * 10 + tens);
      }
      if (config.sameTens) {
        const tens = between(1, 9, random);
        while ([...set].filter((x) => Math.floor(x / 10) === tens).length < 2)
          set.add(tens * 10 + between(0, 9, random));
      }
      while (set.size < config.count) {
        const x = between(10, 99, random);
        if (!config.far || !tensUsed().includes(Math.floor(x / 10))) set.add(x);
      }
      const numbers = [...set];
      const order = [...numbers].sort((a, b) => (config.reverse ? b - a : a - b)).map(String);
      let cards = shuffle(order, random);
      if (cards.join() === order.join()) cards = [...cards.slice(1), cards[0]];
      const joiner = config.reverse ? " > " : " < ";
      return {
        order,
        cards,
        reverse: Boolean(config.reverse),
        answer: order.join(joiner),
        explain: {
          text: `${order.join(joiner)}.`,
          speech: `${config.reverse ? "Von groß nach klein" : "Von klein nach groß"}: ${order.map((x) => numberWord(Number(x))).join(", ")}.`,
        },
      };
    }
    if (mode === "adjacent") {
      let question;
      do {
        const kind = pick(config.ask, random);
        const max = config.max || 100;
        let n;
        if (kind === "tenBelow" || kind === "tenAbove")
          do n = between(11, 99, random);
          while (n % 10 === 0);
        else if (config.cross && random() < 0.5)
          // Across a ten: 39 → 40, 40 → 39.
          n = kind === "after" ? between(1, 9, random) * 10 + 9 : between(1, 9, random) * 10;
        else n = between(11, kind === "before" ? max : max - 1, random);
        const below = Math.floor(n / 10) * 10;
        const answer = {
          after: n + 1,
          before: n - 1,
          between: n,
          tenBelow: below,
          tenAbove: below + 10,
        }[kind];
        const forced = {
          after: n % 10 === 9 ? [below] : [],
          before: n % 10 === 0 && n + 9 <= 99 ? [n + 9] : [],
          between: [],
          tenBelow: [below + 10],
          tenAbove: [below],
        }[kind];
        const pool = {
          after: [n - 1, n + 2, n + 10],
          before: [n + 1, n - 2, n - 10],
          between: [n + 2, n - 2, n + 10, n - 10],
          tenBelow: [n, below - 10, n - 1, below + 20],
          tenAbove: [n + 1, below + 20, below - 10, n],
        }[kind];
        const shown = kind === "between" ? [n - 1, n + 1] : [n];
        const lineFrom = Math.floor(Math.min(n, answer) / 10) * 10;
        const explain =
          kind === "after" || kind === "before"
            ? sumExplain(n, answer - n, answer)
            : kind === "between"
              ? {
                  text: `${n} liegt zwischen ${n - 1} und ${n + 1}.`,
                  speech: `${capitalize(numberWord(n))} liegt zwischen ${numberWord(n - 1)} und ${numberWord(n + 1)}.`,
                }
              : {
                  text: `Die Nachbarzehner von ${n} sind ${below} und ${below + 10}.`,
                  speech: `Die Nachbarzehner von ${numberWord(n)} sind ${numberWord(below)} und ${numberWord(below + 10)}.`,
                };
        question = {
          kind,
          number: n,
          shown,
          answer: String(answer),
          choices: numberOptions(answer, forced, pool, config.choices, random),
          line: { from: lineFrom, to: Math.min(100, lineFrom + 20) },
          speech: shown.map(numberWord).join(" und "),
          explain,
          cue: `Vorlesen: ${shown.join(" und ")}`,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "calc") {
      // unit 10: tens up to 100; 100: hundreds up to 1000; 1000 and 100 000
      // the same with bigger places. "step" is the next smaller place, the
      // granularity of the numbers when filling up to the next full unit.
      const unit = config.unit || 10;
      const step = unit / 10;
      let question;
      do {
        const op = pick(config.ops, random);
        const nonRound = (min, max) => {
          let x;
          do x = between(min, max, random);
          while (x % unit === 0);
          return x;
        };
        let a;
        let b;
        const minus = op.includes("-") || op === "fillDown";
        if (op === "T+T") {
          a = unit * between(1, 8, random);
          b = unit * between(1, 10 - a / unit, random);
        } else if (op === "T-T") {
          // Never half of a (80 − 40): the answer would already be on screen.
          a = unit * between(3, 10, random);
          do b = unit * between(1, a / unit - 1, random);
          while (2 * b === a);
        } else if (op === "N+T") {
          a = nonRound(unit + 1, 9 * unit - 1);
          b = unit * between(1, Math.floor((10 * unit - 1 - a) / unit), random);
        } else if (op === "N-T") {
          a = nonRound(2 * unit + 1, 10 * unit - 1);
          b = unit * between(1, Math.floor(a / unit) - 1, random);
        } else if (op === "fillUp") {
          a = step * nonRound(11, 99);
          if (unit > 10) while (a % unit === 0 || (a / step) % 10 === 0) a = step * between(11, 99, random);
          b = unit - (a % unit);
        } else {
          a = step * nonRound(11, 99);
          if (unit > 10) while (a % unit === 0 || (a / step) % 10 === 0) a = step * between(11, 99, random);
          b = a % unit;
        }
        const result = minus ? a - b : a + b;
        const fill = op.startsWith("fill");
        const answer = fill ? b : result;
        const word = minus ? "minus" : "plus";
        // Typical slips: forgetting the zero (5 + 3 = 8), adding to the ones
        // (52 + 3 = 55), or taking the ones digit when filling up.
        const forced = {
          "T+T": [a / unit + b / unit],
          "T-T": [a / unit - b / unit],
          "N+T": [a + b / 10],
          "N-T": [a - b / 10],
          fillUp: [a % unit, b / step],
          fillDown: [unit - b, b / step],
        }[op];
        const pool = fill
          ? [b + step, b - step, unit, b + unit]
          : [result + unit, result - unit, result + step, result - step];
        const F = formatNumber;
        question = {
          op,
          unit,
          a,
          b,
          minus,
          result,
          fill,
          number: answer,
          answer: String(answer),
          choices: numberOptions(answer, forced, pool, config.choices, random, [], 10 * unit),
          speech: fill
            ? `${numberWord(a)} ${word} wie viel ist ${numberWord(result)}?`
            : `${numberWord(a)} ${word} ${numberWord(b)}`,
          explain: sumExplain(a, minus ? -b : b, result),
          cue: `Vorlesen: ${F(a)} ${minus ? "−" : "+"} ${fill ? "?" : F(b)} = ${fill ? F(result) : "?"}`,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "cross") {
      let question;
      do {
        const op = pick(config.ops, random);
        const digit = () => between(2, 9, random);
        let a;
        let b;
        let forced;
        let steps;
        if (op === "E+E") {
          do [a, b] = [digit(), digit()];
          while (a + b <= 10);
          forced = [(a + b) % 10];
          steps = [10 - a, b - (10 - a)];
        } else if (op === "E-E") {
          do [a, b] = [between(11, 18, random), digit()];
          while (a % 10 >= b || a - b >= 10);
          forced = [b - (a % 10)];
          steps = [-(a % 10), -(b - (a % 10))];
        } else if (op === "N+E" || op === "step+") {
          do [a, b] = [between(11, 89, random), digit()];
          while (a % 10 === 0 || (a % 10) + b <= 10);
          forced = [a - (a % 10) + (((a % 10) + b) % 10)];
          steps = [10 - (a % 10), b - (10 - (a % 10))];
        } else if (op === "N-E" || op === "step-") {
          do [a, b] = [between(21, 99, random), digit()];
          while (a % 10 === 0 || a % 10 >= b);
          forced = [a - (a % 10) + (b - (a % 10))];
          steps = [-(a % 10), -(b - (a % 10))];
        } else {
          // Two two-digit numbers: first the tens, then the ones.
          const minus = op === "N-N";
          do {
            [a, b] = [between(21, 89, random), between(11, 69, random)];
            if (minus && a < b) [a, b] = [b, a];
          } while (
            b % 10 === 0 ||
            (minus
              ? config.carry
                ? a % 10 >= b % 10 || b % 10 === 0
                : a % 10 < b % 10
              : config.carry
                ? (a % 10) + (b % 10) <= 10 || a + b > 100
                : (a % 10) + (b % 10) >= 10 || a + b > 99) || a === b
          );
          const tens = b - (b % 10);
          forced = minus
            ? [Math.floor(a / 10) * 10 - tens + Math.abs((a % 10) - (b % 10))]
            : [a + b - 10];
          steps = minus ? [-tens, -(b % 10)] : [tens, b % 10];
        }
        const minus = op.includes("-");
        const result = minus ? a - b : a + b;
        const step = op.startsWith("step");
        const answer = step ? Math.abs(steps[1]) : result;
        const sign = minus ? "−" : "+";
        const word = minus ? "minus" : "plus";
        // [numbers and signs]; null is the gap.
        const parts = step
          ? [a, sign, b, "=", a, sign, Math.abs(steps[0]), sign, null]
          : [a, sign, b, "=", null];
        question = {
          op,
          a,
          b,
          minus,
          result,
          steps,
          parts,
          number: answer,
          answer: String(answer),
          choices: numberOptions(
            answer,
            step ? [b] : forced,
            [answer + 1, answer - 1, answer + 10, answer - 10, answer + 2],
            config.choices,
            random,
          ),
          speech: step
            ? `${numberWord(a)} ${word} ${numberWord(b)} ist ${numberWord(a)} ${word} ${numberWord(Math.abs(steps[0]))} ${word} wie viel?`
            : `${numberWord(a)} ${word} ${numberWord(b)}`,
          explain: {
            text: `${a} ${sign} ${Math.abs(steps[0])} ${sign} ${Math.abs(steps[1])} = ${result}.`,
            speech: `${capitalize(numberWord(a))} ${word} ${numberWord(Math.abs(steps[0]))} ist ${numberWord(a + steps[0])}, ${word} ${numberWord(Math.abs(steps[1]))} ist ${numberWord(result)}.`,
          },
          cue: `Vorlesen: ${parts.map((x) => (x === null ? "?" : x)).join(" ")}`,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "times") {
      let question;
      do {
        const k = pick(config.rows, random);
        const field = ["count", "task"].includes(config.ask);
        let n = between(field ? 2 : 1, config.max, random);
        let core = null;
        if (config.ask === "neighbor") {
          // Next to a core task (2, 5 or 10 times): one row more or less.
          core = pick([2, 5, 10], random);
          n = core === 10 ? 9 : core + pick([-1, 1], random);
        }
        if (config.ask === "swap") while (n === k || n < 2) n = between(2, config.max, random);
        const product = n * k;
        const times = (x, y) => `${x} · ${y}`;
        const timesWord = (x, y) => `${numberWord(x)} mal ${numberWord(y)}`;
        let answer = String(product);
        let choices;
        let say = null;
        if (config.ask === "task") {
          // The swapped task (k · n) would also be right, so it is never offered.
          const wrong = [
            [n + 1, k],
            [n - 1, k],
            [n, k + 1],
            [n, k - 1],
          ].filter(([x, y]) => x >= 1 && y >= 1 && !(x === k && y === n));
          answer = times(n, k);
          const options = [answer, ...(n + k === n * k ? [] : [`${n} + ${k}`]), ...shuffle(wrong, random).map(([x, y]) => times(x, y))];
          choices = shuffle([...new Set(options)].slice(0, config.choices), random);
          say = Object.fromEntries(
            choices.map((choice) => {
              const [x, sign, y] = choice.split(" ");
              return [choice, `${numberWord(Number(x))} ${sign === "+" ? "plus" : "mal"} ${numberWord(Number(y))}`];
            }),
          );
        } else
          choices = numberOptions(
            product,
            core ? [core * k + (n > core ? 1 : -1)] : [n + k],
            [product + k, product - k, product + 1, product - 1, product + n],
            config.choices,
            random,
          );
        const known =
          config.ask === "neighbor"
            ? { text: `${times(core, k)} = ${core * k}`, speech: `${timesWord(core, k)} ist ${numberWord(core * k)}.` }
            : config.ask === "swap"
              ? { text: `${times(k, n)} = ${product}`, speech: `${timesWord(k, n)} ist ${numberWord(product)}.` }
              : null;
        const explain = {
          count: {
            text: `${n} Reihen mit je ${k}: ${times(n, k)} = ${product}.`,
            speech: `${capitalize(numberWord(n))} Reihen mit je ${numberWord(k)}: ${timesWord(n, k)} ist ${numberWord(product)}.`,
          },
          task: {
            text: `${n} Reihen mit je ${k}: ${times(n, k)} = ${product}.`,
            speech: `${capitalize(numberWord(n))} Reihen mit je ${numberWord(k)}: ${timesWord(n, k)}.`,
          },
          neighbor: core && {
            text: `${times(core, k)} = ${core * k}, ${n > core ? "plus" : "minus"} ${k}: ${times(n, k)} = ${product}.`,
            speech: `${capitalize(timesWord(core, k))} ist ${numberWord(core * k)}, ${n > core ? "plus" : "minus"} ${numberWord(k)} ist ${numberWord(product)}.`,
          },
          swap: {
            text: `${times(k, n)} = ${times(n, k)} = ${product}. Tauschaufgaben haben das gleiche Ergebnis.`,
            speech: `${capitalize(timesWord(n, k))} ist auch ${numberWord(product)}. Tauschaufgaben haben das gleiche Ergebnis.`,
          },
        }[config.ask] || {
          text: `${times(n, k)} = ${product}.`,
          speech: `${capitalize(timesWord(n, k))} ist ${numberWord(product)}.`,
        };
        question = {
          ask: config.ask,
          rows: n,
          cols: k,
          core,
          known,
          number: product,
          key: `${n}x${k}|${config.ask}`,
          answer,
          choices,
          say,
          speech: field ? undefined : `${known ? `${known.speech} ` : ""}${timesWord(n, k)}?`,
          explain,
        };
      } while (question.key === previous?.key);
      return question;
    }
    if (mode === "money") {
      const euro = config.unit === "€";
      const unit = euro ? "€" : "ct";
      const unitWord = euro ? "Euro" : "Cent";
      const item = pick(SHOP_ITEMS, random);
      if (config.ask === "change") {
        const paid = pick([50, 100], random);
        const back = 5 * between(1, paid / 5 - 1, random);
        const price = paid - back;
        const paidText = paid === 100 ? "1 €" : "50 ct";
        const paidWord = paid === 100 ? "einem Euro" : "fünfzig Cent";
        return {
          ask: "change",
          paid,
          price,
          unit: "ct",
          item,
          key: `${paid}|${price}`,
          answer: String(back),
          number: back,
          choices: numberOptions(back, [price], [back + 5, back - 5, back + 10, back - 10, back + 1], config.choices, random),
          question: `${item.word} kostet ${price} ct. Du zahlst mit ${paidText}. Wie viel bekommst du zurück?`,
          questionSpeech: `${item.word} kostet ${numberWord(price)} Cent. Du zahlst mit ${paidWord}. Wie viel bekommst du zurück?`,
          explain: {
            text: `${paid} ct − ${price} ct = ${back} ct.`,
            speech: `${capitalize(numberWord(paid))} minus ${numberWord(price)} ist ${numberWord(back)}. Du bekommst ${numberWord(back)} Cent zurück.`,
          },
        };
      }
      // Random coins and notes that add up to a total (at most six pieces).
      const split = (total) => {
        for (let attempt = 0; attempt < 30; attempt++) {
          const coins = [];
          let rest = total;
          while (rest > 0 && coins.length < 6) {
            const fit = config.coins.filter((coin) => coin <= rest);
            coins.push(random() < 0.6 ? Math.max(...fit) : pick(fit, random));
            rest -= coins.at(-1);
          }
          if (rest === 0) return coins.sort((x, y) => y - x);
        }
        const coins = [];
        let rest = total;
        for (const coin of [...config.coins].sort((x, y) => y - x))
          while (rest >= coin) {
            coins.push(coin);
            rest -= coin;
          }
        return coins;
      };
      if (config.ask === "pay") {
        const price = between(5, config.max - 10, random);
        const sums = shuffle(
          [price + 1, price - 1, price + 2, price - 2, price + 5, price - 5, price + 10, price - 10].filter(
            (x) => x >= 1 && x <= config.max,
          ),
          random,
        ).slice(0, config.choices - 1);
        const sets = shuffle(
          [{ total: price, coins: split(price) }, ...sums.map((total) => ({ total, coins: split(total) }))],
          random,
        ).map((set, i) => ({ ...set, id: "abc"[i] }));
        return {
          ask: "pay",
          unit,
          item,
          price,
          sets,
          key: `${price}|${unit}`,
          answer: sets.find((set) => set.total === price).id,
          choices: sets.map((set) => set.id),
          question: `${item.word} kostet ${price} ${unit}. Womit kannst du genau bezahlen?`,
          questionSpeech: `${item.word} kostet ${numberWord(price)} ${unitWord}. Womit kannst du genau bezahlen?`,
          explain: {
            text: `${sets.find((set) => set.total === price).coins.join(" + ")} = ${price} ${unit}.`,
            speech: `Das sind genau ${numberWord(price)} ${unitWord}.`,
          },
        };
      }
      let total;
      do total = between(Math.ceil(config.max / 4), config.max, random);
      while (String(total) === previous?.answer);
      const coins = split(total);
      return {
        ask: "count",
        unit,
        coins: shuffle(coins, random),
        number: total,
        answer: String(total),
        // Typical slip: counting the pieces instead of their value.
        choices: numberOptions(total, [coins.length], [total + 1, total - 1, total + 2, total + 5, total - 5, total + 10, total - 10], config.choices, random),
        say: null,
        explain: {
          text: `${coins.join(" + ")} = ${total} ${unit}.`,
          speech: `Zusammen sind es ${numberWord(total)} ${unitWord}.`,
        },
      };
    }
    if (mode === "clock") {
      const norm = (h) => ((h - 1 + 120) % 12) + 1;
      const hourWord = (h) => (h === 1 ? "ein" : numberWord(h));
      // German clock words: "halb 4" is 3:30, "Viertel vor 4" is 3:45.
      const words = (h, m) => {
        const next = norm(h + 1);
        const say = (text, speech) => ({ text, speech });
        if (m === 0) return say(`${h} Uhr`, `${hourWord(h)} Uhr`);
        if (m === 30) return say(`halb ${next}`, `halb ${numberWord(next)}`);
        if (m === 15) return say(`Viertel nach ${h}`, `Viertel nach ${numberWord(h)}`);
        if (m === 45) return say(`Viertel vor ${next}`, `Viertel vor ${numberWord(next)}`);
        if (m === 25) return say(`5 vor halb ${next}`, `fünf vor halb ${numberWord(next)}`);
        if (m === 35) return say(`5 nach halb ${next}`, `fünf nach halb ${numberWord(next)}`);
        if (m < 30) return say(`${m} nach ${h}`, `${numberWord(m)} nach ${numberWord(h)}`);
        return say(`${60 - m} vor ${next}`, `${numberWord(60 - m)} vor ${numberWord(next)}`);
      };
      const digits = (h, m) => ({
        text: `${h}:${String(m).padStart(2, "0")}`,
        speech: `${hourWord(h)} Uhr${m ? ` ${numberWord(m)}` : ""}`,
      });
      let question;
      do {
        const kind = pick(config.kinds, random);
        const h = between(1, 12, random);
        const m = { full: 0, half: 30, quarterPast: 15, quarterTo: 45 }[kind] ?? pick([5, 10, 20, 25, 35, 40, 50, 55], random);
        const format = config.digital && random() < 0.5 ? digits : words;
        // Typical slips first: "halb 3" for 3:30, hands mixed up, an hour off.
        const forced = {
          full: [12, (h * 5) % 60],
          half: [norm(h - 1), 30],
          quarterPast: [norm(h - 1), 45],
          quarterTo: [norm(h + 1), 15],
          five: [h, 60 - m],
        }[kind];
        const others = shuffle(
          [
            [norm(h + 1), m],
            [norm(h - 1), m],
            [norm(h + 2), m],
            [h, (m + 30) % 60],
            [h, (m + 15) % 60],
            [norm(h + 1), (m + 30) % 60],
          ],
          random,
        );
        // Wrong answers only use times already learned on this level.
        const minutes = { full: [0], half: [30], quarterPast: [15], quarterTo: [45] };
        const known = (y) =>
          config.kinds.includes("five") || config.kinds.some((x) => minutes[x].includes(y));
        const answer = format(h, m);
        const labels = [answer];
        for (const [x, y] of [forced, ...others].filter(([, y]) => known(y))) {
          const label = format(x, y);
          if (labels.length < config.choices && !labels.some((other) => other.text === label.text))
            labels.push(label);
        }
        question = {
          kind,
          hour: h,
          minute: m,
          digital: format === digits,
          answer: answer.text,
          choices: shuffle(labels.map((label) => label.text), random),
          say: Object.fromEntries(labels.map((label) => [label.text, label.speech])),
          question: "Wie spät ist es?",
          explain: {
            text: `Es ist ${answer.text}.`,
            speech: `Es ist ${answer.speech}.`,
          },
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "syllables") {
      const words = SYLLABLE_WORDS.map(([icon, spelled]) => ({
        icon,
        syllables: spelled.split("-"),
        word: spelled.replace(/-/g, ""),
      }));
      const item = pick(
        words.filter(
          (x) => config.sizes.includes(x.syllables.length) && x.word !== previous?.word,
        ),
        random,
      );
      const count = item.syllables.length;
      const base = {
        ...item,
        // Only a few possible answers: the word must not repeat, the answer may.
        key: item.word,
        picture: config.picture !== false,
        speech: item.word,
        cue: `Wort: „${item.word}“`,
      };
      if (config.ask === "count")
        return {
          ...base,
          ask: "count",
          answer: String(count),
          choices: numberOptions(count, [], [count + 1, count - 1, count + 2], config.choices, random),
          explain: {
            text: `${item.syllables.join(" – ")}: ${count} ${count === 1 ? "Silbe" : "Silben"}.`,
            speech: `${item.word} hat ${count === 1 ? "eine Silbe" : `${numberWord(count)} Silben`}.`,
          },
        };
      const gap = between(0, count - 1, random);
      const answer = item.syllables[gap];
      // Other syllables of the same word and of other words as distractors.
      const fit = (syllable) =>
        gap === 0 ? capitalize(syllable.toLowerCase()) : syllable.toLowerCase();
      const pool = shuffle(
        [
          ...item.syllables.filter((_, i) => i !== gap),
          ...shuffle(words.flatMap((x) => x.syllables), random).slice(0, 12),
        ].map(fit),
        random,
      );
      const choices = [answer];
      for (const syllable of pool)
        if (choices.length < config.choices && !choices.includes(syllable)) choices.push(syllable);
      return {
        ...base,
        ask: "gap",
        gap,
        answer,
        choices: shuffle(choices, random),
        explain: {
          text: `${item.syllables.join(" – ")}.`,
          speech: `${item.syllables.join(", ")}. ${item.word}.`,
        },
      };
    }
    if (mode === "extend") {
      // With a noun: "Wasser → flüssi?" is lengthened to "das flüssige Wasser".
      if (config.phrase === true || (config.phrase === "mix" && random() < 0.5)) {
        const pool = EXTEND_PHRASES.map(([icon, word, article, noun]) => ({ icon, word, article, noun, end: word.at(-1) })).filter(
          (x) => config.ends.includes(x.end) && x.word !== previous?.word,
        );
        // Every ending equally often (most words end in -ig).
        const end = pick([...new Set(pool.map((x) => x.end))], random);
        const item = pick(pool.filter((x) => x.end === end), random);
        const long = `${item.word}e`;
        const said = `${item.article} ${long} ${item.noun}`;
        return {
          ...item,
          phrase: true,
          long,
          said,
          stem: item.word.slice(0, -1),
          key: item.word,
          picture: config.picture !== false,
          answer: end,
          choices: shuffle([end, SOUND_TWINS[end]], random),
          speech: `${item.noun}: ${item.word}.`,
          explain: {
            text: `${capitalize(said)}: Beim Verlängern hört man das ${end}.`,
            speech: [`${capitalize(said)}. Da hört man es:`, { laut: end.toUpperCase() }],
          },
          cue: `Wort: „${item.word}“ – verlängert: „${said}“`,
        };
      }
      const item = pick(
        EXTEND_WORDS.map(([icon, word, long, kind]) => ({ icon, word, long, kind, end: word.at(-1) })).filter(
          (x) => config.kinds.includes(x.kind) && config.ends.includes(x.end) && x.word !== previous?.word,
        ),
        random,
      );
      return {
        ...item,
        stem: item.word.slice(0, -1),
        key: item.word,
        picture: config.picture !== false,
        answer: item.end,
        choices: shuffle([item.end, SOUND_TWINS[item.end]], random),
        speech: item.word,
        explain: {
          text: `${item.word} – ${item.long}: Beim Verlängern hört man das ${item.end}.`,
          speech: [`${item.word}. Verlängert: ${item.long}. Da hört man es:`, { laut: item.end.toUpperCase() }],
        },
        cue: `Wort: „${item.word}“ – verlängert: „${item.long}“`,
      };
    }
    if (mode === "count") {
      let question;
      do {
        let number;
        let answer;
        let forced = [];
        let explain;
        const extra = {};
        if (config.show === "dice") {
          const dice = [between(1, 6, random), between(1, 6, random)];
          number = answer = dice[0] + dice[1];
          extra.dice = dice;
          explain = sumExplain(dice[0], dice[1], number);
        } else if (config.show === "missing") {
          number = between(8, 19, random);
          answer = 20 - number;
          forced = [number];
          extra.frames = 2;
          explain = sumExplain(number, answer, 20);
        } else {
          number = answer =
            config.show === "frame"
              ? config.max === 10
                ? between(3, 10, random)
                : between(11, 20, random)
              : between(6, config.max, random);
          if (config.show === "frame") {
            extra.frames = config.max / 10;
            explain =
              number > 10
                ? sumExplain(10, number - 10, number)
                : number > 5
                  ? sumExplain(5, number - 5, number)
                  : { text: `Es sind ${number}.`, speech: `Es sind ${numberWord(number)}.` };
          }
          if (config.show === "tally") {
            const bundles = Math.floor(number / 5);
            const rest = number % 5;
            // Typical slip: every bundle counted as one stroke.
            forced = [bundles + rest];
            explain = rest
              ? {
                  text: `${bundles} Fünferbündel und ${rest} ${rest === 1 ? "einzelner Strich" : "einzelne Striche"}: ${number}.`,
                  speech: `${capitalize(countWord(bundles))} Fünferbündel und ${rest === 1 ? "ein einzelner Strich" : `${numberWord(rest)} einzelne Striche`} sind ${numberWord(number)}.`,
                }
              : {
                  text: `${bundles} Fünferbündel: ${number}.`,
                  speech: `${capitalize(countWord(bundles))} Fünferbündel sind ${numberWord(number)}.`,
                };
          }
          if (config.show === "scatter") {
            // Random spots on a 6×4 grid, a little shaken, never on top of each other.
            extra.points = shuffle([...Array(24).keys()], random)
              .slice(0, number)
              .map((cell) => ({
                x: Math.round((((cell % 6) + 0.5 + (random() - 0.5) * 0.5) / 6) * 1000) / 10,
                y: Math.round(((Math.floor(cell / 6) + 0.5 + (random() - 0.5) * 0.5) / 4) * 1000) / 10,
              }));
            explain = { text: `Es sind ${number}.`, speech: `Es sind ${numberWord(number)}.` };
          }
        }
        question = {
          show: config.show,
          icon: pick(SET_ICONS, random),
          number,
          answer: String(answer),
          ...extra,
          choices: numberOptions(
            answer,
            forced,
            [answer + 1, answer - 1, answer + 2, answer - 2, answer + 5, answer - 5],
            config.choices,
            random,
          ),
          explain,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    if (mode === "more") {
      const kind = pick(config.ask, random);
      let left;
      let right;
      if (config.equal && kind !== "diff" && random() < 0.2)
        left = right = between(2, config.max, random);
      else
        do [left, right] = [between(1, config.max, random), between(1, config.max, random)];
        while (left === right || Math.abs(left - right) < config.gap);
      const bigger = left > right ? "links" : left < right ? "rechts" : "gleich";
      const smaller = { links: "rechts", rechts: "links", gleich: "gleich" }[bigger];
      const diff = Math.abs(left - right);
      const answer = kind === "more" ? bigger : kind === "fewer" ? smaller : String(diff);
      const side = capitalize(bigger);
      return {
        kind,
        left,
        right,
        bigger,
        key: `${left}|${right}|${kind}`,
        icon: pick(SET_ICONS, random),
        // Fewer things drawn bigger: the number decides, not the size.
        bigSide: config.trap ? (smaller === "gleich" ? pick(["links", "rechts"], random) : smaller) : null,
        answer,
        choices:
          kind === "diff"
            ? numberOptions(diff, [Math.max(left, right)], [diff + 1, diff - 1, diff + 2, Math.min(left, right)], config.choices, random)
            : config.equal
              ? ["links", "gleich", "rechts"]
              : ["links", "rechts"],
        explain:
          kind === "diff"
            ? {
                text: `${Math.max(left, right)} − ${Math.min(left, right)} = ${diff}. ${side} sind ${diff} mehr.`,
                speech: `${capitalize(numberWord(Math.max(left, right)))} minus ${numberWord(Math.min(left, right))} ist ${numberWord(diff)}. ${side} sind ${numberWord(diff)} mehr.`,
              }
            : {
                text: `Links ${left}, rechts ${right}. ${bigger === "gleich" ? "Gleich viele." : `${capitalize(kind === "more" ? bigger : smaller)} sind ${kind === "more" ? "mehr" : "weniger"}.`}`,
                speech: `Links ${numberWord(left)}, rechts ${numberWord(right)}. ${bigger === "gleich" ? "Gleich viele." : `${capitalize(kind === "more" ? bigger : smaller)} sind ${kind === "more" ? "mehr" : "weniger"}.`}`,
              },
      };
    }
    if (mode === "venn") {
      const set = VENN_SETS[pick(config.sets, random)];
      const [ringA, ringB] = set.rings;
      const one = config.rings === 1;
      const items = set.items.map(([icon, article, word, a, b]) => {
        const zone = one ? (a ? "a" : "none") : a && b ? "both" : a ? "a" : b ? "b" : "none";
        return { icon, article, word, a: Boolean(a), b: Boolean(b), zone };
      });
      const rings = one ? [ringA] : [ringA, ringB];
      // A new rule (first task, other rings) is said with the task:
      // "Blauer Kreis: rot. Oranger Kreis: Obst. Mitte: beides."
      const ruleKey = rings.map((ring) => ring.label).join("|");
      const middle = !one && !config.noBoth;
      const rule =
        previous?.ruleKey === ruleKey
          ? ""
          : one
            ? `Kreis: ${ringA.label}.`
            : `Blauer Kreis: ${ringA.label}. Oranger Kreis: ${ringB.label}.${middle ? " Mitte: beides." : ""}`;
      if (!config.ask) {
        const pool = config.noBoth ? items.filter((x) => x.zone !== "both") : items;
        const item = pick(
          pool.filter((x) => x.word !== previous?.item?.word),
          random,
        );
        // A few things already sorted show how the diagram works.
        const placed = shuffle(
          pool.filter((x) => x !== item),
          random,
        ).slice(0, 4);
        const facts = rings.map((ring, i) => ([item.a, item.b][i] ? ring.yes : ring.no));
        const sentence = `${capitalize(item.article)} ${item.word} ${facts.join(" und ")}.`;
        return {
          ask: "place",
          rings,
          ruleKey,
          rule,
          item,
          placed,
          key: `${ringA.label}|${item.word}`,
          answer: item.zone,
          choices: one ? ["a", "none"] : ["a", "both", "b", "none"],
          explain: { text: `${item.icon} ${sentence}`, speech: sentence },
        };
      }
      // Counting in a filled diagram; every region holds at least one thing.
      let placed;
      do placed = shuffle(items, random).slice(0, between(7, 10, random));
      while (["a", "b", "both", "none"].some((zone) => !placed.some((x) => x.zone === zone)));
      const kind = pick(config.ask, random);
      const ringIndex = between(0, 1, random);
      const ring = rings[ringIndex];
      const inRing = (x) => (ringIndex === 0 ? x.a : x.b);
      let answer;
      let text;
      let forced = [];
      if (kind === "ring") {
        answer = placed.filter(inRing).length;
        // Typical slip: forgetting the things in the middle.
        forced = [placed.filter((x) => inRing(x) && x.zone !== "both").length];
        text = `Wie viele Dinge sind im Kreis „${ring.label}“?`;
      } else if (kind === "only") {
        answer = placed.filter((x) => inRing(x) && x.zone !== "both").length;
        forced = [placed.filter(inRing).length];
        text = `Wie viele Dinge sind nur im Kreis „${ring.label}“?`;
      } else if (kind === "both") {
        answer = placed.filter((x) => x.zone === "both").length;
        text = "Wie viele Dinge sind in beiden Kreisen gleichzeitig?";
      } else {
        answer = placed.filter((x) => x.zone === "none").length;
        text = "Wie viele Dinge sind in keinem Kreis?";
      }
      const where = {
        ring: `im Kreis „${ring.label}“`,
        only: `nur im Kreis „${ring.label}“`,
        both: "in beiden Kreisen gleichzeitig",
        none: "in keinem Kreis",
      }[kind];
      return {
        ask: kind,
        rings,
        ruleKey,
        rule,
        ring: ringIndex,
        placed,
        question: text,
        key: `${ringA.label}|${placed.map((x) => x.word).join()}|${kind}|${ringIndex}`,
        answer: String(answer),
        choices: numberOptions(answer, forced, [answer + 1, answer - 1, answer + 2], config.choices, random),
        explain: {
          text: `${capitalize(where)} ${answer === 1 ? "ist 1 Ding" : `sind ${answer} Dinge`}.`,
          speech: `${capitalize(where)} ${answer === 1 ? "ist ein Ding" : `sind ${numberWord(answer)} Dinge`}.`,
        },
      };
    }
    if (mode === "graph") {
      let question;
      do {
        const topic = pick(GRAPH_TOPICS, random);
        const values = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random).slice(0, config.bars);
        const bars = shuffle(topic.items, random)
          .slice(0, config.bars)
          .map((item, i) => ({ ...item, value: values[i] }));
        const kind = pick(config.ask, random);
        const sorted = [...bars].sort((x, y) => y.value - x.value);
        const total = values.reduce((sum, x) => sum + x, 0);
        let answer;
        let text;
        let choices;
        let target = null;
        let pair = null;
        let explain;
        if (kind === "most" || kind === "least") {
          const bar = kind === "most" ? sorted[0] : sorted.at(-1);
          answer = bar.word;
          text = `Was mögen die ${kind === "most" ? "meisten" : "wenigsten"} Kinder am liebsten?`;
          choices = bars.map(({ word, icon }) => ({ word, icon }));
          explain = {
            text: `${bar.icon} ${bar.word}: ${bar.value} ${bar.value === 1 ? "Kind" : "Kinder"}.`,
            speech: `${bar.word}: ${countWord(bar.value)} ${bar.value === 1 ? "Kind" : "Kinder"}.`,
          };
        } else if (kind === "value") {
          target = between(0, bars.length - 1, random);
          const bar = bars[target];
          answer = String(bar.value);
          text = `Wie viele Kinder mögen ${bar.plural} am liebsten?`;
          choices = numberOptions(
            bar.value,
            [],
            [bar.value + 1, bar.value - 1, bar.value + 2, bar.value - 2],
            config.choices,
            random,
          );
          explain = {
            text: `${bar.value} ${bar.value === 1 ? "Kind mag" : "Kinder mögen"} ${bar.plural} am liebsten.`,
            speech: `${capitalize(countWord(bar.value))} ${bar.value === 1 ? "Kind mag" : "Kinder mögen"} ${bar.plural} am liebsten.`,
          };
        } else if (kind === "diff") {
          const [high, low] = shuffle(bars, random)
            .slice(0, 2)
            .sort((x, y) => y.value - x.value);
          pair = [bars.indexOf(high), bars.indexOf(low)];
          const diff = high.value - low.value;
          answer = String(diff);
          text = `Wie viele Kinder mehr mögen ${high.plural} als ${low.plural}?`;
          // Typical slip: reading one bar instead of the difference.
          choices = numberOptions(diff, [high.value], [diff + 1, diff - 1, low.value, diff + 2], config.choices, random);
          explain = sumExplain(high.value, -low.value, diff);
        } else {
          answer = String(total);
          text = "Wie viele Kinder sind es zusammen?";
          choices = numberOptions(total, [], [total + 1, total - 1, total + 2, total - 2, total + 10], config.choices, random);
          explain = {
            text: `${values.join(" + ")} = ${total}.`,
            speech: `Zusammen sind es ${numberWord(total)} Kinder.`,
          };
        }
        question = {
          kind,
          topic: topic.title,
          bars,
          target,
          pair,
          question: text,
          answer,
          choices,
          explain,
        };
      } while (question.answer === previous?.answer);
      return question;
    }
    throw new Error("Unbekanntes Spiel: " + mode);
  }

  /*
   * Dynamic progression after each solved task:
   * - solved on the first try: one step harder, so the child notices variety;
   * - solved after mistakes: a similar task on the same step;
   * - two such tasks in a row: one step easier again.
   */
  function progress(mode, level, firstTry, missStreak = 0) {
    const current = clampLevel(mode, level);
    if (firstTry) {
      const next = Math.min(current + 1, maxLevel(mode));
      return {
        level: next,
        missStreak: 0,
        change: next > current ? "up" : "same",
      };
    }
    const streak = missStreak + 1;
    if (streak >= 2 && current > 0)
      return { level: current - 1, missStreak: 0, change: "down" };
    return { level: current, missStreak: streak, change: "repeat" };
  }
  function roundFinished(hits, tasks) {
    return hits >= ROUND_GOAL || tasks >= ROUND_MAX_TASKS;
  }

  function defaultLevels() {
    return Object.fromEntries(ACTIVITIES.map((x) => [x.id, 0]));
  }
  function defaultState() {
    return {
      version: 2,
      stars: 0,
      totalStars: 0,
      rounds: 0,
      levels: defaultLevels(),
      lastPlayed: {},
      // Games the child knows: every game of the app when the save starts.
      // Games added later carry a "Neu" mark until they are opened once.
      seen: ACTIVITIES.map((x) => x.id),
      // Highest level reached per game (opens games of higher grades early).
      reached: {},
      pet: { full: 40, joy: 60, updatedAt: 0 },
      food: {},
      // Wish window + 1 of the last wish that came true (0 = none yet).
      wishDone: 0,
      wardrobe: { owned: [], worn: [] },
      plots: BEDS.map(() => ({ crop: null })),
      settings: {
        // 0 = not chosen yet (asked on the home screen).
        grade: 0,
        voice: "",
        voiceEn: "",
        rate: 0.8,
        speech: true,
        autoSpeak: true,
        // Only the essentials: the instruction when it is new or after a
        // mistake, a short praise, no announcements.
        brief: false,
        lowercase: false,
      },
      stats: defaultStats(),
      // Garden discoveries (step count, day of the last step), the album,
      // the visitor already collected (window + 1), cooked recipes, games.
      discover: { stage: 0, day: "" },
      album: {},
      visit: 0,
      recipes: [],
      play: { found: 0, best: 0, balls: 0 },
      // How often Momo has said each garden tip aloud (GARDEN_TIPS).
      told: {},
    };
  }
  const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
  const isTime = (value) => Number.isFinite(value) && value >= 0;
  function sanitizePlot(raw) {
    const crop = CROPS.find((item) => item.id === raw?.crop);
    if (!crop) return { crop: null };
    return {
      crop: crop.id,
      step: raw.step === 1 ? 1 : 0,
      phase: ["dry", "growing", "ripe"].includes(raw.phase) ? raw.phase : "dry",
      since: isTime(raw.since) ? raw.since : 0,
    };
  }
  function sanitizeState(raw) {
    const state = defaultState();
    if (!raw || typeof raw !== "object" || ![1, 2].includes(raw.version))
      return state;
    for (const key of ["stars", "totalStars", "rounds"])
      if (isCount(raw[key])) state[key] = Math.min(raw[key], 1000000);
    // Version 1 only had one star counter: it is both balance and lifetime total.
    if (raw.version === 1) state.totalStars = state.stars;
    state.totalStars = Math.max(state.totalStars, state.stars);
    // Saves from before the grade choice had all games of grade 2.
    const grade = raw.settings?.grade;
    if (grade === undefined) state.settings.grade = 2;
    else if (availableGrades().some((x) => x.id === grade)) state.settings.grade = grade;
    // Games added after the save start at the levels of the chosen grade.
    if (raw.levels && typeof raw.levels === "object")
      for (const mode of Object.keys(LEVELS))
        state.levels[mode] =
          raw.levels[mode] === undefined && raw.settings?.grade && inGrade(mode, state.settings.grade)
            ? gradeStart(mode, state.settings.grade)
            : clampLevel(mode, raw.levels[mode]);
    if (raw.lastPlayed && typeof raw.lastPlayed === "object")
      for (const mode of Object.keys(LEVELS))
        if (isTime(raw.lastPlayed[mode]))
          state.lastPlayed[mode] = raw.lastPlayed[mode];
    if (raw.pet && typeof raw.pet === "object")
      for (const key of ["full", "joy", "updatedAt"])
        if (isTime(raw.pet[key]))
          state.pet[key] = key === "updatedAt" ? raw.pet[key] : Math.min(100, raw.pet[key]);
    if (raw.food && typeof raw.food === "object")
      for (const crop of FOODS)
        if (isCount(raw.food[crop.id]) && raw.food[crop.id] > 0)
          state.food[crop.id] = Math.min(raw.food[crop.id], 999);
    if (Array.isArray(raw.plots))
      state.plots = state.plots.map((_, i) => sanitizePlot(raw.plots[i]));
    if (isCount(raw.wishDone)) state.wishDone = raw.wishDone;
    if (raw.discover && typeof raw.discover === "object") {
      if (isCount(raw.discover.stage)) state.discover.stage = Math.min(raw.discover.stage, DISCOVERIES.length);
      if (typeof raw.discover.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.discover.day))
        state.discover.day = raw.discover.day;
    }
    if (raw.album && typeof raw.album === "object")
      for (const visitor of VISITORS)
        if (isCount(raw.album[visitor.id]) && raw.album[visitor.id] > 0)
          state.album[visitor.id] = Math.min(raw.album[visitor.id], 999);
    if (isCount(raw.visit)) state.visit = raw.visit;
    if (Array.isArray(raw.recipes))
      state.recipes = RECIPES.filter((x) => raw.recipes.includes(x.id)).map((x) => x.id);
    if (raw.play && typeof raw.play === "object")
      for (const key of ["found", "best", "balls"])
        if (isCount(raw.play[key])) state.play[key] = Math.min(raw.play[key], 99999);
    if (raw.told && typeof raw.told === "object")
      for (const id of Object.keys(GARDEN_TIPS))
        if (isCount(raw.told[id]) && raw.told[id] > 0) state.told[id] = Math.min(raw.told[id], TIP_TIMES);
    if (raw.wardrobe && typeof raw.wardrobe === "object") {
      const owned = WARDROBE.filter(
        (item) => Array.isArray(raw.wardrobe.owned) && raw.wardrobe.owned.includes(item.id),
      );
      state.wardrobe.owned = owned.map((item) => item.id);
      // Worn: owned, never the toy, at most one thing per slot.
      for (const item of owned)
        if (
          item.slot !== "toy" &&
          Array.isArray(raw.wardrobe.worn) &&
          raw.wardrobe.worn.includes(item.id) &&
          !state.wardrobe.worn.some((id) => WARDROBE.find((x) => x.id === id).slot === item.slot)
        )
          state.wardrobe.worn.push(item.id);
    }
    if (raw.settings && typeof raw.settings === "object") {
      for (const key of ["voice", "voiceEn"])
        if (typeof raw.settings[key] === "string")
          state.settings[key] = raw.settings[key].slice(0, 500);
      if ([0.65, 0.8, 0.95].includes(raw.settings.rate))
        state.settings.rate = raw.settings.rate;
      for (const key of ["speech", "autoSpeak", "brief", "lowercase"])
        if (typeof raw.settings[key] === "boolean")
          state.settings[key] = raw.settings[key];
    }
    state.stats = sanitizeStats(raw.stats);
    // Older saves: the highest level in the level history counts as reached.
    for (const mode of Object.keys(LEVELS)) {
      const history = state.stats.games[mode]?.levels || [];
      const stored = clampLevel(mode, raw.reached?.[mode]);
      const best = Math.max(stored, ...history.map(([, level]) => level));
      if (best > 0) state.reached[mode] = best;
    }
    // Saves from before the "Neu" mark knew every game except those added with it.
    const ids = ACTIVITIES.map((x) => x.id);
    const seen = Array.isArray(raw.seen) ? raw.seen : ids.filter((id) => !MARKED_NEW.includes(id));
    state.seen = ids.filter((id) => seen.includes(id) || state.lastPlayed[id] || state.stats.games[id]);
    return state;
  }
  // A game is new for the child until it is opened for the first time.
  function isNew(state, mode) {
    return !state.seen.includes(mode);
  }
  function markSeen(state, mode) {
    if (isNew(state, mode)) state.seen.push(mode);
  }

  /*
   * Learning statistics for the parents' report. Aggregated counters only, so
   * storage stays small: per game, per sound (heard games) and per ABC letter,
   * per day. "ok" always means "solved on the first try".
   */
  const STATS_DAYS = 90;
  const STATS_RECENT = 20;
  const STATS_LEVEL_POINTS = 40;
  const SOUND_GAMES = ["type", "initial"];
  const ABC_GAMES = ["missing", "neighbor", "order"];
  const AREAS = CATEGORIES.map(({ id, report, games }) => ({ id, title: report, games }));
  function defaultStats() {
    return { games: {}, sounds: {}, abc: {}, merk: {}, math: { swaps: 0 }, grades: {}, days: {} };
  }
  function dayKey(time) {
    const date = new Date(time);
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  const isLetter = (key) => typeof key === "string" && /^[A-Z]$/.test(key);
  const count = (value, max = 1000000) =>
    isCount(value) ? Math.min(value, max) : 0;
  function sanitizeStats(raw) {
    const stats = defaultStats();
    if (!raw || typeof raw !== "object") return stats;
    for (const mode of Object.keys(LEVELS)) {
      const game = raw.games?.[mode];
      if (!game || typeof game !== "object") continue;
      stats.games[mode] = {
        tasks: count(game.tasks),
        ok: Math.min(count(game.ok), count(game.tasks)),
        mistakes: count(game.mistakes),
        ms: count(game.ms, 1e12),
        recent: (Array.isArray(game.recent) ? game.recent : [])
          .filter((x) => x === 0 || x === 1)
          .slice(-STATS_RECENT),
        levels: (Array.isArray(game.levels) ? game.levels : [])
          .filter(
            (x) =>
              Array.isArray(x) &&
              isTime(x[0]) &&
              Number.isInteger(x[1]) &&
              x[1] >= 0 &&
              x[1] <= maxLevel(mode),
          )
          .map(([time, level]) => [time, level])
          .slice(-STATS_LEVEL_POINTS),
        last: isTime(game.last) ? game.last : 0,
      };
    }
    for (const kind of ["sounds", "abc"])
      for (const [letter, entry] of Object.entries(raw[kind] || {})) {
        if (!isLetter(letter) || !entry || typeof entry !== "object") continue;
        const clean = {
          seen: count(entry.seen),
          ok: Math.min(count(entry.ok), count(entry.seen)),
        };
        if (kind === "sounds") {
          clean.wrong = {};
          for (const [other, n] of Object.entries(entry.wrong || {}))
            if (isLetter(other) && other !== letter && count(n))
              clean.wrong[other] = count(n);
        }
        stats[kind][letter] = clean;
      }
    for (const group of Object.keys(MERK_GROUPS)) {
      const entry = raw.merk?.[group];
      if (entry && typeof entry === "object")
        stats.merk[group] = {
          seen: count(entry.seen),
          ok: Math.min(count(entry.ok), count(entry.seen)),
        };
    }
    stats.math.swaps = count(raw.math?.swaps);
    for (const grade of GRADES) {
      const entry = raw.grades?.[grade.id];
      if (entry && typeof entry === "object" && count(entry.tasks))
        stats.grades[grade.id] = {
          tasks: count(entry.tasks),
          ok: Math.min(count(entry.ok), count(entry.tasks)),
        };
    }
    const days = Object.keys(raw.days || {})
      .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key))
      .sort()
      .slice(-STATS_DAYS);
    for (const key of days) {
      const day = raw.days[key];
      if (!day || typeof day !== "object") continue;
      stats.days[key] = {
        tasks: count(day.tasks),
        ok: Math.min(count(day.ok), count(day.tasks)),
        ms: count(day.ms, 86400000),
      };
    }
    return stats;
  }
  /*
   * Records one solved task. task = { mode, level (after progression),
   * firstTry, mistakes, ms, letters: asked sounds/letters, confusions:
   * [[asked, chosen], …], swaps: picks with tens and ones swapped }.
   */
  function recordTask(state, task, now) {
    const stats = state.stats;
    const ok = task.firstTry ? 1 : 0;
    const game = (stats.games[task.mode] ||= {
      tasks: 0,
      ok: 0,
      mistakes: 0,
      ms: 0,
      recent: [],
      levels: [],
      last: 0,
    });
    const ms = Math.min(Math.max(0, task.ms || 0), 180000);
    game.tasks++;
    game.ok += ok;
    game.mistakes += task.mistakes || 0;
    game.ms += ms;
    game.recent = [...game.recent, ok].slice(-STATS_RECENT);
    game.last = now;
    if (!game.levels.length && task.startLevel != null)
      game.levels.push([now, task.startLevel]);
    if (game.levels.at(-1)?.[1] !== task.level)
      game.levels = [...game.levels, [now, task.level]].slice(-STATS_LEVEL_POINTS);
    const kind = SOUND_GAMES.includes(task.mode)
      ? "sounds"
      : ABC_GAMES.includes(task.mode)
        ? "abc"
        : null;
    if (kind)
      for (const letter of new Set(task.letters || [])) {
        if (!isLetter(letter)) continue;
        const entry = (stats[kind][letter] ||=
          kind === "sounds" ? { seen: 0, ok: 0, wrong: {} } : { seen: 0, ok: 0 });
        entry.seen++;
        entry.ok += ok;
      }
    if (kind === "sounds")
      for (const [asked, chosen] of task.confusions || [])
        if (isLetter(asked) && isLetter(chosen) && asked !== chosen && stats.sounds[asked])
          stats.sounds[asked].wrong[chosen] = (stats.sounds[asked].wrong[chosen] || 0) + 1;
    // Swapped tens and ones (74 for 47) are counted across all math games.
    if (MATH_GAMES.includes(task.mode) && task.swaps > 0) {
      const math = (stats.math ||= { swaps: 0 });
      math.swaps = Math.min(math.swaps + task.swaps, 1000000);
    }
    if (LEVELS[task.mode] && Number.isInteger(task.level))
      state.reached = {
        ...state.reached,
        [task.mode]: Math.max(state.reached?.[task.mode] || 0, task.level),
      };
    // Tasks per grade of the level they were played on (startLevel).
    const played = Number.isInteger(task.startLevel) ? task.startLevel : task.level;
    const grade = Number.isInteger(played) && LEVELS[task.mode] ? levelGrade(task.mode, played) : 0;
    if (grade) {
      const entry = ((stats.grades ||= {})[grade] ||= { tasks: 0, ok: 0 });
      entry.tasks++;
      entry.ok += ok;
    }
    if (task.mode === "merk" && MERK_GROUPS[task.group]) {
      const entry = (stats.merk[task.group] ||= { seen: 0, ok: 0 });
      entry.seen++;
      entry.ok += ok;
    }
    const key = dayKey(now);
    const day = (stats.days[key] ||= { tasks: 0, ok: 0, ms: 0 });
    day.tasks++;
    day.ok += ok;
    day.ms += ms;
    const keys = Object.keys(stats.days).sort();
    for (const old of keys.slice(0, Math.max(0, keys.length - STATS_DAYS)))
      delete stats.days[old];
  }

  const CONFUSION_TIPS = {
    BP: "B und P: Hand vor den Mund halten – bei P spürt man einen Luftstoß, bei B kaum.",
    DT: "D und T: Bei T pustet die Zunge kräftig, D klingt weicher.",
    GK: "G und K: K ist hart und gehaucht, G weich und summend.",
    MN: "M und N: Bei M sind die Lippen geschlossen, bei N offen.",
    FW: "F und W: F zischt ohne Stimme, bei W summt die Stimme mit (Hand an den Hals).",
    EI: "E und I: Beim I lächelt der Mund breit, beim E ist er etwas offener.",
    OU: "O und U: Beim U werden die Lippen spitzer und kleiner als beim O.",
    SZ: "S und Z: Z ist ein kurzes „ts“, S ein langes Summen.",
    LR: "L und R: Bei L liegt die Zunge oben an den Zähnen, R kratzt hinten im Hals.",
  };
  const AREA_TIPS = {
    hearing:
      "Laute gemeinsam dehnen und hören: „Mmmaus – was hörst du am Anfang?“ Wörter langsam in Laute zerlegen und wieder zusammenziehen.",
    abc: "Das ABC-Lied singen, eine Buchstabenleiste aufhängen und Nachbarn zeigen lassen: „Wer kommt nach F?“",
    spelling:
      "Wörter in Silben klatschen, am Wortende verlängern (Hund – Hunde) und Merkwörter auf Kärtchen schreiben, den besonderen Buchstaben farbig markieren und täglich einmal gemeinsam lesen. Bei doppelten Mitlauten, ck und tz hilft lautes, langsames Sprechen: Ist der Selbstlaut davor kurz? Bei ä und äu nach einem verwandten Wort suchen (Bäume – Baum).",
    grammar:
      "Wortarten im Alltag suchen: Was kann man anfassen (Nomen, mit der, die, das)? Was kann man tun (Verben)? Wie ist etwas (Adjektive)? Beim Erzählen vom Vortag gemeinsam auf die Verbformen achten: „Gestern ging ich …“ statt „gehte“.",
    times: "Einmaleins im Alltag: Eierkartons (2 · 5), Hände (5er) und Socken (2er) zählen. Erst die Kernaufgaben 2 ·, 5 ·, 10 · sicher können, dann von dort aus weiterrechnen. Geteiltaufgaben immer mit der Malaufgabe prüfen: 42 : 7 = 6, denn 6 · 7 = 42.",
    measure:
      "Messen und wiegen im Alltag: mit dem Zollstock Möbel messen, beim Backen Zutaten abwiegen, Preise vergleichen. Dabei laut umrechnen: „1 m sind 100 cm, also sind 2 m 200 cm.“ Eine Merktabelle (1 km = 1000 m, 1 kg = 1000 g, 1 h = 60 min) an den Kühlschrank hängen.",
    sizes: "Mit echtem Geld einkaufen spielen und gemeinsam auf die Uhr schauen: „Es ist halb vier – in einer halben Stunde ist es vier Uhr.“",
    memory:
      "Merkspiele im Alltag: Einkaufsliste mit 3–4 Dingen merken, „Ich packe meinen Koffer“ spielen.",
    tens: "Zehner bündeln mit Alltagsdingen: je 10 Nudeln in einen Becher, die übrigen einzeln daneben. Dann gemeinsam sagen: „4 Zehner und 7 Einer sind 47.“",
    space: "Zahlen verorten: auf einem Maßband oder Lineal zeigen lassen („Wo ist 37?“), eine Hundertertafel ausdrucken und Wege gehen – nach rechts 1 mehr, nach unten 10 mehr.",
    compare: "Vergleichen im Alltag: Hausnummern, Preise oder Seitenzahlen – „Welche ist größer? Schau zuerst auf die Zehner.“ Das Krokodil frisst immer die größere Zahl.",
    big: "Große Zahlen greifbar machen: 10 Büroklammern zu einer Kette, 10 Ketten zu einem Bündel – so entsteht aus Einern ein Hunderter. Zahlen vom Kassenzettel oder aus der Zeitung in eine selbst gezeichnete Stellentafel schreiben und laut lesen; leere Stellen bekommen eine Null.",
    mental:
      "Kopfrechnen bis 20 kurz und oft üben, z. B. beim Warten oder im Auto: „Wie viel ist das Doppelte von 7?“, „Was fehlt von 6 bis 10?“ Über den Zehner rechnet man in zwei Schritten (8 + 5 = 8 + 2 + 3). Minusaufgaben mit der Plusaufgabe prüfen: 13 − 7 = 6, denn 6 + 7 = 13.",
    calc: "Mit Zehnern rechnen: 10-Cent-Münzen oder Zehnerstangen legen. Bei 52 + 30 bleiben die Einer gleich, nur die Zehner ändern sich – genauso bei 352 + 300 mit den Hundertern. Beim schriftlichen Rechnen hilft kariertes Papier: jede Ziffer in ein Kästchen, Einer unter Einer, und immer hinten anfangen.",
    sets: "Mengen im Alltag: Besteck oder Murmeln zählen, Paare bilden („Wer hat mehr?“), eine Strichliste führen und Spielzeug nach zwei Merkmalen sortieren – z. B. rot und rund. Was gehört in beide Gruppen?",
    enlisten:
      "Englisch hören: Dinge im Alltag auf Englisch benennen („Look, a dog!“), Bilderbücher auf Englisch anschauen und auf Bilder zeigen lassen. Kurze englische Lieder helfen sehr.",
    encolors:
      "Farben und Zahlen auf Englisch: beim Anziehen oder Malen fragen „What colour is it?“ und beim Treppensteigen auf Englisch zählen.",
    entogether:
      "Spiele wie „Simon says“ machen Spaß: Ein Erwachsener sagt „Touch your nose!“, das Kind macht mit. Fehler beim Aussprechen sind ganz normal – nicht korrigieren, sondern schön nachsprechen.",
    position:
      "Orte im Alltag benennen: „Leg den Löffel neben den Teller“, „Wo ist der Teddy? Unter dem Bett!“ Verstecken spielen und dabei sagen, wo man war.",
    logic:
      "Muster und Ordnungen im Alltag: Perlen oder Bausteine abwechselnd legen (rot, blau, rot …), Socken und Besteck sortieren und fragen: „Was gehört nicht dazu – und warum?“ Die Begründung zählt mehr als die Antwort.",
    knowledge:
      "Viel gemeinsam anschauen und erzählen: im Wald, beim Kochen, im Sachbilderbuch. Nachfragen: „Was war zuerst? Was kommt dann?“ – beim Anziehen, beim Backen oder nach einer Geschichte.",
    charts: "Selbst ein Diagramm machen: Wer mag welches Obst? Für jedes Kind ein Kästchen ausmalen, dann fragen: Was mögen die meisten? Wie viele mehr?",
  };
  const SWAP_TIP =
    "Gegen Zahlendreher: Beim Sprechen kommen die Einer zuerst („sieben-und-vierzig“), geschrieben wird aber der Zehner zuerst. Zahlen gemeinsam legen und dabei erst die Zehner, dann die Einer aufschreiben.";
  const rate = (ok, total) => (total ? ok / total : null);

  /* Everything the parents' report shows, computed from the stored state. */
  function buildReport(state, now = Date.now()) {
    const stats = state.stats;
    const dayMs = 86400000;
    const lastDays = (from, length) =>
      Array.from({ length }, (_, i) => {
        const key = dayKey(now - (from + length - 1 - i) * dayMs);
        const day = stats.days[key] || { tasks: 0, ok: 0, ms: 0 };
        return { key, ...day };
      });
    const sum = (days, field) => days.reduce((total, day) => total + day[field], 0);
    const week = lastDays(0, 7);
    const previousWeek = lastDays(7, 7);
    const activity = lastDays(0, 14);
    const totalTasks = Object.values(stats.games).reduce((t, g) => t + g.tasks, 0);
    const kpis = {
      tasks: sum(week, "tasks"),
      tasksBefore: sum(previousWeek, "tasks"),
      rate: rate(sum(week, "ok"), sum(week, "tasks")),
      rateBefore: rate(sum(previousWeek, "ok"), sum(previousWeek, "tasks")),
      minutes: Math.round(sum(week, "ms") / 60000),
      minutesBefore: Math.round(sum(previousWeek, "ms") / 60000),
      activeDays: activity.filter((day) => day.tasks > 0).length,
      totalTasks,
      totalStars: state.totalStars,
      rounds: state.rounds,
    };
    // The games of the chosen grade, plus whatever was played before.
    const grade = state.settings.grade;
    const shown = ACTIVITIES.filter(
      (activity) => isOpen(activity.id, grade, state) || stats.games[activity.id]?.tasks,
    );
    const games = shown.map((activity) => {
      const game = stats.games[activity.id];
      const recent = game?.recent || [];
      let trend = null;
      if (recent.length >= 10) {
        const half = Math.floor(recent.length / 2);
        const before = recent.slice(0, half).reduce((a, b) => a + b, 0) / half;
        const after =
          recent.slice(half).reduce((a, b) => a + b, 0) / (recent.length - half);
        trend = after - before > 0.15 ? "up" : before - after > 0.15 ? "down" : "flat";
      }
      return {
        id: activity.id,
        title: activity.title,
        icon: activity.icon,
        together: Boolean(activity.together),
        level: state.levels[activity.id],
        maxLevel: maxLevel(activity.id),
        grade: levelGrade(activity.id, state.levels[activity.id]),
        gradeShort: gradeShort(levelGrade(activity.id, state.levels[activity.id])),
        levelLabel: LEVELS[activity.id][state.levels[activity.id]].label,
        tasks: game?.tasks || 0,
        recentRate: recent.length >= 3 ? rate(recent.reduce((a, b) => a + b, 0), recent.length) : null,
        trend,
        history: (game?.levels || []).map(([, level]) => level),
        minutes: Math.round((game?.ms || 0) / 60000),
        last: game?.last || state.lastPlayed[activity.id] || 0,
      };
    });
    const areas = AREAS.map((area) => {
      const members = games.filter((game) => area.games.includes(game.id));
      if (!members.length) return null;
      const recent = members.flatMap((game) => stats.games[game.id]?.recent || []);
      return {
        id: area.id,
        title: area.title,
        tasks: members.reduce((total, game) => total + game.tasks, 0),
        rate: recent.length >= 5 ? rate(recent.reduce((a, b) => a + b, 0), recent.length) : null,
        progress:
          members.reduce(
            (total, game) =>
              total + (game.maxLevel ? Math.min(1, game.level / game.maxLevel) : 1),
            0,
          ) / members.length,
      };
    }).filter(Boolean);
    const letters = (kind) => {
      const entries = Object.entries(stats[kind]).map(([letter, entry]) => ({
        letter,
        seen: entry.seen,
        rate: rate(entry.ok, entry.seen),
      }));
      return {
        strong: entries
          .filter((x) => x.seen >= 3 && x.rate >= 0.85)
          .sort((a, b) => b.rate - a.rate || b.seen - a.seen || a.letter.localeCompare(b.letter)),
        weak: entries
          .filter((x) => x.seen >= 2 && x.rate < 0.6)
          .sort((a, b) => a.rate - b.rate || b.seen - a.seen || a.letter.localeCompare(b.letter)),
      };
    };
    const pairs = {};
    for (const [asked, entry] of Object.entries(stats.sounds))
      for (const [chosen, n] of Object.entries(entry.wrong || {})) {
        const key = [asked, chosen].sort().join("");
        pairs[key] = (pairs[key] || 0) + n;
      }
    const confusions = Object.entries(pairs)
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([key, n]) => ({ a: key[0], b: key[1], count: n }));
    const sounds = { ...letters("sounds"), confusions };
    const abc = letters("abc");
    const merk = Object.entries(MERK_GROUPS)
      .filter(([group]) => stats.merk[group]?.seen)
      .map(([group, title]) => ({
        group,
        title,
        seen: stats.merk[group].seen,
        rate: rate(stats.merk[group].ok, stats.merk[group].seen),
      }));

    const strengths = [];
    const focus = [];
    const tips = [];
    for (const area of areas) {
      if (area.rate == null) continue;
      if (area.rate >= 0.8)
        strengths.push(`${area.title}: ${Math.round(area.rate * 100)} % beim ersten Versuch richtig.`);
      else if (area.rate < 0.6) {
        focus.push(`${area.title}: nur ${Math.round(area.rate * 100)} % beim ersten Versuch richtig.`);
        tips.push(AREA_TIPS[area.id]);
      }
    }
    for (const game of games) {
      if (game.trend === "up") strengths.push(`${game.title}: wird gerade deutlich sicherer.`);
      if (game.trend === "down") focus.push(`${game.title}: zuletzt mehr Fehler als vorher.`);
    }
    // How far the child is: tasks per grade of the level played, and which
    // games are already beyond the chosen grade.
    const gradeLevels = GRADES.map((x) => {
      const entry = stats.grades[x.id];
      return {
        id: x.id,
        title: x.title,
        tasks: entry?.tasks || 0,
        rate: entry ? rate(entry.ok, entry.tasks) : null,
        games: games.filter((game) => game.grade === x.id).map((game) => game.title),
      };
    }).filter((x) => x.tasks || x.games.length);
    if (grade)
      for (const level of gradeLevels) {
        const ahead = games.filter((game) => game.grade === level.id && game.tasks);
        if (level.id > grade && ahead.length)
          strengths.push(
            `Schon Aufgaben der ${level.title}: ${ahead.map((game) => game.title).join(", ")}.`,
          );
      }
    if (sounds.strong.length)
      strengths.push(`Sichere Laute: ${sounds.strong.slice(0, 8).map((x) => x.letter).join(", ")}.`);
    if (sounds.weak.length) {
      focus.push(`Laute zum Üben: ${sounds.weak.slice(0, 6).map((x) => x.letter).join(", ")}.`);
      tips.push(
        `Übt die Laute ${sounds.weak.slice(0, 4).map((x) => `„${LAUTE[x.letter].say.split(" ")[0]}“ wie ${LAUTE[x.letter].example}`).join(", ")} – lang gedehnt und mit Anlaut-Wörtern.`,
      );
    }
    for (const pair of confusions) {
      focus.push(`Verwechselt ${pair.a} und ${pair.b} (${pair.count}×).`);
      tips.push(
        CONFUSION_TIPS[pair.a + pair.b] ||
          `${pair.a} und ${pair.b} werden noch verwechselt: beide Laute nebeneinander sprechen und vergleichen.`,
      );
    }
    if (abc.weak.length)
      focus.push(`Im ABC noch unsicher: ${abc.weak.slice(0, 6).map((x) => x.letter).join(", ")}.`);
    const merkWeak = merk.filter((x) => x.seen >= 2 && x.rate < 0.6);
    const merkStrong = merk.filter((x) => x.seen >= 3 && x.rate >= 0.85);
    if (merkStrong.length)
      strengths.push(`Merkwörter mit ${merkStrong.map((x) => x.title).join(", ")} sitzen.`);
    if (merkWeak.length) {
      focus.push(`Merkwörter mit ${merkWeak.map((x) => x.title).join(", ")} noch unsicher.`);
      for (const weak of merkWeak)
        tips.push(
          Object.values(MERK_RULES).find((rule) => rule.group === weak.group).text,
        );
    }
    const mathTasks = games
      .filter((game) => MATH_GAMES.includes(game.id))
      .reduce((total, game) => total + game.tasks, 0);
    const math = { tasks: mathTasks, swaps: stats.math?.swaps || 0 };
    if (math.swaps >= 2) {
      focus.push(`Zahlendreher: ${math.swaps}× Zehner und Einer vertauscht (z. B. 74 statt 47).`);
      tips.push(SWAP_TIP);
    }
    const stale = games.filter(
      (game) => !game.together && game.tasks > 0 && now - game.last > 7 * dayMs,
    );
    if (stale.length)
      tips.push(`Länger nicht gespielt: ${stale.map((game) => game.title).join(", ")}. Ab und zu wiederholen festigt das Gelernte.`);
    const unplayed = games.filter((game) => !game.together && game.tasks === 0);
    if (totalTasks >= 5 && unplayed.length)
      tips.push(`Noch nicht ausprobiert: ${unplayed.map((game) => game.title).join(", ")}.`);
    return {
      enoughData: totalTasks >= 5,
      grade: GRADES.find((x) => x.id === grade)?.title || null,
      gradeLevels,
      kpis,
      activity,
      games,
      areas,
      sounds,
      abc,
      merk,
      math,
      strengths,
      focus,
      tips: [...new Set(tips)],
    };
  }

  /* Momo, the garden pet. Needs fade slowly, but Momo never gets ill or leaves. */
  function petAt(pet, now) {
    if (!pet.updatedAt || now <= pet.updatedAt) return { ...pet, updatedAt: now };
    const hours = (now - pet.updatedAt) / 3600000;
    return {
      full: Math.max(0, pet.full - hours * PET_DECAY.full),
      joy: Math.max(0, pet.joy - hours * PET_DECAY.joy),
      updatedAt: now,
    };
  }
  function petMood(pet) {
    if (pet.full < 30) return "hungry";
    if (pet.joy < 30) return "sad";
    if (pet.full >= 70 && pet.joy >= 70) return "happy";
    return "ok";
  }
  // The food Momo wishes for right now (null once the wish came true).
  function petWish(state, now) {
    const window = Math.floor(now / WISH_WINDOW);
    if (state.wishDone === window + 1) return null;
    const crops = availableCrops(state.totalStars);
    return crops[(window * 7 + 3) % crops.length];
  }
  // "eaten", "wish" (it was the wished food: extra joy), "full" or "none".
  function feedPet(state, cropId, now) {
    const crop = FOODS.find((item) => item.id === cropId);
    if (!crop || !(state.food[cropId] > 0)) return "none";
    const pet = petAt(state.pet, now);
    if (pet.full >= 95) {
      state.pet = pet;
      return "full";
    }
    const wished = petWish(state, now)?.id === cropId;
    state.food[cropId]--;
    if (!state.food[cropId]) delete state.food[cropId];
    state.pet = {
      ...pet,
      full: Math.min(100, pet.full + crop.full),
      joy: Math.min(100, pet.joy + crop.joy + (wished ? WISH_BONUS : 0)),
    };
    if (wished) state.wishDone = Math.floor(now / WISH_WINDOW) + 1;
    return wished ? "wish" : "eaten";
  }
  // Playing ball (needs the ball from the treasure chest).
  function playPet(state, now) {
    if (!state.wardrobe.owned.includes("ball")) return "no";
    const pet = petAt(state.pet, now);
    state.pet = {
      ...pet,
      joy: pet.joy >= PET_PLAY_LIMIT ? pet.joy : Math.min(PET_PLAY_LIMIT, pet.joy + 6),
    };
    // Every ball game counts: Momo learns tricks from them.
    state.play.balls = Math.min(99999, state.play.balls + 1);
    return "played";
  }
  // Buying from the treasure chest: "bought", "owned" or "stars" (too few).
  function buyItem(state, id) {
    const item = WARDROBE.find((x) => x.id === id);
    if (!item) return "none";
    if (state.wardrobe.owned.includes(id)) return "owned";
    if (state.stars < item.cost) return "stars";
    state.stars -= item.cost;
    state.wardrobe.owned.push(id);
    if (item.slot !== "toy") wearItem(state, id);
    return "bought";
  }
  // Puts a thing on (replacing the one in the same slot) or takes it off.
  function wearItem(state, id) {
    const item = WARDROBE.find((x) => x.id === id);
    if (!item || item.slot === "toy" || !state.wardrobe.owned.includes(id)) return "none";
    if (state.wardrobe.worn.includes(id)) {
      state.wardrobe.worn = state.wardrobe.worn.filter((x) => x !== id);
      return "off";
    }
    state.wardrobe.worn = [
      ...state.wardrobe.worn.filter((x) => WARDROBE.find((w) => w.id === x).slot !== item.slot),
      id,
    ];
    return "worn";
  }
  function cuddlePet(state, now) {
    const pet = petAt(state.pet, now);
    state.pet = {
      ...pet,
      joy: pet.joy >= PET_PETTING_LIMIT ? pet.joy : Math.min(PET_PETTING_LIMIT, pet.joy + 4),
    };
  }
  function cheerPet(state, now, amount = 10) {
    const pet = petAt(state.pet, now);
    state.pet = { ...pet, joy: Math.min(100, pet.joy + amount) };
  }

  /* Garden beds: plant → water → sprout → water → ripe → harvest. */
  function bedCount(totalStars) {
    return BEDS.filter((at) => totalStars >= at).length;
  }
  function availableCrops(totalStars) {
    return CROPS.filter((crop) => totalStars >= crop.unlock);
  }
  function plotAt(plot, now) {
    if (!plot.crop || plot.phase !== "growing") return plot;
    const crop = CROPS.find((item) => item.id === plot.crop);
    if (now - plot.since < crop.grow / 2) return plot;
    if (plot.step === 0)
      return { ...plot, step: 1, phase: "dry", since: plot.since + crop.grow / 2 };
    return { ...plot, phase: "ripe", since: plot.since + crop.grow / 2 };
  }
  function plotProgress(plot, now) {
    if (!plot.crop) return 0;
    const current = plotAt(plot, now);
    if (current.phase === "ripe") return 1;
    const crop = CROPS.find((item) => item.id === current.crop);
    const within =
      current.phase === "growing"
        ? Math.min(1, (now - current.since) / (crop.grow / 2))
        : 0;
    return (current.step + within) / 2;
  }
  function plant(state, index, cropId, now) {
    const crop = availableCrops(state.totalStars).find((x) => x.id === cropId);
    if (!crop || index >= bedCount(state.totalStars)) return "locked";
    if (state.plots[index].crop) return "busy";
    if (state.stars < crop.cost) return "stars";
    state.stars -= crop.cost;
    state.plots[index] = { crop: crop.id, step: 0, phase: "dry", since: now };
    return "planted";
  }
  function water(state, index, now) {
    const plot = plotAt(state.plots[index], now);
    if (!plot.crop || plot.phase !== "dry") {
      state.plots[index] = plot;
      return "no";
    }
    state.plots[index] = { ...plot, phase: "growing", since: now };
    return "watered";
  }
  function harvest(state, index, now) {
    const plot = plotAt(state.plots[index], now);
    if (plot.phase !== "ripe") {
      state.plots[index] = plot;
      return null;
    }
    const crop = CROPS.find((item) => item.id === plot.crop);
    state.food[crop.id] = (state.food[crop.id] || 0) + crop.yield;
    state.plots[index] = { crop: null };
    return crop;
  }

  /*
   * Garden discoveries: new things in the garden, one step at a time. A step
   * opens at most once per calendar day, and only when the child has earned
   * DISCOVER_DAILY stars that day (first-try tasks) and enough stars in total.
   * Nothing is lost by a pause; there are no streaks.
   */
  const DISCOVER_DAILY = 6;
  const DISCOVERIES = [
    { id: "album", at: 10, icon: "📒", name: "Momos Sammelalbum", note: "Tiere besuchen den Garten. Tippe sie an!" },
    { id: "weather", at: 25, icon: "🌦️", name: "Wetter und Jahreszeiten", note: "Regen gießt die Beete. Schnecken und Frösche mögen Regen." },
    { id: "hide", at: 40, icon: "🌳", name: "Verstecken spielen", note: "Momo versteckt sich im Garten." },
    { id: "kitchen", at: 60, icon: "🍳", name: "Momos Küche", note: "Koche etwas Leckeres aus deiner Ernte." },
    { id: "visitors2", at: 80, icon: "🐦", name: "Neue Besucher", note: "Vögel und Bienen kommen vorbei." },
    { id: "shake", at: 100, icon: "🥤", name: "Ein neues Rezept", note: "Etwas mit Erdbeeren …" },
    { id: "catch", at: 125, icon: "🥕", name: "Möhren pflücken", note: "Schnell! Die Möhren schauen aus der Erde." },
    { id: "visitors3", at: 150, icon: "🦔", name: "Neue Besucher", note: "Ein Igel und eine Eule." },
    { id: "soup", at: 180, icon: "🍲", name: "Ein neues Rezept", note: "Etwas mit Kürbis …" },
    { id: "tricks", at: 210, icon: "🤸", name: "Kunststücke", note: "Spiel Ball mit Momo, dann lernt er Tricks." },
    { id: "visitors4", at: 240, icon: "🐿️", name: "Neue Besucher", note: "Ein Eichhörnchen und ein Fuchs." },
    { id: "cake", at: 270, icon: "🍰", name: "Ein neues Rezept", note: "Ein Kuchen …" },
    { id: "hide2", at: 300, icon: "🌲", name: "Verstecken im großen Garten", note: "Jetzt gibt es mehr Verstecke." },
    { id: "fruit", at: 340, icon: "🍨", name: "Zwei neue Rezepte", note: "Etwas mit Äpfeln …" },
    { id: "visitors5", at: 380, icon: "✨", name: "Seltene Besucher", note: "Glühwürmchen und Momos Freundin Lotte." },
    { id: "pie", at: 420, icon: "🥧", name: "Das letzte Rezept", note: "Kürbis und Apfel …" },
  ];
  /*
   * What Momo says aloud in the garden: only how things work, never what just
   * happened. Each tip is said on TIP_TIMES visits at most (state.told counts
   * them); by then the child knows. garden.js says when (status(text, tip)).
   */
  const TIP_TIMES = 2;
  const GARDEN_TIPS = {
    plant: "Tippe auf ein Beet. Dann pflanzen wir etwas!",
    seeds: "Such dir Samen aus!",
    water: "Das Beet hat Durst. Tippe drauf!",
    wait: "Jetzt muss es wachsen. Spiel doch solange eine Runde!",
    ripe: "Da ist etwas reif! Tippe drauf.",
    harvest: "Geerntet! Das Futter liegt jetzt in der Küche.",
    stars: "Wir brauchen mehr Sterne. Spiel eine Runde!",
    hungry: "Ich hab Hunger! In der Küche ist Futter.",
    kitchen: "Was bekomme ich? Tippe drauf!",
    empty: "Noch kein Futter. Pflanze etwas an!",
    drag: "Zieh das Futter bis zu mir!",
    full: "Ich bin pappsatt! Heb das Futter für später auf.",
    cook: "Tippe zwei oder drei Sachen in den Topf!",
    stove: "Noch etwas dazu? Oder tippe auf Kochen!",
    recipe: "Neue Rezepte lerne ich, wenn du Sterne sammelst!",
    chest: "Was ziehe ich an? Tippe drauf!",
    hide: "Wo bin ich? Tippe auf einen Baum!",
    catch: "Schnell! Tippe die Möhren an!",
    trick: "Spiel Ball mit mir! Dann lerne ich etwas Neues.",
    next: "Sammle Sterne! Dann kommt bald eine neue Überraschung.",
  };
  const tipOpen = (state, id) => Boolean(GARDEN_TIPS[id]) && (state.told[id] || 0) < TIP_TIMES;
  function markTold(state, id) {
    if (tipOpen(state, id)) state.told[id] = (state.told[id] || 0) + 1;
  }
  const discovered = (state, id) => DISCOVERIES.findIndex((x) => x.id === id) < state.discover.stage;
  // The next step and what is still missing for it (null when all are open).
  function discoverNext(state, now) {
    const next = DISCOVERIES[state.discover.stage];
    if (!next) return null;
    const today = dayKey(now);
    const todayStars = state.stats.days[today]?.ok || 0;
    return {
      ...next,
      total: Math.max(0, next.at - state.totalStars),
      today: Math.max(0, DISCOVER_DAILY - todayStars),
      tomorrow: state.discover.day === today,
    };
  }
  // Opens the next step when it is due; returns it, else null.
  function discoverStep(state, now) {
    const next = discoverNext(state, now);
    if (!next || next.total || next.today || next.tomorrow) return null;
    state.discover = { stage: state.discover.stage + 1, day: dayKey(now) };
    return DISCOVERIES[state.discover.stage - 1];
  }

  /* Seasons, weather and time of day follow the real date and clock. */
  function seasonAt(now) {
    const month = new Date(now).getMonth();
    return month < 2 || month === 11 ? "winter" : month < 5 ? "spring" : month < 8 ? "summer" : "autumn";
  }
  const WEATHER_WINDOW = 3 * 3600000;
  // A small hash, so weather and visitors stay the same within their window.
  const mix = (n) => {
    let x = (n * 2654435761) >>> 0;
    x ^= x >>> 15;
    x = Math.imul(x, 2246822519) >>> 0;
    x ^= x >>> 13;
    return (x >>> 0) / 4294967296;
  };
  function weatherAt(now) {
    const roll = mix(Math.floor(now / WEATHER_WINDOW) + 17);
    if (seasonAt(now) === "winter") return roll < 0.35 ? "snow" : roll < 0.65 ? "cloud" : "sun";
    return roll < 0.28 ? "rain" : roll < 0.5 ? "cloud" : "sun";
  }
  function daytimeAt(now) {
    const hour = new Date(now).getHours();
    return hour >= 20 || hour < 6 ? "night" : hour >= 18 ? "evening" : "day";
  }

  /*
   * Visitors for the album. Every visitor can always come; "likes" make it
   * much more likely (the hint in the album says when). The step that opens
   * them is "from".
   */
  const VISITORS = [
    { id: "ladybug", fly: true, icon: "🐞", name: "Marienkäfer", from: "album", hint: "Kommt gern bei Sonne.", likes: (c) => c.weather === "sun" },
    { id: "butterfly", fly: true, icon: "🦋", name: "Schmetterling", from: "album", hint: "Kommt gern im Frühling und Sommer.", likes: (c) => c.season === "spring" || c.season === "summer" },
    { id: "snail", icon: "🐌", name: "Schnecke", from: "weather", hint: "Kommt gern bei Regen oder zum Salat.", likes: (c) => c.weather === "rain" || c.crops.includes("salad") },
    { id: "frog", icon: "🐸", name: "Frosch", from: "weather", hint: "Kommt gern bei Regen.", likes: (c) => c.weather === "rain" },
    { id: "bird", fly: true, icon: "🐦", name: "Vogel", from: "visitors2", hint: "Mag Erdbeeren.", likes: (c) => c.crops.includes("strawberry") },
    { id: "bee", fly: true, icon: "🐝", name: "Biene", from: "visitors2", hint: "Kommt gern bei Sonne im Sommer.", likes: (c) => c.weather === "sun" && c.season !== "winter" },
    { id: "hedgehog", icon: "🦔", name: "Igel", from: "visitors3", hint: "Mag Kürbisse und den Herbst.", likes: (c) => c.crops.includes("pumpkin") || c.season === "autumn" },
    { id: "owl", fly: true, icon: "🦉", name: "Eule", from: "visitors3", hint: "Kommt am Abend und in der Nacht.", likes: (c) => c.daytime !== "day" },
    { id: "squirrel", icon: "🐿️", name: "Eichhörnchen", from: "visitors4", hint: "Mag Äpfel.", likes: (c) => c.crops.includes("apple") },
    { id: "fox", icon: "🦊", name: "Fuchs", from: "visitors4", hint: "Kommt am Abend.", likes: (c) => c.daytime === "evening" || c.season === "winter" },
    { id: "firefly", fly: true, icon: "✨", name: "Glühwürmchen", from: "visitors5", hint: "Leuchtet in Sommernächten.", likes: (c) => c.daytime !== "day" && c.season === "summer" },
    { id: "lotte", icon: "🐇", name: "Lotte, Momos Freundin", from: "visitors5", hint: "Kommt, wenn Momo richtig glücklich ist.", likes: (c) => c.happy },
  ];
  const VISIT_WINDOW = 10 * 60000;
  function gardenContext(state, now) {
    const pet = petAt(state.pet, now);
    return {
      season: seasonAt(now),
      weather: weatherAt(now),
      daytime: daytimeAt(now),
      crops: state.plots.slice(0, bedCount(state.totalStars)).map((plot) => plot.crop).filter(Boolean),
      happy: petMood(pet) === "happy",
    };
  }
  /*
   * The visitor in the garden right now (one per ten minutes, or none), with
   * its place. null after it was put into the album in this window.
   */
  function visitorAt(state, now) {
    if (!discovered(state, "album")) return null;
    const window = Math.floor(now / VISIT_WINDOW);
    if (state.visit === window + 1 || mix(window * 3 + 1) < 0.35) return null;
    const context = gardenContext(state, now);
    const open = VISITORS.filter((x) => discovered(state, x.from));
    // Liked visitors weigh 6, the others 1; new ones count double.
    const weights = open.map((x) => (x.likes(context) ? 6 : 1) * (state.album[x.id] ? 1 : 2));
    let roll = mix(window * 3 + 2) * weights.reduce((a, b) => a + b, 0);
    let visitor = open.at(-1);
    for (let i = 0; i < open.length; i++) {
      roll -= weights[i];
      if (roll < 0) {
        visitor = open[i];
        break;
      }
    }
    // Flying visitors in the air, the others on the meadow (Momo walks lower).
    const y = visitor.fly ? 18 + mix(window * 3 + 4) * 27 : 55 + mix(window * 3 + 4) * 11;
    return { ...visitor, x: 14 + mix(window * 3 + 3) * 70, y, window };
  }
  // Tapping the visitor puts it into the album: "new", "again" or "gone".
  function collectVisitor(state, now) {
    const visitor = visitorAt(state, now);
    if (!visitor) return "gone";
    state.visit = visitor.window + 1;
    const first = !state.album[visitor.id];
    state.album[visitor.id] = Math.min(999, (state.album[visitor.id] || 0) + 1);
    cheerPet(state, now, 3);
    return first ? "new" : "again";
  }
  // Rain waters every dry bed (only once the weather is discovered).
  function rainWaters(state, now) {
    if (!discovered(state, "weather") || weatherAt(now) !== "rain") return 0;
    let count = 0;
    for (let i = 0; i < bedCount(state.totalStars); i++)
      if (water(state, i, now) === "watered") count++;
    return count;
  }

  /*
   * Momo's kitchen: two or three foods make a dish. Dishes fill Momo more and
   * make him happier than raw food. A wrong mix gives everything back.
   */
  const RECIPES = [
    { id: "bowl", icon: "🥗", name: "Salat-Schüssel", one: "eine Salat-Schüssel", from: "kitchen", needs: ["salad", "carrot"], full: 30, joy: 12 },
    { id: "shake", icon: "🥤", name: "Erdbeer-Shake", one: "einen Erdbeer-Shake", from: "shake", needs: ["strawberry", "strawberry"], full: 14, joy: 26 },
    { id: "soup", icon: "🍲", name: "Kürbissuppe", one: "eine Kürbissuppe", from: "soup", needs: ["pumpkin", "carrot"], full: 45, joy: 12 },
    { id: "cake", icon: "🍰", name: "Möhrenkuchen", one: "einen Möhrenkuchen", from: "cake", needs: ["carrot", "carrot", "apple"], full: 35, joy: 28 },
    { id: "mash", icon: "🥣", name: "Apfelmus", one: "ein Apfelmus", from: "fruit", needs: ["apple", "apple"], full: 25, joy: 20 },
    { id: "fruitsalad", icon: "🍨", name: "Obstsalat", one: "einen Obstsalat", from: "fruit", needs: ["strawberry", "apple"], full: 20, joy: 26 },
    { id: "pie", icon: "🥧", name: "Kürbiskuchen", one: "einen Kürbiskuchen", from: "pie", needs: ["pumpkin", "apple", "carrot"], full: 50, joy: 30 },
  ];
  const sameFoods = (a, b) => [...a].sort().join() === [...b].sort().join();
  // Cooking the foods in the pot: { result: "dish", recipe, first },
  // { result: "locked" } (a recipe of a later step) or { result: "nothing" | "missing" }.
  function cook(state, foods) {
    if (!discovered(state, "kitchen") || foods.length < 2 || foods.length > 3) return { result: "nothing" };
    const counts = {};
    for (const id of foods) counts[id] = (counts[id] || 0) + 1;
    if (Object.entries(counts).some(([id, n]) => !CROPS.some((c) => c.id === id) || (state.food[id] || 0) < n))
      return { result: "missing" };
    const recipe = RECIPES.find((x) => sameFoods(x.needs, foods));
    if (!recipe) return { result: "nothing" };
    if (!discovered(state, recipe.from)) return { result: "locked" };
    for (const [id, n] of Object.entries(counts)) {
      state.food[id] -= n;
      if (!state.food[id]) delete state.food[id];
    }
    state.food[recipe.id] = Math.min(999, (state.food[recipe.id] || 0) + 1);
    const first = !state.recipes.includes(recipe.id);
    if (first) state.recipes.push(recipe.id);
    return { result: "dish", recipe, first };
  }
  // Anything Momo can eat: crops and dishes.
  const FOODS = [...CROPS, ...RECIPES];

  /*
   * What it takes to learn the next recipe, told when a mix gives nothing:
   * the stars still missing in total and the play days with DISCOVER_DAILY
   * stars each (one discovery per day, in order). null when all are known.
   */
  function recipeHint(state, now) {
    const index = DISCOVERIES.findIndex((x, i) => i >= state.discover.stage && RECIPES.some((r) => r.from === x.id));
    if (index < 0) return null;
    const stars = Math.max(0, DISCOVERIES[index].at - state.totalStars);
    const today = dayKey(now);
    const tomorrow = state.discover.day === today;
    const todayNeed = Math.max(0, DISCOVER_DAILY - (state.stats.days[today]?.ok || 0));
    const days = index - state.discover.stage + 1;
    const count = (n) => (n === 1 ? "1 Stern" : `${n} Sterne`);
    const then = "Dann lerne ich ein neues Rezept! ⭐";
    if (days === 1 && !tomorrow)
      return stars > DISCOVER_DAILY
        ? `Sammle noch ${count(stars)}. ${then}`
        : `Hol heute noch ${count(Math.max(1, stars, todayNeed))}. ${then}`;
    if (days === 1)
      return stars > DISCOVER_DAILY ? `Sammle noch ${count(stars)}. ${then}` : `Hol morgen ${count(DISCOVER_DAILY)}. ${then}`;
    const from = tomorrow ? "ab morgen " : "";
    // Many missing stars: the total matters most; few: the days do.
    return stars > days * DISCOVER_DAILY
      ? `Sammle noch ${count(stars)}, ${from}an ${days} Tagen. ${then}`
      : `Hol ${from}an ${days} Tagen je ${count(DISCOVER_DAILY)}. ${then}`;
  }

  /* Playing with Momo: hide and seek, picking carrots, tricks. */
  const HIDE_SPOTS = [
    { x: 14, y: 70, icon: "🌳" }, { x: 86, y: 68, icon: "🌳" }, { x: 50, y: 64, icon: "🌲" },
    { x: 30, y: 84, icon: "🌲" }, { x: 70, y: 86, icon: "🌳" },
  ];
  const hideSpots = (state) => HIDE_SPOTS.slice(0, discovered(state, "hide2") ? 5 : 3);
  // Found Momo: joy, counted for the album page.
  function foundMomo(state, now) {
    state.play.found = Math.min(99999, state.play.found + 1);
    cheerPet(state, now, 6);
  }
  const CATCH_SECONDS = 20;
  // A round of picking carrots: the best round is kept.
  function pickedCarrots(state, count, now) {
    const n = Math.max(0, Math.min(99, Math.floor(count)));
    const best = n > state.play.best;
    state.play.best = Math.max(state.play.best, n);
    cheerPet(state, now, Math.min(15, 3 + Math.floor(n / 2)));
    return best;
  }
  // Tricks Momo learns by playing ball (counted in playPet).
  const TRICKS = [
    { id: "roll", icon: "🤸", name: "Purzelbaum", balls: 3 },
    { id: "wave", icon: "👋", name: "Winken", balls: 8 },
    { id: "jump", icon: "🦘", name: "Hochsprung", balls: 15 },
    { id: "dance", icon: "💃", name: "Tanzen", balls: 25 },
  ];
  const learnedTricks = (state) => (discovered(state, "tricks") ? TRICKS.filter((x) => state.play.balls >= x.balls) : []);

  function newlyUnlocked(before, after) {
    return UNLOCKS.filter((item) => item.at > before && item.at <= after);
  }
  function nextUnlock(totalStars) {
    return UNLOCKS.find((item) => item.at > totalStars) || null;
  }
  /*
   * Choosing a grade (first start or adults) sets the entry point: games
   * below the grade's first level move up to it. Levels are never lowered,
   * so progress beyond the grade is kept.
   */
  function setGrade(state, grade) {
    if (!availableGrades().some((x) => x.id === grade)) return false;
    state.settings.grade = grade;
    for (const activity of ACTIVITIES)
      if (inGrade(activity.id, grade))
        state.levels[activity.id] = Math.max(
          gradeStart(activity.id, grade),
          state.levels[activity.id],
        );
    return true;
  }
  /*
   * The game behind the big "Spielen" button: a different one each time,
   * drawn at random but weighted towards games that were hardly played and
   * games where recent tasks needed help. Never the game played last; games
   * of its category (and, a little, its subject) and the games just before it
   * count less, so topics take turns. The game opens on its current level.
   */
  function recommendedGame(state, now = Date.now(), random = Math.random) {
    const solo = ACTIVITIES.filter(
      (x) => !x.together && isOpen(x.id, state.settings.grade, state),
    );
    const pool = solo.length ? solo : ACTIVITIES;
    const played = Object.keys(state.lastPlayed).sort(
      (a, b) => state.lastPlayed[b] - state.lastPlayed[a],
    );
    const last = played[0];
    const candidates = pool.length > 1 ? pool.filter((x) => x.id !== last) : pool;
    const weight = (id) => {
      const game = state.stats?.games?.[id];
      const recent = game?.recent || [];
      // Hardly played: up to 3, fading with the number of tasks.
      const fresh = 3 / (1 + (game?.tasks || 0) / 8);
      // Learning need: the share of recent tasks that needed help, up to 3.
      const need =
        recent.length >= 3 ? 3 * (1 - recent.reduce((a, b) => a + b, 0) / recent.length) : 1;
      // Not played for a while: up to 1 after a day.
      const since = state.lastPlayed[id]
        ? Math.min(1, Math.max(0, now - state.lastPlayed[id]) / 86400000)
        : 1;
      let value = 0.3 + fresh + need + since;
      if (last && categoryOf(id) === categoryOf(last)) value *= 0.3;
      else if (last && subjectOf(id) === subjectOf(last)) value *= 0.7;
      if (played.slice(1, 4).includes(id)) value *= 0.5;
      return value;
    };
    const weights = candidates.map((x) => weight(x.id));
    let roll = random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i];
      if (roll < 0) return candidates[i].id;
    }
    return candidates.at(-1).id;
  }

  return {
    ALPHABET,
    LAUTE,
    AMBIGUOUS_LAUTE,
    GRADES,
    PRESCHOOL,
    gradeShort,
    RHYME_WORDS,
    QUIZ,
    STORIES,
    ANIMAL_SIZES,
    ODD_GROUPS,
    ODD_NEAR,
    ODD_FEATURES,
    SHADOW_THINGS,
    SHADOW_SIMILAR,
    ACTIVITIES,
    SUBJECTS,
    CATEGORIES,
    MATH_GAMES,
    ENGLISH_GAMES,
    EN_WORDS,
    EN_SIMILAR,
    EN_COLOURS,
    EN_SHAPES,
    EN_NUMBERS,
    EN_ACTIONS,
    LEVELS,
    WORDS,
    BLEND_WORDS,
    MERK_WORDS,
    MERK_RULES,
    MERK_GROUPS,
    CONFUSABLE,
    CROPS,
    WARDROBE,
    DISCOVER_DAILY,
    DISCOVERIES,
    GARDEN_TIPS,
    TIP_TIMES,
    tipOpen,
    markTold,
    isDiscovered: discovered,
    discoverNext,
    discoverStep,
    seasonAt,
    weatherAt,
    daytimeAt,
    VISITORS,
    visitorAt,
    collectVisitor,
    rainWaters,
    RECIPES,
    FOODS,
    cook,
    recipeHint,
    hideSpots,
    foundMomo,
    CATCH_SECONDS,
    pickedCarrots,
    TRICKS,
    learnedTricks,
    WISH_WINDOW,
    BEDS,
    DECOR,
    UNLOCKS,
    ROUND_GOAL,
    ROUND_MAX_TASKS,
    shuffle,
    GRAPH_TOPICS,
    VENN_SETS,
    SYLLABLE_WORDS,
    EXTEND_WORDS,
    EXTEND_PHRASES,
    SPELL_WORDS,
    WORD_TYPES,
    NOUNS,
    NOUN_GROUPS,
    WORDTYPE_WORDS,
    WORDTYPE_SORT,
    WORDTYPE_SENTENCES,
    ABC_WORDS,
    CAPITAL_SENTENCES,
    FIX_PHRASES,
    ADJ_ITEMS,
    OPPOSITES,
    adjForm,
    parseFix,
    ENDING_WORDS,
    TENSE_VERBS,
    UNIT_PAIRS,
    categoryOf,
    inGrade,
    availableGrades,
    categoriesFor,
    subjectsFor,
    isOpen,
    openGames,
    isNew,
    markSeen,
    unlockedBy,
    levelGrade,
    gradeStart,
    setGrade,
    numberWord,
    formatNumber,
    PLACES,
    placesExplain,
    layStep,
    layValue,
    maxLevel,
    clampLevel,
    makeQuestion,
    progress,
    roundFinished,
    defaultState,
    sanitizeState,
    petAt,
    petMood,
    feedPet,
    petWish,
    playPet,
    buyItem,
    wearItem,
    cuddlePet,
    cheerPet,
    bedCount,
    availableCrops,
    plotAt,
    plotProgress,
    plant,
    water,
    harvest,
    newlyUnlocked,
    nextUnlock,
    recommendedGame,
    dayKey,
    recordTask,
    buildReport,
  };
});
