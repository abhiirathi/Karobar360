// Error log (db/2026-12-13-errors.sql): crashes in the website, company app and pen drives, and failed server
// requests. Grouped by what went wrong; the team gets an email the first time a problem appears (or comes back after
// being marked fixed). /admin → Errors lists them. Never throws: logging must not cause a second failure.
import { createHash } from "node:crypto";
import { rpc } from "./db";
import { notify } from "./notify";
import { SITE_URL } from "@/lib/site";

export type ErrorReport = { source: "web" | "server" | "pendrive"; message: string; stack?: string; url?: string; version?: string; org?: string; detail?: Record<string, unknown> };

// Line numbers and ids change between builds and records; strip them so one problem stays one row.
const norm = (s: string) => s.replace(/https?:\/\/[^\s)]+/g, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "#").replace(/\d+/g, "#").slice(0, 400);
const firstFrame = (stack?: string) => (stack ?? "").split("\n").find((l) => /at |@/.test(l))?.replace(/\?[^:)]*/g, "").replace(/:\d+:\d+/g, "") ?? "";
export const fingerprint = (r: Pick<ErrorReport, "source" | "message" | "stack">) => createHash("sha1").update(`${r.source}|${norm(r.message)}|${norm(firstFrame(r.stack))}`).digest("hex").slice(0, 24);

// Ignore noise that is not ours: browser extensions, cancelled requests, network drops on a phone.
const NOISE = [/ResizeObserver loop/i, /chrome-extension:|moz-extension:/i, /^Script error\.?$/i, /AbortError|The user aborted|signal is aborted/i, /Failed to fetch|NetworkError|Load failed|network error/i, /Non-Error promise rejection/i];
export const isNoise = (r: Pick<ErrorReport, "message" | "stack">) => NOISE.some((x) => x.test(r.message) || x.test(r.stack ?? ""));

export async function recordError(r: ErrorReport) {
  if (!r.message || isNoise(r)) return;
  const fp = fingerprint(r);
  try {
    const fresh = await rpc<boolean>("k_error_add", {
      p_fp: fp, p_source: r.source, p_message: r.message.slice(0, 1000), p_stack: r.stack?.slice(0, 6000) ?? null, p_url: r.url?.slice(0, 500) ?? null,
      p_version: r.version?.slice(0, 40) ?? null, p_org: r.org?.slice(0, 200) ?? null, p_detail: r.detail ?? null,
    });
    if (fresh) {
      await notify({
        subject: `Sankhya OS error (${r.source}): ${r.message.slice(0, 80)}`,
        fields: { What: r.message.slice(0, 500), Where: r.url ?? "", Edition: r.source, Company: r.org ?? "", Version: r.version ?? "", "First lines": (r.stack ?? "").split("\n").slice(0, 6).join("\n"), "See all": `${SITE_URL}/admin` },
        origin: SITE_URL,
      }).catch(() => false);
    }
  } catch (e) {
    console.error("error log", e instanceof Error ? e.message : e, "·", r.message);
  }
}
