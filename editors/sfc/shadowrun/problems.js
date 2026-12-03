// Problems tab: what the builder would refuse (errors), what it lets through with a warning, and the quirks the original game
// already has (notes, never blocking). Rows jump to the item. Fed by app.js (st.problems = SRE.check(base, loc)).
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  let ctx = null;

  function row(p) {
    const d = document.createElement('div');
    d.className = 'pb ' + p.sev;
    const sv = document.createElement('span'); sv.className = 'sev'; sv.textContent = tx(p.sev === 'error' ? 'refused' : p.sev === 'warning' ? 'warning' : 'original');
    const tt = document.createElement('span'); tt.textContent = p.detail;
    d.append(sv, tt);
    if (p.room !== null || p.sel) d.onclick = () => ctx.goto(p);
    return d;
  }
  function render() {
    if (!ctx) return;
    const st = ctx.st, box = $('problemsBox'), list = st.problems || [];
    const errs = list.filter(p => p.sev === 'error'), warns = list.filter(p => p.sev === 'warning'), notes = list.filter(p => p.sev === 'note');
    const tab = document.querySelector('#tabs button[data-tab="problems"]');
    tab.querySelectorAll('.badge').forEach(b => b.remove());
    if (errs.length || warns.length) {
      const b = document.createElement('span'); b.className = 'badge' + (errs.length ? '' : ' w'); b.textContent = errs.length || warns.length; tab.appendChild(b);
    }
    box.textContent = '';
    if (!st.model) { box.textContent = tx('Load a ROM first'); return; }
    const bar = document.createElement('div'); bar.className = 'grp'; bar.style.flexWrap = 'wrap';
    const chk = document.createElement('button'); chk.textContent = tx('Check reachability'); chk.title = tx('Which rooms can no longer be reached from the new-game start (exits and inferred script links)? Takes a moment.');
    chk.onclick = () => { chk.disabled = true; chk.textContent = '…'; setTimeout(() => ctx.recheck(), 20); };
    const sum = document.createElement('span'); sum.className = 'hint';
    sum.textContent = errs.length + ' ' + tx('errors') + ', ' + warns.length + ' ' + tx('warnings') + (st.problemsReach ? ' (' + tx('reachability checked') + ')' : '');
    bar.append(chk, sum);
    box.appendChild(bar);
    const hint = document.createElement('p'); hint.className = 'hint';
    hint.textContent = tx('Errors stop Save ROM (the builder never writes something the game could choke on); warnings are written but worth a look; "original" findings already exist in the unmodified game and are only listed.');
    box.appendChild(hint);
    const bl = ctx.getBuild && ctx.getBuild();
    if (bl) {
      const d = document.createElement('div'); d.className = 'hint ' + (bl.refused || !bl.readBack.ok ? 'bad' : 'good');
      d.textContent = tx('last build') + ': ' + (bl.refused ? tx('refused') : bl.readBack.ok ? tx('written, read back and compared: ok') : 'readBack: ' + bl.readBack.errors.join('; '));
      box.appendChild(d);
    }
    if (!errs.length && !warns.length) { const ok = document.createElement('div'); ok.className = 'good'; ok.style.margin = '6px 0'; ok.textContent = tx('no problems with your edits'); box.appendChild(ok); }
    for (const p of errs.concat(warns)) box.appendChild(row(p));
    if (notes.length) {
      const dt = document.createElement('details'); dt.style.marginTop = '8px';
      const sm = document.createElement('summary'); sm.textContent = tx('Quirks of the original game') + ' (' + notes.length + ')'; dt.appendChild(sm);
      for (const p of notes) dt.appendChild(row(p));
      box.appendChild(dt);
    }
  }
  function init(c) { ctx = c; }
  root.SRProblems = { init, render };
})(window);
