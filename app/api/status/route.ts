export const dynamic = "force-dynamic";

/** Health check for uptime monitoring. */
export async function GET() {
  return Response.json({ ok: true, at: new Date().toISOString() });
}
