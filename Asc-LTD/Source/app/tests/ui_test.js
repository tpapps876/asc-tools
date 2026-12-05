const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html');
  await pg.waitForTimeout(800);
  await pg.screenshot({ path: 'shots/01_project.png' });
  // legacy import
  await pg.setInputFiles('#fileLegacy', 'ltd.xlsx'); await pg.waitForTimeout(2500);
  await pg.screenshot({ path: 'shots/02_results.png' });
  for (const t of ['levels','members','loads']) { await pg.click(`[data-tab=${t}]`); await pg.waitForTimeout(300); await pg.screenshot({ path: `shots/03_${t}.png` }); }
  await pg.click('[data-tab=keyplan]'); await pg.waitForTimeout(300);
  await pg.setInputFiles('#fileDxf', '/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Floor_Plan.dxf'); await pg.waitForTimeout(800);
  await pg.click('[data-act=detect]'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'shots/04_detect.png' });
  // place legacy members: start placing C1 by clicking
  await pg.click('[data-act=startPlace]'); await pg.waitForTimeout(200);
  await pg.screenshot({ path: 'shots/05_place.png' });
  await pg.click('[data-act=calcTrib]'); await pg.waitForTimeout(300);
  await pg.click('[data-tab=report]'); await pg.waitForTimeout(800); await pg.screenshot({ path: 'shots/06_report.png' });
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#btnExcel')]);
  await dl.saveAs('shots/export.xlsx');
  // pdf underlay
  await pg.click('[data-tab=keyplan]'); await pg.waitForTimeout(300);
  await pg.setInputFiles('#fileImg', 'stab.pdf'); await pg.waitForTimeout(4000);
  await pg.screenshot({ path: 'shots/07_pdf.png' });
  await pg.pdf({ path: 'shots/report.pdf', landscape: true, format: 'A4' }).catch(e=>errs.push('pdf '+e.message));
  console.log(errs.join('\n') || 'no errors');
  await b.close();
})();
