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
  const ICONS = {
    quick: '<path d="M11 2.500L4.500 11.500H9.500L8.500 17.500L15.500 8.500H10.500Z"/>',
    design: '<path d="M2.500 10H17.500"/><path d="M4.500 4V16"/><path d="M8 5.200V14.800"/><path d="M12 6V14"/><path d="M16 6.600V13.400"/>',
    check: '<path d="M2.500 16.500H17.500"/><path d="M3 15.500C7 15.500 7 5 10 5S13 15.500 17 15.500"/><path d="M10 5V16" stroke-dasharray="1.600 2.200"/>',
    cut: '<rect x="2" y="6.500" width="16" height="7" rx="1.200"/><path d="M5.200 6.500V9.500"/><path d="M8.400 6.500V10.500"/><path d="M11.600 6.500V9.500"/><path d="M14.800 6.500V10.500"/>',
    print: '<path d="M10 2.500L16.500 6V13.500L10 17.500L3.500 13.500V6Z"/><path d="M3.500 6L10 9.800L16.500 6"/><path d="M10 9.800V17.500"/>',
    tune: '<path d="M2.500 4C6 4 7.500 15 10 15S14 4 17.500 4"/><circle cx="10" cy="15" r="1.700" fill="currentColor"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  const SHORT = { quick: "Quick", tune: "Tune", check: "Check" };      // on a phone's narrow tabs (style.css draws them from data-short)
  const mounted = {};

  function renderTop() {
    const nav = $("#tabs");
    if (!nav.childElementCount) {
      nav.innerHTML = TABS.map(([k, v]) => `<button role="tab" data-v="${k}" id="tab-${k}" aria-controls="host-${k}">${icon(k)}<span${SHORT[k] ? ` data-short="${SHORT[k]}"` : ""}>${v}</span></button>`).join("");
      $$("button", nav).forEach((b) => { b.onclick = () => A.go(b.dataset.v); });
      nav.addEventListener("keydown", (e) => {
        const list = $$("button", nav), k = list.indexOf(document.activeElement), to = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: list.length - 1 }[e.key];
        if (k < 0 || to === undefined) return;
        e.preventDefault();
        const b = list[(to + list.length) % list.length];
        A.go(b.dataset.v); b.focus();
      });
    }
    $$("button", nav).forEach((b) => { const on = S.view === b.dataset.v; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
  }

  /** Shows a view, building it the first time. */
  A.go = (view) => {
    if (!TABS.some((t) => t[0] === view)) view = "design";       // Optimize is part of Design now, so an old #optimize link lands there
    const was = S.view;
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
    const moved = A.ready && was !== view;
    if (moved && document.scrollingElement && document.scrollingElement.scrollTop > 0) window.scrollTo(0, 0);      // a tab opens at its top, on a phone too
    A.storage.write({ view });
    try { if (location.hash !== "#" + view) history.replaceState(null, "", "#" + view); } catch (e) { /* some frames refuse */ }
    (tb || A.views[view]).show();
    A.renderLive();
    A.ready = true;
  };

  A.renderChrome = () => {
    const n = $("#design-name");
    if (document.activeElement !== n) n.value = S.design.name;
    document.title = S.view === "quick" ? "Quick Build · Yagi Studio" : `${S.design.name} · Yagi Studio`;
  };

  const PRESET_INFO = [
    ["duvyagi", "DuvYagi 10 dBd", "6 rods, 910 MHz, built and tuned, with its measured lengths and cable"],
    ["duvyagi8", "DuvYagi 8 dBd", "5 rods, 910 MHz, a shorter boom, two built and tested"],
    ["duvyagi1", "DuvYagi first prototype", "6 rods, 910 MHz, the first build, with readings taken from photos of its VNA"],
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
    const kept = A.storage.write({ library: lib });
    let where = kept ? "in this browser" : "";
    if (await connectCloud()) {
      try {
        const id = cloudId(S.design.name);
        await cloud.doc(id).set({ name: S.design.name, json: JSON.stringify(S.design) });
        cloudDocs[S.design.name] = { docId: id, design: JSON.parse(JSON.stringify(S.design)) };
        where = "to your account, so it opens on your other devices too";
      } catch (e) { if (kept) where = "in this browser, because your account storage didn't answer"; }
    }
    if (!where) { A.toast(`"${S.design.name}" wasn't saved: this browser won't keep it, as its storage is full or blocked. Download the design's file on the Cut list tab instead.`); return; }
    A.toast(`Saved "${S.design.name}" ${where}.`);
  }
  /** Save asks for the name, filled in with the design's, so a design can be kept under a name of your own (the owner, 2026-11-08). */
  function saveAs() {
    const names = Object.keys(saved());
    A.modal(`<h2>Save this design</h2>
      <p>It's kept in this app, under Open. To save a file you can share, use the Cut list tab's design file.</p>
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
    const lib = A.storage.read().library || {}, was = saved()[name];
    delete lib[name];
    A.storage.write({ library: lib });
    if (cloudDocs[name] && cloud) {
      try { await cloud.doc(cloudDocs[name].docId).delete(); } catch (e) { /* it stays until storage answers */ }
      delete cloudDocs[name];
    }
    A.toast(`Removed "${name}".`, was ? ["Undo", async () => {
      A.storage.write({ library: Object.assign({}, A.storage.read().library, { [name]: was }) });
      if (cloud) { try { const id = cloudId(name); await cloud.doc(id).set({ name, json: JSON.stringify(was) }); cloudDocs[name] = { docId: id, design: was }; } catch (e) { /* this browser has it */ } }
      A.toast(`"${name}" is back.`);
    }] : null);
  }

  /** How long ago, in words. */
  const ago = (t) => { const m = Math.max(0, (Date.now() - t) / 6e4), n = (v, w) => `${Math.floor(v)} ${w}${Math.floor(v) === 1 ? "" : "s"} ago`; return m < 1 ? "Just now" : m < 60 ? n(m, "minute") : m < 1440 ? n(m / 60, "hour") : m < 43200 ? n(m / 1440, "day") : new Date(t).toLocaleDateString(); };

  async function openMenu(btn) {
    await refreshCloud();
    const lib = saved(), names = Object.keys(lib).sort(), recent = (A.storage.read().recent || []).filter((q) => q.design && q.design.name !== S.design.name);
    A.menu(btn, `
      <h3>Start from</h3>
      ${PRESET_INFO.map(([k, t, s]) => `<button data-preset="${k}">${esc(t)}<small>${esc(s)}</small></button>`).join("")}
      <button data-new>New design…<small>Pick a kind of antenna, then your network</small></button>
      <h3>Your saved designs</h3>
      ${names.length ? names.map((n) => `<div class="saved-row"><button data-saved="${esc(n)}">${esc(n)}</button><button data-del="${esc(n)}" aria-label="Remove ${esc(n)}" title="Remove it">×</button></div>`).join("") : `<button disabled><small>Nothing saved yet. Use Save to keep a design.</small></button>`}
      ${recent.length ? `<h3>Open lately, not saved</h3>${recent.map((q, i) => `<button data-recent="${i}">${esc(q.design.name)}<small>${esc(ago(q.at))}</small></button>`).join("")}` : ""}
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
      $$("[data-recent]", m).forEach((b) => { b.onclick = () => { close(); A.loadDesign(YS.makeDesign(recent[+b.dataset.recent].design), true); A.go(S.view); }; });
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

  /* Each kind at a glance, the fed part in the marker's orange: a beam from the side, a mast's antenna beside its mast, a pair seen from above. */
  const ART = {
    yagi: '<path d="M5 24H59"/><path d="M10 7V41M31 10V38M42 11V37M54 12V36"/><path class="fed" d="M20 8.500V22M20 26V39.500"/>',
    dipole: '<path d="M12 4V44" stroke-width="5"/><path d="M12 24H42"/><path class="fed" d="M44 7V22M44 26V41"/>',
    twobeam: '<circle cx="12" cy="24" r="3.500"/><path d="M12 24H22M22 24L52 8M22 24L52 40"/><path d="M32 11.500L36 25M42 6.500L46 18M32 36.500L36 23M42 41.500L46 30"/><circle class="fed dot" cx="22" cy="24" r="3"/>',
    moxon: '<path d="M4 24H42"/><path d="M34 8H26A4 4 0 0 0 22 12V36A4 4 0 0 0 26 40H34"/><path class="fed" d="M40 8H46A4 4 0 0 1 50 12V22M50 26V36A4 4 0 0 1 46 40H40"/>',
    corner: '<path d="M6 24H38"/><path d="M12 24L52 5M12 24L52 43"/><path d="M22 19.200V19.300M30 15.400V15.500M38 11.600V11.700M46 7.800V7.900M22 28.800V28.900M30 32.600V32.700M38 36.400V36.500M46 40.200V40.300" stroke-width="4.500"/><circle class="fed dot" cx="38" cy="24" r="3"/>',
    loopyagi: '<path d="M4 30H60"/><path d="M8 12L18 7V32L8 37ZM36 13L45 8.500V30.500L36 35ZM50 14L58 10V30L50 34Z"/><path class="fed" d="M22 12.500L31.500 8V31.500L22 36.200Z"/>',
    biquad: '<path d="M8 6V42M16 6V42M24 6V42M32 6V42M40 6V42M48 6V42M56 6V42" opacity=".45"/><path class="fed" d="M31 24L20 13L9 24L20 35ZM33 24L44 13L55 24L44 35Z"/>',
    hb9cv: '<path d="M8 24H52"/><path class="fed" d="M22 6V21M22 27V42M44 10V21M44 27V38M22 21L44 27M22 27L44 21"/>',
  };
  const art = (k) => (ART[k] ? `<svg class="kind-art" viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[k]}</svg>` : "");

  A.kindArt = art;

  /**
   * New design: first what kind of antenna, as each kind has its own path through the tabs (the owner's wish, 2026-11-17).
   * The vertical dipoles (on an arm, the sleeve dipole, the collinear) haven't been built, so they sit in an experimental zone
   * and open only once the person says they understand that (the owner's wish, 2026-11-19).
   */
  function newDesignDialog() {
    A.modal(`<h2>What are you building?</h2>
      <p>Each kind has its own screens on every tab, with only what's about it. You can start another kind here any time.</p>
      <div class="kind-pick">
        <button class="btn kind-card lead" id="k-yagi">${art("yagi")}<b>A Yagi</b><span>A beam: its gain goes one way, so you aim it. For a far node, a hilltop, a link.</span><span class="pill good">Built and tuned</span></button>
      </div>
      <div class="exp-zone">
        <h3><span class="exp-badge">Experimental</span> Not built or tested yet</h3>
        <p>These are designed and checked on the computer. A few of their parts have been printed, but none has been built into an antenna or swept. The model may be wrong about them, and their parts may not fit. Sweep anything you build before you trust it.</p>
        <label class="check"><input type="checkbox" id="k-ok"> I understand this is untested</label>
        <div class="kind-pick">
          <button class="btn kind-card" id="k-dipole" disabled>${art("dipole")}<b>A vertical dipole</b><span>All round, about 2 dBi, nothing to aim. For a node that talks to neighbors on every side. On an arm from the mast, or on top as a sleeve dipole or a collinear.</span></button>
          <button class="btn kind-card" id="k-twobeam" disabled>${art("twobeam")}<b>A two-beam Yagi</b><span>Two beams from one node, 180 to 75 degrees apart, about 7 to 8 dBd each, to link two places. One hub and two arms, on the same mast clamp as a Yagi.</span></button>
          ${A.expCards.map((c) => `<button class="btn kind-card" id="${c.id}" disabled>${art(c.id.slice(2))}<b>${c.title}</b><span>${c.text}</span></button>`).join("")}
        </div>
      </div>
      <div class="row" style="margin-top:8px"><button class="btn" id="k-no">Cancel</button></div>`, (b, close) => {
      $("#k-no", b).onclick = close;
      $("#k-ok", b).onchange = (e) => { ["#k-dipole", "#k-twobeam"].concat(A.expCards.map((c) => "#" + c.id)).forEach((q) => { $(q, b).disabled = !e.target.checked; }); };
      // then which network, so the new design starts on its frequency (the owner, 2026-11-27)
      $("#k-yagi", b).onclick = () => { close(); A.radio.choose(newYagiDialog); };
      $("#k-dipole", b).onclick = () => { close(); A.radio.choose(newDipole); };
      $("#k-twobeam", b).onclick = () => { close(); A.radio.choose(A.newTwoBeam); };      // src/app-twobeam.js
      A.expCards.forEach((c) => { $("#" + c.id, b).onclick = () => { close(); A.radio.choose(c.start); }; });      // src/app-kinds.js: the Moxon and those after it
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
      <div class="radio-head"><span><b>${esc(A.radio.whose(radio)[0])}</b>${A.radio.whose(radio)[1] ? ` · ${esc(A.radio.whose(radio)[1])}` : ""}</span><button class="btn small" id="n-net">Change network</button></div>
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
        const f = A.parseLen($("#n-f", b).value), c = parseInt($("#n-c", b).value, 10), d = A.parseLen($("#n-d", b).value), dd = A.parseLen($("#n-dd", b).value);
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
        <tr><td style="white-space:normal">Thin rods (0.2 mm), 6-element array, against nec2++ at 121 segments, where its thin-wire math holds</td><td>within 0.03 ohm</td></tr>
        <tr><td style="white-space:normal">A 3.175 mm rod, against a separate model of its full surface</td><td>within 0.1 ohm</td></tr>
        <tr><td style="white-space:normal">Gain from input power against gain from integrating the pattern</td><td>within 0.001 dB</td></tr>
      </tbody></table></div>
      <p style="margin-top:10px"><b>Thick rods.</b> On a 3 mm rod at 900 MHz, nec2++ doesn't settle: its feed resistance runs from 53 to 71 ohms as segments increase. This solver settles, within about 0.1 ohm of its finest mesh at Normal.</p>
      <p><b>What it leaves out.</b> Folded dipoles, gamma matches and metal booms, the plastic around the rods, and anything nearby. The coax counts only on the Tune tab, once you say where it runs. Bent and off-center rods are modeled, but designing, polishing and the exported files treat them as straight.</p>
      <p><b>The experimental kinds.</b> None has been built and swept yet that we know of. For these, Build check and Tune solve the antenna in full with each of its sizes changed, and read everything else off that. Given sweeps of simulated antennas built wrong on purpose, Tune found the errors to within about half a millimeter, and its fixes did what it said they would. That checks the arithmetic, not the antenna: the plastic, the coax's outside and your bends aren't in it.</p>
      <p><b>Against real antennas.</b> On the three measured closely so far, the best match came out about 9, 8 and 4 MHz above this solver's prediction, and the cause isn't known yet. So measure yours.</p>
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
    A.pool = new YS.Pool(YS.workerSource());
    // the waves on the beam: as they were left, or as the system's own setting for less motion has it
    YS.View3D.chosen = A.storage.read().waves; YS.View3D.onWaves = (on) => A.storage.write({ waves: on });
    A.parts = new YS.PartsMaker();
    const store = A.storage.read();
    if (store.theme) document.documentElement.setAttribute("data-theme", store.theme);
    let d = store.design && store.design.elements && store.design.elements.length ? store.design : null;
    // the last design open, or the built and tuned one, with its measured lengths and cable. If the last can't be shown (a file
    // edited by hand, an older version's), the page still opens
    try { if (!d) throw null; A.loadDesign(YS.importText(JSON.stringify(d), d.name || "Design")); } catch (e) { A.loadDesign(YS.PRESETS.duvyagi()); }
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
      if (tag === "textarea" || (e.target.closest && e.target.closest(".modal-back"))) return;      // text, and a dialog's boxes, have the browser's own undo
      e.preventDefault();
      const box = tag === "input" ? e.target : null;
      if (box) box.blur();      // takes in what's being typed there, so that Undo takes back that, and no more
      if (e.shiftKey) A.redo(); else A.undo();
      if (box && box.isConnected) box.focus();
    });
    window.addEventListener("hashchange", () => A.go(location.hash.slice(1)));
    // a file dropped anywhere on the page is opened in it; the browser would show the file in the app's place
    document.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
    document.addEventListener("drop", (e) => {
      const f = e.dataTransfer && e.dataTransfer.files[0];
      if (!f || e.defaultPrevented) return;
      e.preventDefault();
      const read = new FileReader();
      read.onload = () => { if (/\.s\dp$/i.test(f.name)) { A.go("tune"); if (A.loadSweep) A.loadSweep(String(read.result), f.name); } else importInto(String(read.result), f.name); };
      read.readAsText(f);
    });
    // the charts are drawn once the page's own fonts are in, not in whatever stood in for them
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { const v = A.activeView(); if (v && v.retheme) v.retheme(); });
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
