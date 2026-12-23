/*
 * Off-center rods and the coax's outside in the Tune tab (src/braid.js, app-tune.js), in a browser.
 *
 *     python build.py
 *     NODE_PATH=<a folder with playwright-core> node tests/coax_tab.js [chrome]
 *
 * Made-up sweeps of a DuvYagi whose rods are exactly the design's and whose coax hangs straight down from the boom, read with R and
 * X through its own coax. Told nothing, the fit blames the rods; told the route, it doesn't. Then an uneven driven element, entered
 * as how far each side sticks out: named, with what it does. Then the phone's width.
 */
const { chromium } = require("playwright-core");
let bad = 0; const ok = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ channel: process.argv[2] === "chrome" ? "chrome" : undefined, headless: true }), p = await (await b.newContext({ viewport: { width: 1500, height: 1300 } })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("file:///" + require("path").join(__dirname, "..", "dist", "yagi-studio.html").split(require("path").sep).join("/")); await p.waitForTimeout(1500); await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length);
  await p.evaluate(() => { YS.app.loadDesign(YS.PRESETS.duvyagi()); YS.app.go("tune"); });
  const settled = async () => { await p.waitForTimeout(900); await p.waitForFunction(() => { const d = document.querySelector("#diag").textContent, q = document.querySelector("#plan").textContent; return /Close fit|Fair fit|Rough fit/.test(d) && !/Updating|Fitting/.test(d) && /SWR/.test(q) && !/Working out/.test(q); }, null, { timeout: 120000 }); await p.waitForTimeout(300); };
  const text = async (q) => (await p.textContent(q)).replace(/\s+/g, " ");
  // the readings: the design's own rods, top mm of unevenness, the coax hanging straight down with the NanoVNA on it
  const measure = (top) => p.evaluate((top) => {
    const A = YS.app, d = JSON.parse(JSON.stringify(A.S.design)), fs = [], line = d.cable;
    if (top) d.elements.find((e) => e.type === "driven").bend = { shift: top };
    d.braid = YS.coax.braidFor(d, { route: "down", end: "body", shield: "lower", ferrites: {} });
    for (let f = 870; f <= 945; f += 3) fs.push(f);
    const rows = YS.sweep(YS.toSolver(d), fs, { quality: "normal" }), t = A.S.design.tune;
    t.readings = rows.map((r) => ({ f: r.f, g: YS.gammaThroughCable(YS.gammaOf(r.z, 50), line, r.f) }));
    t.range = [870, 945]; t.measured = {}; t.sides = {};
    A.S.design.cable.on = true;
    A.commit(); A.go("design"); A.go("tune");
  }, top);
  const driven = async () => { const m = (await text("#diag")).match(/driven element acts about (?:([0-9.]+) mm (shorter|longer)|as long as you entered)/); return m ? (m[1] ? (m[2] === "shorter" ? -1 : 1) * m[1] : 0) : NaN; };
  await measure(0); await settled();
  const blind = await driven(), fit0 = await text("#diag");
  ok("told nothing about the coax, it says what telling it is for", /Does the SWR change when you move the coax\?/.test(await text("#plan")));
  ok("told nothing, the fit blames the driven element", Math.abs(blind) >= 0.8, `${blind} mm`);
  await p.selectOption("#coax-route", "down"); await settled();
  const told = await driven(), plan = await text("#plan");
  ok("told the coax hangs down, it finds the rods as they are", Math.abs(told) <= 0.6 && Math.abs(told) < Math.abs(blind) / 2, `${told} mm`);
  ok("and the fit is closer", /Close fit/.test(await text("#diag")), (fit0.match(/(Close|Fair|Rough) fit/) || [""])[0] + " before");
  ok("the coax's part is shown, with the ways to lay it", /The coax's part in this/.test(plan) && /Taped tight back under the boom, then down the mast/.test(plan) && /In a boom printed now, inside it past the reflector, then tied along the mount/.test(plan) && /No current on the coax/.test(plan));
  ok("it says to move the coax before cutting", /Before cutting anything:/.test(plan));
  console.log("  " + (await text("#coax-card")).slice(0, 1300));
  if (SHOTS) { await p.screenshot({ path: SHOTS + "/coax_desk.png" }); await (await p.$("#coax-card")).screenshot({ path: SHOTS + "/coax_card.png" }); }
  // taped back with a ferrite: nothing left to say about moving it
  await p.selectOption("#coax-route", "under"); await p.check("#coax-f-boom"); await settled();
  ok("taped back with a ferrite, it says the coax hardly matters, and offers no more", /hardly changes the SWR/.test(await text("#coax-card")) && !/Before cutting/.test(await text("#coax-card")));
  // a boom printed since 2026-12-23: the coax inside it past the reflector
  await p.uncheck("#coax-f-boom"); await p.selectOption("#coax-route", "tied"); await settled();
  ok("inside the boom past the reflector and tied along the mount, it says the coax hardly matters", /hardly changes the SWR/.test(await text("#coax-card")) && !/Before cutting/.test(await text("#coax-card")), ((await text("#coax-card")).match(/hardly changes the SWR \([^)]*\)/) || [""])[0]);
  await p.selectOption("#coax-route", "loose"); await settled();
  ok("run back loosely, it says to lay it tight", /Before cutting anything:.*tight against the boom's underside/.test(await text("#coax-card")) || /hardly changes/.test(await text("#coax-card")));
  // every mount on the 3D print tab takes the same way out, the pod too
  const ways = await p.evaluate(() => ["mast", "pole", "grip", "tripod", "pod", "none"].map((m) => { const t = YS.planParts(YS.app.S.design, Object.assign(YS.app.printShared.printOptions(), { mount: m })).sizes.tunnel; return !!(t && t.level); }));
  ok("every mount on the 3D print tab takes the same way out", ways.every(Boolean), ways.join());
  await p.evaluate(() => YS.app.go("print"));
  if (SHOTS) await p.screenshot({ path: SHOTS + "/print_tab.png" });
  await p.evaluate(() => YS.app.go("tune"));
  // an uneven driven element: 8 mm more above, the coax hanging down
  await p.selectOption("#coax-route", "down");
  await measure(4); await settled();
  const unevenBlind = await driven();
  await p.evaluate(() => { document.querySelector("#sides-more").open = true; });
  const row = p.locator("#sides tr", { hasText: "Driven" });
  await row.locator('input[data-f="up"]').fill("67"); await row.locator('input[data-f="low"]').fill("59"); await settled();
  ok("the driven element's two sides give how far off center it is", /4\.0 up/.test(await row.textContent()));
  ok("and what that does with the coax there is named", /upper half sticks out 8\.0 mm more than the other\. With the coax there, that raises the SWR/.test(await text("#coax-card")), ((await text("#coax-card")).match(/Your driven element's[^.]*\.[^.]*\.[^.]*\.[^.]*\.[^.]*\./) || [""])[0]);
  ok("the rods are still found as they are", Math.abs(await driven()) <= 0.8, `${await driven()} mm (without the sides: ${unevenBlind})`);
  if (SHOTS) await p.screenshot({ path: SHOTS + "/coax_uneven.png" });
  ok("the table of ways fits its card", await p.evaluate(() => { const t = document.querySelector(".coax-ways"); return t.scrollWidth <= t.parentElement.clientWidth + 1; }));
  // saved with the design, and back
  ok("the route is saved with the design", await p.evaluate(() => JSON.parse(JSON.stringify(YS.app.S.design)).tune.coax.route === "down"));
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(500);
  ok("nothing runs off a phone's side", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (SHOTS) { await (await p.$("#coax-out")).screenshot({ path: SHOTS + "/coax_phone_set.png" }); await (await p.$("#coax-card")).screenshot({ path: SHOTS + "/coax_phone_card.png" }); }
  // a kind without the choice
  await p.setViewportSize({ width: 1500, height: 1300 });
  ok("no page errors", !errs.length, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} failed` : "All passed");
  process.exit(bad ? 1 : 0);
})();
