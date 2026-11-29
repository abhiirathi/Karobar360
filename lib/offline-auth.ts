// Pen drive edition: sign-in with a password. Two passwords open the drive:
// - the owner's own, chosen at setup and changeable in Settings;
// - an admin password the app makes at setup, never shown on the drive, and sent to Karobar360's /admin master
//   sheet the first time the drive is online. The admin uses it to let the owner in when the owner forgets theirs.
// Only salted PBKDF2 hashes are kept in the drive's storage. The admin password itself waits in storage only
// until the server has received it.
//
// What this protects: someone who picks up the pen drive and opens Karobar360. It does not encrypt the records:
// a programmer with the drive could still read the storage files directly.

import { CODE_ALPHABET } from "./license";

const K = { owner: "k360-pd-pass", admin: "k360-pd-admin", pending: "k360-pd-admin-pending", session: "k360-pd-in" };
const ITER = 150_000;
type Hash = { salt: string; hash: string };

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

async function derive(pass: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITER }, key, 256));
}
async function hashOf(pass: string): Promise<Hash> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await derive(pass, salt) };
}
async function matches(pass: string, k: string) {
  try {
    const h = JSON.parse(get(k) || "null") as Hash | null;
    if (!h?.salt || !h.hash) return false;
    const got = await derive(pass, unhex(h.salt));
    let diff = got.length ^ h.hash.length;
    for (let i = 0; i < Math.min(got.length, h.hash.length); i++) diff |= got.charCodeAt(i) ^ h.hash.charCodeAt(i);
    return diff === 0;
  } catch { return false; }
}

/** Ten letters and digits, easy to read out on the phone: XXXXX-XXXXX. */
export function makeAdminPassword() {
  const r = crypto.getRandomValues(new Uint8Array(10));
  const s = [...r].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join("");
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
const norm = (p: string) => p.trim();
const normAdmin = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const offlineAuth = {
  hasOwner: () => !!get(K.owner),
  hasAdmin: () => !!get(K.admin),
  signedIn: () => { try { return sessionStorage.getItem(K.session) === "1"; } catch { return false; } },
  markSignedIn() { try { sessionStorage.setItem(K.session, "1"); } catch {} },
  signOut() { try { sessionStorage.removeItem(K.session); } catch {} },
  async setOwner(pass: string) { put(K.owner, JSON.stringify(await hashOf(norm(pass)))); },
  /** Makes this drive's admin password (once) and keeps it until the server has it. */
  async ensureAdmin() {
    if (get(K.admin)) return;
    const p = makeAdminPassword();
    put(K.admin, JSON.stringify(await hashOf(normAdmin(p))));
    put(K.pending, p);
  },
  /** "owner", "admin" or null. */
  async check(pass: string): Promise<"owner" | "admin" | null> {
    if (!pass.trim()) return null;
    if (await matches(norm(pass), K.owner)) return "owner";
    if (normAdmin(pass).length === 10 && (await matches(normAdmin(pass), K.admin))) return "admin";
    return null;
  },
  /** The admin password still waiting to reach /admin, if any. */
  pendingAdmin: () => get(K.pending),
  adminDelivered() { try { localStorage.removeItem(K.pending); } catch {} },
};
