import { allocations } from "./payments";
export type Actor={role:string;userId:string};
export type Move={kind:"in"|"expense"|"drop"|"supplierOut"|"supplierIn";amount:number;by:string;at:Date;note:string};
export type Shift={opened:Date;by:string;opening:number;cash:number;refunds:number;moves:Move[];
    closed?:Date;closedBy?:string;actual?:number;note?:string};
export class RegisterError extends Error {}
export function cashPart(p:Parameters<typeof allocations>[0]){
    return allocations(p).find(x=>x.method==="Cash")?.amount??0;
}
function check(n:number){
    if(!Number.isSafeInteger(n))throw new RegisterError("Check cash amount.");
    return n;
}
export function summary(s:Shift){
    const sums={in:0,expense:0,drop:0,supplierOut:0,supplierIn:0};
    for(const m of s.moves)sums[m.kind]=check(sums[m.kind]+m.amount);
    const expected=check(check(s.opening+s.cash+sums.in)-s.refunds-sums.expense-sums.drop+sums.supplierIn-sums.supplierOut);
    return {...sums,expected,variance:s.actual===undefined?null:check(s.actual-expected)};
}
export function permitted(a:Actor,s:Shift|null){
    return !!a.userId && (["OWNER","MANAGER"].includes(a.role)||
        (a.role==="CASHIER"&&(!s||a.userId===s.by)));
}
export function action(a:Actor,s:Shift|null,input:{kind:string;amount:number;note:string},at:Date):Shift{
    if(!permitted(a,s)||s?.closed)throw new RegisterError("Ask the shift opener or manager.");
    const {kind,amount}=input;
    if(check(amount)<0||amount>9999999999||typeof input.note!=="string"||input.note.length>160||/[\x00-\x1f]/.test(input.note))
        throw new RegisterError("Check amount and reason.");
    const note=input.note.trim();
    if(!s){
        if(kind!=="open")throw new RegisterError("Open a shift first.");
        return {opened:at,by:a.userId,opening:amount,cash:0,refunds:0,moves:[]};
    }
    const {expected}=summary(s);
    if(kind==="close"){
        if(expected!==amount&&note.length<3)throw new RegisterError("Explain the difference before closing.");
        return {...s,closed:at,closedBy:a.userId,actual:amount,note};
    }
    if(kind!=="in"&&kind!=="expense"&&kind!=="drop")throw new RegisterError("Unknown cash action.");
    if(amount===0||note.length<3||s.moves.length>=500)throw new RegisterError("Enter a positive amount and a reason. Limit 500 entries per shift.");
    if(kind!=="in"&&amount>expected)throw new RegisterError("Insufficient drawer cash.");
    return {...s,moves:[...s.moves,{kind,amount,by:a.userId,at,note}]};
}
export function closingDay(date:string){
    const start=new Date(date+"T00:00:00+05:30");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+start)||new Date(+start+19800000).toISOString().slice(0,10)!==date)
        throw new RegisterError("Invalid closing date.");
    return {$gte:start,$lt:new Date(+start+86400000)};
}
