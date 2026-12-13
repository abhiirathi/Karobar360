// Sentry in the browser and installed app. Settings: lib/sentry-options.ts. No session replay: customers' screens hold their business figures.
import * as Sentry from "@sentry/nextjs";
import { sentryBase } from "@/lib/sentry-options";

Sentry.init({
  ...sentryBase,
  // Sent through our own site, so ad blockers don't drop error reports.
  tunnel: true,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
