# Yagi Studio

A Yagi antenna simulator and tuning assistant that runs in a browser. Design a beam, optimize it, see what build errors will do to it, get a cut list, and, once it's built, work out why it doesn't match the model and what to cut.

**To run it, open `dist/yagi-studio.html`.** It's one self-contained file with nothing to install, and it works offline (fonts fall back without internet). There's also an [Android app](android/README.md) with the same interface, which needs no server or network at all, and an [installable web app](https://duvdivan.github.io/yagi-studio/) for iPhones and iPads.

## What it does

| Tab | For |
|---|---|
| **Quick Build** | For people who'd rather build an antenna that's known to work than design one: the first tab, and offered by a welcome on a first visit (the owner's wish, December 2026). The two DuvYagis for MeshCore US that have been printed, built and swept, the 10 dBd and the 8 dBd, each in numbered steps: the parts, with links to what the builds used; printing, with the shrinkage test first and the settings; checking the print; cutting the rods; putting it together; mounting; and an optional tune, with photos of a similar 915 MHz build. Its lengths come from the presets and its files from the 3D print tab's own code, at the tested builds' settings (a 256 mm bed corner to corner, hex nuts, M3 screws), so they stay in step with it. `src/app-quick.js` is the view; the photos are in `src/quick/`, with their metadata stripped, beside the page in the web and Android apps (the single-file page fetches them from the site). Since 2026-12-28 the **node pod** is there too (`src/app-quickpod.js`, the owner's ask): the one that's been built, in eight steps from the parts to the mast, for either antenna, with the owner's photos of it and drawings worked out from the pod's own layout (what goes where, cut down the middle; the base from below). Once a guide's files are made, it shows the finished antenna in 3D. `tests/quick_tab.js` checks it. |
| **Design** | Starts from what you want: the band, the gain, what to make the best of (shortest boom, lowest SWR, highest F/B or both), limits on SWR, F/B, boom and spacing, and the rods you have. **Design my antenna** finds a design for each number of rods, then polishes each one while you watch its rods move and its gain climb, with a short check of how forgiving each is to build. Open one, change it by hand, and **Polish** it again against the same goals, holding rods you choose. **Simulate different numbers of rods** shows what each mix of rods and boom can do. Rods in a table or dragged in a true-scale drawing, with live SWR, gain, F/B, Smith chart, polar cuts, a 3D pattern and the pattern over ground. Waves run out along the 3D pattern's lobe the way it sends; a button stops them, they rest when nobody has touched the page for two minutes, and where the system asks for less motion they wait to be asked for. Pin a design to compare. |
| **3D print** | Its parts are made as you change things, in the background, and shown in 3D as they go together, each to turn over and look at; the files are ready below. The boom has been printed in ASA, built into a working antenna and tuned (November 2026), and so has the mast clamp, with the tail's captive nuts (the nut slots were loosened on 2026-12-02 and not reprinted yet). Since 2026-12-23 the coax stays inside the boom past the reflector's middle and comes out of the boom's side ahead of the mount, the rods standing 10 mm further from it for that (`parts.js` levelTunnel, rodRoom; printed on the Moxon's boom, 2026-12, and a cable goes through it well). The clamp in the app is the printed one itself, unchanged, for every standard boom with its rods vertical; every such boom's tail is the same 38.3 mm. The other mounts haven't been printed yet. Asks your printer's width, depth and height, says up front how many pieces the boom takes, and lays long pieces corner to corner unless you say no (so on a 256 mm bed the 10 dBd's boom is two pieces, not three). **Whole antenna** shows it finished and put up (`src/hardware.js`): the screws in the rods, the bolts and nuts across the joint, the boom screwed into its mount, two hose clamps round the mast, and the coax out of its tunnel and down, tied; none of that is in the files. Makes the boom from the design: as many sections as your printer needs, joined by a bolted fork and tongue with a centring V, a V on top with a mark for each rod's length, two notches 100 mm apart to check the print with calipers, and THIS SIDE UP with an arrow on its side. The piece holding the driven element widens toward its rear, so each driven half passes through as much plastic as a plain rod's, with a 15 mm solder window, and prints lying on a sloped face. A tail behind the reflector goes in the mount's socket, so the reflector stays in the boom. Optional holes let M3 screws hold the rods, and the build notes give the soldering order and warn off carbon fiber filament. With a mast clamp, a painter-pole socket, a hand grip, a tripod mount or the **node pod**, a hole coupon and build notes that list every bolt at the length this boom needs, as STL files, or every part in one 3MF (geometry only, laid out for the slicer to arrange; not in the Android app before 1.9), or as STEP files to edit in CAD (see below). The node pod has `../cad/node_pod.py`'s choices for a mast (2026-12-28): the board (nine of them), the battery, the charger's pegs, the inside width or the least that fits, a power button, what the base and the top carry, and how it's held; it says its size, its O-ring, and in plain words what doesn't fit together. Left in the script: cells in a printed cartridge, which the owner is redrawing, and the tree node. |
| **Build check** | Simulates hundreds of builds with cutting errors, the same ones on any computer, and ranks which rods matter most. For the experimental kinds too (2026-12-28), with their own sizes: a Moxon's tails and tip gap, a loop's sides, a diamond's, an HB9CV's line, a corner's rods. |
| **Cut list** | Cut lengths and drilling positions, plus files: JSON, NEC deck, YagiCAD `.YC6`, CSV, `.s1p`. And a 3D-printed cutting guide for the rods, scaled to your printer. |
| **Tune my antenna** | Enter what you measured on your parts and what your VNA says: draw the curve, type a few numbers, load a `.s1p` or read a NanoVNA. It fits the model to those readings, says which conclusions are firm, and ranks real fixes with exact lengths. For the experimental kinds too: what can be filed, slid or bent on each, and a hairpin or a capacitor at the feed. |

