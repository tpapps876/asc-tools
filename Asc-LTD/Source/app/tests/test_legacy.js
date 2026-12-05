require('./src/engine.js'); require('./src/legacy.js');
const ExcelJS=require('exceljs'); const LTD=globalThis.LTD;
(async()=>{
 const wb=new ExcelJS.Workbook(); await wb.xlsx.readFile('../ltd.xlsx');
 const p=LTD.importLegacy(wb);
 console.log('levels',p.levels.map(l=>l.name+'@'+l.datum).join(' '),'members',p.members.length);
 const r=LTD.calculate(p); let worst=0, n=0;
 for(const m of p.members){ const L=p.legacy.members[m.ref]; if(!L) continue; const R=r.members[m.id];
   for(const row of R.rows){ const o=L.per[row.levelId]; for(const k of ['G','Q','SLS','ULS']){ const a=row[k==='G'?'G':k], b=o[k]; const d=Math.abs(a-b); n++; if(d>worst){worst=d; if(d>1e-6) console.log('diff',m.ref,row.level,k,a,b);} } } }
 console.log('compared',n,'values; worst abs diff',worst);
 console.log('checks',r.checks.length, r.checks.slice(0,8).map(c=>c.sev+' '+c.ref+' '+c.level+' '+c.msg).join('\n'));
 console.log('floors', r.floors.map(f=>f.level+':'+f.uls.toFixed(0)+'/'+f.ehf.toFixed(1)).join(' '));
 require('fs').writeFileSync('blockA.ltd.json', JSON.stringify(p));
})();
