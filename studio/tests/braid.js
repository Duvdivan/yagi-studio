/*
 * The outside of the feed coax as part of the antenna (crooked.js design.braid), against nec2++.
 *
 *     node tests/braid.js            (a few minutes)
 *
 * The coax's braid is a wire soldered to one half of the driven element at the gap's edge, so three wires meet there. nec2++
 * has its own way of joining wires (current expansions matched at the junction, Burke and Poggio 1981), so agreeing with it
 * checks ours. On thin wire (0.2 mm), where nec2++ settles, the source one segment long and the gap here as long as it.
 */
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
for (const f of ["solver", "crooked", "rf", "tasks"]) require(path.join(__dirname, "..", "src", f + ".js"));
const YS = globalThis.YS;
const NEC_EXE = process.env.NEC2PP || path.join(os.homedir(), "Tools", "yagicad_dl", "yc633", "nec2++.exe");
let bad = 0;
const truth = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };

const F = 910.525, DIA = 0.2, SC = 1 + 0.0378 * Math.log10(3.175 / DIA);
const POS = [0, 39.8, 73.5, 163.8, 272.4, 378.6], LEN = [158.6, 149, 142.3, 140.8, 138.3, 136.1].map((L) => L * SC);

/** The same antenna in nec2++. seg: segment length, mm. */
function nec(els, feed, gap, braid, seg, dia) {
  const w = [], g = [];
  const wire = (a, b, r, n) => { w.push(`GW ${w.length + 1} ${n || Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / seg))} ${a.concat(b).map((v) => (v / 1000).toFixed(7)).join(" ")} ${(r / 1000).toFixed(7)}`); return w.length; };
  els.forEach((e, i) => {
    const z = (e.crook && e.crook.shift) || 0, top = (e.crook && e.crook.top) || 0;
    if (i !== feed) { wire([e.x, 0, z - e.L / 2], [e.x, 0, z + e.L / 2], dia / 2); return; }
    wire([e.x, 0, -e.L / 2 + top], [e.x, 0, -gap / 2], dia / 2);
    g.push(wire([e.x, 0, -gap / 2], [e.x, 0, gap / 2], dia / 2, 1));
    wire([e.x, 0, gap / 2], [e.x, 0, e.L / 2 + top], dia / 2);
  });
  const loads = [];
  if (braid) {
    let at = [els[feed].x, 0, -gap / 2], along = 0;
    for (const c of braid.path) {
      const len = Math.hypot(c[0] - at[0], c[1] - at[1], c[2] - at[2]), cuts = [0];
      for (const q of braid.chokes || []) for (const v of [q.at - q.length / 2 - along, q.at + q.length / 2 - along]) if (v > 0.5 && v < len - 0.5) cuts.push(v);
      cuts.push(len);
      const P = (u) => at.map((v, i) => v + (c[i] - v) * u / len);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const t = wire(P(cuts[i]), P(cuts[i + 1]), braid.d / 2), mid = along + (cuts[i] + cuts[i + 1]) / 2;
        const q = (braid.chokes || []).find((c2) => Math.abs(mid - c2.at) < c2.length / 2);
        if (q) { const n = +w[t - 1].split(" ")[2]; loads.push(`LD 4 ${t} 0 0 ${(q.z[0] / n).toFixed(5)} ${(q.z[1] / n).toFixed(5)}`); }
      }
      at = c; along += len;
    }
  }
  const L = ["CM braid", "CE", ...w, "GE 0", ...loads, `FR 0 1 0 0 ${F} 0`, `EX 0 ${g[0]} 1 0 1 0`, "RP 0 1 2 1000 90 0 0 180", "EN"];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "br-")), a = path.join(dir, "i.nec"), o = path.join(dir, "o.txt");
  fs.writeFileSync(a, L.join("\n") + "\n");
  cp.execFileSync(NEC_EXE, ["-i" + a, "-o" + o]);
  const t = fs.readFileSync(o, "utf8"), i = t.indexOf("ANTENNA INPUT PARAMETERS"), q = t.slice(t.indexOf("(WATTS)", i)).split("\n")[1].trim().split(/\s+/);
  const rows = t.slice(t.indexOf("RADIATION PATTERNS", i)).split("\n").slice(0, 12).map((l) => l.trim().split(/\s+/)).filter((r) => r.length > 5 && isFinite(+r[0]) && isFinite(+r[4]));
  fs.rmSync(dir, { recursive: true, force: true });
  return { z: [+q[6], +q[7]], g: +rows[0][4], fb: +rows[0][4] - +rows[1][4] };
}

