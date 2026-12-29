import mongoose from "mongoose";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Employee} from "../models/Employee";
import {Order} from "./saveOrder";
import {advanceDelivery,DeliveryError,type Dispatch} from "../services/delivery";

export const deliveries=Router({mergeParams:true});
deliveries.post("/",requireBusinessAccess("OWNER","MANAGER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const access:BusinessAccess=res.locals.businessAccess;
    if(!access?.userId||!access.businessId||!["OWNER","MANAGER"].includes(access.role)||access.outletId!==String(req.params.outletId).toLowerCase()){
        res.status(403).json({message:"Outlet owner or manager required."});return;
    }
    const {businessId,outletId,userId}=access,scope={businessId,outletId};
    const base={...scope,"snapshot.mode":"Home delivery"};
    const stale=()=>{res.status(409).json({message:"Order changed. Refresh deliveries."});};
    try{
        const b=req.body;
        if(b?.op==="list"){
            const [staff,orders]=await Promise.all([
                Employee.find({...scope,isActive:true,role:"DELIVERY"}).select("name role").sort({name:1}).lean(),
                Order.find({...base,$or:[
                    {status:{$ne:"CANCELLED"},"dispatch.stage":{$ne:"Delivered"}},
                    {"dispatch.at":{$gte:new Date(Date.now()-30*86400000)}}
                ]}).select("status createdAt paymentStatus dispatch snapshot.name snapshot.phone snapshot.address snapshot.payable").sort({createdAt:-1}).lean()
            ]);
            res.json({outletId,staff,rows:orders.map(o=>({_id:o._id,status:o.status,createdAt:o.createdAt,payment:o.paymentStatus,
                name:o.snapshot.name,phone:o.snapshot.phone,address:o.snapshot.address,total:o.snapshot.payable,dispatch:o.dispatch}))});return;
        }
        if(typeof b?.id!=="string"||! /^[a-f0-9-]{36}$/i.test(b.id)||!Number.isSafeInteger(b.version)||b.version<0)
            throw new DeliveryError("Invalid order reference or version.");
        const filter={...base,_id:b.id};
        const updated=await mongoose.connection.transaction(async session=>{
            const order=await Order.findOne(filter).select("status dispatch").session(session).lean();
            const prev:Dispatch|undefined=order?.dispatch;
            if(!order||b.version!==(prev?.version??0))return false;
            let driver;
            if(b.op==="assign"||b.op==="send"){
                const id=b.op==="assign"?b.employee:prev?.id;
                if(typeof id!=="string"||!/^[a-f0-9]{24}$/i.test(id))throw new DeliveryError("Select an employee.");
                // Lock the matching employee through commit so a simultaneous role
                // change or deactivation cannot leave us dispatching from a stale read.
                const employee=await Employee.findOneAndUpdate(
                    {...scope,isActive:true,_id:id,role:"DELIVERY"},
                    {$currentDate:{updatedAt:true}},{session,timestamps:false,returnDocument:"after"}
                ).select("name").lean();
                if(!employee)throw new DeliveryError("Reassign this order to active Delivery staff at this outlet.");
                driver={id:String(employee._id),name:employee.name};
            }
            const dispatch=advanceDelivery(order.status,prev,b.op,b.note,userId,driver);
            const result=await Order.updateOne({...filter,status:order.status,
                ...(prev?{"dispatch.version":b.version}:{dispatch:{$exists:false}})},{$set:{dispatch}},{session});
            if(!result.modifiedCount)throw new DeliveryError("Order changed. Refresh deliveries.");
            return true;
        });
        if(!updated){stale();return;}
        res.json({outletId,id:b.id});
    }catch(e){
        const known=e instanceof DeliveryError;
        res.status(known?400:500).json({message:known?e.message:"Could not verify delivery. Refresh before retrying."});
    }
});
