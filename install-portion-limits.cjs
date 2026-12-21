"use strict";
const fs = require("node:fs");
const path = require("node:path");
const files = new Map();
function patch(file, edits) {
    const original = fs.readFileSync(file, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    let source = original.replaceAll("\r\n", "\n");
    for (const [from, to] of edits) {
        if (source.split(to).length === 2) continue;
        if (source.split(from).length !== 2) throw Error("Unexpected source in " + file + " near " + from.slice(0, 65) + ". No files changed.");
        source = source.replace(from, () => to);
    }
    const next = source.replaceAll("\n", eol);
    if (next !== original) files.set(file, { original, next });
}
function main() {
    if (process.argv.slice(2).some(x => x !== "--check")) throw Error("Run node install-portion-limits.cjs [--check] from pizza-cafe.");
    patch("backend/src/models/AddonGroup.ts", [
        ["    pricePaise: {", `    maxQuantity: {
        type: Number, default: null, min: 1,
        validate: {
            validator: (n: number | null) => n === null || (Number.isSafeInteger(n) && n >= 1),
            message: "Maximum portions must be a positive whole number.",
        },
    },
    pricePaise: {`]
    ]);
    patch("backend/src/controllers/addonGroup.controller.ts", [
        ["existing: Map<string, boolean>)", "existing: Map<string, boolean>, limits: Map<string, number | null>)"],
        ['"foodType", "pricePaise", "isActive"]', '"foodType", "pricePaise", "isActive", "maxQuantity"]'],
        ['pricePaise: integer(row.pricePaise, "pricePaise"),', `pricePaise: integer(row.pricePaise, "pricePaise"),
            // Omission preserves the previous limit. Explicit null clears it.
            maxQuantity: row.maxQuantity === undefined ? (id ? limits.get(id) ?? null : null)
                : row.maxQuantity === null ? null : integer(row.maxQuantity, "maxQuantity", 1),`],
        ["const existing = new Map<string, boolean>();", `const existing = new Map<string, boolean>();
                    const limits = new Map<string, number | null>();`],
        ["existing.set(String(option._id), option.isActive);", `existing.set(String(option._id), option.isActive);
                        limits.set(String(option._id), option.maxQuantity ?? null);`],
        ["parseOptions(input.options, existing)", "parseOptions(input.options, existing, limits)"]
    ]);
    patch("backend/src/services/outletAddon.service.ts", [
        ["        pricePaise: number;", "        pricePaise: number;\n        maxQuantity?: number | null;"],
        ["basePricePaise: option.pricePaise,", "basePricePaise: option.pricePaise,\n            maxQuantity: option.maxQuantity ?? null,"]
    ]);
    patch("backend/src/services/posMenu.service.ts", [
        ["return { optionId: o.optionId, name: o.name, foodType: o.foodType, pricePaise: o.pricePaise };", `if (o.maxQuantity != null && (!Number.isSafeInteger(o.maxQuantity) || o.maxQuantity < 1)) {
                    throw Error("Invalid add-on portion limit");
                }
                return {
                    optionId: o.optionId, name: o.name, foodType: o.foodType, pricePaise: o.pricePaise,
                    ...(o.maxQuantity != null && { maxQuantity: o.maxQuantity }),
                };`]
    ]);
    patch("frontend/types/addon.ts", [
        ["export type AddonOption = {", "export type AddonOption = {\n    maxQuantity?: number | null;"],
        ['Pick<AddonOption, "name" | "foodType" | "pricePaise">', 'Pick<AddonOption, "name" | "foodType" | "pricePaise" | "maxQuantity">'],
        ["export type EffectiveAddonOption = {", "export type EffectiveAddonOption = {\n    maxQuantity?: number | null;"]
    ]);
    patch("frontend/components/menu/AddonList.tsx", [
        ["type Row = { id?: string;", "type Row = { limit: string; id?: string;"],
        ['const blank = (): Row => ({ name: "",', 'const blank = (): Row => ({ limit: "", name: "",'],
        ['id: o._id, name: o.name, foodType: o.foodType, price:', 'id: o._id, name: o.name, limit: String(o.maxQuantity ?? ""), foodType: o.foodType, price:'],
        ['return { name, foodType: row.foodType, isActive: row.isActive, pricePaise };', `const raw = (row.limit ?? "").trim();
        const maxQuantity = raw ? Number(raw) : null;
        if (maxQuantity !== null && (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(maxQuantity) || maxQuantity < 1)) {
            throw Error("Enter a whole number of 1 or more for " + name + " or leave its limit blank.");
        }
        return { name, foodType: row.foodType, isActive: row.isActive, pricePaise, maxQuantity };`],
        ["Set minimum to 0 for optional groups.", "Minimum and maximum count distinct options. Each portion limit applies per item across all outlets. Leave it blank for unlimited portions. Set minimum to 0 for optional groups."],
        ['<div className="col-span-full flex items-center justify-between">', `<label className="col-span-full">Max portions per item
                                        <input className={field} inputMode="numeric" placeholder="Unlimited"
                                            aria-label={"Max portions per item for " + (row.name || "option " + (i + 1))}
                                            value={row.limit} onChange={e => change(i, { limit: e.target.value })} />
                                    </label>
                                    <div className="col-span-full flex items-center justify-between">`],
        ['{o.foodType.replace("_", "-")}</span>', `{o.foodType.replace("_", "-")}</span>
                        {o.maxQuantity != null && <span className="block text-xs text-muted">Max {o.maxQuantity} per item</span>}`]
    ]);
    patch("frontend/components/pos/menu.ts", [
        ["type Option = { optionId:", "type Option = { maxQuantity?: number | null; optionId:"],
        ["if (!Number.isSafeInteger(next) || next < 0 || !group.options.some(o => o.optionId === optionId)) return choices;", `const option = group.options.find(o => o.optionId === optionId);
    if (!option || !Number.isSafeInteger(next) || next < 0 ||
        (option.maxQuantity != null && next > option.maxQuantity)) return choices;`],
        ["g.options.every(o => o.optionId && validMoney(o.pricePaise))", `g.options.every(o => o.optionId && validMoney(o.pricePaise) &&
                    (o.maxQuantity == null || (Number.isSafeInteger(o.maxQuantity) && o.maxQuantity >= 1)))`],
        ["if (!Number.isSafeInteger(portions) || portions < 1) return null;", `if (!Number.isSafeInteger(portions) || portions < 1 ||
                (o.maxQuantity != null && portions > o.maxQuantity)) return null;`]
    ]);
    patch("frontend/components/pos/PosContent.tsx", [
        ["const locked = n === 0 && distinct >= g.maxSelections;", `const locked = n === 0 && distinct >= g.maxSelections;
                            const atLimit = o.maxQuantity != null && n >= o.maxQuantity;`],
        ['<small>{o.foodType.replace("_", "-")}</small>', `<small>{o.foodType.replace("_", "-")}</small>
                                        {o.maxQuantity != null && <small> · Max {o.maxQuantity} per item</small>}`],
        ['disabled={locked} aria-label={"More " + o.name}', 'disabled={locked || atLimit} aria-label={"More " + o.name}']
    ]);
    const testFile = "backend/tests/posMenu.test.ts";
    if (fs.existsSync(testFile) && fs.readFileSync(testFile, "utf8").includes("function menu(changes: Partial<PosRecords>")) {
        const start = 'test("Only sellable variants with local prices", () => {';
        patch(testFile, [[start, `test("A portion limit follows the option across outlets even when free", () => {
    const groups = [{ ...group, options: group.options.map(o => ({ ...o, maxQuantity: 2 })) }];
    for (const branch of [scope.outletId, id(99)]) {
        const choice = menu({ groups }, branch).products[0]?.addonGroups[0]?.options[0];
        assert.equal(choice?.maxQuantity, 2);
        assert.equal(choice?.pricePaise, branch === scope.outletId ? 0 : option.pricePaise);
    }
});
`+ start]]);
    }
    if (!files.size) return console.log("Portion limits are already installed.");
    console.log([...files.keys()].join("\n"));
    if (process.argv.includes("--check")) return console.log("Compatible. No files changed.");
    const backup = path.join("portion-backups", String(Date.now()));
    for (const [file, data] of files) {
        const dest = path.join(backup, file + ".bak");
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, data.original, { flag: "wx" });
    }
    console.log("Backup folder", backup);
    const written = [];
    try {
        for (const [file, data] of files) {
            if (fs.readFileSync(file, "utf8") !== data.original) throw Error(file + " changed during installation.");
            written.push(file);
            fs.writeFileSync(file, data.next);
        }
    } catch (error) {
        for (const file of written) fs.writeFileSync(file, files.get(file).original);
        throw error;
    }
    console.log("Installed. Restart both servers and reload Billing after saving limits.");
}
try { main() } catch (e) { console.error(e.message); process.exitCode = 1 }
