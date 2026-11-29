// Hands the pen drive's serial (read by main.js) to the page. Nothing else from Node is exposed.
const { contextBridge } = require("electron");
const arg = (k) => (process.argv.find((a) => a.startsWith(`--k360-${k}=`)) || "").slice(k.length + 8);
contextBridge.exposeInMainWorld("k360Desktop", Object.freeze({ serial: arg("serial"), machine: arg("machine"), version: arg("version"), drive: arg("drive") }));
