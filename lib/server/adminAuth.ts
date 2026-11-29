// The /admin page is behind its own username and password (not a customer account).
// The password is kept only as a salted scrypt hash in k_config.admin_password; a correct login sets a
// signed, httpOnly cookie for 12 hours.
import { scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { config } from "./config";
import { sign, verify } from "./sign";

export const ADMIN_COOKIE = "k360adm";
const HOURS = 12;

export async function adminUser(): Promise<string | null> {
  const jar = await cookies();
  return verify<{ u: string }>("admin", jar.get(ADMIN_COOKIE)?.value)?.u ?? null;
}

export async function adminLogin(user: string, pass: string): Promise<boolean> {
  const c = await config();
  const [salt, hash] = c.adminPassHash.split(":");
  if (!salt || !hash || typeof user !== "string" || typeof pass !== "string" || pass.length > 200) return false;
  const want = Buffer.from(hash, "hex");
  const got = scryptSync(pass, Buffer.from(salt, "hex"), want.length);
  const okPass = got.length === want.length && timingSafeEqual(got, want);
  const okUser = user.trim().toLowerCase() === c.adminUser;
  if (!okPass || !okUser) return false;
  (await cookies()).set(ADMIN_COOKIE, sign("admin", { u: c.adminUser }, HOURS * 3600), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: HOURS * 3600,
  });
  return true;
}

export async function adminLogout() {
  (await cookies()).delete(ADMIN_COOKIE);
}
