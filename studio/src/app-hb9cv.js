/*
 * Yagi Studio app: the HB9CV's path through the tabs (src/hb9cv.js, src/hb9cv-parts.js). EXPERIMENTAL: designed and checked on
 * the computer, not built or swept (the owner's ask, 2026-12-11: in the experimental zone until one is built). Its screens are
 * made by src/app-kinds.js from what's here.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, esc } = A;
  const H = () => YS.hb9cv;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));

  /** New design: the HB9CV at the chosen network's frequency. */
  A.newHb9cv = (radio) => {
    A.loadDesign(YS.makeDesign(H().make({ f0: radio.f, radio })), true);
    A.go("design");
  };
  const V = A.addKind({ kind: "hb9cv", name: "HB9CV", what: "a two-rod beam, both rods fed, about 6.3 dBi", prefix: "hc", solve: { quality: "draft", points: 41 },
    test: (d) => !!(YS.hb9cv && YS.hb9cv.isHb9cv(d)),
    card: { title: "An HB9CV", text: "A small beam of two straight 1/8 in brass rods 36 mm apart on a short printed boom, both fed: the coax goes to the front one, and a short crossed piece of RG178 from there to the rear one. About 6.3 dBi with no match. It gains no more than the Moxon, but its rods are straight.", start: A.newHb9cv } });

  function remake(change) {
    const d = S.design, as = { f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.on ? d.mast.d : 0 }, o = Object.assign({}, as, change);
    const made = YS.makeDesign(H().make(o));
    A.remade(made, d, H().make(as).name);
  }
  const rear = () => S.design.elements.find((e) => e.type !== "driven"), front = () => S.design.elements.find((e) => e.type === "driven");
  const SIZES = [["Lr", "Rear rod, tip to tip"], ["Lf", "Front rod, tip to tip"], ["s", "Rods apart"], ["line", "Line, gap to gap"]];
  const getSize = (k) => (k === "Lr" ? rear().L : k === "Lf" ? front().L : k === "s" ? front().x - rear().x : S.design.hb9cv.line);
  function setSize(k, v, commit) {
    const r = Math.round(v * 10) / 10;
    if (k === "Lr") rear().L = r; else if (k === "Lf") front().L = r; else if (k === "s") front().x = rear().x + r; else S.design.hb9cv.line = r;
    if (commit) A.commit();
    A.designChanged(true);
  }
  const tuned = () => YS.makeDesign(H().make({ f0: S.design.f0 }));

  /* From the side: the boom, the two rods standing up through it, the line between their windows, the mast behind. */
  function drawPlan(svg) {
    const d = S.design, r = rear(), f = front(), mastX = d.mast.on ? r.x - d.mast.behind : null;
    YS.drawPlan(svg, [mastX == null ? r.x - 50 : mastX - d.mast.d / 2, -r.L / 2, f.x + 10, r.L / 2], [16, 30, 84, 12], ({ k, T, view, text, dim, forward }) => {
      let out = "";
      if (mastX != null) out += `<rect x="${mastX - d.mast.d / 2}" y="${view[1]}" width="${d.mast.d}" height="${view[3] - view[1]}" fill="${T.pin}" opacity="0.5"><title>${fmt(d.mast.d, 1)} mm metal mast, ${fmt(d.mast.behind, 0)} mm behind the rear rod</title></rect>`;
      out += `<rect x="${r.x - 50}" y="-8" width="${f.x - r.x + 60}" height="16" rx="2" fill="${T.axis}" opacity="0.45"><title>The boom, its tail on the left for the mount</title></rect>`;
      [r, f].forEach((e) => {
        const col = e.type === "driven" ? T.s2 : T.s1, g = d.gap / 2;
        for (const sg of [1, -1]) out += `<line x1="${e.x}" y1="${-sg * g}" x2="${e.x}" y2="${-sg * e.L / 2}" stroke="${col}" stroke-width="${Math.max(e.d, 3 * k)}"><title>${e.type === "driven" ? "Front rod (fed)" : "Rear rod"}: ${fmt(e.L, 1)} mm tip to tip, cut in two at its window</title></line>`;
        out += text(fmt(e.L, 1), e.x, -e.L / 2 - 8 * k);
      });
      out += `<path d="M ${r.x} 1.5 L ${r.x + 4} -4.5 L ${f.x - 4} -4.5 L ${f.x} -1.5" fill="none" stroke="${T.s3}" stroke-width="${Math.max(1.8, 2 * k)}"><title>The RG178 phasing line, ${fmt(d.hb9cv.line, 1)} mm gap to gap, crossed at the rear rod</title></path>`;
      out += text(`line ${fmt(d.hb9cv.line, 1)}`, f.x + 14, 4 * k, { at: "start" });
      out += dim(r.x, 8 + 13 * k, f.x, 8 + 13 * k) + text(fmt(f.x - r.x, 1), (r.x + f.x) / 2, 8 + 29 * k);
      return out + forward();
    });
    return `Two rods ${fmt(f.x - r.x, 1)} mm apart, the front one fed; a ${fmt(d.hb9cv.line, 1)} mm crossed RG178 line joins them.`;
  }

  function cutHtml() {
    const d = S.design, rows = H().cutRows(d), line = rows.find((r) => r.role === "line");
    return `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.3 mm.</span></div>
      <table class="tbl cuts"><thead><tr><th>Cut</th><th>Length</th><th>Of</th><th>For</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.count} ×</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${esc(r.role === "line" ? H().LINE.name + " coax" : H().ROD.name)}</td><td>${esc(r.name)}: ${esc(r.note)}</td></tr>`).join("")}
      </tbody></table>
      <p><b>The rods.</b> Each rod is two halves pushed into its own solder window, the upper from the top and the lower from below, ${fmt(d.gap, 0)} mm apart there, as a Yagi's driven element is.</p>
      <p><b>The phasing line</b> is ${fmt(line.L, 1)} mm of RG178 from gap to gap, in the channel between the two windows. Strip no more than ${H().LINE.lead} mm of lead at each end. At the front window, its center conductor to the upper half and its braid to the lower half. <b>At the rear window it crosses:</b> center conductor to the lower half, braid to the upper. Uncrossed, the beam points backward and much weaker.</p>
      <p><b>The feed.</b> The coax comes in at the boom's side near its tail, across the rear window on the open side of its joint, into the front window, and goes to the same two terminals as the line: center to the upper half, braid to the lower, with a ferrite choke where it leaves the boom. No match.</p>
      <p class="note">Tuning: sweep it with the NanoVNA at the connector before sealing the windows. The front rod sets where the SWR valley falls: if it's low, trim the front rod's two tips equally, 0.5 mm at a time. The rear rod and the line set the front-to-back; leave them unless the pattern is wrong. The Tune tab works out how much to trim from your sweep.</p>`;
  }
  function cutText() {
    const d = S.design, rows = H().cutRows(d);
    return [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `HB9CV, ${fmt(d.f0, 3)} MHz: two rods of ${H().ROD.name}, both cut in two, ${fmt(front().x - rear().x, 1)} mm apart.`, "",
      ...rows.map((r) => `${r.name.padEnd(13)} ${r.count} x ${r.L.toFixed(1)} mm (${r.note})`), "",
      "Line: front window, center to the upper half; rear window CROSSED, center to the lower half.",
      "Feed: coax in at the boom's side near its tail and through to the front window, center to the upper half, with a ferrite choke. No match."].join("\n");
  }

  const MOUNTS = [["mast", "Mast or pole clamp"], ["pole", "Painter pole"], ["tripod", "Camera tripod"], ["none", "No mount"]];
  A.kindScreens(V, {
    p: "hc", ripples: true, title: "HB9CV", block: "hb9cv",
    controls: () => `<label class="row">Mast <select id="hc-mast">${A.MAST_CHOICES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>`,
    bind() {
      $("#hc-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) S.design.mast.on = false; else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = H().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
    },
    sync() { $("#hc-mast").value = String(S.design.mast.on ? S.design.mast.d : 0); },
    what() {
      const d = S.design, p = H().PRESETS.std;
      return `Two straight rods of ${H().ROD.name} on a short printed boom, both fed: the rear one from the front one, through a crossed RG178 line. Tuned at 910.525 MHz for the worst of no mast and 25, 42 and 48 mm steel masts behind it: about ${fmt(p.worstGain, 1)} dBi (${fmt(p.worstGain - 2.15, 1)} dBd), F/B ${fmt(p.worstFb, 0)} dB or more, SWR ${fmt(p.worstSwr, 2)} or better over the band and 4.6 MHz past each end, with no match.`
        + (d.hb9cv.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those sizes, which is close but not tuned.` : "");
    },
    plan: { id: "plan", title: "From the side", aria: "The antenna from the side: the boom, the two rods and the line between them", draw: drawPlan },
    sizes: { note: "In mm. Change one to see what a build error does.",
      list: SIZES.map(([k, n]) => [k, n, { min: k === "s" ? 10 : 20, max: 400, decimals: 1 }]), get: getSize, set: setSize, reset: () => remake({}),
      off: () => { const t = tuned(), d = S.design, tr = t.elements.find((e) => e.type !== "driven"), tf = t.elements.find((e) => e.type === "driven");
        return Math.abs(rear().L - tr.L) > 0.01 || Math.abs(front().L - tf.L) > 0.01 || Math.abs(front().x - rear().x - (tf.x - tr.x)) > 0.01 || Math.abs(d.hb9cv.line - t.hb9cv.line) > 0.01; } },
    rods: () => "<thead><tr><th>Cut</th><th>Length</th><th>Of</th><th></th></tr></thead><tbody>" +
      H().cutRows(S.design).map((r) => `<tr><td>${esc(r.name)}</td><td><b>${r.count} × ${fmt(r.L, 1)} mm</b></td><td>${esc(r.role === "line" ? H().LINE.name : H().ROD.name)}</td><td class="note">${esc(r.note)}</td></tr>`).join("") + "</tbody>",
    feed: () => "The coax goes to the front rod's gap, center to the upper half, with a ferrite choke where it leaves the boom. The RG178 line goes from there to the rear rod, crossed. No match: it feeds near 50 ohm.",
    patternNote: "Forward at 0° (toward the fed rod), the rear rod's side at 180°.",
    cut: { title: "Cut list and assembly", html: cutHtml, text: cutText },
    print: { mounts: MOUNTS, first: "Not printed yet. Print the hole test coupon first and check your rod in it.",
      what: () => "A Yagi Studio boom with both rods split in their own solder windows, a channel between the windows for the RG178 line, the coax tunnel to the front window and the same tail as every boom, so the same mounts fit; and two window caps.",
      build: (wasm, design, opts) => YS.HB9CV_PARTS.build(wasm, design, opts),
      notes: (design, R) => YS.HB9CV_PARTS.notes(design, R) },
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
