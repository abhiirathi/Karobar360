import { firmList, publishPage } from "@/lib/server/market";
import { hostOf, viewer } from "@/lib/server/marketgate";

export const dynamic = "force-dynamic";
const json = (d: unknown, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });

/** The switch on the bar over a company's own page: buyers can open it, or not. */
export async function POST(req: Request) {
  const v = await viewer(), from = req.headers.get("origin"), host = await hostOf();
  if (!from || new URL(from).host !== host) return json({ error: "Not allowed" }, 403);
  if (!v?.ok) return json({ error: "Open this page again from SankhyaOS." }, 401);
  if (!v.edit) return json({ error: "Only people who can change company settings can do this." }, 403);
  const b = (await req.json().catch(() => ({}))) as { firm?: string; on?: boolean }, firm = String(b.firm ?? "").slice(0, 60);
  if (firm && v.firms && !v.firms.includes(firm)) return json({ error: "This is another firm of your group." }, 403);
  if (firm && !(await firmList(v.org)).some((f) => f.id === firm)) return json({ error: "That firm is not in this company." }, 404);
  try { await publishPage(v.org, firm, b.on === true); return json({ ok: true }); } catch (e) { console.error("market publish", e); return json({ error: "Could not save. Try again." }, 502); }
}
