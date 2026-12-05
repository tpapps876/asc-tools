/* ASC-Truss member data: steel strengths, buckling curves, section properties per member and
 * effective-section stress checks. Analysis layer: used by checks.js (EN 1993) and oldcodes.js (BS 5950 / BS 449).
 */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('../../../../shared/data.js');
  const D = ASC.data;
  const num = (v) => (D.isMissing(v) ? NaN : +v); // missing input -> NaN -> CHECK (rule 5)
  const ALPHA = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 };
  const BOLT_AS = D.get('codes/en1993-1-8_uk.bolt_As');
  const holeD0 = TR.holeD0 = (s) => (D.isMissing(s.d0) ? D.holeDia((s.bolt || {}).d) : num(s.d0)); // d0 from bolt size (rule 6)
  const BOLT_GRADE = {}; Object.entries(D.get('codes/en1993-1-8_uk.bolt_grades')).forEach(([k, g]) => { BOLT_GRADE[k] = { fub: g.fub, av: g.alpha_v }; });

  function fyOf(P, mat, t) {
    const s = P.settings;
    return D.fyAtThickness(mat === 'new' ? num(s.fyN) : num(s.fyE), t);
  }
  const fuOf = (P, mat) => mat === 'new' ? +P.settings.fuN : +P.settings.fuE;
  function chi(lam, curve) {
    if (lam <= 0.2) return 1;
    const a = ALPHA[curve] !== undefined ? ALPHA[curve] : 0.49;
    const ph = 0.5 * (1 + a * (lam - 0.2) + lam * lam);
    return Math.min(1, 1 / (ph + Math.sqrt(Math.max(0, ph * ph - lam * lam))));
  }
  TR.chi = chi;

  // ---------------- section data per member ----------------
  const effCache = new Map();
  function effProps(s, removes, scale) {
    const key = s.des + '|' + s.flip + '|' + (scale || 1).toFixed(3) + '|' + removes.map(r => r.part + r.axis + r.from + ':' + r.to).join(',');
    let v = effCache.get(key);
    if (!v) { v = TR.sectionProps(s, removes, scale); effCache.set(key, v); if (effCache.size > 20000) effCache.clear(); }
    return v;
  }
  // stress at a point for gross / effective props
  const sig = (N, M, p, y) => N / p.A - M * (y - p.yc) / p.Iy;

  /** classify one element under a stress pattern; returns {cls, rho, remove, ct, lim, kSig, psi} */
  function elementClass(P, s, el, sA, sB, eps) {
    // sA = stress at root (supported edge), sB = at tip; compression negative
    const ct = Math.abs(el.tip - el.root) / el.t;
    if (el.kind === 'internal') {
      if (sA >= 0 && sB >= 0) return { cls: 1, ct, rho: 1 };
      const s1 = Math.min(sA, sB), s2 = Math.max(sA, sB), psi = s2 / s1; // compression positive ratio
      const lim3 = psi > -1 ? 42 * eps / (0.67 + 0.33 * psi) : 62 * eps * (1 - psi) * Math.sqrt(-psi);
      const lim1 = psi >= 1 ? 33 * eps : 396 * eps / 13; // simplified
      const cls = ct <= lim1 ? 1 : ct <= lim3 ? 3 : 4;
      return { cls, ct, lim: lim3, rho: 1, psi, internal4: cls === 4 };
    }
    if (sA >= 0 && sB >= 0) return { cls: 1, ct, rho: 1 };
    // outstand: σ1 = max compression
    let kSig, psi, tipComp = sB < sA;
    if (tipComp) { psi = sA / sB; kSig = psi >= -3 ? 0.57 - 0.21 * psi + 0.07 * psi * psi : 0.57 - 0.21 * -3 + 0.07 * 9; }
    else { psi = sB / sA; kSig = psi >= 0 ? 0.578 / (psi + 0.34) : psi >= -1 ? 1.7 - 5 * psi + 17.1 * psi * psi : 23.8; }
    let cls, lim3;
    if (el.kind === 'leg' && s.angle && tipComp !== null) {
      // EN 1993-1-1 Table 5.2 sheet 3 (angles in compression)
      const a = s.angle; lim3 = 15 * eps;
      cls = (a.h / a.t <= 15 * eps && (a.b + a.h) / (2 * a.t) <= 11.5 * eps) ? 3 : 4;
      if (psi < 0.5 && cls === 4) cls = ct <= 21 * eps * Math.sqrt(kSig) ? 3 : 4;
    } else {
      lim3 = 21 * eps * Math.sqrt(kSig);
      const l1 = tipComp ? 9 * eps / (psi >= 0.999 ? 1 : 1) : 9 * eps, l2 = 10 * eps;
      cls = ct <= (psi >= 0.999 ? l1 : 9 * eps) ? 1 : ct <= l2 ? 2 : ct <= (psi >= 0.999 ? 14 * eps : lim3) ? 3 : 4;
    }
    if (cls < 4) return { cls, ct, lim: lim3, rho: 1, kSig, psi };
    // effective width, EN 1993-1-5 4.4 (outstand)
    const c = el.cFull ? el.cFull : Math.abs(el.tip - el.root);
    const lamp = (c / el.t) / (28.4 * eps * Math.sqrt(kSig));
    const rho = lamp <= 0.748 ? 1 : Math.min(1, (lamp - 0.188) / (lamp * lamp));
    if (rho >= 1) return { cls: 3, ct, lim: lim3, rho: 1, kSig, psi, lamp };
    // compressed width bc
    const L = el.tip - el.root, dirSign = Math.sign(L), Lab = Math.abs(L);
    let bc = Lab;
    if (sA * sB < 0) bc = Lab * Math.abs(tipComp ? sB : sA) / (Math.abs(sA) + Math.abs(sB));
    let from, to;
    if (tipComp) { // ineffective at the tip end: (1-rho) bc
      from = el.tip - dirSign * (1 - rho) * bc; to = el.tip;
    } else { // compression at root: effective rho*bc from the root, ineffective up to the end of the compressed zone
      from = el.root + dirSign * rho * bc; to = el.root + dirSign * bc;
    }
    return { cls: 4, ct, lim: lim3, rho, kSig, psi, lamp, remove: { part: el.part, axis: el.axis, from, to } };
  }

  /** elastic cross-section check with effective section for Class 4 (EN 1993-1-1 6.2.1(5) / 6.2.9.3 Eq 6.44) */
  function stressCheck(P, info, N, M) {
    const s = info.s, g = info.g;
    const removes = [], els = [];
    let cls = 1, internal4 = false;
    s.els.forEach(el => {
      const part = s.parts[el.part], eps = Math.sqrt(235 / fyOf(P, part.mat, part.t));
      let sA, sB;
      if (el.axis === 'y') { sA = sig(N, M, g, el.root); sB = sig(N, M, g, el.tip); }
      else { const yc = info.partY[el.part]; sA = sB = sig(N, M, g, yc); }
      const r = elementClass(P, s, el, sA, sB, eps);
      r.name = el.name; els.push(r);
      cls = Math.max(cls, r.cls); if (r.internal4) internal4 = true;
      if (r.remove) removes.push(r.remove);
    });
    const e = removes.length ? effProps(s, removes, info.scale) : g;
    const Mp = M - N * (g.yc - e.yc);
    let util = 0, smax = 0, smin = 0, at = '';
    e.polys.forEach(q => {
      const fy = fyOf(P, q.mat, q.t) / P.settings.gM0;
      q.poly.forEach(v => { const sv = N / e.A - Mp * (v[1] - e.yc) / e.Iy; const u = Math.abs(sv) / fy; if (sv > smax) smax = sv; if (sv < smin) smin = sv; if (u > util) { util = u; at = q.mat; } });
    });
    return { util, smax, smin, cls, els, e, removes, eN: e.yc - g.yc, internal4, matAt: at };
  }

  /** stress check of a staged member: stage 1 on the existing section, stage 2 on the strengthened one */
  function stagedStress(P, infoE, infoS, f1, f2) {
    const c1 = stressCheck(P, infoE, f1.N, f1.M), c2 = stressCheck(P, infoS, f2.N, f2.M);
    const e1 = c1.e, e2 = c2.e;
    const M1p = f1.M - f1.N * (infoE.g.yc - e1.yc), M2p = f2.M - f2.N * (infoS.g.yc - e2.yc);
    let util = 0, smax = 0, smin = 0, at = '';
    e2.polys.forEach(q => {
      const fy = fyOf(P, q.mat, q.t) / P.settings.gM0;
      q.poly.forEach(v => {
        let sv = f2.N / e2.A - M2p * (v[1] - e2.yc) / e2.Iy;
        if (q.mat === 'exist') sv += f1.N / e1.A - M1p * (v[1] - e1.yc) / e1.Iy;
        const u = Math.abs(sv) / fy; if (sv > smax) smax = sv; if (sv < smin) smin = sv; if (u > util) { util = u; at = q.mat === 'new' ? 'added steel' : 'existing steel'; }
      });
    });
    return { util, smax, smin, cls: Math.max(c1.cls, c2.cls), s1: c1, s2: c2, e: e2, eN: c2.eN, matAt: at };
  }

  const infoCache = new Map();
  function secInfo(P, s, loss) {
    // the result depends on the steel grades in settings, so they are part of the key (rule 19: no stale results)
    const key = s.des + '|' + s.flip + '|' + loss + '|' + JSON.stringify(P.settings);
    let v = infoCache.get(key); if (v) return v;
    const scale = 1 - loss;
    const g = scale === 1 ? s.g : TR.sectionProps(s, null, scale);
    const partY = s.parts.map(p => { const q = TR.sectionProps({ parts: [p] }, null); return q.yc; });
    const sc = TR.shearCentre(s, g);
    let fyA = 0; s.parts.forEach(p => { const a = Math.abs(TR.sectionProps({ parts: [p] }).A); fyA += a * fyOf(P, p.mat, p.t); });
    v = { s, g, scale, partY, sc, fyMean: fyA / s.g.A, It: s.It * scale, Iw: sc.Iw * scale, Av: s.Av * scale };
    v.pureC = stressCheck(P, v, -1000, 0);
    v.bendPos = stressCheck(P, v, 0, 1e6);
    v.bendNeg = stressCheck(P, v, 0, -1e6);
    // effective resistance to pure compression and Weff for each sign of moment
    v.NRk = v.pureC.e.polys.reduce((a, q) => a + Math.abs(TR.sectionProps({ parts: [{ poly: q.poly }] }).A) * fyOf(P, q.mat, q.t), 0) * (v.pureC.removes.length ? scale : scale);
    v.Aeff = v.pureC.e.A; v.eN = v.pureC.eN;
    const Wc = (c, sign) => { const e = c.e; return sign > 0 ? e.Iy / Math.max(1e-9, e.ymax - e.yc) : e.Iy / Math.max(1e-9, e.yc - e.ymin); };
    v.WcPos = Wc(v.bendPos, 1); v.WcNeg = Wc(v.bendNeg, -1); // compression fibre (top for sagging, bottom for hogging)
    v.WtPos = Wc(v.bendPos, -1); v.WtNeg = Wc(v.bendNeg, 1);
    v.WelMin = Math.min(g.Wtop, g.Wbot);
    infoCache.set(key, v);
    return v;
  }
  TR.secInfo = secInfo;
  TR.stressCheck = stressCheck;

  function Mcr(P, info, L, sign) {
    const E = +P.settings.E, G = +P.settings.G, g = info.g, Iz = g.Iz, It = info.It, Iw = info.Iw;
    const ys = info.sc.y0 * sign, wag = (g.Y3 + g.YZ2) * sign;
    const zj = ys - wag / (2 * g.Iy);
    const a = Math.PI ** 2 * E * Iz / (L * L);
    return a * (Math.sqrt(Iw / Iz + L * L * G * It / (Math.PI ** 2 * E * Iz) + zj * zj) + zj);
  }

  // ---------------- member checks ----------------
  TR.memberGeometry = function (P, mo) {
    const s = P.settings, m = mo.m, role = mo.role, L = mo.L;
    const num = (v) => v === '' || v === undefined || v === null ? null : +v;
    let Lin = num(m.Lin), Lout = num(m.Lout);
    const k = role === 'web' ? +s.kWeb || 1 : +s.kIn || 1;
    if (Lin === null) Lin = L * k;
    if (Lout === null) {
      if (role === 'top') Lout = +s.topLout > 0 ? Math.min(+s.topLout, 1e9) : L;
      else if (role === 'bot') Lout = +s.botLout > 0 ? +s.botLout : L;
      else Lout = L;
      Lout *= role === 'web' ? (+s.kWeb || 1) : (+s.kOut || 1);
    }
    return { Lin, Lout, LLT: Lout };
  };

  /** check one physical member in one combination */
  TR.mem = { BOLT_AS, BOLT_GRADE, Mcr, chi, fuOf, fyOf, holeD0, secInfo, sig, stagedStress, stressCheck };
})(typeof window !== 'undefined' ? window : globalThis);
