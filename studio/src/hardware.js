/*
 * Yagi Studio: what you add to the printed parts, for the whole antenna's picture (the owner, 2026-12-28: "show how it would look
 * finished and deployed"): the screws that hold the rods, the bolts and nuts across the boom's joints, the screws that hold the
 * boom in its mount, the hose clamps through the mount and round the pole, and the coax out of its tunnel and down the mast, tied;
 * and on the node pod its gland, its breather and the solar panel on its top.
 *
 * It's only a picture: none of this is in the files. But everything stands where the parts' own holes are (parts.js fastenersOf,
 * and the mounts' own meshes, measured), at the sizes the notes list, so a screw that couldn't reach would show, and
 * tests/dressed.js checks that nothing here goes through the plastic. No page here: it runs in the parts' worker.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const HEAD = { d: 5.5, h: 3, hex: 2.5, deep: 1.6 };      // mm: an M3 socket head screw's head, and the hexagon in it
  const SHANK = 2.9;                                       // mm: its thread, across
  const NUT = { flats: 5.5, t: 2.4 };                      // an M3 nut
  const BAND = { w: 12.7, t: 0.8, play: 0.12 };            // a 1/2 in hose clamp's band, wide and thick, and the air under it
  const TIE = { w: 3.8, t: 1.2 };                          // a cable tie
  const JACKET = { rg178: 1.8, rg316: 2.5, rg174: 2.8, most: 2.6 };      // coax across its jacket, mm; the thickest that goes through the tunnel
  const PANEL = 2.2;                                       // mm: the thin nut that holds an SMA socket in the pod's base
  const REACH = 150;                                       // mm of mast drawn above and below the boom
  const SOLAR = { long: 224.6, wide: 147.7, thick: 6.2, tilt: 58, up: 70 };      // the solar panel on the pod's top: the 7 W one that's been tried on it, its tilt, and its swivel's height
  const SIDES = 32;                                        // round things here have this many

  const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  /* ---------- the shapes, each made once ---------- */

  function shapes(wasm) {
    const { Manifold, CrossSection } = wasm, made = {};
    const cyl = (d, z0, z1, n = SIDES, d1 = d) => Manifold.cylinder(z1 - z0, d / 2, d1 / 2, n).translate([0, 0, z0]);
    const hexagon = (flats, z0, z1) => { const r = flats / Math.sqrt(3); return new CrossSection([[0, 1, 2, 3, 4, 5].map((k) => [r * Math.cos(k * Math.PI / 3), r * Math.sin(k * Math.PI / 3)])], "NonZero").extrude(z1 - z0).translate([0, 0, z0]); };
    const once = (key, f) => made[key] || (made[key] = shaded(f()));
    return {
      Manifold, CrossSection,
      /* A socket head screw, its head's underside at z = 0 and its head up. */
      screw: (l) => once("screw" + l, () => Manifold.union([cyl(HEAD.d, 0, HEAD.h - 0.35), cyl(HEAD.d, HEAD.h - 0.35, HEAD.h, SIDES, HEAD.d - 0.7), cyl(SHANK, -l + 0.5, 0.01, 20), cyl(SHANK - 1, -l, -l + 0.5, 20, SHANK)]).subtract(hexagon(HEAD.hex, HEAD.h - HEAD.deep, HEAD.h + 1))),
      /* A nut on its face at z = 0, a corner toward +x, its two outer edges chamfered. */
      nut: () => once("nut", () => hexagon(NUT.flats, 0, NUT.t).intersect(Manifold.intersection([cyl(2 * NUT.t + NUT.flats * 1.02, 0, NUT.t * 4, 48, 0.1), cyl(0.1, -NUT.t * 3, NUT.t, 48, 2 * NUT.t + NUT.flats * 1.02)])).subtract(cyl(SHANK + 0.1, -1, NUT.t + 1, 24))),
      /* The nut that holds an SMA socket in the pod's base, its face at z = 0. */
      panel: () => once("panel", () => hexagon(8, 0, PANEL - 0.2).subtract(cyl(6.2, -1, PANEL, 24))),
      /* A coax plug at z = 0 looking down -z: its ferrule, its body and its hex coupling nut. */
      plug: () => once("plug", () => Manifold.union([cyl(4.4, -7, 1.5, 24), cyl(6.2, -10.5, -7, 24), hexagon(8, -17.5, -10.5), cyl(7.2, -18.3, -17.5, 24)])),
      /* The same in N, on its jack: the jack's nut and thread run into it. */
      plugN: () => once("plugN", () => Manifold.union([cyl(7, -12, 1.5, 24), cyl(13, -20, -12, 24), cyl(20.4, -38, -20, 40), hexagon(19, -46, -42.5), cyl(15.8, -42.5, -38, 32)])),
      /* What screws into the pod's base, its face at z = 0 and the rest of it out along z: a cable gland, a breather, a push button. */
      port: (kind, [flats, round, out]) => once("port" + kind, () => (kind === "switch" ? Manifold.union([cyl(round, 0, 2.6), cyl(9, 2.6, out, 24)])
        : kind === "vent" ? Manifold.union([hexagon(flats, 0, 5), cyl(round * 0.9, 5, out - 3), cyl(round * 0.9, out - 3, out, SIDES, round * 0.6)])
          : Manifold.union([hexagon(flats, 0, 6), cyl(round, 6, out - 6), cyl(round, out - 6, out, SIDES, round * 0.62)]).subtract(cyl(4, out - 5, out + 1, 20)))),
    };
  }
  const shaded = (m) => { const g = m.getMesh(), n = g.numProp, v = g.vertProperties, c = new Float32Array(v.length / n * 3); for (let i = 0, k = 0; i < v.length; i += n) { c[k++] = v[i]; c[k++] = v[i + 1]; c[k++] = v[i + 2]; } return YS.shadeMesh({ v: c, i: Uint32Array.from(g.triVerts) }); };

  /** A shape moved to a place, its own z along dir; up: the way its own x goes, or near it. */
  function put(draw, at, dir, up) {
    const z = unit(dir), ref = up && Math.abs(up[0] * z[0] + up[1] * z[1] + up[2] * z[2]) < 0.99 ? up : Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], y = unit(cross(z, ref)), x = cross(y, z);
    return YS.movedDraw(draw, [0, 1, 2].map((k) => [x[k], y[k], z[k]]), at);
  }

  /* ---------- bands: a hose clamp's, a cable tie's ---------- */

  /** The shortest loop round some circles [x, y, r] and points, as a polygon. */
  function loopRound(circles) {
    const pts = [];
    for (const [x, y, r, a0 = 0, a1 = 360] of circles) { const n = r > 0.01 ? Math.max(6, Math.ceil((a1 - a0) / 5)) : 0; for (let k = 0; k <= n; k++) { const a = (a0 + (a1 - a0) * (n ? k / n : 0)) * Math.PI / 180; pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
    return half(pts).concat(half(pts.slice().reverse()));
  }
  /** A band t thick and w wide round those circles, about the height z. */
  function band(S, circles, t, w, z, play) {
    const grown = (d) => loopRound(circles.map(([x, y, r, a0, a1]) => (a0 === undefined ? [x, y, r + d] : [x, y, r + d, a0, a1])));
    return new S.CrossSection([grown(play + t), grown(play).reverse()], "EvenOdd").extrude(w).translate([0, 0, z - w / 2]);
  }

  /**
   * A worm-drive hose clamp round a pole (x, r) and whatever else its band goes round, about the height z: the band, the housing with
   * its screw at the angle deg round the pole (its back is 180), the screw's head pointing back, where a driver reaches it, and the
   * band's free end, slotted, past the housing on the other side, as far as the band still lies on the pole. over: turned over, so
   * the housing is on the pole's other side.
   */
  function hoseClamp(S, pole, others, z, deg, over) {
    const { Manifold, CrossSection } = S, [px, r] = pole, turn = -1, R = r + BAND.play + BAND.t, a0 = deg * Math.PI / 180;
    const ring = band(S, [[px, 0, r], ...others], BAND.t, BAND.w, z, BAND.play);
    // along the band from the housing's middle by s mm, out from the pole by v
    const at = (s, v) => { const a = a0 + turn * s / R; return [px + (R + v) * Math.cos(a), (R + v) * Math.sin(a)]; };
    const strip = (s0, s1, v0, v1, w) => { const n = Math.max(4, Math.ceil(Math.abs(s1 - s0) / 1.5)), pts = []; for (let k = 0; k <= n; k++) pts.push(at(s0 + (s1 - s0) * k / n, v0)); for (let k = n; k >= 0; k--) pts.push(at(s0 + (s1 - s0) * k / n, v1)); return new CrossSection([turn * (s1 - s0) > 0 ? pts.slice().reverse() : pts], "NonZero").extrude(w).translate([0, 0, z - w / 2]); };
    // the housing: a domed cover over the worm, on a saddle that follows the pole
    const [cx, cy] = at(0, 0), out = [Math.cos(a0), Math.sin(a0)], along = [-turn * Math.sin(a0), turn * Math.cos(a0)];
    const place = (m) => m.transform([along[0], along[1], 0, 0, 0, 0, turn, 0, out[0], out[1], 0, 0, cx, cy, z, 1]);      // its x along the band, its z out from the pole, its y up or down the pole
    const lying = (d, x0, x1, h, n = 24) => Manifold.cylinder(x1 - x0, d / 2, d / 2, n).rotate([0, 90, 0]).translate([x0, 0, h]);
    const cover = Manifold.hull([lying(8.6, -6, 6, 4.7), Manifold.cube([13, 13.6, 1]).translate([-6.5, -6.8, -1.2])].flatMap((m) => { const g = m.getMesh(), o = []; for (let k = 0; k < g.vertProperties.length; k += g.numProp) o.push([g.vertProperties[k], g.vertProperties[k + 1], g.vertProperties[k + 2]]); return o; }));
    const hexHead = () => { const rr = 7.9 / Math.sqrt(3); return new CrossSection([[0, 1, 2, 3, 4, 5].map((k) => [rr * Math.cos(k * Math.PI / 3), rr * Math.sin(k * Math.PI / 3)])], "NonZero").extrude(4.4).rotate([0, 90, 0]).translate([8.6, 0, 4.7]).subtract(Manifold.cube([3, 1.3, 12], true).translate([13, 0, 4.7])); };
    const worm = Manifold.union([lying(9.4, 7.4, 8.7, 4.7), lying(6.2, 5.8, 7.6, 4.7), hexHead(), lying(5.6, -8.4, -5.8, 4.7)]);
    // the band's end goes under the cover and out behind it, its slots showing
    const long = Math.min(30, R * (266 - deg) * Math.PI / 180), slots = [];
    let tail = strip(-long, -4, 0.05, 0.05 + BAND.t, BAND.w);
    for (let s = 2 - long; s < -9; s += 3.2) slots.push(strip(s, s + 1.4, -0.3, BAND.t + 0.6, 7.6));
    if (slots.length) tail = tail.subtract(Manifold.union(slots));
    const saddle = strip(-8, 8, -0.05, 0.95, 14.4);
    return [Manifold.union([ring, tail, saddle, place(cover)]), place(worm)].map((m) => shaded(over ? m.translate([0, 0, -z]).rotate([180, 0, 0]).translate([0, 0, z]) : m));
  }

  /** A cable tie round the mast and the coax lying on it. */
  function tie(S, mast, coax, z) {
    const { Manifold } = S, [px, r] = mast, [cx, cy, cr] = coax, a = Math.atan2(cy, cx - px), b = a - 0.62, R = r + 0.1 + TIE.t;
    const ring = band(S, [[px, 0, r], [cx, cy, cr]], TIE.t, TIE.w, z, 0.1);
    const box = Manifold.cube([5.4, 6, 5], true).translate([R + 1.3, 0, 0]).rotate([0, 0, b * 180 / Math.PI]).translate([px, 0, z]);
    return shaded(Manifold.union([ring, box]));
  }

  /* ---------- the coax ---------- */

  /** Its centre line inside the boom, from the solder window out of the tunnel (parts.js levelTunnel, tunnelPath), or along the open groove. */
  function tunnelLine(plan) {
    const p = plan.sizes.tunnel, drv = plan.rods.find((r) => r.driven);
    if (!drv) return null;
    if (!p) {
      const G = YS.PARTS.GROOVE_COAX, y = plan.sizes.w / 2 - G.depth + 1.1, z = G.floor + 1.1;
      return [[drv.x - drv.winBack + 2, 0.5, 0], [drv.x - drv.winBack - 2, y - 1, z], [drv.x - drv.winBack - 7, y, z], [8, y, z], [2, y + 2, z], [-1, y + 5, z]];
    }
    if (p.level) return p.pts;
    const run = [p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0], u = unit(run), on = (k) => add([p.x1, p.y1, p.z1], u, k);
    if (p.low) return [add([p.x0, p.y0, p.z0], u, -2), on(0), on(2)];
    const g = p.deg * Math.PI / 180, bend = [1, 2, 3, 4].map((i) => { const q = g * i / 4; return [p.xa - p.R * Math.sin(q), p.y0, p.zw - p.R * (1 - Math.cos(q))]; });
    return [[p.xw + 2, p.y0, p.zw], [p.xa, p.y0, p.zw], ...bend, on(0), on(2)];
  }

  /** A curve from a, leaving along u, to b, arriving along v; p and q: how far each end holds its way, mm. Its points, without the first. */
  function curve(a, u, b, v, p, q) {
    const c = add(a, unit(u), p), d = add(b, unit(v), -q), n = Math.max(6, Math.round((len(sub(c, a)) + len(sub(d, c)) + len(sub(b, d))) / 2));
    return Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, w = 1 - t; return a.map((x, k) => w * w * w * x + 3 * w * w * t * c[k] + 3 * w * t * t * d[k] + t * t * t * b[k]); });
  }
  const DOWN = [0, 0, -1];

  /**
   * The way the coax goes once it's out of the boom, in the world as the antenna stands: back past the mount and down the mast, close
   * under it as the notes say to tie it, or hanging where there's no mast. from: its line in the boom. o: { d, low: the mount's lowest
   * point, front: its block's front face, mast: [x, radius] to go down, wide: the mount's head is wider than the coax's opening (the
   * hand grip's, the pod's), pod, hang: how far under the pod's base the plug's end is, under: the height of the boom's bottom, where it
   * has to run back along it }.
   * Returns { pts, at: where it lies on the mast, ties: heights to tie it at, plug: where it ends }.
   */
  function wayDown(from, o) {
    const E = from[from.length - 1], u = unit(sub(E, from[from.length - 2])), pts = [];
    let a = E, w = u;
    const go = (b, v, p, q) => { pts.push(...curve(a, w, b, v, p, q)); a = b; w = v; };
    // out of the bottom of a boom a good way ahead of its mount: back along it, just clear of the rods, taped tight
    const back = o.under !== undefined && E[0] > 30;
    if (back) { const y = E[1] || -3.6; go([E[0] - 26, y, o.under], [-1, 0, 0], 8, 12); go([12, y, o.under], [-1, 0, 0], 20, 20); if (o.mast) go([-24, y, o.low + 5], [-0.7, 0, -0.7], 18, 14); }
    if (o.wide) {
      // it bends in the open stretch ahead of the mount's head, out to the side and down
      const e = [E[0] + (E[1] - o.side - 1.5), o.side + 1.5, E[2]];
      if (w[2] > -0.3) { pts.push(e); a = e; go([-3.4, o.side + 8.6, E[2] - 1.6], [0, 1, -0.5], 3, 3); go([-3, o.side + 17, E[2] - 26], DOWN, 7, 13); } else go([-2, E[1], E[2] - 24], DOWN, 3, 12);
    } else if (!back || !o.mast) go([Math.max(o.front + 11, Math.min(a[0] - 12, o.front + 16)), w[2] < -0.3 || o.under !== undefined ? a[1] : Math.max(a[1] + 5.5, 15), a[2] - (w[2] < -0.3 ? 26 : 30)], DOWN, 12, 15);
    if (o.mast) {
      // round to the mast's front, which faces the antenna, a little to the side the screws are on
      const [px, r] = o.mast, q = -0.16, R = r + o.d / 2 + 0.15, x = px + R * Math.cos(q), y = R * Math.sin(q), z = o.low - 26;
      go([x, y, z], DOWN, 20, 22); pts.push([x, y, z - 12], [x, y, -REACH]);
      return { pts, at: [x, y], ties: [z - 7, -REACH + 16].filter((v, i, l) => !i || l[0] - v > 14) };
    }
    if (o.pod) {
      // down in front of the pod and up into the socket in its base
      const [sx, sy, sz] = o.pod;
      go([a[0], a[1], sz + 4], DOWN, 14, 14); go([(a[0] + sx) / 2, (a[1] + sy) / 2, sz - o.hang - 17.4], unit([sx - a[0], sy - a[1], 0]), 26, 18); go([sx, sy, sz - o.hang], [0, 0, 1], 18, 12);
      return { pts, ties: [], plug: { at: a, dir: DOWN } };
    }
    go([a[0] + 6, a[1] - 3, Math.min(a[2] - 40, -98)], unit([0.12, -0.08, -1]), 18, 16);
    return { pts, ties: [], plug: { at: a, dir: w.map((v) => -v) } };
  }

  /**
   * A solar panel on the pod's swivel top, and its cable down the pod's side and up through the gland: as the one that's been built has it
   * (the owner's photos, 2026-12-28), white, standing on its end, an arm from the base to its back. It faces sideways, over nothing but air:
   * the sun decides that in the end. top: [x, y, z] of the top's middle; gland: where the gland's hole is, how far it stands out, and how
   * far to the side the cable hangs on its way down: the panel's own side, clear of the pod, as the coax's jack is on the other or in the
   * middle. { parts, tubes }.
   */
  function solarPanel(S, top, gland) {
    const { Manifold } = S, cyl = (d, z0, z1, d1 = d, n = 48) => Manifold.cylinder(z1 - z0, d / 2, d1 / 2, n).translate([0, 0, z0]), t = SOLAR.tilt * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const { long: l, wide: w, thick: h } = SOLAR, k = -1, at = [0, k * 32 * s, SOLAR.up + 32 * c];      // the panel's back, off the arm's end; its front faces -y, the side the picture starts from
    // the panel in its own frame: x across it, y up its slope from the arm, z out of its front
    const lean = (m) => m.transform([1, 0, 0, 0, 0, c, s, 0, 0, k * s, c, 0, at[0], at[1], at[2], 1]), slab = (x, y, z, d, dy = 0) => Manifold.cube([x, y, d], true).translate([0, 22 + dy, z + d / 2]);
    const heads = [90, 210, 330].map((a) => cyl(7, 5, 8.8, 7, 24).translate([27 * Math.cos(a * Math.PI / 180), 27 * Math.sin(a * Math.PI / 180), 0]));
    const foot = Manifold.union([cyl(70, 0, 4), cyl(70, 4, 5.4, 67.2), cyl(27, 5, 16), Manifold.cylinder(13, 17, 17, 6).translate([0, 0, 17]), cyl(17, 15, SOLAR.up), Manifold.sphere(8.5, 40).translate([0, 0, SOLAR.up])]);
    const frame = lean(Manifold.union([slab(w, l, 0, h), slab(70, 92, -7, 7.01, -12), Manifold.cylinder(8, 11, 11, 32).translate([0, 0, -14])])), stud = lean(cyl(6, -34, -8, 6, 24));
    const cells = lean(slab(w - 9, l - 9, h - 0.01, 0.25)), lines = [-2, -1, 0, 1, 2].map((i) => slab(w - 9, 1, h + 0.2, 0.12, i * (l - 9) / 5));
    const parts = [["white", foot], ["white", frame], ["steel", stud], ["solar", cells], ["steel", lean(Manifold.union(lines))], ["steel", Manifold.union(heads)]].map(([what, m]) => ({ what, draw: shaded(m.translate(top)), sun: true }));
    if (!gland) return { parts, tubes: [] };
    // out of the back's lower end, and down
    const low = -46, from = add(top, [8, at[1] + c * low, at[2] + s * low - 3]), [gx, gy, gz] = gland.at, side = [top[0] - 4, gland.side], pts = [from], way = Math.sign(gland.side);
    let a = from, u = [0, 0.35 * way, -1];
    const go = (b, v, p, q) => { pts.push(...curve(a, u, b, v, p, q)); a = b; u = v; };
    go([side[0], side[1], top[2] - 24], DOWN, 16, 30); go([side[0], side[1], gz + 2], DOWN, 30, 30);
    go([(side[0] + gx) / 2, (side[1] + gy) / 2, gz - 46], unit([gx - side[0], gy - side[1], 0]), 30, 14); go([gx, gy, gz - gland.out + 3], [0, 0, 1], 16, 14);
    return { parts, tubes: [{ pts, d: 3.4, what: "white", loose: true, sun: true }] };
  }

  /* ---------- putting it on ---------- */

  /** The solid stretches of a shape along a line through (p, q) across the axis k: [from, to] each, in order. */
  function along(S, solid, k, p, q) {
    const size = [0.06, 0.06, 0.06], at = [0, 0, 0], other = [0, 1, 2].filter((j) => j !== k);
    size[k] = 600; at[other[0]] = p; at[other[1]] = q;
    return solid.intersect(S.Manifold.cube(size, true).translate(at)).decompose().map((m) => { const b = m.boundingBox(); return [b.min[k], b.max[k]]; }).sort((a, b) => a[0] - b[0]);
  }

  /**
   * Everything that's added to a boom's parts, in the world as the antenna stands: { parts: [{ draw, what }], tubes: [{ pts, d, what,
   * loose }] }. R: buildParts's result, in place; o: its options; kind: the antenna's.
   */
  function dress(wasm, design, R, o, kind) {
    const S = shapes(wasm), P = YS.PARTS, plan = R.plan, T = plan.taper, flat = design.polarization === "horizontal", parts = [], tubes = [];
    const roll = flat ? ([x, y, z]) => [x, z, -y] : (p) => p;      // the boom, and what's in it, on its side where the rods lie flat
    const put1 = (what, draw, at, dir, up) => parts.push({ what, draw: put(draw, at, dir, up) });
    const fasten = (list, move = (p) => p) => list.forEach((f) => {
      const at = roll(move(f.at)), dir = sub(roll(move(add(f.at, f.dir))), at);
      put1("steel", f.kind === "nut" ? S.nut() : S.screw(f.len), at, dir, f.up ? roll([0, 0, 1]) : roll([1, 0, 0]));
    });
    const solidOf = (p) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(p.mesh.v), triVerts: Uint32Array.from(p.mesh.i) }));

    // 1. the rods' screws and the joints' bolts and nuts
    // (not on a biquad's flat arm, whose front is made over round its wires, with no rod to hold)
    fasten(P.fastenersOf(plan.sections, plan.rods, plan.sizes, T, plan.o).filter((f) => !(kind === "biquad" && f.rod && design.biquad.feed === "flat")));
    if (kind === "twobeam" && R.arms) {
      const A = R.arms, list = YS.TWOBEAM_PARTS.armFasteners(R);
      A.dirs.forEach((h) => { const c = Math.cos(h), s = Math.sin(h); fasten(list, ([x, y, z]) => [A.xd + c * x - s * y, s * x + c * y, z]); });
      // the driven element's two go in at a slant, past the arm's stub
      const D = plan.drivenScrews;
      if (D) D.each.forEach((e) => { const q = D.angle * Math.PI / 180, out = [-Math.cos(q), -Math.sin(q), 0], r = plan.rods.find((k) => k.driven).d / 2; fasten([{ kind: "screw", at: add([A.xd, 0, e.z], out, r + e.screw), dir: out, len: e.screw }]); });
    }
    const own = { corner: () => YS.CORNER_PARTS, biquad: () => YS.BIQUAD_PARTS }[kind];
    if (own) fasten(own().fasteners(design, plan));

    // 2. the mount: its own screws, and what holds it to the mast
    const mount = R.parts.find((p) => /^(mast_mount|pole_arm|hand_grip|tripod_mount)$/.test(p.id)), px = P.REAR + 7, up = roll([0, 0, 1]), k = flat ? 1 : 2, sg = up[k];
    const m3 = (l) => P.m3For(l);
    let low = 0, front, mast = null;
    const wireSide = kind === "moxon" && design.moxon && design.moxon.form === "wire";      // its wire, in its groove, is on the coax's side: so is the view, and the clamps' screws
    if (mount) {
      const M = solidOf(mount), b = M.boundingBox(), hx = mount.owners ? YS.MAST_CLAMP.hx + P.MOUTH - YS.MAST_CLAMP.mouth : px;
      low = b.min[2];
      // the faces the screws' heads stand on, beside their hole
      const side = (h) => (k === 1 ? along(S, M, 1, hx, h) : along(S, M, 2, hx, h)), s = side(2.45), top = s.length ? s[s.length - 1][1] : 0, bot = s.length ? s[0][0] : 0, face = (v) => (k === 1 ? [hx, v, 0] : [hx, 0, v]), hi = sg > 0 ? top : bot, lo = sg > 0 ? bot : top;
      if (mount.id === "mast_mount") {
        const tail = [T.zb(px) + T.Ht, T.zb(px)], deep = P.NUT_SLOT.in + NUT.t + P.NUT_SLOT.thick, L = [Math.abs(hi) - tail[0] + deep, Math.abs(lo) + tail[1] + deep].map((v) => (mount.owners ? 16 : m3(v)));
        put1("steel", S.screw(L[0]), face(hi), up, [1, 0, 0]);
        put1("steel", S.screw(L[1]), face(lo), up.map((v) => -v), [1, 0, 0]);
        // the long one, from the V's seat into the tail's end, behind the pole
        const zc = T.zb(px) + T.Ht / 2, bz = mount.owners ? YS.MAST_CLAMP.bz + T.zb((P.REAR + P.MOUTH) / 2) + T.Ht / 2 - (YS.MAST_CLAMP.floor + YS.MAST_CLAMP.height / 2) : zc, axis = roll([0, 0, bz]), in1 = along(S, M, 0, axis[1] + (flat ? 0 : 2.6), axis[2] + (flat ? 2.6 : 0));
        if (in1.length) put1("steel", S.screw(30), [in1[0][0], axis[1], axis[2]], [-1, 0, 0], [0, 0, 1]);
        front = P.REAR - 3;
      } else {
        // one long bolt through, its nut in the recess under the socket
        const seat = Math.abs(lo), at = (v) => (k === 1 ? [px, v, 0] : [px, 0, v]), l = m3(Math.abs(hi) + seat + NUT.t);
        put1("steel", S.screw(l), at(hi), up, [1, 0, 0]);
        put1("steel", S.nut(), at(-sg * seat), up.map((v) => -v), [1, 0, 0]);
        front = -52;
      }
      if (mount.id === "pole_arm") {
        const socket = R.parts.find((p) => p.id === "pole_socket"), cx = -(P.TRIPOD.back + P.TRIPOD.size / 2 + 18), zh = -P.poleSocketAt(plan, flat)[2], B = P.POLE.bolts, l = m3(2 * zh + P.POLE.plate + NUT.t);
        for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { put1("steel", S.screw(l), [cx + a * B, c * B, zh], [0, 0, 1], [1, 0, 0]); put1("steel", S.nut(), [cx + a * B, c * B, -zh - P.POLE.plate], [0, 0, -1], [1, 0, 0]); }
        // and the painter's pole, screwed in
        if (socket) { const deep = YS.POLE_SOCKET.depth, tip = -zh - P.POLE.plate + 1 - YS.POLE_SOCKET.height; tubes.push({ pts: [[cx, 0, tip + deep - 2], [cx, 0, tip - 4]], d: 15, what: "mast" }, { pts: [[cx, 0, tip - 3], [cx, 0, -REACH]], d: 25, what: "mast", main: true }); low = tip - 3; mast = [cx, 12.5]; }
      }
    }
    if (o.mount === "mast") {
      const d = design.mast && design.mast.d ? design.mast.d : 42;
      mast = [-YS.mastBehind(d), d / 2];
      tubes.push({ pts: [[mast[0], 0, -REACH], [mast[0], 0, REACH]], d, what: "mast", main: true });
      // through the clamp's two slots: against the slot's inside, out past the block's own corners, and round the pole
      const C = P.STRAP, seat = P.clampAt().px, cx = seat + C.ahead, half = P.CRADLE.half * Math.PI / 180, ang = 90 - P.CRADLE.half, r = C.r - C.t / 2, end = [cx + r * Math.cos(ang * Math.PI / 180), r * Math.sin(ang * Math.PI / 180)];
      const legAt = (y) => end[0] - (y - end[1]) * Math.cos(half) / Math.sin(half), bx = P.REAR - 3 - P.CRADLE.len, thin = mast[1] + BAND.t < C.exit[1] - 0.6;
      const corners = thin ? [[legAt(C.exit[0]), C.exit[0]], [cx + 3, C.exit[0]]] : [[legAt(P.CRADLE.w / 2), P.CRADLE.w / 2], [bx, P.CRADLE.w / 2]];
      const others = [[cx, 0, r, -ang, ang], ...corners.flatMap(([x, y]) => [[x, y, 0.01], [x, -y, 0.01]])], M = solidOf(mount), shift = zShift(S, M, cx + C.r);
      [C.z, -C.z].forEach((z, i) => hoseClamp(S, mast, others, z + shift, 214, wireSide).forEach((draw) => parts.push({ what: "steel", draw, clamp: true })));
    }
    if (o.mount === "pod" && R.pod) {
      const Q = R.pod, d = design.mast && design.mast.d ? design.mast.d : 42;
      low = Q.low;
      if (Q.straps) {
        mast = [Q.apex - d / 2 / Math.sin(Q.half), d / 2];
        // what stands on the pod's top needs the mast's top: the mast ends just over the pod's back there
        const onTop = ["mount", "sma", "n"].includes(Q.top.kind) && Q.top.back !== null;
        tubes.push({ pts: [[mast[0], 0, -REACH], [mast[0], 0, onTop ? Q.top.back + 8 : REACH]], d, what: "mast", main: true });
        // each tunnel a half ring, bowed toward the pole: the band lies on its inside, and leaves over the jaws' edges
        Q.straps.forEach((z) => hoseClamp(S, mast, [[Q.ring[0], 0, Q.ring[1], -90, 90]], z, 200).forEach((draw) => parts.push({ what: "steel", draw, clamp: true })));
      }
      Q.ports.filter((p) => p.kind !== "patch").forEach((p) => put1(p.kind === "switch" ? "steel" : "tie", S.port(p.kind, p.out), p.at, DOWN, [1, 0, 0]));
      if (Q.top.kind === "mount") { const g = Q.ports.find((p) => /^pg/.test(p.kind)), sun = solarPanel(S, [Q.x, 0, Q.top.z], g && { at: g.at, out: g.out[2], side: -(Q.r + 13) }); parts.push(...sun.parts); tubes.push(...sun.tubes); }
    }

    // 3. the coax
    const inside = tunnelLine(plan);
    if (inside) {
      const kindOf = design.cable && JACKET[design.cable.kind] ? design.cable.kind : "rg316", d = Math.min(JACKET[kindOf], JACKET.most), line = inside.map(roll);
      const tun = plan.sizes.tunnel, wide = o.mount === "grip" || o.mount === "pod", down = !!tun && !tun.level, end = line[line.length - 1];
      const way = wayDown(line, { d, low, front: front === undefined ? -30 : front, wide, side: plan.sizes.w / 2, mast: wide ? null : mast, pod: o.mount === "pod" && R.pod ? R.pod.sma : null, hang: R.pod && R.pod.n ? 46.4 : 18.4 + PANEL, under: down && !flat ? Math.min(end[2] + 0.5, -plan.sizes.h / 2 - d / 2 - 0.2, T.zb(0) - d / 2 - 0.2) : undefined });
      tubes.push({ pts: line.concat(way.pts), d, what: kindOf, loose: true });
      if (mast && !wide) way.ties.forEach((z) => parts.push({ what: "tie", draw: tie(S, mast, [way.at[0], way.at[1], d / 2], z) }));
      const n = o.mount === "pod" && R.pod && R.pod.n;
      if (way.plug) put1(n ? "steel" : "gold", n ? S.plugN() : S.plug(), way.plug.at, way.plug.dir);
      if (o.mount === "pod" && R.pod && R.pod.sma && !n) put1("gold", S.panel(), R.pod.sma, DOWN, [1, 0, 0]);
    }
    if (kind === "loopyagi" && YS.loopyagi) sleeves(design, plan, tubes);
    return { parts, tubes, view: wireSide ? { yaw: 1.95, pitch: 0.3 } : null };
  }

  /** How far up or down the clamp's slots are from the made-here clamp's, on the owner's own, which sits as each boom's tail holds it. */
  function zShift(S, solid, x) {
    const s = along(S, solid, 2, x, 0), gaps = s.slice(1).map((b, i) => [s[i][1], b[0]]).filter(([a, b]) => b - a > 10 && b - a < 20);
    return gaps.length === 2 ? (gaps[0][0] + gaps[0][1] + gaps[1][0] + gaps[1][1]) / 4 : 0;
  }

  /** A loop Yagi's brass sleeves, over each loop's ends at its far side. */
  function sleeves(design, plan, tubes) {
    const L = YS.loopyagi.JOIN.sleeve, side = design.loop.side || YS.loopyagi.SIDE, drv = plan.rods.find((r) => r.driven), from = design.elements.find((e) => e.type === "driven");
    design.elements.forEach((e) => { const x = drv.x + e.x - from.x, y = side * e.L; tubes.push({ pts: [[x, y, -L / 2], [x, y, L / 2]], d: 3.175, what: "brass" }); });
  }

  YS.dressParts = dress;
  YS.HARDWARE = { shapes, hoseClamp, tie, tunnelLine, wayDown, BAND, JACKET, REACH };
})(typeof globalThis !== "undefined" ? globalThis : this);
