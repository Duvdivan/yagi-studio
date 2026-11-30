/*
 * The tuner behind src/twobeam.js's presets: two-beam Yagis in Yagi Studio's thick-rod solver (solver.js and crooked.js take
 * rods at any x, y). The goal: the worst gain toward 0 and T degrees over 910.525 +- 3.5 MHz, SWR <= 1.5 through the best
 * hairpin (penalised beyond), rods >= 15 mm apart, by Nelder-Mead. With MAST=42 the mast is in the model where the boom's
 * mast clamp holds it (how the presets were tuned, 2026-11-29). The first starts were nec2++ results (PLAN.md).
 *     MAST=42 node tests/twobeam_tune.js tune T kind start.json out.json [quality]   -> tunes from a vector
 *     MAST=42 node tests/twobeam_tune.js preset T kind out.json [quality]            -> tunes again from the preset in src/twobeam.js
 *     MAST=42 node tests/twobeam_tune.js check T kind v.json                         -> the figures for one vector
 * With MARGIN=4.6 the SWR limit holds 4.6 MHz past each end of the band too, and it raises the gain at the radio (2026-11-30).
 * A vector: [A1/B1, A2/B2, A3/B3 lengths, spacing scale, driven length, (centre distance, length), (yellow distance, length)], mm.
 * Then tests/twobeam_presets.js writes the figures the app shows into src/twobeam.js.
 */
const path = require("path"), fs = require("fs");
const SRC = path.join(__dirname, "..", "src");
for (const f of ["solver", "crooked", "rf"]) require(path.join(SRC, f + ".js"));
const YS = globalThis.YS;
const ARM = [66.3, 129.2, 214.0];                  // Bridge 7's director spacing, scaled by v[3]
const AL = 3.0, BRASS = 3.175, F0 = 910.525, FS = [907.025, 910.525, 914.025];
const PIN = { spacing: 8, d: 1 }, PIN_Z0 = 120 * Math.acosh(PIN.spacing / PIN.d), SWR_MAX = 1.5, GAP_MIN = 15;
const KINDS = { none: [], bis: ["bis"], "bis+yel": ["bis", "yel"] };

function rods(v, kind, T) {
  const out = [], b = T * Math.PI / 180;
  ARM.forEach((u, i) => {
    out.push({ x: u * v[3], y: 0, L: v[i], d: AL, role: "A" + (i + 1) });
    out.push({ x: u * v[3] * Math.cos(b), y: u * v[3] * Math.sin(b), L: v[i], d: AL, role: "B" + (i + 1) });
  });
  out.push({ x: 0, y: 0, L: v[4], d: BRASS, role: "driven", material: "brass" });
  const h = T / 2 * Math.PI / 180; let k = 5;
  for (const part of KINDS[kind]) {
    const s = part === "bis" ? -1 : 1, dist = v[k], L = v[k + 1]; k += 2;
    out.push({ x: s * dist * Math.cos(h), y: s * dist * Math.sin(h), L, d: AL, role: part });
  }
  return out;
}
function design(rs, mast) {
  const e = rs.map((r) => ({ x: r.x, y: r.y, L: r.L, d: r.d, material: r.material || "aluminium" }));
  const d = { f0: F0, feed: rs.findIndex((r) => r.role === "driven"), gap: 3, z0: 50, material: "aluminium", elements: e };   // flat ends at the solver's default, as the app has them
  if (mast) d.extra = [mast];
  return d;
}
function mingap(rs) {
  let m = 1e9;
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) m = Math.min(m, Math.hypot(rs[i].x - rs[j].x, rs[i].y - rs[j].y));
  return m;
}
const swrOf = (z) => { const re = z[0], im = z[1], nr = (re - 50) ** 2 + im * im, dr = (re + 50) ** 2 + im * im, g = Math.sqrt(nr / dr); return (1 + g) / (1 - g); };
function withPin(z, f, l) {
  const xs = PIN_Z0 * Math.tan(2 * Math.PI * f * l / 299792.458);
  const den = z[0] * z[0] + z[1] * z[1], yr = z[0] / den, yi = -z[1] / den - 1 / xs, d2 = yr * yr + yi * yi;
  return [yr / d2, -yi / d2];
}
function bestPin(rows) {                    // the hairpin length (mm) with the lowest worst SWR over the rows
  let best = [1e9, 0];
  for (let l = 2; l <= 60; l += 0.25) { const w = Math.max(...rows.map((r) => swrOf(withPin(r.z, r.f, l)))); if (w < best[0]) best = [w, l]; }
  return best;
}
let QUALITY = "normal";
/* With MAST set (its diameter, mm), the mast is in the model where the boom's mast clamp holds it: mastBehind(d) behind the hub
   boom's first rod (the centre reflector, or the driven element), on the line behind the corner. Steel, its top MAST_TOP above the boom and MAST_LEN long, as a real mast ends at its clamp. */
