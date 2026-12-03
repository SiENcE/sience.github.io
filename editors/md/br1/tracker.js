// Tracker view of a song (Music tab), modelled on the music editor of the Raiden Lynx editor.
// Rows are ticks (frames, 1/60 s; "ticks per row" groups them), columns are lanes: every MIDI channel gets as many lanes
// as it plays notes at once (chords), filled like tracker voices. Cell = note | length (ticks) | instrument.
// Songs are changed in place (the stream keeps its structure): a note's key (note on + its note off), its length
// (the note off moves between its neighbouring events), the instrument of the program change before it. Nothing is
// inserted or deleted. The app passes the song layout (BRE.songLayout) and the edit operations.
(function (root) {
  'use strict';
  const RH = 18, HEAD = 36, ROWW = 6, LW = 13;            // row height, header height, row-number columns, columns per lane
  const FONT = '13px Consolas, "DejaVu Sans Mono", Menlo, monospace';
  const NN = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const DRUM_SHORT = { 0x24: 'BD', 0x29: 'FT', 0x26: 'SD', 0x2D: 'LT', 0x36: 'TB', 0x30: 'MT', 0x2A: 'HH', 0x2C: 'PH', 0x31: 'CR', 0x33: 'RD', 0x2E: 'OH' };
  const DRUM_KEYS = [0x24, 0x26, 0x2A, 0x2C, 0x2E, 0x29, 0x2D, 0x30, 0x31, 0x33, 0x36];   // piano keys Z S X D C … on the drum lane
  const PIANO = { KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
    KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28 };
  const COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#fffac8', '#aaffc3', '#808000'];
  const keyName = k => NN[k % 12] + (Math.floor(k / 12) - 1);
  const fold = k => { while (k < 12) k += 12; while (k >= 0x60) k -= 12; return k; };

  // notes and lanes of a song layout. prog0: the programs of the 16 channels at the song start.
  function model(layout, prog0, rf) {
    const ev = layout.events, prog = prog0.slice(), progEv = new Array(16).fill(-1), notes = [], progs = [];
    let end = 1;
    ev.forEach((e, i) => {
      end = Math.max(end, e.t);
      if (e.kind === 'prog') { prog[e.ch] = e.v; progEv[e.ch] = i; progs.push({ i, t: e.t, ch: e.ch, v: e.v }); }
      if (e.kind !== 'on') return;
      let stop = e.pair >= 0 ? ev[e.pair].t : -1;
      if (stop < 0) for (let j = i + 1; j < ev.length; j++) { const f = ev[j]; if ((f.kind === 'on' && f.ch === e.ch && f.v === e.v) || f.kind === 'loop' || f.kind === 'end') { stop = f.t; break; } }
      if (stop < 0) stop = ev[ev.length - 1].t;
      notes.push({ i, t: e.t, end: Math.max(stop, e.t), ch: e.ch, key: e.v, off: e.pair, prog: prog[e.ch], progEv: progEv[e.ch] });
    });
    // lanes: per channel, a note goes to the first lane that is free at its start
    const chans = [...new Set(notes.map(n => n.ch).concat(progs.map(p => p.ch)))].sort((a, b) => (a === 9) - (b === 9) || a - b);
    const lanes = [];
    for (const ch of chans) {
      const own = [], free = [];
      for (const n of notes.filter(x => x.ch === ch)) {
        let k = free.findIndex(f => f <= n.t);
        if (k < 0) { k = free.length; free.push(0); own.push([]); }
        free[k] = Math.max(n.end, n.t + 1); own[k].push(n);
      }
      if (!own.length) own.push([]);
      own.forEach((list, sub) => lanes.push({ ch, sub, notes: list }));
    }
    const rows = Math.max(1, Math.ceil((end + 1) / rf));
    lanes.forEach(l => {
      l.start = new Map(); l.cover = new Int32Array(rows).fill(-1);
      l.notes.forEach((n, k) => {
        const r = Math.floor(n.t / rf); n.row = r; n.lane = lanes.indexOf(l);
        if (!l.start.has(r)) l.start.set(r, k); else l.start.set(r, l.start.get(r));
        const r1 = Math.max(r, Math.ceil(n.end / rf) - 1);
        for (let q = r; q <= r1 && q < rows; q++) if (l.cover[q] < 0) l.cover[q] = k;
      });
      l.progs = new Map(progs.filter(p => p.ch === l.ch && l.sub === 0).map(p => [Math.floor(p.t / rf), p]));
    });
    return { rf, rows, lanes, notes, progs, end, layout };
  }

  function create(wrap, ops) {
    // ops: { layout(), prog0(), setKey(notes, keyFn), setLen(note, len), lenRange(note), setProg(note, v), maxProg,
    //        play(fromTick), stop(), playing(), muted(ch), toggleMute(ch), select(note), say(text), drumNames }
    const scroller = document.createElement('div'), cvs = document.createElement('canvas'), spacer = document.createElement('div');
    scroller.className = 'trkscroll'; cvs.className = 'trk'; cvs.tabIndex = 0;
    scroller.append(cvs, spacer); wrap.append(scroller);
    const ctx = cvs.getContext('2d');
    let G = null, CW = 8, dpr = 1, queued = false, rf = 1, octave = 4, sel = null, playRow = null, drag = false, clip = null, follow = true;
    const cur = { lane: 0, row: 0, field: 0 };              // field: 0 note, 1 length, 2 instrument

    function rebuild(keepNote) {
      const keep = keepNote === undefined ? noteAt(cur.lane, cur.row) : keepNote;
      G = model(ops.layout(), ops.prog0(), rf);
      if (keep) { const n = G.notes.find(x => x.i === keep.i); if (n) { cur.lane = n.lane; cur.row = n.row; } }
      cur.lane = Math.max(0, Math.min(G.lanes.length - 1, cur.lane)); cur.row = Math.max(0, Math.min(G.rows - 1, cur.row));
      spacer.style.height = (HEAD + G.rows * RH + RH * 4) + 'px';
      resize();
    }
    const noteAt = (lane, row) => { const l = G && G.lanes[lane]; if (!l || row < 0 || row >= G.rows) return null; const k = l.cover[row]; return k >= 0 ? l.notes[k] : null; };
    const startAt = (lane, row) => { const n = noteAt(lane, row); return n && n.row === row ? n : null; };
    function resize() {
      const w = Math.max(100, scroller.clientWidth), h = Math.max(100, scroller.clientHeight);
      dpr = window.devicePixelRatio || 1;
      if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) { cvs.width = Math.round(w * dpr); cvs.height = Math.round(h * dpr); cvs.style.width = w + 'px'; cvs.style.height = h + 'px'; }
      spacer.style.marginTop = (-h) + 'px'; spacer.style.width = Math.ceil((ROWW + (G ? G.lanes.length : 1) * LW) * CW + 20) + 'px';
      draw();
    }
    function requestDraw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } }
    function cellText(n, l) {
      const name = l.ch === 9 ? (DRUM_SHORT[n.key] || 'x' + n.key.toString(16).padStart(2, '0')) + ' ' : keyName(fold(n.key));
      return [name.padEnd(3).slice(0, 3), String(n.end - n.t).padStart(3), l.ch === 9 ? '--' : String(n.prog).padStart(2, '0')];
    }
    function draw() {
      if (!G) return;
      const w = cvs.width / dpr, h = cvs.height / dpr, top = scroller.scrollTop, left = scroller.scrollLeft;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = FONT; ctx.textBaseline = 'middle';
      CW = ctx.measureText('0').width;
      ctx.fillStyle = '#10111a'; ctx.fillRect(0, 0, w, h);
      const first = Math.max(0, Math.floor(top / RH)), last = Math.min(G.rows - 1, Math.floor((top + h - HEAD) / RH));
      const X = c => c * CW - left, s0 = sel ? Math.min(sel.a, sel.b) : -1, s1 = sel ? Math.max(sel.a, sel.b) : -1;
      const sec = Math.max(1, Math.round(60 / rf));
      for (let r = first; r <= last; r++) {
        const y = HEAD + r * RH - top;
        ctx.fillStyle = r % sec === 0 ? '#23284a' : r % 4 === 0 ? '#181b2e' : '#12141f'; ctx.fillRect(0, y, w, RH);
        if (playRow === r) { ctx.fillStyle = 'rgba(255,220,80,.28)'; ctx.fillRect(0, y, w, RH); }
        ctx.fillStyle = r % sec === 0 ? '#aab' : '#556'; ctx.fillText(String(r * rf).padStart(5, ' '), X(0), y + RH / 2);
        G.lanes.forEach((l, li) => {
          const x0 = ROWW + li * LW, col = COLORS[l.ch], muted = ops.muted(l.ch), k = l.cover[r];
          const p = l.progs.get(r);
          if (sel && sel.lane === li && r >= s0 && r <= s1) { ctx.fillStyle = 'rgba(110,130,255,.28)'; ctx.fillRect(X(x0) - 2, y, (LW - 1) * CW, RH); }
          if (p) { ctx.fillStyle = '#d8c070'; ctx.globalAlpha = muted ? 0.35 : 1; ctx.fillText('i' + String(p.v).padStart(2, '0'), X(x0 + 8), y + RH / 2); ctx.globalAlpha = 1; }
          if (k < 0) return;
          const n = l.notes[k], start = n.row === r;
          ctx.globalAlpha = muted ? 0.35 : 1;
          ctx.fillStyle = col; ctx.fillRect(X(x0) - 4, y + (start ? 2 : 0), 2, RH - (start ? 2 : 0));
          if (start) {
            const [a, b, c] = cellText(n, l), more = (l.notes[k + 1] && l.notes[k + 1].row === r) ? '+' : '';
            ctx.fillStyle = n.off < 0 ? '#ffb347' : '#e8ecff'; ctx.fillText(a + more, X(x0), y + RH / 2);
            ctx.fillStyle = '#9fd49f'; ctx.fillText(b, X(x0 + 4), y + RH / 2);
            if (!p) { ctx.fillStyle = '#b79ad8'; ctx.fillText(c, X(x0 + 8), y + RH / 2); }
          } else { ctx.fillStyle = col; ctx.globalAlpha = muted ? 0.15 : 0.4; ctx.fillText('·', X(x0 + 1), y + RH / 2); }
          ctx.globalAlpha = 1;
        });
      }
      // cursor
      if (G.lanes.length) {
        const y = HEAD + cur.row * RH - top, fx = [[0, 3], [4, 3], [8, 2]][cur.field], x = X(ROWW + cur.lane * LW + fx[0]);
        ctx.fillStyle = 'rgba(120,150,255,.5)'; ctx.fillRect(x - 2, y, fx[1] * CW + 4, RH);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(x - 1.5, y + 0.5, fx[1] * CW + 3, RH - 1);
        const n = noteAt(cur.lane, cur.row);
        if (n && n.row !== cur.row) { ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(X(ROWW + cur.lane * LW) - 4, HEAD + n.row * RH - top, 3, RH); }
      }
      // header
      ctx.fillStyle = '#272a3d'; ctx.fillRect(0, 0, w, HEAD);
      ctx.fillStyle = '#99a'; ctx.fillText(tx('tick'), X(0.5), HEAD / 2 - 7); ctx.fillStyle = '#667'; ctx.fillText('÷' + rf, X(0.5), HEAD / 2 + 8);
      G.lanes.forEach((l, li) => {
        const x0 = X(ROWW + li * LW), muted = ops.muted(l.ch);
        ctx.globalAlpha = muted ? 0.3 : 1;
        ctx.fillStyle = COLORS[l.ch]; ctx.fillRect(x0 - 4, HEAD - 3, (LW - 1) * CW, 3);
        ctx.fillStyle = '#dde'; ctx.fillText((l.ch === 9 ? tx('drums') : 'ch ' + l.ch) + (l.sub ? ' ' + String.fromCharCode(97 + l.sub) : '') + (muted ? ' ' + tx('(muted)') : ''), x0, HEAD / 2 - 7);
        ctx.fillStyle = '#889'; ctx.fillText(tx('Not Len In'), x0, HEAD / 2 + 8);
        ctx.globalAlpha = 1;
      });
      ctx.strokeStyle = '#444'; ctx.beginPath(); ctx.moveTo(0, HEAD + 0.5); ctx.lineTo(w, HEAD + 0.5); ctx.stroke();
      if (!G.lanes.length || !G.notes.length) { ctx.fillStyle = '#99a'; ctx.fillText(tx('This song has no notes (the silence song: program changes only).'), 20, HEAD + 30); }
    }
    const tx = s => (root.BRI ? root.BRI.tx(s) : s);

    // ------------------------------------------------------------ cursor and selection
    function ensureVisible() {
      const h = scroller.clientHeight - HEAD, y = cur.row * RH;
      if (y < scroller.scrollTop) scroller.scrollTop = y; else if (y + RH > scroller.scrollTop + h) scroller.scrollTop = y + RH - h;
      const x = (ROWW + cur.lane * LW) * CW, wv = scroller.clientWidth;
      if (x < scroller.scrollLeft + ROWW * CW) scroller.scrollLeft = Math.max(0, x - ROWW * CW); else if (x + LW * CW > scroller.scrollLeft + wv) scroller.scrollLeft = x + LW * CW - wv;
    }
    function moveTo(lane, row, field, extend) {
      if (!G || !G.lanes.length) return;
      lane = (lane + G.lanes.length) % G.lanes.length; row = Math.max(0, Math.min(G.rows - 1, row));
      if (extend) { if (!sel || sel.lane !== cur.lane) sel = { lane: cur.lane, a: cur.row, b: cur.row }; sel.b = row; lane = cur.lane; } else sel = null;
      cur.lane = lane; cur.row = row; if (field !== undefined) cur.field = field;
      ensureVisible(); requestDraw(); ops.select(noteAt(cur.lane, cur.row));
    }
    // the notes the next edit applies to: the selection, else the note under the cursor
    function targets() {
      const out = [];
      if (sel && sel.a !== sel.b) { for (let r = Math.min(sel.a, sel.b); r <= Math.max(sel.a, sel.b); r++) { const n = startAt(sel.lane, r); if (n) out.push(n); } }
      else { const n = noteAt(cur.lane, cur.row); if (n) out.push(n); }
      return out;
    }
    function nextNote(n) { const l = G.lanes[n.lane]; return l.notes[l.notes.indexOf(n) + 1] || null; }
    function advance() { const n = noteAt(cur.lane, cur.row), nx = n && nextNote(n); if (nx) { cur.row = nx.row; sel = null; ensureVisible(); } }

    // ------------------------------------------------------------ editing (through the app: E_.set of kind 'music')
    function enterNote(semi) {
      const n = noteAt(cur.lane, cur.row); if (!n) return;
      const lane = G.lanes[cur.lane];
      let key;
      if (lane.ch === 9) { if (semi >= DRUM_KEYS.length) return; key = DRUM_KEYS[semi]; }
      else key = (octave + 1) * 12 + semi;
      if (key > 127) return;
      ops.setKey([n], () => key); advance(); ops.select(noteAt(cur.lane, cur.row));
    }
    function transpose(semi) {
      const t = targets().filter(n => n.ch !== 9 && n.key + semi >= 0 && n.key + semi <= 127);
      if (t.length) ops.setKey(t, n => n.key + semi);
      ops.say(tx('Transposed') + ' ' + t.length + ' ' + tx('notes by') + ' ' + semi);
    }
    function bump(d) {
      const n = noteAt(cur.lane, cur.row); if (!n) return;
      if (cur.field === 0) { if (n.ch !== 9) { const k = n.key + d; if (k >= 0 && k <= 127) ops.setKey([n], () => k); } else { const j = DRUM_KEYS.indexOf(n.key); ops.setKey([n], () => DRUM_KEYS[((j < 0 ? 0 : j + d) + DRUM_KEYS.length) % DRUM_KEYS.length]); } }
      else if (cur.field === 1) { const [lo, hi] = ops.lenRange(n), len = n.end - n.t + d * rf; if (len >= lo && len <= hi) ops.setLen(n, len); else ops.say(tx('length') + ' ' + lo + '–' + hi + ' ' + tx('ticks') + ' ' + tx('(the note off stays between its neighbouring events)')); }
      else if (cur.field === 2) { if (n.progEv < 0 || n.ch === 9) ops.say(tx('no program change before this note: the channel plays its default instrument')); else { const v = n.prog + d; if (v >= 0 && v < ops.maxProg) ops.setProg(n, v); } }
    }
    function copy() { const t = targets(); if (!t.length) return; clip = t.map(n => n.key); ops.say(tx('Copied') + ' ' + clip.length + ' ' + tx('notes')); }
    function paste() {
      if (!clip) return;
      let n = noteAt(cur.lane, cur.row); const list = [];
      for (const k of clip) { if (!n) break; list.push([n, k]); n = nextNote(n); }
      if (list.length) { const m = new Map(list.map(([x, k]) => [x.i, k])); ops.setKey(list.map(x => x[0]), x => m.get(x.i)); }
      ops.say(tx('Pasted') + ' ' + list.length + ' ' + tx('notes'));
    }

    // ------------------------------------------------------------ playback
    function setPlayTick(t) {
      if (t === null) { playRow = null; requestDraw(); return; }
      const r = Math.max(0, Math.min(G.rows - 1, Math.floor(t / rf)));
      if (r === playRow) return;
      playRow = r;
      if (follow) { const y = r * RH, st = scroller.scrollTop, h = scroller.clientHeight - HEAD; if (y < st || y > st + h - RH * 3) scroller.scrollTop = Math.max(0, y - h / 3); }
      requestDraw();
    }

    // ------------------------------------------------------------ input
    function onKey(e) {
      if (!G) return;
      const k = e.key;
      if (e.altKey) return;
      if (e.ctrlKey || e.metaKey) {
        if (k === 'c') copy(); else if (k === 'v') paste();
        else if (k === 'ArrowUp' || k === 'ArrowDown') transpose((k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1));
        else if (k === 'a') { sel = { lane: cur.lane, a: 0, b: G.rows - 1 }; requestDraw(); }
        else return;
        e.preventDefault(); return;
      }
      let used = true;
      switch (k) {
        case 'ArrowUp': moveTo(cur.lane, cur.row - 1, undefined, e.shiftKey); break;
        case 'ArrowDown': moveTo(cur.lane, cur.row + 1, undefined, e.shiftKey); break;
        case 'PageUp': moveTo(cur.lane, cur.row - 16, undefined, e.shiftKey); break;
        case 'PageDown': moveTo(cur.lane, cur.row + 16, undefined, e.shiftKey); break;
        case 'Home': moveTo(cur.lane, 0, undefined, e.shiftKey); break;
        case 'End': moveTo(cur.lane, G.rows - 1, undefined, e.shiftKey); break;
        case 'ArrowLeft': if (cur.field > 0) moveTo(cur.lane, cur.row, cur.field - 1); else moveTo(cur.lane - 1, cur.row, 2); break;
        case 'ArrowRight': if (cur.field < 2) moveTo(cur.lane, cur.row, cur.field + 1); else moveTo(cur.lane + 1, cur.row, 0); break;
        case 'Tab': moveTo(cur.lane + (e.shiftKey ? -1 : 1), cur.row, 0); break;
        case ' ': if (ops.playing()) ops.stop(); else ops.play(cur.row * rf); break;
        case 'Enter': ops.play(0); break;
        case 'Escape': sel = null; ops.stop(); requestDraw(); break;
        case 'Delete': case 'Backspace': {
          const n = noteAt(cur.lane, cur.row);
          if (n && n.ch === 9 && cur.field === 0) { ops.setKey(targets().filter(x => x.ch === 9), () => 0); advance(); }
          else ops.say(tx('Notes cannot be deleted (the song is changed in place); on the drum lane Delete sets "no drum" (key 0).'));
          break;
        }
        case '+': case '=': bump(1); break;
        case '-': bump(-1); break;
        default:
          if (/^F[2-7]$/.test(k)) { octave = +k.slice(1); if (ops.octave) ops.octave(octave); break; }
          if (cur.field === 0 && !e.shiftKey && e.code in PIANO) { enterNote(PIANO[e.code]); break; }
          used = false;
      }
      if (used) e.preventDefault();
    }
    function hit(e) {
      const b = cvs.getBoundingClientRect(), x = e.clientX - b.left + scroller.scrollLeft, y = e.clientY - b.top;
      const col = Math.floor(x / CW), lane = Math.floor((col - ROWW) / LW), c = (col - ROWW) - lane * LW;
      return { header: y < HEAD, lane, field: c < 4 ? 0 : c < 8 ? 1 : 2, row: Math.floor((y - HEAD + scroller.scrollTop) / RH) };
    }
    cvs.addEventListener('keydown', onKey);
    cvs.addEventListener('mousedown', e => {
      cvs.focus(); const q = hit(e); if (!G || q.lane < 0 || q.lane >= G.lanes.length) return;
      if (q.header) { ops.toggleMute(G.lanes[q.lane].ch); requestDraw(); return; }
      if (q.row < 0 || q.row >= G.rows) return;
      cur.lane = q.lane; cur.row = q.row; cur.field = q.field;
      sel = e.shiftKey && sel ? Object.assign(sel, { b: q.row }) : { lane: q.lane, a: q.row, b: q.row };
      drag = true; requestDraw(); ops.select(noteAt(cur.lane, cur.row)); e.preventDefault();
    });
    window.addEventListener('mousemove', e => { if (!drag) return; const q = hit(e), row = Math.max(0, Math.min(G.rows - 1, q.row)); if (sel && row !== sel.b) { sel.b = row; cur.row = row; requestDraw(); } });
    window.addEventListener('mouseup', () => { if (drag) { drag = false; if (sel && sel.a === sel.b) sel = null; requestDraw(); } });
    cvs.addEventListener('dblclick', () => ops.play(cur.row * rf));
    scroller.addEventListener('scroll', requestDraw);
    if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(scroller); else window.addEventListener('resize', resize);

    return {
      rebuild, draw: requestDraw, setPlayTick, focus: () => cvs.focus(),
      setRf(v) { const n = noteAt(cur.lane, cur.row); rf = v; rebuild(n); ensureVisible(); },
      setOctave(v) { octave = v; }, setFollow(v) { follow = v; },
      goNote(i) { const n = G.notes.find(x => x.i === i); if (n) { cur.lane = n.lane; cur.row = n.row; sel = null; ensureVisible(); requestDraw(); ops.select(n); } },
      state: () => ({ cur: Object.assign({}, cur), sel, rf, rows: G && G.rows, lanes: G && G.lanes.map(l => [l.ch, l.sub, l.notes.length]), octave, playRow }),
      key: onKey, noteAt: (l, r) => noteAt(l === undefined ? cur.lane : l, r === undefined ? cur.row : r), go: (l, r, f) => moveTo(l, r, f),
    };
  }
  const api = { create, model, keyName, fold, DRUM_KEYS, DRUM_SHORT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRTRK = api;
})(typeof self !== 'undefined' ? self : this);
