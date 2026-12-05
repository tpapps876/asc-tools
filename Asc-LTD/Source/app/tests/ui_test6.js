const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push('PAGEERR ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('file:///mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'); await pg.waitForTimeout(500);
  await pg.setInputFiles('#fileLegacy', '/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/t_alt.xlsx'); await pg.waitForTimeout(2500);
  await pg.click('[data-tab=takedown]'); await pg.fill('#search', 'C5='); await pg.dispatchEvent('#search', 'input'); await pg.waitForTimeout(300);
  const t = await pg.evaluate(() => { const b = [...document.querySelectorAll('tbody.blk')].find(e => !e.hidden); return b ? b.innerText.replace(/\s+/g, ' ') : 'none'; });
  console.log(t.slice(0, 400));
  const app = await pg.evaluate(() => { const m = LTDapp.project.members.find(x => x.ref === 'C5'); return LTDapp.results.members[m.id].rows.map(x => x.level + ':' + x.ULS.toFixed(1)).join(' '); });
  console.log(app);
  await pg.screenshot({ path: 'rev/c5.png' });
  console.log(errs.join('\n') || 'no errors'); await b.close();
})();
