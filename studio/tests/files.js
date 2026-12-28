/*
 * Files out and back (src/rf.js): does the same antenna, with the same answer, come back from a NEC deck and a YagiCAD file, and are
 * other programs' decks read right: rods along any axis, inches with a GS card, a rod in pieces, a beam pointing the other way, a mast
 * behind; and refused, with the reason, where they can't be. Touchstone files against 50 and 75 ohm. A cable's length from a short.
 *
 *     node tests/files.js            (seconds)
 */
const path = require("path"), SRC = path.join(__dirname, "..", "src");
for (const f of ["solver", "crooked", "rf", "radio", "braid", "dipole", "tasks", "guide"]) require(path.join(SRC, f + ".js"));
const YS = globalThis.YS;
let bad = 0;
const ok = (name, pass, detail) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail === undefined ? "" : ": " + detail}`); };
const at = (d) => YS.sweep(YS.toSolver(d), [d.f0], { quality: "draft" })[0];
const rods = (d) => d.elements.map((e) => `${e.x.toFixed(1)}/${e.L.toFixed(1)}/${(+e.d).toFixed(2)}/${e.material || d.material}`).join(" ");

console.log("1. Yagi Studio's own files, back again");
const withMast = YS.PRESETS.duvyagi(); withMast.mast = { on: true, d: 42, behind: 92, length: 2000 };
for (const [name, d] of [["DuvYagi 10 dBd", YS.PRESETS.duvyagi()], ["the first prototype", YS.PRESETS.duvyagi1()], ["with a mast behind it", withMast]]) {
  const deck = YS.necDeck(d), n = YS.importText(deck, "x.nec"), a = at(d), b = at(n);
  ok(`${name}, by NEC deck`, n.f0 === d.f0 && rods(n) === rods(d) && Math.abs(a.swr - b.swr) < 0.01 && Math.abs(a.gainDbd - b.gainDbd) < 0.01, `target ${n.f0} MHz, SWR ${b.swr.toFixed(2)}, ${b.gainDbd.toFixed(2)} dBd${n.mast.on ? `, a ${n.mast.d} mm mast ${n.mast.behind} mm behind` : ""}`);
  if (d.mast.on) continue;
  const y = YS.importText(YS.yc6(d, a), "x.YC6");
  ok(`${name}, by YagiCAD file`, y.f0 === d.f0 && rods(y) === rods(d), `target ${y.f0} MHz`);
}
{
  const d = YS.PRESETS.duvyagi8(); d.hairpin = { length: 12, spacing: 5, d: 0.64 }; d.seriesStub = { length: 30, vf: 0.695, z0: 50, cable: "rg178" }; d.elements[1].bend = { topF: 3 };
  const out = YS.necDeck(d).split("\n").filter((l) => /Not in this file/.test(l)).join(" ");
  ok("what a deck leaves out, it says", ["hairpin", "stub", "leads", "bends"].every((w) => out.includes(w)), out.replace(/CM Not in this file: /g, "").slice(0, 200));
  ok("and so does a YagiCAD file", /Not in this file: .*hairpin/.test(YS.yc6(d)));
}

console.log("\n2. Other programs' decks");
const X = [0, 46.2, 86.5, 167.9, 282.3, 381.0], L = [160.2, 151.9, 144.9, 142.0, 138.5, 137.1], m = (v) => (v / 1000).toFixed(6), tail = "GE 0\nEX 0 2 11 0 1 0\nFR 0 1 0 0 910.525 0\nEN\n";
const good = (d) => d.elements.length === 6 && d.elements.every((e, i) => Math.abs(e.x - X[i]) < 0.01 && Math.abs(e.L - L[i]) < 0.02) && d.elements[1].type === "driven" && d.f0 === 910.525;
const read = (name, deck, check) => { let d = null, why = ""; try { d = YS.importText(deck, "x.nec"); } catch (e) { why = e.message; } ok(name, !!d && (check || good)(d), d ? `${d.elements.length} rods, the first ${d.elements[0].L} mm, target ${d.f0} MHz` : why); };
read("rods along Y, the boom along X", "CM a\nCE\n" + X.map((x, i) => `GW ${i + 1} 21 ${m(x)} -${m(L[i] / 2)} 0 ${m(x)} ${m(L[i] / 2)} 0 0.0015`).join("\n") + "\n" + tail);
read("rods along X, the boom straight up", "CM a\nCE\n" + X.map((x, i) => `GW ${i + 1} 21 -${m(L[i] / 2)} 0 ${m(x)} ${m(L[i] / 2)} 0 ${m(x)} 0.0015`).join("\n") + "\n" + tail);
read("in inches, with a GS card", "CM a\nCE\n" + X.map((x, i) => `GW ${i + 1} 21 ${(x / 25.4).toFixed(5)} 0 -${(L[i] / 50.8).toFixed(5)} ${(x / 25.4).toFixed(5)} 0 ${(L[i] / 50.8).toFixed(5)} 0.05906`).join("\n") + "\nGS 0 0 0.0254\n" + tail);
read("its beam pointing the other way", "CM a\nCE\n" + X.map((x, i) => `GW ${i + 1} 21 -${m(x)} 0 -${m(L[i] / 2)} -${m(x)} 0 ${m(L[i] / 2)} 0.0015`).join("\n") + "\n" + tail);
read("a driven element in three pieces", "CM a\nCE\n" + X.map((x, i) => (i === 1 ? [[-L[1] / 2, -5], [-5, 5], [5, L[1] / 2]].map(([a, b], k) => `GW ${k ? 10 + k : 2} 7 ${m(x)} 0 ${m(a)} ${m(x)} 0 ${m(b)} 0.0016`).join("\n") : `GW ${i + 1} 21 ${m(x)} 0 -${m(L[i] / 2)} ${m(x)} 0 ${m(L[i] / 2)} 0.0015`)).join("\n") + "\n" + tail.replace("EX 0 2 11", "EX 0 11 4"));
read("a sweep, its target the middle", YS.necDeck(YS.PRESETS.duvyagi(), { freqs: [900.525, 902.525] }).replace(/FR .*/, "FR 0 11 0 0 900.525 2"), (d) => Math.abs(d.f0 - 910.525) < 1e-6);
const refuse = (name, deck, want) => { let why = ""; try { YS.importText(deck, "x.nec"); } catch (e) { why = e.message; } ok(name, want.test(why), why || "opened it"); };
refuse("a loop is refused", "CM a\nCE\nGW 1 5 0 0 0 0 0 0.1 0.001\nGW 2 5 0 0 0.1 0 0.1 0.1 0.001\n" + tail, /parallel/);
refuse("a deck built with moved copies is refused", "CM a\nCE\nGW 1 5 0 0 0 0 0 0.1 0.001\nGM 1 3 0 0 0 0.1 0 0\n" + tail, /GM card/);
refuse("names in place of numbers are refused", "CM a\nCE\nSY L=0.15\nGW 1 5 0 0 0 0 0 L 0.001\n" + tail, /SY cards/);
refuse("a wire with no length is refused", "CM a\nCE\nGW 1 5 0 0 0 0 0 0 0.001\n" + tail, /no length/);

console.log("\n3. Sweep files");
{
  const z = [60, 12], g = YS.gammaOf(z, 50), s1p = (opt) => `${opt}\n910.525 ${g[0].toFixed(8)} ${g[1].toFixed(8)}\n`;
  for (const opt of ["# MHz S RI R 50", "# MHz RI S R 50", "# S RI R 50 MHZ"]) { const r = YS.parseTouchstone(s1p(opt)), b = YS.zOfGamma(r.points[0].g, r.z0); ok(opt, Math.abs(r.points[0].f - 910.525) < 1e-6 && Math.abs(b[0] - 60) < 1e-3 && Math.abs(b[1] - 12) < 1e-3, `${r.points[0].f} MHz, ${b.map((v) => v.toFixed(2)).join(" + j")} ohm`); }
  const b = YS.zOfGamma(YS.regamma(g, 50, 75), 75);
  ok("a 50 ohm VNA's sweep against a 75 ohm design keeps its ohms", Math.abs(b[0] - 60) < 1e-6 && Math.abs(b[1] - 12) < 1e-6);
  let why = ""; try { YS.parseTouchstone("# MHz Z RI R 50\n910 1 2\n"); } catch (e) { why = e.message; } ok("Z parameters are refused", /Z parameters/.test(why), why);
}

console.log("\n3a. Readings typed or pasted, as people have them");
{
  const rd = (t, near) => YS.readReadings(t, 50, near || 910.525), show = (r) => r.out.map((p) => p.f + (p.swr ? " " + p.swr : " " + YS.zOfGamma(p.g, 50).map((v) => v.toFixed(1)).join("j"))).join(", ") + (r.bad ? `; ${r.bad} bad` : "");
  const is = (name, r, want, bad) => ok(name, r.out.length === want.length && r.bad === (bad || 0) && r.out.every((p, i) => Math.abs(p.f - want[i][0]) < 1e-6 && (want[i].length > 2 ? YS.zOfGamma(p.g, 50).every((v, k) => Math.abs(v - want[i][k + 1]) < 1e-6) : p.swr === want[i][1])), show(r));
  is("MHz and SWR", rd("900 2.1\n910.5 1.35"), [[900, 2.1], [910.5, 1.35]]);
  is("a heading, commas, and out of order", rd("MHz, SWR\n910, 1.40\n900, 2.10"), [[900, 2.1], [910, 1.4]]);
  is("decimal commas", rd("910,5 1,35\n915,5 1,5"), [[910.5, 1.35], [915.5, 1.5]]);
  is("SWR as 1.4:1", rd("900 2.1:1\n910 1.4 : 1"), [[900, 2.1], [910, 1.4]]);
  is("with units said", rd("910.5 MHz 1.35\n0.9155 GHz 1.5\n905500 kHz 47 -3"), [[905.5, 47, -3], [910.5, 1.35], [915.5, 1.5]]);
  is("in Hz, and in GHz, as their size shows", rd("900000000 2.1\n0.91 1.4"), [[900, 2.1], [910, 1.4]]);
  is("MHz left as they are on other bands", rd("144.5 1.3\n28.4 1.2", 146), [[28.4, 1.2], [144.5, 1.3]]);
  is("what isn't a reading is counted", rd("900 2.1\nabout 1.5\n910 0.4"), [[900, 2.1]], 2);
  const g = YS.gammaOf([60, 12], 50), r = rd(`! a sweep\n# HZ S RI R 50\n900000000 ${g[0]} ${g[1]}\n910000000 ${g[0]} ${g[1]}\n`);
  is("a .s1p's whole text", r, [[900, 60, 12], [910, 60, 12]]);
  for (const [name, want] of [["DuvYagi 10 dBd (as built)", "DuvYagi_10_dBd_as_built"], ["Яги 868", "Яги_868"], ["🐝🐝", "antenna"], ["Bob's \"roof\" <b>/Yagi\\", "Bob_s_roof_b_Yagi"], ["Zoë's Yagi", "Zoë_s_Yagi"]]) ok(`a file called after "${name}"`, YS.fileName(name) === want, YS.fileName(name));
}

