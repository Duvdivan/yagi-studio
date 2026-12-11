/*
 * src/biquad.js's presets: each reflector size and feed's diamond side and distance from the reflector, tuned in the general
 * solver as the app solves it (YS.toSolver: both diamonds fed alike, every reflector rod, the 3 mm feed gap), for the worst of
 * four masts behind the reflector where the mount holds them (none, 25.4, 42, 48.3 mm steel), then written into src/biquad.js.
 *
 *     node tests/biquad_presets.js [big-flat|big-upright|small-flat|small-upright ...] [--keep]    (minutes each)
 *
 * Goals, in order, as the corner reflector's: SWR 1.4 or better from 4.6 MHz below the band to 4.6 MHz above it, then gain at
 * the radio and F/B there (counted to 25 dB), with a small reward for a lower worst SWR (W_SWR) so the spacing settles where the
 * match is best rather than anywhere it passes. The rods, the wire and the feed's shape are set (biquad.js SIZES, FEEDS). --keep:
 * only the figures.
 */
const fs = require("fs"), path = require("path");
for (const f of ["solver", "crooked", "rf", "biquad"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, BQ = YS.biquad;
const F0 = BQ.F_REF, SWR_MAX = 1.4, FB_CAP = 25, W_FB = 0.2, W_SWR = 0.3, MARGIN = 4.6;
const MASTS = [0, 25.4, 42, 48.3];
const KEYS = []; for (const s of Object.keys(BQ.SIZES)) for (const f of Object.keys(BQ.FEEDS)) KEYS.push(s + "-" + f);
const args = process.argv.slice(2), keys = args.filter((a) => KEYS.includes(a)), keep = args.includes("--keep");
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };
const band = [F0 * 0.992, F0 * 1.008], FS = [band[0] - MARGIN, band[0], F0, band[1], band[1] + MARGIN];

function designOf(key, m, md) {
  const [size, feed] = key.split("-");
  BQ.PRESETS[key] = { side: m.side, S: m.S };
  return YS.makeDesign(BQ.make({ size, feed, f0: F0, mastD: md }));
}
function evaluate(key, m, freqs, quality) {
  let worst = Infinity, w = 0;
  const each = [];
  for (const md of MASTS) {
    const rows = YS.sweep(YS.toSolver(designOf(key, m, md)), freqs || FS, { quality: quality || "draft", level: 1 });
    const inMargin = rows.filter((r) => r.f >= FS[0] - 1e-6 && r.f <= FS[4] + 1e-6);
    const ws = Math.max(...inMargin.map((r) => swrOf(r.z))), r = rows.find((q) => Math.abs(q.f - F0) < 1e-6);
    w = Math.max(w, ws);
    each.push({ md, swr: ws, g: r.gainDbi, fb: r.fb, rows });
    worst = Math.min(worst, r.gainDbi + W_FB * Math.min(r.fb, FB_CAP));
  }
  return { worst, w, each };
}
function cost(key, v) {
  const e = evaluate(key, { side: v[0], S: v[1] });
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
  }
  const o = V.map((_, i) => i).sort((a, b) => V[a] - V[b]);
  return P[o[0]];
}

const src = path.join(__dirname, "..", "src", "biquad.js");
const out = {};
for (const key of keys.length ? keys : KEYS) {
  const was = BQ.PRESETS[key];
  let m = { side: was.side, S: was.S };
  if (!keep) {
    let v = nm((x) => cost(key, x), [m.side, m.S], [2, 5], 35);
    v = nm((x) => cost(key, x), v, [0.5, 1.5], 20);          // restarted: a converged search shouldn't move
    m = { side: v[0], S: v[1] };
  }
  m = { side: +m.side.toFixed(1), S: +m.S.toFixed(1) };
  // the figures, at "normal", from the design as the app makes it (rounded to 0.1 mm, as make() rounds them)
  const fsw = []; for (let f = 895; f <= 927; f += 2) fsw.push(f); fsw.push(F0, ...FS); fsw.sort((a, b) => a - b);
  const e = evaluate(key, m, fsw, "normal"), on42 = e.each.find((q) => q.md === 42), none = e.each.find((q) => q.md === 0);
  const inBand = (q) => q.rows.filter((r) => r.f >= band[0] - 1e-6 && r.f <= band[1] + 1e-6);
  const ok = (q) => { const f = q.rows.filter((r) => swrOf(r.z) <= 1.5).map((r) => r.f); return f.length ? [f[0], f[f.length - 1]] : null; };
  out[key] = Object.assign(m, {
    gain: +on42.g.toFixed(2), fb: +on42.fb.toFixed(1), swrBand: +Math.max(...inBand(on42).map((r) => swrOf(r.z))).toFixed(2), swr15: ok(on42),
    noMast: { gain: +none.g.toFixed(2), fb: +none.fb.toFixed(1), swrBand: +Math.max(...inBand(none).map((r) => swrOf(r.z))).toFixed(2) },
    worstGain: +Math.min(...e.each.map((q) => q.g)).toFixed(2), worstSwr: +e.w.toFixed(2) });
  console.log(key, JSON.stringify(out[key]));
  e.each.forEach((q) => console.log(`   mast ${q.md || "none"}: gain ${q.g.toFixed(2)} dBi, F/B ${q.fb.toFixed(1)} dB, worst SWR ${q.swr.toFixed(2)} (band and 4.6 MHz past)`));
}
// read the file again and change only this run's sizes, so two runs side by side don't undo each other
const now = fs.readFileSync(src, "utf8"), saved = JSON.parse(now.match(/\/\*PRESETS\*\/([\s\S]*?)\/\*END\*\//)[1]);
Object.assign(saved, out);
const ordered = {}; for (const k of KEYS) if (saved[k]) ordered[k] = saved[k];
fs.writeFileSync(src, now.replace(/\/\*PRESETS\*\/[\s\S]*?\/\*END\*\//, "/*PRESETS*/" + JSON.stringify(ordered) + "/*END*/"));
console.log("written to src/biquad.js");
