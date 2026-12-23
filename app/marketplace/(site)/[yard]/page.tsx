import { redirect } from "next/navigation";
import { marketGate, wayTo } from "@/lib/server/marketgate";

export const dynamic = "force-dynamic";
/** A company's page is its own site. */
export default async function Yard({ params }: { params: Promise<{ yard: string }> }) {
  await marketGate();
  redirect(await wayTo(decodeURIComponent((await params).yard).replace(/[^a-z0-9-]/gi, "").toLowerCase()));
}
