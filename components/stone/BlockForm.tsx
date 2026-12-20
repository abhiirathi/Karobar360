"use client";
import { blockWhy } from "@/lib/stone/remove";
import { useMemo, useState } from "react";
import { ArrowRightLeft, Camera, Trash2, Truck } from "lucide-react";
import { baseCost, cbm, mineMonth, mineWindow, months, n2, purchaseValue, rs, today, uid, weightCheck, nt } from "@/lib/stone/calc";
import { defaultFirm, kindLabel } from "@/lib/stone/firms";
import { emptyBlock } from "@/lib/stone/seed";
import { ownMines, qualities } from "@/lib/stone/costing";
import type { Block, Firm, Party, StoneDB } from "@/lib/stone/types";
import { STATUS_LABEL, godowns } from "@/lib/stone/godowns";
import { blockProblems, type BlockProblem } from "@/lib/stone/required";
import { nextBlockNoOffered } from "@/lib/stone/numbering";
import { Area, DimIn, DimScale, DimUnitPick, Drawer, F, Grid, Note, NumIn, PerTonIn, PerTonPick, Section, Sel, TextIn, perTonHint, readPhoto, useDimUnit, usePerTonne, DelButton } from "./ui";
import { cleanAliases, knownAliases } from "@/lib/stone/aliases";
import { AliasField } from "./Aliases";
import { isDirectBlock } from "@/lib/stone/directblock";
import { placeAt } from "@/lib/stone/factories";
import { FactoryField } from "./Factory";
import { fileSrc } from "./files";

export { STATUS_LABEL };

export const VARIETIES = [
  "Makrana Albeta", "Makrana Kumari", "Makrana Dungri", "Morwad White", "Rajnagar White", "Agariya White", "Banswara White",
  "Udaipur Green", "Rajsamand Pink", "Ambaji White", "Indian Statuario", "Toronto Brown", "Jalore Rosy Pink", "Lakha Red",
  "Kota Stone", "Burdur Beige", "Volakas White", "Carrara White", "Botticino Classico", "Emperador Dark",
];

export type BlockMode = "own" | "purchase" | "import" | "receive" | "edit";

