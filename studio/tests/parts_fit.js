/*
 * The printed parts against each other and against what goes in them, over the sizes people can ask for: what a review of every
 * part found wrong on 2026-12-27, and must stay right.
 *
 *     node tests/parts_fit.js [share/of]
 *
 * share/of: some of the checks, as 1/3 to 3/3, to run them side by side.
 *
 * Everything is measured on the parts' own meshes, put together as they go on the antenna (Manifold's intersections):
 *  1. thick rods: the tail slides into its mount's socket, the fork closes on the tongue, and the coupon's holes have walls;
 *  2. rods lying flat: the clamp's back screw meets the hole in the tail's end;
 *  3. every bolt and screw the notes list reaches through its nut, and isn't much too long, from what the parts measure;
 *  4. a two-beam's arms follow the hole size chosen, and one too small for its hub is refused, not made with its arms cut into it;
 *     a loop Yagi too small for its boom is refused too;
 *  5. a vertical dipole's arm comes in two pieces where the bed needs it;
 *  6. a hairpin's window never opens into the reflector's hole without a word;
 *  7. writing: rod lengths clear of each other, the corner reflector's name clear of its posts, the cutting guide's labels on it;
 *  8. every boom piece is planned at the angle and place it really prints at.
 */
const path = require("path");
for (const f of ["solver", "crooked", "rf", "dipole", "tasks", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "sleeve-parts", "twobeam", "twobeam-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts"])
  require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const BED = { x: 256, y: 256, z: 256, corner: true };

