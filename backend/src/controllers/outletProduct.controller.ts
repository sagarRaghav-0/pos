import type { RequestHandler } from "express";
import { Category } from "../models/Category";
import { OutletProductSetting } from "../models/OutletProductSetting";
import { Product } from "../models/Product";
import { resolveOutletProduct } from "../services/outletProduct.service";

// Both handlers require requireBusinessAccess("OWNER") before this controller.
// GET returns the editable local settings and the effective sales rules.
// PUT replaces all local settings for ONE product at the authorized outlet.

type Override = {
    variantId: string;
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
    return new RequestError(409, "Product or outlet settings changed. Refresh before editing.");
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
        throw new RequestError(400, "Invalid or missing version. Refresh the product.");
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

function parsePut(body: unknown, validVariants: Set<string>, productVersion: number) {
    const input = fields(body, [
        "productVersion", "settingsVersion", "isAvailable", "isOutOfStock", "variantOverrides",
    ]);
    if (version(input.productVersion) !== productVersion) throw conflict();

    // null means the client saw no settings document. Zero is a real version.
    const settingsVersion = input.settingsVersion === null
        ? null
        : version(input.settingsVersion);

    const rows = input.variantOverrides;
    if (!Array.isArray(rows) || rows.length > validVariants.size) {
        throw new RequestError(400, "Provide at most one override per product variant.");
    }

    const seen = new Set<string>();
    const variantOverrides: Override[] = [];
    for (const raw of rows) {
        const row = fields(raw, ["variantId", "pricePaise", "isAvailable", "isOutOfStock"]);
        if (!validId(row.variantId)) throw new RequestError(400, "Invalid variant ID.");
        const variantId = row.variantId.toLowerCase();
        if (!validVariants.has(variantId)) {
            throw new RequestError(400, "Variant does not belong to this product.");
        }
        if (seen.has(variantId)) throw new RequestError(400, "Duplicate variant ID.");
        seen.add(variantId);

        const pricePaise = row.pricePaise;
        if (pricePaise !== null && (
            typeof pricePaise !== "number" || !Number.isSafeInteger(pricePaise) || pricePaise < 0
        )) {
            throw new RequestError(400, "Use whole non-negative paise or null to inherit.");
        }

        const local = flags(row);
        if (pricePaise === null && local.isAvailable && !local.isOutOfStock) continue;
        variantOverrides.push({ variantId, pricePaise, ...local });
    }

    return { settingsVersion, values: { ...flags(input), variantOverrides } };
}

function handler(write: boolean): RequestHandler {
    return async (req, res) => {
        res.set("Cache-Control", "no-store");

        try {
            const access = res.locals.businessAccess;
            const { outletId, productId } = req.params;
            if (!validId(outletId) || !validId(productId)) {
                throw new RequestError(400, "Invalid outlet or product ID.");
            }
            if (!access || access.role !== "OWNER" ||
                !validId(access.businessId) || !validId(access.outletId) ||
                access.outletId.toLowerCase() !== outletId.toLowerCase()) {
                throw new RequestError(403, "Owner access to this outlet is required.");
            }

            // Never use business or outlet identifiers supplied in the body.
            const scope = {
                businessId: access.businessId.toLowerCase(),
                outletId: access.outletId.toLowerCase(),
            };
            const key = { ...scope, productId: productId.toLowerCase() };
            const product = await Product.findOne({
                businessId: scope.businessId, _id: key.productId,
            }).lean();
            if (!product) throw new RequestError(404, "Product not found.");

            // Include inactive categories so the owner can see why sales are blocked.
            const category = await Category.findOne({
                businessId: scope.businessId, _id: product.categoryId,
            }).lean();
            if (!category) throw new RequestError(404, "Product category not found.");

            const validVariants = new Set<string>(
                product.variants.map((variant) => String(variant._id))
            );
            const productVersion = product.__v;
            let setting = await OutletProductSetting.findOne(key);

            if (write) {
                const { settingsVersion, values } = parsePut(req.body, validVariants, productVersion);
                if (settingsVersion !== (setting?.__v ?? null)) throw conflict();

                if (settingsVersion === null) {
                    // A concurrent first write is caught by the unique compound index.
                    if (!values.isAvailable || values.isOutOfStock || values.variantOverrides.length) {
                        setting = await OutletProductSetting.create({ ...key, ...values });
                    }
                } else {
                    // Keep the version even on reset so old forms cannot overwrite a later edit.
                    setting = await OutletProductSetting.findOneAndUpdate(
                        { ...key, __v: settingsVersion },
                        { $set: values, $inc: { __v: 1 } },
                        { returnDocument: "after", runValidators: true }
                    );
                    if (!setting) throw conflict();
                }
            }

            // Old overrides for removed variants are excluded from the editable list.
            const variantOverrides = (setting?.variantOverrides ?? [])
                .filter((row) => validVariants.has(String(row.variantId)))
                .map((row) => ({
                    variantId: String(row.variantId),
                    pricePaise: row.pricePaise ?? null,
                    isAvailable: row.isAvailable,
                    isOutOfStock: row.isOutOfStock,
                }));

            const effective = resolveOutletProduct({ scope, product, category, setting });
            res.json({
                success: true,
                data: {
                    settings: {
                        productVersion,
                        settingsVersion: setting?.__v ?? null,
                        isAvailable: setting?.isAvailable ?? true,
                        isOutOfStock: setting?.isOutOfStock ?? false,
                        variantOverrides,
                    },
                    effective,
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
            console.error("Outlet product settings:", error instanceof Error ? error.name : "Unknown error");
            res.status(500).json({
                success: false,
                message: "Could not confirm outlet settings. Refresh before retrying.",
            });
        }
    };
}

export const getOutletProductSettings = handler(false);
export const updateOutletProductSettings = handler(true);
