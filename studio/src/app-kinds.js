/*
 * Yagi Studio app: the screens an experimental kind with its own path through the tabs is made of (the Moxon, the corner
 * reflector, the loop Yagi, the biquad, the 2-element phased beam). Each kind's module describes itself to A.kindScreens:
 * its controls, a drawing of it, its sizes and what they do, its cut list and its printed parts; this makes the five tabs'
 * screens from that, all alike: the figures, the pattern in 3D and from above, the sweep, the sizes to type a build error
 * into, Build check and Tune saying they don't handle it yet, the cut list, and the 3D print tab's parts and files.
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
  A.MAST_CHOICES = [[25.4, "25.4 mm (1 in tube)"], [33.4, "33.4 mm (1 in pipe)"], [42, "42 mm (1 1/4 in pipe)"], [48.3, "48.3 mm (1 1/2 in pipe)"], [0, "No metal mast (wood, fibreglass, a wall bracket)"]];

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

  function kpi(label, value, unit, sub) {
    return `<div class="kpi"><div class="k">${label}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ""}</div><div class="sub">${sub || "&nbsp;"}</div></div>`;
  }

  /**
   * The five tabs' screens for one kind, into V (A.kindViews[kind]). cfg:
   *   p: the ids' prefix; title: its name on its screens; noun: "a Moxon", for "doesn't handle a Moxon yet"
   *   controls(): html for the controls row; bind(): after mounting; what(): the line under the controls
   *   plan: { id, title, aria, draw(svg) -> the note beside the title }
   *   sizes: { note, list: [[key, label, { min, max, decimals }]], get(k), set(k, v), off() -> whether any is off the tuned, reset() }
   *   rods(): the rods table's html (thead and tbody); feed(): the line under it
   *   notYet: what to say on Build check and Tune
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
          <div class="row"><span class="exp-badge">Experimental</span><b>${esc(cfg.title)}</b><span class="note">Designed and checked on the computer only: not printed, built or swept. Sweep anything you build before you trust it.</span></div>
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
        list.forEach(([k, , o]) => A.bindNum($(id(k)), Object.assign({ min: 1, max: 1000, decimals: 2 }, o || {}, { get: () => cfg.sizes.get(k), set: (v) => cfg.sizes.set(k, v) })));
      }
      list.forEach(([k]) => { const el = $(id(k)); if (el && el._refresh) el._refresh(); });
      $(id("reset")).hidden = !cfg.sizes.off();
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
        kpi("Front to back", fmt(Math.min(near.fb, 40), 1), "dB", near.fb > 25 ? "a deep null: it moves with everything" : ""),
        kpi("Beam width", half != null ? "±" + fmt(half, 0) + "°" : "–", "", "−3 dB, round the horizon"),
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
          view3d.update(d, m, S.detail.pattern, { rodLow: T.pin, rodHigh: T.s2, boom: T.axis, pin: T.pin, patHigh: T.s1, surface: T.panel });
          $(id("pnote")).textContent = sizeBy === "power" ? "Size in proportion to power: 3 dB down is half the reach. Drag to turn, scroll to zoom." : "Size in dB above a floor 30 dB down: weak lobes look stronger than they are. Drag to turn, scroll to zoom.";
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
        rows: [{ key: "swr", title: "SWR", yr: [1, maxSwr], ticks: [1, 1.5, 2, 3], series: [s("swr")] }, { key: "gain", title: "Gain forward, dBi", series: [s("gainDbi")], minPad: 0.2 }, { key: "fb", title: "Front to back, dB", series: [s("fb")], minPad: 1 }] });
    }

    function drawPlan() {
      const svg = $(id(cfg.plan.id));
      if (!svg) return;
      const note = cfg.plan.draw(svg);
      $(`${id(cfg.plan.id)}-note`).textContent = note || "";
    }
    function drawRods() {
      const t = $(id("rods"));
      if (!t) return;
      t.innerHTML = cfg.rods();
      $(id("feed")).textContent = cfg.feed();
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
        new ResizeObserver(() => { drawSweep(); if (pmode !== "3d") drawPattern(); }).observe($(id("sweep")).parentElement);
        inited = true;
      },
      show() { refreshAll(); },
      refreshDesign() { refreshAll(); },
      refreshResults() { refreshAll(); },
      retheme() { refreshAll(); },
    };

    /* Build check and Tune: not yet for these kinds */
    const notYet = (what) => ({
      mount(host) {
        host.innerHTML = `<div class="tb-view"><div class="card"><div class="body stack"><div class="row"><span class="exp-badge">Experimental</span><b>${what} doesn't handle ${esc(cfg.noun)} yet</b></div>
          <p class="note">${cfg.notYet}</p></div></div></div>`;
      },
      show() {}, refreshDesign() {}, refreshResults() {}, retheme() {},
    });
    V.check = notYet("Build check");
    V.tune = notYet("Tune my antenna");

    /* Cut list */
    V.cut = {
      mount(host) {
        host.innerHTML = `<div class="tb-view"><div class="tb-grid">
          <div class="card tb-wide"><div class="head"><h2>${esc(cfg.cut.title)}</h2><button class="btn" id="${p}-cut-save">Save as text</button></div><div class="body stack" id="${p}-cut"></div></div></div></div>`;
        $(id("cut-save")).onclick = () => A.download(`${S.design.name.replace(/[^\w-]+/g, "_")}_cut_list.txt`, cfg.cut.text(), "text/plain");
      },
      show() { this.refreshDesign(); },
      refreshDesign() { const el = $(id("cut")); if (el) el.innerHTML = cfg.cut.html(); },
      refreshResults() {}, retheme() {},
    };

    /* 3D print */
    const P = cfg.print;
    let printed = null, shown = 0, yaw = 0.7, pitch = 0.55, zoom = null;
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
              <div class="field"><label for="${p}-p-fit">Rod holes over the rod, mm ${A.help("printfit")}</label><input class="num" id="${p}-p-fit" inputmode="decimal"></div>
            </div>
            ${P.extra || ""}
            <label class="check"><input type="checkbox" id="${p}-p-screws"> <span>Holes for M3 screws to hold the rods ${A.help("printscrews")}</span></label>
            <div class="row"><button class="btn primary" id="${p}-p-run">Make the parts</button><span class="note" id="${p}-p-state"></span></div>
            <p class="note" id="${p}-p-what"></p>
            <div id="${p}-p-warn" class="stack"></div>
            <div id="${p}-p-files" class="stack"></div></div></div>
          <div class="card"><div class="head"><h2 id="${p}-p-title">Preview</h2></div><div class="body"><div class="canvas-box tb-box"><canvas id="${p}-p-view" aria-label="The part. Drag to turn, scroll to zoom."></canvas></div><p class="note">Drag to turn, scroll to zoom, double-click for the whole part.</p></div></div>
        </div></div>`;
        const PR = SH().PRINT, changed = () => { syncOptions(); stale(); };
        $(id("p-run")).onclick = run;
        $(id("p-mount")).onchange = (e) => { PR.mount = e.target.value; changed(); };
        $(id("p-nut")).onchange = (e) => { PR.nut = e.target.value; changed(); };
        A.bindNum($(id("p-fit")), { get: () => PR.fit, min: -0.3, max: 1, decimals: 2, set: (v) => { PR.fit = v; changed(); } });
        $(id("p-screws")).onchange = (e) => { S.design.screws = e.target.checked; A.commit(); changed(); };
        if (P.bindExtra) P.bindExtra(changed);
        SH().bindBed(p + "-p", changed);
        const c = $(id("p-view"));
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
      if (!$(id("p-mount"))) return;
      const PR = SH().PRINT, d = S.design;
      if (!P.mounts.some(([k]) => k === PR.mount)) PR.mount = P.mounts[0][0];
      $(id("p-mount")).value = PR.mount; $(id("p-nut")).value = PR.nut;
      $(id("p-screws")).checked = !!d.screws;
      [id("p-fit"), id("p-bed"), id("p-bed-y"), id("p-bed-z")].forEach((q) => { const el = $(q); if (el && el._refresh) el._refresh(); });
      if ($(id("p-corner"))) $(id("p-corner")).checked = SH().bedNow().corner;
      if (P.syncExtra) P.syncExtra();
      $(id("p-what")).textContent = P.what();
    }
    function stale() { if (printed && printed.key !== keyOf()) { printed = null; $(id("p-files")).innerHTML = ""; $(id("p-warn")).innerHTML = ""; $(id("p-state")).textContent = "Your choices changed: make the parts again."; drawPart(); } }
    const options = () => Object.assign(SH().printOptions(), { mount: SH().PRINT.mount }, P.options ? P.options() : {});
    const keyOf = () => JSON.stringify([S.design[cfg.block], S.design.elements.map((e) => [e.x, e.y, e.L, e.d]), S.design.mast, S.design.screws, options()]);
    async function run() {
      const st = $(id("p-state"));
      st.textContent = "Making the parts…";
      $(id("p-warn")).innerHTML = "";
      try {
        const wasm = await YS.loadManifold();
        const R = P.build(wasm, S.design, options());
        printed = { R, key: keyOf() }; shown = 0;
        const safe = S.design.name.replace(/[^\w-]+/g, "_");
        $(id("p-warn")).innerHTML = (R.warnings || []).map((w) => `<p class="note"><span class="pill warn">Note</span> ${esc(w)}</p>`).join("");
        $(id("p-files")).innerHTML = R.parts.map((q, i) => `<div class="row"><button class="btn" data-show="${i}">${esc(q.name)}</button><span class="note">${q.size.map((v) => v.toFixed(0)).join(" × ")} mm${q.placing ? " · " + esc(q.placing) : ""}</span><button class="btn" data-dl="${i}">STL</button></div>`).join("")
          + `<div class="row"><button class="btn" id="${p}-p-notes">Build notes</button>${A.binaryOK() ? `<button class="btn" id="${p}-p-3mf">One 3MF, every part</button>` : ""}${A.stepOK() ? `<button class="btn" id="${p}-p-step">STEP files, to edit</button>` : ""}</div>`;
        $$("[data-show]", $(id("p-files"))).forEach((x) => { x.onclick = () => { shown = +x.dataset.show; drawPart(); }; });
        $$("[data-dl]", $(id("p-files"))).forEach((x) => { x.onclick = () => { const q = R.parts[+x.dataset.dl]; A.download(q.file, YS.meshToStl(q.mesh, q.id), "model/stl"); }; });
        if ($(id("p-step"))) $(id("p-step")).onclick = () => A.stepFiles((mf, K) => P.build(mf, S.design, Object.assign(options(), { stepKit: K })), safe);
        if ($(id("p-3mf"))) $(id("p-3mf")).onclick = async () => A.download(`${safe}.3mf`, await YS.partsTo3mf(R.parts), "model/3mf");
        $(id("p-notes")).onclick = () => A.download(`${safe}_build_notes.txt`, P.notes(S.design, R), "text/plain");
        st.textContent = `${R.parts.length} files.`;
        drawPart();
      } catch (e) { st.textContent = "Couldn't make the parts: " + e.message; }
    }
    function drawPart() {
      const c = $(id("p-view"));
      if (!c) return;
      const box = c.parentElement.getBoundingClientRect(), dpr = root.devicePixelRatio || 1, W = Math.max(40, box.width), H = Math.max(40, box.height);
      c.width = W * dpr; c.height = H * dpr;
      const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const q = printed && printed.R.parts[shown];
      $(id("p-title")).textContent = q ? q.name : "Preview";
      if (!q) return;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), ctr = q.size.map((v) => v / 2);
      const view = (v) => { const x = v[0] - ctr[0], y = v[1] - ctr[1], z = v[2] - ctr[2], a = x * cy - y * sy, b = x * sy + y * cy; return [a, b * sp + z * cp, -b * cp + z * sp]; };
      if (zoom) zoom.check();
      const Z = zoom || { z: 1, ox: 0, oy: 0 }, k = Z.z * 0.94 * Math.min(W, H) / (Math.hypot(...q.size) || 1);
      q.mesh.t.map((t) => {
        const r = t.map(view), u = [r[1][0] - r[0][0], r[1][1] - r[0][1], r[1][2] - r[0][2]], w = [r[2][0] - r[0][0], r[2][1] - r[0][1], r[2][2] - r[0][2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
        return { r, depth: (r[0][2] + r[1][2] + r[2][2]) / 3, front: n[2] / l, light: (n[0] * -0.35 + n[1] * 0.55 + n[2] * 0.76) / l };
      }).filter((t) => t.front > 0).sort((a, b) => a.depth - b.depth).forEach((t) => {
        const v = Math.round(90 + 130 * Math.max(0, t.light));
        g.fillStyle = `rgb(${v},${Math.round(v * 0.86)},${Math.round(v * 0.55)})`;
        g.beginPath(); t.r.forEach((r, i) => (i ? g.lineTo : g.moveTo).call(g, W / 2 + Z.ox + r[0] * k, H / 2 + Z.oy - r[1] * k)); g.closePath(); g.fill();
      });
    }
    return V;
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
