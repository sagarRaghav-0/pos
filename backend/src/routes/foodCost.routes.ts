import {loadPrepared} from "./loadPrepared";
import mongoose from "mongoose";
import {preparedCost} from "../services/preparedCancellations";
import {costDetails,totals,type Sale,type Movement,type Waste} from "../services/foodCost";
import { Router } from "express";
import { requireBusinessAccess,type BusinessAccess } from "../middlewares/business.middleware";
import { Order } from "./saveOrder";
import { range } from "../services/reports";

export const foodCostRoutes=Router({mergeParams:true});
foodCostRoutes.get("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    const outlet=String((req.params as Record<string,string>).outletId).toLowerCase();
    if(!a?.userId||!a.businessId||a.outletId!==outlet||!["OWNER","MANAGER"].includes(a.role)){
        res.status(403).json({message:"Report access denied."});return;
    }
    const {businessId,outletId}=a;
    const {from,to}=req.query;
    let span:ReturnType<typeof range>;
    try{span=range(from,to);}
    catch{res.status(400).json({message:"Choose 1 to 366 calendar days in order."});return;}
    try{
        const db=mongoose.connection.db;
        if(!db)throw Error();
        const scope={businessId,outletId},within={$gte:span.start,$lt:span.end};
        const movements=db.collection("kitchen_movements");
        const options={projection:{orderId:1,lines:1,_id:0},maxTimeMS:15000};
        const sales=await Order.find({...scope,status:{$ne:"CANCELLED"},paymentStatus:"PAID","payment.at":within})
            .select("rounds payment.amount snapshot.subtotal snapshot.discount snapshot.deliveryPaise snapshot.tax snapshot.payable snapshot.rules.taxMode snapshot.lines.name snapshot.lines.quantity snapshot.lines.productId snapshot.lines.linePaise")
            .maxTimeMS(15000).limit(5001).lean() as unknown as Sale[];
        if(sales.length>5000)throw Error();
        const used=await movements.find({...scope,at:within},options).limit(5001).toArray() as unknown as Movement[];
        const adjustments=await db.collection("stock_adjustments").find({...scope,at:within,kind:{$ne:"Physical count"}},
            {projection:{kind:1,delta:1,changePaise:1},maxTimeMS:15000}).limit(5001).toArray() as unknown as Waste[];
        if(used.length>5000||adjustments.length>5000)throw Error();
        const ids=sales.flatMap(o=>(o.rounds?.length?o.rounds:[{id:o._id}]).map(t=>businessId+":"+outletId+":"+t.id));
        const matched=ids.length?await db.collection<{_id:string;businessId:string;outletId:string;orderId:string;lines:Movement["lines"]}>("kitchen_movements")
            .find({...scope,_id:{$in:ids}},options).toArray():[];
        const result=totals(sales,matched,used,adjustments);
        const cancelled=await loadPrepared(scope,span);
        if(matched.some(m=>cancelled.has(m.orderId)))throw Error("Order changed during report");
        const prepared=preparedCost(cancelled,used,result.afterWaste,result.paid.orders,result.waste.known,result.waste.unknown);
        res.json({outletId,from,to,...result,prepared,details:costDetails(sales,matched,cancelled,used)});
    }catch{res.status(503).json({message:"Could not verify food costs. Try a shorter period or check the saved records."});}
});
