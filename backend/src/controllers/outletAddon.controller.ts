import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { AddonGroup } from "../models/AddonGroup";
import { OutletAddonSetting } from "../models/OutletAddonSetting";
import { resolveOutletAddon } from "../services/outletAddon.service";

// Both handlers require requireBusinessAccess("OWNER") before this controller.
// GET returns the editable local settings and the effective sales rules.
// PUT replaces all local settings for ONE group at the authorized outlet. Send all flags and overrides.

type Override = {
    optionId: string;
    pricePaise: number | null;
    isAvailable: boolean;
    isOutOfStock: boolean;
};

class RequestError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function conflict() {
    return new RequestError(409, "Add-on group or outlet settings changed. Refresh before editing.");
}

function validId(value: unknown): value is string {
    return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

function fields(value: unknown, allowed: string[]): Record<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new RequestError(400, "Expected a settings object.");
    }
    for (const name of Object.keys(value)) {
        if (!allowed.includes(name)) {
            throw new RequestError(400, "Unexpected field in outlet settings.");
        }
    }
    return value as Record<string, unknown>;
}

function version(value: unknown): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        throw new RequestError(400, "Invalid or missing version. Refresh the group.");
    }
    return value;
}

function flags(row: Record<string, unknown>) {
    const { isAvailable, isOutOfStock } = row;
    if (typeof isAvailable !== "boolean" || typeof isOutOfStock !== "boolean") {
        throw new RequestError(400, "Availability and stock flags must be booleans.");
    }
    return { isAvailable, isOutOfStock };
}

function parsePut(body: unknown, validOptions: Set<string>, groupVersion: number) {
    const input = fields(body, [
        "groupVersion", "settingsVersion", "isAvailable", "isOutOfStock", "optionOverrides",
    ]);
    if (version(input.groupVersion) !== groupVersion) throw conflict();

    // null means the client saw no settings document. Zero is a real version.
    const settingsVersion = input.settingsVersion === null
        ? null
        : version(input.settingsVersion);

    const rows = input.optionOverrides;
    if (!Array.isArray(rows) || rows.length > validOptions.size) {
        throw new RequestError(400, "Provide at most one override per group option.");
    }

    const seen = new Set<string>();
    const optionOverrides: Override[] = [];
    for (const raw of rows) {
        const row = fields(raw, ["optionId", "pricePaise", "isAvailable", "isOutOfStock"]);
        if (!validId(row.optionId)) throw new RequestError(400, "Invalid option ID.");
        const optionId = row.optionId.toLowerCase();
        if (!validOptions.has(optionId)) {
            throw new RequestError(400, "Option does not belong to this group.");
        }
        if (seen.has(optionId)) throw new RequestError(400, "Duplicate option ID.");
        seen.add(optionId);

        const pricePaise = row.pricePaise;
        if (pricePaise !== null && (
            typeof pricePaise !== "number" || !Number.isSafeInteger(pricePaise) || pricePaise < 0
        )) {
            throw new RequestError(400, "Use whole non-negative paise or null to inherit.");
        }

        const local = flags(row);
        if (pricePaise === null && local.isAvailable && !local.isOutOfStock) continue;
        optionOverrides.push({ optionId, pricePaise, ...local });
    }

    return { settingsVersion, values: { ...flags(input), optionOverrides } };
}

function handler(write: boolean): RequestHandler {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");

        try {
            const { userId } = getAuth(req);
            if (!userId) throw new RequestError(401, "Please sign in again.");
            const access = res.locals.businessAccess;
            const { outletId, addonGroupId } = req.params;
            if (!validId(outletId) || !validId(addonGroupId)) {
                throw new RequestError(400, "Invalid outlet or add-on group ID.");
            }
            if (!access || access.userId !== userId || access.role !== "OWNER" ||
                !validId(access.businessId) || !validId(access.outletId) ||
                access.outletId.toLowerCase() !== outletId.toLowerCase()) {
                throw new RequestError(403, "Owner access to this outlet is required.");
            }

            // Never use business or outlet identifiers supplied in the body.
            const scope = {
                businessId: access.businessId.toLowerCase(),
                outletId: access.outletId.toLowerCase(),
            };
            const key = { ...scope, addonGroupId: addonGroupId.toLowerCase() };
            const group = await AddonGroup.findOne({
                businessId: scope.businessId, _id: key.addonGroupId,
            }).lean();
            if (!group) throw new RequestError(404, "Add-on group not found.");


            const validOptions = new Set<string>(
                group.options.map((option) => String(option._id))
            );
            const groupVersion = group.__v;
            let setting = await OutletAddonSetting.findOne(key);

            if (write) {
                const { settingsVersion, values } = parsePut(req.body, validOptions, groupVersion);
                if (settingsVersion !== (setting?.__v ?? null)) throw conflict();

                if (settingsVersion === null) {
                    // A concurrent first write is caught by the unique compound index.
                    if (!values.isAvailable || values.isOutOfStock || values.optionOverrides.length) {
                        setting = await OutletAddonSetting.create({ ...key, ...values });
                    }
                } else {
                    // Keep the version even on reset so old forms cannot overwrite a later edit.
                    setting = await OutletAddonSetting.findOneAndUpdate(
                        { ...key, __v: settingsVersion },
                        { $set: values, $inc: { __v: 1 } },
                        { returnDocument: "after", runValidators: true }
                    );
                    if (!setting) throw conflict();
                }
            }

            // Old overrides for removed options are excluded from the editable list.
            const optionOverrides = (setting?.optionOverrides ?? [])
                .filter((row) => validOptions.has(String(row.optionId)))
                .map((row) => ({
                    optionId: String(row.optionId),
                    pricePaise: row.pricePaise ?? null,
                    isAvailable: row.isAvailable,
                    isOutOfStock: row.isOutOfStock,
                }));

            const settings = {
                groupVersion,
                settingsVersion: setting?.__v ?? null,
                isAvailable: setting?.isAvailable ?? true,
                isOutOfStock: setting?.isOutOfStock ?? false,
                optionOverrides,
            };
            res.json({
                success: true,
                data: {
                    settings,
                    effective: { ...scope, ...resolveOutletAddon(group, settings) },
                },
            });
        } catch (error) {
            if (error instanceof RequestError) {
                return void res.status(error.status).json({ success: false, message: error.message });
            }
            if (error instanceof Error && "code" in error && error.code === 11000) {
                return void res.status(409).json({ success: false, message: conflict().message });
            }
            if (error instanceof Error && error.name === "ValidationError") {
                return void res.status(400).json({ success: false, message: "Invalid outlet settings." });
            }
            console.error("Outlet group settings:", error instanceof Error ? error.name : "Unknown error");
            res.status(500).json({
                success: false,
                message: "Could not confirm outlet settings. Refresh before retrying.",
            });
        }
    };
}

export const getOutletAddonSettings = handler(false);
export const updateOutletAddonSettings = handler(true);
