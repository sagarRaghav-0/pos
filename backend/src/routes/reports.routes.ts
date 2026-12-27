import { Router } from "express";
import { requireBusinessAccess,type BusinessAccess } from "../middlewares/business.middleware";
import { Order } from "./saveOrder";
import { range,report,type RecordRow } from "../services/reports";

export const reportRoutes=Router({mergeParams:true});
reportRoutes.get("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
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
        const stats=report(span),within={$gte:span.start,$lt:span.end};
        const cursor=Order.find({businessId,outletId,$or:[{createdAt:within},{"payment.at":within},{"cancellation.refunds.at":within}]})
            .select("cancellation.refunds.at cancellation.refunds.method cancellation.refunds.amount cancellation.refundDue createdAt status paymentStatus payment.parts payment.method payment.at payment.amount snapshot.subtotal snapshot.discount snapshot.deliveryPaise snapshot.tax snapshot.rules.taxMode snapshot.payable snapshot.lines.name snapshot.lines.quantity snapshot.lines.productId snapshot.lines.linePaise")
            .maxTimeMS(20000).lean().cursor();
        for await(const row of cursor)stats.add(row as unknown as RecordRow);
        res.json({outletId,from,to,...stats.finish()});
    }catch{res.status(500).json({message:"Could not verify the report. Try a shorter range or check saved orders."});}
});