const ARM_MIN = 25;   // mm: with no centre rod the hub is a dipole's plain arm (parts.js ARM_MIN), so the driven element stands this far ahead of the clamp's reflector place
const MAST_D = +(process.env.MAST || 0), MAST_TOP = 100, MAST_LEN = 1900;   // mm: its top above the boom, its length
let mastOf = () => null;
if (MAST_D) {
  for (const f of ["dipole", "guide", "pole-socket", "mast-clamp", "parts"]) require(path.join(SRC, f + ".js"));
  const off = YS.mastBehind(MAST_D);
  mastOf = (rs, T) => { const h = T / 2 * Math.PI / 180, bis = rs.find((q) => q.role === "bis"), md = (bis ? Math.hypot(bis.x, bis.y) : ARM_MIN) + off;
    return { x: -md * Math.cos(h), y: -md * Math.sin(h), L: MAST_LEN, d: MAST_D, material: "steel", crook: { shift: MAST_TOP - MAST_LEN / 2 } }; };
}
function evalV(v, kind, T, opts = {}) {
  const rs = rods(v, kind, T);
  const rows = YS.sweep(design(rs, opts.mast === undefined ? mastOf(rs, T) : opts.mast), opts.fs || FS, { quality: opts.quality || QUALITY, level: 1 });
  const g = rows.map((r) => [r.cuts.h[0] - 2.15, r.cuts.h[Math.round(T) % 360] - 2.15]);
  return { rs, rows, g, worst: Math.min(...g.flat()), pin: bestPin(rows) };
}
const SPACING_MAX = +(process.env.SPACING_MAX || 9);   // the arms' spacing scale at most: wider stubs can split the hub on a 256 mm bed (180 degrees: 1.13)
const MARGIN = +(process.env.MARGIN || 0);   // MHz past each end of the band where SWR must still hold (0.5% of the target: 4.6)
const FS_WIDE = [F0 - 3.5 - MARGIN, ...FS, F0 + 3.5 + MARGIN];
const A1_MIN = 70;   // mm: the first director at least this far out, so the arm's fork-and-tongue joint fits between it and the hub
function cost(v, kind, T) {
  if (ARM[0] * v[3] < A1_MIN) return 100 + A1_MIN - ARM[0] * v[3];
  if (v[3] > SPACING_MAX) return 100 + 100 * (v[3] - SPACING_MAX);   // a hub that must stay one piece on the bed (SPACING_MAX)
  if (!(v[3] > 0.6 && v[3] < 1.6) || v.slice(0, 3).some((x) => x < 100 || x > 170) || !(v[4] > 120 && v[4] < 175)) return 1e3;
  for (let k = 5; k < v.length; k += 2) if (v[k] < 15 || v[k] > 220 || v[k + 1] < 100 || v[k + 1] > 200) return 1e3;
  const gp = mingap(rods(v, kind, T)); if (gp < GAP_MIN) return 100 + GAP_MIN - gp;
  if (MARGIN) {
    // as Yagi Studio's search does since 2026-11-30 (src/tasks.js): SWR within the limit through the best hairpin out to MARGIN
    // past each end of the band, so a build a little off still keeps it, and within that the most gain at the radio toward
    // both arms across the band (the gain less what the SWR sends back)
    const r = evalV(v, kind, T, { fs: FS_WIDE }), band = r.rows.map((q, i) => i).filter((i) => Math.abs(FS_WIDE[i] - F0) <= 3.5 + 1e-6);
    const real = Math.min(...band.map((i) => { const s = swrOf(withPin(r.rows[i].z, r.rows[i].f, r.pin[1])), g = (s - 1) / (s + 1); return Math.min(...r.g[i]) + 10 * Math.log10(1 - g * g); }));
    return -real + 3 * Math.max(0, r.pin[0] - SWR_MAX);
  }
  const r = evalV(v, kind, T);
  return -r.worst + 3 * Math.max(0, r.pin[0] - SWR_MAX);
}
function nelder(f, x0, steps, maxEval) {
  const n = x0.length; let simplex = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += steps[i]; simplex.push(x); }
  let vals = simplex.map(f), evals = n + 1;
  while (evals < maxEval) {
    const order = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]); simplex = order.map((i) => simplex[i]); vals = order.map((i) => vals[i]);
    if (Math.abs(vals[n] - vals[0]) < 1e-4 && evals > 4 * n) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += simplex[i][j] / n;
    const pt = (t) => c.map((cj, j) => cj + t * (simplex[n][j] - cj));
    const xr = pt(-1), fr = f(xr); evals++;
    if (fr < vals[0]) { const xe = pt(-2), fe = f(xe); evals++; if (fe < fr) { simplex[n] = xe; vals[n] = fe; } else { simplex[n] = xr; vals[n] = fr; } }
    else if (fr < vals[n - 1]) { simplex[n] = xr; vals[n] = fr; }
    else { const xc = pt(fr < vals[n] ? -0.5 : 0.5), fc = f(xc); evals++;
      if (fc < Math.min(fr, vals[n])) { simplex[n] = xc; vals[n] = fc; }
      else { for (let i = 1; i <= n; i++) { simplex[i] = simplex[i].map((x, j) => simplex[0][j] + 0.5 * (x - simplex[0][j])); vals[i] = f(simplex[i]); evals++; } } }
  }
  const i0 = vals.indexOf(Math.min(...vals)); return { x: simplex[i0], fx: vals[i0], evals };
}
module.exports = { mastOf: (rs, T) => mastOf(rs, T), rods, design, evalV, cost, bestPin, withPin, swrOf, mingap, nelder, KINDS, F0, FS, PIN, setQuality: (q) => { QUALITY = q; } };

