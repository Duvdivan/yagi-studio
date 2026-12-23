/*
 * The loop Yagi (src/loopyagi.js), an experimental kind: its solver, its presets and its parts.
 *
 *     node tests/loopyagi.js
 *
 * 1. The general solver's square loops (src/crooked.js buildFolded: closed, standing out to one side of the fed leg, round
 *    corners) against nec2++ on thin wire (0.3 mm, where nec2++ is right; its corners as short straight wires): two and four
 *    loops, sharp and with the presets' radius, at three frequencies: the feed's impedance, the gain forward and F/B.
 * 2. Every count's preset, made into a design as the app makes it, gives what src/loopyagi.js says it gives.
 * 3. The design as the solver sees it: each loop closed, square, its near side on the boom's line, the rest on the screws' side;
 *    the fed loop fed; the boom the count's length; the cut list's wire as long as the loop's centreline.
 * 4. The printed parts (src/loopyagi-parts.js): each one solid and on the owner's 256 mm bed; every loop's wire, where the
 *    model has it, clear of the boom (its near side through its hole); each former's channel holds the wire's centreline where
 *    the model has it; and each former, held in place, clear of the boom and its screws.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "loopyagi", "loopyagi-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, LY = YS.loopyagi;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };

/** Closed loops for nec2++ (each a list of points, the first piece fed in the first loop given as fed), 0.3 mm wire. */
function nec(loops, fedIndex, d, freqs, seg) {
  const L = ["CM loop yagi", "CE"];
  let w = 0, feed = null;
  loops.forEach((P, i) => {
    for (let k = 0; k + 1 < P.length; k++) {
      const len = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1], P[k + 1][2] - P[k][2]), n = Math.max(1, Math.round(len / seg));
      w++;
      L.push(`GW ${w} ${n} ${P[k].map((v) => (v / 1e3).toFixed(7)).join(" ")} ${P[k + 1].map((v) => (v / 1e3).toFixed(7)).join(" ")} ${(d / 2000).toFixed(6)}`);
      if (i === fedIndex && k === 0) feed = [w, 1];
    }
  });
  L.push("GE 0", `FR 0 ${freqs.length} 0 0 ${freqs[0]} ${freqs.length > 1 ? freqs[1] - freqs[0] : 0}`, `EX 0 ${feed[0]} ${feed[1]} 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ly-")), a = path.join(dir, "i.nec"), b = path.join(dir, "o.txt");
  fs.writeFileSync(a, L.join("\n") + "\n");
  cp.execFileSync(NEC_EXE, ["-i" + a, "-o" + b]);
  const t = fs.readFileSync(b, "utf8"), out = [];
  let from = 0;
  for (const f of freqs) {
    const i = t.indexOf("ANTENNA INPUT PARAMETERS", from), q = t.slice(t.indexOf("(WATTS)", i)).split("\n")[1].trim().split(/\s+/);
    const j = t.indexOf("RADIATION PATTERNS", i), rows = t.slice(j).split("\n").slice(0, 12).map((l) => l.trim().split(/\s+/)).filter((r) => r.length > 5 && isFinite(+r[0]) && isFinite(+r[4]));
    from = j + 10;
    out.push({ f, z: [+q[6], +q[7]], g: +rows[0][4], fb: +rows[0][4] - +rows[1][4] });
  }
  return out;
}

console.log("1. The solver's loops against nec2++ on thin wire (0.3 mm)");
if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else {
  const F = [900.525, 910.525, 920.525], d = 0.3;
  const cases = [
    { name: "two loops", sides: [91.6, 85.5], sp: [48.8], fed: 1 },
    { name: "four loops", sides: [91.6, 85.5, 84.3, 79.4], sp: [48.8, 68.5, 71.1], fed: 1 },
  ];
  for (const c of cases) {
    for (const r of [0, LY.RADIUS]) {
      const xs = [0]; c.sp.forEach((s) => xs.push(xs[xs.length - 1] + s));
      const loops = xs.map((x, i) => LY.loopPath({ x, L: c.sides[i] }, r, LY.SIDE, 12));
      const n = nec(loops, c.fed, d, F, 1.5);
      const design = { f0: 910.525, feed: c.fed, gap: 0, z0: 50, material: "perfect", boomFace: 0, feedWire: 0, coil: 0,
        elements: xs.map((x, i) => ({ x, L: c.sides[i], d, material: "perfect", fold: { along: "y", gap: LY.SIDE * c.sides[i], at: 0, radius: r } })) };
      const s = YS.sweep(design, F, { quality: "normal", level: 1 });
      F.forEach((f, i) => {
        const a = s[i], b = n[i], tol = Math.max(1.5, 0.03 * Math.hypot(b.z[0], b.z[1]));
        truth(`${c.name}, corners ${r ? r + " mm round" : "sharp"}, ${f} MHz: R, X, gain and F/B as nec2++'s`,
          Math.abs(a.z[0] - b.z[0]) < tol && Math.abs(a.z[1] - b.z[1]) < tol && Math.abs(a.gainDbi - b.g) < 0.05 && Math.abs(a.fb - b.fb) < Math.max(1, 0.05 * b.fb),
          `solver ${a.z[0].toFixed(1)}${a.z[1] < 0 ? "" : "+"}${a.z[1].toFixed(1)}j ${a.gainDbi.toFixed(2)} dBi F/B ${a.fb.toFixed(1)}, nec2++ ${b.z[0].toFixed(1)}${b.z[1] < 0 ? "" : "+"}${b.z[1].toFixed(1)}j ${b.g.toFixed(2)} dBi F/B ${b.fb.toFixed(1)}`);
      });
    }
  }
}

