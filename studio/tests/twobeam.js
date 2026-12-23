/*
 * The two-beam Yagi (src/twobeam.js, src/twobeam-parts.js), an experimental kind: its solver, its presets and its parts.
 *
 *     node tests/twobeam.js
 *
 * 1. The solver against nec2++ on thin wire (0.2 mm rods, where nec2++ is right), on two-beam geometries whose rods are off
 *    one line, so that y reaches the solver: the feed's impedance and the gain toward each arm. And a mast that stops 100 mm
 *    above the boom, which goes to the general solver as a shifted rod (crook.shift on an extra), against nec2++ too.
 * 2. Every preset, made into a design and solved as the app solves it, gives what twobeam.js says it gives.
 * 3. The parts, for each angle's best version: they build as solids; each arm's fork seats on its stub's tongue, held by the V and
 *    free to slide off along its line; the rod holes and the joints' bolts line up; the driven element's hole, its window's way in at the back, and the hub's rods'
 *    holes are clear; everything fits the owner's 256 mm bed.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "twobeam", "twobeam-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, TB = YS.twobeam;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const F0 = 910.525;

/* nec2++ on vertical rods at (x, y), each { x, y, L, d, z0? } in mm, the feed in rod `feed`'s middle; horizon cut at the given azimuths */
function nec(rods, feed, f, azimuths, segs = 121) {
  const L = ["CM two-beam", "CE"];
  rods.forEach((r, i) => {
    const z0 = r.z0 !== undefined ? r.z0 : -r.L / 2, n = r.segs || segs;
    L.push(`GW ${i + 1} ${n} ${(r.x / 1000).toFixed(6)} ${(r.y / 1000).toFixed(6)} ${(z0 / 1000).toFixed(6)} ${(r.x / 1000).toFixed(6)} ${(r.y / 1000).toFixed(6)} ${((z0 + r.L) / 1000).toFixed(6)} ${(r.d / 2000).toFixed(6)}`);
  });
  L.push("GE 0", "LD 5 0 0 0 3.5e7", `FR 0 1 0 0 ${f} 0`, `EX 0 ${feed + 1} ${Math.floor(segs / 2) + 1} 0 1 0`, "RP 0 1 360 1000 90 0 0 1", "EN");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-")), a = path.join(dir, "i.nec"), b = path.join(dir, "o.txt");
  fs.writeFileSync(a, L.join("\n") + "\n");
  cp.execFileSync(NEC_EXE, ["-i" + a, "-o" + b]);
  const t = fs.readFileSync(b, "utf8");
  const blk = t.slice(t.indexOf("ANTENNA INPUT PARAMETERS")), p = blk.slice(blk.indexOf("(WATTS)")).split("\n")[1].trim().split(/\s+/);
  const g = {};
  t.slice(t.indexOf("RADIATION PATTERNS")).split("\n").forEach((line) => { const q = line.trim().split(/\s+/); if (q.length > 5 && isFinite(+q[1]) && isFinite(+q[4])) g[Math.round(+q[1]) % 360] = +q[4] - 2.15; });
  return { z: [+p[6], +p[7]], at: azimuths.map((a2) => g[a2]) };
}

