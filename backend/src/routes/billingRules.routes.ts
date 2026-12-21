import { Router, type RequestHandler } from "express";
import mongoose, { Schema } from "mongoose";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { initialRules, parseRules, type Rules } from "../services/billingRules";

const schema = new Schema({
    _id: { type: String, required: true },
    taxMode: { type: String, required: true, enum: ["Off", "Added", "Included"] },
    taxBps: { type: Number, required: true, min: 0, max: 10000 },
    maxDiscountBps: { type: Number, required: true, min: 0, max: 10000 },
    version: { type: Number, required: true },
    updatedBy: { type: String, required: true },
}, { timestamps: true, versionKey: false });
const Model = mongoose.model("BusinessBillingRules", schema);
function project(row: { taxMode: string; taxBps: number; maxDiscountBps: number; version: number }): Rules {
    const { taxMode, taxBps, maxDiscountBps, version } = row;
    return parseRules({ taxMode, taxBps, maxDiscountBps, version });
}
export async function loadBillingRules(businessId: string): Promise<Rules> {
    const row = await Model.findById(businessId).lean();
    return row ? project(row) : { ...initialRules };
}
const handle: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const access: BusinessAccess | undefined = res.locals.businessAccess;
    const fail = (status: number, message: string) => { res.status(status).json({ success: false, message }); };
    const conflict = () => fail(409, "Settings changed. Reload settings before saving again.");
    if (!access?.userId || !access.businessId || String(req.params.outletId).toLowerCase() !== access.outletId) {
        return fail(403, "Outlet access denied.");
    }
    const owner = access.role === "OWNER";
    try {
        let rules: Rules;
        if (req.method === "PUT") {
            if (!owner) return fail(403, "Only the owner may change billing settings.");
            let input: Rules;
            try { input = parseRules(req.body); }
            catch { return fail(400, "Check the settings, version and percentage values."); }
            const { version, ...fields } = input;
            // MongoDB's unique _id enforces one settings document per business.
            const saved = await Model.findOneAndUpdate(
                { _id: access.businessId, version },
                { $set: { ...fields, updatedBy: access.userId }, $inc: { version: 1 } },
                { returnDocument: "after", upsert: version === 0, runValidators: true, setDefaultsOnInsert: false }
            ).lean();
            if (!saved) return conflict();
            rules = project(saved);
        } else rules = await loadBillingRules(access.businessId);
        res.json({ success: true, data: { rules, owner, outletId: access.outletId } });
    } catch (error) {
        if ((error as { code?: number } | null)?.code === 11000) return conflict();
        fail(500, "Could not confirm billing settings. Reload settings to check.");
    }
};
export const billingRulesRoutes = Router({ mergeParams: true });
billingRulesRoutes.get("/", requireBusinessAccess("OWNER", "MANAGER", "CASHIER"), handle);
billingRulesRoutes.put("/", requireBusinessAccess("OWNER"), handle);
