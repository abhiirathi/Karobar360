"use client";
import { countWhy, deleteCount } from "@/lib/stone/remove";
import { useMemo, useState } from "react";
import { Camera, Check, ClipboardCheck, PackagePlus, Plus, SlidersHorizontal, X } from "lucide-react";
import { dmy, n0, n2, r2, rs, rs2, today, uid } from "@/lib/stone/calc";
import { qualities } from "@/lib/stone/costing";
import { nextLotNo, slabArea, slabCount } from "@/lib/stone/slabs";
import { REASONS, adjustLot, closeCount, countProgress, countsOf, lineDiff, newCount, tracksSlabs } from "@/lib/stone/stockcount";
import type { CountLine, Grade, SlabLot, StockCount, StoneType } from "@/lib/stone/types";
import { cleanAliases, knownAliases, lotAliases } from "@/lib/stone/aliases";
import type { Ctx } from "./StoneApp";
import { Aka, AliasField } from "./Aliases";
import { fileSrc } from "./files";
import { Badge, DimIn, DimUnitPick, Drawer, F, Grid, Note, NumIn, Section, Sel, Seg, Table, TextIn, readPhoto, useDimUnit, type Col, Filter, DelButton } from "./ui";

const FINISHES = ["Polished", "Honed", "Leather", "Flamed", "Rough-cut", "As cut"];
const canCount = (ctx: Ctx) => ctx.edit("stock") || ctx.edit("processing");

/** Inventory → Slabs → Stock count: the list of counts, and starting a new one. */
export function CountList({ ctx }: { ctx: Ctx }) {
  const counts = [...countsOf(ctx.db)].reverse();
  const [openId, setOpenId] = useState<string | null>(() => counts.find((c) => !c.closedOn)?.id ?? null);
  const [start, setStart] = useState(false);
  const [add, setAdd] = useState(false);
  const can = canCount(ctx);
  const live = counts.find((c) => !c.closedOn);
  if (openId && countsOf(ctx.db).some((c) => c.id === openId)) return <CountSheet ctx={ctx} countId={openId} onClose={() => setOpenId(null)} />;
  const cols: Col<StockCount>[] = [
    { key: "no", label: "Count", render: (c) => <span className="font-medium">{c.no}</span>, sort: (c) => c.no },
    { key: "d", label: "Date", render: (c) => <span className="num">{dmy(c.date)}</span>, sort: (c) => c.date },
    { key: "by", label: "Counted by", render: (c) => c.by },
    { key: "s", label: "Where", render: (c) => (c.site === "all" ? "Whole yard" : c.site === "depot" ? "Depot" : "Unit") },
    { key: "p", label: "Checked", align: "right", render: (c) => { const p = countProgress(c); return `${p.done} of ${p.total} lots`; } },
    { key: "x", label: "Differences", align: "right", render: (c) => { const p = countProgress(c); return p.diff ? <span className="text-warn">{p.diff} lots</span> : <span className="text-ink-3">None</span>; } },
    { key: "a", label: "Added", align: "right", render: (c) => (c.added.length ? `${c.added.length} lots` : "—") },
    { key: "st", label: "", render: (c) => <Badge tone={c.closedOn ? "good" : "warn"}>{c.closedOn ? `Closed ${dmy(c.closedOn)}` : "In progress"}</Badge> },
  ];
  return (
    <div>
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 gap-3">
          <ClipboardCheck size={22} className="mt-0.5 shrink-0 text-accent" />
          <div className="min-w-0">
            <div className="font-semibold">Physical stock count</div>
            <p className="text-[0.88rem] text-ink-2">Walk the yard with a phone. Tick each lot, or each slab, that is there. Note what differs and add stock the tool does not have. Closing the count corrects the stock, with the reason and who counted.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
        {can && (live ? <button className="btn btn-primary" onClick={() => setOpenId(live.id)}>Continue {live.no}</button> : <button className="btn btn-primary" onClick={() => setStart(true)}><Plus size={15} />Start stock count</button>)}
        {can && <button className="btn btn-quiet" onClick={() => setAdd(true)}><PackagePlus size={15} />Add missing stock</button>}
        </div>
      </div>
      <div className="mt-4"><Table card={{ title: "no", side: "p", facts: ["d", "s", "x"] }} rows={counts} cols={cols} onRow={(c) => setOpenId(c.id)} del={ctx.admin ? { name: (c) => `stock count ${c.no}`, why: (c) => countWhy(ctx.root, c.id), onYes: (c) => { ctx.update((d) => { deleteCount(d, c.id); }); ctx.say(`${c.no} deleted`, "good"); } } : undefined} empty="No stock count yet. Start one to check the yard against the tool." /></div>
      {start && <StartForm ctx={ctx} onClose={() => setStart(false)} onStarted={(id) => { setStart(false); setOpenId(id); }} />}
      {add && <AddMissingForm ctx={ctx} onClose={() => setAdd(false)} />}
    </div>
  );
}

