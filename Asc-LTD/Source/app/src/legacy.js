/* Import of the legacy "Load Take Down" workbook (COLUMNS/WALLS INPUT + OUTPUT sheets). Needs an ExcelJS Workbook. */
(function (root) {
  'use strict';
  const LTD = root.LTD;

  function val(cell) {
    if (!cell) return null;
    let v = cell.value;
    if (v && typeof v === 'object') {
      if ('result' in v) v = v.result;
      else if (v.richText) v = v.richText.map(t => t.text).join('');
      else if (v instanceof Date) return v;
      else if ('error' in v) return null;
    }
    return v === undefined ? null : v;
  }
  const num = (c) => { const v = val(c); return typeof v === 'number' ? v : (v !== null && v !== '' && !isNaN(+v) ? +v : 0); };
  const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

  /**
   * Level pairs in the legacy layout: Roof = cols D/E (4/5); then numbered levels 35..0 in pairs F/G ... BX/BY.
   * Level k (0..35) uses dead col = 76 - 2k, live col = 77 - 2k (BX=76, BY=77 for level 0).
   */
  function pairCols(k) { return k === 'roof' ? [4, 5] : [76 - 2 * k, 77 - 2 * k]; }

  function importLegacy(wb) {
    const p = LTD.newProject();
    const notes = [];
    const cin = wb.getWorksheet('COLUMNS INPUT');
    const cout = wb.getWorksheet('COLUMNS OUTPUT');
    const win = wb.getWorksheet('WALLS INPUT');
    const wout = wb.getWorksheet('WALLS OUTPUT');
    if (!cin || !cout) throw new Error('This does not look like the legacy load takedown workbook (no COLUMNS INPUT / COLUMNS OUTPUT sheets).');

    // missing cells are never replaced by another job's numbers (rules 4 and 5)
    const storeys = num(cout.getCell('C21'));
    const h = num(cout.getCell('C12'));
    if (!(storeys > 0) || !(h > 0)) throw new Error('The old sheet has no number of storeys (COLUMNS OUTPUT C21) or storey height (C12), so the levels cannot be set up.');
    const s = p.settings;
    s.contG = s.contQ = num(cout.getCell('C19'));
    const or = (v, d) => (v ? v : d); // empty cell keeps the code value from data/
    s.gG = or(num(cout.getCell('C17')), s.gG);
    s.gQ = or(num(cout.getCell('D17')), s.gQ);
    const llr = num(cout.getCell('C14'));
    s.llrMode = llr ? 'percent' : 'none'; s.llrPercent = llr;
    s.baseLift = h;
    s.piles = [{ name: 'Pile 1', cap: num(cout.getCell('CC10')) }, { name: 'Pile 2', cap: num(cout.getCell('CC13')) }].filter(pl => pl.cap > 0);
    s.bearing = num(cout.getCell('CC16')) || null;
    if (s.piles.length < 2 || !s.bearing) notes.push('Pile capacities or bearing pressure are blank in the old sheet. They show as CHECK until entered.');

    // Levels: Roof + (storeys-1 .. 0). Datums reproduce the legacy model: uniform storey height, roof lift = 0.
    const lv = [];
    const top = storeys - 1;
    lv.push({ id: LTD.uid('L'), name: 'Roof', datum: top * h, legacyKey: 'roof' });
    for (let k = top; k >= 0; k--) lv.push({ id: LTD.uid('L'), name: 'L' + k, datum: k * h, legacyKey: k });
    p.levels = lv;
    notes.push(`Levels set up as Roof + L${top}..L0 at a uniform ${h} m (from the old sheet) so results match it exactly. The Roof is given the same datum as L${top} because the old sheet added no self-weight below the roof. Enter real datums to get the true self-weight.`);
    notes.push(`Base lift below L0 set to ${h} m, as the old sheet added a full storey of self-weight at L0.`);

    const legacy = { members: {}, source: 'legacy workbook' };

    function readSheet(inp, outp, type, prefix) {
      if (!inp || !outp) return;
      // map member number -> output row (sizes) by scanning column A of output from row 26 step 3
      const outRows = {};
      for (let r = 26; r <= outp.rowCount; r += 3) {
        const n = num(outp.getCell(r, 1));
        if (n) outRows[n] = r;
      }
      for (let r = 9; r <= inp.rowCount; r++) {
        const n = num(inp.getCell(r, 1));
        if (!n) continue;
        const loads = {}; let any = false;
        lv.forEach(L => {
          const [dc, lc] = pairCols(L.legacyKey);
          const g = num(inp.getCell(r, dc)), q = num(inp.getCell(r, lc));
          if (g || q) { any = true; loads[L.id] = { g, q }; }
        });
        if (!any) continue;
        const orow = outRows[n];
        const b = orow ? num(outp.getCell(orow, 2)) : 0;
        const d = orow ? num(outp.getCell(orow, 3)) : 0;
        const m = {
          id: LTD.uid('M'), ref: prefix + n, type, shape: 'rect',
          b, d, sw: b > 0 && d > 0, topLevel: lv[0].id, bottomLevel: lv[lv.length - 1].id,
          grid: '', notes: (inp.getRow(r).hidden ? 'Hidden row in old sheet. ' : '') + (val(inp.getCell(r, 86)) || val(inp.getCell(r, 87)) || '')
        };
        p.members.push(m);
        p.loads[m.id] = loads;
        if (orow) {
          // cached legacy cumulative results at each active level (row orow+1 = cumulative, orow+2 = SLS/ULS)
          const per = {};
          lv.forEach(L => {
            const [dc, lc] = pairCols(L.legacyKey);
            per[L.id] = { G: num(outp.getCell(orow + 1, dc)), Q: num(outp.getCell(orow + 1, lc)), SLS: num(outp.getCell(orow + 2, dc)), ULS: num(outp.getCell(orow + 2, lc)) };
          });
          const base = per[lv[lv.length - 1].id];
          legacy.members[m.ref] = { per, baseG: base.G, baseQ: base.Q, baseSLS: base.SLS, baseULS: base.ULS, summaryDL: num(outp.getCell(orow, type === 'wall' ? 82 : 81)) };
        }
      }
    }
    readSheet(cin, cout, 'column', 'C');
    readSheet(win, wout, 'wall', 'W');
    const t = val(cout.getCell('BX1')); if (t && t !== 'PROJECT TITLE') p.meta.title = String(t);
    p.legacy = legacy;
    p.importNotes = notes;
    return p;
  }


  /** Read the new Load Takedown spreadsheet (as made by LTDxlsx.exportWorkbook) back into a project. */
  function importTemplate(wb) {
    const p = LTD.newProject();
    const wp = wb.getWorksheet('Project'), wl = wb.getWorksheet('Levels'), wm = wb.getWorksheet('Members'), wd = wb.getWorksheet('Loads'), wx = wb.getWorksheet('Extra loads');
    if (!wp || !wl || !wm || !wd) throw new Error('This is not a Load Takedown spreadsheet (needs Project, Levels, Members and Loads sheets).');
    const named = (n) => { const r = wb.definedNames.getRanges(n); if (!r.ranges.length) return null; const ref = r.ranges[0].split('!')[1].replace(/\$/g, ''); return wp.getCell(ref); }; // no catch-all (rule 12)
    const nv = (n, d) => { const c = named(n); if (!c) return d; const v = val(c); return v === null || v === '' || isNaN(+v) ? d : +v; };
    // meta: rows labelled in column A
    const metaMap = { 'Project': 'title', 'Job no.': 'jobNo', 'Block / element': 'block', 'Calc reference': 'ref', 'Calcs by': 'calcBy', 'Checked by': 'checkedBy', 'Date': 'date', 'Revision': 'revision', 'Notes': 'notes' };
    for (let r = 1; r <= 15; r++) { const k = val(wp.getCell(r, 1)); if (metaMap[k]) { let v = val(wp.getCell(r, 2)); if (v instanceof Date) v = v.toISOString().slice(0, 10); p.meta[metaMap[k]] = v === null ? '' : String(v); } }
    const s = p.settings;
    const txt = (n) => { const c = named(n); if (!c) return null; const v = val(c); if (v !== null && v !== '' && !isNaN(+v)) return +v; const b = val(wp.getCell(c.row, 2)); return b === null ? null : String(b); };
    const cb = txt('p_combo'), lr = txt('p_llr');
    s.gG = nv('p_gG', s.gG); s.gQ = nv('p_gQ', s.gQ); s.combo = cb === 2 || /a\/b|ab/i.test(String(cb)) ? '6.10ab' : '6.10'; s.xi = nv('p_xi', s.xi); s.psi0 = nv('p_psi0', s.psi0);
    s.contG = nv('p_contG', 0); s.contQ = nv('p_contQ', 0); s.density = nv('p_density', s.density);
    s.llrMode = lr === 1 || /ec1|αn|an/i.test(String(lr)) ? 'ec1' : lr === 2 || /flat|%/i.test(String(lr)) ? 'percent' : 'none'; s.llrPercent = nv('p_llrPct', 0); s.llrPsi0 = nv('p_llrPsi', s.llrPsi0);
    s.baseLift = nv('p_baseLift', 0); s.bearing = nv('p_bearing', s.bearing); s.colStress = nv('p_colStress', s.colStress);
    s.theta0 = nv('p_theta0', s.theta0); s.alphaH = nv('p_alphaH', 1); s.alphaM = nv('p_alphaM', 1);
    s.piles = [];
    for (let k = 0; k < 4; k++) { const c = named('p_pile' + k); if (!c) continue; const cap = +val(c) || 0; const nm = val(wp.getCell(c.row, 4)) || ('Pile ' + (k + 1)); if (cap > 0) s.piles.push({ name: String(nm), cap }); }
    s.rules = Object.assign(LTD.defaultRules(), { outlierHigh: nv('p_rOutlier', 2.5), colStressMax: nv('p_rStress', 20), wallMax: nv('p_rWall', 400), pileMax: nv('p_rPile', 6) });
    // levels
    p.levels = [];
    for (let r = 2; r <= wl.rowCount; r++) { const n = val(wl.getCell(r, 2)); if (n === null || n === '') break; p.levels.push({ id: LTD.uid('L'), name: String(n), datum: num(wl.getCell(r, 3)) }); }
    if (!p.levels.length) throw new Error('No levels found on the Levels sheet.');
    const byName = {}; p.levels.forEach(l => { byName[l.name] = l.id; });
    p.levels.forEach((l, j) => { const sa = val(wl.getCell(j + 2, 5)); if (sa !== null && sa !== '' && byName[String(sa)] && byName[String(sa)] !== l.id) l.sameAs = byName[String(sa)]; });
    // members + loads (rows align from row 4)
    for (let r = 4; r <= wm.rowCount; r++) {
      const ref = val(wm.getCell(r, 1)); if (ref === null || ref === '') continue;
      const type = String(val(wm.getCell(r, 2)) || 'Column').toLowerCase() === 'wall' ? 'wall' : 'column';
      const m = { id: LTD.uid('M'), ref: String(ref), type, shape: String(val(wm.getCell(r, 3)) || '').toLowerCase() === 'circ' ? 'circ' : 'rect', b: num(wm.getCell(r, 4)), d: num(wm.getCell(r, 5)),
        sw: String(val(wm.getCell(r, 6)) || 'Yes').toLowerCase() !== 'no', grid: String(val(wm.getCell(r, 7)) || ''),
        topLevel: byName[val(wm.getCell(r, 8))] || p.levels[0].id, bottomLevel: byName[val(wm.getCell(r, 9))] || p.levels[p.levels.length - 1].id, notes: String(val(wm.getCell(r, 13)) || '') };
      const ch = val(wm.getCell(r, 10)); if (ch && byName[ch]) m.stages = [{ fromLevel: byName[ch], b: num(wm.getCell(r, 11)), d: num(wm.getCell(r, 12)) }];
      p.members.push(m);
      const L = {};
      p.levels.forEach((l, j) => { const g = num(wd.getCell(r, 3 + 2 * j)), q = num(wd.getCell(r, 4 + 2 * j)); if (g || q) L[l.id] = { g, q }; });
      p.loads[m.id] = L;
    }
    if (wx) for (let r = 4; r <= wx.rowCount; r++) {
      const ref = val(wx.getCell(r, 1)); if (!ref) continue;
      const m = p.members.find(mm => mm.ref === String(ref)); const lid = byName[val(wx.getCell(r, 2))];
      if (m && lid) p.extras.push({ id: LTD.uid('X'), memberId: m.id, levelId: lid, desc: String(val(wx.getCell(r, 3)) || ''), g: num(wx.getCell(r, 4)), q: num(wx.getCell(r, 5)) });
    }
    // revisions: full records (with frozen copies) from the app, plus any rows added to the history in Excel
    p.revisions = [];
    const wv = wb.getWorksheet('_revdata');
    if (wv) { let js = ''; for (let r = 1; r <= wv.rowCount; r++) { const v = val(wv.getCell(r, 1)); if (v) js += String(v); } try { p.revisions = js ? JSON.parse(js) : []; } catch (e) { throw new Error('The issued-revision record in this spreadsheet (_revdata sheet) is damaged, so it was not imported: ' + e.message); } }
    const wr = wb.getWorksheet('Revisions');
    if (wr) for (let r = 5; r <= Math.min(wr.rowCount, 200); r++) {
      const code = val(wr.getCell(r, 1)); if (code === null || code === '') continue;
      if (p.revisions.some(x => String(x.rev).toUpperCase() === String(code).toUpperCase())) continue;
      let d = val(wr.getCell(r, 2)); if (d instanceof Date) d = d.toISOString().slice(0, 10);
      const st = String(val(wr.getCell(r, 3)) || 'P'), stk = /^c/i.test(st) ? 'C' : /^t/i.test(st) ? 'T' : /^a/i.test(st) ? 'A' : 'P';
      p.revisions.push({ id: LTD.uid('V'), rev: String(code), date: d === null ? '' : String(d), status: stk, desc: String(val(wr.getCell(r, 4)) || ''), by: String(val(wr.getCell(r, 5)) || ''), checked: String(val(wr.getCell(r, 6)) || ''), snapshot: null });
    }
    return p;
  }
  /** Pick the right importer for a workbook. */
  function importAny(wb) {
    if (wb.getWorksheet('COLUMNS INPUT')) return importLegacy(wb);
    if (wb.getWorksheet('Members') && wb.getWorksheet('Loads')) return importTemplate(wb);
    throw new Error('Workbook not recognised. Expected the old LTD sheet or the new Load Takedown spreadsheet.');
  }

  root.LTD = Object.assign(root.LTD || {}, { importAny, importTemplate, importLegacy, legacyVal: val, colLetter });
  if (typeof module !== 'undefined') module.exports = { importLegacy };
})(typeof globalThis !== 'undefined' ? globalThis : this);
