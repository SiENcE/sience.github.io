// Edit model (BRE): the project = only the changes. Undo/redo, project JSON.
// edits.rec['FILE.DAX#id'] = base64 of the record's new decompressed bytes (format editors write through setRecord).
// edits.raw['START.EXE'][offset] = hex of bytes patched in place into a plain file (text tables; setBytes).
(function (root) {
  'use strict';
  const b64 = {
    enc(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return (typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')); },
    dec(s) { const b = typeof atob !== 'undefined' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; },
  };
  const key = (file, id) => file + '#' + id;
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  function create(P) { return { P, edits: { rec: {}, raw: {} }, undo: [], redo: [], listeners: [] }; }
  const snapshot = E => JSON.stringify(E.edits);
  function notify(E, what) { for (const f of E.listeners) f(what); }
  function commit(E, mutate, what) {
    const before = snapshot(E); mutate(); const after = snapshot(E);
    if (before === after) return false;
    E.undo.push(before); E.redo.length = 0; notify(E, what); return true;
  }
  function baseRecord(E, file, id) {
    const a = E.P.archives[file]; if (!a) return null;
    const r = a.records.find(r => r.id === id); return r ? r.data : null;
  }
  function getRecord(E, file, id) {
    const k = key(file, id);
    return E.edits.rec[k] !== undefined ? b64.dec(E.edits.rec[k]) : baseRecord(E, file, id);
  }
  function isEdited(E, file, id) { return E.edits.rec[key(file, id)] !== undefined; }
  // stores data; an edit equal to the original is dropped
  function setRecord(E, file, id, data) {
    const base = baseRecord(E, file, id); if (!base) throw new Error('no record ' + file + ' #' + id);
    return commit(E, () => { const k = key(file, id); if (eq(base, data)) delete E.edits.rec[k]; else E.edits.rec[k] = b64.enc(data); }, { file, id });
  }
  // ---- plain files (patched in place; the size never changes)
  const toHex = u8 => Array.from(u8, v => v.toString(16).padStart(2, '0')).join('');
  const fromHex = s => { const u = new Uint8Array(s.length >> 1); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u; };
  function getFile(E, name) {
    const base = E.P.raw[name]; if (!base) return null;
    const p = (E.edits.raw || {})[name]; if (!p) return base.slice(); // a copy: callers may write into it
    const out = base.slice();
    for (const off of Object.keys(p)) out.set(fromHex(p[off]), +off);
    return out;
  }
  function getBytes(E, name, offset, length) { return getFile(E, name).slice(offset, offset + length); }
  // patches bytes; runs equal to the original are dropped, so the project stays minimal
  function setBytes(E, name, offset, bytes) {
    const base = E.P.raw[name]; if (!base) throw new Error('no file ' + name);
    if (offset < 0 || offset + bytes.length > base.length) throw new Error('patch outside ' + name);
    return commit(E, () => {
      const cur = getFile(E, name).slice(); cur.set(bytes, offset);
      const p = {}; let i = 0;
      while (i < cur.length) {
        if (cur[i] === base[i]) { i++; continue; }
        let j = i; while (j < cur.length && (cur[j] !== base[j] || (j + 1 < cur.length && cur[j + 1] !== base[j + 1] && j - i < 4096))) j++;
        p[i] = toHex(cur.subarray(i, j)); i = j;
      }
      E.edits.raw = E.edits.raw || {};
      if (Object.keys(p).length) E.edits.raw[name] = p; else delete E.edits.raw[name];
    }, { file: name });
  }
  function revertFile(E, name) { return commit(E, () => { if (E.edits.raw) delete E.edits.raw[name]; }, { file: name }); }
  function revertRecord(E, file, id) { return commit(E, () => { delete E.edits.rec[key(file, id)]; }, { file, id }); }
  function undo(E) { if (!E.undo.length) return false; E.redo.push(snapshot(E)); E.edits = JSON.parse(E.undo.pop()); notify(E, null); return true; }
  function redo(E) { if (!E.redo.length) return false; E.undo.push(snapshot(E)); E.edits = JSON.parse(E.redo.pop()); notify(E, null); return true; }
  function count(E) { return Object.keys(E.edits.rec).length + Object.keys(E.edits.raw || {}).length; }
  function editedFiles(E) { return [...new Set(Object.keys(E.edits.rec).map(k => k.split('#')[0]))].sort(); }
  function editedRawFiles(E) { return Object.keys(E.edits.raw || {}).sort(); }

  const PROJECT = 'buckrogers-dos-editor-project';
  function toProject(E) { return { format: PROJECT, version: 1, game: 'Buck Rogers: Countdown to Doomsday (DOS, German)', edits: E.edits }; }
  // -> {ok, problems[]}; replaces the current edits (undoable)
  function loadProject(E, json) {
    const problems = [];
    if (!json || json.format !== PROJECT) return { ok: false, problems: ['not a project file of this editor'] };
    const rec = (json.edits && json.edits.rec) || {}, next = {};
    for (const k of Object.keys(rec)) {
      const [file, id] = k.split('#');
      if (!baseRecord(E, file, +id)) { problems.push('record ' + k + ' does not exist in this game, skipped'); continue; }
      try { b64.dec(rec[k]); next[k] = rec[k]; } catch (e) { problems.push('record ' + k + ' is not valid base64, skipped'); }
    }
    const raw = {};
    for (const name of Object.keys((json.edits && json.edits.raw) || {})) {
      const base = E.P.raw[name], p = json.edits.raw[name];
      if (!base) { problems.push('file ' + name + ' is not part of this game, skipped'); continue; }
      const ok = Object.keys(p).every(o => /^[0-9a-f]*$/.test(p[o]) && p[o].length % 2 === 0 && +o >= 0 && +o + p[o].length / 2 <= base.length);
      if (!ok) { problems.push('patches of ' + name + ' are invalid, skipped'); continue; }
      raw[name] = p;
    }
    commit(E, () => { E.edits = { rec: next, raw }; }, null);
    return { ok: true, problems };
  }

  const api = { create, getRecord, baseRecord, setRecord, revertRecord, isEdited, getFile, getBytes, setBytes, revertFile, undo, redo, count, editedFiles, editedRawFiles, toProject, loadProject, b64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRE = api;
})(this);
