/*
 * Yagi Studio app, part 5: the toolbar, routing between the views, opening and saving designs, and
 * starting up.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;

  // Quick Build (src/app-quick.js) first, so it's one tap from anywhere in the studio (the owner, 2026-12-03)
  const TABS = [["quick", "Quick Build"], ["design", "Design"], ["check", "Build check"], ["cut", "Cut list"], ["print", "3D print"], ["tune", "Tune my antenna"]];
  const mounted = {};

  function renderTop() {
    $("#tabs").innerHTML = TABS.map(([k, v]) => `<button role="tab" data-v="${k}" aria-selected="${S.view === k}"${k === "quick" ? ' class="tab-quick"' : ""}>${v}</button>`).join("");
    $$("#tabs button").forEach((b) => { b.onclick = () => A.go(b.dataset.v); });
  }

  /** Shows a view, building it the first time. */
  A.go = (view) => {
    if (!TABS.some((t) => t[0] === view)) view = "design";       // Optimize is part of Design now, so an old #optimize link lands there
    S.view = view;
    $("#app").dataset.view = view;      // Quick Build hides the open design's name and tools, which aren't about it
    // a two-beam Yagi (src/app-twobeam.js) and a Moxon (src/app-moxon.js) have a screen of their own on each tab, in a host
    // beside the tab's own (host-tb-*, host-mx-*)
    const tb = A.ownView(view), pre = A.KIND_HOST[A.kind()];
    TABS.forEach(([k]) => {
      const host = $("#host-" + k);
      host.hidden = k !== view || !!tb;
      if (k === view && !tb && !mounted[k]) {
        A.views[k].mount(host);
        mounted[k] = true;
      }
      for (const p of Object.values(A.KIND_HOST)) {
        let th = $(`#host-${p}-${k}`);
        const mine = !!tb && p === pre && k === view;
        if (!th && mine) { th = document.createElement("div"); th.id = `host-${p}-${k}`; host.after(th); }
        if (th) th.hidden = !mine;
        if (mine && !mounted[`${p}-${k}`]) { tb.mount(th); mounted[`${p}-${k}`] = true; }
      }
    });
    renderTop();
    A.storage.write({ view });
    try { if (location.hash !== "#" + view) history.replaceState(null, "", "#" + view); } catch (e) { /* some frames refuse */ }
    (tb || A.views[view]).show();
    A.ready = true;
  };

  A.renderChrome = () => {
    const n = $("#design-name");
    if (document.activeElement !== n) n.value = S.design.name;
    document.title = "Yagi Studio";
  };

  const PRESET_INFO = [
    ["duvyagi", "DuvYagi 10 dBd", "6 rods, 910 MHz, built and tuned, with its measured lengths and cable"],
    ["duvyagi8", "DuvYagi 8 dBd", "5 rods, 910 MHz, a shorter boom, two built and tested"],
    ["duvyagi1", "DuvYagi first prototype", "6 rods, 910 MHz, the first build, with photos of its VNA readings"],
    ["gcarc", "GCARC 915 MHz", "5 rods of 1/16 in brass, the classic window Yagi"],
    ["ism915", "915 MHz starter", "5 rods, not yet optimized"],
    ["eu868", "869 MHz starter", "6 rods, for EU MeshCore and LoRa, not yet optimized"],
    ["two", "2 m starter", "5 rods, 146 MHz, not yet optimized"],
    ["seventy", "70 cm starter", "7 rods, 435 MHz, not yet optimized"],
    ["ghz", "23 cm starter", "10 rods, 1296 MHz, not yet optimized"],
  ];

  /* Saved designs live in this browser and, on the hosted page, in the person's private storage too,
     so a design saved on a PC opens on the phone beside the antenna. It connects on the first Open
     or Save rather than at load, so nothing is asked of anyone just for looking at the page. */
  let cloud = null, cloudTried = false, cloudDocs = {};
  async function connectCloud() {
    if (cloudTried) return cloud;
    cloudTried = true;
    const [db, user] = await Promise.all([A.capability("db"), A.capability("user")]);
    if (!db || !user) return null;
    try {
      const id = await user.id();
      if (id) cloud = db.collection("data/users/" + id);
    } catch (e) { cloud = null; }
    return cloud;
  }
  async function refreshCloud() {
    if (!(await connectCloud())) return;
    try {
      const snap = await cloud.get();
      cloudDocs = {};
      for (const doc of snap.docs) {
        const v = doc.data();
        if (v && v.name && v.json) cloudDocs[v.name] = { docId: doc.id, design: JSON.parse(v.json) };
      }
    } catch (e) { /* storage unavailable: the browser's own copy still works */ }
  }
  const cloudId = (name) => "d" + Array.from(new TextEncoder().encode(name)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 120);

  function saved() {
    const out = Object.assign({}, A.storage.read().library || {});
    for (const [n, v] of Object.entries(cloudDocs)) out[n] = v.design;
    return out;
  }
  async function saveDesign() {
    const lib = A.storage.read().library || {};
    lib[S.design.name] = S.design;
    A.storage.write({ library: lib });
    let where = "in this browser";
    if (await connectCloud()) {
      try {
        const id = cloudId(S.design.name);
        await cloud.doc(id).set({ name: S.design.name, json: JSON.stringify(S.design) });
        cloudDocs[S.design.name] = { docId: id, design: JSON.parse(JSON.stringify(S.design)) };
        where = "to your account, so it opens on your other devices too";
      } catch (e) { where = "in this browser, because your account storage didn't answer"; }
    }
    A.toast(`Saved "${S.design.name}" ${where}.`);
  }
  /** Save asks for the name, filled in with the design's, so a design can be kept under a name of your own (the owner, 2026-11-08). */
  function saveAs() {
    const names = Object.keys(saved());
    A.modal(`<h2>Save this design</h2>
      <p>It's kept in this app, under Open. To save a file you can share, use the Cut list's files.</p>
      <div class="field"><label for="save-name">Name</label><input class="txt-in" id="save-name" maxlength="80" autocomplete="off"></div>
      <p class="note" id="save-note" style="margin-top:6px"></p>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="save-go">Save</button><button class="btn" id="save-no">Cancel</button></div>`, (b, close) => {
      const input = $("#save-name", b), note = $("#save-note", b), go = $("#save-go", b);
      input.value = S.design.name;
      const check = () => {
        const n = input.value.trim();
        go.disabled = !n;
        note.textContent = !n ? "Give it a name." : n !== S.design.name && names.includes(n) ? `There's already a design saved as "${n}". Saving replaces it.` : n === S.design.name && names.includes(n) ? "This updates the copy saved under this name." : "";
        go.textContent = n && names.includes(n) ? "Replace it" : "Save";
      };
      input.oninput = check;
      input.onkeydown = (e) => { if (e.key === "Enter" && !go.disabled) go.click(); };
      $("#save-no", b).onclick = close;
      go.onclick = async () => {
        const n = input.value.trim();
        if (!n) return;
        if (n !== S.design.name) { S.design.name = n; A.renderChrome(); A.commit(); }
        close();
        await saveDesign();
      };
      check();
      input.focus(); input.select();
    });
  }

  async function deleteSaved(name) {
    const lib = A.storage.read().library || {};
    delete lib[name];
    A.storage.write({ library: lib });
    if (cloudDocs[name] && cloud) {
      try { await cloud.doc(cloudDocs[name].docId).delete(); } catch (e) { /* it stays until storage answers */ }
      delete cloudDocs[name];
    }
    A.toast(`Removed "${name}".`);
  }

  async function openMenu(btn) {
    await refreshCloud();
    const lib = saved(), names = Object.keys(lib).sort();
    A.menu(btn, `
      <h3>Start from</h3>
      ${PRESET_INFO.map(([k, t, s]) => `<button data-preset="${k}">${esc(t)}<small>${esc(s)}</small></button>`).join("")}
      <button data-new>New design…<small>A starting design for your band, rods and rod sizes</small></button>
      <h3>Your saved designs</h3>
      ${names.length ? names.map((n) => `<div style="display:flex"><button data-saved="${esc(n)}">${esc(n)}</button><button data-del="${esc(n)}" aria-label="Remove ${esc(n)}" style="width:32px;text-align:center;color:var(--muted)">×</button></div>`).join("") : `<button disabled><small>Nothing saved yet. Use Save to keep a design.</small></button>`}
      <h3>From a file</h3>
      <button data-import>Import a file…<small>Yagi Studio .json, NEC deck or YagiCAD .YC6</small></button>
      <button data-paste>Paste a design…<small>Text from any of those files</small></button>`, (m, close) => {
      $$("[data-preset]", m).forEach((b) => {
        b.onclick = () => {
          close();
          const d = YS.PRESETS[b.dataset.preset]();
          A.loadDesign(d, true);
          if (b.dataset.preset === "duvyagi1") withExampleReadings();
          A.go(S.view);
        };
      });
      $$("[data-saved]", m).forEach((b) => { b.onclick = () => { close(); A.loadDesign(YS.makeDesign(saved()[b.dataset.saved]), true); A.go(S.view); }; });
      $$("[data-del]", m).forEach((b) => { b.onclick = () => { close(); deleteSaved(b.dataset.del); }; });
      $("[data-new]", m).onclick = () => { close(); newDesignDialog(); };
      $("[data-import]", m).onclick = () => { close(); A.pickFile(".json,.nec,.yc6,.YC6,.txt", importInto); };
      $("[data-paste]", m).onclick = () => {
        close();
        A.modal(`<h2>Paste a design</h2><p>Paste a Yagi Studio JSON file, a repo design JSON, a NEC deck or a YagiCAD file.</p>
          <textarea class="txt" id="paste-box" spellcheck="false" aria-label="Design text"></textarea>
          <p class="note" id="paste-err"></p>
          <div class="row" style="margin-top:8px"><button class="btn primary" id="paste-go">Open it</button><button class="btn" id="paste-no">Cancel</button></div>`, (b, cl) => {
          $("#paste-box", b).focus();
          $("#paste-no", b).onclick = cl;
          $("#paste-go", b).onclick = () => {
            try { A.loadDesign(YS.importText($("#paste-box", b).value, "Pasted"), true); cl(); A.go(S.view); } catch (e) { $("#paste-err", b).textContent = e.message; }
          };
        });
      };
    });
  }

  function importInto(text, name) {
    try { A.loadDesign(YS.importText(text, name), true); A.go(S.view); A.toast("Opened " + name); } catch (e) { A.toast(e.message); }
  }

  /**
   * New design: first what kind of antenna, as each kind has its own path through the tabs (the owner's wish, 2026-11-17).
   * The vertical dipoles (on an arm, the sleeve dipole, the collinear) haven't been built, so they sit in an experimental zone
   * and open only once the person says they understand that (the owner's wish, 2026-11-19).
   */
  function newDesignDialog() {
    A.modal(`<h2>What are you building?</h2>
      <p>Each kind has its own screens on every tab, with only what's about it. You can start the other kind here any time.</p>
      <div class="kind-pick">
        <button class="btn kind-card" id="k-yagi"><b>A Yagi</b><span>A beam: its gain goes one way, so you aim it. For a far node, a hilltop, a link.</span><span class="pill good">Built and tuned</span></button>
      </div>
      <div class="exp-zone">
        <h3><span class="exp-badge">Experimental</span> Not built or tested yet</h3>
        <p>These are designed and checked on the computer only: none has been built, printed or swept. The model may be wrong about them, and their parts may not fit. Sweep anything you build before you trust it.</p>
        <label class="check"><input type="checkbox" id="k-ok"> I understand this is untested</label>
        <div class="kind-pick">
          <button class="btn kind-card" id="k-dipole" disabled><b>A vertical dipole</b><span>All round, about 2 dBi, nothing to aim. For a node that talks to neighbours on every side. On an arm from the mast, or on top as a sleeve dipole or a collinear.</span></button>
          <button class="btn kind-card" id="k-twobeam" disabled><b>A two-beam Yagi</b><span>Two beams from one node, 180 to 75 degrees apart, about 7 to 8 dBd each, to link two places. One hub, two arms, on the DuvYagi's mast clamp.</span></button>
          <button class="btn kind-card" id="k-moxon" disabled><b>A Moxon</b><span>A small beam of two bent rods, about 6 dBi, with a deep null behind and a feed close to 50 ohm. 120 mm tall and 45 mm deep: of 1/8 in brass rod on a short boom, or of copper wire in a printed frame.</span></button>
        </div>
      </div>
      <div class="row" style="margin-top:8px"><button class="btn" id="k-no">Cancel</button></div>`, (b, close) => {
      $("#k-no", b).onclick = close;
      $("#k-ok", b).onchange = (e) => { ["#k-dipole", "#k-twobeam", "#k-moxon"].forEach((q) => { $(q, b).disabled = !e.target.checked; }); };
      // then which network, so the new design starts on its frequency (the owner, 2026-11-27)
      $("#k-yagi", b).onclick = () => { close(); A.radio.choose(newYagiDialog); };
      $("#k-dipole", b).onclick = () => { close(); A.radio.choose(newDipole); };
      $("#k-twobeam", b).onclick = () => { close(); A.radio.choose(A.newTwoBeam); };      // src/app-twobeam.js
      $("#k-moxon", b).onclick = () => { close(); A.radio.choose(A.newMoxon); };      // src/app-moxon.js
    });
  }

  const bandAround = (f) => [Math.round(f * 0.992 * 1000) / 1000, Math.round(f * 1.008 * 1000) / 1000];   // as startingDesign's

  /** A vertical dipole at the chosen network's frequency, its rod and match not yet sized: its start screen does that. */
  function newDipole(radio) {
    const f0 = radio.f, lam = 299792.458 / f0;
    const made = YS.dipole.blank({ f0, band: bandAround(f0), radio, d: 3.175, material: "brass", gap: S.design.gap || 3, mast: { on: true, d: 42, behind: 250, length: 2000 } });
    made.name = `Vertical dipole, ${Math.round(f0)} MHz`;
    made.elements[0].L = Math.round(0.47 * lam * 10) / 10;
    A.loadDesign(made, true);
    A.showStage("goals");
  }

  /**
   * The new Yagi's rods, at the network's frequency. The rods start as every DuvYagi was built: 3.00 mm aluminum, with a
   * 1/8 in (3.175 mm) brass driven element, which takes solder (the owner, 2026-11-27).
   */
  const NEW_RODS = { d: 3.0, material: "aluminium", drivenD: 3.175, drivenMaterial: "brass", count: 6 };
  function newYagiDialog(radio) {
    const metals = (sel) => [["aluminium", "Aluminum"], ["brass", "Brass"], ["copper", "Copper"], ["steel", "Stainless"]]
      .map(([v, t]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${t}</option>`).join("");
    const R = NEW_RODS;
    A.modal(`<h2>Start a new Yagi</h2>
      <div class="radio-head"><span><b>${({ meshcore: "MeshCore", meshtastic: "Meshtastic" })[radio.use] || "Your own settings"}</b> · ${esc(radio.community && radio.name ? `${radio.community}, ${radio.name}` : radio.title)}</span><button class="btn small" id="n-net">Change network</button></div>
      <p class="mono-line">${esc(YS.describeRadio(radio))}</p>
      <p>This spaces the rods by a standard recipe, as a starting point, and you polish it on the Design tab. To start from the gain you want, use Design an antenna for me there instead. Undo brings back the design you have open.</p>
      <div class="field-grid">
        <div class="field"><label for="n-f">Frequency, MHz</label><input class="num" id="n-f" value="${radio.f}" inputmode="decimal"></div>
        <div class="field"><label for="n-c">Rods</label><input class="num" id="n-c" value="${R.count}" inputmode="numeric"></div>
        <div class="field"><label for="n-d">Other rods' diameter, mm</label><input class="num" id="n-d" value="${R.d.toFixed(2)}" inputmode="decimal"></div>
        <div class="field"><label for="n-m">Other rods' metal ${A.help("metal")}</label><select class="sel" id="n-m">${metals(R.material)}</select></div>
        <div class="field"><label for="n-dd">Driven diameter, mm (1/8 in is 3.175)</label><input class="num" id="n-dd" value="${R.drivenD}" inputmode="decimal"></div>
        <div class="field"><label for="n-dm">Driven metal</label><select class="sel" id="n-dm">${metals(R.drivenMaterial)}</select></div>
      </div>
      <label class="check" style="margin-top:8px"><input type="checkbox" id="n-screws" checked> I'll hold the rods in the boom with M3 screws. You can change this on the 3D print tab.</label>
      <p class="note" id="n-err" style="margin-top:6px"></p>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="n-go">Create it</button><button class="btn" id="n-no">Cancel</button></div>`, (b, close) => {
      $("#n-no", b).onclick = close;
      $("#n-net", b).onclick = () => { close(); A.radio.choose(newYagiDialog); };
      $("#n-go", b).onclick = () => {
        const f = parseFloat($("#n-f", b).value), c = parseInt($("#n-c", b).value, 10), d = A.parseLen($("#n-d", b).value), dd = A.parseLen($("#n-dd", b).value);
        if (!(f > 1) || !(c >= 2 && c <= 40) || !(d > 0) || !(dd > 0)) { $("#n-err", b).textContent = "Enter a frequency above 1 MHz, 2 to 40 rods, and both rod diameters."; return; }
        close();
        const made = YS.startingDesign(f, c, d, $("#n-m", b).value, { d: dd, material: $("#n-dm", b).value });
        made.screws = $("#n-screws", b).checked;
        made.radio = radio;              // a frequency typed away from the network's shows on the Design tab's card as a different target
        A.loadDesign(made, true);
        A.go(S.view);
      };
    });
  }

  function aboutDialog() {
    A.modal(`<h2>How far to trust it</h2>
      <p>The solver treats each rod as a real tube with flat ends, on a mesh graded toward its tips. It was checked three ways.</p>
      <div class="scroll-x"><table class="tbl"><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>
        <tr><td style="white-space:normal">Thin rods (0.2 mm), 6-element array, against nec2++ at 121 segments, where its thin-wire math holds</td><td>within 0.03 Ω</td></tr>
        <tr><td style="white-space:normal">A 3.175 mm rod, against a separate model of its full surface</td><td>within 0.1 Ω</td></tr>
        <tr><td style="white-space:normal">Gain from input power against gain from integrating the pattern</td><td>within 0.02 dB</td></tr>
      </tbody></table></div>
      <p style="margin-top:10px"><b>Thick rods.</b> On a 3 mm rod at 900 MHz, nec2++ doesn't settle: its feed resistance runs from 53 to 71 ohms as segments increase. This solver settles, within about 0.1 ohm of its finest mesh at Normal.</p>
      <p><b>What it leaves out.</b> Bent and off-center rods are modeled, but designing, polishing and the exported files treat them as straight. It doesn't model folded dipoles or gamma matches, a metal boom, the coax radiating, plastic around the rods, or nearby objects. Real antennas can differ, and the first real one differs: the first DuvYagi prototype's valley measured about 9 MHz above this solver's prediction, cause not yet known. The second, measured with R and X through its coax, fitted with its directors as cut. Measure yours.</p>
      <p class="note">Yagi Studio is free software: you can use, change and share it under the <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noopener">GNU Affero General Public License</a>, version 3 or later. It comes with no warranty. <a href="https://github.com/Duvdivan/yagi-studio" target="_blank" rel="noopener">Its source code is on GitHub</a>.</p>
      ${window.ysWeb && ysWeb.androidApp ? `<p class="note">There's an Android app too: <a href="${ysWeb.androidApp}" target="_blank" rel="noopener">download it from GitHub</a>. This page updates itself and the app doesn't, so check there for new versions.</p>` : ""}
      <div class="row" style="margin-top:8px"><button class="btn" data-close>Close</button></div>`, (b, close) => { $("[data-close]", b).onclick = close; });
  }

  function setTheme(t) {
    if (t) document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme");
    A.storage.write({ theme: t || "" });
    const v = A.activeView();
    if (v && v.retheme) v.retheme();
  }
  function isDark() {
    const a = document.documentElement.getAttribute("data-theme");
    if (a) return a === "dark";
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function withExampleReadings() {
    const t = S.design.tune || (S.design.tune = A.emptyTune());
    t.range = [850, 950];
    t.target = S.design.f0;
    t.readings = YS.DUV_SWEEP.map((p) => Object.assign({}, p));
    t.sample = true;
    S.snapshot = "";
    A.commit();
  }

  async function detectServer() {
    if (!/^https?:$/.test(location.protocol) || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    try {
      const r = await fetch("/api/ping");
      if (r.ok) {
        S.server = true;
        A.views.design.showNecButton();
      }
    } catch (e) { /* no helper running: nothing to offer */ }
  }

  function start() {
    A.pool = new YS.Pool($("#ys-worker-src").textContent);
    const store = A.storage.read();
    if (store.theme) document.documentElement.setAttribute("data-theme", store.theme);
    let d = store.design && store.design.elements && store.design.elements.length ? store.design : null;
    if (d) {
      A.loadDesign(YS.makeDesign(d));
    } else {
      A.loadDesign(YS.PRESETS.duvyagi());      // the built and tuned one, with its measured lengths and cable
    }
    $("#new-design").onclick = newDesignDialog;
    $("#open").onclick = (e) => openMenu(e.currentTarget);
    $("#save").onclick = saveAs;
    $("#undo").onclick = A.undo;
    $("#redo").onclick = A.redo;
    $("#theme").onclick = () => setTheme(isDark() ? "light" : "dark");
    $("#about").onclick = aboutDialog;
    const n = $("#design-name");
    n.oninput = () => { S.design.name = n.value; };
    n.onchange = () => { A.commit(); A.requestSolve("full"); };
    document.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "textarea") return;
      e.preventDefault();
      if (e.shiftKey) A.redo(); else A.undo();
    });
    window.addEventListener("hashchange", () => A.go(location.hash.slice(1)));
    const media = window.matchMedia && matchMedia("(prefers-color-scheme: dark)");
    if (media && media.addEventListener) media.addEventListener("change", () => { const v = A.activeView(); if (v && v.retheme) v.retheme(); });
    const first = location.hash.slice(1) || store.view || "design";
    A.go(first);
    A.autoRange();
    A.requestSolve("full");
    A.updateUndo();
    detectServer();
    // a first visit: the welcome offers Quick Build or the full studio (the owner, 2026-11-30), and the studio asks once what
    // the antenna is for; the Frequency card can change it later
    if (!store.radioAsked) {
      A.storage.write({ radioAsked: true });
      A.quickWelcome(() => A.radio.open());
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(typeof globalThis !== "undefined" ? globalThis : this);
