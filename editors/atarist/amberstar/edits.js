// Edit model (ASE): the project = only the changes. Undo/redo, project JSON.
//   edits.rec['MAP_DATA.AMB#65'] = base64 of the new (unpacked) sub-file 65
//   edits.raw['PARTYDAT.SAV'][offset] = hex of bytes patched in place (the size never changes)
//   edits.dict = {ren: {n: word}, add: [word, ...]}: renamed and appended dictionary words (numbers never change)
(function (root) {
  'use strict';
  const C = root.ASCodec || require('./codec.js');
  const b64 = {
    enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(s, 'binary').toString('base64'); },
    dec(s) { const b = typeof atob !== 'undefined' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; },
  };
  const key = (file, nr) => file + '#' + nr;
  const EMPTY = () => ({ rec: {}, raw: {}, dict: { ren: {}, add: [] } });

  function create(P) { return { P, edits: EMPTY(), undo: [], redo: [], listeners: [], depth: 0, before: null }; }
  const snapshot = E => JSON.stringify(E.edits);
  function notify(E, what) { for (const f of E.listeners) f(what); }
  // one undo step; nested calls (batch) collapse into the outermost one
  function commit(E, mutate, what) {
    if (E.depth) { mutate(); return true; }
    const before = snapshot(E); mutate(); const after = snapshot(E);
    if (before === after) return false;
    E.undo.push(before); E.redo.length = 0; notify(E, what); return true;
  }
  function batch(E, fn, what) {
    const before = snapshot(E); E.depth++;
    try { fn(); } catch (e) { E.depth--; E.edits = JSON.parse(before); throw e; }
    E.depth--;
    if (snapshot(E) === before) return false;
    E.undo.push(before); E.redo.length = 0; notify(E, what); return true;
  }

  // ---- Amberfile sub-files (1-based numbers, as the game counts them)
  function baseSub(E, file, nr) { const a = E.P.amb[file]; return a && nr >= 1 && nr <= a.subs.length ? a.subs[nr - 1] : null; }
  function getSub(E, file, nr) { const k = key(file, nr); return E.edits.rec[k] !== undefined ? b64.dec(E.edits.rec[k]) : baseSub(E, file, nr); }
  const isEdited = (E, file, nr) => E.edits.rec[key(file, nr)] !== undefined;
  // an edit equal to the original is dropped
  function setSub(E, file, nr, data) {
    const base = baseSub(E, file, nr); if (!base) throw new Error('no sub-file ' + file + ' #' + nr);
    return commit(E, () => { const k = key(file, nr); if (C.eq(base, data)) delete E.edits.rec[k]; else E.edits.rec[k] = b64.enc(data); }, { file, nr });
  }
  function revertSub(E, file, nr) { return commit(E, () => { delete E.edits.rec[key(file, nr)]; }, { file, nr }); }

  // ---- plain files (PARTYDAT.SAV): patched in place
  const toHex = u8 => Array.from(u8, v => v.toString(16).padStart(2, '0')).join('');
  const fromHex = s => { const u = new Uint8Array(s.length >> 1); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u; };
  function getFile(E, name) {
    const base = E.P.raw[name]; if (!base) return null;
    const out = base.slice(), p = E.edits.raw[name];
    if (p) for (const off of Object.keys(p)) out.set(fromHex(p[off]), +off);
    return out;
  }
  function setFile(E, name, data) {
    const base = E.P.raw[name]; if (!base) throw new Error('no file ' + name);
    if (data.length !== base.length) throw new Error(name + ' must keep its size');
    return commit(E, () => {
      const p = {}; let i = 0;
      while (i < data.length) {
        if (data[i] === base[i]) { i++; continue; }
        let j = i; while (j < data.length && (data[j] !== base[j] || (j + 1 < data.length && data[j + 1] !== base[j + 1] && j - i < 4096))) j++;
        p[i] = toHex(data.subarray(i, j)); i = j;
      }
      if (Object.keys(p).length) E.edits.raw[name] = p; else delete E.edits.raw[name];
    }, { file: name });
  }
  function revertFile(E, name) { return commit(E, () => { delete E.edits.raw[name]; }, { file: name }); }

  // ---- dictionary
  function words(E) {
    const w = E.P.dict.words.slice(), d = E.edits.dict;
    for (const n of Object.keys(d.ren)) w[+n] = d.ren[n];
    return w.concat(d.add);
  }
  function renameWord(E, n, w) {
    const base = E.P.dict.words;
    return commit(E, () => {
      const d = E.edits.dict;
      if (n < base.length) { if (base[n] === w) delete d.ren[n]; else d.ren[n] = w; }
      else if (n < base.length + d.add.length) d.add[n - base.length] = w;
      else throw new Error('word ' + n + ' does not exist');
    }, { dict: true });
  }
  // -> number of the word (appended if new; existing numbers never change)
  function addWord(E, w) {
    const all = words(E), i = all.indexOf(w);
    if (i >= 0) return i;
    commit(E, () => { E.edits.dict.add.push(w); }, { dict: true });
    return all.length;
  }
  const dictEdited = E => Object.keys(E.edits.dict.ren).length > 0 || E.edits.dict.add.length > 0;
  function revertDict(E) { return commit(E, () => { E.edits.dict = { ren: {}, add: [] }; }, { dict: true }); }

  function undo(E) { if (!E.undo.length) return false; E.redo.push(snapshot(E)); E.edits = JSON.parse(E.undo.pop()); notify(E, null); return true; }
  function redo(E) { if (!E.redo.length) return false; E.undo.push(snapshot(E)); E.edits = JSON.parse(E.redo.pop()); notify(E, null); return true; }
  function count(E) { return Object.keys(E.edits.rec).length + Object.keys(E.edits.raw).length + (dictEdited(E) ? 1 : 0); }
  const editedAmbs = E => [...new Set(Object.keys(E.edits.rec).map(k => k.split('#')[0]))].sort();
  const editedSubs = (E, file) => Object.keys(E.edits.rec).filter(k => k.split('#')[0] === file).map(k => +k.split('#')[1]).sort((a, b) => a - b);

  // ---- project file (edits only, never game data)
  const PROJECT = 'amberstar-editor-project';
  function toProject(E) { return { format: PROJECT, version: 1, game: 'Amberstar (Atari ST)', lang: E.P.lang, edits: E.edits }; }
  // -> {ok, problems[]}; replaces the current edits (one undo step)
  function loadProject(E, json) {
    const problems = [];
    if (!json || json.format !== PROJECT) return { ok: false, problems: ['not a project file of this editor'] };
    const ed = json.edits || {}, next = EMPTY();
    for (const k of Object.keys(ed.rec || {})) {
      const [file, nr] = k.split('#');
      if (!baseSub(E, file, +nr)) { problems.push('sub-file ' + k + ' does not exist in these game files, skipped'); continue; }
      try { b64.dec(ed.rec[k]); next.rec[k] = ed.rec[k]; } catch (e) { problems.push(k + ' is not valid base64, skipped'); }
    }
    for (const name of Object.keys(ed.raw || {})) {
      const base = E.P.raw[name], p = ed.raw[name];
      if (!base) { problems.push(name + ' is not part of these game files, skipped'); continue; }
      const good = p && typeof p === 'object' && Object.keys(p).every(o => typeof p[o] === 'string' && /^[0-9a-f]*$/.test(p[o]) && p[o].length % 2 === 0 && +o >= 0 && +o + p[o].length / 2 <= base.length);
      if (!good) { problems.push('patches of ' + name + ' are invalid, skipped'); continue; }
      next.raw[name] = p;
    }
    const d = ed.dict || {}, nb = E.P.dict.words.length;
    for (const n of Object.keys(d.ren || {})) {
      if (!(+n >= 0 && +n < nb) || typeof d.ren[n] !== 'string' || !C.canEncode(d.ren[n])) { problems.push('dictionary rename of word ' + n + ' is invalid, skipped'); continue; }
      next.dict.ren[n] = d.ren[n];
    }
    for (const w of d.add || []) { if (typeof w === 'string' && w && C.canEncode(w)) next.dict.add.push(w); else problems.push('appended word ' + JSON.stringify(w) + ' is invalid, skipped'); }
    if (json.lang && json.lang !== E.P.lang) problems.push('the project was made for the ' + json.lang + ' game files; word numbers in texts may not fit');
    E.edits = E.edits; commit(E, () => { E.edits = next; }, null);
    return { ok: true, problems };
  }

  const api = { create, batch, baseSub, getSub, setSub, revertSub, isEdited, getFile, setFile, revertFile, words, renameWord, addWord, dictEdited, revertDict,
    undo, redo, count, editedAmbs, editedSubs, toProject, loadProject, b64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ASE = api;
})(this);
