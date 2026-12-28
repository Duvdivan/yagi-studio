/*
 * Yagi Studio app: the screens an experimental kind with its own path through the tabs is made of (the Moxon, the corner
 * reflector, the loop Yagi, the biquad, the 2-element phased beam). Each kind's module describes itself to A.kindScreens:
 * its controls, a drawing of it, its sizes and what they do, its cut list and its printed parts; this makes the tabs'
 * screens from that, all alike: the figures, the pattern in 3D and from above, the sweep, the sizes to type a build error
 * into, the cut list, and the 3D print tab's parts and files. Build check and Tune are the tabs' own (src/app-kindtune.js).
 *
 * Each kind registers with A.addKind: how to tell its designs, the prefix of its hosts' ids (host-<p>-<tab>), and its card in
 * New design's experimental zone. The solve loop is shared: YS.toSolver hands each kind's design to its own module.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  A.fmt = A.fmt || fmt;
  /* The safety points a Yagi's Cut list and build notes have, for the kinds with screens of their own. */
  A.safetyHtml = "<p><b>Before you mount it.</b> A roof or mast job needs care. Stay well clear of power lines, ground the mast and fit lightning protection as your local code asks, and check any permit rules first. Wear eye protection when you cut rod or wire, and solder in fresh air.</p>";
  A.safetyText = "\n\nIF IT GOES ON A ROOF OR A MAST\nLook up first and stay well clear of power lines, including while raising it. Ground the mast and coax as your local rules require, and check any permits. Don't raise it in wind or near storms.\n";
  A.MAST_CHOICES = [[25.4, "25.4 mm (1 in tube)"], [33.4, "33.4 mm (1 in pipe)"], [42, "42 mm (1 1/4 in pipe)"], [48.3, "48.3 mm (1 1/2 in pipe)"], [0, "No metal mast (wood, fiberglass, a wall bracket)"]];

  /* ---------- the registry: which kind a design is, its hosts, its card in New design ---------- */
  A.kindTests = A.kindTests || [];
  A.expCards = A.expCards || [];
  /**
   * k: { kind, name, what, test(design), prefix, card: { title, text, start(radio) } }. Experimental, always: lift it here when
   * one is built and swept.
   */
  A.addKind = (k) => {
    A.KINDS[k.kind] = { name: k.name, what: k.what, experimental: k.experimental !== false, solve: k.solve };      // solve: { quality, points } for the solve loop
    A.kindViews[k.kind] = A.kindViews[k.kind] || {};
    A.KIND_HOST[k.kind] = k.prefix;
    A.kindTests.push({ kind: k.kind, test: k.test });
    if (k.card) A.expCards.push(Object.assign({ id: `k-${k.kind}` }, k.card));
    return A.kindViews[k.kind];
  };

  /**
   * A kind made again from its preset after one of its choices changed (its size, its mast, its angle), in place of the one that's
   * open: with the readings, the text on its boom, the screws and the notes as they were, and its name if it isn't the one it
   * would have been made with (auto).
   */
  A.remade = (made, was, auto) => {
    for (const k of ["tune", "boomText", "screws", "notes", "txDbm", "cable"]) if (was[k] !== undefined) made[k] = was[k];
    if (was.name !== auto) made.name = was.name;
    A.loadDesign(made, true);
  };

  /** What a printed cut list starts with, as the screen's own header stays off the paper: which antenna, and its figures. */
  A.sheetHead = (kind) => {
    const d = S.design, at = S.rows && S.rows.length > 1 ? (k) => A.interp(S.rows, d.f0, k) : null;
    return `<div class="only-print"><h1>${esc(d.name)}</h1><p class="note">${esc(kind)} · ${fmt(d.f0, 3)} MHz${at ? ` · predicted: ${fmt(at("gainDbi"), 1)} dBi, F/B ${fmt(Math.min(at("fb"), 40), 0)} dB, SWR ${fmt(at("swr"), 2)}` : ""}</p></div>`;
  };

  function kpi(label, value, unit, sub) {
    return `<div class="kpi"><div class="k">${label}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ""}</div><div class="sub">${sub || "&nbsp;"}</div></div>`;
  }

  /**
   * The five tabs' screens for one kind, into V (A.kindViews[kind]). cfg:
   *   p: the ids' prefix; title: its name on its screens
   *   controls(): html for the controls row; bind(): after mounting; what(): the line under the controls
   *   plan: { id, title, aria, draw(svg) -> the note beside the title }
   *   sizes: { note, list: [[key, label, { min, max, decimals }]], get(k), set(k, v), off() -> whether any is off the tuned, reset() }
   *   rods(): the rods table's html (thead and tbody); feed(): the line under it
   *   cut: { title, html(), text() }
   *   print: { mounts, extra: html of extra options, bindExtra(changed), syncExtra(), what(), options(), build(wasm, design, opts),
   *            notes(design, R), first: the note under the badge }
   *   patternNote: the polar view's note
   */
  A.kindScreens = (V, cfg) => {
    const p = cfg.p, id = (s) => `#${p}-${s}`;
    let view3d = null, pmode = "3d", sizeBy = "power", inited = false;

    function designHtml() {
      return `<div class="tb-view ${p}-view">
        <div class="card tb-intro"><div class="body stack">
          <div class="row"><span class="exp-badge">Experimental</span><b>${esc(cfg.title)}</b><span class="note">Designed and checked on the computer only: not built or swept yet. Sweep anything you build before you trust it.</span></div>
          <div class="row tb-controls">${cfg.controls()}</div>
          <p class="note" id="${p}-what"></p>
        </div></div>
        <div class="tb-grid">
          <div class="card"><div class="head"><h2>${esc(cfg.plan.title)}</h2><span class="note" id="${p}-${cfg.plan.id}-note"></span></div><div class="body"><svg id="${p}-${cfg.plan.id}" class="tb-plan" role="img" aria-label="${esc(cfg.plan.aria)}"></svg></div></div>
          <div class="card"><div class="head"><h2>Figures</h2><span class="note" id="${p}-solve-note"></span></div><div class="kpis" id="${p}-kpis"></div></div>
          <div class="card"><div class="head"><h2>Pattern</h2>
              <div class="row"><div class="seg" id="${p}-pmode"><button data-m="3d">3D</button><button data-m="polar">From above</button></div>
              <div class="seg" id="${p}-size" title="How the 3D pattern's size is drawn"><button data-s="power">Power</button><button data-s="db">dB</button></div></div></div>
            <div class="body"><div class="canvas-box tb-box"><canvas id="${p}-gl"></canvas><canvas id="${p}-polar"></canvas></div><p class="note" id="${p}-pnote"></p></div></div>
          <div class="card"><div class="head"><h2>Across the band</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="${p}-sweep"></canvas></div></div></div>
          <div class="card tb-wide"><div class="head"><h2>Sizes</h2><span class="note">${esc(cfg.sizes.note)}</span><button class="btn" id="${p}-reset">Back to the tuned sizes</button></div>
            <div class="body stack"><div class="field-grid" id="${p}-sizes"></div><div class="scroll-x"><table class="tbl" id="${p}-rods"></table></div><p class="note" id="${p}-feed"></p></div></div>
        </div></div>`;
    }

    function syncControls() {
      if (cfg.sync) cfg.sync();
      $(id("what")).textContent = cfg.what();
      // the sizes: a fixed list, or a function of the design (a loop Yagi's loops come and go with its count); the fields are
      // made again when the list's keys change
      const box = $(id("sizes")), list = typeof cfg.sizes.list === "function" ? cfg.sizes.list() : cfg.sizes.list, keys = list.map(([k, n]) => k + ":" + n).join("|");
      if (box && box.dataset.keys !== keys) {
        box.dataset.keys = keys;
        box.innerHTML = list.map(([k, n]) => `<div class="field"><label for="${p}-${k}">${esc(n)}</label><input class="num" id="${p}-${k}" inputmode="decimal"></div>`).join("");
        list.forEach(([k, , o]) => A.bindNum($(id(k)), Object.assign({ min: 1, max: 1000, decimals: 2 }, o || {}, { get: () => cfg.sizes.get(k), set: (v, c) => cfg.sizes.set(k, v, c) })));
      }
      list.forEach(([k]) => { const el = $(id(k)); if (el && el._refresh) el._refresh(); });
      $(id("reset")).hidden = !cfg.sizes.off() && !A.feedParts(S.design);
    }

    function drawKpis() {
      const el = $(id("kpis"));
      if (!el || !S.rows) return;
      const d = S.design, f0 = d.f0, rows = S.rows, near = rows.reduce((a, b) => (Math.abs(b.f - f0) < Math.abs(a.f - f0) ? b : a));
      const ok = rows.filter((r) => r.swr <= 1.5).map((r) => r.f);
      const m = S.detail && S.detail.metrics;
      const half = m && m.cuts ? (() => { const h = m.cuts.h, n = h.length, top = h[0]; let a = 0, c = 0; while (a < n / 2 && h[a] >= top - 3) a++; while (c < n / 2 && h[(n - c) % n] >= top - 3) c++; return (a + c - 1) / 2 * 360 / n; })() : null;
      el.innerHTML = [
        kpi("Gain forward", fmt(near.gainDbi, 2), "dBi", `${fmt(near.gainDbd, 2)} dBd`),
        kpi("SWR at " + fmt(f0, 3) + " MHz", fmt(near.swr, 2), "", ok.length ? `1.5 or better ${fmt(ok[0], 1)}–${fmt(ok[ok.length - 1], 1)} MHz` : "never 1.5 or better here"),
        kpi("Front-to-back", fmt(Math.min(near.fb, 40), 1), "dB", near.fb > 25 ? "a deep null: anything nearby shifts it" : ""),
        kpi("Beamwidth", half != null ? "±" + fmt(half, 0) + "°" : "–", "", "−3 dB, round the horizon"),
      ].join("");
      $(id("solve-note")).textContent = S.solvedQuality ? `${S.solvedQuality}, ${fmt(S.solveMs, 0)} ms` : "";
    }

    function drawPattern() {
      if (!S.detail) return;
      const d = S.design, m = S.detail.metrics, T = YS.tokens();
      $(id("gl")).hidden = pmode !== "3d"; $(id("polar")).hidden = pmode !== "polar";
      $$(`${id("pmode")} button`).forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === pmode));
      $$(`${id("size")} button`).forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === sizeBy));
      if (pmode === "3d") {
        if (view3d && view3d.gl) {
          view3d.sizeBy = sizeBy;
          view3d.update(d, m, S.detail.pattern, { rodLow: T.pin, rodHigh: T.s2, boom: T.axis, pin: T.pin, surface: T.panel, ink: T.ink });
          $(id("pnote")).textContent = sizeBy === "power" ? "Size in proportion to power: a lobe 3 dB down is drawn half as long. The steady line round it is where it's half as strong (−3 dB), and the waves show which way it sends." + (cfg.ripples && d.mast.on ? " The bumps on it come from the mast behind." : "") + " Drag to turn; scroll or pinch to zoom." : "Size in dB above a floor 30 dB down: weak lobes look stronger than they are. The steady line round it is where it's half as strong (−3 dB), and the waves show which way it sends. Drag to turn; scroll or pinch to zoom.";
        } else $(id("pnote")).textContent = "3D needs WebGL, which this browser has turned off. From above shows the same pattern.";
      } else if (m.cuts) {
        YS.drawPolar($(id("polar")), { title: "Horizon, from above (dB, forward to the right)", ref: m.gainDbi, series: [{ name: "Horizon", color: T.s1, angles: m.cuts.angles, db: m.cuts.h }] });
        $(id("pnote")).textContent = cfg.patternNote || "Forward at 0°, the back at 180°.";
      }
    }

    function drawSweep() {
      if (!S.rows || !$(id("sweep"))) return;
      const T = YS.tokens(), rows = S.rows, d = S.design;
      const s = (key) => ({ name: d.name, color: T.s1, pts: rows.map((r) => [r.f, Math.min(r[key], 40)]) });
      const maxSwr = Math.min(5, Math.max(3, 1.1 * Math.max(...rows.map((r) => Math.min(r.swr, 5)))));
      YS.drawSweep($(id("sweep")), { xr: S.range, band: d.band, target: d.f0, targetLabel: "", cursor: S.cursor,
        rows: [{ key: "swr", title: "SWR", yr: [1, maxSwr], ticks: [1, 1.5, 2, 3], series: [s("swr")] }, { key: "gain", title: "Gain forward, dBi", series: [s("gainDbi")], minPad: 0.2 }, { key: "fb", title: "Front-to-back, dB", series: [s("fb")], minPad: 1 }] });
    }

    function drawPlan() {
      const svg = $(id(cfg.plan.id));
      if (!svg || !svg.getBoundingClientRect().width) return;
      const note = cfg.plan.draw(svg);
      $(`${id(cfg.plan.id)}-note`).textContent = note || "";
    }
    function drawRods() {
      const t = $(id("rods"));
      if (!t) return;
      t.innerHTML = cfg.rods();
      $(id("feed")).textContent = [cfg.feed(), A.feedParts(S.design)].filter(Boolean).join(" ");
    }

    function refreshAll() { if (!inited) return; syncControls(); drawPlan(); drawRods(); drawKpis(); drawPattern(); drawSweep(); }

    V.design = {
      mount(host) {
        host.innerHTML = designHtml();
        cfg.bind();
        $(id("reset")).onclick = () => cfg.sizes.reset();
        $$(`${id("pmode")} button`).forEach((b) => { b.onclick = () => { pmode = b.dataset.m; drawPattern(); }; });
        $$(`${id("size")} button`).forEach((b) => { b.onclick = () => { sizeBy = b.dataset.s; drawPattern(); }; });
        view3d = new YS.View3D($(id("gl")));
        new ResizeObserver(() => { if (S.view === "design" && inited) { drawSweep(); drawPlan(); if (pmode !== "3d") drawPattern(); } }).observe($(id("sweep")).parentElement);
        inited = true;
      },
      show() { refreshAll(); },
      refreshDesign() { refreshAll(); },
      refreshResults() { refreshAll(); },
      retheme() { refreshAll(); },
    };

    /* Build check and Tune are the tabs' own, with this kind's sizes in them (src/app-kindtune.js) */

    /* Cut list */
    V.cut = {
      mount(host) {
        host.innerHTML = `<div class="tb-view"><div class="tb-grid tb-cut">
          <div class="card sheet"><div class="head"><h2>${esc(cfg.cut.title)}</h2><div class="row no-print"><button class="btn small" id="${p}-cut-save">Save as text</button><button class="btn small" id="${p}-cut-file" title="The design as a file, to keep or share. Open, then Import a file, brings it back.">Design file</button><button class="btn small" id="${p}-cut-print">Print</button></div></div><div class="body stack" id="${p}-cut"></div></div>
          <div class="card"><div class="head"><h2>${esc(cfg.plan.title)}</h2><span class="note" id="${p}-cut-plan-note"></span></div><div class="body"><svg id="${p}-cut-plan" class="tb-plan" role="img" aria-label="${esc(cfg.plan.aria)}"></svg></div></div></div></div>`;
        const print = $(id("cut-print"));
        print.hidden = !A.canPrint(); print.onclick = () => window.print();
        new ResizeObserver(() => this.draw()).observe($(id("cut-plan")));
        $(id("cut-file")).onclick = A.saveDesignFile;
        $(id("cut-save")).onclick = () => A.download(`${YS.fileName(S.design.name)}_cut_list.txt`, cfg.cut.text() + (A.feedParts(S.design) ? "\n" + A.feedParts(S.design) : "") + A.safetyText, "text/plain");
      },
      show() { this.refreshDesign(); },
      refreshDesign() { const el = $(id("cut")); if (!el) return; el.innerHTML = A.sheetHead(cfg.title) + cfg.cut.html() + (A.feedParts(S.design) ? `<p><b>Added at the feed.</b> ${esc(A.feedParts(S.design))}</p>` : "") + A.safetyHtml; this.draw(); },
      draw() { const svg = $(id("cut-plan")); if (svg && svg.getBoundingClientRect().width) $(id("cut-plan-note")).textContent = cfg.plan.draw(svg) || ""; },
      refreshResults() { this.refreshDesign(); }, retheme() { this.draw(); },
    };

    /* 3D print */
    const P = cfg.print;
    let panel = null;
    const SH = () => A.printShared;
    V.print = {
      mount(host) {
        host.innerHTML = `<div class="tb-view"><div class="tb-grid">
          <div class="card"><div class="head"><h2>Parts</h2></div><div class="body stack">
            <div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">${esc(P.first)}</span></div>
            <div>${SH().bedFields(p + "-p")}</div>
            <div class="field-grid">
              <div class="field"><label for="${p}-p-mount">Mount</label><select class="sel" id="${p}-p-mount">${P.mounts.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></div>
              <div class="field"><label for="${p}-p-nut">Nuts in the tail</label><select class="sel" id="${p}-p-nut">${Object.keys(YS.PARTS.NUTS).map((k) => `<option value="${k}">${esc(YS.PARTS.NUTS[k].name)}</option>`).join("")}</select></div>
              <div class="field"><label for="${p}-p-fit">Rod holes, mm wider than the rod ${A.help("printfit")}</label><input class="num" id="${p}-p-fit" inputmode="decimal"></div>
            </div>
            ${P.mounts.some(([k]) => k === "pod") ? SH().podFields(p + "-p") : ""}
            ${P.extra || ""}
            <label class="check"><input type="checkbox" id="${p}-p-screws"> <span>Holes for M3 screws to hold the rods ${A.help("printscrews")}</span></label>
            <p class="note" id="${p}-p-what"></p>
            <div id="${p}-p-warn" class="stack"></div>
            <div class="sep"></div>
            <p class="note" id="${p}-p-status" role="status"></p>
            <div id="${p}-p-files" class="stack"></div></div></div>
          ${A.partsCard(p + "-p")}
        </div></div>`;
        const PR = SH().PRINT, changed = () => { syncOptions(); panel.refresh(); };
        $(id("p-mount")).onchange = (e) => { PR.mount = e.target.value; changed(); };
        $(id("p-nut")).onchange = (e) => { PR.nut = e.target.value; changed(); };
        A.bindNum($(id("p-fit")), { get: () => PR.fit, min: -0.3, max: 1, decimals: 2, set: (v) => { PR.fit = v; changed(); } });
        $(id("p-screws")).onchange = (e) => { S.design.screws = e.target.checked; A.commit(); changed(); };
        if (P.bindExtra) P.bindExtra(changed);
        SH().bindBed(p + "-p", changed);
        if ($(id("p-pod"))) SH().bindPod(p + "-p", changed);
      },
      show() { syncOptions(); panel.refresh(); },
      refreshDesign() { this.show(); }, refreshResults() {}, retheme() { panel.retheme(); },
    };
    function syncOptions() {
      if (!$(id("p-mount"))) return;
      const PR = SH().PRINT, d = S.design;
      if (!P.mounts.some(([k]) => k === PR.mount)) PR.mount = P.mounts[0][0];
      $(id("p-mount")).value = PR.mount; $(id("p-nut")).value = PR.nut;
      $(id("p-screws")).checked = !!d.screws;
      [id("p-fit"), id("p-bed"), id("p-bed-y"), id("p-bed-z")].forEach((q) => { const el = $(q); if (el && el._refresh) el._refresh(); });
      if ($(id("p-corner"))) $(id("p-corner")).checked = SH().bedNow().corner;
      SH().syncPod(p + "-p");
      if (P.syncExtra) P.syncExtra();
      $(id("p-what")).textContent = P.what();
    }
    const options = () => Object.assign(SH().printOptions(), { mount: SH().PRINT.mount }, P.options ? P.options() : {});
    panel = A.partsPanel({ id: p + "-p", options, onMade: (made) => SH().podMade(p + "-p", made), key: () => A.designKey() + JSON.stringify(options()), step: (mf, K) => P.build(mf, S.design, Object.assign(options(), { stepKit: K })) });
    return V;
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
