import { test } from "node:test";
import { strict as assert } from "node:assert";
import { quote, BillError } from "../src/services/quote";
const rules = {version:1,taxMode:"Added" as const,taxBps:500,maxDiscountBps:1000};
const group={addonGroupId:"g",name:"Extras",minSelections:1,maxSelections:1,options:[
    {optionId:"c",name:"Cheese",pricePaise:4500,maxQuantity:2},{optionId:"f",name:"Corn",pricePaise:0,maxQuantity:1}]};
const menu={products:[{productId:"p",name:"Pizza",variants:[{variantId:"v",name:"S",pricePaise:9900}],addonGroups:[group]}]};
const line={productId:"p",variantId:"v",quantity:2,choices:{g:{c:2}}};
const draft={mode:"Home delivery",name:"Test",phone:"0000000000",address:"Test address",fee:5000,lines:[line],discountMode:"Percent",discount:1000,version:1};
import {revise,editFilter,editVersion} from "../src/services/orderEdit";
const old=quote(draft,menu,rules);
const changed=[{...line,quantity:1}];
test("Recompute tax and percentage discount while keeping delivery and original bill",()=>{
    const next=revise(old,changed,menu,rules);
    assert.equal(next.payable,22861);
    assert.equal(next.address,old.address);
    assert.equal(old.payable,40721);
});
test("Change size and toppings",()=>{
    const p=menu.products[0];
    const bigger={...p,variants:[...p.variants,{variantId:"m",name:"M",pricePaise:15000}]};
    const next=revise(old,[{...line,variantId:"m",choices:{g:{f:1}}}],{products:[bigger]},rules);
    assert.equal(next.subtotal,30000);
    assert.equal(next.lines[0].extras[0].name,"Corn");
});
test("Reject substitutions, line additions, empty orders and unchanged selections",()=>{
    for(const lines of [[],[line,line],[line],[{...line,productId:"other"}]])
        assert.throws(()=>revise(old,lines,menu,rules),BillError);
});
test("Reject changed billing policy and invalid portions",()=>{
    assert.throws(()=>revise(old,changed,menu,{...rules,version:2}),BillError);
    assert.throws(()=>revise(old,[{...line,choices:{g:{c:3}}}],menu,rules),BillError);
});
test("Scope writes to the exact unpaid, unprepared order revision",()=>{
    assert.deepEqual(editFilter("b","o","id",2),{businessId:"b",outletId:"o",_id:"id",editNo:2,status:"PLACED",paymentStatus:"UNPAID"});
    assert.deepEqual(editVersion(0),{$or:[{editNo:0},{editNo:{$exists:false}}]});
    for(const n of [-1,1.5,{},undefined])assert.throws(()=>editVersion(n),BillError);
});
