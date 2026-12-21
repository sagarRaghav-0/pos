import mongoose, { Schema } from "mongoose";

// Keep each option's generated _id stable when editing. Outlet overrides
// and product selections will reference this ID, even after a rename.
const addonOptionSchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80,
    },
    maxQuantity: {
        type: Number, default: null, min: 1,
        validate: {
            validator: (n: number | null) => n === null || (Number.isSafeInteger(n) && n >= 1),
            message: "Maximum portions must be a positive whole number.",
        },
    },
    pricePaise: {
        type: Number,
        required: true,
        min: 0,
        validate: {
            validator: Number.isSafeInteger,
            message: "Add-on price must be a whole number of paise.",
        },
    },
    foodType: {
        type: String,
        required: true,
        enum: ["VEG", "NON_VEG", "EGG"],
    },
    isActive: {
        type: Boolean,
        required: true,
        default: true,
    },
});

// Shared across products in one business. Array order is display order.
// Each selection is a distinct option. Zero minimum means optional.
const addonGroupSchema = new Schema(
    {
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
            immutable: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },
        minSelections: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
            validate: {
                validator: Number.isSafeInteger,
                message: "Minimum selections must be a whole number.",
            },
        },
        maxSelections: {
            type: Number,
            required: true,
            default: 1,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Maximum selections must be a whole number.",
            },
        },
        options: {
            type: [addonOptionSchema],
            required: true,
            default: () => [],
        },
        isActive: {
            type: Boolean,
            required: true,
            default: true,
        },
    },
    { timestamps: true, optimisticConcurrency: true }
);

// Use document.save() for edits so validation sees the complete group.
// Always scope reads and writes to the authenticated business.
addonGroupSchema.pre("validate", function () {
    if (!this.options?.length) {
        this.invalidate("options", "Add at least one option.");
        return;
    }

    const names = new Set<string>();
    const ids = new Set<string>();
    let activeCount = 0;

    for (const option of this.options) {
        const name = option?.name?.trim().replace(/\s+/g, " ").toLowerCase();
        if (!name || !option?._id) {
            this.invalidate("options", "Every option needs a name and an ID.");
            return;
        }
        const id = String(option._id);
        if (names.has(name) || ids.has(id)) {
            this.invalidate("options", "Option names and IDs must be unique within a group.");
            return;
        }
        names.add(name);
        ids.add(id);
        if (option.isActive) activeCount++;
    }

    if (this.maxSelections > this.options.length) {
        this.invalidate("maxSelections", "Maximum exceeds the number of options.");
    }
    if (this.minSelections > this.maxSelections) {
        this.invalidate("minSelections", "Minimum cannot exceed maximum.");
    } else if (this.isActive && this.minSelections > activeCount) {
        this.invalidate("minSelections", "Enable enough options to meet the minimum.");
    }
});

addonGroupSchema.index(
    { businessId: 1, name: 1 },
    { unique: true, collation: { locale: "en", strength: 2 } }
);

export const AddonGroup = mongoose.model("AddonGroup", addonGroupSchema);
