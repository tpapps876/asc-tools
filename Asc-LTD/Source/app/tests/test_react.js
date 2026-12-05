const fs=require('fs'),ExcelJS=require('exceljs');require('./src/engine.js');require('./src/reactions.js');
const RX=globalThis.LTDreact, LTD=globalThis.LTD; const S='/mnt/project-files/Asc-tools/Asc-LTD/Samples/';
const orig=require('./blockA.ltd.json'); const p=JSON.parse(JSON.stringify(orig)); p.loads={};
const t1=RX.table(RX.parseText(fs.readFileSync(S+'RAM_Reactions_Rev1.csv','utf8')));
console.log('head',t1.head); const m=RX.guessMap(t1.head,t1.rows); console.log(JSON.stringify(m));
const ex=RX.extract(p,t1,m); console.log('unknown',ex.unknownLevels,'used',ex.used,'skip',ex.skipped);
let c=RX.compare(p,ex,{}); const k=(c)=>c.items.reduce((a,i)=>(a[i.kind]=(a[i.kind]||0)+1,a),{}); console.log('first',k(c),c.same);
RX.apply(p,c.items,()=>{throw 'nomember'});
// loads must equal original
let maxd=0; orig.members.forEach(mm=>Object.entries(orig.loads[mm.id]||{}).forEach(([lid,v])=>{const n=(p.loads[mm.id]||{})[lid]||{};maxd=Math.max(maxd,Math.abs((+v.g||0)-(n.g||0)),Math.abs((+v.q||0)-(n.q||0)));}));
console.log('max diff vs original',maxd.toFixed(4));
const R1=LTD.calculate(p),R0=LTD.calculate(orig); console.log('base ULS diff',Math.max(...orig.members.map(mm=>Math.abs(R1.members[mm.id].baseULS-R0.members[mm.id].baseULS))).toFixed(3));
const saved=RX.saveMap(m,t1.head);
(async()=>{const wb=new ExcelJS.Workbook(); await wb.xlsx.readFile(S+'RAM_Reactions_Rev2.xlsx'); const s=RX.bestSheet(wb); const t2=RX.table(s.rows);
 const m2=RX.guessMap(t2.head,t2.rows,saved); const ex2=RX.extract(p,t2,m2); const c2=RX.compare(p,ex2,{});
 console.log('rev2',k(c2),'same',c2.same); c2.items.forEach(i=>console.log(i.kind,i.ref,i.level||'',i.og,i.g,i.oq,i.q,i.pct&&i.pct.toFixed(1)));
 const T=fs.readFileSync(S+'Tekla_Reactions_by_case.csv','utf8'); const t3=RX.table(RX.parseText(T)); const m3=RX.guessMap(t3.head,t3.rows); console.log('tekla',m3.layout,m3.member,m3.level,m3.lc,m3.val,m3.cases);
 const c3=RX.compare(p,RX.extract(p,t3,m3),{}); console.log('tekla vs project',k(c3),c3.same);
})();
