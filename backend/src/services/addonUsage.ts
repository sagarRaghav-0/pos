type Part={ingredientId:string;unit:string;amount:number;name:string};
type Selection={groupId:string;optionId:string;portions:number};
type Mapping={groupId:string;optionId:string;lines:readonly Part[]};
export function mappingKey(businessId:string,groupId:string,optionId:string){
    return [businessId,groupId,optionId].join(":");
}
export function usage(base:readonly Part[],quantity:number,extras:readonly Selection[],mappings:readonly Mapping[]){
    const result=new Map<string,Part>();
    const seen=new Set<string>();
    function positive(n:number){
        if(!Number.isSafeInteger(n)||n<=0)throw Error("Invalid amount or multiplier.");
        return n;
    }
    function add(lines:readonly Part[],factor:number){
        for(const p of lines){
            const prev=result.get(p.ingredientId);
            if(prev&&prev.unit!==p.unit)throw Error("Ingredient units do not match.");
            const amount=positive((prev?.amount??0)+positive(p.amount)*positive(factor));
            result.set(p.ingredientId,{...p,amount});
        }
    }
    add(base,positive(quantity));
    for(const e of extras){
        const match=mappings.find(m=>m.groupId===e.groupId&&m.optionId===e.optionId);
        if(!match?.lines.length)throw Error("Add-on mapping missing.");
        const key=e.groupId+":"+e.optionId;
        if(seen.has(key))throw Error("Duplicate selection.");
        seen.add(key);
        add(match.lines,quantity*positive(e.portions));
    }
    return Array.from(result.values());
}
