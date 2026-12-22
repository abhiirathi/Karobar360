"use client";
import { useMemo, useState } from "react";
import { FileDown, Share2 } from "lucide-react";
import { n0, today } from "@/lib/stone/calc";
import { catHead, cataloguePdf } from "@/lib/stone/cataloguePdf";
import { FINISHES } from "@/lib/stone/jobwork";
import { save } from "@/lib/stone/sheetExport";
import { MIN_CUTOFF, catalogueStock } from "@/lib/stone/stockcatalogue";
import { fileSrc } from "./files";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Filter, Grid, Note, NumIn } from "./ui";

/** Inventory → Gallery → PDF catalogue: the stock in hand with its photos, as a PDF to send to buyers. */
export default function PdfCatalogue({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const head = catHead(ctx.db.settings); // the selected firm's own details, or the company's
  const [thicknessMm, setThick] = useState(18);
  const [finish, setFinish] = useState("Polished");
  const [cutoff, setCutoff] = useState(MIN_CUTOFF);
  const [quality, setQuality] = useState("");
  const [photo, setPhoto] = useState<"with" | "all">("with");
  const [off, setOff] = useState<Set<string>>(new Set()); // left out by hand
  const [step, setStep] = useState<number | null>(null);
  const [made, setMade] = useState<File | null>(null);
  const [err, setErr] = useState("");

  const stock = useMemo(() => catalogueStock(ctx.db, ctx.root, { thicknessMm, finish, cutoff }), [ctx.db, ctx.root, thicknessMm, finish, cutoff]);
  const inPhoto = stock.items.filter((i) => photo === "all" || i.photos.length);
  const shown = inPhoto.filter((i) => !quality || i.quality === quality);
  const picked = shown.filter((i) => !off.has(i.key));
  const qualities = [...new Set(inPhoto.map((i) => i.quality))];
  const noPhoto = stock.items.filter((i) => !i.photos.length).length;
  const changed = () => { setMade(null); setErr(""); };
  const flip = (k: string) => { changed(); setOff((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; }); };
  const lowCut = cutoff < MIN_CUTOFF;
  const canShare = !!made && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [made] });

  const missing = [!head.logo && "logo", !head.phone && "phone", !ctx.db.settings.address?.trim() && "address"].filter(Boolean) as string[];

  const make = async () => {
    setErr(""); setStep(0);
    try {
      const { blob, unread } = await cataloguePdf(picked, head, fileSrc, setStep);
      const name = `stock-catalogue-${today()}.pdf`;
      save(blob, name);
      setMade(new File([blob], name, { type: "application/pdf" }));
      if (unread) setErr(`${unread} photo${unread === 1 ? "" : "s"} could not be read and ${unread === 1 ? "is" : "are"} left blank.`);
      else ctx.say("Catalogue saved", "good");
    } catch { setErr("The catalogue could not be made. Try again."); }
    setStep(null);
  };
  const share = async () => { if (made) try { await navigator.share({ files: [made], title: "Stock catalogue" }); } catch {} };

  return (
    <Drawer open wide title="PDF catalogue" sub="The stock in hand with its photos, to send to buyers." onClose={onClose}
      footer={<>
        <button className="btn btn-primary" disabled={step !== null || !picked.length || lowCut || !thicknessMm} onClick={make}><FileDown size={15} />{step !== null ? `Making ${step} of ${picked.length}…` : "Make PDF"}</button>
        {canShare && <button className="btn btn-quiet" onClick={share}><Share2 size={15} />Share</button>}
        <button className="btn btn-quiet" onClick={onClose}>Close</button>
        {err && <span className="text-sm text-neg">{err}</span>}
      </>}>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-surface p-4">
        {head.logo && <span className="grid h-14 w-24 shrink-0 place-items-center rounded-lg bg-white p-1"><img src={head.logo} alt="" className="max-h-full max-w-full object-contain" /></span>}
        <div className="min-w-0 flex-1 basis-48">
          <div className="font-medium">{head.company}</div>
          <div className="text-[0.84rem] text-ink-3">{[head.phone, head.address].filter(Boolean).join(" · ")}</div>
          {missing.length > 0 && <div className="text-[0.84rem] text-warn">Not added yet: {missing.join(", ")}</div>}
        </div>
        {ctx.edit("settings") && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { onClose(); ctx.go("settings", "company"); }}>{missing.length ? "Add in Settings" : "Change"}</button>}
      </div>
      <div className="rounded-2xl bg-surface p-4">
        <div className="font-medium">Stock not cut yet</div>
        <p className="mb-3 mt-0.5 text-[0.84rem] text-ink-3">Blocks go in like the rest, with the sq ft they should give at this thickness.</p>
        <Grid>
          <F label="Thickness"><NumIn value={thicknessMm} onChange={(v) => { changed(); setThick(v); }} suffix="mm" /></F>
          <F label="Polish type"><select className="field" value={finish} onChange={(e) => { changed(); setFinish(e.target.value); }}>{FINISHES.map((f) => <option key={f}>{f}</option>)}</select></F>
          <F label="Take off the estimate" err={lowCut ? `At least ${MIN_CUTOFF}%` : undefined}><NumIn value={cutoff} onChange={(v) => { changed(); setCutoff(v); }} suffix="%" /></F>
        </Grid>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Filter label="Show" value={photo} onChange={(v) => { changed(); setPhoto(v); }} options={[{ key: "with", label: "With photos", count: stock.items.length - noPhoto }, { key: "all", label: "All stock", count: stock.items.length }]} />
        {qualities.length > 1 && <Filter label="Quality" value={quality} onChange={(v) => { changed(); setQuality(v); }} options={[{ key: "", label: "All" }, ...qualities.map((v) => ({ key: v, label: v, count: inPhoto.filter((i) => i.quality === v).length }))]} />}
        <span className="ml-auto text-[0.86rem] text-ink-2">{picked.length} of {shown.length} selected</span>
      </div>
      {photo === "with" && noPhoto > 0 && <p className="mt-2 text-[0.82rem] text-ink-3">{noPhoto} without a photo left out. Add their photos in the Gallery.</p>}
      {stock.noSize.length > 0 && <div className="mt-3"><Note tone="warn">Size not entered, so left out: {stock.noSize.join(", ")}</Note></div>}

      {shown.length ? (
        <ul className="mt-3 divide-y divide-surface-2 rounded-2xl bg-surface">
          {shown.map((i) => (
            <li key={i.key}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-accent" checked={!off.has(i.key)} onChange={() => flip(i.key)} />
                {i.photos[0] ? <img src={fileSrc(i.photos[0])} alt="" loading="lazy" className="h-12 w-16 shrink-0 rounded-lg object-cover" /> : <span className="h-12 w-16 shrink-0 rounded-lg bg-surface-2" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.blockNo || i.lotNo}{i.blockNo && i.lotNo ? <span className="font-normal text-ink-3"> · {i.lotNo}</span> : null}</span>
                  <span className="block text-[0.82rem] text-ink-3">{i.quality} · {i.finish} · {i.thicknessMm} mm</span>
                </span>
                <span className="num shrink-0 text-[0.9rem] font-medium">{n0(i.sqft)} sq ft</span>
              </label>
            </li>
          ))}
        </ul>
      ) : <div className="mt-3 rounded-2xl bg-surface px-4 py-10 text-center text-ink-3">{stock.items.length ? "No stock with photos yet. Add photos in the Gallery." : "No stock to show."}</div>}
    </Drawer>
  );
}
