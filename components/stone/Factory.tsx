"use client";
import { useState } from "react";
import { n0, today } from "@/lib/stone/calc";
import { factories, factoryNamed, factoryName, factoryOf, factoryStock } from "@/lib/stone/factories";
import { emptyParty } from "@/lib/stone/seed";
import type { Block, Party, StoneDB } from "@/lib/stone/types";
import { PartyForm } from "./Parties";
import { F, Pick } from "./ui";

type At = { factory?: string; factoryId?: string };

/** Optional: the factory the block is lying at, from Masters → Factories. A new one is added here with its details. */
export function FactoryField({ db, value, onChange, onAddParty }: {
  /** The whole group's data. */ db: StoneDB; value: At; onChange: (v: At) => void;
  /** Saves a new factory in Masters. Left out when the person may not change Masters. */ onAddParty?: (p: Party) => void;
}) {
  const [add, setAdd] = useState<Party | null>(null);
  const at = factoryOf(db, value), name = factoryName(db, value);
  const pick = (p?: Party) => onChange(p ? { factory: p.company, factoryId: p.id } : { factory: undefined, factoryId: undefined });
  const start = (q: string) => { const hit = factoryNamed(db, q); if (hit) pick(hit); else setAdd({ ...emptyParty("factory"), company: q, state: db.settings.state }); };
  return (
    <>
      <F box label="Factory name (optional)" hint={at ? [at.city, at.phone].filter(Boolean).join(" · ") || "The factory where the block is placed" : "The factory where the block is placed"}>
        <Pick fit placeholder={name || "Choose factory"} search="Search factory, city or mobile…" empty={onAddParty ? "No factory found" : "No factory found. Add it under Masters → Factories."}
          onPick={(id) => pick(factories(db).find((p) => p.id === id))} onAdd={onAddParty ? start : undefined} addLabel="Add new factory"
          options={[...(name ? [{ v: "", l: "No factory" }] : []), ...factories(db).map((p) => ({ v: p.id, l: p.company, sub: [p.city, p.phone].filter(Boolean).join(" · "), find: `${p.name} ${p.contact} ${p.gstin}` }))]} />
      </F>
      {add && onAddParty && <PartyForm initial={add} can inUse={false} taken={factories(db).map((p) => p.company)} onClose={() => setAdd(null)}
        onSave={(p) => { const n = { ...p, createdAt: p.createdAt || today() }; onAddParty(n); pick(n); setAdd(null); }} />}
    </>
  );
}

const FIRST = 8;

/** How many blocks are available at each factory. Pressing one shows only its blocks in the list below. `value` is a factory's key. */
export function FactoryStats({ db, blocks, value, onChange }: { db: StoneDB; blocks: Block[]; value: string | null; onChange: (v: string | null) => void }) {
  const [all, setAll] = useState(false);
  const rows = factoryStock(db, blocks);
  const named = rows.filter((r) => r.key);
  if (!rows.length) return null;
  if (!named.length) return <p className="mt-4 text-[0.82rem] text-ink-3">To see how many blocks each factory has, open a block, press Edit and choose its factory.</p>;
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
          const on = value === r.key;
          return (
            <button key={r.key || "-"} type="button" aria-pressed={on} onClick={() => onChange(on ? null : r.key)}
              className={`min-w-0 rounded-2xl px-4 py-3 text-left transition-colors ${on ? "bg-accent-soft" : "bg-surface hover:bg-surface-2"}`}>
              <span className={`block truncate text-[0.86rem] ${r.key ? "notranslate text-ink-2" : "text-ink-3"}`} title={r.name || undefined}>{r.name || "No factory name"}</span>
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
