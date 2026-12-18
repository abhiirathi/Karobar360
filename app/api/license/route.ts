import { currentUser, json } from "@/lib/server/auth";
import { config } from "@/lib/server/config";
import { forDemo, infoOf, touchSafe } from "@/lib/server/license";
import { isDemo } from "@/lib/demo";
import { comboOfNotes, stateOf, usable } from "@/lib/license";

export const dynamic = "force-dynamic";

// Licence of the signed-in company account (web and installed app). The trial starts the first time the account
// opens Sankhya OS after licensing went live, so companies already using it get their full 14 days.
// The server decides: `locked` and `now` come from the server's clock, and /api/stone/data refuses
// reads and saves once the trial or the year has ended, whatever the browser shows.
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return json({ error: "signed_out" }, 401);
  const b = (await req.json().catch(() => ({}))) as { app?: boolean; ref?: string; version?: string };
  try {
    const row = await touchSafe({ kind: b.app ? "app" : "web", org: u.me.orgId, company: u.me.orgName, email: u.me.isOwner ? u.me.login : "", ref: isDemo(u.me) ? "" : b.ref, version: b.version });
    if (row.error) return json({ error: row.error }, 503);
    const c = await config();
    const info = forDemo(u.me, { ...infoOf(row), combo: comboOfNotes(row.notes) ?? c.combo[row.id] ?? null });
    const now = Date.now();
    return json({ info, now, locked: !usable(stateOf(info, now)), owner: u.me.isOwner, referredBy: row.referrer?.company ?? null, referrals: row.referrals ?? 0, rules: { refereePct: c.refRefereePct, referrerPct: c.refReferrerPct, cashback: c.refCashback, cashbackAfter: c.refCashbackAfter } });
  } catch (e) {
    console.error("license", e);
    // The browser keeps the licence that came with the data; it never opens up because this call failed.
    return json({ error: "unavailable" }, 503);
  }
}
