// Karobar360 pen drive edition: a Windows shell around the offline edition (/stone/offline).
// - Runs the bundled, obfuscated Next server on 127.0.0.1 and shows it in a window. No internet is needed to work.
// - Keeps all data in a "data" folder next to Karobar360.exe, so the business data lives on the pen drive.
// - Reads the pen drive's hardware serial and hands it to the page as window.k360Desktop.serial. The licence
//   (14-day trial, then an activation code) is signed by the server for that serial, so a copy on another drive
//   or laptop does not open.
const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const { execFileSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const SCHEME = "k360"; // a fixed origin (k360://app) keeps the saved data the same whatever port the server gets
const START = "/stone/offline";
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// Data on the pen drive, beside the program, when that folder can be written to.
const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
if (app.isPackaged) {
  const dataDir = path.join(exeDir, "data");
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.accessSync(dataDir, fs.constants.W_OK); app.setPath("userData", dataDir); } catch { /* read-only drive: keep the laptop's app data */ }
}

if (!app.requestSingleInstanceLock()) app.quit();

const clean = (s) => String(s || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const ps = (cmd) => {
  try { return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 8000, windowsHide: true, encoding: "utf8" }).trim(); } catch { return ""; }
};
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16).toUpperCase();

/** The pen drive's own serial number (stays the same after formatting), else the volume serial, else this computer. */
function driveSerial() {
  if (process.env.K360_SERIAL) return process.env.K360_SERIAL; // testing only
  if (process.platform === "win32") {
    const letter = path.parse(exeDir).root.replace(/[:\\/]/g, "");
    if (/^[A-Za-z]$/.test(letter)) {
      const disk = clean(ps(`(Get-Partition -DriveLetter ${letter} -ErrorAction SilentlyContinue | Get-Disk -ErrorAction SilentlyContinue).SerialNumber`));
      if (disk.length >= 6) return `PD-${disk}`.slice(0, 100);
      const vol = clean(ps(`(Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${letter}:'").VolumeSerialNumber`));
      if (vol.length >= 6) return `VOL-${vol}`;
    }
  }
  return `PC-${hash(`${os.hostname()}|${os.userInfo().username}|${os.cpus()[0]?.model ?? ""}`)}`;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = require("node:net").createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

// The first start on a computer can be slow (a new pen drive, the antivirus reading every file once), so the
// window shows "Starting Karobar360…" and waits up to 4 minutes; it gives up at once if the server stops.
function waitFor(port, ms = 240000) {
  const end = Date.now() + ms;
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      if (server && server.exitCode !== null) return reject(new Error("The app stopped while starting. Please open it again."));
      const req = http.get({ host: "127.0.0.1", port, path: "/robots.txt", timeout: 10000 }, (r) => { r.resume(); resolve(); });
      req.on("error", () => (Date.now() > end ? reject(new Error("The app did not start in 4 minutes. Please open it again.")) : setTimeout(tryOnce, 500)));
      req.on("timeout", () => req.destroy());
    };
    tryOnce();
  });
}

const SPLASH = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#d3d9d1;font-family:Segoe UI,system-ui,sans-serif;color:#1d2a22">
<div style="text-align:center"><div style="font-size:22px;font-weight:600">Starting Karobar360…</div>
<div style="margin-top:8px;font-size:14px;color:#4a5a50">The first start on a computer can take a minute.</div></div></body></html>`)}`;

let server = null;
async function startServer() {
  const dir = app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "build", "server");
  const port = await freePort();
  server = spawn(process.execPath, [path.join(dir, "server.js")], {
    cwd: dir,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1", NEXT_TELEMETRY_DISABLED: "1" },
    windowsHide: true,
    stdio: "ignore",
  });
  server.on("exit", (code) => { if (code && !app.isQuitting) dialog.showErrorBox("Karobar360", "Karobar360 stopped unexpectedly. Please open it again."); });
  await waitFor(port);
  return port;
}

/**
 * The 14-day trial runs once per pen drive serial. Its start is kept outside the data folder too: in a hidden
 * folder at the root of the pen drive and in this computer's app data. Deleting or replacing the data folder,
 * or restoring a backup into a fresh setup, therefore does not start a new trial. (Once the drive has been
 * online, the server's record for the serial decides anyway.)
 */
function trialFiles(serial) {
  const h = crypto.createHash("sha256").update(`k360-trial|${serial}`).digest("hex").slice(0, 16);
  const root = path.parse(exeDir).root;
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return [path.join(root, ".karobar360", `t-${h}`), path.join(local, "Karobar360", `t-${h}`)];
}
function trialStart(serial, ms) {
  const files = trialFiles(serial);
  const seen = files.map((f) => { try { return Number(fs.readFileSync(f, "utf8").trim()) || 0; } catch { return 0; } }).filter((x) => x > 1.5e12);
  const first = Math.min(...seen, ms > 1.5e12 ? ms : Infinity);
  if (!Number.isFinite(first)) return 0;
  for (const f of files) {
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, String(first));
      if (f.startsWith(path.parse(exeDir).root + ".karobar360")) execFileSync("attrib", ["+h", path.dirname(f)], { windowsHide: true, timeout: 5000 });
    } catch { /* read-only drive or no rights: the other copy still holds it */ }
  }
  return first;
}

