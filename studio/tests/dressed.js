/*
 * The whole antenna's picture (src/hardware.js): the screws, bolts, nuts, hose clamps, coax and ties you add to the printed parts,
 * where they sit once it's put up.
 *
 *     node tests/dressed.js [share/of]
 *
 * It's only a picture, but a wrong one would mislead, so for every kind of antenna and every mount, on the parts' own meshes:
 *  - everything is there: a screw for each hole the notes list, two hose clamps on a mast, the coax;
 *  - nothing goes through the plastic: the coax runs in its tunnel and clear of the mount, each band in its slot, each head on its
 *    face (a screw's own thread cuts 0.15 mm into its hole, which is allowed for);
 *  - each hose clamp's band goes through the mount's slot and round the pole, on every mast the app offers;
 *  - the coax doesn't bend tighter than RG316 may;
 *  - on the node pod, its gland, breather, button and N jack, and the solar panel on its top with its cable, clear of the coax and of the rods.
 */
const path = require("path");
for (const f of ["solver", "crooked", "rf", "dipole", "tasks", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "sleeve-parts", "twobeam", "twobeam-parts", "moxon", "moxon-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts", "biquad", "biquad-parts", "hb9cv", "hb9cv-parts", "maker", "hardware"])
  require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d ? ": " + d : ""}`); };

(async () => {
  const wasm = await (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default();
  wasm.setup();
  const { Manifold } = wasm;
  /* what's drawn, three corners a triangle, as a solid again */
  const solidOf = (pos) => {
    const seen = new Map(), v = [], t = new Uint32Array(pos.length / 3);
    for (let k = 0; k < pos.length; k += 3) { const key = Math.round(pos[k] * 2e3) + "," + Math.round(pos[k + 1] * 2e3) + "," + Math.round(pos[k + 2] * 2e3); let q = seen.get(key); if (q === undefined) { q = v.length / 3; seen.set(key, q); v.push(pos[k], pos[k + 1], pos[k + 2]); } t[k / 3] = q; }
    const m = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: t });
    m.merge();
    return new Manifold(m);
  };
  const tube = (pts, d) => Manifold.union(pts.slice(1).map((b, i) => { const a = pts[i], u = b.map((q, k) => q - a[k]), l = Math.hypot(...u) || 1e-6; return Manifold.cylinder(l, d / 2, d / 2, 12).rotate([0, Math.acos(u[2] / l) * 180 / Math.PI, 0]).rotate([0, 0, Math.atan2(u[1], u[0]) * 180 / Math.PI]).translate(a); }));
  const both = (a, b) => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };
  const box = (pos) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < pos.length; k += 3) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], pos[k + j]); hi[j] = Math.max(hi[j], pos[k + j]); } return [lo, hi]; };
  const BED = { x: 256, y: 256, z: 256, corner: true }, O = { bed: BED, screws: true, nut: "hex", fit: 0.05, label: false, brand: false, lengths: false, gauge: false, notches: false, strict: true };
  const flat = (d) => Object.assign(d, { polarization: "horizontal" }), mast = (d, D) => { d.mast = Object.assign({}, d.mast, { on: true, d: D }); return d; };
  const side = () => { const d = YS.dipole.blank({ f0: 910.525, band: [902, 918], mount: "side", mast: { d: 42, behind: 250 } }); d.hairpin = { length: 14, spacing: 6, d: 1 }; return d; };
  const cases = [];
  for (const m of ["mast", "pole", "grip", "tripod", "none", "pod"]) cases.push([`DuvYagi 10 dBd, ${m}`, YS.PRESETS.duvyagi(), m]);
  for (const [n, pod] of [["a solar panel on top", { top: "mount", hood: "no" }], ["a panel, an N jack and a button", { top: "mount", sma: "n", switch: "yes" }], ["an SMA on top, the pad, a patch", { top: "sma", mount: "pad", front: "patch", back: "pg9" }], ["two breathers, a holder", { battery: "2x18650_holder", back: "vent", top: "n" }], ["a panel, a RAK 1 W, 21700s", { top: "mount", board: "rak1w", battery: "2x21700_trays", switch: "yes" }]]) cases.push([`DuvYagi 10 dBd, pod with ${n}`, YS.PRESETS.duvyagi(), "pod", pod]);
  for (const m of ["mast", "pole", "grip", "tripod"]) cases.push([`DuvYagi 10 dBd lying flat, ${m}`, flat(YS.PRESETS.duvyagi()), m]);
  for (const D of [25, 25.4, 42, 48.3, 60]) cases.push([`DuvYagi 8 dBd on a ${D} mm mast`, mast(YS.PRESETS.duvyagi8(), D), "mast"]);
  for (const k of ["gcarc", "eu868", "seventy", "two", "ghz"]) cases.push([k, YS.PRESETS[k](), "mast"]);
  cases.push(["dipole on an arm", side(), "mast"], ["Moxon, rod", YS.moxon.make({ form: "rod" }), "mast"], ["Moxon, rod, pole", YS.moxon.make({ form: "rod" }), "pole"], ["Moxon, wire", YS.moxon.make({ form: "wire" }), "mast"], ["corner, big", YS.corner.make({ size: "big" }), "mast"], ["corner, small", YS.corner.make({ size: "small" }), "mast"],
    ["loop Yagi of 4", YS.loopyagi.make({ n: 4 }), "mast"], ["biquad, flat", YS.biquad.make({ size: "big", feed: "flat" }), "mast"], ["biquad, upright", YS.biquad.make({ size: "small", feed: "upright" }), "mast"], ["HB9CV", YS.hb9cv.make({}), "mast"]);
  for (const angle of [180, 150, 120, 90, 75]) cases.push([`two-beam, ${angle}`, YS.twobeam.make({ angle, version: "bis" }), "mast"]);

  const [share, of] = (process.argv[2] || "1/1").split("/").map(Number);
  for (const [name, d0, mount, pod] of cases.filter((_, i) => i % of === share - 1)) {
    const d = YS.makeDesign(d0), kind = YS.partKind(d), o = Object.assign({}, O, { mount }, pod ? { pod: Object.assign({}, YS.POD.OPTIONS, pod) } : {});
    let W;
    try { W = YS.assembleParts(wasm, d, o); } catch (e) { truth(`${name}: it's put together`, false, (e.stack || e.message).split("\n").slice(0, 3).join(" ")); continue; }
    const plastic = W.parts.filter((p) => !p.what).map((p) => [p.id, solidOf(p.draw.pos)]), extra = W.parts.filter((p) => p.what), coax = W.tubes.find((t) => t.loose && !t.sun), sun = W.tubes.find((t) => t.sun), notes = [];
    // what each added thing shares with the plastic: a screw's thread cuts its own way in, and a hexagon nut may be a hair tight
    const over = extra.map((p) => { const s = solidOf(p.draw.pos), v = plastic.reduce((q, [, m]) => q + both(s, m), 0), b = box(p.draw.pos), long = Math.max(...b[1].map((q, k) => q - b[0][k])); return { p, v, may: p.what === "steel" && long < 100 ? 1.45 * long : 0.3 }; }).filter((q) => q.v > q.may);
    // and each is in its hole: a rod's screw has cut its thread, the rest lie on the plastic or are a hair from it
    const all = Manifold.union(plastic.map(([, m]) => m)), loose = extra.filter((p) => { const b = box(p.draw.pos), long = Math.max(...b[1].map((q, k) => q - b[0][k])); return p.what === "steel" && !p.clamp && !p.sun && long < 60 && solidOf(p.draw.pos).minGap(all, 1) > 0.5; });
    truth(`${name}: every screw, bolt and nut is in its hole`, !loose.length, loose.map((p) => box(p.draw.pos).map((c) => c.map((v) => v.toFixed(0)).join(",")).join(" to ")).join("; "));
    const line = coax && tube(coax.pts, coax.d), cut = line ? plastic.map(([id, m]) => [id, both(line, m)]).filter(([, v]) => v > 0.05) : [["no coax", 1]];
    truth(`${name}: nothing goes through the plastic`, !over.length && !cut.length, over.map((q) => `${q.p.what} ${box(q.p.draw.pos).map((c) => c.map((v) => v.toFixed(0)).join(",")).join(" to ")} by ${q.v.toFixed(1)} mm3`).concat(cut.map(([id, v]) => `coax in ${id} ${v.toFixed(2)} mm3`)).join("; ") || `${extra.length} things and the coax`);
    // the coax's tightest bend, over 3 mm stretches of it
    if (coax) {
      const P = coax.pts; let tight = 1e9, at = null;
      for (let i = 0; i < P.length; i++) { let j = i, l = 0; while (j + 1 < P.length && l < 3) { l += Math.hypot(...P[j + 1].map((v, k) => v - P[j][k])); j++; } let q = j, l2 = 0; while (q + 1 < P.length && l2 < 3) { l2 += Math.hypot(...P[q + 1].map((v, k) => v - P[q][k])); q++; } if (l < 2.9 || l2 < 2.9) break; const a = P[j].map((v, k) => v - P[i][k]), b = P[q].map((v, k) => v - P[j][k]), c = a.reduce((s, v, k) => s + v * b[k], 0) / Math.hypot(...a) / Math.hypot(...b), ang = Math.acos(Math.min(1, c)); if (ang > 1e-3 && (l + l2) / 2 / ang < tight) { tight = (l + l2) / 2 / ang; at = P[j]; } }
      truth(`${name}: the coax bends no tighter than 6 mm`, tight > 6, `${tight.toFixed(1)} mm at ${at.map((v) => v.toFixed(0)).join(", ")}`);
    }
    // the pod's own: the panel's cable clear of the plastic, the coax, its plug and the breather, and the panel clear of the mast and the rods
    if (pod) {
      const L = YS.POD.layout(o.pod, { Ht: 38.3, w: 16, m: 0, zb: () => -19 }), ports = L.ports.filter((p) => p.kind !== "patch").length + (o.pod.sma === "n" ? 1 : 0);
      truth(`${name}: its ports are there`, W.parts.filter((p) => p.what && !p.sun && !p.clamp).length >= ports, `${ports}`);
      if (o.pod.top === "mount") {
        const cable = tube(sun.pts, sun.d), near = [["the plastic", all], ["the coax", line], ["the plugs", Manifold.union(extra.filter((p) => p.what === "gold" || (p.what === "steel" && !p.clamp && !p.sun)).map((p) => solidOf(p.draw.pos)))]].map(([n, m]) => [n, cable.minGap(m, 20)]);
        truth(`${name}: the panel's cable clear of everything on its way to the gland`, near.every(([, g]) => g > 0.8), near.map(([n, g]) => `${g.toFixed(1)} mm from ${n}`).join(", "));
        const slab = Manifold.union(W.parts.filter((p) => p.sun).map((p) => solidOf(p.draw.pos))), rods = Manifold.union(W.tubes.filter((t) => !t.loose).map((t) => tube(t.pts, t.d)));
        truth(`${name}: the panel clear of the mast and the rods`, slab.minGap(rods, 60) > 8, `${slab.minGap(rods, 60).toFixed(0)} mm`);
      } else truth(`${name}: no panel`, !sun && !W.parts.some((p) => p.sun));
    }
    // the hose clamps: through the clamp's slots and round the pole
    if (mount === "mast") {
      const D = (d.mast && d.mast.d) || 42, x = -YS.mastBehind(D), bands = extra.filter((p) => p.clamp).map((p) => box(p.draw.pos)).filter(([a, b]) => b[1] - a[1] > D && b[2] - a[2] < 16 && b[0] < 0);
      truth(`${name}: two hose clamps, through the mount and right round the mast`, bands.length === 2 && bands.every(([a, b]) => a[0] < x - D / 2 && b[0] > -46 && b[0] < -38), bands.map(([a, b]) => `x ${a[0].toFixed(0)} to ${b[0].toFixed(0)}, z ${a[2].toFixed(0)} to ${b[2].toFixed(0)}`).join("; "));
    }
    // a screw in every rod's hole
    if (kind === "yagi") {
      const P = YS.planParts(d, o), want = YS.PARTS.fastenersOf(P.sections, P.rods, P.sizes, P.taper, P.o).length, short = YS.PARTS.fastenersOf(P.sections, P.rods, P.sizes, P.taper, P.o).filter((f) => f.rod && f.len < -f.at[1] - f.rod.d / 2 - 0.01);
      truth(`${name}: every screw, bolt and nut the holes are for`, extra.filter((p) => p.what === "steel").length >= want && !short.length, `${want} on the boom`);
    }
  }
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
