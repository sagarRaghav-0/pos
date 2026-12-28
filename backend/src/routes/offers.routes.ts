import {Router} from "express";
import mongoose from "mongoose";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Category} from "../models/Category";
import {Product} from "../models/Product";
import {Outlet} from "../models/Outlet";
import {Order} from "./saveOrder";
import {active,parseOffer,couponCode,type Offer} from "../services/offers";
import {BillError} from "../services/quote";
import {range} from "../services/reports";
import {totals,type Sale,type Movement} from "../services/foodCost";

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
                const group=sales.filter(o=>o.snapshot.promotion.code===p.code);
                const paid=totals(group,costs,[],[]).paid;
                return {...p,active:active(p),orders:paid.orders,net:paid.net,gross:paid.gross,savings:group.reduce((n,o)=>n+o.snapshot.discount,0)};
            });
            res.json({outletId,rows:report,version});return;
        }
        if(op!=="create"&&op!=="toggle")throw new BillError("Invalid offer action.");
        if(b.version!==version)throw new BillError("Offers changed. Refresh first.");
        if(op==="create"){
            const rule=parseOffer(b.rule);
            if(rows.some(p=>p.code===rule.code))throw new BillError("This code is already in use.");
            if(rows.length>=500)throw new BillError("Outlet limit of 500 codes reached.");
            if(rule.target==="Category"&&!await Category.exists({_id:rule.item,businessId,isActive:true}))
                throw new BillError("Category unavailable. Refresh your menu.");
            if(rule.target==="Product"){
                const ids=rule.second?[rule.item,rule.second]:[rule.item];
                if(await Product.countDocuments({_id:{$in:ids},businessId,isActive:true})!==ids.length)
                    throw new BillError("Product unavailable. Refresh your menu.");
            }
            rows.push(rule);
        }else{
            const rule=rows.find(p=>p.code===couponCode(b.code));
            if(!rule||typeof b.enabled!=="boolean")throw new BillError("Check coupon and status.");
            rule.enabled=b.enabled;
        }
        const result=await Outlet.updateOne({...filter,couponRevision:outlet.couponRevision??{$exists:false}},
            {$set:{coupons:rows},$inc:{couponRevision:1}});
        if(!result.modifiedCount){res.status(409).json({message:"Offers changed. Refresh first."});return;}
        res.json({outletId});
    }catch(e){
        res.status(e instanceof BillError?400:500).json({message:e instanceof BillError?e.message:"Could not verify offers. Refresh and check before retrying."});
    }
});
