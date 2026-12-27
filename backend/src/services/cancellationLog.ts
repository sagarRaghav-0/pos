import {allocations} from "./payments";
import {range} from "./reports";
type Event={at:Date;reason:string;by:string};
type Refund=Event&{id:string;amount:number;method:string};
export type LogOrder={_id:string;paymentStatus:string;snapshot:{payable:number;table?:string;mode:string};
    payment?:{amount:number;method:string;parts?:unknown};
    cancellation:Event&{previousStatus?:string;refundDue?:number;refunds?:Refund[]}};
export function logQuery(q:Record<string,unknown>){
    const ref=typeof q.ref==="string"?q.ref.trim().replace(/^#/,"").toLowerCase():"";
    if((q.ref!==undefined&&typeof q.ref!=="string")||!/^([a-f0-9-]{1,36})?$/.test(ref)||
        (q.view!=="activity"&&q.view!=="due"))throw Error();
    const base={status:"CANCELLED",...(ref&&{_id:new RegExp("^"+ref)})};
    if(q.view==="due")return {span:null,where:{...base,paymentStatus:"PAID","cancellation.refundDue":{$gt:0}}};
    const span=range(q.from,q.to),within={$gte:span.start,$lt:span.end};
    return {span,where:{...base,$or:[{"cancellation.at":within},{"cancellation.refunds":{$elemMatch:{at:within}}}]}};
}
function money(n:number){
    if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid balance");
    return n;
}
export function cancellationLog(orders:LogOrder[],span:ReturnType<typeof range>|null){
    const total={cancelled:0,value:0,returned:0,due:0};
    const inside=(at:Date)=>{
        if(!(at instanceof Date)||!Number.isFinite(+at))throw Error("Missing time");
        return !span||(at>=span.start&&at<span.end);
    };
    const rows=orders.flatMap(o=>{
        const c=o.cancellation,p=o.payment,paid=o.paymentStatus==="PAID";
        if(paid!==!!p||(!paid&&o.paymentStatus!=="UNPAID")||(p&&p.amount!==o.snapshot.payable))throw Error();
        const value=money(o.snapshot.payable),due=money(c.refundDue??0);
        const parts=p?allocations(p).map(x=>({...x,left:x.amount})):[];
        let balance=p?.amount??0;
        const cancelledHere=inside(c.at);
        const refunds=(c.refunds??[]).map(r=>{
            const part=parts.find(x=>x.method===r.method);
            if(!part||!money(r.amount)||r.amount>part.left)throw Error();
            part.left-=r.amount;balance-=r.amount;
            return {id:r.id,method:r.method,amount:r.amount,by:r.by,reason:r.reason,at:r.at,here:inside(r.at)};
        });
        if(due!==balance)throw Error("Unreconciled refund");
        const recent=refunds.filter(r=>r.here);
        if(span?!cancelledHere&&!recent.length:due===0)return [];
        if(cancelledHere){total.cancelled++;total.value=money(total.value+value);}
        for(const r of recent)total.returned=money(total.returned+r.amount);
        total.due=money(total.due+due);
        const state=!paid?"Unpaid":!value?"Zero bill":!due?"Fully refunded":refunds.length?"Partial":"Pending";
        const last=recent.reduce((t,r)=>Math.max(t,+r.at),cancelledHere?+c.at:0);
        return [{id:o._id,mode:o.snapshot.mode,table:o.snapshot.table??"",at:c.at,reason:c.reason,by:c.by,
            previous:c.previousStatus??"PLACED",value,due,state,parts,refunds,cancelledHere,last}];
    }).sort((a,b)=>b.last-a.last||a.id.localeCompare(b.id));
    return {rows,total};
}
