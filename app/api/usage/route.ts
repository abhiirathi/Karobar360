import { currentUser, json } from "@/lib/server/auth";
import { accountRow, saveWebUsage } from "@/lib/server/license";
import { USAGE_WEB_DAYS, cleanUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";

/**
 * Days, active minutes and minutes per screen of a signed-in company account (lib/usage-web.ts), shown in /admin.
 * Only dates, counts and screen names. The company comes from the session, never from the request.
 */
export async function POST(req: Request) {
  const text = await req.text().catch(() => "");
  if (!text || text.length > 40_000) return json({ ok: false }, 413);
  let b: { dev?: unknown; usage?: unknown } | null = null;
  try { b = JSON.parse(text); } catch {}
  const dev = typeof b?.dev === "string" && /^[a-z0-9]{8,24}$/.test(b.dev) ? b.dev : "";
  const usage = cleanUsage(b?.usage, USAGE_WEB_DAYS);
  if (!dev || !usage) return json({ ok: false }, 400);
  const u = await currentUser();
  if (!u) return json({ ok: false }, 401);
  try {
    await saveWebUsage(await accountRow(u.me), dev, usage);
    return json({ ok: true });
  } catch (e) {
    console.error("usage", e);
    return json({ ok: false }, 503);
  }
}
