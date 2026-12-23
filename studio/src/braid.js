/*
 * Where the feed coax runs once it leaves the boom, as the general solver's braid wire (crooked.js design.braid).
 *
 * The coax is soldered straight to a split driven element, its shield to one half, with nothing to stop current running back
 * along the shield's outside. That outside is then one more rod of the antenna, so where it lies changes the SWR (the owner,
 * 2026-12-11: "the SWR changes with the angle of the coax"), and a driven element that isn't centred, which alone does nothing,
 * changes it a lot more. The Tune tab asks for the route, so its fit doesn't blame the rods for what the coax does.
 *
 * Where it crosses the reflector matters most. At the rod's middle its voltage is nothing, and a wire square to it takes nothing
 * from its current, so there the coax hardly counts; low on the rod it counts a lot. The one real check so far (a colleague's 8 dBd
 * 915 MHz build, 2026-12-02, the same antenna seconds apart): SWR 1.20 with the coax drawn forward as it came out, 1.41 with it run
 * back across the reflector. The model gives 1.20 for it hanging and 1.32 to 1.45 for it crossing 50 to 70 mm below the middle, as
 * one run back loosely does; tight under the boom, 20 mm below, 1.16 to 1.19. How it really lay wasn't recorded.
 *
 * Millimetres. Solver axes: x along the boom, forward positive; z along the rods, up. The coax leaves the boom's bottom face (-z)
 * just ahead of the reflector on booms made before 2026-12-23 (parts.js tunnelPath), and its side between the reflector and the mount,
 * having passed the reflector's middle, on those made since (levelTunnel). With the rods level, down in the world is across the boom, -y.
 * An estimate: the boom's plastic, the coax's jacket, whoever holds the VNA and the ferrite's true impedance aren't known.
 */
