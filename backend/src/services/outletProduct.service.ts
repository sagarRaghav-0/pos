// Resolve one product from server-loaded records. This file does no I/O.
// The controller must use authenticated businessAccess for scope and fetch
// the matching setting (including disabled ones). Use null only if absent.
import type { Types } from "mongoose";

type Id = string | Types.ObjectId;

type Scope = {
    businessId: Id;
    outletId: Id;
};

type CategoryRecord = {
    _id: Id;
    businessId: Id;
    isActive: boolean;
};

type ProductRecord = {
    _id: Id;
    businessId: Id;
    categoryId: Id;
    name: string;
    isActive: boolean;
    variants: readonly {
        _id: Id;
        name: string;
        pricePaise: number;
        isActive: boolean;
    }[];
};

type Availability = {
    isAvailable: boolean;
    isOutOfStock: boolean;
};

type VariantOverride = Availability & {
    variantId: Id;
    pricePaise?: number | null;
};

type SettingRecord = Scope & Availability & {
    productId: Id;
    variantOverrides: readonly VariantOverride[];
};

export type OutletProductInput = {
    scope: Scope;
    product: ProductRecord;
    category: CategoryRecord;
    setting: SettingRecord | null;
};

export type SaleBlock =
    | "CATEGORY_INACTIVE"
    | "PRODUCT_INACTIVE"
    | "PRODUCT_UNAVAILABLE"
    | "PRODUCT_OUT_OF_STOCK"
    | "VARIANT_INACTIVE"
    | "VARIANT_UNAVAILABLE"
    | "VARIANT_OUT_OF_STOCK"
    | "NO_SELLABLE_VARIANTS";

function id(value: Id): string {
    const text = String(value);
    if (!/^[0-9a-f]{24}$/i.test(text)) {
        throw new Error("Invalid catalogue ID.");
    }
    return text.toLowerCase();
}

function checkPrice(value: number): number {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error("Invalid price in paise.");
    }
    return value;
}

function productBlock(
    category: CategoryRecord,
    product: ProductRecord,
    setting: SettingRecord | null
): SaleBlock | null {
    if (category.isActive !== true) return "CATEGORY_INACTIVE";
    if (product.isActive !== true) return "PRODUCT_INACTIVE";
    if (setting === null) return null;
    if (setting.isAvailable !== true) return "PRODUCT_UNAVAILABLE";
    if (setting.isOutOfStock !== false) return "PRODUCT_OUT_OF_STOCK";
    return null;
}

function variantBlock(
    active: boolean,
    override: VariantOverride | undefined
): SaleBlock | null {
    if (active !== true) return "VARIANT_INACTIVE";
    if (!override) return null;
    if (override.isAvailable !== true) return "VARIANT_UNAVAILABLE";
    if (override.isOutOfStock !== false) return "VARIANT_OUT_OF_STOCK";
    return null;
}

// Management receives all variants and reasons. POS must require canSell
// on the chosen variant and recalculate from current records at checkout.
export function resolveOutletProduct({
    scope, product, category, setting,
}: OutletProductInput) {
    const businessId = id(scope.businessId);
    const outletId = id(scope.outletId);
    const productId = id(product._id);
    const categoryId = id(product.categoryId);

    if (
        id(product.businessId) !== businessId ||
        id(category.businessId) !== businessId ||
        id(category._id) !== categoryId
    ) {
        throw new Error("Product or category does not match the business catalogue.");
    }

    const overrides = new Map<string, VariantOverride>();
    if (setting !== null) {
        if (
            id(setting.businessId) !== businessId ||
            id(setting.outletId) !== outletId ||
            id(setting.productId) !== productId
        ) {
            throw new Error("Setting does not match the business, outlet or product.");
        }
        for (const row of setting.variantOverrides) {
            const key = id(row.variantId);
            if (overrides.has(key)) throw new Error("Duplicate variant override.");
            overrides.set(key, row);
        }
    }

    const blocked = productBlock(category, product, setting);
    let minPricePaise: number | null = null;
    let maxPricePaise: number | null = null;
    const seen = new Set<string>();

    // Start from central variants so a removed size can never reappear
    // because of an old override. Reject unknown IDs when writing settings.
    const variants = product.variants.map((variant) => {
        const variantId = id(variant._id);
        if (seen.has(variantId)) throw new Error("Duplicate product variant ID.");
        seen.add(variantId);

        const local = overrides.get(variantId);
        const basePricePaise = checkPrice(variant.pricePaise);
        const overridePricePaise = local?.pricePaise ?? null;
        const pricePaise = checkPrice(overridePricePaise ?? basePricePaise);
        const reason = blocked ?? variantBlock(variant.isActive, local);

        if (reason === null) {
            minPricePaise = Math.min(minPricePaise ?? pricePaise, pricePaise);
            maxPricePaise = Math.max(maxPricePaise ?? pricePaise, pricePaise);
        }

        return {
            variantId,
            name: variant.name,
            basePricePaise,
            overridePricePaise,
            pricePaise,
            canSell: reason === null,
            reason,
        };
    });

    const canSell = variants.some((variant) => variant.canSell);
    const reason: SaleBlock | null =
        blocked ?? (canSell ? null : "NO_SELLABLE_VARIANTS");

    return {
        businessId,
        outletId,
        productId,
        categoryId,
        name: product.name,
        canSell,
        reason,
        minPricePaise,
        maxPricePaise,
        variants,
    };
}

export type ResolvedOutletProduct = ReturnType<typeof resolveOutletProduct>;
