/*
 * src/moxon.js's presets: each form tuned in the general solver as the app solves it (YS.toSolver: the bend radius, the 3 mm feed
 * gap), for the worst of four masts where the boom's clamp holds them (none, 25.4, 42, 48.3 mm steel), then its figures written
 * into src/moxon.js between its markers.
 *
 *     node tests/moxon_presets.js [rod|wire ...] [--start=cebik] [--keep]    (a few minutes a form)
 *
 * Goals, in order: SWR 1.4 or better from 4.6 MHz below the band to 4.6 MHz above it (the two-beam's margin, for build errors),
 * then the gain at the radio plus W_FB times F/B there (counted to 25 dB, past which it's a deep notch that moves with everything).
 * The gap is kept at least GAP_MIN for the build. Starts from the preset already there, or Cebik's regression (--start=cebik).
 * --keep: no tuning, only the figures for the presets already there.
 */
const fs = require("fs"), path = require("path");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "parts", "moxon"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, MX = YS.moxon;
const F0 = MX.F_REF, SWR_MAX = 1.4, FB_CAP = 25, MARGIN = 4.6;
// dB of gain one dB of F/B is worth, per form: the owner chose the F/B-weighted runs (2026-12-10), about 1 dB more F/B behind a
// steel mast for the same gain and SWR; the rod's best came at 0.5, the wire's at 0.2 (at 0.5 the wire lost 0.04 dB of gain)
const W_FB = { rod: 0.5, wire: 0.2 };
const GAP_MIN = { rod: 6, wire: 5 };                // mm: the tips' gap, no closer, so that a 0.5 mm slip moves the match little
const RADIUS = { rod: 5, wire: 2 };                 // mm, on the centreline: 1/8 in rod round a 6.8 mm former; wire in the frame's groove
const MASTS = [0, 25.4, 42, 48.3];
const args = process.argv.slice(2), forms = args.filter((a) => MX.FORMS[a]), keep = args.includes("--keep"), cebikStart = args.includes("--start=cebik");

/** Cebik's regression for a Moxon in free space (as in AC6LA's MoxGen), mm, for wire d mm at f MHz. */
function cebik(d, f) {
  const lam = 299792.458 / f, x = Math.log10(d / lam);
  return { A: (-0.0008571428571 * x * x - 0.009571428571 * x + 0.3398571429) * lam, B: (-0.002142857143 * x * x - 0.02035714286 * x + 0.008285714286) * lam,
    C: (0.001809523381 * x * x + 0.01780952381 * x + 0.05164285714) * lam, D: (0.001 * x + 0.07178571429) * lam };
}
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };

/** A design for sizes m (mm) of a form, with a mast of diameter md (0 none), as the app makes it. */
function designOf(form, m, md) {
  MX.PRESETS[form] = Object.assign({}, m, { r: RADIUS[form] });
  return YS.makeDesign(MX.make({ form, f0: F0, mastD: md }));
}
const band = [F0 * 0.992, F0 * 1.008], FS = [band[0] - MARGIN, band[0], F0, band[1], band[1] + MARGIN];

function evaluate(form, m, freqs, quality) {
  let worst = Infinity, w = 0, at = null;
  const each = [];
  for (const md of MASTS) {
    const rows = YS.sweep(YS.toSolver(designOf(form, m, md)), freqs || FS, { quality: quality || "normal", level: 1 });
    const ws = Math.max(...rows.map((r) => swrOf(r.z))), r = rows.find((q) => Math.abs(q.f - F0) < 1e-6);
    w = Math.max(w, ws);
    const score = r.gainDbi + W_FB[form] * Math.min(r.fb, FB_CAP);
    each.push({ md, swr: ws, g: r.gainDbi, fb: r.fb, rows });
    if (score < worst) { worst = score; at = r; }
  }
  return { worst, w, at, each };
}

function cost(form, v) {
  const m = { A: v[0], B: v[1], C: v[2], D: v[3] };
  let pen = 0;
  if (m.C < GAP_MIN[form]) pen += (GAP_MIN[form] - m.C) * 10;
  if (m.B < RADIUS[form] + 3) pen += 10;      // a tail needs a straight run past its bend
  if (pen > 5) return pen;
  const e = evaluate(form, m);
  return -e.worst + pen + Math.max(0, e.w - SWR_MAX) * 20;
}

