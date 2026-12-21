import mongoose,{Schema} from "mongoose";
import {Router,type RequestHandler} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Ingredient} from "./ingredients.routes";
import {stockKey,stockInput,level} from "../services/stock";

const schema=new Schema({
    _id:{type:String,required:true},
    businessId:{type:String,required:true,immutable:true},
    outletId:{type:String,required:true,immutable:true},
    ingredientId:{type:String,required:true,immutable:true},
    unit:{type:String,required:true,immutable:true},
    opening:{type:Number,required:true,min:0,immutable:true},
    openedBy:{type:String,required:true,immutable:true},
    balance:{type:Number,required:true,min:0},
    valuePaise:{type:Number,min:0},
    minimum:{type:Number,required:true,min:0},
    updatedBy:{type:String,required:true},
    version:{type:Number,default:0,required:true}
},{timestamps:true,versionKey:false});
schema.index({businessId:1,outletId:1,ingredientId:1},{unique:true});
export const Stock=mongoose.model("CafeOutletStock",schema,"outlet_stock");
export const stockRoutes=Router({mergeParams:true});
stockRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
stockRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||String(req.params.outletId).toLowerCase()!==a.outletId||
       !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Owner access required to change stock."});return;
    }
    next();
});
stockRoutes.get("/",async(_req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    try{
        const [items,stocks]=await Promise.all([
            Ingredient.find({businessId}).select("name category unit active").sort({nameKey:1}).lean(),
            Stock.find({businessId,outletId}).select("ingredientId opening balance minimum version createdAt").lean()
        ]);
        const map=new Map(stocks.map(r=>[r.ingredientId,r] as const));
        const rows=items.flatMap(i=>{
            const id=String(i._id),r=map.get(id);
            if(!i.active&&!r)return [];
            return [{id,name:i.name,category:i.category,unit:i.unit,active:i.active,level:level(r),
                stock:r?{balance:r.balance,opening:r.opening,minimum:r.minimum,version:r.version,at:r.createdAt}:null}];
        });
        res.json({outletId,canEdit:role==="OWNER",rows});
    }catch{res.status(500).json({message:"Could not load outlet stock."});}
});
const save:RequestHandler=async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    const ingredientId=req.params.id;
    if(typeof ingredientId!=="string"||!/^[a-f0-9]{24}$/.test(ingredientId)){
        res.status(400).json({message:"Invalid ingredient."});return;
    }
    const scope={businessId,outletId,ingredientId,_id:stockKey(businessId,outletId,ingredientId)};
    try{
        const item=await Ingredient.findOne({_id:ingredientId,businessId,active:true}).select("unit").lean();
        if(!item){res.status(409).json({message:"Ingredient unavailable. Refresh the list."});return;}
        const input=stockInput(req.body,item.unit,req.method==="POST");
        if(!input){res.status(400).json({message:"Check quantities and units."});return;}
        if(input.first){
            // An insert with a stable ID is atomic, including when two requests arrive together.
            await Stock.create({...scope,unit:item.unit,opening:input.balance,balance:input.balance,
                minimum:input.minimum,openedBy:userId,updatedBy:userId});
            res.status(201).json({outletId,ingredientId});return;
        }
        const result=await Stock.updateOne({...scope,version:input.version},
            {$set:{minimum:input.minimum,updatedBy:userId},$inc:{version:1}},{runValidators:true});
        if(result.modifiedCount!==1){res.status(409).json({message:"Stock changed. Close the editor and refresh."});return;}
        res.json({outletId,ingredientId});
    }catch(e){
        if((e as {code?:number}|null)?.code===11000){
            res.status(409).json({message:"Opening stock already exists. Close the editor and refresh."});return;
        }
        res.status(500).json({message:"Save unconfirmed. Refresh before retrying."});
    }
};
stockRoutes.post("/:id",save);
stockRoutes.patch("/:id",save);
