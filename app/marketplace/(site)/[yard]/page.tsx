import { redirect } from "next/navigation";
import { marketGate, wayTo } from "@/lib/server/marketgate";
import { isCode } from "@/lib/market/mask";

export const dynamic = "force-dynamic";
/** A supplier's code opens its stock here, without its name. A company's own address opens its own site. */
export default async function Yard({ params }: { params: Promise<{ yard: string }> }) {
  await marketGate();
  const yard = decodeURIComponent((await params).yard);
  redirect(isCode(yard) ? `/marketplace/stones?company=${yard}` : await wayTo(yard.replace(/[^a-z0-9-]/gi, "").toLowerCase()));
}
