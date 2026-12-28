/*
 * Yagi Studio's printed parts in 3D: one part as it lies on your printer's bed, or the whole antenna put together and put up, its
 * rods, screws, clamps, coax and mast with it (hardware.js). Shaded, its edges drawn as in CAD, its shadow on the bed. Built on gl.js; the shapes come from maker.js,
 * already smoothed. Where WebGL is off it falls back to a flat drawing, slower and plainer, that needs only a canvas.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {}), GL = YS.GL;

  const YAW = -0.95, PITCH = 0.5;                  // where a part on the bed is seen from at first
  const WHOLE = { yaw: -1.95, pitch: 0.3 };        // and the whole antenna: from the side its screws are on and a little behind, so the clamps round the pole show too
  const SOLID_V = `
    attribute vec3 aPos; attribute vec3 aNor; uniform mat4 uMvp; varying vec3 vN; varying vec3 vP;
    void main(){ vN = aNor; vP = aPos; gl_Position = uMvp * vec4(aPos, 1.); }`;
  const SOLID_F = `
    precision highp float; varying vec3 vN; varying vec3 vP;
    uniform vec3 uEye; uniform vec3 uKey; uniform vec3 uFill; uniform vec3 uCol; uniform float uGloss; uniform float uA;
    void main(){
      vec3 n = normalize(vN), v = normalize(uEye - vP);
      float f = dot(n, v); if (f < 0.) { n = -n; f = -f; }
      float sky = .5 + .5 * n.z, k = max(dot(n, uKey), 0.), l = max(dot(n, uFill), 0.);
      float s = pow(max(dot(n, normalize(uKey + v)), 0.), mix(18., 70., uGloss)) * mix(.10, .60, uGloss);
      vec3 c = uCol * (mix(.50, .70, sky) + mix(.44, .40, uGloss) * k + .20 * l) + s + mix(.06, .16, uGloss) * pow(1. - f, 3.);
      gl_FragColor = vec4(c, uA);
    }`;
  const LINE_V = "attribute vec3 aPos; uniform mat4 uMvp; uniform vec3 uDrop; void main(){ vec3 p = aPos; if (uDrop.z > 0.) { p.xy += uDrop.xy * p.z; p.z = 0.; } gl_Position = uMvp * vec4(p, 1.); }";
  const LINE_F = "precision mediump float; uniform vec4 uCol; void main(){ gl_FragColor = uCol; }";

  /* The metals, the mast, the coax's jackets and the ties, as they look; the plastic is the filament's colour, chosen under the picture. */
  const METAL = { aluminium: [0.80, 0.82, 0.85], brass: [0.84, 0.67, 0.30], copper: [0.82, 0.50, 0.35], steel: [0.74, 0.76, 0.79], perfect: [0.80, 0.82, 0.85], mast: [0.56, 0.60, 0.64], gold: [0.86, 0.71, 0.38],
    rg178: [0.50, 0.29, 0.17], rg316: [0.56, 0.35, 0.21], rg174: [0.15, 0.16, 0.18], tie: [0.13, 0.14, 0.16], solar: [0.10, 0.12, 0.17], white: [0.93, 0.94, 0.95] };
  const GLOSS = { mast: 0.45, rg178: 0.55, rg316: 0.55, rg174: 0.4, tie: 0.25, solar: 0.75, white: 0.35 };      // the rest shine
  const FILAMENTS = [["Blue gray", "#8ea3b8"], ["White", "#eceff2"], ["Black", "#3a3f45"], ["Orange", "#e8793a"], ["Blue", "#3f7fd1"], ["Green", "#4b9a63"], ["Yellow", "#e9bd3a"]];

  class PartView {
    /** o: { still(): whether to keep quiet about the bed } */
    constructor(canvas) {
      this.canvas = canvas; this.items = []; this.color = FILAMENTS[0][1]; this.dark = false;
      this.stage = new GL.Stage(canvas, { yaw: YAW, pitch: PITCH, init: (gl) => this.init(gl), render: (gl, cam) => this.render(gl, cam), restored: () => { if (this.last) this.show(this.last, true); } });
      if (!this.stage.ok) { this.flat = { yaw: 0.7, pitch: 0.55 }; this.bindFlat(); new ResizeObserver(() => this.drawFlat()).observe(canvas); }
    }
    get ok() { return this.stage.ok; }

    init(gl) {
      const S = GL.Stage;
      this.solid = S.program(gl, SOLID_V, SOLID_F, ["aPos", "aNor"], ["uMvp", "uEye", "uKey", "uFill", "uCol", "uGloss", "uA"]);
      this.line = S.program(gl, LINE_V, LINE_F, ["aPos"], ["uMvp", "uCol", "uDrop"]);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.items = []; this.grid = null;
    }

    /**
     * What to show: { key, parts: [{ pos, nor, edges }], tubes: [{ pts, d, what }], bed: { x, y, at: { x, y, angle } } }. bed: the
     * printer's, with where its part lies on it. A new key starts from the first view; the same one keeps yours.
     */
    show(scene, again) {
      const fresh = !again && (!this.last || !scene || this.last.key !== scene.key);
      this.last = scene;
      if (!this.ok) { this.drawFlat(); return; }
      const gl = this.stage.gl;
      if (this.stage.lost) return;
      this.items.forEach((q) => ["pos", "nor", "edges"].forEach((k) => { if (q[k]) gl.deleteBuffer(q[k].b); }));
      this.items = [];
      if (!scene) { this.stage.draw(); return; }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      const buffer = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { b, n: data.length / 3 }; };
      const points = [];
      const reach = (a) => {
        // the points that stick out furthest, all round and up and down, are what it's framed by
        for (let d = 0; d < 16; d++) for (const up of [-0.7, 0, 0.7]) {
          const cx = Math.cos(d * Math.PI / 8), cy = Math.sin(d * Math.PI / 8);
          let best = 0, most = -Infinity;
          for (let k = 0; k < a.length; k += 3) { const v = a[k] * cx + a[k + 1] * cy + a[k + 2] * up; if (v > most) { most = v; best = k; } }
          points.push(a[best], a[best + 1], a[best + 2]);
        } for (let k = 0; k < a.length; k += 3) for (let j = 0; j < 3; j++) { const v = a[k + j]; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; } };
      const lay = scene.bed ? this.onBed(scene.parts, scene.bed) : null;
      for (const p of scene.parts || []) {
        const d = lay ? lay(p) : p;
        if (p.what !== "tie") reach(d.pos);
        this.items.push({ pos: buffer(d.pos), nor: buffer(d.nor), edges: d.edges && d.edges.length ? buffer(d.edges) : null, what: p.what || "plastic" });
      }
      for (const t of scene.tubes || []) {
        const m = GL.tube(t.pts, t.d, 28);
        if (t.what !== "mast" && !t.loose) reach(m.pos);          // the mast and the coax run on out of the picture
        this.items.push({ pos: buffer(m.pos), nor: buffer(m.nor), edges: null, what: t.what });
      }
      const mast = (scene.tubes || []).find((t) => t.main);
      if (mast) { lo[0] = Math.min(lo[0], mast.pts[0][0] - mast.d / 2); lo[1] = Math.min(lo[1], -mast.d / 2); hi[1] = Math.max(hi[1], mast.d / 2); for (const y of [-1, 1]) for (const z of [-96, 70]) points.push(mast.pts[0][0], y * mast.d / 2, z); }
      this.grid = scene.bed ? this.bedLines(scene.bed, buffer) : null;
      if (scene.bed) lo[2] = 0;
      if (fresh) this.stage.from(scene.bed ? { yaw: YAW, pitch: PITCH } : scene.view || WHOLE);
      this.stage.frame(lo, hi, fresh, points);
      this.stage.draw();
    }

    /** Each part moved from its own corner to the bed's middle, turned as its file's note says to. */
    onBed(parts, bed) {
      const a = ((bed.at && bed.at.angle) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (const p of parts) for (let k = 0; k < p.pos.length; k += 3) { const x = c * p.pos[k] - s * p.pos[k + 1], y = s * p.pos[k] + c * p.pos[k + 1]; if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y; }
      const tx = -(lo[0] + hi[0]) / 2, ty = -(lo[1] + hi[1]) / 2;
      const go = (v, dx, dy) => { const o = new Float32Array(v.length); for (let k = 0; k < v.length; k += 3) { o[k] = c * v[k] - s * v[k + 1] + dx; o[k + 1] = s * v[k] + c * v[k + 1] + dy; o[k + 2] = v[k + 2]; } return o; };
      return (p) => ({ pos: go(p.pos, tx, ty), nor: go(p.nor, 0, 0), edges: p.edges && go(p.edges, tx, ty) });
    }
    /** The bed: a line each 10 mm, a stronger one each 50, and its edge. */
    bedLines({ x, y }, buffer) {
      const fine = [], bold = [], X = x / 2, Y = y / 2;
      for (let v = 10; v < x; v += 10) (v % 50 ? fine : bold).push(v - X, -Y, 0, v - X, Y, 0);
      for (let v = 10; v < y; v += 10) (v % 50 ? fine : bold).push(-X, v - Y, 0, X, v - Y, 0);
      const edge = [-X, -Y, 0, X, -Y, 0, X, -Y, 0, X, Y, 0, X, Y, 0, -X, Y, 0, -X, Y, 0, -X, -Y, 0];
      return { fine: buffer(new Float32Array(fine)), bold: buffer(new Float32Array(bold)), edge: buffer(new Float32Array(edge)), floor: buffer(new Float32Array([-X, -Y, 0, X, -Y, 0, X, Y, 0, -X, -Y, 0, X, Y, 0, -X, Y, 0])) };
    }

    theme({ surface, ink, accent }) {
      const c = GL.rgb(surface);
      this.dark = c[0] + c[1] + c[2] < 1.5; this.ink = GL.rgb(ink); this.accent = GL.rgb(accent);
      if (this.ok) this.stage.draw(); else this.drawFlat();
    }
    setColor(hex) { this.color = hex; if (this.ok) this.stage.draw(); else this.drawFlat(); }

    render(gl, cam) {
      const bind = (loc, b) => { gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); return b.n; };
      const plastic = GL.rgb(this.color), S = this.solid, L = this.line;
      const key = GL.unit([0, 1, 2].map((k) => cam.back[k] * 0.45 + cam.up[k] * 0.8 - cam.right[k] * 0.55)), fill = GL.unit([0, 1, 2].map((k) => cam.back[k] * 0.4 + cam.right[k] * 0.9));
      const lines = (b, c, a) => { gl.uniform4f(L.uCol, c[0], c[1], c[2], a); gl.drawArrays(gl.LINES, 0, bind(L.aPos, b)); };
      gl.disable(gl.CULL_FACE);
      if (this.grid) {
        gl.useProgram(L.p); gl.uniformMatrix4fv(L.uMvp, false, cam.mvp); gl.uniform3f(L.uDrop, 0, 0, 0);
        gl.enable(gl.BLEND); gl.depthMask(false);
        const base = this.dark ? [0.45, 0.58, 0.72] : [0.35, 0.46, 0.57];
        gl.uniform4f(L.uCol, ...base, this.dark ? 0.08 : 0.07); gl.drawArrays(gl.TRIANGLES, 0, bind(L.aPos, this.grid.floor));
        lines(this.grid.fine, base, 0.16); lines(this.grid.bold, base, 0.34); lines(this.grid.edge, base, 0.8);
        // the shadow: every part's triangles dropped onto the bed along the light, each spot darkened once
        if (cam.eye[2] > 0) {
          gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
          gl.uniform3f(L.uDrop, 0.42, 0.5, 1); gl.uniform4f(L.uCol, 0, 0.02, 0.05, this.dark ? 0.45 : 0.18);
          this.items.forEach((q) => gl.drawArrays(gl.TRIANGLES, 0, bind(L.aPos, q.pos)));
          gl.disable(gl.STENCIL_TEST);
        }
      }
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(S.p); gl.uniformMatrix4fv(S.uMvp, false, cam.mvp); gl.uniform3fv(S.uEye, cam.eye); gl.uniform3fv(S.uKey, key); gl.uniform3fv(S.uFill, fill); gl.uniform1f(S.uA, 1);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
      for (const q of this.items) {
        const metal = METAL[q.what];
        gl.uniform3fv(S.uCol, metal || plastic); gl.uniform1f(S.uGloss, metal ? (q.what in GLOSS ? GLOSS[q.what] : 1) : 0.12);
        bind(S.aNor, q.nor);
        gl.drawArrays(gl.TRIANGLES, 0, bind(S.aPos, q.pos));
      }
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.disableVertexAttribArray(S.aNor);
      // the edges, darker than the plastic they're on, or lighter where it's black
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.useProgram(L.p); gl.uniformMatrix4fv(L.uMvp, false, cam.mvp); gl.uniform3f(L.uDrop, 0, 0, 0);
      const black = plastic[0] + plastic[1] + plastic[2] < 1, edge = black ? [0.78, 0.83, 0.88] : plastic.map((v) => v * 0.3);
      for (const q of this.items) if (q.edges) { const own = METAL[q.what]; lines(q.edges, own ? own.map((v) => v * 0.35) : edge, own ? 0.4 : black ? 0.38 : 0.42); }
      gl.depthMask(true);
    }

    /* ---------- without WebGL: painted back to front, enough to see what it is ---------- */
    bindFlat() {
      const c = this.canvas;
      let from = null;
      c.style.touchAction = "none";
      c.addEventListener("pointerdown", (e) => { from = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); });
      c.addEventListener("pointermove", (e) => { if (!from) return; this.flat.yaw += (e.clientX - from[0]) * 0.01; this.flat.pitch = Math.max(-1.5, Math.min(1.5, this.flat.pitch + (e.clientY - from[1]) * 0.01)); from = [e.clientX, e.clientY]; this.drawFlat(); });
      c.addEventListener("pointerup", () => { from = null; });
    }
    drawFlat() {
      const c = this.canvas, r = c.getBoundingClientRect(), dpr = root.devicePixelRatio || 1, W = Math.max(40, r.width), H = Math.max(40, r.height), g = c.getContext("2d");
      if (!g) return;
      c.width = W * dpr; c.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const scene = this.last;
      if (!scene) return;
      const bits = (scene.parts || []).map((p) => [p.pos, METAL[p.what] || GL.rgb(this.color)]).concat((scene.tubes || []).map((t) => [GL.tube(t.pts, t.d, 10).pos, METAL[t.what] || METAL.steel]));
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const [a] of bits) for (let k = 0; k < a.length; k += 3) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], a[k + j]); hi[j] = Math.max(hi[j], a[k + j]); }
      const mid = lo.map((v, k) => (v + hi[k]) / 2), k = 0.94 * Math.min(W, H) / (Math.hypot(...hi.map((v, j) => v - lo[j])) || 1), { yaw, pitch } = this.flat, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), out = [];
      const see = (a, q) => { const x = a[q] - mid[0], y = a[q + 1] - mid[1], z = a[q + 2] - mid[2], u = x * cy - y * sy, v = x * sy + y * cy; return [u, v * sp + z * cp, -v * cp + z * sp]; };
      for (const [a, col] of bits) for (let q = 0; q < a.length; q += 9) {
        const t = [see(a, q), see(a, q + 3), see(a, q + 6)], n = GL.cross(t[1].map((v, j) => v - t[0][j]), t[2].map((v, j) => v - t[0][j])), l = Math.hypot(...n) || 1;
        if (n[2] <= 0) continue;
        out.push({ t, z: t[0][2] + t[1][2] + t[2][2], m: 0.45 + 0.6 * Math.max(0, (n[0] * -0.35 + n[1] * 0.55 + n[2] * 0.76) / l), col });
      }
      out.sort((p, q) => p.z - q.z).forEach(({ t, m, col }) => {
        g.fillStyle = `rgb(${col.map((v) => Math.round(255 * Math.min(1, v * m))).join(",")})`;
        g.beginPath(); t.forEach((p, i) => (i ? g.lineTo : g.moveTo).call(g, W / 2 + p[0] * k, H / 2 - p[1] * k)); g.closePath(); g.fill();
      });
    }
    draw() { if (this.ok) this.stage.draw(); else this.drawFlat(); }
  }
  PartView.FILAMENTS = FILAMENTS;
  YS.PartView = PartView;
})(typeof globalThis !== "undefined" ? globalThis : this);
