// load the engine in node (shared data loader first, then the app sources in build order)
const path = require('path'); const S = path.join(__dirname, '..', 'src');
require(path.join(__dirname, '..', '..', '..', '..', 'shared', 'data.js'));
for (const f of ['sections.js', 'engine.js', 'members.js', 'io.js', 'checks.js', 'oldcodes.js', 'sample.js']) require(path.join(S, f));
module.exports = globalThis.TR;
