import {test} from "node:test";
import {strict as a} from "node:assert";
import {usage,mappingKey} from "../src/services/addonUsage";
import {estimate,parts} from "../src/services/recipes";
const items=["base","cheese","paneer"].map(id=>({id,name:id,unit:id==="base"?"pcs":"g",active:true}));
const base=parts([{id:"base",qty:"1"},{id:"cheese",qty:"80"}],items);
const extras=["cheese","paneer"].map(optionId=>({groupId:"toppings",optionId,portions:1}));
const mappings=extras.map(e=>({...e,lines:parts([{id:e.optionId,qty:e.optionId==="cheese"?"30":"50"}],items)}));
const stocks=[{ingredientId:"cheese",unit:"g",balance:15000000,valuePaise:575000}];
test("two Margheritas plus both extras",()=>{
    const result=usage(base,2,extras,mappings);
    a.deepEqual(result.map(r=>[r.name,r.amount/1000]),[["base",2],["cheese",220],["paneer",100]]);
    a.equal(base[1]?.amount,80000);
});
test("single portion and two items",()=>{
    for(const n of [1,2])a.equal(estimate(usage([],n,extras.slice(0,1),mappings),items,stocks).total,n*1150);
});
test("double portions multiply once per item",()=>{
    a.equal(usage([],2,extras.slice(0,1).map(e=>({...e,portions:2})),mappings)[0]?.amount,120000);
});
test("unknown portion cost does not become zero",()=>a.equal(estimate(usage([],1,extras,mappings),items,stocks).total,null));
test("different business and group keys",()=>{
    a.notEqual(mappingKey("a","b","c"),mappingKey("d","b","c"));
    a.notEqual(mappingKey("a","b","c"),mappingKey("a","d","c"));
});
test("missing mappings and duplicate selections fail",()=>{
    a.throws(()=>usage(base,1,extras,[]));
    a.throws(()=>usage(base,1,extras.concat(extras),mappings));
});
test("reject invalid quantity, portions and overflow",()=>{
    for(const n of [0,-1,1.5,Number.MAX_SAFE_INTEGER]){
        a.throws(()=>usage(base,n,extras,mappings));
        a.throws(()=>usage(base,2,extras.map(e=>({...e,portions:n})),mappings));
    }
});
test("duplicate, inactive and fractional piece ingredients rejected",()=>{
    a.throws(()=>parts([{id:"base",qty:"0.5"}],items));
    a.throws(()=>parts([{id:"base",qty:"1"}],items.map(x=>({...x,active:false}))));
    a.throws(()=>parts([{id:"base",qty:"1"},{id:"base",qty:"2"}],items));
});
