// Server-only settings: Google OAuth client, the mailbox that sends magic links, the licence key, admins and referral rules.
// Read from environment variables first; anything missing there comes from the database's
// k_config table (reachable only with K360_SECRET), so keys can be changed without a redeploy.
import { rpc } from "./db";

export type Cfg = {
  googleId: string;
  googleSecret: string;
  smtpUser: string; // e.g. a Gmail address
  smtpPass: string; // Gmail app password
  smtpHost: string;
  smtpFrom: string;
  licenseKey: string; // Ed25519 private key (PKCS8, base64) that signs pen drive licences
  admins: string[]; // emails that may open /admin
  adminUser: string; // /admin username
  adminPassHash: string; // /admin password, as scrypt "salt:hash" (hex); never stored in plain text
  refRefereePct: number; // discount for a customer who joins with a referral code
  refReferrerPct: number; // renewal discount for the referrer
  refCashback: number; // ₹ cashback for a referrer who has used Karobar360 long enough
  refCashbackAfter: number; // days of use before cashback instead of a discount
  githubToken: string; // read-only GitHub token (Actions: read) so /admin can download the pen drive EXE
  prices: { silver: number; gold: number; platinum: number }; // ₹ MRP for one year of each package, for the /admin ledgers
};

let cache: { at: number; cfg: Cfg } | null = null;

/** Forget the cached settings, so a change made in /admin shows straight away. */
export const freshConfig = () => { cache = null; };

export async function config(): Promise<Cfg> {
  if (cache && Date.now() - cache.at < 60_000) return cache.cfg;
  let db: Record<string, string> = {};
  if (process.env.K360_LOCAL !== "1") {
    try { db = (await rpc<Record<string, string> | null>("k_config_get", {})) ?? {}; } catch { db = {}; }
  }
  const e = process.env;
  const cfg: Cfg = {
    googleId: e.GOOGLE_CLIENT_ID || db.google_client_id || "",
    googleSecret: e.GOOGLE_CLIENT_SECRET || db.google_client_secret || "",
    smtpUser: e.SMTP_USER || db.smtp_user || "",
    smtpPass: (e.SMTP_PASS || db.smtp_pass || "").replace(/\s+/g, ""),
    smtpHost: e.SMTP_HOST || db.smtp_host || "smtp.gmail.com",
    smtpFrom: e.SMTP_FROM || db.smtp_from || "",
    licenseKey: e.K360_LICENSE_KEY || db.license_key || "",
    admins: (e.K360_ADMINS || db.admins || "iamabhirathi@gmail.com").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
    adminUser: (e.K360_ADMIN_USER || db.admin_user || "admin").trim().toLowerCase(),
    adminPassHash: e.K360_ADMIN_PASS_HASH || db.admin_password || "",
    refRefereePct: Number(db.ref_referee_pct ?? 10) || 0,
    refReferrerPct: Number(db.ref_referrer_pct ?? 10) || 0,
    refCashback: Number(db.ref_cashback ?? 5000) || 0,
    refCashbackAfter: Number(db.ref_cashback_after_days ?? 60) || 60,
    githubToken: e.K360_GITHUB_TOKEN || db.github_token || "",
    prices: { silver: Number(db.price_silver ?? 85000) || 0, gold: Number(db.price_gold ?? 150000) || 0, platinum: Number(db.price_platinum ?? 200000) || 0 },
  };
  cache = { at: Date.now(), cfg };
  return cfg;
}
