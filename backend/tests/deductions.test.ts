import {test} from "node:test";
import {strict as a} from "node:assert";
import {requirements,plan,StockConflict} from "../src/services/deductions";
const items=["base","cheese","paneer"].map(id=>({name:id,id,unit:id==="base"?"pcs":"g"}));
const part=(name:string,n:number)=>({name,ingredientId:name,amount:n*1000,unit:name==="base"?"pcs":"g"});
const recipe={productId:"pizza",variantId:"small",lines:[part("base",1),part("cheese",80)]};
const extras=["cheese","paneer"].map(name=>({groupId:"g",optionId:name,name,portions:1}));
const mappings=extras.map(e=>({...e,lines:[part(e.name,e.name==="cheese"?30:50)]}));
const line={name:"pizza",productId:"pizza",variant:{variantId:"small",name:"Small"},quantity:2,extras};
const parts=requirements([line],[recipe],mappings);
const stocks=items.map(i=>({ingredientId:i.id,unit:i.unit,version:1,
    balance:i.id==="base"?21000:i.id==="cheese"?15000000:5000000,
    valuePaise:i.id==="base"?21000:i.id==="cheese"?575000:null}));
test("Hisar quantities and unknown paneer valuation",()=>{
    const changes=plan(parts,stocks,items);
    a.deepEqual(changes.map(c=>c.after/1000),[19,14780,4900]);
    a.deepEqual(changes.map(c=>c.costPaise),[2000,8433,null]);
    a.deepEqual(changes.map(c=>c.remainingPaise),[19000,566567,null]);
});
test("merge multiple rows before checking stock",()=>{
    const r=requirements([line,line],[recipe],mappings);
    a.deepEqual(r.map(p=>p.amount/1000),[4,440,200]);
    a.throws(()=>plan(r,stocks.map(s=>({...s,balance:3000})),items),StockConflict);
});
test("multiple portions scale by line quantity",()=>{
    const r=requirements([{...line,extras:extras.map(e=>({...e,portions:2}))}],[recipe],mappings);
    a.deepEqual(r.map(p=>p.amount/1000),[2,280,200]);
});
test("missing recipe or mapping",()=>{
    a.throws(()=>requirements([line],[],mappings),StockConflict);
    a.throws(()=>requirements([line],[recipe],[]),StockConflict);
});
test("missing stock or archived ingredient",()=>{
    a.throws(()=>plan(parts,[],items),StockConflict);
    a.throws(()=>plan(parts,stocks,[]),StockConflict);
});
test("exact depletion removes all remaining value",()=>{
    const [row]=plan([part("cheese",15000)],stocks,items);
    a.equal(row?.after,0);a.equal(row?.remainingPaise,0);
});
test("no balances mutated by failed plan",()=>{
    const before=JSON.stringify(stocks);
    a.throws(()=>plan([...parts,part("cheese",16000)],stocks,items),StockConflict);
    a.equal(JSON.stringify(stocks),before);
});