**A vertical dipole, too** (November 2026; designed and checked on the computer, not built yet). **New design** asks what you're building, a Yagi or a vertical dipole, and each kind then has its own path: the same tabs, but each showing only what's about that kind (a dipole never sees directors, boom length or F/B; a Yagi never sees a mast offset or a coax stub). The header says which kind is open. It stands on an arm out from the mast, made by the 3D print tab from the boom's own parts: its tail, coax tunnel and solder window, in the same mast clamp, with the coax running back along the arm at right angles, as it should. A dipole is about 73 ohm, so it's matched to 50 by a hairpin across the feed and a standard capacitor in series with the coax (`src/dipole.js`): SWR about 1.15 across 902 to 928 MHz, against about 1.45 unmatched. In place of the capacitor, an open-ended stub of RG178, RG316 or RG174 does the same (about 30 mm), with no part to buy, and it can be trimmed on the VNA. A metal mast beside it is in the model: about a quarter wave away it makes the dipole beam away from the mast, and further out the pattern rounds out but keeps a ripple, which the Design tab shows. The Cut list gives the rod, the hairpin and the capacitor; the Build check adds the hairpin's and the capacitor's errors; the Tune tab offers moving the hairpin's short before any filing. On top of a mast or of the node pod it's a **sleeve dipole**: the lower half is 1/4 in brass tube with the coax up its middle, cut to a quarter wave of the line inside (about 76.7 mm round RG316), so it chokes off current on the coax, and a printed hub at the feed holds the rod, the tube and the match. Its foot is a cap over the mast's top, or an insert in the pod's top hole, with the pod. The general solver takes its halves' different sizes; the model takes the choke as perfect and leaves out what's under it.

## What the antenna is for

It asks once, and the Frequency card can change it later. Bandwidth, spreading factor and coding rate don't change an antenna, which only sees the frequency. They decide the link, so the card shows what they're worth, with this antenna's gain. All of it is in `src/radio.js`:

- **MeshCore:** the 27 presets in the official app (the feed at `api.meshcore.nz`, as of November 2026), and local networks.
- **Meshtastic:** its 26 regions and 9 modem presets. The frequency comes from the firmware's own formula, including the slot from the hash of the channel's name.
- **Local networks:** Philly Mesh so far. To add one, add a line to `COMMUNITY`.
- **Anything else:** type a frequency, with LoRa settings if it uses LoRa.

If the frequency moves, it offers to keep the rods, for an antenna already built, or scale them, for a new build, and shows what each would give.

