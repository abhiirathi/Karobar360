// The pen drive EXE for /admin: the latest successful "Pen drive EXE" build of main on GitHub Actions.
// Nothing is stored here: the file stays with GitHub (kept 90 days after each build (desktop.yml retention-days)), and a download goes
// straight from GitHub's storage to the admin's browser.
// Listing builds works without a token (the repository is public); downloading needs a GitHub token with
// read access to Actions (K360_GITHUB_TOKEN, or github_token in k_config).
import { config } from "./config";

const REPO = "abhiirathi/Karobar360";
const WORKFLOW = "desktop.yml";
// Builds before 12 Dec 2026 were named Karobar360-pen-drive.
const ARTIFACTS = ["SankhyaOS-pen-drive", "Karobar360-pen-drive"];

export type ExeBuild = {
  artifactId: number; runId: number; version: string; runUrl: string; builtAt: string; commit: string; title: string;
  sizeMB: number; expiresAt: string; canDownload: boolean;
};

async function gh(path: string, token: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "karobar360-admin", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

/** The newest pen drive EXE that can still be downloaded, or null. */
export async function latestExe(): Promise<ExeBuild | null> {
  const token = (await config()).githubToken;
  const r = await gh(`/actions/workflows/${WORKFLOW}/runs?branch=main&status=success&per_page=30`, token);
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const runs = ((await r.json()) as { workflow_runs?: { id: number; run_number: number; html_url: string; created_at: string; head_sha: string; display_title: string }[] }).workflow_runs ?? [];
  for (const run of runs) {
    const a = await gh(`/actions/runs/${run.id}/artifacts`, token);
    if (!a.ok) continue;
    const art = ((await a.json()) as { artifacts?: { id: number; name: string; expired: boolean; size_in_bytes: number; expires_at: string }[] }).artifacts?.find((x) => ARTIFACTS.includes(x.name) && !x.expired);
    if (art) {
      return {
        artifactId: art.id, runId: run.id, version: `1.1.${run.run_number}`, runUrl: run.html_url, builtAt: run.created_at, commit: run.head_sha.slice(0, 7), title: run.display_title,
        sizeMB: Math.round(art.size_in_bytes / 1e6), expiresAt: art.expires_at, canDownload: !!token,
      };
    }
  }
  return null;
}

/** A short-lived link to the file in GitHub's storage, for one download. */
export async function exeDownloadUrl(artifactId: number): Promise<string | null> {
  const token = (await config()).githubToken;
  if (!token) return null;
  const r = await gh(`/actions/artifacts/${artifactId}/zip`, token, { redirect: "manual" });
  return r.status === 302 ? r.headers.get("location") : null;
}
