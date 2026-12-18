// Sign-in for the shared demo account (lib/demo.ts) with an ID and password that can be given to customers.
// Only a salted scrypt hash is kept here. To change the password, set K360_DEMO_PASS_HASH on Vercel ("salt:hash", hex)
// or demo_password in k_config; set either to "off" to close the demo.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { rpc } from "./db";
import { config } from "./config";
import { ALL_SECTIONS, type Me } from "@/lib/stone/perm";
import { seed } from "@/lib/stone/seed";
import { DEMO_ID, DEMO_LOGIN } from "@/lib/demo";
import { addDemoPhotos } from "@/lib/stone/demophotos";

const DEFAULT_HASH = "8e48d48bd2d7f10f9d564cc0c4e0bb17:1fa7ef0ec87bcc0a3ce783ba0381eca8d51c6c866c958e7abaa696956b32f0f6";
const hashOf = async () => (await config()).demoPassHash || DEFAULT_HASH;

export const demoOpen = async () => (await hashOf()) !== "off";

export async function demoPassOk(id: string, pass: string) {
  const [salt, hash] = (await hashOf()).split(":");
  const who = id.trim().toLowerCase();
  if (!salt || !hash || pass.length > 100 || (who !== DEMO_ID && who !== DEMO_LOGIN)) return false;
  const want = Buffer.from(hash, "hex");
  const got = scryptSync(pass.trim().toLowerCase(), Buffer.from(salt, "hex"), want.length);
  return timingSafeEqual(got, want);
}

type Signed = { token?: string; user?: Me; error?: string } | null;

/**
 * A session for the demo account. The first sign-in ever creates the account and fills it with the sample company;
 * after that the records are left as people leave them.
 */
export async function demoSession(): Promise<{ token: string; user: Me } | { error: string }> {
  const open = () => rpc<Signed>("k_session_for", { p_login: DEMO_LOGIN });
  let r = await open();
  if (!r) {
    r = await rpc<Signed>("k_signup", { p_org: "Sankhya OS demo", p_name: "Demo user", p_login: DEMO_LOGIN, p_pass: randomBytes(18).toString("base64url") });
    if (r?.error === "login_taken") r = await open(); // two first sign-ins at the same moment
  }
  if (!r?.token || !r.user) return { error: r?.error ?? "failed" };
  // Checked every time, so a first sign-in that stopped halfway is finished by the next one.
  const got = await rpc<Record<string, unknown>>("k_data_get", { p_org: r.user.orgId, p_sections: ["settings"] });
  if (!got?.settings) {
    const s = seed() as unknown as Record<string, unknown>;
    const items = ALL_SECTIONS.filter((k) => s[k] !== undefined).map((k) => ({ section: k, data: s[k], base: null }));
    await rpc("k_data_put_many", { p_org: r.user.orgId, p_user: r.user.id, p_items: items });
  }
  else await topUpPhotos(r.user.orgId, r.user.id);
  return { token: r.token, user: r.user };
}

type Sec = { data: unknown; version?: number } | undefined;

/** A demo account filled before the sample photos existed gets them once: only while no block or lot has a photo. */
async function topUpPhotos(org: string, user: string) {
  try {
    const got = await rpc<Record<string, Sec>>("k_data_get", { p_org: org, p_sections: ["blocks", "lots"] });
    const blocks = got?.blocks?.data as { no: string; photos?: string[] }[] | undefined, lots = got?.lots?.data as { lotNo: string; photos?: string[] }[] | undefined;
    if (!Array.isArray(blocks) || !Array.isArray(lots)) return;
    if ([...blocks, ...lots].some((x) => x.photos?.length)) return;
    const db = { blocks, lots } as unknown as Parameters<typeof addDemoPhotos>[0];
    if (!addDemoPhotos(db)) return;
    await rpc("k_data_put_many", { p_org: org, p_user: user, p_items: [
      { section: "blocks", data: blocks, base: got?.blocks?.version ?? null },
      { section: "lots", data: lots, base: got?.lots?.version ?? null },
    ] });
  } catch { /* the photos are a nicety; sign-in goes on */ }
}
