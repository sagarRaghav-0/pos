type Item={ingredientId:string;name:string;unit:string};
type Step=Item&{before:number;after:number};
export type Source={
    items:{id:string;name:string;unit:string;active:boolean}[];
    stocks:{ingredientId:string;unit:string;opening:number;balance:number;minimum:number;valuePaise?:number|null;createdAt:Date}[];
    purchases:{invoice:string;supplier:string;createdAt:Date;total:number;lines:(Step&{added:number;cost:number})[]}[];
    kitchen:{orderId:string;at:Date;lines:(Step&{amount:number;costPaise?:number|null})[]}[];
    transfers?:(Step&{at:Date;event:string;delta:number;changePaise:number;reference:string})[];
    changes:(Step&{at:Date;kind:string;reason:string;delta:number;changePaise?:number|null})[];
};
type Cell=string|number|null;
function check(ok:unknown){if(!ok)throw Error("Invalid inventory history");}
function integer(n:number){check(Number.isSafeInteger(n));return n;}
function positive(n:number){check(n>=0);return integer(n);}
function qty(n:number){return integer(n)/1000;}
function money(n:number|null|undefined){return n==null?null:integer(n)/100;}
function date(d:Date){return new Date(d.getTime()+19800000).toISOString().slice(0,23).replace("T"," ");}
function table(title:string,headers:string[],label:string){
    return {title,headers,label,rows:[] as Cell[][],known:0,unknown:0,detail:""};
}
type Table=ReturnType<typeof table>;
function add(t:Table,cost:number|null|undefined){
    if(cost==null)t.unknown++;
    else t.known=integer(t.known+integer(cost));
}
export function inventory(source:Source,span:{start:Date;end:Date},cancelled=new Set<string>()){
    const {items,stocks,purchases,kitchen,changes}=source;
    const stock=table("Current stock",["Ingredient","Unit","On hand","Minimum","Status","Value INR","Catalogue"],"Known stock value");
    const bought=table("Purchases",["Received IST","Invoice","Supplier","Ingredient","Unit","Received","Line total INR"],"Invoice total");
    const used=table("Consumption",["Ingredient","Unit","Used","Unpriced quantity","Known cost INR"],"Known kitchen cost");
    const waste=table("Wastage",["Time IST","Ingredient","Unit","Discarded","Type","Reason","Cost INR"],"Known waste cost");
    const counts=table("Physical counts",["Time IST","Ingredient","Unit","Before","Change","After","Reason","Change INR"],"Known value change");
    const log=table("Movements",["Time IST","Ingredient","Unit","Event","Before","Change","After","Reference","Recorded amount INR"],"");
    const balances=new Map(stocks.map(s=>[s.ingredientId,s]));
    check(balances.size===stocks.length);
    let unset=0;
    function move(at:Date,x:Step,event:string,delta:number,ref:string,cost?:number|null){
        check(at>=span.start&&at<span.end&&positive(x.before)+integer(delta)===positive(x.after));
        check(log.rows.length<25000);
        log.rows.push([date(at),x.name,x.unit,event,qty(x.before),qty(delta),qty(x.after),ref,money(cost)]);
    }
    for(const i of items){
        const s=balances.get(i.id);
        if(!s&&!i.active)continue;
        if(s){
            balances.delete(i.id);
            check(s.unit===i.unit);
            positive(s.balance);positive(s.minimum);positive(s.opening);
            if(s.valuePaise!=null)positive(s.valuePaise);
            add(stock,s.valuePaise);
            if(s.createdAt>=span.start&&s.createdAt<span.end)
                move(s.createdAt,{...i,ingredientId:i.id,before:0,after:s.opening},"Opening",s.opening,"");
        }else unset++;
        const status=!s?"Not set":!s.balance?"Out of stock":s.balance<=s.minimum?"Low":"In stock";
        stock.rows.push([i.name,i.unit,s?qty(s.balance):null,s?qty(s.minimum):null,status,money(s?.valuePaise),i.active?"Active":"Archived"]);
    }
    check(!balances.size);
    stock.detail=unset+" not set · Includes archived balances";
    for(const p of purchases){
        let total=0;
        for(const x of p.lines){
            total=integer(total+positive(x.cost));
            move(p.createdAt,x,"Purchase",positive(x.added),p.invoice+" · "+p.supplier,x.cost);
            bought.rows.push([date(p.createdAt),p.invoice,p.supplier,x.name,x.unit,qty(x.added),money(x.cost)]);
        }
        check(p.lines.length&&total===p.total);add(bought,total);
    }
    bought.detail="Invoices · "+purchases.length+" · Excludes valuation of prior stock";
    const groups=new Map<string,{name:string;unit:string;amount:number;missing:number;cost:number}>();
    for(const k of kitchen){
        check(k.lines.length);
        for(const x of k.lines){
            const g=groups.get(x.ingredientId)??{name:x.name,unit:x.unit,amount:0,missing:0,cost:0};
            check(g.unit===x.unit&&x.amount>0);
            g.amount=integer(g.amount+positive(x.amount));
            if(x.costPaise==null)g.missing+=x.amount;
            else g.cost=integer(g.cost+positive(x.costPaise));
            add(used,x.costPaise);
            groups.set(x.ingredientId,g);
            move(k.at,x,cancelled.has(k.orderId)?"Kitchen · cancelled":"Kitchen",-x.amount,"#"+k.orderId.slice(0,8).toUpperCase(),x.costPaise==null?null:-x.costPaise);
        }
    }
    for(const g of groups.values())used.rows.push([g.name,g.unit,qty(g.amount),qty(g.missing),g.missing===g.amount?null:money(g.cost)]);
    used.detail="Prepared tickets · "+kitchen.length+" · Includes unpaid orders";
    const cancelledCount=kitchen.filter(k=>cancelled.has(k.orderId)).length;
    if(cancelled.size)used.detail+=" · Cancelled tickets with deductions "+cancelledCount+" of "+cancelled.size;
    for(const x of changes){
        check(x.delta!==0&&(x.changePaise==null||x.changePaise===0||Math.sign(x.delta)===Math.sign(x.changePaise)));
        move(x.at,x,x.kind,x.delta,x.reason,x.changePaise);
        if(x.kind==="Physical count"){
            add(counts,x.changePaise);
            counts.rows.push([date(x.at),x.name,x.unit,qty(x.before),qty(x.delta),qty(x.after),x.reason,money(x.changePaise)]);
        }else{
            check(x.delta<0&&["Expired","Damaged","Spoiled","Other waste"].includes(x.kind));
            const cost=x.changePaise==null?null:-x.changePaise;
            add(waste,cost);
            waste.rows.push([date(x.at),x.name,x.unit,qty(-x.delta),x.kind,x.reason,money(cost)]);
        }
    }
    for(const x of source.transfers??[]){
        check(["Transfer out","Transfer in","Transfer return"].includes(x.event)&&x.delta!==0&&(x.delta<0)===(x.event==="Transfer out"));
        move(x.at,x,x.event,x.delta,x.reference,x.changePaise);
    }
    log.detail="Signed amounts · Opening values and unpriced events are blank. Purchases show invoice lines only.";
    for(const t of [stock,used])t.rows.sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    for(const t of [bought,waste,counts,log])t.rows.sort((a,b)=>String(b[0]).localeCompare(String(a[0])));
    return [stock,bought,used,waste,counts,log];
}
