// Karobar360 pen drive edition: a Windows shell around the offline edition (/stone/offline).
// - Runs the bundled, obfuscated Next server on 127.0.0.1 and shows it in a window. No internet is needed to work.
// - Keeps all data in a "data" folder next to Karobar360.exe, so the business data lives on the pen drive.
// - Reads the pen drive's hardware serial and hands it to the page as window.k360Desktop.serial. The licence
//   (14-day trial, then an activation code) is signed by the server for that serial, so a copy on another drive
//   or laptop does not open.
const { app, BrowserWindow, dialog, net, protocol, shell } = require("electron");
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

function waitFor(port, ms = 30000) {
  const end = Date.now() + ms;
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/robots.txt", timeout: 2000 }, (r) => { r.resume(); resolve(); });
      req.on("error", () => (Date.now() > end ? reject(new Error("The app did not start")) : setTimeout(tryOnce, 300)));
      req.on("timeout", () => req.destroy());
    };
    tryOnce();
  });
}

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

async function main() {
  const serial = driveSerial();
  const port = await startServer();
  protocol.handle(SCHEME, (req) => {
    const u = new URL(req.url);
    const init = { method: req.method, headers: req.headers, redirect: "manual" };
    if (!["GET", "HEAD"].includes(req.method)) { init.body = req.body; init.duplex = "half"; }
    return net.fetch(`http://127.0.0.1:${port}${u.pathname}${u.search}`, init);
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
  await win.loadURL(`${SCHEME}://app${START}`);
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("before-quit", () => { app.isQuitting = true; server?.kill(); });
app.on("window-all-closed", () => app.quit());
app.whenReady().then(main).catch((e) => { dialog.showErrorBox("Karobar360", `Karobar360 could not start.\n\n${e.message}`); app.quit(); });
