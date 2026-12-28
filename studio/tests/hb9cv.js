/*
 * The HB9CV (src/hb9cv.js), an experimental kind: its solver, its preset and its parts.
 *
 *     node tests/hb9cv.js            (about a minute)
 *
 * 1. The general solver's phasing line (crooked.js design.phasing: each rod solved fed alone, the line's equations joining
 *    them) against nec2++'s TL card, on thin wire (1 mm, 1 mm segments, where nec2++ has settled): the HB9CV's own crossed 50
 *    ohm line with a velocity factor, and a straight 100 ohm line in air, at three frequencies: the feed's impedance, the gain
 *    forward and F/B.
 * 2. The preset, made into a design as the app makes it, gives what src/hb9cv.js says it gives, on a 42 mm mast and with none.
 * 3. The network's sense: the antenna's admittance matrix is reciprocal; uncrossed, the same line sends the beam backward; the
 *    line's loss costs about what its length says; the cut list's halves are each rod less its gap, halved.
 * 4. The printed parts (src/hb9cv-parts.js): each one solid and on the owner's 256 mm bed; in place, every half rod clear of
 *    the boom (through its hole into its window), both windows open at the gaps, the line's way from window to window open,
 *    and the coax's tunnel open from the front window, across the rear one beside its joint, and out of the boom's side.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "hb9cv", "hb9cv-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, H = YS.hb9cv;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const swrOf = (z) => { const g = Math.hypot(z[0] - 50, z[1]) / Math.hypot(z[0] + 50, z[1]); return (1 + g) / (1 - g); };

/** Two rods in nec2++, the front fed at its middle segment, a TL card from there to the rear rod's middle (z0 < 0: crossed). */
function nec(c, freqs, seg) {
  const n = (L) => { const k = Math.max(3, Math.round(L / seg)); return k % 2 ? k : k + 1; };
  const nr = n(c.Lr), nf = n(c.Lf);
  const L = ["CM hb9cv", "CE",
    `GW 1 ${nr} 0 0 ${(-c.Lr / 2e3).toFixed(7)} 0 0 ${(c.Lr / 2e3).toFixed(7)} ${(c.d / 2000).toFixed(6)}`,
    `GW 2 ${nf} ${(c.s / 1e3).toFixed(7)} 0 ${(-c.Lf / 2e3).toFixed(7)} ${(c.s / 1e3).toFixed(7)} 0 ${(c.Lf / 2e3).toFixed(7)} ${(c.d / 2000).toFixed(6)}`,
    "GE 0", `TL 2 ${(nf + 1) / 2} 1 ${(nr + 1) / 2} ${c.crossed ? -c.z0 : c.z0} ${(c.line / c.vf / 1e3).toFixed(7)} 0 0 0 0`,
    `FR 0 ${freqs.length} 0 0 ${freqs[0]} ${freqs.length > 1 ? freqs[1] - freqs[0] : 0}`, `EX 0 2 ${(nf + 1) / 2} 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN"];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hb-")), a = path.join(dir, "i.nec"), o = path.join(dir, "o.txt");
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
const pair = (c) => ({ f0: 910.525, feed: 1, gap: 0, z0: 50, material: "brass", endCap: 0, feedWire: 0, coil: 0, hairpin: null, seriesC: 0, boomFace: 0,
  elements: [{ x: 0, L: c.Lr, d: c.d, material: "brass" }, { x: c.s, L: c.Lf, d: c.d, material: "brass" }],
  phasing: { to: 0, z0: c.z0, vf: c.vf, loss: c.loss || 0, length: c.line, crossed: c.crossed } });

console.log("1. The solver's phasing line against nec2++'s TL card, on thin wire (1 mm)");
if (process.env.SKIP_NEC) console.log("skip  SKIP_NEC is set");
else if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else {
  const F = [895, 910.525, 926];
  const cases = [
    ["the HB9CV's crossed RG178 line", { d: 1, Lr: 186, Lf: 151, s: 38, line: 48, vf: 0.69, z0: 50, crossed: true }],
    ["a straight 100 ohm line in air", { d: 1, Lr: 160, Lf: 150, s: 40, line: 45, vf: 1, z0: 100, crossed: false }],
  ];
  for (const [name, c] of cases) {
    const n = nec(c, F, 1), s = YS.sweep(pair(c), F, { quality: "normal", level: 1 });
    F.forEach((f, i) => {
      const A = s[i], B = n[i], tol = Math.max(2, 0.04 * Math.hypot(B.z[0], B.z[1]));
      truth(`${name}, ${f} MHz: R, X, gain and F/B as nec2++'s`,
        Math.abs(A.z[0] - B.z[0]) < tol && Math.abs(A.z[1] - B.z[1]) < 1.5 * tol && Math.abs(A.gainDbi - B.g) < 0.15 && Math.abs(A.fb - B.fb) < Math.max(1, 0.06 * Math.abs(B.fb)),
        `solver ${A.z[0].toFixed(1)}${A.z[1] < 0 ? "" : "+"}${A.z[1].toFixed(1)}j ${A.gainDbi.toFixed(2)} dBi F/B ${A.fb.toFixed(1)}, nec2++ ${B.z[0].toFixed(1)}${B.z[1] < 0 ? "" : "+"}${B.z[1].toFixed(1)}j ${B.g.toFixed(2)} dBi F/B ${B.fb.toFixed(1)}`);
    });
  }
}

