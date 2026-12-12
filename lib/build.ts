// The build this copy of Sankhya OS is running (set in next.config.ts).
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
export const BUILD_AT = process.env.NEXT_PUBLIC_BUILD_AT ?? "";
/** The release number: commits on main up to this build. Empty when it couldn't be counted. */
export const BUILD_NO = process.env.NEXT_PUBLIC_BUILD_NO ?? "";

/** "1.2.106": the web edition's version number (the pen drive edition counts its own, 1.1.x). Empty without a release number. */
export const versionNo = (no = BUILD_NO) => (no ? `1.2.${no}` : "");

/** "12 Dec 2026 · a1b2c3d": the build's date in India time and its short id. */
export function buildLabel(id = BUILD_ID, at = BUILD_AT) {
  const t = Date.parse(at);
  const day = Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";
  return [day, id.startsWith("local-") ? "" : id].filter(Boolean).join(" · ") || "—";
}

/** "1.2.106", or "12 Dec 2026 · a1b2c3d" when the build has no release number. */
export function versionLabel(id = BUILD_ID, at = BUILD_AT, no = BUILD_NO) {
  return versionNo(no) || buildLabel(id, at);
}
