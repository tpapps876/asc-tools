const fs=require('fs'); const ExcelJS=require('exceljs');
const p=require('./blockA.ltd.json');
const lvName=(n)=>n==='Roof'?'Roof':'Level '+n.slice(1);
const pos={}; p.members.forEach((m,i)=>{pos[m.ref]=[(i%9)*6.0,Math.floor(i/9)*7.5];});
function rows(variant){
  const out=[];
  p.members.forEach(m=>{
    if(variant===2 && m.ref==='C7') return; // removed in rev 2
    p.levels.forEach(l=>{
      const c=(p.loads[m.id]||{})[l.id]; if(!c||(!+c.g&&!+c.q)) return;
      let g=+c.g||0,q=+c.q||0;
      if(variant===2){ if(m.ref==='C3'&&l.name==='L2'){g*=1.25;} if(m.ref==='C12'&&l.name==='L4'){q+=6.4;} if(m.ref==='W2'&&l.name==='Roof'){g*=0.9;q*=0.9;} }
      out.push([lvName(l.name),m.ref,pos[m.ref][0],pos[m.ref][1],-(g*0.7).toFixed(2),-(g*0.3).toFixed(2),-(l.name==='Roof'?0:q).toFixed(2),-(l.name==='Roof'?q:0).toFixed(2)]);
    });
  });
  if(variant===2){ out.push(['Level 3','C99',54,30,-120.5,-40.2,-35.1,0]); out.push(['Level 2','C99',54,30,-122.0,-41.0,-35.1,0]); }
  return out;
}
const head=['Story','Column Label','X (m)','Y (m)','Dead (kN)','Super Dead (kN)','Live (kN)','Roof Live (kN)'];
const pre=['RAM Structural System - Column Reactions','Model: Block A','Units: kN, m',''];
fs.writeFileSync('/mnt/project-files/Asc-tools/Asc-LTD/Samples/RAM_Reactions_Rev1.csv', pre.join('\n')+'\n'+[head,...rows(1)].map(r=>r.join(',')).join('\n'));
(async()=>{const wb=new ExcelJS.Workbook(); const ws=wb.addWorksheet('Column Reactions'); pre.forEach(x=>ws.addRow([x])); ws.addRow(head); rows(2).forEach(r=>ws.addRow(r.map((v,i)=>i>=2?+v:v)));
await wb.xlsx.writeFile('/mnt/project-files/Asc-tools/Asc-LTD/Samples/RAM_Reactions_Rev2.xlsx');
// Tekla-style long format (one row per load case)
const long=[['Support','Floor','Load case','Fz [kN]']]; rows(1).slice(0,40).forEach(r=>{long.push([r[1],r[0],'DL',(+r[4]+ +r[5]).toFixed(2)]); long.push([r[1],r[0],'LL',(+r[6]+ +r[7]).toFixed(2)]);});
fs.writeFileSync('/mnt/project-files/Asc-tools/Asc-LTD/Samples/Tekla_Reactions_by_case.csv', long.map(r=>r.join(',')).join('\n'));
console.log('ok');})();
