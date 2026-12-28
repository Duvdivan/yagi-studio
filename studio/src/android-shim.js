/*
 * The page inside the Android app: what a WebView lacks, over the bridge in MainActivity.kt. Only the
 * app's build of the page carries this file, and it goes first, so that the rest finds these in place.
 *
 *  - navigator.serial, over USB. The NanoVNA code in engine.js stays as it is on the web.
 *  - saving files, through Android's own "save to" screen. Blob links do nothing in a WebView.
 *  - copying and printing.
 *  - the system bars taking the page's background, and the Back button closing dialogs.
 */
(function (root) {
  "use strict";
  const B = root.DuvAndroid;
  if (!B) return;

  /* Calls that Android answers later, once someone has picked a file or given a permission. */
  const pending = new Map();
  let nextId = 1;
  const ask = (method, ...args) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    B[method](id, ...args);
  });

  let usbIn = null;           // the open port's stream controller

  root.DuvBridge = {
    done(id, ok, message) {
      const p = pending.get(id);
      pending.delete(id);
      if (!p) return;
      if (ok) p.resolve(message); else p.reject(new Error(message));
    },
    usbData(base64) {
      if (!usbIn) return;
      const text = atob(base64), bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
      usbIn.enqueue(bytes);
    },
    usbClosed() {
      if (usbIn) { try { usbIn.close(); } catch (e) { /* already closed */ } }
      usbIn = null;
    },
    /** Back: closes a dialog if one is open. Android does the rest. */
    back() {
      const menu = document.querySelector(".menu"), photo = document.querySelector("#qb-lb:not([hidden])");
      if (!menu && !photo && !document.querySelector(".modal-back")) return false;
      // as Escape does it: a dialog taken away without closing would leave the page behind it out of reach
      (menu ? menu.querySelector("button") || menu : document).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return true;
    },
  };

  class UsbPort {
    async open() {
      await ask("usbOpen");
      this.readable = new ReadableStream({ start: (c) => { usbIn = c; } });
      this.writable = new WritableStream({
        write: (bytes) => {
          let text = "";
          for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
          if (!B.usbWrite(btoa(text))) throw new Error("The NanoVNA isn't connected.");
        },
      });
    }
    async close() { B.usbClose(); }
  }
  Object.defineProperty(navigator, "serial", {
    value: { requestPort: async () => new UsbPort(), getPorts: async () => [] },
  });

  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async (text) => { B.copyText(String(text)); } },
  });
  root.print = () => B.printPage();

  /* For app-core.js and friends: resolves true once saved, false if the person backed out. */
  root.ysNative = {
    platform: "android",
    // text as it is; bytes (a 3MF) as base64, through saveBytes, which APKs before 1.9 don't have (binary says whether this one does)
    binary: typeof B.saveBytes === "function",
    save: async (name, data) => {
      if (typeof data === "string") return (await ask("saveFile", name, data)) === "saved";
      let bin = "";
      for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      return (await ask("saveBytes", name, btoa(bin))) === "saved";
    },
  };

  /* The bars behind the status bar and navigation follow the page's theme, including its own switch. */
  const paintBars = () => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg");
    if (bg) B.setBars(bg);
  };
  document.addEventListener("DOMContentLoaded", () => {
    paintBars();
    new MutationObserver(paintBars).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paintBars);
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
