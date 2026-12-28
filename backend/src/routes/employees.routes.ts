import {getAuth} from "@clerk/express";
import {Router,type RequestHandler} from "express";
import mongoose,{Schema} from "mongoose";
import {Employee} from "../models/Employee";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {activity,changeLabel,issueCode,profile,staffDigest,StaffError} from "../services/staff";
import {Order} from "./saveOrder";

const Codes=mongoose.model("StaffLinkCode",new Schema({
    _id:{type:String,required:true},digest:{type:String,unique:true,required:true},
    expires:{type:Date,required:true,expires:0}
}));
const Changes=mongoose.model("StaffChange",new Schema({
    businessId:String,outletId:String,employeeId:String,actor:String,at:Date,label:String
}).index({businessId:1,outletId:1,employeeId:1,at:-1}));

export const staffCode:RequestHandler=async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const {userId}=getAuth(req);
    if(!userId){res.status(401).json({message:"Sign in first."});return}
    try{
        const {code,digest,expires}=issueCode();
        await Codes.updateOne({_id:userId},{$set:{digest,expires}},{upsert:true});
        res.json({code,expires});
    }catch{res.status(503).json({message:"Unable to generate a code. Try again."})}
};
export const employeeRoutes=Router({mergeParams:true});
employeeRoutes.use(requireBusinessAccess("OWNER","MANAGER"));
employeeRoutes.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()||
        !(a.role==="OWNER"||(a.role==="MANAGER"&&req.method==="GET"&&req.path==="/"))){
        res.status(403).json({message:"Access denied."});return;
    }
    next();
});
function scope(a:BusinessAccess){return {businessId:a.businessId,outletId:a.outletId}}
employeeRoutes.get("/",async(_req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const rows=await Employee.find(scope(a)).sort({name:1}).lean();
        const owner=a.role==="OWNER";
        res.json({owner,rows:rows.map(e=>({id:String(e._id),duty:e.duty||"",linked:!e.directoryOnly,name:e.name,role:e.role,isActive:e.isActive,
            ...(owner?{phone:e.phone||"",revision:e.__v??0}:{})}))});
    }catch{res.status(500).json({message:"Could not load staff."})}
});
function employeeId(value:unknown){
    if(typeof value!=="string"||!/^[a-f0-9]{24}$/.test(value))throw new StaffError("Invalid staff record.");
    return value;
}
const save:RequestHandler=async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    const adding=req.method==="POST";
    try{
        const fields=profile(req.body,adding);
        const branch=scope(a);
        await mongoose.connection.transaction(async session=>{
            let id:string,label:string;
            let login:string|undefined;
            if(req.body.code!==undefined){
                const code=await Codes.findOneAndDelete({digest:staffDigest(req.body.code),expires:{$gt:new Date()}},{session}).lean();
                if(!code)throw new StaffError("Code expired, invalid or already used. Ask for a fresh code.",409);
                if(code._id===a.userId)throw new StaffError("You already own this outlet.");
                const identity={...branch,clerkUserId:code._id};
                if(await Employee.exists(identity).session(session))throw new StaffError("Already assigned here. Edit or reactivate the existing profile.",409);
                login=code._id;
            }
            if(adding){
                // Reserve a unique internal key for the existing compound index until a login is linked.
                const _id=new mongoose.Types.ObjectId();
                const member=new Employee({...branch,_id,...fields,directoryOnly:!login,clerkUserId:login??"local:"+_id});
                await member.save({session});
                id=String(member._id);
                label=changeLabel(null,fields);
            }else{
                id=employeeId(req.params.id);
                const revision:number=req.body.revision;
                const version=revision===0?{$or:[{__v:0},{__v:{$exists:false}}]}:{__v:revision};
                const prior=await Employee.findOneAndUpdate({...branch,_id:id,...version},
                    {$set:{...fields,...(login?{clerkUserId:login,directoryOnly:false}:{})},$inc:{__v:1}},{session,returnDocument:"before",runValidators:true}).lean();
                if(!prior)throw new StaffError("Record changed or unavailable. Refresh the directory.",409);
                if(prior.clerkUserId===a.userId)throw new StaffError("Owner access cannot be edited.");
                if(login&&!prior.directoryOnly)throw new StaffError("This employee already has a login.",409);
                label=changeLabel(prior,fields);
            }
            if(login)label+=" · Login linked";
            await new Changes({...branch,employeeId:id,actor:a.userId,at:new Date(),label}).save({session});
        });
        res.json({success:true});
    }catch(e){
        if(e instanceof StaffError)res.status(e.status).json({message:e.message});
        else if((e as {code?:number})?.code===11000)res.status(409).json({message:"Already assigned. Refresh the directory."});
        else res.status(500).json({message:"Save could not be verified. Refresh before retrying."});
    }
};
employeeRoutes.post("/",save);
employeeRoutes.patch("/:id",save);
employeeRoutes.get("/:id/activity",async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    try{
        const branch=scope(a),id=employeeId(req.params.id);
        const person=await Employee.findOne({...branch,_id:id}).lean();
        if(!person){res.status(404).json({message:"Staff record unavailable."});return}
        const changes=await Changes.find({...branch,employeeId:id}).select("at label -_id").sort({at:-1}).limit(50).lean();
        const uid=person.clerkUserId;
        const orders=await Order.find({...branch,$or:["createdBy","payment.by","kitchenHistory.by","edits.by","cancellation.by","cancellation.refunds.by"].map(k=>({[k]:uid}))})
            .select("createdBy createdAt payment.by payment.at kitchenHistory edits.at edits.by cancellation.at cancellation.by cancellation.refunds.at cancellation.refunds.by")
            .sort({updatedAt:-1}).limit(50).lean();
        res.json({changes,events:activity(orders,uid)});
    }catch{res.status(500).json({message:"Could not load staff activity."})}
});
