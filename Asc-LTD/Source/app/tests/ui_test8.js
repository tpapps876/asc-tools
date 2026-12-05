const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 950 } }); const pg = await ctx.newPage();
  await pg.addInitScript(() => { delete window.showDirectoryPicker; });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  const dl = []; pg.on('download', d => dl.push(d.suggestedFilename()));
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(500);
  await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(700);
  await pg.click('[data-tab=revisions]'); await pg.click('[data-act=revIssue]'); await pg.waitForTimeout(200);
  await pg.click('[data-act=revIssueGo]'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'shots/70_issued_panel.png' });
  await pg.click('#modal [data-act=revSave]'); await pg.waitForTimeout(2500);
  await pg.keyboard.press('Control+s'); await pg.waitForTimeout(800);
  console.log('downloads', dl);
  console.log('status', (await pg.textContent('#statusbar')).replace(/\s+/g,' '));
  console.log('ERRS', errs); await b.close();
})();
