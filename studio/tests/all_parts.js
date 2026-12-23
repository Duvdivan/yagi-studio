/*
 * Every printed part of every antenna and mount the studio makes, each checked for faults a slicer wouldn't stop at:
 *     node studio/tests/all_parts.js [folder]
 *
 * Each part must be one piece (nothing loose, which a printer would drop) with no hollow closed off inside it (a hole that was
 * meant to go through, blocked at both ends: the wire Moxon's, found this way on 2026-12-23), and sit flat on the bed. With a
 * folder, it writes each part's STL there, as it lies on the bed, for cad/audit.py's layer by layer check. Non-zero on a failure.
 */
const fs = require("fs"), path = require("path"), src = path.join(__dirname, "..", "src"), folder = process.argv[2];
for (const f of ["solver", "crooked", "rf", "dipole", "tasks", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "sleeve-parts", "twobeam", "twobeam-parts", "moxon",
  "moxon-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts", "biquad", "biquad-parts", "hb9cv", "hb9cv-parts"]) require(path.join(src, f + ".js"));
const YS = globalThis.YS, BED = { x: 256, y: 256, z: 256, corner: true };
let bad = 0, parts = 0;

function stl(mesh, file) {
  const n = mesh.t.length, b = Buffer.alloc(84 + 50 * n);
  b.writeUInt32LE(n, 80);
  mesh.t.forEach((t, i) => { let o = 84 + 50 * i + 12; t.forEach((p) => p.forEach((v) => { b.writeFloatLE(v, o); o += 4; })); });
  fs.writeFileSync(file, b);
}

(async () => {
  const Module = (await import("file:///" + path.join(src, "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (mesh) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t of mesh.t) for (const c of t) { const key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  const check = (name, make) => {
    let r;
    try { r = make(); } catch (e) { bad++; console.log(`FAIL  ${name}: ${e.message}`); return; }
    const faults = [];
    for (const p of r.parts) {
      parts++;
      if (folder) stl(p.mesh, path.join(folder, `${name.replace(/[^\w-]+/g, "_")}__${p.id}.stl`));
      const S = solidOf(p.mesh), Q = S.decompose(), b = S.boundingBox();
      const loose = Q.filter((q) => q.volume() > 0).length - 1, shut = Q.filter((q) => q.volume() < -0.01);
      if (loose > 0) faults.push(`${p.id}: ${loose} loose piece(s)`);
      if (shut.length) faults.push(`${p.id}: ${shut.length} hollow(s) closed off inside, ${shut.map((q) => (-q.volume()).toFixed(1)).join(", ")} mm3`);
      if (Math.abs(b.min[2]) > 0.01) faults.push(`${p.id}: ${b.min[2].toFixed(2)} mm off the bed`);
      Q.forEach((q) => q.delete()); S.delete();
    }
    if (faults.length) bad++;
    console.log(`${faults.length ? "FAIL" : "pass"}  ${name}: ${faults.length ? faults.join("; ") : `${r.parts.length} parts, each one piece`}`);
  };

  const mast = { mount: "mast", bed: BED }, TB = YS.twobeam;
  for (const k of Object.keys(YS.PRESETS)) check(`yagi ${k}`, () => YS.buildParts(wasm, YS.PRESETS[k](), { mount: "mast", bed: BED, screws: true }));
  for (const mount of ["pole", "grip", "tripod", "pod"]) check(`mount ${mount}`, () => YS.buildParts(wasm, YS.PRESETS.duvyagi(), { mount, bed: BED, coupon: false }));
  for (const mount of ["side", "top"]) check(`dipole ${mount}`, () => YS.buildParts(wasm, YS.dipole.make({ f0: 910.525, band: [902, 928], d: 3.175, material: "brass", cap: mount === "top" ? "auto" : 4.7, mount, mast: { d: 42 } }).design, mast));
  for (const angle of TB.ANGLES) for (const version of Object.keys(TB.PRESETS[angle])) check(`two-beam ${angle} ${version}`, () => YS.TWOBEAM_PARTS.build(wasm, YS.makeDesign(TB.make({ angle, version })), { mount: "mast", bed: BED, coupon: false }));
  for (const form of Object.keys(YS.moxon.PRESETS)) check(`moxon ${form}`, () => YS.MOXON_PARTS.build(wasm, YS.makeDesign(YS.moxon.make({ form })), { mount: "mast", bed: BED, clip: true }));
  for (const size of Object.keys(YS.corner.PRESETS)) check(`corner ${size}`, () => YS.CORNER_PARTS.build(wasm, YS.makeDesign(YS.corner.make({ size })), { mount: "mast", bed: BED, nut: "hex" }));
  for (const n of Object.keys(YS.loopyagi.PRESETS)) check(`loop yagi ${n}`, () => YS.LOOP_PARTS.build(wasm, YS.makeDesign(YS.loopyagi.make({ n: +n })), { mount: "mast", bed: BED, nut: "hex" }));
  for (const k of Object.keys(YS.biquad.PRESETS)) { const [size, feed] = k.split("-"); check(`biquad ${k}`, () => YS.BIQUAD_PARTS.build(wasm, YS.makeDesign(YS.biquad.make({ size, feed })), { mount: "mast", bed: BED, nut: "hex" })); }
  check("hb9cv", () => YS.HB9CV_PARTS.build(wasm, YS.makeDesign(YS.hb9cv.make({})), { mount: "mast", bed: BED, nut: "hex", screws: true }));
  console.log(bad ? `\n${bad} FAILED` : `\nall ${parts} parts passed`);
  process.exit(bad ? 1 : 0);
})();
