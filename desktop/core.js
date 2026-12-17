// Sankhya OS pen drive edition: the app (one version of it). The starter (main.js) picks which version runs.
// - Runs the bundled, obfuscated Next server on 127.0.0.1 and shows it in a window. No internet is needed to work.
// - Keeps all data in a "data" folder next to SankhyaOS.exe, so the business data lives on the pen drive.
// - Reads the pen drive's hardware serial and hands it to the page as window.k360Desktop.serial. The licence
//   (14-day trial, then an activation code) is signed by the server for that serial, so a copy on another drive
//   or laptop does not open.
// - Updates: finds a newer version online (or in a file from the provider), checks Sankhya OS's signature,
//   backs up the data, unpacks it into versions\<version>\ and restarts into it. The data folder is never changed.
const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const { execFile, execFileSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const START = "/stone/offline";
/** The Sankhya OS website: licence, requests and updates. */
const SITE = process.env.K360_API || "https://www.sankhyaos.co.in";
/** Sankhya OS's signing key, public half (the same key signs licences). Robots may swap in a test key. */
const UPDATE_KEY = process.env.K360_UPDATE_TEST_KEY || "tbKVAAWLsc8NtXObGlZ/o6V/6yJie3gbjjksXx8OB9g=";

let ctx = null; // from the starter: version, appDir, serverDir, exeDir, versionsDir, confirm(), fail(), newer()
const exeDir = () => ctx.exeDir;

const clean = (s) => String(s || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
/** PowerShell's answer, or null when it failed or timed out (so "no answer" can be told apart from an empty one). */
const psTry = (cmd, timeout = 8000) => {
  try { return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout, windowsHide: true, encoding: "utf8" }).trim(); } catch { return null; }
};
const ps = (cmd, timeout) => psTry(cmd, timeout) ?? "";
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16).toUpperCase();
/**
 * A disk "serial" some makers fill with a placeholder, the same on every unit: too short ("6"), no digit but 0
 * ("Optane_0000", "0000_0000"), or only a few different characters ("AAAAAAAA"). Two buyers would then share a
 * serial, and with it one trial and one licence, so such a value is not used.
 */
const weakSerial = (s) => s.length < 6 || !/[1-9]/.test(s) || new Set(s).size < 4;

/** The drive's volume serial from `vol` (plain cmd, no PowerShell or WMI, so it answers fast and reliably), or "". */
function volCmd(letter) {
  try {
    const out = execFileSync("cmd.exe", ["/d", "/c", "vol", `${letter}:`], { timeout: 8000, windowsHide: true, encoding: "utf8" });
    const m = out.match(/([0-9A-F]{4})-([0-9A-F]{4})\s*$/im);
    return m ? `${m[1]}${m[2]}`.toUpperCase() : "";
  } catch { return ""; }
}

/**
 * Where the drive keeps the ID it registered under, next to the trial start (hidden ".karobar360" at the drive root).
 * It is saved with the volume serial, so a copy of the drive's files on another drive (a new volume serial) does not
 * carry it over: that drive reads its own ID.
 */
const savedIdFile = () => path.join(path.parse(exeDir()).root, ".karobar360", "drive-id");
const validId = (s) => /^(PD|VOL)-[A-Z0-9]{6,100}$/.test(s);
function readSavedId(vol) {
  try {
    const [v, id] = fs.readFileSync(savedIdFile(), "utf8").trim().split("|");
    return vol && v === vol && validId(id) ? id : "";
  } catch { return ""; }
}
function saveId(vol, id) {
  if (!vol) return;
  try {
    const f = savedIdFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `${vol}|${id}`);
    execFileSync("attrib", ["+h", path.dirname(f)], { windowsHide: true, timeout: 5000 });
  } catch { /* read-only drive: the ID is worked out again next time */ }
}
/** When this ID's trial began on this drive or computer, or Infinity if it never ran here. */
function trialSeen(id) {
  const seen = trialFiles(id).map((f) => { try { return Number(fs.readFileSync(f, "utf8").trim()) || 0; } catch { return 0; } }).filter((x) => x > 1.5e12);
  return seen.length ? Math.min(...seen) : Infinity;
}

/**
 * The ID the licence and trial are tied to: the pen drive's own serial number (PD-, stays the same after formatting),
 * else its volume serial (VOL-), else this computer (PC-).
 *
 * It must not change from one start to the next, or the server sees a new drive: a new install row and a fresh trial,
 * apart from the drive's real record and licence. Reading the hardware serial goes through PowerShell and can fail or
 * time out (a slow start right after an update, antivirus scanning the drive), which used to drop the drive to its
 * VOL- ID. So the ID is worked out once and saved on the drive; later starts reuse it. A drive that has run under both
 * IDs (before this was saved) keeps the one whose trial began first: the record it was first registered with.
 *
 * The ID is saved only once the hardware serial has been read, or PowerShell has answered that the drive has none.
 * If PowerShell fails or times out, this start uses the VOL- ID but saves nothing, so the next start tries again;
 * otherwise one bad start would tie the drive to its VOL- ID for good, away from the PD- record and licence.
 */
