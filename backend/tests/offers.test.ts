import {test} from "node:test";
import {strict as a} from "node:assert";
import {active,applyOffer,eligible,parseOffer,singleDiscount,type Offer} from "../src/services/offers";
import {quote} from "../src/services/quote";
import {revise} from "../src/services/orderEdit";
import {addItems} from "../src/services/rounds";
import {totals} from "../src/services/foodCost";

const id="a".repeat(24),coffee="b".repeat(24),pizza="c".repeat(24);
const menu={products:[id,coffee].map((productId,i)=>({productId,name:i?"Coffee":"Pizza",categoryId:i?coffee:pizza,
    variants:[{variantId:"s",name:"Small",pricePaise:i?8000:10000},{variantId:"l",name:"Large",pricePaise:15000}],
    addonGroups:[{addonGroupId:"g",name:"Extras",minSelections:0,maxSelections:1,options:[{name:"Cheese",optionId:"x",pricePaise:2000}]}]}))};
const rules={version:1,taxMode:"Added" as const,taxBps:500,maxDiscountBps:10000};
const plain={productId:id,variantId:"s",quantity:1,choices:{}};
const extra={...plain,choices:{g:{x:1}}},drink={...plain,productId:coffee};
const draft={mode:"Home delivery",name:"Test",phone:"9876543210",address:"Hisar",fee:1000,lines:[extra,drink],version:1,discountMode:"Fixed",discount:0};
const base=quote(draft,menu,rules);
const offer=(p:Partial<Offer>={})=>parseOffer({code:" save20 ",kind:"Percent",value:2000,target:"All",minimum:0,cap:0,limit:0,first:false,perCustomer:0,start:"",end:"",days:[0,1,2,3,4,5,6],from:"",until:"",...p});
const price=(p:Partial<Offer>={})=>applyOffer(base,offer(p),menu);
test("coupon normalizes code, recalculates GST and leaves delivery separate",()=>{
    const b=price();a.deepEqual([b.promotion.code,b.discount,b.tax,b.payable],["SAVE20",4000,800,17800]);
});
test("percentage cap and category filter",()=>{a.equal(price({target:"Category",item:pizza}).discount,2400);a.equal(price({cap:900}).discount,900)});
test("fixed coupon limited to target product",()=>a.equal(price({kind:"Fixed",target:"Product",item:coffee,value:9000}).discount,8000));
test("included tax calculated only once",()=>a.equal(applyOffer(quote(draft,menu,{...rules,taxMode:"Included"}),offer(),menu).payable,17000));
test("BOGO cheapest base per pair, no free extras",()=>{
    const bill=quote({...draft,lines:[extra,extra,{...plain,variantId:"l"},extra,extra]},menu,rules);
    a.equal(applyOffer(bill,offer({kind:"BOGO"}),menu).discount,20000);
    a.throws(()=>price({kind:"BOGO",target:"Product",item:id}));
});
test("combo uses one cheapest pair, add-ons charged",()=>{
    const combo={kind:"Combo" as const,target:"Product" as const,item:id,second:coffee,value:14900};
    a.equal(price(combo).discount,3100);
    a.equal(applyOffer(quote({...draft,lines:[extra,drink,drink,plain]},menu,rules),offer(combo),menu).discount,3100);
    a.throws(()=>price({...combo,value:20000}));a.throws(()=>price({...combo,second:id}));
});
test("discount ceiling, positive balance, and minimum enforced",()=>{
    a.throws(()=>applyOffer(quote(draft,menu,{...rules,maxDiscountBps:500}),offer(),menu));
    a.throws(()=>price({minimum:20001}));a.throws(()=>price({value:10000}));
});
test("IST date, weekday, happy hour start inclusive and end exclusive",()=>{
    const p=offer({start:"2026-12-28",end:"2026-12-28",days:[1],from:"15:00",until:"17:00"});
    a.equal(active(p,new Date("2026-12-28T09:30Z")),true);
    for(const t of ["2026-12-28T09:29Z","2026-12-28T11:30Z","2026-12-29T09:30Z","2027-01-04T09:30Z"])a.equal(active(p,new Date(t)),false);
    a.equal(active({...p,enabled:false},new Date("2026-12-28T09:30Z")),false);
});
test("reject malformed limits, invalid date, overnight time and unknown type",()=>{
    for(const p of [{limit:-1},{value:10001},{minimum:1.5},{code:"$"},{days:[]},{start:"2026-02-29"},{from:"22:00",until:"03:00"},{kind:"fake"}])a.throws(()=>offer(p as Partial<Offer>));
});
test("customer and overall limits enforced",()=>{
    const p=offer({limit:4,perCustomer:2});eligible(p,id,3,1,false);
    a.throws(()=>eligible(p,undefined,0,0,false));a.throws(()=>eligible(p,id,4,0,false));a.throws(()=>eligible(p,id,3,2,false));
});
test("first order requires a linked profile with no other non-cancelled order",()=>{
    const p=offer({first:true});eligible(p,id,0,0,false);
    a.throws(()=>eligible(p,undefined,0,0,false));a.throws(()=>eligible(p,id,0,0,true));
});
test("manual and loyalty discounts cannot stack",()=>{
    singleDiscount(0,"none");for(const r of ["points","birthday"])a.throws(()=>singleDiscount(0,r));a.throws(()=>singleDiscount(10));
});
test("order changes recalculate the saved promotion",()=>{
    const b=price();a.equal(revise(b,[{...plain,quantity:2},drink],menu,rules).discount,5600);
    a.throws(()=>revise(price({minimum:19000}),[plain,drink],menu,rules));
    const next=addItems({_id:"test",snapshot:b,createdAt:new Date(),status:"READY"},[drink],menu,rules);
    a.equal(next.snapshot.discount,5600);a.equal(next.summary.payable,24520);
});
test("campaign net excludes GST and delivery and missing costs withhold profit",()=>{
    const snapshot=price(),sales=[{_id:"1",snapshot,payment:{amount:snapshot.payable}}];
    const paid=totals(sales,[{orderId:"1",lines:[{name:"Cheese",ingredientId:"i",unit:"g",amount:100,costPaise:4000}]}],[],[]).paid;
    a.equal(paid.net,16000);a.equal(paid.gross,12000);a.equal(totals(sales,[],[],[]).paid.gross,null);
});
