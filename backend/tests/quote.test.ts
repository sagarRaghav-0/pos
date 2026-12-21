import { test } from "node:test";
import { strict as assert } from "node:assert";
import { quote, BillError } from "../src/services/quote";
const rules = {version:1,taxMode:"Added" as const,taxBps:500,maxDiscountBps:1000};
const group={addonGroupId:"g",name:"Extras",minSelections:1,maxSelections:1,options:[
    {optionId:"c",name:"Cheese",pricePaise:4500,maxQuantity:2},{optionId:"f",name:"Corn",pricePaise:0,maxQuantity:1}]};
const menu={products:[{productId:"p",name:"Pizza",variants:[{variantId:"v",name:"S",pricePaise:9900}],addonGroups:[group]}]};
const line={productId:"p",variantId:"v",quantity:2,choices:{g:{c:2}}};
const draft={mode:"Home delivery",name:"Test",phone:"0000000000",address:"Test address",fee:5000,lines:[line],discountMode:"Percent",discount:1000,version:1};
test("Reprice portions per pizza, discount, tax and one delivery fee",()=>{
    const q=quote(draft,menu,rules);
    assert.deepEqual([q.subtotal,q.discount,q.tax,q.payable],[37800,3780,1701,40721]);
});
test("Free option counts and included tax stays inside the total",()=>{
    const q=quote({...draft,lines:[{...line,choices:{g:{f:1}}}]},menu,{...rules,taxMode:"Included"});
    assert.equal(q.payable,22820);assert.equal(q.tax,849);
});
test("Reject invalid quantities, missing, unavailable and excessive options",()=>{
    for(const changes of [{quantity:0},{quantity:1.2},{productId:"missing"},{variantId:"missing"},{choices:{}},{choices:{g:{c:3}}},{choices:{g:{f:2}}},{choices:{g:{c:1,f:1}}},{choices:{g:{x:1}}},{unitPaise:1}])
        assert.throws(()=>quote({...draft,lines:[{...line,...changes}]},menu,rules),BillError);
});
test("Check policy version, discounts, delivery and unexpected fields",()=>{
    for(const patch of [{version:0},{discount:1001},{discountMode:"Fixed",discount:3781},{mode:"Takeaway"},{phone:""},{address:""},{fee:-1},{businessId:"x"},{payable:0},{lines:[]}])
        assert.throws(()=>quote({...draft,...patch},menu,rules),BillError);
});
test("Fixed discount and table rules",()=>{
    const dine={...draft,mode:"Dine-in",fee:0,table:"A4",discountMode:"Fixed",discount:100};
    assert.equal(quote(dine,menu,{...rules,taxMode:"Off",taxBps:0}).payable,37700);
    assert.throws(()=>quote({...dine,table:""},menu,rules),BillError);
});
