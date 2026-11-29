import { currentUser, json } from "@/lib/server/auth";
import { CODE_ERRORS, infoOf, redeem, touch } from "@/lib/server/license";

export const dynamic = "force-dynamic";

/** The owner enters a one-time activation code; the subscription starts or extends by the code's days. */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return json({ error: "Sign in first." }, 401);
  if (!u.me.isOwner) return json({ error: "Only the owner of the account can enter an activation code." }, 403);
  const b = (await req.json().catch(() => ({}))) as { code?: string };
  if (!b.code?.trim()) return json({ error: "Enter the activation code." }, 400);
  try {
    const row = await touch({ kind: "web", org: u.me.orgId, company: u.me.orgName, email: u.me.login });
    const out = await redeem(row.id, b.code);
    if (out.error) return json({ error: CODE_ERRORS[out.error] ?? "Could not activate. Try again." }, 400);
    return json({ info: infoOf(out) });
  } catch (e) {
    console.error("activate", e);
    return json({ error: "Could not reach the licence server. Try again in a minute." }, 503);
  }
}
