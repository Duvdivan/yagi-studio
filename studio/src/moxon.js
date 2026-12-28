/*
 * Yagi Studio: the Moxon rectangle (experimental: designed on the computer, not built or swept). The owner's ask, 2026-12-09.
 *
 * Two elements, each bent into a C, their tips turned toward each other across a small gap: the driven element's short
 * tails (B) and the reflector's longer ones (D), C apart. The coupling across the gap makes the reflector work harder than a
 * Yagi's, so two rods give about 6 dBi with a deep null behind and a feed close to 50 ohm, with no match. Here it stands
 * vertical, as MeshCore and Meshtastic nodes are: each element upright through a short printed boom, bent past it, the
 * boom's tail on the DuvYagi's mounts. Sizes are on the drawn centerlines, as Cebik gives them: A the width corner to corner,
 * B and D each tail from the corner's line to its tip, C the gap between the tips (L. B. Cebik, W4RNL, "Moxon rectangles",
 * and his regression for them over wire size, used by AC6LA's MoxGen, which we start from).
 *
 * Two forms: 1/8 in (3.175 mm) brass rod, which stands on its own; and solid copper wire from 1.5 mm2 house cable (about
 * 1.38 mm), in a printed frame with a groove (the frame's plastic isn't in the model). Each corner is a round bend, its radius
 * on the centerline: a rod can't take a sharp corner, and the radius moves the match a lot (3 mm of radius moved R by 7 ohm
 * and F/B by 10 dB on a thin-wire test that nec2++ agrees with), so the design is tuned with it, and the build bends round a
 * former of that radius (moxon-parts.js).
 *
 * The rods were tuned in Yagi Studio's general solver (crooked.js: a bend radius, a 3 mm feed gap) for the worst case of four
 * masts behind the reflector where the boom's clamp holds them: none, 25.4, 42 and 48.3 mm steel. Tuned with only a 42 mm mast
 * the solver found 0.7 dB more, by using the mast as a reflector, but without one F/B fell to 12 dB, so the presets don't rely
 * on it. Goals: SWR 1.4 or better over the band and 4.6 MHz past each end, then gain at the radio, then F/B (counted to 25 dB).
 * tests/moxon.js checks the solver against nec2++ on thin wire and the presets' figures.
 *
 * At another frequency the sizes are scaled by 910.525 / f0, the rod, the wire and the bend radius kept, which is close, not tuned.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                     // MHz the presets were tuned at
  const MAST = { top: 100, length: 1900 };   // mm: the mast's top above the boom, its length (as the two-beam's)
  const FORMS = {
    rod: { name: "1/8 in brass rod", d: 3.175, material: "brass", what: "1/8 in (3.175 mm) brass rod, bent round the printed jig. It stands on its own from the boom and takes solder at the feed." },
    wire: { name: "Copper wire in a frame", d: 1.38, material: "copper", what: "Solid copper from 1.5 mm2 (about 15 AWG) house cable, stripped, pressed into a printed frame's groove. Light and cheap; the frame's plastic lowers its frequency a little, which the model leaves out." },
  };
  /* The tuned sizes, mm, on the centerlines, and what they give (written by tests/moxon_presets.js). */
  const PRESETS = /*PRESETS*/{"rod":{"A":119.01,"B":13.38,"C":8.64,"D":21.14,"r":5,"gain":6.49,"fb":25.3,"swrBand":1.27,"swr15":[895,927],"noMast":{"gain":6.22,"fb":22.1,"swrBand":1.28},"worstGain":6.22,"worstSwr":1.4},"wire":{"A":118.75,"B":15.3,"C":7.52,"D":21.8,"r":2,"gain":6.43,"fb":24.1,"swrBand":1.27,"swr15":[896,927],"noMast":{"gain":6.2,"fb":22.8,"swrBand":1.27},"worstGain":6.2,"worstSwr":1.4}}/*END*/;

  const isMoxon = (d) => !!d && d.kind === "moxon";

  /** The two elements, along x: the reflector behind at -H, the driven element ahead at +H, H half the depth. */
  function elementsOf(m, form) {
    const H = (m.B + m.C + m.D) / 2, cut = 2 * (2 - Math.PI / 2) * m.r, f = FORMS[form];
    const r1 = (v) => Math.round(v * 10) / 10;
    return [
      { role: "reflector", type: "reflector", name: "Reflector", x: r1(-H), L: r1(m.A + 2 * m.D - cut), d: f.d, material: f.material },
      { role: "driven", type: "driven", name: "Driven", x: r1(H), L: r1(m.A + 2 * m.B - cut), d: f.d, material: f.material },
    ];
  }

  /** A Moxon at the network's frequency, from its form's preset. */
  function make(o) {
    const form = FORMS[o.form] ? o.form : "rod", p = PRESETS[form];
    if (!p) throw new Error(`No tuned Moxon for ${form}.`);
    const f0 = o.f0 || F_REF, k = F_REF / f0;
    const m = { A: p.A * k, B: p.B * k, C: p.C * k, D: p.D * k, r: p.r };
    const r2 = (v) => Math.round(v * 100) / 100;
    const d = {
      kind: "moxon", name: o.name || `Moxon, ${FORMS[form].name.toLowerCase()}, ${Math.round(f0)} MHz`, f0,
      band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: 3, z0: 50, material: FORMS[form].material, polarization: "vertical", endCap: true, hairpin: null,
      mast: { on: o.mastD !== 0, d: o.mastD || 42, behind: 0, length: MAST.length },
      moxon: { form, A: r2(m.A), B: r2(m.B), C: r2(m.C), D: r2(m.D), r: m.r, scaledFrom: k === 1 ? null : F_REF },
      elements: elementsOf(m, form),
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the reflector the mast's middle is: where the boom's mast clamp holds it. */
  function mastAt(design) {
    const off = YS.mastBehindRod ? YS.mastBehindRod(design.mast.d) : 75.9 + (design.mast.d - 25.4) * 0.5;
    return Math.round(off * 10) / 10;
  }

  /** The sizes as built: the preset's, with any offsets the Tune tab or the person gave (each tail, the gap). */
  const sizes = (design) => design.moxon;

  /** The design as the solver sees it: two bent rods, the driven one fed in its middle, and the mast if it's on. */
  function toSolver(design) {
    const m = sizes(design), els = design.elements.slice().sort((a, b) => a.x - b.x);
    const wide = (e) => (e.A === undefined ? m.A : e.A);      // an element bent to a width of its own: one that came out off (kindtune.js)
    const bend = (az, A) => (m.r > 0 ? { deg: 90, az, from: A / 2 - m.r, radius: m.r } : { deg: 90, az, from: A / 2 });
    const elements = els.map((e) => ({ x: e.x, L: e.L, d: e.d, material: e.material || design.material,
      crook: { upper: bend(e.type === "reflector" ? 0 : 180, wide(e)), lower: bend(e.type === "reflector" ? 0 : 180, wide(e)) } }));
    const s = { f0: design.f0, feed: els.findIndex((e) => e.type === "driven"), gap: design.gap, z0: design.z0, material: design.material, elements,
      feedWire: 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 0, endCap: design.endCap === false ? 0 : undefined };
    if (s.endCap === undefined) delete s.endCap;
    if (design.mast && design.mast.on && design.mast.d > 0) {
      const len = design.mast.length || MAST.length;
      s.extra = [{ x: els[0].x - design.mast.behind, y: 0, L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /**
   * Each element as the cut list and the bending jig want it, mm: its cut length; where each bend starts, from the middle (the
   * rod is straight to there); each tail's straight run past the bend; and the tips' gap.
   */
  function cutRows(design) {
    const m = sizes(design), arc = Math.PI / 2 * m.r;
    return design.elements.slice().sort((a, b) => a.x - b.x).map((e) => {
      const tail = e.type === "reflector" ? m.D : m.B;
      return { role: e.role, name: e.name, L: e.L, d: e.d, material: e.material, tail, bendAt: m.A / 2 - m.r, arc, straight: tail - m.r,
        width: m.A, inner: m.r - e.d / 2 };
    });
  }

  /**
   * Where an element is at s mm along it from its middle (negative down), in the side view: { x, z, tx, tz }, its tangent
   * (tx, tz). Straight up to the bend, round the bend's arc, then along the tail toward the other element. For drawing.
   */
  function pointAt(design, e) {
    const m = sizes(design), r = m.r, from = m.A / 2 - r, arc = Math.PI / 2 * r, dir = e.type === "reflector" ? 1 : -1;
    return (s) => {
      const sg = s < 0 ? -1 : 1, u = Math.abs(s);
      if (u <= from) return { x: e.x, z: s, tx: 0, tz: 1 };
      if (r > 0 && u <= from + arc) {
        const t = (u - from) / r;
        return { x: e.x + dir * r * (1 - Math.cos(t)), z: sg * (from + r * Math.sin(t)), tx: dir * Math.sin(t), tz: sg * Math.cos(t) };
      }
      return { x: e.x + dir * (r + (u - from - arc)), z: sg * m.A / 2, tx: dir, tz: 0 };
    };
  }

  YS.moxon = { pointAt, F_REF, FORMS, PRESETS, MAST, isMoxon, elementsOf, make, mastAt, toSolver, cutRows, sizes };
})(typeof self !== "undefined" ? self : globalThis);
