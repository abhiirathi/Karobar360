// Robot tests for the pen drive EXE (desktop/, Electron), run on a built SankhyaOS.exe folder.
//
//   node scripts/robots-exe.mjs <folder with SankhyaOS.exe>
//
// Each robot uses its own copy of the app folder (the app keeps its data in "data" next to SankhyaOS.exe),
// starts SankhyaOS.exe with Chrome's remote debugging port and drives the real window: setup, password,
// admin password, records, restarts, trial end, one trial per serial, clock, forged licence, a crash while saving.
// The internet is cut for the app (proxy to a dead port), so nothing is registered on the live website;
// online registration and activation codes are therefore not exercised here.
import { spawn, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign as edSign } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, parse } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = process.argv[2];
if (!SRC || !existsSync(join(SRC, "SankhyaOS.exe"))) { console.error("Give the folder that holds SankhyaOS.exe"); process.exit(1); }

const results = [];
let cur = null;
async function robot(group, name, fn) {
  cur = { group, name, checks: [], notes: [], ms: 0 };
  const t = Date.now();
  try { await fn(); } catch (e) { cur.checks.push({ ok: false, what: `crashed: ${String(e?.stack ?? e).split("\n").slice(0, 2).join(" | ")}` }); }
  cur.ms = Date.now() - t;
  results.push(cur);
  const bad = cur.checks.filter((c) => !c.ok);
  console.log(`${bad.length ? "FAIL" : "ok  "}  [${group}] ${name}${bad.length ? `\n        ${bad.map((b) => b.what).join("\n        ")}` : ""}${cur.notes.length ? `\n        note: ${cur.notes.join("\n        note: ")}` : ""}`);
}
const check = (ok, what) => { cur.checks.push({ ok: !!ok, what }); return !!ok; };
const note = (s) => cur.notes.push(s);
const eq = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), `${what} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 864e5;
const PASS = "ganesh@123";
let dbgPort = 9330;
const serials = [];

/** Where the EXE keeps a drive's trial start outside its data folder (desktop/main.js trialFiles). */
function trialFiles(dir, serial) {
  const h = createHash("sha256").update(`k360-trial|${serial}`).digest("hex").slice(0, 16);
  const local = process.env.LOCALAPPDATA || join(process.env.USERPROFILE, "AppData", "Local");
  return [join(parse(dir).root, ".karobar360", `t-${h}`), join(local, "Karobar360", `t-${h}`)];
}

/** One pen drive: its own copy of the app folder. */
class Drive {
  constructor(serial = `PD-ROBOT${String(serials.length + 1).padStart(4, "0")}`, env = {}) {
    this.env = env;
    this.dir = mkdtempSync(join(tmpdir(), "k360exe-"));
    cpSync(SRC, this.dir, { recursive: true });
    this.serial = serial;
    serials.push(serial);
  }
  async start() {
    this.port = dbgPort++;
    this.proc = spawn(join(this.dir, "SankhyaOS.exe"), [`--remote-debugging-port=${this.port}`, "--remote-allow-origins=*", "--proxy-server=127.0.0.1:9"], {
      env: { ...process.env, K360_SERIAL: this.serial, ...this.env }, stdio: "ignore",
    });
    this.exited = false;
    this.proc.on("exit", () => { this.exited = true; });
    let target = null;
    for (let i = 0; i < 480 && !target; i++) {
      await sleep(500);
      try { target = (await (await fetch(`http://127.0.0.1:${this.port}/json`)).json()).find((x) => x.type === "page" && x.url.startsWith("k360://")); } catch {}
      if (this.exited && !this.relaunches) throw new Error("SankhyaOS.exe exited at start");
    }
    if (!target) throw new Error("window did not open");
    for (let a = 1; ; a++) {
      this.ws = new WebSocket(target.webSocketDebuggerUrl);
      const ok = await new Promise((r) => { this.ws.onopen = () => r(true); this.ws.onerror = () => r(false); });
      if (ok) break;
      if (a >= 5) throw new Error("could not connect to the window for testing");
      await sleep(1000);
    }
    this.id = 0; this.pend = new Map(); this.events = [];
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && this.pend.has(m.id)) { this.pend.get(m.id)(m); this.pend.delete(m.id); } else if (m.method) this.events.push(m); };
    await this.send("Runtime.enable");
    await this.send("Network.enable");
    await this.waitText(/Set up Sankhya OS|Enter your password|Choose a password|Dashboard|trial has ended|subscription has ended/i, 40000);
    return this;
  }
  send(method, params = {}) { return new Promise((r) => { const i = ++this.id; this.pend.set(i, r); this.ws.send(JSON.stringify({ id: i, method, params })); }); }
  async ev(expr) {
    const r = await this.send("Runtime.evaluate", { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result?.result?.value;
  }
  text() { return this.ev("return document.body.innerText"); }
  async waitText(re, ms = 15000) {
    const end = Date.now() + ms;
    let t = "";
    while (Date.now() < end) { try { t = await this.text(); if (re.test(t)) return t; } catch {} await sleep(300); }
    throw new Error(`screen never showed ${re} (last: ${t.slice(0, 160).replace(/\s+/g, " ")})`);
  }
  async reload() { await this.ev("location.reload(); return 1").catch(() => {}); await sleep(2000); }
  click(label) {
    return this.ev(`const els = [...document.querySelectorAll("button, a, [role=button]")].filter((e) => e.offsetParent !== null);
      const want = ${JSON.stringify(label)}.toLowerCase();
      const el = els.find((e) => e.innerText.trim().toLowerCase() === want) || els.find((e) => e.innerText.trim().toLowerCase().startsWith(want));
      if (!el) throw new Error("no button " + want);
      el.click(); return el.innerText.trim();`);
  }
  fill(label, value) {
    return this.ev(`const lab = [...document.querySelectorAll("label")].find((l) => l.innerText.trim().toLowerCase().startsWith(${JSON.stringify(label)}.toLowerCase()));
      const inp = lab && lab.querySelector("input, textarea");
      if (!inp) throw new Error("no field " + ${JSON.stringify(label)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, ${JSON.stringify(String(value))}); inp.dispatchEvent(new Event("input", { bubbles: true })); return 1;`);
  }
  ls(k) { return this.ev(`return localStorage.getItem(${JSON.stringify(k)})`); }
  setLs(k, v) { return this.ev(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)}); return 1`); }
  db() { return this.ev(`return JSON.parse(window.k360Desktop.records.read() || "null")`); }
  setTrialStart(ms) { for (const f of trialFiles(this.dir, this.serial)) { try { writeFileSync(f, String(ms)); } catch {} } return this.setLs("k360-pd-first", String(ms)); }
  async stop() {
    if (!this.proc || this.exited) return;
    try { this.ws?.close(); } catch {}
    try { execFileSync("taskkill", ["/PID", String(this.proc.pid), "/T"], { stdio: "ignore" }); } catch {}
    for (let i = 0; i < 40 && !this.exited; i++) await sleep(250);
    if (!this.exited) { try { execFileSync("taskkill", ["/PID", String(this.proc.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} await sleep(1000); }
    await sleep(800);
  }
  async kill() { try { execFileSync("taskkill", ["/PID", String(this.proc.pid), "/T", "/F"], { stdio: "ignore" }); } catch {} for (let i = 0; i < 40 && !this.exited; i++) await sleep(250); await sleep(800); }
  async restart() { await this.stop(); return this.start(); }
  /** Ends every SankhyaOS.exe started from this drive's folder (also one the app restarted by itself). */
  killAll() { try { execFileSync("powershell.exe", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='SankhyaOS.exe'" | Where-Object { $_.ExecutablePath -like '${this.dir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: "ignore", timeout: 20000 }); } catch {} }
  async done() { await this.stop(); this.killAll(); await sleep(1000); try { rmSync(this.dir, { recursive: true, force: true }); } catch {} }
  /** First-run setup through the form, as a depot owner fills it (Distribution is ticked by default). */
  async setup(pass = PASS, also = []) {
    await this.waitText(/Set up Sankhya OS/);
    for (const b of also) await this.click(b); // more businesses: "Mine / quarry", "Manufacturing unit"
    await this.fill("Company name", "Shree Ganesh Marble Depot");
    await this.fill("Your name", "Ramesh");
    await this.fill("City", "Kishangarh");
    await this.fill("Email", "robot-test@example.com");
    await this.fill("Mobile", "9829012345");
    await this.fill("Password *", pass);
    await this.fill("Password again", pass);
    await this.click("Start my 14-day free trial");
    // Wait for the licence to be worked out: the trial banner, or the lock screen.
    return this.waitText(/Free trial|trial has ended/i, 30000);
  }
  async login(pass = PASS) {
    await this.waitText(/Enter your password/);
    await this.fill("Password", pass);
    await this.click("Open Sankhya OS");
    return this.waitText(/Free trial|That password is not right|Set a new password|trial has ended/i, 20000);
  }
  outside() { return [...new Set(this.events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => e.params.request.url).filter((u) => !u.startsWith("k360://") && !u.startsWith("data:") && !u.startsWith("devtools")))]; }
}

// ════════════════ Starts at all ════════════════
await robot("Start", "SankhyaOS.exe opens its window (server packages present)", async () => {
  check(existsSync(join(SRC, "resources", "server", "node_modules", "next", "package.json")), "resources\\server\\node_modules\\next is in the build");
  const d = await new Drive().start();
  check(/Set up Sankhya OS/.test(await d.text()), "first screen is the setup");
  await d.done();
});

// ════════════════ Setup ════════════════
await robot("Setup", "Setup screen: Distribution ticked, password asked", async () => {
  const d = await new Drive().start();
  const t = await d.waitText(/Set up Sankhya OS/);
  const pressed = await d.ev(`return [...document.querySelectorAll("button[aria-pressed=true]")].map((b) => b.innerText.split("\\n")[0])`);
  eq(pressed, ["Distribution / depot"], "Distribution / depot ticked by default");
  check(/Password \*/.test(t) && /Password again/.test(t), "asks for a password, twice");
  await d.fill("Company name", "X"); await d.fill("Email", "robot-test@example.com"); await d.fill("Mobile", "9829012345");
  await d.fill("Password *", "abc"); await d.fill("Password again", "abc");
  await d.click("Start my 14-day free trial"); await sleep(500);
  check(/at least 6 characters/.test(await d.text()), "password under 6 characters refused");
  await d.fill("Password *", "abcdef1"); await d.fill("Password again", "abcdef2");
  await d.click("Start my 14-day free trial"); await sleep(500);
  check(/not the same/.test(await d.text()), "two different passwords refused");
  await d.done();
});

await robot("Setup", "Depot set up with no internet: no sample data, no Tally, trial 14 days", async () => {
  const d = await new Drive().start();
  const t = await d.setup();
  check(/Free trial/i.test(t), "free trial banner");
  eq(Number((/(\d+) days? left/.exec(t) ?? [])[1]), 14, "14 days left");
  check(/Contact us/.test(t) && !/7728070898/.test(t.replace(/\s/g, "")), "banner offers Contact us and no phone numbers");
  const db = await d.db();
  const M = db?.settings?.modules ?? {};
  note(`Modules on: ${Object.entries(M).filter(([, v]) => v).map(([k]) => k).join(", ")}`);
  check(M.depot && !M.quarry && !M.processing, "Distribution/Depot only");
  check(!/Load sample data/.test(t), "no Load sample data on the Dashboard");
  const nav = await d.ev(`return [...document.querySelectorAll("a, button")].map((e) => e.innerText.trim())`);
  check(!nav.includes("Tally"), "no Tally in the menu");
  await d.click("Settings"); await sleep(1200);
  const s = await d.text();
  check(!/Load sample data/.test(s), "no Load sample data in Settings");
  check(/Numbering/.test(s) && /First invoice no\./.test(s), "Settings has Numbering (first invoice no.)");
  check(/Change password/.test(s), "Settings has Change password");
  check(existsSync(join(d.dir, "data")) && readdirSync(join(d.dir, "data")).length > 0, "records kept in data next to SankhyaOS.exe");
  note(`With no internet the window tried: ${d.outside().join(", ") || "nothing"}`);
  await d.done();
});

// ════════════════ Passwords ════════════════
await robot("Password", "Asked on every start; wrong one refused", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.restart();
  check(/Enter your password/.test(await d.text()), "after closing and opening again, the password is asked");
  const bad = await d.login("wrong-pass");
  check(/That password is not right/.test(bad), "wrong password refused");
  await d.fill("Password", PASS); await d.click("Open Sankhya OS");
  check(/Free trial/.test(await d.waitText(/Free trial|not right|trial has ended/)), "right password opens");
  await d.done();
});

await robot("Password", "Forgotten password: the admin password opens it, owner sets a new one", async () => {
  const d = await new Drive().start();
  await d.setup();
  const admin = await d.ls("k360-pd-admin-pending");
  check(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(admin ?? ""), `drive made an admin password (waiting to reach /admin): ${admin ? "yes" : "no"}`);
  check(!(await d.text()).includes(admin), "admin password is not shown to the owner");
  await d.restart();
  const t = await d.login(admin.toLowerCase().replace("-", " "));
  check(/Set a new password/.test(t), "admin password accepted (typed in small letters with a space) and asks for a new owner password");
  await d.fill("New password", "newpass99"); await d.fill("New password again", "newpass99"); await d.click("Save and open");
  check(/Free trial/.test(await d.waitText(/Free trial|trial has ended/)), "opens after the new password is set");
  await d.restart();
  check(/not right/.test(await d.login(PASS)), "the forgotten old password no longer works");
  await d.fill("Password", "newpass99"); await d.click("Open Sankhya OS");
  check(/Free trial/.test(await d.waitText(/Free trial|not right|trial has ended/)), "the new password works");
  await d.restart();
  const again = await d.login(admin);
  check(/Set a new password/.test(again), "the admin password still works later");
  await d.done();
});

await robot("Password", "Change password in Settings", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.click("Settings"); await sleep(1200);
  await d.fill("Current password", "nope-nope");
  await d.fill("New password", "changed77"); await d.fill("New password again", "changed77");
  await d.click("Change password"); await sleep(1500);
  check(/current password is not right/i.test(await d.text()), "wrong current password refused");
  await d.fill("Current password", PASS); await d.click("Change password"); await sleep(1500);
  check(/Password changed/.test(await d.text()), "password changed");
  await d.restart();
  check(/not right/.test(await d.login(PASS)), "old password refused");
  await d.fill("Password", "changed77"); await d.click("Open Sankhya OS");
  check(/Free trial/.test(await d.waitText(/Free trial|not right|trial has ended/)), "new password opens");
  await d.done();
});

// ════════════════ Records ════════════════
await robot("Records", "Records kept after closing; invoice numbering on a new depot", async () => {
  const d = await new Drive().start();
  await d.setup();
  const cust = { id: "cus1", kind: "customer", name: "Jain Tiles", company: "Jain Tiles Ajmer", gstin: "08ABCDE1234F1Z5", pan: "", phone: "", whatsapp: "", email: "", billing: "Station Road", city: "Ajmer", state: "08", pincode: "305001", shipping: "", contact: "", creditDays: 0, creditLimit: 0, bank: "", notes: "", createdAt: "2026-11-01" };
  await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.parties = [${JSON.stringify(cust)}]; await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); return 1`);
  await d.restart();
  await d.login();
  eq((await d.db())?.parties?.length, 1, "customer still there after a restart");
  await d.click("Sales"); await sleep(1000);
  try { await d.click("New sale"); } catch {}
  await sleep(1200);
  const no = await d.ev(`const lab = [...document.querySelectorAll("label")].find((l) => /Invoice no/i.test(l.innerText)); return lab?.querySelector("input")?.value ?? null`);
  check(no && /0001$/.test(no), `first invoice offered is 0001 (offered ${no})`);
  await d.done();
});

