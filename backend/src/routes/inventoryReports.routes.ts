import {loadPrepared} from "./loadPrepared";
import mongoose from "mongoose";
import {inventory,type Source} from "../services/inventoryReports";
import { Router } from "express";
import { requireBusinessAccess,type BusinessAccess } from "../middlewares/business.middleware";
import {Stock} from "./stock.routes";
import {Ingredient} from "./ingredients.routes";
import { range } from "../services/reports";

export const inventoryReportsRoutes=Router({mergeParams:true});
inventoryReportsRoutes.get("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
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
        const options={maxTimeMS:15000,projection:{_id:0,lines:1,at:1,orderId:1,createdAt:1,invoice:1,supplier:1,total:1}};
        const [items,stocks,purchases,kitchen,transfers,changes]=await Promise.all([
            Ingredient.find({businessId}).select("name unit active").maxTimeMS(15000).limit(5001).lean(),
            Stock.find(scope).select("ingredientId unit opening balance minimum valuePaise createdAt").maxTimeMS(15000).limit(5001).lean(),
            db.collection("stock_purchases").find({...scope,createdAt:within},options).limit(5001).toArray(),
            db.collection("kitchen_movements").find({...scope,at:within},options).limit(5001).toArray(),
            db.collection("stock_transfer_events").find({...scope,at:within},{maxTimeMS:15000}).limit(5001).toArray(),
            db.collection("stock_adjustments").find({...scope,at:within},{maxTimeMS:15000,projection:{signature:0}}).limit(5001).toArray()
        ]);
        if([items,stocks,purchases,kitchen,changes,transfers].some(rows=>rows.length>5000)){
            res.status(413).json({message:"Report exceeds 5,000 records per source. Try a shorter period."});return;
        }
        const source={items:items.map(i=>({id:String(i._id),name:i.name,unit:i.unit,active:i.active})),stocks,purchases,kitchen,changes,transfers} as unknown as Source;
        res.json({outletId,from,to,asOf:new Date(),tables:inventory(source,span,await loadPrepared(scope,span))});
    }catch{res.status(503).json({message:"Unable to verify inventory. Try a shorter period or check saved records."});}
});