if (require.main === module) {
  const [, , cmd, Ts, kind, inp, outp, q] = process.argv;
  const T = +Ts; if (q && cmd !== "preset") QUALITY = q; if (cmd === "preset" && outp) QUALITY = outp;
  let v0;
  if (cmd === "preset") { require(path.join(SRC, "twobeam.js")); v0 = YS.twobeam.PRESETS[T][kind].v.slice(); }
  else v0 = JSON.parse(fs.readFileSync(inp, "utf8"));
  const outFile = cmd === "preset" ? inp : outp;
  if (cmd === "check") { const t = Date.now(), r = evalV(v0, kind, T); console.log(JSON.stringify({ worst: r.worst, g: r.g, z: r.rows.map((x) => x.z), pin: r.pin, ms: Date.now() - t })); }
  if (cmd === "tune" || cmd === "preset") {
    const steps = v0.map((x, i) => (i === 3 ? 0.03 : i % 2 === 0 && i >= 5 ? 6 : 2));
    let best = { x: v0, fx: cost(v0, kind, T) }, rounds = 0;
    for (let k = 0; k < 3; k++) { const r = nelder((v) => cost(v, kind, T), best.x, steps.map((s) => s / (k + 1)), 1200); rounds += r.evals; if (r.fx < best.fx - 1e-4) best = r; else if (k > 0) break; }
    const r = evalV(best.x, kind, T);
    fs.writeFileSync(outFile, JSON.stringify({ T, kind, v: best.x, cost: best.fx, worst: r.worst, pin: r.pin, evals: rounds }));
    console.log(T, kind, "cost", best.fx.toFixed(3), "worst", r.worst.toFixed(2), "pin", r.pin.map((x) => +x.toFixed(2)), "evals", rounds);
  }
}
