import type { Metadata } from "next";
import StoneApp from "@/components/stone/StoneApp";
import { marketGate } from "@/lib/server/marketgate";

export const metadata: Metadata = { title: "My company", robots: { index: false } };
export const dynamic = "force-dynamic";

/** The company's side of the marketplace: its page, stock and prices, and enquiries, on the same records as SankhyaOS. */
export default async function Manage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  await marketGate();
  const { t } = await searchParams;
  return <StoneApp mode="cloud" initialView="market" initialSub={t === "stock" || t === "leads" ? t : "page"} solo />;
}
