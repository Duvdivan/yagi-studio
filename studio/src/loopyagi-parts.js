/*
 * Yagi Studio: the loop Yagi's printed parts (src/loopyagi.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The boom is a Yagi Studio boom made by parts.js, a rod's hole for each loop's near upright side (2 mm copper), with its M3
 * screws, the fed loop's solder window, the coax's tunnel and the tail every mount fits. The loops stand out to the screws'
 * side, away from the coax's groove.
 *
 * A closed loop can't be pushed through a hole once it's bent, so (designed 2026-12-10):
 *   - each parasitic loop (reflector, directors) is one wire, pushed straight through its hole and centred, then bent in place
 *     round its former; its two ends meet in the middle of the far side, away from the plastic, butted in a short brass
 *     sleeve and soldered;
 *   - the fed loop is two halves, each pushed into the solder window from above or below as a Yagi's driven element's are, and
 *     joined in the middle of the far side the same way.
 * A former is a ring the loop's inside size, its corners the model's radius, with a channel round its edge between two lips
 * that holds the wire's centerline where the model has it; a notch in its near edge fits round the boom and the screws' heads,
 * so it can be held against the boom while the wire is bent round it. Then it's turned in the loop's plane and slid out
 * sideways. It's braced corner to corner, as the bending pulls its corners inward.
 *
 * Frame: the boom's, as parts.js builds it. A former's own frame: flat on the bed, u across the loop (the near side at
 * u = -L/2), v along the near side, z up.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const FORMER = { lip: 1.6, flange: 1.2, play: 0.3, ring: 10, brace: 8, text: 0.9, deep: 0.6 };   // mm: how far each lip stands past the channel's floor, its thickness, the channel's width over the wire, the ring's width, the braces' width, letters 5x that tall, engraved that deep
  const NOTCH = { past: 4, over: 1.5 };   // mm: the notch's depth past the boom's half width (for the screws' heads), and its height past the boom's faces
  const HALF_W = 8;                       // mm: half the boom's width (parts.js BOOM_W 16)

  /** The boom as parts.js wants it: a Yagi along x, a rod for each loop's near side, the mast where the design has it. */
  function boomDesign(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x);
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: null, screws: design.screws,
      elements: els.map((e) => ({ type: e.type, x: e.x, L: e.L, d: e.d, material: e.material })), mast: Object.assign({}, design.mast, { on: true }) });
    d.boomText = "";
    return d;
  }

  /** A rounded rectangle from z0 to z1, centred at (cu, cv). */
  function rounded(K, cu, cv, w, h, r, z0, z1) {
    if (!(r > 0.01)) return K.box(cu - w / 2, cu + w / 2, cv - h / 2, cv + h / 2, z0, z1);
    const parts = [K.box(cu - w / 2 + r, cu + w / 2 - r, cv - h / 2, cv + h / 2, z0, z1), K.box(cu - w / 2, cu + w / 2, cv - h / 2 + r, cv + h / 2 - r, z0, z1)];
    for (const su of [-1, 1]) for (const sv of [-1, 1]) parts.push(K.cyl(cu + su * (w / 2 - r), cv + sv * (h / 2 - r), z0, 2 * r, z1 - z0));
    return K.fuse(parts);
  }

  /** The sizes of one loop's former: the channel's floor (the wire's inside), its corners, the layers' heights. */
  function formerSizes(design, e) {
    const d = e.d, r = design.loop.radius, F = FORMER;
    const core = e.L - d, rc = Math.max(r - d / 2, 0.5), ch = d + F.play;
    return { core, rc, ch, outer: core + 2 * F.lip, ro: rc + F.lip, z1: F.flange, z2: F.flange + ch, z3: 2 * F.flange + ch };
  }

  /** One loop's former: lips and channel round a ring, braced corner to corner, notched at the near edge round the boom. */
  function former(K, design, e, boomHalf, tag) {
    const F = FORMER, s = formerSizes(design, e), hole = s.core - 2 * F.ring;
    const ring = (w, r, z0, z1) => K.cut(rounded(K, 0, 0, w, w, r, z0, z1), [rounded(K, 0, 0, hole, hole, 2, z0 - 1, z1 + 1)]);
    const q = hole / 2;                   // the braces run from corner to corner of the ring's inside: their ends' width stays inside the ring, clear of the channel
    let solid = K.fuse([ring(s.outer, s.ro, 0, s.z1), ring(s.core, s.rc, s.z1 - 0.01, s.z2 + 0.01), ring(s.outer, s.ro, s.z2, s.z3),
      K.bar(-q, -q, q, q, 0, s.z3, F.brace), K.bar(-q, q, q, -q, 0, s.z3, F.brace)]);
    // the notch round the boom: the near side of the wire is at u = -L/2 + 0 (centerline), the boom's middle
    const u0 = -e.L / 2, cuts = [K.box(u0 - s.ch - 5, u0 + HALF_W + NOTCH.past, -(boomHalf + NOTCH.over), boomHalf + NOTCH.over, -1, s.z3 + 1)];
    // where the ends meet: a tick across the far edge's lips, top and bottom
    for (const z of [[s.z3 - F.deep, s.z3 + 1], [-1, F.deep]]) cuts.push(K.box(s.core / 2 - 1, s.outer / 2 + 1, -0.4, 0.4, z[0], z[1]));
    // its name and side, along the top edge's ring
    const label = `${tag} ${(+e.L).toFixed(1)}`, k = F.text, pitch = 5 * k * 0.72;
    cuts.push(...K.word(label, -label.length * pitch / 2, s.core / 2 - F.ring / 2 - 2.5 * k, k, s.z3 - F.deep, s.z3 + 1, 0.6, pitch));
    solid = K.cut(solid, cuts);
    return solid;
  }

  /** The boom's half height at x, from the plan: its top face, or the tail's where it reaches. */
  function boomHalfAt(plan, x) {
    const T = plan.taper;
    return Math.max(T.hz(x), T.zt ? T.zt(x) : 0);
  }

  /** The parts. opts: the 3D print tab's options. */
  function build(wasm, design, opts) {
    const boom = boomDesign(design), o0 = opts || {};
    const o = Object.assign({}, o0, { gauge: false, notches: false, lengths: false });
    const els = design.elements.slice().sort((a, b) => a.x - b.x);
    o.extra = (K, add, plan) => {
      const tags = YS.loopyagi.names(els.length);
      // the wire's bends have to start outside the boom, which is as tall at every frequency
      els.forEach((e, i) => {
        const half = boomHalfAt(plan, plan.rods[i].x);
        if (e.L / 2 - design.loop.radius < half + 2) throw new Error(`These loops are too small for the printed boom: ${tags[i]} is ${(+e.L).toFixed(1)} mm a side, and the boom is ${(2 * half).toFixed(0)} mm tall there. The printed boom suits a loop Yagi up to about 1,900 MHz.`);
      });
      els.forEach((e, i) => {
        const half = boomHalfAt(plan, plan.rods[i].x), s = formerSizes(design, e);
        add(`former_${tags[i].toLowerCase()}`, `Former ${tags[i]} (${(+e.L).toFixed(1)} mm loop)`, former(K, design, e, half, tags[i]), null,
          `As the file has it, flat on the bed. The top lip overhangs the channel ${FORMER.lip} mm, which prints without supports. The channel's floor is ${s.core.toFixed(1)} mm across: check it with calipers.`);
      });
    };
    const R = YS.buildParts(wasm, boom, o);
    R.warnings = (R.plan.warnings || []).filter((w) => !/gauge|notches|rod lengths/.test(w));
    R.warnings.push("The brass sleeves at the far sides and the boom's plastic round each near side aren't in the model; they lower the frequency a little. Sweep it and trim if the valley is low (see the notes).");
    return R;
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const LY = YS.loopyagi, lp = design.loop, L = [], rows = LY.cutRows(design);
    L.push(`${design.name}: a loop Yagi. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push(`Square loops of ${LY.WIRE.name}, sides on the wire's centerline, corners bent round ${lp.radius} mm on the centerline.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut (straighten the wire first, by pulling it or rolling it under a board):");
    rows.forEach((r) => L.push(r.role === "driven" ? `- ${r.name}: 2 x ${(r.L / 2).toFixed(1)} mm, the two halves of the ${r.side} mm fed loop.` : `- ${r.name}: 1 x ${r.L.toFixed(1)} mm, the ${r.side} mm loop.`));
    L.push(`- Brass tube 1/8 in (3.2 mm) across, about 2.5 mm inside: ${rows.length} pieces of ${LY.JOIN.sleeve} mm, one for each loop's far side.`);
    L.push("", "Assembly:");
    L.push(
      "1. The fed loop first, as a Yagi's driven element: bend each half round the upper or lower half of its former, its outer end at the tick on the far edge. Push one half's inner end down into the boom's solder window from the top, the other up from below, so the ends are 3 mm apart in the window.",
      "2. Solder the coax across the gap (center conductor to one half, braid to the other) with the shortest leads you can, a ferrite choke on the coax below the boom. Slide a sleeve over one half's far end, butt the other into it, and solder it. Seal the window with its cap on neutral cure silicone after sweeping.",
      "3. Each other loop: push its wire through its hole until the two ends stand out equally above and below the boom. Hold its former against the boom, the notch round it, on the screws' side, the channel against the wire. Bend the wire round the top corner, along the top, round the far corner and down to the tick; the same below. The ends meet at the tick: trim them to butt, slide a sleeve over the joint and solder it.",
      "4. Turn each former in the loop's plane and slide it out sideways. Square up each loop by eye and tighten its screw.");
    L.push("", "Then: mount the tail as any Yagi Studio boom's and sweep at the connector. The fed loop's size sets where the valley falls: if it's well off, measure each loop's sides on the wire's centerline and enter them on the Tune tab, which works out what to change from your sweep. A loop bent a little small or large is easier to rebend on its former than to cut again.");
    return L.join("\n");
  }

  YS.LOOP_PARTS = { boomDesign, build, notes, former, formerSizes, boomHalfAt, FORMER, NOTCH };
})(typeof self !== "undefined" ? self : globalThis);
