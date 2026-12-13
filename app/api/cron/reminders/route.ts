import * as Sentry from "@sentry/nextjs";
import { runDaily } from "@/lib/server/reminders";
import { json } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel runs this every morning (vercel.json, 9:00 India time) and sends the CRON_SECRET it was given.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "forbidden" }, 401);
  // A Sentry cron monitor: a morning with no check-in, or a failed run, sends an alert.
  const r = await Sentry.withMonitor("daily-email-updates", () => runDaily(), {
    schedule: { type: "crontab", value: "30 3 * * *" }, timezone: "Etc/UTC", checkinMargin: 30, maxRuntime: 5,
  });
  if (r.failed) Sentry.captureMessage(`Email updates: ${r.failed} of ${r.companies} companies failed`, "warning");
  await Sentry.flush(2000);
  return json(r);
}
