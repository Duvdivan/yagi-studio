# Yagi Studio

A Yagi antenna simulator and tuning assistant that runs entirely on your device. Design a beam, optimize it, see what build errors will do to it, get a cut list and a printable cutting guide, and, once it's built, work out from your VNA readings what to change. It can count the feed coax too, whose shield acts as one more rod: how it's laid changes the SWR, and the Tune tab compares ways to lay it (an estimate, not yet checked on a real antenna). It also designs, as experimental, vertical antennas for all-round coverage: a matched dipole on an arm from the mast, a sleeve dipole, and a collinear of two or three sections; and a two-beam Yagi, two beams from one node 180, 150, 120, 90 or 75 degrees apart, to link two places, its hub and arms printable, tuned with the mast it stands on in the model; a Moxon rectangle, a small two-element beam of 1/8 in brass rod or copper wire with no match needed, with a bending jig and gauge to print; a corner reflector, a dipole before two walls of brass rods in printed rails; a loop Yagi of two to eight square copper loops on a printed boom; a biquad, two copper diamonds before a flat reflector of rods; and an HB9CV, two straight rods both fed through a short crossed piece of coax. These are designed and checked on the computer, but none has been built yet, so New design asks you to say you understand that before it opens one, and an Experimental badge shows on every tab while one is open. The node pod and the PVC pipe over a vertical are marked experimental on the 3D print tab too.

It has presets for MeshCore and Meshtastic networks, and works at any frequency you type in.

**Quick Build**, the first tab, is for building an antenna that's known to work rather than designing one: two Yagis for MeshCore US that have been printed, built and swept, with every step from the parts to an optional tune, and the files to print.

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

- **Trust a VNA over any model.** The solver matches other references closely, but it hasn't been proven against built hardware. The one antenna measured so far has its best match about 9 MHz above the prediction, and the cause isn't known yet. "How far to trust it" in the app has the details.
- **Testing:** it has run in desktop Chrome and in Safari's engine on a PC. It's new on real iPhones and iPads, so please report what doesn't work in this repository's Issues.
- **NanoVNA:** Connect NanoVNA works over USB in the Android app, where it's been used with a real NanoVNA-H, and in desktop Chrome and Edge, where it hasn't been tried with a real NanoVNA yet. iPhones and iPads don't allow it, so save a `.s1p` file and load that.
- **Power limits** shown in the app are a rough guide, not legal advice. Check your local rules.

If you put an antenna on a roof or mast, keep it well clear of power lines all the way up and down, and follow your local rules on grounding and lightning protection.

## The source

It's all in [`studio/`](studio/): `python studio/build.py` rebuilds this page from it, and [`studio/README.md`](studio/README.md) covers the solver, how it was checked and how to run the tests. The Android app is in [`studio/android/`](studio/android/).

## The 3D print tab: boom and mast clamp tested, other mounts not yet

The app makes printable files for a design's boom and mount. A boom from it has been printed in ASA, built into a working antenna and tuned, and so have two of the 8 dBd DuvYagi, which is a preset. So has the mast clamp, with the boom's tail that goes in it: captive M3 nuts in the tail (thin square, standard square or hex). Since December 23, 2026 the coax stays inside the boom past the reflector's middle, where it hardly affects the antenna, and comes out of the boom's side ahead of the mount, with the rods 10 mm further from the mount to make room; that hasn't been printed yet. The clamp the app gives you is that printed clamp itself, unchanged, for any design with the standard boom (rods up to 3.2 mm) and its rods vertical: every such boom ends in the same 38.3 mm tail. For rods horizontal or a bigger boom, the app makes one in the same shape, which hasn't been printed. It prints on a keel under its block, tilted 45 degrees with the socket pointing up, in ASA with 5 walls and 40-50% gyroid infill, and needs no supports. The other mounts (painter pole arm, hand grip and tripod mount) haven't been printed yet, so test-fit one before you rely on it.

The node pod (Mount: Node pod) is a sealed, upright housing for a Heltec V4 node and its battery, with the boom's socket on its front, so the antenna and the node go up the mast as one. Its toggles choose the battery (a pouch cell, two 18650s or one 26650), its top (ready for a solar roof, sealed, or an SMA or N antenna on a screw-in insert), its back (a spine for two hose clamps, or a pad for a tripod and painter pole block, a wall plate or a magnet plate), its two ports (PG7 or PG9 glands, a breather), and its hex lace and marks. A magnet base, a ring on a round skirt standing on three rubber-coated magnets, stands it on a flat steel top, such as an HVAC unit's. An earlier version of its body, ring and finial has been printed and fits together; this version and its other parts haven't been printed. Its body prints on a brim.

## License

Copyright (C) 2026 Duvdivan.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE).

The fonts in `fonts/` are under the SIL Open Font License, with their licences beside them. The Gradle wrapper in `studio/android/gradle/` is under the Apache License 2.0, and so is Manifold, the geometry library behind the 3D print tab, in `studio/src/vendor/` with its licence.
