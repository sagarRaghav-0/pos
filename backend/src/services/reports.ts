import {allocations} from "./payments";
const DAY=86400000, IST=19800000;
function midnight(value:unknown){
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error();
    const date=new Date(value+"T00:00:00Z");
    if(date.toISOString().slice(0,10)!==value)throw Error();
    return date.getTime()-IST;
}
export function range(from:unknown,to:unknown){
    const start=midnight(from),end=midnight(to)+DAY;
    if(end<=start||end-start>366*DAY)throw Error();
    return {start:new Date(start),end:new Date(end)};
}
export type RecordRow={
    status:string;paymentStatus:string;createdAt:Date;
    cancellation?:{refunds?:{at:Date;amount:number;method?:string}[];refundDue?:number};payment?:{parts?:unknown;method:string;amount:number;at:Date};
    snapshot:{payable:number;subtotal:number;tax:number;discount:number;deliveryPaise:number;rules:{taxMode:string};
        lines:{quantity:number;productId:string;name:string;linePaise:number}[]};
};
function sum(a:number,b:number){
    if(!Number.isSafeInteger(b)||b<0||!Number.isSafeInteger(a+b))throw Error("Invalid amount");
    return a+b;
}
function empty(){
    return {received:0,inflow:{Cash:0,UPI:0,Card:0},outflow:{Cash:0,UPI:0,Card:0},orders:0,unpaid:0,cancelled:0,cancelledValue:0,refunded:0,refundDue:0,paid:0,subtotal:0,discount:0,addedTax:0,includedTax:0,delivery:0,collected:0,
        methods:{Cash:0,UPI:0,Card:0},counts:{Cash:0,UPI:0,Card:0}};
}
export function report({start,end}:ReturnType<typeof range>){
    const total=empty();
    const days=Array.from({length:(+end-+start)/DAY},(_,i)=>({
        date:new Date(+start+IST+i*DAY).toISOString().slice(0,10),...empty()
    }));
    const byDate=(date:Date)=>days[Math.floor((date.getTime()-+start)/DAY)];
    const products=new Map<string,{id:string;name:string;units:number;gross:number}>();
    function add(r:RecordRow){
        const b=r.snapshot,placed=byDate(r.createdAt);
        if(placed)for(const d of [placed,total]){
            d.orders++;
            if(r.status==="CANCELLED"){
                d.cancelled++;d.cancelledValue=sum(d.cancelledValue,b.payable);
            }else if(r.paymentStatus==="UNPAID")d.unpaid++;
        }
        if(r.paymentStatus==="PAID"){
            const p=r.payment;
            if(!p||!Number.isFinite(+p.at)||p.amount!==b.payable)throw Error("Invalid payment");
            const parts=allocations(p),paidDay=byDate(p.at);
            if(paidDay)for(const d of [paidDay,total]){
                d.received=sum(d.received,p.amount);
                for(const part of parts)d.inflow[part.method]=sum(d.inflow[part.method],part.amount);
            }
            if(r.status==="CANCELLED"){
                const limits=new Map<string,number>();
                for(const x of parts)limits.set(x.method,x.amount);
                let left=p.amount;
                for(const entry of r.cancellation?.refunds??[]){
                    const m=entry.method??p.method;
                    if((m!=="Cash"&&m!=="UPI"&&m!=="Card")||!Number.isSafeInteger(entry.amount)||entry.amount<=0||
                        entry.amount>(limits.get(m)??0)||!Number.isFinite(+entry.at))throw Error("Invalid refund");
                    limits.set(m,limits.get(m)!-entry.amount);left-=entry.amount;
                    const day=byDate(entry.at);
                    if(day)for(const d of [day,total])d.outflow[m]=sum(d.outflow[m],entry.amount);
                }
                if(left!==r.cancellation?.refundDue)throw Error("Unreconciled balance");
            }
        }
        if(r.status==="CANCELLED"&&r.paymentStatus==="PAID")for(const entry of r.cancellation?.refunds??[]){
            const recorded=byDate(entry.at);
            if(recorded)for(const d of [recorded,total])d.refunded=sum(d.refunded,entry.amount);
        }
        if(r.status==="CANCELLED"&&r.paymentStatus==="PAID"&&r.payment&&r.cancellation?.refundDue){
            const paidDay=byDate(r.payment.at);
            if(paidDay)for(const d of [paidDay,total])d.refundDue=sum(d.refundDue,r.cancellation.refundDue);
        }
        if(r.status==="CANCELLED"||r.paymentStatus!=="PAID")return;
        const p=r.payment;
        if(!p||!Number.isFinite(p.at.getTime()))throw Error("Missing payment");
        const day=byDate(p.at);
        if(!day)return;
        const parts=allocations(p),mode=b.rules.taxMode;
        if(!["Off","Included","Added"].includes(mode))throw Error();
        if(p.amount!==b.payable||b.subtotal-b.discount+(mode==="Added"?b.tax:0)+b.deliveryPaise!==b.payable||
            b.lines.reduce((n,l)=>sum(n,l.linePaise),0)!==b.subtotal)throw Error("Totals do not reconcile");
        for(const d of [day,total]){
            d.paid++;
            for(const {method,amount} of parts){
                d.methods[method]=sum(d.methods[method],amount);d.counts[method]++;
            }
            d.collected=sum(d.collected,p.amount);d.subtotal=sum(d.subtotal,b.subtotal);
            d.discount=sum(d.discount,b.discount);d.delivery=sum(d.delivery,b.deliveryPaise);
            if(mode==="Added")d.addedTax=sum(d.addedTax,b.tax);
            if(mode==="Included")d.includedTax=sum(d.includedTax,b.tax);
        }
        for(const l of b.lines){
            const x=products.get(l.productId)??{id:l.productId,name:l.name,units:0,gross:0};
            x.units=sum(x.units,l.quantity);x.gross=sum(x.gross,l.linePaise);products.set(l.productId,x);
        }
    }
    return {add,finish:()=>({total,days,products:[...products.values()].sort((a,b)=>b.gross-a.gross||a.name.localeCompare(b.name))})};
}
