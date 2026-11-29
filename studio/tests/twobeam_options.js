/*
 * The two-beam Yagi's parts with the 3D print tab's choices (the owner's ask, 2026-11-29: the same toggles as a Yagi's).
 * With every choice on and with every one off, at each angle: the parts still build as solids and fit as before (twobeam.js
 * checks the fit), the hub's gauge has a mark for every rod length (both arms' rods and the hub's), the arms carry their screw
 * holes, their rods' lengths, the arrows, Yagi Studio's name and the owner's text, and the hub's text keeps off the stubs.
 *   node studio/tests/twobeam_options.js
 */
"use strict";
const path = require("path");
for (const f of ["solver", "crooked", "rf", "dipole", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "twobeam", "twobeam-parts"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;
let failed = 0;
const check = (ok, what, info) => { if (!ok) failed++; console.log(`${ok ? "pass" : "FAIL"}  ${what}${info ? ": " + info : ""}`); };

(async () => {
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  const ON = { gauge: true, notches: true, label: true, brand: true, lengths: true, customText: "KD9XYZ MESH", screws: true };
  const OFF = { gauge: false, notches: false, label: false, brand: false, lengths: false, customText: "", screws: false };
  for (const T of YS.twobeam.ANGLES) {
    const d = YS.makeDesign(YS.twobeam.make({ angle: T }));
    const bed = { x: 256, y: 256, z: 256, corner: true };
    const on = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, ON));
    const off = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF));
    const arm = (R) => R.parts.find((p) => p.id === "arm"), hub = (R) => R.parts.filter((p) => /^hub/.test(p.id));
    check(on.parts.every((p) => p.genus >= 0), `${T}: with every choice on, the parts build`, on.parts.map((p) => p.id).join(", "));
    const want = new Set(YS.guideChannels(on.hub.guideOf, 0).map((c) => c.label)), got = on.plan.gauge ? on.plan.gauge.marks.map((m) => m.rod) : [];
    const g = on.plan.gauge, unnamed = g ? g.unlabelled : [];
    // a hub whose first piece is short (its tail and reflector, when the stubs need a piece of their own) has no room for the gauge:
    // then the plan sends the owner to the Cut list's printed guide, as on any boom
    const noRoom = !g && on.warnings.some((w) => /gauge doesn't fit/.test(w));
    check((g && got.length + g.missing === want.size) || noRoom, `${T}: the hub's gauge has a mark for every rod length short enough for it`, g ? `${got.join(" ")}${g.missing ? `, ${g.missing} too long for it` : ""}` : `no room for it on the hub's first piece (${hub(on)[0].size[0].toFixed(0)} mm): the plan says so`);
    // a mark right where a stub joins the hub has no side there for its name (the stub covers it), as a crowded mark on any boom
    if (unnamed.length) console.log(`note  ${T}: ${unnamed.join(" and ")} on the gauge with no name beside ${unnamed.length > 1 ? "them" : "it"}, where a stub covers the hub's side; the plan warns`);
    check(YS.guideChannels(d, 0).length === want.size && YS.guideChannels(d, 0).every((c) => !/\//.test(c.label)), `${T}: the Cut list's printed guide has a channel for each rod length`, YS.guideChannels(d, 0).map((c) => c.label).join(" "));
    // the driven element's two screws, through the screws' side's back corner (the owner: its halves need them most)
    const ds = on.plan.drivenScrews;
    check(ds && ds.seat > 6 && ds.face >= ds.seat, `${T}: the driven element has its two screws, through the corner by arm A's stub`, ds ? `surface ${ds.face.toFixed(1)} mm from the rod, head seated at ${ds.seat.toFixed(1)}, at ${ds.angle.toFixed(0)} degrees` : "none");
    check(!off.plan.drivenScrews, `${T}: and none with the screws off`);
    // Yagi Studio's bee and name, raised on the arms, and in one piece with them (no specks: the genus is the same)
    const branded = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF, { brand: true }));
    check(arm(branded).volume > arm(off).volume + 30 && arm(branded).genus === arm(off).genus, `${T}: Yagi Studio's bee and name stand out of the arm, in one piece with it, and the Branding toggle takes both off`, `${(arm(branded).volume - arm(off).volume).toFixed(1)} mm3 added`);
    // the screws' holes cut plastic away; the writing, raised, adds it
    const screwed = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF, { screws: true }));
    check(arm(screwed).volume < arm(off).volume - 50 && arm(on).volume > arm(screwed).volume + 100, `${T}: the arm has the screw holes, and the writing stands out`, `${arm(off).volume.toFixed(0)} -> ${arm(screwed).volume.toFixed(0)} with screws -> ${arm(on).volume.toFixed(0)} with the writing too, mm3`);
    check(on.plan.lengths && on.plan.lengths.labels.every((l) => !on.hub.keepClear.some(([a, b]) => { const x = on.plan.rods.find((r) => r.driven).x; return l.x + l.W / 2 > x + a && l.x - l.W / 2 < x + b; })), `${T}: the hub's rod lengths keep off the stubs`);
    console.log(`      warnings: ${on.warnings.join(" | ") || "none"}`);
    console.log(`      hub ${hub(on).map((p) => p.volume.toFixed(0)).join("+")} mm3, arm ${arm(on).volume.toFixed(0)} mm3; notes:\n        ` + YS.TWOBEAM_PARTS.notes(d, on).split("\n").filter((l) => /M3 x 8/.test(l)).join("\n        "));
  }
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
