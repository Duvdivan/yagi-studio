/*
 * The corner reflector (src/corner.js), an experimental kind: its solver, its presets and its parts.
 *
 *     node tests/corner.js
 *
 * 1. The general solver (src/crooked.js, rods off the boom's line) against nec2++ on thin wire (0.3 mm, where nec2++ is right):
 *    each size's corner, the dipole at two distances from the vertex, at three frequencies: the feed's impedance, the gain
 *    forward and F/B.
 * 2. Every preset, made into a design as the app makes it, gives what src/corner.js says it gives.
 * 3. The design as the solver sees it: the rods on the two sides at +-45 degrees, every sp from the vertex, the dipole at S.
 * 4. The printed parts (src/corner-parts.js): each one solid and on the owner's 256 mm bed; in place, the posts' saddles round
 *    the arm without cutting it, their bolts' holes in line with the arm's; each rail in its socket without touching, its screw's
 *    pilot under the block's hole; and every reflector rod, where the model has it, through its rail's hole.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "corner", "corner-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, CR = YS.corner;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };

/** Upright wires (x, y, length) for nec2++, the first fed in its middle. */
function nec(wires, d, freqs, seg) {
  const L = ["CM corner", "CE"];
  let feed = null;
  wires.forEach(([x, y, len], i) => {
    let n = Math.max(1, Math.round(len / seg));
    if (i === 0) { n |= 1; feed = [1, (n >> 1) + 1]; }
    L.push(`GW ${i + 1} ${n} ${(x / 1e3).toFixed(7)} ${(y / 1e3).toFixed(7)} ${(-len / 2e3).toFixed(7)} ${(x / 1e3).toFixed(7)} ${(y / 1e3).toFixed(7)} ${(len / 2e3).toFixed(7)} ${(d / 2000).toFixed(6)}`);
  });
  L.push("GE 0", `FR 0 ${freqs.length} 0 0 ${freqs[0]} ${freqs.length > 1 ? freqs[1] - freqs[0] : 0}`, `EX 0 ${feed[0]} ${feed[1]} 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cr-")), a = path.join(dir, "i.nec"), b = path.join(dir, "o.txt");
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

console.log("1. The solver against nec2++ on thin wire (0.3 mm)");
if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else {
  const F = [900.525, 910.525, 920.525];
  for (const size of Object.keys(CR.SIZES)) {
    const z = CR.SIZES[size], c = Object.assign({}, z);
    for (const [S, Ld] of [[80, 150], [110, 150]]) {
      const rods = CR.rodsOf(c), wires = [[S, 0, Ld]].concat(rods.map((r) => [r.x, r.y, c.rodLen]));
      const n = nec(wires, 0.3, F, 2.5);
      const design = { f0: 910.525, feed: 0, gap: 0, z0: 50, material: "perfect", boomFace: 0, feedWire: 0, coil: 0,
        elements: wires.map(([x, y, L]) => ({ x, y, L, d: 0.3, crook: { shift: 0 } })) };
      const s = YS.sweep(design, F, { quality: "normal", level: 1 });
      F.forEach((f, i) => {
        const a = s[i], b = n[i], tol = Math.max(1.5, 0.03 * Math.hypot(b.z[0], b.z[1]));
        truth(`${size}, dipole ${S} mm from the vertex, ${f} MHz: R, X, gain and F/B as nec2++'s`,
          Math.abs(a.z[0] - b.z[0]) < tol && Math.abs(a.z[1] - b.z[1]) < tol && Math.abs(a.gainDbi - b.g) < 0.05 && Math.abs(a.fb - b.fb) < Math.max(1, 0.05 * b.fb),
          `solver ${a.z[0].toFixed(1)}${a.z[1] < 0 ? "" : "+"}${a.z[1].toFixed(1)}j ${a.gainDbi.toFixed(2)} dBi F/B ${a.fb.toFixed(1)}, nec2++ ${b.z[0].toFixed(1)}${b.z[1] < 0 ? "" : "+"}${b.z[1].toFixed(1)}j ${b.g.toFixed(2)} dBi F/B ${b.fb.toFixed(1)}`);
      });
    }
  }
}

