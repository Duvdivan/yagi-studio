/*
 * Yagi Studio: the heavy calculations, as plain functions of plain data, so they can run in a Web
 * Worker or, where workers are blocked, on the page. Optimiser cost, build-error study,
 * sensitivity, and the fit of the model to VNA readings. No DOM.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const REF_MHZ = 910.525;    // the ranges and steps below, mm, were settled on antennas for this frequency
  /** What a millimeter there is on another band: the same part of a wavelength. On 2 m, 1 mm there is 6. */
  const mmFor = (f0) => REF_MHZ / f0;
  const FIT_PULL = 2e-4;      // how strongly the fit prefers small changes to the rods, per mm squared
  const FIT_REACH = 12;       // mm: the most it takes a rod to be out by
  const CABLE_RANGE = 70;     // how far the fit may move an entered cable length, mm

  /** Seeded random numbers, so a study can be repeated. Mulberry32. */
  function rng(seed) {
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.normal = () => {
      const u = Math.max(next(), 1e-12), v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    return next;
  }

  function nelderMead(fn, x0, steps, maxEval) {
    const n = x0.length;
    let simplex = [x0.slice()];
    for (let i = 0; i < n; i++) {
      const p = x0.slice();
      p[i] += steps[i];
      simplex.push(p);
    }
    let vals = simplex.map(fn), evals = n + 1;
    while (evals < maxEval) {
      const order = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
      simplex = order.map((i) => simplex[i]);
      vals = order.map((i) => vals[i]);
      if (Math.abs(vals[n] - vals[0]) < 1e-5) break;
      const c = new Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += simplex[i][j] / n;
      const worst = simplex[n];
      const at = (t) => c.map((v, j) => v + t * (worst[j] - v));
      const r = at(-1), fr = fn(r);
      evals++;
      if (fr < vals[0]) {
        const e = at(-2), fe = fn(e);
        evals++;
        if (fe < fr) { simplex[n] = e; vals[n] = fe; } else { simplex[n] = r; vals[n] = fr; }
      } else if (fr < vals[n - 1]) {
        simplex[n] = r; vals[n] = fr;
      } else {
        const k = at(fr < vals[n] ? -0.5 : 0.5), fk = fn(k);
        evals++;
        if (fk < Math.min(fr, vals[n])) { simplex[n] = k; vals[n] = fk; } else {
          for (let i = 1; i <= n; i++) {
            simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]));
            vals[i] = fn(simplex[i]);
            evals++;
          }
        }
      }
    }
    let b = 0;
    for (let i = 1; i <= n; i++) if (vals[i] < vals[b]) b = i;
    return { x: simplex[b], value: vals[b], evals };
  }

  /* ---------- a solver run that reuses its mesh and matrix ---------- */
  function runner(solver, quality, counts) {
    const opts = { quality: quality || "draft" };
    const pin = counts || YS.buildWires(solver, opts).map((w) => w.m);
    let size = 0;
    for (const m of pin) size += m;
    const ws = YS.workspace(size);
    const run = (s, f, level) => {
      if (YS.isCrooked(s)) return YS.crooked.sweep(s, [f], { counts: pin, level })[0];
      const wires = YS.buildWires(s, { counts: pin });
      YS.assignOffsets(wires);
      return YS.metricsAt(wires, s.feed, s.gap === undefined ? 3 : s.gap, f, ws, s.z0 || 50, level || 0);
    };
    /** For many frequencies on one unchanged design: builds its mesh once. */
    run.fixed = (s) => {
      if (YS.isCrooked(s)) {
        const sys = YS.crooked.prepare(s, { counts: pin });
        return (f, level) => YS.crooked.metrics(sys, f, level || 0);
      }
      const wires = YS.buildWires(s, { counts: pin });
      YS.assignOffsets(wires);
      return (f, level) => YS.metricsAt(wires, s.feed, s.gap === undefined ? 3 : s.gap, f, ws, s.z0 || 50, level || 0);
    };
    return run;
  }

  /* The antenna without what's soldered at its feed: a coil or a hairpin across it, a capacitor or a stub in series. */
  const NO_MATCH = { coil: 0, hairpin: null, seriesC: 0, seriesStub: null };
  const bareOf = (s) => (YS.matchOf(s) ? Object.assign({}, s, NO_MATCH) : s);

  /**
   * A runner with a correction to the rods' own feed (bendCorrection's) in it. It goes in before whatever is soldered there: a
   * hairpin acts on the impedance the feed really has. Added after it, the plan promised SWR 1.74 of a match that gives 1.07.
   */
  function withCorrection(plain, fix, z0) {
    if (!fix) return plain;
    const put = (m, s, f) => {
      const d = fix(f), z = YS.feedMatch([m.z[0] + d[0], m.z[1] + d[1]], YS.matchOf(s), f), out = Object.assign({}, m, { z, swr: YS.swrOf(z[0], z[1], z0 || 50) });
      if (isFinite(m.gainDbd)) { out.gainDbd = m.gainDbd + d[2]; out.fb = m.fb + d[3]; }
      return out;
    };
    const run = (s, f, level) => put(plain(bareOf(s), f, level), s, f);
    run.fixed = (s) => { const at = plain.fixed(bareOf(s)); return (f, level) => put(at(f, level), s, f); };
    return run;
  }

  /**
   * The change to the fed rod's length, from lo to hi mm, that gives the lowest SWR at one frequency. Not the one that cancels
   * the reactance: with the feed's resistance off 50 ohm that can be worse than leaving it (the owner's two 8 dBd antennas,
   * 2026-11-11: it said file 0.9 mm off, for SWR 1.42 to 1.52). bareZ(dL) is the feed with nothing soldered to it, which is smooth
   * in the length, so it's worked out at a few lengths and read between them; the SWR, which isn't smooth, comes from that.
   * Returns { dL, edge }: edge when the best is at the end of the range, so the rod can't reach it.
   */
  const TRIM_POINTS = 5, TRIM_STEPS = 440;
  function bestTrim(bareZ, match, f, z0, lo, hi) {
    // Newton's divided differences: a quartic through the five, for the resistance and the reactance
    const n = TRIM_POINTS, xs = [], a = [], b = [];
    for (let i = 0; i < n; i++) { const x = lo + (hi - lo) * i / (n - 1), z = bareZ(x); xs.push(x); a.push(z[0]); b.push(z[1]); }
    for (let j = 1; j < n; j++) for (let i = n - 1; i >= j; i--) { const w = 1 / (xs[i] - xs[i - j]); a[i] = (a[i] - a[i - 1]) * w; b[i] = (b[i] - b[i - 1]) * w; }
    const at = (c, x) => { let v = c[n - 1]; for (let i = n - 2; i >= 0; i--) v = v * (x - xs[i]) + c[i]; return v; };
    let k = 0, low = Infinity;
    for (let i = 0; i <= TRIM_STEPS; i++) {
      const x = lo + (hi - lo) * i / TRIM_STEPS, z = YS.feedMatch([at(a, x), at(b, x)], match, f), v = YS.swrOf(z[0], z[1], z0 || 50);
      if (v < low) { low = v; k = i; }
    }
    return { dL: lo + (hi - lo) * k / TRIM_STEPS, edge: k === 0 || k === TRIM_STEPS };
  }

  const FOLLOW = 0.1;         // how far past a grid's end a valley is followed, as a part of the frequency
  /**
   * The lowest SWR on a frequency grid, refined with a parabola through its neighbors. A valley past the grid's end is followed
   * out, or it would be reported as sitting at the end (a Build check once said "between 942.5 and 942.5" of one at 948).
   */
  function valleyOf(run, s, lo, hi, n) {
    const fs = [], vals = [], at = run.fixed(s), step = (hi - lo) / (n - 1), far = FOLLOW * 0.5 * (lo + hi);
    const ln = (f) => { const v = Math.log(at(f).swr); return isNaN(v) ? Infinity : v; };
    let k = 0;
    for (let i = 0; i < n; i++) { const f = lo + step * i; fs.push(f); vals.push(ln(f)); if (vals[i] < vals[k]) k = i; }
    while (k === 0 && fs[0] > lo - far) { fs.unshift(fs[0] - step); vals.unshift(ln(fs[0])); if (vals[0] >= vals[1]) k = 1; }
    while (k === fs.length - 1 && fs[k] < hi + far) { fs.push(fs[k] + step); vals.push(ln(fs[k + 1])); if (vals[k + 1] < vals[k]) k++; }
    let f = fs[k];
    if (k > 0 && k < fs.length - 1) {
      const a = vals[k - 1], b = vals[k], q = vals[k + 1], den = a - 2 * b + q;
      if (den > 0 && isFinite(den)) f += 0.5 * (a - q) / den * step;
    }
    return { f, swr: Math.exp(vals[k]) };
  }

  /* ---------- optimiser ---------- */
  /**
   * ctx: { base: solver design, vars: [{ kind: "L", i, lo, hi } | { kind: "s", i, lo, hi }],
   *        goals: { fbMin, swrMax, gainWeight, fbWeight, swrWeight, boomMax, boomFixed, minGap },
   *        counts, freqs }
   */
  function applyVector(ctx, v) {
    const b = ctx.base;
    const elements = b.elements.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material }));
    const spacing = [];
    for (let i = 0; i + 1 < elements.length; i++) spacing.push(elements[i + 1].x - elements[i].x);
    const free = new Array(spacing.length).fill(false);
    ctx.vars.forEach((va, j) => {
      if (va.kind === "L") elements[va.i].L = v[j];
      else { spacing[va.i] = v[j]; free[va.i] = true; }
    });
    const g = ctx.goals;
    let total = 0, fixed = 0;
    spacing.forEach((s, i) => { total += s; if (!free[i]) fixed += s; });
    const target = g.boomFixed ? g.boomFixed : g.boomMax && total > g.boomMax ? g.boomMax : 0;
    if (target && total > fixed) {
      const k = Math.max(target - fixed, 1e-3) / (total - fixed);
      spacing.forEach((s, i) => { if (free[i]) spacing[i] = s * k; });
    }
    let x = elements[0].x;
    for (let i = 0; i < spacing.length; i++) { x += spacing[i]; elements[i + 1].x = x; }
    return Object.assign({}, b, { elements });
  }

  const FAVOR_GAIN = 40;      // cost per dB of gain outside what was asked for
  const FAVOR_UNMET = 100;    // cost of missing the gain or a limit, above anything a design's SWR or F/B can score
  const RL_ENOUGH = 34;       // dB of return loss, SWR 1.04: no one can build or measure a better match than this
  const FB_ENOUGH = 40;       // dB of F/B: past this it's a sharp null that the mast or a bent rod will fill in
  const FAVOR_BOOM = 1.5;     // dB a wavelength of boom has to earn, so that it doesn't grow for nothing
  const FB_WORTH = 0.05;      // dB of gain that each dB of F/B is worth, once the limits hold: 10 dB more F/B for 0.5 dB of gain
  const FB_COUNTS = 30;       // dB of F/B: past this it's a sharp null behind that the mast and the roof will fill in
  /* SWR as return loss, dB, so that it can be set beside F/B. */
  const returnLoss = (swr) => -20 * Math.log10(Math.max((swr - 1) / (swr + 1), 1e-3));

  /* Gain as it reaches the radio: the solver's gain already counts the power lost in the rods (its efficiency), and this
     takes off the power the SWR sends back down the cable too, so a better match and a better efficiency both raise it. */
  const realGain = (gainDbd, swr) => gainDbd + 10 * Math.log10(Math.max(1 - ((swr - 1) / (swr + 1)) ** 2, 1e-6));
  const HOPELESS = 999;       // the SWR of a feed that takes no power at all, as a number: infinity makes the costs below meaningless

  const costParts = (ctx, run, s) => {
    const g = ctx.goals;
    let worstGain = Infinity, worstSwr = 0, minFb = Infinity, worstReal = Infinity, limitSwr = 0, limitFb = Infinity, penalty = 0;
    const at = run.fixed(s);
    // the limits hold across the band and its margin either side, ctx.wide, so that a build a little off still keeps them
    for (const f of ctx.freqs.concat(ctx.wide || [])) {
      const r = at(f), swr = r.swr < HOPELESS ? r.swr : HOPELESS, inBand = f >= g.band[0] - 1e-6 && f <= g.band[1] + 1e-6;
      if (inBand) {
        if (r.gainDbd < worstGain) worstGain = r.gainDbd;
        if (swr > worstSwr) worstSwr = swr;
        if (r.fb < minFb) minFb = r.fb;
        const real = realGain(r.gainDbd, swr);
        if (real < worstReal) worstReal = real;
      }
      if (swr > limitSwr) limitSwr = swr;
      if (r.fb < limitFb) limitFb = r.fb;
      if (swr > g.swrMax) penalty += g.swrWeight * Math.min(swr - g.swrMax, 30);
      if (r.fb < g.fbMin) penalty += g.fbWeight * (g.fbMin - r.fb);
    }
    const figures = { worstGain, worstSwr, minFb, limitSwr, limitFb, worstReal };
    // rods packed very closely break the model's assumptions and are hard to build
    for (let i = 0; i + 1 < s.elements.length; i++) {
      const gap = s.elements[i + 1].x - s.elements[i].x;
      if (gap < g.minGap) penalty += 5 * (g.minGap - gap);
    }
    if (g.favor && g.favor !== "gain") {
      // the gain and the limits come first: a design that misses one always loses to one that meets them all
      if (worstGain < g.gainMin) penalty += FAVOR_GAIN * (g.gainMin - worstGain);
      if (g.gainMax && worstGain > g.gainMax) penalty += FAVOR_GAIN * (worstGain - g.gainMax);
      if (penalty > 0) return Object.assign(figures, { cost: FAVOR_UNMET + penalty });
      const rl = Math.min(returnLoss(worstSwr), RL_ENOUGH), fb = Math.min(minFb, FB_ENOUGH);
      const aim = g.favor === "swr" ? rl : g.favor === "fb" ? fb : Math.min(rl, fb) + 0.1 * Math.max(rl, fb);
      const boom = s.elements[s.elements.length - 1].x - s.elements[0].x;
      return Object.assign(figures, { cost: -aim + FAVOR_BOOM * boom / g.lam });
    }
    if (g.gainMax && worstGain > g.gainMax) penalty += FAVOR_GAIN * (worstGain - g.gainMax);
    // within the limits: the most gain at the radio across the band, and some F/B beside it (the owner, 2026-11-29)
    const best = worstReal + FB_WORTH * Math.min(minFb, FB_COUNTS);
    return Object.assign(figures, { cost: -(g.gainWeight || 1) * best + penalty });
  };

  let liveCtx = null, liveRun = null;
  function setContext(ctx) {
    liveCtx = ctx;
    liveRun = runner(ctx.base, "draft", ctx.counts);
    return true;
  }

  function evalVectors(vectors) {
    return vectors.map((v) => costParts(liveCtx, liveRun, applyVector(liveCtx, v)));
  }

  /** The final polish, at higher quality, of the best vector. */
  function polish({ ctx, x0, maxEval }) {
    const run = runner(ctx.base, "normal");
    const steps = ctx.vars.map((va) => Math.max((va.hi - va.lo) * 0.01, 0.2));
    const clamp = (v) => v.map((x, j) => Math.min(ctx.vars[j].hi, Math.max(ctx.vars[j].lo, x)));
    const f = (v) => costParts(ctx, run, applyVector(ctx, clamp(v))).cost;
    const res = nelderMead(f, x0, steps, maxEval || 400);
    const x = clamp(res.x);
    return { x, parts: costParts(ctx, run, applyVector(ctx, x)), solver: applyVector(ctx, x) };
  }

  /* ---------- build errors ---------- */
  const TRIM = [-10, 12];     // mm: how far a driven element is taken to be trimmed or cut again, on a VNA
  /** Two bends in one half of a rod, which start at the same place: their angles add, each its own way round. */
  function bendsAdded(a, b) {
    if (!a) return b;
    const R = Math.PI / 180, x = a.deg * Math.cos(a.az * R) + b.deg * Math.cos(b.az * R), y = a.deg * Math.sin(a.az * R) + b.deg * Math.sin(b.az * R);
    return Object.assign({}, a, { deg: Math.hypot(x, y), az: Math.atan2(y, x) / R });
  }
  /**
   * tol: { rod, pos, trim, seed, f0, count }. rod and pos are typical errors (1 sigma), mm. trim: each build's driven element is
   * trimmed for the lowest SWR at the target, as a person at a VNA does; trimmed is false where it can't reach it.
   */
  function monteCarlo({ solver, tol, quality }) {
    const run = runner(solver, quality || "draft");
    const out = [];
    const f0 = tol.f0 || solver.f0;
    const span = 0.03 * f0;
    for (let n = 0; n < tol.count; n++) {
      // each build has a seed of its own, from its number (tol.first is the first of these), so they're the same builds however they're shared out
      const r = rng((tol.seed || 1) * 100003 + (tol.first || 0) + n);
      // tol.bend: each half bent this far, typically, any way. The general solver makes this much slower
      const halfBend = () => ({ deg: Math.abs(tol.bend * r.normal()), az: 360 * r(), from: solver.boomFace });
      const elements = solver.elements.map((e, i) => {
        if (e.colin) {
          // a collinear (src/dipole.js): each rod piece cut a little off, and each stub bent a little long or short (tol.pin)
          const sections = e.colin.sections.map((v) => v + tol.rod * r.normal());
          const joints = e.colin.joints.map((j) => Object.assign({}, j, { stub: Object.assign({}, j.stub, { length: Math.max(1, j.stub.length + (tol.pin || 0) * r.normal()) }) }));
          return { x: e.x, L: e.L, d: e.d, material: e.material, colin: Object.assign({}, e.colin, { sections, joints }) };
        }
        const x = e.x + (i === 0 ? 0 : tol.pos * r.normal()), L = e.L + tol.rod * r.normal(), was = e.crook || {};
        // on top of any bend the design has, and leaving what else it holds (a sleeve dipole's tube)
        return { x, L, d: e.d, material: e.material, crook: tol.bend ? Object.assign({}, was, { upper: bendsAdded(was.upper, halfBend()), lower: bendsAdded(was.lower, halfBend()) }) : e.crook };
      });
      const s = Object.assign({}, solver, { elements });
      // a hairpin bent a little long or short, and a capacitor off its marked value (tol.pin mm, tol.cap pF), where there are
      // any: a vertical dipole's match (src/dipole.js)
      if (tol.pin && s.hairpin && s.hairpin.length > 0) s.hairpin = Object.assign({}, s.hairpin, { length: Math.max(1, s.hairpin.length + tol.pin * r.normal()) });
      if (tol.cap && s.seriesC > 0) s.seriesC = Math.max(0.1, s.seriesC + tol.cap * r.normal());
      // a coax stub in its place: cut to tol.stub mm, and its velocity factor off the datasheet's by 1% or so
      if (tol.stub && s.seriesStub && s.seriesStub.length > 0) s.seriesStub = Object.assign({}, s.seriesStub, { length: Math.max(1, s.seriesStub.length + tol.stub * r.normal()), vf: s.seriesStub.vf * (1 + 0.01 * r.normal()) });
      let trimmed = true;
      if (tol.trim) {
        // a collinear is trimmed at its top rod's tip: its last section follows the length
        const fe = elements[s.feed], top0 = fe.colin ? fe.colin.sections[fe.colin.sections.length - 1] : 0, L0 = fe.L;
        const setL = (L) => { fe.L = L; if (fe.colin) { const secs = fe.colin.sections.slice(); secs[secs.length - 1] = top0 + (L - L0); fe.colin = Object.assign({}, fe.colin, { sections: secs }); } };
        const start = solver.elements[s.feed].L, mm = mmFor(f0), bare = bareOf(s);
        const best = bestTrim((dL) => { setL(start + dL); return run(bare, f0).z; }, YS.matchOf(s), f0, s.z0, TRIM[0] * mm, TRIM[1] * mm);
        trimmed = !best.edge;
        setL(start + best.dL);
      }
      const m = run(s, f0);
      const v = valleyOf(run, s, f0 - span, f0 + span, 13);
      out.push({ swr: m.swr, gain: m.gainDbd, fb: m.fb, driven: elements[s.feed].L, trimmed, valley: v.f });
    }
    return out;
  }

  /* ---------- sensitivity ---------- */
  /** What each rod's length and position does, per millimeter, near the design. */
  /** part: [i, n], every n-th change from the i-th, to share the work between workers; all of them without it. */
  function sensitivity({ solver: given, f0, delta, names, part }) {
    const d = delta || 0.5;
    const solver = Object.assign({}, given, { elements: given.elements.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material })) });
    const run = runner(solver, "normal");
    const span = 0.035 * f0;
    const measure = (s) => {
      const m = run(s, f0);
      const v = valleyOf(run, s, f0 - span, f0 + span, 29);
      return { swr: m.swr, gain: m.gainDbd, fb: m.fb, x: m.z[1], r: m.z[0], valley: v.f };
    };
    const base = part && part[0] ? null : measure(solver);
    const rows = [];
    let turn = 0;
    const change = (mutate, label, kind, index) => {
      if (part && turn++ % part[1] !== part[0]) return;
      const pert = (sign) => {
        const elements = solver.elements.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material }));
        mutate(elements, sign * d);
        return measure(Object.assign({}, solver, { elements }));
      };
      const up = pert(1), dn = pert(-1), per = (k) => (up[k] - dn[k]) / (2 * d);
      rows.push({ label, kind, index, swr: per("swr"), gain: per("gain"), fb: per("fb"), valley: per("valley"), r: per("r"), x: per("x") });
    };
    solver.elements.forEach((e, i) => change((el, t) => { el[i].L += t; }, names[i] + " length", "length", i));
    solver.elements.forEach((e, i) => { if (i > 0) change((el, t) => { el[i].x += t; }, names[i] + " position", "position", i); });
    return { base, rows, delta: d };
  }

  /* ---------- the fit to VNA readings ---------- */
  /**
   * readings: [{ f, swr } or { f, g: [re, im] }]; cable: the line between the feed and the VNA,
   * or null. Finds how much longer or shorter each group of rods acts than its listed length.
   * weightPower: readings count as 1 / SWR^power. Tuning cares most about the valley, and the high
   * SWR sides are where a cable or nearby objects disturb a reading most, so 3 is the usual choice.
   * Comparing against 0 shows which answers depend on that choice.
   * fitCable: also find the cable's length. R and X are rotated by every millimeter of cable, so
   * the entered length is only a starting point; the rotation across a sweep gives the real one.
   */
  /**
   * What a design's bends, its off-centre rods and its coax's outside (braid.js) do to its feed impedance, gain and F/B, on a
   * grid and interpolated: the general solver is too slow to run thousands of times in a fit, and this difference moves little
   * with small changes in length. about: the rods' offsets to work it out at; the coax's part does move with them, so the Tune
   * tab fits, works it out again at the answer, and fits again.
   */
  const roleOf = (solver, i) => (i === solver.feed ? "driven" : i < solver.feed ? "reflector" : "directors");
  function bendCorrection(solver, lo, hi, about, points) {
    if (!YS.isCrooked(solver)) return null;
    solver = bareOf(solver);      // of the rods' own feed: withCorrection puts back what's soldered there
    if (about) solver = Object.assign({}, solver, { elements: solver.elements.map((e, i) => Object.assign({}, e, { L: e.L + about[roleOf(solver, i)] })) });
    const straight = Object.assign({}, solver, { braid: null, elements: solver.elements.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material })) });
    const n = points || 9, grid = [];
    for (let i = 0; i < n; i++) grid.push(lo + (hi - lo) * i / (n - 1));
    const counts = YS.buildWires(straight, { quality: "draft" }).map((w) => w.m);
    const a = YS.crooked.sweep(solver, grid, { counts }), b = YS.sweep(straight, grid, { counts });
    const d = grid.map((_, i) => [a[i].z[0] - b[i].z[0], a[i].z[1] - b[i].z[1], a[i].gainDbd - b[i].gainDbd, a[i].fb - b[i].fb]);
    return (f) => {
      const u = Math.max(0, Math.min(n - 1.000001, (f - lo) / (hi - lo) * (n - 1))), i = Math.floor(u), w = u - i;
      return d[i].map((v, j) => v * (1 - w) + d[i + 1][j] * w);
    };
  }

  /**
   * drivenSide, if given (+1 or -1), keeps the driven element's offset to that side of zero. From SWR alone a driven element
   * too long and one too short can fit the readings equally well, as SWR has no sign; fitting each side and comparing shows
   * whether the readings can tell them apart (the owner's antenna, 2026-11-08, where they couldn't).
   */
  function fitReadings({ design, readings, cable, free, starts, weightPower, fitCable, drivenSide, about }) {
    const whole = YS.toSolver(Object.assign({}, design, { asBuilt: null })), solver = Object.assign({}, whole, { braid: null });
    const fs_ = readings.map((p) => p.f), bendFix = bendCorrection(whole, Math.min.apply(null, fs_), Math.max.apply(null, fs_) + 1e-6, about);
    const run = withCorrection(runner(solver, "draft"), bendFix, solver.z0), mm = mmFor(design.f0), pullEach = FIT_PULL / (mm * mm), reach = FIT_REACH * mm;
    const roles = solver.elements.map((_, i) => (i === solver.feed ? "driven" : i < solver.feed ? "reflector" : "directors"));
    const groups = ["directors", "driven", "reflector"].filter((g) => free[g]);
    const power = weightPower === undefined ? 3 : weightPower;
    const weights = readings.map((p) => Math.pow(p.g ? YS.swrOfGamma(p.g) : p.swr, -power));
    let misfit = 0;
    const withOffsets = (v) => {
      const off = { directors: 0, driven: 0, reflector: 0 };
      groups.forEach((g, i) => { off[g] = v[i]; });
      const elements = solver.elements.map((e, i) => ({ x: e.x, d: e.d, material: e.material, L: e.L + off[roles[i]] }));
      return Object.assign({}, solver, { elements });
    };
    const nRods = groups.length;
    const predicted = (at, s, p, line) => {
      const g = YS.gammaOf(at(p.f).z, s.z0 || 50);
      return line ? YS.gammaThroughCable(g, line, p.f) : g;
    };
    const lineFor = (v) => (fitCable ? Object.assign({}, cable, { length: Math.max(0, cable.length + v[nRods]) }) : cable);
    const cost = (v) => {
      for (let i = 0; i < nRods; i++) if (Math.abs(v[i]) > reach) return 1e6 + Math.abs(v[i]);
      const di = groups.indexOf("driven");
      if (drivenSide && di >= 0 && v[di] * drivenSide < 0) return 1e6 + Math.abs(v[di]);
      if (fitCable && Math.abs(v[nRods]) > CABLE_RANGE) return 1e6 + Math.abs(v[nRods]);
      const s = withOffsets(v), at = run.fixed(s), line = lineFor(v);
      let e = 0, total = 0;
      readings.forEach((p, i) => {
        const g = predicted(at, s, p, line), w = weights[i];
        total += w;
        // near a match, the change in ln(SWR) is about twice the change in reflection
        if (p.g) e += w * 4 * ((g[0] - p.g[0]) ** 2 + (g[1] - p.g[1]) ** 2);
        else e += w * (Math.log(YS.swrOfGamma(g)) - Math.log(p.swr)) ** 2;
      });
      misfit = e / total;
      // with few readings many answers fit equally well: prefer the smallest change
      let pull = 0;
      for (let i = 0; i < nRods; i++) pull += v[i] * v[i];
      return misfit + pullEach * pull;
    };
    let best = null;
    for (const st of starts) {
      const x0 = groups.map((g) => (g === "driven" && drivenSide ? drivenSide * Math.max(mm, Math.abs(st[g] || 0)) : st[g] || 0)).concat(fitCable ? [st.cable || 0] : []);
      const res = nelderMead(cost, x0, groups.map(() => 0.6 * mm).concat(fitCable ? [8] : []), 70 * x0.length);
      if (!best || res.value < best.value) best = res;
    }
    const offsets = { directors: 0, driven: 0, reflector: 0 };
    groups.forEach((g, i) => { offsets[g] = best.x[i]; });
    cost(best.x);
    const result = { offsets, rms: Math.sqrt(misfit), value: best.value };
    if (fitCable) result.cableLength = lineFor(best.x).length;
    return result;
  }

  /**
   * The ways to bring a built antenna onto its target, given how its rods act (the fitted offsets).
   * design: the antenna with the measured lengths in it. Each option lists what to do to each rod.
   * Filing only shortens a rod; anything longer means cutting a new one.
   */
  const PIN_ROOM = 6;   // mm: a vertical dipole's window runs this far past its hairpin (parts.js), so its short can be moved that much further out
  const HAIRPIN = { spacing: 5, d: 0.64, most: 60 };   // the hairpins the Tune tab suggests: 22 AWG legs 5 mm apart, up to 60 mm long (a quarter wave is 82)
  const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];   // standard capacitor values, per decade

  /**
   * A single loop of 22 AWG wire with the given inductance, nH: its diameter, mm, from L = mu0 R (ln(8R/a) - 2) for a ring of
   * radius R and wire radius a. Its ends add a little more, so it's a starting size, to squeeze or open on the VNA.
   */
  function loopFor(nH) {
    const a = 0.32, L = (R) => 1.25664 * R * (Math.log(8 * R / a) - 2);
    let lo = 0.5, hi = 60;
    for (let i = 0; i < 40; i++) { const m = 0.5 * (lo + hi); if (L(m) < nH) lo = m; else hi = m; }
    return 2 * lo;
  }

  function tunePlan({ design, offsets, target }) {
    const whole = YS.toSolver(Object.assign({}, design, { asBuilt: null })), base = Object.assign({}, whole, { braid: null });
    const plain = runner(base, "draft"), bendFix = bendCorrection(whole, 0.94 * target, 1.06 * target, offsets), mm = mmFor(design.f0);
    const run = withCorrection(plain, bendFix, base.z0);
    /* The bends' and the coax's part moves with the rods' lengths, so an option that changes them is judged with its own. */
    const runFor = (change) => (!bendFix ? run : withCorrection(plain, bendCorrection(Object.assign({}, whole, { elements: whole.elements.map((e, i) => Object.assign({}, e, { L: e.L + (change[i] || 0) })) }), 0.95 * target, 1.05 * target, offsets, 5), base.z0));
    const roles = base.elements.map((_, i) => (i === base.feed ? "driven" : i < base.feed ? "reflector" : "directors"));
    const names = design.elements.slice().sort((p, q) => p.x - q.x).map((e) => e.name);
    /** The model of the antenna with physical changes: rod index to added length. */
    const built = (change) => Object.assign({}, base, {
      elements: base.elements.map((e, i) => ({ x: e.x, d: e.d, material: e.material, L: e.L + offsets[roles[i]] + (change[i] || 0) })),
    });
    const span = 0.05 * target;
    const valley = (s, by) => valleyOf(by || run, s, target - span, target + span, 41);
    const drv = base.feed;

    /** The driven change that gives the lowest SWR at the target, with these other changes made. */
    const tuneDriven = (change, by) => bestTrim((dL) => (by || run)(bareOf(built(Object.assign({}, change, { [drv]: dL }))), target).z, YS.matchOf(base), target, base.z0, -FIT_REACH * mm, FIT_REACH * mm).dL;

    /**
     * How much to change the given rods together so the valley lands on the target: the least change that does it. The lowest SWR
     * can jump from one dip to another as the rods change, so it's followed in steps, and a jump across the target isn't a crossing.
     */
    const REACH = 9, STEP = 3, JUMP = 0.03, NEAR = 1e-4;      // mm, mm, and parts of the target frequency
    const solveRods = (rods) => {
      const miss = (x) => {
        const c = {};
        rods.forEach((i) => { c[i] = x; });
        return valley(built(c)).f - target;
      };
      let lo = null, hi = 0, fl = 0, fh = 0, px = -REACH * mm, pf = miss(px);
      for (let k = 1; k <= 2 * REACH / STEP; k++) {
        const x = (-REACH + k * STEP) * mm, f = miss(x);
        if (pf * f <= 0 && Math.abs(f - pf) < JUMP * target && (lo === null || Math.abs(x + px) < Math.abs(lo + hi))) { lo = px; hi = x; fl = pf; fh = f; }
        px = x; pf = f;
      }
      if (lo === null) return null;
      // where the line between the two crosses, again and again: the valley moves with the length almost in a straight line
      let m = 0.5 * (lo + hi);
      for (let i = 0; i < 10; i++) {
        m = fl === fh ? 0.5 * (lo + hi) : lo + (hi - lo) * fl / (fl - fh);
        const fm = miss(m);
        if (Math.abs(fm) < NEAR * target || hi - lo < 0.03 * mm) break;
        if (fl * fm <= 0) { hi = m; fh = fm; fl *= 0.5; } else { lo = m; fl = fm; fh *= 0.5; }      // the end that stays counts for half (the Illinois rule)
      }
      return m;
    };

    // A change finer than anyone cuts to is no change: it's left out before the option is judged, so that what's predicted is
    // what will be done (the owner's plan once said "D2: file 0.1 mm", against ±0.3 mm cutting).
    const CUT_TOL = 0.3;
    const describe = (id, title, why, given) => {
      const change = {};
      Object.keys(given).forEach((i) => { if (+i !== drv && Math.abs(given[i]) >= CUT_TOL) change[i] = given[i]; });
      // An option about directors whose changes all round to nothing is "only the driven element" again: leave it out, as
      // the owner's plan showed it twice with different numbers. Otherwise the driven element is matched to what's left.
      if (id !== "driven" && id !== "now" && Object.keys(given).some((i) => +i !== drv) && !Object.keys(change).length) return null;
      if (given[drv] !== undefined) {
        const dl = Object.keys(change).length === Object.keys(given).filter((i) => +i !== drv).length ? given[drv] : tuneDriven(change);
        if (Math.abs(dl) >= CUT_TOL) change[drv] = dl;
      }
      let by = run;
      if (bendFix && Object.keys(change).length) {
        by = runFor(change);
        if (given[drv] !== undefined) { const others = Object.assign({}, change); delete others[drv]; const dl = tuneDriven(others, by); if (Math.abs(dl) >= CUT_TOL) change[drv] = dl; else delete change[drv]; }
      }
      const s = built(change), at = by.fixed(s);
      const m = at(target, 1);
      const curve = [];
      for (let i = 0; i <= 60; i++) {
        const f = target * (0.95 + 0.1 * i / 60);
        curve.push({ f, swr: at(f).swr });
      }
      const v = valley(s, by);
      const steps = base.elements.map((e, i) => {
        const dL = change[i] || 0;
        const action = Math.abs(dL) < CUT_TOL ? "keep" : dL < 0 ? "file" : "new";
        return { rod: names[i], role: roles[i], from: e.L, to: e.L + dL, change: dL, action };
      });
      const newRods = steps.filter((t) => t.action === "new").length;
      return { id, title, why, steps, newRods, swr: m.swr, gain: m.gainDbd, fb: m.fb, z: m.z, valley: v.f, valleySwr: v.swr, curve };
    };

    /**
     * Tips of the driven element and D1 moved along the boom, both halves alike. Apart raises the feed resistance and
     * moves the valley down; together does the reverse. Only offered if it clearly helps.
     */
    const bendOption = () => {
      const d1 = drv + 1;
      if (roles[d1] !== "directors") return null;
      const face = base.boomFace === undefined ? 10 : base.boomFace;
      const withTips = (dr, dd) => Object.assign({}, whole, { elements: base.elements.map((e, i) => {
        const L = e.L + offsets[roles[i]], add = i === drv ? dr : i === d1 ? dd : 0, b = Object.assign({}, e.bend);
        if (add) { b.topF = (b.topF || 0) + add; b.botF = (b.botF || 0) + add; }
        const crook = YS.crookOf(b, L, face, i === drv);
        return { x: e.x, d: e.d, material: e.material, L, crook };
      }) });
      const counts = YS.buildWires(base, { quality: "draft" }).map((w) => w.m);
      const swrWith = (dr, dd) => YS.crooked.solve(YS.crooked.prepare(withTips(dr, dd), { counts }), target).swr;
      let best = null;
      const far = (v) => Math.sign(v) * Math.max(1, Math.round(Math.abs(v) * mm)), pairs = [[far(3), far(-3)], [far(6), far(-6)], [far(-3), 0], [0, far(3)]];
      for (const dr of [0, -3, -6, -9]) for (const dd of [0, 3, 6, 9]) if (dr || dd) pairs.push([dr && far(dr), dd && far(dd)]);
      for (const [dr, dd] of pairs) {
        const v = swrWith(dr, dd), rank = v + 0.004 * (Math.abs(dr) + Math.abs(dd)) / mm;
        if (!best || rank < best.rank) best = { dr, dd, swr: v, rank };
      }
      const now = swrWith(0, 0);
      if (best.swr > now - 0.03) return null;
      const sys = YS.crooked.prepare(withTips(best.dr, best.dd), { counts }), curve = [];
      let lowest = { f: target, swr: Infinity };
      for (let i = 0; i <= 24; i++) {
        const f = target * (0.95 + 0.1 * i / 24), swr = YS.crooked.solve(sys, f).swr;
        curve.push({ f, swr });
        if (swr < lowest.swr) lowest = { f, swr };
      }
      const m = YS.crooked.metrics(sys, target, 0);
      const bends = [[drv, best.dr], [d1, best.dd]].filter((q) => q[1]).map(([i, add]) => ({ rod: names[i], add }));
      return { id: "bend", title: "Bend the rods instead of cutting", why: `No cutting, and you can undo it. It moves the tips of ${bends.length > 1 ? "the two rods nearest the feed" : bends[0].rod === names[drv] ? "the driven element" : `${bends[0].rod}, the rod in front of the driven element`}. It fixes the match, but it can't bring back gain that rods of the wrong length cost.`,
        steps: [], bends, newRods: 0, swr: m.swr, gain: m.gainDbd, fb: m.fb, z: m.z, valley: lowest.f, valleySwr: lowest.swr, curve };
    };

    /**
     * Something added at the feed instead of new rods (the owner's idea, 2026-11-12: a wire is far easier than a new set of
     * rods): a hairpin across it, a capacitor in series, or both. Each is sized for the lowest SWR at the target, from the
     * feed's impedance with nothing added, then the hairpin put back first, as it sits nearest the rods. A capacitor is offered
     * at the nearest standard value. Only what isn't already on the antenna is offered.
     */
    const matchOptions = () => {
      const s0 = built({}), has = YS.matchOf(s0) || {}, bare = bareOf(s0);
      const raw = run(bare, target).z, z0 = base.z0 || 50, swrOf = (z) => YS.swrOf(z[0], z[1], z0);
      const shunt = has.hairpin ? { hairpin: has.hairpin } : has.coil ? { coil: has.coil } : {};
      const swrWith = (m) => swrOf(YS.feedMatch(raw, Object.assign(has.stub ? { stub: has.stub } : {}, m), target));
      const pin = (len) => ({ length: len, spacing: HAIRPIN.spacing, d: HAIRPIN.d }), grid = Math.max(0.5, Math.round(mm) / 2), most = HAIRPIN.most * mm, least = Math.max(1, grid);      // mm, by hand
      // the best hairpin length for a given capacitor (or none), on a 0.5 mm grid as it's bent by hand
      const bestPin = (cap) => {
        let best = null;
        for (let len = least; len <= most; len += grid) { const v = swrWith({ hairpin: pin(len), cap }); if (!best || v < best.swr) best = { len, swr: v }; }
        return best;
      };
      // the best standard capacitor for a given shunt (or none): the reactance that cancels what's left, then E12 values near it
      const bestCap = (sh) => {
        let best = null;
        for (let k = -1; k <= 2; k++) for (const v of E12) { const pF = v * Math.pow(10, k), s = swrWith(Object.assign({}, sh, { cap: pF })); if (!best || s < best.swr) best = { pF, swr: s }; }
        return best;
      };
      const make = (id, title, why, extra, adds, dL) => {
        const by = dL ? runFor({ [drv]: dL }) : run, s = Object.assign({}, dL ? built({ [drv]: dL }) : s0, extra), at = by.fixed(s), m = at(target, 1), curve = [];
        for (let i = 0; i <= 60; i++) { const f = target * (0.95 + 0.1 * i / 60); curve.push({ f, swr: at(f).swr }); }
        const v = valley(s, by);
        const steps = base.elements.map((e, i) => {
          const c = i === drv && dL ? dL : 0;
          return { rod: names[i], role: roles[i], from: e.L, to: e.L + c, change: c, action: c ? "file" : "keep" };
        });
        return { id, title, why, steps, adds, newRods: 0, swr: m.swr, gain: m.gainDbd, fb: m.fb, z: m.z, valley: v.f, valleySwr: v.swr, curve };
      };
      const nH = (len) => YS.shuntX({ hairpin: pin(len) }, target) / (2 * Math.PI * target * 1e-3);
      const pinAdd = (len) => ({ kind: "hairpin", length: len, spacing: HAIRPIN.spacing, d: HAIRPIN.d, nH: nH(len), loop: loopFor(nH(len)) });
      const out = [], undo = " You can take it off again, and bend it shorter or longer on the VNA.";
      let p = null, c = null;
      if (!has.hairpin && !has.coil) {
        p = bestPin(has.cap);
        out.push(make("hairpin", "Add a hairpin across the feed", "No new rods: a U of wire soldered from one driven half to the other, beside the coax. It cancels a driven element that acts short, and lifts its resistance toward 50 ohm." + undo,
          { coil: 0, hairpin: pin(p.len) }, [pinAdd(p.len)]));
      }
      if (!has.cap && !has.stub) {
        c = bestCap(shunt);
        out.push(make("cap", "Add a capacitor at the feed", "No new rods: a small capacitor between the coax's center wire and its driven half. It takes off the reactance of a driven element that acts long. You can take it off again.",
          { seriesC: c.pF }, [{ kind: "cap", pF: c.pF }]));
      }
      // GCARC's own way: the driven element filed a little short, so that it looks partly like a capacitor, and a hairpin across
      // it. Where the resistance is under 50 ohm, a hairpin alone can't reach it, and this can. Filing in 0.5 mm steps, up to 12
      if (!has.hairpin && !has.coil) {
        let best = null;
        for (let dL = -grid; dL >= -FIT_REACH * mm; dL -= grid) {
          const zr = run(bareOf(built({ [drv]: dL })), target).z;
          for (let len = least; len <= most; len += grid) {
            const v = swrOf(YS.feedMatch(zr, { hairpin: pin(len), cap: has.cap, stub: has.stub }, target)), keeps = 0.005 / mm;
            // a little more SWR is worth less filing, which is for keeps: 0.005 for each mm
            if (!best || v + keeps * -dL < best.swr + keeps * -best.dL) best = { dL, len, swr: v };
          }
        }
        // GCARC is named only on GCARC's own design (the owner, 2026-12-02): elsewhere it means nothing to the builder
        const gcarc = /GCARC/i.test(design.name || "") ? " That's how GCARC's Yagi is matched." : "";
        if (best && best.swr < Math.min(p.swr, run(s0, target).swr) - 0.1) out.push(make("trimpin", `File the driven element, and add a hairpin across the feed`,
          "No new rods: the driven element filed a little short looks partly like a capacitor, and a hairpin across it cancels that and lifts its resistance to 50 ohm." + gcarc + " Filing is for keeps; the hairpin can be bent shorter or longer on the VNA.",
          { coil: 0, hairpin: pin(best.len) }, [pinAdd(best.len)], best.dL));
      }
      // both, where neither alone gets close: the hairpin for the resistance, the capacitor for what's left
      if (p && c && Math.min(p.swr, c.swr) > 1.15) {
        let best = null;
        for (let len = least; len <= most; len += grid) { const cc = bestCap({ hairpin: pin(len) }); if (!best || cc.swr < best.swr) best = { len, pF: cc.pF, swr: cc.swr }; }
        if (best.swr < Math.min(p.swr, c.swr) - 0.1) out.push(make("both", "Add a hairpin and a capacitor at the feed", "No new rods: the hairpin across the feed lifts the resistance to 50 ohm and the capacitor takes off what's left." + undo,
          { coil: 0, hairpin: pin(best.len), seriesC: best.pF }, [pinAdd(best.len), { kind: "cap", pF: best.pF }]));
      }
      return out;
    };

    /**
     * A vertical dipole's hairpin (src/dipole.js): its short moved to another place along its legs, for the lowest SWR at the
     * target, on a 0.5 mm grid as it's soldered by hand; with the rod as it is, and with the rod filed too. Its legs can't grow
     * past the boom's window, which runs PIN_ROOM mm beyond the design's hairpin, nor shrink under 3 mm.
     */
    function pinOptions() {
      const h0 = base.hairpin, most = h0.length + PIN_ROOM, out = [];
      const withPin = (s, len) => Object.assign({}, s, { hairpin: Object.assign({}, h0, { length: len }) });
      const bestLen = (s) => { let b = null; for (let len = 3; len <= most + 1e-9; len += 0.5) { const v = run(withPin(s, len), target).swr; if (!b || v < b.swr) b = { len, swr: v }; } return b; };
      const make = (id, title, why, len, dL) => {
        const s = withPin(dL ? built({ [drv]: dL }) : built({}), len), at = run.fixed(s), m = at(target, 1), curve = [];
        for (let i = 0; i <= 60; i++) { const f = target * (0.95 + 0.1 * i / 60); curve.push({ f, swr: at(f).swr }); }
        const v = valley(s);
        const steps = base.elements.map((e, i) => { const c = i === drv && dL ? dL : 0; return { rod: names[i], role: roles[i], from: e.L, to: e.L + c, change: c, action: c ? (c < 0 ? "file" : "new") : "keep" }; });
        return { id, title, why, steps, adds: [{ kind: "pinmove", from: h0.length, length: len, spacing: h0.spacing, d: h0.d }], newRods: dL > 0 ? 1 : 0, swr: m.swr, gain: m.gainDbd, fb: m.fb, z: m.z, valley: v.f, valleySwr: v.swr, curve };
      };
      const only = bestLen(built({}));
      if (Math.abs(only.len - h0.length) >= 0.5) out.push(make("pinmove", "Move the hairpin's short",
        `No cutting: unsolder the short across the hairpin's legs and solder it ${Math.abs(only.len - h0.length).toFixed(1)} mm ${only.len > h0.length ? "further from" : "nearer"} the rods. A longer hairpin moves the valley up, about 2 MHz per mm. You can move it again.`, only.len));
      let both = null;
      for (let dL = -6; dL <= 0.001; dL += 0.5) {
        if (Math.abs(dL) < CUT_TOL) continue;
        const b = bestLen(built({ [drv]: dL }));
        if (!both || b.swr + 0.005 * -dL < both.swr + 0.005 * -both.dL) both = { dL, len: b.len, swr: b.swr };
      }
      if (both && both.swr < only.swr - 0.03) out.push(make("pintrim", "File the dipole, and move the hairpin's short",
        "The rod sets where the valley sits and the hairpin how deep it is, so the two together reach further than either. Filing is for keeps; the short can be moved again.", both.len, both.dL));
      return out;
    }

    /**
     * A vertical dipole's coax stub, in place of its capacitor: trimmed shorter (it can't grow), in 0.5 mm steps, for the lowest
     * SWR at the target; alone, and with the hairpin's short moved too.
     */
    function stubOptions() {
      const st = base.seriesStub, h0 = base.hairpin, most = h0 ? h0.length + PIN_ROOM : 0, s0 = built({}), out = [];
      const withStub = (s, len, pin) => Object.assign({}, s, { seriesStub: Object.assign({}, st, { length: len }) }, pin ? { hairpin: Object.assign({}, h0, { length: pin }) } : {});
      const make = (id, title, why, len, pin) => {
        const s = withStub(s0, len, pin), at = run.fixed(s), m = at(target, 1), curve = [];
        for (let i = 0; i <= 60; i++) { const f = target * (0.95 + 0.1 * i / 60); curve.push({ f, swr: at(f).swr }); }
        const v = valley(s), adds = [{ kind: "stubtrim", from: st.length, length: len, cable: st.cable }];
        if (pin) adds.push({ kind: "pinmove", from: h0.length, length: pin, spacing: h0.spacing, d: h0.d });
        const steps = base.elements.map((e, i) => ({ rod: names[i], role: roles[i], from: e.L, to: e.L, change: 0, action: "keep" }));
        return { id, title, why, steps, adds, newRods: 0, swr: m.swr, gain: m.gainDbd, fb: m.fb, z: m.z, valley: v.f, valleySwr: v.swr, curve };
      };
      let only = { len: st.length, swr: run(s0, target).swr };
      for (let len = st.length - 0.5; len >= Math.max(3, st.length - 15); len -= 0.5) { const v = run(withStub(s0, len), target).swr; if (v < only.swr) only = { len, swr: v }; }
      if (only.len < st.length) out.push(make("stubtrim", "Trim the coax stub",
        `No new parts: cut ${(st.length - only.len).toFixed(1)} mm off the stub's open end, and seal it again. A shorter stub is a smaller capacitor. It can only get shorter, so trim half a millimeter at a time and sweep between.`, only.len));
      if (h0) {
        let both = null;
        for (let len = st.length; len >= Math.max(3, st.length - 15); len -= 0.5) for (let pin = 3; pin <= most + 1e-9; pin += 0.5) {
          const v = run(withStub(s0, len, pin), target).swr + 0.004 * (st.length - len);
          if (!both || v < both.rank) both = { len, pin, rank: v };
        }
        if (both && (both.len !== only.len || Math.abs(both.pin - h0.length) >= 0.5)) {
          const o = make("stubpin", "Trim the stub, and move the hairpin's short", "The two together reach further than either. The short can be moved again; the stub only gets shorter.", both.len, both.pin);
          if (o.swr < only.swr - 0.02) out.push(o);
        }
      }
      return out;
    }

    const options = [];
    const none = describe("now", "Leave it as it is", "What the fit says the antenna does now.", {});
    const directors = base.elements.map((_, i) => i).filter((i) => roles[i] === "directors");

    // what an option is worth: gain, F/B beside it as the optimiser weighs them (FB_WORTH), and a good match
    const worth = (o) => o.gain + FB_WORTH * Math.min(o.fb, FB_COUNTS) - 3 * Math.max(0, o.swr - 1.3);
    // 1. move all the directors together, then retune the driven element: to where the valley sits on the target, or by just what
    // the fit says they're out by, which puts the design's own balance back. Whichever does better
    if (directors.length) {
      let best = null;
      for (const x of [solveRods(directors), -offsets.directors]) {
        if (x === null || Math.abs(x) < CUT_TOL) continue;
        const c = {};
        directors.forEach((i) => { c[i] = x; });
        c[drv] = tuneDriven(c);
        const o = describe("directors", "Change all the directors, and the driven element to match",
          "The directors decide where the valley sits. Changing them together keeps the design's balance, so it holds the most gain.", c);
        if (o && (!best || worth(o) > worth(best))) best = o;
      }
      if (best) options.push(best);
    }
    // 2. only the driven element: no new aluminium. On a vertical dipole it's the one rod, and it moves the valley
    const dipole = design.kind === "dipole";
    {
      const c = { [drv]: tuneDriven({}) };
      const sleeve = dipole && design.elements[0] && design.elements[0].sleeve, colin = sleeve && design.elements[0].colin;
      options.push(describe("driven", colin ? "Change the top rod" : sleeve ? "Change the rod above the feed" : dipole ? "Change the dipole's length" : "Change only the driven element",
        colin ? "Only the top rod is trimmed, at its tip: the rods below, the stubs and the tube stay as they are. Longer is lower." :
        sleeve ? "Only the rod above is trimmed: the tube below is the choke, cut to its own length. It moves the valley about 5 MHz for each mm: longer is lower." : dipole ? "Both tips filed (or new rods cut) alike. It moves the valley about 5 MHz for each mm of the whole length: longer is lower." : "The least work. It deepens the match where you want it, but it barely moves the valley.", c));
    }
    // 2b. a vertical dipole's hairpin: its short moved along its legs, no cutting, within the window's room past it
    if (dipole && base.hairpin && base.hairpin.length > 0) options.push(...pinOptions());
    if (dipole && base.seriesStub && base.seriesStub.length > 0) options.push(...stubOptions());
    // 3. the one director that does the most for the least
    let bestSingle = null;
    for (const i of directors) {
      const x = solveRods([i]);
      if (x === null || Math.abs(x) > 8 * mm) continue;
      const c = { [i]: x };
      c[drv] = tuneDriven(c);
      // every director option retunes the driven element too, and its title says so
      const o = describe("single", `Change ${names[i]}, and the driven element to match`, `${names[i]} moves the valley most for its length, but changing one director alone costs some gain.`, c);
      if (!o) continue;
      if (!bestSingle || o.gain - 2 * Math.max(0, o.swr - 1.5) > bestSingle.gain - 2 * Math.max(0, bestSingle.swr - 1.5)) bestSingle = o;
    }
    if (bestSingle) options.push(bestSingle);
    // 4. no cutting at all: bend the driven element and D1, which are close enough for it to work
    const bent = bendOption();
    if (bent) options.push(bent);
    // 5. no new rods at all: something added at the feed
    options.push(...matchOptions());
    // An option whose rounded steps match another's is the same work: keep the first. Then what's worth doing: gain, with F/B
    // beside it; within 0.05 dB counts as equal, as the model can't tell them apart; then a good match, then the fewest rods.
    const work = (o) => o.steps.filter((t) => t.action !== "keep").map((t) => `${t.rod}:${t.to.toFixed(1)}`).join() + (o.bends ? JSON.stringify(o.bends) : "") + (o.adds ? JSON.stringify(o.adds) : "");
    // and only what does better than leaving it: a better match, or more gain the model can tell apart
    const kept = options.filter((o) => o && (o.swr < none.swr - 0.02 || o.gain > none.gain + 0.05));
    const distinct = kept.filter((o, i) => work(o) !== "" && kept.findIndex((q) => work(q) === work(o)) === i);
    const changed = (o) => o.steps.filter((t) => t.action !== "keep").length + (o.bends ? o.bends.length : 0) + (o.adds ? o.adds.length : 0);
    // a vertical dipole has no gain to win one way, so only the match counts, and filing (for keeps) pays 0.04 of SWR
    const filed = (o) => o.steps.some((t) => t.action === "file");
    const trimmed = (o) => (o.adds || []).some((q) => q.kind === "stubtrim");      // a stub trimmed is for keeps too, but cheaper than a rod
    // What can't be undone pays for it: filing 7 mm off the driven element and adding a hairpin shouldn't come before two bends
    // that do as well within what the model can tell
    const KEEPS = 0.15, PART = 0.03;       // dB, for an option that files a rod, and for each new rod or part at the feed
    const score = dipole ? (o) => -o.swr - (filed(o) ? 0.04 : 0) - (trimmed(o) ? 0.02 : 0) - 0.03 * o.newRods
      : (o) => worth(Object.assign({}, o, { gain: Math.round(o.gain / 0.05) * 0.05 })) - PART * (o.newRods + (o.adds || []).length) - (filed(o) ? KEEPS : 0);
    distinct.sort((a, b) => score(b) - score(a) || changed(a) - changed(b));
    options.length = 0;
    options.push(...distinct);
    return { now: none, options };
  }

  /**
   * What the coax's outside does to the antenna as it's built, and what laying it another way or adding a ferrite would do
   * (braid.js), at the target. Each way is also tried with the coax's loose end leaning and longer, as nobody lays it twice
   * alike: lo and hi are the SWRs it runs between, and a way that keeps them close is one where the coax stops mattering.
   * Returns rows, the last with no current on the coax at all, and what the driven element's unevenness does now.
   */
  const SWINGS = [[0, 0], [0.4, 0.5], [-0.3, 0.5], [0, -0.4]], STRETCH = [0, 45, 90, 135];      // mm: over half a wave, after which a coax's length starts to matter the same way again
  function coaxCheck({ design, offsets, target, coax }) {
    const s0 = YS.toSolver(Object.assign({}, design, { asBuilt: null, braid: null }));
    const built = Object.assign({}, s0, { elements: s0.elements.map((e, i) => Object.assign({}, e, { L: e.L + offsets[roleOf(s0, i)] })) });
    const counts = YS.buildWires(Object.assign({}, built, { braid: null }), { quality: "draft" }).map((w) => w.m);
    const at = (s, c, swing, stretch) => YS.crooked.solve(YS.crooked.prepare(Object.assign({}, s, { braid: c ? YS.coax.braidFor(design, c, swing, stretch) : null }), { counts }), target);
    // one ferrite, not two: a second at the mast changed little on any design tried, and laying the coax back does most of it
    const has = coax.ferrites || {}, one = Object.assign({}, has, { boom: true }), list = [["now", coax]];
    const now = coax.route === "inside" || coax.route === "tied";      // a boom made since 2026-12-23
    if (coax.route !== "under" && !now) {
      if (!has.boom) list.push(["ferrite", Object.assign({}, coax, { ferrites: one })]);
      list.push(["under", Object.assign({}, coax, { route: "under", ferrites: {} })]);
    }
    if (now) {
      if (coax.route === "inside") list.push(["tied", Object.assign({}, coax, { route: "tied", ferrites: {} })]);
      if (!has.boom) list.push([coax.route === "tied" ? "ferrite" : "best", Object.assign({}, coax, { route: "tied", ferrites: one })]);
    }
    else {
      if (coax.route !== "under" || !has.boom) list.push(["best", Object.assign({}, coax, { route: "under", ferrites: one })]);
      list.push(["inside", Object.assign({}, coax, { route: "tied", ferrites: {} })]);      // what a boom printed now does
    }
    const rows = list.map(([id, c]) => {
      const r = at(built, c), v = [];
      for (const w of SWINGS) for (const l of STRETCH) v.push(w[0] || w[1] || l ? at(built, c, w, l).swr : r.swr);
      return { id, route: c.route, ferrites: c.ferrites || {}, swr: r.swr, gain: r.gainDbd, fb: r.fb, lo: Math.min.apply(null, v), hi: Math.max.apply(null, v) };
    });
    const free = at(built, null);
    rows.push({ id: "none", swr: free.swr, gain: free.gainDbd, fb: free.fb, lo: free.swr, hi: free.swr });
    const e = built.elements[built.feed], shift = (e.bend && e.bend.shift) || 0;
    const evened = (t) => Object.assign({}, built, { elements: built.elements.map((q, i) => (i !== built.feed ? q : { x: q.x, L: q.L, d: q.d, material: q.material, crook: YS.crookOf(Object.assign({}, q.bend, { shift: t }), q.L, s0.boomFace === undefined ? 10 : s0.boomFace, true) })) });
    return { rows, uneven: { shift, even: shift ? at(evened(0), coax).swr : free && rows[0].swr, up: at(evened(shift + 3), coax).swr, down: at(evened(shift - 3), coax).swr } };
  }

  /* ---------- dispatch ---------- */
  const handlers = {
    sweep: ({ solver, freqs, quality, level }) => YS.sweep(solver, freqs, { quality, level }),
    detail: ({ solver, f, quality, grid }) => {
      const one = YS.sweep(solver, [f], { quality, level: 2 })[0];
      const pat = YS.pattern3d(solver, f, { quality, nth: grid ? grid[0] : 61, nph: grid ? grid[1] : 121 });
      return { metrics: one, pattern: { nth: pat.nth, nph: pat.nph, g: Array.from(pat.g) } };
    },
    setContext,
    evalVectors: ({ vectors }) => evalVectors(vectors),
    polish,
    monteCarlo,
    sensitivity,
    fitReadings,
    tunePlan,
    coaxCheck,
    // a vertical dipole's rod and match, for one capacitor value (src/dipole.js); the page runs the values side by side
    dipoleSize: ({ design, cap }) => { const d = JSON.parse(JSON.stringify(design)); const r = YS.dipole.size(d, cap); return Object.assign({ design: d }, r); },
    // an antenna and versions of it with a size or two changed, at one frequency, for the experimental kinds (src/kindtune.js)
    kindVariants: ({ solvers, ports, f, dirs }) => YS.crooked.variants(solvers, ports, f, dirs),
    kindBuilds: (p) => YS.kindTune.builds(p),
    kindEffects: (p) => YS.kindTune.effects(p),
    kindFit: (p) => YS.kindTune.fit(p),
    kindPlan: (p) => YS.kindTune.plan(p),
    ping: () => "pong",
  };

  function dispatch(type, payload) {
    const h = handlers[type];
    if (!h) throw new Error("Unknown task: " + type);
    return h(payload);
  }

  Object.assign(YS, { dispatch, nelderMead, rng, applyVector, valleyOf, bestTrim, mmFor });
})(typeof globalThis !== "undefined" ? globalThis : this);
