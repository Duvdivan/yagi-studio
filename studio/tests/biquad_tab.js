/*
 * The biquad's path through the tabs (src/app-biquad.js), an experimental kind: New design offers it in the experimental zone,
 * it opens on the big reflector with the flat feed on its own screens, a side typed in changes it, the other feed, the small
 * reflector and the mast remake it, the Cut list gives the diamonds and rods, the 3D print tab makes the arm, posts, rails
 * and spreader, Build check has its own errors to try (tests/kindtune_tab.js goes through it), and a loop Yagi then brings its own screens.
 *
 *     python build.py
 *     node tests/biquad_tab.js chrome
 *
 * It needs playwright-core (see CLAUDE.md for where it is on the owner's PC).
 */
const { chromium } = require("playwright-core"), path = require("path");
let bad = 0;
const ok = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d !== undefined ? ": " + d : ""}`); };

(async () => {
  const b = await chromium.launch({ channel: process.argv[2] === "chromium" ? undefined : "chrome", headless: true });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("file:///" + path.join(__dirname, "..", "dist", "yagi-studio.html").split(path.sep).join("/")); await p.waitForTimeout(1500); await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length);
  const seen = (sel) => p.isVisible(sel);
  const solved = () => p.waitForFunction(() => YS.app.solveIdle() && YS.app.S.detail, null, { timeout: 120000 });

  await p.click("#new-design"); await p.waitForSelector("#k-biquad");
  ok("New design offers a biquad in the experimental zone, shut until it's ticked", await p.isDisabled("#k-biquad") && /biquad/i.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  await p.click("#k-biquad"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "biquad", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  const d0 = await p.evaluate(() => ({ size: YS.app.S.design.biquad.size, feed: YS.app.S.design.biquad.feed, loops: YS.toSolver(YS.app.S.design).elements.filter((e) => e.fold).length }));
  ok("it opens on the big reflector, the ends flat into the arm, two diamonds", d0.size === "big" && d0.feed === "flat" && d0.loops === 2, JSON.stringify(d0));
  ok("the header says Biquad and Experimental", (await p.textContent("#kind-badge")) === "Biquad" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#bq-plan") && await seen("#bq-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbi, swr: r.swr, want: YS.biquad.PRESETS["big-flat"] }; });
  ok("the solver gives it the gain and match it was tuned for", (g.want.gain === undefined || Math.abs(g.g - g.want.gain) < 0.15) && g.swr < 1.4, JSON.stringify(g));
  ok("the front view draws both diamonds and every rod", await p.evaluate(() => document.querySelectorAll("#bq-plan polyline").length === 2 && document.querySelectorAll("#bq-plan line").length === YS.biquad.rodsOf(YS.app.S.design.biquad).length));
  const s0 = await p.evaluate(() => YS.app.S.design.biquad.side);
  await p.fill("#bq-side", String(s0 + 2)); await p.press("#bq-side", "Enter"); await solved(); await p.waitForTimeout(300);
  ok("typing the diamonds' side changes it", await p.evaluate((v) => Math.abs(YS.app.S.design.biquad.side - v) < 0.05, s0 + 2) && await seen("#bq-reset"));
  await p.click("#bq-reset"); await solved();
  ok("and Back to the tuned sizes puts it back", await p.evaluate((v) => Math.abs(YS.app.S.design.biquad.side - v) < 0.05, s0) && !(await seen("#bq-reset")));
  await p.click('#bq-into button[data-f="upright"]'); await solved(); await p.waitForTimeout(300);
  ok("Down through the arm remakes it with its stretched diamonds", await p.evaluate(() => YS.app.S.design.biquad.feed === "upright" && YS.app.S.design.biquad.t > 10));
  await p.click('#bq-dims button[data-z="small"]'); await solved(); await p.waitForTimeout(300);
  ok("the small reflector remakes it with fewer rods", await p.evaluate(() => YS.app.S.design.biquad.size === "small" && YS.biquad.rodsOf(YS.app.S.design.biquad).length < 14));
  await p.selectOption("#bq-mast", "0"); await solved();
  ok("No metal mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#bq-cut");
  ok("Cut list: the diamonds' wire and the rods, marked untested", /Experimental: untested/.test(cut) && /Diamond with the stubs/.test(cut) && /Reflector rods/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes a biquad, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.waitForFunction(() => /files/.test(document.querySelector("#bq-p-status").textContent) || /Couldn't/.test(document.querySelector("#bq-p-status").textContent), null, { timeout: 120000 });
  const files = await p.textContent("#bq-p-files");
  ok("3D print makes the arm, the post, a rail and a spreader half", /Arm/.test(files) && /Post/.test(files) && /Rail/.test(files) && /Spreader/.test(files), (await p.textContent("#bq-p-status")) + " " + files.replace(/\s+/g, " ").slice(0, 300));

  await p.click("#new-design"); await p.waitForSelector("#k-loopyagi"); await p.check("#k-ok"); await p.click("#k-loopyagi"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "loopyagi", null, { timeout: 10000 }); await p.waitForTimeout(800);
  const view = await p.evaluate(() => YS.app.S.view);
  ok("a loop Yagi then brings its own screens, the biquad's go", await seen(`#host-ly-${view}`) && !(await seen(`#host-bq-${view}`)) && (await p.textContent("#kind-badge")) === "Loop Yagi", view);
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
