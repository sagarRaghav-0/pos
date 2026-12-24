import {test} from "node:test";
import {strict as assert} from "node:assert";
import {available,owned,prepareHold,uuid,leaseMs} from "../src/services/holds";
import {quote,BillError} from "../src/services/quote";
import {randomUUID} from "node:crypto";
const a={businessId:"cafe",outletId:"hisar",userId:"staff"};
const id=randomUUID(),token=randomUUID(),now=new Date();
const rules={version:3,taxMode:"Added" as const,taxBps:500,maxDiscountBps:1000};
const menu={products:[{productId:"p",name:"Pizza",variants:[{variantId:"s",name:"Small",pricePaise:9900}],
    addonGroups:[{addonGroupId:"g",name:"Toppings",minSelections:0,maxSelections:1,options:[
        {optionId:"x",name:"Cheese",pricePaise:4500,maxQuantity:2}]}]}]};
const line={productId:"p",quantity:2,variantId:"s",choices:{g:{x:1}}};
const draft={mode:"Dine-in",table:"15",lines:[line],discountMode:"Percent",discount:1000,version:3,fee:0};
function hold(d:unknown=draft,label=""){return prepareHold({label,draft:d},menu,rules);}
test("Preserves configured pizza and percentage discount with paise rounding",()=>{
 const h=hold(draft,"  test  ");
 assert.equal(h.label,"test");assert.equal(h.estimate,27216);assert.deepEqual(h.draft.lines,[line]);
 assert.equal(quote({...h.draft,version:3},menu,rules).payable,h.estimate);
});
test("Incomplete dine-in can be held but cannot be placed",()=>{
 const h=hold({...draft,table:""});
 assert.throws(()=>quote({...h.draft,version:3},menu,rules),BillError);
});
test("Home delivery fee once, fixed discount and optional unfinished address",()=>{
 const h=hold({...draft,mode:"Home delivery",phone:"",name:"A",address:"",fee:2000,discountMode:"Fixed"});
 assert.equal(h.estimate,31190);assert.equal(h.draft.table,"");assert.equal(h.draft.name,"A");
});
test("No hidden delivery details in dine-in",()=>{
 const h=hold({...draft,name:"X",phone:"9999999999",address:"Street"});
 assert.equal(h.draft.address+h.draft.phone+h.draft.name,"");
});
test("Reject invalid quantities, empty cart, price injection and excessive portions",()=>{
 for(const lines of [[],[{...line,quantity:-1}],[{...line,unit:1}],[{...line,choices:{g:{x:3}}}]])
    assert.throws(()=>hold({...draft,lines}),BillError);
});
test("Reject invalid reference, fee, stale policy or excessive discount",()=>{
 assert.throws(()=>hold(draft,"X".repeat(65)),BillError);
 for(const change of [{fee:1},{version:2},{discount:1001}])assert.throws(()=>hold({...draft,...change}),BillError);
});
test("Restored draft uses current menu prices",()=>{
 const h=hold(),fresh=structuredClone(menu);fresh.products[0].variants[0].pricePaise+=100;
 assert.equal(quote({...h.draft,version:3},fresh,rules).payable,27405);
});
test("Scope and version required even for available carts",()=>{
 assert.deepEqual(available(a,id,4,now),{_id:id,businessId:"cafe",outletId:"hisar",revision:4,active:true,until:{$lte:now}});
 assert.throws(()=>available(a,id,-1),BillError);
});
test("Only the reserving user with matching token can consume a held cart",()=>{
 assert.deepEqual(owned(a,{id,token},now),{_id:id,businessId:"cafe",outletId:"hisar",holder:"staff",token,active:true,until:{$gt:now}});
 assert.notDeepEqual(owned(a,{id,token},now),owned({...a,outletId:"delhi"},{id,token},now));
});
test("Recover abandoned reservation at exactly 90 seconds",()=>{
 const until=new Date(now.getTime()+leaseMs);
 const before=new Date(now.getTime()+89999);
 assert.equal(until<=available(a,id,1,before).until.$lte,false);
 assert.equal(until>owned(a,{id,token},until).until.$gt,false);
 assert.equal(until<=available(a,id,1,until).until.$lte,true);
});
test("Reject invalid IDs and tokens",()=>{
 for(const bad of ["",true,null,{},42])assert.throws(()=>uuid(bad),BillError);
});