(function (root) {
  "use strict";
  const YS = root.YS;
  const EXIT_AHEAD = 4;           // mm ahead of the reflector where the coax's tunnel comes out: 3 to 10 on every preset
  const LOOSE = 60;               // mm below the reflector's middle where a coax run back loosely crosses it
  const EXIT_BELOW = 19;          // mm from the rods' middle to the boom's bottom face there: half the tail's height
  const MAST_BACK = 74;           // mm behind the reflector to a mast's middle in the boom's own clamp, when the design gives none
  const MAST_D = 42;              // mm, the mast then
  const BODY = { length: 90, d: 40 };   // mm: a NanoVNA-H, or a node in its box, on the coax's end
  const MORE = 400;               // mm of another cable beyond the antenna's own
  const FERRITE = { length: 14, z: [150, 50] };   // mm; ohm at 900 MHz: a guess at a small clip-on, 100 to 200 being usual. Not measured
  const PAST_EXIT = 30;           // mm of coax from where it leaves the boom to the first ferrite: behind the reflector, where there's room. 25 to 45 work alike
  const D = { rg178: 1.4, rg316: 2.0, rg174: 2.2, rg58: 3.6 };      // mm over the braid; other cables take RG316's

  const ROUTES = {
    inside: { name: "Inside the boom past the reflector, out of its side, then hangs" },
    tied: { name: "Inside the boom past the reflector, tied back along the mount, then down the mast" },
    down: { name: "Out under the boom, then hangs straight down" },
    under: { name: "Out under the boom, taped tight back along it, then down the mast" },
    level: { name: "Out under the boom, taped tight back along it, then on, level" },
    loose: { name: "Out under the boom, then back loosely across the reflector" },
  };

  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  /**
   * coax: { route, end: "body" | "more" | "none", shield: "lower" | "upper", ferrites: { boom, mast } }. The coax's length from
   * the feed to its connector is design.cable.length. swing, optional: [back, aside], how far its loose end leans from the
   * route, for asking what happens when it moves; stretch: mm more of it. Null when the coax isn't to be modelled.
   */
  function braidFor(design, coax, swing, stretch) {
    if (!coax || !ROUTES[coax.route]) return null;
    const drv = design.elements.find((e) => e.type === "driven");
    if (!drv) return null;
    const xd = drv.x, xr = Math.min.apply(null, design.elements.map((e) => e.x)), up = coax.shield === "upper";
    const ex = xr < xd ? Math.min(xr + EXIT_AHEAD, xd - 12) : xd - 20, gap = design.gap === undefined ? 3 : design.gap;
    const mast = design.mast && design.mast.on ? { back: design.mast.behind, d: design.mast.d } : { back: MAST_BACK, d: MAST_D };
    const down = design.polarization === "horizontal" ? [0, -1, 0] : [0, 0, -1];
    const start = [xd, 0, (up ? 1 : -1) * gap / 2], exit = [ex, -3.2, -EXIT_BELOW];
    const pts = [[xd - Math.min(10, (xd - ex) / 2), -0.4, start[2]], exit];
    let dir = down;
    if (coax.route === "inside" || coax.route === "tied") {
      // parts.js levelTunnel, out of the boom's side ahead of the mount: from there it hangs, or goes back along the mount, held
      exit.splice(0, 3, xr - 10, 8.5, 0);
      pts.splice(0, 2, [xd - Math.min(6, (xd - xr) / 3), 0.4, 0.5], ...(xr < xd ? [[xr + 1.5, 4.8, 0]] : []), [xr - 2, 4.8, 0], exit);
      if (coax.route === "tied") pts.push([xr - 15, 13, -1], [xr - 44, 14, -3], [xr - mast.back - 10, mast.d / 2 + 5, -24]);
      else pts.push([xr - 14, 12, -4]);
    } else if (coax.route === "loose") {
      pts.push([xr + 4, -3.6, -LOOSE + 4], [xr - 10, -4.6, -LOOSE - 4]);
      const n = Math.hypot(1, 0.5);
      dir = [-1 / n + down[0] * 0.5 / n, down[1] * 0.5 / n, down[2] * 0.5 / n];
    } else if (coax.route !== "down") {
      pts.push([Math.min(xr, ex) - 9, -9, -EXIT_BELOW - 6]);
      if (coax.route === "under") pts.push([xr - mast.back, -(mast.d / 2 + 5), -EXIT_BELOW - 6]);
      else dir = [-1, 0, 0];
    }
    if (swing) {
      const back = coax.route === "level" ? down : [-1, 0, 0], v = add(add(dir, back, swing[0]), [0, -1, 0], swing[1]), n = Math.hypot(v[0], v[1], v[2]);
      dir = v.map((q) => q / n);
    }
    const total = Math.max(40, ((design.cable && design.cable.length) || 250)) + (coax.end === "more" ? MORE : 0) + (stretch || 0);
    // follow the route until the coax runs out
    const path = [];
    let at = start, used = 0, turn = null;
    for (const p of pts) {
      const L = dist(at, p);
      if (used + L >= total) { path.push(add(at, p.map((q, i) => (q - at[i]) / L), total - used)); used = total; break; }
      path.push(p); used += L; at = p;
      if (p === exit) turn = { exit: used };
    }
    if (used < total) { if (turn) turn.mast = used; path.push(add(at, dir, total - used)); }
    const chokes = [], f = coax.ferrites || {}, put = (s) => { if (s + FERRITE.length / 2 < total) chokes.push({ at: s, length: FERRITE.length, z: FERRITE.z }); };
    if (f.boom && turn) put(turn.exit + PAST_EXIT);
    if (f.mast && turn && turn.mast) put(turn.mast + (coax.route === "under" || coax.route === "tied" ? 6 : 40) + FERRITE.length / 2);
    return { path, d: D[design.cable && design.cable.kind] || D.rg316, side: up ? 1 : -1, chokes, body: coax.end === "body" || coax.end === undefined ? BODY : null };
  }

  YS.coax = { ROUTES, FERRITE, PAST_EXIT, braidFor };
})(typeof globalThis !== "undefined" ? globalThis : this);
