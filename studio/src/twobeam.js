/*
 * Yagi Studio: two-beam Yagis (experimental: designed on the computer, not built or swept).
 *
 * One driven element at a corner, two arms of three directors, their beams a set angle apart (180, 150, 120, 90 or 75
 * degrees), to link two places from one node. Optionally a reflector behind the corner ("centre") and a short rod in front
 * of it ("yellow" in the code, after the owner's sketch of 2026-11-28; shown as the center director, as it's shorter than the
 * driven element and both beams share it: the owner asked for an industry name, 2026-11-29), both on the line halfway between the arms. The owner's study of
 * 2026-11-28/29: a straight boom with directors both ways (180) first, then bent and swung; each angle needs its own rods.
 *
 * Frame: z up the rods; arm A along +x, arm B at the angle T from it toward +y, the driven element at the origin; the
 * line halfway between them (the bisector) at T/2. The hub boom runs along the bisector: the centre reflector behind the
 * corner, the yellow rod ahead of it, and the tail behind both, to the mast. So the hub is an ordinary Yagi boom, and every
 * mount Yagi Studio makes for a boom's tail fits it (src/twobeam-parts.js).
 *
 * The rods were tuned in Yagi Studio's thick-rod solver (solver.js and crooked.js take rods at any x, y): the worst gain
 * at the radio toward both arms over 910.525 +- 3.5 MHz, SWR 1.5 or better through the best hairpin out to 4.6 MHz past each
 * end of the band (re-tuned so, 2026-11-30: before, the limit held only in the band, and most sat on it at its edge), rods at
 * least 15 mm apart, the 180 degree reflector version's arms no wider than keeps its hub one piece on a 256 mm bed, with a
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
    "bis+yel": { name: "Reflector + center director", what: "A reflector behind the corner, and a center director ahead of it, between the arms: a rod shorter than the driven element that both beams share." },
  };
  /* The tuned vectors: [A1/B1, A2/B2, A3/B3 lengths, spacing scale, driven length, (centre: distance, length), (yellow:
     distance, length)] in mm, and what they give at the solver's "fine" quality as the app makes them (worst gain toward each
     arm over +-3.5 MHz, dBd; the hairpin, mm, 0 for none; the worst SWR there; where SWR is 1.5 or better; the worst gain with
     no mast, and with 25.4 and 48.3 mm masts), written by tests/twobeam_presets.js. */
  const PRESETS = /*PRESETS*/{"75":{"none":{"v":[138,131.46,140.1,1.6,138.74],"worst":6.57,"pin":10.25,"swrBand":1.31,"swr15":[903,918.625],"noMast":4.72,"mast25":6.47,"mast48":6.58},"bis":{"v":[134.26,133.14,142.16,1.6,141.51,122.53,150.26],"worst":6.87,"pin":9.75,"swrBand":1.26,"swr15":[902.5,918],"noMast":6.68,"mast25":6.82,"mast48":6.85},"bis+yel":{"v":[123.36,135.02,141.47,1.6,142.05,130.13,147.42,118.07,127.17],"worst":7.38,"pin":13.75,"swrBand":1.3,"swr15":[903,918.625],"noMast":7.08,"mast25":7.34,"mast48":7.38}},"90":{"none":{"v":[142.38,139.36,140.68,1.26,150.56],"worst":7.04,"pin":0,"swrBand":1.39,"swr15":[895,918],"noMast":5.31,"mast25":6.89,"mast48":7.06},"bis":{"v":[139.91,139.91,141.98,1.25,145.31,23.64,199.26],"worst":7.11,"pin":13.75,"swrBand":1.27,"swr15":[900.5,918.5],"noMast":6.02,"mast25":7.07,"mast48":7.22},"bis+yel":{"v":[139.8,141.27,143.02,1.25,145.47,15.15,166,120.64,134.47],"worst":7.78,"pin":4.5,"swrBand":1.45,"swr15":[901.5,919.5],"noMast":7.25,"mast25":7.72,"mast48":7.84}},"120":{"none":{"v":[138.63,144.22,128.65,1.2,156.12],"worst":6.31,"pin":0,"swrBand":1.3,"swr15":[900,920.5],"noMast":5.29,"mast25":6.26,"mast48":6.32},"bis":{"v":[131.18,130.92,139.32,1.6,154.03,219.8,138.08],"worst":6.68,"pin":0,"swrBand":1.28,"swr15":[895.5,919.5],"noMast":5.51,"mast25":6.56,"mast48":6.7},"bis+yel":{"v":[132.82,148.64,126.41,1.06,149.06,15,199.95,220,138.21],"worst":6.71,"pin":0,"swrBand":1.26,"swr15":[901,917],"noMast":5.5,"mast25":6.61,"mast48":6.75}},"150":{"none":{"v":[143.66,135.55,140.91,1.35,149.11],"worst":7.12,"pin":0,"swrBand":1.23,"swr15":[895,917.5],"noMast":6.62,"mast25":7.15,"mast48":7.1},"bis":{"v":[145.01,134.99,141.56,1.32,151.81,163.78,199.99],"worst":7.73,"pin":0,"swrBand":1.21,"swr15":[895,918.625],"noMast":7.26,"mast25":7.64,"mast48":7.77},"bis+yel":{"v":[146.87,135.12,142.22,1.27,148.65,151.52,199.98,220,140.98],"worst":7.99,"pin":0,"swrBand":1.28,"swr15":[895,920.5],"noMast":7.54,"mast25":7.92,"mast48":8.01}},"180":{"none":{"v":[146.79,138.26,143.25,1.14,142.88],"worst":6.98,"pin":0,"swrBand":1.27,"swr15":[900.5,917],"noMast":7.99,"mast25":7.14,"mast48":6.95},"bis":{"v":[145.39,136.74,142.87,1.13,140.18,219.93,199.03],"worst":7.88,"pin":30.75,"swrBand":1.25,"swr15":[902.5,918.625],"noMast":7.95,"mast25":7.92,"mast48":7.86},"bis+yel":{"v":[144.5,135.65,142.91,1.14,137.36,219.56,199.57,179.72,108.25],"worst":7.91,"pin":17.25,"swrBand":1.23,"swr15":[902.425,918.625],"noMast":7.97,"mast25":7.96,"mast48":7.9}}}/*END*/;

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
    const top = ks[0], near = (k) => p[top].worst - p[k].worst < 0.1, plain = ks.find((k) => !p[k].pin && near(k));
    // within 0.1 dB of the best: one with no hairpin, or else one with fewer rods (180 degrees since 2026-11-30: the reflector
    // alone, whose hub prints in one piece, over both rods 0.04 dB better)
    const fewer = ks.filter((k) => near(k) && parts(k).length < parts(top).length).sort((a, b) => parts(a).length - parts(b).length)[0];
    return p[top].pin ? plain || fewer || top : top;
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
    const off = (YS.mastBehind ? YS.mastBehind(design.mast.d) : 65.9 + (design.mast.d - 25.4) * 0.5) + (c ? 10 : 0);      // a centre rod stands 10 mm further ahead (parts.js rodRoom)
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
      feedWire: design.feedWire || 0, coil: 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: null, boomFace: 10 };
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
    return order(design).map((e) => ({ role: e.role, name: roleName(e.role), from: Math.hypot(e.x, e.y), L: e.L, d: e.d, material: e.material === "aluminium" ? "aluminum" : e.material,
      along: e.role[0] === "A" ? "arm A" : e.role[0] === "B" ? "arm B" : e.role === "centre" ? "behind the corner" : e.role === "yellow" ? "ahead of the corner" : "at the corner" }));
  }
  /** The rods as the cutting guide and the hub's gauge want them: one of each pair (both arms' rods are the same), named as on a Yagi. */
  function guideOf(design) {
    const by = (r) => design.elements.find((e) => e.role === r), c = by("centre"), y = by("yellow"), dr = by("driven");
    const named = (e, name, x) => ({ type: e.type, x, L: e.L, d: e.d, name });
    return { gap: design.gap, elements: [...(c ? [named(c, "Reflector", -1)] : []), named(dr, "DE", 0), ...[1, 2, 3].map((i) => named(by("A" + i), "D" + i, i)), ...(y ? [named(y, "CD", 4)] : [])] };
  }
  const roleName = (r) => ({ driven: "Driven element", centre: "Reflector", yellow: "Center director" }[r] || `Director ${r}`);

  YS.twobeam = { F_REF, ANGLES, ARM, MAST, PIN, VERSIONS, PRESETS, isTwoBeam, rodsFor, bestVersion, make, mastAt, toSolver, beams, cutRows, guideOf, order, roleName, angleOf };
})(typeof self !== "undefined" ? self : globalThis);
