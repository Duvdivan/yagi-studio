"""
Builds Yagi Studio into one self-contained HTML file: no server, no install, works offline.

    python build.py          -> dist/yagi-studio.html  (double-click to run)
                                dist/artifact.html     (the same page, without the document wrapper)
                                android/app/src/main/assets/index.html  (the Android app's page)
                                dist/web/                (the installable web app, to put on an https host)

The workers' code is carried inside the page and started from a blob, because browsers won't load a worker from a
file:// address.
"""
import base64
import hashlib
import json
import shutil
import tempfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
# The libraries, none of which touches the page: each travels once, in a script tag of its own (id ys-lib-<name>), and the workers are
# made from those same tags' text (src/engine.js, YS.workerSource), so nothing is carried twice.
LIBS = ["solver", "crooked", "rf", "braid", "dipole", "radio", "guide", "pole-socket", "mast-clamp", "parts", "pod-bee", "pod", "sleeve-parts", "twobeam", "twobeam-parts",
        "moxon", "moxon-parts", "corner", "corner-parts", "loopyagi", "loopyagi-parts", "biquad", "biquad-parts", "hb9cv", "hb9cv-parts", "maker", "hardware", "step", "tasks", "kindtune"]
# what each kind of worker says to the page: text here, run only inside a worker
WORKER_ENDS = ["worker", "part-worker"]
PAGE_SCRIPTS = ["charts.js", "gl.js", "view3d.js", "partview.js", "layout2d.js", "engine.js",
                "app-core.js", "app-radio.js", "app-parts.js", "app-design.js", "app-kindtune.js", "app-tune.js", "app-tools.js", "app-kinds.js", "app-twobeam.js", "app-moxon.js", "app-corner.js", "app-loopyagi.js", "app-biquad.js", "app-hb9cv.js", "app-quickpod.js", "app-quick.js", "app-main.js"]
FONTS = ('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600'
         '&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap">')
ANDROID_FONTS = (("Barlow Condensed", "600", "barlow-condensed-600.woff2"), ("IBM Plex Mono", "400", "ibm-plex-mono-400.woff2"),
                 ("IBM Plex Mono", "500", "ibm-plex-mono-500.woff2"), ("IBM Plex Sans", "400 600", "ibm-plex-sans.woff2"))


def read(name):
    text = (SRC / name).read_text(encoding="utf-8")
    assert "</script" not in text.lower(), f"{name} would end its script tag early"
    return text


def page(title="Yagi Studio", fonts=FONTS, shim=""):
    style = (SRC / "style.css").read_text(encoding="utf-8")
    body = (SRC / "body.html").read_text(encoding="utf-8").replace("Yagi Studio", title)
    # the header's bee, drawn by bee.py (python bee.py icons)
    assert "<!--bee.svg-->" in body, "body.html has lost the header's bee"
    body = body.replace("<!--bee.svg-->", (SRC / "bee.svg").read_text(encoding="utf-8").strip())
    libs = "".join(f'<script id="ys-lib-{n}">\n{read(n + ".js")}\n</script>\n' for n in LIBS)
    ends = "".join(f'<script type="text/plain" id="ys-lib-{n}">\n{read(n + ".js")}\n</script>\n' for n in WORKER_ENDS)
    scripts = "\n".join(read(n) for n in PAGE_SCRIPTS)
    # the 3D print tab's geometry library, as text until someone asks for parts
    wasm = base64.b64encode((SRC / "vendor" / "manifold.wasm").read_bytes()).decode("ascii")
    library = (f'<script type="text/plain" id="ys-manifold-js">\n{read("vendor/manifold.js")}\n</script>\n'
               f'<script type="text/plain" id="ys-manifold-wasm">{wasm}</script>\n')
    # the page's own title, styles and fonts first: only the top of the file is scanned for a title
    return (f'<title>{title}</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n{fonts}\n<style>\n{style}</style>\n'
            f'{body}\n{library}{ends}{libs}<script>\n{shim}{scripts}\n</script>\n')


