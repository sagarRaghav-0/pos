import {Router} from "express";
import mongoose,{Schema,type ClientSession} from "mongoose";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {action,summary,closingDay,permitted,RegisterError,type Shift} from "../services/register";

type Scope=Pick<BusinessAccess,"businessId"|"outletId">;
const key=(a:Scope)=>a.businessId+"/"+a.outletId;
export const Drawer=mongoose.model("CafeDrawer",new Schema({
    _id:String,rev:Number,active:Schema.Types.Mixed
},{versionKey:false}));
const closing=new Schema({_id:String,drawer:String,closed:Date,shift:Schema.Types.Mixed},{versionKey:false});
closing.index({drawer:1,closed:-1});
export const Archive=mongoose.model("CafeClosing",closing);

// A write to the same outlet document serializes cash events with opening and closing.
export async function postCash<T>(a:Scope,field:"cash"|"refunds",amount:number,
    work:(session:ClientSession|null)=>Promise<T>):Promise<T>{
    if(!amount)return work(null);
    if(!Number.isSafeInteger(amount)||amount<0)throw Error("Invalid cash event");
    return mongoose.connection.transaction(async session=>{
        const result=await work(session);
        if(result){
            const row=await Drawer.findOneAndUpdate({_id:key(a)},{$inc:{rev:1},$setOnInsert:{active:null}},
                {upsert:true,returnDocument:"after",session}).lean();
            if(!row)throw Error("Drawer unavailable");
            if(row.active){
                const shift:Shift=row.active;
                shift[field]+=amount;
                summary(shift);
                await Drawer.updateOne({_id:key(a)},{$set:{active:shift}},{session});
            }
        }
        return result;
    });
}
export const registerRoutes=Router({mergeParams:true});
registerRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER"));
registerRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.businessId||!a.outletId||a.outletId!==String(req.params.outletId).toLowerCase()||!permitted(a,null)){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
const view=(s:Shift)=>({...s,...summary(s)});
registerRoutes.get("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const closed=closingDay(String(req.query.day)),drawer=key(a);
        const result=await mongoose.connection.transaction(async session=>{
            const row=await Drawer.findById(drawer).session(session).lean();
            const active:Shift|null=row?.active??null;
            const manager=a.role!=="CASHIER";
            const history=await Archive.find({drawer,closed,...(manager?{}:{"shift.by":a.userId})})
                .session(session).sort({closed:-1}).lean();
            const canEdit=permitted(a,active);
            return {outletId:a.outletId,rev:row?.rev??0,canEdit,manager,
                active:active&&canEdit?view(active):null,history:history.map(r=>view(r.shift))};
        });
        res.json(result);
    }catch(e){res.status(e instanceof RegisterError?400:500).json({message:"Unable to load register. Check date and refresh."});}
});
registerRoutes.post("/",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const {rev,kind,amount,note}=req.body??{};
    if(!Number.isSafeInteger(rev)||rev<0){res.status(400).json({message:"Refresh register."});return;}
    try{
        const drawer=key(a);
        await mongoose.connection.transaction(async session=>{
            const row=await Drawer.findById(drawer).session(session).lean();
            if((row?.rev??0)!==rev)throw new RegisterError("Drawer changed. Refresh and review again.");
            const next=action(a,row?.active??null,{kind,amount,note},new Date());
            if(next.closed)await Archive.create([{_id:drawer+"/"+rev,drawer,closed:next.closed,shift:next}],{session});
            const write=await Drawer.updateOne({_id:drawer,rev},{$set:{active:next.closed?null:next},$inc:{rev:1}},
                {session,upsert:!row});
            if(!write.modifiedCount&&!write.upsertedCount)throw new RegisterError("Refresh register.");
        });
        res.json({outletId:a.outletId});
    }catch(e){
        const known=e instanceof RegisterError;
        res.status(known?409:500).json({message:known?e.message:"Save unconfirmed. Refresh before retrying."});
    }
});
