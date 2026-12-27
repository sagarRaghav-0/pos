import mongoose,{Schema} from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Ingredient} from "./ingredients.routes";
import {Stock} from "./stock.routes";
import {stockKey} from "../services/stock";
import {InputError,check,clean,invoiceNumber,parseLines,receive} from "../services/purchases";

const supplierSchema=new Schema({
    businessId:String,name:String,key:String,phone:String,active:Boolean,version:Number,updatedBy:String
},{timestamps:true,versionKey:false});
supplierSchema.index({businessId:1,key:1},{unique:true});
const Supplier=mongoose.model("CafeSupplier",supplierSchema,"cafe_suppliers");
const purchaseSchema=new Schema({
    _id:String,businessId:String,outletId:String,supplierId:String,supplier:String,invoice:String,
    recordedBy:String,total:Number,lines:[new Schema({
        ingredientId:String,name:String,unit:String,before:Number,previousValue:Number,added:Number,cost:Number,after:Number,valuePaise:Number
    },{_id:false})]
},{timestamps:true,versionKey:false});
purchaseSchema.index({businessId:1,outletId:1,createdAt:-1,_id:-1});
const Purchase=mongoose.model("CafePurchase",purchaseSchema,"stock_purchases");
let ready:Promise<unknown>|undefined;
async function init(){
    ready??=Promise.all([Supplier.createIndexes(),Purchase.createIndexes()]).catch((e:unknown)=>{ready=undefined;throw e;});
    await ready;
}
export const purchaseRoutes=Router({mergeParams:true});
purchaseRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
purchaseRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess|undefined=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
        !(a.role==="OWNER"||(a.role==="MANAGER"&&["GET","HEAD"].includes(req.method)))){
        res.status(403).json({message:"Owner access required for changes."});return;
    }
    next();
});
function failure(e:unknown,duplicate:string){
    if(e instanceof InputError)return {status:400,message:e.message};
    if((e as {code?:number}|null)?.code===11000)return {status:409,message:duplicate};
    return {status:503,message:"Could not confirm the result. Refresh history before retrying with the same invoice number."};
}
purchaseRoutes.get("/",async(req,res)=>{
    const {businessId,outletId,role}:BusinessAccess=res.locals.businessAccess;
    try{
        await init();
        const page=Number(req.query.page??0);
        check(Number.isSafeInteger(page)&&page>=0&&page<=100000,"Invalid page.");
        const [suppliers,items,stocks,history]=await Promise.all([
            Supplier.find({businessId}).select("name phone active version").sort({name:1}).lean(),
            Ingredient.find({businessId,active:true}).select("name unit").sort({nameKey:1}).lean(),
            Stock.find({businessId,outletId}).select("ingredientId unit balance valuePaise version").lean(),
            Purchase.find({businessId,outletId}).select("supplier invoice createdAt total lines").sort({createdAt:-1,_id:-1}).skip(page*20).limit(21).lean()
        ]);
        const names=new Map(items.map(i=>[String(i._id),i.name] as const));
        const rows=stocks.filter(r=>names.has(r.ingredientId)).map(r=>({...r,name:names.get(r.ingredientId)}));
        res.json({outletId,owner:role==="OWNER",suppliers,rows,history:history.slice(0,20),more:history.length>20,page});
    }catch(e){const f=failure(e,"Refresh suppliers.");res.status(f.status).json(f);}
});
purchaseRoutes.post("/suppliers",async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    try{
        await init();
        const b=req.body,name=clean(b?.name),phone=clean(b?.phone);
        check(name.length>=2&&name.length<=80&&(!phone||/^[+\d][\d ()-]{5,21}$/.test(phone)),"Check supplier name and phone.");
        const fields={name,key:name.toLowerCase(),phone,updatedBy:userId};
        if(b.id!==undefined){
            check(typeof b.id==="string"&&/^[a-f0-9]{24}$/.test(b.id)&&typeof b.active==="boolean"&&Number.isSafeInteger(b.version),"Invalid supplier.");
            const r=await Supplier.updateOne({_id:b.id,businessId,version:b.version},{$set:{...fields,active:b.active},$inc:{version:1}});
            check(r.modifiedCount===1,"Supplier changed. Refresh first.");
        }else await Supplier.create({...fields,businessId,active:true,version:0});
        res.json({outletId});
    }catch(e){const f=failure(e,"Supplier already exists. Check archived suppliers too.");res.status(f.status).json(f);}
});
purchaseRoutes.post("/",async(req,res)=>{
    const {businessId,outletId,userId}:BusinessAccess=res.locals.businessAccess;
    try{
        await init();
        const supplierId=req.body?.supplierId,invoice=invoiceNumber(req.body?.invoice);
        check(typeof supplierId==="string"&&/^[a-f0-9]{24}$/.test(supplierId),"Choose a supplier.");
        const lines=parseLines(req.body.lines);
        const _id=[businessId,outletId,supplierId,invoice].join(":");
        await mongoose.connection.transaction(async session=>{
            const supplier=await Supplier.findOne({_id:supplierId,businessId,active:true}).session(session).lean();
            check(supplier,"Supplier unavailable.");
            check(!await Purchase.exists({_id}).session(session),"Invoice already recorded. Check history.");
            const details=[];
            for(const line of lines){
                const ingredientId=line.id;
                const item=await Ingredient.findOne({_id:ingredientId,businessId,active:true}).session(session).lean();
                const filter={businessId,outletId,ingredientId,_id:stockKey(businessId,outletId,ingredientId),version:line.version};
                const stock=await Stock.findOne(filter).session(session).lean();
                check(item&&stock&&item.unit===stock.unit,"Stock changed or unavailable. Reload and review the invoice.");
                const entry=receive(stock,line);
                const updated=await Stock.updateOne(filter,{$set:{balance:entry.after,valuePaise:entry.valuePaise,updatedBy:userId},$inc:{version:1}},{session,runValidators:true});
                check(updated.modifiedCount===1,"Stock changed. Reload and review.");
                details.push({ingredientId,name:item.name,unit:item.unit,...entry});
            }
            await Purchase.create([{_id,businessId,outletId,supplierId,supplier:supplier.name,invoice,
                recordedBy:userId,total:details.reduce((sum,d)=>sum+d.cost,0),lines:details}],{session,ordered:true});
        });
        res.status(201).json({outletId,invoice});
    }catch(e){const f=failure(e,"Invoice already recorded. Check history.");res.status(f.status).json(f);}
});
