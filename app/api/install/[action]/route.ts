import { CODE_ERRORS, CORS, TOO_MANY, allowAttempt, clearAttempts, clientIp, cors, infoWithPack, redeem, saveUsage, signInfo, touch } from "@/lib/server/license";
import { USAGE_KEEP_DAYS, cleanUsage } from "@/lib/usage";
import { rpc } from "@/lib/server/db";

export const dynamic = "force-dynamic";

// The pen drive edition calls these from the drive. Each answer carries a licence token signed for that drive's serial;
// the app keeps it on the drive and checks it offline, so it only needs the internet to register, activate or refresh.
//   register: first run, or after a re-install. Starts the 14-day trial and records company, email and phone.
//   activate: one-time activation code → subscription.
//   refresh:  picks up changes made in /admin (extension, revocation) whenever the drive is online.
// register and refresh also bring the drive's usage log (lib/usage.ts), which /admin shows as days used.

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);
const ADMIN_LINE = /^Admin password: /;

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return cors({ error: "Send it again." }, 400);
  const serial = clean(b.serial, 120);
  const kind = b.kind === "desktop" ? "desktop" : "pendrive";
  if (!/^[A-Za-z0-9:_\-.]{6,120}$/.test(serial)) return cors({ error: "This drive could not be identified." }, 400);
  // The offline edition opened in a plain browser (no pen drive) uses a WEB-… id: record it as a browser preview.
  const preview = serial.startsWith("WEB-");
  const version = preview ? "browser preview" : clean(b.version, 40);
  const machine = preview ? "Browser (not a pen drive)" : clean(b.machine, 120);
  try {
    if (action === "register" || action === "refresh") {
      const row = await touch({ kind, serial, company: clean(b.company, 160), email: clean(b.email, 160), phone: clean(b.phone, 40), version, machine, ref: clean(b.ref, 20) });
      if (row.error) return cors({ error: "Too many requests. Try again in a minute." }, 503);
      // Days used on the drive (offline ones too) since its last check-in. Never blocks the licence.
      const usage = cleanUsage(b.usage, USAGE_KEEP_DAYS + 5);
      if (usage) await saveUsage(row, usage);
      // The drive's admin password, made at setup, is kept on the first line of the install's notes in /admin.
      // A drive set up again makes a new one, which replaces the old line; the rest of the notes stay.
      const adminPass = clean(b.adminPass, 20).toUpperCase();
      let adminSaved = false;
      if (/^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(adminPass)) {
        const rest = (row.notes ?? "").split("\n").filter((l) => !ADMIN_LINE.test(l)).join("\n").trim();
        const notes = `Admin password: ${adminPass}${rest ? `\n${rest}` : ""}`;
        if (notes !== row.notes) await rpc("k_admin_install_save", { p_id: row.id, p_trial_ends: row.trial_ends, p_license_until: row.license_until, p_status: row.status, p_notes: notes, p_company: row.company, p_email: row.email, p_phone: row.phone });
        adminSaved = true;
      }
      const info = await infoWithPack(row);
      return cors({ token: await signInfo(info), info, adminSaved });
    }
    if (action === "activate") {
      const keys = [`act:drive:${serial}`, `act:ip:${clientIp(req)}`];
      if (!(await allowAttempt(keys))) return cors({ error: TOO_MANY }, 429);
      const row = await touch({ kind, serial, version });
      const out = await redeem(row.id, clean(b.code, 40));
      if (out.error) return cors({ error: CODE_ERRORS[out.error] ?? "Could not activate. Try again." }, 400);
      await clearAttempts([keys[0]]);
      const info = await infoWithPack(out);
      return cors({ token: await signInfo(info), info });
    }
    return cors({ error: "Unknown request." }, 404);
  } catch (e) {
    console.error("install", action, e);
    return cors({ error: "Could not reach the licence server. Try again in a minute." }, 503);
  }
}
