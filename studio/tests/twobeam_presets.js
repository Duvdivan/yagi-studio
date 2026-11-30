/* src/twobeam.js's presets, from their tuning vectors: each design at the solver's "fine" quality with the real 42 mm mast, its
   hairpin kept only if it does something (a hairpin past 40 mm is a weak shunt: dropped, and the SWR given without it),
   and how it does with no mast and with other masts. Writes them into src/twobeam.js between its markers.
     MAST=42 MARGIN=4.6 node tests/twobeam_presets.js [T_kind=tuned.json ...]   (MAST is set here; slow: about 15 minutes) */
process.env.MAST = "42";
const fs = require("fs"), path = require("path"), TB = require("./twobeam_tune.js");
// the vectors: the presets already in src/twobeam.js, or a tuner's output files given as arguments (T_kind=file.json ...)
require(path.join(__dirname, "..", "src", "twobeam.js"));
const VEC = JSON.parse(JSON.stringify(globalThis.YS.twobeam.PRESETS));
process.argv.slice(2).forEach((a) => { const [k, f] = a.split("="), [T, kind] = k.split("_"); const r = JSON.parse(fs.readFileSync(f, "utf8")); (VEC[T] = VEC[T] || {})[kind] = { v: r.v }; });
const MARGIN = +(process.env.MARGIN || 0);   // MHz past each end of the band where SWR must still hold, as the presets were tuned (4.6)
const fsw = []; for (let f = 895; f <= 926; f += 0.5) fsw.push(f);
fsw.push(907.025, 914.025, 907.025 - MARGIN, 914.025 + MARGIN); fsw.sort((a, b) => a - b);   // the band's own edges, where SWR climbs fastest
const P = {}, F0 = TB.F0;
for (const T of [180, 150, 120, 90, 75]) for (const kind of ["none", "bis", "bis+yel"]) {
  if (!VEC[T] || !VEC[T][kind]) continue;
  const r = { v: VEC[T][kind].v };
  const e = TB.evalV(r.v, kind, T, { quality: "fine", fs: fsw }), band = fsw.map((f, i) => i).filter((i) => Math.abs(fsw[i] - F0) <= 3.6);
  // the hairpin that suits the band and its margin, as the tuner chose it (MARGIN, 2026-11-30)
  const wide = fsw.map((f, i) => i).filter((i) => Math.abs(fsw[i] - F0) <= 3.6 + MARGIN);
  let pin = TB.bestPin(wide.map((i) => e.rows[i]));
  const usePin = pin[1] < 40 ? pin[1] : 0;
  const swr = e.rows.map((x) => TB.swrOf(usePin ? TB.withPin(x.z, x.f, usePin) : x.z));
  const worst = Math.min(...band.map((i) => Math.min(...e.g[i])));
  const ok = fsw.filter((f, i) => swr[i] <= 1.5);
  const alt = (mast) => { const q = TB.evalV(r.v, kind, T, { quality: "normal", mast }); return +q.worst.toFixed(2); };
  const rs = TB.rods(r.v, kind, T), m = TB.mastOf(rs, T);
  const md = Math.hypot(m.x, m.y), h = T / 2 * Math.PI / 180;
  const mastD = (d) => { const off = globalThis.YS.mastBehind(d) - globalThis.YS.mastBehind(42), k = (md + off) / md; return Object.assign({}, m, { d, x: m.x * k, y: m.y * k }); };
  (P[T] = P[T] || {})[kind] = { v: r.v.map((x) => +x.toFixed(2)), worst: +worst.toFixed(2), pin: usePin ? +usePin.toFixed(2) : 0, swrBand: +Math.max(...band.map((i) => swr[i])).toFixed(2),
    swr15: ok.length ? [ok[0], ok[ok.length - 1]] : null, noMast: alt(null), mast25: alt(mastD(25.4)), mast48: alt(mastD(48.3)) };
  console.log(T, kind.padEnd(8), JSON.stringify(Object.assign({}, P[T][kind], { v: undefined })));
}
// what the app shows comes from the design as the app makes it (twobeam.make rounds rods to 0.1 mm, positions to 0.01, the
// hairpin and the mast's place to 0.1), so the figures are taken again that way: worst gain, SWR over the band, where it's 1.5
const Y = globalThis.YS; Object.assign(Y.twobeam.PRESETS, P);
for (const T of Object.keys(P)) for (const kind of Object.keys(P[T])) {
  const d = Y.makeDesign(Y.twobeam.make({ angle: +T, version: kind })), rows = Y.sweep(Y.toSolver(d), fsw, { quality: "fine", level: 1 });
  const band = rows.filter((r) => Math.abs(r.f - F0) <= 3.5 + 1e-6), q = P[T][kind];
  q.worst = +Math.min(...band.map((r) => Math.min(r.cuts.h[0], r.cuts.h[+T % 360]) - 2.15)).toFixed(2);
  q.swrBand = +Math.max(...band.map((r) => r.swr)).toFixed(2);
  const ok = rows.filter((r) => r.swr <= 1.5).map((r) => r.f); q.swr15 = ok.length ? [ok[0], ok[ok.length - 1]] : null;
  console.log("app path", T, kind.padEnd(8), q.worst, q.swrBand, JSON.stringify(q.swr15));
}
const src = path.join(__dirname, "..", "src", "twobeam.js"), s = fs.readFileSync(src, "utf8");
const out = s.replace(/\/\*PRESETS\*\/[\s\S]*?\/\*END\*\//, "/*PRESETS*/" + JSON.stringify(P) + "/*END*/");
if (out === s) throw new Error("markers not found"); fs.writeFileSync(src, out);
