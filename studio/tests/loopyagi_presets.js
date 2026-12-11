/*
 * src/loopyagi.js's presets: each count's loops tuned in the general solver as the app solves it (YS.toSolver: closed square loops
 * with round corners, the fed one with its 3 mm gap), for the worst of four masts behind the reflector where the mount holds them
 * (none, 25.4, 42, 48.3 mm steel), then its figures written into src/loopyagi.js between its markers.
 *
 *     node tests/loopyagi_presets.js [2 3 4 ...] [--keep]    (minutes to an hour or two a count; run counts side by side)
 *
 * Goals, in order: SWR 1.4 or better from 4.6 MHz below the band to 4.6 MHz above it (the Moxon's and the corner's), then gain at
 * the radio plus W_FB times F/B there (counted to 25 dB), as the Moxon's and the corner's. Tuned: every loop's side, and the
 * spacings, the reflector to the last loop held at loopyagi.js BOOM for the count (two loops: their spacing is free, 25 to 80 mm).
 * No two loops closer than GAP_MIN. Starts from the preset already there, or a plain guess. --keep: only the figures.
 */
const fs = require("fs"), path = require("path");
for (const f of ["solver", "crooked", "rf", "loopyagi"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, LY = YS.loopyagi;
const F0 = LY.F_REF, SWR_MAX = 1.4, FB_CAP = 25, W_FB = 0.2, MARGIN = 4.6;
const GAP_MIN = 25;              // mm between loops, at the least: room for each one's screw and the boom's holes
const MASTS = [0, 25.4, 42, 48.3];
const args = process.argv.slice(2), counts = args.map(Number).filter((n) => LY.COUNTS.includes(n)), keep = args.includes("--keep");
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };
const band = [F0 * 0.992, F0 * 1.008], FS = [band[0] - MARGIN, band[0], F0, band[1], band[1] + MARGIN];

/** Sides and spacings from the search's vector: the sides, then all spacings but the last, which makes up the boom. */
function unpack(n, v) {
  const sides = v.slice(0, n);
  if (n === 2) return { sides, sp: [v[2]] };
  const sp = v.slice(n, 2 * n - 2);
  sp.push(LY.BOOM[n] - sp.reduce((a, b) => a + b, 0));
  return { sides, sp };
}
function designOf(n, m, md) {
  LY.PRESETS[n] = { sides: m.sides, sp: m.sp };
  return YS.makeDesign(LY.make({ n, f0: F0, mastD: md }));
}
function evaluate(n, m, freqs, quality) {
  let worst = Infinity, w = 0;
  const each = [];
  for (const md of MASTS) {
    const rows = YS.sweep(YS.toSolver(designOf(n, m, md)), freqs || FS, { quality: quality || "draft", level: 1 });
    const inMargin = rows.filter((r) => r.f >= FS[0] - 1e-6 && r.f <= FS[4] + 1e-6);
    const ws = Math.max(...inMargin.map((r) => swrOf(r.z))), r = rows.find((q) => Math.abs(q.f - F0) < 1e-6);
    w = Math.max(w, ws);
    each.push({ md, swr: ws, g: r.gainDbi, fb: r.fb, rows });
    worst = Math.min(worst, r.gainDbi + W_FB * Math.min(r.fb, FB_CAP));
  }
  return { worst, w, each };
}
function cost(n, v) {
  const m = unpack(n, v);
  let pen = 0;
  for (const s of m.sp) if (s < GAP_MIN) pen += (GAP_MIN - s);
  if (n === 2 && m.sp[0] > 80) pen += m.sp[0] - 80;
  if (pen > 0) return 10 + pen;
  const e = evaluate(n, m);
  return -e.worst + 20 * Math.max(0, e.w - SWR_MAX);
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
/** A plain first guess: the reflector's loop about 1.1 wavelengths round, the fed loop 1.04, directors a little smaller each. */
function guess(n) {
  const sides = [93, 87].concat(Array.from({ length: n - 2 }, (_, i) => 85.5 - 1.2 * i)).slice(0, n);
  if (n === 2) return { sides, sp: [45] };
  const rest = (LY.BOOM[n] - 48) / (n - 2);
  return { sides, sp: [48].concat(Array.from({ length: n - 2 }, () => rest)) };
}

const src = path.join(__dirname, "..", "src", "loopyagi.js");
const out = {};
for (const n of counts.length ? counts : LY.COUNTS) {
  const was = LY.PRESETS[n];
  let m = was ? { sides: was.sides.slice(), sp: was.sp.slice() } : guess(n);
  if (!keep) {
    const t0 = Date.now();
    const v0 = m.sides.concat(n === 2 ? m.sp : m.sp.slice(0, -1));
    const step = v0.map((_, i) => (i < n ? 2 : 8));
    let v = nm((x) => cost(n, x), v0, step, 30 * v0.length);
    v = nm((x) => cost(n, x), v, step.map((s) => s / 3), 15 * v0.length);     // restarted: a converged search shouldn't move
    m = unpack(n, v);
    console.log(`${n} loops: searched in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  }
  m = { sides: m.sides.map((s) => +s.toFixed(2)), sp: m.sp.map((s) => +s.toFixed(2)) };
  // the figures, at "normal", from the design as the app makes it (its loops rounded to 0.1 mm)
  const fsw = []; for (let f = 895; f <= 927; f += 2) fsw.push(f); fsw.push(F0, ...FS); fsw.sort((a, b) => a - b);
  const e = evaluate(n, m, fsw, "normal"), on42 = e.each.find((q) => q.md === 42), none = e.each.find((q) => q.md === 0);
  const inBand = (q) => q.rows.filter((r) => r.f >= band[0] - 1e-6 && r.f <= band[1] + 1e-6);
  const ok = (q) => { const f = q.rows.filter((r) => swrOf(r.z) <= 1.5).map((r) => r.f); return f.length ? [f[0], f[f.length - 1]] : null; };
  out[n] = Object.assign(m, {
    gain: +on42.g.toFixed(2), fb: +on42.fb.toFixed(1), swrBand: +Math.max(...inBand(on42).map((r) => swrOf(r.z))).toFixed(2), swr15: ok(on42),
    noMast: { gain: +none.g.toFixed(2), fb: +none.fb.toFixed(1), swrBand: +Math.max(...inBand(none).map((r) => swrOf(r.z))).toFixed(2) },
    worstGain: +Math.min(...e.each.map((q) => q.g)).toFixed(2), worstSwr: +e.w.toFixed(2) });
  console.log(n, JSON.stringify(out[n]));
  e.each.forEach((q) => console.log(`   mast ${q.md || "none"}: gain ${q.g.toFixed(2)} dBi, F/B ${q.fb.toFixed(1)} dB, worst SWR ${q.swr.toFixed(2)} (band and 4.6 MHz past)`));
}
// read the file again and change only this run's counts, so runs side by side don't undo each other
const now = fs.readFileSync(src, "utf8"), saved = JSON.parse(now.match(/\/\*PRESETS\*\/([\s\S]*?)\/\*END\*\//)[1]);
Object.assign(saved, out);
const ordered = {}; for (const k of LY.COUNTS) if (saved[k]) ordered[k] = saved[k];
fs.writeFileSync(src, now.replace(/\/\*PRESETS\*\/[\s\S]*?\/\*END\*\//, "/*PRESETS*/" + JSON.stringify(ordered) + "/*END*/"));
console.log("written to src/loopyagi.js");
