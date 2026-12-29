import {createHash,randomBytes} from "node:crypto";

export class StaffError extends Error {
    constructor(message:string,readonly status=400){super(message)}
}
export function staffDigest(value:unknown){
    const code=typeof value==="string"?value.replace(/[\s-]/g,"").toUpperCase():"";
    if(!/^[0-9A-F]{16}$/.test(code))throw new StaffError("Enter the 16-character staff code.");
    return createHash("sha256").update(code).digest("hex");
}
export function issueCode(now=Date.now()){
    const code=randomBytes(8).toString("hex").toUpperCase().match(/.{4}/g)!.join("-");
    return {code,digest:staffDigest(code),expires:new Date(now+600000)};
}
export function profile(value:unknown,adding:boolean){
    if(!value||typeof value!=="object"||Array.isArray(value))throw new StaffError("Invalid employee.");
    const data=value as Record<string,unknown>;
    const allowed=["name","phone","role","code","duty",...(adding?[]:["revision","isActive"])];
    if(Object.keys(data).some(k=>!allowed.includes(k)))throw new StaffError("Unexpected employee field.");
    const name=typeof data.name==="string"?data.name.trim():"";
    const phone=typeof data.phone==="string"?data.phone.trim():"";
    const role=data.role;
    if(!name||name.length>80||/[\x00-\x1f]/.test(name))throw new StaffError("Enter a name of up to 80 characters.");
    if((data.phone!==undefined&&typeof data.phone!=="string")||(phone&&!/^\+?\d{7,15}$/.test(phone)))
        throw new StaffError("Enter 7–15 digits with an optional + prefix.");
    if(role!=="MANAGER"&&role!=="CASHIER"&&role!=="KITCHEN"&&role!=="SERVING"&&role!=="DELIVERY")throw new StaffError("Choose an employee role.");
    if(!adding&&(typeof data.isActive!=="boolean"||typeof data.revision!=="number"||!Number.isSafeInteger(data.revision)||data.revision<0))
        throw new StaffError("Invalid edit. Refresh the directory.");
    if(data.code!==undefined)staffDigest(data.code);
    if(data.duty!==undefined&&typeof data.duty!=="string")
        throw new StaffError("Work assignment must be text.");
    const duty=data.duty?.replace(/\t+/g," ").trim();
    if(duty&&duty.length>120)throw new StaffError("Work assignment exceeds 120 characters.");
    if(duty&&/[\x00-\x1f]/.test(duty))
        throw new StaffError("Work assignment contains a line break or hidden character. Retype it on one line.");
    return {name,phone,role,...(typeof duty==="string"?{duty}:{}),isActive:adding||data.isActive===true} as const;
}
type Access={duty?:string|null,role:string,isActive:boolean};
export function changeLabel(before:Access|null,after:Access){
    if(!before)return "Assigned as "+after.role;
    const labels=[];
    if(before.role!==after.role)labels.push(before.role+" → "+after.role);
    if(before.isActive!==after.isActive)labels.push(after.isActive?"Reactivated":"Deactivated");
    if(after.duty!==undefined&&(before.duty||"")!==after.duty)labels.push("Work assignment updated");
    return labels.join(" · ")||"Profile updated";
}
type Event={at?:Date|string|null,by?:string|null,status?:string|null};
type Ticket={_id:string,createdBy?:string,createdAt?:Date,payment?:Event,edits?:readonly Event[],kitchenHistory?:readonly Event[],cancellation?:Event&{refunds?:readonly Event[]}};
export function activity(rows:Ticket[],user:string){
    const result:{at:Date,label:string}[]=[];
    for(const row of rows){
        function record(event:Event|undefined,action:string){
            if(event?.by!==user||!event.at)return;
            const at=new Date(event.at);
            if(Number.isFinite(at.getTime()))result.push({at,label:action+" · #"+row._id.slice(0,8).toUpperCase()});
        }
        record({by:row.createdBy,at:row.createdAt},"Placed order");
        record(row.payment,"Recorded payment");
        record(row.cancellation,"Cancelled order");
        for(const e of row.cancellation?.refunds??[])record(e,"Recorded refund");
        for(const e of row.edits??[])record(e,"Edited order");
        for(const e of row.kitchenHistory??[])record(e,e.status?"Kitchen · "+e.status:"Kitchen update");
    }
    return result.sort((a,b)=>+b.at-+a.at).slice(0,50);
}
