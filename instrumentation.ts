// Server errors from every page and API route go to the error log (lib/server/errors.ts, /admin → Errors)
// and to Sentry (sentry.server.config.ts). Neither runs on the pen drive.
import type { Instrumentation } from "next";
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  Sentry.captureRequestError(err, request, context);
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PUBLIC_K360_DESKTOP) return;
  const e = err as Error & { digest?: string };
  const { recordError } = await import("@/lib/server/errors");
  await recordError({
    source: "server",
    message: e?.message || String(err),
    stack: e?.stack,
    url: `${request.method} ${request.path}`,
    version: process.env.NEXT_PUBLIC_BUILD_NO ? `1.2.${process.env.NEXT_PUBLIC_BUILD_NO}` : process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    detail: { route: context.routePath, type: context.routeType, digest: e?.digest ?? "" },
  });
};