// ════════════════ Licence ════════════════
await robot("Licence", "Trial over: lock screen with both numbers, data kept", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.setTrialStart(Date.now() - 15 * DAY);
  await d.restart();
  await d.login();
  const t = await d.waitText(/trial has ended|Dashboard/i);
  check(/14-day free trial has ended/.test(t), "locked: the 14-day trial has ended");
  check(/contact the provider at \+91 7728070898 or \+91 85038 63962/i.test(t), "says: contact the provider at +91 7728070898 or +91 85038 63962");
  const calls = await d.ev(`return [...document.querySelectorAll("a[href^='tel:']")].map((a) => a.getAttribute("href"))`);
  eq(calls, ["tel:+917728070898", "tel:+918503863962"], "a Call button for each number");
  check(/data is safe/i.test(t), "says the data is safe");
  await d.done();
});

await robot("Licence", "Trial once per serial: data wiped and set up again stays locked", async () => {
  const d = await new Drive().start();
  await d.setup();
  const kept = trialFiles(d.dir, d.serial).filter((f) => existsSync(f));
  note(`Trial start kept outside the data folder in: ${kept.join(", ") || "nowhere"}`);
  check(kept.length > 0, "trial start kept outside the data folder");
  await d.setTrialStart(Date.now() - 15 * DAY);
  await d.stop();
  rmSync(join(d.dir, "data"), { recursive: true, force: true }); // the client deletes the data folder
  await d.start();
  const t = await d.setup();
  check(/trial has ended/i.test(t), "setting up again on the same pen drive does not give a new 14 days");
  await d.done();
});

