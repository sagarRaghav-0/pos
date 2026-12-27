type Usage={ingredientId:string;name:string;unit:string;amount:number;costPaise?:number|null};
export type Movement={orderId:string;lines:Usage[]};
export type Waste={kind:string;name:string;unit:string;delta:number;changePaise?:number|null};
export type Sale={rounds?:{id:string}[];_id:string;payment:{amount:number};snapshot:{subtotal:number;discount:number;deliveryPaise:number;
    tax:number;payable:number;rules:{taxMode:string};lines:{name:string;productId:string;quantity:number;linePaise:number}[]}};
function valid(n:number){
    if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid figure");
    return n;
}
function bucket(){return {known:0,unknown:0};}
function add(b:ReturnType<typeof bucket>,cost:number|null|undefined){
    if(cost==null)b.unknown++;
    else b.known=valid(b.known+valid(cost));
}
function group(){return {orders:0,units:0,net:0,known:0,missing:0};}
function margin(g:ReturnType<typeof group>){
    const gross=g.orders&&!g.missing?g.net-g.known:null;
    return {...g,gross,percent:gross===null||!g.net?null:gross/g.net*100};
}
export function totals(sales:Sale[],matched:Movement[],used:Movement[],adjustments:Waste[]){
    const map=new Map<string,Movement>();
    for(const m of matched){
        if(map.has(m.orderId))throw Error("Duplicate movement");
        map.set(m.orderId,m);
    }
    const paid=group(),kitchen=bucket(),waste=bucket();
    const products=new Map<string,ReturnType<typeof group>&{name:string}>();
    for(const o of sales){
        const b=o.snapshot,mode=b.rules.taxMode;
        const net=valid(valid(b.subtotal)-valid(b.discount)-(mode==="Included"?valid(b.tax):0));
        if(!["Off","Added","Included"].includes(mode)||!b.lines.length||
            b.lines.reduce((n,l)=>valid(n+valid(l.linePaise)),0)!==b.subtotal||
            net+valid(b.tax)+valid(b.deliveryPaise)!==b.payable||o.payment.amount!==b.payable)throw Error("Invalid receipt");
        const first=b.lines[0]!;
        const mixed=b.lines.some(l=>l.productId!==first.productId);
        const key=mixed?"mixed":"item:"+first.productId;
        const product=products.get(key)??{...group(),name:mixed?"Mixed orders (combined)":first.name};
        products.set(key,product);
        const cost=bucket();
        for(const t of o.rounds?.length?o.rounds:[{id:o._id}]){
            const movement=map.get(t.id);
            if(!movement?.lines.length)cost.unknown++;
            for(const l of movement?.lines??[])add(cost,l.costPaise);
        }
        for(const g of [paid,product]){
            g.orders++;g.net=valid(g.net+net);g.known=valid(g.known+cost.known);
            for(const l of b.lines)g.units=valid(g.units+valid(l.quantity));
            if(cost.unknown)g.missing++;
        }
    }
    const ingredients=new Map<string,ReturnType<typeof bucket>&{name:string;unit:string;amount:number}>();
    for(const m of used){
        if(!m.lines.length)throw Error("Empty deduction");
        for(const l of m.lines){
            const row=ingredients.get(l.ingredientId)??{...bucket(),name:l.name,unit:l.unit,amount:0};
            if(row.unit!==l.unit)throw Error("Unit mismatch");
            row.amount=valid(row.amount+valid(l.amount));
            add(row,l.costPaise);add(kitchen,l.costPaise);
            ingredients.set(l.ingredientId,row);
        }
    }
    let discarded=0;
    for(const entry of adjustments){
        if(entry.kind==="Physical count")continue;
        if(!["Expired","Spoiled","Damaged","Other waste"].includes(entry.kind)||entry.delta>=0)throw Error("Unexpected adjustment");
        discarded++;add(waste,entry.changePaise==null?null:-entry.changePaise);
    }
    const result=margin(paid);
    return {paid:result,kitchen,waste,discarded,tickets:used.length,
        afterWaste:result.gross===null||waste.unknown?null:result.gross-waste.known,
        products:Array.from(products.values(),p=>({...margin(p),name:p.name})).sort((a,b)=>b.net-a.net),
        ingredients:Array.from(ingredients.values()).sort((a,b)=>a.name.localeCompare(b.name))};
}

export function costDetails(sales:Pick<Sale,"_id"|"rounds">[],matched:Movement[],cancelled:Set<string>,used:Movement[]){
    const details:string[]=[];
    const ref=(id:string)=>"#"+String(id).slice(0,8).toUpperCase();
    function inspect(label:string,m?:Movement){
        if(details.length>=30)return;
        if(!m?.lines.length){details.push(label+" · No saved kitchen deduction");return}
        const names=[...new Set(m.lines.filter(l=>l.costPaise==null).map(l=>l.name||"Unnamed ingredient"))];
        if(names.length)details.push(label+" · Missing saved cost for "+names.join(", "));
    }
    const tickets=new Map(matched.map(m=>[m.orderId,m] as const));
    for(const o of sales){
        for(const t of o.rounds?.length?o.rounds:[{id:o._id}]){
            inspect("Order "+ref(o._id)+(t.id===o._id?"":" · Ticket "+ref(t.id)),tickets.get(t.id));
        }
    }
    const movements=new Map(used.map(m=>[m.orderId,m] as const));
    for(const id of cancelled)inspect("Cancelled ticket "+ref(id),movements.get(id));
    return details;
}