def document(inner):
    """The page as a whole file. The hosted version gets its wrapper from the host."""
    head, rest = inner.split("<style>", 1)
    style, after = rest.split("</style>", 1)
    return ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
            f'{head}<style>{style}</style>\n</head>\n<body>\n{after}</body>\n</html>\n')


# OpenCascade for STEP files (src/step.js): the page fetches it from jsDelivr; the Android app, which has no internet
# permission, carries it in its assets instead. The same files as step.js's OCC, checked against the same SHA-256.
OCC_VERSION = "1.2.1"
OCC_BASE = f"https://cdn.jsdelivr.net/npm/replicad-opencascadejs@{OCC_VERSION}/"
OCC_FILES = {"dist/replicad_single.js": "465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d",
             "dist/replicad_single.wasm": "a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9",
             "LICENSE": None}


def occ_files():
    """OpenCascade's files, downloaded once into the temp folder and checked: {name: path}, or None offline."""
    cache = Path(tempfile.gettempdir()) / f"yagi-studio-occ-{OCC_VERSION}"
    cache.mkdir(exist_ok=True)
    out = {}
    for name, want in OCC_FILES.items():
        f = cache / Path(name).name
        try:
            if not f.exists():
                with urllib.request.urlopen(OCC_BASE + name, timeout=120) as r:
                    f.write_bytes(r.read())
        except OSError as e:
            print(f"  (couldn't download OpenCascade's {name}: {e}; the app is built without STEP files)")
            return None
        if want and hashlib.sha256(f.read_bytes()).hexdigest() != want:
            f.unlink()
            raise SystemExit(f"OpenCascade's {name} doesn't match its SHA-256 in build.py and src/step.js")
        out[Path(name).name] = f
    return out


def android():
    """The app's page: its fonts travel inside the APK, and the WebView's gaps are filled first."""
    faces = "".join(f"@font-face {{ font-family: '{family}'; font-weight: {weight}; font-display: swap; "
                    f"src: url(fonts/{file}) format('woff2'); }}\n" for family, weight, file in ANDROID_FONTS)
    out = HERE / "android" / "app" / "src" / "main" / "assets"
    out.mkdir(parents=True, exist_ok=True)
    # the licences go inside the APK with it: the AGPL's and Manifold's (Apache 2.0) ask for a copy wherever the app goes
    shutil.copy(HERE / "LICENSE", out / "LICENSE.txt")
    shutil.copy(SRC / "vendor" / "manifold-LICENSE", out / "manifold-LICENSE.txt")
    # OpenCascade, for STEP files, with its licence (LGPL-2.1) and where its source is
    occ = occ_files()
    shutil.rmtree(out / "occ", ignore_errors=True)
    if occ:
        (out / "occ").mkdir()
        for name in ("replicad_single.js", "replicad_single.wasm"):
            shutil.copy(occ[name], out / "occ" / name)
        shutil.copy(occ["LICENSE"], out / "occ" / "LICENSE.txt")
        (out / "occ" / "SOURCE.txt").write_text("\n".join([
            f"OpenCascade, as built by replicad: the npm package replicad-opencascadejs {OCC_VERSION}, unchanged (LGPL-2.1, LICENSE.txt).",
            f"Its files: https://www.npmjs.com/package/replicad-opencascadejs/v/{OCC_VERSION}",
            "Its build's source: https://github.com/sgenoud/replicad (packages/replicad-opencascadejs)",
            "OpenCascade's source: https://github.com/Open-Cascade-SAS/OCCT",
            "Yagi Studio loads it only to make STEP files; you may replace these two files with a compatible build of your own.", ""]),
            encoding="utf-8")
    # Quick Build's photos (src/quick/), beside the page, as in the web app
    shutil.rmtree(out / "quick", ignore_errors=True)
    shutil.copytree(SRC / "quick", out / "quick")
    full = document(page("Yagi Studio", f"<style>\n{faces}</style>", read("android-shim.js") + "\n"))
    (out / "index.html").write_text(full, encoding="utf-8")
    print(f"android/app/src/main/assets/index.html  {len(full) / 1024:.0f} KB")


