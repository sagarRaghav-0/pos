import {currentRewards} from "../models/RewardChange";
import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {Customer} from "../models/Customer";
import {Order} from "./saveOrder";
import {phone,profile,summary} from "../services/loyalty";
import {BillError} from "../services/quote";
export const customers=Router({mergeParams:true});
customers.post("/",requireBusinessAccess("OWNER","MANAGER","CASHIER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const access:BusinessAccess=res.locals.businessAccess;
    if(!access?.userId||!["OWNER","MANAGER","CASHIER"].includes(access.role)||
       typeof req.params.outletId!=="string"||req.params.outletId.toLowerCase()!==access.outletId){
        res.status(403).json({message:"Outlet access denied."});return;
    }
    const {businessId,outletId,userId,role}=access;
    const scope={businessId,outletId};
    try{
        const op=req.body?.op;
        if(op==="report"&&role!=="OWNER"){res.status(403).json({message:"Owner access required."});return;}
        if(!["find","create","report"].includes(op))throw new BillError("Unknown action.");
        if(op==="create")await Customer.create({...scope,...profile(req.body),consentBy:userId});
        const settings=await currentRewards(scope);
        const people=await Customer.find(op==="report"?scope:{...scope,phone:phone(req.body.phone)}).sort({name:1}).lean();
        const orders=people.length?await Order.find({...scope,customerId:{$in:people.map(c=>String(c._id))}})
            .select("customerId createdAt payment.at loyalty status paymentStatus reward birthdayYear snapshot.payable snapshot.tax snapshot.deliveryPaise"+(op==="report"?"":" snapshot.lines.name snapshot.lines.quantity"))
            .sort({createdAt:-1}).lean():[];
        const groups=new Map<string,typeof orders>();
        for(const o of orders){
            if(!o.customerId)continue;
            const group:typeof orders=groups.get(o.customerId)??[];group.push(o);groups.set(o.customerId,group);
        }
        const data=people.map(c=>{
            const id=String(c._id),rows=groups.get(id)??[];
            return {id,name:c.name,phone:c.phone,birthday:c.birthday,...summary(rows,c.birthday,undefined,settings.policy),
                history:op==="report"?[]:rows.map(o=>({id:o._id,at:o.createdAt,status:o.status,payment:o.paymentStatus,
                    amount:o.snapshot.payable,reward:o.reward,items:o.snapshot.lines.map((l:any)=>l.quantity+" × "+l.name).join(", ")}))};
        });
        res.json({outletId,data,settings});
    }catch(err){
        if(err instanceof BillError){res.status(400).json({message:err.message});return;}
        if((err as {code?:number})?.code===11000){res.status(409).json({message:"Already registered. Search again."});return;}
        res.status(500).json({message:"Could not load customer records. Try searching again."});
    }
});
