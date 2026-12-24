import mongoose,{Schema} from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {AddonGroup} from "../models/AddonGroup";
import {Ingredient} from "./ingredients.routes";
import {Stock} from "./stock.routes";
import {parts,estimate,InvalidRecipe} from "../services/recipes";

import {mappingKey,usage} from "../services/addonUsage";

const line=new Schema({
    ingredientId:{type:String,required:true},unit:{type:String,required:true},
    name:{type:String,required:true},amount:{type:Number,required:true,min:1}
},{_id:false});
const schema=new Schema({
    _id:{type:String,required:true},businessId:{type:String,required:true,index:true},
    groupId:{type:String,required:true},optionId:{type:String,required:true},
    lines:{type:[line],required:true},version:{type:Number,required:true},
    updatedBy:{type:String,required:true}
},{timestamps:true,versionKey:false});
export const AddonMapping=mongoose.model("CafeAddonMapping",schema,"addon_mappings");
export const mappingRoutes=Router({mergeParams:true});
mappingRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
mappingRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||String(req.params.outletId).toLowerCase()!==a.outletId||
       !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Mapping access denied."});return;
    }
    next();
});
async function catalog({businessId,outletId}:BusinessAccess){
    const [groups,ingredients,stocks]=await Promise.all([
        AddonGroup.find({businessId,isActive:true}).select("name options").sort({name:1}).lean(),
        Ingredient.find({businessId}).select("name unit active").sort({nameKey:1}).lean(),
        Stock.find({businessId,outletId}).select("ingredientId unit balance valuePaise").lean()
    ]);
    const items=ingredients.map(i=>({id:String(i._id),name:i.name,unit:i.unit,active:!!i.active}));
    const choices=groups.flatMap(p=>p.options.filter(v=>v.isActive).map(v=>({
        groupId:String(p._id),optionId:String(v._id),group:p.name,option:v.name
    })));
    return {items,choices,stocks};
}
mappingRoutes.get("/",async(_req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const [{items,choices,stocks},recipes]=await Promise.all([catalog(a),AddonMapping.find({businessId:a.businessId}).lean()]);
        const map=new Map(recipes.map(r=>[r._id,r] as const));
        const rows=choices.map(s=>{
            const r=map.get(mappingKey(a.businessId,s.groupId,s.optionId));
            return {...s,version:r?.version??0,detail:r?estimate(r.lines,items,stocks):null};
        });
        res.json({outletId:a.outletId,owner:a.role==="OWNER",items:items.filter(i=>i.active),rows});
    }catch{res.status(503).json({message:"Could not load add-on mappings. Check the database connection."});}
});
mappingRoutes.post(["/preview","/save"],async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {businessId,outletId,userId}=a;
    try{
        const {items,choices,stocks}=await catalog(a);
        const size=choices.find(s=>s.groupId===req.body?.groupId&&s.optionId===req.body?.optionId);
        if(!size)throw new InvalidRecipe("Choose an active add-on group and option.");
        const {groupId,optionId}=size;
        const version=req.body.version;
        if(!Number.isSafeInteger(version)||version<0)throw new InvalidRecipe("Invalid mapping version.");
        const lines=parts(req.body.lines,items);
        const detail=estimate(lines,items,stocks);
        if(req.path==="/preview"){
            const {count,portions}=req.body;
            if(![count,portions].every(n=>Number.isSafeInteger(n)&&n>0&&n<=99))
                throw new InvalidRecipe("Use whole numbers between 1 and 99 for the preview.");
            const scaled=usage([],count,[{groupId,optionId,portions}],[{groupId,optionId,lines}]);
            res.json({outletId,detail,scaled:estimate(scaled,items,stocks)});return;
        }
        if(req.path!=="/save"){res.sendStatus(404);return;}
        const scope={_id:mappingKey(businessId,groupId,optionId),businessId,groupId,optionId};
        if(version===0)await AddonMapping.create({...scope,version:1,lines,updatedBy:userId});
        else{
            const result=await AddonMapping.updateOne({...scope,version},{$set:{lines,updatedBy:userId},$inc:{version:1}},{runValidators:true});
            if(result.modifiedCount!==1){res.status(409).json({message:"Mapping changed. Reopen Add-on mappings to load the latest version."});return;}
        }
        res.json({outletId,detail});
    }catch(e){
        if(e instanceof InvalidRecipe){res.status(400).json({message:e.message});return;}
        if((e as {code?:number})?.code===11000){res.status(409).json({message:"Mapping already exists. Reopen Add-on mappings."});return;}
        res.status(503).json({message:"Request unconfirmed. Reopen Add-on mappings before retrying."});
    }
});
