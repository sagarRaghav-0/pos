import {allocations} from "./payments";
const DAY=86400000, OFFSET=330*60000;
export const activeStages=["PLACED","PREPARING","READY"];
export function weekStart(now:Date){
    return new Date(Math.floor((now.getTime()+OFFSET)/DAY)*DAY-OFFSET-6*DAY);
}
export type SaleRow={
    rounds?:{status:string}[];_id:string; createdAt:Date; status:string; paymentStatus:string;
    cancellation?:{refundDue?:number};payment?:{parts?:unknown;amount:number;method:string;at:Date};
    snapshot:{mode:string;payable:number;discount:number;tax:number;lines:{productId:string;name:string;quantity:number}[]};
};
function sum(a:number,b:number){
    if(!Number.isSafeInteger(b)||b<0||!Number.isSafeInteger(a+b))throw Error("Invalid sales amount");
    return a+b;
}
export function sales(now:Date){
    const start=weekStart(now).getTime();
    const days=Array.from({length:7},(_,i)=>({
        date:new Date(start+i*DAY+OFFSET).toISOString().slice(0,10),
        orders:0,cancelled:0,cancelledValue:0,refundDue:0,unpaid:0,paid:0,collected:0,tax:0,discount:0,
        methods:{Cash:0,UPI:0,Card:0},
        recent:[] as {ref:string;time:string;mode:string;status:string;amount:number;payment:string}[],
        products:new Map<string,{name:string;units:number}>()
    }));
    const kitchen={PLACED:0,PREPARING:0,READY:0};
    function bucket(time:Date){
        return days[Math.floor((time.getTime()-start)/DAY)];
    }
    function add(r:SaleRow){
        const b=r.snapshot, ordered=bucket(r.createdAt),p=r.payment;
        if(r.status!=="CANCELLED")for(const {status} of r.rounds?.length?r.rounds:[r]){
            if(status==="PLACED"||status==="PREPARING"||status==="READY")kitchen[status]++;
        }
        if(ordered){
            ordered.orders++;
            if(r.status==="CANCELLED"){
                ordered.cancelled++;ordered.cancelledValue=sum(ordered.cancelledValue,b.payable);
            }else if(r.paymentStatus==="UNPAID")ordered.unpaid++;
            ordered.recent.push({ref:r._id.slice(0,8).toUpperCase(),time:r.createdAt.toISOString(),mode:b.mode,
                status:r.status,amount:b.payable,payment:r.status==="CANCELLED"?(p?"Paid · cancelled":"No payment due"):p?.method??"Unpaid"});
            ordered.recent.sort((a,c)=>c.time.localeCompare(a.time));
            if(ordered.recent.length>5)ordered.recent.pop();
        }
        if(r.status==="CANCELLED"&&r.paymentStatus==="PAID"&&r.payment&&r.cancellation?.refundDue){
            const paidDay=bucket(r.payment.at);
            if(paidDay)for(const d of [paidDay])d.refundDue=sum(d.refundDue,r.cancellation.refundDue);
        }
        if(r.status==="CANCELLED"||r.paymentStatus!=="PAID")return;
        if(!p||p.amount!==b.payable)throw Error("Payment mismatch");
        const d=bucket(p.at);
        if(!d)return;
        const parts=allocations(p);
        d.paid++;d.collected=sum(d.collected,p.amount);
        for(const part of parts)d.methods[part.method]=sum(d.methods[part.method],part.amount);
        d.tax=sum(d.tax,b.tax);d.discount=sum(d.discount,b.discount);
        for(const l of b.lines){
            const item=d.products.get(l.productId)??{name:l.name,units:0};
            item.units=sum(item.units,l.quantity);d.products.set(l.productId,item);
        }
    }
    return {add,report:()=>({asOf:now.toISOString(),kitchen,days:days.map(({products,...day})=>({
        ...day,top:[...products.values()].sort((a,b)=>b.units-a.units||a.name.localeCompare(b.name)).slice(0,5)
    }))})};
}
