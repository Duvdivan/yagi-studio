/*
 * Yagi Studio app: the loop Yagi's path through the tabs (src/loopyagi.js, src/loopyagi-parts.js). EXPERIMENTAL: designed and
 * checked on the computer, not built or swept (the owner's ask, 2026-12-10: in the experimental zone until one is built).
 * Its screens are made by src/app-kinds.js from what's here.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const LY = () => YS.loopyagi;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));

  /** New design: a loop Yagi of four loops (the owner's default) at the chosen network's frequency. */
  A.newLoopYagi = (radio) => {
    A.loadDesign(YS.makeDesign(LY().make({ n: 4, f0: radio.f, radio })), true);
    A.go("design");
  };
  const V = A.addKind({ kind: "loopyagi", name: "Loop Yagi", what: "a beam of square wire loops along a boom, about 8 to 13 dBi", prefix: "ly", solve: { quality: "draft", points: 41 },
    test: (d) => !!(YS.loopyagi && YS.loopyagi.isLoop(d)),
    card: { title: "A loop Yagi", text: "A Yagi of square loops of 2 mm copper wire instead of rods, 2 to 8 of them: each loop gains about a dB over a rod, so it's shorter for its gain, and it feeds near 50 ohm with no match. The loops stand out to one side of the boom, each one's near side through it as a Yagi's rod.", start: A.newLoopYagi } });

  function remake(change) {
    const d = S.design, o = Object.assign({ n: d.loop.n, f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.on ? d.mast.d : 0 }, change);
    const made = YS.makeDesign(LY().make(o));
    made.tune = d.tune;
    A.loadDesign(made, true);
  }
  /* The sizes: each loop's side, and each loop's place along the boom from the reflector. */
  const sizeList = () => {
    const els = S.design.elements, out = [];
    els.forEach((e, i) => out.push([`L${i}`, `${e.name}: side`, { min: 40, max: 200 }]));
    els.forEach((e, i) => { if (i > 0) out.push([`x${i}`, `${e.name}: from the reflector`, { min: 10, max: 2000 }]); });
    return out;
  };
  const getSize = (k) => { const e = S.design.elements[+k.slice(1)]; return k[0] === "L" ? e.L : e.x; };
  function setSize(k, v) {
    const e = S.design.elements[+k.slice(1)], r = Math.round(v * 10) / 10;
    if (k[0] === "L") e.L = r; else e.x = r;
    A.commit(); A.designChanged(true);
  }
  const tuned = () => { const d = S.design; return YS.makeDesign(LY().make({ n: d.loop.n, f0: d.f0 })).elements; };

  /* From above: the boom along the bottom, each loop a line standing out to the screws' side, the mast behind. */
  function drawPlan(svg) {
    const d = S.design, T = YS.tokens(), els = d.elements, side = d.loop.side || -1, big = Math.max(...els.map((e) => e.L));
    const mastX = d.mast.on ? -d.mast.behind : null, last = els[els.length - 1].x, pad = 30;
    const x0 = Math.min(-40, mastX == null ? 0 : mastX - d.mast.d / 2) - pad, x1 = last + 10 + pad + 30;
    const yTop = -18 - pad, yBot = big + 40;      // screen y: the loops go down the screen (to the screws' side)
    svg.setAttribute("viewBox", `${x0} ${yTop} ${x1 - x0} ${yBot - yTop}`);
    const fs = Math.max(9, (x1 - x0) / 34), lab = (txt, x, y, anchor) => `<text x="${x}" y="${y}" font-size="${fs.toFixed(1)}" fill="${T.ink2}" font-family="${T.sans}" text-anchor="${anchor || "middle"}">${txt}</text>`;
    let out = `<rect x="-40" y="-8" width="${last + 50}" height="16" rx="2" fill="${T.axis}" opacity="0.45"><title>The boom, its tail on the left for the mount</title></rect>`;
    if (mastX != null) out += `<circle cx="${mastX}" cy="0" r="${d.mast.d / 2}" fill="${T.pin}" opacity="0.5"><title>${fmt(d.mast.d, 1)} mm metal mast, ${fmt(d.mast.behind, 0)} mm behind the reflector</title></circle>`;
    els.forEach((e, i) => {
      const col = e.type === "driven" ? T.s2 : T.s1;
      out += `<line x1="${e.x}" y1="0" x2="${e.x}" y2="${-side * e.L}" stroke="${col}" stroke-width="${Math.max(e.d, 2.5)}" stroke-linecap="round"><title>${esc(e.name)}: a ${fmt(e.L, 1)} mm square loop, ${fmt(e.x, 1)} mm from the reflector</title></line>`;
      out += lab(esc(e.name === "Reflector" ? "R" : e.name === "Driven" ? "DE" : e.name), e.x, -side * e.L + fs * 1.3);
      out += lab(fmt(e.L, 1), e.x, -side * e.L + fs * 2.5);
      if (i > 0) out += lab(fmt(e.x - els[i - 1].x, 1), (e.x + els[i - 1].x) / 2, -12);
    });
    out += lab("forward →", x1 - pad, yBot - 8, "end");
    svg.innerHTML = out;
    return `${els.length} loops on ${fmt(last, 0)} mm of boom; the loops stand ${fmt(big, 0)} mm out to the side and as tall.`;
  }

  function cutHtml() {
    const d = S.design, rows = LY().cutRows(d), lp = d.loop, J = LY().JOIN;
    return `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.5 mm.</span></div>
      <table class="tbl"><thead><tr><th>Cut</th><th>Length</th><th>Of</th><th>For</th></tr></thead><tbody>
        ${rows.map((r) => r.role === "driven"
          ? `<tr><td>2 ×</td><td><b>${fmt(r.L / 2, 1)} mm</b></td><td>${esc(LY().WIRE.name)}</td><td>${esc(r.name)}: the two halves of the ${fmt(r.side, 1)} mm fed loop</td></tr>`
          : `<tr><td>1 ×</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${esc(LY().WIRE.name)}</td><td>${esc(r.name)}: the ${fmt(r.side, 1)} mm loop</td></tr>`).join("")}
        <tr><td>${rows.length} ×</td><td><b>${J.sleeve} mm</b></td><td>1/8 in (3.2 mm) brass tube, about 2.5 mm inside</td><td>a sleeve joining each loop's ends at its far side</td></tr>
      </tbody></table>
      <p><b>The wire.</b> Solid copper 2 mm (12 AWG) across, for example stripped from solid house cable. Straighten it before cutting (pull it, or roll it under a board). The sides are on the wire's centreline, the corners bent round ${fmt(lp.radius, 0)} mm on the centreline: each former's channel sets both.</p>
      <p><b>The fed loop</b> is two halves, each bent round its former's upper or lower half from the tick on the far edge, then pushed into the boom's solder window from above or below as a Yagi's driven element is, ${fmt(d.gap, 0)} mm apart there. Solder the coax across the gap with the shortest leads you can and a ferrite choke on the coax below the boom; join the halves' far ends in a sleeve and solder it.</p>
      <p><b>Every other loop</b> is one wire: push it through its hole until its ends stand out equally above and below the boom, hold its former against the boom (the notch round it, on the screws' side), and bend the wire round the former: top corner, along, far corner, down to the tick; the same below. Butt the ends in a sleeve at the tick and solder it. Then turn the former in the loop's plane and slide it out sideways, and tighten the loop's screw.</p>
      <p class="note">Tuning: sweep it with the NanoVNA at the connector. The fed loop's size sets where the valley falls: if it's well off, measure the loops' sides on the centreline and put them in the Design tab's sizes to see which is off. Rebending a loop on its former is easier than cutting another.</p>`;
  }
  function cutText() {
    const d = S.design, rows = LY().cutRows(d), J = LY().JOIN;
    return [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `Loop Yagi, ${fmt(d.f0, 3)} MHz: ${rows.length} square loops of ${LY().WIRE.name}, corners round ${d.loop.radius} mm on the centreline.`, "",
      ...rows.map((r) => r.role === "driven" ? `${r.name.padEnd(10)} 2 x ${(r.L / 2).toFixed(1)} mm (the halves of a ${r.side} mm loop, ${d.gap} mm gap in the solder window)` : `${r.name.padEnd(10)} 1 x ${r.L.toFixed(1)} mm (a ${r.side} mm loop)`),
      `Sleeves     ${rows.length} x ${J.sleeve} mm of 1/8 in brass tube, one at each loop's far side`, "",
      "Feed: coax across the fed loop's gap, with a ferrite choke where it leaves the boom. No match."].join("\n");
  }

  const MOUNTS = [["mast", "Mast clamp (the DuvYagi's)"], ["pole", "Painter pole"], ["tripod", "Camera tripod"], ["none", "None"]];
  A.kindScreens(V, {
    p: "ly", title: "Loop Yagi", noun: "a loop Yagi", block: "loop",
    controls: () => `<span class="label-h">Loops</span><div class="seg" id="ly-count" role="group" aria-label="How many loops">${LY().COUNTS.map((n) => `<button data-n="${n}"${LY().PRESETS[n] ? "" : " disabled"}>${n}</button>`).join("")}</div>
      <label class="row">Mast <select id="ly-mast">${A.MAST_CHOICES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>`,
    bind() {
      $$("#ly-count button").forEach((b) => { b.onclick = () => remake({ n: +b.dataset.n }); });
      $("#ly-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) S.design.mast.on = false; else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = LY().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
    },
    sync() {
      const d = S.design;
      $$("#ly-count button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.n === d.loop.n));
      $("#ly-mast").value = String(d.mast.on ? d.mast.d : 0);
    },
    what() {
      const d = S.design, n = d.loop.n, p = LY().PRESETS[n] || {};
      const narrow = p.worstSwr > 1.45 ? ` Two loops are a narrow beam: SWR ${fmt(p.swrBand, 2)} at the band's edges, ${fmt(p.worstSwr, 2)} 4.6 MHz past them.` : ` SWR ${fmt(p.worstSwr, 2)} or better over the band and 4.6 MHz past each end, with no match.`;
      return `${n} square loops of ${LY().WIRE.name} on ${fmt(d.elements[n - 1].x, 0)} mm of boom. Tuned at 910.525 MHz for the worst of no mast and 25, 42 and 48 mm steel masts behind the reflector: about ${fmt(p.worstGain, 1)} dBi (${fmt(p.worstGain - 2.15, 1)} dBd).${narrow}`
        + (d.loop.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those sizes, which is close but not tuned.` : "");
    },
    plan: { id: "plan", title: "From above", aria: "The antenna from above: the boom and each loop standing out to one side", draw: drawPlan },
    sizes: { note: "Mm, on the wire's centreline. Change one to see what a build error does.",
      list: sizeList, get: getSize, set: setSize, reset: () => remake({}),
      off: () => { const t = tuned(), els = S.design.elements; return els.length !== t.length || els.some((e, i) => Math.abs(e.L - t[i].L) > 0.01 || Math.abs(e.x - t[i].x) > 0.01); } },
    rods: () => "<thead><tr><th>Loop</th><th>Side</th><th>From the reflector</th><th>Wire to cut</th><th></th></tr></thead><tbody>" +
      LY().cutRows(S.design).map((r, i) => `<tr><td>${esc(r.name)}</td><td>${fmt(r.side, 1)} mm</td><td>${fmt(S.design.elements[i].x, 1)} mm</td><td><b>${r.role === "driven" ? "2 × " + fmt(r.L / 2, 1) : fmt(r.L, 1)} mm</b></td><td class="note">${esc(r.note)}</td></tr>`).join("") + "</tbody>",
    feed: () => "The coax goes straight to the fed loop's gap in the solder window, with a ferrite choke on it where it leaves the boom. No match: the loop feeds near 50 ohm.",
    patternNote: "Forward at 0°, the reflector's side at 180°.",
    notYet: "This tab is written around a Yagi's straight rods. The Design tab shows how the antenna does, and its sizes take what you measure: put in each loop's side and place as built to see what they do. To tune one: sweep it with the NanoVNA at the connector; the fed loop's size sets where the valley falls.",
    cut: { title: "Cut list and assembly", html: cutHtml, text: cutText },
    print: { mounts: MOUNTS, first: "Not printed yet. Print the hole test coupon first and check your wire in it, then one former and check its channel's floor with calipers.",
      what: () => "A Yagi Studio boom with a hole for each loop's near side, its screws, the fed loop's solder window and the same tail as every boom, so the same mounts fit; and a former for each loop to bend it round.",
      build: (wasm, design, opts) => YS.LOOP_PARTS.build(wasm, design, opts),
      notes: (design, R) => YS.LOOP_PARTS.notes(design, R) },
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
