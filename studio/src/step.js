/*
 * STEP files of the printed parts, for people who want to edit them (the owner, 2026-11-30).
 *
 * The parts are made by parts.js through a small kit of solids (box, cylinder, prism, hull, cut, fuse...), normally over
 * Manifold, which works in triangles. This file gives the same kit over OpenCascade (the replicad build of opencascade.js,
 * LGPL-2.1, loaded on demand from jsDelivr, or from inside the Android app, and checked against its SHA-256 before it runs), so the same part code makes true
 * surfaces: flat faces, round holes as cylinders, revolved shapes as cones and tori, which a CAD program such as Fusion can
 * edit. Two kinds of shape can't be made that way, and come out as flat facets instead:
 *   - a big convex hull with curved sides (the fillets rolled with a ball, the rounded edges of a block): its hull is taken
 *     in Manifold and kept there while it meets other such shapes, and only the finished piece is turned into one faceted
 *     solid when it joins a true one (each node keeps a lazy Manifold twin, so this costs one conversion, not hundreds);
 *   - shapes stored as triangles in the first place (the owner's mast clamp, the painter pole's thread).
 * Small hulls with few faces (a joint's fork, a tunnel's segment) are made as flat-faced solids directly.
 *
 * OpenCascade's booleans can quietly lose part of a shape, and still call the result valid: a mast clamp for a taller tail came out
 * with a seventh of its plastic, the wire Moxon's frame without its plate (found 2026-12-27). So every boolean's volume is checked
 * against its Manifold twin's, done again another way if it's off, and made from the twin, as flat facets, if none comes out right.
 *
 * Not offered as STEP: the node pod and the sleeve dipole, whose parts (threads, lace, the bee) are made by their own kit.
 * STEP files are full size: the printer's shrinkage scaling is left to the slicer.
 */
