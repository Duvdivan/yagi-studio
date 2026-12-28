/*
 * Yagi Studio: the corner reflector (experimental: designed on the computer, not built or swept). The owner's ask, 2026-12-10.
 *
 * A half-wave dipole in front of two flat reflectors that meet at a 90 degree corner, the dipole on the corner's centre line
 * S from its vertex. Each reflector is a row of upright rods, close enough together (25 mm, under a tenth of a wavelength) to
 * act as a sheet for a vertical wave, so it needs no sheet metal: 1/8 in brass rods in printed rails. The corner's two
 * images of the dipole add in front of it, giving about 9 to 10 dBi with a very deep null behind, and the feed stays near
 * 50 ohm over a wide band, so it needs no match and forgives build errors better than a Yagi (J. D. Kraus, "The corner-
 * reflector antenna", Proc. IRE 28, 1940; and Kraus, "Antennas", ch. 12).
 *
 * Two sizes (the owner's choice, 2026-12-10: both): one wavelength sides (330 mm, rods 300 mm tall, about 10 dBi) and 0.7
 * wavelength sides (230 mm, rods 250 mm, about 9 dBi). The rods' spacing and height and the sides' length are set; the
 * dipole's length and its distance from the vertex were tuned in Yagi Studio's general solver (crooked.js: rods off the
 * boom's line) for the worst of four masts behind the vertex where the mount holds them (none, 25.4, 42, 48.3 mm steel),
 * as the Moxon was. The corner shields the mast, so it hardly matters to this one. tests/corner.js checks the solver against
 * nec2++ on thin wire and the presets' figures; tests/corner_presets.js tunes them.
 *
 * Frame: the dipole stands at the tip of a plain arm, the vertical dipole's (parts.js: the tested tail, coax tunnel and solder
 * window), which runs back through the vertex to the mount; a printed post stands up and down from the arm at the vertex, and
 * the rails that hold each reflector's rods plug into its ends (corner-parts.js). Millimetres; forward +x, up +z; the vertex
 * at the origin.
 *
 * At another frequency the sizes are scaled by 910.525 / f0, the rods kept, which is close, not tuned.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                     // MHz the presets were tuned at
  const MAST = { top: 100, length: 1900 };   // mm: the mast's top above the arm, its length (as the Moxon's)
  const ROD = { d: 3.175, material: "brass" };   // the reflector's rods: 1/8 in brass
  const VERTEX_IN = 16;                      // mm the vertex stands ahead of the arm's start, the mount's socket's mouth behind it (corner-parts.js)
  const SIZES = {
    big: { name: "One wavelength sides", side: 330, rodLen: 300, sp: 25, angle: 90, what: "330 mm sides, its rods 300 mm tall: about 470 mm across the front." },
    small: { name: "0.7 wavelength sides", side: 230, rodLen: 250, sp: 25, angle: 90, what: "230 mm sides, its rods 250 mm tall: about 330 mm across the front, about a dB less gain." },
  };
  /* The dipole's length Ld and distance S from the vertex, mm, its rod's size dd, and what they give (written by tests/corner_presets.js). */
  const PRESETS = /*PRESETS*/{"big":{"Ld":138.1,"S":103.65,"dd":3.175,"gain":10.24,"fb":40.3,"swrBand":1.14,"swr15":[895,927],"noMast":{"gain":10.23,"fb":38.4,"swrBand":1.14},"worstGain":10.23,"worstSwr":1.22},"small":{"Ld":137.56,"S":106.05,"dd":3.175,"gain":9.18,"fb":41,"swrBand":1.14,"swr15":[895,927],"noMast":{"gain":9.17,"fb":36.6,"swrBand":1.14},"worstGain":9.17,"worstSwr":1.23}}/*END*/;

  const isCorner = (d) => !!d && d.kind === "corner";

  /** The reflector's rods, mm: their places (x, y) along each side from the vertex, one rod every sp, none at the vertex itself. */
  function rodsOf(c) {
    const h = c.angle / 2 * Math.PI / 180, out = [];
    for (const s of [-1, 1]) for (let i = 1; i * c.sp <= c.side + 1e-6; i++) out.push({ x: i * c.sp * Math.cos(h), y: s * i * c.sp * Math.sin(h), side: s, i });
    return out;
  }

  /** The dipole as the design's one element: driven, upright, S ahead of the vertex. */
  function elementsOf(c) {
    const r1 = (v) => Math.round(v * 10) / 10;
    return [{ role: "driven", type: "driven", name: "Dipole", x: r1(c.S), y: 0, L: r1(c.Ld), d: c.dd, material: "brass" }];
  }

  /** A corner reflector at the network's frequency, from its size's preset. */
  function make(o) {
    const size = SIZES[o.size] ? o.size : "big", z = SIZES[size], p = PRESETS[size];
    if (!p) throw new Error(`No tuned corner reflector for ${size}.`);
    const f0 = o.f0 || F_REF, k = F_REF / f0;
    const r2 = (v) => Math.round(v * 100) / 100;
    const c = { size, side: r2(z.side * k), rodLen: r2(z.rodLen * k), sp: r2(z.sp * k), angle: z.angle, S: r2(p.S * k), Ld: r2(p.Ld * k), dd: p.dd, scaledFrom: k === 1 ? null : F_REF };
    const d = {
      kind: "corner", name: o.name || `Corner reflector, ${z.name.toLowerCase()}, ${Math.round(f0)} MHz`, f0,
      band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: 3, z0: 50, material: "brass", polarization: "vertical", endCap: true, hairpin: null,
      mast: { on: o.mastD !== 0, d: o.mastD || 42, behind: 0, length: MAST.length },
      corner: c, elements: elementsOf(c),
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the vertex the mast's middle is: where the mount's clamp holds the arm's tail. */
  function mastAt(design) {
    const off = YS.mastBehind ? YS.mastBehind(design.mast.d) : 65.9 + (design.mast.d - 25.4) * 0.5;
    return Math.round((off + VERTEX_IN) * 10) / 10;
  }

  /** The design as the solver sees it: the dipole, fed in its middle, and every reflector rod, all upright, and the mast. */
  function toSolver(design) {
    const c = design.corner, e = design.elements[0];
    const up = { shift: 0 };      // a rod off the boom's line needs the general solver (solver.js isCrooked)
    const elements = [{ x: e.x, y: 0, L: e.L, d: e.d, material: e.material || "brass", crook: up }]
      .concat(rodsOf(c).map((r) => ({ x: r.x, y: r.y, L: c.rodLen, d: ROD.d, material: ROD.material, crook: up })));
    const s = { f0: design.f0, feed: 0, gap: design.gap, z0: design.z0, material: design.material, elements,
      feedWire: 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 0 };
    if (design.mast && design.mast.on && design.mast.d > 0) {
      const len = design.mast.length || MAST.length;
      s.extra = [{ x: -design.mast.behind, y: 0, L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /** For the 3D view: the dipole, the rods, the arm and the post as bars, and the mast. */
  function shape(design) {
    const c = design.corner, e = design.elements[0], h = c.rodLen / 2, g = design.gap / 2;
    const wires = [{ pts: [[e.x, 0, g], [e.x, 0, e.L / 2]], d: e.d, driven: true }, { pts: [[e.x, 0, -e.L / 2], [e.x, 0, -g]], d: e.d, driven: true }]
      .concat(rodsOf(c).map((r) => ({ pts: [[r.x, r.y, -h], [r.x, r.y, h]], d: ROD.d })));
    const ends = rodsOf(c).filter((r) => r.i * c.sp + c.sp > c.side + 1e-6);
    const bars = [[[-VERTEX_IN - 30, 0, 0], [e.x, 0, 0]], [[0, 0, -h], [0, 0, h]]];
    for (const r of ends) for (const z of [-h, h]) bars.push([[0, 0, z], [r.x, r.y, z]]);
    return { wires, bars, mast: design.mast && design.mast.on ? { x: -design.mast.behind, y: 0, d: design.mast.d, length: design.mast.length || MAST.length } : null, centre: [c.side * Math.cos(c.angle / 2 * Math.PI / 180) / 2, 0] };
  }

  /** The cut list's rows: the dipole's two halves and the reflector's rods. */
  function cutRows(design) {
    const c = design.corner, e = design.elements[0], n = rodsOf(c).length;
    return [
      { role: "driven", name: "Dipole", count: 2, L: (e.L - design.gap) / 2, d: e.d, material: e.material, note: `two halves, ${design.gap} mm apart: ${e.L} mm tip to tip` },
      { role: "reflector", name: "Reflector rods", count: n, L: c.rodLen, d: ROD.d, material: ROD.material, note: `${n / 2} on each side, every ${c.sp} mm from the vertex` },
    ];
  }

  YS.corner = { F_REF, SIZES, PRESETS, ROD, VERTEX_IN, MAST, isCorner, rodsOf, elementsOf, make, mastAt, toSolver, shape, cutRows };
  YS.kindModels = YS.kindModels || {};
  YS.kindModels.corner = { toSolver, shape };
})(typeof self !== "undefined" ? self : globalThis);
