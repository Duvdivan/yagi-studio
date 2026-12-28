/*
 * Yagi Studio: the corner reflector's printed parts (src/corner.js). EXPERIMENTAL: none printed yet.
 *
 * The dipole stands at the tip of the vertical dipole's arm (parts.js: the tested tail, coax tunnel and solder window), which
 * runs back through the corner's vertex to the mount, so every Yagi Studio mount fits. At the vertex a post stands up from the
 * arm and another hangs below it, each a saddle over the arm, the two bolted together through it; at each post's far end a
 * block takes the rails' ends at +-45 degrees. Each rail is a straight bar with a hole for every reflector rod; the rods go
 * through the top and bottom rails. All four rails are alike, and so are the two posts.
 *
 * Print orientation: the arm as every boom (rods' holes upright); each post standing on its block, the saddle up; each rail
 * flat, its holes upright, so they come out round. Millimetres, in the arm's frame: x along it from where a reflector would be,
 * the vertex at VERTEX_IN, up +z.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const RAIL = { w: 10, h: 10, inner: 6, past: 8, top: 2 };   // mm: a rail's width and height, where it starts from the vertex, how far it runs past the last rod, and how far the rods stand past its outer face
  const NOTCH = { to: 5, up: 2.4 };      // mm: how far ahead of the arm's start, and up from its middle, a saddle's back corner is cut away for the coax
  const POST = { w: 20, wall: 3, play: 0.2, bolts: [8, -8], bolt: 3.4 };   // the post: its square (20 mm: wind on the big reflectors, 37 N at 45 m/s, bends it across its layers at about 1.8 MPa), the saddle's walls, room round the arm, its two bolts' x from the vertex, their hole
  const SOCKET = { play: 0.2, depth: 16, wall: 3, screw: 3.4, pilot: 2.6, screwAt: 6 };   // a rail's socket in the block: room round the rail, how deep, the walls, an M3 screw down through it into the rail (pilot), that far into the socket
  const LAP = { past: 6 };         // mm a split rail's lap runs past each of its two rods' holes
  const FIT = 0.15;                // rod holes over the rod, mm, before the print tab's own fit

  /** The arm as a vertical dipole's: its one rod the dipole, its tail where a Yagi's would be, the vertex VERTEX_IN along it. */
  function armDesign(design) {
    const C = YS.corner, c = design.corner, e = design.elements[0], md = design.mast.on ? design.mast.d : 42;
    const arm = C.VERTEX_IN + c.S;
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: null, screws: design.screws,
      elements: [{ type: "driven", x: arm, L: e.L, d: e.d, material: e.material }], mast: { on: true, d: md, behind: (YS.mastBehind ? YS.mastBehind(md) : 74.5) + arm, length: design.mast.length } });
    d.kind = "dipole";
    d.boomText = "";
    // no writing where the posts' saddles go: raised letters there would hold them off the arm (from about 1,000 MHz the arm's short enough for it)
    d.keepClear = [[C.VERTEX_IN + Math.min(...POST.bolts) - 7 - arm, C.VERTEX_IN + Math.max(...POST.bolts) + 7 - arm]];
    return d;
  }

  /**
   * The reflector's layout for the post and rails: the angle between its two sides, each side's length, the rods' pitch, height
   * and places along a side from the vertex, whether a screw pins each rail in its socket, and the posts' bolts and their
   * saddle's front edge where they aren't POST's (bolts, front). The corner reflector's, or
   * another's (src/biquad-parts.js: a flat reflector, its rods half a pitch off the middle, the first through the post's block,
   * pinning the rail itself).
   */
  function layoutOf(design) {
    const c = design.corner, n = Math.floor(c.side / c.sp + 1e-6);
    return { angle: c.angle, side: c.side, sp: c.sp, rodLen: c.rodLen, rodsAt: Array.from({ length: n }, (_, i) => (i + 1) * c.sp), screw: true };
  }

  /** Where the rails' outer faces and centres are, z, and the post's reach. */
  function levels(design, plan, lay) {
    const c = lay || layoutOf(design), zr = c.rodLen / 2 - RAIL.top - RAIL.h / 2, arm = plan.sizes.h / 2;
    return { zr, arm, railTop: zr + RAIL.h / 2 };
  }

  /** The arm with two bolt holes across it at the vertex, for the posts' saddles. */
  function alterArm(K, design, solid, plan) {
    const vx = YS.corner.VERTEX_IN, L = levels(design, plan), cuts = [];
    for (const bx of POST.bolts) cuts.push(K.cylY(vx + bx, -20, L.arm / 2 - 1, POST.bolt, 40), K.cylY(vx + bx, -20, -(L.arm / 2 - 1), POST.bolt, 40));
    return K.cut(solid, cuts);
  }

  /**
   * One post, the upper (the lower is the same, turned over): the saddle over the arm's top half, the column up to the rails,
   * and the block with a socket for each rail at +-45 degrees about the vertex. Made upright in the arm's frame.
   */
  function post(K, design, plan, layout) {
    const c = layout || layoutOf(design), vx = YS.corner.VERTEX_IN, L = levels(design, plan, c), half = plan.sizes.w / 2 + POST.play, W = POST.wall;
    const h = c.angle / 2 * Math.PI / 180, sw = RAIL.w + 2 * SOCKET.play, sh = RAIL.h + 2 * SOCKET.play, bw = sw + 2 * SOCKET.wall, bh = sh + 2 * SOCKET.wall;
    const bolts = c.bolts || POST.bolts, x0 = vx + Math.min(...bolts) - 7, x1 = vx + (c.front === undefined ? Math.max(...bolts) + 7 : c.front);
    const parts = [];
    // the saddle: over the arm from its top down to its middle, open below
    parts.push(K.box(x0, x1, -half - W, half + W, 0.2, L.arm + W));
    // the column, up to the block
    parts.push(K.box(vx - POST.w / 2, vx + POST.w / 2, -POST.w / 2, POST.w / 2, L.arm + W - 0.01, L.zr));
    // the block: a bar along each rail's line, from behind the vertex to the socket's mouth
    const along = (t0, t1, s, w, z0, z1) => K.bar(vx + t0 * Math.cos(h), s * t0 * Math.sin(h), vx + t1 * Math.cos(h), s * t1 * Math.sin(h), z0, z1, w);
    for (const s of [-1, 1]) parts.push(along(-POST.w / 2, RAIL.inner + SOCKET.depth - bw / 2, s, bw, L.zr - bh / 2, L.zr + bh / 2));
    let body = K.fuse(parts);
    const cuts = [K.box(x0 - 1, x1 + 1, -half, half, -1, L.arm + 0.01)];      // the arm's room in the saddle
    // the coax comes out of the arm's side at its middle height, just at the saddle's back edge (parts.js levelTunnel): a notch in that
    // corner of each wall, where the two saddles meet; on both sides, as the lower post is the upper one turned over
    for (const sy of [-1, 1]) cuts.push(K.box(x0 - 1, NOTCH.to, sy > 0 ? half - 0.01 : -half - W - 1, sy > 0 ? half + W + 1 : -half + 0.01, 0, NOTCH.up));
    for (const bx of bolts) cuts.push(K.cylY(vx + bx, -half - W - 1, L.arm / 2 - 1, POST.bolt, 2 * (half + W) + 2));
    for (const s of [-1, 1]) {
      // the socket: from the rail's inner end out through the block's end, the rail's size and a little room
      cuts.push(along(RAIL.inner, RAIL.inner + SOCKET.depth + 10, s, sw, L.zr - sh / 2, L.zr + sh / 2));
      // an M3 screw down through the block's top into the rail, or the rods' holes through the block where they pass it
      const t = RAIL.inner + SOCKET.screwAt;
      if (c.screw) cuts.push(K.cyl(vx + t * Math.cos(h), s * t * Math.sin(h), L.zr, SOCKET.screw, bh));
      // (and down past the saddle, whose walls they pass close beside on a flat reflector)
      for (const r of c.rodsAt) if (r < RAIL.inner + SOCKET.depth + bw / 2) cuts.push(K.cyl(vx + r * Math.cos(h), s * r * Math.sin(h), -1, YS.corner.ROD.d + FIT + 0.1, L.zr + bh));
    }
    return K.cut(body, cuts);
  }

  /**
   * A rail: a straight bar along x from the vertex's side, a hole for each rod, a pilot for the block's screw. Flat on the bed.
   * part: "whole", or "inner" and "outer" for a rail too long for the bed: two pieces lapped over two rods' holes, half its
   * height each, so the two rods through the lap pin them together. The outer piece is made upside down, its lap on the bed.
   */
  function rail(K, design, fit, part, layout) {
    const c = layout || layoutOf(design), at = c.rodsAt, n = at.length, x0 = RAIL.inner, x1 = at[n - 1] + RAIL.past, H = RAIL.h, W = RAIL.w / 2;
    const k = Math.ceil(n / 2), la = at[k - 1] - LAP.past, lb = at[k] + LAP.past;
    let body;
    if (part === "inner") body = K.fuse([K.box(x0, la, -W, W, 0, H), K.box(la - 0.01, lb, -W, W, 0, H / 2)]);
    else if (part === "outer") body = K.fuse([K.box(la, lb + 0.01, -W, W, H / 2, H), K.box(lb, x1, -W, W, 0, H)]);
    else body = K.box(x0, x1, -W, W, 0, H);
    const cuts = [];
    for (const r of at) cuts.push(K.cyl(r, 0, -1, YS.corner.ROD.d + FIT + (fit || 0), H + 2));
    if (c.screw) cuts.push(K.cyl(RAIL.inner + SOCKET.screwAt, 0, -1, SOCKET.pilot, H + 2));
    const s = K.cut(body, cuts);
    return part === "outer" ? K.at(K.turn(s, [180, 0, 0]), [0, 0, H]) : s;
  }
  /** Whether a whole rail fits this bed, laid any way, with room for a brim. */
  function railFits(design, bed, layout) {
    const c = layout || layoutOf(design), L = c.rodsAt[c.rodsAt.length - 1] + RAIL.past - RAIL.inner;
    const p = YS.placeOn(bed, L + 16, RAIL.w + 16, RAIL.h);
    return p.fits;
  }

  const BOLT = 30;                 // mm: the posts' bolts, side to side through a saddle and the arm: 22.4 mm of plastic and a nut
  /** The posts' bolts and the rails' screws, where they sit once it's built (as parts.js fastenersOf's). */
  function fasteners(design, plan, layout) {
    const c = layout || layoutOf(design), vx = YS.corner.VERTEX_IN, L = levels(design, plan, c), y = plan.sizes.w / 2 + POST.play + POST.wall, h = c.angle / 2 * Math.PI / 180, out = [];
    for (const up of [1, -1]) {
      for (const bx of c.bolts || POST.bolts) out.push({ kind: "screw", at: [vx + bx, -y, up * (L.arm / 2 - 1)], dir: [0, -1, 0], len: BOLT }, { kind: "nut", at: [vx + bx, y, up * (L.arm / 2 - 1)], dir: [0, 1, 0] });
      const t = RAIL.inner + SOCKET.screwAt, top = L.zr + RAIL.h / 2 + SOCKET.play + SOCKET.wall;
      if (c.screw) for (const s of [1, -1]) out.push({ kind: "screw", at: [vx + t * Math.cos(h), s * t * Math.sin(h), up * top], dir: [0, 0, up], len: 12 });
    }
    return out;
  }

  /** The parts. opts: the 3D print tab's options. */
  function build(wasm, design, opts) {
    const arm = armDesign(design), o0 = opts || {};
    const o = Object.assign({}, o0, { gauge: false, notches: false, customText: "", windowCap: true, label: false, lengths: false });
    let planned = null;
    o.alter = (K, solid, sec, plan) => { planned = plan; return sec.i === 0 ? alterArm(K, design, solid, plan) : solid; };
    o.boomName = "Arm";
    o.extra = (K, add) => {
      const plan = planned;
      add("post", "Post (print two)", post(K, design, plan), [180, 0, 0], "Standing on its block, the saddle up, as the file has it. The sockets' roofs bridge 10 mm. Print two: one goes over the arm, the other under it, turned over, and four M3 x 30 bolts go across, two through each saddle and the arm.");
      if (railFits(design, plan.bed)) add("rail", "Rail (print four)", rail(K, design, o0.fit, "whole"), null, "Flat on the bed, as the file has it, so the rods' holes come out round. Print four: a top and a bottom one for each side, all alike.");
      else {
        add("rail_inner", "Rail, inner piece (print four)", rail(K, design, o0.fit, "inner"), null, "Flat on the bed, as the file has it, its lap on the bed. A whole rail is too long for your bed, so each is two pieces, lapped over two rods' holes: the rods through the lap pin them. Print four.");
        add("rail_outer", "Rail, outer piece (print four)", rail(K, design, o0.fit, "outer"), null, "Flat on the bed, as the file has it, its lap on the bed (it's upside down; the lap goes on top of the inner piece's). Print four.");
      }
    };
    const R = YS.buildParts(wasm, arm, o);
    R.parts.forEach((p) => { if (/^Boom$|boom/.test(p.id) || p.name === "Boom") { p.name = "Arm"; p.id = "arm"; p.file = p.file.replace(/_boom\.(stl|step)$/, "_arm.$1"); } });
    R.warnings = (R.plan.warnings || []).filter((w) => !/Yagi Studio's name|up arrow|gauge|notches|thick, so the boom grows/.test(w));
    if (design.elements[0].d > 3.3) R.warnings.push(`The dipole is ${design.elements[0].d} mm tube, so the arm grows round it, to ${R.plan.sizes.w} x ${R.plan.sizes.h} mm.`);
    return R;
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const c = design.corner, e = design.elements[0], rows = YS.corner.cutRows(design), L = [];
    L.push(`${design.name}: a corner reflector. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push(`Sides ${c.side} mm at ${c.angle} degrees, rods ${c.rodLen} mm every ${c.sp} mm; the dipole ${e.L} mm tip to tip, ${c.S} mm ahead of the vertex.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut:");
    rows.forEach((r) => L.push(`- ${r.name}: ${r.count} x ${r.L.toFixed(1)} mm of ${r.d} mm ${r.material} (${r.note}).`));
    L.push("", "Assembly:",
      "1. If the rails are in two pieces: lay each outer piece's lap on its inner piece's, the holes in line. Push a rod through each hole of a top rail and a bottom rail, the rails' inner ends (the screw's pilot) all at the same end; the rods stand 2 mm past each rail's outer face. A drop of CA glue (super glue) at each hole holds them square.",
      "2. Put one post over the arm at the vertex (the two bolt holes across it, behind the dipole's arm), the other under it, and bolt each to the arm with two M3 x 30 bolts and nuts, side to side through its saddle.",
      "3. Slide each reflector's rails into the posts' sockets, top and bottom, and screw an M3 x 12 down through each block into the rail.",
      "4. The dipole: its halves through the arm's window and holes, the coax soldered across the gap (center to one half, braid to the other), with a ferrite choke on the coax where it leaves the arm. Seal the window with its cap on neutral cure silicone after sweeping.",
      "", "Then: mount the arm's tail as any Yagi Studio boom's, sweep at the connector, and trim the dipole's tips (0.5 mm a time) if the valley is low.");
    return L.join("\n");
  }

  YS.CORNER_PARTS = { armDesign, build, notes, post, rail, railFits, layoutOf, levels, alterArm, RAIL, POST, SOCKET, LAP, FIT, fasteners };
})(typeof self !== "undefined" ? self : globalThis);
