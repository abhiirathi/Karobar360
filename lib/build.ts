// The build this copy of Sankhya OS is running (set in next.config.ts).
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
export const BUILD_AT = process.env.NEXT_PUBLIC_BUILD_AT ?? "";

/** "Version 12 Dec 2026 · a1b2c3d": the build's date in India time and its short id. */
export function versionLabel(id = BUILD_ID, at = BUILD_AT) {
  const t = Date.parse(at);
  const day = Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";
  return [day, id.startsWith("local-") ? "" : id].filter(Boolean).join(" · ") || "—";
}
