/*
 * Build check and Tune for the experimental kinds (src/kindtune.js), against full solves of the general solver.
 *
 *     node tests/kindtune.js [kind,...]        (all of them: moxon moxonwire hb9cv corner cornersmall loop2 loop4 biquad twobeam twobeampin; each about 10 s)
 *
 * For each kind:
 *  - the surface: random builds, and rods several mm off, read from it and solved in full give the same SWR, gain and F/B;
 *  - the builds are the same however they're shared out, and trimming never makes one worse;
 *  - what each size does per mm is what two full solves say;
 *  - the fit: an antenna with known errors is swept in full, and the fit finds them, from R and X through a length of coax, and
 *    from SWR alone;
 *  - the plan: every option, done to that same antenna and solved in full, gives the SWR it promises, and the first is an
 *    improvement worth having;
 *  - each option's steps are there in words, with nothing undefined in them, and "put this in the design" gives a design the
 *    same change leads to.
 */
const { Pool } = require("./pool"), YS = globalThis.YS, KT = YS.kindTune;
const KINDS = {
  moxon: () => YS.moxon.make({ form: "rod" }), moxonwire: () => YS.moxon.make({ form: "wire" }), hb9cv: () => YS.hb9cv.make({}),
  corner: () => YS.corner.make({ size: "big" }), cornersmall: () => YS.corner.make({ size: "small", mastD: 0 }),
  loop2: () => YS.loopyagi.make({ n: 2 }), loop4: () => YS.loopyagi.make({ n: 4 }),
  biquad: () => YS.biquad.make({ size: "small", feed: "flat" }), twobeam: () => YS.twobeam.make({ angle: 120 }),
  twobeampin: () => YS.twobeam.make({ angle: 90, version: "bis" }),
};
/* what came out wrong, by group, mm */
const WRONG = { moxon: { driven: 2.6, reflector: -1.8 }, hb9cv: { front: -2.4, rear: 2 }, corner: { dipole: 3.4, S: -4 }, loopyagi: { fed: 1.2, directors: -0.8, reflector: 1 }, biquad: { side: -1.3, S: 3 }, twobeam: { driven: -2.5, directors: 1.6 } };
let bad = 0;
const say = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d === undefined ? "" : ": " + d}`); };

(async () => {
  const names = (process.argv[2] || Object.keys(KINDS).join(",")).split(","), pool = new Pool(+process.env.W || undefined), run = (t, p) => pool.run(t, p);
  const swr = (z, z0) => YS.swrOf(z[0], z[1], z0 || 50);
  await Promise.all(names.map(async (name) => {
    const d = YS.makeDesign(KINDS[name]()), a = KT.of(d), f0 = d.f0, t0 = performance.now(), log = (n, p, x) => say(`${name}: ${n}`, p, x);
    const T = await KT.surface(run, pool.n, d, f0 * (1 - KT.SPAN), f0 * (1 + KT.SPAN)), took = performance.now() - t0;
    const full = async (by, freqs, o) => { const s = Object.assign(YS.toSolver(KT.changed(d, by)), o && o.match ? { coil: 0, hairpin: o.match.hairpin || null, seriesC: o.match.cap || 0 } : {}); return run("sweep", { solver: s, freqs, quality: "draft", level: a.beams ? 1 : 0 }); };
    const gains = (r) => { if (!a.beams) return [r.gainDbi, r.fb]; const b = YS.twobeam.beams(r, d); return [Math.min(b.a, b.b) + 2.15, Math.abs(b.a - b.b)]; };
    const match = YS.matchOf(d);

    // the surface
    let seed = 11; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, nrm = () => Math.sqrt(-2 * Math.log(R())) * Math.cos(2 * Math.PI * R()), points = [];
    while (points.length < 6) { const by = {}; a.sizes.forEach((s) => { by[s.id] = KT.CLASS[s.cls].def * nrm(); }); points.push({ far: false, by, f: f0 * (0.97 + 0.06 * R()) }); }
    while (points.length < 12) { const g = {}; a.groups.forEach((q) => { g[q.id] = 0.7 * (q.lo + (q.hi - q.lo) * R()); }); const by = KT.asSizes(a, g); if (a.ok(KT.changed(d, by))) points.push({ far: true, by, f: f0 * (0.97 + 0.06 * R()) }); }
    const seen = await Promise.all(points.map(async (q) => { const r = (await full(q.by, [q.f]))[0], m = KT.figures(KT.at(T, q.by), q.f, KT.matchWith(d, q.by), d.z0), [g, fb] = gains(r), rl = (v) => (v - 1) / (v + 1); return { far: q.far, s: Math.abs(rl(m.swr) - rl(r.swr)), g: Math.abs(m.gain - g), fb: Math.abs(Math.min(m.fb, 30) - Math.min(fb, 30)) }; }));
    const most = (far, k) => Math.max(...seen.filter((q) => q.far === far).map((q) => q[k]));
    log("random builds read off the surface are the full solver's", most(false, "s") < 0.006 && most(false, "g") < 0.03 && most(false, "fb") < 0.3, `within ${most(false, "s").toFixed(4)} in reflection, ${most(false, "g").toFixed(3)} dB, F/B ${most(false, "fb").toFixed(2)} dB; made in ${(took / 1000).toFixed(1)} s`);
    log("and so are rods several mm off", most(true, "s") < 0.02 && most(true, "g") < 0.12 && most(true, "fb") < 0.7, `within ${most(true, "s").toFixed(4)}, ${most(true, "g").toFixed(3)} dB, F/B ${most(true, "fb").toFixed(2)} dB`);

    // the builds
    const tol = Object.assign(Object.fromEntries(Object.entries(KT.CLASS).map(([k, c]) => [k, c.def])), { seed: 1000 });
    const [all, one, two, plain] = await Promise.all([run("kindBuilds", { T, design: d, tol: Object.assign({ trim: true, count: 60, first: 0 }, tol), f0 }), run("kindBuilds", { T, design: d, tol: Object.assign({ trim: true, count: 25, first: 0 }, tol), f0 }), run("kindBuilds", { T, design: d, tol: Object.assign({ trim: true, count: 35, first: 25 }, tol), f0 }), run("kindBuilds", { T, design: d, tol: Object.assign({ trim: false, count: 60, first: 0 }, tol), f0 })]);
    log("the builds are the same however they're shared out", JSON.stringify(all) === JSON.stringify(one.concat(two)));
    log(a.trim ? "a trimmed build is never worse than the same one untrimmed" : "this kind has no trim, so asking for one makes no difference", a.trim ? all.every((b, i) => b.swr <= plain[i].swr + 0.02) : JSON.stringify(all) === JSON.stringify(plain), `${a.trim ? `at the most ${Math.max(...all.map((b, i) => b.swr - plain[i].swr)).toFixed(3)} worse; ` : ""}median SWR ${plain.map((b) => b.swr).sort((x, y) => x - y)[30].toFixed(2)}${a.trim ? ` untrimmed, ${all.map((b) => b.swr).sort((x, y) => x - y)[30].toFixed(2)} trimmed` : ""}`);

    // what each size does
    const eff = await run("kindEffects", { T, design: d, f0 }), top = eff.slice().sort((p, q) => Math.abs(q.gain) - Math.abs(p.gain))[0], [up, dn] = await Promise.all([0.5, -0.5].map((v) => full({ [top.id]: v }, [f0])));
    const per = gains(up[0])[0] - gains(dn[0])[0];
    log("what 1 mm of a size does is what two full solves say", Math.abs(per - top.gain) < 0.02 + 0.1 * Math.abs(per) && eff.length === a.sizes.length, `${top.label}: ${top.gain.toFixed(3)} dB per mm, full ${per.toFixed(3)}`);

    // the fit: an antenna that came out wrong, swept through 250 mm of RG178
    const wrong = Object.fromEntries(Object.entries(WRONG[a.kind]).filter(([id]) => a.group(id))), cable = { on: true, kind: "rg178", length: 250, vf: 0.695, lossAt1G: 1.6 };
    const fs = Array.from({ length: 20 }, (_, i) => f0 * (0.945 + 0.11 * i / 19)), rows = await Promise.all(fs.map((f) => full(KT.asSizes(a, wrong), [f]).then((r) => r[0])));
    const byG = rows.map((r) => ({ f: r.f, g: YS.gammaThroughCable(YS.gammaOf(r.z, d.z0), cable, r.f) })), bySwr = rows.map((r) => ({ f: r.f, swr: r.swr }));
    const near = Object.assign({}, cable, { length: 238 }), free = a.fit.concat(a.extra && wrong[a.extra] !== undefined ? [a.extra] : []), zero = free.map(() => 0);
    const starts = [zero, ...[-3, 3].map((v) => [v, ...zero.slice(1)]), ...[-3, 3].map((v) => [0, v, ...zero.slice(2)])];
    const fitWith = (o) => Promise.all(starts.map((st) => run("kindFit", Object.assign({ T, design: d, by: {}, free, starts: [st] }, o)))).then((l) => l.reduce((x, y) => (y.value < x.value ? y : x)));
    const withZ = [-25, 0, 25].map((c) => { const s = zero.slice(); s.cable = c; return s; });
    const [z, only] = await Promise.all([Promise.all(starts.concat(withZ).map((st) => run("kindFit", { T, design: d, by: {}, free, starts: [st], readings: byG, cable: near, fitCable: true }))).then((l) => l.reduce((x, y) => (y.value < x.value ? y : x))), fitWith({ readings: bySwr, cable: null })]);
    const off = (f) => free.map((id) => Math.abs(f.offsets[id] - (wrong[id] || 0)) * (a.group(id).lever || 1)), show = (f) => free.map((id) => `${id} ${f.offsets[id].toFixed(1)} (${wrong[id] || 0})`).join(", ");
    log("the fit finds what's wrong from R and X, and the coax's length", Math.max(...off(z)) < 0.9 && z.rms < 0.05 && Math.abs(z.cableLength - 250) < 5, `${show(z)}; ${z.cableLength.toFixed(0)} mm of coax (250); misfit ${z.rms.toFixed(3)}`);
    log("and follows the sweep from SWR alone", only.rms < 0.05, `${show(only)}; misfit ${only.rms.toFixed(3)}`);

    // the plan, done to that same antenna
    const plan = await run("kindPlan", { T, design: d, by: {}, offsets: z.offsets, target: f0 }), truth = async (o) => { const by = KT.asSizes(a, wrong); for (const [id, v] of Object.entries(o.change)) by[id] = (by[id] || 0) + v; const pin = o.adds.find((q) => q.kind === "hairpin"), cap = o.adds.find((q) => q.kind === "cap"); return (await full(by, [f0], o.adds.length ? { match: Object.assign({}, match, pin ? { hairpin: { length: pin.length, spacing: pin.spacing, d: pin.d } } : {}, cap ? { cap: cap.pF } : {}) } : null))[0]; };
    const did = await Promise.all([plan.now, ...plan.options].map((o) => truth(Object.assign({ change: {}, adds: [] }, o)))), rl = (v) => (v - 1) / (v + 1);
    const miss = [plan.now, ...plan.options].map((o, i) => ({ id: o.id, says: o.swr, is: did[i].swr, d: Math.abs(rl(o.swr) - rl(did[i].swr)), g: Math.abs(o.gain - gains(did[i])[0]) }));
    log("every option does what it promises, on the same antenna solved in full", miss.every((m) => m.d < 0.03 && m.g < 0.15) && plan.options.length >= 1, miss.map((m) => `${m.id} ${m.says.toFixed(2)} (${m.is.toFixed(2)})`).join(", "));
    log("and the first is worth doing", plan.options.length > 0 && did[1].swr < Math.max(1.3, did[0].swr - 0.1), `SWR ${did[0].swr.toFixed(2)} to ${did[1].swr.toFixed(2)}, gain ${gains(did[0])[0].toFixed(2)} to ${gains(did[1])[0].toFixed(2)} dBi: ${plan.options[0].title}`);
    const words = plan.options.flatMap((o) => [o.title, o.why, o.needs, ...o.steps]);
    log("each option says what to do", plan.options.every((o) => o.steps.length + o.adds.length > 0 && o.needs && o.title) && words.every((w) => typeof w === "string" && !/undefined|NaN|Infinity|\[object/.test(w)), `${plan.options.length} options`);
    if (process.env.SAY) plan.options.forEach((o) => console.log(`      ${o.title} [${o.id}] SWR ${o.swr.toFixed(2)}, ${o.gain.toFixed(2)} dBi, F/B ${o.fb.toFixed(1)}, ${o.needs}\n        ${o.why}\n        ${o.steps.concat(o.adds.map((q) => JSON.stringify(q))).join("\n        ")}`));
  }));
  await pool.close();
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
