/* Load Takedown app UI */
(function () {
  'use strict';
  const LTD = window.LTD, D = window.LTDdxf, X = window.LTDxlsx;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const info = (t) => `<span class="info" tabindex="0" data-tip="${esc(t)}">i</span>`;
  const f0 = (v) => LTD.fmt(v, 0), f1 = (v) => LTD.fmt(v, 1), f2 = (v) => LTD.fmt(v, 2);
  const KEY = 'ltd.autosave.v1';

  let P = null, R = null, tab = 'project';
  let history = [], future = [];
  const ui = { selected: null, kpMode: 'select', kpView: null, kpLabels: 'ref', kpColour: 'none', kpShowTrib: false, trib: null, pending: [], placeId: '', snap: true, detected: null, repOpts: { keyplan: true, grid: true, members: false, checks: true, floors: true, revs: true, revMarks: true }, revBase: null, revMark: true };

  // ---------------- state ----------------
  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { P = migrate(JSON.parse(s)); return; } } catch (e) { /* storage unavailable */ }
    P = LTD.newProject();
  }
  function migrate(p) {
    const d = LTD.newProject();
    p.settings = Object.assign(LTD.defaultSettings(), p.settings || {});
    p.meta = Object.assign(d.meta, p.meta || {});
    p.loads = p.loads || {}; p.extras = p.extras || []; p.areaLoads = p.areaLoads || {};
    p.members = p.members || []; p.levels = p.levels && p.levels.length ? p.levels : d.levels;
    p.revisions = p.revisions || [];
    return p;
  }
  let saveTimer = null;
  function commit(opts) {
    opts = opts || {};
    if (!opts.noHistory) { history.push(JSON.stringify(P)); if (history.length > 60) history.shift(); future = []; }
    R = LTD.calculate(P);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ignore */ } }, 300);
    status();
    if (opts.render !== false) render();
  }
  // snapshot BEFORE a change
  function snap() { history.push(JSON.stringify(P)); if (history.length > 60) history.shift(); future = []; }
  function changed(render) { R = LTD.calculate(P); clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { } }, 300); status(); if (render) renderTab(); }
  function undo() { if (!history.length) return; future.push(JSON.stringify(P)); P = JSON.parse(history.pop()); changed(true); toast('Undone'); }
  function redo() { if (!future.length) return; history.push(JSON.stringify(P)); P = JSON.parse(future.pop()); changed(true); }

  function status() {
    const errs = R.checks.filter(c => c.sev === 'error').length, warns = R.checks.filter(c => c.sev === 'warn').length;
    const tot = Object.values(R.members).reduce((a, m) => a + m.baseULS, 0);
    $('#projName').textContent = [P.meta.title || 'Untitled project', P.meta.block].filter(Boolean).join(' - ');
    $('#statusbar').innerHTML = `<span>${P.levels.length} levels</span><span>${P.members.filter(m => m.type === 'column').length} columns</span><span>${P.members.filter(m => m.type === 'wall').length} walls</span>
      <span>Total base ULS <b>${f0(tot)} kN</b></span><span>Combination ${P.settings.combo === '6.10ab' ? '6.10a/b' : '6.10'}</span>
      <a class="pill ${errs ? 'err' : ''}" data-act="gotoChecks">${errs} errors</a><a class="pill ${warns ? 'warn' : ''}" data-act="gotoChecks">${warns} warnings</a>
      ${revPill()}<span class="spacer"></span><span class="hint">${dirHandle ? 'Folder: ' + esc(dirHandle.name) + ' · Ctrl+S saves there' : 'Autosaved in this browser · File ▸ Save for a project file'}</span><span class="hint credit" title="Load Takedown v1.0. © 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.">© TPS Structures Ltd</span>`;
  }

  function toast(msg, ms) {
    const t = document.createElement("div"); t.className = "toast no-print"; t.innerHTML = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), ms || 3500);
  }

  // ---------------- render ----------------
  function render() { $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab)); renderTab(); }
  function renderTab() {
    const main = $('#main');
    const fn = { project: vProject, levels: vLevels, members: vMembers, loads: vLoads, takedown: vTakedown, keyplan: vKeyplan, results: vResults, report: vReport, revisions: vRevisions }[tab];
    main.innerHTML = fn();
    if (tab === 'keyplan') kpMount();
    if (ui.search) applySearch();
  }

  const lvlName = (id) => (P.levels.find(l => l.id === id) || {}).name || '';
  const lvlOpts = (sel) => P.levels.map(l => `<option value="${l.id}" ${l.id === sel ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  const memOpts = (sel) => P.members.map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.ref)}</option>`).join('');
  const sizeTxt = (m) => m.type === 'wall' ? `${m.b || '?'} x ${m.d || '?'}` : (m.shape === 'circ' ? `Ø${m.b || '?'}` : `${m.b || '?'} x ${m.d || '?'}`);

  // ---------- Revisions ----------
  const RV = window.LTDrev;
  let Dc = { R: null, key: null, D: null }; const oldCalc = {};
  const revs = () => P.revisions || (P.revisions = []);
  const lastRev = () => revs().slice(-1)[0] || null;
  const ukDate = (d) => /^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? String(d).slice(0, 10).split('-').reverse().join('/') : String(d || '');
  function revBase() { const L = revs().filter(r => r.snapshot); return (ui.revBase && L.find(r => r.id === ui.revBase)) || L.slice(-1)[0] || null; }
  function revProj(rv) { if (!rv || !rv.snapshot) return null; if (!oldCalc[rv.id]) { const p = RV.toProject(rv.snapshot); oldCalc[rv.id] = { p, R: LTD.calculate(p) }; } return oldCalc[rv.id]; }
  function revDiff(rv) { const o = revProj(rv); if (!o) return null; const d = RV.diff(o.p, P, o.R, R); d.from = rv.rev; return d; }
  function getD() { const b = revBase(); if (!b) return null; if (Dc.R === R && Dc.key === b.id) return Dc.D; Dc = { R, key: b.id, D: revDiff(b) }; return Dc.D; }
  const markD = () => ui.revMark ? getD() : null;
  // what the report shows: changes not yet issued, or the changes made in the latest issue
  function repDiff() {
    const L = revs().filter(r => r.snapshot); if (!L.length) return null;
    const last = L[L.length - 1], dl = revDiff(last);
    if (dl.count || dl.base.length) return { D: dl, from: last, pending: true };
    if (L.length < 2) return null;
    const pv = L[L.length - 2]; return { D: revDiff(pv), from: pv, to: last, pending: false };
  }
  function revPill() {
    const lr = lastRev(); if (!lr) return `<a class="pill" data-act="gotoRevs" title="Issue a revision when the calc goes out">Not issued yet</a>`;
    const D = getD(), b = revBase();
    return `<a class="pill ${D && D.count ? 'warn' : 'ok'}" data-act="gotoRevs" title="Revisions">Rev ${esc(lr.rev)} · ${D ? (D.count ? `${D.count} change${D.count > 1 ? 's' : ''} since ${esc(b.rev)}` : `matches ${esc(b.rev)}`) : 'issued'}</a>`;
  }
  const stName = (k) => RV.STATUS[k] || k || '';
  function vRevisions() {
    const L = revs(), last = lastRev(), b = revBase(), D = getD();
    const now = last ? `<div class="card revnow"><div class="revcode"><span>Latest issue</span><b>${esc(last.rev)}</b></div>
        <div><b>${esc(stName(last.status))}</b> · ${esc(ukDate(last.date))}<br><span class="hint">${esc(last.desc || '')}</span></div><span class="spacer"></span>
        <div class="revstate ${D && D.count ? 'warn' : 'ok'}">${D ? (D.count ? `<b>${D.count}</b> change${D.count > 1 ? 's' : ''} in the working copy since ${esc(b.rev)}` : `Working copy matches ${esc(b.rev)}`) : 'No frozen copy to compare'}</div>
        <button class="primary" data-act="revIssue">Issue revision…</button></div>`
      : `<div class="card revnow"><div><b>Not issued yet.</b><div class="hint">Issue the first revision when the calc first goes out. A frozen copy of the whole calc is kept, so you can always see what changed since, and go back to it.</div></div><span class="spacer"></span><button class="primary" data-act="revIssue">Issue first revision…</button></div>`;
    const rows = L.slice().reverse().map(r => { const on = b && r.id === b.id; return `<tr class="${on ? 'sel' : ''}"><td><b>${esc(r.rev)}</b></td><td>${esc(ukDate(r.date))}</td><td>${esc(stName(r.status))}</td><td>${esc(r.desc)}</td><td>${esc(r.by)}</td><td>${esc(r.checked)}</td><td class="num">${r.totals ? f0(r.totals.ULS) : ''}</td><td class="num">${r.nMembers ?? ''}</td>
      <td class="row">${r.snapshot ? `<button class="small" data-act="revCompare" data-id="${r.id}" ${on ? 'disabled' : ''}>${on ? 'Comparing' : 'Compare'}</button><button class="small" data-act="revRestore" data-id="${r.id}" title="Make this revision the working copy again">Restore</button><button class="small" data-act="revSave" data-id="${r.id}" title="Save this revision as its own project file and spreadsheet">Save files</button>` : '<span class="hint">history only</span>'}<button class="small danger" data-act="revDel" data-id="${r.id}" title="Delete this revision">✕</button></td></tr>`; }).join('');
    const hist = L.length ? `<div class="card"><h3>Revision history</h3><table class="t"><tr><th>Rev</th><th>Date</th><th>Status</th><th>Description</th><th>By</th><th>Checked</th><th>Total ULS (kN)</th><th>Members</th><th></th></tr>${rows}</table></div>` : '';
    let ch = '';
    if (D) {
      const ref = (r) => { const m = P.members.find(x => x.ref === r); return m ? `<a class="ref" data-act="detail" data-id="${m.id}">${esc(r)}</a>` : esc(r); };
      const kpi = (lab, v, sub) => `<div class="kpi"><span>${lab}</span><b>${v}</b><small>${sub || ''}</small></div>`;
      const dT = D.totals.B.ULS - D.totals.A.ULS;
      const lines = RV.lines(D);
      ch = `<div class="card"><div class="row"><h3 style="margin:0">Changes since ${esc(b.rev)} <span class="hint">(${esc(ukDate(b.date))})</span></h3><span class="spacer"></span>
          <label class="row" style="gap:4px"><input type="checkbox" data-revmark style="width:auto" ${ui.revMark ? 'checked' : ''}>Mark changes on Loads, Takedown and Summary</label></div>
        <div class="kpis" style="margin-top:10px">${kpi('Floor loads changed', D.loads.length, 'Dead / Live cells')}${kpi('Members', D.members.length, 'added, removed, resized')}${kpi('Levels', D.levels.length)}${kpi('Design basis', D.settings.length, 'settings')}${kpi('Base loads changed', D.base.length, 'members')}${kpi('Total base ULS', `${f0(D.totals.A.ULS)} → ${f0(D.totals.B.ULS)}`, `${dT >= 0 ? '+' : ''}${f0(dT)} kN`)}</div>
        ${!D.count && !D.base.length ? `<p class="hint">Nothing has changed since ${esc(b.rev)}.</p>` : ''}
        <div class="cols2x">
        ${D.base.length ? `<div><h3>Base loads</h3><div class="scroll" style="max-height:420px"><table class="t"><tr><th>Member</th><th>ULS at ${esc(b.rev)}</th><th>ULS now</th><th>Change (kN)</th><th>%</th></tr>${D.base.map(x => `<tr><td>${ref(x.ref)}</td><td class="num">${f1(x.old)}</td><td class="num"><b>${f1(x.new)}</b></td><td class="num ${x.d > 0 ? 'up' : 'down'}">${x.d > 0 ? '+' : ''}${f1(x.d)}</td><td class="num">${x.pct === null ? '' : (x.pct > 0 ? '+' : '') + f1(x.pct)}</td></tr>`).join('')}</table></div></div>` : ''}
        ${lines.length ? `<div><h3>What changed</h3><div class="scroll" style="max-height:420px"><table class="t"><tr><th>Item</th><th>Member / level</th><th>Change</th></tr>${lines.map(l => `<tr><td>${esc(l[0])}</td><td>${l[0] === 'Level' ? esc(l[1]) : ref(l[1])}</td><td>${esc(l[2])}</td></tr>`).join('')}</table></div></div>` : ''}
        </div></div>`;
    } else if (last) ch = `<div class="card"><p class="hint">This revision came from a spreadsheet and has no frozen copy, so it can't be compared. Issue a revision here to start tracking changes.</p></div>`;
    return `<div class="pagehead"><h2>Revisions</h2><span class="hint">Issue a revision each time the calc goes out. Each one keeps a frozen copy, so you can see what changed and go back to it.</span></div>${now}${ch}${hist}`;
  }
  function revIssueOpen() {
    $('#modal').classList.remove('drawer');
    const L = revs(), last = lastRev(), st = last ? last.status || 'P' : 'P', D = last ? revDiff(last) : null;
    const auto = D ? [D.loads.length ? `${D.loads.length} floor load${D.loads.length > 1 ? 's' : ''} changed` : '', D.members.filter(x => x.kind === 'added').length ? D.members.filter(x => x.kind === 'added').map(x => x.ref).join(', ') + ' added' : '', D.members.filter(x => x.kind === 'removed').length ? D.members.filter(x => x.kind === 'removed').map(x => x.ref).join(', ') + ' removed' : '', D.members.filter(x => x.kind === 'size').length ? D.members.filter(x => x.kind === 'size').map(x => x.ref).join(', ') + ' resized' : '', D.settings.length ? 'design basis changed' : '', D.levels.length ? 'levels changed' : ''].filter(Boolean).join('; ') : '';
    $('#modalBody').innerHTML = `<h2>Issue revision</h2>
      <p class="hint">Freezes a copy of the calc as it is now: levels, members, loads, extra loads and design basis. You keep working on the live copy, and every change from here on is measured against this issue.</p>
      ${last ? `<p class="notes">${D && D.count ? `<b>${D.count} change${D.count > 1 ? 's' : ''} since ${esc(last.rev)}</b>: ${esc(auto)}.` : `No changes since ${esc(last.rev)}. You can still issue, for example to change the status.`}</p>` : ''}
      <div class="form">
        <label>Status</label><select id="rvStatus">${Object.keys(RV.STATUS).map(k => `<option value="${k}" ${k === st ? 'selected' : ''}>${k} · ${RV.STATUS[k]}</option>`).join('')}</select>
        <label>Revision</label><input id="rvCode" value="${esc(RV.nextCode(L, st))}">
        <label>Date</label><input id="rvDate" type="date" value="${new Date().toISOString().slice(0, 10)}">
        <label>Description</label><input id="rvDesc" value="${esc(last ? auto : 'First issue')}" placeholder="e.g. Issued for planning, RAM model rev C">
        <label>By</label><input id="rvBy" value="${esc(P.meta.calcBy)}">
        <label>Checked</label><input id="rvChk" value="${esc(P.meta.checkedBy)}">
      </div>
      <div class="row" style="margin-top:14px"><span class="spacer"></span><button data-act="closeModal">Cancel</button><button class="primary" data-act="revIssueGo">Issue revision</button></div>`;
    $('#modal').hidden = false; delete $('#modal').dataset.member;
    setTimeout(() => { const e = $('#rvDesc'); if (e) e.focus(); }, 20);
  }
  function revIssueGo() {
    const code = $('#rvCode').value.trim(); if (!code) { toast('Give the revision a code, e.g. P01'); return; }
    if (revs().some(r => String(r.rev).toUpperCase() === code.toUpperCase())) { toast(`${esc(code)} has already been issued. Use the next code.`); return; }
    snap();
    const rv = RV.make(P, R, { rev: code, status: $('#rvStatus').value, date: $('#rvDate').value, desc: $('#rvDesc').value.trim(), by: $('#rvBy').value.trim(), checked: $('#rvChk').value.trim() });
    revs().push(rv); P.meta.revision = code; P.meta.date = rv.date; ui.revBase = null;
    changed(true); revSavedPanel(rv);
  }

  // ---------- Project ----------
  function vProject() {
    const m = P.meta, s = P.settings;
    const fld = (k, label, type) => `<label>${label}</label><input data-meta="${k}" value="${esc(m[k])}" ${type ? 'type="' + type + '"' : ''}>`;
    const num = (k, label, unit, tip) => `<label>${label}${tip ? ' ' + info(tip) : ''}</label><div class="numu"><input type="number" step="any" data-set="${k}" value="${esc(s[k])}"><span class="unit">${unit || ''}</span></div>`;
    const rr = Object.assign(LTD.defaultRules(), s.rules || {});
    const rule = (k, label, unit) => `<label>${label}</label><div class="numu"><input type="number" step="any" data-rule="${k}" value="${rr[k]}"><span class="unit">${unit}</span></div>`;
    return `<div class="pagehead"><h2>1 · Project</h2><span class="hint">Title block for the calc, and the design basis used for every member.</span></div>
    ${P.importNotes && P.importNotes.length ? `<div class="notes card"><b>Imported from old sheet.</b><ul>${P.importNotes.map(n => `<li>${esc(n)}</li>`).join('')}</ul><button class="small" data-act="dismissNotes">Dismiss</button></div>` : ''}
    <div class="cols2x">
      <div class="card"><h3>Title block</h3><div class="form">
        ${fld('title', 'Project')}${fld('jobNo', 'Job no.')}${fld('block', 'Block / element')}${fld('ref', 'Calc reference')}
        ${fld('calcBy', 'Calcs by')}${fld('checkedBy', 'Checked by')}${fld('date', 'Date', 'date')}<label>Revision</label><div class="row"><input data-meta="revision" value="${esc(m.revision)}" style="width:90px"><button class="small" data-act="gotoRevs">${revs().length ? 'History (' + revs().length + ')' : 'Issue…'}</button></div>
        <label>Notes</label><textarea data-meta="notes" rows="3">${esc(m.notes)}</textarea>
      </div></div>
      <div class="card"><h3>Design basis</h3><div class="form">
        <label>Load combination</label><select data-set="combo"><option value="6.10" ${s.combo === '6.10' ? 'selected' : ''}>Eq 6.10: γG·Dead + γQ·Live</option><option value="6.10ab" ${s.combo === '6.10ab' ? 'selected' : ''}>Eq 6.10a / 6.10b (more onerous)</option></select>
        ${num('gG', 'γG (dead)', '')}${num('gQ', 'γQ (live)', '')}
        ${s.combo === '6.10ab' ? num('xi', 'ξ (6.10b)', '') + num('psi0', 'ψ0 (6.10a)', '') : ''}
        ${num('contG', 'Contingency on dead', '%', 'Added to floor reactions, not to self-weight.')}${num('contQ', 'Contingency on live', '%')}
        <label>Live load reduction</label><select data-set="llrMode"><option value="none" ${s.llrMode === 'none' ? 'selected' : ''}>None</option><option value="ec1" ${s.llrMode === 'ec1' ? 'selected' : ''}>EC1 6.2.2(2) αn by storeys above</option><option value="percent" ${s.llrMode === 'percent' ? 'selected' : ''}>Flat % (old sheet method)</option></select>
        ${s.llrMode === 'ec1' ? num('llrPsi0', 'ψ0 for αn', '') : ''}${s.llrMode === 'percent' ? num('llrPercent', 'Reduction', '%') : ''}
        ${num('density', 'Self-weight density', 'kN/m³', 'Self-weight = section area × density × lift below each level (from the level datums).')}
        ${num('baseLift', 'Length below lowest level', 'm', 'Self-weight of the member below the lowest level, down to the pile cap or foundation.')}
      </div>
      <h3>Foundations</h3>
        <table class="t compact"><tr><th>Pile type</th><th>Working capacity (kN)</th><th></th></tr>
        ${(s.piles || []).map((p, i) => `<tr><td><input data-pile="${i}" data-pf="name" value="${esc(p.name)}"></td><td><input type="number" data-pile="${i}" data-pf="cap" value="${p.cap}"></td><td><button class="small danger" data-act="delPile" data-i="${i}">✕</button></td></tr>`).join('')}
        </table><button class="small" data-act="addPile" style="margin:6px 0 10px">+ Pile type</button>
        <div class="form">${num('bearing', 'Allowable bearing', 'kPa', 'Pad side = √(SLS / bearing).')}${num('colStress', 'Stress for min. column', 'N/mm²', 'Min square column = √(ULS / stress).')}</div>
      </div>
    </div>
    <details class="card adv"><summary>Advanced: automatic check limits and EHF</summary>
      <div class="cols2x" style="margin-top:10px"><div><h3>Automatic checks</h3><div class="form">
        ${rule('outlierHigh', 'Floor load above typical ×', '')}${rule('outlierLow', 'Floor load below typical ×', '')}
        ${rule('jump', 'Jump between adjacent floors ×', '')}${rule('qgMax', 'Live / Dead above', '')}
        ${rule('colStressMax', 'Base column ULS stress above', 'N/mm²')}${rule('wallMax', 'Wall SLS line load above', 'kN/m')}${rule('pileMax', 'Pile group larger than', 'piles')}
      </div></div>
      <div><h3>Equivalent horizontal forces (EC2 5.2)</h3><div class="form">
        ${num('theta0', 'θ0', 'rad')}${num('alphaH', 'αh', '', 'Set 1 for no reduction.')}${num('alphaM', 'αm', '', 'Set 1 for no reduction.')}
      </div></div></div>
    </details>`;
  }

  // ---------- Levels ----------
  function vLevels() {
    const rows = P.levels.map((l, i) => {
      const h = LTD.liftBelow(P, i);
      return `<tr><td class="num">${i + 1}</td><td><input class="inp" data-lv="${l.id}" data-lf="name" value="${esc(l.name)}"></td>
        <td><input class="inp" type="number" step="any" data-lv="${l.id}" data-lf="datum" value="${l.datum}"></td><td class="num">${LTD.fmt(h, 3)}</td>
        <td><select data-lvs="${l.id}"><option value="">Unique</option>${P.levels.filter(x => x.id !== l.id && LTD.sourceLevel(P, x.id) !== l.id).map(x => `<option value="${x.id}" ${l.sameAs === x.id ? 'selected' : ''}>Same as ${esc(x.name)}</option>`).join('')}</select></td>
        <td class="row"><button class="small" data-act="lvUp" data-id="${l.id}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="small" data-act="lvDown" data-id="${l.id}" ${i === P.levels.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="small" data-act="lvInsert" data-i="${i}">Insert below</button><button class="small danger" data-act="lvDel" data-id="${l.id}">Delete</button></td></tr>`;
    }).join('');
    return `<div class="pagehead"><h2>2 · Levels</h2><span class="hint">Top down. Lift below = difference in datums (used for self-weight). ${info('The lowest level uses the length below lowest level from Project (' + P.settings.baseLift + ' m). "Same as" makes a typical floor: it uses that level\'s loads until you set it back to Unique.')}</span></div><div class="grid2"><div class="card">

      <table class="t" style="max-width:720px"><tr><th>#</th><th>Name</th><th>Datum (m)</th><th>Lift below (m)</th><th>Floor loads</th><th></th></tr>${rows}</table>
      <div class="row" style="margin-top:8px"><button data-act="lvAddTop">Add level at top</button></div></div>
      <div class="card"><h3>Generate levels</h3><div class="form">
        <label>Number of floors above lowest</label><input type="number" id="genN" value="6" style="width:90px">
        <label>Lowest level name</label><input id="genLow" value="L0" style="width:90px">
        <label>Lowest datum (m)</label><input type="number" id="genD" value="0" style="width:90px">
        <label>Typical storey height (m)</label><input type="number" id="genH" value="3.2" step="any" style="width:90px">
        <label>Top level name</label><input id="genTop" value="Roof" style="width:90px">
      </div><button style="margin-top:8px" data-act="genLevels">Replace levels</button>
      <p class="hint">Loads on levels that are removed are deleted. Edit datums afterwards for non-typical storeys.</p></div></div>`;
  }

  // ---------- Members ----------
  function vMembers() {
    const rows = P.members.map(m => {
      const r = R.members[m.id] || {};
      const wall = m.type === 'wall';
      return `<tr class="${ui.selected === m.id ? 'sel' : ''}" data-mref="${m.id}">
        <td><input class="inp" data-m="${m.id}" data-mf="ref" value="${esc(m.ref)}"></td>
        <td><select data-m="${m.id}" data-mf="type"><option value="column" ${!wall ? 'selected' : ''}>Column</option><option value="wall" ${wall ? 'selected' : ''}>Wall</option></select></td>
        <td>${wall ? '<span class="hint">rect</span>' : `<select data-m="${m.id}" data-mf="shape"><option value="rect" ${m.shape !== 'circ' ? 'selected' : ''}>Rect</option><option value="circ" ${m.shape === 'circ' ? 'selected' : ''}>Circ</option></select>`}</td>
        <td><input class="inp" type="number" data-m="${m.id}" data-mf="b" value="${m.b ?? ''}" title="${wall ? 'Wall thickness' : m.shape === 'circ' ? 'Diameter' : 'Breadth'} (mm)"></td>
        <td><input class="inp" type="number" data-m="${m.id}" data-mf="d" value="${m.d ?? ''}" title="${wall ? 'Wall length' : 'Depth'} (mm)" ${m.shape === 'circ' && !wall ? 'disabled' : ''}></td>
        <td style="text-align:center"><input type="checkbox" data-m="${m.id}" data-mf="sw" ${m.sw !== false ? 'checked' : ''} style="width:auto"></td>
        <td><input data-m="${m.id}" data-mf="grid" value="${esc(m.grid || '')}"></td>
        <td><select data-m="${m.id}" data-mf="topLevel">${lvlOpts(m.topLevel || P.levels[0].id)}</select></td>
        <td><select data-m="${m.id}" data-mf="bottomLevel">${lvlOpts(m.bottomLevel || P.levels[P.levels.length - 1].id)}</select></td>
        <td class="num">${m.x !== undefined && m.x !== null && m.x !== '' ? '✓' : '<span class="hint">-</span>'}</td>
        <td class="num">${f0(r.baseULS)}</td>
        <td><input data-m="${m.id}" data-mf="notes" value="${esc(m.notes || '')}"></td>
        <td class="nowrap"><button class="small" data-act="detail" data-id="${m.id}">Details</button> <button class="small danger" data-act="delMember" data-id="${m.id}" title="Delete">✕</button></td></tr>`;
    }).join('');
    return `<div class="pagehead"><h2>3 · Members</h2><span class="hint">Columns: b × d (or Ø). Walls: thickness × length, mm. ${info('Size changes down the building are set in each member\'s panel (click its reference). Members can also be detected from a DXF on the Keyplan.')}</span></div><div class="card">
      <div class="row" style="margin-bottom:8px"><button data-act="addMember" data-type="column">Add column</button><button data-act="addMember" data-type="wall">Add wall</button>
      <button data-act="renumber">Renumber by position</button><button data-act="gridRefs">Grid refs from keyplan</button><span class="spacer"></span>
</div>
      ${P.members.length ? `<div class="scroll"><table class="t memtbl"><tr><th>Ref</th><th>Type</th><th>Shape</th><th>b / Ø / t (mm)</th><th>d / length (mm)</th><th>Self-wt</th><th>Grid</th><th>Top level</th><th>Bottom level</th><th>On plan</th><th>Base ULS (kN)</th><th>Notes</th><th></th></tr>${rows}</table></div>` : '<div class="empty">No members yet. Add them here, detect them from a DXF on the Keyplan tab, or import an old sheet.</div>'}
    </div>`;
  }

  // ---------- Takedown grid (same layout as the original sheet: 3 rows per member, levels across) ----------
  // row 1 floor reaction Dead | Live (typed in), row 2 cumulative Dead | Live, row 3 SLS | ULS
  const rowAt = (r, i) => (r && r.rows ? r.rows.find(x => x.i === +i) : null) || {};
  function matchSearch(m, q) {
    q = (q || '').trim().toLowerCase(); if (!q) return true;
    const hay = [m.ref, m.grid, m.notes, m.type].map(s => String(s || '').toLowerCase());
    return q.split(/[,;]+|\s+/).filter(Boolean).some(t => {
      if (t.endsWith('=')) return hay[0] === t.slice(0, -1);
      return hay.some(h => h.includes(t));
    });
  }
  function gridFilter(m) {
    if (!matchSearch(m, ui.search)) return false;
    const f = ui.gridShow || 'all';
    if (f === 'column' || f === 'wall') return m.type === f;
    if (f === 'flag') return R.checks.some(c => c.memberId === m.id && c.sev !== 'info');
    return true;
  }
  function tdGrid(opts) {
    opts = opts || {};
    const li = LTD.levelIndex(P), s = P.settings, piles = s.piles || [];
    const list = opts.members || P.members;
    const flags = {};
    R.checks.forEach(c => { if (c.memberId && c.level) flags[c.memberId + '|' + c.level] = c.msg; });
        const lv = P.levels;
    const head1 = lv.map(l => `<th colspan="2" class="lv" title="Datum ${LTD.fmt(l.datum, 2)} m">${esc(l.name)}</th>`).join('');
    const head2 = lv.map(() => '<th>Dead</th><th>Live</th>').join('');
    const sumHead = `<th rowspan="2">Base<br>Dead</th><th rowspan="2">Base<br>Live</th><th rowspan="2">SLS</th><th rowspan="2">ULS</th>${opts.compact ? '' : `<th rowspan="2">kN/m<br>SLS / ULS</th>${piles.map(p => `<th rowspan="2">${esc(p.name)}<br>no.</th>`).join('')}<th rowspan="2">Pad<br>(m)</th><th rowspan="2">Min col<br>(mm)</th>`}`;
    const v = (x) => x ? f1(x) : '';
    const D = opts.D !== undefined ? opts.D : (opts.report ? null : markD());
    const bm = {}; if (D) D.base.forEach(x => { bm[x.ref] = x; });
    const body = list.map((m, mi) => {
      const r = R.members[m.id]; if (!r) return '';
      const [top, bot] = LTD.memberRange(P, m, li);
      const L = P.loads[m.id] || {};
      const off = (i) => i < top || i > bot;
      const exAt = (lid) => (P.extras || []).some(x => x.memberId === m.id && x.levelId === lid);
      const cell = (i, k, cls) => off(i) ? '<td class="off"></td>' : `<td class="num ${cls || ''}" data-o="${m.id}|${i}|${k}">${v(rowAt(r, i)[k])}</td>`;
      const r1 = lv.map((l, i) => { const fl = flags[m.id + '|' + l.name], ex = exAt(l.id), sn = srcName(l.id), ck = m.ref + '|' + l.name;
        const rcG = D && (D.cells[ck + '|g'] !== undefined || D.exAt[ck]), rcQ = D && (D.cells[ck + '|q'] !== undefined || D.exAt[ck]), was = D && D.floor[ck] ? `was ${f1(D.floor[ck].gF)} | ${f1(D.floor[ck].qF)} at ${D.from}` : '';
        const t = [fl, ex ? 'includes a named extra load' : '', sn ? 'same as ' + sn : '', rcG || rcQ ? was : ''].filter(Boolean).join('; ');
        return off(i) ? '<td class="off"></td><td class="off"></td>' : `<td class="num fl${fl ? ' flag' : ''}${ex ? ' ex' : ''}${rcG ? ' rc' : ''}" ${t ? `title="${esc(t)}"` : ''} data-o="${m.id}|${i}|gF">${v(rowAt(r, i).gF)}</td><td class="num fl${ex ? ' ex' : ''}${rcQ ? ' rc' : ''}" ${rcQ && was ? `title="${esc(was)}"` : ''} data-o="${m.id}|${i}|qF">${v(rowAt(r, i).qF)}</td>`; }).join('');
      const r2 = lv.map((l, i) => cell(i, 'G', 'cum') + cell(i, 'Q', 'cum')).join('');
      const r3 = lv.map((l, i) => cell(i, 'SLS', 'sls') + cell(i, 'ULS', 'uls')).join('');
      const st = (m.stages || []).filter(x => x.fromLevel && li[x.fromLevel] !== undefined);
      const size = `${sizeTxt(m)}${st.map(x => `<div class="hint">${x.b}x${x.d} from ${esc(lvlName(x.fromLevel))}</div>`).join('')}${m.type === 'wall' ? `<div class="hint">L = ${LTD.fmt((+m.d || 0) / 1000, 2)} m</div>` : ''}`;
      const pm = r.perM;
      const bx = bm[m.ref], bt = (k) => bx ? ` title="was ${f1(k === 'SLS' ? bx.oldSLS : bx.old)} at ${esc(D.from)} (${bx.d > 0 ? '+' : ''}${f1(bx.d)} kN ULS)"` : '';
      const sum = `<td rowspan="3" class="num bs" data-s="${m.id}|G">${f1(r.baseG)}</td><td rowspan="3" class="num bs" data-s="${m.id}|Q">${f1(r.baseQ)}</td><td rowspan="3" class="num bs${bx ? ' rc' : ''}"${bt('SLS')} data-s="${m.id}|SLS">${f1(r.baseSLS)}</td><td rowspan="3" class="num bs ub${bx ? ' rc' : ''}"${bt('ULS')} data-s="${m.id}|ULS">${f1(r.baseULS)}${bx ? `<div class="dl ${bx.d > 0 ? 'up' : 'down'}">${bx.d > 0 ? '+' : ''}${f1(bx.d)}</div>` : ''}</td>`
        + (opts.compact ? '' : `<td rowspan="3" class="num bs" data-s="${m.id}|perM">${pm ? f0(pm.SLS) + ' / ' + f0(pm.ULS) : ''}</td>${r.piles.map((p, k) => `<td rowspan="3" class="num bs" data-s="${m.id}|p${k}" title="SLS / capacity = ${f2(p.ratio)}">${p.n ?? ''}</td>`).join('')}<td rowspan="3" class="num bs" data-s="${m.id}|pad">${f2(r.padSide)}</td><td rowspan="3" class="num bs" data-s="${m.id}|min">${f0(r.minCol)}</td>`);
      const refCell = opts.report ? `<b>${esc(m.ref)}</b>` : `<a class="ref" data-act="detail" data-id="${m.id}">${esc(m.ref)}</a>`;
      return `<tbody class="blk" data-mref="${m.id}" ${!opts.report && !gridFilter(m) ? 'hidden' : ''}>
        <tr class="r1"><td rowspan="3" class="mref">${refCell}<div class="hint">${m.type === 'wall' ? 'Wall' : 'Col'}${m.grid ? ' · ' + esc(m.grid) : ''}</div>${D && D.added[m.ref] ? `<span class="newtag">new since ${esc(D.from)}</span>` : ''}</td><td rowspan="3" class="size${D && D.members.some(x => x.ref === m.ref && x.kind === 'size') ? ' rc' : ''}">${size}</td><td class="lab">Floor</td>${r1}${sum}</tr>
        <tr class="r2"><td class="lab">Cumulative</td>${r2}</tr>
        <tr class="r3"><td class="lab">SLS | ULS</td>${r3}</tr></tbody>`;
    }).join('');
    return `<table class="t tdg"><thead><tr><th rowspan="2">Ref</th><th rowspan="2">Size (mm)</th><th rowspan="2"></th>${head1}${sumHead}</tr><tr>${head2}</tr></thead>${body}</table>`;
  }
  // refresh one member's calculated cells in place (keeps focus while typing)
  function updateMemberBlock(mid) {
    const r = R.members[mid]; if (!r) return;
    $$(`[data-o^="${mid}|"]`).forEach(td => { const [, i, k] = td.dataset.o.split('|'); const x = rowAt(r, i)[k]; td.textContent = x ? f1(x) : ''; });
    const set = (k, t) => { const e = $(`[data-s="${mid}|${k}"]`); if (e) e.textContent = t; };
    set('G', f1(r.baseG)); set('Q', f1(r.baseQ)); set('SLS', f1(r.baseSLS)); set('ULS', f1(r.baseULS));
    set('perM', r.perM ? f0(r.perM.SLS) + ' / ' + f0(r.perM.ULS) : ''); r.piles.forEach((p, k) => set('p' + k, p.n ?? '')); set('pad', f2(r.padSide)); set('min', f0(r.minCol));
  }
  function applySearch() {
    const q = ui.search || '';
    $$('[data-mref]').forEach(el => { const m = P.members.find(x => x.id === el.dataset.mref); if (!m) return; el.hidden = el.classList.contains('blk') ? !gridFilter(m) : !matchSearch(m, q); });
    const n = P.members.filter(m => matchSearch(m, q)).length;
    const c = $('#searchCount'); if (c) c.textContent = q ? `${n} of ${P.members.length}` : '';
    if (tab === 'keyplan') kpRedraw();
  }
  // ---------- Input (typing) ----------
  function srcName(lid) { const sid = LTD.sourceLevel(P, lid); return sid !== lid ? lvlName(sid) : ''; }
  function inputByMember() {
    const li = LTD.levelIndex(P);
    const flags = {};
    R.checks.forEach(c => { if (c.memberId && c.level) flags[c.memberId + '|' + c.level] = c.msg; });
    const impSet = new Set(P.lastImportCells || []), MD = markD();
    const head1 = P.levels.map(l => { const sn = srcName(l.id); return `<th colspan="2" class="lv ${sn ? 'linked' : ''}">${esc(l.name)}${sn ? `<div class="hint">= ${esc(sn)}</div>` : ''}</th>`; }).join('');
    const head2 = P.levels.map(() => '<th>Dead</th><th>Live</th>').join('');
    const rows = P.members.map((m, mi) => {
      const [top, bot] = LTD.memberRange(P, m, li);
      const L = P.loads[m.id] || {};
      const cells = P.levels.map((l, i) => {
        if (i < top || i > bot) return '<td class="off"></td><td class="off"></td>';
        const sn = srcName(l.id);
        if (sn) { const v = LTD.loadAt(P, m.id, l.id); return `<td class="num lnk" title="Same as ${esc(sn)}">${v.g ?? ''}</td><td class="num lnk" title="Same as ${esc(sn)}">${v.q ?? ''}</td>`; }
        const v = L[l.id] || {};
        const fl = flags[m.id + '|' + l.name], im = impSet.has(m.id + '|' + l.id) ? ' imp' : '';
        const og = MD ? MD.cells[m.ref + '|' + l.name + '|g'] : undefined, oq = MD ? MD.cells[m.ref + '|' + l.name + '|q'] : undefined;
        return `<td class="g${im} ${fl ? 'flag' : ''}${og !== undefined ? ' rc' : ''}" ${fl || og !== undefined ? `title="${esc([fl, og !== undefined ? 'was ' + og + ' at ' + MD.from : ''].filter(Boolean).join('; '))}"` : ''}><input type="text" inputmode="decimal" autocomplete="off" data-load="${m.id}|${l.id}|g" data-r="${mi}" data-c="${i * 2}" value="${v.g ?? ''}"></td><td class="q${im}${oq !== undefined ? ' rc' : ''}" ${oq !== undefined ? `title="was ${oq} at ${esc(MD.from)}"` : ''}><input type="text" inputmode="decimal" autocomplete="off" data-load="${m.id}|${l.id}|q" data-r="${mi}" data-c="${i * 2 + 1}" value="${v.q ?? ''}"></td>`;
      }).join('');
      const r = R.members[m.id] || {};
      return `<tr data-mref="${m.id}" ${matchSearch(m, ui.search) ? '' : 'hidden'}><td class="mref"><a class="ref" data-act="detail" data-id="${m.id}">${esc(m.ref)}</a></td>${cells}<td class="num" data-s="${m.id}|SLS">${f0(r.baseSLS)}</td><td class="num" data-s="${m.id}|ULS">${f0(r.baseULS)}</td></tr>`;
    }).join('');
    const addRow = `<tr class="addrow"><td class="mref"><input id="newRef" placeholder="+ add" title="Type a new reference (C.. for a column, W.. for a wall) and press Enter"></td><td colspan="${P.levels.length * 2 + 2}" class="hint">Type a new member reference here and press Enter to add a row.</td></tr>`;
    return `<div class="scroll"><table class="t loadgrid"><tr><th rowspan="2">Member</th>${head1}<th rowspan="2">Base SLS (kN)</th><th rowspan="2">Base ULS (kN)</th></tr><tr>${head2}</tr>${rows}${addRow}</table></div>`;
  }
  function inputByLevel() {
    const li = LTD.levelIndex(P);
    if (!P.levels.some(l => l.id === ui.inLevel)) ui.inLevel = P.levels[0].id;
    const lid = ui.inLevel, i = li[lid], lev = P.levels[i], above = P.levels[i - 1];
    const sid = LTD.sourceLevel(P, lid), linked = sid !== lid;
    const flags = {};
    R.checks.forEach(c => { if (c.memberId && c.level === lev.name) flags[c.memberId] = c.msg; });
    const impSet = new Set(P.lastImportCells || []), MD = markD();
    const tabs = P.levels.map(l => `<button class="small ${l.id === lid ? 'on' : ''}" data-act="inLevel" data-id="${l.id}" title="${srcName(l.id) ? 'Same as ' + esc(srcName(l.id)) : ''}">${esc(l.name)}${srcName(l.id) ? ' =' : ''}</button>`).join('');
    const others = P.levels.filter(l => l.id !== lid && LTD.sourceLevel(P, l.id) !== lid);
    let n = 0;
    const rows = P.members.map((m, mi) => {
      const [top, bot] = LTD.memberRange(P, m, li);
      if (i < top || i > bot) return '';
      const v = LTD.loadAt(P, m.id, lid), va = above && i - 1 >= top ? LTD.loadAt(P, m.id, above.id) : null;
      const r = rowAt(R.members[m.id], i);
      const ex = (P.extras || []).filter(x => x.memberId === m.id && x.levelId === lid);
      const im = impSet.has(m.id + '|' + lid) ? ' imp' : '', fl = flags[m.id];
      const og = MD ? MD.cells[m.ref + '|' + lev.name + '|g'] : undefined, oq = MD ? MD.cells[m.ref + '|' + lev.name + '|q'] : undefined;
      const row = n++;
      const inp = linked ? `<td class="num lnk">${v.g ?? ''}</td><td class="num lnk">${v.q ?? ''}</td>`
        : `<td class="g${im} ${fl ? 'flag' : ''}${og !== undefined ? ' rc' : ''}" ${fl || og !== undefined ? `title="${esc([fl, og !== undefined ? 'was ' + og + ' at ' + MD.from : ''].filter(Boolean).join('; '))}"` : ''}><input type="text" inputmode="decimal" autocomplete="off" data-load="${m.id}|${lid}|g" data-r="${row}" data-c="0" value="${v.g ?? ''}"></td><td class="q${im}${oq !== undefined ? ' rc' : ''}" ${oq !== undefined ? `title="was ${oq} at ${esc(MD.from)}"` : ''}><input type="text" inputmode="decimal" autocomplete="off" data-load="${m.id}|${lid}|q" data-r="${row}" data-c="1" value="${v.q ?? ''}"></td>`;
      return `<tr data-mref="${m.id}" ${matchSearch(m, ui.search) ? '' : 'hidden'}><td class="mref"><a class="ref" data-act="detail" data-id="${m.id}">${esc(m.ref)}</a></td><td>${m.type === 'wall' ? 'Wall' : 'Col'}</td><td>${esc(m.grid || '')}</td><td>${sizeTxt(m)}</td>
        <td class="num hint">${va ? (va.g ?? '') : ''}</td><td class="num hint">${va ? (va.q ?? '') : ''}</td>${inp}
        <td class="hint">${ex.map(x => esc(x.desc || 'extra') + ' ' + (x.g || 0) + '/' + (x.q || 0)).join('; ')}</td>
        <td class="num" data-o="${m.id}|${i}|G">${f1(r.G)}</td><td class="num" data-o="${m.id}|${i}|Q">${f1(r.Q)}</td><td class="num" data-o="${m.id}|${i}|SLS">${f1(r.SLS)}</td><td class="num" data-o="${m.id}|${i}|ULS"><b>${f1(r.ULS)}</b></td></tr>`;
    }).join('');
    return `<div class="row" style="margin-bottom:8px;gap:3px"><span class="hint" style="margin-right:4px">Level</span><button class="small" data-act="inLevelStep" data-d="-1" ${i === 0 ? 'disabled' : ''}>◀</button>${tabs}<button class="small" data-act="inLevelStep" data-d="1" ${i === P.levels.length - 1 ? 'disabled' : ''}>▶</button></div>
      <div class="row" style="margin-bottom:8px">
        ${linked ? `<div class="notes" style="flex:1"><b>${esc(lev.name)} is the same as ${esc(lvlName(sid))}</b> (typical floor). Its loads follow ${esc(lvlName(sid))} and can't be typed here. <button class="small primary" data-act="makeUnique" data-id="${lid}">Make unique</button> <span class="hint">copies the current values into ${esc(lev.name)} so you can edit them.</span></div>`
        : `<label class="hint">Typical floor: make ${esc(lev.name)} the same as</label><select data-act2="sameAs" data-id="${lid}"><option value="">(unique: typed here)</option>${others.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>`}
      </div>
      <div class="scroll"><table class="t loadgrid bylevel"><tr><th rowspan="2">Member</th><th rowspan="2">Type</th><th rowspan="2">Grid</th><th rowspan="2">Size (mm)</th><th colspan="2">${above ? esc(above.name) + ' (above)' : ''}</th><th colspan="2" class="lv">${esc(lev.name)} floor reaction</th><th rowspan="2">Extra loads</th><th colspan="4">Cumulative in lift below ${esc(lev.name)}</th></tr>
      <tr><th>Dead</th><th>Live</th><th>Dead</th><th>Live</th><th>ΣDead</th><th>ΣLive</th><th>SLS</th><th>ULS</th></tr>${rows || '<tr><td colspan="13" class="empty">No members run through this level.</td></tr>'}</table></div>`;
  }
  function vLoads() {
    const extras = (P.extras || []).map(x => `<tr><td><select data-x="${x.id}" data-xf="memberId">${memOpts(x.memberId)}</select></td><td><select data-x="${x.id}" data-xf="levelId">${lvlOpts(x.levelId)}</select></td>
      <td><input data-x="${x.id}" data-xf="desc" value="${esc(x.desc)}"></td><td><input class="inp" type="number" step="any" data-x="${x.id}" data-xf="g" value="${x.g ?? ''}"></td><td><input class="inp" type="number" step="any" data-x="${x.id}" data-xf="q" value="${x.q ?? ''}"></td><td><button class="small danger" data-act="delExtra" data-id="${x.id}">✕</button></td></tr>`).join('');
    const last = (P.importLog || []).slice(-1)[0];
    const view = ui.inView || 'member';
    return `<div class="pagehead"><h2>5 · Loads</h2><span class="hint">Unfactored floor reactions, kN. Type like Excel: arrows move, Enter goes down, paste a block from Excel. ${info('Walls: total load along the wall. Grey cells follow a typical floor (see Levels or the one-level view). Results are on the Takedown and Summary pages.')}</span></div>
    <div class="card"><div class="row" style="margin-bottom:8px">
      <div class="seg"><button class="${view === 'member' ? 'on' : ''}" data-act="inView" data-v="member">All levels</button><button class="${view === 'level' ? 'on' : ''}" data-act="inView" data-v="level">One level at a time</button></div>
      <button data-act="importCsv" style="margin-left:12px">${last ? 'Re-import reactions and compare' : 'Import reactions (RAM / Tekla / CSV / Excel)'}</button>
      <span class="spacer"></span><button data-act="clearLoads" class="small danger">Clear all loads</button></div>
      ${last ? `<p class="hint" style="margin:0 0 6px">Last import: ${esc(last.name)}, ${esc(last.date)}. ${(P.lastImportCells || []).length ? '<span class="impkey">Blue</span> cells were changed by it. <a class="ref" data-act="clearImpMarks">Clear marks</a>' : ''}</p>` : ''}
      ${!P.members.length ? '<div class="empty">Add members first.</div>' : view === 'level' ? inputByLevel() : inputByMember()}
    </div>
    <div class="card"><h3>Named extra loads ${info('For loads that need to be traceable, such as a water tank, plant or a transfer. Added to the floor reaction at that level, with contingency.')}</h3>
      <table class="t" style="max-width:900px"><tr><th>Member</th><th>Level</th><th>Description</th><th>Dead (kN)</th><th>Live (kN)</th><th></th></tr>${extras}</table>
      <button class="small" data-act="addExtra" style="margin-top:6px" ${P.members.length ? '' : 'disabled'}>+ Extra load</button></div>`;
  }
  function vTakedown() {
    const chip = (k, l) => `<button class="${(ui.gridShow || 'all') === k ? 'on' : ''}" data-act="gridShow" data-k="${k}">${l}</button>`;
    return `<div class="pagehead"><h2>Takedown</h2><span class="hint">As the original sheet: per member, Floor Dead | Live, Cumulative Dead | Live, then SLS | ULS. Base loads on the right. kN. ${info('Floor includes contingency and extra loads. Cumulative is the load in the lift below the level, including self-weight' + (P.settings.llrMode !== 'none' ? ' and live load reduction' : '') + '. Click a reference for the member panel. Edit loads on the Loads page.')}</span></div>
      <div class="card"><div class="row" style="margin-bottom:8px"><div class="seg">${chip('all', 'All')}${chip('column', 'Columns')}${chip('wall', 'Walls')}${chip('flag', 'With warnings')}</div></div>
      ${P.members.length ? `<div class="scroll tdscroll">${tdGrid()}</div>` : '<div class="empty">Add members first.</div>'}</div>`;
  }

  // ---------- Results ----------
  function vResults() {
    const s = P.settings;
    const piles = s.piles || [];
    const lg = P.legacy && P.legacy.members;
    const all = P.members.filter(m => R.members[m.id]);
    const cols = all.filter(m => m.type !== 'wall'), walls = all.filter(m => m.type === 'wall');
    const tot = (k) => all.reduce((a, m) => a + (R.members[m.id][k] || 0), 0);
    const maxBy = (list, f) => list.reduce((a, m) => !a || f(m) > f(a) ? m : a, null);
    const hc = maxBy(cols, m => R.members[m.id].baseULS), hw = maxBy(walls, m => (R.members[m.id].perM || {}).ULS || 0);
    const errs = R.checks.filter(c => c.sev === 'error').length, warns = R.checks.filter(c => c.sev === 'warn').length;
    const card = (lab, val, sub, act) => `<div class="kpi big" ${act || ''}><span>${lab}</span><b>${val}</b><small>${sub || ''}</small></div>`;
    const ref = (m) => `<a class="ref" data-act="detail" data-id="${m.id}">${esc(m.ref)}</a>`;
    const oldCols = (m, r) => { if (!lg) return ''; const L = lg[m.ref]; const dl = L ? r.baseULS - L.baseULS : null; return `<td class="num">${L ? f1(L.baseULS) : ''}</td><td class="num ${dl !== null && Math.abs(dl) > 0.5 ? 'diffbad' : 'diffok'}">${dl !== null ? (Math.abs(dl) < 0.05 ? '0.0' : f1(dl)) : ''}</td>`; };
    const RD = getD(), rb = {}; if (RD) RD.base.forEach(x => { rb[x.ref] = x; });
    const revHead = RD ? `<th>Change since ${esc(RD.from)}<br><span class="hint">ULS kN</span></th>` : '';
    const revCell = (m) => { if (!RD) return ''; if (RD.added[m.ref]) return '<td><span class="newtag">new</span></td>'; const x = rb[m.ref]; return x ? `<td class="num rc ${x.d > 0 ? 'up' : 'down'}" title="was ${f1(x.old)} kN">${x.d > 0 ? '+' : ''}${f1(x.d)}</td>` : '<td class="num hint">-</td>'; };
    const flagCell = (m) => { const c = R.checks.filter(x => x.memberId === m.id && x.sev !== 'info'); return `<td>${c.length ? `<span class="sev ${c.some(x => x.sev === 'error') ? 'error' : 'warn'}" title="${esc(c.map(x => (x.level ? x.level + ': ' : '') + x.msg).join('\n'))}">${c.length}</span>` : ''}</td>`; };
    const colRows = cols.map(m => { const r = R.members[m.id]; return `<tr data-mref="${m.id}"><td>${ref(m)}</td><td>${esc(m.grid || '')}</td><td>${sizeTxt(m)}</td><td class="num">${f1(r.baseG)}</td><td class="num">${f1(r.baseQ)}</td><td class="num">${f1(r.baseSLS)}</td><td class="num"><b>${f1(r.baseULS)}</b></td>${r.piles.map(p => `<td class="num" title="SLS / capacity = ${f2(p.ratio)}">${p.n ?? ''}</td>`).join('')}<td class="num">${f2(r.padSide)}</td><td class="num">${f0(r.minCol)}</td>${revCell(m)}${flagCell(m)}${oldCols(m, r)}</tr>`; }).join('');
    const wallRows = walls.map(m => { const r = R.members[m.id]; return `<tr data-mref="${m.id}"><td>${ref(m)}</td><td>${esc(m.grid || '')}</td><td>${sizeTxt(m)}</td><td class="num">${f1(r.baseG)}</td><td class="num">${f1(r.baseQ)}</td><td class="num">${f1(r.baseSLS)}</td><td class="num"><b>${f1(r.baseULS)}</b></td><td class="num">${r.perM ? f1(r.perM.SLS) : ''}</td><td class="num"><b>${r.perM ? f1(r.perM.ULS) : ''}</b></td>${revCell(m)}${flagCell(m)}${oldCols(m, r)}</tr>`; }).join('');
    const pileHead = piles.map(p => `<th>${esc(p.name)}<br><span class="hint">${p.cap} kN</span></th>`).join('');
    const oldHead = lg ? '<th>Old sheet ULS</th><th>Diff</th>' : '';
    const floors = R.floors.map(f => `<tr><td>${esc(f.level)}</td><td class="num">${LTD.fmt(f.datum, 2)}</td><td class="num">${f0(f.g)}</td><td class="num">${f0(f.sw)}</td><td class="num">${f0(f.q)}</td><td class="num">${f0(f.sls)}</td><td class="num">${f0(f.uls)}</td><td class="num">${f0(f.cumULS)}</td><td class="num">${LTD.fmt(f.theta, 5)}</td><td class="num"><b>${f1(f.ehf)}</b></td></tr>`).join('');
    const ft = R.floors.reduce((a, f) => ({ g: a.g + f.g, sw: a.sw + f.sw, q: a.q + f.q, sls: a.sls + f.sls, uls: a.uls + f.uls, ehf: a.ehf + f.ehf }), { g: 0, sw: 0, q: 0, sls: 0, uls: 0, ehf: 0 });
    return `<div class="pagehead"><h2>Summary</h2><span class="hint">Base loads in the lift below each member's lowest level, incl. self-weight. Click a reference for its full takedown.</span></div>
    <div class="kpis">${card('Total base ULS', f0(tot('baseULS')), 'kN')}${card('Total base SLS', f0(tot('baseSLS')), 'kN')}
      ${hc ? card('Heaviest column', `${esc(hc.ref)} · ${f0(R.members[hc.id].baseULS)}`, 'kN ULS', `data-act="detail" data-id="${hc.id}" style="cursor:pointer"`) : ''}
      ${hw ? card('Heaviest wall', `${esc(hw.ref)} · ${f0(R.members[hw.id].perM.ULS)}`, 'kN/m ULS', `data-act="detail" data-id="${hw.id}" style="cursor:pointer"`) : ''}
      ${card('Members', `${cols.length} col · ${walls.length} wall`, `${P.levels.length} levels`)}
      ${card('Checks', `${errs} errors · ${warns} warnings`, 'see list below', `data-act="gotoChecks" style="cursor:pointer"`)}</div>
    ${cols.length ? `<div class="card"><h3>Columns</h3><div class="scroll"><table class="t"><tr><th>Ref</th><th>Grid</th><th>Size (mm)</th><th>Dead (kN)</th><th>Live (kN)</th><th>SLS (kN)</th><th>ULS (kN)</th>${pileHead}<th>Pad (m)<br><span class="hint">${s.bearing} kPa</span></th><th>Min sq. col (mm)<br><span class="hint">${s.colStress} N/mm²</span></th>${revHead}<th>Flags</th>${oldHead}</tr>${colRows}</table></div></div>` : ''}
    ${walls.length ? `<div class="card"><h3>Walls</h3><div class="scroll"><table class="t"><tr><th>Ref</th><th>Grid</th><th>t × L (mm)</th><th>Dead (kN)</th><th>Live (kN)</th><th>SLS (kN)</th><th>ULS (kN)</th><th>SLS (kN/m)</th><th>ULS (kN/m)</th>${revHead}<th>Flags</th>${oldHead}</tr>${wallRows}</table></div></div>` : ''}
    <details class="card" open><summary>Floor totals and equivalent horizontal forces</summary>
      <table class="t" style="max-width:1100px;margin-top:8px"><tr><th>Level</th><th>Datum (m)</th><th>Dead floor (kN)</th><th>Self-wt (kN)</th><th>Live floor (kN)</th><th>SLS (kN)</th><th>ULS (kN)</th><th>Cumulative ULS (kN)</th><th>θi</th><th>EHF Hi (kN)</th></tr>${floors}
      <tr><td><b>Total</b></td><td></td><td class="num"><b>${f0(ft.g)}</b></td><td class="num"><b>${f0(ft.sw)}</b></td><td class="num"><b>${f0(ft.q)}</b></td><td class="num"><b>${f0(ft.sls)}</b></td><td class="num"><b>${f0(ft.uls)}</b></td><td></td><td></td><td class="num"><b>${f1(ft.ehf)}</b></td></tr></table></details>
    <details class="card" id="checks" ${errs + warns ? 'open' : ''}><summary>Checks (${R.checks.length})</summary><div style="margin-top:8px">${checksTable(R.checks)}</div></details>`;
  }
  function checksTable(list) {
    if (!list.length) return '<p class="hint">No issues found.</p>';
    const order = { error: 0, warn: 1, info: 2 };
    return `<table class="t"><tr><th>Severity</th><th>Rule</th><th>Member</th><th>Level</th><th>Message</th></tr>${list.slice().sort((a, b) => order[a.sev] - order[b.sev]).map(c => `<tr><td><span class="sev ${c.sev}">${c.sev}</span></td><td title="${esc(LTD.RULES[c.rule] || '')}">${esc(c.rule || '')}</td><td>${c.memberId ? `<a class="ref" data-act="detail" data-id="${c.memberId}">${esc(c.ref)}</a>` : ''}</td><td>${esc(c.level || '')}</td><td>${esc(c.msg)}</td></tr>`).join('')}</table>`;
  }

  // ---------- Member detail modal ----------
  function openDetail(id) {
    const m = P.members.find(x => x.id === id); if (!m) return;
    ui.selected = id;
    const r = R.members[id], s = P.settings;
    const li = LTD.levelIndex(P), [top, bot] = LTD.memberRange(P, m, li);
    const rows = r.rows.map((x, k, a) => `<tr class="${k === a.length - 1 ? 'base' : ''}"><td>${esc(x.level)}</td><td class="num">${f1(x.gF)}</td><td class="num">${f1(x.qF)}</td><td class="num">${f1(x.sw)}</td><td class="num">${f1(x.G)}</td><td class="num">${f1(x.Q)}${x.factor !== 1 ? ` <span class="hint">×${LTD.fmt(x.factor, 2)}</span>` : ''}</td><td class="num">${f1(x.SLS)}</td><td class="num"><b>${f1(x.ULS)}</b></td></tr>`).join('');
    const stages = (m.stages || []).map((st, i) => `<tr><td><select data-stage="${i}" data-sf="fromLevel">${lvlOpts(st.fromLevel)}</select></td><td><input type="number" data-stage="${i}" data-sf="b" value="${st.b}"></td><td><input type="number" data-stage="${i}" data-sf="d" value="${st.d}"></td><td><button class="small danger" data-act="delStage" data-i="${i}">✕</button></td></tr>`).join('');
    const ex = (P.extras || []).filter(x => x.memberId === id).map(x => `<li>${esc(lvlName(x.levelId))}: ${esc(x.desc || 'Extra')}, Dead ${x.g || 0} / Live ${x.q || 0} kN</li>`).join('');
    const ch = R.checks.filter(c => c.memberId === id);
    const L = P.legacy && P.legacy.members && P.legacy.members[m.ref];
    const kpi = (lab, v, u, strong) => `<div class="kpi ${strong ? 'strong' : ''}"><span>${lab}</span><b>${v}</b><small>${u || ''}</small></div>`;
    const i = P.members.indexOf(m), prev = P.members[i - 1], next = P.members[i + 1];
    $('#modalBody').innerHTML = `<div class="dr-head"><div><h2 style="margin:0">${esc(m.ref)}</h2><div class="hint">${m.type === 'wall' ? 'Wall' : 'Column'} · ${sizeTxt(m)} mm${m.grid ? ' · grid ' + esc(m.grid) : ''} · ${esc(P.levels[top].name)} to ${esc(P.levels[bot].name)}</div></div>
        <div class="row"><button class="small" data-act="detail" data-id="${prev ? prev.id : ''}" ${prev ? '' : 'disabled'} title="Previous member">◀</button><button class="small" data-act="detail" data-id="${next ? next.id : ''}" ${next ? '' : 'disabled'} title="Next member">▶</button></div></div>
      <div class="kpis">${kpi('Base ULS', f0(r.baseULS), 'kN', true)}${kpi('Base SLS', f0(r.baseSLS), 'kN')}${kpi('Dead', f0(r.baseG), 'kN')}${kpi('Live', f0(r.baseQ), 'kN')}
        ${r.perM ? kpi('Line load ULS', f0(r.perM.ULS), 'kN/m') : ''}${r.piles.map(p => kpi(esc(p.name), p.n ?? '-', 'piles')).join('')}${kpi('Pad', f2(r.padSide), 'm square')}${m.type !== 'wall' ? kpi('Min column', f0(r.minCol), 'mm sq.') : ''}</div>
      ${(() => { const RD = getD(); if (!RD) return ''; if (RD.added[m.ref]) return `<div class="notes">New since ${esc(RD.from)}.</div>`; const x = RD.base.find(b => b.ref === m.ref); const n = RD.loads.filter(l => l.ref === m.ref).length; return x || n ? `<div class="notes">Since ${esc(RD.from)}: base ULS ${f1(x ? x.old : r.baseULS)} → <b>${f1(r.baseULS)}</b> kN${x ? ` (${x.d > 0 ? '+' : ''}${f1(x.d)})` : ''}${n ? `, ${n} floor load${n > 1 ? 's' : ''} changed` : ''}.</div>` : ''; })()}
      ${ch.length ? `<div class="drchecks">${ch.map(c => `<div><span class="sev ${c.sev}">${c.sev}</span> ${c.level ? esc(c.level) + ': ' : ''}${esc(c.msg)}</div>`).join('')}</div>` : ''}
      <div class="row" style="margin:10px 0"><button class="small primary" data-act="editLoads" data-id="${m.id}">Edit loads</button><button class="small" data-act="showOnPlan" data-id="${m.id}">Show on keyplan</button></div>
      <h3>Takedown (kN)</h3>
      <table class="t compact"><tr><th>Level</th><th>Floor dead</th><th>Floor live</th><th>Self-wt</th><th>Σ Dead</th><th>Σ Live</th><th>SLS</th><th>ULS</th></tr>${rows}</table>
      <p class="hint">Floor values include ${s.contG}% / ${s.contQ}% contingency and extra loads.${L ? ` Old sheet base: Dead ${f1(L.baseG)}, Live ${f1(L.baseQ)}, ULS ${f1(L.baseULS)} kN.` : ''}</p>
      <h3>Extra loads</h3>${ex ? `<ul>${ex}</ul>` : '<p class="hint">None.</p>'}
      <h3>Size changes down the building ${info('The base size applies from the top. Each row changes the size from that level downward.')}</h3>
      ${stages ? `<table class="t compact"><tr><th>From level down</th><th>b / t (mm)</th><th>d / L (mm)</th><th></th></tr>${stages}</table>` : ''}<button class="small" data-act="addStage" style="margin-top:6px">+ Size change</button>
      ${m.notes ? `<h3>Notes</h3><p>${esc(m.notes)}</p>` : ''}`;
    $('#modal').classList.add('drawer');
    $('#modal').hidden = false;
    $('#modal').dataset.member = id;
  }

  // ---------------- Keyplan ----------------
  function kpExt() {
    const pts = [];
    const kp = P.keyplan;
    if (kp && kp.prims && kp.prims.length) { const e = D.extents(kp.prims.filter(p => (kp.layers[p.layer] || {}).visible !== false)); pts.push([e.minx, e.miny], [e.maxx, e.maxy]); }
    if (kp && kp.underlay) { const u = kp.underlay; pts.push([u.x, u.y], [u.x + u.w, u.y + u.h]); }
    P.members.forEach(m => { if (has(m.x)) { pts.push([+m.x, +m.y]); if (has(m.x2)) pts.push([+m.x2, +m.y2]); } });
    if (!pts.length) return { minx: 0, miny: 0, maxx: 30000, maxy: 20000, w: 30000, h: 20000 };
    return D.bbox(pts);
  }
  const has = (v) => v !== undefined && v !== null && v !== '' && !isNaN(+v);

  function colourFor(v, max) {
    if (!max) return '#9a5b3f';
    const t = Math.max(0, Math.min(1, v / max));
    const c = [[54, 104, 154], [47, 125, 79], [183, 121, 31], [184, 50, 50]];
    const k = Math.min(2, Math.floor(t * 3)), u = t * 3 - k;
    const a = c[k], b = c[k + 1];
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * u)},${Math.round(a[1] + (b[1] - a[1]) * u)},${Math.round(a[2] + (b[2] - a[2]) * u)})`;
  }

  /** Build keyplan SVG. opts: {view, forReport, labels, colour, trib} */
  function kpSVG(opts) {
    const kp = P.keyplan || {};
    const e = kpExt();
    const pad = Math.max(e.w, e.h) * 0.05 + 500;
    const vb = opts.view || { x: e.minx - pad, y: -(e.maxy + pad), w: e.w + 2 * pad, h: e.h + 2 * pad };
    const px = vb.w / 1000; // approx mm per screen px for ~1000px wide canvas
    const sw = px * 1.0;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" preserveAspectRatio="xMidYMid meet" id="${opts.forReport ? '' : 'kpsvg'}">`;
    s += `<rect x="${vb.x - vb.w}" y="${vb.y - vb.h}" width="${vb.w * 3}" height="${vb.h * 3}" fill="#fff"/>`;
    if (kp.underlay && kp.underlay.visible !== false) { const u = kp.underlay; s += `<image href="${u.src}" x="${u.x}" y="${-(u.y + u.h)}" width="${u.w}" height="${u.h}" opacity="${u.opacity ?? 0.6}" preserveAspectRatio="none"/>`; }
    if (opts.trib && ui.trib) {
      const maxA = Math.max(...Object.values(ui.trib).map(t => t.area), 1);
      Object.entries(ui.trib).forEach(([mid, t], k) => {
        const hue = (k * 67) % 360;
        t.polys.forEach(pg => { s += `<polygon points="${pg.map(q => q[0] + ',' + (-q[1])).join(' ')}" fill="hsl(${hue},55%,${opts.forReport ? 88 : 85}%)" stroke="hsl(${hue},40%,55%)" stroke-width="${sw * 0.8}"/>`; });
      });
    }
    if (kp.prims) {
      const roleStyle = { grid: `stroke="#8aa6c1" stroke-dasharray="${sw * 10},${sw * 4},${sw * 2},${sw * 4}"`, column: 'stroke="#555"', wall: 'stroke="#555"', boundary: 'stroke="#222"' };
      let paths = '', texts = '';
      kp.prims.forEach(p => {
        const ly = kp.layers[p.layer] || {}; if (ly.visible === false) return;
        const st = roleStyle[ly.role] || 'stroke="#b9b2ad"';
        if (p.t === 'pl') paths += `<polyline points="${p.pts.map(q => q[0] + ',' + (-q[1])).join(' ')}${p.closed ? ' ' + p.pts[0][0] + ',' + (-p.pts[0][1]) : ''}" fill="none" ${st} stroke-width="${sw * (ly.role === 'boundary' ? 1.6 : 1)}"/>`;
        else if (p.t === 'c') paths += `<circle cx="${p.x}" cy="${-p.y}" r="${p.r}" fill="none" ${ly.role === 'grid' ? 'stroke="#8aa6c1"' : st} stroke-width="${sw}"/>`;
        else if (p.t === 'txt') texts += `<text x="${p.x}" y="${-p.y}" font-size="${p.h}" fill="${ly.role === 'grid' ? '#36689a' : '#777'}" font-family="Arial" text-anchor="middle" dominant-baseline="central">${esc(p.s)}</text>`;
      });
      s += `<g vector-effect="non-scaling-stroke">${paths}</g>${texts}`;
    }
    if (kp.boundary && kp.boundary.length > 2) s += `<polygon points="${kp.boundary.map(q => q[0] + ',' + (-q[1])).join(' ')}" fill="none" stroke="#9a5b3f" stroke-width="${sw * 2}" stroke-dasharray="${sw * 8},${sw * 4}"/>`;
    if (ui.pending.length && !opts.forReport) s += `<polyline points="${ui.pending.map(q => q[0] + ',' + (-q[1])).join(' ')}" fill="none" stroke="#d9480f" stroke-width="${sw * 2}"/>` + ui.pending.map(q => `<circle cx="${q[0]}" cy="${-q[1]}" r="${sw * 4}" fill="#d9480f"/>`).join('');
    if (ui.detected && !opts.forReport) {
      ui.detected.cols.forEach(c => { s += `<circle cx="${c.x}" cy="${-c.y}" r="${sw * 10}" fill="none" stroke="#2f7d4f" stroke-width="${sw * 2}" stroke-dasharray="${sw * 3},${sw * 2}"/>`; });
      ui.detected.walls.forEach(w => { s += `<line x1="${w.x}" y1="${-w.y}" x2="${w.x2}" y2="${-w.y2}" stroke="#2f7d4f" stroke-width="${Math.max(w.t, sw * 6)}" stroke-opacity="0.35"/>`; });
    }
    // members
    const vals = P.members.map(m => (R.members[m.id] || {}).baseULS || 0);
    const maxV = Math.max(...vals, 1);
    const minVis = sw * 10; const fs = Math.max(sw * 11, Math.min(vb.w, vb.h) / 70);
    P.members.forEach(m => {
      if (!has(m.x)) return;
      const r = R.members[m.id] || {};
      const col = opts.colour === 'uls' ? colourFor(r.baseULS || 0, maxV) : '#9a5b3f';
      const sel = !opts.forReport && (ui.selected === m.id || (ui.search && matchSearch(m, ui.search)));
      if (!opts.forReport && ui.search && !matchSearch(m, ui.search)) s += '<g opacity="0.2">'; else s += '<g>';
      let lx = +m.x, ly = +m.y;
      if (m.type === 'wall' && has(m.x2)) {
        const t = Math.max(+m.b || 200, minVis * 0.6);
        s += `<line data-mid="${m.id}" x1="${m.x}" y1="${-m.y}" x2="${m.x2}" y2="${-m.y2}" stroke="${sel ? '#d9480f' : col}" stroke-width="${t}" stroke-linecap="butt" opacity="0.9" class="mem"/>`;
        lx = (+m.x + +m.x2) / 2; ly = (+m.y + +m.y2) / 2;
      } else if (m.shape === 'circ') {
        s += `<circle data-mid="${m.id}" cx="${m.x}" cy="${-m.y}" r="${Math.max((+m.b || 300) / 2, minVis / 2)}" fill="${sel ? '#d9480f' : col}" class="mem"/>`;
      } else {
        const b = Math.max(+m.b || 300, minVis), d = Math.max(+m.d || 300, minVis);
        const ang = m.ang ? -m.ang * 180 / Math.PI : 0;
        s += `<rect data-mid="${m.id}" x="${m.x - d / 2}" y="${-m.y - b / 2}" width="${d}" height="${b}" transform="rotate(${ang} ${m.x} ${-m.y})" fill="${sel ? '#d9480f' : col}" class="mem"/>`;
      }
      const lab = opts.labels === 'none' ? '' : opts.labels === 'uls' ? `${m.ref} ${f0(r.baseULS)}` : opts.labels === 'sls' ? `${m.ref} ${f0(r.baseSLS)}` : m.ref;
      if (lab) s += `<text x="${lx + minVis * 0.8}" y="${-ly - minVis * 0.8}" font-size="${fs}" font-family="Arial" font-weight="700" fill="${sel ? '#d9480f' : '#241b17'}" stroke="#fff" stroke-width="${fs * 0.25}" paint-order="stroke">${esc(lab)}</text>`;
      s += '</g>';
    });
    s += '</svg>';
    return s;
  }

  function vKeyplan() {
    const kp = P.keyplan;
    const layers = kp && kp.layers ? Object.keys(kp.layers).map(n => {
      const l = kp.layers[n];
      return `<div class="layer-row"><input type="checkbox" data-layer="${esc(n)}" data-lyf="visible" ${l.visible !== false ? 'checked' : ''} style="width:auto"><span title="${esc(n)} (${l.count})">${esc(n)}</span>
        <select data-layer="${esc(n)}" data-lyf="role"><option value="">-</option>${['grid', 'column', 'wall', 'boundary', 'label'].map(r => `<option ${l.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>`;
    }).join('') : '';
    const unplaced = P.members.filter(m => !has(m.x));
    const tribRows = P.levels.map(l => { const a = P.areaLoads[l.id] || {}; return `<tr><td>${esc(l.name)}</td><td><input class="inp" type="number" step="any" data-al="${l.id}" data-af="g" value="${a.g ?? ''}"></td><td><input class="inp" type="number" step="any" data-al="${l.id}" data-af="q" value="${a.q ?? ''}"></td></tr>`; }).join('');
    const hints = { select: 'Click a member to select it, drag it to move. Drag the background to pan, scroll to zoom.', addCol: 'Click to place a new column (snaps to grid intersections and drawn columns).', addWall: 'Click the two ends of the wall centreline.', place: 'Click on the plan to place the chosen member.', boundary: 'Click the slab edge corners. Double-click or press Enter to finish, Esc to cancel.', calib: 'Click two points a known distance apart on the underlay.', del: 'Click a member to delete it.' };
    return `<div class="kp-wrap">
      <div class="kp-side">
        <div class="pagehead" style="margin:0"><h2 style="margin:0">4 · Keyplan</h2></div>
        <div class="card"><h3 style="margin-top:0">Plan import</h3>
          <div class="row"><button data-act="importDxf" class="primary">Import DXF</button><button data-act="importImg">Underlay image / PDF</button></div>
          <p class="hint">DXF from RAM / Tekla ${info('Convert DWG with the free ODA File Converter. After import, check the layer roles below, then Detect members. A PDF or image can be used as an underlay; set its scale with two points.')}</p>
          ${kp && kp.underlay ? `<div class="row"><label class="hint">Underlay opacity</label><input type="range" min="0.1" max="1" step="0.05" value="${kp.underlay.opacity ?? 0.6}" data-act2="ulOpacity" style="flex:1"><button class="small" data-act="calib">Set scale</button><button class="small danger" data-act="delUnderlay">✕</button></div>` : ''}
        </div>
        ${layers ? `<div class="card"><h3 style="margin-top:0">Layers</h3>${layers}
          <div class="row" style="margin-top:8px"><button data-act="detect" class="primary">Detect members</button><button class="small" data-act="clearPlan">Remove plan</button></div>
          ${ui.detected ? `<div class="notes" style="margin-top:8px">Found <b>${ui.detected.cols.length}</b> columns, <b>${ui.detected.walls.length}</b> walls, <b>${ui.detected.grids.length}</b> gridlines${ui.detected.boundary ? ' and a slab edge' : ''}. <b>${ui.detected.labelled}</b> have a reference label on the plan; these update matching members or create new ones with that name.<div class="form" style="margin-top:6px"><label>Column prefix</label><input id="dPrefC" value="C" style="width:60px"><label>Wall prefix</label><input id="dPrefW" value="W" style="width:60px"><label>Skip near existing</label><input type="checkbox" id="dSkip" checked style="width:auto"></div><div class="row" style="margin-top:6px"><button class="small primary" data-act="acceptDetect">Add to members</button><button class="small" data-act="cancelDetect">Cancel</button></div></div>` : ''}
        </div>` : ''}
        <div class="card"><h3 style="margin-top:0">Display</h3><div class="form">
          <label>Labels</label><select data-kp="kpLabels"><option value="ref" ${ui.kpLabels === 'ref' ? 'selected' : ''}>Reference</option><option value="uls" ${ui.kpLabels === 'uls' ? 'selected' : ''}>Ref + base ULS</option><option value="sls" ${ui.kpLabels === 'sls' ? 'selected' : ''}>Ref + base SLS</option><option value="none" ${ui.kpLabels === 'none' ? 'selected' : ''}>None</option></select>
          <label>Colour</label><select data-kp="kpColour"><option value="none" ${ui.kpColour === 'none' ? 'selected' : ''}>Plain</option><option value="uls" ${ui.kpColour === 'uls' ? 'selected' : ''}>By base ULS</option></select>
          <label>Snap</label><input type="checkbox" data-kp="snap" ${ui.snap ? 'checked' : ''} style="width:auto">
        </div></div>
        ${(() => { const labs = kp ? D.labels(kp) : []; return labs.length ? `<div class="card"><h3 style="margin-top:0">Reference labels on plan (${labs.length})</h3><p class="hint">Labels such as C1 or W3 found in the ${labs.some(l => l.src === 'pdf') ? 'PDF' : 'DXF'} text. Match them to members by name: each matched member is placed at its label (on the drawn column or wall where one is nearby).</p>
          <div class="row"><select id="labMode"><option value="unplaced">Only members not yet placed</option><option value="all">All matching members</option></select><label class="row hint" style="gap:4px"><input type="checkbox" id="labCreate" style="width:auto">Create members for unmatched labels</label></div>
          <button class="small primary" data-act="useLabels" style="margin-top:6px">Place members from labels</button></div>` : ''; })()}
        ${unplaced.length ? `<div class="card"><h3 style="margin-top:0">Place existing members (${unplaced.length})</h3><div class="row"><select id="placeSel">${unplaced.map(m => `<option value="${m.id}" ${ui.placeId === m.id ? 'selected' : ''}>${esc(m.ref)}</option>`).join('')}</select><button class="small" data-act="startPlace">Place on plan</button></div><p class="hint">After each click the next unplaced member is selected.</p></div>` : ''}
        <div class="card"><h3 style="margin-top:0">Tributary areas</h3>
          <p class="hint">Areas are split by nearest member (Voronoi), clipped to the slab edge. Use for scheme takedowns, or as a check on RAM/Tekla reactions.</p>
          <div class="row"><button class="small" data-act="drawBoundary">Draw slab edge</button><button class="small" data-act="calcTrib">${ui.kpShowTrib ? 'Recalculate' : 'Show areas'}</button>${ui.kpShowTrib ? '<button class="small" data-act="hideTrib">Hide</button>' : ''}</div>
          ${P.keyplan && P.keyplan.boundary ? `<p class="hint">Slab edge area ${f1(LTD.polyArea(P.keyplan.boundary) / 1e6)} m²</p>` : '<p class="hint">No slab edge yet: draw one, or give a DXF layer the boundary role.</p>'}
          <table class="t"><tr><th>Level</th><th>Dead (kPa)</th><th>Live (kPa)</th></tr>${tribRows}</table>
          <div class="row" style="margin-top:6px"><select id="tribMode"><option value="replace">Replace loads on those levels</option><option value="add">Add to existing loads</option></select><button class="small primary" data-act="genTrib">Generate loads</button></div>
          ${ui.trib ? `<details style="margin-top:6px"><summary class="hint">Areas per member</summary><table class="t">${P.members.filter(m => ui.trib[m.id]).map(m => `<tr><td>${esc(m.ref)}</td><td class="num">${f1(ui.trib[m.id].area / 1e6)} m²</td></tr>`).join('')}</table></details>` : ''}
        </div>
      </div>
      <div class="kp-canvas" id="kpc">
        <div class="kp-tools">${[['select', 'Select'], ['addCol', '+ Column'], ['addWall', '+ Wall'], ['del', 'Delete']].map(([k, l]) => `<button class="small ${ui.kpMode === k ? 'on' : ''}" data-act="mode" data-mode="${k}">${l}</button>`).join('')}<button class="small" data-act="zoomFit">Fit</button><button class="small" data-act="kpPng">Save image</button></div>
        <div class="kp-coord" id="kpCoord"></div>
        ${!kp && !P.members.some(m => has(m.x)) ? `<div class="kp-empty"><h3>No plan yet</h3><p>Bring in a floor plan from RAM or Tekla, or place members by hand.</p><div class="row" style="justify-content:center"><button class="primary" data-act="importDxf">Import DXF plan</button><button data-act="importImg">Import PDF / image</button><button data-act="mode" data-mode="addCol">Draw columns</button></div><p class="hint">Plans with references (C1, W3…) already on them place your members automatically.</p></div>` : ''}
        <div id="kpSvgHost" style="width:100%;height:100%">${kpSVG({ view: ui.kpView, labels: ui.kpLabels, colour: ui.kpColour, trib: ui.kpShowTrib })}</div>
        <div class="kp-hint">${hints[ui.kpMode] || ''}</div>
      </div></div>`;
  }

  function kpRedraw() { const h = $('#kpSvgHost'); if (h) { h.innerHTML = kpSVG({ view: ui.kpView, labels: ui.kpLabels, colour: ui.kpColour, trib: ui.kpShowTrib }); } }

  function kpMount() {
    const host = $('#kpSvgHost'); if (!host) return;
    if (!ui.kpView) { const svg = $('#kpsvg'); const vb = svg.viewBox.baseVal; ui.kpView = fitView(host, { x: vb.x, y: vb.y, w: vb.width, h: vb.height }); kpRedraw(); }
    let drag = null;
    const toW = (ev) => {
      const svg = $('#kpsvg'); const r = svg.getBoundingClientRect(); const v = ui.kpView;
      const sc = Math.max(v.w / r.width, v.h / r.height);
      const ox = v.x + v.w / 2 - sc * r.width / 2, oy = v.y + v.h / 2 - sc * r.height / 2;
      const x = ox + (ev.clientX - r.left) * sc, y = oy + (ev.clientY - r.top) * sc;
      return { x, y: -y, sc };
    };
    host.onwheel = (ev) => {
      ev.preventDefault();
      const w = toW(ev); const k = ev.deltaY > 0 ? 1.15 : 1 / 1.15; const v = ui.kpView;
      ui.kpView = { x: w.x - (w.x - v.x) * k, y: -w.y - (-w.y - v.y) * k, w: v.w * k, h: v.h * k };
      kpRedraw();
    };
    host.onmousedown = (ev) => {
      const w = toW(ev);
      const mid = ev.target.dataset && ev.target.dataset.mid;
      if (ui.kpMode === 'select' && mid) { ui.selected = mid; const m = P.members.find(x => x.id === mid); snap(); drag = { type: 'move', mid, sx: w.x, sy: w.y, ox: +m.x, oy: +m.y, ox2: +m.x2, oy2: +m.y2, moved: false }; kpRedraw(); return; }
      if (ui.kpMode === 'del' && mid) { snap(); deleteMember(mid); changed(false); kpRedraw(); return; }
      if (['addCol', 'place'].includes(ui.kpMode)) { const p = snapPt(w.x, w.y, w.sc); clickPlace(p); return; }
      if (ui.kpMode === 'addWall' || ui.kpMode === 'calib' || ui.kpMode === 'boundary') { const p = ui.kpMode === 'calib' ? [w.x, w.y] : snapPt(w.x, w.y, w.sc); ui.pending.push(p); afterPending(); kpRedraw(); return; }
      drag = { type: 'pan', cx: ev.clientX, cy: ev.clientY, v: Object.assign({}, ui.kpView), sc: w.sc };
    };
    host.onmousemove = (ev) => {
      const w = toW(ev);
      const c = $('#kpCoord'); if (c) c.textContent = `x ${f0(w.x)}  y ${f0(w.y)} mm`;
      if (!drag) return;
      if (drag.type === 'pan') { ui.kpView = Object.assign({}, drag.v, { x: drag.v.x - (ev.clientX - drag.cx) * drag.sc, y: drag.v.y - (ev.clientY - drag.cy) * drag.sc }); kpRedraw(); }
      else if (drag.type === 'move') {
        const m = P.members.find(x => x.id === drag.mid); let dx = w.x - drag.sx, dy = w.y - drag.sy;
        if (m.type !== 'wall' && ui.snap) { const p = snapPt(drag.ox + dx, drag.oy + dy, w.sc); dx = p[0] - drag.ox; dy = p[1] - drag.oy; }
        if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
        m.x = round(drag.ox + dx); m.y = round(drag.oy + dy); if (has(drag.ox2)) { m.x2 = round(drag.ox2 + dx); m.y2 = round(drag.oy2 + dy); }
        kpRedraw();
      }
    };
    host.onmouseup = () => {
      if (drag && drag.type === 'move') { if (!drag.moved) { history.pop(); } else { const m = P.members.find(x => x.id === drag.mid); autoGrid(m); changed(false); } }
      drag = null;
    };
    host.ondblclick = (ev) => { if (ui.kpMode === 'boundary') { ui.pending.pop(); finishBoundary(); } else if (ui.kpMode === 'select' && ev.target.dataset && ev.target.dataset.mid) openDetail(ev.target.dataset.mid); };
  }
  const round = (v) => Math.round(v);
  function fitView(host, vb) {
    const r = host.getBoundingClientRect(); if (!r.width || !r.height) return vb;
    const ar = r.width / r.height; let { x, y, w, h } = vb;
    if (w / h < ar) { const nw = h * ar; x -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y -= (nh - h) / 2; h = nh; }
    return { x, y, w, h };
  }
  function snapCandidates() {
    if (ui._snapKey === P.keyplan) return ui._snapPts;
    const pts = [];
    const kp = P.keyplan;
    if (kp && kp.prims) {
      try { D.detectColumns(kp).forEach(c => pts.push([c.x, c.y])); } catch (e) { /* ignore */ }
      try { const g = D.detectGrids(kp); for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const p = intersect(g[i], g[j]); if (p) pts.push(p); } } catch (e) { /* ignore */ }
    }
    ui._snapKey = P.keyplan; ui._snapPts = pts; return pts;
  }
  function intersect(a, b) {
    const d = (a.x1 - a.x2) * (b.y1 - b.y2) - (a.y1 - a.y2) * (b.x1 - b.x2); if (Math.abs(d) < 1e-9) return null;
    const t = ((a.x1 - b.x1) * (b.y1 - b.y2) - (a.y1 - b.y1) * (b.x1 - b.x2)) / d;
    return [a.x1 + t * (a.x2 - a.x1), a.y1 + t * (a.y2 - a.y1)];
  }
  function snapPt(x, y, sc) {
    if (!ui.snap) return [round(x), round(y)];
    const tol = 12 * sc; let best = null, bd = tol;
    snapCandidates().forEach(p => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; } });
    return best ? [round(best[0]), round(best[1])] : [round(x), round(y)];
  }
  function grids() { if (!P.keyplan || !P.keyplan.prims) return []; if (ui._gridKey !== P.keyplan) { ui._grids = D.detectGrids(P.keyplan); ui._gridKey = P.keyplan; } return ui._grids; }
  function autoGrid(m) { const g = grids(); if (!g.length || !has(m.x)) return; const x = m.type === 'wall' && has(m.x2) ? (+m.x + +m.x2) / 2 : +m.x, y = m.type === 'wall' && has(m.y2) ? (+m.y + +m.y2) / 2 : +m.y; m.grid = D.gridRef(g, x, y, 300); }
  function nextRef(prefix) { let n = 1; const refs = new Set(P.members.map(m => m.ref)); while (refs.has(prefix + n)) n++; return prefix + n; }
  function newMember(type, extra) {
    const m = Object.assign({ id: LTD.uid('M'), ref: nextRef(type === 'wall' ? 'W' : 'C'), type, shape: 'rect', b: type === 'wall' ? 200 : 300, d: type === 'wall' ? 3000 : 300, sw: true, topLevel: P.levels[0].id, bottomLevel: P.levels[P.levels.length - 1].id, grid: '', notes: '' }, extra || {});
    P.members.push(m); return m;
  }
  function clickPlace(p) {
    snap();
    if (ui.kpMode === 'addCol') { const m = newMember('column', { x: p[0], y: p[1] }); autoGrid(m); ui.selected = m.id; }
    else if (ui.kpMode === 'place') {
      const m = P.members.find(x => x.id === ui.placeId); if (!m) return;
      if (m.type === 'wall') { ui.pending.push(p); if (ui.pending.length < 2) { history.pop(); kpRedraw(); return; } const [a, b] = ui.pending; m.x = a[0]; m.y = a[1]; m.x2 = b[0]; m.y2 = b[1]; ui.pending = []; }
      else { m.x = p[0]; m.y = p[1]; }
      autoGrid(m);
      const next = P.members.find(x => !has(x.x));
      ui.placeId = next ? next.id : ''; if (!next) ui.kpMode = 'select';
      changed(false); renderTab(); return;
    }
    changed(false); kpRedraw();
  }
  function afterPending() {
    if (ui.kpMode === 'addWall' && ui.pending.length === 2) {
      snap(); const [a, b] = ui.pending; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m = newMember('wall', { x: a[0], y: a[1], x2: b[0], y2: b[1], d: round(L) }); autoGrid(m); ui.pending = []; ui.selected = m.id; changed(false);
    } else if (ui.kpMode === 'calib' && ui.pending.length === 2) {
      const [a, b] = ui.pending; ui.pending = [];
      const cur = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const real = parseFloat(prompt(`Real distance between the two points, in mm (currently ${f0(cur)} mm):`, f0(cur).replace(/,/g, '')));
      if (real > 0 && cur > 0) {
        snap(); const k = real / cur, u = P.keyplan.underlay;
        u.x = a[0] + (u.x - a[0]) * k; u.y = a[1] + (u.y - a[1]) * k; u.w *= k; u.h *= k; ui.kpView = null; changed(false); toast('Underlay scaled');
      }
      ui.kpMode = 'select'; renderTab();
    }
  }
  function finishBoundary() {
    if (ui.pending.length >= 3) { snap(); P.keyplan = P.keyplan || { prims: [], layers: {} }; P.keyplan.boundary = ui.pending.slice(); changed(false); toast('Slab edge saved'); }
    ui.pending = []; ui.kpMode = 'select'; renderTab();
  }

  // ---------------- Report ----------------
  function titleBlock() {
    const m = P.meta;
    return `<table class="tb"><tr><td class="firm" rowspan="2">Ascenditur<br><span style="font:normal 7pt Arial;color:#666">Structural &amp; Civil Engineering</span></td>
      <td colspan="3"><b>Project</b>${esc(m.title)}</td><td><b>Job no.</b>${esc(m.jobNo)}</td><td><b>Calc ref.</b>${esc(m.ref)}</td><td><b>Rev</b>${esc(m.revision)}</td></tr>
      <tr><td colspan="3"><b>Calcs for</b>Load takedown${m.block ? ' - ' + esc(m.block) : ''}</td><td><b>Calcs by</b>${esc(m.calcBy)}</td><td><b>Checked by</b>${esc(m.checkedBy)}</td><td><b>Date</b>${esc(ukDate(m.date))}</td></tr></table>`;
  }
  function repRevs() {
    const L = revs(), rd = repDiff();
    let h = `<h3>Revision history</h3><table class="d" style="width:auto"><tr><th>Rev</th><th>Date</th><th>Status</th><th>Description</th><th>By</th><th>Checked</th></tr>${L.slice().reverse().map(r => `<tr><td><b>${esc(r.rev)}</b></td><td>${esc(ukDate(r.date))}</td><td>${esc(stName(r.status))}</td><td>${esc(r.desc)}</td><td>${esc(r.by)}</td><td>${esc(r.checked)}</td></tr>`).join('')}</table>`;
    if (rd) {
      const D = rd.D, lines = RV.lines(D);
      h += `<h3>${rd.pending ? `Changes since ${esc(rd.from.rev)} (not yet issued)` : `Changes in ${esc(rd.to.rev)} since ${esc(rd.from.rev)}`}</h3>`;
      if (D.base.length) h += `<table class="d" style="width:auto"><tr><th>Member</th><th>ULS at ${esc(rd.from.rev)} (kN)</th><th>ULS now (kN)</th><th>Change (kN)</th><th>%</th></tr>${D.base.map(x => `<tr><td>${esc(x.ref)}</td><td class="num">${f1(x.old)}</td><td class="num"><b>${f1(x.new)}</b></td><td class="num">${x.d > 0 ? '+' : ''}${f1(x.d)}</td><td class="num">${x.pct === null ? '' : (x.pct > 0 ? '+' : '') + f1(x.pct)}</td></tr>`).join('')}</table>`;
      if (lines.length) h += `<table class="d" style="width:auto;margin-top:4px"><tr><th>Item</th><th>Member / level</th><th>Change</th></tr>${lines.map(l => `<tr><td>${esc(l[0])}</td><td>${esc(l[1])}</td><td>${esc(l[2])}</td></tr>`).join('')}</table>`;
      if (!D.base.length && !lines.length) h += '<p class="small">No changes to loads or members.</p>';
    }
    return h;
  }
  function buildReport() {
    const s = P.settings, o = ui.repOpts;
    const piles = s.piles || [];
    const comboTxt = s.combo === '6.10ab' ? `Eq 6.10a/6.10b (more onerous): max(${s.gG}Gk + ${s.psi0}×${s.gQ}Qk, ${s.xi}×${s.gG}Gk + ${s.gQ}Qk)` : `Eq 6.10: ${s.gG}Gk + ${s.gQ}Qk`;
    const llrTxt = s.llrMode === 'ec1' ? `EC1 6.2.2(2) αn = (2 + (n-2)ψ0)/n, ψ0 = ${s.llrPsi0}` : s.llrMode === 'percent' ? `flat ${s.llrPercent}%` : 'none';
    let h = `<table style="width:100%;border-collapse:collapse"><thead><tr><td>${titleBlock()}</td></tr></thead><tbody><tr><td>`;
    h += `<h1>Load takedown</h1>
      <h2>Design basis</h2><table class="d" style="width:auto"><tr><td>Combination (BS EN 1990)</td><td>${comboTxt}</td></tr>
      <tr><td>Contingency on floor loads</td><td>Gk ${s.contG}%, Qk ${s.contQ}% (not on self-weight)</td></tr><tr><td>Imposed load reduction</td><td>${llrTxt}</td></tr>
      <tr><td>Self-weight</td><td>${s.density} kN/m³ × section area × lift below each level; ${s.baseLift} m below lowest level</td></tr>
      <tr><td>Foundations</td><td>${piles.map(p => `${esc(p.name)} ${p.cap} kN`).join(', ')}; bearing ${s.bearing} kPa (SLS)</td></tr>
      <tr><td>EHF (BS EN 1992-1-1 5.2)</td><td>θi = ${s.theta0} × ${s.alphaH} × ${s.alphaM} = ${LTD.fmt(s.theta0 * s.alphaH * s.alphaM, 5)}</td></tr>
      <tr><td>Loads</td><td>Unfactored floor reactions (kN) from analysis, plus named extra loads${P.meta.notes ? '. ' + esc(P.meta.notes) : ''}</td></tr></table>
      ${o.revs && revs().length ? repRevs() : ''}
      <h3>Levels</h3><table class="d" style="width:auto"><tr><th>Level</th>${P.levels.map(l => `<td>${esc(l.name)}</td>`).join('')}</tr><tr><th>Datum (m)</th>${P.levels.map(l => `<td class="num">${LTD.fmt(l.datum, 3)}</td>`).join('')}</tr><tr><th>Lift below (m)</th>${P.levels.map((l, i) => `<td class="num">${LTD.fmt(LTD.liftBelow(P, i), 3)}</td>`).join('')}</tr></table>`;
    if (o.keyplan && (P.keyplan || P.members.some(m => has(m.x)))) {
      h += `<div class="pb"></div><h2>Keyplan</h2><div class="kp">${kpSVG({ forReport: true, labels: ui.kpLabels === 'none' ? 'ref' : ui.kpLabels, colour: ui.kpColour })}</div><p class="small">Labels: member reference${ui.kpLabels === 'uls' ? ' and base ULS (kN)' : ui.kpLabels === 'sls' ? ' and base SLS (kN)' : ''}.</p>`;
    }
    h += `<div class="pb"></div><h2>Summary of base loads</h2><table class="d"><tr><th>Member</th><th>Type</th><th>Grid</th><th>Size (mm)</th><th>Levels</th><th>Dead (kN)</th><th>Live (kN)</th><th>SLS (kN)</th><th>ULS (kN)</th><th>SLS (kN/m)</th><th>ULS (kN/m)</th>${piles.map(p => `<th>${esc(p.name)} no.</th>`).join('')}<th>Pad (m)</th></tr>
      ${P.members.map(m => { const r = R.members[m.id]; const li = LTD.levelIndex(P); const [a, b] = LTD.memberRange(P, m, li); return `<tr><td>${esc(m.ref)}</td><td>${m.type}</td><td>${esc(m.grid || '')}</td><td>${sizeTxt(m)}</td><td>${esc(P.levels[a].name)}-${esc(P.levels[b].name)}</td><td class="num">${f1(r.baseG)}</td><td class="num">${f1(r.baseQ)}</td><td class="num">${f1(r.baseSLS)}</td><td class="num"><b>${f1(r.baseULS)}</b></td><td class="num">${r.perM ? f1(r.perM.SLS) : ''}</td><td class="num">${r.perM ? f1(r.perM.ULS) : ''}</td>${r.piles.map(p => `<td class="num">${p.n ?? ''}</td>`).join('')}<td class="num">${f2(r.padSide)}</td></tr>`; }).join('')}</table>`;
    if (o.floors) {
      h += `<h2>Floor totals and equivalent horizontal forces</h2><table class="d" style="width:auto"><tr><th>Level</th><th>Gk floor (kN)</th><th>Self-wt (kN)</th><th>Qk floor (kN)</th><th>ULS (kN)</th><th>θi</th><th>Hi (kN)</th></tr>${R.floors.map(f => `<tr><td>${esc(f.level)}</td><td class="num">${f0(f.g)}</td><td class="num">${f0(f.sw)}</td><td class="num">${f0(f.q)}</td><td class="num">${f0(f.uls)}</td><td class="num">${LTD.fmt(f.theta, 5)}</td><td class="num"><b>${f1(f.ehf)}</b></td></tr>`).join('')}</table>`;
    }
    if (o.grid) {
      const cols = P.members.filter(m => m.type !== 'wall'), walls = P.members.filter(m => m.type === 'wall');
      const rd = o.revMarks ? repDiff() : null, RDm = rd ? rd.D : null;
      if (cols.length) h += `<div class="pb"></div><h2>Takedown: columns</h2>${tdGrid({ report: true, members: cols, D: RDm })}`;
      if (walls.length) h += `<div class="pb"></div><h2>Takedown: walls</h2>${tdGrid({ report: true, members: walls, D: RDm })}`;
      if (RDm) h += `<p class="small"><span class="rckey"></span> Changed since ${esc(rd.from.rev)}${rd.pending ? ' (not yet issued)' : ''}: floor loads and base loads that differ from ${esc(rd.from.rev)}.</p>`;
      h += `<p class="small">Per member: Floor = Dead | Live reaction at the level incl. contingency and extra loads; Cumulative = Dead | Live in the lift below incl. self-weight${s.llrMode !== 'none' ? ' and live load reduction' : ''}; then SLS | ULS. Base values on the right. All kN.</p>`;
    }
    if (o.members) {
      h += `<div class="pb"></div><h2>Member takedowns</h2><div class="cols2">`;
      P.members.forEach(m => {
        const r = R.members[m.id];
        const ex = (P.extras || []).filter(x => x.memberId === m.id);
        h += `<div class="mem"><h3>${esc(m.ref)} <span class="small">${m.type}, ${sizeTxt(m)} mm${m.grid ? ', grid ' + esc(m.grid) : ''}${m.type === 'wall' ? `, L = ${LTD.fmt(m.d / 1000, 2)} m` : ''}</span></h3>
          <table class="d"><tr><th>Level</th><th>Dead</th><th>Live</th><th>SW</th><th>Σ Dead</th><th>Σ Live</th><th>SLS</th><th>ULS</th></tr>
          ${r.rows.map((x, k) => `<tr class="${k === r.rows.length - 1 ? 'base' : ''}"><td>${esc(x.level)}</td><td class="num">${f1(x.gF)}</td><td class="num">${f1(x.qF)}</td><td class="num">${f1(x.sw)}</td><td class="num">${f1(x.G)}</td><td class="num">${f1(x.Q)}</td><td class="num">${f1(x.SLS)}</td><td class="num">${f1(x.ULS)}</td></tr>`).join('')}</table>
          ${ex.length ? `<div class="small">Includes: ${ex.map(x => `${esc(lvlName(x.levelId))} ${esc(x.desc || 'extra')} (Gk ${x.g || 0}, Qk ${x.q || 0} kN)`).join('; ')}</div>` : ''}
          ${m.notes ? `<div class="small">${esc(m.notes)}</div>` : ''}</div>`;
      });
      h += `</div><p class="small">Gk and Qk are floor reactions including contingency (kN). SW = self-weight of the lift below the level. All values kN.</p>`;
    }
    if (o.checks && R.checks.length) {
      h += `<div class="pb"></div><h2>Input checks</h2><table class="d"><tr><th>Severity</th><th>Member</th><th>Level</th><th>Message</th></tr>${R.checks.map(c => `<tr><td>${c.sev}</td><td>${esc(c.ref || '')}</td><td>${esc(c.level || '')}</td><td>${esc(c.msg)}</td></tr>`).join('')}</table>`;
    }
    h += `</td></tr></tbody></table>`;
    return `<div class="rep">${h}</div>`;
  }
  function vReport() {
    const o = ui.repOpts;
    const cb = (k, l) => `<label class="row" style="gap:4px"><input type="checkbox" data-rep="${k}" ${o[k] ? 'checked' : ''} style="width:auto">${l}</label>`;
    return `<div class="pagehead"><h2>Report</h2><span class="hint">A4 landscape calc with title block on every page.</span></div><div class="card"><div class="row">${cb('keyplan', 'Keyplan')}${cb('floors', 'Floor totals / EHF')}${cb('grid', 'Takedown sheet (original layout)')}${cb('members', 'Member takedowns (one table each)')}${cb('checks', 'Input checks')}${revs().length ? cb('revs', 'Revision history and changes') + cb('revMarks', 'Mark changes on takedown') : ''}<span class="spacer"></span>
      <button class="primary" data-act="print">Print / Save as PDF</button></div><p class="hint">In the print dialog choose "Save as PDF", A4 landscape. The title block repeats on every page. Keyplan labels and colours follow the Keyplan tab settings.</p></div>
      ${(() => { const lr = lastRev(), D = lr ? revDiff(lr) : null; return !lr ? `<div class="notes card">This calc has not been issued yet. <button class="small" data-act="revIssue">Issue first revision…</button> <span class="hint">keeps a frozen copy so later changes can be shown.</span></div>` : D && D.count ? `<div class="notes card"><b>${D.count} change${D.count > 1 ? 's' : ''} since ${esc(lr.rev)}</b>, not yet issued. The title block still says Rev ${esc(P.meta.revision)}. <button class="small primary" data-act="revIssue">Issue revision…</button></div>` : ''; })()}
      <div class="rep-preview">${buildReport()}</div>`;
  }

  // ---------------- delimited text ----------------
  function parseDelimited(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim().length);
    if (!lines.length) return [];
    const delim = lines[0].includes('\t') ? '\t' : (lines[0].split(';').length > lines[0].split(',').length ? ';' : ',');
    return lines.map(l => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === delim && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); });
  }
  // ---------------- reaction import (RAM / Tekla / CSV / paste) with compare ----------------
  const RX = window.LTDreact;
  function impStart(name, rows) {
    const tbl = RX.table(rows);
    if (!tbl.rows.length) { toast('No table found in that file.'); return; }
    const prev = P.importMap || null;
    ui.imp = { name, tbl, map: RX.guessMap(tbl.head, tbl.rows, prev), step: 'map', filter: 'all', reused: !!prev };
    impRender();
  }
  function impSource() {
    $('#modal').classList.remove('drawer');
    const last = (P.importLog || []).slice(-1)[0];
    $('#modalBody').innerHTML = `<h2>Import reactions</h2>
      <p class="hint">Open a reaction export from RAM, Tekla or Excel (CSV, text report or .xlsx), or paste a table. One row per member per level, with Gk/Qk in columns or one row per load case. If you import again later, you will see every difference and choose which to accept.</p>
      ${last ? `<p class="notes">Last import: <b>${esc(last.name)}</b> on ${esc(last.date)}. ${last.accepted} changes accepted, ${last.rejected} left as they were. The column mapping from that import is reused.</p>` : ''}
      <div class="row"><button class="primary" data-act="csvFile">Open file…</button><span class="hint">.csv .txt .xlsx</span></div>
      <textarea id="csvText" rows="8" style="width:100%;margin-top:10px;font-family:Consolas,monospace;font-size:12px" placeholder="…or paste here, e.g.&#10;Column,Story,Dead,Live&#10;C1,Level 6,50.6,5.7&#10;C1,Level 5,79.2,8.5"></textarea>
      <div class="row" style="margin:6px 0"><button data-act="impPaste">Read pasted table</button></div>`;
    $('#modal').hidden = false; delete $('#modal').dataset.member;
  }
  async function impFile(f) {
    try {
      if (/\.xls[xm]$/i.test(f.name)) {
        const wb = new window.ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
        const s = RX.bestSheet(wb); if (!s) { toast('Workbook is empty'); return; }
        impStart(f.name + ' [' + s.name + ']', s.rows);
      } else impStart(f.name, RX.parseText(await f.text()));
    } catch (e) { console.error(e); toast('Could not read that file: ' + esc(e.message), 7000); }
  }
  function impRender() {
    $('#modal').classList.remove('drawer');
    const I = ui.imp, m = I.map, head = I.tbl.head;
    const opt = (sel, none) => (none ? `<option value="-1" ${sel < 0 ? 'selected' : ''}>${none}</option>` : '') + head.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h)}</option>`).join('');
    I.ex = RX.extract(P, I.tbl, m);
    if (I.step === 'review') return impReview();
    const prev = `<div class="scroll" style="max-height:170px;margin:6px 0 10px"><table class="t"><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${I.tbl.rows.slice(0, 6).map(r => `<tr>${head.map((h, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</table></div>`;
    const chk = (k) => head.map((h, i) => (k === 'g' ? m.q : m.g).includes(i) || [m.member, m.level, m.x, m.y, m.grid].includes(i) ? '' : `<label class="row" style="gap:3px"><input type="checkbox" style="width:auto" data-imp="${k}" data-i="${i}" ${m[k].includes(i) ? 'checked' : ''}>${esc(h)}</label>`).join('');
    const cases = m.layout === 'case' && m.lc >= 0 ? RX.distinctCases(I.tbl.rows, m.lc) : [];
    const lvOpts = (sel) => `<option value="">(not matched)</option><option value="-" ${sel === '-' ? 'selected' : ''}>Ignore</option>` + P.levels.map(l => `<option value="${l.id}" ${sel === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
    const res = RX.levelResolver(P, m);
    const fileLv = RX.distinctLevels(I.tbl.rows, m.level);
    const lvRows = fileLv.map(n => { const r = res(n); return `<label>${esc(n)}</label><select data-imp="alias" data-name="${esc(n)}">${lvOpts(m.levelAlias[n] || r || '')}</select>`; }).join('');
    const nMem = Object.keys(I.ex.byRef).length, nCells = Object.values(I.ex.byRef).reduce((a, o) => a + Object.keys(o.cells).length, 0);
    $('#modalBody').innerHTML = `<h2>Import reactions: ${esc(I.name)}</h2>
      ${I.reused ? '<p class="hint">Column mapping reused from the last import. Check it, then Compare.</p>' : ''}${prev}
      <div class="grid2"><div class="form">
        <label>Layout</label><select data-imp="layout"><option value="cols" ${m.layout === 'cols' ? 'selected' : ''}>Gk and Qk in separate columns</option><option value="case" ${m.layout === 'case' ? 'selected' : ''}>One row per load case</option></select>
        <label>Member reference</label><select data-imp="member">${opt(m.member)}</select>
        <label>Level</label><select data-imp="level">${opt(m.level, '(none: one level only)')}</select>
        ${m.level < 0 ? `<label>Apply to level</label><select data-imp="alias" data-name="*">${P.levels.map(l => `<option value="${l.id}" ${(m.levelAlias['*'] || P.levels[P.levels.length - 1].id) === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>` : ''}
        ${m.layout === 'cols' ? `<label>Gk columns (added)</label><div class="row">${chk('g')}</div><label>Qk columns (added)</label><div class="row">${chk('q')}</div>`
          : `<label>Load case column</label><select data-imp="lc">${opt(m.lc, '(choose)')}</select><label>Value column</label><select data-imp="val">${opt(m.val, '(choose)')}</select>
             ${cases.map(c => `<label>Case "${esc(c)}"</label><select data-imp="case" data-name="${esc(c)}"><option value="">Ignore</option><option value="g" ${m.cases[c] === 'g' ? 'selected' : ''}>Gk</option><option value="q" ${m.cases[c] === 'q' ? 'selected' : ''}>Qk</option></select>`).join('')}`}
        <label>Values are</label><select data-imp="cumulative"><option value="0" ${!m.cumulative ? 'selected' : ''}>Reactions at each floor</option><option value="1" ${m.cumulative ? 'selected' : ''}>Cumulative column forces (convert to per floor)</option></select>
        <label>Multiply by</label><input type="number" step="any" data-imp="factor" value="${m.factor}" style="width:90px">
        <label>Sign</label><label class="row" style="gap:4px"><input type="checkbox" style="width:auto" data-imp="abs" ${m.abs ? 'checked' : ''}>Use absolute values</label>
      </div><div class="form">
        <label>X / Y position</label><div class="row"><select data-imp="x" style="max-width:120px">${opt(m.x, '(none)')}</select><select data-imp="y" style="max-width:120px">${opt(m.y, '(none)')}</select></div>
        ${m.x >= 0 ? `<label>Coordinates in</label><select data-imp="xyScale"><option value="1" ${m.xyScale == 1 ? 'selected' : ''}>mm</option><option value="1000" ${m.xyScale == 1000 ? 'selected' : ''}>m</option><option value="304.8" ${m.xyScale == 304.8 ? 'selected' : ''}>ft</option></select>` : ''}
        <label>Grid reference</label><select data-imp="grid">${opt(m.grid, '(none)')}</select>
        <label>New members</label><select data-imp="newMembers"><option value="create" ${m.newMembers === 'create' ? 'selected' : ''}>Offer to create</option><option value="skip" ${m.newMembers === 'skip' ? 'selected' : ''}>Leave unticked</option></select>
        ${lvRows ? `<h3 style="grid-column:1/-1;margin:8px 0 0">Levels in the file</h3>${lvRows}` : ''}
      </div></div>
      <p class="hint">${nMem} members, ${nCells} member-level values read${I.ex.skipped ? `, ${I.ex.skipped} rows skipped` : ''}.${I.ex.unknownLevels.length ? ` <b style="color:var(--warn)">${I.ex.unknownLevels.length} level names not matched: pick them above.</b>` : ''}</p>
      <div class="row"><button data-act="importCsv">Back</button><span class="spacer"></span><button class="primary" data-act="impCompare" ${nCells ? '' : 'disabled'}>Compare with project</button></div>`;
    $('#modal').hidden = false;
  }
  const KIND = { member: 'New member', pos: 'Position', new: 'New value', change: 'Changed', gone: 'Not in file', missing: 'Member not in file' };
  function impReview() {
    $('#modal').classList.remove('drawer');
    const I = ui.imp, items = I.cmp.items;
    const n = (k) => items.filter(i => i.kind === k).length;
    const vis = items.map((it, k) => [it, k]).filter(([it]) => I.filter === 'all' || (I.filter === 'big' ? (it.pct === null || it.pct >= 10 || ['member', 'missing'].includes(it.kind)) : it.kind === I.filter));
    const v = (a) => a === null || a === undefined ? '<span class="hint">–</span>' : f1(a);
    const delta = (o, nw) => { const d = (nw || 0) - (o || 0); return Math.abs(d) < 0.05 ? '' : `<span class="${d > 0 ? 'diffbad' : 'diffok'}">${d > 0 ? '+' : ''}${f1(d)}</span>`; };
    const rows = vis.map(([it, k]) => {
      let body;
      if (it.kind === 'member') body = `<td colspan="3">Create ${it.type} ${esc(it.ref)}${it.grid ? ' on grid ' + esc(it.grid) : ''}${it.x !== undefined ? ' at ' + f0(it.x) + ', ' + f0(it.y) : ''}</td><td></td>`;
      else if (it.kind === 'pos') body = `<td colspan="3">${it.ox === null ? 'Place on plan' : 'Move from ' + f0(it.ox) + ', ' + f0(it.oy)} to ${f0(it.x)}, ${f0(it.y)}</td><td></td>`;
      else if (it.kind === 'missing') body = `<td colspan="3">Has loads here but is not in the file. Tick to clear its loads.</td><td></td>`;
      else body = `<td>${esc(it.level)}</td><td class="num">${v(it.og)} → <b>${v(it.g)}</b> ${delta(it.og, it.g)}</td><td class="num">${v(it.oq)} → <b>${v(it.q)}</b> ${delta(it.oq, it.q)}</td><td class="num ${it.pct >= 10 ? 'diffbad' : ''}">${it.pct === null ? '' : f0(it.pct) + '%'}</td>`;
      return `<tr><td style="text-align:center"><input type="checkbox" style="width:auto" data-impi="${k}" ${it.on ? 'checked' : ''}></td><td><b>${esc(it.ref)}</b></td><td><span class="badge">${KIND[it.kind]}</span></td>${body}</tr>`;
    }).join('');
    const fb = (k, l) => `<button class="small ${I.filter === k ? 'on' : ''}" data-act="impFilter" data-k="${k}">${l}</button>`;
    const on = items.filter(i => i.on).length;
    $('#modalBody').innerHTML = `<h2>Review changes: ${esc(I.name)}</h2>
      <p>${items.length ? `${items.length} differences found. ${I.cmp.same} values already match.` : `No differences: all ${I.cmp.same} values already match the project.`} Tick what you agree with; anything unticked stays as it is in the project.</p>
      <div class="row" style="margin-bottom:6px">${fb('all', 'All ' + items.length)}${fb('big', 'Big changes (≥10%)')}${n('change') ? fb('change', 'Changed ' + n('change')) : ''}${n('new') ? fb('new', 'New values ' + n('new')) : ''}${n('member') ? fb('member', 'New members ' + n('member')) : ''}${n('pos') ? fb('pos', 'Positions ' + n('pos')) : ''}${n('gone') ? fb('gone', 'Not in file ' + n('gone')) : ''}${n('missing') ? fb('missing', 'Members not in file ' + n('missing')) : ''}
        <span class="spacer"></span><button class="small" data-act="impTick" data-v="1">Tick shown</button><button class="small" data-act="impTick" data-v="0">Untick shown</button></div>
      ${items.length ? `<div class="scroll" style="max-height:52vh"><table class="t"><tr><th>Accept</th><th>Member</th><th>Change</th><th>Level</th><th>Dead (kN) project → file</th><th>Live (kN) project → file</th><th>Change</th></tr>${rows || '<tr><td colspan="7" class="empty">Nothing in this filter.</td></tr>'}</table></div>` : ''}
      <div class="row" style="margin-top:10px"><button data-act="impBack">Back to mapping</button><span class="spacer"></span><span class="hint"><span id="impOn">${on}</span> of ${items.length} ticked. You can undo the import afterwards.</span><button class="primary" data-act="impApply">${items.length ? 'Apply ticked changes' : 'Done'}</button></div>`;
    $('#modal').hidden = false;
  }
  function impCompare() {
    const I = ui.imp;
    I.cmp = RX.compare(P, I.ex, { newMembers: I.map.newMembers });
    I.step = 'review'; I.filter = 'all'; impReview();
  }
  function impApply() {
    const I = ui.imp, items = I.cmp.items;
    snap();
    const li = LTD.levelIndex(P);
    const mk = (it) => {
      const o = I.ex.byRef[RX.norm(it.ref)] || { cells: {} };
      const ids = Object.keys(o.cells).sort((a, b) => li[a] - li[b]);
      const extra = { ref: it.ref, grid: it.grid || '' };
      if (ids.length) extra.topLevel = ids[0];
      if (it.x !== undefined) { extra.x = it.x; extra.y = it.y; }
      const m = newMember(it.type, extra); if (!it.grid && it.x !== undefined) autoGrid(m); return m;
    };
    const touched = RX.apply(P, items, mk);
    const acc = items.filter(i => i.on).length;
    P.importMap = RX.saveMap(I.map, I.tbl.head);
    P.importLog = (P.importLog || []).concat([{ name: I.name, date: new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }), accepted: acc, rejected: items.length - acc, same: I.cmp.same }]).slice(-30);
    P.lastImportCells = touched;
    $('#modal').hidden = true; ui.imp = null; changed(true);
    toast(items.length ? `Applied ${acc} of ${items.length} changes. Updated cells are shown in blue on the Loads tab. Undo with Ctrl+Z.` : 'Nothing to change.', 6000);
  }

  // ---------------- actions ----------------
  function deleteMember(id) {
    P.members = P.members.filter(m => m.id !== id); delete P.loads[id]; P.extras = (P.extras || []).filter(x => x.memberId !== id);
    if (ui.selected === id) ui.selected = null;
  }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  const fileBase = () => ((P.meta.jobNo ? P.meta.jobNo + ' ' : '') + (P.meta.block || P.meta.title || 'Load takedown') + ' LTD').replace(/[\\/:*?"<>|]/g, '').trim();
  // ---- project folder: files are written straight into the job's LTD folder where the browser allows it (Edge / Chrome), otherwise to Downloads
  let dirHandle = null;
  const fsOK = () => typeof window.showDirectoryPicker === 'function';
  function idb(op, val) { return new Promise((res) => { try { const r = indexedDB.open('ltd-folder', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => res(null);
    r.onsuccess = () => { try { const tx = r.result.transaction('h', op === 'put' ? 'readwrite' : 'readonly'), st = tx.objectStore('h'); const q = op === 'put' ? st.put(val, 'dir') : st.get('dir'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } }; } catch (e) { res(null); } }); }
  async function pickFolder() {
    if (!fsOK()) { toast('This browser can\'t write to a folder. Files will go to Downloads; move them into the job\'s LTD folder.', 6000); return null; }
    try { dirHandle = await window.showDirectoryPicker({ id: 'ltd', mode: 'readwrite' }); await idb('put', dirHandle); status(); toast(`Project folder: <b>${esc(dirHandle.name)}</b>. Saves and revision files go here.`); return dirHandle; } catch (e) { return null; }
  }
  async function folderReady(ask) {
    if (!fsOK()) return null;
    if (!dirHandle) dirHandle = await idb('get');
    if (dirHandle) { try { let st = await dirHandle.queryPermission({ mode: 'readwrite' }); if (st !== 'granted') st = await dirHandle.requestPermission({ mode: 'readwrite' }); if (st === 'granted') return dirHandle; } catch (e) { /* lost */ } }
    return ask ? pickFolder() : null;
  }
  async function saveOut(name, blob, ask) {
    const dir = await folderReady(ask);
    if (dir) { try { const fh = await dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(blob); await w.close(); return dir.name + '\\' + name; } catch (e) { console.warn(e); } }
    download(name, blob); return 'Downloads\\' + name;
  }
  const jsonBlob = (p) => new Blob([JSON.stringify(p)], { type: 'application/json' });
  async function xlsxBlob(p, r) { const wb = await X.exportWorkbook(p, r); return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
  // the files for one issued revision: project file + spreadsheet (+ PDF through the print dialog for the latest)
  async function saveRevFiles(id) {
    const rv = revs().find(r => r.id === id); if (!rv || !rv.snapshot) return;
    const base = `${fileBase()} Rev ${rv.rev}`.replace(/[\\/:*?"<>|]/g, '');
    const k = revs().indexOf(rv), q = RV.toProject(rv.snapshot); q.keyplan = P.keyplan; q.revisions = revs().slice(0, k + 1); q.meta.revision = rv.rev;
    const qr = LTD.calculate(q);
    toast('Saving revision files...');
    const a = await saveOut(base + '.ltd.json', jsonBlob(q), true);
    const b = await saveOut(base + '.xlsx', await xlsxBlob(q, qr), false);
    toast(`Saved <b>${esc(a)}</b> and <b>${esc(b.split('\\').pop())}</b>.`, 6000);
    return base;
  }
  function revSavedPanel(rv) {
    const fname = esc(`${fileBase()} Rev ${rv.rev}`);
    $('#modalBody').innerHTML = `<h2>${esc(rv.rev)} issued</h2>
      <p>Save the issue files in the job's LTD folder, so each revision is kept as its own file:</p>
      <table class="t" style="margin:8px 0"><tr><td><b>${fname}.ltd.json</b></td><td class="hint">the frozen calc, opens in this app</td></tr><tr><td><b>${fname}.xlsx</b></td><td class="hint">the spreadsheet</td></tr><tr><td><b>${fname}.pdf</b></td><td class="hint">the report (choose Save as PDF in the print dialog)</td></tr></table>
      <p class="hint">${fsOK() ? `Folder: <b id="dirName">${dirHandle ? esc(dirHandle.name) : 'not set yet, you will be asked'}</b> <button class="small" data-act="pickFolder">Change…</button>` : 'This browser saves to Downloads. Move the files into the job\'s LTD folder.'}</p>
      <div class="row" style="margin-top:12px"><button data-act="closeModal">Later</button><span class="spacer"></span><button class="primary" data-act="revSave" data-id="${rv.id}">Save project file + Excel</button><button class="primary" data-act="revPdf" data-id="${rv.id}">Print PDF report</button></div>`;
    $('#modal').hidden = false;
  }
  function printAs(title) { const t = document.title; document.title = title; doPrint(); setTimeout(() => { document.title = t; }, 4000); }

  async function exportExcel() {
    if (!window.ExcelJS) { toast('Excel library not loaded'); return; }
    toast('Building Excel workbook...');
    const wb = await X.exportWorkbook(P, R);
    const buf = await wb.xlsx.writeBuffer();
    const at = await saveOut(fileBase() + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), false); toast(`Saved <b>${esc(at)}</b>`);
  }
  function doPrint() { $('#report').innerHTML = buildReport(); const t = document.title; if (t === 'Load Takedown') document.title = fileBase() + (P.meta.revision ? ' Rev ' + P.meta.revision : ''); setTimeout(() => { window.print(); setTimeout(() => { document.title = 'Load Takedown'; }, 1500); }, 50); }

  async function importLegacyFile(file) {
    try {
      const wb = new window.ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
      const p = LTD.importAny(wb);
      if (P.members.length && !confirm('Replace the current project with the imported sheet?')) return;
      snap(); P = migrate(p); ui.kpView = null; ui.trib = null; ui.kpShowTrib = false; tab = 'results'; changed(true); render();
      const diffs = !P.legacy ? [] : P.members.filter(m => { const L = P.legacy.members[m.ref]; return L && Math.abs(R.members[m.id].baseULS - L.baseULS) > 0.5; });
      toast(`Imported ${P.members.length} members. ${!P.legacy ? 'Read from the Load Takedown spreadsheet.' : diffs.length ? `${diffs.length} differ from the old sheet: ${diffs.map(m => m.ref).join(', ')}` : 'All base loads match the old sheet.'}`, 9000);
    } catch (e) { console.error(e); toast('Could not read that workbook: ' + esc(e.message), 7000); }
  }

  async function importDxfFile(file) {
    try {
      const text = await file.text();
      const kp = D.parse(text);
      snap();
      const old = P.keyplan || {};
      P.keyplan = { name: file.name, prims: D.compact(kp.prims), layers: kp.layers, boundary: old.boundary || null, underlay: old.underlay || null };
      const b = D.detectBoundary(P.keyplan); if (b && !old.boundary) P.keyplan.boundary = b;
      ui.kpView = null; ui._snapKey = null; ui._gridKey = null; ui.detected = null; changed(true);
      toast(`Loaded ${kp.prims.length} entities on ${Object.keys(kp.layers).length} layers${kp.units ? ` (units code ${kp.units}, scaled to mm)` : ''}. Check the layer roles, then Detect members.`, 7000);
    } catch (e) { console.error(e); toast('Could not read that DXF: ' + esc(e.message), 7000); }
  }
  async function importImageFile(file) {
    let src;
    if (/pdf$/i.test(file.name) || file.type === 'application/pdf') {
      try { const r = await pdfToImage(file); src = r.src; ui._pdfText = r; } catch (e) { toast('Could not read that PDF: ' + esc(e.message), 8000); return; }
    } else src = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    const img = new Image(); img.onload = () => {
      snap(); P.keyplan = P.keyplan || { prims: [], layers: {} };
      const e = P.keyplan.prims && P.keyplan.prims.length ? D.extents(P.keyplan.prims) : null;
      const w = e ? e.w : img.width * 10, h = w * img.height / img.width;
      P.keyplan.underlay = { src, x: e ? e.minx : 0, y: e ? e.miny : 0, w, h, opacity: 0.6 };
      if (ui._pdfText && ui._pdfText.src === src) { Object.assign(P.keyplan.underlay, { texts: ui._pdfText.texts, iw: ui._pdfText.iw, ih: ui._pdfText.ih }); ui._pdfText = null; }
      ui.kpView = null; ui.kpMode = 'calib'; ui.pending = []; changed(true);
      toast(`Underlay added${P.keyplan.underlay.texts ? ` with ${D.labels(P.keyplan).length} reference labels read from the PDF` : ''}. Click two points a known distance apart to set the scale.`, 8000);
    }; img.src = src;
  }
  async function pdfToImage(file) {
    if (!window.pdfjsLib) throw new Error('PDF reader not available');
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      const w = document.getElementById('pdfworker');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([w.textContent], { type: 'text/javascript' }));
    }
    const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let pg = 1; if (pdf.numPages > 1) pg = Math.min(pdf.numPages, Math.max(1, parseInt(prompt(`This PDF has ${pdf.numPages} pages. Which page?`, '1')) || 1));
    const page = await pdf.getPage(pg); const vp = page.getViewport({ scale: 3 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const texts = [];
    try { const tc = await page.getTextContent(); tc.items.forEach(it => { const s = (it.str || '').trim(); if (!s) return; const tr = it.transform; const w = (it.width || 0); const pt = vp.convertToViewportPoint(tr[4] + w / 2, tr[5] + (it.height || 0) / 2); texts.push({ s, px: pt[0], py: pt[1] }); }); } catch (e) { /* no text layer */ }
    return { src: c.toDataURL('image/png'), texts, iw: c.width, ih: c.height };
  }

  function acceptDetect() {
    const d = ui.detected; if (!d) return;
    const pc = ($('#dPrefC') || {}).value || 'C', pw = ($('#dPrefW') || {}).value || 'W', skip = ($('#dSkip') || {}).checked;
    snap();
    const near = (x, y) => P.members.some(m => has(m.x) && Math.hypot(m.x - x, m.y - y) < 200);
    // order top-to-bottom, left-to-right
    const ord = (a, b) => (Math.round(b.y / 1000) - Math.round(a.y / 1000)) || (a.x - b.x);
    let nc = 0, nw = 0;
    const byRef = (ref) => P.members.find(m => m.ref.replace(/[-_ .]/g, '').toUpperCase() === String(ref).toUpperCase());
    let nu = 0;
    d.cols.forEach(c => { if (!c.label) return; const m = byRef(c.label); if (!m) return; m.x = round(c.x); m.y = round(c.y); if (!+m.b) { m.b = c.b; m.d = c.d; m.shape = c.shape; } autoGrid(m); c.done = true; nu++; });
    d.walls.forEach(w => { if (!w.label) return; const m = byRef(w.label); if (!m) return; Object.assign(m, { x: round(w.x), y: round(w.y), x2: round(w.x2), y2: round(w.y2) }); if (!+m.b) m.b = w.t; if (!+m.d) m.d = w.L; autoGrid(m); w.done = true; nu++; });
    d.cols.slice().sort(ord).forEach(c => { if (c.done || (skip && near(c.x, c.y))) return; const m = newMember('column', { ref: c.label && !byRef(c.label) ? c.label : nextRef(pc), x: round(c.x), y: round(c.y), shape: c.shape, b: c.b, d: c.d, ang: c.ang && Math.abs(Math.sin(c.ang)) > 0.01 ? c.ang : undefined }); if (c.shape === 'rect' && c.ang !== undefined && Math.abs(Math.sin(c.ang)) > 0.7) { m.ang = undefined; } autoGrid(m); nc++; });
    d.walls.slice().sort((a, b) => ord({ x: (a.x + a.x2) / 2, y: (a.y + a.y2) / 2 }, { x: (b.x + b.x2) / 2, y: (b.y + b.y2) / 2 })).forEach(w => { if (skip && near(w.x, w.y) && P.members.some(m => m.type === 'wall' && has(m.x2) && Math.hypot(m.x2 - w.x2, m.y2 - w.y2) < 200)) return; if (w.done) return; const m = newMember('wall', { ref: w.label && !byRef(w.label) ? w.label : nextRef(pw), x: round(w.x), y: round(w.y), x2: round(w.x2), y2: round(w.y2), b: w.t, d: w.L }); autoGrid(m); nw++; });
    ui.detected = null; changed(true); toast(`${nu ? `Positioned ${nu} existing members from their plan labels. ` : ''}Added ${nc} columns and ${nw} walls.`, 6000);
  }

  function genTrib() {
    const kp = P.keyplan; if (!kp || !kp.boundary) { toast('Draw or detect a slab edge first.'); return; }
    ui.trib = LTD.tributary(LTD.tributarySites(P, 500), kp.boundary); ui.kpShowTrib = true;
  }

  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-act],[data-tab]'); if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; ui.pending = []; render(); return; }
    const a = t.dataset.act, id = t.dataset.id;
    switch (a) {
      case 'closeModal': $('#modal').hidden = true; $('#modal').classList.remove('drawer'); if (tab !== 'keyplan') renderTab(); else kpRedraw(); break;
      case 'gotoRevs': $('#modal').hidden = true; tab = 'revisions'; render(); break;
      case 'revIssue': revIssueOpen(); break;
      case 'pickFolder': pickFolder().then(() => { const e = $('#dirName'); if (e && dirHandle) e.textContent = dirHandle.name; }); break;
      case 'revSave': saveRevFiles(id); break;
      case 'revPdf': { const rv = revs().find(r => r.id === id); if (rv) printAs(`${fileBase()} Rev ${rv.rev}`); break; }
      case 'revIssueGo': revIssueGo(); break;
      case 'revCompare': ui.revBase = id; renderTab(); status(); break;
      case 'revRestore': { const rv = revs().find(r => r.id === id); if (!rv || !rv.snapshot) break;
        if (!confirm(`Make ${rv.rev} the working copy again?\n\nLevels, members, loads, extra loads and design basis go back to ${rv.rev}. The keyplan and revision history are kept. You can undo this.`)) break;
        snap(); const q = RV.toProject(rv.snapshot); ['levels', 'members', 'loads', 'extras', 'settings', 'areaLoads'].forEach(k => { P[k] = q[k]; });
        changed(true); toast(`Working copy restored from ${esc(rv.rev)}. Issue a new revision when it goes out.`); break; }
      case 'revDel': { const k = revs().findIndex(r => r.id === id); if (k < 0) break; const rv = revs()[k];
        if (!confirm(`Delete revision ${rv.rev} and its frozen copy? Only do this for an issue made by mistake.`)) break;
        snap(); revs().splice(k, 1); if (ui.revBase === id) ui.revBase = null; const lr = lastRev(); if (lr) P.meta.revision = lr.rev; changed(true); break; }
      case 'gotoChecks': tab = 'results'; render(); setTimeout(() => { const c = $('#checks'); if (c) { c.open = true; c.scrollIntoView(); } }, 30); break;
      case 'dismissNotes': delete P.importNotes; changed(true); break;
      case 'addPile': snap(); P.settings.piles.push({ name: 'Pile ' + (P.settings.piles.length + 1), cap: 1000 }); changed(true); break;
      case 'delPile': snap(); P.settings.piles.splice(+t.dataset.i, 1); changed(true); break;
      case 'lvUp': case 'lvDown': { snap(); const i = P.levels.findIndex(l => l.id === id), j = a === 'lvUp' ? i - 1 : i + 1; const tmp = P.levels[i]; P.levels[i] = P.levels[j]; P.levels[j] = tmp; changed(true); break; }
      case 'lvInsert': { snap(); const i = +t.dataset.i; const a0 = +P.levels[i].datum, b0 = i + 1 < P.levels.length ? +P.levels[i + 1].datum : a0 - 3; P.levels.splice(i + 1, 0, { id: LTD.uid('L'), name: 'New', datum: Math.round((a0 + b0) / 2 * 1000) / 1000 }); changed(true); break; }
      case 'lvAddTop': snap(); P.levels.unshift({ id: LTD.uid('L'), name: 'New', datum: (+P.levels[0].datum || 0) + 3 }); changed(true); break;
      case 'lvDel': if (P.levels.length < 2) return; if (!confirm('Delete this level and its loads?')) return; snap(); P.levels = P.levels.filter(l => l.id !== id); Object.values(P.loads).forEach(L => delete L[id]); P.extras = P.extras.filter(x => x.levelId !== id); P.members.forEach(m => { if (m.topLevel === id) m.topLevel = P.levels[0].id; if (m.bottomLevel === id) m.bottomLevel = P.levels[P.levels.length - 1].id; }); changed(true); break;
      case 'genLevels': {
        const n = +$('#genN').value || 1, d0 = +$('#genD').value || 0, h = +$('#genH').value || 3, low = $('#genLow').value || 'L0', top = $('#genTop').value || 'Roof';
        if (P.members.length && !confirm('Replace all levels? Loads on removed levels are deleted.')) return;
        snap(); const m = /^(\D*)(\d+)$/.exec(low); const lv = [];
        for (let k = n; k >= 0; k--) lv.push({ id: LTD.uid('L'), name: k === n ? top : (m ? m[1] + (+m[2] + k) : (k === 0 ? low : 'L' + k)), datum: Math.round((d0 + k * h) * 1000) / 1000 });
        const keep = {}; P.levels.forEach(l => { const x = lv.find(y => y.name === l.name); if (x) keep[l.id] = x.id; });
        Object.keys(P.loads).forEach(mid => { const L = P.loads[mid], N = {}; Object.keys(L).forEach(k => { if (keep[k]) N[keep[k]] = L[k]; }); P.loads[mid] = N; });
        P.extras = P.extras.filter(x => keep[x.levelId]).map(x => Object.assign(x, { levelId: keep[x.levelId] }));
        P.levels = lv; P.members.forEach(mm => { mm.topLevel = keep[mm.topLevel] || lv[0].id; mm.bottomLevel = keep[mm.bottomLevel] || lv[lv.length - 1].id; (mm.stages || []).forEach(s => { s.fromLevel = keep[s.fromLevel] || lv[lv.length - 1].id; }); });
        changed(true); break;
      }
      case 'addMember': snap(); newMember(t.dataset.type); changed(true); break;
      case 'delMember': snap(); deleteMember(id); changed(true); break;
      case 'detail': if (id) openDetail(id); break;
      case 'editLoads': { const m = P.members.find(x => x.id === id); $('#modal').hidden = true; $('#modal').classList.remove('drawer'); ui.inView = 'member'; tab = 'loads'; ui.search = m.ref + '='; $('#search').value = ui.search; render(); const f = $(`[data-load^="${id}|"]`); if (f) { f.focus(); f.select(); } break; }
      case 'showOnPlan': $('#modal').hidden = true; $('#modal').classList.remove('drawer'); ui.selected = id; tab = 'keyplan'; render(); break;
      case 'renumber': {
        if (!confirm('Renumber columns C1.. and walls W1.. by plan position (top-left first)? Members not on the plan keep their order after those that are.')) return;
        snap(); const key = (m) => has(m.x) ? [0, -Math.round((m.type === 'wall' && has(m.y2) ? (+m.y + +m.y2) / 2 : +m.y) / 1000), (m.type === 'wall' && has(m.x2) ? (+m.x + +m.x2) / 2 : +m.x)] : [1, 0, 0];
        ['column', 'wall'].forEach(ty => { P.members.filter(m => m.type === ty).sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2]; }).forEach((m, i) => { m.ref = (ty === 'wall' ? 'W' : 'C') + (i + 1); }); });
        changed(true); break;
      }
      case 'gridRefs': snap(); P.members.forEach(autoGrid); changed(true); toast(grids().length ? 'Grid references updated' : 'No gridlines found: import a DXF and give its grid layer the grid role.'); break;
      case 'addStage': { const m = P.members.find(x => x.id === $('#modal').dataset.member); snap(); (m.stages = m.stages || []).push({ fromLevel: P.levels[Math.floor(P.levels.length / 2)].id, b: m.b, d: m.d }); changed(false); openDetail(m.id); break; }
      case 'delStage': { const m = P.members.find(x => x.id === $('#modal').dataset.member); snap(); m.stages.splice(+t.dataset.i, 1); changed(false); openDetail(m.id); break; }
      case 'addExtra': snap(); P.extras.push({ id: LTD.uid('X'), memberId: ui.selected && P.members.find(m => m.id === ui.selected) ? ui.selected : P.members[0].id, levelId: P.levels[0].id, desc: '', g: 0, q: 0 }); changed(true); break;
      case 'delExtra': snap(); P.extras = P.extras.filter(x => x.id !== id); changed(true); break;
      case 'importCsv': impSource(); break;
      case 'clearImpMarks': P.lastImportCells = []; changed(true); break;
      case 'csvFile': $('#fileCsv').click(); break;
      case 'impPaste': { const tx = $('#csvText').value; if (!tx.trim()) { toast('Paste a table first'); break; } impStart('Pasted table', RX.parseText(tx)); break; }
      case 'impCompare': impCompare(); break;
      case 'impBack': ui.imp.step = 'map'; impRender(); break;
      case 'impFilter': ui.imp.filter = t.dataset.k; impReview(); break;
      case 'impTick': { const I = ui.imp; $$('[data-impi]').forEach(c => { I.cmp.items[+c.dataset.impi].on = t.dataset.v === '1'; }); impReview(); break; }
      case 'impApply': impApply(); break;
      case 'inView': ui.inView = t.dataset.v; renderTab(); break;
      case 'inLevel': ui.inLevel = id; ui.inView = 'level'; renderTab(); { const f = $('[data-load]'); if (f) { f.focus(); f.select(); } } break;
      case 'inLevelStep': { const i = P.levels.findIndex(l => l.id === ui.inLevel) + +t.dataset.d; if (P.levels[i]) { ui.inLevel = P.levels[i].id; renderTab(); const f = $('[data-load]'); if (f) { f.focus(); f.select(); } } break; }
      case 'makeUnique': {
        const lv = P.levels.find(l => l.id === id); if (!lv) break; snap();
        P.members.forEach(m => { const v = LTD.loadAt(P, m.id, id); if (v.g !== undefined || v.q !== undefined) { const L = P.loads[m.id] = P.loads[m.id] || {}; L[id] = { g: v.g, q: v.q }; } });
        delete lv.sameAs; changed(true); toast(`${esc(lv.name)} is now unique. Its loads were copied in and can be edited.`); break;
      }
      case 'gridShow': ui.gridShow = t.dataset.k; renderTab(); break;
      case 'clearLoads': if (confirm('Clear every floor load?')) { snap(); P.loads = {}; changed(true); } break;
      case 'importDxf': $('#fileDxf').click(); break;
      case 'importImg': $('#fileImg').click(); break;
      case 'delUnderlay': snap(); delete P.keyplan.underlay; changed(true); break;
      case 'calib': ui.kpMode = 'calib'; ui.pending = []; renderTab(); break;
      case 'clearPlan': if (confirm('Remove the imported plan? Member positions are kept.')) { snap(); P.keyplan = P.keyplan && P.keyplan.boundary ? { prims: [], layers: {}, boundary: P.keyplan.boundary } : null; ui.detected = null; ui.kpView = null; changed(true); } break;
      case 'detect': {
        const kp = P.keyplan; const cols = D.detectColumns(kp), walls = D.detectWalls(kp), gr = D.detectGrids(kp), b = D.detectBoundary(kp);
        const labs = D.labels(kp); D.attachLabels(walls, labs, 1500); D.attachLabels(cols, labs.filter(l => !walls.some(w => w.label === l.s)), 1500);
        if (b) { snap(); kp.boundary = b; changed(false); }
        ui._gridKey = null; ui._snapKey = null; ui.detected = { cols, walls, grids: gr, boundary: !!b, labelled: cols.filter(c => c.label).length + walls.filter(w => w.label).length }; renderTab(); break;
      }
      case 'acceptDetect': acceptDetect(); break;
      case 'useLabels': {
        const kp = P.keyplan; const labs = D.labels(kp); const all = $('#labMode').value === 'all', create = $('#labCreate').checked;
        let cols = [], walls = []; try { cols = D.detectColumns(kp); walls = D.detectWalls(kp); } catch (e) { /* no geometry */ }
        D.attachLabels(walls, labs, 1500); D.attachLabels(cols, labs.filter(l => !walls.some(w => w.label === l.s)), 1500);
        snap(); let placed = 0, made = 0, seen = new Set();
        labs.forEach(l => {
          if (seen.has(l.s.toUpperCase())) return; seen.add(l.s.toUpperCase());
          let m = P.members.find(mm => mm.ref.replace(/[-_ .]/g, '').toUpperCase() === l.s.toUpperCase());
          if (!m && create) { m = newMember(/^w|^sw|^cw/i.test(l.s) ? 'wall' : 'column', { ref: l.s }); made++; }
          if (!m || (!all && has(m.x))) return;
          const w = walls.find(x => x.label === l.s), c = cols.find(x => x.label === l.s);
          if (w) Object.assign(m, { x: round(w.x), y: round(w.y), x2: round(w.x2), y2: round(w.y2) });
          else if (c) { m.x = round(c.x); m.y = round(c.y); }
          else if (m.type === 'wall') { const L = +m.d || 2000; Object.assign(m, { x: round(l.x - L / 2), y: round(l.y), x2: round(l.x + L / 2), y2: round(l.y) }); }
          else { m.x = round(l.x); m.y = round(l.y); }
          autoGrid(m); placed++;
        });
        changed(true); toast(`Placed ${placed} members from plan labels${made ? `, created ${made}` : ''}. Walls placed from a PDF label alone are drawn horizontally at their length: drag or redraw if needed.`, 7000); break;
      }
      case 'cancelDetect': ui.detected = null; renderTab(); break;
      case 'mode': ui.kpMode = t.dataset.mode; ui.pending = []; renderTab(); break;
      case 'zoomFit': ui.kpView = null; renderTab(); break;
      case 'startPlace': ui.placeId = $('#placeSel').value; ui.kpMode = 'place'; ui.pending = []; ui.selected = ui.placeId; renderTab(); break;
      case 'drawBoundary': ui.kpMode = 'boundary'; ui.pending = []; renderTab(); break;
      case 'calcTrib': genTrib(); renderTab(); break;
      case 'hideTrib': ui.kpShowTrib = false; renderTab(); break;
      case 'genTrib': {
        genTrib(); if (!ui.trib) return;
        const add = $('#tribMode').value === 'add'; snap(); let n = 0;
        P.levels.forEach(l => {
          const a = P.areaLoads[l.id]; if (!a || (!+a.g && !+a.q)) return;
          P.members.forEach(m => {
            const t2 = ui.trib[m.id]; if (!t2) return;
            const li = LTD.levelIndex(P); const [top, bot] = LTD.memberRange(P, m, li); const i = li[l.id]; if (i < top || i > bot) return;
            const A = t2.area / 1e6; const L = P.loads[m.id] = P.loads[m.id] || {}; const c = L[l.id] = L[l.id] || {};
            const g = Math.round(A * (+a.g || 0) * 10) / 10, q = Math.round(A * (+a.q || 0) * 10) / 10;
            c.g = add ? (+c.g || 0) + g : g; c.q = add ? (+c.q || 0) + q : q; n++;
          });
        });
        changed(true); toast(n ? `Wrote ${n} floor loads from tributary areas.` : 'Enter Gk/Qk area loads (kPa) for at least one level first.'); break;
      }
      case 'kpPng': {
        const svg = kpSVG({ labels: ui.kpLabels, colour: ui.kpColour, trib: ui.kpShowTrib, forReport: true });
        download(fileBase() + ' keyplan.svg', new Blob([svg], { type: 'image/svg+xml' })); break;
      }
      case 'print': doPrint(); break;
    }
  });

  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'fileOpen' || t.id === 'fileLegacy' || t.id === 'fileDxf' || t.id === 'fileImg' || t.id === 'fileCsv') {
      const f = t.files[0]; t.value = ''; if (!f) return;
      if (t.id === 'fileOpen') f.text().then(s => { try { const p = JSON.parse(s); snap(); P = migrate(p); ui.kpView = null; ui.trib = null; changed(true); render(); toast('Opened ' + esc(f.name)); } catch (e) { toast('Not a valid project file'); } });
      if (t.id === 'fileLegacy') importLegacyFile(f);
      if (t.id === 'fileDxf') importDxfFile(f);
      if (t.id === 'fileImg') importImageFile(f);
      if (t.id === 'fileCsv') impFile(f);
      return;
    }
    if (t.dataset.impi !== undefined && ui.imp) { ui.imp.cmp.items[+t.dataset.impi].on = t.checked; const c = $('#impOn'); if (c) c.textContent = ui.imp.cmp.items.filter(i => i.on).length; return; }
    if (t.dataset.imp && ui.imp) {
      const m = ui.imp.map, k = t.dataset.imp;
      if (k === 'g' || k === 'q') { const i = +t.dataset.i; m[k] = t.checked ? m[k].concat([i]) : m[k].filter(x => x !== i); }
      else if (k === 'alias') { if (t.value) m.levelAlias[t.dataset.name] = t.value; else delete m.levelAlias[t.dataset.name]; }
      else if (k === 'case') m.cases[t.dataset.name] = t.value;
      else if (k === 'layout' || k === 'newMembers') { m[k] = t.value; if (k === 'layout' && t.value === 'case' && m.lc < 0) m.lc = -1; }
      else if (k === 'cumulative') m.cumulative = t.value === '1';
      else if (k === 'abs') m.abs = t.checked;
      else if (k === 'factor' || k === 'xyScale') m[k] = +t.value || 1;
      else { m[k] = +t.value; if (k === 'lc' && m.lc >= 0) { m.cases = {}; RX.distinctCases(ui.imp.tbl.rows, m.lc).forEach(c => { m.cases[c] = /live|imp|snow|roof/i.test(c) ? 'q' : /dead|perm|self|sdl|finish|clad/i.test(c) ? 'g' : ''; }); } }
      impRender(); return;
    }
    if (t.id === 'rvStatus') { $('#rvCode').value = RV.nextCode(revs(), t.value); return; }
    if (t.dataset.revmark !== undefined) { ui.revMark = t.checked; renderTab(); return; }
    const v = t.type === 'checkbox' ? t.checked : t.value;
    const num = (x) => x === '' ? '' : (isNaN(+x) ? x : +x);
    if (t.dataset.meta) { snap(); P.meta[t.dataset.meta] = v; changed(false); status(); return; }
    if (t.dataset.set) { snap(); const k = t.dataset.set; P.settings[k] = ['combo', 'llrMode'].includes(k) ? v : +v; changed(['combo', 'llrMode'].includes(k)); return; }
    if (t.dataset.rule) { snap(); P.settings.rules = Object.assign(LTD.defaultRules(), P.settings.rules || {}); P.settings.rules[t.dataset.rule] = +v; changed(false); return; }
    if (t.dataset.pile) { snap(); const p = P.settings.piles[+t.dataset.pile]; p[t.dataset.pf] = t.dataset.pf === 'cap' ? +v : v; changed(false); return; }
    if (t.dataset.lv) { snap(); const l = P.levels.find(x => x.id === t.dataset.lv); l[t.dataset.lf] = t.dataset.lf === 'datum' ? +v : v; changed(true); return; }
    if (t.dataset.m) {
      snap(); const m = P.members.find(x => x.id === t.dataset.m); const f = t.dataset.mf;
      m[f] = ['b', 'd'].includes(f) ? num(v) : v;
      if (f === 'type' && v === 'wall') m.shape = 'rect';
      changed(['type', 'shape', 'topLevel', 'bottomLevel'].includes(f) || tab === 'members'); return;
    }
    if (t.dataset.load) {
      const [mid, lid, k] = t.dataset.load.split('|'); snap();
      const L = P.loads[mid] = P.loads[mid] || {}; const c = L[lid] = L[lid] || {}; const x = String(v).trim().replace(/,/g, '');
      if (x !== '' && isNaN(+x)) { t.value = c[k] ?? ''; toast('Numbers only'); return; }
      c[k] = x === '' ? '' : +x; t.value = c[k];
      changed(false); updateMemberBlock(mid); return;
    }
    if (t.dataset.act2 === 'sameAs') {
      const lv = P.levels.find(l => l.id === t.dataset.id); snap();
      if (t.value) { const has = P.members.some(m => { const c = (P.loads[m.id] || {})[lv.id]; return c && (+c.g || +c.q); });
        if (has && !confirm(`${lv.name} has its own loads typed in. Make it follow ${lvlName(t.value)}? Its own values will not be used (Make unique later copies ${lvlName(t.value)}'s values in).`)) { renderTab(); return; }
        lv.sameAs = t.value; } else delete lv.sameAs;
      changed(true); return;
    }
    if (t.dataset.lvs) { const lv = P.levels.find(l => l.id === t.dataset.lvs); snap(); if (t.value) lv.sameAs = t.value; else delete lv.sameAs; changed(true); return; }
    if (t.dataset.x) { snap(); const x = P.extras.find(e => e.id === t.dataset.x); x[t.dataset.xf] = ['g', 'q'].includes(t.dataset.xf) ? num(v) : v; changed(false); return; }
    if (t.dataset.stage !== undefined) { const m = P.members.find(x => x.id === $('#modal').dataset.member); snap(); m.stages[+t.dataset.stage][t.dataset.sf] = t.dataset.sf === 'fromLevel' ? v : +v; changed(false); openDetail(m.id); return; }
    if (t.dataset.layer) { const l = P.keyplan.layers[t.dataset.layer]; l[t.dataset.lyf] = v; ui._snapKey = null; ui._gridKey = null; changed(false); kpRedraw(); return; }
    if (t.dataset.kp) { ui[t.dataset.kp] = v; kpRedraw(); return; }
    if (t.dataset.al) { snap(); const a = P.areaLoads[t.dataset.al] = P.areaLoads[t.dataset.al] || {}; a[t.dataset.af] = num(v); changed(false); return; }
    if (t.dataset.rep) { ui.repOpts[t.dataset.rep] = v; renderTab(); return; }
  });
  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'search') { ui.search = ev.target.value; applySearch(); return; }
    const t = ev.target;
    if (t.dataset.act2 === 'ulOpacity') { P.keyplan.underlay.opacity = +t.value; kpRedraw(); }
  });
  function updateLoadTotals(mid) {
    const r = R.members[mid]; const a = document.querySelector(`[data-base="${mid}"]`), b = document.querySelector(`[data-baseu="${mid}"]`);
    if (a) a.textContent = f0(r.baseSLS); if (b) b.textContent = f0(r.baseULS);
  }
  // paste a block of cells into the load grid
  document.addEventListener('paste', (ev) => {
    const t = ev.target; if (!t.dataset || !t.dataset.load) return;
    const text = (ev.clipboardData || window.clipboardData).getData('text');
    if (!/[\t\n]/.test(text.trim())) return;
    ev.preventDefault();
    const rows = text.replace(/\r/g, '').split('\n').filter((l, i, a) => l.length || i < a.length - 1).map(l => l.split('\t'));
    const r0 = +t.dataset.r, c0 = +t.dataset.c; snap(); let n = 0;
    const vis = Array.from(new Set($$('[data-load]').filter(e => e.offsetParent !== null).map(e => +e.dataset.r))).sort((a, b) => a - b).filter(r => r >= r0);
    rows.forEach((row, dr) => {
      const rr = vis[dr]; if (rr === undefined) return;
      row.forEach((cell, dc) => {
        const el = $(`[data-load][data-r="${rr}"][data-c="${c0 + dc}"]`); if (!el) return;
        const [mid, lid, k] = el.dataset.load.split('|'); const v = cell.trim().replace(/,/g, '');
        const L = P.loads[mid] = P.loads[mid] || {}; const o = L[lid] = L[lid] || {};
        o[k] = v === '' ? '' : (isNaN(+v) ? o[k] : +v); n++;
      });
    });
    changed(true); toast(`Pasted ${n} cells`);
  });
  document.addEventListener('focusin', (ev) => { const t = ev.target; if (t.dataset && t.dataset.load) setTimeout(() => { try { t.select(); } catch (e) { } }, 0); });
  document.addEventListener('keydown', (ev) => {
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((ev.target.tagName || ''));
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !typing) { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y' && !typing) { ev.preventDefault(); redo(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); saveFile(); }
    if (ev.key === 'Escape') { if (!$('#modal').hidden) { $('#modal').hidden = true; $('#modal').classList.remove('drawer'); renderTab(); } else if (tab === 'keyplan') { ui.pending = []; ui.kpMode = 'select'; renderTab(); } }
    if (ev.key === 'Enter' && tab === 'keyplan' && ui.kpMode === 'boundary') finishBoundary();
    if ((ev.key === 'Delete') && tab === 'keyplan' && ui.selected && !typing) { snap(); deleteMember(ui.selected); changed(false); kpRedraw(); }
    if (ev.target.dataset && ev.target.dataset.load && ['ArrowLeft', 'ArrowRight'].includes(ev.key)) {
      ev.preventDefault(); const r0 = ev.target.dataset.r, c = +ev.target.dataset.c + (ev.key === 'ArrowLeft' ? -1 : 1);
      const cand = $$(`[data-load][data-r="${r0}"]`).filter(e => e.offsetParent !== null).sort((a, b) => a.dataset.c - b.dataset.c);
      const n = ev.key === 'ArrowLeft' ? cand.filter(e => +e.dataset.c <= c).pop() : cand.find(e => +e.dataset.c >= c);
      if (n) { ev.target.dispatchEvent(new Event('change', { bubbles: true })); n.focus(); n.select(); }
    }
    if (ev.target.id === 'newRef' && ev.key === 'Enter') {
      ev.preventDefault(); const ref = ev.target.value.trim(); if (!ref) return;
      if (P.members.some(m => m.ref.toLowerCase() === ref.toLowerCase())) { toast(esc(ref) + ' already exists'); return; }
      snap(); const m = newMember(/^w/i.test(ref) ? 'wall' : 'column', { ref }); changed(true);
      const f = $(`[data-load^="${m.id}|"]`); if (f) { f.focus(); f.select(); }
      return;
    }
    // arrow navigation in load grid
    if (ev.target.dataset && ev.target.dataset.load && ['ArrowUp', 'ArrowDown', 'Enter'].includes(ev.key)) {
      ev.preventDefault(); const c = ev.target.dataset.c, r0 = +ev.target.dataset.r, up = ev.key === 'ArrowUp' || (ev.key === 'Enter' && ev.shiftKey);
      const list = $$(`[data-load][data-c="${c}"]`).filter(e => e.offsetParent !== null).sort((a, b) => a.dataset.r - b.dataset.r);
      const n = up ? list.filter(e => +e.dataset.r < r0).pop() : list.find(e => +e.dataset.r > r0);
      if (n) { ev.target.dispatchEvent(new Event('change', { bubbles: true })); n.focus(); n.select(); }
    }
  });
  window.addEventListener('resize', () => { if (tab === 'keyplan') { ui.kpView = null; renderTab(); } });

  async function saveFile() { const at = await saveOut(fileBase() + '.ltd.json', jsonBlob(P), false); toast(`Saved <b>${esc(at)}</b>`); }
  $('#btnSave').onclick = saveFile;
  $('#btnFolder').onclick = () => pickFolder();
  idb('get').then(h => { if (h) { dirHandle = h; status(); } });
  $('#btnOpen').onclick = () => $('#fileOpen').click();
  $('#btnLegacy').onclick = () => $('#fileLegacy').click();
  $('#btnExcel').onclick = exportExcel;
  $('#btnPrint').onclick = doPrint;
  $('#btnFile').onclick = (e) => { e.stopPropagation(); $('#fileMenu').hidden = !$('#fileMenu').hidden; };
  document.addEventListener('click', (e) => { const m = $('#fileMenu'); if (m && !m.hidden && !e.target.closest('#btnFile')) m.hidden = true; });
  $('#btnExcel2').onclick = exportExcel; $('#btnPrint2').onclick = doPrint;
  $('#btnImpReact').onclick = () => { tab = 'loads'; render(); impSource(); };
  $('#btnNew').onclick = () => { if (!confirm('Start a new project? Save first if you need the current one.')) return; snap(); P = LTD.newProject(); ui.kpView = null; ui.trib = null; ui.detected = null; tab = 'project'; changed(true); render(); };
  window.addEventListener('beforeprint', () => { if (!$('#report').innerHTML) $('#report').innerHTML = buildReport(); });
  window.addEventListener('afterprint', () => { $('#report').innerHTML = ''; });

  // expose for tests
  window.LTDapp = { get project() { return P; }, set project(p) { P = migrate(p); changed(true); render(); }, get results() { return R; }, buildReport, setTab: (t) => { tab = t; render(); }, ui };

  load(); R = LTD.calculate(P); status(); render();
})();
