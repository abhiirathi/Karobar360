"use client";
import { useMemo, useState } from "react";
import { Plus, Settings2, TrendingDown, TrendingUp, Wrench } from "lucide-react";
import { dmy, n0, n2, rs, today, uid } from "@/lib/stone/calc";
import { cut, DEFAULT_CUT } from "@/lib/stone/cutplan";
import { DEFAULT_KERF, LOW_PCT, machinesOf, maxSqftOf, operatorsOf, type Machine, type Run } from "@/lib/stone/machines";
import type { MachineInfo, SawRun, StoneType } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { Badge, DelButton, DimIn, DimUnitPick, Drawer, F, Filter, Note, NumIn, Sel, Stat, Table, TextIn, useDimUnit, type Col } from "./ui";

const SQCM_PER_SQFT = 929.0304;
const STONES: StoneType[] = ["marble", "granite", "sandstone", "quartzite", "onyx", "other"];

type Range = "30" | "60" | "90" | "all";
const RANGES: { key: Range; label: string }[] = [{ key: "30", label: "Last 30 days" }, { key: "60", label: "Last 60 days" }, { key: "90", label: "Last 90 days" }, { key: "all", label: "All time" }];
const since = (r: Range) => { if (r === "all") return ""; const d = new Date(); d.setDate(d.getDate() - Number(r)); return d.toISOString().slice(0, 10); };
const pctTxt = (p: number) => `${p >= 100 ? "+" : "−"}${Math.abs(Math.round(p - 100))}%`;

/**
 * Manufacturing unit → Manufacturing efficiency: what each saw gets out of a tonne of block, run by run, against its own normal.
 * A machine giving less than it used to is flagged with the sq ft and the money it is losing, so the owner can check
 * its blades, wire and tension, or who is running it.
 */
