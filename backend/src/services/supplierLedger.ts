import {check,clean,money} from "./purchases";
import {summary,type Shift} from "./register";

export type Entry={kind:"payment"|"reversal"|"terms";amount:number;method:string;due:string;note:string;by:string;at:Date;reverses:number};
export type Ledger={entries:Entry[]};
export const businessDay=(now=new Date())=>new Date(now.getTime()+19800000).toISOString().slice(0,10);
function dueDate(value:unknown){
    if(value==="")return "";
    check(typeof value==="string"&&/^20\d\d-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
        new Date(value).toISOString().slice(0,10)===value,"Choose a valid due date.");
    return value;
}
export function balance(total:number,ledger?:Ledger|null,today=businessDay()){
    check(Number.isSafeInteger(total)&&total>0,"Check the original invoice.");
    const entries=ledger?.entries??[];
    let paid=0;
    for(const entry of entries){
        paid+=entry.amount;
        check(Number.isSafeInteger(paid)&&paid>=0&&paid<=total,"Invalid payment balance.");
    }
    const due=entries.at(-1)?.due??"";
    const outstanding=total-paid;
    const state=!entries.length?"Needs review":!outstanding?"Paid":due&&due<today?"Overdue":paid?"Partial":"Unpaid";
    return {paid:entries.length?paid:null,outstanding:entries.length?outstanding:null,due,state,version:entries.length};
}
export function record(total:number,ledger:Ledger|undefined,input:any,by:string,at=new Date()){
    const before=balance(total,ledger),entries=ledger?.entries??[];
    check(input?.version===before.version,"Invoice changed. Refresh the statement before trying again.");
    check(entries.length<1000,"Invoice history limit reached.");
    const kind=input.kind,note=clean(input.note);
    check(note.length<=160,"Use a shorter note.");
    const entry:Entry={kind,by,at,note,amount:0,method:"",due:before.due,reverses:0};
    if(kind==="terms"){
        entry.due=dueDate(input.due);
        check(!entries.length||entry.due!==before.due,"Change the due date first.");
    }else if(kind==="payment"){
        const amount=input.amount==="full"?(before.outstanding??total):money(input.amount);
        check(amount>0&&amount<=(before.outstanding??total),"Payment must be positive and within the remaining balance.");
        check(["Cash outside drawer","Cash drawer","UPI","Bank","Card"].includes(input.method),"Choose the payment method.");
        entry.method=input.method;
        entry.amount=amount;
        if(!entries.length)entry.due=dueDate(input.due??"");
    }else{
        check(kind==="reversal"&&Number.isSafeInteger(input.reverses)&&input.reverses>0&&note.length>=3,"Choose a payment and enter a correction reason.");
        const source=entries[input.reverses-1];
        check(source?.kind==="payment"&&!entries.some(e=>e.reverses===input.reverses),"Payment missing or already reversed.");
        entry.amount=-source.amount;entry.method=source.method;entry.reverses=input.reverses;
    }
    return {entries:[...entries,entry]};
}
export function drawerSettlement(shift:Shift|null,entry:Entry,invoice:string):Shift{
    check(shift&&!shift.closed,"Open a shift before recording drawer cash.");
    check(shift.moves.length<500,"Shift entry limit reached.");
    check(entry.method==="Cash drawer"&&entry.amount!==0,"Invalid drawer settlement.");
    check(entry.amount<0||summary(shift).expected>=entry.amount,"Insufficient cash in this drawer.");
    const next:Shift={...shift,moves:[...shift.moves,{kind:entry.amount>0?"supplierOut":"supplierIn",amount:Math.abs(entry.amount),
        by:entry.by,at:entry.at,note:"Supplier invoice "+invoice+" · "+entry.note}]};
    summary(next);
    return next;
}