await robot("Licence", "Trial once per serial: backup restored into a fresh setup stays locked", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.lots = [{ id: "l1", lotNo: "L-101", blockId: "", shipmentId: "", variety: "Rajnagar White", stoneType: "marble", thicknessMm: 18, finish: "Polished", grade: "A", pieces: 10, sqft: 500, available: 500, cost: 50000, listRate: 140, site: "depot", location: "A-1", createdAt: "2026-11-20", photos: [] }]; await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); return 1`);
  const backup = await d.ev(`return window.k360Desktop.records.read()`);
  await d.setTrialStart(Date.now() - 15 * DAY);
  await d.stop();
  rmSync(join(d.dir, "data"), { recursive: true, force: true });
  await d.start();
  const t = await d.setup();
  if (!/trial has ended/.test(t)) {
    await d.click("Settings"); await sleep(1000);
    await d.ev(`const inp = [...document.querySelectorAll("input[type=file]")].find((i) => /Restore backup/.test(i.closest("label")?.innerText || "")); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(backup)}], "b.json", { type: "application/json" })); inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true })); return 1`);
    await sleep(1500);
  }
  const after = await d.text();
  check(/trial has ended/i.test(after), "a restored backup on a fresh setup is still locked after the 14 days");
  await d.done();
});

await robot("Licence", "Clock set back 5 days", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.setLs("k360-pd-seen", String(Date.now() + 5 * DAY));
  await d.restart();
  await d.login();
  check(/trial has ended|Locked/i.test(await d.waitText(/trial has ended|Locked|Dashboard/i)), "locked");
  await d.done();
});

await robot("Licence", "Forged licence file refused", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.setTrialStart(Date.now() - 20 * DAY);
  await d.restart();
  await d.login();
  await d.waitText(/trial has ended/i);
  const body = Buffer.from(JSON.stringify({ id: "x", kind: "pendrive", serial: d.serial, company: "X", trialEnds: new Date(Date.now() + 999 * DAY).toISOString(), until: new Date(Date.now() + 999 * DAY).toISOString(), status: "active" })).toString("base64url");
  const fake = `${body}.${Buffer.alloc(64, 7).toString("base64url")}`;
  await d.ev(`const inp = document.querySelector("input[placeholder^='SOS']") || document.querySelector("input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, ${JSON.stringify(fake)}); inp.dispatchEvent(new Event("input", { bubbles: true })); return 1`);
  await d.click("Activate"); await sleep(1500);
  const t = await d.text();
  check(/trial has ended/i.test(t), "still locked");
  check(/not for this pen drive/i.test(t), "says the licence file is not for this pen drive");
  await d.done();
});

