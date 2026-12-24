import {usage} from "./addonUsage";

type Part=ReturnType<typeof usage>[number];
type Line={
    productId:string;name:string;quantity:number;variant:{variantId:string;name:string};
    extras:{groupId:string;optionId:string;portions:number;name:string}[];
};
type RecipeRow={productId:string;variantId:string;lines:Part[]};
export class StockConflict extends Error {}
export function requirements(lines:Line[],recipes:RecipeRow[],mappings:Parameters<typeof usage>[3]){
    if(!Array.isArray(lines)||!lines.length)throw new StockConflict("Ticket has no items.");
    const all:Part[]=[];
    for(const line of lines){
        const r=recipes.find(x=>x.productId===line.productId&&x.variantId===line.variant.variantId);
        if(!r?.lines.length)throw new StockConflict("Missing recipe for "+line.name+" · "+line.variant.name+". Ask the owner to set it up.");
        for(const extra of line.extras){
            if(!mappings.some(m=>m.groupId===extra.groupId&&m.optionId===extra.optionId&&m.lines.length))
                throw new StockConflict("Missing add-on mapping for "+extra.name+". Ask the owner to set it up.");
        }
        all.push(...usage(r.lines,line.quantity,line.extras,mappings));
    }
    return usage(all,1,[],[]).sort((a,b)=>a.ingredientId.localeCompare(b.ingredientId));
}
type StockRow={ingredientId:string;balance:number;unit:string;valuePaise?:number|null;version:number};
export function plan(parts:Part[],stocks:StockRow[],items:{id:string;name:string;unit:string}[]){
    return parts.map(p=>{
        const item=items.find(i=>i.id===p.ingredientId);
        if(!item||item.unit!==p.unit)throw new StockConflict("Check inactive or changed ingredient "+p.name+".");
        const s=stocks.find(r=>r.ingredientId===p.ingredientId);
        if(!s||s.unit!==p.unit||!Number.isSafeInteger(s.balance))throw new StockConflict("Set outlet stock for "+item.name+" first.");
        const before=s.balance,after=before-p.amount;
        if(after<0)throw new StockConflict(item.name+" needs "+p.amount/1000+" "+p.unit+", only "+before/1000+" available.");
        const v=s.valuePaise;
        if(v!=null&&(!Number.isSafeInteger(v)||v<0))throw new StockConflict("Check stock value for "+item.name+".");
        // Round once per ingredient per order, with no floating point multiplication.
        const costPaise=v==null?null:Number((BigInt(v)*BigInt(p.amount)+BigInt(Math.floor(before/2)))/BigInt(before));
        return {...p,name:item.name,before,after,version:s.version,costPaise,
            remainingPaise:v==null||costPaise==null?null:v-costPaise};
    });
}
