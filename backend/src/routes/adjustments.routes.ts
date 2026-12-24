import mongoose,{Schema} from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Ingredient} from "./ingredients.routes";
import {Stock} from "./stock.routes";
import {stockKey} from "../services/stock";
import {adjust,AdjustmentError} from "../services/adjustments";

const schema=new Schema({
    _id:String,businessId:String,outletId:String,ingredientId:String,name:String,unit:String,
    kind:String,reason:String,by:String,at:Date,before:Number,after:Number,delta:Number,
    previousPaise:Number,changePaise:Number,remainingPaise:Number,version:Number,signature:String
},{versionKey:false});
schema.index({businessId:1,outletId:1,at:-1,_id:-1});
export const Log=mongoose.model("CafeAdjustment",schema,"stock_adjustments");
export const adjustmentRoutes=Router({mergeParams:true});
adjustmentRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
adjustmentRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
        !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
adjustmentRoutes.get("/",async(req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    const page=Number(req.query.page??0),scope={businessId,outletId};
    if(!Number.isSafeInteger(page)||page<0||page>100000){res.status(400).json({message:"Invalid page."});return;}
    try{
        const rows=await Log.find(scope).select("-signature").sort({at:-1,_id:-1}).skip(page*20).limit(21).lean();
        const stocks=await Stock.find(scope).select("ingredientId balance unit version").lean();
        const items=await Ingredient.find({businessId,active:true,_id:{$in:stocks.map(s=>s.ingredientId)}}).sort({name:1}).lean();
        const index=new Map(stocks.map(s=>[s.ingredientId,s] as const));
        const choices=items.flatMap(i=>{
            const s=index.get(String(i._id));
            return s&&s.unit===i.unit?[{id:s.ingredientId,name:i.name,unit:s.unit,balance:s.balance,version:s.version}]:[];
        });
        res.json({outletId,owner:role==="OWNER",rows:rows.slice(0,20),page,more:rows.length>20,choices});
    }catch{res.status(503).json({message:"Could not load adjustments."});}
});
class Conflict extends Error {}
adjustmentRoutes.post(["/preview","/confirm"],async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    const {id,kind,amount,reason,version,key}=req.body??{};
    if(typeof id!=="string"||!/^[a-f0-9]{24}$/.test(id)||typeof key!=="string"||!/^[a-f0-9]{32}$/.test(key)||
       !Number.isSafeInteger(version)||version<0||typeof amount!=="string"||typeof kind!=="string"||typeof reason!=="string"){
        res.status(400).json({message:"Check adjustment details."});return;
    }
    const confirm=req.path.toLowerCase().replace(/\/$/,"")==="/confirm",scope={businessId,outletId};
    const filter={...scope,_id:stockKey(businessId,outletId,id),ingredientId:id,version};
    const logKey={...scope,_id:businessId+":"+outletId+":"+key};
    const signature=JSON.stringify([userId,id,version,kind,amount,reason]);
    try{
        const result=await mongoose.connection.transaction(async session=>{
            if(confirm){
                const previous=await Log.findOne(logKey).session(session).lean();
                if(previous){
                    if(previous.signature!==signature)throw new Conflict("Request already used. Refresh history.");
                    return previous;
                }
            }
            const item=await Ingredient.findOne({_id:id,businessId,active:true}).session(session).lean();
            const stock=await Stock.findOne(filter).session(session).lean();
            if(!item||!stock||item.unit!==stock.unit)throw new Conflict("Stock changed or unavailable. Refresh and review again.");
            const change=adjust(stock,kind,amount,reason);
            const entry={...logKey,...change,ingredientId:id,name:item.name,by:userId,at:new Date(),version,signature};
            if(confirm){
                const write=await Stock.updateOne(filter,{$set:{balance:change.after,updatedBy:userId,
                    valuePaise:change.remainingPaise},$inc:{version:1}},{session,runValidators:true});
                if(write.modifiedCount!==1)throw new Conflict("Stock changed. Refresh and review again.");
                await Log.create([entry],{session,ordered:true});
            }
            return entry;
        },{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}});
        res.json({outletId,result});
    }catch(e){
        if(e instanceof AdjustmentError||e instanceof Conflict){
            res.status(e instanceof Conflict?409:400).json({message:e.message});return;
        }
        res.status(503).json({message:"Result unconfirmed. Refresh history before retrying."});
    }
});
