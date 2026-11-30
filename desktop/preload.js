// Hands the pen drive's serial (read by main.js) to the page, and the one call that keeps this drive's trial start
// outside the data folder. Nothing else from Node is exposed.
const { contextBridge, ipcRenderer } = require("electron");
const arg = (k) => (process.argv.find((a) => a.startsWith(`--k360-${k}=`)) || "").slice(k.length + 8);
contextBridge.exposeInMainWorld("k360Desktop", Object.freeze({
  serial: arg("serial"), machine: arg("machine"), version: arg("version"), drive: arg("drive"),
  /** Records ms as this drive's trial start if it has none yet; returns the earliest start ever recorded for it. */
  trialStart: (ms) => ipcRenderer.invoke("k360-trial-start", Number(ms) || 0),
  /** Writes the window's storage to the pen drive now, and waits for the last save of the records. */
  flush: () => ipcRenderer.invoke("k360-flush"),
  /** The business records: a file on the pen drive (no 10 MB limit). read() at start; save() after each change. */
  records: Object.freeze({
    read: () => ipcRenderer.sendSync("k360-records-read"),
    save: (json) => ipcRenderer.invoke("k360-records-save", String(json)),
  }),
}));
