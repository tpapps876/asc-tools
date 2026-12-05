/* ASC-Truss import helpers: CSV geometry (nodes / members), node loads, and the 2638 section mapping. */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};

  TR.parseCSV = function (text) {
    const rows = []; let row = [], cell = '', q = false;
    text = String(text || '').replace(/^﻿/, '');
    const delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  };
  const numv = (s) => { const v = parseFloat(String(s).replace(/,/g, '')); return isFinite(v) ? v : null; };
  const findCol = (head, res) => head.findIndex(h => res.some(r => r.test(h)));

  /** Nodes CSV: Node, X (mm), Y (mm), Description. X/Y in m are detected (all |values| < 200). */
  TR.importNodes = function (text) {
    const rows = TR.parseCSV(text); if (!rows.length) return { err: 'The file is empty' };
    const head = rows[0].map(h => String(h).trim().toLowerCase());
    let ci = findCol(head, [/^node/, /^id$/, /^name/]), cx = findCol(head, [/^x/]), cy = findCol(head, [/^y/]), cd = findCol(head, [/desc|note/]);
    let body = rows.slice(1);
    if (ci < 0 || cx < 0 || cy < 0) { ci = 0; cx = 1; cy = 2; cd = 3; body = rows; if (numv(rows[0][1]) === null) body = rows.slice(1); }
    const nodes = []; const errs = [];
    body.forEach((r, k) => {
      const id = String(r[ci] || '').trim(); const x = numv(r[cx]), y = numv(r[cy]);
      if (!id) return; if (x === null || y === null) { errs.push(`Row ${k + 2}: ${id} has no X or Y`); return; }
      nodes.push({ id, x, y, desc: cd >= 0 ? String(r[cd] || '').trim() : '' });
    });
    const metres = nodes.length && nodes.every(n => Math.abs(n.x) < 200 && Math.abs(n.y) < 200) && nodes.some(n => n.x % 1 !== 0);
    if (metres) nodes.forEach(n => { n.x *= 1000; n.y *= 1000; });
    return { nodes, errs, metres };
  };

  /** Members CSV: Member, Node i, Node j, Length, Section ref, Group, Strengthening / note */
  TR.importMembers = function (text) {
    const rows = TR.parseCSV(text); if (!rows.length) return { err: 'The file is empty' };
    const head = rows[0].map(h => String(h).trim().toLowerCase());
    const cm = findCol(head, [/^member/, /^id$/, /^name/]), ci = findCol(head, [/node\s*i|^i$|start|from/]), cj = findCol(head, [/node\s*j|^j$|end|to/]);
    const cs = findCol(head, [/section/]), cg = findCol(head, [/group|type|role/]), cn = findCol(head, [/strength|note|comment/]);
    if (cm < 0 || ci < 0 || cj < 0) return { err: 'Could not find the Member, Node i and Node j columns' };
    const members = [];
    rows.slice(1).forEach(r => {
      const id = String(r[cm] || '').trim(); if (!id) return;
      const m = { id, i: String(r[ci] || '').trim(), j: String(r[cj] || '').trim(), sec: cs >= 0 ? String(r[cs] || '').trim() : '', grp: cg >= 0 ? String(r[cg] || '').trim() : '', note: cn >= 0 ? String(r[cn] || '').trim() : '' };
      // spliced chord: "SB02/SB01 (splice in panel at x=12,698 from end)"
      const sp = m.sec.match(/^\s*([^/(]+?)\s*\/\s*([^\s(]+)\s*(?:\((.*)\))?/);
      if (sp) { m.sec = sp[1].trim(); m.sec2 = sp[2].trim(); const xm = (sp[3] || m.note).match(/x\s*=\s*([\d,.]+)/i); if (xm) m.spliceFromEnd = numv(xm[1]); }
      members.push(m);
    });
    return { members };
  };

  /** finish an import: splice positions, supports, strengthening notes, section refs */
  TR.applyGeometry = function (P, nodes, members) {
    if (nodes) P.nodes = nodes.map(n => Object.assign({ sup: '' }, n));
    if (members) P.members = members;
    const xs = P.nodes.map(n => n.x), xmin = Math.min(...xs), xmax = Math.max(...xs), span = xmax - xmin;
    P.members.forEach(m => {
      if (m.spliceFromEnd !== undefined) {
        const ni = TR.nodeById(P, m.i);
        if (ni) m.spliceX = (ni.x - xmin) < span / 2 ? xmin + m.spliceFromEnd : xmax - m.spliceFromEnd;
        delete m.spliceFromEnd;
      }
      if (TR.role(m) === 'top' && /2\s*No\.?\s*90x90x7/i.test(m.note || '') && !m.secS) m.secS = 'SB02+D1';
    });
    // supports: lowest nodes at each end of the bottom chord
    if (!P.nodes.some(n => n.sup)) {
      const bots = new Set(); P.members.filter(m => TR.role(m) === 'bot').forEach(m => { bots.add(m.i); bots.add(m.j); });
      const cand = P.nodes.filter(n => bots.has(n.id));
      const pool = cand.length ? cand : P.nodes;
      const left = pool.reduce((a, n) => (n.x < a.x || (n.x === a.x && n.y < a.y)) ? n : a, pool[0]);
      const right = pool.reduce((a, n) => (n.x > a.x || (n.x === a.x && n.y < a.y)) ? n : a, pool[0]);
      if (left) left.sup = 'pin'; if (right && right !== left) right.sup = 'roller';
    }
    // section refs that are not defined yet
    const refs = new Set();
    P.members.forEach(m => { [m.sec, m.sec2, m.secS].forEach(r => { if (r) refs.add(r.replace(/^2\s*No\.?\s*/i, '').trim()); }); });
    refs.forEach(r => {
      if (P.sections.find(s => s.ref.toLowerCase() === r.toLowerCase())) return;
      const known = TR.KNOWN_REFS[r.toUpperCase()];
      if (known) P.sections.push(Object.assign({ ref: r }, known));
      else if (!TR.parseSection(r).err) return; // a direct designation
      else P.sections.push({ ref: r, des: '', note: 'Enter the section designation' });
    });
    return P;
  };

  // DR-S-201 P03 schedule (brief 2638-asc-br-261121, section 1.3)
  TR.KNOWN_REFS = {
    SB01: { des: 'TEE 210x267x51', note: 'Bottom chord, middle. Cut from 533x210x101 UB, flange down' },
    SB02: { des: 'TEE 191x229x37', note: 'Top chord (flange up) and bottom chord ends (flange down). Cut from 457x191x74 UB' },
    SB03: { des: 'RSA 100x100x8', note: 'Verticals 5-6' },
    SB04: { des: 'RSA 100x65x7', note: 'K diagonals' },
    SB05: { des: 'RSA 90x90x7', note: 'Verticals 7-14' },
    SB06: { des: 'RSA 90x90x6', note: 'Diagonals 4-6' },
    SB07: { des: 'RSA 80x60x7', note: 'Diagonals 7-9' },
    SB08: { des: 'RSA 60x60x6', note: 'End diagonal, diagonals 1-3; 2No. for verticals 1-4' },
    SC01: { des: 'UB 533x210x82', note: 'Columns' },
    SC02: { des: 'UB 254x146x31', note: 'Gable posts (GL A)' },
    'SB02+D1': { des: 'TEE+2RSA 191x229x37 + 90x90x7 tp0', note: 'Detail 1: SB02 + 2No. 90x90x7 RSA (S355) bolted either side, M16 at 300 crs' },
  };

  /** node loads CSV: Node, Case, Fx, Fy(down), Description */
  TR.importNodeLoads = function (text) {
    const rows = TR.parseCSV(text); if (!rows.length) return { err: 'The file is empty' };
    const head = rows[0].map(h => String(h).trim().toLowerCase());
    const cn = findCol(head, [/node/]), cc = findCol(head, [/case/]), cx = findCol(head, [/fx|horiz/]), cy = findCol(head, [/fy|down|vert|load|p\b/]), cd = findCol(head, [/desc|note/]);
    if (cn < 0 || cy < 0) return { err: 'Need at least Node and Fy (down) columns' };
    const out = [];
    rows.slice(1).forEach(r => { const node = String(r[cn] || '').trim(); if (!node) return; out.push({ node, case: cc >= 0 ? String(r[cc] || 'G').trim() : 'G', Fx: cx >= 0 ? numv(r[cx]) || 0 : 0, Fy: numv(r[cy]) || 0, desc: cd >= 0 ? String(r[cd] || '') : '', stage1: false }); });
    return { rows: out };
  };
})(typeof window !== 'undefined' ? window : globalThis);
