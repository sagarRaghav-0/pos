import {Router} from "express";
import mongoose,{Schema} from "mongoose";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Order} from "./saveOrder";
import {caseId,feedback,transition,FeedbackError} from "../services/feedback";

const schema=new Schema({
    _id:String,businessId:String,outletId:String,kind:String,category:String,rating:Number,message:String,
    orderId:String,status:String,by:String,version:Number,
    history:[new Schema({at:Date,by:String,status:String,note:String},{_id:false})]
},{timestamps:true,versionKey:false});
schema.index({businessId:1,outletId:1,createdAt:-1});
const Case=mongoose.model("CafeFeedback",schema,"cafe_feedback");
export const feedbackRoutes=Router({mergeParams:true});
feedbackRoutes.post("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||!a.businessId||!["OWNER","MANAGER"].includes(a.role)||a.outletId!==String(req.params.outletId).toLowerCase()){
        res.status(403).json({message:"Outlet manager or owner required."});return;
    }
    const {businessId,outletId,userId:by}=a,scope={businessId,outletId};
    const stale=()=>{res.status(409).json({message:"Case changed or already recorded. Refresh and check the history."});};
    try{
        const b=req.body;
        if(b?.op==="create"){
            const {ref,...data}=feedback(b);
            let orderId="";
            if(ref){
                const matches=await Order.find({...scope,_id:new RegExp("^"+ref)}).select("_id").limit(2).lean();
                if(matches.length!==1)throw new FeedbackError(matches.length?"Ambiguous reference. Use the full order ID.":"Order not found at this outlet.");
                orderId=String(matches[0]._id);
            }
            await Case.create({...scope,...data,orderId,by,status:data.kind==="Complaint"?"Open":"Recorded",version:0,history:[]});
            res.status(201).json({outletId,id:data._id});return;
        }
        if(b?.op==="update"){
            const filter={...scope,_id:caseId(b.id)};
            const current=await Case.findOne(filter).select("kind status version").lean();
            if(!current||b.version!==current.version){stale();return;}
            const event=transition(current.kind!,current.status!,b);
            const result=await Case.updateOne({...filter,version:current.version,status:current.status},
                {$set:{status:event.status},$inc:{version:1},$push:{history:{...event,by,at:new Date()}}});
            if(result.modifiedCount!==1){stale();return;}
            res.json({outletId,id:filter._id});return;
        }
        if(b?.op!=="list")throw new FeedbackError("Unknown action.");
        const rows=await Case.find(scope).select("-businessId -outletId").sort({updatedAt:-1,_id:-1}).lean();
        res.json({outletId,rows});
    }catch(e){
        if((e as {code?:number})?.code===11000){stale();return;}
        res.status(e instanceof FeedbackError?400:500).json({message:e instanceof FeedbackError?e.message:"Could not verify the result. Refresh before retrying."});
    }
});
