type RecordOfOrder={_id:string;kitchenHistory:{status:string;at:Date;ticketId?:string}[]};
export function preparedIds(orders:RecordOfOrder[],span:{start:Date;end:Date}){
    const ids=new Set<string>();
    for(const order of orders)for(const h of order.kitchenHistory){
        if(h.status==="PREPARING"&&h.at>=span.start&&h.at<span.end)ids.add(h.ticketId||order._id);
    }
    return ids;
}
export function preparedCost(ids:Set<string>,used:{orderId:string;lines:{costPaise?:number|null}[]}[],afterWaste:number|null,paidCount:number,wasteKnown:number,wasteMissing:number){
    const missing=new Set(ids);
    let known=0,unknown=0;
    for(const m of used){
        if(!ids.has(m.orderId))continue;
        if(!missing.delete(m.orderId)||!m.lines.length)throw Error("Ambiguous deduction");
        for(const line of m.lines){
            if(line.costPaise==null){unknown++;continue;}
            if(!Number.isSafeInteger(line.costPaise)||line.costPaise<0||!Number.isSafeInteger(known+=line.costPaise))throw Error("Invalid cost");
        }
    }
    const base=paidCount?afterWaste:ids.size&&!wasteMissing?-wasteKnown:null;
    const adjusted=unknown||missing.size||base===null?null:base-known;
    if(adjusted!==null&&!Number.isSafeInteger(adjusted))throw Error();
    return {known,unknown,tickets:ids.size,missing:missing.size,adjusted};
}
