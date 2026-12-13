#!/usr/bin/env node
// Puts one company back from a nightly backup (see docs/BACKUPS.md).
// Usage: K360_SECRET=… node scripts/backup-restore.mjs <folder of the unpacked backup> <company id> [--yes]
// Without --yes it only shows what it would restore. A restore point of the company as it is now is saved first.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [dir, org] = process.argv.slice(2);
const yes = process.argv.includes("--yes");
const SITE = process.env.SITE || "https://www.sankhyaos.co.in";
const SECRET = process.env.K360_SECRET;
if (!dir || !org) { console.error("Usage: K360_SECRET=… node scripts/backup-restore.mjs <backup folder> <company id> [--yes]"); process.exit(1); }
const folder = join(dir, org);
if (!existsSync(folder)) { console.error(`No folder ${folder}. Company ids are listed in ${join(dir, "orgs.json")}.`); process.exit(1); }
const orgs = JSON.parse(readFileSync(join(dir, "orgs.json"), "utf8")).orgs ?? [];
const name = orgs.find((o) => o.id === org)?.name ?? org;
const files = readdirSync(folder).filter((f) => f.endsWith(".json"));
const sections = files.map((f) => ({ section: f.replace(/\.json$/, ""), data: JSON.parse(readFileSync(join(folder, f), "utf8")).data }));
console.log(`${name}: ${sections.map((s) => `${s.section} (${Array.isArray(s.data) ? s.data.length : s.data ? "set" : "empty"})`).join(", ")}`);
if (!yes) { console.log("\nNothing changed. Add --yes to restore."); process.exit(0); }
if (!SECRET) { console.error("Set K360_SECRET (the same value as on Vercel)."); process.exit(1); }
const post = async (body) => {
  const r = await fetch(`${SITE}/api/backup`, { method: "POST", headers: { "Content-Type": "application/json", "x-k360-secret": SECRET }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(`${r.status} ${JSON.stringify(j)}`);
};
await post({ org, start: true });
console.log("Saved a restore point of the data as it is now.");
for (const s of sections) { await post({ org, section: s.section, data: s.data }); console.log(`restored ${s.section}`); }
console.log(`\nDone. ${name} is back to the backup. Undo from /admin → Backups (the "Before a restore" point).`);
