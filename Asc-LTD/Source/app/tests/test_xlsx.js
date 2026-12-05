require('./src/engine.js'); require('./src/legacy.js'); globalThis.ExcelJS=require('exceljs'); require('./src/xlsx.js');
const LTD=globalThis.LTD, fs=require('fs');
(async()=>{
 const p=JSON.parse(fs.readFileSync('blockA.ltd.json','utf8'));
 for (const variant of ['base','alt']){
  const q=JSON.parse(JSON.stringify(p));
  if(variant==='alt'){ q.settings.combo='6.10ab'; q.settings.llrMode='ec1'; q.levels.forEach((l,i)=>l.datum=[19.3,19.3,16.3,12.8,9.7,7.0,3.5,0][i]); q.settings.baseLift=1.2;
    const c3=q.members.find(m=>m.ref==='C3'); c3.stages=[{fromLevel:q.levels[5].id,b:300,d:600}];
    q.extras=[{id:'x1',memberId:q.members.find(m=>m.ref==='W15').id,levelId:q.levels[6].id,desc:'Water tank',g:500,q:100}]; }
  const r=LTD.calculate(q);
  const wb=await globalThis.LTDxlsx.exportWorkbook(q,r);
  await wb.xlsx.writeFile(`/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/x_${variant}.xlsx`);
 }
 console.log('written');
})();
