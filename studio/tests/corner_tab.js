/*
 * The corner reflector's path through the tabs (src/app-corner.js), an experimental kind: New design offers it in the experimental
 * zone, it opens with one wavelength sides on its own screens, the smaller size and the mast remake it, a size typed in moves the
 * dipole, the Cut list gives the cuts, the 3D print tab makes the arm, posts and rails, Build check and Tune say they don't
 * handle it yet, and a Moxon then brings its own screens.
 *
 *     python build.py
 *     node tests/corner_tab.js chrome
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

  await p.click("#new-design"); await p.waitForSelector("#k-corner");
  ok("New design offers a corner reflector in the experimental zone, shut until it's ticked", await p.isDisabled("#k-corner") && /corner reflector/i.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  ok("ticking opens it", await p.isEnabled("#k-corner"));
  await p.click("#k-corner"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "corner", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  const d0 = await p.evaluate(() => ({ size: YS.app.S.design.corner.size, rods: YS.toSolver(YS.app.S.design).elements.length }));
  ok("it opens with one wavelength sides: the dipole and 26 rods", d0.size === "big" && d0.rods === 27, JSON.stringify(d0));
  ok("the header says Corner reflector and Experimental", (await p.textContent("#kind-badge")) === "Corner reflector" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#cr-plan") && await seen("#cr-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbi, swr: r.swr, fb: r.fb }; });
  ok("the solver gives it the gain and match it was tuned for", g.g > 9.5 && g.swr < 1.4 && g.fb > 20, JSON.stringify(g));
  ok("the plan draws every rod and the dipole", await p.evaluate(() => document.querySelectorAll("#cr-plan circle").length >= 27));
  const L0 = await p.evaluate(() => YS.app.S.design.elements[0].x);
  await p.fill("#cr-S", "90"); await p.press("#cr-S", "Enter"); await solved(); await p.waitForTimeout(300);
  ok("typing the dipole's distance moves it", await p.evaluate(() => Math.abs(YS.app.S.design.elements[0].x - 90) < 0.05) && await seen("#cr-reset"));
  await p.click("#cr-reset"); await solved();
  ok("and Back to the tuned sizes puts it back", await p.evaluate((x) => Math.abs(YS.app.S.design.elements[0].x - x) < 0.05, L0) && !(await seen("#cr-reset")));
  await p.click('#cr-dims button[data-z="small"]'); await solved(); await p.waitForTimeout(300);
  ok("the smaller size remakes it with 18 rods", await p.evaluate(() => YS.app.S.design.corner.size === "small" && YS.toSolver(YS.app.S.design).elements.length === 19));
  await p.selectOption("#cr-mast", "0"); await solved();
  ok("No metal mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));
  await p.click('#cr-pmode button[data-m="polar"]'); await p.waitForTimeout(300);
  ok("the pattern shows from above as well as in 3D", await seen("#cr-polar") && !(await seen("#cr-gl")));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#cr-cut");
  ok("Cut list: the dipole's halves and the rods, marked untested", /Experimental: untested/.test(cut) && /Dipole/.test(cut) && /Reflector rods/.test(cut) && /18 ×/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes a corner reflector, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.waitForFunction(() => /files/.test(document.querySelector("#cr-p-status").textContent) || /Couldn't/.test(document.querySelector("#cr-p-status").textContent), null, { timeout: 120000 });
  const files = await p.textContent("#cr-p-files");
  ok("3D print makes the arm, the posts and the rails", /Arm/.test(files) && /Post/.test(files) && /Rail/.test(files), (await p.textContent("#cr-p-status")) + " " + files.replace(/\s+/g, " ").slice(0, 300));

  await p.click("#new-design"); await p.waitForSelector("#k-moxon"); await p.check("#k-ok"); await p.click("#k-moxon"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "moxon", null, { timeout: 10000 }); await p.waitForTimeout(800);
  const view = await p.evaluate(() => YS.app.S.view);
  ok("a Moxon then brings its own screens, the corner's go", await seen(`#host-mx-${view}`) && !(await seen(`#host-cr-${view}`)) && (await p.textContent("#kind-badge")) === "Moxon", view);
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
