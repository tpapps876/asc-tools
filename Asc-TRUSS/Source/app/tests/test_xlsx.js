globalThis.ExcelJS = require('exceljs'); const TR = require('../tools/load.js'); require('../src/xlsx.js');
const fs = require('fs');
(async () => { const P = JSON.parse(JSON.stringify(TR.sample)); const OUT = TR.calculate(P); const buf = await globalThis.TRxlsx.exportWorkbook(P, OUT); const out = process.argv[2] || '/tmp/claude-0/test.xlsx'; fs.writeFileSync(out, Buffer.from(buf)); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(out); console.log('sheets:', wb.worksheets.map(w => w.name + '(' + w.rowCount + ')').join(', ')); })();
