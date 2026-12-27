export type Food={outletId:string,from:string,to:string,paid:{net:number,known:number,missing:number,orders:number},waste:{known:number,unknown:number},prepared:{known:number,unknown:number,missing:number}};
export type Costs={total:number,pending:number,payroll:{cost:number,missing:number,drafts:number,count:number}};
export function estimate(c:Costs,f?:Food){
    if(!f||f.paid.missing||f.waste.unknown||f.prepared.unknown||f.prepared.missing||c.pending||c.payroll.missing)return null;
    const amounts=[f.paid.net,f.paid.known,f.waste.known,f.prepared.known,c.total,c.payroll.cost];
    const value=amounts.slice(1).reduce((sum,n)=>sum-n,amounts[0]);
    return amounts.every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isSafeInteger(value)?value:null;
}
export function csvCell(v:string){
    return '"'+(/^[\s\uFEFF]*[=+@-]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
}
