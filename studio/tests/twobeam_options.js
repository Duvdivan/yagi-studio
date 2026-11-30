/*
 * The two-beam Yagi's parts with the 3D print tab's choices (the owner's ask, 2026-11-29: the same toggles as a Yagi's).
 * With every choice on and with every one off, at each angle: the parts still build as solids and fit as before (twobeam.js
 * checks the fit), the hub's gauge has a mark for every rod length (both arms' rods and the hub's), the arms carry their screw
 * holes, their rods' lengths and the arrows, the owner's text is on the hub where it fits there full size and else on the arms,
 * the hub's text keeps off the stubs, and the hub is no taller than its tail, with no step at the socket's mouth, its gauge in the bottom face where its top bends.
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
    // the hub's top stops rising at the tail's height, so the tested clamp holds its whole tail (the owner, 2026-11-29); where it
    // bends, the gauge is in the bottom face, which stays flat, and the hub as it prints is no taller than the tail
    const tp = on.plan.taper, bent = tp.xk !== null;
    check(hub(on)[0].size[2] <= tp.Ht + 0.1 + (bent ? 0 : 0.61) && (!g || g.under === bent), `${T}: the hub is no taller than its tail, ${tp.Ht.toFixed(1)} mm${bent ? `, its top level from ${tp.xk.toFixed(0)} mm back, and the gauge in its bottom face` : ", and the gauge on its top"}`, `${hub(on)[0].size[2].toFixed(1)} mm as it prints`);
    // no step up where the top meets the tail at the socket's mouth, in the top or the gauge's V along it (the owner, 2026-11-29)
    const atMouth = tp.zt(-5 + 0.01), behind = tp.zt(-5 - 0.01);
    check(Math.abs(atMouth - behind) < 0.05, `${T}: the hub's top has no step at the socket's mouth${bent ? "" : ": it reaches the tail's height right there"}`, `${atMouth.toFixed(2)} in front, ${behind.toFixed(2)} behind`);
    // the driven element's two screws, through the screws' side's back corner (the owner: its halves need them most)
    const ds = on.plan.drivenScrews;
    check(ds && ds.each.length === 2 && ds.each.every((e) => e.face >= 7.5 && e.screw >= e.face - 0.5), `${T}: the driven element has its two screws, through the corner by arm A's stub, no counterbore`, ds ? ds.each.map((e) => `${e.z > 0 ? "upper" : "lower"} from ${e.face.toFixed(1)} mm, M3 x ${e.screw}`).join("; ") : "none");
    check(!off.plan.drivenScrews, `${T}: and none with the screws off`);
    // Yagi Studio's bee and name, raised on the arms, and in one piece with them (no specks: the genus is the same)
    const branded = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF, { brand: true }));
    // on the hub now (the owner, 2026-11-29), not the arms
    const hubV = (R) => hub(R).reduce((v, p) => v + p.volume, 0), hubG = (R) => hub(R).map((p) => p.genus).join(",");
    check(hubV(branded) > hubV(off) + 30 && hubG(branded) === hubG(off) && Math.abs(arm(branded).volume - arm(off).volume) < 0.5 && branded.plan.faces && branded.plan.faces.brand, `${T}: Yagi Studio's bee and name stand out of the hub, in one piece with it, not on the arms, and the Branding toggle takes them off`, `${(hubV(branded) - hubV(off)).toFixed(1)} mm3 added to the hub`);
    // the screws' holes cut plastic away; the writing, raised, adds it
    const screwed = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF, { screws: true }));
    check(arm(screwed).volume < arm(off).volume - 50 && arm(on).volume > arm(screwed).volume + 40, `${T}: the arm has the screw holes, and the writing stands out`, `${arm(off).volume.toFixed(0)} -> ${arm(screwed).volume.toFixed(0)} with screws -> ${arm(on).volume.toFixed(0)} with the writing too, mm3`);
    // the owner's text on the hub where it fits there full size, else on the arms (the owner, 2026-11-29)
    const texted = YS.TWOBEAM_PARTS.build(wasm, d, Object.assign({ mount: "mast", bed }, OFF, { customText: ON.customText }));
    const onHub = texted.plan.custom && texted.plan.custom.placed, armGain = arm(texted).volume - arm(off).volume, hubGain = hubV(texted) - hubV(off);
    check(onHub ? onHub.k === 1 && hubGain > 30 && Math.abs(armGain) < 0.5 : armGain > 30 && Math.abs(hubGain) < 0.5, `${T}: your text is on the ${onHub ? "hub, full size" : "arms"}, not both`, `${hubGain.toFixed(0)} mm3 on the hub, ${armGain.toFixed(0)} on each arm`);
    check(on.plan.lengths && on.plan.lengths.labels.every((l) => !on.hub.keepClear.some(([a, b]) => { const x = on.plan.rods.find((r) => r.driven).x; return l.x + l.W / 2 > x + a && l.x - l.W / 2 < x + b; })), `${T}: the hub's rod lengths keep off the stubs`);
    console.log(`      warnings: ${on.warnings.join(" | ") || "none"}`);
    console.log(`      hub ${hub(on).map((p) => p.volume.toFixed(0)).join("+")} mm3, arm ${arm(on).volume.toFixed(0)} mm3; notes:\n        ` + YS.TWOBEAM_PARTS.notes(d, on).split("\n").filter((l) => /M3 x 8/.test(l)).join("\n        "));
  }
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
