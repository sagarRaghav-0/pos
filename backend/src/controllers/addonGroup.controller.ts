import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { AddonGroup } from "../models/AddonGroup";

// Mount with mergeParams and requireBusinessAccess("OWNER").
// The outlet establishes access. The catalog belongs to the whole business.
type Action = "list" | "get" | "create" | "edit" | "activate" | "deactivate";

class InputError extends Error { }

function validId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

function fields(value: unknown, allowed: string[]): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new InputError("Expected a JSON object.");
    }
    if (Object.keys(value).some(key => !allowed.includes(key))) {
        throw new InputError("Unexpected field in add-on request.");
    }
    return value as Record<string, unknown>;
}

function name(value: unknown, limit: number): string {
    if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
        throw new InputError(`Provide a name of 1 to ${limit} characters.`);
    }
    return value.trim();
}

function integer(value: unknown, field: string, minimum = 0): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
        throw new InputError(`${field} must be an integer of at least ${minimum}.`);
    }
    return value;
}

// When supplied, options is the complete ordered list. Retain existing IDs
// so a rename never loses an outlet override. New rows omit _id.
function parseOptions(value: unknown, existing: Map<string, boolean>, limits: Map<string, number | null>) {
    if (!Array.isArray(value) || !value.length) {
        throw new InputError("Add at least one option.");
    }
    const remaining = new Map(existing);
    const names = new Set<string>();
    const options = value.map(raw => {
        const row = fields(raw, ["_id", "name", "foodType", "pricePaise", "isActive", "maxQuantity"]);
        let id: string | undefined;
        if (row._id !== undefined) {
            if (!validId(row._id) || !remaining.delete(row._id.toLowerCase())) {
                throw new InputError("Unknown or repeated option ID.");
            }
            id = row._id.toLowerCase();
        }

        const label = name(row.name, 80);
        const key = label.replace(/\s+/g, " ").toLowerCase();
        if (names.has(key)) throw new InputError("Option names must be unique.");
        names.add(key);

        const foodType = row.foodType;
        if (foodType !== "VEG" && foodType !== "NON_VEG" && foodType !== "EGG") {
            throw new InputError("Choose VEG, NON_VEG or EGG for each option.");
        }
        if (row.isActive !== undefined && typeof row.isActive !== "boolean") {
            throw new InputError("Option isActive must be a boolean.");
        }
        return {
            ...(id ? { _id: id } : {}),
            name: label,
            foodType,
            pricePaise: integer(row.pricePaise, "pricePaise"),
            // Omission preserves the previous limit. Explicit null clears it.
            maxQuantity: row.maxQuantity === undefined ? (id ? limits.get(id) ?? null : null)
                : row.maxQuantity === null ? null : integer(row.maxQuantity, "maxQuantity", 1),
            isActive: row.isActive ?? (id ? existing.get(id) : true),
        };
    });
    if (remaining.size) {
        throw new InputError("Keep existing options in the list. Set isActive to false to retire one.");
    }
    return options;
}

const details = ["name", "minSelections", "maxSelections", "options"];

function controller(action: Action): RequestHandler {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        const fail = (status: number, message: string): void => {
            res.status(status).json({ success: false, message });
        };
        const stale = () => fail(409, "Add-on group changed. Refresh before editing.");
        try {
            const { userId } = getAuth(req);
            if (!userId) return fail(401, "Please sign in again.");
            const access = res.locals.businessAccess;
            const { outletId, addonGroupId } = req.params;
            if (!validId(outletId)) return fail(400, "Invalid outlet ID.");
            if (!access || access.role !== "OWNER" || access.userId !== userId ||
                !validId(access.businessId) || !validId(access.outletId) ||
                access.outletId.toLowerCase() !== outletId.toLowerCase()) {
                return fail(403, "Owner access to this outlet is required.");
            }
            const businessId = access.businessId.toLowerCase();

            if (action === "list") {
                const flag = req.query.includeInactive;
                if (flag !== undefined && flag !== "true" && flag !== "false") {
                    return fail(400, "includeInactive must be true or false.");
                }
                const data = await AddonGroup.find({
                    businessId,
                    ...(flag === "true" ? {} : { isActive: true }),
                }).sort({ name: 1, _id: 1 }).lean();
                return void res.json({ success: true, count: data.length, data });
            }

            const creating = action === "create";
            if (!creating && !validId(addonGroupId)) return fail(400, "Invalid add-on group ID.");
            const group = creating
                ? new AddonGroup({ businessId })
                : await AddonGroup.findOne({ businessId, _id: addonGroupId });
            if (!group) return fail(404, "Add-on group not found.");
            if (action === "get") return void res.json({ success: true, data: group });

            const input = fields(req.body, creating ? details :
                action === "edit" ? [...details, "__v"] : ["__v"]);
            if (!creating && integer(input.__v, "__v") !== group.__v) return stale();

            if (action === "activate" || action === "deactivate") {
                const active = action === "activate";
                if (group.isActive === active) {
                    return fail(409, "Add-on group already has that status.");
                }
                group.isActive = active;
            } else {
                if (!creating && !details.some(key => input[key] !== undefined)) {
                    return fail(400, "Provide at least one field to update.");
                }
                if (creating || input.name !== undefined) group.name = name(input.name, 100);
                if (input.minSelections !== undefined) {
                    group.minSelections = integer(input.minSelections, "minSelections");
                }
                if (input.maxSelections !== undefined) {
                    group.maxSelections = integer(input.maxSelections, "maxSelections", 1);
                }
                if (creating || input.options !== undefined) {
                    const existing = new Map<string, boolean>();
                    const limits = new Map<string, number | null>();
                    for (const option of group.options) {
                        existing.set(String(option._id), option.isActive);
                        limits.set(String(option._id), option.maxQuantity ?? null);
                    }
                    group.set("options", parseOptions(input.options, existing, limits));
                }
            }

            if (group.minSelections > group.maxSelections ||
                group.maxSelections > group.options.length) {
                return fail(400, "Minimum cannot exceed maximum, and maximum cannot exceed the option count.");
            }
            if (group.isActive &&
                group.options.filter(option => option.isActive).length < group.minSelections) {
                return fail(400, "Enable enough options to meet the minimum.");
            }

            // save() runs the group validation hook and optimistic concurrency check.
            await group.save();
            const verb = creating ? "created" : action === "edit" ? "updated" :
                action === "activate" ? "activated" : "deactivated";
            res.status(creating ? 201 : 200).json({
                success: true, message: `Add-on group ${verb} successfully.`, data: group,
            });
        } catch (error) {
            if (error instanceof InputError) return fail(400, error.message);
            if (error instanceof Error) {
                if (error.name === "VersionError" || error.name === "DocumentNotFoundError") {
                    return stale();
                }
                if ("code" in error && error.code === 11000) {
                    return fail(409, "This business already has a group with that name. Check inactive groups too.");
                }
                if (error.name === "ValidationError" || error.name === "CastError") {
                    return fail(400, "Invalid add-on group details.");
                }
            }
            console.error("Add-on operation failed", action, error instanceof Error ? error.name : "Unknown");
            fail(500, "Could not confirm the add-on operation. Refresh before retrying.");
        }
    };
}

export const getAddonGroups = controller("list");
export const getAddonGroupById = controller("get");
export const createAddonGroup = controller("create");
export const updateAddonGroup = controller("edit");
export const activateAddonGroup = controller("activate");
export const deactivateAddonGroup = controller("deactivate");
