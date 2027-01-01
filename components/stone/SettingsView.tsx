"use client";
import RestorePoints from "./RestorePoints";
import { comboOn } from "@/lib/license";
import { SALES } from "@/lib/contact";
import { DriveSyncSection } from "./DriveSync";
import { useState } from "react";
import { PURGE_DEFAULT, STATES, STATE_LIST, checkGstin, purgePlan , moneyShown } from "@/lib/stone/calc";
import type { StoneDB, StoneSettings } from "@/lib/stone/types";
import { navFor, settingsTabs, type Ctx } from "./StoneApp";
import { ShortcutList } from "./Shortcuts";
import type { LedgerKind } from "@/lib/stone/ledger";
import { MODULE_INFO, hasBlocks, modOn, modulesOf } from "@/lib/stone/modules";
import { F, Grid, Note, NumIn, Section, Sel, TextIn, usePhone } from "./ui";
import FirmsSettings from "./Firms";
import LogoSetting from "./LogoSetting";
import MenuSettings, { Switch } from "./MenuSettings";
import MarketSetting from "./MarketSetting";
import type { MarketState } from "./Market";
import { jobSettings } from "@/lib/stone/jobwork";
import type { JobSettings } from "@/lib/stone/types";
import { WeighbridgeSettings } from "./Weigh";
import { ImportButtons } from "./ImportData";
import { nextBlockFromFirst, nextInvoiceNo } from "@/lib/stone/numbering";
import { offlineAuth } from "@/lib/offline-auth";
import { PACKS } from "@/lib/license";
import { UpdatesSection, WebUpdatesSection } from "./Updates";
import { TYPE_LABEL, TYPE_MODULES, activeChoice, changeFits, overPack, typesOf, usage, type BizType } from "@/lib/stone/pack";

/** One line under each Settings sub-page in the phone's list. */
const SETTINGS_HINT: Record<string, string> = {
  company: "Company on invoices, GSTIN, address, logo",
  money: "Valuations and prices, ledgers, settled invoices",
  production: "Quarries, machines, rates, job work",
  market: "Show your stock there, or not",
  menu: "Sections in the menu",
  data: "Backup, restore, Excel import",
  account: "Plan, updates, Combo version",
};