function StartForm({ ctx, onClose, onStarted }: { ctx: Ctx; onClose: () => void; onStarted: (id: string) => void }) {
  const [by, setBy] = useState(ctx.me?.name ?? "");
  const [site, setSite] = useState<StockCount["site"]>("all");
  const [err, setErr] = useState("");
  const lots = ctx.db.lots.filter((l) => l.available > 0 && (site === "all" || l.site === site));
  const go = () => {
    if (!by.trim()) return setErr("Enter who is counting.");
    if (!lots.length) return setErr("No lots in stock here.");
    const c = newCount(ctx.db, by.trim(), site);
    ctx.update((d) => { d.counts = [...(d.counts ?? []), c]; });
    onStarted(c.id);
  };
  return (
    <Drawer open title="Start a stock count" sub="Every lot in stock goes on the sheet, sorted by rack." onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={go}>Start · {lots.length} lots</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <Grid>
        <F label="Who is counting *" span={2}><TextIn value={by} onChange={setBy} placeholder="Name of the person in the yard" /></F>
        {ctx.mods.processing && (ctx.mods.depot || ctx.mods.trading) && <F label="Where" span={2} box><Seg value={site} onChange={setSite} tabs={[{ key: "all", label: "Whole yard" }, { key: "depot", label: "Depot" }, { key: "unit", label: "Unit" }]} /></F>}
      </Grid>
      <div className="mt-4"><Note>{lots.length} lots · {n0(lots.reduce((a, l) => a + slabCount(l), 0))} slabs · {n0(lots.reduce((a, l) => a + l.available, 0))} sq ft expected.</Note></div>
    </Drawer>
  );
}

type Show = "pending" | "ok" | "diff" | "all";

