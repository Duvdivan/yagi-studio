/*
 * What the Tune tab and the Build check work out (src/tasks.js), against answers that are known: readings made by the model from
 * rods that are out by a known amount, on 910 MHz, 70 cm and 2 m; what the plan promises against the antenna with that change
 * made and solved again by the general solver, with bends and with the coax in it; the trim against a plain scan; and where a
 * valley past the edge of the search is said to be. From a review of the whole program (2026-12-27): before it, the fit on 2 m
 * read 3 mm where the rods were out by 10 and called it firm, and the plan left out filing the directors back when that was the cure.
 *
 *     node tests/tuning.js            (about half a minute)
 */
const path = require("path"), SRC = path.join(__dirname, "..", "src");
for (const f of ["solver", "crooked", "rf", "radio", "guide", "braid", "dipole", "tasks"]) require(path.join(SRC, f + ".js"));
const YS = globalThis.YS, f2 = (v) => (+v).toFixed(2);
let bad = 0;
const ok = (name, pass, detail) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail === undefined ? "" : ": " + detail}`); };
const at = (d, f) => YS.sweep(YS.toSolver(d), [f || d.f0], { quality: "draft" })[0];

/** As the Tune tab fits (app-tune.js): six starts, then once more from the best. */
function fitted(d, readings) {
  const mm = YS.mmFor(d.f0), starts = [[0, 0], [-2, 0], [2, 0], [-3, -3], [-2, 3], [2, -3]].map(([a, b]) => ({ directors: a * mm, driven: b * mm }));
  const run = (weightPower, st) => YS.dispatch("fitReadings", { design: d, readings, cable: null, free: { directors: true, driven: true, reflector: false }, starts: [st], weightPower });
  const best = starts.map((s) => run(3, s)).reduce((a, b) => (b.value < a.value ? b : a)), again = run(3, best.offsets);
  return again.value < best.value ? again : best;
}
const readingsOf = (d, off) => { const fs = Array.from({ length: 20 }, (_, i) => d.f0 * (0.94 + 0.12 * i / 19)); return YS.sweep(YS.toSolver(d, Object.assign({ reflector: 0 }, off)), fs, { quality: "draft" }).map((r) => ({ f: r.f, swr: r.swr })); };

console.log("1. The fit gives back what the rods were out by, on every band");
for (const [key, directors, driven] of [["duvyagi", 3, 0], ["duvyagi8", -2, 2], ["two", -10, 0], ["two", -5, -5], ["two", 0, -8], ["two", 6, 6], ["seventy", -4, -5], ["seventy", 5, 2], ["ghz", 1, -1]]) {
  const d = YS.PRESETS[key](), fit = fitted(d, readingsOf(d, { directors, driven })), room = 0.4 * Math.max(1, YS.mmFor(d.f0));
  ok(`${d.f0} MHz, directors ${directors}, driven ${driven} mm`, Math.abs(fit.offsets.directors - directors) < room && Math.abs(fit.offsets.driven - driven) < room, `reads ${f2(fit.offsets.directors)}, ${f2(fit.offsets.driven)}`);
}

console.log("\n2. The plan offers the cure: directors that are all out by the same can all be put back");
for (const key of ["duvyagi", "duvyagi8"]) for (const directors of [-4, -3, 2, 3, 4]) {
  const d = YS.PRESETS[key](), plan = YS.dispatch("tunePlan", { design: d, offsets: { directors, driven: 0, reflector: 0 }, target: d.f0 }), o = plan.options.find((q) => q.id === "directors"), was = at(d);
  ok(`${key}, directors ${directors > 0 ? "+" : ""}${directors}`, !!o && o.gain > was.gainDbd - 0.06 && o.swr < was.swr + 0.05, o ? `SWR ${f2(o.swr)}, ${f2(o.gain)} dBd, F/B ${o.fb.toFixed(0)}; as designed ${f2(was.gainDbd)} dBd, F/B ${was.fb.toFixed(0)}` : "not offered");
  if (directors >= 2) ok("   and it comes first", plan.options[0].id === "directors", plan.options[0].id);
}

console.log("\n3. What the plan promises is what the general solver gives with the change made");
/** The design with an option's changes in it, as it would be built: the rods still out by what they were. */
function after(d, off, o) {
  const s = YS.toSolver(d), roles = s.elements.map((_, i) => (i === s.feed ? "driven" : i < s.feed ? "reflector" : "directors"));
  const n = JSON.parse(JSON.stringify(d)), list = n.elements.sort((a, b) => a.x - b.x);
  for (const st of o.steps) list.find((e) => e.name === st.rod).L = st.to;
  for (const b of o.bends || []) { const e = list.find((q) => q.name === b.rod); e.bend = Object.assign({}, e.bend, { topF: ((e.bend || {}).topF || 0) + b.add, botF: ((e.bend || {}).botF || 0) + b.add }); }
  for (const a of o.adds || []) { if (a.kind === "hairpin") { n.hairpin = { length: a.length, spacing: a.spacing, d: a.d }; n.coil = 0; } if (a.kind === "cap") n.seriesC = a.pF; }
  list.forEach((e, i) => { e.L += off[roles[i]]; });
  return n;
}
const cases = [["straight", (d) => d], ["D1's tips 8 mm forward", (d) => { d.elements[2].bend = { topF: 8, botF: 8 }; return d; }], ["the driven element 3 mm off center, its coax hanging", (d) => { d.elements[1].bend = { shift: 3 }; d.braid = YS.coax.braidFor(d, { route: "down", end: "body", shield: "lower", ferrites: {} }); return d; }]];
for (const [what, make] of cases) for (const off of [{ directors: 2, driven: 0, reflector: 0 }, { directors: 0, driven: -5, reflector: 0 }]) {
  const d = make(YS.PRESETS.duvyagi());
  const plan = YS.dispatch("tunePlan", { design: d, offsets: off, target: d.f0 });
  let worst = 0, who = "";
  for (const o of plan.options) { const real = at(after(d, off, o)), miss = Math.abs(real.swr - o.swr); if (miss > worst) { worst = miss; who = `${o.id}: promises ${f2(o.swr)}, gives ${f2(real.swr)}`; } }
  ok(`${what}, directors ${off.directors}, driven ${off.driven}: ${plan.options.length} options`, plan.options.length > 0 && worst < 0.06, who || "to the last digit");
}

console.log("\n4. The Build check trims for the lowest SWR, as a person at a VNA does");
for (const key of ["duvyagi", "duvyagi8", "gcarc", "eu868", "two", "seventy"]) {
  const d = YS.PRESETS[key](), s = YS.toSolver(d), mm = YS.mmFor(d.f0), L0 = s.elements[s.feed].L, bare = { coil: 0, hairpin: null, seriesC: 0, seriesStub: null };
  const cut = (dL, o) => YS.sweep(Object.assign({}, s, o, { elements: s.elements.map((e, i) => (i === s.feed ? Object.assign({}, e, { L: L0 + dL }) : e)) }), [d.f0], { quality: "draft" })[0];
  const t = YS.bestTrim((dL) => cut(dL, bare).z, YS.matchOf(s), d.f0, s.z0, -10 * mm, 12 * mm);
  let low = Infinity; for (let x = -10; x <= 12.001; x += 0.1) low = Math.min(low, cut(x * mm).swr);
  ok(`${key}: ${f2(t.dL)} mm`, cut(t.dL).swr < low + 0.003, `SWR ${cut(t.dL).swr.toFixed(3)}, the best a scan finds ${low.toFixed(3)}`);
}
{
  const d = YS.PRESETS.duvyagi(), tol = { rod: 0, pos: 0, trim: false, count: 4, seed: 3 };
  d.elements[1].bend = { topF: 8, botF: 8 };
  const none = YS.dispatch("monteCarlo", { solver: YS.toSolver(d), tol }), tiny = YS.dispatch("monteCarlo", { solver: YS.toSolver(d), tol: Object.assign({}, tol, { bend: 1e-5 }) });
  ok("a bend tolerance adds to the bends a design has", Math.abs(none[0].swr - tiny[0].swr) < 0.01 && none[0].swr > 1.3, `SWR ${f2(none[0].swr)} without one, ${f2(tiny[0].swr)} with a tiny one`);
  const some = Object.assign({}, tol, { rod: 0.3, pos: 0.3, count: 6 }), solver = YS.toSolver(YS.PRESETS.duvyagi()), go = (first, count) => YS.dispatch("monteCarlo", { solver, tol: Object.assign({}, some, { first, count }) }).map((q) => q.swr);
  const all = go(0, 6), parts = [...go(0, 2), ...go(2, 1), ...go(3, 3)];
  ok("the random builds are the same however they're shared out", all.every((v, i) => v === parts[i]) && new Set(all).size === 6, all.map(f2).join(", "));
  const far = YS.PRESETS.ism915(), v = YS.dispatch("monteCarlo", { solver: YS.toSolver(far), tol }), fs = Array.from({ length: 241 }, (_, i) => 900 + i * 0.5), rows = YS.sweep(YS.toSolver(far), fs, { quality: "draft" }), low = rows.reduce((a, b) => (b.swr < a.swr ? b : a));
  ok("a valley past the window's edge is said to be where it is", Math.abs(v[0].valley - low.f) < 2, `${f2(v[0].valley)} MHz; it's at ${low.f}`);
}

