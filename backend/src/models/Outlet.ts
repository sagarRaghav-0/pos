import { Schema, model } from "mongoose";

const outletSchema = new Schema(
    {
        coupons: {type: Schema.Types.Mixed, select:false},
        couponRevision: {type:Number,select:false},
        couponLock: {type:Number,select:false},
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
            immutable: true,
            index: true,
        },

        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        address: {
            type: String,
            required: true,
            trim: true,
            maxlength: 250,
        },

        city: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        state: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        phone: {
            type: String,
            trim: true,
        },

        timezone: {
            type: String,
            default: "Asia/Kolkata",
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

// Reserve names within each business, including inactive outlets.
outletSchema.index(
    { businessId: 1, name: 1 },
    {
        name: "unique_outlet_name_per_business",
        unique: true,
        collation: { locale: "en", strength: 2 },
    }
);

export const Outlet = model("Outlet", outletSchema);