// ════════════════ Accidents ════════════════
await robot("Accidents", "Program killed (pen drive pulled) right after saving", async () => {
  const d = await new Drive().start();
  await d.setup();
  const runs = 4;
  let broken = 0, lost = 0, setupLost = 0;
  for (let i = 0; i < runs; i++) {
    // Saved the way the app saves (storage, then written to the drive), then the program is killed at once.
    await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.marker = ${i}; await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); await window.k360Desktop?.flush?.(); return 1`);
    await d.kill();
    await d.start();
    const first = await d.text();
    if (/Set up Sankhya OS/.test(first)) { setupLost++; break; }
    await d.login();
    const db = await d.db().catch(() => null);
    if (!db) broken++; else if (db.marker !== i) lost++;
  }
  note(`${runs} hard kills right after a save: ${setupLost ? "the whole depot was lost (back to setup)" : `${broken} unreadable, ${lost} lost that last save`}.`);
  check(!setupLost && broken === 0, "records never lost or unreadable");
  check(lost === 0, "the save just before the kill is kept");
  await d.done();
});

// ════════════════ Screens of the pen drive edition ════════════════
await robot("Screens", "Menu and links fit a pen drive: Dashboard, no website links, no Pricing/Team/Tally", async () => {
  const d = await new Drive().start();
  const t = await d.setup();
  const links = await d.ev(`return [...document.querySelectorAll("aside a, aside button")].map((e) => [e.innerText.trim(), e.getAttribute("href") || ""])`);
  const names = links.map((l) => l[0]);
  check(names.includes("Dashboard") && !names.includes("Overview"), "menu says Dashboard");
  check(!names.includes("All industries"), "no All industries link");
  check(!names.includes("Pricing") && !names.includes("Team") && !names.includes("Tally"), "no Pricing, Team or Tally");
  const logo = links.find((l) => /Sankhya OS/.test(l[0]));
  eq(logo?.[1], "/stone/offline", "logo leads to the dashboard, not the website");
  check(/New sale/.test(t), "New sale shortcut on the dashboard");
  check(/to pay/i.test(t) && /received/i.test(t) && /purchases/i.test(t), "To pay, Received and Purchases figures");
  await d.restart();
  { const t = await d.text(); check(/If password is forgotten, contact us/.test(t) && !/7728070898|85038/.test(t.replace(/\s/g, "")), "sign-in screen: If password is forgotten, contact us (no phone numbers)"); }
  await d.done();
});

await robot("Screens", "Manufacturing unit: no QR labels; Settings: Package, pinned Save", async () => {
  const d = await new Drive().start();
  await d.setup(PASS, ["Manufacturing unit"]);
  await d.click("Manufacturing unit"); await sleep(1200);
  check(!/QR labels/.test(await d.text()), "no QR labels on the unit's yard");
  await d.click("Inventory"); await sleep(1200);
  check(!/QR labels/.test(await d.text()), "no QR labels on Inventory");
  await d.click("Settings"); await sleep(1200);
  const s = await d.text();
  check(/Package/.test(s) && /Platinum/.test(s), "Settings shows the package (Platinum on the trial)");
  check(/Bill by bill/.test(s), "Settings has bill-by-bill switches");
  const pinned = await d.ev(`const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Save settings"); return b ? getComputedStyle(b.parentElement).position : null`);
  eq(pinned, "fixed", "Save settings stays in view");
  await d.done();
});