function driveSerial() {
  if (process.env.K360_SERIAL) return process.env.K360_SERIAL; // testing only
  if (process.platform === "win32") {
    const letter = path.parse(exeDir()).root.replace(/[:\\/]/g, "");
    if (/^[A-Za-z]$/.test(letter)) {
      const volume = volCmd(letter);
      const saved = readSavedId(volume);
      if (saved) return saved;
      let pd = "";
      let answered = false; // PowerShell answered at least once (with a serial or without one)
      for (let i = 0; i < 3 && !pd; i++) {
        const out = psTry(`(Get-Partition -DriveLetter ${letter} -ErrorAction SilentlyContinue | Get-Disk -ErrorAction SilentlyContinue).SerialNumber`, 20000);
        if (out === null) continue;
        answered = true;
        const disk = clean(out);
        if (!weakSerial(disk)) pd = `PD-${disk}`.slice(0, 100);
      }
      let vol = clean(ps(`(Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${letter}:'").VolumeSerialNumber`)) || volume;
      vol = weakSerial(vol) ? "" : `VOL-${vol}`;
      const ids = [pd, vol].filter(Boolean);
      if (ids.length) {
        const id = ids.reduce((a, b) => (trialSeen(b) < trialSeen(a) ? b : a));
        if (pd || answered) saveId(volume, id);
        return id;
      }
    }
  }
  return `PC-${hash(`${os.hostname()}|${os.userInfo().username}|${os.cpus()[0]?.model ?? ""}`)}`;
}

