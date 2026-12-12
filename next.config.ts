import type { NextConfig } from "next";
// Each build's id and time, so installed copies (Windows and Mac apps, browser tabs) can tell a newer version is live.
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || `local-${Date.now().toString(36)}`;
const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID, NEXT_PUBLIC_BUILD_AT: new Date().toISOString() },
  // The Windows pen drive edition (desktop/) bundles a self-contained server; the website build is unchanged.
  output: process.env.K360_DESKTOP ? "standalone" : undefined,
  productionBrowserSourceMaps: false,
  // The service worker must never be cached, so app updates reach installed copies at once.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
};
export default nextConfig;
