require('./src/engine.js'); require('./src/legacy.js'); globalThis.ExcelJS=require('exceljs'); require('./src/xlsx.js'); require('./src/rev.js');
const LTD=globalThis.LTD, fs=require('fs'); const D=require('path').join(__dirname,'..','..')+'/';
(async()=>{
 const wb0=new ExcelJS.Workbook(); await wb0.xlsx.readFile(D+'Reference/Load Take Down Block A_Rev01_Water Tank Added.xlsx');
 const p=LTD.importLegacy(wb0);
 Object.assign(p.meta,{title:'99-115 Broadway, Ealing',jobNo:'2593',block:'Block A',ref:'2593-ASC-AA-XX-CA-S-LTD',calcBy:'TP',checkedBy:'',revision:'P01',notes:'Rerun of Load Take Down Block A Rev01 (water tank added) in the new tool. Datums as old sheet.'});
 let r=LTD.calculate(p); p.revisions=[LTDrev.make(p,r,{rev:'P01',status:'P',date:p.meta.date,desc:'First issue from the new Load Takedown tool',by:'TP',checked:''})];
 fs.writeFileSync(D+'Block A/Block A.ltd.json',JSON.stringify(p));
 await (await LTDxlsx.exportWorkbook(p,r)).xlsx.writeFile(D+'Block A/Block A - Load Takedown.xlsx');
 await (await LTDxlsx.exportWorkbook(null,null)).xlsx.writeFile(D+'Load Takedown Spreadsheet (blank).xlsx');
 console.log('done', r.checks.length);
})();