export default function Efficiency({ ctx }: { ctx: Ctx }) {
  const C = ctx.costs;
  const [range, setRange] = useState<Range>("60");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<SawRun | "new" | null>(null);
  const [setup, setSetup] = useState(false);
  const canRun = ctx.edit("processing");
  const canSet = ctx.edit("settings");
  const from = since(range);
  const ms = useMemo(() => machinesOf(ctx.db, from), [ctx.db, from]);
  const runsIn = ms.flatMap((m) => m.runs.filter((r) => !from || r.date >= from));
  const lostSqft = ms.reduce((a, m) => a + m.lostSqft, 0);
  const lostRs = ms.reduce((a, m) => a + m.lostRs, 0);
  const low = ms.reduce((a, m) => a + m.lowRuns, 0);
  const down = ms.filter((m) => m.recent && m.recent < LOW_PCT).sort((a, b) => a.recent - b.recent);
  const cur = ms.find((m) => m.name === open) ?? null;
  // Efficiency: good slab cut in the period against what the same blocks give at each machine's normal.
  const judged = runsIn.filter((r) => r.normal);
  const normalSqft = judged.reduce((a, r) => a + r.normal * r.tonnes, 0);
  const eff = normalSqft ? (judged.reduce((a, r) => a + r.sqft, 0) / normalSqft) * 100 : 0;
  // Recovery: good slab cut against the most the same blocks could give (full slabs, blade width counted).
  const sized = runsIn.filter((r) => r.maxSqft > 0);
  const maxSqft = sized.reduce((a, r) => a + r.maxSqft, 0);
  const recovery = maxSqft ? (sized.reduce((a, r) => a + r.sqft, 0) / maxSqft) * 100 : 0;
  const openRun = (r: Run) => { const x = (ctx.db.sawRuns ?? []).find((y) => `run:${y.id}` === r.id); if (x) { setOpen(null); setForm(x); } };

  const actions = (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {canRun && <button className="btn btn-primary btn-sm" onClick={() => setForm("new")}><Plus size={15} />Record a saw run</button>}
      {canSet && <button className="btn btn-quiet btn-sm" onClick={() => setSetup(true)}><Settings2 size={15} />Machines and targets</button>}
    </div>
  );
  const drawers = (
    <>
      {form && <RunForm ctx={ctx} run={form === "new" ? null : form} ms={ms} onClose={() => setForm(null)} />}
      {setup && <MachineSetup ctx={ctx} ms={ms} onClose={() => setSetup(false)} />}
    </>
  );

  if (!ms.length) return (
    <div>
      {actions}
      <div className="rounded-2xl bg-surface px-5 py-12 text-center text-ink-3">
        <Wrench size={22} className="mx-auto" />
        <p className="mx-auto mt-2 max-w-[56ch]">No saw runs yet. Record a saw run here: the block that went in and the slabs that came out. Blocks cut through Create lots, or Slabs out for job work, are added on their own.</p>
      </div>
      {drawers}
    </div>
  );

  return (
    <div>
      {actions}
      {down.length > 0 && (
        <div className="mb-5"><Note tone="neg">{down.length === 1 ? <><b>{down[0].name}</b> is giving less slab than normal ({pctTxt(down[0].recent)}) on its last blocks.</> : <>Giving less slab than normal on their last blocks: {down.map((m, i) => <span key={m.name}>{i ? ", " : ""}<b>{m.name}</b> {pctTxt(m.recent)}</span>)}.</>} Check the blades, wire and tension, and who ran it.</Note></div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Output lost" value={`${n0(lostSqft)} sq ft`} sub={C && lostRs ? `About ${rs(lostRs)} of slab at list price` : "Below each machine's normal"} tone={lostSqft ? "neg" : undefined} />
        <Stat label="Runs below normal" value={`${low} of ${runsIn.length}`} sub={`Under ${LOW_PCT}% of the machine's usual sq ft per tonne`} tone={low ? "warn" : undefined} />
        <Stat label="Efficiency" value={recovery ? `${n0(recovery)}%` : eff ? `${n0(eff)}%` : "—"}
          sub={recovery ? <>Good slab of what the blocks could give{eff ? <> · {n0(eff)}% of normal</> : null}</> : eff ? (down.length ? `Of normal · ${down.length} of ${ms.length} machines down` : "Of each machine's normal") : "Enter block sizes or set targets to measure"}
          tone={!eff ? undefined : eff < LOW_PCT ? "neg" : eff < 100 ? "warn" : "good"} />
        <Stat label="Slab per tonne" value={`${n0(runsIn.reduce((a, r) => a + r.sqft, 0) / (runsIn.reduce((a, r) => a + r.tonnes, 0) || 1))} sq ft`} sub="All machines, in this period" />
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">By machine</h2>
        <div className="ml-auto"><Filter label="Period" value={range} onChange={setRange} options={RANGES} /></div>
      </div>
      <ul className="mt-3 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {ms.map((m) => <li key={m.name}><MachineCard m={m} from={from} C={C} onOpen={() => setOpen(m.name)} /></li>)}
      </ul>
      <p className="mt-3 text-[0.8rem] text-ink-3">Efficiency is the good slab cut against the most the same blocks could give at that thickness, with the blade width counted. Normal is the target set under Machines and targets, else the machine&apos;s usual sq ft per tonne for the same quality and thickness. Each bar is one block; red ones gave under {LOW_PCT}% of normal.</p>

      {cur && <MachineDrawer m={cur} C={C} onClose={() => setOpen(null)} onRun={canRun ? openRun : undefined} />}
      {drawers}
    </div>
  );
}

function MachineCard({ m, from, C, onOpen }: { m: Machine; from: string; C: boolean; onOpen: () => void }) {
  const last = m.runs.slice(-10);
  const bad = m.recent && m.recent < LOW_PCT;
  const inRange = m.runs.filter((r) => !from || r.date >= from).length;
  return (
    <button onClick={onOpen} className="focusable block w-full rounded-2xl bg-surface p-4 text-left transition-transform duration-200 hover:-translate-y-0.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{m.name}</div>
          <div className="text-[0.82rem] text-ink-3">{inRange} block{inRange === 1 ? "" : "s"} in this period · {m.target ? `target ${n0(m.target)}` : `normal ${n0(m.normal)}`} sq ft/t{m.recovery ? ` · efficiency ${n0(m.recovery)}%` : ""}{m.operators.length ? ` · ${m.operators.join(", ")}` : ""}</div>
        </div>
        {m.recent ? (bad
          ? <Badge tone="neg"><TrendingDown size={12} className="mr-1 inline" />{pctTxt(m.recent)}</Badge>
          : <Badge tone="good">{m.recent >= 100 ? <TrendingUp size={12} className="mr-1 inline" /> : null}Normal</Badge>)
          : <Badge>Too few runs</Badge>}
      </div>
      <Bars runs={last} />
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.86rem]">
        {m.last && <span><span className="text-ink-3">Last block </span>{m.last.blockNo}: {m.last.slabs} slabs{m.last.slabsNormal ? <span className="text-ink-3"> (usually {m.last.slabsNormal})</span> : null}</span>}
        {m.lostSqft > 0 && <span className="text-neg">{n0(m.lostSqft)} sq ft lost{C && m.lostRs ? ` · ${rs(m.lostRs)}` : ""}</span>}
      </div>
    </button>
  );
}

/** One bar per block, height = % of the machine's normal (scale 60–110%), red under the flag line. */
function Bars({ runs }: { runs: Run[] }) {
  const lo = 60, hi = 110;
  const h = (p: number) => Math.max(4, ((Math.min(hi, Math.max(lo, p)) - lo) / (hi - lo)) * 56);
  const flag = h(LOW_PCT);
  return (
    <div className="relative mt-4 h-14" aria-label="Output of the last blocks against normal">
      <div className="absolute inset-x-0 border-t border-dashed border-ink-3/40" style={{ bottom: flag }} />
      <div className="absolute inset-x-0 bottom-0 flex h-full items-end gap-[2px]">
        {runs.map((r) => (
          <div key={r.id} className="group relative max-w-[44px] flex-1">
            <div className={`rounded-t ${!r.normal ? "bg-surface-2" : r.low ? "bg-neg" : "bg-accent/70"}`} style={{ height: r.normal ? h(r.pct) : 8 }} />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max -translate-x-1/2 rounded-lg bg-ink px-2 py-1 text-[0.72rem] text-ground group-hover:block">
              {r.blockNo} · {dmy(r.date)} · {r.slabs} slabs · {n0(r.yield)} sq ft/t{r.normal ? ` · ${pctTxt(r.pct)}` : ""}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MachineDrawer({ m, C, onClose, onRun }: { m: Machine; C: boolean; onClose: () => void; onRun?: (r: Run) => void }) {
  const ops = operatorsOf(m);
  const cols: Col<Run>[] = [
    { key: "d", label: "Date", render: (r) => <span className="num whitespace-nowrap">{dmy(r.date)}</span>, sort: (r) => r.date },
    { key: "b", label: "Block", render: (r) => <div><div className="font-medium">{r.blockNo}{r.job ? <span className="ml-1.5 text-[0.75rem] text-ink-3">job</span> : null}{r.entry ? <span className="ml-1.5 text-[0.75rem] text-ink-3">typed in</span> : null}</div><div className="text-[0.8rem] text-ink-3">{r.variety} · {n2(r.tonnes)} t</div></div>, sort: (r) => r.blockNo },
    { key: "s", label: "Slabs", align: "right", render: (r) => <span>{r.slabs}{r.slabsNormal && r.slabsNormal !== r.slabs ? <span className="text-ink-3"> / {r.slabsNormal}</span> : null}</span>, sort: (r) => r.slabs },
    { key: "y", label: "Sq ft per t", align: "right", render: (r) => n0(r.yield), sort: (r) => r.yield },
    { key: "e", label: "Efficiency", align: "right", render: (r) => r.maxSqft ? <span title={`${n0(r.sqft)} of ${n0(r.maxSqft)} sq ft`}>{n0(r.recovery)}%</span> : <span className="text-ink-3">—</span>, sort: (r) => r.recovery },
    { key: "p", label: "vs normal", align: "right", render: (r) => r.normal ? <span className={r.low ? "font-medium text-neg" : "text-ink-2"}>{pctTxt(r.pct)}</span> : <span className="text-ink-3">—</span>, sort: (r) => r.pct },
    { key: "l", label: C ? "Lost" : "Sq ft lost", align: "right", render: (r) => r.lostSqft ? <span className="text-neg">{n0(r.lostSqft)} sq ft{C && r.lostRs ? <div className="text-[0.8rem]">{rs(r.lostRs)}</div> : null}</span> : <span className="text-ink-3">—</span>, sort: (r) => r.lostSqft },
    { key: "o", label: "Operator", render: (r) => r.operator || <span className="text-ink-3">—</span>, sort: (r) => r.operator },
  ];
  return (
    <Drawer open wide title={m.name} sub={`${m.target ? `Target ${n0(m.target)}` : `Normal ${n0(m.normal)}`} sq ft per tonne · ${m.runs.length} blocks on record`} onClose={onClose} footer={<button className="btn btn-quiet" onClick={onClose}>Close</button>}>
      {ops.length > 1 && (
        <div className="mb-5">
          <div className="mb-2 text-[0.82rem] font-medium text-ink-2">By operator</div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {ops.map((o) => (
              <li key={o.name} className="rounded-xl bg-surface px-3 py-2.5 text-[0.88rem]">
                <div className="font-medium">{o.name}</div>
                <div className="text-ink-3">{o.runs} blocks · {o.pct ? pctTxt(o.pct) : "—"} vs normal{o.lostSqft ? ` · ${n0(o.lostSqft)} sq ft lost` : ""}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Note>A drop on every operator points to the machine: blades, wire, tension, water. A drop only when one person runs it points to the operator.</Note>
      <div className="mt-4"><Table rows={[...m.runs].reverse()} cols={cols} onRow={onRun ? (r) => { if (r.entry) onRun(r); } : undefined} empty="No blocks on this machine yet." /></div>
      {onRun && m.runs.some((r) => r.entry) && <p className="mt-2 text-[0.8rem] text-ink-3">Click a run marked typed in to change or delete it. The others are changed where they were made: Create lots, or job work.</p>}
    </Drawer>
  );
}

// ─── Typing in a saw run ───

const blank = (machine: string): SawRun => ({ id: uid(), date: today(), machine, blockNo: "", variety: "", stoneType: "marble", l: 0, w: 0, h: 0, tonnes: 0, thicknessMm: 20, slabs: 0, slabL: 0, slabW: 0, sqft: 0, brokenSqft: 0, operator: "" });

/**
 * Record a saw run: the block that went in (picked from stock or typed) and the slabs that came out. It only measures
 * the machine; stock, lots and costs are not touched. Shows the most the block could give and the efficiency as it is typed.
 */
function RunForm({ ctx, run, ms, onClose }: { ctx: Ctx; run: SawRun | null; ms: Machine[]; onClose: () => void }) {
  const { db } = ctx;
  const S = db.settings;
  const [u, setU] = useDimUnit();
  const machines = [...new Set([...(S.machines ?? []), ...ms.map((m) => m.name)])];
  const [r, setR] = useState<SawRun>(() => run ?? blank(machines[0] ?? ""));
  const [tTyped, setTTyped] = useState(!!run);
  const [sqTyped, setSqTyped] = useState(!!run && Math.abs(run.sqft - (run.slabs * run.slabL * run.slabW) / SQCM_PER_SQFT) > 0.5);
  const [err, setErr] = useState<Record<string, string>>({});
  const density = S.density || 2.7;
  const autoT = r.l && r.w && r.h ? Math.round(((r.l * r.w * r.h) / 1e6) * density * 100) / 100 : 0;
  const autoSq = r.slabs && r.slabL && r.slabW ? Math.round(((r.slabs * r.slabL * r.slabW) / SQCM_PER_SQFT) * 100) / 100 : 0;
  const tonnes = tTyped ? r.tonnes : r.tonnes || autoT;
  const sqft = sqTyped ? r.sqft : autoSq;
  const set = <K extends keyof SawRun>(k: K, v: SawRun[K]) => setR((x) => ({ ...x, [k]: v }));
  const sized = db.blocks.filter((b) => b.l > 0 && b.w > 0 && b.h > 0);
  const pick = (id: string) => {
    const b = sized.find((x) => x.id === id);
    if (!b) { setR((x) => ({ ...x, blockId: undefined })); return; }
    setTTyped(false);
    setR((x) => ({ ...x, blockId: b.id, blockNo: b.no, variety: b.variety, stoneType: b.stoneType, l: b.l, w: b.w, h: b.h, tonnes: b.tonnes || b.billedTonnes || 0, slabL: x.slabL || b.l, slabW: x.slabW || b.h }));
  };

  const kerf = S.machineInfo?.[r.machine]?.kerfMm ?? DEFAULT_KERF;
  const max = maxSqftOf(r.l, r.w, r.h, r.thicknessMm, kerf);
  const maxSlabs = r.l && r.w && r.h && r.thicknessMm ? cut({ ...DEFAULT_CUT, l: r.l, w: r.w, h: r.h, thicknessMm: r.thicknessMm, kerfMm: kerf }).slabs : 0;
  const rec = max && sqft ? Math.min(100, (sqft / max) * 100) : 0;
  const perT = tonnes && sqft ? sqft / tonnes : 0;
  const m = ms.find((x) => x.name === r.machine);
  const normal = m ? (m.target || m.normal) : S.machineInfo?.[r.machine]?.target ?? 0;
  const vsNormal = normal && perT ? (perT / normal) * 100 : 0;

  const save = () => {
    const e: Record<string, string> = {};
    if (!r.machine.trim()) e.machine = "Pick or type the machine";
    if (!r.blockNo.trim()) e.blockNo = "Enter the block no.";
    if (!(tonnes > 0)) e.tonnes = "Enter the block's weight, or its size";
    if (!(r.thicknessMm > 0)) e.thick = "Enter the slab thickness";
    if (!(sqft > 0)) e.sqft = "Enter the slabs and their size, or the total sq ft";
    setErr(e);
    if (Object.keys(e).length) { ctx.say("Fill in the fields marked in red", "neg"); return; }
    const out: SawRun = { ...r, machine: r.machine.trim(), blockNo: r.blockNo.trim(), tonnes, sqft: Math.round(sqft * 100) / 100 };
    ctx.update((d) => {
      d.sawRuns = [...(d.sawRuns ?? []).filter((x) => x.id !== out.id), out];
      const list = d.settings.machines ?? [];
      if (out.machine && !list.includes(out.machine) && ctx.edit("settings")) d.settings.machines = [...list, out.machine];
    });
    ctx.say(run ? "Saw run updated" : `Saw run saved: ${out.blockNo} on ${out.machine}`, "good");
    onClose();
  };

  return (
    <Drawer open wide title={run ? `Saw run ${run.blockNo}` : "Record a saw run"} sub="The block that went in and the slabs that came out. Only measures the machine: stock, lots and costs stay as they are." onClose={onClose}
      footer={<>
        <button className="btn btn-primary" onClick={save}>{run ? "Save changes" : "Save run"}</button>
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        {run && <DelButton onYes={() => { ctx.update((d) => { d.sawRuns = (d.sawRuns ?? []).filter((x) => x.id !== run.id); }); ctx.say("Saw run deleted", "good"); onClose(); }} />}
      </>}>
      <div className="space-y-6">
        <div className="grid gap-3.5 sm:grid-cols-3">
          <F label="Machine *" err={err.machine}>
            <TextIn value={r.machine} onChange={(v) => set("machine", v)} list="k360-machines" placeholder="Gang saw 1" />
            <datalist id="k360-machines">{machines.map((x) => <option key={x} value={x} />)}</datalist>
          </F>
          <F label="Finished on"><TextIn type="date" value={r.date} onChange={(v) => set("date", v)} /></F>
          <F label="Operator">
            <TextIn value={r.operator ?? ""} onChange={(v) => set("operator", v)} list="k360-operators" placeholder="Who ran it" />
            <datalist id="k360-operators">{(db.labour ?? []).filter((w) => w.active).map((w) => <option key={w.id} value={w.name} />)}</datalist>
          </F>
        </div>

        <section>
          <div className="mb-2 flex items-center gap-2"><h3 className="text-[0.95rem] font-semibold">Block in</h3><span className="ml-auto"><DimUnitPick unit={u} onChange={setU} /></span></div>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <F label="From stock" span={3} hint="Pick a block to fill in its size and weight, or type them below">
              <Sel value={r.blockId ?? ""} onChange={pick} placeholder="Typed in, not from stock" options={sized.map((b) => ({ v: b.id, l: `${b.no} · ${b.variety} · ${b.l} × ${b.w} × ${b.h} cm` }))} />
            </F>
            <F label="Block no. *" err={err.blockNo}><TextIn value={r.blockNo} onChange={(v) => set("blockNo", v)} upper /></F>
            <F label="Quality"><TextIn value={r.variety} onChange={(v) => set("variety", v)} placeholder="Morwad White" /></F>
            <F label="Stone"><Sel value={r.stoneType ?? "marble"} onChange={(v) => set("stoneType", v as StoneType)} options={STONES.map((x) => ({ v: x, l: x[0].toUpperCase() + x.slice(1) }))} /></F>
            <F label="Length"><DimIn unit={u} value={r.l} onChange={(v) => set("l", v)} /></F>
            <F label="Width" hint="The side the saw cuts across"><DimIn unit={u} value={r.w} onChange={(v) => set("w", v)} /></F>
            <F label="Height"><DimIn unit={u} value={r.h} onChange={(v) => set("h", v)} /></F>
            <F label="Weight *" err={err.tonnes} hint={!tTyped && autoT && !r.tonnes ? `${n2(autoT)} t from size × ${density} t/m³` : undefined}>
              <NumIn value={tTyped ? r.tonnes : r.tonnes || autoT} onChange={(v) => { setTTyped(true); set("tonnes", v); }} suffix="t" />
            </F>
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-[0.95rem] font-semibold">Slabs out</h3>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <F label="Slab thickness *" err={err.thick}><NumIn value={r.thicknessMm} onChange={(v) => set("thicknessMm", v)} suffix="mm" /></F>
            <F label="Good slabs"><NumIn value={r.slabs} onChange={(v) => set("slabs", Math.round(v))} step="1" /></F>
            <F label="Broken on the saw" hint="Sq ft rejected or broken"><NumIn value={r.brokenSqft} onChange={(v) => set("brokenSqft", v)} suffix="sq ft" /></F>
            <F label="Average slab length"><DimIn unit={u} value={r.slabL} onChange={(v) => set("slabL", v)} /></F>
            <F label="Average slab height"><DimIn unit={u} value={r.slabW} onChange={(v) => set("slabW", v)} /></F>
            <F label="Good slab, sq ft *" err={err.sqft} hint={!sqTyped && autoSq ? "From slabs × size; type to change" : sqTyped && autoSq ? <button type="button" className="underline" onClick={() => setSqTyped(false)}>Use {n2(autoSq)} from slabs × size</button> : undefined}>
              <NumIn value={sqTyped ? r.sqft : autoSq} onChange={(v) => { setSqTyped(true); set("sqft", v); }} suffix="sq ft" />
            </F>
            <F label="Hours on the saw"><NumIn value={r.hours ?? 0} onChange={(v) => set("hours", v)} suffix="h" /></F>
            <F label="Note" span={2}><TextIn value={r.note ?? ""} onChange={(v) => set("note", v)} placeholder="Blades changed, power cut, crack in the block…" /></F>
          </div>
        </section>

        <section className="rounded-2xl bg-surface p-4">
          <h3 className="text-[0.95rem] font-semibold">Efficiency of this run</h3>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Mini label="Most this block could give" value={max ? `${n0(max)} sq ft` : "—"} sub={max ? `${maxSlabs} full slabs at ${r.thicknessMm} mm, blade ${kerf} mm` : "Enter the block size"} />
            <Mini label="Efficiency" value={rec ? `${n0(rec)}%` : "—"} sub={rec ? `${n0(sqft)} of ${n0(max)} sq ft` : undefined} />
            <Mini label="Sq ft per tonne" value={perT ? n0(perT) : "—"} sub={tonnes ? `${n2(tonnes)} t in` : undefined} />
            <Mini label="Against normal" value={vsNormal ? `${n0(vsNormal)}%` : "—"} sub={normal ? `Normal ${n0(normal)} sq ft/t` : "No normal yet: set a target"} tone={!vsNormal ? undefined : vsNormal < LOW_PCT ? "neg" : "good"} />
          </div>
          {r.slabs > 0 && maxSlabs > 0 && r.slabs > maxSlabs && <p className="mt-3 text-[0.82rem] text-warn">More slabs than this block can give at {r.thicknessMm} mm ({maxSlabs}). Check the block width, the thickness or the slab count.</p>}
        </section>
      </div>
    </Drawer>
  );
}

function Mini({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "neg" | "warn" | "good" }) {
  const t = tone === "neg" ? "text-neg" : tone === "warn" ? "text-warn" : tone === "good" ? "text-accent" : "text-ink";
  return (
    <div className="rounded-xl bg-ground p-3">
      <div className="text-[0.8rem] text-ink-2">{label}</div>
      <div className={`num mt-1 text-[1.2rem] font-semibold ${t}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[0.76rem] text-ink-3">{sub}</div>}
    </div>
  );
}

/** Machines and targets: each machine's blade or wire width and the output the owner expects from it. */
function MachineSetup({ ctx, ms, onClose }: { ctx: Ctx; ms: Machine[]; onClose: () => void }) {
  const S = ctx.db.settings;
  const [names, setNames] = useState<string[]>(() => [...new Set([...(S.machines ?? []), ...ms.map((m) => m.name)])]);
  const [info, setInfo] = useState<Record<string, MachineInfo>>(() => ({ ...(S.machineInfo ?? {}) }));
  const [add, setAdd] = useState("");
  const learnt = (n: string) => ms.find((m) => m.name === n)?.normal ?? 0;
  const setI = (n: string, k: keyof MachineInfo, v: number) => setInfo((x) => ({ ...x, [n]: { ...x[n], [k]: v || undefined } }));
  const save = () => {
    ctx.update((d) => {
      d.settings.machines = names;
      const clean: Record<string, MachineInfo> = {};
      for (const n of names) { const i = info[n]; if (i && (i.kerfMm || i.target)) clean[n] = { ...(i.kerfMm ? { kerfMm: i.kerfMm } : {}), ...(i.target ? { target: i.target } : {}) }; }
      d.settings.machineInfo = clean;
    });
    ctx.say("Machines saved", "good");
    onClose();
  };
  return (
    <Drawer open wide title="Machines and targets" sub="Blade or wire width is used to work out the most a block can give. A target is the sq ft per tonne you expect; without one, the machine's own past runs set its normal." onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button></>}>
      <div className="space-y-3">
        {names.map((n) => (
          <div key={n} className="grid items-end gap-3 rounded-xl bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_9rem_11rem_auto]">
            <div className="min-w-0 pb-2">
              <div className="truncate font-medium">{n}</div>
              <div className="text-[0.78rem] text-ink-3">{learnt(n) ? `Own runs: ${n0(learnt(n))} sq ft/t` : "No runs yet"}</div>
            </div>
            <F label="Blade / wire width" hint={`Empty = ${DEFAULT_KERF} mm`}><NumIn value={info[n]?.kerfMm ?? 0} onChange={(v) => setI(n, "kerfMm", v)} suffix="mm" placeholder={String(DEFAULT_KERF)} /></F>
            <F label="Target output" hint="Empty = from its runs"><NumIn value={info[n]?.target ?? 0} onChange={(v) => setI(n, "target", v)} suffix="sq ft/t" placeholder={learnt(n) ? String(Math.round(learnt(n))) : "0"} /></F>
            <button className="btn btn-quiet btn-sm mb-1 !text-neg" onClick={() => setNames((x) => x.filter((y) => y !== n))}>Remove</button>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-64"><F label="Add a machine"><TextIn value={add} onChange={setAdd} placeholder="Gang saw 3, wire saw, block cutter" /></F></div>
          <button className="btn btn-quiet btn-sm mb-1" disabled={!add.trim() || names.includes(add.trim())} onClick={() => { setNames((x) => [...x, add.trim()]); setAdd(""); }}><Plus size={15} />Add</button>
        </div>
        <Note>Removing a machine here keeps its past runs; it only leaves the list you pick from.</Note>
      </div>
    </Drawer>
  );
}
