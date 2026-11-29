"use client";
import { useState } from "react";
import { ArrowRightLeft, Truck } from "lucide-react";
import { blockCost, n0, rs, today } from "@/lib/stone/calc";
import { firmOf, kindLabel, transfer } from "@/lib/stone/firms";
import type { Block, SlabLot } from "@/lib/stone/types";
import { godowns } from "@/lib/stone/godowns";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Grid, Note, NumIn, Sel, TextIn } from "./ui";

/** The owner's own manufacturing unit in the same firm, for a firm that has both a quarry and a unit. */
export const SAME_FIRM = "_self";

/** Whether a block can be sent on to processing: to another firm of the group, or to the unit of its own firm. */
export function canSendOn(ctx: Ctx) {
  return ctx.firms.length > 1 || (ctx.mods.quarry && ctx.mods.processing);
}

/**
 * Moves a block (mine → manufacturing unit) or a lot (factory → distribution) to another firm of the group.
 * A block straight from the quarry also carries its rawanna, royalty and freight, which go into its cost.
 * With a single firm that has a quarry and a unit, the block moves from the quarry into the unit's godown.
 */
export default function TransferForm({ ctx, item, kind, onClose }: { ctx: Ctx; item: Block | SlabLot; kind: "block" | "lot"; onClose: () => void }) {
  const S = ctx.root.settings;
  const C = ctx.costs;
  const from = firmOf(item, S);
  const others = ctx.firms.filter((f) => f.id !== from);
  const prefer = others.find((f) => (kind === "block" ? f.modules.processing : f.modules.depot || f.modules.trading)) ?? others[0];
  const blk = kind === "block" ? (item as Block) : null;
  const fromMine = !!blk && blk.status === "at_mine";
  const sameFirmOk = !!blk && fromMine && ctx.mods.processing && (!others.length || !others.some((f) => f.modules.processing));
  const moves = ctx.root.blocks.reduce((a, b) => a + (b.trail?.length ?? 0), 0) + ctx.root.lots.reduce((a, l) => a + (l.trail?.length ?? 0), 0);
  const [to, setTo] = useState(prefer?.id ?? (sameFirmOk ? SAME_FIRM : ""));
  const [date, setDate] = useState(today());
  const [doc, setDoc] = useState(`DC/${String(moves + 1).padStart(4, "0")}`);
  const [value, setValue] = useState(() => Math.round(blk ? blockCost(blk) : (item as SlabLot).cost));
  const [vehicle, setVehicle] = useState(blk?.vehicleNo ?? "");
  const [rawanna, setRawanna] = useState(blk?.eRawanna ?? "");
  const t = blk ? blk.billedTonnes || blk.tonnes : 0;
  const suggestRoyalty = Math.round(t * S.royaltyPerTonne);
  const [royalty, setRoyalty] = useState(blk?.royalty || 0);
  const [freight, setFreight] = useState(0);
  const [noFreight, setNoFreight] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const gds = godowns(ctx.root);
  const [godown, setGodown] = useState(gds[0] ?? "");
  const name = blk ? `block ${blk.no}` : `lot ${(item as SlabLot).lotNo}`;
  const same = to === SAME_FIRM;
  const dest = ctx.firms.find((f) => f.id === to);
  const destName = same ? "your manufacturing unit" : dest?.name ?? "firm";
  const toYard = !!blk && (same || (dest && !dest.modules.quarry));
  const ownQuarry = blk?.source === "own_mine";

  const save = () => {
    if (!to) return setErr("Choose where it goes.");
    if (!date) return setErr("Enter the date.");
    if (!doc.trim()) return setErr("Enter the delivery challan / invoice no.");
    if (blk && !vehicle.trim()) return setErr("Enter the vehicle no.");
    if (fromMine && ownQuarry && !rawanna.trim()) return setErr("Enter the e-Rawanna no. Stone can't leave the quarry without it.");
    if (fromMine && ownQuarry && C && !(royalty > 0)) return setErr("Enter the royalty paid on this block.");
    if (blk && C && !noFreight && !(freight > 0)) return setErr("Enter the freight, or tick “No freight to pay”.");
    if (toYard && !godown) return setErr(gds.length ? "Choose the godown it goes into." : "Add a godown under Masters → Godowns first.");
    const v = vehicle.trim().toUpperCase();
    ctx.update((d) => {
      const x = blk ? d.blocks.find((b) => b.id === item.id) : d.lots.find((l) => l.id === item.id);
      if (!x) return;
      if (!same) transfer(x, d.settings, { date, to, doc: doc.trim(), value: C ? value : 0, note: note.trim(), ...(blk ? { vehicleNo: v, eRawanna: rawanna.trim().toUpperCase(), freight: C && !noFreight ? freight : 0 } : {}) });
      if (blk) {
        const b = x as Block;
        if (v) b.vehicleNo = v;
        if (fromMine && rawanna.trim()) b.eRawanna = rawanna.trim().toUpperCase();
        if (fromMine && ownQuarry && C && royalty && royalty !== b.royalty) { b.royalty = royalty; b.dmft = Math.round((royalty * S.dmftPct) / 100); }
        if (C && !noFreight) b.freight = (b.freight || 0) + freight;
        if (noFreight && !b.freight) b.freightIncl = true;
        if (fromMine && !b.date) b.date = date;
        // At the receiving unit it lies in a godown, unless that firm is a quarry too.
        if (toYard && (b.status === "at_mine" || b.status === "godown")) { b.status = "godown"; b.godown = godown; b.receivedOn = date; }
        if (same) b.notes = [b.notes, `Sent from the quarry to the unit on ${date}, challan ${doc.trim()}${note.trim() ? ` · ${note.trim()}` : ""}`].filter(Boolean).join("\n");
      } else {
        const l = x as SlabLot;
        if (dest) l.site = dest.modules.processing && !dest.modules.depot ? "unit" : "depot";
      }
    });
    ctx.say(`${name[0].toUpperCase()}${name.slice(1)} sent to ${destName}`, "good");
    onClose();
  };

  const options = [...others.map((f) => ({ v: f.id, l: `${f.name} · ${kindLabel(f.kind)}` })), ...(sameFirmOk ? [{ v: SAME_FIRM, l: "Own manufacturing unit (same firm)" }] : [])];
  const fromName = ctx.firms.find((f) => f.id === from)?.name;
  return (
    <Drawer open title={fromMine ? `Send block ${blk!.no} to the manufacturing unit` : `Send ${name} to another firm`} sub={`${fromMine ? `Now at ${blk!.mine || "the quarry"}` : `Now with ${fromName ?? "—"}`}. Block, lot and slab numbers stay the same.`} onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={!options.length} onClick={save}>{fromMine ? <Truck size={15} /> : <ArrowRightLeft size={15} />}Send to {destName}</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      {!options.length ? <Note>Add your manufacturing unit as a firm in Settings, or switch on Processing for this firm, first.</Note> : (
        <>
          <Grid>
            <F label="Send to *" span={2}><Sel value={to} onChange={setTo} placeholder="Choose" options={options} /></F>
            <F label="Date *"><TextIn type="date" value={date} onChange={setDate} /></F>
            <F label="Challan / invoice no. *" hint="The document that goes with the goods"><TextIn value={doc} onChange={setDoc} upper /></F>
            {blk && <F label="Vehicle no. *"><TextIn value={vehicle} onChange={setVehicle} upper placeholder="RJ 01 GA 4417" /></F>}
            {fromMine && <F label="e-Rawanna no." req={ownQuarry} hint="Must travel with the vehicle"><TextIn value={rawanna} onChange={setRawanna} upper placeholder="ER…" /></F>}
            {fromMine && ownQuarry && C && <F label="Royalty paid *" hint={t ? <button type="button" className="underline" onClick={() => setRoyalty(suggestRoyalty)}>Use {rs(suggestRoyalty)} ({rs(S.royaltyPerTonne)}/t)</button> : "Enter the weight on the block to work it out"}><NumIn value={royalty} onChange={setRoyalty} suffix="₹" /></F>}
            {blk && C && <F label="Freight" req={!noFreight} hint="Added to the block's cost"><NumIn value={noFreight ? 0 : freight} onChange={setFreight} suffix="₹" /></F>}
            {!same && C && <F label="Transfer value" hint={blk ? `Block cost so far ${rs(blockCost(blk))}` : `Lot cost ${rs((item as SlabLot).cost)} · ${n0((item as SlabLot).available)} sq ft`}><NumIn value={value} onChange={setValue} suffix="₹" /></F>}
            {toYard && <F label="Into godown *" hint={gds.length ? undefined : "Add godowns under Masters → Godowns"}><Sel value={godown} onChange={setGodown} placeholder="Choose godown" options={gds.map((g) => ({ v: g, l: g }))} /></F>}
            <F label="Note" span={2}><TextIn value={note} onChange={setNote} placeholder="Sent for sawing on gang saw 2" /></F>
          </Grid>
          {blk && C && <label className="mt-3 flex items-start gap-2.5 text-[0.88rem]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={noFreight} onChange={(e) => setNoFreight(e.target.checked)} />
            <span>No freight to pay<span className="block text-[0.78rem] text-ink-3">The unit is next to the quarry, or the cost is already in the block.</span></span>
          </label>}
        </>
      )}
      {same && <div className="mt-4"><Note>Same firm, same GSTIN: this is a stock move, not a sale. Send it with a delivery challan, no tax invoice.</Note></div>}
      {dest && from && dest.gstin && fromName && ctx.firms.find((f) => f.id === from)?.gstin && dest.gstin !== ctx.firms.find((f) => f.id === from)?.gstin && (
        <div className="mt-4"><Note>The two firms have different GSTINs, so this move is a sale between them for GST. To bill it, make a sales invoice to {dest.name} under Sales instead: the block moves there the same way.</Note></div>
      )}
    </Drawer>
  );
}
