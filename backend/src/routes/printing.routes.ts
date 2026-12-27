import {Router} from "express";
import mongoose,{Schema} from "mongoose";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {initialPrint,parsePrint} from "../services/printing";
import {Order} from "./saveOrder";

const Preferences=mongoose.model("CafePrintSettings",new Schema({
    _id:{type:String,required:true},version:{type:Number,required:true},settings:Schema.Types.Mixed,by:String
},{timestamps:true,versionKey:false}));
export const printingRoutes=Router({mergeParams:true});
const staff=["OWNER","MANAGER","CASHIER","KITCHEN"] as const;
printingRoutes.use(requireBusinessAccess(...staff));
printingRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||!staff.includes(a.role)){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
const scope=(a:BusinessAccess)=>a.businessId+"/"+a.outletId;
const manager=(a:BusinessAccess)=>["OWNER","MANAGER"].includes(a.role);
printingRoutes.get("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const row=await Preferences.findById(scope(a)).lean();
        res.json({outletId:a.outletId,canEdit:manager(a),version:row?.version??0,settings:row?.settings??initialPrint});
    }catch{res.status(500).json({message:"Cannot load printer settings."})}
});
printingRoutes.put("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    if(!manager(a)){res.status(403).json({message:"Manager or owner required."});return}
    const {version}=req.body??{};
    if(!Number.isSafeInteger(version)||version<0){res.status(400).json({message:"Reload settings."});return}
    let settings:ReturnType<typeof parsePrint>;
    try{settings=parsePrint(req.body.settings)}catch(e){res.status(400).json({message:e instanceof Error?e.message:"Invalid settings."});return}
    const conflict=()=>{res.status(409).json({message:"Settings changed. Reload before saving."})};
    try{
        const saved=await Preferences.findOneAndUpdate({_id:scope(a),version},
            {$set:{settings,by:a.userId},$inc:{version:1}},
            {upsert:version===0,returnDocument:"after",setDefaultsOnInsert:false}).lean();
        if(!saved)return conflict();
        res.json({outletId:a.outletId,canEdit:true,version:saved.version,settings});
    }catch(e){
        if((e as {code?:number})?.code===11000)return conflict();
        res.status(500).json({message:"Save unconfirmed. Reload settings."});
    }
});
printingRoutes.get("/bill/:id",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess,id=req.params.id;
    if(a.role==="KITCHEN"){res.status(403).json({message:"Billing access required."});return}
    if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)){res.status(400).json({message:"Check reference."});return}
    try{
        const match=req.query.group==="1"?{"payment.tableGroup":id,paymentStatus:"PAID"}:{_id:id};
        const rows=await Order.find({businessId:a.businessId,outletId:a.outletId,...match})
            .select("createdAt status paymentStatus payment.method payment.tableGroup payment.parts payment.received payment.amount payment.change payment.at cancellation.refunds.amount cancellation.refunds.method cancellation.refunds.at cancellation.refundDue snapshot.mode snapshot.table snapshot.lines snapshot.rules snapshot.subtotal snapshot.discount snapshot.tax snapshot.deliveryPaise snapshot.payable")
            .sort({createdAt:1}).limit(51).lean();
        if(!rows.length||rows.length>50){res.status(404).json({message:"Check order history."});return}
        res.json({outletId:a.outletId,rows});
    }catch{res.status(500).json({message:"Cannot load receipt. Use order history."})}
});
