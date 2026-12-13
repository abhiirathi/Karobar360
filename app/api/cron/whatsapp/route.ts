import { runWhatsAppDaily } from "@/lib/server/whatsapp";
import { json } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Vercel runs this every evening (vercel.json, 8 pm India time) with the CRON_SECRET it was given.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "forbidden" }, 401);
  return json(await runWhatsAppDaily());
}
