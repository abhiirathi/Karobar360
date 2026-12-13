import { rpc } from "@/lib/server/db";
import { currentUser, json } from "@/lib/server/auth";
import { notify } from "@/lib/server/notify";
import { after } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// What customers can ask for. The label goes in the email subject.
const KINDS: Record<string, string> = {
  contact: "Contact form",
  quote: "Quote and free demo",
  demo: "Demo request",
  website: "Website request",
  gbp: "Google Business Profile",
  photos: "Slab photo shoot and catalogue",
  whatsapp: "WhatsApp Business setup",
  setup: "Data entry and setup",
  training: "Staff training",
  custom: "Custom feature",
};

const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);

// The pen drive edition sends its requests from the drive (its own origin), so this answers across origins too.
// Only plain JSON in and out; no cookies are read for those calls.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  const res = await handle(req);
  for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}

async function handle(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return json({ error: "Send the form again." }, 400);
  if (b.website_url) return json({ ok: true }); // honeypot: bots fill hidden fields
  if (typeof b.t === "number" && b.t < 2500) return json({ ok: true }); // filled faster than a person can type: a bot
  const kind = KINDS[b.kind] ? String(b.kind) : "contact";
  const name = clean(b.name, 120), phone = clean(b.phone, 40), email = clean(b.email, 160), company = clean(b.company, 160), message = clean(b.message, 4000);
  if (!name) return json({ error: "Please enter your name." }, 400);
  if (!phone && !email) return json({ error: "Please enter a mobile number or email so we can reply." }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email does not look right." }, 400);
  const details: Record<string, string> = {};
  if (b.details && typeof b.details === "object") for (const [k, v] of Object.entries(b.details).slice(0, 20)) details[clean(k, 40)] = clean(v, 500);

  const u = await currentUser().catch(() => null);
  const saved = await rpc<{ ok: boolean; id?: string; error?: string }>("k_request_add", {
    p_kind: kind, p_org: u?.me.orgId ?? null, p_user: u?.me.id ?? null, p_name: name, p_company: company, p_phone: phone, p_email: email, p_message: message, p_details: details,
  }).catch((e) => { console.error("request save", e); return null; });
  const origin = new URL(req.url).origin;
  const mail = () => notify({
    subject: `Sankhya OS: ${KINDS[kind]} from ${company || name}`,
    replyTo: email || undefined,
    origin,
    fields: { Request: KINDS[kind], Name: name, Company: company, Mobile: phone, Email: email, ...Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v])), Message: message, Account: u ? `${u.me.orgName} (signed in as ${u.me.name})` : "Not signed in" },
  }).catch((e) => { console.error("request notify", e); return false; });
  // Saved: answer the customer straight away and email the team after the reply has gone.
  if (saved?.ok) {
    after(async () => { const sent = await mail(); if (sent && saved.id) await rpc("k_request_mark", { p_id: saved.id }).catch(() => {}); else if (!sent) console.error("request notify failed", saved.id); });
    return json({ ok: true });
  }
  // Not saved: the email is the only copy, so wait for it.
  const sent = await mail();
  if (!sent) return json({ error: "We could not send that just now. Please try again in a minute, or WhatsApp us." }, 503);
  return json({ ok: true, emailed: true });
}
