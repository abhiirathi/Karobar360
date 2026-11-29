"use client";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { n0, rs, today } from "@/lib/stone/calc";
import { lotCost } from "@/lib/stone/costing";
import { firmOf, transfer } from "@/lib/stone/firms";
import { lotTargets } from "@/lib/stone/flow";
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
  const [value, setValue] = useState(full);
  const [err, setErr] = useState("");
  const dest = targets.find((f) => f.id === to);

  const save = () => {
    if (!dest) return setErr("Choose the distribution firm.");
    if (!date) return setErr("Enter the date.");
    if (!doc.trim()) return setErr("Enter the delivery challan / invoice no.");
    let ok = false;
    ctx.update((d) => {
      const l = d.lots.find((x) => x.id === lot.id);
      if (!l) return;
      ok = transfer(l, d.settings, { date, to, doc: doc.trim(), value: C ? value : 0, note: "Slabs to distribution", vehicleNo: vehicle.trim().toUpperCase(), freight: C ? freight : 0 });
      if (!ok) return;
      l.site = "depot";
      l.location = rack.trim();
      if (C && freight > 0) l.cost += freight;
    });
    ctx.say(`Lot ${lot.lotNo} is now in ${dest.name}`, "good");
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
            <F label="Vehicle no."><TextIn value={vehicle} onChange={setVehicle} upper placeholder="RJ 01 GA 4417" /></F>
            <F label="Rack / A-frame at the depot"><TextIn value={rack} onChange={setRack} placeholder="Depot A-frame 4" /></F>
            {C && <F label="Freight" hint="Added to the lot's cost"><NumIn value={freight} onChange={setFreight} suffix="₹" /></F>}
            {C && <F label="Transfer value" hint={`Lot cost so far ${rs(full)}`}><NumIn value={value} onChange={setValue} suffix="₹" /></F>}
          </Grid>
          <div className="mt-4"><Note>The whole lot moves, with its slab numbers. It can't come back to the unit afterwards.</Note></div>
        </>
      )}
    </Drawer>
  );
}
