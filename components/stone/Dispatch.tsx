"use client";
import { useState, type ReactNode } from "react";
import { Factory, ReceiptText, Scissors, Truck } from "lucide-react";
import { blockCost, rs, today, uid , moneyShown } from "@/lib/stone/calc";
import { firmOf, transfer } from "@/lib/stone/firms";
import { jobworkReturnTargets, unitTargets } from "@/lib/stone/flow";
import { godowns } from "@/lib/stone/godowns";
import { placeAt } from "@/lib/stone/factories";
import { FactoryField } from "./Factory";
import { FINISHES } from "@/lib/stone/jobwork";
import { BASIS_LABEL } from "@/lib/stone/jobout";
import { modulesOf } from "@/lib/stone/modules";
import { emptyParty } from "@/lib/stone/seed";
import type { Block, BlockJobWork, JwBasis, Party } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Grid, Note, NumIn, Seg, Sel, TextIn } from "./ui";

/** The owner's own manufacturing unit in the same firm, for a firm that has both a quarry and a unit. */
export const SAME_FIRM = "_self";

type Route = "unit" | "jobwork" | "sell";
const THICK = [16, 17, 18, 20, 25, 30];

/** Whether this person can dispatch quarry blocks at all. */
export const canDispatch = (ctx: Ctx) => ctx.edit("blocks") || ctx.edit("quarry");

/**
 * Step 1 → 2 of the flow: a block leaves the mine. It goes one of three ways:
 *  our manufacturing unit, an outside unit for job work (its slabs come back to distribution), or it is sold as a block.
 */
