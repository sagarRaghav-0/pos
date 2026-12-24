import { Router, type RequestHandler } from "express";
import mongoose, { Schema } from "mongoose";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { Outlet } from "../models/Outlet";
import { quantity, stockKey } from "../services/stock";
import { authorize, credit, ensure, send, TransferError } from "../services/transfers";
import { Ingredient } from "./ingredients.routes";
import { Stock } from "./stock.routes";

const schema = new Schema({
    _id: { type: String, required: true }, businessId: String, source: String, target: String, origin: String, destination: String,
    ingredientId: String, name: String, unit: String, amount: Number, cost: Number, state: String,
    at: Date, by: String, closedAt: Date, closedBy: String, note: String, signature: String
}, { versionKey: false });
for (const field of ["source", "target"]) schema.index({ businessId: 1, [field]: 1, at: -1 });
const Transfer = mongoose.model("CafeTransfer", schema, "stock_transfers");
const journal = new Schema({
    _id: String, businessId: String, outletId: String, ingredientId: String, name: String, unit: String,
    at: Date, event: String, before: Number, after: Number, delta: Number, changePaise: Number, reference: String, by: String
}, { versionKey: false });
journal.index({ businessId: 1, outletId: 1, at: -1 });
const Event = mongoose.model("CafeTransferEvent", journal, "stock_transfer_events");
export const transferRoutes = Router({ mergeParams: true });
transferRoutes.use(requireBusinessAccess("OWNER", "MANAGER"));
transferRoutes.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const a: BusinessAccess | undefined = res.locals.businessAccess;
    if (!a?.userId || !a.businessId || !a.outletId || a.outletId !== String((req.params as Record<string, string>).outletId).toLowerCase() ||
        !(a.role === "OWNER" || (a.role === "MANAGER" && ["GET", "HEAD"].includes(req.method)))) {
        res.status(403).json({ message: "Access denied." }); return;
    }
    next();
});
transferRoutes.get("/", async (req, res) => {
    const { businessId, outletId, role }: BusinessAccess = res.locals.businessAccess;
    const page = Number(req.query.page ?? 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000) { res.status(400).json({ message: "Invalid page." }); return; }
    try {
        const rows = await Transfer.find({ businessId, $or: [{ source: outletId }, { target: outletId }] })
            .select("-signature").sort({ at: -1, _id: -1 }).skip(page * 20).limit(21).lean();
        const outlets = role === "OWNER" ? await Outlet.find({ businessId, isActive: true, _id: { $ne: outletId } }).select("name city").sort({ name: 1 }).lean() : [];
        const stocks = await Stock.find({ businessId, outletId, balance: { $gt: 0 } }).lean();
        const items = await Ingredient.find({ businessId, active: true, _id: { $in: stocks.map(s => s.ingredientId) } }).sort({ name: 1 }).lean();
        const index = new Map(stocks.map(s => [s.ingredientId, s] as const));
        const choices = items.flatMap(i => {
            const s = index.get(String(i._id));
            return s && s.unit === i.unit ? [{ id: String(i._id), name: i.name, unit: s.unit, balance: s.balance, version: s.version }] : [];
        });
        res.json({ outletId, owner: role === "OWNER", rows: rows.slice(0, 20), more: rows.length > 20, page, choices, outlets });
    } catch { res.status(503).json({ message: "Could not load transfers." }); }
});
const change = (confirm: boolean): RequestHandler => async (req, res) => {
    const { businessId, outletId, userId }: BusinessAccess = res.locals.businessAccess;
    const { action, key, id, target, amount, version, note } = req.body ?? {};
    try {
        ensure(["dispatch", "receive", "return"].includes(action) && typeof key === "string" && /^[a-f0-9]{32}$/.test(key), "Invalid transfer request.");
        const dispatch = action === "dispatch";
        const ref = { businessId, _id: businessId + ":" + key };
        const result = await mongoose.connection.transaction(async session => {
            const prior = await Transfer.findOne({ ...ref, ...(action === "receive" ? { target: outletId } : { source: outletId }) }).session(session).lean();
            const at = new Date();
            const signature = JSON.stringify([userId, outletId, id, target, amount, version, note]);
            if (dispatch && prior) {
                ensure(prior.signature === signature, "Request already used. Refresh history.");
                return { state: prior.state };
            }
            if (!dispatch) {
                ensure(prior?.source && prior.target && prior.state, "Transfer unavailable.");
                authorize(action, prior.source, prior.target, outletId, prior.state);
            } else {
                ensure(typeof target === "string" && /^[a-f0-9]{24}$/.test(target) && target !== outletId, "Choose another outlet.");
                ensure(typeof id === "string" && /^[a-f0-9]{24}$/.test(id) && Number.isSafeInteger(version) && version >= 0, "Select current stock.");
                ensure(typeof note === "string" && note.length <= 160, "Use a note up to 160 characters.");
            }
            const ingredientId = dispatch ? String(id) : prior?.ingredientId;
            ensure(ingredientId, "Missing ingredient.");
            const filter = { businessId, outletId, ingredientId, _id: stockKey(businessId, outletId, ingredientId) };
            const stock = await Stock.findOne(filter).session(session).lean();
            ensure(stock, "Set opening stock first.");
            const unit = stock.unit;
            const n = dispatch ? quantity(amount, unit) : prior?.amount;
            ensure(n && n > 0, "Enter a positive quantity in the displayed unit. Use whole pieces or up to three decimals for g and ml.");
            const state = dispatch ? "In transit" : action === "receive" ? "Received" : "Returned";
            const event = dispatch ? "Transfer out" : action === "receive" ? "Transfer in" : "Transfer return";
            let name = prior?.name ?? "", origin = prior?.origin ?? "", destination = prior?.destination ?? "";
            if (dispatch) {
                ensure(stock.version === version, "Stock changed. Refresh and review again.");
                const item = await Ingredient.findOne({ _id: ingredientId, businessId, active: true }).session(session).lean();
                ensure(item && item.unit === unit, "Ingredient unavailable or unit mismatch.");
                name = item.name;
                const from = await Outlet.findOne({ _id: outletId, businessId, isActive: true }).session(session).lean();
                const to = await Outlet.findOne({ _id: target, businessId, isActive: true }).session(session).lean();
                ensure(from && to, "Choose an active outlet in this business.");
                origin = from.name + " · " + from.city; destination = to.name + " · " + to.city;
                const dest = await Stock.findOne({ businessId, outletId: target, ingredientId, unit }).session(session).lean();
                ensure(dest, "Set opening stock for this ingredient at the destination first.");
                credit(dest, n, send(stock, n).cost);
            } else {
                ensure(prior?.unit === unit && prior.cost != null, "Transfer details incomplete.");
            }
            const entry = dispatch ? send(stock, n) : credit(stock, n, prior!.cost!);
            const preview = { ...entry, name, origin, destination, amount: n, unit, state };
            if (!confirm) return { ...preview, version: stock.version };
            ensure(version === stock.version, "Stock changed. Review again.");
            const update = await Stock.updateOne({ ...filter, version }, {
                $set: { balance: entry.after, valuePaise: entry.remaining, updatedBy: userId },
                $inc: { version: 1 }
            }, { session, runValidators: true });
            ensure(update.modifiedCount === 1, "Stock changed. Refresh history.");
            if (dispatch) {
                await Transfer.create([{
                    ...ref, source: outletId, target, origin, destination, ingredientId, name, unit, amount: n, cost: entry.cost,
                    state, at, by: userId, signature, note: note.trim()
                }], { session, ordered: true });
            } else {
                const closed = await Transfer.updateOne({ ...ref, state: "In transit", source: prior!.source, target: prior!.target },
                    { $set: { state, closedAt: at, closedBy: userId } }, { session });
                ensure(closed.modifiedCount === 1, "Transfer already closed.");
            }
            await Event.create([{
                ...filter, _id: ref._id + (dispatch ? ":out" : ":close"), name, unit, at, event, by: userId,
                before: entry.before, after: entry.after, delta: dispatch ? -n : n, changePaise: dispatch ? -entry.cost : entry.cost,
                reference: "#" + key.slice(0, 8) + " · " + origin + " → " + destination
            }], { session, ordered: true });
            return preview;
        }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
        res.json({ outletId, result });
    } catch (e) {
        if (e instanceof TransferError) { res.status(409).json({ message: e.message }); return; }
        res.status(503).json({ message: "Result unconfirmed. Refresh transfer history before retrying." });
    }
};
transferRoutes.post("/preview", change(false));
transferRoutes.post("/confirm", change(true));
