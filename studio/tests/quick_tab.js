/*
 * Quick Build (src/app-quick.js) in the built web app, in Chromium, at laptop and phone sizes: the first visit's welcome, both
 * antennas' cut lists and facts, the photos, the files made and downloaded, the lightbox, a ticked step kept, the Tune tab with the
 * antenna opened, no welcome on a second visit, and the full studio's way from the welcome. Exits non-zero on a failure.
 *     python build.py; cd dist/web; python -m http.server 8765 --bind 127.0.0.1     (as for tests/web_app.js)
 *     node tests/quick_tab.js [folder for screenshots]
 * Needs playwright-core (NODE_PATH, see CLAUDE.md).
 */
const { chromium } = require("playwright-core");
const out = process.argv[2], URL_ = "http://127.0.0.1:8765/";
let bad = 0;
const ok = (name, pass, detail) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${name}${detail !== undefined ? ": " + detail : ""}`); };
(async () => {
  const b = await chromium.launch();
  for (const [w, h, tag] of [[1280, 900, "laptop"], [390, 844, "phone"]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, serviceWorkers: "block" });
    const p = await ctx.newPage(), errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errs.push("console: " + m.text()); });
    p.on("response", (r) => { if (r.status() >= 400 && !/\/api\/ping$/.test(r.url())) errs.push(`${r.status()} ${r.url()}`); });     // the nec2++ helper's ping is expected to miss
    await p.goto(URL_);
    await p.waitForSelector(".modal #w-quick", { timeout: 15000 });
    ok(`${tag}: the first visit shows the welcome`, true);
    if (out) await p.screenshot({ path: `${out}/welcome_${tag}.png` });
    await p.click("#w-quick");
    await p.waitForSelector("#view-quick .qb-pick");
    ok(`${tag}: Quick Build opens`, await p.$eval("#host-quick", (e) => !e.hidden) && await p.$eval('#tabs [data-v="quick"]', (e) => e.getAttribute("aria-selected") === "true"));
    ok(`${tag}: the design's name is hidden`, await p.$eval("#design-name", (e) => getComputedStyle(e).display === "none"));
    ok(`${tag}: no radio question over it`, (await p.$$(".modal")).length === 0);
    ok(`${tag}: the hash`, (await p.evaluate(() => location.hash)) === "#quick");
    // the 10 dBd
    await p.click('.qb-pick[data-k="ten"]');
    const rows = await p.$$eval(".qb-table:not(.qb-filetable) tbody tr", (r) => r.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    ok(`${tag}: 10 dBd cut list, the driven halves with the 4 mm allowance`, rows.length === 6 && /^DE, driven ?76\.5 mm/.test(rows[1]) && /^R ?160\.2 mm/.test(rows[0]) && /^D4 ?137\.1 mm/.test(rows[5]), rows.join(" | "));
    ok(`${tag}: 10 dBd facts`, /423 mm/.test(await p.$eval('.qb-pick[data-k="ten"] .qb-facts', (e) => e.textContent)) && /2\s*pieces/.test(await p.$eval('.qb-pick[data-k="ten"] .qb-facts', (e) => e.textContent)));
    ok(`${tag}: figures drawn`, (await p.$$eval(".qb-fig svg line", (l) => l.length)) === 6 + 5 + 2);
    ok(`${tag}: brass note`, /One rod gives 3: one antenna's pair and a spare/.test(await p.$eval("#qb-steps", (e) => e.textContent)));
    for (let y = 0; y < 40000; y += 500) { await p.evaluate((y) => { scrollTo(0, y); const q = document.querySelector("#host-quick"); q.scrollTop = y; }, y); await p.waitForTimeout(25); }
    await p.waitForTimeout(600);
    const imgs = await p.$$eval(".qb-shots img", (xs) => xs.map((i) => [i.getAttribute("src"), i.naturalWidth]));
    ok(`${tag}: photos load`, imgs.length === 17 && imgs.every((x) => x[1] > 0), `${imgs.filter((x) => x[1] > 0).length} of ${imgs.length}`);
    ok(`${tag}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    // the files
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-bar]")]);
    ok(`${tag}: test bar downloads`, dl.suggestedFilename() === "calibration-bar-100mm.stl", dl.suggestedFilename());
    await p.click("#qb-make");
    await p.waitForSelector("[data-part]", { timeout: 60000 });
    const parts = await p.$$eval(".qb-filetable tr td:first-child", (t) => t.map((x) => x.firstChild.textContent.trim()));
    ok(`${tag}: parts made`, parts.join(",") === "Test bar, 100 mm,Rear boom,Front boom,Mast or pole clamp,Solder window cap,Hole test coupon", parts.join(","));
    const [dl2] = await Promise.all([p.waitForEvent("download"), p.click('[data-part="0"]')]);
    const path = await dl2.path(), size = require("fs").statSync(path).size;
    ok(`${tag}: rear boom downloads`, /boom_rear\.stl$/.test(dl2.suggestedFilename()) && size > 100000, `${dl2.suggestedFilename()} ${size} bytes`);
    const notes = await p.$("#qb-notes"), m3 = await p.$("#qb-3mf");
    ok(`${tag}: notes and 3MF offered`, !!notes && !!m3);
    // the lightbox
    await p.click('.qb-shots img[src="quick/on_table.jpg"]');
    ok(`${tag}: lightbox opens`, await p.$eval("#qb-lb", (e) => !e.hidden));
    if (out) await p.screenshot({ path: `${out}/lightbox_${tag}.png` });
    await p.click("#qb-lb");
    ok(`${tag}: lightbox closes`, await p.$eval("#qb-lb", (e) => e.hidden));
    // screenshots of the top and of step 5
    await p.evaluate(() => { scrollTo(0, 0); document.querySelector("#host-quick").scrollTop = 0; });
    await p.waitForTimeout(200);
    if (out) await p.screenshot({ path: `${out}/top_${tag}.png` });
    const steps = await p.$$(".qb-step");
    if (out) await steps[4].screenshot({ path: `${out}/step5_${tag}.png` });
    // a checkbox, remembered
    await p.click('input[data-i="0"]');
    ok(`${tag}: step ticked`, /1 of 7/.test(await p.$eval("#qb-summary", (e) => e.textContent)));
    // into the Tune tab with this antenna
    await p.click('[data-open="tune"]');
    await p.waitForTimeout(400);
    ok(`${tag}: Tune tab with the 10 dBd`, (await p.evaluate(() => location.hash)) === "#tune" && (await p.$eval("#design-name", (e) => e.value)) === "DuvYagi 10 dBd (as built)");
    ok(`${tag}: the name shows again`, await p.$eval("#design-name", (e) => getComputedStyle(e).display !== "none"));
    if (tag === "phone" && out) await p.screenshot({ path: `${out}/tabs_phone.png` });
    // back again: remembered, and a reload brings no welcome
    await p.click('#tabs [data-v="quick"]');
    ok(`${tag}: back to Quick Build, 10 dBd kept`, await p.$eval('.qb-pick[data-k="ten"]', (e) => e.getAttribute("aria-pressed") === "true") && /1 of 7/.test(await p.$eval("#qb-summary", (e) => e.textContent)));
    await p.reload();
    await p.waitForSelector("#view-quick .qb-pick");
    await p.waitForTimeout(500);
    ok(`${tag}: no welcome on the second visit`, (await p.$$(".modal")).length === 0);
    ok(`${tag}: errors`, errs.length === 0, errs.join(" | ") || "none");
    await ctx.close();
  }
  // the full studio from the welcome: the radio question follows
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" }), p = await ctx.newPage();
  await p.goto(URL_);
  await p.waitForSelector(".modal #w-studio");
  await p.click("#w-studio");
  await p.waitForTimeout(400);
  ok("full studio: the radio question follows", (await p.$$(".modal")).length === 1 && (await p.evaluate(() => location.hash)) !== "#quick");
  await ctx.close();
  await b.close();
  console.log(bad ? `${bad} FAILED` : "all passed");
  process.exit(bad ? 1 : 0);
})();