const SEG = 1.4, GAP = SEG;
function ours(els, feed, braid, quality) {
  const d = { f0: F, feed, gap: GAP, z0: 50, material: "none", endCap: 0, elements: els, braid };
  for (const e of els) e.sigma = Infinity;
  if (braid) braid.material = "none";
  const r = YS.crooked.solve(YS.crooked.prepare(d, { quality: quality || "fine" }), F);
  return { z: r.z, g: r.gainDbd + 2.15, fb: r.fb };
}
YS.MATERIALS.none = { name: "none", sigma: Infinity };

const yagi = (crook) => POS.map((x, i) => ({ x, L: LEN[i], d: DIA, crook: (crook && crook[i]) || undefined, material: "none" }));
const dip = (crook) => [{ x: 0, L: 155, d: DIA, crook, material: "none" }];
const X = POS[1], c = (path2, chokes) => ({ path: path2, d: DIA, chokes });
const cases = [
  ["a dipole alone, no coax", dip(), 0, null],
  ["a dipole, 80 mm of coax square to it", dip(), 0, c([[-80, 0, -GAP / 2]])],
  ["a dipole, 250 mm of coax square to it", dip(), 0, c([[-250, 0, -GAP / 2]])],
  ["a dipole, coax 40 mm back then 200 mm down", dip(), 0, c([[-40, 0, -GAP / 2], [-40, 0, -200]])],
  ["a dipole 6 mm off center, coax 40 mm back then 200 mm down", dip({ top: 6 }), 0, c([[-40, 0, -GAP / 2], [-40, 0, -200]])],
  ["the Yagi, no coax", yagi(), 1, null],
  ["the Yagi, coax level back past the reflector", yagi(), 1, c([[X - 10, 8, -GAP / 2], [-200, 8, -GAP / 2]])],
  ["the Yagi, coax down just ahead of the reflector", yagi(), 1, c([[X - 10, 0, -GAP / 2], [4, 4, -20], [4, 4, -220]])],
  ["the same, with a 150 ohm ferrite 15 mm long at 60 mm", yagi(), 1, c([[X - 10, 0, -GAP / 2], [4, 4, -20], [4, 4, -220]], [{ at: 70, length: 15, z: [150, 50] }])],
  ["the same, reflector 5 mm and D1 4 mm off center", yagi({ 0: { shift: 5 }, 2: { shift: -4 } }), 1, c([[X - 10, 0, -GAP / 2], [4, 4, -20], [4, 4, -220]])],
];
if (!fs.existsSync(NEC_EXE)) console.log("skip  nec2++ not found at " + NEC_EXE);
else for (const [name, els, feed, br] of cases) {
  const a = ours(els, feed, br), n = nec(els, feed, GAP, br, SEG, DIA);
  const dz = Math.hypot(a.z[0] - n.z[0], a.z[1] - n.z[1]), dg = Math.abs(a.g - n.g), dfb = Math.abs(10 ** (-a.fb / 20) - 10 ** (-n.fb / 20));      // the back lobe's field against the front's: in dB a deep null exaggerates
  truth(name, dz < 1.5 && dg < 0.1 && dfb < 0.03, `here ${a.z[0].toFixed(1)} ${a.z[1] < 0 ? "-" : "+"} j${Math.abs(a.z[1]).toFixed(1)}, ${a.g.toFixed(2)} dBi, F/B ${a.fb.toFixed(1)}; nec2++ ${n.z[0].toFixed(1)} ${n.z[1] < 0 ? "-" : "+"} j${Math.abs(n.z[1]).toFixed(1)}, ${n.g.toFixed(2)}, ${n.fb.toFixed(1)}`);
}
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
