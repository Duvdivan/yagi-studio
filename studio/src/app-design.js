/*
 * Yagi Studio app, part 2: the Design view. The rod table, the true-scale drawing, the band sweep,
 * the readouts at the cursor, and the pattern and match views.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc, fmt } = A;

  const METALS = { aluminium: "Alum.", brass: "Brass", copper: "Copper", steel: "Stainl.", perfect: "Ideal" };
  let layout = null, view3d = null, inited = false;

  function template() {
    return `
    <div class="view view-design" id="view-design">
      <div class="col">
        <section class="card c-freq" aria-label="Frequency">
          <div class="head"><h2>Frequency</h2></div>
          <div class="body stack">
            <div id="radio-card" class="stack"></div>
            <div class="field-grid three">
            <div class="field"><label for="f0">Target, MHz</label><input class="num" id="f0" inputmode="decimal"></div>
            <div class="field"><label for="band-lo">Band from</label><input class="num" id="band-lo" inputmode="decimal"></div>
            <div class="field"><label for="band-hi">to</label><input class="num" id="band-hi" inputmode="decimal"></div>
            </div>
          </div>
        </section>
        ${A.planCards()}
        <section class="card c-rods" aria-label="Rods">
          <div class="head"><h2>Rods, mm ${A.help("rods")}</h2><span class="note"><span class="by-mouse">Drag in the drawing</span><span class="by-touch">Tap a rod in the drawing, then drag it</span>, or type. 1/8 in works too.</span></div>
          <div class="body">
            <div class="scroll-x"><table class="rods fixed" id="rods"></table></div>
            <div class="row" style="margin-top:8px">
              <button class="btn small" id="add-dir" data-for="yagi">Add director</button>
              <span class="note" id="boom-note"></span>
            </div>
          </div>
        </section>
        <section class="card c-bends" aria-label="Bent or off-center rods" data-for="yagi">
          <div class="head"><h2>Bent or off-center rods ${A.help("bends")}</h2></div>
          <div class="body stack">
            <details id="bend-more"><summary>Enter how far each tip is from straight, in mm</summary>
              <p class="note" style="margin:6px 0">Forward is away from the reflector. Side is either way, as long as you keep to it. Off center is how far the whole rod sits to one side.</p>
              <div class="scroll-x"><table class="rods fixed" id="bends"></table></div>
              <div class="row" style="margin-top:8px;align-items:flex-end">
                <div class="field"><label for="bend-face">Straight to, mm from center</label><input class="num" id="bend-face" inputmode="decimal" style="max-width:90px"></div>
                <button class="btn small" id="bend-clear">Straighten them all</button>
              </div>
            </details>
            <p class="note" id="bend-note"></p>
          </div>
        </section>
        <section class="card c-model" aria-label="Model settings">
          <div class="head"><h2>Model</h2></div>
          <div class="body stack">
            <div class="field-grid">
              <div class="field"><label for="quality">Accuracy ${A.help("quality")}</label>
                <select class="sel" id="quality"><option value="draft">Draft</option><option value="normal">Normal</option><option value="fine">Fine</option><option value="reference">Reference</option></select></div>
              <div class="field" data-for="yagi"><label for="pol">Rods run</label>
                <select class="sel" id="pol"><option value="vertical">Vertically</option><option value="horizontal">Horizontally</option></select></div>
              <div class="field"><label for="gap">Feed gap, mm ${A.help("gap")}</label><input class="num" id="gap" inputmode="decimal"></div>
              <div class="field"><label for="z0">Cable impedance, ohm</label><input class="num" id="z0" inputmode="decimal"></div>
            </div>
            <label class="check" data-for="yagi"><input type="checkbox" id="gap-rods" checked> Changing the gap moves the rods, which keep their length ${A.help("gapRods")}</label>
            <label class="check"><input type="checkbox" id="wire-on"> Count the coax's leads in the driven element's gap ${A.help("wire")}</label>
            <div class="field-grid" id="wire-fields">
              <div class="field"><label for="wire-d">Coax center wire, mm</label><input class="num" id="wire-d" inputmode="decimal"></div>
              <div class="field"><label>Adds at the target</label><div class="note" id="wire-note" style="padding-top:6px"></div></div>
            </div>
            <label class="check"><input type="checkbox" id="coil-on"> <span data-for="yagi">A coil or a hairpin across the feed ${A.help("coil")}</span><span data-for="dipole">A hairpin across the feed ${A.help("dipcap")}</span></label>
            <div class="field-grid" id="coil-fields">
              <div class="field" data-for="yagi"><label for="coil-kind">Made as</label><select class="sel" id="coil-kind"><option value="coil">A coil</option><option value="hairpin">A hairpin</option></select></div>
              <div class="field" id="coil-nh-f"><label for="coil-nh">Coil, nH</label><input class="num" id="coil-nh" inputmode="decimal"></div>
              <div class="field" id="hp-len-f"><label for="hp-len">Hairpin, mm long</label><input class="num" id="hp-len" inputmode="decimal"></div>
              <div class="field" id="hp-sp-f"><label for="hp-sp">Its legs, mm apart</label><input class="num" id="hp-sp" inputmode="decimal"></div>
              <div class="field" id="hp-d-f"><label for="hp-d">Its wire, mm</label><input class="num" id="hp-d" inputmode="decimal"></div>
              <div class="field"><label>At the target</label><div class="note" id="coil-note" style="padding-top:6px"></div></div>
            </div>
            <label class="check"><input type="checkbox" id="cap-on"> A capacitor in series at the feed ${A.help("cap")}</label>
            <div class="field-grid" id="cap-fields">
              <div class="field"><label for="cap-pf">Capacitor, pF</label><input class="num" id="cap-pf" inputmode="decimal"></div>
              <div class="field"><label>At the target</label><div class="note" id="cap-note" style="padding-top:6px"></div></div>
            </div>
            <label class="check" data-for="dipole"><input type="checkbox" id="stub-on"> Or an open coax stub in its place ${A.help("stub")}</label>
            <div class="field-grid" id="stub-fields" data-for="dipole">
              <div class="field"><label for="stub-len">Stub, mm long</label><input class="num" id="stub-len" inputmode="decimal"></div>
              <div class="field"><label for="stub-cable">Its coax</label><select class="sel" id="stub-cable"><option value="rg178">RG178</option><option value="rg316">RG316</option><option value="rg174">RG174</option></select></div>
              <div class="field"><label>At the target</label><div class="note" id="stub-note" style="padding-top:6px"></div></div>
            </div>
            <p class="note" data-for="yagi">Folded dipoles aren't offered. ${A.help("folded")}</p>
            <label class="check"><input type="checkbox" id="endcap"> Solid rods with flat ends ${A.help("endcap")}</label>
            <label class="check"><input type="checkbox" id="mast-on"> <span data-for="yagi">Metal mast behind the antenna ${A.help("mast")}</span><span data-for="dipole">Metal mast beside it ${A.help("dipmast")}</span></label>
            <div class="field-grid three" id="mast-fields">
              <div class="field"><label for="mast-d">Diameter, mm</label><input class="num" id="mast-d" inputmode="decimal"></div>
              <div class="field"><label for="mast-b"><span data-for="yagi">Behind, mm</span><span data-for="dipole">From the dipole, mm</span></label><input class="num" id="mast-b" inputmode="decimal"></div>
              <div class="field"><label for="mast-l">Length, mm</label><input class="num" id="mast-l" inputmode="decimal"></div>
            </div>
            <label class="check"><input type="checkbox" id="ground-on"> Show the pattern over ground ${A.help("ground")}</label>
            <div class="field-grid" id="ground-fields">
              <div class="field"><label for="ground-h">Height, m</label><input class="num" id="ground-h" inputmode="decimal"></div>
              <div class="field"><label for="ground-k">Ground</label><select class="sel" id="ground-k"></select></div>
            </div>
          </div>
        </section>
        <p class="note c-notes" id="design-notes" style="padding:0 2px"></p>
      </div>

      <div class="col mid">
        <div class="insight c-insight" id="insight"></div>
        <section class="card grow tall-sm c-draw" style="flex:0.75 1 0" aria-label="Antenna drawing">
          <div class="canvas-box"><canvas id="layout" aria-label="Side view of the antenna to scale. Drag rods to move them and tips to change their lengths."></canvas></div>
        </section>
        <section class="card grow tall-md c-sweep" style="flex:1.25 1 0" aria-label="Band sweep">
          <div class="head">
            <div class="legend" id="sweep-legend"></div>
            <div class="row">
              <span class="note">Sweep</span>
              <input class="num" id="range-lo" style="width:68px" aria-label="Sweep from, MHz" inputmode="decimal">
              <input class="num" id="range-hi" style="width:68px" aria-label="Sweep to, MHz" inputmode="decimal">
              <button class="btn small" id="range-fit" title="Fit the sweep to the band">Fit</button>
              <button class="btn small" id="pin" title="Keep these curves on the chart, to compare with your next change">Pin</button>
              <button class="btn small" id="nec-check" hidden>Check with nec2++</button>
              <button class="btn small" id="table-toggle">Table</button>
            </div>
          </div>
          <div class="canvas-box" id="sweep-box" style="margin:4px 4px 4px 4px"><canvas id="sweep" aria-label="SWR, gain and front-to-back across the sweep. Click or drag to place the cursor."></canvas></div>
          <div class="scroll-x" id="sweep-table" hidden style="max-height:220px;overflow-y:auto"></div>
        </section>
      </div>

      <div class="col">
        <section class="card c-kpi" aria-label="Readings at the cursor">
          <div class="head">
            <h2>At</h2>
            <div class="row"><input class="num" id="cursor-f" style="width:92px" aria-label="Cursor frequency, MHz" inputmode="decimal"><span class="note">MHz</span>
            <button class="btn small" id="to-target">Target</button><button class="btn small" id="to-valley">Valley</button></div>
          </div>
          <div class="kpis" id="kpis" style="margin-top:8px"></div>
        </section>
        <section class="card c-beam" aria-label="Pattern">
          <div class="head"><h2>Pattern</h2>
            <div class="row">
            <div class="seg" role="group" aria-label="How the 3D pattern's size is drawn" id="pattern-size" title="How the 3D pattern's size is drawn"><button data-s="power">Power</button><button data-s="db">dB</button></div>
            <div class="seg" role="group" aria-label="Pattern view" id="pattern-seg">
              <button data-mode="3d">3D</button><button data-mode="polar">Cuts</button><button data-mode="ground" id="ground-tab">Over ground</button>
            </div></div>
          </div>
          <div class="body">
            <div id="pattern-3d">
              <div class="beam-box"><canvas id="gl" style="position:absolute;inset:0;width:100%;height:100%" role="img" aria-label="The antenna and its beam in 3D. Drag or use the arrow keys to turn, scroll or press plus and minus to zoom."></canvas></div>
              <div class="beam-key" id="beam-key"><span>−30 dB</span><i></i><span id="beam-peak"></span></div>
              <div class="note" id="gl-note"></div>
            </div>
            <div id="pattern-polar" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;height:230px" hidden>
              <div style="position:relative"><canvas id="polar-h" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>
              <div style="position:relative"><canvas id="polar-e" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>
            </div>
            <div id="pattern-ground" hidden>
              <div style="position:relative;height:230px"><canvas id="polar-g" style="position:absolute;inset:0;width:100%;height:100%"></canvas></div>
              <p class="note" id="ground-note"></p>
            </div>
          </div>
        </section>
        ${A.polishCard()}
        <section class="card c-smith" aria-label="Smith chart">
          <div class="head"><h2>Match ${A.help("z")}</h2><div class="legend" id="smith-legend"></div></div>
          <div class="body"><div style="position:relative;height:250px"><canvas id="smith" style="position:absolute;inset:0;width:100%;height:100%" aria-label="Smith chart of the feed impedance across the sweep"></canvas></div>
          <p class="note">Numbers on the center line are ohms. The dots mark the band's ends.</p></div>
        </section>
      </div>
    </div>`;
  }

  function colors() {
    const T = YS.tokens();
    return { rodLow: T.pin, rodHigh: T.s2, boom: T.axis, pin: T.pin, surface: T.panel, ink: T.ink };
  }

  function bindForm() {
    const d = () => S.design;
    const change = (commit) => { if (commit) A.commit(); A.designChanged(false); };
    A.bindNum($("#f0"), { get: () => d().f0, min: 1, max: 30000, decimals: 3, set: (v, c) => {
      // moving the target carries the band with it, so a new design stays sensible; solved once it's typed, as the 1 of 146 asked
      // for a sweep round 1 MHz, which took seconds
      A.retarget(v);
      if (c) change(true);
      $("#band-lo")._refresh(); $("#band-hi")._refresh();
    } });
    A.bindNum($("#band-lo"), { get: () => d().band[0], min: 1, decimals: 3, set: (v, c) => { d().band[0] = v; change(c); } });
    A.bindNum($("#band-hi"), { get: () => d().band[1], min: 1, decimals: 3, set: (v, c) => { d().band[1] = v; change(c); } });
    A.bindNum($("#gap"), { get: () => d().gap, min: 0, max: 200, decimals: 2, set: (v, c) => {
      const driven = d().elements.find((e) => e.type === "driven");
      if (driven && $("#gap-rods").checked) driven.L = Math.round((driven.L + v - d().gap) * 1000) / 1000;
      d().gap = v;
      syncRodsValues();
      change(c);
    } });
    // across the feed: a coil (nH) or a hairpin (its size), never both; off unless ticked
    const PIN = { length: 13, spacing: 5, d: 0.64 };       // a start: GCARC's 15 nH, in 22 AWG legs 5 mm apart
    const setShunt = (kind) => {
      const x = d();
      if (kind === "coil") { x.coil = S.lastCoil || 15; x.hairpin = null; }
      else if (kind === "hairpin") { x.hairpin = Object.assign({}, S.lastPin || PIN); x.coil = 0; }
      else { x.coil = 0; x.hairpin = null; }
    };
    $("#coil-on").onchange = (e) => { setShunt(e.target.checked ? S.lastShunt || "coil" : null); A.commit(); syncWire(); change(false); };
    $("#coil-kind").onchange = (e) => { S.lastShunt = e.target.value; setShunt(e.target.value); A.commit(); syncWire(); change(false); };
    A.bindNum($("#coil-nh"), { get: () => d().coil || S.lastCoil || 15, min: 1, max: 500, decimals: 1, set: (v, c) => { S.lastCoil = v; if (d().coil) d().coil = v; syncWire(); change(c); } });
    const pinNum = (id, key, min, max, decimals) => A.bindNum($(id), { get: () => (d().hairpin || S.lastPin || PIN)[key], min, max, decimals,
      set: (v, c) => { const h = Object.assign({}, d().hairpin || S.lastPin || PIN, { [key]: v }); S.lastPin = h; if (d().hairpin) d().hairpin = h; syncWire(); change(c); } });
    pinNum("#hp-len", "length", 1, 80, 1);
    pinNum("#hp-sp", "spacing", 1, 30, 1);
    pinNum("#hp-d", "d", 0.2, 3, 2);
    $("#cap-on").onchange = (e) => { d().seriesC = e.target.checked ? (S.lastCap || 10) : 0; if (e.target.checked) d().seriesStub = null; A.commit(); syncWire(); change(false); };
    // an open coax stub in the capacitor's place (src/dipole.js): its length and its coax, whose velocity factor sets it
    const stubOf = (len, cable) => ({ length: len, cable, vf: YS.CABLES[cable].vf, z0: 50 });
    $("#stub-on").onchange = (e) => {
      const was = S.lastStub || YS.dipole.stubFor(d().seriesC || S.lastCap || 4.7, "rg178", d().f0);
      d().seriesStub = e.target.checked ? stubOf(was.length, was.cable) : null;
      if (e.target.checked) d().seriesC = 0;
      A.commit(); syncWire(); change(false);
    };
    A.bindNum($("#stub-len"), { get: () => (d().seriesStub || S.lastStub || { length: 30 }).length, min: 1, max: 200, decimals: 1,
      set: (v, c) => { const st = stubOf(v, (d().seriesStub || S.lastStub || { cable: "rg178" }).cable); S.lastStub = st; if (d().seriesStub) d().seriesStub = st; syncWire(); change(c); } });
    $("#stub-cable").onchange = (e) => { const st = stubOf((d().seriesStub || S.lastStub || { length: 30 }).length, e.target.value); S.lastStub = st; if (d().seriesStub) d().seriesStub = st; A.commit(); syncWire(); change(false); };
    A.bindNum($("#cap-pf"), { get: () => d().seriesC || S.lastCap || 10, min: 0.5, max: 1000, decimals: 1, set: (v, c) => { S.lastCap = v; if (d().seriesC) d().seriesC = v; syncWire(); change(c); } });
    $("#wire-on").onchange = (e) => { d().feedWire = e.target.checked ? (S.lastWire || 0.3) : 0; A.commit(); syncWire(); change(false); };
    A.bindNum($("#wire-d"), { get: () => d().feedWire || S.lastWire || 0.3, min: 0.05, max: 10, decimals: 2, set: (v, c) => { S.lastWire = v; if (d().feedWire) d().feedWire = v; syncWire(); change(c); } });
    A.bindNum($("#bend-face"), { get: () => (d().boomFace === undefined ? 10 : d().boomFace), min: 0, max: 500, decimals: 1, set: (v, c) => { d().boomFace = v; change(c); } });
    $("#bend-clear").onclick = () => { d().elements.forEach((e) => { delete e.bend; }); A.commit(); renderBends(); change(false); };
    A.bindNum($("#z0"), { get: () => d().z0, min: 1, max: 1000, decimals: 1, set: (v, c) => {
      // a sweep already loaded reads the same impedances, whatever they're now compared with
      const was = d().z0, t = d().tune;
      if (t && t.readings) t.readings.forEach((p) => { if (p.g) p.g = YS.regamma(p.g, was, v); });
      d().z0 = v; change(c);
    } });
    A.bindNum($("#mast-d"), { get: () => d().mast.d, min: 1, max: 500, set: (v, c) => { d().mast.d = v; change(c); } });
    A.bindNum($("#mast-b"), { get: () => d().mast.behind, min: 5, max: 5000, set: (v, c) => { d().mast.behind = v; change(c); } });
    A.bindNum($("#mast-l"), { get: () => d().mast.length, min: 50, max: 20000, decimals: 0, set: (v, c) => { d().mast.length = v; change(c); } });
    A.bindNum($("#ground-h"), { get: () => d().ground.height / 1000, min: 0.1, max: 500, decimals: 1, set: (v, c) => { d().ground.height = v * 1000; if (c) A.commit(); drawPattern(); } });
    $("#quality").value = S.quality;
    $("#quality").onchange = (e) => { S.quality = e.target.value; A.requestSolve("full"); };
    $("#pol").onchange = (e) => { d().polarization = e.target.value; A.commit(); A.designChanged(true); };
    $("#endcap").onchange = (e) => { d().endCap = e.target.checked; A.commit(); A.designChanged(false); };
    $("#mast-on").onchange = (e) => { d().mast.on = e.target.checked; $("#mast-fields").hidden = !e.target.checked; A.commit(); A.designChanged(false); };
    $("#ground-on").onchange = (e) => {
      d().ground.on = e.target.checked; $("#ground-fields").hidden = !e.target.checked; A.commit();
      if (e.target.checked) setPatternMode("ground"); else if (S.patternMode === "ground") setPatternMode("3d");
      syncPatternTabs();
    };
    $("#ground-k").innerHTML = Object.entries(A.GROUNDS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
    $("#ground-k").onchange = (e) => { d().ground.kind = e.target.value; A.commit(); drawPattern(); };
    $("#add-dir").onclick = () => {
      const els = d().elements.slice().sort((a, b) => a.x - b.x), last = els[els.length - 1], prev = els[els.length - 2];
      const gap = Math.max(last.x - prev.x, 0.1 * 299792.458 / d().f0);
      d().elements.push({ id: YS.newId(), type: "director", x: +(last.x + gap).toFixed(1), L: +(last.L * 0.985).toFixed(1), d: last.d, material: last.material });
      YS.renameElements(d().elements);
      A.commit();
      A.designChanged(true);
    };
    // the sweep's range and cursor
    A.bindNum($("#range-lo"), { get: () => S.range[0], min: 1, decimals: 2, set: (v, c) => setRange(0, v, c) });
    A.bindNum($("#range-hi"), { get: () => S.range[1], min: 1, decimals: 2, set: (v, c) => setRange(1, v, c) });
    $("#range-fit").onclick = () => { S.rangeAuto = true; A.autoRange(); $("#range-lo")._refresh(); $("#range-hi")._refresh(); A.requestSolve("full"); };
    A.bindNum($("#cursor-f"), { get: () => S.cursor, min: 1, decimals: 3, set: (v, c) => { S.cursor = v; drawSweep(); if (c) A.requestSolve("cursor"); } });
    $("#to-target").onclick = () => setCursor(d().f0);
    $("#to-valley").onclick = () => { if (S.rows) setCursor(+A.valleyOfRows(S.rows).f.toFixed(3)); };
    $("#pin").onclick = () => {
      if (S.pinned) { S.pinned = null; $("#pin").textContent = "Pin"; } else if (S.rows) { S.pinned = { name: d().name, rows: S.rows }; $("#pin").textContent = "Unpin"; A.toast("Pinned. Change the design to compare against it."); }
      drawSweep();
    };
    $("#table-toggle").onclick = () => { const t = $("#sweep-table"); t.hidden = !t.hidden; $("#table-toggle").textContent = t.hidden ? "Table" : "Chart only"; if (!t.hidden) fillTable(); drawSweep(); };
    $("#nec-check").onclick = runNec;
    $$("#pattern-seg button").forEach((b) => { b.onclick = () => setPatternMode(b.dataset.mode); });
    bindSweepPointer();
  }

  /** One end of the sweep, once it's typed in full: past the other end, it takes the other end along. */
  function setRange(i, v, commit) {
    if (!commit || v === S.range[i]) return;
    const wide = S.range[1] - S.range[0];
    S.range[i] = v;
    if (S.range[0] >= S.range[1]) S.range[1 - i] = i ? Math.max(1, v - wide) : v + wide;
    S.rangeAuto = false;
    $("#range-lo")._refresh(); $("#range-hi")._refresh();
    A.requestSolve("full");
  }

  function setCursor(f) {
    S.cursor = f;
    const inp = $("#cursor-f");
    if (inp) inp._refresh();
    drawSweep();
    A.requestSolve("cursor");
  }

  function bindSweepPointer() {
    const c = $("#sweep");
    let dragging = false;
    const at = (e) => {
      const r = c.getBoundingClientRect();
      return c._invX ? c._invX(e.clientX - r.left) : null;
    };
    c.addEventListener("pointerdown", (e) => {
      const f = at(e);
      if (f === null) return;
      dragging = true; c.setPointerCapture(e.pointerId);
      setCursor(+Math.min(S.range[1], Math.max(S.range[0], f)).toFixed(3));
    });
    c.addEventListener("pointermove", (e) => {
      const f = at(e);
      if (f === null || !S.rows) return;
      const fx = Math.min(S.range[1], Math.max(S.range[0], f));
      if (dragging) setCursor(+fx.toFixed(3));
      const row = (k) => A.interp(S.rows, fx, k);
      const zr = S.rows.map((r) => ({ f: r.f, r: r.z[0], x: r.z[1] })), G = gainIn(), gainAt = (rows) => `${A.interp(rows, fx, G.unit === "dBi" ? "gainDbi" : "gainDbd").toFixed(2)} ${G.unit}`;
      let html = `<b class="mono">${fx.toFixed(2)} MHz</b><br><span class="mono">SWR ${row("swr").toFixed(2)} · ${gainAt(S.rows)} · F/B ${row("fb").toFixed(1)} dB<br>${A.interp(zr, fx, "r").toFixed(1)} ${A.interp(zr, fx, "x") >= 0 ? "+" : "−"} j${Math.abs(A.interp(zr, fx, "x")).toFixed(1)} ohm</span>`;
      if (S.pinned) html += `<br><span class="mono">${esc(S.pinned.name)}: SWR ${A.interp(S.pinned.rows, fx, "swr").toFixed(2)} · ${gainAt(S.pinned.rows)}</span>`;
      A.showTip(html, e.clientX, e.clientY);
    });
    const up = () => { dragging = false; };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", () => A.hideTip());
  }

  /* ---------- the rod table ---------- */
  function renderRods() {
    const addDir = $("#add-dir"); if (addDir) addDir.hidden = YS.dipole.isDipole(S.design);   // a dipole is one rod
    const d = S.design, t = $("#rods");
    const sorted = d.elements.slice().sort((a, b) => a.x - b.x), at = document.activeElement;
    const held = t.contains(at) && at.dataset.f ? [at.closest("tr").dataset.id, at.dataset.f] : null;      // the box being used keeps the focus
    t.innerHTML = `<colgroup><col style="width:57px"><col style="width:55px"><col style="width:55px"><col style="width:48px"><col style="width:62px"><col style="width:15px"></colgroup><thead><tr><th>Rod</th><th>From R</th><th>Length</th><th>Dia.</th><th>Metal ${A.help("metal")}</th><th></th></tr></thead><tbody>` + sorted.map((e, i) => `
      <tr data-id="${e.id}">
        <td class="rod-name">${esc(e.name)}</td>
        <td><input class="num" data-f="x" aria-label="${esc(e.name)} position" inputmode="decimal" ${i === 0 ? "disabled" : ""}></td>
        <td><input class="num" data-f="L" aria-label="${esc(e.name)} length" inputmode="decimal"></td>
        <td><input class="num" data-f="d" aria-label="${esc(e.name)} diameter" inputmode="decimal"></td>
        <td><select class="sel" data-f="m" aria-label="${esc(e.name)} metal" style="min-height:26px;padding:1px 2px;font-size:12px">${Object.entries(METALS).map(([k, v]) => `<option value="${k}"${(e.material || d.material) === k ? " selected" : ""}>${v}</option>`).join("")}</select></td>
        <td>${e.type === "director" ? `<button class="x" aria-label="Remove ${esc(e.name)}" data-rm>×</button>` : ""}</td>
      </tr>`).join("") + "</tbody>";
    $$("tr[data-id]", t).forEach((tr) => {
      const e = d.elements.find((q) => q.id === tr.dataset.id);
      const live = (c) => { if (c) A.commit(); A.designChanged(false); drawLayout(); };
      A.bindNum($('[data-f="x"]', tr), { get: () => e.x, min: 0, decimals: 2, set: (v, c) => { e.x = v; if (c) { d.elements.sort((p, q) => p.x - q.x); YS.renameElements(d.elements); A.commit(); setTimeout(() => A.designChanged(true)); } else live(false); } });
      A.bindNum($('[data-f="L"]', tr), { get: () => e.L, min: 1, decimals: 2, set: (v, c) => { e.L = v; live(c); } });
      A.bindNum($('[data-f="d"]', tr), { get: () => e.d, min: 0.05, max: 200, decimals: 3, set: (v, c) => { e.d = v; live(c); } });
      $('[data-f="m"]', tr).onchange = (ev) => { e.material = ev.target.value; A.commit(); A.designChanged(false); };
      const rm = $("[data-rm]", tr);
      if (rm) rm.onclick = () => { d.elements = d.elements.filter((q) => q !== e); YS.renameElements(d.elements); A.commit(); A.designChanged(true); };
      tr.addEventListener("pointerenter", () => { if (layout) layout.setHot(e.id); tr.classList.add("hot"); });
      tr.addEventListener("pointerleave", () => { if (layout) layout.setHot(null); tr.classList.remove("hot"); });
      if (held && held[0] === e.id) { const q = $(`[data-f="${held[1]}"]`, tr); if (q) { q.focus({ preventScroll: true }); if (q.select) q.select(); } }
    });
    boomNote();
  }
  function boomNote() {
    const b = YS.boomLength(S.design), n = $("#boom-note"), lam = 299792.458 / S.design.f0;
    const d = S.design;
    const sl = YS.dipole.isSleeve(d) ? YS.dipole.halves(d) : null;
    const co = YS.dipole.isCollinear(d) ? d.elements[0].colin : null;
    if (n && co) n.textContent = `${co.sections.length} sections above the feed (${co.sections.map((v) => v.toFixed(1)).join(", ")} mm), stubs ${co.stub.length.toFixed(1)} mm, sleeve ${sl.low.toFixed(1)} mm below · ${(d.elements[0].L / 1000).toFixed(3)} m tip to tip`;
    else if (n && sl) n.textContent = `Rod ${sl.up.toFixed(1)} mm above the feed, sleeve ${sl.low.toFixed(1)} mm below it (${(d.elements[0].sleeve.d).toFixed(2)} mm tube) · ${(d.elements[0].L / lam).toFixed(3)} wavelengths tip to tip`;
    else if (n && YS.dipole.isDipole(d)) n.textContent = `${d.elements[0].L.toFixed(1)} mm tip to tip · ${(d.elements[0].L / lam).toFixed(3)} wavelengths${d.mast.on ? ` · ${Math.round(d.mast.behind)} mm from the mast (${(d.mast.behind / lam).toFixed(2)} wavelengths)` : ""}`;
    else if (n) n.textContent = `Boom ${b.toFixed(1)} mm · ${(b / lam).toFixed(2)} wavelengths`;
  }

  /** What the coax's leads in the gap add at the target. */
  function syncWire() {
    const d = S.design, on = d.feedWire > 0, driven = d.elements.find((e) => e.type === "driven");
    $("#wire-on").checked = on;
    $("#wire-fields").hidden = !on;
    const x = driven ? YS.feedWireX(d, driven.d / 2) * d.f0 : 0;
    $("#wire-note").textContent = on ? `+${x.toFixed(1)} ohm in series` : "";
    const pin = !!(d.hairpin && d.hairpin.length > 0), coil = pin || d.coil > 0;
    $("#coil-on").checked = coil;
    $("#coil-fields").hidden = !coil;
    $("#coil-kind").value = pin ? "hairpin" : "coil";
    $("#coil-nh-f").hidden = pin;
    ["#hp-len-f", "#hp-sp-f", "#hp-d-f"].forEach((id) => { $(id).hidden = !pin; });
    // the numbers too: a design opened or sized elsewhere (a dipole's match) brings its own
    ["#hp-len", "#hp-sp", "#hp-d", "#coil-nh", "#cap-pf"].forEach((id) => { const i = $(id); if (i && i._refresh && document.activeElement !== i) i._refresh(); });
    const xs = coil ? YS.shuntX(YS.matchOf(d) || {}, d.f0) : 0;
    $("#coil-note").textContent = coil ? `${xs.toFixed(0)} ohm across the feed${pin ? `, like ${(xs / (2 * Math.PI * d.f0 * 1e-3)).toFixed(1)} nH` : ""}` : "";
    const cap = d.seriesC > 0;
    $("#cap-on").checked = cap;
    $("#cap-fields").hidden = !cap;
    $("#cap-note").textContent = cap ? `${(1e6 / (2 * Math.PI * d.f0 * d.seriesC)).toFixed(0)} ohm in series` : "";
    const st = d.seriesStub && d.seriesStub.length > 0 ? d.seriesStub : null;
    $("#stub-on").checked = !!st;
    $("#stub-fields").hidden = !st;
    if (st) { $("#stub-cable").value = st.cable; const x = -YS.stubX(st, d.f0); $("#stub-note").textContent = `${x.toFixed(0)} ohm in series, like ${(1e6 / (2 * Math.PI * d.f0 * x)).toFixed(2)} pF`; }
    if (document.activeElement !== $("#stub-len")) $("#stub-len")._refresh();
  }

  /** A row for each rod: off center, then each tip, along the boom and across it. */
  const BEND_KEYS = [["shift", "Off center"], ["topF", "Top, forward"], ["topS", "Top, side"], ["botF", "Bottom, forward"], ["botS", "Bottom, side"]];
  function renderBends() {
    const d = S.design, t = $("#bends");
    const sorted = d.elements.slice().sort((a, b) => a.x - b.x);
    t.innerHTML = `<thead><tr><th>Rod</th>${BEND_KEYS.map(([, h]) => `<th style="white-space:normal;line-height:1.15;vertical-align:bottom">${h.replace(", ", "<br>").replace("forward", "fwd")}</th>`).join("")}</tr></thead><tbody>${sorted.map((e) => `<tr><td class="rod-name">${esc(e.name)}</td>${BEND_KEYS.map(([k, h]) => `<td><input class="num" data-rod="${e.id}" data-k="${k}" inputmode="text" aria-label="${esc(e.name)}: ${h}"></td>`).join("")}</tr>`).join("")}</tbody>`;
    $$("input", t).forEach((i) => {
      const id = i.dataset.rod, k = i.dataset.k, rod = () => S.design.elements.find((q) => q.id === id);
      A.bindNum(i, { get: () => { const e = rod(); return e && e.bend && e.bend[k] ? e.bend[k] : 0; }, min: -500, max: 500, decimals: 1,
        parse: (s) => (s.trim() === "" ? 0 : A.parseLen(s)),
        set: (v, c) => {
          const e = rod();
          if (!e) return;
          const b = Object.assign({}, e.bend);
          if (v) b[k] = v; else delete b[k];
          if (Object.keys(b).length) e.bend = b; else delete e.bend;
          bendNote();
          drawLayout();
          if (c) A.commit();
          A.designChanged(false);
        } });
    });
    bendNote();
  }
  function bendNote() {
    const d = S.design, n = $("#bend-note");
    if (!n) return;
    const any = YS.isCrooked(YS.toSolver(d));
    if (any) $("#bend-more").open = true;
    n.innerHTML = any
      ? `<span class="pill warn">Rods not straight</span> Using the general solver, which takes longer. Designing and polishing treat rods as straight, and the NEC and YagiCAD files do too.`
      : "All straight and centered. Tune my antenna can suggest bends, and Build check can add random ones.";
  }

  function syncForm() {
    const d = S.design;
    ["#f0", "#band-lo", "#band-hi", "#gap", "#z0", "#mast-d", "#mast-b", "#mast-l", "#ground-h", "#range-lo", "#range-hi", "#cursor-f"].forEach((q) => { const i = $(q); if (i && i._refresh && document.activeElement !== i) i._refresh(); });
    $("#pol").value = d.polarization;
    $("#endcap").checked = d.endCap !== false;
    $("#mast-on").checked = d.mast.on;
    $("#mast-on").closest("label").hidden = YS.dipole.isSleeve(d);      // a sleeve dipole stands on top: nothing beside it
    $("#mast-fields").hidden = !d.mast.on;
    $("#ground-on").checked = d.ground.on;
    $("#ground-fields").hidden = !d.ground.on;
    $("#ground-k").value = d.ground.kind;
    $("#design-notes").textContent = d.notes || "";
    syncPatternTabs();
    A.radio.renderCard();
    syncWire();
    if ($("#bends").contains(document.activeElement)) bendNote(); else renderBends();      // never made again from under the box being typed in: "12.5" there gave 1
  }

  function syncRodsValues() {
    $$("#rods input.num").forEach((i) => { if (i._refresh && document.activeElement !== i) i._refresh(); });
    boomNote();
  }

  /* ---------- drawing ---------- */
  function drawLayout() {
    if (layout) layout.set(S.design, S.detail && S.detail.metrics);
  }

  /* An all-round antenna's gain is given in dBi, as in its figures; a beam's in dBd. nec2++'s readings come in dBd. */
  const gainIn = () => (YS.dipole.isDipole(S.design) ? { unit: "dBi", of: (r) => (r.gainDbi === undefined ? r.gainDbd + 2.15 : r.gainDbi) } : { unit: "dBd", of: (r) => r.gainDbd });

  function drawSweep() {
    if (!S.rows || !$("#sweep")) return;
    const T = YS.tokens(), rows = S.rows, d = S.design;
    const G = gainIn(), series = (key, color, src, name, width) => ({ name, color, width, pts: src.map((r) => [r.f, key === "gain" ? G.of(r) : r[key]]) });
    const pinned = (key) => (S.pinned ? [series(key, T.pin, S.pinned.rows, S.pinned.name)] : []);
    const nec = (key) => (S.nec ? [series(key, T.s3, S.nec, "nec2++")] : []);
    const v = A.valleyOfRows(rows);
    const maxSwr = Math.min(5, Math.max(3, 1.1 * Math.min(5, Math.max.apply(null, rows.map((r) => Math.min(r.swr, 5))))));
    YS.drawSweep($("#sweep"), {
      xr: S.range, band: d.band, target: d.f0, targetLabel: "", cursor: S.cursor,
      rows: [
        { key: "swr", title: "SWR", yr: [1, maxSwr], ticks: maxSwr > 3.5 ? [1, 2, 3, 4, 5] : [1, 1.5, 2, 2.5, 3], note: `valley ${v.f.toFixed(1)} MHz at ${v.swr.toFixed(2)}`, refs: [{ v: 1.5, color: T.good, dash: [5, 4] }], series: [...pinned("swr"), ...nec("swr"), series("swr", T.s1, rows, d.name)] },
        { key: "gain", title: `${YS.dipole.isDipole(d) && d.mast.on ? "Gain away from the mast" : "Gain"}, ${G.unit}`, series: [...pinned("gain"), ...nec("gain"), series("gain", T.s1, rows, d.name)], minPad: 0.2 },
        { key: "fb", title: YS.dipole.isDipole(d) ? "Away from the mast over toward it, dB" : "Front-to-back, dB", floor: 0, series: [...pinned("fb"), ...nec("fb"), series("fb", T.s1, rows, d.name)], minPad: 1 },
      ],
    });
    const items = [`<span><i style="background:${T.s1}"></i>${esc(d.name)}</span>`];
    if (S.pinned) items.push(`<span><i style="background:${T.pin}"></i>Pinned: ${esc(S.pinned.name)}</span>`);
    if (S.nec) items.push(`<span><i style="background:${T.s3}"></i>nec2++, 31 segments</span>`);
    $("#sweep-legend").innerHTML = items.join("");
    if (!$("#sweep-table").hidden) fillTable();
  }

  function fillTable() {
    if (!S.rows) return;
    const every = Math.max(1, Math.round(S.rows.length / 40));
    $("#sweep-table").innerHTML = `<table class="tbl"><thead><tr><th>MHz</th><th>SWR</th><th>Gain, ${gainIn().unit}</th><th>F/B, dB</th><th>R, ohm</th><th>X, ohm</th></tr></thead><tbody>` +
      S.rows.filter((_, i) => i % every === 0).map((r) => `<tr><td style="font-family:var(--mono)">${r.f.toFixed(2)}</td><td>${fmt(r.swr, 2)}</td><td>${fmt(gainIn().of(r), 2)}</td><td>${fmt(r.fb, 1)}</td><td>${fmt(r.z[0], 1)}</td><td>${fmt(r.z[1], 1)}</td></tr>`).join("") + "</tbody></table>";
  }

  function kpi(key, label, value, unit, sub, help) {
    return `<div class="kpi" data-k="${key}"><div class="k">${label} ${help ? A.help(help) : ""}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ""}</div><div class="sub">${sub || "&nbsp;"}</div></div>`;
  }

  function drawKpis() {
    if (!S.detail) return;
    const m = S.detail.metrics, [cls, word] = A.swrClass(m.swr);
    const signX = m.z[1] >= 0 ? "+" : "−";
    const rl = -20 * Math.log10(Math.abs((m.swr - 1) / (m.swr + 1)) || 1e-6);
    const lossMis = -10 * Math.log10(1 - Math.pow((m.swr - 1) / (m.swr + 1), 2));
    const lossOhm = -10 * Math.log10(Math.max(m.efficiency, 1e-6));
    const R = YS.dipole.isDipole(S.design) ? YS.dipole.roundness(m) : null;
    if (R) {
      // a vertical dipole: all round, so its figures are round it, and up and down
      const mast = S.design.mast.on;
      $("#kpis").innerHTML =
        kpi("swr", "SWR", fmt(m.swr, 2), "", `<span class="pill ${cls}">${word}</span> · ${fmt(lossMis, 2)} dB lost`, "swr") +
        kpi("gain", "Strongest", fmt(R.max, 2), "dBi", `Weakest ${fmt(R.min, 2)} dBi`, "gain") +
        kpi("fb", "Round it", fmt(R.ripple, 1), "dB", mast ? `Away from the mast ${fmt(R.away, 1)}, toward it ${fmt(R.toward, 1)} dBi` : "Strongest to weakest", "round") +
        kpi("z", "Feed impedance", `${fmt(m.z[0], 1)} ${signX} j${fmt(Math.abs(m.z[1]), 1)}`, "Ω", `Return loss ${fmt(rl, 1)} dB`, "z") +
        kpi("bw", "Up and down", `${fmt(m.bwE, 0)}°`, "", "Half-power beamwidth, along the rod", "bw") +
        kpi("eff", "Efficiency", fmt(m.efficiency * 100, 1), "%", `${fmt(lossOhm, 2)} dB lost in the metal`, "eff");
      return;
    }
    $("#kpis").innerHTML =
      kpi("swr", "SWR", fmt(m.swr, 2), "", `<span class="pill ${cls}">${word}</span> · ${fmt(lossMis, 2)} dB lost`, "swr") +
      kpi("gain", "Gain", fmt(m.gainDbd, 2), "dBd", `${fmt(m.gainDbi, 2)} dBi`, "gain") +
      kpi("fb", "Front-to-back", fmt(m.fb, 1), "dB", `Front-to-rear ${fmt(m.fr, 1)} dB ${A.help("fr")}`, "fb") +
      kpi("z", "Feed impedance", `${fmt(m.z[0], 1)} ${signX} j${fmt(Math.abs(m.z[1]), 1)}`, "Ω", `Return loss ${fmt(rl, 1)} dB`, "z") +
      kpi("bw", "Beamwidth", `${fmt(m.bwH, 0)}° × ${fmt(m.bwE, 0)}°`, "", S.design.polarization === "vertical" ? "Across × along the rods" : "Across × along the rods", "bw") +
      kpi("eff", "Efficiency", fmt(m.efficiency * 100, 1), "%", `${fmt(lossOhm, 2)} dB lost in the metal`, "eff");
  }

  function drawInsight() {
    if (!S.rows) return;
    const d = S.design, v = A.valleyOfRows(S.rows), at = A.interp(S.rows, d.f0, "swr"), [cls, word] = A.swrClass(at);
    const off = v.f - d.f0, win = A.swrWindow(S.rows, 1.5);
    const bandRows = S.rows.filter((r) => r.f >= d.band[0] && r.f <= d.band[1]);
    const worstG = bandRows.length ? Math.min.apply(null, bandRows.map((r) => r.gainDbd)) : NaN;
    const onTarget = Math.abs(off) < 0.003 * d.f0;
    let tip;
    const dip = YS.dipole.isDipole(d);
    if (dip) tip = onTarget ? "The valley sits on your target." : `A ${off > 0 ? "longer" : "shorter"} dipole moves the valley ${off > 0 ? "down" : "up"}, about 5 MHz per mm; a ${off > 0 ? "shorter" : "longer"} hairpin moves it the same way, about 2 MHz per mm.`;
    else if (onTarget) tip = v.swr > 1.25 ? "The valley is on target but shallow. The driven element sets its depth." : "The valley sits on your target.";
    else tip = `${off > 0 ? "Longer" : "Shorter"} directors move the valley ${off > 0 ? "down" : "up"}. The driven element barely moves it. ${A.help("valley")}`;
    $("#insight").innerHTML =
      `<span><b>${fmt(at, 2)}</b> SWR at ${fmt(d.f0, 3)} MHz <span class="pill ${cls}">${word}</span></span>` +
      `<span>Valley at <b>${fmt(v.f, 1)} MHz</b>${onTarget ? "" : `, ${fmt(Math.abs(off), 1)} MHz ${off > 0 ? "above" : "below"} target`}</span>` +
      (win ? `<span>SWR under 1.5 from ${fmt(win[0], 0)} to ${fmt(win[1], 0)} MHz</span>` : `<span>SWR never under 1.5 in this sweep</span>`) +
      (isFinite(worstG) && !dip ? `<span>${fmt(worstG, 2)} dBd or better across the band</span>` : "") +
      `<span class="tip">${tip}</span>`;
  }

  function drawSmith() {
    if (!S.rows || !$("#smith")) return;
    const T = YS.tokens(), d = S.design, z0 = d.z0;
    const gam = (r) => YS.gammaOf(r.z, z0);
    const traces = [];
    if (S.pinned) traces.push({ name: S.pinned.name, color: T.pin, pts: S.pinned.rows.map(gam) });
    if (S.nec) traces.push({ name: "nec2++", color: T.s3, pts: S.nec.map(gam) });
    const inBand = S.rows.filter((r) => r.f >= d.band[0] && r.f <= d.band[1]);
    traces.push({ name: d.name, color: T.s1, pts: S.rows.map(gam), marks: inBand.length ? [{ g: gam(inBand[0]) }, { g: gam(inBand[inBand.length - 1]) }] : [] });
    YS.drawSmith($("#smith"), traces, S.detail ? YS.gammaOf(S.detail.metrics.z, z0) : null);
  }

  function syncPatternTabs() {
    const on = S.design.ground.on;
    $("#ground-tab").hidden = !on;
    if (!on && S.patternMode === "ground") S.patternMode = "3d";
    $$("#pattern-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.patternMode)));
    $("#pattern-3d").hidden = S.patternMode !== "3d";
    $("#pattern-size").hidden = S.patternMode !== "3d";
    $$("#pattern-size button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === (S.patternSize || "power"))));
    $("#pattern-polar").hidden = S.patternMode !== "polar";
    $("#pattern-ground").hidden = S.patternMode !== "ground";
  }
  function setPatternMode(m) { S.patternMode = m; syncPatternTabs(); drawPattern(); }

  function drawPattern() {
    if (!S.detail) return;
    const T = YS.tokens(), m = S.detail.metrics, d = S.design;
    if (S.patternMode === "3d") {
      if (view3d && view3d.gl) {
        view3d.sizeBy = S.patternSize || "power";
        view3d.update(d, m, S.detail.pattern, colors());
        $("#beam-key i").style.background = YS.View3D.legend(T.panel);
        $("#beam-peak").textContent = `${fmt(view3d.peak, 1)} dBi`;
        $("#gl-note").textContent = (view3d.sizeBy === "db" ? "Drawn in dB, down to 30 dB below the peak, so weak lobes look bigger than they are." : "Drawn by power: a lobe 3 dB down is drawn half as long.")
          + " The steady line round it is where it's half as strong (−3 dB), and the waves show which way it sends. Orange rods carry the most current.";
      } else {
        $("#beam-key").hidden = true;
        $("#gl-note").textContent = "3D needs WebGL, which this browser has turned off. The Cuts view shows the same pattern.";
      }
    } else if (S.patternMode === "polar") {
      const v = d.polarization === "vertical";
      const ref = m.gainDbi;
      YS.drawPolar($("#polar-h"), { title: v ? "Azimuth, from above" : "Elevation, from the side", ref, series: [{ name: "H", color: T.s1, angles: m.cuts.angles, db: m.cuts.h }] });
      YS.drawPolar($("#polar-e"), { title: v ? "Elevation, from the side" : "Azimuth, from above", ref, series: [{ name: "E", color: T.s1, angles: m.cuts.angles, db: m.cuts.e }] });
    } else if (d.ground.on && m.fieldCuts) {
      const g = A.overGround(m, d);
      YS.drawPolar($("#polar-g"), { title: "Elevation over ground, dBi", half: true, ref: Math.ceil(g.peak), series: [{ name: "Over ground", color: T.s1, angles: g.angles, db: g.db }] });
      const el = g.takeoff > 90 ? 180 - g.takeoff : g.takeoff;
      $("#ground-note").textContent = `Peak ${fmt(g.peak, 1)} dBi at ${el}° above the horizon, at ${fmt(d.ground.height / 1000, 1)} m. Forward is to the right.`;
    }
  }

  function refreshAll() {
    A.radio.update();
    drawLayout(); drawSweep(); drawKpis(); drawInsight(); drawSmith(); drawPattern();
  }

  async function runNec() {
    const btn = $("#nec-check");
    btn.disabled = true;
    try {
      const fs = [];
      const n = 41;
      for (let i = 0; i < n; i++) fs.push(S.range[0] + (S.range[1] - S.range[0]) * i / (n - 1));
      const deck = YS.necDeck(S.design, { freqs: fs });
      const res = await fetch("/api/nec2", { method: "POST", body: deck });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      S.nec = j.rows.map((r) => ({ f: r.f, z: r.z, swr: YS.swrOf(r.z[0], r.z[1], S.design.z0), gainDbd: r.gain_dbd, fb: r.fb }));
      drawSweep(); drawSmith();
      A.toast("nec2++ added. On thick rods it is only as good as its segment count.");
    } catch (e) {
      A.toast("nec2++ didn't run: " + e.message);
    }
    btn.disabled = false;
  }

  A.views.design = {
    mount(host) {
      host.innerHTML = template() + `<div id="plan-host" class="plan-host" hidden></div>`;
      bindForm();
      A.mountPlan($("#plan-host"));
      A.bindPlanCards();
      layout = new YS.Layout2D($("#layout"), {
        onChange: (id, patch, final) => {
          const e = S.design.elements.find((q) => q.id === id);
          Object.assign(e, patch);
          if (final) A.commit();
          syncRodsValues();
          drawLayout();
          A.designChanged(false);
        },
        onHover: (id) => { $$("#rods tr").forEach((t) => t.classList.toggle("hot", t.dataset.id === id)); },
      });
      view3d = new YS.View3D($("#gl"));
      $$("#pattern-size button").forEach((b) => { b.onclick = () => { S.patternSize = b.dataset.s; syncPatternTabs(); drawPattern(); }; });
      const ro = new ResizeObserver(() => { drawSweep(); drawSmith(); if (S.patternMode !== "3d") drawPattern(); });
      ro.observe($("#sweep-box"));
      ro.observe($("#smith"));
      $("#nec-check").hidden = !S.server;
      inited = true;
    },
    show() { renderRods(); syncForm(); refreshAll(); A.plan.setStage(A.planStage()); },
    refreshDesign(full) { if (!inited) return; if (full) renderRods(); else syncRodsValues(); syncForm(); drawLayout(); A.plan.refresh(); },
    refreshResults() { refreshAll(); A.renderPlanCards(); },
    retheme() { refreshAll(); A.plan.retheme(); },
    /** Draws another design in the drawing, as a polish goes on; null goes back to the one open. */
    preview(d) { if (layout) layout.set(d || S.design, d ? null : S.detail && S.detail.metrics); },
    showNecButton() { const b = $("#nec-check"); if (b) b.hidden = !S.server; },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
