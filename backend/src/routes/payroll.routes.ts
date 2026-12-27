import {Router,type RequestHandler} from "express";
import mongoose,{Schema} from "mongoose";
import {Employee} from "../models/Employee";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {applyChange,monthKey,PayrollError,report,today,type Book,type Person} from "../services/payroll";

export const Books=mongoose.model("CafeAttendance",new Schema({
    _id:{type:String,required:true},businessId:String,outletId:String,
    revision:{type:Number,required:true},book:{type:Schema.Types.Mixed,required:true}
},{versionKey:false,minimize:false}));
export const payrollRoutes=Router({mergeParams:true});
payrollRoutes.use(requireBusinessAccess("OWNER","MANAGER","CASHIER","KITCHEN"));
const handle:RequestHandler=async(req,res)=>{
    const a:BusinessAccess=res.locals.businessAccess;
    res.set("Cache-Control","private, no-store");
    if(!a?.userId||!a.businessId||a.outletId!==String(req.params.outletId).toLowerCase()){
        res.status(403).json({message:"Access denied."});return;
    }
    try{
        const scope={businessId:a.businessId,outletId:a.outletId};
        const lead=a.role==="OWNER"||a.role==="MANAGER";
        const people:Person[]=(await Employee.find({...scope,...(lead?{}:{clerkUserId:a.userId,isActive:true})}).sort({name:1}).lean())
            .map(e=>({id:String(e._id),name:e.name,active:e.isActive,uid:e.clerkUserId}));
        const key=(p:Person)=>[a.businessId,a.outletId,p.id].join(":");
        const now=Date.now(),date=today(now);
        if(req.method==="POST"){
            const body=req.body;
            const p=people.find(e=>e.id===body?.id);
            if(!p||(!lead&&p.uid!==a.userId)){res.status(403).json({message:"Employee unavailable at this outlet."});return}
            const filter={...scope,_id:key(p)};
            const prior=await Books.findOne(filter).lean();
            const revision=prior?.revision??0;
            if(body.revision!==revision){res.status(409).json({message:"Record changed. Refresh before retrying."});return}
            const book=applyChange(prior?.book??{months:{},changes:[]},p,a,body,now);
            if(!prior)await Books.create({...filter,book,revision:1});
            else{
                const result=await Books.updateOne({...filter,revision},{$set:{book},$inc:{revision:1}});
                if(!result.matchedCount){res.status(409).json({message:"Record changed. Refresh before retrying."});return}
            }
            res.json({success:true});return;
        }
        const month=monthKey(req.query.month??date.slice(0,7));
        const docs=await Books.find({...scope,_id:{$in:people.map(key)}}).select("-book.changes").lean();
        const rows=people.map(p=>{
            const doc=docs.find(d=>d._id===key(p));
            const book:Book=doc?.book??{months:{},changes:[]};
            return {...report(book,p,a,month),revision:doc?.revision??0};
        });
        res.json({month,date,rows,owner:a.role==="OWNER",lead});
    }catch(e){
        if(e instanceof PayrollError)res.status(400).json({message:e.message});
        else if((e as {code?:number})?.code===11000)res.status(409).json({message:"Another update was saved. Refresh first."});
        else res.status(500).json({message:"Could not verify attendance. Refresh before retrying."});
    }
};
payrollRoutes.get("/",handle);
payrollRoutes.post("/",handle);
