/*
 * Yagi Studio app: Build check and Tune for the experimental kinds (the owner's ask, 2026-12-28). The tabs are the same ones a Yagi
 * has (app-tools.js, app-tune.js), with the same readings, chart and calibration guide; what's particular to a kind comes in here:
 * its own sizes to measure and get wrong, its own sentences, and the jobs that read its surface (src/kindtune.js).
 *
 * A.kindT(): the open design's kind as kindtune.js describes it, or null for a Yagi or a dipole, whose own code then runs.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S, KT = YS.kindTune;
  const { $, $$, esc, fmt } = A;
  const Cap = (s) => s[0].toUpperCase() + s.slice(1);

  A.kindT = () => (S.design ? KT.of(S.design) : null);
  /** The kind's gain in its own unit: a two-beam Yagi's is given in dBd each way, the rest in dBi, as on their Design tabs. */
  const gainOf = (a, dbi) => (a.unit === "dBd" ? dbi - 2.15 : dbi);
  const between = (a) => (a.beams ? "Between the two beams" : "Front-to-back");

  /* ==================== the surface, made once for a design and shared by both tabs ==================== */
  let kept = { key: "", job: null };
  /**
   * The antenna's surface (kindtune.js) round a frequency. Solving it takes a second or two on a computer, and up to a minute on a phone for
   * the biggest, so it's kept until the design changes. onDone(done, of) as the solves come in.
   */
  A.kindSurface = (design, center, onDone) => {
    const key = JSON.stringify([KT.bare(design), Math.round(center * 100)]);
    if (kept.key === key) { if (onDone) kept.watch.push(onDone); return kept.job; }
    const watch = onDone ? [onDone] : [];
    const job = KT.surface((t, p) => A.pool.run(t, p), A.pool.batchCount, design, center * (1 - KT.SPAN), center * (1 + KT.SPAN), { onDone: (n, of) => watch.forEach((f) => f(n, of)) });
    kept = { key, job, watch };
    job.catch(() => { if (kept.job === job) kept = { key: "", job: null }; });
    return job;
  };

  /* ==================== Build check ==================== */
  const tol = Object.fromEntries(Object.entries(KT.CLASS).map(([k, c]) => [k, c.def]));

  /** The errors to try, one box for each way this kind's sizes come out off. */
  function tolFields() {
    const a = A.kindT(), box = $("#t-kind");
    if (!a || !box) return;
    const key = a.classes.join();
    if (box.dataset.for2 !== key) {
      box.dataset.for2 = key;
      box.innerHTML = a.classes.map((c) => `<div class="field"><label for="t-k-${c}">${KT.CLASS[c].label}</label><input class="num" id="t-k-${c}" inputmode="decimal"></div>`).join("");
      a.classes.forEach((c) => A.bindNum($(`#t-k-${c}`), { get: () => tol[c], set: (v) => { tol[c] = v; }, min: 0, max: 20, decimals: 2 }));
    }
    $("#t-trim-wrap").hidden = !a.trim;
    $("#t-trim-text").textContent = a.trimText || "";
  }

  A.kindCheck = {
    fields: tolFields,
    /** What the results are of, so a change on another tab has them run again. */
    key: () => { const a = A.kindT(), d = S.design; return JSON.stringify([KT.bare(d), d.hairpin, d.seriesC, a.classes.map((c) => tol[c])]); },
    /** The random builds, as app-tools.js's randomBuilds gives a Yagi's. */
    async builds(count, trim, stop, onDone) {
      const d = S.design, f0 = d.f0, T = await A.kindSurface(d, f0, (n, of) => { if (onDone) onDone(0, n / of); });
      if (stop()) return null;
      const W = Math.max(1, Math.min(A.pool.batchCount, Math.ceil(count / 25))), each = Math.ceil(count / W);
      const got = await Promise.all(Array.from({ length: W }, (_, i) => A.pool.run("kindBuilds", { T, design: d, f0, tol: Object.assign({}, tol, { trim, seed: 1000, first: i * each, count: Math.max(0, Math.min(each, count - i * each)) }) })));
      return stop() ? null : got.flat().map((b) => Object.assign(b, { gain: gainOf(A.kindT(), b.gain) }));
    },
    async effects() {
      const d = S.design, T = await A.kindSurface(d, d.f0);
      return A.pool.run("kindEffects", { T, design: d, f0: d.f0 });
    },
    /** The words the tab's own code leaves to the kind. */
    words() {
      const a = A.kindT(), id = a.trim ? Object.keys(a.group(a.trim).sizes)[0] : null;
      return { gain: `${a.beams ? "The weaker beam's gain" : "Gain"} at target, ${a.unit}`, fb: `${between(a)} at target, dB`, unit: a.unit, title: "Which sizes matter?", beams: a.beams, ends: a.trim && a.ends, fine: a.trim && (a.group(a.trim).lever || 1) > 1, was: id ? a.size(id).get(S.design) : NaN,
        metrics: [["valley", "Valley, MHz per mm"], ["swr", "SWR per mm"], ["gain", "Gain, dB per mm"], ["fb", `${a.beams ? "Between beams" : "F/B"}, dB per mm`]], note: `What 1 mm more${a.sizes.some((s) => s.unit === "°") ? " (or 1 degree)" : ""} does, at the target. A long bar means that size needs the most care.` };
    },
  };

  /* ==================== Tune ==================== */
  const tune = () => S.design.tune;
  const measured = () => { const t = tune(); return t.sizes || (t.sizes = {}); };
  const unitOf = (s) => s.unit || "mm", dec = (s) => (s.unit === "°" ? 1 : 1);
  /** The sizes as measured, less the design's: { size: mm }. */
  function by() {
    const a = A.kindT(), m = measured(), out = {};
    for (const s of a.sizes) if (isFinite(m[s.id])) out[s.id] = m[s.id] - (s.over || 0) - s.get(S.design);
    return out;
  }
  /** "acts about 2.1 mm longer than you entered", in the words that suit the size. */
  const SAY = { fed: ["smaller a side", "bigger a side"], side: ["smaller a side", "bigger a side"] };
  function acts(a, id, v) {
    if (a.group(id).say && Math.abs(v) >= 0.3) return a.group(id).say(v);
    const g = a.group(id), many = /directors$|diamonds$/.test(g.name), verb = many ? "act" : "acts", loop = a.kind === "loopyagi", [less, more] = loop ? SAY.fed : SAY[id] || ["shorter", "longer"];
    if (Math.abs(v) * (g.lever || 1) < 0.15 * Math.max(1, YS.mmFor(S.design.f0))) return `the ${g.name} ${verb} as you entered`;
    return `the ${g.name} ${verb} about <b>${fmt(Math.abs(v), 1)} mm ${v < 0 ? less : more}</b> than you entered`;
  }

  A.kindTune = {
    by,
    unit: () => A.kindT().unit, fbName: () => (A.kindT().beams ? "Between beams" : "F/B"), beams: () => A.kindT().beams,
    show: (o) => ({ gain: gainOf(A.kindT(), o.gain), fb: o.fb }),
    mainName: () => { const a = A.kindT(); return a.group(a.mainGroup).name; },
    /** What SWR alone can't say of it, and the two ways it can be out. */
    whether: () => { const n = A.kindTune.mainName(); return n === "diamonds" ? "the diamonds are too big or too small" : `the ${n} is ${/loop/.test(n) ? "too big or too small" : "too long or too short"}`; },
    lessMore: () => (/loop|diamonds/.test(A.kindTune.mainName()) ? ["smaller", "bigger"] : ["shorter", "longer"]),
    mainId: () => A.kindT().mainGroup,

    /** Step 1: this kind's sizes, to measure on the antenna as built. */
    parts(table, changed) {
      const a = A.kindT(), d = S.design, m = measured();
      table.innerHTML = `<thead><tr><th>Size</th><th>Design</th><th style="width:84px">Yours</th></tr></thead><tbody>` + a.sizes.map((s) => { const v = s.get(d) + (s.over || 0); return `
        <tr data-id="${s.id}"><td class="rod-name size-name">${esc(s.name)}</td>
          <td style="font:12.5px var(--mono);color:var(--muted);text-align:right;padding-right:8px">${fmt(v, dec(s))}${s.unit || ""}</td>
          <td><input class="num" aria-label="${esc(s.name)}, measured, ${unitOf(s)}" inputmode="decimal" placeholder="${fmt(v, dec(s))}" value="${isFinite(m[s.id]) ? m[s.id] : ""}"></td></tr>`; }).join("") + "</tbody>";
      $$("input.num", table).forEach((inp) => {
        inp.addEventListener("input", () => {
          const id = inp.closest("tr").dataset.id, v = inp.value.trim() === "" ? NaN : A.parseLen(inp.value);
          if (isFinite(v)) m[id] = v; else delete m[id];
          inp.classList.toggle("bad", inp.value.trim() !== "" && !isFinite(v));
          changed();
        });
        inp.addEventListener("change", () => A.commit());
      });
    },
    partsNote() {
      const n = Object.values(measured()).filter(isFinite).length;
      return n ? `Using your measurements of ${n} size${n > 1 ? "s" : ""}. Blank boxes use the design's numbers.` : "Nothing entered yet, so the model takes the antenna to match the design. Measure what you can reach: the sizes that matter most are listed on the Build check tab.";
    },
    clear() { tune().sizes = {}; },

    /**
     * The fit and the plan, as app-tune.js's runFit does a Yagi's. Returns { fit, plan, fitted(f) } or null if it's no longer wanted.
     * readings are already thinned; useZ: they carry R and X, through cable.
     */
    async solve({ readings, cable, useZ, target, stop, onFit, onBusy }) {
      const a = A.kindT(), t = tune();
      let d = JSON.parse(JSON.stringify(S.design)), off = by();
      d.tune = null;
      const center = Math.abs(target / d.f0 - 1) < 0.01 ? d.f0 : target;
      let T = await A.kindSurface(d, center, onBusy);
      if (stop()) return null;
      // sizes measured too far from the design's to read off its surface: one round the antenna as it was measured
      if (Object.entries(off).some(([id, v]) => { const [lo, hi] = KT.reachOf(T, id); return v < 0.7 * lo || v > 0.7 * hi; })) {
        d = KT.changed(d, off); off = {};
        T = await A.kindSurface(d, center, onBusy);
        if (stop()) return null;
      }
      const use = readings.filter((p) => p.f >= T.lo && p.f <= T.hi);
      if (use.length < 2) throw new Error(`the readings don't reach your ${fmt(target, 1)} MHz target.`);
      const free = a.fit.concat(a.extra && t.free.reflector ? [a.extra] : []), zero = free.map(() => 0), starts = [zero, ...[-3, 3].map((v) => [v, ...zero.slice(1)]), ...[-3, 3].map((v) => [0, v, ...zero.slice(2)])];
      // the rotation repeats every half wavelength of cable: start from several lengths
      const all = useZ ? starts.concat([-50, -25, 25, 50].map((c) => { const s = zero.slice(); s.cable = c; return s; })) : starts;
      const run = (power, side) => Promise.all(all.map((st) => A.pool.run("kindFit", { T, design: d, by: off, readings: use, cable, fitCable: useZ, free, power, side, starts: [st] }))).then((l) => l.reduce((x, y) => (y.value < x.value ? y : x)));
      const [fit, plain, longer, shorter] = await Promise.all([run(3), run(0), useZ ? null : run(3, 1), useZ ? null : run(3, -1)]);
      if (stop()) return null;
      fit.alternate = plain.offsets;
      if (!useZ) {
        const [win, other] = longer.rms <= shorter.rms ? [longer, shorter] : [shorter, longer], g = a.mainGroup;
        if (other.rms <= Math.max(1.25 * win.rms, win.rms + 0.02)) fit.ambiguous = { longer: longer.offsets[g], shorter: shorter.offsets[g] };
      }
      onFit(fit);
      const plan = await A.pool.run("kindPlan", { T, design: d, by: off, offsets: fit.offsets, target });
      if (stop()) return null;
      const now = Object.assign({}, off);
      for (const [id, v] of Object.entries(KT.asSizes(a, fit.offsets))) now[id] = (now[id] || 0) + v;
      const P = KT.at(T, now, true), match = KT.matchWith(d, now);
      return { fit, plan, lo: T.lo, hi: T.hi, fitted: (f) => YS.feedMatch(P.solve(f).z, match, f) };
    },

    /** What the fit says, in this kind's words. */
    says(fit, firmness) {
      const a = A.kindT(), ids = Object.keys(fit.offsets), list = ids.map((id) => acts(a, id, fit.offsets[id]));
      const firm = ids.map((id) => { const f = firmness(fit, id); return f.firm ? `<b>${Cap(a.group(id).name)}: firm.</b> It holds however the readings are weighted (${f.range}).` : `<b>${Cap(a.group(id).name)}: unsure.</b> It runs from ${f.range} depending on which readings count most.`; });
      const main = firmness(fit, a.mainGroup);
      return `<p>To match your readings, ${list.length > 2 ? `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}` : list.join(", and ")}.</p>`
        + (fit.edge && fit.edge.length ? `<p class="note">That's as far as this fit can look for the ${fit.edge.map((id) => a.group(id).name).join(" and the ")}. Measure it and enter what it is under Your parts, and it goes on from there.</p>` : "")
        + `<p class="note">${firm.join(" ")}${main.firm || fit.ambiguous ? "" : " Measure it, enter its real size under Your parts, and change it last, on the VNA."}</p>`;
    },
    extra: () => { const a = A.kindT(); return a.extra ? `Let the fit change the ${a.group(a.extra).name} too` : ""; },
    /** How far apart two answers for a group may be and still be one answer. */
    lever: (id) => (A.kindT().group(id) || {}).lever || 1,

    /** An option taken into the design: its sizes, with what was measured, and what's soldered at the feed. */
    apply(o) {
      const a = A.kindT(), d = S.design, off = by(), step = (s, v) => (s.cls === "line" ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10);
      for (const s of a.sizes) { const v = (off[s.id] || 0) + (o.change[s.id] || 0); if (v) s.set(d, step(s, s.get(d) + v)); }
      for (const q of o.adds || []) { if (q.kind === "hairpin") { d.hairpin = { length: q.length, spacing: q.spacing, d: q.d }; d.coil = 0; } if (q.kind === "cap") d.seriesC = q.pF; }
      if (a.settle) a.settle(d);
      if (Object.keys(o.change).length) tune().sizes = {};
    },
  };

  /** What the Tune tab had soldered at the feed, in words for the Design tab and the cut list, or "". */
  A.feedParts = (d) => {
    const out = [];
    if (d.hairpin && d.hairpin.length > 0) out.push(`a hairpin across it, ${fmt(d.hairpin.length, 1)} mm from the solder joints to its bend, its legs ${fmt(d.hairpin.spacing, 0)} mm apart, of ${fmt(d.hairpin.d, 2)} mm wire`);
    if (d.seriesC > 0) out.push(`a ${fmt(d.seriesC, d.seriesC < 10 ? 1 : 0)} pF C0G capacitor between the coax's center wire and its side of the feed`);
    if (out[0] && /^a 8|^a 11 |^a 18 /.test(out[out.length - 1])) out[out.length - 1] = "an" + out[out.length - 1].slice(1);
    return out.length ? `At the feed: ${out.join(", and ")}.` : "";
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
