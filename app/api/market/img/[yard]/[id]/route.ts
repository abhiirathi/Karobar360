import { MARKET_PUBLIC } from "@/lib/market/open";
import { marketClosed, viewerOrg } from "@/lib/server/marketgate";
import { publicFile } from "@/lib/server/market";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WIDTHS = [96, 360, 720, 1280, 1920];

/** A photo from a company's page or stock, resized for the screen. A stored file never changes, so it is kept at the CDN. */
export async function GET(req: Request, { params }: { params: Promise<{ yard: string; id: string }> }) {
  const closed = await marketClosed();
  if (closed) return closed;
  const { yard, id } = await params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const want = Number(new URL(req.url).searchParams.get("w")) || 1280;
  const w = WIDTHS.find((x) => x >= want) ?? 1920;
  let f = await publicFile(yard, id).catch(() => "busy" as const), own = false;
  // A page only its own company can see so far.
  if (!f) { const v = await viewerOrg(); if (v) { f = await publicFile(yard, id, v).catch(() => "busy" as const); own = !!f; } }
  if (f === "busy") return new Response("Try again", { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!f) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=30" } });
  const raw = Buffer.from(f.data, "base64");
  // A day at the CDN, not forever: a photo taken off the marketplace must stop being served.
  const headers = { "Cache-Control": MARKET_PUBLIC && !own ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" : "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
  try {
    const sharp = (await import("sharp")).default;
    const out = await sharp(raw, { limitInputPixels: 60_000_000 }).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return new Response(new Uint8Array(out), { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(new Uint8Array(raw), { headers: { ...headers, "Content-Type": f.mime } });
  }
}
