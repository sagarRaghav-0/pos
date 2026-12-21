import {test} from "node:test";
import {strict as assert} from "node:assert";
import {quantity,stockInput,level,stockKey} from "../src/services/stock";
test("exact thousandths for mass and volume",()=>{
    assert.equal(quantity("1.005","g"),1005);assert.equal(quantity("0.1","ml"),100);
    assert.equal(quantity("5000","g"),5000000);
});
test("whole pieces only",()=>{
    assert.equal(quantity("25","pcs"),25000);assert.equal(quantity("1.5","pcs"),null);
});
test("invalid quantities rejected",()=>{
    for(const x of ["","-1","1e3","1.0001","1000000000","NaN",null,10])assert.equal(quantity(x,"g"),null);
});
test("unset, zero, boundary and healthy are distinct",()=>{
    assert.equal(level(),"Not set");assert.equal(level({balance:0,minimum:0}),"Out of stock");
    assert.equal(level({balance:100,minimum:100}),"Low");assert.equal(level({balance:101,minimum:100}),"In stock");
});
test("business, outlet and ingredient keys isolate balances",()=>{
    const k=stockKey("a","Delhi","1");
    assert.equal(k,stockKey("a","Delhi","1"));
    for(const other of [stockKey("b","Delhi","1"),stockKey("a","Hisar","1"),stockKey("a","Delhi","2")])assert.notEqual(k,other);
});
test("minimum changes require a version and cannot replace opening stock",()=>{
    const input={minimum:"10",version:0};
    assert.deepEqual(stockInput(input,"pcs",false),{minimum:10000,first:false,version:0});
    for(const extra of [{version:-1},{version:undefined},{balance:"10"},{opening:"20"},{outletId:"other"}])
        assert.equal(stockInput({...input,...extra},"pcs",false),null);
    assert.deepEqual(stockInput({opening:"0",minimum:"1"},"g",true),{balance:0,minimum:1000,first:true});
});
