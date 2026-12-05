const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1600, height: 950 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(500);
  await pg.setInputFiles('#fileOpen', '/mnt/project-files/Asc-tools/Asc-LTD/Block A/Block A.ltd.json'); await pg.waitForTimeout(700);
  await pg.click('[data-tab=takedown]'); await pg.waitForTimeout(300); await pg.screenshot({ path: 'shots/40_takedown.png' });
  await pg.click('[data-tab=loads]'); await pg.waitForTimeout(200); await pg.screenshot({ path: 'shots/41_input_all.png' });
  await pg.click('[data-act=inView][data-v=level]'); await pg.click('[data-act=inLevel] >> text=L3'); await pg.waitForTimeout(200);
  // type down: first Dead cell, then Enter, etc
  const first = pg.locator('[data-load$="|g"]').first(); await first.click(); await first.fill('111'); await pg.keyboard.press('Enter');
  await pg.keyboard.type('222'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  const v = await pg.evaluate(() => { const P = LTDapp.project; const lid = P.levels.find(l => l.name === 'L3').id; return P.members.slice(0, 3).map(m => m.ref + ':' + ((P.loads[m.id] || {})[lid] || {}).g); });
  console.log('typed down L3:', v, 'focus r=', await pg.evaluate(() => document.activeElement.dataset.r));
  await pg.screenshot({ path: 'shots/42_input_level.png' });
  // make L4 same as L3
  await pg.click('[data-act=inLevel] >> text=L4'); await pg.selectOption('[data-act2=sameAs]', { label: 'L3' }); await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'shots/43_linked.png' });
  const lk = await pg.evaluate(() => { const P = LTDapp.project, R = LTDapp.results; const m = P.members[0]; const i3 = P.levels.findIndex(l => l.name === 'L3'), i4 = i3 - 1; return [R.members[m.id].rows[i4].gIn, R.members[m.id].rows[i3].gIn]; });
  console.log('C1 gIn L4,L3 after link', lk);
  await pg.click('[data-act=makeUnique]'); await pg.waitForTimeout(200);
  console.log('unique; inputs now', await pg.locator('[data-load]').count());
  // search
  await pg.fill('#search', 'C1'); await pg.waitForTimeout(200);
  await pg.click('[data-tab=takedown]'); await pg.waitForTimeout(200);
  console.log('visible blocks for C1:', await pg.evaluate(() => [...document.querySelectorAll('tbody.blk')].filter(e => !e.hidden).length), await pg.textContent('#searchCount'));
  await pg.screenshot({ path: 'shots/44_search.png' });
  await pg.fill('#search', ''); await pg.waitForTimeout(100);
  await pg.evaluate(() => { document.getElementById('report').innerHTML = LTDapp.buildReport(); });
  await pg.emulateMedia({ media: 'print' });
  await pg.pdf({ path: 'shots/rep5.pdf', landscape: true, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(errs.join('\n') || 'no errors'); await b.close();
})();
