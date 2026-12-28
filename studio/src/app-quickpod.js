/*
 * Yagi Studio app: Quick Build's node pod (the owner's ask, 2026-12-28), beside its two antennas: the sealed housing that puts a node and
 * its battery up the mast with either DuvYagi, step by step, and made the way the one that's been built was made (a pouch cell, a Heltec
 * V4, a solar panel's swivel on its top, no drip hood; PLAN.md, 2026-12-03). Every other choice is on the 3D print tab.
 *
 * As in Quick Build, nothing here is its own copy: the files are the 3D print tab's, and the drawings are worked out from the same
 * layout (src/pod.js), so a change to the pod reaches them too. The photos (src/quick/pod_*.jpg) are of the one that's been built, the
 * owner's, 2026-12-28; the one on its pole has its background blurred, as they asked. The core goes in either way round, and the drawings
 * have it as that one does: turned so that the SMA is on the side the antenna's coax comes out of.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app;
  const { esc } = A;

  const BUILT = Object.assign({}, YS.POD.OPTIONS, { top: "mount", hood: "no" });
  /* What to print for it, in the order to print it. The rest of the 3D print tab's list belongs to other choices. */
  const PARTS = ["pod_core", "pod_peakmesh_test", "pod_body", "pod_ring", "pod_seal_tpu", "pod_boom_wedge"];
  const FIRST = { pod_core: "Print it first, and try your parts in it. ", pod_peakmesh_test: "Only for a PeakMesh Pro charger. " };

  let L = null;
  const lay = () => (L = L || YS.POD.layout(BUILT, { Ht: 38.3, w: 16, m: 0, zb: () => -19.15 }));      // on a level boom: the drawings don't show its slope
  const size = () => { const l = lay(); return { across: 2 * l.R_OUT, tall: l.Z_TOP, cone: l.Z_CEIL, oring: l.ORING }; };

  /* ---------- the drawings: in mm as the pod stands, x toward the antenna, z up ---------- */
  const NOSE_UP = 12.2, DISC = 36, POLE = 42;      // the nose's top over its socket; the swivel's disc; the mast drawn
  /** The body from the side. */
  function outline(l) {
    const r = l.R_OUT, w = l.BOSS_R, b = l.BACK, nt = l.sock_top(45) + NOSE_UP, g = l.Z_BOSS + DISC - w;
    return [[r, 0], [r, l.Z_NOSE0 - (l.X_MOUTH - r)], [l.X_MOUTH, l.Z_NOSE0], [l.X_MOUTH, nt], [r, nt], [r, l.Z_CYL], [w, l.Z_BOSS], [DISC, g], [DISC, l.Z_TOP], [-DISC, l.Z_TOP], [-DISC, g], [-w, l.Z_BOSS],
      [b.x, b.top], [b.x, b.low], [-r, b.low - (-r - b.x)], [-r, 0]];
  }
  const svg = (W, H, label, s) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${s}</svg>`;
  /** px from mm: { X, Z, poly, box, line }. */
  function pen(ox, oz, k) {
    const X = (x) => +(ox + x * k).toFixed(1), Z = (z) => +(oz - z * k).toFixed(1);
    return { X, Z, k, poly: (pts, cls) => `<polygon class="${cls}" points="${pts.map(([x, z]) => X(x) + "," + Z(z)).join(" ")}"/>`,
      box: (x0, x1, z0, z1, cls, r) => `<rect class="${cls}" x="${X(x0)}" y="${Z(z1)}" width="${((x1 - x0) * k).toFixed(1)}" height="${((z1 - z0) * k).toFixed(1)}"${r ? ` rx="${(r * k).toFixed(1)}"` : ""}/>`,
      path: (d, cls) => `<path class="${cls}" d="${d.map((c) => (typeof c === "string" ? c : X(c[0]) + " " + Z(c[1]))).join(" ")}"/>` };
  }
  /** A camera-style solar panel on its swivel, on the pod's top, seen edge on. */
  const panel = (p, z) => {
    const t = 0.72, c = Math.cos(t), s = Math.sin(t), at = [-3, z + 30], u = (a, b) => [at[0] - a * c - b * s, at[1] + a * -s + b * c];
    return p.box(-35, 35, z, z + 5, "qp-metal", 1.5) + p.path(["M", [0, z + 5], "L", [0, z + 27]], "qp-arm") + p.poly([u(-52, 0), u(52, 0), u(52, 6), u(-52, 6)], "qp-panel");
  };

  /** The card's picture: the pod on a mast's top with the antenna's first rods, to scale. */
  function side(a, el) {
    const l = lay(), W = el.clientWidth || 300, H = el.clientHeight || 170, lowest = -46, highest = 214, k = (H - 6) / (highest - lowest), p = pen(118 * k + 8, H - 3 + lowest * k, k);
    const mx = l.BACK.apex - POLE / 2 / Math.sin(l.BACK.half), zb = l.Z_B, x0 = l.X_MOUTH + 15, half = (x) => 19.1 - Math.max(0, x - x0) * 0.024, end = x0 + a.rods[a.rods.length - 1].x + 10;
    let s = p.box(mx - POLE / 2, mx + POLE / 2, lowest - 10, l.BACK.top + 6, "qp-mast");
    s += p.poly([[l.X_MOUTH, zb - half(0)], [l.X_MOUTH, zb + half(0)], [end, zb + half(end)], [end, zb - half(end)]], "qp-boom");
    a.rods.forEach((r) => { const x = x0 + r.x; s += r.driven ? p.path(["M", [x, zb - r.L / 2], "L", [x, zb - 2], "M", [x, zb + 2], "L", [x, zb + r.L / 2]], "qp-de") : p.path(["M", [x, zb - r.L / 2], "L", [x, zb + r.L / 2]], "qp-rod"); });
    s += panel(p, l.Z_TOP) + p.poly(outline(l), "qp-body") + ring(p, l) + l.BACK.straps.map((z) => p.box(mx - POLE / 2 - 1.5, l.BACK.x + 12, z - 6, z + 6, "qp-metal", 1)).join("");
    const g = -l.smaAt[0];      // the antenna's coax, down the front and round to the SMA
    s += p.path(["M", [x0 + 6, zb - 17], "C", [x0 + 4, zb - 60], [40, -44], [g + 6, -40], "Q", [g, -38], [g, -14]], "qp-coax");
    el.innerHTML = svg(W, H, "The node pod on a mast with the antenna's boom in its socket, from the side, to scale", s);
  }
  const ring = (p, l) => p.box(-l.R_RING_OUT, l.R_RING_OUT, -5.5, 10.5, "qp-ring", 1);

  /** Labels down one side: each [lines, x, z], joined to its place by a line. */
  function labels(p, list, right, edge, H) {
    const rows = list.map(([t, x, z]) => ({ t: [].concat(t), tx: p.X(x), ty: p.Z(z) })).sort((q, r) => q.ty - r.ty), LH = 14;
    let y = 0;
    rows.forEach((r) => { r.h = r.t.length * LH; r.y = Math.max(y, Math.min(r.ty - r.h / 2, H - r.h - 2)); y = r.y + r.h + 7; });
    for (let i = rows.length - 1, low = H; i >= 0; i--) { rows[i].y = Math.max(0, Math.min(rows[i].y, low - rows[i].h)); low = rows[i].y - 7; }      // and pushed back up where they ran off the bottom
    return rows.map((r) => {
      const my = r.y + r.h / 2, ex = right ? edge - 4 : edge + 4, bend = right ? ex - 10 : ex + 10;
      return `<path class="qp-lead" d="M${ex} ${my.toFixed(1)} L${bend} ${my.toFixed(1)} L${r.tx} ${r.ty}"/><circle class="qp-dot" cx="${r.tx}" cy="${r.ty}" r="2.4"/>`
        + r.t.map((line, i) => `<text x="${edge}" y="${(r.y + LH * i + 11).toFixed(1)}" text-anchor="${right ? "start" : "end"}">${esc(line)}</text>`).join("");
    }).join("");
  }

  /** What goes where: the pod cut down the middle, from the side. */
  function cut(a, el) {
    const l = lay(), W = el.clientWidth || 460, H = el.clientHeight || 420, side = W < 420 ? 98 : 126, lowest = -40, highest = 168;
    const k = Math.min((W - 2 * side) / 124, (H - 4) / (highest - lowest)), wide = 124 * k, p = pen((W - wide) / 2 + 64 * k, (H + (highest + lowest) * k) / 2, k);
    const B = l.BOARD, C = l.CELL, x1 = l.SPINE[0] + l.SPINE[1] / 2, x0 = l.SPINE[0] - l.SPINE[1] / 2, px = x1 + B.back + 0.3, r = l.R_IN, top = l.CORE_TOP;
    const at = Object.fromEntries(l.ports.map((q) => [q.where, q.xy[0]])), g = -at.back, v = -at.front, m = -l.smaAt[0];
    const box = (u, w, z0, z1, cls, q) => p.box(Math.min(-u, -w), Math.max(-u, -w), z0, z1, cls, q);      // the core's own things, turned with it
    let s = p.poly(outline(l), "qp-body");
    s += p.box(l.X_F, l.X_MOUTH + 0.4, l.sock_bot(45), l.sock_top(45), "qp-hollow") + p.poly([[-r, -0.5], [-r, l.Z_CEIL], [0, l.APEX], [r, l.Z_CEIL], [r, -0.5]], "qp-hollow");
    // the core: its plug, its spine, and what it carries
    s += p.box(-l.R_OUT, l.R_OUT, -2.5, 0.5, "qp-core") + p.box(-27.3, -23.5, 0, 10, "qp-core") + p.box(23.5, 27.3, 0, 10, "qp-core") + box(x0, x1, 0.5, top, "qp-core");
    s += p.box(-r, -r + 2.8, 4.1, 6.9, "qp-seal") + p.box(r - 2.8, r, 4.1, 6.9, "qp-seal");
    s += box(x0 - C.d + 0.6, x0 - 0.3, l.CELL_Z, l.CELL_Z + C.h - 2, "qp-cell", 2.5) + box(x0 - C.d - 1, x0 - C.d + 0.2, l.CELL_Z - 1.5, l.CELL_Z + 52, "qp-core") + box(x0 - C.d - 1, x0, l.CELL_Z - 3, l.CELL_Z - 0.5, "qp-core");
    s += box(px, px + B.t, l.BOARD_Z, l.BOARD_Z + B.l, "qp-pcb") + box(px + B.t, px + B.t + 3.4, l.BOARD_Z + 15, l.BOARD_Z + 44, "qp-part", 0.6) + box(px + B.t, px + B.t + 3.2, l.BOARD_Z - 0.6, l.BOARD_Z + 7, "qp-metal", 0.8);
    s += box(x1 + 2.4, x1 + 4.1, top - 30, top, "qp-pcb qp-ghost") + box(x1 + 4.1, x1 + 8.4, top - 9, top - 1, "qp-part qp-ghost", 0.6);
    // the ports, the solar cable up through the gland and the antenna's plug coming up to the SMA
    s += p.path(["M", [g, lowest], "L", [g, 6], "C", [g, 16], [1 - x0, 12], [-1 - x0, 22]], "qp-cable");
    s += p.box(g - 9.5, g + 9.5, 0.5, 5.5, "qp-port") + p.box(g - 7.5, g + 7.5, -8, -2.5, "qp-port") + p.box(g - 9, g + 9, -21, -8, "qp-port", 3);
    s += p.box(v - 9.2, v + 9.2, 0.5, 7.5, "qp-port") + p.box(v - 9.5, v + 9.5, -16.5, -2.5, "qp-port", 3);
    s += p.path(["M", [m, 7], "C", [m, 20], [1 - px, 6], [-px, l.BOARD_Z + 12]], "qp-tail") + p.box(m - 3.2, m + 3.2, -13.5, 8, "qp-brass") + p.box(m - 4.4, m + 4.4, -6, -2.5, "qp-brass", 0.6) + p.path(["M", [m, lowest + 3], "L", [m, -13]], "qp-coax");
    // the ring, cut: its wall and its lip
    for (const q of [-1, 1]) s += p.poly([[31.5, 10.5], [33.85, 10.5], [33.85, -5.5], [24, -5.5], [24, -2.5], [31.5, -2.5]].map(([x, z]) => [q * x, z]), "qp-ring");
    s += p.box(-35, 35, l.Z_TOP, l.Z_TOP + 5, "qp-metal qp-ghost", 1.5) + p.path(["M", [0, l.Z_TOP + 5], "L", [0, l.Z_TOP + 22]], "qp-arm qp-ghost");
    const e = (W - wide) / 2, off = W < 420 ? 4 : 12;
    s += labels(p, [[["The solar", "panel's swivel"], -30, l.Z_TOP + 3], ["Charger", -x1 - 6, top - 5], ["Heltec V4", -px - 2, l.BOARD_Z + 30], ["Ring", -33, 6], ["Breather", v - 6, -10]], false, e - off, H);
    s += labels(p, [["Battery", -x0 + C.d / 2, l.CELL_Z + 63], [["The boom's", "tail goes in"], 48, l.Z_B - 4], ["Seal", r - 1.4, 5.5], [["Gland: the", "solar cable"], g + 5, -14], [["SMA: the", "antenna"], m + 1, -11]], true, e + wide + off, H);
    el.innerHTML = svg(W, H, "The pod cut down the middle, showing where each part goes", s);
  }

  /** The plug from below, for which hole is which. */
  function base(a, el) {
    const l = lay(), W = el.clientWidth || 300, H = el.clientHeight || 210, k = Math.min((H - 8) / 72, (W / 2 - 82) / 34), p = pen(W / 2, H / 2, k), at = Object.fromEntries(l.ports.map((q) => [q.where, q.xy]));
    const round = (x, z, d, cls) => `<circle class="${cls}" cx="${p.X(x)}" cy="${p.Z(z)}" r="${(d / 2 * k).toFixed(1)}"/>`;
    const hex = (x, z, af, cls) => p.poly([0, 1, 2, 3, 4, 5].map((i) => [x + af / Math.sqrt(3) * Math.cos((i * 60 + 30) * Math.PI / 180), z + af / Math.sqrt(3) * Math.sin((i * 60 + 30) * Math.PI / 180)]), cls);
    // from below, with the antenna's side to the right, y runs down the page; and the core is turned
    const [gx, gy] = at.back.map((q) => -q), [vx, vy] = at.front.map((q) => -q), [mx, my] = l.smaAt.map((q) => -q);
    let s = round(0, 0, 2 * l.R_RING_OUT, "qp-ring") + round(0, 0, 48, "qp-core");
    s += round(gx, -gy, 18, "qp-port") + hex(gx, -gy, 15, "qp-port") + round(gx, -gy, 6, "qp-hollow") + round(vx, -vy, 19.5, "qp-port") + hex(vx, -vy, 15, "qp-port") + hex(mx, -my, 8, "qp-brass") + round(mx, -my, 6.3, "qp-brass") + round(mx, -my, 2, "qp-hollow");
    s += labels(p, [["Breather", vx - 5, -vy + 2]], false, W / 2 - l.R_RING_OUT * k - 10, H) + labels(p, [["Gland", gx + 5, -gy + 3], [["The boom's", "side"], l.R_RING_OUT - 1, -5], ["SMA", mx + 2, -my - 1]], true, W / 2 + l.R_RING_OUT * k + 10, H);
    el.innerHTML = svg(W, H, "The pod's base from below: the gland on the boom's side, the breather on the other, the SMA between them", s);
  }

  const FIGS = { side, cut, base };

  /* ---------- the steps ---------- */
  function steps(a, q) {
    const z = size(), { shot, shots, antennas, link } = q, fig = (k, cls) => `<div class="qb-fig ${cls}" data-fig="pod-${k}"></div>`;
    return [
      { t: "Get the parts", b: `
        <ul>
          <li><b>A Heltec V4</b>. The pod's core is cut for it: 25.5 mm wide, 1.2 mm thick.</li>
          <li><b>A 1S lithium pouch cell</b>, protected, up to 67.4 x 36 x 11 mm. The Heltec has no protection of its own, so the cell has to have it: its own small protection board.
            <div>Before you plug it in, check that its + and - are the same way round as the board's. Makers don't agree on that, and the wrong way round can kill the board.</div>
            <div>What the built one used: ${link("https://www.amazon.com/dp/B0F1FHHH5X", "Meshnology 3000 mAh, size 103665")}.</div></li>
          <li><b>An SMA pigtail</b>: an SMA female bulkhead jack with an 8 mm hex on its body, to U.FL for the board, about 150 mm (6 in). Your antenna's coax plugs into it from below.
            <div>What the built one used: ${link("https://www.amazon.com/dp/B09329TYCS", "TUOLNK SMA female to U.FL pigtail, RG178, 6 in, 5 pcs")}.</div></li>
          <li><b>A PG7 cable gland</b>, for the solar panel's cable, and <b>an M12 x 1.5 breather</b>, a vent plug that lets air through but not water, so the pod can breathe as it warms and cools.
            <div>What the built one used: ${link("https://www.amazon.com/dp/B07VSFS1K9", "Gebildet cable glands, PG7 and PG9, 50 pcs")}, and ${link("https://www.amazon.com/dp/B0GV8D4GRF", "Labriciyon M12 x 1.5 breathers, 4 pack")}.</div></li>
          <li><b>A 5 V solar panel on a swivel mount</b>, the kind sold for security cameras, its round base about 70 mm across. To fix it: <b>three M4 x 12 screws and three M4 hex nuts</b>.
            <div>What the built one used: ${link("https://www.amazon.com/dp/B0D5HL6968", "VUEBEE 7 W solar panel, 2 pack")}.</div></li>
          <li><b>A PeakMesh Pro solar charger</b>, as the built one has. Optional, as the Heltec can charge from a 5 V panel by itself. The core has two pegs for one, over the board. They came after the built one, whose charger is held with tape, so try the test plate first.</li>
          <li><b>TPU 85A filament</b>, to print the seal. The printed one works. Or buy a <b>${z.oring[0]} x ${z.oring[1]} mm O-ring</b> (inside width x thickness), in EPDM or silicone. And a dab of silicone grease.</li>
          <li><b>One M3 x 25 socket head screw and an M3 nut</b>, to lock the boom in.</li>
          <li><b>Two 1/2 in (12.7 mm) worm-drive hose clamps</b>, long enough for your mast.</li>
          <li><b>Mounting tape and two zip ties</b>, to keep the cell, the charger and the cables still inside.</li>
        </ul>
        <p><b>The antenna goes in its socket</b>, in place of the mast clamp, so build that first or beside it: they're the other two cards at the top.</p>
        <p><b>Tools:</b> calipers; wrenches or pliers for the ports' nuts; hex keys for M3 and M4; a screwdriver for the clamps; a multimeter, to find the solar cable's +.</p>` },
      { t: "Print the core, and try your parts in it", b: `
        <p><b>Which antenna goes in it?</b> <span class="qb-seg" id="qb-for">${antennas.map((x) => `<button data-for-k="${x.key}" aria-pressed="${x.key === a.key}">${x.name}</button>`).join("")}</span></p>
        <p class="qb-note">The socket is cut to that boom's own slope.</p>
        <p>Print the core on its own first, about 2.5 hours. Slide the board into its slots, the cell into its pocket, and try each port in its hole. If something doesn't fit, you've lost a small print and not the big one.</p>
        <ul>
          <li>ASA is best here: it stands up to sun and heat. It gives off fumes as it prints, so use an enclosed printer, in a room with plenty of fresh air. A light color, if you can: a sealed box in the sun runs hot.</li>
          <li>All of it: a 0.4 mm nozzle, 0.2 mm layers, 6 walls. 25% infill, except the body: 40% gyroid.</li>
          <li>For the core and the body, a scarf seam, or the seam at the back: the seam crosses the seal, and a bump there leaks.</li>
          <li>Not carbon fiber filament: it conducts, and the antenna is close.</li>
        </ul>
        <div class="qb-files" id="qb-files"></div>` },
      { t: "Print the body and the small parts", b: `
        <p>The body stands on its open end, <b>on an 8 mm outer brim</b>: it meets the bed on a ring under 1 mm wide, and one came off the plate without a brim. No supports. About 5.5 hours.</p>
        <p><b>The hard part is where the inside closes into its cone</b>, from ${Math.round(z.cone)} mm up. On the pod that was built, some inner rings there didn't bond to the layer below, and the print came loose. To give yours its best chance:</p>
        <ul>
          <li>0.12 mm layers from ${Math.round(z.cone) - 2} mm to the top (a height range modifier, or variable layer height);</li>
          <li>slow overhangs, 20 mm/s, with the overhang cooling on;</li>
          <li>Z hop on, so the nozzle clears an edge that has lifted. And look in on it when it gets there.</li>
        </ul>
        <p><b>If it fails there anyway</b>, you can save it, as the built one was saved. Find the layer where it went wrong, and keep the good part of the tube up to there. In a CAD program, cut the body's file at that height and fill the top's hollow solid. Print that top on its own, smooth the faces that meet, and weld the two together with acetone, which melts ASA into itself. Acetone catches fire easily: fresh air, and no flames or sparks near it.</p>
        <p>The ring stands on its lip, the wedge on its flat base. The seal lies flat, in TPU, 100% infill.</p>` },
      { t: "Put the ports in the core", b: `
        <p>Nuts inside, seals outside. The gland goes in the hole on the battery's side, the breather in the one on the board's side. Hold each nut with one of its flats toward the middle while you turn the port in from below. If your solar cable is thin, heat shrink on it gives the gland more to grip.</p>
        <p>The SMA goes in from the inside, facing down: its hex drops into the pocket in the floor, so it can't spin. Its washer and nut go on from below.</p>
        <div class="qp-pair">${fig("base", "qp-base")}
        ${shots(shot("pod_base", "The built one from below: the breather, the gland with the solar cable, and the SMA with the antenna's coax. The black sleeve on the solar cable is heat shrink, where the gland grips it."))}</div>` },
      { t: "Put the node in, and test it", b: `
        ${fig("cut", "qp-cutaway")}
        <ol class="qb-list">
          <li>Plug the SMA's pigtail into the board's LoRa socket.</li>
          <li>Slide the board into its slots from the top, screen facing out. The built one has the USB end down. Up fits too.</li>
          <li>Slide the cell into its pocket behind the spine, on a strip of mounting tape.</li>
          <li>The PeakMesh, if you have one, goes on over the board: its SYS to the board's battery socket, its BAT to the cell.</li>
          <li>Cut the USB plug off the solar panel's cable, as it won't go through the gland, and feed the cable up through it. Put its two wires on a small 2-pin plug for the PeakMesh's SOL socket, or for the board's own if you have no charger. Before you plug it in, check with a multimeter, the panel in the light, that + goes to +. Then tighten the gland on the cable.</li>
          <li>Put a zip tie round the core over the board, and another round the cell, so nothing can shift.</li>
          <li><b>Connect an antenna to the SMA before you give it power.</b> Sending with no antenna can damage the radio.</li>
          <li>Plug the cell in, and test it now, with everything in front of you: does it start, does it hear other nodes, does it charge?</li>
        </ol>
        ${shots(
          shot("pod_core", "The board's side of the built one's core: the Heltec, its USB end down, with the PeakMesh over it and a zip tie between them."),
          shot("pod_cell", "The cell's side: a Meshnology 3000 mAh under its zip tie, with the SMA's pigtail coiled round it."))}` },
      { t: "Close it", b: `
        <p>Put the seal in the groove round the plug, with a little silicone grease. Slide the core up into the body, its two keys into the notches, and screw the ring on by hand until it clicks. Nothing else holds it shut.</p>
        <p>The core goes in either way round. Turn it so that the SMA is on the side where the antenna's coax comes out of the boom, the bee's side: that's the coax's shortest way.</p>
        <p><b>Worth doing once, before you trust it:</b> close it with only a dry paper towel inside, stand it up as it will stand, run a shower over it for a few minutes, and look at the towel.</p>
        <p>To open it again, unscrew the ring: the whole node slides down out of the body on its cables, still working.</p>` },
      { t: "Put the antenna on", b: `
        <ol class="qb-list">
          <li>Push an M3 nut into the slot near the top of the boom's tail.</li>
          <li>Slide the tail into the pod's socket, TOP up.</li>
          <li>Slide the wedge in over the tail, its ridge up.</li>
          <li>Drive the M3 x 25 down through the roof and the wedge into the nut.</li>
          <li>Bring the coax down past the front of the pod and back to the SMA under it. Let it dip below the pod first, so rain drips off it.</li>
        </ol>
        ${shots(shot("pod_side", "The DuvYagi 10 dBd in the built pod's socket. The screw that locks it goes down through the small boss on the roof."))}` },
      { t: "Put it up", b: `
        <p>Fix the solar panel first: slide the three M4 nuts into the channels in the top's rim, stand the swivel's base on it, and screw it down. Aim it at the midday sun: south, in the northern half of the world. The panel needs room to turn, so put the pod at the top of the mast, or lower down with the panel to one side of it, as in the last photo here.</p>
        <p>The mast sits in the V on the pod's back. Feed a hose clamp through each of the two tunnels and round the mast, and tighten them until they're snug. Rods vertical for MeshCore. Give every cable a dip below the pod.</p>
        ${shots(
          shot("pod_whole", "The built one, finished: the pod, the DuvYagi 10 dBd and a 7 W panel."),
          shot("pod_back", "From behind: the V that the mast sits in, and the panel's swivel on the pod's top."))}
        ${shots(shot("pod_up", "Up on its pole, under an older DuvYagi on its own clamp. This pole is thicker than a mast: one hose clamp and a wide zip tie hold the pod to it.", true))}
        <p><b>Set your node's power</b> for the antenna: step 6 of its guide says how much is allowed in the USA.</p>
        <p><b>Cold and heat:</b> a lithium cell shouldn't be charged below 0°C (32°F) or above about 45°C (113°F), and nothing in the pod stops that. Where winters freeze, unplug the panel then, or take the cell in.</p>
        <div class="qb-note qb-warn">On a roof or a mast: look up and stay well clear of power lines, ground the mast and coax as your local rules require, check permits, and don't raise it in wind or storms.</div>` },
    ];
  }

  A.quickPod = {
    BUILT, PARTS, FIRST, FIGS, steps, size,
    card: (picked) => { const z = size(); return `
      <button class="qb-pick" data-k="pod" aria-pressed="${picked}">
        <h2>Node pod <span class="qb-tag">Built once</span></h2>
        <div class="qb-fig" data-fig="pod-side"></div>
        <div class="qb-facts">
          <div><b>${z.across.toFixed(0)} mm</b><span>across</span></div>
          <div><b>${z.tall.toFixed(0)} mm</b><span>tall</span></div>
          <div><b>${PARTS.length - 1}</b><span>printed parts</span></div>
          <div><b>1</b><span>pouch cell</span></div>
        </div>
        <p class="qb-why">A sealed housing that puts the node on the mast with either antenna. Built once, in ASA, with a Heltec V4 inside and a solar panel's swivel mount on top.</p>
      </button>`; },
    summary: (a) => { const z = size(); return `<dl><dt>Size</dt><dd>${z.across.toFixed(0)} mm across, ${z.tall.toFixed(0)} mm tall, without the boom's socket and the mast's clamp</dd><dt>Holds</dt><dd>A Heltec V4 and a pouch cell up to 67.4 x 36 x 11 mm</dd><dt>On top</dt><dd>A solar panel's swivel mount</dd>
      <dt>Carries</dt><dd>The ${a.long}'s boom, in place of its mast clamp</dd><dt>Prints</dt><dd>Core, body, ring, seal, wedge</dd><dt>Built</dt><dd>Once, in ASA</dd></dl>`; },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
