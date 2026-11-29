// electron-builder always leaves node_modules out of extraResources, and the bundled Next server cannot start
// without them ("Cannot find module 'next'"). This runs after packing, before the zip and the portable EXE are
// made, and puts the server's node_modules back. The build stops if they are still missing.
const fs = require("node:fs");
const path = require("node:path");

exports.default = async function afterPack(context) {
  const from = path.join(__dirname, "build", "server", "node_modules");
  const to = path.join(context.appOutDir, "resources", "server", "node_modules");
  if (!fs.existsSync(from)) throw new Error(`afterPack: ${from} is missing. Run node desktop/pack.mjs first.`);
  fs.cpSync(from, to, { recursive: true });
  if (!fs.existsSync(path.join(to, "next", "package.json")) && fs.existsSync(path.join(from, "next"))) throw new Error("afterPack: next was not copied into resources/server/node_modules");
  console.log(`  • afterPack: server node_modules copied (${fs.readdirSync(to).length} packages)`);
};
