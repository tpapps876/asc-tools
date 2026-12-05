/* Reaction import + compare (RAM / Tekla / any table). Pure functions, no DOM. */
(function (root) {
  'use strict';
  const norm = (s) => String(s === undefined || s === null ? '' : s).toLowerCase().replace(/[\s\-_.]+/g, '');
  const num = (s) => { if (typeof s === 'number') return s; const v = parseFloat(String(s || '').replace(/,(?=\d{3}\b)/g, '').replace(/[^0-9eE+\-.]/g, '')); return isNaN(v) ? NaN : v; };

  const RE = {
    member: /member|column|col\b|label|ref|name|wall|support|node|pier|id\b/i,
    level: /level|floor|storey|story|lvl/i,
    g: /dead|perm|\bgk?\b|\bdl\b|sdl|self|finish|clad/i,
    q: /live|imp|\bqk?\b|\bll\b|snow|roof ?live|\blr\b/i,
    x: /^\s*x\b|x[\s-]*(coord|loc|pos)|easting/i,
    y: /^\s*y\b|y[\s-]*(coord|loc|pos)|northing/i,
    grid: /grid/i,
    lc: /load ?case|case|lc\b|load ?type|combination/i,
    val: /^\s*(fz|fy|axial|reaction|value|force|p|n|rz)\b/i,
  };

  // ---- text to rows (csv / tsv / semicolon / fixed width) ----
  function splitLine(l, delim) {
    if (delim === 'ws') return l.trim().split(/\s{2,}|\t/).map(s => s.trim());
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === delim && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out.map(s => s.trim());
  }
  function parseText(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim().length && !/^[\s=\-_*]+$/.test(l));
    if (!lines.length) return [];
    const sample = lines.slice(0, 40).join('\n');
    const cnt = (c) => (sample.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length;
    let delim = cnt('\t') >= lines.slice(0, 40).length ? '\t' : cnt(';') > cnt(',') ? ';' : cnt(',') >= Math.min(lines.length, 40) ? ',' : 'ws';
    return lines.map(l => splitLine(l, delim));
  }
  // ExcelJS worksheet -> rows of strings / numbers
  function sheetRows(ws) {
    const rows = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const r = [];
      row.eachCell({ includeEmpty: true }, (c, i) => {
        let v = c.value;
        if (v && typeof v === 'object') v = v.result !== undefined ? v.result : v.richText ? v.richText.map(t => t.text).join('') : v.text !== undefined ? v.text : v instanceof Date ? v.toISOString().slice(0, 10) : '';
        r[i - 1] = v === null || v === undefined ? '' : v;
      });
      for (let i = 0; i < r.length; i++) if (r[i] === undefined) r[i] = '';
      if (r.some(v => String(v).trim() !== '')) rows.push(r.map(v => typeof v === 'number' ? v : String(v).trim()));
    });
    return rows;
  }
  // pick the sheet that looks most like a reaction table
  function bestSheet(wb) {
    let best = null, score = -1;
    wb.eachSheet(ws => { const rows = sheetRows(ws); const h = findHeader(rows); const s = (h.score * 1000) + rows.length; if (s > score) { score = s; best = { name: ws.name, rows }; } });
    return best;
  }
  // header row = first row (in the first 30) that names a member column and a load column
  function findHeader(rows) {
    let bi = 0, bs = 0;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = rows[i].map(String); let s = 0;
      if (r.some(c => RE.member.test(c))) s += 2;
      if (r.some(c => RE.level.test(c))) s += 1;
      if (r.some(c => RE.g.test(c) || RE.lc.test(c))) s += 2;
      if (r.some(c => RE.q.test(c))) s += 1;
      if (r.filter(c => c && isNaN(+c)).length < 2) s = 0;
      if (s > bs) { bs = s; bi = i; }
    }
    return { index: bi, score: bs };
  }
  function table(rows) {
    const h = findHeader(rows);
    const head = (rows[h.index] || []).map((c, i) => String(c || '').trim() || 'Column ' + (i + 1));
    const body = rows.slice(h.index + 1).filter(r => r.some(c => String(c).trim() !== ''));
    return { head, rows: body };
  }

  const idx = (head, re, not) => head.findIndex((h, i) => re.test(h) && !(not || []).includes(i));
  const caseKind = (s) => RE.q.test(s) ? 'q' : RE.g.test(s) ? 'g' : '';

  // default mapping from header names
  function guessMap(head, rows, prev) {
    const m = { layout: 'cols', member: -1, level: -1, g: [], q: [], lc: -1, val: -1, cases: {}, x: -1, y: -1, grid: -1, factor: 1, xyScale: 1, cumulative: false, abs: true, newMembers: 'create', levelAlias: {} };
    m.member = idx(head, RE.member, []); if (m.member < 0) m.member = 0;
    m.level = idx(head, RE.level, [m.member]);
    m.lc = idx(head, RE.lc, [m.member, m.level]);
    const used = [m.member, m.level, m.lc];
    m.x = idx(head, RE.x, used); m.y = idx(head, RE.y, used.concat([m.x])); m.grid = idx(head, RE.grid, used);
    if (m.x >= 0) { const u = head[m.x]; m.xyScale = /[(\[]\s*m\s*[)\]]|\bm$/i.test(u) ? 1000 : /[(\[]\s*(ft|feet)\s*[)\]]/i.test(u) ? 304.8 : 1; }
    const skip = new Set(used.concat([m.x, m.y, m.grid]).filter(i => i >= 0));
    const numeric = (i) => rows.slice(0, 20).some(r => !isNaN(num(r[i])));
    head.forEach((h, i) => { if (skip.has(i) || !numeric(i)) return; const k = caseKind(h); if (k === 'g') m.g.push(i); else if (k === 'q') m.q.push(i); });
    if (m.lc >= 0 && !m.g.length) {
      m.layout = 'case';
      m.val = idx(head, RE.val, Array.from(skip)); if (m.val < 0) m.val = head.findIndex((h, i) => !skip.has(i) && numeric(i));
      distinctCases(rows, m.lc).forEach(c => { m.cases[c] = caseKind(c); });
    } else m.lc = -1;
    // carry over everything the user chose last time, by header name
    if (prev) {
      const byName = (n) => n === undefined || n === null || n === '' ? -1 : head.indexOf(n);
      ['member', 'level', 'lc', 'val', 'x', 'y', 'grid'].forEach(k => { if (prev.names && k in prev.names) m[k] = byName(prev.names[k]); });
      if (prev.names) { if (prev.names.g) m.g = prev.names.g.map(byName).filter(i => i >= 0); if (prev.names.q) m.q = prev.names.q.map(byName).filter(i => i >= 0); }
      ['layout', 'factor', 'xyScale', 'cumulative', 'abs', 'newMembers'].forEach(k => { if (k in prev) m[k] = prev[k]; });
      m.levelAlias = Object.assign({}, prev.levelAlias || {});
      if (m.layout === 'case' && m.lc >= 0) distinctCases(rows, m.lc).forEach(c => { m.cases[c] = prev.cases && c in prev.cases ? prev.cases[c] : caseKind(c); });
    }
    return m;
  }
  // a mapping that can be saved in the project (by header name, not column number)
  function saveMap(m, head) {
    const nm = (i) => i >= 0 ? head[i] : '';
    return { layout: m.layout, factor: m.factor, xyScale: m.xyScale, cumulative: m.cumulative, abs: m.abs, newMembers: m.newMembers, levelAlias: m.levelAlias, cases: m.cases,
      names: { member: nm(m.member), level: nm(m.level), lc: nm(m.lc), val: nm(m.val), x: nm(m.x), y: nm(m.y), grid: nm(m.grid), g: m.g.map(nm), q: m.q.map(nm) } };
  }
  function distinctCases(rows, i) { const s = []; rows.forEach(r => { const v = String(r[i] || '').trim(); if (v && !s.includes(v)) s.push(v); }); return s.slice(0, 60); }
  function distinctLevels(rows, i) { return i < 0 ? [] : distinctCases(rows, i); }

  // level name in the file -> project level id
  function levelResolver(project, m) {
    const lv = {}; project.levels.forEach(l => { lv[norm(l.name)] = l.id; });
    const strip = (s) => norm(s).replace(/^(level|floor|storey|story|lvl|l)/, '');
    const lv2 = {}; project.levels.forEach(l => { lv2[strip(l.name)] = l.id; });
    return (name) => {
      const a = m.levelAlias[name]; if (a === '-') return null; if (a) return project.levels.some(l => l.id === a) ? a : null;
      return lv[norm(name)] || lv2[strip(name)] || null;
    };
  }

  // rows -> {byRef:{ref:{type,x,y,grid,cells:{lid:{g,q}}}}, unknownLevels:[], skipped}
  function extract(project, tbl, m) {
    const res = levelResolver(project, m), li = {}; project.levels.forEach((l, i) => { li[l.id] = i; });
    const out = {}, unknown = new Set(); let used = 0, skipped = 0;
    const defLevel = m.level < 0 ? (m.levelAlias['*'] || (project.levels[project.levels.length - 1] || {}).id) : null;
    const f = +m.factor || 1, sc = +m.xyScale || 1, ab = (v) => m.abs ? Math.abs(v) : v;
    tbl.rows.forEach(r => {
      const ref = String(r[m.member] || '').trim(); if (!ref) { skipped++; return; }
      let lid = defLevel;
      if (m.level >= 0) { const ln = String(r[m.level] || '').trim(); lid = res(ln); if (!lid) { if (!(m.levelAlias[ln] === '-')) unknown.add(ln); skipped++; return; } }
      let g = 0, q = 0, any = false;
      if (m.layout === 'case') {
        const k = m.cases[String(r[m.lc] || '').trim()]; const v = num(r[m.val]);
        if (!k || isNaN(v)) { skipped++; return; }
        if (k === 'g') g = ab(v) * f; else q = ab(v) * f; any = true;
      } else {
        m.g.forEach(i => { const v = num(r[i]); if (!isNaN(v)) { g += ab(v) * f; any = true; } });
        m.q.forEach(i => { const v = num(r[i]); if (!isNaN(v)) { q += ab(v) * f; any = true; } });
      }
      const key = norm(ref);
      const o = out[key] = out[key] || { ref, type: /^w/i.test(ref) ? 'wall' : 'column', cells: {} };
      if (m.x >= 0 && !isNaN(num(r[m.x]))) o.x = num(r[m.x]) * sc;
      if (m.y >= 0 && !isNaN(num(r[m.y]))) o.y = num(r[m.y]) * sc;
      if (m.grid >= 0 && String(r[m.grid] || '').trim()) o.grid = String(r[m.grid]).trim();
      if (!any) return;
      const c = o.cells[lid] = o.cells[lid] || { g: 0, q: 0 };
      c.g += g; c.q += q; used++;
    });
    if (m.cumulative) Object.values(out).forEach(o => {
      const ids = Object.keys(o.cells).sort((a, b) => li[a] - li[b]); let pg = 0, pq = 0;
      ids.forEach(id => { const c = o.cells[id], cg = c.g, cq = c.q; c.g = cg - pg; c.q = cq - pq; pg = cg; pq = cq; });
    });
    Object.values(out).forEach(o => Object.values(o.cells).forEach(c => { c.g = Math.round(c.g * 1000) / 1000; c.q = Math.round(c.q * 1000) / 1000; }));
    return { byRef: out, unknownLevels: Array.from(unknown), used, skipped };
  }

  // compare imported values with the project; returns a list of proposed changes
  function compare(project, ex, opts) {
    opts = opts || {};
    const tolAbs = opts.tolAbs ?? 0.05, tolRel = opts.tolRel ?? 0.005;
    const items = [], li = {}; project.levels.forEach((l, i) => { li[l.id] = i; });
    const lname = {}; project.levels.forEach(l => { lname[l.id] = l.name; });
    const byRef = {}; project.members.forEach(mm => { byRef[norm(mm.ref)] = mm; });
    const differs = (a, b) => Math.abs(a - b) > Math.max(tolAbs, tolRel * Math.max(Math.abs(a), Math.abs(b)));
    let same = 0;
    Object.keys(ex.byRef).forEach(key => {
      const o = ex.byRef[key], mm = byRef[key];
      if (!mm) {
        items.push({ kind: 'member', ref: o.ref, type: o.type, x: o.x, y: o.y, grid: o.grid, on: opts.newMembers !== 'skip' });
      } else if (o.x !== undefined && o.y !== undefined) {
        const has = mm.x !== undefined && mm.x !== null && mm.x !== '';
        const moved = has && Math.hypot(+mm.x - o.x, +mm.y - o.y) > (opts.posTol || 50);
        if (!has || moved) items.push({ kind: 'pos', ref: mm.ref, memberId: mm.id, ox: has ? +mm.x : null, oy: has ? +mm.y : null, x: o.x, y: o.y, on: !has });
      }
      const L = mm ? (project.loads[mm.id] || {}) : {};
      Object.keys(o.cells).sort((a, b) => li[a] - li[b]).forEach(lid => {
        const n = o.cells[lid], c = L[lid] || {};
        const og = c.g === undefined || c.g === '' ? null : +c.g, oq = c.q === undefined || c.q === '' ? null : +c.q;
        const blank = og === null && oq === null;
        const ch = blank || differs(og || 0, n.g) || differs(oq || 0, n.q);
        if (!ch) { same++; return; }
        const base = Math.abs(og || 0) + Math.abs(oq || 0), d = Math.abs(n.g - (og || 0)) + Math.abs(n.q - (oq || 0));
        items.push({ kind: blank ? 'new' : 'change', ref: o.ref, memberId: mm ? mm.id : null, levelId: lid, level: lname[lid], og, oq, g: n.g, q: n.q, pct: blank || !base ? null : 100 * d / base, on: !(opts.newMembers === 'skip' && !mm) });
      });
      // cells in the project for this member that the import no longer has
      if (mm) Object.keys(L).forEach(lid => {
        if (o.cells[lid] || !(lid in li)) return; const c = L[lid] || {};
        if ((+c.g || 0) === 0 && (+c.q || 0) === 0) return;
        items.push({ kind: 'gone', ref: mm.ref, memberId: mm.id, levelId: lid, level: lname[lid], og: +c.g || 0, oq: +c.q || 0, g: 0, q: 0, on: false });
      });
    });
    // members with loads that are not in the import at all
    project.members.forEach(mm => {
      if (ex.byRef[norm(mm.ref)]) return;
      const L = project.loads[mm.id] || {}; const any = Object.values(L).some(c => (+c.g || 0) || (+c.q || 0));
      if (any) items.push({ kind: 'missing', ref: mm.ref, memberId: mm.id, on: false });
    });
    return { items, same };
  }

  // apply the ticked items; returns ids of cells written ("mid|lid")
  function apply(project, items, mk) {
    const touched = [];
    const byRef = {}; project.members.forEach(mm => { byRef[norm(mm.ref)] = mm; });
    items.filter(i => i.on && i.kind === 'member').forEach(i => { byRef[norm(i.ref)] = mk(i); });
    items.filter(i => i.on).forEach(i => {
      const mm = i.memberId ? project.members.find(x => x.id === i.memberId) : byRef[norm(i.ref)];
      if (!mm) return;
      if (i.kind === 'pos') { mm.x = i.x; mm.y = i.y; if (mm.type === 'wall') { delete mm.x2; delete mm.y2; } return; }
      if (i.kind === 'missing') { project.loads[mm.id] = {}; return; }
      if (i.kind === 'new' || i.kind === 'change' || i.kind === 'gone') {
        const L = project.loads[mm.id] = project.loads[mm.id] || {};
        if (i.kind === 'gone') delete L[i.levelId]; else L[i.levelId] = { g: i.g, q: i.q };
        touched.push(mm.id + '|' + i.levelId);
      }
    });
    return touched;
  }

  root.LTDreact = { parseText, sheetRows, bestSheet, table, guessMap, saveMap, distinctLevels, distinctCases, levelResolver, extract, compare, apply, norm, num };
})(typeof window !== 'undefined' ? window : globalThis);
