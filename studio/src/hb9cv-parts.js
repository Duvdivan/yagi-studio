/*
 * Yagi Studio: the HB9CV's printed parts (src/hb9cv.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The boom is a Yagi Studio boom made by parts.js (the tested boom: its holes, screws, coax tunnel and tail, so every mount
 * fits), with both rods split: each in two halves meeting in its own solder window, as a Yagi's driven element's do (parts.js
 * `split`), each window with the standard cap. The coax comes in at the boom's side near its tail, past the rear rod's middle, through its window on the open side
 * of the joint, into the front window, as on a Yagi. The phasing
 * line, RG178, lies in a channel along the boom from window to window, above the tunnel's way in (the tunnel enters the front
 * window level at its middle), and crosses over inside the rear window: its center conductor goes to the front rod's upper
 * half and the rear rod's lower half.
 *
 * Frame: the boom's, as parts.js builds it.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const CHANNEL = { z: 4.5, y: 0.4, d: 2.6 };   // the line's channel: its height above the boom's middle, across (as the tunnel's), mm across (RG178 is 1.8)

  /** The boom as parts.js wants it: a Yagi along x, both rods split, the mast where the design has it. */
  function boomDesign(design) {
    const els = design.elements.slice().sort((a, b) => a.x - b.x);
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: null, screws: design.screws,
      elements: els.map((e) => ({ type: e.type, x: e.x, L: e.L, d: e.d, material: e.material })), mast: Object.assign({}, design.mast, { on: true }) });
    d.elements.forEach((e) => { if (e.type !== "driven") e.split = true; });
    // nothing ahead of the front rod to taper over, so a level bar as tall as the tail, as a two-beam hub's: each half passes
    // through about 12 mm of plastic and has room for its screws
    d.levelHub = true;
    d.boomText = "";
    return d;
  }

  /** The line's channel, from inside the rear window to inside the front one, on the piece holding both. */
  function alterBoom(K, solid, sec, plan) {
    const rods = plan.rods.filter((r) => r.split);
    if (rods.length < 2) return solid;
    const [a, b] = rods.slice().sort((p, q) => p.x - q.x);
    if (!(a.x >= sec.x0 && b.x <= sec.x1)) return solid;
    return K.cut(solid, [K.cylX(a.x, CHANNEL.y, CHANNEL.z, CHANNEL.d, b.x - a.x)]);
  }

  /** The parts. opts: the 3D print tab's options. */
  function build(wasm, design, opts) {
    const boom = boomDesign(design), o0 = opts || {};
    const o = Object.assign({}, o0, { gauge: false, notches: false, allowance: 0 });      // its rods are cut as the cut list says, with no extra
    o.alter = (K, solid, sec, plan) => alterBoom(K, solid, sec, plan);
    const R = YS.buildParts(wasm, boom, o);
    R.parts.forEach((p) => { if (p.id === "window_cap") { p.name = "Solder window cap (print two)"; p.print += " Print two: one for each rod's window."; } });
    R.warnings = (R.plan.warnings || []).filter((w) => !/gauge|notches/.test(w));
    R.warnings.push("The boom's plastic round the rods, the coax's leads in the gaps and any current on the line's braid aren't in the model; they move the tuning a little. Sweep it and trim the front rod's tips (see the notes).");
    return R;
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const H = YS.hb9cv, rows = H.cutRows(design), L = [], line = rows.find((r) => r.role === "line");
    L.push(`${design.name}: an HB9CV. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size ? p.size.map((v) => v.toFixed(0)).join(" x ") + " mm. " : ""}${p.print}`));
    L.push("", "Cut:");
    rows.forEach((r) => L.push(r.role === "line" ? `- ${r.name}: 1 x ${r.L.toFixed(1)} mm of ${H.LINE.name} (${r.note}).` : `- ${r.name}: 2 x ${r.L.toFixed(1)} mm of ${H.ROD.name} (${r.note}).`));
    L.push("", "Assembly:",
      `1. The rods: push each rod's upper half down into its window from the top and the lower half up from below, ${design.gap} mm apart in the window, as a Yagi's driven element. Tighten their screws.`,
      `2. The phasing line: strip ${line ? (H.LINE.lead).toFixed(0) : 3} mm of lead at each end, no more. Lay it in the channel between the windows. At the FRONT window: center conductor to the upper half, braid to the lower half. At the REAR window it crosses: center conductor to the LOWER half, braid to the upper half. That crossing is what makes the beam point forward; uncrossed it points backward and much weaker.`,
      "3. The feed: solder the rear joint first, then push the coax in at the opening in the boom's side near its tail, across the rear window on the open side of its joint, and on into the front window, and solder it to the same two terminals as the line: center to the upper half, braid to the lower half, with a ferrite choke on the coax where it leaves the boom. No match.",
      "4. Sweep at the connector before sealing. Then seal both windows with their caps on neutral cure silicone.",
      "", "Tuning: the front rod sets where the SWR valley falls. If it's low in frequency, trim the front rod's two tips equally, 0.5 mm at a time. The rear rod and the line set the front-to-back: leave them as cut unless the pattern is wrong. If the beam seems to point backward, the line isn't crossed.");
    return L.join("\n");
  }

  YS.HB9CV_PARTS = { boomDesign, alterBoom, build, notes, CHANNEL };
})(typeof self !== "undefined" ? self : globalThis);
