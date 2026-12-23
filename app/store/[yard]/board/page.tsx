import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { queryOf, storeGate, viewerOrg } from "@/lib/server/marketgate";
import { loadYard } from "@/lib/server/market";
import { brief } from "@/lib/market/project";
import SavedPage from "@/components/market/SavedPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My board", robots: { index: false } };
/** What the buyer picked on this company's site. */
export default async function Board({ params, searchParams }: { params: Promise<{ yard: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { yard } = await params;
  await storeGate(yard, `/board${queryOf(await searchParams)}`);
  const r = await loadYard(yard, await viewerOrg());
  if (!r) notFound();
  return <div className="mk-wrap pt-6 sm:pt-10"><h1 className="cond text-[2.8rem] sm:text-[4rem]">My board</h1><SavedPage listings={r.list.map(brief)} /></div>;
}
