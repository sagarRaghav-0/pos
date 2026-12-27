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
type Sale={status?:string,paymentStatus?:string,snapshot:any,reward?:string|null,birthdayYear?:string|null};
export function summary(rows:Sale[],birthday:string,day=istDay()){
    let visits=0,spent=0,points=0,used=false;
    for(const row of rows){
        if(row.status==="CANCELLED")continue;
        if(row.reward==="points")points-=10;
        if(row.reward==="birthday"&&row.birthdayYear===day.slice(0,4))used=true;
        if(row.paymentStatus!=="PAID")continue;
        const {payable,tax,deliveryPaise}=row.snapshot;
        const net=payable-tax-deliveryPaise;
        if(![payable,tax,deliveryPaise,net].every(x=>Number.isSafeInteger(x)&&x>=0))throw new BillError("Check order totals.");
        visits++;spent+=payable;points+=Math.floor(net/10000);
    }
    return {spent,points,visits,repeat:visits>=2,birthdayOffer:!!birthday&&birthday===day.slice(5)&&!used};
}
export function link(raw:any){
    if(raw===undefined)return undefined;
    if(!raw||typeof raw.id!=="string"||!/^[0-9a-f]{24}$/.test(raw.id)||!["none","points","birthday"].includes(raw.reward))throw new BillError("Invalid customer selection.");
    return {customerId:raw.id as string,reward:raw.reward as string};
}
export function checkOffer(reward:string,bill:any,stats:ReturnType<typeof summary>){
    if(reward==="none")return;
    if(bill.discountMode!=="Fixed"||bill.discount!==1000||bill.subtotal<=1000)throw new BillError("A reward requires a ₹10 fixed discount and a subtotal above ₹10.");
    if(reward==="points"&&stats.points>=10||reward==="birthday"&&stats.birthdayOffer)return;
    throw new BillError("This reward is unavailable. Refresh the customer profile.");
}
