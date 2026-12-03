/*
 * STEP files from the 3D print tab, in a browser: the button asks first, then downloads OpenCascade from jsDelivr (so this needs
 * the internet), checks it, makes the parts again and saves one zip of STEP files; a second run works too (a fresh instance).
 *     NODE_PATH=... node tests/step_tab.js [chrome]
 */
const { chromium } = require("playwright-core");
const path = require("path"), fs = require("fs"), zlib = require("zlib");
let bad = 0; const ok = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  chrome: ${n}${d !== undefined ? ": " + d : ""}`); };

/* The zip's files: { name: text } */
function unzip(bin) {
  const out = {};
  for (let o = 0; bin.readUInt32LE(o) === 0x04034b50;) {
    const n = bin.readUInt32LE(o + 18), nl = bin.readUInt16LE(o + 26), name = bin.toString("utf8", o + 30, o + 30 + nl), raw = bin.subarray(o + 30 + nl, o + 30 + nl + n);
    out[name] = (bin.readUInt16LE(o + 8) === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
    o += 30 + nl + n;
  }
  return out;
}

(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 1000 } }), p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto("file:///" + path.join(__dirname, "..", "dist", "yagi-studio.html").split(path.sep).join("/")); await p.waitForTimeout(1500); await p.click("#w-studio").catch(() => {}); await p.click("#radio-later").catch(() => {});
  await p.waitForFunction(() => YS.app.S.rows && YS.app.S.rows.length);
  await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(600);
  await p.selectOption("#p-mount", "grip"); await p.waitForTimeout(200);
  await p.click("#p-run");
  await p.waitForFunction(() => /Done in|didn't work/.test(document.querySelector("#p-status").textContent), null, { timeout: 120000 });
  const parts = await p.$$eval("#p-files [data-show]", (bs) => bs.length);
  ok("the files are made, with a STEP button beside the others", parts > 0 && !!(await p.$("#p-step")));

  await p.click("#p-step");
  const warn = await p.textContent(".modal");
  ok("STEP asks first: it downloads OpenCascade, takes a while, and says what comes out faceted and what's left out", /downloads that the first time/.test(warn) && /about 6 MB/.test(warn) && /about a minute/.test(warn) && /small flat faces/.test(warn) && /node pod/.test(warn) && /full size/.test(warn));
  for (const run of [1, 2]) {
    const t0 = Date.now();
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 300000 }), p.click("#step-go")]);
    const bin = fs.readFileSync(await dl.path()), files = unzip(bin), names = Object.keys(files);
    await p.waitForFunction(() => /Done in/.test(document.querySelector("#step-msg").textContent), null, { timeout: 30000 }).catch(() => {});
    const msg = await p.textContent("#step-msg");
    ok(`run ${run}: one zip of STEP files, one per part, each a STEP file in mm`, /_STEP\.zip$/.test(dl.suggestedFilename()) && names.length === parts && names.every((n) => n.endsWith(".step") && /^ISO-10303-21;/.test(files[n]) && /MILLI/.test(files[n])),
      `${dl.suggestedFilename()}, ${names.length} files, ${(bin.length / 1e6).toFixed(1)} MB; ${((Date.now() - t0) / 1000).toFixed(0)} s; "${msg}"`);
    const boom = names.find((n) => /boom/.test(n));
    ok(`run ${run}: the boom's holes are true cylinders`, boom && (files[boom].match(/CYLINDRICAL_SURFACE/g) || []).length >= 5);
  }
  ok("no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(bad ? `${bad} FAILED` : "All passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
