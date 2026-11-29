import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Windows pen drive edition (desktop/) bundles a self-contained server; the website build is unchanged.
  output: process.env.K360_DESKTOP ? "standalone" : undefined,
  productionBrowserSourceMaps: false,
  // The service worker must never be cached, so app updates reach installed copies at once.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
};
export default nextConfig;
