/*
 * Yagi Studio app: the Moxon rectangle's path through the tabs (src/moxon.js, src/moxon-parts.js). EXPERIMENTAL: designed and
 * checked on the computer, not built or swept (the owner's ask, 2026-12-09: in the experimental zone until one is built).
 *
 * Its rods are bent into C shapes, and the Yagi screens are written around straight rods along a boom, so it has screens of its
 * own on each tab, as the two-beam Yagi has (A.kindViews). The solve loop is shared: YS.toSolver hands a Moxon to moxon.js,
 * which bends each rod for the general solver, and S.rows and S.detail come back as for any design.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const MX = () => YS.moxon;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  const MASTS = [[25.4, "25.4 mm (1 in tube)"], [33.4, "33.4 mm (1 in pipe)"], [42, "42 mm (1 1/4 in pipe)"], [48.3, "48.3 mm (1 1/2 in pipe)"], [0, "No metal mast (wood, fibreglass, a wall bracket)"]];
  const SIZES = [["A", "Width, corner to corner"], ["B", "Driven element's tails"], ["C", "Gap between the tips"], ["D", "Reflector's tails"]];

  A.KINDS.moxon = { name: "Moxon", what: "a small beam of two bent rods, about 6 dBi, with a deep null behind", experimental: true };
  const V = A.kindViews.moxon = {};

  /** A Moxon made again from its form's preset, keeping the network, the mast and the name's frequency. */
  function remake(change) {
    const d = S.design, o = Object.assign({ form: d.moxon.form, f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.on ? d.mast.d : 0 }, change);
    const made = YS.makeDesign(MX().make(o));
    made.tune = d.tune;
    A.loadDesign(made, true);
  }

  /** New design: a Moxon of 1/8 in rod at the chosen network's frequency. */
  A.newMoxon = (radio) => {
    A.loadDesign(YS.makeDesign(MX().make({ form: "rod", f0: radio.f, radio })), true);
    A.go("design");
  };

  /** One size changed by hand: the elements follow it, keeping their ids. */
  function setSize(k, v) {
    const d = S.design, m = d.moxon;
    m[k] = Math.round(v * 100) / 100;
    const els = MX().elementsOf(m, m.form);
    for (const e of d.elements) { const n = els.find((q) => q.role === e.role); e.x = n.x; e.L = n.L; }
    if (d.mast.on) d.mast.behind = MX().mastAt(d);
    A.commit(); A.designChanged(true);
  }
  const tuned = () => { const d = S.design, p = MX().PRESETS[d.moxon.form], k = MX().F_REF / d.f0; return { A: p.A * k, B: p.B * k, C: p.C * k, D: p.D * k }; };

  /* ---------- Design ---------- */
  let view3d = null, pmode = "3d", sizeBy = "power", inited = false;
  function designHtml() {
    const forms = Object.keys(MX().FORMS).map((k) => `<button data-f="${k}">${esc(MX().FORMS[k].name)}</button>`).join("");
    return `<div class="tb-view mx-view">
      <div class="card tb-intro"><div class="body stack">
        <div class="row"><span class="exp-badge">Experimental</span><b>Moxon rectangle</b><span class="note">Designed and checked on the computer only: not printed, built or swept. Sweep anything you build before you trust it.</span></div>
        <div class="row tb-controls">
          <span class="label-h">Made of</span><div class="seg" id="mx-form" role="group" aria-label="What the elements are made of">${forms}</div>
          <label class="row">Mast <select id="mx-mast">${MASTS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
        </div>
        <p class="note" id="mx-what"></p>
      </div></div>
      <div class="tb-grid">
        <div class="card"><div class="head"><h2>From the side</h2><span class="note" id="mx-side-note"></span></div><div class="body"><svg id="mx-side" class="tb-plan" role="img" aria-label="The antenna from the side, its sizes marked"></svg></div></div>
        <div class="card"><div class="head"><h2>Figures</h2><span class="note" id="mx-solve-note"></span></div><div class="kpis" id="mx-kpis"></div></div>
        <div class="card"><div class="head"><h2>Pattern</h2>
            <div class="row"><div class="seg" id="mx-pmode"><button data-m="3d">3D</button><button data-m="polar">From above</button></div>
            <div class="seg" id="mx-size" title="How the 3D pattern's size is drawn"><button data-s="power">Power</button><button data-s="db">dB</button></div></div></div>
          <div class="body"><div class="canvas-box tb-box"><canvas id="mx-gl"></canvas><canvas id="mx-polar"></canvas></div><p class="note" id="mx-pnote"></p></div></div>
        <div class="card"><div class="head"><h2>Across the band</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="mx-sweep"></canvas></div></div></div>
        <div class="card tb-wide"><div class="head"><h2>Sizes</h2><span class="note">On the rods' centrelines, mm. Change one to see what a build error does.</span><button class="btn" id="mx-reset">Back to the tuned sizes</button></div>
          <div class="body stack"><div class="field-grid" id="mx-sizes"></div><div class="scroll-x"><table class="tbl" id="mx-rods"></table></div><p class="note" id="mx-feed"></p></div></div>
      </div></div>`;
  }

  function syncControls() {
    const d = S.design, m = d.moxon, p = MX().PRESETS[m.form] || {}, f = MX().FORMS[m.form];
    $$("#mx-form button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.f === m.form));
    $("#mx-mast").value = String(d.mast.on ? d.mast.d : 0);
    $("#mx-what").textContent = `${f.what} Tuned at 910.525 MHz for the worst of no mast and 25, 42 and 48 mm steel masts where the boom's clamp holds them: about ${fmt(p.worstGain, 1)} to ${fmt(p.gain, 1)} dBi, SWR ${fmt(p.worstSwr, 2)} or better over the band and 4.6 MHz past each end, with no match: the coax goes straight to the driven element.`
      + ` Its corners are bent round a ${fmt(m.r, 0)} mm radius, which the model includes: a sharp corner or a much wider one changes the match.`
      + (m.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those sizes, which is close but not tuned.` : "");
    const box = $("#mx-sizes");
    if (box && !box.children.length) {
      box.innerHTML = SIZES.map(([k, n]) => `<div class="field"><label for="mx-${k}">${k}: ${n}</label><input class="num" id="mx-${k}" inputmode="decimal"></div>`).join("");
      SIZES.forEach(([k]) => A.bindNum($(`#mx-${k}`), { get: () => S.design.moxon[k], min: k === "C" ? 1 : 2, max: 400, decimals: 2, set: (v) => setSize(k, v) }));
    }
    SIZES.forEach(([k]) => { const el = $(`#mx-${k}`); if (el && el._refresh) el._refresh(); });
    const t = tuned(), off = SIZES.some(([k]) => Math.abs(m[k] - t[k]) > 0.01);
    $("#mx-reset").hidden = !off;
  }

  /* The two C shapes from the side, the reflector on the left, forward to the right, with A, B, C and D marked. */
  function drawSide() {
    const svg = $("#mx-side");
    if (!svg) return;
    const d = S.design, m = d.moxon, T = YS.tokens(), els = d.elements.slice().sort((a, b) => a.x - b.x);
    const mastX = d.mast.on ? els[0].x - d.mast.behind : null, pad = 34;
    const x0 = Math.min(els[0].x, mastX == null ? Infinity : mastX - d.mast.d / 2) - pad, x1 = els[1].x + pad, y0 = -m.A / 2 - pad, y1 = m.A / 2 + pad;
    svg.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    let out = "";
    // the boom, through both rods' middles, and the mast behind
    out += `<rect x="${els[0].x - 12}" y="-8" width="${els[1].x - els[0].x + 24}" height="16" rx="2" fill="${T.axis}" opacity="0.5"/>`;
    // the mast's top is 100 mm above the boom (moxon.js MAST.top), past the view's top, and it runs on down past its bottom
    if (mastX != null) out += `<rect x="${mastX - d.mast.d / 2}" y="${y0}" width="${d.mast.d}" height="${y1 - y0}" fill="${T.pin}" opacity="0.5"><title>${fmt(d.mast.d, 1)} mm metal mast, ${fmt(d.mast.behind, 0)} mm behind the reflector</title></rect>`
      + `<rect x="${mastX - 6}" y="-8" width="${els[0].x - mastX - 6}" height="16" fill="${T.axis}" opacity="0.35"/>`;
    els.forEach((e) => {
      const at = MX().pointAt(d, e), half = e.L / 2, pts = [];
      for (let i = 0; i <= 160; i++) { const p = at(-half + e.L * i / 160); pts.push(`${p.x.toFixed(2)},${(-p.z).toFixed(2)}`); }
      out += `<polyline points="${pts.join(" ")}" fill="none" stroke="${e.type === "driven" ? T.s2 : T.s1}" stroke-width="${Math.max(e.d, 1.6)}" stroke-linecap="round" stroke-linejoin="round"><title>${esc(e.name)}: ${fmt(e.L, 1)} mm of ${e.d} mm ${e.material}</title></polyline>`;
    });
    // the feed gap in the driven element
    out += `<rect x="${els[1].x - 3}" y="${-d.gap / 2}" width="6" height="${d.gap}" fill="${T.panel || "#fff"}"/>`;
    const lab = (txt, x, y, anchor) => `<text x="${x}" y="${y}" font-size="9" fill="${T.ink2}" font-family="${T.sans}" text-anchor="${anchor || "middle"}">${txt}</text>`;
    const dim = (xa, ya, xb, yb) => `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${T.ink2}" stroke-width="0.6" marker-start="url(#mx-ar)" marker-end="url(#mx-ar)"/>`;
    const top = -m.A / 2, rx = els[0].x, dx = els[1].x;
    out = `<defs><marker id="mx-ar" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L6,3 L0,6 z" fill="${T.ink2}"/></marker></defs>` + out;
    // the tails' labels pushed apart, D's to the left and B's to the right, as the gap between them is narrow
    out += dim(rx, top - 12, rx + m.D, top - 12) + lab(`D ${fmt(m.D, 1)}`, rx + m.D - 1, top - 16, "end");
    out += dim(dx - m.B, top - 12, dx, top - 12) + lab(`B ${fmt(m.B, 1)}`, dx - m.B + 1, top - 16, "start");
    out += dim(rx + m.D, top + 10, dx - m.B, top + 10) + lab(`C ${fmt(m.C, 1)}`, (rx + m.D + dx - m.B) / 2, top + 22);
    out += dim(dx + 14, -m.A / 2, dx + 14, m.A / 2) + `<text x="${dx + 20}" y="0" font-size="9" fill="${T.ink2}" font-family="${T.sans}" transform="rotate(90 ${dx + 20} 0)" text-anchor="middle">A ${fmt(m.A, 1)}</text>`;
    out += lab("forward →", (rx + dx) / 2, m.A / 2 + 20);
    svg.innerHTML = out;
    $("#mx-side-note").textContent = `${fmt(m.A, 0)} × ${fmt(m.B + m.C + m.D, 0)} mm${d.mast.on ? ` · mast ${fmt(d.mast.behind, 0)} mm behind the reflector` : ""}`;
  }

  function kpi(label, value, unit, sub) {
    return `<div class="kpi"><div class="k">${label}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ""}</div><div class="sub">${sub || "&nbsp;"}</div></div>`;
  }
  function drawKpis() {
    const el = $("#mx-kpis");
    if (!el || !S.rows) return;
    const d = S.design, f0 = d.f0, rows = S.rows, near = rows.reduce((a, b) => (Math.abs(b.f - f0) < Math.abs(a.f - f0) ? b : a));
    const ok = rows.filter((r) => r.swr <= 1.5).map((r) => r.f);
    const m = S.detail && S.detail.metrics;
    const half = m && m.cuts ? (() => { const h = m.cuts.h, n = h.length, top = h[0]; let a = 0, c = 0; while (a < n / 2 && h[a] >= top - 3) a++; while (c < n / 2 && h[(n - c) % n] >= top - 3) c++; return (a + c - 1) / 2 * 360 / n; })() : null;
    el.innerHTML = [
      kpi("Gain forward", fmt(near.gainDbi, 2), "dBi", `${fmt(near.gainDbd, 2)} dBd`),
      kpi("SWR at " + fmt(f0, 3) + " MHz", fmt(near.swr, 2), "", ok.length ? `1.5 or better ${fmt(ok[0], 1)}–${fmt(ok[ok.length - 1], 1)} MHz` : "never 1.5 or better here"),
      kpi("Front to back", fmt(Math.min(near.fb, 40), 1), "dB", near.fb > 25 ? "a deep null: it moves with everything" : ""),
      kpi("Beam width", half != null ? "±" + fmt(half, 0) + "°" : "–", "", "−3 dB, round the horizon"),
    ].join("");
    $("#mx-solve-note").textContent = S.solvedQuality ? `${S.solvedQuality}, ${fmt(S.solveMs, 0)} ms` : "";
  }

  function drawPattern() {
    if (!S.detail) return;
    const d = S.design, m = S.detail.metrics, T = YS.tokens();
    $("#mx-gl").hidden = pmode !== "3d"; $("#mx-polar").hidden = pmode !== "polar";
    $$("#mx-pmode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === pmode));
    $$("#mx-size button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === sizeBy));
    if (pmode === "3d") {
      if (view3d && view3d.gl) {
        view3d.sizeBy = sizeBy;
        view3d.update(d, m, S.detail.pattern, { rodLow: T.pin, rodHigh: T.s2, boom: T.axis, pin: T.pin, patHigh: T.s1, surface: T.panel });
        $("#mx-pnote").textContent = sizeBy === "power" ? "Size in proportion to power: 3 dB down is half the reach. Drag to turn, scroll to zoom." : "Size in dB above a floor 30 dB down: weak lobes look stronger than they are. Drag to turn, scroll to zoom.";
      } else $("#mx-pnote").textContent = "3D needs WebGL, which this browser has turned off. From above shows the same pattern.";
    } else if (m.cuts) {
      YS.drawPolar($("#mx-polar"), { title: "Horizon, from above (dB, forward to the right)", ref: m.gainDbi, series: [{ name: "Horizon", color: T.s1, angles: m.cuts.angles, db: m.cuts.h }] });
      $("#mx-pnote").textContent = "Forward at 0°, the reflector's side at 180°.";
    }
  }

  function drawSweep() {
    if (!S.rows || !$("#mx-sweep")) return;
    const T = YS.tokens(), rows = S.rows, d = S.design;
    const s = (key) => ({ name: d.name, color: T.s1, pts: rows.map((r) => [r.f, Math.min(r[key], 40)]) });
    const maxSwr = Math.min(5, Math.max(3, 1.1 * Math.max(...rows.map((r) => Math.min(r.swr, 5)))));
    YS.drawSweep($("#mx-sweep"), { xr: S.range, band: d.band, target: d.f0, targetLabel: "", cursor: S.cursor,
      rows: [{ key: "swr", title: "SWR", yr: [1, maxSwr], ticks: [1, 1.5, 2, 3], series: [s("swr")] }, { key: "gain", title: "Gain forward, dBi", series: [s("gainDbi")], minPad: 0.2 }, { key: "fb", title: "Front to back, dB", series: [s("fb")], minPad: 1 }] });
  }

  function drawRods() {
    const d = S.design, t = $("#mx-rods");
    if (!t) return;
    t.innerHTML = "<thead><tr><th>Element</th><th>Cut</th><th>Straight from the middle</th><th>Bend</th><th>Tails past the bend</th><th>Rod</th></tr></thead><tbody>" +
      MX().cutRows(d).map((r) => `<tr><td>${esc(r.name)}</td><td><b>${fmt(r.L, 1)} mm</b>${r.role === "driven" ? `<br><span class="note">two halves of ${fmt((r.L - d.gap) / 2, 1)}</span>` : ""}</td><td>${fmt(r.bendAt, 1)} mm each way</td><td>90°, ${fmt(d.moxon.r, 0)} mm radius</td><td>${fmt(r.straight, 1)} mm</td><td>${fmt(r.d, r.d > 3 ? 3 : 2)} mm ${r.material}</td></tr>`).join("") + "</tbody>";
    $("#mx-feed").textContent = `The driven element is cut in two at its middle, with a ${fmt(d.gap, 0)} mm gap, and the coax is soldered across it: centre to one half, braid to the other, with a ferrite choke on the coax just below. The reflector is one piece. Tips ${fmt(d.moxon.C, 1)} mm apart, the gauge sets them.`;
  }

  function refreshAll() { if (!inited) return; syncControls(); drawSide(); drawRods(); drawKpis(); drawPattern(); drawSweep(); }

  V.design = {
    mount(host) {
      host.innerHTML = designHtml();
      $$("#mx-form button").forEach((b) => { b.onclick = () => remake({ form: b.dataset.f }); });
      $("#mx-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) S.design.mast.on = false; else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = MX().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
      $("#mx-reset").onclick = () => remake({});
      $$("#mx-pmode button").forEach((b) => { b.onclick = () => { pmode = b.dataset.m; drawPattern(); }; });
      $$("#mx-size button").forEach((b) => { b.onclick = () => { sizeBy = b.dataset.s; drawPattern(); }; });
      view3d = new YS.View3D($("#mx-gl"));
      new ResizeObserver(() => { drawSweep(); if (pmode !== "3d") drawPattern(); }).observe($("#mx-sweep").parentElement);
      inited = true;
    },
    show() { refreshAll(); },
    refreshDesign() { refreshAll(); },
    refreshResults() { refreshAll(); },
    retheme() { refreshAll(); },
  };

  /* ---------- Build check and Tune: not yet for this kind ---------- */
  const notYet = (what) => ({
    mount(host) {
      host.innerHTML = `<div class="tb-view"><div class="card"><div class="body stack"><div class="row"><span class="exp-badge">Experimental</span><b>${what} doesn't handle a Moxon yet</b></div>
        <p class="note">Its rods are bent, and this tab is written around straight ones. The Design tab shows how the antenna does, and its sizes take what you measure: put in the gap and the tails as built to see what they do. To tune one: sweep it with the NanoVNA at the connector. If the valley is low in frequency, trim the reflector's and the driven element's tails a little at a time (0.5 mm each); if it's high, the tails were cut short. Widening the gap raises the valley and narrows the match; closing it does the opposite.</p></div></div></div>`;
    },
    show() {}, refreshDesign() {}, refreshResults() {}, retheme() {},
  });
  V.check = notYet("Build check");
  V.tune = notYet("Tune my antenna");

  /* ---------- Cut list ---------- */
  V.cut = {
    mount(host) {
      host.innerHTML = `<div class="tb-view"><div class="tb-grid">
        <div class="card tb-wide"><div class="head"><h2>Cut list and bending</h2><button class="btn" id="mx-cut-save">Save as text</button></div><div class="body stack" id="mx-cut"></div></div></div></div>`;
      $("#mx-cut-save").onclick = () => A.download(`${S.design.name.replace(/[^\w-]+/g, "_")}_cut_list.txt`, cutText(), "text/plain");
    },
    show() { this.refreshDesign(); },
    refreshDesign() {
      const d = S.design, m = d.moxon, rows = MX().cutRows(d), el = $("#mx-cut"), rod = m.form === "rod";
      if (!el) return;
      const dr = rows.find((r) => r.role === "driven"), rf = rows.find((r) => r.role === "reflector");
      el.innerHTML = `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.3 mm and bend round the jig.</span></div>
        <table class="tbl"><thead><tr><th>Cut</th><th>Length</th><th>Of</th><th>For</th></tr></thead><tbody>
          <tr><td>1 ×</td><td><b>${fmt(rf.L, 1)} mm</b></td><td>${fmt(rf.d, 3)} mm ${rf.material}${rod ? "" : " (1.5 mm² cable, stripped)"}</td><td>Reflector</td></tr>
          <tr><td>2 ×</td><td><b>${fmt((dr.L - d.gap) / 2, 1)} mm</b></td><td>${fmt(dr.d, 3)} mm ${dr.material}${rod ? "" : " (1.5 mm² cable, stripped)"}</td><td>Driven element, its two halves (${fmt(dr.L, 1)} mm with the ${fmt(d.gap, 0)} mm gap)</td></tr>
        </tbody></table>
        <p><b>Mark.</b> The reflector at its middle, and ${fmt(rf.bendAt, 1)} mm each side of it: that's where each bend starts. Each driven half ${fmt(rf.bendAt - d.gap / 2, 1)} mm from its inner end. Both elements bend at the same places, as they're the same width.</p>
        <p><b>Bend.</b> Each mark to 90°, round a former ${fmt(2 * rf.inner, 1)} mm across (the jig's posts), so the bend's centreline radius is ${fmt(m.r, 0)} mm. Both ends of one element turn the same way, into a C. ${rod ? "Brass bends cleanly; go slowly and keep it flat on the jig, so both tails lie in one plane." : "Strip the cable's insulation first; solid copper takes the bend by hand round the jig's posts."}</p>
        <p><b>Check.</b> Past each bend the tail runs straight for ${fmt(rf.straight, 1)} mm on the reflector and ${fmt(dr.straight, 1)} mm on the driven element: measured along the tail from the back of the upright (its outside) to the tip, ${fmt(m.D + rf.d / 2, 1)} and ${fmt(m.B + dr.d / 2, 1)} mm. Corner to corner the width is ${fmt(m.A, 1)} mm on the centrelines, ${fmt(m.A + rf.d, 1)} over the outsides.</p>
        <p><b>Fit.</b> ${rod ? `Push each element's middle through its hole in the boom, the reflector at the back, the driven element's halves into the window with the gap in its middle. Set the tips ${fmt(m.C, 1)} mm apart with the printed gauge, top and bottom, and take the gauge out${d.moxonClip ? "; or clip them with the printed clips, which hold the gap but lower the frequency a little (trim the tails)" : ""}.` : `Press the wire into the frame's groove, the reflector's at the back; the driven element's halves meet at the frame's feed, ${fmt(d.gap, 0)} mm apart. The groove sets the gap, ${fmt(m.C, 1)} mm. The frame's plastic lies along the wire and lowers its frequency by an amount the model leaves out: cut the tails 1 mm long and trim them on the VNA.`}</p>
        <p><b>Feed.</b> Solder the coax across the driven element's gap, centre conductor to one half and braid to the other, with the shortest leads you can. A Moxon is balanced and coax isn't: a ferrite choke on the coax just below the feed (a few clip-on 31-mix ferrites) keeps current off the outside of the braid. No match: it's close to 50 ohm.</p>
        <p class="note">Tuning: sweep it with the NanoVNA at the connector. Low in frequency: trim each tail of both elements 0.5 mm at a time. High: they were cut short. The Design tab's sizes take what you measure, to see what a slip in the gap or a tail does.</p>`;
    },
    refreshResults() {}, retheme() {},
  };
  function cutText() {
    const d = S.design, m = d.moxon, rows = MX().cutRows(d), rf = rows.find((r) => r.role === "reflector"), dr = rows.find((r) => r.role === "driven");
    return [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `${MX().FORMS[m.form].name}, ${fmt(d.f0, 3)} MHz. Sizes on the centrelines: A ${m.A}, B ${m.B}, C ${m.C}, D ${m.D} mm; corners bent round ${m.r} mm.`, "",
      `Reflector       1 x ${rf.L.toFixed(1)} mm, ${rf.d} mm ${rf.material}. Bends start ${rf.bendAt.toFixed(1)} mm each side of its middle; tails ${rf.straight.toFixed(1)} mm straight past the bend.`,
      `Driven element  2 x ${((dr.L - d.gap) / 2).toFixed(1)} mm, ${dr.d} mm ${dr.material}, a ${d.gap} mm gap between. Bends start ${(dr.bendAt - d.gap / 2).toFixed(1)} mm from each half's inner end; tails ${dr.straight.toFixed(1)} mm straight past the bend.`,
      `Bend each to 90 degrees round a former ${(2 * rf.inner).toFixed(1)} mm across. Tips ${m.C} mm apart.`, "",
      "Feed: coax across the driven element's gap, with a ferrite choke just below. No match."].join("\n");
  }

  /* ---------- 3D print ---------- */
  let printed = null, shown = 0, yaw = 0.7, pitch = 0.55, zoom = null;
  const MOUNTS = [["mast", "Mast clamp (the DuvYagi's)"], ["pod", "Node pod on the tail"], ["pole", "Painter pole"], ["grip", "Hand grip"], ["tripod", "Camera tripod"], ["none", "None"]];
  const SH = () => A.printShared;
  V.print = {
    mount(host) {
      host.innerHTML = `<div class="tb-view"><div class="tb-grid">
        <div class="card"><div class="head"><h2>Parts</h2></div><div class="body stack">
          <div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not printed yet. Print the jig and the gauge first and check them against your rod.</span></div>
          <div>${SH().bedFields("mx-p")}</div>
          <div class="field-grid">
            <div class="field"><label for="mx-p-mount">Mount</label><select class="sel" id="mx-p-mount">${MOUNTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></div>
            <div class="field"><label for="mx-p-nut">Nuts in the tail</label><select class="sel" id="mx-p-nut">${Object.keys(YS.PARTS.NUTS).map((k) => `<option value="${k}">${esc(YS.PARTS.NUTS[k].name)}</option>`).join("")}</select></div>
            <div class="field"><label for="mx-p-fit">Rod holes over the rod, mm ${A.help("printfit")}</label><input class="num" id="mx-p-fit" inputmode="decimal"></div>
          </div>
          <label class="check" id="mx-p-clip-wrap"><input type="checkbox" id="mx-p-clip"> <span>Clips that hold each pair of tips at the gap (their plastic at the tips lowers the frequency a little: trim the tails)</span></label>
          <label class="check"><input type="checkbox" id="mx-p-screws"> <span>Holes for M3 screws to hold the rods ${A.help("printscrews")}</span></label>
          <div class="row"><button class="btn primary" id="mx-p-run">Make the parts</button><span class="note" id="mx-p-state"></span></div>
          <p class="note" id="mx-p-what"></p>
          <div id="mx-p-warn" class="stack"></div>
          <div id="mx-p-files" class="stack"></div></div></div>
        <div class="card"><div class="head"><h2 id="mx-p-title">Preview</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="mx-p-view" aria-label="The part. Drag to turn, scroll to zoom."></canvas></div><p class="note">Drag to turn, scroll to zoom, double-click for the whole part.</p></div></div>
      </div></div>`;
      const PR = SH().PRINT, changed = () => { syncOptions(); stale(); };
      $("#mx-p-run").onclick = run;
      $("#mx-p-mount").onchange = (e) => { PR.mount = e.target.value; changed(); };
      $("#mx-p-nut").onchange = (e) => { PR.nut = e.target.value; changed(); };
      A.bindNum($("#mx-p-fit"), { get: () => PR.fit, min: -0.3, max: 1, decimals: 2, set: (v) => { PR.fit = v; changed(); } });
      $("#mx-p-clip").onchange = (e) => { S.design.moxonClip = e.target.checked; A.commit(); changed(); };
      $("#mx-p-screws").onchange = (e) => { S.design.screws = e.target.checked; A.commit(); changed(); };
      SH().bindBed("mx-p", changed);
      const c = $("#mx-p-view");
      let drag = null;
      c.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY, yaw, pitch]; c.setPointerCapture(e.pointerId); });
      c.addEventListener("pointermove", (e) => { if (!drag) return; yaw = drag[2] + (e.clientX - drag[0]) * 0.01; pitch = Math.max(-1.5, Math.min(1.5, drag[3] + (e.clientY - drag[1]) * 0.01)); drawPart(); });
      c.addEventListener("pointerup", () => { drag = null; });
      zoom = A.zoomView(c, drawPart, () => printed && printed.R.parts[shown]);
      c.style.touchAction = "none";
    },
    show() { syncOptions(); stale(); drawPart(); },
    refreshDesign() { this.show(); }, refreshResults() {}, retheme() { drawPart(); },
  };
  function syncOptions() {
    if (!$("#mx-p-mount")) return;
    const PR = SH().PRINT, d = S.design, rod = d.moxon.form === "rod";
    if (!MOUNTS.some(([k]) => k === PR.mount)) PR.mount = "mast";
    $("#mx-p-mount").value = PR.mount; $("#mx-p-nut").value = PR.nut;
    $("#mx-p-clip").checked = !!d.moxonClip; $("#mx-p-clip-wrap").hidden = !rod;
    $("#mx-p-screws").checked = !!d.screws;
    ["#mx-p-fit", "#mx-p-bed", "#mx-p-bed-y", "#mx-p-bed-z"].forEach((q) => { const el = $(q); if (el && el._refresh) el._refresh(); });
    if ($("#mx-p-corner")) $("#mx-p-corner").checked = SH().bedNow().corner;
    $("#mx-p-what").textContent = rod
      ? "The boom holds both elements' middles, as a Yagi's does: the reflector's hole at the back, the driven element's halves in the solder window, and the same tail as every Yagi Studio boom, so the same mounts fit. The jig bends both elements: two posts the bend's size, the width apart. The gauge sets the tips' gap."
      : "The frame is a flat plate with a groove that holds the wire's whole shape, and the same tail as every Yagi Studio boom, so the same mounts fit. The jig bends the wire's corners before it goes in.";
  }
  function stale() { if (printed && printed.key !== keyOf()) { printed = null; $("#mx-p-files").innerHTML = ""; $("#mx-p-warn").innerHTML = ""; $("#mx-p-state").textContent = "Your choices changed: make the parts again."; drawPart(); } }
  const options = () => Object.assign(SH().printOptions(), { mount: SH().PRINT.mount, clip: !!S.design.moxonClip });
  const keyOf = () => JSON.stringify([S.design.moxon, S.design.elements.map((e) => [e.x, e.L, e.d]), S.design.mast, S.design.screws, options()]);
  async function run() {
    const st = $("#mx-p-state");
    st.textContent = "Making the parts…";
    $("#mx-p-warn").innerHTML = "";
    try {
      const wasm = await YS.loadManifold();
      const R = YS.MOXON_PARTS.build(wasm, S.design, options());
      printed = { R, key: keyOf() }; shown = 0;
      const safe = S.design.name.replace(/[^\w-]+/g, "_");
      $("#mx-p-warn").innerHTML = (R.warnings || []).map((w) => `<p class="note"><span class="pill warn">Note</span> ${esc(w)}</p>`).join("");
      $("#mx-p-files").innerHTML = R.parts.map((p, i) => `<div class="row"><button class="btn" data-show="${i}">${esc(p.name)}</button><span class="note">${p.size.map((v) => v.toFixed(0)).join(" × ")} mm${p.placing ? " · " + esc(p.placing) : ""}</span><button class="btn" data-dl="${i}">STL</button></div>`).join("")
        + `<div class="row"><button class="btn" id="mx-p-notes">Build notes</button>${A.binaryOK() ? '<button class="btn" id="mx-p-3mf">One 3MF, every part</button>' : ""}${A.stepOK() ? '<button class="btn" id="mx-p-step">STEP files, to edit</button>' : ""}</div>`;
      $$("[data-show]", $("#mx-p-files")).forEach((x) => { x.onclick = () => { shown = +x.dataset.show; drawPart(); }; });
      $$("[data-dl]", $("#mx-p-files")).forEach((x) => { x.onclick = () => { const p = R.parts[+x.dataset.dl]; A.download(p.file, YS.meshToStl(p.mesh, p.id), "model/stl"); }; });
      if ($("#mx-p-step")) $("#mx-p-step").onclick = () => A.stepFiles((mf, K) => YS.MOXON_PARTS.build(mf, S.design, Object.assign(options(), { stepKit: K })), safe);
      if ($("#mx-p-3mf")) $("#mx-p-3mf").onclick = async () => A.download(`${safe}.3mf`, await YS.partsTo3mf(R.parts), "model/3mf");
      $("#mx-p-notes").onclick = () => A.download(`${safe}_build_notes.txt`, YS.MOXON_PARTS.notes(S.design, R), "text/plain");
      st.textContent = `${R.parts.length} files.`;
      drawPart();
    } catch (e) { st.textContent = "Couldn't make the parts: " + e.message; }
  }
  function drawPart() {
    const c = $("#mx-p-view");
    if (!c) return;
    const box = c.parentElement.getBoundingClientRect(), dpr = root.devicePixelRatio || 1, W = Math.max(40, box.width), H = Math.max(40, box.height);
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const p = printed && printed.R.parts[shown];
    $("#mx-p-title").textContent = p ? p.name : "Preview";
    if (!p) return;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), ctr = p.size.map((v) => v / 2);
    const view = (v) => { const x = v[0] - ctr[0], y = v[1] - ctr[1], z = v[2] - ctr[2], a = x * cy - y * sy, b = x * sy + y * cy; return [a, b * sp + z * cp, -b * cp + z * sp]; };
    if (zoom) zoom.check();
    const Z = zoom || { z: 1, ox: 0, oy: 0 }, k = Z.z * 0.94 * Math.min(W, H) / (Math.hypot(...p.size) || 1);
    p.mesh.t.map((t) => {
      const q = t.map(view), u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], w = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
      return { q, depth: (q[0][2] + q[1][2] + q[2][2]) / 3, front: n[2] / l, light: (n[0] * -0.35 + n[1] * 0.55 + n[2] * 0.76) / l };
    }).filter((t) => t.front > 0).sort((a, b) => a.depth - b.depth).forEach((t) => {
      const v = Math.round(90 + 130 * Math.max(0, t.light));
      g.fillStyle = `rgb(${v},${Math.round(v * 0.86)},${Math.round(v * 0.55)})`;
      g.beginPath(); t.q.forEach((q, i) => (i ? g.lineTo : g.moveTo).call(g, W / 2 + Z.ox + q[0] * k, H / 2 + Z.oy - q[1] * k)); g.closePath(); g.fill();
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
