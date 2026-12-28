/*
 * Yagi Studio app, part 1: shared state, undo, the solve loop, and small UI helpers.
 * Plain DOM with no framework, so the whole tool is one HTML file that runs offline.
 */
(function (root) {
  "use strict";
  const YS = root.YS;
  const A = (YS.app = {});

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (v, d) => (v === undefined || v === null || !isFinite(v) ? "–" : Number(v).toFixed(d === undefined ? 1 : d));
  const mmToIn = (mm) => mm / 25.4;
  Object.assign(A, { $, $$, esc, fmt, mmToIn });

  /* ------------ state ------------ */
  const S = (A.S = {
    design: null, view: "design", quality: "normal",
    range: null, rangeAuto: true, cursor: 0, points: 81,
    rows: null, detail: null, solveMs: 0, solvedQuality: "",
    pinned: null, nec: null, server: false,
    history: [], future: [], snapshot: "", patternMode: "3d",
  });

  /* Plain-language meanings, shown from the small ? buttons. */
  const GLOSSARY = {
    swr: ["SWR", "How well the antenna takes power from the cable. 1.0 is perfect. Under 1.5 is good, and under 2 is usable. At SWR 2, about 11% of the power bounces back, a 0.5 dB loss."],
    bedcorner: ["Corner to corner", "A long part can lie across the bed's diagonal, which is longer than either side: about 360 mm on a 256 mm square bed, less what the part's width and brim need. Turn it in your slicer by the angle the file list gives. The corners have to be usable, and on some printers they aren't: purge lines, clips and the wipe tower can take them. A long part on the diagonal is also likelier to lift at its ends, so give it a brim."],
    printfit: ["Rod holes", "How much wider than the rod to model each hole, before the slicer's hole compensation. Print the coupon first: it has holes from 0.10 under to 0.10 over each rod's size. Use the one that grips the rod without bending it, and allow a little more, as a boom's longer holes print tighter than the coupon's."],
    printscrews: ["Screws holding the rods", "A hole in the boom's back at each rod's middle, a little under M3, so an M3 x 8 screw cuts its own thread and presses on the rod. The driven element's halves get one each, either side of the solder window. Print the coupon first and try its three screw holes with a rod in place: use the smallest one the screw goes into without splitting the plastic. In the model, a screw at a rod's middle changes nothing. The two on the driven element move the tuning by about 1 MHz, so fit them before you trim on the VNA, and leave them in."],
    printgauge: ["The rod-cutting gauge", "A V along the top of the boom, or along its underside where the top bends too much for a rod to lie on it (turn the boom over to use it), with a mark for each rod's length. Lay a rod in the V, its end against the wall by the 0, and cut it at the middle of its mark, which is 0.6 mm wide: 0.3 mm short at one edge, 0.3 mm long at the other. The names go with the marks, not with the holes near them: R is the reflector, DE each half of the driven element, and D1, D2 and so on the directors. If tuning changes a rod, make the boom again. Leave the gauge off to cut with calipers or the Cut list's guide."],
    printcheck: ["The check notches", "Two notches in the boom's top, or in its underside when the gauge is there, 100 mm apart between their inner walls. Set your calipers' outside jaws into the notches and close them on the plastic between them. If it reads 100.00 mm, within about 0.15 mm, the print is true and so are the gauge's marks. They're open to the boom's edge so that hole compensation can't move them."],
    podtested: ["What's been tried", "Built, and up on a pole: a pod in ASA with a pouch cell, a Heltec V4 and a PeakMesh Pro in it (held with tape, as it came before the pegs), a 7 W solar panel on its top, no hood, and a 10 dBd DuvYagi in its socket. Quick Build has it step by step. Printed and working too: its ring, the finial, the seal in TPU, and the magnet base's feet. Two earlier cores held the battery well but were tight on the board, so the slots are looser now. The other batteries, boards, tops and ports, the power button, the drip hood as it's drawn now, and the bolt-on mounts are checked on the computer only."],
    podboard: ["Node boards", "The Heltecs and the XIAO kits slide into slots by their edges. The RAK WisBlock bases screw onto posts with M2.5 x 6 self-tapping screws. Measure yours before you print: the V4 and the RAK19007 are from measurements and the maker's model, and some of the others' heights are estimates."],
    podcharger: ["Solar charger", "Two pegs on the core, over the board, for a PeakMesh Pro (30 x 20 mm). The body stands 5 mm taller for its plugs. A small test plate comes with the files, to try your charger on first. There's no room for it over a RAK base."],
    podbore: ["Inside width", "How wide the tube is inside. Leave it empty, and it's the least that holds the battery, the board and the ports you choose, from 55 mm up. Every part follows it: the ring, the O-ring and the magnet base too, so don't mix parts of pods of different widths."],
    podswitch: ["Power button", "A 12 mm latching push button in the base, between the battery and the board. A 47 kilohm resistor in one of its light's wires dims the light and saves the battery. The battery then stands over it, so the pod is about 13 to 18 mm taller, and wider if the ports need it."],
    podtop: ["The top", "Solar-ready: a blind threaded hole for a pointed finial now, or a solar roof or a panel's cap later. A swivel mount: made one with the body, for a camera-style solar panel. Sealed: nothing can go on it. SMA or N: for an antenna straight up, on an insert that screws in over an O-ring."],
    podhood: ["Drip hood", "A steep collar over the joint between the ring and the body, so rain drips off outside it. The O-ring does the sealing; this keeps the water away from it. It needs supports under its foot, and its bottom 2.5 cm at half speed: printed at full speed, one failed."],
    margin: ["Past the band", "How far past each end of your band the SWR and F/B limits must still hold. A real antenna comes out a little off the model, because of the plastic, the coax and the model itself: the first DuvYagi's best match was 9 MHz off. Trimming the driven element on a VNA brings the SWR down again, but not the F/B, so this room is what keeps a build that's a little off within your limits. It starts at 0.5% of the target, about 4.6 MHz at 915 MHz. At 0 the limits hold only inside the band, so a small error in the build can break them."],
    favor: ["Make the best of", "What the search improves once a design has your gain and keeps your limits. Shortest boom: the shortest that holds your gain, and on it the most gain at the radio (after what the rods lose as heat and the SWR sends back), with a little credit for F/B: 0.05 dB for each dB, up to 30 dB. Lowest SWR: the best match. Highest F/B: the least from behind. Both: whichever of those two is worse gets raised. These three pay with a longer boom or another rod, and stop counting at SWR 1.04 and F/B 40 dB, which no real build holds on to. Polishing scores the same way, on the boom you have."],
    boomtext: ["Your own text", "Anything you'd like on the boom: your name, call sign, a phone number, a club or the antenna's name. It stands out from a side wherever there's a clear stretch, 5 mm tall, or smaller if it has to be to fit. Up to 40 characters: capitals, digits, spaces and - . , : ' / ( ) # +. Lowercase becomes capitals, and anything else is left out."],
    forgiving: ["Forgiving?", "A short Build check of each polished design: 48 simulated builds with every rod cut and placed about 0.3 mm off, and the driven element trimmed on a VNA, as you would. Yes means 9 in 10 or more keep SWR under your limit at the target, Mostly 6 in 10 or more, and Fussy fewer: build that one with more care. The Build check tab does the full version."],
    gain: ["Gain", "How much stronger the signal is straight ahead than from a reference antenna. dBd compares with a plain dipole, dBi with an ideal point source; dBi is always 2.15 higher. Every 3 dB doubles the power."],
    fb: ["Front-to-back", "How much stronger the antenna is straight ahead than straight behind. F/B 20 dB means 1/100 of the power goes directly backward. Higher means it ignores more from directly behind."],
    fr: ["Front-to-rear", "Like front-to-back, but against the strongest lobe anywhere in the rear half, not just straight behind. It's the more honest number."],
    z: ["Feed impedance", "What the cable sees at the feed. R is the resistance and should be near 50 ohms. X is the leftover reactance and should be near 0. Trimming the driven element changes X much more than R."],
    bw: ["Beamwidth", "How wide the main beam is between its half-power points. A narrow beam has more gain but has to be aimed better."],
    eff: ["Efficiency", "The share of the power that's radiated rather than heating the rods. With metal rods this is usually well above 95%."],
    valley: ["The valley", "The lowest point of the SWR curve. On most Yagis the directors decide where it sits, and the driven element decides how deep it is. Trimming the driven element barely moves it."],
    quality: ["Accuracy", "How finely the rods are divided. Draft is about 0.1 ohm from Reference on typical designs and much faster, so it's used while you drag and while designing and polishing."],
    gap: ["Feed gap", "The space between the two halves of the driven element at the center. Set it first, then trim: it's hard to change once the coax is soldered."],
    gapRods: ["The gap and the rods", "Real rods keep their length when you move them apart, so a wider gap makes the driven element longer tip to tip. Each mm of gap then counts about twice: once for the length, and once for the wire. Untick it to hold tip to tip fixed and see the gap on its own."],
    rods: ["The rods", "The reflector (R) is the longest, at the back. The driven element (DE) is the one the coax feeds, cut in two at its middle. The directors (D1, D2 and so on) stand in front of it and aim the beam forward. Positions are measured from the reflector."],
    dipmast: ["The mast beside a vertical dipole", "A metal mast beside a vertical dipole acts like a Yagi's reflector. About a quarter wave away (80 to 100 mm at 910 MHz), the dipole beams away from it: about 5 dBi away and minus 4 toward. Further out the pattern rounds out but keeps a ripple, about 6 dB at 250 mm and 4.6 dB at 400 mm, as the mast's and the dipole's waves add in some directions and cancel in others. It shifts the match too, so the design sizes the match with the mast in the model, as a 2 m steel rod. A wooden, fiberglass or plastic pole does none of this. Mounted on a wall, a short arm puts the wall behind it in the same way."],
    dipcap: ["The capacitor in the dipole's match", "A dipole is about 73 ohm, and a hairpin across the feed can't bring that to 50 on its own, as it can a Yagi's driven element. A capacitor in series with the coax's center conductor, after the hairpin, finishes the job. It's a standard value, so it can be bought, and the rod's and the hairpin's lengths are sized around it: 3.9, 4.7 or 5.6 pF all give an SWR near 1.15 across 902 to 928 MHz. Use a C0G (NP0) ceramic chip: other ceramics drift with temperature. None leaves the dipole unmatched, near 1.45. An open stub of coax can stand in for the capacitor: see its own help."],
    stub: ["An open coax stub in place of the capacitor", "A short piece of coax, open at its far end, acts as a capacitor: the longer, the bigger, about 0.28 pF a millimeter for RG178 here. It goes where the capacitor goes, in series: the feed coax's center conductor to the stub's braid, the stub's center conductor to the upper half. So its braid isn't grounded: keep it short and tucked along the arm beside the hairpin, not hanging toward the dipole. Cut its end clean, the center well clear of the braid, and seal it with neutral cure silicone, as water in the open end changes it a lot. Cut it a little long and trim it on the VNA; it only gets shorter. Its velocity factor is the datasheet's, which can be a couple of percent off: the trim takes that out. It's modeled as an ideal line, without its small loss."],
    radome: ["In a pipe", "A tube over the antenna takes the wind and keeps rain and ice off the joints and the solder: commercial collinears stand in fiberglass. White Schedule 40 PVC pressure pipe is cheap and works at these frequencies, but test a scrap first: heat it in a microwave beside a cup of water for a minute, and if it warms, it soaks up signal (some gray or dark pipe does). Paint it, not metallic, or it yellows and goes brittle in the sun. 1 1/4 in leaves the stubs about 5 mm from the wall. The parts get collars that center the rod in the bore and the mast cap a socket for the pipe's end, with a drain. The plastic lowers the antenna's frequency a little, and the model leaves it out: sweep it in its pipe and trim the top rod."],
    collinear: ["Sections: a collinear", "One section is the sleeve dipole. With two or three, the rod goes on up in sections joined end to end, and at each joint a short loop of copper wire, folded down beside the rod below, delays the current so each section's runs in step with the one below. They add toward the horizon: a flatter beam that reaches further level, and less goes up and down. Two sections give about 4.7 dBi, three about 5.9, against a dipole's 2.2. The sections are longer than a half wave and the loops shorter than a quarter wave, which the model found best; a quarter-wave loop, the textbook's, turns the section above against the one below. The loops are modeled as real wire, so their nearness to the rod is in, and their wire's thickness and spacing matter nearly as much as their length. It's matched tight at your target and looser across the band: a node stays on one channel. Not built yet: the joints and loops aren't tried."],
    sleeve: ["Where the dipole goes", "On an arm out from the mast, the dipole stands beside it, on the boom's own printed parts, and a metal mast makes its pattern lopsided: the Design tab shows how much. On top of a mast or of the node pod, it's a sleeve dipole: the lower half is a brass tube with the coax up its middle, soldered to the tube's top at the feed, and a printed hub there holds the rod above, the tube and the match. The tube's length is a quarter wave of the line inside it, so it chokes off current that would otherwise run down the outside of the coax and make the coax part of the antenna. Nothing is beside it, so it's round; what's under it, the mast or the pod, isn't in the model. Use a ferrite choke on the coax below as well."],
    round: ["Round it", "How even the dipole is all round it: the gain in its strongest direction over its weakest, with the rod upright. A lone dipole is within a fraction of a dB. A metal mast beside it makes it lopsided, as it reflects; the further away, the less, though it never quite goes."],
    coil: ["A coil or a hairpin across the feed", "Off unless you tick it: Yagi Studio's own designs match on the driven element's length alone. A coil or hairpin is a bit of wire soldered from one half of the driven element to the other, beside the coax (also called a beta match). With the driven element cut a little short, it brings the feed up to 50 ohm, so the rods can be spaced for gain and the match fixed afterwards. One turn of 22 AWG wire, 1/4 in across, is about 15 nH. A hairpin is the same thing as a U of wire: 22 AWG, legs 5 mm apart, about 13 mm long, does what that coil does, and you can bend it shorter or longer on the VNA. The Tune tab offers one where it could save new rods. It's modeled without its loss, and it doesn't change the gain or the pattern. The NEC and YagiCAD files leave it out."],
    metal: ["The rods' metal", "Any of these works. On the 10 dBd DuvYagi, with every rod in one metal, the model gives 10.15 dBd in copper, 10.13 in aluminum, 10.11 in brass and 9.91 in stainless steel, so only stainless costs anything: about 0.2 dB. Aluminum is light, cheap and easy to cut, but takes solder only with special flux, so the driven element is often brass, which solders easily. Copper solders well too, but it's soft and bends easily. It darkens outdoors, which does no harm here. Stainless is stiff and doesn't corrode, but it's hard to solder. Plain and galvanized steel aren't offered. Ideal has no loss at all (10.20 dBd), only for comparing."],
    cap: ["A capacitor in series at the feed", "Off unless you tick it: trimming the driven element does the same job, and a capacitor at 915 MHz is a fiddly part. A small capacitor between the coax's center wire and its half of the driven element takes reactance off, as if the element were shorter: a driven element that's a little long can be put right without filing. With a coil or hairpin across the feed it makes an L network, which can match a resistance other than 50 ohm. Use a C0G (NP0) chip capacitor, 0603 or 0805, with the shortest leads you can: at these frequencies a lead's few millimeters matter. The Tune tab offers one for an antenna that's already built. It's modeled as an ideal capacitor. The NEC and YagiCAD files leave it out."],
    wire: ["The coax's leads in the gap", "The coax feeds the two halves of the driven element through its thin center wire and its braid, and those few millimeters of lead add a little inductance: about 9 ohm at 910 MHz for a 3 mm gap. The model leaves that out unless you tick this. Tick it for a split driven element fed straight by coax, and enter your coax's center wire (0.3 mm for RG178). The gain stays the same, but the match shifts, so a real driven element finishes a little shorter than the plain model expects. Keep the leads short: bare wire longer than the gap adds more, above all if it sticks out sideways. The figure comes from a model of the rod's real shape, not from a measurement."],
    bends: ["Bent rods", "A rod bent along the boom changes its distance from its neighbors. That matters most for the driven element and the first director, which are closest. Bends sideways and rods a little off center hardly matter, except the driven element's: if the coax hangs near the rods, one half longer than the other can change the SWR a lot. Tune my antenna can work that out. Gain is rarely hurt, but the match can be, so bending the driven element or D1 is also a free way to tune."],
    folded: ["Folded dipoles", "A folded dipole raises the feed resistance about four times, and needs a 4:1 balun to match it. On a LoRa Yagi it gains little: modeled on the 6-rod DuvYagi it had the same gain and the same SWR bandwidth as a split element, since the directors set that bandwidth and a LoRa signal is far narrower than it anyway. It also has no tips to trim. It can make more sense for other uses: a design with a very low feed resistance, near 12 ohm, or a DC path across the feed to drain static. It's not offered here yet."],
    guide: ["Cutting guide", "A 3D-printed block that sets each rod's length. It's as accurate as your print, so calibrate first, and measure the guide and your first rod before trusting it. Rods need about ±0.3 mm."],
    radio: ["Radio settings", "Bandwidth, spreading factor and coding rate don't change the antenna, which only cares about the frequency. They decide the link: a higher spreading factor or a narrower bandwidth hears weaker signals, but each message stays on the air longer. Every node on a network has to use the same frequency, bandwidth and spreading factor."],
    endcap: ["Flat rod ends", "A solid rod with flat ends acts slightly longer than the open tube the math assumes: about 0.1 radii per end. This was measured with a separate full-surface model. Leave it on for solid rods."],
    mast: ["Metal mast", "A pole parallel to vertical rods couples to them. It's modeled as a centered metal pipe, so it's only used with vertical rods."],
    ground: ["Over ground", "The pattern with its reflection from real ground, which sets how high the beam points. It assumes the antenna is at least a wavelength up, so the ground doesn't change the feed impedance."],
    coaxout: ["Where the coax runs", "The coax's shield is soldered to one half of the driven element, so current also runs back along the outside of the shield, and the coax becomes one more rod of the antenna. Where it hangs then changes the SWR. Tell the model where it runs while you measure, and the fit won't blame your rods for what the coax does. Set it again if you move the coax."],
    cable: ["Cable to the VNA", "A cable between the feed and the VNA changes the reading. Loss makes SWR look better than it is, and its length rotates R and X. If you measure through a pigtail soldered to the antenna, enter it here."],
    sigma: ["Typical error", "About 2 in 3 parts fall within this amount and nearly all within twice it. ±0.3 mm is careful work with calipers and a file."],
    trim: ["Trim on the VNA", "Each simulated build gets its driven element (or the part that's trimmed on this kind of antenna) trimmed for the lowest SWR at the target, as you'd do with a VNA."],
    fit: ["How the fit works", "It finds how much longer or shorter each group of rods (or loops, or whatever this antenna is made of) would have to act for the model to match your readings. A rod can act short because it was cut short, or because of something the model doesn't include, so treat it as a working explanation, not proof."],
  };
  A.help = (key) => `<button type="button" class="help" data-help="${key}" aria-label="Help: ${esc(GLOSSARY[key] ? GLOSSARY[key][0] : key)}">?</button>`;

  let tipEl = null;
  /** Puts a box beside a point, below and to its right unless that runs off the window. */
  const beside = (el, x, y, up) => {
    const b = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
    el.style.left = Math.max(8, Math.min(W - b.width - 8, x)) + "px";
    el.style.top = Math.max(8, y + b.height + 8 <= H ? y : up === undefined ? H - b.height - 8 : up - b.height) + "px";
  };
  A.showTip = (html, x, y) => {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tipbox"; tipEl.setAttribute("role", "tooltip"); document.body.appendChild(tipEl); }
    tipEl.innerHTML = html;
    tipEl.hidden = false;
    beside(tipEl, x + 14, y + 14, y - 10);
  };
  A.hideTip = () => { if (tipEl) tipEl.hidden = true; };

  /* The small ? buttons. Pointing at one shows its meaning while you point; a click or a tap keeps it open, so a long one can be
     scrolled, until you press elsewhere, press it again or press Escape. */
  let helpEl = null, helpFor = null, kept = false;
  const shutHelp = () => { if (helpEl) helpEl.hidden = true; if (helpFor) { helpFor.classList.remove("open"); helpFor.removeAttribute("aria-expanded"); } helpFor = null; kept = false; };
  const showHelp = (btn, keep) => {
    const g = GLOSSARY[btn.dataset.help];
    if (!g) return;
    if (helpFor && helpFor !== btn) shutHelp();
    if (!helpEl) { helpEl = document.createElement("div"); helpEl.id = "help-text"; document.body.appendChild(helpEl); }
    helpFor = btn; kept = !!keep;
    helpEl.className = "tipbox" + (keep ? " stay" : "");
    helpEl.setAttribute("role", keep ? "note" : "tooltip");
    helpEl.innerHTML = `<b>${esc(g[0])}</b><br>${esc(g[1])}`;
    helpEl.hidden = false; helpEl.scrollTop = 0;
    btn.classList.toggle("open", kept); btn.setAttribute("aria-describedby", "help-text"); btn.setAttribute("aria-expanded", String(kept));
    const b = btn.getBoundingClientRect();
    beside(helpEl, b.left, b.bottom + 7, b.top - 7);
  };
  const helpAt = (e) => (e.target.closest ? e.target.closest("[data-help]") : null);
  document.addEventListener("pointerover", (e) => { const b = helpAt(e); if (b && e.pointerType === "mouse" && !kept) showHelp(b, false); });
  document.addEventListener("pointerout", (e) => { if (helpAt(e) && !kept) shutHelp(); });
  document.addEventListener("focusin", (e) => { const b = helpAt(e); if (b && !kept && b.matches(":focus-visible")) showHelp(b, false); });
  document.addEventListener("focusout", (e) => { if (helpAt(e) && !kept) shutHelp(); });
  document.addEventListener("click", (e) => {
    const b = helpAt(e);
    if (!b) return;
    e.preventDefault(); e.stopPropagation();        // inside a label or a summary, it's the help that opens, not the box or the section
    if (helpFor === b && kept) shutHelp(); else showHelp(b, true);
  }, true);
  document.addEventListener("pointerdown", (e) => { if (kept && !helpAt(e) && !(helpEl && helpEl.contains(e.target))) shutHelp(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && helpFor) { shutHelp(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener("scroll", (e) => { if (helpFor && !(helpEl && helpEl.contains(e.target))) shutHelp(); }, true);

  let toastTimer = null;
  /** A line at the foot of the page. act: [label, what it does], such as Undo; then it stays longer. */
  A.toast = (text, act) => {
    let t = $(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = text;
    if (act) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = act[0];
      b.onclick = () => { t.hidden = true; act[1](); };
      t.appendChild(b);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, Math.max(act ? 8000 : 3200, 55 * text.length));      // a longer one stays long enough to read
  };

  /**
   * A built-in dialog, because the page's frame may refuse alert, confirm and prompt. The page behind it is out of reach while it's
   * open, by the keyboard too; Escape or a press outside closes it; and what you were on has the focus again when it goes.
   */
  const open = [];
  let named = 0;
  A.modal = (html, onOpen) => {
    const back = document.createElement("div"), was = document.activeElement;
    back.className = "modal-back";
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
    const box = back.firstChild, title = box.querySelector("h2");
    if (title) { if (!title.id) title.id = "dialog-" + (++named); box.setAttribute("aria-labelledby", title.id); }
    const close = () => {
      if (!back.isConnected) return;
      back.remove();
      document.removeEventListener("keydown", onKey);
      open.splice(open.indexOf(back), 1);
      if (back.onclosed) back.onclosed();      // what a dialog has to stop, however it's closed: its button, Escape, a press outside, Android's Back
      const under = open[open.length - 1];
      if (under) under.inert = false; else { $("#app").inert = false; document.documentElement.classList.remove("has-modal"); }
      if (was && was.isConnected && was !== document.body && !was.closest("[inert]")) was.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      if (open[open.length - 1] !== back) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab") return;
      // Tab goes round inside it
      const stops = $$("button, input, select, textarea, a[href], summary, [tabindex]", box).filter((q) => !q.disabled && q.tabIndex >= 0 && q.getClientRects().length);
      if (!stops.length) { e.preventDefault(); return; }
      const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
      if (e.shiftKey ? at === first || at === box || !box.contains(at) : at === last || !box.contains(at)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    // closed by a press that starts and ends outside, so selecting text in it and letting go outside doesn't
    let outside = false;
    back.addEventListener("pointerdown", (e) => { outside = e.target === back; });
    back.addEventListener("click", (e) => { if (e.target === back && outside) close(); });
    document.addEventListener("keydown", onKey);
    if (open.length) open[open.length - 1].inert = true; else { $("#app").inert = true; document.documentElement.classList.add("has-modal"); }
    open.push(back);
    document.body.appendChild(back);
    if (onOpen) onOpen(back, close);
    if (back.isConnected && !back.contains(document.activeElement)) box.focus({ preventScroll: true });
    return close;
  };

  /** A menu under its button: arrow keys go up and down it, Escape or a press elsewhere closes it. */
  A.menu = (anchor, html, onOpen) => {
    $$(".menu").forEach((m) => m.remove());
    const m = document.createElement("div");
    m.className = "menu"; m.setAttribute("role", "menu");
    m.innerHTML = html;
    document.body.appendChild(m);
    const b = anchor.getBoundingClientRect();
    beside(m, b.left, b.bottom + 5);
    const items = () => $$("button", m).filter((q) => !q.disabled);
    items().forEach((q) => q.setAttribute("role", "menuitem"));
    const close = (back) => { m.remove(); document.removeEventListener("pointerdown", away, true); if (back === true && anchor.isConnected) anchor.focus({ preventScroll: true }); };
    const away = (e) => { if (!m.contains(e.target)) close(); };
    m.addEventListener("keydown", (e) => {
      const list = items(), k = list.indexOf(document.activeElement), to = { ArrowDown: k + 1, ArrowUp: k - 1, Home: 0, End: list.length - 1 }[e.key];
      if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); close(true); } else if (to !== undefined) { e.preventDefault(); list[(to + list.length) % list.length].focus(); }
    });
    setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    if (onOpen) onOpen(m, close);
    const first = items()[0];
    if (first) first.focus({ preventScroll: true });
    return close;
  };

  /** Reads a length: millimeters by default, and inches where hardware is sold in them. */
  A.parseLen = (txt) => {
    const t = String(txt).trim().toLowerCase().replace(/(\d),(?=\d)/g, "$1.");      // a decimal comma, as most of Europe types it and its phones' number pads offer
    const frac = t.match(/^(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)\s*(in|inch|inches|")$/);      // 1/8 in, 5 3/4 in
    if (frac) return ((+frac[1] || 0) + frac[2] / frac[3]) * 25.4;
    const inch = t.match(/^(\d*\.?\d+|\d+\.)\s*(in|inch|inches|")$/);
    if (inch) return parseFloat(inch[1]) * 25.4;
    return /^-?(\d*\.?\d+|\d+\.)\s*(mm)?$/.test(t) ? parseFloat(t) : NaN;
  };

  /**
   * Wires a number box: updates as you type, commits on Enter or leaving the box, and steps with the
   * arrow keys (0.1; Shift 1; Alt 0.01). Returns nothing; get and set work on the live model.
   */
  /** A box that takes a minus: an iPhone's number pad hasn't got one, so there it gets the whole keyboard. */
  A.signed = (input) => { if (root.ysWeb && root.ysWeb.ios) input.inputMode = "text"; };
  A.bindNum = (input, o) => {
    const dec = o.decimals === undefined ? 1 : o.decimals;
    if (o.min < 0) A.signed(input);
    const show = () => { const v = o.get(); input.value = isFinite(v) ? Number(v).toFixed(dec).replace(/\.?0+$/, (m) => (m.startsWith(".") ? "" : m)) : ""; };
    const valid = (v) => isFinite(v) && (o.min === undefined || v >= o.min) && (o.max === undefined || v <= o.max);
    show();
    // was: the value when the box was entered, to go back to if what's typed ends up unreadable (emptied, or "146x"), as each key on
    // the way has already set the part that could be read. dirty: set, but not committed yet (an arrow key's step)
    let was = NaN, dirty = false;
    input.addEventListener("focus", () => { was = o.get(); dirty = false; });
    input.addEventListener("input", () => {
      const v = o.parse ? o.parse(input.value) : A.parseLen(input.value);
      const good = valid(v);
      input.classList.toggle("bad", !good);
      if (good) { o.set(v, false); dirty = true; }
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { input.blur(); return; }
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const st = (e.shiftKey ? 1 : e.altKey ? 0.01 : 0.1) * (o.stepScale || 1) * (e.key === "ArrowUp" ? 1 : -1);
      const v = +(o.get() + st).toFixed(4);
      if (valid(v)) { o.set(v, false); dirty = true; show(); }
    });
    input.addEventListener("change", () => {
      input.classList.remove("bad");
      const v = o.parse ? o.parse(input.value) : A.parseLen(input.value), typed = input.value.trim();
      dirty = false;
      if (valid(v)) o.set(v, true);
      else if (valid(was)) { o.set(was, true); if (typed) A.toast(`"${typed}" can't go there, so the box is back to what it was.`); }
      show();
    });
    input.addEventListener("blur", () => { input.classList.remove("bad"); if (dirty) { dirty = false; o.set(o.get(), true); } show(); });
    // a redraw puts the model's value back in the box, but never into the box being typed in: there it would turn "45." back
    // into "45" before the next digit came, so decimals couldn't be typed (found on a phone, on the Moxon's sizes)
    input._refresh = () => { if (document.activeElement !== input) show(); };
  };

  /* ------------ undo, autosave ------------ */
  const STORE = "yagi-studio-v1";
  const storage = {
    read: () => { try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch (e) { return {}; } },
    /** False when the browser wouldn't keep it (a private window, blocked site data, storage full): Save has to say so. */
    write: (o) => { try { localStorage.setItem(STORE, JSON.stringify(Object.assign(storage.read(), o))); return true; } catch (e) { return false; } },
  };
  A.storage = storage;

  A.commit = () => {
    const now = JSON.stringify(S.design);
    if (now === S.snapshot) return;
    if (S.snapshot) S.history.push(S.snapshot);
    if (S.history.length > 200) S.history.shift();
    S.future.length = 0;
    S.snapshot = now;
    storage.write({ design: S.design });
    A.updateUndo();
  };
  A.updateUndo = () => {
    const u = $("#undo"), r = $("#redo");
    if (u) u.disabled = !S.history.length;
    if (r) r.disabled = !S.future.length;
  };
  /**
   * Another design is open: the last one's figures aren't its, so they go. Until its own come, the screens say it's working (an
   * experimental kind can take seconds), and an answer still on its way for the old one is dropped when it lands.
   */
  let opened = 0;
  const forget = () => { opened++; S.rows = null; S.detail = null; $("#app").classList.add("solving"); };

  A.undo = () => {
    if (!S.history.length) return;
    S.future.push(S.snapshot);
    S.snapshot = S.history.pop();
    swap("Undid");
  };
  /** The design an Undo or a Redo brings back. The figures follow it to its own frequency; and where what changed isn't on this screen, it says so. */
  const swap = (did) => {
    const was = S.design;
    forget();
    S.design = JSON.parse(S.snapshot);
    if (S.design.f0 !== was.f0) S.cursor = S.design.f0;
    A.designChanged(true);
    A.updateUndo();
    storage.write({ design: S.design });
    const bare = (d) => { const q = Object.assign({}, d); delete q.tune; delete q.goals; return JSON.stringify(q); };
    if (S.design.name !== was.name) A.toast(`Back to "${S.design.name}".`);
    else if (bare(S.design) === bare(was)) { if (JSON.stringify(S.design.tune) !== JSON.stringify(was.tune)) { if (S.view !== "tune") A.toast(`${did} a change on the Tune tab.`); } else A.toast(`${did} a change to your goals.`); }
  };
  A.redo = () => {
    if (!S.future.length) return;
    S.history.push(S.snapshot);
    S.snapshot = S.future.pop();
    swap("Redid");
  };

  /** Loads a whole new design. */
  A.loadDesign = (d, keepHistory) => {
    if (keepHistory) { A.commit(); A.remember(S.design); }
    const before = S.design;
    forget();
    S.design = JSON.parse(JSON.stringify(d));
    if (!S.design.tune) S.design.tune = A.emptyTune();
    if (!keepHistory) { S.history.length = 0; S.future.length = 0; S.snapshot = ""; }
    S.rangeAuto = true;
    S.cursor = S.design.f0;
    S.pinned = null; S.nec = null;
    // drawn before it's kept: a design the page can't show mustn't become the one it opens with next time
    try { A.designChanged(true); } catch (err) { S.design = before; if (before) A.designChanged(true); throw err; }
    if (A.plan) A.plan.opened();
    A.commit();
  };

  /**
   * The designs that were open before this one, the last few, for the Open menu: opening a preset and closing the page used to lose
   * an unsaved design for good, as Undo doesn't outlive the page. Not those that are saved, or a preset nobody touched.
   */
  const RECENT = 5;
  A.remember = (d) => {
    if (!d || !d.elements) return;
    const st = storage.read(), text = JSON.stringify(d), same = (q) => q && JSON.stringify(q) === text, lean = (q) => { const c = JSON.parse(JSON.stringify(q)); delete c.tune; c.elements.forEach((e) => delete e.id); return JSON.stringify(c); };
    if (same((st.library || {})[d.name]) || Object.values(YS.PRESETS).some((p) => { const q = p(); return q.name === d.name && lean(q) === lean(d); })) return;
    storage.write({ recent: [{ at: Date.now(), design: JSON.parse(text) }].concat((st.recent || []).filter((q) => q.design && q.design.name !== d.name)).slice(0, RECENT) });
  };

  A.emptyTune = () => ({ readings: [], measured: {}, range: null, sample: false, free: { directors: true, driven: true, reflector: false } });

  /* ------------ the solve loop: latest wins, draft first while dragging ------------ */
  A.autoRange = () => {
    const d = S.design;
    // (never more than half the target each way: a target of 9 MHz, or the first figure of one being typed, swept from under zero)
    const half = Math.min(0.5 * d.f0, Math.max(0.03 * d.f0, (d.band[1] - d.band[0]) * 0.9)), inside = (f) => Math.min(1.5 * d.f0, Math.max(0.5 * d.f0, f));
    const round = d.f0 > 500 ? 1 : d.f0 > 100 ? 0.5 : 0.1;
    S.range = [Math.max(round, Math.floor(Math.min(d.f0 - half, inside(d.band[0])) / round) * round), Math.ceil(Math.max(d.f0 + half, inside(d.band[1])) / round) * round];
  };
  A.freqs = (count) => {
    const [a, b] = S.range, n = count || S.points, out = [];
    for (let i = 0; i < n; i++) out.push(a + (b - a) * i / (n - 1));
    return out;
  };

  let running = false, wanted = null, settleTimer = null;
  /** No solve running or waiting: what's shown is the design as it stands (the browser tests wait on it). */
  A.solveIdle = () => !running && !wanted;
  A.requestSolve = (mode) => {
    wanted = wanted === "full" ? "full" : (mode || "full");
    clearTimeout(settleTimer);
    pump();
  };

  async function pump() {
    if (running || !wanted) return;
    const mode = S.rows ? wanted : "full", mine = opened;      // with nothing worked out yet, there's no sweep for a cursor to move on
    wanted = null;
    running = true;
    const started = performance.now();
    try {
      const solver = YS.toSolver(S.design);
      if (mode === "cursor") {
        const det = await A.pool.run("detail", { solver, f: S.cursor, quality: S.quality }, "ui");
        if (mine === opened) S.detail = det;
      } else {
        // a kind with many rods (the corner reflector's 27) asks for draft, about 0.2 ohm from normal on it, and fewer points
        const ks = (A.KINDS[A.kind()] || {}).solve || {};
        const q = mode === "drag" ? "draft" : ks.quality || S.quality;
        const rows = await A.pool.sweep(solver, A.freqs(ks.points), q);
        const det = await A.pool.run("detail", { solver, f: S.cursor, quality: q, grid: mode === "drag" ? [37, 73] : [61, 121] }, "ui");
        if (mine === opened) Object.assign(S, { rows, detail: det, solveMs: performance.now() - started, solvedQuality: q });
      }
      if (mine === opened) { $("#app").classList.remove("solving"); A.onResults(); }
    } catch (err) {
      A.toast("The solver stopped: " + err.message + " Undo your last change, or reload the page. Your design is kept.");
    }
    running = false;
    if (mode === "drag" && !wanted) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => A.requestSolve("full"), 160);
    }
    pump();
  }

  /* ------------ the kind of antenna: each has its own path through the same tabs ------------
     The open design's kind sits on #app as data-kind, and style.css hides whatever is marked data-for another kind, so
     each kind's screens show only what's about it (the owner's wish, 2026-11-17): a Yagi never sees a mast offset or a
     stub, a dipole never sees directors, boom lengths or F/B. New design is where the paths part. */
  A.KINDS = { yagi: { name: "Yagi", what: "a beam, aimed one way" }, dipole: { name: "Vertical dipole", what: "all round", experimental: true } };      // experimental: not built yet
  A.kindTests = [];     // the kinds src/app-kinds.js's A.addKind registers (the Moxon and those after it): { kind, test(design) }
  A.kind = () => {
    for (const k of A.kindTests) if (k.test(S.design)) return k.kind;
    return YS.twobeam && YS.twobeam.isTwoBeam(S.design) ? "twobeam" : YS.dipole && YS.dipole.isDipole(S.design) ? "dipole" : "yagi";     // twobeam: src/app-twobeam.js adds it to KINDS
  };
  /* Kinds with screens of their own on each tab, and the prefix of their hosts' ids: a two-beam Yagi (src/app-twobeam.js),
     a Moxon (src/app-moxon.js). Each module puts its screens in A.kindViews[kind]. */
  A.kindViews = {};
  A.KIND_HOST = { twobeam: "tb" };      // and each kind A.addKind registers (src/app-kinds.js)
  /** The open tab's view: the kind's own screen if it has one, or the tab's. */
  A.ownView = (view) => { const v = A.kindViews[A.kind()]; return (v && v[view]) || null; };
  A.activeView = () => A.ownView(S.view) || A.views[S.view];
  A.applyKind = () => {
    const k = A.kind(), app = $("#app"), badge = $("#kind-badge");
    const was = app && app.dataset.kind;
    if (app && was !== k) app.dataset.kind = k;
    if (badge) { badge.textContent = A.KINDS[k].name; badge.title = `This design is a ${A.KINDS[k].name.toLowerCase()}: ${A.KINDS[k].what}. New design starts another kind.`; }
    const exp = $("#exp-badge");
    if (exp) exp.hidden = !A.KINDS[k].experimental;      // on every tab while an untested kind is open
    // a kind with screens of its own (a two-beam Yagi, a Moxon): when the kind changes to or from it the open tab swaps its screen
    if (A.ready && was && was !== k && (A.kindViews[was] || A.kindViews[k])) A.go(S.view);
  };

  /** Something in the design changed. full: redraw the forms as well. */
  A.designChanged = (full) => {
    A.applyKind();
    if (S.rangeAuto) A.autoRange();
    if (!S.cursor) S.cursor = S.design.f0;
    A.renderChrome();
    A.renderLive();
    const view = A.activeView();
    if (view && view.refreshDesign) view.refreshDesign(full);
    A.requestSolve(full ? "full" : "drag");
  };

  /** Whether the browser can print this page: not when it's shown inside another. */
  A.canPrint = () => { try { return window.top === window.self && !!window.print; } catch (e) { return false; } };

  /** The open design's figures at its target, in the bar on every tab, and stuck to the top of the Design tab on a phone. */
  A.renderLive = () => {
    const el = $("#live");
    if (!el) return;
    const on = S.view !== "quick" && !(S.view === "design" && A.planStage && A.planStage() !== "antenna" && !A.ownView("design"));
    el.hidden = !on;
    if (!on) return;
    if (!S.rows || S.rows.length < 2) { el.innerHTML = `<span class="busy"><i class="turning"></i>Working it out…</span>`; return; }
    const f0 = S.design.f0, at = (k) => A.interp(S.rows, f0, k), swr = at("swr"), [cls, word] = A.swrClass(swr), v = A.valleyOfRows(S.rows), dbd = A.kind() === "yagi" || A.kind() === "twobeam";
    el.innerHTML = `<span title="${word} at ${fmt(f0, 3)} MHz"><i class="${cls}"></i>SWR <b>${fmt(swr, 2)}</b></span><span title="Gain at the target"><b>${fmt(at(dbd ? "gainDbd" : "gainDbi"), 1)}</b>${dbd ? "dBd" : "dBi"}</span>`
      + (A.kind() === "dipole" ? "" : `<span title="Front-to-back at the target">F/B <b>${fmt(Math.min(at("fb"), 60), 0)}</b>dB</span>`) + `<span title="Where the SWR is lowest">valley <b>${fmt(v.f, 1)}</b></span>`;
  };

  A.onResults = () => {
    const st = $("#status");
    if (st) st.textContent = `${S.solveMs.toFixed(0)} ms · ${S.solvedQuality}`;
    A.renderLive();
    const v = A.activeView();
    if (v && v.refreshResults) v.refreshResults();
  };

  /* ------------ small analysis helpers ------------ */
  /** The value of a row's field at any frequency, by interpolating the sweep. */
  A.valleyOfRows = (rows) => {
    let b = rows[0], idx = 0;
    rows.forEach((r, i) => { if (r.swr < b.swr) { b = r; idx = i; } });
    let f = b.f;
    if (idx > 0 && idx < rows.length - 1) {
      const y0 = Math.log(rows[idx - 1].swr), y1 = Math.log(rows[idx].swr), y2 = Math.log(rows[idx + 1].swr), den = y0 - 2 * y1 + y2;
      if (den > 0) f += 0.5 * (y0 - y2) / den * (rows[1].f - rows[0].f);
    }
    return { f, swr: b.swr };
  };
  A.interp = (rows, f, key) => {
    if (f <= rows[0].f) return rows[0][key];
    for (let i = 1; i < rows.length; i++) {
      if (f <= rows[i].f) { const t = (f - rows[i - 1].f) / (rows[i].f - rows[i - 1].f); return rows[i - 1][key] + t * (rows[i][key] - rows[i - 1][key]); }
    }
    return rows[rows.length - 1][key];
  };
  A.swrClass = (swr) => (swr <= 1.5 ? ["good", "Good match"] : swr <= 2 ? ["warn", "Usable"] : ["bad", "Poor match"]);
  /**
   * The stretch over which SWR stays under a limit without a break: the one the target's in, else the nearest to it. (It was the first
   * and the last frequency under it, however high the SWR rose between two valleys.)
   */
  A.swrWindow = (rows, limit) => {
    const f0 = S.design.f0, runs = [];
    let a = -1;
    const cross = (i, j) => rows[i].f + (rows[j].f - rows[i].f) * Math.min(1, Math.max(0, (limit - rows[i].swr) / (rows[j].swr - rows[i].swr || 1)));
    rows.forEach((r, i) => {
      if (r.swr <= limit && a < 0) a = i;
      if (a >= 0 && (r.swr > limit || i === rows.length - 1)) {
        const b = r.swr > limit ? i - 1 : i;
        runs.push([a > 0 ? cross(a, a - 1) : rows[a].f, b < rows.length - 1 ? cross(b, b + 1) : rows[b].f]);
        a = -1;
      }
    });
    const far = ([lo, hi]) => (f0 >= lo && f0 <= hi ? 0 : Math.min(Math.abs(lo - f0), Math.abs(hi - f0)));
    return runs.length ? runs.reduce((p, q) => (far(q) < far(p) ? q : p)) : null;
  };

  /* Ground constants: relative permittivity and conductivity in S/m. */
  const GROUNDS = { poor: [5, 0.001], average: [13, 0.005], good: [20, 0.03], sea: [80, 5], perfect: [1e6, 1e6] };
  A.GROUNDS = { poor: "Poor (dry, rocky)", average: "Average", good: "Good (moist)", sea: "Salt water", perfect: "Perfect" };

  /**
   * The elevation pattern over ground, by the method of images with Fresnel reflection. fieldCuts run
   * round the elevation plane in 1 degree steps; the rods' orientation picks which and which polarization.
   */
  A.overGround = (metrics, design) => {
    const cut = design.polarization === "vertical" ? metrics.fieldCuts.e : metrics.fieldCuts.h;
    const [er, sigma] = GROUNDS[design.ground.kind] || GROUNDS.average;
    const w = 2 * Math.PI * metrics.f * 1e6, eps0 = 8.854e-12;
    const ec = [er, -sigma / (w * eps0)];
    const k = 2 * Math.PI * metrics.f / 299792.458, h = design.ground.height;
    const csqrt = (c) => { const m = Math.hypot(c[0], c[1]), a = Math.sqrt((m + c[0]) / 2), b = Math.sqrt((m - c[0]) / 2); return [a, c[1] < 0 ? -b : b]; };
    const { cx } = YS;
    const out = { angles: [], db: [], peak: -Infinity, takeoff: 0 };
    for (let el = 0; el <= 180; el++) {
      const a = el * Math.PI / 180, sinp = Math.sin(a), cosp = Math.cos(a);
      const root2 = csqrt([ec[0] - cosp * cosp, ec[1]]);
      const G = design.polarization === "vertical"
        ? cx.div(cx.sub([ec[0] * sinp, ec[1] * sinp], root2), cx.add([ec[0] * sinp, ec[1] * sinp], root2))
        : cx.div(cx.sub([sinp, 0], root2), cx.add([sinp, 0], root2));
      const up = cut[180 + el], dn = cut[180 - el];
      const ph = k * h * sinp;
      const total = cx.add(cx.mul(up, [Math.cos(ph), Math.sin(ph)]), cx.mul(G, cx.mul(dn, [Math.cos(ph), -Math.sin(ph)])));
      const db = 20 * Math.log10(Math.max(cx.abs(total), 1e-6));
      out.angles.push(el);
      out.db.push(db);
      if (db > out.peak) { out.peak = db; out.takeoff = el; }
    }
    return out;
  };

  /* ------------ getting files in and out ------------ */
  /** What the hosted page's viewer offers, if it's running in one. Absent when opened as a plain file. */
  A.capability = async (name) => {
    try { return root.claude && root.claude.use ? await root.claude.use(name) : null; } catch (e) { return null; }
  };

  /**
   * Asks what to call a file, filled in with its usual name, the extension kept (the owner, 2026-11-08). Android's own save
   * screen already asks, so there it isn't asked twice. Resolves to the name, or null if cancelled.
   */
  A.askFileName = (name) => new Promise((resolve) => {
    if (root.ysNative) return resolve(name);
    const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const close = A.modal(`<h2>Save the file as</h2>
      <div class="row" style="flex-wrap:nowrap;align-items:center;gap:4px"><input class="txt-in" id="fn-stem" maxlength="120" autocomplete="off" aria-label="File name"><span class="mono">${esc(ext)}</span></div>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="fn-go">Save</button><button class="btn" id="fn-no">Cancel</button></div>`, (b, cl) => {
      const input = $("#fn-stem", b);
      input.value = stem;
      const go = () => { const v = input.value.trim().replace(/[\\/:*?"<>|]+/g, "_"); if (!v) return; cl(); finish(v + ext); };
      $("#fn-go", b).onclick = go;
      $("#fn-no", b).onclick = () => { cl(); finish(null); };
      input.onkeydown = (e) => { if (e.key === "Enter") go(); };
      input.focus(); input.select();
    });
    // Escape or a tap outside closes it as a cancel
    const watch = setInterval(() => { if (!document.querySelector("#fn-stem")) { clearInterval(watch); finish(null); } }, 300);
    void close;
  });

  /** The open design as a file, to keep or share: every kind's, from its cut list. It asks what to call it. */
  A.saveDesignFile = async () => {
    const name = await A.askFileName(YS.fileName(S.design.name) + ".json");
    if (name) A.download(name, JSON.stringify(S.design, null, 1), "application/json");
  };

  A.download = async (name, text, type) => {
    if (root.ysNative) {
      try {
        if (await root.ysNative.save(name, text, type)) A.toast(`Saved ${name}`);
      } catch (e) {
        A.toast("That wasn't saved: " + e.message + " Copy works instead.");
      }
      return;
    }
    if (root.ysWeb) {
      const saved = await root.ysWeb.save(name, text);
      if (saved !== null) {
        if (saved) A.toast(`Saved ${name}`);
        return;
      }
    }
    const host = await A.capability("downloads");
    if (host && typeof text !== "string") { A.toast(`${name} can't be saved from here. Download the STL files instead.`); return; }
    if (host) {
      // the hosted viewer saves only some file types: the rest travel as .txt, unchanged inside
      const allowed = /\.(txt|json|md|csv)$/i.test(name), filename = allowed ? name : name + ".txt";
      try {
        await host.save({ filename, data: text });
        if (!allowed) A.toast(`Saved as ${filename}. Remove the .txt to use it.`);
      } catch (e) {
        if (e.code !== "declined") A.toast("That wasn't saved: " + e.message + " Copy works instead.");
      }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  /* Whether a binary file (a 3MF) can be saved: everywhere but the Android app from before 1.9, whose bridge carries only text. */
  A.binaryOK = () => !root.ysNative || !!root.ysNative.binary;

  /* STEP files (src/step.js): not where the browser can't check OpenCascade's fingerprint (crypto.subtle needs a secure page).
     The Android app carries OpenCascade inside it. */
  A.stepOK = () => A.binaryOK() && !!(root.crypto && root.crypto.subtle) && typeof fetch === "function";

  /**
   * Asks first, then downloads OpenCascade (once), makes the parts again with it and saves them as STEP files in one zip.
   * make(manifold, stepKit) returns buildParts's result with stepKit; name is the zip's name, without .zip.
   */
  A.stepFiles = (make, name) => {
    const O = YS.STEP.OCC;
    A.modal(`<h2>STEP files, for editing in CAD</h2>
      <p>Yagi Studio makes its print files as meshes of triangles. For STEP files it needs OpenCascade, a CAD geometry engine, ${root.ysNative
        ? "which comes inside the app, so it loads that first"
        : `so it downloads that the first time (about ${O.mb} MB, from jsDelivr, a public library server; your browser keeps it after that)`}, then makes
      every part again with it. That takes from a few seconds to about a minute, and the ${root.ysNative ? "app" : "page"} may not respond while it works.</p>
      <p>Flat faces, round holes and turned shapes come out as true surfaces you can edit. The fillets and rounded edges come out as many
      small flat faces, and so does the mast clamp, which Yagi Studio has only as a mesh. The node pod and the sleeve dipole aren't made
      as STEP yet. The files are full size, without the shrinkage scaling the STL files may have.</p>
      <p class="note" id="step-msg"></p>
      <div class="row"><button class="btn primary" id="step-go">Make the STEP files</button><button class="btn" data-close>Cancel</button></div>`, (back, close) => {
      $$("[data-close]", back).forEach((b) => { b.onclick = close; });
      const msg = $("#step-msg", back), go = $("#step-go", back);
      const say = async (t) => { msg.textContent = t; await new Promise((r) => setTimeout(r, 30)); };
      go.onclick = async () => {
        go.disabled = true;
        try {
          const verb = root.ysNative ? "Loading" : "Downloading";
          await say(`${verb} OpenCascade…`);
          const start = await YS.STEP.loadOCC((f) => { msg.textContent = `${verb} OpenCascade… ${Math.round(f * 100)}%`; });
          await say("Making the parts with true surfaces…");
          const started = performance.now(), oc = await start(), mf = await YS.loadManifold(true);     // fresh ones, dropped after
          const K = YS.STEP.kit(oc, mf), R = make(mf, K), files = [];
          for (let i = 0; i < R.parts.length; i++) {
            const p = R.parts[i];
            await say(`Writing ${p.name} (${i + 1} of ${R.parts.length})…`);
            files.push({ name: p.file, data: new TextEncoder().encode(YS.STEP.stepOf(oc, K, p.node, p.name)) });
          }
          if (!files.length) throw new Error("There are no parts here that can be made as STEP yet.");
          await say("Packing them…");
          const zip = await YS.zipFiles(files);
          await A.download(`${name}_STEP.zip`, zip, "application/zip");
          msg.textContent = `Done in ${fmt((performance.now() - started) / 1000, 0)} s: ${files.length} STEP file${files.length > 1 ? "s" : ""} in one zip.` + (R.skipped && R.skipped.length ? ` Not included: ${R.skipped.join(", ")}.` : "");
          go.textContent = "Make them again";
        } catch (e) {
          YS.STEP.reset();        // a failure inside OpenCascade can leave it unusable: the next try starts it afresh
          msg.textContent = "That didn't work: " + ((e && e.message) || e) + " The STL files and the 3MF still work.";
        }
        go.disabled = false;
      };
    });
  };
  A.copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      A.toast((label || "Text") + " copied");
    } catch (e) {
      A.modal(`<h2>Copy this</h2><p>The browser wouldn't copy it directly. Select the text and copy it.</p><textarea class="txt" readonly id="copy-box">${esc(text)}</textarea><div class="row" style="margin-top:8px"><button class="btn" data-close>Close</button></div>`,
        (b, close) => { $("#copy-box", b).select(); $("[data-close]", b).onclick = close; });
    }
  };
  A.pickFile = (accept, cb) => {
    const i = document.createElement("input");
    // iOS greys out the file types it doesn't know, which is most of these. It can also drop an input
    // that isn't in the page before it reports the choice.
    i.type = "file"; i.hidden = true;
    if (!(root.ysWeb && root.ysWeb.ios)) i.accept = accept;
    document.body.appendChild(i);
    i.onchange = () => {
      const f = i.files[0];
      i.remove();
      if (!f) return;
      const r = new FileReader();
      r.onload = () => cb(String(r.result), f.name);
      r.readAsText(f);
    };
    i.click();
  };

  A.views = {};
})(typeof globalThis !== "undefined" ? globalThis : this);
