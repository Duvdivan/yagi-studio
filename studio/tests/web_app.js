/*
 * The installable web app, in the two browser engines this PC can run. Chrome: that it installs, opens with
 * no network, and takes a new build. WebKit (Safari's engine, standing in for an iPhone and an iPad): that
 * the solver agrees, and that saving, loading and the screen work as they should on Apple's devices.
 *
 * It isn't an iPad: WebKit here doesn't have iOS's share sheet or home screen. Those need the real thing.
 *
 *     python build.py
 *     cd dist/web; python -m http.server 8765 --bind 127.0.0.1
 *     node tests/web_app.js chrome      # edits dist/web to stand in for a new build: run build.py after it
 *     node tests/web_app.js webkit
 *
 * It needs playwright-core and, for webkit, `npx playwright-core install webkit`.
 */
const { chromium, webkit, devices } = require("playwright-core");
const OUT = require("path").join(require("os").tmpdir(), "duvyagi-web") + "/";
require("fs").mkdirSync(OUT, { recursive: true });
const URL_ = "http://localhost:8765/";
const results = [];
const ok = (name, pass, detail) => { results.push(pass); console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail !== undefined ? ": " + detail : ""}`); };
// the default design's SWR at 910.5 MHz: the DuvYagi as built, at its design lengths (the first prototype's was 1.25)
const DEFAULT_SWR = 1.092;
const atTarget = (p) => p.evaluate(() => { const S = YS.app.S, d = S.design; const r = S.rows.reduce((a, b) => (Math.abs(b.f - d.f0) < Math.abs(a.f - d.f0) ? b : a)); return r.swr; });

async function chrome() {
  // a persistent profile, because Chrome won't install from an incognito window
  const profile = require("fs").mkdtempSync(require("os").tmpdir() + "/duv-web-");
  const launch = () => chromium.launchPersistentContext(profile, { channel: "chrome", headless: true, viewport: { width: 412, height: 915 }, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  let ctx = await launch();
  let browser = ctx;
  let p = await ctx.newPage();
  const missing = [];
  const watch = (page) => page.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("/api/ping")) missing.push(`${r.status()} ${r.url()}`); });
  watch(p);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(URL_);
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => {});
  ok("the service worker takes over", await p.evaluate(() => !!navigator.serviceWorker.controller));
  const cached = await p.evaluate(async () => { const n = (await caches.keys())[0]; return (await (await caches.open(n)).keys()).map((r) => r.url.split("/").pop()); });
  const photos = require("fs").readdirSync(require("path").join(__dirname, "..", "src", "quick"));      // Quick Build's, stored for offline use too
  ok("every file is stored", cached.length === 21 + photos.length && cached.includes("index.html") && cached.includes("ibm-plex-sans.woff2") && photos.every((f) => cached.includes(f)), `${cached.length} files, ${photos.length} of them Quick Build's photos`);
  const cdp = await ctx.newCDPSession(p);
  const inst = await cdp.send("Page.getInstallabilityErrors").catch((e) => ({ installabilityErrors: [{ errorId: e.message }] }));
  ok("Chrome finds it installable", inst.installabilityErrors.length === 0, JSON.stringify(inst.installabilityErrors));
  const man = await cdp.send("Page.getAppManifest");
  ok("the manifest reads without errors", man.errors.length === 0 && man.url.endsWith("manifest.webmanifest"), JSON.stringify(man.errors));

  await ctx.setOffline(true);
  await p.reload();
  await p.waitForTimeout(1500);
  await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length && YS.app.S.solvedQuality === YS.app.S.quality, null, { timeout: 30000 });
  const swr = await atTarget(p);
  ok("with no network it opens and solves in its workers", Math.abs(swr - DEFAULT_SWR) < 0.02, `SWR ${swr.toFixed(3)}, ${await p.evaluate(() => YS.app.pool.threads)} threads`);
  ok("and its fonts come from the device", await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check("14px 'IBM Plex Sans'") && [...document.fonts].some((f) => f.status === "loaded"); }));
  await p.goto(URL_ + "#tune");
  await p.waitForTimeout(800);
  ok("a deep link opens offline too", await p.evaluate(() => YS.app.S.view === "tune"));
  ok("nothing is missing", missing.length === 0, missing.join(" "));
  await ctx.close();

  /* a new build: the next opening fetches it, and the one after shows it */
  const fs = require("fs"), WEB = require("path").join(__dirname, "..", "dist", "web") + "/";
  // closed offline, and opened again with a network, once there's a new build
  ctx = await launch();
  browser = ctx;
  p = await ctx.newPage();
  const oldCache = "the build before";
  fs.writeFileSync(WEB + "index.html", fs.readFileSync(WEB + "index.html", "utf8").replace("</body>", "<i id=marker></i></body>"));
  fs.writeFileSync(WEB + "sw.js", fs.readFileSync(WEB + "sw.js", "utf8").replace(/const VERSION = "[^"]+"/, 'const VERSION = "test-update"'));
  await p.goto(URL_);
  // polled from here, so that nothing but the app's own look on opening can make this pass
  const t0 = Date.now();
  let keys = [];
  while (Date.now() - t0 < 30000) {
    keys = await p.evaluate(() => caches.keys());
    if (keys.join() === "yagi-studio-test-update") break;
    await p.waitForTimeout(250);
  }
  console.log(`      found after ${Date.now() - t0} ms`);
  ok("a new build replaces the stored copy", keys.join() === "yagi-studio-test-update", keys.join());
  await p.reload();
  await p.waitForTimeout(800);
  ok("and shows at the next opening", !!(await p.$("#marker")));
  ok("no page errors in Chrome", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

/* An iPhone's share sheet opens only straight after a tap, so a file that took longer to make asks for another. In Chrome, saying
   it's an iPhone, its share sheet played by the test. */
async function lateTap() {
  const b = await chromium.launch({ channel: "chrome", headless: true }), { defaultBrowserType, ...phone } = devices["iPhone 13"], ctx = await b.newContext(phone), p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__tries = [];
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__tries.push(d.files[0].name); if (window.__tries.length === 1) { const e = new Error("no tap"); e.name = "NotAllowedError"; throw e; } };
    try { localStorage.setItem("yagi-studio-v1", JSON.stringify({ radioAsked: true, quickSeen: true })); } catch (e) { /* the welcome, then */ }
  });
  await p.goto(URL_); await p.waitForFunction(() => window.YS && YS.app && YS.app.S && YS.app.S.rows, null, { timeout: 30000 });
  const done = p.evaluate(() => YS.app.download("boom.stl", "solid x\nendsolid x\n", "model/stl"));
  await p.waitForSelector("#again-go", { timeout: 5000 }).catch(() => {});
  ok("iPhone: a file ready long after the tap asks for another", await p.evaluate(() => (document.querySelector("#again-name") || {}).textContent) === "boom.stl");
  await p.click("#again-go"); await done;
  ok("iPhone: and that tap saves it", (await p.evaluate(() => window.__tries.length)) === 2 && !(await p.$("#again-go")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForSelector("#p-fit");
  ok("iPhone: a box that takes a minus has a keyboard with one", (await p.evaluate(() => document.querySelector("#p-fit").inputMode + " " + document.querySelector("#p-bed-x, #p-bed").inputMode).catch((e) => e.message)).startsWith("text"));
  await b.close();
}

async function ios(name, device) {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ ...device, serviceWorkers: "block" });
  // this WebKit runs on Windows and says so: stand in what an iPad reports about itself
  if (name === "ipad") await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
    Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
  });
  await ctx.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = (d) => !!(d && d.files);
    navigator.share = async (d) => { window.__shared.push({ name: d.files[0].name, size: d.files[0].size }); };
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(URL_);
  await p.waitForTimeout(2000);
  ok(`${name}: recognised as Apple's`, await p.evaluate(() => window.ysWeb.ios));
  ok(`${name}: focusing a field won't zoom the page`, (await p.getAttribute('meta[name="viewport"]', "content")).includes("maximum-scale=1"));
  ok(`${name}: says how to install`, /Add to Home Screen/.test(await p.textContent(".install-hint").catch(() => "")));
  await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length && YS.app.S.solvedQuality === YS.app.S.quality, null, { timeout: 60000 });
  const swr = await atTarget(p);
  ok(`${name}: the solver gives the same answer in WebKit`, Math.abs(swr - DEFAULT_SWR) < 0.02, `SWR ${swr.toFixed(3)}, ${await p.evaluate(() => YS.app.pool.threads)} threads`);
  const clipped = await p.evaluate(() => {
    const c = document.createElement("canvas").getContext("2d");
    return [...document.querySelectorAll(".rods input.num")].filter((e) => e.offsetParent).map((e) => {
      const st = getComputedStyle(e);
      c.font = `${st.fontSize} ${st.fontFamily}`;
      return { v: e.value, text: Math.ceil(c.measureText(e.value).width), room: e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight), sw: e.scrollWidth, cw: e.clientWidth };
    }).filter((q) => q.text > q.room);
  });
  ok(`${name}: the rods table's numbers aren't clipped`, clipped.length === 0, JSON.stringify(clipped));
  ok(`${name}: nothing runs off the side`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await p.evaluate(() => `${document.documentElement.scrollWidth} in ${innerWidth}`));
  await p.screenshot({ path: `${OUT}${name}-design.png` });

  await p.click("[data-hint-close]");
  ok(`${name}: the hint stays closed`, await (async () => { await p.reload(); await p.waitForTimeout(1500); return !(await p.$(".install-hint")); })());

  /* a bend, which goes through the general solver */
  await p.click("#bend-more summary");
  const cell = await p.evaluate(() => { const e = YS.app.S.design.elements.find((q) => q.name === "Driven"); return `input[data-rod="${e.id}"][data-k="topF"]`; });
  const straight = await atTarget(p);
  await p.fill(cell, "-5.6");
  await p.press(cell, "Tab");
  // the old answer stays on show, marked as solved, until the first draft of the new one lands
  await p.waitForFunction((was) => { const S = YS.app.S, d = S.design, r = S.rows.reduce((a, b) => (Math.abs(b.f - d.f0) < Math.abs(a.f - d.f0) ? b : a)); return Math.abs(r.swr - was) > 1e-6 && S.solvedQuality === S.quality; }, straight, { timeout: 120000 }).catch(() => {});
  ok(`${name}: bent rods solve`, Math.abs((await atTarget(p)) - DEFAULT_SWR) > 0.005, (await atTarget(p)).toFixed(3));
  await p.click("#bend-clear");
  await p.waitForTimeout(800);

  /* saving goes to the share sheet, under its own name */
  await p.evaluate(() => YS.app.go("cut"));
  await p.waitForTimeout(600);
  const dl = await p.$("[data-dl]");
  await dl.click();
  // it asks what to call the file first (the owner, 2026-11-08)
  await p.waitForSelector("#fn-stem");
  await p.fill("#fn-stem", "my yagi");
  await p.click("#fn-go");
  await p.waitForTimeout(300);
  const shared = await p.evaluate(() => window.__shared);
  ok(`${name}: a saved file goes to the share sheet`, shared.length === 1 && shared[0].size > 0, JSON.stringify(shared));
  ok(`${name}: and says it asks`, /asks where to save/.test(await p.textContent("#c-files")));

  /* loading a sweep: any file type can be picked */
  await p.evaluate(() => YS.app.go("tune"));
  await p.waitForTimeout(800);
  ok(`${name}: the NanoVNA button is off, and it says why`, (await p.isDisabled("#vna-connect")) && /can't reach a NanoVNA/.test(await p.textContent("#vna-note")));
  await p.click('#tune-mode button:has-text("File"), #tune-mode button:has-text("Load")');
  await p.waitForTimeout(300);
  const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.click("#load-s1p")]);
  ok(`${name}: the picker has no file filter`, (await chooser.element().getAttribute("accept")) === null);
  const f0 = 850, rows = Array.from({ length: 101 }, (_, i) => `${(f0 + i)}e6 ${(0.3 * Math.cos(i / 9)).toFixed(4)} ${(0.3 * Math.sin(i / 9)).toFixed(4)}`).join("\n");
  await chooser.setFiles({ name: "sweep.s1p", mimeType: "application/octet-stream", buffer: Buffer.from(`# Hz S RI R 50\n${rows}\n`) });
  await p.waitForTimeout(1500);
  ok(`${name}: and the sweep loads`, /sweep\.s1p|101/.test(await p.textContent("#host-tune")));
  ok(`${name}: and leaves no stray input behind`, (await p.$$('input[type="file"]')).length === 0);
  await p.screenshot({ path: `${OUT}${name}-tune.png` });

  await p.evaluate(() => YS.app.go("design"));
  await p.waitForTimeout(600);
  ok(`${name}: no page errors`, errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

(async () => {
  const which = process.argv[2] || "chrome";
  if (which === "chrome") { await lateTap(); await chrome(); }
  else {
    await ios("iphone", devices["iPhone 13"]);
    await ios("ipad", { ...devices["iPad (gen 7)"], userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15" });
  }
  console.log(results.every(Boolean) ? "\nAll passed" : `\n${results.filter((x) => !x).length} FAILED`);
  if (!results.every(Boolean)) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
