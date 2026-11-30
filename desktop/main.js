// Karobar360 pen drive edition: the starter. It stays the same from version to version; everything else updates.
//
// The app itself (core.js, preload.js and the app server) comes in versions. The one built into Karobar360.exe is
// always there; updates add newer ones under "versions\<version>\" on the pen drive (desktop/core.js installs them).
// This starter opens the newest version that is complete and has not failed, and falls back to the one before:
//   - a version gets ".ok" only once it was downloaded, checked against Karobar360's signature and unpacked;
//   - before a version runs, the starter leaves a ".trying" mark; the version removes it once its window has
//     opened. A mark still there at the next start means that version did not open: it is marked bad and skipped.
// The business data (the "data" folder) is never touched by any of this.
const { app, dialog, protocol } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SCHEME = "k360"; // a fixed origin (k360://app) keeps the saved data the same whatever port the server gets
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// Data on the pen drive, beside the program, when that folder can be written to.
const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
if (app.isPackaged) {
  const dataDir = path.join(exeDir, "data");
  try { fs.mkdirSync(dataDir, { recursive: true }); fs.accessSync(dataDir, fs.constants.W_OK); app.setPath("userData", dataDir); } catch { /* read-only drive: keep the laptop's app data */ }
}

if (!app.requestSingleInstanceLock()) { app.quit(); return; }

const VERSIONS = path.join(exeDir, "versions");
const BAD = path.join(VERSIONS, "bad.json");
const BUNDLED = {
  version: app.getVersion(),
  appDir: __dirname,
  serverDir: app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "build", "server"),
  bundled: true,
};

/** "1.1.24" > "1.1.9": compares number by number. */
const newer = (a, b) => {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
};
const readBad = () => { try { return JSON.parse(fs.readFileSync(BAD, "utf8")); } catch { return []; } };
const markBad = (v) => { try { fs.mkdirSync(VERSIONS, { recursive: true }); fs.writeFileSync(BAD, JSON.stringify([...new Set([...readBad(), v])])); } catch {} };

/** The newest installed version that may run, else the built-in one. */
function pick() {
  if (!app.isPackaged || process.env.K360_BUILTIN_ONLY) return BUNDLED;
  let names = [];
  try { names = fs.readdirSync(VERSIONS); } catch { return BUNDLED; }
  const bad = readBad();
  const ready = names
    .filter((v) => /^\d+(\.\d+){1,3}$/.test(v) && !bad.includes(v) && newer(v, BUNDLED.version) && fs.existsSync(path.join(VERSIONS, v, ".ok")))
    .sort((a, b) => (newer(a, b) ? -1 : 1));
  for (const v of ready) {
    const dir = path.join(VERSIONS, v);
    const trying = path.join(dir, ".trying");
    if (fs.existsSync(trying)) { markBad(v); try { fs.rmSync(trying, { force: true }); } catch {} continue; } // did not open last time
    try { fs.writeFileSync(trying, String(Date.now())); } catch {}
    return { version: v, appDir: dir, serverDir: path.join(dir, "server"), bundled: false };
  }
  return BUNDLED;
}

function run(v) {
  const ctx = {
    ...v, exeDir, versionsDir: VERSIONS, bundledVersion: BUNDLED.version, scheme: SCHEME, newer,
    /** Called by the version once its window shows the app: it opens, so it may run again. */
    confirm: () => { if (!v.bundled) { try { fs.rmSync(path.join(v.appDir, ".trying"), { force: true }); } catch {} } },
    /** Called by the version when it cannot run (its app server stopped while starting): start again without it. */
    fail: () => { if (v.bundled) return false; markBad(v.version); app.relaunch(); app.exit(0); return true; },
  };
  require(path.join(v.appDir, "core.js")).start(ctx);
}

const chosen = pick();
try {
  run(chosen);
} catch (e) {
  // A version that does not even load: mark it and open the built-in one instead.
  if (chosen.bundled) { app.whenReady().then(() => { dialog.showErrorBox("Karobar360", `Karobar360 could not start.\n\n${e.message}`); app.quit(); }); }
  else { markBad(chosen.version); run(BUNDLED); }
}
