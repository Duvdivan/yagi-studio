/*
 * The experimental kinds through the Build check and Tune tabs, in a browser, from the built page (2026-12-28). The numbers behind
 * them are checked by tests/kindtune.js; this is that the screens show and use them: each kind's own sizes and errors, its own
 * words, a sweep of an antenna built wrong, what it's told to do, and that taken into the design and undone.
 *
 *     python build.py
 *     node tests/kindtune_tab.js chrome [moxon,hb9cv,corner,loopyagi,biquad,twobeam]      (all of them in about a minute)
 *
 * It needs playwright-core (see CLAUDE.md for where it is on the owner's PC).
 */
const { chromium } = require("playwright-core"), path = require("path");
const URL_ = "file:///" + path.join(__dirname, "..", "dist", "yagi-studio.html").split(path.sep).join("/");
const KINDS = {
  moxon: { make: "YS.moxon.make({ form: 'rod' })", wrong: { driven: 2.6, reflector: -1.8 }, unit: "dBi", says: /driven element acts about 2\.\d mm longer.*reflector acts about 1\.\d mm shorter/, sizes: 6, trim: /driven element's tips/, does: /between the tips|pF/ },
  hb9cv: { make: "YS.hb9cv.make({})", wrong: { front: -2.4, rear: 2 }, unit: "dBi", says: /front rod acts about 2\.\d mm shorter.*rear rod acts about/, sizes: 4, trim: /front rod's tips/, does: /front rod/ },
  corner: { make: "YS.corner.make({ size: 'small' })", wrong: { dipole: 5.5, S: -4 }, unit: "dBi", says: /dipole acts about 5\.\d mm longer.*mm closer to the corner/, sizes: 4, trim: /dipole's tips/, does: /dipole|pF/ },
  loopyagi: { make: "YS.loopyagi.make({ n: 3 })", wrong: { fed: 1.4, directors: -0.8 }, unit: "dBi", says: /fed loop acts about 1\.\d mm bigger a side/, sizes: 6, trim: /fed loop's wire ends/, does: /wire|pF/ },
  biquad: { make: "YS.biquad.make({ size: 'small', feed: 'flat' })", wrong: { side: -2.6, S: 3 }, unit: "dBi", says: /diamonds act about 2\.\d mm smaller a side/, sizes: 4, trim: null, does: /diamonds|hairpin/ },
  twobeam: { make: "YS.twobeam.make({ angle: 120 })", wrong: { driven: -2.5, directors: 1.6 }, unit: "dBd", says: /driven element acts about 2\.\d mm shorter.*directors act about 1\.\d mm longer/, sizes: 0, trim: /driven element's tips/, does: /driven element/ },
};
let bad = 0;
const say = (n, pass, d) => { if (!pass) bad++; console.log(`${pass ? "pass" : "FAIL"}  ${n}${d === undefined ? "" : ": " + String(d).replace(/\s+/g, " ").slice(0, 240)}`); };

(async () => {
  const b = await chromium.launch({ channel: process.argv[2] === "chromium" ? undefined : "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const only = (process.argv[3] || Object.keys(KINDS).join(",")).split(",");
  const idle = (p) => p.waitForFunction(() => window.YS && YS.app && YS.app.S.rows && YS.app.S.rows.length > 1 && YS.app.solveIdle(), null, { timeout: 90000 });
  const text = (p, q) => p.$eval(q, (e) => e.textContent), checked = (p) => p.waitForFunction(() => /builds in/.test(document.querySelector("#t-status").textContent) && /matters most/.test(document.querySelector("#s-sentence").textContent), null, { timeout: 100000 });
  const planned = (p) => p.waitForFunction(() => /Predicted at target/.test(document.querySelector("#plan").textContent), null, { timeout: 100000 });
  /* a full sweep of the open design with some sizes off, through 250 mm of RG178 that's entered as 240 */
  const sweep = (p, by) => p.evaluate(async (w) => {
    const A = YS.app, KT = YS.kindTune, d = A.S.design, a = KT.of(d), f0 = d.f0, fs = Array.from({ length: 33 }, (_, i) => f0 * (0.945 + 0.11 * i / 32)), c = { on: true, kind: "rg178", length: 250, vf: 0.695, lossAt1G: 1.6 };
    const rows = await A.pool.sweep(YS.toSolver(KT.changed(d, KT.asSizes(a, w))), fs, "draft"), t = d.tune || (d.tune = A.emptyTune());
    Object.assign(d.cable, c, { length: 240 }); t.range = [Math.round(f0 * 0.945), Math.round(f0 * 1.055)]; t.readings = rows.map((r) => ({ f: r.f, g: YS.gammaThroughCable(YS.gammaOf(r.z, 50), c, r.f) })); delete t.before;
    A.commit(); A.go("tune"); A.designChanged(true);
  }, by);

  const one = async (kind) => {
    const K = KINDS[kind], ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } }), p = await ctx.newPage(), ok = (n, pass, d) => say(`${kind}: ${n}`, pass, d), errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript(() => { try { if (!localStorage.getItem("yagi-studio-v1")) localStorage.setItem("yagi-studio-v1", JSON.stringify({ radioAsked: true })); } catch (e) { } });
    await p.goto(URL_); await idle(p);
    await p.evaluate((c) => YS.app.loadDesign(YS.makeDesign(eval(c)), true), K.make); await p.waitForFunction((k) => YS.app.kind() === k, kind);

    // Build check
    await p.evaluate(() => YS.app.go("check")); await checked(p);
    const words = await p.evaluate(() => ({ gain: document.querySelector("#h-gain-t").textContent, title: document.querySelector("#s-title").textContent, trim: document.querySelector("#t-trim-wrap").hidden ? "" : document.querySelector("#t-trim-text").textContent, fields: [...document.querySelectorAll("#t-kind .field")].filter((e) => e.offsetParent).length, rod: !!document.querySelector("#t-rod").offsetParent, want: YS.kindTune.of(YS.app.S.design).classes.length }));
    ok("Build check runs, with its own errors to try and its own words", words.fields === words.want && !words.rod && words.title === "Which sizes matter?" && words.gain.endsWith(K.unit) && (K.trim ? K.trim.test(words.trim) : words.trim === ""), `${words.fields} boxes; ${words.gain}; trim: ${words.trim || "none"}`);
    const sum = await text(p, "#t-summary"), share = parseInt(sum, 10) || 100;
    ok("and says what to expect", /under SWR 1\.5 at your target/.test(sum) && /19 of 20 builds/.test(sum) && !/NaN|undefined/.test(sum), sum);
    for (const el of await p.$$("#t-kind .field input")) { await el.fill("2"); await el.dispatchEvent("change"); }      // all of them: trimming takes out a rod's cutting error on its own
    await p.click("#t-run"); await p.waitForFunction((was) => document.querySelector("#t-summary").textContent !== was, sum, { timeout: 60000 });
    const worse = await text(p, "#t-summary");
    ok("bigger errors give worse builds", (parseInt(worse, 10) || 100) < share || +worse.match(/SWR ([\d.]+) or better/)[1] > +sum.match(/SWR ([\d.]+) or better/)[1], worse);

    // Tune
    await sweep(p, K.wrong); await planned(p);
    const rows = await p.$$eval("#parts tbody tr", (l) => l.length), diag = await text(p, "#diag"), plan = await text(p, "#plan");
    ok("Tune lists its sizes to measure", K.sizes ? rows === K.sizes : rows > 12, `${rows} sizes`);
    ok("a sweep of one built wrong: it says what's out", K.says.test(diag) && /Close fit/.test(diag), diag);
    ok("and what to do, in this kind's words", K.does.test(plan) && !/NaN|undefined|driven half|dBd each/.test(plan.replace(kind === "twobeam" ? /dBd each/g : /$^/, "")), plan);
    const drawn = await p.$$eval("#tune-legend span", (l) => l.map((e) => e.textContent).join(", "));
    ok("the chart has the readings, the model and the fix", /After the fix/.test(drawn) && /Model fitted/.test(drawn) && /Your readings/.test(drawn), drawn);

    // told what the sizes really are, there's nothing left over
    await p.evaluate((w) => { const a = YS.kindTune.of(YS.app.S.design), by = YS.kindTune.asSizes(a, w), d = YS.app.S.design; YS.app.S.design.tune.sizes = Object.fromEntries(Object.entries(by).map(([id, v]) => { const s = a.size(id); return [id, +(s.get(d) + (s.over || 0) + v).toFixed(2)]; })); YS.app.commit(); YS.app.designChanged(true); }, K.wrong);
    await p.waitForFunction(() => /as you entered/.test(document.querySelector("#diag").textContent), null, { timeout: 60000 }).catch(() => {}); await planned(p);
    ok("with those sizes entered, it acts as entered", (await text(p, "#diag")).match(/as you entered/g || []) && /Using your measurements/.test(await text(p, "#parts-note")), await text(p, "#diag"));

    // the first option, taken into the design, and undone
    const was = await p.evaluate(() => JSON.stringify([YS.toSolver(YS.app.S.design)])), says = await p.evaluate(() => { const o = document.querySelector("#plan .option[data-opt]"); return { id: o.dataset.opt, swr: +o.querySelector(".stat-line").textContent.match(/SWR ([\d.]+)/)[1] }; });
    await p.click(`#plan [data-apply="${says.id}"]`); await p.waitForTimeout(300);
    const now = await p.evaluate(() => JSON.stringify([YS.toSolver(YS.app.S.design)])), waits = await text(p, "#diag");
    ok("the first option goes into the design, and it asks for a new sweep", now !== was && /Now sweep it again/.test(waits), says.id);
    await sweep(p, {}); await p.waitForFunction(() => document.querySelector("#plan .leave-it"), null, { timeout: 100000 }).catch(() => {});
    const after = await text(p, "#diag"), at = +(((await text(p, "#plan")).match(/your readings show SWR ([\d.]+)/) || [])[1]);
    ok("the antenna so changed and swept again is good, and says to leave it", at > 0 && at < 1.5, `SWR ${at} at the target, ${says.swr} promised; ${after}`);
    const back = await p.evaluate((w) => { let n = 0; while (n++ < 12 && JSON.stringify([YS.toSolver(YS.app.S.design)]) !== w) YS.app.undo(); return JSON.stringify([YS.toSolver(YS.app.S.design)]); }, was);
    ok("Undo brings the old design back", back === was);
    await idle(p);

    // and a Yagi after it has its own tabs again
    await p.evaluate(() => { YS.app.loadDesign(YS.PRESETS.duvyagi(), true); YS.app.go("check"); }); await checked(p);
    const yagi = await p.evaluate(() => ({ title: document.querySelector("#s-title").textContent, gain: document.querySelector("#h-gain-t").textContent, rod: !!document.querySelector("#t-rod").offsetParent, own: [...document.querySelectorAll("#t-kind .field")].some((e) => e.offsetParent), trim: document.querySelector("#t-trim-text").textContent }));
    await p.evaluate(() => YS.app.go("tune")); const head = await text(p, "#parts thead");
    ok("a Yagi opened after it has its own again", yagi.title === "Which rods matter?" && /dBd/.test(yagi.gain) && yagi.rod && !yagi.own && /driven element on/.test(yagi.trim) && /Rod/.test(head) && /Position/.test(head), JSON.stringify(yagi));
    ok("no errors on the page", !errs.length, errs.join(" | "));
    await ctx.close();
  };
  // three pages at a time: each has a pool of workers of its own
  const queue = only.slice();
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const k = queue.shift(); try { await one(k); } catch (e) { say(`${k}: got to the end`, false, e.message); } } }));
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
