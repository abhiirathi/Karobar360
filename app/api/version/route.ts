// The version this deployment runs. Installed copies compare it to their own (lib/build.ts) to offer an update.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ id: process.env.NEXT_PUBLIC_BUILD_ID, at: process.env.NEXT_PUBLIC_BUILD_AT, no: process.env.NEXT_PUBLIC_BUILD_NO ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
