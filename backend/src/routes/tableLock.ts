import mongoose,{Schema,type ClientSession} from "mongoose";
import {defaultTables} from "../services/tables";
export const Floor=mongoose.model("CafeFloor",new Schema({_id:String,names:{type:[String],default:undefined},rev:Number},{versionKey:false}));
export const floorKey=(a:{businessId:string;outletId:string})=>a.businessId+"/"+a.outletId;
export async function lockFloor(id:string,session:ClientSession){
    const floor=await Floor.findOneAndUpdate({_id:id},{$inc:{rev:1},$setOnInsert:{names:defaultTables}},
        {upsert:true,returnDocument:"after",session}).lean();
    if(!floor)throw Error("Table layout unavailable");
    return floor;
}
export function openTables(a:{businessId:string;outletId:string}){
    return {businessId:a.businessId,outletId:a.outletId,"snapshot.mode":"Dine-in",paymentStatus:"UNPAID",
        status:{$in:["PLACED","PREPARING","READY","HANDED_OFF"]}};
}
