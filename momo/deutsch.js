/*
 * Views of the newer German games (rhymes, clapping, syllables, lengthening words, spelling
 * detective, word types, tenses, articles, singular and plural, ABC words,
 * capital letters, endings -el/-en/-er): task markup, stepped help and the revealed
 * answer, with the same interface as math.js. Rules and words come from
 * core.js; the flow stays in app.js.
 * The voice never gets a single letter: syllables have two letters or more,
 * endings are named only in the text or played as sounds, and spelling
 * choices (nn, ie, ß …) are only shown, never spoken.
 */
(function () {
  "use strict";
  const C = window.Wiese;
  const W = C.numberWord;
  const MODES = ["rhyme", "clap", "syllables", "extend", "spell", "wordtype", "tense", "article", "plural", "abcwords", "capital", "ending", "fixit", "adjective", "opposite"];
  const same = (text) => ({ text, speech: text });
  const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
  // Probes that prove a word type ("der Hund", "ich laufe", "sehr groß").
  const PROBES = {
    Nomen: "Nomen: Passt der, die oder das davor?",
    Verb: "Verb: Passt ich, du oder er davor?",
    Adjektiv: "Adjektiv: Passt sehr davor?",
    Pronomen: "Pronomen: Steht es für eine Person oder ein Ding?",
    Artikel: "Artikel: Steht es direkt vor einem Nomen?",
  };

  // The noun games: article (der, die, das; ein, eine; groups) and plural.
  const many = (icon) => `<span class="many-icons">${`<span>${icon}</span>`.repeat(3)}</span>`;
  // Hände for Hand: the letters that differ from the singular are marked.
  function markChange(singular, plural) {
    return [...plural]
      .map((letter, i) => (i >= singular.length || letter !== singular[i] ? `<mark class="word-change">${letter}</mark>` : letter))
      .join("");
  }
  function nounInstruction(q) {
    if (q.mode === "article")
      return same(
        {
          article: "Welcher Begleiter passt: der, die oder das?",
          pluralArticle: "Welcher Begleiter passt: der, die oder das?",
          indefinite: "Was passt: ein oder eine?",
          group: "Ist es eine Person, ein Tier, ein Ding oder eine Pflanze?",
        }[q.ask],
      );
    return same(
      {
        count: "Eins oder viele? Welches Wort passt zum Bild?",
        plural: "Wie heißt es, wenn es viele sind?",
        singular: "Wie heißt es, wenn es nur eins ist?",
        withArticle: "Wie heißt es mit Begleiter, wenn es viele sind?",
      }[q.ask],
    );
  }
  function nounMarkup(q, listen) {
    const help = '<p class="merk-tip" id="noun-help" hidden></p>';
    if (q.mode === "article") {
      const icon = q.plural ? many(q.icon) : q.icon;
      const picture = `<div class="word-picture${q.picture ? "" : " no-picture"}" id="word-picture" aria-hidden="true">${q.picture ? icon : "👂"}</div>`;
      const row =
        q.ask === "group"
          ? `<p class="noun-row"><span class="noun-word">${q.shown}</span></p>`
          : `<p class="noun-row">${gapMark}<span class="noun-word">${q.shown}</span></p>`;
      return `${picture}${listen("Wort anhören")}${row}${help}${buttons(q.choices, q.ask === "group" ? "merk-choice group-button" : "merk-choice", q.labels)}`;
    }
    if (q.ask === "count")
      return `<div class="word-picture" id="word-picture" aria-hidden="true">${q.many ? many(q.icon) : q.icon}</div><p class="noun-row">${gapMark}</p>${help}${buttons(q.choices, "merk-choice")}`;
    const one = q.article === "die" ? "eine" : "ein";
    const pictures = q.picture
      ? `<div class="plural-pictures" aria-hidden="true"><span class="word-picture">${q.icon}</span><span class="plural-arrow">→</span><span class="word-picture">${many(q.icon)}</span></div>`
      : "";
    const row =
      q.ask === "singular"
        ? `<p class="noun-row"><span>viele ${q.plural}</span><span class="plural-dash">–</span><span>${one}</span>${gapMark}</p>`
        : q.ask === "withArticle"
          ? `<p class="noun-row"><span>${q.article} ${q.word}</span><span class="plural-dash">–</span>${gapMark}</p>`
          : `<p class="noun-row"><span>${one} ${q.word}</span><span class="plural-dash">–</span><span>viele</span>${gapMark}</p>`;
    return `${pictures}${listen("Anhören")}${row}${help}${buttons(q.choices, "merk-choice")}`;
  }
  function nounReveal(q, root, value) {
    const target = root.querySelector("[data-reveal]");
    if (!target) return;
    target.classList.add("found");
    // Plurals show what changes: Hand – Hände.
    if (q.mode === "plural" && ["plural", "withArticle"].includes(q.ask)) {
      target.innerHTML = q.ask === "withArticle" ? `die ${markChange(q.word, q.plural)}` : markChange(q.word, q.plural);
      return;
    }
    target.textContent = value;
  }
  function nounTip(q, n, root) {
    const help = root.querySelector("#noun-help");
    const show = (text) => {
      help.textContent = text;
      help.hidden = false;
    };
    const w = q.word;
    if (q.mode === "article") {
      if (q.ask === "group") {
        if (n === 1) return same("Frag dich: Ist es ein Mensch? Lebt es? Wächst es aus der Erde?");
        const rules = Object.values(C.NOUN_GROUPS).map((x) => x.rule);
        show(rules.join(" "));
        return { text: "Schau dir die Regeln an.", speech: ["Schau dir die Regeln an.", ...rules] };
      }
      if (q.ask === "indefinite")
        return {
          text: `Bei die sagt man eine, bei der und das sagt man ein. Sag es laut: der, die oder das ${w}?`,
          speech: [`Bei die sagt man eine, bei der und das sagt man ein. Sag es laut: der, die oder das ${w}?`],
        };
      if (q.plural) return same("Es sind viele. Dann ist der Begleiter immer gleich.");
      if (n === 1)
        return {
          text: `Sprich es laut: der ${w}? die ${w}? das ${w}? Was klingt richtig?`,
          speech: ["Sprich es laut mit jedem Begleiter.", `der ${w}?`, `die ${w}?`, `das ${w}?`],
        };
      const one = q.article === "die" ? "eine" : "ein";
      show(`${one} ${w}`);
      return {
        text: `Denk an ein oder eine: ${one} ${w}. Bei eine heißt es die.`,
        speech: [`Denk an ein oder eine: ${one} ${w}. Bei eine heißt es die.`],
      };
    }
    if (n === 1) {
      const one = q.article === "die" ? "eine" : "ein";
      if (q.ask === "count") return same("Schau genau: Ist es eins, oder sind es viele?");
      if (q.ask === "singular") return same(`Sprich es laut: viele ${q.plural}, ${one} …?`);
      return same(`Sprich es laut: ${one} ${w}, zwei …?`);
    }
    // The remaining cards are read aloud; the voice never gets a single letter.
    const left = [...root.querySelectorAll("[data-answer]:not(:disabled)")].map((x) => x.dataset.answer);
    const changed = /[äöü]/i.test(q.plural) && !/[äöü]/i.test(q.word);
    return {
      text: `Hör dir die Wörter an. Welches klingt richtig?${changed ? " Achtung: Manchmal wird aus a, o, u ein ä, ö, ü." : ""}`,
      speech: ["Hör dir die Wörter an.", ...left.map((x) => `${x}?`), ...(changed ? ["Achtung: Manchmal ändert sich der Selbstlaut."] : [])],
    };
  }

  /*
   * ABC words: word cards tapped in ABC order into numbered slots. Capital
   * letters: the words of a lower-case sentence are tapped. Both are tapped
   * step by step; app.js checks each tap and calls reveal for a right one.
   */
  const abcLetter = (letter) => `<span class="abc-help-letter">${letter}</span>`;
  function markLetter(word, at) {
    return `${word.slice(0, at)}<mark class="abc-mark">${word[at]}</mark>${word.slice(at + 1)}`;
  }
  function abcWordsMarkup(q) {
    const icon = (word) => (q.picture ? `<span class="word-card-icon" aria-hidden="true">${q.icons[word]}</span>` : "");
    const slots = q.order
      .map((_, i) => `<div class="order-slot word-slot" aria-label="Platz ${i + 1}, noch leer"><span>${i + 1}</span></div>`)
      .join("");
    const cards = q.cards
      .map((word) => `<button class="letter-button word-card" data-answer="${word}" aria-label="${word}">${icon(word)}<span class="word-card-text">${word}</span></button>`)
      .join("");
    return `<div class="order-slots word-slots" aria-label="Deine Reihe">${slots}</div><div class="order-cards word-cards">${cards}</div><div class="abc-help" id="abc-help" hidden><span class="abc-help-label">ABC-Hilfe</span>${[...q.help].map(abcLetter).join("")}</div>`;
  }
  const CAPITAL_HELP = {
    N: "Nomen schreibt man groß. Probe: Passt der, die oder das davor?",
    E: "Namen von Menschen, Tieren und Orten schreibt man groß.",
    S: "Das erste Wort im Satz schreibt man groß.",
    T: "Mit das, dem, beim oder zum davor wird ein Verb zum Nomen. Auch Gefühle sind Nomen.",
  };
  const capitalRules = (q) =>
    ["N", ...(q.names ? ["E"] : []), ...(q.sentenceStart ? ["S"] : []), ...(q.tricky ? ["T"] : [])].map((x) => CAPITAL_HELP[x]);
  function capitalMarkup(q, listen) {
    const words = q.tokens
      .map((x, i) =>
        x.tappable
          ? `<button class="word-button" data-answer="${i}" aria-label="${x.shown}">${x.shown}</button>${x.punct}`
          : `<span class="word-given">${x.shown}</span>${x.punct}`,
      )
      .join(" ");
    return `${listen("Satz anhören")}<p class="capital-sentence">${words}</p><ul class="type-help" id="capital-help" hidden>${capitalRules(q).map((x) => `<li>${x}</li>`).join("")}</ul>`;
  }
  /*
   * Fehler-Detektiv: every word can be tapped; a found mistake is corrected
   * in place. The rules of the level come first, then they are shown, then
   * the next wrong word glows. The misspelled words are never spoken.
   */
  const FIX_RULES = {
    small: { text: "Nomen schreibt man groß: Passt der, die oder das davor?", speech: "Nomen schreibt man groß. Passt der, die oder das davor?" },
    big: { text: "Adjektive und Verben schreibt man klein.", speech: "Adjektive und Verben schreibt man klein." },
    end: {
      text: "d oder t, g oder k, b oder p? Verlängere das Wort, dann hörst du es.",
      speech: "Hörst du nicht genau, wie es sich schreibt? Verlängere das Wort, dann hörst du es.",
    },
  };
  /*
   * Gegenteile: one word and cards with pictures (the cards are named while
   * they light up), or a grid of words where two taps make a pair; every
   * pair found gets its own colour, as on the workbook page.
   */
  function oppositeMarkup(q, listen) {
    const card = (word) =>
      `<button class="picture-button opposite-card" data-answer="${word}" aria-label="${word}">${q.ask === "one" || q.picture ? `<span class="choice-icon" aria-hidden="true">${q.icons[word]}</span>` : ""}<span class="choice-caption">${word}</span></button>`;
    if (q.ask === "pairs")
      return `<div class="opposite-grid" id="opposite-grid">${q.choices.map(card).join("")}</div><p class="merk-tip" id="opposite-help" hidden></p>`;
    const picture = `<div class="word-picture" id="word-picture" aria-hidden="true">${q.icon}</div>`;
    return `${picture}${listen("Anhören")}<p class="type-single">${q.word}</p><div class="picture-choices opposite-choices labeled">${q.choices.map(card).join("")}</div>`;
  }
  // A pair found: both words get the colour of their pair and stay.
  function pairReveal(q, root, [a, b]) {
    const colour = root.querySelectorAll(".opposite-card.paired").length / 2;
    for (const word of [a, b]) {
      const card = root.querySelector(`[data-answer="${word}"]`);
      card.classList.remove("picked", "hint");
      card.classList.add("paired", `pair-${colour % 6}`);
      card.disabled = true;
    }
  }
  const partnerOf = (q, word) => q.pairs.find((x) => x.includes(word))?.find((x) => x !== word);
  function oppositeHint(q, n, picked, root) {
    const left = [...root.querySelectorAll("[data-answer]:not(:disabled)")].map((x) => x.dataset.answer);
    if (q.ask === "pairs") {
      const [a, b] = (picked || "").split("|");
      const named = b ? same(`${a} und ${b} sind keine Gegenteile.`) : null;
      let tip;
      if (n === 1) tip = same("Ein Gegenteil sagt genau das andere: laut – leise. Lies jedes Wort und frag dich: Was ist das Gegenteil?");
      else if (n === 2 && a) tip = same(`Was ist das Gegenteil von ${a}? Schau dir die Wörter noch einmal an.`);
      else {
        const word = left[0];
        for (const x of [word, partnerOf(q, word)]) root.querySelector(`[data-answer="${x}"]`)?.classList.add("hint");
        tip = same("Schau, welche zwei Wörter leuchten.");
      }
      return { text: [named?.text, tip.text].filter(Boolean).join(" "), speech: [named?.speech, tip.speech].filter(Boolean), replay: null };
    }
    const named = picked ? same(`${q.word} und ${picked} sind keine Gegenteile.`) : null;
    let tip;
    if (n === 1) tip = same(`Ein Gegenteil sagt genau das andere. Was ist das Gegenteil von ${q.word}?`);
    else {
      if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
      tip = {
        text: `Sag es dir vor: ${left.map((x) => `${q.word} – ${x}?`).join(" ")}`,
        speech: ["Hör zu:", ...left.map((x) => ({ de: `${q.word} – ${x}?`, highlight: `[data-answer="${x}"]` }))],
      };
    }
    return { text: [named?.text, tip.text].filter(Boolean).join(" "), speech: [named?.speech, tip.speech].flat().filter(Boolean), replay: null };
  }
  /*
   * Adjektive einsetzen: a wish-list card with the picture and "ein ___ Buch".
   * Wrong forms are only shown: the voice says the noun with its article and,
   * after solving, the right phrase.
   */
  function adjectiveMarkup(q, listen) {
    const given = q.ask === "ending" ? `<p class="adj-base">${q.base}</p>` : "";
    const wish = q.accusative ? '<span class="adj-wish">Ich wünsche mir</span>' : "";
    const article = q.article ? `<span>${q.article}</span>` : "";
    const picture = `<div class="word-picture" id="word-picture" aria-hidden="true">${q.gender === "pl" ? many(q.icon) : q.icon}</div>`;
    return `${picture}${listen("Anhören")}${given}<p class="noun-row adj-row">${wish}${article}${gapMark}<span>${q.noun}</span></p><div class="merk-tip adj-help" id="adj-help" hidden></div>${buttons(q.choices, "merk-choice adj-choice")}`;
  }
  function adjectiveHint(q, n, picked, root) {
    const named = picked ? same(`„${picked}“ passt nicht.`) : null;
    if (named) named.speech = "Das passt nicht.";
    let tip;
    // In "both" a wrong word needs the picture, a wrong ending the rule.
    const meaning = q.ask === "which" || (q.ask === "both" && picked && !picked.startsWith(C.adjForm(q.base, "")));
    if (meaning)
      tip =
        n === 1
          ? same(`Schau dir das Bild an. Wie ${q.gender === "pl" ? "sind" : "ist"} ${q.speech}?`)
          : same("Frag dich bei jeder Karte: Passt das zum Bild?");
    else if (n === 1) tip = same(`Sag es leise: der, die oder das ${q.noun}?`);
    else {
      const help = root.querySelector("#adj-help");
      help.innerHTML = (q.accusative
        ? ["der → einen leisen", "die → eine leise", "das → ein leises", "viele → leise"]
        : ["der → ein leiser", "die → eine leise", "das → ein leises", "viele → leise"]
      ).map((x) => `<span>${x}</span>`).join("");
      help.hidden = false;
      tip = same(q.rule);
    }
    if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].flat().filter(Boolean),
    };
  }
  function fixMarkup(q, listen) {
    const words = q.tokens
      .map((x, i) => `<button class="word-button" data-answer="${i}" aria-label="${x.shown}">${x.shown}</button>`)
      .join(" ");
    const rules = q.levelKinds.map((kind) => `<li>${FIX_RULES[kind].text}</li>`).join("");
    return `${listen("Anhören")}<p class="capital-sentence">${words}</p><ul class="type-help" id="fix-help" hidden>${rules}</ul>`;
  }
  function fixHint(q, n, picked, root) {
    const word = picked == null ? null : q.tokens[Number(picked)]?.word;
    const named = word ? { text: `„${word}“ ist richtig geschrieben.`, speech: `${word} ist richtig geschrieben.` } : null;
    let tip;
    if (n === 1) {
      const rules = q.levelKinds.map((kind) => FIX_RULES[kind]);
      tip = { text: rules.map((x) => x.text).join(" "), speech: rules.map((x) => x.speech) };
    } else if (n === 2) {
      root.querySelector("#fix-help").hidden = false;
      tip = same("Schau dir die Regeln an. Prüfe jedes Wort.");
    } else {
      const left = q.answers.filter((x) => !root.querySelector(`[data-answer="${x}"]`)?.classList.contains("found"));
      root.querySelector(`[data-answer="${left[0]}"]`)?.classList.add("hint");
      tip = same("Schau, welches Wort leuchtet.");
    }
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].flat().filter(Boolean),
      replay: null,
    };
  }
  // A right tap: the word gets its capital (or is corrected), or the card moves into its slot.
  function tappedReveal(q, root, value) {
    if (q.mode === "capital" || q.mode === "fixit") {
      const button = root.querySelector(`[data-answer="${value}"]`);
      const word = q.tokens[Number(value)].word;
      button.textContent = word;
      button.setAttribute("aria-label", word);
      button.classList.remove("hint");
      button.classList.add("found");
      return;
    }
    const slot = root.querySelector(".word-slot:not(.filled)");
    slot.classList.add("filled");
    slot.innerHTML = `${q.picture ? `<span class="word-card-icon" aria-hidden="true">${q.icons[value]}</span>` : ""}<span>${value}</span>`;
    slot.setAttribute("aria-label", `Platz ${q.order.indexOf(value) + 1}: ${value}`);
  }
  /*
   * Help in steps: the rule (capital letters) or where to look (ABC words),
   * then the visible rules or the deciding letters with an ABC strip, and
   * from the third mistake the next right word lights up.
   */
  function tappedHint(q, n, picked, root) {
    const left = (values) => values.filter((x) => !root.querySelector(`[data-answer="${x}"]`)?.disabled);
    let named = null;
    let tip;
    if (q.mode === "capital") {
      const word = picked == null ? null : q.tokens[Number(picked)]?.word;
      if (word) named = same(`„${word}“ schreibt man klein.`);
      if (word) named.speech = `${word} schreibt man klein.`;
      if (n === 1) {
        const rules = capitalRules(q);
        tip = { text: rules.join(" "), speech: rules };
      } else if (n === 2) {
        root.querySelector("#capital-help").hidden = false;
        tip = same("Schau dir die Regeln an. Mach bei jedem Wort die Probe.");
      } else {
        root.querySelector(`[data-answer="${left(q.answers)[0]}"]`)?.classList.add("hint");
        tip = same("Schau, welches Wort leuchtet.");
      }
    } else {
      if (picked) named = same(`${picked} kommt noch nicht dran.`);
      if (n === 1)
        tip = same(
          q.shared
            ? "Schau auf den ersten Buchstaben. Ist er gleich, schau auf den nächsten."
            : "Schau auf den ersten Buchstaben. Welcher kommt im ABC zuerst?",
        );
      else if (n === 2) {
        // The letters that decide the order are marked, and the ABC strip shows.
        root.querySelectorAll(".word-card:not(:disabled) .word-card-text").forEach((element) => {
          const word = element.closest("[data-answer]").dataset.answer;
          element.innerHTML = markLetter(word, q.marks[word]);
        });
        root.querySelector("#abc-help").hidden = false;
        tip = same("Schau auf die markierten Buchstaben. Das ABC hilft dir.");
      } else {
        root.querySelector(`[data-answer="${left(q.order)[0]}"]`)?.classList.add("hint");
        tip = same("Schau, welche Karte leuchtet.");
      }
    }
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].flat().filter(Boolean),
      // The sentence is not read again after every mistake.
      replay: null,
    };
  }

  /*
   * el, en oder er? The endings and the misspelled words are only shown,
   * never spoken (the voice would read "el" as a letter name).
   */
  function endingMarkup(q, listen, picture) {
    const word = q.ask === "ending" ? `<div class="merk-word" aria-label="Wort mit Lücke">${q.stem}${gapMark}</div>` : "";
    return `${picture}${listen("Wort anhören")}${word}<div class="syllable-row" id="ending-help" hidden></div>${buttons(q.choices, "merk-choice")}`;
  }
  // First the rule, then Momo claps the word; the last syllable keeps its gap.
  function endingTip(q, n, root) {
    if (n === 1) return q.tip;
    const help = root.querySelector("#ending-help");
    const last = q.syllables.at(-1);
    help.innerHTML = [...q.syllables.slice(0, -1), `${last.slice(0, -2)}?`]
      .map((x) => `<span class="syllable arc">${x}</span>`)
      .join("");
    help.hidden = false;
    return { text: "Hör zu, wie Momo klatscht. Hör genau auf die letzte Silbe.", speech: ["Hör zu, wie Momo klatscht:", ...q.syllables] };
  }

  /*
   * Reime finden (preschool and grade 1): picture cards, nothing to read.
   * The pictures are named in the task speech; help pairs every remaining
   * picture with the word ("Maus, Haus?"), so the endings can be compared.
   */
  function rhymeMarkup(q, listen) {
    const picture =
      q.ask === "odd"
        ? ""
        : `<div class="word-picture${q.picture ? "" : " no-picture"}" id="word-picture" aria-hidden="true">${q.picture ? q.icon : "👂"}</div>`;
    const cards = q.choices
      .map(
        (word) =>
          `<button class="picture-button" data-answer="${word}" aria-label="${word}"><span class="choice-icon" aria-hidden="true">${q.icons[word]}</span><span class="choice-caption">${word}</span></button>`,
      )
      .join("");
    return `${picture}${listen(q.ask === "odd" ? "Wörter anhören" : "Anhören")}<div class="picture-choices rhyme-choices" id="rhyme-choices">${cards}</div>`;
  }
  function rhymeHint(q, n, picked, root) {
    const left = [...root.querySelectorAll("[data-answer]:not(:disabled)")].map((x) => x.dataset.answer);
    const light = (word, text) => ({ de: text, highlight: `[data-answer="${word}"]` });
    let named = null;
    if (picked && q.ask === "odd") {
      const partner = q.rhyming.find((x) => x !== picked);
      named = same(`${picked} und ${partner} reimen sich. Ein anderes Wort passt nicht dazu.`);
    } else if (picked) named = same(`${q.word} und ${picked}: Das reimt sich nicht.`);
    if (n === 1)
      return {
        text: [named?.text, "Hör genau auf das Ende der Wörter."].filter(Boolean).join(" "),
        speech: [named?.speech, "Hör genau auf das Ende der Wörter."].filter(Boolean),
      };
    // From the second mistake: captions for adults, every picture said with
    // the word (or slowly one after another) while it lights up.
    root.querySelector("#rhyme-choices")?.classList.add("labeled");
    if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
    const pairs =
      q.ask === "odd"
        ? left.map((word) => light(word, `${word}.`))
        : left.map((word) => light(word, `${q.word}, ${word}?`));
    return {
      text: [named?.text, "Hör zu, wie Momo die Wörter sagt. Welche klingen am Ende gleich?"].filter(Boolean).join(" "),
      speech: [named?.speech, "Hör zu:", ...pairs],
      replay: null,
    };
  }
  /*
   * Klatsch mit! (preschool): the cards show claps instead of digits. Help:
   * Momo claps the word syllable by syllable, then the arcs appear and light
   * up one by one while he says them.
   */
  const TIMES = { 1: "Einmal", 2: "Zweimal", 3: "Dreimal", 4: "Viermal", 5: "Fünfmal" };
  function clapMarkup(q, listen) {
    const picture = `<div class="word-picture${q.picture ? "" : " no-picture"}" id="word-picture" aria-hidden="true">${q.picture ? q.icon : "👂"}</div>`;
    const arcs = q.syllables.map((syllable, i) => `<span class="syllable arc" data-syllable="${i}">${syllable}</span>`).join("");
    const cards = q.choices
      .map(
        (count) =>
          `<button class="letter-button clap-card" data-answer="${count}" aria-label="${TIMES[count]} klatschen"><span class="claps" aria-hidden="true">${"<span>👏</span>".repeat(Number(count))}</span></button>`,
      )
      .join("");
    return `${picture}${listen("Wort anhören")}<div class="syllable-row" id="syllable-help" hidden>${arcs}</div><div class="answer-choices clap-choices">${cards}</div>`;
  }
  function clapHint(q, n, picked, root) {
    const named = picked ? { text: `${TIMES[picked]} klatschen passt nicht.`, speech: `${TIMES[picked]} klatschen passt nicht.` } : null;
    const claps = q.syllables.map((syllable, i) => ({ de: syllable, highlight: `[data-syllable="${i}"]` }));
    let tip;
    if (n === 1) tip = { text: "Klatsch mit Momo!", speech: ["Klatsch mit Momo:", ...q.syllables] };
    else {
      root.querySelector("#syllable-help").hidden = false;
      if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
      tip = { text: "Schau: Für jede Silbe ein Bogen.", speech: ["Schau, für jede Silbe ein Bogen:", ...claps] };
    }
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, ...tip.speech].filter(Boolean),
      replay: null,
    };
  }
  function instruction(q) {
    if (q.mode === "clap") return same("Hör gut zu und klatsch mit! Wie oft klatschst du bei dem Wort?");
    if (q.mode === "rhyme")
      return same(
        q.ask === "odd"
          ? "Hör gut zu! Zwei Wörter klingen am Ende gleich, sie reimen sich. Ein Wort passt nicht dazu."
          : "Hör gut zu! Wörter reimen sich, wenn sie am Ende gleich klingen. Wie Kanne und Tanne.",
      );
    if (q.mode === "ending")
      return q.ask === "ending"
        ? same("Hör gut zu: Wie endet das Wort?")
        : same("Hör gut zu: Welches Wort ist richtig geschrieben?");
    if (q.mode === "abcwords") return same("Tippe die Wörter in der ABC-Reihenfolge an.");
    if (q.mode === "opposite")
      return same(
        q.ask === "pairs"
          ? "Finde die Gegenteile! Tippe zwei Wörter an, die zusammengehören."
          : `Was ist das Gegenteil von ${q.word}?`,
      );
    if (q.mode === "adjective")
      return same(
        q.ask === "which"
          ? "Welches Adjektiv passt zum Bild?"
          : q.ask === "ending"
            ? `Wie heißt es richtig mit ${q.base}?`
            : "Welches Wort passt? Achte auch auf die Endung.",
      );
    if (q.mode === "fixit")
      return same(
        q.errors === 1
          ? "Hier ist ein Fehler versteckt. Tippe das falsche Wort an."
          : `Hier sind ${W(q.errors)} Fehler versteckt. Tippe die falschen Wörter an.`,
      );
    if (q.mode === "capital")
      return same(
        q.sentenceStart
          ? "Welche Wörter schreibt man groß? Tippe sie an. Denk auch an den Satzanfang!"
          : "Welche Wörter schreibt man groß? Tippe sie an.",
      );
    if (q.mode === "article" || q.mode === "plural") return nounInstruction(q);
    if (q.mode === "syllables")
      return same(
        q.ask === "count"
          ? "Hör gut zu: Wie viele Silben hat das Wort?"
          : "Hör gut zu: Welche Silbe fehlt?",
      );
    if (q.mode === "spell")
      return q.sentence
        ? { text: "Hör gut zu: das oder dass?", speech: "Hör gut zu. Welches Wort fehlt im Satz?" }
        : same("Hör gut zu: Was fehlt im Wort?");
    if (q.mode === "wordtype" && q.ask === "sort") return same("Nomen oder Adjektiv? Tippe für jedes Wort den richtigen Korb an.");
    if (q.mode === "wordtype")
      return same(q.sentence ? "Welche Wortart hat das markierte Wort?" : "Welche Wortart ist das Wort?");
    if (q.mode === "tense")
      return same(
        {
          past: "Es war gestern. Welches Wort passt?",
          part: "Es war gestern. Welches Wort passt in die Lücke?",
          aux: "Was passt: habe oder bin?",
          name: "Welche Zeitform ist das?",
        }[q.kind],
      );
    if (q.phrase) return same("Verlängere mit dem Nomen: Wie endet das Wort?");
    return same("Hör gut zu: Wie endet das Wort?");
  }

  /*
   * Sorting into baskets: the words wait in capitals, the first one is marked;
   * a right tap puts it into its basket in its real spelling (nouns with a
   * capital), as the workbook asks to write them down.
   */
  function sortMarkup(q) {
    const chips = q.shown
      .map((word, i) => `<span class="sort-chip${i ? "" : " current"}" data-chip="${i}">${word}</span>`)
      .join("");
    const baskets = q.choices
      .map(
        (type) =>
          `<button class="sort-basket" data-answer="${type}" aria-label="${type}, ${q.counts[type]} Wörter"><span class="basket-head"><strong>${type}</strong> <small>(${q.counts[type]})</small></span><span class="basket-words" data-basket="${type}"></span></button>`,
      )
      .join("");
    const help = `<ul class="type-help" id="type-help" hidden>${q.choices.map((x) => `<li>${PROBES[x]}</li>`).join("")}</ul>`;
    return `<div class="sort-chips" id="sort-chips" aria-live="polite">${chips}</div>${help}<div class="sort-baskets">${baskets}</div>`;
  }
  const currentChip = (root) => root.querySelector(".sort-chip.current");
  function sortReveal(q, root, value) {
    const chip = currentChip(root);
    const index = Number(chip.dataset.chip);
    chip.classList.remove("current");
    chip.classList.add("found");
    chip.textContent = q.words[index].word;
    root.querySelector(`[data-basket="${value}"]`).append(chip);
    root.querySelectorAll(".sort-basket.hint").forEach((x) => x.classList.remove("hint"));
    root.querySelector(`[data-chip="${index + 1}"]`)?.classList.add("current");
  }
  // Help for the word that waits: the probe with this word, then all probes,
  // then the right basket glows.
  function sortHint(q, n, picked, root) {
    const item = q.words[Number(currentChip(root).dataset.chip)];
    const shown = item.word.toUpperCase();
    const named = picked ? { text: `${shown} ist kein ${picked}.`, speech: `${item.word} ist kein ${picked}.` } : null;
    let tip;
    if (n === 1)
      tip = {
        text: `Mach die Probe: der, die oder das ${shown}? Oder sehr ${shown}?`,
        speech: ["Mach die Probe.", `der, die oder das ${item.word}?`, `Oder sehr ${item.word}?`],
      };
    else {
      root.querySelector("#type-help").hidden = false;
      if (n >= 3) root.querySelector(`.sort-basket[data-answer="${item.type}"]`).classList.add("hint");
      tip = { text: `Es heißt: ${item.probe}.`, speech: `Es heißt: ${item.probe}.` };
    }
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].flat().filter(Boolean),
    };
  }

  function buttons(choices, cls, labels = {}) {
    return `<div class="answer-choices">${choices.map((choice) => `<button class="letter-button ${cls}" data-answer="${choice}" aria-label="${labels[choice] || choice}">${labels[choice] || choice}</button>`).join("")}</div>`;
  }
  const gapMark = '<span class="merk-gap" data-reveal>?</span>';
  function markup(q, listen) {
    if (q.mode === "rhyme") return rhymeMarkup(q, listen);
    if (q.mode === "clap") return clapMarkup(q, listen);
    if (q.mode === "abcwords") return abcWordsMarkup(q);
    if (q.mode === "capital") return capitalMarkup(q, listen);
    if (q.mode === "fixit") return fixMarkup(q, listen);
    if (q.mode === "adjective") return adjectiveMarkup(q, listen);
    if (q.mode === "opposite") return oppositeMarkup(q, listen);
    if (q.mode === "article" || q.mode === "plural") return nounMarkup(q, listen);
    const picture = `<div class="word-picture${q.picture ? "" : " no-picture"}" id="word-picture" aria-hidden="true">${q.picture ? q.icon : "👂"}</div>`;
    if (q.mode === "ending") return endingMarkup(q, listen, picture);
    if (q.mode === "syllables") {
      if (q.ask === "count")
        return `${picture}${listen("Wort anhören")}<div class="syllable-row" id="syllable-help" hidden>${q.syllables.map((syllable) => `<span class="syllable arc">${syllable}</span>`).join("")}</div>${buttons(q.choices, "number-button")}`;
      const row = q.syllables
        .map((syllable, i) =>
          i === q.gap
            ? '<span class="syllable arc gap" data-reveal>?</span>'
            : `<span class="syllable arc">${syllable}</span>`,
        )
        .join("");
      return `${picture}${listen("Wort anhören")}<div class="syllable-row" aria-label="Wort mit Lücke">${row}</div>${buttons(q.choices, "syllable-button")}`;
    }
    if (q.mode === "spell") {
      const help = '<p class="merk-tip" id="spell-help" hidden></p>';
      if (q.sentence)
        return `${listen("Satz anhören")}<p class="spell-sentence" aria-label="Satz mit Lücke">${q.before}${gapMark}${q.after}</p>${help}${buttons(q.choices, "merk-choice")}`;
      return `${picture}${listen("Wort anhören")}<div class="merk-word" aria-label="Wort mit Lücke">${q.before}${gapMark}${q.after}</div>${help}${buttons(q.choices, "merk-choice")}`;
    }
    if (q.mode === "wordtype" && q.ask === "sort") return sortMarkup(q);
    if (q.mode === "wordtype") {
      const word = `<mark class="type-word">${q.shown}</mark>`;
      const help = `<ul class="type-help" id="type-help" hidden>${q.choices.map((x) => `<li>${PROBES[x]}</li>`).join("")}</ul>`;
      const task = q.sentence
        ? `${listen("Satz anhören")}<p class="type-sentence">${q.before}${word}${q.after}</p>`
        : `${q.picture ? `<div class="word-picture" id="word-picture" aria-hidden="true">${q.icon}</div>` : ""}${listen("Wort anhören")}<p class="type-single">${word}</p>`;
      return `${task}${help}${buttons(q.choices, "merk-choice type-button")}`;
    }
    if (q.mode === "tense") {
      const help = '<div class="merk-tip tense-help" id="tense-help" hidden></div>';
      if (q.kind === "name")
        return `${listen("Satz anhören")}<p class="tense-sentence">${q.sentence}</p>${help}${buttons(q.choices, "merk-choice tense-button", q.labels)}`;
      return `${listen("Sätze anhören")}<p class="tense-present">${q.present}</p><p class="tense-sentence">${q.before} ${gapMark}${q.after === "." ? "" : " "}${q.after}</p>${help}${buttons(q.choices, "merk-choice tense-button")}`;
    }
    const noun = q.phrase ? `<p class="extend-noun">${q.noun} <span aria-hidden="true">→</span></p>` : "";
    return `${picture}${listen("Wort anhören")}${noun}<div class="merk-word" aria-label="Wort mit Lücke">${q.stem}<span class="merk-gap" data-reveal>?</span></div><p class="merk-tip" id="extend-help" hidden></p>${buttons(q.choices, "merk-choice")}`;
  }

  function reveal(q, root, value) {
    // Rhymes: the words appear under the pictures after solving.
    if (q.mode === "rhyme") return root.querySelector("#rhyme-choices")?.classList.add("labeled");
    // Claps: the syllable arcs appear after solving.
    if (q.mode === "clap") {
      root.querySelector("#syllable-help").hidden = false;
      return;
    }
    if (q.mode === "abcwords" || q.mode === "capital" || q.mode === "fixit") return tappedReveal(q, root, value);
    if (q.mode === "opposite" && q.ask === "pairs") return pairReveal(q, root, value);
    if (q.mode === "article" || q.mode === "plural") return nounReveal(q, root, value);
    if (q.mode === "wordtype" && q.ask === "sort") return sortReveal(q, root, value);
    if (q.mode === "wordtype") {
      // Now the word shows in its real spelling (nouns with a capital).
      const word = root.querySelector(".type-word");
      word.textContent = q.word;
      word.classList.add("found");
      return;
    }
    const target = root.querySelector("[data-reveal]");
    if (!target) return;
    target.textContent = value;
    target.classList.add("found");
    // Lengthened with the noun: the whole phrase is shown.
    if (q.mode === "extend" && q.phrase) {
      const help = root.querySelector("#extend-help");
      help.textContent = q.said;
      help.hidden = false;
    }
  }

  function namedPick(q, picked) {
    if (picked == null) return null;
    if (q.mode === "extend")
      return { text: `${picked} passt nicht.`, speech: "Dieser Buchstabe passt nicht." };
    if (q.mode === "ending") return { text: `„${picked}“ passt nicht.`, speech: "Das passt nicht." };
    if (q.say?.[picked]) return { text: `${q.labels[picked]} passt nicht.`, speech: `${q.say[picked]} passt nicht.` };
    // Spelling choices are letters: shown, never spoken.
    if (q.mode === "spell") return { text: `${picked} passt nicht.`, speech: "Das passt nicht." };
    if (q.mode === "tense")
      return q.kind === "name"
        ? { text: `${q.labels[picked]} passt nicht.`, speech: `${q.say[picked]} passt nicht.` }
        : { text: `„${picked}“ passt nicht.`, speech: "Das passt hier nicht." };
    if (/^\d+$/.test(picked))
      return { text: `${picked} passt nicht.`, speech: `${capitalize(W(Number(picked)))} passt nicht.` };
    return same(`${picked} passt nicht.`);
  }
  /*
   * Help in steps: first a tip, then Momo speaks the word in syllables (or
   * the lengthened word), and for counting the syllable arcs appear.
   */
  function hint(q, n, picked, root) {
    if (q.mode === "rhyme") return rhymeHint(q, n, picked, root);
    if (q.mode === "clap") return clapHint(q, n, picked, root);
    if (q.mode === "abcwords" || q.mode === "capital") return tappedHint(q, n, picked, root);
    if (q.mode === "fixit") return fixHint(q, n, picked, root);
    if (q.mode === "adjective") return adjectiveHint(q, n, picked, root);
    if (q.mode === "opposite") return oppositeHint(q, n, picked, root);
    if (q.mode === "wordtype" && q.ask === "sort") return sortHint(q, n, picked, root);
    let tip;
    if (q.mode === "syllables") {
      if (n === 1)
        tip = same(
          q.ask === "count"
            ? "Sprich das Wort langsam und klatsche bei jeder Silbe."
            : "Sprich das Wort langsam in Silben.",
        );
      else if (n === 2 || q.ask !== "count")
        tip = { text: "Hör zu, wie Momo klatscht.", speech: ["Hör zu, wie Momo klatscht:", ...q.syllables] };
      else {
        root.querySelector("#syllable-help").hidden = false;
        tip = { text: "Schau: So teilt man das Wort in Silben.", speech: ["Schau:", ...q.syllables] };
      }
    } else if (q.mode === "spell") {
      // Two choices: one mistake leaves only the answer, so the rule comes at once.
      tip = q.tip;
      if (q.rule === "ae") {
        const help = root.querySelector("#spell-help");
        help.textContent = q.related ? `Verwandtes Wort: ${q.related}` : "Kein verwandtes Wort mit a oder au.";
        help.hidden = false;
        tip = q.related
          ? { text: `${q.tip.text} Denk an: ${q.related}.`, speech: `${q.tip.speech} Denk an ${q.related}.` }
          : { text: `${q.tip.text} Hier gibt es keins.`, speech: `${q.tip.speech} Hier gibt es keins.` };
      }
    } else if (q.mode === "wordtype") {
      const probes = q.choices.map((x) => PROBES[x]);
      if (n === 1) tip = { text: `Mach die Probe! ${probes.join(" ")}`, speech: ["Mach die Probe!", ...probes] };
      else {
        root.querySelector("#type-help").hidden = false;
        const extra = q.tricky
          ? " Achtung: Steht das, beim oder zum davor, wird auch ein Verb zum Nomen."
          : "";
        tip = { text: `Schau dir die Proben an.${extra}`, speech: [`Schau dir die Proben an.${extra}`] };
      }
    } else if (q.mode === "tense") {
      const help = root.querySelector("#tense-help");
      if (q.kind === "aux")
        tip = same(
          "Bewegt man sich von einem Ort zum anderen, sagt man meistens bin: Ich bin gelaufen. Sonst habe: Ich habe gespielt.",
        );
      else if (q.kind === "name") {
        if (n === 1) tip = same("Schau auf das Verb: Passiert es jetzt, ist es vorbei, oder kommt es noch?");
        else {
          help.innerHTML = q.forms.map((x) => `<span><strong>${x.label}:</strong> ${x.text}</span>`).join("");
          help.hidden = false;
          tip = { text: "Schau dir das Beispiel an.", speech: ["Schau dir das Beispiel an:", ...q.forms.map((x) => x.text)] };
        }
      } else if (n === 1)
        tip = same(
          q.kind === "past"
            ? `Wie sagt man es, wenn es gestern war? Sprich den Satz mit jeder Karte leise.${q.strong ? " Manche Verben ändern sich ganz: gehen – ging." : ""}`
            : "Sprich den Satz mit jeder Karte leise. Was klingt richtig?",
        );
      else {
        help.innerHTML = q.example.map((x) => `<span>${x}</span>`).join("");
        help.hidden = false;
        tip = { text: "Schau dir das Beispiel an.", speech: ["Zum Beispiel:", ...q.example] };
      }
    } else if (q.mode === "article" || q.mode === "plural") {
      tip = nounTip(q, n, root);
    } else if (q.mode === "ending") {
      tip = endingTip(q, n, root);
    } else {
      // Only two endings, so only one mistake is possible: Momo lengthens the
      // word right away and shows it with the same gap.
      const at = q.long.lastIndexOf(q.end);
      const gapped = `${q.long.slice(0, at)}?${q.long.slice(at + 1)}`;
      const help = root.querySelector("#extend-help");
      help.hidden = false;
      if (q.phrase) {
        const phrase = `${q.article} ${gapped} ${q.noun}`;
        help.textContent = phrase;
        tip = {
          text: `Sag es mit dem Nomen! Hör genau hin: ${phrase}`,
          speech: ["Sag es mit dem Nomen! Hör genau hin:", `${q.said}.`],
        };
      } else {
        help.textContent = `Verlängert: ${gapped}`;
        tip = {
          text: `Verlängere das Wort! Hör genau hin: ${gapped}`,
          speech: ["Verlängere das Wort! Hör genau hin:", `${q.long}.`],
        };
      }
    }
    const named = namedPick(q, picked);
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].flat().filter(Boolean),
    };
  }

  window.WieseDeutsch = { MODES, instruction, markup, reveal, hint };
})();
