import { Router } from "express";
import { requireBusinessAccess } from "../middlewares/business.middleware";
import { Category } from "../models/Category";
import { OutletProductSetting } from "../models/OutletProductSetting";
import { Product } from "../models/Product";
import { resolveOutletProduct } from "../services/outletProduct.service";

export const outletPrices = Router({ mergeParams: true });

const id = /^[a-f0-9]{24}$/i;

outletPrices.get("/", requireBusinessAccess("OWNER"), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const access = res.locals.businessAccess;
    const outletId = (req.params as Record<string, string>).outletId;
    if (!outletId || !id.test(outletId) || access?.role !== "OWNER" ||
        !id.test(String(access.businessId)) ||
        String(access.outletId).toLowerCase() !== outletId.toLowerCase()) {
        return void res.status(403).json({ success: false, message: "Outlet access denied." });
    }

    const businessId = String(access.businessId).toLowerCase();
    const scope = { businessId, outletId: outletId.toLowerCase() };

    try {
        // Include inactive products and categories to explain blocked sales.
        const [products, categories, settings] = await Promise.all([
            Product.find({ businessId }).select("businessId categoryId name isActive variants").lean(),
            Category.find({ businessId }).select("businessId isActive").lean(),
            OutletProductSetting.find(scope).lean(),
        ]);
        const byCategory = new Map(categories.map(c => [String(c._id), c] as const));
        const byProduct = new Map(settings.map(s => [String(s.productId), s] as const));

        const data = products.map(product => {
            const productId = String(product._id);
            const category = byCategory.get(String(product.categoryId));
            if (!category) return { productId, summary: null };

            const result = resolveOutletProduct({
                scope, product, category, setting: byProduct.get(productId) ?? null,
            });
            return {
                productId,
                summary: {
                    canSell: result.canSell,
                    reason: result.reason,
                    minPricePaise: result.minPricePaise,
                    maxPricePaise: result.maxPricePaise,
                    custom: result.variants.some(v => v.canSell && v.overridePricePaise !== null),
                },
            };
        });
        res.json({ success: true, outletId: scope.outletId, data });
    } catch (error) {
        console.error("Outlet price list failed", error instanceof Error ? error.name : "Unknown");
        res.status(500).json({ success: false, message: "Could not load outlet prices." });
    }
});