/** The count sheet: one card per lot, tick it or say what differs. Saves as you go. */
function CountSheet({ ctx, countId, onClose }: { ctx: Ctx; countId: string; onClose: () => void }) {
  const c = countsOf(ctx.db).find((x) => x.id === countId)!;
  const closed = !!c.closedOn;
  const can = canCount(ctx) && !closed;
  const [show, setShow] = useState<Show>(closed ? "diff" : "pending");
  const [q, setQ] = useState("");
  const [add, setAdd] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");
  // Lots marked "differs" stay on the "To check" list until you move on, so the reason can be filled.
  const [working, setWorking] = useState<Set<string>>(new Set());
  const aka = (id: string) => { const l = lotOf(id); return l ? lotAliases(ctx.root, l) : []; };
  const lotOf = (id: string) => ctx.db.lots.find((l) => l.id === id) ?? ctx.root.lots.find((l) => l.id === id);
  const p = countProgress(c);
  const setLine = (lotId: string, patch: Partial<CountLine>) => { if (patch.state) setWorking((w) => { const n = new Set(w); if (patch.state === "diff") n.add(lotId); else n.delete(lotId); return n; }); ctx.update((d) => {
    const x = (d.counts ?? []).find((y) => y.id === countId);
    const ln = x?.lines.find((l) => l.lotId === lotId);
    if (ln) Object.assign(ln, patch);
  }); };
  const rows = c.lines.filter((ln) => (show === "all" || ln.state === show || (show === "pending" && working.has(ln.lotId))) && (!q || `${lotOf(ln.lotId)?.lotNo} ${lotOf(ln.lotId)?.variety} ${aka(ln.lotId).join(" ")} ${lotOf(ln.lotId)?.location}`.toLowerCase().includes(q.toLowerCase())));
  const diffs = c.lines.filter((l) => l.state === "diff");
  const close = () => {
    const noReason = diffs.find((l) => lineDiff(l, lotOf(l.lotId)) !== 0 && !l.reason);
    if (noReason) { setConfirm(false); return setErr(`Lot ${lotOf(noReason.lotId)?.lotNo}: pick the reason for the difference.`); }
    let n = 0;
    ctx.update((d) => { n = closeCount(d, countId); });
    ctx.say(`${c.no} closed${n ? ` · ${n} lot${n > 1 ? "s" : ""} corrected` : " · stock matched"}`, "good");
    setConfirm(false);
  };
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <Drawer open wide page title={`Stock count ${c.no}`} sub={`${dmy(c.date)} · counted by ${c.by} · ${c.site === "all" ? "whole yard" : c.site}${closed ? ` · closed ${dmy(c.closedOn!)}` : ""}`} onClose={onClose}
      footer={can ? <><button className="btn btn-primary" onClick={() => { setErr(""); setConfirm(true); }}><Check size={15} />Close count and correct stock</button><button className="btn btn-quiet" onClick={() => setAdd(true)}><PackagePlus size={15} />Add stock not in the tool</button><button className="btn btn-quiet" onClick={onClose}>Save and leave</button>{ctx.admin && <DelButton label="Delete count" why={countWhy(ctx.root, countId)} onYes={() => { ctx.update((d) => { deleteCount(d, countId); }); ctx.say(`${c.no} deleted`, "good"); onClose(); }} />}{err && <span className="text-sm text-neg">{err}</span>}</> : <button className="btn btn-quiet" onClick={onClose}>Back</button>}>
      <div className="rounded-2xl bg-surface p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-semibold">{p.done} of {p.total} lots checked</span><span className="text-[0.86rem] text-ink-2">{p.total - p.done - p.diff >= 0 ? `${c.lines.filter((l) => l.state === "ok").length} match · ` : ""}{p.diff} differ{c.added.length ? ` · ${c.added.length} added` : ""}</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Filter label="Show" value={show} onChange={setShow} options={[{ key: "pending", label: "To check", count: p.total - p.done }, { key: "ok", label: "Present", count: c.lines.filter((l) => l.state === "ok").length }, { key: "diff", label: "Differs", count: p.diff }, { key: "all", label: "All", count: p.total }]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find lot, quality, rack" className="field max-w-xs" />
      </div>
      <div className="mt-4 space-y-2.5">
        {rows.map((ln) => { const lot = lotOf(ln.lotId); return lot ? <LotLine key={ln.lotId} ctx={ctx} lot={lot} ln={ln} can={can} onChange={(x) => setLine(ln.lotId, x)} /> : null; })}
        {!rows.length && <div className="rounded-2xl bg-surface px-4 py-8 text-center text-ink-3">{show === "pending" ? "Every lot is checked. Close the count to correct the stock." : "Nothing here."}</div>}
      </div>
      {c.added.length > 0 && (
        <Section title="Added during this count">
          <ul className="space-y-1.5">{c.added.map((id) => { const l = lotOf(id); return l ? <li key={id} className="rounded-xl bg-accent-soft px-3 py-2 text-[0.88rem]"><b>Lot {l.lotNo}</b> · {l.variety} {l.thicknessMm} mm · {slabCount(l)} slabs · {n0(l.available)} sq ft · {l.location}</li> : null; })}</ul>
        </Section>
      )}
      {confirm && (
        <Drawer open title={`Close ${c.no}?`} sub="This corrects the stock of every lot that differs. It can't be undone in one click; each change shows in the lot's history." onClose={() => setConfirm(false)}
          footer={<><button className="btn btn-primary" onClick={close}>Close and correct</button><button className="btn btn-quiet" onClick={() => setConfirm(false)}>Keep counting</button></>}>
          {p.total - p.done > 0 && <Note tone="warn">{p.total - p.done} lots are not checked yet. They stay as they are.</Note>}
          <ul className="mt-3 space-y-1.5 text-[0.9rem]">
            {diffs.map((l) => { const lot = lotOf(l.lotId); const d = lineDiff(l, lot); return <li key={l.lotId} className="flex justify-between gap-3 rounded-xl bg-surface px-3 py-2"><span><b>Lot {lot?.lotNo}</b> · {l.reason || <span className="text-neg">no reason</span>}</span><span className={`num ${d < 0 ? "text-neg" : "text-accent"}`}>{d > 0 ? "+" : ""}{d} {lot && !lot.pieces && !tracksSlabs(lot) ? "sq ft" : "slabs"}</span></li>; })}
            {!diffs.length && <li className="text-ink-2">Everything checked matches the tool.</li>}
          </ul>
        </Drawer>
      )}
      {add && <AddMissingForm ctx={ctx} countId={countId} by={c.by} onClose={() => setAdd(false)} />}
    </Drawer>
  );
}

