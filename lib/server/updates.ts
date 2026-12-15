// Pen drive updates. Each "Pen drive EXE" build on GitHub also makes the update package (SankhyaOS-update; Karobar360-update before 12 Dec 2026): the
// app's code and server, without the Windows runtime. Publishing one (from /admin) signs it and puts the update file on a
// GitHub Release of the repository (tag pendrive-v<version>), next to published.json, the note drives read. Pen drives ask
// /api/updates/latest, check Sankhya OS's signature and install it themselves (desktop/core.js). The same file can be
// given to a drive with no internet.
// Until 13 Dec 2026 update files were kept in Vercel Blob storage; that is still read, so nothing published there is lost,
// but new versions go to GitHub only (no monthly storage or transfer limit for release files).
//
// The update file: [package zip][note JSON {m, s}][note length, 10 digits]["K360UPD1"]
//   m: the manifest as text {product, version, sha256 of the zip, size, notes, publishedAt, build}; s: its signature.
import { createHash, createPrivateKey, sign } from "node:crypto";
import { list } from "@vercel/blob";
import { unzipSync } from "fflate";
import { config } from "./config";

const REPO = "abhiirathi/Karobar360";
const WORKFLOW = "desktop.yml";
const PACKAGES = ["SankhyaOS-update", "Karobar360-update"];
const LATEST = "pendrive/latest.json"; // the old Vercel Blob note
const TAG = "pendrive-v";
const NOTE = "published.json";
const TAIL = "K360UPD1";

export type Published = { m: string; s: string; url: string; version: string; notes: string; publishedAt: string; size: number; build?: number };
export type UpdateBuild = { runId: number; version: string; builtAt: string; commit: string; sha: string; title: string; runUrl: string; artifactId: number; sizeMB: number; expiresAt: string };

async function gh(path: string, token: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "karobar360-admin", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
}

type Release = { id: number; tag_name: string; draft: boolean; assets: { id: number; name: string; browser_download_url: string }[] };

/** The newest update published on GitHub Releases, or null when there is none. Throws when GitHub can't be reached. */
async function fromReleases(token: string): Promise<Published | null> {
  const r = await gh(`/releases?per_page=50`, token);
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const rels = ((await r.json()) as Release[]).filter((x) => !x.draft && x.tag_name.startsWith(TAG) && x.assets.some((a) => a.name === NOTE));
  rels.sort((a, b) => (newer(a.tag_name.slice(TAG.length), b.tag_name.slice(TAG.length)) ? -1 : 1));
  for (const rel of rels) {
    const n = rel.assets.find((a) => a.name === NOTE)!;
    const j = await fetch(`${n.browser_download_url}?t=${Date.now()}`, { cache: "no-store" });
    if (j.ok) return (await j.json()) as Published;
  }
  return null;
}

/** The update noted in the old Vercel Blob storage, or null. */
async function fromBlob(): Promise<Published | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  const { blobs } = await list({ prefix: LATEST, limit: 1 });
  const b = blobs.find((x) => x.pathname === LATEST);
  if (!b) return null;
  const r = await fetch(`${b.url}?t=${Date.now()}`, { cache: "no-store" });
  return r.ok ? ((await r.json()) as Published) : null;
}

let memo: { at: number; p: Published | null } | null = null;

/** The update published to pen drives now (the newer of GitHub Releases and the old storage), or null. */
export async function published(): Promise<Published | null> {
  if (memo && Date.now() - memo.at < 60_000) return memo.p;
  const token = (await config()).githubToken;
  let ok = true;
  const [g, b] = await Promise.all([fromReleases(token).catch(() => { ok = false; return null; }), fromBlob().catch(() => null)]);
  const p = g && b ? (newer(b.version, g.version) ? b : g) : (g ?? b);
  if (ok) memo = { at: Date.now(), p };
  return p;
}