It also flags radiated power against the local limit where the rule is well known (USA, Canada, EU and UK, Australia and New Zealand). Those are a rough guide, not legal advice. A node's own power limit doesn't count its antenna, and a 12 dBi Yagi can put a legal radio over the limit.

## The cutting guide

A printed block with a channel and a stop for each rod length. Cut a rod a little long, then file it flush with the block's front face. `src/guide.js` makes the STL in the page, from the design's lengths.

It's only as true as the print, and 0.36% of shrinkage on a 150 mm rod is 0.54 mm, more than the rods can take. So it stays locked until you've printed a 100 mm test bar in the same filament and settings and typed in what it measures. The guide is scaled to suit, in length and width only. You then check the printed guide's length, and your first rod, before cutting the rest. A measurement more than 3% off is questioned as a likely mistake, and rods too long for your bed get no guide.

## The installable web app

It's hosted at <https://duvdivan.github.io/yagi-studio/>, from the public repository <https://github.com/Duvdivan/yagi-studio>: GitHub Pages serves the built page from the top of that repository, and this folder sits beside it as `studio/`. Opened there once, it can be added to the home screen and then runs with no network. It's the way onto iPhones and iPads, since a native iOS app needs a paid developer account, and it installs on Android and desktop Chrome too.

- **Offline:** `src/sw.js` stores every file on the device. Service workers need https (or localhost), so a page opened over plain http on a local network works but won't install or run offline.
- **Publishing:** run `python build.py`, then in a clone of that repository replace everything except `.git` and `.nojekyll` with the contents of `dist/web/` and this folder's tracked files as `studio/`. Commit and push them together, so the source always matches the page, as the licence expects.
- **Updates:** publish a new build. The app looks for a new build when it opens and when it comes back to the screen, fetches it in the background, and shows it at the next opening.
- **The Android app** is offered from the same repository's Releases (since 2026-11-15, at the owner's word), not from its files, so each version doesn't add to its history. To release one: raise `versionCode` and `versionName` in `android/app/build.gradle.kts`, build and publish as above, build the release APK (`android/README.md`), then `gh release create v<version> dist/YagiStudio.apk --repo Duvdivan/yagi-studio --target <the publishing commit>`, its notes giving the certificate's SHA-256 fingerprint (`apksigner verify --print-certs`). The page links to `releases/latest`: in the install bar on Android (`src/web-shim.js`) and in How far to trust it, in the web build only. An installed APK doesn't update itself, as the app has no network permission.
- **On Apple's devices,** `src/web-shim.js` explains how to install, since iOS has no install button, and saves through the share sheet. That opens only straight after a tap, so a file that took longer to make asks for one more. The file picker has no filter, because iOS greys out types it doesn't know, like `.s1p`.
- **No NanoVNA over USB:** iOS gives web pages no access to USB serial devices, and Safari has no Web Serial, so the app says so and sweeps are loaded as files. The button works in desktop Chrome and Edge.
- **Designs** stay in that browser's storage, separate from Safari's once installed, so use Save to keep a copy.

**How much has been tested:** `tests/web_app.js`, in Chrome and in desktop WebKit standing in for an iPhone and an iPad: installability, opening and solving with no network, a new build replacing the old, the same solver answers, bends, saving and loading, and the layout. **It hasn't been run on a real iPhone or iPad,** so the share sheet, Add to Home Screen, file picking from Files, offline use on iOS and printing are all untried.

## Licence

Yagi Studio (this folder) is under the GNU Affero General Public License, version 3 or later: see `LICENSE`. That doesn't reach the rest of the DuvYagi project it came from, such as the antenna's printed parts. The fonts are under the SIL Open Font License, with their licences beside them, and the Gradle wrapper under the Apache License 2.0.

## The solver

`src/solver.js` is a Galerkin moment method with Richmond's piecewise-sinusoidal basis for parallel, centre-fed rods. It differs from NEC-2 in the two ways that matter for thick rods:

