import mongoose,{Schema} from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Product} from "../models/Product";
import {Ingredient} from "./ingredients.routes";
import {Stock} from "./stock.routes";
import {recipeKey,parts,estimate,InvalidRecipe} from "../services/recipes";

const line=new Schema({
    ingredientId:{type:String,required:true},unit:{type:String,required:true},
    name:{type:String,required:true},amount:{type:Number,required:true,min:1}
},{_id:false});
const schema=new Schema({
    _id:{type:String,required:true},businessId:{type:String,required:true,index:true},
    productId:{type:String,required:true},variantId:{type:String,required:true},
    lines:{type:[line],required:true},version:{type:Number,required:true},
    updatedBy:{type:String,required:true}
},{timestamps:true,versionKey:false});
export const Recipe=mongoose.model("CafeRecipe",schema,"product_recipes");
export const recipeRoutes=Router({mergeParams:true});
recipeRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
recipeRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||String(req.params.outletId).toLowerCase()!==a.outletId||
       !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Recipe access denied."});return;
    }
    next();
});
async function catalog({businessId,outletId}:BusinessAccess){
    const [products,ingredients,stocks]=await Promise.all([
        Product.find({businessId,isActive:true}).select("name variants").sort({name:1}).lean(),
        Ingredient.find({businessId}).select("name unit active").sort({nameKey:1}).lean(),
        Stock.find({businessId,outletId}).select("ingredientId unit balance valuePaise").lean()
    ]);
    const items=ingredients.map(i=>({id:String(i._id),name:i.name,unit:i.unit,active:!!i.active}));
    const sizes=products.flatMap(p=>p.variants.filter(v=>v.isActive).map(v=>({
        productId:String(p._id),variantId:String(v._id),product:p.name,size:v.name
    })));
    return {items,sizes,stocks};
}
recipeRoutes.get("/",async(_req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const [{items,sizes,stocks},recipes]=await Promise.all([catalog(a),Recipe.find({businessId:a.businessId}).lean()]);
        const map=new Map(recipes.map(r=>[r._id,r] as const));
        const rows=sizes.map(s=>{
            const r=map.get(recipeKey(a.businessId,s.productId,s.variantId));
            return {...s,version:r?.version??0,detail:r?estimate(r.lines,items,stocks):null};
        });
        res.json({outletId:a.outletId,owner:a.role==="OWNER",items:items.filter(i=>i.active),rows});
    }catch{res.status(503).json({message:"Could not load recipes. Check the database connection."});}
});
recipeRoutes.post(["/preview","/save"],async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {businessId,outletId,userId}=a;
    try{
        const {items,sizes,stocks}=await catalog(a);
        const size=sizes.find(s=>s.productId===req.body?.productId&&s.variantId===req.body?.variantId);
        if(!size)throw new InvalidRecipe("Choose an active product and size.");
        const {productId,variantId}=size;
        const version=req.body.version;
        if(!Number.isSafeInteger(version)||version<0)throw new InvalidRecipe("Invalid recipe version.");
        const lines=parts(req.body.lines,items);
        const detail=estimate(lines,items,stocks);
        if(req.path==="/preview"){res.json({outletId,detail});return;}
        if(req.path!=="/save"){res.sendStatus(404);return;}
        const scope={_id:recipeKey(businessId,productId,variantId),businessId,productId,variantId};
        if(version===0)await Recipe.create({...scope,version:1,lines,updatedBy:userId});
        else{
            const result=await Recipe.updateOne({...scope,version},{$set:{lines,updatedBy:userId},$inc:{version:1}},{runValidators:true});
            if(result.modifiedCount!==1){res.status(409).json({message:"Recipe changed. Reopen Recipes to load the latest version."});return;}
        }
        res.json({outletId,detail});
    }catch(e){
        if(e instanceof InvalidRecipe){res.status(400).json({message:e.message});return;}
        if((e as {code?:number})?.code===11000){res.status(409).json({message:"Recipe already exists. Reopen Recipes."});return;}
        res.status(503).json({message:"Request unconfirmed. Reopen Recipes before retrying."});
    }
});
