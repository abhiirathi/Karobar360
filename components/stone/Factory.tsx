"use client";
import { useId, useState } from "react";
import { n0 } from "@/lib/stone/calc";
import { factoryNames, factoryStock } from "@/lib/stone/factories";
import type { Block, StoneDB } from "@/lib/stone/types";
import { F, TextIn } from "./ui";

/** Optional: the factory the block is lying at. Names used before are suggested. */
export function FactoryField({ db, value, onChange }: { db: StoneDB; value?: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <F label="Factory name (optional)" hint="The factory where the block is placed">
      <TextIn value={value ?? ""} onChange={onChange} list={id} placeholder="e.g. Shree Marble Factory" />
      <datalist id={id}>{factoryNames(db).map((x) => <option key={x} value={x} />)}</datalist>
    </F>
  );
}

const FIRST = 8;

/** How many blocks are available at each factory. Pressing one shows only its blocks in the list below. */
export function FactoryStats({ blocks, value, onChange }: { blocks: Block[]; value: string | null; onChange: (v: string | null) => void }) {
  const [all, setAll] = useState(false);
  const rows = factoryStock(blocks);
  const named = rows.filter((r) => r.name);
  if (!rows.length) return null;
  if (!named.length) return <p className="mt-4 text-[0.82rem] text-ink-3">To see how many blocks each factory has, open a block, press Edit and add its factory name.</p>;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <section className="mt-5" aria-label="Blocks available by factory">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-[0.95rem] font-semibold">Blocks available by factory</h3>
        <span className="text-[0.82rem] text-ink-3">{named.length === 1 ? "1 factory" : `${named.length} factories`}</span>
        {value !== null && <button type="button" className="ml-auto text-[0.82rem] font-medium text-accent underline-offset-4 hover:underline" onClick={() => onChange(null)}>Show all factories</button>}
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {shown.map((r) => {
          const on = value === r.name;
          return (
            <button key={r.name || "-"} type="button" aria-pressed={on} onClick={() => onChange(on ? null : r.name)}
              className={`min-w-0 rounded-2xl px-4 py-3 text-left transition-colors ${on ? "bg-accent-soft" : "bg-surface hover:bg-surface-2"}`}>
              <span className={`block truncate text-[0.86rem] ${r.name ? "notranslate text-ink-2" : "text-ink-3"}`} title={r.name || undefined}>{r.name || "No factory name"}</span>
              <span className="num mt-0.5 block text-[1.05rem] font-semibold">{r.blocks === 1 ? "1 block" : `${r.blocks} blocks`}</span>
              <span className="num block text-[0.8rem] text-ink-3">{`${n0(r.tonnes)} t`}</span>
            </button>
          );
        })}
      </div>
      {rows.length > FIRST && <button type="button" className="mt-2 text-[0.82rem] font-medium text-accent" onClick={() => setAll((x) => !x)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}
