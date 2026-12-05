require('./src/engine.js'); require('./src/legacy.js'); globalThis.ExcelJS=require('exceljs'); require('./src/xlsx.js');
const LTD=globalThis.LTD; const d='/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/';
(async()=>{ for(const v of ['base','alt']){ const wb=new ExcelJS.Workbook(); await wb.xlsx.readFile(d+`t_${v}.xlsx`); const p=LTD.importAny(wb); const r=LTD.calculate(p);
 const wb2=new ExcelJS.Workbook(); await wb2.xlsx.readFile(d+`recalc/t_base.xlsx`).catch(()=>{});
 const s=wb.getWorksheet('Summary'); let w=0,n=0; const hdr=s.getRow(3).values; const ci=hdr.indexOf('App ULS (kN)');
 p.members.forEach((m,i)=>{ const app=s.getCell(4+i,ci).value; if(typeof app==='number'){n++; w=Math.max(w,Math.abs(app-r.members[m.id].baseULS));}});
 console.log(v,'members',p.members.length,'levels',p.levels.length,'extras',p.extras.length,'combo',p.settings.combo,p.settings.llrMode,'compared',n,'worst',w);} })();
