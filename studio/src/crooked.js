/*
 * The general solver: rods that aren't straight, parallel or centred, and closed loops.
 *
 * solver.js folds every rod about the boom and uses a closed form for parallel rods. Those two shortcuts make
 * it fast, and they are why it can't take a rod that leans, bends or sits to one side. This drops both and keeps
 * the rest: the same graded mesh, tube kernel, flat-end and tip corrections. YS.sweep and YS.pattern3d hand a
 * design over to it when any rod has a crook.
 *
 * Method. Galerkin with Richmond's sine tents on every panel of a whole rod, in the mixed-potential form,
 * which holds for panels at any angle (Harrington, "Field Computation by Moment Methods", 1968):
 *
 *     Z_mn = j eta / (4 pi) * [ k * integral integral (t.t') f_m f_n G  -  1 / k * integral integral f_m' f_n' G ]
 *
 * Within a rod G is the tube kernel, as in solver.js, taken at the distance between the two points, so a bent
 * rod joins up with a straight one as the bend goes to nothing. Between rods it is a filament, also as in
 * solver.js. Each frequency takes tens of milliseconds, against 1 ms there.
 *
 * Bends, leans and shifts keep each rod's length along its curve, as bending a real rod does. A rod is held
 * straight inside the boom, so each half bends on its own, in any direction, from where it leaves the boom or
 * from further out. The mesh nodes follow the curve and each panel is the straight chord between two of them.
 *
 * tests/crooked.js checks this against solver.js and against nec2++. Millimetres, MHz, degrees. No DOM.
 */