export default function SettingsView({ ctx, market }: { ctx: Ctx; market: MarketState }) {
  const { db, update, reset, replace } = ctx;
  const phone = usePhone();
  const [s, setS] = useState<StoneSettings>({ ...db.settings });
  const [msg, setMsg] = useState("");
  const [confirm, setConfirm] = useState<false | true | "sample">(false);
  const set = <K extends keyof StoneSettings>(k: K, v: StoneSettings[K]) => { setMsg(""); setS((x) => ({ ...x, [k]: v })); };
  const g = checkGstin(s.gstin);
  const firm = ctx.firm;
  // Logo, menu and marketplace save by themselves: the copy this form was opened with must not undo them.
  const save = () => {
    // Pen drive: switching on another type of business must stay inside the package.
    if (ctx.pack) {
      const R = ctx.root.settings;
      const next = firm ? { ...R, firms: (R.firms ?? []).map((x) => (x.id === firm.id ? { ...x, modules: modulesOf(s) } : x)) } : { ...R, ...s, firms: R.firms };
      const e = changeFits(ctx.pack, next);
      if (e) { setMsg(e); return; }
    }
    update((d) => {
      if (firm) {
        // Company details and sections belong to the selected firm; rates and clean-up are shared by the group.
        const firms = (d.settings.firms ?? []).map((x) => x.id === firm.id ? { ...x, name: s.company, gstin: s.gstin, address: s.address, city: s.city, state: s.state, pincode: s.pincode ?? "", phone: s.phone, invoicePrefix: s.invoicePrefix, firstInvoiceNo: s.firstInvoiceNo, modules: modulesOf(s) } : x);
        const keep = { company: d.settings.company, gstin: d.settings.gstin, address: d.settings.address, city: d.settings.city, state: d.settings.state, pincode: d.settings.pincode, phone: d.settings.phone, logo: d.settings.logo, invoicePrefix: d.settings.invoicePrefix, firstInvoiceNo: d.settings.firstInvoiceNo, modules: d.settings.modules };
        d.settings = { ...d.settings, ...s, ...keep, firms, catalogue: d.settings.catalogue, dashboard: d.settings.dashboard, market: d.settings.market, hiddenNav: d.settings.hiddenNav, shownNav: d.settings.shownNav, hideMoney: d.settings.hideMoney, hideMoneyDrive: d.settings.hideMoneyDrive };
      } else {
        d.settings = { ...d.settings, ...s, firms: d.settings.firms, logo: d.settings.logo, catalogue: d.settings.catalogue, dashboard: d.settings.dashboard, market: d.settings.market, hiddenNav: d.settings.hiddenNav, shownNav: d.settings.shownNav, hideMoney: d.settings.hideMoney, hideMoneyDrive: d.settings.hideMoneyDrive };
      }
    });
    setMsg("Saved.");
  };
  const M = modulesOf(s);
  // Ledgers this business keeps (as in the menu), each with its own bill-by-bill switch.
  const LEDGER_LABEL: Record<string, [LedgerKind, string]> = { customer: ["customer", "Customers"], supplier: ["supplier", "Suppliers"], vendor: ["vendor", "Vendors"], transporter: ["transporter", "Transporters"], factory: ["factory", "Factories"], jobwork: ["jobworker", "Job workers"] };
  const ledgerKinds = (navFor(ctx.mods, ctx.can, ctx.perms).find((n) => n.key === "ledgers")?.children ?? []).filter((c) => c.show && LEDGER_LABEL[c.sub]).map((c) => ({ k: LEDGER_LABEL[c.sub][0], label: LEDGER_LABEL[c.sub][1] }));
  const canEdit = ctx.edit("settings");
  const tabs = settingsTabs(ctx.mods).filter((t) => t.show && !(phone && (t.sub === "menu" || t.sub === "production")));
  const tab = tabs.some((t) => t.sub === ctx.sub) ? ctx.sub : "company";
  const owner = ctx.owner;
  const backup = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: "application/json" }));
    a.download = `sankhyaos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as StoneDB;
      if (j.v !== 1 || !Array.isArray(j.blocks)) throw new Error();
      replace(j);
      setS({ ...j.settings });
      setMsg("Backup restored.");
    } catch {
      setMsg("That file isn't a Sankhya OS stone backup.");
    }
  };
  if (phone && !ctx.sub) return (
    <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
      {tabs.map((t) => (
        <li key={t.sub}>
          <button type="button" onClick={() => ctx.go("settings", t.sub)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t.label}</span>
              <span className="block text-[0.82rem] text-ink-3">{SETTINGS_HINT[t.sub]}</span>
            </span>
            <span aria-hidden className="text-ink-3">›</span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="max-w-3xl">
      {/* Save stays in view while scrolling: top right on a computer, bottom right on a phone (above the tabs there). */}
      {canEdit && tab !== "market" && (
        <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 flex items-center gap-2 lg:bottom-auto lg:right-10 lg:top-6">
          {msg && <span className="rounded-full bg-surface px-3 py-1.5 text-sm text-ink-2 shadow">{msg}</span>}
          <button data-tour="save" className="btn btn-primary shadow-lg" onClick={save}>Save settings</button>
        </div>
      )}
      {!canEdit && !ctx.lock?.readOnly && <div className="mb-4"><Note>You can view these settings. Only the owner or a manager can change them.</Note></div>}
      {tab === "company" && <>
      {firm && <div className="mb-4"><Note>Settings for <b>{firm.name}</b>. Rates and clean-up apply to every firm.</Note></div>}
      {!firm && ctx.firms.length > 1 && <div className="mb-4"><Note>{phone ? "All firms: pick a firm at the top to change its own details." : "All firms: pick a firm in the sidebar to change its own details."}</Note></div>}
      {canEdit && !phone && <FirmsSettings ctx={ctx} />}
      {!phone && (firm || ctx.firms.length < 2) && <Section title={firm ? `What ${firm.name} does` : "What your business does"}>
        <p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">Switching one off hides it; nothing is deleted.</p>
        <ul className="divide-y divide-surface-2 rounded-2xl bg-surface">
          {MODULE_INFO.map((m) => (
            <li key={m.key}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2" title={m.hint}>
                <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={modOn(M, m.key)} disabled={!canEdit} onChange={(e) => set("modules", { ...M, [m.key]: e.target.checked })} />
                <span className="font-medium">{m.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </Section>}
      <Section title={firm ? "Firm on invoices" : "Company on invoices"}>
        <Grid>
          <F tour="company" label="Company name" span={2}><TextIn value={s.company} onChange={(v) => set("company", v)} /></F>
          <F label="GSTIN" err={s.gstin && !g.ok ? g.msg : undefined}><TextIn value={s.gstin} onChange={(v) => { set("gstin", v); const c = checkGstin(v); if (c.ok) set("state", c.state!); }} upper /></F>
          <F label="State"><Sel value={s.state} onChange={(v) => set("state", v)} options={STATE_LIST.map(([k, v]) => ({ v: k, l: `${v} (${k})` }))} /></F>
          <F label="Address" span={2}><TextIn value={s.address} onChange={(v) => set("address", v)} /></F>
          <F label="City"><TextIn value={s.city} onChange={(v) => set("city", v)} /></F>
          <F label="Pincode" hint="Needed for e-invoice and e-way bill"><TextIn value={s.pincode ?? ""} onChange={(v) => set("pincode", v.replace(/\D/g, "").slice(0, 6))} /></F>
          <F label="Phone"><TextIn type="tel" value={s.phone} onChange={(v) => set("phone", v)} /></F>
          <F label="Invoice prefix"><TextIn value={s.invoicePrefix} onChange={(v) => set("invoicePrefix", v)} /></F>
        </Grid>
      </Section>
      <LogoSetting ctx={ctx} canEdit={canEdit} />
      {!phone && <Section title="Numbering">
                <Grid>
          <F label="First invoice no." hint={`Next invoice: ${nextInvoiceNo({ ...db, settings: { ...db.settings, ...s } })}`}><TextIn value={s.firstInvoiceNo ?? ""} onChange={(v) => set("firstInvoiceNo", v.trim() ? v : undefined)} upper placeholder={`${s.invoicePrefix}0001`} /></F>
          {hasBlocks(M) && <F label="First block no." hint={s.firstBlockNo?.trim() ? `Next block: ${nextBlockFromFirst({ ...db, settings: { ...db.settings, ...s } })}` : "Blank: each quality numbers its own blocks (e.g. MA-001)"}><TextIn value={s.firstBlockNo ?? ""} onChange={(v) => set("firstBlockNo", v.trim() ? v : undefined)} upper placeholder="e.g. BL-001" /></F>}
        </Grid>
      </Section>}
      </>}
      {tab === "money" && <>
      {ctx.owner && <Section title="Valuations and prices">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-medium">Show valuations and prices</p>{(ctx.mode === "offline" ? !!ctx.driveSync?.state?.token : comboOn(ctx.webCombo)) && <p className="text-[0.82rem] text-ink-3">{ctx.mode === "offline" ? "For this pen drive. The web account has its own switch." : "For the web. A linked pen drive has its own switch."}</p>}
            <p className="mt-0.5 text-[0.86rem] text-ink-3">{(ctx.mode === "offline" ? ctx.root.settings.hideMoneyDrive : ctx.root.settings.hideMoney)
              ? "Off: nobody in the company sees costs, stock value, prices, rates, amounts, ledgers or dues. Figures already entered are kept and come back when you switch this on."
              : "On: costs, stock value, prices, rates, amounts, ledgers and dues show as usual (each person still needs the 'sees costs' right for costs and ledgers)."}</p>
          </div>
          <Switch label="Show valuations and prices" on={!(ctx.mode === "offline" ? ctx.root.settings.hideMoneyDrive : ctx.root.settings.hideMoney)} onChange={(v) => { update((d) => { if (ctx.mode === "offline") d.settings.hideMoneyDrive = v ? undefined : true; else d.settings.hideMoney = v ? undefined : true; }); ctx.say(v ? "Valuations and prices are shown again." : "Valuations and prices are hidden for everyone.", "good"); }} />
        </div>
      </Section>}

      {!phone && ctx.costs && ledgerKinds.length > 0 && <Section title="Ledgers">
        <p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">Bill by bill: each receipt or payment names its bill. Off: it settles the oldest bill first.</p>
        <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
          {ledgerKinds.map(({ k, label }) => (
            <li key={k} className="flex items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1 font-medium">{label}</span>
              <Switch on={!!s.billWise?.[k]} disabled={!canEdit} label={`${label}: maintain balances bill by bill`} onChange={(on) => set("billWise", { ...(s.billWise ?? {}), [k]: on })} />
            </li>
          ))}
        </ul>
      </Section>}
      {owner && <Cleanup s={s} db={db} onChange={(p) => set("purge", p)} />}
      </>}
      {tab === "production" && <>
      {(M.quarry || M.processing) && <Section title="Quarries and machines">
        <Grid>
          <F label="Own quarries" hint="Separate with commas" span={2}><TextIn value={s.ownMines.join(", ")} onChange={(v) => set("ownMines", v.split(",").map((x) => x.trim()).filter(Boolean))} /></F>
          <F label="Machines at the unit" hint="Separate with commas" span={2}><TextIn value={s.machines.join(", ")} onChange={(v) => set("machines", v.split(",").map((x) => x.trim()).filter(Boolean))} /></F>
        </Grid>
      </Section>}
      {M.processing && ctx.costs && <Section title="Processing rates (pre-fill sawing costs)">
        <Grid cols={3}>
          <F label="Power tariff"><NumIn value={s.powerRate} onChange={(v) => set("powerRate", v)} suffix="₹/kWh" /></F>
          <F label="Gang saw load"><NumIn value={s.sawKw} onChange={(v) => set("sawKw", v)} suffix="kW" /></F>
          <F label="Blades / wire"><NumIn value={s.bladePerSqft} onChange={(v) => set("bladePerSqft", v)} suffix="₹/sq ft" /></F>
          <F label="Resin / epoxy"><NumIn value={s.resinPerSqft} onChange={(v) => set("resinPerSqft", v)} suffix="₹/sq ft" /></F>
          <F label="Fibre netting"><NumIn value={s.nettingPerSqft} onChange={(v) => set("nettingPerSqft", v)} suffix="₹/sq ft" /></F>
          <F label="Polishing"><NumIn value={s.polishPerSqft} onChange={(v) => set("polishPerSqft", v)} suffix="₹/sq ft" /></F>
          <F label="Labour"><NumIn value={s.labourPerSqft} onChange={(v) => set("labourPerSqft", v)} suffix="₹/sq ft" /></F>
        </Grid>
      </Section>}
      {M.jobwork && <JobDefaults s={s} onChange={(j) => set("jobwork", j)} />}
      {canEdit && hasBlocks(M) && ctx.mode !== "offline" && <WeighbridgeSettings ctx={ctx} />}
      </>}
      {tab === "market" && <MarketSetting ctx={ctx} m={market} />}
      {tab === "menu" && <>
      {!phone && <MenuSettings ctx={ctx} />}
      </>}
      {tab === "data" && <>
      <Section title="Your data">
        <p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">{ctx.mode === "offline" ? "Kept only on this pen drive: download a backup to another place regularly." : ctx.mode === "demo" ? "This demo is saved only in this browser." : "Stored online and shared with your team."}</p>
        {canEdit && !phone && <div className="rounded-2xl bg-surface p-4">
          <div className="font-medium">Import from Excel</div>
          <p className="mt-0.5 text-[0.84rem] text-ink-3">Fill the template and upload it. You see a preview first.</p>
          <div className="mt-3 flex flex-wrap gap-2"><ImportButtons ctx={ctx} /></div>
        </div>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-quiet btn-sm" onClick={backup}>Download backup</button>
          {owner && <><label className="btn btn-quiet btn-sm">Restore backup<input type="file" accept="application/json" className="sr-only" onChange={(e) => restore(e.target.files?.[0])} /></label>
          {ctx.mode !== "offline" && <button className="btn btn-quiet btn-sm" onClick={() => { if (confirm !== "sample") { setConfirm("sample"); setMsg("This replaces the blocks, lots, invoices, customers and stores here with sample ones. Click again to confirm."); return; } setConfirm(false); reset(false); setMsg("Sample data loaded in every section."); }}>{confirm === "sample" ? "Yes, load sample data" : "Load sample data"}</button>}
          <button className="btn btn-quiet btn-sm !text-neg" onClick={() => { if (confirm !== true) { setConfirm(true); setMsg("This clears every block, lot, invoice and customer here. Click again to confirm."); return; } setConfirm(false); reset(true); setMsg("Started fresh. Add your company details above."); }}>{confirm === true ? "Yes, clear everything" : "Start with my own data"}</button></>}
        </div>
      {owner && (ctx.mode === "cloud" || ctx.mode === "offline") && <RestorePoints mode={ctx.mode} replace={replace} />}
      </Section>
      {ctx.mode === "offline" && owner && ctx.driveSync && <DriveSyncSection ctx={ctx} sync={ctx.driveSync} />}
      </>}
      {tab === "account" && <>
      {!phone && <Section title="Keyboard shortcuts"><p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">On this computer. Press ? anywhere to see them again.</p><ShortcutList ctx={ctx} nav={navFor(ctx.mods, ctx.can, ctx.perms)} /></Section>}
      {ctx.pack && <PackSection ctx={ctx} />}
      {ctx.updates && <UpdatesSection up={ctx.updates} />}
      {ctx.web && !phone && <WebUpdatesSection web={ctx.web} />}
      {ctx.web && phone && <div className="mt-6"><WebUpdatesSection web={ctx.web} /></div>}
      {ctx.mode === "cloud" && owner && <ComboVersion until={ctx.webCombo ?? null} login={ctx.me?.login ?? ""} />}
      {ctx.mode === "offline" && owner && <PasswordSection />}
      </>}
      {phone && tab === "company" && <p className="mt-6 text-[0.84rem] text-ink-3">Firms, numbering, rates and Excel import are in Settings on the computer version.</p>}
    </div>
  );
}

function Cleanup({ s, db, onChange }: { s: StoneSettings; db: StoneDB; onChange: (p: NonNullable<StoneSettings["purge"]>) => void }) {
  const p = s.purge ?? PURGE_DEFAULT;
  const plan = purgePlan(db, { ...p, enabled: true });
  const preset = p.after === "paid" ? "paid" : p.days === 60 ? "60" : p.days === 90 ? "90" : "custom";
  return (
    <Section title="Hide settled invoices">
      <div className="rounded-2xl bg-surface p-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={p.enabled} onChange={(e) => onChange({ ...p, enabled: e.target.checked })} />
          <span>
            <span className="block font-medium">Hide a sales invoice from the list once it is fully paid</span>
            <span className="block text-[0.84rem] text-ink-3">Keeps the sales list short. Nothing is deleted; hidden invoices are one click away on Sales.</span>
          </span>
        </label>
        <div className={`mt-4 space-y-4 ${p.enabled ? "" : "pointer-events-none opacity-50"}`}>
          <div>
            <div className="mb-1.5 text-[0.82rem] font-medium text-ink-2">When</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="chip" data-on={preset === "paid"} onClick={() => onChange({ ...p, after: "paid" })}>As soon as payment is received</button>
              <button type="button" className="chip" data-on={preset === "60"} onClick={() => onChange({ ...p, after: "days", days: 60 })}>60 days after payment</button>
              <button type="button" className="chip" data-on={preset === "90"} onClick={() => onChange({ ...p, after: "days", days: 90 })}>90 days after payment</button>
              <button type="button" className="chip" data-on={preset === "custom"} onClick={() => onChange({ ...p, after: "days", days: p.days === 60 || p.days === 90 ? 30 : p.days })}>Custom</button>
            </div>
            {preset === "custom" && <div className="mt-2 w-44"><NumIn value={p.days} onChange={(v) => onChange({ ...p, days: Math.max(1, Math.round(v)) })} suffix="days" /></div>}
          </div>
          <Note>{plan.sales.length ? `${plan.sales.length} paid invoice${plan.sales.length > 1 ? "s are" : " is"} hidden from the sales list with this rule.` : p.after === "paid" ? "No invoice is marked received right now." : `No invoice has been paid for ${p.days} days yet.`}</Note>
        </div>
      </div>
    </Section>
  );
}

/** What every new job order starts with. Each order can change them. */
function JobDefaults({ s, onChange }: { s: StoneSettings; onChange: (j: JobSettings) => void }) {
  const j = jobSettings(s);
  const set = <K extends keyof JobSettings>(k: K, v: JobSettings[K]) => onChange({ ...j, [k]: v });
  return (
    <Section title="Job work (filled into each new job order)">
      <Grid cols={3}>
        {moneyShown() && <F label="Cutting rate" hint="Per sq ft of good slabs"><NumIn value={j.rate} onChange={(v) => set("rate", v)} suffix="₹/sq ft" /></F>}
        <F label="GST on job work bills"><NumIn value={j.gstRate} onChange={(v) => set("gstRate", v)} suffix="%" /></F>
        <F label="SAC" hint="Printed on job work bills"><TextIn value={j.sac} onChange={(v) => set("sac", v)} /></F>
        <F label="Free days at the unit"><NumIn value={j.freeDays} onChange={(v) => set("freeDays", v)} suffix="days" /></F>
        <F label="Yard rent after that" hint="0 = no rent"><NumIn value={j.rentPerDay} onChange={(v) => set("rentPerDay", v)} suffix="₹/block/day" /></F>
      </Grid>
    </Section>
  );
}

/** Pen drive edition: the owner changes the password asked when Sankhya OS opens. */
function PasswordSection() {
  const [f, setF] = useState({ cur: "", p1: "", p2: "" });
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.p1.trim().length < 6) return setMsg({ t: "Choose a new password of at least 6 characters.", ok: false });
    if (f.p1 !== f.p2) return setMsg({ t: "The two new passwords are not the same.", ok: false });
    setBusy(true);
    const who = await offlineAuth.check(f.cur);
    if (!who) { setBusy(false); return setMsg({ t: "The current password is not right.", ok: false }); }
    await offlineAuth.setOwner(f.p1);
    setBusy(false);
    setF({ cur: "", p1: "", p2: "" });
    setMsg({ t: "Password changed. Use the new one next time Sankhya OS opens.", ok: true });
  };
  return (
    <Section title="Password">
      <p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">Asked each time Sankhya OS opens. Forgotten? Contact us.</p>
      <Grid>
        <F label="Current password"><input className="field" type="password" value={f.cur} onChange={(e) => setF({ ...f, cur: e.target.value })} autoComplete="current-password" /></F>
        <span className="hidden sm:block" />
        <F label="New password"><input className="field" type="password" value={f.p1} onChange={(e) => setF({ ...f, p1: e.target.value })} autoComplete="new-password" placeholder="At least 6 characters" /></F>
        <F label="New password again"><input className="field" type="password" value={f.p2} onChange={(e) => setF({ ...f, p2: e.target.value })} autoComplete="new-password" /></F>
      </Grid>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary btn-sm" disabled={busy || !f.cur || !f.p1} onClick={save}>{busy ? "Saving…" : "Change password"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-accent" : "text-neg"}`}>{msg.t}</span>}
      </div>
    </Section>
  );
}

