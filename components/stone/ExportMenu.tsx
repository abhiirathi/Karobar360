"use client";
import { useState } from "react";
import { Download } from "lucide-react";

/** A small "Export" button with a menu of formats. */
export default function ExportMenu({ label, items, up }: { label: string; items: { label: string; run: () => void | Promise<void> }[]; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button type="button" className="btn btn-quiet btn-sm" aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((o) => !o)}><Download size={14} />{busy ? "Preparing…" : label}</button>
      {open && (
        <ul role="menu" className={`absolute right-0 z-40 min-w-[15rem] rounded-2xl border border-surface-2 bg-ground p-1 shadow-xl ${up ? "bottom-full mb-1.5" : "mt-1.5"}`}>
          {items.map((it) => (
            <li key={it.label}><button type="button" role="menuitem" className="w-full rounded-xl px-3 py-2 text-left text-[0.88rem] hover:bg-surface-2"
              onClick={async () => { setOpen(false); setBusy(true); try { await it.run(); } finally { setBusy(false); } }}>{it.label}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
