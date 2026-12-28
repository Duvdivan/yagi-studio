/*
 * Yagi Studio: the biquad (experimental: designed on the computer, not built or swept). The owner's ask, 2026-12-10.
 *
 * Two square loops of 2 mm (12 AWG) copper wire, each about a quarter wavelength a side, stood on a corner side by side and fed
 * together where they meet, in front of a flat reflector. Side by side, the diamonds' slanting sides' horizontal currents cancel
 * and their upright ones add, so the wave is vertical, as a MeshCore node's. About 8.9 to 10.5 dBi with the feed near 50 ohm and
 * no match. The reflector is a row of upright 1/8 in brass rods 25 mm apart in printed rails, as the corner reflector's, at half
 * a pitch from the middle (12.5, 37.5 mm and on) so the post on the arm stands between the middle two; with a rod in the middle
 * missing, F/B fell 3.6 dB.
 *
 * The owner's choices (2026-12-10): held on the vertical dipole's arm (parts.js: the tested tail, coax tunnel and solder window),
 * through a post at the reflector's middle with plug-in rails, as the corner reflector, and a printed spreader on the arm holding
 * the diamonds' far tips; both reflector sizes; two ways into the solder window:
 *   flat:    each diamond is one wire whose two ends come into the window level, 6 mm apart, through holes across the arm's
 *            front, which turns flat there (the tail stays upright, so every mount fits). About 21 mm of each end is a two-wire
 *            line that hardly radiates, so the diamonds stay whole and a little further apart: the most gain and the widest match.
 *   upright: the arm stays as a dipole's, and the ends come down through its top and bottom holes, like a dipole's halves, so
 *            the diamonds start above and below the arm, stretched 42 mm at the middle: about 0.8 dB less gain and 3 to 6 dB less F/B.
 *
 * The solver (crooked.js): each diamond is a closed loop (fold.path) fed where it meets the other. The two share one feed in the
 * build, which the solver can't join, so each has its own gap at 1 V (design.feeds), the two mirror images carrying what the
 * shared feed would; their shared upright feed piece is two wires side by side, touching, each of radius a / sqrt 2, which
 * together act as the one wire (fold.runA). Checked against nec2++ with the real junction by tests/biquad.js.
 *
 * Millimetres; forward +x, up +z; the reflector's plane at x = 0, the post REFL_IN along the arm from its start.
 * At another frequency the sizes are scaled by 910.525 / f0, the rods kept, which is close, not tuned.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                       // MHz the presets were tuned at
  const WIRE = { d: 2.05, material: "copper", name: "2 mm (12 AWG) copper wire" };   // the diamonds' wire
  const ROD = { d: 3.175, material: "brass" };   // the reflector's rods: 1/8 in brass
  const RADIUS = 4;                            // mm: each bend's radius on the wire's centerline (round a 3 mm former corner)
  const REFL_IN = 16;                          // mm the reflector's plane stands ahead of the arm's start (the corner reflector's VERTEX_IN)
  const MAST = { top: 100, length: 1900 };     // mm: the mast's top above the arm, its length (as the Moxon's)
  const FEEDS = {
    flat: { name: "Flat into the arm", t: 3, u: 21, what: "Each diamond's ends go level into the arm's flat front, 6 mm apart. The most gain." },
    upright: { name: "Down through the arm", t: 21, u: 0, what: "The ends come down through the arm's top and bottom holes, as a dipole's; the diamonds start above and below it." },
  };   // t: the ends' height above and below the middle, mm; u: how far out level from the middle before the diamonds start
  const SIZES = {
    big: { name: "Big reflector", W: 330, H: 330, sp: 25, what: "330 x 330 mm of rods: about 10.5 dBi with the flat feed." },
    small: { name: "Small reflector", W: 250, H: 230, sp: 25, what: "250 x 230 mm of rods: about 0.8 dB less, smaller and lighter." },
  };
  /* Each size and feed's diamond side and distance S from the reflector, mm, and what they give (written by tests/biquad_presets.js). */
  const PRESETS = /*PRESETS*/{"big-flat":{"side":79.2,"S":46.2,"gain":10.54,"fb":27.6,"swrBand":1.11,"swr15":[895,927],"noMast":{"gain":10.56,"fb":26.9,"swrBand":1.12},"worstGain":10.54,"worstSwr":1.19},"big-upright":{"side":55.8,"S":28.2,"gain":9.63,"fb":20.9,"swrBand":1.27,"swr15":[895,925],"noMast":{"gain":9.66,"fb":18.4,"swrBand":1.27},"worstGain":9.63,"worstSwr":1.4},"small-flat":{"side":78.9,"S":45.4,"gain":9.65,"fb":24,"swrBand":1.12,"swr15":[895,927],"noMast":{"gain":9.67,"fb":27.1,"swrBand":1.12},"worstGain":9.64,"worstSwr":1.19},"small-upright":{"side":56,"S":26.2,"gain":8.9,"fb":22.6,"swrBand":1.22,"swr15":[897,925],"noMast":{"gain":8.9,"fb":23.7,"swrBand":1.23},"worstGain":8.9,"worstSwr":1.37}}/*END*/;

  const isBiquad = (d) => !!d && d.kind === "biquad";

  /** The reflector's rods' places across, mm: a pitch apart, half a pitch off the middle, as far as half the width. */
  function rodsOf(b) {
    const out = [];
    for (let i = 1; (i - 0.5) * b.sp <= b.W / 2 + 1e-6; i++) out.push(-(i - 0.5) * b.sp, (i - 0.5) * b.sp);
    return out.sort((p, q) => p - q);
  }

  /**
   * One diamond's corners, its feed end first (y = sg * off: 0 for the drawing, a little to one side for the solver), going up:
   * the upper end, out level u, up the slanting side, down to the far tip, its upright far side, back in and down to the lower end.
   */
  function diamond(b, sg, off) {
    const h = b.side * Math.SQRT1_2, t = b.t, u = b.u, x = b.S, P = [[x, sg * off, t]];
    if (u > 0) P.push([x, sg * u, t]);
    P.push([x, sg * (u + h), t + h], [x, sg * (u + 2 * h), t], [x, sg * (u + 2 * h), -t], [x, sg * (u + h), -t - h]);
    if (u > 0) P.push([x, sg * u, -t]);
    P.push([x, sg * off, -t]);
    return P;
  }

  /** A biquad at the network's frequency, from its size and feed's preset. */
  function make(o) {
    const size = SIZES[o.size] ? o.size : "big", feed = FEEDS[o.feed] ? o.feed : "flat", z = SIZES[size], fd = FEEDS[feed], p = PRESETS[size + "-" + feed];
    if (!p) throw new Error(`No tuned biquad for ${size}, ${feed}.`);
    const f0 = o.f0 || F_REF, k = F_REF / f0, r2 = (v) => Math.round(v * 100) / 100, r1 = (v) => Math.round(v * 10) / 10;
    const b = { size, feed, side: r1(p.side * k), S: r1(p.S * k), t: fd.t, u: fd.u, W: r2(z.W * k), H: r2(z.H * k), sp: z.sp, radius: RADIUS, scaledFrom: k === 1 ? null : F_REF };
    const d = {
      kind: "biquad", name: o.name || `Biquad, ${z.name.toLowerCase()}, ${Math.round(f0)} MHz`, f0,
      band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: 3, z0: 50, material: WIRE.material, polarization: "vertical", endCap: true, hairpin: null,
      mast: { on: o.mastD !== 0, d: o.mastD || 42, behind: 0, length: MAST.length },
      biquad: b,
      elements: [{ role: "driven", type: "driven", name: "Biquad", x: b.S, y: 0, L: b.side, d: WIRE.d, material: WIRE.material }],
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the reflector the mast's middle is: where the mount's clamp holds the arm's tail. */
  function mastAt(design) {
    const off = YS.mastBehind ? YS.mastBehind(design.mast.d) : 65.9 + (design.mast.d - 25.4) * 0.5;
    return Math.round((off + REFL_IN) * 10) / 10;
  }

  /** The design as the solver sees it: the two diamonds, each fed alike, every reflector rod, and the mast. */
  function toSolver(design) {
    const b = design.biquad, e = design.elements[0], a2 = e.d / 2 / Math.SQRT2;
    const loop = (sg) => ({ x: b.S, L: b.side, d: e.d, material: e.material || WIRE.material, fold: { path: [[b.S, sg * a2, 0]].concat(diamond(b, sg, a2)), radius: b.radius, runA: a2 } });
    const up = { shift: 0 };      // a rod off the boom's line needs the general solver
    const elements = [loop(1), loop(-1)].concat(rodsOf(b).map((y) => ({ x: 0, y, L: b.H, d: ROD.d, material: ROD.material, crook: up })));
    const s = { f0: design.f0, feed: 0, feeds: [0, 1], gap: design.gap, z0: design.z0, material: design.material, elements,
      feedWire: 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 0 };
    if (design.mast && design.mast.on && design.mast.d > 0) {
      const len = design.mast.length || MAST.length;
      s.extra = [{ x: -design.mast.behind, y: 0, L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /** A polyline's length with each bend rounded to radius r (corners where it turns), mm. */
  function bentLength(P, r) {
    let L = 0;
    for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
    for (let i = 1; i + 1 < P.length; i++) {
      const a = P[i - 1], c = P[i], n = P[i + 1], u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [n[0] - c[0], n[1] - c[1], n[2] - c[2]];
      const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.hypot(...u) / Math.hypot(...v), th = Math.acos(Math.max(-1, Math.min(1, cos)));
      if (th > 1e-6) L -= 2 * r * Math.tan(th / 2) - r * th;
    }
    return L;
  }

  /** A polyline with each bend rounded to radius r as a true arc of n chords: the wire's centerline as bent, for the parts and tests. */
  function bentPath(P, r, n) {
    const out = [P[0]], m = n || 8;
    for (let i = 1; i + 1 < P.length; i++) {
      const A = P[i - 1], C = P[i], N = P[i + 1], sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], unit = (v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
      const ui = unit(sub(C, A)), uo = unit(sub(N, C)), cos = ui[0] * uo[0] + ui[1] * uo[1] + ui[2] * uo[2], th = Math.acos(Math.max(-1, Math.min(1, cos)));
      if (th < 1e-6 || !(r > 0)) { out.push(C); continue; }
      const tl = r * Math.tan(th / 2), t1 = C.map((c, k) => c - ui[k] * tl);
      // the arc's centre: from t1, toward the inside of the bend
      const nrm = unit(sub(uo, ui)), toC = unit(nrm.map((v, k) => v - (nrm[0] * ui[0] + nrm[1] * ui[1] + nrm[2] * ui[2]) * ui[k])), cen = t1.map((c, k) => c + toC[k] * r);
      for (let j = 0; j <= m; j++) { const a = th * j / m; out.push(cen.map((c, k) => c - toC[k] * r * Math.cos(a) + ui[k] * r * Math.sin(a))); }
    }
    out.push(P[P.length - 1]);
    return out;
  }

  /**
   * The wire to cut for each diamond, mm. Flat: both alike, from the middle of the window round to the middle again (the two
   * pieces' ends butt there, soldered to the coax). Upright: one diamond carries the feed's two stubs down through the arm to
   * the gap; the other ends at the arm's faces, soldered onto the stubs there.
   */
  function pieces(design) {
    const b = design.biquad, g = design.gap / 2, r = b.radius;
    const whole = diamond(b, 1, 0);
    if (b.feed === "flat") return [{ name: "Diamond", count: 2, L: bentLength(whole, r), note: `${b.side} mm sides; its two ends ${2 * b.t} mm apart, level into the arm, ${b.u} mm out from the middle` }];
    const withStubs = [[b.S, 0, g]].concat(whole, [[b.S, 0, -g]]);
    return [
      { name: "Diamond with the stubs", count: 1, L: bentLength(withStubs, r), note: `${b.side} mm sides; its ends run on down through the arm's holes to the window, ${design.gap} mm apart` },
      { name: "Diamond", count: 1, L: bentLength(whole, r), note: `${b.side} mm sides; its ends soldered onto the other's stubs at the arm's top and bottom faces` },
    ];
  }

  /** For the 3D view: the two diamonds as wire, the rods, the arm and post as bars, and the mast. */
  function shape(design) {
    const b = design.biquad, h = b.H / 2, wires = [];
    for (const sg of [1, -1]) wires.push({ pts: diamond(b, sg, 0), d: design.elements[0].d, driven: true });
    if (b.feed === "upright") for (const s of [1, -1]) wires.push({ pts: [[b.S, 0, s * design.gap / 2], [b.S, 0, s * b.t]], d: design.elements[0].d, driven: true });
    for (const y of rodsOf(b)) wires.push({ pts: [[0, y, -h], [0, y, h]], d: ROD.d });
    const ys = rodsOf(b), out = Math.max(...ys);
    const bars = [[[-REFL_IN - 30, 0, 0], [b.S, 0, 0]], [[0, 0, -h], [0, 0, h]]];
    for (const z of [-h + 7, h - 7]) bars.push([[0, -out - 8, z], [0, out + 8, z]]);
    return { wires, bars, mast: design.mast && design.mast.on ? { x: -design.mast.behind, y: 0, d: design.mast.d, length: design.mast.length || MAST.length } : null, centre: [b.S / 2, 0] };
  }

  /** The cut list's rows: the diamonds' wire and the reflector's rods. */
  function cutRows(design) {
    const b = design.biquad, n = rodsOf(b).length, r1 = (v) => Math.round(v * 10) / 10;
    return pieces(design).map((p) => ({ role: "driven", name: p.name, count: p.count, L: r1(p.L), side: b.side, d: WIRE.d, material: WIRE.material, note: p.note }))
      .concat([{ role: "reflector", name: "Reflector rods", count: n, L: b.H, d: ROD.d, material: ROD.material, note: `${n / 2} each side, ${b.sp} mm apart, the middle two ${b.sp} mm apart either side of the post` }]);
  }

  YS.biquad = { F_REF, WIRE, ROD, RADIUS, REFL_IN, MAST, FEEDS, SIZES, PRESETS, isBiquad, rodsOf, diamond, make, mastAt, toSolver, bentLength, bentPath, pieces, shape, cutRows };
  YS.kindModels = YS.kindModels || {};
  YS.kindModels.biquad = { toSolver, shape };
})(typeof self !== "undefined" ? self : globalThis);