/** Nelder-Mead. */
function nm(f, x0, step, iters) {
  const n = x0.length;
  let P = [x0.slice()].concat(x0.map((_, i) => { const p = x0.slice(); p[i] += step[i]; return p; })), V = P.map(f);
  for (let k = 0; k < iters; k++) {
    const o = V.map((_, i) => i).sort((a, b) => V[a] - V[b]); P = o.map((i) => P[i]); V = o.map((i) => V[i]);
    const c = P[0].map((_, j) => P.slice(0, n).reduce((s, p) => s + p[j], 0) / n), at = (t) => c.map((v, j) => v + t * (P[n][j] - v));
    const xr = at(-1), vr = f(xr);
    if (vr < V[0]) { const xe = at(-2), ve = f(xe); if (ve < vr) { P[n] = xe; V[n] = ve; } else { P[n] = xr; V[n] = vr; } }
    else if (vr < V[n - 1]) { P[n] = xr; V[n] = vr; }
    else { const xc = at(0.5), vc = f(xc); if (vc < V[n]) { P[n] = xc; V[n] = vc; } else for (let i = 1; i <= n; i++) { P[i] = P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j])); V[i] = f(P[i]); } }
  }
  return P[0];
}

const src = path.join(__dirname, "..", "src", "moxon.js");
const before = JSON.parse(JSON.stringify(MX.PRESETS)), out = JSON.parse(JSON.stringify(MX.PRESETS));
for (const form of forms.length ? forms : Object.keys(MX.FORMS)) {
  const was = before[form], c = cebik(MX.FORMS[form].d, F0);
  let m = was && !cebikStart ? { A: was.A, B: was.B, C: was.C, D: was.D } : { A: c.A, B: c.B, C: Math.max(c.C, GAP_MIN[form]), D: c.D };
  if (!keep) {
    const v = nm((x) => cost(form, x), [m.A, m.B, m.C, m.D], [1.5, 0.8, 0.8, 0.8], 90);
    m = { A: v[0], B: v[1], C: v[2], D: v[3] };
  }
  m = { A: +m.A.toFixed(2), B: +m.B.toFixed(2), C: +m.C.toFixed(2), D: +m.D.toFixed(2) };
  // the figures, at "fine", from the design as the app makes it (its rods rounded to 0.1 mm)
  const fsw = []; for (let f = 895; f <= 927; f += 1) fsw.push(f); fsw.push(F0, ...FS); fsw.sort((a, b) => a - b);
  const e = evaluate(form, m, fsw, "fine"), on42 = e.each.find((q) => q.md === 42), none = e.each.find((q) => q.md === 0);
  const inBand = (q) => q.rows.filter((r) => r.f >= band[0] - 1e-6 && r.f <= band[1] + 1e-6);
  const ok = (q) => { const f = q.rows.filter((r) => swrOf(r.z) <= 1.5).map((r) => r.f); return f.length ? [f[0], f[f.length - 1]] : null; };
  out[form] = Object.assign(m, { r: RADIUS[form],
    gain: +on42.g.toFixed(2), fb: +on42.fb.toFixed(1), swrBand: +Math.max(...inBand(on42).map((r) => swrOf(r.z))).toFixed(2), swr15: ok(on42),
    noMast: { gain: +none.g.toFixed(2), fb: +none.fb.toFixed(1), swrBand: +Math.max(...inBand(none).map((r) => swrOf(r.z))).toFixed(2) },
    worstGain: +Math.min(...e.each.map((q) => q.g)).toFixed(2), worstSwr: +Math.max(...e.each.map((q) => Math.max(...q.rows.filter((r) => r.f >= FS[0] - 1e-6 && r.f <= FS[4] + 1e-6).map((r) => swrOf(r.z))))).toFixed(2) });
  console.log(form, JSON.stringify(out[form]));
  e.each.forEach((q) => console.log(`   mast ${q.md || "none"}: gain ${q.g.toFixed(2)} dBi, F/B ${q.fb.toFixed(1)} dB, worst SWR ${q.swr.toFixed(2)} from 895 to 927 MHz`));
}
// read the file again and change only this run's forms, so two runs side by side (one a form) don't undo each other
const now = fs.readFileSync(src, "utf8"), saved = JSON.parse(now.match(/\/\*PRESETS\*\/([\s\S]*?)\/\*END\*\//)[1]);
for (const form of forms.length ? forms : Object.keys(MX.FORMS)) saved[form] = out[form];
const ordered = {}; for (const form of Object.keys(MX.FORMS)) if (saved[form]) ordered[form] = saved[form];
const text = now.replace(/\/\*PRESETS\*\/[\s\S]*?\/\*END\*\//, "/*PRESETS*/" + JSON.stringify(ordered) + "/*END*/");
fs.writeFileSync(src, text);
console.log("written to src/moxon.js");
