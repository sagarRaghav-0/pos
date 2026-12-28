import {Outlet} from "../models/Outlet";
import {campaignCodes,active,eligible,applyOffer,singleDiscount,couponCode,type Offer} from "../services/offers";
import {currentRewards} from "../models/RewardChange";
import {Customer} from "../models/Customer";
import {summary,link,istDay,checkOffer} from "../services/loyalty";
import {lockFloor,floorKey,openTables} from "./tableLock";
import {tableKey} from "../services/tables";
import {Held,closeCart} from "./holds.routes";
import {owned} from "../services/holds";
import {randomUUID} from "node:crypto";
import {addItems,appendRound,additionFilter} from "../services/rounds";
import { editFilter, revise } from "../services/orderEdit";
import { createHash } from "node:crypto";
import mongoose, { Schema,type ClientSession } from "mongoose";
import type { Request, Response } from "express";
import type { BusinessAccess } from "../middlewares/business.middleware";
import { loadBillingRules } from "./billingRules.routes";
import { BillError, quote } from "../services/quote";

const orderSchema = new Schema({
    _id: {type:String,required:true},
    businessId: {type:String,required:true}, outletId: {type:String,required:true},
    createdBy: {type:String,required:true}, status: {type:String,default:"PLACED"},
    loyalty:Schema.Types.Mixed,customerId:String,reward:String,birthdayYear:String,
    paymentStatus: {type:String,default:"UNPAID"},
    payment: {type:Schema.Types.Mixed},
    cancellation: {type:Schema.Types.Mixed},
    tableMoves:{type:[Schema.Types.Mixed],default:undefined},
    editNo:{type:Number,default:0},
    edits:[{at:Date,by:String,reason:String,previous:Schema.Types.Mixed,from:Number,to:Number}],
    rounds:{type:Schema.Types.Mixed},
    dispatch: {type:Schema.Types.Mixed},
    kitchenHistory: [{ ticketId:String, status: String, at: Date, by: String }],
    snapshot: {type:Schema.Types.Mixed,required:true},
    requestHash: {type:String,required:true},
}, {timestamps:true});
orderSchema.index({businessId:1,outletId:1,"snapshot.promotion.code":1,status:1});
orderSchema.index({businessId:1,outletId:1,customerId:1,createdAt:-1});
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
        Object.keys(body).some(k=>!(saving ? ["draft","confirmation","orderId","claim","customer","coupon"] : ["draft","claim","customer","coupon"]).includes(k))) {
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
        const original=quote(body.draft,menu,rules);
        if(body.claim!==undefined&&!await Held.exists(owned(access,body.claim))){
            return reject(409,"Cart no longer reserved. Reload held orders.");
        }
        const selection=link(body.customer);
        const day=istDay();
        const settings=selection?await currentRewards({businessId,outletId}):undefined;
        if(settings && (body.customer.version??0)!==settings.version)throw new BillError("Rewards changed. Search for this customer again.");
        const member=selection?{...selection,loyalty:settings?.policy,birthdayYear:selection.reward==="birthday"?day.slice(0,4):undefined}:undefined;
        const outletFilter={businessId,_id:outletId,isActive:true};
        let promo:Offer|undefined;
        if(body.coupon!==undefined){
            const code=couponCode(body.coupon);
            singleDiscount(original.discountInput,member?.reward);
            const location=await Outlet.findOne(outletFilter).select("+coupons").lean();
            promo=(location?.coupons as Offer[]|undefined)?.find(p=>p.code===code);
            if(!promo||!active(promo))throw new BillError("Coupon unavailable at this outlet or time.");
        }
        const snapshot=promo?applyOffer(original,promo,menu):original;
        async function validate(session?:ClientSession){
            if(promo){
                // Serialize final redemptions against other checkouts and administrative changes.
                if(session){
                    const locked=await Outlet.findOneAndUpdate(outletFilter,{$inc:{couponLock:1}},{session,returnDocument:"after",timestamps:false}).select("+coupons").lean();
                    const current=(locked?.coupons as Offer[]|undefined)?.find(x=>x.code===promo?.code);
                    if(!current||!active(current)||JSON.stringify(current)!==JSON.stringify(promo))throw new BillError("Offer changed. Review again.");
                }
                const live={businessId,outletId,status:{$ne:"CANCELLED"}};
                const used={...live,"snapshot.promotion.code":{$in:campaignCodes(promo)}};
                const count=async(f:typeof live)=>{
                    const q=Order.countDocuments(f);
                    if(session)q.session(session);
                    return await q;
                };
                const customerId=member?.customerId;
                const uses=promo.limit?await count(used):0;
                const personal=customerId&&promo.perCustomer?await count(Object.assign({},used,{customerId})):0;
                const prior=customerId&&promo.first?await count(Object.assign({},live,{customerId})):0;
                eligible(promo,customerId,uses,personal,prior>0);
            }
            if(!member||!settings)return;
            if(session&&(await currentRewards({businessId,outletId},session)).version!==settings.version)
                throw new BillError("Rewards changed. Refresh the customer profile.");
            const filter={businessId,outletId,_id:member.customerId};
            const customer=session?await Customer.findOneAndUpdate(filter,{$inc:{revision:1}},{session}).lean():await Customer.findOne(filter).lean();
            if(!customer)throw new BillError("Customer unavailable at this outlet.");
            if(member.reward==="none")return;
            const query=Order.find({businessId,outletId,customerId:member.customerId})
                .select("createdAt payment.at loyalty status paymentStatus reward birthdayYear snapshot.payable snapshot.tax snapshot.deliveryPaise");
            if(session)query.session(session);
            checkOffer(member.reward,snapshot,summary(await query.lean(),customer.birthday,day,settings.policy),settings.policy);
        }
        if(!saving)await validate();
        const confirmation=digest({scope,snapshot,claim:body.claim,member});
        if(!saving){
            res.json({success:true,data:{outletId,confirmation,snapshot}});
            return;
        }
        if(confirmation!==body.confirmation)return reject(409,"Prices or selections changed. Review the current menu.");
        try{
            const record={_id:orderId,...scope,...member,snapshot,requestHash};
            if(!promo&&!member&&body.claim===undefined&&snapshot.mode!=="Dine-in")await Order.create(record);
            else await mongoose.connection.transaction(async session=>{
                await validate(session);
                if(snapshot.mode==="Dine-in"){
                    await lockFloor(floorKey(access),session);
                    const occupied=await Order.find(openTables(access)).select("snapshot.table").session(session).lean();
                    if(occupied.some(o=>tableKey(o.snapshot.table)===tableKey(snapshot.table)))
                        throw new BillError("Table occupied. Use Order history or choose another table.");
                }
                if(body.claim!==undefined){
                const closed=await Held.updateOne(owned(access,body.claim),closeCart(createdBy,orderId),{session});
                if(closed.modifiedCount!==1)throw new BillError("Already placed or reservation expired. Check order history.");
                }
                await Order.create([record],{session,ordered:true});
            });
        }catch(e){
            if((promo||member||body.claim!==undefined||snapshot.mode==="Dine-in") && await replay())return;
            if((e as {code?:number} | null)?.code===11000 && await replay())return;
            throw e;
        }
        reply(snapshot,201);
    } catch(e) {
        if(e instanceof BillError)return reject(400,e.message);
        reject(500,"Unable to confirm this request. Retry with the same reference.");
    }
}

