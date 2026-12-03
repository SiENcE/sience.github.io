// Song viewer (piano roll over all 8 tracks, estimated play position) and the lists of samples and instruments with
// WAV export / audition. Data layer: song.js (tools/songs.py), sound hardware: musictab.js + spc.js.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const G = root.SRSONG, A = root.SRA;
  let ctx = null, rom = null, audio = null;
  let song = null, songNo = 0, active = false, raf = 0;
  const view = { x0: 0, ppt: 0.15 };              // first visible tick, pixels per tick
  const shown = new Array(8).fill(true);
  let played = 0, playingSong = 0;                  // frames at 32 kHz consumed since the song was started
  let ram = null, ramKey = '';
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  const COLORS = i => 'hsl(' + (i * 47 + 10) + ',75%,62%)';
  const LEFT = 46, TOP = 20;

  function reset(r) { rom = r; audio = new A.Audio(rom); song = null; songNo = 0; ram = null; ramKey = ''; renderLists(); }

  // ---- piano roll
  function show(n) {
    if (!rom) return;
    songNo = n;
    song = G.parseSong(audio.aram(n), n);
    view.x0 = 0;
    $('svTitle').textContent = tx('song') + ' ' + n + ' – ' + song.tracks.reduce((a, t) => a + t.notes.length, 0) + ' ' + tx('notes') + ', ' + song.seconds.toFixed(1) + ' s, ' + tx('tempo') + ' ' + song.tempo;
    const box = $('svTracks');
    box.textContent = '';
    song.tracks.forEach((t, i) => {
      const l = document.createElement('label');
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = shown[i]; c.onchange = () => { shown[i] = c.checked; draw(); };
      const sp = document.createElement('span'); sp.style.cssText = 'display:inline-block;width:10px;height:10px;margin:0 3px 0 4px;background:' + COLORS(i);
      l.append(c, sp, document.createTextNode(t.notes.length ? i + ' (' + t.notes.length + ')' : i + ' –'));
      l.title = tx('track') + ' ' + i + ', ' + tx('voice mask') + ' $' + hex(t.mask, 2);
      box.appendChild(l);
    });
    fitZoom();
    draw();
  }
  function fitZoom() {
    const c = $('sv');
    if (song && c.width > LEFT + 50) view.ppt = Math.max(0.01, (c.width - LEFT - 10) / Math.max(1, song.ticks));
  }
  const semis = pb => (pb >> 4) * 12 + Math.min(pb & 15, 11);

  function layout() {
    let lo = 1e9, hi = -1;
    for (const t of song.tracks) for (const n of t.notes) { const s = semis(n.pitch); if (s < lo) lo = s; if (s > hi) hi = s; }
    if (hi < 0) { lo = 36; hi = 60; }
    lo = Math.floor(lo / 12) * 12; hi = Math.ceil((hi + 1) / 12) * 12 - 1;
    const c = $('sv'), rows = hi - lo + 1, rowH = Math.max(3, Math.min(12, (c.height - TOP - 6) / rows));
    return { lo, hi, rowH };
  }
  function draw() {
    raf = 0;
    const c = $('sv');
    if (!active || !song) return;
    const g = c.getContext('2d'), W = c.width, H = c.height, L = layout();
    g.fillStyle = '#10111a'; g.fillRect(0, 0, W, H);
    // octave lanes and labels
    g.font = '10px system-ui'; g.textBaseline = 'middle';
    for (let s = L.lo; s <= L.hi; s++) {
      const y = TOP + (L.hi - s) * L.rowH;
      if (s % 12 === 0) { g.fillStyle = '#6a6f90'; g.fillText('C' + (s / 12), 6, y - L.rowH / 2 + 1); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(LEFT, y, W - LEFT, 1); }
      else if ([1, 3, 6, 8, 10].includes(s % 12)) { g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(LEFT, y - L.rowH, W - LEFT, L.rowH); }
    }
    // measures: a pattern is 96 ticks
    const t0 = view.x0, t1 = view.x0 + (W - LEFT) / view.ppt;
    const step = view.ppt * 96 < 14 ? 96 * Math.ceil(14 / (view.ppt * 96)) : 96;
    g.textBaseline = 'alphabetic';
    const labelStep = 96 * Math.max(1, Math.ceil(46 / (view.ppt * 96)));    // a time label about every 46 px
    for (let t = Math.floor(t0 / step) * step; t <= t1; t += step) {
      const x = LEFT + (t - t0) * view.ppt;
      if (x < LEFT) continue;
      g.fillStyle = t % (96 * 4) === 0 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)';
      g.fillRect(x, TOP, 1, H - TOP);
      if (t % labelStep === 0) { g.fillStyle = '#99a'; g.fillText((t * song.secondsPerTick).toFixed(0) + 's', x + 2, 12); }
    }
    // notes
    for (let i = 0; i < 8; i++) {
      if (!shown[i]) continue;
      for (const n of song.tracks[i].notes) {
        const dur = n.dur === null ? 6 : n.dur, x = LEFT + (n.tick - t0) * view.ppt, w = Math.max(2, dur * view.ppt);
        if (x + w < LEFT || x > W) continue;
        const y = TOP + (L.hi - semis(n.pitch)) * L.rowH;
        g.globalAlpha = 0.35 + 0.65 * n.vel / 15;
        g.fillStyle = COLORS(i);
        g.fillRect(Math.max(x, LEFT), y - L.rowH + 1, Math.min(w, x + w - LEFT), Math.max(2, L.rowH - 1));
      }
    }
    g.globalAlpha = 1;
    // play position (estimated: frames consumed / tick length; the driver is not asked)
    if (playingSong === songNo && song.ticks) {
      const tick = (played / 32000 / song.secondsPerTick) % song.ticks, x = LEFT + (tick - t0) * view.ppt;
      if (x >= LEFT && x <= W) { g.fillStyle = '#fff'; g.fillRect(x, TOP, 2, H - TOP); }
      raf = requestAnimationFrame(draw);
    }
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };

  function noteAt(mx, my) {
    const L = layout();
    let best = null;
    for (let i = 0; i < 8; i++) {
      if (!shown[i]) continue;
      for (const n of song.tracks[i].notes) {
        const x = LEFT + (n.tick - view.x0) * view.ppt, w = Math.max(2, (n.dur === null ? 6 : n.dur) * view.ppt), y = TOP + (L.hi - semis(n.pitch)) * L.rowH - L.rowH + 1;
        if (mx >= x && mx <= x + w && my >= y && my <= y + Math.max(2, L.rowH)) best = { n, track: i };
      }
    }
    return best;
  }

  function resize() {
    const c = $('sv'), r = $('songwrap').getBoundingClientRect();
    c.width = Math.max(200, Math.floor(r.width)); c.height = Math.max(120, Math.floor(r.height));
    if (song) { fitZoom(); redraw(); }
  }
  function viewOn(on) {
    active = on;
    $('mapcol').classList.toggle('song', on);
    $('songwrap').hidden = !on;
    $('songtools').hidden = !on;
    if (!on) return;
    resize();
    if (!song && rom) show(songNo || 7);
    redraw();
  }

  // ---- samples and instruments
  function memory() {
    const key = $('svMem').value;
    if (ram && ramKey === key) return ram;
    let r;
    if (key.startsWith('set')) {
      r = audio.aram(0);
      const p = audio.record(0, parseInt(key.slice(3), 16));
      if (p !== null) { const b = audio.blob(p); r.set(b.data || b[1], b.dest !== undefined ? b.dest : b[0]); }
    } else r = audio.aram(+key.slice(4) || 0);
    ram = r; ramKey = key;
    return r;
  }
  function renderLists() {
    if (!audio || !$('muSamples')) return;
    const sel = $('svMem');
    if (!sel.options.length) {
      sel.innerHTML = '<option value="song0">' + tx('base samples') + '</option>' +
        audio.sfxTable().filter(e => e.set).map(e => '<option value="set' + hex(e.set, 2) + '">' + tx('sound set') + ' $' + hex(e.set, 2) + '</option>').filter((v, i, a) => a.indexOf(v) === i).join('') +
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => '<option value="song' + n + '">' + tx('song') + ' ' + n + ' (+ ' + tx('its sets') + ')</option>').join('');
      sel.onchange = () => { ram = null; renderLists(); };
    }
    const m = memory();
    const sm = G.samples(m), ins = G.instruments(m);
    const tb = $('muSamples');
    tb.textContent = '';
    for (const s of sm) {
      const tr = document.createElement('tr');
      const td = v => { const c = document.createElement('td'); c.textContent = v; return c; };
      tr.append(td(s.index), td(s.empty ? '–' : '$' + hex(s.start, 4)), td(s.empty ? '' : (s.blocks * 16 / 32).toFixed(0) + ' ms'), td(s.empty ? '' : s.loopFlag ? tx('loop') + ' +' + ((s.loop - s.start) / 9 * 16) : ''));
      const wc = document.createElement('td');
      if (!s.empty) {
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 18; wc.appendChild(cv);
        const d = G.brrDecode(m, s.start).pcm, g = cv.getContext('2d');
        g.fillStyle = '#10111a'; g.fillRect(0, 0, 64, 18); g.strokeStyle = '#7cf'; g.beginPath();
        for (let x = 0; x < 64; x++) {
          let lo = 0, hi = 0;
          const a = Math.floor(x * d.length / 64), b = Math.max(a + 1, Math.floor((x + 1) * d.length / 64));
          for (let k = a; k < b; k++) { if (d[k] < lo) lo = d[k]; if (d[k] > hi) hi = d[k]; }
          g.moveTo(x + .5, 9 - hi / 32768 * 9); g.lineTo(x + .5, 9 - lo / 32768 * 9);
        }
        g.stroke();
      }
      const bc = document.createElement('td');
      if (!s.empty) {
        const p = document.createElement('button'); p.textContent = '▶'; p.title = tx('play'); p.onclick = () => playSample(m, s);
        const w = document.createElement('button'); w.textContent = 'WAV'; w.title = tx('save as WAV (32 kHz, with loop)'); w.onclick = () => saveWav(m, s);
        bc.append(p, w);
      }
      tr.append(wc, bc);
      tb.appendChild(tr);
    }
    const ib = $('muInst');
    ib.textContent = '';
    for (const i of ins) {
      const tr = document.createElement('tr');
      const td = v => { const c = document.createElement('td'); c.textContent = v; return c; };
      const adsr = (i.adsr1 & 0x80) ? 'A' + (i.adsr1 & 15) + ' D' + ((i.adsr1 >> 4) & 7) + ' S' + (i.adsr2 >> 5) + ' R' + (i.adsr2 & 31) : 'GAIN ' + hex(i.gain, 2);
      tr.append(td(i.index), td(i.srcn), td(adsr), td('$' + hex(i.flags, 2)));
      const bc = document.createElement('td');
      const p = document.createElement('button'); p.textContent = '▶'; p.title = tx('play this instrument through the game driver');
      p.onclick = () => ctx.playInstrument(i.index, +$('svPitch').value);
      bc.appendChild(p); tr.appendChild(bc);
      ib.appendChild(tr);
    }
  }
  function closeCtx(ac) { try { const p = ac.close(); if (p && p.catch) p.catch(() => { /* already closed */ }); } catch (e) { /* closed */ } }
  function playSample(m, s) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    const ac = new AC({ sampleRate: 32000 }), d = G.brrDecode(m, s.start).pcm;
    const buf = ac.createBuffer(1, d.length, 32000), ch = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) ch[i] = d[i] / 32768;
    const src = ac.createBufferSource(); src.buffer = buf;
    if (s.loopFlag) { src.loop = true; src.loopStart = (s.loop - s.start) / 9 * 16 / 32000; src.loopEnd = d.length / 32000; src.start(); setTimeout(() => { try { src.stop(); } catch (e) { /* ended */ } closeCtx(ac); }, 2500); }
    else { src.start(); src.onended = () => closeCtx(ac); }
    src.connect(ac.destination);
  }
  function saveWav(m, s) {
    const d = G.brrDecode(m, s.start).pcm;
    const loop = s.loopFlag ? [(s.loop - s.start) / 9 * 16, d.length] : null;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([G.wavBytes(d, 32000, loop)], { type: 'audio/wav' }));
    a.download = 'shadowrun_sample_' + String(s.index).padStart(2, '0') + '.wav';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function init(c) {
    ctx = c;
    const cv = $('sv');
    let drag = null;
    cv.onwheel = e => {
      if (!song) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left;
      if (e.ctrlKey || e.altKey) {
        const tick = view.x0 + (mx - LEFT) / view.ppt, k = Math.exp(-e.deltaY * 0.0015);
        view.ppt = Math.max(0.005, Math.min(3, view.ppt * k)); view.x0 = tick - (mx - LEFT) / view.ppt;
      } else view.x0 += (e.deltaY + e.deltaX) / view.ppt;
      view.x0 = Math.max(0, Math.min(Math.max(0, song.ticks - 50), view.x0));
      redraw();
    };
    cv.onmousedown = e => { drag = { x: e.clientX, x0: view.x0 }; };
    window.addEventListener('mouseup', () => { drag = null; });
    cv.onmousemove = e => {
      if (!song) return;
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      if (drag) { view.x0 = Math.max(0, Math.min(Math.max(0, song.ticks - 50), drag.x0 - (e.clientX - drag.x) / view.ppt)); redraw(); return; }
      const h = noteAt(mx, my);
      if (h) ctx.status(tx('track') + ' ' + h.track + ': ' + G.pitchName(h.n.pitch) + ', ' + tx('tick') + ' ' + h.n.tick + ' (' + (h.n.tick * song.secondsPerTick).toFixed(2) + ' s), ' + (h.n.dur === null ? tx('not released') : h.n.dur + ' ' + tx('ticks')) + ', ' + tx('instrument') + ' ' + h.n.inst + ', ' + tx('velocity') + ' ' + h.n.vel);
    };
    $('svFit').onclick = () => { view.x0 = 0; fitZoom(); redraw(); };
    $('svPlay').onclick = () => { if (songNo) ctx.playSong(songNo); };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (active) resize(); }).observe($('songwrap'));
    $('svPitch').innerHTML = [0x27, 0x37, 0x47, 0x57].map(p => '<option value="' + p + '"' + (p === 0x37 ? ' selected' : '') + '>' + G.pitchName(p) + '</option>').join('');
  }
  function onPlay(n) { playingSong = n; played = 0; if (active && n !== songNo) show(n); else redraw(); }
  function onFrames(n) { played += n; }
  function onStop() { playingSong = 0; redraw(); }

  root.SRSongView = { init, reset, view: viewOn, show, onPlay, onFrames, onStop, renderLists, get song() { return song; }, get songNo() { return songNo; }, get view_() { return view; } };
})(window);
