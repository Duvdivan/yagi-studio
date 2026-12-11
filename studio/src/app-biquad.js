/*
 * Yagi Studio app: the biquad's path through the tabs (src/biquad.js, src/biquad-parts.js). EXPERIMENTAL: designed and checked
 * on the computer, not built or swept (the owner's ask, 2026-12-10: in the experimental zone until one is built). Its screens
 * are made by src/app-kinds.js from what's here.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const BQ = () => YS.biquad;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  const SIZES = [["side", "Diamonds' side", { min: 30, max: 120 }], ["S", "In front of the reflector", { min: 10, max: 120 }]];

  /** New design: a biquad on the big reflector, its ends flat into the arm, at the chosen network's frequency. */
  A.newBiquad = (radio) => {
    A.loadDesign(YS.makeDesign(BQ().make({ size: "big", feed: "flat", f0: radio.f, radio })), true);
    A.go("design");
  };
  const V = A.addKind({ kind: "biquad", name: "Biquad", what: "a beam: two wire diamonds in front of a rod reflector, about 8.9 to 10.5 dBi", prefix: "bq", solve: { quality: "draft", points: 41 },
    test: (d) => !!(YS.biquad && YS.biquad.isBiquad(d)),
    card: { title: "A biquad", text: "Two diamonds of 2 mm copper wire side by side, fed where they meet, in front of a flat reflector of upright rods: about 8.9 to 10.5 dBi, a feed near 50 ohm with no match, and a wide band. About 270 mm across the wire, the reflector 250 or 330 mm.", start: A.newBiquad } });

  function remake(change) {
    const d = S.design, b = d.biquad, o = Object.assign({ size: b.size, feed: b.feed, f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.on ? d.mast.d : 0 }, change);
    const made = YS.makeDesign(BQ().make(o));
    made.tune = d.tune;
    A.loadDesign(made, true);
  }
  function setSize(k, v) {
    const d = S.design, b = d.biquad;
    b[k] = Math.round(v * 10) / 10;
    Object.assign(d.elements[0], { x: b.S, L: b.side });
    A.commit(); A.designChanged(true);
  }
  const tuned = () => { const d = S.design, b = d.biquad, p = BQ().PRESETS[b.size + "-" + b.feed], k = BQ().F_REF / d.f0; return { side: p.side * k, S: p.S * k }; };

  /* From in front: the reflector's rods behind, the two diamonds, the arm's end in the middle. */
  function drawPlan(svg) {
    const d = S.design, b = d.biquad, T = YS.tokens(), ys = BQ().rodsOf(b), pad = 20;
    const far = b.u + b.side * Math.SQRT2, xr = Math.max(b.W / 2, far) + pad, zr = b.H / 2 + pad;
    svg.setAttribute("viewBox", `${-xr} ${-zr} ${2 * xr} ${2 * zr}`);
    let out = ys.map((y) => `<line x1="${y}" y1="${-b.H / 2}" x2="${y}" y2="${b.H / 2}" stroke="${T.s1}" stroke-width="${Math.max(BQ().ROD.d, 2)}" opacity="0.55"><title>Reflector rod, ${fmt(b.H, 0)} mm</title></line>`).join("");
    const aw = b.feed === "flat" ? 37 : 16, ah = b.feed === "flat" ? 16 : 38;
    out += `<rect x="${-aw / 2}" y="${-ah / 2}" width="${aw}" height="${ah}" fill="${T.axis}" opacity="0.6"><title>The arm's end, coming toward you</title></rect>`;
    for (const sg of [1, -1]) {
      const P = BQ().diamond(b, sg, 0);
      out += `<polyline points="${P.map((p) => `${p[1].toFixed(1)},${(-p[2]).toFixed(1)}`).join(" ")}" fill="none" stroke="${T.s2}" stroke-width="3" stroke-linejoin="round"><title>A diamond, ${fmt(b.side, 1)} mm sides</title></polyline>`;
    }
    if (b.feed === "upright") out += `<line x1="0" y1="${-b.t}" x2="0" y2="${b.t}" stroke="${T.s2}" stroke-width="3"/>`;
    const fs = Math.max(10, xr / 14), lab = (txt, x, y, anchor) => `<text x="${x}" y="${y}" font-size="${fs.toFixed(1)}" fill="${T.ink2}" font-family="${T.sans}" text-anchor="${anchor || "middle"}">${txt}</text>`;
    out += lab(`${fmt(b.S, 1)} mm in front of the rods`, 0, b.H / 2 + fs * 1.3);
    svg.innerHTML = out;
    return `From in front: the wire ${fmt(2 * far, 0)} mm across; the reflector ${fmt(b.W, 0)} x ${fmt(b.H, 0)} mm, ${ys.length} rods`;
  }

  function cutHtml() {
    const d = S.design, b = d.biquad, rows = BQ().cutRows(d), n = BQ().rodsOf(b).length, flat = b.feed === "flat";
    return `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.3 mm.</span></div>
      <table class="tbl"><thead><tr><th>Cut</th><th>Length</th><th>Of</th><th>For</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.count} ×</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${fmt(r.d, 3)} mm ${r.material}</td><td>${esc(r.name)}: ${esc(r.note)}</td></tr>`).join("")}
      </tbody></table>
      <p><b>The diamonds.</b> ${fmt(b.side, 1)} mm a side on the wire's centreline (the lengths above are along it). Bend every corner round a 6 mm bar or drill shank: 4 mm on the centreline, as the model has it. ${flat
        ? `Each diamond's two ends finish level, ${2 * b.t} mm apart, ${b.u} mm long from the middle, so they go into the arm's flat head from its side.`
        : `One diamond's ends run on as straight stubs down through the arm's top and bottom holes into the window, ${fmt(d.gap, 0)} mm apart; the other's ends are soldered onto the stubs at the arm's faces.`}</p>
      <p><b>The reflector.</b> ${n / 2} rods each side, ${fmt(b.sp, 0)} mm apart, through a top and a bottom rail; the middle two are ${fmt(b.sp / 2, 1)} mm either side of the post and go through its blocks, which pins the rails. The rods don't connect to anything.</p>
      <p><b>Feed.</b> ${flat ? "In the window, the two upper ends soldered together to the coax's centre conductor and the two lower ends to its braid" : "The coax across the stubs' gap in the window, centre to the upper stub, braid to the lower"}, as short as you can, with a ferrite choke where the coax leaves the arm. No match: it's close to 50 ohm.</p>
      <p class="note">Tuning: sweep it with the NanoVNA at the connector. Low in frequency: the diamonds are a little big; bend the far tips in, or cut and rejoin. Moving the diamonds away from the reflector raises the feed resistance, toward it lowers it. The Design tab's sizes take what you measure.</p>`;
  }
  function cutText() {
    const d = S.design, b = d.biquad, rows = BQ().cutRows(d);
    return [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `Biquad, ${fmt(d.f0, 3)} MHz: diamonds ${b.side} mm a side, ${b.S} mm in front of the reflector (${b.W} x ${b.H} mm of rods every ${b.sp} mm).`, "",
      ...rows.map((r) => `${r.name.padEnd(22)} ${r.count} x ${r.L.toFixed(1)} mm, ${r.d} mm ${r.material} (${r.note})`), "",
      "Bend every corner round a 6 mm bar. Feed: coax at the middle, with a ferrite choke where it leaves the arm. No match."].join("\n");
  }

  const MOUNTS = [["mast", "Mast clamp (the DuvYagi's)"], ["pole", "Painter pole"], ["tripod", "Camera tripod"], ["none", "None"]];
  A.kindScreens(V, {
    p: "bq", title: "Biquad", noun: "a biquad", block: "biquad",
    controls: () => `<span class="label-h">Reflector</span><div class="seg" id="bq-dims" role="group" aria-label="The reflector's size">${Object.keys(BQ().SIZES).map((k) => `<button data-z="${k}">${esc(BQ().SIZES[k].name)}</button>`).join("")}</div>
      <span class="label-h">Into the arm</span><div class="seg" id="bq-into" role="group" aria-label="How the wire's ends go into the arm">${Object.keys(BQ().FEEDS).map((k) => `<button data-f="${k}">${esc(BQ().FEEDS[k].name)}</button>`).join("")}</div>
      <label class="row">Mast <select id="bq-mast">${A.MAST_CHOICES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>`,
    bind() {
      $$("#bq-dims button").forEach((b) => { b.onclick = () => remake({ size: b.dataset.z }); });
      $$("#bq-into button").forEach((b) => { b.onclick = () => remake({ feed: b.dataset.f }); });
      $("#bq-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) S.design.mast.on = false; else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = BQ().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
    },
    sync() {
      const d = S.design;
      $$("#bq-dims button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.z === d.biquad.size));
      $$("#bq-into button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.f === d.biquad.feed));
      $("#bq-mast").value = String(d.mast.on ? d.mast.d : 0);
    },
    what() {
      const d = S.design, b = d.biquad, p = BQ().PRESETS[b.size + "-" + b.feed] || {}, z = BQ().SIZES[b.size], f = BQ().FEEDS[b.feed];
      return `${z.what} ${f.what} Diamonds of 2 mm (12 AWG) copper wire, the reflector of 1/8 in brass rods in printed rails. Tuned at 910.525 MHz for the worst of no mast and 25, 42 and 48 mm steel masts behind the reflector: about ${fmt(p.worstGain, 1)} dBi, SWR ${fmt(p.worstSwr, 2)} or better over the band and 4.6 MHz past each end, with no match.`
        + (b.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those sizes, which is close but not tuned.` : "");
    },
    plan: { id: "plan", title: "From in front", aria: "The antenna from in front: the two diamonds over the reflector's rods", draw: drawPlan },
    sizes: { note: "Mm. Change one to see what a build error does; the reflector is set by its rails.",
      list: SIZES.map(([k, n, o]) => [k, n, o]),
      get: (k) => S.design.biquad[k], set: setSize, reset: () => remake({}),
      off: () => { const t = tuned(), b = S.design.biquad; return SIZES.some(([k]) => Math.abs(b[k] - t[k]) > 0.06); } },
    rods: () => "<thead><tr><th>Part</th><th>How many</th><th>Cut</th><th>Of</th><th></th></tr></thead><tbody>" +
      BQ().cutRows(S.design).map((r) => `<tr><td>${esc(r.name)}</td><td>${r.count}</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${fmt(r.d, 3)} mm ${r.material}</td><td class="note">${esc(r.note)}</td></tr>`).join("") + "</tbody>",
    feed: () => `The coax goes straight to the diamonds' middle, with a ferrite choke on it where it leaves the arm. The rods aren't connected to anything.`,
    patternNote: "Forward at 0°, the reflector's side at 180°.",
    notYet: "This tab is written around a Yagi's rods along a boom. The Design tab shows how the antenna does, and its sizes take what you measure: put in the diamonds' side and their distance from the reflector as built to see what they do. To tune one: sweep it with the NanoVNA at the connector. If the valley is low in frequency, the diamonds are a little big; moving them away from the reflector raises the feed resistance.",
    cut: { title: "Cut list and assembly", html: cutHtml, text: cutText },
    print: { mounts: MOUNTS, first: "Not printed yet. Print a rail, a post and a spreader half first and check them against your rod, wire and bolts.",
      what: () => (S.design.biquad.feed === "flat"
        ? "The arm runs from the same tail as every Yagi Studio boom, so the same mounts fit, through a post at the reflector's middle, and turns flat and wider at its tip, where the wire's ends go in level from each side. The posts hold the rails, which hold the reflector's rods; a spreader holds the diamonds' far tips."
        : "The arm runs from the same tail as every Yagi Studio boom, so the same mounts fit, through a post at the reflector's middle, to the feed at its tip. The posts hold the rails, which hold the reflector's rods; a spreader holds the diamonds' far tips."),
      build: (wasm, design, opts) => YS.BIQUAD_PARTS.build(wasm, design, opts),
      notes: (design, R) => YS.BIQUAD_PARTS.notes(design, R) },
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
