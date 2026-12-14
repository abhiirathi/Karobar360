"use client";
import { cuttingWhy, deleteCutting } from "@/lib/stone/remove";
import { useMemo, useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import { blockCost, jobCost, n0, n2, r2, rs, rs2, theoreticalSlabs, today, uid } from "@/lib/stone/calc";
import { firmName, firmOf } from "@/lib/stone/firms";
import { STATUS_LABEL } from "@/lib/stone/godowns";
import { nextLotNo, slabArea, slabNo, syncLot } from "@/lib/stone/slabs";
import type { Block, Grade, SawJob, Slab, SlabLot } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { F, Grid, Note, NumIn, Pick, Section, Sel, TextIn, Drawer, DimIn, DimScale, DimUnitPick, useDimUnit, DelButton } from "./ui";

const FINISHES = ["Polished", "Honed", "Leather", "Flamed", "Unpolished"];
const GRADES: Grade[] = ["A", "B", "C", "Commercial"];

type Draft = {
  id: string; // existing lot id, or "" for a new lot
  lotNo: string;
  thicknessMm: number;
  finish: string;
  grade: Grade;
  slabL: number; // cm
  slabW: number;
  slabs: number; // good slabs
  broken: number;
  location: string;
  listRate: number;
  locked: string; // why an existing lot can no longer be changed here
};

/** A lot already sold from, moved on or in another firm keeps its slabs as they are. */
function lockOf(l: SlabLot, block: Block, s: Ctx["root"]["settings"]) {
  if (l.slabs?.some((x) => x.status === "sold") || l.available < l.sqft - 0.01) return "Has sales";
  if (l.reserves?.some((r) => r.slabIds.length)) return "Has reservations";
  if (l.site !== "unit") return "Moved to depot";
  if (firmOf(l, s) !== firmOf(block, s)) return "With another firm";
  return "";
}

function draftOf(l: SlabLot, block: Block, s: Ctx["root"]["settings"]): Draft {
  const good = (l.slabs ?? []).filter((x) => x.status !== "broken");
  const first = l.slabs?.[0];
  return {
    id: l.id, lotNo: l.lotNo, thicknessMm: l.thicknessMm, finish: l.finish, grade: l.grade, slabL: first?.l ?? 0, slabW: first?.w ?? 0,
    slabs: l.slabs?.length ? good.length : l.pieces, broken: (l.slabs ?? []).filter((x) => x.status === "broken").length,
    location: l.location, listRate: l.listRate, locked: lockOf(l, block, s),
  };
}

const sqftOf = (d: Draft) => r2(d.slabs * slabArea(d.slabL, d.slabW));

/** Smallest slab side the form accepts, in cm; anything less is a piece, not a slab. */
const MIN_SIDE = 30;
const KERF_MM = 5;
/**
 * Whether the lots fit in the block. A gang saw gets about height ÷ (thickness + blade) slabs out of a block;
 * more than 10% over that is almost always a typo (200 for 20). Slab faces can't be larger than the block's.
 */
function yieldCheck(block: Block, lots: Draft[]) {
  const live = lots.filter((d) => !d.locked && (d.slabs || d.broken));
  const usedMm = lots.reduce((a, d) => a + (d.slabs + d.broken) * ((d.thicknessMm || 18) + KERF_MM), 0);
  const slabs = lots.reduce((a, d) => a + d.slabs + d.broken, 0);
  const capMm = block.h * 10;
  const t = live[0]?.thicknessMm || 18;
  const fit = capMm > 0 ? Math.floor(capMm / (t + KERF_MM)) : 0;
  const face = [block.l, block.w].sort((a, b) => b - a);
  const small = live.find((d) => d.slabL > 0 && d.slabW > 0 && Math.min(d.slabL, d.slabW) < MIN_SIDE)?.lotNo;
  const big = face[0] > 0 ? live.find((d) => { const s = [d.slabL, d.slabW].sort((a, b) => b - a); return s[0] > face[0] * 1.05 || s[1] > face[1] * 1.05; })?.lotNo : undefined;
  return { over: capMm > 0 && usedMm > capMm * 1.1, slabs, fit, small, big };
}

/**
 * After processing: pick the block, then enter its lots one by one. The slabs go into slab inventory,
 * the block's cost and processing cost are split over its lots by sq ft, and the block becomes Processed.
 */
export default function LotsForm({ ctx, blockId, onClose }: { ctx: Ctx; blockId?: string; onClose: (savedBlockId?: string) => void }) {
  const [dimU, setDimU] = useDimUnit();
  const { db, update } = ctx;
  const S = db.settings;
  const C = ctx.costs;
  const choosable = db.blocks.filter((b) => b.status === "processing" || b.status === "processed");
  const [bid, setBid] = useState(blockId ?? "");
  const block = db.blocks.find((b) => b.id === bid);
  const oldJob = block ? db.jobs.find((j) => j.blockId === block.id) : undefined;
  const oldLots = useMemo(() => (block ? db.lots.filter((l) => l.blockId === block.id) : []), [block, db.lots]);

  const fresh = (b: Block, taken: string[]): Draft => ({
    id: "", lotNo: nextLotNo(ctx.root, taken), thicknessMm: b.stoneType === "granite" ? 17 : 18, finish: "Polished", grade: b.grade,
    slabL: Math.max(0, b.l - 6), slabW: Math.max(0, b.w - 4), slabs: 0, broken: 0, location: "Unit rack 1", listRate: 0, locked: "",
  });
  const startJob = (b: Block): SawJob => oldJob ?? {
    id: uid(), blockId: b.id, machine: S.machines[0] || "Gang saw 1", startedOn: b.processOn || today(), finishedOn: today(), thicknessMm: 18, slabs: 0,
    slabL: 0, slabW: 0, sqft: 0, rejectSqft: 0, hours: 0, power: 0, blades: 0, resin: 0, netting: 0, polishing: 0, labour: 0, other: 0, finish: "Polished", grade: b.grade, lotId: "",
  };
  const [job, setJob] = useState<SawJob | null>(() => (block ? startJob(block) : null));
  const [lots, setLots] = useState<Draft[]>(() => (block ? (oldLots.length ? oldLots.map((l) => draftOf(l, block, ctx.root.settings)) : [fresh(block, [])]) : []));
  const [err, setErr] = useState("");
  // Managers (owner, or whoever edits company settings) may save a count beyond what the block allows, after checking it.
  const canOverride = !!ctx.me?.isOwner || ctx.mode !== "cloud" || ctx.can("settings") === "edit";
  const [override, setOverride] = useState(false);
  const check = block ? yieldCheck(block, lots) : null;

  const pick = (id: string) => {
    const b = db.blocks.find((x) => x.id === id);
    if (!b) return;
    setBid(id);
    const ls = db.lots.filter((l) => l.blockId === id);
    setJob(db.jobs.find((j) => j.blockId === id) ?? startJob(b));
    setLots(ls.length ? ls.map((l) => draftOf(l, b, ctx.root.settings)) : [fresh(b, [])]);
    setErr("");
  };
  const setLot = (i: number, p: Partial<Draft>) => { setErr(""); setLots((x) => x.map((d, k) => (k === i ? { ...d, ...p } : d))); };
  const setJ = <K extends keyof SawJob>(k: K, v: SawJob[K]) => setJob((x) => (x ? { ...x, [k]: v } : x));

  const good = r2(lots.reduce((a, d) => a + (d.locked ? oldLots.find((l) => l.id === d.id)?.sqft ?? 0 : sqftOf(d)), 0));
  const brokenSqft = r2(lots.reduce((a, d) => a + d.broken * slabArea(d.slabL, d.slabW), 0));
  const total = block && job ? blockCost(block) + jobCost(job) : 0;
  // What an existing lot carries beyond its share of the block: freight to the depot, transfers.
  const oldTotal = block ? blockCost(block) + (oldJob ? jobCost(oldJob) : 0) : 0;
  const oldGood = oldLots.reduce((a, l) => a + l.sqft, 0);
  const extra = (l: SlabLot) => Math.max(0, l.cost - (oldGood ? (oldTotal * l.sqft) / oldGood : 0));

  const save = () => {
    if (!block || !job) return setErr("Choose the block first");
    if (!lots.length || lots.every((d) => !d.slabs && !d.broken)) return setErr("Enter the slabs of at least one lot");
    for (const d of lots) {
      if (d.locked) continue;
      if (!d.lotNo.trim()) return setErr("Every lot needs a lot no.");
      if ((d.slabs || d.broken) && (!d.slabL || !d.slabW)) return setErr(`Lot ${d.lotNo}: fill the slab size`);
      if ((d.slabs || d.broken) && !(d.thicknessMm > 0)) return setErr(`Lot ${d.lotNo}: fill the thickness`);
      if ((d.slabs || d.broken) && !d.finish) return setErr(`Lot ${d.lotNo}: choose the finish`);
    }
    // Slab count against the block size: see yieldCheck below (10% margin, a manager can confirm more).
    const nos = lots.map((d) => d.lotNo.trim().toUpperCase());
    const twice = nos.find((n, i) => nos.indexOf(n) !== i);
    if (twice) return setErr(`Lot ${twice} is entered twice`);
    // Lot numbers are one series for the whole group: the depot's L-120 and the unit's L-120 would be mixed up on invoices and labels.
    const clash = lots.find((d) => !d.locked && ctx.root.lots.some((l) => l.lotNo.trim().toUpperCase() === d.lotNo.trim().toUpperCase() && l.id !== d.id && l.blockId !== block.id));
    if (clash) {
      const other = ctx.root.lots.find((l) => l.lotNo.trim().toUpperCase() === clash.lotNo.trim().toUpperCase() && l.id !== clash.id);
      const where = other && ctx.firms.length > 1 ? ` at ${firmName(ctx.root.settings, firmOf(other, ctx.root.settings))}` : "";
      return setErr(`Lot ${clash.lotNo} is already used${where}. Use ${nextLotNo(ctx.root, nos)}.`);
    }
    // The slabs must fit in the block: height ÷ (slab + blade), and slab size within the block's face.
    const check = yieldCheck(block, lots);
    if (check.small) return setErr(`Lot ${check.small}: slabs under 30 cm a side are pieces, not slabs. Check the slab size.`);
    if (check.big) return setErr(`Lot ${check.big}: the slab is larger than the block (${block.l} × ${block.w} cm). Check the slab size.`);
    if (check.over && !override) return setErr(canOverride ? `${check.slabs} slabs don't fit in a ${block.h} cm block (about ${check.fit} at these thicknesses). Check the count, or tick “Count checked” to save anyway.` : `${check.slabs} slabs don't fit in a ${block.h} cm block (about ${check.fit}). Check the count, or ask a manager to save it.`);

    update((x) => {
      const firm = firmOf(block, x.settings);
      const keep = new Set(lots.filter((d) => d.id).map((d) => d.id));
      // Lots taken off the form go, unless they can no longer be changed.
      x.lots = x.lots.filter((l) => l.blockId !== block.id || keep.has(l.id) || lockOf(l, block, x.settings));
      // A lot whose slabs were not touched keeps them as they are (grades, notes, photos); new slabs are numbered after every kept one.
      const same = (ex: SlabLot, d: Draft) => { const o = draftOf(ex, block, x.settings); return o.slabs === d.slabs && o.broken === d.broken && o.slabL === d.slabL && o.slabW === d.slabW && o.grade === d.grade; };
      const kept = x.lots.filter((l) => l.blockId === block.id && (lockOf(l, block, x.settings) || lots.some((d) => d.id === l.id && same(l, d)))).flatMap((l) => l.slabs ?? []);
      let n = kept.reduce((m, s) => Math.max(m, Number(/\/(\d+)$/.exec(s.no)?.[1] ?? 0)), 0);
      const ids: string[] = [];
      for (const d of lots) {
        const ex = d.id ? x.lots.find((l) => l.id === d.id) : undefined;
        if (ex && lockOf(ex, block, x.settings)) { ids.push(ex.id); continue; }
        if (ex && same(ex, d)) {
          Object.assign(ex, { lotNo: d.lotNo.trim(), thicknessMm: d.thicknessMm, finish: d.finish, listRate: d.listRate, location: d.location });
          ids.push(ex.id);
          continue;
        }
        if (!d.slabs && !d.broken) { if (ex) x.lots = x.lots.filter((l) => l.id !== ex.id); continue; }
        const area = slabArea(d.slabL, d.slabW);
        const slabs: Slab[] = [];
        for (let i = 0; i < d.slabs + d.broken; i++) slabs.push({ id: uid(), no: slabNo(block.no, ++n), blockId: block.id, l: d.slabL, w: d.slabW, sqft: area, grade: d.grade, status: i < d.slabs ? "stock" : "broken" });
        const lot: SlabLot = {
          ...(ex ?? { id: uid(), blockId: block.id, shipmentId: "", stoneType: block.stoneType, cost: 0, site: "unit" as const, createdAt: job.finishedOn, firmId: firm }),
          lotNo: d.lotNo.trim(), variety: block.variety, thicknessMm: d.thicknessMm, finish: d.finish, grade: d.grade, pieces: 0, sqft: 0, available: 0,
          listRate: d.listRate, location: d.location, slabs,
        } as SlabLot;
        syncLot(lot);
        if (ex) Object.assign(ex, lot); else x.lots.push(lot);
        ids.push(lot.id);
      }
      // Block and processing cost, split over all the block's lots by good sq ft.
      const mine = x.lots.filter((l) => l.blockId === block.id);
      const all = mine.reduce((a, l) => a + l.sqft, 0);
      for (const l of mine) {
        const was = oldLots.find((o) => o.id === l.id);
        l.cost = Math.round((all ? (total * l.sqft) / all : 0) + (was ? extra(was) : 0));
      }
      const first = mine[0];
      const rec: SawJob = {
        ...job, thicknessMm: first?.thicknessMm ?? job.thicknessMm, finish: first?.finish ?? job.finish, grade: first?.grade ?? job.grade,
        slabs: mine.reduce((a, l) => a + (l.slabs?.length ?? l.pieces), 0), sqft: Math.round(all + brokenSqft), rejectSqft: Math.round(brokenSqft),
        slabL: lots[0]?.slabL ?? 0, slabW: lots[0]?.slabW ?? 0, blades: 0, resin: 0, netting: 0, polishing: 0, lotId: ids[0] ?? "",
      };
      const ji = x.jobs.findIndex((j) => j.blockId === block.id);
      if (ji >= 0) x.jobs[ji] = rec; else x.jobs.push({ ...rec, firmId: firm });
      const b = x.blocks.find((y) => y.id === block.id)!;
      b.status = "processed";
      b.processOn = b.processOn || job.startedOn;
    });
    ctx.say(`${block.no} processed: ${lots.filter((d) => d.slabs || d.broken || d.locked).length} lot${lots.length > 1 ? "s" : ""}, ${n0(good)} sq ft in slab stock`, "good");
    onClose(block.id);
  };

  const taken = lots.map((d) => d.lotNo);
  return (
    <Drawer open page wide title={block?.status === "processed" ? `Lots of block ${block.no}` : "Lots from a processed block"} sub="Pick the block, then add its lots one by one. The slabs go into slab inventory and the block moves to Processed." onClose={() => onClose()}
      footer={<><button className="btn btn-primary" disabled={!block} onClick={save}>Save lots{good ? ` · ${n0(good)} sq ft` : ""}</button><button className="btn btn-quiet" onClick={() => onClose()}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{ctx.admin && block && oldLots.length > 0 && <DelButton label="Delete cutting entry" why={cuttingWhy(ctx.root, block.id)} onYes={() => { ctx.update((d) => { deleteCutting(d, block.id); }); ctx.say(`Cutting of block ${block.no} deleted; the block is back on the saw list`, "good"); onClose(); }} />}</>}>
      <Section title="Block">
        <div className="max-w-xl">
          <F box label="Block *" hint={block ? `${block.variety} · ${n2(block.tonnes || block.billedTonnes)} t · ${block.l}×${block.w}×${block.h} cm · ${STATUS_LABEL[block.status]}` : !choosable.length ? "No block is in Processing. Click Processing on a block under Inventory → Blocks first." : "Blocks issued for processing, and processed blocks to add lots to"}>
            <Pick align="left" onPick={pick} placeholder={block ? `${block.no} · ${block.variety}` : "Choose block"} empty="No block matches" options={choosable.map((b) => ({ v: b.id, l: `${b.no} · ${b.variety}`, sub: `${STATUS_LABEL[b.status]}${b.processOn ? ` since ${b.processOn.split("-").reverse().join("/")}` : ""} · ${n2(b.tonnes || b.billedTonnes)} t` }))} />
          </F>
        </div>
      </Section>

      {block && job && <>
        <Section title="Processing">
          <Grid cols={3}>
            <F label="Machine"><Sel value={job.machine} onChange={(v) => setJ("machine", v)} options={[...new Set([...S.machines, job.machine])].filter(Boolean).map((m) => ({ v: m, l: m }))} /></F>
            <F label="Operator" hint="Who ran the saw"><TextIn value={job.operator ?? ""} onChange={(v) => setJ("operator", v)} list="saw-operators" placeholder="Name" /><datalist id="saw-operators">{(ctx.root.labour ?? []).filter((w) => w.active).map((w) => <option key={w.id} value={w.name} />)}</datalist></F>
            <F label="Issued on"><TextIn type="date" value={job.startedOn} onChange={(v) => setJ("startedOn", v)} /></F>
            <F label="Finished on"><TextIn type="date" value={job.finishedOn} onChange={(v) => setJ("finishedOn", v)} /></F>
            <F label="Saw hours"><NumIn value={job.hours} onChange={(v) => setJ("hours", v)} suffix="h" /></F>
            {C && <>
              <F label="Power" hint={job.hours ? `About ${rs(job.hours * S.sawKw * 0.8 * S.powerRate)} at ${S.sawKw} kW` : undefined}><NumIn value={job.power} onChange={(v) => setJ("power", v)} suffix="₹" /></F>
              <F label="Labour" hint={good ? `About ${rs(good * S.labourPerSqft)} at ${rs2(S.labourPerSqft)}/sq ft` : undefined}><NumIn value={job.labour} onChange={(v) => setJ("labour", v)} suffix="₹" /></F>
              <F label="Other"><NumIn value={job.other} onChange={(v) => setJ("other", v)} suffix="₹" /></F>
            </>}
          </Grid>
          {C && <p className="mt-2 text-[0.82rem] text-ink-3">Entered once for the block and split over its lots by sq ft, with the block&apos;s cost. Blades, resin, netting and polishing come from Stores.</p>}
        </Section>

        <Section title={`Lots · ${lots.length}`} aside={<button type="button" className="btn btn-quiet btn-sm" onClick={() => setLots((x) => [...x, { ...fresh(block, taken), thicknessMm: x[x.length - 1]?.thicknessMm ?? 18, finish: x[x.length - 1]?.finish ?? "Polished", slabL: x[x.length - 1]?.slabL || Math.max(0, block.l - 6), slabW: x[x.length - 1]?.slabW || Math.max(0, block.w - 4), location: x[x.length - 1]?.location ?? "Unit rack 1" }])}><Plus size={14} />Add lot</button>}>
          <div className="space-y-3">
            {lots.map((d, i) => {
              const sq = d.locked ? oldLots.find((l) => l.id === d.id)?.sqft ?? 0 : sqftOf(d);
              const share = good ? (total * sq) / good : 0;
              if (d.locked) {
                const l = oldLots.find((x) => x.id === d.id)!;
                return (
                  <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
                    <Lock size={15} className="text-ink-3" />
                    <div className="flex-1"><b>Lot {l.lotNo}</b> · {l.thicknessMm} mm {l.finish.toLowerCase()} · {l.pieces} slabs · {n0(l.sqft)} sq ft</div>
                    <span className="text-[0.82rem] text-ink-3">{d.locked}: kept as it is</span>
                  </div>
                );
              }
              return (
                <div key={d.id || `n${i}`} className="rounded-2xl bg-surface p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="font-medium">Lot {i + 1}</span>
                    <span className="text-[0.84rem] text-ink-3">{n0(sq)} sq ft{C && sq ? ` · ${rs2(share / sq)}/sq ft` : ""}</span>
                    <span className={lots.length > 1 ? "ml-auto" : "ml-auto"}><DimUnitPick unit={dimU} onChange={setDimU} /></span>
                    {lots.length > 1 && <button type="button" className="btn btn-quiet btn-sm !text-neg" onClick={() => setLots((x) => x.filter((_, k) => k !== i))}><Trash2 size={14} />Remove</button>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <F label="Lot no. *"><TextIn value={d.lotNo} onChange={(v) => setLot(i, { lotNo: v })} upper /></F>
                    <F label="Thickness *"><NumIn value={d.thicknessMm} onChange={(v) => setLot(i, { thicknessMm: v })} suffix="mm" /></F>
                    <F label="Finish *"><Sel value={d.finish} onChange={(v) => setLot(i, { finish: v })} options={[...new Set([...FINISHES, d.finish])].map((v) => ({ v, l: v }))} /></F>
                    <F label="Grade"><Sel value={d.grade} onChange={(v) => setLot(i, { grade: v as Grade })} options={GRADES.map((g) => ({ v: g, l: g }))} /></F>
                    <F label="Slab length *"><DimIn value={d.slabL} onChange={(v) => setLot(i, { slabL: v })} unit={dimU} /></F>
                    <F label="Slab height *"><DimIn value={d.slabW} onChange={(v) => setLot(i, { slabW: v })} unit={dimU} /></F>
                    <F label="Good slabs *" hint={i === 0 ? `Block height allows about ${theoreticalSlabs(block.h, d.thicknessMm)}` : undefined}><NumIn value={d.slabs} onChange={(v) => setLot(i, { slabs: Math.max(0, Math.round(v)) })} /></F>
                    <F label="Broken slabs"><NumIn value={d.broken} onChange={(v) => setLot(i, { broken: Math.max(0, Math.round(v)) })} /></F>
                    <F label="Rack / A-frame"><TextIn value={d.location} onChange={(v) => setLot(i, { location: v })} /></F>
                    <F label="List price" hint="Optional"><NumIn value={d.listRate} onChange={(v) => setLot(i, { listRate: v })} suffix="₹/sq ft" /></F>
                  </div>
                </div>
              );
            })}
          </div>
          {check?.over && <div className="mt-3"><Note tone="neg">{check.slabs} slabs is more than a {block.h} cm block gives (about {check.fit} at {lots[0]?.thicknessMm || 18} mm with a {KERF_MM} mm blade). Check the count before saving: a wrong count changes the cost per sq ft of every slab.</Note>
            {canOverride && <label className="mt-2 flex items-start gap-2.5 text-[0.88rem]"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={override} onChange={(e) => setOverride(e.target.checked)} /><span>Count checked: save it anyway<span className="block text-[0.78rem] text-ink-3">Only when the block really gave this many slabs.</span></span></label>}
          </div>}
          {oldLots.length > 0 && <div className="mt-3"><Note>Saving re-splits the block&apos;s cost over all its lots by sq ft. Lots that are already sold from or moved keep their slabs.</Note></div>}
        </Section>

        {C && good > 0 && (
          <Section title="What this block's slabs cost">
            <div className="grid gap-x-6 gap-y-1 text-[0.9rem] sm:grid-cols-2">
              <div className="flex justify-between"><span className="text-ink-2">Block, with royalty and freight</span><span>{rs(blockCost(block))}</span></div>
              <div className="flex justify-between"><span className="text-ink-2">Processing</span><span>{rs(jobCost(job))}</span></div>
              <div className="flex justify-between"><span className="text-ink-2">Good slabs</span><span>{n0(good)} sq ft{brokenSqft ? ` (+${n0(brokenSqft)} broken)` : ""}</span></div>
              <div className="flex justify-between font-medium"><span>Cost per sq ft, before stores</span><span>{rs2(total / good)}</span></div>
            </div>
          </Section>
        )}
      </>}
    </Drawer>
  );
}
