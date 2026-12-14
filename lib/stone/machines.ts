// Machine output: how much good slab each saw gets out of a tonne of block, run by run, and what a run below the
// machine's normal costs. A gang saw that gave 30 slabs and now gives 24 from the same kind of block has worn blades,
// lost wire tension, or a new operator: the owner sees which machine, from which run, and the money it is losing.
import type { StoneDB } from "./types";
import { cut, DEFAULT_CUT } from "./cutplan";

export type Run = {
  id: string;
  machine: string;
  date: string; // finished on
  blockNo: string;
  variety: string;
  tonnes: number;
  heightCm: number;
  thicknessMm: number;
  slabs: number;
  sqft: number;
  broken: number; // sq ft rejected or broken on the saw
  operator: string;
  job: boolean; // a customer's block (job work)
  entry: boolean; // typed in on Manufacturing efficiency (db.sawRuns); the rest come from Create lots and job work
  size: [number, number, number] | null; // block L × W × H, cm, when known
  maxSqft: number; // the most good slab this block could give on this machine (full slabs at this thickness, blade width counted); 0 = size unknown
  recovery: number; // good sq ft as % of maxSqft; 0 when unknown
  rate: number; // ₹ a sq ft of good slab is worth here: list price of our lot, or the job work rate
  // Worked out against the machine's normal
  yield: number; // sq ft per tonne
  normal: number; // normal sq ft per tonne for this machine and quality; 0 = not enough runs yet
  pct: number; // yield as % of normal (100 = normal); 0 when there is no normal
  slabsNormal: number; // slabs this block should have given at the machine's normal; 0 = unknown
  lostSqft: number; // sq ft short of normal (0 when at or above)
  lostRs: number;
  low: boolean; // below LOW_PCT of normal
};

export type Machine = {
  name: string;
  target: number; // expected sq ft per tonne set by the owner; 0 = none
  recovery: number; // good slab as % of what its blocks could give, over the runs in the period with a block size
  runs: Run[]; // oldest first
  normal: number; // median sq ft per tonne over all its runs
  last: Run | null;
  recent: number; // average % of normal over its last 3 runs with a normal
  lowRuns: number;
  lostSqft: number;
  lostRs: number;
  operators: string[];
};

/** A run giving less than this share of the machine's normal is flagged. */
export const LOW_PCT = 92;
/** Runs of the same quality needed before a normal is trusted. */
const MIN_RUNS = 3;
/** Blade or wire width when the owner has not set one. */
export const DEFAULT_KERF = 5;

/**
 * The most good slab a block can give: full slabs only, cut across its width (as a gang saw cuts), slab after slab with
 * the machine's blade width lost between them. Sq ft.
 */
export function maxSqftOf(l: number, w: number, h: number, thicknessMm: number, kerfMm: number): number {
  if (!(l > 0 && w > 0 && h > 0 && thicknessMm > 0)) return 0;
  return cut({ ...DEFAULT_CUT, l, w, h, thicknessMm, kerfMm, angle: 90 }).sqft;
}