(function (root) {
  "use strict";
  const YS = (root.YS = root.YS || {});

  const OCC = {
    version: "1.2.1",
    base: "https://cdn.jsdelivr.net/npm/replicad-opencascadejs@1.2.1/dist/",
    js: ["replicad_single.js", "sha256-465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d"],
    wasm: ["replicad_single.wasm", "sha256-a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9"],
    bytes: 22942327,     // the binary's size once unpacked, for the progress bar
    mb: 6,                 // about what it downloads, compressed (brotli), in MB
  };
  const HULL_FLAT = 160;   // a hull of at most this many triangles is made as a flat-faced solid; bigger ones stay meshes until needed
  const SEW_TOL = 1e-4;    // mm: how near two facets' edges must be to sew them together
  const HEAVY = 4000;      // a stored mesh of more triangles than this (the owner's clamp) keeps every part made with it in Manifold, sewn once
                           // at the end: OpenCascade's booleans on its thousands of facets left the clamp not quite closed
  const FUZZ = [1e-5, 0, 1e-4, 1e-3];      // mm: how near counts as touching in a boolean, tried in turn until one comes out right
  const NEAR = [2e-4, 0.02];               // how far a result's volume may be from its twin's besides its parts' own differences: a share of it, and mm3
  const SMOOTH = [0, 0.002, 0.005, 0.01];  // mm: how much a mesh's slivers are smoothed away, tried in turn, before its triangles make a solid OpenCascade calls valid
  const CRUMB = 2;                         // mm3: loose bits under this, which a cut can leave, are dropped, as parts.js drops them from the meshes

  /* ---------- loading the module ---------- */

  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  async function fetchChecked(name, sum, onBytes) {
    // the Android app carries the same files in its assets (build.py), having no internet permission
    const res = await fetch((root.ysNative ? "occ/" : OCC.base) + name, { cache: "force-cache" });
    if (!res.ok) throw new Error(`Couldn't download ${name} (${res.status}).`);
    let buf;
    if (res.body && onBytes) {
      const reader = res.body.getReader(), chunks = [];
      let n = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(n); }
      buf = new Uint8Array(n);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.length; }
    } else buf = new Uint8Array(await res.arrayBuffer());
    const got = "sha256-" + hex(await crypto.subtle.digest("SHA-256", buf));
    if (got !== sum) throw new Error(`${name} isn't the file Yagi Studio expects, so it wasn't run.`);
    return buf;
  }

  let loading = null;
  /**
   * Downloads and checks OpenCascade, once, and resolves to start(), which makes a fresh instance of it from those bytes. Each
   * set of STEP files gets its own, dropped afterwards: the shapes made aren't freed one by one, and a run leaves about 450 MB
   * behind, so a page that reused one instance would run out after a few. onProgress(fraction) as the binary arrives. In Node,
   * tests pass init, which makes an instance.
   */
  function loadOCC(onProgress, init) {
    if (loading) return loading;
    loading = (async () => {
      if (init) return init;
      const js = await fetchChecked(OCC.js[0], OCC.js[1]);
      const wasm = await fetchChecked(OCC.wasm[0], OCC.wasm[1], (n) => onProgress && onProgress(Math.min(0.99, n / OCC.bytes)));
      const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
      let mod;
      try { mod = await import(url); } finally { URL.revokeObjectURL(url); }
      // this build ignores wasmBinary and would fetch its binary from beside the page: it's handed the checked bytes instead
      return () => mod.default({ instantiateWasm: (imports, done) => { WebAssembly.instantiate(wasm, imports).then((r) => done(r.instance)); return {}; } });
    })();
    loading.catch(() => { loading = null; });
    return loading;
  }

  /* ---------- the kit ---------- */

  /**
   * parts.js's kit over OpenCascade, with Manifold (mf, the loaded module) alongside for hulls and as each shape's twin.
   * A node: { kind: "exact" | "mesh", s(): its OpenCascade shape, m(): its Manifold, heavy: made with a big stored mesh }.
   */
  function kit(oc, mf) {
    if (mf.setup) mf.setup();
    const { Manifold, CrossSection } = mf;
    const SEG = 48;
    const lazy = (f) => { let v; let done = false; return () => { if (!done) { v = f(); done = true; } return v; }; };
    // off: how far the true shape's volume is from its twin's, whose round faces have 48 flats
    const node = (kind, s, m, heavy) => {
      const nd = { kind, heavy: !!heavy, s: lazy(s), m: lazy(m), boundingBox() { return bbox(this); }, volume() { return volume(this); }, genus() { return 0; }, status() { return "NoError"; } };
      nd.off = lazy(() => { if (kind === "mesh") return 0; try { return Math.abs(volOf(nd.s()) - nd.m().volume()); } catch (e) { return 0; } });
      return nd;
    };
    const volOf = (s) => { const pr = new oc.GProp_GProps(); oc.BRepGProp.VolumeProperties(s, pr, false, false, false); return pr.Mass(); };
    const valid = (s) => new oc.BRepCheck_Analyzer(s, true, false).IsValid();
    const P = (x, y, z) => new oc.gp_Pnt(x, y, z);
    const range = () => new oc.Message_ProgressRange();

    // a closed polygon (x, y) at height z as a wire, dropping repeated points
    const wireOf = (pts, z) => {
      const q = pts.filter((p, i) => { const r = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - r[0], p[1] - r[1]) > 1e-6; });
      const w = new oc.BRepBuilderAPI_MakeWire();
      q.forEach((p, i) => { const r = q[(i + 1) % q.length]; w.Add(new oc.BRepBuilderAPI_MakeEdge(P(p[0], p[1], z), P(r[0], r[1], z)).Edge()); });
      return w.Wire();
    };
    const area = (pts) => { let a = 0; pts.forEach((p, i) => { const r = pts[(i + 1) % pts.length]; a += p[0] * r[1] - r[0] * p[1]; }); return a / 2; };
    const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    // loops (even-odd) as faces at z: each outer loop with the holes directly inside it
    const facesOf = (loops, z) => {
      const depth = loops.map((l, i) => loops.filter((o, j) => j !== i && inside(l[0], o)).length);
      return loops.map((l, i) => [l, i]).filter(([, i]) => depth[i] % 2 === 0).map(([outer, i]) => {
        const f = new oc.BRepBuilderAPI_MakeFace(wireOf(area(outer) > 0 ? outer : outer.slice().reverse(), z), true);
        loops.forEach((h, j) => { if (depth[j] === depth[i] + 1 && inside(h[0], outer)) f.Add(wireOf(area(h) < 0 ? h : h.slice().reverse(), z)); });
        return f.Face();
      });
    };
    const prismOf = (face, h) => new oc.BRepPrimAPI_MakePrism(face, new oc.gp_Vec(0, 0, h), false, true).Shape();
    const list = (a) => { const l = new oc.NCollection_List_TopoDS_Shape(); a.forEach((s) => l.Append(s)); return l; };
    const boolOp = (Op, a, tools, fuzz) => {
      const op = new Op();
      op.SetArguments(list([a])); op.SetTools(list(tools));
      op.SetFuzzyValue(fuzz === undefined ? FUZZ[0] : fuzz);
      op.Build(range());
      if (!op.IsDone()) throw new Error("OpenCascade couldn't combine two shapes here.");
      return op.Shape();
    };
    /* A boolean whose volume is its twin's, or its twin as facets. from: the nodes it's made of, whose own differences are allowed for. */
    const sound = (Op, a, tools, m, from) => {
      let want;
      try { want = m().volume(); } catch (e) { return boolOp(Op, a, tools); }      // a piece of something: it has no twin
      const slack = from.reduce((t, n) => t + n.off(), 0) + NEAR[0] * want + NEAR[1];
      const ways = FUZZ.map((z) => () => boolOp(Op, a, tools, z));
      if (tools.length > 1) ways.splice(1, 0, () => tools.reduce((s, t) => boolOp(Op, s, [t]), a));      // one at a time
      for (const way of ways) {
        try { const s = way(); if (Math.abs(volOf(s) - want) <= slack) return s; } catch (e) { /* the next way */ }
      }
      return solidOfMesh(m());
    };
    const unify = (s) => { const u = new oc.ShapeUpgrade_UnifySameDomain(s, true, true, false); u.Build(); return u.Shape(); };
    /* Triangles as a solid, its flat neighbors merged. strict, for a finished part: the first smoothing that gives one OpenCascade
       calls valid (a slow question of a clamp's 9,000 faces, so not asked of the bits on the way, whose booleans are checked anyway). A
       mesh node's own solid is only asked for when it's a finished part, or one turned and moved into place, so it's strict there. */
    const solidOfMesh = (man, dbg, strict) => {
      if (dbg) return sewn(man, dbg);
      const good = (s) => !strict || valid(s);
      const want = man.volume();
      let best = null;
      for (const tol of SMOOTH) {
        let whole;
        try { whole = sewn(tol ? man.simplify(tol) : man, null, true); } catch (e) { continue; }
        const near = (s) => Math.abs(volOf(s) - want) <= 1e-3 * Math.abs(want) + NEAR[1];
        try { const u = unify(whole); if (near(u) && good(u)) return u; if (!best && near(u)) best = u; } catch (e) { /* as it was, then */ }
        if (near(whole) && good(whole)) return whole;
        if (!best) best = whole;
      }
      if (!best) throw new Error("OpenCascade couldn't make a solid of a shape here.");
      return best;
    };
    // a face each, sewn, made solid, its flat neighbors merged unless plain
    const sewn = (man, dbg, plain) => {
      const g = man.getMesh(), v = g.vertProperties, t = g.triVerts, n = g.numProp;
      const pt = (i) => P(v[i * n], v[i * n + 1], v[i * n + 2]);
      const sew = new oc.BRepBuilderAPI_Sewing(SEW_TOL, true, true, true, false);
      for (let k = 0; k < t.length; k += 3) {
        const w = new oc.BRepBuilderAPI_MakeWire();
        for (let j = 0; j < 3; j++) { const e = new oc.BRepBuilderAPI_MakeEdge(pt(t[k + j]), pt(t[k + (j + 1) % 3])); if (e.IsDone()) w.Add(e.Edge()); }
        if (!w.IsDone()) continue;
        const f = new oc.BRepBuilderAPI_MakeFace(w.Wire(), true);
        if (f.IsDone()) sew.Add(f.Face());
      }
      sew.Perform(range());
      if (dbg) Object.assign(dbg, { free: sew.NbFreeEdges(), multiple: sew.NbMultipleEdges(), degenerate: sew.NbDegeneratedShapes() });
      const sh = sew.SewedShape(), T = oc.TopAbs_ShapeEnum;
      let solid;
      if (sh.ShapeType() === T.TopAbs_SHELL) solid = new oc.BRepBuilderAPI_MakeSolid(oc.TopoDS.Shell(sh)).Solid();
      else {
        const ms = new oc.BRepBuilderAPI_MakeSolid(), ex = new oc.TopExp_Explorer(sh, T.TopAbs_SHELL, T.TopAbs_SHAPE);
        for (; ex.More(); ex.Next()) ms.Add(oc.TopoDS.Shell(ex.Current()));
        solid = ms.Solid();
      }
      // a solid's shell may come out facing in: then its volume is negative, and it's turned the right way out
      const pr = new oc.GProp_GProps(); oc.BRepGProp.VolumeProperties(solid, pr, false, false, false);
      if (pr.Mass() < 0) solid.Reverse();
      if (dbg) dbg.before = new oc.BRepCheck_Analyzer(solid, true, false).IsValid();
      if (plain) return solid;
      const u = unify(solid);
      if (dbg) dbg.after = new oc.BRepCheck_Analyzer(u, true, false).IsValid();
      return u;
    };

    const trsfOf = (fn) => { const t = new oc.gp_Trsf(); fn(t); return t; };
    const moved = (s, t) => new oc.BRepBuilderAPI_Transform(s, t, true, false).Shape();
    const rot = (r) => {       // Manifold's Euler order: about x, then y, then z
      const t = new oc.gp_Trsf(), O = P(0, 0, 0);
      [[2, [0, 0, 1]], [1, [0, 1, 0]], [0, [1, 0, 0]]].forEach(([i, d]) => {
        if (!r[i]) return;
        t.Multiply(trsfOf((q) => q.SetRotation(new oc.gp_Ax1(O, new oc.gp_Dir(d[0], d[1], d[2])), r[i] * Math.PI / 180)));
      });
      return t;
    };

    function bbox(nd) {
      if (nd.kind === "mesh") return nd.m().boundingBox();
      const b = new oc.Bnd_Box(); oc.BRepBndLib.AddOptimal(nd.s(), b, false, false);     // tight, not from the surfaces' control points
      const lo = b.CornerMin(), hi = b.CornerMax();
      return { min: [lo.X(), lo.Y(), lo.Z()], max: [hi.X(), hi.Y(), hi.Z()] };
    }
    function volume(nd) {
      return nd.kind === "mesh" ? nd.m().volume() : volOf(nd.s());
    }
    // the solids in a shape
    const solids = (s) => { const T = oc.TopAbs_ShapeEnum, ex = new oc.TopExp_Explorer(s, T.TopAbs_SOLID, T.TopAbs_SHAPE), out = []; for (; ex.More(); ex.Next()) out.push(ex.Current()); return out; };
    /* A finished part, for its file: its crumbs dropped, and made from its twin if what's left isn't one valid solid of the twin's volume. */
    const finished = (nd) => {
      if (nd.done) return nd.done;
      const whole = (s) => { const all = solids(s), big = all.filter((q) => Math.abs(volOf(q)) > CRUMB); return big.length === 1 && all.length > 1 ? big[0] : s; };
      const s = whole(nd.s());
      let man = null;
      try { man = nd.m(); } catch (e) { /* no twin to check it against */ }
      const fine = (q) => valid(q) && solids(q).length === 1;
      if (man && nd.kind !== "mesh" && !(fine(s) && Math.abs(volOf(s) - man.volume()) <= nd.off() + 1)) {
        try { const f = whole(solidOfMesh(man, null, true)); if (fine(f) || !fine(s)) return (nd.done = f); } catch (e) { /* the true one, as it is */ }
      }
      return (nd.done = s);
    };

    const K = {
      box: (x0, x1, y0, y1, z0, z1) => node("exact",
        () => new oc.BRepPrimAPI_MakeBox(P(x0, y0, z0), P(x1, y1, z1)).Shape(),
        () => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])),
      cyl: (x, y, z0, d, h) => node("exact",
        () => new oc.BRepPrimAPI_MakeCylinder(new oc.gp_Ax2(P(x, y, z0), new oc.gp_Dir(0, 0, 1)), d / 2, h).Shape(),
        () => Manifold.cylinder(h, d / 2, d / 2, SEG).translate([x, y, z0])),
      // a cone along z from the origin, r0 at the bottom and r1 at height h, as a revolved outline
      cone: (r0, r1, h) => K.revolve([[0, 0], [r0, 0], [r1, h], [0, h]]),
      prism: (pts, z0, z1) => K.region([pts], z0, z1),
      region: (loops, z0, z1) => node("exact",
        () => {
          const fs = facesOf(loops, z0).map((f) => prismOf(f, z1 - z0));
          return fs.length === 1 ? fs[0] : sound(oc.BRepAlgoAPI_Fuse, fs[0], fs.slice(1), () => new CrossSection(loops, "EvenOdd").extrude(z1 - z0), []);
        },
        () => new CrossSection(loops, "EvenOdd").extrude(z1 - z0).translate([0, 0, z0])),
      /* Sheared: x and y move by ax and ay times z. In Manifold: parts.js shears only prisms (raised writing), whose sheared
         faces are all flat, so when the mesh is made a solid its triangles merge back into those flat faces. (OpenCascade's
         intersection of overlapping sheared letters crashed.) */
      shear: (nd, ax, ay) => { const m = () => nd.m().transform([1, 0, 0, 0, 0, 1, 0, 0, ax, ay, 1, 0, 0, 0, 0, 1]); return node("mesh", () => solidOfMesh(m(), null, true), m); },
      pieces: (nd) => {
        if (nd.kind === "mesh") return nd.m().decompose().map((q) => node("mesh", () => solidOfMesh(q, null, true), () => q));
        const out = [], T = oc.TopAbs_ShapeEnum, ex = new oc.TopExp_Explorer(nd.s(), T.TopAbs_SOLID, T.TopAbs_SHAPE);
        for (; ex.More(); ex.Next()) { const s = ex.Current(); out.push(node("exact", () => s, () => { throw new Error("no mesh of a piece"); })); }
        return out;
      },
      /* A solid of revolution around z, from its outline as [radius, z]. */
      revolve: (outline) => node("exact",
        () => {
          const w = new oc.BRepBuilderAPI_MakeWire(), q = outline.filter((p, i) => { const r = outline[(i + 1) % outline.length]; return Math.hypot(p[0] - r[0], p[1] - r[1]) > 1e-6; });
          q.forEach((p, i) => { const r = q[(i + 1) % q.length]; w.Add(new oc.BRepBuilderAPI_MakeEdge(P(p[0], 0, p[1]), P(r[0], 0, r[1])).Edge()); });
          const f = new oc.BRepBuilderAPI_MakeFace(w.Wire(), true).Face();
          return new oc.BRepPrimAPI_MakeRevol(f, new oc.gp_Ax1(P(0, 0, 0), new oc.gp_Dir(0, 0, 1)), 2 * Math.PI, false).Shape();
        },
        () => { const a = area(outline); return Manifold.revolve([a > 0 ? outline : outline.slice().reverse()], SEG); }),
      hull: (pts) => {
        const m = Manifold.hull(pts);
        return node(m.numTri() <= HULL_FLAT ? "exact" : "mesh", () => solidOfMesh(m), () => m);
      },
      meet: (a, b) => (a.kind === "mesh" || b.kind === "mesh"
        ? node("mesh", () => solidOfMesh(a.m().intersect(b.m()), null, true), () => a.m().intersect(b.m()), a.heavy || b.heavy)
        : node("exact", () => sound(oc.BRepAlgoAPI_Common, a.s(), [b.s()], () => a.m().intersect(b.m()), [a, b]), () => a.m().intersect(b.m()))),
      // (the lists are copied: they're read later, when the shape's asked for, and parts.js goes on adding to some of them)
      cut: (a, all) => {
        const tools = all.slice();
        if (!tools.length) return a;
        const m = () => a.m().subtract(Manifold.union(tools.map((t) => t.m())));
        if (a.kind === "mesh") return node("mesh", () => solidOfMesh(m(), null, true), m, a.heavy);
        // the meshy tools are joined in Manifold first, so they're converted once
        const meshy = tools.filter((t) => t.kind === "mesh"), exact = tools.filter((t) => t.kind !== "mesh");
        return node("exact", () => sound(oc.BRepAlgoAPI_Cut, a.s(), [...exact.map((t) => t.s()), ...(meshy.length ? [solidOfMesh(Manifold.union(meshy.map((t) => t.m())))] : [])], m, [a, ...exact]), m);
      },
      fuse: (all) => {
        const items = all.slice();
        if (items.length === 1) return items[0];
        const m = () => Manifold.union(items.map((t) => t.m()));
        const meshy = items.filter((t) => t.kind === "mesh"), exact = items.filter((t) => t.kind !== "mesh");
        if (!exact.length || items.some((t) => t.heavy)) return node("mesh", () => solidOfMesh(m(), null, true), m, items.some((t) => t.heavy));
        return node("exact", () => {
          const bits = [...exact.map((t) => t.s()), ...(meshy.length ? [solidOfMesh(Manifold.union(meshy.map((t) => t.m())))] : [])];
          return bits.length === 1 ? bits[0] : sound(oc.BRepAlgoAPI_Fuse, bits[0], bits.slice(1), m, exact);
        }, m);
      },
      turn: (nd, r) => node(nd.kind, () => moved(nd.s(), rot(r)), () => nd.m().rotate(r), nd.heavy),
      at: (nd, t) => node(nd.kind, () => moved(nd.s(), trsfOf((q) => q.SetTranslation(new oc.gp_Vec(t[0], t[1], t[2])))), () => nd.m().translate(t), nd.heavy),
      /* A solid from base-64 Float32 positions and Uint32 triangles: triangles it is, so it's faceted. */
      fromData: (positions, triangles, bits) => {
        const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
        const m = new Manifold(new mf.Mesh({ numProp: 3, vertProperties: new Float32Array(bytes(positions)), triVerts: Uint32Array.from(bits === 16 ? new Uint16Array(bytes(triangles)) : new Uint32Array(bytes(triangles))) }));
        return node("mesh", () => solidOfMesh(m, null, true), () => m, m.numTri() > HEAVY);
      },
      free: () => {},
      /* Print orientation, resting on the bed at the origin; not scaled (STEP files are full size). */
      place: (nd, turn) => { const t = turn ? K.turn(nd, turn) : nd, b = t.boundingBox(); return K.at(t, [-b.min[0], -b.min[1], -b.min[2]]); },
      mesh: () => ({ t: [] }),
      exact: finished,
      /* What a finished shape is, for the tests: whether it's valid, how many solids, how much plastic. */
      about: (sh) => ({ valid: valid(sh), solids: solids(sh).length, volume: volOf(sh) }),
      meshSolid: (m, o) => solidOfMesh(m, o),      // for tests
    };
    // the rest, as parts.js's kit makes them from these
    Object.assign(K, {
      cylX: (x0, y, z, d, h) => K.at(K.turn(K.cyl(0, 0, 0, d, h), [0, 90, 0]), [x0, y, z]),
      cylY: (x, y0, z, d, h) => K.at(K.turn(K.cyl(0, 0, 0, d, h), [-90, 0, 0]), [x, y0, z]),
      coneY: (x, y0, z, d0, d1, h) => K.at(K.turn(K.cone(d0 / 2, d1 / 2, h), [-90, 0, 0]), [x, y0, z]),
      hex: (x, y, flats, z0, z1) => { const r = flats / Math.sqrt(3), pts = []; for (let i = 0; i < 6; i++) pts.push([x + r * Math.cos(i * Math.PI / 3), y + r * Math.sin(i * Math.PI / 3)]); return K.prism(pts, z0, z1); },
      bar: (x0, y0, x1, y1, z0, z1, w) => {
        const n = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / n, uy = (y1 - y0) / n, a = uy * w / 2, b = -ux * w / 2;
        const p0 = [x0 - ux * w / 2, y0 - uy * w / 2], p1 = [x1 + ux * w / 2, y1 + uy * w / 2];
        return K.prism([[p0[0] + a, p0[1] + b], [p1[0] + a, p1[1] + b], [p1[0] - a, p1[1] - b], [p0[0] - a, p0[1] - b]], z0, z1);
      },
      tilt: (nd, px, pz, deg) => K.at(K.turn(K.at(nd, [-px, 0, -pz]), [0, deg, 0]), [px, 0, pz]),
      acrossY: (pts, y0, y1) => K.at(K.turn(K.prism(pts, 0, y1 - y0), [90, 0, 0]), [0, y1, 0]),
      rbox: (x0, x1, y0, y1, z0, z1, edge, rim) => {
        const pts = [], levels = [[x0, 0], [x1 - rim, 0]];
        for (let i = 1; rim > 0 && i <= 6; i++) { const a = i / 6 * Math.PI / 2; levels.push([x1 - rim + rim * Math.sin(a), rim * (1 - Math.cos(a))]); }
        levels.forEach(([x, inset]) => {
          const r = Math.max(edge - inset, 0.001);
          [[y1 - edge, z1 - edge, 0], [y0 + edge, z1 - edge, 1], [y0 + edge, z0 + edge, 2], [y1 - edge, z0 + edge, 3]].forEach(([y, z, q]) => {
            for (let i = 0; i <= 8; i++) { const a = (q + i / 8) * Math.PI / 2; pts.push([x, y + r * Math.cos(a), z + r * Math.sin(a)]); }
          });
        });
        return K.hull(pts);
      },
    });
    return K;
  }

  /** A part's shape as a STEP file's text. */
  function stepOf(oc, K, nd, name) {
    const s = K.exact(nd), w = new oc.STEPControl_Writer(), file = "/part.step";
    oc.Interface_Static.SetCVal("write.step.product.name", String(name).replace(/[^\x20-\x7e]/g, ""));
    oc.Interface_Static.SetCVal("write.step.unit", "MM");
    w.Transfer(s, oc.STEPControl_StepModelType.STEPControl_AsIs, true, range0(oc));
    w.Write(file);
    const text = oc.FS.readFile(file, { encoding: "utf8" });
    oc.FS.unlink(file);
    return text;
  }
  const range0 = (oc) => new oc.Message_ProgressRange();

  Object.assign(YS, { STEP: { OCC, loadOCC, kit, stepOf, reset: () => { loading = null; } } });
})(typeof globalThis !== "undefined" ? globalThis : this);
