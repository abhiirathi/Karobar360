"use client";
import { useState } from "react";
import { PackagePlus } from "lucide-react";
import { cbm, n2, rs, nt } from "@/lib/stone/calc";
import { knownAliases } from "@/lib/stone/aliases";
import { qualities, qualityOf } from "@/lib/stone/costing";
import { blankDirectBlock, directBlockMissing, makeDirectBlock, sizeTonnes, type DirectBlock } from "@/lib/stone/directblock";
import { draftScope, readDraft, useDraftSaver } from "@/lib/stone/drafts";
import { godowns } from "@/lib/stone/godowns";
import { nextBlockNoOffered } from "@/lib/stone/numbering";
import type { Block, Grade, RateBasis, StoneType } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { depotsOf } from "./AddSlabs";
import { AliasField } from "./Aliases";
import { cleanFactory } from "@/lib/stone/factories";
import { FactoryField } from "./Factory";
import { PhotoRow } from "./StockCount";
import { DimIn, DimUnitPick, Drawer, F, Grid, NumIn, Section, Sel, TextIn, readPhoto, useDimUnit } from "./ui";

export const canAddBlock = (ctx: Ctx) => (ctx.mods.depot || ctx.mods.trading) && ctx.edit("blocks");

/** A block straight into distribution stock, without a supplier bill. `keep` carries the quality and place over from the one just saved. */
export default function AddBlock({ ctx, keep, onAgain, onClose }: { ctx: Ctx; keep?: DirectBlock; onAgain: (f: DirectBlock) => void; onClose: () => void }) {
  const C = ctx.costs;
  const [dimU, setDimU] = useDimUnit();
  const depots = depotsOf(ctx);
  const pickFirm = !ctx.firm && depots.length > 1;
  const gds = godowns(ctx.db);
  const density = ctx.root.settings.density || 2.7;
  const dKey = `${draftScope(ctx.mode, ctx.me)}:addblock`;
  const [f, setF] = useState<DirectBlock>(() => {
    const blank = blankDirectBlock(nextBlockNoOffered(ctx.root), ctx.firm ? "" : depots[0]?.id ?? "", gds[0] ?? "");
    if (keep) return { ...keep, no: blank.no, l: 0, w: 0, h: 0, tonnes: 0, note: "" };
    return { ...blank, ...(readDraft<DirectBlock>(dKey) ?? {}) };
  });
  const [photos, setPhotos] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const discardDraft = useDraftSaver(dKey, { label: "Create new block", detail: f.variety || undefined, view: "inventory", sub: "blocks:add" }, f);
  const set = <K extends keyof DirectBlock>(k: K, v: DirectBlock[K]) => setF((x) => ({ ...x, [k]: v }));
  const pickQuality = (v: string) => setF((x) => ({ ...x, variety: v, stoneType: qualityOf(ctx.db, v)?.stoneType ?? x.stoneType }));

  const vol = cbm(f as unknown as Block);
  const autoT = sizeTonnes(f, density);
  const t = f.tonnes || autoT;
  const value = f.rate * (f.rateBasis === "cbm" ? vol : t);
  const missing = directBlockMissing(f, ctx.root.blocks.map((b) => b.no));
  const save = (again: boolean) => {
    if (missing) return setTried(true);
    const b = makeDirectBlock({ ...f, factory: cleanFactory(ctx.root, f.factory) }, density, photos);
    ctx.update((d) => { d.blocks.push(b); });
    discardDraft();
    ctx.say(`Block ${b.no} added to stock`, "good");
    if (again) onAgain(f); else onClose();
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const urls: string[] = [];
    for (const x of Array.from(files).slice(0, 6)) { try { urls.push(await readPhoto(x)); } catch {} }
    setPhotos((x) => [...x, ...urls].slice(0, 6));
  };

  return (
    <Drawer open wide page title="Create new block" sub="A block straight into distribution stock, without a supplier bill. Fields marked * are needed; the price can be filled later." onClose={onClose}
      footer={<>
        <button className="btn btn-primary" onClick={() => save(false)}><PackagePlus size={15} />Add to stock</button>
        <button className="btn btn-quiet" onClick={() => save(true)}>Save and add another</button>
        <button className="btn btn-quiet max-sm:hidden" onClick={() => { discardDraft(); onClose(); }}>Cancel</button>
        {tried && missing && <span role="alert" className="text-sm text-neg">{missing}</span>}
      </>}>
      <Section title="Stone">
        <Grid cols={3}>
          {pickFirm && <F label="Belongs to *" span={3}><Sel value={f.firmId} onChange={(v) => set("firmId", v)} options={depots.map((x) => ({ v: x.id, l: x.name }))} /></F>}
          <F label="Block no. *" hint="Type over it if the block is marked differently"><TextIn value={f.no} onChange={(v) => set("no", v)} upper placeholder="e.g. MW-233" /></F>
          <F label="Quality (actual name) *" span={2}><TextIn value={f.variety} onChange={pickQuality} list="addb-quals" placeholder="Makrana Albeta" /><datalist id="addb-quals">{qualities(ctx.db).map((x) => <option key={x} value={x} />)}</datalist></F>
          <AliasField value={f.aliases} onChange={(v) => set("aliases", v)} actual={f.variety} known={knownAliases(ctx.root, f.variety)} />
          <F label="Stone"><Sel value={f.stoneType} onChange={(v) => set("stoneType", v as StoneType)} options={["marble", "granite", "sandstone", "quartzite", "onyx", "other"].map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          <F label="Grade"><Sel value={f.grade} onChange={(v) => set("grade", v as Grade)} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
          <F label="Quarry / mine"><TextIn value={f.mine} onChange={(v) => set("mine", v)} placeholder="e.g. Ulodi quarry, Makrana" /></F>
        </Grid>
      </Section>

      <Section title="Size and weight" aside={<DimUnitPick unit={dimU} onChange={setDimU} />}>
        <Grid cols={3}>
          <F label="Length *"><DimIn value={f.l} onChange={(v) => set("l", v)} unit={dimU} /></F>
          <F label="Width *"><DimIn value={f.w} onChange={(v) => set("w", v)} unit={dimU} /></F>
          <F label="Height *"><DimIn value={f.h} onChange={(v) => set("h", v)} unit={dimU} /></F>
          <F label="Weight" hint={f.tonnes ? (autoT ? `About ${nt(autoT)} t by size` : undefined) : autoT ? `Empty = ${nt(autoT)} t from the size` : "Worked out from the size. Type it if weighed."}><NumIn value={f.tonnes} onChange={(v) => set("tonnes", v)} suffix="t" /></F>
        </Grid>
      </Section>

      {C && (
        <Section title="Price (optional)">
          <Grid>
            <F label="Cost price" hint="What it cost you, with freight. Margins need it."><NumIn value={f.rate} onChange={(v) => set("rate", v)} suffix={f.rateBasis === "cbm" ? "₹/CBM" : "₹/t"} /></F>
            <F label="Priced"><Sel value={f.rateBasis} onChange={(v) => set("rateBasis", v as RateBasis)} options={[{ v: "tonne", l: "Per tonne" }, { v: "cbm", l: "Per CBM" }]} /></F>
          </Grid>
          <p className="mt-2 text-[0.82rem] text-ink-3">Payment due to a supplier for this block? Enter it under <button type="button" className="underline" onClick={() => ctx.go("purchases", "domestic:new")}>Purchases</button> instead, so the bill shows in your dues.</p>
        </Section>
      )}

      <Section title="Where it is">
        <Grid cols={3}>
          <F label="Godown / yard">{gds.length ? <Sel value={f.godown} onChange={(v) => set("godown", v)} placeholder="Choose godown" options={[...new Set([...gds, f.godown])].filter(Boolean).map((g) => ({ v: g, l: g }))} /> : <TextIn value={f.godown} onChange={(v) => set("godown", v)} />}</F>
          <FactoryField db={ctx.root} value={f.factory} onChange={(v) => set("factory", v)} />
          <F label="In stock since"><TextIn type="date" value={f.date} onChange={(v) => set("date", v)} /></F>
          <F label="Note" span={3}><TextIn value={f.note} onChange={(v) => set("note", v)} /></F>
        </Grid>
      </Section>
      <Section title="Photos">
        <PhotoRow photos={photos} onAdd={addPhotos} onRemove={(i) => setPhotos((x) => x.filter((_, j) => j !== i))} />
      </Section>

      {vol > 0 && (
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-1 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
          <span><b className="num">{n2(vol)}</b> CBM</span>
          <span><b className="num">{nt(t)}</b> t</span>
          {C && value > 0 && <span>Stock value <b className="num">{rs(value)}</b></span>}
        </div>
      )}
    </Drawer>
  );
}