type Raw = Omit<Run, "normal" | "pct" | "slabsNormal" | "lostSqft" | "lostRs" | "low" | "maxSqft" | "recovery">;

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Every saw run on record: our own blocks (Create lots) and customers' blocks (job work). */
export function runsOf(db: StoneDB): Raw[] {
  const out: Raw[] = [];
  const dims = (x: { l?: number; w?: number; h?: number }): [number, number, number] | null => (x.l && x.w && x.h ? [x.l, x.w, x.h] : null);
  const listOf = new Map<string, number[]>();
  for (const l of db.lots) if (l.listRate > 0) listOf.set(l.variety, [...(listOf.get(l.variety) ?? []), l.listRate]);
  for (const j of db.jobs) {
    const b = db.blocks.find((x) => x.id === j.blockId);
    const t = b ? b.tonnes || b.billedTonnes : 0;
    if (!b || !(t > 0) || !(j.sqft > 0)) continue;
    const lot = db.lots.find((l) => l.id === j.lotId);
    const rate = lot?.listRate || median(listOf.get(b.variety) ?? []);
    out.push({ id: j.id, machine: j.machine || "Saw", date: j.finishedOn || j.startedOn, blockNo: b.no, variety: b.variety, tonnes: t, heightCm: b.h || 0, thicknessMm: j.thicknessMm, slabs: j.slabs, sqft: j.sqft, broken: j.rejectSqft || 0, operator: j.operator ?? "", job: false, entry: false, size: dims(b), rate, yield: j.sqft / t });
  }
  for (const o of db.jobwork ?? []) for (const b of o.blocks) {
    const c = b.cut;
    if (!c || !(b.tonnes > 0) || !(c.sqft > 0)) continue;
    out.push({ id: `${o.id}:${b.id}`, machine: c.machine || "Saw", date: c.finishedOn || c.startedOn, blockNo: b.no, variety: b.variety, tonnes: b.tonnes, heightCm: b.h || 0, thicknessMm: c.thicknessMm, slabs: c.slabs, sqft: c.sqft, broken: c.brokenSqft || 0, operator: c.operator ?? "", job: true, entry: false, size: dims(b), rate: o.rate || 0, yield: c.sqft / b.tonnes });
  }
  for (const r of db.sawRuns ?? []) {
    if (!(r.tonnes > 0) || !(r.sqft > 0)) continue;
    const b = r.blockId ? db.blocks.find((x) => x.id === r.blockId) : undefined;
    const rate = db.lots.find((l) => l.blockId === r.blockId && l.listRate > 0)?.listRate || median(listOf.get(r.variety) ?? []);
    out.push({ id: `run:${r.id}`, machine: r.machine || "Saw", date: r.date, blockNo: r.blockNo || b?.no || "—", variety: r.variety || b?.variety || "", tonnes: r.tonnes, heightCm: r.h || 0, thicknessMm: r.thicknessMm, slabs: r.slabs, sqft: r.sqft, broken: r.brokenSqft || 0, operator: r.operator ?? "", job: false, entry: true, size: dims(r), rate, yield: r.sqft / r.tonnes });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Each machine with its runs measured against its own normal: the median sq ft per tonne it gives for the same quality
 * and slab thickness. With fewer than three such runs on the machine, the normal of that quality on every machine is used;
 * with fewer than three anywhere, the run is shown but not judged.
 */
export function machinesOf(db: StoneDB, from = ""): Machine[] {
  const all = runsOf(db);
  const key = (r: { variety: string; thicknessMm: number }) => `${r.variety}|${r.thicknessMm}`;
  const group = (f: (r: (typeof all)[number]) => string) => {
    const m = new Map<string, (typeof all)[number][]>();
    for (const r of all) m.set(f(r), [...(m.get(f(r)) ?? []), r]);
    return m;
  };
  const byMachineQ = group((r) => `${r.machine}|${key(r)}`);
  const byQ = group((r) => key(r));
  const info = db.settings.machineInfo ?? {};
  const runs: Run[] = all.map((r) => {
    const mine = byMachineQ.get(`${r.machine}|${key(r)}`) ?? [];
    const pool = mine.length >= MIN_RUNS ? mine : byQ.get(key(r)) ?? [];
    // The owner's expected output wins; else the machine's own history of the same quality.
    const target = info[r.machine]?.target ?? 0;
    const normal = target > 0 ? target : pool.length >= MIN_RUNS ? median(pool.map((x) => x.yield)) : 0;
    const maxSqft = r.size ? maxSqftOf(r.size[0], r.size[1], r.size[2], r.thicknessMm, info[r.machine]?.kerfMm ?? DEFAULT_KERF) : 0;
    const perCm = pool.filter((x) => x.heightCm > 0).map((x) => x.slabs / x.heightCm);
    const slabsNormal = r.heightCm > 0 && perCm.length >= MIN_RUNS ? Math.round(median(perCm) * r.heightCm) : 0;
    const pct = normal ? (r.yield / normal) * 100 : 0;
    const lostSqft = normal && r.yield < normal ? (normal - r.yield) * r.tonnes : 0;
    return { ...r, normal, pct, slabsNormal, lostSqft, lostRs: lostSqft * r.rate, low: !!normal && pct < LOW_PCT, maxSqft, recovery: maxSqft ? Math.min(100, (r.sqft / maxSqft) * 100) : 0 };
  });
  const names = [...new Set([...runs.map((r) => r.machine), ...Object.keys(info).filter((k) => info[k]?.target)])];
  const S = db.settings.machines ?? [];
  names.sort((a, b) => (S.indexOf(a) < 0 ? 99 : S.indexOf(a)) - (S.indexOf(b) < 0 ? 99 : S.indexOf(b)) || a.localeCompare(b));
  return names.map((name) => {
    const rs = runs.filter((r) => r.machine === name);
    const inRange = rs.filter((r) => !from || r.date >= from);
    const judged = rs.filter((r) => r.normal);
    const last3 = judged.slice(-3);
    const sized = inRange.filter((r) => r.maxSqft > 0);
    const maxT = sized.reduce((a, r) => a + r.maxSqft, 0);
    return {
      name,
      target: info[name]?.target ?? 0,
      recovery: maxT ? (sized.reduce((a, r) => a + r.sqft, 0) / maxT) * 100 : 0,
      runs: rs,
      normal: median(rs.map((r) => r.yield)),
      last: rs[rs.length - 1] ?? null,
      recent: last3.length ? last3.reduce((a, r) => a + r.pct, 0) / last3.length : 0,
      lowRuns: inRange.filter((r) => r.low).length,
      lostSqft: inRange.reduce((a, r) => a + r.lostSqft, 0),
      lostRs: inRange.reduce((a, r) => a + r.lostRs, 0),
      operators: [...new Set(rs.map((r) => r.operator).filter(Boolean))],
    };
  });
}

/** Per operator on one machine: runs, average % of normal, sq ft lost. For "is it the blades or the person?". */
export function operatorsOf(m: Machine) {
  const out = new Map<string, { runs: number; pctSum: number; judged: number; lostSqft: number }>();
  for (const r of m.runs) {
    const k = r.operator || "Not entered";
    const o = out.get(k) ?? { runs: 0, pctSum: 0, judged: 0, lostSqft: 0 };
    o.runs++;
    if (r.normal) { o.pctSum += r.pct; o.judged++; }
    o.lostSqft += r.lostSqft;
    out.set(k, o);
  }
  return [...out.entries()].map(([name, o]) => ({ name, runs: o.runs, pct: o.judged ? o.pctSum / o.judged : 0, lostSqft: o.lostSqft }));
}
