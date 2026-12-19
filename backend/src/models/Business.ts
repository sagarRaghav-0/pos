import { Schema, model } from "mongoose";

const businessSchema = new Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        ownerId: {
            type: String,
            required: true,
            index: true,
        },

        phone: {
            type: String,
            trim: true,
        },

        email: {
            type: String,
            lowercase: true,
            trim: true,
        },

        gstNumber: {
            type: String,
            uppercase: true,
            trim: true,
        },

        currency: {
            type: String,
            default: "INR",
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

export const Business = model("Business", businessSchema);