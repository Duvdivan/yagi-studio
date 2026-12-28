/*
 * Yagi Studio app, part 3: Tune my antenna. A person enters what they measured on their parts and
 * what their VNA says, by drawing the curve, typing numbers, loading a file or reading the NanoVNA.
 * The model is fitted to those readings, and the result is a list of real things to do.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc, fmt } = A;

  let fitTimer = null, fitSeq = 0, vna = null;
  const T = {
    // starts in File or VNA: drawing takes the whole touch, so in Draw a swipe up the page over the chart drew on it (the
    // owner, on a phone, 2026-11-08). Drawing only works once Draw is pressed.
    mode: "file", fit: null, plan: null, chosen: null, busy: false, models: null,
  };
  const tune = () => {
    if (!S.design.tune) S.design.tune = A.emptyTune();
    return S.design.tune;
  };
  const DRAW_YMAX = 5;

  function template() {
    return `
    <div class="view view-three" id="view-tune">
      <div class="col">
        <section class="card" aria-label="Step 1, your parts">
          <div class="head"><h2>1 · Your parts</h2></div>
          <div class="body stack">
            <p class="note"><span data-for="yagi dipole">Measure your rods with calipers and enter what they really are.</span><span data-for="kinds">Measure the antenna as you built it and enter what its sizes really are, on the centerlines unless it says otherwise.</span> The model starts from these, so whatever's left over is the real puzzle.</p>
            <div class="scroll-x"><table class="rods" id="parts"></table></div>
            <div class="row"><button class="btn small" id="parts-reset">Back to the design's numbers</button></div>
            <div class="note" id="parts-note"></div>
            <details id="sides-more" data-for="yagi"><summary>Rods off-center? Enter how far each side sticks out</summary>
              <div class="stack" style="margin-top:6px">
                <p class="note">Measure from the boom's faces to each tip, in mm: above is the side its up arrow points to. The driven element is the one that matters, and only through the coax: with the coax near the rods, a few mm more on one half can change the SWR a lot. The others hardly count.</p>
                <div class="scroll-x"><table class="rods" id="sides"></table></div>
              </div>
            </details>
          </div>
        </section>
        <section class="card" aria-label="How you measured">
          <div class="head"><h2>How you measured</h2></div>
          <div class="body stack">
            <div class="field"><label for="tune-target">Frequency you want, MHz</label><input class="num" id="tune-target" inputmode="decimal"></div>
            <button class="btn small" data-calguide>Calibration guide: how to set up the NanoVNA</button>
            <label class="check"><input type="checkbox" id="cable-on"> There's coax between the antenna's feed and where I calibrated ${A.help("cable")}</label>
            <div id="cable-fields" class="stack">
              <div class="field-grid">
                <div class="field"><label for="cable-kind">Cable</label><select class="sel" id="cable-kind"></select></div>
                <div class="field"><label for="cable-len">Length, mm</label><input class="num" id="cable-len" inputmode="decimal"></div>
              </div>
              <details><summary>Measure its length with a short</summary>
                <div class="stack" style="margin-top:6px">
                  <p class="note">Bridge the feed right at the solder joints, as short as you can, and read R and X at the frequency above.</p>
                  <div class="field-grid">
                    <div class="field"><label for="short-r">R, ohm</label><input class="num" id="short-r" inputmode="decimal"></div>
                    <div class="field"><label for="short-x">X, ohm</label><input class="num" id="short-x"></div>
                  </div>
                  <button class="btn small" id="short-go">Work out the length</button>
                  <p class="note" id="short-out"></p>
                </div>
              </details>
            </div>
            <div id="coax-out" class="stack" data-for="yagi">
              <div class="sep"></div>
              <div class="field"><label for="coax-route">Where the coax runs while you measure ${A.help("coaxout")}</label><select class="sel" id="coax-route"></select></div>
              <div id="coax-fields" class="stack">
                <div class="field-grid">
                  <div class="field"><label for="coax-len">Its whole length, mm</label><input class="num" id="coax-len" inputmode="decimal"></div>
                  <div class="field"><label for="coax-end">On its end</label><select class="sel" id="coax-end"><option value="body">The NanoVNA or node</option><option value="more">Another cable</option><option value="none">Nothing</option></select></div>
                </div>
                <div class="field"><label for="coax-shield">Its shield is soldered to</label><select class="sel" id="coax-shield"><option value="lower">The lower half</option><option value="upper">The upper half</option></select></div>
                <label class="check"><input type="checkbox" id="coax-f-boom"> A ferrite about 30 mm after it leaves the boom</label>
                <label class="check"><input type="checkbox" id="coax-f-mast"> <span id="coax-f-mast-word">A ferrite where it turns down the mast</span></label>
              </div>
            </div>
            <div class="sep"></div>
            <div class="note">Before you trust a reading:</div>
            <ul class="note" style="margin:0;padding-left:18px">
              <li>Calibrate open, short and load at the end of the cable that plugs into the antenna.</li>
              <li>Hold the antenna at least 1 m (3 ft) from people, walls, furniture and metal.</li>
              <li>Move your hand along the cable. If the curve moves, the cable is part of the antenna.</li>
            </ul>
          </div>
        </section>
      </div>

      <div class="col mid">
        <section class="card grow tall-md c-swr" style="flex:1 1 0" aria-label="Step 2, your SWR">
          <div class="head">
            <h2>2 · Your SWR</h2>
            <div class="row">
              <div class="seg" role="group" aria-label="How to enter readings" id="tune-mode">
                <button data-m="draw">Draw</button><button data-m="type">Type</button><button data-m="file">File or VNA</button>
              </div>
              <span class="note">Sweep</span>
              <input class="num" id="draw-lo" style="width:66px" aria-label="Sweep from, MHz" inputmode="decimal">
              <input class="num" id="draw-hi" style="width:66px" aria-label="Sweep to, MHz" inputmode="decimal">
            </div>
          </div>
          <div class="note" id="mode-hint" style="padding:4px 12px 0"></div>
          <div class="canvas-box" style="margin:4px"><canvas id="tune-chart" aria-label="Your SWR readings against frequency. In Draw mode, drag to draw the curve you see on your VNA."></canvas>
            <div class="empty-state" id="tune-empty" hidden><div>
              <b>Show it your antenna's SWR</b>
              <p>Load a sweep from your NanoVNA, read one over USB, or draw the curve you see on its screen. It works out what your antenna is doing, and what to do about it.</p>
              <div class="row" style="justify-content:center"><button class="btn primary" data-do="load-s1p">Load a .s1p file</button><button class="btn" data-do="vna-connect">Connect NanoVNA</button><button class="btn" data-do="draw">Draw the curve</button></div>
            </div></div></div>
          <div class="legend" id="tune-legend" style="padding:0 12px 8px"></div>
        </section>
        <section class="card" id="type-card" aria-label="Type your readings" hidden>
          <div class="head"><h2>Readings</h2><span class="note">One per line: MHz then SWR. Or MHz, R, X if you have them.</span></div>
          <div class="body"><textarea class="txt" id="readings-text" rows="6" spellcheck="false" style="font:12.5px var(--mono);height:128px" aria-label="Readings, one per line"></textarea>
          <p class="note" id="readings-err"></p></div>
        </section>
        <section class="card" id="file-card" aria-label="Load readings" hidden>
          <div class="head"><h2>Load readings</h2></div>
          <div class="body stack">
            <div class="row">
              <button class="btn" id="load-s1p">Load a .s1p file</button>
              <button class="btn" id="vna-connect">Connect NanoVNA</button>
              <button class="btn" id="vna-scan" disabled>Read a sweep</button>
            </div>
            <p class="note" id="vna-note"></p>
            <p class="note">Tested with an <a href="https://www.amazon.com/dp/B08XNNVGM5" target="_blank" rel="noopener">AURSINC NanoVNA-H</a> (9 kHz to 1.5 GHz), connected to the Android app over USB.</p>
            <details><summary>How to get a sweep off your NanoVNA</summary>
              <div class="stack" style="margin-top:6px">
                <p class="note"><b>With a PC:</b> the free <a href="https://github.com/NanoVNA-Saver/nanovna-saver" target="_blank" rel="noopener">NanoVNA-Saver</a> reads the sweep over USB and saves it as a Touchstone file. Load or drop that .s1p here.</p>
                <p class="note"><b>On the NanoVNA alone:</b> with a microSD slot and firmware showing an SD CARD menu, choose SD CARD, then SAVE S1P. Its numbered save slots only hold calibrations, not sweeps.</p>
                <p class="note"><b>Directly:</b> ${root.ysNative ? "plug it into this phone, with a USB-C cable or through a USB OTG adapter, and use Connect NanoVNA." : root.ysWeb && root.ysWeb.ios ? "iPhones and iPads can't reach a NanoVNA over USB. Save a .s1p another way, then load it here through the Files app." : "plug it into this PC and use Connect NanoVNA, in Edge or Chrome."}</p>
                <p class="note"><b>Set it up like this, every time:</b></p>
                <ol class="note" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px">
                  <li>Set the sweep first: START and STOP well past the valley on both sides, such as 850 and 970 MHz for 910 MHz, at 101 points. Type the same two numbers in the Sweep boxes above the chart, as Read a sweep uses those.</li>
                  <li>Then calibrate over that same range, at the end of the cable you'll plug the antenna into: CAL, RESET, then OPEN, SHORT and LOAD with the kit's three ends on that cable, then DONE, and save it. Calibrate again whenever you change START or STOP. Calibrated over another range, most NanoVNAs show a jump at 900 MHz, where they change how they measure, and that part of the sweep is wrong.</li>
                  <li>Plug in the antenna, keep hands and the cable still and away from the rods, and read or save the sweep.</li>
                  <li>Here, tick the cable box under How you measured and enter the coax between that calibration point and the driven element: usually the antenna's own coax. A rough length is enough. That lets the fit use R and X, which say whether the driven element is too long or too short.</li>
                </ol>
                <p class="note">Nothing needs setting on the NanoVNA's screen for this: a sweep file and Connect NanoVNA always carry R and X.</p>
              </div>
            </details>
          </div>
        </section>
        <div class="row">
          <button class="btn small" id="readings-clear">Clear readings</button>
          <button class="btn small" id="readings-sample">Open an example antenna and its readings</button>
          <button class="btn small" data-calguide>Calibration guide</button>
          <span class="note" id="readings-count"></span>
        </div>
      </div>

      <div class="col">
        <section class="card" aria-label="Step 3, what the readings say">
          <div class="head"><h2>3 · What it says</h2>${A.help("fit")}</div>
          <div class="body stack" id="diag"></div>
        </section>
        <section class="card" aria-label="What to do">
          <div class="head"><h2>What to do</h2></div>
          <div class="body stack" id="plan"></div>
        </section>
      </div>
    </div>`;
  }

  const VNA_Z0 = 50;          // ohm: what a NanoVNA measures against

  /* ---------- the design as actually built, from the measured lengths ---------- */
  function builtDesign() {
    const d = JSON.parse(JSON.stringify(S.design)), m = tune().measured;
    for (const e of d.elements) {
      const p = m[e.id];
      if (!p) continue;
      if (isFinite(p.L)) e.L = p.L;
      if (isFinite(p.x)) e.x = p.x;
      if (isFinite(p.d)) e.d = p.d;
    }
    // how far each side sticks out: half the difference is how far off center the rod sits (on the driven element, how uneven its halves are)
    for (const e of d.elements) {
      const q = (tune().sides || {})[e.id];
      if (q && isFinite(q.up) && isFinite(q.low)) e.bend = Object.assign({}, e.bend, { shift: (q.up - q.low) / 2 });
    }
    const c = coaxOut();
    d.braid = c ? YS.coax.braidFor(d, c) : null;
    d.elements.sort((a, b) => a.x - b.x);
    d.asBuilt = null;
    return d;
  }
  const targetF = () => S.design.tune.target || S.design.f0;
  /** Where the coax runs, if the builder said (src/braid.js); only a Yagi's, and only where the boom is printed: at UHF. */
  const coaxFits = () => !S.design.kind && S.design.f0 >= 400 && S.design.elements.some((e) => e.type === "driven");
  const coaxOut = () => { const c = S.design.tune && S.design.tune.coax; return c && coaxFits() && YS.coax.ROUTES[c.route] ? c : null; };

  function renderParts() {
    const d = S.design, table = $("#parts");
    if (A.kindT()) { A.kindTune.parts(table, () => { partsNote(); scheduleFit(); }); partsNote(); return; }
    const sorted = d.elements.slice().sort((a, b) => a.x - b.x);
    const m = tune().measured;
    table.innerHTML = `<thead><tr><th>Rod</th><th>Design length</th><th>You measured</th><th>Position</th></tr></thead><tbody>` + sorted.map((e, i) => `
      <tr data-id="${e.id}">
        <td class="rod-name">${esc(e.name)}</td>
        <td style="font:12.5px var(--mono);color:var(--muted);text-align:right;padding-right:8px">${fmt(e.L, 1)}</td>
        <td><input class="num" data-f="L" aria-label="${esc(e.name)} measured length" inputmode="decimal" placeholder="${fmt(e.L, 1)}" value="${m[e.id] && isFinite(m[e.id].L) ? m[e.id].L : ""}"></td>
        <td><input class="num" data-f="x" aria-label="${esc(e.name)} measured position" inputmode="decimal" placeholder="${fmt(e.x, 1)}" value="${m[e.id] && isFinite(m[e.id].x) ? m[e.id].x : ""}" ${i === 0 ? "disabled" : ""}></td>
      </tr>`).join("") + "</tbody>";
    $$("#parts input.num").forEach((inp) => {
      inp.addEventListener("input", () => {
        const id = inp.closest("tr").dataset.id, f = inp.dataset.f;
        const v = inp.value.trim() === "" ? NaN : A.parseLen(inp.value);
        const entry = m[id] || (m[id] = {});
        if (isFinite(v)) entry[f] = v; else delete entry[f];
        inp.classList.toggle("bad", inp.value.trim() !== "" && !isFinite(v));
        partsNote();
        scheduleFit();
      });
      inp.addEventListener("change", () => A.commit());
    });
    partsNote();
    renderSides();
  }
  function renderSides() {
    const table = $("#sides"), sides = tune().sides || (tune().sides = {});
    const offText = (id) => { const q = sides[id]; if (!q || !isFinite(q.up) || !isFinite(q.low)) return "–"; const s = (q.up - q.low) / 2; return Math.abs(s) < 0.05 ? "centered" : `${fmt(Math.abs(s), 1)} ${s > 0 ? "up" : "down"}`; };
    table.innerHTML = `<thead><tr><th>Rod</th><th>Above</th><th>Below</th><th>Off center</th></tr></thead><tbody>` + S.design.elements.slice().sort((a, b) => a.x - b.x).map((e) => `
      <tr data-id="${e.id}"><td class="rod-name">${esc(e.name)}</td>${["up", "low"].map((k) => `<td><input class="num" data-f="${k}" inputmode="decimal" aria-label="${esc(e.name)}, ${k === "up" ? "above" : "below"} the boom, mm" value="${sides[e.id] && isFinite(sides[e.id][k]) ? sides[e.id][k] : ""}"></td>`).join("")}<td class="off" style="font:12.5px var(--mono);color:var(--muted);text-align:right">${offText(e.id)}</td></tr>`).join("") + "</tbody>";
    if (Object.keys(sides).length) $("#sides-more").open = true;
    $$("#sides input.num").forEach((inp) => {
      inp.addEventListener("input", () => {
        const tr = inp.closest("tr"), id = tr.dataset.id, v = inp.value.trim() === "" ? NaN : A.parseLen(inp.value), q = sides[id] || (sides[id] = {});
        if (isFinite(v)) q[inp.dataset.f] = v; else delete q[inp.dataset.f];
        if (!Object.keys(q).length) delete sides[id];
        $(".off", tr).textContent = offText(id);
        inp.classList.toggle("bad", inp.value.trim() !== "" && !isFinite(v));
        scheduleFit();
      });
      inp.addEventListener("change", () => A.commit());
    });
  }
  function partsNote() {
    if (A.kindT()) { $("#parts-note").textContent = A.kindTune.partsNote(); return; }
    const m = tune().measured, n = Object.values(m).filter((p) => isFinite(p.L) || isFinite(p.x)).length;
    $("#parts-note").textContent = n
      ? `Using your measurements on ${n} rod${n > 1 ? "s" : ""}. Blank boxes use the design's numbers.`
      : "Nothing entered yet, so the model assumes the rods match the design. For a driven element not yet trimmed, enter its length tip to tip, including the gap.";
  }

  /* ---------- readings: one list, however they came in ---------- */
  function readingsRange() {
    const t = tune();
    if (!t.range) {
      const f = targetF();
      t.range = [Math.round(f * 0.94), Math.round(f * 1.06)];
    }
    return t.range;
  }
  const swrOfReading = (p) => (p.swr !== undefined ? p.swr : YS.swrOfGamma(p.g));

  function readingsToText() {
    return tune().readings.map((p) => {
      if (p.g) { const z = YS.zOfGamma(p.g, S.design.z0); return `${fmt(p.f, 3)}  ${fmt(z[0], 2)}  ${fmt(z[1], 2)}`; }
      return `${fmt(p.f, 2)}  ${fmt(p.swr, 2)}`;
    }).join("\n");
  }
  const textToReadings = (txt) => YS.readReadings(txt, S.design.z0, targetF());
  function setReadings(list, fromTyping) {
    const t = tune();
    t.readings = list;
    t.sample = false;
    delete t.before;
    if (list.length && !fromTyping) {
      const fa = list[0].f, fb = list[list.length - 1].f, pad = Math.max((fb - fa) * 0.04, 1);
      if (fa < t.range[0] || fb > t.range[1]) t.range = [Math.floor(Math.min(fa - pad, t.range[0])), Math.ceil(Math.max(fb + pad, t.range[1]))];
    }
    if (!fromTyping) { A.commit(); $("#readings-text").value = readingsToText(); }
    $("#draw-lo")._refresh(); $("#draw-hi")._refresh();
    countNote();
    drawChart();
    scheduleFit();
  }
  function countNote() {
    const t = tune(), n = t.readings.length;
    $("#readings-count").textContent = (t.sample ? "Example: the DuvYagi's first readings, read off photos of the NanoVNA. " : "") + (n ? `${n} reading${n > 1 ? "s" : ""}` : "No readings yet");
  }

  /* ---------- the chart, which is also the drawing surface ---------- */
  function drawChart() {
    const c = $("#tune-chart");
    if (!c || !S.design) return;
    const tk = YS.tokens(), t = tune(), range = readingsRange();
    const series = [];
    const legend = [];
    if (T.models) {
      const mk = (rows, color, name, width) => { series.push({ name, color, width, pts: rows.map((r) => [r.f, r.swr]) }); legend.push(`<span><i style="background:${color}"></i>${esc(name)}</span>`); };
      if (T.chosen && T.plan) {
        const o = T.plan.options.find((q) => q.id === T.chosen);
        if (o) mk(o.curve, tk.s3, "After the fix (predicted)");
      }
      if (T.models.fitted) mk(T.models.fitted, tk.s1, "Model fitted to your readings");
    }
    const pts = t.readings.map((p) => [p.f, Math.min(swrOfReading(p), 50)]);
    series.push({ name: "Your readings", color: tk.s2, pts, dots: t.readings.length <= 40, joined: true, width: t.readings.length > 40 ? 2 : undefined });
    legend.push(`<span><i style="background:${tk.s2}"></i>Your readings</span>`);
    YS.drawSweep(c, {
      xr: range, target: targetF(), targetLabel: "target", cursor: -1,
      rows: [{ key: "swr", title: "SWR", yr: [1, DRAW_YMAX], ticks: [1, 1.5, 2, 3, 4, 5], series }],
    });
    $("#tune-legend").innerHTML = t.readings.length || T.models ? legend.join("") : "";
    $("#tune-empty").hidden = !!t.readings.length || T.mode !== "file";
    if (!t.readings.length && T.mode === "draw") {
      const { ctx, w, h } = (() => { const r = c.getBoundingClientRect(); return { ctx: c.getContext("2d"), w: r.width, h: r.height }; })();
      ctx.fillStyle = tk.muted; ctx.font = `14px ${tk.sans}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("Drag here to draw the curve you see on your VNA", w / 2, h / 2);
    }
  }

  function bindDrawing() {
    const c = $("#tune-chart");
    let drawing = false, last = null;
    const STEPS = 60;
    const toData = (e) => {
      const r = c.getBoundingClientRect(), L = c._layout && c._layout.layout[0];
      if (!L) return null;
      const f = c._invX(e.clientX - r.left);
      const y = e.clientY - r.top;
      const v = L.lo + (L.y1 - y) / (L.y1 - L.y0) * (L.hi - L.lo);
      return { f, swr: Math.max(1, Math.min(DRAW_YMAX, v)) };
    };
    const paint = (p) => {
      const t = tune(), range = t.range, step = (range[1] - range[0]) / STEPS;
      const snap = (f) => +(Math.round((f - range[0]) / step) * step + range[0]).toFixed(2);
      const a = last || p;
      const lo = Math.min(a.f, p.f), hi = Math.max(a.f, p.f);
      // keep what's outside the stroke; replace what's under it
      const list = t.readings.filter((q) => q.f < lo - step / 2 || q.f > hi + step / 2);
      for (let f = snap(lo); f <= snap(hi) + 1e-6; f = +(f + step).toFixed(4)) {
        const u = hi > lo ? (f - a.f) / (p.f - a.f) : 0;
        list.push({ f: +f.toFixed(2), swr: +(a.swr + Math.max(0, Math.min(1, u)) * (p.swr - a.swr)).toFixed(3) });
      }
      list.sort((q, w) => q.f - w.f);
      t.readings = list;
      last = p;
      drawChart();
    };
    c.addEventListener("pointerdown", (e) => {
      if (T.mode !== "draw") return;
      const p = toData(e);
      if (!p) return;
      drawing = true; last = null;
      tune().sample = false;
      c.setPointerCapture(e.pointerId);
      paint(p);
      e.preventDefault();
    });
    c.addEventListener("pointermove", (e) => {
      if (drawing) { const p = toData(e); if (p) paint(p); }
    });
    const end = () => {
      if (!drawing) return;
      drawing = false; last = null;
      smoothDrawn();
      delete tune().before;
      A.commit();
      $("#readings-text").value = readingsToText();
      countNote();
      drawChart();
      scheduleFit();
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
  }

  /** A hand wobbles: a light moving average keeps the curve's shape without the shake. */
  function smoothDrawn() {
    const r = tune().readings;
    if (r.length < 5) return;
    tune().readings = r.map((p, i) => {
      if (i === 0 || i === r.length - 1 || p.swr === undefined || r[i - 1].swr === undefined || r[i + 1].swr === undefined) return p;
      return { f: p.f, swr: +((r[i - 1].swr + 2 * p.swr + r[i + 1].swr) / 4).toFixed(3) };
    });
  }

  /* ---------- the calibration guide ----------
     What the owner asked to have in the app, 2026-11-08, after a NanoVNA calibrated over another range jumped at 900 MHz, and
     the Tune tab, lacking the antenna's coax, fitted SWR alone and called for a trim that made the antenna worse. */
  function calibrationGuide() {
    A.modal(`<h2>Calibrating your NanoVNA</h2>
      <p>Calibrating makes the NanoVNA measure as if it sat exactly where you attached the open, short and load. That spot is the <b>calibration plane</b>. Everything beyond it, the coax and the antenna, is what you measure.</p>
      <h3 class="plan-h">The way to do it</h3>
      <ol class="cal-steps">
        <li><b>Set the sweep first.</b> START and STOP well past the valley on both sides, such as 850 and 970 MHz for 910 MHz, at 101 points. Type the same two numbers in this tab's Sweep boxes, as Read a sweep uses those.</li>
        <li><b>Calibrate over that range, at the connector the antenna plugs into</b>: the VNA's port, or the end of a jumper cable if you use one. CAL, RESET, then OPEN, SHORT and LOAD with the kit's three ends on that connector, then DONE, and save it to a slot.</li>
        <li><b>Check it.</b> Put the load back on: SWR should read about 1.0 all the way across. If it doesn't, calibrate again.</li>
        <li><b>Plug in the antenna and sweep.</b> Keep hands and the cable still, and away from the rods. Read it in with Connect NanoVNA, or save a .s1p and load it.</li>
        <li><b>Tell this tab about the antenna's own coax</b>: tick "There's coax between the antenna's feed and where I calibrated", and enter its type and length, from the SMA connector to where it's soldered to the driven element. For 25 cm of RG178: RG178, 250 mm. Within a few centimeters is enough: the fit works out the exact electrical length.</li>
      </ol>
      <p class="note"><b>Calibrate again whenever you change START or STOP.</b> Calibrated over another range, most NanoVNAs show a jump at 900 MHz, where they change how they measure. That part of the sweep is wrong, and this tab leaves it out when it sees one.</p>
      <h3 class="plan-h">Why the coax matters</h3>
      <p>SWR says how big the mismatch is, but not which way. R and X say which way: X positive means the driven element is too long, negative means too short. A sweep file and Connect NanoVNA always carry R and X, so there's nothing to set on the NanoVNA for them. But every few centimeters of coax turns R and X round, so this tab needs the coax between the calibration and the feed to use them. Without it, it can only fit SWR, and it says so.</p>
      <p class="note">The coax's loss counts too: 25 cm of RG178 loses about 0.4 dB each way, which makes the antenna look about 0.8 dB better matched than it is. Entering the coax takes that out as well.</p>
      <h3 class="plan-h">Calibrating at the coax's bare end instead</h3>
      <p>Before soldering, you could make the three standards yourself at the stripped end: open, the cut end; short, the center wire soldered straight to the braid; load, a 49.9 or 51 ohm chip resistor across. Then there's no coax to enter, so leave the cable box unticked. But at 900 MHz every millimeter of lead on a homemade short or load adds error, a resistor with wire leads isn't 50 ohm, and soldering the coax on changes the part you calibrated. Done carefully it can match the way above. Done roughly it's worse, and you can't easily tell which.</p>
      <h3 class="plan-h">Worth doing before you solder</h3>
      <p>With the VNA calibrated at its port, plug in the bare coax with its center wire shorted to the braid at the far end, read R and X at your frequency, and enter them under "Measure its length with a short". That gives the coax's exact electrical length, so the fit doesn't have to estimate it.</p>
      <div class="row" style="margin-top:8px"><button class="btn" data-close>Close</button></div>`, (b, close) => { $("[data-close]", b).onclick = close; });
  }
  A.calibrationGuide = calibrationGuide;

  /* ---------- diagnosis ---------- */
  function scheduleFit() {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(runFit, 350);
  }

  /**
   * The readings that can be trusted. Most NanoVNAs change how they measure at fixed frequencies (900 MHz, where they go from
   * one harmonic of their oscillator to the next, and 300 and 1500 MHz on some), and unless they're calibrated over the sweep
   * the curve jumps there. The owner's sweeps jumped at 900 MHz: up to SWR 3 just below it, which no antenna does, and the fit
   * bent the model to copy it (2026-11-08). So a jump at one of those frequencies, much bigger than the steps around it, leaves
   * out the readings on the far side of it from the target.
   */
  const VNA_SWITCH = [300, 900, 1500];      // MHz where NanoVNAs change measuring mode
  function usableReadings(all) {
    const list = all.slice().sort((a, b) => a.f - b.f), tgt = targetF();
    const mag = (p) => { const v = swrOfReading(p); return (v - 1) / (v + 1); };
    for (const B of VNA_SWITCH) {
      const i = list.findIndex((p) => p.f >= B);
      if (i < 2 || i > list.length - 2) continue;
      if (list[i].f - list[i - 1].f > 0.05 * B) continue;     // too far apart to tell a jump from a slope
      const step = Math.abs(mag(list[i]) - mag(list[i - 1]));
      const around = [i - 2, i + 1].filter((j) => j >= 1 && j < list.length).map((j) => Math.abs(mag(list[j]) - mag(list[j - 1])));
      const usual = Math.max(0.004, ...around);
      if (step > 0.025 && step > 4 * usual) {      // the owner's newest sweep: 0.037 in |reflection| against 0.006 either side
        const keep = tgt >= B ? list.slice(i) : list.slice(0, i);
        return { list: keep, step: B, dropped: list.length - keep.length };
      }
    }
    return { list, step: null, dropped: 0 };
  }

  /** Thins a long sweep, keeping the region around its valley densest. */
  function fitSubset(list) {
    const most = 20;
    if (list.length <= most) return list;
    const keep = new Set();
    for (let i = 0; i < most - 4; i++) keep.add(Math.floor(i * list.length / (most - 4)));
    keep.add(list.length - 1);
    list.map((p, i) => [swrOfReading(p), i]).sort((a, b) => a[0] - b[0]).slice(0, 4).forEach((v) => keep.add(v[1]));
    return [...keep].sort((a, b) => a - b).map((i) => list[i]);
  }

  async function runFit() {
    const t = tune(), seq = ++fitSeq;      // first, so that a fit still running can't land on a design, or on readings, that have gone
    if (t.readings.length < 2) {
      T.fit = null; T.plan = null; T.models = null; T.chosen = null; T.busy = false;
      renderDiag(); renderPlan(); drawChart();
      return;
    }
    if (t.before) { T.busy = false; renderDiag(); renderPlan(); drawChart(); return; }      // readings of the antenna before the change just taken into the design
    T.busy = true;
    T.plan = null;
    renderDiag();
    renderPlan();
    try {
      const design = builtDesign();
      const cable = S.design.cable.on ? S.design.cable : null;
      const useZ = !!cable && t.readings.some((p) => p.g);
      T.useZ = useZ;
      if (A.kindT()) { await runKindFit(seq, cable, useZ); return; }
      const coax = coaxOut();
      const readings = fitSubset(usableReadings(t.readings).list).map((p) => (p.g && useZ ? { f: p.f, g: p.g } : { f: p.f, swr: swrOfReading(p) }));
      const mm = YS.mmFor(design.f0);      // 1 mm at 910 MHz is 6 on 2 m
      const rodStarts = [{ directors: 0, driven: 0, reflector: 0 }, { directors: -2 * mm }, { directors: 2 * mm }, { directors: -3 * mm, driven: -3 * mm }, { directors: -2 * mm, driven: 3 * mm }, { directors: 2 * mm, driven: -3 * mm }];
      // the rotation repeats every half wavelength of cable: start from several lengths
      const starts = useZ ? [-50, -25, 0, 25, 50].flatMap((c) => rodStarts.slice(0, 3).map((r) => Object.assign({ cable: c }, r))) : rodStarts;
      const fitWith = (weightPower, drivenSide) => Promise.all(starts.map((st) => A.pool.run("fitReadings", { design, readings, cable, free: t.free, starts: [st], weightPower, fitCable: useZ, drivenSide })));
      // from SWR alone, longer and shorter can fit alike: fit each side as well, to see whether the readings tell them apart
      const sides = !useZ && t.free.driven;
      const [mainFits, plainFits, longer, shorter] = await Promise.all([fitWith(3), fitWith(0), sides ? fitWith(3, 1) : null, sides ? fitWith(3, -1) : null]);
      if (seq !== fitSeq) return;
      const best = (list) => list.reduce((a, b) => (b.value < a.value ? b : a));
      // once more from the best of them, as a search down a narrow valley can stop short of its bottom
      const refit = (weightPower, was, about) => A.pool.run("fitReadings", { design, readings, cable, free: t.free, starts: [Object.assign({ cable: useZ ? was.cableLength - cable.length : 0 }, was.offsets)], weightPower, fitCable: useZ, about });
      const better = (a, b) => (b.value < a.value ? b : a), [main0, plain0] = [best(mainFits), best(plainFits)];
      const [main1, plain1] = await Promise.all([refit(3, main0), refit(0, plain0)]);
      if (seq !== fitSeq) return;
      const fit = better(main0, main1);
      fit.alternate = better(plain0, plain1).offsets;
      if (sides) {
        const L = best(longer), Sh = best(shorter), [win, other] = L.rms <= Sh.rms ? [L, Sh] : [Sh, L];
        if (other.rms <= Math.max(1.25 * win.rms, win.rms + 0.02)) fit.ambiguous = { longer: L.offsets.driven, shorter: Sh.offsets.driven };
      }
      // the coax's part, and an off-center rod's, move with the rods' lengths: work them out again at the answer, and fit again from there
      if (design.braid || design.elements.some((e) => e.bend && e.bend.shift)) for (let i = 0; i < 2; i++) {
        const [a, b] = await Promise.all([refit(3, fit, fit.offsets), refit(0, { offsets: fit.alternate, cableLength: fit.cableLength }, fit.offsets)]);
        if (seq !== fitSeq) return;
        Object.assign(fit, a, { alternate: b.offsets });
      }
      T.fit = fit;
      T.busy = false;
      renderDiag();
      const target = targetF();
      const [plan, check] = await Promise.all([A.pool.run("tunePlan", { design, offsets: fit.offsets, target }), coax ? A.pool.run("coaxCheck", { design, offsets: fit.offsets, target, coax }) : null]);
      if (seq !== fitSeq) return;
      T.plan = plan;
      T.coax = check;
      // While it's in doubt, what can be undone comes first: a bend or a part at the feed, then a new rod (the old one goes back), and
      // filing, which is for keeps, last. It said not to cut, and the first thing under it was a cut (found 2026-12-27).
      const undo = (o) => (o.steps.some((s) => s.action === "file") ? 2 : o.steps.some((s) => s.action !== "keep") ? 1 : 0);
      if (doubts().doubtful) plan.options.sort((a, b) => undo(a) - undo(b));
      // the fitted model across the readings' range
      const range = t.range, fs = [];
      for (let i = 0; i <= 80; i++) fs.push(range[0] + (range[1] - range[0]) * i / 80);
      const solver = YS.toSolver(design, fit.offsets);
      const rows = await A.pool.sweep(solver, fs, "normal");
      if (seq !== fitSeq) return;
      const line = cable && fit.cableLength !== undefined ? Object.assign({}, cable, { length: fit.cableLength }) : cable;
      T.models = {
        fitted: rows.map((r) => {
          if (!line) return { f: r.f, swr: r.swr };
          return { f: r.f, swr: YS.swrOfGamma(YS.gammaThroughCable(YS.gammaOf(r.z, S.design.z0), line, r.f)) };
        }),
      };
      if (plan.options[0] && !plan.options.some((o) => o.id === T.chosen)) T.chosen = plan.options[0].id;
      if (plan.options[0] && T.lastTop !== plan.options[0].id) { T.chosen = plan.options[0].id; T.lastTop = plan.options[0].id; }      // none left once changes under 0.3 mm count as none
    } catch (err) {
      A.toast("The fit stopped: " + err.message + " Check the lengths and readings you entered. Changing any of them tries again.");
    }
    T.busy = false;
    renderDiag(); renderPlan(); drawChart();
  }

  /** The same for an experimental kind (src/app-kindtune.js): its own fit and plan, onto the same chart. */
  async function runKindFit(seq, cable, useZ) {
    const t = tune(), readings = fitSubset(usableReadings(t.readings).list).map((p) => (p.g && useZ ? { f: p.f, g: p.g } : { f: p.f, swr: swrOfReading(p) })), started = performance.now();
    const got = await A.kindTune.solve({ readings, cable, useZ, target: targetF(), stop: () => seq !== fitSeq,
      onBusy: (n, of) => { const el = $("#diag .fitting"); if (seq === fitSeq && el && performance.now() - started > 700) el.textContent = `Solving the antenna with each size changed: ${Math.round(100 * n / of)}%…`; },
      onFit: (fit) => { T.fit = fit; T.busy = false; renderDiag(); } });
    if (!got) return;
    T.plan = got.plan; T.coax = null;
    if (doubts().doubtful) got.plan.options.sort((a, b) => (a.undo || 0) - (b.undo || 0));      // while it's in doubt, what can be undone comes first
    const range = t.range, line = cable && got.fit.cableLength !== undefined ? Object.assign({}, cable, { length: got.fit.cableLength }) : cable, rows = [];
    for (let i = 0; i <= 80; i++) {
      const f = range[0] + (range[1] - range[0]) * i / 80;
      if (f < got.lo || f > got.hi) continue;      // no further than it was solved
      const g = YS.gammaOf(got.fitted(f), S.design.z0);
      rows.push({ f, swr: YS.swrOfGamma(line ? YS.gammaThroughCable(g, line, f) : g) });
    }
    T.models = { fitted: rows };
    const top = got.plan.options[0];
    if (!top) T.chosen = null; else if (T.lastTop !== top.id || !got.plan.options.some((o) => o.id === T.chosen)) { T.chosen = top.id; T.lastTop = top.id; }
    T.busy = false;
    renderDiag(); renderPlan(); drawChart();
  }

  /** The valley nearest the target: the low point a sweep's far end, or the far side of a VNA's jump, mustn't steal (the owner's sweep was lowest at 850 MHz). */
  const measuredValley = () => {
    const list = usableReadings(tune().readings).list, tgt = targetF();
    if (!list.length) return null;
    const v = list.map(swrOfReading);
    const minima = list.map((p, i) => ({ f: p.f, swr: v[i] })).filter((p, i) => i > 0 && i < list.length - 1 && v[i] <= v[i - 1] && v[i] <= v[i + 1]);
    if (minima.length) return minima.reduce((a, b) => (Math.abs(b.f - tgt) < Math.abs(a.f - tgt) ? b : a));
    let b = null;
    list.forEach((p, i) => { if (!b || v[i] < b.swr) b = { f: p.f, swr: v[i] }; });
    return b;
  };
  /** The SWR the readings show at the target itself, read between the two readings either side. */
  const measuredAtTarget = () => {
    const list = usableReadings(tune().readings).list, tgt = targetF();
    const i = list.findIndex((p) => p.f >= tgt);
    if (i < 0 || (i === 0 && list[0].f > tgt)) return null;
    if (i === 0 || list[i].f === tgt) return swrOfReading(list[i]);
    const a = list[i - 1], b = list[i], u = (tgt - a.f) / (b.f - a.f);
    return swrOfReading(a) + u * (swrOfReading(b) - swrOfReading(a));
  };

  function offsetSentence(name, verb, v) {
    if (Math.abs(v) < 0.15 * Math.max(1, YS.mmFor(S.design.f0))) return `${name} ${verb} about as long as you entered`;
    return `${name} ${verb} about <b>${fmt(Math.abs(v), 1)} mm ${v < 0 ? "shorter" : "longer"}</b> than you entered`;
  }
  /** Does this answer hold however the readings are weighted? */
  function firmness(fit, key) {
    const signed = (v) => (v >= 0 ? "+" : "−") + fmt(Math.abs(v), 1);
    const kt = A.kindT(), lever = kt ? A.kindTune.lever(key) : 1;
    if (key === (kt ? A.kindTune.mainId() : "driven") && fit.ambiguous) return { firm: false, range: `${signed(fit.ambiguous.shorter)} or ${signed(fit.ambiguous.longer)} mm` };
    const a = fit.offsets[key], b = fit.alternate[key], gap = Math.abs(a - b);
    return { firm: gap * lever < 0.6 * YS.mmFor(S.design.f0), range: `${signed(Math.min(a, b))} to ${signed(Math.max(a, b))} mm` };
  }

  function renderDiag() {
    const host = $("#diag"), t = tune();
    if (!host) return;
    if (t.readings.length < 2) {
      host.innerHTML = `<p class="note">Add at least two SWR readings. Five or more, spread across the valley and its sides, give a much firmer answer.</p>`;
      return;
    }
    const v = measuredValley(), tgt = targetF(), off = v.f - tgt, use = usableReadings(t.readings);
    let html = t.before ? `<p><span class="pill warn">Now sweep it again</span> <span class="note">These readings are of the antenna before the change you took into the design. Make the change, sweep the antenna, and enter the new readings here: then this goes on from there.</span></p>` : "";
    if (use.step) html += `<p><span class="pill warn">VNA jump at ${use.step} MHz</span> <span class="note">Your sweep jumps at ${use.step} MHz, where most NanoVNAs change how they measure. That's the VNA, not the antenna. The ${use.dropped} readings ${use.step > tgt ? "above" : "below"} it are left out of everything here. Calibrate the VNA over this sweep's range, at the end of the cable you measure through, and the jump should go.</span></p>`;
    const onTarget = Math.abs(off) < 0.003 * tgt;
    html += `<p>Your best match is <b>SWR ${fmt(v.swr, 2)} at ${fmt(v.f, 1)} MHz</b>${onTarget ? ", right on your target." : `, <b>${fmt(Math.abs(off), 1)} MHz ${off > 0 ? "above" : "below"}</b> your ${fmt(tgt, 3)} MHz target.`}</p>`;
    if (T.busy && !T.fit) { host.innerHTML = html + `<p class="note fitting">Fitting the model to your readings…</p>`; return; }
    if (T.busy) { host.innerHTML = html + `<p class="note">Updating for your new readings…</p>`; return; }
    if (T.fit) {
      const o = T.fit.offsets, rms = T.fit.rms;
      const [cls, word, note] = rms < 0.07 ? ["good", "Close fit", "The model follows your readings closely."]
        : rms < 0.16 ? ["warn", "Fair fit", "The model follows the valley and the general shape, but not every detail. A radiating cable or something nearby could explain the rest."]
          : ["bad", "Rough fit", "Something in your setup isn't in the model. Go through the checks under How you measured: the calibration, a cable that's radiating, or something nearby. Measuring the rods helps most."];
      const kt = A.kindT(), main = kt ? A.kindTune.mainName() : "driven element", whether = kt ? A.kindTune.whether() : "the driven element is too long or too short", [less, more] = kt ? A.kindTune.lessMore() : ["shorter", "longer"], fD = kt ? null : firmness(T.fit, "directors"), fE = firmness(T.fit, kt ? A.kindTune.mainId() : "driven");
      const dip = YS.dipole.isDipole(S.design);   // one rod: no directors to speak of
      if (kt) html += A.kindTune.says(T.fit, firmness);
      else html += dip ? `<p>To match your readings, the ${offsetSentence("dipole", "acts", o.driven)}. A hairpin set differently from the design shows up here as a change of length too.</p>`
        : `<p>To match your readings, the ${offsetSentence("directors", "act", o.directors)}, and the ${offsetSentence("driven element", "acts", o.driven)}.${t.free.reflector ? ` The ${offsetSentence("reflector", "acts", o.reflector)}.` : ""}</p>` + (o.driven < -1 ? `<p class="note">The builds measured so far have all read short on the driven element, even with the brass cut a hair long. The coax, a hand near it or the calibration is a likelier cause than your rods, though that isn't proven. Go by your SWR, not by this one figure.</p>` : "");
      const firmText = kt ? null : (name, f) => (f.firm ? `<b>${name}: firm.</b> It holds however the readings are weighted (${f.range}).` : `<b>${name}: unsure.</b> It runs from ${f.range} depending on which readings count most.`);
      if (!kt) html += `<p class="note">${dip ? "" : firmText("Directors", fD) + " "}${firmText(dip ? "Dipole" : "Driven element", fE)}${fE.firm || T.fit.ambiguous ? "" : " Measure it, enter its real length under Your parts, and trim it last, on the VNA."}</p>`;
      if (T.fit.ambiguous) html += `<p><span class="pill warn">Longer or shorter?</span> <span class="note">From SWR alone it can't tell: your readings fit about as well with the ${main} acting <b>${fmt(Math.abs(T.fit.ambiguous.shorter), 1)} mm ${less}</b> or <b>${fmt(T.fit.ambiguous.longer, 1)} mm ${more}</b> than you entered. SWR says how big the mismatch is, not which way. A sweep file's R and X tell: tick the cable box under How you measured and enter the cable between the VNA and the antenna.${kt ? "" : " If filing the driven element has made it worse, it's now too short."}</span></p>`;
      html += `<p><span class="pill ${cls}">${word}</span> <span class="note">${note}</span></p>`;
      if (t.readings.length < 5) html += `<p class="note">With only ${t.readings.length} readings this is a rough guide. More readings, especially on both sides of the valley, firm it up.</p>`;
      const hasZ = t.readings.some((p) => p.g);
      if (T.useZ) html += `<p class="note">Using R and X as well as SWR. They fit best with <b>${fmt(T.fit.cableLength, 0)} mm</b> of cable between the feed and the calibration point.</p>`;
      else if (hasZ) {
        // the one question that unlocks R and X: asked here, where it matters, not only in a box most people pass by
        const c = S.design.cable;
        html += `<div class="stack ask-cable"><p><span class="pill warn">One question</span> <b>Your sweep has R and X, which say whether ${whether}. SWR can't.</b> <span class="note">To use them, the fit has to know what coax sits between the ${kt ? "feed" : "driven element"} and where you calibrated. That's usually the antenna's own, from its connector to the solder joint, plus any cable you added after calibrating. A rough length will do: the fit works out the exact one.</span> <button class="btn small" data-calguide>Calibration guide</button></p>
          <div class="row" style="flex-wrap:wrap;align-items:flex-end;gap:8px">
            <div class="field"><label for="ask-kind">Coax</label><select class="sel" id="ask-kind">${Object.entries(YS.CABLES).map(([k, v]) => `<option value="${k}"${k === c.kind ? " selected" : ""}>${esc(v.name)}</option>`).join("")}</select></div>
            <div class="field"><label for="ask-len">Length, mm</label><input class="num" id="ask-len" inputmode="decimal" value="${fmt(c.length, 0)}" style="max-width:90px"></div>
            <button class="btn primary small" id="ask-use">Use R and X</button>
          </div></div>`;
      } else html += `<p class="note"><b>These readings are SWR only</b>, as drawn or typed ones are. SWR says how big the mismatch is, not which way, so it can't say whether ${whether}. A sweep from the NanoVNA (Connect NanoVNA, Read a sweep, or a .s1p file) carries R and X, which can.</p>`;
      const extra = kt ? A.kindTune.extra() : dip ? "" : "Let the fit change the reflector too";
      if (extra) html += `<label class="check"><input type="checkbox" id="free-reflector" ${t.free.reflector ? "checked" : ""}> ${extra}</label>`;
    }
    host.innerHTML = html;
    const ask = $("#ask-use");
    if (ask) ask.onclick = () => {
      const c = S.design.cable, q = YS.CABLES[$("#ask-kind").value], len = A.parseLen($("#ask-len").value);
      if (!(len >= 0)) { A.toast("Enter the coax's length in mm."); return; }
      Object.assign(c, { on: true, kind: $("#ask-kind").value, vf: q.vf, lossAt1G: q.lossAt1G, length: len });
      A.commit(); syncForm(); scheduleFit();
      A.toast("Using R and X, through that coax. It's under How you measured now too.");
    };
    const fr = $("#free-reflector");
    if (fr) fr.onchange = (e) => { t.free.reflector = e.target.checked; A.commit(); scheduleFit(); };
  }

  /* ---------- the plan ---------- */
  function halves(design, L) {
    return (L - design.gap) / 2;
  }
  function stepLine(s, design) {
    const dL = s.change;
    const rod = esc(s.rod);
    if (s.role === "driven" && design.elements[0] && design.elements[0].colin) {
      // a collinear: only the top rod is trimmed, at its tip; the rods below, the stubs and the tube stay as they are
      const co = design.elements[0].colin, top = co.sections[co.sections.length - 1] + (s.to - design.elements[0].L) - co.joint / 2;
      if (s.action === "file") return `<b>The top rod:</b> file <b>${fmt(-dL, 1)} mm</b> off its tip, to ${fmt(top, 1)} mm long. Leave the rods below, the stubs and the tube as they are.`;
      return `<b>The top rod:</b> cut a new one <b>${fmt(dL, 1)} mm</b> longer, to ${fmt(top, 1)} mm, a little long, and trim on the VNA.`;
    }
    if (s.role === "driven" && design.elements[0] && design.elements[0].sleeve) {
      // a sleeve dipole: only the rod above the feed is trimmed; the tube is the choke, at its own length
      const up = s.to - design.elements[0].sleeve.length;
      if (s.action === "file") return `<b>The rod above the feed:</b> file <b>${fmt(-dL, 1)} mm</b> off its tip, to ${fmt(up, 1)} mm from the gap's middle. Leave the tube as it is.`;
      return `<b>The rod above the feed:</b> cut a new one <b>${fmt(dL, 1)} mm</b> longer, to ${fmt(up, 1)} mm from the gap's middle, a little long, and trim on the VNA.`;
    }
    if (s.role === "driven") {
      const each = halves(design, s.to);
      if (s.action === "file") return `<b>${rod}:</b> file <b>${fmt(-dL / 2, 1)} mm</b> off each outer tip, to ${fmt(s.to, 1)} mm tip to tip (${fmt(each, 2)} mm each half).`;
      return `<b>${rod}:</b> cut two new halves of <b>${fmt(each + 2, 1)} mm</b>, then trim to ${fmt(s.to, 1)} mm tip to tip on the VNA.`;
    }
    if (s.action === "file") return `<b>${rod}:</b> file <b>${fmt(-dL / 2, 1)} mm</b> off each end, to ${fmt(s.to, 1)} mm.`;
    return `<b>${rod}:</b> cut a new rod at <b>${fmt(s.to, 1)} mm</b> (${fmt(dL, 1)} mm longer).`;
  }

  /** What to add at the feed, in words a builder can follow. */
  function addLine(a) {
    const ends = A.kindT() ? "to each side of the feed" : "to the two driven halves", side = A.kindT() ? "its side of the feed" : "its driven half";      // a biquad has no halves
    if (a.kind === "stubtrim") return `<b>The coax stub:</b> trim it to <b>${fmt(a.length, 1)} mm</b> (${fmt(a.from - a.length, 1)} mm off its open end; it's ${fmt(a.from, 1)} mm now), and seal the end again.`;
    if (a.kind === "pinmove") return `<b>The hairpin:</b> move its short to <b>${fmt(a.length, 1)} mm</b> from where its legs leave the rods (it's ${fmt(a.from, 1)} mm now).`;
    if (a.kind === "hairpin") return `<b>Across the feed:</b> a hairpin of 22 AWG (0.64 mm) solid wire, legs <b>${fmt(a.spacing, 0)} mm</b> apart, <b>${fmt(a.length, 1)} mm</b> from where its ends are soldered ${ends}, beside the coax, to its bend. It's about ${fmt(a.nH, 0)} nH: a single loop of the same wire about ${fmt(a.loop, 0)} mm across, with short ends, does the same.`;
    const pF = fmt(a.pF, a.pF < 10 ? 1 : 0);
    return `<b>In series at the feed:</b> ${/^(8|11$|18$)/.test(pF) ? "an" : "a"} <b>${pF} pF</b> capacitor between the coax's center wire and ${side}: a C0G (NP0) chip, 0603 or 0805, with the shortest leads you can.`;
  }

  /**
   * The coax's part: what laying it another way would do, from the model fitted to the readings. Shown before any cutting, since
   * moving a cable is free and a file isn't. Before a route is given, a line saying what giving it is for.
   */
  function coaxCard(design) {
    if (!coaxFits()) return "";
    const c = coaxOut();
    if (!c) return `<p class="note"><b>Does the SWR change when you move the coax?</b> Then the coax is part of the antenna. Say where it runs, under How you measured, and this works out how much of the SWR is the coax's, and whether moving it beats cutting rods.</p>`;
    if (!T.coax) return "";
    const rows = T.coax.rows, by = (id) => rows.find((r) => r.id === id), now = rows[0], best = by("best");
    const name = (r) => (r.id === "now" ? "As it runs now" : r.id === "none" ? "No current on the coax" : r.id === "ferrite" ? "As now, with a ferrite" : r.id === "under" ? "Taped tight back under the boom, then down the mast" : r.id === "inside" ? "In a boom printed now, inside it past the reflector, then tied along the mount" : r.id === "tied" ? "Tied back along the mount, then down the mast" : c.route === "under" ? "As now, with a ferrite" : "The same, with a ferrite");
    const span = (r) => (r.hi - r.lo < 0.015 ? fmt(r.swr, 2) : `${fmt(r.lo, 2)}–${fmt(r.hi, 2)}`), swing = now.hi - now.lo;
    const say = [];
    if (swing > 0.08) say.push(`As the coax runs now, moving its loose end, or changing its length, can take the SWR from <b>${fmt(now.lo, 2)}</b> to <b>${fmt(now.hi, 2)}</b>. Trimming rods to a reading like that trims them to wherever the coax happened to lie.`);
    else say.push(`As the coax runs now, moving its loose end or changing its length hardly changes the SWR (${span(now)}), so a reading is mostly the rods'.`);
    if (best && swing > 0.08 && best.hi - best.lo < 0.6 * swing) say.push(c.route === "inside" ? `<b>Before cutting anything:</b> tie the coax back along the mount's side from where it comes out, then take it down the mast. If you have a ferrite, clip it on about ${YS.coax.PAST_EXIT} mm after it comes out. Then sweep again, and set the route under How you measured to match.` : `<b>Before cutting anything:</b> tape the coax back <b>tight against the boom's underside</b> from where it comes out, and take it to the mast and down. Tight matters: where a loose coax crosses the reflector lower down, it does harm. One real antenna read SWR 1.41 with its coax run back across the reflector, and 1.20 with it drawn clear. If you have a ferrite, clip it on about ${YS.coax.PAST_EXIT} mm after the coax leaves the boom, behind the reflector, not against it. Then sweep again, and set the route under How you measured to match.`);
    const u = T.coax.uneven;
    if (u && Math.abs(u.shift) >= 0.25) {
      const d2 = now.swr - u.even;
      say.push(`Your driven element's ${u.shift > 0 ? "upper" : "lower"} half sticks out ${fmt(2 * Math.abs(u.shift), 1)} mm more than the other. With the coax there, that ${Math.abs(d2) < 0.02 ? "makes no real difference" : `${d2 > 0 ? "raises" : "lowers"} the SWR from ${fmt(u.even, 2)} to ${fmt(now.swr, 2)}`}.`);
    } else if (u && Math.max(u.up, u.down) - now.swr > 0.05) say.push(`Here the driven element's halves need to match: 6 mm more on the ${u.up > u.down ? "upper" : "lower"} half would take the SWR to ${fmt(Math.max(u.up, u.down), 2)}.`);
    return `<div class="option" id="coax-card"><b>The coax's part in this</b>${say.map((q) => `<p style="margin:4px 0">${q}</p>`).join("")}
      <div class="scroll-x"><table class="tbl wrap-first coax-ways"><thead><tr><th>The coax</th><th>SWR</th><th>If it moves</th><th>dBd</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${name(r)}</td><td>${fmt(r.swr, 2)}</td><td>${r.id === "none" ? "–" : span(r)}</td><td>${fmt(r.gain, 1)}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">An estimate, not yet checked on a real antenna: it takes a ferrite as ${YS.coax.FERRITE.z[0]} ohm, and leaves out the plastic and your hands. Trust it for which way is better, more than for the exact SWR.</p></div>`;
  }

  /** Whether the fit can be trusted with a cut: how firm the driven element is, whether the fit is rough, and the two together. */
  function doubts() {
    const fD = T.fit ? firmness(T.fit, A.kindT() ? A.kindTune.mainId() : "driven") : { firm: true }, rough = !!T.fit && T.fit.rms >= 0.16;
    return { fD, rough, doubtful: rough || !fD.firm };
  }

  function renderPlan() {
    const host = $("#plan");
    if (!host) return;
    const t = tune();
    if (!T.plan) {
      host.innerHTML = `<p class="note">${t.before ? "This fills in once there are new readings." : t.readings.length < 2 ? "This fills in once there are readings." : "Working out the options…"}</p>`;
      return;
    }
    const design = builtDesign(), kt = A.kindT() && A.kindTune, unit = kt ? kt.unit() : "dBd", fbName = kt ? kt.fbName() : "F/B", main = kt ? kt.mainName() : "driven element", whether = kt ? kt.whether() : "the driven element is too long or too short";
    const now = T.plan.now;
    const dip = YS.dipole.isDipole(S.design);   // all round: gain one way and F/B mean little, so only the match is shown
    const see = (o) => (kt ? kt.show(o) : o), row = (lab, o) => `<tr><td>${lab}</td><td>${fmt(o.swr, 2)}</td>${dip ? "" : `<td>${fmt(see(o).gain, 2)}</td><td>${fmt(see(o).fb, 1)}</td>`}</tr>`;
    let html = "";
    const mv = measuredValley(), atT = measuredAtTarget();
    // judged at the target itself: on a one-channel network that's all that counts. At SWR 1.5, 4% of the power comes back, 0.18 dB.
    const good = atT !== null && atT <= 1.5;
    if (good) {
      // a clear first answer, as an option of its own: leave it (the owner, 2026-11-08)
      const lost = -10 * Math.log10(1 - Math.pow((atT - 1) / (atT + 1), 2));
      html += `<div class="option leave-it"><div class="row" style="justify-content:space-between"><b>Recommended: leave it as it is</b><span class="pill good">Already good</span></div>
        <p style="margin:4px 0">At your target, ${fmt(targetF(), 3)} MHz, your readings show <b>SWR ${fmt(atT, 2)}</b>: ${fmt(lost, 2)} dB lost to the match, about ${fmt(100 * (1 - Math.pow(10, -lost / 10)), 0)}% of the power. Nothing below can win back more than that, and every cut or file is for keeps. Make sure the rods are held fast, and mount it.</p></div>`;
    }
    html += coaxCard(design);      // after leaving it, before any cutting
    if (good) html += `<p class="note" style="margin-top:6px"><b>Only if you want to try for a little more:</b></p>`;
    // a rough fit, or a driven element it can't pin down, can't be trusted with a cut: on the owner's antenna, filing what such a
    // fit called best took SWR at the target from 1.23 to 1.61 (2026-11-08)
    const { fD, rough, doubtful } = doubts(), either = T.fit && T.fit.ambiguous, opts = T.plan.options;
    if (doubtful) {
      html += `<p><span class="pill bad">Don't cut on this yet</span> ${either ? `It can't tell whether ${whether}, so it can't say which way to change it, and` : `${[rough ? "The fit is rough" : T.fit.rms >= 0.07 ? "The fit is only fair" : "", fD.firm ? "" : `the ${main} ${/s$/.test(main) ? "are" : "is"} unsure`].filter(Boolean).join(" and ").replace(/^t/, "T")}, so`} these predictions can be well off: a trim that looks good here can make the real antenna worse. First enter what ${kt ? "each size really is" : "each rod really measures"} under Your parts${kt ? "" : ", the driven element tip to tip"}; check the VNA's calibration and the cable; and sweep again. The options are shown so you can see what the model thinks, not as instructions.</p>`;
    }
    html += opts.map((o, i) => {
      const lines = (o.bends || []).map((b) => `<li><b>${esc(b.rod)}:</b> bend both tips <b>${fmt(Math.abs(b.add), 0)} mm</b> ${b.add > 0 ? "forward, away from the reflector" : "back, toward the reflector"}, from where they leave the boom.</li>`).join("")
        + (kt ? o.steps.map((s) => `<li>${s}</li>`).join("") : o.steps.filter((s) => s.action !== "keep").map((s) => `<li>${stepLine(s, design)}</li>`).join(""))
        + (o.adds || []).map((a) => `<li>${addLine(a)}</li>`).join("");
      const [cls, word] = A.swrClass(o.swr);
      const needs = kt ? o.needs : o.newRods ? `${o.newRods} new rod${o.newRods > 1 ? "s" : ""}` : "No new rods";
      const chosen = T.chosen === o.id;
      return `<div class="option" data-opt="${o.id}" style="border:1px solid ${chosen ? "var(--accent)" : "var(--line)"};border-radius:6px;padding:8px 10px">
        <div class="row" style="justify-content:space-between"><b>${i === 0 && !doubtful && !good ? "Best: " : ""}${esc(o.title)}</b><button class="btn small" data-show="${o.id}" aria-pressed="${chosen}">${chosen ? "On the chart" : "Show"}</button></div>
        <p class="note" style="margin:3px 0 6px">${esc(o.why)}</p>
        <ul style="margin:0 0 6px;padding-left:18px">${lines || "<li>No rods need to change.</li>"}</ul>
        <p class="stat-line">${doubtful ? `<span class="note">If the model were right:</span>` : `<span class="pill ${cls}">${word}</span>`} SWR ${fmt(o.swr, 2)} at target · ${dip ? "" : `${fmt(see(o).gain, 2)} ${unit}${kt && kt.beams() ? " each way" : ""} · ${fbName} ${fmt(see(o).fb, 1)} dB · `}${needs}</p>
        <div class="row" style="margin-top:6px"><button class="btn small" data-apply="${o.id}">${o.bends ? "Put these bends in the design" : o.adds && (!kt || o.adds.length || o.prints) ? "Put this in the design" : kt ? "Make these the design's sizes" : "Make these the design's lengths"}</button></div>
      </div>`;
    }).join("");
    html += `<div class="scroll-x"><table class="tbl wrap-first" style="margin-top:4px"><thead><tr><th>Predicted at target</th><th>SWR</th>${dip ? "" : `<th>${unit}</th><th>${fbName}</th>`}</tr></thead><tbody>${row("As it is now", now)}${opts.map((o) => row(esc(o.title.replace("Change ", "").replace(/^./, (c) => c.toUpperCase())), o)).join("")}</tbody></table></div>`;
    html += `<p class="note">These are predictions from a model fitted to your readings. Make the first change, sweep again, and enter the new curve here: each round should land closer. Keep the old rods until you've checked.</p>`;
    host.innerHTML = html;
    $$("[data-show]", host).forEach((b) => { b.onclick = () => { T.chosen = b.dataset.show; renderPlan(); drawChart(); }; });
    $$("[data-apply]", host).forEach((b) => {
      b.onclick = () => {
        const o = opts.find((q) => q.id === b.dataset.apply);
        if (kt) {
          kt.apply(o);
          tune().before = true;
          const plan = T.plan;
          A.commit(); A.designChanged(true);
          T.plan = plan;
          renderParts(); renderDiag(); renderPlan();
          A.toast(o.adds.length ? "The design now has it. Fit it, sweep again and enter the new readings. Undo takes it out." : o.prints ? "The design now has this. The 3D print tab makes the part. Undo brings the old size back." : "The design now has these sizes. Undo brings the old ones back.");
          return;
        }
        const byName = new Map(S.design.elements.map((e) => [e.name, e]));
        for (const s of o.steps) {
          const e = byName.get(s.rod);
          if (e) e.L = Math.round(s.to * 10) / 10;
        }
        for (const b of o.bends || []) {
          const e = byName.get(b.rod);
          if (e) e.bend = Object.assign({}, e.bend, { topF: ((e.bend && e.bend.topF) || 0) + b.add, botF: ((e.bend && e.bend.botF) || 0) + b.add });
        }
        for (const a of o.adds || []) {
          if (a.kind === "hairpin") { S.design.hairpin = { length: a.length, spacing: a.spacing, d: a.d }; S.design.coil = 0; }
          if (a.kind === "cap") S.design.seriesC = a.pF;
          if (a.kind === "stubtrim" && S.design.seriesStub) S.design.seriesStub = Object.assign({}, S.design.seriesStub, { length: a.length });
          if (a.kind === "pinmove" && S.design.hairpin) S.design.hairpin = Object.assign({}, S.design.hairpin, { length: a.length });
        }
        if (!o.bends && !o.adds) {
          // where each rod was measured to be becomes the design's too, as its length above does: the next fit is of this antenna
          const built = new Map(builtDesign().elements.map((e) => [e.id, e]));
          for (const e of S.design.elements) { const q = built.get(e.id); if (q) { e.x = q.x; e.d = q.d; } }
          S.design.elements.sort((p, q) => p.x - q.x);
          tune().measured = {};
        }
        // The readings are of the antenna before this. Fitted to the new lengths they called for the same cut again, and again: three
        // presses took an antenna 3 mm too long to 6 mm too short. So the fit waits for new ones, with what to do still on show
        tune().before = true;
        const plan = T.plan;
        A.commit();
        A.designChanged(true);
        T.plan = plan;
        renderParts(); renderDiag(); renderPlan();
        A.toast(o.bends ? "The design now has these bends. Undo takes them out." : o.adds ? "The design now has it. Fit it, sweep again and enter the new readings. Undo takes it out." : "The design now has these lengths. Undo brings the old ones back.");
      };
    });
  }

  /* ---------- wiring ---------- */
  function setMode(m) {
    T.mode = m;
    $("#tune-chart").style.touchAction = m === "draw" ? "none" : "pan-y";      // drawing takes the whole gesture
    $$("#tune-mode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
    $("#type-card").hidden = m !== "type";
    $("#file-card").hidden = m !== "file";
    $("#mode-hint").textContent = m === "draw" ? "Drag across the chart to draw what you see on your VNA. Drawing over a part replaces it." : "";
    $("#tune-chart").style.cursor = m === "draw" ? "crosshair" : "default";
    drawChart();
  }

  /** The chart's own range. An end typed past the other one moves it along, as wide apart as they were. Set when it's typed whole: "8" on the way to "880" isn't a range. */
  function setRange(lo, hi) {
    const t = tune(), [a, b] = readingsRange(), wide = b - a;
    t.range = lo !== null ? [lo, lo < b ? b : lo + wide] : [hi > a ? a : Math.max(0.1, hi - wide), hi];
    A.commit(); $("#draw-lo")._refresh(); $("#draw-hi")._refresh(); drawChart();
  }

  function bindForm() {
    const c = () => S.design.cable;
    A.bindNum($("#tune-target"), { get: () => targetF(), min: 1, decimals: 3, set: (v, commit) => { tune().target = v; if (commit) A.commit(); drawChart(); scheduleFit(); } });
    A.bindNum($("#draw-lo"), { get: () => readingsRange()[0], min: 1, decimals: 1, set: (v, commit) => { if (commit) setRange(v, null); } });
    A.bindNum($("#draw-hi"), { get: () => readingsRange()[1], min: 1, decimals: 1, set: (v, commit) => { if (commit) setRange(null, v); } });
    A.signed($("#short-x"));
    $("#cable-on").onchange = (e) => { c().on = e.target.checked; $("#cable-fields").hidden = !e.target.checked; A.commit(); scheduleFit(); };
    $("#cable-kind").innerHTML = Object.entries(YS.CABLES).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
    $("#cable-kind").onchange = (e) => { const q = YS.CABLES[e.target.value]; Object.assign(c(), { kind: e.target.value, vf: q.vf, lossAt1G: q.lossAt1G }); A.commit(); scheduleFit(); };
    A.bindNum($("#cable-len"), { get: () => c().length, min: 0, max: 100000, decimals: 0, set: (v, commit) => { c().length = v; if (commit) A.commit(); scheduleFit(); } });
    $("#short-go").onclick = () => {
      const r = A.parseLen($("#short-r").value), x = A.parseLen($("#short-x").value);
      if (!isFinite(r) || !isFinite(x)) { $("#short-out").textContent = "Enter both R and X first."; return; }
      const out = YS.cableFromShort([r, x], targetF(), c().vf, c().length, S.design.z0);
      const lossDb = -10 * Math.log10(Math.max(out.magnitude * out.magnitude, 1e-6)) / 2;
      c().length = Math.round(out.length);
      $("#cable-len")._refresh();
      A.commit();
      scheduleFit();
      $("#short-out").textContent = `About ${out.length.toFixed(0)} mm of cable (each ${out.step.toFixed(0)} mm looks the same, so keep your rough length close), with ${lossDb.toFixed(2)} dB loss each way.`;
    };
    $("#coax-route").innerHTML = `<option value="">Not in the model</option>` + Object.entries(YS.coax.ROUTES).map(([k, r]) => `<option value="${k}">${esc(r.name)}</option>`).join("");
    const coax = () => tune().coax || (tune().coax = { route: "", end: "body", shield: "lower", ferrites: {} });
    const coaxSet = (fn) => { fn(coax()); A.commit(); syncForm(); scheduleFit(); };
    $("#coax-route").onchange = (e) => coaxSet((q) => { q.route = e.target.value; });
    $("#coax-end").onchange = (e) => coaxSet((q) => { q.end = e.target.value; });
    $("#coax-shield").onchange = (e) => coaxSet((q) => { q.shield = e.target.value; });
    $("#coax-f-boom").onchange = (e) => coaxSet((q) => { q.ferrites = Object.assign({}, q.ferrites, { boom: e.target.checked }); });
    $("#coax-f-mast").onchange = (e) => coaxSet((q) => { q.ferrites = Object.assign({}, q.ferrites, { mast: e.target.checked }); });
    A.bindNum($("#coax-len"), { get: () => c().length, min: 0, max: 100000, decimals: 0, set: (v, commit) => { c().length = v; if (commit) A.commit(); $("#cable-len")._refresh(); scheduleFit(); } });
    $("#parts-reset").onclick = () => { tune().measured = {}; tune().sides = {}; if (A.kindT()) A.kindTune.clear(); A.commit(); renderParts(); scheduleFit(); };
    $$("#tune-mode button").forEach((b) => { b.onclick = () => setMode(b.dataset.m); });
    $("#readings-text").addEventListener("input", (e) => {
      const { out, bad } = textToReadings(e.target.value);
      $("#readings-err").textContent = bad ? `${bad} line${bad > 1 ? "s" : ""} couldn't be read. Each needs MHz then SWR (1 or higher), or MHz, R and X.` : "";
      setReadings(out, true);
    });
    $("#readings-text").addEventListener("change", () => A.commit());
    $("#readings-clear").onclick = () => { setReadings([]); };
    $("#readings-sample").onclick = () => {
      // the first prototype's photographed readings, with that antenna: they'd mean nothing on another
      if (S.design.name !== "DuvYagi first prototype") { A.loadDesign(YS.PRESETS.duvyagi1(), true); A.toast("Opened the example. Undo brings back the design you had open."); }
      const t = tune();
      t.range = [850, 950];
      t.target = 910.525;
      t.readings = YS.DUV_SWEEP.map((p) => Object.assign({}, p));
      t.sample = true;
      A.commit();
      A.views.tune.show();
      scheduleFit();
    };
    const loadSweep = (text, name) => {
      try {
        const { points, z0 } = YS.parseTouchstone(text);
        const fa = points[0].f, fb = points[points.length - 1].f, t = tune();
        t.range = [Math.floor(fa), Math.ceil(fb)];
        setReadings(points.map((p) => ({ f: p.f, g: YS.regamma(p.g, z0, S.design.z0) })));      // against the design's own impedance, whatever the VNA's
        setMode("file");
        const spanWarn = !(fa < targetF() && fb > targetF()) ? ` This sweep doesn't include your ${fmt(targetF(), 3)} MHz target, so sweep a wider range.` : "";
        $("#vna-note").textContent = `Loaded ${points.length} points from ${name}, ${fmt(fa, 1)} to ${fmt(fb, 1)} MHz.${spanWarn}`;
        drawChart();
      } catch (e) { $("#vna-note").textContent = e.message; setMode("file"); }
    };
    A.loadSweep = loadSweep;
    $("#load-s1p").onclick = () => A.pickFile(".s1p,.s2p,.txt", loadSweep);
    $$("#tune-empty [data-do]").forEach((b) => { b.onclick = () => (b.dataset.do === "draw" ? setMode("draw") : $("#" + b.dataset.do).click()); });
    const chart = $("#tune-chart");
    chart.addEventListener("dragover", (e) => { e.preventDefault(); });
    chart.addEventListener("drop", (e) => {
      e.preventDefault();
      const f = e.dataTransfer.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => loadSweep(String(r.result), f.name);
      r.readAsText(f);
    });
    const canSerial = YS.NanoVNA.supported();
    $("#vna-connect").disabled = !canSerial;
    $('#tune-empty [data-do="vna-connect"]').hidden = !canSerial;
    if (!canSerial) $("#vna-note").textContent = root.ysWeb && root.ysWeb.ios ? "iPhones and iPads can't reach a NanoVNA over USB. You can still save a .s1p from NanoVNA-Saver or the NanoVNA's SD card, and load it here." : "This browser can't reach a NanoVNA. Use Chrome or Edge on a computer, or Yagi Studio's Android app. Or save a .s1p from NanoVNA-Saver and load it here.";
    $("#vna-connect").onclick = async () => {
      try {
        if (vna) { const old = vna; vna = null; $("#vna-scan").disabled = true; await old.close(); }      // pressed again: the port has to be let go first
        vna = new YS.NanoVNA();
        await vna.connect();
        $("#vna-scan").disabled = false;
        // the Android app's link is proven on the owner's NanoVNA-H (hardware 3.7_ZK, 2026-11); a browser's Web Serial isn't yet
        $("#vna-note").textContent = "Connected. Readings use the NanoVNA's current calibration." + (root.ysNative ? "" :
          " In a browser this link hasn't been tried with a real NanoVNA yet (it has in the Android app), so check the first sweep against its screen.");
      } catch (e) {
        vna = null;
        $("#vna-note").textContent = "It didn't connect: " + e.message + (root.ysNative ? "" : " Check that it's switched on, that its cable carries data and not only power, and that no other program is using it. Then try again.");
      }
    };
    $("#vna-scan").onclick = async () => {
      const b = $("#vna-scan");
      b.disabled = true;
      $("#vna-note").textContent = "Sweeping…";
      try {
        const r = readingsRange(), of = S.design.elements[0].id;
        const pts = await vna.scan(r[0], r[1], 101);
        if (S.design.elements[0].id !== of) throw new Error("another design was opened while it swept. Read it again for this one.");
        if (!pts.length) throw new Error("no data came back. Unplug the NanoVNA, plug it in again, press Connect NanoVNA and try once more.");
        setReadings(pts.map((p) => ({ f: p.f, g: YS.regamma(p.g, VNA_Z0, S.design.z0) })));
        $("#vna-note").textContent = `Read ${pts.length} points. Check they match the NanoVNA's own screen.`;
      } catch (e) {
        $("#vna-note").textContent = "The sweep failed: " + e.message;
      }
      b.disabled = false;
    };
    bindDrawing();
  }

  function syncForm() {
    const c = S.design.cable;
    $("#cable-on").checked = c.on;
    $("#cable-fields").hidden = !c.on;
    $("#cable-kind").value = c.kind;
    const q = (tune().coax) || { route: "", end: "body", shield: "lower" }, f = q.ferrites || {};
    $("#coax-out").hidden = !coaxFits();
    $("#coax-route").value = YS.coax.ROUTES[q.route] ? q.route : "";
    $("#coax-fields").hidden = !YS.coax.ROUTES[q.route];
    $("#coax-end").value = q.end || "body"; $("#coax-shield").value = q.shield || "lower";
    $("#coax-f-boom").checked = !!f.boom; $("#coax-f-mast").checked = !!f.mast;
    $("#coax-f-mast-word").textContent = q.route === "under" || q.route === "tied" ? "A ferrite where it turns down the mast" : "A second ferrite, 40 mm or so further on";
    ["#tune-target", "#draw-lo", "#draw-hi", "#cable-len", "#coax-len"].forEach((q) => { const i = $(q); if (i && i._refresh) i._refresh(); });
  }

  A.views.tune = {
    mount(host) {
      host.innerHTML = template();
      bindForm();
      // the guide opens from any of its buttons in this tab, wherever they're drawn
      host.addEventListener("click", (e) => { if (e.target.closest("[data-calguide]")) calibrationGuide(); });
      const ro = new ResizeObserver(() => drawChart());
      ro.observe($("#tune-chart"));
    },
    show() {
      readingsRange();
      syncForm();
      renderParts();
      $("#readings-text").value = readingsToText();
      setMode(T.mode);
      countNote();
      renderDiag();
      renderPlan();
      drawChart();
      scheduleFit();
    },
    refreshDesign(full) {
      if (full) {      // another design, or this one before or after an Undo: nothing of the last fit is about it
        fitSeq++;
        T.fit = null; T.plan = null; T.models = null; T.chosen = null; T.busy = false;
        renderParts(); syncForm(); $("#readings-text").value = readingsToText(); countNote(); renderDiag(); renderPlan(); drawChart();
      }
      scheduleFit();
    },
    refreshResults() {},
    retheme() { drawChart(); },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
