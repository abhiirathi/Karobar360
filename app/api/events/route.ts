import { rpc } from "@/lib/server/db";

// Website events for /admin → Website: the same ones sent to the Meta Pixel. Public, so it accepts only known
// events from the live site, skips bots, and stores no IP address: only the city Vercel reads from the connection.
export const dynamic = "force-dynamic";

const EVENTS = new Set(["PageView", "Contact", "Lead", "StartTrial", "ViewContent"]);
const HOSTS = new Set(["sankhyaos.co.in", "www.sankhyaos.co.in"]);
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|pingdom|curl|wget|python|axios/i;
const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : ""; } catch { return ""; } };

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  const from = hostOf(req.headers.get("origin")) || hostOf(req.headers.get("referer"));
  if (BOT.test(ua) || (process.env.VERCEL_ENV === "production" && !HOSTS.has(from))) return new Response(null, { status: 204 });
  // sendBeacon posts text/plain, so read the body as text.
  let body: Record<string, unknown> = {};
  try { const t = await req.text(); if (t.length <= 4000) body = JSON.parse(t); } catch { /* ignore */ }
  const event = str(body.e, 20);
  if (!EVENTS.has(event)) return new Response(null, { status: 204 });
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
  const dec = (v: string | null) => { try { return v ? decodeURIComponent(v) : ""; } catch { return v ?? ""; } };
  try {
    await rpc("k_event_add", {
      p_event: event, p_path: str(body.p, 200), p_visitor: str(body.v, 40), p_session: str(body.s, 40),
      p_source: str(body.src, 80), p_medium: str(body.med, 60), p_campaign: str(body.camp, 120),
      p_device: device, p_city: dec(req.headers.get("x-vercel-ip-city")), p_region: str(req.headers.get("x-vercel-ip-country-region"), 40),
    });
  } catch { /* table not set up yet (db/2026-12-12-web-events.sql), or the database is busy: never fail the page */ }
  return new Response(null, { status: 204 });
}
