/*
 * The node pod in the 3D print tab, in a browser: its choices show only with the pod as the mount, each changes the files, its size is
 * said, what doesn't go together is greyed out or explained, they're kept, and every kind of antenna's tab has them.
 *     NODE_PATH=... node tests/pod_tab.js [chrome|webkit] [shots-folder]
 */
const { chromium, webkit, devices } = require("playwright-core");
const path = require("path");
const which = process.argv[2] || "chrome", shots = process.argv[3];
let bad = 0; const ok = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${which}: ${n}${d !== undefined ? ": " + d : ""}`); };
(async () => {
  const b = which === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await b.newContext(Object.assign({ acceptDownloads: true }, which === "webkit" ? devices["iPad (gen 7)"] : { viewport: { width: 1400, height: 1000 } })), p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("file:///" + path.join(__dirname, "..", "dist", "yagi-studio.html").split(path.sep).join("/")); await p.waitForTimeout(1500); await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length);
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(600);

  ok("the pod's choices are hidden with another mount", await p.evaluate(() => document.querySelector("#p-pod").hidden));
  await p.selectOption("#p-mount", "pod"); await p.waitForTimeout(300);
  ok("and show with the pod as the mount", await p.evaluate(() => !document.querySelector("#p-pod").hidden));
  const done = () => p.waitForFunction(() => /Done in|didn't work/.test(document.querySelector("#p-status").textContent) && !document.querySelector("#p-wait.on"), null, { timeout: 120000 });
  // a choice, and the files made again for it
  const choose = async (f) => { await f(); await p.waitForFunction(() => /Making/.test(document.querySelector("#p-status").textContent), null, { timeout: 5000 }).catch(() => {}); await done(); };
  const size = () => p.textContent("#p-pod-size"), names = () => p.$$eval("#p-files [data-show]", (bs) => bs.map((x) => x.textContent)), notesOf = async () => { const [d] = await Promise.all([p.waitForEvent("download"), p.click("#p-notes")]); return require("fs").readFileSync(await d.path(), "utf8"); };
  ok("the plan asks for a protected cell", /protected/.test(await p.textContent("#p-plan")));
  await done();
  ok("its size and its O-ring are said once it's made", /^60 mm across and 13\d mm tall, 55 mm inside, as the first pods were\. Its O-ring: 49 x 3 mm\.$/.test(await size()), await size());

  await choose(async () => { await p.selectOption("#p-pod-top", "sma"); await p.selectOption("#p-pod-mount", "pad"); await p.selectOption("#p-pod-back", "pg9"); await p.fill("#p-pod-label", "DUVYAGI"); await p.press("#p-pod-label", "Tab"); });
  ok("the plan follows the choices (an SMA insert on top, a pad behind)", /SMA antenna on a screw-in insert/.test(await p.textContent("#p-plan")) && /pad for bolt-on mounts/.test(await p.textContent("#p-plan")));
  const status = await p.textContent("#p-status");
  ok("the files are made", /Done in/.test(status), status);
  { const list = await names(), want = ["Pod: body", "Pod: core", "Pod: ring", "Pod: seal, in TPU", "Pod: SMA antenna insert", "Pod: tripod and pole block", "Pod: painter pole socket", "Pod: magnet base"];
    ok("the pod's parts are listed", want.every((w) => list.some((n) => n.startsWith(w))), list.filter((n) => /Pod/.test(n)).join(", ")); }
  if (which === "chrome") { const text = await notesOf();
    ok("the build notes have the pod's, its brim and the SMA insert's O-ring among them", /THE NODE POD/.test(text) && /ON A BRIM/.test(text) && /18 x 2.5 mm O-ring/.test(text)); }

  await choose(async () => { await p.selectOption("#p-pod-board", "rak1w"); await p.selectOption("#p-pod-battery", "2x18650_holder"); await p.check("#p-pod-switch"); });
  ok("a RAK 1 W, a bought holder and a power button: a wider pod, and it says so", /, 61 mm inside: the least these choices fit in\. Its O-ring: 55 x 3 mm/.test(await size()), await size());
  ok("the charger's pegs are greyed out over a RAK base", await p.isDisabled("#p-pod-charger") && await p.inputValue("#p-pod-charger") === "none" && !(await names()).some((n) => /pegs/.test(n)));
  if (which === "chrome") { const text = await notesOf();
    ok("and the notes follow: the board's screws, the holder's, the button", /M2\.5 x 6 self-tapping/.test(text) && /Four M3 x 6 screws for the holder/.test(text) && /latching push button/.test(text) && /61\.0 mm inside/.test(text)); }

  await choose(async () => { await p.fill("#p-pod-bore", "55"); await p.press("#p-pod-bore", "Tab"); });
  ok("an inside too narrow for them is explained, and says what to do", /didn't work/.test(await p.textContent("#p-status")) && /can't be 55 mm wide inside with those choices: .+ needs? \d\.\d mm more/.test(await p.textContent("#p-status")) && /leave the width empty/.test(await p.textContent("#p-status")), await p.textContent("#p-status"));
  await p.fill("#p-pod-bore", "20"); await p.press("#p-pod-bore", "Tab"); await p.waitForTimeout(200);
  ok("a width it can't make is refused, and the field empties", (await p.inputValue("#p-pod-bore")) === "" && /Between 50 and 90 mm/.test(await p.textContent("body")));
  await done();
  await choose(async () => { await p.fill("#p-pod-bore", "72"); await p.press("#p-pod-bore", "Tab"); });
  ok("one asked for is made", /, 72 mm inside\. Its O-ring: 66 x 3 mm/.test(await size()), await size());

  // kept, and the same on another kind's tab
  await p.reload(); await p.waitForFunction(() => window.YS && YS.app.S.rows && YS.app.S.rows.length); await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(500);
  ok("the choices are kept", await p.inputValue("#p-pod-board") === "rak1w" && await p.inputValue("#p-pod-battery") === "2x18650_holder" && await p.isChecked("#p-pod-switch") && await p.inputValue("#p-pod-bore") === "72" && await p.inputValue("#p-pod-label") === "DUVYAGI");
  await p.evaluate(() => { YS.app.loadDesign(YS.makeDesign(YS.moxon.make({ form: "rod" })), true); YS.app.go("print"); }); await p.waitForTimeout(500);
  { const q = await p.evaluate(() => { const e = [...document.querySelectorAll("select[id$=-pod-board]")].find((x) => x.offsetParent) || null, m = [...document.querySelectorAll("select[id$=-mount]")].filter((x) => x.offsetParent && !/pod/.test(x.id))[0]; return { board: e && e.value, mount: m && m.id }; });
    if (!q.board && q.mount) { await p.selectOption("#" + q.mount, "pod"); await p.waitForTimeout(300); }
    ok("another kind's tab has the same choices, as they were left", await p.evaluate(() => { const e = [...document.querySelectorAll("select[id$=-pod-board]")].find((x) => x.offsetParent); return !!e && e.value === "rak1w"; })); }
  await p.evaluate(() => { YS.app.loadDesign(YS.PRESETS.duvyagi(), true); YS.app.go("print"); }); await p.waitForTimeout(300);
  await p.selectOption("#p-mount", "pod"); await done();
  // draw the body, and time it
  const list = await names(), bi = list.findIndex((n) => n === "Pod: body");
  const d0 = Date.now(); await p.click(`#p-files [data-show="${bi}"]`); await p.waitForTimeout(100);
  ok("the body draws in the preview", (await p.textContent("#p-title")) === "Pod: body", `${((Date.now() - d0) / 1000).toFixed(1)} s to draw`);
  if (shots) await p.screenshot({ path: path.join(shots, `pod_tab_${which}.png`), fullPage: false });
  if (which === "chrome") {
    // one 3MF with every part, the pod's among them (the owner, 2026-11-30)
    const [d3] = await Promise.all([p.waitForEvent("download"), p.click("#p-3mf")]), bin = require("fs").readFileSync(await d3.path());
    let model = "";
    for (let o = 0; bin.readUInt32LE(o) === 0x04034b50;) {      // the zip's entries; the model is deflated
      const n = bin.readUInt32LE(o + 18), nl = bin.readUInt16LE(o + 26), name = bin.toString("utf8", o + 30, o + 30 + nl), raw = bin.subarray(o + 30 + nl, o + 30 + nl + n);
      if (name === "3D/3dmodel.model") model = (bin.readUInt16LE(o + 8) === 8 ? require("zlib").inflateRawSync(raw) : raw).toString("utf8");
      o += 30 + nl + n;
    }
    ok("Download one 3MF saves a zip with every part listed, the pod's body among them", /\.3mf$/.test(d3.suggestedFilename()) && (model.match(/<object /g) || []).length === list.length && model.includes("Pod: body"), `${d3.suggestedFilename()}, ${(bin.length / 1e6).toFixed(1)} MB`);
  }
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "All passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
