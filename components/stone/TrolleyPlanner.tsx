"use client";
import { useMemo, useState } from "react";
import { Pencil, Plus, Printer, Search, Truck, X } from "lucide-react";
import { n0, n2, uid, nt } from "@/lib/stone/calc";
import { whereIs } from "@/lib/stone/godowns";
import { blockTonnes, cannotLoad, newTrolley, plan, WHY_LABEL, type Load, type LoadBlock, type Plan, type Trolley, type TrolleyKind } from "@/lib/stone/trolley";
import type { Ctx } from "./StoneApp";
import { Badge, DelButton, DimIn, DimUnitPick, Drawer, Empty, F, Note, NumIn, Seg, Sel, Stat, TextIn, dimText, useDimUnit, type DimUnit } from "./ui";

type Row = LoadBlock & { variety: string; aliases?: string[]; where: string; from: "stock" | "job" | "typed"; weighed: boolean };
/** Three sizes written once with their unit: "223 × 146 × 123 cm". */
const triple = (l: number, w: number, h: number, u: DimUnit) => `${[l, w].map((x) => dimText(x, u).replace(/ (cm|in|ft)$/, "")).join(" × ")} × ${dimText(h, u)}`;
const KIND_LABEL: Record<TrolleyKind, string> = { saw: "Saw / cutter trolley", truck: "Truck or trailer" };
const COLORS = ["#c7b9a6", "#b9c7bd", "#c9bfd6", "#d8c3a5", "#b7c4d3", "#d6b8b8", "#c4cfa9", "#d3cbb4"];

/**
 * Trolley planner: enter the trolley's size and limits once, pick the blocks, and see how many trolleys it takes
 * and where each block goes, each trolley as full as it can be. For saw trolleys in the unit and for trucks that
 * take blocks to a job worker.
 */