console.log("2. Each count's preset gives what src/loopyagi.js says, on a 42 mm mast and with none");
const F0 = LY.F_REF, band = [F0 * 0.992, F0 * 1.008];
for (const n of LY.COUNTS) {
  const p = LY.PRESETS[n];
  if (!p || p.gain === undefined) { truth(`${n} loops: tuned (tests/loopyagi_presets.js)`, false, "no figures yet"); continue; }
  for (const [md, want] of [[42, p], [0, p.noMast]]) {
    const d = YS.makeDesign(LY.make({ n, mastD: md })), fsw = [band[0], (band[0] + F0) / 2, F0, (band[1] + F0) / 2, band[1]];
    const rows = YS.sweep(YS.toSolver(d), fsw, { quality: "normal", level: 1 }), at = rows[2], w = Math.max(...rows.map((r) => swrOf(r.z)));
    truth(`${n} loops, ${md ? md + " mm mast" : "no mast"}: gain, F/B and SWR over the band`,
      Math.abs(at.gainDbi - want.gain) < 0.03 && Math.abs(Math.min(at.fb, 25) - Math.min(want.fb, 25)) < 0.6 && w <= want.swrBand + 0.02,
      `${at.gainDbi.toFixed(2)} dBi (says ${want.gain}), F/B ${at.fb.toFixed(1)} (says ${want.fb}), worst SWR ${w.toFixed(2)} (says ${want.swrBand})`);
  }
}

console.log("3. The loops as the solver sees them");
for (const n of LY.COUNTS) {
  if (!LY.PRESETS[n]) continue;
  const d = YS.makeDesign(LY.make({ n })), s = YS.toSolver(d), els = d.elements;
  truth(`${n} loops: ${n} closed square loops, each standing out to the screws' side from its near side on the boom's line, round ${d.loop.radius} mm`,
    s.elements.length === n && s.elements.every((e, i) => e.fold && e.fold.along === "y" && e.fold.at === 0 && Math.abs(e.fold.gap - LY.SIDE * els[i].L) < 1e-9 && e.L === els[i].L && e.fold.radius === d.loop.radius));
  truth(`${n} loops: the fed loop is the second, and the reflector the biggest`, s.feed === 1 && els[1].type === "driven" && els.every((e) => e.L <= els[0].L));
  truth(`${n} loops: the boom from the reflector to the last loop is the count's length`, Math.abs(els[n - 1].x - els[0].x - (n === 2 ? els[1].x : LY.BOOM[n])) < 0.2 + 0.05 * n, `${els[n - 1].x} mm`);
  const rows = LY.cutRows(d);
  const path1 = (e) => { const P = LY.loopPath(e, d.loop.radius, LY.SIDE, 400); let t = 0; for (let i = 1; i < P.length; i++) t += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); return t; };
  truth(`${n} loops: each loop's wire to cut is its centreline's length (the fed loop's less its gap)`,
    rows.every((r, i) => Math.abs(r.L - (path1(els[i]) - (els[i].type === "driven" ? d.gap : 0))) < 0.1), rows.map((r) => r.L).join(", "));
}

