// Pen drive edition: sign-in with a password. Two passwords open the drive:
// - the owner's own, chosen at setup and changeable in Settings;
// - an admin password the app makes at setup, never shown on the drive, and sent to Sankhya OS's /admin master
//   sheet the first time the drive is online. The admin uses it to let the owner in when the owner forgets theirs.
// The owner can also add a team (Team in the menu): each person has their own password and only the access the owner
// gives them. The list is kept here, apart from the records, so it is never in a backup or sent to the web account.
// Only salted PBKDF2 hashes are kept in the drive's storage. The admin password itself waits in storage only
// until the server has received it.
//
// What this protects: someone who picks up the pen drive and opens Sankhya OS. It does not encrypt the records:
// a programmer with the drive could still read the storage files directly.

import { CODE_ALPHABET } from "./license";
import { ROLES, clampPerms, permsOf, type Me, type Perms } from "./stone/perm";

const K = { owner: "k360-pd-pass", admin: "k360-pd-admin", pending: "k360-pd-admin-pending", session: "k360-pd-in", team: "k360-pd-team", last: "k360-pd-last" };
const ITER = 150_000;
type Hash = { salt: string; hash: string };
/** A person of the drive's team, as stored. */
type Member = { id: string; name: string; login: string; role: string; perms: Perms; active: boolean; createdAt: string; lastLogin: string | null; pass: Hash };
/** Who is signed in on the drive: the owner, or someone of the team. */
export type DriveUser = "owner" | Me;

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
const matches = async (pass: string, k: string) => { try { return await fits(pass, JSON.parse(get(k) || "null") as Hash | null); } catch { return false; } };
async function fits(pass: string, h: Hash | null | undefined) {
  try {
    if (!h?.salt || !h.hash) return false;
    const got = await derive(pass, unhex(h.salt));
    let diff = got.length ^ h.hash.length;
    for (let i = 0; i < Math.min(got.length, h.hash.length); i++) diff |= got.charCodeAt(i) ^ h.hash.charCodeAt(i);
    return diff === 0;
  } catch { return false; }
}

// Written to the drive at once, like the records: a pen drive can be pulled out at any moment.
const putNow = (k: string, v: string) => { put(k, v); if (typeof window !== "undefined") window.k360Desktop?.flush?.().catch(() => {}); };
const members = (): Member[] => { try { const x = JSON.parse(get(K.team) || "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };
const asMe = ({ pass: _p, ...m }: Member): Me => ({ ...m, orgId: "drive", orgName: "", isOwner: false });
const norm1 = (s: string) => s.trim().toLowerCase();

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
  /** Who is signed in, with their access as it is now; null when nobody is, or their login was switched off. */
  current(): DriveUser | null {
    try {
      const s = sessionStorage.getItem(K.session);
      if (s === "1") return "owner";
      const m = s?.startsWith("u:") ? members().find((x) => x.id === s.slice(2) && x.active) : undefined;
      return m ? asMe(m) : null;
    } catch { return null; }
  },
  markSignedIn(id?: string) {
    try { sessionStorage.setItem(K.session, id ? `u:${id}` : "1"); } catch {}
    put(K.last, id ?? "");
    if (id) putNow(K.team, JSON.stringify(members().map((m) => (m.id === id ? { ...m, lastLogin: new Date().toISOString() } : m))));
  },
  /** The person who signed in last on this drive, offered first next time. */
  lastUser: () => get(K.last) || "",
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
  // ─── Team ───
  team: (): Me[] => members().map(asMe),
  async checkMember(id: string, pass: string) { const m = members().find((x) => x.id === id && x.active); return !!m && !!pass.trim() && fits(norm(pass), m.pass); },
  /**
   * Adds or changes someone. `by` is who is doing it: nobody can give more than they have, and only the owner
   * changes people who can themselves manage the team. Returns what is wrong, or null when saved.
   */
  async saveMember(by: DriveUser, v: { id?: string; name: string; login: string; role: string; perms: Perms; active: boolean; pass?: string }): Promise<string | null> {
    const owner = by === "owner", mine = owner ? permsOf({ isOwner: true, perms: { areas: {}, costs: true, team: true } }) : permsOf(by);
    if (!mine.team) return "Only the owner or a manager can manage the team.";
    const all = members(), old = v.id ? all.find((x) => x.id === v.id) : undefined;
    if (v.id && !old) return "That person is no longer in your team.";
    if (old && !owner && old.id !== by.id && permsOf({ isOwner: false, perms: old.perms }).team) return "Only the owner can change another manager.";
    const name = v.name.trim().slice(0, 60), login = norm1(v.login).slice(0, 120), pass = norm(v.pass ?? "");
    if (!name) return "Enter the person’s name.";
    if (!login) return "Enter an email or mobile number for this person.";
    if (all.some((x) => x.id !== v.id && norm1(x.login) === login)) return "Someone in your team already uses this email or mobile number.";
    if ((!old || pass) && pass.length < 6) return "Choose a password of at least 6 characters.";
    const self = !!old && !owner && old.id === by.id; // managers cannot change their own access
    const m: Member = {
      id: old?.id ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, login,
      role: self ? old.role : ROLES.some((r) => r.key === v.role) ? v.role : "custom",
      perms: self ? old.perms : clampPerms(mine, owner, v.perms), active: self ? old.active : v.active,
      createdAt: old?.createdAt ?? new Date().toISOString(), lastLogin: old?.lastLogin ?? null, pass: pass ? await hashOf(pass) : old!.pass,
    };
    putNow(K.team, JSON.stringify(old ? all.map((x) => (x.id === m.id ? m : x)) : [...all, m]));
    return members().some((x) => x.id === m.id) ? null : "Could not save to the pen drive. Check it is plugged in and has free space.";
  },
  removeMember(by: DriveUser, id: string): string | null {
    const t = members().find((x) => x.id === id);
    if (!t) return null;
    if (by !== "owner" && (!permsOf(by).team || by.id === id || permsOf({ isOwner: false, perms: t.perms }).team)) return "Only the owner can remove this person.";
    putNow(K.team, JSON.stringify(members().filter((x) => x.id !== id)));
    return null;
  },

  /** The admin password still waiting to reach /admin, if any. */
  pendingAdmin: () => get(K.pending),
  adminDelivered() { try { localStorage.removeItem(K.pending); } catch {} },
};