/** One lot on the sheet. */
function LotLine({ ctx, lot, ln, can, onChange }: { ctx: Ctx; lot: SlabLot; ln: CountLine; can: boolean; onChange: (x: Partial<CountLine>) => void }) {
  const single = tracksSlabs(lot) && !!ln.seen;
  const stock = single ? lot.slabs!.filter((s) => s.status === "stock") : [];
  const byPieces = !single && lot.pieces > 0;
  const d = lineDiff(ln, lot);
  const extra = single ? Math.max(0, (ln.found ?? ln.seen!.length) - ln.seen!.length) : 0;
  const tone = ln.state === "ok" ? "bg-accent-soft" : ln.state === "diff" ? "bg-warn-soft" : "bg-surface";
  const allHere = () => onChange({ state: "ok", found: undefined, reason: undefined, ...(single ? { seen: stock.map((s) => s.id) } : {}) });
  const differs = () => onChange({ state: "diff", found: single ? ln.seen!.length : byPieces ? ln.expSlabs : ln.expSqft, ...(single && !ln.seen!.length ? { seen: stock.map((s) => s.id), found: stock.length } : {}) });
  const tick = (id: string) => { const seen = ln.seen!.includes(id) ? ln.seen!.filter((x) => x !== id) : [...ln.seen!, id]; onChange({ seen, found: seen.length + extra }); };
  return (
    <div className={`rounded-2xl p-3.5 ${tone}`}>
      <div className="flex flex-wrap items-center gap-3">
        {lot.photos?.[0] ? <img src={fileSrc(lot.photos[0])} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Lot {lot.lotNo} <span className="font-normal text-ink-2">· {lot.variety}</span><Aka names={lotAliases(ctx.root, lot)} /></div>
          <div className="text-[0.82rem] text-ink-2">{lot.thicknessMm} mm {lot.finish} · grade {lot.grade} · <b>{lot.location || "no rack"}</b> · expected {byPieces || single ? `${ln.expSlabs} slabs · ` : ""}{n0(ln.expSqft)} sq ft</div>
        </div>
        {can && <div className="flex gap-1.5">
          <button type="button" className={`btn btn-sm ${ln.state === "ok" ? "btn-primary" : "btn-quiet"}`} onClick={allHere}><Check size={14} />All here</button>
          <button type="button" className={`btn btn-sm ${ln.state === "diff" ? "btn-primary" : "btn-quiet"}`} onClick={differs}><X size={14} />Differs</button>
        </div>}
        {!can && <Badge tone={ln.state === "ok" ? "good" : ln.state === "diff" ? "warn" : "plain"}>{ln.state === "ok" ? "Present" : ln.state === "diff" ? `${d > 0 ? "+" : ""}${d}` : "Not checked"}</Badge>}
      </div>
      {ln.state === "diff" && (
        <div className="mt-3 space-y-3 border-t border-black/5 pt-3">
          {single && (
            <div>
              <div className="mb-1.5 text-[0.8rem] text-ink-2">Tick each slab you can see ({ln.seen!.length} of {stock.length} ticked)</div>
              <div className="flex flex-wrap gap-1.5">{stock.map((s) => <button key={s.id} type="button" disabled={!can} onClick={() => tick(s.id)} className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={ln.seen!.includes(s.id)}>{s.no.split("/").pop()}</button>)}</div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {single
              ? <F label="Extra slabs found" hint="Slabs of this lot in the yard but not in the tool"><NumIn value={extra} onChange={(v) => can && onChange({ found: ln.seen!.length + Math.max(0, Math.round(v)) })} /></F>
              : <F label={byPieces ? "Slabs found *" : "Sq ft found *"}><NumIn value={ln.found ?? 0} onChange={(v) => can && onChange({ found: byPieces ? Math.max(0, Math.round(v)) : v })} suffix={byPieces ? "slabs" : "sq ft"} /></F>}
            <F label="Reason *" span={2}><Sel value={ln.reason ?? ""} onChange={(v) => can && onChange({ reason: v })} placeholder="Why does it differ?" options={REASONS.map((r) => ({ v: r, l: r }))} /></F>
            <F label="Note" span={3}><TextIn value={ln.note ?? ""} onChange={(v) => can && onChange({ note: v })} placeholder="Two slabs leaning behind rack B4" /></F>
          </div>
          <div className={`text-[0.86rem] font-medium ${d < 0 ? "text-neg" : d > 0 ? "text-accent" : "text-ink-2"}`}>{d === 0 ? "Matches after all" : `${d > 0 ? `${d} more` : `${-d} short`} ${byPieces || single ? "slabs" : "sq ft"} than the tool`}</div>
        </div>
      )}
    </div>
  );
}

/** Stock found in the yard that the tool does not have: becomes a new lot, with the reason and who found it. */
export function AddMissingForm({ ctx, countId, by: who, onClose }: { ctx: Ctx; countId?: string; by?: string; onClose: () => void }) {
  const C = ctx.costs;
  const [dimU, setDimU] = useDimUnit();
  const [f, setF] = useState({ lotNo: nextLotNo(ctx.root), variety: "", aliases: undefined as string[] | undefined, stoneType: "marble" as StoneType, thicknessMm: 18, finish: "Polished", grade: "A" as Grade, slabs: 0, l: 0, w: 0, sqft: 0, location: "", site: (ctx.mods.depot || ctx.mods.trading ? "depot" : "unit") as SlabLot["site"], costPerSqft: 0, blockId: "", reason: "", by: who ?? ctx.me?.name ?? "", photos: [] as string[] });
  const [err, setErr] = useState("");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => {
    const n = { ...x, [k]: v };
    if ((k === "l" || k === "w" || k === "slabs") && n.l && n.w) n.sqft = r2(slabArea(n.l, n.w) * n.slabs);
    return n;
  });
  const quals = useMemo(() => qualities(ctx.db), [ctx.db]);
  const save = () => {
    if (!f.lotNo.trim()) return setErr("Enter a lot no.");
    if (ctx.db.lots.some((l) => l.lotNo.trim().toUpperCase() === f.lotNo.trim().toUpperCase())) return setErr(`Lot ${f.lotNo} already exists. Use Adjust stock on that lot instead.`);
    if (!f.variety.trim()) return setErr("Enter the quality.");
    if (!(f.thicknessMm > 0)) return setErr("Enter the thickness.");
    if (!(f.slabs > 0)) return setErr("Enter the number of slabs.");
    if (!(f.sqft > 0)) return setErr("Enter the slab size or the total sq ft.");
    if (!f.reason) return setErr("Pick why it was not in the tool.");
    if (!f.by.trim()) return setErr("Enter who found it.");
    const id = uid();
    const lot: SlabLot = {
      id, lotNo: f.lotNo.trim().toUpperCase(), blockId: f.blockId, shipmentId: "", variety: f.variety.trim(), aliases: cleanAliases(f.aliases, f.variety), stoneType: f.stoneType, thicknessMm: f.thicknessMm, finish: f.finish, grade: f.grade,
      pieces: f.slabs, sqft: f.sqft, available: f.sqft, cost: Math.round(f.costPerSqft * f.sqft), listRate: 0, site: f.site, location: f.location.trim(), createdAt: today(), source: "own", photos: f.photos,
      note: "Found on a stock count; was not in the tool",
      adjust: [{ id: uid(), date: today(), slabs: f.slabs, sqft: f.sqft, reason: f.reason, by: f.by.trim(), ...(countId ? { countId } : {}) }],
    };
    ctx.update((d) => {
      d.lots.push(lot);
      if (countId) { const c = (d.counts ?? []).find((x) => x.id === countId); if (c) c.added.push(id); }
    });
    ctx.say(`Lot ${lot.lotNo} added to stock`, "good");
    onClose();
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const urls: string[] = [];
    for (const x of Array.from(files).slice(0, 4)) { try { urls.push(await readPhoto(x)); } catch {} }
    setF((x) => ({ ...x, photos: [...x.photos, ...urls].slice(0, 6) }));
  };
  return (
    <Drawer open wide title="Add missing stock" sub="Slabs in the yard that the tool does not have. They go into stock as a new lot." onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}><PackagePlus size={15} />Add to stock</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <Section title="Slabs" aside={<DimUnitPick unit={dimU} onChange={setDimU} />}>
        <Grid cols={3}>
          <F label="Lot no. *"><TextIn value={f.lotNo} onChange={(v) => set("lotNo", v)} upper /></F>
          <F label="Quality (actual name) *" span={2}><TextIn value={f.variety} onChange={(v) => set("variety", v)} list="miss-quals" placeholder="Morwad White" /><datalist id="miss-quals">{quals.map((x) => <option key={x} value={x} />)}</datalist></F>
          <AliasField value={f.aliases} onChange={(v) => setF((x) => ({ ...x, aliases: v }))} actual={f.variety} known={knownAliases(ctx.root, f.variety)} />
          <F label="Stone"><Sel value={f.stoneType} onChange={(v) => set("stoneType", v as StoneType)} options={["marble", "granite", "sandstone", "quartzite", "onyx", "other"].map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          <F label="Thickness *"><NumIn value={f.thicknessMm} onChange={(v) => set("thicknessMm", v)} suffix="mm" /></F>
          <F label="Finish *"><Sel value={f.finish} onChange={(v) => set("finish", v)} options={FINISHES.map((v) => ({ v, l: v }))} /></F>
          <F label="Grade"><Sel value={f.grade} onChange={(v) => set("grade", v as Grade)} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
          <F label="Slabs *"><NumIn value={f.slabs} onChange={(v) => set("slabs", Math.max(0, Math.round(v)))} /></F>
          <F label="Block it came from" hint="If known"><Sel value={f.blockId} onChange={(v) => set("blockId", v)} placeholder="Not known" options={ctx.db.blocks.filter((b) => b.status === "processed" || b.status === "processing").map((b) => ({ v: b.id, l: `${b.no} · ${b.variety}` }))} /></F>
          <F label="Average length"><DimIn value={f.l} onChange={(v) => set("l", v)} unit={dimU} /></F>
          <F label="Average height"><DimIn value={f.w} onChange={(v) => set("w", v)} unit={dimU} /></F>
          <F label="Total sq ft *" hint={f.l && f.w ? `${n2(slabArea(f.l, f.w))} sq ft per slab` : "From the size, or as measured"}><NumIn value={f.sqft} onChange={(v) => set("sqft", v)} suffix="sq ft" /></F>
          <F label="Rack / A-frame"><TextIn value={f.location} onChange={(v) => set("location", v)} /></F>
          {ctx.mods.processing && (ctx.mods.depot || ctx.mods.trading) && <F label="At"><Sel value={f.site} onChange={(v) => set("site", v as SlabLot["site"])} options={[{ v: "depot", l: "Depot" }, { v: "unit", l: "Unit" }]} /></F>}
          {C && <F label="Cost per sq ft" hint="Leave 0 if not known"><NumIn value={f.costPerSqft} onChange={(v) => set("costPerSqft", v)} suffix="₹/sq ft" /></F>}
        </Grid>
      </Section>
      <Section title="Why it was missing">
        <Grid>
          <F label="Reason *"><Sel value={f.reason} onChange={(v) => set("reason", v)} placeholder="Pick one" options={REASONS.map((r) => ({ v: r, l: r }))} /></F>
          <F label="Found by *"><TextIn value={f.by} onChange={(v) => set("by", v)} /></F>
        </Grid>
      </Section>
      <Section title="Photos">
        <PhotoRow photos={f.photos} onAdd={addPhotos} onRemove={(i) => setF((x) => ({ ...x, photos: x.photos.filter((_, j) => j !== i) }))} />
      </Section>
      {C && f.costPerSqft > 0 && <p className="mt-3 text-[0.82rem] text-ink-3">Stock value added: {rs(f.costPerSqft * f.sqft)} at {rs2(f.costPerSqft)}/sq ft.</p>}
    </Drawer>
  );
}

export function PhotoRow({ photos, onAdd, onRemove, max = 6 }: { photos: string[]; onAdd: (f: FileList | null) => void; onRemove: (i: number) => void; max?: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((p, i) => (
        <div key={i} className="relative h-20 w-24 overflow-hidden rounded-xl bg-surface-2">
          <img src={fileSrc(p)} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
          <button type="button" className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white" aria-label="Remove photo" onClick={() => onRemove(i)}><X size={12} /></button>
        </div>
      ))}
      {photos.length < max && (
        <label className="grid h-20 w-24 cursor-pointer place-items-center rounded-xl bg-surface-2 text-ink-2 transition-colors hover:bg-surface-3">
          <span className="flex flex-col items-center gap-1 text-xs"><Camera size={18} />Add</span>
          <input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => onAdd(e.target.files)} />
        </label>
      )}
    </div>
  );
}

