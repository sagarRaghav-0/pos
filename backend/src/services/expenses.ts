import {createHash} from "node:crypto";
import {today,totals,type Book} from "./payroll";
import type {Shift} from "./register";

export class ExpenseError extends Error{}
export function ensure(ok:unknown,message:string):asserts ok{if(!ok)throw new ExpenseError(message)}
export const defaults=["Rent","Electricity","Water","Gas","Packaging","Delivery","Maintenance","Cleaning","Internet","Marketing","Other"];
export const exclusions=["Inventory purchase","Payroll settlement","Already recorded","Non-operating"];
export type Entry={id:string,date:string,note:string,amount:number,category:string,source:string,series?:string,voidReason?:string};
export type Ledger={entries:Entry[],classifications:Record<string,string>,history:{at:string,by:string,action:string,id:string,previous?:string}[]};
export const blank=():Ledger=>({entries:[],classifications:{},history:[]});
export function text(v:unknown,max=120){
    ensure(typeof v==="string"&&!/[\x00-\x1f]/.test(v),"Use plain text.");
    const value=v.trim().replace(/\s+/g," ");
    ensure(value.length>=2&&value.length<=max,"Enter 2–"+max+" characters.");
    return value;
}
export function category(v:unknown){
    const name=text(v,40);
    ensure(!/^(?:[=+\-@]|__proto__|constructor|prototype)/i.test(name)&&
        !/\b(?:salary|salaries|wages?|payroll|inventory|ingredients?|stock|purchases?|refunds?|unclassified)\b/i.test(name)&&
        !exclusions.some(k=>k.toLowerCase()===name.toLowerCase()),"Use a non-inventory operating category. Salaries come from payroll.");
    return defaults.find(k=>k.toLowerCase()===name.toLowerCase())||name;
}
export function monthEnd(month:string){
    ensure(/^20\d\d-(0[1-9]|1[012])$/.test(month),"Invalid month.");
    return new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
}
export function plan(input:Record<string,unknown>,now:string,id:string){
    const {date,amount,source,months}=input;
    ensure(typeof date==="string"&&/^20\d\d-\d\d-\d\d$/.test(date)&&date<=now&&date.slice(8)!=="00"&&date<=monthEnd(date.slice(0,7)),"Select an existing date through today.");
    ensure(typeof amount==="string"&&/^\d{1,7}(\.\d{1,2})?$/.test(amount),"Enter rupees with at most two decimal places.");
    const [whole,fraction=""]=amount.split(".");
    const paise=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    ensure(paise>0,"Enter a positive amount.");
    ensure(source==="Bank / UPI"||source==="Card"||source==="Outside cash"||source==="Accrued","Select how the expense was recorded.");
    ensure(typeof months==="number"&&Number.isInteger(months)&&months>=1&&months<=24,"Choose 1–24 months.");
    const name=category(input.category),note=text(input.note);
    return Array.from({length:months},(_,offset):Entry=>{
        const month=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7))-1+offset,1)).toISOString().slice(0,7);
        const target=month+date.slice(7),last=monthEnd(month);
        return {date:target>last?last:target,id:id+"-"+offset,amount:paise,note,category:name,
            source:offset?"Accrued":source,...(months>1?{series:id}:{})};
    });
}
export function registerRows(shifts:Shift[],month:string,ledger:Ledger){
    const rows:Entry[]=[];
    const seen=new Set<string>();
    for(const shift of shifts)shift.moves.forEach((move,index)=>{
        if(move.kind!=="expense")return;
        const date=today(+new Date(move.at));
        if(!date.startsWith(month+"-"))return;
        const id=createHash("sha256").update(JSON.stringify([shift.opened,shift.by,index,move.at,move.amount,move.by,move.note])).digest("hex");
        ensure(!seen.has(id),"Ambiguous drawer expense.");
        seen.add(id);
        rows.push({id,date,amount:move.amount,note:move.note,source:"Drawer",category:ledger.classifications[id]||"Unclassified"});
    });
    return rows;
}
export function append(ledger:Ledger,entry:Entry,drawer:Entry[]){
    ensure(![...ledger.entries,...drawer].some(e=>!e.voidReason&&e.date===entry.date&&e.amount===entry.amount&&
        e.note.trim().replace(/\s+/g," ").toLowerCase()===entry.note.toLowerCase()),
        "Matching amount, date and description already exist on "+entry.date+". Include a unique invoice reference for a separate expense.");
    ensure(ledger.entries.length<3000,"Monthly entry limit reached.");
    ledger.entries.push(entry);
}
export function summarize(ledger:Ledger,drawer:Entry[],asOf:string){
    const rows=[...ledger.entries,...drawer].sort((a,b)=>b.date.localeCompare(a.date));
    const groups=new Map<string,number>();
    let total=0,pending=0,upcoming=0;
    const items=rows.map(e=>{
        const status=e.voidReason?"Voided":e.date>asOf?"Scheduled":e.category==="Unclassified"?"Review":exclusions.includes(e.category)?"Excluded":"Included";
        ensure(Number.isSafeInteger(e.amount)&&e.amount>0,"Invalid expense amount.");
        if(status==="Review")pending++;
        if(status==="Scheduled")upcoming+=e.amount;
        if(status==="Included"){
            total+=e.amount;
            groups.set(e.category,(groups.get(e.category)??0)+e.amount);
        }
        return {...e,status};
    });
    ensure(Number.isSafeInteger(total)&&Number.isSafeInteger(upcoming),"Expense total too large.");
    return {items,total,pending,upcoming,groups:Array.from(groups).sort((a,b)=>b[1]-a[1])};
}
export function labour(month:string,staff:{active:boolean,createdAt?:Date,book?:Book}[]){
    let cost=0,missing=0,drafts=0,count=0;
    for(const person of staff){
        const row=person.book?.months?.[month];
        if(!row?.settings){
            // Earlier payroll records take precedence over the directory creation date.
            const joined=person.createdAt?.getTime();
            const predatesProfile=joined!==undefined&&Number.isFinite(joined)&&month<today(joined).slice(0,7);
            const recorded=Object.values(row?.days??{}).some(day=>day.kind!=="Outside employment");
            if((person.active&&!predatesProfile)||recorded)missing++;
            continue;
        }
        const pay=totals(month,row).pay!;
        cost+=pay.salary-pay.loss+pay.extra;
        if(!row.closed)drafts++;
        count++;
    }
    ensure(Number.isSafeInteger(cost)&&cost>=0,"Invalid payroll total.");
    return {cost,missing,drafts,count};
}