console.log("2. The preset gives what src/hb9cv.js says, on a 42 mm mast and with none");
const F0 = H.F_REF, band = [F0 * 0.992, F0 * 1.008], p = H.PRESETS.std;
if (p.gain === undefined) truth("tuned (tests/hb9cv_presets.js)", false, "no figures yet");
else for (const [md, want] of [[42, p], [0, p.noMast]]) {
  const d = YS.makeDesign(H.make({ mastD: md })), fsw = [band[0], (band[0] + F0) / 2, F0, (band[1] + F0) / 2, band[1]];
  const rows = YS.sweep(YS.toSolver(d), fsw, { quality: "normal", level: 1 }), at = rows[2], w = Math.max(...rows.map((r) => swrOf(r.z)));
  truth(`${md ? md + " mm mast" : "no mast"}: gain, F/B and SWR over the band`,
    Math.abs(at.gainDbi - want.gain) < 0.03 && Math.abs(Math.min(at.fb, 25) - Math.min(want.fb, 25)) < 0.6 && w <= want.swrBand + 0.02,
    `${at.gainDbi.toFixed(2)} dBi (says ${want.gain}), F/B ${at.fb.toFixed(1)} (says ${want.fb}), worst SWR ${w.toFixed(2)} (says ${want.swrBand})`);
}
{
  const d = YS.makeDesign(H.make({ mastD: 0 })), lo = band[0] - 4.6, hi = band[1] + 4.6;
  const rows = YS.sweep(YS.toSolver(d), [lo, F0, hi], { quality: "normal" }), w = Math.max(...rows.map((r) => swrOf(r.z)));
  truth("no match needed: SWR 1.4 or better 4.6 MHz past each end of the band", w <= Math.max(1.4, p.worstSwr) + 0.01, `worst ${w.toFixed(2)}`);
}

console.log("3. The network's sense");
{
  const d = YS.makeDesign(H.make({ mastD: 0 })), s = YS.toSolver(d), sys = YS.crooked.prepare(s, { quality: "normal" });
  YS.crooked.solve(sys, F0);
  const P = sys.lastPhase, rel = Math.hypot(P.Y12[0] - P.Y21[0], P.Y12[1] - P.Y21[1]) / Math.hypot(...P.Y21);
  truth("the antenna's admittance matrix is reciprocal (Y12 = Y21)", rel < 0.02, `${(100 * rel).toFixed(2)}% apart`);
  const fwd = YS.sweep(s, [F0], { quality: "normal" })[0];
  const un = YS.sweep(Object.assign({}, s, { phasing: Object.assign({}, s.phasing, { crossed: false }) }), [F0], { quality: "normal" })[0];
  truth("uncrossed, the beam turns backward and weakens", un.fb < 0 && un.gainDbi < fwd.gainDbi - 1, `crossed ${fwd.gainDbi.toFixed(2)} dBi F/B ${fwd.fb.toFixed(1)}; uncrossed ${un.gainDbi.toFixed(2)} dBi F/B ${un.fb.toFixed(1)}`);
  const lossless = YS.sweep(Object.assign({}, s, { phasing: Object.assign({}, s.phasing, { loss: 0 }) }), [F0], { quality: "normal" })[0];
  const cost = lossless.gainDbi - fwd.gainDbi, most = H.LINE.loss * d.hb9cv.line / 1000;
  truth("the line's loss costs no more than its length's worth", cost > 0 && cost <= most + 0.01, `${cost.toFixed(3)} dB, the line's own ${most.toFixed(3)} dB`);
  const rows = H.cutRows(d), els = d.elements.slice().sort((a, b) => a.x - b.x);
  truth("the cut list: each rod's two halves, and the line gap to gap", rows.length === 3 && rows[0].count === 2 && Math.abs(rows[0].L - (els[0].L - d.gap) / 2) < 0.06 && Math.abs(rows[1].L - (els[1].L - d.gap) / 2) < 0.06 && rows[2].L === d.hb9cv.line,
    rows.map((r) => `${r.count} x ${r.L}`).join(", "));
}

