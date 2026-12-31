// Builds the server that goes inside the Windows pen drive app, and protects its code.
//   node desktop/pack.mjs          (from the repository root; then `npx electron-builder` inside desktop/)
// Steps: a standalone Next build of the site, copied into desktop/build/server, then every one of our own
// JavaScript files (pages, API routes, the browser bundles) is run through javascript-obfuscator. Source maps
// and any .env file are removed, and the build stops if a secret could have been copied in.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JavaScriptObfuscator from "javascript-obfuscator";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "desktop", "build", "server");
const sh = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });

if (!process.argv.includes("--skip-build")) {
  // Clear the previous build but keep .next/cache, so next build is incremental (much faster) when CI
  // restores that cache between runs.
  const dotNext = path.join(root, ".next");
  if (fs.existsSync(dotNext)) for (const e of fs.readdirSync(dotNext)) if (e !== "cache") fs.rmSync(path.join(dotNext, e), { recursive: true, force: true });
  // No server secrets in the desktop build: it only serves the offline edition, which talks to the
  // public licence API over the internet.
  sh("npx next build", { K360_DESKTOP: "1", K360_SECRET: "", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", K360_LICENSE_KEY: "" });
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, ".next", "standalone"), out, { recursive: true });
fs.cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
// The how-to clips (~45 MB) and the marketplace pictures stay on the website only, to keep the pen drive download small.
fs.cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true, filter: (src) => !src.startsWith(path.join(root, "public", "videos")) && !src.startsWith(path.join(root, "public", "market")) && !src.startsWith(path.join(root, "public", "promo")) });

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
});

// 1. Nothing that should not ship.
for (const f of walk(out)) {
  const name = path.basename(f);
  if (name.endsWith(".map") || /^\.env/.test(name)) fs.rmSync(f);
}
// The image resizer (sharp and its Windows and WebAssembly builds, ~10 MB): the desktop build serves images
// unoptimized (next.config.ts), so Next never loads it.
for (const dir of ["sharp", "@img"]) fs.rmSync(path.join(out, "node_modules", dir), { recursive: true, force: true });
// Only what runs the app and keeps its data: sharp's helper packages (when nothing left needs them), the social-share
// image renderer (the website's link previews), and docs and type files. Licence files stay.
const mods = path.join(out, "node_modules");
const needed = new Set(walk(mods).filter((f) => path.basename(f) === "package.json").flatMap((f) => {
  try { const j = JSON.parse(fs.readFileSync(f, "utf8")); return Object.keys({ ...j.dependencies, ...j.optionalDependencies, ...j.peerDependencies }); } catch { return []; }
}));
for (const dep of ["@emnapi/runtime", "detect-libc", "semver"]) if (!needed.has(dep)) fs.rmSync(path.join(mods, dep), { recursive: true, force: true });
if (fs.existsSync(path.join(mods, "@emnapi")) && !fs.readdirSync(path.join(mods, "@emnapi")).length) fs.rmSync(path.join(mods, "@emnapi"), { recursive: true });
fs.rmSync(path.join(mods, "next", "dist", "compiled", "@vercel", "og"), { recursive: true, force: true });
for (const f of walk(out)) if (/\.(md|markdown|d\.ts|d\.mts|d\.cts)$/i.test(f) || /^CHANGELOG/i.test(path.basename(f))) fs.rmSync(f);
const leaks = walk(out).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`) && /\.(js|json|html|rsc|body)$/.test(f))
  .filter((f) => /-----BEGIN [A-Z ]*PRIVATE KEY-----|service_role|sb_secret_/.test(fs.readFileSync(f, "utf8")));
if (leaks.length) { console.error("Refusing to package: possible secret in", leaks.map((f) => path.relative(out, f))); process.exit(1); }

// 2. Obfuscate our own code: the server pages and API routes, and the browser bundles, so that it cannot be read,
// or easily turned back into readable code by de-obfuscation tools or AI. No setting here makes code that runs on
// the client's PC impossible to recover; together they make it slow and costly.
// - Every string and screen text goes into an RC4-encrypted table, reached through shuffled wrappers.
// - In our own (smaller) files the program flow is flattened into switch machines.
// Large files (mostly React and the Next runtime) are not flattened, and there is no dead code or string
// splitting: measured on 29 Nov 2026, those made the code 5× larger and the start 5× slower for little gain.
// Property names are never renamed (saved records and the server use them), so field names stay visible.
const ours = walk(path.join(out, ".next")).filter((f) => f.endsWith(".js") && !f.includes(`${path.sep}node_modules${path.sep}`));
const BIG = 150_000; // characters
/**
 * Framework code (React, the Next runtime and its module loaders) with none of ours in it: open-source, so the
 * light setting is enough. The loaders (turbopack-*.js, webpack-*.js) must stay light: flow flattening breaks
 * their property definitions and the app never loads.
 */
const framework = (f, src) => /^(turbopack|webpack)[-.]/.test(path.basename(f)) || (!/Sankhya OS|k360|lotNo|invoiceNo|stone/i.test(src) && /Minified React error|__REACT_DEVTOOLS_GLOBAL_HOOK__|__NEXT_|next\/dist/.test(src));
const light = (target) => ({
  target, compact: true, simplify: true, identifierNamesGenerator: "hexadecimal", renameGlobals: false,
  stringArray: true, stringArrayThreshold: 0.75, stringArrayEncoding: ["base64"], stringArrayRotate: true, stringArrayShuffle: true,
  stringArrayWrappersCount: 1, splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false,
  selfDefending: false, debugProtection: false, transformObjectKeys: false, unicodeEscapeSequence: false,
  ignoreImports: true, sourceMap: false, seed: 360,
});
const strong = (target, big) => ({
  ...light(target),
  stringArrayThreshold: 1, stringArrayEncoding: ["rc4"], stringArrayIndexShift: true,
  controlFlowFlattening: !big, controlFlowFlatteningThreshold: 0.3,
});
const opts = (target, f, src) => (framework(f, src) ? light(target) : strong(target, src.length > BIG));
let done = 0, bytes = 0;
const t0 = Date.now();
for (const f of ours) {
  const src = fs.readFileSync(f, "utf8");
  if (src.length < 200) continue; // tiny loader stubs
  const browser = f.includes(`${path.sep}static${path.sep}`);
  try {
    fs.writeFileSync(f, JavaScriptObfuscator.obfuscate(src, opts(browser ? "browser" : "node", f, src)).getObfuscatedCode());
    done++; bytes += src.length;
  } catch (e) {
    console.warn("left as built (could not obfuscate):", path.relative(out, f), e.message.slice(0, 80));
  }
}
console.log(`Obfuscated ${done} files (${(bytes / 1e6).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${path.relative(root, out)}`);
