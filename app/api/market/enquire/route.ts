import { marketClosed, viewerOrg } from "@/lib/server/marketgate";
import { after } from "next/server";
import { rpc } from "@/lib/server/db";
import { json } from "@/lib/server/auth";
import { notify } from "@/lib/server/notify";
import { allowAttempt, clientIp } from "@/lib/server/license";
import { SAMPLE_SLUG, addLead, countHit, loadMarket, loadYard, matchNeed, tellCompany, wantLabel, type YardStock } from "@/lib/server/market";
import { isCode, maskName } from "@/lib/market/mask";
import type { Lead, LeadItem } from "@/lib/market/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, n);
const num = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round((Number(v) || 0) * 10) / 10));
const WANTS = ["price", "visit", "sample", "hold", "callback"];

/** Keeps a copy with the other requests in /admin → Requests, so an enquiry is never only in one place. */
async function keep(lead: Omit<Lead, "id" | "at" | "status">, org: string | null, company: string, message: string): Promise<boolean> {
  return rpc("k_request_add", {
    p_kind: "market", p_org: org, p_user: null, p_name: lead.name, p_company: company, p_phone: lead.phone, p_email: lead.email, p_message: message,
    p_details: { Marketplace: lead.kind === "need" ? "Requirement" : wantLabel(lead.want), City: lead.city, Buyer: lead.role },
  }).then(() => true, (e) => { console.error("market request copy", e instanceof Error ? e.message : e); return false; });
}

/**
 * A buyer's enquiry about stones (they may be from several companies: each gets its own), a company, or a job that needs
 * stone (sent to up to five companies with matching stock). It lands in the company's Sankhya OS and its email.
 */
