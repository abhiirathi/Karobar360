// Two places, one stock. Customers browse every company at www.sankhyaos.co.in/marketplace. Each company has a site of
// its own at <its address>.sankhyaos.co.in: only its name, its stock and its contact.
export const ROOT = "sankhyaos.co.in";
/** Names under the root that are ours and never a company's. */
export const OURS = new Set(["www", "app", "api", "mail", "staging"]);

const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "");
const rootOf = (host: string) => { const h = bare(host); return h === ROOT || h.endsWith(`.${ROOT}`) ? ROOT : h === "localhost" || h.endsWith(".localhost") ? "localhost" : ""; };
/** The company a host belongs to, or "" on the main site. */
export function companyOfHost(host: string): string {
  const r = rootOf(host), h = bare(host), l = r && h.endsWith(`.${r}`) ? h.slice(0, -r.length - 1) : "";
  return l && !l.includes(".") && !OURS.has(l) ? l : "";
}
const port = (host: string) => /:\d+$/.exec(host)?.[0] ?? "";
/** The main site as seen from this host: "" when this is it. */
export const mainOrigin = (host: string) => (!companyOfHost(host) ? "" : rootOf(host) === ROOT ? `https://www.${ROOT}` : `http://localhost${port(host)}`);
/** A company's own site. Hosts without company names under them (Vercel's preview addresses) show it at /store/<address>. */
export function companyUrl(host: string, slug: string, path = "/"): string {
  const r = rootOf(host);
  if (!r) return `/store/${slug}${path === "/" ? "" : path}`;
  return `${r === ROOT ? "https" : "http"}://${slug}.${r}${r === ROOT ? "" : port(host)}${path}`;
}
/** Written on paper, in messages and for search engines. */
export const publicUrl = (slug: string, path = "") => `https://${slug}.${ROOT}${path}`;
/** A path on the same site, whatever was asked for: never another address. */
export const cleanPath = (p: string | null) => (p && /^\/(?![/\\])[\w./?=&%#+,-]*$/.test(p) ? p : "/");
