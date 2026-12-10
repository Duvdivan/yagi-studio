/*
 * Yagi Studio app: the two-beam Yagi's path through the tabs (src/twobeam.js, src/twobeam-parts.js). EXPERIMENTAL: designed
 * and checked on the computer, not built or swept (the owner's ask, 2026-11-29: a new section in the experimental region).
 *
 * Its rods aren't on one line, and most of the Yagi screens are written around a straight boom (sorted by x, forward along
 * +x, one boom to print), so this kind has screens of its own on each tab. The solve loop is shared: YS.toSolver hands a
 * two-beam design to twobeam.js, which keeps each rod's x and y, and S.rows and S.detail come back as for any design. Its
 * designs are symmetric, so the gain toward arm A, which the solver reports as forward (+x), is the gain toward arm B too.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const TB = () => YS.twobeam;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  const MASTS = [[25.4, "25.4 mm (1 in tube)"], [33.4, "33.4 mm (1 in pipe)"], [42, "42 mm (1 1/4 in pipe)"], [48.3, "48.3 mm (1 1/2 in pipe)"], [60.3, "60.3 mm (2 in pipe)"],
    [88.9, "88.9 mm (3 in pipe)"], [127, "127 mm (5 in pole, a street light's)"], [0, "No mast"]];
  // a pole this fat (0.4 wavelengths round) carries uneven current round it, which the solver's round rod can't: against nec2++
  // with the pole as a wire cage (2026-11-29), the solver made a 127 mm pole's effect 2 to 3 times what it is
  const FAT = 80;

  A.KINDS.twobeam = { name: "Two-beam Yagi", what: "two beams at a set angle, to link two places", experimental: true };

  /** A two-beam design made again from its presets, keeping the network, the mast and the name's frequency. */
  function remake(change) {
    const d = S.design, t = d.twobeam, o = Object.assign({ angle: t.angle, version: t.version, f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.d || 42 }, change);
    if (change.angle && !change.version) o.version = TB().bestVersion(change.angle);
    const made = YS.makeDesign(TB().make(o));
    if (!d.mast.on) made.mast.on = false;
    made.tune = d.tune;
    A.loadDesign(made, true);
  }

  /** New design: a two-beam at the chosen network's frequency, at 90 degrees, its best version. */
  A.newTwoBeam = (radio) => {
    const made = YS.makeDesign(TB().make({ angle: 90, f0: radio.f, radio }));
    A.loadDesign(made, true);
    A.go("design");
  };

  /* ---------- Design ---------- */
  let view3d = null, pmode = "3d", sizeBy = "power", inited = false;
  function designHtml() {
    const ang = TB().ANGLES.map((a) => `<button data-a="${a}">${a}°</button>`).join("");
    return `<div class="tb-view">
      <div class="card tb-intro"><div class="body stack">
        <div class="row"><span class="exp-badge">Experimental</span><b>Two-beam Yagi</b><span class="note">Designed and checked on the computer only: not printed, built or swept. Sweep anything you build before you trust it.</span></div>
        <div class="row tb-controls">
          <span class="label-h">Beams apart</span><div class="seg" id="tb-angle" role="group" aria-label="Angle between the beams">${ang}</div>
          <label class="row">Version <select id="tb-version"></select></label>
          <label class="row">Mast <select id="tb-mast">${MASTS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
        </div>
        <p class="note" id="tb-what"></p>
      </div></div>
      <div class="tb-grid">
        <div class="card"><div class="head"><h2>From above</h2><span class="note" id="tb-plan-note"></span></div><div class="body"><svg id="tb-plan" class="tb-plan" role="img" aria-label="The antenna from above"></svg></div></div>
        <div class="card"><div class="head"><h2>Figures</h2><span class="note" id="tb-solve-note"></span></div><div class="kpis" id="tb-kpis"></div></div>
        <div class="card"><div class="head"><h2>Pattern</h2>
            <div class="row"><div class="seg" id="tb-pmode"><button data-m="3d">3D</button><button data-m="polar">From above</button></div>
            <div class="seg" id="tb-size" title="How the 3D pattern's size is drawn"><button data-s="power">Power</button><button data-s="db">dB</button></div></div></div>
          <div class="body"><div class="canvas-box tb-box"><canvas id="tb-gl"></canvas><canvas id="tb-polar"></canvas></div><p class="note" id="tb-pnote"></p></div></div>
        <div class="card"><div class="head"><h2>Across the band</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="tb-sweep"></canvas></div></div></div>
        <div class="card tb-wide"><div class="head"><h2>Rods</h2><span class="note">From the driven element, in the corner</span></div><div class="body scroll-x"><table class="tbl" id="tb-rods"></table><p class="note" id="tb-pin"></p></div></div>
      </div></div>`;
  }

  function syncControls() {
    const d = S.design, t = d.twobeam, P = TB().PRESETS[t.angle] || {};
    $$("#tb-angle button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.a === t.angle));
    $("#tb-version").innerHTML = Object.keys(TB().VERSIONS).filter((k) => P[k]).map((k) =>
      `<option value="${k}"${k === t.version ? " selected" : ""}>${TB().VERSIONS[k].name}: ${fmt(P[k].worst, 2)} dBd${P[k].pin ? ", hairpin" : ""}</option>`).join("");
    $("#tb-mast").value = String(d.mast.on ? d.mast.d : 0);
    const p = P[t.version] || {};
    const fat = d.mast.on && d.mast.d > FAT ? ` A mast this fat: the solver treats it as a round rod with even current round it, and against nec2++ with the pole as a wire cage it shows its effect 2 to 3 times what it is (2026-11-29). The clamp's V takes it with longer hose clamps, not tried.` : "";
    $("#tb-what").textContent = `${TB().VERSIONS[t.version].what} Tuned at 910.525 MHz on a 42 mm mast held by the boom's mast clamp: ${fmt(p.worst, 2)} dBd toward each arm at worst over ±3.5 MHz, SWR ${fmt(p.swrBand, 2)} or better there.`
      + ` The mast reflects: with no mast it gives about ${fmt(p.noMast, 1)} dBd.`
      + fat + (t.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those rods, which is close but not tuned.` : "");
  }

  function drawPlan() {
    const svg = $("#tb-plan");
    if (!svg) return;
    const d = S.design, T = YS.tokens(), els = TB().order(d), h = d.twobeam.angle / 2 * Math.PI / 180;
    const mx = d.mast.on ? -d.mast.behind * Math.cos(h) : null, my = d.mast.on ? -d.mast.behind * Math.sin(h) : null;
    const xs = els.map((e) => e.x).concat(mx == null ? [] : [mx]), ys = els.map((e) => e.y).concat(my == null ? [] : [my]);
    const pad = 44, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;   // room for the A and B labels
    // drawn from above with +y up the screen: arm A to the right
    svg.setAttribute("viewBox", `${x0} ${-y1} ${x1 - x0} ${y1 - y0}`);
    const reach = (p) => Math.max(...els.filter((e) => e.role[0] === p).map((e) => Math.hypot(e.x, e.y))) + 10;
    const line = (xa, ya, xb, yb, c, w) => `<line x1="${xa}" y1="${-ya}" x2="${xb}" y2="${-yb}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    const T2 = 2 * h, ahead = Math.max(10, ...els.filter((e) => e.role === "yellow").map((e) => Math.hypot(e.x, e.y) + 10)), back = Math.max(20, d.mast.on ? d.mast.behind : 30);
    let out = line(0, 0, reach("A"), 0, T.axis, 16) + line(0, 0, reach("B") * Math.cos(T2), reach("B") * Math.sin(T2), T.axis, 16) + line(-back * Math.cos(h), -back * Math.sin(h), ahead * Math.cos(h), ahead * Math.sin(h), T.axis, 16);
    if (mx != null) out += `<circle cx="${mx}" cy="${-my}" r="${d.mast.d / 2}" fill="${T.pin}" opacity="0.7"/>`;
    els.forEach((e) => {
      const col = e.role === "driven" ? T.s2 : e.role === "centre" ? T.warn : e.role === "yellow" ? "#d4a72c" : T.s1;
      out += `<circle cx="${e.x}" cy="${-e.y}" r="5" fill="${col}"><title>${esc(TB().roleName(e.role))}: ${fmt(e.L, 1)} mm, ${fmt(Math.hypot(e.x, e.y), 1)} mm from the corner</title></circle>`;
    });
    const lab = (txt, x, y) => `<text x="${x}" y="${-y}" font-size="16" fill="${T.ink2}" font-family="${T.sans}" text-anchor="middle">${txt}</text>`;
    out += lab("A", reach("A") + 16, -5) + lab("B", (reach("B") + 16) * Math.cos(T2), (reach("B") + 16) * Math.sin(T2) - 5);
    svg.innerHTML = out;
    $("#tb-plan-note").textContent = `${d.twobeam.angle}° apart${d.mast.on ? ` · mast ${fmt(d.mast.behind, 0)} mm behind the corner` : ""}`;
  }

  function kpi(label, value, unit, sub) {
    return `<div class="kpi"><div class="k">${label}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ""}</div><div class="sub">${sub || "&nbsp;"}</div></div>`;
  }
  function drawKpis() {
    const el = $("#tb-kpis");
    if (!el || !S.rows) return;
    const d = S.design, f0 = d.f0, rows = S.rows, near = rows.reduce((a, b) => (Math.abs(b.f - f0) < Math.abs(a.f - f0) ? b : a));
    const band = rows.filter((r) => Math.abs(r.f - f0) <= 3.5 * f0 / 910.525);
    const worst = band.length ? Math.min(...band.map((r) => r.gainDbd)) : near.gainDbd;
    const ok = rows.filter((r) => r.swr <= 1.5).map((r) => r.f);
    const m = S.detail && S.detail.metrics, b = m && TB().beams(m, d);
    const half = m && m.cuts ? (() => { const h = m.cuts.h, n = h.length, top = h[0]; let a = 0, c = 0; while (a < n / 2 && h[a] >= top - 3) a++; while (c < n / 2 && h[(n - c) % n] >= top - 3) c++; return (a + c - 1) / 2 * 360 / n; })() : null;
    el.innerHTML = [
      kpi("Toward each arm", fmt(near.gainDbd, 2), "dBd", `worst over ±3.5 MHz ${fmt(worst, 2)} dBd`),
      kpi("SWR at " + fmt(f0, 3) + " MHz", fmt(near.swr, 2), "", ok.length ? `1.5 or better ${fmt(ok[0], 1)}–${fmt(ok[ok.length - 1], 1)} MHz` : "never 1.5 or better here"),
      kpi("Between the beams", b ? fmt(b.between - b.a, 1) : "–", "dB", b ? `behind the corner ${fmt(b.behind - b.a, 1)} dB` : ""),
      kpi("Beam width", half != null ? "±" + fmt(half, 0) + "°" : "–", "", "−3 dB, across"),
    ].join("");
    $("#tb-solve-note").textContent = S.solvedQuality ? `${S.solvedQuality}, ${fmt(S.solveMs, 0)} ms` : "";
  }

  function drawPattern() {
    if (!S.detail) return;
    const d = S.design, m = S.detail.metrics, T = YS.tokens();
    $("#tb-gl").hidden = pmode !== "3d"; $("#tb-polar").hidden = pmode !== "polar";
    $$("#tb-pmode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === pmode));
    $$("#tb-size button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === sizeBy));
    if (pmode === "3d") {
      if (view3d && view3d.gl) {
        view3d.sizeBy = sizeBy;
        view3d.update(d, m, S.detail.pattern, { rodLow: T.pin, rodHigh: T.s2, boom: T.axis, pin: T.pin, patHigh: T.s1, surface: T.panel });
        $("#tb-pnote").textContent = sizeBy === "power" ? "Size in proportion to power: 3 dB down is half the reach. Drag to turn, scroll to zoom." : "Size in dB above a floor 30 dB down: weak lobes look stronger than they are. Drag to turn, scroll to zoom.";
      } else $("#tb-pnote").textContent = "3D needs WebGL, which this browser has turned off. From above shows the same pattern.";
    } else if (m.cuts) {
      YS.drawPolar($("#tb-polar"), { title: "Horizon, from above (dB, arm A to the right)", ref: m.gainDbi, series: [{ name: "Horizon", color: T.s1, angles: m.cuts.angles, db: m.cuts.h }] });
      $("#tb-pnote").textContent = `Arm A at 0°, arm B at ${d.twobeam.angle}°.`;
    }
  }

  function drawSweep() {
    if (!S.rows || !$("#tb-sweep")) return;
    const T = YS.tokens(), rows = S.rows, d = S.design;
    const s = (key) => ({ name: d.name, color: T.s1, pts: rows.map((r) => [r.f, r[key]]) });
    const maxSwr = Math.min(5, Math.max(3, 1.1 * Math.max(...rows.map((r) => Math.min(r.swr, 5)))));
    YS.drawSweep($("#tb-sweep"), { xr: S.range, band: d.band, target: d.f0, targetLabel: "", cursor: S.cursor,
      rows: [{ key: "swr", title: "SWR", yr: [1, maxSwr], ticks: [1, 1.5, 2, 3], series: [s("swr")] }, { key: "gain", title: "Toward each arm, dBd", series: [s("gainDbd")], minPad: 0.2 }] });
  }

  function drawRods() {
    const d = S.design, t = $("#tb-rods");
    if (!t) return;
    t.innerHTML = "<thead><tr><th>Rod</th><th>Where</th><th>From the corner</th><th>Length</th><th>Rod</th></tr></thead><tbody>" +
      TB().cutRows(d).map((r) => `<tr><td>${esc(r.name)}</td><td>${r.along}</td><td>${fmt(r.from, 1)} mm</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${fmt(r.d, r.d === 3 ? 1 : 3)} mm ${r.material}</td></tr>`).join("") + "</tbody>";
    $("#tb-pin").textContent = d.hairpin ? `Hairpin across the feed: ${fmt(d.hairpin.length, 1)} mm long, legs ${d.hairpin.spacing} mm apart, ${d.hairpin.d} mm wire.` : "No hairpin: the feed is already close to 50 ohm.";
  }

  function refreshAll() { if (!inited) return; syncControls(); drawPlan(); drawRods(); drawKpis(); drawPattern(); drawSweep(); }

  A.tbViews = A.kindViews.twobeam = {};
  A.tbViews.design = {
    mount(host) {
      host.innerHTML = designHtml();
      $$("#tb-angle button").forEach((b) => { b.onclick = () => remake({ angle: +b.dataset.a }); });
      $("#tb-version").onchange = (e) => remake({ version: e.target.value });
      $("#tb-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) { S.design.mast.on = false; } else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = TB().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
      $$("#tb-pmode button").forEach((b) => { b.onclick = () => { pmode = b.dataset.m; drawPattern(); }; });
      $$("#tb-size button").forEach((b) => { b.onclick = () => { sizeBy = b.dataset.s; drawPattern(); }; });
      view3d = new YS.View3D($("#tb-gl"));
      new ResizeObserver(() => { drawSweep(); if (pmode !== "3d") drawPattern(); }).observe($("#tb-sweep").parentElement);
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
      host.innerHTML = `<div class="tb-view"><div class="card"><div class="body stack"><div class="row"><span class="exp-badge">Experimental</span><b>${what} doesn't handle a two-beam Yagi yet</b></div>
        <p class="note">Its rods aren't on one line, and this tab is written around a straight boom. The Design tab shows how the antenna does; once one is built, sweep it with the NanoVNA at the connector and compare the valley with the Design tab's SWR, as for the DuvYagi.</p></div></div></div>`;
    },
    show() {}, refreshDesign() {}, refreshResults() {}, retheme() {},
  });
  A.tbViews.check = notYet("Build check");
  A.tbViews.tune = notYet("Tune my antenna");

  /* ---------- Cut list ---------- */
  A.tbViews.cut = {
    mount(host) {
      host.innerHTML = `<div class="tb-view"><div class="tb-grid">
        <div class="card"><div class="head"><h2>Cut list</h2><button class="btn" id="tb-cut-save">Save as text</button></div><div class="body stack" id="tb-cut"></div></div>
        <div class="card"><div class="head"><h2>A printed cutting guide</h2></div><div class="body stack" id="tb-guide"></div></div></div></div>`;
      $("#tb-cut-save").onclick = () => A.download(`${S.design.name.replace(/[^\w-]+/g, "_")}_cut_list.txt`, cutText(), "text/plain");
    },
    show() { this.refreshDesign(); },
    refreshDesign() {
      const d = S.design, rows = TB().cutRows(d), el = $("#tb-cut");
      if (!el) return;
      const by = {};
      rows.forEach((r) => { const k = `${r.L.toFixed(1)}|${r.d}|${r.material}`; (by[k] = by[k] || []).push(r); });
      el.innerHTML = `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.3 mm; the printed hub and arms fix where each rod goes.</span></div>
        <table class="tbl"><thead><tr><th>Cut</th><th>Length</th><th>Rod</th><th>For</th></tr></thead><tbody>${Object.values(by).map((g) => `<tr><td>${g.length} ×</td><td><b>${fmt(g[0].L, 1)} mm</b></td><td>${fmt(g[0].d, g[0].d === 3 ? 1 : 3)} mm ${g[0].material}</td><td>${g.map((r) => esc(r.name)).join(", ")}</td></tr>`).join("")}</tbody></table>
        <p class="note">Both arms' rods are the same: D1 is A1 and B1, D2 is A2 and B2, D3 is A3 and B3${d.elements.some((e) => e.role === "yellow") ? ", and CD is the centre director, ahead of the corner between the arms" : ""}. The printed guide and the hub's gauge use those names.</p>
        <p class="note">${d.hairpin ? `Hairpin: ${fmt(d.hairpin.length, 1)} mm long, legs ${d.hairpin.spacing} mm apart, ${d.hairpin.d} mm copper wire, soldered across the feed gap.` : "No hairpin: solder the coax straight to the driven element's halves."} The driven element is two halves with a ${d.gap} mm gap.</p>`;
      if (A.renderGuide) A.renderGuide("#tb-guide", "tbg");
    },
    refreshResults() {}, retheme() {},
  };
  function cutText() {
    const d = S.design, L = [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `Beams ${d.twobeam.angle} degrees apart, ${TB().VERSIONS[d.twobeam.version].name}.`, ""];
    TB().cutRows(d).forEach((r) => L.push(`${r.name.padEnd(18)} ${r.L.toFixed(1).padStart(6)} mm  ${r.d} mm ${r.material}, ${r.from.toFixed(1)} mm from the corner, ${r.along}`));
    L.push("", d.hairpin ? `Hairpin: ${d.hairpin.length} mm long, legs ${d.hairpin.spacing} mm apart, ${d.hairpin.d} mm wire.` : "No hairpin.");
    return L.join("\n");
  }

  /* ---------- 3D print ---------- */
  let printed = null, shown = 0, yaw = 0.7, pitch = 0.55;
  const MOUNTS = [["mast", "Mast clamp (the DuvYagi's)"], ["pod", "Node pod on the tail"], ["pole", "Painter pole"], ["grip", "Hand grip"], ["tripod", "Camera tripod"], ["none", "None"]];
  const SH = () => A.printShared;
  /* The same choices as a Yagi's 3D print tab, kept in the same place (A.printShared), so they carry over between the two. */
  function optionsHtml() {
    const P = YS.PARTS, box = (id, text, help) => `<label class="check"><input type="checkbox" id="tb-p-${id}"> <span>${text}${help ? " " + A.help(help) : ""}</span></label>`;
    return `
          <div class="field-grid">
            <div class="field"><label for="tb-p-mount">Mount</label><select class="sel" id="tb-p-mount">${MOUNTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></div>
            <div class="field"><label for="tb-p-nut">Nuts in the hub's tail</label><select class="sel" id="tb-p-nut">${Object.keys(P.NUTS).map((k) => `<option value="${k}">${esc(P.NUTS[k].name)}</option>`).join("")}</select></div>
            <div class="field"><label for="tb-p-fit">Rod holes over the rod, mm ${A.help("printfit")}</label><input class="num" id="tb-p-fit" inputmode="decimal"></div>
            <div class="field"><label for="tb-p-shrink">Shrinkage</label><select class="sel" id="tb-p-shrink"><option value="slicer">My slicer handles it</option><option value="bar">Scale from a test bar</option></select></div>
            <div class="field" id="tb-p-bar-wrap"><label for="tb-p-bar">Test bar measures, mm</label><input class="num" id="tb-p-bar" inputmode="decimal"></div>
          </div>
          <p class="note" id="tb-p-mastnote"></p>
          <div class="stack">
            ${box("gauge", "Rod-cutting gauge on the hub, with a mark for every rod, the arms' too: on its top, or in its bottom face where its top bends (180, 150 and 75 degrees)", "printgauge")}
            ${box("notches", "Check notches on top of the hub, 100 mm apart", "printcheck")}
            ${box("label", "Up arrows on the sides of the hub and the arms, and TOP on their tops")}
            ${box("lengths", "Each rod's length on the side, beside its hole, on the hub and the arms")}
            ${box("brand", "Yagi Studio's bee and name on the hub's side")}
            <div class="field"><label for="tb-p-text">Your own text on the arms' side ${A.help("boomtext")}</label><input class="txt-in" id="tb-p-text" maxlength="60" placeholder="Name, call sign, phone number, club…" autocomplete="off"></div>
            ${box("screws", "Holes for M3 screws to hold the rods", "printscrews")}
            <div class="field-grid" id="tb-p-pilot-wrap"><div class="field"><label for="tb-p-pilot">Screw holes, mm</label><select class="sel" id="tb-p-pilot">${P.SCREW.pilots.map((v) => `<option value="${v}">${v.toFixed(1)}</option>`).join("")}</select></div></div>
          </div>`;
  }
  A.tbViews.print = {
    mount(host) {
      host.innerHTML = `<div class="tb-view"><div class="tb-grid">
        <div class="card"><div class="head"><h2>Parts</h2></div><div class="body stack">
          <div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not printed yet. Check the fit with one arm and the hub before printing the rest.</span></div>
          <div>${SH().bedFields("tb-p")}</div>
          ${optionsHtml()}
          <div class="row"><button class="btn primary" id="tb-p-run">Make the parts</button><span class="note" id="tb-p-state"></span></div>
          <p class="note">The hub is a Yagi boom along the line between the arms, so the mount for its tail is the same as for any Yagi Studio boom. Each arm slides onto a tongue on the hub with the fork of Yagi Studio's tested boom joint, and two M3 bolts. The arms are made as a boom's front piece is, so they have the same screws, lengths and writing; Yagi Studio's bee and name go on the hub, your text on the arms. The driven element's halves have no screws: the arms' stubs cover the hub's sides there.</p>
          <div id="tb-p-warn" class="stack"></div>
          <div id="tb-p-files" class="stack"></div></div></div>
        <div class="card"><div class="head"><h2 id="tb-p-title">Preview</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="tb-p-view" aria-label="The part. Drag to turn, scroll to zoom."></canvas></div><p class="note">Drag to turn, scroll to zoom, double-click for the whole part.</p></div></div>
      </div></div>`;
      const PR = SH().PRINT, changed = () => { syncOptions(); stale(); };
      $("#tb-p-run").onclick = run;
      $("#tb-p-mount").onchange = (e) => { PR.mount = e.target.value; changed(); };
      $("#tb-p-nut").onchange = (e) => { PR.nut = e.target.value; changed(); };
      A.bindNum($("#tb-p-fit"), { get: () => PR.fit, min: -0.3, max: 1, decimals: 2, set: (v) => { PR.fit = v; changed(); } });
      A.bindNum($("#tb-p-bar"), { get: () => (A.storage.read().guide || {}).measured || NaN, min: 0, max: 200, decimals: 2, parse: (t) => (t.trim() === "" ? 0 : A.parseLen(t)), set: (v) => { SH().saveGuide({ measured: v > 0 ? v : null }); changed(); } });
      $("#tb-p-shrink").onchange = (e) => { PR.useBar = e.target.value === "bar"; changed(); };
      ["gauge", "notches", "label", "brand", "lengths"].forEach((k) => { $(`#tb-p-${k}`).onchange = (e) => { PR[k] = e.target.checked; changed(); }; });
      // the screws and the text belong to the design, as on a Yagi's tab, so each antenna keeps its own
      $("#tb-p-screws").onchange = (e) => { S.design.screws = e.target.checked; A.commit(); changed(); };
      $("#tb-p-text").onchange = (e) => { S.design.boomText = e.target.value.trim(); A.commit(); changed(); };
      $("#tb-p-pilot").onchange = (e) => { PR.pilot = +e.target.value; changed(); };
      SH().bindBed("tb-p", changed);
      const c = $("#tb-p-view");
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
  /* The controls from the shared settings, which the Yagi's tab may have changed. */
  function syncOptions() {
    if (!$("#tb-p-mount")) return;
    const PR = SH().PRINT, d = S.design;
    if (!MOUNTS.some(([k]) => k === PR.mount)) PR.mount = "mast";
    $("#tb-p-mount").value = PR.mount; $("#tb-p-nut").value = PR.nut; $("#tb-p-shrink").value = PR.useBar ? "bar" : "slicer";
    $("#tb-p-bar-wrap").hidden = !PR.useBar;
    ["gauge", "notches", "label", "brand", "lengths"].forEach((k) => { $(`#tb-p-${k}`).checked = !!PR[k]; });
    $("#tb-p-screws").checked = !!d.screws; $("#tb-p-pilot").value = String(PR.pilot); $("#tb-p-pilot-wrap").hidden = !d.screws;
    if (document.activeElement !== $("#tb-p-text")) $("#tb-p-text").value = d.boomText || "";
    ["#tb-p-fit", "#tb-p-bar", "#tb-p-bed", "#tb-p-bed-y", "#tb-p-bed-z"].forEach((q) => { const el = $(q); if (el && el._refresh) el._refresh(); });
    $("#tb-p-corner").checked = SH().bedNow().corner;
    mastNote();
  }
  /* Files made from other choices are out of date. */
  function stale() { if (printed && printed.key !== keyOf()) { printed = null; $("#tb-p-files").innerHTML = ""; $("#tb-p-warn").innerHTML = ""; $("#tb-p-state").textContent = "Your choices changed: make the parts again."; drawPart(); } }
  /* the mast is part of this antenna: only the mast clamp puts it where the model has it */
  function mastNote() {
    const el = $("#tb-p-mastnote");
    if (!el) return;
    const d = S.design, p = (TB().PRESETS[d.twobeam.angle] || {})[d.twobeam.version] || {}, m = SH().PRINT.mount;
    el.textContent = m === "mast"
      ? `As modelled: the clamp holds a metal mast ${fmt(d.mast.behind, 0)} mm behind the corner, and the mast is part of the antenna (it reflects).`
      : `Not modelled: with this mount there's no metal mast behind the corner where the model has one. With no mast at all this version gives about ${fmt(p.noMast, 1)} dBd toward each arm, against ${fmt(p.worst, 1)} on the mast. Set the Design tab's mast to match what you'll have.`;
  }
  const options = () => Object.assign(SH().printOptions(), { mount: SH().PRINT.mount });
  const keyOf = () => JSON.stringify([S.design.elements, S.design.mast, S.design.hairpin, options()]);
  async function run() {
    const st = $("#tb-p-state");
    st.textContent = "Making the parts…";
    $("#tb-p-warn").innerHTML = "";
    try {
      const wasm = await YS.loadManifold();
      const R = YS.TWOBEAM_PARTS.build(wasm, S.design, options());
      printed = { R, key: keyOf() }; shown = 0;
      const safe = S.design.name.replace(/[^\w-]+/g, "_");
      $("#tb-p-warn").innerHTML = (R.warnings || []).map((w) => `<p class="note"><span class="pill warn">Note</span> ${esc(w)}</p>`).join("");
      $("#tb-p-files").innerHTML = R.parts.map((p, i) => `<div class="row"><button class="btn" data-show="${i}">${esc(p.name)}</button><span class="note">${p.size.map((v) => v.toFixed(0)).join(" × ")} mm${p.placing ? " · " + esc(p.placing) : ""}</span><button class="btn" data-dl="${i}">STL</button></div>`).join("")
        + `<div class="row"><button class="btn" id="tb-p-notes">Build notes</button>${A.binaryOK() ? '<button class="btn" id="tb-p-3mf">One 3MF, every part</button>' : ""}${A.stepOK() ? '<button class="btn" id="tb-p-step">STEP files, to edit</button>' : ""}</div>`;
      $$("[data-show]", $("#tb-p-files")).forEach((x) => { x.onclick = () => { shown = +x.dataset.show; drawPart(); }; });
      $$("[data-dl]", $("#tb-p-files")).forEach((x) => { x.onclick = () => { const p = R.parts[+x.dataset.dl]; A.download(p.file, YS.meshToStl(p.mesh, p.id), "model/stl"); }; });
      if ($("#tb-p-step")) $("#tb-p-step").onclick = () => A.stepFiles((mf, K) => YS.TWOBEAM_PARTS.build(mf, S.design, Object.assign(options(), { stepKit: K })), safe);
      if ($("#tb-p-3mf")) $("#tb-p-3mf").onclick = async () => A.download(`${safe}.3mf`, await YS.partsTo3mf(R.parts), "model/3mf");
      $("#tb-p-notes").onclick = () => A.download(`${safe}_build_notes.txt`, YS.TWOBEAM_PARTS.notes(S.design, R), "text/plain");
      st.textContent = `${R.parts.length} files.`;
      drawPart();
    } catch (e) { st.textContent = "Couldn't make the parts: " + e.message; }
  }
  let zoom = null;      // the preview's zoom, from A.zoomView
  function drawPart() {
    const c = $("#tb-p-view");
    if (!c) return;
    const box = c.parentElement.getBoundingClientRect(), dpr = root.devicePixelRatio || 1, W = Math.max(40, box.width), H = Math.max(40, box.height);
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const p = printed && printed.R.parts[shown];
    $("#tb-p-title").textContent = p ? p.name : "Preview";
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
