// Pen drive ↔ web account sync (lib/stone/drivesync.ts is the drive's side).
// The pen drive runs on its own computer, so it calls here across origins with a session token in
// "Authorization: Bearer", never a cookie. Only the account owner can link a drive: they see every section.
//
//   POST code   {email}              → emails the usual 6-digit sign-in code
//   POST link   {email, code}        → {token, me}: a session for the owner
//   GET  data                        → every section {data, version, at}, and the licence
//   PUT  data   {items, point?}      → saves sections against their versions; point = restore point first
//   POST file   {data}               → stores one photo or document, {id}
//   GET  file?id=                    → {data}: the photo as a data URL
//   POST point  {sections}           → keeps the drive's copy as a restore point on the web account
//   POST unlink                      → ends the session
import { createHash, randomInt } from "node:crypto";
import { rpc } from "@/lib/server/db";
import { originOf, validEmail } from "@/lib/server/auth";
import { sendMagicLink } from "@/lib/server/mail";
import { sign } from "@/lib/server/sign";
import { accountLicense, allowAttempt, clearAttempts, clientIp } from "@/lib/server/license";
import { savePoint, snapshot, type Snapshot } from "@/lib/server/backup";
import { ALL_SECTIONS, type Me, type Section } from "@/lib/stone/perm";
import { comboOn } from "@/lib/license";
import { DATA_URL, FILE_REF, mapFiles } from "@/lib/stone/syncfiles";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Cache-Control": "no-store" };
const out = (data: unknown, status = 200) => Response.json(data, { status, headers: HEAD });
const NO_COMBO = "Sync between the pen drive and the web account is part of the Combo version. Ask Sankhya OS to switch it on for your account.";
const codeHash = (email: string, code: string) => createHash("sha256").update(`${email}:${code}:${process.env.K360_SECRET ?? ""}`).digest("hex");
type Stored = Record<string, { data: unknown; version: number; at?: string }>;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: HEAD });
}

/** The owner behind the drive's token, or a response to send back. */
async function owner(req: Request): Promise<{ me: Me; token: string } | Response> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (token.length < 20) return out({ error: "Link this pen drive to your web account again.", relink: true }, 401);
  const me = await rpc<Me | null>("k_me", { p_token: token }).catch(() => null);
  if (!me) return out({ error: "The web sign-in for this pen drive has ended. Link it again.", relink: true }, 401);
  if (!me.isOwner) return out({ error: "Only the account owner can sync a pen drive.", relink: true }, 403);
  const L = await accountLicense(me).catch(() => null);
  if (!L) return out({ error: "The server could not reach the database. Try again in a minute." }, 500);
  if (!comboOn(L.info.combo)) return out({ error: NO_COMBO, combo: false }, 403);
  return { me, token };
}

/**
 * Keeps a copy of the company's records before a sync replaces them: as a restore point, or, where restore points
 * are not set up on this database, as a JSON file of the company (opened at /api/stone/file/<id>). Throws only if both fail.
 */
async function keepCopy(org: string, label: string, snap?: Snapshot): Promise<string> {
  const data = snap ?? (await snapshot(org));
  try {
    await savePoint(org, "manual", label, data);
    return "point";
  } catch (e) {
    console.error("drive-sync restore point, keeping a file instead", e instanceof Error ? e.message : e);
    const id = await rpc<string>("k_file_put", { p_org: org, p_mime: "application/json", p_data: Buffer.from(JSON.stringify(data)).toString("base64") });
    return `file:${id}`;
  }
}

/** Stores a data URL as a file of the company; anything else is left as it is. */
async function toFile(org: string, v: string) {
  const m = DATA_URL.exec(v);
  if (!m) return v;
  if (m[2].length > 4_500_000) throw new Error("too large");
  return `file:${await rpc<string>("k_file_put", { p_org: org, p_mime: m[1], p_data: m[2] })}`;
}

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const u = await owner(req);
  if (u instanceof Response) return u;
  try {
    if (action === "data") {
      const L = await accountLicense(u.me);
      const lic = { info: L.info, now: L.now };
      if (L.locked) return out({ error: "The web account's free trial or subscription has ended.", locked: true, lic }, 402);
      const got = await rpc<Stored>("k_data_get", { p_org: u.me.orgId, p_sections: ALL_SECTIONS });
      const sections: Record<string, { data: unknown; version: number; at: string | null }> = {};
      for (const s of ALL_SECTIONS) sections[s] = { data: got[s]?.data ?? null, version: got[s]?.version ?? 0, at: got[s]?.at ?? null };
      return out({ me: u.me, sections, lic });
    }
    if (action === "file") {
      const id = FILE_REF.exec(`file:${new URL(req.url).searchParams.get("id") ?? ""}`)?.[1];
      if (!id) return out({ error: "Not found" }, 404);
      const f = await rpc<{ mime: string; data: string } | null>("k_file_get", { p_org: u.me.orgId, p_id: id });
      return f ? out({ data: `data:${f.mime};base64,${f.data}` }) : out({ error: "Not found" }, 404);
    }
  } catch (e) {
    console.error("drive-sync GET", action, e);
    return out({ error: "The server could not reach the database. Try again in a minute." }, 500);
  }
  return out({ error: "Not found" }, 404);
}

