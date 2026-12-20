import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { AddonGroup } from "../models/AddonGroup";
import { Product } from "../models/Product";

// Mounted after requireBusinessAccess("OWNER"). Assignments are central.
// A category can be inactive during setup. No sale or stock flags change.
class AssignmentError extends Error {
    readonly status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function id(value: unknown): value is string {
    return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

function version(value: unknown): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        throw new AssignmentError(400, "A valid version is required.");
    }
    return value;
}

function object(value: unknown, keys: string[]): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.keys(value).some(key => !keys.includes(key))) {
        throw new AssignmentError(400, "Invalid assignment fields.");
    }
    return value as Record<string, unknown>;
}

function parse(body: unknown) {
    const input = object(body, ["groupVersion", "products"]);
    if (!Array.isArray(input.products) || !input.products.length) {
        throw new AssignmentError(400, "Select at least one product.");
    }
    const seen = new Set<string>();
    const products = input.products.map((raw: unknown) => {
        const row = object(raw, ["productId", "__v", "assigned"]);
        if (!id(row.productId) || typeof row.assigned !== "boolean") {
            throw new AssignmentError(400, "Invalid product ID or assignment flag.");
        }
        const productId = row.productId.toLowerCase();
        if (seen.has(productId)) throw new AssignmentError(400, "Duplicate product ID.");
        seen.add(productId);
        return { productId, assigned: row.assigned, version: version(row.__v) };
    });
    return { groupVersion: version(input.groupVersion), products };
}

const stale = () => new AssignmentError(409, "Group or product changed. Refresh before editing.");

function controller(write: boolean): RequestHandler {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        try {
            const { userId } = getAuth(req);
            if (!userId) throw new AssignmentError(401, "Please sign in again.");
            const access = res.locals.businessAccess;
            const { outletId, addonGroupId } = req.params;
            if (!id(outletId) || !id(addonGroupId)) {
                throw new AssignmentError(400, "Invalid outlet or group ID.");
            }
            if (!access || access.role !== "OWNER" || access.userId !== userId ||
                !id(access.businessId) || !id(access.outletId) ||
                access.outletId.toLowerCase() !== outletId.toLowerCase()) {
                throw new AssignmentError(403, "Owner access to this outlet is required.");
            }

            const businessId = access.businessId.toLowerCase();
            const groupId = addonGroupId.toLowerCase();
            const scope = { _id: groupId, businessId };
            const projection = "_id name categoryId isActive addonGroupIds __v";

            if (!write) {
                const group = await AddonGroup.findOne(scope).select("_id name isActive __v").lean();
                if (!group) throw new AssignmentError(404, "Group not found.");
                const rows = await Product.find({ businessId }).select(projection)
                    .sort({ name: 1, _id: 1 }).lean();
                const products = rows.map(row => {
                    const addonGroupIds = (row.addonGroupIds ?? []).map(String);
                    return { ...row, addonGroupIds, assigned: addonGroupIds.includes(groupId) };
                });
                return void res.json({ success: true, data: { group, products } });
            }

            const input = parse(req.body);
            const data = await mongoose.connection.transaction(async session => {
                const group = await AddonGroup.findOne(scope).session(session).lean();
                if (!group) throw new AssignmentError(404, "Group not found.");
                if (group.__v !== input.groupVersion) throw stale();
                if (!group.isActive && input.products.some(p => p.assigned)) {
                    throw new AssignmentError(409, "Activate the group before assigning it.");
                }

                const rows = await Product.find({
                    businessId, _id: { $in: input.products.map(p => p.productId) },
                }).select(projection).session(session).lean();
                const byId = new Map(rows.map(row => [String(row._id), row] as const));
                const changed: string[] = [];
                for (const item of input.products) {
                    const row = byId.get(item.productId);
                    if (!row) throw new AssignmentError(404, "Product not found.");
                    if (row.__v !== item.version) throw stale();
                    const ids = (row.addonGroupIds ?? []).map(String);
                    if (ids.includes(groupId) === item.assigned) continue;

                    // Keep every unrelated link in its existing display order.
                    const addonGroupIds = item.assigned
                        ? [...ids, groupId] : ids.filter(value => value !== groupId);
                    const result = await Product.updateOne(
                        { businessId, _id: item.productId, __v: item.version },
                        { $set: { addonGroupIds }, $inc: { __v: 1 } },
                        { session, runValidators: true }
                    );
                    if (result.modifiedCount !== 1) throw stale();
                    changed.push(item.productId);
                }
                return { groupId, changed };
            });
            res.json({ success: true, data });
        } catch (error) {
            if (error instanceof AssignmentError) {
                return void res.status(error.status).json({ success: false, message: error.message });
            }
            if (error instanceof Error && ["ValidationError", "CastError"].includes(error.name)) {
                return void res.status(400).json({ success: false, message: "Invalid add-on assignment." });
            }
            console.error("Add-on assignment failed", error instanceof Error ? error.name : "Unknown");
            res.status(500).json({ success: false, message: "Could not confirm assignments. Refresh before retrying." });
        }
    };
}

export const getGroupProducts = controller(false);
export const updateGroupProducts = controller(true);
