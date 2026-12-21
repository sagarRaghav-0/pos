import {quantity} from "./stock";
export class InputError extends Error {}
export function check(ok:unknown,message:string):asserts ok{
    if(!ok)throw new InputError(message);
}
export function clean(x:unknown){
    return typeof x==="string"?x.normalize("NFKC").trim().replace(/\s+/g," "):"";
}
export function invoiceNumber(x:unknown){
    const key=clean(x).toUpperCase();
    check(/^[A-Z0-9][A-Z0-9/._-]{0,47}$/.test(key),"Use an invoice reference with letters, digits or / . _ -.");
    return key;
}
export function money(x:unknown){
    check(typeof x==="string"&&/^\d{1,8}(\.\d{1,2})?$/.test(x),"Enter rupees with up to two decimal places.");
    const [whole,part=""]=x.split(".");
    return Number(whole)*100+Number(part.padEnd(2,"0"));
}
export function parseLines(data:unknown){
    check(Array.isArray(data)&&data.length>0&&data.length<=30,"Choose 1 to 30 ingredients.");
    const ids=new Set<string>();
    return data.map(x=>{
        check(typeof x?.id==="string"&&/^[a-f0-9]{24}$/.test(x.id)&&!ids.has(x.id),"Select each ingredient once.");
        ids.add(x.id);
        check(Number.isSafeInteger(x.version)&&x.version>=0,"Refresh stock.");
        return {id:String(x.id),version:Number(x.version),qty:x.qty as unknown,total:x.total as unknown,prior:x.prior as unknown};
    });
}
export function receive(stock:{unit:string;balance:number;valuePaise?:number|null},line:{qty:unknown;total:unknown;prior?:unknown}){
    const added=quantity(line.qty,stock.unit);
    check(added&&added>0,"Use positive quantities and whole pieces.");
    const cost=money(line.total);
    check(cost>0,"Enter a positive line total.");
    const before=stock.balance,previousValue=stock.valuePaise??(before?money(line.prior):0);
    const after=before+added,valuePaise=previousValue+cost;
    check(Number.isSafeInteger(after)&&after<=999999999999&&Number.isSafeInteger(valuePaise),"Stock or value exceeds limit.");
    return {before,previousValue,added,cost,after,valuePaise};
}
