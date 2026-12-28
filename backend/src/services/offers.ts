import {BillError,calculateAmounts,type quote} from "./quote";

export type Offer={
    code:string; kind:"Percent"|"Fixed"|"BOGO"|"Combo"; value:number;
    target:"All"|"Product"|"Category"; item:string; second:string;
    minimum:number; cap:number; limit:number; perCustomer:number; first:boolean;
    start:string; end:string; days:number[]; from:string; until:string; enabled:boolean; archived?:boolean; codes?:string[]; revision?:number;
};
function ensure(ok:unknown,message:string):asserts ok {if(!ok)throw new BillError(message);}
export function couponCode(raw:unknown){
    ensure(typeof raw==="string"&&/^[a-z0-9][a-z0-9_-]{1,23}$/i.test(raw.trim()),"Enter a 2–24 character coupon code.");
    return raw.trim().toUpperCase();
}
function date(v:unknown){
    ensure(typeof v==="string"&&(!v||(/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)),"Check offer dates.");
    return v;
}
function num(v:unknown,min=0,max=100000000){
    ensure(typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max,"Check discount, minimum and limits.");
    return v;
}
function product(v:unknown){
    ensure(typeof v==="string"&&/^[a-f0-9]{24}$/.test(v),"Choose a valid product or category.");return v;
}
export function parseOffer(b:Partial<Offer>):Offer{
    ensure(b&&typeof b==="object","Offer required.");
    const {kind,target,first,from,until,days}=b;
    ensure(kind==="Percent"||kind==="Fixed"||kind==="BOGO"||kind==="Combo","Choose a discount type.");
    ensure(target==="All"||target==="Product"||target==="Category","Check the offer scope.");
    ensure(typeof first==="boolean"&&Array.isArray(days)&&days.length>0&&days.length<=7&&days.every(d=>Number.isInteger(d)&&d>=0&&d<=6),"Choose at least one weekday.");
    const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    ensure(typeof from==="string"&&typeof until==="string"&&((!from&&!until)||(clock.test(from)&&clock.test(until)&&from<until)),"Choose a same-day time window or clear both times.");
    const start=date(b.start),end=date(b.end);
    ensure(!start||!end||start<=end,"End date is before start.");
    const item=target==="All"?"":product(b.item),second=kind==="Combo"?product(b.second):"";
    ensure(kind!=="Combo"||(target==="Product"&&item!==second),"Choose two different products for a combo.");
    return {code:couponCode(b.code),kind,value:kind==="BOGO"?0:num(b.value,1,kind==="Percent"?10000:100000000),
        target,item,second,first,start,end,from,until,days,enabled:true,minimum:num(b.minimum),
        cap:kind==="Percent"?num(b.cap):0,limit:num(b.limit),perCustomer:num(b.perCustomer)};
}
export function active(p:Offer,now=new Date()){
    const ist=new Date(now.getTime()+19800000),str=ist.toISOString(),day=str.slice(0,10),time=str.slice(11,16);
    return !p.archived&&p.enabled&&(!p.start||p.start<=day)&&(!p.end||p.end>=day)&&p.days.includes(ist.getUTCDay())&&
        (!p.from||(p.from<=time&&time<p.until));
}
export function eligible(p:Offer,customer:string|undefined,uses:number,personal:number,prior:boolean){
    ensure(!(p.first||p.perCustomer)||customer,"Link a customer in Customers & loyalty first.");
    ensure(!p.first||!prior,"Only for a customer's first order at this outlet.");
    ensure(!p.limit||uses<p.limit,"Coupon usage limit reached.");
    ensure(!p.perCustomer||personal<p.perCustomer,"Customer usage limit reached.");
}
type Bill=ReturnType<typeof quote>;
type Menu=Parameters<typeof quote>[1];
// Use price groups rather than expanding quantities into individual items.
function cheapest(lines:Bill["lines"],count:number){
    let sum=0;
    for(const l of [...lines].sort((a,b)=>a.variant.pricePaise-b.variant.pricePaise)){
        const amount=Math.min(count,l.quantity);
        sum+=amount*l.variant.pricePaise;count-=amount;
    }
    return sum;
}
export function applyOffer(bill:Bill,p:Offer,menu:Menu){
    ensure(bill.subtotal>=p.minimum,"Cart is below the minimum subtotal for this coupon.");
    const lines=bill.lines.map(l=>({...l,categoryId:(l as {categoryId?:string}).categoryId??menu.products.find(x=>x.productId===l.productId)?.categoryId}));
    const selected=lines.filter(l=>p.target==="All"||(p.target==="Product"?l.productId:l.categoryId)===p.item);
    const base=selected.reduce((n,l)=>n+l.linePaise,0);
    const count=(a:Bill["lines"])=>a.reduce((n,l)=>n+l.quantity,0);
    let off=0;
    if(p.kind==="Percent")off=Math.min(p.cap||base,Number((BigInt(base)*BigInt(p.value)+5000n)/10000n));
    if(p.kind==="Fixed")off=Math.min(base,p.value);
    if(p.kind==="BOGO")off=cheapest(selected,Math.floor(count(selected)/2));
    if(p.kind==="Combo"){
        const other=lines.filter(l=>l.productId===p.second);
        // One cheapest qualifying pair per bill. Extras are always charged.
        if(selected.length&&other.length)off=cheapest(selected,1)+cheapest(other,1)-p.value;
    }
    ensure(off>0&&off<bill.subtotal,"Coupon needs qualifying items, a saving and a positive food balance.");
    return {...bill,lines,promotion:p,discountMode:"Fixed" as const,discountInput:off,
        ...calculateAmounts(bill.subtotal,"Fixed",off,bill.deliveryPaise,bill.rules)};
}
export function singleDiscount(discount:number,reward?:string){
    ensure(!discount&&(!reward||reward==="none"),"Remove other discounts and rewards before applying a coupon.");
}