await robot("Requests", "Contact us and service requests with no internet: WhatsApp and call the provider", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.click("Website and services"); await sleep(1200);
  check(!/live slab stock/i.test(await d.text()), "no 'live slab stock' promise on a pen drive");
  const tel = await d.ev(`return [...document.querySelectorAll("a[href^='tel:']")].map((a) => a.getAttribute("href"))`);
  check(tel.includes("tel:+917728070898") && tel.includes("tel:+918503863962"), "both numbers to call on the services page");
  await d.click("Contact us"); await sleep(800);
  // The page has its own website-request form too: fill the one in the Contact us drawer.
  await d.ev(`const box = document.querySelector("[role=dialog]"); const put = (el, v) => { const p = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
    const field = (re) => [...box.querySelectorAll("label")].find((l) => re.test(l.innerText))?.querySelector("input, textarea");
    put(field(/^Your name/), "Ramesh"); put(field(/^Mobile/), "9829012345"); put([...box.querySelectorAll("textarea")].pop(), "Need help with GST invoice");
    [...box.querySelectorAll("button")].find((b) => b.innerText.trim() === "Send message").click(); return 1`);
  const t = await d.waitText(/No internet|Sent|could not/i, 30000);
  check(/No internet on this computer/.test(t), "with no internet it says so (nothing is silently lost)");
  const wa = await d.ev(`return [...document.querySelectorAll("a")].find((a) => a.innerText.trim() === "Send on WhatsApp")?.href ?? ""`);
  check(wa.startsWith("https://wa.me/917728070898") && decodeURIComponent(wa).includes("Need help with GST invoice") && decodeURIComponent(wa).includes(d.serial), "Send on WhatsApp goes to the provider with the message and the drive's serial");
  const tried = d.outside();
  check(tried.some((u) => u.endsWith("/api/request")), `the request was sent to the Sankhya OS website (${tried.filter((u) => /request/.test(u)).join(", ") || "none"})`);
  await d.done();
});

await robot("Records", "Masters and ledgers: Excel import, receipt, Export to Excel", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.click("Masters"); await sleep(1200);
  const m = await d.text();
  check(/Import from Excel/.test(m) && /Excel template/.test(m), "Customers: Import from Excel and Excel template");
  await d.click("Ledgers"); await sleep(1200);
  const l = await d.text();
  check(/Export to Excel/.test(l) && /Record receipt/.test(l), "Ledger: Export to Excel and Record receipt");
  await d.done();
});

await robot("Packages", "A Silver code on a 3-firm drive is refused before it is sent", async () => {
  const d = await new Drive().start();
  await d.setup(PASS, ["Mine / quarry", "Manufacturing unit"]);
  eq((await d.db())?.settings?.firms?.length, 3, "three firms set up");
  await d.click("Activate the full version"); await sleep(800);
  await d.ev(`const inp = document.querySelector("input[placeholder^='SOS']"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, "SOS-SABC-DEFG-HJKM-NPQR"); inp.dispatchEvent(new Event("input", { bubbles: true })); return 1`);
  const before = d.outside().length;
  await d.click("Activate"); await sleep(1500);
  check(/The Silver package allows 1 firm, not 3/.test(await d.text()), "says Silver allows 1 firm, not 3");
  eq(d.outside().length, before, "nothing sent to the licence server (the code is not used up)");
  await d.done();
});