console.log("\n5. A design whose feed takes no power is the worst there is to the optimizer, not the best");
{
  for (const f of ["engine"]) require(path.join(SRC, f + ".js"));
  const d = YS.startingDesign(2441.75, 6, 3, "aluminium"), goals = { band: [2430, 2453], fbMin: 15, swrMax: 1.5, minGap: 6, margin: 0, changeLengths: true, changeSpacing: true, range: "wide" }, ctx = YS.makeContext(d, goals);
  YS.dispatch("setContext", ctx);
  const r = YS.rng(5), many = Array.from({ length: 1500 }, () => ctx.vars.map((v) => v.lo + r() * (v.hi - v.lo))), res = YS.dispatch("evalVectors", { vectors: many });
  const dead = res.filter((q) => q.limitSwr >= 999), alive = Math.min(...res.filter((q) => q.limitSwr < 999).map((q) => q.cost));
  ok("1500 thick rods close together on 2.4 GHz: every one scored with a number", res.every((q) => isFinite(q.cost)) && dead.every((q) => q.cost > alive), `${dead.length} of them take no power, and none of those scores best`);
  const wide = YS.bandFreqs([420, 450], 435), usual = YS.bandFreqs([903.525, 917.525], 910.525);
  ok("a wide band is judged closely enough that no hump hides", wide.every((f, i) => !i || f - wide[i - 1] <= 0.0081 * 435), `${wide.length} frequencies; ${usual.length} on 14 MHz at 910`);
}
console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
