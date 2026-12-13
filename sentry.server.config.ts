// Sentry on the server (API routes, pages, the daily email job). Settings: lib/sentry-options.ts.
import * as Sentry from "@sentry/nextjs";
import { sentryBase } from "@/lib/sentry-options";

Sentry.init({ ...sentryBase, integrations: [Sentry.serveTunnelIntegration()] });
