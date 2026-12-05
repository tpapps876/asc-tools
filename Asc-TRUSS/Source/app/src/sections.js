/* ASC-Truss section library.
 * Sections are built from plate rectangles and root fillets, so every property is calculated
 * from the nominal dimensions (EN 10056-1 angles, BS 4-1 UB and tees cut from UB).
 * Section coordinates: z = across the truss (out of plane), y = in the plane of the truss (up).
 */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};

  // UB: h, b, tw, tf, r (mm)  BS 4-1
  const UB = {
    '254x146x31': [251.4, 146.1, 6.0, 8.6, 7.6], '254x146x37': [256.0, 146.4, 6.3, 10.9, 7.6], '254x146x43': [259.6, 147.3, 7.2, 12.7, 7.6],
    '305x165x40': [303.4, 165.0, 6.0, 10.2, 8.9], '356x171x45': [351.4, 171.1, 7.0, 9.7, 10.2],
    '406x178x54': [402.6, 177.7, 7.7, 10.9, 10.2], '406x178x60': [406.4, 177.9, 7.9, 12.8, 10.2], '406x178x67': [409.4, 178.8, 8.8, 14.3, 10.2],
    '457x191x67': [453.4, 189.9, 8.5, 12.7, 10.2], '457x191x74': [457.0, 190.4, 9.0, 14.5, 10.2], '457x191x82': [460.0, 191.3, 9.9, 16.0, 10.2], '457x191x89': [463.4, 191.9, 10.5, 17.7, 10.2],
    '533x210x82': [528.3, 208.8, 9.6, 13.2, 12.7], '533x210x92': [533.1, 209.3, 10.1, 15.6, 12.7], '533x210x101': [536.7, 210.0, 10.8, 17.4, 12.7], '533x210x109': [539.5, 210.8, 11.6, 18.8, 12.7],
  };
  // Tees cut from UB: designation b x d x mass -> parent UB
  const TEE = {
    '178x203x27': '406x178x54', '178x203x30': '406x178x60', '178x203x34': '406x178x67',
    '191x229x34': '457x191x67', '191x229x37': '457x191x74', '191x229x41': '457x191x82', '191x229x45': '457x191x89',
    '210x267x41': '533x210x82', '210x267x46': '533x210x92', '210x267x51': '533x210x101', '210x267x55': '533x210x109',
  };
  // RSA: h x b x t -> root radius r1 (mm)  EN 10056-1
  const RSA = {
    '40x40x4': 6, '40x40x5': 6, '45x45x5': 7, '50x50x5': 7, '50x50x6': 7, '60x60x5': 8, '60x60x6': 8, '60x60x8': 8,
    '65x65x7': 9, '70x70x6': 9, '70x70x7': 9, '75x75x6': 9, '75x75x8': 9, '80x80x8': 10, '80x80x10': 10,
    '90x90x6': 11, '90x90x7': 11, '90x90x8': 11, '90x90x10': 11, '100x100x8': 12, '100x100x10': 12, '100x100x12': 12,
    '120x120x10': 13, '120x120x12': 13, '150x150x10': 16, '150x150x12': 16, '150x150x15': 16,
    '75x50x6': 7, '75x50x8': 7, '80x60x7': 8, '100x65x7': 10, '100x65x8': 10, '100x75x8': 10, '120x80x8': 11, '120x80x10': 11, '150x90x10': 12, '150x100x10': 12,
  };
  TR.library = { UB, TEE, RSA };

  // ---------- polygon integration (Green's theorem, 3-point Gauss on each edge: exact to degree 5) ----------
  const GP = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
  function lineInt(poly, F) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], dy = b[1] - a[1];
      if (!dy) continue;
      for (const [x, w] of GP) { const t = 0.5 * (x + 1); s += 0.5 * w * F(a[0] + t * (b[0] - a[0]), a[1] + t * dy) * dy; }
    }
    return s;
  }
  function polyArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  // integrals of a set of polygons about given origin (z0,y0): A, Sz, Sy, Iyy=∫y², Izz=∫z², Izy=∫zy, plus cubic terms
  function integrate(polys, z0, y0) {
    const r = { A: 0, Sz: 0, Sy: 0, Iy: 0, Iz: 0, Izy: 0, Y3: 0, YZ2: 0, Z3: 0, ZY2: 0 };
    for (const p0 of polys) {
      const p = p0.map(q => [q[0] - (z0 || 0), q[1] - (y0 || 0)]);
      const sg = polyArea(p) >= 0 ? 1 : -1;
      r.A += sg * lineInt(p, (z) => z);
      r.Sz += sg * lineInt(p, (z) => z * z / 2);          // ∫z dA
      r.Sy += sg * lineInt(p, (z, y) => z * y);            // ∫y dA
      r.Iy += sg * lineInt(p, (z, y) => z * y * y);        // ∫y² dA
      r.Iz += sg * lineInt(p, (z) => z * z * z / 3);       // ∫z² dA
      r.Izy += sg * lineInt(p, (z, y) => z * z * y / 2);   // ∫zy dA
      r.Y3 += sg * lineInt(p, (z, y) => z * y * y * y);    // ∫y³ dA
      r.YZ2 += sg * lineInt(p, (z, y) => z * z * z * y / 3); // ∫y z² dA
      r.Z3 += sg * lineInt(p, (z) => z * z * z * z / 4);   // ∫z³ dA
      r.ZY2 += sg * lineInt(p, (z, y) => z * z * y * y / 2); // ∫z y² dA
    }
    return r;
  }
  // Sutherland-Hodgman clip against axis-aligned half plane. axis 0=z, 1=y. keep side: 'lt' keeps coord<=v, 'gt' keeps >=v
  function clip(poly, axis, v, keep) {
    const inside = (p) => keep === 'lt' ? p[axis] <= v + 1e-9 : p[axis] >= v - 1e-9;
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) { const t = (v - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    return out.length >= 3 && Math.abs(polyArea(out)) > 1e-9 ? out : null;
  }
  TR.clipPoly = clip;
  const rect = (z0, z1, y0, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1]];
  // concave root fillet: square corner region minus quarter circle. corner (zc,yc) is the re-entrant corner; sz,sy = direction into the fillet
  function fillet(zc, yc, r, sz, sy, n) {
    n = n || 8;
    const pts = [[zc, yc], [zc + sz * r, yc]];
    // arc centred at (zc+sz*r, yc+sy*r) from (zc+sz*r, yc) to (zc, yc+sy*r)
    const cz = zc + sz * r, cy = yc + sy * r;
    for (let k = 1; k < n; k++) { const a = (Math.PI / 2) * k / n; pts.push([cz - sz * r * Math.sin(a), cy - sy * r * Math.cos(a)]); }
    pts.push([zc, yc + sy * r]);
    return pts;
  }

  // ---------- builders ----------
  // part: {poly, mat, t, name}; element: {part, axis ('y'|'z'), root, tip, t, kind:'outstand'|'internal'|'leg', name}
  function buildUB(d, mat) {
    const [h, b, tw, tf, r] = d, H = h / 2;
    const parts = [
      { poly: rect(-b / 2, b / 2, H - tf, H), mat, t: tf, name: 'top flange' },
      { poly: rect(-b / 2, b / 2, -H, -H + tf), mat, t: tf, name: 'bottom flange' },
      { poly: rect(-tw / 2, tw / 2, -H + tf, H - tf), mat, t: tw, name: 'web' },
      { poly: fillet(tw / 2, H - tf, r, 1, -1), mat, t: tf, name: 'fillet' }, { poly: fillet(-tw / 2, H - tf, r, -1, -1), mat, t: tf, name: 'fillet' },
      { poly: fillet(tw / 2, -H + tf, r, 1, 1), mat, t: tf, name: 'fillet' }, { poly: fillet(-tw / 2, -H + tf, r, -1, 1), mat, t: tf, name: 'fillet' },
    ];
    const els = [
      { part: 0, axis: 'z', root: tw / 2 + r, tip: b / 2, t: tf, kind: 'outstand', name: 'top flange (right)' },
      { part: 0, axis: 'z', root: -tw / 2 - r, tip: -b / 2, t: tf, kind: 'outstand', name: 'top flange (left)' },
      { part: 1, axis: 'z', root: tw / 2 + r, tip: b / 2, t: tf, kind: 'outstand', name: 'bottom flange (right)' },
      { part: 1, axis: 'z', root: -tw / 2 - r, tip: -b / 2, t: tf, kind: 'outstand', name: 'bottom flange (left)' },
      { part: 2, axis: 'y', root: -H + tf + r, tip: H - tf - r, t: tw, kind: 'internal', name: 'web' },
    ];
    const Av = Math.max(0, partsArea(parts) - 2 * b * tf + (tw + 2 * r) * tf);
    const It = (2 * b * tf ** 3 + (h - 2 * tf) * tw ** 3) / 3;
    return { parts, els, Av, It, flanges: { top: { y: H - tf / 2, Iz: tf * b ** 3 / 12 }, bot: { y: -H + tf / 2, Iz: tf * b ** 3 / 12 } }, curve: { ip: h / b > 1.2 ? 'a' : 'b', op: h / b > 1.2 ? 'b' : 'c', tf: 'b', lt: h / b <= 2 ? 'a' : 'b' }, ltMethod: 'rolled', dims: { h, b, tw, tf, r } };
  }
  function buildTee(u, mat) { // flange up, top of flange at y=0
    const [h, b, tw, tf, r] = u, d = h / 2;
    const parts = [
      { poly: rect(-b / 2, b / 2, -tf, 0), mat, t: tf, name: 'flange' },
      { poly: rect(-tw / 2, tw / 2, -d, -tf), mat, t: tw, name: 'stem' },
      { poly: fillet(tw / 2, -tf, r, 1, -1), mat, t: tf, name: 'fillet' }, { poly: fillet(-tw / 2, -tf, r, -1, -1), mat, t: tf, name: 'fillet' },
    ];
    const els = [
      { part: 0, axis: 'z', root: tw / 2 + r, tip: b / 2, t: tf, kind: 'outstand', name: 'flange (right)' },
      { part: 0, axis: 'z', root: -tw / 2 - r, tip: -b / 2, t: tf, kind: 'outstand', name: 'flange (left)' },
      { part: 1, axis: 'y', root: -tf - r, tip: -d, t: tw, kind: 'outstand', name: 'stem' },
    ];
    const A = partsArea(parts);
    const Av = Math.max(tw * (d - tf), A - b * tf + (tw + 2 * r) * tf / 2); // EN 1993-1-1 6.2.6(3)(a)
    const It = (b * tf ** 3 + (d - tf) * tw ** 3) / 3;
    return { parts, els, Av, It, flanges: { top: { y: -tf / 2, Iz: tf * b ** 3 / 12 }, bot: null }, curve: { ip: 'c', op: 'c', tf: 'c', lt: 'd' }, ltMethod: 'general', dims: { h: d, b, tw, tf, r } };
  }
  // single angle, heel at origin, vertical leg h (in plane) up +y, horizontal leg b along +z (sz=-1 mirrors)
  function angleParts(h, b, t, r, z0, y0, sz, sy, mat) {
    const Z = (z) => z0 + sz * z, Y = (y) => y0 + sy * y;
    const rr = (a, bb, c, dd) => { const z1 = Z(a), z2 = Z(bb), y1 = Y(c), y2 = Y(dd); return rect(Math.min(z1, z2), Math.max(z1, z2), Math.min(y1, y2), Math.max(y1, y2)); };
    const fp = fillet(t, t, r, 1, 1).map(p => [Z(p[0]), Y(p[1])]);
    const r2 = r / 2, arc = (cz, cy, a0) => { const o = []; for (let k = 0; k <= 6; k++) { const a = a0 + (Math.PI / 2) * k / 6; o.push([cz + r2 * Math.cos(a), cy + r2 * Math.sin(a)]); } return o; };
    // legs with toe radius r2 on the inner corner of each toe
    const vl = [[0, 0], [t, 0]].concat(arc(t - r2, h - r2, 0), [[0, h]]).map(p => [Z(p[0]), Y(p[1])]);
    const hl = [[t, 0], [b, 0]].concat(arc(b - r2, t - r2, 0), [[t, t]]).map(p => [Z(p[0]), Y(p[1])]);
    return [
      { poly: vl, mat, t, name: 'vertical leg' },
      { poly: hl, mat, t, name: 'horizontal leg' },
      { poly: fp, mat, t, name: 'fillet' },
    ];
  }
  function buildRSA(h, b, t, r, mat) {
    const parts = angleParts(h, b, t, r, 0, 0, 1, 1, mat);
    const els = [
      { part: 0, axis: 'y', root: t + r, tip: h, t, kind: 'leg', name: 'vertical leg', cFull: h },
      { part: 1, axis: 'z', root: t + r, tip: b, t, kind: 'leg', name: 'horizontal leg', cFull: b },
    ];
    return { parts, els, Av: h * t, It: (h + b - t) * t ** 3 / 3, angle: { h, b, t }, flanges: null, curve: { ip: 'b', op: 'b', v: 'b', tf: 'b', lt: 'd' }, ltMethod: 'general', single: true, dims: { h, b, t, r } };
  }
  function build2RSA(h, b, t, r, g, mat) { // back to back, vertical legs at the gap, horizontal legs at the bottom
    const pa = angleParts(h, b, t, r, g / 2, 0, 1, 1, mat), pb = angleParts(h, b, t, r, -g / 2, 0, -1, 1, mat);
    const parts = pa.concat(pb);
    const els = [
      { part: 1, axis: 'z', root: g / 2 + t + r, tip: g / 2 + b, t, kind: 'leg', name: 'horizontal leg (right)', cFull: b },
      { part: 4, axis: 'z', root: -g / 2 - t - r, tip: -g / 2 - b, t, kind: 'leg', name: 'horizontal leg (left)', cFull: b },
      { part: 0, axis: 'y', root: t + r, tip: h, t, kind: 'leg', name: 'vertical leg (right)', cFull: h },
      { part: 3, axis: 'y', root: t + r, tip: h, t, kind: 'leg', name: 'vertical leg (left)', cFull: h },
    ];
    const flI = (2 * t * ((g / 2 + b) ** 3 - (g / 2) ** 3)) / 3;
    return { parts, els, Av: 2 * h * t, It: 2 * (h + b - t) * t ** 3 / 3, angle: { h, b, t }, twin: { g }, flanges: { top: null, bot: { y: t / 2, Iz: flI } }, curve: { ip: 'c', op: 'c', tf: 'c', lt: 'd' }, ltMethod: 'general', dims: { h, b, t, r, g } };
  }
  // Tee (flange up) + 2 angles with their vertical legs against the stem (packer tp) and horizontal legs out at the stem tip
  function buildTee2RSA(u, ang, tp, matT, matA) {
    const tee = buildTee(u, matT), [h, b, t, r] = ang, d = tee.dims.h, tw = tee.dims.tw;
    const pa = angleParts(h, b, t, r, tw / 2 + tp, -d, 1, 1, matA), pb = angleParts(h, b, t, r, -tw / 2 - tp, -d, -1, 1, matA);
    const parts = tee.parts.concat(pa, pb);
    const n0 = tee.parts.length;
    const els = tee.els.map(e => e.name === 'stem' ? Object.assign({}, e, { tip: -d + h, name: 'stem (above angles)' }) : e).concat([
      { part: n0 + 1, axis: 'z', root: tw / 2 + tp + t + r, tip: tw / 2 + tp + b, t, kind: 'outstand', name: 'angle leg (right)' },
      { part: n0 + 4, axis: 'z', root: -tw / 2 - tp - t - r, tip: -tw / 2 - tp - b, t, kind: 'outstand', name: 'angle leg (left)' },
    ]);
    const z1 = tw / 2 + tp, botIz = (2 * t * ((z1 + b) ** 3 - z1 ** 3)) / 3 + (h - t) * 2 * (((z1 + t) ** 3 - z1 ** 3) / 3) * 0;
    return {
      parts, els, Av: tee.Av + 2 * h * t, It: tee.It + 2 * (h + b - t) * t ** 3 / 3,
      flanges: { top: tee.flanges.top, bot: { y: -d + t / 2, Iz: botIz } }, curve: { ip: 'c', op: 'c', tf: 'c', lt: 'd' }, ltMethod: 'general',
      composite: { tee: u, ang: { h, b, t, r }, tp, d, tw, angParts: [n0, n0 + 1, n0 + 2, n0 + 3, n0 + 4, n0 + 5] }, dims: { h: d, b: tee.dims.b, tw, tf: tee.dims.tf, r: tee.dims.r },
    };
  }
  function partsArea(parts) { return parts.reduce((a, p) => a + Math.abs(polyArea(p.poly)), 0); }

  // ---------- designation parser ----------
  const num = (s) => s.split('x').map(Number);
  function parse(des) {
    des = String(des || '').trim().replace(/\s+/g, ' ');
    let m;
    if ((m = des.match(/^UB\s*([\d.]+x[\d.]+x[\d.]+)$/i))) { const d = UB[m[1]]; return d ? { kind: 'UB', key: m[1], d } : { err: `UB ${m[1]} is not in the library` }; }
    if ((m = des.match(/^TEE\s*\+\s*2\s*RSA\s*([\d.]+x[\d.]+x[\d.]+)\s*\+\s*([\d.]+x[\d.]+x[\d.]+)(?:\s*tp\s*([\d.]+))?$/i))) {
      const p = TEE[m[1]]; if (!p) return { err: `Tee ${m[1]} is not a rolled tee in the library` };
      const a = num(m[2]); const r = RSA[m[2]]; if (!r) return { err: `RSA ${m[2]} is not in the library` };
      return { kind: 'TEE+2RSA', key: m[1], ak: m[2], u: UB[p], a: a.concat([r]), tp: +(m[3] || 0) };
    }
    if ((m = des.match(/^TEE\s*([\d.]+x[\d.]+x[\d.]+)$/i))) { const p = TEE[m[1]]; return p ? { kind: 'TEE', key: m[1], u: UB[p], parent: p } : { err: `Tee ${m[1]} is not a rolled tee in the library` + suggest(m[1], TEE) }; }
    if ((m = des.match(/^2\s*RSA\s*([\d.]+x[\d.]+x[\d.]+)(?:\s*g\s*([\d.]+))?$/i))) { const r = RSA[m[1]]; if (!r) return { err: `RSA ${m[1]} is not in the library` }; return { kind: '2RSA', key: m[1], a: num(m[1]).concat([r]), g: m[2] === undefined ? 10 : +m[2] }; }
    if ((m = des.match(/^RSA\s*([\d.]+x[\d.]+x[\d.]+)$/i))) { const r = RSA[m[1]]; if (!r) return { err: `RSA ${m[1]} is not in the library` + suggest(m[1], RSA) }; return { kind: 'RSA', key: m[1], a: num(m[1]).concat([r]) }; }
    return { err: `Cannot read section "${des}". Use UB 533x210x82, TEE 191x229x37, RSA 90x90x7, 2RSA 60x60x6 g10 or TEE+2RSA 191x229x37 + 90x90x7 tp0` };
  }
  function suggest(k, lib) {
    const [a, b, c] = num(k); let best = null, bd = 1e9;
    for (const key of Object.keys(lib)) { const [x, y, z] = num(key); const dd = Math.abs(x - a) + Math.abs(y - b) + Math.abs(z - c) * 3; if (dd < bd) { bd = dd; best = key; } }
    return best && bd < 15 ? `. Did you mean ${best}?` : '';
  }
  TR.parseSection = parse;

  const cache = new Map();
  /** Build a section. flip: true mirrors it top to bottom (tee flange down). */
  function section(des, opts) {
    opts = opts || {};
    const flip = !!opts.flip, key = des + '|' + flip;
    if (cache.has(key)) return cache.get(key);
    const p = parse(des);
    if (p.err) { cache.set(key, p); return p; }
    let s;
    if (p.kind === 'UB') s = buildUB(p.d, 'exist');
    else if (p.kind === 'TEE') s = buildTee(p.u, 'exist');
    else if (p.kind === 'RSA') s = buildRSA(p.a[0], p.a[1], p.a[2], p.a[3], 'exist');
    else if (p.kind === '2RSA') s = build2RSA(p.a[0], p.a[1], p.a[2], p.a[3], p.g, 'exist');
    else s = buildTee2RSA(p.u, p.a, p.tp, 'exist', 'new');
    s.kind = p.kind; s.des = des; s.flip = flip;
    if (flip) {
      s.parts = s.parts.map(q => Object.assign({}, q, { poly: q.poly.map(v => [v[0], -v[1]]).reverse() }));
      s.els = s.els.map(e => e.axis === 'y' ? Object.assign({}, e, { root: -e.root, tip: -e.tip }) : e);
      if (s.flanges) { const t = s.flanges.top, b = s.flanges.bot; s.flanges = { top: b ? { y: -b.y, Iz: b.Iz } : null, bot: t ? { y: -t.y, Iz: t.Iz } : null }; }
    }
    s.g = props(s, null);
    cache.set(key, s);
    return s;
  }
  TR.section = section;

  /**
   * Properties of a section, optionally with ineffective bands removed.
   * remove: [{part, axis, from, to}]  scale: area factor for section loss (0..1)
   */
  function props(s, remove, scale) {
    let polys = s.parts.map((p, i) => ({ poly: p.poly, i, mat: p.mat, t: p.t }));
    if (remove && remove.length) {
      for (const rm of remove) {
        const out = [];
        for (const q of polys) {
          if (q.i !== rm.part) { out.push(q); continue; }
          const ax = rm.axis === 'z' ? 0 : 1, lo = Math.min(rm.from, rm.to), hi = Math.max(rm.from, rm.to);
          const a = clip(q.poly, ax, lo, 'lt'), b = clip(q.poly, ax, hi, 'gt');
          if (a) out.push(Object.assign({}, q, { poly: a })); if (b) out.push(Object.assign({}, q, { poly: b }));
        }
        polys = out;
      }
    }
    const I0 = integrate(polys.map(q => q.poly));
    const A = I0.A, zc = I0.Sz / A, yc = I0.Sy / A;
    const I = integrate(polys.map(q => q.poly), zc, yc);
    const Iy = I.Iy, Iz = I.Iz, Izy = I.Izy; // Iy = ∫y² (in-plane bending), Iz = ∫z² (out of plane)
    const avg = (Iy + Iz) / 2, rad = Math.sqrt(((Iy - Iz) / 2) ** 2 + Izy ** 2);
    let ymax = -1e9, ymin = 1e9, zmax = -1e9, zmin = 1e9;
    for (const q of polys) for (const v of q.poly) { ymax = Math.max(ymax, v[1]); ymin = Math.min(ymin, v[1]); zmax = Math.max(zmax, v[0]); zmin = Math.min(zmin, v[0]); }
    const f = scale || 1;
    const r = {
      A: A * f, yc, zc, Iy: Iy * f, Iz: Iz * f, Izy: Izy * f, Iu: (avg + rad) * f, Iv: (avg - rad) * f,
      ytop: ymax - yc, ybot: yc - ymin, zmax, zmin, ymax, ymin, polys, Y3: I.Y3 * f, YZ2: I.YZ2 * f,
    };
    r.iy = Math.sqrt(r.Iy / r.A); r.iz = Math.sqrt(r.Iz / r.A); r.iv = Math.sqrt(r.Iv / r.A); r.iu = Math.sqrt(r.Iu / r.A);
    r.Wtop = r.Iy / r.ytop; r.Wbot = r.Iy / r.ybot;
    r.mass = r.A * 7850e-6;
    return r;
  }
  TR.sectionProps = props;

  /** plastic modulus about the in-plane bending axis (horizontal) */
  TR.plasticW = function (s) {
    const polys = s.parts.map(p => p.poly);
    const A = s.g.A; let lo = s.g.ymin, hi = s.g.ymax;
    const areaAbove = (y) => polys.reduce((a, p) => { const c = clip(p, 1, y, 'gt'); return a + (c ? Math.abs(polyArea(c)) : 0); }, 0);
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (areaAbove(mid) > A / 2) lo = mid; else hi = mid; }
    const yp = (lo + hi) / 2;
    let W = 0;
    for (const p of polys) {
      for (const [side, keep] of [[1, 'gt'], [-1, 'lt']]) {
        const c = clip(p, 1, yp, keep); if (!c) continue;
        const I0 = integrate([c]); W += side * (I0.Sy - yp * I0.A);
      }
    }
    return { Wpl: W, ypna: yp };
  };

  /** shear centre (y), warping constant, Wagner integral helper for a section with properties g */
  TR.shearCentre = function (s, g) {
    g = g || s.g;
    let ys, Iw = 0;
    if (s.single) { ys = 0 + s.angle.t / 2; } // heel (leg intersection) - approx
    else if (s.flanges) {
      const t = s.flanges.top, b = s.flanges.bot;
      if (t && b) { ys = (t.Iz * t.y + b.Iz * b.y) / (t.Iz + b.Iz); Iw = t.Iz * b.Iz * (t.y - b.y) ** 2 / (t.Iz + b.Iz); }
      else ys = (t || b).y;
    } else ys = g.yc;
    if (s.single) { // single angle: heel point
      const sz = 1; ys = s.angle.t / 2; return { ys, zs: sz * s.angle.t / 2, y0: ys - g.yc, z0: s.angle.t / 2 - g.zc, Iw: 0 };
    }
    return { ys, zs: 0, y0: ys - g.yc, z0: 0, Iw };
  };

  TR.libraryList = function () {
    const out = [];
    Object.keys(TEE).forEach(k => out.push('TEE ' + k));
    Object.keys(RSA).forEach(k => out.push('RSA ' + k));
    Object.keys(UB).forEach(k => out.push('UB ' + k));
    return out;
  };

  /** SVG sketch of a section */
  TR.sectionSVG = function (s, size, remove) {
    size = size || 160;
    const g = s.g, w = g.zmax - g.zmin, h = g.ymax - g.ymin, sc = (size - 20) / Math.max(w, h);
    const X = (z) => 10 + (z - g.zmin) * sc + ((size - 20) - w * sc) / 2, Y = (y) => 10 + (g.ymax - y) * sc + ((size - 20) - h * sc) / 2;
    const path = (p) => 'M' + p.map(v => X(v[0]).toFixed(1) + ',' + Y(v[1]).toFixed(1)).join('L') + 'Z';
    let out = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="secsvg">`;
    s.parts.forEach(p => { out += `<path d="${path(p.poly)}" class="${p.mat === 'new' ? 'secnew' : 'secold'}"/>`; });
    if (remove) { const e = props(s, remove); s.parts.forEach(() => { }); out += e.polys.map(q => `<path d="${path(q.poly)}" class="seceff"/>`).join(''); }
    out += `<line x1="0" x2="${size}" y1="${Y(g.yc)}" y2="${Y(g.yc)}" class="secaxis"/><line y1="0" y2="${size}" x1="${X(g.zc)}" x2="${X(g.zc)}" class="secaxis"/>`;
    return out + '</svg>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
