import { runDaily } from "@/lib/server/reminders";
import { json } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel runs this every morning (vercel.json, 9:00 India time) and sends the CRON_SECRET it was given.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "forbidden" }, 401);
  return json(await runDaily());
}
