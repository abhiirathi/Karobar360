// The shared demo account: one real company account on the website that we hand to people who want to try Sankhya OS.
// Its data and sessions are kept on the server like any other account. Everyone with the demo ID sees the same records.
import type { Me } from "@/lib/stone/perm";

/** What people type. */
export const DEMO_ID = "demo";
/** The login behind it. Nobody signs in to it by email: no mailbox needs to exist. */
export const DEMO_LOGIN = "demo@sankhyaos.co.in";
export const isDemo = (me?: Pick<Me, "login"> | null) => me?.login === DEMO_LOGIN;
/** Said when the demo tries something that would reach real people, real money or somebody's own systems. */
export const DEMO_NO = "Switched off in the demo account. It works in your own company account.";
