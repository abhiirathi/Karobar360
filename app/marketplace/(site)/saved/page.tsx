import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import { loadMarket } from "@/lib/server/market";
import SavedPage from "@/components/market/SavedPage";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your shortlist", robots: { index: false } };
export default async function Saved() {
  await marketGate();
  const m = await loadMarket();
  return <LiveStock><div className="mk-wrap pt-6 sm:pt-10"><h1 className="cond text-[2.8rem] sm:text-[4rem]">Your shortlist</h1><SavedPage listings={m.listings} /></div></LiveStock>;
}