/** Windows' own tar (bsdtar, reads zip). Another tar earlier on PATH, such as Git's, cannot unpack zip files. */
function winTar() {
  const t = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  return fs.existsSync(t) ? t : "tar";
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
// window shows "Starting Sankhya OS…" and waits up to 4 minutes; it gives up at once if the server stops.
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

/**
 * The start screen, shown at once while the app server starts: light background, the logo block cut into slabs by a saw, over and over, a large logo
 * and name, a moving bar, how long it has been (so a slow first start doesn't look stuck) and short tips.
 */
const SPLASH_BG = "#dfe3dc";
// The logo loop on the start screen: the block is cut into SLABS slabs, once every LOOP seconds.
const SLABS = 8, LOOP = 9;
// The marble cube logo, read once from the app's own files (desktop/pack.mjs copies public/ beside the server).
let markData = null;
function mark() {
  if (markData !== null) return markData;
  try { markData = "data:image/png;base64," + fs.readFileSync(path.join(ctx.serverDir, "public", "brand", "sankhyaos-mark.png")).toString("base64"); }
  catch { markData = ""; }
  return markData;
}
const splash = (version, expect) => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;font-family:"Segoe UI",system-ui,sans-serif;color:#111412;overflow:hidden;user-select:none;
  background:radial-gradient(1100px 720px at 50% 30%,#ffffff 0%,#d3d8d0 70%)}
.wrap>*{opacity:0;animation:rise .7s ease-out forwards}
.wrap>*:nth-child(2){animation-delay:.12s}.wrap>*:nth-child(3){animation-delay:.24s}.wrap>*:nth-child(4){animation-delay:.36s}
@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center;padding:24px;box-sizing:border-box}
.mark{width:clamp(150px,16vw,210px);aspect-ratio:341/271;position:relative;filter:drop-shadow(0 18px 28px rgba(13,107,78,.22));animation:float ${LOOP}s ease-in-out infinite}
.slab{position:absolute;inset:0;animation:part ${LOOP}s cubic-bezier(.45,0,.25,1) infinite}
.slab{background:url("${mark()}") 0 0/100% 100% no-repeat}
.cutl{position:absolute;top:4%;bottom:4%;width:2px;margin-left:-1px;background:rgba(10,40,28,.55);opacity:0;animation:cutl ${LOOP}s linear infinite}
.saw{position:absolute;top:-6%;bottom:-6%;left:2%;width:3px;margin-left:-1.5px;border-radius:3px;background:linear-gradient(#fff0,#fff 20%,#e8fff4 80%,#fff0);box-shadow:0 0 10px 3px rgba(143,208,176,.9),0 0 22px 6px rgba(13,107,78,.35);opacity:0;animation:saw ${LOOP}s ease-in-out infinite}
@keyframes saw{0%,14%{left:2%;opacity:0}17%{opacity:1}50%{left:94%;opacity:1}54%,100%{left:94%;opacity:0}}
${Array.from({ length: SLABS - 1 }, (_, k) => k + 1).map((i) => { const x = (100 * i) / SLABS, t = (16 + ((x - 2) / 92) * 34).toFixed(1); return `.c${i}{left:${x}%;animation-name:cut${i}}@keyframes cut${i}{0%,${t}%{opacity:0}${(+t + 1.5).toFixed(1)}%,54%{opacity:1}60%,100%{opacity:0}}`; }).join("")}
${Array.from({ length: SLABS }, (_, i) => i).map((i) => { const w = 100 / SLABS, mid = (SLABS - 1) / 2; return `.s${i}{clip-path:inset(0 ${(100 - w * (i + 1)).toFixed(2)}% 0 ${(w * i).toFixed(2)}%);animation-name:part${i}}@keyframes part${i}{0%,54%{transform:none}68%,86%{transform:translate(${((i - mid) * 11).toFixed(1)}px,${i % 2 ? -4 : 3}px) rotate(${((i - mid) * 1.2).toFixed(1)}deg)}100%{transform:none}}`; }).join("")}
@keyframes float{0%,100%{transform:translateY(0) rotate(0deg)}25%{transform:translateY(-9px) rotate(-2deg)}50%{transform:translateY(-4px) rotate(0deg)}75%{transform:translateY(-10px) rotate(2deg)}}
.logo{position:relative;display:grid;place-items:center}
.logo::before{content:"";position:absolute;width:150%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,rgba(95,174,140,.32),rgba(13,107,78,.08) 45%,transparent 70%);animation:glow 5.5s ease-in-out infinite}
@keyframes glow{0%,100%{transform:scale(.9);opacity:.6}50%{transform:scale(1.08);opacity:1}}
@media (prefers-reduced-motion:reduce){.mark,.fill,.logo::before,.slab,.saw,.cutl{animation:none}.saw,.cutl{display:none}.wrap>*{animation:none;opacity:1}}
h1{font-size:clamp(48px,6.4vw,88px);line-height:1;margin:0;letter-spacing:-.025em;font-weight:700}
.tag{margin-top:14px;font-size:clamp(19px,2.1vw,26px);color:#4a514c}
.track{width:min(620px,82vw);height:10px;border-radius:99px;background:#e4e7e1;overflow:hidden}
.fill{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#0d6b4e,#3f9a74,#8fd0b0,#3f9a74,#0d6b4e);background-size:200% 100%;animation:shine 2.4s linear infinite;transition:width .25s linear}
@keyframes shine{from{background-position:200% 0}to{background-position:0 0}}
.pct{margin-top:12px;font-size:clamp(16px,1.6vw,20px);color:#4a514c;font-variant-numeric:tabular-nums}
.status{font-size:clamp(22px,2.4vw,32px);font-weight:600}
.sub{margin-top:10px;font-size:clamp(16px,1.6vw,20px);color:#4a514c;min-height:28px;max-width:760px}
.tip{position:fixed;left:0;right:0;bottom:44px;padding:0 24px;text-align:center;font-size:clamp(16px,1.6vw,20px);color:#7a827c;transition:opacity .5s}
.ver{position:fixed;top:18px;right:26px;font-size:15px;color:#7a827c}
</style></head><body>
<div class="ver">Version ${version}</div>
<div class="wrap">
  ${mark() ? `<div class="logo" aria-hidden="true"><div class="mark">${Array.from({ length: SLABS }, (_, i) => `<div class="slab s${i}"></div>`).join("")}${Array.from({ length: SLABS - 1 }, (_, i) => `<div class="cutl c${i + 1}"></div>`).join("")}<div class="saw"></div></div></div>` : ""}
  <div><h1>Sankhya OS</h1><div class="tag">Your stone business, on this pen drive</div></div>
  <div><div class="track"><div class="fill" id="fill"></div></div><div class="pct" id="pct">&nbsp;</div></div>
  <div><div class="status">Starting Sankhya OS&#8230;</div><div class="sub" id="sub">&nbsp;</div></div>
</div>
<div class="tip" id="tip"></div>
<script>
var tips = ["Your records stay on this pen drive. Keep it safe, and take a backup from Settings now and then.",
  "New sale and New purchase are one click away on the Dashboard.",
  "Search any block, lot, invoice or party from the box at the top left.",
  "Ledgers: Record receipt or Record payment straight from any party.",
  "Masters: bring in customers, suppliers and more with Import from Excel.",
  "Updates never touch your data: it is backed up before anything is installed.",
  "Forgot the password? Contact the provider."];
var i = Math.floor(Math.random() * tips.length), tip = document.getElementById("tip"), sub = document.getElementById("sub"), t0 = Date.now();
// The bar follows how long the last start took on this computer (${expect} ms): 90% at that time, then it creeps
// towards 99% until the app is ready, when done() fills it.
var expect = ${expect}, fill = document.getElementById("fill"), pct = document.getElementById("pct"), over = false;
function bar() {
  var t = Date.now() - t0, p = t < expect ? 90 * t / expect : 90 + 9 * (1 - Math.exp(-(t - expect) / expect));
  fill.style.width = p.toFixed(1) + "%";
  var left = Math.ceil((expect - t) / 1000);
  over = left <= 0;
  pct.textContent = Math.floor(p) + "%" + (left > 0 ? " \u00b7 about " + (left >= 60 ? Math.round(left / 60) + " min" : left + " s") + " left" : " \u00b7 almost ready");
}
function done() { clearInterval(timer); fill.style.transition = "width .25s"; fill.style.width = "100%"; pct.textContent = "100%"; }
bar(); var timer = setInterval(bar, 200);
function next() { tip.style.opacity = 0; setTimeout(function () { tip.textContent = "Tip: " + tips[i++ % tips.length]; tip.style.opacity = 1; }, 500); }
next(); setInterval(next, 5000);
setInterval(function () {
  var s = Math.round((Date.now() - t0) / 1000);
  sub.textContent = !over || s < 25 ? "" : "The first start on a computer can take a minute or two (" + s + " s). Please keep the pen drive plugged in.";
}, 1000);
</script></body></html>`)}`;

let server = null;
const localDir = (...p) => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Karobar360", ...p);
function compileCache() {
  return localDir("code-cache", String(ctx.version));
}

/**
 * Faster starts: a pen drive is slow at opening its ~2,000 small app files, so the app server runs from a copy on
 * this computer's own disk. Only the program is copied, never the data (that stays on the pen drive and is read
 * by the window, not the server). The copy is made once per computer and version:
 * - from the update's single package file kept on the drive (quick to read), before the app starts, or
 * - file by file in the background after the app has opened, when there is no package (the first version on a drive).
 * Anything wrong with the copy: the server simply runs from the pen drive, as before.
 */
const PACK = "package.zip";
const cacheFor = (v) => localDir("app-cache", String(v));
const cacheOk = (d) => fs.existsSync(path.join(d, ".ok")) && fs.existsSync(path.join(d, "server", "server.js"));
function dropOldCaches() {
  try { for (const d of fs.readdirSync(localDir("app-cache"))) if (d !== String(ctx.version)) fs.rmSync(localDir("app-cache", d), { recursive: true, force: true }); } catch {}
}
async function cacheFromPack() {
  const pack = path.join(ctx.appDir, PACK), dir = cacheFor(ctx.version), part = `${dir}.part`;
  if (ctx.bundled || !fs.existsSync(pack)) return false;
  try {
    await fs.promises.rm(part, { recursive: true, force: true });
    await fs.promises.mkdir(part, { recursive: true });
    await new Promise((res, rej) => {
      const t = spawn(winTar(), ["-xmf", pack, "-C", part], { windowsHide: true });
      const kill = setTimeout(() => t.kill(), 120000);
      t.on("error", (e) => { clearTimeout(kill); rej(e); });
      t.on("close", (c) => { clearTimeout(kill); c === 0 ? res() : rej(new Error("unpack")); });
    });
    if (!fs.existsSync(path.join(part, "server", "server.js"))) throw new Error("incomplete");
    await fs.promises.rm(dir, { recursive: true, force: true });
    await fs.promises.rename(part, dir);
    fs.writeFileSync(path.join(dir, ".ok"), String(ctx.version));
    return true;
  } catch { await fs.promises.rm(part, { recursive: true, force: true }).catch(() => {}); return false; }
}
/** After the app has opened: copy the server from the drive at an easy pace, for the next start. */
async function cacheInBackground() {
  const dir = cacheFor(ctx.version), part = `${dir}.part`;
  if (cacheOk(dir)) return;
  try {
    await fs.promises.rm(part, { recursive: true, force: true });
    await fs.promises.cp(ctx.serverDir, path.join(part, "server"), { recursive: true });
    await fs.promises.rm(dir, { recursive: true, force: true });
    await fs.promises.rename(part, dir);
    fs.writeFileSync(path.join(dir, ".ok"), String(ctx.version));
  } catch { await fs.promises.rm(part, { recursive: true, force: true }).catch(() => {}); }
}
/** Where to run the server from this time: the local copy when it is ready (or can be made at once), else the drive. */
async function serverDirNow() {
  dropOldCaches();
  const dir = cacheFor(ctx.version);
  if (cacheOk(dir) || (await cacheFromPack())) return path.join(dir, "server");
  return null;
}

async function startServer() {
  const local = await serverDirNow().catch(() => null);
  try { return await runServer(local ?? ctx.serverDir); } catch (e) {
    if (!local) throw e;
    // The local copy would not start: remove it and run from the pen drive.
    try { server?.kill(); } catch {}
    fs.rmSync(cacheFor(ctx.version), { recursive: true, force: true });
    return runServer(ctx.serverDir);
  } finally { if (!local) setTimeout(() => { cacheInBackground(); }, 20000); }
}
async function runServer(dir) {
  const port = await freePort();
  const p = spawn(process.execPath, [path.join(dir, "server.js")], {
    cwd: dir,
    // NODE_COMPILE_CACHE: the server's compiled code is kept on this computer's own disk (not the pen drive), so later
    // starts skip compiling it again. A computer without room for it simply compiles as before.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1", NEXT_TELEMETRY_DISABLED: "1", NODE_COMPILE_CACHE: compileCache() },
    windowsHide: true,
    stdio: "ignore",
  });
  server = p;
  // While starting, a failure is handled by the caller (try the pen drive, or the version before); after that, say so.
  let up = false;
  p.on("exit", (code) => { if (up && code && !app.isQuitting) dialog.showErrorBox("Sankhya OS", "Sankhya OS stopped unexpectedly. Please open it again."); });
  await waitFor(port);
  up = true;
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
  const root = path.parse(exeDir()).root;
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
      if (f.startsWith(path.parse(exeDir()).root + ".karobar360")) execFileSync("attrib", ["+h", path.dirname(f)], { windowsHide: true, timeout: 5000 });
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

// ─── Updates ────────────────────────────────────────────────────────────────────────────────────────────────
//
// An update file (.k360) is the new version's zip with Sankhya OS's signed note at the end:
//   [zip bytes][note JSON][note length: 10 digits]["K360UPD1"]
// The note {m, s}: m is the manifest as text {product, version, sha256 (of the zip), size, notes, publishedAt},
// s its Ed25519 signature. Online updates are the same file, downloaded from the website.

const TAIL = "K360UPD1";
const updatesDir = () => ctx.versionsDir;
const pub = () => crypto.createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(UPDATE_KEY, "base64").toString("base64url") }, format: "jwk" });

/** Checks a signed manifest; returns it, or throws with a reason a person can read. */
function checkManifest(m, s) {
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(m), pub(), Buffer.from(s, "base64")); } catch {}
  if (!ok) throw new Error("This update is not signed by Sankhya OS. It was not installed.");
  const man = JSON.parse(m);
  if (man.product !== "karobar360-pendrive" || !/^\d+(\.\d+){1,3}$/.test(man.version)) throw new Error("This is not a Sankhya OS pen drive update.");
  return man;
}

/** Reads the note at the end of an update file. */
async function readNote(file) {
  const fh = await fs.promises.open(file, "r");
  try {
    const { size } = await fh.stat();
    const tail = Buffer.alloc(18);
    await fh.read(tail, 0, 18, size - 18);
    if (tail.subarray(10).toString() !== TAIL) throw new Error("This is not a Sankhya OS update file.");
    const len = Number(tail.subarray(0, 10).toString());
    const note = Buffer.alloc(len);
    await fh.read(note, 0, len, size - 18 - len);
    const { m, s } = JSON.parse(note.toString());
    return { man: checkManifest(m, s), zipSize: size - 18 - len };
  } finally { await fh.close(); }
}

async function sha256Of(file, bytes) {
  const h = crypto.createHash("sha256");
  await new Promise((res, rej) => fs.createReadStream(file, { start: 0, end: bytes - 1 }).on("data", (d) => h.update(d)).on("end", res).on("error", rej));
  return h.digest("hex");
}

/**
 * Before any update: a copy of the data folder's records and window storage, on the drive (backups\) and on this
 * computer, so an update can never cost the business its data. The last 3 on each are kept.
 */
async function backupData(tag) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const data = app.getPath("userData");
  const places = [path.join(exeDir(), "backups"), path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Karobar360", "backups")];
  let done = 0;
  for (const root of places) {
    try {
      const to = path.join(root, `${stamp} before ${tag}`);
      await fs.promises.mkdir(to, { recursive: true });
      for (const f of fs.readdirSync(data)) {
        if (/^karobar360-records\.json/.test(f) || f === "Local Storage") await fs.promises.cp(path.join(data, f), path.join(to, f), { recursive: true });
      }
      done++;
      const old = fs.readdirSync(root).sort().reverse().slice(3);
      for (const o of old) await fs.promises.rm(path.join(root, o), { recursive: true, force: true }).catch(() => {});
    } catch { /* one copy is enough to go on */ }
  }
  if (!done) throw new Error("Could not back up the data first, so the update was not installed. Check the pen drive has free space.");
}

/**
 * Daily copies of the records: once a day (at start and on closing), the records file is copied to backups\daily on
 * the drive and on this computer. The last 7 days are kept in each place. Settings → Your data lists them to restore.
 */
const DAILY_DIRS = () => [
  { where: "drive", dir: path.join(exeDir(), "backups", "daily") },
  { where: "computer", dir: path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Karobar360", "backups", "daily") },
];
const DAILY_NAME = /^records-(\d{4}-\d{2}-\d{2})\.json$/;
async function dailyBackup() {
  const text = readRecords();
  if (!text) return;
  const day = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  for (const { dir } of DAILY_DIRS()) {
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      const file = path.join(dir, `records-${day}.json`);
      const tmp = `${file}.new`;
      await fs.promises.writeFile(tmp, text, "utf8");
      await fs.promises.rename(tmp, file);
      const old = fs.readdirSync(dir).filter((f) => DAILY_NAME.test(f)).sort().reverse().slice(7);
      for (const o of old) await fs.promises.rm(path.join(dir, o), { force: true }).catch(() => {});
    } catch { /* full or read-only: the other place still gets its copy */ }
  }
}
function listDailyBackups() {
  const out = [];
  for (const { where, dir } of DAILY_DIRS()) {
    try {
      for (const f of fs.readdirSync(dir)) {
        const m = DAILY_NAME.exec(f);
        if (!m) continue;
        const st = fs.statSync(path.join(dir, f));
        out.push({ where, day: m[1], name: f, bytes: st.size, at: st.mtime.toISOString() });
      }
    } catch { /* no copies there yet */ }
  }
  return out.sort((a, b) => (b.day + b.where).localeCompare(a.day + a.where));
}
function readDailyBackup(where, name) {
  const place = DAILY_DIRS().find((d) => d.where === where);
  if (!place || !DAILY_NAME.test(String(name))) return null;
  try { return goodJson(fs.readFileSync(path.join(place.dir, name), "utf8")); } catch { return null; }
}

/** Seconds left for a step, from how fast it has gone so far; null until there is enough to judge. */
const secsLeft = (done, total, since) => {
  const t = (Date.now() - since) / 1000;
  return done > 0 && total > done && t >= 2 ? Math.round(((total - done) * t) / done) : null;
};

/** How many files a zip holds, from its end record (null if it cannot be read). */
function zipEntries(zip) {
  try {
    const fd = fs.openSync(zip, "r");
    const size = fs.fstatSync(fd).size, len = Math.min(size, 66000), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd);
    for (let i = len - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) return buf.readUInt16LE(i + 10) || null;
  } catch {}
  return null;
}

const unzip = (zip, to, onFile) => new Promise((resolve, reject) => {
  // Windows 10 and 11 come with tar, which unpacks zip files. -m: keep today's file dates. Most pen drives are FAT32,
  // which cannot take the dates stored in the zip; tar then ends with an error and the update was refused.
  // -v lists each file as it is written, which drives the progress bar and the time left.
  const t = spawn(winTar(), ["-xvmf", zip, "-C", to], { windowsHide: true });
  const kill = setTimeout(() => t.kill(), 15 * 60000);
  let tail = "";
  t.stderr.on("data", (d) => { const s = tail + d; const lines = s.split(/\r?\n/); tail = lines.pop(); onFile(lines.filter((l) => l.startsWith("x ")).length); });
  t.stdout.on("data", () => {});
  t.on("error", () => { clearTimeout(kill); reject(new Error("The update could not be unpacked.")); });
  t.on("close", (code) => { clearTimeout(kill); code === 0 ? resolve() : reject(new Error("The update could not be unpacked.")); });
});

let progress = () => {};
let steps = 3; // 4 when downloading first
let installed = null; // version installed this session, waiting for a restart
let installing = false; // an update is being downloaded or installed: closing the window asks first

/** Installs an update file: check, back up, unpack into versions\<version>\, mark ready. */
async function installFile(file) {
  const n = (step) => ({ download: 1, check: steps - 2, backup: steps - 1, unpack: steps }[step]);
  const say = (p) => progress({ ...p, n: n(p.step), of: steps });
  say({ step: "check", text: "Checking the update…" });
  const { man, zipSize } = await readNote(file);
  if (!ctx.newer(man.version, ctx.version)) throw new Error(`This drive already has version ${ctx.version}; the update is ${man.version}.`);
  if (man.size !== zipSize || (await sha256Of(file, zipSize)) !== man.sha256) throw new Error("The update file is damaged or incomplete. Download it again.");
  say({ step: "backup", text: "Backing up your data…" });
  await backupData(man.version);
  say({ step: "unpack", text: `Installing version ${man.version}…` });
  const dir = path.join(updatesDir(), man.version);
  const part = `${dir}.part`;
  await fs.promises.rm(part, { recursive: true, force: true });
  await fs.promises.mkdir(part, { recursive: true });
  const zip = `${part}.zip`;
  // Copying the update onto the drive comes first; the files it holds count for the rest. Both feed one bar.
  const files = zipEntries(file) ?? 0;
  const total = zipSize + files * 40000; // ~40 KB of pen drive writing per file, judged from real drives
  const since = Date.now();
  let shown = 0;
  const tick = (done) => {
    if (Date.now() - shown < 500) return;
    shown = Date.now();
    say({ step: "unpack", text: `Installing version ${man.version}…`, got: done, total, left: secsLeft(done, total, since) });
  };
  await new Promise((res, rej) => {
    let c = 0;
    const r = fs.createReadStream(file, { start: 0, end: zipSize - 1 });
    r.on("data", (b) => { c += b.length; tick(c); });
    r.pipe(fs.createWriteStream(zip)).on("finish", res).on("error", rej);
  });
  let done = 0;
  try { await unzip(zip, part, (k) => { done += k; tick(zipSize + Math.min(done, files) * 40000); }); } catch (e) { await fs.promises.rm(zip, { force: true }).catch(() => {}); throw e; }
  const v = (() => { try { return JSON.parse(fs.readFileSync(path.join(part, "version.json"), "utf8")).version; } catch { return null; } })();
  if (v !== man.version || !fs.existsSync(path.join(part, "core.js")) || !fs.existsSync(path.join(part, "server", "server.js"))) {
    await fs.promises.rm(part, { recursive: true, force: true });
    await fs.promises.rm(zip, { force: true }).catch(() => {});
    throw new Error("The update is incomplete. It was not installed.");
  }
  await fs.promises.rm(dir, { recursive: true, force: true });
  await fs.promises.rename(part, dir);
  await fs.promises.rename(zip, path.join(dir, PACK)).catch(() => fs.promises.rm(zip, { force: true }).catch(() => {}));
  fs.writeFileSync(path.join(dir, ".ok"), man.sha256);
  // Keep only this version and the one running now; older copies just take space on the drive.
  for (const d of fs.readdirSync(updatesDir())) {
    if (/^\d/.test(d) && d !== man.version && d !== ctx.version) await fs.promises.rm(path.join(updatesDir(), d), { recursive: true, force: true }).catch(() => {});
  }
  installed = man.version;
  steps = 3;
  progress({ step: "done", text: `Version ${man.version} is installed. Restart Sankhya OS to use it.`, version: man.version });
  return { ok: true, version: man.version };
}

/** What the website offers: the newest version and its note, or none. */
async function latest() {
  const r = await net.fetch(`${SITE}/api/updates/latest`, { cache: "no-store" });
  if (!r.ok) throw new Error("Could not reach Sankhya OS to look for updates.");
  const j = await r.json();
  if (!j?.m || !j?.s || !j?.url) return null;
  const man = checkManifest(j.m, j.s);
  return { ...man, url: j.url };
}

/** Downloads the newest version from the website (in steps, so a slow line shows progress), then installs it. */
async function installOnline() {
  const l = await latest();
  if (!l || !ctx.newer(l.version, ctx.version)) throw new Error("This drive already has the newest version.");
  await fs.promises.mkdir(updatesDir(), { recursive: true });
  const file = path.join(updatesDir(), `download-${l.version}.k360`);
  const r = await net.fetch(l.url);
  if (!r.ok || !r.body) throw new Error("The download did not start. Try again, or ask the provider for the update file.");
  const total = Number(r.headers.get("content-length")) || 0;
  const out = fs.createWriteStream(file);
  let got = 0, shown = 0;
  const since = Date.now();
  steps = 4;
  try {
    for await (const chunk of r.body) {
      got += chunk.length;
      if (!out.write(chunk)) await new Promise((res) => out.once("drain", res));
      if (Date.now() - shown > 400) { shown = Date.now(); progress({ step: "download", text: `Downloading version ${l.version}…`, got, total, left: secsLeft(got, total, since), n: 1, of: 4 }); }
    }
  } finally { await new Promise((res) => out.end(res)); }
  try { return await installFile(file); } finally { steps = 3; await fs.promises.rm(file, { force: true }).catch(() => {}); }
}

function updates(win) {
  progress = (p) => { try { win.webContents.send("k360-update-progress", p); } catch {} };
  const safe = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { const error = String(e?.message || e); progress({ step: "error", text: error }); return { ok: false, error }; } };
  ipcMain.handle("k360-update-info", safe(async () => {
    const l = await latest();
    return { ok: true, current: ctx.version, installed, latest: l ? { version: l.version, notes: l.notes ?? "", size: l.size, publishedAt: l.publishedAt } : null, newer: !!l && ctx.newer(l.version, installed || ctx.version) };
  }));
  const guarded = (fn) => async (...a) => { installing = true; try { return await fn(...a); } finally { installing = false; } };
  ipcMain.handle("k360-update-online", safe(guarded(() => installOnline())));
  ipcMain.handle("k360-update-file", safe(async () => {
    // Robots pass a file directly; a person picks it.
    const given = process.env.K360_UPDATE_TEST_FILE;
    const pick = given ? { canceled: false, filePaths: [given] } : await dialog.showOpenDialog(win, { title: "Choose the Sankhya OS update file", filters: [{ name: "Sankhya OS update", extensions: ["k360"] }], properties: ["openFile"] });
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true };
    return guarded(() => installFile(pick.filePaths[0]))();
  }));
  ipcMain.handle("k360-update-restart", async () => { await recordsDone(); app.relaunch(); app.exit(0); });
}

// ─── The window ─────────────────────────────────────────────────────────────────────────────────────────────

async function main() {
  const serial = driveSerial();
  ipcMain.handle("k360-trial-start", (_e, ms) => trialStart(serial, Number(ms) || 0));
  ipcMain.on("k360-records-read", (e) => { e.returnValue = readRecords(); });
  ipcMain.handle("k360-records-save", (_e, json) => (typeof json === "string" && goodJson(json) ? saveRecords(json) : false));
  // The rest of the window's storage (licence, passwords) is small; Chromium writes it lazily, so write it out after
  // every save and every 2 seconds, so a pen drive pulled out or a power cut loses as little as possible.
  const flush = () => { try { session.defaultSession.flushStorageData(); } catch {} };
  ipcMain.handle("k360-flush", async () => { flush(); return recordsDone(); });
  ipcMain.handle("k360-backups-list", () => listDailyBackups());
  ipcMain.handle("k360-backups-read", (_e, where, name) => readDailyBackup(String(where), String(name)));
  dailyBackup().catch(() => {});
  setInterval(flush, 2000).unref?.();
  // Closing: finish the last save of the records first.
  let closing = false;
  app.on("before-quit", (e) => {
    flush();
    if (closing) return;
    e.preventDefault(); closing = true;
    // Finish the last save, then keep today's copy, then close.
    recordsDone().then(() => dailyBackup()).catch(() => {}).finally(() => app.quit());
  });

  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, show: false, backgroundColor: SPLASH_BG, title: "Sankhya OS",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(ctx.appDir, "preload.js"),
      contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: !app.isPackaged,
      additionalArguments: [`--k360-serial=${serial}`, `--k360-machine=${os.hostname()}`, `--k360-version=${ctx.version}`, `--k360-drive=${path.parse(exeDir()).root}`],
    },
  });
  win.removeMenu();
  win.once("ready-to-show", () => win.show());
  // Closing in the middle of an update leaves it half installed: ask first.
  win.on("close", (e) => {
    if (!installing) return;
    const c = dialog.showMessageBoxSync(win, {
      type: "warning", buttons: ["Keep updating", "Close anyway"], defaultId: 0, cancelId: 0, noLink: true,
      title: "Update in progress", message: "Sankhya OS is installing an update.",
      detail: "It can take up to 5 to 10 minutes. Please don't close in between, and keep the pen drive in. Your data is safe either way.",
    });
    if (c === 0) e.preventDefault();
  });
  // Links to WhatsApp, phone calls and the website open outside the app.
  const outside = (url) => !url.startsWith(`${ctx.scheme}://`);
  win.webContents.setWindowOpenHandler(({ url }) => { if (outside(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (outside(url)) { e.preventDefault(); shell.openExternal(url); } });
  updates(win);
  // Something on screen at once, while the app server starts. The bar is timed on the last start on this computer.
  const timesFile = path.join(app.getPath("userData"), "start-times.json");
  let times = {};
  try { times = JSON.parse(fs.readFileSync(timesFile, "utf8")) || {}; } catch {}
  const host = os.hostname();
  const expect = Math.min(240000, Math.max(4000, Number(times[host]) || 25000));
  const t0 = Date.now();
  await win.loadURL(splash(ctx.version, expect));
  win.show();

  let port;
  try { port = await startServer(); } catch (e) { if (ctx.fail()) return; throw e; } // a new version that won't start: back to the one before
  try { times[host] = Date.now() - t0; fs.writeFileSync(timesFile, JSON.stringify(times)); } catch {}
  try { await win.webContents.executeJavaScript("done()"); await new Promise((r) => setTimeout(r, 300)); } catch {}
  protocol.handle(ctx.scheme, (req) => {
    const u = new URL(req.url);
    const init = { method: req.method, headers: req.headers, redirect: "manual" };
    if (!["GET", "HEAD"].includes(req.method)) { init.body = req.body; init.duplex = "half"; }
    return net.fetch(`http://127.0.0.1:${port}${u.pathname}${u.search}`, init);
  });
  await win.loadURL(`${ctx.scheme}://app${START}`);
  ctx.confirm(); // this version opens: keep it
}

exports.start = (c) => {
  ctx = c;
  try { app.commandLine.appendSwitch("disk-cache-dir", localDir("web-cache")); } catch {}
  app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.on("before-quit", () => { app.isQuitting = true; server?.kill(); });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(main).catch((e) => { dialog.showErrorBox("Sankhya OS", `Sankhya OS could not start.\n\n${e.message}`); app.quit(); });
};
