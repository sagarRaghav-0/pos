// All quantities use thousandths of the ingredient's fixed base unit.
export function quantity(value:unknown,unit:string){
    if(typeof value!=="string"||!["g","ml","pcs"].includes(unit))return null;
    const match=/^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(value);
    if(!match)return null;
    const scaled=Number(match[1])*1000+Number((match[2]??"").padEnd(3,"0"));
    return unit==="pcs"&&scaled%1000!==0?null:scaled;
}
export function stockInput(raw:unknown,unit:string,opening:boolean){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
    const data=raw as Record<string,unknown>;
    const keys=opening?["minimum","opening"]:["minimum","version"];
    if(Object.keys(data).some(k=>!keys.includes(k)))return null;
    const minimum=quantity(data.minimum,unit);
    if(minimum===null)return null;
    if(opening){
        const balance=quantity(data.opening,unit);
        return balance===null?null:{first:true as const,balance,minimum};
    }
    const version=data.version;
    return typeof version==="number"&&Number.isSafeInteger(version)&&version>=0?
        {first:false as const,minimum,version}:null;
}
export function level(row?:{balance:number;minimum:number}){
    if(!row)return "Not set";
    return row.balance===0?"Out of stock":row.balance<=row.minimum?"Low":"In stock";
}
export function stockKey(businessId:string,outletId:string,ingredientId:string){
    return [businessId,outletId,ingredientId].join(":");
}
