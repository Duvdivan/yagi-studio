/*
 * The HB9CV's path through the tabs (src/app-hb9cv.js), an experimental kind: New design offers it in the experimental zone, it
 * opens on its own screens with the tuned rods, a size typed in (with a decimal, one key at a time) changes it, the mast remakes
 * it, the Cut list gives the half rods and the crossed line, the 3D print tab makes the boom with both windows and two caps,
 * Build check has its own errors to try (tests/kindtune_tab.js goes through it), and a loop Yagi then brings its own screens.
 *
 *     python build.py
 *     node tests/hb9cv_tab.js chrome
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

  await p.click("#new-design"); await p.waitForSelector("#k-hb9cv");
  ok("New design offers an HB9CV in the experimental zone, shut until it's ticked", await p.isDisabled("#k-hb9cv") && /HB9CV/.test(await p.textContent(".exp-zone")));
  await p.check("#k-ok");
  await p.click("#k-hb9cv"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "hb9cv", null, { timeout: 10000 });
  await solved(); await p.waitForTimeout(800);
  ok("it opens with two rods, the front fed through the crossed line", await p.evaluate(() => { const s = YS.toSolver(YS.app.S.design); return s.elements.length === 2 && s.feed === 1 && s.phasing && s.phasing.crossed && s.phasing.to === 0; }));
  ok("the header says HB9CV and Experimental", (await p.textContent("#kind-badge")) === "HB9CV" && await seen("#exp-badge"));
  ok("its own Design screen shows, the Yagi's doesn't", await seen("#hc-plan") && await seen("#hc-kpis") && !(await seen("#host-design")));
  const g = await p.evaluate(() => { const S = YS.app.S, r = S.rows.reduce((a, b) => (Math.abs(b.f - S.design.f0) < Math.abs(a.f - S.design.f0) ? b : a)); return { g: r.gainDbi, swr: r.swr, fb: r.fb, want: YS.hb9cv.PRESETS.std.gain }; });
  ok("the solver gives it the gain, F/B and match it was tuned for", Math.abs(g.g - g.want) < 0.15 && g.swr < 1.4 && g.fb > 12, JSON.stringify(g));
  ok("the side view draws four half rods and the line", await p.evaluate(() => {
    // by what each says it is: the drawing's paper and sizes are lines and paths too
    const said = (tag, what) => [...document.querySelectorAll(`#hc-plan ${tag}`)].filter((e) => what.test((e.querySelector("title") || {}).textContent || "")).length;
    return said("line", /^(Front|Rear) rod/) === 4 && said("path", /phasing line/) === 1;
  }));
  ok("the sizes: both rods, their spacing and the line", await seen("#hc-Lr") && await seen("#hc-Lf") && await seen("#hc-s") && await seen("#hc-line"));
  await p.click("#hc-Lf", { clickCount: 3 }); await p.keyboard.press("Backspace");
  for (const k of "150.5") { await p.keyboard.type(k); await p.waitForTimeout(400); }
  await p.keyboard.press("Enter"); await solved(); await p.waitForTimeout(300);
  ok("typing the front rod's length, a decimal one key at a time, changes it", await p.evaluate(() => YS.app.S.design.elements.find((e) => e.type === "driven").L === 150.5) && await seen("#hc-reset"));
  await p.click("#hc-reset"); await solved();
  ok("and Back to the tuned sizes puts it back", await p.evaluate(() => YS.app.S.design.elements.find((e) => e.type === "driven").L === YS.hb9cv.PRESETS.std.Lf) && !(await seen("#hc-reset")));
  await p.selectOption("#hc-mast", "0"); await solved();
  ok("No metal mast takes the mast out of the model", await p.evaluate(() => !YS.app.S.design.mast.on && !YS.toSolver(YS.app.S.design).extra));

  await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(500);
  const cut = await p.textContent("#hc-cut");
  ok("Cut list: the half rods and the crossed line, marked untested", /Experimental: untested/.test(cut) && /2 ×/.test(cut) && /RG178/.test(cut) && /crosses/.test(cut));
  const seen2 = (q) => p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => e.offsetParent), q);
  await p.evaluate(() => YS.app.go("check")); await p.waitForTimeout(300);
  ok("Build check takes an HB9CV, with its own errors to try", await seen2("#t-kind input") && !(await seen2("#t-rod")) && /Which sizes matter/.test(await p.textContent("#view-check")));
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(300);
  await p.waitForFunction(() => /files/.test(document.querySelector("#hc-p-status").textContent) || /Couldn't/.test(document.querySelector("#hc-p-status").textContent), null, { timeout: 120000 });
  const files = await p.textContent("#hc-p-files");
  ok("3D print makes the boom and two window caps", /oom/.test(files) && /window cap \(print two\)/.test(files), (await p.textContent("#hc-p-status")) + " " + files.replace(/\s+/g, " ").slice(0, 300));

  await p.click("#new-design"); await p.waitForSelector("#k-loopyagi"); await p.check("#k-ok"); await p.click("#k-loopyagi"); await p.waitForSelector("[data-use]");
  await p.click('[data-use="other"]'); await p.click("#radio-next");
  await p.waitForFunction(() => YS.app.S.design.kind === "loopyagi", null, { timeout: 10000 }); await p.waitForTimeout(800);
  const view = await p.evaluate(() => YS.app.S.view);
  ok("a loop Yagi then brings its own screens, the HB9CV's go", await seen(`#host-ly-${view}`) && !(await seen(`#host-hc-${view}`)) && (await p.textContent("#kind-badge")) === "Loop Yagi", view);
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
