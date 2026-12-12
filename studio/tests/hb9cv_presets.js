/*
 * src/hb9cv.js's preset: the rear and front rods' lengths, their spacing and the phasing line's length, tuned in the general
 * solver as the app solves it (YS.toSolver: both rods fed through the crossed RG178 line, 3 mm gaps), for the worst of four
 * masts behind the rear rod where the mount holds them (none, 25.4, 42, 48.3 mm steel), then written into src/hb9cv.js.
 *
 *     node tests/hb9cv_presets.js [--keep]    (minutes)
 *
 * Goals, in order, as the other kinds': SWR 1.4 or better from 4.6 MHz below the band to 4.6 MHz above it, then gain at the
 * radio and F/B there (counted to 25 dB), with a small reward for a lower worst SWR. The line is kept at least LINE_MORE longer
 * than the rods' spacing, for its bends into each window. --keep: only the figures.
 */
const fs = require("fs"), path = require("path");
for (const f of ["solver", "crooked", "rf", "hb9cv"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, H = YS.hb9cv;
const F0 = H.F_REF, SWR_MAX = 1.4, FB_CAP = 25, W_FB = 0.2, W_SWR = 0.3, MARGIN = 4.6, LINE_MORE = 8;
const MASTS = [0, 25.4, 42, 48.3];
const keep = process.argv.includes("--keep");
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };
const band = [F0 * 0.992, F0 * 1.008], FS = [band[0] - MARGIN, band[0], F0, band[1], band[1] + MARGIN];

function designOf(m, md) {
  H.PRESETS.std = { Lr: m.Lr, Lf: m.Lf, s: m.s, line: m.line };
  return YS.makeDesign(H.make({ f0: F0, mastD: md }));
}
function evaluate(m, freqs, quality) {
  let worst = Infinity, w = 0;
  const each = [];
  for (const md of MASTS) {
    const rows = YS.sweep(YS.toSolver(designOf(m, md)), freqs || FS, { quality: quality || "draft", level: 1 });
    const inMargin = rows.filter((r) => r.f >= FS[0] - 1e-6 && r.f <= FS[4] + 1e-6);
    const ws = Math.max(...inMargin.map((r) => swrOf(r.z))), r = rows.find((q) => Math.abs(q.f - F0) < 1e-6);
    w = Math.max(w, ws);
    each.push({ md, swr: ws, g: r.gainDbi, fb: r.fb, rows });
    worst = Math.min(worst, r.gainDbi + W_FB * Math.min(r.fb, FB_CAP));
  }
  return { worst, w, each };
}
const toM = (v) => ({ Lr: v[0], Lf: v[1], s: v[2], line: v[3] });
function cost(v) {
  if (v[2] < 20 || v[3] < v[2] + LINE_MORE || v[1] < 100 || v[0] < 120 || v[0] > 260) return 50;
  const e = evaluate(toM(v));
  return -e.worst + W_SWR * (e.w - 1) + 20 * Math.max(0, e.w - SWR_MAX);
}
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
    if (k % 10 === 9) console.log(`  ${k + 1}: ${P[0].map((v) => v.toFixed(1)).join(", ")}  cost ${V[0].toFixed(3)}`);
  }
  const o = V.map((_, i) => i).sort((a, b) => V[a] - V[b]);
  return P[o[0]];
}

const src = path.join(__dirname, "..", "src", "hb9cv.js");
const was = H.PRESETS.std;
let m = { Lr: was.Lr, Lf: was.Lf, s: was.s, line: was.line };
if (!keep) {
  let v = nm(cost, [m.Lr, m.Lf, m.s, m.line], [4, 3, 4, 4], 60);
  v = nm(cost, v, [1, 1, 1.5, 1.5], 30);          // restarted: a converged search shouldn't move
  m = toM(v);
}
m = { Lr: +m.Lr.toFixed(1), Lf: +m.Lf.toFixed(1), s: +m.s.toFixed(1), line: +m.line.toFixed(1) };
const fsw = []; for (let f = 895; f <= 927; f += 2) fsw.push(f); fsw.push(F0, ...FS); fsw.sort((a, b) => a - b);
const e = evaluate(m, fsw, "normal"), on42 = e.each.find((q) => q.md === 42), none = e.each.find((q) => q.md === 0);
const inBand = (q) => q.rows.filter((r) => r.f >= band[0] - 1e-6 && r.f <= band[1] + 1e-6);
const ok = (q) => { const f = q.rows.filter((r) => swrOf(r.z) <= 1.5).map((r) => r.f); return f.length ? [f[0], f[f.length - 1]] : null; };
const out = Object.assign(m, {
  gain: +on42.g.toFixed(2), fb: +on42.fb.toFixed(1), swrBand: +Math.max(...inBand(on42).map((r) => swrOf(r.z))).toFixed(2), swr15: ok(on42),
  noMast: { gain: +none.g.toFixed(2), fb: +none.fb.toFixed(1), swrBand: +Math.max(...inBand(none).map((r) => swrOf(r.z))).toFixed(2) },
  worstGain: +Math.min(...e.each.map((q) => q.g)).toFixed(2), worstFb: +Math.min(...e.each.map((q) => q.fb)).toFixed(1), worstSwr: +e.w.toFixed(2) });
console.log("std", JSON.stringify(out));
e.each.forEach((q) => console.log(`   mast ${q.md || "none"}: gain ${q.g.toFixed(2)} dBi, F/B ${q.fb.toFixed(1)} dB, worst SWR ${q.swr.toFixed(2)} (band and 4.6 MHz past)`));
const now = fs.readFileSync(src, "utf8");
fs.writeFileSync(src, now.replace(/\/\*PRESETS\*\/[\s\S]*?\/\*END\*\//, "/*PRESETS*/" + JSON.stringify({ std: out }) + "/*END*/"));
console.log("written to src/hb9cv.js");