def web():
    """The installable web app: the page, with its fonts, icons and service worker beside it."""
    fonts = HERE / "android" / "app" / "src" / "main" / "assets" / "fonts"
    out = HERE / "dist" / "web"
    shutil.rmtree(out, ignore_errors=True)
    (out / "fonts").mkdir(parents=True)
    (out / "icons").mkdir()
    for f in fonts.iterdir():
        shutil.copy(f, out / "fonts" / f.name)
    # each icon's name carries a hash of its picture, so a new picture is a new address: an installed app (Edge and Chrome on
    # Windows keep their own copy, for the taskbar and the title bar) only fetches its icons again when their addresses change,
    # and the bee stayed the old Yagi mark on the owner's PC under the same names (2026-11-20)
    icon = {}
    for f in sorted((SRC / "icons").iterdir()):
        name = f"{f.stem}.{hashlib.sha256(f.read_bytes()).hexdigest()[:8]}{f.suffix}"
        shutil.copy(f, out / "icons" / name)
        icon[f.stem] = "icons/" + name
    shutil.copy(HERE / "LICENSE", out / "LICENSE")
    shutil.copy(SRC / "site-README.md", out / "README.md")
    # Quick Build's photos, beside the page (the single-file page fetches them from the site), kept for offline use like the rest
    shutil.copytree(SRC / "quick", out / "quick")
    # iOS's default status bar style keeps the page below the bar, so the top needs no inset
    head = ('<link rel="manifest" href="manifest.webmanifest">\n'
            '<meta name="theme-color" content="#16324F">\n'
            '<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
            '<meta name="apple-mobile-web-app-title" content="Yagi Studio">\n'
            f'<link rel="apple-touch-icon" href="{icon["apple-touch-icon"]}">\n'
            f'<link rel="icon" type="image/png" sizes="32x32" href="{icon["icon-32"]}">\n'
            f'<link rel="icon" type="image/png" sizes="192x192" href="{icon["icon-192"]}">\n')
    faces = "".join(f"@font-face {{ font-family: '{family}'; font-weight: {weight}; font-display: swap; "
                    f"src: url(fonts/{file}) format('woff2'); }}\n" for family, weight, file in ANDROID_FONTS)
    full = document(page("Yagi Studio", f"{head}<style>\n{faces}</style>", read("web-shim.js") + "\n"))
    (out / "index.html").write_text(full, encoding="utf-8")
    (out / "manifest.webmanifest").write_text(json.dumps({
        "name": "Yagi Studio",
        "short_name": "Yagi Studio",
        "description": "A Yagi antenna simulator and tuning assistant that runs on your device.",
        "id": "./",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "background_color": "#16324F",
        "theme_color": "#16324F",
        "icons": [{"src": icon[f"icon-{px}"], "sizes": f"{px}x{px}", "type": "image/png"} for px in (32, 48, 64, 96, 128, 192, 256, 512)]
                 + [{"src": icon["icon-maskable-512"], "sizes": "512x512", "type": "image/png", "purpose": "maskable"}],
    }, indent=2) + "\n", encoding="utf-8")
    files = sorted(p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file())
    worker = (SRC / "sw.js").read_text(encoding="utf-8")
    version = hashlib.sha256(worker.encode() + b"".join((out / f).read_bytes() for f in files)).hexdigest()[:12]
    worker = worker.replace("__VERSION__", version).replace("__FILES__", json.dumps(files))
    (out / "sw.js").write_text(worker, encoding="utf-8")
    print(f"dist/web/  {len(full) / 1024:.0f} KB page, {len(files) + 1} files, version {version}")


def main():
    dist = HERE / "dist"
    dist.mkdir(exist_ok=True)
    inner = page()
    (dist / "artifact.html").write_text(inner, encoding="utf-8")
    full = document(inner)
    (dist / "yagi-studio.html").write_text(full, encoding="utf-8")
    print(f"dist/yagi-studio.html  {len(full) / 1024:.0f} KB")
    android()
    web()


if __name__ == "__main__":
    main()
