import mongoose,{Schema,type ClientSession} from "mongoose";
import {defaults,parsePolicy} from "../services/rewards";
type Scope={businessId:string;outletId:string};
const schema=new Schema({_id:String,businessId:{type:String,required:true},outletId:{type:String,required:true},
    version:{type:Number,required:true},policy:{type:Schema.Types.Mixed,required:true},at:Date,by:String},{versionKey:false});
schema.index({businessId:1,outletId:1,version:-1});
export const RewardChange=mongoose.model("CafeRewardChange",schema,"pos_reward_changes");
export async function currentRewards(scope:Scope,session?:ClientSession){
    const q=RewardChange.findOne(scope).sort({version:-1});
    if(session)q.session(session);
    const last=await q.lean();
    return last?{version:last.version,policy:parsePolicy(last.policy)}:{version:0,policy:defaults};
}
