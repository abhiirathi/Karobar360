import { json } from "@/lib/server/auth";
import { adminLogin, adminLogout, adminUser } from "@/lib/server/adminAuth";
import { SELLER_KEYS, config, freshConfig, type Seller } from "@/lib/server/config";
import { rpc } from "@/lib/server/db";
import { comboOfNotes } from "@/lib/license";
import { totalUsage } from "@/lib/usage";
import { infoWithPack, makeCodes, signInfo, type InstallRow } from "@/lib/server/license";
import { exeDownloadUrl, latestExe } from "@/lib/server/exe";
import { publish, published, updateBuilds } from "@/lib/server/updates";
import { listPoints, restorePoint, savePoint } from "@/lib/server/backup";
import { adminYards, hideYard } from "@/lib/server/market";

// Publishing an update fetches the build from GitHub and stores it: allow it time.
export const maxDuration = 300;

export const dynamic = "force-dynamic";

/** Only the /admin username and password open these. */
async function admin() {
  const login = await adminUser();
  return login ? { me: { login } } : null;
}

/** Master sheet data for /admin: installs, activation codes, referrals and the referral rules. */
export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const u = await admin();
  if (!u) return json({ error: "forbidden" }, 403);
  const { action } = await params;
  if (action === "all") {
    const [installs, codes, referrals, c] = await Promise.all([rpc("k_admin_installs", {}), rpc("k_admin_codes", {}), rpc("k_admin_referrals", {}), config()]);
    return json({ installs: (installs as { id: string; usage?: unknown; notes?: string | null }[]).map((i) => ({ ...i, usage: totalUsage(i.usage), combo_until: comboOfNotes(i.notes) ?? c.combo[i.id] ?? null })), codes, referrals, rules: { refereePct: c.refRefereePct, referrerPct: c.refReferrerPct, cashback: c.refCashback, cashbackAfter: c.refCashbackAfter }, me: u.me.login });
  }
  // Website visitors, WhatsApp taps, sign-ups and trials (the Meta Pixel events, kept in our database). Needs db/2026-12-12-web-events.sql.
  if (action === "web") {
    const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
    try { return json(await rpc("k_admin_web_stats", { p_days: days })); } catch { return json({ error: "setup" }, 501); }
  }
  // Contact and service requests (website, accounts, pen drives). Needs k_admin_requests (db/2026-11-30-admin-requests.sql).
  if (action === "requests") {
    try { return json({ requests: (await rpc("k_admin_requests", {})) ?? [] }); } catch { return json({ error: "setup" }, 501); }
  }
  // Ledgers of paying customers: bills, receipts and credit notes, with the package MRPs. Needs db/2026-12-01-admin-ledgers.sql.
  if (action === "ledger") {
    const { prices, seller } = await config();
    try { return json({ entries: (await rpc("k_admin_ledger", {})) ?? [], prices, seller }); } catch { return json({ error: "setup", prices, seller }, 501); }
  }
  // Pen drive updates: what is published now, and the builds that can be published.
  if (action === "updates") {
    const [current, builds] = await Promise.all([published().catch(() => null), updateBuilds().catch(() => null)]);
    return json({ current: current ? { version: current.version, notes: current.notes, publishedAt: current.publishedAt, url: current.url, size: current.size } : null, builds, storage: true, token: !!(await config()).githubToken });
  }
  // The pen drive EXE: the latest build, and a one-time link to download it from GitHub.
  if (action === "exe") {
    try { return json({ exe: await latestExe() }); } catch { return json({ error: "Could not reach GitHub. Try again in a minute." }, 502); }
  }
  if (action === "exe-download") {
    const exe = await latestExe().catch(() => null);
    const url = exe ? await exeDownloadUrl(exe.artifactId).catch(() => null) : null;
    if (!url) return json({ error: exe ? "Downloading needs a GitHub token (K360_GITHUB_TOKEN)." : "No pen drive EXE build found." }, 404);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
  }
  // Error log (db/2026-12-13-errors.sql).
  if (action === "errors") {
    const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
    try { return json({ errors: (await rpc("k_admin_errors", { p_days: days })) ?? [] }); } catch { return json({ error: "setup" }, 501); }
  }
  // Restore points (db/2026-12-13-backups.sql): every company, or one company's points with ?org=.
  if (action === "backups") {
    const org = new URL(req.url).searchParams.get("org");
    try { return json(org ? { points: await listPoints(org) } : { orgs: await rpc("k_backup_orgs", {}) }); } catch { return json({ error: "setup" }, 501); }
  }
  // Marketplace: every company with an address there, whether its page is on, and what it shows.
  if (action === "market") {
    try { return json({ yards: await adminYards() }); } catch { return json({ error: "busy" }, 503); }
  }
  return json({ error: "unknown" }, 404);
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action === "login") {
    const b = (await req.json().catch(() => ({}))) as { user?: string; password?: string };
    if (await adminLogin(String(b.user ?? ""), String(b.password ?? ""))) return json({ ok: true });
    await new Promise((r) => setTimeout(r, 1200)); // slows down password guessing
    return json({ error: "Wrong username or password" }, 401);
  }
  if (action === "logout") { await adminLogout(); return json({ ok: true }); }
  const u = await admin();
  if (!u) return json({ error: "forbidden" }, 403);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (k: string) => (b[k] == null ? null : String(b[k]));
  if (action === "error-resolve") {
    try { return json(await rpc("k_admin_error_resolve", { p_fp: s("fp") })); } catch { return json({ error: "setup" }, 501); }
  }
  // Takes a company's page off the marketplace, or puts it back.
  if (action === "market-hide") {
    const org = s("org");
    if (!org) return json({ error: "org needed" }, 400);
    await hideYard(org, b.hide === true);
    return json({ ok: true });
  }
  if (action === "backup-save" || action === "backup-restore") {
    const org = s("org");
    if (!org) return json({ error: "org needed" }, 400);
    try {
      if (action === "backup-save") return json({ ok: true, id: await savePoint(org, "manual", `admin ${u.me.login}`) });
      const id = s("id");
      if (!id) return json({ error: "id needed" }, 400);
      return json({ ok: true, ...(await restorePoint(org, id, `admin ${u.me.login}`, null)) });
    } catch (e) { return json({ error: e instanceof Error ? e.message : "Could not do that." }, 500); }
  }
  switch (action) {
    case "install": {
      const row = await rpc<InstallRow>("k_admin_install_save", { p_id: s("id"), p_trial_ends: s("trial_ends"), p_license_until: s("license_until") || null, p_status: s("status"), p_notes: s("notes") ?? "", p_company: s("company"), p_email: s("email"), p_phone: s("phone") });
      return json({ install: row });
    }
    // Deletes a test install. Needs k_admin_install_delete (db/2026-12-03-admin-install-delete.sql).
    // Combo version for a web account: until a day, or "" to switch it off. Kept in k_config as "combo:<install id>".
    case "combo": {
      const until = s("until") ?? "";
      if (!s("id") || (until && !/^\d{4}-\d{2}-\d{2}$/.test(until))) return json({ error: "Pick the Combo end date." }, 400);
      await rpc("k_admin_config_set", { p_key: `combo:${s("id")}`, p_value: until });
      freshConfig();
      return json({ ok: true });
    }
    case "install-delete": {
      let r: { ok?: boolean; error?: string };
      try { r = await rpc("k_admin_install_delete", { p_id: s("id") }); } catch { return json({ error: "Run db/2026-12-03-admin-install-delete.sql in Supabase first." }, 501); }
      if (r?.error === "has_ledger") return json({ error: "This install has invoices or receipts in Ledgers. Delete those first." }, 409);
      return json({ ok: !!r?.ok });
    }
    case "codes": {
      const n = Math.max(1, Math.min(500, Number(b.count) || 1));
      const pack = b.pack === "silver" || b.pack === "gold" || b.pack === "platinum" ? b.pack : null;
      const codes = makeCodes(n, pack);
      await rpc("k_admin_codes_add", { p_codes: codes, p_days: Number(b.days) || 365, p_batch: s("batch") ?? "", p_note: s("note") ?? "", p_by: u.me.login });
      return json({ codes });
    }
    case "publish-update": {
      try {
        const p = await publish(Number(b.runId), String(b.notes ?? ""));
        return json({ ok: true, version: p.version });
      } catch (e) { return json({ error: (e as Error).message }, 400); }
    }
    case "ledger-save": {
      const kind = b.kind === "bill" || b.kind === "receipt" || b.kind === "credit" ? b.kind : null;
      const amount = Number(b.amount);
      if (!kind || !s("install")) return json({ error: "Pick the customer and the kind of entry." }, 400);
      if (!Number.isFinite(amount) || amount <= 0) return json({ error: "Enter the amount." }, 400);
      const disc = Number(b.discount) || 0;
      if (disc < 0 || disc > 100) return json({ error: "Discount must be between 0 and 100%." }, 400);
      const pack = b.pack === "silver" || b.pack === "gold" || b.pack === "platinum" ? b.pack : null;
      const day = (k: string) => (s(k) && /^\d{4}-\d{2}-\d{2}$/.test(s(k)!) ? s(k) : null);
      const row = await rpc("k_admin_ledger_save", { p_id: s("id") || null, p_install: s("install"), p_kind: kind, p_date: day("date"), p_pack: kind === "bill" ? pack : null, p_from: kind === "bill" ? day("from") : null, p_to: kind === "bill" ? day("to") : null, p_mrp: kind === "bill" ? Number(b.mrp) || 0 : 0, p_discount: kind === "bill" ? disc : 0, p_amount: Math.round(amount * 100) / 100, p_mode: s("mode") ?? "", p_ref: s("ref") ?? "", p_note: s("note") ?? "", p_by: u.me.login });
      return json({ entry: row });
    }
    case "ledger-delete":
      return json(await rpc("k_admin_ledger_delete", { p_id: s("id") }));
    case "seller": {
      const limit: Record<keyof Seller, number> = { name: 120, address: 400, phone: 60, email: 120, pan: 10, bank: 400, note: 400 };
      if (!String(b.name ?? "").trim()) return json({ error: "Enter the name the invoices are from." }, 400);
      for (const k of Object.keys(SELLER_KEYS) as (keyof Seller)[]) await rpc("k_admin_config_set", { p_key: SELLER_KEYS[k], p_value: String(b[k] ?? "").trim().slice(0, limit[k]) });
      freshConfig();
      return json({ ok: true });
    }
    case "prices": {
      const vals: [string, number][] = [["price_silver", Number(b.silver)], ["price_gold", Number(b.gold)], ["price_platinum", Number(b.platinum)]];
      for (const [, v] of vals) if (!Number.isFinite(v) || v < 0 || v > 1e8) return json({ error: "Each MRP must be ₹0 or more." }, 400);
      for (const [k, v] of vals) await rpc("k_admin_config_set", { p_key: k, p_value: String(Math.round(v)) });
      freshConfig();
      return json({ ok: true });
    }
    case "revoke-code":
      return json(await rpc("k_admin_code_revoke", { p_id: s("id") }));
    case "referral":
      return json(await rpc("k_admin_referral_save", { p_id: s("id"), p_reward: s("reward") ?? "", p_amount: b.amount == null ? null : Number(b.amount), p_paid: !!b.paid, p_note: s("note") ?? "" }));
    case "rules": {
      // Out-of-range values are refused with a reason instead of being dropped silently.
      const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
      const checks: [string, number | null, number, number, string][] = [
        ["ref_referee_pct", num(b.refereePct), 0, 100, "New customer's discount must be between 0 and 100%."],
        ["ref_referrer_pct", num(b.referrerPct), 0, 100, "Referrer's renewal discount must be between 0 and 100%."],
        ["ref_cashback", num(b.cashback), 0, 1_000_000, "Cashback must be ₹0 or more."],
        ["ref_cashback_after_days", num(b.cashbackAfter), 1, 3650, "Cashback after must be at least 1 day."],
      ];
      for (const [, v, lo, hi, msg] of checks) if (v != null && (!Number.isFinite(v) || v < lo || v > hi)) return json({ error: msg }, 400);
      for (const [k, v] of checks) if (v != null) await rpc("k_admin_config_set", { p_key: k, p_value: String(Math.round(v * 100) / 100) });
      freshConfig();
      return json({ ok: true });
    }
    case "token": {
      // Offline licence file for a pen drive that cannot go online: paste it on the drive's licence screen.
      const rows = await rpc<InstallRow[]>("k_admin_installs", {});
      const row = rows.find((r) => r.id === s("id"));
      if (!row?.serial) return json({ error: "Only pen drive installs take a licence file." }, 400);
      return json({ token: await signInfo(await infoWithPack(row)) });
    }
  }
  return json({ error: "unknown" }, 404);
}