(async () => {
  console.log("1. The solver against nec2++ on thin wire, with rods off one line");
  const haveNec = fs.existsSync(NEC_EXE);
  if (!haveNec) console.log("skip  nec2++ not found at " + NEC_EXE);
  for (const [T, version] of [[90, "bis+yel"], [150, "bis+yel"], [75, "bis"], [180, "bis"]]) {
    const p = TB.PRESETS[T][version];
    // the preset's layout with 0.2 mm rods, each a little longer so that thin rods resonate about where the thick ones do
    const k = 1 + 0.0378 * Math.log10(3.0 / 0.2);
    const rods = TB.rodsFor(p.v, version, T, 1).map((r) => ({ x: r.x, y: r.y, L: r.L * k, d: 0.2, role: r.role }));
    const feed = rods.findIndex((r) => r.role === "driven");
    const design = { f0: F0, feed, gap: 0, z0: 50, material: "aluminium", endCap: 0, elements: rods.map((r) => ({ x: r.x, y: r.y, L: r.L, d: r.d })) };
    const s = YS.sweep(design, [F0], { quality: "reference", level: 1 })[0], sa = s.cuts.h[0] - 2.15, sb = s.cuts.h[T % 360] - 2.15;
    truth(`${T} degrees, ${version}: the two beams come out equal`, Math.abs(sa - sb) < 0.01, `${sa.toFixed(3)} and ${sb.toFixed(3)} dBd`);
    if (!haveNec) continue;
    const n = nec(rods, feed, F0, [0, T % 360]);
    truth(`${T} degrees, ${version}: R and X as nec2++'s`, Math.abs(s.z[0] - n.z[0]) < 1.5 && Math.abs(s.z[1] - n.z[1]) < 1.5, `solver ${s.z.map((v) => v.toFixed(2)).join(", ")}, nec2++ ${n.z.map((v) => v.toFixed(2)).join(", ")} ohm`);
    truth(`${T} degrees, ${version}: gain toward each arm as nec2++'s`, Math.abs(sa - n.at[0]) < 0.08 && Math.abs(sb - n.at[1]) < 0.08, `solver ${sa.toFixed(2)}/${sb.toFixed(2)}, nec2++ ${n.at[0].toFixed(2)}/${n.at[1].toFixed(2)} dBd`);
  }
  if (haveNec) {
    // a mast that stops 100 mm above the boom, 1.9 m long, behind the 90-degree corner: a shifted extra, so the general solver
    const p = TB.PRESETS[90]["bis+yel"], k = 1 + 0.0378 * Math.log10(3.0 / 0.2), h = Math.PI / 4;
    const rods = TB.rodsFor(p.v, "bis+yel", 90, 1).map((r) => ({ x: r.x, y: r.y, L: r.L * k, d: 0.2, role: r.role }));
    const feed = rods.findIndex((r) => r.role === "driven"), md = 150, mast = { x: -md * Math.cos(h), y: -md * Math.sin(h), L: 1900, d: 2 };
    const design = { f0: F0, feed, gap: 0, z0: 50, material: "aluminium", endCap: 0, elements: rods.map((r) => ({ x: r.x, y: r.y, L: r.L, d: r.d })),
      extra: [Object.assign({ material: "aluminium", crook: { shift: 100 - 950 } }, mast)] };
    truth("a mast with crook.shift goes to the general solver", YS.isCrooked(design));
    const s = YS.sweep(design, [F0], { quality: "reference", level: 1 })[0], sa = s.cuts.h[0] - 2.15;
    const n = nec(rods.concat([Object.assign({ z0: 100 - 1900, segs: 61 }, mast)]), feed, F0, [0, 90]);
    truth("the mast stopping above the boom: R, X and gain as nec2++'s", Math.abs(s.z[0] - n.z[0]) < 2 && Math.abs(s.z[1] - n.z[1]) < 2 && Math.abs(sa - n.at[0]) < 0.1,
      `solver ${s.z.map((v) => v.toFixed(2)).join(", ")} ohm ${sa.toFixed(2)} dBd; nec2++ ${n.z.map((v) => v.toFixed(2)).join(", ")} ohm ${n.at[0].toFixed(2)} dBd`);
    const centred = YS.sweep(Object.assign({}, design, { extra: [Object.assign({ material: "aluminium" }, mast)] }), [F0], { quality: "reference", level: 1 })[0];
    truth("and it's not the same as a mast as far above as below", Math.abs(centred.z[0] - s.z[0]) + Math.abs(centred.z[1] - s.z[1]) > 0.2, `centred ${centred.z.map((v) => v.toFixed(2)).join(", ")}`);
  }

  console.log("2. Every preset gives what twobeam.js says, solved as the app solves it");
  for (const T of TB.ANGLES) for (const version of Object.keys(TB.PRESETS[T])) {
    const p = TB.PRESETS[T][version], d = YS.makeDesign(TB.make({ angle: T, version }));
    const rows = YS.sweep(YS.toSolver(d), [907.025, 910.525, 914.025], { quality: "fine", level: 1 });
    const worst = Math.min(...rows.map((r) => Math.min(r.cuts.h[0], r.cuts.h[T % 360]) - 2.15)), swr = Math.max(...rows.map((r) => r.swr));
    truth(`${T} degrees, ${version}: ${p.worst.toFixed(2)} dBd at worst and SWR ${p.swrBand} or better`, worst > p.worst - 0.06 && swr < p.swrBand + 0.06, `${worst.toFixed(2)} dBd, SWR ${swr.toFixed(2)}`);
  }

  console.log("3. The parts, each angle's best version, on the mast clamp");
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (p) => {
    const seen = new Map(), verts = [], tris = [];
    for (const t of p.mesh.t) for (const c of t) { const key = c.join(","); if (!seen.has(key)) { seen.set(key, seen.size); verts.push(...c); } tris.push(seen.get(key)); }
    return new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
  };
  const BED = { x: 256, y: 256, z: 256, corner: true };
  for (const T of TB.ANGLES) {
    const version = TB.bestVersion(T), d = YS.makeDesign(TB.make({ angle: T, version }));
    let R, P;
    const bed = BED;   // the hub's pieces with the stubs are placed by their outline, a cross that fits where its box doesn't
    try { R = YS.TWOBEAM_PARTS.build(wasm, d, { mount: "mast", bed, coupon: false }); P = YS.TWOBEAM_PARTS.build(wasm, d, { mount: "mast", bed, coupon: false, inPlace: true }); }
    catch (e) { truth(`${T} degrees, ${version}: the parts build`, false, e.message); continue; }
    truth(`${T} degrees, ${version}: the parts build as solids`, R.parts.length >= 3, R.parts.map((q) => `${q.id} ${q.size.map((v) => v.toFixed(0)).join("x")}`).join(", "));
    const fit = R.parts.every((q) => q.place && q.place.fits);
    truth(`${T} degrees: every part fits the ${bed.x} mm bed`, fit, R.parts.map((q) => `${q.id} ${q.place && q.place.fits ? q.place.how || "straight" : "DOESN'T FIT"}`).join(", "));
    const hubs = P.parts.filter((q) => q.id.startsWith("hub")), hub = hubs.map(solidOf).reduce((a, b) => a.add(b));
    const armB = solidOf(P.parts.find((q) => q.id === "arm")), armA = solidOf(P.parts.find((q) => q.id === "arm_a"));
    const over = Math.max(Manifold.intersection(hub, armA).volume(), Manifold.intersection(hub, armB).volume(), Manifold.intersection(armA, armB).volume());
    truth(`${T} degrees: the arms seat on their stubs without overlapping the hub or each other`, over < 0.5, `${over.toFixed(3)} mm3`);
    const touch = Manifold.intersection(hub, armB.translate([0, 0, -0.3])).volume();
    truth(`${T} degrees: the joint's V holds each arm down (0.3 mm lower it would overlap the tongue)`, touch > 0.01, `${touch.toFixed(3)} mm3`);
    const ux = Math.cos(P.arms.h), uy = Math.sin(P.arms.h), slide = [2, 10, 30, 60].map((k) => Manifold.intersection(hub, armB.translate([ux * k, uy * k, 0])).volume());
    truth(`${T} degrees: and it slides off its tongue along its own line`, slide.every((v) => v < 0.01), slide.map((v) => v.toFixed(3)).join(" "));
    // rods, from the antenna's frame to the hub's: turned by -T/2 about the driven element, which sits at x = xd
    const A = P.arms, h = A.h, hubXY = (e) => [A.xd + e.x * Math.cos(-h) - e.y * Math.sin(-h), e.x * Math.sin(-h) + e.y * Math.cos(-h)];
    const holes = d.elements.map((e) => { const [x, y] = hubXY(e), m = [hub, armA, armB].map((s) => Manifold.intersection(s, Manifold.cylinder(60, e.d / 2 - 0.05, e.d / 2 - 0.05, 16).translate([x, y, -30])).volume()); return { role: e.role, v: Math.max(...m) }; });
    truth(`${T} degrees: every rod's hole is clear, through the hub or its arm`, holes.every((q) => q.v < 0.05), holes.filter((q) => q.v >= 0.05).map((q) => `${q.role} ${q.v.toFixed(2)}`).join(", "));
    const held = d.elements.map((e) => { const [x, y] = hubXY(e), ring = Manifold.cylinder(10, e.d / 2 + 2, e.d / 2 + 2, 16).subtract(Manifold.cylinder(10, e.d / 2 + 0.2, e.d / 2 + 0.2, 16)).translate([x, y, -5]); return { role: e.role, v: [hub, armA, armB].map((s) => Manifold.intersection(s, ring).volume()).reduce((a, b) => a + b) }; });
    truth(`${T} degrees: and plastic holds each rod around its hole`, held.every((q) => q.v > 20 || q.role === "driven"), held.map((q) => `${q.role} ${q.v.toFixed(0)}`).join(", "));
    // the joint's bolts run across each arm, level, through both prongs and the tongue between them
    const boltV = A.dirs.flatMap((phi) => A.bolts.map((r) => {
      const c = Manifold.cylinder(60, 1.4, 1.4, 16).translate([0, 0, -30]).rotate([90, 0, 0]).rotate([0, 0, phi * 180 / Math.PI]).translate([A.xd + Math.cos(phi) * r, Math.sin(phi) * r, 0]);
      return [hub, armA, armB].map((s2) => Manifold.intersection(s2, c).volume()).reduce((a, b) => a + b);
    }));
    truth(`${T} degrees: the joints' bolt holes line up through fork and tongue`, boltV.every((v) => v < 0.05), boltV.map((v) => v.toFixed(2)).join(" "));
    const phiS = (h + Math.PI) / 2, slot = [10, 20, 30].map((r) => Manifold.intersection(hub, Manifold.cube([2, 2, 4], true).translate([A.xd + Math.cos(phiS) * r, Math.sin(phiS) * r, 0])).volume());
    truth(`${T} degrees: the window's way in at the back is open`, slot.every((v) => v < 0.01), slot.map((v) => v.toFixed(2)).join(" "));
    // the window's caps (the owner's choice, 2026-11-30): a flat chamfer behind arm B, square to the slot, with parts.js's flat cap
    // on it, and a second flat cap on the hub's side where a hairpin's room runs back past the chamfer
    const ch = P.chamfer, open = P.plan.hubOpen, caps = P.parts.filter((q) => /_cap$/.test(q.id));
    truth(`${T} degrees: the chamfer is wide enough for the cap and clear of arm B's fork`, ch && ch.face > 2 * (5.5 + YS.PARTS.CAP.over) && ch.forkRoom >= 0.9, ch ? `face ${ch.face.toFixed(1)} mm, ${ch.D.toFixed(1)} mm from the driven element, ${ch.forkRoom.toFixed(1)} mm clear of the fork` : "none");
    const pinRoom = d.hairpin && d.hairpin.length > 0 && A.xd - P.plan.rods.find((r) => r.driven).winBack < open.faceBack - 1;
    truth(`${T} degrees: ${pinRoom ? "two caps, the chamfer's and the side's over the hairpin" : "one cap, on the chamfer"}`, caps.length === (pinRoom ? 2 : 1) && caps.some((q) => q.id === "window_cap"), caps.map((q) => q.id).join(", "));
    caps.forEach((q) => {
      const c = solidOf(q), dir = q.id === "window_cap" ? [Math.cos(phiS), Math.sin(phiS)] : [0, 1];
      const ov = Manifold.intersection(hub, c).volume(), out = [1, 3, 10].map((k) => Manifold.intersection(hub, c.translate([dir[0] * k, dir[1] * k, 0])).volume());
      truth(`${T} degrees: the ${q.id.replace("_", " ")} sits without overlapping the hub and slides straight out`, ov < 0.05 && out.every((v) => v < 0.01), `${ov.toFixed(3)} mm3; out ${out.map((v) => v.toFixed(3)).join(" ")}`);
      const flat = R.parts.find((r) => r.id === q.id);
      truth(`${T} degrees: and it prints on its lid, ${YS.PARTS.CAP.lid + YS.PARTS.CAP.plugIn} mm tall`, flat && Math.abs(flat.size[2] - (YS.PARTS.CAP.lid + YS.PARTS.CAP.plugIn)) < 0.05, flat ? flat.size.map((v) => v.toFixed(1)).join(" x ") : "missing");
    });
    // sealed: thin rods from the driven element's side out through the slot, and out through the side's opening, all hit the hub or a cap
    const shut = caps.map(solidOf).reduce((a, b) => a.add(b), hub), ns = [-Math.sin(phiS), Math.cos(phiS)], leaks = [];
    for (const s of [-4, -2, 0, 2, 4]) for (const z of [-5, 0, 5]) {
      const L = ch.D + 12, o = [A.xd + 2 * Math.cos(phiS) + s * ns[0], 2 * Math.sin(phiS) + s * ns[1]];
      const rod = Manifold.cube([L, 0.4, 0.4], true).translate([L / 2, 0, 0]).rotate([0, 0, phiS * 180 / Math.PI]).translate([o[0], o[1], z]);
      if (Manifold.intersection(shut, rod).volume() < 0.01) leaks.push(`slot ${s},${z}`);
    }
    if (pinRoom) for (let x = A.xd - P.plan.rods.find((r) => r.driven).winBack + 1; x < open.faceBack - 1; x += 3) for (const z of [-5, 0, 5]) {
      const rod = Manifold.cube([0.4, 20, 0.4], true).translate([x, 3 + 10, z]);
      if (Manifold.intersection(shut, rod).volume() < 0.01) leaks.push(`side ${x.toFixed(0)},${z}`);
    }
    truth(`${T} degrees: with the caps in, the window is shut`, leaks.length === 0, leaks.join(" ") || "no way out");
  }

  // the owner's catches, 2026-11-30, on every version: tails that didn't fit the clamp, a bar and fillets ahead of the driven
  // element where nothing is, a coax tunnel open all the way, and no fillet where the hub stands above the arms
  console.log("4. Every version's hub: its tail, its nose, the coax's tunnel, the fillet along its side");
  for (const T of TB.ANGLES) for (const version of Object.keys(TB.PRESETS[T])) {
    const d = YS.makeDesign(TB.make({ angle: T, version }));
    let P;
    try { P = YS.TWOBEAM_PARTS.build(wasm, d, { mount: "mast", bed: BED, coupon: false, inPlace: true }); } catch (e) { truth(`${T} ${version}: the parts build`, false, e.message); continue; }
    const hub = P.parts.filter((q) => q.id.startsWith("hub")).map(solidOf).reduce((a, b) => a.add(b)), tp = P.plan.taper, A = P.arms, w = P.plan.sizes.w;
    const solidAt = (x, y, z, s = 0.5) => Manifold.intersection(hub, Manifold.cube([s, s, s], true).translate([x, y, z])).volume() > 0.5 * s * s * s;
    const REAR = YS.PARTS.REAR, tail = Manifold.intersection(hub, Manifold.cube([1, 400, 400], true).translate([REAR + 5, 0, 0])).boundingBox();
    const th = tail.max[2] - tail.min[2], tw = tail.max[1] - tail.min[1];
    truth(`${T} ${version}: the tail is the clamp's, 38.3 x 16 mm`, Math.abs(th - 38.3) < 0.15 && Math.abs(tw - 16) < 0.05, `${th.toFixed(1)} x ${tw.toFixed(1)} mm; ${P.parts.filter((q) => q.id.startsWith("hub")).length} piece(s)`);
    if (!d.elements.some((e) => e.role === "yellow")) {
      // nothing ahead: the hub stops where the stubs' front faces meet, with nothing past them, fillets included
      const ap = A.xd + YS.TWOBEAM_PARTS.W / 2 / Math.sin(A.h), nose = ap + (w / 2) / Math.tan(A.h);
      const dFill = T < 180 ? 5 / Math.sin(A.h) - 5 : 0, past = [[ap + dFill + 0.6, 0], [nose + 1, w / 2 - 0.5], [nose + 1, -w / 2 + 0.5], [nose + 3, w / 2 + 1.5], [nose + 3, -w / 2 - 1.5]].filter(([x, y]) => solidAt(x, y, 0));
      truth(`${T} ${version}: nothing runs on past where the stubs meet, ${(ap - A.xd).toFixed(1)} mm ahead of the driven element`, past.length === 0, past.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ") || "clear");
      // and a fillet rounds the V where the arms' front faces meet (none at 180, where they're one face)
      if (T < 180) truth(`${T} ${version}: a fillet rounds the V where the arms meet, ${dFill.toFixed(1)} mm deep on the middle line`, solidAt(ap + dFill / 2, 0, 0, 0.2) && solidAt(ap + dFill / 2, 0, YS.TWOBEAM_PARTS.H / 2 - 1, 0.2) && !solidAt(ap + dFill + 0.3, 0, 0, 0.2));
    }
    // every version's arms seat without overlapping the hub (at 90 degrees with nothing ahead, the forks once went 100 mm3 into it)
    {
      const aB = solidOf(P.parts.find((q) => q.id === "arm")), aA = solidOf(P.parts.find((q) => q.id === "arm_a"));
      const ov = Math.max(Manifold.intersection(hub, aB).volume(), Manifold.intersection(hub, aA).volume());
      truth(`${T} ${version}: the arms seat without overlapping the hub`, ov < 0.5, `${ov.toFixed(2)} mm3; the forks' tips ${A.tips.toFixed(1)} mm out`);
    }
    // the arms are the arms' own height, as tall as the tongue they slide onto, whatever the hub's height (the owner's catch, 2026-11-30)
    {
      const ab = P.parts.find((q) => q.id === "arm"), sz = ab.mesh.t.flat().reduce((m, v) => [Math.min(m[0], v[2]), Math.max(m[1], v[2])], [1e9, -1e9]);
      truth(`${T} ${version}: the arms are ${YS.TWOBEAM_PARTS.H} mm tall, as the tongues are`, Math.abs(sz[0] + YS.TWOBEAM_PARTS.H / 2) < 0.05 && sz[1] < YS.TWOBEAM_PARTS.H / 2 + 0.7, `z ${sz[0].toFixed(1)} to ${sz[1].toFixed(1)}`);
    }
    const tn = P.plan.sizes.tunnel, later = P.plan.sections.findIndex((q) => A.xd <= q.x1) > 0 || (!P.plan.sizes.room && d.elements.some((e) => e.role === "centre"));
    const open = tn && tn.level && tn.pts.slice(1).every((q, i) => [0.1, 0.3, 0.5, 0.7, 0.9].every((u) => { const a = tn.pts[i]; return !solidAt(a[0] + (q[0] - a[0]) * u, a[1] + (q[1] - a[1]) * u, a[2] + (q[2] - a[2]) * u, 0.6); }));
    // (a hub whose driven element is on its second piece keeps the older tunnel, out of that piece's bottom face)
    if (later) truth(`${T} ${version}: the longer hub would put the driven element on a later piece, so the coax comes out of the bottom face`, tn && !tn.level && tn.deg >= 25 && tn.z1 < tp.zb(tn.x1));
    else truth(`${T} ${version}: the coax's tunnel runs back from the window and out of the hub's side, ahead of the mount, open all the way`, open && tn.open > -4 && tn.x1 < 6, tn ? `out at ${tn.x1.toFixed(1)}` : "none");
    // where the hub stands well above the arm, a fillet along its wall onto arm B's stub, where the arm's middle line meets the wall
    // (with nothing ahead, just behind where the top starts curving down over the nose, as the fillet fades out along the curve)
    const H = YS.TWOBEAM_PARTS.H, xm = d.elements.some((e) => e.role === "yellow") ? A.xd + (w / 2) / Math.tan(A.h) : A.xd + 1;
    if (tp.zt(xm) > H / 2 + 5.5) truth(`${T} ${version}: a fillet along the hub's side onto the arms' tops`, solidAt(xm, w / 2 + 0.6, H / 2 + 0.6, 0.4) && !solidAt(xm, w / 2 + 4.2, H / 2 + 4.2, 0.4) && solidAt(xm, -w / 2 - 0.6, H / 2 + 0.6, 0.4));
  }
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e.stack || e); process.exit(1); });
