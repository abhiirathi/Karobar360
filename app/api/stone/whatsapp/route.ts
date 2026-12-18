import { currentUser, json } from "@/lib/server/auth";
import { DEMO_NO, isDemo } from "@/lib/demo";
import { rpc } from "@/lib/server/db";
import { CORS, allowAttempt, cors, type InstallRow } from "@/lib/server/license";
import { sendForOrg, sendInsights, waReady } from "@/lib/server/whatsapp";
import { cleanInsights, waNumber } from "@/lib/stone/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// "Send me one now" on the website/app, and the pen drive's own 8 pm summary (it works out the figures from the data
// on the drive; the server only passes the message to WhatsApp). Only ever to the number the owner saved.

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const REASON: Record<string, string> = {
  not_configured: "WhatsApp sending is not switched on for Sankhya OS yet. We are setting it up; the preview shows what you will get.",
  no_number: "Save your WhatsApp number first.",
  bad_number: "That WhatsApp number does not look right. Use your 10-digit mobile number.",
};

export async function GET() {
  return cors({ ready: waReady() });
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return cors({ error: "Send it again." }, 400);

  if (typeof b.serial === "string") {
    const serial = b.serial.trim().slice(0, 120);
    if (!/^[A-Za-z0-9:_\-.]{6,120}$/.test(serial) || serial.startsWith("WEB-")) return cors({ error: "This drive could not be identified." }, 400);
    if (!(await allowAttempt([`wa:${serial}`], 4, 86400))) return cors({ error: "Too many WhatsApp messages today. Try again tomorrow." }, 429);
    const parts = cleanInsights(b.parts);
    const to = waNumber(typeof b.to === "string" ? b.to : "");
    if (!parts || !to) return cors({ error: "Nothing to send." }, 400);
    const rows = await rpc<InstallRow[]>("k_admin_installs", {});
    if (!rows.some((r) => r.serial === serial && (r.kind === "pendrive" || r.kind === "desktop") && r.status === "active")) return cors({ error: "This drive is not registered yet. Connect it to the internet once and try again." }, 404);
    const r = await sendInsights(to, parts);
    return r.ok ? cors({ ok: true }) : cors({ error: REASON[r.reason ?? ""] ?? "The WhatsApp message could not be sent. Try again later." }, r.reason === "not_configured" ? 503 : 502);
  }

  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  if (isDemo(u.me)) return json({ error: DEMO_NO }, 403);
  if (!u.me.isOwner) return json({ error: "Only the owner can set WhatsApp updates." }, 403);
  if (!(await allowAttempt([`wa:${u.me.orgId}`], 6, 3600))) return json({ error: "Too many messages this hour. Try again later." }, 429);
  const r = await sendForOrg(u.me.orgId, u.me.orgName);
  return r.ok ? json({ ok: true }) : json({ error: REASON[r.reason ?? ""] ?? "The WhatsApp message could not be sent. Try again later." }, r.reason === "not_configured" ? 503 : 502);
}
