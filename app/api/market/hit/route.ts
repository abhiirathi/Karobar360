import { marketClosed, viewerOrg } from "@/lib/server/marketgate";
import { countHit, loadYard } from "@/lib/server/market";
import { allowAttempt, clientIp } from "@/lib/server/license";
import { after } from "next/server";

export const dynamic = "force-dynamic";
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|pingdom|curl|wget|python|axios/i;

/** A page view, or a tap on WhatsApp or call, for the company's own figures. No name, number or address is kept. */
export async function POST(req: Request) {
  const closed = await marketClosed();
  if (closed) return closed;
  const done = new Response(null, { status: 204 });
  if (BOT.test(req.headers.get("user-agent") ?? "")) return done;
  let b: { y?: unknown; k?: unknown; id?: unknown } = {};
  try { const t = await req.text(); if (t.length < 500) b = JSON.parse(t); } catch { return done; }
  const slug = String(b.y ?? "").slice(0, 60), kind = b.k === "w" ? "w" : "v", id = String(b.id ?? "").slice(0, 60);
  const viewer = await viewerOrg();
  after(async () => {
    const y = await loadYard(slug).catch(() => null);
    if (!y?.org || y.org === viewer /* the company looking at its own page */ || (id && !y.list.some((x) => x.id === id))) return;
    if (await allowAttempt([`mkh:${clientIp(req)}:${slug}`], 120, 3600)) await countHit(y.org, kind, id);
  });
  return done;
}
