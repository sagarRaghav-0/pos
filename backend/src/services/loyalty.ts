import {defaults,parsePolicy,offerValue,earned,balance,type Policy} from "./rewards";
import {BillError} from "./quote";
export function phone(raw:unknown){
    if(typeof raw!=="string"||raw.length>24)throw new BillError("Enter a mobile number.");
    const value=raw.replace(/[ ()-]/g,"").replace(/^(?:\+?91|0)(?=\d{10}$)/,"");
    if(!/^[6-9]\d{9}$/.test(value))throw new BillError("Enter a valid Indian mobile number.");
    return value;
}
export function profile(input:any){
    const name=typeof input?.name==="string"?input.name.trim():"";
    const birthday=input?.birthday??"";
    if(!name||name.length>80||/[\x00-\x1f]/.test(name)||input?.consent!==true)throw new BillError("Check the name and confirm customer consent.");
    if(birthday!==""&&(typeof birthday!=="string"||!/^\d\d-\d\d$/.test(birthday)||!Number.isFinite(Date.parse("2000-"+birthday))||
       new Date("2000-"+birthday).toISOString().slice(5,10)!==birthday))throw new BillError("Enter birthday as MM-DD.");
    return {phone:phone(input.phone),name,birthday};
}
export function istDay(now=new Date()){return new Date(now.getTime()+19800000).toISOString().slice(0,10);}
type Sale={loyalty?:any;createdAt?:Date;payment?:any;status?:string,paymentStatus?:string,snapshot:any,reward?:string|null,birthdayYear?:string|null};
export function summary(rows:Sale[],birthday:string,day=istDay(),current:Policy=defaults){
    let visits=0,spent=0,used=false;
    const events:Parameters<typeof balance>[0]=[];
    for(const row of rows){
        if(row.status==="CANCELLED")continue;
        const p=row.loyalty?parsePolicy(row.loyalty):defaults;
        if(row.reward==="points"){
            const at=new Date(row.createdAt??0);
            events.push({at:at.getTime(),day:istDay(at),delta:-p.cost,expires:""});
        }
        if(row.reward==="birthday"&&row.birthdayYear===day.slice(0,4))used=true;
        if(row.paymentStatus!=="PAID")continue;
        const {payable,tax,deliveryPaise}=row.snapshot;
        const net=payable-tax-deliveryPaise;
        if(![payable,tax,deliveryPaise,net].every(x=>Number.isSafeInteger(x)&&x>=0))throw new BillError("Check order totals.");
        visits++;spent+=payable;
        const at=new Date(row.payment?.at??row.createdAt??0);
        const delta=earned(net,p);
        if(delta)events.push({at:at.getTime(),day:istDay(at),delta,expires:p.days?istDay(new Date(at.getTime()+86400000*p.days)):"9999-12-31"});
    }
    return {spent,points:balance(events,day),visits,repeat:visits>=2,birthdayOffer:current.birthdays&&!!birthday&&birthday===day.slice(5)&&!used};
}
export function link(raw:any){
    if(raw===undefined)return undefined;
    if(!raw||typeof raw.id!=="string"||!/^[0-9a-f]{24}$/.test(raw.id)||!["none","points","birthday"].includes(raw.reward))throw new BillError("Invalid customer selection.");
    return {customerId:raw.id as string,reward:raw.reward as string};
}
export function checkOffer(reward:string,bill:any,stats:ReturnType<typeof summary>,p:Policy=defaults){
    if(reward==="none")return;
    const amount=offerValue(p,reward);
    if(bill.discountMode!=="Fixed"||bill.discount!==amount||bill.subtotal<=amount||bill.subtotal<p.minimum)
        throw new BillError("Check the reward discount and minimum subtotal.");
    if(reward==="points"&&p.enabled&&stats.points>=p.cost||reward==="birthday"&&p.birthdays&&stats.birthdayOffer)return;
    throw new BillError("This reward is unavailable. Refresh the customer profile.");
}
