import { currentUser, json } from "@/lib/server/auth";
import { DEMO_NO, isDemo } from "@/lib/demo";
import { rpc } from "@/lib/server/db";
import { CORS, allowAttempt, cors, type InstallRow } from "@/lib/server/license";
import { sendFor } from "@/lib/server/reminders";
import { sendUpdate } from "@/lib/server/mail";
import { cleanParts, renderDigest, type ReminderKey } from "@/lib/stone/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// "Send me one now", and the pen drive's own scheduled updates. Updates only ever go to the owner's own address:
// the signed-in owner's email on the website, or the email registered for the drive in /admin.

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const keysOf = (v: unknown): ReminderKey[] => (Array.isArray(v) ? v.filter((k): k is ReminderKey => k === "dues" || k === "sales") : []);

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return cors({ error: "Send it again." }, 400);

  // Pen drive: it works out the update from the data on the drive; the server only writes and sends the email.
  if (typeof b.serial === "string") {
    const serial = b.serial.trim().slice(0, 120);
    if (!/^[A-Za-z0-9:_\-.]{6,120}$/.test(serial) || serial.startsWith("WEB-")) return cors({ error: "This drive could not be identified." }, 400);
    if (!(await allowAttempt([`remind:${serial}`], 6, 86400))) return cors({ error: "Too many emails today. Try again tomorrow." }, 429);
    const parts = cleanParts(b.parts);
    if (!parts) return cors({ error: "Nothing to send." }, 400);
    const rows = await rpc<InstallRow[]>("k_admin_installs", {});
    const row = rows.find((r) => r.serial === serial && (r.kind === "pendrive" || r.kind === "desktop") && r.status === "active");
    if (!row) return cors({ error: "This drive is not registered yet. Connect it to the internet once and try again." }, 404);
    if (!row.email?.includes("@")) return cors({ error: "No email is registered for this pen drive. Contact us to add one." }, 400);
    const r = await sendUpdate(row.email, renderDigest(parts));
    return r.ok ? cors({ ok: true, to: row.email }) : cors({ error: "The email could not be sent. Try again later." }, 502);
  }

  // Website and app: the owner asks for one now.
  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  if (isDemo(u.me)) return json({ error: DEMO_NO }, 403);
  if (!u.me.isOwner) return json({ error: "Only the owner can send email updates." }, 403);
  if (!(await allowAttempt([`remind:${u.me.orgId}`], 10, 3600))) return json({ error: "Too many emails this hour. Try again later." }, 429);
  const keys = keysOf(b.keys);
  const r = await sendFor(u.me.orgId, keys.length ? keys : ["dues", "sales"], u.me.login, u.me.orgName);
  if (r.ok) return json({ ok: true, to: r.to });
  return json({ error: r.reason === "not_configured" ? "Email is not set up on the server yet." : r.reason === "no_email" ? "No owner email found." : "The email could not be sent. Try again later." }, 502);
}
