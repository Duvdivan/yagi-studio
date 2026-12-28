# Yagi Studio

A Yagi antenna simulator and tuning assistant that runs entirely on your device. Design a beam, improve it, see what build errors would do to it, and get a cut list, printable parts and a cutting guide. Once it's built, work out from your VNA readings what to change. It can count the feed coax too, whose shield acts as one more rod, and compare ways to lay it (an estimate, not yet checked on a real antenna).

It has other kinds of antenna too, marked **experimental**: designed and checked on the computer, but not built yet.

- **Vertical antennas** for all-round coverage: a matched dipole on an arm from the mast, a sleeve dipole, and a collinear of two or three sections.
- **A two-beam Yagi** to link two places from one node: two beams 180, 150, 120, 90 or 75 degrees apart, tuned with the mast it stands on in the model.
- **A Moxon**, a small two-element beam of 1/8 in brass rod or copper wire that needs no match, with a bending jig and gauge to print.
- **A corner reflector**, a dipole in front of two walls of brass rods in printed rails.
- **A loop Yagi** of two to eight square copper loops on a printed boom.
- **A biquad**, two copper diamonds in front of a flat reflector of rods.
- **An HB9CV**, two straight rods, both fed through a short crossed piece of coax.

New design asks you to say you understand that before it opens one, and an Experimental badge shows on every tab while one is open. On the 3D print tab, the PVC pipe over a vertical is marked experimental too. Build check and Tune handle all of them.

It has presets for MeshCore and Meshtastic networks, and works at any frequency you type in.

**Quick Build**, the first tab, is for building an antenna that's known to work rather than designing one: two Yagis for MeshCore US that have been printed, built and swept, with every step from the parts to an optional tune, and the files to print. A sealed housing for the node, which takes either one's boom, is there too: the **node pod**, built and up on a pole.

**Open it: <https://duvdivan.github.io/yagi-studio/>**

## Install it

Open it once with a network, then install it, and it runs with no network after that.

- **iPhone or iPad:** in Safari, tap Share, then Add to Home Screen.
- **Android, or Chrome and Edge on a computer:** use the Install button in the page, or the browser's menu.

Designs stay in your browser on that device, so use Save to keep a copy.

### The Android app

There's also an Android app, the same Yagi Studio packaged for phones and tablets (Android 8 or newer). It connects to a NanoVNA over USB, with a USB-C cable straight into the phone or through an OTG adapter, which a browser on a phone can't.

- **Download:** `YagiStudio.apk` from the [latest release](https://github.com/Duvdivan/yagi-studio/releases/latest). Open it on your phone, and allow installs from the app that opened it (your browser or Files), because it isn't from the Play Store. Play Protect may say it doesn't know the developer.
- **It doesn't update itself.** The web version does. Check Releases for new versions, and install a new one over the old: your designs stay. Uninstalling removes them, so Save a copy first.
- **Each release is signed with the same key.** Its certificate's SHA-256 fingerprint is in each release's notes, so you can check the file is genuine.
- **Tested:** it's been used on a real phone with a NanoVNA-H (hardware 3.7_ZK) plugged straight into the phone's USB-C port, and its automated tests pass in Android's emulator. Other phones and other NanoVNA models are untried, so please report what doesn't work in Issues.

**Privacy:** the site counts visits with [GoatCounter](https://www.goatcounter.com/), which uses no cookies and keeps nothing that identifies you: the page, the referring site, the screen size, the browser and the country. It sends nothing else, as your designs and readings never leave your device. If your browser asks sites not to track you (Do Not Track or Global Privacy Control), it isn't counted at all. The Android app counts nothing; it doesn't even ask for network access.

## What to know first

- **Trust a VNA over any model.** The solver matches other references closely, but it hasn't been proven against built hardware. On the three antennas measured closely so far, the best match came out about 4 to 9 MHz above the prediction, and the cause isn't known yet. "How far to trust it" in the app has the details.
- **Testing:** it has run in desktop Chrome and in Safari's engine on a PC. It's new on real iPhones and iPads, so please report what doesn't work in this repository's Issues.
- **NanoVNA:** Connect NanoVNA works over USB in the Android app, where it's been used with a real NanoVNA-H, and in desktop Chrome and Edge, where it hasn't been tried with a real NanoVNA yet. iPhones and iPads don't allow it, so save a `.s1p` file and load that.
- **Power limits** shown in the app are a rough guide, not legal advice. Check your local rules.

If you put an antenna on a roof or mast, keep it well clear of power lines all the way up and down, and follow your local rules on grounding and lightning protection.

## The source

It's all in [`studio/`](studio/): `python studio/build.py` rebuilds this page from it, and [`studio/README.md`](studio/README.md) covers the solver, how it was checked and how to run the tests. The Android app is in [`studio/android/`](studio/android/).

## The 3D print tab: boom, mast clamp and node pod tested, other mounts not yet

The app makes printable files for a design's boom and mount.

- **The boom: printed and tested.** Booms from it, printed in ASA, have been built into working antennas, the 10 dBd and 8 dBd DuvYagi presets among them.
- **The mast clamp: printed and tested**, with the boom's tail that goes in it and its captive M3 nuts (hex, standard square or thin square). For any design with the standard boom (rods up to 3.2 mm) and its rods vertical, the app gives you that same clamp, its socket cut to your boom's tail. For horizontal rods or a bigger boom it makes one in the same shape, which hasn't been printed. It prints on a keel under its block, the socket pointing up at 45 degrees, in ASA with 5 walls, 40-50% gyroid infill and a brim, and needs no supports.
- **The coax's way out: printed, and a cable goes through it well.** Since December 23, 2026 the coax stays inside the boom past the reflector's middle, where it hardly affects the antenna, and comes out of the boom's side ahead of the mount. The rods stand 10 mm further from the mount to make room.
- **The other mounts: not printed yet.** Test-fit the painter pole arm, hand grip or tripod mount before you rely on it.

The **node pod** (Mount: Node pod) is a sealed, upright housing for a node and its battery, with the boom's socket on its front, so the antenna and the node go up the mast as one. One has been printed in ASA, built and put up on a pole: a pouch cell, a Heltec V4, a PeakMesh Pro charger and a 7 W solar panel on its top. Quick Build makes that one, step by step. The 3D print tab lets you choose the rest: the board (Heltec, Seeed XIAO or RAK WisBlock), the battery (a pouch, 18650s, 21700s or a 26650), the inside width or the least that fits, a power button, the glands, breather and antenna connector in its base, its top (a solar panel's swivel, a solar roof, sealed, or an SMA or N antenna on a screw-in insert), and its back (a spine for two hose clamps, or a pad for a tripod, a painter pole, a wall or magnets). It says how big it comes out, and in plain words what doesn't fit together. Most of those choices are checked on the computer but haven't been printed yet, so print the core first and try your parts in it.

## License

Copyright (C) 2026 Duvdivan.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE).

The fonts in `fonts/` are under the SIL Open Font License, with their licenses beside them. The Gradle wrapper in `studio/android/gradle/` is under the Apache License 2.0, and so is Manifold, the geometry library behind the 3D print tab, in `studio/src/vendor/` with its license.
