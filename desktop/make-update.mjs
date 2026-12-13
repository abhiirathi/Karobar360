// The update package for pen drives that already have Sankhya OS: the app (core.js, preload.js) and its server,
// without the Windows runtime. Run after pack.mjs and electron-builder; it writes desktop/dist/update/karobar360-update-<version>.zip.
// /admin → Pen drive updates signs it and publishes it; drives install it themselves (core.js).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
const server = path.join(here, "build", "server");
if (!fs.existsSync(path.join(server, "server.js")) || !fs.existsSync(path.join(server, "node_modules", "next", "package.json"))) throw new Error("make-update: run node desktop/pack.mjs first (build/server with node_modules)");

const stage = path.join(here, "dist", "update-stage");
const outDir = path.join(here, "dist", "update");
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
for (const f of ["core.js", "preload.js"]) fs.copyFileSync(path.join(here, f), path.join(stage, f));
fs.writeFileSync(path.join(stage, "version.json"), JSON.stringify({ version }));
// Links become real folders and files: FAT32 pen drives cannot hold links, and tar then refused the whole update.
fs.cpSync(server, path.join(stage, "server"), { recursive: true, dereference: true });
// cpSync leaves links deeper in the tree (Next.js puts one under .next/node_modules), so swap each for a real copy.
const unlink = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) {
      let target = "";
      try { target = fs.realpathSync(p); } catch {}
      // A link to the build machine's standalone folder: the same package sits in server/node_modules.
      if (!target || !fs.existsSync(target)) { const name = e.name.replace(/-[0-9a-f]{16}$/, ""); target = path.join(stage, "server", "node_modules", name); }
      fs.rmSync(p, { recursive: true, force: true });
      if (fs.existsSync(target)) fs.cpSync(target, p, { recursive: true, dereference: true });
      console.log(`make-update: link ${path.relative(stage, p)} -> real copy${fs.existsSync(p) ? "" : " (target missing, left out)"}`);
    } else if (e.isDirectory()) unlink(p);
  }
};
unlink(stage);

const zip = path.join(outDir, `karobar360-update-${version}.zip`);
fs.rmSync(zip, { force: true });
// Windows' tar makes zip files (-a picks the format from the name), and the drives unpack them with the same tar.
// Windows' own tar by full path: Git's tar, often first on PATH in a build shell, cannot write zip files.
const winTar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
execFileSync(fs.existsSync(winTar) ? winTar : "tar", ["-a", "-c", "-f", zip, "-C", stage, "."], { stdio: "inherit" });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Update package ${path.basename(zip)}: ${(fs.statSync(zip).size / 1048576).toFixed(1)} MB`);
