// Rule 9: list every result that differs between two snapshots made by tools/baseline.js.
// node tools/compare.js <beforeDir> <afterDir>   (exit 1 if anything changed)
const fs = require('fs'), path = require('path');
const [A, B] = process.argv.slice(2);
const diffs = [];
const walk = (a, b, p) => {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => walk(a[k], b[k], p + '.' + k));
  } else diffs.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
};
const files = new Set([...fs.readdirSync(A), ...fs.readdirSync(B)]);
for (const f of [...files].sort()) {
  const ra = fs.existsSync(path.join(A, f)) ? JSON.parse(fs.readFileSync(path.join(A, f))) : undefined;
  const rb = fs.existsSync(path.join(B, f)) ? JSON.parse(fs.readFileSync(path.join(B, f))) : undefined;
  walk(ra, rb, f);
}
diffs.slice(0, 300).forEach(d => console.log(d));
if (diffs.length > 300) console.log(`... and ${diffs.length - 300} more`);
console.log(diffs.length ? `${diffs.length} result(s) changed. List and explain each in the PR (rule 9).` : 'No result changed.');
process.exit(diffs.length ? 1 : 0);
