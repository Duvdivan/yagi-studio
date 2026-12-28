/*
 * Yagi Studio app: the printed parts' panel, the same on every kind's 3D print tab. It makes the files by itself, in a worker
 * (engine.js, PartsMaker), whenever the design or a choice changes, so what's on show and in the list is always this design; and
 * it shows them in 3D (partview.js): the whole antenna put together, or a part as it lies on your printer's bed.
 *
 * A tab puts A.partsCard(id) where the picture goes, a box `${id}-files` for the list, `${id}-status` for a line on how it's
 * going, and optionally `${id}-warn`; then A.partsPanel(cfg) runs them.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc, fmt } = A;
  const SETTLE = 300;        // ms after the last change before it makes them again

  const colorNow = () => { const c = A.storage.read().filament; return YS.PartView.FILAMENTS.some(([, h]) => h === c) ? c : YS.PartView.FILAMENTS[0][1]; };

  /** The picture's card. */
  A.partsCard = (id) => `
    <section class="card parts-card" aria-label="Preview">
      <div class="head"><div class="row"><h2 id="${id}-title">Preview</h2><span class="note" id="${id}-sub"></span></div>
        <div class="swatches" role="group" aria-label="The filament's color in this picture" id="${id}-colors">${YS.PartView.FILAMENTS.map(([n, h]) => `<button type="button" data-c="${h}" title="${n}" aria-label="${n}" style="--c:${h}"></button>`).join("")}</div></div>
      <div class="chips" id="${id}-chips" role="group" aria-label="What to look at"></div>
      <div class="canvas-box parts-box"><canvas id="${id}-view" role="img" aria-label="The printed parts in 3D. Drag or use the arrow keys to turn, scroll or press plus and minus to zoom."></canvas>
        <div class="parts-wait" id="${id}-wait" role="status"><span class="spin" aria-hidden="true"></span><span id="${id}-wait-t">Making the parts…</span></div></div>
      <p class="note parts-how">Drag to turn, scroll or pinch to zoom, two fingers or Shift to slide. Double-click to start again.</p>
    </section>`;

  /**
   * cfg: id, the ids' prefix; key(): what the files depend on, as a string, or null if they can't be made as things stand;
   * options(): for the builder; step(manifold, kit): the same build over OpenCascade; filesNote(): a line under the list;
   * notesName: what its notes file is called after the design's name; onMade(made): once they're made.
   */
  A.partsPanel = (cfg) => {
    const id = (s) => `#${cfg.id}-${s}`, st = { key: "", R: null, whole: null, making: false, picked: null, error: "" };
    let view = null, timer = null;
    const files = () => $(id("files")), name = () => YS.fileName(S.design.name);

    function ready() {
      const c = $(id("view"));
      if (view || !c) return;
      view = new YS.PartView(c);
      view.color = colorNow();
      theme();
      $$(`${id("colors")} button`).forEach((b) => { b.onclick = () => { A.storage.write({ filament: b.dataset.c }); view.setColor(b.dataset.c); marks(); }; });
      marks();
    }
    const marks = () => $$(`${id("colors")} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === colorNow())));
    const theme = () => { const T = YS.tokens(); if (view) view.theme({ surface: T.panel, ink: T.ink, accent: T.accent }); };
    const say = (t) => { const el = $(id("status")); if (el) el.textContent = t; };
    const wait = (t) => { const w = $(id("wait")); if (!w) return; w.classList.toggle("on", !!t); if (t) $(id("wait-t")).textContent = t; };

    /** The tab is on show, or something it depends on has changed. */
    function refresh() {
      if (!$(id("view"))) return;
      ready();
      if (view.color !== colorNow()) { view.setColor(colorNow()); marks(); }
      const key = cfg.key();
      if (key !== null && key === st.key && (st.R || st.making) && !st.cut) { list(); picture(); return; }
      clearTimeout(timer);
      st.key = key || ""; st.cut = false; st.R = null; st.error = ""; st.making = key !== null;
      list();
      if (key === null) { st.whole = null; wait(""); say(""); picture(); return; }
      say("Making the parts…"); wait("Making the parts…");
      const first = !st.seen;
      timer = setTimeout(() => make(key), first ? 0 : SETTLE);
    }

    async function make(key) {
      st.seen = true;
      try {
        const { made, ms } = await A.parts.make(S.design, cfg.options(), { together: true, onWhole: (w, dropped) => { if (st.key !== key) return; if (dropped) st.cut = true; else st.whole = w; wait(""); picture(); } });
        if (st.key !== key) return;
        st.R = made; st.making = false;
        const n = made.parts.length;
        if (cfg.onMade) cfg.onMade(made);
        say(`Done in ${fmt(ms / 1000, 1)} s: ${n} file${n === 1 ? "" : "s"}, ready below.`);
        const warn = $(id("warn"));
        if (warn) warn.innerHTML = made.warnings.map((w) => `<p class="note"><span class="pill warn">Note</span> ${esc(w)}</p>`).join("");
        wait(st.whole || st.picked === null ? "Putting it together…" : "");
        list(); picture();
      } catch (e) {
        if (st.key !== key) return;
        if (e && e.stale) { st.key = ""; st.making = false; return; }        // another tab's parts took its place: made again when this one's back on show
        st.making = false; st.R = null; st.whole = null; st.error = (e && e.message) || String(e);
        say("That didn't work: " + st.error); wait("");
        list(); picture();
      }
    }

    /* What's on show: "whole", or a part's id. A part you picked stays picked when the files are made again. */
    const can = (what) => (what === "whole" ? !!st.whole : !!(st.R && st.R.parts.some((p) => p.id === what)));
    function showing() {
      if (st.picked && can(st.picked)) return st.picked;
      if (st.whole) return "whole";
      return st.R && st.R.parts.length ? st.R.parts[0].id : null;
    }
    function picture() {
      if (!view) return;
      const what = showing(), box = $(id("chips")), title = $(id("title"));
      box.innerHTML = (st.R || st.whole) ? [st.whole ? ["whole", "Whole antenna"] : null, ...(st.R ? st.R.parts.map((p) => [p.id, p.name]) : [])].filter(Boolean)
        .map(([k, n]) => `<button type="button" data-k="${esc(k)}" aria-pressed="${k === what}">${esc(n)}</button>`).join("") : "";
      $$("button", box).forEach((b) => { b.onclick = () => pick(b.dataset.k); });
      $(id("view")).parentElement.classList.toggle("old", st.making);
      if (st.making && !st.R) return;          // the last picture stays, dimmed, until there's a new one
      const sub = $(id("sub"));
      if (!what) { view.show(null); title.textContent = "Preview"; sub.textContent = ""; return; }
      if (what === "whole") {
        title.textContent = "Whole antenna"; sub.textContent = "put up, with the screws, clamps and coax you add";
        view.show({ key: "whole", parts: st.whole.parts.map((p) => Object.assign({}, p.draw, { what: p.what })), tubes: st.whole.tubes, view: st.whole.view });
      } else {
        const p = st.R.parts.find((q) => q.id === what), b = cfg.options().bed;
        title.textContent = p.name;
        sub.textContent = b && b.x ? `on your ${b.x} x ${b.y} mm bed${p.place && p.place.angle ? `, turned ${+p.place.angle.toFixed(1)}°` : ""}` : "";
        view.show({ key: "part " + p.id, parts: [p.draw], bed: b && b.x ? { x: b.x, y: b.y, at: p.place } : { x: 256, y: 256 } });
      }
      $$("[data-show]", files()).forEach((b) => b.closest("tr").classList.toggle("shown", st.R && st.R.parts[+b.dataset.show] && st.R.parts[+b.dataset.show].id === what));
    }
    function pick(k) { st.picked = k; if (k !== "whole") wait(st.making ? "Making the parts…" : ""); picture(); }

    function list() {
      const host = files();
      if (!host) return;
      const R = st.R;
      if (!R) {
        host.innerHTML = `<p class="note">${st.making ? "Making them now, on your device…" : st.error ? "" : "They're listed here once they can be made."}</p>${st.error ? `<div class="row"><button class="btn" id="${cfg.id}-again">Try again</button></div>` : ""}`;
        if (st.error) $(id("again")).onclick = () => { st.key = ""; refresh(); };
        return;
      }
      host.innerHTML = `
        <div class="row files-all">${A.binaryOK() ? `<button class="btn primary" id="${cfg.id}-3mf">Download one 3MF</button>` : ""}<button class="btn" id="${cfg.id}-all">${A.binaryOK() ? "All the STLs, zipped" : "Download everything"}</button><button class="btn" id="${cfg.id}-notes">Build notes</button>${A.stepOK() && cfg.step ? `<button class="btn" id="${cfg.id}-step">STEP files, to edit</button>` : ""}</div>
        <table class="tbl files"><tbody>
          ${R.parts.map((p, i) => `<tr><td><button class="linkish" data-show="${i}" aria-label="Show ${esc(p.name)}">${esc(p.name)}</button><div class="note">${p.size.map((v) => fmt(v, 0)).join(" x ")} mm${p.placing ? `. ${p.place.fits ? "" : '<span class="pill warn">Check that</span> '}${esc(p.placing)}` : ""}</div></td><td><button class="btn small" data-get="${i}" aria-label="Download ${esc(p.name)}">Download</button></td></tr>`).join("")}
        </tbody></table>
        <p class="note">The 3MF holds every part as it prints, for your slicer to arrange. STLs are the same parts one by one, the right way up. The build notes list each part's settings and the hardware.${A.stepOK() && cfg.step ? " STEP files are for editing in CAD, such as Fusion." : ""}${cfg.filesNote ? " " + cfg.filesNote() : ""}</p>`;
      const stl = (p) => YS.meshToStl(p.mesh, p.id);
      $$("[data-show]", host).forEach((b) => { b.onclick = () => pick(R.parts[+b.dataset.show].id); });
      $$("[data-get]", host).forEach((b) => { b.onclick = () => { const p = R.parts[+b.dataset.get]; A.download(p.file, stl(p), "model/stl"); }; });
      const busy = async (b, t, job) => { const was = b.textContent; b.disabled = true; b.textContent = t; await new Promise((r) => setTimeout(r, 30)); try { await job(); } catch (e) { A.toast("That wasn't saved: " + ((e && e.message) || e)); } b.disabled = false; b.textContent = was; };
      const notes = () => A.download(`${name()}_build_notes.txt`, R.notes, "text/plain");
      $(id("notes")).onclick = notes;
      $(id("all")).onclick = (e) => busy(e.currentTarget, "Packing…", async () => {
        if (!A.binaryOK()) { for (const p of R.parts) await A.download(p.file, stl(p), "model/stl"); await notes(); return; }
        const enc = new TextEncoder();
        await A.download(`${name()}_STL.zip`, await YS.zipFiles(R.parts.map((p) => ({ name: p.file, data: enc.encode(stl(p)) })).concat({ name: `${name()}_build_notes.txt`, data: enc.encode(R.notes) })), "application/zip");
      });
      if ($(id("3mf"))) $(id("3mf")).onclick = (e) => busy(e.currentTarget, "Packing…", async () => A.download(`${name()}.3mf`, await YS.partsTo3mf(R.parts), "model/3mf"));
      if ($(id("step"))) $(id("step")).onclick = () => A.stepFiles(cfg.step, name());
    }

    return { refresh, retheme: theme, get R() { return st.R; }, get making() { return st.making; } };
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