- **The kernel.** The current is a tube on the rod's surface, not a filament on its axis. That is the exact kernel, whose static part is `1 / agm(sqrt(z^2 + 4a^2), |z|)`.
- **The mesh.** Panels are graded toward the rod tips, because the current has a square-root edge there.
- **Thick rods and masts beside each other.** Between two rods the kernel is averaged round both tubes, not taken from axis to axis, and the pattern counts each tube's width (a Bessel factor). Since 2026-12-27; before that the power fed in and the pattern differed by up to 0.037 dB with a mast in the model. Against a cage of thin wires in nec2++ standing in for the mast, 85 mm behind the DuvYagi, the change it makes to the gain agrees to about 0.15 dB at 42 mm and 0.25 dB at 60 mm.

What error remains from a coarse mesh acts like a small change in rod length, proportional to the tip panel and the same across antennas, so it is corrected. A flat-ended solid rod acts like a tube about 0.10 radii longer per end, measured with `tests/bor_reference.py`.

A centre-fed Yagi has only even currents, which halves the unknowns. One frequency takes about 1 ms.

## How it was checked

`node tests/validate.js` runs all of this and exits non-zero on a failure:

| Check | Result |
|---|---|
| 0.2 mm rods, 6-element array, against nec2++ at 121 segments, where thin-wire theory holds | R, X within 0.03 ohm; gain 0.004 dB; F/B 0.04 dB |
| A 3.175 mm rod against `tests/bor_reference.py`, a separate model of the rod's whole surface | Open tube within 0.08 ohm; flat ends within 0.01 ohm |
| Gain from input power against the integrated pattern | Within 0.001 dB |
| Draft mesh against the finest, from 144 to 1296 MHz | Within 0.15 ohm and 0.002 dB |
| The fit, on SWR made from a known error | Directors within 0.01 mm, driven element within 0.2 mm; its first suggestion, bending the rods it has, takes SWR from 1.50 to 1.23 |
| The fit, on a sweep file through a cable | Cable within 0.3 mm from a guess 17 mm off; directors within 0.02 mm; driven element within 0.1 mm |
| `tests/crooked.js` on straight 3 mm rods, against this solver | R, X within 0.001 ohm; gain and F/B the same |
| `tests/crooked.js` on 15 bent, leaning and off-centre arrays of 0.2 mm rods, against nec2++ | R, X within 0.06 ohm; gain within 0.01 dB; F/B within 0.05 dB, up to a 60 degree bend |
| `tests/gap_reference.py`, the driven element's gap with a thin lead, against theory and its own mesh | Within 2 ohm of theory at 3 mm; within 0.04 ohm on a finer mesh |
| `tests/crooked.js` on closed loops, 0.2 mm rods, against nec2++: a folded dipole alone and as a Yagi's driven element | R within 0.5%; X within 2 ohm; gain within 0.01 dB; F/B within 0.05 dB |
| `tests/dipole.js`: a lone thin dipole, and one 250 mm from a 2 m rod, against nec2++ | R, X within 0.01 ohm; gain within 0.01 dB |
| The same file: an open RG178 stub against the 4.7 pF capacitor it stands in for, at 910.525 MHz | Reactance within 0.04 ohm |
| The same file: a sleeve dipole's stepped rod (3.175 mm above, 6.35 or 9.5 mm below), against `tests/bor_reference.py --step`, the full-surface model of it | R within 0.7 ohm, X within 0.6 ohm; the step adds under 0.15 ohm to the equal halves' difference |
| The same file: a 3.175 mm dipole at resonance, against the textbook | 72.9 ohm, 2.13 dBi, 78.5 degrees (73, 2.15, 78) |
| `src/crooked.js` in the app: all its figures against this solver on straight rods, and with a mast | Beamwidths within 0.2 degrees; front-to-rear within 0.1 dB; 3D pattern within 0.1 dB; with a mast, R, X within 0.3 ohm |
| The fit with bends entered, on readings made from a bent antenna | Directors within 0.3 mm |
| `tests/kindtune.js`, the experimental kinds' Build check and Tune: errors hidden in each antenna, its sweep read through a cable | Found to within 0.1 to 0.6 mm; every fix it offers solved again in full, its SWR as promised to within 0.03 in reflection |
| `tests/dressed.js`, the whole antenna's picture, for every kind and mount: each screw in its hole, nothing through the plastic, the coax's bends | Every one |
| `src/guide.js`, the cutting guide's mesh, here and in trimesh, an unrelated library | Every edge used exactly twice, faces the right way out, sizes exact |
| `src/radio.js` against published numbers | Frequencies and slots exact: Meshtastic's 906.875 MHz (US LongFast), 869.525 MHz (EU), 919.875 MHz (ANZ), and Philly Mesh's 908.750 MHz, slot 14; data rates within 1 bit/s; sensitivity within 1 dB of the SX1262 datasheet |

