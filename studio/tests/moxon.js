/*
 * The Moxon rectangle (src/moxon.js), an experimental kind: its solver and its presets.
 *
 *     node tests/moxon.js
 *
 * 1. The general solver (src/crooked.js) against nec2++ on thin wire (0.3 mm, where nec2++ is right), on Moxons from Cebik's
 *    regression: sharp corners, and round ones of 3, 6 and 10 mm (the solver's bend radius, nec2++'s arc a polyline of 12
 *    pieces a corner). The feed's impedance, the gain forward and F/B, at three frequencies.
 * 2. Every preset, made into a design as the app makes it, gives what src/moxon.js says it gives (at "fine").
 * 3. The design as the solver sees it: each rod's length along its curve, the tips' gap and the tails come out as the sizes say.
 * 4. The printed parts (src/moxon-parts.js), each form: they build as solids and fit the owner's 256 mm bed; the wire's groove
 *    is open all along the wire's path and closed beside it, its mouth narrower than the wire; the jig's wall, posts and rails
 *    touch the rod as it lies and bends without cutting into it; the gauge is the gap thick; a clip seats a tip in each jaw.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "moxon", "moxon-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, MX = YS.moxon;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };

/** One element's centreline in the xz plane as a polyline: up from the middle, round the corner, along the tail. */
function corner(x0, dir, A, T, r, n) {
  const a = A / 2, half = (s) => {
    const P = [[x0, 0], [x0, s * (a - r)]];
    if (r > 0) for (let i = 1; i <= n; i++) { const t = i / n * Math.PI / 2; P.push([x0 + dir * r * (1 - Math.cos(t)), s * (a - r + r * Math.sin(t))]); }
    P.push([x0 + dir * T, s * a]);
    return P;
  };
  return [half(1), half(-1)];
}

/** nec2++ on a Moxon of sizes m (mm), wire d, corner radius r: the reflector at -H, the driven element at +H, fed in its middle. */
function nec(m, d, r, freqs, seg) {
  const H = (m.B + m.C + m.D) / 2, L = ["CM moxon", "CE"];
  let tag = 0, feed = null;
  [[-H, 1, m.D], [H, -1, m.B]].forEach(([x0, dir, T], ei) => {
    const [up, dn] = corner(x0, dir, m.A, T, r, 12);
    const add = (p, q, fed) => {
      let n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / seg));
      if (fed) n |= 1;
      tag++;
      L.push(`GW ${tag} ${n} ${(p[0] / 1e3).toFixed(7)} 0 ${(p[1] / 1e3).toFixed(7)} ${(q[0] / 1e3).toFixed(7)} 0 ${(q[1] / 1e3).toFixed(7)} ${(d / 2000).toFixed(6)}`);
      if (fed) feed = [tag, (n >> 1) + 1];
    };
    add(dn[1], up[1], ei === 1);
    for (const h of [up, dn]) for (let i = 1; i < h.length - 1; i++) if (Math.hypot(h[i + 1][0] - h[i][0], h[i + 1][1] - h[i][1]) > 1e-6) add(h[i], h[i + 1], false);
  });
  L.push("GE 0", "LD 5 0 0 0 5.8e7", `FR 0 ${freqs.length} 0 0 ${freqs[0]} ${freqs.length > 1 ? freqs[1] - freqs[0] : 0}`, `EX 0 ${feed[0]} ${feed[1]} 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-")), a = path.join(dir, "i.nec"), b = path.join(dir, "o.txt");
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

/** The same Moxon for the solver: two bent rods, as src/moxon.js makes them, with no feed gap (nec2++'s source is one segment). */
function solverDesign(m, d, r) {
  const H = (m.B + m.C + m.D) / 2, cut = 2 * (2 - Math.PI / 2) * r;
  const bend = (az) => (r > 0 ? { deg: 90, az, from: m.A / 2 - r, radius: r } : { deg: 90, az, from: m.A / 2 });
  return { f0: 910.525, feed: 1, gap: 0, z0: 50, material: "copper", endCap: 0, boomFace: 0, elements: [
    { x: -H, L: m.A + 2 * m.D - cut, d, crook: { upper: bend(0), lower: bend(0) } },
    { x: H, L: m.A + 2 * m.B - cut, d, crook: { upper: bend(180), lower: bend(180) } }] };
}

console.log("1. The solver against nec2++ on thin wire (0.3 mm), sharp and round corners");
if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else {
  // Cebik's regression for 0.3 mm at 910.525 MHz; the frequencies evenly spaced, as nec2++'s FR card steps them
  const m = { A: 118.87, B: 16.58, C: 4.68, D: 22.63 }, F = [900.525, 910.525, 920.525];
  for (const r of [0, 3, 6, 10]) {
    const n = nec(m, 0.3, r, F, 0.75), s = YS.sweep(solverDesign(m, 0.3, r), F, { quality: "normal", level: 1 });
    F.forEach((f, i) => {
      const a = s[i], b = n[i], tol = Math.max(1.5, 0.03 * Math.hypot(b.z[0], b.z[1]));
      truth(`corner ${r ? r + " mm round" : "sharp"}, ${f} MHz: R, X, gain and F/B as nec2++'s`,
        Math.abs(a.z[0] - b.z[0]) < tol && Math.abs(a.z[1] - b.z[1]) < tol && Math.abs(a.gainDbi - b.g) < 0.08 && Math.abs(a.fb - b.fb) < Math.max(1.5, 0.08 * b.fb),
        `solver ${a.z[0].toFixed(1)}${a.z[1] < 0 ? "" : "+"}${a.z[1].toFixed(1)}j ${a.gainDbi.toFixed(2)} dBi F/B ${a.fb.toFixed(1)}, nec2++ ${b.z[0].toFixed(1)}${b.z[1] < 0 ? "" : "+"}${b.z[1].toFixed(1)}j ${b.g.toFixed(2)} dBi F/B ${b.fb.toFixed(1)}`);
    });
  }
}

