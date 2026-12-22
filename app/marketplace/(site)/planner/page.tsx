import type { Metadata } from "next";
import { marketGate } from "@/lib/server/marketgate";
import { loadMarket } from "@/lib/server/market";
import Planner from "@/components/market/Planner";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Project planner", description: "Add the rooms of your job, see how much stone to buy, what it weighs and which lots in stock can cover it.", alternates: { canonical: "/marketplace/planner" } };

export default async function Page() {
  await marketGate();
  const m = await loadMarket();
  return <LiveStock><div className="mk-wrap pt-6 sm:pt-9"><h1 className="cond text-[2.8rem] sm:text-[3.8rem]">Plan the whole job</h1><p className="mt-2 max-w-[62ch] text-ink-2">Add each surface once. You get the stone to buy, its weight, and lots in stock today that can cover it. Then ask every company in one go.</p><Planner listings={m.listings.filter((x) => x.kind === "slab")} /></div></LiveStock>;
}
