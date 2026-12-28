/*
 * The biquad (src/biquad.js), an experimental kind: its solver, its presets and its parts.
 *
 *     node tests/biquad.js            (a few minutes: nec2++ needs fine segments on the feed's two-wire lead-ins)
 *
 * 1. The general solver's biquad (two closed diamonds, each fed alike, their shared feed stub as two touching wires of radius
 *    a / sqrt 2) against nec2++ with the real junction (one feed wire, both diamonds joined to its ends), on thin wire (0.3 mm)
 *    in front of the big reflector: both feeds, at three frequencies: the feed's impedance, the gain forward and F/B. nec2++
 *    settles only with segments well under the lead-ins' 6 mm spacing (0.4 mm here; at 1 mm its gain is 0.2 dB low).
 * 2. Every size and feed's preset, made into a design as the app makes it, gives what src/biquad.js says it gives.
 * 3. The design: the rods half a pitch off the middle; the diamonds mirror images; the cut list's wire the bent centreline's length.
 * 4. The printed parts (src/biquad-parts.js), for each feed: each one solid and on the owner's 256 mm bed; in place, the wire
 *    clear of the arm (through its holes, into the window), the spreader's clips holding the far tips and the spreader clear
 *    of the arm and the wire, the post clear of the arm and of the reflector's rods, the rods through the rails, the window's
 *    cap in its window, and the coax's tunnel open from the window out of the arm's side, ahead of the mount.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "corner", "corner-parts", "biquad", "biquad-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, BQ = YS.biquad;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const ONLY = process.argv[2];      // "solver" (parts 1 to 3) or "parts" (part 4), to run the two side by side; both without it
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };
const KEYS = []; for (const s of Object.keys(BQ.SIZES)) for (const f of Object.keys(BQ.FEEDS)) KEYS.push([s, f]);

/** A biquad in nec2++: one feed wire across the gap, the stubs above and below it, both diamonds joined to their ends, the rods. */
function nec(b, d, freqs, seg, rodSeg) {
  const L = ["CM biquad", "CE"];
  let w = 0;
  const gw = (A, B, dd, n) => {
    w++;
    n = n || Math.max(1, Math.round(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / seg));
    L.push(`GW ${w} ${n} ${A.map((v) => (v / 1e3).toFixed(7)).join(" ")} ${B.map((v) => (v / 1e3).toFixed(7)).join(" ")} ${(dd / 2000).toFixed(6)}`);
    return w;
  };
  const g = 1.5, x = b.S;
  if (b.t > g) { gw([x, 0, g], [x, 0, b.t], d); gw([x, 0, -b.t], [x, 0, -g], d); }
  const feed = gw([x, 0, -g], [x, 0, g], d, 3);
  for (const sg of [1, -1]) { const P = BQ.diamond(b, sg, 0); for (let k = 0; k + 1 < P.length; k++) gw(P[k], P[k + 1], d); }
  for (const y of BQ.rodsOf(b)) gw([0, y, -b.H / 2], [0, y, b.H / 2], d, Math.round(b.H / rodSeg));
  L.push("GE 0", `FR 0 ${freqs.length} 0 0 ${freqs[0]} ${freqs.length > 1 ? freqs[1] - freqs[0] : 0}`, `EX 0 ${feed} 2 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bq-")), a = path.join(dir, "i.nec"), o = path.join(dir, "o.txt");
  fs.writeFileSync(a, L.join("\n") + "\n");
  cp.execFileSync(NEC_EXE, ["-i" + a, "-o" + o]);
  const t = fs.readFileSync(o, "utf8"), out = [];
  let from = 0;
  for (const f of freqs) {
    const i = t.indexOf("ANTENNA INPUT PARAMETERS", from), q = t.slice(t.indexOf("(WATTS)", i)).split("\n")[1].trim().split(/\s+/);
    const j = t.indexOf("RADIATION PATTERNS", i), rows = t.slice(j).split("\n").slice(0, 12).map((l) => l.trim().split(/\s+/)).filter((r) => r.length > 5 && isFinite(+r[0]) && isFinite(+r[4]));
    from = j + 10;
    out.push({ f, z: [+q[6], +q[7]], g: +rows[0][4], fb: +rows[0][4] - +rows[1][4] });
  }
  return out;
}

console.log("1. The solver's biquad against nec2++ on thin wire (0.3 mm), the real junction in nec2++");
if (process.env.SKIP_NEC || ONLY === "parts") console.log("skip  " + (ONLY === "parts" ? "only the parts" : "SKIP_NEC is set"));
else if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else {
  const F = [895.525, 910.525, 925.525], d = 0.3;
  for (const feed of Object.keys(BQ.FEEDS)) {
    const p = BQ.PRESETS["big-" + feed], fd = BQ.FEEDS[feed], z = BQ.SIZES.big;
    const b = { side: p.side, S: p.S, t: fd.t, u: fd.u, W: z.W, H: z.H, sp: z.sp, radius: 0 };
    const n = nec(b, d, F, 0.4, 4);
    const a2 = d / 2 / Math.SQRT2, loop = (sg) => ({ x: b.S, L: b.side, d, material: "perfect", fold: { path: [[b.S, sg * a2, 0]].concat(BQ.diamond(b, sg, a2)), radius: 0, runA: a2 } });
    const design = { f0: 910.525, feed: 0, feeds: [0, 1], gap: 3, z0: 50, material: "perfect", boomFace: 0, feedWire: 0, coil: 0,
      elements: [loop(1), loop(-1)].concat(BQ.rodsOf(b).map((y) => ({ x: 0, y, L: b.H, d, material: "perfect", crook: { shift: 0 } }))) };
    const s = YS.sweep(design, F, { quality: "normal", level: 1 });
    F.forEach((f, i) => {
      // gain within 0.06 dB; on the upright feed 0.1: its 39 mm shared stub, as two touching thin wires, reads 0.07 dB low against
      // nec2++ settled (9.11 dBi at 0.6, 0.4 and 0.25 mm segments, 2026-12-10), while R, X and F/B agree
      const A = s[i], B = n[i], tol = Math.max(1.5, 0.03 * Math.hypot(B.z[0], B.z[1])), gtol = feed === "upright" ? 0.1 : 0.06;
      truth(`${feed} feed, ${f} MHz: R, X, gain and F/B as nec2++'s`,
        Math.abs(A.z[0] - B.z[0]) < tol && Math.abs(A.z[1] - B.z[1]) < tol && Math.abs(A.gainDbi - B.g) < gtol && Math.abs(A.fb - B.fb) < Math.max(1, 0.05 * B.fb),
        `solver ${A.z[0].toFixed(1)}${A.z[1] < 0 ? "" : "+"}${A.z[1].toFixed(1)}j ${A.gainDbi.toFixed(2)} dBi F/B ${A.fb.toFixed(1)}, nec2++ ${B.z[0].toFixed(1)}${B.z[1] < 0 ? "" : "+"}${B.z[1].toFixed(1)}j ${B.g.toFixed(2)} dBi F/B ${B.fb.toFixed(1)}`);
    });
  }
}

