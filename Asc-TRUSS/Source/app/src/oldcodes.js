/* ASC-Truss: member checks to the superseded British Standards, for comparison with EN 1993.
 *  - BS 449-2:1969 (permissible stress, working loads; +25% when wind is included, cl 13)
 *  - BS 5950-1:2000 (limit state, Table 2 load factors)
 * Each code is a complete check on its own: its own load factors, strengths and strut curves.
 */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};
  // all numbers come from data/ through the shared loader (rules 1-4)
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('../../../../shared/data.js');
  const D = ASC.data;
  const num = (v) => (D.isMissing(v) ? NaN : +v); // missing input -> NaN -> CHECK (rule 5)
  TR.CODES = { EC3: 'BS EN 1993-1-1 + UK NA', BS5950: 'BS 5950-1:2000', BS449: 'BS 449-2:1969' };
  TR.CODE_SHORT = { EC3: 'EN 1993', BS5950: 'BS 5950', BS449: 'BS 449' };

  // ---------- strengths ----------
  const fyPart = (P, mat, t) => D.fyAtThickness(mat === 'new' ? num(P.settings.fyN) : num(P.settings.fyE), t);
  // BS 449 Table 2 / Table 17: grade 43 pbt 165 (Ys 250), grade 50 pbt 230 (Ys 350); others 0.6 fy
  function bs449Grade(fy) {
    if (fy >= 345) return { pbt: 230, Ys: 350, pq: 140, name: 'grade 50' };
    if (fy >= 265) return { pbt: 165, Ys: 250, pq: 100, name: 'grade 43' };
    return { pbt: Math.round(0.6 * fy), Ys: Math.round(0.6 * fy / 0.66), pq: Math.round(0.4 * fy), name: 'fy ' + fy };
  }
  TR.bs449Grade = bs449Grade;
  // BS 449 Appendix B: pc = [ (Ys + (η+1)Co)/2 − √(((Ys + (η+1)Co)/2)² − Ys·Co) ] / 1.7, η = 0.3 (l/100r)²
  function bs449pc(lam, Ys, E) {
    if (lam < 1) return Ys / 1.7;
    const Co = Math.PI ** 2 * E / (lam * lam), eta = 0.3 * (lam / 100) ** 2, a = (Ys + (eta + 1) * Co) / 2;
    return (a - Math.sqrt(Math.max(0, a * a - Ys * Co))) / 1.7;
  }
  TR.bs449pc = bs449pc;
  // BS 5950-1 Annex C.1: Perry strut formula
  const ROB = { a: 2.0, b: 3.5, c: 5.5, d: 8.0 };
  function bs5950pc(lam, py, curve, E) {
    const l0 = 0.2 * Math.sqrt(Math.PI ** 2 * E / py);
    if (lam <= l0) return py;
    const eta = Math.max(0, (ROB[curve] || 5.5) * (lam - l0) / 1000), pE = Math.PI ** 2 * E / (lam * lam), phi = (py + (eta + 1) * pE) / 2;
    return pE * py / (phi + Math.sqrt(phi * phi - pE * py));
  }
  TR.bs5950pc = bs5950pc;
  // BS 5950-1 Annex B.2.1: lateral-torsional buckling strength (rolled sections)
  function bs5950pb(lamLT, py, E) {
    const lL0 = 0.4 * Math.sqrt(Math.PI ** 2 * E / py);
    if (lamLT <= lL0) return py;
    const pE = Math.PI ** 2 * E / (lamLT * lamLT), eta = 0.007 * (lamLT - lL0), phi = (py + (eta + 1) * pE) / 2;
    return pE * py / (phi + Math.sqrt(phi * phi - pE * py));
  }
  TR.bs5950pb = bs5950pb;

  // ---------- combinations ----------
  /** BS 5950-1 Table 2 and BS 449 working-load combinations */
  TR.combinationsOld = function (P, scenario, present, code) {
    const has = (c) => present[c], state1 = scenario === 'state1';
    const imp = ['Qa', 'Qr', 'S'].filter(c => has(c) && !(state1 && c === 'Qa'));
    const wind = has('W');
    const isets = [[]];
    for (let mask = 1; mask < (1 << imp.length); mask++) { const set = imp.filter((v, i) => mask & (1 << i)); if (set.includes('Qr') && set.includes('S')) continue; isets.push(set); }
    const out = [], seen = new Set();
    const G = (f) => state1 ? { G1: f, G2: 0 } : { G1: f, G2: f };
    const add = (type, eq, f, allow) => {
      const full = Object.assign({ G1: 0, G2: 0, Gt: 0, Qa: 0, Qr: 0, S: 0, W: 0 }, f);
      const variants = state1 && has('Gt') ? [Object.assign({}, full, { Gt: full.G1 }), full] : [full];
      for (const v of variants) {
        const key = type + TR.CASES.map(c => (+v[c]).toFixed(4)).join(',');
        if (seen.has(key)) continue; seen.add(key);
        out.push({ type, eq, f: v, allow: allow || 1, name: TR.comboName(v, state1) + (allow > 1 ? ' (stresses +25%)' : '') });
      }
    };
    if (code === 'BS5950') {
      const F = D.get('codes/bs5950-1');
      isets.forEach(set => { const f = G(F.dead); set.forEach(c => { f[c] = F.imposed; }); add('ULS', 'D + I', f); });
      if (wind) {
        add('ULS', 'D + W', Object.assign(G(F.dead), { W: F.wind }));
        add('ULS', 'D + W (uplift)', Object.assign(G(F.dead_restoring), { W: F.wind }));
        isets.forEach(set => { if (!set.length || set.includes('Qr')) return; const f = G(F.combined); set.forEach(c => { f[c] = F.combined; }); f.W = F.combined; add('ULS', 'D + I + W', f); });
      }
    } else {
      isets.forEach(set => { const f = G(1); set.forEach(c => { f[c] = 1; }); add('ULS', 'D + I', f, 1); });
      if (wind) isets.forEach(set => { if (set.includes('Qr')) return; const f = G(1); set.forEach(c => { f[c] = 1; }); f.W = 1; add('ULS', set.length ? 'D + I + W' : 'D + W', f, D.get('codes/bs449-2.wind_overstress')); });
    }
    // serviceability: unfactored
    isets.forEach(set => { const f = G(1); set.forEach(c => { f[c] = 1; }); add('SLS', 'service', f); });
    if (wind) isets.forEach(set => { if (set.includes('Qr')) return; const f = G(1); set.forEach(c => { f[c] = 1; }); f.W = 1; add('SLS', 'service', f); });
    (P.combos && P.combos.custom || []).forEach(cu => {
      if (cu.code !== code) return; if (cu.scenario && cu.scenario !== 'all' && cu.scenario !== scenario) return; // custom combinations apply to the code they name
      const f = {}; TR.CASES.forEach(c => { f[c] = +((cu.f || {})[c] ?? ((c === 'G1' || c === 'G2') ? (cu.f || {}).G : 0)) || 0; });
      const al = code === 'BS449' && f.W ? D.get('codes/bs449-2.wind_overstress') : 1; out.push({ type: cu.type || 'ULS', eq: 'custom', f, allow: al, name: (cu.name || TR.comboName(f, state1)) + (al > 1 ? ' (stresses +25%)' : ''), custom: true });
    });
    let u = 0, sl = 0; out.forEach(c => { c.id = c.type === 'ULS' ? (code === 'BS449' ? 'W' : 'F') + (++u) : 'S' + (++sl); });
    return out;
  };

  // ---------- member checks ----------
  const sig = (N, M, g, y) => N / g.A - M * (y - g.yc) / g.Iy;

  /** effective area for angles connected through one leg: BS 449 cl 42 / BS 5950 4.6.3 inputs */
  function angleLegs(s) {
    const a = s.angle, t = a.t, a1 = (a.h - t / 2) * t, a2 = (a.b - t / 2) * t;
    return { a1: s.twin ? 2 * a1 : a1, a2: s.twin ? 2 * a2 : a2 };
  }

  /** BS 5950-1 Table 11 slender check under axial compression; returns the strength ratio pyr/py (3.6.5) */
  function slenderRed(sec, fy, detail) {
    const eps = Math.sqrt(275 / fy); let r = 1, what = '';
    if (sec.angle) { const a = sec.angle; const q = Math.max(a.h / a.t / (15 * eps), a.b / a.t / (15 * eps), sec.single ? (a.b + a.h) / a.t / (24 * eps) : 0); if (q > 1) { r = 1 / (q * q); what = 'angle legs'; } }
    else if (sec.kind === 'TEE' || sec.kind === 'TEE+2RSA') {
      const d = sec.dims; const stem = (sec.kind === 'TEE' ? d.h : d.h - sec.composite.ang.h) / d.tw, fl = (d.b / 2) / d.tf;
      const rs = stem / (18 * eps), rf = fl / (15 * eps), q = Math.max(rs, rf);
      if (q > 1) { r = 1 / (q * q); what = rs > rf ? 'tee stem' : 'flange'; }
    } else if (sec.kind === 'UB') { const d = sec.dims, web = (d.h - 2 * d.tf - 2 * d.r) / d.tw; if (web > 40 * eps) { r = (40 * eps / web) ** 2; what = 'web (axial)'; } }
    return detail ? { red: r, what } : r;
  }

  TR.checkMemberOld = function (P, R, mo, sc, combo, cres, staged, code) {
    const s = P.settings, T = R.topo, E = code === 'BS5950' ? 205000 : +s.E;
    const geo = TR.memberGeometry(P, mo);
    const out = { checks: {} };
    const put = (k, v) => { if (!out.checks[k] || v.u > out.checks[k].u) out.checks[k] = v; };
    const useS = sc === 'staged' || sc === 'strengthened';
    const secSet = useS && R.secS ? R.secS : R.secE;
    const allow = code === 'BS449' ? (combo.allow || 1) : 1;
    let Nmin = 0, Nmax = 0, Mpos = 0, Mneg = 0, Vmax = 0, info0 = null;
    const conn = mo.m.conn || (mo.role === 'web' ? s.defaultConn : 'welded');
    const strengths = (info) => {
      let fyA = 0, A = 0; info.s.parts.forEach(p => { const a = Math.abs(TR.sectionProps({ parts: [p] }).A); A += a; fyA += a * fyPart(P, p.mat, p.t); });
      const fy = fyA / A;
      return { fy, g449: bs449Grade(fy) };
    };
    mo.els.forEach(ei => {
      const e = T.els[ei], p = secSet.prop[ei];
      const info = TR.secInfo(P, p.s, p.loss);
      if (!info0 || info.g.A < info0.g.A) info0 = info;
      const g = info.g, st = strengths(info);
      const tot = cres.total;
      TR.elStations(e, tot.ef[ei], tot.q[ei]).forEach(x => {
        const f = TR.elForces(e, tot.ef[ei], tot.q[ei], x);
        Nmin = Math.min(Nmin, f.N); Nmax = Math.max(Nmax, f.N); Mpos = Math.max(Mpos, f.M); Mneg = Math.min(Mneg, f.M); Vmax = Math.max(Vmax, Math.abs(f.V));
        // extreme-fibre stresses (gross section, elastic); staged: State 1 on the existing section + State 2 on the strengthened one
        let smax = 0, smin = 0, worst = 0, at = '';
        const lim = (mat, t) => { const fy = fyPart(P, mat, t); return code === 'BS449' ? bs449Grade(fy).pbt * allow : fy; };
        if (staged && cres.stage1 && R.secS.prop[ei].s.composite) {
          const pe = R.secE.prop[ei], gE = TR.secInfo(P, pe.s, pe.loss).g;
          const f1 = TR.elForces(e, cres.stage1.ef[ei], cres.stage1.q[ei], x), f2 = TR.elForces(e, cres.stage2.ef[ei], cres.stage2.q[ei], x);
          info.s.parts.forEach(pt => pt.poly.forEach(v => { let sv = sig(f2.N, f2.M, g, v[1]); if (pt.mat === 'exist') sv += sig(f1.N, f1.M, gE, v[1]); smax = Math.max(smax, sv); smin = Math.min(smin, sv); const u = Math.abs(sv) / lim(pt.mat, pt.t); if (u > worst) { worst = u; at = pt.mat === 'new' ? 'added steel' : 'existing steel'; } }));
          put('cs', { u: worst, N: f.N, M: f.M, x: e.x0 + x, smax, smin, staged: true, N1: f1.N, M1: f1.M, N2: f2.N, M2: f2.M, at, ref: code === 'BS449' ? 'cl 14, stresses summed' : '4.8, stresses summed', cls: '' });
        } else {
          const red = code === 'BS5950' ? slenderRed(info.s, st.fy) : 1;
          info.s.parts.forEach(pt => pt.poly.forEach(v => { const sv = sig(f.N, f.M, g, v[1]); smax = Math.max(smax, sv); smin = Math.min(smin, sv); const u = Math.abs(sv) / (lim(pt.mat, pt.t) * (sv < 0 ? red : 1)); if (u > worst) worst = u; }));
          put('cs', code === 'BS449' ? { u: worst, N: f.N, M: f.M, x: e.x0 + x, smax, smin, allow, ref: 'cl 14b / Table 2 (combined stress at each section)', cls: '' }
            : { u: worst, N: f.N, M: f.M, x: e.x0 + x, smax, smin, red, cls: red < 1 ? 4 : 3, ref: '4.8.2 / 4.8.3.2 elastic (Mc = py·Z)' + (red < 1 ? ', compression limited to pyr (3.6.5)' : '') });
        }
        const Av = info.Av, pq = code === 'BS449' ? st.g449.pq * allow : 0.6 * st.fy;
        put('shear', { u: Math.abs(f.V) / (Av * pq), V: f.V, Vpl: Av * pq, ref: code === 'BS449' ? 'cl 23 (average shear)' : '4.2.3' });
      });
    });
    const info = info0, g = info.g, st = strengths(info), fy = st.fy, G4 = st.g449;
    const sec = info.s, single = !!sec.single, twin = !!sec.twin;
    // section classification (BS 5950 Table 11) and slender reduction (3.6.5)
    let pyr = fy, slender = '', cls5950 = '';
    if (code === 'BS5950') { const r = slenderRed(sec, fy, true); pyr = fy * r.red; slender = r.what; cls5950 = r.red < 1 ? 4 : 3; }
    // slenderness
    let lam, lamNote = '', pcFactor = 1;
    const L = mo.L, oneBolt = /^1/.test(conn);
    if (single) {
      if (code === 'BS449') { lam = (oneBolt ? 1.0 : 0.85) * L / g.iv; if (oneBolt) pcFactor = 0.8; lamNote = `cl 30c: ${oneBolt ? '1.0' : '0.85'}L/rvv${oneBolt ? ', pc × 0.8' : ''}`; }
      else { lam = oneBolt ? Math.max(L / g.iv, 0.7 * L / g.iv + 30, L / Math.min(g.iy, g.iz)) : Math.max(0.85 * L / g.iv, 0.7 * L / g.iv + 15, L / Math.min(g.iy, g.iz)); if (oneBolt) pcFactor = 0.8; lamNote = `4.7.10.2 discontinuous single angle (${oneBolt ? '1 bolt, Pc × 0.8' : '2+ bolts or welded'})`; }
    } else if (twin && mo.role === 'web') {
      lam = Math.max(0.85 * geo.Lin / g.iy, geo.Lout / g.iz); lamNote = code === 'BS449' ? 'cl 30c(ii) double angles, 0.85L in plane' : '4.7.10.3 double angles, 0.85L in plane';
    } else { lam = Math.max(geo.Lin / g.iy, geo.Lout / g.iz); lamNote = 'Lin/ry, Lout/rz'; }
    // tension
    if (Nmax > 0) {
      const holes = +mo.m.holes || 0, d0 = TR.holeD0(s);
      const tH = sec.angle ? sec.angle.t : (sec.dims && sec.dims.tw) || 10;
      const Anet = g.A - holes * d0 * tH;
      let Pt, note = '';
      if (sec.angle && (single || twin)) {
        const { a1, a2 } = angleLegs(sec);
        if (code === 'BS449') { const k = twin ? 5 * a1 / (5 * a1 + a2) : 3 * a1 / (3 * a1 + a2); const Ae = a1 + k * a2 - (/bolt/.test(conn) ? (twin ? 2 : 1) * d0 * tH : 0); Pt = Ae * G4.pbt * allow; note = `cl 42: a1 + k·a2, k = ${k.toFixed(2)}`; }
        else { const bolted = /bolt/.test(conn); const Ae = Math.min(g.A, 1.2 * (g.A - (bolted ? (twin ? 2 : 1) * d0 * tH : 0))); const red = twin ? (bolted ? 0.25 : 0.15) : (bolted ? 0.5 : 0.3); Pt = fy * (Ae - red * a2); note = `4.6.3.${twin ? 2 : 1}: py(Ae − ${red}a2)`; }
      } else {
        Pt = code === 'BS449' ? Anet * G4.pbt * allow : fy * Math.min(g.A, 1.2 * Anet);
        note = holes ? `${holes} hole(s)` : '';
      }
      put('ten', { u: Nmax / Pt, N: Nmax, NtRd: Pt, note, ref: code === 'BS449' ? 'cl 41 / 42' : '4.6' });
      out.lamT = lam;
    }
    // compression
    let pc = 0, Pc = 0;
    if (Nmin < 0) {
      const NEd = -Nmin;
      if (code === 'BS449') { pc = bs449pc(lam, G4.Ys, E) * pcFactor * allow; Pc = pc * g.A; }
      else { const curve = sec.kind === 'UB' ? (geo.Lin / g.iy >= geo.Lout / g.iz ? 'a' : 'b') : 'c'; pc = bs5950pc(lam, pyr, curve, E) * pcFactor; Pc = pc * g.A; }
      put('comp', { u: NEd / Pc, N: -NEd, pc, Pc, lam, lamNote, pyr: code === 'BS5950' ? pyr : null, slender, ref: code === 'BS449' ? 'cl 30 / Table 17 (Appendix B)' : '4.7.4 / Annex C' });
      out.lamC = lam;
    }
    // bending, lateral-torsional buckling and combined
    const Mx = Math.max(Mpos, -Mneg);
    if (Mx > 1e5) {
      [[Mpos, 1], [-Mneg, -1]].forEach(([Mv, sign]) => {
        if (Mv <= 1e5) return;
        const Zc = sign > 0 ? g.Iy / g.ytop : g.Iy / g.ybot, Zt = sign > 0 ? g.Iy / g.ybot : g.Iy / g.ytop;
        const lamLT = mo.role === 'web' ? 0 : geo.LLT / g.iz;
        let pbc, Mb, McRd;
        if (code === 'BS449') {
          // compressive bending stress limited by a strut-curve reading of the l/ry ratio (conservative stand-in for Table 3)
          pbc = Math.min(G4.pbt, bs449pc(lamLT, G4.Ys, E) * 1.7 / 1.5) * allow; Mb = pbc * Zc; McRd = G4.pbt * allow * Math.min(Zc, Zt);
          put('ltb', { u: Mv / Mb, M: Mv * sign, pbc, W: Zc, Mb, lam: lamLT, ref: 'cl 19 / 20 (pbc from l/ry, simplified)' });
          if (Nmin < 0) { const fc = -Nmin / g.A, fbc = Mv / Zc; put('int', { u: (fc / pc + fbc / pbc), fc, fbc, pc, pbc, N: Nmin, M: Mv * sign, ref: 'cl 14a: fc/pc + fbc/pbc ≤ 1' }); }
        } else {
          const pb = mo.role === 'web' ? pyr : bs5950pb(lamLT, pyr, E);
          Mb = pb * Zc; McRd = pyr * Math.min(Zc, Zt);
          put('ltb', { u: Mv / Mb, M: Mv * sign, pb, W: Zc, Mb, lam: lamLT, ref: '4.3.6 / Annex B.2.1 (λLT = LE/ry, u = v = 1)' });
          if (Nmin < 0) {
            const Fc = -Nmin;
            put('int', { u: Math.max(Fc / Pc + Mv / (pyr * Zc), Fc / Pc + Mv / Mb), N: Nmin, M: Mv * sign, Pc, Mb, ref: '4.8.3.3.1 simplified, m = mLT = 1.0' });
          }
        }
      });
    }
    out.N = { min: Nmin, max: Nmax }; out.M = { pos: Mpos, neg: Mneg }; out.V = Vmax; out.geo = geo; out.cls = code === 'BS5950' ? cls5950 : '';
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
