// Builder (BRB): rebuilds every edited archive, checks it, parses the result again (readBack) and packs the changed
// files into a ZIP to copy over the game folder. An unedited build produces no files (nothing changed).
(function (root) {
  'use strict';
  const C = root.BRCodec || require('./codec.js');
  const E_ = root.BRE || require('./edits.js');

  // blocking problems = the game would crash or misread the data; format editors add their own checks here
  const checks = [];
  function addCheck(fn) { checks.push(fn); }

  function problems(E) {
    const out = [];
    for (const k of Object.keys(E.edits.rec)) {
      const [file, idS] = k.split('#'), id = +idS, data = E_.getRecord(E, file, id);
      if (data.length > 0xffff) out.push({ sev: 'error', file, id, msg: 'record is larger than 65 535 bytes' });
    }
    for (const f of checks) for (const p of f(E) || []) out.push(p);
    return out;
  }

  // -> {ok, files: [{name, data}], problems, log[]}
  function build(E) {
    const probs = problems(E), log = [];
    if (probs.some(p => p.sev === 'error')) return { ok: false, files: [], problems: probs, log };
    const files = [];
    for (const name of E_.editedFiles(E)) {
      const a = E.P.archives[name];
      const recs = a.records.map(r => ({ id: r.id, data: E_.getRecord(E, name, r.id) }));
      const data = C.daxBuild(recs);
      // readBack: the game's loader must see exactly the edited records
      const back = C.daxParse(data);
      recs.forEach((r, i) => {
        const b = back.records[i];
        if (!b || b.id !== r.id || b.data.length !== r.data.length || b.data.some((v, j) => v !== r.data[j])) throw new Error('readBack failed: ' + name + ' #' + r.id);
      });
      log.push(name + ': ' + a.size + ' → ' + data.length + ' bytes');
      files.push({ name, data });
    }
    for (const name of E_.editedRawFiles(E)) {
      const data = E_.getFile(E, name);
      if (data.length !== E.P.raw[name].length) throw new Error('readBack failed: ' + name + ' changed size');
      log.push(name + ': patched in place');
      files.push({ name, data });
    }
    return { ok: true, files, problems: probs, log };
  }

  function zip(files) { return C.zipStore(files); }

  const api = { build, problems, addCheck, zip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BRB = api;
})(this);
