// load the engine in node
const path=require('path'); const S=path.join(__dirname,'..','src');
for (const f of ['sections.js','engine.js','io.js','checks.js','oldcodes.js','sample.js']) { try { require(path.join(S,f)); } catch(e){ if(!/Cannot find module/.test(e.message)) throw e; } }
module.exports=globalThis.TR;