(async () => {
  const Module = (await import("file:///" + path.join(__dirname, "..", "src", "vendor", "manifold.js").split(path.sep).join("/"))).default, wasm = await Module();
  if (wasm.setup) wasm.setup();
  const { Manifold } = wasm;
  const solidOf = (p) => new Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(p.mesh.v), triVerts: Uint32Array.from(p.mesh.i) }));
  const both = (a, b) => { const m = a.intersect(b), v = m.volume(); m.delete(); return v; };
  const build = (d, o) => YS.buildParts(wasm, d, Object.assign({ bed: BED, mount: "none", coupon: false, windowCap: false, inPlace: true, screws: true }, o));
  const part = (R, id) => R.parts.find((p) => p.id === id || (id.test && id.test(p.id)));
  /* The lengths of solid a line along z crosses at (x, y), as [from, to]. */
  const spans = (S, x, y) => {
    const c = S.intersect(Manifold.cube([0.02, 0.02, 400], true).translate([x, y, 0])), out = c.decompose().map((q) => { const b = q.boundingBox(); return [b.min[2], b.max[2]]; }).sort((a, b) => a[0] - b[0]);
    return out;
  };
  const checks = [];
  const check = (name, f) => checks.push([name, f]);

  check("1. Thick rods", () => {
    for (const [f0, n, d] of [[146, 5, 6.35], [146, 5, 9.525], [435, 7, 8]]) {
      const R = build(YS.startingDesign(f0, n, d, "aluminium"), { mount: "mast", label: false, brand: false, lengths: false, gauge: false, notches: false }), boom = solidOf(R.parts[0]), mount = solidOf(part(R, "mast_mount"));
      const over = [0, 2, 5, 10, 20, 27].map((q) => both(boom.translate([q, 0, R.plan.taper.m * q]), mount));      // along the tail, which slopes with the boom's bottom
      truth(`${f0} MHz, ${n} rods of ${d} mm: the tail slides into the clamp's socket`, over.every((v) => v < 0.05) && R.plan.taper.m >= 0, over.map((v) => v.toFixed(2)).join(", ") + " mm3 on the way in");
    }
    for (const d of [3, 5, 6.35, 9.525]) {
      const at = [0, 60, 160, 260, 360, 460], L = [160, 150, 142, 141, 138, 136];
      const des = YS.makeDesign({ name: "t", f0: 910, elements: at.map((x, i) => ({ type: i === 0 ? "reflector" : i === 1 ? "driven" : "director", x, L: L[i], d, material: "aluminium" })) });
      const S = build(des, { screws: false, label: false, brand: false, lengths: false, gauge: false, notches: false }).parts.map(solidOf);
      const over = [0, 0.5, 1, 2, 4, 8].map((q) => both(S[0].translate([-q, 0, 0]), S[1]));
      truth(`rods of ${d} mm: the fork closes all the way on the tongue`, S.length > 1 && over.every((v) => v < 0.05), over.map((v) => v.toFixed(2)).join(", ") + " mm3");
    }
    for (const ds of [[3, 3.175], [6.35, 6.35], [9.525, 6.35], [12.7, 12.7]]) {
      const des = YS.makeDesign({ name: "c", f0: 435, elements: [0, 150, 320].map((x, i) => ({ type: ["reflector", "driven", "director"][i], x, L: 330 - 10 * i, d: i === 1 ? ds[1] : ds[0], material: "aluminium" })) });
      const p = part(build(des, { bed: { x: 400, y: 400, z: 400, corner: true }, coupon: true, inPlace: false }), "coupon"), S = solidOf(p), slice = S.slice(5), holes = slice.toPolygons().filter((q) => { let a = 0; q.forEach((c, i) => { const r = q[(i + 1) % q.length]; a += c[0] * r[1] - r[0] * c[1]; }); return a < 0; });
      const box = holes.map((q) => [Math.min(...q.map((c) => c[0])), Math.max(...q.map((c) => c[0])), Math.min(...q.map((c) => c[1])), Math.max(...q.map((c) => c[1]))]).filter((b) => b[1] - b[0] > 2.8);
      let least = 1e9;
      const middle = (b) => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[1] - b[0]) / 2];
      box.forEach((a, i) => {
        least = Math.min(least, a[0], p.size[0] - a[1], a[2], p.size[1] - a[3]);
        box.slice(i + 1).forEach((b) => { const [p0, q0, r0] = middle(a), [p1, q1, r1] = middle(b); least = Math.min(least, Math.hypot(p1 - p0, q1 - q0) - r0 - r1); });
      });
      truth(`the coupon for ${ds[0] === ds[1] ? ds[0] : ds.join(" and ")} mm rods: walls round every hole`, S.decompose().length === 1 && box.length >= 5 && least > 1.5, `${box.length} holes, ${least.toFixed(2)} mm at the least`);
    }
  });

  check("2. The clamp's back screw", () => {
    for (const [name, d0] of [["DuvYagi 10 dBd", YS.PRESETS.duvyagi()], ["GCARC 915", YS.PRESETS.gcarc()], ["435 MHz", YS.PRESETS.seventy()]]) for (const pol of ["horizontal", "vertical"]) {
      const R = build(Object.assign({}, d0, { polarization: pol }), { mount: "mast", ownersClamp: false }), T = R.plan.taper, REAR = YS.PARTS.REAR, z = T.zb(REAR + 7) + T.Ht / 2;
      const mount = solidOf(part(R, "mast_mount")), boom = pol === "horizontal" ? solidOf(R.parts[0]).rotate([-90, 0, 0]) : solidOf(R.parts[0]), [y0, z0] = pol === "horizontal" ? [z, 0] : [0, z];
      const pin = (sy) => Manifold.cylinder(14, 1.4, 1.4, 48).rotate([0, 90, 0]).translate([REAR - 6, sy * y0, z0]), over = [1, -1].map((s) => both(pin(s), mount) + both(pin(s), boom));
      truth(`${name}, rods ${pol === "horizontal" ? "lying flat" : "upright"}: an M3 goes from the clamp into the tail's end`, Math.min(...over) < 0.05, `${Math.min(...over).toFixed(2)} mm3 in its way`);
    }
  });

  check("3. Bolts and screws", () => {
    for (const k of ["duvyagi", "gcarc", "seventy"]) for (const mount of ["pole", "grip", "tripod"]) {
      const d = YS.PRESETS[k](), R = build(d, { mount }), M = solidOf(part(R, { pole: "pole_arm", grip: "hand_grip", tripod: "tripod_mount" }[mount])), px = YS.PARTS.REAR + 7;
      const s = spans(M, px, 2.2), grip = s[s.length - 1][1] - s[0][0], notes = YS.partsNotes(d, build(d, { mount, inPlace: false })), listed = +(notes.match(/M3 x (\d+) bolt and nut, to pin the boom/) || [])[1];
      truth(`${k}, ${mount}: the pin listed reaches through its nut`, listed >= grip + 2.4 - 0.1 && listed <= grip + 2.4 + 14, `${grip.toFixed(1)} mm and a nut, M3 x ${listed}`);
      if (mount !== "pole") continue;
      const q = spans(M, -(34 + 18 + 18) + 14 + 2.6, 14), blk = q[q.length - 1][1] - q[0][0], four = +(notes.match(/4 M3 x (\d+) bolts/) || [])[1];
      truth(`${k}, pole: the arm's four bolts reach through the arm, the socket's plate and their nuts`, four >= blk + 7 + 2.4 - 0.1 && four <= blk + 25, `${blk.toFixed(1)} mm of arm, M3 x ${four}`);
    }
    for (const [name, d] of [["3 mm rods", YS.PRESETS.duvyagi()], ["4 mm rods", YS.PRESETS.seventy()], ["6 mm rods", YS.PRESETS.two()], ["6.35 mm rods", YS.startingDesign(146, 5, 6.35, "aluminium")]]) {
      const R = build(d, { mount: "none", inPlace: false }), r = R.plan.rods[0], need = R.plan.sizes.w / 2 - r.d / 2, line = (YS.partsNotes(d, R).match(/^.* screws, steel or stainless, to hold the rods/m) || [""])[0], listed = [...line.matchAll(/\d+ M3 x (\d+)/g)].map((m) => +m[1]);
      // the most of them first; one at a joint, where the boom's thicker, is listed longer
      truth(`${name}: the rods' screws reach the rods`, listed.length > 0 && listed[0] >= need - 0.3 && listed.every((l) => l >= need - 0.3 && l <= need + 13), `${need.toFixed(1)} mm to the rod, M3 x ${listed.join(" and ")}`);
    }
  });

  check("4. The two-beam's arms, and sizes too small for their boom", () => {
    for (const fit of [0.05, 0.3]) {
      const R = YS.TWOBEAM_PARTS.build(wasm, YS.makeDesign(YS.twobeam.make({ angle: 90 })), { bed: BED, mount: "none", coupon: false, windowCap: false, inPlace: true, screws: false, gauge: false, notches: false, label: false, brand: false, lengths: false, fit });
      const arm = solidOf(part(R, "arm")), A = R.arms, phi = A.dirs[1], size = (r) => { const x = A.xd + r.r * Math.cos(phi), y = r.r * Math.sin(phi), c = arm.slice(5), b = wasm.CrossSection.circle(3, 128).translate([x, y]); return 2 * Math.sqrt(b.subtract(c).area() / Math.PI); };
      const got = A.rods.map((r) => size(r) - r.d);
      truth(`holes ${fit} mm over the rod: the arms' are too`, got.every((v) => Math.abs(v - got[0]) < 0.02) && Math.abs(got[0] - fit) < 0.02, got.map((v) => v.toFixed(3)).join(", ") + " mm over");
    }
    const kinds = [];
    for (const angle of [180, 90, 75]) for (const f0 of [927, 1090, 1296]) kinds.push([`two-beam ${angle}, ${f0} MHz`, () => YS.TWOBEAM_PARTS.build(wasm, YS.makeDesign(YS.twobeam.make({ angle, version: Object.keys(YS.twobeam.PRESETS[angle])[0], f0 })), { bed: BED, mount: "none", coupon: false, windowCap: false, inPlace: true, label: false, brand: false, lengths: false, gauge: false, notches: false, screws: false })]);
    for (const [name, make] of kinds) {
      let R = null, why = "";
      try { R = make(); } catch (e) { why = e.message; }
      if (!R) { truth(`${name}: refused, in words`, /too small for its printed hub|too close to the corner/.test(why) && !/927/.test(name), why.slice(0, 90)); continue; }
      const S = R.parts.filter((p) => /^(hub|arm)/.test(p.id)).map(solidOf);
      let v = 0; for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) v += both(S[i], S[j]);
      truth(`${name}: made, its arms clear of its hub and each other`, v < 0.05, `${v.toFixed(2)} mm3`);
    }
    const loops = (n, f0) => { try { YS.LOOP_PARTS.build(wasm, YS.makeDesign(YS.loopyagi.make({ n, f0 })), { bed: BED, mount: "none", coupon: false, windowCap: false, screws: false }); return ""; } catch (e) { return e.message; } };
    truth("loops too small for the boom are refused, in words, and bigger ones made", /too small for the printed boom/.test(loops(4, 2440)) && !loops(4, 1296), loops(4, 2440).slice(0, 100));
  });

  check("5. A vertical dipole's arm on a small bed", () => {
    for (const [b, bed] of [[250, BED], [450, { x: 256, y: 256, z: 256, corner: false }], [450, { x: 220, y: 220, z: 250, corner: true }]]) {
      const d = YS.dipole.blank({ f0: 910.525, band: [902, 918], mount: "side", mast: { d: 42, behind: b } }); d.hairpin = { length: 14, spacing: 6, d: 1 };
      let R = null, why = ""; try { R = build(d, { bed, mount: "mast", inPlace: false }); } catch (e) { why = e.message; }
      const pieces = R ? R.parts.filter((p) => /^(boom|arm)/.test(p.id)) : [];
      truth(`${b} mm from the mast on a ${bed.x} mm bed${bed.corner ? ", corner to corner" : ""}: every piece fits`, !!R && pieces.length === R.plan.sections.length && pieces.every((p) => p.place.fits), R ? `${pieces.length} piece(s), ${pieces.map((p) => p.size[0].toFixed(0) + " mm").join(" and ")}` : why);
    }
  });

  check("6. A hairpin's window and the reflector's hole", () => {
    for (const k of ["duvyagi8", "duvyagi"]) for (const pin of [10, 14, 20, 30]) {
      const d = YS.PRESETS[k](); d.hairpin = { length: pin, spacing: 5, d: 0.64 };
      let P; try { P = YS.planParts(d, { bed: BED, mount: "mast", screws: true }); } catch (e) { truth(`${k}, a ${pin} mm hairpin: refused`, e.message.length > 20, e.message.slice(0, 90)); continue; }
      const R = P.rods[0], dr = P.rods.find((r) => r.driven), wall = dr.x - dr.winBack - (R.x + R.hole / 2), said = P.warnings.some((w) => /hairpin|window/i.test(w) && /reflector/i.test(w));
      truth(`${k}, a ${pin} mm hairpin: a wall before the reflector's hole, or a warning`, wall >= 0.8 ? !said || true : said, `${wall.toFixed(1)} mm${said ? ", warned" : ""}`);
    }
  });

  check("7. Writing", () => {
    const rod = (type, x, L, d, material) => ({ type, x, L, d, material: material || "aluminium" });
    const close = [
      ["915 MHz, 5 rods, D1 13 mm from the driven element", [rod("reflector", 0, 161.8, 3), rod("driven", 39, 155.7, 3.175, "brass"), rod("director", 52.2, 146, 3), rod("director", 122.2, 142.7, 3), rod("director", 203, 138, 3)]],
      ["915 MHz, 6 rods, D1 14 mm from the driven element", [rod("reflector", 0, 166.2, 3), rod("driven", 30.3, 157.9, 3.175, "brass"), rod("director", 44.3, 145.9, 3), rod("director", 110.9, 135, 3), rod("director", 131.7, 137.3, 3), rod("director", 200, 137.1, 3)]],
    ];
    for (const [name, elements] of close) {
      const l = YS.planParts(YS.makeDesign({ name: "w", f0: 915, gap: 3, elements }), { bed: BED, mount: "mast", screws: true, allowance: 4 }).lengths.labels, over = [];
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].sec === l[j].sec && (l[i].W + l[j].W) / 2 > Math.abs(l[i].x - l[j].x) && Math.min(l[i].z0 + l[i].H, l[j].z0 + l[j].H) > Math.max(l[i].z0, l[j].z0)) over.push(`${l[i].text} and ${l[j].text}`);
      truth(`${name}: no length is written over another`, l.length > 0 && !over.length, over.join("; ") || `${l.length} written`);
    }
    for (const f0 of [910.525, 1090]) {
      const R = YS.CORNER_PARTS.build(wasm, YS.makeDesign(YS.corner.make({ size: "big", f0 })), { bed: BED, mount: "none", screws: true, coupon: false, windowCap: false }), B = R.plan.faces && R.plan.faces.brand;
      truth(`the corner reflector at ${f0} MHz: its name is clear of the posts' saddles`, !B || B.x - B.W / 2 > 31, B ? `from ${(B.x - B.W / 2).toFixed(1)} mm, the saddles to 31` : "left off");
    }
    for (const [f0, n, L] of [[910.525, 12, 136], [1296, 12, 97], [2440, 8, 52]]) {
      const lam = 299792.458 / f0, d = YS.makeDesign({ name: "g", f0, elements: Array.from({ length: n }, (_, i) => rod(i === 0 ? "reflector" : i === 1 ? "driven" : "director", i * 0.2 * lam, i === 0 ? 0.49 * lam : i === 1 ? 0.465 * lam : L, 3)) });
      const ch = YS.guideChannels(d, 4), g = YS.buildGuide(ch, 1), far = Math.max(...g.mesh.t.flat().map((p) => p[0]));
      truth(`the cutting guide for ${n} rods at ${f0} MHz: every label is on the block`, far <= g.length + 0.01 && ch.some((c) => c.label === `D1-D${n - 2}` && c.count === n - 2), `${ch.map((c) => c.label).join(", ")}; ${g.length.toFixed(0)} mm long, lettering to ${Math.max(...g.mesh.t.flat().filter((p) => p[2] > g.height - 0.1).map((p) => p[0])).toFixed(0)}`);
    }
  });

  check("8. Pieces planned as they print", () => {
    for (const k of ["duvyagi", "duvyagi8", "gcarc", "eu868", "ism915", "ghz", "seventy"]) for (const corner of [true, false]) {
      const R = build(YS.PRESETS[k](), { bed: { x: 256, y: 256, z: 256, corner }, mount: "mast", inPlace: false }), b = R.parts.filter((p) => /^boom/.test(p.id));
      const off = b.filter((p, i) => p.place.fits !== R.plan.sections[i].place.fits || p.place.how !== R.plan.sections[i].place.how);
      truth(`${k}, ${corner ? "corner to corner" : "straight"}: each piece's place is as planned`, b.length === R.plan.sections.length && !off.length && b.every((p) => p.place.fits), b.map((p, i) => `${p.size[0].toFixed(0)} mm ${p.place.how}`).join(", "));
    }
  });

  const [share, of] = (process.argv[2] || "1/1").split("/").map(Number);
  for (const [name, f] of checks.filter((_, i) => i % of === share - 1)) { console.log(name); f(); }
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