console.log("2. Each preset gives what src/moxon.js says, on a 42 mm mast and with none");
const F0 = MX.F_REF, band = [F0 * 0.992, F0 * 1.008];
for (const form of Object.keys(MX.FORMS)) {
  const p = MX.PRESETS[form];
  for (const [md, want] of [[42, p], [0, p.noMast]]) {
    const d = YS.makeDesign(MX.make({ form, mastD: md })), fsw = [band[0], (band[0] + F0) / 2, F0, (band[1] + F0) / 2, band[1]];
    const rows = YS.sweep(YS.toSolver(d), fsw, { quality: "fine", level: 1 }), at = rows[2], w = Math.max(...rows.map((r) => swrOf(r.z)));
    truth(`${form}, ${md ? md + " mm mast" : "no mast"}: gain, F/B and SWR over the band`,
      Math.abs(at.gainDbi - want.gain) < 0.03 && Math.abs(Math.min(at.fb, 25) - Math.min(want.fb, 25)) < 0.6 && w <= want.swrBand + 0.02,
      `${at.gainDbi.toFixed(2)} dBi (says ${want.gain}), F/B ${at.fb.toFixed(1)} (says ${want.fb}), worst SWR ${w.toFixed(2)} (says ${want.swrBand})`);
  }
}

console.log("3. The rods as the solver sees them");
for (const form of Object.keys(MX.FORMS)) {
  const d = YS.makeDesign(MX.make({ form })), s = YS.toSolver(d), sys = YS.crooked.prepare(s, { quality: "normal" }), m = d.moxon;
  const tipOf = (rod) => [rod.p[0], rod.p[2], rod.p[3 * rod.M], rod.p[3 * rod.M + 2]];      // x, z of both ends
  const [rf, dr] = sys.rods, a = tipOf(rf), b = tipOf(dr);
  // the solver models a flat end as a little longer than the bare tube (solver.js, checked by tests/validate.js on straight
  // rods), so its tips stand ext further out than the rod's: the gap it solves is C less both
  const ext = (r, L) => (r.s[r.M] - r.s[0] - L) / 2, e2 = ext(rf, d.elements[0].L) + ext(dr, d.elements[1].L);
  truth(`${form}: the tips are C apart, less the flat ends' allowance (${e2.toFixed(2)} mm)`, Math.abs(Math.abs(b[2] - a[2]) + e2 - m.C) < 0.1 && Math.abs(Math.abs(b[0] - a[0]) + e2 - m.C) < 0.1,
    `${Math.abs(b[2] - a[2]).toFixed(2)} and ${Math.abs(b[0] - a[0]).toFixed(2)} mm, C ${m.C}`);
  const top = (rod) => { let z = -Infinity; for (let i = 0; i <= rod.M; i++) z = Math.max(z, rod.p[3 * i + 2]); return z; };
  truth(`${form}: the width corner to corner is A`, Math.abs(2 * top(rf) - m.A) < 0.2 && Math.abs(2 * top(dr) - m.A) < 0.2, `${(2 * top(rf)).toFixed(2)} and ${(2 * top(dr)).toFixed(2)} mm, A ${m.A}`);
  const along = (rod) => rod.d.reduce((x, y) => x + y, 0);
  truth(`${form}: each rod follows its curve (chords within 0.1 mm of its length), cut length plus the ends' allowance`,
    Math.abs(along(rf) - (rf.s[rf.M] - rf.s[0])) < 0.1 && Math.abs(along(dr) - (dr.s[dr.M] - dr.s[0])) < 0.1 && ext(rf, d.elements[0].L) > 0 && ext(rf, d.elements[0].L) < 0.25 * d.elements[0].d,
    `${along(rf).toFixed(2)} along the chords, cut ${d.elements[0].L} mm, ${ext(rf, d.elements[0].L).toFixed(2)} mm more at each end`);
}
(async () => {
  console.log("4. The printed parts");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (p) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t of p.mesh.t) for (const c of t) { const key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  /** Whether a little cube (side q mm) centred at p touches the solid. */
  const hits = (S, p, q = 0.3) => { const c = Manifold.cube([q, q, q], true).translate(p), v = S.intersect(c).volume(); c.delete(); return v > 1e-6; };
  const BED = { x: 256, y: 256, z: 256 };
  for (const form of Object.keys(MX.FORMS)) {
    const d = YS.makeDesign(MX.make({ form })), m = d.moxon, R = YS.MOXON_PARTS.build(wasm, d, { mount: "mast", bed: BED, clip: true }), P = YS.MOXON_PARTS.build(wasm, d, { mount: "mast", bed: BED, clip: true, inPlace: true });
    truth(`${form}: every part is one solid and fits the bed`, R.parts.every((p) => p.volume > 0 && p.place && p.place.fits), R.parts.map((p) => `${p.name} ${p.size.map((v) => v.toFixed(0)).join("x")}`).join("; "));
    const els = d.elements.slice().sort((a, b) => a.x - b.x), rod = els[0].d;
    {
      // every element's whole path as a wire a little thinner than it is, fed gap and all: nothing of the boom in its way. (The wire
      // form's plate once closed its holes' ends at the boom's sides, and the checks of the groove alone passed.)
      const B = solidOf(P.parts.find((p) => p.id === "boom")), xb = els[0].x - P.plan.sizes.room;
      let worst = 0, at0 = "";
      for (const e of els) {
        const at = MX.pointAt(d, e), n = Math.ceil(e.L / 1.5), pts = [];
        for (let i = 0; i <= n; i++) { const q = at(-e.L / 2 + 0.3 + (e.L - 0.6) * i / n); pts.push([q.x - xb, 0, q.z]); }
        for (let i = 0; i < n; i++) {
          const [p0, p1] = [pts[i], pts[i + 1]], len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), ry = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]) * 180 / Math.PI;
          const c = Manifold.cylinder(len, rod / 2 - 0.05, rod / 2 - 0.05, 24).rotate([0, ry, 0]).translate(p0), v = B.intersect(c).volume();
          if (v > worst) { worst = v; at0 = `${e.name || e.type} at x ${p0[0].toFixed(1)}, z ${p0[2].toFixed(1)}`; }
        }
      }
      truth(`${form}: each ${form} goes all the way along its path, through the boom, with nothing in its way`, worst < 0.02, worst < 0.02 ? "clear" : `${worst.toFixed(2)} mm3 of plastic, ${at0}`);
      truth(`${form}: the boom is one piece, with no closed hollows and no crumbs`, B.decompose().length === 1, `${B.decompose().length} piece(s)`);
      B.delete();
    }
    if (form === "wire") {
      const S = solidOf(P.parts.find((p) => p.id === "boom")), x0 = els[0].x - P.plan.sizes.room, zt = 19.15;      // the rods stand this much further from the mount
      let open = 0, shut = 0, mouth = 0, n = 0;
      for (const e of els) {
        const at = MX.pointAt(d, e);
        for (let s = -e.L / 2; s <= e.L / 2; s += 3) {
          const p = at(s);
          if (Math.abs(p.z) < zt + 2) continue;
          n++;
          const nx = p.tz, nz = -p.tx;      // square to the wire, in the plate's plane
          if (!hits(S, [p.x - x0, 0, p.z], 0.25)) open++;                                                          // the wire's room is empty
          if (hits(S, [p.x - x0 + nx * (rod / 2 + 1.2), 0, p.z + nz * (rod / 2 + 1.2)], 0.25) && hits(S, [p.x - x0 - nx * (rod / 2 + 1.2), 0, p.z - nz * (rod / 2 + 1.2)], 0.25)) shut++;   // walls each side
          if (hits(S, [p.x - x0 + nx * (rod / 2 - 0.02), rod / 2 + 0.2, p.z + nz * (rod / 2 - 0.02)], 0.03)) mouth++;   // the mouth's lip over the wire's edge
        }
      }
      truth("wire: the groove is open all along the wire's path", open === n, `${open} of ${n} points`);
      truth("wire: and walled each side", shut === n, `${shut} of ${n}`);
      truth("wire: its mouth is narrower than the wire, so it snaps in", mouth === n, `${mouth} of ${n}`);
      S.delete();
    } else {
      // the jig, in its own frame (u along the rod from its middle, v the way its tail turns), the rod bent through every angle on it
      const MP = YS.MOXON_PARTS, half = MP.boomHalfOf(P.plan), S = MP.jigSizes(d, half), J = solidOf(P.parts.find((p) => p.id === "bending_jig")), z = S.plate + rod / 2, a = m.A / 2, r = m.r;
      const tube = (pts) => {
        const c = [];
        pts.slice(1).forEach((q, i) => {
          const p = pts[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          c.push(Manifold.cylinder(L, rod / 2 - 0.02, rod / 2 - 0.02, 24).rotate([0, 90, 0]).rotate([0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI]).translate([p[0], p[1], z]));
        });
        return Manifold.union(c);
      };
      /* one end of an element, its tail t long, bent through deg so far: the rod's end moves as it wraps round the post */
      const end = (sg, deg, t) => {
        const A = deg * Math.PI / 180, pts = [], left = t - r + r * (Math.PI / 2 - A);
        for (let i = 0; i <= 16; i++) { const q = A * i / 16; pts.push([sg * (a - r + r * Math.sin(q)), r - r * Math.cos(q)]); }
        const p = pts[pts.length - 1];
        return pts.concat([[p[0] + sg * Math.cos(A) * left, p[1] + Math.sin(A) * left]]);
      };
      const into = (pts) => tube(pts).intersect(J).volume();
      const reflector = (deg) => end(-1, 90, m.D).reverse().concat(end(1, deg, m.D)), drivenHalf = (deg) => [[d.gap / 2, 0]].concat(end(1, deg, m.B));
      const angles = [0, 5, 15, 30, 45, 60, 75, 85, 90, 93];
      const hit = angles.filter((q) => into(reflector(q)) > 0.05 || into(drivenHalf(q)) > 0.05);
      truth("rod: each tail swings from straight to past square on the jig with nothing in its way", !hit.length, hit.length ? `stopped at ${hit.join(", ")} degrees` : `0 to ${angles[angles.length - 1]} degrees`);
      truth("rod: and the rail stops it a few degrees past", into(reflector(97)) > 0.05 && into(drivenHalf(97)) > 0.05);
      const touch = (u, v, du, dv) => hits(J, [u + du * (rod / 2 + 0.5), v + dv * (rod / 2 + 0.5), z], 0.3);
      truth("rod: it lies against the wall at its back, the post inside the bend, and nothing at its front before the post",
        touch(S.from + 1, 0, 0, -1) && touch(a - r - 1, 0, 0, -1) && touch(a - r, 0, 0, 1) && !touch((S.from + a - r) / 2, 0, 0, 1), `the wall ${S.wall.toFixed(1)} mm long`);
      // the marks: where the straight end goes (half the element from its middle), and where the bent tip comes
      const els2 = d.elements, open = (p) => !hits(J, p, 0.2), marks = S.marks.map(([name, t, at]) => {
        const e = els2.find((q) => q.type === (name === "REF" ? "reflector" : "driven")), v = rod / 2 + 1, top = S.top - 0.2, u = a - r - 1;
        return Math.abs(at - e.L / 2) < 0.06 && open([at, v, S.plate - 0.2]) && open([at, -v, S.plate - 0.2]) && !open([at + 0.8, v, S.plate - 0.2]) && !open([at - 0.8, v, S.plate - 0.2])
          && open([u, t, top]) && !open([u, t + 0.8, top]) && !open([u, t - 0.8, top]);
      });
      truth("rod: its lines are half of each element from its middle, and its grooves at the tips", marks.every(Boolean), S.marks.map(([n, t, at]) => `${n} ${at.toFixed(2)}, tip ${t}`).join("; "));
      // the second bend: the boom hangs on the reflector beside the jig, its x along v, its height along u
      const x0 = P.plan.rods[0].x, slid = Math.min(0, S.from - MP.JIG.clear - half);
      const B = solidOf(P.parts.find((p) => p.id === "boom")).translate([-x0, 0, 0]).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, z, 1]).translate([slid, 0, 0]);
      truth("rod: the boom on the reflector clears the jig and the table while its second end is bent", B.intersect(J).volume() < 1e-6 && B.boundingBox().min[2] > 0.3 && B.boundingBox().min[0] > -(a - r), `${B.boundingBox().min[2].toFixed(1)} mm over the table`);
      truth("rod: a post for one M3 x 16: its head on top, its nut underneath", Math.abs(S.top - 16.4) < 0.01 && open([a - r, r, 8]) && open([a - r + 2.6, r, 1]) && !open([a - r + 2.6, r, 4]));
      B.delete();
      // and a Moxon too small for its boom is refused, not made with its bends inside it
      const small = (f) => { try { MP.build(wasm, YS.makeDesign(MX.make({ form, f0: f })), { mount: "none", bed: BED }); return ""; } catch (e) { return e.message; } };
      truth("rod: one too small for its boom is refused, in words", /too small for its printed boom/.test(small(2440)) && !small(1296), small(2440));
      const on = YS.MOXON_PARTS.build(wasm, d, { mount: "none", bed: BED, lengths: true, screws: true, allowance: 4 }).plan.lengths.labels.map((l) => l.text).sort(), want = MX.cutRows(d).flatMap((q) => (q.role === "driven" ? Array(2).fill(((q.L - d.gap) / 2).toFixed(1)) : [q.L.toFixed(1)])).sort();
      truth("rod: the lengths written on the boom are the cut list's, whatever trimming allowance a Yagi is given", on.join() === want.join(), `${on.join(", ")}; to cut ${want.join(", ")}`);
      const G = R.parts.find((p) => p.id === "gap_gauge");
      truth("rod: the gauge is the gap thick", Math.abs(G.size[2] - m.C) < 0.01, `${G.size[2].toFixed(2)} mm, C ${m.C}`);
      const K = solidOf(P.parts.find((p) => p.id === "tip_clip"));
      truth("rod: each clip jaw has room for a tip, the gap between them empty", !hits(K, [-(m.C / 2 + 3), 0, 0], 0.5) && !hits(K, [m.C / 2 + 3, 0, 0], 0.5) && hits(K, [-(m.C / 2 + 3), 0, rod / 2 + 0.9], 0.3) && !hits(K, [0, 0, 0], 0.5));
      J.delete(); K.delete();
    }
  }
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
