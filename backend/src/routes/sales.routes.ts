import { Router } from "express";
import { requireBusinessAccess,type BusinessAccess } from "../middlewares/business.middleware";
import { Order } from "./saveOrder";
import { activeStages,sales,weekStart,type SaleRow } from "../services/sales";

export const salesRoutes=Router({mergeParams:true});
salesRoutes.get("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    const outlet=String((req.params as Record<string,string>).outletId).toLowerCase();
    if(!a?.userId||!a.businessId||a.outletId!==outlet||!["OWNER","MANAGER"].includes(a.role)){
        res.status(403).json({message:"Dashboard access denied."});return;
    }
    const {businessId,outletId}=a;
    try{
        const now=new Date(),start=weekStart(now),stats=sales(now);
        const cursor=Order.find({businessId,outletId,$or:[
            {createdAt:{$gte:start}},{"payment.at":{$gte:start}},{status:{$in:activeStages}}
        ]}).select("cancellation.refundDue rounds createdAt status paymentStatus payment.at payment.amount payment.parts payment.method snapshot.mode snapshot.payable snapshot.tax snapshot.discount snapshot.lines.name snapshot.lines.productId snapshot.lines.quantity")
            .maxTimeMS(10000).lean().cursor();
        for await(const row of cursor)stats.add(row as unknown as SaleRow);
        res.json({outletId,...stats.report()});
    }catch{res.status(500).json({message:"Could not verify sales data."});}
});