console.log("2. Each preset gives what src/corner.js says, on a 42 mm mast and with none");
const F0 = CR.F_REF, band = [F0 * 0.992, F0 * 1.008];
for (const size of Object.keys(CR.SIZES)) {
  const p = CR.PRESETS[size];
  if (p.gain === undefined) { truth(`${size}: tuned (tests/corner_presets.js)`, false, "no figures yet"); continue; }
  for (const [md, want] of [[42, p], [0, p.noMast]]) {
    const d = YS.makeDesign(CR.make({ size, mastD: md })), fsw = [band[0], (band[0] + F0) / 2, F0, (band[1] + F0) / 2, band[1]];
    const rows = YS.sweep(YS.toSolver(d), fsw, { quality: "normal", level: 1 }), at = rows[2], w = Math.max(...rows.map((r) => swrOf(r.z)));
    truth(`${size}, ${md ? md + " mm mast" : "no mast"}: gain, F/B and SWR over the band`,
      Math.abs(at.gainDbi - want.gain) < 0.03 && Math.abs(Math.min(at.fb, 25) - Math.min(want.fb, 25)) < 0.6 && w <= want.swrBand + 0.02,
      `${at.gainDbi.toFixed(2)} dBi (says ${want.gain}), F/B ${at.fb.toFixed(1)} (says ${want.fb}), worst SWR ${w.toFixed(2)} (says ${want.swrBand})`);
  }
}

console.log("3. The rods as the solver sees them");
for (const size of Object.keys(CR.SIZES)) {
  const d = YS.makeDesign(CR.make({ size })), s = YS.toSolver(d), c = d.corner, rods = s.elements.slice(1);
  const n = Math.floor(c.side / c.sp + 1e-6);
  truth(`${size}: ${2 * n} rods, ${n} a side, every ${c.sp} mm from the vertex at +-${c.angle / 2} degrees`,
    rods.length === 2 * n && rods.every((r) => { const t = Math.hypot(r.x, r.y), k = Math.round(t / c.sp); return Math.abs(t - k * c.sp) < 1e-6 && k >= 1 && k <= n && Math.abs(Math.abs(Math.atan2(r.y, r.x)) * 180 / Math.PI - c.angle / 2) < 1e-6 && r.L === c.rodLen; }),
    `${rods.length} rods`);
  truth(`${size}: the dipole on the centre line, S ahead of the vertex, fed`, s.feed === 0 && s.elements[0].x === d.elements[0].x && Math.abs(d.elements[0].x - c.S) < 0.06 && s.elements[0].y === 0);
  truth(`${size}: the mast behind the vertex where the mount holds it`, s.extra && Math.abs(s.extra[0].x + d.mast.behind) < 1e-9 && d.mast.behind > CR.VERTEX_IN, s.extra && `${s.extra[0].x} mm`);
}

