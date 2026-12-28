/*
 * Yagi Studio: Build check and Tune for the kinds that aren't a row of straight rods (the Moxon, the HB9CV, the corner reflector,
 * the loop Yagi, the biquad and the two-beam Yagi). The owner's ask, 2026-12-28.
 *
 * A Yagi's tabs solve the antenna again for every build and every step of a fit, which its solver does in about a millisecond.
 * These need the general solver, which takes 15 to 450 ms for each frequency. So the antenna is solved once for each of a few
 * dozen versions of it, each with a size or two changed, at a few frequencies (crooked.js variants, shared out over the
 * workers), and a smooth surface is put through the answers (below: not through the feed's impedance itself), as a
 * polynomial in each change and in the frequency. Everything else reads that surface, in microseconds: the random builds, what
 * each size does, the fit to a sweep, and what to do about it. tests/kindtune.js checks it against full solves, and that a fit
 * finds changes put into a made-up sweep.
 *
 * Here for each kind, in ADAPT: its sizes, as a builder would measure them; how far off each comes out; which of them a sweep can
 * tell apart (the fit's groups); and what a builder can really change (its moves), in the order of how easily it's undone.
 * Nothing here touches the page. Millimetres, MHz, degrees.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const NODES = 6;            // frequencies it's solved at, over a range; between them it's read off the polynomial through them (nine did no better)
  const SPAN = 0.075;         // the range: this part of the target either side of it
  const copy = (d) => JSON.parse(JSON.stringify(d));

  /* ==================== the kinds ==================== */

  /* What a builder's hands and printer do to each class of size, typically (1 sigma), mm or degrees. */
  const CLASS = {
    cut: { label: "Cutting ± mm", def: 0.3 }, bend: { label: "Bending ± mm", def: 0.5 }, radius: { label: "Bend radius ± mm", def: 0.3 },
    print: { label: "Printed places ± mm", def: 0.3 }, line: { label: "Phasing line ± mm", def: 1 }, angle: { label: "Its angle ± degrees", def: 1 }, pin: { label: "Hairpin ± mm", def: 0.5 },
  };
  const el = (d, role) => d.elements.find((e) => e.role === role);
  const every = (s) => s.elements.map((_, i) => [i]);      // each of its rods a port; a mast behind isn't one
  const len = (role) => ({ get: (d) => el(d, role).L, set: (d, v) => { el(d, role).L = v; } });

  /* ---------- what changing a rod takes, in words, and what it costs ---------- */
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  /** Rods filed can't be put back; a longer one is a new rod, and the old one still fits. */
  const rodWork = (c, ids) => { const l = ids.map((id) => c[id] || 0), more = l.filter((v) => v > 0).length; return { undo: l.some((v) => v < 0) ? 2 : more ? 1 : 0, parts: more }; };
  const needs = (w) => (w.prints ? "A part to print again" : w.parts ? `${w.parts} new ${w.parts > 1 ? "pieces" : "piece"} to make` : w.undo === 2 ? "Nothing new to make, but a cut is for keeps" : "Nothing new to make");
  /** A straight rod split at the feed (halves, with the gap between) or in one piece: filed at its two outer tips, or cut again. */
  const rodStep = (name, was, by, gap, halves) => {
    const to = was + by;
    if (by < 0) return `<b>${name}:</b> file <b>${f1(-by / 2)} mm</b> off each of its two outer tips, to ${f1(to)} mm tip to tip${halves ? ` (${((to - gap) / 2).toFixed(2)} mm each half)` : ""}.`;
    return halves ? `<b>${name}:</b> cut two new halves of <b>${f1((to - gap) / 2 + 1)} mm</b>, and trim them to ${f1(to)} mm tip to tip on the VNA.` : `<b>${name}:</b> cut a new one at <b>${f1(to)} mm</b> (${f1(by)} mm longer).`;
  };
  const shorter = (c, id) => (c[id] || 0) < 0;

  const ADAPT = {
    moxon(d) {
      const m = d.moxon, wide = (role) => ({ get: (q) => (el(q, role).A === undefined ? q.moxon.A : el(q, role).A), set: (q, v) => { el(q, role).A = v; } });
      const over = el(d, "driven").d;      // a width is measured over the outsides
      return {
        unit: "dBi", dirs: [0, 180], ports: every, classes: ["cut", "bend", "radius", "print"],
        sizes: [
          Object.assign({ id: "driven", name: "Driven element, tip to tip along it", short: "Driven length", cls: "cut" }, len("driven")),
          Object.assign({ id: "reflector", name: "Reflector, tip to tip along it", short: "Reflector length", cls: "cut" }, len("reflector")),
          Object.assign({ id: "dwidth", name: "Driven element's width, over its outsides", short: "Driven width", cls: "bend", over }, wide("driven")),
          Object.assign({ id: "rwidth", name: "Reflector's width, over its outsides", short: "Reflector width", cls: "bend", over }, wide("reflector")),
          { id: "space", name: "Upright to upright, middle to middle", short: "Spacing", cls: "print", get: (q) => el(q, "driven").x - el(q, "reflector").x, set: (q, v) => { el(q, "driven").x = el(q, "reflector").x + v; } },
          { id: "radius", name: "The bends' radius, on the centerline", short: "Bend radius", cls: "radius", get: (q) => q.moxon.r, set: (q, v) => { q.moxon.r = Math.max(0.5, v); } },
        ],
        groups: [
          { id: "driven", name: "driven element", sizes: { driven: 1 }, lo: -9, hi: 7 },
          { id: "reflector", name: "reflector", sizes: { reflector: 1 }, lo: -9, hi: 7 },
        ],
        // the tips mustn't come closer than this, where the model, and the build, stop making sense
        ok: (q) => gapOf(q) >= 2.5, pairs: [["driven", "reflector", 4]],
        fit: ["driven", "reflector"], trim: "driven", mainGroup: "driven", trimText: "Trim the driven element's tips on a VNA", ends: (lo, hi, was, more) => `The driven element ends up between ${lo} and ${hi} mm along it, tip to tip (designed: ${was}). So cut it at least ${more} mm too long, and trim down.`,
        moves: () => [
          { id: "driven", vary: ["driven"], title: (c) => (shorter(c, "driven") ? "Trim the driven element's tips" : "Make the driven element longer"),
            why: "The least work. The driven element's length sets where the best match sits: shorter is higher in frequency. Its tips are also where it couples to the reflector, so go a little at a time." },
          { id: "both", vary: ["driven", "reflector"], title: () => "Change both rods", why: "The two set together: the driven element for the match, the reflector for the gain and the null behind." },
          { id: "reflector", vary: ["reflector"], worth: true, title: (c) => (shorter(c, "reflector") ? "Trim only the reflector's tips" : "Make only the reflector longer"), why: "The reflector moves the match as well as the null behind, through the gaps between the tips." },
        ],
        weigh: (c) => rodWork(c, ["driven", "reflector"]),
        /* the drawn sizes (A, B, C, D) again, from the rods' lengths and widths */
        settle(q) {
          const M = q.moxon, r2 = (v) => Math.round(v * 100) / 100, own = ["driven", "reflector"].map((r) => el(q, r).A).filter((v) => v !== undefined);
          if (own.length === 2) M.A = r2((own[0] + own[1]) / 2);
          M.B = r2(tailOf(q, "driven")); M.D = r2(tailOf(q, "reflector")); M.C = r2(gapOf(q));
        },
        steps(q, c) {
          const wire = q.moxon.form === "wire", out = [], m = q.moxon, gap = gapOf(changed(q, c)), was = gapOf(q);
          for (const id of ["driven", "reflector"]) {
            const by = c[id], e = el(q, id), name = id === "driven" ? "The driven element" : "The reflector";
            if (!by) continue;
            const to = e.L + by, A = e.A === undefined ? m.A : e.A;
            if (by < 0) out.push(`<b>${name}:</b> ${wire ? "snip" : "file"} <b>${f1(-by / 2)} mm</b> off each of its two tips, top and bottom.`);
            else out.push(`<b>${name}:</b> ${id === "driven" ? `cut two new halves of <b>${f1((to - q.gap) / 2)} mm</b> and bend them ${f1(A / 2 - m.r - q.gap / 2)} mm from their inner ends` : `cut a new one at <b>${f1(to)} mm</b> and bend it ${f1(A / 2 - m.r)} mm each side of its middle`}, as before: each tail comes out ${f1(by / 2)} mm longer.`);
          }
          if (out.length) out.push(`The gaps between the tips go from ${f1(was)} to <b>${f1(gap)} mm</b>, top and bottom.`);
          return out;
        },
      };
    },
    hb9cv() {
      return {
        unit: "dBi", dirs: [0, 180], ports: every, classes: ["cut", "print", "line"],
        sizes: [
          Object.assign({ id: "front", name: "Front rod, tip to tip", short: "Front rod", cls: "cut" }, len("driven")),
          Object.assign({ id: "rear", name: "Rear rod, tip to tip", short: "Rear rod", cls: "cut" }, len("rear")),
          { id: "space", name: "Rod to rod, middle to middle", short: "Rods' spacing", cls: "print", get: (q) => el(q, "driven").x - el(q, "rear").x, set: (q, v) => { el(q, "driven").x = el(q, "rear").x + v; } },
          { id: "line", name: "Phasing line, gap to gap", short: "Phasing line", cls: "line", free: true, get: (q) => q.hb9cv.line, set: (q, v) => { q.hb9cv.line = v; } },
        ],
        groups: [
          { id: "front", name: "front rod", sizes: { front: 1 }, lo: -10, hi: 8 },
          { id: "rear", name: "rear rod", sizes: { rear: 1 }, lo: -10, hi: 8 },
          { id: "line", name: "phasing line", sizes: { line: 1 }, lo: -10, hi: 10 },
        ],
        pairs: [["front", "rear", 2]], fit: ["front", "rear"], trim: "front", mainGroup: "front", trimText: "Trim the front rod's tips on a VNA", ends: (lo, hi, was, more) => `The front rod ends up between ${lo} and ${hi} mm tip to tip (designed: ${was}). So cut it at least ${more} mm too long, and trim down.`,
        moves: () => [
          { id: "front", vary: ["front"], title: (c) => (shorter(c, "front") ? "Trim the front rod's tips" : "Make the front rod longer"), why: "The least work. The coax meets the antenna at the front rod, so its length does the most to the match." },
          { id: "both", vary: ["front", "rear"], title: () => "Change both rods", why: "The two set together: the front rod for the match, the rear one for the gain and what comes in from behind." },
          { id: "line", vary: ["line"], worth: true, title: (c) => (shorter(c, "line") ? "Make the phasing line shorter" : "Make the phasing line longer"), why: "The line between the rods sets how far round the rear rod's current is. No rods change, and it's a few minutes with the coax." },
        ],
        weigh: (c) => { const w = rodWork(c, ["front", "rear"]); return c.line ? { undo: Math.max(1, w.undo), parts: w.parts + 1 } : w; },
        steps(q, c) {
          const out = [];
          if (c.front) out.push(rodStep("The front rod", el(q, "driven").L, c.front, q.gap, true));
          if (c.rear) out.push(rodStep("The rear rod", el(q, "rear").L, c.rear, q.gap, true));
          if (c.line) { const to = q.hb9cv.line + c.line, lead = YS.hb9cv.LINE.lead; out.push(`<b>The phasing line:</b> make a new one of ${YS.hb9cv.LINE.name}, <b>${f1(to)} mm</b> from gap to gap (it's ${f1(q.hb9cv.line)} mm now): ${f1(to - 2 * lead)} mm of jacket and braid and no more than ${lead} mm of lead each end. Cross it as before.`); }
          return out;
        },
      };
    },
    corner() {
      const S = { get: (q) => q.elements[0].x, set: (q, v) => { q.elements[0].x = v; q.corner.S = v; } };
      return {
        unit: "dBi", dirs: [0, 180], ports: () => [[0]], classes: ["cut", "print", "angle"],
        sizes: [
          { id: "dipole", name: "Dipole, tip to tip", short: "Dipole length", cls: "cut", get: (q) => q.elements[0].L, set: (q, v) => { q.elements[0].L = v; q.corner.Ld = v; } },
          Object.assign({ id: "S", name: "Dipole to the corner", short: "Dipole's distance", cls: "print" }, S),
          { id: "angle", name: "The corner's angle", short: "Corner's angle", cls: "angle", unit: "°", get: (q) => q.corner.angle, set: (q, v) => { q.corner.angle = v; } },
          { id: "height", name: "Reflector rods' length", short: "Reflector rods", cls: "cut", get: (q) => q.corner.rodLen, set: (q, v) => { q.corner.rodLen = v; } },
        ],
        groups: [
          { id: "dipole", name: "dipole", sizes: { dipole: 1 }, lo: -12, hi: 10 },
          { id: "S", name: "dipole's distance", sizes: { S: 1 }, lo: -14, hi: 14, lever: 0.5, say: (v) => `the dipole acts as if it were <b>${f1(Math.abs(v))} mm ${v < 0 ? "closer to" : "further from"}</b> the corner than you entered` },
        ],
        pairs: [["dipole", "S", 2]], fit: ["dipole", "S"], trim: "dipole", mainGroup: "dipole", trimText: "Trim the dipole's tips on a VNA", ends: (lo, hi, was, more) => `The dipole ends up between ${lo} and ${hi} mm tip to tip (designed: ${was}). So cut it at least ${more} mm too long, and trim down.`,
        moves: () => [
          { id: "dipole", vary: ["dipole"], title: (c) => (shorter(c, "dipole") ? "Trim the dipole's tips" : "Make the dipole longer"), why: "The dipole's length sets where the best match sits: shorter is higher in frequency. The gain hardly changes, as the reflector makes it." },
          { id: "both", vary: ["dipole", "S"], title: () => "Move the dipole, and set its length", why: "The dipole's distance from the corner sets the feed's resistance, and its length the frequency. The arm sets the distance, so it's printed again." },
        ],
        weigh: (c) => { const w = rodWork(c, ["dipole"]); return c.S ? { undo: Math.max(1, w.undo), parts: w.parts, prints: 1 } : w; },
        steps(q, c) {
          const out = [];
          if (c.dipole) out.push(rodStep("The dipole", q.elements[0].L, c.dipole, q.gap, true));
          if (c.S) out.push(`<b>The arm:</b> print it again with the dipole <b>${f1(q.corner.S + c.S)} mm</b> from the corner (it's ${f1(q.corner.S)} mm now). "Put this in the design" sets it, and the 3D print tab makes the arm.`);
          return out;
        },
      };
    },
    loopyagi(d) {
      const n = d.elements.length, called = (i) => (i === 0 ? "reflector loop" : i === 1 ? "fed loop" : d.elements[i].name), Cap = (s) => s[0].toUpperCase() + s.slice(1);
      const sizes = d.elements.map((e, i) => ({ id: "L" + i, name: `${Cap(called(i))}, a side, middle to middle of the wire`, short: `${Cap(called(i))}'s side`, cls: "bend", get: (q) => q.elements[i].L, set: (q, v) => { q.elements[i].L = v; } }));
      for (let i = 1; i < n; i++) sizes.push({ id: "x" + i, name: `${Cap(called(i))}'s place, from the reflector loop`, short: `${Cap(called(i))}'s place`, cls: "print", get: (q) => q.elements[i].x - q.elements[0].x, set: (q, v) => { q.elements[i].x = q.elements[0].x + v; } });
      sizes.push({ id: "radius", name: "The corners' radius, on the wire's centerline", short: "Corner radius", cls: "radius", get: (q) => q.loop.radius, set: (q, v) => { q.loop.radius = Math.max(0.5, v); } });
      const dirs = {};
      for (let i = 2; i < n; i++) dirs["L" + i] = 1;
      const groups = [{ id: "fed", name: "fed loop", sizes: { L1: 1 }, lo: -3.5, hi: 3, lever: 2 }];
      if (n > 2) groups.push({ id: "directors", name: n > 3 ? "directors" : "director", sizes: dirs, lo: -3, hi: 2.5, lever: 2 });
      groups.push({ id: "reflector", name: "reflector loop", sizes: { L0: 1 }, lo: -3, hi: 3, lever: 2 });
      return { unit: "dBi", dirs: [0, 180], ports: every, classes: ["bend", "print", "radius"], sizes, groups, fit: n > 2 ? ["fed", "directors"] : ["fed", "reflector"], extra: n > 2 ? "reflector" : null, trim: "fed", mainGroup: "fed", trimText: "Trim the fed loop's wire ends on a VNA", ends: (lo, hi, was, more) => `The fed loop ends up between ${lo} and ${hi} mm a side (designed: ${was}). So make it at least ${more} mm a side too big, and trim its wire ends in the window until the match is best.`,
        moves: () => [
          { id: "fed", vary: ["fed"], title: (c) => (shorter(c, "L1") ? "Make the fed loop smaller" : "Make the fed loop bigger"), why: "Only the loop the coax meets. It sets the match, and hardly touches the gain." },
          ...(n > 2 ? [{ id: "directors", vary: ["directors", "fed"], title: () => `Change ${n > 3 ? "all the directors" : "the director"}, and the fed loop to match`, why: `The ${n > 3 ? "directors decide" : "director decides"} where the gain peaks. ${n > 3 ? "Changed together they keep" : "It keeps"} the design's balance.` }] : []),
          { id: "reflector", vary: ["reflector", "fed"], title: () => "Change the reflector loop, and the fed loop to match", why: "The reflector loop sets what comes in from behind, and shifts the match a little." },
        ],
        weigh(c) {
          let undo = 0, parts = 0;
          for (const [id, v] of Object.entries(c)) { if (!v) continue; const w = loopWork(id === "L1", v); undo = Math.max(undo, w === "trim" ? 2 : w === "open" ? 0 : 1); parts += w === "new" ? 1 : 0; }
          return { undo, parts };
        },
        steps(q, c) {
          const out = [], LY = YS.loopyagi, r = q.loop.radius, same = new Map();
          for (const [id, by] of Object.entries(c)) {
            if (!by) continue;
            const i = +id.slice(1), e = q.elements[i], what = loopWork(i === 1, by), name = `The ${called(i)}`.replace("The D", "D");
            const wire = f1(LY.wireLength(e.L + by, r, i === 1 ? q.gap : 0));
            const how = what === "trim" ? `trim <b>${f1(-2 * by)} mm</b> off each of its two wire ends${i === 1 ? `, draw them back into the window and solder them again, ${q.gap} mm apart` : " at the sleeve, and close the loop up again, ends touching"}`
              : what === "open" ? `draw its two ends apart in the brass sleeve until there's <b>${f1(4 * by)} mm</b> between them, and solder them there`
                : `bend a new one, <b>${f1(e.L + by)} mm</b> a side, from ${wire} mm of wire (its former is on the 3D print tab once this is in the design)`;
            if (!same.has(how)) same.set(how, []);
            same.get(how).push(name);
          }
          for (const [how, names] of same) out.push(`<b>${names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0]}:</b> ${how}.`);
          return out;
        } };
    },
    biquad() {
      const b = (k) => ({ get: (q) => q.biquad[k], set: (q, v) => { q.biquad[k] = v; if (k === "side") q.elements[0].L = v; if (k === "S") q.elements[0].x = v; } });
      return {
        unit: "dBi", dirs: [0, 180], ports: () => [[0, 1]], classes: ["bend", "print", "radius"],      // the two diamonds, fed alike
        sizes: [
          Object.assign({ id: "side", name: "Each diamond, a side", short: "Diamonds' side", cls: "bend" }, b("side")),
          Object.assign({ id: "S", name: "Diamonds to the reflector's rods, middle to middle", short: "Distance", cls: "print" }, b("S")),
          Object.assign({ id: "t", name: "Each wire end above or below the middle, where they go in", short: "Wire ends' height", cls: "print" }, b("t")),
          Object.assign({ id: "radius", name: "The bends' radius, on the wire's centerline", short: "Bend radius", cls: "radius" }, b("radius")),
        ],
        groups: [
          { id: "side", name: "diamonds", sizes: { side: 1 }, lo: -4, hi: 4, lever: 2 },
          { id: "S", name: "distance to the reflector", sizes: { S: 1 }, lo: -9, hi: 9, lever: 0.5, say: (v) => `the diamonds act as if they were <b>${f1(Math.abs(v))} mm ${v < 0 ? "closer to" : "further from"}</b> the reflector than you entered` },
        ],
        pairs: [["side", "S", 2]], fit: ["side", "S"], trim: null, mainGroup: "side",
        moves: () => [
          { id: "side", vary: ["side"], title: (c) => (shorter(c, "side") ? "Bend the diamonds again, smaller" : "Bend the diamonds again, bigger"), why: "The diamonds' size sets where the best match sits: smaller is higher in frequency. It's two lengths of copper wire." },
          { id: "both", vary: ["side", "S"], title: () => "Move the diamonds, and set their size", why: "Their distance from the reflector sets the feed's resistance, and their size the frequency. The arm and the spreader set the distance, so those are printed again." },
        ],
        weigh: (c) => ({ undo: 1, parts: c.side ? 1 : 0, prints: c.S ? 1 : 0 }),
        steps(q, c) {
          const out = [], to = changed(q, c), wires = YS.biquad.pieces(to);
          if (c.side) out.push(`<b>The diamonds:</b> bend two new ones, <b>${f1(to.biquad.side)} mm</b> a side (they're ${f1(q.biquad.side)} mm now), from ${wires.map((w) => `${f1(w.L)} mm`).join(" and ")} of wire${wires.length === 1 ? " each" : ""}.`);
          if (c.S) out.push(`<b>The arm and the spreader:</b> print them again with the diamonds <b>${f1(to.biquad.S)} mm</b> from the reflector's rods (it's ${f1(q.biquad.S)} mm now). "Put this in the design" sets it, and the 3D print tab makes them.`);
          return out;
        },
      };
    },
    twobeam(d) {
      const roles = d.elements.map((e) => e.role), nm = { driven: "Driven element", centre: "Reflector", yellow: "Center director" }, sizes = [], arm = [];
      const name = (r) => nm[r] || `Director ${r}`;
      for (const r of roles) sizes.push(Object.assign({ id: r, name: `${name(r)}, tip to tip`, short: `${name(r)}`, cls: "cut" }, len(r)));
      for (const r of roles) if (r !== "driven") sizes.push({ id: "x" + r, name: `${name(r)}'s place, from the corner`, short: `${name(r)}'s place`, cls: "print",
        get: (q) => Math.hypot(el(q, r).x, el(q, r).y), set: (q, v) => { const e = el(q, r), k = v / (Math.hypot(e.x, e.y) || 1); e.x *= k; e.y *= k; } });
      if (d.hairpin && d.hairpin.length > 0) sizes.push({ id: "pin", name: "The hairpin, from the rod to its short", short: "Hairpin", cls: "pin", match: true, get: (q) => q.hairpin.length, set: (q, v) => { q.hairpin = Object.assign({}, q.hairpin, { length: Math.max(1, v) }); } });
      const all = {};
      roles.filter((r) => /^[AB]\d$/.test(r)).forEach((r) => { all[r] = 1; arm.push(r); });
      const groups = [{ id: "driven", name: "driven element", sizes: { driven: 1 }, lo: -9, hi: 8 }, { id: "directors", name: "directors", sizes: all, lo: -6, hi: 5 }];
      if (roles.includes("centre")) groups.push({ id: "centre", name: "reflector", sizes: { centre: 1 }, lo: -7, hi: 7 });
      return { unit: "dBd", dirs: [0, YS.twobeam.angleOf(d)], ports: every, classes: ["cut", "print"].concat(d.hairpin && d.hairpin.length > 0 ? ["pin"] : []), sizes, groups, fit: ["driven", "directors"], extra: roles.includes("centre") ? "centre" : null, trim: "driven", mainGroup: "driven", trimText: "Trim the driven element's tips on a VNA", ends: (lo, hi, was, more) => `The driven element ends up between ${lo} and ${hi} mm tip to tip (designed: ${was}). So cut it at least ${more} mm too long, and trim down.`, beams: true,
        moves: (q) => [
          { id: "driven", vary: ["driven"], title: (c) => (shorter(c, "driven") ? "Trim only the driven element" : "Make only the driven element longer"), why: "The least work. It deepens the match where you want it, and changes both beams alike." },
          { id: "directors", vary: ["directors", "driven"], title: () => "Change all the directors, and the driven element to match", why: "The directors decide where the gain peaks. Both arms' change alike, so the two beams stay even." },
          ...(roles.includes("centre") ? [{ id: "centre", vary: ["centre", "driven"], title: () => "Change the reflector, and the driven element to match", why: "The reflector behind the corner serves both beams at once." }] : []),
          ...(q.hairpin && q.hairpin.length > 0 ? [{ id: "pin", vary: ["pin"], title: () => "Move the hairpin's short", why: "No cutting: unsolder the short across the hairpin's legs and solder it in another place. It can be moved again." },
            { id: "pindriven", vary: ["pin", "driven"], title: () => "Move the hairpin's short, and set the driven element", why: "The rod sets where the best match sits and the hairpin how deep it is, so the two together reach further than either." }] : []),
        ],
        weigh: (c) => rodWork(c, roles),
        steps(q, c) {
          const out = [], done = new Set();
          for (const r of roles) {
            if (!c[r] || done.has(r)) continue;
            const other = /^[AB]\d$/.test(r) ? (r[0] === "A" ? "B" : "A") + r[1] : null, twin = other && c[other] === c[r] && el(q, other).L === el(q, r).L ? other : null;
            if (twin) done.add(twin);
            out.push(rodStep(r === "driven" ? "The driven element" : r === "centre" ? "The reflector" : r === "yellow" ? "The center director" : twin ? `Directors ${r} and ${twin}, each` : `Director ${r}`, el(q, r).L, c[r], q.gap, r === "driven"));
          }
          if (c.pin) out.push(`<b>The hairpin:</b> move its short to <b>${f1(q.hairpin.length + c.pin)} mm</b> from where its legs leave the rods (it's ${f1(q.hairpin.length)} mm now).`);
          return out;
        } };
    },
  };
  /** How a loop's side is changed by v mm: by trimming its ends, by drawing them apart in their sleeve, or with a new one. The wire round it changes four times as much. */
  function loopWork(fed, v) { return v < 0 ? (v >= -2 ? "trim" : "new") : !fed && 4 * v <= YS.loopyagi.JOIN.sleeve / 2 ? "open" : "new"; }
  /** The gap between a Moxon's tips as its rods, widths and spacing leave it. */
  function gapOf(d) { return el(d, "driven").x - el(d, "reflector").x - tailOf(d, "driven") - tailOf(d, "reflector"); }
  /** One of its tails, from the corner's line to its tip. */
  function tailOf(d, role) { const m = d.moxon, e = el(d, role); return (e.L + 2 * (2 - Math.PI / 2) * m.r - (e.A === undefined ? m.A : e.A)) / 2; }

  const kindOf = (d) => (d && ADAPT[d.kind] ? d.kind : null);
  /** A design's sizes, groups and the rest, or null for a Yagi or a dipole, which have their own. */
  function of(d) {
    const k = kindOf(d);
    if (!k) return null;
    const a = ADAPT[k](d);
    return Object.assign({ kind: k, ok: () => true, extra: null, beams: false }, a, { size: (id) => a.sizes.find((s) => s.id === id), group: (id) => a.groups.find((g) => g.id === id) });
  }

  /** The design with some of its sizes changed: by, { size: how much }. */
  function changed(design, by) {
    const d = copy(design), a = of(design);
    for (const [id, v] of Object.entries(by)) if (v) { const s = a.size(id); s.set(d, s.get(d) + v); }
    return d;
  }
  /** A group's change as its sizes': { driven: -2 } to { driven: -2 }, { directors: 1 } to { A1: 1, B1: 1, ... }. */
  function asSizes(a, by) {
    const out = {};
    for (const [id, v] of Object.entries(by)) for (const [s, k] of Object.entries((a.group(id) || { sizes: { [id]: 1 } }).sizes)) out[s] = (out[s] || 0) + k * v;
    return out;
  }
  /** What the solver's given: the rods alone, whatever is soldered at the feed left to feedMatch. */
  const bare = (design) => Object.assign(YS.toSolver(design), { coil: 0, hairpin: null, seriesC: 0, seriesStub: null });

  /* ==================== the surface ====================
     Put through the feed's impedance itself, a polynomial fails near a resonance: a director a few mm too long turns from
     directing to reflecting, and no low power of its length follows that. So each rod that resonates is taken as a port at its
     middle, and what the polynomials go through is the ports' open-circuit impedances and the field of 1 A in each: with their
     middles open the rods are two quarter waves that hardly resonate, so these change slowly and almost separately with each size
     (the induced EMF method's view of a Yagi). Closing the ports again is exact algebra, and brings the resonances back. */

  const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]], cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  /** A symmetric matrix kept as its lower rows, [re, im] of each, turned over (Gauss-Jordan with pivoting): to an n x 2n array. */
  function inverse(low, n) {
    const A = new Float64Array(4 * n * n), W = 4 * n, at = (i, j) => { const [p, q] = i >= j ? [i, j] : [j, i]; return 2 * (p * (p + 1) / 2 + q); };
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { A[i * W + 2 * j] = low[at(i, j)]; A[i * W + 2 * j + 1] = low[at(i, j) + 1]; } A[i * W + 2 * (n + i)] = 1; }
    for (let c = 0; c < n; c++) {
      let p = c, m = -1;
      for (let r = c; r < n; r++) { const v = A[r * W + 2 * c] ** 2 + A[r * W + 2 * c + 1] ** 2; if (v > m) { m = v; p = r; } }
      if (p !== c) for (let j = 0; j < W; j++) { const t = A[c * W + j]; A[c * W + j] = A[p * W + j]; A[p * W + j] = t; }
      const dr = A[c * W + 2 * c] / m, di = -A[c * W + 2 * c + 1] / m;
      for (let j = 2 * c; j < W; j += 2) { const r = A[c * W + j], i = A[c * W + j + 1]; A[c * W + j] = r * dr - i * di; A[c * W + j + 1] = r * di + i * dr; }
      for (let r = 0; r < n; r++) if (r !== c) {
        const fr = A[r * W + 2 * c], fi = A[r * W + 2 * c + 1];
        if (fr || fi) for (let j = 2 * c; j < W; j += 2) { const ar = A[c * W + j], ai = A[c * W + j + 1]; A[r * W + j] -= fr * ar - fi * ai; A[r * W + j + 1] -= fr * ai + fi * ar; }
      }
    }
    return (i, j) => [A[i * W + 2 * (n + j)], A[i * W + 2 * (n + j) + 1]];
  }

  /** The ports' currents for 1 V at port p with the others closed: one column of that inverse, in a third of the time. */
  function closed(low, n, p) {
    const W = 2 * n + 2, A = new Float64Array(n * W);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { const [a, b] = i >= j ? [i, j] : [j, i], k = 2 * (a * (a + 1) / 2 + b); A[i * W + 2 * j] = low[k]; A[i * W + 2 * j + 1] = low[k + 1]; } }
    A[p * W + 2 * n] = 1;
    for (let c = 0; c < n; c++) {
      let q = c, m = -1;
      for (let r = c; r < n; r++) { const v = A[r * W + 2 * c] ** 2 + A[r * W + 2 * c + 1] ** 2; if (v > m) { m = v; q = r; } }
      if (q !== c) for (let j = 2 * c; j < W; j++) { const t = A[c * W + j]; A[c * W + j] = A[q * W + j]; A[q * W + j] = t; }
      const dr = A[c * W + 2 * c] / m, di = -A[c * W + 2 * c + 1] / m;
      for (let r = c + 1; r < n; r++) {
        const ar = A[r * W + 2 * c], ai = A[r * W + 2 * c + 1], fr = ar * dr - ai * di, fi = ar * di + ai * dr;
        if (fr || fi) for (let j = 2 * c + 2; j < W; j += 2) { const x = A[c * W + j], y = A[c * W + j + 1]; A[r * W + j] -= fr * x - fi * y; A[r * W + j + 1] -= fr * y + fi * x; }
      }
    }
    const I = new Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let x = A[r * W + 2 * n], y = A[r * W + 2 * n + 1];
      for (let j = r + 1; j < n; j++) { const u = A[r * W + 2 * j], v = A[r * W + 2 * j + 1]; x -= u * I[j][0] - v * I[j][1]; y -= u * I[j][1] + v * I[j][0]; }
      const dr = A[r * W + 2 * r], di = A[r * W + 2 * r + 1], d = dr * dr + di * di;
      I[r] = [(x * dr + y * di) / d, (y * dr - x * di) / d];
    }
    return I;
  }

  /** The coefficients that come nearest the answers, for each quantity: rows of what each term is at a point, rest what's wanted there. */
  function leastSquares(rows, rest, nq) {
    const n = rows[0].length, A = Array.from({ length: n }, (_, i) => ({ row: Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? 1e-10 : 0)), rhs: Float64Array.from({ length: nq }, (_, q) => rows.reduce((s, r, k) => s + r[i] * rest[k][q], 0)) }));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r].row[c]) > Math.abs(A[p].row[c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const k = A[r].row[c] / A[c].row[c]; for (let j = c; j < n; j++) A[r].row[j] -= k * A[c].row[j]; for (let q = 0; q < nq; q++) A[r].rhs[q] -= k * A[c].rhs[q]; }
    }
    return A.map((r, i) => Array.from(r.rhs, (x) => x / r.row[i]));
  }

  /** Frequencies to solve at, and the weights of the polynomial through them (Chebyshev's points, the barycentric formula). */
  function nodesOver(lo, hi, n) {
    const f = [], w = [];
    for (let j = 0; j < n; j++) { f.push(0.5 * (lo + hi) - 0.5 * (hi - lo) * Math.cos(Math.PI * j / (n - 1))); w.push((j % 2 ? -1 : 1) * (j === 0 || j === n - 1 ? 0.5 : 1)); }
    return { f, w };
  }

  /** Which changes to a size are solved: far both ways for one that's cut, trimmed or fitted, a little each way for the rest. */
  const FAR = [-1, -0.5, 0.5, 1], NEAR = [-1, 1];
  function pointsFor(a, s, far) {
    if (s.match || s.free) return [];                     // a hairpin, or the HB9CV's line: algebra, not a solve
    const g = a.groups.find((q) => q.sizes[s.id]);
    if (g) { const mid = 0.5 * (g.lo + g.hi), half = 0.5 * (g.hi - g.lo); return FAR.map((v) => mid + v * half); }
    return NEAR.map((v) => v * far(s));
  }

  /**
   * The surface: the antenna solved with each of its sizes changed, one at a time, in the workers, and a polynomial for each size
   * put through the answers at each frequency; two sizes' changes add. run(type, payload): the pool's; workers: how many. lo, hi: the
   * frequencies it's for. Returns plain data, for `at`.
   */
  async function surface(run, workers, design, lo, hi, o) {
    const a = of(design), { f, w } = nodesOver(lo, hi, (o && o.nodes) || NODES), s0 = bare(design), mm = YS.mmFor(design.f0);
    const reach = (s) => (s.cls === "angle" ? 3 : 1.2 * mm), vars = [], solvers = [s0];
    a.sizes.forEach((s) => {
      const pts = pointsFor(a, s, reach).map((v) => (a.groups.some((g) => g.sizes[s.id]) ? v * mm : v)).filter((v) => { const q = changed(design, { [s.id]: v }); return a.ok(q); });
      if (!pts.length) return;
      vars.push({ id: s.id, pts, first: solvers.length, lo: Math.min(...pts), hi: Math.max(...pts) });
      pts.forEach((v) => solvers.push(bare(changed(design, { [s.id]: v }))));
    });
    // two sizes that work on each other, changed together too: the Moxon's two rods, whose tips face each other across the gap
    const pairs = (a.pairs || []).map(([p, q, m]) => {
      const [A, B] = [p, q].map((id) => vars.find((v) => v.id === id)), few = (v) => (m === 2 ? [v.lo, v.hi] : v.pts), pts = few(A).flatMap((x) => few(B).map((y) => [x, y])).filter(([x, y]) => a.ok(changed(design, { [p]: x, [q]: y })));
      const powers = []; for (let i = 1; i <= m; i++) for (let j = 1; j <= m; j++) powers.push([i, j]);
      powers.sort((x, y) => x[0] + x[1] - y[0] - y[1] || x[0] - y[0]);
      const out = { a: vars.indexOf(A), b: vars.indexOf(B), pts, first: solvers.length, powers: powers.slice(0, Math.max(1, m === 2 ? pts.length : Math.floor(0.75 * pts.length))) };      // fewer powers than points: least squares
      pts.forEach(([x, y]) => solvers.push(bare(changed(design, { [p]: x, [q]: y }))));
      return out;
    });
    const ports = a.ports(s0), feed = ports.findIndex((l) => l.includes(s0.feed)), n = ports.length, nd = a.dirs.length, nz = n * (n + 1), nq = nz + 4 * n * nd;
    // each frequency's versions, shared out: every job needs the first, unchanged one too
    const extra = solvers.length - 1, each = Math.max(1, Math.min(Math.ceil(extra / 4), Math.round(Math.max(1, workers) / f.length))), size = Math.ceil(extra / each), jobs = [];
    f.forEach((fq, j) => { for (let i = 0; i < each; i++) { const from = 1 + i * size, part = solvers.slice(from, from + size); if (part.length || !i) jobs.push({ j, from, solvers: [s0, ...part], f: fq }); } });
    let done = 0;
    const got = await Promise.all(jobs.map((q) => run("kindVariants", { solvers: q.solvers, ports, f: q.f, dirs: a.dirs }).then((r) => { if (o && o.onDone) o.onDone(++done, jobs.length); return r; })));
    // each version's ports opened: impedances, and the field of 1 A in each port
    const open = ({ y, e }) => {
      const Z = inverse(y, n), out = new Float64Array(nq);
      for (let p = 0, k = 0; p < n; p++) for (let q = 0; q <= p; q++) { const z = Z(p, q); out[k++] = z[0]; out[k++] = z[1]; }
      for (let p = 0; p < n; p++) for (let d = 0; d < nd; d++) for (let t = 0; t < 4; t += 2) {
        let v = [0, 0];
        for (let q = 0; q < n; q++) { const i = 4 * (q * nd + d) + t; v = cadd(v, cmul([e[i], e[i + 1]], Z(q, p))); }
        out[nz + 4 * (p * nd + d) + t] = v[0]; out[nz + 4 * (p * nd + d) + t + 1] = v[1];
      }
      return out;
    };
    const vals = f.map(() => new Array(solvers.length));
    got.forEach((r, i) => { const { j, from } = jobs[i]; r.forEach((q, k) => { if (k) vals[j][from + k - 1] = open(q); else if (!vals[j][0]) vals[j][0] = open(q); }); });
    // for each size, the polynomial with no constant through its points: coef[node][var][power - 1][quantity]
    const coef = vals.map((V) => vars.map((v) => leastSquares(v.pts.map((x) => v.pts.map((_, k) => (x / v.hi) ** (k + 1))), v.pts.map((_, i) => Float64Array.from({ length: nq }, (_, q) => V[v.first + i][q] - V[0][q])), nq)));
    // and what's left over where two are changed together
    const cross = vals.map((V, j) => pairs.map((p) => {
      const va = vars[p.a], vb = vars[p.b], single = (i, x, q) => { let s = 0, k = 1; for (const c of coef[j][i]) { k *= x; s += k * c[q]; } return s; };
      const rows = p.pts.map(([x, y]) => p.powers.map(([i, k]) => (x / va.hi) ** i * (y / vb.hi) ** k));
      const rest = p.pts.map(([x, y], i) => Float64Array.from({ length: nq }, (_, q) => V[p.first + i][q] - V[0][q] - single(p.a, x / va.hi, q) - single(p.b, y / vb.hi, q)));
      return leastSquares(rows, rest, nq);
    }));
    return { kind: a.kind, vars: vars.map(({ id, lo: l, hi: h }) => ({ id, lo: l, hi: h })), base: vals.map((V) => Array.from(V[0])), coef, pairs: pairs.map(({ a: x, b: y, powers }) => ({ a: x, b: y, powers })), cross, f, w, n, nd, nz, nq, feed, lo, hi, beams: a.beams, lead: YS.buildWires(s0, { quality: "draft" })[s0.feed].leadX || 0, line: s0.phasing || null };
  }

  /**
   * The antenna with its sizes changed, by { size: how much }, read off the surface: solve(f) gives { z, h }: the feed's own impedance
   * [R, X], and the field for 1 A there in each direction; zOnly, only z. The phasing line's length, by.line, is algebra.
   */
  function at(T, by, zOnly) {
    const { n, nd, nz } = T, m = zOnly ? nz : T.nq, line = T.line ? Object.assign({}, T.line, { length: T.line.length + (by.line || 0) }) : null;
    const node = T.base.map((b, j) => {
      const out = Float64Array.from(b.length === m ? b : b.slice(0, m));
      T.vars.forEach((v, i) => { const x = (by[v.id] || 0) / v.hi; if (!x) return; let p = 1; for (const c of T.coef[j][i]) { p *= x; for (let q = 0; q < m; q++) out[q] += p * c[q]; } });
      T.pairs.forEach((r, i) => { const x = (by[T.vars[r.a].id] || 0) / T.vars[r.a].hi, y = (by[T.vars[r.b].id] || 0) / T.vars[r.b].hi; if (x && y) r.powers.forEach(([u, k], t) => { const p = x ** u * y ** k, c = T.cross[j][i][t]; for (let q = 0; q < m; q++) out[q] += p * c[q]; }); });
      return out;
    });
    const read = (f, nq) => {
      const out = new Float64Array(nq);
      let den = 0;
      for (let j = 0; j < T.f.length; j++) {
        const df = f - T.f[j];
        if (Math.abs(df) < 1e-9) return node[j];
        const k = T.w[j] / df, r = node[j];
        den += k;
        for (let q = 0; q < nq; q++) out[q] += k * r[q];
      }
      for (let q = 0; q < nq; q++) out[q] /= den;
      return out;
    };
    const solve = (f, only) => {
      const q = read(f, only || zOnly ? nz : m);
      let I, src;
      if (line) { const Y = inverse(q, n), p = T.feed, r = 1 - p, L = YS.crooked.throughLine(line, Y(p, p), Y(p, r), Y(r, p), Y(r, r), f); I = [0, 1].map((i) => cadd(Y(i, p), cmul(Y(i, r), L.VB))); src = L.I; }
      else { I = closed(q, n, T.feed); src = I[T.feed]; }
      const d = src[0] * src[0] + src[1] * src[1], one = [src[0] / d, -src[1] / d], z = [one[0], one[1] + T.lead * f];
      if (only || zOnly) return { z };
      const h = [];
      for (let k = 0; k < nd; k++) { const e = []; for (let t = 0; t < 4; t += 2) { let v = [0, 0]; for (let i = 0; i < n; i++) { const o = nz + 4 * (i * nd + k) + t; v = cadd(v, cmul([q[o], q[o + 1]], I[i])); } e.push(...cmul(v, one)); } h.push(e); }
      return { z, h, r: one[0] };
    };
    return { solve, beams: T.beams, lo: T.lo, hi: T.hi };
  }

  /** What a point of the surface does at a frequency, with what's soldered at the feed (match, as solver.js matchOf gives it): { z, swr, gain, fb }, dBi. */
  function figures(P, f, match, z0) {
    const s = P.solve(f), z = YS.feedMatch(s.z, match, f), g = (k) => YS.crooked.gainOf(s.h[k], s.r, f), a = g(0), b = g(1);
    // a two-beam Yagi's gain is its weaker beam's, and in F/B's place how far apart the two are
    return { z, bare: s.z, swr: YS.swrOf(z[0], z[1], z0 || 50), gain: P.beams ? Math.min(a, b) : a, fb: P.beams ? Math.abs(a - b) : a - b };
  }

  /* ==================== builds, and what each size does ==================== */

  const TRIM = [-10, 12];     // mm at 910 MHz: how far a rod is taken to be trimmed or cut again on a VNA (as tasks.js)
  /** What's soldered at the feed, with the hairpin's length off by by.pin. */
  const matchWith = (design, by) => { const m = YS.matchOf(design); return m && m.hairpin && by && by.pin ? Object.assign({}, m, { hairpin: Object.assign({}, m.hairpin, { length: Math.max(1, m.hairpin.length + by.pin) }) }) : m; };
  /** The lowest SWR near f0, and where: over the surface's own range and no further. */
  function valley(P, match, z0, f0, part, n) {
    const run = { fixed: () => (f) => { if (f < P.lo || f > P.hi) return { swr: Infinity }; const z = YS.feedMatch(P.solve(f, true).z, match, f); return { swr: YS.swrOf(z[0], z[1], z0 || 50) }; } };
    return YS.valleyOf(run, null, f0 * (1 - part), f0 * (1 + part), n);
  }
  /** How far a size may go before the surface stops holding. */
  const reachOf = (T, id) => { const v = T.vars.find((q) => q.id === id); return v ? [1.05 * v.lo, 1.05 * v.hi] : [-1e3, 1e3]; };

  /**
   * Random builds: every size off by its class's typical error (tol, 1 sigma, by class), and with tol.trim the kind's trimmed rod
   * brought to the lowest SWR at the target, as a person at a VNA does. Each build has a seed of its own from its number, tol.first
   * on, so they're the same however they're shared out. { swr, gain, fb, valley, end: the trimmed size as it ends up, trimmed }.
   */
  function builds({ T, design, tol, f0 }) {
    const a = of(design), z0 = design.z0, mm = YS.mmFor(design.f0), out = [], id = tol.trim && a.trim ? Object.keys(a.group(a.trim).sizes)[0] : null, was = id ? a.size(id).get(design) : 0;
    for (let n = 0; n < tol.count; n++) {
      const r = YS.rng((tol.seed || 1) * 100003 + (tol.first || 0) + n), by = {};
      a.sizes.forEach((s) => { const [lo, hi] = reachOf(T, s.id); by[s.id] = Math.max(lo, Math.min(hi, (tol[s.cls] || 0) * r.normal())); });
      const match = matchWith(design, by);
      let trimmed = true;
      if (id) {
        const [lo, hi] = reachOf(T, id), e = by[id], best = YS.bestTrim((dL) => at(T, Object.assign({}, by, { [id]: e + dL }), true).solve(f0).z, match, f0, z0, Math.max(TRIM[0] * mm, lo - e), Math.min(TRIM[1] * mm, hi - e));
        trimmed = !best.edge; by[id] = e + best.dL;
      }
      const P = at(T, by), m = figures(P, f0, match, z0), v = valley(P, match, z0, f0, 0.03, 13);
      out.push({ swr: m.swr, gain: m.gain, fb: m.fb, valley: v.f, end: id ? was + by[id] : NaN, trimmed });
    }
    return out;
  }

  /** What 1 mm more (or a degree) of each size does near the design: { label, swr, gain, fb, valley } each. */
  function effects({ T, design, f0 }) {
    const a = of(design), z0 = design.z0, d = 0.5;
    const measure = (by) => { const P = at(T, by), match = matchWith(design, by), m = figures(P, f0, match, z0); return { swr: m.swr, gain: m.gain, fb: m.fb, valley: valley(P, match, z0, f0, 0.035, 29).f }; };
    return a.sizes.map((s) => { const up = measure({ [s.id]: d }), dn = measure({ [s.id]: -d }), per = (k) => (up[k] - dn[k]) / (2 * d); return { id: s.id, label: s.short, swr: per("swr"), gain: per("gain"), fb: per("fb"), valley: per("valley") }; });
  }

  /* ==================== the fit to a sweep ==================== */

  const PULL = 2e-4, CABLE = 70;      // as tasks.js: how strongly small changes are preferred, per mm squared; how far an entered cable may be out, mm
  /**
   * How much longer or further apart each of the free groups acts than its listed size, to match the readings [{ f, swr } or { f, g }].
   * by: the sizes as measured, less the design's. power: readings count as 1 / SWR^power. side: +1 or -1 keeps the first group's
   * change to that side, to see whether the readings can tell the two apart. Returns { offsets by group, rms, value, cableLength }.
   */
  function fit({ T, design, by, readings, cable, fitCable, free, power, side, starts }) {
    const a = of(design), z0 = design.z0 || 50, mm = YS.mmFor(design.f0), gs = free.map((id) => a.group(id)), match = matchWith(design, by), levers = gs.map((g) => g.lever || 1);
    const lim = gs.map((g) => { const ids = Object.keys(g.sizes), lo = Math.max(...ids.map((id) => reachOf(T, id)[0] - (by[id] || 0))), hi = Math.min(...ids.map((id) => reachOf(T, id)[1] - (by[id] || 0))); return [lo, hi]; });
    const w = readings.map((p) => Math.pow(p.g ? YS.swrOfGamma(p.g) : p.swr, -(power === undefined ? 3 : power))), total = w.reduce((s, v) => s + v, 0), n = gs.length;
    const withOffsets = (v) => { const out = Object.assign({}, by), sizes = asSizes(a, Object.fromEntries(gs.map((g, i) => [g.id, v[i]]))); for (const [id, x] of Object.entries(sizes)) out[id] = (out[id] || 0) + x; return out; };
    const lineFor = (v) => (fitCable ? Object.assign({}, cable, { length: Math.max(0, cable.length + v[n]) }) : cable);
    let misfit = 0;
    const cost = (v) => {
      for (let i = 0; i < n; i++) if (v[i] < lim[i][0] || v[i] > lim[i][1]) return 1e6 + Math.abs(v[i]);
      if (side && v[0] * side < 0) return 1e6 + Math.abs(v[0]);
      if (fitCable && Math.abs(v[n]) > CABLE) return 1e6 + Math.abs(v[n]);
      const P = at(T, withOffsets(v), true), line = lineFor(v);
      let e = 0;
      readings.forEach((p, i) => {
        const z = YS.feedMatch(P.solve(p.f).z, match, p.f);
        let g = YS.gammaOf(z, z0);
        if (line) g = YS.gammaThroughCable(g, line, p.f);
        // near a match, the change in ln(SWR) is about twice the change in reflection
        e += w[i] * (p.g ? 4 * ((g[0] - p.g[0]) ** 2 + (g[1] - p.g[1]) ** 2) : (Math.log(YS.swrOfGamma(g)) - Math.log(p.swr)) ** 2);
      });
      misfit = e / total;
      let pull = 0;
      for (let i = 0; i < n; i++) pull += (levers[i] * v[i] / mm) ** 2;
      return misfit + PULL * pull;
    };
    let best = null;
    for (const st of starts) {
      const x0 = gs.map((g, i) => { const v = (st[i] || 0) * mm / levers[i]; return Math.max(lim[i][0] + 0.1, Math.min(lim[i][1] - 0.1, i === 0 && side ? side * Math.max(0.5 * mm, Math.abs(v)) : v)); }).concat(fitCable ? [st.cable || 0] : []);
      const res = YS.nelderMead(cost, x0, gs.map((g, i) => 0.6 * mm / levers[i]).concat(fitCable ? [8] : []), 70 * x0.length);
      if (!best || res.value < best.value) best = res;
    }
    cost(best.x);
    const out = { offsets: Object.fromEntries(gs.map((g, i) => [g.id, best.x[i]])), rms: Math.sqrt(misfit), value: best.value };
    if (fitCable) out.cableLength = lineFor(best.x).length;
    out.edge = gs.filter((g, i) => best.x[i] < lim[i][0] + 0.3 * mm / levers[i] || best.x[i] > lim[i][1] - 0.3 * mm / levers[i]).map((g) => g.id);
    return out;
  }

  /* ==================== what to do about it ==================== */

  const FB_WORTH = 0.05, FB_COUNTS = 30;      // as tasks.js: dB of gain each dB of F/B is worth, up to this much of it
  const KEEPS = 0.15, PART = 0.05, PRINT = 0.1;      // dB an option pays for filing, which is for keeps; for each new rod or part; for a printed part made again
  const CUT_TOL = 0.3;                         // mm: a change finer than anyone cuts to is no change
  const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2], HAIRPIN = { spacing: 5, d: 0.64, most: 60 };      // as tasks.js
  const loopFor = (nH) => { let lo = 0.5, hi = 60; for (let i = 0; i < 40; i++) { const m = 0.5 * (lo + hi); if (1.25664 * m * (Math.log(8 * m / 0.32) - 2) < nH) lo = m; else hi = m; } return 2 * lo; };

  /**
   * The ways to bring a built antenna onto its target. by: its sizes as measured less the design's; offsets: what the fit says its
   * groups act out by. Each option: { id, title, why, change: { size: mm }, adds (parts at the feed), swr, gain, fb, z, valley,
   * valleySwr, curve, undo (0 can be undone, 1 new parts, 2 for keeps), parts }. What to do in words comes from ADAPT's steps.
   */
  function plan({ T, design, by, offsets, target }) {
    const a = of(design), z0 = design.z0 || 50, mm = YS.mmFor(design.f0), acts = Object.assign({}, by), real = changed(design, by);
    for (const [id, v] of Object.entries(asSizes(a, offsets))) acts[id] = (acts[id] || 0) + v;
    const plus = (c) => { const out = Object.assign({}, acts); for (const [id, v] of Object.entries(asSizes(a, c))) out[id] = (out[id] || 0) + v; return out; };
    const limits = (id) => { const g = a.group(id), ids = Object.keys(g ? g.sizes : { [id]: 1 }); return [Math.max(...ids.map((q) => reachOf(T, q)[0] - (acts[q] || 0))), Math.min(...ids.map((q) => reachOf(T, q)[1] - (acts[q] || 0)))]; };
    const worth = (o) => o.gain + (a.beams ? 0 : FB_WORTH * Math.min(o.fb, FB_COUNTS)) - 3 * Math.max(0, o.swr - 1.3);
    const fine = (c) => a.ok(changed(real, asSizes(a, c)));
    const make = (id, title, why, c, o) => {
      const sizes = plus(c), P = at(T, sizes), match = (o && o.match) || matchWith(design, sizes), m = figures(P, target, match, z0), v = valley(P, match, z0, target, 0.05, 41), curve = [];
      for (let i = 0; i <= 60; i++) { const f = target * (0.95 + 0.1 * i / 60); if (f < T.lo || f > T.hi) continue; const z = YS.feedMatch(P.solve(f, true).z, match, f); curve.push({ f, swr: YS.swrOf(z[0], z[1], z0) }); }
      const sized = asSizes(a, c), cost = a.weigh(sized);
      return Object.assign({ id, title: typeof title === "function" ? title(sized) : title, why, change: sized, adds: (o && o.adds) || [], swr: m.swr, gain: m.gain, fb: m.fb, z: m.z, valley: v.f, valleySwr: v.swr, curve, steps: a.steps(real, sized), needs: o && o.adds ? "One small part to add" : needs(cost) }, cost);
    };
    const round = (v) => Math.round(v * 10) / 10, small = (id, v) => Math.abs(v) * ((a.group(id) || {}).lever || 1) < CUT_TOL;

    const now = make("now", "Leave it as it is", "What the fit says the antenna does now.", {}), out = [];
    for (const move of a.moves(design)) {
      const lim = move.vary.map(limits), match = (c) => matchWith(design, plus(c));
      let best = null;
      if (move.vary.length === 1 && move.vary[0] !== "pin" && !move.worth) {
        // one rod: to the lowest SWR at the target
        const id = move.vary[0], r = YS.bestTrim((x) => at(T, plus({ [id]: x }), true).solve(target).z, match({}), target, z0, lim[0][0], lim[0][1]);
        best = { [id]: r.dL };
        if (!fine(best)) { let ok = null; for (let x = lim[0][0]; x <= lim[0][1]; x += 0.25 * mm) { const c = { [id]: x }; if (!fine(c)) continue; const z = YS.feedMatch(at(T, plus(c), true).solve(target).z, match(c), target), v = YS.swrOf(z[0], z[1], z0); if (!ok || v < ok.v) ok = { c, v }; } if (!ok) continue; best = ok.c; }
      } else {
        // several together: the most gain, with F/B beside it and a good match, and no more changed than that takes
        const levers = move.vary.map((id) => (a.group(id) || {}).lever || 1);
        const cost = (x) => { const c = Object.fromEntries(move.vary.map((id, i) => [id, x[i]])); if (x.some((v, i) => v < lim[i][0] || v > lim[i][1]) || !fine(c)) return 1e3; const m = figures(at(T, plus(c)), target, match(c), z0); return -worth(m) + 0.02 * x.reduce((s, v, i) => s + Math.abs(v) * levers[i], 0) / mm; };
        for (const st of [0, -2, 2]) { const r = YS.nelderMead(cost, move.vary.map((id, i) => Math.max(lim[i][0] + 0.1, Math.min(lim[i][1] - 0.1, st * mm / levers[i]))), levers.map((l) => mm / l), 90 * move.vary.length); if (!best || r.value < best.value) best = r; }
        if (best.value > 900) continue;
        best = Object.fromEntries(move.vary.map((id, i) => [id, best.x[i]]));
        // what's left once the changes nobody could cut are dropped: the first of them, the one that sets the match, is set again
        const drop = move.vary.filter((id) => small(id, best[id]));
        if (drop.length === move.vary.length) continue;
        if (drop.length && move.vary.length > 1) continue;      // then it's another option's work
      }
      const c = Object.fromEntries(Object.entries(best).map(([id, v]) => [id, round(v)]).filter(([id, v]) => !small(id, v)));
      if (Object.keys(c).length) out.push(make(move.id, move.title, move.why, c));
    }

    // something added at the feed instead: a hairpin across it, a capacitor in series, each sized from the feed's own impedance
    const has = YS.matchOf(design) || {}, raw = at(T, acts, true).solve(target).z, swrOf = (m) => { const z = YS.feedMatch(raw, m, target); return YS.swrOf(z[0], z[1], z0); }, pin = (l) => ({ length: l, spacing: HAIRPIN.spacing, d: HAIRPIN.d }), grid = Math.max(0.5, Math.round(mm) / 2);
    const undo = " You can take it off again";
    if (!has.hairpin && !has.coil) {
      let p = null;
      for (let l = Math.max(1, grid); l <= HAIRPIN.most * mm; l += grid) { const v = swrOf(Object.assign({}, has, { hairpin: pin(l) })); if (!p || v < p.v) p = { l, v }; }
      const nH = YS.shuntX({ hairpin: pin(p.l) }, target) / (2 * Math.PI * target * 1e-3);
      out.push(make("hairpin", "Add a hairpin across the feed", `A U of wire soldered across the feed, beside the coax. Nothing else changes. It cancels a feed that acts short, and lifts its resistance toward 50 ohm.${undo}, and bend it shorter or longer on the VNA.`, {}, { match: Object.assign({}, has, { hairpin: pin(p.l) }), adds: [{ kind: "hairpin", length: p.l, spacing: HAIRPIN.spacing, d: HAIRPIN.d, nH, loop: loopFor(nH) }] }));
    }
    if (!has.cap && !has.stub) {
      let k = null;
      for (let e = -1; e <= 2; e++) for (const v of E12) { const pF = v * 10 ** e, s = swrOf(Object.assign({}, has, { cap: pF })); if (!k || s < k.s) k = { pF, s }; }
      out.push(make("cap", "Add a capacitor at the feed", `A small capacitor between the coax's center wire and its side of the feed. Nothing else changes. It takes off the reactance of a feed that acts long.${undo}.`, {}, { match: Object.assign({}, has, { cap: k.pF }), adds: [{ kind: "cap", pF: k.pF }] }));
    }

    // what does better than leaving it, each kind of work once, best first: gain, F/B beside it, a good match, less what it costs
    const work = (o) => JSON.stringify([o.change, o.adds]), better = out.filter((o) => (o.swr < now.swr - 0.02 || o.gain > now.gain + 0.05) && o.swr < Math.max(now.swr + 0.05, 1.5));
    const kept = better.filter((o, i) => better.findIndex((q) => work(q) === work(o)) === i);
    const score = (o) => worth(Object.assign({}, o, { gain: Math.round(o.gain / 0.05) * 0.05 })) - ((o.undo || 0) === 2 ? KEEPS : 0) - PART * ((o.parts || 0) + o.adds.length) - PRINT * (o.prints || 0);
    kept.sort((p, q) => score(q) - score(p));
    return { now, options: kept };
  }

  YS.kindTune = { ADAPT, CLASS, SPAN, NODES, of, kindOf, changed, asSizes, bare, gapOf, nodesOver, surface, at, figures, matchWith, valley, reachOf, builds, effects, fit, plan };
})(typeof globalThis !== "undefined" ? globalThis : this);
