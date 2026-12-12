// Pen drive updates. Each "Pen drive EXE" build on GitHub also makes the update package (SankhyaOS-update; Karobar360-update before 12 Dec 2026): the
// app's code and server, without the Windows runtime. Publishing one (from /admin) puts a signed update file in
// Vercel storage and notes it as the latest; pen drives ask /api/updates/latest, check Sankhya OS's signature and
// install it themselves (desktop/core.js). The same file can be given to a drive with no internet.
//
// The update file: [package zip][note JSON {m, s}][note length, 10 digits]["K360UPD1"]
//   m: the manifest as text {product, version, sha256 of the zip, size, notes, publishedAt, build}; s: its signature.
import { createHash, createPrivateKey, sign } from "node:crypto";
import { list, put } from "@vercel/blob";
import { unzipSync } from "fflate";
import { config } from "./config";

const REPO = "abhiirathi/Karobar360";
const WORKFLOW = "desktop.yml";
const PACKAGES = ["SankhyaOS-update", "Karobar360-update"];
const LATEST = "pendrive/latest.json";
const TAIL = "K360UPD1";

export type Published = { m: string; s: string; url: string; version: string; notes: string; publishedAt: string; size: number; build?: number };
export type UpdateBuild = { runId: number; version: string; builtAt: string; commit: string; title: string; runUrl: string; artifactId: number; sizeMB: number; expiresAt: string };

const storageOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;

async function gh(path: string, token: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "karobar360-admin", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

/** The update published to pen drives now, or null. Read from Vercel storage. */
export async function published(): Promise<Published | null> {
  if (!storageOn()) return null;
  const { blobs } = await list({ prefix: LATEST, limit: 1 });
  const b = blobs.find((x) => x.pathname === LATEST);
  if (!b) return null;
  const r = await fetch(`${b.url}?t=${Date.now()}`, { cache: "no-store" });
  return r.ok ? ((await r.json()) as Published) : null;
}

/** Recent "Pen drive EXE" builds of main that carry an update package (version = 1.1.<run number>, as the build sets it). */
export async function updateBuilds(): Promise<UpdateBuild[]> {
  const token = (await config()).githubToken;
  const r = await gh(`/actions/workflows/${WORKFLOW}/runs?branch=main&status=success&per_page=8`, token);
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const runs = ((await r.json()) as { workflow_runs?: { id: number; run_number: number; html_url: string; created_at: string; head_sha: string; display_title: string }[] }).workflow_runs ?? [];
  const out: UpdateBuild[] = [];
  for (const run of runs) {
    const a = await gh(`/actions/runs/${run.id}/artifacts`, token);
    if (!a.ok) continue;
    const art = ((await a.json()) as { artifacts?: { id: number; name: string; expired: boolean; size_in_bytes: number; expires_at: string }[] }).artifacts?.find((x) => PACKAGES.includes(x.name) && !x.expired);
    if (art) out.push({ runId: run.id, version: `1.1.${run.run_number}`, builtAt: run.created_at, commit: run.head_sha.slice(0, 7), title: run.display_title, runUrl: run.html_url, artifactId: art.id, sizeMB: Math.round(art.size_in_bytes / 1e6), expiresAt: art.expires_at });
  }
  return out;
}

/**
 * Publishes one build to the pen drives: fetches its update package from GitHub, signs it with Sankhya OS's key,
 * stores the update file in Vercel storage and notes it as the latest. Drives pick it up the next time they are online.
 */
export async function publish(runId: number, notes: string): Promise<Published> {
  if (!storageOn()) throw new Error("Vercel storage is not connected to the project yet (BLOB_READ_WRITE_TOKEN).");
  const c = await config();
  if (!c.githubToken) throw new Error("Add K360_GITHUB_TOKEN (GitHub token with Actions: read) on Vercel first: it fetches the build from GitHub.");
  if (!c.licenseKey) throw new Error("The signing key is not set on the server.");
  const build = (await updateBuilds()).find((b) => b.runId === runId);
  if (!build) throw new Error("That build has no update package, or it has expired.");

  // The artifact comes as a zip around our package zip.
  const r = await gh(`/actions/artifacts/${build.artifactId}/zip`, c.githubToken);
  if (!r.ok) throw new Error(`Could not fetch the build from GitHub (${r.status}).`);
  const outer = unzipSync(new Uint8Array(await r.arrayBuffer()));
  const name = Object.keys(outer).find((n) => n.endsWith(".zip"));
  if (!name) throw new Error("The build's update package is missing.");
  const pkg = outer[name];
  const inner = unzipSync(pkg, { filter: (f) => f.name === "version.json" || f.name === "./version.json" });
  const vj = Object.values(inner)[0];
  const version = vj ? (JSON.parse(new TextDecoder().decode(vj)) as { version?: string }).version : undefined;
  if (!version || !/^\d+(\.\d+){1,3}$/.test(version)) throw new Error("The update package has no version.");

  const prev = await published().catch(() => null);
  if (prev && !newer(version, prev.version) && prev.version !== version) throw new Error(`Version ${prev.version} is already published; ${version} is older.`);

  const sha256 = createHash("sha256").update(pkg).digest("hex");
  const publishedAt = new Date().toISOString();
  const m = JSON.stringify({ product: "karobar360-pendrive", version, sha256, size: pkg.length, notes: notes.slice(0, 500), publishedAt, build: runId });
  const key = createPrivateKey({ key: Buffer.from(c.licenseKey, "base64"), format: "der", type: "pkcs8" });
  const s = sign(null, Buffer.from(m), key).toString("base64");
  const note = Buffer.from(JSON.stringify({ m, s }));
  const file = Buffer.concat([Buffer.from(pkg), note, Buffer.from(String(note.length).padStart(10, "0")), Buffer.from(TAIL)]);

  const blob = await put(`pendrive/sankhyaos-${version}.k360`, file, { access: "public", addRandomSuffix: true, contentType: "application/octet-stream" });
  const out: Published = { m, s, url: blob.url, version, notes: notes.slice(0, 500), publishedAt, size: file.length, build: runId };
  await put(LATEST, JSON.stringify(out), { access: "public", addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: 60 });
  return out;
}

function newer(a: string, b: string) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
