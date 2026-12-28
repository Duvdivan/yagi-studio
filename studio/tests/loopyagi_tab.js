/*
 * The loop Yagi's path through the tabs (src/app-loopyagi.js), an experimental kind: New design offers it in the experimental
 * zone, it opens with four loops on its own screens, another count and the mast remake it, a side typed in changes the loop,
 * the Cut list gives the wires and sleeves, the 3D print tab makes the boom and a former for each loop, Build check and Tune say
 * they don't handle it yet, and a corner reflector then brings its own screens.
 *
 *     python build.py
 *     node tests/loopyagi_tab.js chrome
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

  await p.click("#new-design"); await p.waitForSelector("#k-loopyagi");
  ok("New design offers a loop Yagi in the experimental zone, shut until it's ticked", await p.isDisabled("#k-loopyagi") && /loop Yagi/i.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  await p.click("#k-loopyagi"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "loopyagi", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  const d0 = await p.evaluate(() => ({ n: YS.app.S.design.loop.n, loops: YS.toSolver(YS.app.S.design).elements.filter((e) => e.fold).length }));
  ok("it opens with four loops", d0.n === 4 && d0.loops === 4, JSON.stringify(d0));
  ok("the header says Loop Yagi and Experimental", (await p.textContent("#kind-badge")) === "Loop Yagi" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#ly-plan") && await seen("#ly-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbi, swr: r.swr, fb: r.fb, want: YS.loopyagi.PRESETS[4] }; });
  ok("the solver gives it the gain and match it was tuned for", Math.abs(g.g - g.want.gain) < 0.15 && g.swr < 1.4, JSON.stringify(g));
  ok("the plan draws every loop", await p.evaluate(() => document.querySelectorAll("#ly-plan line").length === 4));
  ok("the sizes list each loop's side and place", await seen("#ly-L0") && await seen("#ly-L3") && await seen("#ly-x3") && !(await seen("#ly-x0")));
  const L1 = await p.evaluate(() => YS.app.S.design.elements[1].L);
  await p.fill("#ly-L1", String(L1 + 2)); await p.press("#ly-L1", "Enter"); await solved(); await p.waitForTimeout(300);
  ok("typing the fed loop's side changes it", await p.evaluate((v) => Math.abs(YS.app.S.design.elements[1].L - v) < 0.05, L1 + 2) && await seen("#ly-reset"));
  await p.click("#ly-reset"); await solved();
  ok("and Back to the tuned sizes puts it back", await p.evaluate((v) => Math.abs(YS.app.S.design.elements[1].L - v) < 0.05, L1) && !(await seen("#ly-reset")));
  const n2 = await p.evaluate(() => YS.loopyagi.COUNTS.filter((n) => n !== 4 && YS.loopyagi.PRESETS[n]).pop());
  await p.click(`#ly-count button[data-n="${n2}"]`); await solved(); await p.waitForTimeout(300);
  ok(`${n2} loops remakes it, with a side and a place for each`, await p.evaluate((n) => YS.app.S.design.loop.n === n && YS.app.S.design.elements.length === n, n2) && await seen(`#ly-L${n2 - 1}`), n2);
  await p.selectOption("#ly-mast", "0"); await solved();
  ok("No metal mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#ly-cut");
  ok("Cut list: each loop's wire, the fed loop in halves, and the sleeves, marked untested", /Experimental: untested/.test(cut) && /2 ×/.test(cut) && /brass tube/.test(cut) && /Reflector/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes a loop Yagi, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.waitForFunction(() => /files/.test(document.querySelector("#ly-p-status").textContent) || /Couldn't/.test(document.querySelector("#ly-p-status").textContent), null, { timeout: 120000 });
  const files = await p.textContent("#ly-p-files");
  ok("3D print makes the boom and a former for each loop", /oom/.test(files) && (files.match(/Former/g) || []).length === n2, (await p.textContent("#ly-p-status")) + " " + files.replace(/\s+/g, " ").slice(0, 300));

  await p.click("#new-design"); await p.waitForSelector("#k-corner"); await p.check("#k-ok"); await p.click("#k-corner"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "corner", null, { timeout: 10000 }); await p.waitForTimeout(800);
  const view = await p.evaluate(() => YS.app.S.view);
  ok("a corner reflector then brings its own screens, the loop Yagi's go", await seen(`#host-cr-${view}`) && !(await seen(`#host-ly-${view}`)) && (await p.textContent("#kind-badge")) === "Corner reflector", view);
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
