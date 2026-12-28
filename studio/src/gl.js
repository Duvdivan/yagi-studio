/*
 * Yagi Studio's WebGL, with no library, so the single-file build works offline: a stage that looks after a canvas (its size, its
 * density, a lost context) and a camera to turn round what's on it. The beam's view (view3d.js) and the printed parts'
 * (partview.js) are both built on it, so they turn, zoom and slide alike.
 *
 * The world is as the antenna stands: x forward, y to the side, z up.
 *   drag, or arrow keys: turn     wheel, pinch, or + and -: zoom toward the pointer     two fingers, Shift or the right button: slide
 *   double click, or 0: back to the start
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  const FOV = 0.6;                     // radians, top to bottom: a mild perspective, so a long boom's far end isn't tiny
  const ZOOM = [0.5, 24];
  const NEAR = 0.72;
  const GLIDE = 0.92;                  // how much of its speed a turn keeps each frame after you let go
  const calm = () => !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* minimal column-major matrices */
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  /** A colour from the page's tokens, 0 to 1. */
  function rgb(s) {
    s = String(s).trim();
    if (s[0] === "#") {
      const h = s.length === 4 ? s.slice(1).split("").map((c) => c + c).join("") : s.slice(1, 7), n = parseInt(h, 16);
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }
    const m = s.match(/[\d.]+/g) || [128, 128, 128];
    return [m[0] / 255, m[1] / 255, m[2] / 255];
  }

  class Stage {
    /** o: { yaw, pitch (radians, to start from), init(gl), render(gl, cam) }. ok is false where the browser has WebGL off. */
    constructor(canvas, o) {
      this.canvas = canvas; this.o = o;
      this.yaw = o.yaw; this.pitch = o.pitch; this.zoom = 1; this.pan = [0, 0];
      this.box = [[-1, -1, -1], [1, 1, 1]]; this.points = [-1, -1, -1, 1, 1, 1];
      this.spin = [0, 0]; this.asked = 0;
      this.connect();
      if (!this.gl) return;
      this.bind();
      new ResizeObserver(() => this.draw(true)).observe(canvas);
    }
    get ok() { return !!this.gl; }

    connect() {
      let gl = null;
      try { gl = this.canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false, stencil: true }); } catch (e) { gl = null; }
      this.gl = gl;
      if (!gl) return;
      this.o.init(gl);
      // a browser keeps only so many of these at once, and takes back the oldest: what was on it is put on again when it returns
      this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
      this.canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.o.init(gl); if (this.o.restored) this.o.restored(); this.draw(); });
    }

    /** A program from its two shaders, with its places looked up by name. */
    static program(gl, vert, frag, attribs, uniforms) {
      const shader = (t, src) => {
        const s = gl.createShader(t);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("3D shader: " + gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, shader(gl.VERTEX_SHADER, vert)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(p);
      const out = { p };
      attribs.forEach((a) => { out[a] = gl.getAttribLocation(p, a); });
      uniforms.forEach((u) => { out[u] = gl.getUniformLocation(p, u); });
      return out;
    }

    /** What's to be in the picture: two corners of the box round it, and some of its points (x, y, z in a row), or the box's own; fresh: start again from the first view of it. */
    frame(lo, hi, fresh, points) {
      this.box = [lo, hi]; this.widest = 0;
      this.points = points && points.length ? points : [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]);
      if (fresh) this.home(true);
    }
    /** The view it starts from, and goes back to: { yaw, pitch }. */
    from({ yaw, pitch }) { this.o = Object.assign({}, this.o, { yaw, pitch }); }
    home(still) {
      const o = this.o, back = !still && !calm();
      this.spin = [0, 0];
      if (!back) { this.yaw = o.yaw; this.pitch = o.pitch; this.zoom = 1; this.pan = [0, 0]; this.draw(); return; }
      // glide back rather than jump
      const from = [this.yaw, this.pitch, this.zoom, this.pan[0], this.pan[1]], turns = Math.round((this.yaw - o.yaw) / (2 * Math.PI)) * 2 * Math.PI, to = [o.yaw + turns, o.pitch, 1, 0, 0], t0 = performance.now();
      const step = () => {
        const u = Math.min(1, (performance.now() - t0) / 260), e = 1 - Math.pow(1 - u, 3), at = from.map((v, i) => v + (to[i] - v) * e);
        [this.yaw, this.pitch, this.zoom] = at; this.pan = [at[3], at[4]];
        this.draw(true);
        if (u < 1) requestAnimationFrame(step); else this.yaw = o.yaw;
      };
      step();
    }

    zoomAt(k, px, py) {
      const r = this.canvas.getBoundingClientRect(), z = Math.max(ZOOM[0], Math.min(ZOOM[1], this.zoom * k)), m = z / this.zoom;
      // the point under the pointer stays there
      const x = px === undefined ? 0 : (px - r.left) / r.width * 2 - 1, y = py === undefined ? 0 : 1 - (py - r.top) / r.height * 2;
      this.pan = z <= 1 ? [this.pan[0] * m, this.pan[1] * m] : [x - (x - this.pan[0]) * m, y - (y - this.pan[1]) * m];
      this.zoom = z;
      this.draw();
    }
    turn(dx, dy) { this.yaw -= dx; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy)); }

    bind() {
      const c = this.canvas, pts = new Map();
      let last = null, pinch = null, when = 0;
      if (!c.hasAttribute("tabindex")) c.tabIndex = 0;
      c.style.touchAction = "none";
      const mid = () => { const v = [...pts.values()]; return [v.reduce((a, p) => a + p[0], 0) / v.length, v.reduce((a, p) => a + p[1], 0) / v.length]; };
      const slide = (dx, dy) => { const r = c.getBoundingClientRect(); this.pan = [this.pan[0] + 2 * dx / r.width, this.pan[1] - 2 * dy / r.height]; };
      c.addEventListener("contextmenu", (e) => e.preventDefault());
      c.addEventListener("pointerdown", (e) => {
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        try { c.setPointerCapture(e.pointerId); } catch (err) { /* the pointer has gone already */ }
        last = mid(); pinch = null; this.spin = [0, 0];
        this.sliding = e.button === 2 || e.button === 1 || e.shiftKey;
        if (e.button === 1) e.preventDefault();
        c.style.cursor = "grabbing";
      });
      c.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        const m = mid(), dx = m[0] - last[0], dy = m[1] - last[1];
        last = m;
        if (pts.size >= 2) {
          const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          slide(dx, dy);
          if (pinch) this.zoomAt(d / pinch, m[0], m[1]);
          pinch = d;
        } else if (this.sliding) slide(dx, dy);
        else { this.turn(dx * 0.0085, dy * 0.0085); this.spin = [dx * 0.0085, dy * 0.0085]; when = performance.now(); }
        this.draw();
      });
      const up = (e) => {
        if (!pts.delete(e.pointerId)) return;
        pinch = null;
        if (pts.size) { last = mid(); return; }
        c.style.cursor = "grab";
        if (this.sliding || calm() || performance.now() - when > 60 || Math.hypot(...this.spin) < 0.004) { this.spin = [0, 0]; return; }
        const glide = () => {
          if (Math.hypot(...this.spin) < 0.0008) return;
          this.turn(...this.spin); this.spin = this.spin.map((v) => v * GLIDE);
          this.draw(true);
          requestAnimationFrame(glide);
        };
        requestAnimationFrame(glide);
      };
      c.addEventListener("pointerup", up);
      c.addEventListener("pointercancel", up);
      c.addEventListener("wheel", (e) => { e.preventDefault(); this.zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0014), e.clientX, e.clientY); }, { passive: false });
      c.addEventListener("dblclick", () => this.home());
      c.addEventListener("keydown", (e) => {
        const by = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
        if (by) this.turn(...by); else if (e.key === "+" || e.key === "=") this.zoomAt(1.2); else if (e.key === "-") this.zoomAt(1 / 1.2); else if (e.key === "0") this.home(); else return;
        e.preventDefault(); this.draw();
      });
      c.style.cursor = "grab";
    }

    /**
     * Where the eye looks and from how far, so that the picture fills the canvas whichever way it's turned: by its own points, not
     * the box round them, and centred on what's seen. A long thing seen end on is small, and would swell as it's turned, so it's
     * never brought nearer than NEAR of what its widest view needs.
     */
    aim(yaw, pitch, asp) {
      const p = this.points, ty = Math.tan(FOV / 2), tx = ty * asp, cp = Math.cos(pitch), sp = Math.sin(pitch), ca = Math.cos(yaw), sa = Math.sin(yaw);
      const [lo, hi] = this.box, mid = lo.map((v, i) => (v + hi[i]) / 2);
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity, far = 0, ox = 0, oy = 0;
      const seen = (k) => { const x = p[k] - mid[0], y = p[k + 1] - mid[1], z = p[k + 2] - mid[2]; return [cp * (ca * x + sa * y) + sp * z, -sa * x + ca * y, -sp * (ca * x + sa * y) + cp * z]; };
      // twice: the middle of what's seen shifts a little once it's known how near the near end is
      for (let turn = 0, d = 0; turn < 3; turn++) {
        l = Infinity; r = -Infinity; b = Infinity; t = -Infinity;
        for (let k = 0; k < p.length; k += 3) { const [w, x, y] = seen(k), q = d ? d / Math.max(d - w, d * 0.05) : 1; l = Math.min(l, x * q); r = Math.max(r, x * q); b = Math.min(b, y * q); t = Math.max(t, y * q); }
        ox = (l + r) / 2; oy = (b + t) / 2; far = 0;
        for (let k = 0; k < p.length; k += 3) { const [w, x, y] = seen(k); far = Math.max(far, w + Math.abs(x - ox) / tx, w + Math.abs(y - oy) / ty); }
        d = far;
      }
      return { mid, ox, oy, far };
    }

    /** The camera for this moment: { mvp, eye, centre, right, up, back, w, h, dpr }. */
    camera() {
      const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(root.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr)), asp = w / h;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      if (!this.widest || this.widestAt !== asp) { this.widest = 0; this.widestAt = asp; for (let k = 0; k < 12; k++) this.widest = Math.max(this.widest, this.aim(this.o.yaw + k * Math.PI / 6, this.o.pitch, asp).far); }
      const A = this.aim(this.yaw, this.pitch, asp), dist = 1.07 * Math.max(A.far, NEAR * this.widest), [lo, hi] = this.box, size = Math.hypot(...lo.map((v, i) => hi[i] - v)) || 1;
      const cp = Math.cos(this.pitch), back = [cp * Math.cos(this.yaw), cp * Math.sin(this.yaw), Math.sin(this.pitch)], right = unit(cross([0, 0, 1], back)), up = cross(back, right);
      const centre = A.mid.map((v, i) => v + A.ox * right[i] + A.oy * up[i]), eye = centre.map((v, i) => v + dist * back[i]);
      const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1];
      const P = persp(FOV, asp, Math.max(dist - size, dist * 0.02), dist + 3 * size);
      const lens = [this.zoom, 0, 0, 0, 0, this.zoom, 0, 0, 0, 0, 1, 0, this.pan[0], this.pan[1], 0, 1];      // zoom and slide, on the finished picture
      return { mvp: mul(lens, mul(P, view)), eye, centre, right, up, back, w, h, dpr };
    }
    /** Where a point of the world is on the canvas, in CSS pixels from its top left. */
    toScreen(p, cam) {
      const m = cam.mvp, q = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
      return [(q[0] / q[2] + 1) / 2 * cam.w / cam.dpr, (1 - q[1] / q[2]) / 2 * cam.h / cam.dpr];
    }

    /** Draws on the next frame, once, however often it's asked; now: at once. */
    draw(now) {
      if (!this.gl) return;
      if (now) { this.paint(); return; }
      if (this.asked) return;
      this.asked = requestAnimationFrame(() => { this.asked = 0; this.paint(); });
    }
    paint() {
      const gl = this.gl;
      if (this.lost || !this.canvas.isConnected || !this.canvas.getClientRects().length) return;      // hidden: it's drawn when it's shown
      const cam = this.camera();
      gl.viewport(0, 0, cam.w, cam.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      this.o.render(gl, cam);
    }
  }

  /** A round bar along points, its ends closed: { pos, nor }. grow: a radius in place of d's half, or a function of the point's index. */
  function tube(pts, d, sides, grow) {
    const pos = [], nor = [], n = pts.length, R = (k) => (typeof grow === "function" ? grow(k) : grow || d / 2);
    const way = (k) => unit(pts[Math.min(k + 1, n - 1)].map((v, i) => v - pts[Math.max(k - 1, 0)][i]));
    // each ring's frame carried on from the last one, so the bar doesn't twist round a bend
    let ref = null;
    const rings = pts.map((p, k) => {
      const u = way(k);
      if (!ref) ref = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const a = unit(cross(u, ref)), b = cross(a, u), r = R(k);
      ref = b;
      return Array.from({ length: sides }, (_, s) => { const t = 2 * Math.PI * s / sides, q = a.map((v, i) => v * Math.cos(t) + b[i] * Math.sin(t)); return [p.map((v, i) => v + r * q[i]), q]; });
    });
    const put = ([p, q], m) => { pos.push(...p); nor.push(...(m || q)); };
    for (let k = 0; k + 1 < n; k++) for (let s = 0; s < sides; s++) {
      const t = (s + 1) % sides, [a, b, c, e] = [rings[k][s], rings[k + 1][s], rings[k + 1][t], rings[k][t]];
      [a, c, b, a, e, c].forEach((q) => put(q));
    }
    for (const [k, sg] of [[0, -1], [n - 1, 1]]) { const m = way(k).map((v) => v * sg); for (let s = 0; s < sides; s++) { const t = (s + 1) % sides, tri = [[pts[k], m], rings[k][s], rings[k][t]]; (sg > 0 ? tri : [tri[0], tri[2], tri[1]]).forEach((q) => put(q, m)); } }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), rings: n, sides };
  }

  YS.GL = { Stage, tube, rgb, unit, cross, dot, mul, calm };
})(typeof globalThis !== "undefined" ? globalThis : this);
