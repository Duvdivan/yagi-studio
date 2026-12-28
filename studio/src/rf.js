/*
 * Yagi Studio: the design model and the RF arithmetic round the solver. Transmission lines,
 * Touchstone files, exports and imports, and the starting designs. No DOM.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const CABLES = {               // velocity factor, and loss in dB per metre at 1 GHz (scales with sqrt f)
    rg178: { name: "RG178", vf: 0.695, lossAt1G: 1.6 },
    rg316: { name: "RG316", vf: 0.695, lossAt1G: 1.0 },
    rg174: { name: "RG174", vf: 0.66, lossAt1G: 1.05 },
    rg58: { name: "RG58", vf: 0.66, lossAt1G: 0.54 },
    lmr240: { name: "LMR-240", vf: 0.84, lossAt1G: 0.24 },
    lmr400: { name: "LMR-400", vf: 0.85, lossAt1G: 0.13 },
  };

  // ids outlive a reload, in saved designs, so a plain counter could hand out one already in use
  let nextId = 1;
  const newId = () => "e" + Date.now().toString(36) + "-" + (nextId++);

  /** Names follow position: the reflector and driven element keep theirs, directors count up. */
  function renameElements(elements) {
    let n = 0;
    for (const e of elements) {
      if (e.type === "director") e.name = "D" + (++n);
      else if (e.type === "driven") e.name = "Driven";
      else e.name = "Reflector";
    }
    return elements;
  }

  function makeDesign(o) {
    return Object.assign({
      name: "Untitled", f0: 915, band: [902, 928], z0: 50, gap: 3, material: "aluminium",
      polarization: "vertical", endCap: true, feedWire: 0, coil: 0, hairpin: null, seriesC: 0, boomFace: 10,   // added at the feed, off: coil nH across it, or a hairpin { length, spacing, d } mm; seriesC pF in series
      mast: { on: false, d: 42, behind: 100, length: 2000 },
      cable: { on: false, kind: "rg178", length: 150, vf: 0.695, lossAt1G: 1.6 },
      ground: { on: false, height: 6000, kind: "average" },
      asBuilt: null, notes: "", screws: true,   // screws: M3 screws will hold the rods, which the 3D print tab makes holes for; on unless turned off (the owner, 2026-11-29)
    }, o, { elements: renameElements(o.elements.map((e) => Object.assign({}, e, { id: /^[\w-]+$/.test(e.id || "") ? e.id : newId() }))) });      // an id goes into the page's markup, so it's only ever a plain word
  }

  /**
   * A rod's bends, as the general solver wants them. bend holds what you can measure, in mm: shift, how far the rod
   * sits to one side, and how far each tip is from straight: topF, botF along the boom, forward positive; topS, botS across it.
   * Each half is straight out to face, where it leaves the boom. A driven element's halves stay at the gap,
   * so its shift makes one half longer and the other shorter.
   */
  function crookOf(bend, L, face, driven) {
    if (!bend) return undefined;
    face = Math.max(0, Math.min(face, 0.45 * L));      // a boom taller than its rods can't be: the bend starts short of the tip whatever is typed
    const run = Math.max(L / 2 - face, 1);
    const half = (f, s) => {
      const t = Math.hypot(f || 0, s || 0);
      return t ? { deg: Math.asin(Math.min(t / run, 0.97)) * 180 / Math.PI, az: Math.atan2(s || 0, f || 0) * 180 / Math.PI, from: face } : undefined;
    };
    const c = {}, upper = half(bend.topF, bend.topS), lower = half(bend.botF, bend.botS);
    if (upper) c.upper = upper;
    if (lower) c.lower = lower;
    if (bend.shift) c[driven ? "top" : "shift"] = bend.shift;
    return Object.keys(c).length ? c : undefined;
  }


  /* Each kind after the Moxon registers its model here: { toSolver(design, offsets), shape(design) } (src/corner.js and those
     after it). shape gives the 3D view the kind's wires as paths (view3d.js drawShape). */
  YS.kindModels = YS.kindModels || {};
  YS.kindShape = (design) => (design && YS.kindModels[design.kind] && YS.kindModels[design.kind].shape ? YS.kindModels[design.kind].shape(design) : null);

  /** The design as the solver sees it, with the rods sorted along the boom. */
  function toSolver(design, offsets) {
    // a two-beam Yagi's rods aren't on one line, so it keeps each rod's y (src/twobeam.js)
    if (design.kind === "twobeam" && YS.twobeam) return YS.twobeam.toSolver(design, offsets);
    // a Moxon's two rods are bent into C shapes, their tips facing across a gap (src/moxon.js)
    if (design.kind === "moxon" && YS.moxon) return YS.moxon.toSolver(design, offsets);
    if (YS.kindModels[design.kind]) return YS.kindModels[design.kind].toSolver(design, offsets);     // the kinds after the Moxon register here
    const list = design.elements.slice().sort((a, b) => a.x - b.x);
    const feed = list.findIndex((e) => e.type === "driven");
    const off = offsets || design.asBuilt || null;
    const elements = list.map((e) => {
      let L = e.L;
      if (off) {
        if (e.type === "reflector") L += off.reflector || 0;
        else if (e.type === "driven") L += off.driven || 0;
        else L += off.directors || 0;
      }
      const face = design.boomFace === undefined ? 10 : design.boomFace;
      const out = { x: e.x, L, d: e.d, material: e.material || design.material };
      const crook = crookOf(e.bend, L, face, e.type === "driven");
      if (crook) { out.crook = crook; out.bend = e.bend; }
      if (e.sleeve) {
        // a sleeve dipole (src/dipole.js): e.L tip to tip, the lower e.sleeve.length a tube of e.sleeve.d, open at its end, its
        // top face at the gap's lower edge; the rod above solid, its end flat. The halves go to the general solver uneven
        // (crook.top) and stepped (crook.lowerA); an offset from the Tune tab lands on the rod above, which is what's trimmed
        const cap = design.endCap === false ? 0 : 0.10, a = e.d / 2, low = e.sleeve.length, up = L - low;
        out.L = up + low - cap * a;
        out.crook = { top: (up + cap * a - low) / 2, lowerA: e.sleeve.d / 2, stepAt: -(design.gap === undefined ? 3 : design.gap) / 2 };
        if (e.colin) {
          // a collinear (src/dipole.js): the rod above in sections, each joint a stub. The general solver's own collinear rod
          // takes it; the top section carries the flat end's extra length and any offset, as the rod above does
          const secs = e.colin.sections.slice(), extra = (L - e.L) + cap * a;
          secs[secs.length - 1] += extra;
          delete out.crook;
          out.L = L;
          out.colin = { below: low, lowerA: e.sleeve.d / 2, sections: secs, joints: secs.slice(1).map(() => ({ gap: e.colin.joint, stub: e.colin.stub })) };
        }
      }
      return out;
    });
    const s = { f0: design.f0, feed: feed < 0 ? 0 : feed, gap: design.gap, z0: design.z0, material: design.material, elements, feedWire: design.feedWire || 0, coil: design.coil || 0, hairpin: design.hairpin || null, seriesC: design.seriesC || 0, seriesStub: design.seriesStub || null, boomFace: design.boomFace === undefined ? 10 : design.boomFace };
    if (design.endCap === false) s.endCap = 0;
    if (design.braid && design.braid.path) s.braid = design.braid;      // the coax's outside as a wire of the antenna (crooked.js)
    if (design.mast && design.mast.on && design.polarization === "vertical") {
      const first = Math.min.apply(null, design.elements.map((e) => e.x));
      s.extra = [{ x: first - design.mast.behind, y: 0, L: design.mast.length, d: design.mast.d, material: "steel" }];
    }
    return s;
  }

  function boomLength(design) {
    const xs = design.elements.map((e) => e.x);
    return Math.max.apply(null, xs) - Math.min.apply(null, xs);
  }

  /* ------------ complex numbers as [re, im] ------------ */
  const cx = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
    abs: (a) => Math.hypot(a[0], a[1]),
    exp: (a) => { const m = Math.exp(a[0]); return [m * Math.cos(a[1]), m * Math.sin(a[1])]; },
  };

  const gammaOf = (z, z0) => cx.div([z[0] - z0, z[1]], [z[0] + z0, z[1]]);
  const zOfGamma = (g, z0) => { const r = cx.div([1 + g[0], g[1]], [1 - g[0], -g[1]]); return [r[0] * z0, r[1] * z0]; };
  /** A reflection measured against one impedance, as it would read against another. */
  const regamma = (g, from, to) => (Math.abs(from - to) < 1e-9 ? g : gammaOf(zOfGamma(g, from), to));
  const swrOfGamma = (g) => { const m = Math.min(cx.abs(g), 0.999999); return (1 + m) / (1 - m); };

  /** One-way loss in dB and electrical length in radians of a cable at f. */
  function cablePath(cable, f) {
    const lossDb = cable.lossAt1G * Math.sqrt(f / 1000) * cable.length / 1000;
    const beta = 2 * Math.PI * f * 1e6 / (cable.vf * 299792458) * cable.length / 1000;
    return { lossDb, beta };
  }

  /** Reflection at the far (VNA) end of a cable, from the reflection at the antenna. */
  function gammaThroughCable(g, cable, f) {
    const { lossDb, beta } = cablePath(cable, f);
    const a = -2 * lossDb * Math.LN10 / 20;
    return cx.mul(g, cx.exp([a, -2 * beta]));
  }

  /** The reverse: the reflection at the antenna, from what the VNA reads through the cable. */
  function gammaRemoveCable(g, cable, f) {
    const { lossDb, beta } = cablePath(cable, f);
    const a = 2 * lossDb * Math.LN10 / 20;
    return cx.mul(g, cx.exp([a, 2 * beta]));
  }

  /**
   * The cable's length from a reading with the feed shorted. A short reflects -1 at the antenna, so
   * the phase at the VNA gives the round trip, up to whole half-wavelengths; a rough length picks.
   */
  function cableFromShort(zShort, f, vf, roughMm, z0) {
    const g = gammaOf(zShort, z0);
    const phase = Math.atan2(g[1], g[0]);                 // = pi - 2 beta (mod 2 pi)
    const lamCable = vf * 299792458 / (f * 1e6) * 1000;   // mm
    const base = ((Math.PI - phase) / (4 * Math.PI)) * lamCable;
    const n = Math.max(Math.round((roughMm - base) / (lamCable / 2)), Math.ceil(-base / (lamCable / 2)));      // the nearest that's a length at all
    return { length: base + n * lamCable / 2, magnitude: cx.abs(g), step: lamCable / 2 };
  }

  /* ------------ Touchstone ------------ */
  /** Reads a .s1p: returns [{ f, g: [re, im] }] with f in MHz. Accepts RI, MA and DB. */
  function parseTouchstone(text) {
    let unit = 1e3, fmt = "MA", z0 = 50;      // the format's defaults, with no option line: GHz, magnitude and angle
    const pts = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.split("!")[0].trim();
      if (!line) continue;
      if (line[0] === "#") {
        // the unit, what was measured, how it's written and the impedance it's against, in whatever order they come
        const t = line.slice(1).trim().toUpperCase().split(/\s+/), UNITS = { HZ: 1e-6, KHZ: 1e-3, MHZ: 1, GHZ: 1e3 };
        t.forEach((w, i) => {
          if (UNITS[w]) unit = UNITS[w];
          else if (w === "RI" || w === "MA" || w === "DB") fmt = w;
          else if (w === "R") z0 = parseFloat(t[i + 1]) || 50;
          else if (/^[YZHG]$/.test(w)) throw new Error(`That file has ${w} parameters. Save the sweep again as S parameters (S11), which is what a .s1p usually holds.`);
        });
        continue;
      }
      const v = line.split(/\s+/).map(Number);
      if (v.length < 3 || v.some(isNaN)) continue;
      let g;
      if (fmt === "RI") g = [v[1], v[2]];
      else {
        const mag = fmt === "DB" ? Math.pow(10, v[1] / 20) : v[1], a = v[2] * Math.PI / 180;
        g = [mag * Math.cos(a), mag * Math.sin(a)];
      }
      pts.push({ f: v[0] * unit, g });
    }
    if (!pts.length) throw new Error("There are no readings in that file. Save the sweep again as a .s1p, from NanoVNA-Saver or with SAVE S1P on the NanoVNA.");
    return { points: pts, z0 };
  }

  /**
   * Readings as they're typed or pasted, a line each: MHz and SWR, or MHz, R and X (z0: what R and X are turned into a reflection
   * against). Takes decimal commas, a whole .s1p file's text, a table's heading, "1.4:1", and frequencies in Hz, kHz or GHz, said
   * or plain from their size (near: about where they should be, MHz). Returns { out, bad }: bad counts the lines it couldn't read.
   */
  function readReadings(text, z0, near) {
    if (/^\s*#.*\bS\b/im.test(text)) {
      try { const file = parseTouchstone(text); return { out: file.points.map((p) => ({ f: p.f, g: regamma(p.g, file.z0, z0) })).sort((a, b) => a.f - b.f), bad: 0 }; } catch (e) { return { out: [], bad: text.split(/\r?\n/).filter((l) => l.trim()).length }; }
    }
    const UNITS = { hz: 1e-6, khz: 1e-3, mhz: 1, ghz: 1e3 }, out = [], lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l[0] !== "!");
    let bad = 0;
    lines.forEach((raw, i) => {
      if (!i && !/\d/.test(raw)) return;      // a heading
      let unit = null;
      const line = raw.replace(/(\d)\s*([kmg]?hz)\b/i, (m, d, u) => { unit = UNITS[u.toLowerCase()]; return d; }).replace(/(\d)\s*:\s*1(?![\d.,])/, "$1").replace(/(\d)\s*(?:ohms?|Ω)/gi, "$1");
      // "910,5 1,35": where spaces or semicolons part the numbers and there's no point, a comma is a decimal one
      const comma = !/\./.test(line) && /\d[\s;]+-?\d/.test(line), v = (comma ? line.replace(/(\d),(?=\d)/g, "$1.") : line).split(/[\s,;]+/).filter(Boolean).map(Number);
      if (v.some(isNaN) || v.length < 2 || v[0] <= 0) { bad++; return; }
      const by = (k) => Math.abs(Math.log(v[0] * k / near)), k = unit || (near > 0 && by(1) > Math.log(5) ? [1, 1e-6, 1e-3, 1e3].find((q) => by(q) < Math.log(3)) || 1 : 1), f = +(v[0] * k).toPrecision(12);
      if (v.length >= 3) out.push({ f, g: gammaOf([v[1], v[2]], z0) });
      else if (v[1] >= 1) out.push({ f, swr: v[1] });
      else bad++;
    });
    return { out: out.sort((a, b) => a.f - b.f), bad };
  }

  function toTouchstone(rows, z0, comment) {
    const out = ["! " + (comment || "Yagi Studio simulation"), `# MHz S RI R ${z0}`];
    for (const r of rows) {
      const g = gammaOf(r.z, z0);
      out.push(`${r.f.toFixed(6)} ${g[0].toFixed(6)} ${g[1].toFixed(6)}`);
    }
    return out.join("\n") + "\n";
  }

  /* ------------ exports ------------ */
  const SIGMA = { aluminium: 3.5e7, brass: 1.5e7, copper: 5.8e7, steel: 1.4e6 };

  /** What an exported file can't hold of a design, though Yagi Studio counts it: each as a phrase. */
  function leftOut(design) {
    const out = [], pin = design.hairpin && design.hairpin.length > 0 ? design.hairpin : null, st = design.seriesStub && design.seriesStub.length > 0 ? design.seriesStub : null;
    if (pin) out.push(`a hairpin across the feed, ${pin.length} mm long, legs ${pin.spacing} mm apart`);
    else if (design.coil > 0) out.push(`a ${design.coil} nH coil across the feed`);
    if (st) out.push(`an open stub of ${(CABLES[st.cable] || { name: "coax" }).name} in series at the feed, ${st.length} mm long`);
    else if (design.seriesC > 0) out.push(`a ${design.seriesC} pF capacitor in series at the feed`);
    if (design.feedWire > 0) out.push("the coax's thin leads across the feed gap");
    if (design.elements.some((e) => e.bend && Object.keys(e.bend).some((k) => e.bend[k]))) out.push("the rods' bends and how far they sit off center");
    return out;
  }

  /** A NEC-2 deck for nec2++, 4nec2 or EZNEC, at the design's own frequency. Metres, elements along z. */
  function necDeck(design, opts) {
    const o = opts || {};
    const s = toSolver(design);
    const segs = o.segments || 31;
    const lines = ["CM " + design.name, "CM Written by Yagi Studio"];
    leftOut(design).forEach((w) => lines.push(`CM Not in this file: ${w}, which Yagi Studio counts`));
    lines.push("CE");
    s.elements.forEach((e, i) => {
      const x = (e.x / 1000).toFixed(6), h = (e.L / 2000).toFixed(6), r = (e.d / 2000).toFixed(7);
      lines.push(`GW ${i + 1} ${segs} ${x} 0 -${h} ${x} 0 ${h} ${r}`);
    });
    (s.extra || []).forEach((e, i) => {
      const n = s.elements.length + i + 1, x = (e.x / 1000).toFixed(6), h = (e.L / 2000).toFixed(6);
      lines.push(`GW ${n} 41 ${x} 0 -${h} ${x} 0 ${h} ${(e.d / 2000).toFixed(6)}`);
    });
    lines.push("GE 0");
    if (s.extra && s.extra.length) lines.push("EK");
    s.elements.concat(s.extra || []).forEach((e, i) => {
      const sig = SIGMA[e.material || design.material];
      if (sig) lines.push(`LD 5 ${i + 1} 0 0 ${sig.toExponential(4)}`);
    });
    const fs = o.freqs || [design.f0];
    const step = fs.length > 1 ? fs[1] - fs[0] : 0;
    lines.push(`FR 0 ${fs.length} 0 0 ${fs[0].toFixed(4)} ${step.toFixed(4)}`);
    lines.push(`EX 0 ${s.feed + 1} ${(segs >> 1) + 1} 0 1 0`);
    lines.push("RP 0 1 2 1000 90 0 0 180");
    lines.push("EN");
    return lines.join("\n") + "\n";
  }

  /** The metal whose conductivity is nearest, S/m. */
  const metalOf = (sigma) => Object.keys(SIGMA).reduce((a, b) => (Math.abs(Math.log(SIGMA[b] / sigma)) < Math.abs(Math.log(SIGMA[a] / sigma)) ? b : a));

  /**
   * A NEC deck of a Yagi: straight wires, parallel, along one boom, whichever way the deck has them. Its rods can lie along any
   * axis, be made of several wires end to end, and be in any unit with a GS card. A long rod behind the others is a mast. What can't
   * be read is refused with the reason, as a rod quietly left out would be another antenna.
   */
  function fromNec(text, name) {
    const wires = [], sigma = new Map(), bad = (why) => { throw new Error(`That NEC deck can't be opened: ${why}`); };
    let f0 = 0, feedTag = 0, allSigma = 0;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.split("'")[0].trim(), card = line.slice(0, 2).toUpperCase(), v = line.slice(2).trim().split(/[\s,]+/).map(Number);
      if (/^(GM|GX|GR|GA|GH|GC|SP|SM|SC)$/.test(card)) bad(`it has a ${card} card. Yagi Studio reads decks made of plain wires (GW), as Yagis usually are.`);
      if (card === "SY" || (card === "GW" && (v.length < 9 || v.slice(0, 9).some(isNaN)))) bad("it uses names in place of numbers (SY cards). Save it with the numbers filled in.");
      if (card === "GW") wires.push({ tag: v[0], a: v.slice(2, 5), b: v.slice(5, 8), r: v[8] });
      else if (card === "GS" && v[2] > 0) wires.forEach((w) => { w.a = w.a.map((q) => q * v[2]); w.b = w.b.map((q) => q * v[2]); w.r *= v[2]; });
      else if (card === "FR" && v[4] > 0) f0 = v[4] + (v[0] === 0 && v[1] > 1 ? (v[5] || 0) * (v[1] - 1) / 2 : 0);      // the middle of a sweep
      else if (card === "EX" && !feedTag) feedTag = v[1];
      else if (card === "LD" && v[0] === 5 && v[4] > 0) { if (v[1]) sigma.set(v[1], v[4]); else allSigma = v[4]; }
    }
    if (!wires.length) bad("it has no wires (GW cards).");
    for (const w of wires) { w.v = w.b.map((q, k) => q - w.a[k]); w.L = Math.hypot(...w.v); if (!(w.L > 0) || !(w.r > 0)) bad(`wire ${w.tag} has no ${w.L > 0 ? "thickness" : "length"}.`); }
    const along = [0, 1, 2].map((k) => wires.filter((w) => Math.abs(w.v[k]) > 0.99 * w.L).length), rod = along.indexOf(Math.max(...along));
    if (along[rod] < wires.length) bad("some of its wires aren't parallel to the others: a loop, a bent rod or a metal boom. Yagi Studio opens straight rods along one boom.");
    // the boom runs the way the rods are spread; pieces of one rod lie end to end at one place on it
    const spread = (k) => { const m = wires.map((w) => w.a[k]); return Math.max(...m) - Math.min(...m); }, [p, q] = [0, 1, 2].filter((k) => k !== rod).sort((a, b) => spread(b) - spread(a));
    if (wires.length > 1 && spread(q) > 0.02 * Math.max(spread(p), 1e-6)) bad("its rods aren't in one row.");
    let rods = [];
    for (const w of wires) {
      const x = w.a[p], lo = Math.min(w.a[rod], w.b[rod]), hi = Math.max(w.a[rod], w.b[rod]), same = rods.find((r) => Math.abs(r.x - x) < 1e-4), fed = w.tag === feedTag, sig = sigma.get(w.tag) || allSigma;
      if (!same) rods.push({ x, lo, hi, r: w.r, most: w.L, fed, sig });
      else { same.lo = Math.min(same.lo, lo); same.hi = Math.max(same.hi, hi); same.fed = same.fed || fed; if (w.L > same.most) { same.most = w.L; same.r = w.r; same.sig = sig; } }
    }
    rods.sort((a, b) => a.x - b.x);
    let feed = rods.findIndex((r) => r.fed);
    if (feed > (rods.length - 1) / 2 && rods.length > 2) { rods = rods.reverse().map((r) => Object.assign(r, { x: -r.x })); feed = rods.length - 1 - feed; }      // its beam goes the other way along the axis
    const fedL = (rods[Math.max(feed, 0)].hi - rods[Math.max(feed, 0)].lo) * 1000;
    f0 = f0 || Math.round(0.47 * 299792.458 / fedL);
    const lam = 299792.458 / f0, long = rods.filter((r) => (r.hi - r.lo) * 1000 > 0.8 * lam);
    let mast = null;
    if (long.length === 1 && long[0] === rods[0] && !long[0].fed && rods.length > 1) { mast = rods.shift(); feed--; } else if (long.length) bad("one of its rods is longer than a Yagi's can be.");
    feed = Math.max(0, feed);
    const mm = (v) => micron(v * 1000), first = rods[0].x;
    return makeDesign({
      name, f0, band: [f0 * 0.992, f0 * 1.008], polarization: rod === 2 ? "vertical" : "horizontal",
      elements: rods.map((r, i) => ({ type: typeFor(i, feed), x: mm(r.x - first), L: mm(r.hi - r.lo), d: mm(2 * r.r), material: r.sig ? metalOf(r.sig) : "perfect" })),
      mast: Object.assign({ on: false, d: 42, behind: 250, length: 2000 }, mast ? { on: true, d: mm(2 * mast.r), behind: mm(first - mast.x), length: mm(mast.hi - mast.lo) } : {}),
    });
  }

  // YagiCAD's metals, by the code in each rod's fourth column, in the order of its own list: Lossless, Copper, Aluminium, Brass,
  // Iron, Stainless steel, the 6063-T832 and 6061-T6 aluminium alloys, Steel (the owner's catch, 2026-11-12: every rod went out
  // as 0, lossless). The alloys and iron come in as the nearest metal the solver has.
  const YC_METALS = ["perfect", "copper", "aluminium", "brass", "steel", "steel", "aluminium", "aluminium", "steel"];
  const YC_CODE = { perfect: 0, copper: 1, aluminium: 2, brass: 3, steel: 5 };

  /** A YagiCAD 6 file. The format was worked out from YagiCAD's example models. Its summary's gain is in dBi. */
  function yc6(design, sim) {
    const s = toSolver(design);
    const a = sim || { gainDbd: -2.15, fb: 0, z: [0, 0] };
    const pad = (v) => v + "      ";
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0"), mm = String(today.getMonth() + 1).padStart(2, "0");
    const metal = (e) => String(YC_CODE[e.material || design.material || "aluminium"] ?? 2);
    const rows = s.elements.map((e, i) => [(e.L / 1000).toFixed(6), (e.x / 1000).toFixed(6), (e.d / 1000).toFixed(6), metal(e), "0", "31", i === s.feed ? "1" : "0", "0"].map(pad).join("") + "0");
    const lines = ["VK3DIP YAGICAD 6.0 FILE", design.name, `${dd}/${mm}/${today.getFullYear()}`, "Yagi Studio",
      `${rows.length} element Yagi for ${design.f0} MHz${leftOut(design).length ? `. Not in this file: ${leftOut(design).join("; ")}` : ""}`, (a.gainDbd + 2.15).toFixed(2), a.fb.toFixed(1), a.z[0].toFixed(1), a.z[1].toFixed(1), String(rows.length)]
      .concat(rows)
      .concat([String(design.f0), "100", "DIRECT", "0", "0", "0", "0", "0", "0", "0", String(design.z0), (s.elements[0].d / 1000).toFixed(6), "0", "0", "", "*****EOF*****"]);
    return lines.join("\r\n") + "\r\n";
  }

  /* ------------ imports ------------ */
  function typeFor(i, feed) { return i === feed ? "driven" : i < feed ? "reflector" : "director"; }

  /** Metres times 1000 leaves dust like 39.800000000000004: nobody cuts to better than a micron. */
  const micron = (mm) => Math.round(mm * 1000) / 1000;

  /** A design from a file, once every number the page needs is there; a part given as null is taken as left out. */
  function fromFile(o) {
    const c = {}, num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
    for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) c[k] = v;
    if (!Array.isArray(c.elements) || !c.elements.length) throw new Error("There are no rods in that file.");
    c.f0 = num(c.f0);
    if (!(c.f0 > 0)) throw new Error("That file doesn't say what frequency its antenna is for.");
    if (!(Array.isArray(c.band) && c.band.length === 2 && c.band.every((v) => num(v) > 0) && num(c.band[0]) < num(c.band[1]))) c.band = [c.f0 * 0.992, c.f0 * 1.008];
    c.band = c.band.map(num);
    c.elements = c.elements.map((e, i) => {
      const q = Object.assign({}, e, { x: num(e && e.x), L: num(e && e.L), d: num(e && e.d) });
      if (!isFinite(q.x) || !(q.L > 0) || !(q.d > 0)) throw new Error(`Rod ${i + 1} in that file has no ${!(q.L > 0) ? "length" : !(q.d > 0) ? "diameter" : "position"} this can read.`);
      return q;
    });
    if (!c.kind && !c.elements.some((e) => e.type === "driven")) c.elements.forEach((e, i) => { e.type = typeFor(i, Math.min(1, c.elements.length - 1)); });
    if (c.name !== undefined) c.name = String(c.name);
    for (const k of ["mast", "cable", "ground"]) if (c[k] !== undefined && typeof c[k] !== "object") delete c[k];
    const d = makeDesign(c), whole = makeDesign({ elements: [] });
    for (const k of ["mast", "cable", "ground"]) d[k] = Object.assign({}, whole[k], d[k]);      // with whatever of it the file left out
    if (d.tune) d.tune = Object.assign({ readings: [], measured: {}, range: null, sample: false, free: { directors: true, driven: true, reflector: false } }, d.tune);
    return d;
  }

  /** Accepts this app's JSON, the DuvYagi's own design files, a NEC deck, or a YagiCAD .YC6. */
  function importText(text, filename) {
    const name = (filename || "Imported").replace(/\.[^.]*$/, "");
    const t = text.trim();
    if (t[0] === "{") {
      let j;
      try { j = JSON.parse(t); } catch (e) { throw new Error("That design file is damaged or cut short. Download it again from the Cut list tab, and open that."); }
      if (j.elements) return fromFile(j);
      if (j.positions_mm && j.lengths_mm) {
        const feed = Math.max(0, (j.names || []).indexOf("driven"));
        return fromFile({
          name, f0: j.f0, band: [j.f0 * 0.992, j.f0 * 1.008],
          elements: j.positions_mm.map((x, i) => ({ type: typeFor(i, feed === 0 ? 1 : feed), x, L: j.lengths_mm[i], d: j.diameter_mm })),
        });
      }
      throw new Error("That JSON has no elements. Expected a Yagi Studio design.");
    }
    if (/^VK3DIP YAGICAD/.test(t)) {
      const l = t.split(/\r?\n/);
      const n = parseInt(l[9], 10);
      const rows = l.slice(10, 10 + n).map((r) => r.trim().split(/\s+/).map(Number));
      const feed = Math.max(0, rows.findIndex((r) => r[6] === 1));
      const f0 = parseFloat(l[10 + n]);
      return fromFile({
        name: l[1] || name, f0, band: [f0 * 0.992, f0 * 1.008],
        elements: rows.map((r, i) => ({ type: typeFor(i, feed), L: micron(r[0] * 1000), x: micron(r[1] * 1000), d: micron(r[2] * 1000), material: YC_METALS[r[3]] || "aluminium" })),
      });
    }
    if (/^\s*(CM|CE|GW)\b/m.test(t)) return fromNec(t, name);
    throw new Error("That file wasn't recognized. Try a Yagi Studio .json, a NEC deck (.nec) or a YagiCAD .YC6.");
  }

  /* ------------ starting designs ------------ */
  /** DL6WU-style spacings and lengths, as a starting point for any band and rod count. */
  function startingDesign(f0, count, diameter, material, driven) {
    const lam = 299792.458 / f0;
    const spacing = [0.2, 0.075, 0.18, 0.215, 0.25, 0.28, 0.3, 0.315, 0.33, 0.345, 0.36, 0.375, 0.39, 0.4];
    // thinner rods resonate longer: a log correction around 1% of a wavelength in diameter
    const corr = 1 + 0.03 * Math.log10(0.0096 * lam / diameter);
    const drivenD = (driven && driven.d) || diameter, drivenMetal = (driven && driven.material) || material;   // often not the same rod as the others
    const elements = [{ type: "reflector", x: 0, L: 0.495 * lam * corr, d: diameter }, { type: "driven", x: spacing[0] * lam, L: 0.46 * lam * (1 + 0.03 * Math.log10(0.0096 * lam / drivenD)), d: drivenD }];
    let x = elements[1].x;
    for (let i = 2; i < count; i++) {
      x += (spacing[i - 1] || 0.4) * lam;
      const taper = 0.44 - 0.012 * Math.min(i - 2, 8);
      elements.push({ type: "director", x, L: taper * lam * corr, d: diameter });
    }
    const fine = (v) => Math.round(v * 10) / 10;
    for (const e of elements) { e.x = fine(e.x); e.L = fine(e.L); e.material = e.type === "driven" ? drivenMetal : material; }
    return makeDesign({ name: `${count}-element ${Math.round(f0)} MHz`, f0, band: [f0 * 0.992, f0 * 1.008], material, elements });
  }

  // the first prototype, cad/parts.py's booms: the solver's reference tests use it, against nec2++ and the full-surface model
  const DUV_POS = [0, 39.8, 73.5, 163.8, 272.4, 378.6];
  const DUV_LEN = [158.6, 149.0, 142.3, 140.8, 138.3, 136.1];
  // the second, designed, printed, built and tuned in Yagi Studio (the owner, 2026-11-08): its YagiCAD file, and what the owner
  // measured on its rods (D3 not measured), from the Tune tab
  const DUV2_POS = [0, 46.2, 86.5, 167.9, 282.3, 381.0];
  const DUV2_LEN = [160.2, 151.9, 144.9, 142.0, 138.5, 137.1];
  const DUV2_MEASURED = [160.0, 151.2, 144.7, 142.2, null, 137.4];
  // the third and fourth, two of the same 8 dBd design, printed, built and swept (the owner, 2026-11-11): its file from Yagi
  // Studio's Design tab, at the design's lengths, which both were cut from
  const DUV8_POS = [0, 24.925, 40.9, 118.8, 195.0];
  const DUV8_LEN = [164.8, 156.6, 147.2, 144.6, 140.3];
  const IN = 25.4;

  const PRESETS = {
    duvyagi: () => {
      const d = makeDesign({
        name: "DuvYagi 10 dBd (as built)", f0: 910.525, band: [903.525, 917.525], material: "aluminium", gap: 3,
        radio: { use: "meshcore", title: "USA", f: 910.525, bw: 62.5, sf: 7, cr: 5, rule: "fcc" },
        notes: "Designed, printed, built and tuned in Yagi Studio: 3.00 mm aluminum with a 1/8 in brass driven element, its two-piece boom printed in ASA from the 3D print tab. Each half of the driven element was filed 2.4 mm from its cut length. Its NanoVNA showed SWR 1.35 at 910.525 MHz through 270 mm of RG178, and it was left as it is.",
        elements: DUV2_POS.map((x, i) => ({
          type: typeFor(i, 1), x, L: DUV2_LEN[i], d: i === 1 ? 3.175 : 3.0, material: i === 1 ? "brass" : "aluminium",
        })),
        cable: { on: true, kind: "rg178", length: 270, vf: 0.695, lossAt1G: 1.6 },
      });
      d.tune = { readings: [], measured: {}, range: [856, 965], target: 910.525, sample: false, free: { directors: true, driven: true, reflector: false } };
      d.elements.forEach((e, i) => { if (DUV2_MEASURED[i] !== null) d.tune.measured[e.id] = { L: DUV2_MEASURED[i] }; });
      return d;
    },
    duvyagi8: () => {
      const d = makeDesign({
        name: "DuvYagi 8 dBd", f0: 910.525, band: [908, 912], material: "aluminium", gap: 3, goals: { target: 8 },
        radio: { use: "meshcore", title: "USA", f: 910.525, bw: 62.5, sf: 7, cr: 5, rule: "fcc" },
        notes: "Designed in Yagi Studio and built twice: 3.00 mm aluminum with a 1/8 in brass driven element, its boom printed from the 3D print tab. Swept through about 250 mm of RG316, the first showed SWR 1.46 at 910.525 MHz (best 1.05 at 918.1 MHz), with rods of 162.7, 162.3, 146.9, 144.3 and 139.5 mm; the second SWR 1.18 (best 1.13 at 914.9 MHz), with 163.9, 160.8, 146.8, 144.4 and 138.5 mm. Both were left as they are. Both driven elements were cut longer than the design's 156.6 mm, and the Tune tab still read them several mm short. The likely cause is the measurement (the coax, the calibration), not the rods, though that isn't proven.",
        elements: DUV8_POS.map((x, i) => ({
          type: typeFor(i, 1), x, L: DUV8_LEN[i], d: i === 1 ? 3.175 : 3.0, material: i === 1 ? "brass" : "aluminium",
        })),
        cable: { on: true, kind: "rg316", length: 250, vf: 0.695, lossAt1G: 1.0 },
      });
      d.boomText = "DuvYagi 8dBd";
      d.feedWire = 0.3;                // the coax's center wire across the gap, ticked in the owner's file
      d.screws = true;
      d.tune = { readings: [], measured: {}, range: [856, 965], target: 910.525, sample: false, free: { directors: true, driven: true, reflector: false } };
      return d;
    },
    duvyagi1: () => makeDesign({
      name: "DuvYagi first prototype", f0: 910.525, band: [903.525, 917.525], material: "aluminium", gap: 3,
      radio: { use: "meshcore", title: "USA", f: 910.525, bw: 62.5, sf: 7, cr: 5, rule: "fcc" },
      notes: "The first printed prototype, on an earlier boom with a half lap joint: 3.00 mm aluminum with a 1/8 in brass driven element, at the design's lengths. Its best match measured about 9 MHz above the model's.",
      elements: DUV_POS.map((x, i) => ({
        type: typeFor(i, 1), x, L: DUV_LEN[i], d: i === 1 ? 3.175 : 3.0, material: i === 1 ? "brass" : "aluminium",
      })),
      cable: { on: false, kind: "rg178", length: 120, vf: 0.695, lossAt1G: 1.6 },
    }),
    gcarc: () => makeDesign({
      name: "GCARC 915 MHz (5 element)", f0: 915, band: [902, 928], material: "brass", gap: 1.5, coil: 15, goals: { target: 7.5 },
      notes: "w2mmdskunkworks' 915 MHz window Yagi: 1/16 in brass. Its driven element is cut short and matched with a 15 nH coil across the feed: one turn of 22 AWG insulated wire, 1/4 in across, its ends soldered to the two driven halves just outboard of the coax. Without the coil it's 36.5 - j20 ohm (YagiCAD's NEC-2), SWR about 1.8; with it, about 47 ohm, SWR 1.05. 7.72 dBd, F/B 16.3 dB.",
      elements: [0, 2.59375, 3.5625, 5.875, 8.656248].map((x, i) => ({
        type: typeFor(i, 1), x: x * IN, L: [6.281252, 6.0625, 5.656252, 5.593748, 5.531252][i] * IN, d: 0.063 * IN,
      })),
    }),
    eu868: () => startingDesign(869.525, 6, 3, "aluminium"),
    ism915: () => startingDesign(915, 5, 3, "aluminium"),
    two: () => startingDesign(146, 5, 6, "aluminium"),
    seventy: () => startingDesign(435, 7, 4, "aluminium"),
    ghz: () => startingDesign(1296, 10, 3, "copper"),
  };

  /* The first prototype's first readings, taken from photos of the NanoVNA screen. */
  const DUV_SWEEP = [
    { f: 860, swr: 2.9 }, { f: 880, swr: 2.15 }, { f: 895, swr: 1.92 }, { f: 905, swr: 1.92 }, { f: 910, swr: 1.86 },
    { f: 915, swr: 1.5 }, { f: 919, swr: 1.3 }, { f: 923, swr: 1.21 }, { f: 927, swr: 1.45 }, { f: 931, swr: 2.0 }, { f: 936, swr: 2.75 },
  ];

  Object.assign(YS, { CABLES, makeDesign, renameElements, newId, toSolver, crookOf, boomLength, cx, gammaOf, zOfGamma, regamma, swrOfGamma, cablePath,
    gammaThroughCable, gammaRemoveCable, cableFromShort, parseTouchstone, readReadings, toTouchstone, necDeck, yc6, leftOut, importText, startingDesign,
    PRESETS, DUV_SWEEP });
})(typeof globalThis !== "undefined" ? globalThis : this);
