/*
 * Yagi Studio: a two-beam Yagi's printed parts (src/twobeam.js). EXPERIMENTAL: designed on the computer, not printed.
 *
 * The hub is an ordinary Yagi boom along the line halfway between the arms (the bisector): its first rod is the centre
 * reflector (or, with none, it's a dipole's plain arm), then the driven element, then the yellow rod if there is one. So
 * parts.js makes it, with its taper, window, coax tunnel and tail, and every mount it makes for a tail fits it unchanged:
 * the owner's mast clamp, the painter pole, the grip, the tripod, the node pod. To that boom this file adds, through
 * buildParts's two hooks:
 *   - a stub for each arm, along the arm's line from the driven element, ending in the tongue of Yagi Studio's fork-and-tongue
 *     joint (parts.js's, the one the tested booms use, not the first prototype's half lap, which the owner's tests found weak),
 *     with a keel under it down to the hub's bottom face so the hub still prints flat on it;
 *   - a second way into the solder window, from the driven element out toward the back, between arm B and the tail: the arms
 *     cover the window's side at wide angles (both sides at 180), and behind the corner there's room at every angle;
 *   - the two arms, the same part twice: the joint's fork at the root, then the three directors. The joint comes in as close to
 *     the hub as its fork clears it, unless the arm would then be too long for the bed (jointFor).
 * With no rod ahead of the driven element, the hub is a level bar as tall as the tail and ends where the stubs' front faces meet.
 * Where the hub stands above the arms, a fillet runs along its wall onto their tops. The coax runs from the window back through
 * parts.js's tunnel, past the centre reflector, and out of the hub's side ahead of the mount (or, where the driven element is on the
 * hub's second piece, down and out of its bottom face).
 * Frame: the hub's, as parts.js builds it: x along the bisector from its rear (the first rod at its own x), y toward arm B,
 * z up the rods.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const W = 16, H = 20;                       // mm: an arm's section, the DuvYagi's boom's
  const SLOT = { w: 11, past: 5 };            // mm: the window's second way in: across, and how far it's cut past the chamfer's face
  const FIT = 0.05;                           // mm: added to a rod's diameter for its hole, as parts.js's FIT
  const WINDOW_FRONT = 6;                     // mm: the window runs this far ahead of the driven element (parts.js's WINDOW[0] / 2)
  const BROW_FROM = 2;                        // mm ahead of the driven element: where a hub with nothing ahead of it starts curving its top down to the arms' over its nose
  const FILLET = 5;                           // mm: the radius rounding each inside corner where a stub meets the hub (the owner's ask)
  const J0 = () => YS.PARTS.JOINT, JN = () => YS.PARTS.joint, MOUTH0 = () => YS.PARTS.MOUTH;

  /** The hub as a straight Yagi for parts.js: its rods along the bisector, the mast where the design has it. */
  function hubDesign(design) {
    const T = YS.twobeam, by = (r) => design.elements.find((e) => e.role === r);
    const c = by("centre"), y = by("yellow"), dr = by("driven"), dist = (e) => Math.hypot(e.x, e.y);
    const els = [];
    if (c) els.push({ type: "reflector", x: -dist(c), L: c.L, d: c.d, material: c.material });
    els.push({ type: "driven", x: 0, L: dr.L, d: dr.d, material: dr.material });
    if (y) els.push({ type: "director", x: dist(y), L: y.L, d: y.d, material: y.material });
    const d = YS.makeDesign({ name: design.name, f0: design.f0, band: design.band, gap: design.gap, polarization: "vertical", hairpin: design.hairpin, elements: els,
      mast: Object.assign({}, design.mast, { on: true }) });
    if (!c) { d.kind = "dipole"; d.mast.behind = design.mast.behind; }      // no rod behind the corner: the dipole's plain arm carries the driven element
    // the hub's gauge has a mark for every rod, the arms' too: one for each pair, as both arms' rods are the same
    d.guideOf = T.guideOf(design);
    // the stubs come up to the arms' top, H / 2, and the fillet along the hub's wall above them FILLET more, so the gauge's names
    // above that are clear of them
    d.keepClear = [stubReach(T.angleOf(design) / 2 * Math.PI / 180).concat([H / 2 + FILLET + 0.8])];
    d.noDrivenScrews = true;
    // its top stops rising where the hub is as tall as the tail, so the tested clamp holds its whole tail and the hub is no taller
    // (the owner, 2026-11-29); the gauge then goes in the bottom face, which stays flat end to end
    d.capTop = true;
    // With nothing ahead of the driven element, the hub ends where the stubs' front faces meet, and stands as tall as the tail all
    // along (the owner, 2026-11-30: the bar it ran on past them was vestigial). Its full height gives the driven element its whole
    // window and grip, which a taper over the few mm in front of it couldn't. alterHub trims the end to the stubs' faces.
    if (!y) { d.levelHub = true; d.front = noseOf(T.angleOf(design) / 2 * Math.PI / 180); d.browFrom = BROW_FROM; }
    return d;
  }

  /**
   * The chamfer behind arm B (the owner's choice, 2026-11-30, in place of a fillet there): a flat face square to the slot, which
   * runs out from the driven element along the corner's bisector, at D from the driven element's axis and reaching CAP.over + 1
   * past the slot each side, so the window's flat cap lies on it. h: the arms' half angle; w: the hub's width there. Relative to
   * the driven element: the corner c, r along arm B's back side to it, the face's ends e1 (on the hub's side) and e2 (on the
   * stub's), and t1, t2 how far they are from the corner.
   */
  function chamferOf(h, w) {
    const u = [Math.cos(h), Math.sin(h)], n = [-u[1], u[0]], r = (w / 2 - W / 2 * n[1]) / u[1], c = [r * u[0] + W / 2 * n[0], r * u[1] + W / 2 * n[1]];
    const phiS = (h + Math.PI) / 2, us = [Math.cos(phiS), Math.sin(phiS)], ns = [-us[1], us[0]], d1 = [-1, 0], d2 = u;
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1], half = SLOT.w / 2 + YS.PARTS.CAP.over + 1;
    const need = (dv, sg) => dot(c, us) + (sg * half - dot(c, ns)) * dot(dv, us) / dot(dv, ns);
    const D = Math.max(need(d1, 1), need(d2, -1)), t1 = (D - dot(c, us)) / dot(d1, us), t2 = (D - dot(c, us)) / dot(d2, us);
    const e1 = [c[0] + t1 * d1[0], c[1] + t1 * d1[1]], e2 = [c[0] + t2 * d2[0], c[1] + t2 * d2[1]];
    return { c, r, D, t1, t2, e1, e2, phiS, face: Math.hypot(e1[0] - e2[0], e1[1] - e2[1]) };
  }

  /* Where a hub with nothing ahead of its driven element ends, from the driven element: where the stubs' front faces, carried on,
     cross the hub's sides (they meet on its middle line at apexOf). At 180 degrees they're one flat face, W/2 ahead. */
  const apexOf = (h) => W / 2 / Math.sin(h);
  const noseOf = (h, w = W) => apexOf(h) + (w / 2) / Math.tan(h);

  /** Along the hub's sides, from the driven element: where a stub, its fillets and the chamfer cover them (the same both sides). Nothing is written there. */
  function stubReach(h, w = W) {
    const lo = (w / 2 * Math.cos(h) - W / 2) / Math.sin(h), hi = (w / 2 * Math.cos(h) + W / 2) / Math.sin(h);
    return [Math.min(lo - FILLET / Math.tan((Math.PI - h) / 2), chamferOf(h, w).e1[0]) - 1, hi + FILLET / Math.tan(h / 2) + 1];
  }

  /** The arms' layout in the hub's frame: their directions, where the joint goes, and the rods along each (x out from the corner). */
  function armPlan(design, plan) {
    const T = YS.twobeam.angleOf(design), h = T / 2 * Math.PI / 180, JT = J0(), J = JN().y(W);
    const driven = plan.rods.find((r) => r.driven), xd = driven.x;
    const rods = design.elements.filter((e) => e.role[0] === "A").map((e) => ({ r: Math.hypot(e.x, e.y), d: e.d, L: e.L, role: e.role, hole: e.d + (plan.o && plan.o.fit !== undefined ? plan.o.fit : FIT) })).sort((a, b) => a.r - b.r);
    // the tongue's tip at design.jointAt (jointFor chooses it: as close to the hub as fits), or as far out as it goes, where the
    // first director sits just past the fork's crotch, in its solid body
    const first = rods[0], far = first.r - first.hole / 2 - JT.tipClear - JT.crotch, t = design.jointAt != null ? Math.min(design.jointAt, far) : far;
    const tips = t - JT.forkTip - JN().prongTipR(J, t);         // the prongs' round tips, nearest the corner
    if (tips < W / 2 + 6) throw new Error(`The first director is too close to the corner for the arm's joint: its fork would reach ${tips.toFixed(0)} mm from the driven element.`);
    const end = rods[rods.length - 1].r + 10;
    return { T, h, xd, rods, t, tips, end, J, bolts: [t - JT.bolts[0], t - JT.bolts[1]], dirs: [-h, h] };
  }

  /**
   * Where the stubs widen the hub, for parts.js's planner (its wide option), in the boom's frame along x: a piece holds them all
   * or none, clear of its joints' forks and tongues, and is checked against the bed at its full size with them.
   */
  function widen(design) {
    const A = armPlan(design, { rods: [{ driven: true, x: 0 }] }), h = A.h, JT = J0();
    // the stubs' corners and the tongues' tips, both arms, and the fillets along the hub's sides
    const pts = [];
    [-h, h].forEach((phi) => [-1, 1].forEach((k) => {
      const u = [Math.cos(phi), Math.sin(phi)], n = [-u[1], u[0]], yin = Math.sign(u[1]) * (W / 2 - 1.5);
      [(yin - k * W / 2 * n[1]) / u[1], A.t].forEach((r) => pts.push([r * u[0] + k * W / 2 * n[0], r * u[1] + k * W / 2 * n[1]]));
    }));
    const reach = stubReach(h), lo = Math.min(reach[0], ...pts.map((p) => p[0])) - 2, hi = Math.max(reach[1], ...pts.map((p) => p[0])) + 2;
    return (x0, x1, hasPrev, rods, hasNext) => {
      const xd = rods.find((r) => r.driven).x, a = xd + lo, b = xd + hi;
      if (x1 <= a || x0 >= b) return null;
      // all of it, behind the next joint's tongue and ahead of the last joint's fork
      const after = hasPrev ? x0 + JT.forkTip + 6 + JT.down[1] + 2 : -Infinity;
      if (a < after || (hasNext && b > x1 - JT.flare[0] - 2)) return false;
      return { pts: pts.map(([x, y]) => [xd + x, y + Math.sign(y) * 1]) };
    };
  }

  /* An arm's frame (x out along it from the driven element) into the hub's: turned by phi, the driven element at (xd, 0). */
  const onLine = (K, m, xd, phi) => K.at(K.turn(m, [0, 0, phi * 180 / Math.PI]), [xd, 0, 0]);

  /* A box along a direction phi from (cx, 0) in the hub's frame: from r0 to r1 out, half width w/2, z0 to z1. */
  function ray(K, cx, phi, r0, r1, w, z0, z1) {
    const c = Math.cos(phi), s = Math.sin(phi), n = [-s * w / 2, c * w / 2];
    const p = (r, k) => [cx + c * r + k * n[0], s * r + k * n[1]];
    return K.prism([p(r0, -1), p(r1, -1), p(r1, 1), p(r0, 1)], z0, z1);
  }
  const at = (cx, phi, r) => [cx + Math.cos(phi) * r, Math.sin(phi) * r];

  /** The hub's extras: the arms' stubs and the window's second way in. */
  function alterHub(design, plan, K, solid, sec) {
    const A = armPlan(design, plan), T = plan.taper, xd = A.xd;
    if (xd < sec.x0 || xd > sec.x1) return solid;
    // a hub in pieces: its joint mustn't fall where a stub reaches along the hub
    const reach = [-1, 1].map((k) => xd + Math.cos(A.h) * A.t + k * (W / 2) * Math.sin(A.h));
    const lo = Math.min(xd - W / 2, ...reach), hi = Math.max(xd + W / 2, ...reach);
    if ((sec.prev && lo < sec.x0 + 30) || (sec.next && hi > sec.next.t - 40)) throw new Error("The hub is longer than the bed, and its joint would fall where an arm's stub goes. Try a bigger bed, or printing corner to corner.");
    // the hub's bottom face, z = zb(x), sloping along x to the taper's end and level past it: the stubs reach down to it,
    // so the hub still prints flat on that face
    const xs = [sec.x0 - 300, ...(T.end > sec.x0 - 300 && T.end < sec.x1 + 300 ? [T.end] : []), sec.x1 + 300];
    const under = K.acrossY([...xs.map((x) => [x, T.zb(x)]), [xs[xs.length - 1], -500], [xs[0], -500]], -500, 500);
    const keepAbove = (m) => K.cut(m, [under]);
    // each stub, in its arm's frame: full section out to where the tongue's root narrows, then the joint's tongue, then a keel under
    // both down to the hub's bottom face, as wide as the tongue, so it's clear of the fork's prongs, which stand beside it
    // The stub's sides run in to just inside the hub's side wall, so each meets the hub's side in one clean corner, which a fillet
    // rounds, and the stub doesn't reach back inside the hub, where a joint's fork may be.
    const JT = J0(), J = A.J, root = A.t - JT.flare[0], adds = [], w = plan.sizes.w;
    let back = null;          // the screws' side's back corner, where the driven element's screws go in
    let faceBack = null;      // along the hub's arm B side, where the chamfer behind arm B's stub starts: the side's cap stops short of it
    // Behind arm B the corner is a flat chamfer, not a fillet (the owner's choice, 2026-11-30): square to the slot and wide enough
    // for the window's cap, so the cap is flat and the slot's roof a straight bridge, and nothing there needs supports. A hairpin's
    // room stays along the hub's side, behind the chamfer, with a flat cap of its own.
    const phiS = (A.h + Math.PI) / 2;
    let chamfer = null;
    // nothing ahead of the driven element: the hub's end is cut back to the stubs' front faces carried on to its middle line, so
    // they meet there in one V (one flat face at 180 degrees), and those corners have no fillets: there's no hub bar ahead to
    // round them onto (the owner, 2026-11-30)
    const ahead = design.elements.some((e) => e.role === "yellow");
    if (!ahead) {
      const ap = xd + apexOf(A.h), Y = w / 2 + 5, run = Y / Math.tan(A.h), big = xd + 500;
      solid = K.cut(solid, [1, -1].map((k) => K.prism((k > 0 ? [[ap, 0], [big, 0], [big, Y], [ap + run, Y]] : [[ap, 0], [ap + run, -Y], [big, -Y], [big, 0]]), -500, 500)));
    }
    // the curve over a nose with nothing ahead (below): where it starts and ends along the hub, and its height above the arms at x
    const bw = ahead ? null : { xb: xd + BROW_FROM, xa: xd + apexOf(A.h), D: T.zt(xd) - H / 2 };
    const above = (x) => (!bw || x <= bw.xb ? T.zt(x) - H / 2 : x >= bw.xa ? 0 : bw.D * (1 + Math.cos(Math.PI * (x - bw.xb) / (bw.xa - bw.xb))) / 2);
    // the hub's top face, for the fillet along its wall above each stub, which mustn't stand above it
    const bend = T.xk !== null && T.xk !== undefined ? T.xk : MOUTH0();
    const tx = [sec.x0 - 300, bend - 0.01, bend + 0.01, T.end, sec.x1 + 300].filter((x, i, a) => x >= a[0] && x <= a[a.length - 1]).sort((a, b) => a - b);
    const belowTop = K.acrossY([...tx.map((x) => [x, T.zt(x)]), [tx[tx.length - 1], -500], [tx[0], -500]], -500, 500);

    const yinOf = (sy) => sy * (w / 2 - 1.5);      // where a stub's sides start, just inside the hub's side wall
    const stub = (phi) => {
      const u = [Math.cos(phi), Math.sin(phi)], n = [-u[1], u[0]], sy = Math.sign(u[1]);
      const pt = (r, k) => [xd + r * u[0] + k * W / 2 * n[0], r * u[1] + k * W / 2 * n[1]];
      const rAt = (k, y) => (y - k * W / 2 * n[1]) / u[1];          // along side k to where it reaches y
      // Full width out to just short of the arm's fork tips (the owner, 2026-11-30): the tongue's flare, which narrows, then shows
      // only inside the fork, so there's no waist between the hub and the arm, and the stub's sides stay flat for the fillets.
      // The fork's tips are 15.8 mm across there, so they meet the stub's 16 mm end flush, 0.5 mm off it when seated.
      const full = Math.max(root + 0.5, A.tips - 0.5, rAt(-1, yinOf(sy)) + 0.5, rAt(1, yinOf(sy)) + 0.5);
      const yin = yinOf(sy), outline = [pt(rAt(-1, yin), -1), pt(full, -1), pt(full, 1), pt(rAt(1, yin), 1)];
      // the keel under the tongue is the tongue's own outline carried straight down to the bed, so nothing overhangs as it prints
      // (the owner's catch, 2026-11-29: a narrower keel left the tongue's underside hanging). The fork's prongs end at the
      // tongue's bottom, play outside its outline, so they're clear of it.
      const inArm = K.fuse([JN().tongue(K, A.t, J, H / 2), K.prism(JN().tongueOutline(A.t, J), -120, -H / 2 + 0.01)]);
      const bolts = A.bolts.map((x) => K.acrossY(JN().teardrop(x, JT.bolt.hole), -J.thick - 1, J.thick + 1));
      const parts = [K.prism(outline, -120, H / 2), onLine(K, K.cut(inArm, bolts), xd, phi)];
      // a fillet in each corner between the stub's side and the hub's: the arc tangent to both, and what lies between it and the corner
      const P = [-1, 1].map((k) => pt(rAt(k, sy * w / 2), k));
      P.forEach((c, i) => {
        const d1 = [Math.sign(c[0] - P[1 - i][0]), 0], d2 = u, a = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1]))), a2h = a / 2;
        // smaller where the arm's fork comes back toward the hub: the fillet stops short of its prongs' tips
        const rc = rAt(i ? 1 : -1, sy * w / 2), R = Math.min(FILLET, (A.tips - 1 - rc) * Math.tan(a2h));
        if (!ahead && d1[0] > 0) return;
        if (sy > 0 && d1[0] < 0) {
          // the chamfer in place of the fillet, its face square to the slot
          const F = chamferOf(A.h, w), D = F.D, t1 = F.t1, t2 = F.t2, e1 = [xd + F.e1[0], F.e1[1]], e2 = [xd + F.e2[0], F.e2[1]];
          const bis = [d1[0] + d2[0], d1[1] + d2[1]], bl = Math.hypot(...bis), into = [c[0] - 0.4 * bis[0] / bl, c[1] - 0.4 * bis[1] / bl];
          parts.push(K.prism([into, e1, e2], -120, H / 2));
          const rEnd = rc + t2, k = i ? 1 : -1;
          if (rEnd > root + 0.5) parts.push(onLine(K, K.prism(k > 0 ? [[root, 0], [rEnd, 0], [rEnd, W / 2], [root, W / 2]] : [[root, -W / 2], [rEnd, -W / 2], [rEnd, 0], [root, 0]], -120, H / 2), xd, phi));
          faceBack = e1[0];
          chamfer = { D, e1, e2, along: [t1, t2], forkRoom: A.tips - 1 - rc - t2, face: F.face };
          return;
        }
        if (R < 0.5) return;
        const L = R / Math.tan(a2h), bis = [d1[0] + d2[0], d1[1] + d2[1]], bl = Math.hypot(...bis);
        const C = [c[0] + bis[0] / bl * R / Math.sin(a2h), c[1] + bis[1] / bl * R / Math.sin(a2h)];
        const t1 = [c[0] + L * d1[0], c[1] + L * d1[1]], t2 = [c[0] + L * d2[0], c[1] + L * d2[1]];
        const q1 = Math.atan2(t1[1] - C[1], t1[0] - C[0]);
        let q2 = Math.atan2(t2[1] - C[1], t2[0] - C[0]);
        while (q2 - q1 > Math.PI) q2 -= 2 * Math.PI;
        while (q1 - q2 > Math.PI) q2 += 2 * Math.PI;
        const arc = [];
        for (let j = 0; j <= 16; j++) { const q = q1 + (q2 - q1) * j / 16; arc.push([C[0] + R * Math.cos(q), C[1] + R * Math.sin(q)]); }
        // reaching a little back into the hub and the stub from the corner, so the pieces overlap rather than touch
        const into = [c[0] - 0.4 * (d1[0] + d2[0]) / bl, c[1] - 0.4 * (d1[1] + d2[1]) / bl];
        parts.push(K.prism([into, ...arc], -120, H / 2));
        // In the sharp corner the fillet runs on past the stub's full section, beside the tongue's flare, which narrows: the stub
        // is carried out full on that side to where the fillet ends, still 1 mm short of the fork's tips, so no slit is left
        // between the fillet and the flare (the owner's catch, 2026-11-29).
        const rEnd = rc + L, k = i ? 1 : -1;
        if (rEnd > root + 0.5) parts.push(onLine(K, K.prism(k > 0 ? [[root, 0], [rEnd, 0], [rEnd, W / 2], [root, W / 2]] : [[root, -W / 2], [rEnd, -W / 2], [rEnd, 0], [root, 0]], -120, H / 2), xd, phi));
        if (sy < 0 && d1[0] < 0) back = { C, R };
      });
      // Where the hub stands taller than the arm, a fillet along the hub's wall onto the stub's top (the owner, 2026-11-30), FILLET
      // in radius, on top of the stub and its corners' fillets and chamfer only, and no higher than the hub's top. Its face
      // narrows toward the wall as it rises, so it prints without supports.
      // Its radius is FILLET, or the hub's height above the arm where that's less: over a nose that curves down, it shrinks to
      // nothing where the curve meets the arms, so it fades out with it instead of being cut off in a point (the owner, 2026-11-30).
      // Made as a ball rolled along the corner: the corner's square of the radius at each step, less the ball, hulled step to step.
      const f = FILLET, yw = w / 2;
      const rAtX = (x) => (bw && x > bw.xb ? Math.max(0.05, Math.min(f, above(x))) : f);      // the full radius away from the nose's curve (the hub's top clips it)
      const xs = [xd - 300];
      if (bw) { const x0 = bw.xb + (bw.xa - bw.xb) * Math.acos(Math.min(1, 2 * f / bw.D - 1)) / Math.PI; for (let j = 0; j <= 40; j++) xs.push(x0 + (bw.xa + 0.2 - x0) * (1 - Math.cos((j / 40) * Math.PI / 2))); }
      else xs.push(xd + 300);
      const sq = (x, r) => [[x, sy * (yw - 0.3), H / 2 - 0.01], [x, sy * (yw + r), H / 2 - 0.01], [x, sy * (yw + r), H / 2 + r], [x, sy * (yw - 0.3), H / 2 + r]];
      const ball = (x, r) => { const pts = []; for (let i = 0; i <= 16; i++) for (let j = 0; j < 32; j++) { const th = (i / 16) * Math.PI, ph = (j / 32) * 2 * Math.PI; pts.push([x + r * Math.cos(th), sy * (yw + r) + r * Math.sin(th) * Math.cos(ph), H / 2 + r + r * Math.sin(th) * Math.sin(ph)]); } return pts; };
      const blocks = [], balls = [];
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = rAtX(xs[i]), b = rAtX(xs[i + 1]);
        blocks.push(K.hull([...sq(xs[i], a), ...sq(xs[i + 1], b)]));
        balls.push(K.hull([...ball(xs[i], a), ...ball(xs[i + 1], b)]));
      }
      const bar = K.cut(K.fuse(blocks), [K.fuse(balls)]);
      // on what's really there at the wall: the stub's full section, its corners' fillets and chamfer, and the tongue's flare, which
      // starts close to the hub now the joint comes in as far as it can, and narrows (all of them are the arm's full height)
      const foot = K.at(K.fuse(parts), [0, 0, f + 1]);
      parts.push(K.meet(K.meet(bar, foot), belowTop));
      return keepAbove(K.fuse(parts));
    };
    A.dirs.forEach((phi) => adds.push(stub(phi)));
    // With nothing ahead, the arms' front faces meet in a V on the hub's middle line: a fillet rounds it (the owner, 2026-11-30),
    // FILLET in radius, from the bed to the hub's top, as the faces carry on up the hub's nose. At 180 degrees they're one flat face.
    // and its top curves down over the nose to the arms' top, which it reaches where the arms' faces meet: so nothing of the hub
    // stands above the arms in front of that, and the fillets along its sides and in the V fade out into the curve instead of
    // ending in sharp crescents against the faces carried up the nose (the owner's catch, 2026-11-30). An S-curve, level where it
    // leaves the top, 2 mm ahead of the driven element, so the rod keeps its full grip, and level where it lands on the arms, so it
    // blends into them; about 57 degrees at its steepest, a top surface, so no supports. The gauge's end wall stands behind it.
    let brow = null;
    if (bw) {
      const prof = [];
      for (let j = 0; j <= 32; j++) { const x = bw.xb + (bw.xa - bw.xb) * j / 32; prof.push([x, H / 2 + above(x)]); }
      brow = K.acrossY([...prof, [bw.xa + 500, H / 2], [bw.xa + 500, 500], [bw.xb, 500]], -500, 500);
    }
    if (!ahead && A.h < 80 * Math.PI / 180) {
      const c = [xd + apexOf(A.h), 0], R = FILLET, L = R / Math.tan(A.h), C = [c[0] + R / Math.sin(A.h), 0], arc = [];
      const q1 = Math.atan2(L * Math.sin(A.h), c[0] + L * Math.cos(A.h) - C[0]), q2 = 2 * Math.PI - q1;      // from the tangent point on arm B's face round the corner side to arm A's
      for (let j = 0; j <= 16; j++) { const q = q1 + (q2 - q1) * j / 16; arc.push([C[0] + R * Math.cos(q), C[1] + R * Math.sin(q)]); }
      adds.push(keepAbove(K.meet(K.prism([[c[0] - 0.4, 0], ...arc], -120, 500), belowTop)));
    }
    const d = plan.rods.find((r) => r.driven);
    let s = K.fuse([solid, ...adds]);
    const whole = s;          // before the window and the slot are cut again through the stubs: the hub's outside, for the tests
    const cuts = brow ? [brow] : [];
    // every rod's hole in this piece again, through anything a stub or a fillet put over it
    plan.rods.filter((r) => r.x >= sec.x0 && r.x <= sec.x1 && !r.driven).forEach((r) => cuts.push(K.cyl(r.x, 0, -200, r.hole, 400)));
    // the window again where a stub filled it: inside the hub, and open on its side only behind the chamfer (a hairpin's room);
    // and its second way in, the slot, from the driven element out through the chamfer's face
    cuts.push(K.box(xd - d.winBack, xd + WINDOW_FRONT, -2, w / 2, -T.win / 2, T.win / 2));
    if (faceBack > xd - d.winBack + 0.5) cuts.push(K.box(xd - d.winBack, Math.min(xd + WINDOW_FRONT, faceBack), -2, w / 2 + 1, -T.win / 2, T.win / 2));
    cuts.push(ray(K, xd, phiS, 0, chamfer.D + SLOT.past, SLOT.w, -T.win / 2, T.win / 2));
    cuts.push(K.cyl(xd, 0, -200, d.hole, 400));               // the driven element's hole, through whatever a stub put over it
    // The driven element's two screws (the owner, 2026-11-29: its halves need them most). The stubs cover the hub's sides there,
    // so they come in through the screws' side's back corner, between the stub and the hub, aimed at the rod: along the line
    // through the fillet's centre, square to its face; above and below the window, where a plain boom's go. No counterbore (the
    // owner: it cut into the gauge and weakened the joint): each starts at the face it goes in through, the fillet's below the
    // stub's top, the hub's own side above it, and the notes give the screw that reaches the rod from there.
    if (plan.o.screws && T.drivenRoom && back) {
      const P = YS.PARTS, dir = [back.C[0] - xd, back.C[1]], far = Math.hypot(...dir), u = [dir[0] / far, dir[1] / far];
      const turn = Math.atan2(u[1], u[0]) * 180 / Math.PI + 90, fillet = far - back.R, side = (w / 2) / Math.abs(u[1]);
      const each = [-T.zs, T.zs].map((zc) => {
        const face = zc - P.SCREW.lead / 2 > H / 2 ? side : Math.max(fillet, side);
        const local = P.screwHole(K, { x: 0, hole: d.hole }, zc, face, plan.o.pilot);
        // the upper one goes in through the hub's own side, above the stub, where the fillet along the wall would cover it: that
        // fillet is cleared round its head, back to the wall and no further into the hub
        if (face === side) local.push(K.acrossY(Array.from({ length: 24 }, (_, j) => [(P.SCREW.head / 2 + 0.5) * Math.cos(j * Math.PI / 12), zc + (P.SCREW.head / 2 + 0.5) * Math.sin(j * Math.PI / 12)]), -face - 40, -face + 0.05));
        cuts.push(K.at(K.turn(K.fuse(local), [0, 0, turn]), [xd, 0, 0]));
        // the rod's hole a little wider where the screw's meets it, as on a plain boom
        const lo = zc - plan.o.pilot / 2 - 0.5, hi = zc + plan.o.pilot / 2 * Math.SQRT2 + 0.5;
        cuts.push(K.cyl(xd, 0, lo, d.hole + 2 * P.SCREW_RELIEF, hi - lo));
        // as a plain boom's M3 x 8 goes in 8 mm from the rod's middle: the shortest stock length that reaches as far
        return { z: zc, face, screw: [8, 10, 12, 16, 20, 25].find((n) => n >= face - 0.5) || Math.ceil(face) };
      });
      plan.drivenScrews = { each, angle: Math.atan2(-u[1], -u[0]) * 180 / Math.PI };
    }
    s = K.cut(s, cuts);
    // for the window's caps: the chamfer and where the side's opening stops; and for the tests, the hub's outside with the window filled in
    plan.hubOpen = { chamfer, faceBack, xd, phiS, outside: K.fuse([whole, K.box(xd - d.winBack - 8, xd + WINDOW_FRONT, -2, w / 2, -T.win / 2, T.win / 2), K.cyl(xd, 0, -200, d.hole, 400)]) };
    return s;
  }

  /**
   * The caps over a hub's solder window, which opens through the slot in the chamfer behind arm B's stub and, where a hairpin
   * needs the room, along the hub's arm B side behind the chamfer. Both are parts.js's flat cap: its plug PLAY smaller than the
   * opening, its lid lying on the face, pressed in on neutral cure silicone and sliding straight out square to its face.
   * In the hub's frame. Returns [{ id, name, solid, turn, print }]: turn lays each on its lid, plug up, with no overhang.
   */
  function windowCaps(K, plan) {
    const W0 = plan.hubOpen, P = YS.PARTS, C = P.CAP, T = plan.taper;
    if (!W0 || !W0.chamfer) return [];
    const d = plan.rods.find((r) => r.driven), xd = W0.xd, deg = W0.phiS * 180 / Math.PI;
    // the cap is made along x with its face at y = D, then turned so +y runs out along the slot
    const onFace = (m) => K.at(K.turn(m, [0, 0, deg - 90]), [xd, 0, 0]), offFace = (m) => K.turn(K.at(m, [-xd, 0, 0]), [0, 0, 90 - deg]);
    const out = [{ id: "window_cap", name: "Solder window cap", solid: onFace(P.windowCap(K, { x0: -SLOT.w / 2, x1: SLOT.w / 2, win: T.win, face: W0.chamfer.D })),
      turn: (m) => K.turn(offFace(m), [-90, 0, 0]), print: `${P.CAP_PRINT} It goes on the chamfer behind arm B.` }];
    const x0 = xd - d.winBack;
    if (x0 < W0.faceBack - 1) {
      // the hairpin's room along the side: its lid stops 0.3 mm short of the chamfer
      const x1 = Math.min(xd + WINDOW_FRONT, W0.faceBack);
      out.push({ id: "side_cap", name: "Side window cap", solid: P.windowCap(K, { x0, x1, win: T.win, face: plan.sizes.w / 2, lid: [x0 - C.over, x1 - 0.3] }),
        turn: [-90, 0, 0], print: `${P.CAP_PRINT} It goes on the hub's side over the hairpin, behind the chamfer.` });
    }
    return out;
  }

  /**
   * An arm, in its own frame: x out from the corner, the joint's fork at its root, the directors' holes. Made by parts.js as a
   * boom's front piece, so it has the same choices as one: screws holding the rods, each rod's length on its side, the up arrows,
   * Yagi Studio's name and the owner's text. opts: the 3D print tab's.
   */
  /* The plan the arms are made with: the hub's, but at the arms' own height, H, level, with no tunnel. A level hub (nothing ahead
     of its driven element, or the arms-only one) is as tall as the tail, and the arms made with its sizes came out 38.3 mm tall,
     their forks nearly twice the height of the 20 mm tongues they slide onto (the owner's catch, 2026-11-30). */
  function armPlanOf(plan) {
    const flat = { m: 0, hz: () => H / 2, zb: () => -H / 2, zt: () => H / 2, Ht: H, half: H / 2, peak: H, xk: null, level: false, dipole: false };
    return Object.assign({}, plan, { sizes: Object.assign({}, plan.sizes, { h: H, level: false, dipole: false, tunnel: null }), taper: Object.assign({}, plan.taper, flat) });
  }

  function arm(K, A, plan, opts) {
    const rods = A.rods.map((r, i) => ({ x: r.r, d: r.d, L: r.L, name: "D" + (i + 1), driven: false, hole: r.hole, material: "aluminium", winBack: 0 }));
    return YS.forkPiece(K, armPlanOf(plan), rods, { t: A.t, bolts: A.bolts }, A.end, Object.assign({}, opts, { pieceName: "the arms" }));
  }

  /**
   * Where each arm's joint goes (the owner, 2026-11-30): as close to the hub as its fork clears it, so the stubs reach out no
   * further than they must and the hub's piece is as small as it can be, unless the arm, which grows as the joint comes in, would
   * then be too long for the bed. The fork's tips clear the hub's side by its corner's fillet (or the chamfer behind arm B), and,
   * with nothing ahead of the driven element, the other arm's fork where the stubs' front faces meet. Of the places that fit,
   * the one with the fewest hub pieces, then the closest. If none fits, as far out as it goes, and the parts' sizes say what doesn't.
   */
  function jointFor(design, opts) {
    const bed = YS.bedOf(opts.bed || 256), at = (t) => armPlan(Object.assign({}, design, { jointAt: t }), { rods: [{ driven: true, x: 0 }] });
    const far = at(null).t, h = YS.twobeam.angleOf(design) / 2 * Math.PI / 180, ahead = design.elements.some((e) => e.role === "yellow");
    const back = (W / 2 - W / 2 * Math.cos(h)) / Math.sin(h), front = (W / 2 + W / 2 * Math.cos(h)) / Math.sin(h);
    // the hub's bar fills the arm's width out to its front corner on the hub's side whether or not anything's ahead (with nothing
    // ahead it's only cut back to the arm's front face), so the fork's tips stay clear of that corner too: at 90 degrees, letting
    // them in to the nose's V had them 100 mm3 into the hub (the owner's catch, 2026-11-30); with a fillet there, 3 mm, else 1
    const need = Math.max(back + 3, back + chamferOf(h, W).t2 + 2, front + (ahead ? 3 : 1));
    // As close as the first directors let it stand, the fork may have less room than that and still go together; with none, it's
    // refused (at 180 degrees from about 930 MHz, at 90 from 1,050), where it used to come out with the arms cut into the hub.
    const least = Math.max(back, back + chamferOf(h, W).t2, front) + 0.3, short = least - at(far).tips;
    if (short > 0) throw new Error(`This two-beam Yagi is too small for its printed hub: the first directors stand ${short.toFixed(1)} mm too close to the corner for the arms' joints. A lower frequency has the room.`);
    const fits = [];
    for (let t = far; t > 0; t -= 1) {
      let A;
      try { A = at(t); } catch (e) { break; }
      if (A.tips < need) break;
      const d = Object.assign({}, design, { jointAt: t });
      const B = YS.PARTS.BRIM, armFits = YS.placeOn(bed, (A.end - A.tips + 2) * (opts.scale || 1) + B, (W + 8) * (opts.scale || 1) + B, H).fits;      // the arm as it prints, with the same brim margin its part is checked with
      if (!armFits) continue;
      let pieces = Infinity;
      try { pieces = YS.planParts(hubDesign(d), Object.assign({}, opts, { wide: widen(d) })).sections.length; } catch (e) { /* doesn't fit */ }
      if (pieces < Infinity) fits.push({ t, pieces });
    }
    if (!fits.length) return far;
    fits.sort((p, q) => p.pieces - q.pieces || p.t - q.t);
    return fits[0].t;
  }

  /* The owner's text for the hub: all of it if it fits there full size, or if it'd be no bigger on the arms; else none (the arms
     take it). Planned only, so it costs no solids. */
  function onHub(design, hub, opts) {
    const text = String(opts.customText || "").trim();
    if (!text) return "";
    const plan = YS.planParts(hub, Object.assign({}, opts, { customText: text, wide: widen(design) })), C = plan.custom;
    const k = C && C.placed ? C.placed.k : 0;
    if (k >= 1) return text;
    const A = armPlan(design, plan), rods = A.rods.map((r) => ({ x: r.r, d: r.d, L: r.L, driven: false, hole: r.hole, winBack: 0 }));
    const onArm = YS.forkPiece(null, armPlanOf(plan), rods, { t: A.t, bolts: A.bolts }, A.end, { brand: false, customText: text, label: opts.label !== false, pieceName: "the arms", planOnly: true }).custom;
    return k > 0 && !(onArm && onArm.placed && onArm.placed.k > k) ? text : "";
  }

  /** The parts: buildParts on the hub, with the stubs added and the arms after it. opts: the 3D print tab's options. */
  function build(wasm, design0, opts) {
    const design = Object.assign({}, design0, { jointAt: jointFor(design0, opts || {}) }), hub = hubDesign(design);
    let A = null, armWarn = [], caps = [];
    // Yagi Studio's bee and name go on the hub, and the owner's text too where it fits there full size (the owner, 2026-11-29);
    // where it doesn't, on the arms, which have long plain sides, unless it'd be smaller still there
    const text = onHub(design, hub, opts || {}), onArms = !!((opts && opts.customText) || "").trim() && text === "";
    const o = Object.assign({}, opts, { customText: text, wide: widen(design), windowCap: false,
      alter: (K, solid, sec, plan) => { A = A || armPlan(design, plan); return alterHub(design, plan, K, solid, sec); },
      extra: (K, add, plan) => {
        A = A || armPlan(design, plan);
        const made = arm(K, A, plan, { brand: false, customText: onArms ? opts.customText : "", label: !opts || opts.label !== false });
        const a = made.solid, inPlace = opts && opts.inPlace;
        armWarn = made.warnings;
        // in place (tests): where each arm sits on the hub, turned about z onto its line from the driven element
        add("arm", "Arm (print two)", inPlace ? onLine(K, a, A.xd, A.dirs[1]) : a, null,
          "As the file has it, lying flat, the fork's faces standing and every rod's hole vertical, as Yagi Studio's boom pieces print. A brim helps. Print two: both arms are the same part.");
        if (inPlace) add("arm_a", "Arm A, in place", onLine(K, a, A.xd, A.dirs[0]), null, "");
        // the window's caps, made here as the hub's window isn't a plain boom's
        caps = windowCaps(K, plan);
        caps.forEach((c) => add(c.id, c.name, c.solid, c.turn, c.print));
      },
    });
    let R;
    try { R = YS.buildParts(wasm, hub, o); } catch (e) {
      // the arms' stubs make the hub wide where they join it, which a narrow angle with rods ahead of and behind the corner can't fit
      throw new Error(`${e.message} The arms' stubs make the hub wide where they join it: another version on the Design tab, or a bigger bed, may fit.`);
    }
    // the boom's pieces are the hub's: one piece, or rear and front when it's longer than the bed
    R.parts.filter((p) => /^boom/.test(p.id)).forEach((p) => {
      p.name = p.name.replace(/^Boom, section/, "Hub, section").replace(/^Rear boom/, "Hub, rear piece").replace(/^Front boom/, "Hub, front piece").replace(/^Boom$/, "Hub");
      p.file = p.file.replace(/_boom(_\w+)?\.(stl|step)$/, (m, s, e) => `_hub${s || ""}.${e}`);
      p.id = p.id.replace(/^boom/, "hub");
    });
    R.arms = A;
    R.caps = caps.map((c) => c.id);
    R.chamfer = R.plan.hubOpen && R.plan.hubOpen.chamfer;
    R.hub = hub;
    // the hub's pieces that carry the stubs are crosses, not bars: placed on the bed by their outline (the owner's catch, 2026-11-29)
    const bed = R.plan.bed;
    R.parts.filter((p) => /^hub/.test(p.id) && p.size && p.size[1] > W + 4).forEach((p) => {      // (STEP parts have no mesh or size)
      const pts = [];
      p.mesh.t.forEach((t) => t.forEach((v) => pts.push([v[0], v[1]])));
      p.place = YS.placeShape(bed, pts, p.size[2], YS.PARTS.BRIM);
      p.placing = YS.partPlacing(p.place, bed);
    });
    R.warnings = R.plan.warnings.concat(armWarn);
    const big = R.parts.filter((p) => p.place && !p.place.fits);
    if (big.length && !bed.corner) R.warnings.push(`${big.map((p) => p.name).join(" and ")} ${big.length > 1 ? "don't" : "doesn't"} fit the bed straight: tick "Allow printing corner to corner", or use a bigger bed.`);
    return R;
  }

  /**
   * One arm's screws and its joint's bolts and nuts, as parts.js fastenersOf gives a boom's, with x from the driven element along the
   * arm: for the notes, and for the whole antenna's picture (hardware.js).
   */
  function armFasteners(R) {
    const A = R.arms, T = R.plan.taper;
    const rods = A.rods.map((r, i) => ({ x: r.r, d: r.d, L: r.L, name: "D" + (i + 1), driven: false, split: false, hole: r.hole }));
    return YS.PARTS.fastenersOf([{ x0: A.tips, x1: A.end, prev: { t: A.t, bolts: A.bolts }, next: null }], rods, R.plan.sizes, T, R.plan.o);
  }

  /** Notes to keep with the files. */
  function notes(design, R) {
    const A = R.arms, T = YS.twobeam.angleOf(design), L = [];
    L.push(`${design.name}: a two-beam Yagi, beams ${T} degrees apart. EXPERIMENTAL: NOT YET PRINTED, BUILT OR SWEPT.`, "");
    L.push("Parts:");
    R.parts.forEach((p) => L.push(`- ${p.name}: ${p.size.map((v) => v.toFixed(0)).join(" x ")} mm. ${p.print}`));
    const JT = J0(), grip = 2 * A.J.thick - JT.bolt.headDepth - JT.bolt.nutDepth + JT.bolt.nut, bolt = [20, 25, 30, 35, 40, 50].find((n) => n >= grip) || Math.ceil(grip);
    L.push("", "Hardware:", `- 4 x M3 x ${bolt} socket head bolts with nuts: two across each arm's fork and the hub's tongue, as on Yagi Studio's booms; the heads in one prong's recesses, the nuts in the other's.`);
    if (R.plan.o.screws) {
      const ds = R.plan.drivenScrews, P = YS.PARTS, arm = armFasteners(R);
      const holds = P.rodScrewList(P.fastenersOf(R.plan.sections, R.plan.rods, R.plan.sizes, R.plan.taper, R.plan.o).concat(arm, arm));
      L.push(`- ${holds.text} screws holding the rods, one in each rod's middle from the side.` + (ds
        ? ` And for the driven element's two halves, one each, above and below the window, going in at a slant through the corner between arm A's stub and the hub's back, aimed at the rod: ${ds.each.slice().reverse().map((e) => `M3 x ${e.screw} for the ${e.z > 0 ? "upper" : "lower"} one (its hole starts ${e.face.toFixed(1)} mm from the rod's middle)`).join(", ")}.`
        : " The driven element's halves have none (no room for them here), so the silicone in the window holds them."));
    }
    L.push("", "Assembly:",
      `1. Thread the coax ${R.plan && R.plan.sizes.tunnel && R.plan.sizes.tunnel.level ? "in at the opening in the hub's side near its tail and through" : "up through the tunnel in the hub's bottom face"} into the window, then solder it and the hairpin (if any) to the driven element's halves; reach in through the slot at the back. Sweep and trim, then press the window's cap${R.caps && R.caps.length > 1 ? "s" : ""} in on neutral cure silicone and seal round the coax where it comes out.`,
      `2. Slide each arm's fork onto its tongue on the hub until the V seats, and bolt it. The arms point ${T} degrees apart.`,
      "3. Push the rods through and center them, the same length sticking out each side. Arm A's and arm B's rods are cut to the same lengths.",
      "4. Mount the hub's tail as any Yagi Studio boom's: the mast clamp holds the mast where the model has it.");
    L.push("", `Each arm's joint: the tongue's tip ${A.t.toFixed(0)} mm out from the driven element, the fork's tips ${A.tips.toFixed(0)} mm out.`);
    return L.join("\n");
  }

  YS.TWOBEAM_PARTS = { armFasteners, hubDesign, armPlan, build, notes, W, H };
})(typeof self !== "undefined" ? self : globalThis);
