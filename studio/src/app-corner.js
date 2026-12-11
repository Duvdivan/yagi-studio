/*
 * Yagi Studio app: the corner reflector's path through the tabs (src/corner.js, src/corner-parts.js). EXPERIMENTAL: designed
 * and checked on the computer, not built or swept (the owner's ask, 2026-12-10: in the experimental zone until one is built).
 * Its screens are made by src/app-kinds.js from what's here.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;
  const CR = () => YS.corner;
  const fmt = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  const SIZES = [["S", "Dipole from the vertex", { min: 20, max: 400 }], ["Ld", "Dipole, tip to tip", { min: 50, max: 400 }]];

  /** New design: a corner reflector of one wavelength sides at the chosen network's frequency. */
  A.newCorner = (radio) => {
    A.loadDesign(YS.makeDesign(CR().make({ size: "big", f0: radio.f, radio })), true);
    A.go("design");
  };
  const V = A.addKind({ kind: "corner", name: "Corner reflector", what: "a beam: a dipole in front of two rod reflectors at 90 degrees, about 9 to 10 dBi", prefix: "cr", solve: { quality: "draft", points: 41 },
    test: (d) => !!(YS.corner && YS.corner.isCorner(d)),
    card: { title: "A corner reflector", text: "A dipole in front of two reflectors of upright rods meeting at 90 degrees: about 9 to 10 dBi, a very deep null behind, a feed near 50 ohm over a wide band and forgiving of build errors. Large: 330 or 470 mm across the front, 250 or 300 mm tall.", start: A.newCorner } });

  function remake(change) {
    const d = S.design, o = Object.assign({ size: d.corner.size, f0: d.f0, band: d.band, radio: d.radio, mastD: d.mast.on ? d.mast.d : 0 }, change);
    const made = YS.makeDesign(CR().make(o));
    made.tune = d.tune;
    A.loadDesign(made, true);
  }
  function setSize(k, v) {
    const d = S.design, c = d.corner;
    c[k] = Math.round(v * 100) / 100;
    const e = CR().elementsOf(c)[0];
    Object.assign(d.elements[0], { x: e.x, L: e.L });
    A.commit(); A.designChanged(true);
  }
  const tuned = () => { const d = S.design, p = CR().PRESETS[d.corner.size], k = CR().F_REF / d.f0; return { S: p.S * k, Ld: p.Ld * k }; };

  /* From above: the vertex on the left, the two reflectors' rods, the dipole on the centre line, the arm and the mast behind. */
  function drawPlan(svg) {
    const d = S.design, c = d.corner, T = YS.tokens(), rods = CR().rodsOf(c), e = d.elements[0], h = c.angle / 2 * Math.PI / 180;
    const mastX = d.mast.on ? -d.mast.behind : null, pad = 30;
    const x0 = Math.min(-CR().VERTEX_IN - 40, mastX == null ? 0 : mastX - d.mast.d / 2) - pad, x1 = Math.max(c.side * Math.cos(h), e.x) + pad, yr = c.side * Math.sin(h) + pad;
    svg.setAttribute("viewBox", `${x0} ${-yr} ${x1 - x0} ${2 * yr}`);
    let out = `<rect x="${-CR().VERTEX_IN - 40}" y="-8" width="${e.x + CR().VERTEX_IN + 52}" height="16" rx="2" fill="${T.axis}" opacity="0.45"><title>The arm, from the mount to the dipole</title></rect>`;
    for (const s of [-1, 1]) out += `<line x1="0" y1="0" x2="${c.side * Math.cos(h)}" y2="${-s * c.side * Math.sin(h)}" stroke="${T.axis}" stroke-width="6" opacity="0.5"/>`;
    if (mastX != null) out += `<circle cx="${mastX}" cy="0" r="${d.mast.d / 2}" fill="${T.pin}" opacity="0.5"><title>${fmt(d.mast.d, 1)} mm metal mast, ${fmt(d.mast.behind, 0)} mm behind the vertex</title></circle>`;
    out += rods.map((r) => `<circle cx="${r.x.toFixed(2)}" cy="${(-r.y).toFixed(2)}" r="${Math.max(CR().ROD.d / 2, 2)}" fill="${T.s1}"><title>Reflector rod, ${fmt(c.rodLen, 0)} mm</title></circle>`).join("");
    out += `<circle cx="${e.x}" cy="0" r="${Math.max(e.d / 2, 2.5)}" fill="${T.s2}"><title>The dipole, ${fmt(e.L, 1)} mm</title></circle>`;
    const fs = Math.max(10, (x1 - x0) / 28), lab = (txt, x, y, anchor) => `<text x="${x}" y="${y}" font-size="${fs.toFixed(1)}" fill="${T.ink2}" font-family="${T.sans}" text-anchor="${anchor || "middle"}">${txt}</text>`;
    out += `<line x1="0" y1="14" x2="${e.x}" y2="14" stroke="${T.ink2}" stroke-width="0.6"/>` + lab(`S ${fmt(c.S, 1)}`, e.x / 2, 16 + fs * 1.2);
    out += lab(`${fmt(c.side, 0)} mm, a rod every ${fmt(c.sp, 0)}`, c.side * Math.cos(h) / 2 + fs, -c.side * Math.sin(h) / 2 - fs / 2, "start");
    out += lab("forward →", x1 - pad, yr - 8, "end");
    svg.innerHTML = out;
    return `${fmt(2 * c.side * Math.sin(h), 0)} mm across the front, ${fmt(c.rodLen, 0)} mm tall`;
  }

  function cutHtml() {
    const d = S.design, c = d.corner, e = d.elements[0], rows = CR().cutRows(d), n = CR().rodsOf(c).length;
    return `<div class="row"><span class="exp-badge">Experimental: untested</span><span class="note">Not built or swept yet. Cut to ±0.3 mm.</span></div>
      <table class="tbl"><thead><tr><th>Cut</th><th>Length</th><th>Of</th><th>For</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.count} ×</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${fmt(r.d, 3)} mm ${r.material}</td><td>${esc(r.name)}: ${esc(r.note)}</td></tr>`).join("")}
      </tbody></table>
      <p><b>The reflectors.</b> ${n / 2} rods on each side, through the holes of a top and a bottom rail, standing 2 mm past each rail's outer face. The rails' holes set the ${fmt(c.sp, 0)} mm spacing; a drop of CA at each hole holds the rods square. The rods don't connect to anything: each reflector works as a sheet for a vertical wave because they're close together.</p>
      <p><b>The frame.</b> One post goes over the arm at the vertex and the other under it, bolted together through the arm; each reflector's rails slide into the posts' blocks at 45 degrees either side of the arm and take an M3 screw each. The two reflectors meet at ${fmt(c.angle, 0)} degrees.</p>
      <p><b>The dipole.</b> Two halves of ${fmt((e.L - d.gap) / 2, 1)} mm, through the arm's solder window and holes, ${fmt(d.gap, 0)} mm apart: ${fmt(e.L, 1)} mm tip to tip, ${fmt(c.S, 1)} mm ahead of the vertex.</p>
      <p><b>Feed.</b> Solder the coax across the dipole's gap, centre conductor to one half and braid to the other, with the shortest leads you can, and put a ferrite choke on the coax where it leaves the arm. No match: it's close to 50 ohm.</p>
      <p class="note">Tuning: sweep it with the NanoVNA at the connector. Low in frequency: trim each dipole tip 0.5 mm at a time. High: they were cut short. Moving the dipole toward the vertex lowers its feed resistance, away raises it; the gain hardly changes between about 80 and 110 mm. The Design tab's sizes take what you measure.</p>`;
  }
  function cutText() {
    const d = S.design, c = d.corner, rows = CR().cutRows(d);
    return [`${d.name}: cut list. EXPERIMENTAL: NOT BUILT OR SWEPT.`, `Corner reflector, ${fmt(d.f0, 3)} MHz: sides ${c.side} mm at ${c.angle} degrees, rods every ${c.sp} mm; the dipole ${c.S} mm ahead of the vertex.`, "",
      ...rows.map((r) => `${r.name.padEnd(16)} ${r.count} x ${r.L.toFixed(1)} mm, ${r.d} mm ${r.material} (${r.note})`), "",
      "Feed: coax across the dipole's gap, with a ferrite choke where it leaves the arm. No match."].join("\n");
  }

  const MOUNTS = [["mast", "Mast clamp (the DuvYagi's)"], ["pole", "Painter pole"], ["tripod", "Camera tripod"], ["none", "None"]];
  A.kindScreens(V, {
    p: "cr", title: "Corner reflector", noun: "a corner reflector", block: "corner",
    controls: () => `<span class="label-h">Size</span><div class="seg" id="cr-dims" role="group" aria-label="The reflectors' size">${Object.keys(CR().SIZES).map((k) => `<button data-z="${k}">${esc(CR().SIZES[k].name)}</button>`).join("")}</div>
      <label class="row">Mast <select id="cr-mast">${A.MAST_CHOICES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>`,
    bind() {
      $$("#cr-dims button").forEach((b) => { b.onclick = () => remake({ size: b.dataset.z }); });
      $("#cr-mast").onchange = (e) => {
        const v = +e.target.value;
        if (!v) S.design.mast.on = false; else { S.design.mast.on = true; S.design.mast.d = v; S.design.mast.behind = CR().mastAt(S.design); }
        A.commit(); A.designChanged(true);
      };
    },
    sync() {
      const d = S.design;
      $$("#cr-dims button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.z === d.corner.size));
      $("#cr-mast").value = String(d.mast.on ? d.mast.d : 0);
    },
    what() {
      const d = S.design, c = d.corner, p = CR().PRESETS[c.size] || {}, z = CR().SIZES[c.size];
      return `${z.what} Reflectors of 1/8 in brass rods in printed rails, the dipole of 1/8 in rod on the arm. Tuned at 910.525 MHz for the worst of no mast and 25, 42 and 48 mm steel masts behind the vertex: about ${fmt(p.worstGain, 1)} dBi, SWR ${fmt(p.worstSwr, 2)} or better over the band and 4.6 MHz past each end, with no match.`
        + (c.scaledFrom ? ` This one is scaled to ${fmt(d.f0, 3)} MHz from those sizes, which is close but not tuned.` : "");
    },
    plan: { id: "plan", title: "From above", aria: "The antenna from above: the two reflectors' rods, the dipole and the arm", draw: drawPlan },
    sizes: { note: "Mm. Change one to see what a build error does; the reflectors are set by their rails.",
      list: SIZES.map(([k, n, o]) => [k, n, o]),
      get: (k) => S.design.corner[k], set: setSize, reset: () => remake({}),
      off: () => { const t = tuned(), c = S.design.corner; return SIZES.some(([k]) => Math.abs(c[k] - t[k]) > 0.01); } },
    rods: () => "<thead><tr><th>Part</th><th>How many</th><th>Cut</th><th>Rod</th><th></th></tr></thead><tbody>" +
      CR().cutRows(S.design).map((r) => `<tr><td>${esc(r.name)}</td><td>${r.count}</td><td><b>${fmt(r.L, 1)} mm</b></td><td>${fmt(r.d, 3)} mm ${r.material}</td><td class="note">${esc(r.note)}</td></tr>`).join("") + "</tbody>",
    feed: () => `The coax goes straight to the dipole's gap, with a ferrite choke on it where it leaves the arm. The rods aren't connected to anything.`,
    patternNote: "Forward at 0°, the vertex's side at 180°.",
    notYet: "This tab is written around a Yagi's rods along a boom. The Design tab shows how the antenna does, and its sizes take what you measure: put in the dipole's length and its distance from the vertex as built to see what they do. To tune one: sweep it with the NanoVNA at the connector. If the valley is low in frequency, trim the dipole's tips a little at a time (0.5 mm each); if it's high, they were cut short. Moving the dipole toward the vertex lowers the feed resistance.",
    cut: { title: "Cut list and assembly", html: cutHtml, text: cutText },
    print: { mounts: MOUNTS, first: "Not printed yet. Print a rail and a post first and check them against your rod and bolts.",
      what: () => "The arm carries the dipole at its tip and runs back through the vertex to the same tail as every Yagi Studio boom, so the same mounts fit. A post over the arm and one under it hold the rails, which hold the reflectors' rods.",
      build: (wasm, design, opts) => YS.CORNER_PARTS.build(wasm, design, opts),
      notes: (design, R) => YS.CORNER_PARTS.notes(design, R) },
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