export default function BlockForm({ db, group, rateDb, initial, mode, onSave, onDelete, onClose, costs = true, onTransfer, onSaveSend, firms, onAddParty }: {
  /** Saves a new factory in Masters; left out when the person may not change Masters. */
  onAddParty?: (p: Party) => void;
  costs?: boolean;
  /** Group view of several firms: the new block must be put in one of them. */
  firms?: Firm[];
  onTransfer?: () => void;
  /** New quarry block: save it and go straight on to sending it to the manufacturing unit. */
  onSaveSend?: (b: Block) => void;
  db: StoneDB;
  /** The whole group, so a block number is unique across every firm. */
  group?: StoneDB;
  /** Quarry figures to take the latest cost per tonne from (blocks this mine extracted). */
  rateDb?: StoneDB;
  initial: Block | null;
  mode: BlockMode;
  onSave: (b: Block) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}) {
  const S = db.settings;
  const mines = ownMines(db);
  const gds = godowns(db);
  const lastMineRate = useMemo(() => {
    // Last 30 days at the quarry, else the latest month with blocks: cost of every block extracted, wherever it is now.
    const src = rateDb ?? db;
    const w = mineWindow(src, 30);
    if (w.perTonne && w.tonnes) return Math.round(w.perTonne);
    const ms = months(src).reverse();
    for (const m of ms) {
      const x = mineMonth(src, null, m);
      if (x.perTonne) return Math.round(x.perTonne);
    }
    return 0;
  }, [db, rateDb]);

  const [b, setB] = useState<Block>(() => {
    if (initial) return structuredClone(initial);
    const e = emptyBlock();
    e.date = today();
    e.no = nextBlockNoOffered(db);
    if (mode === "import") {
      e.source = "import";
      e.status = "godown";
      e.godown = gds[0] ?? "";
      e.rateBasis = "cbm";
      e.receivedOn = today();
    } else if (mode === "own") {
      e.source = "own_mine";
      e.mine = mines[0] ?? "";
      e.status = "at_mine";
      e.rate = lastMineRate;
    } else {
      e.status = "godown";
      e.godown = gds[0] ?? "";
    }
    return e;
  });
  const set = <K extends keyof Block>(k: K, v: Block[K]) => { setErr(""); setB((x) => ({ ...x, [k]: v })); };
  const pickFirm = !initial && !!firms && firms.length > 1;
  const firmFor = (src: Block["source"]) => defaultFirm(firms ?? [], src === "own_mine" ? "quarry" : "blocks")?.id ?? "";
  const [firmId, setFirmId] = useState(() => (pickFirm ? firmFor(mode === "own" ? "own_mine" : mode === "import" ? "import" : "purchase") : ""));
  const [firmTouched, setFirmTouched] = useState(false);
  const [err, setErr] = useState("");
  const [unit, setUnit] = useDimUnit();
  const [perTon, setPerTon] = usePerTonne();

  const vol = cbm(b);
  const estT = vol * S.density;
  const wc = weightCheck(b);
  const wt = b.tonnes || b.billedTonnes || Math.round(estT * 100) / 100;
  const suggestRoyalty = Math.round((b.billedTonnes || b.tonnes || estT) * S.royaltyPerTonne);
  const total = baseCost(b) + b.damageAlloc;
  const suppliers = db.parties.filter((p) => p.kind === "supplier");
  const transporters = db.parties.filter((p) => p.kind === "transporter");
  const dup = (group ?? db).blocks.find((x) => x.no.trim().toLowerCase() === b.no.trim().toLowerCase() && x.id !== b.id && b.no.trim());

  const atMine = b.status === "at_mine";
  // Every problem is shown at once, next to its field, and disappears as soon as that field is fixed.
  const [tried, setTried] = useState(false);
  const direct = isDirectBlock(b);
  const problems = blockProblems(b, { costs });
  const pe = (f: BlockProblem["field"]) => (tried ? problems.find((x) => x.field === f)?.msg : undefined);
  const save = (send?: boolean) => {
    setErr("");
    if (problems.length) { setTried(true); return setErr(problems.length === 1 ? problems[0].msg : `${problems.length} things to fix, marked in red.`); }
    if (dup) return setErr(`Block ${b.no} is already in your register.`);
    if (pickFirm && !firmId) return setErr("Choose the firm this block belongs to.");
    const out = { ...b, id: b.id || uid(), aliases: cleanAliases(b.aliases, b.variety) };
    // Once a supplier or another source is picked, it is an ordinary bought block with a bill to pay.
    if (!direct) delete out.direct;
    if (pickFirm) out.firmId = firmId;
    placeAt(out, out);
    // No weighbridge at the quarry: carry the volumetric weight until the block is weighed.
    if (out.source === "own_mine" && !out.tonnes && !out.billedTonnes && estT) out.billedTonnes = Math.round(estT * 100) / 100;
    if (!out.receivedOn && out.status === "godown") out.receivedOn = out.date || today();
    if (send && onSaveSend) onSaveSend(out); else onSave(out);
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const urls: string[] = [];
    for (const f of Array.from(files).slice(0, 4)) {
      try { urls.push(await readPhoto(f)); } catch {}
    }
    setB((x) => ({ ...x, photos: [...x.photos, ...urls].slice(0, 6) }));
  };

  const title = initial ? `Block ${initial.no}` : mode === "own" ? "New block from own quarry" : mode === "import" ? "Imported block" : mode === "receive" ? "Block arriving at the unit" : "Bought block";
  const isOwn = b.source === "own_mine";

  return (
    <Drawer open title={title} sub={initial ? `${initial.variety} · ${STATUS_LABEL[initial.status]}` : "Fields marked * are needed. Everything else can be filled later."} onClose={onClose}
      footer={<>
        <button className={`btn ${!initial && onSaveSend ? "btn-quiet" : "btn-primary"}`} onClick={() => save()}>{initial ? "Save changes" : "Add block"}</button>
        {!initial && onSaveSend && <button className="btn btn-primary" onClick={() => save(true)}><Truck size={15} />Add and send to unit</button>}
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        {tried && problems.length > 0 ? <span className="text-sm text-neg" role="alert">{problems.length > 1 ? `${problems.length} things to fix, marked in red.` : problems[0].msg}</span> : err && <span className="text-sm text-neg" role="alert">{err}</span>}
        {initial && onTransfer && <button className="btn btn-quiet btn-sm ml-auto" onClick={onTransfer}><ArrowRightLeft size={14} />Send to firm</button>}
        {initial && onDelete && <DelButton className={onTransfer ? "" : "ml-auto"} why={blockWhy(db, initial)} onYes={() => onDelete(initial.id)} />}
      </>}>
      {pickFirm && (
        <Section title="Firm">
          <Grid>
            <F label="Belongs to *" span={2} hint={b.source === "own_mine" ? "A block from your own quarry starts at the mine. Send it to the unit when it leaves." : "The firm that bought it and keeps it in its godown."}>
              <Sel value={firmId} onChange={(v) => { setFirmId(v); setFirmTouched(true); }} placeholder="Choose firm" options={firms!.map((f) => ({ v: f.id, l: `${f.name} · ${kindLabel(f.kind)}` }))} />
            </F>
          </Grid>
        </Section>
      )}
      <Section title="Block">
        <Grid cols={3}>
          <F label="Block no. *" err={dup ? "Already in register" : pe("no")} hint={!initial && !dup && b.no ? "Next in your series; type over it if the block is marked differently" : undefined}><TextIn value={b.no} onChange={(v) => set("no", v)} upper placeholder="e.g. MW-233" /></F>
          <F label="Quality (actual name) *" err={pe("variety")}>
            <TextIn value={b.variety} onChange={(v) => set("variety", v)} list="stone-varieties" placeholder="Makrana Albeta" />
            <datalist id="stone-varieties">{[...new Set([...qualities(db), ...VARIETIES])].map((v) => <option key={v} value={v} />)}</datalist>
          </F>
          <FactoryField db={group ?? db} value={b} onChange={(v) => setB((x) => ({ ...x, ...v }))} onAddParty={onAddParty} />
          <AliasField value={b.aliases} onChange={(v) => set("aliases", v)} actual={b.variety} known={knownAliases(group ?? db, b.variety)} />
          <F label="Stone"><Sel value={b.stoneType} onChange={(v) => set("stoneType", v as Block["stoneType"])} options={["marble", "granite", "sandstone", "quartzite", "onyx", "other"].map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          <F label="Grade"><Sel value={b.grade} onChange={(v) => set("grade", v as Block["grade"])} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
          <F label="Source"><Sel value={b.source} onChange={(v) => { set("source", v as Block["source"]); if (pickFirm && !firmTouched) setFirmId(firmFor(v as Block["source"])); }} options={[{ v: "own_mine", l: "Own quarry" }, { v: "purchase", l: "Bought from mine owner" }, { v: "import", l: "Imported" }]} /></F>
          <F label="Quarry / mine" req={isOwn} span={2} err={pe("mine")}>
            {isOwn ? <Sel value={b.mine} onChange={(v) => set("mine", v)} options={mines.map((m) => ({ v: m, l: m }))} /> : <TextIn value={b.mine} onChange={(v) => set("mine", v)} placeholder="e.g. Ulodi quarry, Makrana" />}
          </F>
          <F label="Lease / quarry licence no."><TextIn value={b.leaseNo} onChange={(v) => set("leaseNo", v)} upper placeholder="ML 41/2009" /></F>
        </Grid>
      </Section>

      {!isOwn && b.source !== "import" && (
        <Section title="Supplier & bill">
          <Grid cols={3}>
            <F label="Supplier" req={!direct} span={2} err={pe("supplierId")}><Sel value={b.supplierId} onChange={(v) => set("supplierId", v)} placeholder="Choose mine owner / trader" options={suppliers.map((p) => ({ v: p.id, l: `${p.company} · ${p.city}` }))} /></F>
            <F label="Bill / invoice no." req={!direct} err={pe("invoiceNo")}><TextIn value={b.invoiceNo} onChange={(v) => set("invoiceNo", v)} upper /></F>
            {costs && <F label="Block price (rate)" req={!direct} err={pe("rate")}><NumIn value={b.rate} onChange={(v) => set("rate", v)} suffix={b.rateBasis === "cbm" ? "₹/CBM" : "₹/t"} /></F>}
            {costs && <F label="Billed on"><Sel value={b.rateBasis} onChange={(v) => set("rateBasis", v as Block["rateBasis"])} options={[{ v: "tonne", l: "Per tonne" }, { v: "cbm", l: "Per CBM" }]} /></F>}
            <F label="Billed weight" req={!direct} err={pe("weight")}><NumIn value={b.billedTonnes} onChange={(v) => set("billedTonnes", v)} suffix="t" /></F>
          </Grid>
        </Section>
      )}
      {b.source === "import" && (
        <Section title="Import">
          <Grid cols={3}>
            <F label="Shipment" span={2}><Sel value={b.shipmentId} onChange={(v) => { const sh = db.shipments.find((x) => x.id === v); setB((x) => ({ ...x, shipmentId: v, mine: x.mine || (sh ? `${sh.partyName}, ${sh.country}` : ""), variety: x.variety || sh?.variety || "" })); }} placeholder="Not linked to a shipment" options={db.shipments.filter((x) => x.dir === "import" && x.kind === "blocks").map((x) => ({ v: x.id, l: `${x.partyName} · ${x.variety} · BL ${x.blNo || "pending"}` }))} /></F>
            {costs && <F label="Landed cost of this block *" err={pe("importCost")} hint="Its share of CIF, duty, CHA, port and freight to your yard"><NumIn value={b.importCost} onChange={(v) => set("importCost", v)} suffix="₹" /></F>}
          </Grid>
        </Section>
      )}
      {isOwn && costs && (
        <Section title="Extraction cost">
          <Grid cols={3}>
            <F label="Cost per tonne *" err={pe("rate")} hint={lastMineRate ? `Latest month at the quarry: ${rs(lastMineRate)}/t` : "Log quarry costs to calculate this"}><NumIn value={b.rate} onChange={(v) => set("rate", v)} suffix="₹/t" /></F>
          </Grid>
        </Section>
      )}

      <Section title="Size & weight" aside={<DimUnitPick unit={unit} onChange={setUnit} />}>
        <Grid cols={3}>
          <F label="Length *" err={pe("size")}><DimIn value={b.l} onChange={(v) => set("l", v)} unit={unit} /></F>
          <F label="Width *" err={pe("size") ? " " : undefined}><DimIn value={b.w} onChange={(v) => set("w", v)} unit={unit} /></F>
          <F label="Height *" err={pe("size") ? " " : undefined}><DimIn value={b.h} onChange={(v) => set("h", v)} unit={unit} /></F>
          <F label="Weighbridge net" err={pe("weight")} hint={vol ? `${n2(vol)} CBM ≈ ${n2(estT)} t at ${S.density} t/m³` : "Net weight at your gate"}><NumIn value={b.tonnes} onChange={(v) => set("tonnes", v)} suffix="t" /></F>
          <F label="Weighbridge slip no."><TextIn value={b.weighSlip} onChange={(v) => set("weighSlip", v)} upper /></F>
          {isOwn && <F label="Weight on rawanna"><NumIn value={b.billedTonnes} onChange={(v) => set("billedTonnes", v)} suffix="t" /></F>}
        </Grid>
        <DimScale dims={[["L", b.l], ["W", b.w], ["H", b.h]]} />
        {vol > 0 && <p className="mt-1.5 text-[0.8rem] text-ink-3">Volume {n2(vol)} CBM ({n2(vol * 35.3147)} cu ft) · volumetric weight ≈ {n2(estT)} t at {S.density} t/m³</p>}
        {wc?.flag && <div className="mt-3"><Note tone="neg">Supplier quoted {nt(b.billedTonnes)} t but the gate weighed {nt(b.tonnes)} t: {(Math.abs(wc.pct) * 100).toFixed(1)}% {wc.flag === "short" ? "short" : "more"}, outside ±5%{wc.flag === "short" && costs ? `, about ${rs(-wc.diff * b.rate)} at this rate. Raise a debit note with the supplier` : ""}.</Note></div>}
      </Section>

      {b.source !== "import" && (
        <Section title="Royalty & papers">
          <Grid cols={3}>
            <F label="e-Rawanna no." err={pe("eRawanna")} hint={atMine ? "Needed when the block leaves the quarry" : "Must travel with the vehicle"}><TextIn value={b.eRawanna} onChange={(v) => set("eRawanna", v)} upper placeholder="ER…" /></F>
            {costs && <F label="Royalty paid" hint={<button type="button" className="underline" onClick={() => { set("royalty", suggestRoyalty); set("dmft", Math.round((suggestRoyalty * S.dmftPct) / 100)); }}>Use {rs(suggestRoyalty)} ({rs(S.royaltyPerTonne)}/t)</button>}><NumIn value={b.royalty} onChange={(v) => set("royalty", v)} suffix="₹" /></F>}
            {costs && <F label={`DMFT (${S.dmftPct}% of royalty)`}><NumIn value={b.dmft} onChange={(v) => set("dmft", v)} suffix="₹" /></F>}
            <F label="e-Way bill no."><TextIn value={b.ewayBill} onChange={(v) => set("ewayBill", v)} /></F>
            <F label={isOwn && atMine ? "Extraction date *" : "Dispatch date *"} err={pe("date")}><TextIn type="date" value={b.date} onChange={(v) => set("date", v)} /></F>
          </Grid>
          {!b.eRawanna && b.status !== "at_mine" && !direct && <div className="mt-3"><Note tone="neg">No rawanna number. A vehicle stopped at a check-post without a valid rawanna can be asked to pay up to ten times the royalty, and the stone can be seized.</Note></div>}
        </Section>
      )}

      <Section title="Transport" aside={costs ? <PerTonPick perTon={perTon} onChange={setPerTon} /> : undefined}>
        <Grid cols={3}>
          <F label="Vehicle no." err={pe("vehicleNo")}><TextIn value={b.vehicleNo} onChange={(v) => set("vehicleNo", v)} upper placeholder="RJ 30 GA 4417" /></F>
          <F label="Driver"><TextIn value={b.driver} onChange={(v) => set("driver", v)} /></F>
          <F label="Driver mobile"><TextIn type="tel" value={b.driverPhone} onChange={(v) => set("driverPhone", v)} /></F>
          <F label="Transporter" span={3}><Sel value={b.transporterId} onChange={(v) => set("transporterId", v)} placeholder="Choose transporter" options={transporters.map((p) => ({ v: p.id, l: `${p.company} · ${p.city}` }))} /></F>
          {costs && <F label={perTon ? "Freight per tonne" : "Freight (this block)"} err={pe("freight")} hint={atMine ? "Asked when you send it from the quarry" : b.freightIncl ? "Included in the price" : perTonHint(b.freight, wt, perTon)}><PerTonIn value={b.freight} onChange={(v) => set("freight", v)} tonnes={wt} perTon={perTon} disabled={b.freightIncl} /></F>}
          {costs && <F label={perTon ? "Loading per tonne" : "Loading / crane"} hint={perTonHint(b.loading, wt, perTon)}><PerTonIn value={b.loading} onChange={(v) => set("loading", v)} tonnes={wt} perTon={perTon} /></F>}
          {costs && <F label="Other charges"><NumIn value={b.otherCost} onChange={(v) => set("otherCost", v)} suffix="₹" /></F>}
        </Grid>
        {costs && !atMine && b.source !== "import" && <label className="mt-3 flex items-start gap-2.5 text-[0.88rem]">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={!!b.freightIncl} onChange={(e) => set("freightIncl", e.target.checked)} />
          <span>No separate freight<span className="block text-[0.78rem] text-ink-3">Delivered price (FOR), or the seller paid the truck.</span></span>
        </label>}
      </Section>

      <Section title="Where it is">
        <Grid cols={3}>
          <F box label="Status" hint="Changes by itself: Processing on the block list, Processed from the lots form, Sold from a sale"><div className="field flex items-center text-ink-2">{STATUS_LABEL[b.status]}</div></F>
          {b.status === "godown" && <F label="Godown" req={!direct} err={pe("godown")} hint={gds.length ? undefined : "Add your godowns under Masters → Godowns"}><Sel value={b.godown ?? ""} onChange={(v) => set("godown", v)} placeholder="Choose godown" options={[...new Set([...gds, b.godown ?? ""])].filter(Boolean).map((g) => ({ v: g, l: g }))} /></F>}
          <F label="Received on"><TextIn type="date" value={b.receivedOn} onChange={(v) => set("receivedOn", v)} /></F>
          <F label="Defects / damage" span={3}><Area value={b.defects} onChange={(v) => set("defects", v)} placeholder="Cracks, colour patches, veins, chipped corners" /></F>
          <F label="Notes" span={3}><Area value={b.notes} onChange={(v) => set("notes", v)} /></F>
        </Grid>
      </Section>

      <Section title="Photos (optional)">
        <div className="flex flex-wrap gap-2">
          {b.photos.map((p, i) => (
            <div key={i} className="group relative h-20 w-24 overflow-hidden rounded-xl bg-surface-2">
              <img src={fileSrc(p)} alt={`Block ${b.no} photo ${i + 1}`} className="h-full w-full object-cover" />
              <button className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white" aria-label="Remove photo" onClick={() => setB((x) => ({ ...x, photos: x.photos.filter((_, j) => j !== i) }))}><Trash2 size={12} /></button>
            </div>
          ))}
          {b.photos.length < 6 && (
            <label className="grid h-20 w-24 cursor-pointer place-items-center rounded-xl bg-surface-2 text-ink-2 transition-colors hover:bg-surface-3">
              <span className="flex flex-col items-center gap-1 text-xs"><Camera size={18} />Add</span>
              <input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => addPhotos(e.target.files)} />
            </label>
          )}
        </div>
      </Section>

      {costs && <Section title="Cost of this block">
        <div className="rounded-2xl bg-surface p-4 text-[0.9rem]">
          {[
            [isOwn ? "Extraction" : b.source === "import" ? "Landed import cost" : "Stone value", isOwn || b.source !== "import" ? purchaseValue(b) : b.importCost],
            ["Royalty + DMFT", b.royalty + b.dmft],
            ["Freight, loading, other", b.freight + b.loading + b.otherCost],
            ...(b.damageAlloc ? [["Share of transit damage", b.damageAlloc]] : []),
          ].map(([l, v]) => (
            <div key={l as string} className="flex justify-between py-1 text-ink-2"><span>{l}</span><span className="num text-ink">{rs(v as number)}</span></div>
          ))}
          <div className="mt-1 flex justify-between border-t border-surface-2 pt-2 font-semibold"><span>Total</span><span className="num">{rs(total)}</span></div>
          {wt > 0 && <div className="mt-1 flex justify-between text-[0.82rem] text-ink-3"><span>Block · freight · loading per tonne</span><span className="num">{rs((isOwn || b.source !== "import" ? purchaseValue(b) : b.importCost) / wt)} · {rs(b.freight / wt)} · {rs(b.loading / wt)}</span></div>}
          <div className="mt-1 flex justify-between text-ink-2"><span>Per tonne · per CBM</span><span className="num">{b.tonnes ? rs(total / b.tonnes) : "—"} · {vol ? rs(total / vol) : "—"}</span></div>
        </div>
      </Section>}
    </Drawer>
  );
}
