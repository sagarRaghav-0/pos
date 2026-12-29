import {cashOpen,postCash,ShiftClosed} from "./register.routes";
import {logQuery,cancellationLog,type LogOrder} from "../services/cancellationLog";
import {refundRequest,applyRefund} from "../services/refunds";
import {paidCancellation} from "../services/paidCancellation";
import { editVersion } from "../services/orderEdit";
import { Router } from "express";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { Order } from "./saveOrder";
import { cancellation, filters, managers } from "../services/history";

export const historyRoutes=Router({mergeParams:true});
historyRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER"));
historyRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId || !a.businessId || a.outletId!==String(req.params.outletId).toLowerCase() ||
        !(managers(a.role)||a.role==="CASHIER")){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
historyRoutes.get("/",async(req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    let query:ReturnType<typeof filters>;
    try{query=filters(req.query);}
    catch{res.status(400).json({message:"Check the reference, filters and date range."});return;}
    try{
        const rows=await Order.find({businessId,outletId,...query.where})
            .select((managers(role)?"cancellation.refunds ":"cancellation.refunds.amount cancellation.refunds.method cancellation.refunds.at cancellation.refunds.id cancellation.refunds.reason ")+"tableMoves payment.tableGroup __v cancellation.refundStatus cancellation.refundDue cancellation.previousStatus rounds kitchenHistory.ticketId editNo edits.reason edits.at edits.from edits.to createdAt paymentStatus status payment.parts payment.method payment.amount payment.at payment.received payment.change snapshot.lines snapshot.mode snapshot.table snapshot.rules snapshot.discount snapshot.subtotal snapshot.tax snapshot.deliveryPaise snapshot.payable cancellation.at cancellation.reason kitchenHistory.at kitchenHistory.status")
            .sort({createdAt:-1,_id:-1}).skip(query.page*20).limit(21).lean();
        res.json({outletId,cashOpen:await cashOpen({businessId,outletId}),canCancel:managers(role),rows:rows.slice(0,20),more:rows.length>20});
    }catch{res.status(500).json({message:"Could not load order history."});}
});
historyRoutes.post("/:id/cancel",async(req,res)=>{
    const {businessId,outletId,userId,role}:BusinessAccess=res.locals.businessAccess;
    if(!managers(role)){res.status(403).json({message:"Manager or owner required."});return;}
    const {editNo=0,...body}=req.body??{};
    if(!Number.isSafeInteger(editNo)||editNo<0){res.status(400).json({message:"Refresh history."});return;}
    const input=cancellation(role,req.params.id,body);
    if(!input){res.status(400).json({message:"Enter a reason of 3–200 characters."});return;}
    const {reason,...match}=input;
    try{
        const result=await Order.updateOne({...match,businessId,outletId,...editVersion(editNo)},
            {$set:{status:"CANCELLED",cancellation:{by:userId,at:new Date(),reason}},$inc:{__v:1}});
        if(result.modifiedCount!==1){
            res.status(409).json({message:"Order unavailable or changed. Refresh before continuing."});return;
        }
        res.json({outletId,cancelled:input._id});
    }catch{res.status(500).json({message:"Cancellation unconfirmed. Refresh to check the order."});}
});

historyRoutes.post("/:id/cancel-paid",async(req,res)=>{
    const access:BusinessAccess=res.locals.businessAccess;
    if(!managers(access.role)){res.status(403).json({message:"Manager or owner required."});return;}
    const plan=paidCancellation(access,req.params.id,req.body,new Date());
    if(!plan){res.status(400).json({message:"Check the reason and refresh order history."});return;}
    try{
        const result=await Order.updateOne(plan.filter,plan.update);
        if(result.modifiedCount!==1){
            res.status(409).json({message:"Order changed or already cancelled. Refresh order history."});return;
        }
        res.json({outletId:access.outletId,cancelled:plan.filter._id,refundDue:plan.update.$set.cancellation.refundDue});
    }catch{res.status(500).json({message:"Cancellation unconfirmed. Refresh order history before retrying."});}
});

historyRoutes.post("/:id/refund",async(req,res)=>{
    const access:BusinessAccess=res.locals.businessAccess;
    if(!managers(access.role)){res.status(403).json({message:"Manager or owner required."});return;}
    const request=refundRequest(access,req.params.id,req.body);
    if(!request){res.status(400).json({message:"Check refund details and confirmation."});return;}
    const conflict=()=>{res.status(409).json({message:"Balance changed or unavailable. Refresh and check refund history."});};
    try{
        const row=await Order.findOne(request.filter).select("cancellation payment.method payment.parts payment.amount snapshot.payable").lean();
        if(!row||row.payment?.amount!==row.snapshot?.payable){conflict();return;}
        const cancellation=applyRefund(request,row.cancellation,row.payment?.amount,new Date(),row.payment);
        if(!cancellation){conflict();return;}
        // Match the reviewed version and balance again so a replay cannot append twice.
        const result=await postCash(access,"refunds",request.entry.method==="Cash"?request.entry.amount:0,
            async session=>{
                const update=Order.updateOne(request.filter,{$set:{cancellation},$inc:{__v:1}});
                if(session)update.session(session);
                return (await update).modifiedCount;
            });
        if(result!==1){conflict();return;}
        res.json({outletId:access.outletId,orderId:request.filter._id,refundDue:cancellation.refundDue});
    }catch(e){
        if(e instanceof ShiftClosed){res.status(409).json({code:"SHIFT_CLOSED",message:e.message});return}
        res.status(500).json({message:"Recording unconfirmed. Check history before trying again."});
    }
});

historyRoutes.get("/cancellations",async(req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    if(!managers(role)){res.status(403).json({message:"Manager or owner required."});return;}
    let query:ReturnType<typeof logQuery>;
    try{query=logQuery(req.query);}
    catch{res.status(400).json({message:"Choose 1–366 days and check the order reference."});return;}
    try{
        const orders=await Order.find({businessId,outletId,...query.where})
            .select("snapshot.mode snapshot.table snapshot.payable paymentStatus payment.method payment.parts payment.amount cancellation")
            .maxTimeMS(15000).limit(1001).lean();
        if(orders.length>1000){res.status(422).json({message:"Over 1,000 matches. Narrow the dates or enter an order reference."});return;}
        res.json({outletId,...cancellationLog(orders as unknown as LogOrder[],query.span)});
    }catch{res.status(500).json({message:"Unable to verify cancellation history. Check the records or narrow the search."});}
});
