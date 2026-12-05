const { chromium } = require('playwright');
const S='/mnt/project-files/Asc-tools/Asc-LTD/Samples/';
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(600);
  await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(800);
  await pg.click('[data-tab=loads]'); await pg.click('[data-act=clearLoads]'); await pg.waitForTimeout(300);
  console.log('after clear ULS', await pg.evaluate(() => Math.round(Object.values(LTDapp.results.members).reduce((a,m)=>a+m.baseULS,0))));
  await pg.click('[data-act=importCsv]'); await pg.waitForTimeout(200); await pg.screenshot({ path: 'shots/20_imp_source.png' });
  await pg.setInputFiles('#fileCsv', S+'RAM_Reactions_Rev1.csv'); await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'shots/21_imp_map.png', fullPage: true });
  await pg.click('[data-act=impCompare]'); await pg.waitForTimeout(300); await pg.screenshot({ path: 'shots/22_imp_first.png' });
  await pg.click('[data-act=impApply]'); await pg.waitForTimeout(400);
  console.log('after rev1 ULS', await pg.evaluate(() => Math.round(Object.values(LTDapp.results.members).reduce((a,m)=>a+m.baseULS,0))), 'placed', await pg.evaluate(()=>LTDapp.project.members.filter(m=>m.x!==undefined).length));
  await pg.screenshot({ path: 'shots/23_loads_after.png' });
  // re-import rev 2
  await pg.click('[data-act=importCsv]'); await pg.waitForTimeout(200);
  await pg.setInputFiles('#fileCsv', S+'RAM_Reactions_Rev2.xlsx'); await pg.waitForTimeout(1200);
  await pg.screenshot({ path: 'shots/24_imp_map2.png' });
  await pg.click('[data-act=impCompare]'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'shots/25_review.png' });
  // reject the C3 change, accept the rest; also tick removing C7
  const rows = await pg.$$eval('[data-impi]', els => els.map(e => e.closest('tr').innerText.replace(/\s+/g,' ')));
  console.log(rows.join('\n'));
  const idx = rows.findIndex(r => r.includes('C3')); await pg.click(`[data-impi] >> nth=${idx}`);
  const idx7 = rows.findIndex(r => r.includes('C7')); await pg.click(`[data-impi] >> nth=${idx7}`);
  await pg.click('[data-act=impFilter][data-k=big]'); await pg.waitForTimeout(150); await pg.screenshot({ path: 'shots/26_review_big.png' });
  await pg.click('[data-act=impFilter][data-k=all]');
  await pg.click('[data-act=impApply]'); await pg.waitForTimeout(400);
  const chk = await pg.evaluate(() => { const P = LTDapp.project; const f = r => P.members.find(m => m.ref === r); const lv = n => P.levels.find(l => l.name === n).id;
    return { C3L2: P.loads[f('C3').id][lv('L2')], C12L4: P.loads[f('C12').id][lv('L4')], C99: f('C99') && P.loads[f('C99').id], C7: P.loads[f('C7').id], log: P.importLog, marks: P.lastImportCells.length }; });
  console.log(JSON.stringify(chk));
  await pg.screenshot({ path: 'shots/27_loads_marked.png' });
  // Tekla style
  await pg.click('[data-act=importCsv]'); await pg.setInputFiles('#fileCsv', S+'Tekla_Reactions_by_case.csv'); await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'shots/28_tekla_map.png' });
  // undo
  await pg.keyboard.press('Escape');
  console.log(errs.join('\n') || 'no errors'); await b.close();
})();
