/* The Load Takedown spreadsheet. One generator makes both the blank template and a filled-in copy from the app.
 * Everything is a live formula from the yellow input cells, laid out the same way as the app. Needs ExcelJS. */
(function (root) {
  'use strict';
  const LTD = root.LTD;
  const C = { head: 'FF3A2A22', headTxt: 'FFFFFFFF', input: 'FFFFF6D5', inputQ: 'FFF6F0DA', calc: 'FFFFFFFF', tool: 'FFE7F1FB', bad: 'FFFBEBEB', warn: 'FFF9EEDA', grey: 'FFE6E6E6', sub: 'FFF3ECE7', accent: 'FF9A5B3F' };
  const thin = { style: 'thin', color: { argb: 'FFD0C8C2' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const R0 = 4; // first data row on member-based sheets

  function col(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function head(cell, txt) {
    cell.value = txt;
    cell.font = { bold: true, color: { argb: C.headTxt }, size: 9 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.head } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = border;
  }
  function fillc(cell, argb) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; cell.border = border; }
  function fx(cell, formula, fmt) { cell.value = { formula }; if (fmt) cell.numFmt = fmt; cell.border = border; }
  function esc(s) { return String(s || '').replace(/&/g, '&&'); }

  /**
   * @param project LTD project or null for a blank template
   * @param results LTD.calculate(project) or null
   */
  async function exportWorkbook(project, results) {
    const ExcelJS = root.ExcelJS;
    const blank = !project;
    const P = project || LTD.newProject();
    if (blank) { P.levels = []; P.meta.date = ''; }
    const s = P.settings, m = P.meta;
    const NL = Math.max(20, P.levels.length + 5);
    const NM = Math.max(150, P.members.length + 50);
    const NX = Math.max(100, (P.extras || []).length + 50);
    const RL = R0 + NM - 1; // last member row
    const wb = new ExcelJS.Workbook();
    wb.creator = 'TPS Structures Ltd (Software tools division)'; wb.company = 'TPS Structures Ltd'; wb.title = 'Load Takedown'; wb.description = '© 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.'; wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };

    const notes = [];

    // ---------------- Guide ----------------
    const wg = wb.addWorksheet('Guide', { properties: { tabColor: { argb: C.accent } } });
    wg.columns = [{ width: 4 }, { width: 22 }, { width: 16 }, { width: 80 }];
    const g = (t, st) => { const r = wg.addRow(['', t]); wg.mergeCells(r.number, 2, r.number, 4); r.getCell(2).alignment = { wrapText: true, vertical: 'top' }; if (st) r.getCell(2).font = st; if (String(t).length > 120) r.height = 30; return r; };
    g('LOAD TAKEDOWN SPREADSHEET', { bold: true, size: 16, color: { argb: C.accent } });
    g('Ascenditur Ltd. Same method and layout as the Load Takedown app. Every result is a live formula from the yellow input cells.', { italic: true });
    g('');
    g('Where everything is', { bold: true, size: 12 });
    wg.getColumn(3).width = 16; wg.getColumn(4).width = 70;
    const gm = (sheet, you, what, fill) => { const r = wg.addRow(['', sheet, you, what]); r.getCell(2).font = { bold: true }; if (fill) r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }; r.getCell(4).alignment = { wrapText: true, vertical: 'top' }; };
    { const r = wg.addRow(['', 'Sheet', 'You', 'What it is']); [2, 3, 4].forEach(c => head(r.getCell(c), r.getCell(c).value)); }
    wg.getColumn(2).width = 22;
    gm('1  Project', 'Type', 'Title block, load factors, contingency, live load reduction, density, piles, bearing.', 'FFFFE9A8');
    gm('2  Levels', 'Type', 'Levels from the top down with datums. "Same as" makes a typical floor.', 'FFFFE9A8');
    gm('3  Members', 'Type', 'One row per column or wall: reference, type, size, run (top / bottom level).', 'FFFFE9A8');
    gm('4  Loads', 'Type', 'Floor reactions, Dead and Live (kN unfactored), one row per member, levels across. Paste from RAM / Tekla / Excel.', 'FFFFE9A8');
    gm('5  Extra loads', 'Type', 'Named loads such as a water tank or transfer, added at a level.', 'FFFFE9A8');
    gm('Takedown', 'Read', 'THE PRESENTATION SHEET. Per member: Floor Dead | Live, Cumulative Dead | Live, SLS | ULS, levels across, base loads on the right.', 'FFE9D3C5');
    gm('Summary', 'Read', 'Base loads per member, kN/m for walls, piles, pad size, min. column size and automatic check flags.', 'FFE9D3C5');
    gm('Floor totals', 'Read', 'Floor loads per level and equivalent horizontal forces for the stability calc.', 'FFE9D3C5');
    gm('Revisions', 'Type', 'Revision history (add a row at each issue) and base loads against the last issue.', 'FFE9D3C5');
    gm('Reactions compare', 'Paste', 'Paste a new RAM / Tekla export to see what changed against the Loads sheet.', 'FFE9D3C5');
    gm('Grey tabs', 'Leave', 'Working sheets (Floor loads, Cum, SLS, ULS). Formulas only.', 'FFDDDDDD');
    g('');
    g('Yellow cells are the only cells you type in. Grey cells on Loads are outside a member\'s run or follow a typical floor, and are ignored. Do not insert or delete columns. Add members in the next empty row (room for ' + NM + ' members and ' + NL + ' levels).', { italic: true });
    g('Method: floor load = (reaction + extras) × (1 + contingency). Self-weight = area × density × lift below. Live load can be reduced by EC1 6.2.2(2) αn or a flat %. ULS = Eq 6.10, or the more onerous of 6.10a / 6.10b.', { italic: true, color: { argb: 'FF6F6560' } });
    g('');
    g('Load Takedown v1.0 · © 2026 TPS Structures Ltd', { color: { argb: 'FFB8AEA8' }, size: 7 });

    // ---------------- Project ----------------
    const wp = wb.addWorksheet('Project', { properties: { tabColor: { argb: C.accent } } });
    wp.columns = [{ width: 52 }, { width: 22 }, { width: 10 }, { width: 50 }, { width: 2 }, { width: 6, hidden: true }];
    wp.addRow(['LOAD TAKEDOWN']).font = { bold: true, size: 14, color: { argb: C.accent } };
    wp.addRow([]);
    const metaRows = [['Project', m.title], ['Job no.', m.jobNo], ['Block / element', m.block], ['Calc reference', m.ref], ['Calcs by', m.calcBy], ['Checked by', m.checkedBy], ['Date', m.date], ['Revision', m.revision], ['Notes', m.notes]];
    metaRows.forEach(r => { const row = wp.addRow(r); row.getCell(1).font = { bold: true }; fillc(row.getCell(2), C.input); if (r[0] === 'Revision') { row.getCell(3).value = 'History on the Revisions sheet'; row.getCell(3).font = { italic: true, color: { argb: 'FF6F6560' } }; } });
    wp.addRow([]);
    const hdr = wp.addRow(['Design parameter', 'Value', 'Unit', 'Notes']); hdr.eachCell(c => head(c, c.value));
    const rules = Object.assign(LTD.defaultRules(), s.rules || {});
    const params = [
      ['p_gG', 'Partial factor on permanent actions, γG', s.gG, '', 'BS EN 1990 Table A1.2(B)'],
      ['p_gQ', 'Partial factor on variable actions, γQ', s.gQ, '', ''],
      ['p_combo', 'Load combination', s.combo === '6.10ab' ? 'Eq 6.10a/b' : 'Eq 6.10', '', 'Eq 6.10a/b = more onerous of 6.10a and 6.10b', ['Eq 6.10', 'Eq 6.10a/b']],
      ['p_xi', 'Reduction factor ξ (6.10b)', s.xi, '', ''],
      ['p_psi0', 'ψ0 for live load (6.10a)', s.psi0, '', ''],
      ['p_contG', 'Contingency on dead floor loads', s.contG, '%', 'Not applied to self-weight'],
      ['p_contQ', 'Contingency on live floor loads', s.contQ, '%', ''],
      ['p_density', 'Self-weight density', s.density, 'kN/m³', ''],
      ['p_llr', 'Live load reduction', s.llrMode === 'ec1' ? 'EC1 αn' : s.llrMode === 'percent' ? 'Flat %' : 'None', '', 'EC1 αn = BS EN 1991-1-1 6.2.2(2) eq 6.2', ['None', 'EC1 αn', 'Flat %']],
      ['p_llrPct', 'Flat reduction (if Flat %)', s.llrPercent, '%', ''],
      ['p_llrPsi', 'ψ0 for αn (if EC1 αn)', s.llrPsi0, '', ''],
      ['p_baseLift', 'Member length below lowest level', s.baseLift, 'm', 'Down to pile cap / foundation'],
      ['p_bearing', 'Allowable bearing pressure (SLS)', s.bearing, 'kPa', 'Pad side = √(SLS / bearing)'],
      ['p_colStress', 'Stress for min. square column size', s.colStress, 'N/mm²', '√(ULS / stress)'],
      ['p_theta0', 'EHF θ0', s.theta0, 'rad', 'BS EN 1992-1-1 5.2'],
      ['p_alphaH', 'EHF αh', s.alphaH, '', '1 = no reduction'],
      ['p_alphaM', 'EHF αm', s.alphaM, '', '1 = no reduction']
    ];
    const piles = (s.piles && s.piles.length ? s.piles : [{ name: 'Pile 1', cap: 0 }]).slice(0, 4);
    while (piles.length < 2) piles.push({ name: 'Pile ' + (piles.length + 1), cap: 0 });
    piles.forEach((pl, i) => params.push(['p_pile' + i, (pl.name || 'Pile ' + (i + 1)) + ' working capacity (rename in column D)', pl.cap > 0 ? +pl.cap : null, 'kN', pl.name || 'Pile ' + (i + 1)]));
    params.push(['p_rOutlier', 'Check: flag a floor load above the average of the other floors ×', rules.outlierHigh, '', 'Automatic checks on Summary']);
    params.push(['p_rStress', 'Check: flag base column ULS stress above', rules.colStressMax, 'N/mm²', '']);
    params.push(['p_rWall', 'Check: flag wall SLS line load above', rules.wallMax, 'kN/m', '']);
    params.push(['p_rPile', 'Check: flag pile group larger than', rules.pileMax, 'piles', '']);
    const pileNameRef = [];
    params.forEach(pr => {
      const row = wp.addRow([pr[1], pr[2], pr[3], pr[4]]);
      fillc(row.getCell(2), C.input);
      if (pr[5]) {
        // text dropdown in B, the numeric code the formulas use sits in hidden column F
        wp.dataValidations.add(`B${row.number}`, { type: 'list', allowBlank: false, formulae: ['"' + pr[5].join(',') + '"'] });
        row.getCell(6).value = { formula: pr[5].map((o, k) => k === 0 ? '' : `IF(B${row.number}="${o}",${pr[0] === 'p_combo' ? k + 1 : k},`).join('') + (pr[0] === 'p_combo' ? '1' : '0') + ')'.repeat(pr[5].length - 1) };
        wb.definedNames.add(`Project!$F$${row.number}`, pr[0]);
      } else wb.definedNames.add(`Project!$B$${row.number}`, pr[0]);
      if (/^p_pile/.test(pr[0])) { fillc(row.getCell(4), C.input); pileNameRef.push(`Project!$D$${row.number}`); }
    });
    const thRow = wp.addRow(['EHF θi = θ0 · αh · αm', null, 'rad', '']);
    fx(thRow.getCell(2), 'p_theta0*p_alphaH*p_alphaM', '0.00000');
    wb.definedNames.add(`Project!$B$${thRow.number}`, 'p_theta');

    // ---------------- Levels ----------------
    const wl = wb.addWorksheet('Levels', { views: [{ state: 'frozen', ySplit: 1 }] });
    wl.columns = [{ width: 6 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 8 }];
    ['#', 'Level (top down)', 'Datum (m)', 'Lift below (m)', 'Same as (typical floor)'].forEach((t, i) => head(wl.getCell(1, i + 1), t));
    wl.getCell('F1').value = 'Levels used'; wl.getCell('F1').font = { bold: true };
    fx(wl.getCell('G1'), `COUNTA(B2:B${NL + 1})`, '0');
    wb.definedNames.add('Levels!$G$1', 'p_nLev');
    wb.definedNames.add(`Levels!$B$2:$B$${NL + 1}`, 'LvName');
    for (let j = 1; j <= NL; j++) {
      const r = j + 1; const lv = P.levels[j - 1];
      wl.getCell(r, 1).value = j;
      wl.getCell(r, 2).value = lv ? lv.name : null; fillc(wl.getCell(r, 2), C.input);
      wl.getCell(r, 3).value = lv && lv.datum !== null && lv.datum !== '' ? +lv.datum : null; fillc(wl.getCell(r, 3), C.input); wl.getCell(r, 3).numFmt = '0.000';
      fx(wl.getCell(r, 4), `IF(B${r}="","",IF(B${r + 1}="",p_baseLift,MAX(0,C${r}-C${r + 1})))`, '0.000');
      const sa = lv && lv.sameAs ? P.levels.find(x => x.id === lv.sameAs) : null;
      wl.getCell(r, 5).value = sa ? sa.name : null; fillc(wl.getCell(r, 5), C.input);
    }
    wl.dataValidations.add(`E2:E${NL + 1}`, { type: 'list', allowBlank: true, formulae: [`$B$2:$B$${NL + 1}`] });
    wl.getCell(`B${NL + 3}`).value = 'Same as: leave blank for a unique floor. Pick a level to make this a typical floor that uses that level\'s loads (its own cells on the Loads sheet turn grey and are ignored). Clear it to make the level unique again.';
    wl.getCell(`B${NL + 3}`).font = { italic: true, size: 9, color: { argb: 'FF6F6560' } };
    wl.addConditionalFormatting({ ref: `C3:C${NL + 1}`, rules: [{ type: 'expression', formulae: [`AND(B3<>"",C3>C2)`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.bad } } } }] });
    const lvName = (j) => `Levels!$B$${j + 1}`, lvLift = (j) => `Levels!$D$${j + 1}`;

    // ---------------- Members ----------------
    const wm = wb.addWorksheet('Members', { views: [{ state: 'frozen', ySplit: 3, xSplit: 1 }] });
    const mcols = [['Ref', 8], ['Type', 9], ['Shape', 7], ['b / Ø / t (mm)', 10], ['d / length (mm)', 10], ['Self-weight', 9], ['Grid', 9], ['Top level (blank = top)', 11], ['Bottom level (blank = lowest)', 11], ['Size change from level', 11], ['b2 (mm)', 8], ['d2 (mm)', 8], ['Notes', 34],
      ['Area (m²)', 9], ['Area 2 (m²)', 9], ['Top #', 6], ['Bottom #', 7], ['Change #', 7], ['Wall length (m)', 8], ['SW on', 6]];
    wm.columns = mcols.map(c => ({ width: c[1] }));
    wm.getCell('A1').value = 'MEMBERS'; wm.getCell('A1').font = { bold: true, size: 12, color: { argb: C.accent } };
    wm.getCell('D1').value = 'Type in the yellow cells. One row per member. Leave Top / Bottom blank for full height.'; wm.getCell('D1').font = { italic: true, size: 9 };
    mcols.forEach((c, i) => head(wm.getCell(3, i + 1), c[0]));
    const li = LTD.levelIndex(P);
    for (let i = 0; i < NM; i++) {
      const r = R0 + i; const mb = P.members[i];
      const row = wm.getRow(r);
      if (mb) {
        const [top, bot] = LTD.memberRange(P, mb, li);
        const st = (mb.stages || [])[0];
        if ((mb.stages || []).length > 1) notes.push(`${mb.ref}: only the first of ${mb.stages.length} size changes fits the spreadsheet.`);
        row.values = [mb.ref, mb.type === 'wall' ? 'Wall' : 'Column', mb.shape === 'circ' && mb.type !== 'wall' ? 'Circ' : 'Rect', +mb.b || 0, +mb.d || 0, mb.sw === false ? 'No' : 'Yes', mb.grid || '',
          top === 0 ? null : P.levels[top].name, bot === P.levels.length - 1 ? null : P.levels[bot].name,
          st ? (P.levels[li[st.fromLevel]] || {}).name || null : null, st ? +st.b : null, st ? +st.d : null, mb.notes || null];
      }
      for (let c = 1; c <= 13; c++) fillc(row.getCell(c), C.input);
      fx(row.getCell(14), `IF($A${r}="","",IF($C${r}="Circ",PI()*($D${r}/1000)^2/4,$D${r}*$E${r}/1000000))`, '0.0000');
      fx(row.getCell(15), `IF($A${r}="","",IF($J${r}="",$N${r},IF($C${r}="Circ",PI()*($K${r}/1000)^2/4,$K${r}*$L${r}/1000000)))`, '0.0000');
      fx(row.getCell(16), `IF($A${r}="","",IF($H${r}="",1,MATCH($H${r},LvName,0)))`, '0');
      fx(row.getCell(17), `IF($A${r}="","",IF($I${r}="",p_nLev,MATCH($I${r},LvName,0)))`, '0');
      fx(row.getCell(18), `IF($J${r}="",9999,MATCH($J${r},LvName,0))`, '0');
      fx(row.getCell(19), `IF($B${r}="Wall",$E${r}/1000,"")`, '0.000');
      fx(row.getCell(20), `IF($F${r}="No",0,1)`, '0');
      for (let c = 14; c <= 20; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F1EF' } };
    }
    for (let c = 14; c <= 20; c++) wm.getColumn(c).hidden = true;
    const dv = (ws, ref, list) => ws.dataValidations.add(ref, { type: 'list', allowBlank: true, formulae: [list] });
    dv(wm, `B${R0}:B${RL}`, '"Column,Wall"'); dv(wm, `C${R0}:C${RL}`, '"Rect,Circ"'); dv(wm, `F${R0}:F${RL}`, '"Yes,No"');
    ['H', 'I', 'J'].forEach(c => dv(wm, `${c}${R0}:${c}${RL}`, `Levels!$B$2:$B$${NL + 1}`));
    wm.addConditionalFormatting({ ref: `A${R0}:A${RL}`, rules: [{ type: 'expression', formulae: [`AND(A${R0}<>"",COUNTIF($A$${R0}:$A$${RL},A${R0})>1)`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.bad } } } }] });
    const inrun = (r, j) => `AND(Members!$A${r}<>"",${j}>=Members!$P${r},${j}<=Members!$Q${r})`;
    const refCell = (ws, r) => { fx(ws.getCell(r, 1), `IF(Members!$A${r}="","",Members!$A${r})`); fx(ws.getCell(r, 2), `IF(Members!$A${r}="","",Members!$B${r})`); };

    // ---------------- Loads (input) ----------------
    const wd = wb.addWorksheet('Loads', { views: [{ state: 'frozen', ySplit: 3, xSplit: 2 }] });
    wd.getColumn(1).width = 8; wd.getColumn(2).width = 8;
    wd.getCell('A1').value = 'LOADS: floor reactions, Dead and Live, unfactored kN. Rows match the Members sheet. Grey = not used (outside the member\'s run, or a typical floor).'; wd.getCell('A1').font = { bold: true, color: { argb: C.accent } };
    head(wd.getCell(2, 1), 'Member'); head(wd.getCell(2, 2), 'Type'); head(wd.getCell(3, 1), ''); head(wd.getCell(3, 2), '');
    const gC = (j) => 3 + 2 * (j - 1), qC = (j) => 4 + 2 * (j - 1);
    for (let j = 1; j <= NL; j++) {
      wd.mergeCells(2, gC(j), 2, qC(j));
      head(wd.getCell(2, gC(j)), null); fx(wd.getCell(2, gC(j)), `IF(${lvName(j)}="","",${lvName(j)}&IF(Levels!$E$${j + 1}<>""," = "&Levels!$E$${j + 1},""))`);
      head(wd.getCell(3, gC(j)), 'Dead'); head(wd.getCell(3, qC(j)), 'Live');
      wd.getColumn(gC(j)).width = 8; wd.getColumn(qC(j)).width = 8;
      if (!blank && j > P.levels.length) { wd.getColumn(gC(j)).hidden = true; wd.getColumn(qC(j)).hidden = true; }
    }
    for (let i = 0; i < NM; i++) {
      const r = R0 + i; const mb = P.members[i]; refCell(wd, r);
      const L = mb ? (P.loads[mb.id] || {}) : {};
      for (let j = 1; j <= NL; j++) {
        const lv = P.levels[j - 1]; const v = lv ? L[lv.id] : null;
        const cg = wd.getCell(r, gC(j)), cq = wd.getCell(r, qC(j));
        if (v && v.g !== '' && v.g !== undefined && +v.g !== 0) cg.value = +v.g;
        if (v && v.q !== '' && v.q !== undefined && +v.q !== 0) cq.value = +v.q;
        fillc(cg, C.input); fillc(cq, C.inputQ); cg.numFmt = cq.numFmt = '0.##';
      }
    }
    const lastLoadCol = col(qC(NL));
    wd.addConditionalFormatting({ ref: `C${R0}:${lastLoadCol}${RL}`, rules: [
      { type: 'expression', priority: 1, formulae: [`OR(Members!$A${R0}="",INT((COLUMN()-3)/2)+1<Members!$P${R0},INT((COLUMN()-3)/2)+1>Members!$Q${R0})`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.grey } } } },
      { type: 'expression', priority: 2, formulae: [`INDEX(Levels!$E$2:$E$${NL + 1},INT((COLUMN()-3)/2)+1)<>""`], style: { fill: { type: 'pattern', pattern: 'lightGray', fgColor: { argb: 'FFBBBBBB' }, bgColor: { argb: 'FFE6E6E6' } }, font: { color: { argb: 'FF999999' } } } },
      { type: 'cellIs', priority: 3, operator: 'equal', formulae: ['1'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.warn } } } }
    ] });

    // ---------------- Extra loads ----------------
    const wx = wb.addWorksheet('Extra loads');
    wx.columns = [{ width: 10 }, { width: 12 }, { width: 40 }, { width: 10 }, { width: 10 }];
    wx.getCell('A1').value = 'NAMED EXTRA LOADS (unfactored, kN) - added to the floor reaction at that level'; wx.getCell('A1').font = { bold: true, color: { argb: C.accent } };
    ['Member ref', 'Level', 'Description', 'Dead (kN)', 'Live (kN)'].forEach((t, i) => head(wx.getCell(3, i + 1), t));
    for (let i = 0; i < NX; i++) {
      const r = R0 + i; const x = (P.extras || [])[i];
      if (x) { const mb = P.members.find(mm => mm.id === x.memberId); wx.getRow(r).values = [mb ? mb.ref : '', (P.levels[li[x.levelId]] || {}).name || '', x.desc || '', +x.g || 0, +x.q || 0]; }
      for (let c = 1; c <= 5; c++) fillc(wx.getCell(r, c), C.input);
    }
    const XR = R0 + NX - 1;
    dv(wx, `A${R0}:A${XR}`, `Members!$A$${R0}:$A$${RL}`); dv(wx, `B${R0}:B${XR}`, `Levels!$B$2:$B$${NL + 1}`);
    const xA = `'Extra loads'!$A$${R0}:$A$${XR}`, xB = `'Extra loads'!$B$${R0}:$B$${XR}`, xD = `'Extra loads'!$D$${R0}:$D$${XR}`, xE = `'Extra loads'!$E$${R0}:$E$${XR}`;

    // ---------------- Floor loads (Gk, Qk incl. contingency, self-weight) ----------------
    const wf = wb.addWorksheet('Floor loads', { views: [{ state: 'frozen', ySplit: 3, xSplit: 2 }] });
    wf.getColumn(1).width = 8; wf.getColumn(2).width = 8;
    const fG = (j) => 2 + j, fQ = (j) => 3 + NL + j, fS = (j) => 4 + 2 * NL + j;
    wf.getCell('A1').value = 'FLOOR LOADS AT EACH LEVEL (kN): reactions + extras with contingency, and self-weight of the lift below'; wf.getCell('A1').font = { bold: true, color: { argb: C.accent } };
    head(wf.getCell(2, 1), 'Member'); head(wf.getCell(2, 2), 'Type');
    [[fG, 'Gk floor (incl. contingency)'], [fQ, 'Qk floor (incl. contingency)'], [fS, 'Self-weight of lift below']].forEach(([fn, t]) => {
      wf.mergeCells(1, fn(1), 1, fn(NL)); wf.getCell(1, fn(1)).value = t; wf.getCell(1, fn(1)).font = { bold: true }; wf.getCell(1, fn(1)).alignment = { horizontal: 'center' };
      for (let j = 1; j <= NL; j++) { head(wf.getCell(2, fn(j)), null); fx(wf.getCell(2, fn(j)), `IF(${lvName(j)}="","",${lvName(j)})`); wf.getColumn(fn(j)).width = 8; }
    });
    for (let i = 0; i < NM; i++) {
      const r = R0 + i; refCell(wf, r);
      for (let j = 1; j <= NL; j++) {
        const srcI = `IFERROR(MATCH(Levels!$E$${j + 1},LvName,0),${j})`, LDr = `Loads!$C${r}:$${lastLoadCol}${r}`;
        fx(wf.getCell(r, fG(j)), `IF(${inrun(r, j)},(N(INDEX(${LDr},2*${srcI}-1))+SUMIFS(${xD},${xA},Members!$A${r},${xB},${lvName(j)}))*(1+p_contG/100),0)`, '0.0;-0.0;""');
        fx(wf.getCell(r, fQ(j)), `IF(${inrun(r, j)},(N(INDEX(${LDr},2*${srcI}))+SUMIFS(${xE},${xA},Members!$A${r},${xB},${lvName(j)}))*(1+p_contQ/100),0)`, '0.0;-0.0;""');
        fx(wf.getCell(r, fS(j)), `IF(${inrun(r, j)},Members!$T${r}*p_density*${lvLift(j)}*IF(${j}>=Members!$R${r},Members!$O${r},Members!$N${r}),0)`, '0.0;-0.0;""');
      }
    }

    // ---------------- Cumulative sheets ----------------
    const cumSheet = (name, title, formula) => {
      const w = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3, xSplit: 2 }] });
      w.getColumn(1).width = 8; w.getColumn(2).width = 8;
      w.getCell('A1').value = title; w.getCell('A1').font = { bold: true, color: { argb: C.accent } };
      head(w.getCell(2, 1), 'Member'); head(w.getCell(2, 2), 'Type');
      for (let j = 1; j <= NL; j++) { head(w.getCell(2, 2 + j), null); fx(w.getCell(2, 2 + j), `IF(${lvName(j)}="","",${lvName(j)})`); w.getColumn(2 + j).width = 9; }
      for (let i = 0; i < NM; i++) { const r = R0 + i; refCell(w, r); for (let j = 1; j <= NL; j++) fx(w.getCell(r, 2 + j), `IF(${inrun(r, j)},${formula(r, j)},"")`, '0.0'); }
      return w;
    };
    const fl = (fn, r, j) => `'Floor loads'!$${col(fn(1))}${r}:${col(fn(j))}${r}`;
    cumSheet('Cum Gk', 'CUMULATIVE ΣGk (kN) in the lift below each level, including self-weight', (r, j) => `SUM(${fl(fG, r, j)})+SUM(${fl(fS, r, j)})`);
    cumSheet('Cum Qk', 'CUMULATIVE ΣQk (kN) in the lift below each level, after imposed load reduction', (r, j) => {
      const rng = fl(fQ, r, j), n = `COUNTIF(${rng},">0")`;
      return `SUM(${rng})*IF(p_llr=1,IF(${n}<=2,1,(2+(${n}-2)*p_llrPsi)/${n}),IF(p_llr=2,1-p_llrPct/100,1))`;
    });
    const cg = (r, j) => `'Cum Gk'!${col(2 + j)}${r}`, cq = (r, j) => `'Cum Qk'!${col(2 + j)}${r}`;
    cumSheet('SLS', 'SLS = ΣGk + ΣQk (kN)', (r, j) => `${cg(r, j)}+${cq(r, j)}`);
    cumSheet('ULS', 'ULS (kN): Eq 6.10, or the more onerous of 6.10a / 6.10b (see Project sheet)', (r, j) => `IF(p_combo=2,MAX(p_gG*${cg(r, j)}+p_psi0*p_gQ*${cq(r, j)},p_xi*p_gG*${cg(r, j)}+p_gQ*${cq(r, j)}),p_gG*${cg(r, j)}+p_gQ*${cq(r, j)})`);

    // ---------------- Summary ----------------
    const ws = wb.addWorksheet('Summary', { views: [{ state: 'frozen', ySplit: 3, xSplit: 1 }], properties: { tabColor: { argb: C.accent } } });
    const scols = [['Member', 8], ['Type', 8], ['Grid', 8], ['Size (mm)', 11], ['Top', 7], ['Bottom', 7], ['Base Dead (kN)', 10], ['Base Live (kN)', 10], ['Base SLS (kN)', 10], ['Base ULS (kN)', 10], ['Wall SLS (kN/m)', 9], ['Wall ULS (kN/m)', 9]];
    piles.forEach((pl, i) => scols.push([null, 10]));
    scols.push(['Pad side (m)', 8], ['Min sq. col (mm)', 9], ['Automatic check flags', 60], ['App ULS (kN)', 10], ['Diff (kN)', 8]);
    ws.columns = scols.map(c => ({ width: c[1] }));
    ws.getCell('A1').value = 'SUMMARY OF BASE LOADS'; ws.getCell('A1').font = { bold: true, size: 12, color: { argb: C.accent } };
    scols.forEach((c, i) => head(ws.getCell(3, i + 1), c[0]));
    piles.forEach((pl, i) => fx(ws.getCell(3, 13 + i), `${pileNameRef[i]}&" no."`));
    const cP = 13 + piles.length; // pad col index
    const cFlag = cP + 2, cApp = cP + 3, cDiff = cP + 4;
    const lastCum = col(2 + NL);
    for (let i = 0; i < NM; i++) {
      const r = R0 + i; const row = ws.getRow(r);
      const A = `$A${r}`, M = (c) => `Members!$${c}${r}`;
      fx(row.getCell(1), `IF(${M('A')}="","",${M('A')})`);
      fx(row.getCell(2), `IF(${A}="","",${M('B')})`);
      fx(row.getCell(3), `IF(${A}="","",${M('G')}&"")`);
      fx(row.getCell(4), `IF(${A}="","",IF(${M('C')}="Circ","Ø"&${M('D')},${M('D')}&" x "&${M('E')}))`);
      fx(row.getCell(5), `IF(${A}="","",INDEX(LvName,${M('P')}))`);
      fx(row.getCell(6), `IF(${A}="","",INDEX(LvName,${M('Q')}))`);
      const base = (sh) => `IF(${A}="","",INDEX('${sh}'!$C${r}:$${lastCum}${r},${M('Q')}))`;
      fx(row.getCell(7), base('Cum Gk'), '0.0'); fx(row.getCell(8), base('Cum Qk'), '0.0'); fx(row.getCell(9), base('SLS'), '0.0'); fx(row.getCell(10), base('ULS'), '0.0');
      fx(row.getCell(11), `IF(AND(${A}<>"",${M('B')}="Wall"),IF(N(${M('S')})>0,I${r}/${M('S')},""),"")`, '0.0');
      fx(row.getCell(12), `IF(AND(${A}<>"",${M('B')}="Wall"),IF(N(${M('S')})>0,J${r}/${M('S')},""),"")`, '0.0');
      piles.forEach((pl, k) => fx(row.getCell(13 + k), `IF(OR(${A}="",p_pile${k}<=0),"",ROUNDUP(I${r}/p_pile${k}-0.000000001,0))`, '0'));
      fx(row.getCell(cP), `IF(OR(${A}="",p_bearing<=0),"",SQRT(I${r}/p_bearing))`, '0.00');
      fx(row.getCell(cP + 1), `IF(OR(${A}="",p_colStress<=0),"",SQRT(J${r}*1000/p_colStress))`, '0');
      const Gb = `'Floor loads'!$${col(fG(1))}${r}:$${col(fG(NL))}${r}`, Qb = `'Floor loads'!$${col(fQ(1))}${r}:$${col(fQ(NL))}${r}`;
      const Lrow = `Loads!$C${r}:$${lastLoadCol}${r}`;
      const areaBase = `IF(${M('Q')}>=${M('R')},${M('O')},${M('N')})`;
      const flag = [
        [`COUNTIF(Members!$A$${R0}:$A$${RL},${A})>1`, '"R01 duplicate ref; "'],
        [`AND(${M('T')}=1,OR(N(${M('D')})=0,AND(${M('C')}<>"Circ",N(${M('E')})=0)))`, '"R02 no section size; "'],
        [`SUMPRODUCT((${Qb}>${Gb})*(${Gb}>0)*(${Qb}>5))>0`, '"R04 Qk > Gk on "&SUMPRODUCT((' + Qb + '>' + Gb + ')*(' + Gb + '>0)*(' + Qb + '>5))&" floor(s), swapped?; "'],
        [`COUNTIF(${Lrow},1)>0`, '"R05 placeholder 1 kN; "'],
        [`AND(COUNTIF(${Gb},">0")>=3,IFERROR(MAX(${Gb})/((SUM(${Gb})-MAX(${Gb}))/(COUNTIF(${Gb},">0")-1)),0)>p_rOutlier)`, '"R06 floor load "&TEXT(MAX(' + Gb + ')/((SUM(' + Gb + ')-MAX(' + Gb + '))/(COUNTIF(' + Gb + ',">0")-1)),"0.0")&"x the other floors; "'],
        [`SUM(${Lrow})+SUMIFS(${xD},${xA},${A})+SUMIFS(${xE},${xA},${A})=0`, '"R09 no loads; "'],
        [`AND(${M('B')}="Column",N(${areaBase})>0,IFERROR(J${r}/(${areaBase}*1000),0)>p_rStress)`, '"R13 base stress "&TEXT(J' + r + '/(' + areaBase + '*1000),"0.0")&" N/mm2; "'],
        [`AND(${M('B')}="Wall",N(K${r})>p_rWall)`, '"R14 high wall line load; "'],
        [`MAX(${piles.map((pl, k) => `N(${col(13 + k)}${r})`).join(',')})>p_rPile`, '"R15 large pile group; "']
      ];
      fx(row.getCell(cFlag), `IF(${A}="","",TRIM(${flag.map(([c, t]) => `IF(${c},${t},"")`).join('&')}))`);
      row.getCell(cFlag).alignment = { wrapText: true };
      const res = results && P.members[i] ? results.members[P.members[i].id] : null;
      if (res) row.getCell(cApp).value = Math.round(res.baseULS * 1000) / 1000;
      fillc(row.getCell(cApp), C.tool); row.getCell(cApp).numFmt = '0.0';
      fx(row.getCell(cDiff), `IF(OR(${A}="",${col(cApp)}${r}=""),"",J${r}-${col(cApp)}${r})`, '0.000');
    }
    ws.addConditionalFormatting({ ref: `${col(cFlag)}${R0}:${col(cFlag)}${RL}`, rules: [{ type: 'expression', formulae: [`LEN(${col(cFlag)}${R0})>0`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.warn } } } }] });
    ws.addConditionalFormatting({ ref: `${col(cDiff)}${R0}:${col(cDiff)}${RL}`, rules: [{ type: 'expression', formulae: [`AND(ISNUMBER(${col(cDiff)}${R0}),ABS(${col(cDiff)}${R0})>0.05)`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.bad } } } }] });
    ws.getCell('D1').value = { formula: `COUNTIF(${col(cFlag)}${R0}:${col(cFlag)}${RL},"?*")&" member(s) with check flags"` }; ws.getCell('D1').font = { bold: true, color: { argb: 'FFB7791F' } };

    // ---------------- Floor totals / EHF ----------------
    const wt = wb.addWorksheet('Floor totals');
    const tcols = [['Level', 10], ['Datum (m)', 9], ['ΣGk floor (kN)', 11], ['Σ self-weight (kN)', 11], ['ΣQk floor (kN)', 11], ['Floor SLS (kN)', 11], ['Floor ULS (kN)', 11], ['Cumulative ULS (kN)', 12], ['θi', 9], ['EHF Hi (kN)', 10], ['App EHF (kN)', 10]];
    wt.columns = tcols.map(c => ({ width: c[1] }));
    wt.getCell('A1').value = 'FLOOR TOTALS AND EQUIVALENT HORIZONTAL FORCES (BS EN 1992-1-1 5.2). No imposed load reduction.'; wt.getCell('A1').font = { bold: true, color: { argb: C.accent } };
    tcols.forEach((c, i) => head(wt.getCell(3, i + 1), c[0]));
    for (let j = 1; j <= NL; j++) {
      const r = 3 + j; const row = wt.getRow(r);
      const sumc = (c) => `SUM('Floor loads'!$${col(c)}$${R0}:$${col(c)}$${RL})`;
      fx(row.getCell(1), `IF(${lvName(j)}="","",${lvName(j)})`);
      fx(row.getCell(2), `IF(A${r}="","",Levels!$C$${j + 1})`, '0.000');
      fx(row.getCell(3), `IF(A${r}="","",${sumc(fG(j))})`, '0.0'); fx(row.getCell(4), `IF(A${r}="","",${sumc(fS(j))})`, '0.0'); fx(row.getCell(5), `IF(A${r}="","",${sumc(fQ(j))})`, '0.0');
      fx(row.getCell(6), `IF(A${r}="","",C${r}+D${r}+E${r})`, '0.0');
      fx(row.getCell(7), `IF(A${r}="","",IF(p_combo=2,MAX(p_gG*(C${r}+D${r})+p_psi0*p_gQ*E${r},p_xi*p_gG*(C${r}+D${r})+p_gQ*E${r}),p_gG*(C${r}+D${r})+p_gQ*E${r}))`, '0.0');
      fx(row.getCell(8), j === 1 ? `IF(A${r}="","",G${r})` : `IF(A${r}="","",N(H${r - 1})+G${r})`, '0.0');
      fx(row.getCell(9), `IF(A${r}="","",p_theta)`, '0.00000');
      fx(row.getCell(10), `IF(A${r}="","",I${r}*G${r})`, '0.00');
      const f = results && results.floors[j - 1];
      if (f) row.getCell(11).value = Math.round(f.ehf * 1000) / 1000;
      fillc(row.getCell(11), C.tool); row.getCell(11).numFmt = '0.00';
    }
    const tr = 4 + NL;
    wt.getCell(tr, 1).value = 'Total'; wt.getCell(tr, 1).font = { bold: true };
    [3, 4, 5, 6, 7, 10].forEach(c => { fx(wt.getCell(tr, c), `SUM(${col(c)}4:${col(c)}${tr - 1})`, '0.0'); wt.getCell(tr, c).font = { bold: true }; });

    // ---------------- App checks + old sheet compare (only when exported from the app) ----------------
    if (results) {
      const wc = wb.addWorksheet('App checks');
      wc.columns = [{ header: 'Severity', width: 9 }, { header: 'Rule', width: 6 }, { header: 'Rule description', width: 38 }, { header: 'Member', width: 9 }, { header: 'Level', width: 9 }, { header: 'Message', width: 100 }];
      wc.getRow(1).eachCell(c => head(c, c.value));
      (results.checks || []).forEach(ch => wc.addRow([ch.sev, ch.rule || '', LTD.RULES[ch.rule] || '', ch.ref || '', ch.level || '', ch.msg]));
      if (P.legacy && P.legacy.members) {
        const wo = wb.addWorksheet('Old sheet compare');
        const oc = [['Member', 8], ['Level', 8], ['Old ΣGk', 10], ['New ΣGk', 10], ['Old ULS', 10], ['New ULS', 10], ['Diff ULS', 10], ['Diff %', 8]];
        wo.columns = oc.map(c => ({ width: c[1] }));
        oc.forEach((c, i) => head(wo.getCell(1, i + 1), c[0]));
        P.members.forEach((mb, i) => {
          const Lg = P.legacy.members[mb.ref]; if (!Lg) return;
          const r0 = R0 + i;
          results.members[mb.id].rows.forEach(x => {
            const o = Lg.per[x.levelId]; if (!o) return;
            const r = wo.rowCount + 1; const j = li[x.levelId] + 1;
            const row = wo.addRow([mb.ref, x.level, Math.round(o.G * 1000) / 1000, null, Math.round(o.ULS * 1000) / 1000]);
            fx(row.getCell(4), `'Cum Gk'!${col(2 + j)}${r0}`, '0.0'); fx(row.getCell(6), `ULS!${col(2 + j)}${r0}`, '0.0');
            fx(row.getCell(7), `F${r}-E${r}`, '0.0'); fx(row.getCell(8), `IF(E${r}<>0,G${r}/E${r},"")`, '0.0%');
            row.getCell(3).numFmt = row.getCell(5).numFmt = '0.0';
          });
        });
        wo.addConditionalFormatting({ ref: `G2:G${Math.max(2, wo.rowCount)}`, rules: [{ type: 'expression', formulae: ['ABS(G2)>0.5'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.bad } } } }] });
      }
      if (notes.length) { const wn = wb.addWorksheet('Export notes'); wn.getColumn(1).width = 120; notes.forEach(n => wn.addRow([n])); }
    }

    // ---------------- Takedown (presentation, same layout as the original COLUMNS OUTPUT sheet) ----------------
    {
      const wt = wb.addWorksheet('Takedown', { views: [{ state: 'frozen', ySplit: 5, xSplit: 3 }], properties: { tabColor: { argb: C.accent } } });
      const T0 = 6, gp = (j) => 4 + 2 * (j - 1), qp = (j) => 5 + 2 * (j - 1), X0 = 4 + 2 * NL;
      const sumCols = [['Base Dead', 7], ['Base Live', 8], ['SLS', 9], ['ULS', 10], ['kN/m SLS', 11], ['kN/m ULS', 12]];
      piles.forEach((pl, k) => sumCols.push([null, 13 + k]));
      sumCols.push(['Pad side (m)', cP], ['Min sq. col (mm)', cP + 1]);
      wt.getColumn(1).width = 8; wt.getColumn(2).width = 11; wt.getColumn(3).width = 11;
      for (let j = 1; j <= NL; j++) { wt.getColumn(gp(j)).width = 7.5; wt.getColumn(qp(j)).width = 7.5; }
      sumCols.forEach((c, k) => { wt.getColumn(X0 + k).width = 9; });
      wt.getCell('A1').value = 'LOAD TAKEDOWN'; wt.getCell('A1').font = { bold: true, size: 13, color: { argb: C.accent } };
      fx(wt.getCell('D1'), `Project!$B$1&"   "&Project!$B$3`); wt.getCell('D1').font = { bold: true };
      wt.getCell('A2').value = 'Per member: Floor = Dead | Live at the level (incl. contingency and extra loads). Cumulative = Dead | Live in the lift below (incl. self-weight and live load reduction). Then SLS | ULS. All kN. Presentation only: type loads on the Loads sheet.';
      wt.getCell('A2').font = { italic: true, size: 9, color: { argb: 'FF6F6560' } };
      head(wt.getCell(4, 1), 'Ref'); head(wt.getCell(4, 2), 'Size (mm)'); head(wt.getCell(4, 3), '');
      head(wt.getCell(5, 1), ''); head(wt.getCell(5, 2), ''); head(wt.getCell(5, 3), '');
      for (let j = 1; j <= NL; j++) {
        wt.mergeCells(4, gp(j), 4, qp(j)); head(wt.getCell(4, gp(j)), null); fx(wt.getCell(4, gp(j)), `IF(${lvName(j)}="","",${lvName(j)})`);
        head(wt.getCell(5, gp(j)), 'Dead'); head(wt.getCell(5, qp(j)), 'Live');
      }
      sumCols.forEach((c, k) => { head(wt.getCell(4, X0 + k), c[0]); head(wt.getCell(5, X0 + k), ''); wt.mergeCells(4, X0 + k, 5, X0 + k); });
      piles.forEach((pl, k) => fx(wt.getCell(4, X0 + 6 + k), `${pileNameRef[k]}&" no."`));
      const thick = { style: 'medium', color: { argb: 'FF8D7B70' } };
      for (let i = 0; i < NM; i++) {
        const r = R0 + i, t = T0 + 3 * i;
        wt.mergeCells(t, 1, t + 2, 1); wt.mergeCells(t, 2, t + 2, 2);
        fx(wt.getCell(t, 1), `IF(Members!$A${r}="","",Members!$A${r})`); wt.getCell(t, 1).font = { bold: true, color: { argb: C.accent } };
        fx(wt.getCell(t, 2), `Summary!$D${r}`);
        [wt.getCell(t, 1), wt.getCell(t, 2)].forEach(c => { c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
        fx(wt.getCell(t, 3), `IF(Members!$A${r}="","","Floor")`); fx(wt.getCell(t + 1, 3), `IF(Members!$A${r}="","","Cumulative")`); fx(wt.getCell(t + 2, 3), `IF(Members!$A${r}="","","SLS | ULS")`);
        for (let k = 0; k < 3; k++) wt.getCell(t + k, 3).font = { size: 8, color: { argb: 'FF6F6560' } };
        for (let j = 1; j <= NL; j++) {
          const z = '0.0;-0.0;""';
          fx(wt.getCell(t, gp(j)), `'Floor loads'!${col(fG(j))}${r}`, z); fx(wt.getCell(t, qp(j)), `'Floor loads'!${col(fQ(j))}${r}`, z);
          fx(wt.getCell(t + 1, gp(j)), `'Cum Gk'!${col(2 + j)}${r}`, z); fx(wt.getCell(t + 1, qp(j)), `'Cum Qk'!${col(2 + j)}${r}`, z);
          fx(wt.getCell(t + 2, gp(j)), `SLS!${col(2 + j)}${r}`, z); fx(wt.getCell(t + 2, qp(j)), `ULS!${col(2 + j)}${r}`, z);
          fillc(wt.getCell(t, gp(j)), 'FFFFFBE9'); fillc(wt.getCell(t, qp(j)), 'FFFFFBE9');
          fillc(wt.getCell(t + 2, gp(j)), 'FFF1F6FB'); fillc(wt.getCell(t + 2, qp(j)), 'FFE3EEFA');
          wt.getCell(t + 2, qp(j)).font = { bold: true };
        }
        sumCols.forEach((c, k) => {
          wt.mergeCells(t, X0 + k, t + 2, X0 + k);
          fx(wt.getCell(t, X0 + k), `Summary!${col(c[1])}${r}&""`);
          const cell = wt.getCell(t, X0 + k);
          cell.value = { formula: `IF(Summary!${col(c[1])}${r}="","",Summary!${col(c[1])}${r})` };
          cell.numFmt = c[1] >= 13 && c[1] < cP ? '0' : c[1] === cP ? '0.00' : c[1] === cP + 1 ? '0' : '0.0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          fillc(cell, c[1] === 10 ? 'FFF3E9E2' : 'FFFAF6F3'); if (c[1] === 10) cell.font = { bold: true };
        });
        for (let cc = 1; cc < X0 + sumCols.length; cc++) { const c = wt.getCell(t, cc); c.border = Object.assign({}, c.border || border, { top: thick }); }
      }
      const TL = T0 + 3 * NM - 1, lastT = col(qp(NL));
      const mi = `INT((ROW()-${T0})/3)+1`;
      wt.addConditionalFormatting({ ref: `D${T0}:${lastT}${TL}`, rules: [{ type: 'expression', priority: 1,
        formulae: [`OR(INDEX(Members!$A$${R0}:$A$${RL},${mi})="",INT((COLUMN()-4)/2)+1<INDEX(Members!$P$${R0}:$P$${RL},${mi}),INT((COLUMN()-4)/2)+1>INDEX(Members!$Q$${R0}:$Q$${RL},${mi}))`],
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.grey } } } }] });
      if (!blank && P.members.length) wt.pageSetup = Object.assign({}, wt.pageSetup, { printArea: `A1:${col(X0 + sumCols.length - 1)}${T0 + 3 * P.members.length - 1}` });
      if (!blank) for (let j = P.levels.length + 1; j <= NL; j++) { wt.getColumn(gp(j)).hidden = true; wt.getColumn(qp(j)).hidden = true; }
      wt.pageSetup.printTitlesRow = '4:5';
      wt.__printArea = !blank && P.members.length ? `A1:${col(X0 + sumCols.length - 1)}${T0 + 3 * P.members.length - 1}` : null;
    }

    // ---------------- Reactions compare (paste a RAM / Tekla export, see what differs) ----------------
    {
      const NR = 2000, RE = R0 + NR - 1;
      const wr = wb.addWorksheet('Reactions compare', { views: [{ state: 'frozen', ySplit: 3 }] });
      wr.columns = [{ width: 11 }, { width: 11 }, { width: 10 }, { width: 10 }, { width: 6 }, { width: 6 }, { width: 11 }, { width: 11 }, { width: 10 }, { width: 10 }, { width: 22 }];
      wr.getCell('A1').value = 'REACTIONS COMPARE: paste Member, Level, Gk, Qk (unfactored kN, positive) from a RAM / Tekla export into the yellow columns. Each row is checked against the Loads sheet.';
      wr.getCell('A1').font = { bold: true, color: { argb: C.accent } };
      wr.getCell('A2').value = 'To accept changes, type the file value into the Loads sheet, or open this workbook in the Load Takedown app and use Re-import reactions, which lets you tick which changes to accept.';
      wr.getCell('A2').font = { italic: true, size: 9, color: { argb: 'FF6F6560' } };
      ['Member', 'Level', 'Gk file', 'Qk file', 'Row', 'Lvl', 'Gk in sheet', 'Qk in sheet', 'Gk diff', 'Qk diff', 'Status'].forEach((t, i) => head(wr.getCell(3, i + 1), t));
      fx(wr.getCell('M3'), `"Changed: "&COUNTIF($K$${R0}:$K$${RE},"Changed")&"   New: "&COUNTIF($K$${R0}:$K$${RE},"New")&"   Same: "&COUNTIF($K$${R0}:$K$${RE},"Same")&"   Not found: "&COUNTIF($K$${R0}:$K$${RE},"*not*")`);
      wr.getCell('M3').font = { bold: true }; wr.getColumn(13).width = 60;
      const LD = `Loads!$C$${R0}:$${lastLoadCol}$${RL}`;
      for (let r = R0; r <= RE; r++) {
        for (let c = 1; c <= 4; c++) fillc(wr.getCell(r, c), C.input);
        fx(wr.getCell(r, 5), `IF($A${r}="","",IFERROR(MATCH($A${r},Members!$A$${R0}:$A$${RL},0),""))`, '0');
        fx(wr.getCell(r, 6), `IF($B${r}="","",IFERROR(MATCH($B${r},LvName,0),""))`, '0');
        fx(wr.getCell(r, 7), `IF(OR($E${r}="",$F${r}=""),"",N(INDEX(${LD},$E${r},2*$F${r}-1)))`, '0.0');
        fx(wr.getCell(r, 8), `IF(OR($E${r}="",$F${r}=""),"",N(INDEX(${LD},$E${r},2*$F${r})))`, '0.0');
        fx(wr.getCell(r, 9), `IF($G${r}="","",N($C${r})-$G${r})`, '+0.0;-0.0;0.0');
        fx(wr.getCell(r, 10), `IF($H${r}="","",N($D${r})-$H${r})`, '+0.0;-0.0;0.0');
        fx(wr.getCell(r, 11), `IF($A${r}="","",IF($E${r}="","Member not in sheet",IF($F${r}="","Level not found",IF(AND($G${r}=0,$H${r}=0),"New",IF(AND(ABS($I${r})<=0.05,ABS($J${r})<=0.05),"Same","Changed")))))`);
      }
      const fillRule = (f, argb, pr) => ({ type: 'expression', priority: pr, formulae: [f], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } } } });
      wr.addConditionalFormatting({ ref: `G${R0}:K${RE}`, rules: [
        fillRule(`$K${R0}="Changed"`, C.warn, 1), fillRule(`$K${R0}="New"`, C.tool, 2), fillRule(`ISNUMBER(SEARCH("not",$K${R0}))`, C.bad, 3)] });
      dv(wr, `B${R0}:B${RE}`, `Levels!$B$2:$B$${NL + 1}`);
    }

    // ---------------- Revisions ----------------
    {
      const RVs = P.revisions || [], RVL = root.LTDrev;
      const wr = wb.addWorksheet('Revisions', { views: [{ state: 'frozen', ySplit: 4 }] });
      wr.columns = [{ width: 7 }, { width: 11 }, { width: 13 }, { width: 46 }, { width: 7 }, { width: 8 }, { width: 11 }, { width: 3 }, { width: 10 }, { width: 13 }, { width: 11 }, { width: 10 }, { width: 9 }, { width: 3 }, { width: 12 }, { width: 12 }, { width: 60 }];
      wr.getCell('A1').value = 'REVISIONS'; wr.getCell('A1').font = { bold: true, size: 12, color: { argb: C.accent } };
      wr.getCell('A2').value = 'At each issue: add a row to the history (newest at the bottom) and set the Revision on the Project sheet. Then copy Summary columns A and J (member, base ULS) and Paste Values into I and J here, so the next issue shows what changed.';
      wr.getCell('A2').font = { italic: true, color: { argb: 'FF6F6560' } };
      ['Rev', 'Date', 'Status', 'Description', 'By', 'Checked', 'Total ULS (kN)'].forEach((h, k) => head(wr.getCell(4, k + 1), h));
      wr.getCell('A3').value = 'Revision history'; wr.getCell('A3').font = { bold: true };
      const NH = Math.max(30, RVs.length + 15), stTxt = { P: 'Preliminary', T: 'Tender', C: 'Construction', A: 'As built' };
      for (let k = 0; k < NH; k++) {
        const r = 5 + k, rv = RVs[k];
        for (let c = 1; c <= 7; c++) fillc(wr.getCell(r, c), C.input);
        if (rv) { wr.getCell(r, 1).value = rv.rev; wr.getCell(r, 2).value = rv.date || ''; wr.getCell(r, 3).value = stTxt[rv.status] || rv.status || ''; wr.getCell(r, 4).value = rv.desc || ''; wr.getCell(r, 5).value = rv.by || ''; wr.getCell(r, 6).value = rv.checked || ''; if (rv.totals) wr.getCell(r, 7).value = rv.totals.ULS; }
        wr.getCell(r, 7).numFmt = '#,##0';
        wr.dataValidations.add(`C${r}`, { type: 'list', allowBlank: true, formulae: ['"Preliminary,Tender,Construction,As built"'] });
      }
      // base loads against the last issue
      const lastRv = RVs.filter(r => r.base).slice(-1)[0];
      wr.getCell('I3').value = 'Base loads against last issue' + (lastRv ? ' (' + lastRv.rev + ')' : ''); wr.getCell('I3').font = { bold: true };
      ['Member', 'ULS at last issue (kN)', 'ULS now (kN)', 'Change (kN)', 'Change'].forEach((h, k) => head(wr.getCell(4, 9 + k), h));
      const refs = P.members.map(mm => mm.ref); if (lastRv) Object.keys(lastRv.base).forEach(rf => { if (!refs.includes(rf)) refs.push(rf); });
      const NB = Math.max(NM, refs.length + 20), SA = `Summary!$A$${R0}:$A$${RL}`, SJ = `Summary!$J$${R0}:$J$${RL}`;
      for (let k = 0; k < NB; k++) {
        const r = 5 + k, rf = refs[k];
        fillc(wr.getCell(r, 9), C.input); fillc(wr.getCell(r, 10), C.input);
        if (!blank && rf !== undefined) { wr.getCell(r, 9).value = rf; if (lastRv && lastRv.base[rf]) wr.getCell(r, 10).value = lastRv.base[rf].ULS; }
        wr.getCell(r, 10).numFmt = '0.0';
        fx(wr.getCell(r, 11), `IF(I${r}="","",IFERROR(INDEX(${SJ},MATCH(I${r},${SA},0)),"removed"))`, '0.0');
        fx(wr.getCell(r, 12), `IF(OR(I${r}="",NOT(ISNUMBER(K${r}))),"",IF(J${r}="","new",K${r}-J${r}))`, '+0.0;-0.0;0.0');
        fx(wr.getCell(r, 13), `IF(OR(NOT(ISNUMBER(L${r})),N(J${r})=0),"",L${r}/J${r})`, '+0.0%;-0.0%;0.0%');
      }
      wr.addConditionalFormatting({ ref: `L5:M${4 + NB}`, rules: [{ type: 'expression', formulae: ['OR(AND(ISNUMBER($L5),ABS($L5)>0.05),$L5="new",$K5="removed")'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.warn } } } }] });
      // what changed since the last issue, at the time of export
      wr.getCell('O3').value = lastRv ? `What changed since ${lastRv.rev} (at export, ${new Date().toISOString().slice(0, 10)})` : 'What changed since the last issue'; wr.getCell('O3').font = { bold: true };
      ['Item', 'Member / level', 'Change'].forEach((h, k) => head(wr.getCell(4, 15 + k), h));
      if (lastRv && lastRv.snapshot && RVL && results) {
        const d = RVL.diff(RVL.toProject(lastRv.snapshot), P, null, results), L = RVL.lines(d);
        if (!L.length) wr.getCell('O5').value = 'No changes since ' + lastRv.rev;
        L.forEach((ln, k) => { ln.forEach((v, c) => { wr.getCell(5 + k, 15 + c).value = v; }); });
      } else wr.getCell('O5').value = 'Written by the Load Takedown app when it exports this file.';
      wr.getCell('O5').alignment = { wrapText: false };
      // full revision records (frozen copies) for the app, kept out of sight
      if (RVs.length) {
        const wv = wb.addWorksheet('_revdata'); wv.state = 'veryHidden';
        const js = JSON.stringify(RVs); for (let k = 0, r = 1; k < js.length; k += 30000, r++) wv.getCell(r, 1).value = js.slice(k, k + 30000);
      }
    }

    // ---------------- sheet order and tab colours ----------------
    {
      const order = ['Guide', 'Project', 'Levels', 'Members', 'Loads', 'Extra loads', 'Takedown', 'Summary', 'Floor totals', 'Revisions', 'Reactions compare', 'App checks', 'Old sheet compare', 'Export notes', 'Floor loads', 'Cum Gk', 'Cum Qk', 'SLS', 'ULS'];
      const colour = { Guide: 'FF3A2A22', Project: 'FFF2C94C', Levels: 'FFF2C94C', Members: 'FFF2C94C', Loads: 'FFF2C94C', 'Extra loads': 'FFF2C94C', Takedown: C.accent, Summary: C.accent, 'Floor totals': C.accent, Revisions: C.accent, 'Reactions compare': 'FFC98B62' };
      wb.eachSheet(ws => { const k = order.indexOf(ws.name); ws.orderNo = k < 0 ? 100 + ws.id : k; ws.properties.tabColor = { argb: colour[ws.name] || 'FFBBBBBB' }; });
      if (!blank && P.members.length) {
        const lastM = R0 + P.members.length - 1;
        const pa = { Members: `A1:M${lastM}`, Loads: `A1:${col(qC(P.levels.length))}${lastM}`, Summary: `A1:${col(cDiff)}${lastM}` };
        Object.keys(pa).forEach(n => { const w = wb.getWorksheet(n); if (w) w.__printArea = pa[n]; });
      }
    }

    // ---------------- print setup ----------------
    wb.worksheets.forEach(sh => {
      sh.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } };
      sh.headerFooter = { oddHeader: `&L${esc(m.title)} ${esc(m.jobNo)}&C&"-,Bold"Load takedown - &A&R${esc(m.ref)} Rev ${esc(m.revision)}`, oddFooter: `&LAscenditur Ltd   Calcs by ${esc(m.calcBy)}   Checked ${esc(m.checkedBy)}&C${esc(m.date)}&RPage &P of &N` };
    });
    wb.eachSheet(w => { if (w.__printArea) { w.pageSetup.printArea = w.__printArea; delete w.__printArea; } });
    { const wt = wb.getWorksheet('Takedown'); if (wt) wt.pageSetup.printTitlesRow = '4:5'; }
    ['Loads', 'Floor loads', 'Cum Gk', 'Cum Qk', 'SLS', 'ULS', 'Summary', 'Members'].forEach(n => { const sh = wb.getWorksheet(n); if (sh) sh.pageSetup.printTitlesRow = n === 'Members' || n === 'Summary' ? '3:3' : '2:3'; });
    wb.getWorksheet(results ? 'Takedown' : 'Guide').state = 'visible';
    if (results) wb.views = [{ activeTab: wb.worksheets.findIndex(w => w.name === 'Takedown') }];
    return wb;
  }

  root.LTDxlsx = { exportWorkbook, col };
  if (typeof module !== 'undefined') module.exports = root.LTDxlsx;
})(typeof globalThis !== 'undefined' ? globalThis : this);