/** Correct one lot's stock up or down, with the reason and who counted. */
export function AdjustForm({ ctx, lot, onClose }: { ctx: Ctx; lot: SlabLot; onClose: () => void }) {
  const single = tracksSlabs(lot);
  const byPieces = single || lot.pieces > 0;
  const [dir, setDir] = useState<"up" | "down">("up");
  const [n, setN] = useState(0);
  const [pick, setPick] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [by, setBy] = useState(ctx.me?.name ?? "");
  const [date, setDate] = useState(today());
  const [err, setErr] = useState("");
  const stock = single ? lot.slabs!.filter((s) => s.status === "stock") : [];
  const have = slabCount(lot);
  const qty = dir === "down" && single && pick.length ? pick.length : n;
  const save = () => {
    if (!(qty > 0)) return setErr(byPieces ? "Enter how many slabs." : "Enter the sq ft.");
    if (dir === "down" && byPieces && qty > have) return setErr(`The lot has only ${have} slabs in stock.`);
    if (!reason) return setErr("Pick the reason.");
    if (!by.trim()) return setErr("Enter who counted.");
    ctx.update((d) => {
      const l = d.lots.find((x) => x.id === lot.id);
      if (l) adjustLot(l, dir === "up" ? qty : -qty, { date, reason: note.trim() ? `${reason} · ${note.trim()}` : reason, by: by.trim(), missingIds: dir === "down" && pick.length ? pick : undefined });
    });
    ctx.say(`Lot ${lot.lotNo}: ${dir === "up" ? "+" : "−"}${qty} ${byPieces ? "slabs" : "sq ft"}`, "good");
    onClose();
  };
  return (
    <Drawer open title={`Adjust stock · lot ${lot.lotNo}`} sub={`The tool has ${byPieces ? `${have} slabs · ` : ""}${n0(lot.available)} sq ft in stock.`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}><SlidersHorizontal size={15} />Save adjustment</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <Grid>
        <F label="Change *" span={2} box><Seg value={dir} onChange={(v) => { setDir(v); setPick([]); }} tabs={[{ key: "up", label: "More in the yard (add)" }, { key: "down", label: "Less in the yard (remove)" }]} /></F>
        <F label={byPieces ? "Slabs *" : "Sq ft *"} hint={dir === "up" && single ? "Added at this lot's average slab size" : undefined}><NumIn value={qty} onChange={(v) => { setPick([]); setN(byPieces ? Math.max(0, Math.round(v)) : v); }} suffix={byPieces ? "slabs" : "sq ft"} /></F>
        <F label="Date *"><TextIn type="date" value={date} onChange={setDate} /></F>
        {dir === "down" && single && <F label="Which slabs are missing?" span={2} hint="Optional. Otherwise the last slabs of the lot are marked missing." box><div className="flex flex-wrap gap-1.5">{stock.map((s) => <button key={s.id} type="button" className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={pick.includes(s.id)} onClick={() => setPick((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>{s.no.split("/").pop()}</button>)}</div></F>}
        <F label="Reason *"><Sel value={reason} onChange={setReason} placeholder="Why was it not recorded?" options={REASONS.map((r) => ({ v: r, l: r }))} /></F>
        <F label="Who counted *"><TextIn value={by} onChange={setBy} /></F>
        <F label="Note" span={2}><TextIn value={note} onChange={setNote} placeholder="Found two slabs behind rack B4" /></F>
      </Grid>
      {(lot.adjust ?? []).length > 0 && (
        <Section title="Earlier adjustments">
          <ul className="space-y-1.5 text-[0.86rem]">{[...lot.adjust!].reverse().map((a) => <li key={a.id} className="flex justify-between gap-3 rounded-xl bg-surface px-3 py-2"><span>{dmy(a.date)} · {a.reason} · <span className="text-ink-3">{a.by}</span></span><span className={`num ${a.slabs < 0 || a.sqft < 0 ? "text-neg" : "text-accent"}`}>{a.slabs ? `${a.slabs > 0 ? "+" : ""}${a.slabs} slabs` : `${a.sqft > 0 ? "+" : ""}${n0(a.sqft)} sq ft`}</span></li>)}</ul>
        </Section>
      )}
    </Drawer>
  );
}