console.log("2. Each preset gives what src/biquad.js says, on a 42 mm mast and with none");
const F0 = BQ.F_REF, band = [F0 * 0.992, F0 * 1.008];
for (const [size, feed] of ONLY === "parts" ? [] : KEYS) {
  const p = BQ.PRESETS[size + "-" + feed];
  if (!p || p.gain === undefined) { truth(`${size}, ${feed}: tuned (tests/biquad_presets.js)`, false, "no figures yet"); continue; }
  for (const [md, want] of [[42, p], [0, p.noMast]]) {
    const d = YS.makeDesign(BQ.make({ size, feed, mastD: md })), fsw = [band[0], (band[0] + F0) / 2, F0, (band[1] + F0) / 2, band[1]];
    const rows = YS.sweep(YS.toSolver(d), fsw, { quality: "normal", level: 1 }), at = rows[2], w = Math.max(...rows.map((r) => swrOf(r.z)));
    truth(`${size}, ${feed}, ${md ? md + " mm mast" : "no mast"}: gain, F/B and SWR over the band`,
      Math.abs(at.gainDbi - want.gain) < 0.03 && Math.abs(Math.min(at.fb, 25) - Math.min(want.fb, 25)) < 0.6 && w <= want.swrBand + 0.02,
      `${at.gainDbi.toFixed(2)} dBi (says ${want.gain}), F/B ${at.fb.toFixed(1)} (says ${want.fb}), worst SWR ${w.toFixed(2)} (says ${want.swrBand})`);
  }
}

