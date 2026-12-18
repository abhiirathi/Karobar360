import { rpc } from "@/lib/server/db";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { clearSession, currentUser, finishEmail, json, originOf, setSession, validEmail, VERIFIED, verifiedEmail } from "@/lib/server/auth";
import { config } from "@/lib/server/config";
import { sendMagicLink } from "@/lib/server/mail";
import { sign } from "@/lib/server/sign";
import { demoOpen, demoPassOk, demoSession } from "@/lib/server/demo";
import { allowAttempt, clearAttempts, clientIp } from "@/lib/server/license";
import { accountSettings, type Setup } from "@/lib/stone/account";
import type { Me } from "@/lib/stone/perm";

export const dynamic = "force-dynamic";

const codeHash = (email: string, code: string) => createHash("sha256").update(`${email}:${code}:${process.env.K360_SECRET ?? ""}`).digest("hex");

export async function GET(_: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action !== "me") return json({ error: "Not found" }, 404);
  const u = await currentUser();
  if (u) return json({ me: u.me, demo: await demoOpen() });
  const [pending, c, demo] = await Promise.all([verifiedEmail(), config(), demoOpen()]);
  return json({ me: null, demo, pending: pending ? { email: pending.email, name: pending.name } : null, google: !!(c.googleId && c.googleSecret), email: !!(c.smtpUser && c.smtpPass) || process.env.K360_LOCAL === "1" });
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    if (action === "magic") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);
      const link = `${originOf(req)}/api/auth/verify?t=${encodeURIComponent(sign("magic", { email }, 1200))}`;
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await rpc("k_magic_put", { p_email: email, p_code_hash: codeHash(email, code) });
      const r = await sendMagicLink(email, link, code);
      if (!r.ok) return json({ error: r.reason === "not_configured" ? "Email sign-in is not switched on yet. Use Google or your mobile number." : "Could not send the email. Check the address and try again." }, r.reason === "not_configured" ? 503 : 502);
      return json({ ok: true });
    }
    if (action === "code") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const code = String(body.code ?? "").replace(/\D/g, "");
      if (!validEmail(email) || code.length !== 6) return json({ error: "Enter the 6-digit code from the email." }, 400);
      const ok = await rpc<boolean>("k_magic_check", { p_email: email, p_code_hash: codeHash(email, code) });
      if (!ok) return json({ error: "That code is not right or has expired. Check the latest email, or ask for a new one." }, 401);
      return json({ next: await finishEmail({ email, name: "", via: "email" }) });
    }
    if (action === "demo") {
      if (!(await demoOpen())) return json({ error: "The demo account is closed for now. Contact us and we will show you Sankhya OS." }, 403);
      const keys = [`demo:ip:${clientIp(req)}`];
      if (!(await allowAttempt(keys, 10))) return json({ error: "Too many tries. Wait 15 minutes, then sign in again." }, 429);
      if (!(await demoPassOk(String(body.id ?? ""), String(body.pass ?? "")))) return json({ error: "That demo ID or password is not right." }, 401);
      await clearAttempts(keys);
      const r = await demoSession();
      if ("error" in r) return json({ error: "The demo account could not be opened. Try again in a minute." }, 503);
      // Someone signed in to their own account in this browser is signed out of it first.
      const was = await currentUser();
      if (was) await rpc("k_logout", { p_token: was.token }).catch(() => {});
      await setSession(r.token);
      return json({ me: r.user });
    }
    if (action === "onboard") {
      const v = await verifiedEmail();
      if (!v) return json({ error: "Your sign-in expired. Sign in with Google or email again." }, 401);
      const company = String(body.company ?? "").trim().slice(0, 80);
      const name = String(body.name ?? v.name ?? "").trim().slice(0, 60);
      if (!company || !name) return json({ error: "Enter the company name and your name." }, 400);
      const r = await rpc<{ token?: string; user?: Me; error?: string }>("k_signup", { p_org: company, p_name: name, p_login: v.email, p_pass: randomBytes(18).toString("base64url") });
      if (r.error === "login_taken") { await finishEmail(v); return json({ ok: true }); }
      if (r.error || !r.token || !r.user) return json({ error: "Could not create the company. Try again." }, 400);
      const setup = (body.setup ?? {}) as Setup;
      await rpc("k_data_put_many", { p_org: r.user.orgId, p_user: r.user.id, p_items: [{ section: "settings", data: accountSettings(company, setup), base: null }] });
      await setSession(r.token);
      (await cookies()).delete(VERIFIED);
      return json({ me: r.user });
    }
    if (action === "logout") {
      const u = await currentUser();
      if (u) await rpc("k_logout", { p_token: u.token });
      await clearSession();
      (await cookies()).delete(VERIFIED);
      return json({ ok: true });
    }
  } catch (e) {
    console.error("auth", action, e);
    return json({ error: "The server could not reach the database. Try again in a minute." }, 500);
  }
  return json({ error: "Not found" }, 404);
}
