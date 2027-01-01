"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { offlineAuth } from "@/lib/offline-auth";
import { AREAS, ROLES, clampPerms, level, roleLabel, type AreaKey, type Level, type Me, type Perms } from "@/lib/stone/perm";
import { hasBlocks, jobOnly } from "@/lib/stone/modules";
import type { Modules } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Grid, Note, TextIn } from "./ui";

/** Areas that make sense for this business. */
export function areasFor(m: Modules) {
  const on: Record<AreaKey, boolean> = {
    quarry: m.quarry, blocks: hasBlocks(m), processing: m.processing, jobwork: !!m.jobwork, stores: m.stores, stock: (m.depot || m.trading || m.processing || m.imports) && !jobOnly(m),
    sales: true, ledgers: true, trade: false /* imports are bought under Blocks and purchases; nothing in the app goes by this one */, parties: true, tally: true, settings: true, labour: m.processing || m.quarry || m.stores,
  };
  return AREAS.filter((a) => on[a.key]);
}

const LEVELS: { key: Level; label: string }[] = [{ key: "none", label: "Hidden" }, { key: "view", label: "View only" }, { key: "edit", label: "Edit" }];

/** One plain line instead of a row of badges. */
function accessLine(p: Perms, areas: { key: AreaKey; label: string }[]) {
  const edit = areas.filter((a) => level(p, a.key) === "edit").map((a) => a.label);
  const view = areas.filter((a) => level(p, a.key) === "view").map((a) => a.label);
  const parts = [edit.length ? `Edits ${edit.join(", ")}` : "", view.length ? `Views ${view.join(", ")}` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No sections yet";
}

// The demo has no real logins; people added here live only in this browser.
const DEMO_KEY = "k360-demo-team";
const demoSeed = (owner: string): Me[] => {
  const mk = (id: string, name: string, login: string, role: string, extra: Partial<Me> = {}): Me => ({ id, orgId: "demo", orgName: "", name, login, role, perms: structuredClone(ROLES.find((r) => r.key === role)?.perms ?? ROLES[0].perms), isOwner: false, active: true, lastLogin: new Date(Date.now() - 86400000).toISOString(), ...extra });
  return [
    { ...mk("d0", owner, "owner@yourcompany.in", "owner"), isOwner: true, perms: ROLES[0].perms },
    mk("d1", "Sunita Jain", "sunita.accounts@gmail.com", "accountant"),
    mk("d2", "Imran Khan", "imran.sales@gmail.com", "sales"),
    mk("d3", "Ramesh Gurjar", "ramesh.gate@gmail.com", "gate", { lastLogin: null }),
    mk("d4", "Kalu Ram", "kaluram.yard@gmail.com", "yard", { active: false }),
  ];
};

export default function Team({ ctx }: { ctx: Ctx }) {
  const demo = ctx.mode === "demo";
  const [users, setUsers] = useState<Me[] | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Me | "new" | null>(null);
  const [shared, setShared] = useState<{ name: string; login: string; invited: boolean } | null>(null);
  const [roles, setRoles] = useState(false);
  // Pen drive: the team is kept on the drive itself, and there is no Tally.
  const drive = ctx.mode === "offline";
  const areas = useMemo(() => areasFor(ctx.mods).filter((a) => !(drive && a.key === "tally")), [ctx.mods, drive]);

  const load = useCallback(async () => {
    if (demo) {
      try { const s = localStorage.getItem(DEMO_KEY); setUsers(s ? JSON.parse(s) : demoSeed("You (owner)")); } catch { setUsers(demoSeed("You (owner)")); }
      return;
    }
    if (drive) {
      setUsers([{ id: "owner", orgId: "drive", orgName: "", name: "Owner", login: "", role: "owner", perms: ROLES[0].perms, isOwner: true, active: true }, ...offlineAuth.team()]);
      return;
    }
    const r = await fetch("/api/team", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setUsers(j.users); else setErr(j.error ?? "Could not load the team.");
  }, [demo, drive]);
  useEffect(() => { load(); }, [load]);

  const saveDemo = (list: Me[]) => { setUsers(list); try { localStorage.setItem(DEMO_KEY, JSON.stringify(list)); } catch {} };
  const appUrl = typeof window !== "undefined" ? `${window.location.origin}/stone` : "/stone";
  const people = users ?? [];
  const activeCount = people.filter((u) => u.active).length;

  return (
    <div className="max-w-[880px]">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1">
          {drive ? <p className="text-ink-2">Add your sales team, munim and supervisors. Each one opens this pen drive with their own password and sees only the sections you allow.</p>
          : <p className="text-ink-2">Add your inventory managers, sales team and munim by email. Each one signs in with Google or an email link, on the website or the installed app, and sees only the firms and sections you allow.</p>}
        </div>
        <button data-tour="add" className="btn btn-primary" onClick={() => setEdit("new")}><Plus size={16} />Add person</button>
      </div>
      {demo && <div className="mt-4"><Note>Demo: add or change people to try it. No real login is created.</Note></div>}
      {drive && <div className="mt-4"><Note>These logins work on this pen drive only. If you also use the web version, add the person in Team there too.</Note></div>}
      {err && <div className="mt-4"><Note tone="neg">{err}</Note></div>}
      {!users && !err && <div className="mt-6 text-ink-3">Loading…</div>}

      {users && (
        <>
          <div className="mt-6 mb-2 text-[0.82rem] text-ink-3">{people.length} {people.length === 1 ? "person" : "people"} · {activeCount} active</div>
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {people.map((u) => (
              <li key={u.id}>
                <button className="focusable flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60 disabled:pointer-events-none" disabled={drive && u.isOwner} onClick={() => setEdit(u)}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-semibold ${u.active ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-3"}`}>{u.name.slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{u.name}</span>
                      {u.id === ctx.me?.id && <span className="text-[0.82rem] text-ink-3">you</span>}
                      {!(drive && u.isOwner) && <span className="text-[0.86rem] text-ink-2">{u.isOwner ? "Owner" : roleLabel(u.role)}</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.82rem] text-ink-3">{u.login}{ctx.firms.length > 1 && !u.isOwner && u.perms?.firms?.length ? ` · ${ctx.firms.filter((f) => u.perms.firms!.includes(f.id)).map((f) => f.name).join(", ")}` : ""}</span>
                    <span className="mt-0.5 block truncate text-[0.82rem] text-ink-3">{u.isOwner ? "Full access to everything" : accessLine(u.perms, areas)}</span>
                  </span>
                  <span className="hidden shrink-0 text-right text-[0.8rem] sm:block">
                    {drive && u.isOwner ? null : !u.active ? <span className="font-medium text-neg">Switched off</span> : <span className="text-ink-3">{u.id === ctx.me?.id ? "Active now" : u.lastLogin ? lastIn(u.lastLogin) : "Not signed in yet"}</span>}
                  </span>
                  {!(drive && u.isOwner) && <ChevronRight size={16} className="shrink-0 text-ink-3" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-8">
        <button data-tour="roles" className="inline-flex items-center gap-1.5 text-[0.9rem] font-medium text-accent hover:underline" onClick={() => setRoles((r) => !r)} aria-expanded={roles}>
          <ChevronDown size={15} className={`transition-transform ${roles ? "rotate-180" : ""}`} />What each role can do
        </button>
        {roles && (
          <div className="scroll-thin mt-3 overflow-x-auto rounded-2xl bg-surface">
            <table className="w-full min-w-[640px] text-left text-[0.86rem]">
              <thead><tr className="text-[0.78rem] text-ink-3"><th className="px-4 py-2.5 font-medium">Role</th><th className="px-3 py-2.5 font-medium">Can edit</th><th className="px-3 py-2.5 font-medium">Can only view</th></tr></thead>
              <tbody>
                {ROLES.filter((r) => r.key !== "custom").map((r) => (
                  <tr key={r.key} className="border-t border-surface-2 align-top">
                    <td className="px-4 py-2.5"><div className="font-medium">{r.label}</div><div className="text-[0.78rem] text-ink-3">{r.blurb}</div></td>
                    <td className="px-3 py-2.5 text-ink-2">{areas.filter((a) => level(r.perms, a.key) === "edit").map((a) => a.label).join(", ") || "—"}</td>
                    <td className="px-3 py-2.5 text-ink-2">{areas.filter((a) => level(r.perms, a.key) === "view").map((a) => a.label).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {edit && (
        <PersonForm ctx={ctx} person={edit === "new" ? null : edit} areas={areas} demo={demo} drive={drive}
          onClose={() => setEdit(null)}
          onDemoSave={(u, remove) => saveDemo(remove ? people.filter((x) => x.id !== u.id) : people.some((x) => x.id === u.id) ? people.map((x) => (x.id === u.id ? u : x)) : [...people, u])}
          onSaved={(u, isNew, invited) => { setEdit(null); load(); if (isNew && drive) ctx.say(`${u.name} is added. Give them the password you set.`, "good"); else if (isNew) setShared({ name: u.name, login: u.login, invited }); }}
          onRemoved={() => { setEdit(null); load(); }} />
      )}

      {shared && (
        <Drawer open title={`${shared.name} is added`} sub="No password needed. They sign in with their email." onClose={() => setShared(null)}
          footer={<><a className="btn btn-primary" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`You now have a Sankhya OS login for ${ctx.db.settings.company}.\nOpen ${appUrl} and sign in with Google or "Email me a sign-in link" using ${shared.login}\nYou can install the app from the same page.`)}`}><WhatsAppIcon size={15} />Tell them on WhatsApp</a><button className="btn btn-quiet" onClick={() => setShared(null)}>Done</button></>}>
          <div className="rounded-2xl bg-surface p-4 text-[0.95rem]">
            <div className="text-ink-3">Open</div><div className="font-medium">{appUrl}</div>
            <div className="mt-3 text-ink-3">Sign in with</div><div className="font-medium">{shared.login}</div>
            <div className="mt-1 text-[0.86rem] text-ink-2">Continue with Google, or Email me a sign-in link</div>
          </div>
          <div className="mt-3"><Note>{demo ? "Demo only: no login is created and no email is sent." : shared.invited ? `We emailed ${shared.login} with these steps.` : "The invite email could not be sent; share the steps on WhatsApp instead."}</Note></div>
        </Drawer>
      )}
    </div>
  );
}

function PersonForm({ ctx, person, areas, demo, drive, onClose, onSaved, onRemoved, onDemoSave }: {
  ctx: Ctx; person: Me | null; areas: { key: AreaKey; label: string; hint: string }[]; demo: boolean; drive: boolean;
  onClose: () => void; onSaved: (u: Me, isNew: boolean, invited: boolean) => void; onRemoved: () => void; onDemoSave: (u: Me, remove?: boolean) => void;
}) {
  const isOwnerRow = !!person?.isOwner;
  const [name, setName] = useState(person?.name ?? "");
  const [login, setLogin] = useState(person?.login ?? "");
  const [role, setRole] = useState(person?.role ?? "sales");
  const [perms, setPerms] = useState<Perms>(() => person && !person.isOwner ? { areas: { ...(person.perms?.areas ?? {}) }, costs: !!person.perms?.costs, team: !!person.perms?.team, ...(person.perms?.firms?.length ? { firms: [...person.perms.firms] } : {}) } : structuredClone(ROLES.find((r) => r.key === "sales")!.perms));
  const [active, setActive] = useState(person?.active ?? true);
  const [pass, setPass] = useState(""); // pen drive: the password the owner gives them
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const mine = ctx.perms;
  const ownerActor = ctx.owner;
  const self = !!person && person.id === ctx.me?.id; // a manager cannot change their own access
  const limited = clampPerms(mine, ownerActor, perms);
  const rank = { none: 0, view: 1, edit: 2 } as const;

  const pickRole = (k: string) => {
    setRole(k);
    const r = ROLES.find((x) => x.key === k);
    if (r && k !== "custom") setPerms({ ...structuredClone(r.perms), ...(perms.firms?.length ? { firms: perms.firms } : {}) });
  };
  const setArea = (a: AreaKey, l: Level) => { setRole("custom"); setPerms({ ...perms, areas: { ...perms.areas, [a]: l } }); };
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(login.trim());
  const passOk = !drive || (person && !pass ? true : pass.trim().length >= 6);
  const ready0 = !!name.trim() && (drive ? !!login.trim() : emailOk) && passOk;
  const firmsAll = ctx.firms;
  const firmChoice = (mine.firms?.length ? firmsAll.filter((f) => mine.firms!.includes(f.id)) : firmsAll);
  // Least privilege: a new person gets no firm until one is picked. "All firms" (with the group view) is a choice of its own.
  const [allFirms, setAllFirms] = useState(() => !!person && !person.isOwner && !person.perms?.firms?.length);
  const toggleFirm = (id: string) => {
    const cur = perms.firms ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setAllFirms(false);
    setPerms({ ...perms, firms: next.length ? next : undefined });
  };
  const needFirm = !isOwnerRow && firmsAll.length > 1 && !allFirms && !perms.firms?.length;

  const ready = ready0 && !needFirm;
  const save = async () => {
    if (needFirm) return setErr("Pick the firms this person works in.");
    if (demo) {
      const u: Me = { ...(person ?? { id: `d${Date.now()}`, orgId: "demo", orgName: "", isOwner: false, lastLogin: null }), name, login: login.trim().toLowerCase(), role, perms: limited, active } as Me;
      onDemoSave(u);
      onSaved(u, !person, false);
      return;
    }
    setBusy(true);
    setErr("");
    if (drive) {
      const by = offlineAuth.current();
      const bad = by ? await offlineAuth.saveMember(by, { id: person?.id, name, login, role, perms: limited, active, pass }) : "Sign in again.";
      setBusy(false);
      if (bad) setErr(bad); else onSaved({ name, login } as Me, !person, false);
      return;
    }
    const r = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: person?.id, name, login, role, perms: limited, active }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) onSaved(j.user, !person, !!j.invited);
    else setErr(j.error ?? "Could not save.");
  };
  const remove = async () => {
    if (!person) return;
    if (demo) { onDemoSave(person, true); onRemoved(); return; }
    if (drive) {
      const by = offlineAuth.current();
      const bad = by ? offlineAuth.removeMember(by, person.id) : "Sign in again.";
      if (bad) setErr(bad); else onRemoved();
      return;
    }
    const r = await fetch(`/api/team?id=${person.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) onRemoved(); else setErr(j.error ?? "Could not remove.");
  };

  const Step = ({ n, title, sub }: { n: number; title: string; sub?: string }) => (
    <div className="mb-3 mt-7 flex items-start gap-3 first:mt-1">
      <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-[0.75rem] font-semibold text-accent-ink">{n}</span>
      <span><span className="block font-semibold">{title}</span>{sub && <span className="block text-[0.84rem] text-ink-2">{sub}</span>}</span>
    </div>
  );

  return (
    <Drawer open wide title={person ? person.name : "Add a person"} sub={isOwnerRow ? "The owner always has full access." : undefined} onClose={onClose}
      footer={<>
        <button className="btn btn-primary" disabled={busy || !ready} onClick={save}>{busy ? "Saving…" : person ? "Save" : drive ? "Add person" : "Add and send invite"}</button>
        <button className="btn btn-quiet" onClick={onClose}>Cancel</button>
        {err && <span className="text-sm text-neg">{err}</span>}
        {person && !isOwnerRow && person.id !== ctx.me?.id && (confirmDel
          ? <span className="ml-auto flex items-center gap-2 text-sm">Remove {person.name}?<button className="btn btn-quiet btn-sm !text-neg" onClick={remove}>Yes, remove</button><button className="btn btn-quiet btn-sm" onClick={() => setConfirmDel(false)}>No</button></span>
          : <button className="btn btn-quiet btn-sm ml-auto !text-neg" onClick={() => setConfirmDel(true)}>Remove</button>)}
      </>}>
      <Step n={1} title="Who" sub={person ? undefined : drive ? "They pick their name when the pen drive opens, and enter this password." : "They sign in with this email, using Google or an email link. No password to share."} />
      <Grid cols={2}>
        <F label="Name"><TextIn value={name} onChange={setName} placeholder="Ramesh Gurjar" /></F>
        {drive ? <>
          <F label="Email or mobile number"><TextIn value={login} onChange={setLogin} placeholder="ramesh@gmail.com" /></F>
          <F label={person ? "New password" : "Password"} hint={person ? "Leave empty to keep the old one" : undefined} err={pass && !passOk ? "At least 6 characters" : undefined}><input className="field" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" placeholder="At least 6 characters" /></F>
        </> : <F label="Email" err={login.trim() && !emailOk ? "Enter a full email address" : undefined}><TextIn type="email" value={login} onChange={setLogin} placeholder="ramesh@gmail.com" /></F>}
      </Grid>
      {self && !isOwnerRow && <div className="mt-4"><Note>This is your own login. Only the owner can change what you can open.</Note></div>}

      {!isOwnerRow && !self && firmsAll.length > 1 && (
        <>
          <Step n={2} title="Which firms" sub="Pick the companies of your group this person works in. They see nothing else." />
          <div className="flex flex-wrap gap-2">
            {firmChoice.length === firmsAll.length && (
              <button type="button" aria-pressed={allFirms} onClick={() => { setAllFirms(true); setPerms({ ...perms, firms: undefined }); }}
                className={`focusable inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[0.9rem] transition-colors ${allFirms ? "border-accent bg-accent-soft font-medium" : "border-surface-2 hover:bg-surface-2"}`}>
                {allFirms && <Check size={14} className="text-accent" />}All firms and the group view
              </button>
            )}
            {firmChoice.map((f) => {
              const on = !!perms.firms?.includes(f.id);
              return (
                <button key={f.id} type="button" aria-pressed={on} onClick={() => toggleFirm(f.id)}
                  className={`focusable inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[0.9rem] transition-colors ${on ? "border-accent bg-accent-soft font-medium" : "border-surface-2 hover:bg-surface-2"}`}>
                  {on && <Check size={14} className="text-accent" />}{f.name}
                </button>
              );
            })}
          </div>
          <p className={`mt-2 text-[0.82rem] ${needFirm ? "text-neg" : "text-ink-3"}`}>{perms.firms?.length ? `Sees only ${firmsAll.filter((f) => perms.firms!.includes(f.id)).map((f) => f.name).join(", ")}.` : allFirms ? "Sees every firm and the group view." : "Pick at least one firm."}</p>
        </>
      )}

      {!isOwnerRow && !self && (
        <>
          <Step n={firmsAll.length > 1 ? 3 : 2} title="Role" sub="Pick the closest one. It fills in the access below." />
          <div className="grid gap-1.5 sm:grid-cols-2">
            {ROLES.filter((r) => r.key !== "custom").map((r) => (
              <label key={r.key} className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 transition-colors ${role === r.key ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
                <input type="radio" name="role" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={role === r.key} onChange={() => pickRole(r.key)} />
                <span><span className="block text-[0.92rem] font-medium">{r.label}</span><span className="block text-[0.8rem] text-ink-2">{r.blurb}</span></span>
              </label>
            ))}
          </div>
          {role === "custom" && <p className="mt-2 text-[0.84rem] text-ink-3">Custom: you changed the access below.</p>}

          <Step n={firmsAll.length > 1 ? 4 : 3} title="What they can open" sub="Hidden: not in their menu. View: can look, not change. Edit: can add and change." />
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {areas.map((a) => {
              const cur = level(perms, a.key);
              const max = level(mine, a.key);
              return (
                <li key={a.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <div className="min-w-[180px] flex-1"><div className="text-[0.92rem] font-medium">{a.label}</div><div className="text-[0.78rem] text-ink-3">{a.hint}</div></div>
                  <div className="inline-flex rounded-full bg-surface-2 p-0.5 text-[0.84rem]" role="radiogroup" aria-label={a.label}>
                    {LEVELS.map((l) => (
                      <button key={l.key} type="button" role="radio" aria-checked={cur === l.key} disabled={rank[l.key] > rank[max]} onClick={() => setArea(a.key, l.key)}
                        className={`min-w-[64px] rounded-full px-3 py-1 transition-colors disabled:opacity-35 ${cur === l.key ? (l.key === "edit" ? "bg-accent font-medium text-accent-ink" : "bg-surface font-medium shadow-sm") : "text-ink-2"}`}>
                        {l.label}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Toggle on={perms.costs} disabled={!mine.costs} onChange={(v) => { setRole("custom"); setPerms({ ...perms, costs: v }); }} label="Sees costs and margins" hint="Purchase rates, cost per sq ft, profit on invoices" />
            <Toggle on={perms.team} disabled={!ownerActor} onChange={(v) => { setRole("custom"); setPerms({ ...perms, team: v }); }} label="Can add people" hint={ownerActor ? "Within their own access" : "Only the owner can give this"} />
          </div>
          {person && <div className="mt-2"><Toggle on={active} onChange={setActive} label="Login switched on" hint="Switch off to block this person without removing them" /></div>}
        </>
      )}
      {isOwnerRow && <div className="mt-4"><Note>You can change the owner’s name and sign-in email here.</Note></div>}
    </Drawer>
  );
}

/** A switch whose state reads at a glance: knob left + grey + "Off", or knob right + green + tick + "On". The whole card is the switch. */
function Toggle({ on: saved, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  // Flips the moment it is pressed, and follows the saved value when that changes.
  const [on, setOn] = useState(saved);
  useEffect(() => { setOn(saved); }, [saved]);
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => { const n = !on; setOn(n); onChange(n); }}
      className={`focusable flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left transition-colors ${on ? "bg-accent-soft ring-1 ring-accent/30" : "bg-surface hover:bg-surface-2"} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <span aria-hidden className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-ink/20"}`}>
        <span className={`absolute left-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.3,1.4,0.5,1)] motion-reduce:transition-none ${on ? "translate-x-5" : "translate-x-0"}`}>
          {on && <Check size={12} strokeWidth={3} className="text-accent" />}
        </span>
      </span>
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{hint && <span className="block text-[0.8rem] text-ink-3">{hint}</span>}</span>
      <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[0.72rem] font-semibold uppercase tracking-wide ${on ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3"}`}>{on ? "On" : "Off"}</span>
    </button>
  );
}

export { Toggle };

/** "Active today", "Last in yesterday", "Last in 26 Nov". */
function lastIn(iso: string) {
  const d = new Date(iso), now = new Date();
  const day = (x: Date) => x.toISOString().slice(0, 10);
  if (day(d) === day(now)) return `Active today, ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (day(d) === day(y)) return "Last in yesterday";
  return `Last in ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}
