"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Mail, Send } from "lucide-react";
import { lakh, rs } from "@/lib/stone/calc";
import { AFTER, DUES_DEFAULT, EVERY, SALES_DEFAULT, digestParts, dueSince, overdueCustomers, salesSummary, todayIST, type Every, type ReminderKey, type Reminders } from "@/lib/stone/reminders";
import { LICENSE_API, driveSerial } from "@/lib/license-offline";
import { Drawer, Seg } from "./ui";
import { Switch } from "./MenuSettings";
import { useLater } from "@/lib/useLater";
import type { Ctx } from "./StoneApp";

/** Only the owner sets the email updates (any admin on the pen drive, which has one owner). Not in the sample company. */
const canSet = (ctx: Ctx) => ctx.mode !== "demo" && ctx.edit("settings") && (ctx.mode !== "cloud" || !!ctx.me?.isOwner);

async function send(ctx: Ctx, keys: ReminderKey[]): Promise<{ ok: boolean; to?: string; error?: string }> {
  try {
    const r = ctx.mode === "offline"
      ? await fetch(`${LICENSE_API}/api/stone/remind`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serial: driveSerial(), parts: digestParts(ctx.root, ctx.root.settings.reminders, keys) }) })
      : await fetch("/api/stone/remind", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; to?: string; error?: string };
    return r.ok && j.ok ? { ok: true, to: j.to } : { ok: false, error: j.error ?? "The email could not be sent. Try again." };
  } catch {
    return { ok: false, error: "No internet connection. Try again when you are online." };
  }
}

/**
 * Dashboard and customer ledger: "Email updates". Two switches, each with how often: customers to call (past their
 * credit) and a sales summary. The owner gets them by email at 9 in the morning; the pen drive sends when it is online.
 */