(async () => {
  console.log("4. The printed parts");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (mesh, map) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t of mesh.t) for (const c0 of t) { const c = map ? map(c0) : c0, key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  const line = (a, b, r) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    const m = Manifold.cylinder(L, r, r, 16);
    const yaw = Math.atan2(d[1], d[0]) * 180 / Math.PI, pitch = Math.acos(Math.max(-1, Math.min(1, d[2] / L))) * 180 / Math.PI;
    return m.rotate([0, pitch, 0]).rotate([0, 0, yaw]).translate(a);
  };
  const tube = (pts, r) => Manifold.union(pts.slice(1).map((p, i) => line(pts[i], p, r)));
  const meets = (A, B) => A.intersect(B).volume() > 1e-3;
  const BED = { x: 256, y: 256, z: 256 }, P = YS.LOOP_PARTS;
  for (const n of [2, 4, 8]) {
    if (!LY.PRESETS[n]) continue;
    const d = YS.makeDesign(LY.make({ n })), r = d.loop.radius, tags = LY.names(n);
    const R = P.build(wasm, d, { mount: "mast", bed: BED, nut: "hex" });
    truth(`${n} loops: every part is one solid and fits the bed`, R.parts.every((p) => p.volume > 0 && p.genus >= 0 && p.place && p.place.fits), R.parts.map((p) => `${p.name} ${p.size.map((v) => v.toFixed(0)).join("x")}`).join("; "));
    truth(`${n} loops: a former for every loop`, tags.every((t) => R.parts.some((p) => p.id === "former_" + t.toLowerCase())));
    const I = P.build(wasm, d, { mount: "none", bed: BED, inPlace: true });
    const els = d.elements.map((e) => Object.assign({}, e, { x: e.x + I.plan.sizes.room }));      // in the boom's frame, the loops this much further from the mount
    const boomParts = I.parts.filter((p) => /boom/i.test(p.id)).map((p) => solidOf(p.mesh));
    const boom = boomParts.length > 1 ? Manifold.union(boomParts) : boomParts[0];
    // the wires where the model has them: closed loops (the fed one's gap left as wire too: the window is open there)
    let clear = true, which = [];
    els.forEach((e, i) => { if (meets(tube(LY.loopPath(e, r, LY.SIDE, 6), e.d / 2 - 0.03), boom)) { clear = false; which.push(tags[i]); } });
    truth(`${n} loops: every loop's wire is clear of the boom, its near side through its hole`, clear, which.join(", "));
    // each former, held in place: its own frame (u across, v up, z its thickness) turned so its channel's middle is on the wire
    let held = true, holds = true, snug = true;
    const notes = [];
    els.forEach((e, i) => {
      const s = P.formerSizes(d, e), zc = (s.z1 + s.z2) / 2;
      const map = ([u, v, z]) => [e.x - (z - zc), -u - e.L / 2, v];
      const part = I.parts.find((p) => p.id === "former_" + tags[i].toLowerCase());
      const placed = solidOf(part.mesh, map);
      if (meets(placed, boom)) { held = false; notes.push(`${tags[i]} meets the boom ${placed.intersect(boom).volume().toFixed(2)} mm3`); }
      // its rod's screw: an M3 pan head (6 mm across, 2.4 mm tall) on the boom's screws' side at the loop's middle
      if (d.screws !== false && meets(placed, line([e.x, -8, 0], [e.x, -8 - 2.6, 0], 3.1))) { held = false; notes.push(`${tags[i]} meets its screw's head`); }
      const wire = tube(LY.loopPath(e, r, LY.SIDE, 12), e.d / 2 - 0.03);
      if (meets(placed, wire)) { holds = false; notes.push(`${tags[i]} cuts the wire`); }
      if (!meets(placed, tube(LY.loopPath(e, r, LY.SIDE, 12), e.d / 2 + 0.2))) { snug = false; notes.push(`${tags[i]} doesn't reach the wire`); }
    });
    truth(`${n} loops: each former, held against the boom with its notch round it, is clear of the boom and the screws' heads`, held, notes.join("; "));
    truth(`${n} loops: each former's channel holds the wire's centreline where the model has it: the wire clear of it, its floor within 0.2 mm`, holds && snug, notes.join("; "));
  }
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
