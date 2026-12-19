import mongoose, { Schema } from "mongoose";

// These flags only restrict sales. They never reactivate an inactive
// business category, product or variant. Restocking is manual.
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

const variantOverrideSchema = new Schema(
    {
        // Points to Product.variants[]._id, not a separate collection.
        variantId: {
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
                    value === null || Number.isSafeInteger(value),
                message: "Override price must be a whole number of paise.",
            },
        },

        ...availabilityFields,
    },
    { _id: false }
);

function uniqueVariantIds(value: unknown): boolean {
    if (!Array.isArray(value)) return false;

    const ids = new Set<string>();
    for (const row of value) {
        if (!row?.variantId) return false;
        const id = String(row.variantId).toLowerCase();
        if (ids.has(id)) return false;
        ids.add(id);
    }
    return true;
}

// Create a document only when an outlet needs a local setting.
const outletProductSettingSchema = new Schema(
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
        productId: {
            type: Schema.Types.ObjectId,
            ref: "Product",
            required: true,
            immutable: true,
        },

        ...availabilityFields,

        // Omit variants that have no local changes.
        variantOverrides: {
            type: [variantOverrideSchema],
            default: () => [],
            required: true,
            validate: {
                validator: uniqueVariantIds,
                message: "Each variant can have only one override per outlet.",
            },
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

// Also supports listing the settings for a business and outlet.
outletProductSettingSchema.index(
    { businessId: 1, outletId: 1, productId: 1 },
    { unique: true }
);

export const OutletProductSetting = mongoose.model(
    "OutletProductSetting",
    outletProductSettingSchema
);
