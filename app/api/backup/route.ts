import { timingSafeEqual } from "node:crypto";
import { rpc } from "@/lib/server/db";
import { savePoint } from "@/lib/server/backup";
import { ALL_SECTIONS } from "@/lib/stone/perm";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// The nightly copy kept outside the database (.github/workflows/backup.yml) and restoring from it
// (scripts/backup-restore.mjs). Opened only by the server secret, sent as the x-k360-secret header.
function allowed(req: Request) {
  const want = process.env.K360_SECRET ?? "";
  const got = req.headers.get("x-k360-secret") ?? "";
  return want.length > 10 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
const j = (v: unknown, status = 200) => Response.json(v, { status, headers: { "Cache-Control": "no-store" } });

/** ?orgs=1 → every company; ?org=<id>&section=<name> → one section of one company (kept small for the 4.5 MB limit). */
export async function GET(req: Request) {
  if (!allowed(req)) return j({ error: "forbidden" }, 403);
  const q = new URL(req.url).searchParams;
  if (q.get("orgs")) return j({ orgs: await rpc("k_backup_orgs", {}), sections: ALL_SECTIONS });
  const org = q.get("org"), section = q.get("section");
  if (!org || !section || !ALL_SECTIONS.includes(section as never)) return j({ error: "org and section needed" }, 400);
  const got = await rpc<Record<string, { data: unknown; version: number }>>("k_data_get", { p_org: org, p_sections: [section] });
  return j({ org, section, data: got?.[section]?.data ?? null, version: got?.[section]?.version ?? 0 });
}

/**
 * Restoring a company from the nightly copy, one section per call:
 * { org, start: true } saves a restore point of the data as it is now; then { org, section, data } for each section.
 * Also { org, point: true } keeps a manual restore point.
 */
export async function POST(req: Request) {
  if (!allowed(req)) return j({ error: "forbidden" }, 403);
  const b = (await req.json().catch(() => ({}))) as { org?: string; start?: boolean; point?: boolean; section?: string; data?: unknown };
  if (!b.org) return j({ error: "org needed" }, 400);
  if (b.start || b.point) return j({ ok: true, id: await savePoint(b.org, b.start ? "before-restore" : "manual", "nightly copy") });
  if (!b.section || !ALL_SECTIONS.includes(b.section as never)) return j({ error: "section needed" }, 400);
  const got = await rpc<Record<string, { version: number }>>("k_data_get", { p_org: b.org, p_sections: [b.section] });
  const r = await rpc<{ ok: boolean }>("k_data_put_many", { p_org: b.org, p_user: null, p_items: [{ section: b.section, data: b.data ?? null, base: got?.[b.section]?.version ?? null }] });
  return j({ ok: !!r?.ok });
}

