import { published } from "@/lib/server/updates";

export const dynamic = "force-dynamic";

// Pen drives ask here for the newest version. The answer is signed (m, s): the drive checks it with Sankhya OS's
// public key, so nobody can point drives at a different file. Public; no data about any customer.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "public, max-age=60" };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET() {
  const p = await published().catch(() => null);
  const body = p ? { m: p.m, s: p.s, url: p.url, version: p.version } : { none: true };
  return Response.json(body, { headers: CORS });
}