/** Pen drive: the package of this drive's licence, what the drive uses of it, and (when over it) what stays in use. */
function PackSection({ ctx }: { ctx: Ctx }) {
  const pack = ctx.pack!;
  const P = PACKS[pack];
  const S = ctx.root.settings;
  const u = usage(S);
  const over = overPack(pack, u);
  const firms = S.firms ?? [];
  const kept = activeChoice(pack, S);
  const [pick, setPick] = useState<string[]>(() => (kept.length ? kept : []));
  const [types, setTypes] = useState<BizType[]>(() => u.types.slice(0, P.types));
  const [err, setErr] = useState("");
  const pickOver = firms.length ? overPack(pack, usage({ ...S, firms: firms.filter((f) => pick.includes(f.id)) })) : types.length > P.types ? `Keep at most ${P.types} type${P.types > 1 ? "s" : ""}.` : null;
  const keepFirms = () => {
    if (!pick.length) return setErr("Tick the firms to keep in use.");
    if (pickOver) return setErr(pickOver);
    ctx.update((d) => { d.settings.activeFirms = pick; });
    setErr("");
    ctx.say(`${firms.filter((f) => pick.includes(f.id)).map((f) => f.name).join(" and ")} kept in use. Pick it in the sidebar to work.`, "good");
  };
  const keepTypes = () => {
    if (!types.length) return setErr("Tick the type of business to keep.");
    if (pickOver) return setErr(pickOver);
    ctx.update((d) => {
      const m = { ...modulesOf(d.settings) };
      for (const t of u.types) if (!types.includes(t)) for (const k of TYPE_MODULES[t]) m[k] = false;
      d.settings.modules = m;
    });
    setErr("");
    ctx.say("Sections of the other types are switched off. Their records stay and come back with a bigger package.", "good");
  };
  return (
    <Section title="Package">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-surface px-4 py-3">
        <div className="min-w-[180px] flex-1">
          <div className="text-[1.05rem] font-semibold">{P.label}</div>
          <div className="text-[0.84rem] text-ink-2">{P.about}</div>
        </div>
        <div className="text-[0.86rem] text-ink-2">This drive: <b className="text-ink">{u.firms} firm{u.firms > 1 ? "s" : ""}</b> · {u.types.length ? u.types.map((t) => TYPE_LABEL[t]).join(", ") : "no type picked yet"}</div>
      </div>
      {over && (
        <div className="mt-3 rounded-2xl bg-neg-soft p-4">
          <p className="text-[0.9rem] text-neg"><b>View only.</b> {over} {firms.length ? `Choose the firms to keep in use under ${P.label}. The others stay view only (nothing is deleted) until a renewal that covers them.` : `Choose the type of business to keep. Sections of the other types are switched off; their records stay and come back with a bigger package.`}</p>
          <ul className="mt-3 divide-y divide-black/5 overflow-hidden rounded-xl bg-surface">
            {firms.length
              ? firms.map((f) => (
                <li key={f.id}><label className="flex items-center gap-3 px-3 py-2.5 text-[0.9rem]">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={pick.includes(f.id)} onChange={(e) => { setErr(""); setPick((p) => (e.target.checked ? [...p, f.id] : p.filter((x) => x !== f.id))); }} />
                  <span className="flex-1 font-medium">{f.name}</span>
                  <span className="text-[0.8rem] text-ink-3">{typesOf(f.modules).map((t) => TYPE_LABEL[t]).join(", ") || "—"}{kept.includes(f.id) ? " · in use" : ""}</span>
                </label></li>
              ))
              : u.types.map((t) => (
                <li key={t}><label className="flex items-center gap-3 px-3 py-2.5 text-[0.9rem]">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={types.includes(t)} onChange={(e) => { setErr(""); setTypes((p) => (e.target.checked ? [...p, t] : p.filter((x) => x !== t))); }} />
                  <span className="flex-1 font-medium capitalize">{TYPE_LABEL[t]}</span>
                </label></li>
              ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn btn-primary btn-sm" onClick={firms.length ? keepFirms : keepTypes}>{firms.length ? "Keep these firms in use" : "Keep this type"}</button>
            {(err || (pickOver && (pick.length || !firms.length))) && <span className="text-sm text-neg">{err || pickOver}</span>}
          </div>
        </div>
      )}
      <p className="mt-2 text-[0.8rem] text-ink-3">Silver: 2 firms, 1 type · Gold: 4 firms, 2 types · Platinum: unlimited firms, all types.</p>
    </Section>
  );
}

/** Settings (web account owner): web only, or the Combo version with a pen drive kept in sync. */
function ComboVersion({ until, login }: { until: string | null; login: string }) {
  const on = comboOn(until);
  const day = until ? new Date(`${until}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
  return (
    <Section title="Your version">
      <div className="-mt-1 text-[0.9rem]"><span className="font-medium">{on ? "Combo version" : "Web only"}</span>{on && day && <span className="text-ink-3">{` · until ${day}`}</span>}</div>
      {!on && <p className="mt-1 text-[0.86rem] text-ink-3">
        <>{"For the Combo version, message "}<a className="underline" href={`https://wa.me/${SALES.whatsapp}?text=${encodeURIComponent("I want the Sankhya OS Combo version.")}`} target="_blank" rel="noreferrer">{SALES.phoneLabel}</a>{" on WhatsApp."}</>
      </p>}
    </Section>
  );
}
