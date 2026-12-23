/*
 * Yagi Studio: a Moxon's printed parts (src/moxon.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The boom is a Yagi Studio boom with two rods, made by parts.js: a level bar as tall as the tail (a dipole's arm is the same),
 * so each element's middle passes through 38 mm of plastic and stands firm, with the driven element's solder window, the coax's
 * tunnel and the tail every mount fits (the owner's mast clamp, the painter pole, the grip, the tripod, the node pod). To it:
 *
 * Rod (1/8 in brass), the owner's choices of 2026-12-09:
 *   - a bending jig: a flat plate with a wall the rod lies against, two posts the bend's size the width apart, and a rail past
 *     each that stops the tail at 90 degrees, marked where each tail ends. The posts are sleeves on M3 screws, so the steel takes
 *     the bending load: a printed post standing on the plate would take it across its layers, where prints are weakest;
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
  const JIG = { plate: 4, wall: 5, post: 8, rail: 4, margin: 6, screw: 3.3, nut: 5.9, nutDeep: 2.6, play: 0.15, mark: 0.6 };   // mm: plate thick, wall and rails tall, post tall, rail wide, around, the M3's hole, nut across flats, its pocket deep, the rod's room, marks deep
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
   * A groove or rail along a path in the xz plane, from y0 to y1, w wide: one outline, its two sides offset from the path, so its
   * corners follow the bends smoothly (bars with square ends, laid point by point, left them jagged and the mesh full of slivers).
   * It runs on past the path's first point by from and past its last by to.
   */
  function alongXZ(K, path, y0, y1, w, from, to) {
    // the path without the points that lie on a straight line between their neighbours
    const pts = path.filter((p, i) => {
      if (!i || i === path.length - 1) return true;
      const a = path[i - 1], b = path[i + 1];
      return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-6 * Math.hypot(b[0] - a[0], b[1] - a[1]);
    });
    const dirs = pts.slice(1).map((p, i) => { const n = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]); return [(p[0] - pts[i][0]) / n, (p[1] - pts[i][1]) / n]; }), m = pts.length - 1;
    const left = [], right = [];
    pts.forEach((p, i) => {
      const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(m - 1, i)], k = 1 + a[0] * b[0] + a[1] * b[1];      // a mitre between the two directions
      const nx = -(a[1] + b[1]) / k, nz = (a[0] + b[0]) / k, along = i === 0 ? -from : i === m ? to : 0;
      const q = [p[0] + along * b[0], p[1] + along * b[1]];
      left.push([q[0] + nx * w / 2, q[1] + nz * w / 2]); right.push([q[0] - nx * w / 2, q[1] - nz * w / 2]);
    });
    return K.acrossY(right.concat(left.reverse()), y0, y1);
  }

  /** Each element's centreline in the boom's frame, as [x, z] points, in pieces either side of the boom (|z| past zt). */
  function paths(design, x0, zt) {
    const out = [];
    for (const e of design.elements) {
      const at = YS.moxon.pointAt(design, e), half = e.L / 2, n = Math.ceil(e.L / 1.2);
      for (const sg of [1, -1]) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const s = sg * half * i / n, p = at(s);
          if (Math.abs(p.z) < zt - 0.5) continue;
          pts.push([p.x - x0, p.z]);
        }
        if (pts.length > 1) out.push({ e, pts });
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
    // each path starts 0.5 mm inside the boom's side or less: the rails run just into it, never down the wire's holes there
    const rails = P.map((p) => alongXZ(K, p.pts, yBack, yTop, d + 2 * PLATE.rail, 0, d / 2 + PLATE.rail));
    let s = K.fuse([solid, ...web, ...rails]);
    // the groove: the wire's room down to its centre and past, its mouth a little narrower so the wire snaps in and stays. The room
    // runs INTO past the boom's side, into the wire's hole there, so the wire goes straight through from groove to groove (until
    // 2026-12-23 the rails closed the holes' ends: published, never built)
    const grooves = P.map((p) => alongXZ(K, p.pts, yw - d / 2 - PLATE.play / 2, yw + d / 2, d + PLATE.play, INTO, d / 2))
      .concat(P.map((p) => alongXZ(K, p.pts, yw + d / 2 - 0.01, yTop + 1, d - PLATE.lip, 0, d / 2)));
    s = K.cut(s, grooves);
    return s;
  }

  /** The bending jig: flat on the bed, the rod lying against its wall, a post at each bend, a rail past it. */
  function jig(K, design) {
    const m = design.moxon, d = design.elements[0].d, r = m.r, a = m.A / 2, post = 2 * (r - d / 2), tail = Math.max(m.B, m.D);
    const P = JIG.plate, u1 = a + d / 2 + JIG.play + JIG.rail + JIG.margin + 9,      // room past each rail for its names
      v0 = -d / 2 - JIG.play - JIG.wall - 2, v1 = tail + d / 2 + 6;
    let s = K.box(-u1, u1, v0, v1, 0, P);
    const parts = [s];
    // the wall the rod lies against, its face at the rod's back: the rod's centreline is at v = 0
    parts.push(K.box(-(a - r), a - r, -d / 2 - JIG.play - JIG.wall, -d / 2 - JIG.play, P, P + JIG.wall));
    // a rail past each bend: the tail's outside lies on it at 90 degrees
    for (const sg of [-1, 1]) parts.push(K.box(sg > 0 ? a + d / 2 + JIG.play : -(a + d / 2 + JIG.play + JIG.rail), sg > 0 ? a + d / 2 + JIG.play + JIG.rail : -(a + d / 2 + JIG.play), r, v1 - 1, P, P + JIG.wall));
    // the posts, sleeves round M3 screws: the rod's inside rests on them
    for (const sg of [-1, 1]) parts.push(K.cyl(sg * (a - r), r, P - 0.01, post, JIG.post));
    s = K.fuse(parts);
    const cuts = [];
    for (const sg of [-1, 1]) {
      cuts.push(K.cyl(sg * (a - r), r, -1, JIG.screw, P + JIG.post + 2));
      cuts.push(K.hex(sg * (a - r), r, JIG.nut + 0.3, -0.01, JIG.nutDeep));       // the nut under the plate
      // where each tail ends: a notch across the rail's top, named
      for (const [t, name] of [[m.D, "REF"], [m.B, "DE"]]) {
        const v = t + d / 2, u = sg * (a + d / 2 + JIG.play + JIG.rail / 2);
        cuts.push(K.box(u - JIG.rail, u + JIG.rail, v - 0.3, v + 0.3, P + JIG.wall - JIG.mark, P + JIG.wall + 1));
        cuts.push(...K.word(name, sg > 0 ? u + JIG.rail / 2 + 1 : u - JIG.rail / 2 - 1 - name.length * 3.6, v - 1.5, 0.6, P - JIG.mark, P + 1, 0.5, 3.6));
      }
    }
    // the middle and the driven element's gap, marked on the wall's top
    cuts.push(K.box(-0.3, 0.3, -d / 2 - JIG.play - JIG.wall, -d / 2 - JIG.play, P + JIG.wall - JIG.mark, P + JIG.wall + 1));
    for (const sg of [-1, 1]) cuts.push(K.box(sg * design.gap / 2 - 0.2, sg * design.gap / 2 + 0.2, -d / 2 - JIG.play - JIG.wall / 2, -d / 2 - JIG.play, P + JIG.wall - JIG.mark, P + JIG.wall + 1));
    return K.cut(s, cuts);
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
    const o = Object.assign({}, o0, { gauge: false, notches: false, customText: "", windowCap: true });
    if (wire) Object.assign(o, { label: false, brand: false, lengths: false, screws: false,
      alter: (K, solid, sec, plan) => plate(K, design, solid, plan),
      boomTurn: [90, 0, 0], boomName: "Boom and frame",
      boomPrint: "As the file has it, lying on the plate's back with the groove up, so the boom lies on its side. A brim helps. Press the wire in after the solder joints at the feed are done." });
    o.extra = (K, add) => {
      if (!wire) {
        add("bending_jig", "Bending jig", jig(K, design), null,
          "As the file has it, flat on the bed, the posts and the wall up. Two M3 x 16 screws up through the plate into the posts, nuts in the pockets underneath: the screws take the bending load, the posts only shape the bend.");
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

  /** Notes to keep with the files. */
  function notes(design, R) {
    const m = design.moxon, wire = m.form === "wire", L = [], rows = YS.moxon.cutRows(design);
    L.push(`${design.name}: a Moxon rectangle. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push(`Sizes on the centrelines: A ${m.A} (width), B ${m.B} (driven tails), C ${m.C} (gap), D ${m.D} (reflector tails) mm; corners bent round ${m.r} mm.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut:");
    rows.forEach((r) => L.push(r.role === "driven" ? `- Driven element: 2 x ${((r.L - design.gap) / 2).toFixed(1)} mm, a ${design.gap} mm gap between.` : `- Reflector: 1 x ${r.L.toFixed(1)} mm.`));
    L.push("", "Assembly:");
    if (!wire) L.push(
      "1. Bend: mark the reflector's middle and lay it against the jig's wall, centred on the middle mark; bend each end round its post onto the rail. The tip should reach the REF notch. The driven element: lay each half with its inner end on a gap mark and bend its outer end the same way; its tip reaches the DE notch. Brass springs back a little: ease it the last few degrees past by hand off the jig.",
      "2. Push the reflector's middle through the boom's back hole and each driven half into the solder window and out through its hole, the tails all turned toward each other.",
      "3. Solder the coax across the driven element's gap (centre to one half, braid to the other), with a ferrite choke on the coax below. Seal the window with its cap on neutral cure silicone after sweeping.",
      `4. Set the tips ${m.C} mm apart top and bottom with the gap gauge, then take it out${R.parts.some((p) => p.id === "tip_clip") ? ", or snap the clips on" : ""}.`);
    else L.push(
      "1. Strip the cable's insulation. Thread the reflector's wire through the boom's back hole and centre it; the driven halves into the solder window and out through the front hole.",
      "2. Solder the coax across the driven element's gap, with a ferrite choke on the coax below.",
      "3. Bend each wire at the frame's corners and press it into the groove all along; the groove sets the gap. A dab of silicone holds it where it's loose.");
    L.push("", "Then: mount the tail as any Yagi Studio boom's, sweep at the connector, and trim the tails (0.5 mm a time) if the valley is low.");
    return L.join("\n");
  }

  YS.MOXON_PARTS = { boomDesign, build, notes, jig, gauge, clip, PLATE, JIG };
})(typeof self !== "undefined" ? self : globalThis);
