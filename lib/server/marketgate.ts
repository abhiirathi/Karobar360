import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { MARKET_PUBLIC } from "@/lib/market/open";
import { currentUser } from "./auth";

/** Who sees the marketplace before it opens to everyone: these sign-in emails, plus any in K360_MARKET_PREVIEW (comma-separated). */
const PREVIEW = ["iamabhirathi@gmail.com", "vedantsomani.06@gmail.com"];
const list = () => new Set([...PREVIEW, ...(process.env.K360_MARKET_PREVIEW ?? "").split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean));

export const previews = (login: string | undefined | null) => MARKET_PUBLIC || (!!login && list().has(login.toLowerCase()));

const who = cache(async () => (MARKET_PUBLIC ? "yes" : await currentUser().then((u) => (!u ? "signedout" : previews(u.me.login) ? "yes" : "no"))));
export const canSeeMarket = async () => (await who()) === "yes";

/** First line of every marketplace page and of its metadata. A layout alone is not enough: moving between pages does not run it again. */
export async function marketGate() {
  const w = await who();
  if (w === "signedout") redirect("/stone");
  if (w === "no") notFound();
}
/** For the marketplace's APIs: the answer to send when this person may not see it, else null. */
export const marketClosed = async () => ((await canSeeMarket()) ? null : Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } }));

/** The company of the person looking, so it can see its own page before buyers do. "" when signed out. */
export const viewerOrg = cache(async () => (await currentUser())?.me.orgId ?? "");
