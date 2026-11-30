/*
 * The search's idea of "best": node tests/forgiving.js
 *
 * Within the limits it used to spend every bit of room on gain, leaving SWR and F/B on the limit at the band's edges and
 * falling off just past them (the owner's 5-element 915 MHz design, 2026-11-29: polished from 8.13 to 8.56 dBd, with SWR
 * 1.50 and F/B 15.0 at the edges and SWR 4 a few MHz past). Now the limits hold for a margin past each end (0.5% of the
 * target), and within them it raises the gain at the radio with some credit for F/B. Each polish here is solved again at
 * fine accuracy from its rounded lengths, rather than taking the search's word for it. Exits non-zero on a failure.
 */
const path = require("path");
for (const f of ["solver", "crooked", "rf", "radio", "guide", "tasks", "engine"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;

let failed = 0;
const truth = (name, pass, detail) => {
  if (!pass) failed++;
  console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail !== undefined ? ": " + detail : ""}`);
};
const pool = { batchCount: 1, run: async (type, payload) => YS.dispatch(type, payload), broadcast: async (type, payload) => YS.dispatch(type, payload) };

const F0 = 915, BAND = [913, 918.5], M = YS.marginFor(F0);
const mk = (name, rows) => YS.makeDesign({ name, f0: F0, band: BAND.slice(), elements: rows.map(([x, L], i) => ({ type: i ? (i === 1 ? "driven" : "director") : "reflector", x, L, d: i === 1 ? 3.175 : 3, material: i === 1 ? "brass" : "aluminium" })) });
const hand = mk("hand", [[0, 162.2], [39, 155.7], [52.2, 146.1], [122.2, 143], [203, 137]]);
const edge = mk("edge", [[0, 160.9], [19.9, 151.7], [35.9, 147.4], [120.2, 143.1], [203, 140.9]]);
const goals = (boom) => ({ band: BAND.slice(), fbMin: 15, swrMax: 1.5, margin: M, minGap: 16, range: "near", changeLengths: true, changeSpacing: true, seed: 7, favor: "gain", boomMax: boom, limitBoom: true });
const effort = { gens: 160, patience: 40, polish: 250 };

/** The worst figures in the band and across it with its margin, at fine accuracy. */
function check(d) {
  const grid = (lo, hi) => { const f = []; for (let i = 0; i <= 10; i++) f.push(lo + (hi - lo) * i / 10); return f; };
  const S = YS.toSolver(d), band = YS.sweep(S, grid(BAND[0], BAND[1]), { quality: "fine" }), wide = YS.sweep(S, grid(BAND[0] - M, BAND[1] + M), { quality: "fine" });
  return { gain: Math.min(...band.map((r) => r.gainDbd)), swr: Math.max(...wide.map((r) => r.swr)), fb: Math.min(...wide.map((r) => r.fb)), fbBand: Math.min(...band.map((r) => r.fb)) };
}
const line = (a) => `${a.gain.toFixed(2)} dBd, SWR ${a.swr.toFixed(2)} and F/B ${a.fb.toFixed(1)} dB to ${M} MHz past the band, F/B ${a.fbBand.toFixed(1)} in it`;

(async () => {
  truth("the margin is 0.5% of the target", Math.abs(M - 4.6) < 0.05, `${M} MHz`);
  const e0 = check(edge);
  truth("the knife-edge design breaks the limits just past the band", e0.swr > 2, line(e0));

  for (const [name, d] of [["the hand-tuned design", hand], ["the knife-edge design", edge]]) {
    const started = Date.now();
    const res = await YS.optimise(pool, d, goals(203), effort, {});
    const a = check(res.design);
    console.log(`  ${name}, polished in ${((Date.now() - started) / 1000).toFixed(0)} s: ${line(a)}`);
    truth(`${name}: polished, SWR holds past the band`, a.swr <= 1.53, a.swr.toFixed(2));
    truth(`${name}: and F/B`, a.fb >= 14.7, a.fb.toFixed(1));
    truth(`${name}: and the gain stays over 8 dBd`, a.gain >= 8, a.gain.toFixed(2));
    truth(`${name}: the boom stays within 203 mm`, YS.boomLength(res.design) <= 203.05, YS.boomLength(res.design).toFixed(1));
  }
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
