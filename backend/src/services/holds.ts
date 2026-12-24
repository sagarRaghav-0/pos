import {BillError,quote} from "./quote";
type Catalog=Parameters<typeof quote>[1];
type Rules=Parameters<typeof quote>[2];
export type Claim={id:string;token:string};
type Access={businessId:string;outletId:string;userId:string};
export const leaseMs=90000;
export function uuid(v:unknown):string{
    if(typeof v!=="string"||!/^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.test(v))
        throw new BillError("Invalid held order reference.");
    return v;
}
export function owned(a:Access,claim:Claim,now=new Date()){
    return {_id:uuid(claim?.id),businessId:a.businessId,outletId:a.outletId,
        active:true,holder:a.userId,token:uuid(claim?.token),until:{$gt:now}};
}
export function available(a:Access,id:unknown,revision:unknown,now=new Date()){
    if(typeof revision!=="number"||!Number.isSafeInteger(revision)||revision<0)throw new BillError("Refresh held orders.");
    return {_id:uuid(id),businessId:a.businessId,outletId:a.outletId,active:true,revision,until:{$lte:now}};
}
function text(v:unknown,max:number){
    if(typeof v!=="string"||v.length>max)throw new BillError("Check reference and order details.");
    return v.trim();
}
export function prepareHold(input:unknown,menu:Catalog,rules:Rules){
    if(!input||typeof input!=="object")throw new BillError("Check held order.");
    const {label,draft:d}=input as {label:unknown;draft:Record<string,unknown>};
    if(!d||!Array.isArray(d.lines)||d.lines.length>100)throw new BillError("Hold up to 100 lines.");
    const mode=d.mode;
    if(mode!=="Dine-in"&&mode!=="Takeaway"&&mode!=="Home delivery")throw new BillError("Check order type.");
    // Missing contact or table details are allowed until checkout.
    const b=quote({mode:"Takeaway",name:"",phone:"",fee:0,lines:d.lines,discount:d.discount,
        discountMode:d.discountMode,version:d.version},menu,rules);
    const fee=d.fee;
    if(typeof fee!=="number"||fee<0||!Number.isSafeInteger(fee)||!Number.isSafeInteger(fee+b.payable)||
        (mode!=="Home delivery"&&fee!==0))throw new BillError("Check delivery fee.");
    const table=mode==="Dine-in"?text(d.table,24):"";
    const draft={mode,table,name:mode==="Dine-in"?"":text(d.name,100),phone:mode==="Dine-in"?"":text(d.phone,24),
        address:mode==="Home delivery"?text(d.address,400):"",fee,discount:b.discountInput,discountMode:b.discountMode,
        lines:b.lines.map(l=>{
            const choices:Record<string,Record<string,number>>={};
            for(const x of l.extras)(choices[x.groupId]??={})[x.optionId]=x.portions;
            return {productId:l.productId,quantity:l.quantity,variantId:l.variant.variantId,choices};
        })};
    return {label:text(label,64),draft,mode,table,estimate:b.payable+fee,
        items:b.lines.map(l=>l.quantity+" × "+l.name+" · "+l.variant.name+
            l.extras.map(x=>" + "+x.name+" × "+x.portions).join(""))};
}
