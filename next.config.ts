import type { NextConfig } from "next";
import path from "node:path";
import { withSentryConfig } from "@sentry/nextjs/config";
// Each build's id and time, so installed copies (Windows and Mac apps, browser tabs) can tell a newer version is live.
const SHA = process.env.VERCEL_GIT_COMMIT_SHA || "";
const BUILD_ID = SHA.slice(0, 7) || `local-${Date.now().toString(36)}`;

/**
 * The release number shown to people: how many commits main has up to this one. Every change reaches main as one
 * squashed pull request, so it goes up by one with each release ("Version 1.2.106"). Vercel builds from a shallow
 * copy, so GitHub counts them. Empty when it can't be counted (local builds, GitHub unreachable): the date and code show then.
 */
async function releaseNo(): Promise<string> {
  if (!SHA) return "";
  try {
    const token = process.env.K360_GITHUB_TOKEN;
    const r = await fetch(`https://api.github.com/repos/abhiirathi/Karobar360/commits?sha=${SHA}&per_page=1`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "sankhyaos-build", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return "";
    const last = /[?&]page=(\d+)>;\s*rel="last"/.exec(r.headers.get("link") ?? "");
    const n = last ? Number(last[1]) : ((await r.json()) as unknown[]).length;
    return n > 0 ? String(n) : "";
  } catch {
    return "";
  }
}

const NAME = "(?<yard>(?!(?:www|app|api|mail|staging)\\.)[a-z0-9-]+)";
const COMPANY = [{ type: "host" as const, value: `${NAME}\\.sankhyaos\\.co\\.in` }];
/** Also on a developer's computer: shyamstones.localhost:3000 */
const COMPANY_ANY = [{ type: "host" as const, value: `${NAME}\\.(?:sankhyaos\\.co\\.in|localhost)` }];

const nextConfig = async (): Promise<NextConfig> => ({
  reactStrictMode: true,
  env: { NEXT_PUBLIC_K360_DESKTOP: process.env.K360_DESKTOP ? "1" : "", NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV ?? "", NEXT_PUBLIC_BUILD_ID: BUILD_ID, NEXT_PUBLIC_BUILD_AT: new Date().toISOString(), NEXT_PUBLIC_BUILD_NO: await releaseNo() },
  // The Windows pen drive edition (desktop/) bundles a self-contained server; the website build is unchanged.
  output: process.env.K360_DESKTOP ? "standalone" : undefined,
  productionBrowserSourceMaps: false,
  // The pen drive app serves its few local images as they are, so it needs no image resizing library (sharp, ~10 MB).
  images: { unoptimized: !!process.env.K360_DESKTOP },
  // Desktop: load each page's code when it is first opened, not every page at start. The pen drive app opens one
  // page, and reading all of them from a USB stick made the start several times slower.
  ...(process.env.K360_DESKTOP ? { experimental: { preloadEntriesOnStart: false } } : {}),
  // <address>.sankhyaos.co.in is a company's own site (app/store); see lib/market/site.ts and docs/MARKETPLACE.md. The rest of
  // the website stays on www.
  async redirects() {
    return process.env.K360_DESKTOP ? [] : ["stone", "admin", "marketplace", "store", "pricing", "contact", "c"].flatMap((p) => [`/${p}`, `/${p}/:rest*`].map((source) => ({ source, has: COMPANY, destination: `https://www.sankhyaos.co.in${source}`, permanent: false })));
  },
  async rewrites() {
    return process.env.K360_DESKTOP ? [] : { beforeFiles: [
      { source: "/", has: COMPANY_ANY, destination: "/store/:yard" },
      { source: "/board", has: COMPANY_ANY, destination: "/store/:yard/board" },
      { source: "/pass", has: COMPANY_ANY, destination: "/api/market/pass" },
      { source: "/:stone([^/]+--[^/]+)", has: COMPANY_ANY, destination: "/store/:yard/:stone" },
    ], afterFiles: [], fallback: [{ source: "/:rest", has: COMPANY_ANY, destination: "/store/:yard/:rest" }] }; // its own "not here" page
  },
  // The service worker must never be cached, so app updates reach installed copies at once.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
});
// Sentry error reports (lib/sentry-options.ts). Readable stack traces need a SENTRY_AUTH_TOKEN on Vercel to upload
// source maps; without one the build skips the upload and errors still arrive.
// The pen drive build swaps Sentry for a do-nothing stand-in (lib/sentry-stub.ts): nothing of it ships on the drive.
const desktop = !!process.env.K360_DESKTOP;
const withStub = async (): Promise<NextConfig> => {
  const c = await nextConfig();
  return {
    ...c,
    turbopack: { ...c.turbopack, resolveAlias: { ...c.turbopack?.resolveAlias, "@sentry/nextjs": "./lib/sentry-stub.ts" } },
    webpack: (w: { resolve: { alias: Record<string, string> } }) => { w.resolve.alias["@sentry/nextjs"] = path.resolve(process.cwd(), "lib/sentry-stub.ts"); return w; },
  };
};

export default desktop ? withStub : withSentryConfig(nextConfig, {
  org: "sankhyaos",
  project: "sankhyaos-web",
  silent: !process.env.CI,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  sourcemaps: { disable: process.env.SENTRY_AUTH_TOKEN && !process.env.K360_DESKTOP ? false : "disable-upload" },
  telemetry: false,
});
