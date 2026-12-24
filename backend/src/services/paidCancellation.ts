import {managers} from "./history";
import type {BusinessAccess} from "../middlewares/business.middleware";

// Build one conditional write. Kitchen transitions increment the same version,
// even when only a single ticket changes and the overall status stays the same.
export function paidCancellation(access:BusinessAccess,id:unknown,raw:unknown,at:Date){
    const {businessId,outletId,userId,role}=access;
    if(!managers(role)||!businessId||!outletId||!userId||typeof id!=="string"||
       !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||
       !raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length!==6)return null;
    const {reason,version,status,amount,method,confirm}=raw as Record<string,unknown>;
    if(confirm!==true||typeof reason!=="string"||reason.trim().length<3||reason.length>200||
       /[\x00-\x1f\x7f]/.test(reason)||typeof version!=="number"||!Number.isSafeInteger(version)||version<0||
       typeof amount!=="number"||!Number.isSafeInteger(amount)||amount<0||
       typeof status!=="string"||!["PLACED","PREPARING","READY","HANDED_OFF"].includes(status)||
       (method!=="Cash"&&method!=="Card"&&method!=="Split"&&method!=="UPI"))return null;
    return {
        filter:{businessId,outletId,_id:id,__v:version,status,paymentStatus:"PAID",
            "payment.amount":amount,"payment.method":method,"snapshot.payable":amount,cancellation:{$exists:false}},
        update:{$set:{status:"CANCELLED",cancellation:{at,by:userId,reason:reason.trim(),previousStatus:status,
            refundDue:amount,refundStatus:amount?"PENDING":"NONE"}},$inc:{__v:1}}
    };
}
