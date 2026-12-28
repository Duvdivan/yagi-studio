/*
 * How the app behaves round its calculations, in a browser, from the built page (2026-12-27): on a computer with one or two cores, and
 * where a page's policy blocks workers, everything still finishes; a Build check is always of the design on show; rods measured in
 * the Tune tab stay measured; dialogs, menus and tabs work from the keyboard; a saved design removed can be brought back; a file
 * dropped on the page opens; the parts make themselves again when anything they're made from changes; the 3D pattern's waves stop, start
 * and rest; and every kind of antenna fits a phone on every tab.
 *
 *     python build.py
 *     node tests/behaviour.js chrome [cores|blocked|stale|measured|keys|files|parts|waves|phone ...]      (all of them, side by side, in about a minute)
 *
 * It needs playwright-core (see CLAUDE.md for where it is on the owner's PC).
 */
const { chromium } = require("playwright-core"), path = require("path"), fs = require("fs"), http = require("http");
const PAGE = path.join(__dirname, "..", "dist", "yagi-studio.html"), URL_ = "file:///" + PAGE.split(path.sep).join("/"), only = process.argv.slice(3);
let bad = 0;
const say = [];
const reporter = (group) => { const lines = []; say.push([group, lines]); return (name, pass, detail) => { if (!pass) bad++; lines.push(`${pass ? "pass" : "FAIL"}  ${name}${detail === undefined ? "" : ": " + String(detail).replace(/\s+/g, " ").slice(0, 260)}`); }; };

