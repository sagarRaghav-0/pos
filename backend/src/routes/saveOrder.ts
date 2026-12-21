import { createHash } from "node:crypto";
import mongoose, { Schema } from "mongoose";
import type { Request, Response } from "express";
import type { BusinessAccess } from "../middlewares/business.middleware";
import { loadBillingRules } from "./billingRules.routes";
import { BillError, quote } from "../services/quote";

const orderSchema = new Schema({
    _id: {type:String,required:true},
    businessId: {type:String,required:true}, outletId: {type:String,required:true},
    createdBy: {type:String,required:true}, status: {type:String,default:"PLACED"},
    paymentStatus: {type:String,default:"UNPAID"},
    payment: {type:Schema.Types.Mixed},
    cancellation: {type:Schema.Types.Mixed},
    kitchenHistory: [{ status: String, at: Date, by: String }],
    snapshot: {type:Schema.Types.Mixed,required:true},
    requestHash: {type:String,required:true},
}, {timestamps:true});
orderSchema.index({businessId:1,outletId:1,status:1,createdAt:1});
orderSchema.index({businessId:1,outletId:1,createdAt:-1});
orderSchema.index({businessId:1,outletId:1,paymentStatus:1,createdAt:-1,_id:-1});
orderSchema.index({businessId:1,outletId:1,"payment.at":-1});
export const Order = mongoose.model("CafePosOrder",orderSchema,"pos_orders");
function digest(value: unknown) {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export async function checkout(req: Request,res: Response,access: BusinessAccess,menu: Parameters<typeof quote>[1]) {
    const {businessId,outletId,userId:createdBy} = access;
    const scope = {businessId,outletId,createdBy};
    const reject = (status:number,message:string) => {res.status(status).json({success:false,message});};
    const saving = req.path.toLowerCase().startsWith("/orders");
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(k=>!(saving ? ["draft","confirmation","orderId"] : ["draft"]).includes(k))) {
        return reject(400,"Invalid order request.");
    }
    const orderId = body.orderId;
    if (saving && (typeof orderId !== "string" || !/^[a-f0-9-]{36}$/.test(orderId) ||
        typeof body.confirmation !== "string" || !/^[a-f0-9]{64}$/.test(body.confirmation))) return reject(400,"Review this order first.");
    const requestHash = digest(body);
    const reply = (snapshot:ReturnType<typeof quote>,status:number) => {
        res.status(status).json({success:true,data:{orderId,outletId,payable:snapshot.payable}});
    };
    async function replay() {
        const prior=await Order.findOne({_id:orderId,...scope}).lean();
        if(!prior)return false;
        if(prior.requestHash !== requestHash) reject(409,"Order reference already used. Check saved orders.");
        else reply(prior.snapshot,200);
        return true;
    }
    try {
        if(saving && await replay())return;
        const rules=await loadBillingRules(businessId);
        const snapshot=quote(body.draft,menu,rules);
        const confirmation=digest({scope,snapshot});
        if(!saving){
            res.json({success:true,data:{outletId,confirmation,snapshot}});
            return;
        }
        if(confirmation!==body.confirmation)return reject(409,"Prices or selections changed. Review the current menu.");
        try{
            await Order.create({_id:orderId,...scope,snapshot,requestHash});
        }catch(e){
            if((e as {code?:number} | null)?.code===11000 && await replay())return;
            throw e;
        }
        reply(snapshot,201);
    } catch(e) {
        if(e instanceof BillError)return reject(400,e.message);
        reject(500,"Unable to confirm this request. Retry with the same reference.");
    }
}
