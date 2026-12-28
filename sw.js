/*
 * The web app's service worker: keeps every file on the device, so it opens with no network.
 *
 * build.py fills in the file list and a version made from the files' contents. A new build therefore
 * makes this file differ, which is how the browser notices an update. It fetches the new files in the
 * background, and they take over the next time the app is opened: a page already open is one file and
 * carries on as it is, so nobody loses work in the middle of something.
 */
const VERSION = "d03200987576";
const FILES = ["LICENSE", "README.md", "fonts/OFL-barlow-condensed.txt", "fonts/OFL-ibm-plex-mono.txt", "fonts/OFL-ibm-plex-sans.txt", "fonts/barlow-condensed-600.woff2", "fonts/ibm-plex-mono-400.woff2", "fonts/ibm-plex-mono-500.woff2", "fonts/ibm-plex-sans.woff2", "icons/apple-touch-icon.cd45b5bf.png", "icons/icon-128.21103156.png", "icons/icon-192.af4ffa1c.png", "icons/icon-256.272b26a3.png", "icons/icon-32.b6572c91.png", "icons/icon-48.f154422d.png", "icons/icon-512.4e4e1cee.png", "icons/icon-64.c4edce4f.png", "icons/icon-96.01285519.png", "icons/icon-maskable-512.ba46538e.png", "index.html", "manifest.webmanifest", "quick/calipers.jpg", "quick/cap.jpg", "quick/clamp.jpg", "quick/coax_back.jpg", "quick/coax_fwd.jpg", "quick/coax_strip.jpg", "quick/coax_tin.jpg", "quick/finished.jpg", "quick/joint_done.jpg", "quick/labels.jpg", "quick/on_table.jpg", "quick/pod_back.jpg", "quick/pod_base.jpg", "quick/pod_cell.jpg", "quick/pod_core.jpg", "quick/pod_side.jpg", "quick/pod_up.jpg", "quick/pod_whole.jpg", "quick/rods_cut.jpg", "quick/solder_clip.jpg", "quick/swr_screen.jpg", "quick/table_vna.jpg", "quick/tail_nuts.jpg", "quick/verdict.jpg"];
const CACHE = "yagi-studio-" + VERSION;

self.addEventListener("install", (e) => {
  // "reload" skips the browser's web cache, or a new version could store the previous one's files
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith("yagi-studio-") && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const wanted = e.request.mode === "navigate" ? "index.html" : e.request;
  // where the browser won't give it its cache (storage blocked, or cleared under it), the network still does
  e.respondWith(caches.open(CACHE).then((c) => c.match(wanted, { ignoreSearch: true })).catch(() => null).then((hit) => hit || fetch(e.request)));
});
