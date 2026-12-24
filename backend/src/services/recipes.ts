import {quantity} from "./stock";

type IngredientInfo={id:string;name:string;unit:string;active:boolean};
type Balance={ingredientId:string;balance:number;unit:string;valuePaise?:number|null};
type Part={ingredientId:string;amount:number;unit:string;name:string};
export class InvalidRecipe extends Error {}
export function recipeKey(business:string,product:string,variant:string){
    return [business,product,variant].join(":");
}
export function parts(raw:unknown,items:IngredientInfo[]):Part[]{
    if(!Array.isArray(raw)||!raw.length||raw.length>60)throw new InvalidRecipe("Use 1 to 60 ingredients.");
    const seen=new Set<string>();
    return raw.map(line=>{
        const i=items.find(x=>x.active&&x.id===line?.id);
        if(!i)throw new InvalidRecipe("Select an active ingredient for every row.");
        if(seen.has(i.id))throw new InvalidRecipe("Use each ingredient only once.");
        seen.add(i.id);
        const amount=quantity(line.qty,i.unit);
        if(!amount)throw new InvalidRecipe("Enter positive amounts. Use whole pieces and up to three decimals for g or ml.");
        return {ingredientId:i.id,amount,unit:i.unit,name:i.name};
    });
}
export function estimate(lines:Part[],items:IngredientInfo[],balances:Balance[]){
    const rows=lines.map(p=>{
        const item=items.find(x=>x.id===p.ingredientId);
        const b=balances.find(x=>x.ingredientId===p.ingredientId&&x.unit===p.unit);
        const available=item?.active&&item.unit===p.unit;
        const value=b?.valuePaise;
        const cost=available&&b&&b.balance>0&&value!=null&&Number.isSafeInteger(value)&&value>=0
            ?value*(p.amount/b.balance):null;
        const status=!available?"Inactive ingredient":!b?"Stock not set":b.balance===0?"Out of stock":
            b.balance<p.amount?"Insufficient stock":cost===null?"Cost unknown":"";
        return {...p,name:item?.name??p.name,status,paise:cost};
    });
    const sum=rows.reduce((n,r)=>n+(r.paise??0),0);
    return {rows,total:rows.some(r=>r.paise===null)||!Number.isSafeInteger(Math.round(sum))?null:Math.round(sum)};
}