await robot("Packages", "Over the package: view only until firms are chosen; a chosen firm works", async () => {
  const d = await new Drive().start();
  await d.setup(PASS, ["Mine / quarry", "Manufacturing unit"]);
  // Six firms: more than even Platinum allows, as after a renewal with a smaller package.
  await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); const f = db.settings.firms; const base = f[f.length - 1]; for (let i = 1; i <= 3; i++) f.push({ ...base, id: "extra" + i, name: "Depot " + i }); await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); await window.k360Desktop?.flush?.(); return 1`);
  await d.restart(); await d.login();
  const t = await d.waitText(/View only/);
  check(/allows 5 firms, not 6/.test(t), "banner: View only, allows 5 firms, not 6");
  await d.click("Masters"); await sleep(1000);
  check(!/Add customer/.test(await d.text()), "no Add customer while view only");
  const parties = (await d.db())?.parties?.length;
  await d.click("Settings"); await sleep(1200);
  check(/Keep these firms in use/.test(await d.text()), "Settings → Package lets the owner choose firms");
  await d.ev(`const rows = [...document.querySelectorAll("ul label")].filter((l) => l.querySelector("input[type=checkbox]")); for (const l of rows) { const c = l.querySelector("input"); if (!/Depot 3/.test(l.innerText) && !c.checked) c.click(); } return rows.length`);
  await d.click("Keep these firms in use"); await sleep(1000);
  const db = await d.db();
  eq(db?.settings?.activeFirms?.length, 5, "five firms kept in use");
  eq(db?.parties?.length, parties, "nothing else changed");
  await d.setLs("k360-firm-offline", db.settings.activeFirms[0]); await d.reload();
  await d.click("Masters"); await sleep(1000);
  check(/Add customer/.test(await d.text()), "inside a kept firm, editing works again");
  await d.setLs("k360-firm-offline", "extra3"); await d.reload();
  await d.click("Masters"); await sleep(1000);
  check(!/Add customer/.test(await d.text()), "inside the firm left out, still view only");
  await d.done();
});

// ════════════════ Storage: the records file on the drive ════════════════
const recFile = (d, x = "") => join(d.dir, "data", `karobar360-records.json${x}`);

await robot("Storage", "Records saved in a file on the drive; a drive from the old version moves over", async () => {
  const d = await new Drive().start();
  await d.setup();
  check(existsSync(recFile(d)), "records file in the data folder on the drive");
  eq(await d.ls("karobar360.offline.v1"), null, "nothing left in the small window storage");
  // An old drive: its records in the window storage, no records file yet.
  await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.parties = [{ id: "old1", kind: "customer", name: "", company: "Old Drive Customer", gstin: "", pan: "", phone: "", whatsapp: "", email: "", billing: "", city: "", state: "08", pincode: "", shipping: "", contact: "", creditDays: 0, creditLimit: 0, bank: "", notes: "", createdAt: "2026-11-01" }]; localStorage.setItem("karobar360.offline.v1", JSON.stringify(db)); await window.k360Desktop.flush(); return 1`);
  await d.stop();
  for (const x of ["", ".prev", ".new"]) rmSync(recFile(d, x), { force: true });
  await d.start(); await d.login();
  eq((await d.db())?.parties?.[0]?.company, "Old Drive Customer", "old drive opens with its records, now read from the file");
  check(existsSync(recFile(d)), "records copied into the file");
  check(!!(await d.ls("karobar360.offline.v1")), "old copy kept until the file is confirmed");
  await d.restart(); await d.login();
  eq(await d.ls("karobar360.offline.v1"), null, "next start: old copy freed");
  eq((await d.db())?.parties?.[0]?.company, "Old Drive Customer", "records still there");
  await d.done();
});

await robot("Storage", "25 MB of records with photos: saves, opens again, and still takes changes", async () => {
  const d = await new Drive().start();
  await d.setup();
  await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); const photo = "data:image/jpeg;base64," + "A".repeat(500000); db.lots = Array.from({ length: 50 }, (_, i) => ({ id: "big" + i, lotNo: "L-" + (1000 + i), blockId: "", shipmentId: "", variety: "Rajnagar White", stoneType: "marble", thicknessMm: 18, finish: "Polished", grade: "A", pieces: 10, sqft: 500, available: 500, cost: 50000, listRate: 140, site: "depot", location: "A-1", createdAt: "2026-11-20", photos: [photo] })); const ok = await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); return ok`);
  const mb = statSync(recFile(d)).size / 1048576;
  note(`records file: ${mb.toFixed(1)} MB`);
  check(mb > 20, "more than 20 MB saved (the old storage held about 10 MB)");
  await d.restart(); await d.login();
  eq((await d.db())?.lots?.length, 50, "all 50 lots back after a restart");
  await d.click("Settings"); await sleep(1200);
  await d.fill("City", "Makrana"); await d.click("Save settings"); await sleep(3000);
  check(!/Could not save to the pen drive|storage is full/i.test(await d.text()), "no save error with 25 MB of records");
  await d.restart(); await d.login();
  const db = await d.db();
  eq([db?.settings?.city, db?.lots?.length], ["Makrana", 50], "change saved through the app with 25 MB of records");
  await d.done();
});

await robot("Storage", "A save cut short (half-written file) opens from the last good copy", async () => {
  const d = await new Drive().start();
  await d.setup();
  for (const name of ["First Customer", "Second Customer"]) {
    await d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.parties.push({ id: ${JSON.stringify(name)}, kind: "customer", name: "", company: ${JSON.stringify(name)}, gstin: "", pan: "", phone: "", whatsapp: "", email: "", billing: "", city: "", state: "08", pincode: "", shipping: "", contact: "", creditDays: 0, creditLimit: 0, bank: "", notes: "", createdAt: "2026-11-01" }); await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); return 1`);
  }
  await d.stop();
  writeFileSync(recFile(d), '{"v":1,"settings":{"comp'); // the drive was pulled in the middle of a save
  await d.start();
  check(!/Set up Sankhya OS/.test(await d.text()), "does not fall back to a fresh setup");
  await d.login();
  const names = ((await d.db())?.parties ?? []).map((p) => p.company);
  check(names.includes("First Customer"), `opens from the copy before (customers: ${names.join(", ")})`);
  await d.done();
});

