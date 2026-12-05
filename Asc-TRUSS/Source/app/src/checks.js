/* ASC-Truss member checks to BS EN 1993-1-1 / 1-5 / 1-8 with the UK NA, deflection, reactions and the rule-based audit. */
(function (root) {
  'use strict';
  const TR = root.TR = root.TR || {};
  // all numbers come from data/ through the shared loader (rules 1-4)
  const ASC = root.ASC && root.ASC.data ? root.ASC : require('../../../../shared/data.js');
  const D = ASC.data;
  const num = (v) => (D.isMissing(v) ? NaN : +v); // missing input -> NaN -> CHECK (rule 5)
  const { BOLT_AS, BOLT_GRADE, Mcr, chi, fuOf, fyOf, holeD0, secInfo, sig, stagedStress, stressCheck } = TR.mem; // members.js

  function checkMember(P, R, mo, sc, combo, cres, staged) {
    const s = P.settings, T = R.topo, E = +s.E, gM1 = +s.gM1, gM0 = +s.gM0, gM2 = +s.gM2;
    const geo = TR.memberGeometry(P, mo);
    const out = { checks: {} };
    const put = (k, v) => { if (!out.checks[k] || v.u > out.checks[k].u) out.checks[k] = v; };
    const useS = sc === 'staged' || sc === 'strengthened';
    const secSet = useS && R.secS ? R.secS : R.secE;
    let Nmin = 0, Nmax = 0, Mpos = 0, Mneg = 0, Vmax = 0, Npos = { N: 0 }, info0 = null;
    mo.els.forEach(ei => {
      const e = T.els[ei], p = secSet.prop[ei];
      const info = secInfo(P, p.s, p.loss);
      if (!info0 || info.g.A < info0.g.A) info0 = info;
      const tot = cres.total;
      const xs = TR.elStations(e, tot.ef[ei], tot.q[ei]);
      xs.forEach(x => {
        const f = TR.elForces(e, tot.ef[ei], tot.q[ei], x);
        Nmin = Math.min(Nmin, f.N); Nmax = Math.max(Nmax, f.N); Mpos = Math.max(Mpos, f.M); Mneg = Math.min(Mneg, f.M); Vmax = Math.max(Vmax, Math.abs(f.V));
        let c;
        if (staged && cres.stage1 && R.secS.prop[ei].s.composite) {
          const infoE = secInfo(P, R.secE.prop[ei].s, R.secE.prop[ei].loss);
          const f1 = TR.elForces(e, cres.stage1.ef[ei], cres.stage1.q[ei], x), f2 = TR.elForces(e, cres.stage2.ef[ei], cres.stage2.q[ei], x);
          c = stagedStress(P, infoE, info, f1, f2);
          put('cs', { u: c.util, N: f.N, M: f.M, x: e.x0 + x, cls: c.cls, smax: c.smax, smin: c.smin, staged: true, N1: f1.N, M1: f1.M, N2: f2.N, M2: f2.M, at: c.matAt, ref: '6.2.1(5), staged' });
        } else {
          c = stressCheck(P, info, f.N, f.M);
          put('cs', { u: c.util, N: f.N, M: f.M, x: e.x0 + x, cls: c.cls, smax: c.smax, smin: c.smin, Aeff: c.e.A, eN: c.eN, at: c.matAt, ref: c.cls === 4 ? '6.2.9.3 Eq 6.44 (EN 1993-1-5 4.4)' : '6.2.1(5) Eq 6.1' });
        }
        // shear
        const Vpl = info.Av * info.fyMean / Math.sqrt(3) / gM0;
        put('shear', { u: Math.abs(f.V) / Vpl, V: f.V, Vpl, x: e.x0 + x, ref: '6.2.6' });
      });
    });
    const info = info0, g = info.g, fy = info.fyMean;
    const lam1 = 93.9 * Math.sqrt(235 / fy);
    // tension
    if (Nmax > 0) {
      const A = g.A, Npl = A * fy / gM0;
      const m = mo.m, conn = m.conn || (mo.role === 'web' ? s.defaultConn : 'welded'), d0 = holeD0(s);
      const fu = fuOf(P, 'exist');
      let Nu = Infinity, note = '';
      const holes = +m.holes || 0;
      const tHole = info.s.angle ? info.s.angle.t : info.s.dims && info.s.dims.tw || 10;
      if (holes > 0) { Nu = 0.9 * (A - holes * d0 * tHole) * fu / gM2; note = `${holes} hole(s) d0 = ${d0}`; }
      if (info.s.single && /bolt/.test(conn)) {
        const p1 = +m.p1 || 2.5 * d0, Anet = A - d0 * info.s.angle.t;
        if (/^1/.test(conn)) { const e2 = +m.e2 || 30; Nu = 2 * (e2 - 0.5 * d0) * info.s.angle.t * fu / gM2; note = 'EN 1993-1-8 3.10.3 (1 bolt)'; }
        else { const two = /^2/.test(conn); const b0 = two ? 0.4 : 0.5, b1 = 0.7; const beta = p1 <= 2.5 * d0 ? b0 : p1 >= 5 * d0 ? b1 : b0 + (b1 - b0) * (p1 - 2.5 * d0) / (2.5 * d0); Nu = beta * Anet * fu / gM2; note = `EN 1993-1-8 3.10.3, β${two ? 2 : 3} = ${beta.toFixed(2)}, p1 = ${p1.toFixed(0)}`; }
      }
      const NtRd = Math.min(Npl, Nu);
      put('ten', { u: Nmax / NtRd, N: Nmax, Npl, Nu: isFinite(Nu) ? Nu : null, NtRd, note, ref: Nu < Npl ? '6.2.3 (net section)' : '6.2.3' });
      out.lamT = Math.max(geo.Lin / g.iy, geo.Lout / g.iz);
    }
    // compression and buckling
    let chiy = 1, chiz = 1, lamy = 0, lamz = 0, comp = null;
    if (Nmin < 0) {
      const NEd = -Nmin, NRk = info.NRk;
      const cur = info.s.curve;
      const Ncry = Math.PI ** 2 * E * g.Iy / geo.Lin ** 2, Ncrz = Math.PI ** 2 * E * g.Iz / geo.Lout ** 2;
      lamy = Math.sqrt(NRk / Ncry); lamz = Math.sqrt(NRk / Ncrz);
      let curveY = cur.ip, curveZ = cur.op, lamv = 0, chiv = 1, chiTF = 1, lamTF = 0, NcrTF = null, bb = '';
      const conn = mo.m.conn || (mo.role === 'web' ? s.defaultConn : 'welded');
      if (info.s.single) {
        const Lv = mo.L;
        const Ncrv = Math.PI ** 2 * E * g.Iv / Lv ** 2;
        lamv = Math.sqrt(NRk / Ncrv);
        if (!/^1/.test(conn)) { // Annex BB.1.2
          lamv = 0.35 + 0.7 * lamv; lamy = 0.5 + 0.7 * lamy; lamz = 0.5 + 0.7 * lamz; bb = 'Annex BB.1.2 effective slenderness';
        }
        chiv = chi(lamv, 'b'); curveY = curveZ = 'b';
      } else if (info.s.kind !== 'UB') {
        // torsional-flexural buckling, 6.3.1.4 (section symmetric about the vertical axis)
        const G = +s.G, y0 = info.sc.y0, i02 = g.iy ** 2 + g.iz ** 2 + y0 * y0;
        const NcrT = (G * info.It + Math.PI ** 2 * E * info.Iw / geo.Lout ** 2) / i02;
        const beta = 1 - y0 * y0 / i02;
        const sm = Ncrz + NcrT;
        NcrTF = (sm - Math.sqrt(Math.max(0, sm * sm - 4 * beta * Ncrz * NcrT))) / (2 * beta);
        lamTF = Math.sqrt(NRk / NcrTF); chiTF = chi(lamTF, cur.tf || 'c');
      }
      chiy = chi(lamy, curveY); chiz = chi(lamz, curveZ);
      const chimin = Math.min(chiy, chiz, chiv, chiTF);
      const gov = chimin === chiv && info.s.single ? 'v-v axis' : chimin === chiTF && NcrTF ? 'torsional-flexural' : chimin === chiz ? 'out of plane' : 'in plane';
      const NbRd = chimin * NRk / gM1;
      comp = { u: NEd / NbRd, N: -NEd, NRk, NbRd, chiy, chiz, chiv: info.s.single ? chiv : null, chiTF: NcrTF ? chiTF : null, lamy, lamz, lamv, lamTF, Lin: geo.Lin, Lout: geo.Lout, gov, bb, Aeff: info.Aeff, A: g.A, ref: NcrTF ? '6.3.1.1 / 6.3.1.4' : '6.3.1.1', class4: info.pureC.cls === 4 };
      put('comp', comp);
      out.lamC = Math.max(geo.Lin / g.iy, geo.Lout / g.iz, info.s.single ? mo.L / g.iv : 0);
    }
    // lateral-torsional buckling (chords and columns)
    let chiLTp = 1, chiLTn = 1;
    if ((mo.role !== 'web') && (Mpos > 1e5 || Mneg < -1e5)) {
      [[Mpos, 1], [-Mneg, -1]].forEach(([Mv, sign]) => {
        if (Mv <= 1e5) return;
        const W = sign > 0 ? info.WcPos : info.WcNeg;
        const mcr = Mcr(P, info, geo.LLT, sign);
        const lam = Math.sqrt(W * fy / mcr);
        const curve = info.s.curve.lt || 'd';
        const c = lam <= 0.2 ? 1 : chi(lam, curve);
        if (sign > 0) chiLTp = c; else chiLTn = c;
        const Mb = c * W * fy / gM1;
        put('ltb', { u: Mv / Mb, M: Mv * sign, Mcr: mcr, lam, chi: c, W, Mb, L: geo.LLT, side: sign > 0 ? 'sagging (top in compression)' : 'hogging (bottom in compression)', ref: '6.3.2.2' });
      });
    }
    // member interaction (Annex B, Cm = 1.0)
    if (comp && (Mpos > 1e5 || Mneg < -1e5)) {
      const NEd = -Nmin, NRk = info.NRk, n = NEd / (chiy * NRk / gM1), nz = NEd / (Math.min(chiz, comp.chiTF || 1, comp.chiv || 1) * NRk / gM1);
      [[Mpos, 1, chiLTp], [-Mneg, -1, chiLTn]].forEach(([Mv, sign, cLT]) => {
        if (Mv <= 1e5) return;
        const W = sign > 0 ? info.WcPos : info.WcNeg;
        const dM = info.pureC.cls === 4 ? NEd * Math.abs(info.eN) : 0;
        const MRk = W * fy;
        const kyy = Math.min(1 + 0.6 * comp.lamy * n, 1 + 0.6 * n);
        const kzy = Math.max(1 - 0.05 * comp.lamz * nz / 0.75, 1 - 0.05 * nz / 0.75);
        const u61 = n + kyy * (Mv + dM) / (cLT * MRk / gM1), u62 = nz + kzy * (Mv + dM) / (cLT * MRk / gM1);
        put('int', { u: Math.max(u61, u62), u61, u62, N: -NEd, M: Mv * sign, kyy, kzy, chiLT: cLT, dM, MRk, ref: '6.3.3 Eq 6.61 / 6.62, Annex B' });
      });
    }
    out.N = { min: Nmin, max: Nmax }; out.M = { pos: Mpos, neg: Mneg }; out.V = Vmax; out.geo = geo;
    return out;
  }

  // ---------------- bolts for the strengthened top chord ----------------
  function boltCheck(P, R, mo, sc, cres) {
    const s = P.settings, b = s.bolt || {}, T = R.topo;
    const p = R.secS && R.secS.prop[mo.els[0]]; if (!p || !p.s.composite) return null;
    const info = secInfo(P, p.s, p.loss), g = info.g, cp = p.s.composite;
    const angIdx = cp.angParts;
    const angPolys = angIdx.map(i => p.s.parts[i]);
    const A1 = TR.sectionProps({ parts: angPolys.slice(0, 3) }), A2 = TR.sectionProps({ parts: angPolys.slice(3) });
    const Q = A1.A * Math.abs(A1.yc - g.yc) + A2.A * Math.abs(A2.yc - g.yc);
    const d = num(b.d), d0 = D.isMissing(b.d0) ? D.holeDia(d) : num(b.d0), p1 = num(b.p1), tp = +b.tp || 0, e1 = num(b.e1);
    const gr = BOLT_GRADE[b.grade] || { fub: NaN, av: NaN }, As = BOLT_AS[d] || 0.78 * Math.PI * d * d / 4;
    const gMb = num(s.gMb);
    const betaP = tp > d / 3 ? Math.min(1, 9 * d / (8 * d + 3 * tp)) : 1;
    const FvRd = num(b.shearPlanes) * gr.av * gr.fub * As / gMb * betaP;
    const fuT = fuOf(P, 'exist'), fuA = fuOf(P, 'new'), tw = cp.tw, ta = cp.ang.t;
    const alphaB = Math.min(e1 / (3 * d0), p1 / (3 * d0) - 0.25, gr.fub / fuT, 1);
    const FbStem = 2.5 * alphaB * fuT * d * tw / gMb, FbAng = 2 * 2.5 * Math.min(e1 / (3 * d0), p1 / (3 * d0) - 0.25, gr.fub / fuA, 1) * fuA * d * ta / gMb;
    const FRd = Math.min(FvRd, FbStem, FbAng);
    // shear flow from the stage-2 (or total) shear
    let Vmax = 0, sAng = 0;
    const part = sc === 'staged' && cres.stage2 ? cres.stage2 : cres.total;
    mo.els.forEach(ei => {
      const e = T.els[ei];
      TR.elStations(e, part.ef[ei], part.q[ei]).forEach(x => {
        const f = TR.elForces(e, part.ef[ei], part.q[ei], x);
        Vmax = Math.max(Vmax, Math.abs(f.V));
        // compressive stress at the angle centroids (stage 2 / total)
        [A1.yc, A2.yc].forEach(y => { const sv = sig(f.N, f.M, g, y); sAng = Math.min(sAng, sv); });
      });
    });
    const q = Vmax * Q / g.Iy; // N/mm
    const Fb = q * p1; // per bolt (one bolt through both angles)
    const angle = TR.section('RSA ' + cp.ang.h + 'x' + cp.ang.b + 'x' + cp.ang.t);
    const iv = angle.g.iv, imin = iv;
    const pmax = Math.min(14 * ta, 200);
    // local buckling of the angles between bolts (Table 3.3 note): Lcr = 0.6 p1
    let localU = 0, chiL = 1, lamL = 0;
    if (sAng < 0) { const fyA = fyOf(P, 'new', ta); lamL = (0.6 * p1 / iv) / (93.9 * Math.sqrt(235 / fyA)); chiL = chi(lamL, 'b'); localU = -sAng / (chiL * fyA / s.gM1); }
    return { mem: mo.m.id, Q, I: g.Iy, Vmax, q, p1, Fb, FvRd, FbStem, FbAng, FRd, u: Fb / FRd, betaP, pmax, pOk: p1 <= pmax, imin, i15: 15 * imin, integral: p1 <= 15 * imin, sAng, localU, chiL, lamL, d, d0, grade: b.grade || '8.8' };
  }

  // ---------------- run the checks for a scenario ----------------
  TR.checkScenario = function (P, R, sc, code) {
    code = code || R.code || 'EC3';
    const S = (R.codes && R.codes[code] || R.scen)[sc]; if (!S) return null;
    const T = R.topo;
    const staged = sc === 'staged';
    const ulsIdx = S.combos.map((c, i) => c.type === 'ULS' ? i : -1).filter(i => i >= 0);
    const members = T.mems.filter(mo => !mo.gen || P.settings.support === 'frame').map(mo => {
      const row = { id: mo.m.id, role: mo.role, grp: mo.m.grp, L: mo.L, checks: {}, combo: {}, env: { Nmin: 0, Nmax: 0, Mpos: 0, Mneg: 0, V: 0 }, lam: 0 };
      const useS = (sc === 'staged' || sc === 'strengthened') && R.secS;
      const ps = (useS ? R.secS : R.secE).prop;
      row.des = Array.from(new Set(mo.els.map(ei => ps[ei].des))).join(' / ');
      row.strengthened = useS && mo.m.secS ? true : false;
      for (const i of ulsIdx) {
        const r = code === 'EC3' ? checkMember(P, R, mo, sc, S.combos[i], S.res[i], staged) : TR.checkMemberOld(P, R, mo, sc, S.combos[i], S.res[i], staged, code);
        Object.entries(r.checks).forEach(([k, v]) => { if (!row.checks[k] || v.u > row.checks[k].u) { row.checks[k] = v; row.combo[k] = S.combos[i].id; } });
        row.env.Nmin = Math.min(row.env.Nmin, r.N.min); row.env.Nmax = Math.max(row.env.Nmax, r.N.max);
        row.env.Mpos = Math.max(row.env.Mpos, r.M.pos); row.env.Mneg = Math.min(row.env.Mneg, r.M.neg); row.env.V = Math.max(row.env.V, r.V);
        if (r.lamC) row.lam = Math.max(row.lam, r.lamC); if (r.lamT) row.lamT = Math.max(row.lamT || 0, r.lamT);
        row.geo = r.geo;
        if (r.N.min < -1000) row.compCombos = (row.compCombos || 0) + 1;
        if (r.N.min < -1000) (row.compIn = row.compIn || []).push(S.combos[i].id);
      }
      let gk = null, gu = 0; Object.entries(row.checks).forEach(([k, v]) => { if (v.u > gu) { gu = v.u; gk = k; } });
      row.util = gu; row.gov = gk; row.govCombo = gk ? row.combo[gk] : '';
      row.cls = row.checks.cs ? row.checks.cs.cls : '';
      return row;
    });
    // bolts
    const bolts = [];
    if ((sc === 'staged' || sc === 'strengthened') && R.secS) {
      T.mems.forEach(mo => {
        if (!mo.m.secS) return;
        let worst = null;
        const SB = code === 'EC3' ? S : R.codes.EC3 && R.codes.EC3[sc]; if (!SB) return;
        SB.combos.forEach((c, i) => { if (c.type !== 'ULS') return; const b = boltCheck(P, R, mo, sc, SB.res[i]); if (b && (!worst || Math.max(b.u, b.localU) > Math.max(worst.u, worst.localU))) { worst = b; worst.combo = c.id; } });
        if (worst) bolts.push(worst);
      });
    }
    // deflection (SLS)
    const supp = T.nodes.filter(n => n.sup && !n.gen && n.phys), xs = (supp.length ? supp : T.nodes).map(n => n.x);
    const span = Math.max(...xs) - Math.min(...xs);
    const trussNodes = T.nodes.filter(n => !n.gen && !(n.mem && n.mem.startsWith('COL-')));
    const slsIdx = S.combos.map((c, i) => c.type === 'SLS' ? i : -1).filter(i => i >= 0);
    const gOnly = slsIdx.find(i => { const f = S.combos[i].f; return !f.Qa && !f.Qr && !f.S && !f.W; });
    const defl = { span, tot: { v: 0 }, varr: { v: 0 }, spread: { v: 0 } };
    slsIdx.forEach(i => {
      const d = S.res[i].total.disp, d0 = gOnly !== undefined ? S.res[gOnly].total.disp : null;
      trussNodes.forEach(n => {
        const v = -d[n.k][1]; if (Math.abs(v) > Math.abs(defl.tot.v)) defl.tot = { v, node: n.id, combo: S.combos[i].id };
        if (d0) { const vv = -(d[n.k][1] - d0[n.k][1]); if (Math.abs(vv) > Math.abs(defl.varr.v)) defl.varr = { v: vv, node: n.id, combo: S.combos[i].id }; }
      });
      supp.forEach(n => { if (n.sup === 'roller') { const h = d[n.k][0]; if (Math.abs(h) > Math.abs(defl.spread.v)) defl.spread = { v: h, node: n.id, combo: S.combos[i].id }; } });
    });
    defl.limTot = span / num(P.settings.deflTot); defl.limVar = span / num(P.settings.deflVar);
    defl.uTot = Math.abs(defl.tot.v) / defl.limTot; defl.uVar = Math.abs(defl.varr.v) / defl.limVar;
    // reactions envelope
    const reac = {};
    S.combos.forEach((c, i) => S.res[i].total.reac.forEach(r => {
      const o = reac[r.id] = reac[r.id] || { id: r.id, uls: { fyMax: -1e15, fyMin: 1e15, fxMax: -1e15, fxMin: 1e15 }, sls: { fyMax: -1e15, fyMin: 1e15 } };
      const t = c.type === 'ULS' ? o.uls : o.sls;
      if (r.fy > t.fyMax) { t.fyMax = r.fy; t.cMax = c.id; } if (r.fy < t.fyMin) { t.fyMin = r.fy; t.cMin = c.id; }
      if (c.type === 'ULS') { o.uls.fxMax = Math.max(o.uls.fxMax, r.fx); o.uls.fxMin = Math.min(o.uls.fxMin, r.fx); }
    }));
    const maxU = members.reduce((a, r) => Math.max(a, r.util), 0);
    return { sc, code, members, bolts, boltsEC3: code !== 'EC3', defl, reac: Object.values(reac), maxU };
  };

  /** characteristic reactions per load case (kN, upward +) for the existing model */
  TR.caseReactions = function (R, which) {
    const res = which === 'S' && R.caseS ? R.caseS : R.caseE; const out = [];
    TR.CASES.forEach(c => { const r = res && res[c]; if (!r) return; r.reac.forEach(x => out.push({ node: x.id, case: c, fx: x.fx / 1000, fy: x.fy / 1000, m: x.m / 1e6 })); });
    return out;
  };

  // ---------------- audit rules ----------------
  TR.audit = function (P, R, C, code) {
    code = code || 'EC3'; const cn = TR.CODE_SHORT ? TR.CODE_SHORT[code] : code;
    const out = [], add = (sev, id, msg, ref) => out.push({ sev, id, msg, ref });
    (R.errs || []).forEach(e => out.push(e));
    const s = P.settings;
    // geometry
    const seen = new Map();
    P.nodes.forEach(n => { const k = Math.round(n.x) + ',' + Math.round(n.y); if (seen.has(k)) add('error', 'R03', `Nodes ${seen.get(k)} and ${n.id} are at the same point`, n.id); else seen.set(k, n.id); });
    const ids = new Set(); P.nodes.forEach(n => { if (ids.has(n.id)) add('error', 'R03', `Node ${n.id} is listed twice`, n.id); ids.add(n.id); });
    const used = new Set(); P.members.forEach(m => { used.add(m.i); used.add(m.j); });
    P.nodes.forEach(n => { if (!used.has(n.id)) add('warn', 'R04', `Node ${n.id} is not connected to any member`, n.id); });
    const pairs = new Map(); P.members.forEach(m => { const k = [m.i, m.j].sort().join('|'); if (pairs.has(k)) add('error', 'R03', `Members ${pairs.get(k)} and ${m.id} join the same two nodes`, m.id); else pairs.set(k, m.id); });
    P.sections.forEach(x => { if (!x.des) add('error', 'R05', `Section ${x.ref} has no designation`, x.ref); else { const p = TR.parseSection(x.des); if (p.err) add('error', 'R05', `Section ${x.ref}: ${p.err}`, x.ref); } });
    // loads
    const L = P.loads, rows = [].concat(L.top || [], L.bot || [], L.points || [], L.nodal || []);
    const wind = (L.top || []).some(r => r.case === 'W' && +r.w) || (L.nodal || []).some(r => r.case === 'W' && (+r.Fy || +r.Fx));
    if (!wind) add('warn', 'R06', 'No wind load is entered. Uplift can reverse the forces so the bottom chord and diagonals go into compression (brief 6.A.1).');
    const sum = (c) => (L.top || []).filter(r => r.case === c).reduce((a, r) => a + (+r.w || 0), 0);
    if (sum('Qr') > sum('S') && sum('S') > 0) add('info', 'R07', `Roof imposed (Category H) ${sum('Qr').toFixed(2)} kN/m² exceeds snow ${sum('S').toFixed(2)} kN/m², so it can govern (it is never combined with snow or wind).`);
    if (sum('Qr') === 0) add('warn', 'R07', 'No roof imposed load (Category H) is entered. The UK NA gives 0.6 kN/m² for roofs under 30°.');
    rows.forEach(r => {
      const d = String(r.desc || '').toLowerCase();
      if (/access|walkway live|platform live/.test(d) && /^G/.test(r.case) && !/structure/.test(d)) add('warn', 'R17', `"${r.desc}" is entered as permanent. Access loads are imposed (brief 6.A.3).`);
      if (/duct|ahu|sprinkler|pipe|service/.test(d) && /^Q/.test(r.case)) add('warn', 'R17', `"${r.desc}" is entered as imposed. Services, ducts and plant are permanent (brief 6.A.4).`);
    });
    const pur = R.topo && R.topo.pur;
    if (pur && pur.list.length) {
      const tn = new Set(); P.members.filter(m => TR.role(m) === 'top').forEach(m => { tn.add(m.i); tn.add(m.j); });
      const off = pur.list.filter(p => !P.nodes.some(n => tn.has(n.id) && Math.abs(n.x - p.x) < 20)).length;
      if (off) add('info', 'R08', `${off} of ${pur.list.length} purlins are between panel points, so the top chord carries local bending (modelled).`);
    }
    if (+s.fyE > 235) add('info', 'R09', `Existing steel taken as fy = ${s.fyE} N/mm². DR-S-201 says assume S235 until proven; coupons or mill certificates would justify more (brief 6.B.9).`);
    if (!(+s.botLout > 0)) add('warn', 'R20', 'Bottom chord out-of-plane restraint is assumed at every node. Confirm the ceiling ties or bracing (brief D.19).');
    if (!P.members.some(m => m.conn)) add('info', 'R20', `Web connections assumed ${s.defaultConn} for all members. Confirm by survey (brief D.17).`);
    // results
    if (C) {
      const sc = TR.SCENARIOS[C.sc] || C.sc;
      const over = C.members.filter(r => r.util > 1), near = C.members.filter(r => r.util > (+s.rules.utilWarn || 0.9) && r.util <= 1);
      over.forEach(r => add('error', 'R12', `${r.id} (${r.des}) fails to ${cn}: utilisation ${r.util.toFixed(2)} in ${r.govCombo}, ${checkName(r.gov)}`, r.id));
      if (near.length) add('warn', 'R12', `${near.length} member(s) are above ${s.rules.utilWarn} utilisation: ${near.map(r => r.id).join(', ')}`);
      const c4 = C.members.filter(r => r.cls === 4); if (c4.length) add('info', 'R11', `${c4.length} member(s) are ${code === 'EC3' ? 'Class 4 in their governing case; effective sections to EN 1993-1-5 are used' : code === 'BS5950' ? 'slender to Table 11; design strength reduced to 3.6.5' : 'slender'}: ${c4.slice(0, 12).map(r => r.id).join(', ')}${c4.length > 12 ? '…' : ''}`);
      const botC = C.members.filter(r => r.role === 'bot' && r.env.Nmin < -1000);
      if (botC.length) add('warn', 'R10', `The bottom chord goes into compression (${botC.map(r => r.id).slice(0, 8).join(', ')}${botC.length > 8 ? '…' : ''}). Its out-of-plane restraint governs; confirm it.`);
      const rev = C.members.filter(r => r.role === 'web' && r.env.Nmin < -1000 && r.env.Nmax > 1000).length;
      if (rev) add('info', 'R10', `${rev} web member(s) see force reversal between combinations.`);
      const sl = C.members.filter(r => r.lam > (+s.rules.slenderC || 180));
      if (sl.length) add('warn', 'R22', `Compression slenderness above ${s.rules.slenderC}: ${sl.map(r => `${r.id} (${r.lam.toFixed(0)})`).join(', ')}`, sl[0].id);
      if (code === 'EC3') C.members.filter(r => r.checks.shear && r.checks.shear.u > 0.5).forEach(r => add('warn', 'R21', `${r.id} shear exceeds 0.5 Vpl,Rd; bending resistance should be reduced (6.2.8)`, r.id));
      if (C.defl.uTot > 1) add('error', 'R14', `Total deflection ${Math.abs(C.defl.tot.v).toFixed(0)} mm exceeds span/${s.deflTot} = ${C.defl.limTot.toFixed(0)} mm`);
      if (C.defl.uVar > 1) add('error', 'R14', `Variable-load deflection ${Math.abs(C.defl.varr.v).toFixed(0)} mm exceeds span/${s.deflVar} = ${C.defl.limVar.toFixed(0)} mm`);
      C.reac.forEach(r => { if (r.uls.fyMin < -100) add('warn', 'R15', `Net uplift of ${(-r.uls.fyMin / 1000).toFixed(1)} kN at ${r.id} (${r.uls.cMin}); check holding down.`, r.id); });
      const bp = C.bolts.filter(b => !b.pOk), bi = C.bolts.filter(b => !b.integral), bu = C.bolts.filter(b => b.u > 1), bl = C.bolts.filter(b => b.localU > 1);
      const ids = (a) => a.length > 6 ? `${a.length} members (${a.slice(0, 4).map(b => b.mem).join(', ')}…)` : a.map(b => b.mem).join(', ');
      if (bp.length) add('warn', 'R13', `Bolt pitch ${bp[0].p1} mm exceeds min(14t, 200) = ${bp[0].pmax.toFixed(0)} mm (EN 1993-1-8 Table 3.3) on ${ids(bp)}. Local buckling of the angles is checked over 0.6·p1 (brief 6.A.5).`, bp[0].mem);
      if (bi.length) add('error', 'R13', `Bolt pitch ${bi[0].p1} mm exceeds 15·i_min = ${bi[0].i15.toFixed(0)} mm on ${ids(bi)}, so the tee and angles cannot be treated as one built-up member (EN 1993-1-1 6.4.4). Composite results for these members are not valid until the pitch is reduced.`, bi[0].mem);
      if (bu.length) add('error', 'R13', `Bolt shear / bearing exceeded on ${ids(bu)}`, bu[0].mem);
      if (bl.length) add('error', 'R13', `Angles buckle between bolts (0.6·p1) on ${ids(bl)}`, bl[0].mem);
      // asymmetric strengthening
      const xs = P.nodes.map(n => n.x), mid = (Math.min(...xs) + Math.max(...xs));
      P.members.filter(m => m.secS).forEach(m => {
        const a = TR.nodeById(P, m.i), b = TR.nodeById(P, m.j); if (!a || !b) return;
        const mirror = P.members.find(o => { const c = TR.nodeById(P, o.i), d = TR.nodeById(P, o.j); if (!c || !d) return false; const near = (p, q) => Math.abs(p.x - (mid - q.x)) < 30 && Math.abs(p.y - q.y) < 30; return (near(c, a) && near(d, b)) || (near(c, b) && near(d, a)); });
        if (mirror && mirror !== m && !mirror.secS) add('warn', 'R19', `${m.id} is strengthened but its mirror ${mirror.id} is not (brief 6.C.14)`, m.id);
      });
    }
    const rank = { error: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
  };

  const CHECK_NAMES = { cs: 'cross-section (N+M)', ten: 'tension', comp: 'compression buckling', ltb: 'lateral-torsional buckling', int: 'N+M member interaction', shear: 'shear' };
  function checkName(k) { return CHECK_NAMES[k] || k || ''; }
  TR.checkName = checkName;
  TR.CHECK_NAMES = CHECK_NAMES;

  /** side-by-side summary: per scenario and member group, max utilisation for each code */
  TR.compareCodes = function (codes) {
    const list = Object.keys(codes), scen = {}, mem = {};
    list.forEach(code => Object.values(codes[code]).forEach(C => {
      if (!C) return;
      const s = scen[C.sc] = scen[C.sc] || { sc: C.sc, max: {}, grp: {}, defl: {} };
      s.max[code] = C.maxU; s.defl[code] = C.defl ? Math.max(C.defl.uTot, C.defl.uVar) : 0;
      C.members.forEach(r => {
        const g = s.grp[r.role] = s.grp[r.role] || {}; if (!g[code] || r.util > g[code].u) g[code] = { u: r.util, id: r.id, gov: r.gov };
        const m = (mem[C.sc] = mem[C.sc] || {})[r.id] = mem[C.sc][r.id] || { id: r.id, role: r.role, des: r.des, u: {}, gov: {} };
        m.u[code] = r.util; m.gov[code] = r.gov;
      });
    }));
    return { codes: list, scen, mem };
  };

  /** everything for the app: analysis, checks per scenario, audit */
  TR.calculate = function (P) {
    const R = TR.analyse(P);
    const codes = {};
    Object.keys(R.codes || {}).forEach(code => {
      const C = codes[code] = {};
      Object.keys(R.codes[code]).forEach(sc => { C[sc] = TR.checkScenario(P, R, sc, code); }); // a failing check stops the calc (rule 12)
    });
    const out = { R, codes, compare: TR.compareCodes(codes) };
    return TR.selectCode(P, out, R.code || 'EC3');
  };
  /** switch the reported code without re-running the analysis */
  TR.selectCode = function (P, out, code) {
    const R = out.R; if (!out.codes[code]) code = Object.keys(out.codes)[0] || 'EC3';
    R.code = code; R.scen = (R.codes && R.codes[code]) || {};
    const C = out.codes[code] || {}, compare = out.compare;
    const sc = C[P.settings.scenario] ? P.settings.scenario : Object.keys(C)[0];
    const audit = TR.audit(P, R, C[sc], code);
    // rule 5: missing project inputs are flagged as CHECK, never guessed
    const customPurlins = String((P.settings.purlin || {}).custom || '').trim() !== '';
    D.missing('truss', P.settings).filter(x => !(customPurlins && /^purlin\./.test(x.field)))
      .reverse().forEach(x => audit.unshift({ sev: 'error', id: 'R00', msg: `CHECK: ${x.label} not entered` }));
    const cs = compare.scen[sc];
    if (cs && compare.codes.length > 1) {
      const parts = compare.codes.map(k => `${TR.CODE_SHORT[k]} ${(cs.max[k] || 0).toFixed(2)}`);
      const lo = compare.codes.reduce((a, k) => cs.max[k] < cs.max[a] ? k : a), hi = compare.codes.reduce((a, k) => cs.max[k] > cs.max[a] ? k : a);
      audit.push({ sev: 'info', id: 'R23', msg: `Code comparison (${TR.SCENARIOS[sc] || sc}), max utilisation: ${parts.join(', ')}. ${TR.CODE_SHORT[hi]} is the most onerous and ${TR.CODE_SHORT[lo]} the least. Bolts are checked to EN 1993-1-8 in every case.` });
    }
    return Object.assign(out, { C, code, sc, audit });
  };
})(typeof window !== 'undefined' ? window : globalThis);
