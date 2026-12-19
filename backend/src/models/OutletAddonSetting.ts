import mongoose, { Schema } from "mongoose";

// These flags only restrict sales. They never reactivate an inactive
// group or option. Restocking is manual.
const availabilityFields = {
    isAvailable: {
        type: Boolean,
        required: true,
        default: true,
    },
    isOutOfStock: {
        type: Boolean,
        required: true,
        default: false,
    },
};

const optionOverrideSchema = new Schema(
    {
        // Points to AddonGroup.options[]._id, not a separate collection.
        optionId: {
            type: Schema.Types.ObjectId,
            required: true,
        },

        // Missing or null inherits the current base price. Zero is valid.
        pricePaise: {
            type: Number,
            default: null,
            min: 0,
            validate: {
                validator: (value: number | null) =>
                    value === null || (Number.isSafeInteger(value) && value >= 0),
                message: "Override price must be a non-negative whole number of paise.",
            },
        },

        ...availabilityFields,
    },
    { _id: false }
);

function uniqueOptionIds(value: unknown): boolean {
    if (!Array.isArray(value)) return false;

    const ids = new Set<string>();
    for (const row of value) {
        if (!row?.optionId) return false;
        const id = String(row.optionId).toLowerCase();
        if (ids.has(id)) return false;
        ids.add(id);
    }
    return true;
}

// One setting applies wherever this group is used in the outlet.
// Before saving, verify that both records belong to the authorized
// business and each optionId belongs to the selected AddonGroup.
// Use document.save() for version checks and full-array validation.
const outletAddonSettingSchema = new Schema(
    {
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
            immutable: true,
        },
        outletId: {
            type: Schema.Types.ObjectId,
            ref: "Outlet",
            required: true,
            immutable: true,
        },
        addonGroupId: {
            type: Schema.Types.ObjectId,
            ref: "AddonGroup",
            required: true,
            immutable: true,
        },

        ...availabilityFields,

        // Omit options that have no local changes.
        optionOverrides: {
            type: [optionOverrideSchema],
            default: () => [],
            required: true,
            validate: {
                validator: uniqueOptionIds,
                message: "Each option can have only one override per outlet.",
            },
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

// Also supports listing the settings for a business and outlet.
outletAddonSettingSchema.index(
    { businessId: 1, outletId: 1, addonGroupId: 1 },
    { unique: true }
);

export const OutletAddonSetting = mongoose.model(
    "OutletAddonSetting",
    outletAddonSettingSchema
);
