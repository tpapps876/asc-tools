const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs=[]; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///home/claude/truss/ASC-Truss.html'); await pg.waitForTimeout(1200);
  
  await pg.evaluate(() => { document.querySelector('#report').innerHTML = window.ASCT.reportHTML(); });
  await pg.emulateMedia({ media: 'print' });
  await pg.pdf({ path: process.argv[2] || '/tmp/claude-0/report.pdf', format: 'A4', landscape: true, printBackground: true, margin: { top: '10mm', bottom: '12mm', left: '10mm', right: '10mm' } });
  console.log('errors', errs); await b.close(); })();
