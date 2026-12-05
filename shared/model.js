/* ASC project model (rule 13): one typed model per tool, checked against data/schemas/<tool>.project.json
 * and loaded once through ASC.model.load(). Numeric text ("300") becomes a number, "" becomes null;
 * anything else that does not fit the schema stops the load with a list of problems (rule 12).
 * Settings field types come from data/defaults/<tool>.json, so each field has one name and one type.
 */
(function (root) {
  'use strict';
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('./data.js');
  const D = ASC.data;
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /** schema for the settings object, derived from the tool's defaults (number/null -> number, etc.) */
  function settingsSchema(tool, extra) {
    const props = {};
    (function walk(def, out) {
      Object.keys(def).forEach(k => {
        const v = def[k];
        if (v === null || typeof v === 'number') out[k] = { type: 'number', nullable: true };
        else if (typeof v === 'string') out[k] = { type: 'string', nullable: true };
        else if (typeof v === 'boolean') out[k] = { type: 'boolean' };
        else if (Array.isArray(v)) out[k] = { type: 'array' };
        else if (isObj(v)) { out[k] = { type: 'object', properties: {} }; walk(v, out[k].properties); }
      });
    })(D.defaults(tool), props);
    Object.assign(props, extra || {});
    return { type: 'object', properties: props };
  }

  /** check + coerce in place; returns the (possibly replaced) value. Problems go to errs. */
  function check(s, v, path, errs) {
    if (s.settingsOf) s = settingsSchema(s.settingsOf, s.properties);
    if (v === null || v === undefined) { if (!s.nullable && v === null) errs.push(`${path}: is empty`); return v; }
    switch (s.type) {
      case 'number': case 'integer': {
        let n = v;
        if (typeof v === 'string') { if (v.trim() === '') return s.nullable ? null : (errs.push(`${path}: is empty`), v); n = Number(v); }
        if (typeof n !== 'number' || !isFinite(n) || (s.type === 'integer' && !Number.isInteger(n))) { errs.push(`${path}: expected a ${s.type}, got ${JSON.stringify(v)}`); return v; }
        v = n; break;
      }
      case 'string': if (typeof v === 'number') v = String(v); if (typeof v !== 'string') { errs.push(`${path}: expected text`); return v; } break;
      case 'boolean': if (typeof v !== 'boolean') { errs.push(`${path}: expected true/false`); return v; } break;
      case 'array': if (!Array.isArray(v)) { errs.push(`${path}: expected a list`); return v; }
        if (s.items) v.forEach((x, i) => { v[i] = check(s.items, x, `${path}[${i}]`, errs); }); break;
      case 'object': if (!isObj(v)) { errs.push(`${path}: expected an object`); return v; }
        (s.required || []).forEach(k => { if (v[k] === undefined || v[k] === null) errs.push(`${path}.${k}: missing`); });
        Object.keys(s.properties || {}).forEach(k => { if (v[k] !== undefined) v[k] = check(s.properties[k], v[k], `${path}.${k}`, errs); });
        if (s.values) Object.keys(v).forEach(k => { v[k] = check(s.values, v[k], `${path}.${k}`, errs); });
        break;
    }
    if (s.enum && !s.enum.includes(v)) errs.push(`${path}: ${JSON.stringify(v)} is not one of ${s.enum.join(', ')}`);
    return v;
  }

  /** problems with a project, [] if it fits the schema. Does not change the input. */
  function validate(tool, project) {
    const errs = []; check(D.get(`schemas/${tool}.project`), JSON.parse(JSON.stringify(project)), 'project', errs); return errs;
  }

  /** Load a project: fill sections a newer version added, then check and coerce. Throws on problems. */
  function load(tool, raw, blank) {
    const p = JSON.parse(JSON.stringify(raw));
    const d = blank();
    // settings: defaults (code < materials < standards < defaults) overridden by the project's own values
    const ds = d.settings, ps = isObj(p.settings) ? p.settings : {};
    p.settings = Object.assign({}, ds, ps);
    Object.keys(ds).forEach(k => { if (isObj(ds[k]) && isObj(ps[k])) p.settings[k] = Object.assign({}, ds[k], ps[k]); });
    p.meta = Object.assign(d.meta, isObj(p.meta) ? p.meta : {});
    Object.keys(d).forEach(k => { if (p[k] === undefined) p[k] = d[k]; });
    const errs = []; check(D.get(`schemas/${tool}.project`), p, 'project', errs);
    if (errs.length) throw new Error(`This ${tool === 'ltd' ? 'Load Takedown' : 'ASC-Truss'} project does not fit the project format, so it was not loaded:\n- ` + errs.slice(0, 15).join('\n- ') + (errs.length > 15 ? `\n- ...and ${errs.length - 15} more` : ''));
    return p;
  }
  ASC.model = { load, validate, settingsSchema };
  if (typeof module !== 'undefined') module.exports = ASC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
