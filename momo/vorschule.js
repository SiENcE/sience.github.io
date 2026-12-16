/*
 * Views of the newer preschool games: logic (pattern, odd one out, shadows),
 * knowledge (quiz, pictures in order) and first maths (digits, plus and minus
 * as little stories, the carton of ten eggs), with the same interface as
 * math.js. Rules and data come from core.js; the flow stays in app.js.
 * Preschool children cannot read: everything is a picture, a digit or speech.
 * Help comes in steps: a short tip, then Momo names or counts what lights up,
 * then the right card glows.
 */
(function () {
  "use strict";
  const C = window.Wiese;
  const W = C.numberWord;
  const MODES = ["digits", "addup", "tenbox", "pattern", "oddone", "shadow", "quiz", "story"];
  const same = (text) => ({ text, speech: text });
  const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  function instruction(q) {
    const { mode } = q;
    if (mode === "digits")
      return same(
        {
          hear: "Tippe auf die richtige Zahl.",
          quantity: "Wo sind genauso viele?",
          next: "Welche Zahl kommt danach?",
          gap: "Welche Zahl fehlt?",
          back: "Die Rakete startet! Wir zählen rückwärts. Welche Zahl fehlt?",
        }[q.ask],
      );
    if (mode === "addup") return same(q.withPictures ? "Schau auf das Bild und hör gut zu." : "Jetzt rechnest du nur mit Zahlen.");
    if (mode === "tenbox")
      return same(
        {
          pack: "In den Karton passen zehn Eier. Tippe sie hinein.",
          count: "In jedem vollen Karton sind zehn Eier.",
          find: "In jedem vollen Karton sind zehn Eier. Tippe auf das richtige Bild.",
        }[q.ask],
      );
    if (mode === "pattern") return same(q.gap === q.row.length - 1 ? "Was kommt dann?" : "Was fehlt in der Reihe?");
    if (mode === "oddone") return same("Was passt nicht dazu?");
    if (mode === "shadow")
      return same(q.ask === "picture" ? "Welches Bild passt zum Schatten?" : "Welcher Schatten passt zum Bild?");
    if (mode === "quiz") return same("Hör gut zu und tippe auf das richtige Bild.");
    return same(
      {
        size: "Tippe der Reihe nach. Fang mit dem Kleinsten an.",
        animals: "Tippe der Reihe nach: vom kleinsten Tier bis zum größten.",
        story: "Was kommt zuerst? Tippe die Bilder der Reihe nach an.",
      }[q.kind],
    );
  }

  /* ---------- Cards ---------- */
  // Picture cards; the words show only as help (for an adult reading along).
  function pictureCards(q, look = (word) => q.icons[word], label = (word) => word) {
    return `<div class="picture-choices" id="pre-choices">${q.choices
      .map(
        (word, i) =>
          `<button class="picture-button" data-answer="${word}" aria-label="${label(word, i)}"><span class="choice-icon" aria-hidden="true">${look(word)}</span><span class="choice-caption" aria-hidden="true">${word}</span></button>`,
      )
      .join("")}</div>`;
  }
  const dots = (n) => '<span class="pre-dot"></span>'.repeat(n);
  // Ten as a small full carton, then single dots: 13 = carton + 3.
  const amount = (n) => `${'<span class="mini-carton"></span>'.repeat(Math.floor(n / 10))}${dots(n % 10)}`;
  // Number cards: the digits, on the first levels (or as help) with the amount.
  function numberCards(q, withAmount = false) {
    return `<div class="answer-choices pre-cards${q.dots ? "" : " no-dots"}" id="pre-choices">${q.choices
      .map(
        (value) =>
          `<button class="letter-button number-button pre-number" data-answer="${value}" aria-label="${value}"><span class="pre-digit">${value}</span>${withAmount ? `<span class="pre-dots" aria-hidden="true">${amount(Number(value))}</span>` : ""}</button>`,
      )
      .join("")}</div>`;
  }
  const gapTile = '<span class="row-tile gap" data-reveal aria-label="Lücke">?</span>';

  /* ---------- Markup ---------- */
  function digitsMarkup(q, listen) {
    if (q.ask === "hear") return `${listen("Zahl anhören")}${numberCards(q, true)}`;
    if (q.ask === "quantity")
      return `<div class="big-digit">${q.number}</div><div class="pre-dots digit-dots" id="digit-dots" aria-hidden="true" hidden>${range(q.number).map((i) => `<span class="pre-dot" data-dot="${i}"></span>`).join("")}</div><div class="picture-choices" id="pre-choices">${q.choices
        .map(
          (value) =>
            `<button class="picture-button thing-card" data-answer="${value}" aria-label="${value} Dinge"><span class="thing-set" aria-hidden="true">${`<span>${q.icon}</span>`.repeat(Number(value))}</span></button>`,
        )
        .join("")}</div>`;
    const tiles = q.row.map((n, i) => (n === null ? gapTile : `<span class="row-tile" data-tile="${i}">${n}</span>`)).join("");
    return `<div class="tile-row numbers" style="--n:${q.row.length + (q.ask === "back" ? 1 : 0)}">${tiles}${q.ask === "back" ? '<span class="row-rocket" aria-hidden="true">🚀</span>' : ""}</div>${numberCards(q, true)}`;
  }
  function addupMarkup(q, listen) {
    const things = (from, count) =>
      range(count).map((i) => `<span class="sum-thing" data-dot="${from + i}">${q.icon}</span>`).join("");
    const gone = (count) => range(count).map(() => `<span class="sum-thing gone">${q.icon}</span>`).join("");
    const scene =
      q.op === "+"
        ? `<span class="sum-group sum-a" style="--cols:${Math.min(5, q.a)}">${things(0, q.a)}</span><span class="sum-group sum-b" style="--cols:${Math.min(5, q.b)}">${things(q.a, q.b)}</span>`
        : `<span class="sum-group sum-a" style="--cols:${Math.min(5, q.a)}">${things(0, q.number)}<span class="sum-b">${gone(q.b)}</span></span>`;
    const equation = q.equation
      ? `<div class="sum-equation" role="img" aria-label="Rechenaufgabe"><span>${q.a}</span><span>${q.op === "+" ? "+" : "−"}</span><span>${q.b}</span><span>=</span><span class="sum-gap" data-reveal>?</span></div>`
      : "";
    return `<div class="sum-scene" id="sum-scene" role="img" aria-label="Bild zur Aufgabe"${q.withPictures ? "" : " hidden"}>${scene}</div>${equation}${listen("Aufgabe anhören")}${numberCards(q, true)}`;
  }
  const egg = '<span class="egg"></span>';
  const fullCarton = (i = null) =>
    `<span class="carton full"${i === null ? "" : ` data-carton="${i}"`}>${egg.repeat(10)}</span>`;
  // After solving: each digit above the things it counts.
  function digitTiles(q) {
    return `<div class="ten-digits" id="ten-digits" hidden><span class="ten-digit"><strong>${q.tens}</strong><span class="mini-carton big"></span></span><span class="ten-digit"><strong>${q.ones}</strong>${egg}</span></div>`;
  }
  function tenboxMarkup(q, listen) {
    if (q.ask === "find")
      return `<div class="big-digit" id="ten-number">${q.number}</div>${digitTiles(q)}${listen("Aufgabe anhören")}<div class="picture-choices" id="pre-choices">${q.choices
        .map((value, i) => {
          const n = Number(value);
          return `<button class="picture-button egg-card" data-answer="${value}" aria-label="Bild ${i + 1}"><span class="egg-scene">${fullCarton().repeat(Math.floor(n / 10))}<span class="loose-eggs">${egg.repeat(n % 10)}</span></span></button>`;
        })
        .join("")}</div>`;
    if (q.ask === "pack")
      return `<div class="carton open" id="carton" role="img" aria-label="Eierkarton mit zehn Plätzen">${'<span class="egg empty"></span>'.repeat(10)}</div><div class="loose-eggs to-pack" id="loose-eggs" role="group" aria-label="Eier">${range(q.number)
        .map((i) => `<button class="egg-button" data-egg="${i}" aria-label="Ei ${i + 1}">${egg}</button>`)
        .join("")}</div>${digitTiles(q)}${listen("Anhören")}<div id="count-cards" hidden>${numberCards(q, true)}</div>`;
    return `<div class="egg-scene" role="img" aria-label="Eierkartons und einzelne Eier">${range(q.tens).map(fullCarton).join("")}${q.ones ? `<span class="loose-eggs">${range(q.ones).map((i) => `<span class="egg" data-loose="${i}"></span>`).join("")}</span>` : ""}</div>${digitTiles(q)}${listen("Anhören")}${numberCards(q, true)}`;
  }
  function storyMarkup(q) {
    const size = (word) => (q.kind === "size" ? ` style="--size:${(q.order.length === 3 ? [0.4, 0.7, 1] : [0.3, 0.52, 0.75, 1])[q.order.indexOf(word)]}"` : "");
    return `<div class="story-slots">${q.order.map((_, i) => `<span class="story-slot" data-slot="${i}" aria-label="Platz ${i + 1}, noch leer">${i + 1}</span>`).join('<span class="story-arrow" aria-hidden="true">➜</span>')}</div><div class="picture-choices" id="pre-choices">${q.cards
      .map(
        (word) =>
          `<button class="picture-button" data-answer="${word}" aria-label="${word}"><span class="choice-icon" aria-hidden="true"${size(word)}>${q.icons[word]}</span><span class="choice-caption" aria-hidden="true">${word}</span></button>`,
      )
      .join("")}</div>`;
  }
  function markup(q, listen) {
    switch (q.mode) {
      case "digits":
        return digitsMarkup(q, listen);
      case "addup":
        return addupMarkup(q, listen);
      case "tenbox":
        return tenboxMarkup(q, listen);
      case "pattern":
        return `<div class="tile-row pattern" style="--n:${q.row.length}">${q.row.map((icon, i) => (i === q.gap ? gapTile : `<span class="row-tile" data-tile="${i}" aria-label="${q.words[i]}">${icon}</span>`)).join("")}</div>${pictureCards(q)}`;
      case "shadow": {
        const shadow = q.ask === "shadow";
        return `<div class="shadow-target${shadow ? "" : " shadow"}" id="shadow-target" role="img" aria-label="${shadow ? q.answer : "Schatten"}">${q.icon}</div>${
          shadow ? pictureCards(q, (word) => `<span class="shadow">${q.icons[word]}</span>`, (_, i) => `Schatten ${i + 1}`) : pictureCards(q)
        }`;
      }
      case "quiz":
        return `<p class="quiz-question">${q.speech}</p>${listen("Frage anhören")}${pictureCards(q)}`;
      case "story":
        return storyMarkup(q);
      default:
        return pictureCards(q);
    }
  }

  /*
   * Zehner-Karton: the child taps eggs into the carton, Momo counts to ten.
   * Ten eggs fill it – one ten –, the rest stays single and the number cards
   * appear. app.js hands over speak().
   */
  function bind(q, root, speak) {
    if (q.mode !== "tenbox" || q.ask !== "pack") return;
    const carton = root.querySelector("#carton");
    const eggs = [...root.querySelectorAll("[data-egg]")];
    let count = 0;
    eggs.forEach((button) =>
      button.addEventListener("click", () => {
        if (count >= 10 || button.classList.contains("packed")) return;
        carton.children[count].classList.remove("empty");
        button.classList.add("packed");
        button.disabled = true;
        count++;
        if (count < 10) return speak(`${capitalize(W(count))}.`);
        carton.classList.replace("open", "full");
        // The single eggs move together, so they can be taken in at a glance.
        eggs.forEach((element) => {
          element.disabled = true;
          element.hidden = element.classList.contains("packed");
        });
        eggs.filter((element) => !element.hidden).forEach((element, i) => (element.dataset.loose = i));
        root.querySelector("#loose-eggs").classList.remove("to-pack");
        root.querySelector("#count-cards").hidden = false;
        speak(["Zehn!", "Der Karton ist voll.", q.speech]);
      }),
    );
  }

  /* ---------- After a right answer ---------- */
  function reveal(q, root, value) {
    const gap = root.querySelector("[data-reveal]");
    if (gap) {
      gap.textContent = q.mode === "pattern" ? q.icons[value] : value;
      gap.classList.add("found");
    }
    if (q.mode === "shadow") root.querySelectorAll(".shadow").forEach((element) => element.classList.add("lit"));
    if (q.mode === "tenbox") {
      root.querySelector("#ten-digits").hidden = false;
      const number = root.querySelector("#ten-number");
      if (number) number.hidden = true;
    }
    if (q.mode === "story") {
      const slot = root.querySelector(".story-slot:not(.filled)");
      const icon = root.querySelector(`[data-answer="${value}"] .choice-icon`);
      slot.innerHTML = `<span style="${icon.getAttribute("style") || ""}" aria-hidden="true">${q.icons[value]}</span>`;
      slot.classList.add("filled");
      slot.setAttribute("aria-label", `Platz ${Number(slot.dataset.slot) + 1}: ${value}`);
      root.querySelectorAll(".hint").forEach((element) => element.classList.remove("hint"));
    }
  }

  /* ---------- Stepped help ---------- */
  // Text and speech from parts; parts without text are only spoken.
  function say(shown, spoken = shown, replay) {
    const hint = { text: shown.filter(Boolean).join(" "), speech: spoken.filter(Boolean) };
    if (replay !== undefined) hint.replay = replay;
    return hint;
  }
  // The remaining cards by name, each lighting up.
  function named(root) {
    return [...root.querySelectorAll("#pre-choices [data-answer]:not(:disabled)")].map((button) => ({
      de: `${capitalize(button.dataset.answer)}.`,
      highlight: `[data-answer="${button.dataset.answer}"]`,
    }));
  }
  const counted = (numbers, highlight) =>
    numbers.map((n, i) => ({ de: capitalize(W(n)), highlight: highlight(i) }));
  const label = (root) => root.querySelector("#pre-choices").classList.add("labeled");

  function digitsHint(q, n, picked, root) {
    const name = picked && `Das ist die ${capitalize(W(Number(picked)))}.`;
    if (q.ask === "hear") {
      if (n === 1) return say([name, "Hör noch einmal."]);
      root.querySelector("#pre-choices").classList.remove("no-dots");
      return say([name, "Zähl die Punkte auf den Karten."]);
    }
    if (q.ask === "quantity") {
      const there = picked && `Das sind ${picked === "1" ? "nur eins" : W(Number(picked))}.`;
      const wanted = `Die Zahl heißt ${capitalize(W(q.number))}.`;
      if (n === 1) return say([there, wanted]);
      root.querySelector("#digit-dots").hidden = false;
      return say([wanted, "Zähl mit Momo."], [wanted, "Zähl mit Momo:", ...counted(range(q.number).map((i) => i + 1), (i) => `[data-dot="${i}"]`)]);
    }
    const wrong = picked && `Die ${capitalize(W(Number(picked)))} passt hier nicht.`;
    if (n === 1) return say([wrong, "Zähl die Reihe leise mit."]);
    const before = q.row.slice(0, q.gap);
    return say(["Zähl mit Momo. Und dann?"], ["Zähl mit Momo:", ...counted(before, (i) => `[data-tile="${i}"]`), { de: "Und dann?", highlight: ".gap" }]);
  }
  function addupHint(q, n, picked, root) {
    const last = Array.isArray(q.speech) ? q.speech.at(-1) : q.speech;
    const wrong = picked && `${capitalize(W(Number(picked)))} ist es nicht.`;
    if (n === 1) {
      const tip = !q.withPictures
        ? "Nimm deine Finger zu Hilfe."
        : q.op === "+"
          ? "Zähl alle zusammen."
          : "Zähl nur, was übrig bleibt.";
      return say([wrong, tip]);
    }
    root.querySelector("#sum-scene").hidden = false;
    return say(["Zähl mit Momo."], ["Zähl mit Momo:", ...counted(range(q.number).map((i) => i + 1), (i) => `[data-dot="${i}"]`)], last);
  }
  function tenboxHint(q, n, picked, root) {
    const value = Number(picked);
    if (q.ask === "find") {
      const wrong = picked && `Das sind ${W(value)} Eier.`;
      if (n === 1) return say([wrong, "Die vordere Zahl zählt die vollen Kartons."]);
      root.querySelector("#ten-digits").hidden = false;
      root.querySelector("#ten-number").hidden = true;
      const places = q.explain.speech.replace(/ Das ist .*$/, "");
      return say([places]);
    }
    if (n === 1) {
      // Cartons counted instead of eggs (3 for 30).
      if (q.ones === 0 && value === q.tens)
        return say([q.tens === 1 ? "Ein Karton ist es. Aber darin sind zehn Eier." : `${capitalize(W(value))} Kartons sind es. Aber in jedem Karton sind zehn Eier.`]);
      if (picked && picked === q.swap) return say(["Fast! Vorne stehen die vollen Kartons, hinten die einzelnen Eier."]);
      const tip =
        q.tens > 1
          ? "Zähl die vollen Kartons in Zehnern: zehn, zwanzig."
          : q.ones
            ? "Im Karton sind zehn. Zähl von da weiter."
            : "Im Karton sind zehn. Ist noch ein Ei übrig?";
      return say([picked && `${capitalize(W(value))} sind es nicht.`, tip]);
    }
    // Cartons in tens, then the single eggs one by one (many at once).
    const cartons = counted(range(q.tens).map((i) => (i + 1) * 10), (i) =>
      q.ask === "pack" ? "#carton" : `[data-carton="${i}"]`,
    );
    const eggs =
      q.ones > 5
        ? [{ de: `und ${W(q.ones)} einzelne Eier.`, highlight: ".loose-eggs" }]
        : counted(range(q.ones).map((i) => q.tens * 10 + i + 1), (i) => `[data-loose="${i}"]`);
    return say(["Zähl mit Momo."], ["Zähl mit Momo:", ...cartons, ...eggs]);
  }
  function storyHint(q, n, picked, root) {
    const next = q.order.find((word) => !root.querySelector(`[data-answer="${word}"]`).disabled);
    if (n >= 3 || (n === 2 && q.kind === "size"))
      root.querySelector(`[data-answer="${next}"]`).classList.add("hint");
    if (q.kind === "size") return say(["Es gibt noch etwas Kleineres."]);
    if (q.kind === "animals") {
      if (n === 1) return say([`${picked}? Es gibt noch ein kleineres Tier.`]);
      label(root);
      return say(["Welches Tier ist am kleinsten?"], [...named(root), "Welches Tier ist am kleinsten?"]);
    }
    if (n === 1) return say([`${capitalize(picked)} kommt später.`, "Was war vorher?"]);
    label(root);
    return say(["Was kommt zuerst?"], [...named(root), "Was kommt zuerst?"]);
  }
  function hint(q, n, picked, root) {
    if (q.mode === "story") return storyHint(q, n, picked, root);
    if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
    if (q.mode === "digits") return digitsHint(q, n, picked, root);
    if (q.mode === "addup") return addupHint(q, n, picked, root);
    if (q.mode === "tenbox") return tenboxHint(q, n, picked, root);
    const wrong = picked && `${capitalize(picked)} passt nicht.`;
    if (q.mode === "pattern") {
      if (n === 1) return say([wrong, "Sag die Reihe leise mit."], undefined, null);
      const tiles = q.words.map((word, i) =>
        i === q.gap ? { de: "Und hier?", highlight: ".gap" } : { de: capitalize(word), highlight: `[data-tile="${i}"]` },
      );
      // The gap at the end is asked last, one in between where it is.
      return say(["Sag die Reihe mit Momo."], ["Sag mit Momo:", ...tiles], null);
    }
    if (q.mode === "oddone") {
      if (n === 1) return say([picked && `${picked} gehört dazu.`, "Was haben die anderen gemeinsam?"]);
      label(root);
      return say([`Fast alle ${q.say}.`], [...named(root), `Fast alle ${q.say}.`]);
    }
    if (q.mode === "shadow") {
      if (n === 1) return say(["Das passt nicht. Schau genau auf den Rand."]);
      root.querySelectorAll(".shadow").forEach((element) => element.classList.add("half"));
      return say(["Jetzt wird es heller. Schau noch einmal."]);
    }
    // quiz: the question is asked again after the help.
    if (n === 1) return say([wrong, "Hör noch einmal gut zu."]);
    label(root);
    return say(["Hör dir die Bilder an."], named(root));
  }

  window.WieseVorschule = { MODES, instruction, markup, bind, reveal, hint };
})();
