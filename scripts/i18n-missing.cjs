// Lists the English text of the stone app that has no Hindi yet in lib/i18n/hi.json.
// Usage: node scripts/i18n-missing.cjs   → prints each missing string (template text shows holes as {0}, {1}…).
// Add the Hindi to lib/i18n/hi.json: "exact" for plain text, "patterns" for text with holes.
const ts = require("typescript");
const fs = require("fs"), path = require("path");
const root = process.env.ROOT || require("path").resolve(__dirname, "..");
const files = [
  "app/page.tsx", "app/pricing/page.tsx", "app/contact/page.tsx", ...["StoneHero", "StageCarousel", "HowVideos", "TrustedBy", "QuoteForm", "Pricing", "RequestForm"].map((f) => `components/${f}.tsx`), "lib/stones.ts", "lib/howvideos.ts",
  ...fs.readdirSync(`${root}/components/stone`).filter((f) => f.endsWith(".tsx")).map((f) => `components/stone/${f}`),
  ...["modules", "perm", "reminders", "dashboard", "dash", "firms", "required", "ledger", "calc", "gst", "whatsapp", "stockcount", "jobwork", "jobout", "godowns", "stores", "flow", "drafts", "defective", "search", "reserve", "remove", "account", "gallery", "breakup", "slabs", "costing", "numbering", "themes", "sheetExport", "trolley", "cutplan", "stonetex", "blockphotos", "photomatch", "tour"].map((f) => `lib/stone/${f}.ts`),
  "lib/license.ts", "lib/usage.ts", "components/Logo.tsx", "components/InstallApp.tsx", "components/Charts.tsx", "components/ThemeToggle.tsx",
].filter((f) => fs.existsSync(`${root}/${f}`));
const ATTR = new Set(["placeholder", "title", "label", "aria-label", "alt", "hint", "sub", "empty", "tip", "help", "note", "text", "blurb", "what", "unit", "suffix", "prefix", "confirm", "heading", "caption", "desc", "description", "subtitle", "ok", "cancel", "msg", "message", "short", "when", "why", "who", "owes", "title2", "name", "l", "detail", "lines"]);
const exact = new Map(), pats = new Map();
const css = (s) => s.split(/\s+/).every((t) => /[-:\[\]\/]|^(flex|grid|hidden|block|inline|sr-only|num|field|btn|truncate|uppercase|italic|underline|relative|absolute|fixed|sticky|shadow|rounded|border|transition)$/.test(t));
const keep = (s) => /[A-Za-z]{2}/.test(s) && !/^(https?:|mailto:|tel:|\/|#|\.\/|@)/.test(s) && !css(s) && !/^[a-z][a-zA-Z0-9]*$/.test(s) && !/^[A-Z0-9_]+$/.test(s) && !/[{}<>]|=>|[^ ]=|=[^ ]|\bfunction\b/.test(s) && !/^[\w.-]+\.(ts|tsx|js|json|png|svg|xlsx|csv|pdf)$/.test(s) && !/^[a-z]+(\.[a-z]+)+$/.test(s) && s.length < 3000;
const addE = (s, f) => { s = s.replace(/\s+/g, " ").trim(); if (s && keep(s)) { if (!exact.has(s)) exact.set(s, new Set()); exact.get(s).add(f); } };
const addP = (parts, f) => { // parts: [lit, lit, ...] with holes between
  const lits = parts.map((p) => p.replace(/\s+/g, " "));
  if (!lits.some((l) => /[A-Za-z]{2}/.test(l))) return;
  let s = lits[0]; for (let i = 1; i < lits.length; i++) s += `{${i - 1}}` + lits[i];
  s = s.trim(); if (!keep(s.replace(/\{\d+\}/g, "x")) ) return;
  if (!/\{\d+\}/.test(s)) return addE(s, f);
  if (!pats.has(s)) pats.set(s, new Set()); pats.get(s).add(f);
};
for (const rel of files) {
  const f = path.basename(rel);
  const src = ts.createSourceFile(rel, fs.readFileSync(`${root}/${rel}`, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const inClass = (n) => { for (let p = n.parent; p; p = p.parent) { if (ts.isJsxAttribute(p)) return /^(className|style|key|href|src|type|role|id|name|value|accept|autoComplete|inputMode|list|target|rel|d|viewBox|fill|stroke|tone|align|size|mode|kind|variant|placement|side|dir|for|htmlFor|data-[\w-]+)$/.test(p.name.getText()); if (ts.isCallExpression(p) && /^(fetch|localStorage\.\w+|JSON\.\w+|console\.\w+|document\.\w+|querySelector\w*|new URL|setTimeout|Error|addEventListener|removeEventListener|import|require|structuredClone|Intl\.\w+|toLocale\w*|createElement|setAttribute|getAttribute|startsWith|endsWith|includes|replace|split|join|match|test|padStart|slice)$/.test(p.expression.getText().replace(/^.*\./, (m) => m))) return true; if (ts.isCallExpression(p) && /\.(startsWith|endsWith|includes|split|join|replace|match|test|get|set|has|getItem|setItem|removeItem|toLocaleDateString|toLocaleString)$/.test(p.expression.getText())) return true; if (ts.isElementAccessExpression(p) || ts.isCaseClause(p) || ts.isTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true; if (ts.isBinaryExpression(p) && /^(===|!==|==|!=)$/.test(p.operatorToken.getText())) return true; if (ts.isPropertyAssignment(p) && /^(key|kind|id|type|tone|sub|v|k|value|section|area|dir|mode|status|grade|finish|unit|basis|source|site|icon|href|path|cls|className|color|fmt|align|book|entry|ref|t)$/.test(p.name.getText().replace(/["']/g, "")) && !ATTR.has(p.name.getText())) return true; if (ts.isBlock(p) || ts.isSourceFile(p)) return false; } return false; };
  const visit = (n) => {
    if (ts.isJsxText(n)) addE(n.text, f);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) { if (!inClass(n)) { const t = n.text; if (/ /.test(t) || /^[A-Z][a-z]/.test(t) || (ts.isJsxExpression(n.parent)) || (ts.isJsxAttribute(n.parent) && ATTR.has(n.parent.name.getText()))) addE(t, f); } }
    else if (ts.isTemplateExpression(n)) { if (!inClass(n)) addP([n.head.text, ...n.templateSpans.map((s) => s.literal.text)], f); }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
const dec = (x) => x.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const hiDict = JSON.parse(fs.readFileSync(`${root}/lib/i18n/hi.json`, "utf8"));
const missE = [...exact.keys()].map(dec).filter((s) => !(s in hiDict.exact) && !/[\u0900-\u097F]/.test(s));
const missP = [...pats.keys()].map(dec).filter((s) => !(s in hiDict.patterns));
for (const s of missE) console.log(`exact\t${s}`);
for (const s of missP) console.log(`pattern\t${s}`);
console.error(`${missE.length + missP.length} strings without Hindi (many are names or codes that stay as they are).`);
