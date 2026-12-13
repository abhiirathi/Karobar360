// Shared Sentry settings for the browser, the server and the edge (instrumentation-client.ts, sentry.*.config.ts).
// Errors and their technical context only: no form contents, cookies, sign-in headers or customers' business data.
// Off in the pen drive edition (its data stays on the customer's machine) and in local development.
import type { ErrorEvent } from "@sentry/nextjs";
import { BUILD_ID, versionNo } from "@/lib/build";

/** Public by design: it only lets the app send errors in, never read anything. */
export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || "https://8a2172127edc921a1d4b72867325f8e1@o4512595841187840.ingest.us.sentry.io/4512595849838592";

export const sentryOn = process.env.NODE_ENV === "production" && !process.env.NEXT_PUBLIC_K360_DESKTOP;

/** "sankhyaos-web@1.2.118": the version shown on the loading screen. */
export const sentryRelease = `sankhyaos-web@${versionNo() || BUILD_ID || "local"}`;

const SECRET = /(authorization|cookie|token|secret|pass(word)?|code|otp|k360)/i;

/** Strips what could identify a customer or their business before an event leaves the browser or server. */
export function scrub(event: ErrorEvent): ErrorEvent | null {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    if (event.request.headers) for (const k of Object.keys(event.request.headers)) if (SECRET.test(k)) delete event.request.headers[k];
    if (event.request.query_string) event.request.query_string = "[removed]";
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

export const sentryBase = {
  dsn: SENTRY_DSN,
  enabled: sentryOn,
  release: sentryRelease,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || "production",
  sendDefaultPii: false,
  // One request in ten is timed for the performance view; every error is kept.
  tracesSampleRate: 0.1,
  beforeSend: scrub,
  ignoreErrors: ["ResizeObserver loop", "ResizeObserver loop completed with undelivered notifications", "AbortError", "The operation was aborted"],
};
