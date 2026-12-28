/*
 * The two-beam Yagi's path through the tabs (src/app-twobeam.js), an experimental kind: New design offers it in the
 * experimental zone, it opens at 90 degrees on its own screens, its angle and version remake it, the 3D print tab makes its
 * hub and arms, Build check and Tune say they don't handle it yet, and a new Yagi brings the Yagi screens back.
 *
 *     python build.py
 *     node tests/twobeam_tab.js chrome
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
  const solved = () => p.waitForFunction(() => YS.app.solveIdle() && YS.app.S.detail, null, { timeout: 60000 });

  await p.click("#new-design"); await p.waitForSelector("#k-twobeam");
  ok("New design offers a two-beam Yagi in the experimental zone, shut until it's ticked", await p.isDisabled("#k-twobeam") && /two-beam/i.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  ok("ticking opens it", await p.isEnabled("#k-twobeam"));
  await p.click("#k-twobeam"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "twobeam", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  const d0 = await p.evaluate(() => ({ f0: YS.app.S.design.f0, T: YS.app.S.design.twobeam.angle, v: YS.app.S.design.twobeam.version, n: YS.app.S.design.elements.length }));
  ok("it opens at 90 degrees, its best version, on the network's frequency", d0.T === 90 && d0.n >= 7, JSON.stringify(d0));
  ok("the header says Two-beam Yagi and Experimental", (await p.textContent("#kind-badge")) === "Two-beam Yagi" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#tb-plan") && await seen("#tb-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbd, swr: r.swr }; });
  ok("the solver gives it the gain and match it was tuned for", g.g > 7 && g.swr < 1.6, JSON.stringify(g));
  const sym = await p.evaluate(() => { const m = YS.app.S.detail.metrics, b = YS.twobeam.beams(m, YS.app.S.design); return b && Math.abs(b.a - b.b); });
  ok("its two beams come out equal, toward arm A and arm B", sym != null && sym < 0.05, sym);

  await p.click('#tb-angle button[data-a="150"]'); await solved(); await p.waitForTimeout(500);
  const d1 = await p.evaluate(() => ({ T: YS.app.S.design.twobeam.angle, v: YS.app.S.design.twobeam.version }));
  ok("choosing 150 degrees remakes it at 150, in that angle's best version", d1.T === 150, JSON.stringify(d1));
  await p.selectOption("#tb-version", "none"); await solved();
  ok("choosing a version remakes it in that version", await p.evaluate(() => YS.app.S.design.twobeam.version) === "none");
  await p.click("#undo"); await solved();
  ok("Undo goes back a step", await p.evaluate(() => YS.app.S.design.twobeam.version) === d1.v);
  await p.selectOption("#tb-mast", "0"); await solved();
  ok("No mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));
  await p.selectOption("#tb-mast", "42"); await solved();
  await p.click('#tb-pmode button[data-m="polar"]'); await p.waitForTimeout(300);
  ok("the pattern shows from above as well as in 3D", await seen("#tb-polar") && !(await seen("#tb-gl")));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#tb-cut");
  ok("Cut list: its rods by length, marked untested", /Experimental: untested/.test(cut) && /Driven element/.test(cut) && /mm/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes a two-beam, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("tune")); await p.waitForTimeout(300);
  ok("and so does Tune, with its own sizes to measure", await seen2("#parts .size-name") && !(await seen2("#coax-route")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.waitForFunction(() => /files/.test(document.querySelector("#tb-p-status").textContent) || /Couldn't/.test(document.querySelector("#tb-p-status").textContent), null, { timeout: 120000 });
  const files = await p.textContent("#tb-p-files"), state = await p.textContent("#tb-p-status");
  ok("3D print makes the hub, the arm and the mast clamp", /Hub/.test(files) && /Arm/.test(files) && /clamp/i.test(files), `${state} ${files.replace(/\s+/g, " ").slice(0, 300)}`);

  await p.click("#new-design"); await p.waitForSelector("#k-yagi"); await p.click("#k-yagi"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="meshtastic"]'); await p.selectOption("#radio-region", "US"); await p.click('[data-modem="LONG_FAST"]'); await p.waitForSelector("#n-go");
  await p.click("#n-go"); await p.waitForFunction(() => YS.app.S.design.kind !== "twobeam", null, { timeout: 30000 }); await p.waitForTimeout(1000);
  ok("a new Yagi brings the Yagi's screens back, and the badge goes", (await p.getAttribute("#app", "data-kind")) === "yagi" && !(await seen("#exp-badge")) && !(await seen("#host-tb-print")) && await seen("#host-print"));
  await p.evaluate(() => YS.app.go("design")); await p.waitForTimeout(500);
  ok("its Design screen is the Yagi's", await seen("#add-dir") && !(await seen("#tb-plan")));
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
