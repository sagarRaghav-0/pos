export function settlement(raw: unknown, due: number) {
    if(raw&&typeof raw==="object"&&"method" in raw&&raw.method==="Split"){
        const body=raw as Record<string,unknown>;
        if(Object.keys(body).length!==3||body.expected!==due)return null;
        try{
            const parts=allocations({method:"Split",amount:due,parts:body.parts});
            return {method:"Split",amount:due,received:due,change:0,parts};
        }catch{return null;}
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
        Object.keys(raw).some(k => !["method","received","expected"].includes(k))) return null;
    const {method,received,expected} = raw as Record<string,unknown>;
    if (!Number.isSafeInteger(due) || due < 0 || expected !== due ||
        typeof received !== "number" || !Number.isSafeInteger(received) || received < due) return null;
    if (method !== "Cash" && method !== "UPI" && method !== "Card") return null;
    if (method !== "Cash" && (received !== due || due === 0)) return null;
    if (!due && received) return null;
    return {method,received,amount:due,change:received-due};
}

type Method="Cash"|"UPI"|"Card";
type Part={method:Method;amount:number};
const tender=(m:unknown):m is Method=>m==="Cash"||m==="UPI"||m==="Card";
export function allocations(p:{method:string;amount:number;parts?:unknown}):Part[]{
    if(!Number.isSafeInteger(p.amount)||p.amount<0)throw Error("Invalid amount");
    if(tender(p.method)&&p.parts===undefined)return [{method:p.method,amount:p.amount}];
    if(p.method!=="Split"||!Array.isArray(p.parts)||p.parts.length<2||p.parts.length>3)throw Error("Invalid payment");
    const parts:Part[]=[];
    let left=p.amount;
    for(const part of p.parts){
        if(!part||typeof part!=="object"||Object.keys(part).length!==2||!tender(part.method)||
            parts.some(x=>x.method===part.method)||!Number.isSafeInteger(part.amount)||part.amount<=0||part.amount>left)
            throw Error("Invalid split");
        left-=part.amount;
        parts.push({method:part.method,amount:part.amount});
    }
    if(left!==0)throw Error("Split does not balance");
    return parts;
}
