import {BillError} from "./quote";
export const defaults={enabled:true,birthdays:true,spend:10000,earn:1,cost:10,off:1000,birthdayOff:1000,minimum:0,cap:0,days:0};
export type Policy=typeof defaults;
export function parsePolicy(input:unknown):Policy{
    if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(defaults,k)))throw new BillError("Invalid settings.");
    const p=input as Policy;
    for(const k of Object.keys(defaults) as (keyof Policy)[]){
        const n=p[k];
        if(k==="enabled"||k==="birthdays"){
            if(typeof n!=="boolean")throw new BillError("Choose on or off.");
        }else if(typeof n!=="number"||!Number.isSafeInteger(n)||n<(["minimum","cap","days"].includes(k)?0:1)||
            n>(k==="days"?3650:k==="earn"||k==="cost"?100000:100000000))throw new BillError("Check reward field "+k+".");
    }
    return {...p};
}
export function offerValue(p:Policy,kind:string){
    const amount=kind==="points"?p.off:p.birthdayOff;
    return p.cap?Math.min(amount,p.cap):amount;
}
export function earned(net:number,p:Policy){
    const result=p.enabled?Math.floor(net/p.spend)*p.earn:0;
    if(!Number.isSafeInteger(result))throw new BillError("Points exceed the safe limit.");
    return result;
}
type Event={day:string;at:number;delta:number;expires:string};
// Apply each redemption at the date of placement, consuming earliest expiries first.
export function balance(events:Event[],today:string){
    let debt=0;
    const lots=new Map<string,number>();
    for(const e of events.sort((a,b)=>a.at-b.at||b.delta-a.delta)){
        if(e.delta>0){
            const clear=Math.min(debt,e.delta);debt-=clear;
            lots.set(e.expires,(lots.get(e.expires)??0)+e.delta-clear);
        }else{
            let need=-e.delta;
            for(const end of [...lots.keys()].sort()){
                if(end<=e.day){lots.delete(end);continue;}
                const available=lots.get(end)!;
                const take=Math.min(available,need);need-=take;
                if(take===available)lots.delete(end);else lots.set(end,available-take);
                if(!need)break;
            }
            debt+=need;
        }
    }
    let total=-debt;
    for(const [end,n] of lots)if(end>today)total+=n;
    if(!Number.isSafeInteger(total))throw new BillError("Invalid points balance.");
    return total||0;
}
