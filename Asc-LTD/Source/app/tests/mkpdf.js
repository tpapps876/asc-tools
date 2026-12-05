const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch(); const pg=await b.newPage(); await pg.goto('file://'+__dirname+'/lab_plan.html');
await pg.pdf({path:'/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Plan_Labelled.pdf',landscape:true,format:'A4',margin:{top:'8mm',left:'8mm',right:'8mm',bottom:'8mm'}}); await b.close(); console.log('pdf ok');})();
