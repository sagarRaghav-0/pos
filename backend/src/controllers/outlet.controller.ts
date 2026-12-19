import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import mongoose from "mongoose";

import { Business } from "../models/Business";
import { Outlet } from "../models/Outlet";

// Mount under /api/outlets/:outletId/branches with mergeParams: true.
// requireBusinessAccess("OWNER") must authorize the active source outlet.
// :targetOutletId is a separate outlet in the same business and may be inactive.

type Action = "list" | "create" | "edit" | "activate" | "deactivate";
type Fields = Partial<Record<"name" | "address" | "city" | "state" | "phone" | "timezone", string>>;

class OutletError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function validId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

function parseWrite(action: Exclude<Action, "list">, body: unknown) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new OutletError(400, "Provide a JSON object.");
    }

    const input = body as Record<string, unknown>;
    const limits = {
        name: 100, address: 250, city: 100, state: 100,
        phone: 32, timezone: 100,
    };
    const fields: Fields = {};
    const details = action === "create" || action === "edit";
    const allowed = new Set(details ? Object.keys(limits) : []);
    if (action !== "create") allowed.add("__v");

    for (const key of Object.keys(input)) {
        if (!allowed.has(key)) {
            throw new OutletError(400, "Unexpected field in outlet request.");
        }
    }

    if (details) {
        for (const key of Object.keys(limits) as Array<keyof typeof limits>) {
            const value = input[key];
            if (value === undefined) continue;
            if (typeof value !== "string") {
                throw new OutletError(400, `Invalid ${key}.`);
            }
            const text = value.trim();
            if ((!text && key !== "phone") || text.length > limits[key]) {
                throw new OutletError(400, `Invalid ${key}. Maximum length is ${limits[key]}.`);
            }

            if (key === "timezone") {
                try {
                    fields.timezone = new Intl.DateTimeFormat("en", {
                        timeZone: text,
                    }).resolvedOptions().timeZone;
                } catch {
                    throw new OutletError(400, "Invalid time zone.");
                }
            } else {
                fields[key] = text;
            }
        }
    }

    if (action === "create") {
        if (!fields.name || !fields.address || !fields.city || !fields.state) {
            throw new OutletError(400, "Name, address, city and state are required.");
        }
        return { fields, version: null };
    }

    if (action === "edit" && !Object.keys(fields).length) {
        throw new OutletError(400, "Provide at least one outlet field to update.");
    }

    const version = input.__v;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
        throw new OutletError(400, "Send the current outlet version as __v.");
    }
    return { fields, version };
}

function forbidden() {
    return new OutletError(403, "An active outlet and business owner access are required.");
}

function stale() {
    return new OutletError(409, "Outlet changed. Refresh the outlet list before editing.");
}

const messages = {
    create: "Outlet created successfully.",
    edit: "Outlet updated successfully.",
    activate: "Outlet activated successfully.",
    deactivate: "Outlet deactivated successfully.",
};

function controller(action: Action): RequestHandler {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");

        try {
            const { userId } = getAuth(req);
            if (!userId) throw new OutletError(401, "Please sign in again.");

            const access = res.locals.businessAccess;
            const { outletId, targetOutletId } = req.params;
            if (!validId(outletId)) throw new OutletError(400, "Invalid outlet ID.");

            if (
                !access || access.role !== "OWNER" || access.userId !== userId ||
                !validId(access.businessId) || !validId(access.outletId) ||
                access.outletId.toLowerCase() !== outletId.toLowerCase()
            ) throw forbidden();

            const businessId = String(access.businessId);
            const owner = { _id: businessId, ownerId: userId, isActive: true };
            const source = { _id: outletId, businessId, isActive: true };

            if (action === "list") {
                if (!(await Business.exists(owner)) || !(await Outlet.exists(source))) {
                    throw forbidden();
                }

                // Include inactive branches so they can be reactivated.
                const data = await Outlet.find({ businessId })
                    .sort({ isActive: -1, name: 1, _id: 1 })
                    .lean();

                return void res.json({ success: true, count: data.length, data });
            }

            if (action !== "create" && !validId(targetOutletId)) {
                throw new OutletError(400, "Invalid target outlet ID.");
            }

            const { fields, version } = parseWrite(action, req.body);

            const data = await mongoose.connection.transaction(async (session) => {
                // A shared write serializes changes for this business. Counting
                // active outlets alone would allow two transactions to disable
                // different outlets based on the same old snapshot.
                const lock = await Business.updateOne(
                    owner,
                    { $inc: { __v: 1 } },
                    { session, timestamps: false }
                );
                if (lock.modifiedCount !== 1) throw forbidden();
                if (!(await Outlet.exists(source).session(session))) throw forbidden();

                if (action === "create") {
                    const outlet = new Outlet({ ...fields, businessId, isActive: true });
                    await outlet.save({ session });
                    return outlet.toObject();
                }

                const target = { _id: targetOutletId, businessId };
                const current = await Outlet.findOne(target).session(session).lean();
                if (!current) throw new OutletError(404, "Outlet not found.");
                if (current.__v !== version) throw stale();

                if (action !== "edit" && current.isActive === (action === "activate")) {
                    throw new OutletError(409, "Outlet already has the requested status.");
                }

                if (action === "deactivate") {
                    const anotherActive = await Outlet.exists({
                        businessId,
                        _id: { $ne: current._id },
                        isActive: true,
                    }).session(session);

                    if (!anotherActive) {
                        throw new OutletError(409, "The last active outlet cannot be deactivated.");
                    }
                }

                const changes = action === "edit" ? fields : { isActive: action === "activate" };
                const updated = await Outlet.findOneAndUpdate(
                    { ...target, __v: current.__v },
                    { $set: changes, $inc: { __v: 1 } },
                    { session, runValidators: true, returnDocument: "after" }
                ).lean();
                if (!updated) throw stale();
                return updated;
            });

            res.status(action === "create" ? 201 : 200).json({
                success: true, message: messages[action], data,
            });
        } catch (error) {
            if (error instanceof OutletError) {
                return void res.status(error.status).json({ success: false, message: error.message });
            }
            if (error instanceof Error && "code" in error && error.code === 11000) {
                return void res.status(409).json({
                    success: false,
                    message: "This business already has an outlet with that name. Check inactive outlets too.",
                });
            }
            if (error instanceof Error && error.name === "ValidationError") {
                return void res.status(400).json({ success: false, message: "Invalid outlet details." });
            }
            console.error("Outlet operation failed:", action, error instanceof Error ? error.name : "Unknown");
            res.status(500).json({
                success: false,
                message: "Could not confirm the outlet operation. Refresh before retrying.",
            });
        }
    };
}

export const getOutlets = controller("list");
export const createOutlet = controller("create");
export const updateOutlet = controller("edit");
export const activateOutlet = controller("activate");
export const deactivateOutlet = controller("deactivate");
