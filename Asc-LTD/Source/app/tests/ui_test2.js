const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept('6200'));
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(600);
  await pg.setInputFiles('#fileLegacy', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A - Load Takedown.xlsx'); await pg.waitForTimeout(2500);
  const n = await pg.evaluate(() => LTDapp.project.members.length + ' members, title ' + LTDapp.project.meta.title);
  console.log('imported template:', n);
  await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(800);
  await pg.click('[data-tab=project]'); await pg.waitForTimeout(300); await pg.screenshot({ path: 'shots/11_project.png', fullPage: true });
  await pg.click('[data-tab=results]'); await pg.waitForTimeout(300);
  await pg.evaluate(() => document.getElementById('checks').scrollIntoView()); await pg.screenshot({ path: 'shots/12_checks.png' });
  // keyplan: load sample dxf, place C1..C3 by clicking
  await pg.click('[data-tab=keyplan]'); await pg.waitForTimeout(300);
  await pg.setInputFiles('#fileDxf', '/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Floor_Plan.dxf'); await pg.waitForTimeout(800);
  await pg.click('[data-act=startPlace]'); await pg.waitForTimeout(200);
  const box = await pg.locator('#kpSvgHost').boundingBox();
  for (let i = 0; i < 3; i++) { await pg.mouse.click(box.x + box.width * (0.3 + i * 0.1), box.y + box.height * 0.5); await pg.waitForTimeout(150); }
  await pg.click('[data-act=mode][data-mode=select]'); await pg.selectOption('[data-kp=kpLabels]', 'uls'); await pg.waitForTimeout(200);
  await pg.screenshot({ path: 'shots/13_placed.png' });
  const placed = await pg.evaluate(() => LTDapp.project.members.filter(m => m.x !== undefined).map(m => m.ref + ' ' + m.grid).join(', '));
  console.log('placed:', placed);
  // detail modal
  await pg.click('[data-tab=results]'); await pg.click('a.ref >> nth=0'); await pg.waitForTimeout(300); await pg.screenshot({ path: 'shots/14_detail.png' });
  await pg.keyboard.press('Escape');
  // export spreadsheet download
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#btnExcel2')]); await dl.saveAs('shots/app_export.xlsx');
  // pdf of report
  await pg.evaluate(() => { document.getElementById('report').innerHTML = LTDapp.buildReport(); });
  await pg.emulateMedia({ media: 'print' });
  await pg.pdf({ path: 'shots/blockA_report.pdf', landscape: true, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(errs.join('\n') || 'no errors'); await b.close();
})();
