// The pen drive build uses this in place of @sentry/nextjs (next.config.ts), so none of Sentry ships on the drive:
// that edition sends nothing to the cloud. Every call does nothing.
/* eslint-disable @typescript-eslint/no-unused-vars */
const none = () => undefined;
export const init = none;
export const captureException = none;
export const captureMessage = none;
export const captureRequestError = none;
export const captureRouterTransitionStart = none;
export const serveTunnelIntegration = () => ({ name: "none" });
export const flush = async () => true;
export function withMonitor<T>(_slug: string, fn: () => T): T { return fn(); }
