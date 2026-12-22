import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import { loadMarket } from "@/lib/server/market";
import Explore from "@/components/market/Explore";
import { readFilters } from "@/lib/market/filters";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stones in stock", alternates: { canonical: "/marketplace/stones" } };

export default async function Stones({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await marketGate();
  const p = await searchParams, m = await loadMarket();
  return <LiveStock><div className="mk-wrap pt-6 sm:pt-10"><h1 className="cond text-[2.8rem] sm:text-[4rem]">Stones in stock</h1><div className="mt-6"><Explore listings={m.listings} start={readFilters(p)} /></div></div></LiveStock>;
}
