export type Variant = { variantId: string; name: string; pricePaise: number };
type Option = { maxQuantity?: number | null; optionId: string; name: string; foodType: string; pricePaise: number };
export type Group = {
    addonGroupId: string; name: string; minSelections: number; maxSelections: number; options: Option[];
};
export type Product = {
    productId: string; categoryId: string; name: string; description: string; imageUrl: string | null;
    foodType: string; variants: Variant[]; addonGroups: Group[];
};
export type Menu = {
    outletId: string; currency: "INR"; categories: { categoryId: string; name: string }[]; products: Product[];
};
// Group limits count distinct options. Each value is portions per product.
export type Choices = Record<string, Record<string, number>>;

export function changePortion(choices: Choices, group: Group, optionId: string, delta: number): Choices {
    const current = choices[group.addonGroupId] ?? {};
    const next = (current[optionId] ?? 0) + delta;
    const option = group.options.find(o => o.optionId === optionId);
    if (!option || !Number.isSafeInteger(next) || next < 0 ||
        (option.maxQuantity != null && next > option.maxQuantity)) return choices;
    if (!current[optionId] && next && Object.keys(current).length >= group.maxSelections) return choices;
    const counts = { ...current };
    if (next === 0) delete counts[optionId];
    else counts[optionId] = next;
    return { ...choices, [group.addonGroupId]: counts };
}
export type Line = { productId: string; variantId: string; choices: Choices; key: string; name: string; detail: string; unit: number; quantity: number };
const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const money = (paise: number) => format.format(paise / 100);
const validMoney = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function readMenu(raw: unknown, outletId: string): Menu {
    const response = raw as { success: boolean; count: number; data: Menu };
    const data = response?.data;
    if (response?.success !== true || data?.outletId !== outletId || data.currency !== "INR" ||
        !Array.isArray(data.categories) || !Array.isArray(data.products) || data.products.length !== response.count) {
        throw Error("Unexpected menu response. Check the outlet and try again.");
    }
    const categories = new Set(data.categories.map(c => c.categoryId));
    for (const p of data.products) {
        if (!categories.has(p.categoryId) || !p.name || !p.productId || !Array.isArray(p.variants) || !p.variants.length ||
            !p.variants.every(v => v.variantId && validMoney(v.pricePaise)) || !Array.isArray(p.addonGroups) ||
            !p.addonGroups.every(g => g.addonGroupId && Array.isArray(g.options) &&
                Number.isInteger(g.minSelections) && Number.isInteger(g.maxSelections) &&
                g.minSelections >= 0 && g.maxSelections >= g.minSelections && g.maxSelections <= g.options.length &&
                g.options.every(o => o.optionId && validMoney(o.pricePaise) &&
                    (o.maxQuantity == null || (Number.isSafeInteger(o.maxQuantity) && o.maxQuantity >= 1))))) {
            throw Error("Incomplete product data. Check the menu and retry.");
        }
    }
    return data;
}

export async function loadMenu(outletId: string, getToken: () => Promise<string | null>, signal: AbortSignal) {
    const base = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
    if (!base || !/^[a-f0-9]{24}$/i.test(outletId)) throw Error("Check the API URL and selected outlet.");
    const token = await getToken();
    if (!token) throw Error("Please sign in again.");
    const response = await fetch(base + "/api/outlets/" + outletId + "/pos/menu", {
        signal, cache: "no-store", headers: { Authorization: "Bearer " + token },
    });
    if (response.status === 401) throw Error("Please sign in again.");
    if (response.status === 403) throw Error("You don’t have billing access at this outlet.");
    if (!response.ok) throw Error("Could not load the POS menu (HTTP " + response.status + ").");
    const raw: unknown = await response.json().catch(() => null);
    return readMenu(raw, outletId);
}

// Rebuild the price from the menu in paise. Checkout still requires server validation.
export function makeLine(p: Product, variantId: string, choices: Choices): Line | null {
    const variant = p.variants.find(v => v.variantId === variantId);
    if (!variant) return null;
    const parts = [variant.name];
    let unit = variant.pricePaise;
    const ids: [string, string, number][] = [];
    if (Object.keys(choices).some(id => !p.addonGroups.some(g => g.addonGroupId === id))) return null;
    for (const g of p.addonGroups) {
        const picked = choices[g.addonGroupId] ?? {};
        const selected = g.options.filter(o => Object.prototype.hasOwnProperty.call(picked, o.optionId));
        if (selected.length !== Object.keys(picked).length ||
            selected.length < g.minSelections || selected.length > g.maxSelections) return null;
        for (const o of selected) {
            const portions = picked[o.optionId] ?? 0;
            if (!Number.isSafeInteger(portions) || portions < 1 ||
                (o.maxQuantity != null && portions > o.maxQuantity)) return null;
            unit += o.pricePaise * portions;
            parts.push(portions === 1 ? o.name : o.name + " ×" + portions);
            ids.push([g.addonGroupId, o.optionId, portions]);
        }
    }
    if (!validMoney(unit)) return null;
    return { productId: p.productId, variantId, choices, key: JSON.stringify([p.productId, variantId, ids]), name: p.name, detail: parts.join(" · "), unit, quantity: 1 };
}
export function addLine(cart: Line[], item: Line) {
    return cart.some(row => row.key === item.key)
        ? cart.map(row => row.key === item.key ? { ...row, quantity: row.quantity + item.quantity } : row)
        : [...cart, item];
}
export function total(cart: Line[]) {
    return cart.reduce((sum, item) => sum + item.unit * item.quantity, 0);
}

// Editing one item leaves the rest on the original configuration.
export function editLine(cart: Line[], original: Line, next: Line, single: boolean): Line[] {
    const index = cart.findIndex(row => row.key === original.key);
    if (index < 0 || original.productId !== next.productId || !Number.isSafeInteger(next.quantity) || next.quantity < 1) return cart;
    const split = single && original.quantity > 1;
    const replacement = { ...next, quantity: split ? 1 : next.quantity };
    if (split && original.key === next.key) return cart;
    const result = cart.slice();
    result.splice(index, 1);
    if (split) result.splice(index, 0, { ...original, quantity: original.quantity - 1 });
    if (result.some(row => row.key === next.key)) return addLine(result, replacement);
    result.splice(index + Number(split), 0, replacement);
    return result;
}
