/*
 * Printable parts made from the design on screen: the boom, in as many sections as the printer's bed needs, a mount
 * and a test coupon. The boom carries a gauge for cutting its own rods, two notches to check the print against
 * calipers, arrows and TOP saying which way up it goes, and Yagi Studio's name.
 *
 * It follows cad/parts.py, which made the DuvYagi's, and tests/print_parts.js checks them against each other. x runs
 * along the boom with the reflector at 0, z along the rods, y across. Millimetres.
 *
 * The solids come from Manifold (src/vendor), given in as `wasm`, so this file has no DOM and runs in Node too.
 *
 * The slicer's X-Y hole compensation matters here. It widens any closed outline in a layer, and print settings need
 * it on for the rod holes. The channel and the marks that set a rod's length are therefore open to the boom's edge or
 * end, so that it leaves them alone and only shrinkage can move them, which the notches catch.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const BOOM_W = 16, BOOM_H = 20;  // the boom's width (y) and height (z), for rods up to 3.2 mm: the hole's length holds the rod straight
  const REAR = -32;                // the boom's rear end, from the reflector: a tail for a mount's socket, which stops behind the reflector
  const MOUTH = -5;                // where a mount's socket ends, behind the reflector, so the reflector stays glued in the boom while it's mounted
  const WINDOW_CLEAR = 4;          // mm: plastic left between the solder window and the hole of the rod behind it
  const TAIL_H = 38.3;             // mm: the tail's height on every tapered boom whose driven element needs no more, so that one clamp fits them all (the owner, 2026-11-11: the tested DuvYagi's)
  const FRONT = 10;                // how far it runs past the last rod
  const END_R = 6;                 // mm: the radius rounding the two corners of a boom's front end, seen from above (the owner, 2026-11-29); under half the boom's width, so the cutting gauge's end wall beyond its V stays nearly 6 mm thick
  const FIT = 0.05;                // rod holes over the rod's diameter, before hole compensation
  const HOLE_COMP = 0.125;         // the slicer's X-Y hole compensation these are modeled for, per side
  const CLEAR = 3.6;               // over a 3 mm rod's size: a mount's holes, which the rod passes loosely
  const M3 = 3.4, M3_BOOM = 3.0;   // M3 clearance in a mount, without compensation; in the boom, with it
  const NUT_FLATS = 5.45, NUT_DEPTH = 3.6;   // M3 nut trap
  /* The fork and tongue joining two sections, as lengths back from the tongue's tip. Its faces run along the rods, so a rod on the
     boom's centre line passes through the tongue alone and crosses no joint face. Widths are for a 16 mm boom, and grow with it. */
  const JOINT = {
    tongue: 4, play: 0.15, thick: 11.6,   // half widths, mm: the tongue, the room each side of it, and across the prongs
    flare: [54.8, 34.8],                  // the tongue's root narrows from the boom's width between these
    forkTip: 47.3, up: 27.3,              // the prongs' tips, and where they've reached full thickness
    crotch: 0.55,                         // the fork's inside end, past the tip
    down: [2.2, 27.2],                    // past the tip, where the fork's outside comes back to the boom's width
    bolts: [23.8, 5.8],                   // the two M3 bolts, across the boom, where nothing's in their way
    boltMin: 12,                          // the closest they're moved together
    rodClear: 2,                          // plastic left between a rod's hole and a bolt's, or a hole and the tongue's tip or the crotch at 3
    v: { depth: 1, half: 1, gap: 0.05, tipOut: 0.8, full: [28.8, 8.8], ease: [34.8, 3.8] },   // the centring V: a ridge on the tongue, a groove in each prong. Depth, half height, room at the flats when seated, the ridge's reach, where it's full, where it eases out
    tipClear: 3, sectionMin: 30,          // mm of plastic from a rod's hole to the tip and crotch; the shortest a rear section's plain boom can be
    bolt: { hole: 3.2, head: 5.8, headDepth: 3, nutFlats: 5.6, nutDepth: 3.6, nut: 2.4 },     // the bolts' holes, and the recesses in the prongs
  };
  const GAUGE_WALL = 8;            // from the V's end wall to the tongue's root or the boom's front end
  const BRIM = 16;                 // bed length a section can't use: a brim on both ends, and a margin
  const GROOVE = 3;                // the coax's slot through a mount's socket and along its arm, which print standing, for RG178 and the like
  const COAX = { depth: 2.5, floor: -1.5, inner: 1.6 };   // the coax's groove along the boom's +y face, mm: how deep, its flat floor's z, and its inside wall's height, under a 45 degree roof
  const WINDOW = [12, 15];         // the solder window at the driven element (x, z): long enough along the rods for a heat-sink clip beside the joint
  const WINDOW_SHORT = 10;         // its length along the rods where the boom can't widen there
  // the solder window's cap (cad/window_cap.py, the owner's design, 2026-11-12), pressed in on neutral cure silicone to keep the weather off it
  const CAP = { play: 0.2, plugIn: 2, plugR: 0.5, lid: 2, over: 2, chamfer: 1.5, notch: [3, 6.2] };   // mm: room round its plug for the silicone, how far the plug goes in, its upright corners' radius (as a printed pocket's), the lid's thickness and reach past the window, the chamfer round its outer face, and each end's notch for the coax's open groove (into the plug, across)
  const ARM_MIN = 25;              // mm: a vertical dipole's plainest arm, from where a reflector would be to the dipole: room for the coax's tunnel to bend out of the window
  const STUB_ROOM = 4;             // mm: and past a coax stub in place of its capacitor, which lies beside the hairpin and only gets shorter
  const PIN_ROOM = 6;              // mm: the window runs this far past a dipole's hairpin, so its short can be moved back to tune it
  const TAPER_MAX = 5;             // degrees: the steepest the boom's faces slope toward the driven element, so its holes stay near vertical as it prints
  const SCREW = { pilots: [2.4, 2.6, 2.8], pilot: 2.6, lead: 3.1, leadLen: 1.5, wall: 2, head: 6 };   // M3 screws holding the rods: holes under M3 so a screw cuts its own thread, a lead-in to start it, the least plastic either side of one, and its head's size, which a label keeps clear of
  const SCREW_RELIEF = 0.15;       // mm per side a rod's hole is widened where a screw's hole meets it. There the two open to the boom's face, so the slicer doesn't count the rod's as a hole and leaves out its hole compensation, and the owner's rods stuck there (ASA booms, 2026-11-07)
  const SIDE_TEXT = { k: 1, pitch: 4.4, stroke: 0.8, tick: 2 };   // writing on the boom's sides: letters 5k mm tall, their spacing, the stroke, and how far a gauge mark runs down the side before its leader
  const ARROW = { half: 7, head: 3.5, stroke: 0.9, width: 8 };    // an up arrow on a side: half its length at most, its head, stroke and the room it takes along the boom
  const BRAND = "YAGI STUDIO";     // on the boom's side, if it's wanted
  const ROD_TEXT = { k: 0.8, stroke: 0.7, gap: 0.8 };   // each rod's length on the screws' side: letters 5k mm tall, the stroke, and the room kept from a screw's head
  const CUSTOM_MAX = 40;           // characters of the owner's own text on the boom's side
  const GAUGE_LENGTHS = false;     // each gauge name's rod length under it: off, names only (the owner, 2026-11-30: too much text on the side)
  const LINE_GAP = 1.5;         // mm between a gauge name and its length under it
  const SHORT_COST = 40;           // what leaving a gauge name's length off costs its placement, as mm moved: names move up to that far in all to keep it
  const ELBOW = 1.0;               // mm under the top's edge: where a gauge mark over a screw's head turns along to step round it
  const NAME_GAP = 4.5;            // mm between the gauge's names on the side, well over the 1.4 between letters, so that R and D1 don't read as RD1
  const PIN_NUT = { flats: 5.6, height: 3.6, top: 4.4, shoulder: 1.2, foot: 1 };   // the bulge for the pin's nut, mm: recess across flats, height, flat top's radius, and the rounding of its shoulder and foot
  const SOFT = { edge: 2.5, rim: 1, block: 4, blockRim: 1.5 };   // rounded outside edges, mm: a socket's long edges and open end, and a block's
  const WALL = 3, PLAY = 0.2;      // a mount's socket: its walls, and the room around the boom
  const SEGMENTS = 64;             // round holes: 0.002 mm under a 3 mm rod's radius
  const FLOPPY = 1200;             // mm of boom past which a printed one sags too much to recommend
  const V_SHALLOW = 1;             // mm: how much shallower the gauge's V may get behind a Yagi boom's bend, of its 2 mm, where it runs on to the mouth
  const MARK_FROM = 1;             // the first a mark can be from the boom's rear end, where the V runs off it
  const TICK = 0.6;                // a length mark's width: the narrowest a 0.4 mm nozzle draws cleanly
  const DEEP = 0.6;                // how deep marks are cut: three 0.2 mm layers
  const BRAND_BEE = { h: 1.7, gap: 2.2, wings: 0.4 };   // Yagi Studio's bee before its name (the owner, 2026-11-29): its height in letter heights, the gap to the name in mm, and how far its wings stand out, under the body's RAISE, so they read apart
  const RAISE = 0.6;               // mm raised writing stands out from a side, its undersides at 45 degrees so it needs no supports (the owner, 2026-11-29)
  const RAISE_SMALL = 0.4;         // mm for the rods' lengths, whose smaller letters would be mostly slope at RAISE
  const CAL_SPAN = 100;            // between the notches' inner walls, across the land between them, to check with calipers' outside jaws
  const CAL_NOTCH = [4, 2.5];      // each notch's width (x) and depth (z)
  const NOTCH_CLEAR = 2;           // mm of top face kept between a notch and a rod's hole
  const NOTCH_CLEAR_DRIVEN = 10;   // mm kept between a notch and the driven element's window, whose plastic is all that holds its halves
  const GRIP = { width: 30, depth: 34, length: 115, back: 60, chamfer: 5 };   // the hand grip, and how far it's held behind the reflector
  const TRIPOD = { size: 36, back: 34, flats: 11.2, nut: 5.6, shelf: 5, bolt: 6.6 };   // block, and a 1/4-20 nut
  const POLE = { plate: 8, bolts: 14, tilt: 30 };          // the pole socket's plate, and its four M3 bolts either side of centre, and how many degrees the thread's axis rises above the bed
  const CRADLE = { len: 40, w: 80, h: 60, seat: 20, half: 49.5, apexIn: 28.1 };   // the owner's v3 clamp (2026-11-10): the block behind the socket, its V's round seat (radius), the V's faces' angle off the boom, and the V's point in from the block's back
  const STRAP = { r: 28.67, t: 3.5, w: 16, z: 16, ahead: 2.74, exit: [24, 27] };   // its strap slots: an arc round the pole (mid radius, thickness), each 16 mm wide at z = +-16, the arc's centre ahead of the pole's, and the extra exits into the V for small poles (y)
  const FILLET = 5;                // mm: where the socket meets the clamp's block
  const KEEL = { in: 22.5, below: 23.65, r: 3, tilt: 45 };   // the owner's v5 clamp (2026-11-11, printed well with no supports): a 90-degree keel under the block, its point this far in from the block's back and below its bottom (mm), rounded (mm); it prints on the keel's back face, tilted this many degrees
  const SOCKET_IN = 0.18;          // mm: the owner's clamp's socket, its inside edges rounded, as the owner rounded its back corners
  const CORNER_R = 20;             // mm: v5's rounds on the block's two front corners
  // hex first, the default: the builds so far used M3 hex nuts (the owner, 2026-12-02)
  const NUTS = { hex: { name: "Hex nuts, 5.5 mm across flats", flats: 5.5, t: 2.4 }, standard: { name: "Standard square nuts, 5.4 x 2.4 mm", flats: 5.4, t: 2.4 }, thin: { name: "Thin square nuts, 5.3 x 1.75 mm", flats: 5.3, t: 1.75 } };
  // the tail's nut slots, mm: room across a nut and in its thickness, the chamfer round each mouth, and how far in from the top, the
  // bottom and the tail's end. 0.3 each way was tight in ASA (the owner, 2026-12-02): two of the slots' roofs are bridges that sag,
  // and a slot open to the side gets none of the slicer's hole compensation
  const NUT_SLOT = { across: 0.4, thick: 0.5, mouth: 0.5, in: 10 };
  const TUNNEL = { d: 3.2, slope: [25, 70], y: [0.4, -3.2], clear: 1.2, past: 2, straight: 3, bend: 10 };   // the coax's tunnel, for RG316: across; how steeply it runs down and back to the bottom face, degrees (the least that misses every rod); across the boom where it enters the window and where it comes out of the bottom face (the screws' side, clear of a gauge's V there); the plastic kept round a rod's hole; how far it's cut on past the bottom face; how far it runs level behind the window's back wall, so the coax comes in square to it; the radius of its bend down from level, mm (about RG316's least)
  // the coax's way through the boom past the reflector (levelTunnel), mm and degrees: how steeply it falls from the window to the
  // reflector, and the most that may lift it over the rods' middle at the window; the plastic left outside it at the boom's side; how
  // far it runs straight ahead of a rod and behind it; the angle it leaves the side at, bending on TUNNEL.bend; the steepest it may
  // slant across the boom; and the gap left between a 2.5 mm coax and the corner of the mount's wall
  const COAX_RUN = { fall: 3, most: 2, wall: 1.1, past: 1.5, turn: 2, out: 45, slant: 35, miss: 0.3 };

  /* Letters on a 3 x 5 grid, as bars, so each is a groove a nozzle can follow. */
  const LETTERS = {
    A: [[0, 0, 1.5, 5], [1.5, 5, 3, 0], [0.7, 1.8, 2.3, 1.8]], B: [[0, 0, 0, 5], [0, 5, 2.2, 5], [2.2, 5, 3, 4.2], [3, 4.2, 3, 3.3], [3, 3.3, 2.2, 2.5], [0, 2.5, 2.2, 2.5], [2.2, 2.5, 3, 1.7], [3, 1.7, 3, 0.8], [3, 0.8, 2.2, 0], [2.2, 0, 0, 0]],
    C: [[3, 5, 0, 5], [0, 5, 0, 0], [0, 0, 3, 0]], D: [[0, 0, 0, 5], [0, 5, 2, 5], [2, 5, 3, 4], [3, 4, 3, 1], [3, 1, 2, 0], [2, 0, 0, 0]],
    E: [[3, 5, 0, 5], [0, 5, 0, 0], [0, 0, 3, 0], [0, 2.5, 2.2, 2.5]], H: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 2.5, 3, 2.5]], I: [[1.5, 0, 1.5, 5]],
    L: [[0, 0, 0, 5], [0, 0, 3, 0]], M: [[0, 0, 0, 5], [0, 5, 1.5, 2.5], [1.5, 2.5, 3, 5], [3, 5, 3, 0]], P: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 2.5], [3, 2.5, 0, 2.5]],
    R: [[0, 0, 0, 5], [0, 5, 2.2, 5], [2.2, 5, 3, 4.2], [3, 4.2, 3, 3.3], [3, 3.3, 2.2, 2.5], [0, 2.5, 2.2, 2.5], [1.4, 2.5, 3, 0]],
    G: [[3, 5, 0, 5], [0, 5, 0, 0], [0, 0, 3, 0], [3, 0, 3, 2.5], [3, 2.5, 1.6, 2.5]], O: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 0], [3, 0, 0, 0]],
    Y: [[0, 5, 1.5, 2.5], [3, 5, 1.5, 2.5], [1.5, 2.5, 1.5, 0]],
    S: [[3, 5, 0, 5], [0, 5, 0, 2.5], [0, 2.5, 3, 2.5], [3, 2.5, 3, 0], [3, 0, 0, 0]], T: [[0, 5, 3, 5], [1.5, 5, 1.5, 0]], U: [[0, 5, 0, 0], [0, 0, 3, 0], [3, 0, 3, 5]],
    0: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 0], [3, 0, 0, 0]], 1: [[1.5, 0, 1.5, 5], [1.5, 5, 0.4, 3.9]], 2: [[0, 5, 3, 5], [3, 5, 3, 2.5], [3, 2.5, 0, 2.5], [0, 2.5, 0, 0], [0, 0, 3, 0]],
    3: [[0, 5, 3, 5], [3, 5, 3, 0], [3, 0, 0, 0], [0.8, 2.5, 3, 2.5]], 4: [[0, 5, 0, 2.5], [0, 2.5, 3, 2.5], [3, 5, 3, 0]], 5: [[3, 5, 0, 5], [0, 5, 0, 2.5], [0, 2.5, 3, 2.5], [3, 2.5, 3, 0], [3, 0, 0, 0]],
    6: [[3, 5, 0, 5], [0, 5, 0, 0], [0, 0, 3, 0], [3, 0, 3, 2.5], [3, 2.5, 0, 2.5]], 7: [[0, 5, 3, 5], [3, 5, 1, 0]], 8: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 0], [3, 0, 0, 0], [0, 2.5, 3, 2.5]],
    9: [[3, 0, 3, 5], [3, 5, 0, 5], [0, 5, 0, 2.5], [0, 2.5, 3, 2.5]], "/": [[0, 0, 3, 5]], ".": [[1.5, 0, 1.5, 0.4]],
    // the rest of the alphabet and a little punctuation, for the owner's own text (2026-11-08)
    F: [[0, 0, 0, 5], [0, 5, 3, 5], [0, 2.5, 2.2, 2.5]], J: [[3, 5, 3, 0.8], [3, 0.8, 2.2, 0], [2.2, 0, 0.8, 0], [0.8, 0, 0, 0.8]],
    K: [[0, 0, 0, 5], [3, 5, 0, 2.2], [1, 2.9, 3, 0]], N: [[0, 0, 0, 5], [0, 5, 3, 0], [3, 0, 3, 5]],
    Q: [[0, 0, 0, 5], [0, 5, 3, 5], [3, 5, 3, 0], [3, 0, 0, 0], [1.8, 1.2, 3, 0]], V: [[0, 5, 1.5, 0], [1.5, 0, 3, 5]],
    W: [[0, 5, 0.7, 0], [0.7, 0, 1.5, 2.5], [1.5, 2.5, 2.3, 0], [2.3, 0, 3, 5]], X: [[0, 0, 3, 5], [0, 5, 3, 0]], Z: [[0, 5, 3, 5], [3, 5, 0, 0], [0, 0, 3, 0]],
    "-": [[0.5, 2.5, 2.5, 2.5]], "+": [[1.5, 1, 1.5, 4], [0, 2.5, 3, 2.5]], "(": [[2, 5, 1, 3.8], [1, 3.8, 1, 1.2], [1, 1.2, 2, 0]], ")": [[1, 5, 2, 3.8], [2, 3.8, 2, 1.2], [2, 1.2, 1, 0]],
    ":": [[1.5, 0.8, 1.5, 1.2], [1.5, 3.8, 1.5, 4.2]], ",": [[1.5, 0.6, 1, -0.4]], "'": [[1.5, 5, 1.5, 3.8]], "#": [[1, 0, 1, 5], [2, 0, 2, 5], [0, 1.7, 3, 1.7], [0, 3.3, 3, 3.3]],
  };
  const textWidth = (s, k, pitch) => (s.length - 1) * pitch + 3 * k;
  /* What a rod's name can be written as: D1 from anything, and nothing the letters above can't draw. */
  const engravable = (s) => String(s).toUpperCase().split("").filter((c) => LETTERS[c]).join("");

  /* A word in the letters above, as bars, in any kit. */
  function wordOf(K, text, x0, y0, k, z0, z1, w, pitch) {
    const out = [];
    String(text).split("").forEach((ch, i) => {
      (LETTERS[ch] || []).forEach((s) => out.push(K.bar(x0 + i * pitch + s[0] * k, y0 + s[1] * k, x0 + i * pitch + s[2] * k, y0 + s[3] * k, z0, z1, w)));
    });
    return out;
  }

  /** A mesh from its corners (x, y, z in a row) and its triangles' indices; t, the triangles written out, is made only when asked for. */
  function meshOf(v, i) {
    let t = null;
    return {
      v, i,
      get t() {
        if (t) return t;
        const p = (k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];
        t = new Array(i.length / 3);
        for (let k = 0; k < t.length; k++) t[k] = [p(i[3 * k]), p(i[3 * k + 1]), p(i[3 * k + 2])];
        return t;
      },
    };
  }

  /** The solids this file makes, on top of Manifold, keeping hold of them all to free together at the end. */
  function kit(wasm) {
    if (wasm.setup) wasm.setup();
    const { Manifold, CrossSection } = wasm;
    const made = [];
    const keep = (m) => { made.push(m); return m; };
    const K = {
      box: (x0, x1, y0, y1, z0, z1) => keep(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0])),
      cyl: (x, y, z0, d, h) => keep(keep(Manifold.cylinder(h, d / 2, d / 2, SEGMENTS)).translate([x, y, z0])),
      cylX: (x0, y, z, d, h) => K.at(K.turn(keep(Manifold.cylinder(h, d / 2, d / 2, SEGMENTS)), [0, 90, 0]), [x0, y, z]),
      cylY: (x, y0, z, d, h) => K.at(K.turn(keep(Manifold.cylinder(h, d / 2, d / 2, SEGMENTS)), [-90, 0, 0]), [x, y0, z]),
      prism: (pts, z0, z1) => {
        const cs = keep(new CrossSection([pts], "NonZero"));
        return K.at(keep(cs.extrude(z1 - z0)), [0, 0, z0]);
      },
      hex: (x, y, flats, z0, z1) => {
        const r = flats / Math.sqrt(3), pts = [];
        for (let i = 0; i < 6; i++) pts.push([x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)]);
        return K.prism(pts, z0, z1);
      },
      /* A straight groove from (x0, y0) to (x1, y1), with square ends a little past both. */
      bar: (x0, y0, x1, y1, z0, z1, w) => {
        const n = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / n, uy = (y1 - y0) / n, a = uy * w / 2, b = -ux * w / 2;
        const p0 = [x0 - ux * w / 2, y0 - uy * w / 2], p1 = [x1 + ux * w / 2, y1 + uy * w / 2];
        return K.prism([[p0[0] + a, p0[1] + b], [p1[0] + a, p1[1] + b], [p1[0] - a, p1[1] - b], [p0[0] - a, p0[1] - b]], z0, z1);
      },
      /* Closed loops, holes and all (even-odd), as a solid from z0 to z1: Yagi Studio's bee. */
      region: (loops, z0, z1) => { const cs = keep(new CrossSection(loops, "EvenOdd")); return K.at(keep(cs.extrude(z1 - z0)), [0, 0, z0]); },
      /* Sheared: x and y each move by their factor times z, as a raised mark's undersides are sloped. */
      shear: (m, ax, ay) => keep(m.transform([1, 0, 0, 0, 0, 1, 0, 0, ax, ay, 1, 0, 0, 0, 0, 1])),
      /* Its separate solids. */
      pieces: (m) => m.decompose().map(keep),
      /* Without the crumbs (under 2 mm3) a cut can leave loose, which a printer would drop: the 2 m starter's joints left two 0.3 mm3 ones. */
      tidy: (m) => {
        const q = m.decompose().map(keep), big = q.filter((a) => Math.abs(a.volume()) > 2);
        return big.length === q.length || q.some((a) => a.volume() < 0) ? m : keep(Manifold.union(big));
      },
      word: (...a) => wordOf(K, ...a),
      /* A box along x with its long edges rounded, and its far end's edge too, by the convex hull of its outline at each height. */
      rbox: (x0, x1, y0, y1, z0, z1, edge, rim) => {
        const pts = [], levels = [[x0, 0], [x1 - rim, 0]];
        for (let i = 1; rim > 0 && i <= 6; i++) { const a = i / 6 * Math.PI / 2; levels.push([x1 - rim + rim * Math.sin(a), rim * (1 - Math.cos(a))]); }
        levels.forEach(([x, inset]) => {
          const r = Math.max(edge - inset, 0.001);
          [[y1 - edge, z1 - edge, 0], [y0 + edge, z1 - edge, 1], [y0 + edge, z0 + edge, 2], [y1 - edge, z0 + edge, 3]].forEach(([y, z, q]) => {
            for (let i = 0; i <= 8; i++) { const a = (q + i / 8) * Math.PI / 2; pts.push([x, y + r * Math.cos(a), z + r * Math.sin(a)]); }
          });
        });
        return keep(Manifold.hull(pts));
      },
      /* A solid of revolution around z, from its outline as [radius, z]. */
      revolve: (outline) => keep(Manifold.revolve([outline], SEGMENTS)),
      hull: (pts) => keep(Manifold.hull(pts)),
      meet: (a, b) => keep(a.intersect(b)),
      /* Turned by deg about a line along y through (px, pz). */
      tilt: (m, px, pz, deg) => K.at(K.turn(K.at(m, [-px, 0, -pz]), [0, deg, 0]), [px, 0, pz]),
      /* A cone along +y from y0, d0 across there and d1 at its far end. */
      coneY: (x, y0, z, d0, d1, h) => K.at(K.turn(keep(Manifold.cylinder(h, d0 / 2, d1 / 2, SEGMENTS)), [-90, 0, 0]), [x, y0, z]),
      /* A shape drawn in (x, z), run across the boom from y0 to y1. */
      acrossY: (pts, y0, y1) => {
        const cs = keep(new CrossSection([pts], "NonZero"));
        return K.at(K.turn(keep(cs.extrude(y1 - y0)), [90, 0, 0]), [0, y1, 0]);
      },
      turn: (m, r) => keep(m.rotate(r)),
      at: (m, t) => keep(m.translate(t)),
      /* A solid from base-64 Float32 positions and Uint32 triangles. */
      fromData: (positions, triangles, bits) => {
        const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
        return keep(new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(bytes(positions)), triVerts: Uint32Array.from(bits === 16 ? new Uint16Array(bytes(triangles)) : new Uint32Array(bytes(triangles))) })));
      },
      cut: (a, list) => (list.length ? keep(a.subtract(keep(Manifold.union(list)))) : a),
      fuse: (list) => keep(Manifold.union(list)),
      free: () => { made.forEach((m) => { try { m.delete(); } catch (e) { /* already gone */ } }); made.length = 0; },
      /* Print orientation, resting on the bed at the origin, and scaled across the bed for the printer's shrinkage. */
      place: (m, turn, scale) => {
        const t = turn ? K.turn(m, turn) : m, b = t.boundingBox();
        const s = keep(keep(keep(t.translate([-b.min[0], -b.min[1], -b.min[2]])).scale([scale, scale, 1])).simplify(0.001));   // no slivers too thin for an STL's numbers
        return K.tidy(s);
      },
      /* Its corners and its triangles' indices, copied out of the library's memory; .t writes the triangles out, when a file needs them. */
      mesh: (m) => {
        const g = m.getMesh(), n = g.numProp, v = g.vertProperties, c = new Float32Array(v.length / n * 3);
        for (let i = 0, k = 0; i < v.length; i += n) { c[k++] = v[i]; c[k++] = v[i + 1]; c[k++] = v[i + 2]; }
        return meshOf(c, Uint32Array.from(g.triVerts));
      },
    };
    return K;
  }

  /* ---------- planning: everything that can be said before any solid is made ---------- */

  /**
   * Rods from the rear, measured from the reflector, as the boom needs them. A vertical dipole (src/dipole.js) has no
   * reflector: it stands at the end of a plain arm (armOf), so the boom's tail sits where a Yagi's would, behind an empty
   * reflector's place. Its driven element's window runs back far enough for its hairpin (winBack).
   */
  function rodsOf(design, fit) {
    const sorted = design.elements.slice().sort((a, b) => a.x - b.x), x0 = sorted[0].x - armOf(design);
    const pin = design.hairpin && design.hairpin.length > 0 ? design.hairpin.length : 0;
    const stub = design.seriesStub && design.seriesStub.length > 0 ? design.seriesStub.length : 0;
    return sorted.map((e) => ({ x: e.x - x0, d: e.d, L: e.L, name: e.name, driven: e.type === "driven", hole: e.d + fit, material: e.material || design.material,
      // split: in two halves meeting in a solder window, as the driven element is (an HB9CV's rear rod too, src/hb9cv.js)
      split: e.type === "driven" || !!e.split,
      winBack: e.type === "driven" ? Math.max(WINDOW[0] / 2, pin ? pin + PIN_ROOM : 0, stub ? stub + STUB_ROOM : 0) : e.split ? WINDOW[0] / 2 : 0 }));
  }
  /** A vertical dipole's arm: from a reflector's place to the dipole, so that it stands mast.behind from the mast's middle in the clamp. */
  function armOf(design) {
    if (!YS.dipole || !YS.dipole.isDipole(design)) return 0;
    return Math.max(ARM_MIN, design.mast.behind - mastBehind(design.mast.d));
  }

  /* The joint's widths for a boom this wide. */
  const jointY = (w) => { const k = w / BOOM_W; return { hb: w / 2, tongue: JOINT.tongue * k, thick: JOINT.thick * k }; };
  /* How the widths run along the boom, at x from a tongue whose tip is at t. */
  const ease = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return (1 - Math.cos(Math.PI * u)) / 2; };
  const tongueY = (J, t, x) => J.hb - (J.hb - J.tongue) * ease(t - JOINT.flare[0], t - JOINT.flare[1], x);
  const outerY = (J, t, x) => (x <= t + JOINT.down[0] ? J.hb + (J.thick - J.hb) * ease(t - JOINT.forkTip, t - JOINT.up, x) : J.thick - (J.thick - J.hb) * ease(t + JOINT.down[0], t + JOINT.down[1], x));
  /* A prong's tip is round, as wide as what's left beyond the tongue there. */
  const prongTipR = (J, t) => (outerY(J, t, t - JOINT.forkTip) - tongueY(J, t, t - JOINT.forkTip) - JOINT.play) / 2;

  /**
   * Where a joint's two bolts go with a tongue tip at t, or null if rods leave no room. They stay on the prongs' full thickness,
   * as near their usual places as the rods allow, with a rod's hole and a bolt's kept apart.
   */
  function placeBolts(t, rods) {
    const lo = t - JOINT.up, hi = t - JOINT.bolts[1], want = [t - JOINT.bolts[0], t - JOINT.bolts[1]];
    const free = (x) => rods.every((r) => Math.abs(r.x - x) >= r.hole / 2 + JOINT.bolt.hole / 2 + JOINT.rodClear);
    let best = null;
    for (let a = lo; a <= hi; a += 0.5) {
      if (!free(a)) continue;
      for (let b = a + JOINT.boltMin; b <= hi + 1e-9; b += 0.5) {
        if (!free(b)) continue;
        const cost = Math.abs(a - want[0]) + Math.abs(b - want[1]);
        if (!best || cost < best.cost) best = { cost, x: [a, b] };
      }
    }
    return best && best.x;
  }

  /** Whether a joint can go with its tongue's tip at t. Returns its bolts and the rods through its tongue, or null. */
  function jointAt(t, rods, J, cleanOnly) {
    const root = t - JOINT.flare[0], out = t + JOINT.down[1];
    const driven = rods.find((r) => r.driven);
    if (driven && driven.x > root - WINDOW[0] / 2 - 4 && driven.x < out + driven.winBack + 4) return null;        // its window would cut the joint away
    const through = rods.filter((r) => r.x + r.hole / 2 + 2 > root && r.x - r.hole / 2 - JOINT.tipClear < t + JOINT.crotch);
    if (cleanOnly && through.length) return null;
    // the rods that would stay: through the tongue, short of its tip, or past the fork's crotch
    const fine = through.every((r) => (r.x + r.hole / 2 + JOINT.tipClear <= t || r.x - r.hole / 2 - JOINT.tipClear >= t + JOINT.crotch) && r.hole <= 2 * J.tongue - 4);
    if (!fine) return null;
    const bolts = placeBolts(t, rods);
    return bolts && { t, bolts, through: through.filter((r) => r.x <= t) };
  }

  /**
   * Where the joints go. Each section takes as much as fits the bed, so that the first is long enough for the gauge. With
   * cleanFirst, a place with no rod in the tongue comes first, however far back that is, and a rod goes through the tongue only
   * if there's none. Without it, the joint goes as far forward as it can, rod or no rod. planParts tries both and chooses.
   */
  function planSections(rods, bed, scale, sizes, rearLess = 0, cleanFirst = true, wide = null) {
    const J = jointY(sizes.w), front = rods[rods.length - 1].x + (sizes.front || FRONT);
    const usableFor = (w) => (YS.longestOn(bed, w * scale + BRIM) - BRIM) / scale;
    const rear = usableFor(sizes.w) - rearLess, rest = usableFor(2 * J.thick);   // rearLess: what the first piece's lean on the bed takes
    const size = YS.bedOf(bed);
    if (rear <= 0) throw new Error(`A boom ${sizes.w} mm wide doesn't fit a bed ${size.x} x ${size.y} mm, with room for a brim.`);
    const joints = [];
    // wide (a two-beam hub, src/twobeam-parts.js): where something on the boom widens it. A piece holds all of it or none, and a
    // piece that holds it must fit the bed at its real size. wide(x0, x1, hasPrev, rods, hasNext) gives null for none, false for part, or { pts }, its outline from above.
    const spanOK = (x0, x1, usable, first, bw, last) => {
      const e = wide ? wide(x0, x1, !first, rods, !last) : null;
      if (e === false) return false;
      if (!e) return x1 - x0 <= usable;
      // the piece's outline from above, the stubs and all, at any angle the bed allows (a cross fits where its box doesn't)
      const pts = [[x0 - (first ? rearLess : 0), -bw / 2], [x1, -bw / 2], [x1, bw / 2], [x0 - (first ? rearLess : 0), bw / 2], ...e.pts].map(([x, y]) => [x * scale, y * scale]);
      return YS.placeShape(size, pts, 0, BRIM).fits;
    };
    // and the next piece's fork, which starts at the prongs' tips, mustn't land on it either
    const forkOnWide = (t) => !!wide && wide(t - JOINT.forkTip - prongTipR(J, t), Infinity, true, rods, false) === false;
    let x0 = REAR, usable = rear, floor = (rods[0].driven ? MOUTH : rods[0].x) + JOINT.sectionMin + JOINT.flare[0];      // a dipole's arm has its one rod at the far end, so there it's from the mount: counted from the rod, an arm was never split
    while (!spanOK(x0, front, usable, !joints.length, joints.length ? 2 * J.thick : sizes.w, true)) {
      const top = Math.min(x0 + usable - 0.2, front - JOINT.down[1] - 2), first = !joints.length, bw = first ? sizes.w : 2 * J.thick;
      const scan = (clean) => { for (let t = top; t >= floor; t -= 0.5) { if (!spanOK(x0, t, usable, first, bw)) continue; const j = jointAt(t, rods, J, clean); if (j && !forkOnWide(t)) return j; } return null; };
      const j = rest > 0 ? (cleanFirst ? scan(true) || scan(false) : scan(false)) : null;
      if (!j) throw new Error(`There's nowhere to join the boom within a ${size.x} x ${size.y} mm bed: a section can't reach far enough, the driven element's window is in the way, or the rods leave no room for the joint's two bolts. Try a bigger bed, corner to corner printing, or wider spacing.`);
      joints.push(j);
      x0 = j.t - JOINT.forkTip - prongTipR(J, j.t);
      usable = rest;
      floor = j.t + JOINT.down[1] + JOINT.flare[0];       // the next tongue's root starts where this fork has come back to the boom's width
    }
    return joints.concat([null]).map((next, i) => {
      const prev = i ? joints[i - 1] : null;
      return { i, x0: prev ? prev.t - JOINT.forkTip - prongTipR(J, prev.t) : REAR, x1: next ? next.t : front, prev, next, wide: prev ? 2 * J.thick : sizes.w };
    });
  }

  function sectionRods(rods, s) { return rods.filter((r) => r.x >= s.x0 && r.x <= s.x1); }
  /* A boom's front end, not a joint, is rounded at its corners, unless its last rod is a driven element (a dipole's arm), whose
     solder window runs close to the end. */
  const roundEnd = (s, rods) => { if (s.next) return false; const mine = sectionRods(rods, s); return !mine.length || !mine[mine.length - 1].driven; };

  /**
   * Where the gauge's marks and their labels go on the top face. The labels spread along x where the marks crowd,
   * with leaders from the marks, and a mark whose leader would hit a rod's hole keeps only its tick.
   */
  function planGauge(design, rods, section, sizes, allowance, taper, screws, lengths) {
    const channels = YS.guideChannels(design.guideOf || design, allowance);
    // A capped top bends, and a straight rod can't lie in a bent V, so then the gauge goes in the bottom face, which is one flat
    // face from end to end (the owner's choice, 2026-11-29). It's planned as on the top, then turned half round about the boom's
    // line, so that it's the top's gauge on the boom turned over: its V and names on the coax's side, reading upright with the
    // boom upside down. In front of the bend the bottom is the top's mirror, so the layout's the same.
    // A Yagi's boom bends a little behind its driven element, and its gauge stays on top as long as the bend leaves room for every
    // mark the top had when its V ran to the mouth, with the second V along the level part behind the bend (the owner, 2026-11-30).
    // A rod longer than that still lies straight in the V: behind the bend the top falls away beneath it, as it did at the mouth.
    const bent = taper.xk !== null && taper.xk !== undefined, endAt = (section.next === null ? section.x1 : section.next.t - JOINT.flare[0]) - GAUGE_WALL;
    const flatAt = (x) => endAt - (endAt - x) / Math.cos(Math.atan(taper.m));
    const fitCount = (stopX) => channels.filter((c) => endAt - c.length > stopX).length;
    // Where the top falls no more than V_SHALLOW from the bend to the mouth (what the ledge was), the V and its marks run on to the
    // mouth as they always did, the V that much shallower behind the bend, so no mark moves.
    const shallow = bent && sizes.levelTop && 2 * taper.hz(MOUTH) - taper.Ht <= V_SHALLOW;
    const under = bent && !shallow && !(sizes.levelTop && fitCount(flatAt(taper.xk + MARK_FROM)) >= fitCount(flatAt(MOUTH + MARK_FROM)));      // unless the bend costs it a mark
    const bend = bent && !under && !shallow ? taper.xk : MOUTH;      // where the top's V stops and the tail's begins
    // a rod butts against the wall at the V's front end, and the V runs off the boom's rear end, so that an uncut rod of any length lies in it
    // design.browFrom: a two-beam hub whose top curves down over its nose from this far ahead of the driven element, so the gauge's
    // end wall stands behind that, at the top's full height
    const dBrow = design.browFrom != null && rods.find((r) => r.driven);
    const end = Math.min((section.next === null ? section.x1 : section.next.t - JOINT.flare[0]), dBrow && dBrow.x >= section.x0 && dBrow.x <= section.x1 ? dBrow.x + design.browFrom : Infinity) - GAUGE_WALL;
    // On a tapered boom the top slopes, so everything here is laid out flat, along the slope, as if the top were level, and turned
    // onto it when cut: lengths along the V are what a rod measures. flat() is where a point of the boom lands in that layout.
    // The V then stops at the socket's mouth, where the tail's top drops away from it, and an uncut rod overhangs there.
    const cos = Math.cos(Math.atan(taper.m)), flat = (x) => end - (end - x) / cos;
    // under the boom, the face runs straight on under the tail, so the V does too, off the rear end
    const stop = under ? flat(REAR + MARK_FROM) : taper.m ? flat(bend + MARK_FROM) : REAR + MARK_FROM, vFrom = under ? flat(REAR - 1) : taper.m ? flat(bend - 1) : REAR - 1;
    const fits = channels.filter((c) => end - c.length > stop);
    // the layout alone, which the check notches use with or without the gauge
    // On a tapered boom the tail's top slopes down behind the socket's mouth, so the V carries on along it to the rear end, as a
    // second V: then its only end is the wall, and nobody measures from the wrong end (the owner's catch, 2026-11-07).
    // it turns down about the front V's own line, so the V's floor is one line with a bend in it, not a step (the owner, 2026-11-30)
    const tail = taper.m && !under ? { x0: REAR - 1, x1: bend + 0.5, px: bend, pz: bend !== MOUTH || shallow ? taper.hz(bend) : taper.top, ang: -taper.ang } : null;
    // a 0 on the top just past the wall, on the V's line, where lengths are measured from
    const zero = { x: end + 1.2, y: sizes.chY - 1.75, k: 0.7 };
    const layout = { stop, end, vFrom, top: taper.hz(end), ang: taper.ang, marks: [], tail, zero, under };
    if (!fits.length) return Object.assign(layout, { fits: false, reason: "The rods are longer than this boom section, so the gauge doesn't fit. The Cut list's guide still works." });
    const missing = channels.length - fits.length;
    const { k, pitch, tick } = SIDE_TEXT, H = 5 * k, top = taper.hz(end), inner = sizes.chY + sizes.chHalf + 1;
    const marks = fits.map((c) => {
      // With GAUGE_LENGTHS, each name carries its length under it where there's room (the marks run longest to shortest, which
      // needn't be the rods' order); off, the name alone, as the side had too much text with them (the owner, 2026-11-30)
      const name = engravable(c.label), len = c.length.toFixed(1), w1 = textWidth(name, k, pitch), w2 = textWidth(len, k, pitch);
      const forms = (GAUGE_LENGTHS ? [{ label: name, sub: len, width: Math.max(w1, w2), tall: 2 * H + LINE_GAP, cost: 0 }] : []).concat([{ label: name, sub: null, width: w1, tall: H, cost: GAUGE_LENGTHS ? SHORT_COST : 0 }]);
      return { rod: c.label, label: name, sub: forms[0].sub, length: c.length, x: end - c.length, width: forms[0].width, tall: forms[0].tall, forms };
    }).sort((a, b) => a.x - b.x);
    // spread the labels until they stop overlapping, keeping each group centred on its marks
    marks.forEach((m) => { m.lx = m.x; });
    for (let pass = 0; pass < 300; pass++) {
      let moved = false;
      for (let i = 0; i + 1 < marks.length; i++) {
        const a = marks[i], b = marks[i + 1], need = (a.width + b.width) / 2 + NAME_GAP - (b.lx - a.lx);
        if (need > 1e-3) { a.lx -= need / 2; b.lx += need / 2; moved = true; }
      }
      if (!moved) break;
    }
    // The names are on the side below the V, where the boom prints with no steps (the owner's choice, 2026-11-07: on the stepped
    // top they were small and hard to read). Each mark runs over the top's edge and down the side, then a leader slants to its
    // name. The farther the names had to spread, the deeper the row, so that the leaders stay steep enough to follow.
    const shift = Math.max(0, ...marks.map((m) => Math.abs(m.lx - m.x)));
    let drop = Math.min(9, Math.max(2.5, shift * 0.5 + 1.5)), rowTop = 0, rowBottom = 0;
    const setDrop = (d) => { drop = d; rowTop = top - tick - drop - 0.8; rowBottom = rowTop - H; };
    // the screws' heads are on this side too, at the rods' middles: names and leaders keep clear of them
    const heads = [], c = SCREW.head / 2 + 0.8;
    // Under the boom, the names are on the coax's side, so the screws' heads aren't in their way, but the solder window and the
    // coax's tunnel, which open on that side, are. A point (x, z) of the boom's +y face is (flat(x), up(x, z)) there.
    const up = (x, z) => top - (taper.hz(x) + z), boxes0 = [];
    if (under) {
      rods.filter((r) => r.split).forEach((d) => {
        if (d.x >= section.x0 && d.x <= section.x1) boxes0.push([flat(d.x - d.winBack - 2), flat(d.x + Math.max(WINDOW[0] / 2, 6) + 2), up(d.x, taper.win / 2 + 1), up(d.x, -taper.win / 2 - 1)]);
      });
    }
    if (screws && !under) {
      const through = section.next ? section.next.through : [];
      sectionRods(rods, section).forEach((r) => {
        if (through.includes(r)) return;
        (r.split ? (taper.drivenScrews ? [-taper.zs, taper.zs] : []) : [0]).forEach((zc) => heads.push([flat(r.x), top - (taper.hz(r.x) - zc)]));
      });
    }
    // and so are the rods' lengths, in the level layout too
    const boxes = under
      // a two-beam's stubs cover the hub's side from the bed up to their top
      ? boxes0.concat(keepOut(design, rods).map(([x0, x1, zt]) => [flat(x0) - 1, flat(x1) + 1, zt == null ? -1e3 : top - (Math.max(taper.hz(x0), taper.hz(x1)) + zt), 1e3]))
      : labelBlocks(lengths, section.i, 2.5).map(      // well clear, so that no name reads as a length's: R over the driven element's 73.0 did
        ([x0, x1, z0, z1]) => { const xm = (x0 + x1) / 2, d = taper.hz(xm); return [flat(x0), flat(x1), top - (d - z0), top - (d - z1)]; })
        .concat(keepOut(design, rods).map(([x0, x1, zt]) => [flat(x0) - 1, flat(x1) + 1, -1e3, zt == null ? 1e3 : top - (Math.min(taper.hz(x0), taper.hz(x1)) - zt)]));
    const clear = (x0, x1, z0, z1) => heads.every(([hx, hz]) => x1 < hx - c || x0 > hx + c || z1 < hz - c || z0 > hz + c) && boxes.every(([p0, p1, q0, q1]) => x1 < p0 || x0 > p1 || z1 < q0 || z0 > q1);
    const inRange = (m, lx) => lx - m.width / 2 > stop && lx + m.width / 2 < end + GAUGE_WALL - 2;
    // the leader is a slanting line, so it's checked along its length rather than by the box round it
    const lineClear = (x0, z0, x1, z1) => { if (!heads.length && !boxes.length) return true; const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.3) + 1; for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (!clear(x - TICK, x + TICK, z - TICK, z + TICK)) return false; } return true; };
    // the far edge of the side, in the layout: the bottom face, or under the boom its top, which the names mustn't run off
    const edge = (x) => (under ? top - (taper.hz(x) + taper.zt(x)) : top - 2 * taper.hz(x));
    // Where a mark stands right over a screw's head, its line down the side would run into the head's hole. Then it stops short, just
    // under the top's edge (ELBOW), runs along there past the head, and slants down to its name from there (2026-12-23: with the rods
    // 10 mm further out, the DuvYagi's R mark came over its driven element's upper screw, and lost its name).
    const elbowFor = (m, lx) => {
      const z = top - ELBOW, over = heads.filter(([hx, hz]) => Math.abs(m.x - hx) < c + TICK && z - hz < c + TICK);
      if (!over.length || lx === m.x) return null;
      const sg = Math.sign(lx - m.x), ex = sg > 0 ? Math.max(...over.map(([hx]) => hx + c + TICK + 0.1)) : Math.min(...over.map(([hx]) => hx - c - TICK - 0.1));
      // the plastic left between the run's lower edge and the head's hole, and nothing else in its way
      if (over.some(([, hz]) => z - TICK / 2 - (hz + SCREW.head / 2) < 0.6) || (lx - ex) * sg < 0) return null;
      const others = heads.filter((h) => !over.includes(h)), a = Math.min(m.x, ex), b = Math.max(m.x, ex);
      if (others.some(([hx, hz]) => b > hx - c && a < hx + c && z < hz + c)) return null;
      return { x: ex, z };
    };
    const straight = (m, lx) => lineClear(m.x, top, m.x, top - tick) && lineClear(m.x, top - tick, lx, rowTop + 0.8);
    const reaches = (m, lx) => { if (straight(m, lx)) return true; const e = elbowFor(m, lx); return !!e && lineClear(e.x, e.z, lx, rowTop + 0.8); };
    const fitsAt = (m, lx, f) => inRange(f, lx) && rowTop - f.tall > Math.max(edge(lx - f.width / 2), edge(lx + f.width / 2)) + 1 && clear(lx - f.width / 2, lx + f.width / 2, rowTop - f.tall, rowTop) && reaches(m, lx);
    // The names are placed together, in their marks' order, NAME_GAP apart, each where it and its leader miss the screws' heads, so
    // that they move least in all; a name with nowhere to go is left off, which costs as much as moving one 100 mm. Searched
    // over every place for each name, carrying the last name placed: few enough names that this is quick.
    const place = () => {
      // per name, the states after it: where the last name placed sits, the cost so far, and the state it came from. A name left
      // off costs more than every length left off, so no name is ever traded for lengths.
      const layers = [];
      let prev = [{ x: -1e9, w: 0, cost: 0, from: -1, lx: null }];
      marks.forEach((m) => {
        const cur = prev.map((q, j) => ({ x: q.x, w: q.w, cost: q.cost + 100 + SHORT_COST * marks.length, from: j, lx: null, form: null }));
        m.forms.forEach((form) => {
          for (let d = -30; d <= 30; d += 0.5) {
            const lx = m.x + d;
            if (!fitsAt(m, lx, form)) continue;
            let from = -1, cost = Infinity;
            prev.forEach((q, j) => { if (q.cost < cost && lx - q.x >= (q.w + form.width) / 2 + NAME_GAP) { cost = q.cost; from = j; } });
            if (from >= 0) cur.push({ x: lx, w: form.width, cost: cost + Math.abs(d) + form.cost, from, lx, form });
          }
        });
        layers.push(cur); prev = cur;
      });
      let j = prev.reduce((b, q, i) => (q.cost < prev[b].cost ? i : b), 0);
      const cost = prev[j].cost;
      for (let i = marks.length - 1; i >= 0; i--) {
        const q = layers[i][j];
        marks[i].labelled = q.lx !== null; marks[i].lx = q.lx !== null ? q.lx : marks[i].x;
        if (q.form) { marks[i].sub = q.form.sub; marks[i].width = q.form.width; marks[i].tall = q.form.tall; }
        j = q.from;
      }
      return cost;
    };
    // then the row's depth that moves them least, a little in favour of steeper leaders
    const want = drop;
    let best = null;
    for (let d = want; d >= 2.5 - 1e-9; d -= heads.length || boxes.length ? 0.5 : Infinity) {      // with nothing in the way, the first depth is best
      setDrop(d);
      const cost = place() + 0.5 * (want - d);
      if (!best || cost < best.cost - 1e-9) best = { cost, d };
    }
    setDrop(best.d); place();
    marks.forEach((m) => { m.elbow = m.labelled && !straight(m, m.lx) ? elbowFor(m, m.lx) : null; });
    return { fits: true, stop, end, vFrom, top, ang: taper.ang, tail, zero, under, marks, inner, k, pitch, tick, drop, rowTop, H, unlabelled: marks.filter((m) => !m.labelled).map((m) => m.rod), missing };
  }

  /**
   * Each rod's length to cut, written on the screws' side (-y) beside its hole, so that a boom among several says which rods
   * it takes (the owner, 2026-11-08). Under the screw's head at the rod's middle; the driven element's two halves each get their
   * own, one above the middle and one below, between its screws. Theirs is the length to cut, with the trimming allowance, as
   * the gauge's DE mark and the Cut list give it: the driven element is trimmed by the VNA's readings, not to a length, so a
   * finished length would only be the model's guess (the owner's point). A rod in a joint, where the prongs or
   * the tongue's flare are, gets none. Returns the labels in the boom's own (x, z), and the rods left without one.
   */
  function planRodLabels(design, sections, rods, sizes, T, screws, allowance) {
    const out = [], missed = [], { gap } = ROD_TEXT, under = SCREW.head / 2 + gap;
    sections.forEach((sec) => {
      const a = sec.prev ? sec.prev.t + JOINT.down[1] + 1 : MOUTH + 1, b = sec.next ? sec.next.t - JOINT.flare[0] - 1 : sec.x1 - (roundEnd(sec, rods) ? END_R + 0.5 : 1);
      const hz = (x) => (sec.i === 0 && T.m ? T.hz(x) : sizes.h / 2);
      sectionRods(rods, sec).forEach((r) => {
        const text = (r.split ? (r.L + (r.driven ? allowance || 0 : 0) - (design.gap || 0)) / 2 : r.L).toFixed(1);
        // the driven element's labels sit between its screws, so they shrink if those are close to the middle
        const room = r.split ? (screws && T.drivenScrews && sec.i === 0 ? T.zs - under : hz(r.x) - 1.2) - 1.5 : hz(r.x) - 1.2 - under;
        const k = Math.min(ROD_TEXT.k, room / 5), H = 5 * k, pitch = 4.4 * k, W = textWidth(text, k, pitch);
        // centred on the rod, or slid along to keep off a joint, the socket's mouth or the last rod's own, as long as it still reaches the rod
        const near = out.filter((l) => l.sec === sec.i && (r.split || l.driven ? true : Math.abs(l.z0 + under + H) < H)), clear = Math.max(a, ...near.map((l) => l.x + l.W / 2 + 1.5));
        const x = Math.min(Math.max(r.x, clear + W / 2), b - W / 2);
        if (k < 0.5 || b - a < W || x - W / 2 < clear - 1e-6 || Math.abs(x - r.x) > W / 2 - 1) return;
        if (keepOut(design, rods).some(([p, q]) => x + W / 2 > p - 1 && x - W / 2 < q + 1)) return;
        const z0s = r.split ? [1.5, -1.5 - H] : [-under - H];      // the halves' two well apart, so their points don't read as a colon
        z0s.forEach((z0) => out.push({ sec: sec.i, rod: r.name, driven: r.split, x, z0, text, k, pitch, W, H }));
      });
    });
    rods.forEach((r) => { if (!out.some((l) => l.rod === r.name)) missed.push(r.name); });
    return { labels: out, missed };
  }
  /* Stretches of the boom's sides where nothing is written, as x ranges: where a two-beam hub's arms' stubs join it
     (src/twobeam-parts.js), which would bury it. design.keepClear gives them from the driven element. */
  const keepOut = (design, rods) => { const d = rods.find((r) => r.driven); return d ? (design.keepClear || []).map(([a, b, zt]) => [d.x + a, d.x + b, zt]) : []; };
  const labelBlocks = (L, sec, m) => (L ? L.labels.filter((l) => l.sec === sec).map((l) => [l.x - l.W / 2 - m, l.x + l.W / 2 + m, l.z0 - m, l.z0 + l.H + m]) : []);

  /** The two notches, placed in the gauge's level layout. Carries the layout's tilt, to cut them with or without the gauge. */
  function planNotches(gauge, sizes, rods) {
    const [w] = CAL_NOTCH;
    // Clear of every rod's hole, and well clear of the driven element: there the window leaves only the plastic
    // gripping its halves, and a notch would cut into it (the owner's catch, 2026-11-06). Rods are placed in the gauge's level
    // layout, as the notches are.
    const flat = (x) => gauge.end - (gauge.end - x) / Math.cos((gauge.ang || 0) * Math.PI / 180);
    const keep = rods.map((r) => { const c = flat(r.x), half = r.split ? WINDOW[0] / 2 + NOTCH_CLEAR_DRIVEN : r.hole / 2 + NOTCH_CLEAR; return [c - (r.split ? r.winBack + NOTCH_CLEAR_DRIVEN : half), c + half]; });
    const hit = (a, b) => keep.some(([c0, c1]) => a < c1 && b > c0);      // the gauge's names are on the side, out of their way
    // from and to are the inner walls, CAL_SPAN apart; each notch lies outside them
    const lo = gauge.stop + w, hi = gauge.end - CAL_SPAN - w - 2;
    // as far from the driven element as they'll go; with no driven element, as near the middle
    const driven = rods.find((r) => r.driven), middle = (lo + hi) / 2;
    const away = (q) => driven ? -Math.min(Math.abs(q - w - flat(driven.x)), Math.abs(q - flat(driven.x)), Math.abs(q + CAL_SPAN - flat(driven.x)), Math.abs(q + CAL_SPAN + w - flat(driven.x))) : Math.abs(q - middle);
    const tries = [];
    for (let p = lo; p <= hi; p += 1) tries.push(p);
    tries.sort((a, b) => away(a) - away(b));
    const p = tries.find((q) => !hit(q - w, q) && !hit(q + CAL_SPAN, q + CAL_SPAN + w));
    return p === undefined ? null : { from: p, to: p + CAL_SPAN, y0: sizes.w / 2 - 4, end: gauge.end, top: gauge.top, ang: gauge.ang, under: gauge.under };
  }

  function boomSizes(rods) {
    const big = Math.max.apply(null, rods.map((r) => r.d));
    const w = Math.max(BOOM_W, Math.ceil(5 * big)), h = Math.max(BOOM_H, Math.ceil(6.2 * big));
    const chHalf = Math.max(2, big * 0.67), hole = big + FIT;
    return { w, h, chHalf, chY: -(hole / 2 + 1 + chHalf) };
  }

  /**
   * The boom's taper. The section holding the driven element widens toward its rear, the same both ways along the rods, so that
   * each half of the driven element passes through as much plastic as half of any other rod, with a longer window for soldering.
   * It's widest at the rear and narrows to the plain boom at the joint's tongue tip or the front end, and prints lying on one
   * sloped face, so its holes stand a degree or two off vertical. Behind the reflector, the tail that goes in a mount's socket has
   * its two faces parallel, carrying on the bottom face's slope, so that it slides in: a socket can't follow a boom that widens
   * going in. hz(x) is the half height from the socket's mouth forward, and zb(x) the bottom face, anywhere on the section.
   * The tail is TAIL_H tall whatever the boom (the owner's point, 2026-11-11): the slope that gives the driven element its
   * window would otherwise carry on behind it, and leave each design's tail a different height, from how far its driven element
   * is from the reflector. Only the top steps at the socket's mouth, where the socket hides it, so the bottom stays one flat face
   * to print on and nothing in front of the mouth changes. A boom whose driven element needs more gets a tail that tall.
   * With sizes.capTop (a two-beam hub, whose reflector can be far behind its driven element: the owner, 2026-11-29), the top
   * stops rising where the boom is as tall as the tail, and runs on parallel to the bottom from there to the rear end, so the
   * boom is never taller than the socket, and the socket holds its whole tail. The bottom stays one flat face. zt(x) is the top
   * face anywhere on the section, and xk where it bends, or null. sizes.levelTop does the same on a Yagi's boom: its top was
   * taller than the tail at the mouth (39.6 against 38.3 mm on a 5-rod 915 MHz design, 8 mm on 4 rods) and stepped down onto it,
   * a ledge across the gauge's V with the boom off its mount (the owner, 2026-11-30). Now it levels off a little behind the driven
   * element and runs on parallel to the bottom, into the socket as before.
   */
  function planTaper(rods, sections, sizes) {
    const h2 = sizes.h / 2, s0 = sections[0], end = s0.next ? s0.next.t : s0.x1, driven = rods.find((r) => r.driven);
    const level = sizes.dipole || sizes.level;
    let m = 0, win = level ? WINDOW[1] : WINDOW_SHORT, capped = false;
    if (driven && !level && driven.x >= end - 1 && s0.next) {
      // The driven element is on a later piece (a boom longer than the bed: the 2 m start, or a two-beam hub whose stubs don't
      // fit the first piece). The first piece still tapers to a TAIL_H tail, so it fits the one clamp like every other boom (the
      // owner's rule, 2026-11-11; the owner's catch, 2026-11-30: that hub's tail was the plain 20 mm).
      // A boom already taller than that (rods over 6.2 mm) stays level: it came out narrowing toward its tail, by a taper the boom
      // ignored and the mount's socket followed, so the two didn't go together (2026-12-27).
      m = Math.max(0, Math.min((TAIL_H / 2 - h2) / (end - MOUTH), Math.tan(TAPER_MAX * Math.PI / 180)));
      capped = false;
    } else if (driven && driven.x < end - 1 && !level) {
      const want = (WINDOW[1] + sizes.h) / 2;               // the window, with a plain rod's grip either side
      m = (want - h2) / (end - driven.x);
      const most = Math.tan(TAPER_MAX * Math.PI / 180);
      if (m > most) { m = most; capped = true; }
      // A capped top (a two-beam hub) that would still be lower than the tail at the socket's mouth slopes more, so it reaches the
      // tail's height right there: no step up in the middle of its top, or of the gauge's V along it (the owner, 2026-11-29).
      // It bends there as a Yagi's boom does, so the gauge stays on top; a hub that's as tall sooner bends in front of the mouth.
      const tail = Math.max(TAIL_H, 2 * (h2 + m * (end - driven.x))), need = (tail / 2 - h2) / (end - MOUTH);
      if ((sizes.capTop || sizes.levelTop) && need > m) { m = Math.min(need, most); capped = m === most; }
      win = Math.min(WINDOW[1], Math.max(WINDOW_SHORT, 2 * (h2 + m * (end - driven.x)) - sizes.h));
    }
    const hz = (x) => h2 + m * Math.max(0, end - x), zb = (x) => -hz(x);
    const Ht = m ? Math.max(TAIL_H, 2 * hz(driven.x)) : 2 * h2, top = zb(MOUTH) + Ht;      // the tail's height, and its top at the mouth
    // where a capped top bends: where the boom is as tall as the tail, if that's in front of the socket's mouth
    const xc = m && (sizes.capTop || sizes.levelTop) ? end - (Ht / 2 - h2) / m : null, xk = xc !== null && xc > MOUTH + 0.5 ? xc : null;      // one that meets the tail at the mouth bends there, as uncapped
    const zt = (x) => (x < (xk !== null ? xk : MOUTH) ? zb(x) + Ht : hz(x));
    const t = { m, end, ang: Math.atan(m) * 180 / Math.PI, hz, zb, zt, xk, Ht, top, win, capped, dipole: !!sizes.dipole, level: !!sizes.level, half: Math.max(hz(REAR), top), peak: Math.max(sizes.h, Ht, xk !== null ? 0 : 2 * hz(MOUTH)) };
    if (driven && driven.x < end) {
      // the driven element's screws go halfway along the plastic each half passes through
      const hzD = hz(driven.x), zs = (win / 2 + hzD) / 2, big = SCREW.pilots[SCREW.pilots.length - 1] / 2;
      Object.assign(t, { hzD, grip: hzD - win / 2, zs, drivenScrews: zs - win / 2 - big >= SCREW.wall && hzD - zs - big >= SCREW.wall });
    }
    return t;
  }

  /* How long the first section is on the bed, lying on its sloped face: its ends lean, so it's a little longer than along the boom. */
  function leanLength(T, s, h) {
    const a = Math.atan(T.m), c = Math.cos(a), sn = Math.sin(a);
    const xs = [[REAR, T.zb(REAR)], [REAR, T.zb(REAR) + T.Ht], [MOUTH, T.hz(MOUTH)], [MOUTH, T.top], [s.x1, -h / 2], [s.x1, h / 2]].filter(([x, z]) => !T.zt || z <= T.zt(x) + 1e-6).map(([x, z]) => x * c + z * sn);
    return Math.max(...xs) - Math.min(...xs);
  }

  /* The taper's outline in (x, z), to cut the first section to. */
  const taperOutline = (T, h2) => {
    const x0 = REAR - 2, far = T.end + 100;
    if (T.xk !== null) return [[x0, T.zb(x0)], [T.end, -h2], [far, -h2], [far, h2], [T.end, h2], [T.xk, T.hz(T.xk)], [x0, T.zb(x0) + T.Ht]];
    return [[x0, T.zb(x0)], [T.end, -h2], [far, -h2], [far, h2], [T.end, h2], [MOUTH, T.hz(MOUTH)], [MOUTH, T.top], [x0, T.zb(x0) + T.Ht]];
  };

  /* A hole under M3 from the boom's back into a rod's hole, with a lead-in, so that a screw cuts its own thread and presses on the
     rod. Pointed on top, as it prints lying across the layers. */
  function screwHole(K, r, zc, face, pilot) {
    const shape = teardrop(r.x, pilot).map(([x, z]) => [x, z + zc]);
    const d0 = SCREW.lead + 0.5 * (SCREW.lead - pilot) / SCREW.leadLen;
    return [K.acrossY(shape, -face - 1, -r.hole / 2 + 0.3), K.coneY(r.x, -face - 0.5, zc, d0, pilot, SCREW.leadLen + 0.5)];
  }

  /* ---------- the boom ---------- */
  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const arc = (cx, cy, r, a0, a1, n) => steps(a0, a1, n).map((d) => [cx + r * Math.cos(d * Math.PI / 180), cy + r * Math.sin(d * Math.PI / 180)]);

  /* The tongue, from the boom's full width at its root to its round tip, with a ridge on each face to centre it in the prongs' grooves. */
  /* The tongue's outline from above, from its root to its round tip: also a two-beam hub's keel under it (src/twobeam-parts.js). */
  function tongueOutline(t, J) {
    const from = t - JOINT.flare[0] - 1, r = t - J.tongue, side = (s) => steps(from, r, 90).map((x) => [x, s * tongueY(J, t, x)]);
    return [...side(-1), ...arc(r, 0, J.tongue, -90, 90, 16), ...side(1).reverse()];
  }
  function tongue(K, t, J, z) {
    const r = t - J.tongue;
    const body = K.prism(tongueOutline(t, J), -z, z);
    const V = JOINT.v, seat = J.tongue + V.gap, base = J.tongue - 0.3, hb = V.half + (seat - base), ht = V.half - (J.tongue + V.tipOut - seat);
    const ridge = (s) => {
      const at = (x) => [[x, s * base, hb], [x, s * base, -hb], [x, s * (J.tongue + V.tipOut), ht], [x, s * (J.tongue + V.tipOut), -ht]];
      const end = (x) => [[x, s * J.tongue, 0.01], [x, s * J.tongue, -0.01], [x, s * base, hb], [x, s * base, -hb]];
      // a wider boom's tongue is thicker, and the fork's crotch round it bigger: the ridge ends that much sooner, or it stops the joint closing
      const e = J.tongue - JOINT.tongue;
      return K.hull([...at(t - V.full[0]), ...at(t - V.full[1] - e), ...end(t - V.ease[0]), ...end(t - V.ease[1] - e)]);
    };
    return K.fuse([body, ridge(-1), ridge(1)]);
  }

  /* The fork, from its prongs' round tips to where its outside has come back to the boom's width, with the grooves for the tongue's ridges. */
  function fork(K, t, J, z, end) {
    const tip = t - JOINT.forkTip, r = t + JOINT.crotch - J.tongue - JOINT.play, tipR = prongTipR(J, t);
    const inner = (s) => steps(tip, r, 60).map((x) => [x, s * (tongueY(J, t, x) + JOINT.play)]);
    const outer = (s) => [...steps(tip, t + JOINT.down[1], 90), end].map((x) => [x, s * outerY(J, t, x)]);
    const tipY = tongueY(J, t, tip) + JOINT.play + tipR;
    const pts = [...outer(-1), ...outer(1).reverse(), ...arc(tip, tipY, tipR, 90, 270, 8).slice(1, -1), ...inner(1),
      ...arc(r, 0, J.tongue + JOINT.play, 90, -90, 24).slice(1, -1), ...inner(-1).reverse(), ...arc(tip, -tipY, tipR, 90, 270, 8).slice(1, -1)];
    const V = JOINT.v, face = J.tongue + JOINT.play, h = V.half + 0.25;
    const groove = (s) => {
      const at = (x) => [[x, s * (face + V.depth), 0], [x, s * (face - 0.25), h], [x, s * (face - 0.25), -h]];
      return K.hull([...at(tip - 2), ...at(t + JOINT.crotch - 3.5), [t + JOINT.crotch - 1, s * face, 0], [t + JOINT.crotch - 1, s * (face - 0.25), h / 3], [t + JOINT.crotch - 1, s * (face - 0.25), -h / 3]]);
    };
    const cuts = [groove(-1), groove(1)];
    if (J.hb > BOOM_W / 2) {
      // and on a boom wider than the tested 16 mm, the prongs' round tips are trimmed to the tongue's flare, which they'd run into
      const xs = steps(tip - tipR - 1, tip + 0.01, 24), line = (s) => xs.map((x) => [x, s * (tongueY(J, t, x) + JOINT.play)]);
      cuts.push(K.prism([...line(-1), ...line(1).reverse()], -z, z));
    }
    return K.cut(K.prism(pts, -z, z), cuts);
  }

  /* The coax's groove along the boom's side: a flat floor and a roof sloping up at 45 degrees to the face, so that it prints with
     no supports (the owner's catch, 2026-11-07: the square groove's flat roof took a row of them). A 1.8 mm coax lies on the
     floor against the inside wall, wholly inside the boom. */
  function coaxGroove(K, x0, x1, y) {
    const { depth: d, floor: f, inner: h } = COAX, top = f + h + d;
    return K.turn(K.prism([[y + 1, f], [y + 1, top + 1], [y, top], [y - d, f + h], [y - d, f]], x0, x1), [90, 0, 90]);    // drawn in (y, z), pushed along x
  }

  /* A bolt's hole, across the boom, with a 45 degree point on top so it prints without sagging. */
  const teardrop = (x, d) => [...arc(x, 0, d / 2, -225, 45, 32), [x, d / 2 * Math.SQRT2]];
  const hexUp = (x, flats) => { const r = flats / Math.sqrt(3); return [0, 1, 2, 3, 4, 5].map((k) => [x + r * Math.sin(k * Math.PI / 3), r * Math.cos(k * Math.PI / 3)]); };

  /* The coax's way out, inside the boom past the reflector and out of its side ahead of the mount (the owner, 2026-12-23). The
     tunnel before it came out of the bottom face just ahead of the reflector, so the coax hung beside the reflector's lower half:
     parallel to it and 4 mm away, which can take the 8 dBd's SWR from 1.1 to nearly 3 in the model (src/braid.js), with no room there
     for a ferrite. This one leaves the solder window through its back wall, slants across to the coax's side, and passes the
     reflector level at its exact middle, where a rod's voltage is nothing and a wire square to it takes nothing from its current.
     Then it bends out of the boom's side, in the open stretch rodRoom leaves between the reflector and the mount, leaving back and
     outward so that the coax passes the mount's wall. No mount changes for it: a slot through the clamp's wall was tried first,
     and with the boom pulled down that wall carried half as much stress again (the owner's worry, rightly; PLAN.md).
     From the window to the reflector it falls COAX_RUN.fall degrees, so water runs away from the window. It clears each rod's hole by
     TUNNEL.clear, past the widening its screw needs. On the coax's side, as the screws come in from the other. Null where it doesn't
     fit: the driven element on a later piece, or too close to the mount. */
  const beside = (rods) => { const hole = rods.length ? Math.max(...rods.map((q) => q.hole)) : 0; return Math.max(4.8, hole / 2 + SCREW_RELIEF + TUNNEL.clear + TUNNEL.d / 2); };
  /* Where along the boom the coax starts to bend out, so that a 2.5 mm one passes the corner of the mount's wall. */
  function coaxTurnAt(sizes, y1) {
    const g = COAX_RUN.out * Math.PI / 180, R = TUNNEL.bend, corner = sizes.w / 2 + PLAY + WALL, y = y1 + R * (1 - Math.cos(g));
    // its centre line passes (MOUTH, corner) at half a coax and COAX_RUN.miss
    return MOUTH + R * Math.sin(g) + (corner - y) / Math.tan(g) + (1.25 + COAX_RUN.miss) / Math.sin(g);
  }
  /* How far ahead of its old place, MOUTH's own 5 mm from the mount, the rearmost rod stands, so that the coax can come out between them:
     10 mm on the usual boom (the owner's idea, 2026-12-23), more on a thicker one, or where that rod has a window of its own. Not on
     an arm with no rod at its rear. */
  function rodRoom(rods, sizes) {
    const last = rods[0], behind = rods.filter((q) => !q.driven && q.x < (rods.find((r) => r.driven) || { x: Infinity }).x);
    return Math.ceil(2 * (coaxTurnAt(sizes, beside(behind)) + (last.split && !last.driven ? last.winBack + 0.5 : COAX_RUN.turn))) / 2;
  }
  function levelTunnel(driven, rods, T, sec, sizes) {
    if (sec.i !== 0 || sec.prev) return null;
    const r = TUNNEL.d / 2, xw = driven.x - driven.winBack, side = sizes.w / 2, behind = rods.filter((q) => q !== driven && q.x < driven.x), y1 = beside(behind);
    const last = behind[0], turn = Math.min(coaxTurnAt(sizes, y1), last ? last.x - COAX_RUN.turn : xw - 1), g = COAX_RUN.out * Math.PI / 180, R = TUNNEL.bend;
    if (y1 + r + COAX_RUN.wall > side || xw < turn + 0.5) return null;
    // it slants from the middle of the window's back wall, pointing at the feed, to beside the frontmost rod behind; where there's
    // no room to slant, it leaves the window already beside it
    const front = behind.length ? Math.max(...behind.map((q) => q.x)) + COAX_RUN.past : turn, slants = xw - front > (y1 - TUNNEL.y[0]) / Math.tan(COAX_RUN.slant * Math.PI / 180), y0 = slants ? TUNNEL.y[0] : y1;
    // level from the last rod's middle on; a split rod behind has a line along the boom just above the coax: no lift there
    const x0 = last ? last.x : turn, lift = behind.some((q) => q.split) ? 0 : Math.min(COAX_RUN.most, (xw - x0) * Math.tan(COAX_RUN.fall * Math.PI / 180)), z = (x) => (x > x0 ? lift * (x - x0) / (xw - x0) : 0);
    const pts = [[xw + 2, y0, z(xw)]];
    if (slants) pts.push([xw - 1, y0, z(xw - 1)], [front, y1, z(front)]);
    if (last && (!slants || front > x0 + 0.5)) pts.push([x0, y1, 0]);
    if (pts[pts.length - 1][0] > turn + 0.3) pts.push([turn, y1, 0]);
    // round the bend, and straight on out of the side
    for (let i = 1; i <= 4; i++) { const q = g * i / 4; pts.push([turn - R * Math.sin(q), y1 + R * (1 - Math.cos(q)), 0]); }
    const e = pts[pts.length - 1], on = side + TUNNEL.past - e[1], x1 = e[0] - (side - e[1]) / Math.tan(g);
    pts.push([e[0] - on / Math.tan(g), side + TUNNEL.past, 0]);
    const open = x1 - r / Math.sin(g);      // the back of its opening in the boom's side, which must stay ahead of the mount
    if (open < MOUTH + 1) return null;
    return { level: true, pts, r, xw, zw: z(xw), y0, y1, x1, z1: 0, out: COAX_RUN.out, side, open, rod: last ? last.x : null };
  }

  /* The older tunnel, down and out of the bottom face, where levelTunnel doesn't fit: a boom whose driven element is on a later piece. It enters the solder window through the middle of its back wall, level and square to the wall, pointing
     straight at the feed point where the driven element's halves meet (the owner, 2026-11-30: coming up through the window's lower
     wall it left the coax at an awkward angle to wire). Behind the wall it runs level for TUNNEL.straight, bends down on a
     TUNNEL.bend radius, then runs straight down and back out through the bottom face (2026-11-30, for water: at least 25 degrees, so
     it's downhill from the bend however the boom is mounted; water in the window's lower half no longer drains through it, the price
     of the easier wiring, so seal the window). The slope is steepened, 5 degrees at a time, until the whole path from above misses
     every other rod's hole and it comes out in front of the socket's mouth (or a joint's fork). It comes out on the screws' side of
     the bottom face, where a gauge turned under the boom has neither its V nor its marks. Null if none fits: then the old open groove
     along the coax's face carries it. sec: the piece holding the driven element. Returns the window's entry (xw, zw), the bend, and
     the straight run from the bend's end (x0, y0, z0) to the bottom face (x1, y1, z1). */
  function tunnelPath(driven, rods, T, sec) {
    const r = TUNNEL.d / 2, R = TUNNEL.bend, xw = driven.x - driven.winBack, zw = 0, [y0, y1] = TUNNEL.y;
    const lo = sec.prev ? sec.prev.t + JOINT.down[1] + r + 1 : MOUTH + r + 5;      // 5 mm clear of the socket's mouth, room for the coax to turn down past the clamp
    const clearOf = (ax, ay, bx, by) => (q) => {
      const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((q.x - ax) * dx + (0 - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(ax + u * dx - q.x, ay + u * dy) >= q.hole / 2 + r + TUNNEL.clear;
    };
    for (let deg = TUNNEL.slope[0]; deg <= TUNNEL.slope[1]; deg += 5) {
      const g = deg * Math.PI / 180, k = Math.tan(g), xa = xw - TUNNEL.straight;
      const x0 = xa - R * Math.sin(g), z0 = zw - R * (1 - Math.cos(g));     // where the bend ends and the straight run down begins
      let x1 = null;
      for (let x = x0; x > lo; x -= 0.25) if (z0 - k * (x0 - x) <= T.zb(x) - r) { x1 = x; break; }
      if (x1 === null) continue;
      const level = clearOf(xw, y0, x0, y0), down = clearOf(x0, y0, x1, y1);
      if (rods.every((q) => q === driven || (level(q) && down(q)))) return { xw, zw, xa, R, x0, y0, z0, x1, y1, z1: z0 - k * (x0 - x1), deg, r };
    }
    // no room behind the window (a long window for a hairpin, close to the socket's mouth or a joint): the first tunnel, straight
    // from the window's lower wall just behind the driven element's hole, which needs the least room
    const x0 = driven.x - driven.hole / 2 - r - TUNNEL.clear, z0 = -T.win / 2 + r;
    for (let deg = TUNNEL.slope[0]; deg <= TUNNEL.slope[1]; deg += 5) {
      const k = Math.tan(deg * Math.PI / 180);
      let x1 = null;
      for (let x = x0; x > lo; x -= 0.25) if (z0 - k * (x0 - x) <= T.zb(x) - r) { x1 = x; break; }
      if (x1 === null) continue;
      const down = clearOf(x0, y0, x1, y1);
      if (rods.every((q) => q === driven || down(q))) return { low: true, x0, y0, z0, x1, y1, z1: z0 - k * (x0 - x1), deg, r };
    }
    return null;
  }

  /* The tunnel's solid: teardrops along its path, point up as the boom prints (square to the bottom face), so it needs no supports,
     hulled pair by pair: from 2 mm inside the window, level to the bend, round the bend, and down to TUNNEL.past beyond the bottom
     face. */
  function coaxTunnel(K, p, T) {
    const m = p.x0 < T.end ? T.m : 0, U = [-m, 0, 1].map((v) => v / Math.hypot(m, 1));
    const tear = [...steps(-225, 45, 16).map((g) => [p.r * Math.cos(g * Math.PI / 180), p.r * Math.sin(g * Math.PI / 180)]), [0, p.r * Math.SQRT2]];
    const ring = (c, a0) => {
      const L = Math.hypot(...a0), a = a0.map((v) => v / L), d = U[0] * a[0] + U[2] * a[2];
      const P0 = [U[0] - d * a[0], -d * a[1], U[2] - d * a[2]], pn = Math.hypot(...P0), P = P0.map((v) => v / pn);
      const Q = [a[1] * P[2] - a[2] * P[1], a[2] * P[0] - a[0] * P[2], a[0] * P[1] - a[1] * P[0]];
      return tear.map(([u, v]) => [0, 1, 2].map((i) => c[i] + u * Q[i] + v * P[i]));
    };
    if (p.level) {
      // each run a straight teardrop bar, 0.5 mm past each corner at its own angle, so that two runs cross there and fill the corner's
      // outside. (Ending both on one shared ring, a hair apart, OpenCascade lost the tunnel from the STEP file, 2026-12-23.)
      const runs = p.pts.slice(1).map((b, i) => {
        const a = p.pts[i], v = b.map((q, k) => q - a[k]), L = Math.hypot(...v), d = v.map((q) => q / L), on = (c, t) => c.map((q, k) => q + t * d[k]);
        return K.hull([...ring(i ? on(a, -0.5) : a, d), ...ring(i + 2 < p.pts.length ? on(b, 0.5) : b, d)]);
      });
      return K.fuse(runs);
    }
    const g = p.deg * Math.PI / 180, run = [p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0], rl = Math.hypot(...run), ra = run.map((v) => v / rl);
    const pts = p.low ? [[[p.x0 - 2 * ra[0], p.y0 - 2 * ra[1], p.z0 - 2 * ra[2]], ra]] : [[[p.xw + 2, p.y0, p.zw], [-1, 0, 0]], [[p.xa, p.y0, p.zw], [-1, 0, 0]]];
    if (!p.low) for (let i = 1, n = Math.max(2, Math.ceil(p.deg / 7.5)); i <= n; i++) {
      const q = g * i / n;
      pts.push([[p.xa - p.R * Math.sin(q), p.y0, p.zw - p.R * (1 - Math.cos(q))], [-Math.cos(q), 0, -Math.sin(q)]]);
    }
    pts.push([[p.x1 + TUNNEL.past * ra[0], p.y1 + TUNNEL.past * ra[1], p.z1 + TUNNEL.past * ra[2]], ra]);
    // each segment runs on 0.05 mm into the next, so that they overlap: ending exactly on the next one's face, their union kept
    // zero-thickness films across the tunnel at the bend (found 2026-12-01, comparing the STL with a STEP of the same boom)
    const rings = pts.map(([c, a]) => ring(c, a)), past = pts.map(([c, a], i) => (i < pts.length - 1 ? ring(c.map((v, k) => v + 0.05 * a[k]), a) : null));
    return K.fuse(rings.slice(1).map((rg, i) => K.hull([...rings[i], ...(past[i + 1] || rg)])));
  }

  /* The tail's lock (the owner's tested tail, 2026-11-10): an M3 hole along its middle from its end through the vertical hole, and
     slots for captive nuts entered from the screws' side, centred on their holes so a long screw passes straight through: two across
     the vertical hole, 10 mm in from the top and the bottom, and one across the back hole, 10 mm in from the end.
     Each slot ends square, where a square nut stops on its hole, with a point beyond for a hex nut's corner: a hex nut slides in flats
     to the walls, so a corner leads, 1/sqrt(3) of its flats from its middle, and a flat end stopped it 0.3 mm short of its screw (the
     owner, 2026-12-02, with hex nuts in square nuts' slots). Either nut then stops a little past its hole, so the screw draws it back
     toward the mouth, the way it's free to go. Each mouth is chamfered to start the nut. */
  function tailLock(K, T, nut, side) {
    const N = NUTS[nut] || NUTS.hex, S = NUT_SLOT, px = REAR + 7, w = N.flats + S.across, t = N.t + S.thick, near = -60, c = S.mouth;
    const bot = T.zb(px), top = bot + T.Ht, zc = bot + T.Ht / 2, tip = w / Math.sqrt(3), sh = tip / 2;
    // a slot along y, its width along one axis (u) and its thickness along the other (v): its box and its hex end, and the mouth's
    // chamfer, 45 degrees, from c out at the side face to nothing c in
    const slot = (pt, u0, v0, v1) => {
      const at = (u, y, v) => pt(u0 + u, y, v), hexEnd = [], mouth = [];
      [v0, v1].forEach((v) => [[-w / 2, -sh], [0, -tip], [w / 2, -sh], [w / 2, sh], [0, tip], [-w / 2, sh]].forEach(([u, y]) => hexEnd.push(at(u, y, v))));
      [[-side - 1, c + 1], [-side + c, 0]].forEach(([y, e]) => [[-w / 2 - e, v0 - e], [w / 2 + e, v0 - e], [w / 2 + e, v1 + e], [-w / 2 - e, v1 + e]].forEach(([u, v]) => mouth.push(at(u, y, v))));
      const box = [];
      [near, w / 2].forEach((y) => [[-w / 2, v0], [w / 2, v0], [w / 2, v1], [-w / 2, v1]].forEach(([u, v]) => box.push(at(u, y, v))));
      return [K.hull(box), K.hull(hexEnd), K.hull(mouth)];
    };
    const flat = (u, y, v) => [u, y, v], standing = (u, y, v) => [v, y, u];   // lying flat: width along x; standing: width along z
    return [
      K.cylX(REAR - 1, 0, zc, M3_BOOM, px - REAR + 3),
      ...slot(flat, px, top - S.in - t, top - S.in),
      ...slot(flat, px, bot + S.in, bot + S.in + t),
      ...slot(standing, zc, REAR + S.in, REAR + S.in + t),
    ];
  }

  function boomSection(K, sec, rods, sizes, opts) {
    const { w, h } = sizes, J = jointY(w), T = sizes.taper, tapered = sec.i === 0 && T.m > 0;
    // a tapered section is made tall and cut to the taper's outline; zz reaches through any of it, for holes along the rods
    const y = w / 2, z = tapered ? T.half + 2 : h / 2, zz = Math.max(T.half, h / 2) + 5;
    // the plain boom between the joint at each end
    const a = sec.prev ? sec.prev.t + JOINT.down[1] : REAR, b = sec.next ? sec.next.t - JOINT.flare[0] : sec.x1;
    const parts = [K.box(a, b, -y, y, -z, z)];
    if (sec.prev) parts.push(fork(K, sec.prev.t, J, z, a + 1));
    if (sec.next) parts.push(tongue(K, sec.next.t, J, z));
    let s = K.fuse(parts);
    if (tapered) s = K.meet(s, K.acrossY(taperOutline(T, h / 2), -y - 2, y + 2));
    const cuts = [];
    const B = JOINT.bolt;
    if (sec.next) sec.next.bolts.forEach((x) => cuts.push(K.acrossY(teardrop(x, B.hole), -J.thick - 1, J.thick + 1)));
    if (sec.prev) sec.prev.bolts.forEach((x) => {
      cuts.push(K.acrossY(teardrop(x, B.hole), -J.thick - 1, J.thick + 1));
      cuts.push(K.acrossY(teardrop(x, B.head), J.thick - B.headDepth, J.thick + 1));       // the head sits in this prong
      cuts.push(K.acrossY(hexUp(x, B.nutFlats), -J.thick - 1, -J.thick + B.nutDepth));     // and the nut in that one
    });
    sectionRods(rods, sec).forEach((r) => cuts.push(K.cyl(r.x, 0, -zz, r.hole, 2 * zz)));
    // the front end's corners rounded, seen from above: what's outside a quarter circle in each corner, cut straight down, so it
    // prints with no overhang
    if (roundEnd(sec, rods)) [-1, 1].forEach((k) => {
      const cx = sec.x1 - END_R, cy = k * (y - END_R), arc = [];
      for (let i = 0; i <= 16; i++) { const q = (i / 16) * Math.PI / 2; arc.push([cx + END_R * Math.cos(q), cy + k * END_R * Math.sin(q)]); }
      const pts = [[sec.x1 + 1, cy], ...arc, [cx, k * (y + 1)], [sec.x1 + 1, k * (y + 1)]];
      cuts.push(K.prism(k > 0 ? pts : pts.slice().reverse(), -zz, zz));
    });
    const driven = rods.find((r) => r.driven);
    rods.filter((r) => r.split).forEach((r) => { if (r.x >= sec.x0 && r.x <= sec.x1) cuts.push(K.box(r.x - r.winBack, r.x + WINDOW[0] / 2, -2, y + 1, -T.win / 2, T.win / 2)); });
    // the coax: down through the tunnel from the window and out of the bottom face, on whichever piece holds the driven element;
    // where no tunnel fits, the old open groove back along the coax's face on every piece it reaches, outside at a joint
    if (sizes.tunnel) { if (driven && driven.x >= sec.x0 && driven.x <= b) cuts.push(coaxTunnel(K, sizes.tunnel, T)); }
    else if (driven && sec.x0 < driven.x) cuts.push(coaxGroove(K, sec.prev ? a : sec.x0 - 1, Math.min(driven.x, b), y));
    if (sec.i === 0) {
      // pins a mount. In the owner's clamp, the tail's holes and nuts turn and move to meet the clamp's own screws, which a
      // steeper tail tips a little in its socket
      let lock = [K.cyl(REAR + 7, 0, -zz, M3_BOOM, 2 * zz), ...tailLock(K, T, opts.nut, y)];
      const f = opts.clamp, px = REAR + 7, zc = T.zb(px) + T.Ht / 2;
      if (f) lock = lock.map((c) => K.at(K.turn(K.at(c, [-px, 0, -zc]), [0, f.turn, 0]), [f.screws[0], 0, f.screws[1]]));
      cuts.push(...lock);
    }
    // screws from the back, at each rod's middle, where they don't change the antenna; the driven element's either side of its window.
    // Not on a rod through a joint's tongue, where the prongs are in the way.
    if (opts.screws) {
      const through = sec.next ? sec.next.through : [];
      sectionRods(rods, sec).forEach((r) => {
        if (through.includes(r)) return;
        const at = r.split ? (T.drivenScrews ? [-T.zs, T.zs] : []) : [0];
        const face = sec.prev && r.x > sec.prev.t && r.x < sec.prev.t + JOINT.down[1] ? outerY(J, sec.prev.t, r.x) : y;
        at.forEach((zc) => {
          cuts.push(...screwHole(K, r, zc, face, opts.pilot));
          // the rod's hole a little wider where the screw's meets it, from just under the screw's hole to just over its point
          const lo = zc - opts.pilot / 2 - 0.5, hi = zc + opts.pilot / 2 * Math.SQRT2 + 0.5;
          cuts.push(K.cyl(r.x, 0, lo, r.hole + 2 * SCREW_RELIEF, hi - lo));
        });
      });
    }
    s = K.cut(s, cuts);
    if (sec.i === 0 && (opts.gauge || opts.notches)) s = K.cut(s, gaugeCuts(K, opts.gauge, opts.notches, sizes));
    // the writing stands out of the sides (the owner, 2026-11-29); the gauge and the check notches above stay cut in, as they measure
    const raised = [];
    if (opts.faces && opts.faces.section === sec.i) raised.push(faceAdds(K, opts.faces, sizes));
    if (opts.custom && opts.custom.placed && opts.custom.placed.section === sec.i) raised.push(customAdd(K, opts.custom, sizes));
    if (opts.lengths) {
      // drawn in (x, z) on the -y face, standing out of it, and turned onto it, lower than the rest as the letters are smaller
      const mine = opts.lengths.labels.filter((l) => l.sec === sec.i);
      if (mine.length) raised.push(K.turn(raisedOn(K, mine.flatMap((l) => K.word(l.text, l.x - l.W / 2, l.z0, l.k, -0.3, RAISE_SMALL, ROD_TEXT.stroke, l.pitch)), w), [90, 0, 0]));
    }
    if (raised.some(Boolean)) s = K.fuse([s, ...raised.filter(Boolean)]);
    return s;
  }

  /**
   * The screws, bolts and nuts a boom's holes are made for, where they sit once it's built, in the boom's frame: what the notes count
   * and the whole antenna's picture shows (src/hardware.js). Each is { kind: "screw" or "nut", at: under its head, or the nut's face
   * against the plastic, dir: the way it points from there, away from the plastic, len: the screw's, rod: the rod it holds }.
   */
  function fastenersOf(sections, rods, sizes, T, o) {
    const J = jointY(sizes.w), B = JOINT.bolt, out = [];
    sections.forEach((sec) => {
      if (sec.prev) sec.prev.bolts.forEach((x) => {
        out.push({ kind: "screw", at: [x, J.thick - B.headDepth, 0], dir: [0, 1, 0], len: jointBolt(sizes.w) });
        out.push({ kind: "nut", at: [x, B.nutDepth - J.thick, 0], dir: [0, -1, 0], up: true });
      });
      if (!o.screws) return;
      const through = sec.next ? sec.next.through : [];
      sectionRods(rods, sec).forEach((r) => {
        if (through.includes(r)) return;
        // where a joint's fork is still thicker than the boom, the screw starts further out
        const face = sec.prev && r.x > sec.prev.t && r.x < sec.prev.t + JOINT.down[1] ? outerY(J, sec.prev.t, r.x) : sizes.w / 2, len = m3For(face - r.d / 2 + 1);
        (r.split ? (T.drivenScrews ? [-T.zs, T.zs] : []) : [0]).forEach((z) => out.push({ kind: "screw", at: [r.x, -(r.d / 2 + len), z], dir: [0, -1, 0], len, rod: r }));
      });
    });
    return out;
  }
  /* The joint's bolts, as long as this boom's prongs need. */
  const jointBolt = (w) => { const grip = 2 * jointY(w).thick - JOINT.bolt.headDepth - JOINT.bolt.nutDepth + JOINT.bolt.nut; return [20, 25, 30, 35, 40, 50].find((n) => n >= grip) || Math.ceil(grip); };
  /** The screws holding the rods, by length, for a list: "7 M3 x 8 and 1 M3 x 10 (D3's, where the joint makes the boom thicker)". */
  function rodScrewList(list) {
    const by = new Map();
    list.filter((f) => f.kind === "screw" && f.rod).forEach((f) => { if (!by.has(f.len)) by.set(f.len, []); by.get(f.len).push(f.rod); });
    const usual = [...by].sort((a, b) => b[1].length - a[1].length)[0];
    return { n: list.filter((f) => f.rod).length, usual: usual ? usual[0] : 0, lens: [...by.keys()].sort((a, b) => a - b),
      text: [...by].sort((a, b) => b[1].length - a[1].length).map(([len, rs]) => `${rs.length} M3 x ${len}${len === usual[0] ? "" : ` (${[...new Set(rs.map((r) => r.name))].join(" and ")}, where the joint makes the boom thicker)`}`).join(" and ") };
  }

  /* A V along the top, so it prints without supports and a rod lies true in it. Open along its top and off the rear end, like the
     marks, so that hole compensation can't move what sets a rod's length, and an uncut rod of any length can lie in it. */
  function gaugeCuts(K, g, notches, sizes) {
    // either may be off: g is the gauge, notches the check notches, and both share the same level layout and tilt
    const { w, chY, chHalf } = sizes, L = g || notches, top = L.top, out = [];
    if (g) out.push(K.turn(K.prism([[chY - chHalf - 0.5, top + 0.5], [chY + chHalf + 0.5, top + 0.5], [chY, top - chHalf]], g.vFrom, g.end), [90, 0, 90]));     // drawn in (y, z), and pushed along x
    if (g) out.push(...K.word("0", g.zero.x, g.zero.y, g.zero.k, top - DEEP, top + 1, TICK, 0));
    // the side's marks are drawn in (x, z) on the -y face, pushed in along y, and turned onto it
    const side = [], Z0 = w / 2 - DEEP, Z1 = w / 2 + 1;
    if (g) g.marks.forEach((m) => {
      out.push(K.box(m.x - TICK / 2, m.x + TICK / 2, -w / 2 - 1, g.inner, top - DEEP, top + 1));
      side.push(K.bar(m.x, top + 1, m.x, m.elbow ? m.elbow.z : top - g.tick, Z0, Z1, TICK));
      if (!m.labelled) return;
      if (m.elbow) side.push(K.bar(m.x, m.elbow.z, m.elbow.x, m.elbow.z, Z0, Z1, TICK), K.bar(m.elbow.x, m.elbow.z, m.lx, g.rowTop + 0.8, Z0, Z1, TICK));
      else side.push(K.bar(m.x, top - g.tick, m.lx, g.rowTop + 0.8, Z0, Z1, TICK));
      const line = (t, z) => K.word(t, m.lx - textWidth(t, g.k, g.pitch) / 2, z, g.k, Z0, Z1, SIDE_TEXT.stroke, g.pitch);
      const word = line(m.label, g.rowTop - g.H).concat(m.sub ? line(m.sub, g.rowTop - 2 * g.H - LINE_GAP) : []);
      // under the boom, each name turned half round where it is, so that once the gauge is turned onto the bottom face it reads
      // upright with the boom as it stands, not only when it's turned over to cut a rod (the owner, 2026-11-29)
      const cx = m.lx, cy = g.rowTop - m.tall / 2;
      side.push(...(g.under ? word.map((q) => K.at(K.turn(K.at(q, [-cx, -cy, 0]), [0, 0, 180]), [cx, cy, 0])) : word));
    });
    if (side.length) out.push(K.turn(K.fuse(side), [90, 0, 0]));
    if (notches) {
      const [nw, nd] = CAL_NOTCH;
      out.push(K.box(notches.from - nw, notches.from, notches.y0, w / 2 + 1, top - nd, top + 1));
      out.push(K.box(notches.to, notches.to + nw, notches.y0, w / 2 + 1, top - nd, top + 1));
    }
    // laid out level, then turned onto the sloped top about the V's front wall, which stays square to the V
    let cuts = L.ang ? [K.tilt(K.fuse(out), L.end, top, L.ang)] : out;
    // under the boom: the top's gauge turned half round about the boom's line, onto the bottom face
    if (L.under) cuts = [K.turn(K.fuse(cuts), [180, 0, 0])];
    // the V along the tail, drawn level at the mouth's crest and turned down onto the tail's top about it
    const T = g && g.tail;
    if (T) cuts.push(K.tilt(K.turn(K.prism([[chY - chHalf - 0.5, T.pz + 0.5], [chY + chHalf + 0.5, T.pz + 0.5], [chY, T.pz - chHalf]], T.x0, T.x1), [90, 0, 90]), T.px, T.pz, T.ang));
    return cuts;
  }

  /**
   * Where the arrows, TOP and the name go. Up arrows on both sides and TOP on the top replace THIS SIDE UP, which confused people
   * (the owner, 2026-11-07); TOP is the gauge's face, and the arrows point to it. They go on one piece, near its middle, clear of
   * the joints, the screws' heads, the driven element's window, the coax's groove, the gauge's names and the notches: the last
   * piece if they fit there, as its top is level, or else the one nearest the front where they do. Sides are -1 (-y, where the
   * screws go in) and 1 (+y, the coax's side).
   */
  function planFaces(sections, rods, sizes, T, gauge, notches, o) {
    if (!o.label && !o.brand) return null;
    let best = null;
    for (let i = sections.length - 1; i >= 0; i--) {
      const f = facesOn(sections[i], rods, sizes, T, gauge, notches, o);
      if (!best || f.warnings.length < best.warnings.length) best = f;
      if (!f.warnings.length) break;
    }
    return best;
  }

  /** What's free on a piece's sides and top: the plain stretch between its joints, and what's already there, as boxes in (x, z). */
  function faceSpace(sec, rods, sizes, T, gauge, notches, o) {
    // writing is centred on the rods' line, so a capped top, nearer it than the bottom is, sets how far it reaches either way
    const hzAt = (x) => (sec.i === 0 ? Math.min(T.hz(x), T.zt ? T.zt(x) : Infinity) : sizes.h / 2), all = 1e3, c = SCREW.head / 2 + 1;
    const a = sec.prev ? sec.prev.t + JOINT.down[1] + 1 : MOUTH + 2, b = sec.next ? sec.next.t - JOINT.flare[0] - 1 : sec.x1 - (roundEnd(sec, rods) ? END_R + 0.5 : 1);
    const driven = rods.find((r) => r.driven), through = sec.next ? sec.next.through : [];
    const blocks = { "-1": labelBlocks(o.lengthLabels, sec.i, 1.5), 1: [], top: [] };
    (o.keepOut || []).forEach(([p, q]) => ["-1", 1].forEach((k) => blocks[k].push([p - 2, q + 2, -all, all])));
    if (o.screws) sectionRods(rods, sec).forEach((r) => {
      if (through.includes(r)) return;
      (r.split ? (T.drivenScrews ? [-T.zs, T.zs] : []) : [0]).forEach((zc) => blocks["-1"].push([r.x - c, r.x + c, zc - c, zc + c]));
    });
    rods.filter((r) => r.split).forEach((r) => { if (r.x >= sec.x0 && r.x <= sec.x1) ["-1", 1].forEach((k) => blocks[k].push([r.x - r.winBack - 2, r.x + WINDOW[0] / 2 + 2, -all, all])); });
    if (driven && sec.x0 < driven.x) blocks[1].push([sec.x0 - 1, driven.x, COAX.floor - 1, COAX.floor + COAX.inner + COAX.depth + 1]);
    const onBoom = (L, xf) => L.end - (L.end - xf) * Math.cos((L.ang || 0) * Math.PI / 180);
    if (sec.i === 0 && gauge) {
      const xs = [];
      gauge.marks.forEach((m) => { xs.push(m.x); if (m.labelled) xs.push(m.lx - m.width / 2, m.lx + m.width / 2); });
      blocks[gauge.under ? 1 : "-1"].push([onBoom(gauge, Math.min(...xs)) - 2, onBoom(gauge, Math.max(...xs)) + 2, -all, all]);
      if (!gauge.under) blocks.top.push([onBoom(gauge, gauge.end) - 1, onBoom(gauge, gauge.end) + 5, -all, all]);    // the 0
    }
    if (sec.i === 0 && notches && !notches.under) {
      const w = CAL_NOTCH[0];
      blocks.top.push([onBoom(notches, notches.from - w) - 1, onBoom(notches, notches.from) + 1, -all, all], [onBoom(notches, notches.to) - 1, onBoom(notches, notches.to + w) + 1, -all, all]);
    }
    const clear = (list, x0, x1, z0, z1) => x0 >= a && x1 <= b && list.every(([p0, p1, q0, q1]) => x1 < p0 || x0 > p1 || z1 < q0 || z0 > q1);
    const onSide = (k, x0, x1, z0, z1) => clear(blocks[k], x0, x1, z0, z1) && z1 <= Math.min(hzAt(x0), hzAt(x1)) - 1.5 && z0 >= 1.5 - Math.min(hzAt(x0), hzAt(x1));
    const near = (x) => { const xs = []; for (let d = 0; d <= b - a; d += 0.5) xs.push(x + d, x - d); return xs; };
    return { a, b, hzAt, blocks, clear, onSide, near };
  }

  function facesOn(sec, rods, sizes, T, gauge, notches, o) {
    const out = { section: sec.i, arrows: [], top: null, brand: null, warnings: [] };
    const { a, b, hzAt, blocks, clear, onSide, near } = faceSpace(sec, rods, sizes, T, gauge, notches, o), all = 1e3;
    const mid = (a + b) / 2;
    if (o.brand) {
      // full size on either side, or a little smaller if it must
      for (const k of [SIDE_TEXT.k, 0.8 * SIDE_TEXT.k]) {
        // the bee, as tall as BRAND_BEE.h letters, before the name: together they're W long
        const pitch = 4.4 * k, tw = textWidth(BRAND, k, pitch), bee = beeSize(5 * k * BRAND_BEE.h), W = (bee ? bee.w + BRAND_BEE.gap : 0) + tw, zh = Math.max(2.5 * k, bee ? bee.h / 2 : 0) + 0.6;
        for (const side of [1, -1]) {
          const x = near(mid).find((q) => onSide(side, q - W / 2 - 1, q + W / 2 + 1, -zh, zh));
          if (x === undefined) continue;
          out.brand = { side, x, k, pitch, W, tw, bee };
          blocks[side].push([x - W / 2 - 3, x + W / 2 + 3, -all, all]);
          break;
        }
        if (out.brand) break;
      }
      if (!out.brand) out.warnings.push("There's no clear stretch of the boom's side for Yagi Studio's name, so it's left off.");
    }
    if (o.label) {
      const w2 = ARROW.width / 2 + 0.5, half = (x) => Math.min(ARROW.half, Math.min(hzAt(x - w2), hzAt(x + w2)) - 3);
      const ok = (side, x) => half(x) >= 4 && onSide(side, x - w2, x + w2, -half(x), half(x));
      const start = out.brand ? out.brand.x + out.brand.W / 2 + 3 + w2 : mid;
      const both = near(start).find((x) => ok(-1, x) && ok(1, x));
      [-1, 1].forEach((side) => {
        const x = both !== undefined ? both : near(start).find((q) => ok(side, q));
        if (x === undefined) return out.warnings.push(`There's no clear spot on the boom's ${side < 0 ? "screws'" : "coax's"} side for its up arrow, so it's left off.`);
        out.arrows.push({ side, x, half: half(x) });
      });
      // TOP across the top, between the rods' holes and the +y edge, near the arrows
      const yLo = Math.max(...rods.map((r) => r.hole)) / 2 + 0.8, yHi = sizes.w / 2 - 0.8, k = Math.min(1, (yHi - yLo) / 5), pitch = 4.4 * k, W = textWidth("TOP", k, pitch);
      const x = near(out.arrows.length ? out.arrows[0].x : mid).find((q) => clear(blocks.top, q - W / 2 - 1, q + W / 2 + 1, 0, 0));
      if (x === undefined) out.warnings.push("There's no clear spot on the boom's top for TOP, so it's left off.");
      else out.top = { x, k, pitch, W, y0: yLo + (yHi - yLo - 5 * k) / 2, z: sec.i === 0 && T.zt ? T.zt(x) : hzAt(x), ang: sec.i === 0 ? (T.xk != null && x < T.xk ? -T.ang : T.ang) : 0 };
    }
    return out;
  }

  /**
   * The owner's own text (2026-11-08): a name, a call sign, a phone number, a club. Capitals, digits and a little punctuation,
   * along a side wherever there's a clear stretch, the last piece first, clear of the arrows and the name; smaller if it must.
   */
  function planCustom(sections, rods, sizes, T, gauge, notches, o, faces) {
    const raw = String(o.customText || "").toUpperCase().replace(/\s+/g, " ").trim();
    if (!raw) return null;
    const dropped = [...new Set(raw.split("").filter((ch) => ch !== " " && !LETTERS[ch]))];
    const kept = raw.split("").filter((ch) => ch === " " || LETTERS[ch]).join("").replace(/\s+/g, " ").trim();
    const text = kept.slice(0, CUSTOM_MAX).trim(), out = { text, placed: null, warnings: [] };
    if (dropped.length) out.warnings.push(`Your text can't include ${dropped.join(" ")}, so ${dropped.length > 1 ? "those were" : "that was"} left out.`);
    if (kept.length > CUSTOM_MAX) out.warnings.push(`Your text is cut to its first ${CUSTOM_MAX} characters.`);
    if (!text) return out;
    for (const k of [1, 0.8, 0.65]) {
      for (const sec of sections.slice().reverse()) {
        const F = faceSpace(sec, rods, sizes, T, gauge, notches, o);
        if (faces && faces.section === sec.i) {
          // well apart from Yagi Studio's name, so the two don't read as one line
          if (faces.brand) F.blocks[faces.brand.side].push([faces.brand.x - faces.brand.W / 2 - 10, faces.brand.x + faces.brand.W / 2 + 10, -1e3, 1e3]);
          faces.arrows.forEach((A) => F.blocks[A.side].push([A.x - ARROW.width / 2 - 3, A.x + ARROW.width / 2 + 3, -1e3, 1e3]));
        }
        const pitch = 4.4 * k, W = textWidth(text, k, pitch), zh = 2.5 * k + 0.6;
        for (const side of [1, -1]) {
          const x = F.near((F.a + F.b) / 2).find((q) => F.onSide(side, q - W / 2 - 1, q + W / 2 + 1, -zh, zh));
          if (x !== undefined) { out.placed = { section: sec.i, side, x, k, pitch, W }; return out; }
        }
      }
    }
    out.warnings.push(`There's no clear stretch on the boom's sides long enough for "${text}". Shorten it${faces && faces.brand ? ", or leave off Yagi Studio's name to make room" : ""}.`);
    return out;
  }

  /* Yagi Studio's bee (src/pod-bee.js, from bee.py: y up, facing left), its size at a height, or null if it isn't loaded. */
  function beeSize(h) {
    const B = YS.POD_BEE;
    if (!B) return null;
    const b = B.bounds, k = h / (b[3] - b[1]);
    return { h, w: (b[2] - b[0]) * k, k };
  }
  /* The bee drawn as the writing is, in (x, y) with the face at z = 0, centred on (cx, cy), standing out of it: its body RAISE,
     its wings less, so the two read apart, as the pod's raised bee's do. From a little inside the wall, so they fuse. */
  function beeRaised(K, S, cx, cy) {
    const B = YS.POD_BEE, b = B.bounds, mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
    const loops = (list) => list.map((lp) => { const out = []; for (let i = 0; i < lp.length; i += 2) out.push([cx + (lp[i] - mx) * S.k, cy + (lp[i + 1] - my) * S.k]); return out; });
    return [K.region(loops(B.body), -0.3, RAISE), K.region(loops(B.wings), -0.3, BRAND_BEE.wings)];
  }
  /*
   * Raised writing, drawn in (x, y) with y up and the face at z = 0, made printable on a standing wall: kept only where there's
   * as much of it below, toward the face, as it stands out, so every underside slopes at 45 degrees and needs no supports (as
   * the pod's raised bee does). Then moved out onto a side's face, w / 2 from the middle.
   */
  function raisedOn(K, parts, w) {
    // checked halfway out as well as at full height, so a bit of one stroke isn't kept for another stroke below it with a
    // gap between; and any speck that still doesn't stand on the wall is dropped (the pod's bee does the same)
    const straight = K.fuse(parts), relief = K.meet(K.meet(straight, K.shear(straight, 0, 1)), K.shear(straight, 0, 0.5));
    const kept = K.pieces(relief).filter((q) => q.boundingBox().min[2] < -0.25);
    return K.at(kept.length ? K.fuse(kept) : relief, [0, 0, w / 2]);
  }

  /* A side's raised writing, drawn in (x, y) about x = 0 with the face at z = 0, onto the -y side at x, or turned half round for +y. */
  const onSideRaised = (K, side, x, parts, w, h) => { const m = K.turn(raisedOn(K, parts, w), [90, 0, 0]); return K.at(side < 0 ? m : K.turn(m, [0, 0, 180]), [x, 0, 0]); };

  /*
   * What stands out of a piece: the up arrows, TOP, and Yagi Studio's bee and name, as planFaces placed them, all raised (the
   * owner, 2026-11-29: raised writing prints well on the standing sides, with 45 degree undersides, and holds no dirt), or null.
   * Writing on a side is drawn on the -y face, reading from outside it, and turned half round about z for the +y face.
   */
  function faceAdds(K, F, sizes) {
    const out = [], w = sizes.w;
    F.arrows.forEach((A) => {
      const { head, stroke } = ARROW, L = A.half;
      out.push(onSideRaised(K, A.side, A.x, [K.bar(0, -L, 0, L, -0.3, RAISE, stroke), K.bar(0, L, -head * 0.86, L - head, -0.3, RAISE, stroke), K.bar(0, L, head * 0.86, L - head, -0.3, RAISE, stroke)], w));
    });
    if (F.top) {
      // on the top, standing up from it: nothing hangs, so it's a plain extrusion; on a tapered piece, turned onto its sloped top
      const T = F.top, m = K.fuse(K.word("TOP", T.x - T.W / 2, T.y0, T.k, T.z - 0.3, T.z + RAISE, SIDE_TEXT.stroke, T.pitch));
      out.push(T.ang ? K.tilt(m, T.x, T.z, T.ang) : m);
    }
    if (F.brand) {
      const B = F.brand, parts = K.word(BRAND, B.W / 2 - B.tw, -2.5 * B.k, B.k, -0.3, RAISE, SIDE_TEXT.stroke, B.pitch);
      if (B.bee) parts.push(...beeRaised(K, B.bee, -B.W / 2 + B.bee.w / 2, 0));
      out.push(onSideRaised(K, B.side, B.x, parts, w));
    }
    return out.length ? K.fuse(out) : null;
  }

  /* The owner's text, raised as the name is: drawn on the -y face, and turned half round for the +y face. */
  function customAdd(K, C, sizes) {
    const P = C.placed;
    return onSideRaised(K, P.side, P.x, K.word(C.text, -P.W / 2, -2.5 * P.k, P.k, -0.3, RAISE, SIDE_TEXT.stroke, P.pitch), sizes.w);
  }

  /* The arrows, TOP and the name, as planFaces placed them. Writing on a side is drawn on the -y face, reading from outside it,
     and turned half round about z for the +y face, so that it reads from outside that one too. */
  /* ---------- mounts ----------
     Every socket prints standing, its opening up. The DuvYagi's handle adapter, printed flat with its socket's roof
     bridged, snapped along the layers at that roof when the boom was pushed in. Standing, the walls run the whole way
     round each layer, and printed that way it held. */
  /* The socket over the boom's tail, with an M3 through its walls. It stops behind the reflector, which stays in the boom. Its faces
     are parallel to the tail's, tilted with the taper, and the boom slides in along them. */
  function socketCuts(K, rods, sizes, front, wideY, noGroove) {
    const { w } = sizes, T = sizes.taper, y = w / 2 + PLAY;
    const at = (x, up) => T.zb(x) + (up ? T.Ht + PLAY : -PLAY);
    const cavity = K.acrossY([[REAR, at(REAR, 0)], [front + 1, at(front + 1, 0)], [front + 1, at(front + 1, 1)], [REAR, at(REAR, 1)]], -y, y);
    const out = [cavity, K.cyl(REAR + 7, 0, -60, M3, 120)];
    // a slot for the coax only where it lies in the old open groove along the boom's side: elsewhere it leaves the boom ahead of the
    // mount, and a cut there weakens the side walls, which hold the socket shut when the boom is pulled down (the owner, 2026-12-23)
    if (!noGroove && !sizes.tunnel) out.push(K.box(REAR, front + 1, w / 2 - 1, wideY + 1, -GROOVE / 2, GROOVE / 2));
    return out;
  }

  /* A length of arm or socket, rounded along its length unless these are the plain solids. */
  const pipe = (K, soft, x0, x1, y, z, rim) => (soft ? K.rbox(x0, x1, -y, y, -z, z, SOFT.edge, rim) : K.box(x0, x1, -y, y, -z, z));

  /* The outline of the bulge for the pin's nut, as [radius, height off the wall]: a flat top, a rounded shoulder, a 45 degree
     side, and a foot blending into the wall. So it prints standing with no supports. */
  function nutBulge() {
    const { height: H, top, shoulder: s, foot: c } = PIN_NUT, side = top + s * Math.SQRT2 + H - s, far = side + c * Math.tan(Math.PI / 8);
    const out = [[0, -0.01], [far, -0.01]];
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 - (i / 6) * Math.PI / 4; out.push([far + c * Math.cos(a), c + c * Math.sin(a)]); }
    for (let i = 0; i <= 6; i++) { const a = Math.PI / 4 + (i / 6) * Math.PI / 4; out.push([top + s * Math.cos(a), H - s + s * Math.sin(a)]); }
    out.push([0, H]);
    return out;
  }

  /* The socket with its holes, and a bulge on its underside with a recess that holds the pin's nut. The bulge adds to the wall
     and takes nothing from it, because the socket is where a flat print snapped. The recess is open outward, so a nut of any
     thickness goes in, and its point is up as printed, so its roof needs no bridge. */
  function socketWithNut(K, solid, rods, sizes, front, wideY, face, soft) {
    if (!soft) return K.cut(solid, socketCuts(K, rods, sizes, front, wideY));
    const px = REAR + 7, bulge = K.at(K.turn(K.revolve(nutBulge()), [180, 0, 0]), [px, 0, -face]);
    return K.cut(K.fuse([solid, bulge]), [...socketCuts(K, rods, sizes, front, wideY), K.hex(px, 0, PIN_NUT.flats, -face - PIN_NUT.height - 1, -face)]);
  }

  /* Round the boom's axis when the rods lie flat, so that a mount's mast or grip stays upright: the coax's side down, so that rain
     can't run in where the coax comes out (2026-12-23; it was turned the other way). */
  const rollFor = (polar) => (polar === "horizontal" ? [-90, 0, 0] : null);
  const rolled = (K, m, roll) => (roll ? K.turn(m, roll) : m);

  /* The owner's v3 clamp (designed in Fusion from the mock-up, printed and tested on the DuvYagi, 2026-11-10). The socket runs straight
     into a block, with rounded corners where they meet. The block has a V with a round seat for the pole, two strap slots that curve
     round the pole and run out along the V's faces to the block's back corners, with extra exits into the V for a small pole, and an
     M3 along the boom's middle from the seat into the tail's back nut. A keel under the block, a 90-degree V across its width, is what
     it prints on: lying on the keel's back face, the socket points up and back at 45 degrees, and the slots' roofs, the block's back
     and the socket's underside all slope at 45, so it needs no supports at all (the owner's v5, 2026-11-11). Its layers then run
     across the socket and the block's arms, where a fall or a twist would break it. Pinned by short screws into the tail's nuts, or a
     long one straight through. */
  const clampAt = () => { const bx0 = REAR - WALL - CRADLE.len, apex = bx0 + CRADLE.apexIn; return { bx0, apex, px: apex - CRADLE.seat / Math.sin(CRADLE.half * Math.PI / 180) }; };

  function mastMount(K, rods, sizes, roll, soft) {
    const front = MOUTH, sx0 = REAR - WALL, W2 = sizes.w + 2 * WALL + 2 * PLAY, H2 = sizes.sockH + 2 * WALL + 2 * PLAY;
    const { bx0, px, apex } = clampAt(), VW = CRADLE.w, VH = Math.max(CRADLE.h, (roll ? W2 : H2) + 10), ry = (roll ? H2 : W2) / 2, rz = (roll ? W2 : H2) / 2;
    let sock = K.box(sx0 - 0.01, front, -W2 / 2, W2 / 2, -H2 / 2, H2 / 2);
    sock = K.cut(sock, socketCuts(K, rods, sizes, front, W2 / 2, true));
    sock = rolled(K, sock, roll);
    const block = K.box(bx0, sx0, -VW / 2, VW / 2, -VH / 2, VH / 2);
    // the keel: 45-degree faces down to a rounded point, its back face just under the block's back edge
    const ax = bx0 + KEEL.in, az = -VH / 2 - KEEL.below, kr = KEEL.r, kc = az + kr * Math.SQRT2;
    const keel = K.acrossY([[bx0, -VH / 2 + 0.5], [bx0, az + (ax - bx0)],
      ...steps(-135, -45, 8).map((d) => [ax + kr * Math.cos(d * Math.PI / 180), kc + kr * Math.sin(d * Math.PI / 180)]),
      [sx0, az + (sx0 - ax)], [sx0, -VH / 2 + 0.5]], -VW / 2, VW / 2);
    // rounded where the socket meets the block, on all four sides
    const F = FILLET, fil = [];
    [-1, 1].forEach((sg) => {
      fil.push(K.cut(K.box(sx0 - 0.01, sx0 + F, sg > 0 ? ry - 0.01 : -ry - F, sg > 0 ? ry + F : -ry + 0.01, -rz, rz), [K.cyl(sx0 + F, sg * (ry + F), -rz - 1, 2 * F, 2 * rz + 2)]));
      fil.push(K.cut(K.box(sx0 - 0.01, sx0 + F, -ry, ry, sg > 0 ? rz - 0.01 : -rz - F, sg > 0 ? rz + F : -rz + 0.01), [K.cylY(sx0 + F, -ry - 1, sg * (rz + F), 2 * F, 2 * ry + 2)]));
    });
    // and the four corners where those rounds meet, each a quarter of the round's profile turned about the socket's corner
    const prof = [[0, 0], [F, 0], ...Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 - i / 8 * Math.PI / 2; return [F + F * Math.cos(a), F + F * Math.sin(a)]; })];
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => {
      const ring = K.at(K.turn(K.revolve(prof), [0, 90, 0]), [sx0 - 0.01, a * ry, b * rz]);
      fil.push(K.meet(ring, K.box(sx0 - 0.02, sx0 + F, a > 0 ? ry - 0.01 : -ry - F, a > 0 ? ry + F : -ry + 0.01, b > 0 ? rz - 0.01 : -rz - F, b > 0 ? rz + F : -rz + 0.01)));
    });
    let s = K.fuse([sock, block, keel, ...fil]);
    if (!roll) s = K.cut(s, socketCuts(K, rods, sizes, front, W2 / 2, true));      // the fillets mustn't close the socket's end
    const cuts = [];
    // the V, its point rounded into a seat
    const t = Math.tan(CRADLE.half * Math.PI / 180), back = bx0 - 1, wide = (apex - back) * t, seat = [], vz = VH / 2 + KEEL.below + 2;
    for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * Math.PI; seat.push([px + CRADLE.seat * Math.cos(a), CRADLE.seat * Math.sin(a)]); }
    cuts.push(K.hull([...seat, [back, -wide], [back, wide]].flatMap(([x, y]) => [[x, y, -vz], [x, y, vz]])));
    // the strap slots: an arc round the pole, legs out along the V's faces, and exits into the V
    const cx = px + STRAP.ahead, ang = 90 - CRADLE.half, c = Math.cos(CRADLE.half * Math.PI / 180), sn = Math.sin(CRADLE.half * Math.PI / 180);
    [-1, 1].forEach((zs) => {
      const z0 = zs * STRAP.z - STRAP.w / 2, z1 = z0 + STRAP.w, arcPts = steps(-ang, ang, 24).map((d) => [cx + STRAP.r * Math.cos(d * Math.PI / 180), STRAP.r * Math.sin(d * Math.PI / 180)]);
      for (let i = 0; i + 1 < arcPts.length; i++) cuts.push(K.bar(arcPts[i][0], arcPts[i][1], arcPts[i + 1][0], arcPts[i + 1][1], z0, z1, STRAP.t));
      [-1, 1].forEach((sy) => {
        const p = arcPts[sy > 0 ? arcPts.length - 1 : 0], L = (VW / 2 + 2 - Math.abs(p[1])) / sn;
        cuts.push(K.bar(p[0], p[1], p[0] - c * L, p[1] + sy * sn * L, z0, z1, STRAP.t));
        const ym = (STRAP.exit[0] + STRAP.exit[1]) / 2, xl = p[0] - c * (ym - Math.abs(p[1])) / sn;
        cuts.push(K.box(back, xl, sy > 0 ? STRAP.exit[0] : -STRAP.exit[1], sy > 0 ? STRAP.exit[1] : -STRAP.exit[0], z0, z1));
      });
    });
    // the M3 from the seat into the tail's back nut, its head in a recess opening into the seat
    const zc = sizes.taper.zb(REAR + 7) + sizes.taper.Ht / 2;
    const [by, bz] = roll ? [zc, 0] : [0, zc];      // turned with the socket, where the rods lie flat: it missed the tail's hole by up to 15 mm
    cuts.push(K.cylX(px, by, bz, M3, REAR + 2 - px), K.cylX(px, by, bz, 7.15, sx0 - 14 - px));
    // the block's two front corners rounded, top to keel
    const R = CORNER_R;
    [-1, 1].forEach((sg) => cuts.push(K.cut(K.box(sx0 - R, sx0 + 1, sg > 0 ? VW / 2 - R : -VW / 2 - 1, sg > 0 ? VW / 2 + 1 : -VW / 2 + R, -vz, vz),
      [K.cyl(sx0 - R, sg * (VW / 2 - R), -vz - 1, 2 * R, 2 * vz + 2)])));
    return K.cut(s, cuts);
  }

  /* The owner's own clamp, v5 (src/mast-clamp.js), wherever a boom's tail fits it: the standard tail, rods vertical, on the
     standard boom's width. Everything outside is the owner's, every fillet; only the socket is made here, for each boom. The
     owner's socket is a level box a little taller than the tail, which holds the tail's slope by its diagonal corners and tips
     the boom by what's left over, and the slope is each design's own (1.9 to 3.2 degrees). So the box is filled, and a socket
     cut that follows this boom's tail, with PLAY round it as the owner's has, its inside edges rounded SOCKET_IN as the owner's
     back corners are, and its back wall 0.2 mm deeper, so the tail seats past those rounds: the boom sits level, right way up
     (the owner, 2026-11-12). Returns null where it doesn't fit. */
  function clampFit(sizes, roll, want) {
    const C = YS.MAST_CLAMP, T = sizes.taper;
    if (!C || want === false || roll || sizes.w !== BOOM_W || (!T.m && !T.dipole && !T.level) || Math.abs(T.Ht - TAIL_H) > 0.06) return null;
    // the owner's part, moved without turning: its mouth on the boom's, its box centred on the tail halfway down the socket
    const mid = (REAR + MOUTH) / 2, at = [MOUTH - C.mouth, 0, T.zb(mid) + T.Ht / 2 - (C.floor + C.height / 2)];
    // where its two screws cross, on the boom: the tail's own holes and nuts move to meet them, but don't turn, as both are square
    return { C, at, turn: 0, tip: 0, screws: [C.hx + at[0], C.bz + at[2]] };
  }
  function ownersClamp(K, sizes, roll, want, rods) {
    const f = clampFit(sizes, roll, want);
    if (!f) return null;
    const C = f.C, T = sizes.taper, raw = K.at(K.fromData(C.positions, C.triangles, C.bits), f.at);
    // fill the owner's box, a hair into its walls, up to its mouth
    const x0 = C.back + f.at[0], z0 = C.floor + f.at[2], hy = C.inside / 2;
    const filled = K.fuse([raw, K.box(x0 - 0.01, MOUTH, -hy - 0.01, hy + 0.01, z0 - 0.01, z0 + C.height + 0.01)]);
    // and cut this tail's socket: its eight corners, each a small ball, hulled, so every inside edge is rounded
    const r = SOCKET_IN, y = sizes.w / 2 + PLAY - r, xa = REAR - 0.2 + r, xb = MOUTH + 1 + r, ball = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) {
      const th = Math.PI * (i + 0.5) / 6, ph = 2 * Math.PI * j / 12;
      ball.push([r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)]);
    }
    ball.push([0, 0, r], [0, 0, -r]);
    const corners = [];
    for (const x of [xa, xb]) for (const sy of [-1, 1]) for (const up of [0, 1]) corners.push([x, sy * y, T.zb(x) + (up ? T.Ht + PLAY - r : -PLAY + r)]);
    const cavity = K.hull(corners.flatMap(([cx, cy, cz]) => ball.map(([a, b, c]) => [cx + a, cy + b, cz + c])));
    const fitted = K.cut(filled, [cavity, K.cyl(REAR + 7, 0, -60, M3, 120)]);
    // printed in the owner's frame: the same part, moved back, so its keel and its 45 degree lie are as the owner set them
    return { raw: K.at(fitted, [-f.at[0], 0, -f.at[2]]), fitted, tip: 0 };
  }

  /* A socket, an arm behind the reflector, and a block for the hand or the tripod, all made with the rods upright. */
  function handGrip(K, rods, sizes, roll, soft) {
    const front = MOUTH, sx0 = REAR - WALL, half = GRIP.width / 2;
    const gx1 = -GRIP.back, gx0 = gx1 - GRIP.depth;
    // the head is square, as wide as the grip, so that the part lies flat on the bed whichever way the rods go
    const half2 = Math.max(half, sizes.sockH / 2 + PLAY + WALL);
    const sock = pipe(K, soft, sx0, front, half2, half2, SOFT.rim);
    let head = socketWithNut(K, sock, rods, sizes, front, half2, half2, soft);
    head = rolled(K, head, roll);
    const top = half2, bottom = -top, c = GRIP.chamfer;
    const arm = pipe(K, soft, gx1 - 0.01, sx0 + 0.01, half2, top, 0);
    // rounded on the side that prints up, and chamfered on the bed's side, where a round would hang in the air
    const round = (cy, a0) => Array.from({ length: 7 }, (_, i) => { const a = a0 + i / 6 * Math.PI / 2; return [gx1 - c + c * Math.cos(a), cy + c * Math.sin(a)]; });
    const grip = K.prism([[gx0 + c, -half2], [gx1 - c, -half2], ...round(-half2 + c, -Math.PI / 2), ...round(half2 - c, 0), [gx0 + c, half2], [gx0, half2 - c], [gx0, -half2 + c]], bottom - GRIP.length, top);
    // the grip at full width under the arm and the brace, whose edges would otherwise hang over its rounded corners
    const under = K.box(gx1 - c, gx1, -half2, half2, bottom - 22, top);
    const lanyard = K.cylY(gx0 + GRIP.depth / 2, -half2 - 1, bottom - GRIP.length + 10, 6, 2 * half2 + 2);
    // a brace in the corner under the arm, where a dropped or leaned-on antenna bends it across the layers
    const brace = K.turn(K.prism([[gx1 - 0.01, 0], [gx1 + 22, 0], [gx1 - 0.01, 22]], -half2, half2), [-90, 0, 0]);
    return K.cut(K.fuse([head, arm, grip, under, K.at(brace, [0, 0, bottom + 0.01])]), [lanyard]);
  }

  function tripodMount(K, rods, sizes, roll, soft) {
    const front = MOUTH, sx0 = REAR - WALL, W2 = sizes.w + 2 * WALL + 2 * PLAY, H2 = sizes.sockH + 2 * WALL + 2 * PLAY;
    const T = TRIPOD, half = T.size / 2, cx = -(T.back + half + 18);
    const yh = roll ? H2 / 2 : W2 / 2, zh = roll ? W2 / 2 : H2 / 2;
    let head = pipe(K, soft, sx0, front, W2 / 2, H2 / 2, SOFT.rim);
    head = socketWithNut(K, head, rods, sizes, front, W2 / 2, H2 / 2, soft);
    head = rolled(K, head, roll);
    const arm = pipe(K, soft, cx + half - SOFT.blockRim - 0.5, sx0 + 0.01, yh, zh, 0);      // down into the block, past its rounded edge
    const bw = Math.max(half, yh);                                                          // at least as wide as the arm, which mustn't hang over it
    const block = K.rbox(cx - half, cx + half, -bw, bw, -zh, zh, SOFT.block, SOFT.blockRim);
    let s = K.fuse([head, arm, block]);
    // a 1/4-20 tripod screw comes up from below into a nut sitting on the shelf
    s = K.cut(s, [K.cyl(cx, 0, -zh - 1, T.bolt, T.shelf + 2), K.hex(cx, 0, T.flats, -zh + T.shelf, zh + 1)]);
    return s;
  }

  /* The arm is the tripod mount's, with bolt holes where the nut would go. The two pieces are bolted because the socket
     wants to print pointing up and the thread wants to print tilted, and they're at right angles in use. */
  function poleArm(K, rods, sizes, roll, soft) {
    const front = MOUTH, sx0 = REAR - WALL, W2 = sizes.w + 2 * WALL + 2 * PLAY, H2 = sizes.sockH + 2 * WALL + 2 * PLAY;
    const T = TRIPOD, half = T.size / 2, cx = poleBehind();
    const yh = roll ? H2 / 2 : W2 / 2, zh = roll ? W2 / 2 : H2 / 2;
    let head = pipe(K, soft, sx0, front, W2 / 2, H2 / 2, SOFT.rim);
    head = socketWithNut(K, head, rods, sizes, front, W2 / 2, H2 / 2, soft);
    head = rolled(K, head, roll);
    const bw = Math.max(half, yh);      // at least as wide as the arm, which mustn't hang over it
    const s = K.fuse([head, pipe(K, soft, cx + half - SOFT.blockRim - 0.5, sx0 + 0.01, yh, zh, 0), K.rbox(cx - half, cx + half, -bw, bw, -zh, zh, SOFT.block, SOFT.blockRim)]);
    return K.cut(s, poleBolts(K, cx, -zh - 1, 2 * zh + 2));
  }

  /* The owner's own thread, unchanged, on a plate that bolts under the arm. Printed tilted, thread end up, on supports,
     as the proven one was: standing straight, a pole's sideways load would pull the boss's layers apart at its root. */
  function poleSocket(K) {
    const half = TRIPOD.size / 2, P = YS.POLE_SOCKET;
    const raw = K.fromData(P.positions, P.triangles), z0 = raw.boundingBox().min[2];
    const boss = K.at(raw, [0, 0, POLE.plate - 1 - z0]);    // its solid end a millimeter into the plate
    const plate = K.cut(K.turn(K.rbox(0, POLE.plate, -half, half, -half, half, SOFT.block, SOFT.rim), [0, -90, 0]), poleBolts(K, 0, -1, POLE.plate + 2));
    // a fillet where the boss meets the plate, which a sideways load bends most, and a rounded lip on the open end
    const r0 = P.radius, c = 3, top = POLE.plate - 1 + P.height, arc = (cx, cy, r, a0, a1) => Array.from({ length: 9 }, (_, i) => { const a = a0 + (a1 - a0) * i / 8; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    const collar = K.revolve([[r0 - 1.5, POLE.plate - 0.01], [r0 + c, POLE.plate - 0.01], ...arc(r0 + c, POLE.plate + c, c, -Math.PI / 2, -Math.PI), [r0 - 1.5, POLE.plate + c]]);
    const lip = K.revolve([[r0, top - 1], [r0 + 1, top - 1], [r0 + 1, top + 1], [r0 - 1, top + 1], ...arc(r0 - 1, top - 1, 1, Math.PI / 2, 0)]);
    return K.cut(K.fuse([plate, boss, collar]), [lip]);
  }

  const poleBolts = (K, cx, z0, h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => K.cyl(cx + a * POLE.bolts, b * POLE.bolts, z0, M3, h));
  /* Where the pole's axis ends up behind the reflector, as x. */
  const poleBehind = () => -(TRIPOD.back + TRIPOD.size / 2 + 18);
  /* Where the pole's socket bolts on, turned over, under its arm's block: for the whole antenna's picture (maker.js). */
  const poleSocketAt = (plan, flat) => [poleBehind(), 0, -((flat ? plan.sizes.w : plan.sizes.sockH) / 2 + WALL + PLAY)];

  /* ---------- the solder window's cap ---------- */
  /* A rectangle's outline with its corners rounded to r, in a plane's two coordinates. */
  function roundRect(x0, x1, y0, y1, r) {
    const pts = [], q = (cx, cy, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 + (i / 6) * Math.PI / 2; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
    q(x1 - r, y0 + r, -Math.PI / 2); q(x1 - r, y1 - r, 0); q(x0 + r, y1 - r, Math.PI / 2); q(x0 + r, y0 + r, Math.PI);
    return pts;
  }

  /**
   * The cap over the driven element's solder window, cad/window_cap.py's, in the boom's frame: a lid lying on the coax's face
   * (y = a.face), its outer edges chamfered at 45 degrees to shed water, and a plug CAP.plugIn into the window, CAP.play smaller
   * all round for the silicone. a: the window along the boom (x0 to x1) and along the rods (win, centred); lid: the lid's reach
   * along the boom, where it can't run CAP.over past both ends (a two-beam hub's stub); notches: room at each end of the plug
   * for the coax's open groove, so it fits either way round; away: solids the plug keeps clear of.
   */
  function windowCap(K, a) {
    const C = CAP, f = a.face, c = C.chamfer, lz = a.win / 2 + C.over;
    const [lx0, lx1] = a.lid || [a.x0 - C.over, a.x1 + C.over];
    const ring = (x0, x1, z, y) => [[x0, y, -z], [x1, y, -z], [x1, y, z], [x0, y, z]];
    const lid = K.hull([...ring(lx0, lx1, lz, f), ...ring(lx0, lx1, lz, f + C.lid - c), ...ring(lx0 + c, lx1 - c, lz - c, f + C.lid)]);
    const px0 = a.x0 + C.play, px1 = a.x1 - C.play, pz = a.win / 2 - C.play;
    let plug = K.acrossY(roundRect(px0, px1, -pz, pz, C.plugR), f - C.plugIn, f + 0.01);
    const away = (a.away || []).slice();
    if (a.notches) [-1, 1].forEach((k) => away.push(k < 0 ? K.box(px0 - 1, px0 + C.notch[0], f - C.plugIn - 1, f, -C.notch[1] / 2, C.notch[1] / 2) : K.box(px1 - C.notch[0], px1 + 1, f - C.plugIn - 1, f, -C.notch[1] / 2, C.notch[1] / 2)));
    plug = K.cut(plug, away);
    return K.fuse([lid, plug]);
  }
  const CAP_PRINT = "Lid down, plug up, as the file has it, no supports. Solder and sweep first; then press it into the window on a bead of neutral cure silicone (not the vinegar-smelling kind, which attacks brass), wipe off what squeezes out, and sweep again once it has cured.";

  /* ---------- the coupon ---------- */
  /** A row of holes for each rod size, to find the fit on this printer, and the boom's M3 hole and nut trap. */
  function coupon(K, rods, screws) {
    const sizes = [];
    rods.forEach((r) => { if (!sizes.find((s) => Math.abs(s.d - r.d) < 0.001)) sizes.push({ d: r.d, material: r.material }); });
    const OFFSETS = [-0.1, -0.05, 0, 0.05, 0.1], n = sizes.length, two = n === 2, big = Math.max(...sizes.map((q) => q.d));
    // 10 mm from hole to hole, and further apart for thick rods, which left half a millimeter between them, or nothing
    const px = Math.max(10, big + 4), py = Math.max(12, big + 4), y0 = Math.max(7, big / 2 + 2), more = 5 * (px - 10);
    const length = (two ? 64 : 74) + more, width = 2 * y0 + py * (n - 1), height = 12;
    let s = K.box(0, length, 0, width, 0, height);
    const cuts = [];
    sizes.forEach((rod, row) => {
      const y = y0 + py * row;
      const name = { aluminium: "AL", brass: "BR", copper: "CU" }[rod.material] || "AL";
      OFFSETS.forEach((off, i) => {
        const x = 17 + (px - 10) / 2 + px * i;
        cuts.push(K.cyl(x, y, -1, rod.d + off, height + 2));
        if (row !== 0 && row !== n - 1) return;       // the notches count along the edge a row is next to
        const edge = row === 0 ? [-1, 1] : [width - 1, width + 1];
        for (let k = 0; k <= i; k++) cuts.push(K.box(x - 3.5 + 1.3 * k, x - 3.5 + 1.3 * k + 0.6, edge[0], edge[1], 9, 13));
      });
      name.split("").forEach((ch, j) => {
        (LETTERS[ch] || []).forEach((b) => cuts.push(K.bar(1.5 + 5 * j + b[0], y - 2.5 + b[1], 1.5 + 5 * j + b[2], y - 2.5 + b[3], height - 0.6, height + 1, 0.8)));
      });
    });
    const mx = two ? 7 : 69 + more, my = two ? width / 2 : width / 2;
    cuts.push(K.cyl(mx, my, -1, M3_BOOM, height + 2), K.hex(mx, my, NUT_FLATS, -1, NUT_DEPTH));
    if (screws) {
      // the boom's screw holes, each from a face into a rod's hole as deep as the boom's, marked 1, 2 and 3 notches for the sizes
      const r = rods.find((q) => !q.driven) || rods[0], step = Math.max(10, r.hole + 4), deep = Math.max(BOOM_W / 2, r.hole / 2 + 5);
      s = K.fuse([s, K.box(-3 * step, 0, 0, Math.max(width, deep + r.hole / 2 + 2), 0, height)]);
      const back = Math.max(width, deep + r.hole / 2 + 2);
      SCREW.pilots.forEach((d, i) => {
        const x = -2.5 * step + step * i, rod = { x, hole: r.hole };
        cuts.push(K.cyl(x, deep, -1, r.hole, height + 2));
        cuts.push(...screwHole(K, rod, 0, deep, d).map((c) => K.at(c, [0, deep, height / 2])));
        for (let k = 0; k <= i; k++) cuts.push(K.box(x - 3.5 + 1.3 * k, x - 3.5 + 1.3 * k + 0.6, back - 1, back + 1, 9, 13));
      });
    }
    s = K.cut(s, cuts);
    return s;
  }

  /* ---------- what the page calls ---------- */
  /* M3 lengths as they're sold, and the first that reaches: through this much, its nut included. */
  const M3_SOLD = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100];
  const m3For = (through) => M3_SOLD.find((n) => n >= through - 0.05) || Math.ceil(through / 10) * 10;
  const NUT_T = 2.4;
  /**
   * What to buy for a mount, its bolts as long as this boom needs (they were fixed numbers from when the tail was 20 mm tall, and
   * the pin for three of the mounts was 20 mm too short: found 2026-12-27). clamp: whether it's the owner's own.
   */
  function hardwareFor(mount, plan, owners, flat) {
    const { sizes } = plan, T = sizes.taper, H2 = sizes.sockH + 2 * WALL + 2 * PLAY, W2 = sizes.w + 2 * WALL + 2 * PLAY;
    const pin = m3For((mount === "grip" ? Math.max(GRIP.width, H2) : H2) + NUT_T), pinned = `1 M3 x ${pin} bolt and nut, to pin the boom. The nut sits in the recess in the bulge under the socket`;
    if (mount === "pole") return [`4 M3 x ${m3For((flat ? W2 : H2) + POLE.plate + NUT_T)} bolts with nuts, joining the socket's plate to the arm (or M3 threaded rod, cut to length)`, pinned];
    if (mount === "grip") return [pinned, "Optional: a lanyard through the hole at the bottom"];
    if (mount === "tripod") return [pinned, "1 1/4-20 UNC nut, 7/16 in (11.1 mm) across flats, dropped into the top"];
    if (mount !== "mast") return [];
    const px = REAR + 7, bot = T.zb(px), top = bot + T.Ht, deep = NUT_SLOT.in + NUT_T + NUT_SLOT.thick;
    const up = owners ? 16 : m3For(H2 / 2 - top + deep), down = owners ? 16 : m3For(bot + deep + H2 / 2), through = owners ? 50 : m3For(H2 + NUT_T);
    return ["2 worm-drive hose clamps, bands up to 15 mm (1/2 in is 12.7 mm)",
      `${up === down ? `2 M3 x ${up} screws, one from the top and one from the bottom,` : `1 M3 x ${up} screw from the top and 1 M3 x ${down} from the bottom,`} into the nuts in the boom's tail. Or 1 M3 x ${through} straight through, with a nut`]
      .concat(MOUNTS.mast.hardware.slice(2));
  }

  const MOUNTS = {
    none: { name: "No mount" },
    mast: { name: "Mast or pole clamp", tested: true, hardware: ["2 worm-drive hose clamps, bands up to 15 mm (1/2 in is 12.7 mm)", "2 M3 x 16 screws, one from the top and one from the bottom, into the nuts in the boom's tail. Or 1 M3 x 50 straight through, with a nut", "1 M3 x 30 socket-head screw, from the pole's seat into the nut in the tail's end. Its head sits in the recess in the seat", "3 M3 nuts of the kind chosen for the tail, pushed into its slots from the screws' side"],
      print: "Print it as the file has it: lying on the back face of the keel under the block, with the socket pointing up at 45 degrees. Every face that hangs over the bed then slopes at 45 degrees, the strap slots' roofs too, so it needs no supports at all. The layers run across the socket and the block's arms, so they're strongest where a fall or a twist would break it. ASA, 5 walls, 40-50% gyroid infill, and a brim: it stands on a narrow face, and its weight sits close to that face's edge. Check a strap slides through every slot before it goes outside." },
    pole: { name: "Painter pole", print: "Two pieces, each printed its best way. The arm stands on its block, socket up, and the pole socket lies tilted as the file has it, thread end up, the angle of the socket that's proven on a pole. Give it tree supports from the bed, and clear any from the thread." },
    grip: { name: "Hand grip", print: "Stand it as the file has it, with the grip lying on the bed and the socket pointing up, and no supports." },
    tripod: { name: "Camera tripod", print: "Stand it on the block, socket up, as the file has it, with no supports." },
    pod: { name: "Node pod (a sealed housing for the node)", print: "Each part as its file has it; see the node pod's notes." },
  };

  /**
   * Plans the parts without making any: the sections, the gauge's marks and any warnings, for the page to show as you type.
   * opts: { bed, fit, scale, allowance, gauge, notches, label, brand, lengths, customText, mount, screws, pilot }
   */
  function planParts(design, opts) {
    // the rods stand further from the mount only where that lets the coax out past the reflector (rodRoom). Where the longer boom
    // can't be split for the bed, or puts the driven element on a later piece, they stand where they did, and the coax goes out below
    let far = null, why = null;
    try { far = planAt(design, opts, true); } catch (e) { why = e; }
    if (far && (!far.sizes.room || (far.sizes.tunnel && far.sizes.tunnel.level))) return far;
    const near = planAt(design, opts, false), t = near.sizes.tunnel;
    if (t && near.rods[0] && !near.rods[0].driven && t.x1 - near.rods[0].x < 100) near.warnings.push(`${why ? "On this bed the boom can't be made the 10 mm longer that takes the coax past the reflector inside it" : "The coax can't be taken past the reflector inside this boom"}, so it comes out underneath, ahead of the reflector. Tape it back tight against the boom's underside: left hanging or loose there, it changes the SWR.${why ? " A bigger bed, or allowing long pieces corner to corner, avoids it." : ""}`);
    return near;
  }
  function planAt(design, opts, far) {
    if (YS.dipole && YS.dipole.isSleeve(design)) {
      const o = Object.assign({ bed: 256, scale: 1, mount: design.mount === "pod" ? "pod" : "mast" }, opts);
      return { o, sleeve: true, rods: [], sizes: { w: BOOM_W, h: TAIL_H }, sections: [], taper: { Ht: TAIL_H, m: 0, zb: () => -TAIL_H / 2 }, warnings: [], boom: 0, bed: YS.bedOf(o.bed), cornerPieces: null, onePiece: 0 };
    }
    const o = Object.assign({ bed: 256, fit: FIT, scale: 1, allowance: 0, gauge: true, notches: true, label: true, brand: true, lengths: true, customText: "", mount: "mast", screws: false, pilot: SCREW.pilot, nut: "hex" }, opts);
    const rods = rodsOf(design, o.fit), sizes = boomSizes(rods), warnings = [];
    // room between the mount and the rearmost rod for the coax to come out
    const room = far && !armOf(design) ? rodRoom(rods, sizes) : 0;
    rods.forEach((r) => { r.x += room; });
    sizes.room = room;
    // a hairpin's window runs back along the boom from the driven element: not into the hole of the rod behind it
    rods.forEach((r, i) => {
      if (!i || !r.driven) return;
      const was = rods[i - 1], most = r.x - was.x - was.hole / 2 - WINDOW_CLEAR;
      if (r.winBack <= most || !design.hairpin) return;      // (without one the window is short, and rods too close for it are refused below)
      warnings.push(`The hairpin is ${fmt1(design.hairpin.length)} mm long, and the solder window stops ${fmt1(r.winBack - most)} mm short of taking all of it, to keep clear of ${was.name === "Reflector" ? "the reflector" : was.name}. Bend its far end up out of the window, or use a coil or a shorter hairpin.`);
      r.winBack = Math.max(WINDOW[0] / 2, most);
    });
    sizes.front = design.front != null ? design.front : Math.max(FRONT, design.frontRoom || 0);      // design.front: exactly this far past the last rod (a two-beam hub ending where its stubs meet)
    sizes.capTop = !!design.capTop;      // a two-beam hub's top stops rising at the tail's height (planTaper)      // a two-beam hub ending at its driven element runs on past it, for its taper
    sizes.levelTop = !design.capTop;      // a Yagi's boom levels off at the tail's height too, but keeps its gauge on top where it can (planGauge)
    o.keepOut = keepOut(design, rods);
    // a vertical dipole's arm has no rods ahead of its one to taper over, so it's a level bar as tall as every tail (TAIL_H):
    // each half of the rod passes through more plastic than a Yagi's driven element, and the owner's tested clamp takes it
    if (YS.dipole && YS.dipole.isDipole(design)) { sizes.h = Math.max(sizes.h, Math.ceil(TAIL_H * 10) / 10); sizes.dipole = true; }
    // a two-beam hub with nothing ahead of its driven element is the same: a level bar as tall as the tail, ending where its
    // stubs meet, so it needs nothing in front of the driven element to taper over (the owner, 2026-11-30)
    else if (design.levelHub) { sizes.h = Math.max(sizes.h, Math.ceil(TAIL_H * 10) / 10); sizes.level = true; }
    if (rods.length < 2 && !(YS.dipole && YS.dipole.isDipole(design))) throw new Error("A boom needs at least two rods.");
    rods.forEach((r, i) => {
      if (i && r.x - rods[i - 1].x < r.hole / 2 + rods[i - 1].hole / 2 + 4) throw new Error(`${r.name} is too close to ${rods[i - 1].name} for the boom to hold them both.`);
    });
    const bed = YS.bedOf(o.bed);
    if (sizes.h > bed.z) throw new Error(`The boom stands ${sizes.h} mm tall as it prints, and your printer's height is ${bed.z} mm.`);
    // the taper depends on where the first joint goes, and the first piece's lean on the bed on the taper, so plan again with room for it
    const layout = (b, cleanFirst) => {
      let sections = planSections(rods, b, o.scale, sizes, 0, cleanFirst, o.wide), taper = planTaper(rods, sections, sizes), less = 0;
      // a two-beam hub: its arms' stubs cover the sides where they'd go in, so it makes its own, through a stub's corner; drivenRoom
      // keeps whether there's height for them
      const noDE = () => { if (design.noDrivenScrews && !("drivenRoom" in taper)) { taper.drivenRoom = !!taper.drivenScrews; taper.drivenScrews = false; } };
      noDE();
      for (let i = 0; i < 4; i++) {
        const over = leanLength(taper, sections[0], sizes.h) - (sections[0].x1 - sections[0].x0);
        if (over <= less + 1e-6) break;      // a boom in one piece leans too
        less = over + 0.2;
        sections = planSections(rods, b, o.scale, sizes, less, cleanFirst, o.wide);
        taper = planTaper(rods, sections, sizes);
        noDE();
      }
      return { sections, taper };
    };
    // A joint with no rod in its tongue is kept unless letting a rod through it (the owner's choice, 2026-11-06) saves a piece,
    // or, with as many pieces, keeps more of the gauge's marks.
    const lengthsFor = (sections, taper) => (o.lengths ? planRodLabels(design, sections, rods, sizes, taper, o.screws, o.allowance) : null);
    const marksOf = (L) => { const g = o.gauge ? planGauge(design, rods, L.sections[0], sizes, o.allowance, L.taper, o.screws, lengthsFor(L.sections, L.taper)) : null; return g && g.fits ? g.marks.length : 0; };
    const choose = (b) => {
      let clean = null, open = null;
      try { clean = layout(b, true); } catch (e) { open = layout(b, false); return open; }
      try { open = layout(b, false); } catch (e) { return clean; }
      const better = open.sections.length < clean.sections.length || (open.sections.length === clean.sections.length && marksOf(open) > marksOf(clean));
      return better ? open : clean;
    };
    const { sections, taper } = choose(bed);
    sizes.taper = taper; sizes.sockH = 2 * taper.half;
    // the coax's tunnel, on the piece holding the driven element: past the reflector and out of the boom's side ahead of the mount, or out of the bottom face
    const dTun = rods.find((r) => r.driven), sTun = dTun && sections.find((s) => dTun.x >= s.x0 && dTun.x <= (s.next ? s.next.t - JOINT.flare[0] : s.x1));
    sizes.tunnel = sTun && !design.noTunnel ? levelTunnel(dTun, rods, taper, sTun, sizes) || tunnelPath(dTun, rods, taper, sTun) : null;
    if (taper.peak > bed.z) throw new Error(`The boom's first piece stands ${Math.ceil(taper.peak)} mm tall as it prints, where it widens for the driven element, and your printer's height is ${bed.z} mm.`);
    sections.forEach((s) => { s.place = YS.placeOn(bed, (s.i === 0 ? leanLength(taper, s, sizes.h) : s.x1 - s.x0) * o.scale + BRIM, s.wide * o.scale + BRIM, s.i === 0 ? taper.peak : sizes.h); });
    sections.forEach((s) => {
      if (!s.next || !s.next.through.length) return;
      warnings.push(`${s.next.through.map((r) => r.name).join(" and ")} ${s.next.through.length > 1 ? "go" : "goes"} through a joint's tongue, between the prongs, and its bolts have moved to clear ${s.next.through.length > 1 ? "them" : "it"}. Glue ${s.next.through.length > 1 ? "those rods" : "that rod"} in with CA glue (super glue), or use a wider spacing or a bigger bed to avoid it.`);
    });
    const driven0 = rods.find((r) => r.driven);
    if (driven0 && !sizes.tunnel) warnings.push("There's no room for the coax's tunnel down from the solder window, so it runs in an open groove along the boom's coax side instead.");
    if (driven0 && !sizes.tunnel && sections.some((s) => s.next && s.next.t < driven0.x)) warnings.push("A joint falls behind the driven element, so the coax's groove stops at it. Tape the coax along the outside of the joint.");
    if (driven0 && driven0.x >= taper.end) warnings.push("The driven element isn't on the boom's first piece, so the boom doesn't widen for it, and its halves pass through less plastic. A bigger bed would put it there.");
    else if (driven0 && taper.capped) warnings.push(`The driven element is close to ${sections.length > 1 ? "the joint" : "the boom's front end"}, so the boom can only widen to ${Math.round(2 * taper.hzD)} mm there, and each half of it passes through ${taper.grip.toFixed(0)} mm of plastic.`);
    if (o.screws && driven0 && !taper.drivenScrews && !design.noDrivenScrews) warnings.push("There's no room for screws in the driven element's halves, so they have none. The silicone in the window, or glue, holds them.");
    if (o.screws && sections.some((s) => s.next && s.next.through.length)) warnings.push("A rod through a joint's tongue has no screw hole, as the prongs are in the way. Glue it.");
    // what the other choice would do, so the page can say what corner to corner saves
    let cornerPieces = null, straightPieces = sections.length;
    if (!bed.corner) {
      try { cornerPieces = choose(Object.assign({}, bed, { corner: true })).sections.length; } catch (e) { cornerPieces = null; }
    } else if (sections.some((s) => s.place && s.place.how === "corner")) {
      try { straightPieces = choose(Object.assign({}, bed, { corner: false })).sections.length; } catch (e) { straightPieces = null; }
    }
    const boom = rods[rods.length - 1].x - REAR + (sizes.front || FRONT);
    if (boom > FLOPPY) warnings.push(`At ${Math.round(boom)} mm, a printed boom will sag and flex. A metal or fiberglass boom suits this better, and metal changes the tuning.`);
    if (sizes.w > BOOM_W) warnings.push(`These rods are thick, so the boom grows to ${sizes.w} x ${sizes.h} mm, a size nobody has printed and tried yet.`);
    // the gauge and the notches are separate choices; the notches use the gauge's layout, and its labels only if it's on
    const lengths = lengthsFor(sections, taper);
    if (lengths && lengths.missed.length) warnings.push(`${lengths.missed.join(" and ")} ${lengths.missed.length > 1 ? "have" : "has"} no length written beside ${lengths.missed.length > 1 ? "them" : "it"}: ${lengths.missed.length > 1 ? "they're" : "it's"} in a joint, or there's no room. The Cut list has every length.`);
    const top = o.gauge || o.notches ? planGauge(design, rods, sections[0], sizes, o.allowance, taper, o.screws, lengths) : null;
    const gauge = o.gauge ? top : null;
    const notches = o.notches ? planNotches(gauge && gauge.fits ? gauge : Object.assign({}, top, { marks: [] }), sizes, rods) : null;
    if (gauge && !gauge.fits) warnings.push(gauge.reason);
    if (gauge && gauge.fits && gauge.missing) warnings.push(`${gauge.missing} rod${gauge.missing > 1 ? "s are" : " is"} too long for the gauge. Use the Cut list's guide for ${gauge.missing > 1 ? "those" : "it"}.`);
    if (gauge && gauge.fits && gauge.unlabelled.length) warnings.push(`There was no clear way to label ${gauge.unlabelled.join(", ")} on the gauge, so ${gauge.unlabelled.length > 1 ? "those marks have" : "that mark has"} no name. Counting along them still works.`);
    const faces = planFaces(sections, rods, sizes, taper, gauge && gauge.fits ? gauge : null, notches, Object.assign({}, o, { lengthLabels: lengths }));
    if (faces) warnings.push(...faces.warnings);
    const custom = planCustom(sections, rods, sizes, taper, gauge && gauge.fits ? gauge : null, notches, Object.assign({}, o, { lengthLabels: lengths }), faces);
    if (custom) warnings.push(...custom.warnings);
    if (o.notches && !notches) warnings.push(`There's no clear ${CAL_SPAN} mm stretch on the first piece's top for the check notches, away from the rods and the driven element's window. To check the print's size instead, measure with calipers between the outsides of two rods' holes far apart, and compare with their spacing plus a hole's width.`);
    return { o, rods, sizes, sections, taper, gauge: gauge && gauge.fits ? gauge : null, notches, faces, lengths, custom, warnings, boom, bed, cornerPieces, straightPieces, onePiece: boom * o.scale + BRIM };
  }

  /**
   * A straight piece with a joint's fork at its root and rods along it, made exactly as a boom's front piece is, with the same
   * choices: the screws, each rod's length, the up arrows, Yagi Studio's name and the owner's text. A two-beam Yagi's arm
   * (src/twobeam-parts.js) is one. plan: the boom's plan, for its sizes and options; rods: as rodsOf gives them, x out along the
   * piece; prev: the joint, { t, bolts }; end: the piece's far end. Returns the solid, in the boom's frame, and any warnings.
   */
  function forkPiece(K, plan, rods, prev, end, opts) {
    const o = Object.assign({}, plan.o, opts, { keepOut: [] }), sizes = plan.sizes, T = plan.taper, J = jointY(sizes.w);
    const sec = { i: 1, x0: prev.t - JOINT.forkTip - prongTipR(J, prev.t), x1: end, prev: { t: prev.t, bolts: prev.bolts, through: [] }, next: null, wide: 2 * J.thick };
    const warnings = [], name = o.pieceName || "the piece", whose = name + (/s$/.test(name) ? "'" : "'s");
    const lengths = o.lengths ? planRodLabels({ gap: 0 }, [sec], rods, sizes, T, o.screws, o.allowance) : null;
    if (lengths && lengths.missed.length) warnings.push(`On ${name}, ${lengths.missed.join(" and ")} ${lengths.missed.length > 1 ? "have" : "has"} no length written beside ${lengths.missed.length > 1 ? "them" : "it"}: ${lengths.missed.length > 1 ? "they're" : "it's"} in the joint's fork. The Cut list has every length.`);
    const withL = Object.assign({}, o, { lengthLabels: lengths });
    const faces = planFaces([sec], rods, sizes, T, null, null, withL);
    if (faces) warnings.push(...faces.warnings.map((w) => w.replace("the boom's", whose)));
    const custom = planCustom([sec], rods, sizes, T, null, null, withL, faces);
    if (custom) warnings.push(...custom.warnings.map((w) => w.replace("the boom's", whose)));
    if (o.planOnly) return { custom, warnings };      // where its writing would go, without making it
    const solid = boomSection(K, sec, rods, sizes, { lengths, faces, custom, screws: o.screws, pilot: o.pilot, nut: o.nut });
    return { solid, warnings };
  }

  /** How to lay a part on the bed, in words, when the file as it opens won't do. Files always lie along x. */
  function placing(place, bed) {
    if (!place.fits) return place.why === "height" ? `It's too tall for your printer's ${bed.z} mm height.` : `It doesn't fit your ${bed.x} x ${bed.y} mm bed.`;
    if (place.how === "y") return `Turn it 90 degrees in the slicer, to lie along the bed's ${bed.y} mm side.`;
    if (place.how === "corner") return `Turn it ${+place.angle.toFixed(2)} degrees in the slicer, to lie corner to corner.`;
    return "";
  }

  /** Makes the solids. Returns [{ id, name, file, mesh, size, volume, print }] and the same plan as planParts. */
  function buildParts(wasm, design, opts) {
    const plan = planParts(design, opts), { o, rods, sizes, sections } = plan;
    let pod = null, size = null;
    // o.stepKit (src/step.js): the same parts over OpenCascade, as true surfaces for STEP files, full size and unmeshed
    const step = o.stepKit, K = step || kit(wasm), out = [];
    if (step && !step.word) step.word = (...a) => wordOf(step, ...a);
    if (plan.sleeve) { if (step) return { parts: out, plan, skipped: ["the sleeve dipole's parts"] }; return sleeveParts(wasm, design, plan, K, out); }
    const safe = YS.fileName(design.name), skipped = [];
    const add = (id, name, solid, turn, print) => {
      if (step) {
        const placed = o.inPlace ? solid : typeof turn === "function" ? K.place(turn(solid)) : K.place(solid, turn);
        out.push({ id, name, file: `${safe}_${id}.step`, node: placed, print });
        return;
      }
      // inPlace, for tests: left where it sits on the antenna, unturned and unscaled, so that parts can be fitted together
      // a turn can be a function, for turns about more than one axis in an order of its own
      const placed = o.inPlace ? K.at(solid, [0, 0, 0]) : typeof turn === "function" ? K.place(turn(solid), null, o.scale) : K.place(solid, turn, o.scale), b = placed.boundingBox();
      if (placed.status() !== "NoError") throw new Error(`${name} didn't come out as a solid (${placed.status()}). Try other options, such as no gauge or no text. Please report it too, in Issues on Yagi Studio's GitHub page, with the design's JSON file from the Cut list tab.`);
      out.push({ id, name, file: `${safe}_${id}.stl`, mesh: K.mesh(placed), volume: placed.volume(), genus: placed.genus(),
        size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]], print });
      const p = out[out.length - 1];
      p.place = YS.placeOn(plan.bed, p.size[0] + BRIM, p.size[1] + BRIM, p.size[2]);
      p.placing = placing(p.place, plan.bed);
    };
    try {
      sections.forEach((sec) => {
        let solid = boomSection(K, sec, rods, sizes, { gauge: plan.gauge, notches: plan.notches, faces: plan.faces, lengths: plan.lengths, custom: plan.custom, screws: o.screws, pilot: o.pilot, nut: o.nut, clamp: o.mount === "mast" ? clampFit(sizes, rollFor(design.polarization), o.ownersClamp) : null });
        if (o.alter) solid = o.alter(K, solid, sec, plan);       // a two-beam hub (src/twobeam-parts.js): its arms' joints added to this boom
        const nameIt = sections.length === 1 ? "Boom" : sec.i === 0 ? "Rear boom" : sec.i === sections.length - 1 ? "Front boom" : `Boom, section ${sec.i + 1}`;
        const id = sections.length === 1 ? "boom" : sec.i === 0 ? "boom_rear" : sec.i === sections.length - 1 ? "boom_front" : `boom_${sec.i + 1}`;
        // a tapered piece is turned to lie on its bottom face, which slopes by the taper's angle
        const T = plan.taper, lean = sec.i === 0 && T.m > 0;
        // o.boomTurn, o.boomPrint: another module's way of laying it on the bed (src/moxon-parts.js: a frame fused to it, on its side)
        if (o.boomTurn) { add(id, o.boomName || nameIt, solid, o.boomTurn, o.boomPrint); return; }
        const k = out.length;
        add(id, nameIt, solid, lean ? [0, T.ang, 0] : null, lean
          ? `As the file has it, lying on one of its sloped faces, so its rods' holes stand ${T.ang.toFixed(1)} degrees off vertical${sec.next ? ", and the joint's faces standing" : ""}. A brim helps: in ASA, an outer brim of 8 mm.`
          : `As the file has it, lying flat with its side up${sections.length > 1 ? ", and the joint's faces standing" : ""}. A brim helps: in ASA, an outer brim of 8 mm.`);
        // laid as it was planned: its raised writing stands in the brim's room, and counted again here it was 0.004 mm too long for the bed it was split for
        if (!step) Object.assign(out[k], { place: sec.place, placing: placing(sec.place, plan.bed) });
      });
      const roll = rollFor(design.polarization), soft = o.soft !== false;
      // turned so the chamfer it lies on faces down: about z to square it with y, then -y onto the bed
      if (o.mount === "mast") {
        const own = ownersClamp(K, sizes, roll, o.ownersClamp, rods);      // ownersClamp: false, for tests, makes it here            // the owner's own where the tail fits it, else made here in its shape
        add("mast_mount", MOUNTS.mast.name, own ? (o.inPlace ? own.fitted : own.raw) : mastMount(K, rods, sizes, roll, soft), [0, -KEEL.tilt, 0], MOUNTS.mast.print);      // on the keel's back face, the socket pointing up
        Object.assign(out[out.length - 1], { owners: !!own, tip: own ? own.tip : 0 });
      }
      if (o.mount === "pole") {
        add("pole_arm", "Painter pole arm", poleArm(K, rods, sizes, roll, soft), [0, -90, 0], MOUNTS.pole.print);
        add("pole_socket", "Painter pole socket", poleSocket(K), [90 - POLE.tilt, 0, 0], MOUNTS.pole.print);
      }
      if (o.mount === "grip") add("hand_grip", MOUNTS.grip.name, handGrip(K, rods, sizes, roll, soft), [0, -90, 0], MOUNTS.grip.print);
      if (o.mount === "tripod") add("tripod_mount", MOUNTS.tripod.name, tripodMount(K, rods, sizes, roll, soft), [0, -90, 0], MOUNTS.tripod.print);
      if (o.mount === "pod" && step) skipped.push("the node pod");
      else if (o.mount === "pod") {
        // the node pod (pod.js), its socket cut to this boom's tail; it takes the rods vertical, so with them horizontal it's
        // made without the socket. inPlace (tests) puts it where it sits on the antenna, its parts unturned
        const T = plan.taper, podOpts = podOptions(o, design);
        const P = YS.POD.build(wasm, podOpts, { Ht: T.Ht, w: sizes.w, m: T.m || 0, zb: T.zb });
        try {
          P.parts.forEach((q) => add(q.id, q.name, o.inPlace ? K.at(q.inPod ? q.inPod() : q.solid, P.toAntenna) : q.solid, null, q.print));
          pod = P.seat;      // where it sits on a pole and its antenna's socket, in the boom's frame, for the whole antenna's picture
          size = podSize(P.layout);
          if (podOpts.mount === "pad") add("pod_pole_socket", "Pod: painter pole socket", poleSocket(K), [90 - POLE.tilt, 0, 0], "Tilted, thread end up, as the file has it: the angle of the socket that's proven on a pole. Tree supports from the bed; clear any from the thread.");
        } finally {
          P.K.free();
        }
      }
      // the solder window's cap (the owner, 2026-11-30: one for everyone), lid down and plug up; a two-beam hub makes its own
      const dw = rods.find((r) => r.driven);
      if (dw && o.windowCap !== false) add("window_cap", "Solder window cap", windowCap(K, { x0: dw.x - dw.winBack, x1: dw.x + WINDOW[0] / 2, win: plan.taper.win, face: sizes.w / 2, notches: true }), [-90, 0, 0], CAP_PRINT);
      if (o.extra) o.extra(K, add, plan);                      // more parts from the caller: a two-beam hub's arms
      if (o.coupon !== false) add("coupon", "Hole test coupon", coupon(K, rods, o.screws), null, "As the file has it. Print it on the same plate as the boom, so that it prints under the same conditions." + (o.screws ? ` Its end has the three screw hole sizes, ${SCREW.pilots.join(", ")} mm, marked with 1, 2 and 3 notches.` : ""));
    } finally {
      K.free();
    }
    return { parts: out, plan, skipped, pod, podSize: size };
  }

  /** A sleeve dipole's parts (src/sleeve-parts.js), placed and meshed as buildParts's are. */
  function sleeveParts(wasm, design, plan, K, out) {
    const o = plan.o, safe = YS.fileName(design.name), PK = YS.POD.kit(wasm);
    const add = (id, name, solid, turn, print) => {
      const placed = K.place(solid, turn, o.scale), b = placed.boundingBox();
      if (placed.status() !== "NoError") throw new Error(`${name} didn't come out as a solid (${placed.status()}). Try other options, such as no gauge or no text. Please report it too, in Issues on Yagi Studio's GitHub page, with the design's JSON file from the Cut list tab.`);
      out.push({ id, name, file: `${safe}_${id}.stl`, mesh: K.mesh(placed), volume: placed.volume(), genus: placed.genus(), size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]], print });
      const p = out[out.length - 1];
      p.place = YS.placeOn(plan.bed, p.size[0] + BRIM, p.size[1] + BRIM, p.size[2]);
      p.placing = placing(p.place, plan.bed);
    };
    try {
      let size = null;
      const r = YS.SLEEVE.solids(wasm, PK, design, o, Object.assign(podOptions(o, design), { sma: "no" }));
      r.out.forEach((q) => add(q.id, q.name, q.solid, q.turn, q.print));
      if (r.pod) {
        size = podSize(r.pod.layout); plan.podSize = size;
        try { r.pod.parts.filter((q) => q.id !== "pod_top_sma").forEach((q) => add(q.id, q.name, q.solid, null, q.print)); } finally { r.pod.K.free(); }
      }
    } finally {
      PK.free(); K.free();
    }
    return { parts: out, plan, podSize: plan.podSize || null };
  }

  /** The pod's options from the print options: its own, the label from the boom's text if it has none, no socket with the
      rods horizontal. */
  const podOptions = (o, design) => Object.assign({}, YS.POD.OPTIONS, o.pod || {}, rollFor(design.polarization) ? { socket: "none" } : {});

  /** What a pod's choices come to, for the page: plain numbers. */
  const podSize = (L) => ({ bore: L.BORE, across: 2 * L.R_OUT, ring: 2 * L.R_RING_OUT, tall: L.Z_TOP, cone: L.Z_CEIL, oring: L.ORING, first: L.BORE === 55, lifted: L.RAIL_LOW !== null, charger: L.CHARGER,
    ports: L.ports.map((p) => ({ where: p.where, kind: p.kind, at: p.xy })), sma: L.o.sma !== "no" ? L.smaAt : null });

  /** The node pod's notes: how to print it, what to buy, what to measure, how it goes together (node_pod.py's cad/PRINT.md). p: its options; z: podSize. */
  function podNotes(p, z) {
    const P = YS.POD, cell = P.CELLS[p.battery] || P.CELLS.pouch, board = P.BOARDS[p.board] || P.BOARDS.heltec_v4, screwed = board.mount === "screws", held = cell.shape === "holder", H = P.TRAYS[p.battery] || P.HOLDER, o55 = z ? z.oring : [49, 3];
    const port = (w) => (P.PORT_TYPES[p[w]] || {}).name, L = ["THE NODE POD",
      `A sealed, upright housing for a node (${board.name}) and its battery${p.socket === "boom" ? ", with the boom's socket on its front" : ""}. Everything that opens or passes through is at the bottom and faces down. The core (the plug with the board and the battery on it) slides out on its cables when you unscrew the ring, still working.`,
      ...(z ? [`This one: ${fmt1(z.bore)} mm inside, ${fmt1(z.across)} mm across and ${Math.round(z.tall)} mm tall, not counting its socket, its back and what goes on top.${z.first ? "" : ` The first pods were 55 mm inside: "BORE ${z.bore}" is cut small in each part, so parts of different pods can be told apart.`}`] : []),
      "TESTED: one has been printed in ASA, built, and put up on a pole with a 10 dBd DuvYagi in its socket (a pouch cell, a Heltec V4 and a PeakMesh Pro, held on with tape, as it came before the pegs; a 7 W solar panel on its top; no hood). Its ring, its finial, its printed TPU seal and the magnet base's feet have been printed and work. NOT PRINTED YET: the other batteries, boards, tops and ports, the power switch, the drip hood as it's drawn now (an earlier one came out right at half speed, and one in ASA failed), and the bolt-on mounts. Print the core first and try your board, your battery and your connectors in it.",
      "", "PRINTING THE POD (ASA, 0.4 mm nozzle, 0.20 mm layers, 6 walls)",
      `  Body: upright on its open end, ON A BRIM: outer brim only, 8 mm. Its end meets the bed on a ring under 1 mm wide, and a body came off the plate without one. Use a scarf seam (or seam at the back) for the body and the core: the seam crosses the seal. 40% gyroid infill with the clamps' spine, else 25%. Light color if you can: a sealed box in sun runs hot.${p.hood === "yes" ? " Supports: from the build plate only, under the drip hood's foot. Print the bottom 2.5 cm at half speed." : " No supports."}`,
      `  The hard part is where the inside closes into its cone${z ? `, from ${Math.round(z.cone)} mm up` : ""}: in ASA one print's inner rings didn't bond there and it came loose. Use 0.12 mm layers from 2 mm under it to the top, slow overhangs (20 mm/s), overhang cooling on, and Z hop. If it fails there anyway, it can be saved, as the pod that was built was: find the layer where it went wrong, print only the top from there up as its own piece, its cone filled solid, smooth the joint and weld it on with acetone.`,
      "  Core: on its plug. Ring: on its lip. Seal: flat, in TPU 85A, 100%. Finial: on its stub. Inserts, plugs and the solar cap: as their files have them. Wedge, side arm: as their files have them. Magnet base: on its foot.",
      "", "WHAT TO BUY FOR THE POD",
      `  A battery: ${cell.name}. It must be 1S and protected (its own protection board or BMS)${/heltec/.test(p.board) ? ": the Heltec has none of its own" : ": check what your board has"}.`,
      ...(held ? [`  Four ${H.screw} screws for the holder, driven from inside it, under the cells. The holes' places were measured from ${P.TRAYS[p.battery] ? "its files" : "a photo, so check them with calipers before you print"}: ${H.holes[0]} mm apart across and ${H.holes[1]} along. Charge both cells to the same voltage, within 0.05 V, before they go in together.`] : []),
      ...(screwed ? [`  ${board.holes.length === 3 ? "Three" : "Four"} M2.5 x 6 self-tapping screws for the board.`] : []),
      `  One ${o55[0]} x ${o55[1]} mm O-ring (inside diameter x thickness), EPDM or silicone, and a dab of silicone grease, for the plug; or print the TPU seal in its place.`,
      ...["back", "front"].filter((w) => p[w] !== "none" && port(w)).map((w) => `  A ${port(w)} (on the ${w === "back" ? "battery's" : "board's"} side).${p[w] === "patch" ? " It goes on the floor inside, over the 4 mm hole." : " Hold its nut with a flat toward the plug's middle as you turn it in."}`),
      ...(p.switch === "yes" ? ["  A 12 mm latching push button (12 mm thread, a nut 14 mm across flats, 31 mm from under its head to the end of its plug), wired between the battery and the board. It's drawn for the DaierTek one (amazon.com/dp/B08P4HKCVX). Its light has its own two wires: a 47 kilohm resistor in one of them dims it, and keeps it under 0.1 mA from the battery."] : []),
      ...(p.sma === "yes" ? ["  An SMA bulkhead jack for the base (0.235 in D-hole, an 8 mm hex on its body, a flat of the hex parallel to the thread's flat), on a pigtail to the board's U.FL. If your antenna's lead ends in a female SMA too, an SMA male-male barrel joins them."] : []),
      ...(p.sma === "n" ? ["  An N female bulkhead jack for the base (16 mm thread with two flats 13.5 mm apart, a nut up to 22.9 mm across), on a pigtail to the board's U.FL."] : []),
      ...(z && z.charger ? ["  A PeakMesh Pro solar charger, pushed onto its two pegs over the board, BAT and SYS up. Try it on the test plate first. Lift it off to slide the board out."] : []),
      ...(p.socket === "boom" ? ["  One M3 x 25 socket head screw and an M3 nut: the boom's lock, down through the roof and the wedge into the nut in the tail's top slot."] : []),
      ...(p.top === "solar" ? ["  For the top: the finial closes it. Or the solar roof: a 30 mm piece of 1/8 in rod (or an M3 x 30 and nut) as its pin, VHB tape (3M 5952 or 4910), and a 5 V panel of about 136 x 110 mm. Or the cap for a camera-style solar panel's swivel: three M4 x 12 screws and three M4 nuts, slid into the channels from the rim."] : []),
      ...(p.top === "mount" ? ["  For the top: a camera-style solar panel (5 V) with a swivel mount on a 70 mm base, three M4 x 12 screws and three M4 nuts (7 mm across flats), slid into the channels from the rim."] : []),
      ...(p.top === "sleeve" ? ["  An 18 x 2.5 mm O-ring under the sleeve dipole's insert's head, greased, as under the SMA insert. Seal round the coax where it leaves the tube's socket with neutral cure silicone, so nothing runs down the tube into the pod."] : []),
      ...(p.top === "sma" ? ["  An SMA bulkhead jack with a long enough thread (the insert's head is 2 mm: the thread must reach through it, a lock washer and its nut, and leave enough for the antenna), and an 18 x 2.5 mm O-ring under the insert's head."] : []),
      ...(p.top === "n" ? ["  An N bulkhead jack (16 mm thread, two flats 13.5 mm apart), and a 34 x 2.5 mm O-ring under the insert's head. The insert's 3 mm head is a guess: check your connector's thread reaches through it and its nut."] : []),
      ...(p.mount === "clamps" ? ["  Two 1/2 in (12.7 mm) worm-drive hose clamps, long enough for the pole."] : ["  Four M3 hex nuts for the pad's side slots, and four M3 x 16 (the block) or M3 x 12 (a plate) to fix the mount. The block: a 1/4-20 nut for a tripod, or four M3 x 16 and nuts for the painter pole socket. The wall plate: two #8 or M4 pan head screws, 84 mm apart, one above the other. The magnet plate: three 43 mm rubber-coated magnets with a threaded hole (about 30 lb each; the plate is drawn for M5) and three M5 x 8 flat head screws, screwed on from behind before the plate goes on the pad."]),
      "  The magnet base, if you'll use it: three 43 mm rubber-coated magnets with a threaded hole and their own M5 flat head screws, driven from above down the buttresses' counterbores: each head sits 10.8 mm above its magnet, for 14.3 mm screws into a 5.35 mm thread. The magnets stand out under it, so only their rubber touches the steel.",
      "", "BEFORE YOU PRINT IT",
      ...(screwed ? [`  The board's posts are placed for ${board.name}${board.sure ? ", from its maker's model" : ", from its maker's drawing: hold your board against the file's sizes first"}.`]
        : [`  The board's slots are cut for a board ${board.t} mm thick and ${board.w} mm across. Measure yours at a long edge. If it isn't, print a core on its own and try the board in it before you print the body.${board.sure ? "" : ` For the ${board.name} some heights are estimates, so try the core first in any case.`}`]),
      "", "PUTTING IT TOGETHER",
      `  1. The ports into the plug, nuts inside. ${p.sma === "yes" ? "The SMA goes in from inside, facing down: its hex drops into the pocket in the floor, which stops it spinning, and its lock washer and nut go on from below." : p.sma === "n" ? "The N jack goes in from below, its gasket outside and its nut inside." : ""}`,
      `  2. Wire the board: ${p.sma === "no" ? "" : "the pigtail to its LoRa U.FL, "}the solar cable (a 5 V panel; cut its USB plug off, as that won't go through the gland, put its two wires on a small 2-pin plug, and check with a multimeter that + goes to +) through the gland to its solar socket${z && z.charger ? ", or to the PeakMesh" : ""}, the battery to its socket. Connect the antenna before you power it: a transmitter with none can be damaged.`,
      `  3. ${screwed ? "The board onto its posts, its parts facing out, with its screws." : "The board into its slots from the top, screen out, either end up (the one that's been built has its USB end down)."} ${held ? "The holder on the spine's back, its lower end on the ledge, its lower lead down the ledge's gap, held by its screws from inside, with the cells out." : "The battery into its pocket behind the spine, on a strip of mounting tape."} A zip tie round the core over the board, and one round the battery, keep it all still.`,
      "  4. Test it now, with everything in front of you.",
      "  5. The O-ring or the seal into the plug's groove, greased; the core up into the body, keys into the notches; screw the ring on by hand until it clicks. Nothing else holds it shut. The core goes in either way round: turn it so that the antenna's connector is on the side the boom's coax comes out of.",
      "  6. The top piece.",
      ...(p.socket === "boom" ? ["  7. The boom: its nut into the tail's top slot, the tail into the socket, TOP up, the wedge in over it, and the M3 x 25 down through the roof into the nut. Bring the coax down past the front to the SMA, with a dip below the pod so rain drips off."] : []),
      `  ${p.socket === "boom" ? "8" : "7"}. ${p.mount === "clamps" ? "On the mast: the pole in the V, a hose clamp through each tunnel and round the pole. Snug, about 1 N.m." : "The mount on the pad with its four screws, then on its tripod, pole, wall or steel."} Give every cable a dip below the pod.`,
      "  To open it: unscrew the ring, and the whole node slides down out of the body on its cables, still working.",
      "  A cold note: lithium cells shouldn't be charged below 0 C (32 F) or above about 45 C (113 F), and nothing in the pod stops that.",
    ];
    return L;
  }

  /** How far the mast's centre ends up behind the reflector in the clamp, for the design's mast setting. */
  const mastBehind = (d) => { const { px } = clampAt(), R = CRADLE.seat; return d <= 2 * R ? -(px + R - d / 2) : -px + (d / 2 - R) / Math.sin(CRADLE.half * Math.PI / 180); };

  /** The same behind a boom's rearmost rod, which stands ahead of that place so that the coax can come out (rodRoom). room: 10 mm on the
      usual boom, 14 where that rod is split. */
  const ROD_ROOM = 10, mastBehindRod = (d, room) => mastBehind(d) + (room || ROD_ROOM);

  const fmt1 = (v) => (+v).toFixed(1);

  const sizesRoom = (plan) => plan.sizes.room || 0;

  /** The M3 that holds a rod: how far in its tip meets the thinnest rod, and the length that gets there with a little to spare. */
  const rodScrew = (plan) => { const reach = plan.sizes.w / 2 - Math.min(...plan.rods.map((r) => r.d)) / 2; return { reach, len: m3For(reach + 1) }; };

  /** What to print and buy, as text to keep with the files. */
  function partsNotes(design, result) {
    if (result.plan && result.plan.sleeve) return YS.SLEEVE.notes(design, result) + (result.plan.o.mount === "pod" ? "\n" + podNotes(Object.assign(podOptions(result.plan.o, design), { top: "sleeve", socket: "none", sma: "no" }), result.podSize).join("\n") + "\n" : "");
    const { plan, parts } = result, { o, rods, sections } = plan, L = [];
    const joints = sections.length - 1, driven = rods.find((r) => r.driven), dip = YS.dipole && YS.dipole.isDipole(design);
    const pin = design.hairpin && design.hairpin.length > 0 ? design.hairpin : null, cap = design.seriesC > 0 ? design.seriesC : 0;
    const stub = design.seriesStub && design.seriesStub.length > 0 ? design.seriesStub : null, cable = stub ? ((YS.CABLES || {})[stub.cable] || { name: stub.cable }).name : "";
    if (dip) L.push(`${design.name}: printing and building`, "", "NOT YET BUILT: a vertical dipole from this tab hasn't been built or swept. Its arm has been printed, and printed well; its tail is the tested boom's, and the mast clamp is the tested one. Its longer window and its match haven't been tried.", "");
    L.push(...(dip ? [] : [`${design.name}: printing and building`, ""]), ...(dip ? [] : ["TESTED: a boom from this tab has been printed in ASA, built into a working antenna and tuned, with its joint, gauge, check notches, screw holes and the rod lengths on its side, and the mast clamp, with the boom's tail; and one node pod, with a boom in its socket. The coax's way past the reflector and out of the boom's side has been printed since (December 2026), and a cable goes through it well. NOT TRIED YET: the tail's nut slots as they were loosened on December 2, 2026, the painter pole arm, the hand grip and the tripod mount. Test-fit those before you rely on them.", ""]), "PRINTING", `The boom: 0.2 mm layers, 5 walls, 40% infill, in plain PETG or ASA. Supports only under the solder window's roof, if your slicer wants them there.`, ...(o.mount === "mast" ? ["The mast clamp: ASA, 5 walls, 40-50% gyroid infill, a brim, lying on its keel as the file has it, no supports (below)."] : []), "ASA gives off fumes as it prints: use an enclosed printer, in a room with plenty of fresh air.", "Not carbon fiber filled filament: its fibers conduct, and around the rods they would detune the antenna and soak up power. Glass fiber filled should be fine for the antenna, but print a new coupon in it, as it shrinks differently.",
      `X-Y hole compensation ${HOLE_COMP} mm for the boom and coupon: their holes are modeled for it and come out too small without it. A mount's fine with or without it.`,
      o.scale === 1 ? "Set your filament's shrinkage in the slicer, or the lengths will be short. ASA on a Bambu X2D has come to about 99.65%. Yours will differ, so print and measure the test bar." : `These are scaled ${(100 * o.scale).toFixed(2)}% across the bed, from what your test bar measured. Print them with the same slicer settings as that bar, its shrinkage setting included.`, "");
    parts.forEach((p) => L.push(`${p.file}: ${p.size.map((v) => v.toFixed(1)).join(" x ")} mm. ${p.print}${p.placing ? " " + p.placing : ""}`));
    if (parts.some((p) => p.place && p.place.how === "corner")) L.push("", "CORNER TO CORNER: check that your slicer lets you use the plate's corners. Some printers keep an edge or a corner clear for purge lines, clips or the wipe tower.");
    if (plan.notches) L.push("", plan.gauge ? "CHECK THE PRINT BEFORE USING THE GAUGE" : "CHECK THE PRINT'S SIZE", `Set your calipers' outside jaws into the two notches on the boom's ${plan.notches.under ? "bottom face" : "top"} and close them on the stretch ${plan.notches.under ? "of that face" : "of top"} between the notches, against the notches' inner walls. It should read ${CAL_SPAN.toFixed(2)} mm, within about 0.15 mm. If it's off, the gauge's marks are off by about the same share, so fix the shrinkage and reprint, or cut with calipers instead.`);
    if (plan.gauge) {
      L.push("", "CUTTING RODS WITH THE GAUGE", (plan.gauge.under ? "The gauge is in the boom's bottom face, which stays flat end to end where the top bends: turn the boom over. " : "") + `Lay the rod in the V ${plan.gauge.under ? "along that face" : "on top of the boom"}, with its end against the wall at the V's front end, by the 0. It can run off the boom's rear end. Each mark runs over the edge and down the side to its rod's name. Each mark is 0.6 mm wide and its middle is the length: its edge toward the 0 is 0.3 mm short, its other edge 0.3 mm long. Wear eye protection, as cut-off ends fly. Cut a little past the mark, away from the 0, then file to the mark's middle. Measure the first rod with calipers before you trust the rest.`);
      plan.gauge.marks.forEach((m) => L.push(`  ${m.rod}: ${m.length.toFixed(1)} mm`));
    }
    if (joints) L.push("", "THE JOINT" + (joints > 1 ? "S" : ""), "Slide the tongue into the fork, ridges into grooves, until it stops. If it binds, sand the ridges, not the tongue's faces. Tighten the bolts only until the prongs close on the V: too much bends them. If a rod passes through the tongue, slide the joint together before fitting that rod. If you'll never take it apart, you can weld it. In ASA, brush a little acetone on the mating faces just before bolting: one joint made that way couldn't be pulled apart even with the bolts out. Acetone catches fire easily, so work in fresh air, well away from flames and sparks. Keep it out of the rod holes, and let the joint stand a day before loading it. Acetone barely touches PETG: use glue there.");
    if (plan.lengths && plan.lengths.labels.length) {
      const seen = [], each = plan.lengths.labels.filter((l) => !seen.includes(l.rod) && seen.push(l.rod));
      L.push("", "ROD LENGTHS ON THE BOOM", `Each rod's length to cut is written on the screws' side, beside its hole, so the boom says which rods it takes. The driven element's two halves each have their own: the length to cut each half${plan.o.allowance > 0 ? `, ${(+plan.o.allowance).toFixed(1)} mm longer in all than the model's guess` : ", with no trimming allowance set"}, as on the gauge and the Cut list. Then trim both tips equally by the VNA's readings, not to a length.`, ...each.map((l) => `  ${l.rod}: ${l.text} mm${l.driven ? " each half" : ""}`));
    }
    if (plan.custom && plan.custom.placed) {
      const P = plan.custom.placed, piece = sections.length === 1 ? "the boom" : P.section === 0 ? "the rear piece" : P.section === sections.length - 1 ? "the front piece" : `piece ${P.section + 1}`;
      L.push("", "YOUR TEXT", `"${plan.custom.text}", on the ${P.side > 0 ? "coax's" : "screws'"} side of ${piece}, ${(5 * P.k).toFixed(1)} mm tall.`);
    }
    if (plan.faces && (plan.faces.top || plan.faces.arrows.length)) L.push("", "WHICH WAY UP", "TOP marks the boom's top, the face with the gauge's V, and the arrows on both sides point to it.");
    const T = plan.taper;
    if (driven) {
      L.push("", "THE DRIVEN ELEMENT", `Its window is ${T.win} mm long along the rods, so there's room to clip a heat sink, such as an alligator clip or hemostats, on each rod between the joint and the plastic. Work in fresh air, with eye protection. PETG softens at about 80 C and ASA at about 100 C, and brass carries heat fast, so keep the iron's touch short:`,
        "  1. Tin both rods' inner ends and the coax's core and shield before the rods go in the boom.",
        `  2. Slide the rods in and set the ${design.gap || 3} mm gap between them, centered in the window.`,
        "  3. Clip the heat sink on, touch each joint with a hot iron for about a second, and let it cool.",
        o.screws && T.drivenScrews ? "  4. Only then fit the two screws, so that they cut into cool plastic." : "  4. Let it cool fully before handling.",
        "  5. Sweep and trim it first. Then close the window with its printed cap (a two-beam's hub has one on the chamfer behind arm B, and one more on its side where the hairpin runs): press it in on a bead of neutral cure silicone, as the kind that smells of vinegar is acid and attacks brass and copper, and wipe off what squeezes out. Sweep again once it has cured, as it changes the tuning a little.");
    }
    const holds = rodScrewList(fastenersOf(sections, rods, plan.sizes, T, o));
    if (o.screws) {
      L.push("", "SCREWS HOLDING THE RODS", `${holds.n} holes in the boom's back, ${o.pilot} mm, under M3 so that the screw cuts its own thread. Check the size on the coupon first. A screw's tip reaches the rod about ${rodScrew(plan).reach.toFixed(1)} mm in, so an M3 x ${rodScrew(plan).len} stands about ${(rodScrew(plan).len - rodScrew(plan).reach).toFixed(1)} mm proud when it's tight. Turn it in only until it presses on the rod.${holds.lens.length > 1 ? ` Use ${holds.text}: a shorter one there would bottom out before it touched the rod.` : ""}`,
        "In the models, a screw at a rod's middle changes nothing, because it sits where the field across the rod is zero. The two on the driven element move the tuning by about 1 MHz. Fit them all before you trim on the VNA, and leave them in.");
    }
    if (dip) {
      L.push("", stub ? "THE MATCH: A HAIRPIN AND A COAX STUB" : cap ? "THE MATCH: A HAIRPIN AND A CAPACITOR" : "NO MATCH", `A dipole is about 73 ohm. ${pin && (cap || stub) ? `These two bring it to 50, for an SWR the model puts at about 1.15 across the band, against about 1.45 without them.` : "This one has no match, so expect an SWR of about 1.45 at best."}`);
      if (pin) L.push(`  1. The hairpin: a U of ${pin.d} mm bare copper wire (${pin.d >= 1 ? "18 AWG" : "about 20 AWG"}), its two legs ${fmt1(pin.spacing)} mm apart and ${fmt1(pin.length)} mm long from the rods' inner ends to the short across their far ends. Solder each leg to its half ${fmt1((pin.spacing - (design.gap || 3)) / 2)} mm out from the half's inner end, so the legs stand ${fmt1(pin.spacing)} mm apart, and run them back along the window, away from the dipole, flat and in the open: plastic or silicone around it changes it. The window runs ${PIN_ROOM} mm past it, so the short can be moved: the Tune tab says which way and how far.`);
      if (stub) L.push(`  2. The stub, in place of a capacitor: ${fmt1(stub.length + 2)} mm of ${cable}, open at its far end, to be trimmed to ${fmt1(stub.length)} mm from where its braid is soldered to its open end's cut. It goes in series with the feed coax's center conductor: the feed's center conductor to the stub's braid at one end, the stub's center conductor (at the same end) to the upper half (and the hairpin's leg on it). The feed coax's shield goes to the lower half (and the other leg). So the stub's braid isn't grounded: lay it back along the window beside the hairpin, not toward the dipole. Cut the open end clean, its center conductor well clear of the braid, and seal it with neutral cure silicone: water in it changes it a lot. It acts as a capacitor, the longer the bigger: trim half a millimeter at a time on the VNA, as the Tune tab says. It only gets shorter, which is why it starts 2 mm long.`);
      if (cap) L.push(`  2. The capacitor: a ${cap} pF C0G (NP0) ceramic chip capacitor, 0805 or 0603, rated 50 V or more. It goes in series with the coax's center conductor: center conductor, capacitor, then the upper half (and the hairpin's leg on it). The coax's shield goes to the lower half (and the other leg). Keep every lead as short as it will go: at 900 MHz each extra millimeter counts.`);
      L.push(`  ${pin || cap || stub ? (pin && (cap || stub) ? 3 : 2) : 1}. The coax leaves the dipole's middle at right angles and must stay that way along the arm to the mast, or it becomes part of the antenna and skews the pattern. Clip a ferrite choke rated for UHF onto it where it leaves the arm, and run it down the mast from there.`);
      L.push("", "MOUNTING", `Push the arm's tail into the socket until it stops, and fit its screws (below). On a ${fmt1(design.mast.d)} mm mast the clamp holds the dipole ${Math.round(design.mast.behind)} mm from the mast's middle, as the design has it: ${design.mast.on ? "the mast is in the model, and its pattern is lopsided by it, as the Design tab shows" : "the design takes the pole to be wood, fiberglass or plastic; a metal one would make its pattern lopsided"}. A thicker mast sits further back in the clamp's V.`);
    } else if (o.mount !== "none") L.push("", "MOUNTING", `Push the boom's tail into the socket until it stops, and fit ${o.mount === "mast" ? "its screws (below)" : "the bolt that pins it"}. The socket ends ${fmt1(sizesRoom(plan) - MOUTH)} mm behind the reflector, so the reflector stays in the boom, glued if you like.`);
    const clamp = parts.find((p) => p.id === "mast_mount");
    if (clamp) L.push("", "THE MAST CLAMP", clamp.owners
      ? "This is the clamp that was printed and tested, every fillet, with its socket cut to this boom's tail so the boom sits level. Put the boom in with TOP up: upside down it sits a few degrees off level, and its screws may not line up."
      : `This design's boom doesn't take the printed clamp (${design.polarization === "horizontal" ? "its rods are horizontal" : "its boom's tail or width is a different size"}), so this one is made here in the same shape: the same V, strap slots, screws and keel, without the printed one's small edge rounds. It hasn't been printed itself.`);
    if (o.mount === "mast") L.push(MOUNTS.mast.print, `Before the boom goes in, push the three nuts (${(NUTS[o.nut] || NUTS.hex).name.toLowerCase()}) into the tail's slots from the screws' side, and run a screw through each to line it up. Then slide the tail in, and fit a short screw from the top and one from the bottom into the tail's nuts, or one long one straight through, and the back screw from the pole's seat into the nut in the tail's end. Strap it to the pole with two hose clamps through the curved slots, or through the extra exits into the V for a thin pole.`);
    const tun = plan.sizes.tunnel;
    if (driven && tun && tun.level) {
      const past = tun.rod !== null, ahead = fmt1(tun.x1 - MOUTH);
      L.push("", "THE COAX", `It ${past ? "stays inside the boom past the reflector" : "runs inside the arm"}: from the back of the solder window, across to the coax's side${past ? ", past the reflector's exact middle," : ""} and out of the ${past ? "boom" : "arm"}'s side ${ahead} mm ahead of the mount. ${past ? "At a rod's middle the coax hardly counts. Hung beside the reflector, or run back loosely across it, it changed the SWR a lot. " : ""}Push the coax's bare end in at that opening until it comes out in the window, before soldering. Outside, take it back along the mount's side and tie it there, then down the mast${past ? ": left to hang where it comes out, it still moves the SWR some" : ""}. Let it dip below the opening first, so that rain drips off it. The tunnel won't drain a wet window, so fill the window with silicone or fit its cap, and seal round the coax at the opening. It's ${TUNNEL.d} mm across, for RG316 (2.5 mm) or thinner. One has been printed, and a cable goes through it well: try yours in it before you solder. Every mount fits as before, ones already printed too.`);
    }
    else if (driven && tun) L.push("", "THE COAX", `It runs in a tunnel ${tun.low ? `from the solder window's lower wall (there's no room behind the window for one that enters level at its middle), down and back at ${tun.deg} degrees` : `that enters the solder window level through the middle of its back wall, pointing straight at the feed point between the driven element's halves, then bends down and back at ${tun.deg} degrees`} and out through the boom's bottom face ${fmt1(driven.x - tun.x1)} mm behind the driven element${joints && plan.sections.findIndex((s) => driven.x >= s.x0 && driven.x <= s.x1) > 0 ? ", on the piece that holds it" : ""}. Being downhill from the bend, rain can't run up it into the solder, but water in the window's lower half can't drain out through it, so fill the window with silicone or fit its cap. Thread the coax up through it from below before soldering${tun.low ? "" : ": it comes out square to the window's back wall, ready to split to the two halves"}. Keep it off the reflector: take it back tight against the boom's underside to the mast, not loosely, as where it crosses the reflector lower down it changes the SWR, with a drip loop at the mast. ${TUNNEL.d} mm across: made for RG316 (2.5 mm) or thinner. Seal round the coax at the bottom with neutral cure silicone.`);
    else if (driven && plan.sections[0].x1 >= driven.x) L.push("", "THE COAX", "There's no room for a tunnel down from the window, so it lies in the open groove along the boom's coax side, back to the rear end. Tape it in, and seal where it leaves the window with neutral cure silicone.");
    L.push("", "HARDWARE");
    rods.forEach((r) => L.push(`  ${r.driven ? `${r.name}: 2 rods` : `${r.name}: 1 rod`}, ${r.d} mm ${r.material === "aluminium" ? "aluminum" : r.material}`));
    if (joints) {
      L.push(`  ${2 * joints} M3 x ${jointBolt(plan.sizes.w)} socket-head bolts with nuts, across the joint${joints > 1 ? "s" : ""}. The heads and nuts sit in the recesses in the prongs`);
    }
    if (driven) L.push("  Coax, RG316 or thinner, soldered at the window at the driven element, through the tunnel");
    if (dip && pin) L.push(`  About 60 mm of ${pin.d} mm bare copper wire, for the hairpin`);
    if (dip && cap) L.push(`  One ${cap} pF C0G (NP0) chip capacitor, 0805 or 0603, 50 V or more. Buy a few: they're tiny`);
    if (dip && stub) L.push(`  About 50 mm of ${cable} coax for the stub, and a dab of neutral cure silicone for its open end`);
    if (dip) L.push("  A clip-on ferrite choke rated for UHF, for the coax at the mast");
    if (o.screws) L.push(`  ${holds.text} screws, steel or stainless, to hold the rods`);
    hardwareFor(o.mount, plan, !!(clamp && clamp.owners), design.polarization === "horizontal").forEach((h) => L.push("  " + h));
    if (o.mount === "pod") L.push("", ...podNotes(podOptions(o, design), result.podSize));
    L.push("", "IF IT GOES ON A ROOF OR A MAST", "Look up first and stay well clear of power lines, including while raising it. Ground the mast and coax as your local rules require, and check any permits. Don't raise it in wind or near storms.");
    L.push("", "These parts come from Yagi Studio. They're a model's answer until you've swept the real antenna with a VNA.");
    return L.join("\n") + "\n";
  }

  /**
   * The vendored library, loaded the first time it's needed: its module and its binary are carried in the page as text.
   * In Node, tests give it directly.
   */
  let loading = null;
  function loadManifold(fresh) {
    if (loading && !fresh) return loading;
    const made = (async () => {
      const code = document.getElementById("ys-manifold-js").textContent;
      const bin = atob(document.getElementById("ys-manifold-wasm").textContent.trim());
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const mod = await import(url);
      URL.revokeObjectURL(url);
      // it never fetches with the binary in hand, but without locateFile it works out a URL from this blob's first, which fails
      return mod.default({ wasmBinary: bytes, locateFile: (f) => f });
    })();
    if (fresh) return made;           // an instance of its own (STEP files, src/step.js), dropped with everything made in it
    loading = made;
    loading.catch(() => { loading = null; });
    return loading;
  }

  Object.assign(YS, { PARTS: { MOUNTS, CAP, CAP_PRINT, windowCap, BRIM, HOLE_COMP, fastenersOf, rodScrewList, jointBolt, m3For, clampAt, PIN_NUT, POLE, TRIPOD, STRAP, CRADLE, GROOVE_COAX: COAX, CAL_SPAN, FIT, REAR, MOUTH, SCREW, WINDOW, POLE_BEHIND: -poleBehind(), POLE_TILT: POLE.tilt, NUTS, NUT_SLOT, LETTERS, JOINT,
    // the fork-and-tongue joint's pieces, for another module's booms (src/twobeam-parts.js: a two-beam hub's arms)
    joint: { y: jointY, tongue, tongueOutline, fork, teardrop, hexUp, outerY, prongTipR }, screwHole, SCREW_RELIEF, BRIM, poleSocketAt }, planParts, buildParts, partsNotes, forkPiece, mastBehind, mastBehindRod, loadManifold, meshOf, partPlacing: placing });
  // a vertical dipole's arm: the closest it can stand to a 42 mm mast's middle in the clamp, and the arm for a design
  YS.ARM = { min: Math.ceil(mastBehind(42) + ARM_MIN), of: armOf };
  YS.PARTS.JOINT = JOINT;
})(typeof globalThis !== "undefined" ? globalThis : this);