export async function POST(req: Request) {
  const closed = await marketClosed();
  if (closed) return closed;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "Send the form again." }, 400);
  if (b.website_url || (typeof b.t === "number" && b.t < 1500)) return json({ ok: true, sent: [] }); // a bot
  const name = clean(b.name, 100), phone = clean(b.phone, 30), email = clean(b.email, 140), city = clean(b.city, 60), role = clean(b.role, 40), message = clean(b.message, 2000);
  if (!name) return json({ error: "Enter your name.", field: "name" }, 400);
  const d = phone.replace(/\D/g, "");
  if (d.length < 8 || d.length > 15) return json({ error: "Enter a mobile number with all its digits, so they can call you.", field: "phone" }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Check the email address.", field: "email" }, 400);
  if (!(await allowAttempt([`mke:${clientIp(req)}`], 12, 3600))) return json({ error: "You have sent several enquiries in the last hour. Try again later." }, 429);
  const want = WANTS.includes(b.want) ? String(b.want) : "price";
  const origin = new URL(req.url).origin;
  const who = { name, phone, email, city, role, message };

  // A job that needs stone.
  if (b.kind === "need") {
    const need = { stone: clean(b.need?.stone, 80), use: clean(b.need?.use, 60), area: num(b.need?.area, 1e6), budget: num(b.need?.budget, 1e6), by: clean(b.need?.by, 40) };
    if (!need.stone) return json({ error: "Say which stone or colour you need.", field: "stone" }, 400);
    const base = { ...who, kind: "need" as const, want, items: [], need };
    const market = await loadMarket().catch(() => null);
    const sent: string[] = [], told: string[] = []; // `told` is for us; the buyer gets the names the marketplace uses
    for (const slug of market ? matchNeed(market, need) : []) {
      const y = await loadYard(slug).catch(() => null);
      if (!y?.org) continue;
      try {
        const lead = await addLead(y.org, { ...base, ...(y.firm ? { firm: y.firm } : {}) });
        sent.push(maskName(y.code)); told.push(y.yard.name);
        after(async () => { await tellCompany(y, lead); await countHit(y.org, "e"); });
      } catch (e) { console.error("market need", slug, e); }
    }
    const line = [need.stone, need.use, need.area ? `${need.area} sq ft` : "", need.budget ? `₹${need.budget} per sq ft` : "", need.by && `by ${need.by}`, message].filter(Boolean).join(" · ");
    after(async () => {
      await keep(base, null, told.join(", "), line);
      await notify({ subject: `Marketplace requirement: ${need.stone}`, replyTo: email || undefined, origin, fields: { Name: name, Mobile: phone, Email: email, City: city, Buyer: role, Needs: line, "Sent to": told.join(", ") || "No company had matching stock" } }).catch(() => false);
    });
    return json({ ok: true, sent });
  }

  const viewer = await viewerOrg();
  // Stones, grouped by the company that has them; or a company's page with no stone picked.
  const asked: { yard: string; id: string; slabIds?: unknown; sqft?: unknown }[] = Array.isArray(b.items) ? b.items.slice(0, 20) : [];
  const slugs = [...new Set([...asked.map((x) => clean(x?.yard, 60)), clean(b.yard, 60)].filter(Boolean))].slice(0, 8);
  if (!slugs.length) return json({ error: "Pick a stone or a company first." }, 400);
  const sent: string[] = [], failed: string[] = [];
  let sample = false, gone = 0;
  for (const slug of slugs) {
    const y: YardStock | null = await loadYard(slug, viewer).catch(() => null);
    if (!y) { failed.push(isCode(slug) ? maskName(slug) : "the company"); continue; }
    // Asked on the marketplace, the answer never says who the supplier is. On the company's own site it has its name.
    const as = isCode(slug) ? maskName(slug) : y.yard.name;
    const items: LeadItem[] = [];
    for (const a of asked.filter((x) => x?.yard === slug)) {
      const x = y.list.find((q) => q.id === String(a.id));
      if (!x) { gone++; continue; }
      const ids = Array.isArray(a.slabIds) ? x.items.filter((q) => q.free && (a.slabIds as unknown[]).includes(q.id)) : [];
      items.push({ id: x.id, kind: x.kind, name: x.name, code: x.code, ...(ids.length ? { slabIds: ids.map((q) => q.id), slabs: ids.length, sqft: Math.round(ids.reduce((s, q) => s + q.sqft, 0) * 10) / 10 } : num(a.sqft, 1e6) ? { sqft: num(a.sqft, 1e6) } : {}) });
    }
    if (asked.some((x) => x?.yard === slug) && !items.length) continue;
    const base = { ...who, kind: (items.length ? "stone" : "company") as Lead["kind"], want, items, ...(y.firm ? { firm: y.firm } : {}) };
    const line = [items.map((i) => `${i.name} ${i.code}${i.slabs ? ` × ${i.slabs} slabs` : ""}${i.sqft ? ` (${i.sqft} sq ft)` : ""}`).join("; "), message].filter(Boolean).join(" · ");
    if (slug === SAMPLE_SLUG) {
      // Nobody owns the sample stock: the Sankhya OS team gets it and looks for a real match.
      sample = true;
      after(async () => { await keep(base, null, "Sample stock", line); await notify({ subject: `Marketplace enquiry on sample stock: ${items[0]?.name ?? "stone"}`, replyTo: email || undefined, origin, fields: { Name: name, Mobile: phone, Email: email, City: city, Buyer: role, Wants: wantLabel(want), Stone: line } }).catch(() => false); });
      continue;
    }
    try {
      const lead = await addLead(y.org, base);
      sent.push(as);
      after(async () => { await tellCompany(y, lead); await countHit(y.org, "e"); await keep(base, y.org, y.yard.name, line); });
    } catch (e) {
      // It could not be put in their dashboard: it still reaches their email and our requests, so the buyer is not lost.
      console.error("market lead", slug, e);
      const mailed = await tellCompany(y, { ...base, id: "", at: new Date().toISOString(), status: "new" }).catch(() => false);
      if ((await keep(base, y.org, y.yard.name, line)) || mailed) sent.push(as); else failed.push(as);
    }
  }
  if (!sent.length && !sample) return json({ error: gone ? "That stone has just sold out. Pick another, or post what you need." : "We could not send that. Try again in a minute." }, gone ? 409 : 503);
  return json({ ok: true, sent, sample, failed });
}
