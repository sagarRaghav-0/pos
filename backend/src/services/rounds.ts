import {applyOffer,type Offer} from "./offers";
import {quote,calculateAmounts,BillError} from "./quote";
import {advance,active,ticket,type Stage} from "./kitchen";
import {editVersion} from "./orderEdit";
import {StockConflict} from "./deductions";

export type Round={
    id:string;status:string;start:number;end:number;at:Date;
    by?:string;from?:number;to?:number;
};
type Bill=ReturnType<typeof quote>;
type Running={_id:string;createdAt:Date;status:string;rounds?:Round[];snapshot:Bill};
export function additionFilter(businessId:string,outletId:string,id:string,n:unknown){
    return {_id:id,businessId,outletId,paymentStatus:"UNPAID",status:{$in:["PREPARING","READY"]},...editVersion(n)};
}
function parts(order:Running){
    return order.rounds?.length?order.rounds:[{
        id:order._id,status:order.status,start:0,end:order.snapshot.lines.length,at:order.createdAt
    }];
}
export function addItems(order:Running,raw:unknown,menu:Parameters<typeof quote>[1],rules:Parameters<typeof quote>[2]){
    if(!["PREPARING","READY"].includes(order.status)||!Array.isArray(raw)||!raw.length||raw.length>50)
        throw new BillError("Select 1–50 items on a running order.");
    const old=order.snapshot;
    if((order.rounds?.length??0)>=50||old.lines.length+raw.length>300)throw new BillError("Order limit reached.");
    // Price only the new food. Retain the original bill's customer details and delivery fee.
    const extra=quote({mode:"Takeaway",name:"",phone:"",fee:0,discount:0,discountMode:"Fixed",
        lines:raw,version:old.rules.version},menu,rules);
    const promo=(old as {promotion?:Offer}).promotion;
    const amounts=calculateAmounts(old.subtotal+extra.subtotal,old.discountMode,old.discountInput,old.deliveryPaise,rules);
    const combined={...old,...amounts,lines:[...old.lines,...extra.lines]};
    const snapshot=promo?applyOffer(combined,promo,menu):combined;
    const {subtotal,discount,deliveryPaise,tax,payable}=snapshot;
    return {snapshot,summary:{subtotal,discount,tax,payable,lines:extra.lines,deliveryPaise,from:old.payable}};
}
export function appendRound(order:Running,snapshot:Bill,id:string,by:string,at:Date){
    return [...parts(order),{id,by,at,status:"PLACED",start:order.snapshot.lines.length,end:snapshot.lines.length,
        from:order.snapshot.payable,to:snapshot.payable}];
}
export function boardRows(order:Running,editNo:number){
    return parts(order).flatMap((r,i)=>active(r.status)?[{
        ...ticket(r.id,r.status,r.at,{...order.snapshot,lines:order.snapshot.lines.slice(r.start,r.end)}),
        orderId:order._id,round:i+1,editNo
    }]:[]);
}
export function progress(order:Running,id:string,from:Stage){
    const list=parts(order);
    const current=list.find(r=>r.id===id);
    if(!current||current.status!==from)throw new StockConflict("Ticket changed. Refresh the kitchen board.");
    const lines=order.snapshot.lines.slice(current.start,current.end);
    if(!lines.length)throw new StockConflict("Empty ticket. Check this order.");
    const rounds=list.map(r=>r.id===id?{...r,status:advance(from)}:r);
    const status=rounds.some(r=>r.status==="PLACED"||r.status==="PREPARING")?"PREPARING":
        rounds.some(r=>r.status==="READY")?"READY":"HANDED_OFF";
    return {lines,status,rounds};
}
