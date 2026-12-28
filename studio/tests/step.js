/*
 * STEP files (src/step.js): the parts made again over OpenCascade, against the same parts made over Manifold.
 *
 *     node tests/step.js [share/of]
 *
 * share/of: some of the cases, as 1/4 to 4/4, to run them side by side (each takes up to a minute).
 *
 * Needs the internet the first time: it fetches the same OpenCascade build the page does, from jsDelivr, into the temp folder,
 * and checks it against the page's SHA-256 before running it.
 *
 * For a Yagi with every mount, a short Yagi (a colleague's 6-element 915 MHz, 8 dBd), three two-beam hubs, and the parts that once
 * lost some of themselves on the way (2026-12-27: the clamp for rods lying flat and for a taller tail, the wire Moxon's frame): every
 * part comes out as one valid solid (OpenCascade's own checker), its volume within 0.05% of the mesh's, the boom with its rod
 * holes as true cylinders; the pod is left out and said so; and a second run in a fresh instance gives the same.
 */
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "twobeam", "twobeam-parts", "moxon", "moxon-parts", "loopyagi", "loopyagi-parts", "step"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, TB = YS.twobeam, O = YS.STEP.OCC;
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };

async function occFiles() {
  const dir = path.join(os.tmpdir(), `yagi-studio-occ-${O.version}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, sum] of [O.js, O.wasm]) {
    const f = path.join(dir, name);
    if (!fs.existsSync(f)) fs.writeFileSync(f, Buffer.from(await (await fetch(O.base + name)).arrayBuffer()));
    const got = "sha256-" + crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
    if (got !== sum) { fs.unlinkSync(f); throw new Error(`${name} doesn't match the page's SHA-256`); }
  }
  // the module is an ES module that finds its binary beside it
  return (await import("file:///" + path.join(dir, O.js[0]).split(path.sep).join("/"))).default;
}

(async () => {
  const init = await occFiles(), mfMake = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default;
  const quiet = (f) => { const w = process.stdout.write; process.stdout.write = () => true; try { return f(); } finally { process.stdout.write = w; } };
  const rod = (name, type, x, L, d, material) => ({ id: name, name, type, x, L, d, material });
  const duv = { name: "DuvYagi", f0: 910.525, gap: 3, polarization: "vertical", material: "aluminium",
    elements: [rod("Reflector", "reflector", 0, 158.6, 3, "aluminium"), rod("Driven", "driven", 39.8, 149, 3.175, "brass"), rod("D1", "director", 73.5, 142.3, 3, "aluminium"),
      rod("D2", "director", 163.8, 140.8, 3, "aluminium"), rod("D3", "director", 272.4, 138.3, 3, "aluminium"), rod("D4", "director", 378.6, 136.1, 3, "aluminium")] };
  const pirate = { name: "Pirate v2", f0: 915, gap: 3, polarization: "vertical", material: "aluminium",
    elements: [rod("Reflector", "reflector", 0, 166.2, 3, "aluminium"), rod("Driven", "driven", 30.3, 157.9, 3.175, "brass"), rod("D1", "director", 44.3, 145.9, 3, "aluminium"),
      rod("D2", "director", 110.9, 135, 3, "aluminium"), rod("D3", "director", 131.7, 137.3, 3, "aluminium"), rod("D4", "director", 200, 137.1, 3, "aluminium")] };
  const BED = { x: 256, y: 256, z: 256, corner: true };
  const cases = [
    ["DuvYagi, mast clamp, screws, writing", (mf, o) => YS.buildParts(mf, duv, Object.assign({ mount: "mast", bed: BED, screws: true, customText: "kd9xyz Dan" }, o))],
    ["DuvYagi, painter pole", (mf, o) => YS.buildParts(mf, duv, Object.assign({ mount: "pole", bed: BED }, o))],
    ["DuvYagi, hand grip", (mf, o) => YS.buildParts(mf, duv, Object.assign({ mount: "grip", bed: BED, coupon: false }, o))],
    ["DuvYagi, tripod", (mf, o) => YS.buildParts(mf, duv, Object.assign({ mount: "tripod", bed: BED, coupon: false }, o))],
    ["a 6-element 915 MHz on a 200 mm boom", (mf, o) => YS.buildParts(mf, pirate, Object.assign({ mount: "mast", bed: BED, screws: true }, o))],
    ["two-beam, 90 degrees, reflector", (mf, o) => YS.TWOBEAM_PARTS.build(mf, YS.makeDesign(TB.make({ angle: 90, version: "bis" })), Object.assign({ mount: "none", bed: BED, coupon: false }, o))],
    ["two-beam, 180 degrees, two pieces", (mf, o) => YS.TWOBEAM_PARTS.build(mf, YS.makeDesign(TB.make({ angle: 180, version: "bis+yel" })), Object.assign({ mount: "none", bed: BED, coupon: false }, o))],
    ["two-beam, 150 degrees, all its writing", (mf, o) => YS.TWOBEAM_PARTS.build(mf, YS.makeDesign(TB.make({ angle: 150, version: "bis+yel" })), Object.assign({ mount: "none", bed: BED, coupon: false, screws: true, customText: "KD9XYZ" }, o))],
    ["DuvYagi 8 dBd, its rods lying flat, mast clamp", (mf, o) => YS.buildParts(mf, Object.assign(YS.PRESETS.duvyagi8(), { polarization: "horizontal" }), Object.assign({ mount: "mast", bed: BED, screws: true, coupon: false }, o))],
    ["a 435 MHz Yagi on a taller tail, mast clamp", (mf, o) => YS.buildParts(mf, YS.PRESETS.seventy(), Object.assign({ mount: "mast", bed: BED, screws: true, coupon: false }, o))],
    ["the wire Moxon's frame", (mf, o) => YS.MOXON_PARTS.build(mf, YS.makeDesign(YS.moxon.make({ form: "wire" })), Object.assign({ mount: "none", bed: BED, coupon: false }, o))],
    ["the rod Moxon, its jig and clips", (mf, o) => YS.MOXON_PARTS.build(mf, YS.makeDesign(YS.moxon.make({ form: "rod" })), Object.assign({ mount: "none", bed: BED, screws: true, clip: true }, o))],
    ["a loop Yagi of 4, its formers", (mf, o) => YS.LOOP_PARTS.build(mf, YS.makeDesign(YS.loopyagi.make({ n: 4 })), Object.assign({ mount: "none", bed: BED, screws: true }, o))],
  ];
  const [share, of] = (process.argv[2] || "1/1").split("/").map(Number);
  for (const [title, make] of cases.filter((_, i) => i % of === share - 1)) {
    const mf0 = await mfMake(); if (mf0.setup) mf0.setup();
    const mesh = make(mf0, {}), oc = await init(), mf = await mfMake(); if (mf.setup) mf.setup();
    const t = Date.now(), K = YS.STEP.kit(oc, mf);
    let R;
    try { R = make(mf, { stepKit: K }); } catch (e) { truth(`${title}: the parts make over OpenCascade`, false, e.message); continue; }
    const rows = [];
    for (const p of R.parts) {
      const m = mesh.parts.find((q) => q.id === p.id), text = quiet(() => YS.STEP.stepOf(oc, K, p.node, p.name)), s = K.exact(p.node);
      const { valid, solids, volume } = K.about(s), dv = Math.abs(volume / m.volume - 1), cyl = (text.match(/CYLINDRICAL_SURFACE/g) || []).length;
      rows.push({ p, valid, solids, dv, cyl, ok: valid && solids === 1 && dv < 5e-4 && /^ISO-10303-21;/.test(text) && p.file.endsWith(".step") });
    }
    truth(`${title}: every part one valid solid, its volume the mesh's`, rows.length === mesh.parts.length && rows.every((r) => r.ok),
      rows.map((r) => `${r.p.id} ${r.valid ? "" : "INVALID "}${r.solids !== 1 ? r.solids + " solids " : ""}${(r.dv * 100).toFixed(3)}%`).join(", ") + `; ${((Date.now() - t) / 1000).toFixed(1)} s`);
    const boom = rows.find((r) => /^(boom|hub)/.test(r.p.id));
    if (boom) truth(`${title}: the ${boom.p.id}'s rod and screw holes are true cylinders`, boom.cyl >= 5, `${boom.cyl} cylindrical faces`);
  }
  // the pod isn't made as STEP: it's left out, and the result says so
  if (share === of) {
    const oc = await init(), mf = await mfMake(); if (mf.setup) mf.setup();
    const R = YS.buildParts(mf, duv, { mount: "pod", bed: BED, coupon: false, stepKit: YS.STEP.kit(oc, mf) });
    truth("the node pod is left out of the STEP files, and said so", !R.parts.some((p) => /^pod/.test(p.id)) && R.skipped.includes("the node pod") && R.parts.some((p) => p.id === "boom" || /^boom/.test(p.id)), R.parts.map((p) => p.id).join(", "));
  }
  console.log(bad ? `${bad} FAILED` : "All passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
