/*
 * Yagi Studio parts worker: makes the printed parts away from the page (maker.js), so nothing on it stops meanwhile. The page
 * hands it Manifold, the geometry library, once; then a design at a time: { id, design, opts }. It answers twice: with the parts
 * as they print, and then with the whole antenna put together, which takes as long again.
 */
(function () {
  "use strict";
  let wasm = null;
  const bytes = (r) => (r ? r.parts.flatMap((p) => [p.draw.pos.buffer, p.draw.nor.buffer, p.draw.edges.buffer].concat(p.mesh ? [p.mesh.v.buffer, p.mesh.i.buffer] : [])) : []);
  self.onmessage = async (ev) => {
    const m = ev.data;
    if (m.type === "start") {
      wasm = (async () => {
        const url = URL.createObjectURL(new Blob([m.code], { type: "text/javascript" }));
        const mod = await import(url);
        URL.revokeObjectURL(url);
        return mod.default({ wasmBinary: m.binary, locateFile: (f) => f });
      })();
      wasm.then(() => self.postMessage({ type: "ready" }), (e) => self.postMessage({ type: "unusable", error: String((e && e.message) || e) }));
      return;
    }
    const say = (type, body, give) => self.postMessage(Object.assign({ id: m.id, type }, body), Array.from(new Set(give || [])));
    try {
      const w = await wasm, t0 = performance.now(), made = self.YS.makeParts(w, m.design, m.opts);
      say("parts", { made, ms: performance.now() - t0 }, bytes(made));
      if (!m.together) return;
      let whole = null;
      try { whole = self.YS.assembleParts(w, m.design, m.opts); } catch (e) { whole = null; }      // the picture only: the files are already made
      say("whole", { whole }, bytes(whole));
    } catch (e) { say("failed", { error: String((e && e.message) || e) }); }
  };
})();
