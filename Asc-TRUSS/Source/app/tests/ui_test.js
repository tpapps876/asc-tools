// UI smoke test: new truss, import the 2638 CSVs, export Excel, open member detail. node tests/ui_test.js [html]
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const html = process.argv[2] || path.resolve(__dirname, '../../../ASC-Truss.html');
  const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 1000 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto('file://' + html); await pg.waitForTimeout(1200);
  await pg.click('#btnNew'); await pg.waitForTimeout(300);
  const S = path.resolve(__dirname, '../samples');
  await pg.setInputFiles('#fileCsv', [path.join(S, '2638 Truss Geometry - Nodes.csv'), path.join(S, '2638 Truss Geometry - Members.csv')]);
  await pg.waitForTimeout(1000);
  const st = await pg.evaluate(() => ({ n: window.ASCT.P.nodes.length, m: window.ASCT.P.members.length, secs: window.ASCT.P.sections.map(s => s.ref + '=' + s.des).join('; '), splice: window.ASCT.P.members.find(m => m.id === 'E80').spliceX, errs: (window.ASCT.OUT.audit || []).filter(a => a.sev === 'error').length }));
  console.log('imported', JSON.stringify(st));
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#btnExcel')]);
  console.log('excel download', dl.suggestedFilename());
  await pg.click('#tabs button[data-tab=checks]'); await pg.waitForTimeout(300);
  await pg.click('a.ref[data-id=E36]'); await pg.waitForTimeout(300);
  console.log('modal', (await pg.textContent('#modalBody')).slice(0, 80));
  console.log('page errors', errs); await b.close(); process.exit(errs.length ? 1 : 0);
})();