// A renamed campaign keeps its original code as the audit key. Never recycle codes across campaigns.
export const campaignCodes=(p:Offer)=>p.codes?.length?p.codes:[p.code];
export function changeOffer(rows:Offer[],input:{op:string;code?:unknown;enabled?:unknown;rule?:Partial<Offer>},version:number){
    const {op}=input;
    ensure(["create","edit","duplicate","toggle","archive","restore"].includes(op),"Invalid offer action.");
    const code=op==="create"?"":couponCode(input.code);
    const source=rows.find(p=>p.code===code);
    ensure(op==="create"||source,"Coupon unavailable. Refresh offers.");
    const adding=op==="create"||op==="duplicate";
    const before=adding?undefined:source;
    if(adding)ensure(rows.length<500,"Outlet limit of 500 codes reached.");
    if(before)ensure(!!before.archived===(op==="restore"),"Refresh the current archive status.");
    let next:Offer;
    if(adding||op==="edit"){
        ensure(input.rule,"Enter the offer terms.");
        const parsed=parseOffer(input.rule);
        ensure(!rows.some(p=>p!==before&&campaignCodes(p).includes(parsed.code)),"Code already used, archived or reserved by a previous name.");
        const codes=[...new Set([...(before?campaignCodes(before):[]),parsed.code])];
        next={...parsed,codes,enabled:before?.enabled??(op==="create"),archived:false};
    }else{
        ensure(before,"Coupon unavailable.");
        if(op==="toggle"){
            ensure(typeof input.enabled==="boolean"&&input.enabled!==before.enabled,"Refresh the coupon status.");
            next={...before,enabled:input.enabled};
        }else next={...before,enabled:false,archived:op==="archive"};
    }
    next.revision=version+1;
    const updated=adding?[...rows,next]:rows.map(p=>p===before?next:p);
    return {updated,next,before,sourceCode:op==="duplicate"?code:undefined};
}
