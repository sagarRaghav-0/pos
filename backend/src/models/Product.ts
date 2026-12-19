import mongoose, { Schema } from "mongoose";

const productVariantSchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 1,
        maxlength: 50,
    },
    pricePaise: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Price must be a valid integer in paise.",
        },
    },
    isActive: {
        type: Boolean,
        default: true,
        required: true,
    },
});

// IDs are cast to ObjectIds by Mongoose before validation.
// Comparing their string values catches distinct objects with the same ID.
function uniqueAddonGroupIds(value: unknown): boolean {
    if (!Array.isArray(value)) return false;

    const seen = new Set<string>();
    for (const id of value) {
        if (!(id instanceof mongoose.Types.ObjectId)) return false;
        const key = id.toHexString();
        if (seen.has(key)) return false;
        seen.add(key);
    }
    return true;
}

const productSchema = new Schema(
    {
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
            immutable: true,
        },
        categoryId: {
            type: Schema.Types.ObjectId,
            ref: "Category",
            required: true,
        },

        // Ordered groups shared by all sizes of this product.
        // The assignment service must verify every group belongs to
        // the authorized business before replacing this array and saving.
        // Scope group reads by businessId too. A ref alone cannot do that.
        addonGroupIds: {
            type: [{ type: Schema.Types.ObjectId, ref: "AddonGroup" }],
            default: () => [],
            required: true,
            castNonArrays: false,
            validate: {
                validator: uniqueAddonGroupIds,
                message: "Provide a list of distinct add-on group IDs.",
            },
        },

        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100,
        },
        description: {
            type: String,
            trim: true,
            maxlength: 500,
            default: "",
        },
        imageUrl: {
            type: String,
            trim: true,
            maxlength: 2048,
            default: "",
        },
        imagePublicId: {
            type: String,
            trim: true,
            maxlength: 255,
            default: "",
        },
        foodType: {
            type: String,
            enum: ["VEG", "NON_VEG", "EGG"],
            required: true,
        },
        variants: {
            type: [productVariantSchema],
            required: true,
            validate: [
                {
                    validator: (variants: unknown[]) =>
                        Array.isArray(variants) && variants.length > 0,
                    message: "At least one product variant is required.",
                },
                {
                    validator: (variants: { name: string }[]) => {
                        if (!Array.isArray(variants)) return false;
                        const names = variants.map(
                            (variant) => variant?.name?.trim().toLowerCase()
                        );
                        return names.every(Boolean) &&
                            new Set(names).size === names.length;
                    },
                    message: "Variant names must be unique.",
                },
            ],
        },
        preparationTime: {
            type: Number,
            min: 0,
            default: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Preparation time must be a whole number.",
            },
        },
        displayOrder: {
            type: Number,
            min: 0,
            default: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Display order must be a whole number.",
            },
        },
        isActive: {
            type: Boolean,
            required: true,
            default: true,
        },
    },
    {
        timestamps: true,
        optimisticConcurrency: true,
    }
);

productSchema.index(
    { businessId: 1, categoryId: 1, name: 1 },
    { unique: true, collation: { locale: "en", strength: 2 } }
);

productSchema.index({
    businessId: 1,
    categoryId: 1,
    isActive: 1,
    displayOrder: 1,
});

productSchema.index({
    businessId: 1,
    isActive: 1,
    displayOrder: 1,
});

export const Product = mongoose.model("Product", productSchema);
