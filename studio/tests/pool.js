/*
 * A pool of workers for the tests, as the page has (engine.js Pool): run(type, payload) does one of tasks.js's jobs in a worker
 * thread and gives its answer. close() ends them.
 *
 *     const { Pool, LIBS } = require("./pool"); const pool = new Pool(8);
 */
const { Worker, isMainThread, parentPort } = require("worker_threads"), path = require("path"), os = require("os");
const LIBS = ["solver", "crooked", "rf", "dipole", "braid", "tasks", "guide", "pole-socket", "mast-clamp", "pod-bee", "pod", "parts", "twobeam", "moxon", "corner", "loopyagi", "biquad", "hb9cv", "kindtune"];
for (const f of LIBS) require(path.join(__dirname, "..", "src", f + ".js"));

if (!isMainThread && parentPort) {
  parentPort.on("message", ({ id, type, payload }) => {
    try { parentPort.postMessage({ id, ok: true, result: globalThis.YS.dispatch(type, payload) }); } catch (e) { parentPort.postMessage({ id, ok: false, error: e.message }); }
  });
}

class Pool {
  constructor(n) {
    this.n = n || Math.max(1, Math.min(24, os.cpus().length - 2)); this.idle = []; this.queue = []; this.jobs = new Map(); this.seq = 0;
    this.all = Array.from({ length: this.n }, () => { const w = new Worker(__filename); w.on("message", (m) => { const j = this.jobs.get(m.id); this.jobs.delete(m.id); this.idle.push(w); if (m.ok) j.ok(m.result); else j.no(new Error(m.error)); this.pump(); }); w.on("error", (e) => { throw e; }); this.idle.push(w); return w; });
  }
  get batchCount() { return this.n; }
  run(type, payload) { return new Promise((ok, no) => { this.queue.push({ id: ++this.seq, type, payload, ok, no }); this.pump(); }); }
  pump() { while (this.idle.length && this.queue.length) { const w = this.idle.pop(), j = this.queue.shift(); this.jobs.set(j.id, j); w.postMessage({ id: j.id, type: j.type, payload: j.payload }); } }
  close() { return Promise.all(this.all.map((w) => w.terminate())); }
}
module.exports = { Pool, LIBS };