export default function Dispatch({ ctx, block: b, onClose }: { ctx: Ctx; block: Block; onClose: () => void }) {
  const R = ctx.root;
  const S = R.settings;
  const C = ctx.costs;
  const from = firmOf(b, S);
  const fromFirm = ctx.firms.find((f) => f.id === from);
  const ownUnit = ctx.firms.length < 2 ? ctx.mods.quarry && ctx.mods.processing : !!fromFirm?.modules.processing;
  const units = [...unitTargets(b, S).map((f) => ({ v: f.id, l: f.name })), ...(ownUnit ? [{ v: SAME_FIRM, l: ctx.firms.length > 1 ? `${fromFirm?.name ?? "This firm"} · own unit` : "Our manufacturing unit" }] : [])];
  const backTo = jobworkReturnTargets(b, R);
  const workers = R.parties.filter((p) => p.kind === "jobworker");

  const [route, setRoute] = useState<Route | null>(units.length ? null : backTo.length ? null : "sell");
  const [to, setTo] = useState(units[0]?.v ?? "");
  const [back, setBack] = useState(backTo[0]?.id ?? "");
  const moves = R.blocks.reduce((a, x) => a + (x.trail?.length ?? 0), 0) + R.lots.reduce((a, l) => a + (l.trail?.length ?? 0), 0);
  const [date, setDate] = useState(today());
  const [doc, setDoc] = useState(`DC/${String(moves + 1).padStart(4, "0")}`);
  const [vehicle, setVehicle] = useState(b.vehicleNo ?? "");
  const [rawanna, setRawanna] = useState(b.eRawanna ?? "");
  const t = b.billedTonnes || b.tonnes;
  const suggestRoyalty = Math.round(t * S.royaltyPerTonne);
  const [royalty, setRoyalty] = useState(b.royalty || 0);
  const [freight, setFreight] = useState(0);
  const [noFreight, setNoFreight] = useState(false);
  const gds = godowns(R);
  const [godown, setGodown] = useState(gds[0] ?? "");
  const [factory, setFactory] = useState<{ factory?: string; factoryId?: string }>({});
  const [workerId, setWorkerId] = useState(workers[0]?.id ?? "");
  const [newWorker, setNewWorker] = useState("");
  const w0 = workers[0];
  const [basis, setBasis] = useState<JwBasis>(w0?.jwBasis ?? "sqft");
  const [rate, setRate] = useState(w0?.jwRate ?? 0);
  const [thick, setThick] = useState(b.stoneType === "granite" ? 17 : 18);
  const [finish, setFinish] = useState("Polished");
  const [err, setErr] = useState("");
  const own = b.source === "own_mine";

  const pickWorker = (id: string) => { setWorkerId(id); const p = workers.find((x) => x.id === id); if (p?.jwBasis) setBasis(p.jwBasis); if (p?.jwRate) setRate(p.jwRate); };

  // Papers every truck leaving the quarry needs, whichever way the block goes.
  const quarryCheck = () => {
    if (!date) return "Enter the date.";
    if (own && C && !(royalty > 0)) return "Enter the royalty paid on this block.";
    return "";
  };
  const stampPapers = (x: Block) => {
    const v = vehicle.trim().toUpperCase();
    x.vehicleNo = v;
    if (rawanna.trim()) x.eRawanna = rawanna.trim().toUpperCase();
    if (own && C && royalty && royalty !== x.royalty) { x.royalty = royalty; x.dmft = Math.round((royalty * S.dmftPct) / 100); }
    if (!x.date) x.date = date;
  };

  const sendToUnit = () => {
    const e = !to ? "Choose the manufacturing unit." : !doc.trim() ? "Enter the delivery challan no." : quarryCheck() || (!godown ? (gds.length ? "Choose the godown it goes into." : "Add a godown under Masters → Godowns first.") : "");
    if (e) return setErr(e);
    const same = to === SAME_FIRM;
    ctx.update((d) => {
      const x = d.blocks.find((y) => y.id === b.id);
      if (!x || x.status !== "at_mine") return;
      if (!same && !transfer(x, d.settings, { date, to, doc: doc.trim(), value: C ? Math.round(blockCost(x)) : 0, note: "Dispatched from the quarry", vehicleNo: vehicle.trim().toUpperCase(), eRawanna: rawanna.trim().toUpperCase(), freight: C && !noFreight ? freight : 0 })) return;
      stampPapers(x);
      if (C && !noFreight) x.freight = (x.freight || 0) + freight;
      if (noFreight && !x.freight) x.freightIncl = true;
      x.status = "godown"; x.godown = godown; x.receivedOn = date;
      placeAt(x, factory);
      if (same) x.notes = [x.notes, `Dispatched from the quarry to the unit on ${date}, challan ${doc.trim()}`].filter(Boolean).join("\n");
    });
    ctx.say(`Block ${b.no} is at ${same ? "your unit" : units.find((u) => u.v === to)?.l ?? "the unit"}, in ${godown}`, "good");
    onClose();
  };

  const sendForJobwork = () => {
    const e = !workerId && !newWorker.trim() ? "Pick the job worker, or type a new one's name." : !back ? "Choose where the slabs come back to." : quarryCheck() || (basis !== "lump" && !(rate >= 0) ? "Enter the cutting rate." : "");
    if (e) return setErr(e);
    let wName = workers.find((p) => p.id === workerId)?.company ?? newWorker.trim();
    ctx.update((d) => {
      const x = d.blocks.find((y) => y.id === b.id);
      if (!x || x.status !== "at_mine") return;
      let id = workerId;
      if (!id) {
        const p: Party = { ...emptyParty("jobworker"), id: uid(), company: newWorker.trim(), jwBasis: basis, jwRate: rate, createdAt: today() };
        d.parties.push(p);
        id = p.id;
        wName = p.company;
      }
      // The block is held by the firm the slabs come back to, so its job work page receives them.
      if (back !== firmOf(x, d.settings) && !transfer(x, d.settings, { date, to: back, doc: doc.trim(), value: C ? Math.round(blockCost(x)) : 0, note: `Sent from the quarry to ${wName} for cutting`, vehicleNo: vehicle.trim().toUpperCase(), eRawanna: rawanna.trim().toUpperCase(), freight: 0 })) return;
      stampPapers(x);
      const jw: BlockJobWork = { workerId: id, sentOn: date, vehicleNo: vehicle.trim().toUpperCase(), freightOut: C && !noFreight ? freight : 0, basis, rate, thicknessMm: thick, finish, costs: [], inwards: [], note: doc.trim() ? `Challan ${doc.trim()}` : "" };
      x.jw = jw;
      x.status = "processing";
      x.processOn = date;
      // Make sure the receiving firm shows its Job work page.
      const f = d.settings.firms?.find((y) => y.id === back);
      if (f) f.modules = { ...f.modules, jwOut: true };
      else d.settings.modules = { ...modulesOf(d.settings), jwOut: true };
    });
    ctx.say(`Block ${b.no} sent to ${wName}. Record the slabs under Job work when they come back.`, "good");
    onClose();
  };

  const sell = () => { onClose(); ctx.go("sales", `sellblock:${b.id}`); };

  const routeCard = (k: Route, icon: ReactNode, title: string, sub: string, off?: string) => (
    <button type="button" disabled={!!off} onClick={() => { setRoute(k); setErr(""); }} aria-pressed={route === k}
      className={`focusable flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${route === k ? "border-accent bg-accent-soft" : "border-surface-2 bg-surface hover:border-surface-3"} disabled:cursor-not-allowed disabled:opacity-55`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${route === k ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2"}`}>{icon}</span>
      <span className="min-w-0"><span className="block font-semibold leading-snug">{title}</span><span className="mt-0.5 block text-[0.84rem] text-ink-2">{off ?? sub}</span></span>
    </button>
  );

  const papers = (
    <Grid>
      <F label="Date *"><TextIn type="date" value={date} onChange={setDate} /></F>
      <F label="Challan no. *"><TextIn value={doc} onChange={setDoc} upper /></F>
      <F label="Vehicle no."><TextIn value={vehicle} onChange={setVehicle} upper placeholder="RJ 01 GA 4417" /></F>
      <F label="e-Rawanna no."><TextIn value={rawanna} onChange={setRawanna} upper placeholder="ER…" /></F>
      {own && C && <F label="Royalty paid *" hint={t ? <button type="button" className="underline" onClick={() => setRoyalty(suggestRoyalty)}>Use {rs(suggestRoyalty)} ({rs(S.royaltyPerTonne)}/t)</button> : undefined}><NumIn value={royalty} onChange={setRoyalty} suffix="₹" /></F>}
      {C && <F label="Freight" hint={noFreight ? undefined : "Added to the block's cost"}><NumIn value={noFreight ? 0 : freight} onChange={setFreight} suffix="₹" /></F>}
      {C && <label className="col-span-full flex items-center gap-2.5 text-[0.88rem]">
        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={noFreight} onChange={(e) => setNoFreight(e.target.checked)} />No freight to pay
      </label>}
    </Grid>
  );

  const action = route === "unit" ? <button className="btn btn-primary" onClick={sendToUnit}><Truck size={15} />Send to unit</button>
    : route === "jobwork" ? <button className="btn btn-primary" onClick={sendForJobwork}><Truck size={15} />Send for job work</button>
    : route === "sell" ? <button className="btn btn-primary" onClick={sell}><ReceiptText size={15} />Make the sale invoice</button> : null;

  return (
    <Drawer open title={`Dispatch block ${b.no}`} sub={`${b.variety} · ${t ? `${t} t` : "weight not entered"} · at ${b.mine || "the quarry"}`} onClose={onClose}
      footer={<>{action}<button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <div className="text-[0.82rem] font-medium uppercase tracking-wide text-ink-3">Where is it going?</div>
      <div className="mt-2 grid gap-2">
        {routeCard("unit", <Factory size={17} />, "Our manufacturing unit", "Cut in our own unit. It goes into the unit's godown.", units.length ? undefined : "Add your manufacturing unit as a firm in Settings first.")}
        {routeCard("jobwork", <Scissors size={17} />, "Job work at another unit", `Another company cuts it for a charge. The slabs come back to ${backTo[0]?.name ?? "distribution"}.`, backTo.length ? undefined : "Needs a distribution firm or depot for the slabs to come back to.")}
        {routeCard("sell", <ReceiptText size={17} />, "Sell the block", "Sold as it is to a buyer with their own unit. Opens the sale invoice.")}
      </div>

      {route === "unit" && (
        <div className="mt-6 space-y-4">
          <Grid>
            {units.length > 1 && <F label="Unit *"><Sel value={to} onChange={setTo} options={units} /></F>}
            <F label="Into godown *" hint={gds.length ? undefined : "Add godowns under Masters → Godowns"}><Sel value={godown} onChange={setGodown} placeholder="Choose godown" options={gds.map((g) => ({ v: g, l: g }))} /></F>
            <FactoryField db={R} value={factory} onChange={setFactory} onAddParty={ctx.edit("parties") ? (p) => ctx.update((d) => { d.parties.push(p); }) : undefined} />
          </Grid>
          {papers}
        </div>
      )}

      {route === "jobwork" && (
        <div className="mt-6 space-y-4">
          <Grid>
            <F label="Job worker *">{workers.length ? <Sel value={workerId} onChange={pickWorker} options={[...workers.map((p) => ({ v: p.id, l: `${p.company}${p.city ? ` · ${p.city}` : ""}` })), { v: "", l: "+ New job worker" }]} /> : <TextIn value={newWorker} onChange={setNewWorker} placeholder="Rathi Stone Cutters" />}</F>
            {workers.length > 0 && !workerId && <F label="New job worker's name *"><TextIn value={newWorker} onChange={setNewWorker} placeholder="Rathi Stone Cutters" /></F>}
            {backTo.length > 1 && <F label="Slabs come back to *"><Sel value={back} onChange={setBack} options={backTo.map((x) => ({ v: x.id, l: x.name }))} /></F>}
          </Grid>
          <div>
            <div className="mb-2"><Seg value={basis} onChange={setBasis} tabs={[{ key: "sqft", label: "Per sq ft" }, { key: "tonne", label: "Per tonne" }, { key: "lump", label: "Lump sum" }]} /></div>
            <Grid cols={3}>
              {moneyShown() && <F label={`Cutting rate, ${BASIS_LABEL[basis]}`}><NumIn value={rate} onChange={setRate} suffix="₹" /></F>}
              <F label="Thickness"><Sel value={String(thick)} onChange={(v) => setThick(Number(v))} options={[...new Set([...THICK, thick])].sort((a, c) => a - c).map((x) => ({ v: String(x), l: `${x} mm` }))} /></F>
              <F label="Finish"><Sel value={finish} onChange={setFinish} options={FINISHES.map((x) => ({ v: x, l: x }))} /></F>
            </Grid>
          </div>
          {papers}
        </div>
      )}

      {route === "sell" && <div className="mt-6"><Note>The block is billed by weight (HSN {b.stoneType === "granite" ? "2516" : "2515"}). Keep the e-Rawanna and e-way bill ready for the truck.</Note></div>}
    </Drawer>
  );
}
