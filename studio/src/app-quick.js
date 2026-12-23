/*
 * Yagi Studio app: Quick Build, for people who want an antenna that's known to work rather than a design of their own (the
 * owner's wish, 2026-11-30: the full studio is too much for them). Pick one of the two DuvYagis that have been printed, built
 * and swept, then follow numbered steps: get the parts, print, check the print, cut the rods, put it together, mount it, and
 * an optional tune.
 *
 * Nothing here is its own copy: the lengths and spacing come from the presets (src/rf.js), and the files from the 3D print
 * tab's buildParts (src/parts.js) at the settings the tested builds used, so a change to the boom reaches Quick Build too.
 * The photos (src/quick/, scrubbed of all metadata) are of a similar build, a 6-element 915 MHz Yagi made for a colleague.
 * They sit beside the page in the web app and the Android app; the single-file page fetches them from the public site.
 */
(function (root) {
  "use strict";
  const YS = root.YS, A = YS.app, S = A.S;
  const { $, $$, esc } = A;

  /* What isn't in the presets: how often each was built, what it measured, and its pattern. */
  const BUILDS = {
    ten: { preset: "duvyagi", name: "10 dBd", long: "DuvYagi 10 dBd", gain: 10, beam: "about 50° wide", built: "Built 3 times",
      tested: "Built three times. Swept: SWR 1.35 at 910.525 MHz, through 270 mm of RG178.", bed: "256 x 256 mm, the rear piece laid corner to corner" },
    eight: { preset: "duvyagi8", name: "8 dBd", long: "DuvYagi 8 dBd", gain: 8, beam: "about 60° wide", built: "Built twice",
      tested: "Built twice. Swept: SWR 1.18 and 1.46 at 910.525 MHz, both used as they were.", bed: "256 x 256 mm, the boom laid corner to corner" },
  };
  const ALLOWANCE = 4;      // mm, added to the driven element in all, as the 3D print tab's gauge and labels have it and every tested build was cut
  const KERF = 1.5;         // mm lost to each cut, for how many rods the stock takes
  const BRASS = 304.8;      // mm, a 12 in brass rod
  const INCH = { 152: 6, 203: 8, 254: 10, 305: 12 };      // stock lengths offered for the aluminum, mm: inches
  /* The 3D print tab's settings for these files: the owner's 256 mm bed, corner to corner (both booms need it),
     hex nuts in the tail, M3 screws holding the rods, and full-size files, since the slicer's shrinkage setting does the scaling. */
  const OPTS = (d) => ({ bed: { x: 256, y: 256, z: 256, corner: true }, scale: 1, fit: YS.PARTS.FIT, allowance: ALLOWANCE, gauge: true, notches: true,
    label: true, brand: true, lengths: true, customText: d.boomText || "", mount: "mast", nut: "hex", screws: true, pilot: YS.PARTS.SCREW.pilot,
    pod: Object.assign({}, YS.POD.OPTIONS), radome: "none" });
  const SITE = "https://duvdivan.github.io/yagi-studio/";

  const Q = Object.assign({ pick: "eight", stock: 305, done: {} }, A.storage.read().quick || {});
  const save = () => A.storage.write({ quick: { pick: Q.pick, stock: Q.stock, done: Q.done } });
  const made = {};          // the print files, made once for each antenna: { result, design } or { busy } or { error }

  /* Each antenna from its preset: the rods by name, the boom as the 3D print tab plans it. */
  const info = {};
  function antenna(k) {
    if (info[k]) return info[k];
    const b = BUILDS[k], d = YS.PRESETS[b.preset](), els = d.elements.slice().sort((p, q) => p.x - q.x);
    d.screws = true;
    let dn = 0;
    const rods = els.map((e) => ({ name: e.type === "reflector" ? "R" : e.type === "driven" ? "DE" : "D" + (++dn), x: e.x - els[0].x, L: e.L, driven: e.type === "driven" }));
    const plan = YS.planParts(d, OPTS(d));
    return (info[k] = Object.assign({ key: k, design: d, rods, gap: d.gap, printLen: Math.round(plan.boom), pieces: plan.sections.length }, b));
  }
  const de = (a) => a.rods.find((r) => r.driven);
  const half = (a) => ((de(a).L + ALLOWANCE - a.gap) / 2).toFixed(1);       // each driven half, as guide.js and the boom's labels give it
  const alu = (a) => a.rods.filter((r) => !r.driven).map((r) => r.L);
  /* how many stock rods the aluminum takes: longest first, each sharing a rod with the longest that still fits */
  function sticks(lens, L) {
    const left = [...lens].sort((p, q) => q - p);
    let n = 0;
    while (left.length) {
      let room = L - left.shift();
      n++;
      for (let i = 0; i < left.length; i++) if (left[i] + KERF <= room) { room -= left[i] + KERF; left.splice(i--, 1); }
    }
    return n;
  }

  /* Photos: their captions double as alt text. In the web and Android apps they sit beside the page; elsewhere they come from
     the public site, and with no internet the caption stays. */
  const photoBase = root.ysWeb || root.ysNative ? "quick/" : SITE + "quick/";
  const shot = (f, cap, wide) => `<figure${wide ? ' class="qb-wide"' : ""}><img src="${photoBase}${f}.jpg" alt="${esc(cap)}" loading="lazy" data-cap><figcaption>${esc(cap)}</figcaption></figure>`;
  const todo = (what) => `<figure><div class="qb-todo"><span><b>Photo to come</b>${esc(what)}</span></div></figure>`;
  const shots = (...xs) => `<div class="qb-shots">${xs.join("")}</div>`;
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

  /* Each antenna seen from above, to scale, the driven element in the marker's orange. */
  function drawFig(a, el) {
    const W = el.clientWidth || 300, H = el.clientHeight || 170, mx = 34, top = 18, bot = 22;
    const k = (W - 2 * mx) / 400, ky = (H - top - bot) / 170, cy = top + (H - top - bot) / 2, boom = a.rods[a.rods.length - 1].x;
    const x = (v) => mx + (v + 10) * k;
    let s = `<rect x="${x(-32)}" y="${cy - 4}" width="${(boom + 42) * k}" height="8" rx="3" class="qb-boom"/>`;
    a.rods.forEach((r, i) => {
      const h = r.L * ky / 2;
      if (r.driven) s += `<line x1="${x(r.x)}" x2="${x(r.x)}" y1="${cy - h}" y2="${cy - 2}" class="qb-de"/><line x1="${x(r.x)}" x2="${x(r.x)}" y1="${cy + 2}" y2="${cy + h}" class="qb-de"/>`;
      else s += `<line x1="${x(r.x)}" x2="${x(r.x)}" y1="${cy - h}" y2="${cy + h}" class="qb-rod"/>`;
      if (W > 330 || i % 2 === 0 || i === a.rods.length - 1) s += `<text x="${x(r.x)}" y="${cy - h - 5}" text-anchor="middle">${r.name}</text>`;
    });
    s += `<text x="${x(boom) + 10}" y="${cy + 4}">→</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${a.long} seen from above, to scale">${s}</svg>`;
  }

  function template() {
    return `
    <div class="qb" id="view-quick">
      <div class="qb-wrap">
        <h1>Build a tested antenna</h1>
        <p class="qb-lede">Two Yagis for MeshCore US (910.525 MHz) that have been printed, built and measured. Pick one, print it, cut the rods to the lengths shown, and it works as it is. Tuning with a NanoVNA at the end is optional.</p>
        <p class="qb-note qb-narrow">The photos come from a similar build: a 6-element Yagi for 915 MHz, made for a colleague. The steps are the same, but its rods' lengths and spacing differ from these two antennas. Tap a photo to enlarge it.</p>
        <div class="qb-picks" id="qb-picks"></div>
        <div class="qb-main">
          <ol class="qb-steps" id="qb-steps"></ol>
          <aside class="qb-aside" id="qb-summary"></aside>
        </div>
        <p class="qb-foot">The lengths, spacing and files come from the same presets as Open in the full studio: DuvYagi 10 dBd (as built) and DuvYagi 8 dBd. For another frequency, another gain or a design of your own, use the full studio's tabs.</p>
      </div>
      <div class="qb-lb" id="qb-lb" hidden role="dialog" aria-modal="true" aria-label="Photo"><figure><img alt=""><figcaption></figcaption></figure></div>
    </div>`;
  }

  function renderPicks() {
    $("#qb-picks").innerHTML = Object.keys(BUILDS).map(antenna).map((a) => `
      <button class="qb-pick" data-k="${a.key}" aria-pressed="${a.key === Q.pick}">
        <h2>${a.name} <span class="qb-tag">${a.built}</span></h2>
        <div class="qb-fig" data-fig="${a.key}"></div>
        <div class="qb-facts">
          <div><b>${a.rods.length}</b><span>rods</span></div>
          <div><b>${a.printLen} mm</b><span>printed boom</span></div>
          <div><b>${a.pieces}</b><span>${a.pieces > 1 ? "pieces" : "piece"}</span></div>
          <div><b>${a.beam.replace("about ", "")}</b><span>beam</span></div>
        </div>
        <p class="qb-why">${a.tested}</p>
      </button>`).join("");
    drawFigs();
  }
  const drawFigs = () => $$("#view-quick [data-fig]").forEach((el) => drawFig(antenna(el.dataset.fig), el));

  function steps(a) {
    const al = alu(a), n = sticks(al, Q.stock), packs = Math.floor(20 / n), h = half(a), halves = Math.floor((BRASS + KERF) / (+h + KERF));
    const screws = al.length + 2, joint = a.pieces > 1;
    const cut = a.rods.map((r, i) => r.driven
      ? `<tr class="qb-de-row"><td>DE, driven</td><td class="qb-n">${h} mm</td><td>each of two halves, brass</td></tr>`
      : `<tr><td>${r.name}</td><td class="qb-n">${r.L.toFixed(1)} mm</td><td>${i === 0 ? "reflector, the longest" : "director"}, aluminum</td></tr>`).join("");
    return [
      { t: "Get the parts", b: `
        <ul>
          <li><b>Aluminum rod, 3 mm</b>: ${al.length} pieces. Listings often say "1/8 in (3 mm)": what matters is that it measures 3.00 mm, so check one with calipers. True 1/8 in (3.18 mm) won't fit the holes.
            <div>Stock length: <span class="qb-seg" id="qb-seg">${Object.keys(INCH).map((s) => `<button data-s="${s}" aria-pressed="${Q.stock === +s}">${INCH[s]} in</button>`).join("")}</span></div>
            <div class="qb-note">${Q.stock === 152 ? "6 in (152 mm) is too short for the reflector and the longest directors." : `With ${INCH[Q.stock]} in (${Q.stock} mm) rods you need <b>${n}</b>, so a pack of 20 makes ${packs} of these antennas.${Q.stock < 305 ? " At this length each rod takes a piece of its own. On 12 in (305 mm) stock some pieces take two rods, so less goes to waste." : ""}`}</div>
            <div>What the builds used: ${link("https://www.amazon.com/dp/B0BTYN3XMN", 'Feelers 6061 aluminum round rod, "1/8 in (3 mm)", 20 pcs')}, in 12 in (305 mm) lengths. That length isn't sold there now, only 6 and 8 in, and shorter rods waste more. So look for 12 in stock, from them or another seller.</div></li>
          <li><b>Brass rod, 1/8 in (3.175 mm), 12 in</b>, for the driven element's two ${h} mm halves. One rod gives ${halves >= 4 ? "four, enough for two antennas" : `${halves}: one antenna's pair and a spare`}. Brass takes solder; aluminum doesn't.
            <div>What the builds used: ${link("https://www.amazon.com/dp/B0DM6GH4R5", "LRVOJUY solid brass rod, 1/8 x 12 in, 10 pcs")}, which measures a true 1/8 in.</div></li>
          <li><b>Screws and nuts</b>: ${screws} M3 x 8 screws for the rods, 2 M3 x 16 and 1 M3 x 30 for the mount, 3 M3 hex nuts for the tail (the slots take square ones too)${joint ? ", and 2 M3 x 20 bolts with nuts for the boom's joint" : ""}.
            <div>Recommended: ${link("https://www.amazon.com/dp/B0FGV5FCBN", "M3 socket head screw assortment, 6 to 30 mm, 1120 pcs")}. It had every screw these builds need.</div></li>
          <li><b>Coax</b>: RG316 or RG178, with the connector your node takes (SMA or U.FL). About 250 to 300 mm.
            <div>What the builds used: ${link("https://www.amazon.com/dp/B092Z88R2T", "RG316 jumper, SMA male to SMA male, 50 cm, 3 pcs")}, each cut in half. Each half (250 mm) makes one antenna, with its plug ready for the node.</div></li>
          <li><b>For the mast</b>: 2 hose clamps, bands up to 15 mm wide. UV-resistant zip ties could work too.</li>
          <li><b>Neutral-cure silicone</b>, the electronics-safe kind (not the vinegar-smelling kind, which eats brass), to seal the solder window and where the coax leaves the boom.
            <div>What the builds used: ${link("https://www.amazon.com/dp/B0063U2RT8", "ASI 388 Clear Electronic Grade Silicone, 2.8 oz squeeze tube")}, made to be safe on brass and copper.</div></li>
          <li><b>Solder</b>, and a little flux if yours has no core.</li>
          <li><b>CA glue</b> (super glue), if you'd like the rods fixed for good. Optional.</li>
        </ul>
        <p><b>Tools:</b> calipers; small flush cutters for the aluminum; heavy wire cutters for the brass; a file; a multimeter that beeps for continuity; a soldering iron and a clip to keep its heat off the plastic; eye protection; fine sandpaper.</p>
        <div>What the builds used for the aluminum: ${link("https://www.amazon.com/dp/B0FGXNMZNS", "5 in micro flush cutters, 2 pack")}. They won't cut the brass.</div>
        <p><b>Optional:</b> a NanoVNA, to measure your antenna and fine-tune it. The builds so far worked as cut without it.</p>
        <div>What the builds used: ${link("https://www.amazon.com/dp/B08XNNVGM5", "AURSINC NanoVNA-H, 9 kHz to 1.5 GHz")}.</div>` },
      { t: "Print it", b: `
        <p><b>First, measure your filament's shrinkage.</b> Plastic shrinks as it cools, and that moves every rod's hole. Print the 100 mm test bar flat, in the filament you'll use, with the slicer's shrinkage at 100%. Let it cool fully, then measure its length with calipers. Enter that as the filament's shrinkage in the slicer: a bar that measures 99.65 mm means 99.65%. That's what generic ASA came to on a Bambu X2D. Yours will differ, so measure it.</p>
        <p>Then print the hole coupon, on the same plate as the boom. Then the boom${joint ? "'s two pieces" : ""}, the solder window's cap, and the mast mount.</p>
        <ul>
          <li>ASA is best, as it stands up to sun. PETG works too. Not carbon fiber filament: it conducts and spoils the antenna.</li>
          <li>Boom and mount: 0.2 mm layers, 5 walls, 40% infill, the Arachne wall generator.</li>
          <li>Supports: yes for the solder window. It's a little support, and the cap covers the window, so its finish doesn't matter. The slicer may also want supports for the nut slots at the back. They don't need any.</li>
          <li>Brim: none needed for the boom. The mount may like one, but it isn't required.</li>
          <li>In the slicer: X-Y hole compensation 0.125 mm.</li>
        </ul>
        <p>Needs a bed of ${a.bed}. For a smaller printer, open this antenna in the full studio's 3D print tab, which splits the boom to suit.</p>
        <div class="qb-files" id="qb-files"></div>` },
      { t: "Check the print", b: `
        <p>Try a rod in the coupon's holes: it should slide in snugly without forcing. Then set your calipers in the two notches on the boom's top: they should read 100.00 mm, within 0.15. If not, the shrinkage setting is off: fix it and print again. It doesn't only put the gauge's marks off. It moves the rods' holes too, so the spacing between the rods would be off, and the spacing is part of the design.</p>` },
      { t: "Cut the rods", b: `
        <p>Lay each rod in the V on the boom's top, its end against the wall by the 0, and cut at the middle of its mark. The gauge gets you close. For the closest match, cut a little long, then measure each rod with calipers and file it to length: the build in these photos came within 0.1 mm of every length. Each length is also written on the boom's side, beside its hole.</p>
        <p><b>Aluminum:</b> small flush cutters start the cut exactly where you put them. One face of their jaws cuts flat: turn that face toward the piece you're keeping, so its end comes out flat. Wear eye protection, because the cut-off piece can fly.</p>
        <p><b>Brass:</b> flush cutters won't cut it. Use heavy wire cutters, then file the ends flat.</p>
        <div class="qb-scroll"><table class="qb-table"><thead><tr><th>Rod</th><th>Cut to</th><th></th></tr></thead><tbody>${cut}</tbody></table></div>
        <p class="qb-note">The driven element's halves come to ${(de(a).L + ALLOWANCE).toFixed(1)} mm tip to tip with the 3 mm gap, ${ALLOWANCE} mm more than the model's ${de(a).L.toFixed(1)}, as the boom's gauge and labels have them. Every tested build was cut that way and came out under SWR 1.5 as it was. With a NanoVNA you can trim it (step 7). Without one, leave it.</p>
        ${shots(
          todo("A rod in the gauge's V, ready to cut"),
          shot("rods_cut", "The aluminum rods, cut."),
          shot("calipers", "Checking a rod with calipers: 134.98 mm, for a 135.0 mm design length."))}` },
      { t: "Put it together", b: `
        ${joint ? "<p>Slide the boom's tongue into its fork and bolt it, just snug.</p>" : ""}
        ${shots(shot("labels", "Each rod's name is printed on the boom's side, beside its hole. Check it before each rod goes in."))}
        <p class="qb-sub">1. The driven element first</p>
        <p>Do the two brass halves before any other rod, while the window is easy to reach. Push the coax's bare end into the opening in the boom's side, near its tail, until it comes out in the window. It runs inside the boom, past the reflector's middle, where it hardly affects the antenna. (This way out is new, from December 23, 2026, and not printed yet: try the coax in it before you solder.) Tin both brass halves and the coax, slide the halves in with a 3 mm gap, and solder with a clip on each rod to keep heat off the plastic.</p>
        ${shots(
          shot("coax_strip", "The coax pulled out through the window, its end stripped."),
          shot("coax_tin", "The braid twisted into one lead and tinned, beside the centre wire."),
          shot("solder_clip", "Soldering, with a clip on the brass to carry the heat away from the plastic."),
          shot("joint_done", "Done: the centre wire on one half, the braid on the other, and a gap between them."))}
        <p>Then check it with a multimeter's continuity (beep) setting. The connector's centre pin to the half with the centre wire should beep. The connector's outer shell to the other half should beep too.</p>
        <p class="qb-sub">2. Then the other rods</p>
        <p>Push each aluminum rod through its hole, longest at the back, and turn its screw in loosely. To centre it, measure with calipers from each end of the rod to the screw: the distance is short enough for them. Slide the rod until both sides read the same, then turn the screw in until it presses on the rod. Do the same for the driven element's two screws, keeping its gap in the middle of the window.</p>
        <p>Once every rod is screwed down, check again that the two brass halves don't connect: the centre pin to the outer shell must not beep. A stray strand of braid, or a half pushed across the gap, would short the feed.</p>
        <p class="qb-sub">3. Seal it</p>
        <p>If the cap's corners curled up as it printed, rub them flat on sandpaper laid on a flat surface. Fill the solder window with neutral-cure silicone and press the cap in. Seal round the coax where it comes out of the boom's side too. Give it a day to cure.</p>
        ${shots(
          todo("Silicone in the window, before the cap goes on"),
          shot("cap", "The cap pressed into the window, held by a small clamp while the silicone cures."))}` },
      { t: "Mount it", b: `
        <p>Push the nuts into the boom's tail, slide the tail into the mount with TOP up, fit the screws, and strap the mount to the mast with the hose clamps (or UV-resistant zip ties). Rods vertical for MeshCore. Point the front, the shortest rod's end, at where you want to reach. Take the coax back along the mount's side, tie it there, and run it down the mast, with a dip in it first so rain drips off. If your boom was printed before December 23, 2026, the coax comes out under the boom instead: tape it back tight against the underside, as run loosely across the reflector it raised one build's SWR from 1.2 to about 1.4 (see step 7).</p>
        ${shots(
          shot("tail_nuts", "The three nuts pushed into their slots in the tail."),
          todo("The tail sliding into the mount"),
          shot("clamp", "The back of the mount: the two hose clamps go through these slots."))}
        ${shots(shot("finished", "Finished. This is the similar build, the 6-element 915 MHz Yagi made for a colleague: yours will have its own rod lengths and spacing.", true))}
        <div class="qb-note qb-warn">On a roof or a mast: look up and stay well clear of power lines, ground the mast and coax as your local rules require, check permits, and don't raise it in wind or storms.</div>` },
      { t: "Tune it (optional)", b: `
        <p>Every one swept so far came out with SWR under 1.5 as cut. With a NanoVNA you can check yours: calibrate at the end of your coax over 850 to 970 MHz, the range you'll sweep (the screen then shows C, not C*), sweep, and the Tune tab says which rod to trim, if any. Under 1.5 at 910.525 MHz is good.</p>
        ${shots(
          shot("swr_screen", "A sweep of the similar build: SWR 1.42 at its 915 MHz target, fine to use as it is. The little step at 900 MHz is the NanoVNA, not the antenna: the C* at the screen's left edge means its calibration was made over another range. Calibrating over the sweep's range at the end of your coax takes it away."),
          shot("verdict", "The Tune tab on its best sweep, SWR 1.18: nothing worth trimming, so it says to leave it."))}
        <div class="qb-note">The Tune tab may also say your driven element "acts" a few millimetres shorter than you entered. It has said so on every build so far, even with the brass cut a hair long. The likely cause is the measurement, not the rods, though that isn't proven yet. Current on the outside of the coax, a hand near the cable, and a calibration made over another range (C* on the screen) all push that figure. Go by the Tune tab's recommendation and your SWR, not that one figure.</div>
        <p class="qb-sub">Where it is changes what you see</p>
        <p>Everything near the antenna changes the sweep, not only its rods. Lying flat on a table, the same antenna read SWR 3.36 at 915 MHz, and its lowest point moved down to about 887 MHz. Nothing was wrong with it.</p>
        ${shots(
          shot("on_table", "The same antenna lying on a table: a misleading place to sweep."),
          shot("table_vna", "Its sweep there: SWR 3.36 at 915 MHz, the valley down near 887 MHz."))}
        <p>The coax counts too. Held up and clear, this one read SWR 1.18 to 1.20 at 915 MHz with the cable pulled a little forward, away from the reflector, as it left the boom. With the cable run back across the reflector, it read about 1.4. That boom let the coax out just in front of the reflector. The boom here carries it past the reflector on the inside, to stop this.</p>
        ${shots(
          shot("coax_fwd", "Cable pulled forward, away from the reflector: SWR 1.20 at 915 MHz."),
          shot("coax_back", "Seconds later, the cable run back across the reflector: SWR 1.41."))}
        <p>So sweep it held up, rods vertical, at least 1 m from people, walls and furniture, with the coax kept off the rods. If a reading looks wrong, move the antenna or the cable and sweep again before you cut anything.</p>
        <div class="row qb-btns"><button class="btn primary" data-open="tune">Open ${esc(a.long)} in the Tune tab</button><button class="btn" id="qb-cal">How to calibrate the NanoVNA</button></div>
        <p class="qb-note">The Tune tab opens this antenna in the full studio, in place of the design you had open there. Undo brings that back.</p>` },
    ];
  }

  function render() {
    const a = antenna(Q.pick), list = steps(a), d = Q.done[Q.pick] || {}, count = list.filter((_, i) => d[i]).length;
    $("#qb-steps").innerHTML = list.map((s, i) => `
      <li class="qb-step${d[i] ? " done" : ""}"><div class="qb-num">${i + 1}</div>
        <h3>${s.t}<label><input type="checkbox" data-i="${i}" ${d[i] ? "checked" : ""}> Done</label></h3>
        <div class="qb-body">${s.b}</div></li>`).join("");
    $("#qb-summary").innerHTML = `
      <h4>${a.long}</h4>
      <div>${count} of ${list.length} steps done</div>
      <div class="qb-bar"><i style="width:${100 * count / list.length}%"></i></div>
      <dl><dt>Gain</dt><dd>${a.name}, about ${Math.pow(10, a.gain / 20).toFixed(1)} x a dipole's range</dd><dt>Beam</dt><dd>${a.beam}</dd><dt>Frequency</dt><dd>910.525 MHz, MeshCore US</dd>
      <dt>Rods</dt><dd>${a.rods.length}, on a ${a.printLen} mm boom</dd><dt>Prints</dt><dd>${a.pieces} boom ${a.pieces > 1 ? "pieces" : "piece"}, cap, mount, coupon</dd><dt>Measured</dt><dd>${a.tested.split(": ")[1]}</dd></dl>
      <p class="qb-why">For another frequency, a different gain or your own changes:</p>
      <div class="row" style="margin-top:6px"><button class="btn" data-open="design">Open it in the full studio</button></div>`;
    renderFiles();
  }

  /* Step 2's files: the test bar at once; the rest made on asking, as the 3D print tab makes them, which takes a few seconds. */
  function renderFiles() {
    const host = $("#qb-files");
    if (!host) return;
    const m = made[Q.pick], R = m && m.result;
    const rows = [`<tr><td>Test bar, 100 mm<div class="qb-note">Print it first, flat, to measure your filament's shrinkage.</div></td><td><button class="btn small" data-bar>Download</button></td></tr>`]
      .concat(R ? R.parts.map((p, i) => `<tr><td>${esc(p.name)}<div class="qb-note">${p.size.map((v) => v.toFixed(0)).join(" x ")} mm${p.placing ? ". " + esc(p.placing) : ""}</div></td><td><button class="btn small" data-part="${i}">Download</button></td></tr>`) : []);
    host.innerHTML = `
      <table class="qb-table qb-filetable"><tbody>${rows.join("")}</tbody></table>
      ${R ? `<div class="row qb-btns"><button class="btn primary" id="qb-all">Download everything</button>${A.binaryOK() ? '<button class="btn" id="qb-3mf">One 3MF of the parts</button>' : ""}<button class="btn" id="qb-notes">The build notes</button></div>
        <p class="qb-note">Print-ready STL files, lying as they print. The build notes give each part's settings and the hardware.</p>`
        : `<div class="row qb-btns"><button class="btn primary" id="qb-make" ${m && m.busy ? "disabled" : ""}>Make the boom, cap, mount and coupon</button></div>
        <p class="qb-note">${m && m.busy ? "Making the files…" : m && m.error ? "That didn't work: " + esc(m.error) : "They're made here, on your device, in a few seconds."}</p>`}`;
    $("[data-bar]", host).onclick = () => A.download("calibration-bar-100mm.stl", YS.meshToStl(YS.buildBar().mesh, "test-bar"), "model/stl");
    if (!R) { $("#qb-make", host).onclick = () => make(Q.pick); return; }
    const one = (p) => A.download(p.file, YS.meshToStl(p.mesh, p.id), "model/stl");
    const base = m.design.name.replace(/[^\w-]+/g, "_");
    const notes = () => A.download(`${base}_build_notes.txt`, YS.partsNotes(m.design, R), "text/plain");
    $$("[data-part]", host).forEach((b) => { b.onclick = () => one(R.parts[+b.dataset.part]); });
    $("#qb-all", host).onclick = async () => { for (const p of R.parts) await one(p); await notes(); };
    if ($("#qb-3mf", host)) $("#qb-3mf", host).onclick = async () => A.download(`${base}.3mf`, await YS.partsTo3mf(R.parts), "model/3mf");
    $("#qb-notes", host).onclick = notes;
  }

  async function make(k) {
    if (made[k] && (made[k].busy || made[k].result)) return;
    made[k] = { busy: true };
    if (Q.pick === k) renderFiles();
    try {
      const d = antenna(k).design, wasm = await YS.loadManifold();
      await new Promise((r) => setTimeout(r, 30));        // let "Making the files…" show before the work holds the page
      made[k] = { result: YS.buildParts(wasm, d, OPTS(d)), design: d };
    } catch (e) {
      made[k] = { error: (e && e.message) || String(e) };
    }
    if (Q.pick === k && S.view === "quick") renderFiles();
  }

  /** Opens the antenna in the full studio, on a tab, in place of the design open there (Undo brings that back). */
  function openInStudio(view) {
    const a = antenna(Q.pick);
    if (S.design.name !== a.design.name) {
      A.loadDesign(YS.PRESETS[a.preset](), true);
      A.toast(`Opened ${a.design.name}. Undo brings back the design you had open.`);
    }
    A.go(view);
  }

  function bind(host) {
    const lb = $("#qb-lb", host);
    host.addEventListener("click", (e) => {
      if (!lb.hidden) { lb.hidden = true; return; }
      const img = e.target.closest(".qb-shots img");
      if (img) { const big = $("img", lb); big.src = img.src; big.alt = img.alt; $("figcaption", lb).textContent = img.alt; lb.hidden = false; return; }
      const p = e.target.closest(".qb-pick");
      if (p) { Q.pick = p.dataset.k; save(); renderPicks(); render(); return; }
      const s = e.target.closest("#qb-seg button");
      if (s) { Q.stock = +s.dataset.s; save(); render(); return; }
      const o = e.target.closest("[data-open]");
      if (o) { openInStudio(o.dataset.open); return; }
      if (e.target.closest("#qb-cal") && A.calibrationGuide) A.calibrationGuide();
    });
    host.addEventListener("change", (e) => {
      if (!e.target.matches("input[data-i]")) return;
      (Q.done[Q.pick] = Q.done[Q.pick] || {})[e.target.dataset.i] = e.target.checked;
      save();
      render();
    });
    // a photo that can't load (the single-file page with no internet) leaves its caption, without a broken picture
    host.addEventListener("error", (e) => { if (e.target.matches && e.target.matches("img[data-cap]")) e.target.classList.add("qb-missing"); }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lb.hidden) lb.hidden = true; });
    if (root.ResizeObserver) new ResizeObserver(() => { if (S.view === "quick") drawFigs(); }).observe($("#qb-picks", host));
  }

  A.views.quick = {
    mount(host) { host.innerHTML = template(); bind(host); },
    show() { renderPicks(); render(); },
    refreshDesign() {},
    refreshResults() {},
    retheme() {},
  };

  /**
   * The first visit's welcome (the owner's choice, 2026-11-30): the full studio opens first, and this offers Quick Build.
   * onStudio runs if they choose the studio, which then asks what the antenna is for.
   */
  A.quickWelcome = (onStudio) => {
    A.modal(`<h2>Welcome to Yagi Studio</h2>
      <p>It designs Yagi antennas for 3D-printed booms: for any frequency, from the rods you have, and to the gain you want. If you'd rather just build one that's known to work, start with Quick Build.</p>
      <div class="kind-pick">
        <button class="btn kind-card qb-rec" id="w-quick"><b>Quick Build</b><span>Two tested antennas for MeshCore US. Print, cut, assemble: step by step.</span></button>
        <button class="btn kind-card" id="w-studio"><b>The full studio</b><span>Design your own, simulate it, print it, and tune it with a NanoVNA.</span></button>
      </div>
      <p class="note" style="margin-top:10px">Quick Build is always the first tab, and the studio's tabs are beside it.</p>`, (b, close) => {
      $("#w-quick", b).onclick = () => { close(); A.go("quick"); };
      $("#w-studio", b).onclick = () => { close(); if (onStudio) onStudio(); };
    });
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
