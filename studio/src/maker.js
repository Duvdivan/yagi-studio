/*
 * Yagi Studio part maker: every kind of antenna's printed parts through one door, so that they can be made in a worker
 * (part-worker.js) and the page never stops while they are. It also gets them ready to draw: smooth normals that keep hard
 * edges hard, and the edges themselves as lines, for partview.js. No page here: it runs in the worker, on the page where
 * workers are blocked, and in Node.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const CREASE = 35;          // degrees: two faces meeting more sharply than this keep a hard edge, drawn as a line
  const WELD = 1e4;           // corners nearer than 1/10000 mm are the same corner, where a mesh comes without its index

  /* Each kind's builder and build notes; "yagi" is a vertical dipole's too (parts.js tells them apart). */
  const KINDS = {
    yagi: () => ({ build: YS.buildParts, notes: YS.partsNotes }),
    twobeam: () => YS.TWOBEAM_PARTS, moxon: () => YS.MOXON_PARTS, corner: () => YS.CORNER_PARTS, loopyagi: () => YS.LOOP_PARTS,
    biquad: () => YS.BIQUAD_PARTS, hb9cv: () => YS.HB9CV_PARTS,
  };
  /* For the kinds whose own notes don't say it (parts.js's do). */
  const SAFETY = "\n\nBEFORE YOU START\nWear eye protection when you cut rod or wire. Solder, and print ASA, in fresh air.\n\nIF IT GOES ON A ROOF OR A MAST\nLook up first and stay well clear of power lines, including while raising it. Ground the mast and coax as your local rules require, and check any permits. Don't raise it in wind or near storms.\n";
  const partKind = (design) => (KINDS[design.kind] ? design.kind : "yagi");

  /** The same mesh with an index, whatever it came with. */
  function indexed(mesh) {
    if (mesh.v && mesh.i) return mesh;
    const seen = new Map(), v = [], i = [];
    for (const tri of mesh.t) for (const c of tri) {
      const key = Math.round(c[0] * WELD) + "," + Math.round(c[1] * WELD) + "," + Math.round(c[2] * WELD);
      let k = seen.get(key);
      if (k === undefined) { k = v.length / 3; seen.set(key, k); v.push(c[0], c[1], c[2]); }
      i.push(k);
    }
    return { v: new Float32Array(v), i: new Uint32Array(i) };
  }

  /**
   * What the viewer draws: pos and nor, three corners a triangle, and edges, two points a line. A corner's normal is the average
   * of the faces round it that lie within CREASE of its own, so a hole looks round and a box keeps its corners.
   */
  function shade(mesh) {
    const { v, i } = indexed(mesh), n = i.length / 3, cos = Math.cos(CREASE * Math.PI / 180);
    const fn = new Float32Array(3 * n), area = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const a = 3 * i[3 * k], b = 3 * i[3 * k + 1], c = 3 * i[3 * k + 2];
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
      fn[3 * k] = x / l; fn[3 * k + 1] = y / l; fn[3 * k + 2] = z / l; area[k] = l;
    }
    // the faces round each corner, in one list with an offset each
    const count = new Uint32Array(v.length / 3 + 1);
    for (let k = 0; k < i.length; k++) count[i[k] + 1]++;
    for (let k = 1; k < count.length; k++) count[k] += count[k - 1];
    const at = count.slice(), faces = new Uint32Array(i.length);
    for (let k = 0; k < i.length; k++) faces[at[i[k]]++] = (k / 3) | 0;
    const pos = new Float32Array(9 * n), nor = new Float32Array(9 * n);
    for (let k = 0; k < i.length; k++) {
      const f = (k / 3) | 0, c = i[k], fx = fn[3 * f], fy = fn[3 * f + 1], fz = fn[3 * f + 2];
      let x = 0, y = 0, z = 0;
      for (let q = count[c]; q < count[c + 1]; q++) {
        const g = faces[q], gx = fn[3 * g], gy = fn[3 * g + 1], gz = fn[3 * g + 2];
        if (fx * gx + fy * gy + fz * gz >= cos) { x += gx * area[g]; y += gy * area[g]; z += gz * area[g]; }
      }
      const l = Math.hypot(x, y, z) || 1;
      pos[3 * k] = v[3 * c]; pos[3 * k + 1] = v[3 * c + 1]; pos[3 * k + 2] = v[3 * c + 2];
      nor[3 * k] = x / l; nor[3 * k + 1] = y / l; nor[3 * k + 2] = z / l;
    }
    // each edge once, where its two faces meet sharply
    const open = new Map(), edges = [], N = v.length / 3;
    for (let f = 0; f < n; f++) for (let e = 0; e < 3; e++) {
      const a = i[3 * f + e], b = i[3 * f + (e + 1) % 3], key = a < b ? a * N + b : b * N + a, g = open.get(key);
      if (g === undefined) { open.set(key, f); continue; }
      open.delete(key);
      if (fn[3 * f] * fn[3 * g] + fn[3 * f + 1] * fn[3 * g + 1] + fn[3 * f + 2] * fn[3 * g + 2] < cos) edges.push(v[3 * a], v[3 * a + 1], v[3 * a + 2], v[3 * b], v[3 * b + 1], v[3 * b + 2]);
    }
    return { pos, nor, edges: new Float32Array(edges) };
  }

  /** The parts of a design, ready to save and to draw, and what else there is to say: { parts, notes, warnings, skipped }. */
  function makeParts(wasm, design, opts) {
    const K = KINDS[partKind(design)](), R = K.build(wasm, design, opts);
    const notes = K.notes(design, R);
    return { notes: /power line/i.test(notes) ? notes : notes.trimEnd() + SAFETY, warnings: R.warnings || [], skipped: R.skipped || [], pod: R.podSize || null,
      parts: R.parts.map((p) => ({ id: p.id, name: p.name, file: p.file, print: p.print, size: p.size, volume: p.volume, place: p.place, placing: p.placing, mesh: indexed(p.mesh), draw: shade(p.mesh) })) };
  }

  /* ---------- the whole antenna ---------- */

  /** What's drawn, moved: rows of a turn or a mirror image, then a shift. A mirror image's triangles are turned back the right way round. */
  function moved(draw, r, t = [0, 0, 0]) {
    const go = (a, sh) => { const o = new Float32Array(a.length); for (let k = 0; k < a.length; k += 3) for (let j = 0; j < 3; j++) o[k + j] = r[j][0] * a[k] + r[j][1] * a[k + 1] + r[j][2] * a[k + 2] + sh[j]; return o; };
    const out = { pos: go(draw.pos, t), nor: go(draw.nor, [0, 0, 0]), edges: go(draw.edges, t) };
    const det = r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1]) - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0]) + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]);
    if (det < 0) for (const a of [out.pos, out.nor]) for (let k = 0; k < a.length; k += 9) for (let j = 0; j < 3; j++) { const q = a[k + 3 + j]; a[k + 3 + j] = a[k + 6 + j]; a[k + 6 + j] = q; }
    return out;
  }
  const SAME = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], OVER = [[1, 0, 0], [0, -1, 0], [0, 0, -1]], ACROSS = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
  const ROLL = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];        // the boom on its side, as parts.js rolls it for rods that lie flat
  const HALF = [[-1, 0, 0], [0, -1, 0], [0, 0, 1]];        // half a turn about the upright
  const about = (deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };

  /**
   * The same parts where they sit on the finished antenna, with its rods and its mast, for the whole antenna's picture:
   * { parts: [{ id, name, draw }], tubes: [{ pts, d, what }], view: where to see it from, or null }, what's added to it among them,
   * its parts marked { what }. A part printed more than once is there as often as it's used, and
   * what only helps on the bench (a jig, a gauge) or is one choice of several (the pod's other mounts and tops) isn't. Null for a
   * sleeve dipole, whose parts are made in frames of their own.
   */
  function assemble(wasm, design, opts) {
    if (YS.dipole && YS.dipole.isDipole(design) && YS.dipole.isSleeve(design)) return null;
    const kind = partKind(design), K = KINDS[kind](), o = Object.assign({}, opts, { inPlace: true, coupon: false, scale: 1 });
    const R = K.build(wasm, design, o), flat = design.polarization === "horizontal", parts = [];
    const bench = /jig|gauge|former|coupon|^pod_(solar|ring_magnet|mount_|top_plug|pole_socket|seal_tpu|peakmesh_test)/;
    for (const p of R.parts) {
      if (bench.test(p.id)) continue;
      const draw = shade(p.mesh), put = (...ways) => ways.forEach(([r, t]) => parts.push({ id: p.id, name: p.name, draw: moved(draw, r, t) }));
      const across = (kind === "corner" || kind === "biquad") && reflector(design, R);
      if (across && p.id === "post") put([SAME], [OVER]);
      else if (across && /^rail/.test(p.id)) {
        // a top and a bottom one each side, each in its post's socket; an outer half is printed upside down
        const H = YS.CORNER_PARTS.RAIL.h, base = p.id === "rail_outer" ? moved(draw, OVER, [0, 0, H]) : draw;
        for (const s of [1, -1]) {
          const up = moved(moved(base, SAME, [0, 0, across.zr - H / 2]), about(s * across.half), [across.vx, 0, 0]);
          parts.push({ id: p.id, name: p.name, draw: up }, { id: p.id, name: p.name, draw: moved(up, OVER) });
        }
      } else if (kind === "biquad" && p.id === "spreader") put([SAME], [ACROSS]);
      else if (kind === "biquad" && p.id === "window_cap" && design.biquad.feed === "flat") {
        const M = YS.BIQUAD_PARTS.marks(design, R.plan);       // the hammerhead's window opens downward
        put([[[1, 0, 0], [0, 0, 1], [0, -1, 0]], [0, 0, -(M.arm - M.wide)]]);
      } else if (p.id === "pod_core" && R.pod && R.pod.turned) put([HALF, [2 * R.pod.x, 0, 0]]);
      else if (p.id === "pole_socket") put([OVER, YS.PARTS.poleSocketAt(R.plan, flat)]);
      else if (flat && /^boom|^window_cap/.test(p.id)) put([ROLL]);
      else put([SAME]);
    }
    const tubes = tubesOf(design, R);
    if (flat) tubes.forEach((q) => { q.pts = q.pts.map(([x, y, z]) => [x, z, -y]); });
    // what's added to them once it's up: the screws, the hose clamps, the coax and the mast (hardware.js). Only the picture's, so
    // if it can't be worked out for some size nobody has tried, the parts are shown without it
    let view = null;
    try { const more = YS.dressParts(wasm, design, R, o, kind); parts.push(...more.parts); tubes.push(...more.tubes); view = more.view; } catch (e) { if (opts && opts.strict) throw e; }
    return { parts, tubes, view };
  }
  /** Where a corner reflector's or a biquad's rails sit: how far each side turns from forward, their height and the post's place. */
  function reflector(design) {
    const C = YS.CORNER_PARTS, two = design.kind === "corner";
    return two ? { half: design.corner.angle / 2, zr: design.corner.rodLen / 2 - C.RAIL.top - C.RAIL.h / 2, vx: YS.corner.VERTEX_IN }
      : { half: 90, zr: design.biquad.H / 2 - C.RAIL.top - C.RAIL.h / 2, vx: YS.biquad.REFL_IN };
  }

  /** The rods, or the kind's own wires, in the boom's frame: x along the boom from its reflector's old place, z along the rods. */
  function tubesOf(design, R) {
    const tubes = [], rods = R.plan.rods, drv = rods.find((r) => r.driven), gap = design.gap || 3, kind = partKind(design);
    const halves = (x, y, z, L, d, metal, split) => {
      if (!split) { tubes.push({ pts: [[x, y, z - L / 2], [x, y, z + L / 2]], d, what: metal }); return; }
      tubes.push({ pts: [[x, y, gap / 2], [x, y, L / 2]], d, what: metal }, { pts: [[x, y, -gap / 2], [x, y, -L / 2]], d, what: metal });
    };
    if (kind === "yagi") {
      rods.forEach((r) => halves(r.x, 0, 0, r.L, r.d, r.material, r.split));
    } else if (kind === "twobeam") {
      // the design has arm A along +x from the driven element; the hub lies along the line between the arms
      const h = design.twobeam.angle * Math.PI / 360, c = Math.cos(h), s = Math.sin(h);
      design.elements.forEach((e) => { const y = e.y || 0; halves(drv.x + e.x * c + y * s, -e.x * s + y * c, 0, e.L, e.d, e.material || design.material, e.type === "driven"); });
    } else {
      // the kind's own wires, moved along the boom to where its driven element's hole is
      const shape = YS.kindShape && YS.kindShape(design), from = design.elements.find((e) => e.type === "driven") || design.elements[0], dx = drv ? drv.x - from.x : 0;
      if (shape) shape.wires.forEach((w) => tubes.push({ pts: w.pts.map((p) => [p[0] + dx, p[1], p[2]]), d: w.d, what: w.material || (w.driven ? from.material : design.elements[0].material) || design.material }));
      else if (kind === "moxon" && YS.moxon) {
        design.elements.forEach((e) => {
          const along = YS.moxon.pointAt(design, e), n = 60, split = e.type === "driven";
          const run = (a, b) => { const pts = []; for (let k = 0; k <= n; k++) { const p = along(a + (b - a) * k / n); pts.push([p.x + dx, e.y || 0, p.z]); } tubes.push({ pts, d: e.d, what: e.material || design.material }); };
          if (split) { run(gap / 2, e.L / 2); run(-gap / 2, -e.L / 2); } else run(-e.L / 2, e.L / 2);
        });
      }
    }
    return tubes;
  }

  Object.assign(YS, { partKind, shadeMesh: shade, movedDraw: moved, makeParts, assembleParts: assemble });
})(typeof globalThis !== "undefined" ? globalThis : this);
