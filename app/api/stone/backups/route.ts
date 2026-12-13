import { currentUser, json } from "@/lib/server/auth";
import { listPoints, restorePoint, savePoint } from "@/lib/server/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Restore points of the signed-in owner's company (Settings → Your data). Owners only. */
export async function GET() {
  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  if (!u.me.isOwner) return json({ error: "Only the owner can see restore points." }, 403);
  try {
    return json({ points: await listPoints(u.me.orgId) });
  } catch {
    return json({ error: "setup", points: [] }, 501);
  }
}

/** { action: "save" } keeps a restore point now; { action: "restore", id } puts one back. */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  if (!u.me.isOwner) return json({ error: "Only the owner can do this." }, 403);
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string };
  try {
    if (b.action === "save") return json({ ok: true, id: await savePoint(u.me.orgId, "manual", u.me.name || u.me.login) });
    if (b.action === "restore" && typeof b.id === "string") return json({ ok: true, ...(await restorePoint(u.me.orgId, b.id, u.me.name || u.me.login, u.me.id)) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Could not do that. Try again." }, 500);
  }
  return json({ error: "unknown" }, 400);
}
