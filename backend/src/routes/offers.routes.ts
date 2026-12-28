import {Router} from "express";
import mongoose from "mongoose";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Category} from "../models/Category";
import {Product} from "../models/Product";
import {Outlet} from "../models/Outlet";
import {Order} from "./saveOrder";
import {active,changeOffer,campaignCodes,couponCode,type Offer} from "../services/offers";
import {BillError} from "../services/quote";
import {range} from "../services/reports";
import {totals,type Sale,type Movement} from "../services/foodCost";

const auditSchema=new mongoose.Schema({
    businessId:String,outletId:String,campaign:String,version:Number,at:Date,by:String,
    action:String,sourceCode:String,before:mongoose.Schema.Types.Mixed,after:mongoose.Schema.Types.Mixed
},{versionKey:false});
auditSchema.index({businessId:1,outletId:1,campaign:1,version:-1},{unique:true});
const Audit=mongoose.model("CafeOfferChange",auditSchema,"offer_changes");
class Stale extends Error {}
export const offers=Router({mergeParams:true});
offers.post("/",requireBusinessAccess("OWNER","MANAGER","CASHIER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    const b=req.body,op=b?.op;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
       !(a.role==="OWNER"||(op==="list"&&["CASHIER","MANAGER"].includes(a.role)))){
        res.status(403).json({message:"Offer access denied."});return;
    }
    const {businessId,outletId}=a,scope={businessId,outletId},filter={businessId,_id:outletId,isActive:true};
    try{
        const outlet=await Outlet.findOne(filter).select("+coupons +couponRevision").lean();
        if(!outlet)throw new BillError("Outlet unavailable.");
        const rows:Offer[]=outlet.coupons??[],version=outlet.couponRevision??0;
        if(op==="list"){
            res.json({outletId,rows:rows.filter(p=>active(p))});return;
        }
        if(op==="history"){
            const code=couponCode(b.code),p=rows.find(x=>x.code===code);
            if(!p)throw new BillError("Refresh the offers list.");
            const cursor=b.before??Number.MAX_SAFE_INTEGER;
            if(!Number.isSafeInteger(cursor)||cursor<1)throw new BillError("Invalid history cursor.");
            const events=await Audit.find({...scope,campaign:campaignCodes(p)[0],version:{$lt:cursor}})
                .select("at by version action sourceCode before after").sort({version:-1}).limit(21).lean();
            res.json({outletId,events:events.slice(0,20),more:events.length>20});return;
        }
        if(op==="report"){
            let span:ReturnType<typeof range>;
            try{span=range(b.from,b.to)}catch{throw new BillError("Select up to 366 days.");}
            const sales=await Order.find({...scope,"snapshot.promotion.code":{$exists:true},status:{$ne:"CANCELLED"},
                paymentStatus:"PAID","payment.at":{$gte:span.start,$lt:span.end}})
                .select("rounds payment.amount snapshot.promotion.code snapshot.subtotal snapshot.discount snapshot.tax snapshot.deliveryPaise snapshot.payable snapshot.rules.taxMode snapshot.lines.name snapshot.lines.productId snapshot.lines.quantity snapshot.lines.linePaise")
                .limit(5001).lean() as unknown as (Sale & {snapshot:{promotion:{code:string}}})[];
            if(sales.length>5000)throw new BillError("Over 5,000 orders. Shorten the report dates.");
            const ids=sales.flatMap(o=>(o.rounds?.length?o.rounds:[{id:o._id}]).map(t=>businessId+":"+outletId+":"+t.id));
            const db=mongoose.connection.db;
            if(!db)throw Error();
            const costs=ids.length?await db.collection<Movement & {_id:string;businessId:string;outletId:string}>("kitchen_movements")
                .find({...scope,_id:{$in:ids}},{projection:{orderId:1,lines:1,_id:0}}).toArray():[];
            const report=rows.map(p=>{
                const codes=new Set(campaignCodes(p));
                const group=sales.filter(o=>codes.has(o.snapshot.promotion.code));
                const paid=totals(group,costs,[],[]).paid;
                return {...p,active:active(p),orders:paid.orders,net:paid.net,gross:paid.gross,savings:group.reduce((n,o)=>n+o.snapshot.discount,0)};
            });
            res.json({outletId,rows:report,version});return;
        }
        if(b.version!==version)throw new Stale();
        const {updated,next:rule,before,sourceCode}=changeOffer(rows,b,version);
        if(["create","edit","duplicate"].includes(op)){
            if(rule.target==="Category"&&!await Category.exists({_id:rule.item,businessId,isActive:true}))
                throw new BillError("Category unavailable. Refresh your menu.");
            if(rule.target==="Product"){
                const ids=rule.second?[rule.item,rule.second]:[rule.item];
                if(await Product.countDocuments({_id:{$in:ids},businessId,isActive:true})!==ids.length)
                    throw new BillError("Product unavailable. Refresh your menu.");
            }
        }
        await mongoose.connection.transaction(async session=>{
            const result=await Outlet.updateOne({...filter,couponRevision:outlet.couponRevision??{$exists:false}},
                {$set:{coupons:updated},$inc:{couponRevision:1}},{session});
            if(!result.modifiedCount)throw new Stale();
            await Audit.create([{...scope,campaign:campaignCodes(rule)[0],version:version+1,by:a.userId,
                at:new Date(),action:op,sourceCode,before,after:rule}],{session,ordered:true});
        });
        res.json({outletId,code:rule.code});
    }catch(e){
        if(e instanceof Stale){res.status(409).json({message:"Offers changed. Refresh Performance before editing again."});return;}
        res.status(e instanceof BillError?400:500).json({message:e instanceof BillError?e.message:"Could not verify offers. Refresh and check before retrying."});
    }
});
