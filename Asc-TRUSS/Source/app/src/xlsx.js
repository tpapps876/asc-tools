/* ASC-Truss Excel export: inputs and results as values, laid out for the calc pack. Needs ExcelJS. */
(function (root) {
  'use strict';
  const TR = root.TR;
  const C = { head: 'FF3A2A22', headTxt: 'FFFFFFFF', input: 'FFFFF6D5', sub: 'FFF3ECE7', accent: 'FF9A5B3F', ok: 'FFE5F3EA', warn: 'FFFDF3E1', bad: 'FFFBEBEB' };
  const thin = { style: 'thin', color: { argb: 'FFD0C8C2' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  function sheet(wb, name, cols, color) {
    const ws = wb.addWorksheet(name, { properties: { tabColor: { argb: color || C.accent } }, views: [{ state: 'frozen', ySplit: 3 }] });
    ws.columns = cols.map(c => ({ width: c[1] }));
    return ws;
  }
  function title(ws, P, t, n) {
    ws.mergeCells(1, 1, 1, Math.max(2, n));
    const c = ws.getCell(1, 1); c.value = `${t}  ·  ${[P.meta.job, P.meta.title, P.meta.truss].filter(Boolean).join(' · ')}`; c.font = { bold: true, size: 13, color: { argb: C.accent } };
    ws.getRow(2).height = 4;
  }
  function header(ws, row, labels) {
    const r = ws.getRow(row);
    labels.forEach((l, i) => { const c = r.getCell(i + 1); c.value = l; c.font = { bold: true, color: { argb: C.headTxt }, size: 9 }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.head } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = border; });
    r.height = 30;
  }
  function rows(ws, start, data, fmts, utilCols) {
    data.forEach((d, k) => {
      const r = ws.getRow(start + k);
      d.forEach((v, i) => {
        const c = r.getCell(i + 1); c.value = v === undefined || v === null || (typeof v === 'number' && !isFinite(v)) ? null : v; c.border = border;
        if (fmts && fmts[i]) c.numFmt = fmts[i];
        if (utilCols && utilCols.includes(i) && typeof v === 'number') c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: v > 1 ? C.bad : v > 0.9 ? C.warn : C.ok } };
      });
    });
  }
  const k = (v) => v / 1000, km = (v) => v / 1e6;

  async function exportWorkbook(P, OUT) {
    const ExcelJS = root.ExcelJS;
    const wb = new ExcelJS.Workbook(); wb.creator = 'Ascenditur ASC-Truss'; wb.created = new Date();
    const R = OUT.R, s = P.settings, scs = Object.keys(OUT.C || {});
    const cur = OUT.C[s.scenario] ? s.scenario : scs[0];

    // Summary
    let ws = sheet(wb, 'Summary', [['', 34], ['', 18], ['', 18], ['', 18], ['', 18], ['', 16], ['', 22]]);
    title(ws, P, 'ASC-Truss summary', 7);
    let r = 3;
    const meta = [['Job', P.meta.job], ['Project', P.meta.title], ['Client', P.meta.client], ['Truss', P.meta.truss], ['Calc by', P.meta.by], ['Checked', P.meta.checked], ['Date', P.meta.date], ['Revision', P.meta.rev], ['Notes', P.meta.notes]];
    meta.forEach(([a, b]) => { ws.getCell(r, 1).value = a; ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 2).value = b; ws.mergeCells(r, 2, r, 7); ws.getCell(r, 2).alignment = { wrapText: true }; r++; });
    r++;
    header(ws, r, ['Scenario', 'Top chord', 'Bottom chord', 'Webs', 'Columns', 'Members > 1.0', 'Deflection mm / limit']); r++;
    scs.forEach(sc => {
      const c = OUT.C[sc], g = {}; c.members.forEach(m => { if (!g[m.role] || m.util > g[m.role].util) g[m.role] = m; });
      rows(ws, r, [[TR.SCENARIOS[sc], ...['top', 'bot', 'web', 'col'].map(x => g[x] ? `${g[x].util.toFixed(2)} ${g[x].id}` : ''), c.members.filter(m => m.util > 1).length, `${Math.abs(c.defl.tot.v).toFixed(0)} / ${c.defl.limTot.toFixed(0)}`]]); r++;
    });
    const CM = OUT.compare || { codes: [] }, ck3 = CM.codes, CS = TR.CODE_SHORT || {};
    ws.getCell(r, 1).value = `Detailed sheets are to ${TR.CODES ? TR.CODES[OUT.code || 'EC3'] : 'EN 1993'}.`; ws.getCell(r, 1).font = { italic: true, size: 9 }; r++;
    if (ck3.length > 1) {
      r++; ws.getCell(r, 1).value = 'Code comparison: maximum utilisation'; ws.getCell(r, 1).font = { bold: true, size: 12 }; r++;
      header(ws, r, ['Scenario / group'].concat(ck3.map(x => TR.CODES[x]))); r++;
      const GN = { top: 'Top chord', bot: 'Bottom chord', web: 'Webs', col: 'Columns' };
      Object.values(CM.scen).forEach(v => {
        rows(ws, r, [[TR.SCENARIOS[v.sc]].concat(ck3.map(x => v.max[x]))], [null, '0.00', '0.00', '0.00'], [1, 2, 3]); ws.getCell(r, 1).font = { bold: true }; r++;
        ['top', 'bot', 'web', 'col'].filter(g => v.grp[g]).forEach(g => { rows(ws, r, [['   ' + GN[g]].concat(ck3.map(x => v.grp[g][x] ? v.grp[g][x].u : null))], [null, '0.00', '0.00', '0.00'], [1, 2, 3]); r++; });
        rows(ws, r, [['   Deflection'].concat(ck3.map(x => v.defl[x]))], [null, '0.00', '0.00', '0.00'], [1, 2, 3]); r++;
      });
      ws.getCell(r, 1).value = 'Each code with its own load factors and resistances. BS 449 at working loads (+25% with wind). Bolts to EN 1993-1-8 throughout.'; ws.getCell(r, 1).font = { italic: true, size: 9 }; r++;
    }
    r++; ws.getCell(r, 1).value = 'Checks and warnings'; ws.getCell(r, 1).font = { bold: true, size: 12 }; r++;
    header(ws, r, ['Severity', 'Rule', 'Ref', 'Message']); ws.mergeCells(r, 4, r, 7); r++;
    (OUT.audit || []).forEach(a => { rows(ws, r, [[a.sev, a.id, a.ref || '', a.msg]]); ws.mergeCells(r, 4, r, 7); ws.getCell(r, 4).alignment = { wrapText: true }; r++; });

    // Code comparison per member
    if (ck3.length > 1) {
      const cols = [['', 22], ['', 9], ['', 12], ['', 30]].concat(ck3.flatMap(() => [['', 10], ['', 22]]));
      ws = sheet(wb, 'Code comparison', cols, 'FFB7791F');
      title(ws, P, 'Member utilisation by code', cols.length);
      header(ws, 3, ['Scenario', 'Member', 'Group', 'Section'].concat(ck3.flatMap(x => [CS[x] + ' util', CS[x] + ' governing'])));
      r = 4;
      Object.keys(CM.mem).forEach(sc => Object.values(CM.mem[sc]).forEach(m => {
        rows(ws, r, [[TR.SCENARIOS[sc], m.id, m.role, m.des].concat(ck3.flatMap(x => [m.u[x], TR.checkName(m.gov[x])]))], [null, null, null, null].concat(ck3.flatMap(() => ['0.00', null])), ck3.map((x, i) => 4 + 2 * i)); r++;
      }));
    }

    // Inputs
    ws = sheet(wb, 'Inputs', [['', 40], ['', 18], ['', 50]]);
    title(ws, P, 'Design inputs', 3); r = 3; header(ws, r, ['Item', 'Value', 'Note']); r++;
    const inp = [['Design code (detailed sheets)', TR.CODES[OUT.code || 'EC3']], ['Codes compared', ck3.map(x => TR.CODES[x]).join('; ')], ['Existing steel fy (N/mm²)', s.fyE, 'reduced by 10 above 16 mm'], ['Existing steel fu (N/mm²)', s.fuE], ['New steel fy (N/mm²)', s.fyN], ['New steel fu (N/mm²)', s.fuN], ['E (N/mm²)', s.E], ['G (N/mm²)', s.G], ['Unit weight (kN/m³)', s.rho], ['Self-weight allowance (%)', s.swAllow],
      ['γM0', s.gM0], ['γM1', s.gM1], ['γM2 net section', s.gM2], ['γM2 bolts', s.gMb], ['ULS expression', s.combo === '6.10' ? '6.10' : '6.10a / 6.10b'], ['γG,sup', s.gGsup], ['ξ', s.xi], ['γG,inf', s.gGinf], ['γQ', s.gQ],
      ['ψ0 Qa', s.psi.Qa], ['ψ0 Qr', s.psi.Qr, 'not combined with S or W'], ['ψ0 S', s.psi.S], ['ψ0 W', s.psi.W], ['Truss spacing (mm)', s.spacing], ['Support model', s.support === 'frame' ? 'Frame with columns' : 'Pin and roller'], ['Web ends', s.webEnds],
      ['Top chord out-of-plane restraint (mm)', s.topLout], ['Bottom chord out-of-plane restraint (mm)', s.botLout || 'every node', 'assumption, confirm'], ['Purlins: first / spacing / per side', `${s.purlin.first} / ${s.purlin.spacing} / ${s.purlin.perSide}`, s.purlin.custom ? 'custom X: ' + s.purlin.custom : ''],
      ['Deflection limits', `span/${s.deflTot} total, span/${s.deflVar} variable`], ['Bolts', `M${s.bolt.d} ${s.bolt.grade}, p1 ${s.bolt.p1}, e1 ${s.bolt.e1}, packer ${s.bolt.tp}`]];
    rows(ws, r, inp); r += inp.length + 1;
    ws.getCell(r, 1).value = 'Loads (characteristic)'; ws.getCell(r, 1).font = { bold: true, size: 12 }; r++;
    header(ws, r, ['Description', 'Case', 'Value / where']); r++;
    const L = P.loads, sp = (+s.spacing || 0) / 1000;
    L.top.forEach(x => { rows(ws, r, [[`Roof: ${x.desc}`, x.case + (/^G/.test(x.case) && x.stage1 ? ' (State 1)' : ''), `${x.w} kN/m² = ${(x.w * sp).toFixed(2)} kN/m, ${x.basis}, ${x.side || 'both'}`]]); r++; });
    L.bot.forEach(x => { rows(ws, r, [[`Ceiling: ${x.desc}`, x.case + (/^G/.test(x.case) && x.stage1 ? ' (State 1)' : ''), `${x.w} ${x.unit === 'kN/m' ? 'kN/m' : 'kN/m² = ' + (x.w * sp).toFixed(2) + ' kN/m'}${x.x1 !== '' && x.x1 !== undefined ? `, X ${x.x1} to ${x.x2}` : ''}`]]); r++; });
    L.points.forEach(x => { rows(ws, r, [[`Point: ${x.desc}`, x.case, `${x.P} kN at X ${x.x} on the ${x.chord === 'top' ? 'top' : 'bottom'} chord`]]); r++; });
    L.nodal.forEach(x => { rows(ws, r, [[`Node ${x.node}: ${x.desc || ''}`, x.case, `${x.Fy} kN down, ${x.Fx || 0} kN H`]]); r++; });

    // Nodes
    ws = sheet(wb, 'Nodes', [['', 10], ['', 12], ['', 12], ['', 12], ['', 36]]);
    title(ws, P, 'Nodes', 5); header(ws, 3, ['Node', 'X (mm)', 'Y (mm)', 'Support', 'Description']);
    rows(ws, 4, P.nodes.map(n => [n.id, +n.x, +n.y, n.sup || '', n.desc || '']), [null, '0', '0']);

    // Members
    ws = sheet(wb, 'Members', [['', 9], ['', 8], ['', 8], ['', 22], ['', 10], ['', 12], ['', 12], ['', 12], ['', 22], ['', 10], ['', 10], ['', 10], ['', 10], ['', 30]]);
    title(ws, P, 'Members', 14); header(ws, 3, ['Member', 'Node i', 'Node j', 'Group', 'L (mm)', 'Section', 'After splice', 'Splice X', 'Strengthened', 'Lin (mm)', 'Lout (mm)', 'Connection', 'Loss %', 'Note']);
    const cc = OUT.C[cur];
    rows(ws, 4, P.members.map(m => { const row = cc && cc.members.find(x => x.id === m.id); return [m.id, m.i, m.j, m.grp, row ? row.L : null, m.sec, m.sec2 || '', m.spliceX ?? '', m.secS || '', row && row.geo ? row.geo.Lin : null, row && row.geo ? row.geo.Lout : null, m.conn || s.defaultConn, m.loss || '', m.note || '']; }), [null, null, null, null, '0', null, null, '0', null, '0', '0']);

    // Sections
    ws = sheet(wb, 'Sections', [['', 10], ['', 32], ['', 10], ['', 10], ['', 11], ['', 11], ['', 9], ['', 9], ['', 9], ['', 10], ['', 10], ['', 8], ['', 10], ['', 36]]);
    title(ws, P, 'Sections (from nominal dimensions)', 14); header(ws, 3, ['Ref', 'Designation', 'A mm²', 'kg/m', 'Iy cm⁴ (in plane)', 'Iz cm⁴ (out of plane)', 'iy mm', 'iz mm', 'iv mm', 'Wel,top cm³', 'Wel,bot cm³', 'Class (comp.)', 'Aeff mm²', 'Note']);
    rows(ws, 4, P.sections.map(x => { const sc = x.des ? TR.section(x.des, {}) : null; if (!sc || sc.err) return [x.ref, x.des, null, null, null, null, null, null, null, null, null, null, null, sc ? sc.err : '']; const g = sc.g, info = TR.secInfo(P, sc, 0); return [x.ref, x.des, g.A, g.mass, g.Iy / 1e4, g.Iz / 1e4, g.iy, g.iz, g.iv, g.Wtop / 1e3, g.Wbot / 1e3, info.pureC.cls, info.Aeff, x.note || '']; }), [null, null, '0', '0.0', '0', '0', '0.0', '0.0', '0.0', '0', '0', '0', '0']);

    // Per scenario: combinations, forces, checks
    scs.forEach(sc => {
      const c = OUT.C[sc], SC = R.scen[sc], short = { existing: 'Existing', state1: 'State 1', staged: 'Staged', strengthened: 'Strengthened' }[sc];
      ws = sheet(wb, `${short} combos`, [['', 8], ['', 8], ['', 10], ['', 46], ['', 8], ['', 8], ['', 8], ['', 8], ['', 8], ['', 8], ['', 8]], 'FF36689A');
      title(ws, P, `Combinations (${CS[OUT.code || 'EC3'] || 'EN 1993'}): ${TR.SCENARIOS[sc]}`, 11); header(ws, 3, ['Id', 'Type', 'Expression', 'Combination', 'G1', 'G2', 'Gt', 'Qa', 'Qr', 'S', 'W']);
      rows(ws, 4, SC.combos.map(x => [x.id, x.type, x.eq, x.name, x.f.G1, x.f.G2, x.f.Gt, x.f.Qa, x.f.Qr, x.f.S, x.f.W]), [null, null, null, null, '0.000', '0.000', '0.000', '0.000', '0.000', '0.000', '0.000']);

      ws = sheet(wb, `${short} checks`, [['', 9], ['', 18], ['', 30], ['', 6], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 9], ['', 26], ['', 8]], 'FF2F7D4F');
      title(ws, P, `Member checks (${CS[OUT.code || 'EC3'] || 'EN 1993'}): ${TR.SCENARIOS[sc]}`, 19);
      header(ws, 3, ['Member', 'Group', 'Section', 'Class', 'N max kN', 'N min kN', 'M+ kNm', 'M− kNm', '|V| kN', 'Lin mm', 'Lout mm', 'cs', 'ten', 'comp', 'ltb', 'int', 'Util', 'Governing', 'Combo']);
      rows(ws, 4, c.members.map(m => { const u = (x) => m.checks[x] ? m.checks[x].u : null; return [m.id, m.grp, m.des, m.cls, k(m.env.Nmax), k(m.env.Nmin), km(m.env.Mpos), km(m.env.Mneg), k(m.env.V), m.geo ? m.geo.Lin : null, m.geo ? m.geo.Lout : null, u('cs'), u('ten'), u('comp'), u('ltb'), u('int'), m.util, TR.checkName(m.gov), m.govCombo]; }),
        [null, null, null, '0', '0.0', '0.0', '0.0', '0.0', '0.0', '0', '0', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00'], [11, 12, 13, 14, 15, 16]);

      // axial force per ULS combination (for joints)
      const uls = SC.combos.map((x, i) => [x, i]).filter(([x]) => x.type === 'ULS');
      ws = sheet(wb, `${short} N by combo`, [['', 9]].concat(uls.map(() => ['', 9])), 'FF6F6560');
      title(ws, P, `Axial force N (kN, tension +) at member mid-length, each ULS combination: ${TR.SCENARIOS[sc]}`, uls.length + 1);
      header(ws, 3, ['Member'].concat(uls.map(([x]) => x.id)));
      rows(ws, 4, R.topo.mems.filter(mo => c.members.some(m => m.id === mo.m.id)).map(mo => [mo.m.id].concat(uls.map(([, i]) => { const res = SC.res[i].total; const ei = mo.els[Math.floor(mo.els.length / 2)], e = R.topo.els[ei]; return k(TR.elForces(e, res.ef[ei], res.q[ei], e.L / 2).N); }))), [null].concat(uls.map(() => '0.0')));

      if (c.bolts.length) {
        ws = sheet(wb, `${short} bolts`, [['', 9], ['', 10], ['', 10], ['', 10], ['', 10], ['', 10], ['', 10], ['', 10], ['', 8], ['', 14], ['', 14], ['', 14], ['', 8]], 'FF36689A');
        title(ws, P, `Strengthening bolts (Detail 1): ${TR.SCENARIOS[sc]}`, 13);
        header(ws, 3, ['Member', '|V| kN', 'Q cm³', 'I cm⁴', 'q N/mm', 'Pitch mm', 'Bolt kN', 'Resist. kN', 'Util', 'Max pitch min(14t,200)', 'Angle buckling 0.6p1', '15 i_min mm', 'Combo']);
        rows(ws, 4, c.bolts.map(b => [b.mem, k(b.Vmax), b.Q / 1e3, b.I / 1e4, b.q, b.p1, k(b.Fb), k(b.FRd), b.u, b.pOk ? 'OK' : `exceeded (${b.pmax.toFixed(0)})`, b.localU, b.integral ? 'OK' : `exceeded (${b.i15.toFixed(0)})`, b.combo]), [null, '0.0', '0', '0', '0.0', '0', '0.0', '0.0', '0.00', null, '0.00'], [8, 10]);
      }
    });

    // Reactions by case
    ws = sheet(wb, 'Reactions', [['', 12], ['', 10], ['', 12], ['', 12], ['', 12]]);
    title(ws, P, 'Characteristic reactions by load case (existing model; kN, up +)', 5); header(ws, 3, ['Support', 'Case', 'Fx kN', 'Fy kN', 'M kNm']);
    rows(ws, 4, TR.caseReactions(R, 'E').map(x => [x.node, x.case, x.fx, x.fy, x.m]), [null, null, '0.00', '0.00', '0.00']);

    return wb.xlsx.writeBuffer();
  }
  root.TRxlsx = { exportWorkbook };
})(typeof window !== 'undefined' ? window : globalThis);
