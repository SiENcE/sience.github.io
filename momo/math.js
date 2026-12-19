/*
 * Math views: task markup, stepped help and the revealed answer for the math
 * games. Rules, tasks and number words come from core.js; the game flow
 * (answering, stars, speech) stays in app.js.
 */
(function () {
  "use strict";
  const C = window.Wiese;
  const W = C.numberWord;
  // "ein Zehner", "vier Einer" – numbers in speech are always words.
  const countWord = (n) => (n === 1 ? "ein" : W(n));
  // Digits in a tip are spoken as words ("1 mehr" → "eins mehr").
  const same = (text) => ({ text, speech: text.replace(/\d+/g, (n) => W(Number(n))) });
  const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
  const sign = (n) => (n < 0 ? "−" : "+");
  const signWord = (n) => (n < 0 ? "minus" : "plus");
  const gap = '<span class="math-gap" data-reveal>?</span>';
  const COMPARE_WORDS = { "<": "kleiner als", ">": "größer als", "=": "gleich" };
  const SIDES = {
    links: ["⬅️ Links", "Links"],
    gleich: ["Gleich viele", "Gleich viele"],
    rechts: ["Rechts ➡️", "Rechts"],
  };
  // Pips of a die on a 3×3 grid.
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  /* ---------- Building blocks ---------- */
  /*
   * Base-ten blocks: rods of ten and single cubes (in rows of five). The rod
   * labels (10, 20, 30 …) only show as help; "group" frames ten loose ones.
   */
  function blocks(tens, ones, { onesFirst = false, group = false } = {}) {
    const rods = `<span class="rods">${Array.from({ length: tens }, (_, i) => `<span class="rod"><span class="rod-label">${(i + 1) * 10}</span></span>`).join("")}</span>`;
    const cube = '<span class="cube"></span>';
    const loose =
      group && ones >= 10
        ? `<span class="cube-ten">${cube.repeat(10)}</span>${cube.repeat(ones - 10)}`
        : cube.repeat(ones);
    const cubes = `<span class="cubes">${loose}</span>`;
    return `<div class="blocks" role="img" aria-label="Zehnerstangen und Einerwürfel">${onesFirst ? cubes + rods : rods + cubes}</div>`;
  }
  function numberButtons(choices, labels = {}, shown = {}, cls = "") {
    const show = (value) => (/^\d+$/.test(value) ? C.formatNumber(Number(value)) : value);
    const wide = choices.some((value) => /^\d{5,}$/.test(value));
    const classes = [cls, wide && !cls.includes("big-number") ? "big-number" : ""].filter(Boolean).join(" ");
    return `<div class="answer-choices">${choices.map((value) => `<button class="letter-button number-button${classes ? ` ${classes}` : ""}" data-answer="${value}" aria-label="${labels[value] || show(value)}">${shown[value] || show(value)}</button>`).join("")}</div>`;
  }
  // Coins (cent and euro) and notes (from 5 €), not real images of money.
  function coin(value, unit) {
    if (unit === "€" && value >= 5) return `<span class="note n${value}">${value} €</span>`;
    return `<span class="coin ${unit === "€" ? "euro" : `c${value}`}">${value}<small>${unit}</small></span>`;
  }
  // A dot field: rows of equal length, a small gap after five; row sums as help.
  function dotField(rows, cols) {
    return `<div class="dot-field" role="img" aria-label="Punktefeld">${Array.from({ length: rows }, (_, r) => `<span class="dot-row">${'<span class="dot"></span>'.repeat(cols)}<span class="row-sum" hidden>${(r + 1) * cols}</span></span>`).join("")}</div>`;
  }
  // Analog clock: short hand hours, long hand minutes; minute marks as help.
  function clockFace(hour, minute) {
    const at = (angle, radius) => [
      (Math.sin((angle * Math.PI) / 180) * radius).toFixed(1),
      (-Math.cos((angle * Math.PI) / 180) * radius).toFixed(1),
    ];
    let marks = "";
    for (let i = 0; i < 60; i++) {
      const [x1, y1] = at(i * 6, i % 5 ? 92 : 86);
      const [x2, y2] = at(i * 6, 98);
      marks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${i % 5 ? "minute-mark" : "hour-mark"}"/>`;
    }
    const numbers = Array.from({ length: 12 }, (_, i) => {
      const [x, y] = at((i + 1) * 30, 72);
      return `<text x="${x}" y="${y}" class="clock-number">${i + 1}</text>`;
    }).join("");
    const minutes = Array.from({ length: 12 }, (_, i) => {
      const [x, y] = at(i * 30, 114);
      return `<text x="${x}" y="${y}" class="clock-minute">${i * 5}</text>`;
    }).join("");
    const [hx, hy] = at((hour % 12) * 30 + minute / 2, 48);
    const [mx, my] = at(minute * 6, 80);
    return `<svg class="clock" viewBox="-128 -128 256 256" role="img" aria-label="Uhr"><circle r="100" class="clock-face"/>${marks}${numbers}${minutes}<line x1="0" y1="0" x2="${hx}" y2="${hy}" class="hand hour-hand"/><line x1="0" y1="0" x2="${mx}" y2="${my}" class="hand minute-hand"/><circle r="6" class="clock-pin"/></svg><p class="clock-legend" hidden><span class="hour-key">kurzer Zeiger: Stunde</span> <span class="minute-key">langer Zeiger: Minuten</span></p>`;
  }
  // Picture cards with a visible caption (the chart shows the same words).
  function pictureButtons(items) {
    return `<div class="picture-choices labeled">${items.map((item) => `<button class="picture-button" data-answer="${item.word}" aria-label="${item.word}"><span class="choice-icon" aria-hidden="true">${item.icon}</span><span class="choice-caption">${item.word}</span></button>`).join("")}</div>`;
  }
  /*
   * Number line as SVG: long ticks at tens, middle ones at fives. "helpLabels"
   * only appear as help; the balloon marks the number to find.
   */
  function numberLine({ from, to, ticks = 1, labels, helpLabels = [], marker = null, gap = false }) {
    const width = 400;
    const pad = 22;
    const y = 66;
    const x = (n) => (pad + ((n - from) / (to - from)) * (width - 2 * pad)).toFixed(1);
    let marks = "";
    for (let n = from; n <= to; n += ticks) {
      const size = n % 10 === 0 ? 14 : n % 5 === 0 ? 10 : 6;
      marks += `<line x1="${x(n)}" x2="${x(n)}" y1="${y - size}" y2="${y + size}" class="tick${n % 10 === 0 ? " ten" : ""}"/>`;
    }
    const text = (n, cls) =>
      `<text x="${x(n)}" y="${y + 36}" class="${cls}" data-n="${n}">${n}</text>`;
    const balloon =
      marker == null
        ? ""
        : `<g class="balloon"><line x1="${x(marker)}" x2="${x(marker)}" y1="${y - 14}" y2="${y - 30}"/><circle cx="${x(marker)}" cy="${y - 46}" r="16"/><text x="${x(marker)}" y="${y - 41}" class="balloon-text"${gap ? " data-reveal" : ""}></text></g>`;
    return `<svg class="number-line" viewBox="0 0 ${width} 112" role="img" aria-label="Zahlenstrahl von ${from} bis ${to}${marker == null ? "" : " mit einem Ballon"}"><line x1="${pad - 10}" x2="${width - pad + 10}" y1="${y}" y2="${y}" class="axis"/>${marks}${labels.map((n) => text(n, "line-label")).join("")}${helpLabels.map((n) => text(n, "line-label help-label")).join("")}${balloon}</svg>`;
  }
  // Ten boxes, the first "filled" of them full: how far to the next ten?
  function tenFrame(filled) {
    return `<div class="ten-frame" role="img" aria-label="Zehnerfeld">${Array.from({ length: 10 }, (_, i) => `<span class="${i < filled ? "full" : ""}"></span>`).join("")}</div>`;
  }
  // The whole hundred chart as help; the given numbers are marked.
  function hundredChart(marked) {
    return `<div class="hundred-chart" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<span class="${marked.includes(i + 1) ? "marked" : ""}">${i + 1}</span>`).join("")}</div>`;
  }
  // Ten frames (2 rows of 5) filled row by row; full rows get a running total as help.
  function frames(count, filled) {
    const frame = (f) => {
      let cells = "";
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 5; i++)
          cells += `<span class="cell${f * 10 + row * 5 + i < filled ? " full" : ""}"></span>`;
        const total = f * 10 + row * 5 + 5;
        cells += `<span class="row-label">${total <= filled ? total : ""}</span>`;
      }
      return `<span class="frame">${cells}</span>`;
    };
    return `<div class="frames" role="img" aria-label="${count === 1 ? "Zehnerfeld" : "Zwanzigerfeld"}">${Array.from({ length: count }, (_, f) => frame(f)).join("")}</div>`;
  }
  function die(n) {
    return `<span class="die-wrap"><span class="die" role="img" aria-label="Würfel">${Array.from({ length: 9 }, (_, i) => `<span class="${PIPS[n].includes(i) ? "pip" : ""}"></span>`).join("")}</span><span class="die-label" hidden>${n}</span></span>`;
  }
  // Tally marks: bundles of five (four strokes, one across), then single strokes.
  function tally(n) {
    const stroke = (x) => `<line x1="${x}" y1="6" x2="${x}" y2="46"/>`;
    const bundles = Math.floor(n / 5);
    const groups = Array.from(
      { length: bundles },
      (_, i) =>
        `<span class="tally-group"><svg viewBox="0 0 44 52" class="tally">${[8, 16, 24, 32].map(stroke).join("")}<line x1="2" y1="40" x2="40" y2="12"/></svg><span class="tally-label" hidden>${(i + 1) * 5}</span></span>`,
    );
    if (n % 5)
      groups.push(
        `<span class="tally-group"><svg viewBox="0 0 ${8 * (n % 5) + 8} 52" class="tally" style="width:${8 * (n % 5) + 8}px">${Array.from({ length: n % 5 }, (_, i) => stroke(8 + 8 * i)).join("")}</svg><span class="tally-label" hidden></span></span>`,
      );
    return `<div class="tally-row" role="img" aria-label="Strichliste">${groups.join("")}</div>`;
  }
  function tile(text, { hole = false, caption = "" } = {}) {
    return `<span class="number-slot"><span class="number-tile${hole ? " hole" : ""}"${hole ? " data-reveal" : ""}>${hole ? "?" : text}</span>${caption ? `<span class="tile-caption">${caption}</span>` : ""}</span>`;
  }
  /*
   * Ten or twenty field for mental arithmetic: one class per box ("full",
   * "full take" crossed out, "add" coming in, "need" still free, "off").
   */
  function calcField(marks) {
    const count = marks.length > 10 ? 2 : 1;
    const frame = (f) => {
      let cells = "";
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 5; i++) cells += `<span class="cell ${marks[f * 10 + row * 5 + i] || ""}"></span>`;
        cells += '<span class="row-label"></span>';
      }
      return `<span class="frame">${cells}</span>`;
    };
    return `<div class="frames calc-field" role="img" aria-label="${count === 1 ? "Zehnerfeld" : "Zwanzigerfeld"}">${Array.from({ length: count }, (_, f) => frame(f)).join("")}</div>`;
  }
  // a + b: a full boxes, b coming in; a − b: the last b of a crossed out.
  function sumField(a, b, minus) {
    const size = (minus ? a : a + b) > 10 ? 20 : 10;
    return calcField(
      Array.from({ length: size }, (_, i) =>
        i < a ? (minus && i >= a - b ? "full take" : "full") : !minus && i < a + b ? "add" : "",
      ),
    );
  }
  // Doubling as a mirror: the same dots on both sides; "extra" dots in orange.
  function mirrorField(left, right, extra = 0) {
    const side = (n, more = 0) => {
      const dots = [...Array(n).fill("dot"), ...Array(more).fill("dot extra")];
      const rows = [];
      for (let i = 0; i < dots.length; i += 5)
        rows.push(`<span class="dot-row">${dots.slice(i, i + 5).map((cls) => `<span class="${cls}"></span>`).join("")}</span>`);
      return `<span class="mirror-side">${rows.join("")}</span>`;
    };
    return `<div class="mirror-field" role="img" aria-label="Punkte mit Spiegel">${side(left)}<span class="mirror-line"></span>${side(right, extra)}</div>`;
  }
  const equation = (parts) =>
    `<div class="equation">${parts.map((part) => (part === null ? gap : part)).join(" ")}</div>`;
  function placeChips(tens, ones) {
    return `<span class="place-chip tens"><strong>${tens}</strong> Z</span><span class="place-chip ones"><strong>${ones}</strong> E</span>`;
  }
  /*
   * The bead frame (Rechenrahmen): ten beads per row, pushed beads on the
   * left. Two colours in blocks of five (the lower half of a hundred frame
   * swapped, as on the workbook page); "add" beads (24 + 3) come after a small
   * gap in yellow. "mark" lights up the beads of the unfinished row that go
   * away ("take") or still have to come ("need"). Row labels 10, 20 … are help.
   */
  function abacusSvg({ rows, beads, add = 0, mark = null }) {
    const left = 24;
    const width = left + 246;
    const height = rows * 12 + 8;
    const open = beads % 10 ? Math.floor(beads / 10) : -1;
    let out = "";
    for (let r = 0; r < rows; r++) {
      const y = 10 + r * 12;
      out += `<text class="abacus-label" x="${left - 5}" y="${y + 3.5}">${(r + 1) * 10}</text>`;
      out += `<line class="abacus-rail" x1="${left}" y1="${y}" x2="${width - 2}" y2="${y}"/>`;
      for (let i = 0; i < 10; i++) {
        const index = r * 10 + i;
        const pushed = index < beads + add;
        const added = index >= beads && pushed;
        const x = pushed
          ? left + 6 + i * 10 + (added && add ? 4 : 0)
          : width - 8 - (9 - i) * 10;
        const swap = rows === 10 && r >= 5;
        const cls = [
          "bead",
          (i < 5) !== swap ? "c1" : "c2",
          added ? "add" : "",
          mark === "take" && r === open && pushed ? "take" : "",
          mark === "need" && r === open && !pushed ? "need" : "",
        ]
          .filter(Boolean)
          .join(" ");
        out += `<circle class="${cls}" cx="${x}" cy="${y}" r="4.7"/>`;
      }
    }
    return `<svg class="abacus" viewBox="0 0 ${width} ${height}" role="img" aria-label="Rechenrahmen"><rect class="abacus-frame" x="${left - 2}" y="2" width="${width - left}" height="${height - 4}" rx="4"/>${out}</svg>`;
  }
  // The dot picture: tasks in a row, the dots as buttons on a square board.
  function dotsMarkup(q, listen) {
    const tasks = q.tasks
      .map((task, i) => `<li class="dot-task${i ? "" : " current"}" data-task="${i}">${task.text} = <span class="dot-result">?</span></li>`)
      .join("");
    const points = q.path.map(([x, y]) => `${x},${y}`).join(" ");
    const dots = q.dots
      .map((dot) => `<button class="dot-point" data-answer="${dot.value}" style="left:${dot.x}%;top:${dot.y}%" aria-label="${dot.value}">${dot.value}</button>`)
      .join("");
    return `<ol class="dot-tasks">${tasks}</ol>${listen("Aufgabe anhören")}<div class="dot-board" role="group" aria-label="Punktebild"><svg class="dot-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon class="dot-fill" points="${points}"/></svg><span class="dot-picture" aria-hidden="true">${q.icon}</span>${dots}</div><p class="math-help" id="math-help" hidden></p>`;
  }
  /*
   * A right dot: the task shows its result, a line joins the previous result,
   * and the next task lights up. The last dot closes the shape.
   */
  function dotStep(root, q, index) {
    const task = root.querySelector(`.dot-task[data-task="${index}"]`);
    task.classList.replace("current", "done");
    task.querySelector(".dot-result").textContent = q.order[index];
    root.querySelector(`.dot-task[data-task="${index + 1}"]`)?.classList.add("current");
    const dot = root.querySelector(`.dot-point[data-answer="${q.order[index]}"]`);
    dot.classList.add("done");
    dot.disabled = true;
    const svg = root.querySelector(".dot-lines");
    const line = (from, to) =>
      svg.insertAdjacentHTML(
        "beforeend",
        `<line class="dot-line" x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}" vector-effect="non-scaling-stroke"/>`,
      );
    if (index > 0) line(q.path[index - 1], q.path[index]);
    if (index === q.order.length - 1) {
      line(q.path[index], q.path[0]);
      root.querySelector(".dot-board").classList.add("finished");
    }
    root.querySelector("#math-help").hidden = true;
  }

  /* ---------- Big numbers ---------- */
  const P = C.PLACES;
  const F = C.formatNumber;
  // Shape colours (top, front, side, line) as in the tens and ones blocks:
  // cubes orange, rods blue, plates green – the pattern repeats every three places.
  const HUES = [
    ["#f7c493", "#f0a35e", "#d98a45", "#a8652c"],
    ["#a9c9e6", "#6fa3cf", "#4f84b2", "#2f5f88"],
    ["#c4e2ca", "#8cc49a", "#6aa97a", "#3f7a4f"],
  ];
  /*
   * A place as an isometric block: cube (1), rod (10 cubes), plate (10 × 10).
   * The cube of a bigger family (Tausender, Million) is made of 10 × 10 × 10
   * small cubes, so its faces carry a 10 × 10 grid.
   */
  function unitSvg(index, width) {
    const shape = index % 3;
    const [a, b, c] = [[1, 1, 1], [10, 1, 1], [10, 10, 1]][shape];
    const [top, front, side, line] = HUES[shape];
    const fine = shape === 0 && index >= 3;
    const at = (x, y, z) => [(x - y) * 0.866, (x + y) * 0.5 - z];
    const pt = (x, y, z) => at(x, y, z).map((v) => v.toFixed(3)).join(",");
    const face = (points, fill) =>
      `<polygon points="${points.map((q) => pt(...q)).join(" ")}" fill="${fill}" stroke="${line}" stroke-width="1.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
    const seg = (p1, p2) =>
      `<line x1="${at(...p1)[0].toFixed(3)}" y1="${at(...p1)[1].toFixed(3)}" x2="${at(...p2)[0].toFixed(3)}" y2="${at(...p2)[1].toFixed(3)}" vector-effect="non-scaling-stroke"/>`;
    const steps = (length) => (fine ? Array.from({ length: 9 }, (_, i) => (i + 1) / 10) : Array.from({ length: length - 1 }, (_, i) => i + 1));
    const grid = [
      ...steps(a).map((i) => seg([i, 0, c], [i, b, c])),
      ...steps(b).map((j) => seg([0, j, c], [a, j, c])),
      ...steps(a).map((i) => seg([i, b, 0], [i, b, c])),
      ...steps(c).map((k) => seg([0, b, k], [a, b, k])),
      ...steps(b).map((j) => seg([a, j, 0], [a, j, c])),
      ...steps(c).map((k) => seg([a, 0, k], [a, b, k])),
    ].join("");
    const minX = -b * 0.866;
    const maxX = a * 0.866;
    const minY = -c;
    const maxY = (a + b) * 0.5;
    const box = `${(minX - 0.1).toFixed(2)} ${(minY - 0.1).toFixed(2)} ${(maxX - minX + 0.2).toFixed(2)} ${(maxY - minY + 0.2).toFixed(2)}`;
    return `<svg class="unit-svg" viewBox="${box}" width="${width}" aria-hidden="true">${face([[0, 0, c], [a, 0, c], [a, b, c], [0, b, c]], top)}${face([[0, b, 0], [a, b, 0], [a, b, c], [0, b, c]], front)}${face([[a, 0, 0], [a, b, 0], [a, b, c], [a, 0, c]], side)}<g stroke="${line}" stroke-width="${fine ? 0.4 : 0.8}" stroke-opacity="${fine ? 0.45 : 0.7}">${grid}</g></svg>`;
  }
  // Picture width: small cubes small, the cube of a family bigger.
  const unitWidth = (index, small = false) =>
    index % 3 === 0 ? (index >= 3 ? (small ? 40 : 58) : small ? 18 : 26) : small ? 62 : 84;
  // Steps from one place to the next: picture and name, "×10" and values as help.
  function ladder(from, to) {
    const parts = [];
    for (let i = from; i <= to; i++) {
      if (i > from) parts.push('<span class="ladder-arrow" hidden>×10</span>');
      parts.push(
        `<span class="ladder-step" data-step-place="${i}">${unitSvg(i, unitWidth(i, true))}<span class="ladder-name">${P[i].name}</span><span class="ladder-value" hidden>${F(P[i].value)}</span></span>`,
      );
    }
    return `<div class="place-ladder">${parts.join("")}</div>`;
  }
  /*
   * Place-value chart, highest place left. Dots ("Plättchen") show the
   * digits; the digit row is help. A thick line separates the groups of three.
   */
  function placeTable(q, { dots = true, digits = false } = {}) {
    const columns = Array.from({ length: q.places }, (_, i) => q.places - 1 - i);
    const cell = (i, inner, cls) =>
      `<span class="pt-cell ${cls} shape${i % 3}${i % 3 === 2 && i < q.places - 1 ? " group-start" : ""}${q.digits[i] === 0 ? " zero" : ""}" data-col="${i}">${inner}</span>`;
    return `<div class="place-table" role="img" aria-label="Stellentafel" style="--places:${q.places}">${columns.map((i) => cell(i, P[i].id, "pt-head")).join("")}${dots ? columns.map((i) => cell(i, '<span class="pt-dot"></span>'.repeat(q.digits[i] || 0), "pt-dots")).join("") : ""}${columns.map((i) => cell(i, i < q.digits.length ? q.digits[i] : "", "pt-digit").replace("<span", digits ? "<span" : "<span hidden")).join("")}</div>`;
  }
  const bigButtons = (choices) =>
    numberButtons(
      choices,
      Object.fromEntries(choices.map((x) => [x, F(Number(x))])),
      Object.fromEntries(choices.map((x) => [x, F(Number(x))])),
      "big-number",
    );
  function tenfoldMarkup(q) {
    if (q.kind === "count") {
      const big = P[q.big];
      const small = P[q.small];
      return `<div class="unit-equation" role="img" aria-label="${big.one} ist wie viele ${small.plural}?"><span class="unit-pic">${unitSvg(q.big, unitWidth(q.big))}<small>1 ${big.name}</small></span><span class="unit-eq">=</span><span class="math-gap" data-reveal>?</span><span class="unit-eq">×</span><span class="unit-pic">${unitSvg(q.small, unitWidth(q.small))}<small>${small.name}</small></span></div><div class="math-help" id="math-help" hidden>${ladder(q.small, q.big)}</div>${bigButtons(q.choices)}`;
    }
    const unit = P[q.from];
    const pieces = Array.from({ length: 10 }, () => unitSvg(q.from, unitWidth(q.from, true))).join("");
    const piece = unitWidth(q.from, true);
    const result =
      q.kind === "name"
        ? `10 ${unit.plural} = 1 <span class="math-gap word-gap" data-reveal>?</span>`
        : `10 ${unit.plural} = <span class="math-gap" data-reveal>?</span>`;
    const buttons =
      q.kind === "name"
        ? `<div class="answer-choices">${q.choices.map((x) => `<button class="letter-button unit-button" data-answer="${x}">${x}</button>`).join("")}</div>`
        : bigButtons(q.choices);
    return `<div class="ten-pieces shape${q.from % 3}" style="--piece:${piece}px" role="img" aria-label="10 ${unit.plural}">${pieces}</div><div class="equation unit-result">${result}</div><div class="math-help" id="math-help" hidden>${ladder(Math.max(0, q.from - 1), Math.min(6, q.from + 1))}</div>${buttons}`;
  }
  function placetableMarkup(q, listen) {
    const help = (inner) => `<div class="math-help" id="math-help" hidden>${inner}</div>`;
    switch (q.kind) {
      case "digit":
        return `<div class="number-target big-target" aria-label="Zahl ${q.shown}">${q.shown}</div>${listen("Zahl anhören")}${numberButtons(q.choices)}${help(placeTable(q, { dots: false, digits: true }))}`;
      case "split": {
        const terms = q.parts.map((x, i) => (i === q.gap ? gap : F(x)));
        return `<div class="equation big-equation">${q.shown} = ${terms.join(" + ")}</div>${listen("Anhören")}${bigButtons(q.choices)}${help(placeTable(q, { digits: true }))}`;
      }
      case "compose":
        return `<div class="place-sum big-sum">${q.chips.map((x) => `<span class="place-chip big-chip">${x.replace(/^(\d+)/, "<strong>$1</strong>")}</span>`).join("")}</div>${listen("Anhören")}${bigButtons(q.choices)}${help(placeTable(q, { digits: true }))}`;
      default:
        return `${placeTable(q)}<p class="math-help" id="math-help" hidden></p>${bigButtons(q.choices)}`;
    }
  }
  /*
   * Laying numbers: one column per place with + and − below. The dots are
   * updated in place by renderLaid, so taps on the buttons are never lost.
   */
  function layMarkup(q, listen) {
    const target = q.delta
      ? ""
      : `<div class="number-target big-target${q.hidden ? " no-picture" : ""}" aria-hidden="true">${q.hidden ? "👂" : q.shown}</div>`;
    const columns = Array.from({ length: q.places }, (_, i) => q.places - 1 - i);
    const cls = (i) => `pt-cell shape${i % 3}${i % 3 === 2 && i < q.places - 1 ? " group-start" : ""}`;
    const buttons = (i) =>
      `<span class="${cls(i)} pt-buttons"><button class="step-button lay-step" data-lay="${i}" data-step="1" aria-label="${P[i].one} dazulegen">+</button><button class="step-button lay-step" data-lay="${i}" data-step="-1" aria-label="${P[i].one} wegnehmen">−</button></span>`;
    const table = `<div class="place-table lay-table" style="--places:${q.places}">${columns.map((i) => `<span class="${cls(i)} pt-head">${P[i].id}</span>`).join("")}${columns.map((i) => `<span class="${cls(i)} pt-dots" id="lay-dots-${i}"></span>`).join("")}${columns.map((i) => `<span class="${cls(i)} pt-digit lay-digit" id="lay-digit-${i}" hidden></span>`).join("")}${columns.map(buttons).join("")}</div>`;
    return `${target}${q.speech ? listen("Zahl anhören") : ""}${table}<p class="lay-note" id="lay-note" role="status"></p><p class="math-help" id="math-help" hidden></p><button id="build-done" class="button primary build-done">✓ Fertig</button>`;
  }
  function renderLaid(root, laid, answered, places) {
    const value = C.layValue(laid);
    const length = String(value).length;
    for (let i = 0; i < places; i++) {
      root.querySelector(`#lay-dots-${i}`).innerHTML = '<span class="pt-dot"></span>'.repeat(laid[i] || 0);
      // Leading columns stay empty, inner empty places show their 0.
      root.querySelector(`#lay-digit-${i}`).textContent = value && i < length ? laid[i] || 0 : "";
    }
    for (const button of root.querySelectorAll("[data-lay]"))
      button.disabled =
        answered || !C.layStep(laid, Number(button.dataset.lay), Number(button.dataset.step), places);
  }
  // What Momo says when ten dots were bundled or one was unbundled.
  function layNote(events) {
    const first = events[0];
    if (first.type === "bundle") {
      const from = P[first.from];
      const to = P[first.from + 1];
      return {
        text: `10 ${from.plural} → 1 ${to.name}. Momo bündelt!`,
        speech: `Zehn ${from.plural} sind ${to.one}. Momo bündelt.`,
        column: first.from + 1,
      };
    }
    const from = P[first.from];
    const to = P[first.from - 1];
    return {
      text: `1 ${from.name} → 10 ${to.plural}. Momo tauscht.`,
      speech: `${capitalize(from.one)} wird zu zehn ${to.dativePlural}. Momo tauscht.`,
      column: events.at(-1).from - 1,
    };
  }
  function layTip(q, n, { showAll, help, built }) {
    const laid = Array.from({ length: q.places }, (_, i) => built?.[i] || 0);
    const off = [...laid.keys()].reverse().find((i) => laid[i] !== (q.target[i] || 0));
    if (n === 1) {
      if (q.delta) {
        const amount = Math.abs(q.delta);
        const place = P[q.at];
        const way = q.delta > 0 ? "dazu" : "weg";
        return {
          text: `${F(amount)} ${q.delta > 0 ? "mehr" : "weniger"} heißt: 1 Plättchen bei den ${place.dativePlural} ${way}. Liegen dort 10, bündelt Momo.`,
          speech: `${capitalize(W(amount))} ${q.delta > 0 ? "mehr" : "weniger"} heißt: ein Plättchen bei den ${place.dativePlural} ${way}. Liegen dort zehn, bündelt Momo.`,
        };
      }
      return same("Das passt noch nicht. Vergleiche Spalte für Spalte: Stimmt jede Stelle?");
    }
    if (n === 2 && off != null) {
      showAll("#task-area .lay-digit");
      return same(
        `Unter jeder Spalte steht jetzt, wie viele es sind. Bei den ${P[off].dativePlural} sind es noch zu ${laid[off] < (q.target[off] || 0) ? "wenige" : "viele"}.`,
      );
    }
    showAll("#task-area .lay-digit");
    const explain = C.placesExplain(q.number, q.target.length);
    help(explain.text);
    return { text: "Schau: So viele Plättchen gehören in jede Spalte.", speech: explain.speech };
  }
  function tenfoldTip(q, n, { showAll, help }) {
    if (q.kind === "count") {
      if (n === 1) return same("Jede Stelle ist 10-mal so groß wie die davor. Zähle die Schritte.");
      help();
      showAll("#math-help .ladder-arrow");
      if (n === 2) return same("Jeder Pfeil heißt: mal 10. Wie oft musst du mal 10 rechnen?");
      showAll("#math-help .ladder-value");
      return same("Schau: Unter jeder Stufe steht jetzt ihr Wert.");
    }
    if (n === 1)
      return q.kind === "name"
        ? same("Die Namen wiederholen sich: Einer, Zehner, Hunderter. Dann Tausender, Zehntausender, Hunderttausender.")
        : same("10 gleiche Teile kann man zu einem großen Teil bündeln.");
    help();
    showAll("#math-help .ladder-arrow");
    if (n === 2) return same(`Schau auf die Treppe: Aus 10 ${P[q.from].dativePlural} wird das nächste Teil.`);
    showAll("#math-help .ladder-value");
    return same("Unter jeder Stufe steht jetzt ihr Wert.");
  }
  function placetableTip(q, n, { find, showAll, help, picked }) {
    const markColumn = (i) =>
      document.querySelectorAll(`#task-area [data-col="${i}"]`).forEach((el) => el.classList.add("asked"));
    if (q.kind === "digit") {
      if (n === 1)
        return same(`Von rechts nach links: ${P.slice(0, q.digits.length).map((x) => x.plural).join(", ")}.`);
      help();
      if (n === 2) return same("Schau in die Stellentafel: Jede Ziffer steht in ihrer Spalte.");
      markColumn(q.at);
      return same(`Die Spalte der ${P[q.at].plural} ist jetzt markiert.`);
    }
    if (q.kind === "split") {
      const other = q.parts.findIndex((_, i) => i !== q.gap);
      const value = q.parts[other];
      const place = String(value).length - 1;
      const digit = value / 10 ** place;
      if (n === 1)
        return {
          text: `Jede Ziffer zählt so viel wie ihre Stelle: ${digit} ${digit === 1 ? P[place].name : P[place].plural} sind ${F(value)}.`,
          speech: `Jede Ziffer zählt so viel wie ihre Stelle: ${countWord(digit)} ${digit === 1 ? P[place].name : P[place].plural} sind ${W(value)}.`,
        };
      help();
      if (n === 2) return same("Schau in die Stellentafel: Welche Ziffer fehlt noch in der Rechnung?");
      markColumn(String(q.parts[q.gap]).length - 1);
      return same("Die fehlende Stelle ist jetzt markiert. Hänge die passenden Nullen an.");
    }
    // read and compose
    if (n === 1) {
      if (picked != null && picked === q.zeroSlip)
        return same("Achtung: Eine leere Stelle schreibt man als 0. Die Null hält den Platz frei.");
      return same(
        q.kind === "read"
          ? "Zähle die Plättchen in jeder Spalte. Jede Spalte ist eine Stelle der Zahl."
          : "Schreib zu jeder Stelle die Ziffer. Wo nichts ist, steht eine 0.",
      );
    }
    if (n === 2) {
      if (q.kind === "read") showAll("#task-area .pt-digit");
      else help();
      return same("Unter jeder Spalte steht jetzt die Ziffer. Lies von links nach rechts, auch die Nullen.");
    }
    if (q.kind === "read") showAll("#task-area .pt-digit");
    else help();
    find(".place-table").classList.add("show-zeros");
    return {
      text: `Die Zahl hat ${q.digits.length} Stellen. Leere Stellen sind Nullen.`,
      speech: `Die Zahl hat ${W(q.digits.length)} Stellen. Leere Stellen sind Nullen.`,
    };
  }

  // "3 H 5 Z 2 E" for comparing bigger numbers place by place.
  function placeDigits(value) {
    const digits = [...String(value)];
    return digits
      .map((d, i) => `<span class="place-chip shape${(digits.length - 1 - i) % 3}"><strong>${d}</strong> ${P[digits.length - 1 - i].id}</span>`)
      .join("");
  }
  /*
   * Written calculation: one column per place (headers E, Z, H …), the sign
   * before the last number, small carries above the line (help) and one box
   * per column for the result, so its length gives nothing away.
   */
  function columnMarkup(q) {
    const width = q.width;
    const cells = (n) => {
      const digits = String(n).padStart(width, " ");
      return [...digits].map((d) => `<span class="col-digit">${d.trim()}</span>`).join("");
    };
    const head = Array.from({ length: width }, (_, i) => `<span class="col-head shape${(width - 1 - i) % 3}">${P[width - 1 - i].id}</span>`).join("");
    const sign = q.op === "+" ? "+" : "−";
    const rows = q.terms
      .map((n, i) => `<span class="col-sign">${i === q.terms.length - 1 ? sign : ""}</span>${cells(n)}`)
      .join("");
    const carries = Array.from({ length: width }, (_, i) => {
      const place = width - 1 - i;
      return `<span class="col-carry" hidden>${q.carries[place] ? q.carries[place] : ""}</span>`;
    }).join("");
    const result = Array.from({ length: width }, (_, i) => `<span class="col-result" data-place="${width - 1 - i}"></span>`).join("");
    const aria = `${q.terms.map(F).join(` ${sign} `)} schriftlich`;
    return `<div class="column-calc" style="--cols:${width}" role="img" aria-label="${aria}"><span class="col-sign"></span>${head}${rows}<span class="col-sign"></span>${carries}<span class="col-line"></span><span class="col-sign"></span>${result}</div>`;
  }

  /*
   * Preschool games: Zähl mit Momo (tap every thing once), Auf einen Blick
   * (dots shown briefly) and Wo ist Momo? (auf, unter, neben …). Number cards
   * carry a digit and, on the first levels, as many dots.
   */
  const PRESCHOOL = ["tapcount", "glance", "where"];
  function preschoolCards(q) {
    const dots = (n) => `<span class="pre-dots" aria-hidden="true">${'<span class="pre-dot"></span>'.repeat(n)}</span>`;
    return `<div class="answer-choices pre-cards">${q.choices.map((value) => `<button class="letter-button number-button pre-number" data-answer="${value}" aria-label="${value}"><span class="pre-digit">${value}</span>${q.dots ? dots(Number(value)) : ""}</button>`).join("")}</div>`;
  }
  function glancePattern(q) {
    const dot = (i, style = "") => `<span class="g-dot" data-dot="${i}"${style}></span>`;
    if (q.show === "dice")
      return `<span class="die big-die">${Array.from({ length: 9 }, (_, cell) => {
        const at = PIPS[q.number].indexOf(cell);
        return at < 0 ? "<span></span>" : dot(at);
      }).join("")}</span>`;
    if (q.show === "scatter")
      return `<span class="g-scatter">${q.points.map((point, i) => dot(i, ` style="left:${point.x}%;top:${point.y}%"`)).join("")}</span>`;
    // Rows of five cells, filled from the left.
    const rows = Math.ceil(Math.max(q.number, 5) / 5);
    return `<span class="g-frame">${Array.from({ length: rows * 5 }, (_, i) => `<span class="g-cell">${i < q.number ? dot(i) : ""}</span>`).join("")}</span>`;
  }
  // Momo in a small scene: auf, unter, neben, vor, hinter or in a thing.
  function whereScene(q, prep) {
    const momo = window.WieseGarden?.momoSvg("happy") || "🐰";
    return `<span class="where-scene where-${prep}"><span class="where-thing">${q.thing}</span><span class="where-momo">${momo}</span></span>`;
  }
  function preschoolMarkup(q, listen) {
    if (q.mode === "tapcount")
      return `<div class="tap-field" role="group" aria-label="Dinge zum Zählen">${q.points.map((point, i) => `<button class="tap-thing" data-thing="${i}" style="left:${point.x}%;top:${point.y}%" aria-label="Ding ${i + 1}">${q.icon}<span class="tap-mark" hidden></span></button>`).join("")}</div>${listen("Anhören")}<div id="count-cards" hidden>${preschoolCards(q)}</div>`;
    if (q.mode === "glance")
      return `<div class="glance" id="glance" role="img" aria-label="Punkte">${glancePattern(q)}</div><button class="button secondary small glance-again" id="glance-again"><span aria-hidden="true">👀</span> Nochmal zeigen</button>${preschoolCards(q)}`;
    return `${listen("Anhören")}<div class="picture-choices where-choices" id="where-choices">${q.choices.map((prep) => `<button class="picture-button where-card" data-answer="${prep}" aria-label="Momo ${prep} ${q.at}">${whereScene(q, prep)}</button>`).join("")}</div>`;
  }
  // Shows the dots of "Auf einen Blick" for a while (0 = until the task ends).
  let flashTimer;
  function flash(root, ms) {
    const glance = root.querySelector("#glance");
    if (!glance) return;
    clearTimeout(flashTimer);
    glance.classList.remove("covered");
    if (ms) flashTimer = setTimeout(() => glance.classList.add("covered"), ms);
  }
  function preschoolHint(q, n, picked, root) {
    const glow = () => {
      if (n >= 3) root.querySelector(`[data-answer="${q.answer}"]`)?.classList.add("hint");
    };
    glow();
    if (q.mode === "where") {
      const named = picked ? `Da ist Momo ${picked} ${q.at}.` : null;
      if (n === 1)
        return { text: [named, "Hör noch einmal genau hin."].filter(Boolean).join(" "), speech: [named, "Hör noch einmal genau hin."].filter(Boolean) };
      // Every remaining picture is described while it lights up.
      const left = [...root.querySelectorAll("[data-answer]:not(:disabled)")].map((x) => x.dataset.answer);
      return {
        text: [named, "Momo sagt dir, wo er auf jedem Bild ist."].filter(Boolean).join(" "),
        speech: [named, ...left.map((prep) => ({ de: `Hier ist Momo ${prep} ${q.at}.`, highlight: `[data-answer="${prep}"]` }))].filter(Boolean),
      };
    }
    const named = picked ? namedPick(q, picked) : null;
    const tap = q.mode === "tapcount";
    if (n === 1) {
      if (!tap) flash(root, q.flash * 2);
      const tip = tap ? "Hast du jedes Ding genau einmal angetippt? Zähl noch einmal leise." : "Schau noch einmal genau hin.";
      return { text: [named?.text, tip].filter(Boolean).join(" "), speech: [named?.speech, tip].filter(Boolean) };
    }
    // From the second mistake Momo counts, each thing or dot lights up.
    if (!tap) flash(root, 0);
    const counting = Array.from({ length: q.number }, (_, i) => ({
      de: capitalize(W(i + 1)),
      highlight: tap ? `[data-thing="${i}"]` : `[data-dot="${i}"]`,
    }));
    return {
      text: [named?.text, "Zähl mit Momo."].filter(Boolean).join(" "),
      speech: [named?.speech, "Zähl mit Momo:", ...counting].filter(Boolean),
    };
  }

  /* ---------- Instructions ---------- */
  // The number to find is never spoken; numbers in speech are words.
  function instruction(q) {
    switch (q.mode) {
      case "tapcount":
        return same(q.say ? "Tippe jedes Ding einmal an. Momo zählt mit." : "Tippe jedes Ding einmal an und zähle leise mit.");
      case "glance":
        return same("Schau genau hin! Die Punkte verschwinden gleich wieder.");
      case "where":
        return same("Hör gut zu! Wo ist Momo? Tippe das passende Bild an.");
      case "tenfold":
        if (q.kind === "count") return same(`Wie viele ${P[q.small].plural} hat ${P[q.big].one}?`);
        return same(
          q.kind === "name"
            ? `Aus zehn ${P[q.from].dativePlural} wird ein neues Teil. Wie heißt es?`
            : `Momo bündelt zehn ${P[q.from].plural}. Wie viel ist das zusammen?`,
        );
      case "lay": {
        if (!q.delta)
          return same(
            q.hidden
              ? "Hör gut zu und lege die Zahl in die Stellentafel."
              : "Lege die Zahl mit Plättchen in die Stellentafel.",
          );
        const amount = Math.abs(q.delta);
        const way = q.delta > 0 ? "mehr" : "weniger";
        return {
          text: `Hier liegt ${F(q.startNumber)}. Lege ${F(amount)} ${way}!`,
          speech: `Hier liegt ${W(q.startNumber)}. Lege ${W(amount)} ${way}!`,
        };
      }
      case "placetable":
        return same(
          {
            read: "Welche Zahl steht in der Stellentafel?",
            compose: "Welche Zahl ist das?",
            digit: `Wie viele ${P[q.at]?.plural} hat die Zahl?`,
            split: "Zerlege die Zahl. Was fehlt?",
          }[q.kind],
        );
      case "bundle":
        return same("Welche Zahl ist das? Zähle die Zehner und die Einer.");
      case "place":
        return same(
          {
            tens: "Wie viele Zehner hat die Zahl?",
            ones: "Wie viele Einer hat die Zahl?",
            split: "Zerlege die Zahl. Was fehlt?",
          }[q.kind] || "Welche Zahl ist das?",
        );
      case "build": {
        if (!q.delta)
          return same(
            q.hidden
              ? "Hör gut zu und lege die Zahl mit Zehnern und Einern."
              : "Lege die Zahl mit Zehnern und Einern.",
          );
        const amount = Math.abs(q.delta);
        const way = q.delta > 0 ? "mehr" : "weniger";
        return {
          text: `${q.hidden ? "" : `Hier liegt ${q.startNumber}. `}Lege ${amount} ${way}!`,
          speech: `${q.hidden ? "" : `Hier liegt ${W(q.startNumber)}. `}Lege ${W(amount)} ${way}!`,
        };
      }
      case "line":
        return same("Welche Zahl zeigt der Ballon?");
      case "chart":
        return same("Welche Zahl fehlt in der Hundertertafel?");
      case "steps":
        return same(
          q.gap === q.sequence.length - 1 ? "Wie geht es weiter?" : "Welche Zahl fehlt in der Reihe?",
        );
      case "compare":
        return same("Welches Zeichen passt? Das Krokodil frisst die größere Zahl.");
      case "sort":
        return same(
          q.reverse
            ? "Tippe die Zahlen von der größten bis zur kleinsten an."
            : "Tippe die Zahlen von der kleinsten bis zur größten an.",
        );
      case "adjacent":
        return same(
          {
            after: "Welche Zahl kommt danach?",
            before: "Welche Zahl kommt davor?",
            between: "Welche Zahl liegt dazwischen?",
            tenBelow: "Welcher volle Zehner kommt davor?",
            tenAbove: "Welcher volle Zehner kommt danach?",
          }[q.kind],
        );
      case "count":
        return same(
          q.show === "missing"
            ? "Wie viele fehlen bis 20?"
            : q.show === "dice"
              ? "Wie viele Augen sind es zusammen?"
              : "Wie viele sind es?",
        );
      case "more":
        return same(
          { more: "Wo sind mehr?", fewer: "Wo sind weniger?", diff: `Wie viele sind ${q.bigger} mehr?` }[q.kind],
        );
      case "venn":
        return same(
          [q.rule, q.ask === "place" ? `Wohin gehört ${q.item.article} ${q.item.word}?` : q.question]
            .filter(Boolean)
            .join(" "),
        );
      case "calc": {
        const place = P[Math.log10(q.unit)].name;
        return same(
          q.op === "fillUp"
            ? `Wie viel fehlt bis zum vollen ${place}?`
            : q.op === "fillDown"
              ? `Wie viel musst du wegnehmen bis zum vollen ${place}?`
              : "Rechne aus.",
        );
      }
      case "column":
        return same(q.op === "+" ? "Rechne schriftlich: Was kommt heraus?" : "Rechne schriftlich minus: Was kommt heraus?");
      case "units":
        return same("Rechne um.");
      case "cross":
        return same(q.op.startsWith("step") ? "Rechne in Schritten. Was fehlt?" : "Rechne aus.");
      case "times":
        return same(
          {
            count: "Wie viele Punkte sind es?",
            task: "Welche Malaufgabe passt zum Punktefeld?",
            missing: "Welche Zahl fehlt?",
            remainder: "Teile mit Rest.",
          }[q.ask] || "Rechne aus.",
        );
      case "blitz":
        return same(q.kind === "terms" ? "Welches Zeichen passt? Das Krokodil frisst die größere Seite." : "Rechne aus.");
      case "complete":
        return same("Ergänze: Wie viel fehlt?");
      case "double":
        return same(
          { double: "Verdopple die Zahl.", half: "Halbiere die Zahl.", near: "Rechne mit dem Verdoppeln." }[q.ask],
        );
      case "mix":
        return same(q.gapAt === q.parts.length - 1 ? "Rechne aus." : "Welche Zahl fehlt?");
      case "abacus":
        return {
          read: same("Welche Zahl zeigt der Rechenrahmen?"),
          set: same("Hör gut zu und schiebe die Zahl am Rechenrahmen."),
          task: same("Welche Plusaufgabe zeigt der Rechenrahmen? Die gelben Kugeln kommen dazu."),
          toTen: same(
            q.up
              ? "Vor zum Nachbarzehner: Wie viele Kugeln fehlen bis zur vollen Reihe?"
              : "Zurück zum Nachbarzehner: Wie viele Kugeln musst du wegschieben?",
          ),
          pattern: { text: `${q.rule}. Welche Zahl passt auch?`, speech: "Welche Zahl passt auch?" },
        }[q.ask];
      case "packets":
        return same(
          {
            sister: "Die kleine Schwester hilft dir. Rechne aus.",
            plain: "Rechne aus.",
            continue: "Rechne das Päckchen weiter. Was kommt heraus?",
            fit: "Welche Aufgabe passt auch in das Päckchen?",
            gap: "Welche Zahl fehlt im Päckchen?",
          }[q.ask],
        );
      case "dots":
        return same("Rechne die Aufgaben der Reihe nach. Tippe das Ergebnis im Bild an.");
      case "family":
        return same(
          {
            findSwap: "Welche Aufgabe ist die Tauschaufgabe?",
            findInverse: "Welche Aufgabe ist die Umkehraufgabe?",
            useSwap: "Rechne mit der Tauschaufgabe.",
            useInverse: "Rechne mit der Umkehraufgabe.",
          }[q.ask],
        );
      case "money":
        if (q.ask === "count") return same("Wie viel Geld ist das?");
        return { text: q.question, speech: q.questionSpeech };
      default:
        return { text: q.question, speech: q.questionSpeech || q.question };
    }
  }

  /* ---------- Task markup ---------- */
  function markup(q, listen) {
    if (PRESCHOOL.includes(q.mode)) return preschoolMarkup(q, listen);
    switch (q.mode) {
      case "tenfold":
        return tenfoldMarkup(q);
      case "placetable":
        return placetableMarkup(q, listen);
      case "lay":
        return layMarkup(q, listen);
      case "bundle":
        return `${blocks(q.tens, q.ones, { onesFirst: q.onesFirst })}<p class="math-help" id="math-help" hidden></p>${numberButtons(q.choices)}`;
      case "place": {
        const digits = ["tens", "ones"].includes(q.kind);
        // A two-digit number in the place-value house, tens and ones in words,
        // or the number split into tens and ones.
        const chips = [
          `<span class="place-chip tens"><strong>${q.tens}</strong> Zehner</span>`,
          `<span class="place-chip ones"><strong>${q.ones}</strong> Einer</span>`,
        ];
        if (q.kind === "swapped") chips.reverse();
        const shown = digits
          ? `<div class="place-number" id="place-number" aria-label="Zahl ${q.number}"><span class="place-digit tens"><span class="place-label" hidden>Z</span>${q.tens}</span><span class="place-digit ones"><span class="place-label" hidden>E</span>${q.ones}</span></div>`
          : q.kind === "split"
            ? `<div class="equation">${q.number} = ${q.findTens ? gap : q.tens * 10} + ${q.findTens ? q.ones : gap}</div>`
            : `<div class="place-sum">${chips.join('<span class="place-and">und</span>')}</div>`;
        return `${shown}${listen(digits ? "Zahl anhören" : "Anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${blocks(q.tens, q.ones, { group: q.kind === "bundle" })}</div>`;
      }
      case "build": {
        const target = q.delta
          ? ""
          : `<div class="number-target${q.hidden ? " no-picture" : ""}" aria-hidden="true">${q.hidden ? "👂" : q.number}</div>`;
        const column = (place, title, noun) =>
          `<div class="place-column ${place}"><h2 class="place-head">${title}</h2><div class="place-blocks" id="built-${place}"></div><span class="place-count" id="count-${place}" hidden></span><div class="place-buttons"><button class="step-button" data-build="${place}" data-step="-1" aria-label="${noun} wegnehmen">−</button><button class="step-button" data-build="${place}" data-step="1" aria-label="${noun} dazulegen">+</button></div></div>`;
        return `${target}${q.speech ? listen("Zahl anhören") : ""}<div class="place-house">${column("tens", "Zehner", "Einen Zehner")}${column("ones", "Einer", "Einen Einer")}</div><p class="math-help" id="math-help" hidden></p><button id="build-done" class="button primary build-done">✓ Fertig</button>`;
      }
      case "line":
        return `${numberLine({ ...q, marker: q.number, gap: true })}${numberButtons(q.choices)}`;
      case "chart":
        return `<div class="hundred-piece" style="--cols:${q.grid[0].length}" role="img" aria-label="Ausschnitt aus der Hundertertafel">${q.grid
          .flat()
          .map((cell) =>
            cell.state === "empty"
              ? '<span class="hundred-cell empty"></span>'
              : cell.state === "gap"
                ? '<span class="hundred-cell gap" data-reveal>?</span>'
                : `<span class="hundred-cell">${cell.n}</span>`,
          )
          .join("")}</div>${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${hundredChart(q.shown)}</div>`;
      case "steps": {
        const arrow = `<span class="step-arrow" hidden>${sign(q.step)}${F(Math.abs(q.step))}</span>`;
        const row = q.sequence.map((n, i) => tile(F(n), { hole: i === q.gap })).join(arrow);
        return `<div class="number-row">${row}</div>${listen("Zahlen anhören")}${numberButtons(q.choices)}`;
      }
      case "compare": {
        const side = (part) =>
          `<span class="compare-side"><span class="number-tile wide${q.big ? " big-tile" : ""}">${part.text}</span><span class="compare-help" hidden>${q.big ? placeDigits(part.value) : placeChips(Math.floor(part.value / 10), part.value % 10)}</span></span>`;
        return `<div class="compare-row">${side(q.left)}<span class="number-tile hole compare-gap" data-reveal>?</span>${side(q.right)}</div>${listen("Zahlen anhören")}${numberButtons(q.choices, COMPARE_WORDS)}`;
      }
      case "sort": {
        const card = (value) =>
          `<button class="letter-button number-card" data-answer="${value}" aria-label="${value}"><span class="digit-tens">${value.slice(0, -1)}</span><span class="digit-ones">${value.slice(-1)}</span></button>`;
        return `<div class="order-slots number-slots" aria-label="Deine Reihe">${q.order.map((_, i) => `<div class="order-slot" aria-label="Platz ${i + 1}, noch leer"><span>${i + 1}</span></div>`).join("")}</div><p class="sort-direction" aria-hidden="true">${q.reverse ? "groß → klein" : "klein → groß"}</p><div class="order-cards">${q.cards.map(card).join("")}</div>`;
      }
      case "adjacent": {
        const ten = q.kind.startsWith("ten");
        const row =
          q.kind === "between"
            ? tile(q.shown[0]) + tile("", { hole: true }) + tile(q.shown[1])
            : ["after", "tenAbove"].includes(q.kind)
              ? tile(q.number) + tile("", { hole: true, caption: ten ? "Zehner danach" : "danach" })
              : tile("", { hole: true, caption: ten ? "Zehner davor" : "davor" }) + tile(q.number);
        const tens = [];
        for (let n = q.line.from; n <= q.line.to; n += 10) tens.push(n);
        return `<div class="number-row">${row}</div>${listen("Zahl anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${numberLine({ from: q.line.from, to: q.line.to, labels: tens, marker: q.kind === "between" ? null : q.number })}</div>`;
      }
      case "calc": {
        const op = q.minus ? "−" : "+";
        const task = q.fill
          ? `${F(q.a)} ${op} ${gap} = ${F(q.result)}`
          : `${F(q.a)} ${op} ${F(q.b)} = ${gap}`;
        // Tens: rods and cubes. Bigger units: the digit of that place, and
        // when filling up a ten frame where every box is one smaller unit.
        const place = P[Math.log10(q.unit)];
        const step = q.unit / 10;
        const help =
          q.unit === 10
            ? q.fill
              ? tenFrame(q.a % 10)
              : `${blocks(Math.floor(q.a / 10), q.a % 10)}<p>${op} ${q.b / 10} Zehner</p>`
            : q.fill
              ? `${tenFrame((q.a % q.unit) / step)}<p>Jedes Kästchen ist ${F(step)}.</p>`
              : `<p>${Math.floor(q.a / q.unit) % 10} ${place.plural} ${op} ${q.b / q.unit} ${place.plural}</p>`;
        return `<div class="equation">${task}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${help}</div>`;
      }
      case "cross": {
        const task = q.parts.map((part) => (part === null ? gap : part)).join(" ");
        const [first] = q.steps;
        const sign = q.minus ? "−" : "+";
        const low = Math.min(q.a, q.result);
        const high = Math.max(q.a, q.result);
        const from = Math.floor(low / 10) * 10;
        const to = Math.min(100, Math.max(from + 20, Math.ceil(high / 10) * 10));
        const tens = [];
        for (let n = from; n <= to; n += 10) tens.push(n);
        // Two-digit numbers: the first step (tens) as help; else the number line.
        const help = q.op.startsWith("N") && q.op.endsWith("N")
          ? `<p>${q.a} ${sign} ${Math.abs(first)} = ${q.a + first}</p>`
          : numberLine({ from, to, ticks: to - from > 50 ? 5 : 1, labels: tens, marker: q.a });
        return `<div class="equation">${task}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${help}</div>`;
      }
      case "times": {
        if (q.parts) {
          const task = q.parts.map((part) => (part === null ? gap : part)).join(" ");
          const help = q.helpText ? `<p>${q.helpText}</p>` : dotField(q.rows, q.cols);
          return `<div class="equation">${task}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices, q.say || {}, {}, q.say ? "expression" : "")}<div class="math-help" id="math-help" hidden>${help}</div>`;
        }
        if (q.ask === "count" || q.ask === "task")
          return `${dotField(q.rows, q.cols)}${numberButtons(q.choices, q.say || {}, {}, q.ask === "task" ? "expression" : "")}`;
        const known = q.known ? `<p class="equation known">${q.known.text}</p>` : "";
        return `${known}<div class="equation">${q.rows} · ${q.cols} = ${gap}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${dotField(q.rows, q.cols)}</div>`;
      }
      case "blitz": {
        if (q.kind === "terms") {
          const side = (part) =>
            `<span class="compare-side"><span class="number-tile wide term-tile">${part.text}</span><span class="compare-help" hidden><span class="place-chip">= <strong>${part.value}</strong></span></span></span>`;
          return `<div class="compare-row">${side(q.left)}<span class="number-tile hole compare-gap" data-reveal>?</span>${side(q.right)}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices, COMPARE_WORDS)}`;
        }
        const help = q.kind === "chain" ? "" : sumField(q.a, q.b, q.minus);
        return `${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${help}</div>`;
      }
      case "mix":
        return `${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<p class="math-help" id="math-help" hidden></p>`;
      case "abacus": {
        const frame = `<div class="abacus-wrap" id="abacus-frame">${abacusSvg({ rows: q.rows, beads: q.ask === "set" ? 0 : q.beads, add: q.add || 0 })}</div>`;
        const helpBox = '<p class="math-help" id="math-help" hidden></p>';
        if (q.ask === "set") {
          const control = (place, title, noun) =>
            `<div class="abacus-control"><span class="abacus-control-title">${title}</span><span class="place-count" id="count-${place}" hidden></span><span class="place-buttons"><button class="step-button" data-build="${place}" data-step="-1" aria-label="${noun} zurückschieben">−</button><button class="step-button" data-build="${place}" data-step="1" aria-label="${noun} schieben">+</button></span></div>`;
          return `<div class="number-target" aria-hidden="true">${q.number}</div>${listen("Zahl anhören")}${frame}<div class="abacus-controls">${control("tens", "Volle Reihen", "Eine Reihe")}${control("ones", "Kugeln", "Eine Kugel")}</div>${helpBox}<button id="build-done" class="button primary build-done">✓ Fertig</button>`;
        }
        if (q.ask === "task")
          return `${frame}<div class="equation">${gap}</div>${numberButtons(q.choices, q.say, {}, "expression")}${helpBox}`;
        if (q.ask === "toTen")
          return `${frame}${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}${helpBox}`;
        if (q.ask === "pattern") {
          const example = abacusSvg({ rows: q.rows, beads: q.examples[0], mark: q.back ? "take" : "need" });
          return `<div class="number-row">${q.examples.map((n) => tile(n)).join("")}${tile("", { hole: true })}</div>${listen("Regel anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden><div class="abacus-wrap">${example}</div><p id="pattern-note"></p></div>`;
        }
        return `${frame}${numberButtons(q.choices)}${helpBox}`;
      }
      case "packets": {
        const known = q.known ? `<p class="equation known">${q.known.text}</p>` : "";
        const helpBox = '<p class="math-help" id="math-help" hidden></p>';
        if (!q.rows) return `${known}${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}${helpBox}`;
        const rows = q.rows.map((parts) => `<div class="packet-row">${parts.map((part) => (part === null ? gap : part)).join(" ")}</div>`);
        if (q.ask === "fit") rows.push(`<div class="packet-row">${gap}</div>`);
        const answers = q.ask === "fit" ? numberButtons(q.choices, q.say, {}, "expression") : numberButtons(q.choices);
        return `<div class="packet" role="group" aria-label="Päckchen">${rows.join("")}</div>${listen("Päckchen anhören")}${answers}${helpBox}`;
      }
      case "dots":
        return dotsMarkup(q, listen);
      case "complete": {
        // Up to 100 the help is the steps over the next full ten.
        if (q.target > 20)
          return `${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<p class="math-help" id="math-help" hidden></p>`;
        const size = q.target > 10 ? 20 : 10;
        const field = calcField(
          Array.from({ length: size }, (_, i) => (i < q.a ? "full" : i < q.target ? "need" : "off")),
        );
        return `${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${field}</div>`;
      }
      case "double": {
        if (q.ask === "near")
          return `${equation(q.parts)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${mirrorField(q.n, q.n, 1)}</div>`;
        const double = q.ask === "double";
        const half = double ? q.n : q.n / 2;
        const arrow = `<span class="op-arrow"><small>${double ? "das Doppelte" : "die Hälfte"}</small>→</span>`;
        // Up to 100 the help splits tens and ones (q.help) instead of the mirror.
        const help = q.help ? '<p class="math-help" id="math-help" hidden></p>' : `<div class="math-help" id="math-help" hidden>${mirrorField(half, half)}</div>`;
        return `<div class="number-row">${tile(q.n)}${arrow}${tile("", { hole: true })}</div>${listen("Aufgabe anhören")}${numberButtons(q.choices)}${help}`;
      }
      case "family": {
        if (q.known) {
          const name = q.ask === "findSwap" ? "Tauschaufgabe" : "Umkehraufgabe";
          return `<div class="equation">${q.known.text}</div><p class="family-ask"><span>${name}:</span>${gap}</p>${listen("Aufgabe anhören")}${numberButtons(q.choices, q.say, {}, "expression")}<p class="math-help" id="math-help" hidden></p>`;
        }
        const check = q.check
          ? `<p class="equation known">denn ${q.check.map((part) => (part === null ? '<span class="math-gap" data-reveal-copy>?</span>' : part)).join(" ")}</p>`
          : "";
        const help = q.ask === "useSwap" ? sumField(q.b, q.a, false) : sumField(q.s, q.b, true);
        return `${equation(q.parts)}${check}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<div class="math-help" id="math-help" hidden>${help}</div>`;
      }
      case "money": {
        const unitWord = q.unit === "€" ? "Euro" : "Cent";
        const labelled = (choices) =>
          numberButtons(
            choices,
            Object.fromEntries(choices.map((value) => [value, `${value} ${unitWord}`])),
            Object.fromEntries(choices.map((value) => [value, `${value} ${q.unit}`])),
            "money-answer",
          );
        const item = (price) =>
          `<div class="shop-item"><span class="shop-icon" aria-hidden="true">${q.item.icon}</span><span class="price-tag">${price} ${q.unit}</span></div>`;
        if (q.ask === "count") {
          // Help: the same money sorted from big to small, with running totals.
          let sum = 0;
          const sorted = [...q.coins]
            .sort((x, y) => y - x)
            .map((value) => `<span class="money-step">${coin(value, q.unit)}<span>${(sum += value)}</span></span>`)
            .join("");
          return `<div class="purse" role="img" aria-label="Geld">${q.coins.map((value) => coin(value, q.unit)).join("")}</div><div class="math-help money-help" id="math-help" hidden>${sorted}</div>${labelled(q.choices)}`;
        }
        if (q.ask === "pay")
          return `${item(q.price)}<div class="coin-sets">${q.sets.map((set, i) => `<button class="coin-set" data-answer="${set.id}" aria-label="Möglichkeit ${i + 1}: ${set.coins.join(" + ")} ${unitWord}">${set.coins.map((value) => coin(value, q.unit)).join("")}<span class="set-total" hidden>= ${set.total} ${q.unit}</span></button>`).join("")}</div>`;
        const tens = [];
        const from = Math.floor(q.price / 10) * 10;
        for (let n = from; n <= q.paid; n += 10) tens.push(n);
        return `${item(q.price)}<div class="purse paid" role="img" aria-label="Bezahlt">${q.paid === 100 ? coin(1, "€") : coin(50, "ct")}</div>${listen("Aufgabe anhören")}${labelled(q.choices)}<div class="math-help" id="math-help" hidden>${numberLine({ from, to: q.paid, ticks: q.paid - from > 50 ? 5 : 1, labels: tens, marker: q.price })}</div>`;
      }
      case "clock":
        return `${clockFace(q.hour, q.minute)}${numberButtons(q.choices, q.say, {}, "word-answer")}`;
      case "column":
        return `${columnMarkup(q)}${listen("Aufgabe anhören")}${numberButtons(q.choices)}<p class="math-help" id="math-help" hidden></p>`;
      case "units":
        return `<div class="equation unit-task"><span>${q.left}</span><span>=</span>${gap}<span>${q.unit}</span></div>${listen("Aufgabe anhören")}${numberButtons(q.choices)}<p class="math-help" id="math-help" hidden></p>`;
      case "count": {
        const shown =
          q.show === "dice"
            ? `<div class="dice">${q.dice.map(die).join("")}</div>`
            : q.show === "tally"
              ? tally(q.number)
              : q.show === "scatter"
                ? `<div class="scatter" role="img" aria-label="Durcheinander">${q.points.map((point, i) => `<span class="scatter-item" style="left:${point.x}%;top:${point.y}%">${q.icon}<span class="item-n" hidden>${i + 1}</span></span>`).join("")}</div>`
                : frames(q.frames, q.number);
        return `${shown}${numberButtons(q.choices)}`;
      }
      case "more": {
        const side = (name, count) =>
          `<div class="set-box${q.bigSide === name ? " big" : ""}" data-side="${name}"><span class="set-head">${SIDES[name][1]}</span><span class="set-items" role="img" aria-label="${SIDES[name][1]}">${Array.from({ length: count }, () => `<span class="set-item">${q.icon}</span>`).join("")}</span><span class="set-count" hidden>${count}</span></div>`;
        const answers =
          q.kind === "diff"
            ? numberButtons(q.choices)
            : `<div class="answer-choices">${q.choices.map((choice) => `<button class="letter-button side-button" data-answer="${choice}" aria-label="${SIDES[choice][1]}">${SIDES[choice][0]}</button>`).join("")}</div>`;
        return `<div class="set-compare">${side("links", q.left)}${side("rechts", q.right)}</div>${answers}`;
      }
      case "venn": {
        // Two overlapping rings (or one) in a frame; the band below is "outside".
        const one = q.rings.length === 1;
        const [ringA, ringB] = q.rings;
        const zones = one ? ["a", "none"] : ["a", "both", "b", "none"];
        const caption = {
          a: one ? "drin" : `nur ${ringA.label}`,
          b: `nur ${ringB?.label}`,
          both: "beide",
          none: "draußen",
        };
        const aria = {
          a: one ? `In den Kreis ${ringA.label}` : `Nur in den Kreis ${ringA.label}`,
          b: `Nur in den Kreis ${ringB?.label}`,
          both: "In die Mitte, in beide Kreise",
          none: "Nach draußen, in keinen Kreis",
        };
        const place = q.ask === "place";
        const zone = (name) => {
          const inner = `<span class="zone-items">${q.placed
            .filter((x) => x.zone === name)
            .map((x) => `<span class="venn-thing" title="${x.word}">${x.icon}</span>`)
            .join("")}</span><span class="zone-caption"${name === "none" ? "" : " hidden"}>${caption[name]}</span>`;
          return place
            ? `<button class="venn-zone zone-${name}" data-answer="${name}" aria-label="${aria[name]}">${inner}</button>`
            : `<div class="venn-zone zone-${name}">${inner}</div>`;
        };
        const diagram = `<div class="venn${one ? " one" : ""}">${q.rings.map((ring, i) => `<span class="venn-ring ring-${i}"></span><span class="venn-label label-${i}"><span aria-hidden="true">${ring.icon}</span> ${ring.label}</span>`).join("")}${zones.map(zone).join("")}</div>`;
        return place
          ? `<div class="venn-target" aria-hidden="true">${q.item.icon}</div>${diagram}`
          : `${diagram}${numberButtons(q.choices)}`;
      }
      case "graph": {
        const max = Math.max(9, ...q.bars.map((bar) => bar.value));
        const chart = `<div class="bar-chart" role="img" aria-label="${q.topic}: ${q.bars.map((bar) => `${bar.word} ${bar.value}`).join(", ")}">${q.bars
          .map(
            (bar, i) =>
              `<div class="bar-col" data-bar="${i}"><span class="bar-value" hidden>${bar.value}</span><span class="bar-stack">${Array.from({ length: max }, (_, k) => `<span class="bar-box${k < bar.value ? " full" : ""}">${k < bar.value ? `<span class="box-n" hidden>${k + 1}</span>` : ""}</span>`).join("")}</span><span class="bar-icon" aria-hidden="true">${bar.icon}</span><span class="bar-word">${bar.word}</span></div>`,
          )
          .join("")}</div>`;
        const choices = ["most", "least"].includes(q.kind)
          ? pictureButtons(q.choices)
          : numberButtons(q.choices);
        return `<p class="chart-title">${q.topic}</p>${chart}${choices}`;
      }
      default:
        return "";
    }
  }

  // Updates the laid blocks in place, so taps on the +/− buttons are never lost.
  function renderBuilt(root, built, answered) {
    const { tens, ones } = built;
    const pieces = (count, cls) => `<span class="${cls}"></span>`.repeat(count);
    // The bead frame: tens are full rows, ones single beads (at most 99).
    const frame = root.querySelector("#abacus-frame");
    if (frame) {
      frame.innerHTML = abacusSvg({ rows: 10, beads: tens * 10 + ones });
      root.querySelector("#count-tens").textContent = tens;
      root.querySelector("#count-ones").textContent = ones;
      for (const button of root.querySelectorAll("[data-build]")) {
        const value = built[button.dataset.build];
        button.disabled = answered || (button.dataset.step === "1" ? value >= 9 : value <= 0);
      }
      return;
    }
    root.querySelector("#built-tens").innerHTML = `<span class="rods">${pieces(tens, "rod")}</span>`;
    root.querySelector("#built-ones").innerHTML = `<span class="cubes">${pieces(ones, "cube")}</span>`;
    root.querySelector("#count-tens").textContent = tens;
    root.querySelector("#count-ones").textContent = ones;
    for (const button of root.querySelectorAll("[data-build]")) {
      const value = built[button.dataset.build];
      button.disabled = answered || (button.dataset.step === "1" ? value >= 9 : value <= 0);
    }
  }

  // After a right answer the gap shows it (equation, tile, balloon, chart cell).
  function reveal(q, root, value) {
    // Auf einen Blick: the dots come back to compare.
    if (q.mode === "glance") return flash(root, 0);
    if (q.mode === "venn" && q.ask === "place") {
      root
        .querySelector(`[data-answer="${value}"] .zone-items`)
        .insertAdjacentHTML("beforeend", `<span class="venn-thing found">${q.item.icon}</span>`);
      root.querySelector(".venn-target").classList.add("placed");
      return;
    }
    if (q.mode === "column") {
      const digits = [...value].reverse();
      root.querySelectorAll(".col-result").forEach((cell) => {
        cell.textContent = digits[Number(cell.dataset.place)] || "";
        cell.classList.add("found");
      });
      return;
    }
    const target = root.querySelector("[data-reveal]");
    if (!target) return;
    target.textContent = /^\d+$/.test(value) ? F(Number(value)) : value;
    target.classList.add("found");
    // The same number in a second place (13 − 7 = 6, denn 6 + 7 = 13).
    root.querySelectorAll("[data-reveal-copy]").forEach((copy) => {
      copy.textContent = target.textContent;
      copy.classList.add("found");
    });
  }

  /* ---------- Stepped help ---------- */
  function namedPick(q, picked) {
    if (picked == null || q.mode === "build" || q.mode === "lay" || q.start) return null;
    if (["tenfold", "placetable"].includes(q.mode) && /^\d+$/.test(picked))
      return { text: `${F(Number(picked))} passt nicht.`, speech: `${capitalize(W(Number(picked)))} passt nicht.` };
    if (q.mode === "sort")
      return { text: `${picked} ist noch nicht dran.`, speech: `${capitalize(W(Number(picked)))} ist noch nicht dran.` };
    if (q.mode === "compare" || q.kind === "terms")
      return { text: `${picked} passt nicht.`, speech: "Dieses Zeichen passt nicht." };
    if (q.mode === "venn" && q.ask === "place") return same("Da passt es nicht hin.");
    if (SIDES[picked]) return same(`${SIDES[picked][1]} stimmt nicht.`);
    if (q.mode === "money" && q.ask === "pay") return same("Das passt nicht genau.");
    if (q.mode === "money")
      return {
        text: `${picked} ${q.unit} passt nicht.`,
        speech: `${capitalize(W(Number(picked)))} ${q.unit === "€" ? "Euro" : "Cent"} passt nicht.`,
      };
    if (q.say?.[picked]) return { text: `${picked} passt nicht.`, speech: `${capitalize(q.say[picked])} passt nicht.` };
    if (q.mode === "units" && /^\d+$/.test(picked))
      return { text: `${picked} ${q.unit} passt nicht.`, speech: `${capitalize(W(Number(picked)))} passt nicht.` };
    if (/^\d+$/.test(picked))
      return { text: `${F(Number(picked))} passt nicht.`, speech: `${capitalize(W(Number(picked)))} passt nicht.` };
    return same(`${picked} passt nicht.`);
  }
  /*
   * Help in steps, as in the letter games: the wrong pick is named, then a
   * tip; from the second mistake visible help in the task.
   */
  function hint(q, n, picked, root, built) {
    if (PRESCHOOL.includes(q.mode)) return preschoolHint(q, n, picked, root);
    const find = (selector) => root.querySelector(selector);
    const showAll = (selector) =>
      root.querySelectorAll(selector).forEach((element) => {
        element.hidden = false;
      });
    const help = (text) => {
      const element = find("#math-help");
      if (text != null) element.textContent = text;
      element.hidden = false;
    };
    const tip = tipFor(q, n, { find, showAll, help, built, picked });
    const named = namedPick(q, picked);
    return {
      text: [named?.text, tip.text].filter(Boolean).join(" "),
      speech: [named?.speech, tip.speech].filter(Boolean).join(" "),
    };
  }
  function tipFor(q, n, { find, showAll, help, built, picked }) {
    switch (q.mode) {
      case "tenfold":
        return tenfoldTip(q, n, { showAll, help });
      case "placetable":
        return placetableTip(q, n, { find, showAll, help, picked });
      case "lay":
        return layTip(q, n, { showAll, help, built });
      case "bundle":
        if (n === 1) return same("Zähle zuerst die Zehner, dann die Einer.");
        if (n === 2) {
          find(".blocks").classList.add("counting");
          return {
            text: "Zähle die Zehner so: 10, 20, 30 … Dann zähle die Einer dazu.",
            speech: "Zähle die Zehner so: zehn, zwanzig, dreißig. Dann zähle die Einer dazu.",
          };
        }
        help(`${q.tens} Zehner und ${q.ones} Einer`);
        return {
          text: "Schau: So viele Zehner und Einer sind es.",
          speech: `Das sind ${countWord(q.tens)} Zehner und ${countWord(q.ones)} Einer.`,
        };
      case "place":
        return placeTip(q, n, { find, showAll, help });
      case "build":
        return buildTip(q, n, { showAll, help, built });
      case "line":
        if (n === 1)
          return same("Schau, welche Zahl kurz vor dem Ballon steht. Zähle von dort die Striche weiter.");
        find(".number-line").classList.add("helping");
        if (n === 2) return same("Jetzt stehen mehr Zahlen dran. Zähle von der Zahl vor dem Ballon weiter.");
        find(`.number-line [data-n="${q.base}"]`)?.classList.add("base");
        return {
          text: `Fang bei ${q.base} an und zähle die Striche weiter.`,
          speech: `Fang bei ${W(q.base)} an und zähle die Striche weiter.`,
        };
      case "chart":
        if (n === 1) return same("In der Hundertertafel: nach rechts 1 mehr, nach unten 10 mehr.");
        help();
        return same("Schau in die ganze Hundertertafel. Wo stehen die Zahlen?");
      case "steps": {
        if (n === 1)
          return same(
            q.step > 0 ? "Schau: Wie viel kommt jedes Mal dazu?" : "Schau: Wie viel geht jedes Mal weg?",
          );
        showAll(".step-arrow");
        const amount = Math.abs(q.step);
        return {
          text: `Immer ${sign(q.step)} ${F(amount)}.`,
          speech: `Immer ${signWord(q.step)} ${W(amount)}.`,
        };
      }
      case "compare":
        if (q.big) {
          if (n === 1)
            return same(
              "Das Krokodil frisst immer die größere Zahl. Hat eine Zahl mehr Stellen, ist sie größer. Sonst vergleiche von vorne.",
            );
          showAll(".compare-help");
          return same("Vergleiche Stelle für Stelle von vorne. Die erste Stelle, die verschieden ist, entscheidet.");
        }
        if (n === 1)
          return same(
            q.kind === "sum"
              ? "Rechne zuerst aus, wie viel das zusammen ist. Das Krokodil frisst die größere Zahl."
              : "Das Krokodil frisst immer die größere Zahl. Vergleiche zuerst die Zehner.",
          );
        showAll(".compare-help");
        return same("Schau: Wer hat mehr Zehner? Sind die Zehner gleich, dann vergleiche die Einer.");
      case "sort":
        if (n === 1)
          return same(
            q.reverse
              ? "Suche die größte Zahl, die noch übrig ist."
              : "Suche die kleinste Zahl, die noch übrig ist.",
          );
        find(".order-cards").classList.add("marked");
        return same("Schau zuerst auf die Zehner (blau). Sind sie gleich, dann auf die Einer.");
      case "adjacent":
        if (n === 1)
          return q.kind.startsWith("ten")
            ? {
                text: "Nachbarzehner sind volle Zehner: 10, 20, 30 …",
                speech: "Nachbarzehner sind volle Zehner: zehn, zwanzig, dreißig.",
              }
            : same(
                {
                  after: "Danach heißt: 1 mehr.",
                  before: "Davor heißt: 1 weniger.",
                  between: "Die Zahl in der Mitte ist 1 mehr als die linke Zahl.",
                }[q.kind],
              );
        help();
        return same("Schau auf den Zahlenstrahl.");
      case "calc":
        if (q.unit > 10) return bigCalcTip(q, n, { help });
        if (n === 1) {
          if (q.op === "fillUp") return same("Wie viele Einer fehlen bis zum nächsten vollen Zehner?");
          if (q.op === "fillDown") return same("Nimm die Einer weg. Dann bist du beim vollen Zehner.");
          if (q.op.startsWith("N")) return same("Die Einer bleiben gleich. Nur die Zehner ändern sich.");
          return {
            text: `Rechne mit den Zehnern: ${q.a / 10} Zehner ${q.minus ? "minus" : "plus"} ${q.b / 10} Zehner.`,
            speech: `Rechne mit den Zehnern: ${countWord(q.a / 10)} Zehner ${q.minus ? "minus" : "plus"} ${countWord(q.b / 10)} Zehner.`,
          };
        }
        help();
        if (q.fill)
          return same(q.op === "fillUp" ? "Wie viele Kästchen sind noch frei?" : "Wie viele Kästchen sind voll?");
        return same(
          q.minus
            ? "Schau dir die Stangen an. Nimm in Gedanken Zehner weg."
            : "Schau dir die Stangen an. Lege in Gedanken Zehner dazu.",
        );
      case "graph":
        return graphTip(q, n, { find, showAll });
      case "count":
        return countTip(q, n, { find, showAll });
      case "more":
        return moreTip(q, n, { find, showAll });
      case "venn":
        return vennTip(q, n, { find, showAll });
      case "cross":
        return crossTip(q, n, { help });
      case "times":
        return q.parts ? timesMoreTip(q, n, { showAll, help }) : timesTip(q, n, { showAll, help });
      case "column":
        return columnTip(q, n, { showAll, help });
      case "units":
        return unitsTip(q, n, { help });
      case "blitz":
        return blitzTip(q, n, { showAll, help });
      case "mix":
      case "packets":
        return stepsTip(q, n, { help });
      case "abacus":
        return abacusTip(q, n, { find, help, built });
      case "dots":
        return dotsTip(q, { find, help });
      case "complete":
        return q.tip ? stepsTip(q, n, { help }) : completeTip(q, n, { help });
      case "double":
        return q.tip ? stepsTip(q, n, { help }) : doubleTip(q, n, { help });
      case "family":
        return familyTip(q, n, { help });
      case "money":
        return moneyTip(q, n, { showAll, help });
      case "clock":
        return clockTip(q, n, { find, showAll });
      default:
        return same("Versuch es noch einmal.");
    }
  }
  function placeTip(q, n, { find, showAll, help }) {
    if (q.kind === "tens" || q.kind === "ones") {
      if (n === 1) return same("Die Zehner stehen vorne, die Einer hinten.");
      showAll(".place-label");
      find("#place-number").classList.add("marked");
      help();
      return same("Schau ins Zahlenhaus: Links wohnen die Zehner, rechts die Einer.");
    }
    if (q.kind === "bundle") {
      if (n === 1)
        return {
          text: "Aus 10 Einern kann man 1 Zehner bündeln.",
          speech: "Aus zehn Einern kann man einen Zehner bündeln.",
        };
      help();
      return {
        text: "10 Einer sind 1 Zehner. Wie viele Zehner sind es dann?",
        speech: "Zehn Einer sind ein Zehner. Wie viele Zehner sind es dann?",
      };
    }
    if (q.kind === "split") {
      if (n === 1) return same("Zerlegen heißt: die Zehnerzahl plus die Einer.");
      help();
      find("#math-help .blocks").classList.add("counting");
      return q.findTens
        ? {
            text: "Zähle die Stangen: 10, 20, 30 … Das ist die Zehnerzahl.",
            speech: "Zähle die Stangen: zehn, zwanzig, dreißig. Das ist die Zehnerzahl.",
          }
        : same("Zähle die einzelnen Würfel. Das sind die Einer.");
    }
    if (n === 1)
      return same(
        q.kind === "swapped"
          ? "Achtung: Hier kommen die Einer zuerst. Die Zehner schreibt man aber vorne."
          : "Die Zehner schreibt man vorne, die Einer hinten.",
      );
    help();
    return same("Schau dir die Zehner und Einer an. Welche Zahl ist das?");
  }
  function buildTip(q, n, { showAll, help, built }) {
    if (n === 1) return same("Das passt noch nicht. Stimmen die Zehner? Stimmen die Einer?");
    if (n === 2) {
      // Now the laid counts are shown, and Momo says which place is off.
      showAll(".place-count");
      if (q.delta) {
        const amount = Math.abs(q.delta);
        const unit = amount === 10 ? "Zehner" : "Einer";
        const way = q.delta > 0 ? ["mehr", "dazu"] : ["weniger", "weg"];
        return {
          text: `${amount} ${way[0]} heißt: 1 ${unit} ${way[1]}.`,
          speech: `${W(amount)} ${way[0]} heißt: einen ${unit} ${way[1]}.`,
        };
      }
      const place = built.tens !== q.target.tens ? "tens" : "ones";
      const few = built[place] < q.target[place];
      return same(
        `Bei den ${place === "tens" ? "Zehnern" : "Einern"} sind es noch zu ${few ? "wenige" : "viele"}.`,
      );
    }
    help(`${q.number} = ${q.target.tens} Zehner und ${q.target.ones} Einer`);
    return {
      text: "Schau: So viele Zehner und Einer brauchst du.",
      speech: `Du brauchst ${countWord(q.target.tens)} Zehner und ${countWord(q.target.ones)} Einer.`,
    };
  }
  function graphTip(q, n, { find, showAll }) {
    const bar = q.target != null ? q.bars[q.target] : null;
    const [high, low] = q.pair ? q.pair.map((i) => q.bars[i]) : [];
    if (n === 1) {
      if (q.kind === "value")
        return {
          text: `Zähle die Kästchen bei ${bar.icon} ${bar.word}.`,
          speech: `Zähle die Kästchen bei ${bar.word}.`,
        };
      if (q.kind === "most") return same("Die höchste Säule zeigt, was die meisten mögen.");
      if (q.kind === "least") return same("Die niedrigste Säule zeigt, was die wenigsten mögen.");
      if (q.kind === "diff")
        return same(`Vergleiche die Säulen von ${high.word} und ${low.word}. Wie viele Kästchen hat ${high.word} mehr?`);
      return same("Zähle alle Kästchen zusammen.");
    }
    if (q.kind === "value") {
      find(`[data-bar="${q.target}"]`)
        .querySelectorAll(".box-n")
        .forEach((number) => {
          number.hidden = false;
        });
      return same("Zähle mit: 1, 2, 3 …");
    }
    if (q.kind === "diff") {
      // The boxes the higher bar has more light up.
      [...find(`[data-bar="${q.pair[0]}"]`).querySelectorAll(".bar-box.full")]
        .slice(low.value)
        .forEach((box) => box.classList.add("extra"));
      return same("Zähle die hellen Kästchen oben.");
    }
    showAll(".bar-value");
    return same(
      q.kind === "sum" ? "Rechne die Zahlen über den Säulen zusammen." : "Die Zahlen über den Säulen helfen dir.",
    );
  }

  function crossTip(q, n, { help }) {
    const twoDigit = q.op === "N+N" || q.op === "N-N";
    if (n === 1)
      return same(
        twoDigit
          ? "Rechne erst mit den Zehnern, dann mit den Einern."
          : q.minus
            ? "Rechne erst zurück bis zum vollen Zehner, dann weiter."
            : "Rechne erst bis zum vollen Zehner, dann weiter.",
      );
    help();
    const [first, second] = q.steps.map(Math.abs);
    const sign = q.minus ? "−" : "+";
    const word = q.minus ? "minus" : "plus";
    const middle = q.a + q.steps[0];
    return {
      text: `Erst ${q.a} ${sign} ${first} = ${middle}. Dann noch ${second} ${q.minus ? "weg" : "dazu"}.`,
      speech: `Erst ${W(q.a)} ${word} ${W(first)} ist ${W(middle)}. Dann noch ${W(second)} ${q.minus ? "weg" : "dazu"}.`,
    };
  }
  // Calculating with hundreds and thousands: only one place changes.
  function bigCalcTip(q, n, { help }) {
    const place = P[Math.log10(q.unit)];
    const step = q.unit / 10;
    if (n === 1) {
      if (q.op === "fillUp")
        return same(`Wie viel fehlt bis zum nächsten vollen ${place.name}? Zähle in ${F(step)}er-Schritten.`);
      if (q.op === "fillDown") return same(`Nimm so viel weg, dass ein voller ${place.name} übrig bleibt.`);
      if (q.op.startsWith("N")) return same(`Nur die ${place.plural} ändern sich. Die anderen Stellen bleiben gleich.`);
      return {
        text: `Rechne mit den ${place.dativePlural}: ${q.a / q.unit} ${place.plural} ${q.minus ? "minus" : "plus"} ${q.b / q.unit} ${place.plural}.`,
        speech: `Rechne mit den ${place.dativePlural}: ${countWord(q.a / q.unit)} ${place.plural} ${q.minus ? "minus" : "plus"} ${countWord(q.b / q.unit)} ${place.plural}.`,
      };
    }
    help();
    if (q.fill)
      return {
        text: `Jedes Kästchen ist ${F(step)}. ${q.op === "fillUp" ? "Wie viele Kästchen sind noch frei?" : "Wie viele Kästchen sind voll?"}`,
        speech: `Jedes Kästchen ist ${W(step)}. ${q.op === "fillUp" ? "Wie viele Kästchen sind noch frei?" : "Wie viele Kästchen sind voll?"}`,
      };
    return same(`Schau: Rechne nur mit den ${place.dativePlural}.`);
  }
  function timesMoreTip(q, n, { showAll, help }) {
    const [x, , y] = q.parts;
    if (n === 1) {
      if (q.ask === "divide")
        return { text: `Denk an die Malaufgabe: Wie oft passt ${y} in ${x}?`, speech: `Denk an die Malaufgabe: Wie oft passt ${W(y)} in ${W(x)}?` };
      if (q.ask === "missing") return same(`Zähle in ${q.cols}er-Schritten, bis du bei ${q.parts[4]} bist.`);
      if (q.ask === "tens") return same("Rechne zuerst ohne die Null. Dann hänge die Null wieder an.");
      if (q.ask === "split") return same(`Zerlege ${y}: erst die Zehner mal ${x}, dann die Einer mal ${x}.`);
      return same(`Welche Malaufgabe mit ${y} kommt nah an ${x}, aber nicht darüber? Der Rest muss kleiner als ${y} sein.`);
    }
    help();
    if (!q.helpText) {
      showAll(".row-sum");
      return same(`Zähle die Reihen. Jede Reihe hat ${q.cols} Punkte.`);
    }
    return same("Schau auf die Hilfe.");
  }
  function columnTip(q, n, { showAll, help }) {
    if (n === 1)
      return same(
        q.op === "+"
          ? "Fang hinten bei den Einern an. Sind es 10 oder mehr, kommt der Übertrag in die nächste Spalte."
          : "Fang hinten bei den Einern an. Reicht die obere Ziffer nicht, hilft ein Übertrag aus der nächsten Spalte.",
      );
    showAll(".col-carry");
    if (n === 2) return same("Schau: Die kleinen Zahlen über dem Strich sind die Überträge.");
    help(q.first.text);
    return q.first;
  }
  function unitsTip(q, n, { help }) {
    if (n === 1) return q.factQuestion;
    if (n === 2 || !q.steps) {
      help(q.fact.text);
      return { text: `Schau: ${q.fact.text}.`, speech: q.fact.speech };
    }
    help(`${q.fact.text}, also ${q.steps.text}`);
    return { text: `${q.fact.text}. Rechne: ${q.steps.text}.`, speech: `${q.fact.speech} ${q.steps.speech}` };
  }
  function timesTip(q, n, { showAll, help }) {
    const k = q.cols;
    if (n === 1) {
      if (q.ask === "count") return same(`Zähle in Reihen: Jede Reihe hat ${k}.`);
      if (q.ask === "task") return same("Wie viele Reihen sind es? Wie viele Punkte hat eine Reihe?");
      if (q.ask === "neighbor")
        return {
          text: `${q.rows} · ${k} ist eine Reihe ${q.rows > q.core ? "mehr" : "weniger"} als ${q.core} · ${k}.`,
          speech: `${capitalize(W(q.rows))} mal ${W(k)} ist eine Reihe ${q.rows > q.core ? "mehr" : "weniger"} als ${W(q.core)} mal ${W(k)}.`,
        };
      if (q.ask === "swap") return same("Tauschaufgaben haben das gleiche Ergebnis.");
      return same(`Zähle in ${k}er-Schritten: ${k}, ${2 * k}, ${3 * k} …`);
    }
    if (q.ask !== "count" && q.ask !== "task") help();
    showAll(".row-sum");
    return same(
      q.ask === "task"
        ? `Zähle die Reihen. Jede Reihe hat ${k} Punkte.`
        : "Die Zahlen am Rand zählen die Reihen zusammen.",
    );
  }
  // Mental arithmetic: a strategy first, then the twenty field, then the steps.
  const lower = (text) => text.replace(/^./, (x) => x.toLowerCase());
  // Like same(), with the signs as words: "8 + 2 = 10" → "acht plus zwei ist zehn".
  const saidShown = (text) => ({
    text,
    speech: same(text.replace(/ \+ /g, " plus ").replace(/ − /g, " minus ").replace(/ = /g, " ist ")).speech,
  });
  const BLITZ_TIPS = {
    plus01: (q) =>
      q.special === 0 ? "Mit 0 ändert sich nichts." : q.special === 1 ? "Plus 1 ist die Zahl danach." : "Plus 10 ist ein Zehner mehr.",
    plus5: () => "5 ist eine ganze Hand. Zähle von dort weiter.",
    double: () => "Zweimal die gleiche Zahl: Das ist das Doppelte.",
    plus10: () => "Fang mit der größeren Zahl an und zähle weiter.",
    plusTeen: () => "Rechne erst mit den Einern. Der Zehner bleibt.",
    plusCross: () => "Rechne erst bis 10, dann weiter.",
    minus01: (q) => (q.special === 0 ? "Minus 0: Es geht nichts weg." : "Minus 1 ist die Zahl davor."),
    minus5_10: (q) => (q.special === 10 ? "Minus 10: Ein Zehner geht weg." : "Nimm eine ganze Hand weg: 5."),
    minusHalf: (q) =>
      q.sub === "half"
        ? `Denk ans Verdoppeln: Welche Zahl und noch einmal dieselbe Zahl sind ${q.a}?`
        : q.sub === "ten"
          ? `Zerlege die 10: ${q.b} und wie viel sind zusammen 10?`
          : "Nimm alle Einer weg. Was bleibt übrig?",
    minus10: () => "Zähle zurück.",
    minusTeen: (q) => (q.b > 10 ? "Nimm erst den Zehner weg, dann die Einer." : "Rechne erst mit den Einern. Der Zehner bleibt."),
    minusCross: () => "Rechne erst zurück bis 10, dann weiter.",
  };
  function blitzTip(q, n, { showAll, help }) {
    if (q.kind === "terms") {
      if (n === 1) return same("Rechne zuerst beide Seiten aus. Das Krokodil frisst die größere Seite.");
      showAll(".compare-help");
      return same("Schau: So viel ist jede Seite.");
    }
    if (q.kind === "chain") {
      if (n === 1) return same("Rechne von links nach rechts.");
      help(q.first.text);
      return { text: `Erst ${q.first.text}. Dann weiter.`, speech: `Erst ${lower(q.first.speech)}. Dann weiter.` };
    }
    if (n === 1) return same(BLITZ_TIPS[q.kind](q));
    help();
    if (n >= 3 && q.kind === "plusCross") {
      const first = 10 - q.a;
      return saidShown(`Erst ${q.a} + ${first} = 10. Dann noch ${q.b - first} dazu.`);
    }
    if (n >= 3 && q.kind === "minusCross") {
      const first = q.a % 10;
      return saidShown(`Erst ${q.a} − ${first} = 10. Dann noch ${q.b - first} weg.`);
    }
    return same(
      q.minus
        ? "Die durchgestrichenen Punkte gehen weg. Zähle, was übrig bleibt."
        : "Die roten Punkte sind schon da, die blauen kommen dazu. Zähle alle.",
    );
  }
  // Tasks with their own help from core.js: tip, then shown help, then help2.
  function stepsTip(q, n, { help }) {
    if (n === 1) return q.tip;
    const shown = n >= 3 && q.help2 ? q.help2 : q.help;
    help(shown.text);
    // The help box shows the steps; Momo reads them aloud.
    return { text: "Schau auf die Hilfe.", speech: `Schau: ${lower(shown.speech)}` };
  }
  // "4 volle Reihen und 1 Kugel"; spoken (say = W) "vier volle Reihen und eine Kugel".
  const rowsText = (n, say = null) => (n === 1 ? `${say ? "eine" : "1"} volle Reihe` : `${say ? say(n) : n} volle Reihen`);
  const beadsText = (n, say = null) => (n === 1 ? `${say ? "eine" : "1"} Kugel` : `${say ? say(n) : n} Kugeln`);
  const frameParts = (n, say = null) =>
    [Math.floor(n / 10) && rowsText(Math.floor(n / 10), say), n % 10 && beadsText(n % 10, say)].filter(Boolean).join(" und ");
  // Bead frame: count rows first, then row labels, then the counts in words.
  function abacusTip(q, n, { find, help, built }) {
    const labels = () => find("#abacus-frame .abacus")?.classList.add("labeled");
    if (q.ask === "set") {
      if (n === 1) return same("Das passt noch nicht. Stimmen die vollen Reihen? Stimmen die einzelnen Kugeln?");
      find("#count-tens").hidden = false;
      find("#count-ones").hidden = false;
      if (n === 2) {
        const place = built.tens !== q.target.tens ? "tens" : "ones";
        const few = built[place] < q.target[place];
        return same(`Bei den ${place === "tens" ? "vollen Reihen" : "Kugeln"} sind es noch zu ${few ? "wenige" : "viele"}.`);
      }
      help(`${q.number} = ${frameParts(q.number)}`);
      return { text: "Schau: So viel brauchst du.", speech: `Du brauchst ${frameParts(q.number, W)}.` };
    }
    if (q.ask === "pattern") {
      const way = q.back ? "zurück" : "vor";
      const [first, second] = q.examples;
      const ten = q.back ? first - q.k : first + q.k;
      if (n === 1)
        return saidShown(`${first} ${q.back ? "−" : "+"} ${q.k} = ${ten}. Prüfe jede Zahl: Ist es auch ${q.k} ${way} zum Nachbarzehner?`);
      help();
      const note = find("#pattern-note");
      if (n === 2) {
        note.textContent = `${first}: Die leuchtenden Kugeln ${q.back ? "gehen weg" : "kommen dazu"}.`;
        return same("Schau auf den Rechenrahmen und achte auf die Einer.");
      }
      const ones = first % 10;
      note.textContent = `${first} und ${second} haben ${ones} Einer.`;
      return same(`Achte auf die Einer: ${first} und ${second} haben beide ${ones} Einer.`);
    }
    if (q.ask === "toTen") {
      if (n === 1)
        return same(
          q.up
            ? "Schau auf die letzte Reihe: Wie viele Kugeln fehlen noch, bis sie voll ist?"
            : "Schau auf die letzte Reihe: Die Kugeln dort schiebst du zurück.",
        );
      find("#abacus-frame").innerHTML = abacusSvg({ rows: q.rows, beads: q.beads, mark: q.up ? "need" : "take" });
      labels();
      return same("Zähle die leuchtenden Kugeln: 1, 2, 3 …");
    }
    if (q.ask === "task") {
      if (n === 1) return same("Zähle erst alle Kugeln vor den gelben. Dann zähle die gelben Kugeln.");
      labels();
      if (n === 2) return same("Die Zahlen am Rand zählen die vollen Reihen.");
      help(`Gelb: ${beadsText(q.b)}`);
      return same("Wie viele Kugeln sind vor den gelben?");
    }
    // read
    if (n === 1)
      return same(
        q.rows === 2
          ? "Eine volle Reihe sind 10 Kugeln. Zähle dann die einzelnen Kugeln dazu."
          : "Zähle zuerst die vollen Reihen: 10, 20, 30 … Dann die einzelnen Kugeln.",
      );
    labels();
    if (n === 2) return same("Die Zahlen am Rand zählen die vollen Reihen. Zähle die Kugeln danach dazu.");
    help(frameParts(q.beads));
    return { text: "Schau: So viele volle Reihen und Kugeln sind es.", speech: `Das sind ${frameParts(q.beads, W)}.` };
  }
  // Dot pictures: help for the task that is asked now, counted per task.
  function dotsTip(q, { find, help }) {
    const current = find(".dot-task.current");
    const task = q.tasks[Number(current.dataset.task)];
    const misses = Number(current.dataset.miss || 0) + 1;
    current.dataset.miss = misses;
    if (misses === 1) return task.tip;
    help(task.help.text);
    return { text: "Schau auf die Hilfe.", speech: `Schau: ${lower(task.help.speech)}` };
  }
  function completeTip(q, n, { help }) {
    const small = q.target === 20 && q.a < 10;
    if (n === 1)
      return same(
        q.target < 20
          ? `Zähle von ${q.a} weiter bis ${q.target}.`
          : small
            ? "Rechne erst bis 10, dann bis 20."
            : "Wie viele Einer fehlen bis 20?",
      );
    help();
    if (n >= 3 && small) return same(`Bis 10 fehlen ${10 - q.a}. Von 10 bis 20 fehlen noch 10.`);
    return same("Wie viele Kästchen sind noch hell?");
  }
  function doubleTip(q, n, { help }) {
    if (n === 1)
      return saidShown(
        {
          double: `Das Doppelte heißt: ${q.n} + ${q.n}.`,
          half: `Die Hälfte heißt: ${q.n} in zwei gleiche Teile teilen.`,
          near: `Denk an ${q.n} + ${q.n}. Eine Zahl ist 1 größer.`,
        }[q.ask],
      );
    help();
    return same(
      {
        double: "Im Spiegel ist alles doppelt. Zähle die Punkte auf beiden Seiten.",
        half: "Beide Seiten sind gleich groß. Zähle eine Seite.",
        near: "Zähle alle Punkte. Der orange Punkt ist der eine mehr.",
      }[q.ask],
    );
  }
  function familyTip(q, n, { help }) {
    if (q.ask === "findSwap") {
      if (n === 1) return same("Bei der Tauschaufgabe tauschen die zwei Zahlen ihren Platz. Das Plus bleibt.");
      help("Die erste Zahl kommt nach hinten, die zweite nach vorne.");
      return same("Schau: Die Zahlen tauschen den Platz.");
    }
    if (q.ask === "findInverse") {
      if (n === 1)
        return same(
          q.fromPlus
            ? "Die Umkehraufgabe rechnet zurück: Aus plus wird minus."
            : "Die Umkehraufgabe rechnet zurück: Aus minus wird plus.",
        );
      const start = q.fromPlus ? q.s : q.a;
      help(`Fang bei ${start} an.`);
      return same(
        q.fromPlus
          ? `Fang beim Ergebnis ${start} an und nimm ${q.b} wieder weg.`
          : `Fang beim Ergebnis ${start} an und lege ${q.b} wieder dazu.`,
      );
    }
    if (q.ask === "useSwap") {
      if (n === 1) return same("Fang mit der größeren Zahl an. Das ist leichter.");
      help();
      return same(`Zähle von ${q.b} weiter. Die blauen Punkte kommen dazu.`);
    }
    if (n === 1) return same(`Denk an die Plusaufgabe: Welche Zahl plus ${q.b} ist ${q.s}?`);
    help();
    return same("Die durchgestrichenen Punkte gehen weg. Zähle, was übrig bleibt.");
  }
  function moneyTip(q, n, { showAll, help }) {
    if (q.ask === "count") {
      if (n === 1) return same("Fang beim größten Geld an und zähle weiter.");
      help();
      return same("Hier ist das Geld sortiert. Zähle vom größten aus weiter.");
    }
    if (q.ask === "pay") {
      if (n === 1) return same("Rechne bei jeder Reihe das Geld zusammen.");
      showAll(".set-total");
      return same("Welche Reihe ergibt genau den Preis?");
    }
    if (n === 1)
      return {
        text: `Wie viel fehlt von ${q.price} bis ${q.paid}?`,
        speech: `Wie viel fehlt von ${W(q.price)} bis ${W(q.paid)}?`,
      };
    help();
    return same("Zähle auf dem Zahlenstrahl weiter.");
  }
  function clockTip(q, n, { find, showAll }) {
    if (n === 1)
      return same(
        q.kind === "half"
          ? "Halb heißt: noch eine halbe Stunde bis zur nächsten vollen Stunde."
          : "Der kurze Zeiger zeigt die Stunde. Der lange Zeiger zeigt die Minuten.",
      );
    find(".clock").classList.add("helping");
    showAll(".clock-legend");
    if (n === 2) return same("Die kleinen Zahlen außen zeigen die Minuten.");
    const next = (q.hour % 12) + 1;
    return q.minute === 0
      ? { text: `Der kurze Zeiger zeigt genau auf die ${q.hour}.`, speech: `Der kurze Zeiger zeigt genau auf die ${W(q.hour)}.` }
      : {
          text: `Der kurze Zeiger steht zwischen ${q.hour} und ${next}.`,
          speech: `Der kurze Zeiger steht zwischen ${W(q.hour)} und ${W(next)}.`,
        };
  }
  function countTip(q, n, { find, showAll }) {
    if (n === 1)
      return same(
        {
          frame: "Eine volle Reihe hat 5. Ein volles Zehnerfeld hat 10.",
          missing: "Wie viele Kästchen sind noch leer?",
          dice: "Zähle die Augen von beiden Würfeln.",
          tally: "Ein Bündel mit Querstrich sind 5 Striche. Zähle in Fünfern: 5, 10, 15 …",
          scatter: "Zähle langsam und zeige auf jedes Ding.",
        }[q.show],
      );
    if (q.show === "frame") {
      find(".frames").classList.add("helping");
      return same("Zähle in Fünfern und dann weiter.");
    }
    if (q.show === "missing") {
      find(".frames").classList.add("lit");
      return same("Zähle die leeren Kästchen.");
    }
    if (q.show === "dice") {
      showAll(".die-label");
      return same("Rechne: erster Würfel plus zweiter Würfel.");
    }
    if (q.show === "tally") {
      showAll(".tally-label");
      return same("Die Zahlen zeigen, wie viele es bis dahin sind. Zähle die einzelnen Striche dazu.");
    }
    showAll(".item-n");
    return same("Die Zahlen helfen beim Zählen.");
  }
  function moreTip(q, n, { find, showAll }) {
    if (n === 1)
      return same(
        q.kind === "diff"
          ? "Bilde Paare: immer eins links und eins rechts. Wie viele bleiben übrig?"
          : q.bigSide
            ? "Achtung: Groß heißt nicht viel. Zähle genau!"
            : "Zähle beide Seiten genau.",
      );
    // Pairs: the things without a partner light up.
    if (q.bigger !== "gleich")
      [...find(`[data-side="${q.bigger}"]`).querySelectorAll(".set-item")]
        .slice(Math.min(q.left, q.right))
        .forEach((item) => item.classList.add("extra"));
    if (n >= 3) {
      showAll(".set-count");
      return same("Schau auf die Zahlen unter den Seiten.");
    }
    return same(
      q.bigger === "gleich"
        ? "Bilde Paare: Bleibt eins übrig?"
        : "Bilde Paare: Die leuchtenden Dinge haben keinen Partner.",
    );
  }
  function vennTip(q, n, { find, showAll }) {
    const ringB = q.rings[1];
    if (q.ask === "place") {
      if (n === 1) return same(q.rings.map((ring) => ring.ask).join(" "));
      showAll(".zone-caption");
      if (n === 2)
        return same(
          ringB
            ? "Passt es zu beiden, kommt es in die Mitte. Passt es zu keinem, kommt es nach draußen."
            : "Passt es, kommt es in den Kreis. Sonst kommt es nach draußen.",
        );
      return { text: q.explain.text, speech: q.explain.speech };
    }
    const ring = q.rings[q.ring];
    const side = q.ring === 0 ? "a" : "b";
    if (n === 1)
      return same(
        {
          ring: `Zähle alles im Kreis „${ring.label}“ – auch die Dinge in der Mitte!`,
          only: "Nur in einem Kreis heißt: nicht in der Mitte.",
          both: "In beiden Kreisen gleichzeitig heißt: in der Mitte.",
          none: "In keinem Kreis heißt: draußen.",
        }[q.ask],
      );
    const lit = { ring: [side, "both"], only: [side], both: ["both"], none: ["none"] }[q.ask];
    lit.forEach((zone) => find(`.zone-${zone}`).classList.add("lit"));
    return same("Zähle die Dinge in den hellen Feldern.");
  }

  window.WieseMath = { instruction, markup, renderBuilt, renderLaid, layNote, reveal, hint, dotStep, flash };
})();
