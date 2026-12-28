/*
 * Yagi Studio layout view: the antenna as a working drawing, seen from the side and to scale, on millimeter paper. Drag a rod to
 * move it, or a tip to change its length; the current on each rod is drawn as an envelope round it. Under the boom, the gaps and
 * the distance from the first rod; over each rod, its name and, where there's room, its length.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  class Layout2D {
    /** opts: { onChange(id, patch, final), onHover(id), readOnly } */
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.opts = opts || {};
      this.design = null;
      this.metrics = null;
      this.hot = null;
      this.drag = null;
      if (!this.opts.readOnly) this.bind();
      this.ro = new ResizeObserver(() => this.draw());
      this.ro.observe(canvas);
    }

    set(design, metrics) { this.design = design; this.metrics = metrics; this.draw(); }
    setHot(id) { if (this.hot !== id) { this.hot = id; this.draw(); } }

    geometry() {
      const r = this.canvas.getBoundingClientRect(), d = this.design;
      const els = d.elements.slice().sort((a, b) => a.x - b.x);
      const x0 = els[0].x, x1 = els[els.length - 1].x;
      const maxL = Math.max.apply(null, els.map((e) => e.L));
      const mastX = d.mast && d.mast.on && d.polarization === "vertical" ? x0 - d.mast.behind : x0;
      const small = r.height < 190, left = 38, right = 38, top = small ? 24 : 40, bottom = small ? 38 : 52;
      const wx = Math.max(x1 - Math.min(x0, mastX), 1), wz = Math.max(maxL, 1);
      const s = Math.min((r.width - left - right) / wx, (r.height - top - bottom) / wz);
      const fromLeft = (r.width - wx * s) / 2;
      const X = (x) => fromLeft + (x - Math.min(x0, mastX)) * s;
      const cy = top + (r.height - top - bottom) / 2;
      return { s, X, cy, els, w: r.width, h: r.height, bottom, mastX, x0, x1, small };
    }

    bind() {
      const c = this.canvas;
      const locate = (e) => {
        const r = c.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
      const hit = (px, py, reach) => {
        const g = this.geometry();
        let best = null, bestD = 16 * reach;
        for (const e of g.els) {
          const x = g.X(e.x), hz = e.L / 2 * g.s;
          for (const sign of [1, -1]) {
            const d = Math.hypot(px - x, py - (g.cy - sign * hz));
            if (d < bestD) { bestD = d; best = { id: e.id, kind: "L", sign }; }
          }
        }
        if (best) return best;
        bestD = 14 * reach;
        for (const e of g.els) {
          const x = g.X(e.x), hz = e.L / 2 * g.s;
          if (Math.abs(py - g.cy) <= hz + 4 && Math.abs(px - x) < bestD) { bestD = Math.abs(px - x); best = { id: e.id, kind: "x" }; }
        }
        return best;
      };
      const first = (id) => { const g = this.geometry(); return g.els[0] && g.els[0].id === id; };
      // On a touch screen the page scrolls under the thumb, so the drawing mustn't take a swipe that only began on a rod (of 60
      // swipes up the page, 8 changed one). A tap picks a rod; the picked one can then be dragged, until a tap elsewhere.
      let picked = null, tap = null;
      const pick = (id) => {
        picked = id; c.style.touchAction = id ? "none" : "";
        if (this.hot !== id) { this.hot = id; this.draw(); if (this.opts.onHover) this.opts.onHover(id); }
      };
      c.addEventListener("pointerdown", (e) => {
        const [px, py] = locate(e), touch = e.pointerType === "touch", h = hit(px, py, touch ? 1.5 : 1);
        if (touch && (!h || h.id !== picked)) { tap = { x: e.clientX, y: e.clientY, id: h && h.id }; return; }
        if (!h) return;
        const el = this.design.elements.find((q) => q.id === h.id);
        // the scale it began at, and the pointer on the screen: the drawing rescales as a rod grows, and the pull would run away
        this.drag = { h, px, py, cx: e.clientX, cy: e.clientY, s: this.geometry().s, x: el.x, L: el.L, moved: false };
        if (this.hot !== h.id) { this.hot = h.id; this.draw(); if (this.opts.onHover) this.opts.onHover(h.id); }
        c.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      c.addEventListener("pointermove", (e) => {
        const [px, py] = locate(e);
        if (!this.drag) {
          if (e.pointerType === "touch") return;
          const h = hit(px, py, 1);
          // the first rod is where positions count from, so it doesn't slide
          c.style.cursor = !h ? "default" : h.kind === "L" ? "ns-resize" : first(h.id) ? "default" : "ew-resize";
          const id = h ? h.id : null;
          if (id !== this.hot) { this.hot = id; this.draw(); if (this.opts.onHover) this.opts.onHover(id); }
          return;
        }
        const g = this.geometry(), D = this.drag, snap = e.shiftKey ? 1 : 0.1;
        const round = (v) => Math.round(v / snap) * snap;
        if (!D.moved && Math.hypot(px - D.px, py - D.py) < 2) return;      // a press that only trembles isn't a change
        D.moved = true;
        if (D.h.kind === "L") {
          const dz = -(e.clientY - D.cy) / D.s * D.h.sign;
          this.opts.onChange(D.h.id, { L: +Math.max(5, round(D.L + 2 * dz)).toFixed(2) }, false);
        } else {
          const idx = g.els.findIndex((q) => q.id === D.h.id);
          if (idx === 0) return;
          const lo = g.els[idx - 1].x + 3, hi = idx + 1 < g.els.length ? g.els[idx + 1].x - 3 : Infinity;
          const nx = Math.min(hi, Math.max(lo, round(D.x + (e.clientX - D.cx) / D.s)));
          this.opts.onChange(D.h.id, { x: +nx.toFixed(2) }, false);
        }
      });
      const end = () => {
        if (this.drag && this.drag.moved) this.opts.onChange(this.drag.h.id, {}, true);
        this.drag = null;
      };
      c.addEventListener("pointerup", (e) => {
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) pick(tap.id || null);
        tap = null;
        end();
      });
      c.addEventListener("pointercancel", () => { tap = null; end(); });
      c.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !this.drag && this.hot) { this.hot = null; this.draw(); if (this.opts.onHover) this.opts.onHover(null); } });
    }

    draw() {
      if (!this.design) return;
      const { ctx, w: cw, h: ch } = YS.prepare(this.canvas);
      if (cw < 40 || ch < 40) return;      // hidden or not laid out yet
      const T = YS.tokens(), g = this.geometry(), d = this.design;
      const { s, X, cy, els, w, h, bottom, x0, x1, small } = g;
      const px = (v) => Math.round(v) + 0.5;

      // millimeter paper, counted from the first rod: fine lines and, every fifth, a bold one, whatever the scale
      const fine = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((v) => v * s >= 9) || 2000;
      if (!this.opts.readOnly) {
        ctx.lineWidth = 1;
        for (const [each, col] of [[fine, T.paperFine], [5 * fine, T.paperBold]]) {
          ctx.strokeStyle = col; ctx.beginPath();
          for (let k = -Math.floor(X(x0) / (each * s)); X(x0) + k * each * s < w; k++) { const x = px(X(x0) + k * each * s); ctx.moveTo(x, 0); ctx.lineTo(x, h); }
          for (let k = -Math.floor(cy / (each * s)); cy + k * each * s < h; k++) { const y = px(cy + k * each * s); ctx.moveTo(0, y); ctx.lineTo(w, y); }
          ctx.stroke();
        }
      }
      const halo = (t, x, y, col) => { ctx.strokeStyle = T.panel; ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); };

      // a mast behind the reflector
      if (d.mast && d.mast.on && d.polarization === "vertical") {
        const mx = X(g.mastX), mw = Math.max(4, d.mast.d * s), y1 = h - bottom + 4, sh = ctx.createLinearGradient(mx - mw / 2, 0, mx + mw / 2, 0);
        sh.addColorStop(0, T.line2); sh.addColorStop(0.35, T.grid); sh.addColorStop(1, T.line2);
        ctx.fillStyle = sh; ctx.fillRect(mx - mw / 2, 6, mw, y1 - 6);
        ctx.font = `11px ${T.sans}`; ctx.textAlign = "center"; ctx.textBaseline = "top";
        halo("mast", mx, 10, T.muted);
      }
      // the boom
      const bh = Math.max(6, Math.min(12, 20 * s));
      ctx.fillStyle = T.line2; ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(X(x0) - 10, cy - bh / 2, X(x1) - X(x0) + 20, bh, 4) : ctx.rect(X(x0) - 10, cy - bh / 2, X(x1) - X(x0) + 20, bh);
      ctx.fill();

      // the dimension line: each gap between arrows, and under it the distance from the first rod
      const y = h - bottom + (small ? 16 : 22);
      ctx.strokeStyle = T.muted; ctx.lineWidth = 1;
      const arrow = (x, dir) => { ctx.moveTo(x + 5 * dir, y - 2.5); ctx.lineTo(x, y + 0.5); ctx.lineTo(x + 5 * dir, y + 3.5); };
      ctx.beginPath();
      els.forEach((e) => { ctx.moveTo(px(X(e.x)), y - 5); ctx.lineTo(px(X(e.x)), y + 6); });
      for (let i = 0; i + 1 < els.length; i++) { const a = px(X(els[i].x)), b = px(X(els[i + 1].x)); ctx.moveTo(a, y + 0.5); ctx.lineTo(b, y + 0.5); if (b - a > 22) { arrow(a, 1); arrow(b, -1); } }
      ctx.stroke();
      ctx.font = `500 11px ${T.mono}`; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      for (let i = 0; i + 1 < els.length; i++) {
        const a = X(els[i].x), b = X(els[i + 1].x), lab = (els[i + 1].x - els[i].x).toFixed(1);
        if (b - a > ctx.measureText(lab).width + 4) halo(lab, (a + b) / 2, y - 2, T.ink2);
      }
      ctx.font = `11px ${T.mono}`; ctx.textBaseline = "top";
      let free = -Infinity;
      els.forEach((e, i) => {
        const lab = i ? (e.x - x0).toFixed(1).replace(/\.0$/, "") : "0", x = X(e.x), half = ctx.measureText(lab).width / 2;
        if (x - half < free) return;
        halo(lab, x, y + 8, T.muted); free = x + half + 6;
      });
      if (!small) { ctx.textAlign = "right"; halo("mm", w - 8, y + 8, T.muted); }

      // the rods
      const names = els.map((e) => (e.type === "reflector" ? "R" : e.type === "driven" ? "DE" : e.name));
      ctx.font = `500 11px ${T.mono}`;
      const wide = Math.max(...els.map((e) => ctx.measureText(e.L.toFixed(1)).width)) + 6;
      const room = !small && els.every((e, i) => !i || X(e.x) - X(els[i - 1].x) > wide);
      els.forEach((e, idx) => {
        const x = X(e.x), hz = e.L / 2 * s, hot = this.hot === e.id;
        const cur = this.metrics && this.metrics.currents && this.metrics.currents[idx];
        if (cur) {
          ctx.beginPath();
          const maxW = Math.max(6, Math.min(16, 0.5 * (x1 - x0) * s / Math.max(els.length, 1)));
          for (let k = 0; k < cur.z.length; k++) { const q = cy - cur.z[k] * s, m = cur.mag[k] * maxW; if (k) ctx.lineTo(x + m, q); else ctx.moveTo(x + m, q); }
          for (let k = cur.z.length - 1; k >= 0; k--) { ctx.lineTo(x + cur.mag[k] * maxW, cy + cur.z[k] * s); }
          for (let k = 0; k < cur.z.length; k++) { ctx.lineTo(x - cur.mag[k] * maxW, cy + cur.z[k] * s); }
          for (let k = cur.z.length - 1; k >= 0; k--) { ctx.lineTo(x - cur.mag[k] * maxW, cy - cur.z[k] * s); }
          ctx.closePath();
          ctx.globalAlpha = hot ? 0.32 : 0.2; ctx.fillStyle = e.type === "driven" ? T.s2 : T.s1; ctx.fill(); ctx.globalAlpha = 1;
        }
        const col = hot ? T.accent : e.type === "driven" ? T.s2 : T.ink, b2 = e.bend || {}, fc = (d.boomFace === undefined ? 10 : d.boomFace) * s, gap = e.type === "driven" ? Math.max(3, (d.gap || 0) * s / 2) : 0;
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(hot ? 3.5 : 2.5, e.d * s); ctx.lineCap = gap ? "butt" : "round";
        ctx.beginPath();
        ctx.moveTo(x + (b2.topF || 0) * s, cy - hz); ctx.lineTo(x, cy - Math.max(fc, gap)); ctx.lineTo(x, cy - gap);
        if (gap) ctx.moveTo(x, cy + gap); else ctx.lineTo(x, cy);
        ctx.lineTo(x, cy + Math.max(fc, gap)); ctx.lineTo(x + (b2.botF || 0) * s, cy + hz);
        ctx.stroke();
        ctx.lineCap = "butt";
        if (!this.opts.readOnly) {
          for (const sign of [1, -1]) {
            ctx.beginPath(); ctx.arc(x + ((e.bend && e.bend[sign > 0 ? "topF" : "botF"]) || 0) * s, cy - sign * hz, hot ? 5.5 : 4, 0, 7);
            ctx.fillStyle = T.panel; ctx.fill();
            ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
          }
        }
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        const long = room || (hot && !small);
        if (long) { ctx.font = `500 11px ${T.mono}`; halo(e.L.toFixed(1), x, cy - hz - 8, hot ? T.accent : T.muted); }
        ctx.font = `600 12px ${T.sans}`; halo(names[idx], x, cy - hz - (long ? 21 : 7), hot ? T.accent : T.ink2);
      });
      // which way it points
      ctx.font = `500 11px ${T.sans}`; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      // (in a small drawing the word would lie over the last rod's name, so there it's an arrow at the boom's front alone)
      const ax = small ? Math.min(X(x1) + 28, w - 4) : w - 9, ay = small ? cy : 13;
      const under = X(x1) > w - 92 && cy - els[els.length - 1].L / 2 * s < 46;      // the last rod's own words are there
      if (!small && !under) halo("forward", ax - 18, ay, T.muted);
      ctx.strokeStyle = T.muted; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ax - 14, ay); ctx.lineTo(ax, ay); ctx.moveTo(ax - 4.5, ay - 4); ctx.lineTo(ax, ay); ctx.lineTo(ax - 4.5, ay + 4); ctx.stroke();
    }
  }

  YS.Layout2D = Layout2D;

  /**
   * The same drawing for a kind that isn't rods along a boom: to scale on millimeter paper, into an svg. box is what it shows, mm,
   * [left, top, right, bottom], down the screen; room, the screen pixels to leave round that for words, the same way. make(q) gives
   * the svg's inside. q.k is mm to a screen pixel, so words, arrows and thin lines keep their size whatever the scale; q.view is all
   * that's in sight, as [left, top, right, bottom], mm.
   */
  // its colors by name, not value, so that it changes with the theme by itself, and prints on white paper from the dark one
  const INK = Object.fromEntries(["ink", "ink2", "muted", "axis", "s1", "s2", "s3", "pin", "panel", "warn", "line2"].map((k) => [k, `var(--${k})`]).concat([["paperFine", "var(--paper-fine)"], ["paperBold", "var(--paper-bold)"]]));
  YS.drawPlan = (svg, box, room, make) => {
    const T = INK, r = svg.getBoundingClientRect(), W = Math.max(r.width, 160), H = Math.max(r.height, 160), n = (v) => +(+v).toFixed(2);
    const k = Math.max((box[2] - box[0]) / (W - room[0] - room[2]), (box[3] - box[1]) / (H - room[1] - room[3]), 0.05);
    const x0 = (box[0] + box[2]) / 2 - (room[0] + W - room[2]) / 2 * k, y0 = (box[1] + box[3]) / 2 - (room[1] + H - room[3]) / 2 * k, x1 = x0 + W * k, y1 = y0 + H * k;
    svg.setAttribute("viewBox", `${n(x0)} ${n(y0)} ${n(W * k)} ${n(H * k)}`);
    const paper = (each, col) => {
      let p = "";
      for (let x = Math.ceil(x0 / each) * each; x < x1; x += each) p += `M${n(x)} ${n(y0)}V${n(y1)}`;
      for (let y = Math.ceil(y0 / each) * each; y < y1; y += each) p += `M${n(x0)} ${n(y)}H${n(x1)}`;
      return `<path d="${p}" fill="none" stroke="${col}" stroke-width="${n(k)}"/>`;
    };
    const fine = [1, 2, 5, 10, 20, 50, 100, 200].find((v) => v >= 9 * k) || 500;
    const head = (x, y, ux, uy) => { const a = 6 * k, b = 3 * k; return `M${n(x - a * ux - b * uy)} ${n(y - a * uy + b * ux)}L${n(x)} ${n(y)}L${n(x - a * ux + b * uy)} ${n(y - a * uy - b * ux)}`; };
    const thin = (d) => `<path d="${d}" fill="none" stroke="${T.ink2}" stroke-width="${n(1.1 * k)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const q = {
      k, T, view: [x0, y0, x1, y1],
      /** Words at x, y: at: start, middle or end; turn: degrees; strong: a name rather than a size. */
      text: (words, x, y, o = {}) => `<text x="${n(x)}" y="${n(y)}" font-size="${n(12 * k)}" class="${o.strong ? "name" : ""}" fill="${T.ink2}" text-anchor="${o.at || "middle"}" stroke="${T.panel}" stroke-width="${n(4 * k)}"${o.turn ? ` transform="rotate(${n(o.turn)} ${n(x)} ${n(y)})"` : ""}>${words}</text>`,
      /** A size's line, an arrow at each end. */
      dim: (xa, ya, xb, yb) => { const l = Math.hypot(xb - xa, yb - ya) || 1, ux = (xb - xa) / l, uy = (yb - ya) / l; return thin(`M${n(xa)} ${n(ya)}L${n(xb)} ${n(yb)}` + head(xb, yb, ux, uy) + head(xa, ya, -ux, -uy)); },
      /** Which way it points, in the corner, as on the Design tab's drawing. */
      forward: () => { const x = x1 - 9 * k, y = y0 + 13 * k; return q.text("forward", x - 18 * k, y + 4 * k, { at: "end" }) + thin(`M${n(x - 14 * k)} ${n(y)}L${n(x)} ${n(y)}` + head(x, y, 1, 0)); },
    };
    svg.innerHTML = paper(fine, T.paperFine) + paper(5 * fine, T.paperBold) + make(q);
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