**nec2++ doesn't converge on thick rods.** On a 3.175 mm rod at 910 MHz its feed resistance runs 53, 58, 65, 71 ohms at 21, 31, 51, 81 segments. It's still right for thin wire.

**It isn't proven against hardware yet.** The one real antenna measured so far, the DuvYagi, has its valley about 9 MHz above this solver's prediction. That is closer than nec2++'s 12 MHz, but the cause isn't known. Its rods haven't been measured yet.

## Bent rods and the driven element's gap

The Design tab takes both:

- **Bent or off-center rods:** enter how far each tip is from straight, in mm, as you'd measure it. `src/crooked.js` takes rods of any shape: each half bent any way, from where it leaves the boom. It keeps this solver's mesh and tube kernel and drops the two shortcuts that need straight, parallel, centered rods, so one frequency takes tens of milliseconds rather than 1 ms. Enter none, and the fast solver runs.
- **The Tune tab** suggests bends when they'd help. Its fit keeps to the fast solver, adding what any bends you've entered do to the feed impedance, as worked out once. **Build check** can add random bends. **Optimize** treats rods as straight, as do the NEC and YagiCAD files.
- **The gap:** changing it moves the rods, which keep their length, unless you untick that.
- **The wire across the gap:** off unless you tick it. The rod is otherwise modeled as continuous, but the current crosses on a thin wire, which adds about 3 ohm per mm of gap in series with the feed, so a driven element finishes a little shorter. `tests/gap_reference.py` solves the real shape: two flat rod faces joined by a thin lead. The app uses a formula within about 1 ohm of that from 2 to 10 mm.

The main finding is that only bends along the boom near the feed matter much. Off-centre rods, sideways bends and unequal driven rods hardly register.

That's without the coax. **The coax's outside** is one more wire of the antenna, as its shield is soldered to one half of the driven element, and the Tune tab can count it (December 2026; checked against nec2++, not yet on a real antenna): say where the coax runs, and how far each rod sticks out each side of the boom. With the coax hanging beside the reflector, unequal driven halves matter a lot, and the fit otherwise blames the rods for what the coax does. "The coax's part in this" compares ways to lay it. `src/braid.js` turns a route into the wire, `crooked.js` solves it, and `tests/braid.js` checks it.

`tests/crooked.js --folded` also models a folded dipole as the driven element. On the DuvYagi it gives the same gain and the same SWR bandwidth as a split element, because the directors set that bandwidth, and it needs a 4:1 balun and loses the trim on the VNA. So the app explains that rather than offering one. It may make more sense for other uses, so it could be added later.

## What it leaves out

It doesn't model extra bare leads at the feed, folded dipoles or gamma matches (`tests/crooked.js` can model a folded dipole, outside the app), a metal boom, the coax radiating (except in the Tune tab, when you say where it runs), plastic around the rods, or nearby objects. The mast is a centred pipe. The pattern over ground assumes the antenna is at least a wavelength up. The NanoVNA link works on real hardware in the Android app: the owner's NanoVNA-H (hardware 3.7_ZK), plugged straight into their phone's USB-C port. In a browser on a PC, through Web Serial, it has only met a stand-in for its port that answers as the firmware's source says.

## Readings from a NanoVNA

