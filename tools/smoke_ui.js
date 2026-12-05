// Opens each built page headless and fails on any page error: node tools/smoke_ui.js page.html [...]
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const page = await browser.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto('file://' + require('path').resolve(f)); await page.waitForTimeout(1500);
    const txt = await page.evaluate(() => document.body.innerText);
    console.log(f, errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok', '| CHECK shown:', /CHECK/.test(txt));
    if (errs.length) bad++;
    await page.close();
  }
  await browser.close(); process.exit(bad ? 1 : 0);
})();
