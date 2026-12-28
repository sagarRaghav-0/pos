import {offers} from "./offers.routes";
import {deliveries} from "./delivery.routes";
import {feedbackRoutes} from "./feedback.routes";
import {rewards} from "./rewards.routes";
import {customers} from "./customers.routes";
import {backupRoutes} from "./backups.routes";
import {expenseRoutes} from "./expenses.routes";
import {payrollRoutes} from "./payroll.routes";
import {employeeRoutes} from "./employees.routes";
import {printingRoutes} from "./printing.routes";
import {tablesRoutes} from "./tables.routes";
import {registerRoutes} from "./register.routes";
import {holdRoutes,saveHold} from "./holds.routes";
import { auditRoutes } from "./audits.routes";
import { transferRoutes } from "./transfers.routes";
import { inventoryReportsRoutes } from "./inventoryReports.routes";
import { foodCostRoutes } from "./foodCost.routes";
import { reorderRoutes } from "./reorders.routes";
import { adjustmentRoutes } from "./adjustments.routes";
import { movementRoutes } from "./deductions.routes";
import { mappingRoutes } from "./addonMappings.routes";
import { recipeRoutes } from "./recipes.routes";
import { purchaseRoutes } from "./purchases.routes";
import { stockRoutes } from "./stock.routes";
import { ingredientRoutes } from "./ingredients.routes";
import { reportRoutes } from "./reports.routes";
import { salesRoutes } from "./sales.routes";
import { historyRoutes } from "./history.routes";
import { paymentRoutes } from "./payments.routes";
import { kitchenRoutes } from "./kitchen.routes";
import { checkout, editCheckout, addCheckout } from "./saveOrder";
import { billingRulesRoutes } from "./billingRules.routes";
import { Router, type RequestHandler } from "express";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { AddonGroup } from "../models/AddonGroup";
import { Category } from "../models/Category";
import { OutletAddonSetting } from "../models/OutletAddonSetting";
import { OutletProductSetting } from "../models/OutletProductSetting";
import { Product } from "../models/Product";
import { buildPosMenu } from "../services/posMenu.service";

export const posRoutes = Router({ mergeParams: true });

posRoutes.use("/offers",offers);
posRoutes.use("/deliveries",deliveries);
posRoutes.use("/feedback",feedbackRoutes);
posRoutes.use("/loyalty-settings",rewards);
posRoutes.use("/customers",customers);
const menu: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const access: BusinessAccess | undefined = res.locals.businessAccess;
    if (!access?.userId || !["OWNER", "MANAGER", "CASHIER"].includes(access.role) ||
        !/^[a-f0-9]{24}$/i.test(access.businessId) ||
        typeof req.params.outletId !== "string" || req.params.outletId.toLowerCase() !== access.outletId) {
        res.status(403).json({ success: false, message: "Outlet access denied." });
        return;
    }
    const { businessId, outletId } = access;
    const scope = { businessId, outletId };
    try {
        const [categories, products, productSettings] = await Promise.all([
            Category.find({ businessId, isActive: true }).select("businessId name isActive")
                .sort({ displayOrder: 1, name: 1, _id: 1 }).lean(),
            Product.find({ businessId, isActive: true })
                .select("businessId categoryId name isActive foodType description imageUrl preparationTime variants addonGroupIds")
                .sort({ displayOrder: 1, name: 1, _id: 1 }).lean(),
            OutletProductSetting.find(scope).lean(),
        ]);
        const ids = [...new Set(products.flatMap(p => (p.addonGroupIds ?? []).map(String)))];
        // Include inactive groups to distinguish required from optional assignments.
        const [groups, addonSettings] = await Promise.all([
            AddonGroup.find({ businessId, _id: { $in: ids } }).lean(),
            OutletAddonSetting.find({ ...scope, addonGroupId: { $in: ids } }).lean(),
        ]);
        const data = buildPosMenu(scope, { categories, products, productSettings, groups, addonSettings });
        if (req.method === "POST") {
            if(req.path.toLowerCase().startsWith("/hold-cart")) await saveHold(req,res,access,data);
            else if(req.path.toLowerCase().startsWith("/add-items")) await addCheckout(req,res,access,data);
            else if(req.path.toLowerCase().startsWith("/edit-order")) await editCheckout(req,res,access,data);
            else await checkout(req, res, access, data);
            return;
        }
        res.json({ success: true, count: data.products.length, data });
    } catch (error) {
        console.error("POS menu load failed", error instanceof Error ? error.name : "Unknown");
        res.status(500).json({ success: false, message: "Could not load the POS menu." });
    }
};

posRoutes.get("/menu", requireBusinessAccess("OWNER", "MANAGER", "CASHIER"), menu);
posRoutes.post(["/quote", "/orders","/edit-order","/add-items","/hold-cart"], requireBusinessAccess("OWNER", "MANAGER", "CASHIER"), menu);

posRoutes.use("/holds",holdRoutes);
posRoutes.use("/billing-settings", billingRulesRoutes);
posRoutes.use("/kitchen", kitchenRoutes);
posRoutes.use("/backups",backupRoutes);
posRoutes.use("/expenses",expenseRoutes);
posRoutes.use("/payroll",payrollRoutes);
posRoutes.use("/employees",employeeRoutes);
posRoutes.use("/printing",printingRoutes);
posRoutes.use("/tables",tablesRoutes);
posRoutes.use("/register",registerRoutes);
posRoutes.use("/payments", paymentRoutes);
posRoutes.use("/history", historyRoutes);
posRoutes.use("/sales", salesRoutes);
posRoutes.use("/reports", reportRoutes);
posRoutes.use("/ingredients", ingredientRoutes);
posRoutes.use("/stock", stockRoutes);
posRoutes.use("/purchases", purchaseRoutes);
posRoutes.use("/recipes", recipeRoutes);
posRoutes.use("/addon-mappings", mappingRoutes);
posRoutes.use("/movements", movementRoutes);
posRoutes.use("/adjustments", adjustmentRoutes);
posRoutes.use("/reorders", reorderRoutes);
posRoutes.use("/food-cost", foodCostRoutes);
posRoutes.use("/inventory-reports", inventoryReportsRoutes);
posRoutes.use("/transfers", transferRoutes);
posRoutes.use("/audits", auditRoutes);
