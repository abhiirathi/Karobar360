"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { n0, r2, rs, today, uid } from "@/lib/stone/calc";
import { lotCost } from "@/lib/stone/costing";
import { firmOf, transfer } from "@/lib/stone/firms";
import { lotTargets } from "@/lib/stone/flow";
import { syncLot } from "@/lib/stone/slabs";
import type { SlabLot } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Grid, Note, NumIn, Sel, TextIn } from "./ui";

export { SAME_FIRM } from "./Dispatch";

/**
 * Step 3 → 4 of the flow: slabs cut at the unit go to distribution. This is the only way a lot moves between firms,
 * and it is one way: once slabs are in distribution they stay there until sold.
 */
export default function TransferForm({ ctx, item: lot, onClose }: { ctx: Ctx; item: SlabLot; kind?: "lot"; onClose: () => void }) {
  const R = ctx.root;
  const S = R.settings;
  const C = ctx.costs;
  const targets = lotTargets(lot, S);
  const from = firmOf(lot, S);
  const fromFirm = ctx.firms.find((f) => f.id === from);
  const moves = R.blocks.reduce((a, b) => a + (b.trail?.length ?? 0), 0) + R.lots.reduce((a, l) => a + (l.trail?.length ?? 0), 0);
  const [to, setTo] = useState(targets[0]?.id ?? "");
  const [date, setDate] = useState(today());
  const [doc, setDoc] = useState(`DC/${String(moves + 1).padStart(4, "0")}`);
  const [vehicle, setVehicle] = useState("");
  const [freight, setFreight] = useState(0);
  const [rack, setRack] = useState("");
  const full = Math.round(lotCost(R, lot));
  // Slabs free to send: in stock and not reserved for a customer. Part of a lot can go; the rest stays at the unit.
  const held = new Set((lot.reserves ?? []).flatMap((r) => r.slabIds));
  const free = (lot.slabs ?? []).filter((x) => x.status === "stock" && !held.has(x.id)).sort((a, b) => a.no.localeCompare(b.no, "en", { numeric: true }));
  const [count, setCount] = useState(free.length);
  const part = free.length > 0 && count > 0 && count < free.length;
  const sqftOf = (n: number) => (free.length ? r2(free.slice(0, n).reduce((a, x) => a + x.sqft, 0)) : lot.available);
  const valueOf = (n: number) => (lot.sqft > 0 ? Math.round((full * sqftOf(n)) / lot.sqft) : full);
  const [value, setValue] = useState(() => valueOf(free.length));
  const [ewb, setEwb] = useState("");
  const [err, setErr] = useState("");
  const dest = targets.find((f) => f.id === to);
  useEffect(() => { setErr(""); }, [to, date, doc, vehicle, count]);

  const save = () => {
    if (!dest) return setErr("Choose the distribution firm.");
    if (!date) return setErr("Enter the date.");
    if (!doc.trim()) return setErr("Enter the delivery challan / invoice no.");
    if (!vehicle.trim()) return setErr("Enter the vehicle no.");
    if (free.length && !(count > 0)) return setErr("Enter how many slabs go.");
    if (C && value > 50000 && !ewb.trim()) return setErr("Goods worth over ₹50,000 need an e-way bill. Enter its number.");
    // Lot numbers are one series for the group: an old duplicate at the depot would be mixed up on invoices and labels.
    if (!part && R.lots.some((l) => l.id !== lot.id && l.lotNo.trim().toUpperCase() === lot.lotNo.trim().toUpperCase() && firmOf(l, S) === to)) return setErr(`${dest.name} already has a lot ${lot.lotNo}. Change this lot's number first.`);
    const sent = part ? count : free.length;
    ctx.update((d) => {
      let l = d.lots.find((x) => x.id === lot.id);
      if (!l) return;
      if (part) {
        // The slabs sent become their own lot (same slab numbers) with their share of the cost; the rest stays here.
        const ids = new Set(free.slice(0, count).map((y) => y.id));
        const moving = (l.slabs ?? []).filter((y) => ids.has(y.id));
        const share = l.sqft > 0 ? Math.round((l.cost * moving.reduce((a, y) => a + y.sqft, 0)) / l.sqft) : 0;
        const taken = new Set(d.lots.map((y) => y.lotNo.trim().toUpperCase()));
        let n = 2, no = "";
        do { no = `${l.lotNo}-${n++}`; } while (taken.has(no.toUpperCase()));
        const child: SlabLot = { ...structuredClone(l), id: uid(), lotNo: no, slabs: moving, reserves: [], adjust: [], cost: share, catalogue: false, trail: [...(l.trail ?? [])] };
        l.slabs = (l.slabs ?? []).filter((y) => !ids.has(y.id));
        l.cost = Math.max(0, l.cost - share);
        syncLot(l); syncLot(child);
        d.lots.push(child);
        l = child;
      }
      const ok = transfer(l, d.settings, { date, to, doc: doc.trim(), value: C ? value : 0, note: part ? `${count} slabs of lot ${lot.lotNo}` : "Slabs to distribution", vehicleNo: vehicle.trim().toUpperCase(), freight: C ? freight : 0, ewayBill: ewb.trim().toUpperCase() || undefined, slabs: sent || undefined });
      if (!ok) return;
      l.site = "depot";
      l.location = rack.trim();
      if (C && freight > 0) l.cost += freight;
    });
    ctx.say(part ? `${count} slabs of lot ${lot.lotNo} are now in ${dest.name}` : `Lot ${lot.lotNo} is now in ${dest.name}`, "good");
    onClose();
  };

  return (
    <Drawer open title={`Send lot ${lot.lotNo} to distribution`} sub={`${n0(lot.available)} sq ft of ${lot.variety} · now at ${fromFirm?.name ?? "the unit"}`} onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={!targets.length} onClick={save}><ArrowRight size={15} />Send to {dest?.name ?? "distribution"}</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      {!targets.length ? <Note>These slabs are already in distribution. Slabs only move forward, so they stay here until they are sold.</Note> : (
        <>
          <Grid>
            {targets.length > 1 && <F label="Distribution firm *" span={2}><Sel value={to} onChange={setTo} options={targets.map((f) => ({ v: f.id, l: f.name }))} /></F>}
            <F label="Date *"><TextIn type="date" value={date} onChange={setDate} /></F>
            <F label="Challan / invoice no. *"><TextIn value={doc} onChange={setDoc} upper /></F>
            {free.length > 0 && <F label="Slabs to send *" hint={part ? `${n0(sqftOf(count))} sq ft go as lot ${lot.lotNo}-2; the rest stays here as lot ${lot.lotNo}.` : `All ${free.length} free slabs · ${n0(sqftOf(free.length))} sq ft${held.size ? ` (${held.size} reserved stay)` : ""}`}><NumIn value={count} onChange={(v) => { const n = Math.max(0, Math.min(free.length, Math.round(v))); setCount(n); setValue(valueOf(n)); }} suffix={`of ${free.length}`} /></F>}
            <F label="Vehicle no. *"><TextIn value={vehicle} onChange={setVehicle} upper placeholder="RJ 01 GA 4417" /></F>
            <F label="e-Way bill no." req={C && value > 50000} hint={C ? (value > 50000 ? "Needed: the goods are worth over ₹50,000" : "Needed when the value is over ₹50,000") : undefined}><TextIn value={ewb} onChange={setEwb} upper /></F>
            <F label="Rack / A-frame at the depot"><TextIn value={rack} onChange={setRack} placeholder="Depot A-frame 4" /></F>
            {C && <F label="Freight" hint="Added to the lot's cost"><NumIn value={freight} onChange={setFreight} suffix="₹" /></F>}
            {C && <F label="Transfer value" hint={`Lot cost with stores ${rs(full)}${part ? ` · this part ${rs(valueOf(count))}` : ""}`}><NumIn value={value} onChange={setValue} suffix="₹" /></F>}
          </Grid>
          <div className="mt-4"><Note>{part ? "These slabs move with their numbers" : "The lot moves with its slab numbers"}. They can&apos;t come back to the unit afterwards.</Note></div>
        </>
      )}
    </Drawer>
  );
}
