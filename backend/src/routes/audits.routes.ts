import mongoose,{Schema} from "mongoose";
import {Router,type RequestHandler} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Stock} from "./stock.routes";
import {Ingredient} from "./ingredients.routes";
import {Log as Adjustment} from "./adjustments.routes";
import {stockKey} from "../services/stock";
import {AdjustmentError} from "../services/adjustments";
import {parseAudit,compareCount,totals,AuditError,requireAudit} from "../services/audits";

const schema=new Schema({
    _id:String,businessId:String,outletId:String,by:String,at:Date,reason:String,signature:String,
    shortage:Number,surplus:Number,matched:Number,unknown:Number,known:Number,
    lines:[new Schema({ingredientId:String,name:String,unit:String,before:Number,after:Number,delta:Number,
        previousPaise:Number,changePaise:Number,remainingPaise:Number,version:Number},{_id:false})]
},{versionKey:false});
schema.index({businessId:1,outletId:1,at:-1,_id:-1});
const Audit=mongoose.model("CafeStockAudit",schema,"stock_audits");
export const auditRoutes=Router({mergeParams:true});
auditRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
auditRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    const outlet=String((req.params as Record<string,string>).outletId).toLowerCase();
    if(!a?.userId||!a.businessId||!a.outletId||a.outletId!==outlet||
        !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Audit access denied."});return;
    }
    next();
});
auditRoutes.get("/",async(req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    const scope={businessId,outletId},page=Number(req.query.page??0);
    if(!Number.isSafeInteger(page)||page<0||page>100000){res.status(400).json({message:"Invalid page."});return;}
    try{
        const history=await Audit.find(scope).select("-signature").sort({at:-1,_id:-1}).skip(page*10).limit(11).lean();
        const stocks=await Stock.find(scope).select("ingredientId balance version unit").lean();
        const items=await Ingredient.find({businessId,active:true,_id:{$in:stocks.map(s=>s.ingredientId)}}).sort({name:1}).lean();
        const index=new Map(stocks.map(s=>[s.ingredientId,s] as const));
        const choices=items.flatMap(i=>{
            const s=index.get(String(i._id));
            return s&&s.unit===i.unit?[{id:s.ingredientId,name:i.name,balance:s.balance,unit:s.unit,version:s.version}]:[];
        });
        res.json({outletId,owner:role==="OWNER",history:history.slice(0,10),more:history.length>10,page,choices});
    }catch{res.status(503).json({message:"Cannot load stock audits."});}
});
const handle=(save:boolean):RequestHandler=>async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    try{
        const {key,reason,entries}=parseAudit(req.body);
        const scope={businessId,outletId},ref={...scope,_id:businessId+":"+outletId+":"+key};
        const signature=JSON.stringify([userId,reason,entries]);
        const result=await mongoose.connection.transaction(async session=>{
            const prior=await Audit.findOne(ref).session(session).lean();
            if(prior){
                requireAudit(save&&prior.signature===signature,"Audit already recorded. Refresh history.");
                return {saved:true};
            }
            const at=new Date();
            const lines=[];
            for(const {id,count,version} of entries){
                const filter={...scope,_id:stockKey(businessId,outletId,id),ingredientId:id,version};
                const item=await Ingredient.findOne({_id:id,businessId,active:true}).session(session).lean();
                const s=await Stock.findOne(filter).session(session).lean();
                requireAudit(item&&s&&s.unit===item.unit,"Stock or ingredient changed. Refresh and recount.");
                const line={...compareCount(s,count,item.name,reason),ingredientId:id,name:item.name,version};
                lines.push(line);
                if(save){
                    // Guard even matched rows against a simultaneous stock change.
                    const fields=line.delta?{balance:line.after,valuePaise:line.remainingPaise,updatedBy:userId}:{updatedBy:userId};
                    const write=await Stock.updateOne(filter,{$set:fields,$inc:{version:1}},{session,runValidators:true});
                    requireAudit(write.modifiedCount===1,"Stock changed. Refresh and recount.");
                    if(line.delta){
                        await Adjustment.create([{...scope,...line,_id:ref._id+":audit:"+id,by:userId,at,kind:"Physical count",
                            reason:"Audit #"+key.slice(0,8)+" · "+reason,signature:key}],{session,ordered:true});
                    }
                }
            }
            const record={...ref,by:userId,at,reason,lines,...totals(lines)};
            if(save)await Audit.create([{...record,signature}],{session,ordered:true});
            return save?{saved:true}:record;
        },{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}});
        res.json({outletId,result});
    }catch(e){
        if(e instanceof AuditError||e instanceof AdjustmentError){res.status(409).json({message:e.message});return;}
        res.status(503).json({message:save?"Save unconfirmed. Check history before starting another audit.":"Could not preview counts. Check your connection."});
    }
};
auditRoutes.post("/preview",handle(false));
auditRoutes.post("/confirm",handle(true));
