/*
 * The coax's way out: level through the boom past the reflector's middle, and out of the boom's side between the reflector and the
 * mount (parts.js levelTunnel and rodRoom; the owner, 2026-12-23).
 *
 *     node tests/coax_route.js            (a minute or two)
 *
 * 1. The path itself, on every preset that takes it: level where it passes the reflector, at the rod's exact middle, clear of its
 *    hole, with plastic left outside it; never uphill from the window; out of the side ahead of the mount.
 * 2. A real cable, 2.5 mm across (RG316), from inside the solder window out of the side and back past the mount: it touches neither
 *    the boom, nor any rod, nor the mount, on every mount, the node pod's too.
 * 3. No mount is cut for it: the owner's clamp is the owner's part but for its socket, with both its side walls whole.
 * 4. A boom whose driven element is on a later piece keeps the older tunnel, out of that piece's bottom face.
 */
const path = require("path");
for (const f of ["solver", "rf", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS, BED = { x: 256, y: 256, z: 256, corner: true }, MOUTH = YS.PARTS.MOUTH;
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };

(async () => {
  const wasm = await (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const merged = (m) => { const w = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.t.flat(2)), triVerts: Uint32Array.from({ length: 3 * m.t.length }, (_, i) => i) }); w.merge(); return new Manifold(w); };
  const sweep = (pts, d) => Manifold.union(pts.slice(1).map((p, i) => Manifold.hull([pts[i], p].map((c) => Manifold.sphere(d / 2, 24).translate(c)))));
  /** The coax along the tunnel, then on: straight back past a mount whose wall is `wall` mm out from the middle, or, in front of one much wider, bent out and down. */
  const cable = (t, wall) => {
    const pts = t.pts.slice(0, -1).map((p) => p.slice()), e = pts[pts.length - 1], g = Math.tan(t.out * Math.PI / 180);
    const out = (y) => [e[0] - (y - e[1]) / g, y, 0];
    if (wall < t.side + 4) return sweep([...pts, out(wall + 2.2), [out(wall + 2.2)[0] - 14, wall + 2.6, -1]], 2.5);
    const q = out(t.side + 1.5);
    return sweep([...pts, q, [q[0] - 1, t.side + 4, -1], [q[0] - 1.2, t.side + 7, -5], [q[0] - 1.2, t.side + 9, -40]], 2.5);
  };
  for (const k of Object.keys(YS.PRESETS)) {
    if (k === "two") continue;
    const d = YS.PRESETS[k](), P = YS.buildParts(wasm, d, { mount: "none", bed: BED, screws: true, inPlace: true, coupon: false }), t = P.plan.sizes.tunnel, rods = P.plan.rods, refl = rods[0], half = P.plan.sizes.w / 2;
    if (!t || !t.level) { truth(`${k}: takes the new way out`, false, JSON.stringify(t && t.deg)); continue; }
    const at0 = t.pts.filter((p) => Math.abs(p[0] - refl.x) < 2.1), gap = t.y1 - t.r - refl.hole / 2;
    truth(`${k}: level past the reflector at its exact middle, ${gap.toFixed(2)} mm of plastic between them and ${(half - t.y1 - t.r).toFixed(2)} outside`, at0.length >= 2 && at0.every((p) => Math.abs(p[2]) < 0.1) && gap >= 1.2 && half - t.y1 - t.r >= 1.05, `z ${at0.map((p) => p[2].toFixed(2)).join(", ")}`);
    truth(`${k}: never uphill from the window, and out of the side between the reflector and the mount`, t.pts.every((p, i) => i === 0 || p[2] <= t.pts[i - 1][2] + 1e-9) && t.open > MOUTH + 2 && t.x1 < refl.x - 5, `falls ${t.zw.toFixed(1)} mm, opens ${(t.open - MOUTH).toFixed(1)} mm ahead of the mount, ${(refl.x - t.x1).toFixed(1)} behind the reflector; the rods ${P.plan.sizes.room} mm further out`);
    const boom = Manifold.union(P.parts.filter((p) => /^boom/.test(p.id)).map((p) => merged(p.mesh)));
    const rodSolids = Manifold.union(rods.filter((r) => !r.driven).map((r) => Manifold.cylinder(200, (r.d || 3.2) / 2, (r.d || 3.2) / 2, 32).translate([r.x, 0, -100])));
    const free = cable(t, 11.2), hit = free.intersect(boom).volume(), rod = free.intersect(rodSolids).volume();
    truth(`${k}: a 2.5 mm coax runs from the window out of the side, clear of the boom and every rod`, free.volume() > 150 && hit < 0.01 && rod < 1e-6, `${hit.toFixed(3)} and ${rod.toFixed(3)} mm3 touching`);
    const x0 = t.x1 + 4.5, skin = Manifold.cube([t.xw - 1.5 - x0, 0.3, 6]).translate([x0, half - 0.35, -3]), kept = skin.intersect(boom).volume() / skin.volume();
    truth(`${k}: the boom's side is whole from there to the window`, kept > 0.999, `${(100 * kept).toFixed(1)}%`);
    for (const mount of ["mast", "grip", "tripod", "pole", "pod"]) for (const own of mount === "mast" ? [true, false] : [true]) for (const pol of ["vertical", "horizontal"]) {
      if (k !== "duvyagi" && (pol === "horizontal" || !own)) continue;
      if (mount === "pod" && (pol === "horizontal" || half !== 8)) continue;
      const M = YS.buildParts(wasm, Object.assign(YS.PRESETS[k](), { polarization: pol }), { mount, bed: BED, screws: true, inPlace: true, coupon: false, ownersClamp: own });
      const part = M.parts.find((p) => (mount === "pod" ? p.id === "pod_body" : !/^boom|cap|coupon|socket$/.test(p.id)));
      let m = merged(part.mesh);
      if (pol === "horizontal") m = m.rotate([90, 0, 0]);      // turned back to the boom's frame
      const touch = cable(M.plan.sizes.tunnel, mount === "grip" || mount === "pod" ? 99 : half + 3.2).intersect(m).volume();
      truth(`${k}, ${part.name}${own ? "" : " (made here)"}, rods ${pol}: the coax passes it, untouched`, touch < 0.01, `${touch.toFixed(3)} mm3 touching`);
      if (mount !== "pod") {
        // the side walls whole, both of them, at the rods' middle height: no slot
        const y = half + 1.7, wall = [1, -1].map((s) => Manifold.cube([24, 1.5, 5], true).translate([MOUTH - 13, s * y, 0]));
        truth(`${k}, ${part.name}${own ? "" : " (made here)"}, rods ${pol}: both its side walls are whole`, wall.every((q) => q.intersect(m).volume() > 0.998 * q.volume()));
      }
    }
  }
  const two = YS.buildParts(wasm, YS.PRESETS.two(), { mount: "none", bed: BED, screws: true, inPlace: true, coupon: false }).plan.sizes.tunnel;
  truth("a boom whose driven element is on a later piece keeps the older tunnel, out of the bottom face", two && !two.level && two.deg >= 25);
  console.log(bad ? `${bad} failed` : "All passed");
  process.exit(bad ? 1 : 0);
})();
