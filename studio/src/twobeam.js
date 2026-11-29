/*
 * Yagi Studio: two-beam Yagis (experimental: designed on the computer, not built or swept).
 *
 * One driven element at a corner, two arms of three directors, their beams a set angle apart (180, 150, 120, 90 or 75
 * degrees), to link two places from one node. Optionally a reflector behind the corner ("centre") and a short rod in front
 * of it ("yellow" in the code, after the owner's sketch of 2026-11-28; shown as the centre director, as it's shorter than the
 * driven element and both beams share it: the owner asked for an industry name, 2026-11-29), both on the line halfway between the arms. The owner's study of
 * 2026-11-28/29: a straight boom with directors both ways (180) first, then bent and swung; each angle needs its own rods.
 *
 * Frame: z up the rods; arm A along +x, arm B at the angle T from it toward +y, the driven element at the origin; the
 * line halfway between them (the bisector) at T/2. The hub boom runs along the bisector: the centre reflector behind the
 * corner, the yellow rod ahead of it, and the tail behind both, to the mast. So the hub is an ordinary Yagi boom, and every
 * mount Yagi Studio makes for a boom's tail fits it (src/twobeam-parts.js).
 *
 * The rods were tuned in Yagi Studio's thick-rod solver (solver.js and crooked.js take rods at any x, y): the worst gain
 * toward both arms over 910.525 +- 3.5 MHz, SWR 1.5 or better through the best hairpin, rods at least 15 mm apart, with a
 * 1 1/4 in (42 mm) steel mast where the boom's mast clamp holds it, its top 100 mm above the boom. The mast is part of the
 * antenna here (it reflects): without it most designs lose 0.5 to 3 dB (noMast below). Started from nec2++ results and
 * re-tuned by tests/twobeam_tune.js; tests/twobeam_presets.js writes the figures below; the method is in PLAN.md.
 *
 * At another frequency the rods are scaled by 910.525 / f0, the rod diameters kept, which is close, not tuned.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const F_REF = 910.525;                     // MHz the presets were tuned at
  const ANGLES = [180, 150, 120, 90, 75];    // degrees between the beams
  const ARM = [66.3, 129.2, 214.0];          // mm: the directors' spacing from the corner (Bridge 7's), scaled by v[3]
  const AL = 3.0, BRASS = 3.175;             // mm: aluminium directors and reflector, a brass driven element (takes solder)
  const MAST = { top: 100, length: 1900, d: 42 };   // mm: the mast's top above the boom, its length, its default diameter
  const PIN = { spacing: 8, d: 1 };          // mm: the hairpin's legs apart, its wire
  const VERSIONS = {
    none: { name: "Arms only", what: "Three directors on each arm and the driven element in the corner." },
    bis: { name: "Reflector", what: "A reflector behind the corner, on the line halfway between the arms." },
    "bis+yel": { name: "Reflector + centre director", what: "A reflector behind the corner, and a centre director ahead of it, between the arms: a rod shorter than the driven element that both beams share." },
  };
  /* The tuned vectors: [A1/B1, A2/B2, A3/B3 lengths, spacing scale, driven length, (centre: distance, length), (yellow:
     distance, length)] in mm, and what they give at the solver's "fine" quality as the app makes them (worst gain toward each
     arm over +-3.5 MHz, dBd; the hairpin, mm, 0 for none; the worst SWR there; where SWR is 1.5 or better; the worst gain with
     no mast, and with 25.4 and 48.3 mm masts), written by tests/twobeam_presets.js. */
  const PRESETS = /*PRESETS*/{"75":{"none":{"v":[137.81,137.52,140.72,1.6,138.48],"worst":7.29,"pin":5.75,"swrBand":1.51,"swr15":[907,913.5],"noMast":4.4,"mast25":7.11,"mast48":7.35},"bis":{"v":[134.31,139.59,141.53,1.6,139.73,104.83,179.55],"worst":7.72,"pin":6.25,"swrBand":1.51,"swr15":[907.5,914.025],"noMast":7.25,"mast25":7.65,"mast48":7.73},"bis+yel":{"v":[124.54,140.16,141.51,1.6,141.19,107.77,162.58,93.05,119.38],"worst":7.85,"pin":5.75,"swrBand":1.52,"swr15":[907,913.5],"noMast":7.6,"mast25":7.81,"mast48":7.86}},"90":{"none":{"v":[142.4,142.19,143.68,1.2,159.33],"worst":7.38,"pin":0,"swrBand":1.57,"swr15":[908,914.025],"noMast":5.61,"mast25":7.15,"mast48":7.44},"bis":{"v":[140.37,142.42,144.1,1.21,152.22,22.39,172.23],"worst":7.51,"pin":0,"swrBand":1.68,"swr15":[906,913],"noMast":6.71,"mast25":7.36,"mast48":7.55},"bis+yel":{"v":[139.78,142.15,144.15,1.23,145.77,15.5,165.83,121.48,132.19],"worst":7.96,"pin":5.25,"swrBand":1.52,"swr15":[907.5,914.5],"noMast":7.32,"mast25":7.82,"mast48":8}},"120":{"none":{"v":[137.23,143.37,128.7,1.2,152.99],"worst":6.45,"pin":0,"swrBand":1.55,"swr15":[910.5,926],"noMast":5.06,"mast25":6.29,"mast48":6.49},"bis":{"v":[135.84,133.17,140.3,1.59,146.85,220,140.32],"worst":6.9,"pin":12,"swrBand":1.49,"swr15":[897.5,914.025],"noMast":6.08,"mast25":6.78,"mast48":6.93},"bis+yel":{"v":[131.2,148.46,126.38,1.06,149.08,15,199.58,220,138.49],"worst":6.84,"pin":0,"swrBand":1.38,"swr15":[905,920.5],"noMast":5.43,"mast25":6.65,"mast48":6.91}},"150":{"none":{"v":[143.35,138.38,142.85,1.3,158.37],"worst":7.24,"pin":0,"swrBand":1.42,"swr15":[906,914.5],"noMast":6.62,"mast25":7.22,"mast48":7.24},"bis":{"v":[144.58,137.75,143.39,1.28,157.49,158.69,199.71],"worst":7.87,"pin":0,"swrBand":1.54,"swr15":[901.5,913.5],"noMast":7.33,"mast25":7.74,"mast48":7.91},"bis+yel":{"v":[145.99,135.34,143.27,1.25,149.6,147.86,202.32,220,140.11],"worst":8.09,"pin":0,"swrBand":1.5,"swr15":[907,922],"noMast":7.54,"mast25":7.98,"mast48":8.13}},"180":{"none":{"v":[148.01,140.45,144.38,1.12,145.7],"worst":6.93,"pin":26,"swrBand":1.37,"swr15":[903.5,915],"noMast":7.88,"mast25":7.11,"mast48":6.88},"bis":{"v":[141.97,137.01,144.83,1.11,140.51,219.98,202.68],"worst":7.96,"pin":0,"swrBand":1.5,"swr15":[903,914.025],"noMast":8.03,"mast25":8.01,"mast48":7.94},"bis+yel":{"v":[142.06,137.36,145.64,1.09,138.8,219.89,202.63,179.37,102.83],"worst":7.96,"pin":0,"swrBand":1.37,"swr15":[905.5,915],"noMast":8.05,"mast25":8.02,"mast48":7.94}}}/*END*/;

  const isTwoBeam = (d) => !!d && d.kind === "twobeam";
  const parts = (version) => (version === "bis+yel" ? ["bis", "yel"] : version === "bis" ? ["bis"] : []);

  /** The rods for a tuning vector, at 910.525 MHz scaled by k. */
  function rodsFor(v, version, T, k) {
    const out = [], b = T * Math.PI / 180, h = b / 2;
    ARM.forEach((u, i) => {
      const r = u * v[3] * k;
      out.push({ role: "A" + (i + 1), type: "director", x: r, y: 0, L: v[i] * k, d: AL, material: "aluminium" });
      out.push({ role: "B" + (i + 1), type: "director", x: r * Math.cos(b), y: r * Math.sin(b), L: v[i] * k, d: AL, material: "aluminium" });
    });
    out.push({ role: "driven", type: "driven", x: 0, y: 0, L: v[4] * k, d: BRASS, material: "brass" });
    let i = 5;
    for (const p of parts(version)) {
      const s = p === "bis" ? -1 : 1, dist = v[i] * k, L = v[i + 1] * k; i += 2;
      out.push({ role: p === "bis" ? "centre" : "yellow", type: p === "bis" ? "reflector" : "director", x: s * dist * Math.cos(h), y: s * dist * Math.sin(h), L, d: AL, material: "aluminium" });
    }
    return out.map((e) => Object.assign(e, { x: Math.round(e.x * 100) / 100, y: Math.round(e.y * 100) / 100, L: Math.round(e.L * 10) / 10 }));
  }

  /** The best version at an angle: the most gain on the mast, but no hairpin over a fiddly one if that costs under 0.1 dB. */
  function bestVersion(T) {
    const p = PRESETS[T] || {}, ks = Object.keys(p);
    if (!ks.length) return "none";
    ks.sort((a, b) => p[b].worst - p[a].worst);
    const top = ks[0], plain = ks.find((k) => !p[k].pin && p[top].worst - p[k].worst < 0.1);
    return p[top].pin && plain ? plain : top;
  }

  /** A two-beam design at the network's frequency. */
  function make(o) {
    const T = ANGLES.includes(o.angle) ? o.angle : 90, version = o.version || bestVersion(T), p = (PRESETS[T] || {})[version];
    if (!p) throw new Error(`No tuned two-beam design for ${T} degrees, ${version}.`);
    const f0 = o.f0 || F_REF, k = F_REF / f0;
    const rods = rodsFor(p.v, version, T, k);
    const d = {
      kind: "twobeam", name: o.name || `Two-beam ${T}°, ${Math.round(f0)} MHz`, f0, band: o.band || [Math.round(f0 * 0.992 * 1000) / 1000, Math.round(f0 * 1.008 * 1000) / 1000],
      radio: o.radio, gap: 3, z0: 50, material: "aluminium", polarization: "vertical", endCap: true,
      hairpin: p.pin ? { length: Math.round(p.pin * k * 10) / 10, spacing: PIN.spacing, d: PIN.d } : null,
      mast: { on: true, d: o.mastD || MAST.d, behind: 0, length: MAST.length },
      twobeam: { angle: T, version, scaledFrom: k === 1 ? null : F_REF },
      elements: rods.map((r) => ({ role: r.role, type: r.type, x: r.x, y: r.y, L: r.L, d: r.d, material: r.material })),
    };
    d.mast.behind = mastAt(d);
    return d;
  }

  /** How far behind the corner the mast stands: the boom's mast clamp holds it mastBehind(d) behind the hub's first rod. */
  function mastAt(design) {
    // with no centre rod the hub is a dipole's plain arm (parts.js ARM_MIN, 25 mm), so the driven element stands that far
    // ahead of the place the clamp measures from
    const c = design.elements.find((e) => e.role === "centre");
    const first = c ? Math.hypot(c.x, c.y) : 25;
    const off = YS.mastBehind ? YS.mastBehind(design.mast.d) : 65.9 + (design.mast.d - 25.4) * 0.5;
    return Math.round((first + off) * 10) / 10;
  }

  const angleOf = (design) => design.twobeam.angle;
  const order = (design) => design.elements.slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const ROLE_ORDER = ["A1", "B1", "A2", "B2", "A3", "B3", "driven", "centre", "yellow"];

  /** The design as the solver sees it: every rod at its own x, y; the mast behind the corner, ending near the boom. */
  function toSolver(design, offsets) {
    const list = order(design), off = offsets || design.asBuilt || null;
    const elements = list.map((e) => {
      let L = e.L;
      if (off) L += e.type === "reflector" ? off.reflector || 0 : e.type === "driven" ? off.driven || 0 : off.directors || 0;
      return { x: e.x, y: e.y, L, d: e.d, material: e.material || design.material };
    });
    const s = { f0: design.f0, feed: list.findIndex((e) => e.type === "driven"), gap: design.gap, z0: design.z0, material: design.material, elements,
      feedWire: design.feedWire || 0, coil: 0, hairpin: design.hairpin || null, seriesC: 0, seriesStub: null, boomFace: 10 };
    if (design.endCap === false) s.endCap = 0;
    if (design.mast && design.mast.on) {
      const h = angleOf(design) / 2 * Math.PI / 180, md = design.mast.behind, len = design.mast.length || MAST.length;
      s.extra = [{ x: -md * Math.cos(h), y: -md * Math.sin(h), L: len, d: design.mast.d, material: "steel", crook: { shift: MAST.top - len / 2 } }];
    }
    return s;
  }

  /** The gain toward each arm (dBd) from a solved row with cuts (level 1 or more). */
  function beams(row, design) {
    if (!row || !row.cuts) return null;
    const T = angleOf(design), h = row.cuts.h, n = h.length, at = (deg) => h[Math.round(deg * n / 360) % n] - 2.15;
    return { a: at(0), b: at(T), between: at(T / 2), behind: at(T / 2 + 180) };
  }

  /** Each rod as the cut list wants it: which arm or line, how far from the corner along it, its length. */
  function cutRows(design) {
    return order(design).map((e) => ({ role: e.role, name: roleName(e.role), from: Math.hypot(e.x, e.y), L: e.L, d: e.d, material: e.material,
      along: e.role[0] === "A" ? "arm A" : e.role[0] === "B" ? "arm B" : e.role === "centre" ? "behind the corner" : e.role === "yellow" ? "ahead of the corner" : "at the corner" }));
  }
  /** The rods as the cutting guide and the hub's gauge want them: one of each pair (both arms' rods are the same), named as on a Yagi. */
  function guideOf(design) {
    const by = (r) => design.elements.find((e) => e.role === r), c = by("centre"), y = by("yellow"), dr = by("driven");
    const named = (e, name, x) => ({ type: e.type, x, L: e.L, d: e.d, name });
    return { gap: design.gap, elements: [...(c ? [named(c, "Reflector", -1)] : []), named(dr, "DE", 0), ...[1, 2, 3].map((i) => named(by("A" + i), "D" + i, i)), ...(y ? [named(y, "CD", 4)] : [])] };
  }
  const roleName = (r) => ({ driven: "Driven element", centre: "Reflector", yellow: "Centre director" }[r] || `Director ${r}`);

  YS.twobeam = { F_REF, ANGLES, ARM, MAST, PIN, VERSIONS, PRESETS, isTwoBeam, rodsFor, bestVersion, make, mastAt, toSolver, beams, cutRows, guideOf, order, roleName, angleOf };
})(typeof self !== "undefined" ? self : globalThis);