export function EmailUpdates({ ctx, label = "Email updates" }: { ctx: Ctx; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved: Reminders = ctx.root.settings.reminders ?? {};
  // The panel keeps its own copy, so a switch answers the moment it is clicked. A company account saves in the
  // background, one change after another; each save writes the whole setting, so quick clicks end on the last one.
  const [r, setR] = useState<Reminders>(saved);
  const savedKey = JSON.stringify(saved);
  const mine = useRef(savedKey);
  useEffect(() => { if (savedKey !== mine.current) { mine.current = savedKey; setR(JSON.parse(savedKey)); } }, [savedKey]);
  // The switch paints first; the save (which redraws the whole dashboard behind) waits until clicking stops, then
  // goes once with the last state. Closing the panel saves straight away.
  const later = useLater<Reminders>((x) => ctx.update((d) => { d.settings.reminders = structuredClone(x); }));
  if (!canSet(ctx)) return null;
  const dues = { ...DUES_DEFAULT, ...r.dues };
  const sales = { ...SALES_DEFAULT, ...r.sales };
  const on = (dues.on ? 1 : 0) + (sales.on ? 1 : 0);
  const offline = ctx.mode === "offline";

  const save = (fn: (x: Reminders) => void) => {
    const x: Reminders = structuredClone(r);
    fn(x);
    setR(x);
    mine.current = JSON.stringify(x);
    later.set(x);
  };
  const setDues = (p: Partial<typeof dues>) => save((x) => {
    x.dues = { ...DUES_DEFAULT, ...x.dues, ...p };
    // Pen drive: count from today, so the first email comes on the next scheduled day, not at once.
    if (offline && p.on) x.sent = { ...x.sent, dues: todayIST() };
  });
  const setSales = (p: Partial<typeof sales>) => save((x) => {
    x.sales = { ...SALES_DEFAULT, ...x.sales, ...p };
    if (offline && p.on) x.sent = { ...x.sent, sales: todayIST() };
  });
  const now = async () => {
    later.flush();
    setBusy(true);
    const keys: ReminderKey[] = [...(dues.on ? ["dues" as const] : []), ...(sales.on ? ["sales" as const] : [])];
    const res = await send(ctx, keys.length ? keys : ["dues", "sales"]);
    setBusy(false);
    ctx.say(res.ok ? `Sent to ${res.to}` : res.error!, res.ok ? "good" : "neg");
  };

  return (
    <>
      <button className="btn btn-quiet btn-sm" onClick={() => setOpen(true)}>
        <Mail size={14} />{label}{on > 0 && <span className="num ml-0.5 rounded-full bg-accent px-1.5 text-[0.7rem] font-semibold leading-[1.15rem] text-accent-ink">{on}</span>}
      </button>
      {open && (
        <Drawer open title="Email updates" onClose={() => { later.flush(); setOpen(false); }}
          sub={offline ? "Sent to the email registered for this pen drive, whenever it is online on or after the day." : `Sent to ${ctx.me?.login ?? "your email"} at 9 in the morning.`}
          footer={<><button className="btn btn-primary" onClick={() => { later.flush(); setOpen(false); }}>Done</button><button className="btn btn-quiet" onClick={now} disabled={busy}><Send size={15} />{busy ? "Sending…" : "Send me one now"}</button></>}>
          <div className="space-y-3">
            <Row title="Customers to call" on={dues.on} onToggle={(v) => setDues({ on: v })}
              hint="Who is past their credit days, how much and since when, with their phone numbers."
              preview={<DuesPreview ctx={ctx} after={dues.after} />}>
              <Pick label="How often" value={dues.every} onChange={(v) => setDues({ every: v })} />
              <div>
                <div className="mb-1.5 text-[0.84rem] text-ink-3">Include customers</div>
                <Seg value={String(dues.after)} onChange={(v) => setDues({ after: Number(v) })} tabs={AFTER.map((a) => ({ key: String(a.key), label: a.key ? `${a.key}+ days late` : "From the first day late" }))} />
              </div>
            </Row>
            <Row title="Sales summary" on={sales.on} onToggle={(v) => setSales({ on: v })}
              hint="Sales before GST, money received and the top customers, against the period before."
              preview={<SalesPreview ctx={ctx} every={sales.every} />}>
              <Pick label="How often" value={sales.every} onChange={(v) => setSales({ every: v })} />
            </Row>
          </div>
          <p className="mt-5 text-[0.84rem] text-ink-3">{EVERY.map((e) => `${e.label} goes ${e.when}`).join("; ")}. Switch an update off here at any time.</p>
        </Drawer>
      )}
    </>
  );
}

function Row({ title, hint, on, onToggle, preview, children }: { title: string; hint: string; on: boolean; onToggle: (v: boolean) => void; preview: ReactNode; children: ReactNode }) {
  return (
    <section className={`rounded-2xl p-4 transition-colors ${on ? "bg-surface" : "bg-surface/60"}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{title}</div>
          <p className="mt-0.5 text-[0.86rem] text-ink-2">{hint}</p>
        </div>
        <Switch on={on} label={title} onChange={onToggle} instant />
      </div>
      {/* The options open and close smoothly; closed, they are out of the tab order. */}
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`} inert={!on}>
        <div className="min-h-0 overflow-hidden"><div className="mt-4 space-y-3 border-t border-surface-2 pt-4">{children}</div></div>
      </div>
      <div className="mt-3 text-[0.84rem] text-ink-3">{preview}</div>
    </section>
  );
}

function Pick({ label, value, onChange }: { label: string; value: Every; onChange: (v: Every) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-[0.84rem] text-ink-3">{label}</div>
      <Seg value={value} onChange={onChange} tabs={EVERY.map((e) => ({ key: e.key, label: e.label }))} />
    </div>
  );
}

function DuesPreview({ ctx, after }: { ctx: Ctx; after: number }) {
  const L = useMemo(() => overdueCustomers(ctx.root, after), [ctx.root, after]);
  const total = L.reduce((a, x) => a + x.amount, 0);
  return <>Today it would list {L.length ? <><b className="text-ink-2">{L.length} customer{L.length === 1 ? "" : "s"}</b>, {lakh(total)} overdue{L[0] ? `, led by ${L[0].party} (${rs(L[0].amount)})` : ""}.</> : "nobody: no customer is that late."}</>;
}

function SalesPreview({ ctx, every }: { ctx: Ctx; every: Every }) {
  const days = EVERY.find((e) => e.key === every)!.days;
  const S = useMemo(() => salesSummary(ctx.root, days), [ctx.root, days]);
  return <>Last {days} days: <b className="text-ink-2">{lakh(S.revenue)}</b> in sales from {S.invoices} invoice{S.invoices === 1 ? "" : "s"}, {lakh(S.collected)} received.</>;
}

/** Pen drive: sends the updates that fell due while the drive was offline, once it is online. */
export function ReminderSender({ ctx }: { ctx: Ctx }) {
  const busy = useRef(false);
  const latest = useRef(ctx);
  latest.current = ctx;
  useEffect(() => {
    const run = async () => {
      const c = latest.current;
      if (busy.current || !navigator.onLine || c.mode !== "offline") return;
      const r = c.root.settings.reminders;
      const today = todayIST();
      const keys: ReminderKey[] = [];
      if (r?.dues?.on && dueSince(r.dues.every, r.sent?.dues, today)) keys.push("dues");
      if (r?.sales?.on && dueSince(r.sales.every, r.sent?.sales, today)) keys.push("sales");
      if (!keys.length) return;
      busy.current = true;
      const res = await send(c, keys);
      busy.current = false;
      if (res.ok) c.update((d) => { const x = d.settings.reminders ?? {}; x.sent = { ...x.sent, ...Object.fromEntries(keys.map((k) => [k, today])) }; d.settings.reminders = x; });
    };
    const t = setTimeout(run, 8000);
    const h = setInterval(run, 3600e3);
    window.addEventListener("online", run);
    return () => { clearTimeout(t); clearInterval(h); window.removeEventListener("online", run); };
  }, []);
  return null;
}
