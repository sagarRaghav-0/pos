import { Schema, model } from "mongoose";

const employeeSchema = new Schema(
    {
        businessId: {
            type: Schema.Types.ObjectId,
            ref: "Business",
            required: true,
        },

        outletId: {
            type: Schema.Types.ObjectId,
            ref: "Outlet",
            required: true,
        },

        clerkUserId: {
            type: String,
            required: true,
            index: true,
        },

        directoryOnly: Boolean,
        duty: {type: String, maxlength: 120},

        name: {
            type: String,
            required: true,
            trim: true,
        },

        phone: {
            type: String,
            trim: true,
        },

        role: {
            type: String,
            enum: ["MANAGER", "CASHIER", "KITCHEN", "SERVING", "DELIVERY"],
            required: true,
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

employeeSchema.index(
    {
        businessId: 1,
        outletId: 1,
        clerkUserId: 1,
    },
    {
        unique: true,
    }
);

export const Employee = model("Employee", employeeSchema);