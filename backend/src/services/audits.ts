import {quantity} from "./stock";
import {adjust} from "./adjustments";
export class AuditError extends Error {}
export function requireAudit(valid:unknown,message:string):asserts valid{
    if(!valid)throw new AuditError(message);
}
export function parseAudit(body:unknown){
    const {key,reason,lines}=(body??{}) as Record<string,unknown>;
    requireAudit(typeof key==="string"&&/^[a-f0-9]{32}$/.test(key),"Invalid audit reference.");
    requireAudit(typeof reason==="string"&&reason.length<=180&&reason.replace(/\s/g,"").length>=3,"Enter an audit reason of 3 to 180 characters.");
    requireAudit(Array.isArray(lines)&&lines.length>0&&lines.length<=50,"Count between 1 and 50 ingredients per audit.");
    const seen=new Set<string>();
    const entries=lines.map(raw=>{
        const {id,version,count}=raw??{};
        requireAudit(typeof id==="string"&&/^[a-f0-9]{24}$/.test(id)&&!seen.has(id),"Invalid or duplicate ingredient.");
        seen.add(id);
        requireAudit(Number.isSafeInteger(version)&&version>=0&&typeof count==="string"&&count.length<=13,"Check count and stock version.");
        return {id,version:Number(version),count};
    });
    return {key,reason:reason.trim(),entries};
}
type StockRow={balance:number;unit:string;valuePaise?:number|null};
export function compareCount(stock:StockRow,count:string,name:string,reason:string){
    const after=quantity(count,stock.unit);
    requireAudit(after!==null,name+" requires a non-negative count. Use whole pieces or up to three decimals for g and ml.");
    const {balance:before,unit}=stock;
    const previousPaise=stock.valuePaise??null;
    requireAudit(Number.isSafeInteger(before)&&before>=0&&(unit!=="pcs"||before%1000===0)&&
        (previousPaise===null||(Number.isSafeInteger(previousPaise)&&previousPaise>=0&&(before>0||previousPaise===0))),"Check saved stock for "+name+".");
    if(after===before)return {before,after,unit,previousPaise,changePaise:0,remainingPaise:previousPaise,delta:0};
    return adjust(stock,"Physical count",count,reason);
}
export function totals(rows:{delta:number;changePaise:number|null}[]){
    let shortage=0,surplus=0,unknown=0,known=0;
    for(const r of rows){
        if(r.delta<0)shortage++;
        if(r.delta>0)surplus++;
        if(r.changePaise==null)unknown++;
        else known+=r.changePaise;
        requireAudit(Number.isSafeInteger(known),"Audit value exceeds the limit.");
    }
    return {shortage,surplus,unknown,known,matched:rows.length-shortage-surplus};
}
