import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import Link from "next/link";
import QuoteForm from "@/components/QuoteForm";
import SyncDemo from "@/components/market/SyncDemo";
import { SAMPLE_SLUG } from "@/lib/server/market";
import { texUrl } from "@/lib/market/stones";

export const metadata: Metadata = { title: "Sell your stone", description: "Your own page on the SankhyaOS marketplace, filled by your live stock. Enquiries land in your dashboard.", alternates: { canonical: "/marketplace/sell" } };

const DOES: [string, string][] = [
  ["Your page, your photos", "Logo, cover, story, services, yard photos, map and hours. You edit it in the dashboard and it changes here."],
  ["Stock lists itself", "Lots and blocks you enter for your yard are the listing. Choose all of it, only what has photos, or pick one by one."],
  ["Private stays private", "Costs, suppliers, customers, racks and notes never leave your account. On the marketplace buyers see you as a numbered supplier, without your name or phone. You decide which prices show: for slabs, for blocks, or for one single lot."],
  ["Enquiries you can act on", "A buyer picks slabs and asks. You see which slabs, reserve them in one step, and bill from the same screen."],
];
export default async function Sell() {
  await marketGate();
  return (
    <div className="mk-wrap pt-6 sm:pt-10">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-14">
        <h1 className="cond text-[3rem] sm:text-[4.6rem] xl:text-[5.4rem]">Your yard, open to every buyer</h1>
        <div><p className="max-w-[46ch] text-[1.1rem] text-ink-2">Architects, builders and homeowners search this marketplace for stone in stock. If you run your yard on SankhyaOS, your stock can be here today.</p><div className="mt-6 flex flex-wrap gap-2"><Link className="btn btn-primary" href="/marketplace/manage">Open my page</Link><a className="btn btn-quiet" href={`/marketplace/${SAMPLE_SLUG}`}>See a sample page</a></div></div>
      </div>
      <div className="mt-12 h-56 rounded-[3px] bg-cover bg-center sm:h-80" style={{ backgroundImage: `url(${texUrl("udaipur")})` }} role="img" aria-label="Drawing of Udaipur Green marble" />
      <dl className="mt-12 grid gap-x-12 gap-y-9 sm:grid-cols-2">{DOES.map(([t, d]) => <div key={t}><dt className="text-[1.2rem] font-semibold tracking-tight">{t}</dt><dd className="mt-2 max-w-[52ch] text-[1.02rem] text-ink-2">{d}</dd></div>)}</dl>
      <section className="pt-20 sm:pt-28"><h2 className="cond text-[2.4rem] sm:text-[3.4rem]">Bill it, and the listing follows</h2><div className="mt-8"><SyncDemo /></div></section>
      <section className="grid gap-10 pt-20 sm:pt-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div><h2 className="cond text-[2.4rem] sm:text-[3.4rem]">New to SankhyaOS?</h2><p className="mt-4 max-w-[44ch] text-[1.05rem] text-ink-2">It is the software behind the listing: blocks, slabs, sales and GST bills for stone businesses. Leave your number and we will show it to you on your own stock.</p></div>
        <QuoteForm kind="demo" />
      </section>
    </div>
  );
}
