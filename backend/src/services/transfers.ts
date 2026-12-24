export class TransferError extends Error {}
export function ensure(ok:unknown,message:string):asserts ok{
    if(!ok)throw new TransferError(message);
}
export type Balance={balance:number;unit:string;valuePaise?:number|null};
function valid(n:unknown):n is number{return typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;}
function validate(s:Balance,amount:number){
    ensure(valid(amount)&&amount>0&&valid(s.balance)&&["g","ml","pcs"].includes(s.unit),"Check stock and quantity.");
    ensure(s.unit!=="pcs"||!(amount%1000||s.balance%1000),"Use whole pieces.");
    ensure(valid(s.valuePaise)||(!s.balance&&s.valuePaise==null),"Value existing stock through Purchases first.");
    ensure(s.balance>0||!s.valuePaise,"Check the empty stock valuation.");
    return s.valuePaise??0;
}
export function send(s:Balance,amount:number){
    const value=validate(s,amount);
    ensure(amount<=s.balance,"Insufficient stock for dispatch.");
    const n=BigInt(s.balance);
    const cost=Number((BigInt(value)*BigInt(amount)+n/BigInt(2))/n);
    return {before:s.balance,after:s.balance-amount,cost,remaining:value-cost};
}
export function credit(s:Balance,amount:number,cost:number){
    const value=validate(s,amount);
    ensure(valid(cost)&&valid(value+cost)&&s.balance+amount<=999999999999,"Stock or valuation exceeds the supported limit.");
    return {before:s.balance,after:s.balance+amount,cost,remaining:value+cost};
}
export function authorize(action:string,source:string,target:string,here:string,state:string){
    ensure(source!==target,"Choose another outlet.");
    ensure((action==="receive"&&here===target)||(action==="return"&&here===source),"Wrong outlet for this action.");
    ensure(state==="In transit","Transfer already closed. Refresh history.");
}
