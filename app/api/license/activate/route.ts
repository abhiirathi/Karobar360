import { currentUser, json } from "@/lib/server/auth";
import { DEMO_NO, isDemo } from "@/lib/demo";
import { config } from "@/lib/server/config";
import { comboOfNotes } from "@/lib/license";
import { CODE_ERRORS, TOO_MANY, accountRow, allowAttempt, clearAttempts, clientIp, infoOf, redeem, startAfterTrial } from "@/lib/server/license";

export const dynamic = "force-dynamic";

/** The owner enters a one-time activation code; the subscription starts or extends by the code's days. */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return json({ error: "Sign in first." }, 401);
  if (isDemo(u.me)) return json({ error: DEMO_NO }, 403);
  if (!u.me.isOwner) return json({ error: "Only the owner of the account can enter an activation code." }, 403);
  const b = (await req.json().catch(() => ({}))) as { code?: string };
  if (!b.code?.trim()) return json({ error: "Enter the activation code." }, 400);
  // About 5 tries per 15 minutes per account and per network address.
  const keys = [`act:org:${u.me.orgId}`, `act:ip:${clientIp(req)}`];
  if (!(await allowAttempt(keys))) return json({ error: TOO_MANY }, 429);
  try {
    const row = await accountRow(u.me);
    const out = await redeem(row.id, b.code);
    if (out.error) return json({ error: CODE_ERRORS[out.error] ?? "Could not activate. Try again." }, 400);
    await clearAttempts([keys[0]]);
    const fixed = await startAfterTrial(row, out);
    return json({ info: { ...infoOf(fixed), combo: comboOfNotes(fixed.notes) ?? (await config()).combo[fixed.id] ?? null }, now: Date.now() });
  } catch (e) {
    console.error("activate", e);
    return json({ error: "Could not reach the licence server. Try again in a minute." }, 503);
  }
}
