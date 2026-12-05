require('./src/engine.js'); globalThis.ExcelJS=require('exceljs'); require('./src/xlsx.js');
const LTD=globalThis.LTD, fs=require('fs'); const out='/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/';
(async()=>{
 const p=JSON.parse(fs.readFileSync('blockA.ltd.json','utf8')); const vals={};
 for (const variant of ['base','alt']){
  const q=JSON.parse(JSON.stringify(p));
  if(variant==='alt'){ q.settings.combo='6.10ab'; q.settings.llrMode='ec1'; q.levels.forEach((l,i)=>l.datum=[19.3,19.3,16.3,12.8,9.7,7.0,3.5,0][i]); q.settings.baseLift=1.2;
    const c3=q.members.find(m=>m.ref==='C3'); c3.stages=[{fromLevel:q.levels[5].id,b:300,d:600}];
    const c5=q.members.find(m=>m.ref==='C5'); c5.topLevel=q.levels[3].id; c5.bottomLevel=q.levels[6].id;
    q.extras=[{id:'x1',memberId:q.members.find(m=>m.ref==='W15').id,levelId:q.levels[6].id,desc:'Water tank',g:500,q:100}]; }
  const r=LTD.calculate(q);
  const wb=await globalThis.LTDxlsx.exportWorkbook(q,r);
  await wb.xlsx.writeFile(out+`t_${variant}.xlsx`);
  vals[variant]=q.members.map(m=>r.members[m.id].rows.map(x=>x.ULS));
 }
 fs.writeFileSync(out+'t_vals.json',JSON.stringify(vals));
 const wb=await globalThis.LTDxlsx.exportWorkbook(null,null); await wb.xlsx.writeFile(out+'t_blank.xlsx');
 console.log('ok');
})();
