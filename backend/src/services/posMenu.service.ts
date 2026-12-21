import { resolveOutletAddon } from "./outletAddon.service";
import { resolveOutletProduct, type OutletProductInput } from "./outletProduct.service";

type Scope = OutletProductInput["scope"];
type Id = Scope["businessId"];
type Flags = { isAvailable: boolean; isOutOfStock: boolean };
type LocalAddon = Scope & Flags & {
    addonGroupId: Id;
    optionOverrides: readonly (Flags & { optionId: Id; pricePaise?: number | null })[];
};
export type PosRecords = {
    categories: readonly (OutletProductInput["category"] & { name: string })[];
    products: readonly (OutletProductInput["product"] & {
        addonGroupIds?: readonly Id[] | null;
        imageUrl?: string | null;
        foodType: string;
        description?: string | null;
        preparationTime?: number | null;
    })[];
    productSettings: readonly NonNullable<OutletProductInput["setting"]>[];
    groups: readonly (Parameters<typeof resolveOutletAddon>[0] & { businessId: Id })[];
    addonSettings: readonly LocalAddon[];
};

function index<T>(rows: readonly T[], key: (row: T) => unknown) {
    const map = new Map<string, T>();
    for (const row of rows) {
        const id = String(key(row));
        if (map.has(id)) throw Error("Duplicate menu record");
        map.set(id, row);
    }
    return map;
}

// A read-only sales projection. Checkout must revalidate selections and prices.
export function buildPosMenu(scope: Scope, records: PosRecords) {
    const businessId = String(scope.businessId);
    const outletId = String(scope.outletId);
    function own(row: { businessId: Id }) {
        return String(row.businessId) === businessId;
    }
    function here(row: Scope) {
        return own(row) && String(row.outletId) === outletId;
    }
    const categories = index(records.categories.filter(c => own(c) && c.isActive), c => c._id);
    const settings = index(records.productSettings.filter(here), s => s.productId);
    const overrides = index(records.addonSettings.filter(here), s => s.addonGroupId);
    const groups = new Map<string, ReturnType<typeof resolveOutletAddon>>();
    for (const group of records.groups.filter(own)) {
        const id = String(group._id);
        const local = overrides.get(id);
        const resolved = resolveOutletAddon(group, {
            isAvailable: local?.isAvailable ?? true,
            isOutOfStock: local?.isOutOfStock ?? false,
            optionOverrides: (local?.optionOverrides ?? []).map(o => ({
                optionId: String(o.optionId), pricePaise: o.pricePaise ?? null,
                isAvailable: o.isAvailable, isOutOfStock: o.isOutOfStock,
            })),
        });
        groups.set(id, resolved);
    }

    const used = new Set<string>();
    const products = records.products.filter(own).flatMap(product => {
        const category = categories.get(String(product.categoryId));
        if (!category || !product.isActive) return [];
        const sale = resolveOutletProduct({
            scope, category, product, setting: settings.get(String(product._id)) ?? null,
        });
        if (!sale.canSell) return [];
        const addonGroups = [];
        for (const groupId of product.addonGroupIds ?? []) {
            const group = groups.get(String(groupId));
            // A missing reference could be required. Never silently bypass it.
            if (!group || group.blocksProduct) return [];
            if (!group.canSelect) continue;
            const options = group.options.filter(o => o.canSelect).map(o => {
                if (!Number.isSafeInteger(o.pricePaise) || o.pricePaise < 0) throw Error("Invalid add-on price");
                if (o.maxQuantity != null && (!Number.isSafeInteger(o.maxQuantity) || o.maxQuantity < 1)) {
                    throw Error("Invalid add-on portion limit");
                }
                return {
                    optionId: o.optionId, name: o.name, foodType: o.foodType, pricePaise: o.pricePaise,
                    ...(o.maxQuantity != null && { maxQuantity: o.maxQuantity }),
                };
            });
            addonGroups.push({
                addonGroupId: group.addonGroupId, name: group.name, minSelections: group.minSelections,
                maxSelections: Math.min(group.maxSelections, options.length), options,
            });
        }
        used.add(sale.categoryId);
        return [{
            productId: sale.productId, categoryId: sale.categoryId, name: sale.name,
            foodType: product.foodType, imageUrl: product.imageUrl || null,
            description: product.description ?? "", preparationTime: product.preparationTime ?? null,
            variants: sale.variants.filter(v => v.canSell).map(v => ({
                variantId: v.variantId, name: v.name, pricePaise: v.pricePaise,
            })),
            addonGroups,
        }];
    });
    return {
        outletId, currency: "INR" as const,
        categories: [...categories].filter(([id]) => used.has(id))
            .map(([categoryId, c]) => ({ categoryId, name: c.name })),
        products,
    };
}
