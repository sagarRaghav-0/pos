import {test} from "node:test";
import {strict as a} from "node:assert";
import {recipeKey,parts,estimate} from "../src/services/recipes";
const items=[{id:"b",name:"Base",unit:"pcs",active:true},{id:"m",name:"Cheese",unit:"g",active:true}];
const input=[{id:"b",qty:"1"},{id:"m",qty:"80"}];
const lines=parts(input,items);
const stocks=[{ingredientId:"b",unit:"pcs",balance:21000,valuePaise:21000},{ingredientId:"m",unit:"g",balance:15000000,valuePaise:575000}];
test("Hisar weighted cost is 4067 paise without mutation",()=>{
    const copy=JSON.stringify(stocks);
    a.equal(estimate(lines,items,stocks).total,4067);
    a.equal(JSON.stringify(stocks),copy);
});
test("Delhi missing stock does not become free",()=>a.equal(estimate(lines,items,[]).total,null));
test("partial valuation hides total",()=>a.equal(estimate(lines,items,stocks.slice(1)).total,null));
test("pieces and mass",()=>{
    a.equal(lines[1]?.amount,80000);
    a.equal(parts([{id:"m",qty:"1.005"}],items)[0]?.amount,1005);
    for(const qty of ["0","-1","1.2","1e2",""])a.throws(()=>parts([{id:"b",qty}],items));
});
test("empty, duplicate, foreign and archived items fail",()=>{
    for(const rows of [[],input.concat(input),[{id:"foreign",qty:"1"}]])a.throws(()=>parts(rows,items));
    a.throws(()=>parts(input,items.map(i=>({...i,active:false}))));
});
test("business and variant separation",()=>{
    const id=recipeKey("one","pizza","small");
    a.notEqual(id,recipeKey("one","pizza","large"));
    a.notEqual(id,recipeKey("two","pizza","small"));
});
test("zero stock has no usable valuation",()=>{
    const result=estimate(lines,items,stocks.map(i=>({...i,balance:0})));
    a.equal(result.total,null);a.equal(result.rows[0]?.status,"Out of stock");
});
