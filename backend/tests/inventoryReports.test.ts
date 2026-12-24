import {test} from "node:test";
import {strict as assert} from "node:assert";
import {inventory,type Source} from "../src/services/inventoryReports";
const start=new Date("2026-12-20T18:30Z"),end=new Date("2026-12-23T18:30Z"),span={start,end};
const at=new Date("2026-12-22T10:00Z");
const base={ingredientId:"b",name:"Base",unit:"pcs"},cheese={ingredientId:"c",name:"Cheese",unit:"g"},paneer={ingredientId:"p",name:"Paneer",unit:"g"};
function fixture():Source{
    return {
        items:[base,cheese,paneer].map(x=>({...x,id:x.ingredientId,active:true})),
        stocks:[base,cheese,paneer].map((x,i)=>({...x,createdAt:start,opening:i?5000000:1000,balance:[19000,14700000,5900000][i],minimum:5000,valuePaise:[19000,563499,177000][i]})),
        purchases:[{invoice:"INV-001",supplier:"Hisar",createdAt:start,total:420000,lines:[
            {...base,before:1000,added:20000,after:21000,cost:20000},
            {...cheese,before:5000000,added:10000000,after:15000000,cost:400000}]},
            {invoice:"INV-002",supplier:"Hisar",createdAt:at,total:30000,lines:[{...paneer,before:4950000,added:1000000,after:5950000,cost:30000}]}],
        kitchen:[0,1,2].map(i=>({at,orderId:String(i),lines:[
            {...base,before:i?20000:21000,after:i?19000:20000,amount:1000,costPaise:1000},
            {...cheese,before:[15000000,14890000,14810000][i],amount:i===1?80000:110000,after:[14890000,14810000,14700000][i],costPaise:i===1?3067:4217},
            ...(i===1?[]:[{...paneer,before:i?5950000:5000000,after:i?5900000:4950000,amount:50000,costPaise:i?1500:null}])]})),
        changes:[{...base,at,kind:"Damaged",reason:"Dropped",before:19000,after:17000,delta:-2000,changePaise:-2000},
            {...base,at,kind:"Physical count",reason:"Count",before:17000,after:20000,delta:3000,changePaise:3000}]
    };
}
test("Live stock valuation",()=>assert.equal(inventory(fixture(),span)[0].known,759499));
test("Only purchase lines count",()=>assert.equal(inventory(fixture(),span)[1].known,450000));
test("Historical cost stays missing",()=>{
    const t=inventory(fixture(),span)[2];assert.equal(t.known,16001);assert.equal(t.unknown,1);
    assert.deepEqual(t.rows[2],["Paneer","g",100,50,15]);
});
test("Corrections and wastage are separate",()=>{
    const t=inventory(fixture(),span);assert.equal(t[3].known,2000);assert.equal(t[4].known,3000);
});
test("Signed movements and IST",()=>{
    const rows=inventory(fixture(),span)[5].rows;
    assert.equal(rows.length,16);assert.ok(rows.some(r=>r[3]==="Kitchen"&&r[5]===-110&&r[8]===-42.17));
    assert.equal(rows[15][0],"2026-12-21 00:00:00.000");
});
test("No activity still shows stock and excludes end boundary openings",()=>{
    const f=fixture();const t=inventory({...f,kitchen:[],changes:[],purchases:[]},{start:new Date(+start-86400000),end:start});
    assert.equal(t[0].rows.length,3);assert.equal(t[5].rows.length,0);
});
test("Unset outlet",()=>assert.ok(inventory({items:fixture().items,stocks:[],purchases:[],kitchen:[],changes:[]},span)[0].rows.every(r=>r[4]==="Not set")));
test("Reject inconsistent invoice",()=>{const f=fixture();f.purchases[0].total++;assert.throws(()=>inventory(f,span));});
test("Reject inconsistent movement",()=>{const f=fixture();f.changes[0].delta++;assert.throws(()=>inventory(f,span));});
