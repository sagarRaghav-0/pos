import { discountAllowed, type Rules } from "./billingRules";

type Catalog = { products: {
    productId: string; name: string; categoryId?: string;
    variants: { variantId: string; name: string; pricePaise: number }[];
    addonGroups: { addonGroupId: string; name: string; minSelections: number; maxSelections: number;
        options: { optionId: string; name: string; pricePaise: number; maxQuantity?: number | null }[] }[];
}[] };
export class BillError extends Error {}
function check(ok: unknown, message: string): asserts ok {
    if (!ok) throw new BillError(message);
}
function object(v: unknown, keys?: string[]) {
    check(v && typeof v === "object" && !Array.isArray(v), "Invalid order data.");
    if (keys) check(Object.keys(v).every(k => keys.includes(k)), "Unexpected order field.");
    return v as Record<string, unknown>;
}
function integer(n: unknown, min = 0) {
    check(typeof n === "number" && Number.isSafeInteger(n) && n >= min, "Invalid quantity or amount.");
    return n;
}
function text(v: unknown, max: number) {
    check(typeof v === "string" && v.length <= max, "Check the order details.");
    return v.trim();
}
function ratio(n: number, rate: number, denominator = 10000) {
    return Number((BigInt(n) * BigInt(rate) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
}
export function quote(raw: unknown, menu: Catalog, rules: Rules) {
    const data = object(raw, ["mode","table","name","phone","address","fee","lines","discountMode","discount","version"]);
    const mode = data.mode;
    check(mode === "Dine-in" || mode === "Takeaway" || mode === "Home delivery", "Choose an order type.");
    check(data.version === rules.version, "Business rules changed. Reload billing settings.");
    const table = mode === "Dine-in" ? text(data.table,24) : "";
    const name = mode !== "Dine-in" ? text(data.name,100) : "";
    const phone = mode !== "Dine-in" ? text(data.phone,24) : "";
    const address = mode === "Home delivery" ? text(data.address,400) : "";
    const deliveryPaise = integer(data.fee);
    check(mode !== "Dine-in" || table, "Enter the table number.");
    check(mode !== "Home delivery" || (name && phone && address), "Enter a name, phone and delivery address.");
    check(!phone || /^\+?[0-9 ()-]+$/.test(phone) && /^[0-9]{7,15}$/.test(phone.replace(/\D/g,"")), "Check the phone number.");
    check(mode === "Home delivery" || deliveryPaise === 0, "Delivery charge only applies to home delivery.");
    check(Array.isArray(data.lines) && data.lines.length, "Add an item first.");
    let subtotal = 0;
    const lines = data.lines.map((rawLine: unknown) => {
        const line = object(rawLine, ["productId","variantId","quantity","choices"]);
        const p = menu.products.find(x => x.productId === line.productId);
        check(p, "Product unavailable. Check the outlet menu.");
        const variant = p.variants.find(x => x.variantId === line.variantId);
        check(variant, "Size unavailable for " + p.name + ".");
        const quantity = integer(line.quantity,1);
        const choices = object(line.choices, p.addonGroups.map(g => g.addonGroupId));
        let unitPaise = integer(variant.pricePaise);
        const extras: { groupId: string; group: string; optionId: string; name: string; portions: number; pricePaise: number }[] = [];
        for (const g of p.addonGroups) {
            const selected = object(choices[g.addonGroupId] === undefined ? {} : choices[g.addonGroupId], g.options.map(o => o.optionId));
            const count = Object.keys(selected).length;
            check(count >= g.minSelections && count <= g.maxSelections, "Check selections for " + g.name + ".");
            for (const o of g.options) {
                if (!Object.prototype.hasOwnProperty.call(selected,o.optionId)) continue;
                const portions = integer(selected[o.optionId],1);
                check(o.maxQuantity == null || portions <= o.maxQuantity, "Too many portions of " + o.name + ".");
                unitPaise = integer(unitPaise + portions * integer(o.pricePaise));
                extras.push({groupId:g.addonGroupId,group:g.name,optionId:o.optionId,name:o.name,portions,pricePaise:o.pricePaise});
            }
        }
        const linePaise = integer(unitPaise * quantity);
        subtotal = integer(subtotal + linePaise);
        return { productId:p.productId, name:p.name, variant, quantity, extras, unitPaise, linePaise };
    });
    const kind = data.discountMode;
    const value = integer(data.discount);
    check((kind === "Percent" || kind === "Fixed") && discountAllowed(subtotal,kind,value,rules), "Discount exceeds the business limit.");
    const amounts=calculateAmounts(subtotal,kind,value,deliveryPaise,rules);
    return { mode, table, name, phone, address, lines, currency:"INR", rules, discountMode:kind as "Percent"|"Fixed", discountInput:value,
        deliveryPaise,...amounts };
}

export function calculateAmounts(subtotal:number, kind:"Percent"|"Fixed", value:number, deliveryPaise:number, rules:Rules){
    integer(subtotal);
    check(discountAllowed(subtotal,kind,value,rules),"Discount exceeds the business limit.");
    const discount = kind === "Fixed" ? value : ratio(subtotal,value);
    const net = subtotal - discount;
    const tax = ratio(net, rules.taxBps, rules.taxMode === "Included" ? 10000 + rules.taxBps : 10000);
    const payable = integer(net + deliveryPaise + (rules.taxMode === "Added" ? tax : 0));
    return {subtotal,discount,tax,payable};
}
