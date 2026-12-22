import type { Metadata } from "next";
import { marketGate } from "@/lib/server/marketgate";
import { loadMarket } from "@/lib/server/market";
import Explore from "@/components/market/Explore";
import { LiveStock } from "@/components/market/live";
import { readFilters } from "@/lib/market/filters";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blocks in stock", description: "Raw marble and granite blocks for cutting units, processors and exporters.", alternates: { canonical: "/marketplace/blocks" } };

export default async function Blocks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await marketGate();
  const p = await searchParams, m = await loadMarket();
  return <LiveStock><div className="mk-wrap pt-6 sm:pt-9"><h1 className="cond text-[2.8rem] sm:text-[3.8rem]">Blocks in stock</h1><p className="mt-2 max-w-[60ch] text-ink-2">For cutting units, processors and exporters: size, weight and photos of raw blocks before you send someone to check them.</p><div className="mt-6"><Explore part listings={m.listings.filter((x) => x.kind === "block")} start={{ ...readFilters(p), kind: "" }} /></div></div></LiveStock>;
}