// ════════════════ Updates ════════════════
// Update files are made here like /admin makes them, from this EXE's own app server and the repository's
// desktop/core.js and preload.js, signed with a test key the drive is told to trust (K360_UPDATE_TEST_KEY).
const DESKTOP = join(dirname(fileURLToPath(import.meta.url)), "..", "desktop");
const testKeys = generateKeyPairSync("ed25519");
const TEST_PUB = Buffer.from(testKeys.publicKey.export({ format: "jwk" }).x, "base64url").toString("base64");
const otherKeys = generateKeyPairSync("ed25519");
// The version built into this EXE (the build stamps its own, e.g. 1.1.18): package.json inside resources/app.asar.
const bundledVersion = (() => {
  try {
    const b = readFileSync(join(SRC, "resources", "app.asar"));
    const base = 8 + b.readUInt32LE(4), n = b.readUInt32LE(12);
    const f = JSON.parse(b.subarray(16, 16 + n).toString()).files["package.json"];
    return JSON.parse(b.subarray(base + Number(f.offset), base + Number(f.offset) + f.size).toString()).version;
  } catch { return JSON.parse(readFileSync(join(DESKTOP, "package.json"), "utf8")).version; }
})();

// Windows' own tar writes zip files; Git's tar (first on PATH in Git Bash) cannot.
const WINTAR = existsSync(join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")) ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
function makeUpdate(version, { key = testKeys.privateKey, broken = false, damage = false } = {}) {
  const work = mkdtempSync(join(tmpdir(), "k360upd-"));
  const stage = join(work, "stage");
  mkdirSync(stage);
  for (const f of ["core.js", "preload.js"]) cpSync(join(DESKTOP, f), join(stage, f));
  writeFileSync(join(stage, "version.json"), JSON.stringify({ version }));
  cpSync(join(SRC, "resources", "server"), join(stage, "server"), { recursive: true });
  if (broken) writeFileSync(join(stage, "server", "server.js"), "process.exit(3)\n"); // a version whose server does not start
  const zip = join(work, "pkg.zip");
  execFileSync(WINTAR, ["-a", "-c", "-f", zip, "-C", stage, "."], { stdio: "ignore" });
  rmSync(stage, { recursive: true, force: true });
  let pkg = readFileSync(zip);
  const m = JSON.stringify({ product: "karobar360-pendrive", version, sha256: createHash("sha256").update(pkg).digest("hex"), size: pkg.length, notes: `Robot test ${version}`, publishedAt: new Date().toISOString() });
  const s = edSign(null, Buffer.from(m), key).toString("base64");
  if (damage) { pkg = Buffer.from(pkg); pkg[Math.floor(pkg.length / 2)] ^= 0xff; }
  const note = Buffer.from(JSON.stringify({ m, s }));
  const file = join(work, `karobar360-${version}.k360`);
  writeFileSync(file, Buffer.concat([pkg, note, Buffer.from(String(note.length).padStart(10, "0")), Buffer.from("K360UPD1")]));
  return { file, m, s, work };
}
const addCustomer = (d, name) => d.ev(`const R = window.k360Desktop.records; const db = JSON.parse(R.read()); db.parties.push({ id: ${JSON.stringify(name)}, kind: "customer", name: "", company: ${JSON.stringify(name)}, gstin: "", pan: "", phone: "", whatsapp: "", email: "", billing: "", city: "", state: "08", pincode: "", shipping: "", contact: "", creditDays: 0, creditLimit: 0, bank: "", notes: "", createdAt: "2026-11-01" }); await R.save(JSON.stringify(db)); await window.k360Desktop.flush(); return 1`);
const versionOf = (d) => d.ev(`return window.k360Desktop.version`);

await robot("Updates", "Update from a file: data backed up, new version installed, records and licence unchanged", async () => {
  const u = makeUpdate("9.9.1");
  const d = await new Drive(undefined, { LOCALAPPDATA: mkdtempSync(join(tmpdir(), "k360la-")), K360_UPDATE_TEST_KEY: TEST_PUB, K360_UPDATE_TEST_FILE: u.file }).start();
  await d.setup();
  await addCustomer(d, "Before Update Customer");
  const before = await d.db();
  const lic = await d.ls("k360-pd-first");
  eq(await versionOf(d), bundledVersion, `starts on the built-in version ${bundledVersion}`);
  await d.click("Settings"); await sleep(1200);
  check(/Updates/.test(await d.text()) && /Update from file/.test(await d.text()), "Settings → Updates with Update from file");
  await d.click("Update from file");
  const t = await d.waitText(/Version 9\.9\.1 is installed|not signed|damaged|could not|incomplete/i, 240000);
  check(/Version 9\.9\.1 is installed/.test(t), "update installed, asks to restart");
  check(existsSync(join(d.dir, "versions", "9.9.1", ".ok")), "new version unpacked next to the program (versions\\9.9.1)");
  const backups = existsSync(join(d.dir, "backups")) ? readdirSync(join(d.dir, "backups")) : [];
  check(backups.length === 1 && existsSync(join(d.dir, "backups", backups[0], "karobar360-records.json")), `data backed up on the drive before installing (${backups.join(", ") || "none"})`);
  await d.restart(); await d.login();
  eq(await versionOf(d), "9.9.1", "after a restart the drive runs version 9.9.1");
  const after = await d.db();
  eq(JSON.stringify(after?.parties), JSON.stringify(before?.parties), "records exactly as before the update");
  eq(await d.ls("k360-pd-first"), lic, "trial and licence unchanged");
  check(!existsSync(join(d.dir, "versions", "9.9.1", ".trying")), "new version confirmed (it opened)");
  await d.done(); rmSync(u.work, { recursive: true, force: true });
});

await robot("Updates", "An update not signed by Sankhya OS is refused", async () => {
  const u = makeUpdate("9.9.2", { key: otherKeys.privateKey });
  const d = await new Drive(undefined, { LOCALAPPDATA: mkdtempSync(join(tmpdir(), "k360la-")), K360_UPDATE_TEST_KEY: TEST_PUB, K360_UPDATE_TEST_FILE: u.file }).start();
  await d.setup();
  await d.click("Settings"); await sleep(1200);
  await d.click("Update from file");
  check(/not signed by Sankhya OS/.test(await d.waitText(/not signed|installed/i, 60000)), "says the update is not signed by Sankhya OS");
  check(!existsSync(join(d.dir, "versions", "9.9.2")), "nothing installed");
  await d.done(); rmSync(u.work, { recursive: true, force: true });
});

await robot("Updates", "A damaged update file is refused", async () => {
  const u = makeUpdate("9.9.3", { damage: true });
  const d = await new Drive(undefined, { LOCALAPPDATA: mkdtempSync(join(tmpdir(), "k360la-")), K360_UPDATE_TEST_KEY: TEST_PUB, K360_UPDATE_TEST_FILE: u.file }).start();
  await d.setup();
  await d.click("Settings"); await sleep(1200);
  await d.click("Update from file");
  check(/damaged or incomplete/.test(await d.waitText(/damaged|installed|not signed/i, 120000)), "says the file is damaged");
  check(!existsSync(join(d.dir, "versions", "9.9.3")), "nothing installed");
  await d.done(); rmSync(u.work, { recursive: true, force: true });
});

await robot("Updates", "A new version that does not open: the drive goes back to the one before by itself", async () => {
  const u = makeUpdate("9.9.4", { broken: true });
  const d = await new Drive(undefined, { LOCALAPPDATA: mkdtempSync(join(tmpdir(), "k360la-")), K360_UPDATE_TEST_KEY: TEST_PUB, K360_UPDATE_TEST_FILE: u.file }).start();
  await d.setup();
  await addCustomer(d, "Kept Customer");
  await d.click("Settings"); await sleep(1200);
  await d.click("Update from file");
  check(/Version 9\.9\.4 is installed/.test(await d.waitText(/installed|damaged|not signed/i, 240000)), "broken version installs (its fault shows only when it runs)");
  await d.stop();
  d.relaunches = true; // the app restarts itself once, without the broken version
  await d.start(); await d.login();
  eq(await versionOf(d), bundledVersion, `back on version ${bundledVersion}`);
  const bad = existsSync(join(d.dir, "versions", "bad.json")) ? JSON.parse(readFileSync(join(d.dir, "versions", "bad.json"), "utf8")) : [];
  check(bad.includes("9.9.4"), "9.9.4 marked as not opening, so it is not tried again");
  check(((await d.db())?.parties ?? []).some((p) => p.company === "Kept Customer"), "records kept");
  await d.done(); rmSync(u.work, { recursive: true, force: true });
});

await robot("Updates", "Online: the drive sees a new version on the website and updates with one click", async () => {
  const u = makeUpdate("9.9.5");
  const bytes = readFileSync(u.file);
  const site = createServer((req, res) => {
    if (req.url.startsWith("/api/updates/latest")) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ m: u.m, s: u.s, url: `http://127.0.0.1:${site.address().port}/file.k360`, version: "9.9.5" })); return; }
    if (req.url === "/file.k360") { res.setHeader("Content-Length", bytes.length); res.end(bytes); return; }
    res.statusCode = 404; res.end();
  });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  const d = await new Drive(undefined, { LOCALAPPDATA: mkdtempSync(join(tmpdir(), "k360la-")), K360_UPDATE_TEST_KEY: TEST_PUB, K360_API: `http://127.0.0.1:${site.address().port}` }).start();
  await d.setup();
  const dash = await d.waitText(/Version 9\.9\.5 is available/, 30000).catch(() => d.text());
  check(/Version 9\.9\.5 is available/.test(dash), "every page shows: Version 9.9.5 is available");
  await d.click("Update"); await sleep(1200);
  await d.click("Update to 9.9.5");
  check(/Version 9\.9\.5 is installed/.test(await d.waitText(/9\.9\.5 is installed|could not|damaged|not signed/i, 240000)), "downloaded and installed");
  await d.restart(); await d.login();
  eq(await versionOf(d), "9.9.5", "runs 9.9.5 after a restart");
  await d.done(); site.close(); rmSync(u.work, { recursive: true, force: true });
});

