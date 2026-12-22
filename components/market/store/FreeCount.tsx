"use client";
import { Roll } from "../live";
import { useCounts } from "./StoreHead";

/** The big figure on a company's page: what can be bought there now. */
export default function FreeCount({ start }: { start: { lots: number; blocks: number; sqft: number } }) {
  const n = useCounts(start);
  return (
    <>
      {n.sqft > 0 && <p className="cond num text-[3.4rem] leading-none sm:text-[4.6rem]"><Roll n={n.sqft} /> <span className="text-[0.55em]">sq ft</span></p>}
      <p className={`num text-white/85 ${n.sqft > 0 ? "mt-2 text-[1.02rem]" : "cond text-[2.6rem] leading-none"}`}>{n.lots > 0 && <><Roll n={n.lots} /> slab lot{n.lots === 1 ? "" : "s"}</>}{n.lots > 0 && n.blocks > 0 && " and "}{n.blocks > 0 && <><Roll n={n.blocks} /> block{n.blocks === 1 ? "" : "s"}</>}{!n.lots && !n.blocks && "No stock listed today"}</p>
    </>
  );
}
