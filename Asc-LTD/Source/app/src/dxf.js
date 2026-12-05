/* DXF keyplan import: flatten entities (with block inserts), then detect gridlines, columns and walls by layer. */
(function (root) {
  'use strict';

  const UNIT_TO_MM = { 0: 1, 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };

  function cleanMText(s) {
    return String(s || '')
      .replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/\\[~]/g, ' ').trim();
  }

  function mat(a, b, c, d, e, f) { return [a, b, c, d, e, f]; } // x' = a x + c y + e ; y' = b x + d y + f
  function mul(m, n) { // m then n? returns m * n (apply n first, then m)
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  function ap(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  const I = mat(1, 0, 0, 1, 0, 0);

  function bulgePts(p1, p2, bulge) {
    const pts = [];
    const th = 4 * Math.atan(bulge);
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const c = Math.hypot(dx, dy); if (c === 0) return pts;
    const r = c / (2 * Math.sin(th / 2));
    const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
    const h = r * Math.cos(th / 2);
    const nx = -dy / c, ny = dx / c;
    const cx = mx + nx * h, cy = my + ny * h;
    const a0 = Math.atan2(p1[1] - cy, p1[0] - cx);
    const n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 18)));
    for (let k = 1; k < n; k++) { const a = a0 + th * k / n; pts.push([cx + Math.abs(r) * Math.cos(a) * Math.sign(r) * Math.sign(r), cy + Math.abs(r) * Math.sin(a)]); }
    return pts;
  }

  /** Parse DXF text into flat primitives in mm. */
  function parse(text) {
    const Parser = root.DxfParser && (root.DxfParser.default || root.DxfParser);
    const dxf = new Parser().parseSync(text);
    const ins = dxf.header && dxf.header.$INSUNITS;
    const scale = UNIT_TO_MM[ins] || 1;
    const prims = [];
    let insertId = 0;
    const layersSeen = {};

    function emit(p) { layersSeen[p.layer] = (layersSeen[p.layer] || 0) + 1; prims.push(p); }

    function walk(entities, M, layerOverride, insId, depth) {
      if (!entities || depth > 8) return;
      entities.forEach(e => {
        if (e.inPaperSpace) return;
        let layer = e.layer || '0';
        if (layerOverride && layer === '0') layer = layerOverride;
        const T = (x, y) => { const q = ap(M, x, y); return [q[0] * scale, q[1] * scale]; };
        switch (e.type) {
          case 'LINE':
            if (e.vertices && e.vertices.length >= 2) emit({ t: 'pl', layer, ins: insId, closed: false, pts: [T(e.vertices[0].x, e.vertices[0].y), T(e.vertices[1].x, e.vertices[1].y)] });
            break;
          case 'LWPOLYLINE': case 'POLYLINE': {
            const v = (e.vertices || []).filter(p => p && p.x !== undefined);
            if (v.length < 2) break;
            const pts = [];
            for (let i = 0; i < v.length; i++) {
              const a = [v[i].x, v[i].y];
              pts.push(T(a[0], a[1]));
              const nxt = i + 1 < v.length ? v[i + 1] : (e.shape ? v[0] : null);
              if (nxt && v[i].bulge) bulgePts(a, [nxt.x, nxt.y], v[i].bulge).forEach(q => pts.push(T(q[0], q[1])));
            }
            let closed = !!e.shape;
            if (!closed && pts.length > 2) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 * scale + 0.5) { closed = true; pts.pop(); } }
            emit({ t: 'pl', layer, ins: insId, closed, pts });
            break;
          }
          case 'CIRCLE': {
            const c = T(e.center.x, e.center.y);
            const sx = Math.hypot(M[0], M[1]) * scale;
            emit({ t: 'c', layer, ins: insId, x: c[0], y: c[1], r: e.radius * sx });
            break;
          }
          case 'ARC': {
            const pts = []; let a0 = e.startAngle, a1 = e.endAngle; if (a1 < a0) a1 += Math.PI * 2;
            const n = Math.max(4, Math.ceil((a1 - a0) / (Math.PI / 18)));
            for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push(T(e.center.x + e.radius * Math.cos(a), e.center.y + e.radius * Math.sin(a))); }
            emit({ t: 'pl', layer, ins: insId, closed: false, pts });
            break;
          }
          case 'TEXT': case 'MTEXT': case 'ATTDEF': {
            const p = e.startPoint || e.position; if (!p || e.type === 'ATTDEF') break;
            const q = T(p.x, p.y);
            const s = cleanMText(e.text); if (!s) break;
            emit({ t: 'txt', layer, ins: insId, x: q[0], y: q[1], s, h: (e.textHeight || e.height || 250) * Math.hypot(M[0], M[1]) * scale });
            break;
          }
          case 'INSERT': {
            const blk = dxf.blocks && dxf.blocks[e.name]; if (!blk) break;
            const bp = blk.position || { x: 0, y: 0 };
            const r = (e.rotation || 0) * Math.PI / 180, sx = e.xScale || 1, sy = e.yScale || 1;
            const cols = e.columnCount || 1, rows = e.rowCount || 1;
            for (let ci = 0; ci < cols; ci++) for (let ri = 0; ri < rows; ri++) {
              const ox = ci * (e.columnSpacing || 0), oy = ri * (e.rowSpacing || 0);
              // local: translate(-bp) -> scale -> translate(offset) -> rotate -> translate(position)
              let L = mat(1, 0, 0, 1, -bp.x, -bp.y);
              L = mul(mat(sx, 0, 0, sy, 0, 0), L);
              L = mul(mat(1, 0, 0, 1, ox, oy), L);
              L = mul(mat(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0), L);
              L = mul(mat(1, 0, 0, 1, e.position.x, e.position.y), L);
              const id = insId || ('i' + (++insertId));
              walk(blk.entities, mul(M, L), layer, id, depth + 1);
            }
            break;
          }
          default: break;
        }
      });
    }
    walk(dxf.entities, I, null, null, 0);
    const layers = {};
    Object.keys(layersSeen).sort().forEach(n => { layers[n] = { count: layersSeen[n], visible: true, role: guessRole(n) }; });
    return { prims, layers, units: ins, scale };
  }

  function guessRole(name) {
    const n = name.toLowerCase();
    if (/grid/.test(n)) return 'grid';
    if (/col/.test(n)) return 'column';
    if (/wall|core/.test(n)) return 'wall';
    if (/slab|outline|edge|boundary|perim/.test(n)) return 'boundary';
    if (/label|tag|anno|text|ref/.test(n)) return 'label';
    return '';
  }

  function bbox(pts) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    pts.forEach(p => { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); });
    return { minx: a, miny: b, maxx: c, maxy: d, w: c - a, h: d - b, cx: (a + c) / 2, cy: (b + d) / 2 };
  }
  function extents(prims) {
    const pts = [];
    prims.forEach(p => { if (p.t === 'pl') p.pts.forEach(q => pts.push(q)); else if (p.t === 'c') { pts.push([p.x - p.r, p.y - p.r]); pts.push([p.x + p.r, p.y + p.r]); } else if (p.t === 'txt') pts.push([p.x, p.y]); });
    return pts.length ? bbox(pts) : { minx: 0, miny: 0, maxx: 10000, maxy: 10000, w: 10000, h: 10000, cx: 5000, cy: 5000 };
  }

  /** Oriented rectangle of a polygon from its longest edge direction. */
  function orientedRect(pts) {
    let best = 0, ang = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
    }
    const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    pts.forEach(p => { const u = p[0] * ux + p[1] * uy, v = p[0] * vx + p[1] * vy; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); });
    const vm = (v0 + v1) / 2;
    return { L: u1 - u0, t: v1 - v0, ang, p1: [u0 * ux + vm * vx, u0 * uy + vm * vy], p2: [u1 * ux + vm * vx, u1 * uy + vm * vy], c: [((u0 + u1) / 2) * ux + vm * vx, ((u0 + u1) / 2) * uy + vm * vy] };
  }

  /** Detect gridlines: long straight lines on grid layers, named by nearby text. */
  function detectGrids(kp) {
    const roleLayers = layersWithRole(kp, 'grid');
    const ext = extents(kp.prims);
    const minLen = 0.25 * Math.max(ext.w, ext.h);
    const lines = [], texts = [], bubbles = [];
    kp.prims.forEach(p => {
      if (!roleLayers[p.layer]) return;
      if (p.t === 'pl' && !p.closed) {
        for (let i = 0; i + 1 < p.pts.length; i++) {
          const a = p.pts[i], b = p.pts[i + 1];
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= minLen) lines.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
        }
      } else if (p.t === 'txt') texts.push(p);
      else if (p.t === 'c') bubbles.push(p);
    });
    // merge collinear duplicates
    const grids = [];
    lines.forEach(l => {
      const dup = grids.find(g => Math.abs(cross(g, l.x1, l.y1)) < 50 && Math.abs(cross(g, l.x2, l.y2)) < 50);
      if (dup) { // extend
        const pts = [[dup.x1, dup.y1], [dup.x2, dup.y2], [l.x1, l.y1], [l.x2, l.y2]];
        const ux = dup.x2 - dup.x1, uy = dup.y2 - dup.y1; const n = Math.hypot(ux, uy);
        let lo = Infinity, hi = -Infinity, lp, hp;
        pts.forEach(p => { const t = ((p[0] - dup.x1) * ux + (p[1] - dup.y1) * uy) / n; if (t < lo) { lo = t; lp = p; } if (t > hi) { hi = t; hp = p; } });
        dup.x1 = lp[0]; dup.y1 = lp[1]; dup.x2 = hp[0]; dup.y2 = hp[1];
      } else grids.push(Object.assign({ name: '' }, l));
    });
    const R = Math.max(ext.w, ext.h) * 0.06;
    grids.forEach(g => {
      let best = null, bd = Infinity;
      texts.forEach(t => {
        [[g.x1, g.y1], [g.x2, g.y2]].forEach(e => {
          const d = Math.hypot(t.x - e[0], t.y - e[1]);
          if (d < R && d < bd && t.s.length <= 4) { bd = d; best = t; }
        });
      });
      g.name = best ? best.s : '';
    });
    grids.forEach(g => { g.ang = ((Math.atan2(g.y2 - g.y1, g.x2 - g.x1) * 180 / Math.PI) + 180) % 180; });
    return grids;
  }
  function cross(g, x, y) { const dx = g.x2 - g.x1, dy = g.y2 - g.y1, n = Math.hypot(dx, dy) || 1; return ((x - g.x1) * dy - (y - g.y1) * dx) / n; }

  /** Grid reference like "B/3" for a point; "~" when more than tol from the nearest line. */
  function gridRef(grids, x, y, tol) {
    if (!grids || !grids.length) return '';
    const fam = {};
    grids.forEach(g => { const k = Math.round(g.ang / 30) % 6; (fam[k] = fam[k] || []).push(g); });
    const fams = Object.values(fam).sort((a, b) => b.length - a.length).slice(0, 2);
    const parts = fams.map(f => {
      const r0 = f[0]; const rx = r0.x2 - r0.x1, ry = r0.y2 - r0.y1;
      const sd = f.map(g => { const sg = ((g.x2 - g.x1) * rx + (g.y2 - g.y1) * ry) < 0 ? -1 : 1; return { g, d: sg * cross(g, x, y) }; });
      let near = null; sd.forEach(o => { if (!near || Math.abs(o.d) < Math.abs(near.d)) near = o; });
      if (!near || !near.g.name) return '';
      if (Math.abs(near.d) <= (tol || 300)) return near.g.name;
      let lo = null, hi = null;
      sd.forEach(o => { if (o.d < 0 && (!lo || o.d > lo.d)) lo = o; if (o.d > 0 && (!hi || o.d < hi.d)) hi = o; });
      if (lo && hi && lo.g.name && hi.g.name) { const ns = [lo.g.name, hi.g.name].sort(); return ns[0] + '-' + ns[1]; }
      return '~' + near.g.name;
    }).filter(Boolean);
    // letters first, numbers second
    parts.sort((a, b) => (/\d/.test(a.replace('~', '')) ? 1 : 0) - (/\d/.test(b.replace('~', '')) ? 1 : 0));
    return parts.join('/');
  }

  function layersWithRole(kp, role) {
    const o = {}; Object.keys(kp.layers || {}).forEach(n => { if (kp.layers[n].role === role) o[n] = true; }); return o;
  }

  /** Detect columns: block inserts, circles and small closed polylines on column layers. */
  function detectColumns(kp, maxSize) {
    maxSize = maxSize || 1500;
    const L = layersWithRole(kp, 'column');
    const groups = {}; const out = [];
    kp.prims.forEach(p => {
      if (!L[p.layer]) return;
      if (p.ins) { (groups[p.ins] = groups[p.ins] || []).push(p); return; }
      if (p.t === 'c' && p.r * 2 <= maxSize) out.push({ x: p.x, y: p.y, shape: 'circ', b: Math.round(p.r * 2), d: Math.round(p.r * 2) });
      if (p.t === 'pl' && p.closed && p.pts.length >= 3) {
        const r = orientedRect(p.pts);
        if (r.L <= maxSize && r.t <= maxSize && r.t > 50) out.push({ x: r.c[0], y: r.c[1], shape: 'rect', b: Math.round(Math.min(r.L, r.t)), d: Math.round(Math.max(r.L, r.t)), ang: r.ang });
      }
    });
    Object.values(groups).forEach(ps => {
      const pts = [];
      ps.forEach(p => { if (p.t === 'pl') p.pts.forEach(q => pts.push(q)); else if (p.t === 'c') { pts.push([p.x - p.r, p.y - p.r]); pts.push([p.x + p.r, p.y + p.r]); } });
      if (!pts.length) return;
      const bb = bbox(pts);
      if (bb.w <= maxSize && bb.h <= maxSize) {
        const circ = ps.some(p => p.t === 'c') && !ps.some(p => p.t === 'pl' && p.closed);
        out.push({ x: bb.cx, y: bb.cy, shape: circ ? 'circ' : 'rect', b: Math.round(Math.min(bb.w, bb.h)), d: Math.round(Math.max(bb.w, bb.h)) });
      }
    });
    // de-duplicate (e.g. outline + hatch boundary)
    const res = [];
    out.forEach(c => { if (!res.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 100)) res.push(c); });
    return res;
  }

  /** Detect walls: long thin closed polylines, or pairs of parallel lines 100-600 apart. */
  function detectWalls(kp) {
    const Ly = layersWithRole(kp, 'wall');
    const out = []; const segs = [];
    kp.prims.forEach(p => {
      if (!Ly[p.layer] || p.t !== 'pl') return;
      if (p.closed && p.pts.length >= 4) {
        const r = orientedRect(p.pts);
        if (r.L >= 2.5 * r.t && r.t >= 80 && r.t <= 1000) { out.push({ x: r.p1[0], y: r.p1[1], x2: r.p2[0], y2: r.p2[1], t: Math.round(r.t), L: Math.round(r.L) }); return; }
      }
      const pts = p.pts; const n = p.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > 300) segs.push({ a, b, len, used: false }); }
    });
    segs.sort((s1, s2) => s2.len - s1.len);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]; if (s.used) continue;
      const ux = (s.b[0] - s.a[0]) / s.len, uy = (s.b[1] - s.a[1]) / s.len;
      let best = null, bt = Infinity, bo = null;
      for (let j = 0; j < segs.length; j++) {
        if (i === j || segs[j].used) continue;
        const o = segs[j];
        const vx = (o.b[0] - o.a[0]) / o.len, vy = (o.b[1] - o.a[1]) / o.len;
        if (Math.abs(ux * vy - uy * vx) > 0.02) continue; // not parallel
        const dist = Math.abs((o.a[0] - s.a[0]) * -uy + (o.a[1] - s.a[1]) * ux);
        if (dist < 80 || dist > 600) continue;
        const t1 = (o.a[0] - s.a[0]) * ux + (o.a[1] - s.a[1]) * uy, t2 = (o.b[0] - s.a[0]) * ux + (o.b[1] - s.a[1]) * uy;
        const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(s.len, Math.max(t1, t2));
        if (hi - lo < 0.5 * Math.min(s.len, o.len)) continue;
        if (dist < bt) { bt = dist; best = o; bo = [lo, hi]; }
      }
      if (best && bo[1] - bo[0] > 2 * bt) {
        s.used = best.used = true;
        const sideSign = Math.sign((best.a[0] - s.a[0]) * -uy + (best.a[1] - s.a[1]) * ux);
        const nx = -uy * sideSign * bt / 2, ny = ux * sideSign * bt / 2;
        out.push({ x: s.a[0] + ux * bo[0] + nx, y: s.a[1] + uy * bo[0] + ny, x2: s.a[0] + ux * bo[1] + nx, y2: s.a[1] + uy * bo[1] + ny, t: Math.round(bt), L: Math.round(bo[1] - bo[0]) });
      }
    }
    return out;
  }

  /** Largest closed polyline on boundary layers, or null. */
  function detectBoundary(kp) {
    const L = layersWithRole(kp, 'boundary');
    let best = null, ba = 0;
    kp.prims.forEach(p => {
      if (!L[p.layer] || p.t !== 'pl' || !p.closed || p.pts.length < 3) return;
      const a = root.LTD.polyArea(p.pts); if (a > ba) { ba = a; best = p.pts; }
    });
    return best ? best.map(q => [q[0], q[1]]) : null;
  }

  /** Compact numbers to keep saved files small. */
  function compact(prims) {
    const r = (v) => Math.round(v * 10) / 10;
    return prims.map(p => {
      if (p.t === 'pl') return { t: 'pl', layer: p.layer, ins: p.ins || undefined, closed: p.closed || undefined, pts: p.pts.map(q => [r(q[0]), r(q[1])]) };
      if (p.t === 'c') return { t: 'c', layer: p.layer, ins: p.ins || undefined, x: r(p.x), y: r(p.y), r: r(p.r) };
      return { t: 'txt', layer: p.layer, ins: p.ins || undefined, x: r(p.x), y: r(p.y), s: p.s, h: r(p.h) };
    });
  }


  const LABEL_RE = /^[A-Za-z]{1,3}[-_ .]?\d{1,4}[A-Za-z]?$/;
  /** Text labels that look like member references (C1, W12, SW3a), from DXF text and PDF underlay text. Plan coords in mm. */
  function labels(kp) {
    const out = [];
    if (kp && kp.prims) kp.prims.forEach(p => {
      if (p.t !== 'txt') return; const ly = (kp.layers || {})[p.layer] || {};
      if (ly.visible === false || ly.role === 'grid') return;
      const t = String(p.s).trim(); if (LABEL_RE.test(t)) out.push({ s: t.replace(/[-_ .]/g, ''), x: p.x, y: p.y, src: 'dxf' });
    });
    const u = kp && kp.underlay;
    if (u && u.texts && u.iw) u.texts.forEach(t => {
      const s = String(t.s).trim(); if (!LABEL_RE.test(s)) return;
      out.push({ s: s.replace(/[-_ .]/g, ''), x: u.x + t.px / u.iw * u.w, y: u.y + u.h - t.py / u.ih * u.h, src: 'pdf' });
    });
    return out;
  }
  /** Give each detected item the nearest unused label within reach. Mutates items (adds .label). */
  function attachLabels(items, labs, reach) {
    const pairs = [];
    items.forEach((it, i) => {
      const cx = it.x2 !== undefined ? (it.x + it.x2) / 2 : it.x, cy = it.y2 !== undefined ? (it.y + it.y2) / 2 : it.y;
      const R = Math.max(reach || 1500, (it.L || 0) * 0.6);
      labs.forEach((l, k) => { const d = Math.hypot(l.x - cx, l.y - cy); if (d <= R) pairs.push([d, i, k]); });
    });
    pairs.sort((a, b) => a[0] - b[0]);
    const usedI = new Set(), usedK = new Set();
    pairs.forEach(([d, i, k]) => { if (usedI.has(i) || usedK.has(k)) return; usedI.add(i); usedK.add(k); items[i].label = labs[k].s; });
    return items;
  }

  root.LTDdxf = { labels, attachLabels, LABEL_RE, parse, detectGrids, detectColumns, detectWalls, detectBoundary, gridRef, extents, bbox, compact, orientedRect };
  if (typeof module !== 'undefined') module.exports = root.LTDdxf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
