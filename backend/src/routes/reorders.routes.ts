import { Router } from "express";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { reorderPlan } from "../services/reorders";
import { Ingredient } from "./ingredients.routes";
import { Stock } from "./stock.routes";

export const reorderRoutes = Router({ mergeParams: true });
reorderRoutes.use(requireBusinessAccess("OWNER", "MANAGER"));
reorderRoutes.get<{ outletId: string }>("/", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const a: BusinessAccess | undefined = res.locals.businessAccess;
    if (!a?.userId || !a.businessId || a.outletId !== String(req.params.outletId).toLowerCase() ||
        !["OWNER", "MANAGER"].includes(a.role)) {
        res.status(403).json({ message: "Access denied." }); return;
    }
    const { businessId, outletId } = a;
    try {
        const [items, stocks] = await Promise.all([
            Ingredient.find({ businessId, active: true }).select("name unit").lean(),
            Stock.find({ businessId, outletId }).select("ingredientId unit balance minimum valuePaise").lean()
        ]);
        const plan = reorderPlan(items.map(i => ({ id: String(i._id), name: i.name, unit: i.unit })), stocks);
        res.json({ outletId, asOf: new Date(), ...plan });
    } catch { res.status(503).json({ message: "Cannot calculate stock alerts." }); }
});
