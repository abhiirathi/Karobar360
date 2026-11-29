import { currentUser, json } from "@/lib/server/auth";
import { config } from "@/lib/server/config";
import { infoOf, touch } from "@/lib/server/license";

export const dynamic = "force-dynamic";

// Licence of the signed-in company account (web and installed app). The trial starts the first time the account
// opens Karobar360 after licensing went live, so companies already using it get their full 14 days.
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return json({ error: "signed_out" }, 401);
  const b = (await req.json().catch(() => ({}))) as { app?: boolean; ref?: string; version?: string };
  try {
    const row = await touch({ kind: b.app ? "app" : "web", org: u.me.orgId, company: u.me.orgName, email: u.me.isOwner ? u.me.login : "", ref: b.ref, version: b.version });
    if (row.error) return json({ error: row.error }, 503);
    const c = await config();
    return json({ info: infoOf(row), owner: u.me.isOwner, referredBy: row.referrer?.company ?? null, referrals: row.referrals ?? 0, rules: { refereePct: c.refRefereePct, referrerPct: c.refReferrerPct, cashback: c.refCashback, cashbackAfter: c.refCashbackAfter } });
  } catch (e) {
    console.error("license", e);
    // The licence server being down never locks anyone out.
    return json({ error: "unavailable" }, 503);
  }
}
