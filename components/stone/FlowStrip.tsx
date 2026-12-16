"use client";
import { ChevronRight } from "lucide-react";
import { n0 } from "@/lib/stone/calc";
import { distFirms, flowCounts, hasDistribution, mineFirms, unitFirms } from "@/lib/stone/flow";
import { firmsOf } from "@/lib/stone/firms";
import type { Ctx, View } from "./StoneApp";

type Step = { key: string; n: number; title: string; value: string; sub: string; firm: string | null; go: [View, string]; on: boolean };

/**
 * Live inventory across the group, in the order stone moves: mines → manufacturing unit → distribution.
 * Each card opens the right firm and page.
 */
export default function FlowStrip({ ctx, here }: { ctx: Ctx; here: "mine" | "unit" | "cut" | "dist" | null }) {
  const R = ctx.root;
  const S = R.settings;
  const multi = firmsOf(S).length > 1;
  const quarry = multi ? mineFirms(S).length > 0 : !!ctx.mods.quarry;
  const unit = multi ? unitFirms(S).length > 0 : !!ctx.mods.processing;
  const dist = hasDistribution(R);
  // Only worth showing when the business spans more than one step.
  if ([quarry, unit, dist].filter(Boolean).length < 2) return null;
  const c = flowCounts(R);
  const pickFirm = (list: { id: string }[]) => (multi ? list[0]?.id ?? null : null);
  // Live inventory at each place stone sits: the mine, the manufacturing unit (blocks and the slabs cut there), distribution.
  const unitSub = [`${n0(c.unit.t)} t`, c.cut.lots ? `${n0(c.cut.sqft)} sq ft slabs in ${c.cut.lots} lots` : "", c.unit.jw ? `${c.unit.jw} at job worker` : ""].filter(Boolean).join(" · ");
  const steps: Step[] = [
    ...(quarry ? [{ key: "mine", n: 0, title: "Mines", value: `${c.mine.n} blocks`, sub: `${n0(c.mine.t)} t at the quarry`, firm: pickFirm(mineFirms(S)), go: ["inventory", "blocks"] as [View, string], on: here === "mine" }] : []),
    ...(unit || c.unit.jw ? [{ key: "unit", n: 0, title: "Manufacturing unit", value: `${c.unit.n} blocks`, sub: unitSub, firm: pickFirm(unitFirms(S)), go: (unit ? ["unit", "floor"] : ["jobout", ""]) as [View, string], on: here === "unit" || here === "cut" }] : []),
    ...(dist ? [{ key: "dist", n: 0, title: "Distribution", value: `${n0(c.dist.sqft)} sq ft`, sub: [`${c.dist.lots} lots for sale`, c.dist.blocks ? `${c.dist.blocks} blocks` : ""].filter(Boolean).join(" · "), firm: pickFirm(distFirms(S)), go: ["inventory", "slabs"] as [View, string], on: here === "dist" }] : []),
  ].map((s, i) => ({ ...s, n: i + 1 }));

  const open = (s: Step) => {
    if (multi && s.firm && ctx.firm?.id !== s.firm && (!ctx.perms.firms?.length || ctx.perms.firms.includes(s.firm))) ctx.setFirm(s.firm);
    ctx.go(s.go[0], s.go[1]);
  };

  return (
    <nav aria-label="Live inventory" className="mb-6 max-lg:hidden">
      <div className="mb-2 flex items-center gap-2 text-[0.82rem] font-medium text-ink-2"><span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />Live inventory</div>
      <ol className="scroll-thin -mx-1 flex items-stretch gap-0 overflow-x-auto px-1 pb-1">
        {steps.map((s, i) => (
          <li key={s.key} className="flex min-w-[150px] flex-1 items-center">
            <button type="button" onClick={() => open(s)} aria-current={s.on ? "step" : undefined}
              className={`focusable flex w-full items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-colors ${s.on ? "bg-accent text-accent-ink" : "bg-surface hover:bg-surface-2"}`}>
              <span className={`num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.72rem] font-semibold ${s.on ? "bg-accent-ink/20" : "bg-surface-2 text-ink-2"}`}>{s.n}</span>
              <span className="min-w-0">
                <span className={`block text-[0.78rem] ${s.on ? "opacity-85" : "text-ink-3"}`}>{s.title}</span>
                <span className="num block font-semibold leading-tight">{s.value}</span>
                <span className={`block truncate text-[0.76rem] ${s.on ? "opacity-80" : "text-ink-3"}`}>{s.sub}</span>
              </span>
            </button>
            {i < steps.length - 1 && <ChevronRight size={16} strokeWidth={2.5} className="mx-0.5 shrink-0 text-accent/60" aria-hidden />}
          </li>
        ))}
      </ol>
    </nav>
  );
}
