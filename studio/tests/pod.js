/*
 * The node pod in the 3D print tab (src/pod.js), against cad/node_pod.py, which it copies:
 *     node tests/pod.js [1/12]         (a share, so that twelve can run side by side: about a minute)
 *
 * 1. For each set of options in tests/pod_reference.json: the pod settles on the script's inside width, puts the board, the battery
 *    and the ports where the script does, and its parts are valid solids in one piece with the script's volumes, within 1.5% (the two
 *    differ only in how they facet curves and a few small edge rounds). tests/pod_reference.py writes that file from the script.
 * 2. Every choice in every list makes valid parts; so do made-up mixes of them, or the pod says in plain words what doesn't fit.
 * 3. On the antenna, the DuvYagi's rear boom slides into the socket with no overlap, and so do the wedge over its tail and
 *    the side solar arm in its place; the body, the core and the ring don't overlap; the top piece sits in its hole.
 * 4. A horizontally polarized design gets no socket; the notes ask for a brim, say what's been tried, and follow the choices.
 * Exits non-zero on a failure.
 */
const path = require("path");
for (const f of ["solver", "rf", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;

let failed = 0;
const truth = (name, pass, detail) => {
  if (!pass) failed++;
  console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail !== undefined ? ": " + detail : ""}`);
};

const rod = (name, type, x, L, d, material) => ({ id: name, name, type, x, L, d, material });
const duv = {
  name: "DuvYagi", f0: 910.525, gap: 3, polarization: "vertical", material: "aluminium",
  elements: [rod("Reflector", "reflector", 0, 158.6, 3, "aluminium"), rod("Driven", "driven", 39.8, 149, 3.175, "brass"), rod("D1", "director", 73.5, 142.3, 3, "aluminium"),
    rod("D2", "director", 163.8, 140.8, 3, "aluminium"), rod("D3", "director", 272.4, 138.3, 3, "aluminium"), rod("D4", "director", 378.6, 136.1, 3, "aluminium")],
};
const BED = { x: 256, y: 256, z: 256, corner: true };

const REF = require("./pod_reference.json").sets;
const [share, shares] = (process.argv[2] || "1/1").split("/").map(Number);
const mine = (i) => i % shares === share - 1;

(async () => {
  const Module = (await import(path.join(__dirname, "..", "src", "vendor", "manifold.js").replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:"))).default;
  const wasm = await Module();
  const m = 0.03252026871212343, zbRear = -20.043085013288053;
  const tail = { Ht: 38.3, w: 16.0, m, zb: (bx) => zbRear + m * (bx - (-32)) };
  const show = (o) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(" ");
  const PLAIN = { lace: "no", marks: "no" };
  // each solid's pieces are let go again: they pile up in the library's memory otherwise, and slow it to a crawl
  const pieces = (solid) => { const d = solid.decompose(), n = d.length; d.forEach((x) => x.delete()); return n; };
  const badSolids = (R) => R.parts.filter((p) => p.solid.status() !== "NoError" || p.solid.isEmpty() || pieces(p.solid) !== 1).map((p) => p.id);

  console.log("1. As node_pod.py makes it");
  REF.forEach(({ name, options, script: want }, i) => {
    if (!mine(i)) return;
    const L = YS.POD.layout(options, tail), off = [];
    const same = (what, a, b, e = 0.02) => { if ((a == null) !== (b == null) || (a != null && !(Math.abs(a - b) <= e))) off.push(`${what} ${a} vs ${b}`); };
    same("inside", L.BORE, want.bore, 0); same("the board at", L.BOARD_Z, want.board_z); same("the board's rail", L.RAIL_LOW, want.rail_low); same("the battery at", L.CELL_Z, want.cell_z);
    same("the core's top", L.CORE_TOP, want.core_top); same("the body's top", L.Z_TOP, want.z_top); same("the ceiling", L.Z_CEIL, want.z_ceil); same("the spine", L.SPINE[0], want.spine[0]);
    for (const p of L.ports) { const w = want.ports[p.where]; if (!w || Math.hypot(p.xy[0] - w[0], p.xy[1] - w[1]) > 0.02) off.push(`the ${p.where} port at ${p.xy} vs ${w}`); }
    if (want.sma && Math.hypot(L.smaAt[0] - want.sma[0], L.smaAt[1] - want.sma[1]) > 0.02) off.push(`the antenna's jack at ${L.smaAt} vs ${want.sma}`);
    truth(`${name} (${show(options)}): everything where the script puts it`, !off.length, off.join("; ") || `${L.BORE} mm inside, ${L.ports.length} ports`);
    // the lace is slow to make and only the body wears it, so it's left out where the body isn't measured
    const R = YS.POD.build(wasm, want.vol.pod_body ? options : Object.assign({}, options, PLAIN), tail);
    try {
      const bad = badSolids(R);
      truth(`${name}: every part a valid solid, in one piece`, !bad.length, bad.join(", ") || `${R.parts.length} parts`);
      const vols = Object.entries(want.vol).map(([id, v]) => { const p = R.parts.find((q) => q.id === id); return [id, p ? p.solid.volume() / 1000 : NaN, v]; });
      const far = vols.filter(([, js, py]) => !(Math.abs(js - py) <= 0.015 * py));
      truth(`${name}: the script's volumes, within 1.5%`, !far.length, (far.length ? far : vols).map(([id, js, py]) => `${id} ${js.toFixed(2)} vs ${py.toFixed(2)}`).join("; "));
    } finally {
      R.K.free();
    }
  });

  console.log("2. Every choice, and mixes of them");
  const C = YS.POD.CHOICES, each = [];
  // (with the lace where the choice changes what it runs round: the body's height, its top, its back, its front and its foot)
  const laced = ["battery", "top", "mount", "socket"];
  for (const [k, list] of Object.entries(C)) for (const [v] of list) if (v !== YS.POD.OPTIONS[k]) each.push(Object.assign({ [k]: v }, laced.includes(k) ? {} : PLAIN));
  each.push({ lace: "no" }, { marks: "no" }, Object.assign({ labels: "no" }, PLAIN), { hood: "no" }, { label: "DUVYAGI", lace: "no" }, { bore: "70" });
  // made-up mixes, the same ones every run
  let seed = 910525;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (l) => l[Math.floor(rnd() * l.length)];
  for (let i = 0; i < 24; i++) each.push(Object.assign(Object.fromEntries([...Object.entries(C).map(([k, l]) => [k, pick(l)[0]]), ["hood", pick(["yes", "no"])]]), PLAIN));
  // every nut and outside part clear of the next one. The SMA's hex is sunk in the floor, so beside a nut there's only its round body, 6.5 mm
  // across. The first pod's own places are the tightest: there a PG9's nut and the breather's just clear each other corner to corner (the
  // notes say to hold each nut with a flat toward the plug's middle), and the PG9 leaves the SMA 0.8 mm outside
  const closest = (L, o) => {
    const T = YS.POD.PORT_TYPES, all = L.ports.filter((p) => p.kind !== "patch").map((p) => { const t = T[p.kind]; return { at: p.xy, nut: t.nut[0] / Math.sqrt(3), out: Math.max(t.out[1], t.out[0] / Math.cos(Math.PI / 6)) / 2 }; });
    if (o.sma !== "no") all.push({ at: L.smaAt, nut: o.sma === "n" ? 22.9 / 2 : 3.25, out: o.sma === "n" ? 12 : 5 });
    let nut = Infinity, out = Infinity;
    all.forEach((a, i) => all.slice(0, i).forEach((b) => { const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]); nut = Math.min(nut, d - a.nut - b.nut); out = Math.min(out, d - a.out - b.out); }));
    return { nut, out, n: all.length };
  };
  let told = 0, slowest = 0;
  each.forEach((opts, i) => {
    if (!mine(i)) return;
    let R = null;
    const o = Object.assign({}, YS.POD.OPTIONS, opts), t0 = performance.now(), L = YS.POD.layout(o, tail), gap = closest(L, o);
    slowest = Math.max(slowest, (performance.now() - t0) / 1000);
    if (gap.n > 1) truth(`${show(opts)}: its ports clear of each other`, gap.nut > (L.BORE === 55 && !L.ports.some((p) => p.where === "switch" || p.kind === "patch") && o.sma !== "n" ? 0 : 0.9) && gap.out > 0.8, `${L.BORE} mm inside, nuts ${gap.nut.toFixed(1)} mm apart, outside parts ${gap.out.toFixed(1)}`);
    try {
      R = YS.POD.build(wasm, opts, tail);
      const bad = badSolids(R);
      truth(`${show(opts)}: valid, each part in one piece`, !bad.length, bad.join(", ") || `${R.parts.length} parts`);
    } catch (e) {
      told++;
      truth(`${show(opts)}: it says what doesn't fit`, /don't fit together in a pod: .+\. Change/.test(e.message) && !/undefined|NaN|TypeError/.test(e.message), e.message);
    } finally {
      if (R) R.K.free();
    }
  });
  truth("the ports' places are found in seconds, whatever's asked", slowest < 20, `${slowest.toFixed(1)} s at most`);
  for (const [bore, opts, says] of [[55, { battery: "2x18650_holder", board: "rak1w" }, /can't be 55 mm wide inside with those choices: beside that battery, the board needs \d\.\d mm more\. Ask for a wider one/], [58, { battery: "2x21700_trays" }, /the battery holder's corners need \d\.\d mm more/], [58, { switch: "yes", sma: "n", back: "pg9" }, /no place in the plug for|isn't room in the plug/]]) {
    let said = "it was made"; try { YS.POD.layout(Object.assign({ bore }, opts), tail); } catch (e) { said = e.message; }
    truth(`${bore} mm for ${show(opts)}: it says why not`, says.test(said), said);
  }
  truth("most mixes can be made", told <= each.filter((_, i) => mine(i)).length / 4, `${told} said no`);

  if (share !== 1) { console.log(failed ? `\n${failed} FAILED` : "\nAll passed"); process.exit(failed ? 1 : 0); }

  console.log("3. Fitted together on the antenna (the DuvYagi's own boom)");
  const r = YS.buildParts(wasm, duv, { mount: "pod", bed: BED, inPlace: true, coupon: false });
  const { Manifold, Mesh } = wasm;
  const solid = (p) => {
    const t = p.mesh.t, pos = new Float32Array(t.length * 9), tri = new Uint32Array(t.length * 3);
    t.forEach((tr, i) => tr.forEach((v, k) => { pos.set(v, 9 * i + 3 * k); tri[3 * i + k] = 3 * i + k; }));
    const mesh = new Mesh({ numProp: 3, vertProperties: pos, triVerts: tri });
    mesh.merge();
    return new Manifold(mesh);
  };
  const by = (id) => r.parts.find((p) => p.id === id);
  const boom = solid(by("boom_rear")), body = solid(by("pod_body")), core = solid(by("pod_core")), ring = solid(by("pod_ring"));
  const wedge = solid(by("pod_boom_wedge")), arm = solid(by("pod_solar_arm"));
  const meet = (a, b) => a.intersect(b).volume();
  truth("the rear boom's tail in the socket, no overlap", meet(boom, body) < 0.05, `${meet(boom, body).toFixed(3)} mm3`);
  truth("the wedge over the tail: clear of the body and on the tail", meet(wedge, body) < 0.05 && meet(wedge, boom) < 0.5, `${meet(wedge, body).toFixed(3)} / ${meet(wedge, boom).toFixed(3)} mm3`);
  truth("the side arm in the socket instead, no overlap", meet(arm, body) < 0.05, `${meet(arm, body).toFixed(3)} mm3`);
  truth("body, core and ring don't overlap", meet(body, core) < 0.05 && meet(body, ring) < 0.05 && meet(core, ring) < 0.05,
    `${meet(body, core).toFixed(3)} / ${meet(body, ring).toFixed(3)} / ${meet(core, ring).toFixed(3)} mm3`);
  // the boom sits in the socket, not in front of it: its end is within a millimetre of the socket's floor
  const tip = by("boom_rear").mesh.t.flat().reduce((a, v) => Math.min(a, v[0]), Infinity);
  truth("the tail goes all the way in", tip < -31.5 && tip > -32.5, `its end at x ${tip.toFixed(2)} (REAR is -32)`);

  console.log("4. Choices and notes");
  const hz = Object.assign({}, duv, { polarization: "horizontal" });
  const rh = YS.buildParts(wasm, hz, { mount: "pod", bed: BED, coupon: false });
  const bodyH = rh.parts.find((p) => p.id === "pod_body"), bodyV = YS.buildParts(wasm, duv, { mount: "pod", bed: BED, coupon: false }).parts.find((p) => p.id === "pod_body");
  truth("horizontal rods: the pod has no socket (a narrower body)", bodyH.size[0] < bodyV.size[0] - 20, `${bodyH.size[0].toFixed(1)} vs ${bodyV.size[0].toFixed(1)} mm`);
  const notes = YS.partsNotes(duv, r);
  truth("the notes ask for a brim under the body", /ON A BRIM/.test(notes) && /outer brim only, 8 mm/.test(notes));
  truth("the notes say what's been built and what hasn't been printed", /TESTED: one has been printed in ASA, built, and put up on a pole/.test(notes) && /NOT PRINTED YET: the other batteries, boards, tops and ports/.test(notes));
  const rak = YS.buildParts(wasm, duv, { mount: "pod", bed: BED, coupon: false, pod: { board: "rak1w", battery: "2x18650_holder", switch: "yes", front: "patch", sma: "n" } }), said = YS.partsNotes(duv, rak);
  truth("and follow the choices: the RAK's screws, the holder's, the switch, the patch and the N jack", ["RAK 1 W", "M2.5 x 6", "Four M3 x 6 screws for the holder", "latching push button", "breathable patch", "N female bulkhead jack"].every((w) => said.includes(w)),
    ["RAK 1 W", "M2.5 x 6", "Four M3 x 6 screws for the holder", "latching push button", "breathable patch", "N female bulkhead jack"].filter((w) => !said.includes(w)).join(", ") || "all there");
  truth("the notes give this pod's own O-ring", said.includes(`One ${rak.podSize.oring[0]} x ${rak.podSize.oring[1]} mm O-ring`) && rak.podSize.oring[0] > r.podSize.oring[0], `${rak.podSize.oring.join(" x ")} mm against ${r.podSize.oring.join(" x ")}`);
  const pad = YS.buildParts(wasm, duv, { mount: "pod", bed: BED, coupon: false, pod: { mount: "pad" } });
  truth("with the pad, the block, both plates and the painter pole socket are made", ["pod_mount_block", "pod_mount_wall", "pod_mount_magnet", "pod_pole_socket"].every((id) => pad.parts.some((p) => p.id === id)));
  truth("every part fits the owner's 256 mm bed", r.parts.every((p) => p.place.fits), r.parts.filter((p) => !p.place.fits).map((p) => p.id).join(", ") || "all");

  console.log(failed ? `\n${failed} FAILED` : "\nAll passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
