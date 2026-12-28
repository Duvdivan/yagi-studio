/*
 * Yagi Studio: a Moxon's printed parts (src/moxon.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The boom is a Yagi Studio boom with two rods, made by parts.js: a level bar as tall as the tail (a dipole's arm is the same),
 * so each element's middle passes through 38 mm of plastic and stands firm, with the driven element's solder window, the coax's
 * tunnel and the tail every mount fits (the owner's mast clamp, the painter pole, the grip, the tripod, the node pod). To it:
 *
 * Rod (1/8 in brass), the owner's choices of 2026-12-09:
 *   - a bending jig for one corner at a time: a wall the rod lies against, a post the bend's size, and a rail behind the post that
 *     the tail meets a few degrees past square, as brass springs back that much. The post is a sleeve on an M3 screw, so the steel
 *     takes the bending load: a printed post standing on the plate would take it across its layers, where prints are weakest. Lines
 *     past the bend say where each rod's straight end goes, so the bend comes at the right place. One corner, because the reflector
 *     goes through the boom's closed hole with one end still straight: its second bend is made with the boom hanging on it, beside
 *     the jig (until 2026-12-27 a two-post jig bent both ends first, and the rod could never have gone in; its rails also stood
 *     where the tails had to swing, and its marks were half a rod out);
 *   - a gap gauge, a block C thick, slid between the tips to set them and taken out again: plastic left at the tips, where the
 *     voltage peaks, detunes them most;
 *   - optional clips (off unless chosen) that snap over each pair of tips and hold the gap, at that cost: trim the tails.
 * Wire (1.38 mm solid copper): a solid plate fused to the boom, in the antenna's plane, with a groove on its face that holds the
 * wire's whole shape, its corners included; the wire's middles pass through the boom's holes as rods do. It prints lying on
 * the plate's back, the groove up. The plate is a 3 mm web with raised rails along the groove, not a slab, to keep the plastic
 * down; its plastic lowers the frequency by an amount the model leaves out (trim the tails).
 *
 * Frame: the boom's, as parts.js builds it: x along the boom from the reflector (rods at their own x), y across it, z up the rods.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const PLATE = { web: 3, rail: 3.5, margin: 7, over: 0.4, play: 0.1, lip: 0.1 };   // mm: the wire frame's web, the rails' width each side of the groove, past the wire all round, the rail's top over the wire, the groove over the wire, its mouth under it
  /* The bending jig, mm. Its frame: u along the rod from the element's middle, v the way the tail turns, both on the rod's centerline. */
  const JIG = {
    wall: 5, high: 5,          // the wall the rod lies against, thick and tall
    reach: [30, 45],           // its length: at least the first where the boom leaves room, never over the second
    least: 14,                 // shorter than this it can't hold the rod against the bend: too small a Moxon for its boom
    clear: 3,                  // between the jig and the boom hanging on the rod beside it
    under: 1,                  // under the boom's side (with its raised writing), so it hangs clear of the table
    level: 9.6,                // up to this gap the plate is as thick as the gap gauge, which then holds the far tail level
    tall: 16.4,                // the post's top above the table, for an M3 x 16 down through it
    screw: 3.3, nut: 5.9, nutDeep: 2.6,      // the screw's hole, the nut's pocket across its flats and deep
    play: 0.15,                // the rod's room along the wall
    past: 5,                   // degrees past square the rail lets the tail go: it springs back about two
    margin: 6, end: 14,        // plate past the tail's tip, and past the longest rod's line for its name
    mark: 0.6, line: 0.6,      // how deep the marks are, and how wide
  };
  const GAUGE = { len: 44, w: 14 };            // mm: the gap gauge's length and width (its thickness is the gap)
  const CLIP = { reach: 7, wall: 1.8, snap: 0.15, spine: 2 };   // mm: how far each jaw runs along its tail, the walls round the rod, the mouth narrower than the rod, the back under the gap
  const INTO = 3;                              // mm: how far each groove's room runs on into the wire's hole through the boom
  const HALF_W = 8;                            // mm: half the boom's width (parts.js BOOM_W 16)

  /** The boom as parts.js wants it: a two-rod Yagi along x, the mast where the design has it, level as a dipole's arm is. */
  function boomDesign(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x);
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: null, screws: design.screws,
      elements: els.map((e) => ({ type: e.type, x: e.x, L: e.L, d: e.d, material: e.material })), mast: Object.assign({}, design.mast, { on: true }) });
    d.levelHub = true;
    d.boomText = "";
    return d;
  }

  /**
   * A groove or rail along a path in the xz plane, from y0 to y1, w wide: one outline, each side w / 2 off the path along its own
   * normal, so its corners follow the bends smoothly (bars with square ends, laid point by point, left them jagged and the mesh
   * full of slivers). Wider than the bend's radius each way, the inside of the bend is a plain corner: following the arc there
   * folded the outline over itself, and the STEP file lost its whole plate for it (2026-12-27). It runs on past the path's first
   * point by from and past its last by to. path: from paths.
   */
  function alongXZ(K, path, y0, y1, w, from, to) {
    const { pts, r, bend } = path, last = pts.length - 1, a = pts[bend[0]], b = pts[bend[1]];      // the bend's first and last points
    const inner = w / 2 > r ? Math.sign(a[2] * b[3] - a[3] * b[2]) : 0;      // which side is inside the bend, where that needs the corner: 1 the left
    const corner = [a[0] + a[2] * (r - w / 2) + b[2] * w / 2, a[1] + a[3] * (r - w / 2) + b[3] * w / 2];
    const side = (sg) => {
      const out = [];
      pts.forEach(([x, z, tx, tz], i) => {
        if (inner === sg && i >= bend[0] && i <= bend[1]) { if (i === bend[0]) out.push(corner); return; }
        const on = i === 0 ? -from : i === last ? to : 0;
        out.push([x + on * tx - sg * tz * w / 2, z + on * tz + sg * tx * w / 2]);
      });
      return out;
    };
    return K.acrossY(side(-1).concat(side(1).reverse()), y0, y1);
  }

  /**
   * Each element's centerline in the boom's frame, in two pieces, from just inside the boom's side (at zt) out to the tip: points
   * [x, z] and the way it runs there (tx, tz), at the ends of its straights and every few degrees round its bend.
   */
  function paths(design, x0, zt) {
    const out = [], m = design.moxon, bend = m.A / 2 - m.r, arc = Math.PI / 2 * m.r, N = 12;
    for (const e of design.elements) {
      const at = YS.moxon.pointAt(design, e), along = [zt - 0.5];
      for (let i = 0; i <= N; i++) along.push(bend + arc * i / N);
      along.push(e.L / 2);
      for (const sg of [1, -1]) {
        // pointAt runs up the straight middle on both sides; here it's outward, up to where the bend starts
        out.push({ e, r: m.r, bend: [1, N + 1], pts: along.map((s, i) => { const p = at(sg * s); return i < 2 ? [p.x - x0, p.z, 0, sg] : [p.x - x0, p.z, p.tx, p.tz]; }) });
      }
    }
    return out;
  }

  /** The wire's plate, added to the boom's solid: the web, the rails, then the groove. */
  function plate(K, design, solid, plan) {
    const m = design.moxon, els = design.elements.slice().sort((a, b) => a.x - b.x), x0 = els[0].x - plan.rods[0].x;
    const zt = plan.taper.zt(plan.rods[0].x), d = els[0].d, yw = 0;     // the wire's centre in the boom's middle, where its holes are
    const yBack = -HALF_W, yTop = yw + d / 2 + PLATE.over, Z = m.A / 2 + d / 2 + PLATE.margin;
    const xa = els[0].x - x0 - d / 2 - PLATE.margin, xb = Math.max(els[1].x - x0 + d / 2 + PLATE.margin, plan.rods[1].x + 6);
    const P = paths(design, x0, zt);
    const web = [K.box(xa, xb, yBack, yBack + PLATE.web, zt - 1, Z), K.box(xa, xb, yBack, yBack + PLATE.web, -Z, -zt + 1)];
    // each path starts 0.5 mm inside the boom's side: the rails run just into it, never down the wire's holes there
    const rails = P.map((p) => alongXZ(K, p, yBack, yTop, d + 2 * PLATE.rail, 0, d / 2 + PLATE.rail));
    let s = K.fuse([solid, ...web, ...rails]);
    // the groove: the wire's room down to its centre and past, its mouth a little narrower so the wire snaps in and stays. The room
    // runs INTO past the boom's side, into the wire's hole there, so the wire goes straight through from groove to groove (until
    // 2026-12-23 the rails closed the holes' ends: published, never built)
    const grooves = P.map((p) => alongXZ(K, p, yw - d / 2 - PLATE.play / 2, yw + d / 2, d + PLATE.play, INTO, d / 2))
      .concat(P.map((p) => alongXZ(K, p, yw + d / 2 - 0.01, yTop + 1, d - PLATE.lip, 0, d / 2)));
    s = K.cut(s, grooves);
    return s;
  }

  /** The boom's half height at the elements, from its plan: how much of each element's middle is inside it. */
  function boomHalfOf(plan) {
    const T = plan.taper;
    return Math.max(...plan.rods.map((r) => Math.max(T.hz(r.x), T.zt ? T.zt(r.x) : 0)));
  }

  /** The bending jig's sizes; boomHalf: half the boom's height, which hangs on the reflector while its second end is bent. */
  function jigSizes(design, boomHalf) {
    const m = design.moxon, d = design.elements[0].d, r = m.r, bend = m.A / 2 - r;
    const low = Math.ceil((HALF_W + JIG.under - d / 2) / 0.2 - 1e-9) * 0.2;       // the rod this high keeps the boom off the table
    const level = m.C >= low && m.C <= JIG.level, plate = level ? m.C : low;
    // the wall: clear of the boom at the rod's middle, or of the boom slid along to the bent end where that leaves too little
    const from = Math.max(Math.min(boomHalf + JIG.clear, bend - JIG.reach[0]), bend - JIG.reach[1], 2 * boomHalf + JIG.clear - bend);
    const end = (t) => bend + Math.PI / 2 * r + t - r;      // where the straight rod's end goes, for a tail t long from the upright's centerline
    return { d, r, bend, post: r - d / 2, level, plate, from, wall: bend - from, top: Math.max(JIG.tall, plate + d + 3),
      marks: [["REF", m.D, end(m.D)], ["DE", m.B, end(m.B)]] };
  }

  /** The bending jig for one corner: flat on the bed, its frame as JIG says, the table at z = 0 and the rod lying on the plate. */
  function jig(K, design, boomHalf) {
    const J = jigSizes(design, boomHalf), { d, r, bend, post, plate: P, top } = J, a = bend + r, longest = Math.max(...J.marks.map((q) => q[1])), lean = JIG.past * Math.PI / 180;
    const v0 = -d / 2 - JIG.play - JIG.wall - 2, v1 = longest + JIG.margin, ref = Math.max(...J.marks.map((q) => q[2]));
    // the rail's face: tangent to the post at square and a few degrees more, so the tail can go past square and spring back to it
    const face = (v) => bend + post * Math.cos(lean) - (v - r - post * Math.sin(lean)) * Math.tan(lean);
    const parts = [
      K.box(J.from, a + d / 2 + 7, v0, v1, 0, P), K.box(J.from, ref + JIG.end, v0, 9, 0, P),      // an L: nothing where the tail only swings over
      K.box(J.from, bend, -d / 2 - JIG.play - JIG.wall, -d / 2 - JIG.play, P - 0.01, P + JIG.high),
      K.cyl(bend, r, P - 0.01, 2 * post, top - P + 0.01),
      K.prism([[bend - post, r], [face(r + post * Math.sin(lean)), r + post * Math.sin(lean)], [face(v1 - 2), v1 - 2], [bend - post, v1 - 2]], P - 0.01, top),
    ];
    const cuts = [K.cyl(bend, r, -1, JIG.screw, top + 2), K.hex(bend, r, JIG.nut, -1, JIG.nutDeep)], z = [P - JIG.mark, P + 1], w = JIG.line / 2;
    // the line a square tail springs back along, beside its outside
    cuts.push(K.box(a + d / 2 + 0.2, a + d / 2 + 0.2 + JIG.line, r, v1 - 1, z[0], z[1]));
    J.marks.forEach(([name, t, end], i) => {
      // where the straight rod's end goes before it's bent: a line across the plate, named past it, the two names either side of the rod
      const near = d / 2 + 1.8, up = i === 0;
      cuts.push(up ? K.box(end - w, end + w, -near, 8, z[0], z[1]) : K.box(end - w, end + w, v0 - 1, near, z[0], z[1]));
      cuts.push(...K.word(name, end + 1.2, up ? 4.4 : v0 + 1.2, 0.6, z[0], z[1], 0.5, 3.6));
      // and where its tip is once bent: a groove down the rail's face and across its top, named on the plate behind it
      cuts.push(K.box(face(t) - 0.6, a, t - w, t + w, P, top + 1), K.box(bend - post - 1, a, t - w, t + w, top - JIG.mark, top + 1));
      cuts.push(...K.word(name, bend - post - 1.4 - 3.6 * name.length, t - 1.5, 0.6, z[0], z[1], 0.5, 3.6));
    });
    return K.cut(K.fuse(parts), cuts);
  }

  /** The gap gauge: a block the gap's thickness, named. */
  function gauge(K, design) {
    const C = design.moxon.C, label = `GAP ${C.toFixed(1)}`;
    return K.cut(K.box(0, GAUGE.len, 0, GAUGE.w, 0, C), K.word(label, 4, GAUGE.w / 2 - 2.5, 1, C - 0.6, C + 1, 0.6, 4));
  }

  /** A clip over a pair of tips: a jaw round each tail, open on one side to snap on, joined by a thin back under the gap. */
  function clip(K, design) {
    const C = design.moxon.C, d = design.elements[0].d, R = d / 2, W = CLIP.wall, x1 = C / 2 + CLIP.reach;
    const body = K.box(-x1, x1, -(R + CLIP.spine), R + 0.6, -(R + W), R + W);
    const seat = K.at(K.turn(K.cyl(0, 0, -x1 - 1, d + 0.1, 2 * x1 + 2), [0, 90, 0]), [0, 0, 0]);
    const mouth = K.box(-x1 - 1, x1 + 1, 0, R + 2, -(R - CLIP.snap), R - CLIP.snap);
    const gapAir = K.box(-C / 2 + 0.6, C / 2 - 0.6, -R, R + 2, -(R + W) - 1, R + W + 1);
    return K.cut(body, [seat, mouth, gapAir]);
  }

  /** The parts. opts: the 3D print tab's options, and clip. */
  function build(wasm, design, opts) {
    const wire = design.moxon.form === "wire", boom = boomDesign(design), o0 = opts || {};
    const o = Object.assign({}, o0, { gauge: false, notches: false, customText: "", windowCap: true, allowance: 0 });      // its lengths are cut as they are: no extra to trim off the driven element
    if (wire) Object.assign(o, { label: false, brand: false, lengths: false, screws: false,
      alter: (K, solid, sec, plan) => plate(K, design, solid, plan),
      boomTurn: [90, 0, 0], boomName: "Boom and frame",
      boomPrint: "As the file has it, lying on the plate's back with the groove up, so the boom lies on its side. A brim helps. Press the wire in after the solder joints at the feed are done." });
    o.extra = (K, add, plan) => {
      const half = boomHalfOf(plan), bend = design.moxon.A / 2 - design.moxon.r, J = wire ? null : jigSizes(design, half);
      // the boom's as tall at every frequency, and a Moxon isn't: past about 1,600 MHz there's nothing left beside it to bend
      if (wire ? bend < half + 2 : J.wall < JIG.least) throw new Error(`This Moxon is too small for its printed boom: its bends start ${bend.toFixed(1)} mm from its middle, and the boom takes up ${half.toFixed(1)} mm of that. The printed boom suits a Moxon up to about ${wire ? "1,900" : "1,600"} MHz.`);
      if (!wire) {
        add("bending_jig", "Bending jig", jig(K, design, half), null,
          "As the file has it, flat on the bed, the post up. An M3 x 16 screw goes down through the post and the plate into a nut in the pocket underneath: the steel takes the bending load, the post only shapes the bend.");
        add("gap_gauge", "Gap gauge", gauge(K, design), null, "As the file has it, flat on the bed. Its thickness is the gap: check it with calipers.");
        if (o0.clip) add("tip_clip", "Tip clip (print two)", clip(K, design), [90, 0, 0], "On its back, the jaws up. Print two, one for each pair of tips.");
      }
    };
    const R = YS.buildParts(wasm, boom, o);
    R.warnings = (R.plan.warnings || []).filter((w) => !/Yagi Studio's name|up arrow|gauge|notches/.test(w));
    if (wire) R.warnings.push("The frame's plastic lies along the wire and lowers its frequency by an amount the model leaves out: cut the tails 1 mm long and trim them on the VNA.");
    if (o0.clip && !wire) R.warnings.push("The clips put plastic at the tips, where it lowers the frequency most: sweep with them on, and trim the tails.");
    return R;
  }

  /**
   * How the rods are bent and go into the boom, step by step: the notes' and the cut list's words. The order matters: with both
   * ends bent, the reflector can't go through the boom's hole. plan: the boom's, or none for the usual 38 mm tall one.
   */
  function bendSteps(design, plan) {
    const J = jigSizes(design, plan ? boomHalfOf(plan) : 19.15);
    return [
      "The jig: push an M3 nut into the pocket underneath and run an M3 x 16 screw down through the post into it, tight. Hold or clamp the jig to a table.",
      `The reflector's first end: lay the rod against the wall with its end on the line marked REF, past the post. Hold it hard against the wall, and push the end round the post until it meets the rail, slowly, keeping it flat on the plate. Let go: it should spring back to lie along the line beside it, square, its tip at the groove marked REF. If it's short of square, bend it again. A piece of tube slipped over the end helps, as it's short.`,
      `The reflector's second end is bent with the boom on it, as a rod with both ends bent can't go through the hole. Push the straight end through the boom's back hole, the bent tail pointing to the boom's front, and slide the boom along to the bend. Lay the rod in the jig with its straight end on the REF line, the boom hanging beside the jig. Both tails must point the same way and lie flat: rest the bent one on ${J.level ? "the gap gauge, which is as thick as the jig's plate" : `something ${J.plate.toFixed(1)} mm thick, as the jig's plate is`}. Then bend it as you did the first.`,
      "The driven element's halves have one bend each: lay each with its end on the line marked DE, and bend it the same way, its tip at the groove marked DE.",
      "Center the reflector in the boom and tighten its screw. Push the driven halves in from outside, straight ends first, one from the top and one from the bottom, until their inner ends stand in the solder window with the gap between them, the tails pointing back at the reflector's.",
    ];
  }
  const BRASS_TIP = "Some brass rod is made for machining (alloy 360) and can crack in a bend this tight. Try an offcut first: if it cracks, heat the place to a dull red, let it cool, and bend it cold.";

  /** Notes to keep with the files. */
  function notes(design, R) {
    const m = design.moxon, wire = m.form === "wire", L = [], rows = YS.moxon.cutRows(design);
    L.push(`${design.name}: a Moxon rectangle. EXPERIMENTAL: NOT YET BUILT OR SWEPT.`, "");
    L.push(`Sizes on the centerlines: A ${m.A} (width), B ${m.B} (driven tails), C ${m.C} (gap), D ${m.D} (reflector tails) mm; corners bent round ${m.r} mm.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut:");
    rows.forEach((r) => L.push(r.role === "driven" ? `- Driven element: 2 x ${((r.L - design.gap) / 2).toFixed(1)} mm, a ${design.gap} mm gap between.` : `- Reflector: 1 x ${r.L.toFixed(1)} mm.`));
    L.push("", "Assembly:");
    if (!wire) L.push(...bendSteps(design, R.plan).map((s, i) => `${i + 1}. ${s}`),
      "6. Solder the coax across the driven element's gap (center to one half, braid to the other), with a ferrite choke on the coax below. Seal the window with its cap on neutral cure silicone after sweeping.",
      `7. Set the tips ${m.C} mm apart top and bottom with the gap gauge, then take it out${R.parts.some((p) => p.id === "tip_clip") ? ", or snap the clips on" : ""}.`);
    else L.push(
      "1. Strip the cable's insulation. Thread the reflector's wire through the boom's back hole and center it; the driven halves into the solder window and out through the front hole.",
      "2. Solder the coax across the driven element's gap, with a ferrite choke on the coax below.",
      "3. Bend each wire at the frame's corners and press it into the groove all along; the groove sets the gap. A dab of silicone holds it where it's loose.");
    if (!wire) L.push("", BRASS_TIP);
    L.push("", "Then: mount the tail as any Yagi Studio boom's, sweep at the connector, and trim the tails (0.5 mm a time) if the valley is low.");
    return L.join("\n");
  }

  YS.MOXON_PARTS = { boomDesign, build, notes, jig, jigSizes, boomHalfOf, bendSteps, BRASS_TIP, gauge, clip, PLATE, JIG };
})(typeof self !== "undefined" ? self : globalThis);