console.log("3. The design");
for (const [size, feed] of ONLY === "parts" ? [] : KEYS) {
  const d = YS.makeDesign(BQ.make({ size, feed })), b = d.biquad, ys = BQ.rodsOf(b), s = YS.toSolver(d);
  truth(`${size}, ${feed}: the rods ${b.sp} mm apart, half a pitch off the middle, none past half the width`,
    ys.every((y, i) => i === 0 || Math.abs(y - ys[i - 1] - b.sp) < 1e-9) && Math.abs(ys[ys.length / 2] - b.sp / 2) < 1e-9 && Math.max(...ys) <= b.W / 2 + 1e-6, `${ys.length} rods`);
  const L = s.elements[0].fold.path, R = s.elements[1].fold.path;
  truth(`${size}, ${feed}: the two diamonds mirror images, both fed`, s.feeds.join() === "0,1" && L.length === R.length && L.every((p, i) => Math.abs(p[1] + R[i][1]) < 1e-9 && p[2] === R[i][2] && p[0] === R[i][0]));
  const P = BQ.bentPath(BQ.diamond(b, 1, 0), b.radius, 60), len = (Q) => Q.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - Q[i][0], q[1] - Q[i][1], q[2] - Q[i][2]), 0);
  const rows = BQ.cutRows(d), main = rows.find((r) => r.name === "Diamond");
  truth(`${size}, ${feed}: the diamond's wire to cut is its bent centreline's length`, Math.abs(main.L - len(P)) < 0.1, `${main.L} mm`);
}

