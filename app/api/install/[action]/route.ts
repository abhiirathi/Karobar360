import { CODE_ERRORS, CORS, TOO_MANY, allowAttempt, clearAttempts, clientIp, cors, infoOf, redeem, signInfo, touch } from "@/lib/server/license";

export const dynamic = "force-dynamic";

// The pen drive edition calls these from the drive. Each answer carries a licence token signed for that drive's serial;
// the app keeps it on the drive and checks it offline, so it only needs the internet to register, activate or refresh.
//   register: first run, or after a re-install. Starts the 14-day trial and records company, email and phone.
//   activate: one-time activation code → subscription.
//   refresh:  picks up changes made in /admin (extension, revocation) whenever the drive is online.

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);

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
      return cors({ token: await signInfo(infoOf(row)), info: infoOf(row) });
    }
    if (action === "activate") {
      const keys = [`act:drive:${serial}`, `act:ip:${clientIp(req)}`];
      if (!(await allowAttempt(keys))) return cors({ error: TOO_MANY }, 429);
      const row = await touch({ kind, serial, version });
      const out = await redeem(row.id, clean(b.code, 40));
      if (out.error) return cors({ error: CODE_ERRORS[out.error] ?? "Could not activate. Try again." }, 400);
      await clearAttempts([keys[0]]);
      return cors({ token: await signInfo(infoOf(out)), info: infoOf(out) });
    }
    return cors({ error: "Unknown request." }, 404);
  } catch (e) {
    console.error("install", action, e);
    return cors({ error: "Could not reach the licence server. Try again in a minute." }, 503);
  }
}
