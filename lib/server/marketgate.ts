import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { MARKET_PUBLIC } from "@/lib/market/open";
import { companyOfHost, companyUrl, mainOrigin } from "@/lib/market/site";
import { level, permsOf } from "@/lib/stone/perm";
import { currentUser } from "./auth";
import { movedTo } from "./market";
import { sign, verify } from "./sign";

/** Who sees the marketplace before it opens to everyone: these sign-in emails, plus any in K360_MARKET_PREVIEW (comma-separated). */
const PREVIEW = ["iamabhirathi@gmail.com", "vedantsomani.06@gmail.com"];
const list = () => new Set([...PREVIEW, ...(process.env.K360_MARKET_PREVIEW ?? "").split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean));

export const previews = (login: string | undefined | null) => MARKET_PUBLIC || (!!login && list().has(login.toLowerCase()));

// ─── Passes ───
// Signing in happens on www only, and its cookie stays there. A company's site gets a pass instead: signed, for that one
// address, good for two hours, and only for looking at the page and switching it on or off. app/marketplace/pass gives it.
type Pass = { o: string; e: boolean; f: string[] | null; y: string };
const PASS = "k360m", HOURS = 2;
export const givePass = (v: Viewer, slug: string) => sign("mkgo", { o: v.org, e: v.edit, f: v.firms, y: slug }, 60);
/** The one-minute link becomes the cookie. */
export async function takePass(token: string, slug: string) {
  const t = verify<Pass>("mkgo", token);
  if (!t || t.y !== slug) return false;
  (await cookies()).set(PASS, sign("mkpass", { o: t.o, e: t.e, f: t.f, y: t.y }, HOURS * 3600), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: HOURS * 3600 });
  return true;
}

export type Viewer = { org: string; /** may see the marketplace */ ok: boolean; /** may change the page */ edit: boolean; /** firms of the group this person works in; null = all */ firms: string[] | null };
export const hostOf = cache(async () => { const h = await headers(); return h.get("x-forwarded-host") ?? h.get("host") ?? ""; });
/** Who is looking: signed in on the main site, or with a pass on a company's site. */
export const viewer = cache(async (): Promise<Viewer | null> => {
  const u = await currentUser();
  if (u) { const p = permsOf(u.me); return { org: u.me.orgId, ok: previews(u.me.login), edit: level(p, "settings") === "edit", firms: p.firms?.length ? p.firms : null }; }
  const here = companyOfHost(await hostOf());
  if (!here) return null;
  const t = verify<Pass>("mkpass", (await cookies()).get(PASS)?.value);
  return t && t.y === here ? { org: t.o, ok: true, edit: t.e, firms: t.f } : null;
});

const who = cache(async () => (MARKET_PUBLIC ? "yes" : await viewer().then((v) => (!v ? "signedout" : v.ok ? "yes" : "no"))));
export const canSeeMarket = async () => (await who()) === "yes";

/** First line of every marketplace page and of its metadata. A layout alone is not enough: moving between pages does not run it again. */
export async function marketGate() {
  const w = await who();
  if (w === "signedout") redirect("/stone");
  if (w === "no") notFound();
}
/** Where to send someone on the main site who opens a company's: straight there, with a pass when they are signed in. */
export async function wayTo(slug: string, path = "/"): Promise<string> {
  const v = await viewer(), host = await hostOf(), to = (await movedTo(slug)) || slug, home = companyUrl(host, to, path);
  if (!v?.ok || home.startsWith("/")) return home;
  return companyUrl(host, to, `/pass?t=${encodeURIComponent(givePass(v, to))}&p=${encodeURIComponent(path)}`);
}
/** The same for a company's site: someone without a pass goes by the main site, which knows whether they are signed in. */
export async function storeGate(slug: string, path = "/") {
  const host = await hostOf(), here = companyOfHost(host), now = await movedTo(slug), home = companyUrl(host, now || slug, path);
  if (now) redirect(home);
  if (/^https?:/.test(home) && here !== slug) redirect(home);
  if (await canSeeMarket()) return;
  if (here) redirect(`${mainOrigin(host)}/marketplace/pass?to=${encodeURIComponent(slug)}&p=${encodeURIComponent(path)}`);
  await marketGate();
}
/** Whether a company's layout may draw. It does not know which page was asked for, so it leaves sending people on to the page. */
export async function storeOpen(slug: string) {
  const here = companyOfHost(await hostOf());
  return (!here || here === slug) && (await canSeeMarket()) && !(await movedTo(slug));
}
/** What was typed after the ?, to keep on the way. */
export const queryOf = (p: Record<string, string | string[] | undefined>) => { const q = new URLSearchParams(Object.entries(p).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0] : v]]))).toString(); return q ? `?${q}` : ""; };
/** For the marketplace's APIs: the answer to send when this person may not see it, else null. */
export const marketClosed = async () => ((await canSeeMarket()) ? null : Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } }));

/** The company of the person looking, so it can see its own page before buyers do. "" when signed out. */
export const viewerOrg = cache(async () => (await viewer())?.org ?? "");