(async () => {
  if (ONLY === "solver") { console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0); }
  console.log("4. The printed parts");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  // map: a move of the part; flip: it's a mirror image, so each triangle's corners go the other way round to face outward
  const solidOf = (mesh, map, flip) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t0 of mesh.t) for (const c0 of (flip ? t0.slice().reverse() : t0)) { const c = map ? map(c0) : c0, key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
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
  const BED = { x: 256, y: 256, z: 256 }, P = YS.BIQUAD_PARTS;
  for (const [size, feed] of [["big", "flat"], ["big", "upright"], ["small", "flat"], ["small", "upright"]]) {
    const d = YS.makeDesign(BQ.make({ size, feed })), b = d.biquad, wd = d.elements[0].d, X = BQ.REFL_IN;
    const R = P.build(wasm, d, { mount: "mast", bed: BED, nut: "hex" });
    truth(`${size}, ${feed}: every part is one solid and fits the bed`, R.parts.every((p) => p.volume > 0 && p.genus >= 0 && p.place && p.place.fits), R.parts.map((p) => `${p.name} ${p.size.map((v) => v.toFixed(0)).join("x")}`).join("; "));
    const I = P.build(wasm, d, { mount: "none", bed: BED, inPlace: true });
    const get = (id) => I.parts.find((p) => p.id === id);
    const arm = solidOf(get("arm").mesh);
    // the wire where the model has it, in the arm's frame (x + REFL_IN): each diamond, and on the upright feed its stubs
    const wireAt = (r) => {
      const ts = [1, -1].map((sg) => tube(BQ.bentPath(BQ.diamond(b, sg, 0), b.radius, 8).map((p) => [p[0] + X, p[1], p[2]]), r));
      if (feed === "upright") for (const s of [1, -1]) ts.push(line([b.S + X, 0, s * 1.5], [b.S + X, 0, s * b.t], r));
      return Manifold.union(ts);
    };
    const wire = wireAt(wd / 2 - 0.03);
    truth(`${size}, ${feed}: the wire clear of the arm, through its holes into the window`, !meets(wire, arm), meets(wire, arm) ? `${wire.intersect(arm).volume().toFixed(2)} mm3 in the plastic` : "");
    // the spreader: the +y half as made, the -y half its mirror image (the same part turned over)
    const sp1 = solidOf(get("spreader").mesh), sp2 = solidOf(get("spreader").mesh, ([x, y, z]) => [x, -y, z], true);
    const sps = Manifold.union([sp1, sp2]);
    truth(`${size}, ${feed}: the spreader's halves clear of the arm (in their sockets) and of the wire`, !meets(sps, arm) && !meets(sps, wire),
      `${meets(sps, arm) ? "meets the arm " + sps.intersect(arm).volume().toFixed(2) + " mm3 " : ""}${meets(sps, wire) ? "cuts the wire " + sps.intersect(wire).volume().toFixed(2) + " mm3" : ""}`);
    const snug = wireAt(wd / 2 + 0.25);
    truth(`${size}, ${feed}: each clip holds its far tip (the wire within 0.25 mm of the groove)`, meets(sp1, snug) && meets(sp2, snug));
    // the post (upper; the lower is the same turned over about the arm's line) and the rods
    const post = solidOf(get("post").mesh), post2 = solidOf(get("post").mesh, ([x, y, z]) => [x, -y, -z]);
    const rods = Manifold.union(BQ.rodsOf(b).map((y) => line([X, y, -b.H / 2], [X, y, b.H / 2], BQ.ROD.d / 2 - 0.03)));
    truth(`${size}, ${feed}: the posts clear of the arm and of the rods (the first rods through their blocks)`, !meets(post, arm) && !meets(post2, arm) && !meets(post, rods) && !meets(post2, rods),
      ["arm", "rods"].filter((k, i) => meets(post, i ? rods : arm) || meets(post2, i ? rods : arm)).join(", "));
    // the spreader's bar leaves the arm just ahead of the posts' saddles: on both upright arms it ran into them (found 2026-12-27)
    truth(`${size}, ${feed}: the posts clear of the spreader`, !meets(post, sps) && !meets(post2, sps), meets(post, sps) ? `${post.intersect(sps).volume().toFixed(1)} mm3` : "");
    // an M3 through each saddle hole, its head and nut too, clear of everything it passes
    const lay = P.layout(d), z1 = I.plan.sizes.h / 4 - 1, bolts = lay.bolts.map((x) => line([X + x, -30, z1], [X + x, 30, z1], 1.45)), heads = lay.bolts.flatMap((x) => [-1, 1].map((sy) => line([X + x, sy * (I.plan.sizes.w / 2 + 3.3), z1], [X + x, sy * (I.plan.sizes.w / 2 + 6.5), z1], 3.2)));
    truth(`${size}, ${feed}: the posts' bolts straight through saddle and arm, their heads and nuts clear of the spreader and the rods`, bolts.every((m) => !meets(m, post) && !meets(m, arm)) && heads.every((m) => !meets(m, sps) && !meets(m, rods)), lay.bolts.map((x) => x.toFixed(1)).join(" and ") + " mm from the reflector");
    // the hammerhead's underside level with the tail's, so both lie on the bed and nothing hangs over air
    const M0 = P.marks(d, I.plan || R.plan);
    if (feed === "flat") {
      const zs = (lo, hi) => { let m = Infinity; for (const t of get("arm").mesh.t) for (const c of t) if (c[0] >= lo && c[0] <= hi) m = Math.min(m, c[2]); return m; };
      const head = zs(M0.h1, M0.tip), tail = zs(-Infinity, M0.h0 - 30);
      truth(`${size}, ${feed}: the hammerhead's underside is the tail's, on the bed`, Math.abs(head - tail) < 0.01 && Math.abs(tail + M0.arm) < 0.01, `head ${head.toFixed(2)}, tail ${tail.toFixed(2)} mm`);
    }
    // the window's cap: the standard cap, made for a window on the coax's face; on the flat head the window opens downward, on
    // the hammerhead's underside
    const capMap = feed === "flat" ? ([x, y, z]) => [x, z, -y - (M0.arm - M0.wide)] : null, cap = solidOf(get("window_cap").mesh, capMap);
    truth(`${size}, ${feed}: the window's cap in its window, clear of the arm and the wire`, !meets(cap, arm) && !meets(cap, wire) && (feed !== "flat" || Math.abs(cap.boundingBox().min[2] + M0.arm) < 3 && cap.boundingBox().max[2] > -M0.arm), (meets(cap, arm) ? `${cap.intersect(arm).volume().toFixed(2)} mm3 in the arm ` : "") + `z ${cap.boundingBox().min[2].toFixed(2)} to ${cap.boundingBox().max[2].toFixed(2)}, underside ${(-M0.arm).toFixed(2)}`);
    // the coax's tunnel: a 3 mm cable from inside the window along the tunnel's path, clear of the arm
    const T = (I.plan || R.plan).sizes.tunnel, M = P.marks(d, I.plan || R.plan);
    const run = P.tunnelPath(T, M.w0).slice(1);
    const coax = tube(run, 1.45);
    // (a path that isn't numbers makes no solid, and an empty one meets nothing: this passed with no tunnel at all, 2026-12-23)
    truth(`${size}, ${feed}: and the coax clear of the posts as it comes out`, !meets(tube(run, 1.25), post) && !meets(tube(run, 1.25), post2));
    truth(`${size}, ${feed}: the coax's tunnel open from the window out of the arm's side, ahead of the mount`, coax.volume() > 100 && T.level && T.open > -4 && !meets(coax, arm), meets(coax, arm) ? `${coax.intersect(arm).volume().toFixed(2)} mm3 blocked` : "");
  }
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
