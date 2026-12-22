"use client";
import { reservedMap, sellableTo } from "@/lib/stone/reserve";
import type { SaleLine, SlabLot } from "@/lib/stone/types";
import { F, NumIn } from "./ui";

/**
 * How many slabs of the lot go on the invoice. Slabs are not labelled in the yard, so only the count is asked;
 * the app takes this customer's reserved slabs first, then free ones in slab order.
 */
export function SlabCount({ lot, saleId, customerId, line, onChange }: { lot: SlabLot; saleId: string; customerId: string; line: SaleLine; onChange: (ids: string[]) => void }) {
  const picked = new Set(line.slabIds ?? []);
  const res = reservedMap(lot);
  const mine = (id: string) => !!customerId && res.get(id)?.customerId === customerId;
  const ok = (lot.slabs ?? []).filter((x) => sellableTo(lot, x, customerId) || picked.has(x.id) || (saleId && x.saleId === saleId));
  const rank = (id: string) => (picked.has(id) ? 0 : mine(id) ? 1 : 2);
  const order = [...ok].sort((a, b) => rank(a.id) - rank(b.id) || a.no.localeCompare(b.no, "en", { numeric: true }));
  const reserved = ok.filter((x) => mine(x.id)).length;
  const others = (lot.slabs ?? []).filter((x) => x.status === "stock" && !ok.includes(x)).length;
  const set = (v: number) => onChange(order.slice(0, Math.max(0, Math.min(order.length, Math.round(v)))).map((x) => x.id));
  return (
    <div className="flex flex-wrap items-end gap-3 sm:col-span-4">
      <div className="w-40"><F label="No. of slabs"><NumIn value={picked.size} onChange={set} /></F></div>
      <div className="pb-2.5 text-[0.82rem] text-ink-3">
        {order.length} available{reserved ? ` · ${reserved} reserved for this customer, taken first` : ""}{others ? ` · ${others} reserved for others` : ""}
        {picked.size < order.length && <button type="button" className="ml-2 underline" onClick={() => set(order.length)}>All</button>}
      </div>
    </div>
  );
}