console.log("\n4. A cable's length from a reading with its far end shorted");
for (const [real, rough] of [[150, 160], [100, 40], [100, 0], [60, 0], [250, 250]]) {
  const cable = { length: real, vf: 0.695, lossAt1G: 1.6 }, z = YS.zOfGamma(YS.gammaThroughCable([-1, 0], cable, 910.525), 50), r = YS.cableFromShort(z, 910.525, 0.695, rough, 50);
  ok(`${real} mm, guessed ${rough}`, Math.abs(r.length - real) < 0.5, `${r.length.toFixed(1)} mm`);
}

console.log("\n5. Every length scaled to another frequency, a dipole's too");
{
  const to = YS.radioFromEntry ? { use: "other", title: "x", f: 869.525 } : null, sizes = (d) => { const e = d.elements[0]; return e.colin ? [e.sleeve.length, ...e.colin.sections, e.colin.stub.length] : [e.sleeve.length, e.L - e.sleeve.length]; };
  for (const sections of [1, 2]) {
    const d = YS.dipole.blank({ f0: 910.525, band: [903, 918], mount: "top", sections }), was = sizes(d), k = 910.525 / 869.525;
    YS.applyRadio(d, to, true);
    ok(sections > 1 ? "a collinear's tube, sections and stubs" : "a sleeve dipole's rod and tube", sizes(d).every((v, i) => Math.abs(v - was[i] * k) < 0.11), sizes(d).map((v) => v.toFixed(1)).join(", "));
  }
}
console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
