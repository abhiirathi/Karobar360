"use client";
import { useMemo, useState } from "react";
import { TrendingDown, TrendingUp, Wrench } from "lucide-react";
import { dmy, n0, n2, rs } from "@/lib/stone/calc";
import { LOW_PCT, machinesOf, operatorsOf, type Machine, type Run } from "@/lib/stone/machines";
import type { Ctx } from "./StoneApp";
import { Badge, Drawer, Filter, Note, Stat, Table, type Col } from "./ui";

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

  if (!ms.length) return (
    <div className="rounded-2xl bg-surface px-5 py-12 text-center text-ink-3">
      <Wrench size={22} className="mx-auto" />
      <p className="mx-auto mt-2 max-w-[52ch]">No saw runs yet. Each time a block comes off the saw (Create lots, or Slabs out for job work), its machine and slab output are recorded here.</p>
    </div>
  );

  return (
    <div>
      {down.length > 0 && (
        <div className="mb-5"><Note tone="neg">{down.length === 1 ? <><b>{down[0].name}</b> is giving less slab than normal ({pctTxt(down[0].recent)}) on its last blocks.</> : <>Giving less slab than normal on their last blocks: {down.map((m, i) => <span key={m.name}>{i ? ", " : ""}<b>{m.name}</b> {pctTxt(m.recent)}</span>)}.</>} Check the blades, wire and tension, and who ran it.</Note></div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Output lost" value={`${n0(lostSqft)} sq ft`} sub={C && lostRs ? `About ${rs(lostRs)} of slab at list price` : "Below each machine's normal"} tone={lostSqft ? "neg" : undefined} />
        <Stat label="Runs below normal" value={`${low} of ${runsIn.length}`} sub={`Under ${LOW_PCT}% of the machine's usual sq ft per tonne`} tone={low ? "warn" : undefined} />
        <Stat label="Efficiency" value={eff ? `${n0(eff)}%` : "—"} sub={down.length ? `${down.length} of ${ms.length} machines down on recent runs` : `${ms.length} machines, all at their normal`} tone={!eff ? undefined : eff < LOW_PCT ? "neg" : eff < 100 ? "warn" : "good"} />
        <Stat label="Slab per tonne" value={`${n0(runsIn.reduce((a, r) => a + r.sqft, 0) / (runsIn.reduce((a, r) => a + r.tonnes, 0) || 1))} sq ft`} sub="All machines, in this period" />
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">By machine</h2>
        <div className="ml-auto"><Filter label="Period" value={range} onChange={setRange} options={RANGES} /></div>
      </div>
      <ul className="mt-3 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {ms.map((m) => <li key={m.name}><MachineCard m={m} from={from} C={C} onOpen={() => setOpen(m.name)} /></li>)}
      </ul>
      <p className="mt-3 text-[0.8rem] text-ink-3">Normal is the machine&apos;s usual sq ft of good slab per tonne for the same quality and thickness. Each bar is one block; red ones gave under {LOW_PCT}% of normal.</p>

      {cur && <MachineDrawer m={cur} C={C} onClose={() => setOpen(null)} />}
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
          <div className="text-[0.82rem] text-ink-3">{inRange} block{inRange === 1 ? "" : "s"} in this period · normal {n0(m.normal)} sq ft/t{m.operators.length ? ` · ${m.operators.join(", ")}` : ""}</div>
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

function MachineDrawer({ m, C, onClose }: { m: Machine; C: boolean; onClose: () => void }) {
  const ops = operatorsOf(m);
  const cols: Col<Run>[] = [
    { key: "d", label: "Date", render: (r) => <span className="num whitespace-nowrap">{dmy(r.date)}</span>, sort: (r) => r.date },
    { key: "b", label: "Block", render: (r) => <div><div className="font-medium">{r.blockNo}{r.job ? <span className="ml-1.5 text-[0.75rem] text-ink-3">job</span> : null}</div><div className="text-[0.8rem] text-ink-3">{r.variety} · {n2(r.tonnes)} t</div></div>, sort: (r) => r.blockNo },
    { key: "s", label: "Slabs", align: "right", render: (r) => <span>{r.slabs}{r.slabsNormal && r.slabsNormal !== r.slabs ? <span className="text-ink-3"> / {r.slabsNormal}</span> : null}</span>, sort: (r) => r.slabs },
    { key: "y", label: "Sq ft per t", align: "right", render: (r) => n0(r.yield), sort: (r) => r.yield },
    { key: "p", label: "vs normal", align: "right", render: (r) => r.normal ? <span className={r.low ? "font-medium text-neg" : "text-ink-2"}>{pctTxt(r.pct)}</span> : <span className="text-ink-3">—</span>, sort: (r) => r.pct },
    { key: "l", label: C ? "Lost" : "Sq ft lost", align: "right", render: (r) => r.lostSqft ? <span className="text-neg">{n0(r.lostSqft)} sq ft{C && r.lostRs ? <div className="text-[0.8rem]">{rs(r.lostRs)}</div> : null}</span> : <span className="text-ink-3">—</span>, sort: (r) => r.lostSqft },
    { key: "o", label: "Operator", render: (r) => r.operator || <span className="text-ink-3">—</span>, sort: (r) => r.operator },
  ];
  return (
    <Drawer open wide title={m.name} sub={`Normal ${n0(m.normal)} sq ft per tonne · ${m.runs.length} blocks on record`} onClose={onClose} footer={<button className="btn btn-quiet" onClick={onClose}>Close</button>}>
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
      <div className="mt-4"><Table rows={[...m.runs].reverse()} cols={cols} empty="No blocks on this machine yet." /></div>
    </Drawer>
  );
}
