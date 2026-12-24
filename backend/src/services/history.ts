export const managers = (role:string) => role==="OWNER" || role==="MANAGER";
export function cancellation(role:string,id:unknown,body:unknown) {
    if(!managers(role) || typeof id!=="string" || !/^[0-9a-f-]{36}$/.test(id) ||
        !body || typeof body!=="object" || Object.keys(body).length!==1 || !("reason" in body))return null;
    const reason=body.reason;
    if(typeof reason!=="string" || reason.trim().length<3 || reason.length>200)return null;
    return {_id:id,status:"PLACED",paymentStatus:"UNPAID",reason:reason.trim()};
}
function day(v:string){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error();
    const d=new Date(v+"T00:00:00Z");
    if(d.toISOString().slice(0,10)!==v)throw Error();
    return d.getTime()-330*60000;
}
export function filters(q:Record<string,unknown>){
    function value(k:string){
        const v=q[k]??"";
        if(typeof v!=="string")throw Error();
        return v.trim();
    }
    const status=value("status"), payment=value("payment"), page=Number(value("page"));
    const ref=value("ref").replace(/^#/,"").toLowerCase(),table=value("table");
    const from=value("from"),to=value("to");
    if((payment==="UNPAID"&&status==="CANCELLED") || !["","PLACED","PREPARING","READY","HANDED_OFF","CANCELLED"].includes(status) ||
        !["","UNPAID","PAID","Cash","UPI","Card","Split"].includes(payment) ||
        (ref && !/^[a-f0-9-]{1,36}$/.test(ref)) || table.length>24 ||
        !Number.isSafeInteger(page)||page<0||page>100000 || (from&&to&&from>to))throw Error();
    const createdAt={...(from&&{$gte:new Date(day(from))}),...(to&&{$lt:new Date(day(to)+86400000)})};
    return {page,where:{
        ...(status&&{status}),...(ref&&{_id:new RegExp("^"+ref)}),
        ...(table&&{"snapshot.table":table}),...((from||to)&&{createdAt}),
        ...(payment==="UNPAID"?{paymentStatus:"UNPAID",status:status||{$ne:"CANCELLED"}}:
            payment?{paymentStatus:"PAID",...(payment!=="PAID"&&{"payment.method":payment})}:{})
    }};
}
