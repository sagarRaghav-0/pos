import mongoose,{Schema} from "mongoose";
import {randomUUID,createHash} from "node:crypto";
import {Router,type Request,type Response} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {BillError,type quote} from "../services/quote";
import {available,leaseMs,owned,prepareHold,uuid} from "../services/holds";
import {loadBillingRules} from "./billingRules.routes";

const schema=new Schema({
    _id:{type:String,required:true},businessId:{type:String,required:true},outletId:{type:String,required:true},
    saveKey:String,active:Boolean,revision:Number,label:String,mode:String,table:String,estimate:Number,items:[String],
    draft:Schema.Types.Mixed,savedAt:Date,savedBy:String,until:Date,holder:String,token:String,
    closedAt:Date,closedBy:String,orderId:String
},{versionKey:false});
schema.index({businessId:1,outletId:1,active:1,savedAt:-1});
export const Held=mongoose.model("CafeHeldCart",schema,"held_carts");
export function closeCart(userId:string,orderId?:string){
    return {$set:{active:false,closedBy:userId,closedAt:new Date(),...(orderId?{orderId}:{})},
        $unset:{saveKey:1,draft:1,items:1,label:1,table:1,holder:1,token:1}};
}
const conflict="Cart changed, expired or in use. Refresh held orders.";
function failure(res:Response,e:unknown){
    if(e instanceof BillError)res.status(400).json({message:e.message});
    else if((e as {code?:number})?.code===11000)res.status(409).json({message:"Already submitted. Check held orders."});
    else res.status(500).json({message:"Action unconfirmed. Refresh held orders before retrying."});
}
export async function saveHold(req:Request,res:Response,a:BusinessAccess,menu:Parameters<typeof quote>[1]){
    try{
        const {businessId,outletId,userId}=a;
        const payload=prepareHold(req.body,menu,await loadBillingRules(businessId));
        const id=uuid(req.body.id);
        const saveKey=createHash("sha256").update(JSON.stringify([userId,req.body.claim?.token,payload])).digest("hex");
        const same=()=>Held.exists({_id:id,businessId,outletId,active:true,saveKey,until:new Date(0)});
        const record={...payload,saveKey,savedAt:new Date(),savedBy:userId,until:new Date(0)};
        if(req.body.claim!==undefined){
            const match=owned(a,req.body.claim);
            if(match._id!==id)throw new BillError("Check cart reference.");
            const result=await Held.updateOne(match,{$set:record,$unset:{token:1,holder:1},$inc:{revision:1}});
            if(!result.modifiedCount&&!await same()){res.status(409).json({message:conflict});return;}
        }else{
            try{await Held.create({_id:id,businessId,outletId,active:true,revision:0,...record});}
            catch(err){if((err as {code?:number})?.code!==11000||!await same())throw err;}
        }
        res.json({outletId,id});
    }catch(e){failure(res,e);}
}
export const holdRoutes=Router({mergeParams:true});
holdRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER"));
holdRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.businessId||!a.userId||!["OWNER","MANAGER","CASHIER"].includes(a.role)||
       a.outletId!==String((req.params as Record<string,string>).outletId).toLowerCase()){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
holdRoutes.get("/",async(_req,res)=>{
    const {businessId,outletId}:BusinessAccess=res.locals.businessAccess;
    try{
        const rows=await Held.find({businessId,outletId,active:true})
            .select("revision label mode table estimate items savedAt until").sort({savedAt:-1}).lean();
        res.json({outletId,rows:rows.map(r=>({...r,busy:!!r.until&&r.until.getTime()>Date.now()}))});
    }catch(e){failure(res,e);}
});
holdRoutes.post("/:action",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {outletId,userId}=a;
    const {id,revision,claim}=req.body??{};
    const action=req.params.action;
    try{
        if(action==="resume"){
            const token=randomUUID();
            const row=await Held.findOneAndUpdate(available(a,id,revision),
                {$set:{until:new Date(Date.now()+leaseMs),holder:userId,token},$inc:{revision:1}},
                {returnDocument:"after"}).select("draft label estimate").lean();
            if(row){res.json({outletId,claim:{id,token},draft:row.draft,label:row.label,estimate:row.estimate});return;}
        }else{
            const result=action==="delete"?await Held.updateOne(available(a,id,revision),closeCart(userId)):
                action==="renew"?await Held.updateOne(owned(a,claim),{$set:{until:new Date(Date.now()+leaseMs)}}):
                action==="release"?await Held.updateOne(owned(a,claim),{$set:{until:new Date(0)},$unset:{token:1,holder:1}}):null;
            if(result?.matchedCount){res.json({outletId,ok:true});return;}
        }
        res.status(409).json({message:conflict});
    }catch(e){failure(res,e);}
});
