"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Bell, BookOpen, Compass, Download, LifeBuoy, PencilLine, RefreshCw, Settings } from "lucide-react";
import { ago, clearDraft, draftScope, useDrafts } from "@/lib/stone/drafts";
import { daysSince } from "@/lib/stone/calc";
import { usable } from "@/lib/license";
import { daysText, type Lic } from "./License";
import { ImportButtons } from "./ImportData";
import { useAlerts } from "./Overview";
import { openTour } from "./Tour";
import { Drawer } from "./ui";
import type { Ctx } from "./StoneApp";

/** Anything on the page can open the panel: window.dispatchEvent(new Event(OPEN_INBOX)). */
export const OPEN_INBOX = "k360-inbox";
export const openInbox = () => { try { window.dispatchEvent(new Event(OPEN_INBOX)); } catch {} };

/**
 * The right end of every page's header: the quick tour of this page, How to use, the plan as a small pill and a bell. The bell opens one panel with
 * everything that used to stack above the page as banners: what needs you, forms not saved yet, a new version,
 * and the first steps for a new company. The count on the bell leaves the first steps out.
 */
export function HeaderTools({ ctx, lic, onPlan, howTo, phone }: { ctx: Ctx; lic: Lic | null; onPlan: () => void; /** Opens How to use; not given when the company took it out of the menu. */ howTo?: () => void; phone?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const o = () => setOpen(true);
    window.addEventListener(OPEN_INBOX, o);
    return () => window.removeEventListener(OPEN_INBOX, o);
  }, []);

  const alerts = useAlerts(ctx);
  const drafts = useDrafts(draftScope(ctx.mode, ctx.me));
  const web = ctx.web;
  const up = ctx.updates;
  const webNew = !!web && ctx.mode !== "offline" && web.on && web.newer && !!web.live;
  const offNew = !!up && ctx.mode === "offline" && up.on && !up.since && !!up.info?.newer && !!up.info.latest && up.prog?.step !== "done";
  const updates = (webNew ? 1 : 0) + (offNew ? 1 : 0);

  const root = ctx.root;
  const fewRecords = root.blocks.length + root.sales.length + root.lots.length < 3;
  const started = root.settings.startedOn;
  const importStep = ctx.edit("settings") && (ctx.mode === "demo" ? fewRecords : !started || daysSince(started) <= 30);
  const owner = ctx.owner;
  const sampleStep = owner && fewRecords && ctx.mode !== "offline";

  const count = alerts.length + drafts.length + updates;
  const urgent = alerts.some((a) => a.tone === "neg");
  const go = (...g: Parameters<Ctx["go"]>) => { setOpen(false); ctx.go(...g); };

  return (
    <div className="no-print flex items-center gap-2">
      {!phone && (
        <button type="button" data-tour="quick-tour" onClick={openTour} title="A short guide to this screen" className="focusable inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-surface px-3.5 text-[0.84rem] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
          <Compass size={15} strokeWidth={1.9} />Quick tour
        </button>
      )}
      {howTo && !phone && (
        <button type="button" onClick={howTo} className="focusable inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-surface px-3.5 text-[0.84rem] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
          <LifeBuoy size={15} strokeWidth={1.9} />How to use
        </button>
      )}
      {lic && (!phone || (!!lic.state && lic.state.daysLeft <= 3)) && <PlanPill lic={lic} onOpen={onPlan} />}
      {phone && ctx.can("settings") !== "none" && (
        <button type="button" onClick={() => ctx.go("settings", "")} aria-label="Settings"
          className="focusable grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
          <Settings size={17} strokeWidth={1.9} />
        </button>
      )}
      <button type="button" onClick={() => setOpen(true)} aria-label={count ? `Notifications, ${count}` : "Notifications"}
        className="focusable relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink-2 lg:h-9 lg:w-9 transition-colors hover:bg-surface-2 hover:text-ink">
        <Bell size={17} strokeWidth={1.9} />
        {count > 0 && (
          <span className={`num absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[0.68rem] font-semibold leading-none ${urgent ? "bg-neg text-white" : "bg-accent text-accent-ink"}`}>
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      <Drawer open={open} title="Notifications" sub={count ? `${count} item${count === 1 ? "" : "s"}` : "Nothing needs you right now"} onClose={() => setOpen(false)}>
        <div className="space-y-7">
          {(webNew || offNew) && (
            <Group title="New version">
              {webNew && (
                <Row tone="good" text={<><b>A new version of Sankhya OS is ready.</b> Save what you are typing first. Your data stays as it is.</>}
                  actions={<button className="btn btn-primary btn-sm" onClick={() => web?.apply()}><RefreshCw size={14} />Update now</button>} />
              )}
              {offNew && up?.info?.latest && (
                <Row tone="good" text={<><b>Version {up.info.latest.version} is available.</b> {up.info.latest.notes || ""}</>}
                  actions={<button className="btn btn-primary btn-sm" onClick={() => go("settings", "account")}><Download size={14} />Update</button>} />
              )}
            </Group>
          )}

          {alerts.length > 0 && (
            <Group title="Needs you" aside={`${alerts.length}`}>
              <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
                {alerts.map((a, i) => (
                  <li key={i}>
                    <button onClick={() => go(...a.go)} className="group flex w-full items-start gap-3 px-4 py-3 text-left text-[0.9rem] transition-colors hover:bg-surface-2">
                      <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${a.tone === "neg" ? "bg-neg" : "bg-warn"}`} />
                      <span className="flex-1 text-ink-2 group-hover:text-ink [&_b]:font-semibold [&_b]:text-ink">{a.text}</span>
                      <ArrowRight size={14} className="mt-1 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </Group>
          )}

          {drafts.length > 0 && (
            <Group title="Not saved yet">
              {drafts.map((d) => (
                <Row key={d.key} icon={<PencilLine size={15} className="text-accent" />}
                  text={<><b>{d.label}</b>{d.detail ? `, ${d.detail}` : ""} <span className="text-ink-3">({ago(d.at)})</span></>}
                  actions={<><button className="btn btn-primary btn-sm" onClick={() => go(d.view, d.sub)}>Continue</button><button className="btn btn-quiet btn-sm" onClick={() => clearDraft(d.key)}>Discard</button></>} />
              ))}
            </Group>
          )}

          {(importStep || sampleStep) && (
            <Group title="Get started">
              {importStep && (
                <Row text={<><b>Bring in your existing data.</b> Fill the Excel template with your blocks, slabs, customers, invoices, stores and labour, then upload it.</>}
                  actions={<ImportButtons ctx={ctx} />} />
              )}
              {sampleStep && (
                <Row text={<><b>See every section filled in.</b> Load a sample stone business, or read the step-by-step guide.</>}
                  actions={<><SampleButton ctx={ctx} onDone={() => go("overview")} /><button className="btn btn-quiet btn-sm" onClick={() => go("help")}><BookOpen size={14} />How to use</button></>} />
              )}
            </Group>
          )}

          {!count && !importStep && !sampleStep && (
            <p className="py-10 text-center text-ink-3">Alerts about blocks, invoices, dues and stock show here when something needs you.</p>
          )}
        </div>
      </Drawer>
    </div>
  );
}

/** Loads the sample stone business; asks once more when the company already has a few records. */
function SampleButton({ ctx, onDone }: { ctx: Ctx; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const any = ctx.root.blocks.length + ctx.root.sales.length + ctx.root.parties.length > 0;
  return (
    <button className="btn btn-quiet btn-sm" onClick={() => {
      if (any && !sure) { setSure(true); return; }
      ctx.reset(false); ctx.say("Sample data loaded in every section", "good"); onDone();
    }}>{sure ? "Yes, replace them with sample data" : "Load sample data"}</button>
  );
}

/** The plan as one small pill: days left in the trial, or a renewal close to its date. Opens the plan and referrals. */
function PlanPill({ lic, onOpen }: { lic: Lic; onOpen: () => void }) {
  const s = lic.state;
  if (!s || !usable(s)) return null;
  if (s.phase === "paid" && s.daysLeft > 15) return null;
  const soon = s.daysLeft <= 3;
  const label = s.phase === "trial" ? <><span className="hidden sm:inline">Trial: </span>{daysText(s.daysLeft)} left</> : <><span className="hidden sm:inline">Renew in </span>{daysText(s.daysLeft)}</>;
  return (
    <button type="button" onClick={onOpen} title={lic.owner ? (s.phase === "trial" ? "Activate the full version, or refer and earn" : "Renew") : "See plan"}
      className={`focusable num inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[0.84rem] font-medium transition-colors ${soon ? "bg-warn-soft text-warn hover:brightness-95" : "bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${soon ? "bg-warn" : "bg-accent"}`} />
      {label}
    </button>
  );
}

function Group({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-baseline gap-2 text-[0.95rem] font-semibold">{title}{aside && <span className="num text-[0.82rem] font-normal text-ink-3">{aside}</span>}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Row({ text, actions, icon, tone }: { text: ReactNode; actions?: ReactNode; icon?: ReactNode; tone?: "good" }) {
  return (
    <div className={`rounded-2xl px-4 py-3 text-[0.9rem] ${tone === "good" ? "bg-accent-soft" : "bg-surface"}`}>
      <div className="flex items-start gap-2.5">{icon && <span className="mt-0.5 shrink-0">{icon}</span>}<span className="text-ink-2 [&_b]:font-semibold [&_b]:text-ink">{text}</span></div>
      {actions && <div className="mt-2.5 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
