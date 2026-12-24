import {level} from "./stock";

type Item={id:string;name:string;unit:string};
type StockRow={ingredientId:string;unit:string;balance:number;minimum:number;valuePaise?:number|null};
function safe(n:number){
    if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid inventory data");
    return n;
}
export function reorderPlan(items:Item[],stocks:StockRow[]){
    const lookup=new Map(stocks.map(row=>[row.ingredientId,row] as const));
    const rows=items.map(item=>{
        const row=lookup.get(item.id);
        if(!row)return {...item,status:"Not set",balance:null,minimum:null,suggested:null,estimate:null};
        const balance=safe(row.balance),minimum=safe(row.minimum),value=row.valuePaise;
        if(row.unit!==item.unit||(item.unit==="pcs"&&(balance%1000||minimum%1000)))throw Error("Invalid units");
        const status=level(row);
        // Quantities are thousandths. The target is twice the outlet minimum.
        const suggested=status==="In stock"?0:minimum===0?null:safe(2*minimum-balance);
        const estimate=suggested&&balance&&value!=null?safe(Number(
            (BigInt(safe(value))*BigInt(suggested)+BigInt(Math.floor(balance/2)))/BigInt(balance)
        )):null;
        return {...item,status,balance,minimum,suggested,estimate};
    });
    const order=["Out of stock","Low","Not set","In stock"];
    rows.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||a.name.localeCompare(b.name));
    const count=(s:string)=>rows.filter(r=>r.status===s).length;
    const alerts=rows.filter(r=>r.status==="Low"||r.status==="Out of stock");
    return {rows,out:count("Out of stock"),low:count("Low"),unset:count("Not set"),
        unpriced:alerts.filter(r=>r.estimate===null).length,
        subtotal:alerts.reduce((n,r)=>safe(n+(r.estimate??0)),0)};
}
