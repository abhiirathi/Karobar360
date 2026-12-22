import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import { NeedForm } from "@/components/market/Enquire";
import { texUrl } from "@/lib/market/stones";

export const metadata: Metadata = { title: "Get quotes", description: "Say which stone you need, how much and by when. Companies with matching stock reply with a price.", alternates: { canonical: "/marketplace/requirement" } };

export default async function Requirement({ searchParams }: { searchParams: Promise<{ stone?: string; area?: string }> }) {
  await marketGate();
  const p = await searchParams;
  return (
    <div className="mk-wrap grid gap-10 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div><h1 className="cond text-[2.8rem] sm:text-[4rem]">Say it once, get up to five quotes</h1>
        <p className="mt-4 max-w-[46ch] text-[1.05rem] text-ink-2">We compare it with the stock listed now and pass it to at most five companies that can supply it. They call or message you with a price.</p>
        <div className="mt-8 hidden h-72 rounded-[3px] bg-cover bg-center lg:block" style={{ backgroundImage: `url(${texUrl("fantasy")})` }} role="img" aria-label="Drawing of Fantasy Brown marble" /></div>
      <NeedForm stone={String(p.stone ?? "").slice(0, 80)} area={String(p.area ?? "").replace(/\D/g, "").slice(0, 7)} />
    </div>
  );
}
