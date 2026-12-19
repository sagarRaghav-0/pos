// Reasons why a product or variant cannot be sold

export type SaleBlock =
    | "CATEGORY_INACTIVE"
    | "PRODUCT_INACTIVE"
    | "PRODUCT_UNAVAILABLE"
    | "PRODUCT_OUT_OF_STOCK"
    | "VARIANT_INACTIVE"
    | "VARIANT_UNAVAILABLE"
    | "VARIANT_OUT_OF_STOCK"
    | "NO_SELLABLE_VARIANTS";

// Shared availability settings

type Availability = {
    isAvailable: boolean;
    isOutOfStock: boolean;
};

// Individual variant override

export type VariantOverride = Availability & {
    variantId: string;

    // null inherits the central price
    // Zero is a valid price

    pricePaise: number | null;
};

// Editable outlet settings
// Also used as the PUT request body

export type OutletProductSettings = Availability & {
    productVersion: number;

    // null until first save
    // Version 0 is an existing record

    settingsVersion: number | null;

    variantOverrides: VariantOverride[];
};

// Calculated variant information

export type EffectiveVariant = {
    variantId: string;
    name: string;

    basePricePaise: number;
    overridePricePaise: number | null;
    pricePaise: number;

    canSell: boolean;
    reason: SaleBlock | null;
};

// Calculated outlet product information

export type EffectiveOutletProduct = {
    businessId: string;
    outletId: string;
    productId: string;
    categoryId: string;

    name: string;

    canSell: boolean;
    reason: SaleBlock | null;

    // Both are null when no variant can be sold

    minPricePaise: number | null;
    maxPricePaise: number | null;

    variants: EffectiveVariant[];
};

// Combined settings and calculated information

export type OutletProductData = {
    settings: OutletProductSettings;
    effective: EffectiveOutletProduct;
};

// Successful API response

export type OutletProductResponse = {
    success: true;
    data: OutletProductData;
};