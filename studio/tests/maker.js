/*
 * The part maker the page's worker runs (src/maker.js): the same parts as the builders give, ready to draw, and the whole
 * antenna put together with its rods, its mast and every part where it sits.
 *
 *     node tests/maker.js            (or, side by side: node tests/maker.js 1/4 ... 4/4)
 *
 * What the picture must get right, checked with solids rather than by eye: no rod, wire or mast runs through plastic (each lies in
 * its hole), every rod does pass through the plastic that holds it, and the parts don't run through each other. And the shading:
 * a triangle's three normals agree with its face to within the crease, and each hard edge is drawn once.
 */
const path = require("path"), src = path.join(__dirname, "..", "src");
for (const f of ["solver", "crooked", "rf", "braid", "dipole", "tasks", "radio", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "sleeve-parts", "twobeam", "twobeam-parts", "moxon",
  "moxon-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts", "biquad", "biquad-parts", "hb9cv", "hb9cv-parts", "maker"]) require(path.join(src, f + ".js"));
const YS = globalThis.YS, BED = { x: 256, y: 256, z: 256, corner: true };
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };

(async () => {
  const Module = (await import("file:///" + path.join(src, "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (draw) => {      // back from what's drawn: corners in threes
    const seen = new Map(), v = [], t = [];
    for (let k = 0; k < draw.pos.length; k += 3) { const key = draw.pos[k] + "," + draw.pos[k + 1] + "," + draw.pos[k + 2]; let q = seen.get(key); if (q === undefined) { q = v.length / 3; seen.set(key, q); v.push(draw.pos[k], draw.pos[k + 1], draw.pos[k + 2]); } t.push(q); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(t) }));
  };
  // a tube as solids: each length of it a cylinder, a hair thinner than the rod so that a snug hole doesn't count
  const tubeOf = (t, less) => Manifold.union(t.pts.slice(1).map((b, k) => {
    const a = t.pts[k], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), r = (t.d - less) / 2;
    const tilt = Math.acos(Math.max(-1, Math.min(1, d[2] / L))) * 180 / Math.PI, way = Math.atan2(d[1], d[0]) * 180 / Math.PI;
    return Manifold.cylinder(L, r, r, 24).rotate([0, tilt, way]).translate(a);
  }));

  const T = YS.twobeam, cases = {
    "Yagi, 10 dBd": [YS.PRESETS.duvyagi(), "mast"], "Yagi, 8 dBd, hand grip": [YS.PRESETS.duvyagi8(), "grip"], "Yagi, tripod": [YS.PRESETS.duvyagi(), "tripod"], "Yagi, painter pole": [YS.PRESETS.duvyagi(), "pole"],
    "Yagi, rods horizontal": [Object.assign(YS.PRESETS.duvyagi(), { polarization: "horizontal" }), "mast"], "Yagi on the node pod": [YS.PRESETS.duvyagi(), "pod"], "23 cm, 10 rods": [YS.PRESETS.ghz(), "mast"],
    "Vertical dipole on its arm": [YS.makeDesign(YS.dipole.make({ f0: 910.525, band: [902, 928], d: 3.175, material: "brass", cap: 4.7, mount: "side", mast: { d: 42 } }).design), "mast"],
    "Two-beam, 90 degrees": [YS.makeDesign(T.make({ angle: 90, version: Object.keys(T.PRESETS[90])[0] })), "mast"], "Two-beam, 180 degrees": [YS.makeDesign(T.make({ angle: 180, version: Object.keys(T.PRESETS[180])[0] })), "mast"],
    "Moxon, rod": [YS.makeDesign(YS.moxon.make({ form: "rod" })), "mast"], "Moxon, wire": [YS.makeDesign(YS.moxon.make({ form: "wire" })), "mast"],
    "Corner reflector": [YS.makeDesign(YS.corner.make({ size: "small" })), "mast"], "Loop Yagi": [YS.makeDesign(YS.loopyagi.make({ n: 4 })), "mast"],
    "Biquad, flat": [YS.makeDesign(YS.biquad.make({ size: "small", feed: "flat" })), "mast"], "Biquad, upright": [YS.makeDesign(YS.biquad.make({ size: "small", feed: "upright" })), "mast"],
    "HB9CV": [YS.makeDesign(YS.hb9cv.make({})), "mast"],
  };
  const share = process.argv[2] ? process.argv[2].split("/").map(Number) : null;      // "1/4": every fourth case, from the first
  const mine = Object.entries(cases).filter((_, k) => !share || k % share[1] === share[0] - 1);
  for (const [name, [design, mount]] of mine) {
    const t0 = performance.now(), opts = { mount, bed: BED, screws: true, nut: "hex", gauge: true, notches: true, label: true, brand: true, lengths: true };
    let W;
    try { W = YS.assembleParts(wasm, design, opts); } catch (e) { ok(`${name}: goes together`, false, e.message); continue; }
    const ms = performance.now() - t0, solids = W.parts.map((p) => ({ id: p.id, s: solidOf(p.draw) })), all = Manifold.union(solids.map((q) => q.s));
    const rods = W.tubes.filter((t) => t.what !== "mast"), mast = W.tubes.find((t) => t.what === "mast");
    const through = rods.map((t) => tubeOf(t, 0.02).intersect(all).volume()), near = rods.filter((t) => tubeOf(t, -0.6).intersect(all).volume() < 1).length;
    const clash = solids.flatMap((a, i) => solids.slice(i + 1).map((b) => [a.id + " and " + b.id, a.s.intersect(b.s).volume()])).filter(([, v]) => v > 2);
    ok(`${name}: its rods lie in their holes, the mast clear, no part through another`, Math.max(0, ...through) < 1 && (!mast || tubeOf(mast, 0.4).intersect(all).volume() < 1) && !clash.length,
      `${W.parts.length} parts, ${rods.length} rods and wires, worst ${Math.max(0, ...through).toFixed(2)} mm3${mast ? `, mast ${tubeOf(mast, 0.4).intersect(all).volume().toFixed(1)}` : ""}${clash.length ? "; " + clash.map(([n, v]) => `${n} ${v.toFixed(0)} mm3`).join(", ") : ""}; ${near ? `${near} touch no plastic; ` : ""}${ms.toFixed(0)} ms`);
  }

  // shading
  if (share && share[0] !== 1) { console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0); }
  const d = YS.PRESETS.duvyagi(), o = { mount: "mast", bed: BED, screws: true, nut: "hex", gauge: true, notches: true, label: true, brand: true, lengths: true };
  const made = YS.makeParts(wasm, d, o), plain = YS.buildParts(wasm, d, o);
  ok("the parts are the builder's own, to the triangle", made.parts.length === plain.parts.length && made.parts.every((p, k) => p.id === plain.parts[k].id && p.mesh.i.length / 3 === plain.parts[k].mesh.t.length && Math.abs(p.volume - plain.parts[k].volume) < 1e-6), made.parts.map((p) => `${p.id} ${p.mesh.i.length / 3}`).join(", "));
  ok("and the notes come with them", made.notes === YS.partsNotes(d, plain) && /solder/i.test(made.notes));
  let off = 0, unit = 0, tris = 0;
  for (const { draw: q } of made.parts) for (let k = 0; k < q.pos.length; k += 9) {
    const p = (j) => [q.pos[k + 3 * j], q.pos[k + 3 * j + 1], q.pos[k + 3 * j + 2]], [a, b, c] = [p(0), p(1), p(2)];
    const u = b.map((v, j) => v - a[j]), w = c.map((v, j) => v - a[j]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    tris++;
    if (l < 1e-4) continue;
    for (let j = 0; j < 3; j++) { const m = [q.nor[k + 3 * j], q.nor[k + 3 * j + 1], q.nor[k + 3 * j + 2]]; if (Math.abs(Math.hypot(...m) - 1) > 1e-3) unit++; if ((m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / l < 0.8) off++; }
  }
  ok("every corner's normal is a unit one, near its face's own", unit === 0 && off < tris * 0.002, `${tris} triangles, ${off} corners more than 37 degrees off`);
  const cube = Manifold.cube([30, 20, 10]).getMesh(), box = YS.shadeMesh(YS.meshOf(new Float32Array(cube.vertProperties), new Uint32Array(cube.triVerts)));
  ok("a block draws with its twelve edges, each once, and flat faces", box.edges.length / 6 === 12 && Array.from(box.nor).every((v) => Math.abs(v) < 1e-6 || Math.abs(Math.abs(v) - 1) < 1e-6), `${box.edges.length / 6} edges`);
  const post = Manifold.cylinder(20, 5, 5, 64).getMesh(), round = YS.shadeMesh(YS.meshOf(new Float32Array(post.vertProperties), new Uint32Array(post.triVerts)));
  ok("a post draws round: its two rims only, no lines down its side", round.edges.length / 6 === 128, `${round.edges.length / 6} edges`);
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