export default function TrolleyPlanner({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const S = db.settings;
  const [u, setU] = useDimUnit();
  const saved = S.trolleys ?? [];
  const canSave = ctx.edit("settings");
  const [form, setForm] = useState<Trolley | null>(null);
  const [trId, setTrId] = useState<string>(saved[0]?.id ?? "");
  const [temp, setTemp] = useState<Trolley | null>(saved.length ? null : { ...newTrolley("temp"), name: "This trolley" });
  const tr: Trolley | undefined = trId === "temp" ? temp ?? undefined : saved.find((t) => t.id === trId) ?? (temp && !saved.length ? temp : undefined);

  // Blocks that can be loaded: our blocks still held as blocks, and customers' blocks waiting at the unit.
  const density = S.density || 2.7;
  const stockRows: Row[] = useMemo(() => [
    ...db.blocks.filter((b) => b.status === "godown" || b.status === "at_mine").map((b): Row => ({
      id: b.id, no: b.no, l: b.l, w: b.w, h: b.h, t: blockTonnes(b, density), variety: b.variety, aliases: b.aliases, where: whereIs(b), from: "stock", weighed: !!(b.tonnes || b.billedTonnes),
    })),
    ...(db.jobwork ?? []).filter((o) => !o.closed).flatMap((o) => o.blocks.filter((b) => b.status === "in_yard" || b.status === "expected").map((b): Row => ({
      id: b.id, no: b.no, l: b.l, w: b.w, h: b.h, t: blockTonnes(b, density), variety: b.variety, aliases: b.aliases, where: `Job work ${o.no}${b.status === "expected" ? " · expected" : ""}`, from: "job", weighed: !!b.tonnes,
    }))),
  ], [db, density]);
  const [typed, setTyped] = useState<Row[]>([]);
  const rows = [...stockRows, ...typed];
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [turn, setTurn] = useState(true);
  const [band, setBand] = useState(15);
  const [res, setRes] = useState<{ plan: Plan; tr: Trolley } | null>(null);

  const show = rows.filter((r) => !q || `${r.no} ${r.variety} ${(r.aliases ?? []).join(" ")} ${r.where}`.toLowerCase().includes(q.toLowerCase()));
  const chosen = rows.filter((r) => picked.has(r.id));
  const toggle = (id: string) => { setPicked((p) => { const x = new Set(p); if (x.has(id)) x.delete(id); else x.add(id); return x; }); setRes(null); };

  const saveTrolley = (t: Trolley) => {
    if (!t.name.trim()) { ctx.say("Give the trolley a name", "neg"); return; }
    if (!(t.l > 0 && t.w > 0)) { ctx.say("Enter the trolley's floor length and width", "neg"); return; }
    if (t.id === "temp") { setTemp(t); setTrId("temp"); setForm(null); setRes(null); return; }
    ctx.update((d) => {
      const list = d.settings.trolleys ?? [];
      const i = list.findIndex((x) => x.id === t.id);
      d.settings.trolleys = i >= 0 ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t];
    });
    setTrId(t.id); setForm(null); setRes(null);
    if (trId !== "temp") setTemp(null); // the starting size is no longer needed once a real trolley is saved
    ctx.say(`Trolley ${t.name} saved`, "good");
  };
  const delTrolley = (t: Trolley) => {
    ctx.update((d) => { d.settings.trolleys = (d.settings.trolleys ?? []).filter((x) => x.id !== t.id); });
    if (trId === t.id) setTrId(""); setForm(null); setRes(null);
  };

  const run = () => {
    if (!tr) return;
    if (!chosen.length) { ctx.say("Pick the blocks to load", "neg"); return; }
    setRes({ plan: plan(tr, chosen, { turn, band: tr.kind === "saw" ? band : 0 }), tr });
  };

  const trOptions = [...saved.map((t) => ({ v: t.id, l: `${t.name} · ${dimText(t.l, u)} × ${dimText(t.w, u)}` })), ...(temp ? [{ v: "temp", l: `${temp.name || "This trolley"} (not saved)` }] : [])];

  return (
    <div className="space-y-6">
      <p className="max-w-[70ch] text-ink-2">
        Enter each trolley&apos;s floor size and limits once. Pick the blocks, and Sankhya OS works out how many trolleys they need and where each
        block goes, so every trolley carries as much as it can. Blocks are never stacked.
      </p>

      <section className="rounded-2xl bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[1.05rem] font-semibold">Trolleys</h2>
          <span className="ml-auto"><DimUnitPick unit={u} onChange={setU} /></span>
        </div>
        {saved.length === 0 && !temp && <p className="mt-2 text-sm text-ink-2">No trolleys yet.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[...saved, ...(temp ? [temp] : [])].map((t) => {
            const on = (tr?.id ?? "") === t.id;
            return (
              <div key={t.id} className={`rounded-xl border p-3 transition-colors ${on ? "border-accent bg-accent-soft" : "border-surface-3 bg-ground"}`}>
                <button className="w-full text-left" onClick={() => { setTrId(t.id); setRes(null); }}>
                  <div className="flex items-center gap-2"><Truck size={16} className="text-ink-3" /><span className="font-medium">{t.name || "This trolley"}</span>{t.id === "temp" && <Badge>Not saved</Badge>}</div>
                  <div className="mt-1 text-[0.82rem] text-ink-2">{KIND_LABEL[t.kind]}</div>
                  <div className="num mt-1 text-[0.82rem] text-ink-3">
                    {dimText(t.l, u)} × {dimText(t.w, u)} floor
                    {t.maxH ? ` · up to ${dimText(t.maxH, u)} high` : ""}
                    {t.maxT ? ` · ${nt(t.maxT)} t` : ""}
                    {t.gap ? ` · gap ${dimText(t.gap, u)}` : ""}
                  </div>
                </button>
                {(canSave || t.id === "temp") && <button className="btn btn-quiet btn-sm mt-2 !px-2" onClick={() => setForm(t)}><Pencil size={13} />Edit</button>}
              </div>
            );
          })}
        </div>
        <div data-tour="trolleys" className="mt-3 flex w-fit flex-wrap gap-2">
          {canSave && <button className="btn btn-quiet btn-sm" onClick={() => setForm({ ...newTrolley(uid()), name: "" })}><Plus size={15} />Add trolley</button>}
          {!canSave && !temp && <button className="btn btn-quiet btn-sm" onClick={() => setForm({ ...newTrolley("temp"), name: "This trolley" })}><Plus size={15} />Enter a trolley size</button>}
          {!canSave && <span className="self-center text-[0.8rem] text-ink-3">Only people who can change Settings save trolleys for everyone. A size entered here is used for this plan only.</span>}
        </div>
      </section>

      <section className="rounded-2xl bg-surface p-4 sm:p-5">
        <div data-tour="blocks" className="flex flex-wrap items-center gap-2">
          <h2 className="text-[1.05rem] font-semibold">Blocks to load</h2>
          <span className="text-sm text-ink-3">{chosen.length} picked · {n2(chosen.reduce((s, r) => s + r.t, 0))} t</span>
          <div className="relative ml-auto w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="field !pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search block, quality, godown" />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-ink-2">No blocks in stock with a size. Add a block by size below.</p>
        ) : (
          <div className="scroll-thin mt-3 max-h-[360px] overflow-auto rounded-xl border border-surface-2">
            <table className="w-full text-[0.86rem]">
              <thead className="sticky top-0 bg-surface-2/95 text-left text-ink-3">
                <tr>
                  <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Pick all shown" checked={show.length > 0 && show.every((r) => picked.has(r.id))} onChange={(e) => { setPicked((p) => { const x = new Set(p); show.forEach((r) => (e.target.checked ? x.add(r.id) : x.delete(r.id))); return x; }); setRes(null); }} /></th>
                  <th className="px-2 py-2 font-medium">Block</th>
                  <th className="px-2 py-2 text-right font-medium">L × W × H</th>
                  <th className="px-2 py-2 text-right font-medium">Weight</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Where</th>
                </tr>
              </thead>
              <tbody>
                {show.map((r) => {
                  const why = tr ? cannotLoad(tr, r, turn) : null;
                  return (
                    <tr key={r.id} className="border-t border-surface-2 hover:bg-ground/60">
                      <td className="px-3 py-1.5"><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Pick block ${r.no}`} /></td>
                      <td className="px-2 py-1.5"><div className="font-medium">{r.no}</div><div className="text-[0.78rem] text-ink-3">{r.variety}<span className="sm:hidden"> · {r.where}</span>{why ? <span className="ml-1 text-warn">· {WHY_LABEL[why]}</span> : null}</div></td>
                      <td className="num px-2 py-1.5 text-right">{r.l && r.w && r.h ? triple(r.l, r.w, r.h, u) : <span className="text-warn">No size</span>}</td>
                      <td className="num px-2 py-1.5 text-right">{nt(r.t)} t{!r.weighed && <div className="text-[0.72rem] text-ink-3">from size</div>}</td>
                      <td className="hidden px-3 py-1.5 text-ink-2 sm:table-cell">{r.where}{r.from === "typed" && <button className="ml-2 text-ink-3 hover:text-neg" aria-label="Remove" onClick={() => { setTyped((x) => x.filter((y) => y.id !== r.id)); setPicked((p) => { const x = new Set(p); x.delete(r.id); return x; }); setRes(null); }}><X size={13} /></button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <TypedBlock unit={u} density={density} count={typed.length} onAdd={(r) => { setTyped((x) => [...x, r]); setPicked((p) => new Set([...p, r.id])); setRes(null); }} />

        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-surface-2 pt-4">
          <div className="w-full sm:w-72"><F label="Trolley"><Sel value={tr?.id ?? ""} onChange={(v) => { setTrId(v); setRes(null); }} options={trOptions} placeholder="Pick a trolley" /></F></div>
          <label className="inline-flex items-center gap-2 pb-2.5 text-sm text-ink-2"><input type="checkbox" checked={turn} onChange={(e) => { setTurn(e.target.checked); setRes(null); }} />Blocks may be turned on the floor</label>
          {tr?.kind === "saw" && (
            <div className="w-48" title="The saw travels to the tallest block, so blocks of a similar height go together"><F label="Keep block heights within"><NumIn value={band} onChange={(v) => { setBand(v); setRes(null); }} suffix="cm" /></F></div>
          )}
          <button data-tour="run" className="btn btn-primary mb-0.5" disabled={!tr || !chosen.length} onClick={run}><Truck size={16} />Plan the loading</button>
        </div>
        {!tr && <p className="mt-2 text-sm text-warn">Add or pick a trolley first.</p>}
      </section>

      {res && <Result res={res} unit={u} rows={rows} />}

      {form && (
        <Drawer open title={form.id === "temp" ? "Trolley size" : saved.some((t) => t.id === form.id) ? `Edit ${form.name}` : "Add trolley"} sub="Usable floor, inside the side posts or stakes" onClose={() => setForm(null)}
          footer={<>
            <button className="btn btn-primary" onClick={() => saveTrolley(form)}>{form.id === "temp" ? "Use this size" : "Save trolley"}</button>
            <button className="btn btn-quiet" onClick={() => setForm(null)}>Cancel</button>
            {saved.some((t) => t.id === form.id) && <DelButton onYes={() => delTrolley(form)} />}
          </>}>
          <TrolleyForm t={form} onChange={setForm} unit={u} onUnit={setU} />
        </Drawer>
      )}
    </div>
  );
}

function TrolleyForm({ t, onChange, unit, onUnit }: { t: Trolley; onChange: (t: Trolley) => void; unit: DimUnit; onUnit: (u: DimUnit) => void }) {
  const set = <K extends keyof Trolley>(k: K, v: Trolley[K]) => onChange({ ...t, [k]: v });
  return (
    <div className="space-y-4">
      <F label="Name *"><TextIn value={t.name} onChange={(v) => set("name", v)} placeholder="Gang saw 1 trolley, Tata 3118, trailer" /></F>
      <F label="Kind" box>
        <Seg tabs={(Object.keys(KIND_LABEL) as TrolleyKind[]).map((k) => ({ key: k, label: KIND_LABEL[k] }))} value={t.kind} onChange={(k) => onChange({ ...t, kind: k })} />
      </F>
      <div className="flex items-center gap-2"><span className="text-[0.82rem] font-medium text-ink-2">Size</span><span className="ml-auto"><DimUnitPick unit={unit} onChange={onUnit} /></span></div>
      <div className="grid grid-cols-2 gap-3">
        <F label="Floor length *"><DimIn unit={unit} value={t.l} onChange={(v) => set("l", v)} /></F>
        <F label="Floor width *"><DimIn unit={unit} value={t.w} onChange={(v) => set("w", v)} /></F>
        <F label="Tallest block it takes" hint={t.kind === "saw" ? "Saw clearance. Empty = no limit" : "Height limit on the road. Empty = no limit"}><DimIn unit={unit} value={t.maxH} onChange={(v) => set("maxH", v)} /></F>
        <F label="Most weight it carries" hint="Empty = no limit"><NumIn value={t.maxT} onChange={(v) => set("maxT", v)} suffix="t" /></F>
        <F label="Gap between blocks" hint="For spacers, wedges and room to work"><DimIn unit={unit} value={t.gap} onChange={(v) => set("gap", v)} /></F>
      </div>
      <F label="Note"><TextIn value={t.note ?? ""} onChange={(v) => set("note", v)} placeholder="Which saw, which transporter" /></F>
    </div>
  );
}

function TypedBlock({ unit, density, onAdd, count }: { unit: DimUnit; density: number; onAdd: (r: Row) => void; count: number }) {
  const [open, setOpen] = useState(false);
  const [b, setB] = useState({ no: "", l: 0, w: 0, h: 0, t: 0 });
  if (!open) return <button className="btn btn-quiet btn-sm mt-3" onClick={() => setOpen(true)}><Plus size={15} />Add a block by size</button>;
  const t = b.t || Math.round(((b.l * b.w * b.h) / 1e6) * density * 100) / 100;
  return (
    <div className="mt-3 grid gap-2 rounded-xl bg-ground p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] sm:items-end">
      <F label="Block no."><TextIn value={b.no} onChange={(v) => setB({ ...b, no: v })} upper placeholder="Optional" /></F>
      <F label="Length"><DimIn unit={unit} value={b.l} onChange={(v) => setB({ ...b, l: v })} /></F>
      <F label="Width"><DimIn unit={unit} value={b.w} onChange={(v) => setB({ ...b, w: v })} /></F>
      <F label="Height"><DimIn unit={unit} value={b.h} onChange={(v) => setB({ ...b, h: v })} /></F>
      <F label="Weight" hint={b.t ? undefined : t ? `${nt(t)} t from size` : undefined}><NumIn value={b.t} onChange={(v) => setB({ ...b, t: v })} suffix="t" /></F>
      <div className="flex gap-2 pb-0.5">
        <button className="btn btn-primary btn-sm" disabled={!(b.l > 0 && b.w > 0 && b.h > 0)} onClick={() => { const id = `typed-${uid()}`; onAdd({ id, no: b.no || `New ${count + 1}`, l: b.l, w: b.w, h: b.h, t, variety: "Entered by size", where: "Entered here", from: "typed", weighed: !!b.t }); setB({ no: "", l: 0, w: 0, h: 0, t: 0 }); }}>Add</button>
        <button className="btn btn-quiet btn-sm !px-2" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
      </div>
    </div>
  );
}

function Result({ res, unit, rows }: { res: { plan: Plan; tr: Trolley }; unit: DimUnit; rows: Row[] }) {
  const { plan: p, tr } = res;
  const placed = p.loads.reduce((s, l) => s + l.placed.length, 0);
  const avgFloor = p.loads.length ? p.loads.reduce((s, l) => s + l.floorPct, 0) / p.loads.length : 0;
  const avgLoad = p.loads.length && tr.maxT ? p.loads.reduce((s, l) => s + l.loadPct, 0) / p.loads.length : 0;
  const variety = (id: string) => rows.find((r) => r.id === id)?.variety ?? "";
  return (
    <section className="print-area space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[1.05rem] font-semibold">Loading plan · {tr.name || "trolley"}</h2>
        <button className="btn btn-quiet btn-sm no-print ml-auto" onClick={() => window.print()}><Printer size={15} />Print</button>
      </div>
      <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
        <Stat label="Trolleys needed" value={n0(p.loads.length)} sub={p.atLeast && p.loads.length > p.atLeast ? `No plan can use fewer than ${p.atLeast}` : p.loads.length ? "The fewest possible" : undefined} />
        <Stat label="Blocks loaded" value={`${n0(placed)} of ${n0(placed + p.left.length)}`} tone={p.left.length ? "warn" : undefined} sub={p.left.length ? `${p.left.length} cannot go on this trolley` : undefined} />
        <Stat label="Floor used" value={`${n0(avgFloor)}%`} sub="Average per trolley" />
        <Stat label="Weight used" value={tr.maxT ? `${n0(avgLoad)}%` : "No limit set"} sub={tr.maxT ? `of ${n2(tr.maxT)} t, average` : undefined} />
      </div>
      {p.left.length > 0 && (
        <Note tone="warn">
          <b>Not loaded:</b> {p.left.map((x) => `${x.block.no} (${WHY_LABEL[x.why].toLowerCase()})`).join(", ")}.
        </Note>
      )}
      {p.loads.length === 0 && <Empty title="Nothing could be loaded">Every block picked is too big, too tall or too heavy for this trolley.</Empty>}
      <div className="grid gap-4 lg:grid-cols-2">
        {p.loads.map((l, i) => <LoadCard key={i} n={i + 1} load={l} tr={tr} unit={unit} variety={variety} />)}
      </div>
    </section>
  );
}

function LoadCard({ n, load, tr, unit, variety }: { n: number; load: Load; tr: Trolley; unit: DimUnit; variety: (id: string) => string }) {
  const W = 520;
  const k = W / tr.l;
  const H = Math.max(40, tr.w * k);
  return (
    <div className="rounded-2xl bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-semibold">Trolley {n}</span>
        <span className="text-sm text-ink-2">{load.placed.length} blocks · floor {n0(load.floorPct)}%{tr.maxT ? ` · ${nt(load.tonnes)} of ${nt(tr.maxT)} t` : ` · ${nt(load.tonnes)} t`}</span>
        {tr.kind === "saw" && load.placed.length > 1 && <span className="text-sm text-ink-3">heights {dimText(load.hMin, unit)}–{dimText(load.hMax, unit)}</span>}
      </div>
      <svg viewBox={`-14 -6 ${W + 20} ${H + 26}`} className="mt-3 h-auto w-full" role="img" aria-label={`Top view of trolley ${n}`}>
        <rect x={0} y={0} width={W} height={H} rx={3} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.4} />
        <text x={W / 2} y={H + 16} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.6}>{dimText(tr.l, unit)} · front of trolley on the left</text>
        <text x={-6} y={H / 2} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.6} transform={`rotate(-90 -6 ${H / 2})`}>{dimText(tr.w, unit)}</text>
        {load.placed.map((b, i) => {
          const x = b.x * k, y = b.y * k, w = b.l * k, h = b.w * k;
          const small = w < 72 || h < 30;
          return (
            <g key={b.id}>
              <rect x={x} y={y} width={w} height={h} rx={2} fill={COLORS[i % COLORS.length]} stroke="#3b342c" strokeOpacity={0.6} strokeWidth={1} />
              <text x={x + w / 2} y={y + h / 2 - (small ? 0 : 5)} textAnchor="middle" dominantBaseline="middle" fontSize={small ? 9 : 12} fontWeight={600} fill="#1d1a16">{b.no}</text>
              {!small && w >= 84 && <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" dominantBaseline="middle" fontSize={9.5} fill="#1d1a16" opacity={0.75}>{nt(b.t)} t{b.turned ? " · turned" : ""}</text>}
            </g>
          );
        })}
      </svg>
      <table className="mt-3 w-full text-[0.82rem]">
        <tbody>
          {load.placed.map((b) => (
            <tr key={b.id} className="border-t border-surface-2">
              <td className="py-1 pr-2 font-medium">{b.no}</td>
              <td className="py-1 pr-2 text-ink-3">{variety(b.id)}</td>
              <td className="num py-1 pr-2 text-right">{triple(b.l, b.w, b.h, unit)}</td>
              <td className="num py-1 text-right">{nt(b.t)} t</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
