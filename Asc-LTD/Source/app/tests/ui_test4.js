const { chromium } = require('playwright'); const labs=require('./labs.json');
const S='/mnt/project-files/Asc-tools/Asc-LTD/Samples/';
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  const open = async () => { await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(500);
    await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(700);
    await pg.evaluate(() => LTDapp.project.members.forEach(m => { delete m.x; delete m.y; delete m.x2; delete m.y2; })); await pg.click('[data-tab=keyplan]'); await pg.waitForTimeout(300); };
  await open();
  await pg.setInputFiles('#fileDxf', S+'Sample_Floor_Plan_Labelled.dxf'); await pg.waitForTimeout(800);
  console.log('label panel:', await pg.locator('text=Reference labels on plan').count());
  await pg.click('[data-act=useLabels]'); await pg.waitForTimeout(400);
  const pos = await pg.evaluate(() => Object.fromEntries(LTDapp.project.members.filter(m => m.x !== undefined).map(m => [m.ref, [m.x, m.y, m.x2, m.y2, m.grid]])));
  let bad = 0; labs.cols.forEach(([x, y], i) => { const p = pos['C' + (i + 1)]; if (!p || Math.hypot(p[0] - x, p[1] - y) > 1) { bad++; if (bad < 5) console.log('mismatch C' + (i + 1), p, x, y); } });
  console.log('missing', Object.keys(Object.fromEntries(labs.labs.map(l=>[l[0],1]))).filter(k=>!pos[k]));console.log('DXF: placed', Object.keys(pos).length, 'columns wrong', bad, 'W1', pos.W1, 'C1 grid', pos.C1 && pos.C1[4]);
  await pg.screenshot({ path: 'shots/30_labels_dxf.png' });
  // detect flow with labels
  await pg.click('[data-act=detect]'); await pg.waitForTimeout(400);
  console.log('detect note:', (await pg.locator('.notes').first().innerText()).slice(0, 120));
  await pg.click('[data-act=cancelDetect]');
  // PDF
  await open();
  await pg.setInputFiles('#fileImg', S+'Sample_Plan_Labelled.pdf'); await pg.waitForTimeout(2500);
  console.log('pdf texts', await pg.evaluate(() => (LTDapp.project.keyplan.underlay.texts || []).length));
  await pg.click('[data-act=useLabels]'); await pg.waitForTimeout(400);
  const pp = await pg.evaluate(() => Object.fromEntries(LTDapp.project.members.filter(m => m.x !== undefined).map(m => [m.ref, [Math.round(m.x), Math.round(m.y)]])));
  // relative check: label positions should be an affine (uniform scale) copy of the true label positions
  const L = Object.fromEntries(labs.labs.map(([t, x, y]) => [t, [x, y]]));
  const a = pp.C1, bb = pp.C6, s = (bb[0] - a[0]) / (L.C6[0] - L.C1[0]); let worst = 0;
  Object.keys(pp).forEach(k => { if (!L[k]) return; const ex = a[0] + (L[k][0] - L.C1[0]) * s, ey = a[1] + (L[k][1] - L.C1[1]) * s; worst = Math.max(worst, Math.hypot(pp[k][0] - ex, pp[k][1] - ey) / Math.abs(s)); });
  console.log(JSON.stringify(pp));console.log('PDF: placed', Object.keys(pp).length, 'scale', s.toFixed(4), 'worst error (plan mm)', Math.round(worst));
  await pg.screenshot({ path: 'shots/31_labels_pdf.png' });
  console.log(errs.join('\n') || 'no errors'); await b.close();
})();
