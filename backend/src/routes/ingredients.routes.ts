import mongoose,{Schema} from "mongoose";
import {Router,type RequestHandler} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {parseIngredient,permitted,units} from "../services/ingredients";

const schema=new Schema({
    businessId:{type:String,required:true,immutable:true},
    name:{type:String,required:true,maxlength:80},
    nameKey:{type:String,required:true},
    category:{type:String,required:true,maxlength:40},
    unit:{type:String,required:true,enum:[...units],immutable:true},
    active:{type:Boolean,default:true},
    version:{type:Number,default:0,required:true},
    createdBy:{type:String,required:true,immutable:true},
    updatedBy:{type:String,required:true}
},{timestamps:true,versionKey:false,autoIndex:false});
schema.index({businessId:1,nameKey:1},{unique:true});
export const Ingredient=mongoose.model("CafeIngredient",schema,"ingredients");
let indexReady:Promise<unknown>|undefined;
async function ensureIndex(){
    indexReady??=Ingredient.createIndexes().catch((e:unknown)=>{indexReady=undefined;throw e;});
    await indexReady;
}
const projection="_id name category unit active version";
export const ingredientRoutes=Router({mergeParams:true});
ingredientRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
ingredientRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||String(req.params.outletId).toLowerCase()!==a.outletId||
        !permitted(a.role,req.method!=="GET"&&req.method!=="HEAD")){
        res.status(403).json({message:"Only owners can change the ingredient list."});return;
    }
    next();
});
ingredientRoutes.get("/",async(_req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    try{
        const rows=await Ingredient.find({businessId}).select(projection).sort({nameKey:1}).lean();
        res.json({outletId,canEdit:role==="OWNER",rows});
    }catch{res.status(500).json({message:"Could not load ingredients."});}
});
const save:RequestHandler=async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    const input=parseIngredient(req.body,req.method==="PATCH");
    if(!input){res.status(400).json({message:"Check ingredient name, category and unit."});return;}
    try{
        await ensureIndex();
        if(!input.editing){
            const row=await Ingredient.create({...input.fields,businessId,createdBy:userId,updatedBy:userId});
            res.status(201).json({outletId,id:String(row._id)});return;
        }
        const id=req.params.id;
        if(typeof id!=="string"||!/^[a-f\d]{24}$/i.test(id)){res.status(400).json({message:"Invalid ingredient ID."});return;}
        const result=await Ingredient.updateOne({_id:id,businessId,version:input.version},
            {$set:{...input.fields,updatedBy:userId},$inc:{version:1}},{runValidators:true});
        if(result.modifiedCount!==1){res.status(409).json({message:"Ingredient changed or unavailable. Close the editor and refresh."});return;}
        res.json({outletId,id});
    }catch(e){
        if((e as {code?:number}|null)?.code===11000){
            res.status(409).json({message:"That name already exists. Check active and archived ingredients."});return;
        }
        res.status(500).json({message:"Save unconfirmed. Refresh before trying again."});
    }
};
ingredientRoutes.post("/",save);
ingredientRoutes.patch("/:id",save);
