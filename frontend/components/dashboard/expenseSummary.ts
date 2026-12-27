export type Food={details?:string[],outletId:string,from:string,to:string,paid:{net:number,known:number,missing:number,orders:number},waste:{known:number,unknown:number},prepared:{known:number,unknown:number,missing:number}};
export type Costs={total:number,pending:number,payroll:{cost:number,missing:number,drafts:number,count:number}};
export function blockers(c:Costs,f?:Food){
    const issues:string[]=[];
    if(c.pending)issues.push("Drawer expenses awaiting classification: "+c.pending+". Review Entries.");
    if(c.payroll.missing)issues.push("Missing salary settings: "+c.payroll.missing+". Check Attendance & payroll.");
    if(!f)issues.push("Food costs unavailable. Refresh the report.");
    else{
        if(f.paid.missing)issues.push("Paid orders with incomplete costs: "+f.paid.missing+". Check Order history and Kitchen deductions.");
        if(f.waste.unknown)issues.push("Waste entries without saved costs: "+f.waste.unknown+". Check Inventory reports → Wastage.");
        if(f.prepared.unknown)issues.push("Unpriced ingredients on cancelled tickets: "+f.prepared.unknown+".");
        if(f.prepared.missing)issues.push("Cancelled tickets without kitchen deductions: "+f.prepared.missing+".");
    }
    return issues;
}
export function estimate(c:Costs,f?:Food){
    return blockers(c,f).length?null:knownBalance(c,f);
}
export function knownBalance(c:Costs,f?:Food){
    if(!f)return null;
    const amounts=[f.paid.net,f.paid.known,f.waste.known,f.prepared.known,c.total,c.payroll.cost];
    const value=amounts.slice(1).reduce((sum,n)=>sum-n,amounts[0]);
    return amounts.every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isSafeInteger(value)?value:null;
}
export function csvCell(v:string){
    return '"'+(/^[\s\uFEFF]*[=+@-]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
}
