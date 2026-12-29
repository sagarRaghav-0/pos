import {cashOpen,postCash,ShiftClosed} from "./register.routes";
import {cashPart} from "../services/register";
import { editVersion } from "../services/orderEdit";
import { Router } from "express";
import { Order } from "./saveOrder";
import { requireBusinessAccess, type BusinessAccess } from "../middlewares/business.middleware";
import { settlement } from "../services/payments";

export const paymentRoutes = Router({mergeParams:true});
paymentRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER"));
paymentRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a: BusinessAccess | undefined = res.locals.businessAccess;
    if(!a?.userId || !a.businessId || a.outletId !== String(req.params.outletId).toLowerCase() ||
        !["OWNER","MANAGER","CASHIER"].includes(a.role)){
        res.status(403).json({message:"Payment access denied."}); return;
    }
    next();
});
const stages = ["PLACED","PREPARING","READY","HANDED_OFF"];
const fields = "cancellation.refunds.method cancellation.refunds.at cancellation.refunds.amount cancellation.refundDue editNo createdAt status paymentStatus payment snapshot.mode snapshot.table snapshot.lines snapshot.rules snapshot.subtotal snapshot.tax snapshot.discount snapshot.deliveryPaise snapshot.payable";
paymentRoutes.get("/",async(req,res)=>{
    const {outletId,businessId}:BusinessAccess=res.locals.businessAccess;
    const state = req.query.state;
    const page = Number(req.query.page ?? 0);
    if((state!=="PAID" && state!=="UNPAID") || !Number.isSafeInteger(page) || page<0 || page>100000){
        res.status(400).json({message:"Invalid payment filter."});return;
    }
    try{
        const rows=await Order.find({businessId,outletId,paymentStatus:state,status:{$in:state==="PAID"?[...stages,"CANCELLED"]:stages}})
            .select(fields).sort({createdAt:-1,_id:-1}).skip(page*20).limit(21).lean();
        res.json({outletId,cashOpen:await cashOpen({businessId,outletId}),rows:rows.slice(0,20),more:rows.length>20});
    }catch{res.status(500).json({message:"Unable to load orders."});}
});
paymentRoutes.post("/:id",async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    const id=req.params.id;
    if(typeof id!=="string" || !/^[a-f0-9-]{36}$/.test(id)){
        res.status(400).json({message:"Check order ID."});return;
    }
    const {editNo=0,...body}=req.body??{};
    if(!Number.isSafeInteger(editNo)||editNo<0){res.status(400).json({message:"Refresh payments."});return;}
    const filter={...editVersion(editNo),_id:id,businessId,outletId,paymentStatus:"UNPAID",status:{$in:stages}};
    try{
        const order=await Order.findOne(filter).select("snapshot.payable").lean();
        if(!order){res.status(409).json({message:"Order unavailable or already paid. Check Receipts."});return;}
        const due=order.snapshot.payable;
        const amounts=settlement(body,due);
        if(!amounts){res.status(400).json({message:"Check amount and payment method."});return;}
        const payment={...amounts,at:new Date(),by:userId};
        const row=await postCash({businessId,outletId},"cash",cashPart(payment),async session=>Order.findOneAndUpdate({...filter,"snapshot.payable":due},
            {$set:{paymentStatus:"PAID",payment},$inc:{__v:1}},
            {returnDocument:"after",session}).select(fields).lean());
        if(!row){res.status(409).json({message:"Order changed. Check Receipts before retrying."});return;}
        res.json({outletId,row});
    }catch(e){
        if(e instanceof ShiftClosed){res.status(409).json({code:"SHIFT_CLOSED",message:e.message});return}
        res.status(500).json({message:"Payment status unknown. Check Receipts before retrying."});
    }
});
