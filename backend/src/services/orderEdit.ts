import {applyOffer,type Offer} from "./offers";
import { BillError, quote } from "./quote";

export function editVersion(n:unknown) {
    if(typeof n!=="number" || !Number.isSafeInteger(n) || n<0) throw new BillError("Refresh the order.");
    return n===0 ? {$or:[{editNo:0},{editNo:{$exists:false}}]} : {editNo:n};
}
export function editFilter(businessId:string,outletId:string,id:string,n:unknown){
    return {businessId,outletId,_id:id,status:"PLACED",paymentStatus:"UNPAID",...editVersion(n)};
}
export function revise(old:ReturnType<typeof quote>, lines:unknown, menu:Parameters<typeof quote>[1], rules:Parameters<typeof quote>[2]){
    if(!Array.isArray(lines)||lines.length!==old.lines.length||
       lines.some((l,i)=>l?.productId!==old.lines[i].productId))
        throw new BillError("Only existing items can be edited.");
    const {mode,table,name,phone,address,deliveryPaise:fee,discountMode,discountInput:discount}=old;
    const promo=(old as {promotion?:Offer}).promotion;
    const next=quote({mode,table,name,phone,address,fee,discountMode,discount:promo?0:discount,lines,version:old.rules.version},menu,rules);
    if(next.lines.every((l,i)=>{
        const prev=old.lines[i];
        return prev.quantity===l.quantity && prev.variant.variantId===l.variant.variantId &&
            prev.extras.length===l.extras.length && prev.extras.every(e=>l.extras.some(x=>
                e.groupId===x.groupId && e.optionId===x.optionId && e.portions===x.portions));
    })) throw new BillError("Change a quantity, size or topping first.");
    return promo?applyOffer(next,promo,menu):next;
}