(async () => {
  console.log("4. The printed parts");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (mesh) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t0 of mesh.t) for (const c of t0) { const key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  const line = (a, b, r) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    const m = Manifold.cylinder(L, r, r, 16);
    const yaw = Math.atan2(d[1], d[0]) * 180 / Math.PI, pitch = Math.acos(Math.max(-1, Math.min(1, d[2] / L))) * 180 / Math.PI;
    return m.rotate([0, pitch, 0]).rotate([0, 0, yaw]).translate(a);
  };
  const tube = (pts, r) => Manifold.union(pts.slice(1).map((q, i) => line(pts[i], q, r)));
  const meets = (A, B) => A.intersect(B).volume() > 1e-3;
  const BED = { x: 256, y: 256, z: 256 }, P = YS.HB9CV_PARTS;
  for (const md of [42, 0]) {
    const d = YS.makeDesign(H.make({ mastD: md }));
    const R = P.build(wasm, d, { mount: "mast", bed: BED, nut: "hex", screws: true });
    truth(`${md ? md + " mm mast" : "no mast"}: every part is one solid and fits the bed`, R.parts.every((q) => q.volume > 0 && q.genus >= 0 && q.place && q.place.fits), R.parts.map((q) => `${q.name} ${q.size.map((v) => v.toFixed(0)).join("x")}`).join("; "));
    truth(`${md ? md + " mm mast" : "no mast"}: a window cap for each rod, and screws for each rod's halves`, R.parts.some((q) => q.id === "window_cap" && /print two/.test(q.name)) && R.plan.taper.drivenScrews && R.plan.rods.every((r) => r.split));
    const I = P.build(wasm, d, { mount: "none", bed: BED, inPlace: true, screws: true }), boom = solidOf(I.parts.find((q) => q.id === "boom").mesh);
    const els = d.elements.slice().sort((a, b) => a.x - b.x).map((e) => Object.assign({}, e, { x: e.x + I.plan.sizes.room })), g = d.gap / 2, rodR = H.ROD.d / 2 - 0.03, T = I.plan.taper;
    const halves = Manifold.union(els.flatMap((e) => [line([e.x, 0, g], [e.x, 0, e.L / 2], rodR), line([e.x, 0, -e.L / 2], [e.x, 0, -g], rodR)]));
    truth(`${md ? md + " mm mast" : "no mast"}: every half rod clear of the boom, through its hole into its window`, !meets(halves, boom), meets(halves, boom) ? `${halves.intersect(boom).volume().toFixed(2)} mm3 in the plastic` : "");
    const gaps = Manifold.union(els.map((e) => Manifold.cube([6, 4, 4], true).translate([e.x, 0, 0])));
    truth(`${md ? md + " mm mast" : "no mast"}: both windows open at the gaps`, !meets(gaps, boom));
    const C = P.CHANNEL, lead = Manifold.union([tube([[els[0].x, C.y, 0], [els[0].x + 3, C.y, C.z], [els[1].x - 3, C.y, C.z], [els[1].x, C.y, 0]], 0.9)]);
    truth(`${md ? md + " mm mast" : "no mast"}: the line's way open from window to window`, !meets(lead, boom), meets(lead, boom) ? `${lead.intersect(boom).volume().toFixed(2)} mm3 blocked` : "");
    // the coax goes back past the rear rod's middle through its window, on the open side of its joint: RG178, 1.8 mm, with 1.5 mm of air
    // between it and the rod, clear of the phasing line above it, and under the cap's plug
    const Tn = I.plan.sizes.tunnel, coax = tube(Tn.pts.slice(1), 0.95), near = Manifold.union(els.slice(0, 1).flatMap((e) => [line([e.x, 0, -20], [e.x, 0, 20], rodR + 1.5)]));
    const plug = Manifold.cube([12, 2.2, T.win]).translate([els[0].x - 6, I.plan.sizes.w / 2 - 2.2, -T.win / 2]);
    truth(`${md ? md + " mm mast" : "no mast"}: the coax's tunnel open from the front window out of the boom's side, clear of the rear joint, the line and the cap`,
      coax.volume() > 50 && Tn.level && !meets(coax, boom) && !meets(coax, near) && !meets(coax, lead) && !meets(coax, plug), `out ${(els[0].x - Tn.x1).toFixed(1)} mm behind the rear rod`);
  }
  {
    const d = YS.makeDesign(YS.hb9cv.make({})), on = YS.HB9CV_PARTS.build(wasm, d, { mount: "none", bed: { x: 256, y: 256, z: 256, corner: true }, lengths: true, screws: true, allowance: 4 }).plan.lengths.labels.map((l) => l.text).sort();
    const want = YS.hb9cv.cutRows(d).filter((r) => r.role !== "line").flatMap((r) => Array(r.count).fill(r.L.toFixed(1))).sort();
    truth("the lengths written on the boom are the cut list's, whatever trimming allowance a Yagi is given", on.join() === want.join(), `${on.join(", ")}; to cut ${want.join(", ")}`);
  }
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
