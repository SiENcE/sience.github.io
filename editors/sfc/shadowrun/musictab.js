// Music tab: play the game's 12 songs and its sound effects. The sound hardware (SPC700 + DSP) is emulated in the page
// (spc.js, tested sample-exact against the C core), the game's own sound driver is loaded from the user's ROM (audio.js).
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const A = root.SRA;
  let ctx = null, rom = null, audio = null, game = null;
  let ac = null, node = null, gain = null, playing = false, songLoaded = false, curSong = 0;
  let usage = new Map();              // song -> [scene numbers of the rooms that start it]
  let ql = new Float32Array(0), qr = new Float32Array(0), frac = 0;   // 32 kHz samples waiting to be resampled
  let raf = 0, lastScope = null;
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');

  function reset(r) {
    stopAudio();
    rom = r; game = null; songLoaded = false; curSong = 0;
    audio = new A.Audio(rom);
    usage = new Map();
    if (ctx && ctx.st.loc) for (const room of ctx.st.loc.rooms.values()) {
      if (room.music === 0xFF) continue;
      if (!usage.has(room.music)) usage.set(room.music, new Set());
      usage.get(room.music).add(room.scene);
    }
    render();
  }

  function ensureGame() {
    if (!game) { game = new A.Game(rom); songLoaded = false; ql = new Float32Array(0); qr = new Float32Array(0); frac = 0; }
    return game;
  }

  // ---- WebAudio output: pull from the emulator in the audio callback, resample 32 kHz -> context rate
  function startAudio() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) { ctx.status(tx('no WebAudio in this browser'), 'bad'); return false; }
    if (!ac) { try { ac = new AC({ sampleRate: 32000 }); } catch (e) { ac = new AC(); } }
    if (ac.state === 'suspended') ac.resume().catch(() => { /* needs a user gesture */ });
    if (!node) {
      gain = ac.createGain(); gain.gain.value = +$('muVol').value / 100; gain.connect(ac.destination);
      node = ac.createScriptProcessor(4096, 0, 2);
      node.onaudioprocess = ev => {
        const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1);
        if (!game || !playing) { L.fill(0); R.fill(0); return; }
        fill(L, R, ac.sampleRate);
      };
      node.connect(gain);
    }
    return true;
  }
  // the context itself is kept (browsers limit how many can exist) and only suspended
  function stopAudio() {
    playing = false;
    if (node) { try { node.disconnect(); } catch (e) { /* closed */ } node = null; }
    if (ac && ac.state === 'running') ac.suspend().catch(() => { /* ignore */ });
    cancelAnimationFrame(raf); raf = 0;
  }

  // fill the output buffers (rate R) with emulator output; linear interpolation when R != 32000
  function fill(L, R, rate) {
    const n = L.length, step = 32000 / rate;
    const need = Math.ceil(n * step + frac + 2);
    if (ql.length < need) {
      const more = game.render(need - ql.length + 1024), m = more.length >> 1;
      const nl = new Float32Array(ql.length + m), nr = new Float32Array(qr.length + m);
      nl.set(ql); nr.set(qr);
      for (let i = 0; i < m; i++) { nl[ql.length + i] = more[2 * i] / 32768; nr[qr.length + i] = more[2 * i + 1] / 32768; }
      ql = nl; qr = nr;
    }
    let pos = frac;
    for (let i = 0; i < n; i++, pos += step) {
      const k = Math.floor(pos), t = pos - k;
      L[i] = ql[k] + (ql[k + 1] - ql[k]) * t;
      R[i] = qr[k] + (qr[k + 1] - qr[k]) * t;
    }
    const used = Math.floor(pos);
    frac = pos - used;
    lastScope = L.slice(0);
    ql = ql.subarray(used); qr = qr.subarray(used);
    if (root.SRSongView) root.SRSongView.onFrames(used);
  }

  // ---- controls
  function playSong(n) {
    ensureGame();
    game.playSong(n);
    songLoaded = true; curSong = n;
    if (root.SRSongView) root.SRSongView.onPlay(n);
    start();
    ctx.status(tx('playing song') + ' ' + n);
    render();
  }
  function playSfx(entry) {
    ensureGame();
    if (!songLoaded) { game.playSong(curSong || 7); game.stop(); songLoaded = true; }    // effects are silent until a song was loaded
    game.playSfx(entry.id, entry.set || null);
    start();
    ctx.status(tx('sound effect') + ' ' + hex(entry.id, 2) + (entry.set ? ' (' + tx('sound set') + ' ' + hex(entry.set, 2) + ')' : ''));
  }
  function start() {
    if (!startAudio()) return;
    playing = true;
    if (!raf) raf = requestAnimationFrame(draw);
  }
  function stopMusic() { if (game) { game.stop(); curSong = 0; } if (root.SRSongView) root.SRSongView.onStop(); ctx.status(tx('music stopped')); render(); }
  // an instrument through the game's own driver (command 5: instrument, pitch byte)
  function playInstrument(inst, pitch) {
    ensureGame();
    if (!songLoaded) { game.playSong(curSong || 7); game.stop(); songLoaded = true; }
    game.cmd(5, (pitch << 8) | inst);
    start();
    ctx.status(tx('instrument') + ' ' + inst);
  }
  // for tests and tools: pull frames of 32 kHz stereo straight from the emulator (no WebAudio)
  function pull(frames) { ensureGame(); return game.render(frames); }

  // ---- visuals: waveform of the last audio block and the envelope of the 8 DSP voices
  function draw() {
    raf = 0;
    const cv = $('muScope');
    if (!cv || !playing) return;
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.fillStyle = '#10111a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7cf'; g.beginPath();
    if (lastScope) for (let x = 0; x < w; x++) {
      const v = lastScope[Math.floor(x * lastScope.length / w)] || 0;
      const y = h * 0.35 - v * h * 0.33;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    if (game) {
      const r = game.dspRegs();
      for (let v = 0; v < 8; v++) {
        const env = r[v * 16 + 8] / 127;
        g.fillStyle = env > 0.02 ? '#38e070' : '#2a2f4c';
        g.fillRect(4 + v * (w - 8) / 8, h - 6 - env * h * 0.4, (w - 8) / 8 - 3, 3 + env * h * 0.4);
      }
    }
    raf = requestAnimationFrame(draw);
  }

  // ---- lists
  function render() {
    if (!audio) return;
    const songs = $('muSongs');
    songs.textContent = '';
    const tb = document.createElement('tbody');
    for (const s of audio.songs()) {
      const tr = document.createElement('tr');
      if (s.song === curSong) tr.className = 'sel';
      const c0 = document.createElement('td'); c0.textContent = s.song;
      const c1 = document.createElement('td'); c1.textContent = s.bytes + ' B';
      const c2 = document.createElement('td');
      const sc = [...(usage.get(s.song) || [])].sort((a, b) => a - b);
      if (!sc.length) c2.textContent = '–';
      sc.slice(0, 8).forEach((n, k) => {
        if (k) c2.append(', ');
        const a = document.createElement('a'); a.className = 'lnk'; a.textContent = n;
        a.onclick = ev => { ev.stopPropagation(); document.querySelector('#tabs button[data-tab=room]').click(); ctx.showScene(n); };
        c2.appendChild(a);
      });
      if (sc.length > 8) c2.append(' … (' + sc.length + ')');
      const c3 = document.createElement('td');
      const b = document.createElement('button'); b.textContent = '▶'; b.onclick = ev => { ev.stopPropagation(); playSong(s.song); };
      c3.appendChild(b);
      tr.append(c0, c1, c2, c3);
      tr.onclick = () => playSong(s.song);
      tb.appendChild(tr);
    }
    songs.appendChild(tb);
    const fx = $('muSfx');
    fx.textContent = '';
    const tb2 = document.createElement('tbody');
    for (const e of audio.sfxTable()) {
      const tr = document.createElement('tr');
      const c0 = document.createElement('td'); c0.textContent = e.index;
      const c1 = document.createElement('td'); c1.textContent = '$' + hex(e.id, 2);
      const c2 = document.createElement('td'); c2.textContent = e.set ? '$' + hex(e.set, 2) : '–';
      const c3 = document.createElement('td');
      const b = document.createElement('button'); b.textContent = '▶'; b.onclick = ev => { ev.stopPropagation(); playSfx(e); };
      c3.appendChild(b);
      tr.append(c0, c1, c2, c3);
      tr.onclick = () => playSfx(e);
      tb2.appendChild(tr);
    }
    fx.appendChild(tb2);
  }

  function init(c) {
    ctx = c;
    $('muStop').onclick = stopMusic;
    $('muRestart').onclick = () => { stopAudio(); game = null; songLoaded = false; curSong = 0; render(); ctx.status(tx('sound engine restarted')); };
    $('muVol').oninput = () => { if (gain) gain.gain.value = +$('muVol').value / 100; };
  }
  function show() { if (audio) render(); }

  root.SRMusic = { init, reset, show, playSong, playSfx, playInstrument, stopMusic, pull, get game() { return game; }, get usage() { return usage; }, get audio() { return audio; } };
})(window);
