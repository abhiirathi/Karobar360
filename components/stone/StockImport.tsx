"use client";
import { memo, useCallback, useMemo, useRef, useState, type ClipboardEvent } from "react";
import { Download, FileSpreadsheet, Plus, Upload, X } from "lucide-react";
import { qualities } from "@/lib/stone/costing";
import { draftScope, readDraft, useDraftSaver } from "@/lib/stone/drafts";
import { factories } from "@/lib/stone/factories";
import { defaultFirm, firmStage } from "@/lib/stone/firms";
import { godowns } from "@/lib/stone/godowns";
import { placePaste, planRows, stockSheet, type ColDef, type StockKind } from "@/lib/stone/importer";
import type { Ctx } from "./StoneApp";
import { Preview, useImport } from "./ImportData";
import { Drawer, useDimUnit } from "./ui";

export const canImportStock = (ctx: Ctx, kind: StockKind) => (kind === "blocks" ? ctx.edit("blocks") || ctx.edit("quarry") : ctx.edit("stock"));

const START = 10, STEP = 60;

/**
 * Many blocks or slab lots at once: the Excel template to download, a filled file to upload, or the same table to fill
 * on the screen (typed, or pasted from Excel). All of them end in the same check before anything is saved.
 */
export default function StockImport({ ctx, kind, onClose }: { ctx: Ctx; kind: StockKind; onClose: () => void }) {
  const what = kind === "blocks" ? "Blocks" : "Slabs";
  const im = useImport(ctx, { kind, label: what });
  const [dimU] = useDimUnit();
  const def = useMemo(() => stockSheet(kind, ctx.costs), [kind, ctx.costs]);
  const unitAt = def.cols.findIndex((c) => c.key === "unit");
  // The size unit is filled in with the one this person works in; a row with nothing else in it is empty.
  const blank = useCallback(() => def.cols.map((_, i) => (i === unitAt ? (dimU === "in" ? "inch" : dimU === "ft" ? "feet" : "cm") : "")), [def, unitAt, dimU]);
  const filled = (r: string[]) => r.some((x, i) => i !== unitAt && x.trim());
  const dKey = `${draftScope(ctx.mode, ctx.me)}:import:${kind}`;
  const [rows, setRows] = useState<string[][]>(() => {
    const was = (readDraft<string[][]>(dKey) ?? []).filter((r) => Array.isArray(r) && r.length === def.cols.length);
    return [...was, ...Array.from({ length: Math.max(1, START - was.length) }, blank)];
  });
  const n = rows.filter(filled).length;
  const discard = useDraftSaver(dKey, { label: kind === "blocks" ? "Import blocks" : "Import slabs", detail: n ? `${n} rows` : undefined, view: "inventory", sub: `${kind}:import` }, rows.filter(filled));
  const [show, setShow] = useState(STEP);
  const [bad, setBad] = useState<Map<number, string>>(new Map());
  const [over, setOver] = useState(false);
  const table = useRef<HTMLTableElement>(null);

  const set = useCallback((i: number, j: number, v: string) => setRows((rs) => rs.map((r, k) => (k === i ? r.map((x, m) => (m === j ? v : x)) : r))), []);
  const drop = useCallback((i: number) => { setBad(new Map()); setRows((rs) => (rs.length > 1 ? rs.filter((_, k) => k !== i) : [blank()])); }, [blank]);
  const paste = useCallback((e: ClipboardEvent, i: number, j: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // one value: an ordinary paste
    e.preventDefault();
    const cells = placePaste(def, text, i, j);
    setBad(new Map());
    setRows((rs) => {
      const out = rs.map((r) => [...r]);
      for (const [a, b, v] of cells) { while (out.length <= a) out.push(blank()); if (v || b !== unitAt) out[a][b] = v; }
      return out;
    });
  }, [def, blank, unitAt]);
  /** Enter goes to the same column of the next row, as in Excel. */
  const enter = useCallback((i: number, j: number) => {
    setRows((rs) => (i + 1 < rs.length ? rs : [...rs, blank()]));
    setTimeout(() => table.current?.querySelector<HTMLInputElement>(`[data-cell="${i + 1}:${j}"]`)?.focus(), 0);
  }, [blank]);

  const check = () => {
    const plan = planRows(rows.map((r) => (filled(r) ? r : [])), ctx.root, kind, { costs: ctx.costs, masters: ctx.edit("parties") });
    setBad(new Map(plan.issues.filter((x) => x.row).map((x) => [x.row - 1, x.text])));
    im.setFileName("Filled here");
    im.setPlan(plan);
  };

  const lists: Record<string, string[]> = useMemo(() => ({
    variety: qualities(ctx.root), godown: godowns(ctx.root), factory: factories(ctx.root).map((p) => p.company),
    supplier: ctx.root.parties.filter((p) => p.kind === "supplier").map((p) => p.company), blockNo: kind === "slabs" ? ctx.root.blocks.map((b) => b.no) : [],
    finish: ["Polished", "Honed", "Leather", "Flamed", "Rough-cut"],
  }), [ctx.root, kind]);
  const opts = (c: ColDef) => c.opts?.map((o) => o[0]) ?? lists[c.key] ?? [];
  // From All firms: blocks go to distribution when there is one, then to the unit; slabs to distribution.
  const firms = useMemo(() => {
    if (ctx.firm || ctx.firms.length < 2) return undefined;
    const first = [...ctx.firms].sort((a, b) => firmStage(b) - firmStage(a))[0] ?? defaultFirm(ctx.firms, "blocks");
    return [first, ...ctx.firms.filter((f) => f.id !== first.id && (kind === "blocks" || !f.modules.quarry || f.modules.processing || f.modules.depot))];
  }, [ctx.firm, ctx.firms, kind]);

  return (
    <Drawer open wide page title={kind === "blocks" ? "Import blocks from Excel" : "Import slabs from Excel"} sub="Upload a filled template, or fill the same table here. You see a check of every row before anything is saved." onClose={onClose}
      footer={<>
        <button className="btn btn-primary" disabled={!n} onClick={check}>{n ? `Check and import ${n} row${n > 1 ? "s" : ""}` : "Check and import"}</button>
        <button className="btn btn-quiet" onClick={() => { discard(); onClose(); }}>Cancel</button>
        {!n && <span className="text-sm text-ink-3">Fill a row below, or upload a file</span>}
      </>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-4 rounded-2xl bg-surface p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2"><FileSpreadsheet size={18} /></span>
          <div className="min-w-0 flex-1"><div className="font-medium">1. Get the template</div><p className="text-[0.84rem] text-ink-2">{kind === "blocks" ? "One row per block. Row 2 shows an example." : "One row per lot. Row 2 shows an example."}</p></div>
          <button className="btn btn-quiet btn-sm" onClick={im.template} disabled={!!im.busy}><Download size={14} />{im.busy === "template" ? "Preparing…" : "Download template"}</button>
        </div>
        <div className={`flex items-center gap-4 rounded-2xl p-4 transition-colors ${over ? "bg-accent-soft" : "bg-surface"}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); im.read(e.dataTransfer.files?.[0]); }}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2"><Upload size={18} /></span>
          <div className="min-w-0 flex-1"><div className="font-medium">2. Upload it filled</div><p className="text-[0.84rem] text-ink-2">Choose the file, or drop it here.</p></div>
          <button className="btn btn-primary btn-sm" onClick={im.pick} disabled={!!im.busy}><Upload size={14} />{im.busy === "read" ? "Reading…" : "Upload filled file"}</button>
        </div>
      </div>
      {im.fileInput}

      <div className="mt-6 min-w-0">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-[0.95rem] font-semibold">Or fill it here</h3><span className="text-[0.82rem] text-ink-3">Copy rows in Excel and paste them on any cell</span></div>
        <div className="scroll-thin max-h-[60vh] overflow-auto rounded-2xl bg-surface">
          <table ref={table} className="text-left text-[0.86rem]">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-20 bg-surface-2 px-2 py-2 text-center text-[0.76rem] font-medium text-ink-3">#</th>
                {def.cols.map((c) => <th key={c.key} title={c.note} className="sticky top-0 z-10 whitespace-nowrap bg-surface-2 px-2.5 py-2 text-[0.78rem] font-medium text-ink-2" style={{ minWidth: Math.max(84, (c.w ?? 14) * 8) }}>{c.h}{c.req && <span className="ml-0.5 text-neg">*</span>}</th>)}
                <th className="sticky top-0 z-10 bg-surface-2"><span className="sr-only">Remove row</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, show).map((r, i) => <Line key={i} i={i} r={r} cols={def.cols} kind={kind} bad={bad.get(i)} onSet={set} onPaste={paste} onEnter={enter} onDrop={drop} />)}
            </tbody>
          </table>
        </div>
        {def.cols.map((c) => opts(c).length > 0 && <datalist key={c.key} id={`imp-${kind}-${c.key}`}>{opts(c).slice(0, 400).map((x) => <option key={x} value={x} />)}</datalist>)}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setRows((rs) => [...rs, ...Array.from({ length: 10 }, blank)]); setShow((x) => Math.max(x, rows.length + 10)); }}><Plus size={14} />Add 10 rows</button>
          {rows.length > show && <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShow((x) => x + 200)}>{`Show more rows (${rows.length - show} hidden)`}</button>}
          <span className="text-[0.82rem] text-ink-3">{kind === "blocks" ? "Block no. and quality are needed, with the size or the weight. The rest can be added later." : "Lot no. and quality are needed, with the total sq ft or the slabs and their size. The rest can be added later."}</span>
        </div>
      </div>
      {im.plan && <Preview plan={im.plan} fileName={im.fileName} ctx={ctx} stay firms={firms} onClose={() => im.setPlan(null)} onDone={() => { discard(); onClose(); }} />}
    </Drawer>
  );
}

const Line = memo(function Line({ i, r, cols, kind, bad, onSet, onPaste, onEnter, onDrop }: {
  i: number; r: string[]; cols: ColDef[]; kind: StockKind; bad?: string;
  onSet: (i: number, j: number, v: string) => void; onPaste: (e: ClipboardEvent, i: number, j: number) => void; onEnter: (i: number, j: number) => void; onDrop: (i: number) => void;
}) {
  return (
    <tr className={`border-t border-surface-2 ${bad ? "bg-warn-soft" : ""}`}>
      <td title={bad} className={`num sticky left-0 z-10 px-2 text-center text-[0.76rem] ${bad ? "bg-warn-soft font-semibold text-warn" : "bg-surface text-ink-3"}`}>{i + 1}</td>
      {cols.map((c, j) => (
        <td key={c.key} className="p-0">
          <input data-cell={`${i}:${j}`} aria-label={`${c.h}, row ${i + 1}`} value={r[j]} placeholder={i === 0 ? c.eg : undefined} inputMode={c.kind === "num" ? "decimal" : undefined} autoComplete="off"
            list={c.opts || ["variety", "godown", "factory", "supplier", "blockNo", "finish"].includes(c.key) ? `imp-${kind}-${c.key}` : undefined}
            className={`notranslate w-full bg-transparent px-2.5 py-2 outline-none placeholder:text-ink-3/60 focus:bg-accent-soft ${c.kind === "num" ? "num text-right" : ""}`}
            onChange={(e) => onSet(i, j, e.target.value)} onPaste={(e) => onPaste(e, i, j)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(i, j); } }} />
        </td>
      ))}
      <td className="px-1"><button type="button" aria-label={`Remove row ${i + 1}`} title="Remove row" tabIndex={-1} className="rounded-full p-1.5 text-ink-3 hover:bg-neg-soft hover:text-neg" onClick={() => onDrop(i)}><X size={14} /></button></td>
    </tr>
  );
});
