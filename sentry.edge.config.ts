// Sentry in the edge runtime. Settings: lib/sentry-options.ts.
import * as Sentry from "@sentry/nextjs";
import { sentryBase } from "@/lib/sentry-options";

Sentry.init({ ...sentryBase, integrations: [Sentry.serveTunnelIntegration()] });
