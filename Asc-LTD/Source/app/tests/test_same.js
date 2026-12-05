globalThis.ExcelJS=require('exceljs');require('./src/engine.js');require('./src/legacy.js');require('./src/xlsx.js');
const p=JSON.parse(JSON.stringify(require('./blockA.ltd.json'))); const L=n=>p.levels.find(l=>l.name===n);
L('L4').sameAs=L('L3').id; L('L2').sameAs=L('L3').id; p.settings.llrMode='ec1';
const R=LTD.calculate(p); require('fs').writeFileSync('/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/recalc/same_app.json',JSON.stringify(p.members.map(m=>[m.ref,R.members[m.id].baseULS])));
(async()=>{const wb=await LTDxlsx.exportWorkbook(p,R); await wb.xlsx.writeFile('/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/recalc/same.xlsx');
const wb2=new ExcelJS.Workbook(); await wb2.xlsx.readFile('/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/recalc/same.xlsx'); const q=LTD.importAny(wb2); console.log('reimport sameAs', q.levels.map(l=>l.name+(l.sameAs?'='+q.levels.find(x=>x.id===l.sameAs).name:'')).join(' '));})();
