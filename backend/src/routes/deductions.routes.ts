import {progress} from "../services/rounds";
import {advance,type Stage} from "../services/kitchen";
import { editVersion } from "../services/orderEdit";
import mongoose,{Schema} from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Order} from "./saveOrder";
import {Recipe} from "./recipes.routes";
import {AddonMapping} from "./addonMappings.routes";
import {Stock} from "./stock.routes";
import {Ingredient} from "./ingredients.routes";
import {mappingKey} from "../services/addonUsage";
import {recipeKey} from "../services/recipes";
import {stockKey} from "../services/stock";
import {requirements,plan,StockConflict} from "../services/deductions";

const policySchema=new Schema({
    _id:String,businessId:String,outletId:String,enabled:Boolean,version:Number,updatedBy:String
},{timestamps:true,versionKey:false});
const Policy=mongoose.model("CafeDeductionPolicy",policySchema,"deduction_policies");
const schema=new Schema({
    _id:String,businessId:String,outletId:String,orderId:String,at:Date,by:String,
    lines:[new Schema({ingredientId:String,name:String,unit:String,amount:Number,before:Number,after:Number,
        costPaise:Number,remainingPaise:Number,version:Number},{_id:false})]
},{versionKey:false});
schema.index({businessId:1,outletId:1,at:-1,_id:-1});
const Movement=mongoose.model("CafeKitchenMovement",schema,"kitchen_movements");
const key=(a:BusinessAccess)=>({businessId:a.businessId,outletId:a.outletId,_id:a.businessId+":"+a.outletId});
export async function advanceTicket(a:BusinessAccess,orderId:string,id:string,from:Stage,editNo:number){
    const {businessId,outletId,userId}=a;
    const filter={...editVersion(editNo),businessId,outletId,_id:orderId,status:{$in:["PLACED","PREPARING","READY"]}};
    const scope={businessId,outletId};
    await mongoose.connection.transaction(async session=>{
        const policy=from==="PLACED"?await Policy.findOne(key(a)).session(session).lean():null;
        const at=new Date(),status=advance(from);
        const order=await Order.findOne(filter).select("snapshot.lines rounds status createdAt __v").session(session).lean();
        if(!order)throw new StockConflict("Ticket changed. Refresh the kitchen board.");
        const next=progress(order,id,from);
        if(policy?.enabled){
            const lines=next.lines;
            const recipeIds=lines.map(l=>recipeKey(businessId,l.productId,l.variant.variantId));
            const mappingIds=lines.flatMap(l=>l.extras.map(e=>mappingKey(businessId,e.groupId,e.optionId)));
            const recipes=await Recipe.find({businessId,_id:{$in:recipeIds}}).session(session).lean();
            const mappings=await AddonMapping.find({businessId,_id:{$in:mappingIds}}).session(session).lean();
            const parts=requirements(lines,recipes,mappings);
            const ids=parts.map(p=>p.ingredientId);
            const ingredients=await Ingredient.find({businessId,active:true,_id:{$in:ids}}).session(session).lean();
            const stocks=await Stock.find({...scope,ingredientId:{$in:ids}}).session(session).lean();
            const changes=plan(parts,stocks,ingredients.map(i=>({id:String(i._id),name:i.name,unit:i.unit})));
            for(const c of changes){
                const {ingredientId,version,unit}=c;
                const result=await Stock.updateOne({...scope,ingredientId,version,unit,balance:c.before,
                    _id:stockKey(businessId,outletId,ingredientId)},
                    {$inc:{version:1},$set:{balance:c.after,updatedBy:userId,
                    ...(c.remainingPaise===null?{}:{valuePaise:c.remainingPaise})}},{session,runValidators:true});
                if(result.modifiedCount!==1)throw new StockConflict("Stock changed. Refresh the ticket and retry.");
            }
            await Movement.create([{...scope,_id:key(a)._id+":"+id,orderId:id,at,by:userId,lines:changes}],{session,ordered:true});
        }
        const result=await Order.updateOne({...filter,__v:order.__v},{$set:{status:next.status,rounds:next.rounds},$inc:{__v:1},$push:{kitchenHistory:{ticketId:id,status,at,by:userId}}},{session});
        if(result.modifiedCount!==1)throw new StockConflict("Ticket changed. Refresh the kitchen board.");
    },{readConcern:{level:"snapshot"},writeConcern:{w:"majority"}});
}
export const movementRoutes=Router({mergeParams:true});
movementRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
movementRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
        !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
movementRoutes.get("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {businessId,outletId}=a;
    const page=Number(req.query.page??0);
    if(!Number.isSafeInteger(page)||page<0||page>100000){res.status(400).json({message:"Invalid page."});return;}
    try{
        const policy=await Policy.findOne(key(a)).lean();
        const rows=await Movement.find({businessId,outletId}).sort({at:-1,_id:-1}).skip(page*20).limit(21).lean();
        res.json({outletId,owner:a.role==="OWNER",enabled:!!policy?.enabled,version:policy?.version??0,page,
            rows:rows.slice(0,20),more:rows.length>20});
    }catch{res.status(503).json({message:"Cannot load movements. Check your connection."});}
});
movementRoutes.post("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {enabled,version}=req.body??{};
    if(typeof enabled!=="boolean"||!Number.isSafeInteger(version)||version<0){
        res.status(400).json({message:"Invalid settings."});return;
    }
    try{
        const fields={enabled,updatedBy:a.userId};
        if(!version)await Policy.create({...key(a),...fields,version:1});
        else{
            const result=await Policy.updateOne({...key(a),version},{$set:fields,$inc:{version:1}});
            if(result.modifiedCount!==1)throw new StockConflict();
        }
        res.json({outletId:a.outletId});
    }catch{res.status(409).json({message:"Change unconfirmed. Refresh before retrying."});}
});
