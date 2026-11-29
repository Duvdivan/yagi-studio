/*
 * Yagi Studio: a two-beam Yagi's printed parts (src/twobeam.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The hub is an ordinary Yagi boom along the line halfway between the arms (the bisector): its first rod is the centre
 * reflector (or, with none, it's a dipole's plain arm), then the driven element, then the yellow rod if there is one. So
 * parts.js makes it, with its taper, window, coax tunnel and tail, and every mount it makes for a tail fits it unchanged:
 * the owner's mast clamp, the painter pole, the grip, the tripod, the node pod. To that boom this file adds, through
 * buildParts's two hooks:
 *   - a stub for each arm, along the arm's line from the driven element, ending in the tongue of Yagi Studio's fork-and-tongue
 *     joint (parts.js's, the one the tested booms use, not the first prototype's half lap, which the owner's tests found weak),
 *     with a keel under it down to the hub's bottom face so the hub still prints flat on it;
 *   - a second way into the solder window, from the driven element out toward the back, between arm B and the tail: the arms
 *     cover the window's side at wide angles (both sides at 180), and behind the corner there's room at every angle;
 *   - the two arms, the same part twice: the joint's fork at the root, then the three directors. The joint goes as far out
 *     as the first director allows, which passes through the fork's solid body past its crotch, as parts.js allows a rod to.
 * Frame: the hub's, as parts.js builds it: x along the bisector from its rear (the first rod at its own x), y toward arm B,
 * z up the rods.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const W = 16, H = 20;                       // mm: an arm's section, the DuvYagi's boom's
  const SLOT = { w: 11, len: 46 };            // mm: the window's second way in: across, and out from the driven element
  const FIT = 0.05;                           // mm: added to a rod's diameter for its hole, as parts.js's FIT
  const J0 = () => YS.PARTS.JOINT, JN = () => YS.PARTS.joint;

  /** The hub as a straight Yagi for parts.js: its rods along the bisector, the mast where the design has it. */
  function hubDesign(design) {
    const T = YS.twobeam, by = (r) => design.elements.find((e) => e.role === r);
    const c = by("centre"), y = by("yellow"), dr = by("driven"), dist = (e) => Math.hypot(e.x, e.y);
    const els = [];
    if (c) els.push({ type: "reflector", x: -dist(c), L: c.L, d: c.d, material: c.material });
    els.push({ type: "driven", x: 0, L: dr.L, d: dr.d, material: dr.material });
    if (y) els.push({ type: "director", x: dist(y), L: y.L, d: y.d, material: y.material });
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: design.hairpin, elements: els,
      mast: Object.assign({}, design.mast, { on: true }) });
    if (!c) { d.kind = "dipole"; d.mast.behind = design.mast.behind; }      // no rod behind the corner: the dipole's plain arm carries the driven element
    return d;
  }

  /** The arms' layout in the hub's frame: their directions, where the joint goes, and the rods along each (x out from the corner). */
  function armPlan(design, plan) {
    const T = YS.twobeam.angleOf(design), h = T / 2 * Math.PI / 180, JT = J0(), J = JN().y(W);
    const driven = plan.rods.find((r) => r.driven), xd = driven.x;
    const rods = design.elements.filter((e) => e.role[0] === "A").map((e) => ({ r: Math.hypot(e.x, e.y), d: e.d, L: e.L, role: e.role, hole: e.d + FIT })).sort((a, b) => a.r - b.r);
    // the tongue's tip as far out as it goes: the first director then sits just past the fork's crotch, in its solid body
    const first = rods[0], t = first.r - first.hole / 2 - JT.tipClear - JT.crotch;
    const tips = t - JT.forkTip - JN().prongTipR(J, t);         // the prongs' round tips, nearest the corner
    if (tips < W / 2 + 6) throw new Error(`The first director is too close to the corner for the arm's joint: its fork would reach ${tips.toFixed(0)} mm from the driven element.`);
    const end = rods[rods.length - 1].r + 10;
    return { T, h, xd, rods, t, tips, end, J, bolts: [t - JT.bolts[0], t - JT.bolts[1]], dirs: [-h, h] };
  }

  /* An arm's frame (x out along it from the driven element) into the hub's: turned by phi, the driven element at (xd, 0). */
  const onLine = (K, m, xd, phi) => K.at(K.turn(m, [0, 0, phi * 180 / Math.PI]), [xd, 0, 0]);

  /* A box along a direction phi from (cx, 0) in the hub's frame: from r0 to r1 out, half width w/2, z0 to z1. */
  function ray(K, cx, phi, r0, r1, w, z0, z1) {
    const c = Math.cos(phi), s = Math.sin(phi), n = [-s * w / 2, c * w / 2];
    const p = (r, k) => [cx + c * r + k * n[0], s * r + k * n[1]];
    return K.prism([p(r0, -1), p(r1, -1), p(r1, 1), p(r0, 1)], z0, z1);
  }
  const at = (cx, phi, r) => [cx + Math.cos(phi) * r, Math.sin(phi) * r];

  /** The hub's extras: the arms' stubs and the window's second way in. */
  function alterHub(design, plan, K, solid, sec) {
    const A = armPlan(design, plan), T = plan.taper, xd = A.xd;
    if (xd < sec.x0 || xd > sec.x1) return solid;
    // a hub in pieces: its joint mustn't fall where a stub reaches along the hub
    const reach = [-1, 1].map((k) => xd + Math.cos(A.h) * A.t + k * (W / 2) * Math.sin(A.h));
    const lo = Math.min(xd - W / 2, ...reach), hi = Math.max(xd + W / 2, ...reach);
    if ((sec.prev && lo < sec.x0 + 30) || (sec.next && hi > sec.next.t - 40)) throw new Error("The hub is longer than the bed, and its joint would fall where an arm's stub goes. Try a bigger bed, or printing corner to corner.");
    // the hub's bottom face, z = zb(x), sloping along x to the taper's end and level past it: the stubs reach down to it,
    // so the hub still prints flat on that face
    const xs = [sec.x0 - 300, ...(T.end > sec.x0 - 300 && T.end < sec.x1 + 300 ? [T.end] : []), sec.x1 + 300];
    const under = K.acrossY([...xs.map((x) => [x, T.zb(x)]), [xs[xs.length - 1], -500], [xs[0], -500]], -500, 500);
    const keepAbove = (m) => K.cut(m, [under]);
    // each stub, in its arm's frame: full section out to where the tongue's root narrows, then the joint's tongue, then a keel under
    // both down to the hub's bottom face (inside the tongue's width, so it's clear of the fork's prongs, which stand beside it)
    const JT = J0(), J = A.J, root = A.t - JT.flare[0], adds = [];
    const stub = () => {
      const body = K.fuse([K.box(2, root + 0.5, -W / 2, W / 2, -H / 2, H / 2), JN().tongue(K, A.t, J, H / 2)]);
      const keel = K.fuse([K.box(2, root + 0.5, -W / 2, W / 2, -120, -H / 2 + 0.01), K.box(root, A.t - J.tongue, -(J.tongue - 0.6), J.tongue - 0.6, -120, -H / 2 + 0.01)]);
      const bolts = A.bolts.map((x) => K.acrossY(JN().teardrop(x, JT.bolt.hole), -J.thick - 1, J.thick + 1));
      return K.cut(K.fuse([body, keel]), bolts);
    };
    A.dirs.forEach((phi) => adds.push(keepAbove(onLine(K, stub(), xd, phi))));
    let s = K.fuse([solid, ...adds]);
    const cuts = [];
    // the window again where a stub filled it, and its second way in: from the driven element out toward the back of arm B's side
    const d = plan.rods.find((r) => r.driven);
    cuts.push(K.box(xd - d.winBack, xd + 6, -2, W / 2 + 1, -T.win / 2, T.win / 2));
    const phiS = (A.h + Math.PI) / 2;
    cuts.push(ray(K, xd, phiS, 0, SLOT.len, SLOT.w, -T.win / 2, T.win / 2));
    cuts.push(K.cyl(xd, 0, -200, d.hole, 400));               // the driven element's hole, through whatever a stub put over it
    s = K.cut(s, cuts);
    return s;
  }

  /** An arm, in its own frame: x out from the corner, the joint's fork at its root, the directors' holes. As parts.js's front pieces. */
  function arm(K, A) {
    const JT = J0(), J = A.J, a = A.t + JT.down[1], B = JT.bolt;
    const body = K.fuse([K.box(a, A.end, -W / 2, W / 2, -H / 2, H / 2), JN().fork(K, A.t, J, H / 2, a + 1)]);
    const cuts = A.rods.map((r) => K.cyl(r.r, 0, -H, r.hole, 2 * H));
    A.bolts.forEach((x) => {
      cuts.push(K.acrossY(JN().teardrop(x, B.hole), -J.thick - 1, J.thick + 1));
      cuts.push(K.acrossY(JN().teardrop(x, B.head), J.thick - B.headDepth, J.thick + 1));        // the head sits in this prong
      cuts.push(K.acrossY(JN().hexUp(x, B.nutFlats), -J.thick - 1, -J.thick + B.nutDepth));      // and the nut in that one
    });
    return K.cut(body, cuts);
  }

  /** The parts: buildParts on the hub, with the stubs added and the arms after it. opts: the 3D print tab's options. */
  function build(wasm, design, opts) {
    const hub = hubDesign(design);
    let A = null;
    const o = Object.assign({}, opts, {
      alter: (K, solid, sec, plan) => { A = A || armPlan(design, plan); return alterHub(design, plan, K, solid, sec); },
      extra: (K, add, plan) => {
        A = A || armPlan(design, plan);
        const a = arm(K, A), inPlace = opts && opts.inPlace;
        // in place (tests): where each arm sits on the hub, turned about z onto its line from the driven element
        add("arm", "Arm (print two)", inPlace ? onLine(K, a, A.xd, A.dirs[1]) : a, null,
          "As the file has it, lying flat, the fork's faces standing and every rod's hole vertical, as Yagi Studio's boom pieces print. A brim helps. Print two: both arms are the same part.");
        if (inPlace) add("arm_a", "Arm A, in place", onLine(K, a, A.xd, A.dirs[0]), null, "");
      },
    });
    const R = YS.buildParts(wasm, hub, o);
    // the boom's pieces are the hub's: one piece, or rear and front when it's longer than the bed
    R.parts.filter((p) => /^boom/.test(p.id)).forEach((p) => {
      p.name = p.name.replace(/^Boom, section/, "Hub, section").replace(/^Rear boom/, "Hub, rear piece").replace(/^Front boom/, "Hub, front piece").replace(/^Boom$/, "Hub");
      p.file = p.file.replace(/_boom(_\w+)?\.stl$/, (m, s) => `_hub${s || ""}.stl`);
      p.id = p.id.replace(/^boom/, "hub");
    });
    R.arms = A;
    R.hub = hub;
    return R;
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const A = R.arms, T = YS.twobeam.angleOf(design), L = [];
    L.push(`${design.name}: a two-beam Yagi, beams ${T} degrees apart. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size.map((v) => v.toFixed(0)).join(" x ")} mm. ${p.print}`));
    const JT = J0(), grip = 2 * A.J.thick - JT.bolt.headDepth - JT.bolt.nutDepth + JT.bolt.nut, bolt = [20, 25, 30, 35, 40, 50].find((n) => n >= grip) || Math.ceil(grip);
    L.push("", "Hardware:", `- 4 x M3 x ${bolt} socket head bolts with nuts: two across each arm's fork and the hub's tongue, as on Yagi Studio's booms; the heads in one prong's recesses, the nuts in the other's.`);
    L.push("", "Assembly:",
      "1. Solder the coax and the hairpin (if any) to the driven element's halves in the hub's window first; reach in through the slot at the back.",
      `2. Slide each arm's fork onto its tongue on the hub until the V seats, and bolt it. The arms point ${T} degrees apart.`,
      "3. Push the rods through and centre them, as on the DuvYagi. Arm A's and arm B's rods are cut to the same lengths.",
      "4. Mount the hub's tail as any Yagi Studio boom's: the mast clamp holds the mast where the model has it.");
    L.push("", `Each arm's joint: the tongue's tip ${A.t.toFixed(0)} mm out from the driven element, the fork's tips ${A.tips.toFixed(0)} mm out.`);
    return L.join("\n");
  }

  YS.TWOBEAM_PARTS = { hubDesign, armPlan, build, notes, W, H };
})(typeof self !== "undefined" ? self : globalThis);
