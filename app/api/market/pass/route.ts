import { cleanPath, companyOfHost } from "@/lib/market/site";
import { hostOf, takePass } from "@/lib/server/marketgate";

export const dynamic = "force-dynamic";

/** <address>.sankhyaos.co.in/pass: turns the one-minute link from the main site into this address's own cookie. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, path = cleanPath(q.get("p")), here = companyOfHost(await hostOf());
  const ok = !!here && (await takePass(q.get("t") ?? "", here));
  if (!ok) return new Response("This link has expired. Open the page again from SankhyaOS.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
