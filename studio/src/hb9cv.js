/*
 * Yagi Studio: the HB9CV (experimental: designed on the computer, not built or swept). The owner's ask, 2026-12-10/11.
 *
 * Two rods both fed, a short distance apart, the coax at the front one and a crossed line from there to the rear one (R.
 * Baumgartner, HB9CV, 1960s): the crossing and the line's length put the rear rod's current about 135 to 225 degrees round
 * from the front's, so the two add forward and cancel behind, as a Yagi's driven element and reflector do but with both fed.
 * The beam points toward the front (fed) rod. The rear rod is the longer.
 *
 * Measured first (2026-12-11, nec2++ and then this app's solver): the line has to be low impedance, about 50 to 60 ohm. A
 * two-wire line in air (200 to 300 ohm, as the classic drawings show) gave about 4 dBi and 6 dB F/B, a 50 ohm line about 6.5 dBi
 * and 15 to 25 dB. So the line is a short piece of RG178 (the owner has it), crossed: its center conductor to the front rod's
 * upper half and the rear rod's LOWER half, its braid to the other two. Tuned so, the feed comes out near 50 ohm with no match.
 *
 * The model: crooked.js's phasing (design.phasing): each rod solved fed alone gives the antenna's 2 x 2 admittance matrix, and
 * the line's equations (ideal coax, its loss included) join them. Checked against nec2++'s TL card on thin wire by
 * tests/hb9cv.js. Not modeled: current on the line's braid outside, the coax's leads in the gaps, the boom's plastic.
 *
 * The owner's choices (2026-12-11): include it, though it gains no more than the Moxon; on the tested Yagi boom, both rods
 * through it as a Yagi's driven element is (two halves into a solder window), the line inside the boom from window to window.
 * The presets were tuned in this app's solver for the worst of four masts where the mount holds them (none, 25.4, 42, 48.3 mm
 * steel), as the Moxon, corner reflector, loop Yagi and biquad were (tests/hb9cv_presets.js).
 *
 * Millimetres; forward +x along the boom from the rear rod, up +z. A rod's L is tip to tip, its gap in the middle.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                        // MHz the presets were tuned at
  const ROD = { d: 3.175, material: "brass", name: "1/8 in (3.175 mm) brass rod" };
  const LINE = { name: "RG178", z0: 50, vf: 0.69, loss: 1.4, od: 1.8, lead: 3 };   // the phasing line: ohm, velocity factor, dB/m near 900 MHz, mm across, the most lead each end, mm
  const GAP = 3;                                // mm: each rod's gap
  const MAST = { top: 100, length: 1900 };      // mm: the mast's top above the boom, its length (as the Moxon's)
  /* The rods' lengths, their spacing and the line's length gap to gap, mm, and what they give (written by tests/hb9cv_presets.js). */
  const PRESETS = /*PRESETS*/{"std":{"Lr":189,"Lf":148.8,"s":35.8,"line":48.4,"gain":6.24,"fb":16.3,"swrBand":1.25,"swr15":[895,923],"noMast":{"gain":6.35,"fb":15.7,"swrBand":1.25},"worstGain":6.23,"worstFb":15.7,"worstSwr":1.39}}/*END*/;

  const isHb9cv = (d) => !!d && d.kind === "hb9cv";

  /** An HB9CV at the network's frequency, from the preset (scaled by F_REF / f0 if it's another, the rods and line kept). */
  function make(o) {
    const p = PRESETS.std, f0 = o.f0 || F_REF, k = F_REF / f0, r1 = (v) => Math.round(v * 10) / 10;
    const d = {
      kind: "hb9cv", name: o.name || `HB9CV, ${Math.round(f0)} MHz`, f0,
      band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: GAP, z0: 50, material: ROD.material, polarization: "vertical", endCap: true, hairpin: null,
      mast: { on: o.mastD !== 0, d: o.mastD || 42, behind: 0, length: MAST.length },
      hb9cv: { line: r1(p.line * k), scaledFrom: k === 1 ? null : F_REF },
      elements: [
        { role: "rear", type: "reflector", split: true, name: "Rear", x: 0, L: r1(p.Lr * k), d: ROD.d, material: ROD.material },
        { role: "driven", type: "driven", name: "Front", x: r1(p.s * k), L: r1(p.Lf * k), d: ROD.d, material: ROD.material },
      ],
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the rear rod the mast's middle is: where the mount's clamp holds the boom's tail, as a Yagi's. */
  function mastAt(design) {
    return Math.round((YS.mastBehindRod ? YS.mastBehindRod(design.mast.d, 14) : 79.9 + (design.mast.d - 25.4) * 0.5) * 10) / 10;
  }

  /** The design as the solver sees it: two straight rods, the front fed, the line to the rear; the mast. */
  function toSolver(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x);
    const s = { f0: design.f0, feed: 1, gap: design.gap, z0: design.z0, material: design.material, endCap: design.endCap,
      elements: els.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material || ROD.material })),
      phasing: { to: 0, z0: LINE.z0, vf: LINE.vf, loss: LINE.loss, length: design.hb9cv.line, crossed: true },
      feedWire: 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 0 };
    if (design.mast && design.mast.on && design.mast.d > 0) {
      const len = design.mast.length || MAST.length;
      s.extra = [{ x: els[0].x - design.mast.behind, y: 0, L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /** For the 3D view: the four half rods, the line (crossed, above the middle), the boom and the mast. */
  function shape(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x), g = design.gap / 2, wires = [];
    for (const e of els) for (const sg of [1, -1]) wires.push({ pts: [[e.x, 0, sg * g], [e.x, 0, sg * e.L / 2]], d: e.d, driven: e.type === "driven" });
    const [r, f] = els, up = 4.5;
    wires.push({ pts: [[r.x, 0, -g], [r.x + 4, 0, up], [f.x - 4, 0, up], [f.x, 0, g]], d: LINE.od, line: true });
    return { wires, bars: [[[-40, 0, 0], [f.x + 10, 0, 0]]], mast: design.mast && design.mast.on ? { x: r.x - design.mast.behind, y: 0, d: design.mast.d, length: design.mast.length || MAST.length } : null,
      centre: [(r.x + f.x) / 2, 0] };
  }

  /** The cut list's rows: each rod's two halves, and the line. */
  function cutRows(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x), half = (e) => Math.round((e.L - design.gap) / 2 * 10) / 10;
    const ln = design.hb9cv.line, braid = Math.round((ln - 2 * LINE.lead) * 10) / 10;
    return els.map((e, i) => ({ role: i ? "driven" : "rear", name: i ? "Front rod" : "Rear rod", count: 2, L: half(e), d: e.d, material: e.material,
      note: `the two halves of the ${e.L} mm ${i ? "front (fed)" : "rear"} rod, ${design.gap} mm apart in its window` }))
      .concat([{ role: "line", name: "Phasing line", count: 1, L: ln, d: LINE.od, material: LINE.name,
        note: `${ln} mm from gap to gap: ${braid} mm of jacket and braid and no more than ${LINE.lead} mm of lead each end, crossed` }]);
  }

  YS.hb9cv = { F_REF, ROD, LINE, GAP, MAST, PRESETS, isHb9cv, make, mastAt, toSolver, shape, cutRows };
  YS.kindModels = YS.kindModels || {};
  YS.kindModels.hb9cv = { toSolver, shape };
})(typeof self !== "undefined" ? self : globalThis);
