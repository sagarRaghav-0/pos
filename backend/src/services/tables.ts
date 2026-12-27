import {createHash} from "node:crypto";
import {BillError} from "./quote";
export const defaultTables=Array.from({length:20},(_,i)=>String(i+1));
export const tableKey=(label:string)=>label.trim().toUpperCase();
export function layout(input:unknown):string[]{
    if(!Array.isArray(input)||!input.length||input.length>100||
        input.some(x=>typeof x!=="string"||!x.trim()||x.length>24||/[,\x00-\x1f]/.test(x)))
        throw new BillError("Enter 1–100 table labels, up to 24 characters each.");
    const names=input.map(x=>x.trim());
    if(new Set(names.map(tableKey)).size!==names.length)throw new BillError("Each table needs a different label.");
    return names;
}
export type Seating={_id:string;createdAt:Date;status:string;__v?:number;snapshot:{table:string;payable:number;
    lines:{name:string;quantity:number;variant:{name:string};extras?:{name:string;portions:number}[]}[]}};
export function board(names:string[],orders:Seating[]){
    const groups=new Map<string,Seating[]>(names.map(n=>[tableKey(n),[]]));
    const labels=new Map(names.map(n=>[tableKey(n),n]));
    for(const o of orders){
        const key=tableKey(o.snapshot.table);
        if(!groups.has(key)){groups.set(key,[]);labels.set(key,o.snapshot.table)}
        groups.get(key)!.push(o);
    }
    return Array.from(groups,([key,rows])=>{
        const total=rows.reduce((sum,x)=>sum+x.snapshot.payable,0);
        if(!Number.isSafeInteger(total)||total<0)throw new BillError("Check the bill before proceeding.");
        const name=labels.get(key)!;
        const version=createHash("sha256").update(JSON.stringify([name,rows.map(x=>[x._id,x.__v,x.status,x.snapshot.payable])])).digest("hex");
        return {name,version,total,rows};
    });
}
export function plan(tables:ReturnType<typeof board>,body:Record<string,unknown>){
    const source=tables.find(t=>t.name===body.source);
    if(!source?.rows.length||source.version!==body.version)throw new BillError("Table changed. Refresh and review again.");
    const kind=body.kind;
    if(kind==="settle"){
        if(body.amount!==source.total||!source.total||!["Cash","Card","UPI"].includes(String(body.method))||typeof body.method!=="string"||
            source.rows.some(x=>x.snapshot.payable<=0))throw new BillError("Check payment or settle separately in Payments.");
        return {source,kind,method:body.method} as const;
    }
    const target=tables.find(t=>t.name===body.target);
    if(!target||source===target||target.version!==body.targetVersion||
        (kind!=="move"&&kind!=="merge")||Boolean(target.rows.length)!==(kind==="merge"))
        throw new BillError("Check destination and refresh the tables.");
    if(source.rows.length+target.rows.length>50)throw new BillError("Maximum 50 bills per group.");
    return {source,target,kind} as const;
}