(async () => {
  console.log("4. The printed parts");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (mesh) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t of mesh.t) for (const c of t) { const key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  const BED = { x: 256, y: 256, z: 256 };
  const P = YS.CORNER_PARTS, vx = CR.VERTEX_IN;
  /** A thin cylinder from a to b, for checking a line is clear. */
  const line = (a, b, r) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    const m = Manifold.cylinder(L, r, r, 16);
    const yaw = Math.atan2(d[1], d[0]) * 180 / Math.PI, pitch = Math.acos(d[2] / L) * 180 / Math.PI;
    return m.rotate([0, pitch, 0]).rotate([0, 0, yaw]).translate(a);
  };
  const meets = (A, B) => A.intersect(B).volume() > 1e-4;
  for (const size of Object.keys(CR.SIZES)) {
    const d = YS.makeDesign(CR.make({ size })), c = d.corner;
    const R = P.build(wasm, d, { mount: "mast", bed: BED, nut: "hex" });
    truth(`${size}: every part is one solid and fits the bed`, R.parts.every((p) => p.volume > 0 && p.genus >= 0 && p.place && p.place.fits), R.parts.map((p) => `${p.name} ${p.size.map((v) => v.toFixed(0)).join("x")}`).join("; "));
    truth(`${size}: the arm keeps the standard tail, 1/8 in rod and all (no warning that it grew)`, !R.warnings.some((w) => /grows/.test(w)) && R.plan.sizes.w <= 17, `${R.plan.sizes.w} x ${R.plan.sizes.h} mm`);
    const I = P.build(wasm, d, { mount: "none", bed: BED, inPlace: true });
    const arm = solidOf(I.parts.find((p) => p.id === "arm").mesh);
    const K = { box: (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]) };
    // the posts, made again in the arm's frame: the upper as made, the lower turned over about the arm's line
    const kit = YS.PARTS && YS.PARTS.kit ? YS.PARTS.kit(wasm) : null;
    const upper = solidOf(I.parts.find((p) => p.id === "post").mesh), lower = upper.rotate([180, 0, 0]);
    truth(`${size}: the posts' saddles go round the arm without cutting into it`, !meets(upper, arm) && !meets(lower, arm), `${upper.intersect(arm).volume().toFixed(3)} and ${lower.intersect(arm).volume().toFixed(3)} mm3`);
    const h = R.plan.sizes.h / 2;
    const snug = arm.intersect(K.box(vx - 5, vx + 5, -20, 20, -h - 1, h + 1)).boundingBox(), saddle = upper.boundingBox();
    truth(`${size}: the saddle's roof sits on the arm's top`, Math.abs(saddle.min[2] - 0.2) < 0.01 && upper.intersect(K.box(vx - 5, vx + 5, -5, 5, h, h + 0.5)).volume() > 1, `arm's top ${snug.max[2].toFixed(2)}`);
    let clear = true;
    for (const bx of P.POST.bolts) for (const zb of [h / 2 - 1, -(h / 2 - 1)]) {
      const bolt = line([vx + bx, -30, zb], [vx + bx, 30, zb], 1.4);
      if (meets(bolt, arm) || meets(bolt, upper) || meets(bolt, lower)) clear = false;
    }
    truth(`${size}: an M3 bolt passes straight through both saddles and the arm at each of the four holes`, clear);
    // the rails, in their sockets: the rail's frame turned to each side's line and lifted to its level
    const zr = c.rodLen / 2 - P.RAIL.top - P.RAIL.h / 2, hh = c.angle / 2;
    const whole = !R.parts.some((p) => p.id === "rail_inner");
    const railSolid = (s) => {
      const pieces = whole ? [solidOf(I.parts.find((p) => p.id === "rail").mesh)] : [solidOf(I.parts.find((p) => p.id === "rail_inner").mesh), solidOf(I.parts.find((p) => p.id === "rail_outer").mesh).rotate([180, 0, 0]).translate([0, 0, P.RAIL.h])];
      return pieces.map((m) => m.translate([0, 0, zr - P.RAIL.h / 2]).rotate([0, 0, s * hh]).translate([vx, 0, 0]));
    };
    let inSocket = true, rodsThrough = true, pilots = true, lapped = true;
    for (const s of [-1, 1]) {
      const pieces = railSolid(s);
      for (const q of pieces) if (meets(q, upper)) inSocket = false;
      if (pieces.length === 2 && meets(pieces[0], pieces[1])) lapped = false;
      const t = P.RAIL.inner + P.SOCKET.screwAt, sx = vx + t * Math.cos(hh * Math.PI / 180), sy = s * t * Math.sin(hh * Math.PI / 180);
      const screw = line([sx, sy, zr - P.RAIL.h / 2 + 0.5], [sx, sy, zr + 30], 1.1);
      if (pieces.some((q) => meets(q, screw)) || meets(upper, screw)) pilots = false;
      for (const r of CR.rodsOf(c).filter((q) => q.side === s)) {
        const rod = line([vx + r.x, r.y, zr - 20], [vx + r.x, r.y, zr + 20], CR.ROD.d / 2 - 0.02);
        if (pieces.some((q) => meets(q, rod)) || meets(upper, rod)) rodsThrough = false;
      }
    }
    truth(`${size}: each rail sits in its socket without touching the post`, inSocket);
    truth(`${size}: the block's screw goes down its hole into the rail's pilot`, pilots);
    truth(`${size}: every reflector rod, where the model has it, passes through its rail's hole and clear of the post's block`, rodsThrough);
    if (!whole) truth(`${size}: the split rail's two pieces lap without overlapping`, lapped);
  }
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
