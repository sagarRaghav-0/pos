import mongoose,{Schema} from "mongoose";
const schema=new Schema({
    businessId:{type:String,required:true},outletId:{type:String,required:true},
    phone:{type:String,required:true},name:{type:String,required:true},birthday:{type:String,default:""},
    consentBy:{type:String,required:true},revision:{type:Number,default:0}
},{timestamps:true});
schema.index({businessId:1,outletId:1,phone:1},{unique:true});
export const Customer=mongoose.model("CafeCustomer",schema,"pos_customers");
