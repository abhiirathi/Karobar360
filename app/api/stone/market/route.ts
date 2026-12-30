import { marketClosed } from "@/lib/server/marketgate";
import { rpc } from "@/lib/server/db";
import { currentUser, json } from "@/lib/server/auth";
import { isDemo } from "@/lib/demo";
import { level, permsOf } from "@/lib/stone/perm";
import { claimSlug, ensureSlug, freshStock, isHidden, leadsOf, patchLead, publishPage, removeLead, slugsOf } from "@/lib/server/market";
import { sendLeadAlert, waReady } from "@/lib/server/whatsapp";
import { alertNumbers, leadAlert } from "@/lib/market/alert";
import { allowAttempt } from "@/lib/server/license";
import { slugProblem } from "@/lib/market/project";
import type { LeadStatus } from "@/lib/market/types";

export const dynamic = "force-dynamic";

const STATUS: LeadStatus[] = ["new", "talking", "quoted", "won", "lost"];
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

/** The company's marketplace: its address, whether we took it down, its enquiries and visits. */
export async function GET() {
  const closed = await marketClosed();
  if (closed) return closed;
  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  const p = permsOf(u.me);
  const sees = level(p, "sales") !== "none";
  try {
    const [slugs, hidden, x] = await Promise.all([slugsOf(u.me.orgId), isHidden(u.me.orgId), sees ? leadsOf(u.me.orgId) : { leads: [], stats: {} }]);
    return json({ slugs, hidden, demo: isDemo(u.me), wa: waReady(), ...x });
  } catch (e) {
    console.error("market get", e);
    return json({ error: "Could not load the marketplace. Try again in a minute." }, 503);
  }
}

export async function POST(req: Request) {
  const closed = await marketClosed();
  if (closed) return closed;
  const u = await currentUser();
  if (!u) return json({ error: "Sign in again." }, 401);
  const b = await req.json().catch(() => null);
  if (!b) return json({ error: "Try again." }, 400);
  const p = permsOf(u.me), org = u.me.orgId;
  try {
    // Its public address. The page itself opens only when the company also switches it on in its settings.
    if (b.action === "claim") {
      if (level(p, "settings") !== "edit") return json({ error: "Only people who can change company settings can do this." }, 403);
      if (isDemo(u.me)) return json({ error: "The demo account already shows as the sample company. Open your own page from your company account." }, 403);
      const slug = String(b.slug ?? "").trim().toLowerCase();
      if (slugProblem(slug)) return json({ error: slugProblem(slug) }, 400);
      if (!(await claimSlug(org, slug, String(b.firm ?? "").slice(0, 60)))) return json({ error: "Another company has this address. Try adding your city.", taken: true }, 409);
      freshStock(org);
      return json({ ok: true, slug });
    }
    // The address of a firm's page, made from its name when it has none yet (Settings → Marketplace).
    if (b.action === "address") {
      if (level(p, "settings") !== "edit") return json({ error: "Only people who can change company settings can do this." }, 403);
      if (isDemo(u.me)) return json({ error: "The demo account already shows as the sample company. Open your own page from your company account." }, 403);
      const firm = String(b.firm ?? "").slice(0, 60);
      if (firm && p.firms?.length && !p.firms.includes(firm)) return json({ error: "This is another firm of your group." }, 403);
      return json({ ok: true, slug: (await ensureSlug(org, firm)).slug });
    }
    // On the marketplace for buyers, or off it, from the bar on the page itself.
    if (b.action === "publish") {
      if (level(p, "settings") !== "edit") return json({ error: "Only people who can change company settings can do this." }, 403);
      if (isDemo(u.me)) return json({ error: "The demo account already shows as the sample company." }, 403);
      await publishPage(org, String(b.firm ?? "").slice(0, 60), b.on === true);
      return json({ ok: true });
    }
    // "Send me a test": an example enquiry to the numbers typed for alerts.
    if (b.action === "alert-test") {
      if (level(p, "settings") !== "edit") return json({ error: "Only people who can change company settings can do this." }, 403);
      if (isDemo(u.me)) return json({ error: "Switched off in the demo account. It works in your own company account." }, 403);
      if (!waReady()) return json({ error: "WhatsApp sending is not switched on for SankhyaOS yet. Enquiries reach you by email and on this screen until then." }, 503);
      const to = alertNumbers({ alertTo: String(b.to ?? "").slice(0, 120) });
      if (!to.length) return json({ error: "Enter a 10-digit WhatsApp number first." }, 400);
      if (!(await allowAttempt([`mkt:${org}`], 6, 3600))) return json({ error: "Too many tests this hour. Try again later." }, 429);
      const r = await Promise.all(to.map((n) => sendLeadAlert(n, leadAlert(u.me.orgName, { name: "Test buyer", phone: "90000 00000", city: "Jaipur", role: "Architect", kind: "stone", want: "price", items: [], message: "This is a test from SankhyaOS." }))));
      return r.some((x) => x.ok) ? json({ ok: true }) : json({ error: "WhatsApp did not take the message. Check the number and try again." }, 502);
    }
    // A photo for the page. Stored like the photos of blocks and slabs; the settings keep only its id.
    if (b.action === "photo") {
      if (level(p, "settings") !== "edit") return json({ error: "Only people who can change company settings can do this." }, 403);
      const m = DATA_URL.exec(String(b.data ?? ""));
      if (!m || m[2].length > 4_500_000) return json({ error: "Use a JPG, PNG or WebP photo under 3 MB." }, 413);
      const id = await rpc<string>("k_file_put", { p_org: org, p_mime: m[1], p_data: m[2] });
      return json({ ok: true, ref: `file:${id}` });
    }
    if (b.action === "lead" || b.action === "lead-delete") {
      if (level(p, "sales") !== "edit") return json({ error: "Only people who can change sales can do this." }, 403);
      const id = String(b.id ?? "");
      if (b.action === "lead-delete") { await removeLead(org, id); return json({ ok: true }); }
      const patch = { ...(STATUS.includes(b.status) ? { status: b.status as LeadStatus } : {}), ...(typeof b.note === "string" ? { note: b.note.slice(0, 1000) } : {}), ...(typeof b.partyId === "string" ? { partyId: b.partyId.slice(0, 60) } : {}) };
      return (await patchLead(org, id, patch)) ? json({ ok: true }) : json({ error: "That enquiry is no longer there." }, 404);
    }
    if (b.action === "fresh") { freshStock(org); return json({ ok: true }); }
  } catch (e) {
    console.error("market post", b.action, e);
    return json({ error: "Could not save. Try again in a minute." }, 503);
  }
  return json({ error: "Unknown action." }, 400);
}