export async function editCheckout(req: Request,res: Response,access: BusinessAccess,menu: Parameters<typeof quote>[1]){
    const {businessId,outletId,userId}=access;
    const {id,editNo,lines,reason,confirmation}=req.body??{};
    const fail=(status:number,message:string)=>res.status(status).json({success:false,message});
    if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)||typeof reason!=="string"||
       reason.trim().length<3||reason.length>200||!Number.isSafeInteger(editNo)||editNo>=50){
        fail(400,"Check the order, reason and 50-edit limit.");return;
    }
    const conflict=()=>fail(409,"Order changed or closed. Go back and refresh order history.");
    try{
        const filter=editFilter(businessId,outletId,id,editNo);
        const order=await Order.findOne(filter).select("snapshot reward loyalty").lean();
        if(!order){conflict();return;}
        const snapshot=revise(order.snapshot,lines,menu,await loadBillingRules(businessId));
        if((order.reward==="points"||order.reward==="birthday")&&(snapshot.subtotal<=snapshot.discount||snapshot.subtotal<(order.loyalty?.minimum??0)))
            throw new BillError("The edited subtotal is too low for this reward.");
        const token=digest({filter,userId,reason,snapshot});
        const {subtotal,tax,discount,deliveryPaise,payable}=snapshot;
        if(confirmation===undefined){
            res.json({outletId,confirmation:token,summary:{lines:snapshot.lines,subtotal,tax,discount,deliveryPaise,payable}});
            return;
        }
        if(confirmation!==token){fail(409,"Prices or details changed. Review again.");return;}
        const previous=order.snapshot;
        const result=await Order.updateOne(filter,{
            $set:{snapshot},$inc:{editNo:1,__v:1},
            $push:{edits:{at:new Date(),by:userId,reason:reason.trim(),previous,from:previous.payable,to:payable}}
        });
        if(result.modifiedCount!==1){conflict();return;}
        res.json({outletId,updated:id,payable});
    }catch(error){
        if(error instanceof BillError){fail(400,error.message);return;}
        fail(500,"Update unconfirmed. Refresh history before retrying.");
    }
}

export async function addCheckout(req:Request,res:Response,access:BusinessAccess,menu:Parameters<typeof quote>[1]){
    const {businessId,outletId,userId}=access;
    const {id,editNo,lines,confirmation}=req.body??{};
    const fail=(code:number,message:string)=>{res.status(code).json({success:false,message});};
    const conflict=()=>fail(409,"Order changed or closed. Refresh order history before adding anything else.");
    if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return fail(400,"Check the order reference.");
    try{
        const filter=additionFilter(businessId,outletId,id,editNo);
        const order=await Order.findOne(filter).select("createdAt status rounds snapshot __v").lean();
        if(!order)return conflict();
        const {snapshot,summary}=addItems(order,lines,menu,await loadBillingRules(businessId));
        const token=digest({filter,userId,summary});
        if(confirmation===undefined){
            res.json({outletId,summary,confirmation:token});return;
        }
        if(confirmation!==token)return fail(409,"Review the new bill again. Menu prices or items changed.");
        const ticketId=randomUUID();
        const rounds=appendRound(order,snapshot,ticketId,userId,new Date());
        const result=await Order.updateOne({...filter,__v:order.__v},{
            $set:{snapshot,rounds,status:"PREPARING"},$inc:{editNo:1,__v:1}
        });
        if(result.modifiedCount!==1)return conflict();
        res.json({outletId,updated:id,ticketId,payable:snapshot.payable});
    }catch(e){
        if(e instanceof BillError)return fail(400,e.message);
        fail(500,"Addition unconfirmed. Check history before retrying.");
    }
}
