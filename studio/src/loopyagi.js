/*
 * Yagi Studio: the loop Yagi (experimental: designed on the computer, not built or swept). The owner's ask, 2026-12-10.
 *
 * A Yagi whose elements are square loops of wire about a wavelength round instead of half-wave rods: a reflector loop, the
 * fed loop, and directors, each a little smaller than the one before (as a quad beam's; W. Orr and S. Cowan, "All About Cubical
 * Quad Antennas"). A loop has two upright sides in step, so it gains about a dB over a rod, and a loop Yagi gains about as
 * much as a rod Yagi on a boom about a quarter shorter; its feed is near 50 ohm with no match. Fed in the middle of an upright
 * side, it's vertically polarized, as the nodes are.
 *
 * The owner's choices (2026-12-10): any count from 2 to 8 loops, 4 by default, of 2 mm (12 AWG) copper wire; held side on, each
 * loop's near upright side through the boom where a Yagi's rod would be (parts.js: the tested boom, its holes, screws, solder
 * window, coax tunnel and tail, so every mount fits), the loop standing out to the screws' side (-y), away from the coax's
 * groove (+y). The fed loop's ends meet in the solder window, as a Yagi's driven element's halves do; every other loop's two ends
 * meet in the middle of its far side, joined in a short brass sleeve. Each loop is bent round a printed former, its corners round:
 * the radius changes the tuning a lot (4 mm against 8 moves the feed's reactance about 25 ohm), so the model has it.
 *
 * Each count's sizes (the loops' sides and spacings) were tuned in Yagi Studio's general solver (crooked.js: buildFolded's
 * loops, checked against nec2++ by tests/loopyagi.js) for the worst of four masts behind the reflector where the mount holds
 * them (none, 25.4, 42, 48.3 mm steel), as the Moxon and the corner reflector were, on a boom of a set length for each count;
 * tests/loopyagi_presets.js tunes them.
 *
 * A loop's side L is centre to centre of the wire, along the upright side through the boom (its "rod"); all loops are square.
 * At another frequency the sizes are scaled by 910.525 / f0, the wire kept, which is close, not tuned. Millimetres; forward +x
 * along the boom from the reflector, up +z.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                       // MHz the presets were tuned at
  const WIRE = { d: 2.05, material: "copper", name: "2 mm (12 AWG) copper wire" };   // the loops' wire
  const RADIUS = 4;                            // mm: each corner's radius on the wire's centerline (the former's corner 3 mm, plus half the wire)
  const SIDE = -1;                             // the loops stand out to -y, the screws' side
  const COUNTS = [2, 3, 4, 5, 6, 7, 8];        // the counts offered (the owner's choice)
  const BOOM = { 2: 50, 3: 120, 4: 200, 5: 290, 6: 379, 7: 470, 8: 560 };   // mm from the reflector to the last loop, for each count: about 90 mm a director, as the 4- and 6-loop studies found good
  const JOIN = { sleeve: 12 };                 // mm: the brass sleeve joining a loop's ends at the middle of its far side
  const MAST = { top: 100, length: 1900 };     // mm: the mast's top above the boom, its length (as the Moxon's)
  /* Each count's loops' sides (reflector, fed loop, directors) and spacings, mm, and what they give (written by tests/loopyagi_presets.js). */
  const PRESETS = /*PRESETS*/{"2":{"sides":[91.58,83.41],"sp":[34.46],"gain":7.93,"fb":22.1,"swrBand":1.53,"swr15":[903,917],"noMast":{"gain":7.64,"fb":15.9,"swrBand":1.56},"worstGain":7.64,"worstSwr":1.79},"3":{"sides":[92.01,87.09,79.79],"sp":[57.98,62.02],"gain":9.42,"fb":32.8,"swrBand":1.3,"swr15":[898.6407999999999,923],"noMast":{"gain":9.28,"fb":28.1,"swrBand":1.29},"worstGain":9.28,"worstSwr":1.48},"4":{"sides":[93,85.85,85.32,82.42],"sp":[57.83,80.44,61.73],"gain":10.86,"fb":23.3,"swrBand":1.34,"swr15":[895,923],"noMast":{"gain":10.79,"fb":22.6,"swrBand":1.32},"worstGain":10.79,"worstSwr":1.43},"5":{"sides":[91.92,86.25,84.16,85.62,82.49],"sp":[50.4,80.55,88.43,70.62],"gain":12.07,"fb":24.9,"swrBand":1.12,"swr15":[897,923],"noMast":{"gain":11.94,"fb":26.2,"swrBand":1.13},"worstGain":11.94,"worstSwr":1.39},"6":{"sides":[91.85,86.61,84.64,84.12,85.31,80.88],"sp":[52.07,74.01,86.02,91.85,75.06],"gain":12.62,"fb":32.3,"swrBand":1.37,"swr15":[897,927],"noMast":{"gain":12.52,"fb":28.3,"swrBand":1.4},"worstGain":12.52,"worstSwr":1.41},"7":{"sides":[92.23,86.12,84.32,83.99,82.32,83.04,80.19],"sp":[51.09,78.04,88.12,87.48,93.68,71.58],"gain":13.24,"fb":25.1,"swrBand":1.2,"swr15":[897,923],"noMast":{"gain":13.12,"fb":26.8,"swrBand":1.19},"worstGain":13.12,"worstSwr":1.4},"8":{"sides":[91.8,86.65,84.59,84.04,82.73,81.04,83.11,80.71],"sp":[53.96,74.57,82.42,96.57,89.47,90.98,72.02],"gain":13.76,"fb":29.6,"swrBand":1.37,"swr15":[897,925],"noMast":{"gain":13.67,"fb":33.7,"swrBand":1.39},"worstGain":13.67,"worstSwr":1.39}}/*END*/;

  const isLoop = (d) => !!d && d.kind === "loopyagi";
  const names = (n) => Array.from({ length: n }, (_, i) => (i === 0 ? "R" : i === 1 ? "DE" : "D" + (i - 1)));

  /** A loop's wire length to cut, mm, on its centerline: four sides with round corners; the fed loop less its gap. */
  function wireLength(L, r, gap) {
    return 4 * L - 8 * r + 2 * Math.PI * r - (gap || 0);
  }

  /** A loop Yagi of n loops at the network's frequency, from its count's preset. */
  function make(o) {
    const n = COUNTS.includes(+o.n) ? +o.n : 4, p = PRESETS[n];
    if (!p) throw new Error(`No tuned loop Yagi of ${n} loops.`);
    const f0 = o.f0 || F_REF, k = F_REF / f0, r1 = (v) => Math.round(v * 10) / 10, nm = names(n);
    let x = 0;
    const elements = p.sides.map((L, i) => {
      if (i > 0) x += p.sp[i - 1] * k;
      return { role: i === 0 ? "reflector" : i === 1 ? "driven" : "director", type: i === 0 ? "reflector" : i === 1 ? "driven" : "director", name: nm[i], x: r1(x), L: r1(L * k), d: WIRE.d, material: WIRE.material };
    });
    const d = {
      kind: "loopyagi", name: o.name || `Loop Yagi, ${n} loops, ${Math.round(f0)} MHz`, f0,
      band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: 3, z0: 50, material: WIRE.material, polarization: "vertical", endCap: true, hairpin: null,
      mast: { on: o.mastD !== 0, d: o.mastD || 42, behind: 0, length: MAST.length },
      loop: { n, radius: r1(RADIUS * Math.min(1, k)), side: SIDE, scaledFrom: k === 1 ? null : F_REF }, elements,
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the reflector the mast's middle is: where the mount's clamp holds the boom's tail, as a Yagi's. */
  function mastAt(design) {
    return Math.round((YS.mastBehindRod ? YS.mastBehindRod(design.mast.d) : 75.9 + (design.mast.d - 25.4) * 0.5) * 10) / 10;
  }

  /** The design as the solver sees it: each loop closed, its near side on the boom's line, the fed loop fed there; the mast. */
  function toSolver(design) {
    const lp = design.loop, side = lp.side || SIDE;
    const elements = design.elements.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material || WIRE.material, fold: { along: "y", gap: side * e.L, at: 0, radius: lp.radius } }));
    const s = { f0: design.f0, feed: design.elements.findIndex((e) => e.type === "driven"), gap: design.gap, z0: design.z0, material: design.material, elements,
      feedWire: 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 0 };
    if (design.mast && design.mast.on && design.mast.d > 0) {
      const len = design.mast.length || MAST.length;
      s.extra = [{ x: -design.mast.behind, y: 0, L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /** A loop's centerline as points (fed side's middle first, round corners as short chords), for the 3D view and the parts. */
  function loopPath(e, r, side, steps) {
    const h = e.L / 2, w = side * e.L, x = e.x, n = steps || 6, out = [];
    const C = [[0, h], [w, h], [w, -h], [0, -h]], all = [[0, 0], ...C, [0, 0]];
    out.push([x, 0, 0]);
    for (let c = 1; c <= 4; c++) {
      const P = all[c], a = all[c - 1], b = all[c + 1], len = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
      const ui = [(P[0] - a[0]) / len(P, a), (P[1] - a[1]) / len(P, a)], uo = [(b[0] - P[0]) / len(b, P), (b[1] - P[1]) / len(b, P)];
      if (!(r > 0)) { out.push([x, P[0], P[1]]); continue; }
      const t1 = [P[0] - ui[0] * r, P[1] - ui[1] * r], cen = [t1[0] + uo[0] * r, t1[1] + uo[1] * r];
      for (let i = 0; i <= n; i++) {
        const t = i / n * Math.PI / 2;
        out.push([x, cen[0] - uo[0] * r * Math.cos(t) + ui[0] * r * Math.sin(t), cen[1] - uo[1] * r * Math.cos(t) + ui[1] * r * Math.sin(t)]);
      }
    }
    out.push([x, 0, 0]);
    return out;
  }

  /** For the 3D view: each loop as wire (the fed one split at its gap), the boom as a bar, and the mast. */
  function shape(design) {
    const lp = design.loop, side = lp.side || SIDE, g = design.gap / 2, wires = [];
    for (const e of design.elements) {
      const pts = loopPath(e, lp.radius, side);
      if (e.type === "driven") { pts[0] = [e.x, 0, g]; pts[pts.length - 1] = [e.x, 0, -g]; }
      wires.push({ pts, d: e.d, driven: e.type === "driven" });
    }
    const last = design.elements[design.elements.length - 1];
    return { wires, bars: [[[-40, 0, 0], [last.x + 10, 0, 0]]], mast: design.mast && design.mast.on ? { x: -design.mast.behind, y: 0, d: design.mast.d, length: design.mast.length || MAST.length } : null,
      centre: [last.x / 2, side * design.elements[0].L / 2] };
  }

  /** The cut list's rows: each loop's wire, longest first. */
  function cutRows(design) {
    const r = design.loop.radius;
    return design.elements.map((e) => ({ role: e.role, name: e.name, count: 1, L: Math.round(wireLength(e.L, r, e.type === "driven" ? design.gap : 0) * 10) / 10, side: e.L, d: e.d, material: e.material,
      note: e.type === "driven" ? `${e.L} mm square, its ends ${design.gap} mm apart in the boom's solder window` : `${e.L} mm square, its ends butted in a ${JOIN.sleeve} mm brass sleeve at the middle of its far side` }));
  }

  YS.loopyagi = { F_REF, WIRE, RADIUS, SIDE, COUNTS, BOOM, JOIN, MAST, PRESETS, isLoop, names, wireLength, make, mastAt, toSolver, loopPath, shape, cutRows };
  YS.kindModels = YS.kindModels || {};
  YS.kindModels.loopyagi = { toSolver, shape };
})(typeof self !== "undefined" ? self : globalThis);
