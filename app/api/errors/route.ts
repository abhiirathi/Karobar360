import { CORS, allowAttempt, clientIp, cors } from "@/lib/server/license";
import { recordError, type ErrorReport } from "@/lib/server/errors";
import { currentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Crash reports from the website, the company app and pen drives (components/ErrorReporter.tsx).
 * Only what went wrong and where: never business records. Up to 10 per call, 40 per 10 minutes per address.
 */
export async function POST(req: Request) {
  const text = await req.text().catch(() => "");
  if (!text || text.length > 60_000) return cors({ ok: false }, 413);
  if (!(await allowAttempt([`err:${clientIp(req)}`], 40, 600))) return cors({ ok: false }, 429);
  let list: Partial<ErrorReport>[] = [];
  try { const j = JSON.parse(text); list = Array.isArray(j) ? j : [j]; } catch { return cors({ ok: false }, 400); }
  const me = await currentUser().catch(() => null);
  for (const r of list.slice(0, 10)) {
    if (typeof r.message !== "string") continue;
    await recordError({
      source: r.source === "pendrive" ? "pendrive" : "web",
      message: r.message, stack: typeof r.stack === "string" ? r.stack : undefined, url: typeof r.url === "string" ? r.url : undefined,
      version: typeof r.version === "string" ? r.version : undefined,
      org: me?.me.orgName ?? (typeof r.org === "string" ? r.org : undefined),
      detail: r.detail && typeof r.detail === "object" ? Object.fromEntries(Object.entries(r.detail).slice(0, 12).map(([k, v]) => [k.slice(0, 40), String(v).slice(0, 300)])) : undefined,
    });
  }
  return cors({ ok: true });
}
