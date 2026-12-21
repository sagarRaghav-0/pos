type Flags = { isAvailable: boolean; isOutOfStock: boolean };
type Group = {
    _id: unknown;
    name: string;
    isActive: boolean;
    minSelections: number;
    maxSelections: number;
    options: ReadonlyArray<{
        _id: unknown;
        name: string;
        pricePaise: number;
        maxQuantity?: number | null;
        foodType: string;
        isActive: boolean;
    }>;
};
type Settings = Flags & {
    optionOverrides: ReadonlyArray<Flags & { optionId: string; pricePaise: number | null }>;
};

// Resolve one group independently. Product/category/variant checks still apply at sale time.
// An unavailable optional group can be skipped. A required group must meet its minimum.
export function resolveOutletAddon(group: Group, settings: Settings) {
    const overrides = new Map(settings.optionOverrides.map(row => [row.optionId, row] as const));
    const blocked = !group.isActive ? "GROUP_INACTIVE"
        : !settings.isAvailable ? "GROUP_UNAVAILABLE"
            : settings.isOutOfStock ? "GROUP_OUT_OF_STOCK" : null;

    const rows = group.options.map(option => {
        const optionId = String(option._id);
        const local = overrides.get(optionId);
        const overridePricePaise = local?.pricePaise ?? null;
        const reason = blocked ?? (!option.isActive ? "OPTION_INACTIVE"
            : local?.isAvailable === false ? "OPTION_UNAVAILABLE"
                : local?.isOutOfStock ? "OPTION_OUT_OF_STOCK" : null);
        return {
            optionId, name: option.name, foodType: option.foodType,
            basePricePaise: option.pricePaise,
            maxQuantity: option.maxQuantity ?? null,
            overridePricePaise,
            pricePaise: overridePricePaise ?? option.pricePaise,
            reason,
        };
    });

    const availableCount = rows.filter(row => row.reason === null).length;
    const reason = blocked ?? (availableCount < group.minSelections ? "MINIMUM_UNMET"
        : availableCount === 0 ? "NO_AVAILABLE_OPTIONS" : null);
    return {
        addonGroupId: String(group._id), name: group.name,
        minSelections: group.minSelections, maxSelections: group.maxSelections,
        availableCount, canSelect: reason === null, reason,
        blocksProduct: group.minSelections > 0 && reason !== null,
        options: rows.map(row => ({
            ...row,
            reason: row.reason ?? reason,
            canSelect: !row.reason && !reason,
        })),
    };
}
