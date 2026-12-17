"use client";
import { useState } from "react";
import { PackagePlus, Plus, Trash2 } from "lucide-react";
import { n0, n2, rs, rs2, slabTonnes, nt } from "@/lib/stone/calc";
import { knownAliases } from "@/lib/stone/aliases";
import { qualities, qualityOf } from "@/lib/stone/costing";
import { blankDirect, directMissing, directSlabs, directSqft, makeDirectLot, sizedSqft, type DirectLot, type SizeRow } from "@/lib/stone/directlot";
import { draftScope, readDraft, useDraftSaver } from "@/lib/stone/drafts";
import { firmStage } from "@/lib/stone/firms";
import { nextLotNo, slabArea } from "@/lib/stone/slabs";
import type { Grade, StoneType } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { AliasField } from "./Aliases";
import { PhotoRow } from "./StockCount";
import { DimIn, DimUnitPick, Drawer, F, Grid, NumIn, Section, Sel, TextIn, readPhoto, useDimUnit } from "./ui";

/** Firms that can hold slab stock of their own, distribution first. */
export const depotsOf = (ctx: Ctx) => ctx.firms.filter((f) => f.modules.depot || f.modules.trading).sort((a, b) => firmStage(b) - firmStage(a));
export const canAddSlabs = (ctx: Ctx) => (ctx.mods.depot || ctx.mods.trading) && ctx.edit("stock");

/**
 * Slabs straight into depot stock, with no block behind them. `keep` carries the quality, finish and rack over from
 * the lot just saved, for people entering their whole yard one lot after another.
 */
