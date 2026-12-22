// Server-only access to the Sankhya OS database. Every database function checks K360_SECRET,
// so the public key alone cannot read or write anything.
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Project URL and publishable key are public by design (Supabase ships them to browsers); access is gated by the secret below.
const URL_ = process.env.K360_SUPABASE_URL || "https://uanjptxexthdhiidnxyv.supabase.co";
const KEY = process.env.K360_SUPABASE_KEY || "sb_publishable_PowF-ZhN153nXh_mi1Vd_A_XLpqBAhz";
// Server-only key, set as the K360_SECRET environment variable on Vercel. Never put it in code.
const SECRET = process.env.K360_SECRET ?? "";
const LOCAL = process.env.K360_LOCAL === "1";

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (LOCAL) return local(fn, args) as T;
  if (!SECRET) throw new Error("K360_SECRET is not set on the server");
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: SECRET, ...args }),
    cache: "no-store",
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`db ${fn} ${r.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

// ─── Local stand-in (K360_LOCAL=1) for development without network ───────────

type LUser = { id: string; org_id: string; name: string; login: string; pass: string; role: string; perms: unknown; is_owner: boolean; active: boolean; created_at: string; last_login: string | null; fails: number };
type LDB = {
  orgs: { id: string; name: string; cat_token: string | null; tally_key: string | null }[];
  users: LUser[];
  sessions: { token: string; user_id: string; exp: number }[];
  data: { org_id: string; section: string; data: unknown; version: number; at: string }[];
  files: { id: string; org_id: string; mime: string; data: string }[];
};
type LBackup = { id: string; org_id: string; kind: string; day: string; data: unknown; bytes: number; by: string | null; at: string };
const FILE = "/tmp/k360-local.json";
const ld = (): LDB => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { orgs: [], users: [], sessions: [], data: [], files: [] });
const ls = (d: LDB) => writeFileSync(FILE, JSON.stringify(d));
const hash = (p: string) => { const s = randomBytes(8).toString("hex"); return `${s}:${scryptSync(p, s, 32).toString("hex")}`; };
const ok = (p: string, h: string) => { const [s, v] = h.split(":"); return timingSafeEqual(Buffer.from(v, "hex"), scryptSync(p, s, 32)); };
const uj = (d: LDB, u: LUser) => ({ id: u.id, orgId: u.org_id, name: u.name, login: u.login, role: u.role, perms: u.perms, isOwner: u.is_owner, active: u.active, createdAt: u.created_at, lastLogin: u.last_login, orgName: d.orgs.find((o) => o.id === u.org_id)?.name });
const sess = (d: LDB, u: LUser) => { const t = randomBytes(24).toString("hex"); d.sessions.push({ token: t, user_id: u.id, exp: Date.now() + 30 * 864e5 }); u.last_login = new Date().toISOString(); return t; };

function local(fn: string, a: Record<string, unknown>): unknown {
  const d = ld();
  const s = (k: string) => a[k] as string;
  let out: unknown = null;
  switch (fn) {
    case "k_signup": {
      if (d.users.some((u) => u.login === s("p_login").toLowerCase())) { out = { error: "login_taken" }; break; }
      const o = { id: randomUUID(), name: s("p_org"), cat_token: null, tally_key: null };
      d.orgs.push(o);
      const u: LUser = { id: randomUUID(), org_id: o.id, name: s("p_name"), login: s("p_login").toLowerCase(), pass: hash(s("p_pass")), role: "owner", perms: {}, is_owner: true, active: true, created_at: new Date().toISOString(), last_login: null, fails: 0 };
      d.users.push(u);
      out = { token: sess(d, u), user: uj(d, u) };
      break;
    }
    case "k_login": {
      const u = d.users.find((x) => x.login === s("p_login").toLowerCase());
      if (!u) { out = { error: "bad_login" }; break; }
      if (!u.active) { out = { error: "inactive" }; break; }
      if (!ok(s("p_pass"), u.pass)) { u.fails++; out = { error: u.fails >= 5 ? "locked" : "bad_login" }; break; }
      u.fails = 0;
      out = { token: sess(d, u), user: uj(d, u) };
      break;
    }
    case "k_session_for": {
      const u = d.users.find((x) => x.login === s("p_login").toLowerCase());
      if (!u) { out = null; break; }
      if (!u.active) { out = { error: "inactive" }; break; }
      out = { token: sess(d, u), user: uj(d, u) };
      break;
    }
    case "k_config_get": out = (d as unknown as { config?: Record<string, string> }).config ?? {}; break;
    case "k_admin_config_set": { ((d as unknown as { config?: Record<string, string> }).config ??= {})[s("p_key")] = s("p_value"); out = { ok: true }; break; }
    case "k_magic_put": { const m = ((d as unknown as { magic?: Record<string, { h: string; exp: number; tries: number }> }).magic ??= {}); m[s("p_email")] = { h: s("p_code_hash"), exp: Date.now() + 20 * 6e4, tries: 0 }; break; }
    case "k_magic_check": {
      const m = ((d as unknown as { magic?: Record<string, { h: string; exp: number; tries: number }> }).magic ??= {});
      const x = m[s("p_email")];
      if (!x || x.exp < Date.now() || x.tries >= 5) { out = false; break; }
      if (x.h !== s("p_code_hash")) { x.tries++; out = false; break; }
      delete m[s("p_email")]; out = true; break;
    }
    case "k_me": {
      const x = d.sessions.find((t) => t.token === s("p_token") && t.exp > Date.now());
      const u = x && d.users.find((y) => y.id === x.user_id && y.active);
      out = u ? uj(d, u) : null;
      break;
    }
    case "k_logout": d.sessions = d.sessions.filter((t) => t.token !== s("p_token")); break;
    case "k_users_list": out = d.users.filter((u) => u.org_id === s("p_org")).sort((x, y) => Number(y.is_owner) - Number(x.is_owner)).map((u) => uj(d, u)); break;
    case "k_user_save": {
      const login = s("p_login").toLowerCase();
      if (d.users.some((u) => u.login === login && u.id !== a.p_id)) { out = { error: "login_taken" }; break; }
      let u = d.users.find((x) => x.id === a.p_id && x.org_id === s("p_org"));
      if (!a.p_id) {
        if (!a.p_pass || s("p_pass").length < 6) { out = { error: "weak_password" }; break; }
        u = { id: randomUUID(), org_id: s("p_org"), name: s("p_name"), login, pass: hash(s("p_pass")), role: s("p_role"), perms: a.p_perms, is_owner: false, active: a.p_active !== false, created_at: new Date().toISOString(), last_login: null, fails: 0 };
        d.users.push(u);
      } else if (u) {
        u.name = s("p_name"); u.login = login;
        if (!u.is_owner) { u.role = s("p_role"); u.perms = a.p_perms; u.active = a.p_active !== false; }
        if (a.p_pass && s("p_pass").length >= 6) u.pass = hash(s("p_pass"));
        if (a.p_pass || !u.active) d.sessions = d.sessions.filter((t) => t.user_id !== u!.id || u!.id === a.p_by);
      } else { out = { error: "not_found" }; break; }
      out = { user: uj(d, u!) };
      break;
    }
    case "k_user_delete": { const n = d.users.length; d.users = d.users.filter((u) => !(u.id === a.p_id && u.org_id === a.p_org && !u.is_owner)); out = { ok: d.users.length < n }; break; }
    case "k_data_get": {
      const secs = a.p_sections as string[];
      out = Object.fromEntries(d.data.filter((x) => x.org_id === a.p_org && secs.includes(x.section)).map((x) => [x.section, { data: x.data, version: x.version, at: x.at }]));
      break;
    }
    case "k_data_put_many": {
      const items = a.p_items as { section: string; data: unknown; base: number | null }[];
      const cur = (sec: string) => d.data.find((x) => x.org_id === a.p_org && x.section === sec);
      const bad = items.filter((i) => { const c = cur(i.section); return c && i.base != null && i.base !== c.version; });
      if (bad.length) { out = { ok: false, conflict: bad.map((b) => b.section) }; break; }
      const versions: Record<string, number> = {};
      for (const i of items) {
        const c = cur(i.section);
        if (c) { c.data = i.data; c.version++; c.at = new Date().toISOString(); versions[i.section] = c.version; }
        else { d.data.push({ org_id: s("p_org"), section: i.section, data: i.data, version: 1, at: new Date().toISOString() }); versions[i.section] = 1; }
      }
      out = { ok: true, versions };
      break;
    }
    case "k_backup_has_today": { const b = ((d as unknown as { backups?: LBackup[] }).backups ??= []); const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); out = b.some((x) => x.org_id === a.p_org && x.kind === "daily" && x.day === day); break; }
    case "k_backup_save": {
      const b = ((d as unknown as { backups?: LBackup[] }).backups ??= []);
      const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      if (a.p_kind === "daily" && b.some((x) => x.org_id === a.p_org && x.kind === "daily" && x.day === day)) { out = null; break; }
      const id = randomUUID(); b.push({ id, org_id: s("p_org"), kind: s("p_kind"), day, data: a.p_data, bytes: JSON.stringify(a.p_data).length, by: (a.p_by as string) ?? null, at: new Date().toISOString() }); out = id; break;
    }
    case "k_backup_list": { const b = (d as unknown as { backups?: LBackup[] }).backups ?? []; out = b.filter((x) => x.org_id === a.p_org).reverse().map(({ data: _d, org_id: _o, ...x }) => x); break; }
    case "k_backup_get": { const b = (d as unknown as { backups?: LBackup[] }).backups ?? []; out = b.find((x) => x.id === a.p_id && x.org_id === a.p_org)?.data ?? null; break; }
    case "k_backup_orgs": { const b = (d as unknown as { backups?: LBackup[] }).backups ?? []; out = d.orgs.map((o) => ({ id: o.id, name: o.name, points: b.filter((x) => x.org_id === o.id).length })); break; }
    case "k_file_put": { const id = randomUUID(); d.files.push({ id, org_id: s("p_org"), mime: s("p_mime"), data: s("p_data") }); out = id; break; }
    case "k_file_get": { const f = d.files.find((x) => x.id === a.p_id && x.org_id === a.p_org); out = f ? { mime: f.mime, data: f.data } : null; break; }
    case "k_org_keys": {
      const o = d.orgs.find((x) => x.id === a.p_org)!;
      if (a.p_rotate === "cat") o.cat_token = null;
      if (a.p_rotate === "tally") o.tally_key = null;
      o.cat_token ??= randomBytes(9).toString("hex");
      o.tally_key ??= randomBytes(24).toString("hex");
      out = { catToken: o.cat_token, tallyKey: o.tally_key, name: o.name };
      break;
    }
    case "k_org_by": {
      const k = s("p_key");
      const o = d.orgs.find((x) => (a.p_kind === "cat" ? x.cat_token : x.tally_key) === k);
      out = o && k && k.length >= 12 ? { id: o.id, name: o.name } : null;
      break;
    }
    case "k_weigh_put": {
      const k = s("p_key");
      const o = d.orgs.find((x) => x.tally_key === k);
      if (!o || !k || k.length < 12) { out = null; break; }
      const w = ((d as unknown as { weigh?: Record<string, unknown> }).weigh ??= {});
      w[o.id] = { weight: Number(a.p_weight), stable: !!a.p_stable, device: s("p_device"), at: new Date().toISOString() };
      out = { name: o.name };
      break;
    }
    case "k_weigh_get": {
      const r = ((d as unknown as { weigh?: Record<string, { at: string }> }).weigh ?? {})[s("p_org")];
      out = r ? { ...r, age: (Date.now() - new Date(r.at).getTime()) / 1000 } : null;
      break;
    }
    case "k_request_add": {
      const r = { id: randomUUID(), kind: s("p_kind"), name: s("p_name"), company: s("p_company"), phone: s("p_phone"), email: s("p_email"), message: s("p_message"), details: a.p_details, created_at: new Date().toISOString(), emailed: false };
      ((d as unknown as { requests?: unknown[] }).requests ??= []).push(r);
      out = { ok: true, id: r.id };
      break;
    }
    case "k_admin_requests": {
      out = [...((d as unknown as { requests?: unknown[] }).requests ?? [])].reverse();
      break;
    }
    case "k_request_mark": {
      const r = ((d as unknown as { requests?: { id: string; emailed: boolean }[] }).requests ?? []).find((x) => x.id === a.p_id);
      if (r) r.emailed = true;
      out = null;
      break;
    }
    default: {
      const lic = licLocal(d as unknown as LicDB, fn, a);
      if (lic === undefined) throw new Error(`local db: unknown ${fn}`);
      out = lic;
    }
  }
  ls(d);
  return out;
}

export const sha = (s: string) => createHash("sha1").update(s).digest("hex");

// ─── Licensing stand-ins (same shapes as the k_install_*, k_code_*, k_admin_* database functions) ───
type LInst = Record<string, unknown> & { id: string; kind: string; org_id: string | null; serial: string | null; ref_code: string; referred_by: string | null; license_until: string | null; code_id: string | null; first_seen: string; email: string; phone: string; company: string; status: string };
type LicDB = { orgs: { id: string; name: string }[]; installs?: LInst[]; codes?: Record<string, unknown>[]; referrals?: Record<string, unknown>[]; ledger?: Record<string, unknown>[] };
function licLocal(d: LicDB, fn: string, a: Record<string, unknown>): unknown {
  const I = (d.installs ??= []), C = (d.codes ??= []), F = (d.referrals ??= []), LEDGER = (d.ledger ??= []);
  const now = () => new Date().toISOString();
  const json = (i: LInst) => ({ usage: null, ...i, code: C.find((c) => c.id === i.code_id)?.code ?? null, referrer: (() => { const r = I.find((x) => x.id === i.referred_by); return r ? { id: r.id, company: r.company, ref_code: r.ref_code } : null; })(), org_name: d.orgs.find((o) => o.id === i.org_id)?.name ?? null, referrals: F.filter((f) => f.referrer === i.id).length });
  const ref = () => "SOS-" + Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
  const link = (i: LInst, code: unknown) => { const r = I.find((x) => x.ref_code === String(code ?? "").trim().toUpperCase() && x.id !== i.id); if (r && !i.referred_by && !F.some((f) => f.referrer === r.id)) { i.referred_by = r.id; F.push({ id: randomUUID(), referrer: r.id, referee: i.id, code: r.ref_code, created_at: now(), status: "joined", reward: "", amount: 0, paid_at: null, note: "" }); } };
  switch (fn) {
    case "k_install_touch": {
      let i = a.p_org ? I.find((x) => x.org_id === a.p_org) : a.p_serial ? I.find((x) => x.kind === a.p_kind && x.serial === a.p_serial) : undefined;
      if (!a.p_org && !a.p_serial) return { error: "no_key" };
      if (!i) {
        i = { id: randomUUID(), kind: String(a.p_kind), org_id: (a.p_org as string) ?? null, serial: (a.p_serial as string) || null, company: String(a.p_company ?? ""), email: String(a.p_email ?? "").toLowerCase(), phone: String(a.p_phone ?? ""), city: "", version: String(a.p_version ?? ""), machine: String(a.p_machine ?? ""), ref_code: ref(), referred_by: null, trial_start: now(), trial_ends: new Date(Date.now() + 14 * 864e5).toISOString(), license_until: null, code_id: null, status: "active", notes: "", first_seen: now(), last_seen: now() };
        I.push(i); link(i, a.p_ref);
      } else {
        i.last_seen = now();
        if (a.p_company) i.company = String(a.p_company);
        if (!i.email && a.p_email) i.email = String(a.p_email).toLowerCase();
        if (!i.phone && a.p_phone) i.phone = String(a.p_phone);
        if (!i.license_until) link(i, a.p_ref);
      }
      return json(i);
    }
    case "k_code_redeem": {
      const i = I.find((x) => x.id === a.p_install);
      if (!i) return { error: "no_install" };
      const c = C.find((x) => x.code === String(a.p_code).toUpperCase());
      if (!c) return { error: "bad_code" };
      if (c.status === "revoked") return { error: "revoked_code" };
      if (c.status === "used") return { error: c.used_by === i.id ? "already_yours" : "used" };
      Object.assign(c, { status: "used", used_by: i.id, used_at: now() });
      const from = Math.max(Date.now(), i.license_until ? Date.parse(i.license_until) : 0);
      i.license_until = new Date(from + Number(c.days) * 864e5).toISOString(); i.code_id = String(c.id);
      const f = F.find((x) => x.referee === i.id && x.status === "joined");
      if (f) Object.assign(f, { status: "bought", bought_at: now(), reward: "cashback" }); // referrer always earns cashback, paid after their 60 days
      return json(i);
    }
    case "k_admin_installs": return [...I].reverse().map(json);
    case "k_install_usage_save": { const i = I.find((x) => x.id === a.p_id); if (i) Object.assign(i, { usage: a.p_usage, usage_at: now() }); return { ok: !!i }; }
    case "k_admin_install_save": { const i = I.find((x) => x.id === a.p_id); if (!i) return null; Object.assign(i, { trial_ends: a.p_trial_ends ?? i.trial_ends, license_until: a.p_license_until ?? null, status: a.p_status ?? i.status, notes: a.p_notes ?? "", company: a.p_company ?? i.company, email: a.p_email ?? i.email, phone: a.p_phone ?? i.phone }); return json(i); }
    case "k_admin_codes": return [...C].reverse().map((c) => ({ ...c, used_company: I.find((i) => i.id === c.used_by)?.company ?? null }));
    case "k_admin_codes_add": { for (const code of a.p_codes as string[]) C.push({ id: randomUUID(), code, days: a.p_days, batch: a.p_batch, note: a.p_note, created_by: a.p_by, created_at: now(), used_by: null, used_at: null, status: "new" }); return { ok: true }; }
    case "k_admin_code_revoke": { const c = C.find((x) => x.id === a.p_id && x.status === "new"); if (c) c.status = "revoked"; return { ok: !!c }; }
    case "k_admin_referrals": return F.map((f) => { const r = I.find((i) => i.id === f.referrer), e = I.find((i) => i.id === f.referee); return { ...f, referrer_company: r?.company, referrer_email: r?.email, referrer_phone: r?.phone, referrer_since: r?.first_seen, referee_company: e?.company, referee_email: e?.email, referee_phone: e?.phone }; });
    case "k_admin_referral_save": { const f = F.find((x) => x.id === a.p_id); if (f) Object.assign(f, { reward: a.p_reward || f.reward, amount: a.p_amount ?? f.amount, paid_at: a.p_paid ? f.paid_at ?? now() : null, note: a.p_note ?? "" }); return { ok: !!f }; }
    case "k_admin_config_set": return { ok: true };
    case "k_admin_ledger": return [...LEDGER].sort((x, y) => String(x.date).localeCompare(String(y.date)));
    case "k_admin_ledger_save": {
      const row = { install_id: a.p_install, kind: a.p_kind, date: a.p_date ?? now().slice(0, 10), pack: a.p_pack, period_from: a.p_from, period_to: a.p_to, mrp: a.p_mrp, discount_pct: a.p_discount, amount: a.p_amount, mode: a.p_mode, ref: a.p_ref, note: a.p_note };
      const old = LEDGER.find((x) => x.id === a.p_id);
      if (old) { Object.assign(old, row); return old; }
      const d = String(row.date), y = Number(d.slice(0, 4)), fy = Number(d.slice(5, 7)) >= 4 ? y : y - 1, pre = `SOS/${fy}-${String((fy + 1) % 100).padStart(2, "0")}/`;
      const no = a.p_kind === "bill" ? pre + String(LEDGER.filter((x) => String(x.invoice_no ?? "").startsWith(pre)).length + 1).padStart(4, "0") : null;
      const r = { id: randomUUID(), ...row, created_by: a.p_by, created_at: now(), invoice_no: no };
      LEDGER.push(r);
      return r;
    }
    case "k_admin_install_delete": {
      const at = I.findIndex((x) => x.id === a.p_id);
      if (at < 0) return { ok: false };
      if (LEDGER.some((x) => x.install_id === a.p_id)) return { error: "has_ledger" };
      for (const c of C) if (c.used_by === a.p_id) c.used_by = null;
      for (const x of I) if (x.referred_by === a.p_id) x.referred_by = null;
      for (let k = F.length - 1; k >= 0; k--) if (F[k].referrer === a.p_id || F[k].referee === a.p_id) F.splice(k, 1);
      I.splice(at, 1);
      return { ok: true };
    }
    case "k_admin_ledger_delete": { const i = LEDGER.findIndex((x) => x.id === a.p_id); if (i >= 0) LEDGER.splice(i, 1); return { ok: i >= 0 }; }
  }
  return undefined;
}
