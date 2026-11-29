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
  fs.rmSync(path.join(root, ".next"), { recursive: true, force: true });
  // No server secrets in the desktop build: it only serves the offline edition, which talks to the
  // public licence API over the internet.
  sh("npx next build", { K360_DESKTOP: "1", K360_SECRET: "", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", K360_LICENSE_KEY: "" });
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, ".next", "standalone"), out, { recursive: true });
fs.cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
fs.cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
fs.rmSync(path.join(out, "public", "videos"), { recursive: true, force: true }); // marketing videos are not used offline

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
});

// 1. Nothing that should not ship.
for (const f of walk(out)) {
  const name = path.basename(f);
  if (name.endsWith(".map") || /^\.env/.test(name)) fs.rmSync(f);
}
const leaks = walk(out).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`) && /\.(js|json|html|rsc|body)$/.test(f))
  .filter((f) => /-----BEGIN [A-Z ]*PRIVATE KEY-----|service_role|sb_secret_/.test(fs.readFileSync(f, "utf8")));
if (leaks.length) { console.error("Refusing to package: possible secret in", leaks.map((f) => path.relative(out, f))); process.exit(1); }

// 2. Obfuscate our own code: the server pages and API routes, and the browser bundles. Settings are kept
// conservative so React and the Next runtime keep working; the point is that the code cannot be read or reused.
const ours = walk(path.join(out, ".next")).filter((f) => f.endsWith(".js") && !f.includes(`${path.sep}node_modules${path.sep}`));
const opts = (target) => ({
  target, compact: true, simplify: true, identifierNamesGenerator: "hexadecimal", renameGlobals: false,
  stringArray: true, stringArrayThreshold: 0.75, stringArrayEncoding: ["base64"], stringArrayRotate: true, stringArrayShuffle: true,
  stringArrayWrappersCount: 1, splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false,
  selfDefending: false, debugProtection: false, transformObjectKeys: false, unicodeEscapeSequence: false,
  ignoreImports: true, sourceMap: false, seed: 360,
});
let done = 0, bytes = 0;
const t0 = Date.now();
for (const f of ours) {
  const src = fs.readFileSync(f, "utf8");
  if (src.length < 200) continue; // tiny loader stubs
  const browser = f.includes(`${path.sep}static${path.sep}`);
  try {
    fs.writeFileSync(f, JavaScriptObfuscator.obfuscate(src, opts(browser ? "browser" : "node")).getObfuscatedCode());
    done++; bytes += src.length;
  } catch (e) {
    console.warn("left as built (could not obfuscate):", path.relative(out, f), e.message.slice(0, 80));
  }
}
console.log(`Obfuscated ${done} files (${(bytes / 1e6).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${path.relative(root, out)}`);