export default function AddSlabs({ ctx, keep, onAgain, onClose }: { ctx: Ctx; keep?: DirectLot; onAgain: (f: DirectLot) => void; onClose: () => void }) {
  const C = ctx.costs;
  const [dimU, setDimU] = useDimUnit();
  const depots = depotsOf(ctx);
  const pickFirm = !ctx.firm && depots.length > 1;
  const dKey = `${draftScope(ctx.mode, ctx.me)}:addslabs`;
  const [f, setF] = useState<DirectLot>(() => {
    const blank = blankDirect(nextLotNo(ctx.root), ctx.firm ? "" : depots[0]?.id ?? "");
    if (keep) return { ...keep, lotNo: blank.lotNo, sizes: blank.sizes, sqft: 0, tonnes: 0 };
    return { ...blank, ...(readDraft<DirectLot>(dKey) ?? {}) };
  });
  const [photos, setPhotos] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const discardDraft = useDraftSaver(dKey, { label: "Create new slab", detail: f.variety || undefined, view: "inventory", sub: "slabs:add" }, f);
  const set = <K extends keyof DirectLot>(k: K, v: DirectLot[K]) => setF((x) => ({ ...x, [k]: v }));
  const setSize = (i: number, p: Partial<SizeRow>) => setF((x) => ({ ...x, sizes: x.sizes.map((s, j) => (j === i ? { ...s, ...p } : s)) }));
  const pickQuality = (v: string) => setF((x) => ({ ...x, variety: v, stoneType: qualityOf(ctx.db, v)?.stoneType ?? x.stoneType }));

  const total = directSqft(f);
  const auto = sizedSqft(f);
  const autoT = slabTonnes(total, f.thicknessMm, ctx.root.settings.density || 2.7);
  const missing = directMissing(f, ctx.root.lots.map((l) => l.lotNo));
  const save = (again: boolean) => {
    if (missing) return setTried(true);
    const lot = makeDirectLot(f, photos);
    ctx.update((d) => { d.lots.push(lot); });
    discardDraft();
    ctx.say(`Lot ${lot.lotNo} added to stock`, "good");
    if (again) onAgain(f); else onClose();
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const urls: string[] = [];
    for (const x of Array.from(files).slice(0, 6)) { try { urls.push(await readPhoto(x)); } catch {} }
    setPhotos((x) => [...x, ...urls].slice(0, 6));
  };

  return (
    <Drawer open wide page title="Create new slab" sub="Slabs straight into depot stock, without a block. Fields marked * are needed; prices can be filled later." onClose={onClose}
      footer={<>
        <button className="btn btn-primary" onClick={() => save(false)}><PackagePlus size={15} />Add to stock</button>
        <button className="btn btn-quiet" onClick={() => save(true)}>Save and add another</button>
        <button className="btn btn-quiet max-sm:hidden" onClick={() => { discardDraft(); onClose(); }}>Cancel</button>
        {tried && missing && <span role="alert" className="text-sm text-neg">{missing}</span>}
      </>}>
      <Section title="Stone">
        <Grid cols={3}>
          {pickFirm && <F label="Belongs to *" span={3}><Sel value={f.firmId} onChange={(v) => set("firmId", v)} options={depots.map((x) => ({ v: x.id, l: x.name }))} /></F>}
          <F label="Lot no. *" hint="Next in your series; type over it if needed"><TextIn value={f.lotNo} onChange={(v) => set("lotNo", v)} upper /></F>
          <F label="Quality (actual name) *" span={2}><TextIn value={f.variety} onChange={pickQuality} list="add-quals" placeholder="Morwad White" /><datalist id="add-quals">{qualities(ctx.db).map((x) => <option key={x} value={x} />)}</datalist></F>
          <AliasField value={f.aliases} onChange={(v) => set("aliases", v)} actual={f.variety} known={knownAliases(ctx.root, f.variety)} />
          <F label="Stone"><Sel value={f.stoneType} onChange={(v) => set("stoneType", v as StoneType)} options={["marble", "granite", "sandstone", "quartzite", "onyx", "other"].map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          <F label="Finish"><Sel value={f.finish} onChange={(v) => set("finish", v)} options={["Polished", "Honed", "Leather", "Flamed", "Rough-cut"].map((v) => ({ v, l: v }))} /></F>
          <F label="Grade"><Sel value={f.grade} onChange={(v) => set("grade", v as Grade)} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
        </Grid>
      </Section>

      <Section title="Size and weight" aside={<DimUnitPick unit={dimU} onChange={setDimU} />}>
        <div className="grid gap-2">
          {f.sizes.map((s, i) => (
            <div key={i} className="grid grid-cols-2 items-start gap-3 rounded-2xl bg-surface p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <F label="Slabs *"><NumIn value={s.slabs} onChange={(v) => setSize(i, { slabs: Math.max(0, Math.round(v)) })} /></F>
              <F label={f.sqft ? "Slab length" : "Slab length *"}><DimIn value={s.l} onChange={(v) => setSize(i, { l: v })} unit={dimU} /></F>
              <F label={f.sqft ? "Slab height" : "Slab height *"} hint={s.l > 0 && s.w > 0 ? `${n2(slabArea(s.l, s.w))} sq ft per slab` : undefined}><DimIn value={s.w} onChange={(v) => setSize(i, { w: v })} unit={dimU} /></F>
              {f.sizes.length > 1 && <button type="button" className="btn btn-quiet btn-sm self-center justify-self-end !px-2" aria-label="Remove this size" onClick={() => setF((x) => ({ ...x, sizes: x.sizes.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-quiet btn-sm mt-2" onClick={() => setF((x) => ({ ...x, sizes: [...x.sizes, { slabs: 0, l: 0, w: 0 }] }))}><Plus size={14} />Add another size</button>
        <div className="mt-4"><Grid cols={3}>
          <F label="Thickness *"><NumIn value={f.thicknessMm} onChange={(v) => set("thicknessMm", v)} suffix="mm" /></F>
          <F label="Total sq ft" hint={f.sqft ? (auto ? <>{`${n2(auto)} sq ft from the size`} · <button type="button" className="underline" onClick={() => set("sqft", 0)}>Use the size</button></> : "Typed. The size can be added later.") : auto ? `Empty = ${n2(auto)} sq ft from the size` : "From the size. Type it if measured differently; then the size is not needed."}><NumIn value={f.sqft} onChange={(v) => set("sqft", v)} suffix="sq ft" /></F>
          <F label="Total weight" hint={f.tonnes ? (autoT ? `About ${nt(autoT)} t by size` : undefined) : autoT ? `Empty = ${nt(autoT)} t from the size` : "Worked out from size and thickness. Type it if weighed."}><NumIn value={f.tonnes} onChange={(v) => set("tonnes", v)} suffix="t" /></F>
        </Grid></div>
      </Section>

      <Section title="Price (optional)">
        <Grid>
          {C && <F label="Cost price" hint="What it cost you, with freight. Margins need it."><NumIn value={f.costRate} onChange={(v) => set("costRate", v)} suffix="₹/sq ft" /></F>}
          <F label="Selling price" hint="Your list price. Can be set later."><NumIn value={f.listRate} onChange={(v) => set("listRate", v)} suffix="₹/sq ft" /></F>
        </Grid>
        <p className="mt-2 text-[0.82rem] text-ink-3">Payment due to a supplier for these slabs? Enter them under <button type="button" className="underline" onClick={() => ctx.go("purchases", "slabs:new")}>Slabs bought</button> instead, so the bill shows in your dues.</p>
      </Section>

      <Section title="Where it is">
        <Grid cols={3}>
          <F label="Rack / A-frame"><TextIn value={f.location} onChange={(v) => set("location", v)} /></F>
          <F label="In stock since"><TextIn type="date" value={f.date} onChange={(v) => set("date", v)} /></F>
          <F label="Note"><TextIn value={f.note} onChange={(v) => set("note", v)} /></F>
        </Grid>
      </Section>
      <Section title="Photos">
        <PhotoRow photos={photos} onAdd={addPhotos} onRemove={(i) => setPhotos((x) => x.filter((_, j) => j !== i))} />
      </Section>

      {total > 0 && (
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
          <span><b className="num">{n0(directSlabs(f))}</b> slabs</span>
          <span><b className="num">{n2(total)}</b> sq ft</span>
          <span><b className="num">{nt(f.tonnes || autoT)}</b> t</span>
          {C && f.costRate > 0 && <span>Stock value <b className="num">{rs(f.costRate * total)}</b></span>}
          {C && f.costRate > 0 && f.listRate > 0 && <span>Margin <b className="num">{rs2(f.listRate - f.costRate)}</b>/sq ft</span>}
        </div>
      )}
    </Drawer>
  );
}
