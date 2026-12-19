import { Schema, model } from "mongoose";

const categorySchema = new Schema(
    {
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
        },

        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 50,
        },

        description: {
            type: String,
            trim: true,
            maxlength: 250,
            default: "",
        },

        displayOrder: {
            type: Number,
            default: 0,
            min: 0,
            validate: {
                validator: Number.isInteger,
                message: "Display order must be an integer",
            },
        },

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

// Prevent duplicate category names within a business

categorySchema.index(
    {
        businessId: 1,
        name: 1,
    },
    {
        unique: true,
        collation: {
            locale: "en",
            strength: 2,
        },
    }
);

// Support category listing and sorting

categorySchema.index({
    businessId: 1,
    isActive: 1,
    displayOrder: 1,
});

export const Category = model(
    "Category",
    categorySchema
);