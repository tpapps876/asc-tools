const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(500);
  await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(700);
  console.log('pill0', await pg.textContent('#statusbar'));
  await pg.click('[data-tab=revisions]'); await pg.waitForTimeout(200); await pg.screenshot({ path: 'shots/60_rev_empty.png' });
  await pg.click('[data-act=revIssue]'); await pg.waitForTimeout(200);
  await pg.fill('#rvDesc', 'Issued for coordination'); await pg.fill('#rvBy', 'TP'); await pg.fill('#rvChk', 'JS');
  await pg.screenshot({ path: 'shots/61_issue_modal.png' });
  await pg.click('[data-act=revIssueGo]'); await pg.waitForTimeout(300);
  console.log('after issue', await pg.evaluate(() => [LTDapp.project.revisions.length, LTDapp.project.meta.revision]));
  // make changes: type loads, resize a member, add extra via project data
  await pg.click('[data-tab=loads]'); await pg.waitForTimeout(200);
  await pg.click('[data-act=inView][data-v=level]'); await pg.click('[data-act=inLevel] >> text=L3'); await pg.waitForTimeout(200);
  const first = pg.locator('[data-load$="|g"]').first(); await first.click(); await first.fill('333'); await pg.keyboard.press('Enter');
  await pg.keyboard.type('444'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  await pg.evaluate(() => { const P = LTDapp.project; P.members[4].b = 450; LTDapp.project = P; });
  await pg.waitForTimeout(200);
  await pg.click('[data-tab=loads]'); await pg.waitForTimeout(200);
  console.log('rc cells on input', await pg.locator('td.rc').count());
  await pg.screenshot({ path: 'shots/62_input_marked.png' });
  console.log('pill1', await pg.textContent('#statusbar'));
  await pg.click('[data-tab=takedown]'); await pg.waitForTimeout(200); console.log('rc takedown', await pg.locator('td.rc').count());
  await pg.screenshot({ path: 'shots/63_takedown_marked.png' });
  await pg.click('[data-tab=results]'); await pg.waitForTimeout(200); await pg.screenshot({ path: 'shots/64_summary_change.png' });
  await pg.click('[data-tab=revisions]'); await pg.waitForTimeout(200); await pg.screenshot({ path: 'shots/65_rev_changes.png', fullPage: true });
  // issue P02
  await pg.click('[data-act=revIssue]'); await pg.waitForTimeout(200); console.log('suggest', await pg.inputValue('#rvCode'), '|', await pg.inputValue('#rvDesc'));
  await pg.click('[data-act=revIssueGo]'); await pg.waitForTimeout(300);
  console.log('pill2', await pg.textContent('#statusbar .pill.ok'));
  // report
  await pg.click('[data-tab=report]'); await pg.waitForTimeout(400); await pg.screenshot({ path: 'shots/66_report.png' });
  console.log('report has', await pg.evaluate(() => { const h = LTDapp.buildReport(); return [h.includes('Revision history'), h.includes('Changes in P02 since P01'), (h.match(/ rc/g) || []).length]; }));
  // compare against P01 then restore
  await pg.click('[data-tab=revisions]'); await pg.waitForTimeout(200);
  await pg.locator('[data-act=revCompare]').last().click(); await pg.waitForTimeout(200);
  await pg.locator('[data-act=revRestore]').last().click(); await pg.waitForTimeout(300);
  console.log('restored g', await pg.evaluate(() => { const P = LTDapp.project; return [P.members[4].b, P.revisions.length]; }));
  console.log('pill3', await pg.textContent('#statusbar'));
  // switch status to C
  await pg.click('[data-act=revIssue]'); await pg.selectOption('#rvStatus', 'C'); console.log('C code', await pg.inputValue('#rvCode')); await pg.click('[data-act=closeModal]');
  // save json, reload keeps revisions
  const n = await pg.evaluate(() => JSON.stringify(LTDapp.project).length); console.log('json size', n);
  console.log('ERRS', errs);
  await b.close();
})();
