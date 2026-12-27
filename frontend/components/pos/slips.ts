import type {Order} from "./Payments";
export type Preferences={width:number;kitchenWidth:number;name:string;address:string;phone:string;gstin:string;footer:string;
    receipts:boolean;kitchen:boolean;autoKitchen:boolean;autoReceipt:boolean;logo:string};
export type KitchenSlip={orderId:string;round:number;id:string;createdAt:string;mode:string;table:string;
    lines:{quantity:number;size:string;name:string;extras:{name:string;portions:number}[]}[]};
type Line={text:string;right?:string;style?:"title"|"center"|"item"|"total"|"rule"|"small"};
export type Slip={width:number;logo:string;lines:Line[]};
const ref=(v:string)=>"#"+v.slice(0,8).toUpperCase();
const time=(v:string)=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"short",timeStyle:"short"})+" IST";
const rupees=(v:number)=>"₹"+(v/100).toFixed(2);
const divider:Line={text:"",style:"rule"};
const center=(text:string):Line=>({text,style:"center"});
const title=(text:string):Line=>({text,style:"title"});
const service=(v:{mode:string;table:string})=>v.mode+(v.table?" · Table "+v.table:"");
function toppings(extras:{name:string;portions:number}[]):Line[]{
    return extras.map(e=>({text:"+ "+e.name+" × "+e.portions+" per item",style:"small"}));
}
export function receipt(o:Order,p:Preferences,outlet:string,copy=false,sample=false):Slip{
    const b=o.snapshot,pay=o.payment,cancel=o.status==="CANCELLED";
    const lines:Line[]=[title(p.name||outlet)];
    if(p.name&&p.name!==outlet)lines.push(center(outlet));
    if(p.address)lines.push(center(p.address));
    if(p.phone)lines.push(center(p.phone));
    if(p.gstin)lines.push(center("GSTIN "+p.gstin));
    if(sample)lines.push(title("SAMPLE"));
    if(copy)lines.push(center("DUPLICATE COPY"));
    lines.push(divider,title((pay?"Receipt ":"Bill ")+ref(o._id)),center(service(b)),center(time(o.createdAt)));
    if(pay?.tableGroup)lines.push(center("Table payment "+ref(pay.tableGroup)));
    if(cancel)lines.push(title("CANCELLED"));
    lines.push(divider);
    for(const l of b.lines){
        lines.push({text:l.quantity+" × "+l.name+" · "+l.variant.name,style:"item"},...toppings(l.extras),
            {text:rupees(l.unitPaise)+" each",right:rupees(l.linePaise)});
    }
    lines.push(divider,{text:"Subtotal",right:rupees(b.subtotal)},{text:"Discount",right:"−"+rupees(b.discount)},
        {text:"GST "+b.rules.taxBps/100+"% · "+b.rules.taxMode,right:rupees(b.tax)},
        {text:"Delivery",right:rupees(b.deliveryPaise)},{text:"Total",right:rupees(b.payable),style:"total"});
    if(pay){
        lines.push({text:"Paid · "+pay.method,right:rupees(pay.amount)},center(time(pay.at)));
        for(const v of pay.parts??[])lines.push({text:v.method,right:rupees(v.amount)});
        if(pay.method==="Cash")lines.push({text:"Received",right:rupees(pay.received)},{text:"Change",right:rupees(pay.change)});
        if(cancel){
            const refunds=o.cancellation?.refunds??[],due=o.cancellation?.refundDue;
            lines.push(divider);
            for(const entry of refunds)lines.push({text:"Refund · "+(entry.method||pay.method),right:rupees(entry.amount)},center(time(entry.at)));
            if(due===undefined)lines.push(title("Check refund status"));
            else if(due>0){
                if(refunds.length)lines.push(center("Partly refunded"));
                lines.push({text:"Refund due",style:"total",right:rupees(due)});
            }else lines.push(title(refunds.length?"Fully refunded":"No refund due"));
        }
    }else lines.push(title(cancel?"No payment due":"UNPAID"));
    if(!cancel&&p.footer)lines.push(divider,center(p.footer));
    return {width:p.width,logo:p.logo,lines};
}
export function kot(ticket:KitchenSlip,p:Preferences,outlet:string,sample=false):Slip{
    const lines:Line[]=[center(outlet),title((sample?"SAMPLE ":"")+"KOT "+ref(ticket.id))];
    if(ticket.round>1)lines.push(title("ADDITION · "+ticket.round),center("Order "+ref(ticket.orderId)));
    lines.push(center(time(ticket.createdAt)),title(service(ticket)));
    for(const l of ticket.lines)lines.push(divider,{text:l.quantity+" × "+l.name+" · "+l.size,style:"item"},...toppings(l.extras));
    return {width:p.kitchenWidth,logo:"",lines};
}
export function sampleSlip(p:Preferences,outlet:string,kitchen:boolean):Slip{
    const at=new Date().toISOString(),extras=[{groupId:"g",optionId:"x",name:"Extra Cheese",portions:1,pricePaise:4500}];
    const base={mode:"Dine-in",table:"16"};
    if(kitchen)return kot({...base,id:"demo0002",orderId:"demo0001",round:2,createdAt:at,
        lines:[{name:"Margherita Pizza",size:"Small",quantity:1,extras}]},p,outlet,true);
    return receipt({_id:"demo0001",createdAt:at,status:"HANDED_OFF",paymentStatus:"PAID",
        snapshot:{...base,subtotal:14400,deliveryPaise:0,discount:0,tax:720,payable:15120,rules:{taxBps:500,taxMode:"Added"},
            lines:[{productId:"p",name:"Margherita Pizza",variant:{variantId:"s",name:"Small"},unitPaise:14400,linePaise:14400,quantity:1,extras}]},
        payment:{at,amount:15120,received:16000,change:880,method:"Cash"}},p,outlet,false,true);
}
// The initial kitchen snapshot is a baseline, never a batch of new tickets.
export function newTickets<T extends {id:string;status:string}>(seen:Set<string>,rows:T[],initial:boolean){
    const fresh:T[]=[];
    for(const row of rows){
        if(!initial&&!seen.has(row.id)&&row.status==="PLACED")fresh.push(row);
        seen.add(row.id);
    }
    return fresh;
}