export async function PUT(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action !== "data") return out({ error: "Not found" }, 404);
  const u = await owner(req);
  if (u instanceof Response) return u;
  const body = (await req.json().catch(() => null)) as { items?: { section: Section; data: unknown; base: number | null }[]; point?: boolean } | null;
  const items = (body?.items ?? []).filter((i) => ALL_SECTIONS.includes(i.section));
  if (!items.length) return out({ ok: true, versions: {} });
  try {
    const L = await accountLicense(u.me);
    if (L.locked) return out({ error: "The web account's free trial or subscription has ended. Nothing was synced.", locked: true, lic: { info: L.info, now: L.now } }, 402);
    for (const it of items) it.data = await mapFiles(it.section, it.data, (v) => toFile(u.me.orgId, v));
    if (body?.point) {
      const kept = await keepCopy(u.me.orgId, "Before pen drive sync").catch(() => null);
      if (!kept) return out({ error: "Could not keep the web account's copy first, so nothing was changed. Try again in a minute." }, 500);
    }
    const r = await rpc<{ ok: boolean; versions?: Record<string, number>; conflict?: string[] }>("k_data_put_many", { p_org: u.me.orgId, p_user: u.me.id, p_items: items });
    if (!r.ok) return out({ ok: false, conflict: r.conflict }, 409);
    return out({ ok: true, versions: r.versions });
  } catch (e) {
    if (e instanceof Error && e.message === "too large") return out({ error: "A photo or file is too large. Use one under 3 MB." }, 413);
    console.error("drive-sync PUT", e);
    return out({ error: "The server could not reach the database. Try again in a minute." }, 500);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (action === "code") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!validEmail(email)) return out({ error: "Enter a valid email address." }, 400);
      if (!(await allowAttempt([`dsc:${email}`, `dsc:${clientIp(req)}`], 6, 900))) return out({ error: "Too many codes asked for. Wait 15 minutes." }, 429);
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await rpc("k_magic_put", { p_email: email, p_code_hash: codeHash(email, code) });
      const link = `${originOf(req)}/api/auth/verify?t=${encodeURIComponent(sign("magic", { email }, 1200))}`;
      const r = await sendMagicLink(email, link, code);
      return r.ok ? out({ ok: true }) : out({ error: "Could not send the email. Check the address and try again." }, 502);
    }
    if (action === "link") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const code = String(body.code ?? "").replace(/\D/g, "");
      if (!validEmail(email) || code.length !== 6) return out({ error: "Enter the 6-digit code from the email." }, 400);
      if (!(await allowAttempt([`dsl:${email}`, `dsl:${clientIp(req)}`], 8, 900))) return out({ error: "Too many tries. Wait 15 minutes." }, 429);
      const ok = await rpc<boolean>("k_magic_check", { p_email: email, p_code_hash: codeHash(email, code) });
      if (!ok) return out({ error: "That code is not right or has expired. Check the latest email, or ask for a new one." }, 401);
      await clearAttempts([`dsl:${email}`]);
      const r = await rpc<{ token?: string; user?: Me; error?: string } | null>("k_session_for", { p_login: email });
      if (!r?.token || !r.user) return out({ error: r?.error === "inactive" ? "This login is switched off on the web account." : "No web account uses this email. Create one at sankhyaos.co.in first, with this email." }, 404);
      if (!r.user.isOwner) {
        await rpc("k_logout", { p_token: r.token }).catch(() => null);
        return out({ error: "Only the account owner can link a pen drive. Sign in with the owner's email." }, 403);
      }
      if (!comboOn((await accountLicense(r.user)).info.combo)) {
        await rpc("k_logout", { p_token: r.token }).catch(() => null);
        return out({ error: NO_COMBO, combo: false }, 403);
      }
      return out({ token: r.token, me: r.user });
    }
    const u = await owner(req);
    if (u instanceof Response) return u;
    if (action === "file") {
      const v = String(body.data ?? "");
      if (!DATA_URL.test(v)) return out({ error: "Send a photo." }, 400);
      return out({ ref: await toFile(u.me.orgId, v) });
    }
    if (action === "point") {
      const sections = (body.sections ?? {}) as Record<string, unknown>;
      for (const s of ALL_SECTIONS) if (s in sections) sections[s] = await mapFiles(s, sections[s], (v) => toFile(u.me.orgId, v));
      const snap: Snapshot = { v: 1, at: new Date().toISOString(), sections };
      const kept = await keepCopy(u.me.orgId, "Pen drive copy, before sync", snap).catch((e) => { console.error("drive-sync point", e); return null; });
      if (!kept) return out({ error: "Could not keep the pen drive's copy on the web first, so nothing was changed. Try again in a minute." }, 500);
      return out({ ok: true, kept });
    }
    if (action === "unlink") {
      await rpc("k_logout", { p_token: u.token }).catch(() => null);
      return out({ ok: true });
    }
  } catch (e) {
    if (e instanceof Error && e.message === "too large") return out({ error: "A photo or file is too large. Use one under 3 MB." }, 413);
    console.error("drive-sync POST", action, e);
    return out({ error: "The server could not reach the database. Try again in a minute." }, 500);
  }
  return out({ error: "Not found" }, 404);
}