/** Recent "Pen drive EXE" builds of main that carry an update package (version = 1.1.<run number>, as the build sets it). */
export async function updateBuilds(): Promise<UpdateBuild[]> {
  const token = (await config()).githubToken;
  // GitHub's status=success filter can leave out new runs for hours, so ask for main's latest runs and keep the successful ones.
  const r = await gh(`/actions/workflows/${WORKFLOW}/runs?branch=main&per_page=15`, token);
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const runs = (((await r.json()) as { workflow_runs?: { id: number; run_number: number; html_url: string; created_at: string; head_sha: string; display_title: string; conclusion: string | null }[] }).workflow_runs ?? []).filter((x) => x.conclusion === "success").slice(0, 10);
  const out: UpdateBuild[] = [];
  for (const run of runs) {
    const a = await gh(`/actions/runs/${run.id}/artifacts`, token);
    if (!a.ok) continue;
    const art = ((await a.json()) as { artifacts?: { id: number; name: string; expired: boolean; size_in_bytes: number; expires_at: string }[] }).artifacts?.find((x) => PACKAGES.includes(x.name) && !x.expired);
    if (art) out.push({ runId: run.id, version: `1.1.${run.run_number}`, builtAt: run.created_at, commit: run.head_sha.slice(0, 7), sha: run.head_sha, title: run.display_title, runUrl: run.html_url, artifactId: art.id, sizeMB: Math.round(art.size_in_bytes / 1e6), expiresAt: art.expires_at });
  }
  return out;
}

/**
 * Publishes one build to the pen drives: fetches its update package from GitHub, signs it with Sankhya OS's key and
 * puts the update file and its note on a GitHub Release. Drives pick it up the next time they are online.
 */
export async function publish(runId: number, notes: string): Promise<Published> {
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

  const rel = await release(version, build.sha, notes, c.githubToken);
  const asset = await upload(rel, `sankhyaos-${version}.k360`, file, "application/octet-stream", c.githubToken);
  const out: Published = { m, s, url: asset.browser_download_url, version, notes: notes.slice(0, 500), publishedAt, size: file.length, build: runId };
  await upload(rel, NOTE, Buffer.from(JSON.stringify(out)), "application/json", c.githubToken);
  memo = null;
  return out;
}

const cannotWrite = (status: number) =>
  status === 401 || status === 403 || status === 404
    ? "The GitHub token can't create releases. On GitHub, give K360_GITHUB_TOKEN \"Contents: Read and write\" (keep \"Actions: Read\"), then publish again."
    : `GitHub answered ${status} while saving the update.`;

/** The release for this version (made on the build's commit if new), emptied of any earlier upload. */
async function release(version: string, sha: string, notes: string, token: string): Promise<Release> {
  const tag = `${TAG}${version}`;
  const got = await gh(`/releases/tags/${tag}`, token);
  if (got.ok) {
    const rel = (await got.json()) as Release;
    for (const a of rel.assets) {
      const d = await gh(`/releases/assets/${a.id}`, token, { method: "DELETE" });
      if (!d.ok && d.status !== 404) throw new Error(cannotWrite(d.status));
    }
    return { ...rel, assets: [] };
  }
  const r = await gh(`/releases`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tag_name: tag, target_commitish: sha, name: `Pen drive update ${version}`, body: notes.slice(0, 500) || `Sankhya OS pen drive update ${version}.`, make_latest: "false" }),
  });
  if (!r.ok) throw new Error(cannotWrite(r.status));
  return (await r.json()) as Release;
}

async function upload(rel: Release, name: string, data: Buffer, type: string, token: string) {
  const r = await fetch(`https://uploads.github.com/repos/${REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
    method: "POST",
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "karobar360-admin", Authorization: `Bearer ${token}`, "Content-Type": type },
    body: new Uint8Array(data),
  });
  if (!r.ok) throw new Error(cannotWrite(r.status));
  return (await r.json()) as { id: number; browser_download_url: string };
}

function newer(a: string, b: string) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
