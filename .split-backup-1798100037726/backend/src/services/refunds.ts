import {randomUUID} from "node:crypto";
import {managers} from "./history";
import type {BusinessAccess} from "../middlewares/business.middleware";

const integer=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
export function refundRequest(a:BusinessAccess,id:unknown,raw:unknown){
    if(!managers(a.role)||!a.businessId||!a.outletId||!a.userId||typeof id!=="string"||
       !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||
       !raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length!==6)return null;
    const {version,due,amount,method,reason,returned}=raw as Record<string,unknown>;
    if(!integer(version)||!integer(due)||!integer(amount)||amount===0||amount>due||returned!==true||
        (method!=="Cash"&&method!=="UPI"&&method!=="Card")||
        typeof reason!=="string"||reason.trim().length<3||reason.length>200||/[\x00-\x1f\x7f]/.test(reason))return null;
    return {filter:{_id:id,businessId:a.businessId,outletId:a.outletId,__v:version,status:"CANCELLED",
        paymentStatus:"PAID","payment.method":method,"cancellation.refundDue":due},
        entry:{amount,method,reason:reason.trim(),by:a.userId}};
}

type RequestData=NonNullable<ReturnType<typeof refundRequest>>;
type Entry=RequestData["entry"] & {id:string;at:Date};
type Cancel={refundStatus:string;refundDue:number;refunds?:Entry[]};
export function applyRefund(request:RequestData,c:Cancel,paid:number,at:Date){
    if(!c||!integer(paid)||c.refundDue!==request.filter["cancellation.refundDue"])return null;
    const history=c.refunds===undefined?[]:c.refunds;
    if(!Array.isArray(history)||c.refundStatus!==(history.length?"PARTIAL":"PENDING"))return null;
    let balance=paid;
    for(const e of history){
        if(!e||!integer(e.amount)||!e.amount||e.amount>balance||e.method!==request.entry.method)return null;
        balance-=e.amount;
    }
    if(balance!==c.refundDue||request.entry.amount>balance)return null;
    const refundDue=balance-request.entry.amount;
    const entry={...request.entry,id:randomUUID(),at};
    return {...c,refunds:[...history,entry],refundDue,refundStatus:refundDue?"PARTIAL":"REFUNDED"};
}
