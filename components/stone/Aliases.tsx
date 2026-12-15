"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { cleanAliases } from "@/lib/stone/aliases";
import { F } from "./ui";

/**
 * Alias names of a block or lot: type a name and press Enter (or Add), as many as needed. A name typed but not added
 * yet is kept when the field is left. `known` are names used before for the same quality, added with one tap.
 */
export function AliasField({ value, onChange, actual, known = [], from, span = 3 }: {
  value: string[] | undefined; onChange: (v: string[] | undefined) => void;
  /** The actual name (quality), never repeated as an alias. */ actual: string;
  known?: string[];
  /** Names the lot already has from its block: shown, not editable here. */ from?: string[];
  span?: 1 | 2 | 3;
}) {
  const [q, setQ] = useState("");
  const list = value ?? [];
  const add = (text: string) => { setQ(""); if (text.trim()) onChange(cleanAliases([...list, ...text.split(",")], actual)); };
  const has = new Set([...list, ...(from ?? [])].map((x) => x.toLowerCase()));
  const offer = known.filter((x) => !has.has(x.toLowerCase())).slice(0, 6);
  return (
    <F box label="Alias names" span={span} hint={from?.length ? <>From the block: <span className="notranslate">{from.join(", ")}</span></> : "Other names this stone is sold by. Search finds it by any of them."}>
      <div className="flex gap-2">
        <input className="field min-w-0 flex-1" value={q} placeholder="Add another name" aria-label="Alias names" enterKeyHint="done"
          onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setQ(e.target.value))}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(q); } }}
          onBlur={() => add(q)} />
        <button type="button" className="btn btn-quiet btn-sm shrink-0" onClick={() => add(q)}><Plus size={14} />Add</button>
      </div>
      {(list.length > 0 || offer.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {list.map((x) => (
            <span key={x} className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent-soft py-1 pl-3 pr-1 text-[0.84rem]">
              <span className="notranslate truncate">{x}</span>
              <button type="button" className="grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-surface-2" aria-label={`Remove ${x}`} onClick={() => onChange(cleanAliases(list.filter((y) => y !== x), actual))}><X size={13} /></button>
            </span>
          ))}
          {offer.map((x) => <button key={x} type="button" className="chip !px-2.5 !py-1 text-[0.8rem]" onClick={() => onChange(cleanAliases([...list, x], actual))}><Plus size={12} className="mr-1 inline" /><span className="notranslate">{x}</span></button>)}
        </div>
      )}
    </F>
  );
}

/** The alias names under a block's or lot's quality in lists. Nothing when there are none. */
export function Aka({ names }: { names: string[] | undefined }) {
  return names?.length ? <span className="block text-[0.8rem] text-ink-3">Alias: <span className="notranslate">{names.join(", ")}</span></span> : null;
}