// ─── Clean up the trial markers the robots made, then report ───
for (const s of serials) for (const f of trialFiles(tmpdir(), s)) { try { rmSync(f, { force: true }); } catch {} }
for (const dir of trialFiles(tmpdir(), "x").map((f) => join(f, ".."))) { try { if (!readdirSync(dir).length) rmSync(dir, { recursive: true }); } catch {} }
const all = results.flatMap((r) => r.checks);
const failed = results.filter((r) => r.checks.some((c) => !c.ok));
const lines = [`# Sankhya OS pen drive EXE: robot test report`, ``, `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${SRC}`, ``, `**${results.length - failed.length} of ${results.length} robots passed · ${all.filter((c) => c.ok).length} of ${all.length} checks passed**`, ``];
for (const g of [...new Set(results.map((r) => r.group))]) {
  lines.push(`## ${g}`, "");
  for (const r of results.filter((x) => x.group === g)) {
    const bad = r.checks.filter((c) => !c.ok);
    lines.push(`- ${bad.length ? "❌" : "✅"} **${r.name}** (${r.checks.length} checks)`);
    for (const c of bad) lines.push(`  - FAILED: ${c.what}`);
    for (const n of r.notes) lines.push(`  - Note: ${n}`);
  }
  lines.push("");
}
mkdirSync(join(process.cwd(), "dist"), { recursive: true });
writeFileSync(join(process.cwd(), "dist", "robots-exe-report.md"), lines.join("\n"));
console.log(`\n${results.length - failed.length}/${results.length} robots passed, ${all.filter((c) => c.ok).length}/${all.length} checks. Report: dist/robots-exe-report.md`);
process.exit(failed.length ? 1 : 0);