/**
 * The business records: one file in the data folder on the pen drive, so the drive's size is the only limit (the
 * window's own storage holds about 10 MB, photos included). Every save writes a new copy, makes it safe on the
 * drive, then swaps it in; the copy before is kept. A save cut short (drive pulled, power cut) leaves the last good
 * copy to open from. Saves are queued: only the newest waits, and closing the app finishes it first.
 */
const REC = () => path.join(app.getPath("userData"), "karobar360-records.json");
const REC_TMP = () => `${REC()}.new`;
const REC_PREV = () => `${REC()}.prev`;
const goodJson = (t) => { try { const d = JSON.parse(t); return d && d.v === 1 ? t : null; } catch { return null; } };
function readRecords() {
  for (const f of [REC(), REC_TMP(), REC_PREV()]) {
    try { const t = goodJson(fs.readFileSync(f, "utf8")); if (t) return t; } catch {}
  }
  return null;
}
async function writeRecords(json) {
  const fh = await fs.promises.open(REC_TMP(), "w");
  try { await fh.writeFile(json, "utf8"); await fh.sync(); } finally { await fh.close(); }
  if (fs.existsSync(REC())) await fs.promises.rename(REC(), REC_PREV());
  await fs.promises.rename(REC_TMP(), REC());
}
let recNext = null, recBusy = null, recFailed = false;
function saveRecords(json) {
  recNext = json;
  if (!recBusy) recBusy = (async () => {
    while (recNext !== null) {
      const j = recNext; recNext = null;
      try { await writeRecords(j); recFailed = false; } catch { recFailed = true; }
    }
    recBusy = null;
  })();
  return recBusy.then(() => !recFailed);
}
const recordsDone = () => (recBusy ? recBusy.then(() => !recFailed) : Promise.resolve(!recFailed));

async function main() {
  const serial = driveSerial();
  ipcMain.handle("k360-trial-start", (_e, ms) => trialStart(serial, Number(ms) || 0));
  ipcMain.on("k360-records-read", (e) => { e.returnValue = readRecords(); });
  ipcMain.handle("k360-records-save", (_e, json) => (typeof json === "string" && goodJson(json) ? saveRecords(json) : false));
  // The rest of the window's storage (licence, passwords) is small; Chromium writes it lazily, so write it out after
  // every save and every 2 seconds, so a pen drive pulled out or a power cut loses as little as possible.
  const flush = () => { try { session.defaultSession.flushStorageData(); } catch {} };
  ipcMain.handle("k360-flush", async () => { flush(); return recordsDone(); });
  setInterval(flush, 2000).unref?.();
  // Closing: finish the last save of the records first.
  let closing = false;
  app.on("before-quit", (e) => {
    flush();
    if (closing || (!recBusy && recNext === null)) return;
    e.preventDefault(); closing = true;
    recordsDone().finally(() => app.quit());
  });

  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, show: false, backgroundColor: "#d3d9d1", title: "Karobar360",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: !app.isPackaged,
      additionalArguments: [`--k360-serial=${serial}`, `--k360-machine=${os.hostname()}`, `--k360-version=${app.getVersion()}`, `--k360-drive=${path.parse(exeDir).root}`],
    },
  });
  win.removeMenu();
  win.once("ready-to-show", () => win.show());
  // Links to WhatsApp, phone calls and the website open outside the app.
  const outside = (url) => !url.startsWith(`${SCHEME}://`);
  win.webContents.setWindowOpenHandler(({ url }) => { if (outside(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (outside(url)) { e.preventDefault(); shell.openExternal(url); } });
  // Something on screen at once, while the app server starts.
  await win.loadURL(SPLASH);
  win.show();

  const port = await startServer();
  protocol.handle(SCHEME, (req) => {
    const u = new URL(req.url);
    const init = { method: req.method, headers: req.headers, redirect: "manual" };
    if (!["GET", "HEAD"].includes(req.method)) { init.body = req.body; init.duplex = "half"; }
    return net.fetch(`http://127.0.0.1:${port}${u.pathname}${u.search}`, init);
  });
  await win.loadURL(`${SCHEME}://app${START}`);
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("before-quit", () => { app.isQuitting = true; server?.kill(); });
app.on("window-all-closed", () => app.quit());
app.whenReady().then(main).catch((e) => { dialog.showErrorBox("Karobar360", `Karobar360 could not start.\n\n${e.message}`); app.quit(); });