(async () => {
  const b = await chromium.launch({ channel: process.argv[2] === "chromium" ? undefined : "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const open = async (ok, o = {}) => {
    const ctx = await b.newContext({ viewport: o.size || { width: 1400, height: 900 }, isMobile: !!o.phone, hasTouch: !!o.phone, acceptDownloads: true }), p = await ctx.newPage();
    p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
    await p.addInitScript((q) => { try { if (!localStorage.getItem("yagi-studio-v1")) localStorage.setItem("yagi-studio-v1", JSON.stringify({ radioAsked: true })); } catch (e) { } if (q) Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => q }); }, o.cores || 0);
    await p.goto(o.url || URL_);
    await p.waitForFunction(() => window.YS && YS.app && YS.app.S.rows && YS.app.S.rows.length > 1 && YS.app.solveIdle(), null, { timeout: 60000 });
    p.over = async () => { ok("no errors on the page", !p.errs.length, p.errs.join(" | ")); await ctx.close(); };
    return p;
  };
  const text = (p, q) => p.$eval(q, (e) => e.textContent);
  const until = (p, fn, arg, ms = 60000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

  const tests = {
    async cores(ok) {
      await Promise.all([1, 2].map(async (n) => {
        const p = await open(ok, { cores: n });
        await p.evaluate(() => YS.app.go("check"));
        ok(`${n} core${n > 1 ? "s" : ""}: the Build check finishes`, await until(p, () => /builds in/.test(document.querySelector("#t-status").textContent)), await text(p, "#t-status"));
        ok(`${n} core${n > 1 ? "s" : ""}: which rods matter`, await until(p, () => /matters most/.test(document.querySelector("#s-sentence").textContent)), await text(p, "#s-sentence"));
        await p.over();
      }));
    },
    async blocked(ok) {
      // the same page behind a content policy without workers: making one succeeds, and it dies without a word
      const html = fs.readFileSync(PAGE), srv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "worker-src 'none'" }); r.end(html); });
      await new Promise((r) => srv.listen(0, "127.0.0.1", r));
      const p = await open(ok, { url: `http://127.0.0.1:${srv.address().port}/` });
      ok("the workers are given up on, and the page does the work", await until(p, () => YS.app.pool.workers.length === 0), await p.evaluate(() => YS.app.pool.workers.length + " workers"));
      await p.evaluate(() => { YS.app.go("check"); });
      ok("the Build check finishes", await until(p, () => /builds in/.test(document.querySelector("#t-status").textContent), null, 90000), await text(p, "#t-status"));
      await p.evaluate(() => YS.app.go("print"));
      ok("the parts are made", await until(p, () => /Done in/.test(document.querySelector("#p-status").textContent), null, 90000), await text(p, "#p-status"));
      await p.over(); srv.close();
    },
    async stale(ok) {
      const p = await open(ok), gain = () => p.$eval("#h-gain-s", (e) => +(e.textContent.match(/Median ([\d.]+)/) || [0, NaN])[1]);
      await p.evaluate(() => YS.app.go("check")); await until(p, () => /builds in/.test(document.querySelector("#t-status").textContent));
      const first = await gain();
      await p.click("#t-run"); await p.evaluate(() => YS.app.loadDesign(YS.PRESETS.gcarc(), true));      // while it's running
      ok("a design opened during a check is checked in its turn", await until(p, () => /Median 7\./.test(document.querySelector("#h-gain-s").textContent) && !document.querySelector("#view-check").classList.contains("stale")), `${first} dBd, then ${await gain()}`);
      // a check of 20,000 builds takes a minute or more: another design opened in the middle stops it, and doesn't wait for its end
      const say = () => document.querySelector("#t-status").textContent;
      await p.fill("#t-n", "20000"); await p.press("#t-n", "Enter"); await p.click("#t-run");
      ok("a long check says how far it's got", await until(p, () => /[\d,]+ of 20,000 built/.test(document.querySelector("#t-status").textContent)), await p.evaluate(say));
      await p.fill("#t-n", "200"); await p.press("#t-n", "Enter"); await p.evaluate(() => YS.app.loadDesign(YS.PRESETS.duvyagi(), true)); const t0 = Date.now();
      ok("and stops when another design is opened", await until(p, () => /^200 builds in/.test(document.querySelector("#t-status").textContent), null, 30000) && Date.now() - t0 < 20000, `${await p.evaluate(say)} ${((Date.now() - t0) / 1000).toFixed(1)} s after`);
      await p.fill("#t-n", "400"); await p.press("#t-n", "Enter");
      await p.evaluate(() => { YS.app.go("design"); YS.app.loadDesign(YS.PRESETS.duvyagi8(), true); }); await p.waitForTimeout(300); await p.evaluate(() => YS.app.go("check"));
      ok("one opened on another tab too", await until(p, () => /Median 8\./.test(document.querySelector("#h-gain-s").textContent) && !document.querySelector("#view-check").classList.contains("stale")), await gain());
      await p.over();
    },
    async measured(ok) {
      const p = await open(ok, { cores: 8 });
      await p.evaluate(() => {
        const A = YS.app, d = A.S.design, t = d.tune, D2 = d.elements.find((e) => e.name === "D2"), real = JSON.parse(JSON.stringify(d));
        t.measured = { [D2.id]: { L: 142, x: 171.9 } };
        real.elements.find((e) => e.name === "D2").x = 171.9; real.elements.forEach((e) => { if (e.type === "director") e.L += 2.5; });
        t.readings = YS.sweep(YS.toSolver(real), Array.from({ length: 23 }, (_, i) => 880 + i * 3), { quality: "draft" }).map((r) => ({ f: r.f, swr: r.swr })); A.commit(); A.go("tune");
      });
      // from SWR alone the driven element's in doubt, so what needs no cutting is offered before new rods, and those before filing
      const cuts = () => [...document.querySelectorAll("#plan .option[data-opt]")].map((e) => (/file [\d.]+ mm/i.test(e.textContent) ? 2 : /No new rods/.test(e.textContent) ? 0 : 1));
      ok("the plan comes, the directors in it, and what can be undone first while it's in doubt", await until(p, () => !!document.querySelector('#plan [data-opt="directors"]')) && /Don't cut on this yet/.test(await p.textContent("#plan")) && (await p.evaluate(cuts)).every((v, i, a) => !i || v >= a[i - 1]),
        await p.evaluate(() => [...document.querySelectorAll("#plan .option[data-opt]")].map((e) => e.dataset.opt).join(", ")));
      await p.click('#plan [data-apply="directors"]');
      const x = await p.evaluate(() => YS.app.S.design.elements.find((e) => e.name === "D2").x);
      ok("a rod measured 4 mm further along is there in the design it becomes", Math.abs(x - 171.9) < 0.01, `${x} mm`);
      // a 75 ohm design, swept by a 50 ohm VNA
      const swr = await p.evaluate(() => {
        const A = YS.app, d = YS.PRESETS.duvyagi(); d.z0 = 75; A.loadDesign(d, true);
        const rows = YS.sweep(YS.toSolver(A.S.design), [900, 905, 910.525, 915, 920], { quality: "draft" }), g = rows.map((r) => YS.gammaOf(r.z, 50));
        A.loadSweep("# MHz S RI R 50\n" + rows.map((r, i) => `${r.f} ${g[i][0]} ${g[i][1]}`).join("\n"), "x.s1p");
        return [YS.swrOfGamma(A.S.design.tune.readings[2].g), rows[2].swr];
      });
      ok("a 50 ohm VNA's file reads right against a 75 ohm design", Math.abs(swr[0] - swr[1]) < 0.01, swr.map((v) => v.toFixed(3)).join(" and "));
      await p.over();
    },
    async keys(ok) {
      const p = await open(ok), focus = () => p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.textContent.trim().slice(0, 30)));
      await p.focus("#about"); await p.keyboard.press("Enter"); await p.waitForSelector(".modal");
      for (let i = 0; i < 12; i++) await p.keyboard.press("Tab");
      ok("a dialog keeps the Tab key in it", await p.evaluate(() => !!document.activeElement.closest(".modal")), await focus());
      await p.keyboard.press("Escape");
      ok("Escape closes it, and what opened it has the focus again", !(await p.$(".modal")) && await focus() === "about", await focus());
      await p.focus("#open"); await p.keyboard.press("Enter"); await p.waitForSelector(".menu"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown");
      const third = await focus(); await p.keyboard.press("Escape");
      ok("a menu goes by the arrow keys, and Escape leaves it", /first prototype/.test(third) && !(await p.$(".menu")) && await focus() === "open", third);
      await p.focus('#tabs [data-v="design"]'); await p.keyboard.press("ArrowRight");
      ok("the tabs go by the arrow keys", await p.evaluate(() => YS.app.S.view) === "check" && await p.$eval('#tabs [data-v="check"]', (e) => e.getAttribute("aria-selected") === "true"));
      await p.evaluate(() => YS.app.go("design"));
      const named = await p.evaluate(() => [...document.querySelectorAll("button, input, select, textarea")].filter((e) => e.offsetParent && !(e.textContent.trim() || e.getAttribute("aria-label") || e.title || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) || e.closest("label"))).map((e) => e.id || e.outerHTML.slice(0, 60)));
      ok("every control on the Design tab has a name for a screen reader", !named.length, named.join(", "));
      await p.over();
    },
    async files(ok) {
      const p = await open(ok);
      await p.evaluate(() => { const A = YS.app, st = A.storage.read(); A.storage.write({ library: Object.assign({}, st.library, { "Keep me": JSON.parse(JSON.stringify(A.S.design)) }) }); });
      const names = () => p.evaluate(() => Object.keys(YS.app.storage.read().library || {}));
      await p.click("#open"); await p.click('[data-del="Keep me"]');
      const gone = !(await names()).includes("Keep me");
      await p.click(".toast button");
      ok("a saved design removed comes back with Undo", gone && (await names()).includes("Keep me"), (await names()).join(", "));
      const drop = (name, body) => p.evaluate(([n, t]) => { const dt = new DataTransfer(); dt.items.add(new File([t], n)); document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); }, [name, body]);
      await drop("another.nec", await p.evaluate(() => YS.necDeck(YS.PRESETS.duvyagi8())));
      ok("a NEC deck dropped on the page opens", await until(p, () => YS.app.S.design.elements.length === 5, null, 5000), await p.evaluate(() => YS.app.S.design.name));
      await drop("broken.nec", "CM x\nCE\nGW 1 5 0 0 0 0 0 0.1 0.001\nGM 1 3 0 0 0 0.1 0 0\nGE 0\n");
      ok("one that can't be read says why, and leaves the design", await until(p, () => /GM card/.test((document.querySelector(".toast") || {}).textContent || ""), null, 5000) && await p.evaluate(() => YS.app.S.design.elements.length === 5));
      await p.over();
    },
    async parts(ok) {
      const p = await open(ok), done = (id = "p") => until(p, (q) => { const e = document.querySelector(`#${q}-status`); return e && e.offsetParent && /Done in/.test(e.textContent) && !/spin/.test(e.innerHTML); }, id);
      const size = (id = "p") => p.$eval(`#${id}-files`, (e) => e.textContent.replace(/\s+/g, " "));
      await p.evaluate(() => YS.app.go("print"));
      ok("the parts make themselves when the tab opens", await done(), (await size()).slice(0, 80));
      const before = await size(), at = () => p.$$eval("#view-print [data-gauge-at]", (n) => n.map((e) => e.textContent));
      const says = async (corner) => { const under = await p.evaluate((c) => !!YS.planParts(YS.app.S.design, { bed: { x: 256, y: 256, z: 256, corner: c }, mount: "mast", screws: true, allowance: 4 }).gauge.under, corner), w = await at(); return [w.length === 2 && w.every((t) => t === (under ? "under the boom" : "on top of the boom")), w[0]]; };
      const turned = await says(true), plan = () => p.$eval("#p-plan", (e) => e.textContent);
      ok("the 10 dBd starts out laid corner to corner, in two pieces", /Front boom/.test(before) && !/section 2/.test(before) && await p.isChecked("#p-corner"), before.slice(0, 80));
      ok("and it says what lying straight would take", /untick "Allow printing corner to corner": lying straight, it takes 3 pieces/.test(await plan()), (await plan()).slice(0, 260));
      await p.uncheck("#p-corner"); await p.waitForTimeout(400); await done();
      const straight = await says(false);
      ok("the gauge's box says which face it's on, however the boom is split", straight[0] && turned[0] && straight[1] !== turned[1], `straight: ${straight[1]}; corner to corner: ${turned[1]}`);
      ok("straight, it's three", /section 2/.test(await size()), (await size()).slice(0, 80));
      await p.reload(); await p.waitForFunction(() => window.YS && YS.app && YS.app.S.rows && YS.app.solveIdle(), null, { timeout: 30000 });
      await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(400); await done();
      ok("a no is kept", !(await p.isChecked("#p-corner")) && /section 2/.test(await size()));
      await p.click("#p-to-corner"); await p.waitForTimeout(400); await done();
      ok("and the button beside the count lays it back", await size() === before && await p.isChecked("#p-corner"));
      await p.evaluate(() => { const st = YS.app.storage.read().guide || {}; YS.app.storage.write({ guide: { bed: 256, bedY: 256, bedZ: 256, bedCorner: false, print: st.print } }); });
      await p.reload(); await p.waitForFunction(() => window.YS && YS.app && YS.app.S.rows && YS.app.solveIdle(), null, { timeout: 30000 });
      await p.evaluate(() => YS.app.go("print")); await p.waitForTimeout(400); await done();
      ok("a bed's size saved before this was the way counts as not having said", await p.isChecked("#p-corner") && await size() === before);
      await p.evaluate(() => { const d = YS.app.S.design; d.elements[d.elements.length - 1].x += 12; YS.app.commit(); YS.app.designChanged(true); }); await p.waitForTimeout(500); await done();
      ok("a rod moved makes them again", await size() !== before);
      await p.click("#p-3mf").catch(() => {});
      const got = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.click("#p-3mf")]).then(([d]) => d.suggestedFilename(), (e) => e.message);
      ok("one 3MF downloads", /\.3mf$/.test(got), got);
      await p.evaluate(() => { YS.app.loadDesign(YS.makeDesign(YS.moxon.make({ form: "rod" })), true); YS.app.go("print"); });
      ok("another kind's parts take their place", await done("mx-p") && /Bending jig/.test(await size("mx-p")), (await size("mx-p")).slice(0, 80));
      await p.selectOption("#mx-p-mount", "pod"); await p.waitForTimeout(400); await done("mx-p");
      const box = await p.$eval("#mx-p-view", (e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, innerHeight].map(Math.round); });
      ok("beside the pod's long list of choices the picture stays on the screen", box[0] > 0 && box[1] < box[2] && box[1] - box[0] > 250, `from ${box[0]} to ${box[1]} of ${box[2]}`);
      await p.over();
    },
    async waves(ok) {
      // how many pictures are drawn in a moment, on any 3D view
      const count = async (p, ms = 700) => { await p.evaluate(() => { const P = YS.GL.Stage.prototype; if (!P.__draw) { P.__draw = P.draw; P.draw = function (...a) { window.__n = (window.__n || 0) + 1; return P.__draw.apply(this, a); }; } window.__n = 0; }); await p.waitForTimeout(ms); return p.evaluate(() => window.__n); };
      // a busy computer draws them slowly, so give it a few seconds to show they're moving
      const moving = async (p) => { let n = await count(p); for (let k = 0; n <= 3 && k < 12; k++) n += await count(p, 500); return n; };
      const p = await open(ok), title = () => p.$eval("#pattern-3d .gl-play", (e) => e.title), press = () => p.evaluate(() => document.querySelector("#pattern-3d .gl-play").click());
      await p.evaluate(() => { YS.app.go("design"); document.querySelector("#gl").scrollIntoView({ block: "center" }); }); await p.waitForTimeout(500);
      const on = await moving(p);
      ok("the waves run on the Design tab, with a button to stop them", on > 3 && await title() === "Stop the waves", `${on} pictures`);
      await press(); await p.waitForTimeout(150);
      const off = await count(p);
      ok("pressed, they stop, and nothing more is drawn", off === 0 && await title() === "Show the waves running out", `${off} pictures`);
      await p.reload(); await until(p, () => window.YS && YS.app && YS.app.S.rows && YS.app.solveIdle());
      await p.evaluate(() => { YS.app.go("design"); document.querySelector("#gl").scrollIntoView({ block: "center" }); }); await p.waitForTimeout(500);
      ok("stopped, they stay stopped the next time", await count(p) === 0 && await title() === "Show the waves running out");
      await press(); await p.waitForTimeout(150);
      ok("and pressed again, they run", await moving(p) > 3 && await title() === "Stop the waves");
      await p.evaluate(() => YS.app.go("cut")); await p.waitForTimeout(400);
      ok("on another tab they rest", await count(p) === 0);
      await p.evaluate(() => { YS.app.loadDesign(YS.makeDesign(YS.moxon.make({ form: "rod" })), true); YS.app.go("design"); }); await p.waitForTimeout(400); await until(p, () => YS.app.solveIdle() && !!YS.app.S.detail); await p.waitForTimeout(900);
      const kind = await p.evaluate(() => { const c = [...document.querySelectorAll('canvas[id$="gl"]')].find((e) => e.offsetParent); c.scrollIntoView({ block: "center" }); return { title: c.parentElement.querySelector(".gl-play").title, said: /bumps on it come from the mast/.test(document.body.innerText) }; });
      await p.waitForTimeout(300);
      ok("another kind's picture has them too, and says the mast makes the bumps", kind.title === "Stop the waves" && kind.said && await moving(p) > 3, JSON.stringify(kind));
      await p.over();
      // where the system asks for less motion they wait to be asked for
      const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" }), q = await ctx.newPage();
      await q.addInitScript(() => { try { localStorage.setItem("yagi-studio-v1", JSON.stringify({ radioAsked: true })); } catch (e) { } });
      await q.goto(URL_); await until(q, () => window.YS && YS.app && YS.app.S.rows && YS.app.solveIdle());
      await q.evaluate(() => { YS.app.go("design"); document.querySelector("#gl").scrollIntoView({ block: "center" }); }); await q.waitForTimeout(500);
      const calm = await count(q); await q.evaluate(() => document.querySelector("#pattern-3d .gl-play").click()); await q.waitForTimeout(150);
      ok("where the system asks for less motion they wait, and run when asked", calm === 0 && await moving(q) > 3);
      await ctx.close();
    },
    async phone(ok) {
      const make = { yagi: "YS.PRESETS.duvyagi()", "twobeam": "YS.twobeam.make({ angle: 90 })", moxon: 'YS.moxon.make({ form: "rod" })', corner: 'YS.corner.make({ size: "big" })', loopyagi: "YS.loopyagi.make({ n: 4 })", biquad: 'YS.biquad.make({ size: "big", feed: "flat" })', hb9cv: "YS.hb9cv.make({})",
        dipole: 'YS.dipole.make({ f0: 910.525, band: [903, 918], cap: 4.7, mast: { on: true, d: 42, behind: 250 } }).design' };
      await Promise.all([[390, 844], [360, 640]].map(async ([w, h]) => {
        const p = await open(ok, { phone: true, size: { width: w, height: h } }), wide = [];
        for (const [k, code] of Object.entries(make)) {
          await p.evaluate((c) => { YS.app.loadDesign(YS.makeDesign(eval(c)), true); }, code);
          for (const v of ["design", "check", "cut", "print", "tune"]) {
            await p.evaluate((q) => YS.app.go(q), v); await p.waitForTimeout(120);
            const [sw, cw] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
            if (sw > cw + 1 || cw !== w) wide.push(`${k} ${v} ${sw}/${cw}`);
          }
        }
        ok(`${w} x ${h}: nothing wider than the screen, on any tab of any kind`, !wide.length, wide.join(", ") || `${Object.keys(make).length} kinds, 5 tabs each`);
        await p.over();
      }));
    },
  };
  await Promise.all(Object.entries(tests).filter(([k]) => !only.length || only.includes(k)).map(async ([k, fn]) => { const ok = reporter(k); try { await fn(ok); } catch (e) { ok("ran to its end", false, e.message.split("\n")[0]); } }));
  await b.close();
  for (const [g, lines] of say) console.log(`\n${g}\n${lines.join("\n")}`);
  console.log(bad ? `\n${bad} FAILED` : "\nAll passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