The one it was tested with: an [AURSINC NanoVNA-H](https://www.amazon.com/dp/B08XNNVGM5), 9 kHz to 1.5 GHz (hardware 3.7_ZK), which the Android app reads over USB.

Its numbered save slots hold calibrations, not sweeps. To bring a sweep in, use any of these:

- **NanoVNA-Saver** on a PC, which writes a Touchstone file (`# HZ S RI R 50`).
- **SAVE S1P** in the SD CARD menu, on a unit with a microSD slot (`# Hz S RI R 50`).
- **Connect NanoVNA** in the Tune tab, over USB, in Edge or Chrome.

R and X read through a cable are rotated by it, so the fit ignores them until a cable is entered, and then finds the cable's exact length from the sweep.

## Working on it

```
python build.py              # src/ -> dist/yagi-studio.html, dist/artifact.html (for hosting), the Android app's page and dist/web/
node tests/validate.js       # the checks above; needs Python with numpy and scipy, and uses nec2++ if present
python tests/bor_reference.py   # the surface reference on its own
python tests/gap_reference.py   # the driven element's gap on its own
node tests/find_gain.js      # the search for a gain (a few minutes on one thread)
node tests/print_parts.js    # the printable parts, against the DuvYagi's OpenCascade parts and on other designs
node tests/parts_fit.js [1/3]     # the parts against each other: thick rods, flat rods, bolt lengths, writing, sizes too small to make
node tests/step.js [1/4]     # STEP files: every part one whole valid solid, its volume the mesh's (needs the internet once)
node tests/maker.js [1/6]    # the 3D print tab's builder: what the page shows is what the files hold, for every kind
node tests/tuning.js         # the Tune plan and the optimizer: valleys past the sweep, bends kept, trims, the same random builds however shared out
node tests/files.js          # files in and out, readings as people paste them, names for files, cables, scaling
node tests/dressed.js [1/8]  # the whole antenna's picture: the screws, clamps, coax and the pod's own parts where they belong, on every kind and mount
node tests/behaviour.js chrome [cores|blocked|stale|measured|keys|files|parts|waves|phone]   # the page itself: one core, blocked workers, late answers, undo and keys, the waves, a phone's width
node tests/pod.js [1/12]     # the node pod, against cad/node_pod.py's own numbers (pod_reference.json): every option valid, the volumes, the boom in its socket
python tests/pod_reference.py [name ...]   # writes those numbers again; needs OpenCascade and the script, which isn't in the public repository
node tests/pod_tab.js chrome # the node pod's choices, files and preview in the 3D print tab (needs playwright-core)
node tests/kindtune.js [moxon|hb9cv|corner|loop4|biquad|twobeam ...]   # the experimental kinds' Build check and Tune, against full solves (minutes)
node tests/kindtune_tab.js chrome [kinds]   # the same through their tabs: a hidden error found, a fix applied, swept again
node tests/tune_match.js     # the Tune tab offers a hairpin to a GCARC built without its coil (needs playwright-core)
node tests/crooked.js        # what the gap and crooked rods do to the DuvYagi (a few minutes)
node tests/twobeam.js        # the two-beam Yagi: the solver against nec2++ with rods off one line, its presets, its parts' fit
node tests/twobeam_tab.js chrome   # the two-beam Yagi through the tabs (needs playwright-core)
node tests/moxon.js          # the Moxon: the solver against nec2++ with round corners, its presets, its parts' fit
node tests/moxon_tab.js chrome     # the Moxon through the tabs
node tests/moxon_presets.js [rod|wire]   # tune a Moxon preset again and write its figures into src/moxon.js
node tests/corner.js         # the corner reflector: the solver against nec2++, its presets, its parts' fit
node tests/corner_tab.js chrome    # the corner reflector through the tabs
node tests/corner_presets.js [big|small]   # tune a corner preset again and write its figures into src/corner.js
node tests/loopyagi.js       # the loop Yagi: the solver's loops against nec2++, its presets, its parts' fit
node tests/loopyagi_tab.js chrome  # the loop Yagi through the tabs
node tests/loopyagi_presets.js [2..8 ...]  # tune loop Yagi presets again (hours for big counts), writing src/loopyagi.js
node tests/biquad.js         # the biquad: the solver against nec2++ with the real feed junction, its presets, its parts' fit
node tests/biquad_tab.js chrome    # the biquad through the tabs
node tests/biquad_presets.js [big-flat|big-upright|small-flat|small-upright]   # tune a biquad preset again, writing src/biquad.js
node tests/coax_route.js     # the coax's way out: a cable through the boom past the reflector, out ahead of the mount, and past each mount
node tests/braid.js          # the coax's outside as a wire of the antenna, against nec2++
node tests/coax_tab.js chrome     # off-center rods and the coax's route in the Tune tab
node tests/hb9cv.js          # the HB9CV: its phasing line against nec2++'s TL card, its preset, its parts' fit
node tests/hb9cv_tab.js chrome     # the HB9CV through the tabs
node tests/hb9cv_presets.js        # tune the HB9CV's preset again, writing src/hb9cv.js
MAST=42 node tests/twobeam_tune.js preset 90 bis+yel out.json   # tune a two-beam preset again; tests/twobeam_presets.js writes the figures
node tests/web_app.js chrome # the installable web app; the file says how to serve it, and webkit is the other choice
node tests/quick_tab.js      # Quick Build in the web app (served as for web_app.js): the welcome, both antennas, the node pod, photos, files, phone size
python serve.py              # optional: adds a "Check with nec2++" button at http://localhost:8910
```

`src/`:

- `solver.js`: the moment method. `crooked.js`: the general one, for rods that aren't straight. `rf.js`: cables, Touchstone, imports and exports, presets. `radio.js`: the networks' presets and the LoRa math. `guide.js`: the cutting guide's mesh. `tasks.js`: optimizer cost, build study, sensitivity, the fit and the tuning plan.
- `engine.js`: worker pool, the optimizer's search (jDE), the NanoVNA link.
- `maker.js`, `part-worker.js`: the 3D print tab's parts, made in a worker, for every kind; `app-parts.js` is the panel they share
  (the list, the files, the notes), and `partview.js` the 3D view, which puts them together as they go on the antenna. `hardware.js`
  adds what you add: screws, nuts, clamps, coax, ties, the pod's gland, breather and solar panel.
- `kindtune.js`, `app-kindtune.js`: Build check and Tune for the experimental kinds. A full solve of a bent or crossed antenna takes a
  second or more, far too slow for hundreds of builds, so each rod is taken as a port at its middle, the ports' impedances are
  solved at a few sizes round the design (`crooked.js`'s `variants`), and between those it's exact algebra. What can go wrong with
  each kind, and what can be done about it, is in one table (`ADAPT`).
- `app-quick.js`, `app-quickpod.js`: Quick Build's two antennas, and its node pod with its drawings.
- `parts.js`: the printable parts, with Manifold (`vendor/`, Apache 2.0) for the solids, carried in the page so that it works offline. `pole-socket.js` and `mast-clamp.js` are the owner's own painter-pole thread and mast clamp (v5), unchanged, made by `tests/make_pole_socket.js` and `tests/make_mast_clamp.js` from their files.
- `pod.js`: the node pod (Mount: Node pod), a sealed housing for a node and its battery with the boom's socket, made step by
  step as `../cad/node_pod.py` makes it, with that script's choices for a pod on a mast; the script is the reference. Everything follows
  from the choices, the inside width first: with none asked for it goes up 1 mm at a time from the first pods' 55 until the battery, the
  board and the base's ports fit. `pod-bee.js` is the bee raised on its nose, written by `python bee.py icons`.
- `twobeam.js`, `twobeam-parts.js`, `app-twobeam.js`: the two-beam Yagi (experimental): two beams 180 to 75 degrees apart from one
  driven element, tuned with the mast in the model; its hub is a `parts.js` boom along the line between the arms, so every mount
  fits it, with stubs ending in the fork-and-tongue joint's tongue added through `buildParts`'s `alter` and `extra` hooks. Its rods aren't on one line, so it has
  screens of its own on each tab (`A.tbViews`), but for Build check and Tune, which it shares with the other experimental kinds.
- `moxon.js`, `moxon-parts.js`, `app-moxon.js`: the Moxon rectangle (experimental): two rods bent into C shapes with round
  corners (`crooked.js`'s bend `radius`), tuned for the worst of four masts; its boom is a two-rod `parts.js` boom, level as a
  dipole's arm, with a jig that bends one corner at a time (the reflector's second with the boom already on it), a gap gauge and
  optional tip clips for 1/8 in rod, or a grooved plate fused to it for wire
  (`buildParts`'s `alter`, `extra` and `boomTurn`). Its screens come from `app-kinds.js`.
- `app-kinds.js`: the screens of an experimental kind on every tab, built from a short config (`A.addKind`, `A.kindScreens`).
- `corner.js`, `corner-parts.js`, `app-corner.js`: the corner reflector (experimental): a dipole in a 90 degree corner of
  upright 1/8 in rods, two sizes; the dipole on the vertical dipole's arm, two posts at the vertex holding four rails.
- `loopyagi.js`, `loopyagi-parts.js`, `app-loopyagi.js`: the loop Yagi (experimental): 2 to 8 square loops of 2 mm copper,
  side on through a Yagi boom's holes, round 4 mm corners (`crooked.js`'s fold `radius`); a printed former to bend each loop.
- `biquad.js`, `biquad-parts.js`, `app-biquad.js`: the biquad (experimental): two diamonds of 2 mm copper in front of a flat
  reflector of 1/8 in rods, two sizes; each diamond a closed `fold.path` loop, both fed alike (`design.feeds`), their shared
  feed stub two touching thin wires (`fold.runA`). Two ways into the arm: flat (the arm's front turns flat and wider round the
  window) or down through its holes. The corner reflector's post and rails, laid flat (`CORNER_PARTS.layoutOf`), and a spreader.
- `braid.js`: where the feed coax runs once it leaves the boom, as a wire for `crooked.js`, for the Tune tab.
- `hb9cv.js`, `hb9cv-parts.js`, `app-hb9cv.js`: the HB9CV (experimental): two straight 1/8 in rods, both fed, the coax at the
  front one and a crossed RG178 line to the rear one (`crooked.js`'s `design.phasing`: each rod solved fed alone, the line's
  equations joining them). On the Yagi boom, level (`levelHub`), both rods split in their own windows (`parts.js` `split`).
- `charts.js`, `view3d.js`, `layout2d.js`: drawing, with no libraries. `gl.js` is what the two 3D views share; `layout2d.js`'s
  `drawPlan` is the millimeter paper every experimental kind's drawing is on, which prints and changes theme with the page.
- `app-*.js`, `body.html`, `style.css`: the interface.
- `android-shim.js`: what a WebView lacks, in the Android app's page only. `../android/` is the app around it.
- `web-shim.js`, `sw.js`, `icons/`: the installable web app, in `dist/web/` only.

The icon is Yagi Studio's bee, a mascot bee whose sting is a Yagi. `bee.py` is its one drawing:
`python bee.py icons` writes `src/icons/*.png`, the Android app's `ic_launcher_foreground.xml` and `src/bee.svg` (the
page header's mark, which `build.py` puts in place of `<!--bee.svg-->` in `body.html`; `style.css` colours it for the light
and dark themes), and `python bee.py logo out.png` draws the logo. It needs manifold3d, matplotlib and Pillow. The DuvYagi node pod's emboss is read from it too.

Those solver files have no DOM, so they run in the page, in workers and in Node.

## STEP files

The 3D print tab's **STEP files, to edit** makes every part again as true surfaces, for Fusion or another CAD program, and saves them as one zip. It asks first, because it needs OpenCascade, which it downloads the first time: `replicad-opencascadejs` 1.2.1 (LGPL-2.1, about 6 MB compressed) from jsDelivr, checked against its SHA-256 before it runs (`src/step.js`). The parts come from the same code as the STL files, through a second kit of solids over OpenCascade: flat faces, holes and turned shapes are real surfaces; the rolled fillets and rounded edges, and the mast clamp and pole thread (stored as meshes), are flat facets. The node pod and the sleeve dipole aren't offered as STEP yet. STEP files are full size, without the shrinkage scaling. The Android app (from 1.9) carries the same two files in its assets (`build.py` downloads and checks them), as it has no internet permission. OpenCascade can quietly lose part of a shape while joining it (a clamp came out with a seventh of its plastic, 2026-12-27), so every step's volume is checked against the mesh's, done again another way if it's off, and made as flat facets if none comes out right. `node tests/step.js` checks every part against its mesh (one valid solid, the same volume); `tests/step_tab.js` runs it in Chrome. Both need the internet.