(function (root) {
  "use strict";
  const YS = root.YS;
  const ETA = YS.ETA, C = YS.C, MU0 = 4e-7 * Math.PI, RAD = Math.PI / 180;
  const FAST_ZETA = 20;           // beyond this many radii the averaged kernel needs no AGM
  const Q_FAR = 4, Q_NEAR = 8, Q_END = 16;   // Gauss points per panel: far, close, touching
  const NEAR_SAME = 1.6;          // panels of one rod closer than this many panel lengths use Q_NEAR
  const NEAR_OTHER = 1.2;         // the same, for panels of different rods
  const STEP = 0.1;               // mm, step when following a rod's curve
  const BOOM_FACE = 10;           // mm from the rod's centre to where it leaves the boom (the boom is 20 mm through)

  /** Gauss-Legendre rule on [0, 1]. */
  function gauss01(n) {
    const x = new Float64Array(n), w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let t = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 1;
      for (let it = 0; it < 100; it++) {
        let p0 = 1, p1 = t;
        for (let j = 2; j <= n; j++) { const p2 = ((2 * j - 1) * t * p1 - (j - 1) * p0) / j; p0 = p1; p1 = p2; }
        dp = n * (t * p1 - p0) / (t * t - 1);
        const dt = p1 / dp;
        t -= dt;
        if (Math.abs(dt) < 1e-15) break;
      }
      x[n - 1 - i] = (t + 1) / 2;
      w[n - 1 - i] = 1 / ((1 - t * t) * dp * dp);
    }
    return { x, w };
  }

  /** The same rule crowded at both ends, for log singularities there. */
  function clustered01(n) {
    const b = gauss01(n), x = new Float64Array(n), w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = b.x[i], s2 = s * s, s1 = 1 - s;
      x[i] = s * s2 * (10 + s * (-15 + 6 * s));
      w[i] = b.w[i] * 30 * s2 * s1 * s1;
    }
    return { x, w };
  }

  const RULES = [gauss01(Q_FAR), gauss01(Q_NEAR), clustered01(Q_END)];
  const FAR = 0, NEAR = 1, END = 2;

  function agm(a, b) {
    for (let i = 0; i < 12; i++) {
      const m = 0.5 * (a + b), g = Math.sqrt(a * b);
      if (Math.abs(a - b) < 1e-13 * m) return m;
      a = m; b = g;
    }
    return a;
  }

  let gr = 0, gi = 0;         // the kernel's last value, to save allocating one per call
  function tubeKernel(az, a, k) {
    const a2 = a * a, R = Math.sqrt(az * az + 2 * a2), kR = k * R, sk = Math.sin(kR);
    if (az > FAST_ZETA * a) { gr = Math.cos(kR) / R; gi = -sk / R; return; }
    const half = Math.sin(0.5 * kR);
    gr = 1 / agm(Math.sqrt(az * az + 4 * a2), Math.max(az, 1e-300)) - 2 * half * half / R;
    gi = -sk / R;
  }

  /**
   * The same between two coaxial tubes of radii a and b, axial distance az apart: the mean of 1/R between their circles is
   * 1 / agm(sqrt(az^2 + (a + b)^2), sqrt(az^2 + (a - b)^2)), the complete elliptic integral in AGM form, which is tubeKernel's
   * when a = b; the dynamic remainder is taken at the mean squared distance, az^2 + a^2 + b^2. For a rod whose halves
   * differ in size, such as a sleeve dipole's rod above and tube below.
   */
  function tubeKernel2(az, a, b, k) {
    if (a === b) { tubeKernel(az, a, k); return; }
    const R = Math.sqrt(az * az + a * a + b * b), kR = k * R, sk = Math.sin(kR);
    if (az > FAST_ZETA * Math.max(a, b)) { gr = Math.cos(kR) / R; gi = -sk / R; return; }
    const half = Math.sin(0.5 * kR), s = a + b, t = a - b;
    gr = 1 / agm(Math.sqrt(az * az + s * s), Math.max(Math.sqrt(az * az + t * t), 1e-300)) - 2 * half * half / R;
    gi = -sk / R;
  }

  /**
   * Which way a rod points at position u along it, as angles in degrees toward +x and +y.
   * c, all optional:
   *   shift   slid along its own axis, mm
   *   top     top half longer by this and bottom half shorter, around the feed gap, mm
   *   leanX   the whole rod leaning along the boom, top tip forward
   *   leanY   the whole rod leaning across the boom, top tip to +y
   *   upper, lower   that half bent: { deg, az, from, curve }
   *     deg    how far it bends away from the rod's line
   *     az     which way the tip goes: 0 forward, away from the reflector; 180 toward the reflector; 90 to +y
   *     from   where along the half it starts, mm from the centre (default: where it leaves the boom)
   *     curve  an even curve from there, reaching deg at the tip, instead of a sharp bend
   *     radius a bend round a circle of this radius (mm, to the rod's centerline) from there, then straight: a real
   *            rod can't take a sharp corner, and a Moxon's (src/moxon.js) corners are about twice the rod's width
   */
  function aimAt(c, u, ends) {
    let ax = c.leanX || 0, ay = c.leanY || 0;
    const half = u >= 0 ? c.upper : c.lower, side = u >= 0 ? 1 : -1;
    if (half) {
      const from = half.from === undefined ? BOOM_FACE : half.from, past = Math.abs(u) - from;
      if (past > 0) {
        const deg = half.radius ? Math.min(half.deg, past / half.radius / RAD) : half.curve ? half.deg * past / ((u >= 0 ? ends[1] : -ends[0]) - from) : half.deg;
        ax += side * deg * Math.cos(half.az * RAD);
        ay += side * deg * Math.sin(half.az * RAD);
      }
    }
    return [ax, ay];
  }

  /** The way along the rod from position a to position b, following its curve. */
  function walk(c, a, b, ends, out) {
    const n = Math.max(1, Math.ceil(Math.abs(b - a) / STEP)), ds = (b - a) / n;
    for (let q = 0; q < n; q++) {
      const [ax, ay] = aimAt(c, a + (q + 0.5) * ds, ends), r = Math.hypot(ax, ay);
      const sr = r > 0 ? Math.sin(r * RAD) / r : 0;
      out[0] += sr * ax * ds; out[1] += sr * ay * ds; out[2] += Math.cos(r * RAD) * ds;
    }
    return out;
  }

  /** One rod's mesh in space. like: the same rod in another version of the antenna (variants, below), to be cut into panels as it was. */
  function buildRod(w, c, like) {
    let M = 2 * w.m, s = new Float64Array(M + 1);
    const h = w.h;
    for (let j = 0; j <= w.m; j++) { s[w.m + j] = w.z[j]; s[w.m - j] = -w.z[j]; }
    if (c.top) for (let i = 0; i <= M; i++) s[i] *= s[i] > 0 ? (h + c.top) / h : (h - c.top) / h;
    const ends = [s[0], s[M]];
    // put a node on each sharp bend, so that no panel cuts the corner
    for (const [half, dir] of [[c.upper, 1], [c.lower, -1]]) {
      if (!half || half.curve || half.radius) continue;
      const from = half.from === undefined ? BOOM_FACE : half.from;
      if (!(from > 0) || from >= (dir > 0 ? ends[1] : -ends[0])) continue;      // from the rod's very middle, where there's a node already
      let best = 1, far = Infinity;
      for (let j = 1; j < w.m; j++) { const e = Math.abs(Math.abs(s[w.m + dir * j]) - from); if (e < far) { far = e; best = j; } }
      s[w.m + dir * best] = dir * from;
    }
    // panels no longer than a sixth of a round bend's arc over it and a radius each side, so that the chords follow it
    let mid = w.m, cuts = null;
    if ((c.upper && c.upper.radius) || (c.lower && c.lower.radius)) {
      const out = [];
      cuts = new Array(M).fill(1);
      for (let i = 0; i < M; i++) {
        out.push(s[i]);
        if (like && like.cuts) { const n = cuts[i] = like.cuts[i]; for (let q = 1; q < n; q++) out.push(s[i] + (s[i + 1] - s[i]) * q / n); continue; }
        const half = 0.5 * (s[i] + s[i + 1]) >= 0 ? c.upper : c.lower;
        if (!half || !half.radius) continue;
        const from = half.from === undefined ? BOOM_FACE : half.from, arc = half.radius * half.deg * RAD;
        const lo = Math.abs(s[i]) < Math.abs(s[i + 1]) ? Math.abs(s[i]) : Math.abs(s[i + 1]), hi = Math.max(Math.abs(s[i]), Math.abs(s[i + 1]));
        if (hi < from - half.radius || lo > from + arc + half.radius) continue;
        const n = cuts[i] = Math.ceil((s[i + 1] - s[i]) / (arc / 6));
        for (let q = 1; q < n; q++) out.push(s[i] + (s[i + 1] - s[i]) * q / n);
      }
      out.push(s[M]);
      mid = out.findIndex((v) => Math.abs(v) < 1e-9);
      s = Float64Array.from(out); M = out.length - 1;
    }
    // follow the curve out from the centre
    const p = new Float64Array(3 * (M + 1));
    const set = (i, q) => { p[3 * i] = w.x + q[0]; p[3 * i + 1] = w.y + q[1]; p[3 * i + 2] = (c.shift || 0) + q[2]; };
    set(mid, [0, 0, 0]);
    for (const dir of [1, -1]) {
      const q = [0, 0, 0];
      for (let j = mid + dir; j >= 0 && j <= M; j += dir) { walk(c, s[j - dir], s[j], ends, q); set(j, q); }
    }
    const d = new Float64Array(M), tan = new Float64Array(3 * M);
    for (let j = 0; j < M; j++) {
      const dx = p[3 * j + 3] - p[3 * j], dy = p[3 * j + 4] - p[3 * j + 1], dz = p[3 * j + 5] - p[3 * j + 2];
      d[j] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      tan[3 * j] = dx / d[j]; tan[3 * j + 1] = dy / d[j]; tan[3 * j + 2] = dz / d[j];
    }
    const pts = RULES.map((rule) => {
      const Q = rule.x.length, out = new Float64Array(3 * M * Q);
      for (let j = 0; j < M; j++) {
        for (let q = 0; q < Q; q++) {
          const t = rule.x[q] * d[j], o = 3 * (j * Q + q);
          for (let a = 0; a < 3; a++) out[o + a] = p[3 * j + a] + tan[3 * j + a] * t;
        }
      }
      return out;
    });
    // each panel's radius: the rod's, or below c.stepAt (mm along the rod, 0 the feed) a different one, c.lowerA: a sleeve
    // dipole's tube, whose top face is at the gap's lower edge
    const ap = new Float64Array(M), step = c.stepAt === undefined ? 0 : c.stepAt;
    for (let j = 0; j < M; j++) ap[j] = c.lowerA && 0.5 * (s[j] + s[j + 1]) < step ? c.lowerA : w.a;
    return { a: w.a, ap, sigma: w.sigma, M, mid, s, p, d, tan, pts, cuts, off: 0, shapes: RULES.map((rule) => new Float64Array(4 * M * rule.x.length)) };
  }

  /** Panel edges along a straight piece, fine at both its ends, as solver.js grades toward a tip. */
  function gradedPiece(length, a, lam, q) {
    const size = (z) => Math.min((0.5 * a + 0.35 * Math.min(z, length - z)) / q, lam / 20 / q);
    const edges = [0];
    while (edges[edges.length - 1] < length) edges.push(edges[edges.length - 1] + size(edges[edges.length - 1]));
    const stretch = length / edges[edges.length - 1];
    return edges.map((z) => z * stretch);
  }

  /**
   * A folded dipole as one closed loop of rod: up from the feed at the middle of one leg, across the top,
   * down the other leg, across the bottom and back to the feed. The legs are fold.gap apart, along x (the boom)
   * or y (across it), and the current has no ends: its tents run right round the loop. The corners are sharp, or round
   * (fold.radius, mm on the wire's centerline: a quarter circle, as a wire bent round a former).
   * e.L is the length of the legs, centre to centre of the links. The legs are centred on the boom unless fold.at gives the
   * fed leg's place across it (along y only, as a loop Yagi's loop stands out to one side with its fed leg in the boom), and
   * a negative gap puts the other leg on the -y side.
   * Or fold.path gives the loop's corners in space, mm, in order, the first where it's fed (a biquad's diamond, fed at its
   * inner corner); the loop closes back to it, and every corner but that one is rounded by fold.radius. fold.runA, mm, is
   * the radius of the straight pieces each side of the feed: a biquad's two diamonds share one feed stub, modeled as two
   * stubs side by side, touching, each of radius a / sqrt 2, which together act as the one stub of radius a.
   */
  function buildFolded(e, fold, lam, q, like) {
    const a = e.d / 2, h = e.L / 2, dx = fold.along === "x" ? fold.gap : 0, dy = fold.along === "x" ? 0 : fold.gap;
    const x0 = e.x - dx / 2, y0 = fold.along !== "x" && fold.at !== undefined ? fold.at : -dy / 2;
    const corners = fold.path ? fold.path.concat([fold.path[0]]) : [[x0, y0, 0], [x0, y0, h], [x0 + dx, y0 + dy, h], [x0 + dx, y0 + dy, -h], [x0, y0, -h], [x0, y0, 0]];
    const shortest = Math.min(...corners.slice(1).map((C, i) => Math.hypot(C[0] - corners[i][0], C[1] - corners[i][1], C[2] - corners[i][2])));
    const r = fold.path ? Math.min(fold.radius || 0, 0.49 * shortest) : Math.min(fold.radius || 0, 0.49 * Math.abs(fold.gap), 0.49 * h);
    // the path: a straight run, then (with a radius) a quarter arc round the corner, and on
    const pieces = [];
    const sub = (A, B) => [A[0] - B[0], A[1] - B[1], A[2] - B[2]], unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n]; };
    let from = corners[0];
    for (let c = 1; c + 1 < corners.length; c++) {
      const C = corners[c], uin = unit(sub(C, corners[c - 1])), uout = unit(sub(corners[c + 1], C));
      if (r > 0) {
        const t1 = [C[0] - uin[0] * r, C[1] - uin[1] * r, C[2] - uin[2] * r], t2 = [C[0] + uout[0] * r, C[1] + uout[1] * r, C[2] + uout[2] * r];
        pieces.push({ A: from, B: t1 });
        pieces.push({ arc: true, A: t1, B: t2, centre: [t1[0] + uout[0] * r, t1[1] + uout[1] * r, t1[2] + uout[2] * r], uin, uout });
        from = t2;
      } else { pieces.push({ A: from, B: C }); from = C; }
    }
    pieces.push({ A: from, B: corners[corners.length - 1] });
    const pts = [corners[0]], s = [0], run = [], cuts = [];      // run: whether each panel is on a feed piece (the first or the last); cuts: how each straight piece is cut, as parts of its length
    for (const [ip, pc] of pieces.entries()) {
      const onRun = ip === 0 || ip === pieces.length - 1;
      const A = pc.A, B = pc.B;
      if (pc.arc) {
        // panels no longer than a sixth of the arc, so that the chords follow it (as buildRod's bends)
        const arc = r * Math.PI / 2, n = Math.max(6, Math.ceil(arc / (lam / 20 / q)));
        for (let i = 1; i <= n; i++) {
          const t = i / n * Math.PI / 2, cs = Math.cos(t), sn = Math.sin(t);
          // from the centre: -uout * r at the start, turning toward +uin * r at the end
          pts.push([0, 1, 2].map((k) => pc.centre[k] - pc.uout[k] * r * cs + pc.uin[k] * r * sn));
          const P = pts[pts.length - 1], Q = pts[pts.length - 2];
          s.push(s[s.length - 1] + Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]));
          run.push(false);
        }
        continue;
      }
      const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      if (len < 1e-9) continue;
      const edges = like && like.cuts ? like.cuts[cuts.length].map((v) => v * len) : gradedPiece(len, onRun && fold.runA ? Math.min(a, fold.runA) : a, lam, q);
      cuts.push(edges.map((v) => v / len));
      for (let i = 1; i < edges.length; i++) {
        const u = edges[i] / len;
        pts.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]);
        s.push(s[s.length - 1] + edges[i] - edges[i - 1]);
        run.push(onRun);
      }
    }
    const M = pts.length - 1, p = new Float64Array(3 * (M + 1)), d = new Float64Array(M), tan = new Float64Array(3 * M);
    pts.forEach((q2, i) => { p[3 * i] = q2[0]; p[3 * i + 1] = q2[1]; p[3 * i + 2] = q2[2]; });
    for (let j = 0; j < M; j++) {
      const ex = p[3 * j + 3] - p[3 * j], ey = p[3 * j + 4] - p[3 * j + 1], ez = p[3 * j + 5] - p[3 * j + 2];
      d[j] = Math.sqrt(ex * ex + ey * ey + ez * ez);
      tan[3 * j] = ex / d[j]; tan[3 * j + 1] = ey / d[j]; tan[3 * j + 2] = ez / d[j];
    }
    const rules = RULES.map((rule) => {
      const Q = rule.x.length, out = new Float64Array(3 * M * Q);
      for (let j = 0; j < M; j++) {
        for (let k = 0; k < Q; k++) {
          const u = rule.x[k] * d[j], o = 3 * (j * Q + k);
          for (let c = 0; c < 3; c++) out[o + c] = p[3 * j + c] + tan[3 * j + c] * u;
        }
      }
      return out;
    });
    const material = YS.MATERIALS[e.material] || YS.MATERIALS.aluminium;
    const ap = fold.runA ? Float64Array.from(run, (on) => (on ? fold.runA : a)) : undefined;
    return { a, ap, sigma: e.sigma !== undefined ? e.sigma : material.sigma, M, s: Float64Array.from(s), p, d, tan, pts: rules, cuts, off: 0, closed: true, shapes: RULES.map((rule) => new Float64Array(4 * M * rule.x.length)) };
  }

  /**
   * A collinear (src/collinear.js): one upright rod fed off its middle, its lower part a tube of another radius (a sleeve
   * dipole's), and above the feed rod sections joined end to end, each joint bridged by a shorted two-wire stub. The rod is
   * modeled whole through the joints, as it is through the feed gap, and each stub is a load in series at a node put on
   * the joint's middle: its own field and its coupling to the rod are left out, as NEC's TL card leaves them out.
   * c: { below (mm from the feed's middle down to the lower tip), lowerA (mm, the radius below the gap; the rod's if none),
   * sections (mm: the feed's middle to the first joint's middle, joint to joint, the last to the top tip), joints: [{ gap,
   * stub }] }. Panels are graded fine at every tip, gap edge and joint, as gradedPiece grades them.
   */
  function buildCollinear(e, c, gap, lam, q) {
    const a = e.d / 2, la = c.lowerA || a, marks = gap > 0 ? [-c.below, -gap / 2, gap / 2] : [-c.below, 0];
    let z = 0;
    c.sections.forEach((L, i) => {
      z += L;
      if (i + 1 < c.sections.length) { const g = (c.joints[i] && c.joints[i].gap) || 0; if (g > 0) marks.push(z - g / 2, z, z + g / 2); else marks.push(z); }
      else marks.push(z);
    });
    const s = [marks[0]];
    for (let i = 0; i + 1 < marks.length; i++) {
      const len = marks[i + 1] - marks[i];
      if (!(len > 1e-9)) continue;                      // no gap: the feed is a node
      const r = marks[i + 1] <= -gap / 2 + 1e-9 ? la : a, run = gradedPiece(len, r, lam, q);
      for (let j = 1; j < run.length; j++) s.push(marks[i] + run[j]);
    }
    const M = s.length - 1, p = new Float64Array(3 * (M + 1)), d = new Float64Array(M), tan = new Float64Array(3 * M), ap = new Float64Array(M);
    for (let i = 0; i <= M; i++) { p[3 * i] = e.x; p[3 * i + 1] = e.y || 0; p[3 * i + 2] = s[i]; }
    for (let j = 0; j < M; j++) { d[j] = s[j + 1] - s[j]; tan[3 * j + 2] = 1; ap[j] = 0.5 * (s[j] + s[j + 1]) < -gap / 2 ? la : a; }
    const pts = RULES.map((rule) => {
      const Q = rule.x.length, out = new Float64Array(3 * M * Q);
      for (let j = 0; j < M; j++) for (let k = 0; k < Q; k++) { const o = 3 * (j * Q + k); out[o] = e.x; out[o + 1] = e.y || 0; out[o + 2] = s[j] + rule.x[k] * d[j]; }
      return out;
    });
    // the node nearest each joint's middle, and the stub across it
    const loads = [];
    z = 0;
    c.sections.slice(0, -1).forEach((L, i) => {
      z += L;
      let best = 1;
      for (let j = 1; j < M; j++) if (Math.abs(s[j] - z) < Math.abs(s[best] - z)) best = j;
      const g = (c.joints[i] && c.joints[i].gap) || 0;
      if (c.joints[i] && c.joints[i].stub) loads.push({ node: best, lo: z - g / 2, hi: z + g / 2, stub: c.joints[i].stub });
    });
    let mid = 1;
    for (let j = 1; j < M; j++) if (Math.abs(s[j]) < Math.abs(s[mid])) mid = j;
    const material = YS.MATERIALS[e.material] || YS.MATERIALS.aluminium;
    return { a, ap, sigma: e.sigma !== undefined ? e.sigma : material.sigma, M, s: Float64Array.from(s), p, d, tan, pts, off: 0, mid, loads,
      shapes: RULES.map((rule) => new Float64Array(4 * M * rule.x.length)) };
  }

  /**
   * A collinear whose stubs are real wire (the owner's choice, 2026-11-18: folded down beside the rod below). Electrically it
   * is one wire: up the tube and the first rod to the joint, out and down one leg of the stub, across its short, up the other
   * leg and back in to the next rod's end, and on up. So it is one open rod along that path, as buildFolded follows a loop,
   * each panel its own radius (the tube's, the rod's or the stub wire's) and conductivity, with nodes on every corner. Where
   * two of its straight runs lie side by side (the legs, or a leg beside the rod) they see each other as filaments.
   * c: as buildCollinear's, each joint's stub { length (mm down from the joint's lower rod end to the short), spacing (the
   * legs, side by side), d, out (mm from the rod's axis to the legs' plane), material }. The joint's gap is the legs' spacing
   * here: each rod end goes straight out to its own leg.
   */
  function buildCollinearWire(e, c, gap, lam, q) {
    const a = e.d / 2, la = c.lowerA || a, mat = (m) => (YS.MATERIALS[m] || YS.MATERIALS.aluminium).sigma;
    const rodSig = e.sigma !== undefined ? e.sigma : mat(e.material);
    // corners, each with the radius and conductivity of the run that ends there
    const pts = [[0, 0, -c.below]], runs = [];
    const go = (p, r, sg) => { pts.push(p); runs.push({ r, sg }); };
    let z = 0;
    // the feed gap is on the first run: put corners at its edges so the panels grade fine there
    if (gap > 0) { go([0, 0, -gap / 2], la, rodSig); go([0, 0, gap / 2], a, rodSig); }
    c.sections.forEach((L, i) => {
      z += L;
      if (i + 1 === c.sections.length) { go([0, 0, z], a, rodSig); return; }
      const st = c.joints[i].stub, h = st.spacing / 2, X = st.out, w = st.d / 2, sg = mat(st.material || "copper");
      const lo = z - h, hi = z + h, zend = lo - st.length;
      go([0, 0, lo], a, rodSig);
      go([X, -h, lo], w, sg); go([X, -h, zend], w, sg); go([X, h, zend], w, sg); go([X, h, hi], w, sg); go([0, 0, hi], w, sg);
    });
    // panels: each run graded fine at both its ends
    const P = [pts[0]], ap = [], sp = [], s = [-c.below];
    for (let i = 0; i < runs.length; i++) {
      const A = pts[i], B = pts[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      if (!(len > 1e-9)) continue;
      const run = gradedPiece(len, runs[i].r, lam, q);
      for (let j = 1; j < run.length; j++) {
        const u = run[j] / len;
        P.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]);
        ap.push(runs[i].r); sp.push(runs[i].sg); s.push(s[s.length - 1] + run[j] - run[j - 1]);
      }
    }
    // the tube's panels are the ones below the gap
    for (let j = 0; j < ap.length; j++) if (0.5 * (s[j] + s[j + 1]) < -gap / 2 && ap[j] === la) ap[j] = la;
    const M = P.length - 1, p = new Float64Array(3 * (M + 1)), d = new Float64Array(M), tan = new Float64Array(3 * M);
    P.forEach((q2, i) => { p[3 * i] = e.x + q2[0]; p[3 * i + 1] = (e.y || 0) + q2[1]; p[3 * i + 2] = q2[2]; });
    for (let j = 0; j < M; j++) {
      const ex = p[3 * j + 3] - p[3 * j], ey = p[3 * j + 4] - p[3 * j + 1], ez = p[3 * j + 5] - p[3 * j + 2];
      d[j] = Math.sqrt(ex * ex + ey * ey + ez * ez);
      tan[3 * j] = ex / d[j]; tan[3 * j + 1] = ey / d[j]; tan[3 * j + 2] = ez / d[j];
    }
    const rules = RULES.map((rule) => {
      const Q = rule.x.length, out = new Float64Array(3 * M * Q);
      for (let j = 0; j < M; j++) for (let k = 0; k < Q; k++) { const u = rule.x[k] * d[j], o = 3 * (j * Q + k); for (let cc = 0; cc < 3; cc++) out[o + cc] = p[3 * j + cc] + tan[3 * j + cc] * u; }
      return out;
    });
    let mid = 1;
    for (let j = 1; j < M; j++) if (Math.abs(s[j]) < Math.abs(s[mid])) mid = j;
    return { a, ap: Float64Array.from(ap), sp: Float64Array.from(sp), sigma: rodSig, M, s: Float64Array.from(s), p, d, tan, pts: rules, off: 0, mid, poly: true,
      shapes: RULES.map((rule) => new Float64Array(4 * M * rule.x.length)) };
  }

  /**
   * A shorted stub of two parallel round wires in air: its impedance Z0 tanh(gamma l), as [R, X] in ohm. stub: { length,
   * spacing (centre to centre), d (each wire), material, lossless }, mm. Z0 = 120 acosh(D/d); the loss is the two wires'
   * skin resistance, crowded by their nearness (Ramo, Whinnery and Van Duzer, "Fields and Waves", sec. 5.11).
   */
  function wireStubZ(stub, f) {
    const D = stub.spacing, dd = stub.d, z0 = 120 * Math.acosh(D / dd), beta = 2 * Math.PI * f / (C * 1000), l = stub.length;
    let alpha = 0;
    if (!stub.lossless) {
      const sigma = (YS.MATERIALS[stub.material || "copper"] || YS.MATERIALS.copper).sigma, rs = Math.sqrt(Math.PI * f * 1e6 * MU0 / sigma);
      const rPerM = 2 * rs / (Math.PI * dd * 1e-3) * (D / dd) / Math.sqrt((D / dd) * (D / dd) - 1);
      alpha = rPerM / (2 * z0) * 1e-3;      // nepers per mm
    }
    // tanh(x + jy) = (sinh 2x + j sin 2y) / (cosh 2x + cos 2y)
    const x = 2 * alpha * l, y = 2 * beta * l, den = Math.cosh(x) + Math.cos(y);
    return [z0 * Math.sinh(x) / den, z0 * Math.sin(y) / den];
  }

  /**
   * The outside of the feed coax's braid, as a wire soldered to one half of the driven element at the gap's edge. Inside, a
   * coax's two currents cancel; what the antenna leaves over runs back along the braid's outside, which so becomes one more
   * rod of the antenna (its "common mode"). design.braid: { path: [[x, y, z], ...] mm, from just past the joint outward, its
   * first run starting on the rod at the gap's edge; d (mm, the braid's outside); side (-1, the lower half, or 1);
   * chokes: [{ at (mm along it from the joint, the ferrite's middle), length (mm), z: [R, X] ohm }]; body: { length, d }, mm,
   * a thicker piece on the end for the NanoVNA or the node it's plugged into; material }. The far end is open. The jacket and
   * the boom's plastic, which slow a wave on it by a few percent, are left out.
   *
   * The joint. A current must be free to turn from the rod into the braid, so the braid's first node has a tent that falls
   * along the braid's first panel and, the other way, along the rod's panel beside the joint: Kirchhoff's law at the joint
   * holds by construction (as NEC's and MININEC's overlapping junction functions do). r.joint = { rod, panel, node, sign }.
   */
  function buildBraid(b, rods, feed, gap, lam, q) {
    const R = rods[feed], side = b.side === 1 ? 1 : -1;
    let node = 1;
    for (let j = 1; j < R.M; j++) if (Math.abs(R.s[j] - side * gap / 2) < Math.abs(R.s[node] - side * gap / 2)) node = j;
    const start = [R.p[3 * node], R.p[3 * node + 1], R.p[3 * node + 2]], a = (b.d || 1.3) / 2;
    const corners = [start].concat(b.path.map((c) => c.slice())), radii = b.path.map(() => a);
    if (b.body && b.body.length > 0) {
      const A = corners[corners.length - 2], B = corners[corners.length - 1], len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      corners.push([0, 1, 2].map((i) => B[i] + (B[i] - A[i]) / len * b.body.length));
      radii.push((b.body.d || b.d || 1.3) / 2);
    }
    // nodes at each ferrite's two ends, so that its load starts and stops where it does
    const cuts = (b.chokes || []).flatMap((c) => [c.at - c.length / 2, c.at + c.length / 2]);
    const P = [corners[0]], s = [0], ap = [];
    let base = 0;
    for (let i = 0; i + 1 < corners.length; i++) {
      const A = corners[i], B = corners[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      if (!(len > 1e-6)) continue;
      const marks = [0].concat(cuts.map((c) => c - base).filter((c) => c > 0.5 && c < len - 0.5).sort((x, y) => x - y), [len]);
      for (let m = 0; m + 1 < marks.length; m++) {
        const run = gradedPiece(marks[m + 1] - marks[m], Math.min(radii[i], 2), lam, q);
        for (let j = 1; j < run.length; j++) {
          const u = (marks[m] + run[j]) / len;
          P.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]);
          s.push(base + marks[m] + run[j]);
          ap.push(radii[i]);
        }
      }
      base += len;
    }
    const M = P.length - 1, p = new Float64Array(3 * (M + 1)), d = new Float64Array(M), tan = new Float64Array(3 * M);
    P.forEach((v, i) => { p[3 * i] = v[0]; p[3 * i + 1] = v[1]; p[3 * i + 2] = v[2]; });
    for (let j = 0; j < M; j++) {
      const ex = p[3 * j + 3] - p[3 * j], ey = p[3 * j + 4] - p[3 * j + 1], ez = p[3 * j + 5] - p[3 * j + 2];
      d[j] = Math.sqrt(ex * ex + ey * ey + ez * ez);
      tan[3 * j] = ex / d[j]; tan[3 * j + 1] = ey / d[j]; tan[3 * j + 2] = ez / d[j];
    }
    const pts = RULES.map((rule) => {
      const Q = rule.x.length, out = new Float64Array(3 * M * Q);
      for (let j = 0; j < M; j++) for (let k = 0; k < Q; k++) { const u = rule.x[k] * d[j], o = 3 * (j * Q + k); for (let c = 0; c < 3; c++) out[o + c] = p[3 * j + c] + tan[3 * j + c] * u; }
      return out;
    });
    const material = YS.MATERIALS[b.material || "copper"] || YS.MATERIALS.copper;
    // the half the braid is soldered to: its panel beside the joint, away from the gap. The current comes in along it and out
    // along the braid, so on the lower half (panel node - 1, ending at the joint) the tent runs with the rod's direction
    const joint = side < 0 ? { rod: feed, panel: node - 1, end: 1, sign: 1, node } : { rod: feed, panel: node, end: 0, sign: -1, node };
    const zloads = (b.chokes || []).map((c) => ({ lo: c.at - c.length / 2, hi: c.at + c.length / 2, z: c.z }));
    return { a, ap: Float64Array.from(ap), sigma: material.sigma, M, mid: 1, s: Float64Array.from(s), p, d, tan, pts, off: 0, joint, zloads, braid: true,
      shapes: RULES.map((rule) => new Float64Array(4 * M * rule.x.length)) };
  }

  /** The unknown for a rod's node: on an open rod the tips carry none, and a loop's two ends are the same node. */
  function unknownOf(r, node) {
    if (r.closed) return r.off + (node % r.M);
    if (r.joint) return node < r.M ? r.off + node : -1;         // a braid's first node carries current: into the joint
    return node >= 1 && node < r.M ? r.off + node - 1 : -1;
  }

  /**
   * The tents a panel's end (0 its start, 1 its finish) belongs to, as [unknown, weight] pairs: its node's own, and on the
   * rod's panel beside a braid's joint, the braid's first tent too.
   */
  function tentsAt(r, panel, end) {
    if (r.extra && r.extra.panel === panel && r.extra.end === end) {
      const u = unknownOf(r, panel + end);
      return u < 0 ? [[r.extra.unknown, r.extra.sign]] : [[u, 1], [r.extra.unknown, r.extra.sign]];
    }
    const u = unknownOf(r, panel + end);
    return u < 0 ? [] : [[u, 1]];
  }

  /** The design as rods in space. design: as solver.js, with an optional e.crook on any element, or e.fold on the driven one. */
  function prepare(design, options) {
    const opt = options || { quality: "normal" };
    const wires = YS.buildWires(design, opt);
    const q = typeof opt.quality === "number" ? opt.quality : YS.QUALITY[opt.quality || "normal"], lam = C * 1000 / design.f0;
    const list = design.elements.concat(design.extra || []);
    const gap = design.gap === undefined ? 3 : design.gap, like = opt.like ? opt.like.rods : [];
    const rods = wires.map((w, i) => (list[i].colin ? (list[i].colin.joints.some((jt) => jt.stub && jt.stub.out > 0) ? buildCollinearWire : buildCollinear)(list[i], list[i].colin, i === design.feed ? gap : 0, lam, q) : list[i].fold ? buildFolded(list[i], list[i].fold, lam, q, like[i]) : buildRod(w, list[i].crook || {}, like[i])));
    if (design.braid && design.braid.path && design.braid.path.length) rods.push(buildBraid(design.braid, rods, design.feed, gap, lam, q));
    let N = 0;
    for (const r of rods) { r.off = N; N += r.closed || r.joint ? r.M : r.M - 1; }
    for (const r of rods) if (r.joint) rods[r.joint.rod].extra = { panel: r.joint.panel, end: r.joint.end, sign: r.joint.sign, unknown: r.off };
    return { design, rods, N, counts: wires.map((w) => w.m), gap: design.gap === undefined ? 3 : design.gap, z0: design.z0 || 50, feed: design.feed, feeds: design.feeds || [design.feed], phasing: design.phasing || null, leadX: wires[design.feed].leadX || 0, match: YS.matchOf(design), lastY: 0,
      re: new Float64Array(N * N), im: new Float64Array(N * N), xr: new Float64Array(N), xi: new Float64Array(N), v: new Float64Array(N) };
  }

  /** Sine tents and their slopes at each rule's points, weights included. */
  function fillShapes(sys, k) {
    for (const r of sys.rods) {
      RULES.forEach((rule, ri) => {
        const Q = rule.x.length, sh = r.shapes[ri];
        for (let j = 0; j < r.M; j++) {
          const d = r.d[j], sn = Math.sin(k * d);
          for (let q = 0; q < Q; q++) {
            const t = rule.x[q] * d, w = rule.w[q] * d, o = 4 * (j * Q + q);
            sh[o] = w * Math.sin(k * (d - t)) / sn;
            sh[o + 1] = w * Math.sin(k * t) / sn;
            sh[o + 2] = -w * k * Math.cos(k * (d - t)) / sn;
            sh[o + 3] = w * k * Math.cos(k * t) / sn;
          }
        }
      });
    }
  }

  const E = new Float64Array(8);     // the four shape pairings of one panel pair: re, im of 00, 01, 10, 11

  /** A panel with itself: the kernel depends only on the distance along it, and is singular on the diagonal. */
  function selfPanel(r, j, k) {
    E.fill(0);
    const d = r.d[j], sn = Math.sin(k * d), rule = RULES[END], Q = rule.x.length, a = r.ap ? r.ap[j] : r.a;
    for (let u = 0; u < Q; u++) {
      const t = rule.x[u] * d, wu = rule.w[u] * d;
      const f0 = wu * Math.sin(k * (d - t)) / sn, f1 = wu * Math.sin(k * t) / sn;
      const g0 = -wu * k * Math.cos(k * (d - t)) / sn, g1 = wu * k * Math.cos(k * t) / sn;
      for (let side = 0; side < 2; side++) {
        const lo = side === 0 ? 0 : t, span = side === 0 ? t : d - t;
        for (let v = 0; v < Q; v++) {
          const tt = lo + rule.x[v] * span, wv = rule.w[v] * span;
          const f2 = wv * Math.sin(k * (d - tt)) / sn, f3 = wv * Math.sin(k * tt) / sn;
          const g2 = -wv * k * Math.cos(k * (d - tt)) / sn, g3 = wv * k * Math.cos(k * tt) / sn;
          tubeKernel(Math.abs(t - tt), a, k);
          const e00 = k * f0 * f2 - g0 * g2 / k, e01 = k * f0 * f3 - g0 * g3 / k;
          const e10 = k * f1 * f2 - g1 * g2 / k, e11 = k * f1 * f3 - g1 * g3 / k;
          E[0] += e00 * gr; E[1] += e00 * gi; E[2] += e01 * gr; E[3] += e01 * gi;
          E[4] += e10 * gr; E[5] += e10 * gi; E[6] += e11 * gr; E[7] += e11 * gi;
        }
      }
    }
  }

  /** Two different panels. */
  function panelPair(A, i, B, j, rule, k, same, apart, skin) {
    E.fill(0);
    const Q = RULES[rule].x.length, pa = A.pts[rule], pb = B.pts[rule], sa = A.shapes[rule], sb = B.shapes[rule], a = A.a;
    const c = A.tan[3 * i] * B.tan[3 * j] + A.tan[3 * i + 1] * B.tan[3 * j + 1] + A.tan[3 * i + 2] * B.tan[3 * j + 2];
    // Between two rods the kernel is its mean round both of them, not that of their axes: each a uniform tube, as solver.js has it.
    // In x = R^2, with rho the way across from one to the other, the mean of f is f + (a^2 + b^2) (f' + rho^2 f'') to second order,
    // which is all a mast needs (a^2 / rho^2 is 0.06 for 42 mm at 85). Nothing for a braid, which is measured from a rod's skin.
    const ra = skin ? 0 : A.ap ? A.ap[i] : A.a, rb = B.ap ? B.ap[j] : B.a, aa = ra * ra + rb * rb, T = ra > rb ? A : B, o3 = 3 * (ra > rb ? i : j);
    const tx = T.tan[o3], ty = T.tan[o3 + 1], tz = T.tan[o3 + 2];
    for (let u = 0; u < Q; u++) {
      const oa = 3 * (i * Q + u), ax = pa[oa], ay = pa[oa + 1], az = pa[oa + 2], fa = 4 * (i * Q + u);
      const f0 = sa[fa], f1 = sa[fa + 1], g0 = sa[fa + 2], g1 = sa[fa + 3];
      for (let v = 0; v < Q; v++) {
        const ob = 3 * (j * Q + v), dx = ax - pb[ob], dy = ay - pb[ob + 1], dz = az - pb[ob + 2], fb = 4 * (j * Q + v);
        const D = Math.sqrt(dx * dx + dy * dy + dz * dz + (skin ? skin * skin : 0));
        if (same && !apart) { if (A.ap) tubeKernel2(D, A.ap[i], A.ap[j], k); else tubeKernel(D, a, k); }
        else {
          const kR = k * D, ck = Math.cos(kR), sk = Math.sin(kR), inv = 1 / D, inv2 = inv * inv, w = 0.5 * aa * inv2;
          const s = dx * tx + dy * ty + dz * tz, across = skin || w > 0.25 ? 0 : 0.5 * w * (1 - s * s * inv2), q = 3 - kR * kR;      // rho^2 / R^2 times w / 2
          gr = inv * (ck - w * (ck + kR * sk) + across * (q * ck + 3 * kR * sk));
          gi = -inv * (sk + w * (kR * ck - sk) - across * (3 * kR * ck - q * sk));
        }
        const f2 = sb[fb], f3 = sb[fb + 1], g2 = sb[fb + 2], g3 = sb[fb + 3];
        const e00 = k * c * f0 * f2 - g0 * g2 / k, e01 = k * c * f0 * f3 - g0 * g3 / k;
        const e10 = k * c * f1 * f2 - g1 * g2 / k, e11 = k * c * f1 * f3 - g1 * g3 / k;
        E[0] += e00 * gr; E[1] += e00 * gi; E[2] += e01 * gr; E[3] += e01 * gi;
        E[4] += e10 * gr; E[5] += e10 * gi; E[6] += e11 * gr; E[7] += e11 * gi;
      }
    }
  }

  /**
   * Fills the impedance matrix at wavenumber k: every pair of panels, then the skin effect. kept: { re, im, same }, the matrix of
   * an antenna with the same mesh and which of its rods are the very same here, whose part of it is copied (variants).
   */
  function fill(sys, k, omega, kept) {
    const { rods, N, re, im } = sys, pre = ETA / (4 * Math.PI);
    re.fill(0); im.fill(0);
    fillShapes(sys, k);
    // Z = j pre * E: put the pairings of panels i, j into the tents they belong to
    const add = (A, i, B, j, both) => {
      if (A.extra || B.extra) {
        // a rod with a braid soldered to it: a panel's end can belong to two tents
        for (let a = 0; a < 2; a++) for (const [m, wm] of tentsAt(A, i, a)) for (let b = 0; b < 2; b++) for (const [n, wn] of tentsAt(B, j, b)) {
          const o = 2 * (2 * a + b), w = wm * wn, vr = -pre * E[o + 1] * w, vi = pre * E[o] * w;
          re[m * N + n] += vr; im[m * N + n] += vi;
          if (both) { re[n * N + m] += vr; im[n * N + m] += vi; }
        }
        return;
      }
      for (let a = 0; a < 2; a++) {
        const m = unknownOf(A, i + a);
        if (m < 0) continue;
        for (let b = 0; b < 2; b++) {
          const n = unknownOf(B, j + b);
          if (n < 0) continue;
          const o = 2 * (2 * a + b), vr = -pre * E[o + 1], vi = pre * E[o];
          re[m * N + n] += vr; im[m * N + n] += vi;
          if (both) { re[n * N + m] += vr; im[n * N + m] += vi; }
        }
      }
    };
    for (let ra = 0; ra < rods.length; ra++) {
      const A = rods[ra];
      for (let rb = ra; rb < rods.length; rb++) {
        const B = rods[rb], same = ra === rb;
        if (kept && kept.same[ra] && kept.same[rb]) {
          const a1 = ra + 1 < rods.length ? rods[ra + 1].off : N, b1 = rb + 1 < rods.length ? rods[rb + 1].off : N;
          for (let m = A.off; m < a1; m++) for (let n = B.off; n < b1; n++) {
            re[m * N + n] = kept.re[m * N + n]; im[m * N + n] = kept.im[m * N + n];
            if (!same) { re[n * N + m] = kept.re[n * N + m]; im[n * N + m] = kept.im[n * N + m]; }
          }
          continue;
        }
        for (let i = 0; i < A.M; i++) {
          const ax = 0.5 * (A.p[3 * i] + A.p[3 * i + 3]), ay = 0.5 * (A.p[3 * i + 1] + A.p[3 * i + 4]), az = 0.5 * (A.p[3 * i + 2] + A.p[3 * i + 5]);
          for (let j = same ? i : 0; j < B.M; j++) {
            if (same && i === j) { selfPanel(A, i, k); add(A, i, B, j, false); continue; }
            const dx = ax - 0.5 * (B.p[3 * j] + B.p[3 * j + 3]), dy = ay - 0.5 * (B.p[3 * j + 1] + B.p[3 * j + 4]), dz = az - 0.5 * (B.p[3 * j + 2] + B.p[3 * j + 5]);
            const big = Math.max(A.d[i], B.d[j]), gapTo = Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.5 * (A.d[i] + B.d[j]);
            const touching = same && (j === i + 1 || (A.closed && i === 0 && j === A.M - 1));
            const rule = touching ? END : gapTo < (same ? NEAR_SAME : NEAR_OTHER) * big ? NEAR : FAR;
            // the two legs of a loop (or a collinear's stub, or a leg beside the rod) run side by side: seen from there, a
            // tube's current acts as if on its axis
            let apart = false;
            if ((A.closed || A.poly) && same) {
              const c = A.tan[3 * i] * A.tan[3 * j] + A.tan[3 * i + 1] * A.tan[3 * j + 1] + A.tan[3 * i + 2] * A.tan[3 * j + 2];
              const along = dx * A.tan[3 * i] + dy * A.tan[3 * i + 1] + dz * A.tan[3 * i + 2];
              const ra = A.ap ? Math.max(A.ap[i], A.ap[j]) : A.a;
              apart = Math.abs(c) > 0.99 && Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along)) > 3 * ra;
            }
            // a braid beside the rod it's soldered to: seen from the rod's surface, not its axis, so the two may touch
            const skin = B.joint && B.joint.rod === ra ? A.a : 0;
            panelPair(A, i, B, j, skin && gapTo < 0.5 * big ? END : rule, k, same, apart, skin);
            add(A, i, B, j, true);
          }
        }
      }
      // skin effect: a surface impedance per unit length, over the tents' overlaps
      if (isFinite(A.sigma) && !(kept && kept.same[ra])) {
        const rs = Math.sqrt(omega * MU0 / (2 * A.sigma));
        for (let j = 0; j < A.M; j++) {
          const zs = (A.sp ? Math.sqrt(omega * MU0 / (2 * A.sp[j])) : rs) / (2 * Math.PI * (A.ap ? A.ap[j] : A.a) * 1e-3) * 1e-3;
          const kd = k * A.d[j], s = Math.sin(kd), c = Math.cos(kd), s2 = s * s;
          const selfOv = (kd - s * c) / (2 * k * s2), nbrOv = (s - kd * c) / (2 * k * s2);
          if (A.extra && A.extra.panel === j) {
            const ends = [tentsAt(A, j, 0), tentsAt(A, j, 1)];
            for (let a = 0; a < 2; a++) for (const [m, wm] of ends[a]) for (let b = 0; b < 2; b++) for (const [n, wn] of ends[b]) {
              const v = zs * wm * wn * (a === b ? selfOv : nbrOv);
              re[m * N + n] += v; im[m * N + n] += v;
            }
            continue;
          }
          const m = unknownOf(A, j), n = unknownOf(A, j + 1);
          if (m >= 0) { re[m * N + m] += zs * selfOv; im[m * N + m] += zs * selfOv; }
          if (n >= 0) { re[n * N + n] += zs * selfOv; im[n * N + n] += zs * selfOv; }
          if (m >= 0 && n >= 0) {
            re[m * N + n] += zs * nbrOv; im[m * N + n] += zs * nbrOv;
            re[n * N + m] += zs * nbrOv; im[n * N + m] += zs * nbrOv;
          }
        }
      }
    }
  }

  /**
   * The tents' mean over a stretch of an open rod, [unknown, weight] pairs: the share of each tent seen by a field spread
   * evenly from lo to hi, as excite spreads the feed's volt over its gap. A point (lo = hi) is the node's own tent.
   */
  function gapWeights(r, lo, hi, k, node) {
    const g = hi - lo, out = [];
    if (!(g > 0)) { out.push([unknownOf(r, node), 1]); return out; }
    for (let j = 0; j < r.M; j++) {
      const a = Math.max(r.s[j], lo), b = Math.min(r.s[j + 1], hi);
      if (b <= a) continue;
      const d = r.d[j], sn = Math.sin(k * d), t1 = a - r.s[j], t2 = b - r.s[j];
      const down = (Math.cos(k * (d - t2)) - Math.cos(k * (d - t1))) / (k * sn), up = (Math.cos(k * t1) - Math.cos(k * t2)) / (k * sn);
      if (unknownOf(r, j) >= 0) out.push([unknownOf(r, j), down / g]);
      if (unknownOf(r, j + 1) >= 0) out.push([unknownOf(r, j + 1), up / g]);
    }
    return out;
  }

  /**
   * Each collinear joint's stub, in series across its gap: Z w_m w_n, w the tents' means over the gap, so the stub sees the
   * gap's mean current and the rod the stub's voltage spread evenly across it (Harrington's lumped load, made a gap).
   */
  function addLoads(sys, f, k) {
    for (const r of sys.rods) {
      // a ferrite: its impedance shared evenly along the braid under it, as a surface impedance is (the tents' overlaps)
      for (const c of r.zloads || []) {
        const per = [c.z[0] / (c.hi - c.lo), c.z[1] / (c.hi - c.lo)];
        for (let j = 0; j < r.M; j++) {
          const mid = 0.5 * (r.s[j] + r.s[j + 1]);
          if (mid < c.lo || mid > c.hi) continue;
          const kd = k * r.d[j], s = Math.sin(kd), co = Math.cos(kd), s2 = s * s, self = (kd - s * co) / (2 * k * s2), nbr = (s - kd * co) / (2 * k * s2);
          const m = unknownOf(r, j), n = unknownOf(r, j + 1), put = (a, b, w) => { if (a >= 0 && b >= 0) { sys.re[a * sys.N + b] += per[0] * w; sys.im[a * sys.N + b] += per[1] * w; } };
          put(m, m, self); put(n, n, self); put(m, n, nbr); put(n, m, nbr);
        }
      }
      if (!r.loads) continue;
      for (const ld of r.loads) {
        const z = wireStubZ(ld.stub, f), w = gapWeights(r, ld.lo, ld.hi, k, ld.node);
        ld.w = w;
        for (const [m, wm] of w) for (const [n, wn] of w) { sys.re[m * sys.N + n] += z[0] * wm * wn; sys.im[m * sys.N + n] += z[1] * wm * wn; }
      }
    }
  }

  /** 1 V across the gap, spread evenly over it, as in solver.js. */
  /**
   * The feed's voltage, 1 V, spread over the panels across the gap. design.feeds may name several closed loops fed alike
   * (a biquad's two diamonds, mirror images of each other, which in the build share one gap): each gets 1 V across its own
   * gap, so the admittance summed below is their currents together, as one shared feed's would be.
   */
  function excite(sys, k) {
    sys.v.fill(0);
    for (const i of sys.feeds) exciteRod(sys, sys.rods[i], k);
  }

  function exciteRod(sys, r, k) {
    const g = sys.gap, v = sys.v;
    if (r.closed) {
      // the feed is the loop's first node: its field spreads over the panels each side
      if (!(g > 0)) { v[r.off] = 1; return; }
      const half = g / 2, total = r.s[r.M];
      for (let j = 0; j < r.M; j++) {
        const lo = Math.max(r.s[j], 0), hi = Math.min(r.s[j + 1], half), lo2 = Math.max(r.s[j], total - half), hi2 = Math.min(r.s[j + 1], total);
        for (const [a, b] of [[lo, hi], [lo2, hi2]]) {
          if (b <= a) continue;
          const d = r.d[j], sn = Math.sin(k * d), t1 = a - r.s[j], t2 = b - r.s[j];
          v[unknownOf(r, j)] += (Math.cos(k * (d - t2)) - Math.cos(k * (d - t1))) / (k * sn) / g;
          v[unknownOf(r, j + 1)] += (Math.cos(k * t1) - Math.cos(k * t2)) / (k * sn) / g;
        }
      }
      return;
    }
    if (!(g > 0)) { v[r.off + (r.mid || r.M / 2) - 1] = 1; return; }
    for (let j = 0; j < r.M; j++) {
      const a = Math.max(r.s[j], -g / 2), b = Math.min(r.s[j + 1], g / 2);
      if (b <= a) continue;
      const d = r.d[j], sn = Math.sin(k * d), t1 = a - r.s[j], t2 = b - r.s[j];
      const down = (Math.cos(k * (d - t2)) - Math.cos(k * (d - t1))) / (k * sn), up = (Math.cos(k * t1) - Math.cos(k * t2)) / (k * sn);
      if (j >= 1) v[r.off + j - 1] += down / g;
      if (j + 1 < r.M) v[r.off + j] += up / g;
    }
  }

  /** Complex LU with partial pivoting, in place. */
  function luSolve(sys) {
    const n = sys.N, a = sys.re, b = sys.im, xr = sys.xr, xi = sys.xi;
    xr.set(sys.v); xi.fill(0);
    for (let c = 0; c < n; c++) {
      let best = c, mag = -1;
      for (let r = c; r < n; r++) { const i = r * n + c, m = a[i] * a[i] + b[i] * b[i]; if (m > mag) { mag = m; best = r; } }
      if (best !== c) {
        for (let j = 0; j < n; j++) {
          const i1 = c * n + j, i2 = best * n + j;
          let t = a[i1]; a[i1] = a[i2]; a[i2] = t;
          t = b[i1]; b[i1] = b[i2]; b[i2] = t;
        }
        let t = xr[c]; xr[c] = xr[best]; xr[best] = t;
        t = xi[c]; xi[c] = xi[best]; xi[best] = t;
      }
      const ic = c * n, dr = a[ic + c], di = b[ic + c], den = dr * dr + di * di;
      for (let r = c + 1; r < n; r++) {
        const ir = r * n, ar = a[ir + c], ai = b[ir + c];
        if (ar === 0 && ai === 0) continue;
        const fr = (ar * dr + ai * di) / den, fi = (ai * dr - ar * di) / den;
        for (let j = c + 1; j < n; j++) {
          const pr = a[ic + j], pi = b[ic + j];
          a[ir + j] -= fr * pr - fi * pi;
          b[ir + j] -= fr * pi + fi * pr;
        }
        const vr = xr[c], vi = xi[c];
        xr[r] -= fr * vr - fi * vi;
        xi[r] -= fr * vi + fi * vr;
      }
    }
    for (let r = n - 1; r >= 0; r--) {
      const ir = r * n;
      let sr = xr[r], si = xi[r];
      for (let j = r + 1; j < n; j++) {
        const pr = a[ir + j], pi = b[ir + j];
        sr -= pr * xr[j] - pi * xi[j];
        si -= pr * xi[j] + pi * xr[j];
      }
      const dr = a[ir + r], di = b[ir + r], den = dr * dr + di * di;
      xr[r] = (sr * dr + si * di) / den;
      xi[r] = (si * dr - sr * di) / den;
    }
  }

  /** The radiation vector along direction (ux, uy, uz), as re, im of x, y, z. */
  function radiation(sys, k, ux, uy, uz) {
    const out = new Float64Array(6), Q = Q_FAR;
    for (const r of sys.rods) {
      const pts = r.pts[FAR], sh = r.shapes[FAR];
      for (let j = 0; j < r.M; j++) {
        const m = unknownOf(r, j), n = unknownOf(r, j + 1);
        let mr = m >= 0 ? sys.xr[m] : 0, mi = m >= 0 ? sys.xi[m] : 0, nr = n >= 0 ? sys.xr[n] : 0, ni = n >= 0 ? sys.xi[n] : 0;
        if (r.extra && r.extra.panel === j) {
          const u = r.extra.unknown, w = r.extra.sign;
          if (r.extra.end) { nr += w * sys.xr[u]; ni += w * sys.xi[u]; } else { mr += w * sys.xr[u]; mi += w * sys.xi[u]; }
        }
        let sr = 0, si = 0;
        for (let q = 0; q < Q; q++) {
          const o = 3 * (j * Q + q), f = 4 * (j * Q + q), ph = k * (ux * pts[o] + uy * pts[o + 1] + uz * pts[o + 2]);
          const cr = Math.cos(ph), ci = Math.sin(ph), ir = sh[f] * mr + sh[f + 1] * nr, ii = sh[f] * mi + sh[f + 1] * ni;
          sr += ir * cr - ii * ci;
          si += ir * ci + ii * cr;
        }
        const c = ux * r.tan[3 * j] + uy * r.tan[3 * j + 1] + uz * r.tan[3 * j + 2], tube = YS.tubeFactor(k * (r.ap ? r.ap[j] : r.a), Math.sqrt(Math.max(0, 1 - c * c)));
        for (let a = 0; a < 3; a++) { out[2 * a] += tube * sr * r.tan[3 * j + a]; out[2 * a + 1] += tube * si * r.tan[3 * j + a]; }
      }
    }
    return out;
  }

  /** dBi along a direction, from the far field across it and the input power at 1 V. */
  function gainAlong(sys, k, yr, ux, uy, uz) {
    const F = radiation(sys, k, ux, uy, uz);
    const dr = F[0] * ux + F[2] * uy + F[4] * uz, di = F[1] * ux + F[3] * uy + F[5] * uz;
    let p = 0;
    for (let a = 0; a < 3; a++) {
      const u = a === 0 ? ux : a === 1 ? uy : uz, x = F[2 * a] - dr * u, y = F[2 * a + 1] - di * u;
      p += x * x + y * y;
    }
    const gf = 4 * Math.PI * ETA / 2 * Math.pow(k / (4 * Math.PI), 2) / (0.5 * yr);
    return 10 * Math.log10(Math.max(gf * p, 1e-30));
  }

  /*
   * Two fed rods joined by a transmission line (an HB9CV: design.phasing = { to, z0, length mm, vf, loss dB/m, crossed }): the
   * coax at design.feed, the line from there to rod `to`. Each rod is solved fed alone (1 V across its gap, the other's gap
   * shorted), which gives the antenna's 2 x 2 admittance matrix as the gaps' mean currents; the line's equations then fix the
   * rear gap's voltage for 1 V at the front, and the currents are the two solutions added in that ratio. Returns the source's
   * current [re, im]: the antenna's front port's plus the line's. The line is ideal coax (TEM, its loss as a complex
   * propagation constant, no current on the braid's outside).
   */
  const cx = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
    add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    cos: (z) => [Math.cos(z[0]) * Math.cosh(z[1]), -Math.sin(z[0]) * Math.sinh(z[1])], sin: (z) => [Math.sin(z[0]) * Math.cosh(z[1]), Math.cos(z[0]) * Math.sinh(z[1])] };
  function phasedSolve(sys, k, f) {
    const P = sys.phasing, N = sys.N, re0 = sys.re.slice(), im0 = sys.im.slice();
    sys.v.fill(0); exciteRod(sys, sys.rods[sys.feed], k); const vA = sys.v.slice();
    sys.v.fill(0); exciteRod(sys, sys.rods[P.to], k); const vB = sys.v.slice();
    sys.v.set(vA); luSolve(sys); const aR = sys.xr.slice(), aI = sys.xi.slice();
    sys.re.set(re0); sys.im.set(im0); sys.v.set(vB); luSolve(sys); const bR = sys.xr.slice(), bI = sys.xi.slice();
    const dot = (v, r, i) => { let s = 0, t = 0; for (let n = 0; n < N; n++) { s += v[n] * r[n]; t += v[n] * i[n]; } return [s, t]; };
    const Y11 = dot(vA, aR, aI), Y21 = dot(vB, aR, aI), Y12 = dot(vA, bR, bI), Y22 = dot(vB, bR, bI), { VB, I } = throughLine(P, Y11, Y12, Y21, Y22, f);
    for (let n = 0; n < N; n++) { sys.xr[n] = aR[n] + VB[0] * bR[n] - VB[1] * bI[n]; sys.xi[n] = aI[n] + VB[0] * bI[n] + VB[1] * bR[n]; }
    sys.v.set(vA);
    sys.lastPhase = { VB, Y11, Y12, Y21, Y22 };
    return I;
  }
  /** The line P between two ports, from their admittances: with 1 V at the front port, the rear one's voltage and the source's current. */
  function throughLine(P, Y11, Y12, Y21, Y22, f) {
    // electrical length and loss as theta = beta l - j alpha l
    const lam = C * 1000 / f, beta = 2 * Math.PI / (lam * (P.vf || 1)), alpha = (P.loss || 0) / 8.686 / 1000;   // per mm
    const th = [beta * P.length, -alpha * P.length], c = cx.cos(th), s = cx.sin(th), z0 = P.z0, jZs = cx.mul([0, z0], s);
    // the far end's voltage V' and current out I' with the rear port on it (crossed: the port sees -V', -I'):
    // I' = -Y21 + Y22 V' (sign as crossed), 1 = c V' + j Z0 s I'
    const sg = P.crossed === false ? -1 : 1;
    const Vp = cx.div(cx.sub([1, 0], cx.mul(jZs, [-sg * Y21[0], -sg * Y21[1]])), cx.add(c, cx.mul(jZs, Y22)));
    const VB = [-sg * Vp[0], -sg * Vp[1]];
    const Ip = cx.add([-sg * Y21[0], -sg * Y21[1]], cx.mul(Y22, Vp));
    const Iline = cx.add(cx.mul(cx.div(cx.mul([0, 1], s), [z0, 0]), Vp), cx.mul(c, Ip));
    return { VB, I: cx.add(cx.add(Y11, cx.mul(Y12, VB)), Iline) };
  }

  /** The filled matrix solved for 1 V at the feed: the feed's current, [re, im], the currents left in sys. */
  function drive(sys, k, f) {
    if (sys.phasing) return phasedSolve(sys, k, f);
    let yr = 0, yi = 0;
    excite(sys, k);
    luSolve(sys);
    for (let i = 0; i < sys.N; i++) { yr += sys.v[i] * sys.xr[i]; yi += sys.v[i] * sys.xi[i]; }
    return [yr, yi];
  }

  /** One frequency. wide: also find the beam's peak and how far off the boom it points. */
  function solve(sys, f, wide) {
    const k = 2 * Math.PI / (C * 1000 / f), omega = 2 * Math.PI * f * 1e6;
    fill(sys, k, omega);
    addLoads(sys, f, k);
    const [yr, yi] = drive(sys, k, f);
    const den = yr * yr + yi * yi, z = YS.feedMatch([yr / den, -yi / den + sys.leadX * f], sys.match, f);
    sys.lastY = yr;
    const front = gainAlong(sys, k, yr, 1, 0, 0), back = gainAlong(sys, k, yr, -1, 0, 0);
    const out = { f, z, swr: YS.swrOf(z[0], z[1], sys.z0), gainDbd: front - 2.15, fb: front - back };
    if (wide) {
      let peak = -Infinity, az = 0, el = 0;
      for (let i = -14; i <= 14; i++) {
        for (let j = -14; j <= 14; j++) {
          const ta = i * RAD, te = j * RAD, ux = Math.cos(te) * Math.cos(ta), uy = Math.cos(te) * Math.sin(ta), uz = Math.sin(te);
          const g = gainAlong(sys, k, yr, ux, uy, uz);
          if (g > peak) { peak = g; az = i; el = j; }
        }
      }
      Object.assign(out, { peakDbd: peak - 2.15, az, el });
    }
    return out;
  }

  /** The matrix's LU factors, in place, with partial pivoting: the rows' order. For more than one right-hand side (luSolve does one, faster). */
  function luFactor(sys) {
    const n = sys.N, a = sys.re, b = sys.im, order = Array.from({ length: n }, (_, i) => i);
    for (let c = 0; c < n; c++) {
      let best = c, mag = -1;
      for (let r = c; r < n; r++) { const i = r * n + c, m = a[i] * a[i] + b[i] * b[i]; if (m > mag) { mag = m; best = r; } }
      if (best !== c) {
        for (let j = 0; j < n; j++) { const i1 = c * n + j, i2 = best * n + j; let t = a[i1]; a[i1] = a[i2]; a[i2] = t; t = b[i1]; b[i1] = b[i2]; b[i2] = t; }
        const t = order[c]; order[c] = order[best]; order[best] = t;
      }
      const ic = c * n, dr = a[ic + c], di = b[ic + c], den = dr * dr + di * di;
      for (let r = c + 1; r < n; r++) {
        const ir = r * n, ar = a[ir + c], ai = b[ir + c];
        if (ar === 0 && ai === 0) continue;
        const fr = (ar * dr + ai * di) / den, fi = (ai * dr - ar * di) / den;
        a[ir + c] = fr; b[ir + c] = fi;
        for (let j = c + 1; j < n; j++) { const pr = a[ic + j], pi = b[ic + j]; a[ir + j] -= fr * pr - fi * pi; b[ir + j] -= fr * pi + fi * pr; }
      }
    }
    return order;
  }
  /** The currents for the voltages v, from luFactor's factors, into sys.xr and sys.xi. */
  function luBack(sys, order, v) {
    const n = sys.N, a = sys.re, b = sys.im, xr = sys.xr, xi = sys.xi;
    for (let r = 0; r < n; r++) {
      const ir = r * n;
      let sr = v[order[r]], si = 0;
      for (let j = 0; j < r; j++) { const fr = a[ir + j], fi = b[ir + j]; sr -= fr * xr[j] - fi * xi[j]; si -= fr * xi[j] + fi * xr[j]; }
      xr[r] = sr; xi[r] = si;
    }
    for (let r = n - 1; r >= 0; r--) {
      const ir = r * n;
      let sr = xr[r], si = xi[r];
      for (let j = r + 1; j < n; j++) { const pr = a[ir + j], pi = b[ir + j]; sr -= pr * xr[j] - pi * xi[j]; si -= pr * xi[j] + pi * xr[j]; }
      const dr = a[ir + r], di = b[ir + r], den = dr * dr + di * di;
      xr[r] = (sr * dr + si * di) / den; xi[r] = (si * dr - sr * di) / den;
    }
  }

  /**
   * One antenna and many versions of it, each with a rod or two a little different, at one frequency (kindtune.js: what each size
   * does, for the experimental kinds' Build check and Tune tabs). designs: the solver's, the first the one the rest were changed
   * from, all with the same rods in the same order. Every version is cut into panels as the first was, so what differs between two
   * answers is the change and not the mesh; and what the unchanged rods do to each other, most of the work, is worked out once.
   *
   * ports: the rods taken as ports at their middles, a list of lists (rods in one list are fed alike, as a biquad's two diamonds).
   * dirs: compass directions, degrees, 0 forward. For each version: y, the ports' short-circuit admittances, [re, im] of y[i][j] for
   * j <= i in a row; and e, for each port and then each direction, the far field for 1 V there with the other ports closed, as
   * they are in a rod in one piece: [vertical re, im, level re, im].
   */
  function variants(designs, ports, f, dirs, options) {
    const o = options || {}, k = 2 * Math.PI / (C * 1000 / f), omega = 2 * Math.PI * f * 1e6;
    const base = prepare(designs[0], { quality: o.quality || "draft" }), out = [];
    let kept = null;
    designs.forEach((d, i) => {
      const sys = i ? prepare(d, { quality: o.quality || "draft", counts: base.counts, like: base }) : base;
      if (i && sys.N !== base.N) throw new Error("A changed antenna's mesh didn't match the first one's.");
      const alike = (r, q) => r.M === q.M && r.a === q.a && r.sigma === q.sigma && r.p.every((v, j) => v === q.p[j]);
      fill(sys, k, omega, i ? { re: kept.re, im: kept.im, same: sys.rods.map((r, j) => alike(r, base.rods[j])) } : null);
      if (!i) kept = { re: sys.re.slice(), im: sys.im.slice() };      // solving overwrites it
      addLoads(sys, f, k);
      const drives = ports.map((list) => { sys.v.fill(0); list.forEach((r) => exciteRod(sys, sys.rods[r], k)); return sys.v.slice(); }), order = luFactor(sys), y = [], e = [];
      drives.forEach((v, p) => {
        luBack(sys, order, v);
        for (let q = 0; q <= p; q++) { let sr = 0, si = 0; const w = drives[q]; for (let n = 0; n < sys.N; n++) { sr += w[n] * sys.xr[n]; si += w[n] * sys.xi[n]; } y.push(sr, si); }
        for (const deg of dirs) { const ux = Math.cos(deg * RAD), uy = Math.sin(deg * RAD), F = radiation(sys, k, ux, uy, 0); e.push(F[4], F[5], -uy * F[0] + ux * F[2], -uy * F[1] + ux * F[3]); }
      });
      out.push({ y, e });
    });
    return out;
  }
  /** dBi from variants' far field and feed resistance. */
  function gainOf(h, r, f) {
    const k = 2 * Math.PI / (C * 1000 / f), p = h[0] * h[0] + h[1] * h[1] + h[2] * h[2] + h[3] * h[3];
    return 10 * Math.log10(Math.max(4 * Math.PI * ETA * Math.pow(k / (4 * Math.PI), 2) * p / r, 1e-30));
  }

  /** The lowest SWR on a grid, then a finer grid round it, then a parabola through the neighbors. */
  function valley(sys, lo, hi, n) {
    const scan = (a, b, m) => {
      let best = Infinity, at = 0;
      const f = [], v = [];
      for (let i = 0; i < m; i++) {
        f.push(a + (b - a) * i / (m - 1));
        v.push(Math.log(solve(sys, f[i]).swr));
        if (v[i] < best) { best = v[i]; at = i; }
      }
      return { f, v, at, best };
    };
    const coarse = scan(lo, hi, n), step = (hi - lo) / (n - 1), mid = coarse.f[coarse.at];
    const fine = scan(mid - step, mid + step, 2 * Math.ceil(step) + 1), i = fine.at;
    let f = fine.f[i];
    if (i > 0 && i < fine.f.length - 1) {
      const a = fine.v[i - 1], b = fine.v[i], c = fine.v[i + 1], den = a - 2 * b + c;
      if (den > 0) f += 0.5 * (a - c) / den * (fine.f[1] - fine.f[0]);
    }
    return { f, swr: Math.exp(fine.best) };
  }


  /** The figures solver.js gives for a frequency: level as in its metricsAt. */
  function metrics(sys, f, level) {
    const base = solve(sys, f), k = 2 * Math.PI / (C * 1000 / f), yr = sys.lastY;
    const gDbi = base.gainDbd + 2.15;
    const r = { f, z: base.z, swr: base.swr, gainDbi: gDbi, gainDbd: base.gainDbd, fb: base.fb };
    if (!(level >= 1)) return r;
    const n = 360, angles = new Array(n), h = new Array(n), e = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = i * RAD, ca = Math.cos(a), sa = Math.sin(a);
      angles[i] = i;
      h[i] = Math.max(gainAlong(sys, k, yr, ca, sa, 0), -120);
      e[i] = Math.max(gainAlong(sys, k, yr, ca, 0, sa), -120);
    }
    r.cuts = { angles, h, e };
    YS.cutFigures(r, gDbi, angles, h, e);
    if (level >= 2) {
      // the field along the rods' direction, for the pattern over ground
      const rootGf = Math.sqrt(4 * Math.PI * ETA / 2 * Math.pow(k / (4 * Math.PI), 2) / (0.5 * yr));
      const m = 361, ev = new Array(m), hv = new Array(m);
      for (let i = 0; i < m; i++) {
        const a = (i - 180) * RAD, ca = Math.cos(a), sa = Math.sin(a);
        const fe = radiation(sys, k, ca, 0, sa), fh = radiation(sys, k, ca, sa, 0), w = Math.abs(ca);
        ev[i] = [rootGf * fe[4] * w, rootGf * fe[5] * w];
        hv[i] = [rootGf * fh[4], rootGf * fh[5]];
      }
      r.fieldCuts = { e: ev, h: hv };
      // the current up the top half of each rod, as solver.js reports it
      let peak = 0, ohmic = 0;
      r.currents = sys.rods.map((rod) => {
        const z = [], mag = [], phase = [], mid = rod.closed ? 0 : rod.mid || rod.M / 2;
        for (let node = mid; node <= rod.M; node++) {
          const u = unknownOf(rod, node), ir = u >= 0 ? sys.xr[u] : 0, ii = u >= 0 ? sys.xi[u] : 0, v = Math.hypot(ir, ii);
          z.push(rod.s[node]); mag.push(v); phase.push(Math.atan2(ii, ir) / RAD);
          if (v > peak) peak = v;
        }
        return { x: rod.p[3 * mid], z, mag, phase };
      });
      r.currents.forEach((c) => { c.mag = c.mag.map((v) => v / (peak || 1)); });
      const omega = 2 * Math.PI * f * 1e6;
      for (const rod of sys.rods) {
        if (!isFinite(rod.sigma)) continue;
        const rs0 = Math.sqrt(omega * MU0 / (2 * rod.sigma));
        for (let j = 0; j < rod.M; j++) {
          const res = (rod.sp ? Math.sqrt(omega * MU0 / (2 * rod.sp[j])) : rs0) / (2 * Math.PI * (rod.ap ? rod.ap[j] : rod.a) * 1e-3) * 1e-3;
          const kd = k * rod.d[j], s = Math.sin(kd), c = Math.cos(kd), s2 = s * s;
          const selfOv = (kd - s * c) / (2 * k * s2), nbrOv = (s - kd * c) / (2 * k * s2);
          const ua = unknownOf(rod, j), ub = unknownOf(rod, j + 1);
          const ar = ua >= 0 ? sys.xr[ua] : 0, ai = ua >= 0 ? sys.xi[ua] : 0, br = ub >= 0 ? sys.xr[ub] : 0, bi = ub >= 0 ? sys.xi[ub] : 0;
          ohmic += 0.5 * res * (selfOv * (ar * ar + ai * ai + br * br + bi * bi) + 2 * nbrOv * (ar * br + ai * bi));
        }
      }
      for (const rod of sys.rods) for (const ld of rod.loads || []) {
        let ir = 0, ii = 0;                              // the gap's mean current, as the stub sees it
        for (const [u, w] of ld.w) { ir += w * sys.xr[u]; ii += w * sys.xi[u]; }
        ohmic += 0.5 * wireStubZ(ld.stub, f)[0] * (ir * ir + ii * ii);
      }
      r.efficiency = 1 - ohmic / (0.5 * yr);
    }
    return r;
  }

  function sweep(design, freqs, options) {
    const o = options || {}, sys = prepare(design, { quality: o.quality || "normal", counts: o.counts });
    return freqs.map((f) => metrics(sys, f, o.level || 0));
  }

  /** The full pattern as a grid in dBi, for the 3D view. */
  function pattern3d(design, f, options) {
    const o = options || {}, sys = prepare(design, { quality: o.quality || "normal" });
    const k = 2 * Math.PI / (C * 1000 / f);
    solve(sys, f);
    const nth = o.nth || 61, nph = o.nph || 121, g = new Float32Array(nth * nph);
    for (let i = 0; i < nth; i++) {
      const th = Math.PI * i / (nth - 1), s = Math.sin(th), u = Math.cos(th);
      for (let j = 0; j < nph; j++) {
        const ph = 2 * Math.PI * j / (nph - 1);
        g[i * nph + j] = gainAlong(sys, k, sys.lastY, s * Math.cos(ph), s * Math.sin(ph), u);
      }
    }
    return { nth, nph, g };
  }

  YS.crooked = { variants, gainOf, throughLine, prepare, solve, valley, walk, metrics, sweep, pattern3d, wireStubZ, BOOM_FACE };
})(typeof globalThis !== "undefined" ? globalThis : this);
