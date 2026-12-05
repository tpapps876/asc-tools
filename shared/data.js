/* ASC shared data loader. The ONLY way any tool reads data/.
 * Browser: build.py inlines every data/**.json as globalThis.ASC_DATA before this file.
 * Node: reads data/ from disk and re-reads it when any file in data/ changes (rule 19: no stale data).
 * Override order (rule 2): codes < materials/products < house standards < defaults < project inputs.
 * Keys starting with "_" are notes/sources and are stripped before use.
 */
(function (root) {
  'use strict';
  const ASC = root.ASC = root.ASC || {};
  let DB = null, STAMP = '', CHECKED = 0;

  function strip(o) {
    if (Array.isArray(o)) return o.map(strip);
    if (o === null || typeof o !== 'object') return o;
    const r = {}; Object.keys(o).forEach(k => { if (k[0] !== '_') r[k] = strip(o[k]); }); return r;
  }
  function diskStamp() { // names + modification times of every data file
    const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'data'), parts = [];
    (function walk(d) { fs.readdirSync(d).sort().forEach(f => { const p = path.join(d, f), st = fs.statSync(p); if (st.isDirectory()) walk(p); else parts.push(f + ':' + st.mtimeMs + ':' + st.size); }); })(dir);
    return parts.join('|');
  }
  function readDisk() {
    const fs = require('fs'), path = require('path');
    const dir = path.join(__dirname, '..', 'data'), out = {};
    (function walk(d) {
      fs.readdirSync(d).sort().forEach(f => {
        const p = path.join(d, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (f.endsWith('.json')) out[path.relative(dir, p).replace(/\\/g, '/').replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(p, 'utf8'));
      });
    })(dir);
    return out;
  }
  const onDisk = () => !root.ASC_DATA && typeof require === 'function' && typeof __dirname === 'string';
  function db() {
    if (DB && onDisk() && Date.now() - CHECKED > 1000) { CHECKED = Date.now(); if (diskStamp() !== STAMP) DB = null; }
    if (DB) return DB;
    if (onDisk()) { STAMP = diskStamp(); CHECKED = Date.now(); }
    const raw = root.ASC_DATA || (onDisk() ? readDisk() : null);
    if (!raw) throw new Error('ASC data not loaded: build must inline data/ as ASC_DATA');
    DB = {}; Object.keys(raw).forEach(k => { DB[k] = strip(raw[k]); });
    return DB;
  }
  const clone = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

  /** get('codes/en1990_uk') or get('codes/en1990_uk.psi0.wind'). Missing = error, never a guess (rule 5/12). */
  function get(ref) {
    const D = db(); const files = Object.keys(D).sort((a, b) => b.length - a.length);
    const file = files.find(f => ref === f || ref.startsWith(f + '.'));
    if (!file) throw new Error('ASC data: no file for ' + ref);
    let v = D[file];
    ref.slice(file.length + 1).split('.').filter(Boolean).forEach(k => {
      if (v === null || typeof v !== 'object' || !(k in v)) throw new Error('ASC data: missing ' + ref);
      v = v[k];
    });
    return clone(v);
  }
  function setPath(o, p, v) { const ks = p.split('.'); let t = o; ks.slice(0, -1).forEach(k => { t = t[k] = (t[k] && typeof t[k] === 'object') ? t[k] : {}; }); t[ks[ks.length - 1]] = v; }
  function getPath(o, p) { return p.split('.').reduce((t, k) => (t === null || t === undefined ? undefined : t[k]), o); }

  /** Starting settings for a tool: resolved "from" references (code/material/standard), then generic "values". */
  function defaults(tool) {
    const d = get('defaults/' + tool), s = {};
    Object.keys(d.from || {}).forEach(k => setPath(s, k, get(d.from[k])));
    (function merge(t, v) { Object.keys(v).forEach(k => { if (v[k] && typeof v[k] === 'object' && !Array.isArray(v[k]) && t[k] && typeof t[k] === 'object') merge(t[k], v[k]); else t[k] = clone(v[k]); }); })(s, d.values || {});
    return s;
  }
  const isMissing = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v)) || (Array.isArray(v) && !v.length);
  /** Required project inputs that are missing: [{field, label}] (rule 5: flagged as CHECK, never guessed). */
  function missing(tool, settings, extra) {
    const req = Object.assign({}, get('defaults/' + tool).required || {}, extra || {});
    return Object.keys(req).filter(k => isMissing(getPath(settings, k))).map(k => ({ field: k, label: req[k] }));
  }
  /** fy for a grade value and thickness, using the thickness steps in materials/steel. */
  function fyAtThickness(fy, t) {
    get('materials/steel.fy_reduction_by_thickness').forEach(st => { if (t > st.over) fy -= st.reduce; });
    return fy;
  }
  /** Normal hole diameter d0 = d + clearance (EN 1090-2), worked out from the bolt size (rule 6). */
  function holeDia(d) {
    if (isMissing(d)) return NaN;
    const row = get('codes/en1090-2.hole_clearance').find(r => +d <= r.max_d);
    return +d + row.c;
  }
  ASC.data = { get, defaults, missing, isMissing, getPath, fyAtThickness, holeDia, reload() { DB = null; } };
  ASC.CHECK = 'CHECK';
  if (typeof module !== 'undefined') module.exports = ASC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
