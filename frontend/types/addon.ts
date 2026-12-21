// API types for /api/outlets/:outletId/addon-groups.
// IDs and dates are JSON strings. Prices are whole paise.

export type AddonFoodType = "VEG" | "NON_VEG" | "EGG";

export type AddonOption = {
    maxQuantity?: number | null;
    _id: string;
    name: string;
    foodType: AddonFoodType;
    pricePaise: number;
    isActive: boolean;
};

export type AddonGroup = {
    _id: string;
    businessId: string;
    name: string;
    minSelections: number;
    maxSelections: number;
    isActive: boolean;
    options: AddonOption[];
    __v: number;
    createdAt: string;
    updatedAt: string;
};

export type CreateAddonOptionInput = Pick<AddonOption, "name" | "foodType" | "pricePaise" | "maxQuantity"> & {
    isActive?: boolean;
    _id?: never;
};

export type CreateAddonGroupInput = {
    name: string;
    minSelections?: number;
    maxSelections?: number;
    options: CreateAddonOptionInput[];
};

// Retain _id for every existing option, including inactive ones.
export type EditAddonOptionInput = Omit<CreateAddonOptionInput, "_id"> & {
    _id?: string;
};

export type UpdateAddonGroupInput = {
    __v: number;
    // Send at least one change. When provided, options replaces the entire list.
    name?: string;
    minSelections?: number;
    maxSelections?: number;
    options?: EditAddonOptionInput[];
};

export type AddonGroupStatusInput = { __v: number };

export type AddonGroupQueryOptions = {
    includeInactive?: boolean;
    signal?: AbortSignal;
};

type Success<T> = { success: true; data: T };

export type AddonGroupListResponse = Success<AddonGroup[]> & { count: number };
export type AddonGroupResponse = Success<AddonGroup> & { message?: string };

// GET and PATCH /:addonGroupId/products
export type AddonAssignmentProduct = {
    _id: string;
    name: string;
    categoryId: string;
    isActive: boolean;
    addonGroupIds: string[];
    assigned: boolean;
    __v: number;
};

export type AddonAssignmentsResponse = Success<{
    group: Pick<AddonGroup, "_id" | "name" | "isActive" | "__v">;
    products: AddonAssignmentProduct[];
}>;

export type UpdateAddonAssignmentsInput = {
    groupVersion: number;
    products: Array<{
        productId: string;
        __v: number; // Current product version.
        assigned: boolean;
    }>;
};

export type UpdateAddonAssignmentsResponse = Success<{
    groupId: string;
    changed: string[]; // Product IDs. Empty when already up to date.
}>;

// GET and PUT /:addonGroupId/outlet-settings
type Availability = {
    isAvailable: boolean;
    isOutOfStock: boolean;
};

export type AddonOptionOverride = Availability & {
    optionId: string;
    pricePaise: number | null; // null inherits the central price. 0 means free.
};

// PUT sends this complete object. Preserve other overrides when editing one row.
export type OutletAddonSettings = Availability & {
    groupVersion: number;
    settingsVersion: number | null; // null before first save. 0 is a saved version.
    optionOverrides: AddonOptionOverride[];
};

export type AddonGroupBlockReason =
    | "GROUP_INACTIVE"
    | "GROUP_UNAVAILABLE"
    | "GROUP_OUT_OF_STOCK"
    | "MINIMUM_UNMET"
    | "NO_AVAILABLE_OPTIONS";

export type AddonOptionBlockReason =
    | AddonGroupBlockReason
    | "OPTION_INACTIVE"
    | "OPTION_UNAVAILABLE"
    | "OPTION_OUT_OF_STOCK";

export type EffectiveAddonOption = {
    maxQuantity?: number | null;
    optionId: string;
    name: string;
    foodType: AddonFoodType;
    basePricePaise: number;
    overridePricePaise: number | null;
    pricePaise: number;
    canSelect: boolean;
    reason: AddonOptionBlockReason | null;
};

export type EffectiveOutletAddon = {
    businessId: string;
    outletId: string;
    addonGroupId: string;
    name: string;
    minSelections: number;
    maxSelections: number;
    availableCount: number;
    canSelect: boolean;
    reason: AddonGroupBlockReason | null;
    // A blocked optional group can be skipped. Product sale checks still apply.
    blocksProduct: boolean;
    options: EffectiveAddonOption[];
};

export type OutletAddonData = {
    settings: OutletAddonSettings;
    effective: EffectiveOutletAddon;
};

export type OutletAddonResponse = Success<OutletAddonData>;
