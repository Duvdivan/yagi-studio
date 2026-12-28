/*
 * Yagi Studio's beam in 3D: the antenna, its rods coloured by the current on them, inside the shape of what it radiates. The
 * shape is coloured by strength, and the steady ring round its lobe is where it's half as strong as at the peak: the beam's
 * width. Waves run out along it from the antenna, the way it sends (the owner, 2026-12-28): they're there to show the way, and
 * say nothing of how long a wave is. It stands as the antenna does, rods upright or lying flat, forward along the arrow. Built
 * on gl.js.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {}), GL = YS.GL;

  const YAW = -0.72, PITCH = 0.36;       // the view to start from: from ahead and to one side, a little above, the beam coming past you
  const FLOOR = 30;                      // dB below the peak at the shape's middle, and where its colours start
  const REACH = 0.92;                    // the peak's reach, against the antenna's longest dimension
  const HALF = -3;                       // dB from the peak, drawn as a steady line round the shape
  const FINE = 120;                      // steps from top to bottom the shape is drawn in: the solver's own, 36 or 60, left its outline in corners and its lines jagged
  const WAVES = 3;                       // waves on their way out along the beam at once
  const PACE = 1.15;                     // seconds between one wave and the next
  const SWELL = 0.013;                   // how far a wave lifts the shape, against its reach
  const FPS = 30;                        // pictures a second while the waves run: enough to look smooth, and half the work of every one a screen can show
  const IDLE = 120;                      // seconds without a touch, a key or a scroll before they rest, to spare a battery

  const SOLID_V = `
    attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol; uniform mat4 uMvp; varying vec3 vN; varying vec3 vC; varying vec3 vP;
    void main(){ vN = aNor; vC = aCol; vP = aPos; gl_Position = uMvp * vec4(aPos, 1.); }`;
  const SOLID_F = `
    precision highp float; varying vec3 vN; varying vec3 vC; varying vec3 vP; uniform vec3 uEye; uniform vec3 uKey;
    void main(){
      vec3 n = normalize(vN), v = normalize(uEye - vP);
      if (dot(n, v) < 0.) n = -n;
      float k = max(dot(n, uKey), 0.), s = pow(max(dot(n, normalize(uKey + v)), 0.), 40.);
      gl_FragColor = vec4(vC * (.62 + .16 * n.z + .48 * k) + .34 * s, 1.);
    }`;
  /* A wave's phase at a point: how many have left the antenna, less how many are between it and here. A whole number is a wave's front. */
  const PHASE = `
    float phase(float r){ return uTime - r * ${WAVES.toFixed(1)}; }
    float swell(float r){ return uTime < 0. ? 0. : smoothstep(0., .22, r) * cos(6.2832 * (phase(r) - .10)); }`;
  const LOBE_V = `
    attribute vec3 aPos; attribute vec3 aNor; attribute float aDb; uniform mat4 uMvp; uniform vec3 uAt; uniform float uGrow; uniform float uReach; uniform highp float uTime;
    varying vec3 vN; varying vec3 vP; varying float vDb; varying float vR;
    ${PHASE}
    void main(){
      vec3 d = aPos - uAt; float r = length(d) / uReach;
      vec3 p = uAt + d * uGrow * (1. + ${SWELL} * swell(r));
      vN = aNor; vP = p; vDb = aDb; vR = r; gl_Position = uMvp * vec4(p, 1.);
    }`;
  const lobeF = (fine) => `
    ${fine ? "#extension GL_OES_standard_derivatives : enable" : ""}
    precision highp float; varying vec3 vN; varying vec3 vP; varying float vDb; varying float vR;
    uniform vec3 uEye; uniform vec3 uKey; uniform vec3 uRamp[6]; uniform vec3 uLine; uniform float uFar; uniform float uRing;
    uniform vec3 uAt; uniform highp float uTime; uniform vec3 uGlow; uniform float uLit;
    ${PHASE}
    vec3 ramp(float m){
      m = clamp(m, 0., 1.);
      vec3 c = mix(uRamp[0], uRamp[1], smoothstep(0., .3, m));
      c = mix(c, uRamp[2], smoothstep(.3, .55, m)); c = mix(c, uRamp[3], smoothstep(.55, .75, m));
      c = mix(c, uRamp[4], smoothstep(.75, .9, m)); return mix(c, uRamp[5], smoothstep(.9, 1., m));
    }
    void main(){
      vec3 n = normalize(vN), v = normalize(uEye - vP), out1 = vP - uAt;
      // the waves' slopes catch the light, though they're drawn a good deal steeper than they stand
      if (uTime >= 0.) n = normalize(n - normalize(out1 + n * 1e-3) * smoothstep(.05, .25, vR) * .20 * sin(6.2832 * (phase(vR) - .10)));
      float f = dot(n, v); if (f < 0.) { n = -n; f = -f; }
      float m = 1. + vDb / ${FLOOR.toFixed(1)}, k = max(dot(n, uKey), 0.), s = pow(max(dot(n, normalize(uKey + v)), 0.), 28.);
      vec3 c = ramp(m) * (.8 + .34 * k) + .22 * s;
      float rim = pow(1. - f, 2.2), a = mix(.30, .86, rim) + .22 * s;
      if (uTime >= 0.) {
        // each wave: a bright front with its glow fading behind it, born at the antenna, spent at the tip
        float ph = phase(vR), b = fract(ph), w = ${fine ? "fwidth(ph)" : ".02"}, on = smoothstep(.03, .16, vR) * (1. - .55 * smoothstep(.86, 1., vR));
        float front = 1. - smoothstep(w * .8, w * 2.4, min(b, 1. - b)), glow = exp(-5.5 * b) * smoothstep(0., w * 1.5, b);
        float lit = on * max(.95 * front, .62 * glow);
        c = mix(c, uGlow, lit * uLit); a = max(a, lit * .9);
      }
      ${fine ? "float w = fwidth(vR), ring = 1. - smoothstep(w * .7, w * 1.7, abs(vR - uRing)); c = mix(c, uLine, ring * .85); a = max(a, ring * .92);" : ""}
      gl_FragColor = vec4(c, a * uFar);
    }`;
  const LINE_V = "attribute vec3 aPos; uniform mat4 uMvp; void main(){ gl_Position = uMvp * vec4(aPos, 1.); }";
  const LINE_F = "precision mediump float; uniform vec4 uCol; void main(){ gl_FragColor = uCol; }";

  /* The colours of strength, weakest first: one run from the page's blue to its orange, each step lighter or warmer than the last. */
  const RAMP = {
    light: ["#c3d6ee", "#86b4ec", "#3b82db", "#7350bd", "#c8467f", "#f0803a"],
    dark: ["#24405f", "#2f62a3", "#4a94f0", "#9068e4", "#e45d9c", "#ffa552"],
  };
  const AT = [0, 0.3, 0.55, 0.75, 0.9, 1];
  const dark = (surface) => { const c = GL.rgb(surface); return c[0] + c[1] + c[2] < 1.5; };
  const rampOf = (surface) => RAMP[dark(surface) ? "dark" : "light"];

  /* When anything was last touched, for the waves to rest. */
  let stirred = 0;
  if (root.addEventListener && root.document) for (const e of ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"]) root.addEventListener(e, () => { stirred = performance.now(); for (const v of views) v.run(); }, { passive: true, capture: true });
  const views = new Set();

  /**
   * The pattern on a finer grid, f steps for each of its own, smooth between them (Catmull-Rom on the power, which is smooth
   * where its dB fall into a null). Down each side of the globe it carries on over the pole, and round it, from the end to the start.
   */
  function finer({ nth, nph, g }, f) {
    const N = nph - 1, mth = (nth - 1) * f + 1, mph = N * f + 1, w = Array.from({ length: f }, (_, k) => { const t = k / f, u = t * t, v = u * t; return [(-t + 2 * u - v) / 2, (2 - 5 * u + 3 * v) / 2, (t + 4 * u - 3 * v) / 2, (v - u) / 2]; });
    const p = new Float32Array(nth * nph), wide = new Float32Array(nth * mph), out = new Float32Array(mth * mph);
    for (let k = 0; k < g.length; k++) p[k] = Math.pow(10, g[k] / 10);
    for (let i = 0; i < nth; i++) for (let j = 0; j < mph; j++) {
      const a = Math.floor(j / f), q = w[j % f], at = (k) => p[i * nph + (((a + k) % N) + N) % N];
      wide[i * mph + j] = q[0] * at(-1) + q[1] * at(0) + q[2] * at(1) + q[3] * at(2);
    }
    const half = (mph - 1) >> 1, row = (i, j) => (i < 0 ? wide[-i * mph + (j + half) % (mph - 1)] : i > nth - 1 ? wide[(2 * (nth - 1) - i) * mph + (j + half) % (mph - 1)] : wide[i * mph + j]);
    for (let i = 0; i < mth; i++) { const a = Math.floor(i / f), q = w[i % f]; for (let j = 0; j < mph; j++) out[i * mph + j] = 10 * Math.log10(Math.max(1e-9, q[0] * row(a - 1, j) + q[1] * row(a, j) + q[2] * row(a + 1, j) + q[3] * row(a + 2, j))); }
    return { nth: mth, nph: mph, g: out };
  }

  class View3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.sizeBy = "power"; this.peak = 0; this.grow = 1; this.time = 0;
      this.stage = new GL.Stage(canvas, { yaw: YAW, pitch: PITCH, init: (gl) => this.init(gl), render: (gl, cam) => this.render(gl, cam), restored: () => { if (this.last) this.update(...this.last); } });
      if (!this.stage.ok) return;
      this.tag = document.createElement("span");
      this.tag.className = "gl-tag"; this.tag.textContent = "forward"; this.tag.setAttribute("aria-hidden", "true");
      if (canvas.parentElement) canvas.parentElement.appendChild(this.tag);
      this.button();
      views.add(this);
      if (root.IntersectionObserver) new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; this.run(); }).observe(canvas); else this.seen = true;
      document.addEventListener("visibilitychange", () => this.run());
    }

    /* ---------- the waves ---------- */
    /** Whether they're wanted: what was chosen, or, with nothing chosen, unless the system asks for less motion. */
    static get waves() { return View3D.chosen === undefined || View3D.chosen === null ? !GL.calm() : !!View3D.chosen; }
    /** Turns them on or off in every picture; onWaves, if the page gave one, keeps the choice. */
    static setWaves(on) { View3D.chosen = on; for (const v of views) { v.label(); v.run(); if (!View3D.waves) v.draw(); } if (View3D.onWaves) View3D.onWaves(on); }

    /** The small button in the picture's corner that stops and starts them: what moves by itself has to be possible to stop. */
    button() {
      if (!this.canvas.parentElement) return;
      const b = this.play = document.createElement("button");
      b.type = "button"; b.className = "gl-play";
      b.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path class="stop" d="M4.5 3v10M11.5 3v10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path class="go" d="M4.5 2.6v10.8L13 8z" fill="currentColor"/></svg>';
      b.onclick = () => View3D.setWaves(!View3D.waves);
      this.canvas.parentElement.appendChild(b);
      this.label();
    }
    label() {
      if (!this.play) return;
      const on = View3D.waves, words = on ? "Stop the waves" : "Show the waves running out";
      this.play.classList.toggle("off", !on); this.play.title = words; this.play.setAttribute("aria-label", words);
    }

    /** Keeps the picture moving while there's someone to see it: not off screen, on another tab, or long after the last touch. */
    run() {
      const wanted = () => View3D.waves && this.seen && !document.hidden && !!this.buf && !!this.buf.lobe && performance.now() - stirred < 1000 * IDLE;
      if (this.running || !wanted()) return;
      this.running = true;
      let last = performance.now(), slow = 0;
      const step = (now) => {
        if (!wanted()) { this.running = false; return; }
        const gone = now - last;
        if (gone >= 1000 / FPS - 3) {
          this.time += Math.min(gone, 120) / 1000 / PACE; last = now;
          this.stage.draw(true);
          // where it can only be drawn a few times a second it's a burden, not a pleasure: it stops itself there
          slow = gone > 140 ? slow + 1 : Math.max(0, slow - 0.5);
          if (slow > 25) { View3D.chosen = false; for (const v of views) v.label(); this.running = false; this.stage.draw(); return; }
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    get gl() { return this.stage.gl; }

    init(gl) {
      const S = GL.Stage;
      this.fine = !!gl.getExtension("OES_standard_derivatives");
      this.solid = S.program(gl, SOLID_V, SOLID_F, ["aPos", "aNor", "aCol"], ["uMvp", "uEye", "uKey"]);
      this.lobe = S.program(gl, LOBE_V, lobeF(this.fine), ["aPos", "aNor", "aDb"], ["uMvp", "uEye", "uKey", "uRamp", "uLine", "uFar", "uRing", "uAt", "uGrow", "uReach", "uTime", "uGlow", "uLit"]);
      this.line = S.program(gl, LINE_V, LINE_F, ["aPos"], ["uMvp", "uCol"]);
      this.buf = {};
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    put(name, data, each) {
      const gl = this.gl, old = this.buf[name], b = old ? old.b : gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      this.buf[name] = { b, n: data.length / each, each };
    }

    /** The rods, the frame and the mast: { wires: [{ pts, d, mag? }], bars: [{ a, b, w }], mast, at (where the beam starts from), span }, mm. */
    shapeOf(design, metrics) {
      const kind = YS.kindShape && YS.kindShape(design);
      if (kind) {
        // a kind that describes its own shape (the corner reflector, the loop Yagi, the biquad, the phased beam)
        const [cx, cy] = kind.centre || [0, 0];
        return { wires: kind.wires.map((w) => ({ pts: w.pts, d: w.d, mag: () => (w.driven ? 1 : 0.3) })), bars: (kind.bars || []).map(([a, b]) => ({ a, b })), mast: kind.mast ? { x: kind.mast.x, y: kind.mast.y, d: kind.mast.d, length: kind.mast.length } : null, at: [cx, cy, 0] };
      }
      // a two-beam Yagi has rods off the boom's line, in the solver's order, and its beams start at the corner; every other design
      // is drawn about its boom's middle
      const tb = design.kind === "twobeam" && YS.twobeam, mx = design.kind === "moxon" && YS.moxon;
      const els = tb ? YS.twobeam.order(design) : design.elements.slice().sort((a, b) => a.x - b.x);
      const xs = els.map((e) => e.x), x0 = Math.min(...xs), x1 = Math.max(...xs), face = design.boomFace === undefined ? 10 : design.boomFace;
      const wires = els.map((e, i) => {
        const cur = metrics && metrics.currents && metrics.currents[i], hs = e.L / 2, b = e.bend || {};
        let zs;
        if (cur) zs = cur.z.slice(1).reverse().map((z) => -z).concat(cur.z); else zs = Array.from({ length: mx ? 121 : 2 }, (_, k, n = mx ? 120 : 1) => -hs + 2 * hs * k / n);
        const strong = cur ? cur.mag.slice(1).reverse().concat(cur.mag) : null, along = mx ? YS.moxon.pointAt(design, e) : null;
        // a bent rod's tips where they really are, from where it leaves the boom
        const past = (z) => Math.max(0, Math.abs(z) - face) / Math.max(hs - face, 1);
        const pts = zs.map((z) => {
          if (along) { const p = along(z); return [p.x, e.y || 0, p.z]; }
          return [e.x + (z > 0 ? b.topF || 0 : b.botF || 0) * past(z), (e.y || 0) + (z > 0 ? b.topS || 0 : b.botS || 0) * past(z), z + (b.shift || 0)];
        });
        return { pts, d: e.d, mag: (k) => (strong ? strong[k] : 0.3) };
      });
      const longest = Math.max(...els.map((e) => (mx ? design.moxon.A : e.L))), span = Math.max(x1 - x0, longest, 1), pad = span * 0.03, bars = [], M = design.mast && design.mast.on ? design.mast : null;
      let mast = M ? { x: x0 - M.behind, y: 0, d: M.d, length: M.length } : null;
      if (tb) {
        const T = design.twobeam.angle * Math.PI / 180, h = T / 2, reach = (p) => Math.max(...els.filter((e) => e.role[0] === p).map((e) => Math.hypot(e.x, e.y))) + pad;
        const back = design.mast ? design.mast.behind : pad, ahead = Math.max(pad, ...els.filter((e) => e.role === "yellow").map((e) => Math.hypot(e.x, e.y) + pad));
        bars.push({ a: [0, 0, 0], b: [reach("A"), 0, 0] }, { a: [0, 0, 0], b: [reach("B") * Math.cos(T), reach("B") * Math.sin(T), 0] }, { a: [-back * Math.cos(h), -back * Math.sin(h), 0], b: [ahead * Math.cos(h), ahead * Math.sin(h), 0] });
        if (mast) mast = Object.assign(mast, { x: -back * Math.cos(h), y: -back * Math.sin(h) });
      } else bars.push({ a: [(mast ? mast.x : x0) - (mast ? 0 : pad), 0, 0], b: [x1 + pad, 0, 0] });
      return { wires, bars, mast, at: tb ? [0, 0, 0] : [(x0 + x1) / 2, 0, 0] };
    }

    /** Rebuilds the picture. design: the rods; metrics: their currents from the solver; pattern: { nth, nph, g } in dBi. */
    update(design, metrics, pattern, colors) {
      if (!this.gl) return;
      this.last = [design, metrics, pattern, colors];
      if (this.stage.lost) return;
      const S = this.shapeOf(design, metrics), flat = design.polarization === "horizontal";
      const stand = flat ? ([x, y, z]) => [x, z, -y] : (p) => p;        // rods that lie flat, lying flat
      const all = S.wires.flatMap((w) => w.pts), lo = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k])));
      const span = Math.max(...hi.map((v, k) => v - lo[k]), 1), low = GL.rgb(colors.rodLow), high = GL.rgb(colors.rodHigh), boom = GL.rgb(colors.boom), pin = GL.rgb(colors.pin);

      // the metal: rods thickened a little so they read at this scale, coloured by the current along them
      const pos = [], nor = [], col = [], add = (t, c) => { pos.push(t.pos); nor.push(t.nor); const o = new Float32Array(t.pos.length); for (let k = 0; k < o.length; k += 3) { const q = typeof c === "function" ? c(k / 3) : c; o[k] = q[0]; o[k + 1] = q[1]; o[k + 2] = q[2]; } col.push(o); };
      for (const w of S.wires) {
        const sides = 12, t = GL.tube(w.pts.map(stand), w.d, sides, Math.max(w.d / 2, 0.0042 * span)), body = (w.pts.length - 1) * sides * 6;
        const tint = (k) => { const m = w.mag(k); return low.map((v, i) => v + (high[i] - v) * m); };
        add(t, (v) => { if (v >= body) return tint(v - body < sides * 3 ? 0 : w.pts.length - 1); const seg = Math.floor(v / (sides * 6)), c = v % 6; return tint(seg + (c === 1 || c === 2 || c === 4 ? 1 : 0)); });
      }
      for (const b of S.bars) add(GL.tube([b.a, b.b].map(stand), 0, 4, Math.max(span * 0.013, 3)), boom);
      if (S.mast) { const m = S.mast, h = Math.min(m.length / 2, span * 0.62); add(GL.tube([[m.x, m.y, -h], [m.x, m.y, h]], m.d, 28), pin.map((v) => v * 0.92)); }
      const join = (list) => { const o = new Float32Array(list.reduce((a, q) => a + q.length, 0)); let k = 0; for (const q of list) { o.set(q, k); k += q.length; } return o; };
      this.put("pos", join(pos), 3); this.put("nor", join(nor), 3); this.put("col", join(col), 3);

      const pts = S.wires.flatMap((w) => [w.pts[0], w.pts[w.pts.length >> 1], w.pts[w.pts.length - 1]].concat(w.pts.length > 40 ? w.pts.filter((_, k) => k % 8 === 0) : [])).map(stand).flat();
      if (S.mast) { const m = S.mast, h = Math.min(m.length / 2, span * 0.62) * 0.8; for (const x of [-1, 1]) for (const z of [-h, h]) pts.push(m.x + x * m.d / 2, m.y, z); }
      const at = stand(S.at), reach = REACH * span, box = [lo, hi].map((p) => stand(p));
      let b0 = [0, 1, 2].map((k) => Math.min(box[0][k], box[1][k])), b1 = [0, 1, 2].map((k) => Math.max(box[0][k], box[1][k]));
      if (S.mast) { b0 = [Math.min(b0[0], S.mast.x - S.mast.d / 2), Math.min(b0[1], S.mast.y - S.mast.d / 2), b0[2]]; b1 = [b1[0], Math.max(b1[1], S.mast.y + S.mast.d / 2), b1[2]]; }
      this.at = at; this.reach = reach; this.ramp = rampOf(colors.surface).map(GL.rgb); this.gridCol = GL.rgb(colors.pin); this.dark = dark(colors.surface);
      this.lineCol = this.dark ? [0.52, 0.86, 1] : GL.rgb(colors.ink || colors.rodLow);      // the steady line, told from the waves' white by its colour too
      if (pattern) {
        const seen = this.surface(pattern, at, reach, stand), ahead = this.sizeBy === "db" ? 1 : 1.1;
        b0 = b0.map((v, k) => Math.min(v, seen[0][k])); b1 = b1.map((v, k) => Math.max(v, seen[1][k]));
        b1[0] = Math.max(b1[0], at[0] + ahead * reach);         // and the arrow ahead of it
        for (let k = 0; k < this.outline.length; k++) pts.push(this.outline[k]);
        pts.push(at[0] + ahead * reach, at[1], at[2]);
        this.compass(at, reach);
      }
      const fresh = this.of !== design.id + "|" + (design.kind || "") + "|" + design.name;
      this.of = design.id + "|" + (design.kind || "") + "|" + design.name;
      this.stage.frame(b0, b1, false, pts);
      // a new antenna's beam opens out once; after that it follows the rods at once
      if (fresh && pattern && !GL.calm()) {
        const t0 = performance.now(), step = () => { const u = Math.min(1, (performance.now() - t0) / 420); this.grow = 0.35 + 0.65 * (1 - Math.pow(1 - u, 3)); this.stage.draw(true); if (u < 1) requestAnimationFrame(step); };
        step();
      } else this.stage.draw();
      this.run();
    }

    /** The shape of the beam: its points, smooth normals and each point's strength. Returns the corners of the box round it. */
    surface(pattern, at, reach, stand) {
      let peak = -Infinity;
      for (let i = 0; i < pattern.g.length; i++) if (pattern.g[i] > peak) peak = pattern.g[i];
      this.peak = peak;
      const { nth, nph, g } = finer(pattern, Math.max(1, Math.round(FINE / (pattern.nth - 1)))), count = nth * nph;
      const pos = new Float32Array(3 * count), nor = new Float32Array(3 * count), dbs = new Float32Array(count), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < nth; i++) {
        const th = Math.PI * i / (nth - 1), s = Math.sin(th), c = Math.cos(th);
        for (let j = 0; j < nph; j++) {
          const ph = 2 * Math.PI * j / (nph - 1), db = g[i * nph + j] - peak;
          // By power, as standard: the reach in proportion to the power that way, so 3 dB down is half of it (the owner's point,
          // 2026-11-28: drawn in dB, a lobe 9 dB down looked half as strong). "db": in dB above a floor, which shows the weak lobes.
          const r = reach * (this.sizeBy === "db" ? Math.max(0, 1 + db / FLOOR) : Math.pow(10, db / 10));
          const p = stand([r * s * Math.cos(ph), r * s * Math.sin(ph), r * c]), q = 3 * (i * nph + j);
          for (let k = 0; k < 3; k++) { const v = pos[q + k] = p[k] + at[k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
          dbs[i * nph + j] = db;
        }
      }
      // each point's normal from its neighbors, the last column being the first again
      for (let i = 0; i < nth; i++) for (let j = 0; j < nph; j++) {
        const a = 3 * (Math.max(i - 1, 0) * nph + j), b = 3 * (Math.min(i + 1, nth - 1) * nph + j), c = 3 * (i * nph + (j === 0 ? nph - 2 : j - 1)), d = 3 * (i * nph + (j === nph - 1 ? 1 : j + 1)), q = 3 * (i * nph + j);
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[d] - pos[c], vy = pos[d + 1] - pos[c + 1], vz = pos[d + 2] - pos[c + 2];
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
        if (l < 1e-9) { x = pos[q] - at[0]; y = pos[q + 1] - at[1]; z = pos[q + 2] - at[2]; l = Math.hypot(x, y, z) || 1; }
        nor[q] = x / l; nor[q + 1] = y / l; nor[q + 2] = z / l;
      }
      this.outline = [];
      for (let i = 0; i < nth; i += 6) for (let j = 0; j < nph - 1; j += 10) { const q = 3 * (i * nph + j); this.outline.push(pos[q], pos[q + 1], pos[q + 2]); }      // enough of its points to frame it by
      this.put("lobe", pos, 3); this.put("lobeN", nor, 3); this.put("lobeDb", dbs, 1);
      this.weave(nth, nph);
      return [lo, hi];
    }

    /** Which three of its points each triangle has; the same for every shape on the same grid. */
    weave(nth, nph) {
      const gl = this.gl, was = this.buf.mesh;
      if (was && was.nth === nth && was.nph === nph) return;
      const of = new Uint16Array((nth - 1) * (nph - 1) * 6);
      let k = 0;
      for (let i = 0; i + 1 < nth; i++) for (let j = 0; j + 1 < nph; j++) { const a = i * nph + j, b = a + 1, c = a + nph + 1, d = a + nph; of[k++] = a; of[k++] = d; of[k++] = c; of[k++] = a; of[k++] = c; of[k++] = b; }
      const b = was ? was.b : gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, of, gl.STATIC_DRAW);
      this.buf.mesh = { b, n: of.length, nth, nph };
    }

    /** The level ground's directions, at the antenna's height: arcs at the peak's reach and half of it, ticks every 15 degrees, an arrow forward. */
    compass(at, reach) {
      const l = [], arc = (r, a) => { const n = Math.ceil(a / 0.06); for (let k = -n; k < n; k++) for (const q of [k, k + 1]) { const t = a * q / n; l.push(at[0] + r * Math.cos(t), at[1] + r * Math.sin(t), at[2]); } };
      arc(reach, Math.PI / 4); arc(reach / 2, Math.PI);
      for (let k = -3; k <= 3; k++) { const t = k * Math.PI / 12, a = k % 2 ? 0.97 : 0.94; l.push(at[0] + reach * a * Math.cos(t), at[1] + reach * a * Math.sin(t), at[2], at[0] + reach * Math.cos(t), at[1] + reach * Math.sin(t), at[2]); }
      this.put("ring", new Float32Array(l), 3);
      const tip = reach * 1.12, w = reach * 0.035;
      this.arrow = [at[0] + tip, at[1], at[2]];
      this.put("arrow", new Float32Array([[reach, 0], [tip, 0], [tip - 1.6 * w, w], [tip, 0], [tip - 1.6 * w, -w], [tip, 0]].flatMap(([x, y]) => [at[0] + x, at[1] + y, at[2]])), 3);
    }

    render(gl, cam) {
      const bind = (loc, name) => { const b = this.buf[name]; gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, b.each, gl.FLOAT, false, 0, 0); return b.n; };
      const key = GL.unit([0, 1, 2].map((k) => cam.back[k] * 0.55 + cam.up[k] * 0.75 - cam.right[k] * 0.45));
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
      if (this.buf.pos) {
        const s = this.solid;
        gl.useProgram(s.p); gl.uniformMatrix4fv(s.uMvp, false, cam.mvp); gl.uniform3fv(s.uEye, cam.eye); gl.uniform3fv(s.uKey, key);
        bind(s.aNor, "nor"); bind(s.aCol, "col");
        gl.drawArrays(gl.TRIANGLES, 0, bind(s.aPos, "pos"));
        for (const a of [s.aNor, s.aCol]) gl.disableVertexAttribArray(a);
      }
      gl.enable(gl.BLEND); gl.depthMask(false);
      if (this.buf.ring) {
        const s = this.line;
        gl.useProgram(s.p); gl.uniformMatrix4fv(s.uMvp, false, cam.mvp);
        gl.uniform4f(s.uCol, ...this.gridCol, 0.38); gl.drawArrays(gl.LINES, 0, bind(s.aPos, "ring"));
        gl.uniform4f(s.uCol, ...this.gridCol, 0.95); gl.drawArrays(gl.LINES, 0, bind(s.aPos, "arrow"));
      }
      if (this.buf.lobe) {
        const s = this.lobe;
        gl.useProgram(s.p); gl.uniformMatrix4fv(s.uMvp, false, cam.mvp); gl.uniform3fv(s.uEye, cam.eye); gl.uniform3fv(s.uKey, key);
        gl.uniform3fv(s.uRamp, new Float32Array(this.ramp.flat())); gl.uniform3fv(s.uLine, this.lineCol); gl.uniform3fv(s.uAt, this.at); gl.uniform1f(s.uGrow, this.grow);
        // the steady line is where its reach is half (or, drawn in dB, 3 dB in from the edge), so it's a true circle round the beam
        gl.uniform1f(s.uRing, this.sizeBy === "db" ? 1 + HALF / FLOOR : Math.pow(10, HALF / 10)); gl.uniform1f(s.uReach, this.reach);
        gl.uniform1f(s.uTime, View3D.waves ? this.time % 1000 : -1); gl.uniform3fv(s.uGlow, this.dark ? [1, 0.98, 0.93] : [1, 1, 1]); gl.uniform1f(s.uLit, this.dark ? 0.78 : 0.86);
        bind(s.aNor, "lobeN"); bind(s.aDb, "lobeDb"); bind(s.aPos, "lobe");
        const M = this.buf.mesh, n = M.n;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.b);
        // its far side first, then its near side, so that one shows through the other
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT); gl.uniform1f(s.uFar, 0.7); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK); gl.uniform1f(s.uFar, 1); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.CULL_FACE);
        for (const a of [s.aNor, s.aDb]) gl.disableVertexAttribArray(a);
      }
      gl.depthMask(true);
      if (this.tag) {
        const show = !!this.arrow, p = show ? this.stage.toScreen(this.arrow, cam) : [0, 0], W = cam.w / cam.dpr, H = cam.h / cam.dpr;
        this.tag.hidden = !show || p[0] < 4 || p[1] < 4 || p[0] > W - 4 || p[1] > H - 4;
        this.tag.style.transform = `translate(${Math.max(2, Math.min(W - 50, p[0] - 24)).toFixed(1)}px, ${Math.min(H - 18, p[1] + 7).toFixed(1)}px)`;
      }
    }
    draw() { if (this.gl) this.stage.draw(); }
  }

  /** The strength's colours as a CSS gradient, weakest first, for the legend beside the picture. */
  View3D.legend = (surface) => `linear-gradient(90deg, ${rampOf(surface).map((c, i) => `${c} ${100 * AT[i]}%`).join(", ")})`;
  View3D.FLOOR = FLOOR;
  YS.View3D = View3D;
})(typeof globalThis !== "undefined" ? globalThis : this);
