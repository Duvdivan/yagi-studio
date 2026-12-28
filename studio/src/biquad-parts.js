/*
 * Yagi Studio: the biquad's printed parts (src/biquad.js). EXPERIMENTAL: none printed yet.
 *
 * The biquad stands at the tip of the vertical dipole's arm (parts.js: the tested tail, so every Yagi Studio mount fits, the
 * coax's tunnel and the solder window), which runs back through a post at the reflector's middle to the mount. The post and
 * the rails that hold the reflector's rods are the corner reflector's (corner-parts.js), its two sides at 180 degrees, the
 * rods half a pitch off the middle: the first rod each side passes through the post's block and pins the rail there.
 *
 * The feed, the owner's choice of two (2026-12-10):
 *   flat:    the arm's front turns flat and wider (the owner: "the same vertical back, just becomes horizontal and wider"): a
 *            short hull from the arm's upright section to a hammerhead (the owner's word, 2026-12-11), its underside level
 *            with the tail's so the two print on the bed together with no supports, its top 8 mm above the arm's middle; the
 *            diamonds' wires stay on the arm's middle, where the model has them. The solder window in the head opens
 *            downward, its standard cap underneath, and two holes across the head 6 mm apart, one above and one below the middle, through
 *            which each diamond's two ends come in level from its side. The coax's tunnel runs the arm's own path, from the
 *            window's back wall, level, round its bend and down to the tail's underside.
 *   upright: the arm as a dipole's; the stubs go down through its top and bottom holes into the window.
 * A spreader in two halves holds the diamonds' far tips: each a bar behind the wire's plane, its inner end in a socket in the
 * head (or through the arm) with an M3 screw down into it, its outer end a clip with the wire's path cut in it.
 *
 * Print orientation: the arm upright, as every boom (the hammerhead on the bed beside the tail, no supports); the post on
 * its block; the rails flat; the spreader's halves flat, the clips' grooves upright. Millimetres, in the arm's frame: x along
 * it from its start, the reflector at REFL_IN, up +z.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const HEAD = { half: 18.5, top: 8, behind: 10, front: 4, gap: 2 };   // the flat head: half its width (the diamonds' bends start at 19.3 mm), its top above the arm's middle (its bottom is the tail's), how far it runs behind the window and ahead of it, room after the post's saddle
  const WIN = { x: 12, y: 15, roof: 0.5 };    // its window: along the arm, across (the standard window turned, so the standard cap fits), room above the upper holes
  const HOLE = 0.25;                          // the wire's holes over the wire, mm, before the print tab's own fit
  const BAR = { w: 8, play: 0.2, depth: 8, screw: 3.4, pilot: 2.6, upright: 12 };   // the spreader: its square, room in its socket, how deep the socket, the M3 screw's clearance and pilot; its height on an upright arm (above the tunnel)
  const SADDLE = { gap: 0.4, wall: 2.9 };      // mm, on an upright arm: the posts' saddle to the spreader's bar, and its plastic ahead of its front bolt
  const CLIP = { out: 4, ahead: 4, half: 4, mouth: 0.85, play: 0.1 };      // a spreader's clip: how far it reaches past the tip and ahead of the wire's plane, half its height, its mouth's width (of the wire's), room round the wire

  const isFlat = (design) => design.biquad.feed === "flat";

  /** The arm as a vertical dipole's: its one rod the feed (the stubs, upright), the reflector REFL_IN along it. */
  function armDesign(design) {
    const B = YS.biquad, b = design.biquad, e = design.elements[0], md = design.mast.on ? design.mast.d : 42;
    const x = B.REFL_IN + b.S;
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: null, screws: design.screws,
      elements: [{ type: "driven", x, L: 2 * b.t + 20, d: e.d, material: e.material }], mast: { on: true, d: md, behind: (YS.mastBehind ? YS.mastBehind(md) : 74.5) + x, length: design.mast.length } });
    d.kind = "dipole";
    d.boomText = "";
    // the arm's raised marks keep off the posts' saddles and, on the flat feed, off the hull and head (mm from the feed)
    const saddle = saddleOf(design), sx0 = B.REFL_IN + Math.min(...saddle.bolts) - 7, sx1 = B.REFL_IN + saddle.front;
    d.keepClear = [[sx0 - x - 2, sx1 - x + 2]].concat(b.feed === "flat" ? [[sx1 + HEAD.gap - x, 30]] : []);
    return d;
  }

  /** Where the spreader's bar crosses the arm, x from the feed: behind the window, against its wall on the flat head, 2 mm off it on an upright arm. */
  const barBack = (design) => WIN.x / 2 + BAR.w / 2 + (isFlat(design) ? 1 : 2);
  /**
   * The posts' saddle: its front edge and its two bolts, x from the reflector. The corner reflector's, 7 mm past its front bolt, but on
   * an upright arm it stops short of the spreader's bar, which leaves the arm's sides just ahead of it and ran into the saddle's walls
   * until 2026-12-27 (never printed). The front bolt keeps SADDLE.wall of plastic before it; its head has to clear the first rods too,
   * which pass beside the saddle.
   */
  function saddleOf(design) {
    const P = YS.CORNER_PARTS.POST, [front, back] = P.bolts;
    if (isFlat(design)) return { front: front + 7, bolts: [front, back] };
    const edge = Math.min(front + 7, design.biquad.S - barBack(design) - BAR.w / 2 - SADDLE.gap), r1 = (v) => Math.round(10 * v) / 10;
    return { front: r1(edge), bolts: [r1(Math.min(front, edge - SADDLE.wall - P.bolt / 2)), back] };
  }
  /** The reflector's layout for the corner reflector's post and rails: flat, the rods half a pitch off the middle. */
  function layout(design) {
    const b = design.biquad;
    return { angle: 180, side: b.W / 2, sp: b.sp, rodLen: b.H, rodsAt: YS.biquad.rodsOf(b).filter((y) => y > 0), screw: false, bolts: saddleOf(design).bolts, front: saddleOf(design).front };
  }

  /** Where things are along the arm: the window, the feed, the spreader, the head and the hull into it. */
  function marks(design, plan) {
    const B = YS.biquad, xe = B.REFL_IN + design.biquad.S;
    const saddle = B.REFL_IN + saddleOf(design).front;
    const w0 = xe - WIN.x / 2, w1 = xe + WIN.x / 2;
    const flat = isFlat(design), h1 = w0 - HEAD.behind, h0 = saddle + HEAD.gap;
    return { xe, w0, w1, tip: w1 + HEAD.front, h0, h1, xb: xe - barBack(design), zb: flat ? 0 : BAR.upright, arm: plan.sizes.h / 2, wide: plan.sizes.w / 2 };
  }

  /** Balls along a path, hulled pair by pair: a round channel (a tunnel, a wire's groove). Each ball's points lie a little
      outside radius r, so the hull holds the whole sphere and the channel is never narrower than r. */
  function sweep(K, pts, r) {
    const ball = [], R = r / Math.cos(Math.PI / 8) / Math.cos(Math.PI / 8);
    for (const la of [-67.5, -22.5, 22.5, 67.5]) for (let i = 0; i < 8; i++) {
      const a = la * Math.PI / 180, b = (i + (la > 0 === la > 30 ? 0 : 0.5)) * Math.PI / 4;
      ball.push([R * Math.cos(a) * Math.cos(b), R * Math.cos(a) * Math.sin(b), R * Math.sin(a)]);
    }
    ball.push([0, 0, R], [0, 0, -R]);
    const at = (p) => ball.map((v) => [p[0] + v[0], p[1] + v[1], p[2] + v[2]]);
    return K.fuse(pts.slice(1).map((p, i) => K.hull([...at(pts[i]), ...at(p)])));
  }

  /** The coax's tunnel as parts.js cuts it (sizes.tunnel), from inside this window: back through the arm and out of its side inside
      the mount, or the older one, level, round its bend and down past the bottom. */
  function tunnelPath(T, w0) {
    if (T.level) return [[w0 + 2, T.y0, T.zw], ...T.pts.slice(1)];
    const pts = [[w0 + 2, T.y0, T.zw], [T.xa, T.y0, T.zw]], a = T.deg * Math.PI / 180;
    for (let i = 1; i <= 6; i++) { const t = a * i / 6; pts.push([T.xa - T.R * Math.sin(t), T.y0, T.zw - T.R + T.R * Math.cos(t)]); }
    const far = 6, ux = -Math.cos(a), uz = -Math.sin(a), [x0, z0] = [T.x0, T.z0];
    const run = (T.x0 - T.x1) / Math.cos(a) + far;
    pts.push([x0 + ux * run, T.y1 - (T.y0 - T.y1) * far / ((T.x0 - T.x1) / Math.cos(a)), z0 + uz * run]);
    return pts;
  }

  /**
   * The arm's alterations: two bolt holes across it for the post's saddles; and for the flat feed its front made over as the
   * flat head, or for the upright feed a slot through it for the spreader's halves.
   */
  function alterArm(K, design, solid, plan) {
    const P = YS.CORNER_PARTS.POST, vx = YS.biquad.REFL_IN, M = marks(design, plan), cuts = [];
    for (const bx of saddleOf(design).bolts) cuts.push(K.cylY(vx + bx, -40, M.arm / 2 - 1, P.bolt, 80), K.cylY(vx + bx, -40, -(M.arm / 2 - 1), P.bolt, 80));
    const s = BAR.w / 2 + BAR.play, wire = design.elements[0].d + HOLE;
    if (!isFlat(design)) {
      cuts.push(K.box(M.xb - s, M.xb + s, -M.wide - 1, M.wide + 1, M.zb - s, M.zb + s));
      for (const sy of [-1, 1]) cuts.push(K.cyl(M.xb, sy * M.wide / 2, M.zb, BAR.screw, M.arm + 1));
      return K.cut(solid, cuts);
    }
    const H = HEAD, t = design.biquad.t;
    let body = K.cut(solid, [K.box(M.h0, M.tip + 50, -50, 50, -50, 50)]);
    const upright = [[M.h0, -M.wide, -M.arm], [M.h0, M.wide, -M.arm], [M.h0, -M.wide, M.arm], [M.h0, M.wide, M.arm]];
    const flatEnd = [[M.h1, -H.half, -M.arm], [M.h1, H.half, -M.arm], [M.h1, -H.half, H.top], [M.h1, H.half, H.top]];
    body = K.fuse([body, K.hull([...upright, ...flatEnd]), K.box(M.h1 - 0.01, M.tip, -H.half, H.half, -M.arm, H.top)]);
    const top = t + wire / 2 + WIN.roof;
    cuts.push(K.box(M.w0, M.w1, -WIN.y / 2, WIN.y / 2, -M.arm - 1, top));                                 // the window, open below
    for (const z of [-t, t]) cuts.push(K.cylY(M.xe, -H.half - 1, z, wire, 2 * H.half + 2));            // the wires' holes across
    cuts.push(sweep(K, tunnelPath(plan.sizes.tunnel, M.w0), plan.sizes.tunnel.r));                       // the coax's tunnel
    for (const sy of [-1, 1]) {
      // the spreader's sockets, one each side, and the M3 down through the top into each
      cuts.push(K.box(M.xb - s, M.xb + s, sy > 0 ? H.half - BAR.depth : -H.half - 1, sy > 0 ? H.half + 1 : -H.half + BAR.depth, M.zb - s, M.zb + s));
      cuts.push(K.cyl(M.xb, sy * (H.half - BAR.depth / 2), M.zb, BAR.screw, H.top + 1));
    }
    return K.cut(body, cuts);
  }

  /** The diamond's centerline, rounded as bent, near its far tip (for the clip's groove), in the arm's frame. */
  function tipPath(design, sg) {
    const B = YS.biquad, b = design.biquad, xe = B.REFL_IN + b.S, P = B.bentPath(B.diamond(b, sg, 0), b.radius, 8).map((p) => [xe, p[1], p[2]]);
    const far = Math.max(...P.map((p) => sg * p[1]));
    return P.filter((p) => sg * p[1] > far - 8);
  }

  /** One half of the spreader, the +y one (the other side's is the same, turned end for end), in the arm's frame. */
  function spreader(K, design, plan) {
    const M = marks(design, plan), b = design.biquad, h = b.side * Math.SQRT1_2, tipY = b.u + 2 * h, wire = design.elements[0].d;
    const inner = isFlat(design) ? HEAD.half - BAR.depth + 0.5 : 0.5, half = BAR.w / 2;
    const zc = M.zb, ch = isFlat(design) ? Math.min(CLIP.half, half) : half;
    const parts = [K.box(M.xb - half, M.xb + half, inner, tipY - 1, zc - half, zc + half),
      K.box(M.xb - half, M.xe + CLIP.ahead, tipY - 2.5, tipY + CLIP.out, zc - ch, zc + ch)];
    let s = K.fuse(parts);
    const groove = sweep(K, tipPath(design, 1).map((p) => [p[0], p[1], p[2]]), wire / 2 + CLIP.play);
    const pilotY = isFlat(design) ? HEAD.half - BAR.depth / 2 : M.wide / 2;
    s = K.cut(s, [groove, K.box(M.xe - CLIP.mouth * wire / 2, M.xe + CLIP.mouth * wire / 2, tipY - 4, tipY, zc - ch - 1, zc + ch + 1), K.cyl(M.xb, pilotY, zc - half - 1, BAR.pilot, BAR.w + 2)]);
    return s;
  }

  /** The parts. opts: the 3D print tab's options. */
  function build(wasm, design, opts) {
    const C = YS.CORNER_PARTS, arm = armDesign(design), o0 = opts || {}, lay = layout(design);
    const o = Object.assign({}, o0, { gauge: false, notches: false, customText: "", windowCap: true, label: false, lengths: false });
    let planned = null;
    o.alter = (K, solid, sec, plan) => { planned = plan; return sec.i === 0 ? alterArm(K, design, solid, plan) : solid; };
    o.boomName = "Arm";
    o.extra = (K, add) => {
      const plan = planned;
      add("post", "Post (print two)", C.post(K, design, plan, lay), [180, 0, 0], "Standing on its block, the saddle up, as the file has it. The sockets' roofs bridge 10 mm. Print two: one goes over the arm, the other under it, turned over, and four M3 x 30 bolts go across, two through each saddle and the arm.");
      if (C.railFits(design, plan.bed, lay)) add("rail", "Rail (print four)", C.rail(K, design, o0.fit, "whole", lay), null, "Flat on the bed, as the file has it, so the rods' holes come out round. Print four: a top and a bottom one each side, all alike.");
      else {
        add("rail_inner", "Rail, inner piece (print four)", C.rail(K, design, o0.fit, "inner", lay), null, "Flat on the bed, as the file has it, its lap on the bed. A whole rail is too long for your bed, so each is two pieces, lapped over two rods' holes: the rods through the lap pin them. Print four.");
        add("rail_outer", "Rail, outer piece (print four)", C.rail(K, design, o0.fit, "outer", lay), null, "Flat on the bed, as the file has it, its lap on the bed (it's upside down; the lap goes on top of the inner piece's). Print four.");
      }
      add("spreader", "Spreader half (print two)", spreader(K, design, plan), null, "Flat on the bed, as the file has it, the clip's groove upright. Print two: the other side's half is the same, turned end for end.");
    };
    const R = YS.buildParts(wasm, arm, o);
    R.parts.forEach((p) => { if (/^Boom$|boom/.test(p.id) || p.name === "Boom") { p.name = "Arm"; p.id = "arm"; p.file = p.file.replace(/_boom\.(stl|step)$/, "_arm.$1");
      if (isFlat(design)) p.print = "Upright, as the file has it, its tail's bottom face on the bed. Its hammerhead lies on the bed with the tail, so no supports; the window's roof bridges 12 mm. A brim helps."; } });
    R.warnings = (R.plan.warnings || []).filter((w) => !/Yagi Studio's name|up arrow|gauge|notches|thick, so the boom grows/.test(w));
    R.warnings.push("The plastic round the feed and the spreader's clips at the tips aren't in the model; they lower the frequency a little. Sweep it and trim the diamonds' far tips if the valley is low.");
    return R;
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const b = design.biquad, rows = YS.biquad.cutRows(design), flat = isFlat(design), L = [];
    L.push(`${design.name}: a biquad. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push(`Diamonds ${b.side} mm a side of ${YS.biquad.WIRE.name}, ${b.S} mm in front of the reflector; reflector rods ${b.H} mm tall, ${b.sp} mm apart, the middle two ${b.sp / 2} mm either side of the post.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut:");
    rows.forEach((r) => L.push(`- ${r.name}: ${r.count} x ${r.L.toFixed(1)} mm of ${r.d} mm ${r.material} (${r.note}).`));
    L.push("", "Assembly:",
      "1. The reflector: push a rod through each hole of a top rail and a bottom rail, the rails' inner ends together; the rods stand 2 mm past each rail's outer face. A drop of CA glue (super glue) at each hole holds them square.",
      "2. Put one post over the arm at the reflector's bolt holes, the other under it, and bolt each to the arm with two M3 x 30 bolts and nuts, side to side through its saddle. Slide each side's rails into the posts' sockets and push the first rod down through each block and rail: it pins them.",
      flat
        ? "3. Bend each diamond round a 6 mm bar or drill shank at every corner (4 mm on the wire's centerline, as the model has it; the cut list's lengths are on the centerline), its two ends level, 6 mm apart. Push one diamond's ends into the head's holes from its side and the other's from the other side, till they meet in the window. Solder the two upper ends together to the coax's center conductor and the two lower ends to its braid, short, with a ferrite choke on the coax where it leaves the arm."
        : "3. Bend both diamonds. Push the long one's stubs down through the arm's top hole and up through its bottom hole into the window, 3 mm apart; solder the other diamond's ends onto the stubs at the arm's top and bottom faces, and the coax across the gap (center to the upper stub, braid to the lower), with a ferrite choke where it leaves the arm.",
      "4. Push each spreader half into its socket, screw an M3 x 12 down into it, and press each diamond's far tip into its clip.",
      "", "Then: mount the arm's tail as any Yagi Studio boom's, sweep at the connector, and if the valley is low trim the diamonds (bend the far tips in a little, or cut and rejoin). Seal the window with its cap on neutral cure silicone after sweeping.");
    return L.join("\n");
  }

  /** The posts' bolts and the spreader's screws, where they sit once it's built (as parts.js fastenersOf's). */
  function fasteners(design, plan) {
    const M = marks(design, plan), flat = isFlat(design), out = YS.CORNER_PARTS.fasteners(design, plan, layout(design)), y = flat ? HEAD.half - BAR.depth / 2 : M.wide / 2;
    for (const s of [1, -1]) out.push({ kind: "screw", at: [M.xb, s * y, flat ? HEAD.top : M.arm], dir: [0, 0, 1], len: 12 });
    return out;
  }

  YS.BIQUAD_PARTS = { armDesign, fasteners, layout, saddleOf, marks, alterArm, spreader, tipPath, tunnelPath, build, notes, HEAD, WIN, HOLE, BAR, CLIP };
})(typeof self !== "undefined" ? self : globalThis);
