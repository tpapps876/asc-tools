/* ASC-Truss app UI */
(function () {
  'use strict';
  const TR = window.TR;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f0 = (v) => TR.fmt(v, 0), f1 = (v) => TR.fmt(v, 1), f2 = (v) => TR.fmt(v, 2);
  const kN = (v) => TR.fmt(v / 1000, 1), kNm = (v) => TR.fmt(v / 1e6, 1);
  const KEY = 'asctruss.autosave.v1';
  const ROLE_NAME = { top: 'Top chord', bot: 'Bottom chord', web: 'Web', col: 'Column' };
  const CASE_OPTS = ['G', 'Gt', 'Qa', 'Qr', 'S', 'W'];

  let P = null, OUT = null, tab = 'project';
  let history = [], future = [];
  const ui = { combo: 'env', view: 'N', zoom: 1, nodeLabels: false, memLabels: false, values: false, search: '', chkFilter: 'all', repOpts: { geometry: true, nodes: false, members: true, sections: true, loads: true, combos: true, results: true, forces: true, checks: true, all: true, codes: true } };

  // ---------------- state ----------------
  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { P = migrate(JSON.parse(s)); return; } } catch (e) { /* storage unavailable */ }
    P = migrate(JSON.parse(JSON.stringify(TR.sample)));
  }
  function migrate(p) {
    const d = TR.newProject();
    const ds = TR.defaultSettings();
    p.settings = Object.assign(ds, p.settings || {});
    ['psi', 'purlin', 'bolt', 'rules'].forEach(k => { p.settings[k] = Object.assign({}, ds[k], (p.settings || {})[k] || {}); });
    p.meta = Object.assign(d.meta, p.meta || {});
    p.loads = Object.assign({ top: [], bot: [], points: [], nodal: [] }, p.loads || {});
    p.combos = Object.assign({ custom: [] }, p.combos || {});
    p.nodes = p.nodes || []; p.members = p.members || []; p.sections = p.sections || [];
    return p;
  }
  let saveTimer = null, calcTimer = null;
  function snap() { history.push(JSON.stringify(P)); if (history.length > 60) history.shift(); future = []; }
  function recalc() {
    try { OUT = TR.calculate(P); } catch (e) { console.error(e); OUT = { R: { errs: [{ sev: 'error', id: 'R00', msg: 'Calculation failed: ' + e.message }] }, C: {}, audit: [{ sev: 'error', id: 'R00', msg: 'Calculation failed: ' + e.message }] }; }
    if (OUT.sc && P.settings.scenario !== OUT.sc && !OUT.C[P.settings.scenario]) { /* keep user's choice, show first available */ }
  }
  function saveOnly() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ignore */ } }, 300); }
  function changed(rerender) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* ignore */ } }, 300);
    clearTimeout(calcTimer);
    calcTimer = setTimeout(() => { recalc(); status(); if (rerender !== false) renderTab(); }, 30);
  }
  function undo() { if (!history.length) return; future.push(JSON.stringify(P)); P = migrate(JSON.parse(history.pop())); changed(); toast('Undone'); }
  function redo() { if (!future.length) return; history.push(JSON.stringify(P)); P = migrate(JSON.parse(future.pop())); changed(); }
  const scen = () => (OUT && OUT.C && OUT.C[P.settings.scenario]) ? P.settings.scenario : (OUT && OUT.C && Object.keys(OUT.C)[0]);
  const C = () => OUT && OUT.C ? OUT.C[scen()] : null;
  const code = () => (OUT && OUT.code) || TR.activeCode(P);
  const codeName = (k) => TR.CODES[k || code()];
  const CODE_KEYS = ['EC3', 'BS5950', 'BS449'];
  function setCode(k) {
    P.settings.code = k; ui.combo = 'env';
    if (OUT && OUT.codes && OUT.codes[k]) { TR.selectCode(P, OUT, k); status(); renderTab(); saveOnly(); }
    else changed();
  }

  function status() {
    const a = (OUT && OUT.audit) || [];
    const errs = a.filter(c => c.sev === 'error').length, warns = a.filter(c => c.sev === 'warn').length;
    const c = C();
    $('#projName').textContent = [P.meta.job, P.meta.title, P.meta.truss].filter(Boolean).join(' · ') || 'Untitled';
    const span = c ? c.defl.span : 0;
    $('#statusbar').innerHTML = `<span>${P.nodes.length} nodes</span><span>${P.members.length} members</span><span>Span ${f0(span)} mm</span>
      <span>${esc(TR.CODE_SHORT[code()])} · ${esc(TR.SCENARIOS[scen()] || '')}</span>
      ${c ? `<span>Max utilisation <b class="util ${uc(c.maxU)}">${f2(c.maxU)}</b></span>` : ''}
      <a class="pill ${errs ? 'err' : ''}" data-act="gotoWarn">${errs} errors</a><a class="pill ${warns ? 'warn' : ''}" data-act="gotoWarn">${warns} warnings</a>
      <span class="spacer"></span><span>Autosaved in this browser. Use Save for a project file.</span>`;
  }
  const uc = (u) => u > 1 ? 'u2' : u > (+P.settings.rules.utilWarn || 0.9) ? 'u1' : 'u0';
  const U = (u) => u === undefined || u === null ? '' : `<span class="util ${uc(u)}">${f2(u)}</span>`;
  function toast(msg, ms) { const t = document.createElement('div'); t.className = 'toast no-print'; t.innerHTML = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 3500); }

  // ---------------- render ----------------
  function render() { $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab)); renderTab(); }
  function renderTab() {
    const fn = { project: vProject, geometry: vGeometry, sections: vSections, loads: vLoads, results: vResults, checks: vChecks, report: vReport }[tab];
    const sx = window.scrollX, sy = window.scrollY;
    const dg = $('.diagram'); const dsl = dg ? dg.scrollLeft : 0;
    $('#main').innerHTML = fn();
    const dg2 = $('.diagram'); if (dg2) dg2.scrollLeft = dsl;
    window.scrollTo(sx, sy);
    if (ui.search) applySearch();
  }

  const inp = (attrs, val, type, w) => `<input ${attrs} value="${esc(val)}" ${type ? `type="${type}" step="any"` : ''} ${w ? `style="width:${w}px"` : ''}>`;
  const setNum = (k, label, unit, w, hint) => { const v = getPath(P.settings, k); return `<label>${label}</label><div>${inp(`data-set="${k}" data-num="1"`, v, 'number', w || 100)}<span class="unit">${unit || ''}</span>${hint ? ` <span class="hint">${hint}</span>` : ''}</div>`; };
  const setSel = (k, label, opts, hint) => { const v = getPath(P.settings, k); return `<label>${label}</label><div><select data-set="${k}">${opts.map(([a, b]) => `<option value="${a}" ${String(v) === String(a) ? 'selected' : ''}>${b}</option>`).join('')}</select>${hint ? ` <span class="hint">${hint}</span>` : ''}</div>`; };
  function getPath(o, k) { return k.split('.').reduce((a, p) => a ? a[p] : undefined, o); }
  function setPath(o, k, v) { const ps = k.split('.'); const last = ps.pop(); const t = ps.reduce((a, p) => (a[p] = a[p] || {}), o); t[last] = v; }

  // ---------- Project ----------
  function vProject() {
    const m = P.meta;
    const fld = (k, label) => `<label>${label}</label><input data-meta="${k}" value="${esc(m[k])}">`;
    return `<h2>Project</h2><div class="grid2">
      <div class="card"><h3 style="margin-top:0">Title block</h3><div class="form">${fld('job', 'Job number')}${fld('title', 'Project')}${fld('client', 'Client')}${fld('truss', 'Truss')}${fld('by', 'Calc by')}${fld('checked', 'Checked by')}${fld('date', 'Date')}${fld('rev', 'Revision')}
        <label>Notes</label><textarea data-meta="notes" rows="4">${esc(m.notes)}</textarea></div>
        <h3>Example and files</h3><div class="row"><button data-act="loadSample">Load the 2638 example truss</button><button data-act="undo">Undo</button><button data-act="redo">Redo</button></div>
        <p class="hint">The 2638 example is the typical internal truss from brief 2638-asc-br-261121, with the July 2026 load basis.</p></div>
      <div class="card"><h3 style="margin-top:0">Materials (BS EN 1993-1-1)</h3><div class="form">
        ${setNum('fyE', 'Existing steel fy', 'N/mm²', 80, 'S275 = 275, S235 = 235. Reduced by 10 above 16 mm.')}${setNum('fuE', 'Existing steel fu', 'N/mm²', 80)}
        ${setNum('fyN', 'New steel fy', 'N/mm²', 80, 'S355')}${setNum('fuN', 'New steel fu', 'N/mm²', 80)}
        ${setNum('E', 'E', 'N/mm²', 80)}${setNum('G', 'G', 'N/mm²', 80)}${setNum('rho', 'Unit weight', 'kN/m³', 80)}
        ${setNum('swAllow', 'Self-weight allowance for connections', '%', 80)}
        ${setNum('gM0', 'γM0', '', 60)}${setNum('gM1', 'γM1', '', 60)}${setNum('gM2', 'γM2', '', 60, 'net section (UK NA 1.10)')}${setNum('gMb', 'γM2 bolts / welds', '', 60, 'EN 1993-1-8 UK NA 1.25')}
      </div></div>
      <div class="card"><h3 style="margin-top:0">Combinations (BS EN 1990 + UK NA)</h3><div class="form">
        ${setSel('combo', 'ULS expression', [['6.10ab', 'Less favourable of 6.10a and 6.10b'], ['6.10', '6.10']])}
        ${setNum('gGsup', 'γG,sup', '', 60)}${setNum('xi', 'ξ', '', 60)}${setNum('gGinf', 'γG,inf', '', 60)}${setNum('gQ', 'γQ', '', 60)}
        ${setNum('psi.Qa', 'ψ0 access Qa', '', 60, 'assumed 0.7 until its category is fixed')}${setNum('psi.Qr', 'ψ0 roof imposed Qr', '', 60, 'never combined with snow or wind')}
        ${setNum('psi.S', 'ψ0 snow', '', 60)}${setNum('psi.W', 'ψ0 wind', '', 60)}
        ${setNum('deflTot', 'Deflection limit, total', 'span /', 70)}${setNum('deflVar', 'Deflection limit, variable', 'span /', 70)}
      </div></div>
      <div class="card"><h3 style="margin-top:0">Design codes</h3><div class="form">
        ${setSel('code', 'Code shown', CODE_KEYS.map(k => [k, TR.CODES[k]]))}
        ${setSel('compare', 'Compare codes', [['true', 'Check to all three codes on every run'], ['false', 'Only the code shown (faster)']])}</div>
        ${codePicker()}
        <ul class="hint"><li><b>EN 1993</b>: limit state to BS EN 1990 / 1993 with UK NAs (the combination factors set on the left).</li>
        <li><b>BS 5950-1:2000</b>: limit state, Table 2 factors 1.4G + 1.6Q, 1.4G + 1.4W, 1.0G + 1.4W, 1.2(G + Q + W). py from the fy entered (−10 above 16 mm). Slender sections reduced to pyr (3.6.5). Strut curves Annex C (tees and angles c; UB a / b). E = 205 kN/mm².</li>
        <li><b>BS 449-2:1969</b>: permissible stress at working loads, stresses +25% with wind (cl 13). Grade 43 (fy 275) pbt 165, pq 100; grade 50 (fy 355) pbt 230, pq 140. pc from Appendix B. Angles to cl 30c and cl 42. pbc is a strut reading of l/ry, capped at pbt (a simplified stand-in for Table 3).</li>
        <li>Bolts and the built-up member (Detail 1) are checked to EN 1993-1-8 for every code.</li></ul></div>
      <div class="card"><h3 style="margin-top:0">Scenarios</h3><p class="hint">All scenarios are analysed together. Pick the one shown on the Results, Checks and Report tabs.</p>
        ${scenarioPicker(true)}
        <ul class="hint"><li><b>Existing</b>: the truss as it is, under the final loads (no temporary works).</li>
        <li><b>State 1</b>: the existing truss during the works. Only permanent loads ticked "State 1" and the temporary works Gt, plus roof imposed, snow and wind.</li>
        <li><b>Staged</b>: State 1 permanent load locked into the existing sections, then everything else on the strengthened sections. Stresses are summed fibre by fibre (brief 5.1).</li>
        <li><b>Strengthened</b>: all load on the strengthened sections, as if the truss were propped or unloaded during strengthening.</li></ul></div>
    </div>
    <div class="card"><h3 style="margin-top:0">Codes and method</h3><div class="hint" style="font-size:13px">
      BS EN 1990 (UK NA, Table NA.A1.2(B), consequence class CC2) · BS EN 1991-1-1, -1-3, -1-4, -1-6 · BS EN 1993-1-1, -1-5, -1-8 with UK NAs (first generation; EN 1993-1-1:2022 has no UK NA in force). SCI P138 for existing steel.<br>
      2D linear-elastic frame: chords continuous through the nodes, webs pinned (or fixed for comparison), purlin loads at their actual positions. Cross-sections are checked elastically (Eq 6.1 / 6.44) with effective Class 4 sections to EN 1993-1-5 4.4 for the actual stress pattern; flexural, torsional-flexural (6.3.1.4) and lateral-torsional buckling (6.3.2.2) and N+M interaction (Annex B, Cm = 1.0). Single-angle webs use Annex BB.1.2. Joints are not designed: member end forces are reported for them.</div></div>`;
  }
  function codePicker() {
    const cmp = OUT && OUT.compare && OUT.compare.scen[scen()];
    return `<div class="seg" title="Design code shown. All codes are checked on every run.">${CODE_KEYS.map(k => `<button class="${code() === k ? 'on' : ''}" data-act="code" data-k="${k}" ${OUT && OUT.codes && !OUT.codes[k] ? 'disabled' : ''} title="${esc(TR.CODES[k])}">${TR.CODE_SHORT[k]}${cmp && cmp.max[k] !== undefined ? ' ' + f2(cmp.max[k]) : ''}</button>`).join('')}</div>`;
  }
  function scenarioPicker(noCode) {
    const avail = OUT && OUT.C ? Object.keys(OUT.C) : [];
    return (noCode ? '' : codePicker()) + `<div class="seg">${Object.keys(TR.SCENARIOS).map(k => `<button class="${scen() === k ? 'on' : ''}" data-act="scen" data-k="${k}" ${avail.includes(k) ? '' : 'disabled'} title="${esc(TR.SCENARIOS[k])}">${{ existing: 'Existing', state1: 'State 1', staged: 'Staged', strengthened: 'Strengthened' }[k]}${OUT && OUT.C && OUT.C[k] ? ' ' + f2(OUT.C[k].maxU) : ''}</button>`).join('')}</div>`;
  }

  // ---------- diagram ----------
  function diagram(mode, opts) {
    opts = opts || {};
    const R = OUT && OUT.R, T = R && R.topo;
    const nodes = T ? T.nodes.filter(n => n.phys || n.gen) : P.nodes;
    if (!nodes.length) return '<div class="empty">No geometry yet. Use Import CSV, or load the 2638 example from the Project tab.</div>';
    const xs = nodes.map(n => +n.x), ys = nodes.map(n => +n.y);
    const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    const W = Math.round((opts.width || 1500) * (opts.zoom || 1)), pad = 46;
    const sc = (W - 2 * pad) / Math.max(1, xmax - xmin);
    const extra = mode === 'M' || mode === 'defl' ? 60 : 30;
    const H = Math.round((ymax - ymin) * sc + 2 * pad + extra);
    const X = (x) => pad + (x - xmin) * sc, Y = (y) => pad + extra / 2 + (ymax - y) * sc;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${opts.fit ? '100%' : W}" ${opts.fit ? '' : `height="${H}"`} xmlns="http://www.w3.org/2000/svg" style="background:#fff">`;
    const c = C(), sco = scen();
    const SC = R && R.scen && R.scen[sco];
    const comboIdx = SC && ui.combo !== 'env' ? SC.combos.findIndex(k => k.id === ui.combo) : -1;
    const memRows = c ? new Map(c.members.map(r => [r.id, r])) : new Map();
    const roleCol = { top: '#1d4f7a', bot: '#1d4f7a', web: '#555', col: '#999' };
    const memForces = (mo) => { // returns {N, Nmin, Nmax} for display
      if (!SC) return null;
      if (comboIdx >= 0) { const res = SC.res[comboIdx].total; let Nmin = 1e15, Nmax = -1e15; mo.els.forEach(ei => { const e = T.els[ei]; [0, e.L].forEach(x => { const f = TR.elForces(e, res.ef[ei], res.q[ei], x); Nmin = Math.min(Nmin, f.N); Nmax = Math.max(Nmax, f.N); }); }); const N = Math.abs(Nmin) > Math.abs(Nmax) ? Nmin : Nmax; return { N }; }
      const r = memRows.get(mo.m.id); if (!r) return null; const N = Math.abs(r.env.Nmin) > Math.abs(r.env.Nmax) ? r.env.Nmin : r.env.Nmax; return { N, Nmin: r.env.Nmin, Nmax: r.env.Nmax };
    };
    // members
    const mems = T ? T.mems : [];
    let Nref = 1; if (mode === 'N') mems.forEach(mo => { const f = memForces(mo); if (f) Nref = Math.max(Nref, Math.abs(f.N)); });
    const lines = [];
    if (mode === 'defl' && SC) {
      const idx = comboIdx >= 0 ? comboIdx : worstSLS(SC, c);
      const d = SC.res[idx].total.disp;
      let dm = 1e-9; T.nodes.forEach(n => { dm = Math.max(dm, Math.hypot(d[n.k][0], d[n.k][1])); });
      const fac = 40 / (dm * sc);
      mems.forEach(mo => { mo.els.forEach(ei => { const e = T.els[ei], a = T.nodes[e.a], b = T.nodes[e.b]; lines.push(`<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="#ddd" stroke-width="1.5"/>`); }); });
      mems.forEach(mo => { mo.els.forEach(ei => { const e = T.els[ei], a = T.nodes[e.a], b = T.nodes[e.b]; lines.push(`<line class="mem" data-act="memDetail" data-id="${esc(mo.m.id)}" x1="${X(a.x + d[a.k][0] * fac)}" y1="${Y(a.y + d[a.k][1] * fac)}" x2="${X(b.x + d[b.k][0] * fac)}" y2="${Y(b.y + d[b.k][1] * fac)}" stroke="${roleCol[mo.role]}" stroke-width="${mo.role === 'web' ? 1.4 : 2.4}"/>`); }); });
      const v = c && c.defl.tot; lines.push(`<text x="${pad}" y="16" class="lbl">Deflected shape, ${esc(SC.combos[idx].id)}: ${esc(SC.combos[idx].name)}. Max ${f0(dm)} mm (drawn ×${f0(fac)}).${v ? ` SLS max vertical ${f0(v.v)} mm at ${esc(v.node)}.` : ''}</text>`);
    } else {
      mems.forEach(mo => {
        const m = mo.m, a = mo.ni, b = mo.nj;
        let col = roleCol[mo.role], w = mo.role === 'web' ? 1.4 : mo.role === 'col' ? 3 : 2.6, title = `${m.id} ${m.grp || ''} ${m.sec || ''}`, val = '';
        if (mode === 'N') { const f = memForces(mo); if (f) { col = f.N > 0 ? '#1c62b0' : '#c0392b'; w = 1 + 6 * Math.abs(f.N) / Nref; val = f0(f.N / 1000); title += ` N = ${kN(f.N)} kN`; } }
        if (mode === 'util') { const r = memRows.get(m.id); if (r) { const u = r.util; col = u > 1 ? '#c0392b' : u > 0.9 ? '#d68910' : u > 0.6 ? '#2e86c1' : '#27ae60'; w = mo.role === 'web' ? 2 : 3.4; val = f2(u); title += ` utilisation ${f2(u)} (${TR.checkName(r.gov)})`; } }
        if (m.secS && mode === 'geom') col = '#2a7ab8';
        const hit = ui.search && match(m.id) ? ' hit' : '';
        lines.push(`<line class="mem${hit}" data-act="memDetail" data-id="${esc(m.id)}" x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" stroke="${col}" stroke-width="${w.toFixed(2)}"><title>${esc(title)}</title></line>`);
        if ((ui.values || opts.values) && val && (mode === 'N' || mode === 'util')) { const mx = (X(a.x) + X(b.x)) / 2, my = (Y(a.y) + Y(b.y)) / 2; lines.push(`<text x="${mx}" y="${my - 3}" class="val" text-anchor="middle" fill="${col}">${val}</text>`); }
        if (ui.memLabels || opts.memLabels) { const mx = (X(a.x) + X(b.x)) / 2, my = (Y(a.y) + Y(b.y)) / 2; lines.push(`<text x="${mx + 2}" y="${my + 10}" class="nlbl">${esc(m.id)}</text>`); }
      });
      if (mode === 'M' && SC) {
        let Mref = 1; const segs = [];
        mems.forEach(mo => { if (mo.role === 'web') return; mo.els.forEach(ei => { const e = T.els[ei]; const pts = [];
          for (let k = 0; k <= 6; k++) { const x = e.L * k / 6; let M; if (comboIdx >= 0) { const r = SC.res[comboIdx].total; M = TR.elForces(e, r.ef[ei], r.q[ei], x).M; } else { let best = 0; SC.res.forEach((rr, i) => { if (SC.combos[i].type !== 'ULS') return; const v = TR.elForces(e, rr.total.ef[ei], rr.total.q[ei], x).M; if (Math.abs(v) > Math.abs(best)) best = v; }); M = best; } pts.push([x, M]); Mref = Math.max(Mref, Math.abs(M)); }
          segs.push({ e, pts }); }); });
        const k = 26 / Mref;
        segs.forEach(({ e, pts }) => {
          const a = T.nodes[e.a], ux = e.c, uy = e.s, sgn = e.c < -1e-9 ? -1 : 1;
          const path = pts.map(([x, M]) => { const px = a.x + ux * x, py = a.y + uy * x; const ox = X(px), oy = Y(py); const nx = -uy * sgn, ny = ux * sgn; return [ox - nx * M * k * 1 * (1), oy + ny * M * k]; });
          const base = pts.map(([x]) => [X(a.x + ux * x), Y(a.y + uy * x)]);
          const poly = path.concat(base.reverse()).map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
          lines.push(`<polygon points="${poly}" fill="#c98b6255" stroke="#9a5b3f" stroke-width=".6"/>`);
        });
        lines.push(`<text x="${pad}" y="16" class="lbl">Bending moment in chords and columns (${comboIdx >= 0 ? esc(SC.combos[comboIdx].id) : 'ULS envelope, larger magnitude'}); max ${f1(Mref / 1e6)} kNm. Sagging drawn below the member.</text>`);
      }
    }
    s += lines.join('');
    // purlins
    if ((mode === 'geom' || opts.purlins) && T) T.pur.list.forEach(p => { s += `<line x1="${X(p.x)}" y1="${Y(p.y) - 9}" x2="${X(p.x)}" y2="${Y(p.y) - 2}" stroke="#9a5b3f" stroke-width="1.4"><title>Purlin ${p.k} at X = ${f0(p.x)}</title></line>`; });
    // supports
    nodes.forEach(n => { if (!n.sup || n.sup === 'hx') return; const x = X(n.x), y = Y(n.y); s += n.sup === 'fixed' ? `<rect x="${x - 7}" y="${y}" width="14" height="5" fill="#333"/>` : `<path d="M${x},${y} l-7,11 h14 z" fill="${n.sup === 'roller' ? '#fff' : '#333'}" stroke="#333"/>${n.sup === 'roller' ? `<line x1="${x - 8}" x2="${x + 8}" y1="${y + 14}" y2="${y + 14}" stroke="#333"/>` : ''}`; });
    // nodes
    if (ui.nodeLabels || opts.nodeLabels) nodes.forEach(n => { s += `<circle cx="${X(n.x)}" cy="${Y(n.y)}" r="1.8" fill="#333"/><text x="${X(n.x) + 3}" y="${Y(n.y) - 4}" class="nlbl ${ui.search && match(n.id) ? 'hit' : ''}">${esc(n.id)}</text>`; });
    return s + '</svg>';
  }
  function worstSLS(SC, c) { const id = c && c.defl.tot.combo; const i = SC.combos.findIndex(k => k.id === id); return i >= 0 ? i : SC.combos.findIndex(k => k.type === 'SLS'); }
  const diagWrap = (mode, opts) => `<div class="diagram">${diagram(mode, Object.assign({ zoom: ui.zoom }, opts || {}))}</div>`;
  const diagTools = () => `<span class="hint">Zoom</span><div class="seg">${[1, 2, 4].map(z => `<button class="${ui.zoom === z ? 'on' : ''}" data-act="zoom" data-z="${z}">${z}×</button>`).join('')}</div>
    <label class="hint"><input type="checkbox" data-ui="nodeLabels" ${ui.nodeLabels ? 'checked' : ''}> node labels</label>
    <label class="hint"><input type="checkbox" data-ui="memLabels" ${ui.memLabels ? 'checked' : ''}> member labels</label>`;

  // ---------- Geometry ----------
  function vGeometry() {
    const s = P.settings;
    const supOpts = (v) => [['', '-'], ['pin', 'Pin'], ['roller', 'Roller (free horizontally)'], ['fixed', 'Fixed']].map(([a, b]) => `<option value="${a}" ${v === a ? 'selected' : ''}>${b}</option>`).join('');
    const nodeRows = P.nodes.map((n, i) => `<tr data-q="${esc(n.id)}"><td><input data-node="${i}" data-f="id" value="${esc(n.id)}"></td><td><input class="inp" type="number" step="any" data-node="${i}" data-f="x" data-num="1" value="${esc(n.x)}"></td><td><input class="inp" type="number" step="any" data-node="${i}" data-f="y" data-num="1" value="${esc(n.y)}"></td>
      <td><select data-node="${i}" data-f="sup">${supOpts(n.sup || '')}</select></td><td><input data-node="${i}" data-f="desc" value="${esc(n.desc || '')}"></td><td><button class="small danger" data-act="delNode" data-i="${i}">✕</button></td></tr>`).join('');
    const endOpts = (v) => [['auto', 'Auto'], ['pinned', 'Pinned'], ['fixed', 'Fixed']].map(([a, b]) => `<option value="${a}" ${(v || 'auto') === a ? 'selected' : ''}>${b}</option>`).join('');
    const connOpts = (v) => [['', 'Default'], ['welded', 'Welded'], ['1 bolt', '1 bolt'], ['2 bolts', '2 bolts'], ['3+ bolts', '3+ bolts']].map(([a, b]) => `<option value="${a}" ${(v || '') === a ? 'selected' : ''}>${b}</option>`).join('');
    const T = OUT && OUT.R && OUT.R.topo;
    const memRows = P.members.map((m, i) => {
      const mo = T && T.mems.find(x => x.m === m || x.m.id === m.id);
      const geo = mo ? TR.memberGeometry(P, mo) : null;
      return `<tr data-q="${esc(m.id)} ${esc(m.i)} ${esc(m.j)}"><td><a class="ref" data-act="memDetail" data-id="${esc(m.id)}">${esc(m.id)}</a></td><td><input data-mem="${i}" data-f="i" value="${esc(m.i)}" style="width:52px"></td><td><input data-mem="${i}" data-f="j" value="${esc(m.j)}" style="width:52px"></td>
      <td><input data-mem="${i}" data-f="grp" value="${esc(m.grp)}" list="grpList"></td><td class="num dim">${mo ? f0(mo.L) : ''}</td>
      <td><input class="inp" data-mem="${i}" data-f="sec" value="${esc(m.sec)}" list="secList" style="width:90px"></td>
      <td><input data-mem="${i}" data-f="sec2" value="${esc(m.sec2 || '')}" list="secList" style="width:60px" title="Second section after a splice"></td><td><input type="number" step="any" data-mem="${i}" data-f="spliceX" data-num="1" value="${esc(m.spliceX ?? '')}" style="width:70px" title="Splice position X (mm)"></td>
      <td><input data-mem="${i}" data-f="secS" value="${esc(m.secS || '')}" list="secList" style="width:80px" title="Strengthened section"></td>
      <td><select data-mem="${i}" data-f="ends">${endOpts(m.ends)}</select></td>
      <td><input type="number" step="any" data-mem="${i}" data-f="Lin" data-num="1" value="${esc(m.Lin ?? '')}" placeholder="${geo ? f0(geo.Lin) : ''}" style="width:62px"></td><td><input type="number" step="any" data-mem="${i}" data-f="Lout" data-num="1" value="${esc(m.Lout ?? '')}" placeholder="${geo ? f0(geo.Lout) : ''}" style="width:62px"></td>
      <td><select data-mem="${i}" data-f="conn">${connOpts(m.conn)}</select></td><td><input type="number" data-mem="${i}" data-f="holes" data-num="1" value="${esc(m.holes ?? '')}" style="width:40px"></td><td><input type="number" step="any" data-mem="${i}" data-f="loss" data-num="1" value="${esc(m.loss ?? '')}" style="width:44px"></td>
      <td><input data-mem="${i}" data-f="note" value="${esc(m.note || '')}"></td><td><button class="small danger" data-act="delMem" data-i="${i}">✕</button></td></tr>`;
    }).join('');
    const grps = Array.from(new Set(['Top chord', 'Bottom chord', 'Diagonal', 'Vertical', 'End diagonal', 'K diagonal', 'Column'].concat(P.members.map(m => m.grp)))).filter(Boolean);
    return `<h2>Geometry</h2>
      <div class="toolrow"><button data-act="importCsv">Import nodes / members CSV</button><span class="hint">Columns: Node, X (mm), Y (mm), Description and Member, Node i, Node j, Length, Section ref, Group, Note. Pick both files together.</span><span class="spacer"></span>${diagTools()}</div>
      ${diagWrap('geom')}
      <div class="legend" style="margin:6px 0 12px"><span><i style="background:#1d4f7a"></i>chords</span><span><i style="background:#555"></i>webs</span><span><i style="background:#2a7ab8"></i>strengthened</span><span><i style="background:#999"></i>columns</span><span><i style="background:#9a5b3f;width:3px;height:9px"></i>purlins</span></div>
      <div class="grid2">
        <div class="card"><h3 style="margin-top:0">Support model (brief 5.1)</h3><div class="form">
          ${setSel('support', 'Model', [['truss', '(a) Pin and roller at the supports'], ['frame', '(b) Frame with columns']])}
          ${s.support === 'frame' ? setSel('base', 'Column bases', [['pinned', 'Pinned'], ['fixed', 'Fixed']]) + setNum('baseY', 'Base level Y', 'mm', 90) + setSel('colRestraint', 'Lateral restraint at the wall', [['none', 'None'], ['eaves', 'At the support node (bottom chord level)']]) : ''}
          ${setSel('webEnds', 'Web member ends', [['pinned', 'Pinned (default)'], ['fixed', 'Fixed, for comparison']])}
        </div><p class="hint">Chords are continuous through the nodes. In model (a) the column stubs between the chords (group "Column") are kept as pinned end posts, because without them the reaction reaches the truss only through bending of the end bottom chord panel. Model (b) adds columns from each support down to the base level using the column section.</p></div>
        <div class="card"><h3 style="margin-top:0">Restraint and effective lengths (brief 5.2)</h3><div class="form">
          ${setNum('topLout', 'Top chord out-of-plane restraint', 'mm', 90, 'purlin spacing only if the purlins tie into bracing')}
          ${setNum('botLout', 'Bottom chord out-of-plane restraint', 'mm', 90, '0 = restrained at every node (assumption, confirm)')}
          ${setNum('kIn', 'Chord in-plane factor', '× L', 60)}${setNum('kOut', 'Chord out-of-plane factor', '× L', 60)}${setNum('kWeb', 'Web factor', '× L', 60, 'single angles also use Annex BB.1.2')}
          ${setSel('defaultConn', 'Web end connections (default)', [['welded', 'Welded'], ['2 bolts', '2 bolts'], ['3+ bolts', '3+ bolts'], ['1 bolt', '1 bolt']])}
          ${setNum('d0', 'Hole diameter d0', 'mm', 60)}
        </div><p class="hint">Per-member Lin / Lout override these (blank = default, shown in grey).</p></div>
      </div>
      <div class="card"><div class="row"><h3 style="margin:0">Members (${P.members.length})</h3><span class="spacer"></span><button class="small" data-act="addMem">+ Member</button></div>
        <div class="scroll" style="max-height:480px;margin-top:6px"><table class="t compact"><thead><tr><th>Member</th><th>Node i</th><th>Node j</th><th>Group</th><th>L mm</th><th>Section</th><th>After splice</th><th>Splice X</th><th>Strengthened</th><th>Ends</th><th>Lin mm</th><th>Lout mm</th><th>Connection</th><th>Holes</th><th>Loss %</th><th>Note</th><th></th></tr></thead><tbody>${memRows}</tbody></table></div>
        <datalist id="grpList">${grps.map(g => `<option value="${esc(g)}">`).join('')}</datalist>${secDatalist()}</div>
      <div class="card"><div class="row"><h3 style="margin:0">Nodes (${P.nodes.length})</h3><span class="spacer"></span><button class="small" data-act="addNode">+ Node</button></div>
        <div class="scroll" style="max-height:420px;margin-top:6px"><table class="t compact"><thead><tr><th>Node</th><th>X mm</th><th>Y mm</th><th>Support</th><th>Description</th><th></th></tr></thead><tbody>${nodeRows}</tbody></table></div></div>`;
  }
  function secDatalist() { return `<datalist id="secList">${P.sections.map(s => `<option value="${esc(s.ref)}">${esc(s.des)}</option>`).join('')}</datalist>`; }

  // ---------- Sections ----------
  function vSections() {
    const rows = P.sections.map((x, i) => {
      const s = x.des ? TR.section(x.des, {}) : { err: 'No designation' };
      let props = '', sk = '';
      if (!s.err) {
        const info = TR.secInfo(P, s, 0), g = s.g;
        sk = TR.sectionSVG(s, 110, info.pureC.removes);
        props = `<div class="kv"><span>A</span><b>${f0(g.A)} mm² · ${f1(g.mass)} kg/m</b><span>Iy (in plane)</span><b>${f0(g.Iy / 1e4)} cm⁴ · iy ${f1(g.iy)} mm</b><span>Iz (out of plane)</span><b>${f0(g.Iz / 1e4)} cm⁴ · iz ${f1(g.iz)} mm</b>${s.single ? `<span>iv</span><b>${f1(g.iv)} mm</b>` : ''}
          <span>Wel top / bottom</span><b>${f0(g.Wtop / 1e3)} / ${f0(g.Wbot / 1e3)} cm³</b><span>Centroid</span><b>${f1(g.ytop)} mm below top</b>
          <span>Class, compression</span><b>${info.pureC.cls}${info.pureC.cls === 4 ? ` · Aeff ${f0(info.Aeff)} mm² (${f0(100 * info.Aeff / g.A)}%) · eN ${f1(info.eN)} mm` : ''}${info.pureC.internal4 ? ' · internal element Class 4 (not reduced)' : ''}</b>
          <span>It · Iw</span><b>${f1(info.It / 1e4)} cm⁴ · ${f1(info.Iw / 1e12)} dm⁶</b></div>`;
      }
      return `<tr><td><input data-sec="${i}" data-f="ref" value="${esc(x.ref)}" style="width:80px"></td><td><input class="inp" data-sec="${i}" data-f="des" value="${esc(x.des)}" list="libList" style="width:250px">${s.err ? `<div class="sev error" style="margin-top:3px">${esc(s.err)}</div>` : ''}</td>
        <td>${sk}</td><td>${props}</td><td><input data-sec="${i}" data-f="note" value="${esc(x.note || '')}"></td><td><button class="small danger" data-act="delSec" data-i="${i}">✕</button></td></tr>`;
    }).join('');
    const b = P.settings.bolt;
    return `<h2>Sections</h2>
      <p class="hint">Map each section reference from the drawing schedule to a designation. Properties are calculated from the nominal dimensions (BS 4-1, EN 10056-1). Formats: <code>TEE 191x229x37</code> (cut from UB, flange up on top chords and down on bottom chords), <code>RSA 90x90x7</code>, <code>2RSA 60x60x6 g10</code> (back to back, 10 mm gap), <code>UB 533x210x82</code>, <code>TEE+2RSA 191x229x37 + 90x90x7 tp0</code> (tee with 2 angles bolted to the stem at the tip, packer tp mm; the angles take the new steel grade). "2No. SB08" in the members list becomes two of SB08 back to back. Existing steel is brown, new steel blue, and the dark band is the part of a Class 4 section that is ineffective in pure compression.</p>
      <div class="card"><table class="t"><thead><tr><th>Ref</th><th>Designation</th><th>Sketch</th><th>Properties</th><th>Note</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <button class="small" data-act="addSec" style="margin-top:6px">+ Section</button>
      <datalist id="libList">${TR.libraryList().map(d => `<option value="${d}">`).join('')}</datalist></div>
      <div class="card"><h3 style="margin-top:0">Strengthening bolts (Detail 1, EN 1993-1-8)</h3><div class="form">
        ${setNum('bolt.d', 'Bolt diameter', 'mm', 60)}${setSel('bolt.grade', 'Grade', [['8.8', '8.8'], ['10.9', '10.9'], ['4.6', '4.6']])}${setNum('bolt.d0', 'Hole diameter', 'mm', 60)}
        ${setNum('bolt.p1', 'Pitch p1', 'mm', 60, 'Detail 1 shows 300')}${setNum('bolt.e1', 'End distance e1', 'mm', 60)}${setNum('bolt.tp', 'Packer thickness', 'mm', 60, 'βp applies above d/3')}${setNum('bolt.shearPlanes', 'Shear planes per bolt', '', 60, '2 = one bolt through both angles and the stem')}
      </div><p class="hint">Shear flow q = V·Q/I from the State 2 shear (or the total when not staged), bolt shear and bearing (Table 3.4), maximum pitch min(14t, 200) for compression (Table 3.3) with local buckling of the angles over 0.6·p1, and the 15·i_min limit for a built-up member (EN 1993-1-1 6.4.4).</p></div>`;
  }

  // ---------- Loads ----------
  function vLoads() {
    const L = P.loads, R = OUT && OUT.R;
    const caseSel = (tbl, i, v, list) => `<select data-load="${tbl}" data-i="${i}" data-f="case">${(list || CASE_OPTS).map(c => `<option value="${c}" ${v === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
    const st1 = (tbl, i, r) => `<input type="checkbox" data-load="${tbl}" data-i="${i}" data-f="stage1" ${r.stage1 ? 'checked' : ''} ${/^G/.test(r.case) ? '' : 'disabled'} title="Present before strengthening (State 1)">`;
    const del = (tbl, i) => `<button class="small danger" data-act="delLoad" data-t="${tbl}" data-i="${i}">✕</button>`;
    const n = (tbl, i, f, v, w) => `<input class="inp" type="number" step="any" data-load="${tbl}" data-i="${i}" data-f="${f}" data-num="1" value="${esc(v ?? '')}" style="width:${w || 70}px">`;
    const t = (tbl, i, f, v) => `<input data-load="${tbl}" data-i="${i}" data-f="${f}" value="${esc(v ?? '')}">`;
    const sel = (tbl, i, f, v, opts) => `<select data-load="${tbl}" data-i="${i}" data-f="${f}">${opts.map(([a, b]) => `<option value="${a}" ${v === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
    const sp = (+P.settings.spacing || 0) / 1000;
    const top = L.top.map((r, i) => `<tr><td>${t('top', i, 'desc', r.desc)}</td><td>${caseSel('top', i, r.case)}</td><td>${n('top', i, 'w', r.w)}</td><td class="num dim">${f2((+r.w || 0) * sp)}</td><td>${sel('top', i, 'basis', r.basis || 'plan', [['plan', 'On plan, vertical'], ['slope', 'On slope, vertical'], ['normal', 'Normal to roof (wind)']])}</td><td>${sel('top', i, 'side', r.side || 'both', [['both', 'Both slopes'], ['left', 'Left slope'], ['right', 'Right slope']])}</td><td style="text-align:center">${st1('top', i, r)}</td><td>${del('top', i)}</td></tr>`).join('');
    const bot = L.bot.map((r, i) => `<tr><td>${t('bot', i, 'desc', r.desc)}</td><td>${caseSel('bot', i, r.case)}</td><td>${n('bot', i, 'w', r.w)}</td><td>${sel('bot', i, 'unit', r.unit || 'kN/m2', [['kN/m2', 'kN/m² × spacing'], ['kN/m', 'kN/m']])}</td><td class="num dim">${f2(r.unit === 'kN/m' ? +r.w : (+r.w || 0) * sp)}</td><td>${n('bot', i, 'x1', r.x1, 80)}</td><td>${n('bot', i, 'x2', r.x2, 80)}</td><td style="text-align:center">${st1('bot', i, r)}</td><td>${del('bot', i)}</td></tr>`).join('');
    const pts = L.points.map((r, i) => `<tr><td>${t('points', i, 'desc', r.desc)}</td><td>${caseSel('points', i, r.case)}</td><td>${n('points', i, 'P', r.P)}</td><td>${n('points', i, 'x', r.x, 80)}</td><td>${sel('points', i, 'chord', r.chord || 'bot', [['bot', 'Bottom chord'], ['top', 'Top chord']])}</td><td style="text-align:center">${st1('points', i, r)}</td><td>${del('points', i)}</td></tr>`).join('');
    const nod = L.nodal.map((r, i) => `<tr><td>${t('nodal', i, 'node', r.node)}</td><td>${caseSel('nodal', i, r.case)}</td><td>${n('nodal', i, 'Fy', r.Fy)}</td><td>${n('nodal', i, 'Fx', r.Fx)}</td><td>${t('nodal', i, 'desc', r.desc)}</td><td style="text-align:center">${st1('nodal', i, r)}</td><td>${del('nodal', i)}</td></tr>`).join('');
    // totals
    let totals = '';
    if (R && R.caseE) totals = `<table class="t compact" style="width:auto"><tr><th>Case</th><th>Description</th><th>Total vertical load (kN)</th><th>Reactions (kN)</th></tr>${TR.CASES.map(c => { const r = R.caseE[c]; if (!r) return ''; return `<tr><td><b>${c}</b></td><td>${esc(TR.CASE_INFO[c])}${c === 'G1' ? ', incl. self-weight' : c === 'G2' && R.secS ? ', incl. added steel' : ''}</td><td class="num">${f1(-r.Fsum.fy / 1000)}</td><td>${r.reac.map(x => `${esc(x.id)} ${f1(x.fy / 1000)}`).join(' · ')}</td></tr>`; }).join('')}</table>`;
    const pu = R && R.topo ? R.topo.pur : null;
    const combos = R && R.scen && R.scen[scen()] ? R.scen[scen()].combos : [];
    const cc = P.combos.custom.map((c, i) => `<tr><td><input data-cc="${i}" data-f="name" value="${esc(c.name)}"></td><td><select data-cc="${i}" data-f="type"><option ${c.type === 'ULS' ? 'selected' : ''}>ULS</option><option ${c.type === 'SLS' ? 'selected' : ''}>SLS</option></select></td>
      ${['G', 'Gt', 'Qa', 'Qr', 'S', 'W'].map(k => `<td><input type="number" step="any" data-cc="${i}" data-f="f.${k}" data-num="1" value="${esc((c.f || {})[k] ?? '')}" style="width:52px"></td>`).join('')}
      <td><select data-cc="${i}" data-f="code">${[['', 'EN 1993'], ['BS5950', 'BS 5950'], ['BS449', 'BS 449']].map(([a, b]) => `<option value="${a}" ${(c.code || '') === a ? 'selected' : ''}>${b}</option>`).join('')}</select></td><td><select data-cc="${i}" data-f="scenario">${[['all', 'All']].concat(Object.keys(TR.SCENARIOS).map(k => [k, k])).map(([a, b]) => `<option value="${a}" ${(c.scenario || 'all') === a ? 'selected' : ''}>${b}</option>`).join('')}</select></td><td><button class="small danger" data-act="delCC" data-i="${i}">✕</button></td></tr>`).join('');
    return `<h2>Loads</h2>
      <p class="hint">Characteristic values. Line load = area load × truss spacing. Self-weight of the truss is added to G automatically (existing steel in State 1, added steel after strengthening). Cases: G permanent, Gt temporary works (State 1 only), Qa access, Qr roof imposed (never with snow or wind), S snow, W wind. Tick <b>State 1</b> for permanent loads already on the truss before it is strengthened.</p>
      <div class="grid2"><div class="card"><h3 style="margin-top:0">Truss and purlins</h3><div class="form">${setNum('spacing', 'Truss spacing', 'mm', 90, 'use 3000 + gable wall for GL A')}
        ${setNum('purlin.first', 'First purlin from each eaves', 'mm on slope', 80)}${setNum('purlin.spacing', 'Purlin spacing', 'mm on slope', 80)}${setNum('purlin.perSide', 'Purlins each slope', '', 60)}
        ${setSel('purlin.ridge', 'Ridge purlin at the apex', [['true', 'Yes'], ['', 'No']])}
        <label>Or purlin X positions</label><div><input data-set="purlin.custom" value="${esc(P.settings.purlin.custom || '')}" style="width:100%" placeholder="comma separated X (mm); overrides the spacing"></div></div>
        <div class="row" style="margin-top:6px"><button class="small" data-act="purlinsAtNodes">Purlins at top chord nodes (comparison)</button><button class="small" data-act="purlinsReset">Reset to 1,675 spacing</button></div>
        ${pu ? `<p class="hint">${pu.list.length} purlins. Roof loads go in as point loads at each purlin (P = w × spacing × tributary length), so bending of the top chord between nodes is captured. First purlins at X = ${pu.list.slice(0, 4).map(p => f0(p.x)).join(', ')}… mm.</p>` : ''}</div>
        <div class="card"><h3 style="margin-top:0">Load totals by case</h3>${totals}</div></div>
      <div class="card"><h3 style="margin-top:0">Top chord (roof) area loads, via purlins</h3><table class="t compact"><thead><tr><th>Description</th><th>Case</th><th>kN/m²</th><th>kN/m</th><th>Basis</th><th>Applies to</th><th>State 1</th><th></th></tr></thead><tbody>${top}</tbody></table><button class="small" data-act="addLoad" data-t="top" style="margin-top:6px">+ Roof load</button>
        <span class="hint">Wind: net pressure normal to the roof, + towards the roof, − suction (uplift).</span></div>
      <div class="card"><h3 style="margin-top:0">Bottom chord (ceiling level) line loads</h3><table class="t compact"><thead><tr><th>Description</th><th>Case</th><th>Value</th><th>Unit</th><th>kN/m</th><th>From X mm</th><th>To X mm</th><th>State 1</th><th></th></tr></thead><tbody>${bot}</tbody></table><button class="small" data-act="addLoad" data-t="bot" style="margin-top:6px">+ Ceiling load</button>
        <span class="hint">Leave From / To blank for the full length. Use a part length for a walkway or AHU line load.</span></div>
      <div class="card"><h3 style="margin-top:0">Point loads on a chord (services crossing the truss)</h3><table class="t compact"><thead><tr><th>Description</th><th>Case</th><th>P kN (down)</th><th>X mm</th><th>Chord</th><th>State 1</th><th></th></tr></thead><tbody>${pts}</tbody></table>
        <div class="row" style="margin-top:6px"><button class="small" data-act="addLoad" data-t="points">+ Point load</button><span class="hint">Brief 2.2: duct 1.3–1.4 m radius 9.0 kN; duct 0.5 m 6.0 kN; sprinkler mains 40/100/150/200 mm 0.36 / 1.4 / 2.3 / 4.0 kN (G, at 6.0 m).</span></div></div>
      <div class="card"><h3 style="margin-top:0">Node loads</h3><table class="t compact"><thead><tr><th>Node</th><th>Case</th><th>Fy kN (down)</th><th>Fx kN (right)</th><th>Description</th><th>State 1</th><th></th></tr></thead><tbody>${nod}</tbody></table>
        <div class="row" style="margin-top:6px"><button class="small" data-act="addLoad" data-t="nodal">+ Node load</button><button class="small" data-act="importNodeLoads">Import node loads CSV</button><span class="hint">Columns: Node, Case, Fy (down), Fx, Description. Map the LOADING.xlsx node numbers to this truss numbering first.</span></div></div>
      <div class="card"><h3 style="margin-top:0">Combinations, ${esc(codeName())}, ${esc(TR.SCENARIOS[scen()] || '')} (${combos.length})</h3>${scenarioPicker()}
        <div class="scroll" style="max-height:300px;margin-top:8px"><table class="t compact"><thead><tr><th>Id</th><th>Type</th><th>Expression</th><th>Combination</th></tr></thead><tbody>${combos.map(c => `<tr><td>${c.id}</td><td>${c.type}</td><td>${esc(c.eq)}</td><td>${esc(c.name)}</td></tr>`).join('')}</tbody></table></div>
        <h3>Custom combinations</h3><table class="t compact" style="width:auto"><thead><tr><th>Name</th><th>Type</th><th>G</th><th>Gt</th><th>Qa</th><th>Qr</th><th>S</th><th>W</th><th>Code</th><th>Scenario</th><th></th></tr></thead><tbody>${cc}</tbody></table><p class="hint">A custom combination applies to the code it names. BS 449 combinations that include wind get the 25% stress increase.</p><button class="small" data-act="addCC" style="margin-top:6px">+ Combination</button></div>`;
  }

  // ---------- Results ----------
  function vResults() {
    const R = OUT && OUT.R, c = C();
    if (!R || !R.scen || !c) return `<h2>Results</h2>${warnList()}`;
    const SC = R.scen[scen()];
    const comboOpts = `<option value="env" ${ui.combo === 'env' ? 'selected' : ''}>ULS envelope</option>` + SC.combos.map(k => `<option value="${k.id}" ${ui.combo === k.id ? 'selected' : ''}>${k.id} ${k.type}: ${esc(k.name)}</option>`).join('');
    const views = [['N', 'Axial force'], ['M', 'Bending moment'], ['defl', 'Deflected shape'], ['util', 'Utilisation']];
    const comboIdx = ui.combo === 'env' ? -1 : SC.combos.findIndex(k => k.id === ui.combo);
    const rows = c.members.map(r => {
      let Nmin = r.env.Nmin, Nmax = r.env.Nmax, Mp = r.env.Mpos, Mn = r.env.Mneg, V = r.env.V;
      if (comboIdx >= 0) { const mo = R.topo.mems.find(x => x.m.id === r.id); const res = SC.res[comboIdx].total; Nmin = 1e15; Nmax = -1e15; Mp = 0; Mn = 0; V = 0; mo.els.forEach(ei => { const e = R.topo.els[ei]; TR.elStations(e, res.ef[ei], res.q[ei]).forEach(x => { const f = TR.elForces(e, res.ef[ei], res.q[ei], x); Nmin = Math.min(Nmin, f.N); Nmax = Math.max(Nmax, f.N); Mp = Math.max(Mp, f.M); Mn = Math.min(Mn, f.M); V = Math.max(V, Math.abs(f.V)); }); }); }
      return `<tr data-q="${esc(r.id)}"><td><a class="ref" data-act="memDetail" data-id="${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.grp)}</td><td>${esc(r.des)}</td><td class="num">${kN(Nmax)}</td><td class="num">${kN(Nmin)}</td><td class="num">${kNm(Mp)}</td><td class="num">${kNm(Mn)}</td><td class="num">${kN(V)}</td><td>${U(r.util)}</td></tr>`;
    }).join('');
    const reac = c.reac.map(r => `<tr><td>${esc(r.id)}</td><td class="num">${kN(r.uls.fyMax)}</td><td>${r.uls.cMax}</td><td class="num">${kN(r.uls.fyMin)}</td><td>${r.uls.cMin}</td><td class="num">${kN(r.uls.fxMax)} / ${kN(r.uls.fxMin)}</td><td class="num">${kN(r.sls.fyMax)}</td><td class="num">${kN(r.sls.fyMin)}</td></tr>`).join('');
    const cr = TR.caseReactions(R, 'E'), nodesR = Array.from(new Set(cr.map(x => x.node)));
    const caseTbl = `<table class="t compact" style="width:auto"><tr><th>Support</th>${TR.CASES.filter(k => cr.some(x => x.case === k)).map(k => `<th>${k}</th>`).join('')}</tr>${nodesR.map(n => `<tr><td>${esc(n)}</td>${TR.CASES.filter(k => cr.some(x => x.case === k)).map(k => { const x = cr.find(y => y.node === n && y.case === k); return `<td class="num">${x ? f1(x.fy) : ''}</td>`; }).join('')}</tr>`).join('')}</table>`;
    const d = c.defl;
    return `<h2>Results</h2>
      <div class="toolrow">${scenarioPicker()}<select data-ui="combo" style="max-width:420px">${comboOpts}</select><div class="seg">${views.map(([k, l]) => `<button class="${ui.view === k ? 'on' : ''}" data-act="view" data-v="${k}">${l}</button>`).join('')}</div>
        <label class="hint"><input type="checkbox" data-ui="values" ${ui.values ? 'checked' : ''}> values</label><span class="spacer"></span>${diagTools()}</div>
      ${diagWrap(ui.view)}
      <div class="legend" style="margin:6px 0 12px">${ui.view === 'N' ? '<span><i style="background:#1c62b0"></i>tension</span><span><i style="background:#c0392b"></i>compression</span><span>line width ∝ force</span>' : ui.view === 'util' ? '<span><i style="background:#27ae60"></i>&lt; 0.6</span><span><i style="background:#2e86c1"></i>0.6–0.9</span><span><i style="background:#d68910"></i>0.9–1.0</span><span><i style="background:#c0392b"></i>&gt; 1.0</span>' : ''}<span>Click a member for its full check.</span></div>
      <div class="stat">
        <div class="card"><small>Max utilisation</small><b>${U(c.maxU)}</b><small>${esc(TR.SCENARIOS[scen()])}</small></div>
        <div class="card"><small>Deflection, total SLS</small><b>${f0(Math.abs(d.tot.v))} mm</b><small>limit ${f0(d.limTot)} (span/${P.settings.deflTot}) at ${esc(d.tot.node || '')} ${U(d.uTot)}</small></div>
        <div class="card"><small>Deflection, variable</small><b>${f0(Math.abs(d.varr.v))} mm</b><small>limit ${f0(d.limVar)} (span/${P.settings.deflVar}) ${U(d.uVar)}</small></div>
        <div class="card"><small>Spread at the roller</small><b>${f1(d.spread.v)} mm</b><small>SLS, ${esc(d.spread.combo || '')}</small></div>
        <div class="card"><small>Analysis</small><b>${R.topo.nodes.length} nodes</b><small>${R.topo.els.length} elements · ${SC.combos.length} combinations · ${R.ms} ms</small></div></div>
      <div class="card"><h3 style="margin-top:0">Member forces ${comboIdx >= 0 ? esc(SC.combos[comboIdx].id) : '(ULS envelope)'}</h3><p class="hint">N tension +; M sagging + (tension at the underside), kNm; values in kN.</p>
        <div class="scroll" style="max-height:460px"><table class="t compact"><thead><tr><th>Member</th><th>Group</th><th>Section</th><th>N max</th><th>N min</th><th>M +</th><th>M −</th><th>|V| max</th><th>Util</th></tr></thead><tbody>${rows}</tbody></table></div></div>
      <div class="grid2"><div class="card"><h3 style="margin-top:0">Reactions envelope (kN, up +)</h3><table class="t compact"><tr><th>Support</th><th>ULS max</th><th></th><th>ULS min</th><th></th><th>H max / min</th><th>SLS max</th><th>SLS min</th></tr>${reac}</table></div>
        <div class="card"><h3 style="margin-top:0">Characteristic reactions by case (kN, up +)</h3>${caseTbl}<div class="row" style="margin-top:8px"><button class="small" data-act="reacCsv">Download for Asc-LTD (CSV)</button><span class="hint">Same layout as the Tekla reactions sample (Support, Floor, Load case, Fz).</span></div></div></div>
      ${warnList()}`;
  }

  // ---------- Checks ----------
  function vChecks() {
    const c = C();
    if (!c) return `<h2>Checks</h2>${warnList()}`;
    const cmp = Object.entries(OUT.C).map(([k, v]) => {
      const groups = {}; v.members.forEach(r => { const g = r.role; if (!groups[g] || r.util > groups[g].util) groups[g] = r; });
      return `<tr class="${k === scen() ? 'sel' : ''}"><td><a class="ref" data-act="scen" data-k="${k}">${esc(TR.SCENARIOS[k])}</a></td>${['top', 'bot', 'web', 'col'].map(g => `<td>${groups[g] ? `${U(groups[g].util)} <span class="hint">${esc(groups[g].id)}</span>` : ''}</td>`).join('')}<td class="num">${v.members.filter(r => r.util > 1).length}</td><td>${U(Math.max(v.defl.uTot, v.defl.uVar))}</td></tr>`;
    }).join('');
    const CM = OUT.compare || { codes: [], scen: {}, mem: {} }, ck3 = CM.codes;
    const GN = { top: 'Top chord', bot: 'Bottom chord', web: 'Webs', col: 'Columns' };
    const codeCmp = ck3.length > 1 ? Object.values(CM.scen).map(v => {
      const head = `<tr class="${v.sc === scen() ? 'sel' : ''}"><td rowspan="${Object.keys(v.grp).length + 2}"><a class="ref" data-act="scen" data-k="${v.sc}">${esc(TR.SCENARIOS[v.sc])}</a></td><td><b>Max</b></td>${ck3.map(k => `<td><b>${U(v.max[k])}</b></td>`).join('')}</tr>`;
      const g = ['top', 'bot', 'web', 'col'].filter(x => v.grp[x]).map(x => `<tr><td>${GN[x]}</td>${ck3.map(k => { const o = v.grp[x][k]; return `<td>${o ? `${U(o.u)} <span class="hint">${esc(o.id)} ${esc(TR.checkName(o.gov))}</span>` : ''}</td>`; }).join('')}</tr>`).join('');
      return head + g + `<tr><td>Deflection</td>${ck3.map(k => `<td>${U(v.defl[k])}</td>`).join('')}</tr>`;
    }).join('') : '';
    const memCmp = (CM.mem && CM.mem[scen()]) || {};
    const filt = ui.chkFilter;
    const list = c.members.filter(r => filt === 'all' || (filt === 'fail' && r.util > 1) || r.role === filt);
    const k = (r, key) => r.checks[key] ? U(r.checks[key].u) : '';
    const rows = list.map(r => `<tr data-q="${esc(r.id)}"><td><a class="ref" data-act="memDetail" data-id="${esc(r.id)}">${esc(r.id)}</a></td><td>${esc(r.grp)}</td><td>${esc(r.des)}${r.strengthened ? ' <span class="badge">strengthened</span>' : ''}</td><td class="num">${r.cls}</td><td class="num">${r.geo ? f0(r.geo.Lin) : ''}</td><td class="num">${r.geo ? f0(r.geo.Lout) : ''}</td><td class="num">${r.lam ? f0(r.lam) : ''}</td>
      <td>${k(r, 'cs')}</td><td>${k(r, 'ten')}</td><td>${k(r, 'comp')}</td><td>${k(r, 'ltb')}</td><td>${k(r, 'int')}</td><td>${k(r, 'shear')}</td><td><b>${U(r.util)}</b></td><td>${esc(TR.checkName(r.gov))}</td><td>${esc(r.govCombo)}</td>${ck3.length > 1 ? ck3.map(k => `<td class="${k === code() ? 'cur' : ''}">${memCmp[r.id] ? U(memCmp[r.id].u[k]) : ''}</td>`).join('') : ''}</tr>`).join('');
    const bolts = c.bolts.length ? `<div class="card"><h3 style="margin-top:0">Strengthened top chord: bolts and built-up member (Detail 1)</h3><div class="scroll" style="max-height:360px"><table class="t compact"><thead><tr><th>Member</th><th>|V| kN</th><th>Q cm³</th><th>I cm⁴</th><th>q N/mm</th><th>Pitch mm</th><th>Bolt force kN</th><th>Resistance kN</th><th>Bolt util</th><th>max pitch min(14t,200)</th><th>Angle local buckling (0.6p1)</th><th>15 i_min mm</th><th>Combo</th></tr></thead><tbody>
      ${c.bolts.map(b => `<tr><td><a class="ref" data-act="memDetail" data-id="${esc(b.mem)}">${esc(b.mem)}</a></td><td class="num">${kN(b.Vmax)}</td><td class="num">${f0(b.Q / 1e3)}</td><td class="num">${f0(b.I / 1e4)}</td><td class="num">${f1(b.q)}</td><td class="num">${f0(b.p1)}</td><td class="num">${kN(b.Fb)}</td><td class="num">${kN(b.FRd)}</td><td>${U(b.u)}</td><td>${b.pOk ? 'OK' : `<span class="sev warn">${f0(b.pmax)} exceeded</span>`}</td><td>${U(b.localU)}</td><td>${b.integral ? f0(b.i15) + ' OK' : `<span class="sev error">${f0(b.i15)} exceeded</span>`}</td><td>${b.combo}</td></tr>`).join('')}</tbody></table></div></div>` : '';
    return `<h2>Checks</h2>
      ${codeCmp ? `<div class="card"><h3 style="margin-top:0">Code comparison (max utilisation per group)</h3><p class="hint">Every run checks the truss to all three codes with each code's own load factors, strengths and buckling curves. BS 449 is permissible stress under working loads (stresses +25% with wind); utilisation is stress / permissible stress. Bolts and the built-up member are checked to EN 1993-1-8 in every case.</p><table class="t compact"><tr><th>Scenario</th><th>Group</th>${ck3.map(k => `<th>${esc(TR.CODES[k])}</th>`).join('')}</tr>${codeCmp}</table></div>` : ''}
      <div class="card"><h3 style="margin-top:0">Scenario comparison, ${esc(TR.CODE_SHORT[code()])} (max utilisation per group)</h3><table class="t compact"><tr><th>Scenario</th><th>Top chord</th><th>Bottom chord</th><th>Webs</th><th>Columns</th><th>Members over 1.0</th><th>Deflection</th></tr>${cmp}</table></div>
      <div class="toolrow">${scenarioPicker()}<span class="hint">Show</span><div class="seg">${[['all', 'All'], ['fail', 'Failing'], ['top', 'Top chord'], ['bot', 'Bottom chord'], ['web', 'Webs'], ['col', 'Columns']].map(([a, b]) => `<button class="${filt === a ? 'on' : ''}" data-act="chkFilter" data-k="${a}">${b}</button>`).join('')}</div></div>
      ${diagWrap('util')}
      <div class="card" style="margin-top:10px"><h3 style="margin-top:0">Member utilisation, ${esc(codeName())}, ${esc(TR.SCENARIOS[scen()])}</h3>
        <p class="hint">${code() === 'EC3' ? 'cs = cross-section N+M (elastic, Class 4 effective) · ten = tension incl. net section · comp = flexural / torsional-flexural buckling · ltb = lateral-torsional buckling · int = N+M buckling interaction · shear.' : code() === 'BS5950' ? 'cs = cross-section N+M (elastic, slender reduced to pyr, 3.6.5) · ten = tension 4.6 · comp = strut curves Annex C · ltb = 4.3.6 · int = 4.8.3.3.1 simplified · shear 4.2.3. Class column: 4 = slender.' : 'cs = combined stress at each section (cl 14b) · ten = cl 41 / 42 · comp = pc from Appendix B (Table 17) · ltb = pbc · int = fc/pc + fbc/pbc (cl 14a) · shear = average shear (cl 23). Working loads.'} Worst ULS combination of each. ${ck3.length > 1 ? 'The last columns give each code\'s utilisation for the same member.' : ''} Click a member for the full calculation.</p>
        <div class="scroll" style="max-height:520px"><table class="t compact"><thead><tr><th>Member</th><th>Group</th><th>Section</th><th>Class</th><th>Lin</th><th>Lout</th><th>λ</th><th>cs</th><th>ten</th><th>comp</th><th>ltb</th><th>int</th><th>shear</th><th>Util</th><th>Governing</th><th>Combo</th>${ck3.length > 1 ? ck3.map(k => `<th title="${esc(TR.CODES[k])}">${TR.CODE_SHORT[k]}</th>`).join('') : ''}</tr></thead><tbody>${rows}</tbody></table></div></div>
      ${bolts}${warnList()}`;
  }
  function warnList() {
    const a = (OUT && OUT.audit) || [];
    if (!a.length) return '<div class="card" id="warnings"><h3 style="margin-top:0">Checks and warnings</h3><p class="hint">No warnings.</p></div>';
    return `<div class="card" id="warnings"><h3 style="margin-top:0">Checks and warnings (${a.length})</h3><table class="t compact"><tr><th>Severity</th><th>Rule</th><th>Ref</th><th>Message</th></tr>${a.map(x => `<tr><td><span class="sev ${x.sev}">${x.sev}</span></td><td>${esc(x.id)}</td><td>${x.ref ? `<a class="ref" data-act="memDetail" data-id="${esc(x.ref)}">${esc(x.ref)}</a>` : ''}</td><td>${esc(x.msg)}</td></tr>`).join('')}</table></div>`;
  }

  // ---------- member detail ----------
  function memDetail(id) {
    const R = OUT && OUT.R, c = C();
    const m = P.members.find(x => x.id === id);
    if (!m) { const n = P.nodes.find(x => x.id === id); if (n) { ui.search = id; $('#search').value = id; applySearch(); toast(`Node ${esc(id)} at X ${f0(n.x)}, Y ${f0(n.y)}`); } return; }
    const i = P.members.indexOf(m);
    const r = c && c.members.find(x => x.id === id);
    const mo = R && R.topo && R.topo.mems.find(x => x.m.id === id);
    const useS = (scen() === 'staged' || scen() === 'strengthened') && m.secS;
    const ms = TR.memberSection(P, m, useS ? 'S' : 'E', mo ? (mo.ni.x + mo.nj.x) / 2 : undefined);
    let secHtml = '';
    if (ms && !ms.err) { const info = TR.secInfo(P, ms.s, (+m.loss || 0) / 100); const cs = r && r.checks.cs; let rem = info.pureC.removes; if (cs && !cs.staged) { rem = TR.stressCheck(P, info, cs.N, cs.M).removes; } secHtml = `<div class="row" style="align-items:flex-start;gap:16px">${TR.sectionSVG(ms.s, 150, rem)}<div class="kv"><span>Section</span><b>${esc(ms.des)}${ms.s.flip ? ' (flange down)' : ''}</b><span>A</span><b>${f0(info.g.A)} mm²${m.loss ? ` (after ${m.loss}% loss)` : ''}</b><span>Iy / Iz</span><b>${f0(info.g.Iy / 1e4)} / ${f0(info.g.Iz / 1e4)} cm⁴</b><span>Class (compression)</span><b>${info.pureC.cls}</b><span>Aeff</span><b>${f0(info.Aeff)} mm²</b><span>fy</span><b>${f0(info.fyMean)} N/mm² (area-weighted)</b></div></div><p class="hint">Dark band: ineffective part of the section for the governing cross-section check.</p>`; }
    else secHtml = `<p class="sev error">${esc(ms && ms.err)}</p>`;
    const ck = (key, title, body) => r && r.checks[key] ? `<h3>${title} ${U(r.checks[key].u)} <span class="hint">${esc(r.combo[key])} · ${esc({ EC3: 'EN 1993-1-1', BS5950: 'BS 5950-1', BS449: 'BS 449-2' }[code()])} ${esc(r.checks[key].ref || '')}</span></h3><div class="calc">${body(r.checks[key])}</div>` : '';
    const al = (v) => v.allow > 1 ? ' × 1.25 (wind)' : '';
    const body = !r ? '<p class="hint">No results.</p>' : code() === 'BS449' ? [
      ck('cs', 'Combined stress at a section', v => v.staged ? `Stage 1 (existing section): N1 = ${kN(v.N1)} kN, M1 = ${kNm(v.M1)} kNm\nStage 2 (strengthened): N2 = ${kN(v.N2)} kN, M2 = ${kNm(v.M2)} kNm\nσ summed at each fibre: max ${f0(v.smax)}, min ${f0(v.smin)} N/mm², worst in ${v.at}\nutilisation = |σ| / pbt = ${f2(v.u)}` : `N = ${kN(v.N)} kN, M = ${kNm(v.M)} kNm at ${f0(v.x)} mm (working loads)\nσ max = ${f0(v.smax)}, σ min = ${f0(v.smin)} N/mm²\nutilisation = |σ| / (pbt${al(v)}) = ${f2(v.u)}`),
      ck('ten', 'Axial tension', v => `Ft = ${kN(v.N)} kN · ${esc(v.note)}\nPt = ${kN(v.NtRd)} kN → ${f2(v.u)}`),
      ck('comp', 'Axial compression', v => `Fc = ${kN(-v.N)} kN · λ = ${f0(v.lam)} (${esc(v.lamNote)})\npc = ${f1(v.pc)} N/mm² (Appendix B, Ys and 1.7 factor of safety) → Pc = ${kN(v.Pc)} kN → ${f2(v.u)}`),
      ck('ltb', 'Compressive bending stress', v => `M = ${kNm(v.M)} kNm, Zc = ${f0(v.W / 1e3)} cm³, l/ry = ${f0(v.lam)}\npbc = ${f1(v.pbc)} N/mm² (strut reading of l/ry, capped at pbt) → ${f2(v.u)}`),
      ck('int', 'Combined compression and bending (cl 14a)', v => `fc = ${f1(v.fc)} N/mm², pc = ${f1(v.pc)} · fbc = ${f1(v.fbc)} N/mm², pbc = ${f1(v.pbc)}\nfc/pc + fbc/pbc = ${f2(v.u)}`),
      ck('shear', 'Average shear', v => `V = ${kN(v.V)} kN, capacity Av·pq = ${kN(v.Vpl)} kN → ${f2(v.u)}`),
    ].join('') : code() === 'BS5950' ? [
      ck('cs', 'Cross-section capacity', v => v.staged ? `Stage 1 (existing section): N1 = ${kN(v.N1)} kN, M1 = ${kNm(v.M1)} kNm\nStage 2 (strengthened): N2 = ${kN(v.N2)} kN, M2 = ${kNm(v.M2)} kNm\nσ summed at each fibre: max ${f0(v.smax)}, min ${f0(v.smin)} N/mm², worst in ${v.at}\nutilisation = |σ| / py = ${f2(v.u)}` : `F = ${kN(v.N)} kN, M = ${kNm(v.M)} kNm at ${f0(v.x)} mm\nσ max = ${f0(v.smax)}, σ min = ${f0(v.smin)} N/mm²${v.red < 1 ? `\nslender: compression limited to pyr = ${f2(v.red)} py` : ''}\nutilisation = ${f2(v.u)} (elastic, Mc = py·Z)`),
      ck('ten', 'Tension capacity', v => `Ft = ${kN(v.N)} kN · ${esc(v.note)}\nPt = ${kN(v.NtRd)} kN → ${f2(v.u)}`),
      ck('comp', 'Compression resistance', v => `Fc = ${kN(-v.N)} kN · λ = ${f0(v.lam)} (${esc(v.lamNote)})${v.slender ? `\nslender ${esc(v.slender)}: pyr = ${f0(v.pyr)} N/mm² (3.6.5)` : ''}\npc = ${f1(v.pc)} N/mm² → Pc = ${kN(v.Pc)} kN → ${f2(v.u)}`),
      ck('ltb', 'Lateral-torsional buckling', v => `M = ${kNm(v.M)} kNm, λLT = ${f0(v.lam)}\npb = ${f1(v.pb)} N/mm², Mb = pb·Z = ${kNm(v.Mb)} kNm → ${f2(v.u)}`),
      ck('int', 'Member buckling resistance (4.8.3.3.1)', v => `Fc = ${kN(-v.N)} kN, Mx = ${kNm(v.M)} kNm\nPc = ${kN(v.Pc)} kN, Mb = ${kNm(v.Mb)} kNm, m = 1.0\nmax(Fc/Pc + Mx/(py·Z), Fc/Pc + Mx/Mb) = ${f2(v.u)}`),
      ck('shear', 'Shear capacity', v => `Fv = ${kN(v.V)} kN, Pv = 0.6 py Av = ${kN(v.Vpl)} kN → ${f2(v.u)}`),
    ].join('') : [
      ck('cs', 'Cross-section, N + M', v => v.staged ? `Stage 1 (existing section): N1 = ${kN(v.N1)} kN, M1 = ${kNm(v.M1)} kNm\nStage 2 (strengthened): N2 = ${kN(v.N2)} kN, M2 = ${kNm(v.M2)} kNm\nσ summed at each fibre: max ${f0(v.smax)}, min ${f0(v.smin)} N/mm², worst in ${v.at}\nClass ${v.cls}\nutilisation = |σ| / (fy/γM0) = ${f2(v.u)}` : `N = ${kN(v.N)} kN, M = ${kNm(v.M)} kNm at ${f0(v.x)} mm from ${esc(m.i)}\nClass ${v.cls}${v.cls === 4 ? `, Aeff = ${f0(v.Aeff)} mm², shift eN = ${f1(v.eN)} mm` : ''}\nσ max = ${f0(v.smax)}, σ min = ${f0(v.smin)} N/mm²\nutilisation = |σ| / (fy/γM0) = ${f2(v.u)}`),
      ck('ten', 'Tension', v => `NEd = ${kN(v.N)} kN\nNpl,Rd = A fy / γM0 = ${kN(v.Npl)} kN${v.Nu ? `\nNu,Rd = ${kN(v.Nu)} kN  ${esc(v.note)}` : ''}\nNt,Rd = ${kN(v.NtRd)} kN → ${f2(v.u)}`),
      ck('comp', 'Compression buckling', v => `NEd = ${kN(-v.N)} kN · Lcr in plane ${f0(v.Lin)} mm, out of plane ${f0(v.Lout)} mm\nNRk = ${kN(v.NRk)} kN${v.class4 ? ` (Class 4, Aeff = ${f0(v.Aeff)} of ${f0(v.A)} mm²)` : ''}\nλ̄y = ${f2(v.lamy)} → χy = ${f2(v.chiy)} · λ̄z = ${f2(v.lamz)} → χz = ${f2(v.chiz)}${v.chiv !== null ? `\nλ̄v = ${f2(v.lamv)} → χv = ${f2(v.chiv)}` : ''}${v.chiTF !== null ? `\ntorsional-flexural λ̄TF = ${f2(v.lamTF)} → χTF = ${f2(v.chiTF)} (6.3.1.4)` : ''}${v.bb ? `\n${v.bb}` : ''}\nNb,Rd = χ NRk / γM1 = ${kN(v.NbRd)} kN (${v.gov}) → ${f2(v.u)}`),
      ck('ltb', 'Lateral-torsional buckling', v => `M = ${kNm(v.M)} kNm, ${v.side}\nL = ${f0(v.L)} mm, C1 = 1.0, Mcr = ${kNm(v.Mcr)} kNm\nW = ${f0(v.W / 1e3)} cm³, λ̄LT = ${f2(v.lam)}, χLT = ${f2(v.chi)} (6.3.2.2)\nMb,Rd = ${kNm(v.Mb)} kNm → ${f2(v.u)}`),
      ck('int', 'Member interaction N + M', v => `NEd = ${kN(-v.N)} kN, MEd = ${kNm(v.M)} kNm${v.dM ? `, ΔM = NEd·eN = ${kNm(v.dM)} kNm` : ''}\nkyy = ${f2(v.kyy)}, kzy = ${f2(v.kzy)}, χLT = ${f2(v.chiLT)}, MRk = ${kNm(v.MRk)} kNm (Cm = 1.0)\nEq 6.61 = ${f2(v.u61)} · Eq 6.62 = ${f2(v.u62)}`),
      ck('shear', 'Shear', v => `VEd = ${kN(v.V)} kN, Vpl,Rd = ${kN(v.Vpl)} kN → ${f2(v.u)}`),
    ].join('');
    const fld = (f, label, w, ph) => `<label>${label}</label><input data-mem="${i}" data-f="${f}" value="${esc(m[f] ?? '')}" ${w ? `style="width:${w}px"` : ''} placeholder="${esc(ph || '')}" ${['Lin', 'Lout', 'loss', 'holes', 'spliceX'].includes(f) ? 'type="number" step="any" data-num="1"' : ''}>`;
    const geo = mo ? TR.memberGeometry(P, mo) : null;
    const idx = c ? c.members.findIndex(x => x.id === id) : -1;
    const prev = idx > 0 ? c.members[idx - 1].id : '', next = c && idx < c.members.length - 1 ? c.members[idx + 1].id : '';
    // forces along the member for the governing combination
    let along = '';
    if (r && mo) {
      const SC = R.scen[scen()]; const ci = SC.combos.findIndex(k => k.id === r.govCombo);
      if (ci >= 0) { const res = SC.res[ci].total; along = `<h3>Forces along the member, ${esc(r.govCombo)}: ${esc(SC.combos[ci].name)}</h3><table class="t compact" style="width:auto"><tr><th>x mm</th><th>N kN</th><th>V kN</th><th>M kNm</th></tr>${mo.els.map(ei => { const e = R.topo.els[ei]; return TR.elStations(e, res.ef[ei], res.q[ei]).sort((a, b) => a - b).map(x => { const f = TR.elForces(e, res.ef[ei], res.q[ei], x); return `<tr><td class="num">${f0(e.x0 + x)}</td><td class="num">${kN(f.N)}</td><td class="num">${kN(f.V)}</td><td class="num">${kNm(f.M)}</td></tr>`; }).join(''); }).join('')}</table>`; }
    }
    $('#modalBody').innerHTML = `<div class="row"><h2 style="margin:0">${esc(id)}</h2><span class="hint">${esc(m.grp)} · ${esc(m.i)} → ${esc(m.j)} · L = ${mo ? f0(mo.L) : '?'} mm · ${esc(TR.SCENARIOS[scen()])}</span><span class="spacer"></span><button class="small" data-act="memDetail" data-id="${esc(prev)}" ${prev ? '' : 'disabled'}>◀</button><button class="small" data-act="memDetail" data-id="${esc(next)}" ${next ? '' : 'disabled'}>▶</button></div>
      ${r ? `<p>Utilisation <b>${U(r.util)}</b> · ${esc(TR.checkName(r.gov))} · ${esc(r.govCombo)} · ${esc(codeName())}${OUT.compare && OUT.compare.mem[scen()] && OUT.compare.mem[scen()][id] && OUT.compare.codes.length > 1 ? `<br><span class="hint">All codes:</span> ${OUT.compare.codes.map(k => `<a class="ref" data-act="codeMem" data-k="${k}" data-id="${esc(id)}">${TR.CODE_SHORT[k]}</a> ${U(OUT.compare.mem[scen()][id].u[k])}`).join(' · ')}` : ''}</p>` : ''}
      <div class="grid2"><div>${secHtml}</div><div class="form">${fld('sec', 'Section', 120)}${fld('secS', 'Strengthened section', 120)}${fld('Lin', 'Lcr in plane (mm)', 90, geo ? f0(geo.Lin) : '')}${fld('Lout', 'Lcr out of plane (mm)', 90, geo ? f0(geo.Lout) : '')}${fld('loss', 'Section loss (%)', 60)}${fld('holes', 'Bolt holes in section', 60)}${fld('note', 'Note')}</div></div>
      ${body}${along}`;
    $('#modal').hidden = false;
  }

  // ---------- Report ----------
  function vReport() {
    const o = ui.repOpts;
    const ck = (k, l) => `<label class="hint"><input type="checkbox" data-rep="${k}" ${o[k] ? 'checked' : ''}> ${l}</label>`;
    return `<h2>Report / PDF</h2><div class="toolrow">${scenarioPicker()}${ck('all', 'all scenarios in the summary')}${ck('geometry', 'geometry')}${ck('nodes', 'node table')}${ck('members', 'member table')}${ck('sections', 'sections')}${ck('loads', 'loads')}${ck('combos', 'combinations')}${ck('results', 'diagrams')}${ck('forces', 'force table')}${ck('checks', 'checks')}${ck('codes', 'code comparison')}
      <span class="spacer"></span><button class="primary" data-act="print">Print / save as PDF</button></div>
      <p class="hint">A4 landscape. In the print dialog choose "Save as PDF". Turn on background graphics for the coloured utilisation cells.</p>
      <div class="rep-preview">${reportHTML()}</div>`;
  }
  function reportHTML() {
    const o = ui.repOpts, c = C(), R = OUT && OUT.R, m = P.meta, s = P.settings;
    const tb = (title) => `<table class="tb"><tr><td class="firm" rowspan="2">Ascenditur</td><td><b>Job</b>${esc(m.job)}</td><td colspan="2"><b>Project</b>${esc(m.title)}</td><td><b>Calc by</b>${esc(m.by)}</td><td><b>Date</b>${esc(m.date)}</td></tr><tr><td><b>Section</b>${esc(title)}</td><td colspan="2"><b>Truss</b>${esc(m.truss)}</td><td><b>Checked</b>${esc(m.checked)}</td><td><b>Rev</b>${esc(m.rev)}</td></tr></table>`;
    if (!c) return `<div class="rep">${tb('Summary')}<p>No results.</p></div>`;
    const SC = R.scen[scen()];
    const sumRows = (o.all ? Object.entries(OUT.C) : [[scen(), c]]).map(([k, v]) => { const g = {}; v.members.forEach(r => { if (!g[r.role] || r.util > g[r.role].util) g[r.role] = r; }); return `<tr><td>${esc(TR.SCENARIOS[k])}</td>${['top', 'bot', 'web', 'col'].map(x => `<td>${g[x] ? `${U(g[x].util)} ${esc(g[x].id)} ${esc(TR.checkName(g[x].gov))}` : ''}</td>`).join('')}<td class="num">${v.members.filter(r => r.util > 1).length}</td><td class="num">${f0(Math.abs(v.defl.tot.v))} / ${f0(v.defl.limTot)}</td></tr>`; }).join('');
    const fails = (OUT.audit || []).filter(a => a.id === 'R12' && a.sev === 'error');
    const audit = (OUT.audit || []).filter(a => !(a.id === 'R12' && a.sev === 'error'));
    if (fails.length) audit.unshift({ sev: 'error', id: 'R12', msg: `${fails.length} member(s) fail in this scenario: ${c.members.filter(r => r.util > 1).map(r => `${r.id} ${f2(r.util)}`).join(', ')}. See the member checks table.` });
    const CM = OUT.compare || { codes: [] }, ck3 = CM.codes, multi = o.codes && ck3.length > 1;
    const GN = { top: 'Top chord', bot: 'Bottom chord', web: 'Webs', col: 'Columns' };
    const codeSum = multi ? `<h3>Code comparison: maximum utilisation</h3><table class="d"><tr><th>Scenario</th><th>Group</th>${ck3.map(k => `<th>${esc(TR.CODES[k])}</th>`).join('')}</tr>${Object.values(CM.scen).filter(v => o.all || v.sc === scen()).map(v => `<tr><td rowspan="${Object.keys(v.grp).length + 1}"><b>${esc(TR.SCENARIOS[v.sc])}</b></td><td><b>All members</b></td>${ck3.map(k => `<td><b>${U(v.max[k])}</b></td>`).join('')}</tr>` + ['top', 'bot', 'web', 'col'].filter(x => v.grp[x]).map(x => `<tr><td>${GN[x]}</td>${ck3.map(k => { const q = v.grp[x][k]; return `<td>${q ? `${U(q.u)} ${esc(q.id)} ${esc(TR.checkName(q.gov))}` : ''}</td>`; }).join('')}</tr>`).join('')).join('')}</table>
      <p class="small">Each code uses its own load factors and resistances: EN 1993 with BS EN 1990 (UK NA); BS 5950-1:2000 with Table 2 factors (1.4G + 1.6Q etc.); BS 449-2:1969 permissible stresses at working loads (+25% with wind). Bolts are checked to EN 1993-1-8 throughout. Detailed results below are to ${esc(codeName())}.</p>` : '';
    let h = `<div class="rep">${tb('Summary')}<h1>${esc(m.truss)}: truss check summary</h1>
      <p class="small">${esc(m.notes)}</p>
      <h3>${esc(codeName())}</h3>
      <table class="d"><tr><th>Scenario</th><th>Top chord</th><th>Bottom chord</th><th>Webs</th><th>Columns</th><th>No. &gt; 1.0</th><th>Deflection mm / limit</th></tr>${sumRows}</table>
      ${codeSum}
      <div class="diagram">${diagram('util', { fit: true, width: 1400, values: false, memLabels: true })}</div>
      <p class="small">Utilisation, ${esc(TR.SCENARIOS[scen()])}. Green &lt; 0.6, blue 0.6–0.9, amber 0.9–1.0, red &gt; 1.0.</p>
      <h2>Checks and warnings</h2><table class="d">${audit.map(a => `<tr><td>${a.sev}</td><td>${esc(a.id)}</td><td>${esc(a.msg)}</td></tr>`).join('')}</table>`;
    h += `<h2 class="pb">Basis of design</h2><table class="d"><tr><td>Codes</td><td>BS EN 1990, BS EN 1991-1-1/-1-3/-1-4/-1-6, BS EN 1993-1-1/-1-5/-1-8, all with UK National Annexes (first generation). SCI P138 for existing steel.</td></tr>
      ${multi || code() !== 'EC3' ? `<tr><td>Superseded codes (comparison)</td><td>BS 5950-1:2000: Table 2 load factors; py = fy entered (−10 above 16 mm); slender sections to 3.6.5 (pyr); elastic section capacity Mc = py·Z; struts Annex C (tees and angles curve c; UB a / b); angles 4.7.10; tension 4.6.3; LTB Annex B.2.1; interaction 4.8.3.3.1 simplified, m = 1.0; E = 205 kN/mm².<br>BS 449-2:1969: working loads, permissible stresses +25% with wind (cl 13); grade 43 pbt 165, pq 100 N/mm², grade 50 pbt 230, pq 140 N/mm²; pc from Appendix B; angles cl 30c and cl 42; combined stresses cl 14; pbc taken from a strut reading of l/ry, capped at pbt (simplified).</td></tr>` : ''}
      <tr><td>Materials</td><td>Existing steel fy = ${s.fyE}, fu = ${s.fuE} N/mm² (fy −10 for t &gt; 16 mm). New steel fy = ${s.fyN}, fu = ${s.fuN} N/mm². E = ${s.E}, G = ${s.G} N/mm², ρ = ${s.rho} kN/m³, self-weight +${s.swAllow}% for connections.</td></tr>
      <tr><td>Partial factors</td><td>γM0 = ${s.gM0}, γM1 = ${s.gM1}, γM2 = ${s.gM2} (net section), ${s.gMb} (bolts). ${s.combo === '6.10' ? 'Eq 6.10' : 'Less favourable of Eq 6.10a and 6.10b'}: γG,sup = ${s.gGsup}, ξ = ${s.xi}, γG,inf = ${s.gGinf}, γQ = ${s.gQ}; ψ0 Qa ${s.psi.Qa}, Qr ${s.psi.Qr}, S ${s.psi.S}, W ${s.psi.W}. Qr is not combined with snow or wind.</td></tr>
      <tr><td>Analysis</td><td>2D linear-elastic frame, chords continuous, webs ${s.webEnds}. Support model ${s.support === 'frame' ? `(b) frame with columns, ${s.base} bases${s.colRestraint === 'eaves' ? ', restrained at the wall' : ''}` : '(a) pin and roller; column stubs as pinned end posts'}. Truss spacing ${f0(s.spacing)} mm. Roof loads as point loads at ${R.topo.pur.list.length} purlins.</td></tr>
      <tr><td>Restraint</td><td>Top chord out of plane ${+s.topLout > 0 ? f0(s.topLout) + ' mm' : 'at nodes'}; bottom chord ${+s.botLout > 0 ? f0(s.botLout) + ' mm' : 'at every node (assumed)'}; in-plane factor ${s.kIn}, out-of-plane ${s.kOut}, webs ${s.kWeb}. Web connections ${s.defaultConn} unless noted.</td></tr>
      <tr><td>Checks</td><td>Elastic cross-section check (Eq 6.1 / 6.44) with Class 4 effective sections to EN 1993-1-5 4.4 for the actual stress pattern; tension incl. net section and angles connected by one leg (1-8 3.10.3); flexural, torsional-flexural (6.3.1.4) and lateral-torsional buckling (6.3.2.2, C1 = 1.0); N+M interaction Annex B with Cm = 1.0; Annex BB.1.2 for single-angle webs; shear 6.2.6. Staged scenario sums State 1 and State 2 stresses fibre by fibre. Joints not designed.</td></tr></table>`;
    if (o.loads) {
      const L = P.loads, sp = (+s.spacing || 0) / 1000;
      h += `<h3>Loads (characteristic)</h3><table class="d"><tr><th>Where</th><th>Description</th><th>Case</th><th>Value</th><th>Line load kN/m</th><th>Basis / extent</th><th>State 1</th></tr>
        ${L.top.map(r => `<tr><td>Roof (purlins)</td><td>${esc(r.desc)}</td><td>${r.case}</td><td class="num">${r.w} kN/m²</td><td class="num">${f2(r.w * sp)}</td><td>${r.basis}, ${r.side || 'both'}</td><td>${/^G/.test(r.case) && r.stage1 ? 'yes' : ''}</td></tr>`).join('')}
        ${L.bot.map(r => `<tr><td>Ceiling</td><td>${esc(r.desc)}</td><td>${r.case}</td><td class="num">${r.w} ${r.unit === 'kN/m' ? 'kN/m' : 'kN/m²'}</td><td class="num">${f2(r.unit === 'kN/m' ? r.w : r.w * sp)}</td><td>${r.x1 !== '' && r.x1 !== undefined ? `X ${r.x1} to ${r.x2}` : 'full length'}</td><td>${/^G/.test(r.case) && r.stage1 ? 'yes' : ''}</td></tr>`).join('')}
        ${L.points.map(r => `<tr><td>Point</td><td>${esc(r.desc)}</td><td>${r.case}</td><td class="num">${r.P} kN</td><td></td><td>X ${r.x} ${r.chord}</td><td>${r.stage1 ? 'yes' : ''}</td></tr>`).join('')}
        ${L.nodal.map(r => `<tr><td>Node ${esc(r.node)}</td><td>${esc(r.desc)}</td><td>${r.case}</td><td class="num">${r.Fy} kN down, ${r.Fx || 0} kN H</td><td></td><td></td><td>${r.stage1 ? 'yes' : ''}</td></tr>`).join('')}</table>
        <table class="d" style="width:auto"><tr><th>Case</th><th>Total kN</th></tr>${TR.CASES.map(k => R.caseE[k] ? `<tr><td>${k} ${esc(TR.CASE_INFO[k])}</td><td class="num">${f1(-R.caseE[k].Fsum.fy / 1000)}</td></tr>` : '').join('')}</table>`;
    }
    if (o.combos) h += `<h3>Combinations, ${esc(codeName())}, ${esc(TR.SCENARIOS[scen()])}</h3><table class="d"><tr><th>Id</th><th>Type</th><th>Expression</th><th>Combination</th></tr>${SC.combos.map(k => `<tr><td>${k.id}</td><td>${k.type}</td><td>${esc(k.eq)}</td><td>${esc(k.name)}</td></tr>`).join('')}</table>`;
    if (o.geometry) {
      h += `<h2 class="pb">Geometry</h2>${tb('Geometry')}<div class="diagram">${diagram('geom', { fit: true, width: 1400, nodeLabels: true, purlins: true })}</div>`;
      if (o.nodes) h += `<table class="d"><tr><th>Node</th><th>X</th><th>Y</th><th>Support</th><th>Node</th><th>X</th><th>Y</th><th>Support</th><th>Node</th><th>X</th><th>Y</th><th>Support</th></tr>${chunk(P.nodes, 3).map(row => `<tr>${row.map(n => `<td>${esc(n.id)}</td><td class="num">${f0(n.x)}</td><td class="num">${f0(n.y)}</td><td>${n.sup || ''}</td>`).join('')}</tr>`).join('')}</table>`;
      if (o.members) h += `<table class="d"><tr><th>Member</th><th>i</th><th>j</th><th>Group</th><th>L mm</th><th>Section</th><th>Strengthened</th><th>Lin</th><th>Lout</th></tr>${c.members.map(r => { const mm = P.members.find(x => x.id === r.id) || {}; return `<tr><td>${esc(r.id)}</td><td>${esc(mm.i)}</td><td>${esc(mm.j)}</td><td>${esc(r.grp)}</td><td class="num">${f0(r.L)}</td><td>${esc(mm.sec)}${mm.sec2 ? ' / ' + esc(mm.sec2) + ' (splice X ' + f0(mm.spliceX) + ')' : ''}</td><td>${esc(mm.secS || '')}</td><td class="num">${r.geo ? f0(r.geo.Lin) : ''}</td><td class="num">${r.geo ? f0(r.geo.Lout) : ''}</td></tr>`; }).join('')}</table>`;
    }
    if (o.sections) h += `<h2 class="pb">Sections</h2>${tb('Sections')}<div class="secrow">${P.sections.map(x => { const sct = x.des ? TR.section(x.des, {}) : null; if (!sct || sct.err) return `<div><b>${esc(x.ref)}</b> ${esc(x.des)} (not recognised)</div>`; const info = TR.secInfo(P, sct, 0), g = sct.g; return `<div><div class="row">${TR.sectionSVG(sct, 80, info.pureC.removes)}<div><b>${esc(x.ref)}</b> ${esc(x.des)}<br>A ${f0(g.A)} mm², ${f1(g.mass)} kg/m<br>Iy ${f0(g.Iy / 1e4)}, Iz ${f0(g.Iz / 1e4)} cm⁴<br>iy ${f1(g.iy)}, iz ${f1(g.iz)}${sct.single ? ', iv ' + f1(g.iv) : ''} mm<br>Class ${info.pureC.cls} in compression${info.pureC.cls === 4 ? `, Aeff ${f0(info.Aeff)}` : ''}</div></div><span class="small">${esc(x.note || '')}</span></div>`; }).join('')}</div>`;
    if (o.results) {
      h += `<h2 class="pb">Results, ${esc(TR.SCENARIOS[scen()])}</h2>${tb('Results')}`;
      const keep = ui.combo; ui.combo = 'env';
      h += `<h3>Axial force, ULS envelope (kN; blue tension, red compression)</h3><div class="diagram">${diagram('N', { fit: true, width: 1400, values: true })}</div>`;
      h += `<h3>Bending moment in chords, ULS envelope</h3><div class="diagram">${diagram('M', { fit: true, width: 1400 })}</div>`;
      h += `<h3>Deflected shape, governing SLS</h3><div class="diagram">${diagram('defl', { fit: true, width: 1400 })}</div>`;
      ui.combo = keep;
      const d = c.defl;
      h += `<table class="d" style="width:auto"><tr><th>Deflection</th><th>mm</th><th>Limit</th><th>Util</th><th>Where</th></tr><tr><td>Total, SLS characteristic</td><td class="num">${f0(Math.abs(d.tot.v))}</td><td class="num">${f0(d.limTot)}</td><td>${U(d.uTot)}</td><td>${esc(d.tot.node)} ${esc(d.tot.combo)}</td></tr><tr><td>Variable only</td><td class="num">${f0(Math.abs(d.varr.v))}</td><td class="num">${f0(d.limVar)}</td><td>${U(d.uVar)}</td><td>${esc(d.varr.node)} ${esc(d.varr.combo)}</td></tr><tr><td>Spread at roller</td><td class="num">${f1(d.spread.v)}</td><td></td><td></td><td>${esc(d.spread.combo)}</td></tr></table>
        <h3>Reactions (kN, up +)</h3><table class="d" style="width:auto"><tr><th>Support</th><th>ULS max</th><th>ULS min</th><th>H max / min</th><th>SLS max</th></tr>${c.reac.map(r => `<tr><td>${esc(r.id)}</td><td class="num">${kN(r.uls.fyMax)} (${r.uls.cMax})</td><td class="num">${kN(r.uls.fyMin)} (${r.uls.cMin})</td><td class="num">${kN(r.uls.fxMax)} / ${kN(r.uls.fxMin)}</td><td class="num">${kN(r.sls.fyMax)}</td></tr>`).join('')}</table>`;
    }
    if (o.forces) h += `<h3>Member force envelope (ULS; kN, kNm) for joint design</h3><table class="d"><tr><th>Member</th><th>Section</th><th>N max</th><th>N min</th><th>M +</th><th>M −</th><th>|V|</th><th>Member</th><th>Section</th><th>N max</th><th>N min</th><th>M +</th><th>M −</th><th>|V|</th></tr>${chunk(c.members, 2).map(row => `<tr>${row.map(r => `<td>${esc(r.id)}</td><td>${esc(r.des)}</td><td class="num">${kN(r.env.Nmax)}</td><td class="num">${kN(r.env.Nmin)}</td><td class="num">${kNm(r.env.Mpos)}</td><td class="num">${kNm(r.env.Mneg)}</td><td class="num">${kN(r.env.V)}</td>`).join('')}</tr>`).join('')}</table>`;
    if (o.checks) {
      h += `<h2 class="pb">Member checks, ${esc(codeName())}, ${esc(TR.SCENARIOS[scen()])}</h2>${tb('Member checks')}<table class="d"><tr><th>Member</th><th>Section</th><th>Cl</th><th>Lin</th><th>Lout</th><th>cs</th><th>ten</th><th>comp</th><th>ltb</th><th>int</th><th>shear</th><th>Util</th><th>Governing (clause)</th><th>Combo</th></tr>${c.members.map(r => { const k = (key) => r.checks[key] ? U(r.checks[key].u) : ''; return `<tr><td>${esc(r.id)}</td><td>${esc(r.des)}</td><td>${r.cls}</td><td class="num">${r.geo ? f0(r.geo.Lin) : ''}</td><td class="num">${r.geo ? f0(r.geo.Lout) : ''}</td><td>${k('cs')}</td><td>${k('ten')}</td><td>${k('comp')}</td><td>${k('ltb')}</td><td>${k('int')}</td><td>${k('shear')}</td><td><b>${U(r.util)}</b></td><td>${esc(TR.checkName(r.gov))} (${esc(r.gov && r.checks[r.gov] ? r.checks[r.gov].ref : '')})</td><td>${esc(r.govCombo)}</td></tr>`; }).join('')}</table>`;
      if (multi && CM.mem[scen()]) { const mm = Object.values(CM.mem[scen()]); h += `<h3>Member utilisation by code, ${esc(TR.SCENARIOS[scen()])}</h3><table class="d"><tr>${[0, 1, 2].map(() => `<th>Member</th>${ck3.map(k => `<th>${TR.CODE_SHORT[k]}</th>`).join('')}`).join('')}</tr>${chunk(mm, 3).map(row => `<tr>${row.map(r => `<td>${esc(r.id)}</td>${ck3.map(k => `<td>${U(r.u[k])}</td>`).join('')}`).join('')}</tr>`).join('')}</table>`; }
      if (c.bolts.length) h += `<h3>Strengthening bolts (Detail 1${code() !== 'EC3' ? ', EN 1993-1-8' : ''})</h3><table class="d"><tr><th>Member</th><th>|V| kN</th><th>q N/mm</th><th>Pitch</th><th>Bolt kN</th><th>Resist. kN</th><th>Util</th><th>Pitch ≤ min(14t,200)</th><th>Angle buckling 0.6p1</th><th>Pitch ≤ 15 i_min</th></tr>${c.bolts.map(b => `<tr><td>${esc(b.mem)}</td><td class="num">${kN(b.Vmax)}</td><td class="num">${f1(b.q)}</td><td class="num">${f0(b.p1)}</td><td class="num">${kN(b.Fb)}</td><td class="num">${kN(b.FRd)}</td><td>${U(b.u)}</td><td>${b.pOk ? 'OK' : 'No (' + f0(b.pmax) + ')'}</td><td>${U(b.localU)}</td><td>${b.integral ? 'OK' : 'No (' + f0(b.i15) + ')'}</td></tr>`).join('')}</table>`;
    }
    return h + '</div>';
  }
  function chunk(a, n) { const rows = Math.ceil(a.length / n), out = []; for (let r = 0; r < rows; r++) { const row = []; for (let k = 0; k < n; k++) { const x = a[r + k * rows]; if (x) row.push(x); } out.push(row); } return out; }

  // ---------------- search ----------------
  function match(id) { const q = ui.search.trim().toLowerCase(); if (!q) return false; return q.split(/[\s,]+/).filter(Boolean).some(t => String(id).toLowerCase() === t || (t.length > 1 && String(id).toLowerCase().startsWith(t) && !/\d$/.test(t))); }
  function applySearch() {
    const q = ui.search.trim().toLowerCase(); let n = 0;
    $$('tr[data-q]').forEach(tr => { const ok = !q || tr.dataset.q.toLowerCase().split(/\s+/).some(w => w === q || w.startsWith(q)); tr.hidden = !ok; if (ok && q) n++; });
    $('#searchCount').textContent = q ? `${n} rows` : '';
  }

  // ---------------- file helpers ----------------
  function download(name, data, type) { const b = new Blob([data], { type: type || 'application/octet-stream' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  const fileBase = () => [P.meta.job, P.meta.truss || 'truss'].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
  function readText(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(f); }); }
  async function importCsvFiles(files) {
    let nodes = null, members = null, msgs = [];
    for (const f of files) {
      const txt = await readText(f);
      const head = (TR.parseCSV(txt)[0] || []).join(',').toLowerCase();
      if (/node\s*i/.test(head) || /member/.test(head)) { const r = TR.importMembers(txt); if (r.err) { toast(esc(f.name) + ': ' + esc(r.err)); continue; } members = r.members; msgs.push(`${r.members.length} members from ${esc(f.name)}`); }
      else { const r = TR.importNodes(txt); if (r.err) { toast(esc(f.name) + ': ' + esc(r.err)); continue; } nodes = r.nodes; msgs.push(`${r.nodes.length} nodes from ${esc(f.name)}${r.metres ? ' (converted from m)' : ''}`); if (r.errs.length) msgs.push(r.errs.slice(0, 3).map(esc).join('; ')); }
    }
    if (!nodes && !members) return;
    snap();
    TR.applyGeometry(P, nodes, members);
    tab = 'geometry'; render(); changed(); toast('Imported ' + msgs.join(', '), 6000);
  }

  // ---------------- events ----------------
  document.addEventListener('click', (ev) => {
    const tb = ev.target.closest('#tabs button'); if (tb) { tab = tb.dataset.tab; render(); return; }
    const el = ev.target.closest('[data-act]'); if (!el) { if (ev.target.id === 'modal') $('#modal').hidden = true; return; }
    const act = el.dataset.act, i = +el.dataset.i;
    const A = {
      closeModal: () => { $('#modal').hidden = true; },
      gotoWarn: () => { tab = 'checks'; render(); setTimeout(() => { const w = $('#warnings'); if (w) w.scrollIntoView(); }, 50); },
      scen: () => { P.settings.scenario = el.dataset.k; if (OUT && OUT.codes) TR.selectCode(P, OUT, code()); status(); renderTab(); saveOnly(); },
      code: () => setCode(el.dataset.k),
      codeMem: () => { setCode(el.dataset.k); memDetail(el.dataset.id); },
      zoom: () => { ui.zoom = +el.dataset.z; renderTab(); },
      view: () => { ui.view = el.dataset.v; renderTab(); },
      chkFilter: () => { ui.chkFilter = el.dataset.k; renderTab(); },
      memDetail: () => { if (el.dataset.id) memDetail(el.dataset.id); },
      loadSample: () => { if (P.nodes.length && !confirm('Replace the current truss with the 2638 example?')) return; snap(); P = migrate(JSON.parse(JSON.stringify(TR.sample))); recalc(); status(); renderTab(); changed(false); toast('Loaded the 2638 example truss'); },
      undo, redo,
      importCsv: () => $('#fileCsv').click(),
      importNodeLoads: () => $('#fileNodeLoads').click(),
      addNode: () => { snap(); P.nodes.push({ id: 'N' + (P.nodes.length + 1), x: 0, y: 0, sup: '', desc: '' }); changed(); },
      delNode: () => { snap(); P.nodes.splice(i, 1); changed(); },
      addMem: () => { snap(); P.members.push({ id: 'E' + (P.members.length + 1), i: '', j: '', sec: '', grp: 'Diagonal', note: '' }); changed(); },
      delMem: () => { snap(); P.members.splice(i, 1); changed(); },
      addSec: () => { snap(); P.sections.push({ ref: 'NEW' + (P.sections.length + 1), des: '', note: '' }); changed(); },
      delSec: () => { snap(); P.sections.splice(i, 1); changed(); },
      addLoad: () => { snap(); const t = el.dataset.t; const d = { top: { desc: '', case: 'G', w: 0, basis: 'plan', side: 'both', stage1: false }, bot: { desc: '', case: 'G', w: 0, unit: 'kN/m2', x1: '', x2: '', stage1: false }, points: { desc: '', case: 'G', P: 0, x: 0, chord: 'bot', stage1: false }, nodal: { node: '', case: 'G', Fy: 0, Fx: 0, desc: '', stage1: false } }[t]; P.loads[t].push(d); changed(); },
      delLoad: () => { snap(); P.loads[el.dataset.t].splice(i, 1); changed(); },
      addCC: () => { snap(); P.combos.custom.push({ name: 'Custom', type: 'ULS', f: { G: +P.settings.gGsup }, scenario: 'all' }); changed(); },
      delCC: () => { snap(); P.combos.custom.splice(i, 1); changed(); },
      purlinsAtNodes: () => { snap(); const tn = new Set(); P.members.filter(m => TR.role(m) === 'top').forEach(m => { tn.add(m.i); tn.add(m.j); }); P.settings.purlin.custom = P.nodes.filter(n => tn.has(n.id)).map(n => Math.round(n.x)).sort((a, b) => a - b).join(', '); changed(); toast('Purlins placed at the top chord nodes (comparison case)'); },
      purlinsReset: () => { snap(); Object.assign(P.settings.purlin, TR.defaultSettings().purlin); changed(); },
      reacCsv: () => { const R = OUT.R; const rows = TR.caseReactions(R, 'E'); const lv = P.meta.truss || 'Truss'; download(fileBase() + ' reactions.csv', 'Support,Floor,Load case,Fz [kN]\n' + rows.map(r => `${r.node},${lv.replace(/,/g, ' ')},${r.case},${(-r.fy).toFixed(2)}`).join('\n'), 'text/csv'); },
      print: () => doPrint(),
    };
    if (A[act]) A[act]();
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target, d = t.dataset;
    const val = () => t.type === 'checkbox' ? t.checked : (d.num ? (t.value === '' ? '' : +t.value) : t.value);
    if (d.ui) { if (d.ui === 'combo') ui.combo = t.value; else ui[d.ui] = t.checked; renderTab(); return; }
    if (d.rep) { ui.repOpts[d.rep] = t.checked; renderTab(); return; }
    if (d.meta !== undefined) { P.meta[d.meta] = t.value; changed(false); status(); return; }
    if (d.set) { snap(); let v = val(); if (d.set === 'purlin.ridge') v = t.value === 'true'; if (d.set === 'compare') v = t.value !== 'false'; if (d.set === 'code') ui.combo = 'env'; setPath(P.settings, d.set, v); changed(); return; }
    if (d.node !== undefined) { snap(); const n = P.nodes[+d.node]; const old = n.id; n[d.f] = val(); if (d.f === 'id' && old !== n.id) P.members.forEach(m => { if (m.i === old) m.i = n.id; if (m.j === old) m.j = n.id; }); changed(); return; }
    if (d.mem !== undefined) { snap(); const m = P.members[+d.mem]; m[d.f] = val(); if (m[d.f] === '' && ['Lin', 'Lout', 'spliceX', 'holes', 'loss', 'sec2', 'secS', 'conn'].includes(d.f)) delete m[d.f]; const wasModal = !$('#modal').hidden; changed(); if (wasModal) setTimeout(() => memDetail(m.id), 80); return; }
    if (d.sec !== undefined) { snap(); const s0 = P.sections[+d.sec]; const old = s0.ref; s0[d.f] = val(); if (d.f === 'ref' && old !== s0.ref) P.members.forEach(m => ['sec', 'sec2', 'secS'].forEach(k => { if (m[k] === old) m[k] = s0.ref; })); changed(); return; }
    if (d.load) { snap(); P.loads[d.load][+d.i][d.f] = val(); changed(); return; }
    if (d.cc !== undefined) { snap(); const c = P.combos.custom[+d.cc]; if (d.f.startsWith('f.')) { c.f = c.f || {}; c.f[d.f.slice(2)] = val(); } else c[d.f] = val(); changed(); return; }
  });
  $('#search').addEventListener('input', (ev) => { ui.search = ev.target.value; applySearch(); if (['geometry', 'results', 'checks'].includes(tab)) { const dg = $('.diagram'); if (dg) { const sl = dg.scrollLeft; dg.innerHTML = diagram(tab === 'geometry' ? 'geom' : tab === 'checks' ? 'util' : ui.view, { zoom: ui.zoom }); dg.scrollLeft = sl; } } });
  $('#search').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { const q = ui.search.trim(); if (P.members.some(m => m.id.toLowerCase() === q.toLowerCase())) memDetail(P.members.find(m => m.id.toLowerCase() === q.toLowerCase()).id); } });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') $('#modal').hidden = true;
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { ev.preventDefault(); undo(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'y' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { ev.preventDefault(); redo(); }
  });
  $('#btnNew').onclick = () => { if (!confirm('Start a new, empty truss? Unsaved changes in this browser are lost (Save first if needed).')) return; snap(); P = TR.newProject(); tab = 'project'; recalc(); render(); status(); changed(false); };
  $('#btnSave').onclick = () => { download(fileBase() + '.truss.json', JSON.stringify(P, null, 1), 'application/json'); toast('Saved ' + esc(fileBase()) + '.truss.json'); };
  $('#btnOpen').onclick = () => $('#fileOpen').click();
  $('#btnImport').onclick = () => $('#fileCsv').click();
  $('#btnPrint').onclick = () => doPrint();
  $('#btnExcel').onclick = async () => { try { toast('Building the spreadsheet…', 1500); const buf = await window.TRxlsx.exportWorkbook(P, OUT); download(fileBase() + ' - ASC-Truss.xlsx', buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); } catch (e) { console.error(e); toast('Excel export failed: ' + esc(e.message)); } };
  $('#fileOpen').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const p = JSON.parse(await readText(f)); snap(); P = migrate(p); recalc(); tab = 'project'; render(); status(); changed(false); toast('Opened ' + esc(f.name)); } catch (e) { toast('Could not open: ' + esc(e.message)); } };
  $('#fileCsv').onchange = async (ev) => { const fs = Array.from(ev.target.files); ev.target.value = ''; if (fs.length) await importCsvFiles(fs); };
  $('#fileNodeLoads').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; const r = TR.importNodeLoads(await readText(f)); if (r.err) { toast(esc(r.err)); return; } snap(); P.loads.nodal = P.loads.nodal.concat(r.rows); changed(); const miss = r.rows.filter(x => !P.nodes.some(n => n.id === x.node)).length; toast(`Imported ${r.rows.length} node loads${miss ? `; ${miss} refer to nodes that do not exist` : ''}`, 6000); };
  function doPrint() { $('#report').innerHTML = reportHTML(); setTimeout(() => window.print(), 50); }
  window.addEventListener('afterprint', () => { $('#report').innerHTML = ''; });

  // expose for tests
  window.ASCT = { get P() { return P; }, get OUT() { return OUT; }, ui, memDetail, reportHTML, setTab: (t) => { tab = t; render(); } };

  load(); recalc(); render(); status();
})();
