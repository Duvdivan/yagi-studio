/*
 * Yagi Studio engine: a pool of workers, the optimiser that runs across them, and a link to a
 * NanoVNA over Web Serial. Falls back to the page's own thread where workers are blocked.
 */
(function (root) {
  "use strict";
  const YS = root.YS || (root.YS = {});

  /* The libraries each worker needs, and what makes it answer: the text of the page's own script tags (build.py). */
  const POOL_LIBS = ["solver", "crooked", "rf", "braid", "dipole", "tasks", "twobeam", "moxon", "corner", "loopyagi", "biquad", "hb9cv", "kindtune", "worker"];
  const PART_LIBS = ["solver", "crooked", "rf", "braid", "dipole", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "sleeve-parts", "twobeam", "twobeam-parts",
    "moxon", "moxon-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts", "biquad", "biquad-parts", "hb9cv", "hb9cv-parts", "maker", "hardware", "part-worker"];
  const workerSource = (names) => names.map((n) => document.getElementById("ys-lib-" + n).textContent).join("\n");

  /**
   * Makes printed parts in a worker of its own, so the page goes on answering meanwhile. One job at a time, and the latest wins: a
   * newer request drops one that's waiting, and a slow one under way is stopped, its worker with it. Where workers or modules in
   * them are blocked, the page makes them itself, as it always did.
   *   make(design, opts, { together, onWhole }) -> { made, ms }; onWhole(whole) follows when the antenna is put together (maker.js),
   *   or onWhole(null, true) if a newer request took its place first.
   */
  class PartsMaker {
    constructor() { this.seq = 0; this.now = null; this.worker = null; this.blocked = false; }

    start() {
      if (this.worker || this.blocked) return;
      try {
        const url = URL.createObjectURL(new Blob([workerSource(PART_LIBS)], { type: "text/javascript" })), w = new Worker(url);
        const bin = atob(document.getElementById("ys-manifold-wasm").textContent.trim()), binary = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) binary[i] = bin.charCodeAt(i);
        w.onmessage = (ev) => this.heard(ev.data);
        w.onerror = (ev) => { ev.preventDefault && ev.preventDefault(); this.giveUp(); };
        w.postMessage({ type: "start", code: document.getElementById("ys-manifold-js").textContent, binary }, [binary.buffer]);
        this.worker = w;
      } catch (e) { this.blocked = true; }
    }
    /** No worker can do it here: what was asked of it is done on the page. */
    giveUp() {
      this.blocked = true;
      if (this.worker) { this.worker.terminate(); this.worker = null; }
      const job = this.now;
      this.now = null;
      if (job) this.onPage(job);
    }
    heard(m) {
      if (m.type === "unusable") { this.giveUp(); return; }
      const job = this.now;
      if (!job || m.id !== job.id) return;
      if (m.type === "parts") { job.answered = true; job.resolve({ made: this.whole(m.made), ms: m.ms }); if (!job.o.together) this.now = null; }
      if (m.type === "failed") { this.now = null; job.reject(new Error(m.error)); }
      if (m.type === "whole") { this.now = null; if (job.o.onWhole) job.o.onWhole(m.whole); }
    }
    /** The parts as the page knows them: each mesh able to write out its triangles, for a file. */
    whole(made) { made.parts.forEach((p) => { p.mesh = YS.meshOf(p.mesh.v, p.mesh.i); }); return made; }

    make(design, opts, o = {}) {
      const id = ++this.seq, was = this.now;
      if (was) {
        // an answer nobody wants any more: a worker can't be interrupted, so it's stopped and another started
        this.now = null;
        if (!was.answered) was.reject(Object.assign(new Error("A newer request took its place."), { stale: true }));
        else if (was.o.onWhole) was.o.onWhole(null, true);
        if (this.worker) { this.worker.terminate(); this.worker = null; }
      }
      this.start();
      return new Promise((resolve, reject) => {
        const job = { id, design: JSON.parse(JSON.stringify(design)), opts, o, resolve, reject };
        this.now = job;
        if (this.worker) this.worker.postMessage({ id, design: job.design, opts, together: !!o.together });
        else { this.now = null; this.onPage(job); }
      });
    }
    async onPage(job) {
      try {
        const wasm = await YS.loadManifold();
        await new Promise((r) => setTimeout(r, 30));        // let the page say it's working first
        if (job.id !== this.seq) throw Object.assign(new Error("A newer request took its place."), { stale: true });
        const t0 = performance.now(), made = YS.makeParts(wasm, job.design, job.opts);
        job.resolve({ made: this.whole(made), ms: performance.now() - t0 });
        if (!job.o.together || !job.o.onWhole) return;
        await new Promise((r) => setTimeout(r, 60));
        if (job.id === this.seq) { let w = null; try { w = YS.assembleParts(wasm, job.design, job.opts); } catch (e) { w = null; } job.o.onWhole(w); }
      } catch (e) { job.reject(e); }
    }
  }

  class Pool {
    constructor(source) {
      this.workers = [];
      this.seq = 1;
      this.queue = [];
      this.pending = new Map();
      // two at the least, however few cores there are: one is kept clear for the screens, so the long jobs need another
      const hc = navigator.hardwareConcurrency || 4;
      const want = Math.max(2, Math.min(hc - 1, 24));
      try {
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        for (let i = 0; i < want; i++) {
          const w = new Worker(url);
          const slot = { w, busy: false, job: null, heard: false, own: [], ui: i < Math.max(1, Math.min(3, Math.floor(want / 4))) };
          w.onmessage = (ev) => this.done(slot, ev.data);
          w.onerror = (ev) => this.fail(slot, ev);
          w.postMessage({ id: 0, type: "ping" });
          this.workers.push(slot);
        }
      } catch (e) {
        this.workers = [];
      }
    }

    get threads() { return Math.max(1, this.workers.length); }
    /** How many workers the long jobs have. */
    get batchCount() { return Math.max(1, this.workers.filter((s) => !s.ui).length); }

    settle(id, ok, value) {
      const p = this.pending.get(id);
      this.pending.delete(id);
      if (p) { if (ok) p.resolve(value); else p.reject(value); }
    }

    done(slot, msg) {
      slot.heard = true;
      if (msg.id === 0) return;                 // the ping: it's alive, and may already be at work
      slot.busy = false; slot.job = null;
      this.settle(msg.id, msg.ok, msg.ok ? msg.result : new Error(msg.error));
      this.pump();
    }

    fail(slot, ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      const job = slot.job;
      slot.busy = false; slot.job = null;
      // a task that brings its worker down takes its answer with it: report rather than hang
      if (slot.heard) { if (job) this.settle(job.id, false, new Error((ev && ev.message) || "part of the app stopped working.")); } else this.drop(slot, job);
      this.pump();
    }

    /**
     * A worker that has never answered isn't going to: where a page's content policy blocks workers, making one succeeds and it
     * then dies without a word. Its work goes to the others, or to the page when there are none.
     */
    drop(slot, job) {
      this.workers = this.workers.filter((s) => s !== slot);
      slot.w.terminate();
      const own = slot.own.splice(0);
      if (job) (job.own ? own : this.queue).unshift(job);
      if (this.workers.length) own.forEach((j) => this.settle(j.id, true, true));       // the same was sent to each of the others
      else own.concat(this.queue.splice(0)).forEach((j) => this.onPage(j));
    }

    /** No workers here: on the page, a task at a time, letting it draw in between. */
    onPage(job) {
      setTimeout(() => { try { this.settle(job.id, true, YS.dispatch(job.type, job.payload)); } catch (e) { this.settle(job.id, false, e); } }, 0);
    }

    pump() {
      const anyUi = this.workers.some((s) => s.ui), anyBatch = this.workers.some((s) => !s.ui);
      for (const slot of this.workers) {
        if (slot.busy) continue;
        let job = slot.own.shift();
        if (!job) {
          const i = this.queue.findIndex((j) => (j.lane === "ui" ? slot.ui || !anyUi : !slot.ui || !anyBatch));
          if (i >= 0) job = this.queue.splice(i, 1)[0];
        }
        if (!job) continue;
        slot.busy = true; slot.job = job;
        slot.w.postMessage({ id: job.id, type: job.type, payload: job.payload });
      }
    }

    /** Runs a task. lane "ui" keeps interactive work clear of long batch jobs. */
    run(type, payload, lane) {
      return new Promise((resolve, reject) => {
        const id = this.seq++, job = { id, type, payload, lane: lane || "batch" };
        this.pending.set(id, { resolve, reject });
        if (!this.workers.length) { this.onPage(job); return; }
        this.queue.push(job);
        this.pump();
      });
    }

    /** Sends a task to every worker: used to hand each the optimiser's context. */
    broadcast(type, payload) {
      if (!this.workers.length) return this.run(type, payload);
      return Promise.all(this.workers.map((slot) => new Promise((resolve, reject) => {
        const id = this.seq++;
        this.pending.set(id, { resolve, reject });
        slot.own.push({ id, type, payload, own: true });
      })).concat(this.pump() || []));
    }

    /** One sweep, split between the interactive workers. */
    async sweep(solver, freqs, quality) {
      const uiCount = this.workers.filter((s) => s.ui).length || 1;
      if (uiCount < 2 || freqs.length < 12) return this.run("sweep", { solver, freqs, quality, level: 0 }, "ui");
      const size = Math.ceil(freqs.length / uiCount), parts = [];
      for (let i = 0; i < freqs.length; i += size) parts.push(freqs.slice(i, i + size));
      const res = await Promise.all(parts.map((f) => this.run("sweep", { solver, freqs: f, quality, level: 0 }, "ui")));
      return res.flat();
    }
  }

  /* ---------- optimiser: self-adapting differential evolution, then a local polish ---------- */
  const BAND_STEP = 0.008;    // the widest gap between the frequencies a design is judged at, as a part of the target
  /** Evenly from a to b, b left out: no further apart than BAND_STEP, and one between at least. */
  const between = (a, b, f0, least) => { const n = Math.max(least, Math.ceil((b - a) / (BAND_STEP * f0) - 1e-9)); return Array.from({ length: n }, (_, i) => a + (b - a) * i / n); };
  /**
   * Where a design is judged: the band's ends, the target, and enough between that no hump of SWR hides there. Five points did for
   * 14 MHz at 910; across the 70 cm band the optimiser hid SWR 1.83 between two of them, under a limit of 1.5.
   */
  function bandFreqs(band, f0) {
    const [a, b] = band, ends = [a, f0, b].sort((p, q) => p - q);
    const fs = between(ends[0], ends[1], f0, 2).concat(between(ends[1], ends[2], f0, 2), [ends[2]]);
    return fs.filter((f, i) => i === 0 || f - fs[i - 1] > 1e-6);
  }

  /* How far past each end of the band the SWR and F/B limits still hold, as a part of the target frequency: room for a build
     that comes out a little off the model, which a driven element trimmed on a VNA can't fully take back, as it moves the SWR's
     valley but not the F/B. Without it the search spends every bit of margin on gain and leaves the limits on a knife edge. */
  const MARGIN = 0.005;
  const marginFor = (f0) => Math.round(MARGIN * f0 * 10) / 10;
  /** The frequencies just outside the band where the limits must still hold: one each side, or more over a wide margin. */
  function wideFreqs(goals, f0) {
    const m = goals.margin === undefined || goals.margin === null ? marginFor(f0) : goals.margin, [a, b] = goals.band;
    return m > 0 ? between(a - m, a, f0, 1).concat(between(-(b + m), -b, f0, 1).map((f) => -f)) : [];
  }

  function makeContext(design, goals) {
    const solver = YS.toSolver(design);
    const lam = 299792.458 / design.f0;
    const sorted = design.elements.slice().sort((a, b) => a.x - b.x);
    const near = goals.range === "near";
    const vars = [];
    sorted.forEach((e, i) => {
      const lock = (goals.locks && goals.locks[e.id]) || {};
      if (!lock.L && goals.changeLengths !== false) {
        const wide = e.type === "reflector" ? [0.44, 0.58] : e.type === "driven" ? [0.38, 0.54] : [0.34, 0.52];
        const lo = near ? e.L * 0.92 : wide[0] * lam, hi = near ? e.L * 1.08 : wide[1] * lam;
        vars.push({ kind: "L", i, lo: Math.min(lo, e.L), hi: Math.max(hi, e.L) });
      }
      if (i + 1 < sorted.length && !lock.x && goals.changeSpacing !== false) {
        const gap = sorted[i + 1].x - e.x;
        const lo = near ? gap * 0.7 : goals.minGap, hi = near ? gap * 1.3 : 0.65 * lam;
        vars.push({ kind: "s", i, lo: Math.max(goals.minGap, Math.min(lo, gap)), hi: Math.max(hi, gap) });
      }
    });
    return {
      base: solver,
      vars,
      freqs: bandFreqs(goals.band, design.f0),
      wide: wideFreqs(goals, design.f0),
      goals: { band: goals.band.slice(), fbMin: goals.fbMin, swrMax: goals.swrMax, fbWeight: 0.15, swrWeight: 3, gainWeight: 1,
        boomMax: goals.boomMax || 0, boomFixed: goals.boomFixed || 0, minGap: goals.minGap,
        lam, favor: goals.favor || "gain", gainMin: goals.gainMin || 0, gainMax: goals.gainMax || 0 },
      counts: YS.buildWires(solver, { quality: "draft" }).map((w) => w.m),
    };
  }

  /** Puts a solver result back into a copy of the design, rounded to what a person can cut. */
  function applyToDesign(design, solver) {
    const sorted = design.elements.slice().sort((a, b) => a.x - b.x);
    const copy = JSON.parse(JSON.stringify(design));
    const byId = new Map(copy.elements.map((e) => [e.id, e]));
    solver.elements.forEach((e, i) => {
      const t = byId.get(sorted[i].id);
      t.L = Math.round(e.L * 10) / 10;
      t.x = Math.round((e.x - solver.elements[0].x) * 10) / 10;
    });
    copy.elements.sort((a, b) => a.x - b.x);
    return copy;
  }

  async function evaluate(pool, vectors, chunks) {
    const size = Math.ceil(vectors.length / chunks), parts = [];
    for (let i = 0; i < vectors.length; i += size) parts.push(vectors.slice(i, i + size));
    const res = await Promise.all(parts.map((p) => pool.run("evalVectors", { vectors: p })));
    return res.flat();
  }

  /**
   * Runs differential evolution (jDE: Brest et al., IEEE Trans. EC 10, 2006) across the pool.
   * hooks: { onProgress({ gen, gens, evals, best, history, solver }), cancelled() }
   */
  async function optimise(pool, design, goals, effort, hooks) {
    const ctx = makeContext(design, goals);
    const D = ctx.vars.length;
    if (!D) throw new Error("Nothing is free to change. Unlock some rods, or allow lengths or spacing.");
    // gaps that are held, with the others at their least, have to fit the boom: it squeezed the free ones under the least instead
    const at = ctx.base.elements, free = new Set(ctx.vars.filter((v) => v.kind === "s").map((v) => v.i)), most = goals.boomFixed || goals.boomMax || 0;
    const least = at.slice(1).reduce((sum, e, i) => sum + (free.has(i) ? goals.minGap : e.x - at[i].x), 0);
    if (most && free.size && least > most + 0.5) throw new Error(`Those gaps don't fit a ${most.toFixed(0)} mm boom: the ones you've held, and ${goals.minGap} mm for each of the others, come to ${least.toFixed(0)} mm. Free a gap, or allow a longer boom.`);
    await pool.broadcast("setContext", ctx);
    const r = YS.rng(goals.seed || (Date.now() & 0xffff));
    const NP = Math.max(24, Math.min(90, 6 * D));
    const gens = effort.gens;
    const clamp = (v, j) => Math.min(ctx.vars[j].hi, Math.max(ctx.vars[j].lo, v));
    // where the design stands now, as a starting vector
    const sorted = ctx.base.elements;
    const start = ctx.vars.map((va) => (va.kind === "L" ? sorted[va.i].L : sorted[va.i + 1].x - sorted[va.i].x));
    const pop = [start.slice()], F = [0.6], CR = [0.9];
    for (let i = 1; i < NP; i++) {
      // half close to the design, half anywhere in range
      pop.push(ctx.vars.map((va, j) => (i % 2 ? clamp(start[j] + (va.hi - va.lo) * 0.08 * r.normal(), j) : va.lo + r() * (va.hi - va.lo))));
      F.push(0.3 + r() * 0.6); CR.push(r());
    }
    const chunks = Math.max(1, Math.min(pool.batchCount, Math.ceil(NP / 6)));
    let scores = await evaluate(pool, pop, chunks);
    let evals = NP, bestI = 0;
    scores.forEach((s, i) => { if (s.cost < scores[bestI].cost) bestI = i; });
    const history = [[0, scores[bestI].worstGain]];
    let lastReport = 0, stall = 0, lastBest = scores[bestI].cost;
    for (let g = 1; g <= gens; g++) {
      if (hooks.cancelled && hooks.cancelled()) break;
      const Fn = [], CRn = [], trial = [];
      for (let i = 0; i < NP; i++) {
        const f = r() < 0.1 ? 0.2 + r() * 0.8 : F[i], cr = r() < 0.1 ? r() : CR[i];
        Fn.push(f); CRn.push(cr);
        let a, b;
        do { a = Math.floor(r() * NP); } while (a === i);
        do { b = Math.floor(r() * NP); } while (b === i || b === a);
        const jr = Math.floor(r() * D), t = pop[i].slice();
        for (let j = 0; j < D; j++) {
          if (r() < cr || j === jr) t[j] = clamp(pop[i][j] + f * (pop[bestI][j] - pop[i][j]) + f * (pop[a][j] - pop[b][j]), j);
        }
        trial.push(t);
      }
      const ts = await evaluate(pool, trial, chunks);
      evals += NP;
      for (let i = 0; i < NP; i++) {
        if (ts[i].cost <= scores[i].cost) { pop[i] = trial[i]; scores[i] = ts[i]; F[i] = Fn[i]; CR[i] = CRn[i]; }
        if (scores[i].cost < scores[bestI].cost) bestI = i;
      }
      history.push([evals, scores[bestI].worstGain]);
      stall = scores[bestI].cost < lastBest - 1e-3 ? 0 : stall + 1;
      lastBest = Math.min(lastBest, scores[bestI].cost);
      const now = performance.now();
      if (now - lastReport > 90 && hooks.onProgress) {
        lastReport = now;
        hooks.onProgress({ gen: g, gens, evals, best: scores[bestI], history, solver: YS.applyVector(ctx, pop[bestI]) });
      }
      if (stall > effort.patience) break;
    }
    if (hooks.onProgress) hooks.onProgress({ gen: gens, gens, evals, best: scores[bestI], history, solver: YS.applyVector(ctx, pop[bestI]), polishing: true });
    // finish at higher quality, from the best found
    const pol = await pool.run("polish", { ctx, x0: pop[bestI], maxEval: effort.polish });
    return { design: applyToDesign(design, pol.solver), parts: pol.parts, evals, history };
  }

  /**
   * The best one mix of rods and boom can do over the band. template.settings carries a design's model settings across.
   * With top, boom is only where it starts from, and it's free to settle anywhere up to top.
   */
  async function boomRun(pool, template, goals, n, boom, gens, hooks, top) {
    const start = YS.startingDesign(template.f0, n, template.d, template.material, template.driven);
    const span = YS.boomLength(start), k = boom / span;
    start.elements.forEach((e) => { e.x = Math.round(e.x * k * 10) / 10; });
    Object.assign(start, template.settings || {});
    start.band = goals.band;
    start.gap = template.gap;
    const res = await optimise(pool, start, Object.assign({}, goals, { boomFixed: top ? 0 : boom, boomMax: top || 0, range: "wide" }), { gens, patience: 30, polish: 80 }, { cancelled: hooks.cancelled });
    // swr and fb are the worst across the band and its margin, as those are what the limits hold to
    return { rods: n, boom: top ? YS.boomLength(res.design) : boom, gain: res.parts.worstGain, swr: res.parts.limitSwr, fb: res.parts.limitFb, cost: res.parts.cost, design: res.design };
  }

  /** The best gain each (rods, boom) pair can hold over the band: for picking the shortest boom. */
  async function exploreBooms(pool, template, goals, grid, hooks) {
    const out = [];
    const total = grid.rods.length * grid.booms.length;
    let done = 0;
    for (const n of grid.rods) {
      for (const boom of grid.booms) {
        if (hooks.cancelled && hooks.cancelled()) return out;
        const lam = 299792.458 / template.f0;
        // too many rods for too short a boom can't be built
        if (boom / (n - 1) < 0.04 * lam) { done++; continue; }
        out.push(await boomRun(pool, template, goals, n, boom, grid.gens, hooks));
        done++;
        if (hooks.onProgress) hooks.onProgress({ done, total, results: out });
      }
    }
    return out;
  }

  /* The worst gain across a 1.5% band that each rod count tops out at, dBd, with SWR under 1.5 and F/B over 15 dB. Measured up to 12
     rods; a rough guide for where to start looking, not a limit, so it's given FIND_SLACK of room for narrower bands and looser limits. */
  const GAIN_TOPS = { 3: 6, 4: 7.9, 5: 9.2, 6: 10.2, 7: 11.2, 8: 11.8, 9: 12.3, 10: 12.7, 11: 13, 12: 13.3, 13: 13.6, 14: 13.9, 15: 14.1, 16: 14.3 };
  const FIND_SLACK = 1;       // dB
  const FIND_RODS = 16;       // the most rods it tries: the time grows quickly past this
  const FIND_ROWS = 3;        // how many rod counts it offers
  const FIND_MARGIN = 0.02;   // dB over the target, as rounding lengths to 0.1 mm can cost a little
  const FIND_GENS = 90;       // the optimiser's generations per try, as in Which boom?
  const FAVOR_STARTS = 2;     // tries per rod count when favouring SWR or F/B, as those have narrower optima than gain
  const FAVOR_RISE = 0.3;     // dB the favoured figure must improve for another rod to be worth a row

  /**
   * The shortest booms that hold a gain across the band: one answer per rod count, from the fewest rods
   * that reach it, because more rods buy a shorter boom. Gain climbs with boom only up to about 0.3 of a wavelength
   * between rods, then falls, so this walks along the boom until it brackets the target or passes the top, and
   * then closes in by interpolating. It stops once another rod no longer shortens the boom.
   * Returns { rows, best, tooHigh }: best is the closest try that held the limits, for when no row reaches it.
   */
  async function findForGain(pool, template, goals, target, hooks) {
    if (goals.favor && goals.favor !== "gain") return findFavoured(pool, template, goals, target, hooks);
    const lam = 299792.458 / template.f0, rows = [];
    const cancelled = () => hooks.cancelled && hooks.cancelled();
    const held = (r) => r.swr <= goals.swrMax + 0.01 && r.fb >= goals.fbMin - 0.1;
    const meets = (r) => held(r) && r.gain >= target + FIND_MARGIN;
    if (target > GAIN_TOPS[FIND_RODS] + FIND_SLACK) return { rows, best: null, tooHigh: FIND_RODS };
    let best = null, tries = 0;
    const run = async (n, boom) => {
      const r = await boomRun(pool, template, goals, n, Math.round(boom), FIND_GENS, hooks);
      tries++;
      if (held(r) && (!best || r.gain > best.gain)) best = r;
      if (hooks.onProgress) hooks.onProgress({ tries, last: r, rows });
      return r;
    };

    async function shortestFor(n, longerRow) {
      const floor = Math.max(0.1 * lam, goals.minGap) * (n - 1), ceil = 0.4 * lam * (n - 1);
      let boom = Math.min(ceil, Math.max(floor, longerRow ? longerRow.boom * 0.9 : 0.22 * lam * (n - 1)));
      let ok = null, short = null;
      // find a boom that does it, and one just too short
      for (;;) {
        if (cancelled()) return ok;
        const r = await run(n, boom);
        if (meets(r)) {
          ok = r;
          if (boom <= floor || short) break;
          boom = Math.max(floor, boom / 1.25);
        } else {
          if (short && !ok && r.gain < short.gain - 0.1) return null;     // past the top
          short = r;
          if (ok) break;
          if (boom >= ceil) return null;
          boom = Math.min(ceil, boom * 1.25);
        }
      }
      // close in. The middle half of the gap, in case the two are near level or the limits are what stopped it
      for (let i = 0; i < 3 && short && ok.boom - short.boom > 0.02 * ok.boom && ok.gain - target > 0.05; i++) {
        if (cancelled()) break;
        const rise = ok.gain - short.gain, at = rise > 0.02 ? (target + FIND_MARGIN - short.gain) / rise : 0.5;
        const r = await run(n, short.boom + (ok.boom - short.boom) * Math.min(0.75, Math.max(0.25, at)));
        if (meets(r)) ok = r; else short = r;
      }
      return ok;
    }

    let n = 3;
    while (n < FIND_RODS && GAIN_TOPS[n] + FIND_SLACK < target) n++;
    for (; n <= FIND_RODS && rows.length < FIND_ROWS && !cancelled(); n++) {
      const prior = rows[rows.length - 1];
      const row = await shortestFor(n, prior);
      if (!row) { if (prior) break; continue; }
      if (prior && row.boom > 0.97 * prior.boom) break;
      rows.push(row);
      if (hooks.onProgress) hooks.onProgress({ tries, last: row, rows });
    }
    return { rows, best, tooHigh: 0 };
  }

  /**
   * With the gain settled, the best SWR, F/B or both that each rod count can do: goals.favor is "swr", "fb" or "both".
   * The boom is free here, up to goals.boomTop if that's set, because it's what pays for them. From the fewest
   * rods that hold the gain, up to where another rod no longer helps. Returns the same as findForGain.
   */
  async function findFavoured(pool, template, goals, target, hooks) {
    const lam = 299792.458 / template.f0, rows = [];
    const cancelled = () => hooks.cancelled && hooks.cancelled();
    if (target > GAIN_TOPS[FIND_RODS] + FIND_SLACK) return { rows, best: null, tooHigh: FIND_RODS };
    const aim = Object.assign({}, goals, { gainMin: target + FIND_MARGIN });
    const held = (r) => r.swr <= goals.swrMax + 0.01 && r.fb >= goals.fbMin - 0.1 && (!goals.gainMax || r.gain <= goals.gainMax + FIND_MARGIN);
    let best = null, tries = 0;
    let n = 3;
    while (n < FIND_RODS && GAIN_TOPS[n] + FIND_SLACK < target) n++;
    for (; n <= FIND_RODS && rows.length < FIND_ROWS && !cancelled(); n++) {
      const top = Math.min(goals.boomTop || Infinity, 0.4 * lam * (n - 1));
      if (top < goals.minGap * (n - 1)) break;      // no room for this many rods, or for any more
      let row = null;
      for (let i = 0; i < FAVOR_STARTS && !cancelled(); i++) {
        const from = Math.min(top, (i ? 0.2 : 0.3) * lam * (n - 1));
        const r = await boomRun(pool, template, Object.assign({}, aim, { seed: (goals.seed || 7) + i }), n, Math.round(from), FIND_GENS, hooks, top);
        tries++;
        if (held(r) && (!best || r.gain > best.gain)) best = r;
        if (held(r) && r.gain >= target + FIND_MARGIN - 0.005 && (!row || r.cost < row.cost)) row = r;
        if (hooks.onProgress) hooks.onProgress({ tries, last: r, rows });
      }
      const prior = rows[rows.length - 1];
      if (!row) { if (prior) break; continue; }
      if (prior && row.cost > prior.cost - FAVOR_RISE) break;
      rows.push(row);
      if (hooks.onProgress) hooks.onProgress({ tries, last: row, rows });
    }
    return { rows, best, tooHigh: 0 };
  }

  /* ---------- NanoVNA over Web Serial ---------- */
  /**
   * The NanoVNA's USB port is a plain text console: "scan start stop points 3" answers with lines of
   * frequency, S11 real and S11 imaginary, then the "ch>" prompt. Older firmware has no scan, so it
   * falls back to "sweep", "frequencies" and "data 0". In the scan mask, 1 asks for frequency and 2
   * for S11 (NanoVNA-D main.c). Works on a real unit through the Android app (the owner's NanoVNA-H, hardware 3.7_ZK); in a
   * browser's Web Serial it has only met a stand-in for the port.
   */
  class NanoVNA {
    static supported() { return "serial" in navigator; }

    async connect() {
      this.port = await navigator.serial.requestPort({});
      await this.port.open({ baudRate: 115200 });
      this.writer = this.port.writable.getWriter();
      this.reader = this.port.readable.getReader();
      this.buffer = "";
      this.listen();
      await this.command("", 800);  // clears anything half typed
    }

    /** One reader for the life of the link, so a slow answer can't lose bytes to the next command. */
    async listen() {
      const decoder = new TextDecoder();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          this.buffer += decoder.decode(value, { stream: true });
        }
      } catch (e) { /* the port closed */ }
    }

    async command(cmd, timeoutMs) {
      this.buffer = "";
      await this.writer.write(new TextEncoder().encode(cmd + "\r"));
      const deadline = performance.now() + (timeoutMs || 3000);
      while (performance.now() < deadline && !this.buffer.includes("ch>")) {
        await new Promise((r) => setTimeout(r, 15));
      }
      return this.buffer;
    }

    /** One sweep of S11: [{ f (MHz), g: [re, im] }]. */
    async scan(startMHz, stopMHz, points) {
      const a = Math.round(startMHz * 1e6), b = Math.round(stopMHz * 1e6);
      const txt = await this.command(`scan ${a} ${b} ${points} 3`, 15000);
      const rows = NanoVNA.parseScan(txt);
      if (rows.length >= points * 0.8) { await this.command("resume", 800); return rows; }
      // older firmware: set the sweep, let it run once, then read it back
      await this.command(`sweep ${a} ${b} ${points}`, 5000);
      await this.command("resume", 800);
      await new Promise((r) => setTimeout(r, 2500));
      await this.command("pause", 800);
      const fs = (await this.command("frequencies", 5000)).split(/\r?\n/).map(Number).filter((v) => v > 1000);
      const ds = (await this.command("data 0", 5000)).split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).filter((v) => v.length === 2 && !v.some(isNaN));
      await this.command("resume", 800);
      return fs.slice(0, ds.length).map((f, i) => ({ f: f / 1e6, g: ds[i] }));
    }

    static parseScan(txt) {
      const rows = [];
      for (const l of txt.split(/\r?\n/)) {
        const v = l.trim().split(/\s+/).map(Number);
        if (v.length >= 3 && !v.some(isNaN) && v[0] > 1000) rows.push({ f: v[0] / 1e6, g: [v[1], v[2]] });
      }
      return rows;
    }

    async close() {
      try { await this.reader.cancel(); this.reader.releaseLock(); this.writer.releaseLock(); await this.port.close(); } catch (e) { /* already gone */ }
    }
  }

  Object.assign(YS, { Pool, PartsMaker, workerSource: () => workerSource(POOL_LIBS), optimise, exploreBooms, findForGain, GAIN_TOPS, applyToDesign, makeContext, bandFreqs, marginFor, NanoVNA });
})(typeof globalThis !== "undefined" ? globalThis : this);
