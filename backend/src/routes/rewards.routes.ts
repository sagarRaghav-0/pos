import {Router} from "express";
import {requireBusinessAccess,type BusinessAccess} from "../middlewares/business.middleware";
import {currentRewards,RewardChange} from "../models/RewardChange";
import {parsePolicy,defaults} from "../services/rewards";
import {BillError} from "../services/quote";
export const rewards=Router({mergeParams:true});
rewards.post("/",requireBusinessAccess("OWNER"),async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    const a:BusinessAccess=res.locals.businessAccess;
    if(!a?.userId||a.role!=="OWNER"||String(req.params.outletId).toLowerCase()!==a.outletId){
        res.status(403).json({message:"Owner access required."});return;
    }
    const {businessId,outletId}=a,scope={businessId,outletId};
    const stale=()=>{res.status(409).json({message:"Settings changed. Reload before saving."});};
    try{
        if(req.body?.op==="save"){
            const policy=parsePolicy(req.body.policy);
            const current=await currentRewards(scope);
            if(current.version!==req.body.version){stale();return;}
            if((Object.keys(defaults) as (keyof typeof defaults)[]).every(k=>policy[k]===current.policy[k]))throw new BillError("No changes to save.");
            const version=current.version+1;
            // MongoDB's unique _id makes concurrent edits to the same version mutually exclusive.
            await RewardChange.create({_id:businessId+"/"+outletId+"/"+version,...scope,version,policy,by:a.userId,at:new Date()});
        }else if(req.body?.op!=="load")throw new BillError("Invalid action.");
        const history=await RewardChange.find(scope).select("version policy at by -_id").sort({version:-1}).lean();
        res.json({outletId,history,defaults});
    }catch(e){
        if((e as {code?:number})?.code===11000){stale();return;}
        res.status(e instanceof BillError?400:500).json({message:e instanceof BillError?e.message:"Unable to verify settings. Reload."});
    }
});
