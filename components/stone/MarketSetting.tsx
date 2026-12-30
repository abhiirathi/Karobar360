"use client";
import { useState } from "react";
import { publicUrl } from "@/lib/market/site";
import { inMarket, pageFirm, pageSettings, setPageSettings, withMarket, withPage } from "@/lib/market/firm";
import type { MarketSettings } from "@/lib/market/types";
import type { MarketState } from "./Market";
import { Switch } from "./MenuSettings";
import type { Ctx } from "./StoneApp";
import { Note, Section, usePhone } from "./ui";

const WEB = "https://www.sankhyaos.co.in/stone?v=settings&t=market";

/**
 * Settings → Marketplace: being on the shared marketplace is a choice, made for each firm. Two switches: the marketplace,
 * and the company's own page. Each saves at once. Leaving the marketplace keeps the own page, stock and past enquiries.
 */
export default function MarketSetting({ ctx, m }: { ctx: Ctx; m: MarketState }) {
  const S = ctx.root.settings, can = ctx.edit("settings"), cloud = ctx.mode === "cloud", shared = !!m.info?.demo, down = !!m.info?.hidden, phone = usePhone();
  // A company with one business has "" as its firm, so "nothing is being saved" is null.
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState(""), [undo, setUndo] = useState(0);
  // Not saved: the switch is drawn afresh, showing what is really set.
  const fail = (t: string) => { setErr(t); setUndo((n) => n + 1); };
  const only = ctx.perms.firms, group = ctx.firms.length > 1;
  const rows = group ? ctx.firms.filter((f) => (ctx.firm ? f.id === ctx.firm.id : !only?.length || only.includes(f.id))).map((f) => ({ id: f.id, name: f.name })) : [{ id: pageFirm(S), name: S.company }];

  // Pen drive: buyers only ever see the web account's stock, so the switches are there.
  if (ctx.mode === "offline") return (
    <Section title="Marketplace">
      {ctx.driveSync?.state?.token
        ? <Note>Buyers see stock from your web account. Choose there whether it is on the marketplace. <a className="font-medium text-accent underline-offset-4 hover:underline" href={WEB} target="_blank" rel="noreferrer">Open it on the website</a></Note>
        : <Note>Stock on this pen drive is not on the marketplace.</Note>}
    </Section>
  );

  const change = async (firm: string, fn: (x: MarketSettings) => MarketSettings, said: string) => {
    setErr("");
    let slug = m.info?.slugs[firm] ?? "";
    const opens = !!fn(pageSettings(S, firm)).on;
    // A page needs an address before it can open. The first time, the server makes one from the firm's name.
    if (cloud && opens && !slug) {
      setBusy(firm);
      try {
        const r = await fetch("/api/stone/market", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "address", firm }) }), j = (await r.json().catch(() => ({}))) as { slug?: string; error?: string };
        if (!r.ok || !j.slug) { fail(j.error ?? "Could not save. Try again in a minute."); return; }
        slug = j.slug;
        void m.reload();
      } catch { fail("No connection. Try again when you are online."); return; } finally { setBusy(null); }
    }
    ctx.update((d) => { const x = fn(pageSettings(d.settings, firm)); setPageSettings(d.settings, firm, slug ? { ...x, slug } : x); });
    ctx.say(said, "good");
  };

  return (
    <Section title="Marketplace">
      <p className="-mt-1 mb-3 max-w-[64ch] text-[0.86rem] text-ink-3">Being on the marketplace is optional. Switching it off changes nothing in your stock, bills or past enquiries.</p>
      {m.info?.hidden && <div className="mb-3"><Note tone="neg">Your page has been taken down by the SankhyaOS team. Contact us to bring it back.</Note></div>}
      {shared && <div className="mb-3"><Note>This demo account always shows as the sample company. You choose this in your own company account.</Note></div>}
      {cloud && !m.info && m.err && <div className="mb-3"><Note tone="warn">{m.err}</Note></div>}
      <div className="space-y-4">
        {rows.map((f) => {
          const x = pageSettings(S, f.id), on = !!x.on && !down, listed = inMarket(x) && !down, slug = (cloud ? m.info?.slugs[f.id] : x.slug) ?? "", off = !can || shared || down || busy === f.id || (cloud && !m.info);
          return (
            <div key={f.id || "one"} className="overflow-hidden rounded-2xl bg-surface">
              {group && <h3 className="px-4 pt-3.5 text-[1rem] font-semibold" translate="no">{f.name}</h3>}
              <ul className="divide-y divide-surface-2">
                <li className="flex items-start gap-4 px-4 py-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">List on the SankhyaOS marketplace</span>
                    <span className="mt-0.5 block text-[0.86rem] text-ink-3">{listed ? "On: buyers find this stock at sankhyaos.co.in/marketplace, under a supplier number instead of your name." : "Off: none of this stock is on the marketplace."}</span>
                  </span>
                  <Switch key={`l${undo}`} on={listed} disabled={off} label={group ? `${f.name}: list on the marketplace` : "List on the SankhyaOS marketplace"} onChange={(v) => void change(f.id, (q) => withMarket(q, v), v ? "Your stock is on the marketplace." : "Your stock is off the marketplace.")} />
                </li>
                <li className="flex items-start gap-4 px-4 py-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Own page for buyers</span>
                    <span className="mt-0.5 block text-[0.86rem] text-ink-3">{on ? "On: anyone with the link can open it." : "Off: buyers who open the link see “This page is not here”. The marketplace needs this page, so it is off too."}</span>
                    {on && slug && <a className="mt-1 inline-block max-w-full truncate text-[0.86rem] font-medium text-accent underline-offset-4 hover:underline" translate="no" href={cloud ? `/marketplace/open${f.id ? `?firm=${encodeURIComponent(f.id)}` : ""}` : "/marketplace/sample-yard"} target="_blank" rel="noreferrer">{publicUrl(slug).replace("https://", "")}</a>}
                  </span>
                  <Switch key={`p${undo}`} on={on} disabled={off} label={group ? `${f.name}: own page for buyers` : "Own page for buyers"} onChange={(v) => void change(f.id, (q) => withPage(q, v), v ? "Your page is open to buyers." : "Your page is off. Buyers no longer see it.")} />
                </li>
              </ul>
            </div>
          );
        })}
      </div>
      {err && <p role="alert" className="mt-3 text-[0.9rem] text-neg">{err}</p>}
      {can && !phone && <p className="mt-3 text-[0.86rem] text-ink-3"><span>Not using it at all? Take Marketplace out of the left menu too.</span> <button type="button" className="font-medium text-accent underline-offset-4 hover:underline" onClick={() => ctx.go("settings", "menu")}>Open Menu settings</button></p>}
    </Section>
  );
}
