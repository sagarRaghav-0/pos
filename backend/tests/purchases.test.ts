import {test} from "node:test";
import {strict as a} from "node:assert";
import {money,receive,invoiceNumber,parseLines} from "../src/services/purchases";
const base={unit:"pcs",balance:1000};
const line={qty:"20",total:"200",prior:"10"};
test("Hisar opening plus 20 pieces",()=>{
    const result=receive(base,line);
    a.equal(result.after,21000);a.equal(result.cost,20000);a.equal(result.valuePaise,21000);
});
test("weighted value and no opening override",()=>{
    const r=receive({...base,valuePaise:2000},line);
    a.equal(r.valuePaise,22000);
});
test("zero stock needs no previous value",()=>a.equal(receive({...base,balance:0},{qty:"2",total:"1.55"}).valuePaise,155));
test("missing valuation, invalid money, fractional pieces and overflow rejected",()=>{
    for(const bad of [{prior:""},{qty:"0"},{qty:"2.1"},{total:"-2"},{total:"0"},{qty:"999999999"}])a.throws(()=>receive(base,{...line,...bad}));
    a.throws(()=>money("1.123"));
});
test("mass uses thousandths",()=>a.equal(receive({unit:"g",balance:0},{qty:"1.001",total:"10"}).after,1001));
test("invoice normalization",()=>{a.equal(invoiceNumber(" ab-12 "),"AB-12");a.throws(()=>invoiceNumber(""));});
test("duplicate ingredients rejected",()=>{const item={id:"a".repeat(24),version:1};a.throws(()=>parseLines([item,item]));a.throws(()=>parseLines([]));});
