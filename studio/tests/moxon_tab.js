/*
 * The Moxon's path through the tabs (src/app-moxon.js), an experimental kind: New design offers it in the experimental zone, it
 * opens in 1/8 in rod on its own screens, the wire form and the mast remake it, a size typed in moves the rods, the Cut list
 * gives the cuts and bends, the 3D print tab makes the boom, jig, gauge and clips (the wire's frame too), Build check and Tune
 * say they don't handle it yet, and a two-beam Yagi and then a Yagi bring their own screens back.
 *
 *     python build.py
 *     node tests/moxon_tab.js chrome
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

  await p.click("#new-design"); await p.waitForSelector("#k-moxon");
  ok("New design offers a Moxon in the experimental zone, shut until it's ticked", await p.isDisabled("#k-moxon") && /Moxon/.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  ok("ticking opens it", await p.isEnabled("#k-moxon"));
  await p.click("#k-moxon"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "moxon", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  const d0 = await p.evaluate(() => ({ form: YS.app.S.design.moxon.form, n: YS.app.S.design.elements.length, f0: YS.app.S.design.f0 }));
  ok("it opens as 1/8 in rod, two elements", d0.form === "rod" && d0.n === 2, JSON.stringify(d0));
  ok("the header says Moxon and Experimental", (await p.textContent("#kind-badge")) === "Moxon" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#mx-side") && await seen("#mx-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbi, swr: r.swr, fb: r.fb }; });
  ok("the solver gives it the gain and match it was tuned for", g.g > 6 && g.swr < 1.45 && g.fb > 15, JSON.stringify(g));
  ok("the side view draws both C shapes and marks A, B, C and D", await p.evaluate(() => document.querySelectorAll("#mx-side polyline").length === 2 && ["A ", "B ", "C ", "D "].every((k) => document.querySelector("#mx-side").textContent.includes(k))));
  const L0 = await p.evaluate(() => YS.app.S.design.elements.map((e) => e.L)), D0 = await p.evaluate(() => YS.app.S.design.moxon.D);
  await p.fill("#mx-D", "23"); await p.press("#mx-D", "Enter"); await solved(); await p.waitForTimeout(300);
  const L1 = await p.evaluate(() => ({ D: YS.app.S.design.moxon.D, L: YS.app.S.design.elements.map((e) => e.L) }));
  ok("typing a size moves the rods: the reflector grows by twice the tails' change, the driven element stays", L1.D === 23 && Math.abs(L1.L[0] - L0[0] - 2 * (23 - D0)) < 0.15 && Math.abs(L1.L[1] - L0[1]) < 0.05, JSON.stringify({ L0, L1, D0 }));
  ok("and Back to the tuned sizes shows", await seen("#mx-reset"));
  // a phone types one key at a time and the design solves again between them: the box must keep "22." for the 5 to follow
  await p.click("#mx-D", { clickCount: 3 }); await p.keyboard.press("Backspace");
  for (const k of "22.5") { await p.keyboard.type(k); await p.waitForTimeout(500); }
  const typed = await p.evaluate(() => ({ box: document.querySelector("#mx-D").value, D: YS.app.S.design.moxon.D }));
  await p.keyboard.press("Enter"); await solved();
  ok("a decimal typed one key at a time, with solves between the keys, stays in the box", typed.box === "22.5" && typed.D === 22.5 && await p.evaluate(() => YS.app.S.design.moxon.D === 22.5), JSON.stringify(typed));
  await p.click("#mx-reset"); await solved();
  ok("which puts them back", await p.evaluate((L) => YS.app.S.design.elements.every((e, i) => Math.abs(e.L - L[i]) < 0.05), L0) && !(await seen("#mx-reset")));
  await p.click('#mx-form button[data-f="wire"]'); await solved(); await p.waitForTimeout(300);
  ok("choosing wire remakes it in copper wire", await p.evaluate(() => YS.app.S.design.moxon.form === "wire" && YS.app.S.design.elements[0].d === 1.38));
  await p.selectOption("#mx-mast", "0"); await solved();
  ok("No metal mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));
  await p.click("#undo"); await solved();
  ok("Undo brings the mast back", await p.evaluate(() => YS.app.S.design.mast.on));
  await p.click('#mx-pmode button[data-m="polar"]'); await p.waitForTimeout(300);
  ok("the pattern shows from above as well as in 3D", await seen("#mx-polar") && !(await seen("#mx-gl")));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#mx-cut");
  ok("Cut list: the cuts, the bends and the gap, marked untested", /Experimental: untested/.test(cut) && /Reflector/.test(cut) && /two halves/.test(cut) && /Bend/.test(cut) && /groove/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes a Moxon, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("tune")); await p.waitForTimeout(300);
  ok("and so does Tune, with its own sizes to measure", await seen2("#parts .size-name") && !(await seen2("#coax-route")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  ok("3D print: the clips are offered only for rod", !(await seen("#mx-p-clip")));
  const made = () => p.waitForFunction(() => /files/.test(document.querySelector("#mx-p-status").textContent) || /Couldn't/.test(document.querySelector("#mx-p-status").textContent), null, { timeout: 120000 });
  await made();
  let files = await p.textContent("#mx-p-files");
  ok("3D print makes the wire's boom and frame, and the mast clamp", /Boom and frame/.test(files) && /clamp/i.test(files), (await p.textContent("#mx-p-status")) + " " + files.replace(/\s+/g, " ").slice(0, 200));
  await p.evaluate(() => YS.app.go("design")); await p.click('#mx-form button[data-f="rod"]'); await solved();
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.check("#mx-p-clip"); await made();
  files = await p.textContent("#mx-p-files");
  ok("and the rod's boom, jig, gauge and clips", /Boom/.test(files) && /Bending jig/.test(files) && /Gap gauge/.test(files) && /Tip clip/.test(files), files.replace(/\s+/g, " ").slice(0, 300));

  await p.click("#new-design"); await p.waitForSelector("#k-twobeam"); await p.check("#k-ok"); await p.click("#k-twobeam"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "twobeam", null, { timeout: 10000 }); await p.waitForTimeout(800);
  const view = await p.evaluate(() => YS.app.S.view);
  ok("a two-beam Yagi then brings its own screens, the Moxon's go", await seen(`#host-tb-${view}`) && !(await seen(`#host-mx-${view}`)) && (await p.textContent("#kind-badge")) === "Two-beam Yagi", view);
  await p.click("#new-design"); await p.waitForSelector("#k-yagi"); await p.click("#k-yagi"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="meshtastic"]'); await p.selectOption("#radio-region", "US"); await p.click('[data-modem="LONG_FAST"]'); await p.waitForSelector("#n-go");
  await p.click("#n-go"); await p.waitForFunction(() => YS.app.S.design.kind !== "twobeam", null, { timeout: 30000 }); await p.waitForTimeout(1000);
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  ok("a new Yagi brings the Yagi's screens back, and the badge goes", (await p.getAttribute("#app", "data-kind")) === "yagi" && !(await seen("#exp-badge")) && !(await seen("#host-mx-print")) && !(await seen("#host-tb-print")) && await seen("#host-print"));
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
