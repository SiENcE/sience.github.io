// EarthBound song format = N-SPC (port of tools/eb_song.py, docs/formats/AUDIO.md). Exports root.EBSONG.
(function (root) {
  'use strict';
  const AU = typeof require !== 'undefined' ? require('./audio.js') : root.EBAUDIO;
  const PARAM_TABLE = 0x0C21, NPARAMS = 31;
  const CMD_NAMES = { 0xE0: 'instrument', 0xE1: 'pan', 0xE2: 'pan fade', 0xE3: 'vibrato', 0xE4: 'vibrato off', 0xE5: 'master volume', 0xE6: 'master volume fade', 0xE7: 'tempo', 0xE8: 'tempo fade',
    0xE9: 'transpose', 0xEA: 'channel transpose', 0xEB: 'tremolo', 0xEC: 'tremolo off', 0xED: 'volume', 0xEE: 'volume fade', 0xEF: 'call', 0xF0: 'vibrato fade', 0xF1: 'pitch env to',
    0xF2: 'pitch env from', 0xF3: 'pitch env off', 0xF4: 'fine tune', 0xF5: 'echo on', 0xF6: 'echo off', 0xF7: 'echo param', 0xF8: 'echo volume fade', 0xF9: 'pitch slide', 0xFA: 'percussion base' };
  const word = (a, o) => a[o] | a[o + 1] << 8;
  const nparams = (a) => Array.from({ length: NPARAMS }, (_, i) => a[PARAM_TABLE + i]);

  // Section list: [{ t: 'sec', tracks: [8 pointers] } | { t: 'loop', count, target } | { t: 'flag', n }]
  function sections(a, start) {
    const out = []; let p = start;
    for (let guard = 0; guard < 400; guard++) {
      const w = word(a, p); p += 2;
      if (w === 0) return out;
      if (w >> 8) { const t = []; for (let i = 0; i < 8; i++) t.push(word(a, w + 2 * i)); out.push({ t: 'sec', tracks: t, ptr: w }); }
      else if (w === 0x80 || w === 0x81) out.push({ t: 'flag', n: w });
      else { out.push({ t: 'loop', count: w, target: word(a, p) }); p += 2; }
    }
    throw new Error('section list does not end');
  }

  // Stream events up to the $00 end: { addr, k: 'dur'|'note'|'tie'|'rest'|'perc'|'cmd'|'end', ... }, and the address after the end
  function parseStream(a, p, np) {
    np = np || nparams(a);
    const ev = [];
    for (;;) {
      const s = p, b = a[p++];
      if (b === 0) { ev.push({ addr: s, k: 'end' }); return { ev, end: p }; }
      if (b < 0x80) { let qv = null, qa = -1; if (a[p] < 0x80) { qa = p; qv = a[p++]; } ev.push({ addr: s, k: 'dur', n: b, qv, qvAddr: qa }); }
      else if (b < 0xC8) ev.push({ addr: s, k: 'note', n: b - 0x80 });
      else if (b === 0xC8) ev.push({ addr: s, k: 'tie' });
      else if (b === 0xC9) ev.push({ addr: s, k: 'rest' });
      else if (b < 0xE0) ev.push({ addr: s, k: 'perc', n: b - 0xCA });
      else {
        if (b - 0xE0 >= NPARAMS) throw new Error('unknown command ' + b.toString(16) + ' at ' + s.toString(16));
        const n = np[b - 0xE0]; ev.push({ addr: s, k: 'cmd', code: b, par: Array.from(a.subarray(p, p + n)) }); p += n;
      }
      if (p > 0xFFF0) throw new Error('stream runs off the end');
    }
  }

  // Plays a stream: [{ tick, k, n, dur, qv, code, par, sub }] (sub = inside a subroutine call, 1-based nesting) and total ticks. State carries over calls.
  function flatten(a, p, np, state, depth, sub) {
    np = np || nparams(a); depth = depth || 0;
    const st = state || { dur: 1, qv: null, durAddr: -1, qvAddr: -1 }, out = []; let t = 0;
    for (const e of parseStream(a, p, np).ev) {
      if (e.k === 'dur') { st.dur = e.n; st.durAddr = e.addr; if (e.qv !== null) { st.qv = e.qv; st.qvAddr = e.qvAddr; } }
      else if (e.k === 'note' || e.k === 'perc') { out.push({ tick: t, k: e.k, n: e.n, dur: st.dur, qv: st.qv, addr: e.addr, durAddr: st.durAddr, qvAddr: st.qvAddr, sub: sub || 0 }); t += st.dur; }
      else if (e.k === 'tie' || e.k === 'rest') { out.push({ tick: t, k: e.k, dur: st.dur, qv: st.qv, addr: e.addr, durAddr: st.durAddr, qvAddr: st.qvAddr, sub: sub || 0 }); t += st.dur; }
      else if (e.k === 'cmd') {
        if (e.code === 0xEF) {
          const addr = e.par[0] | e.par[1] << 8, cnt = e.par[2];
          if (depth > 4) throw new Error('subroutines nested too deep');
          out.push({ tick: t, k: 'call', addr: e.addr, target: addr, count: cnt, par: e.par, sub: sub || 0 });
          for (let i = 0; i < cnt; i++) { const r = flatten(a, addr, np, st, depth + 1, (sub || 0) + 1); for (const x of r.out) out.push(Object.assign({}, x, { tick: t + x.tick })); t += r.total; }
        } else out.push({ tick: t, k: 'cmd', code: e.code, par: e.par, addr: e.addr, sub: sub || 0 });
      }
    }
    return { out, total: t };
  }

  // The play order: [{ sec (section index), start (tick), len }] following loops, up to maxTicks. Engine rules ($081A, $0830, $0889): a section lasts until its FIRST track ends,
  // the loop word jumps `count` times (counter starts at 0 and is set on the first encounter).
  function playOrder(a, n, maxTicks, np) {
    np = np || nparams(a);
    const start = AU.songStart(a, n), secs = sections(a, start), addrOf = []; let p = start;
    for (const s of secs) { addrOf.push(p); p += s.t === 'loop' ? 4 : 2; }
    const order = []; let pos = 0, total = 0, cnt = 0;
    for (let guard = 0; pos < secs.length && total < maxTicks && guard < 5000; guard++) {
      const s = secs[pos];
      if (s.t === 'sec') {
        const fl = s.tracks.filter((q) => q).map((q) => flatten(a, q, np));
        const L = Math.max(1, fl.length ? Math.min(...fl.map((f) => f.total)) : 0);
        order.push({ sec: pos, start: total, len: L }); total += L; pos++;
      } else if (s.t === 'loop') {
        if (cnt <= 0) cnt = s.count + 1;
        cnt--;
        if (cnt <= 0) pos++; else { const i = addrOf.indexOf(s.target); pos = i < 0 ? secs.length : i; }
      } else pos++;
    }
    return { secs, order, start };
  }

  // Note-on ticks per voice and the tempo list, like eb_song.timeline (used by the tests)
  function timeline(a, n, maxTicks) {
    const np = nparams(a), po = playOrder(a, n, maxTicks, np), notes = [[], [], [], [], [], [], [], []], tempos = [];
    for (const o of po.order) {
      const s = po.secs[o.sec];
      s.tracks.forEach((q, v) => {
        if (!q) return;
        for (const e of flatten(a, q, np).out) {
          if (e.tick > o.len) continue;
          if ((e.k === 'note' || e.k === 'perc') && e.tick < o.len) notes[v].push([o.start + e.tick, e.k, e.n, e.dur]);
          else if (e.k === 'cmd' && e.code === 0xE7) tempos.push([o.start + e.tick, e.par[0]]);
        }
      });
    }
    const seen = new Set(); const tu = tempos.filter((x) => { const k = x.join(','); if (seen.has(k)) return false; seen.add(k); return true; }).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    return { notes, tempos: tu };
  }

  // Structure of a song = everything an in-place edit must not change: section list words, and per stream the event kinds with their byte lengths
  // (duration bytes with / without the extra byte, notes / ties / rests / percussion are all one byte, commands keep their code), up to the first end byte.
  function signature(a, n) {
    const np = nparams(a), start = AU.songStart(a, n), secs = sections(a, start), seen = new Set(), out = [secs.map((s) => (s.t === 'sec' ? 'S' + s.ptr + ':' + s.tracks.join(',') : s.t === 'loop' ? 'L' + s.count + '>' + s.target : 'F' + s.n)).join(';')];
    const stream = (p) => {
      if (seen.has(p)) return; seen.add(p);
      const ev = parseStream(a, p, np).ev, r = [];
      for (const e of ev) {
        if (e.k === 'dur') r.push(e.qv === null ? 'd' : 'D');
        else if (e.k === 'note' || e.k === 'tie' || e.k === 'rest' || e.k === 'perc') r.push('n');
        else if (e.k === 'cmd') { r.push('c' + e.code.toString(16) + (e.code === 0xEF ? ':' + e.par[0] + ',' + e.par[1] : '')); if (e.code === 0xEF) stream(e.par[0] | e.par[1] << 8); }
        else r.push('e');
      }
      out.push(p + '=' + r.join(''));
    };
    for (const s of secs) if (s.t === 'sec') for (const p of s.tracks) if (p) stream(p);
    return out.join('|');
  }

  const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (n) => NN[n % 12] + (1 + Math.floor(n / 12));

  const api = { signature, PARAM_TABLE, CMD_NAMES, nparams, sections, parseStream, flatten, playOrder, timeline, noteName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EBSONG = api;
})(typeof self !== 'undefined' ? self : this);
