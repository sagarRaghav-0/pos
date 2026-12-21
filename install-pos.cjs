const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "frontend", "app", "Entry.tsx");
const source = fs.readFileSync(file, "utf8");
const folder = path.join(__dirname, "frontend", "components", "pos");
for (const name of ["PosContent.tsx", "PosContent.module.css", "menu.ts"]) fs.accessSync(path.join(folder, name));
const block = /\{area\s*===\s*"pos"\s*&&\s*\(\s*<section[^>]*>\s*<h2[^>]*>\s*Point of Sale\s*<\/h2>\s*<p[^>]*>\s*Billing interface coming soon\.\s*<\/p>\s*<\/section>\s*\)\s*\}/g;
if (source.includes("<PosContent")) { console.log("POS component already present. No changes made."); process.exit(0); }
if ((source.match(block) || []).length !== 1 || !source.includes("import MenuContent from") || source.includes("import PosContent")) {
    throw Error("Entry.tsx has changed. No edits made. See README.md for manual wiring.");
}
const eol = source.includes("\r\n") ? "\r\n" : "\n";
const next = source.replace("import MenuContent from", 'import PosContent from "@/components/pos/PosContent";' + eol + "import MenuContent from")
    .replace(block, ['{area === "pos" && (', '                    <PosContent', '                        outletId={current.outletId}',
        '                        outletName={[current.outlet, current.city].filter(Boolean).join(" • ")}', '                    />', '                )}'].join(eol));
fs.copyFileSync(file, file + ".before-pos.bak", fs.constants.COPYFILE_EXCL);
fs.writeFileSync(file, next);
console.log("POS connected. Backup saved as Entry.tsx.before-pos.bak");
