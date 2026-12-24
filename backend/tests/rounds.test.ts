import {test} from "node:test";
import {strict as assert} from "node:assert";
import {quote,BillError} from "../src/services/quote";
import {addItems,appendRound,additionFilter,boardRows,progress} from "../src/services/rounds";
import {requirements,StockConflict} from "../src/services/deductions";
import {totals} from "../src/services/foodCost";
import {sales} from "../src/services/sales";
const rules={version:1,taxMode:"Added" as const,taxBps:500,maxDiscountBps:2000};
const menu={products:[{productId:"p",name:"Margherita",variants:[{variantId:"s",name:"Small",pricePaise:9900}],
    addonGroups:[{addonGroupId:"g",name:"Toppings",minSelections:0,maxSelections:2,options:[
        {optionId:"x",name:"Cheese",pricePaise:4500},{optionId:"y",name:"Paneer",pricePaise:6000}]}]}]};
const plain={productId:"p",variantId:"s",choices:{},quantity:1};
const draft={mode:"Dine-in",table:"15",discountMode:"Fixed",discount:0,fee:0,version:1,
    lines:[{...plain,choices:{g:{x:1,y:1}}}]};
const at=new Date();
const base={_id:"original",createdAt:at,status:"PREPARING",snapshot:quote(draft,menu,rules)};
const {snapshot,summary}=addItems(base,[plain],menu,rules);
const combined={...base,snapshot,rounds:appendRound(base,snapshot,"extra","staff",at)};
test("Table 15 combines the bill without copying original toppings",()=>{
    assert.deepEqual([summary.from,summary.subtotal,summary.tax,summary.payable],[21420,30300,1515,31815]);
    assert.equal(base.snapshot.lines.length,1);
    assert.equal(summary.lines.length,1);
    assert.equal(summary.lines[0].extras.length,0);
});
test("Preserve earlier prices when menu changes",()=>{
    const updated=structuredClone(menu);
    updated.products[0].variants[0].pricePaise=10000;
    assert.equal(addItems(base,[plain],updated,rules).snapshot.subtotal,30400);
});
test("One delivery fee and one fixed discount",()=>{
    const old=quote({...draft,mode:"Home delivery",address:"Cafe",name:"Customer",phone:"9999999999",fee:5000,discount:500},menu,rules);
    const b=addItems({...base,snapshot:old},[plain],menu,rules).snapshot;
    assert.deepEqual([b.discount,b.tax,b.payable],[500,1490,36290]);
});
test("Percentage discount applies to the combined bill with included tax",()=>{
    const policy={...rules,taxMode:"Included" as const};
    const old=quote({...draft,discountMode:"Percent",discount:1000},menu,policy);
    const b=addItems({...base,snapshot:old},[plain],menu,policy).snapshot;
    assert.deepEqual([b.discount,b.payable,b.tax],[3030,27270,1299]);
});
test("Only eligible unpaid versions at the selected outlet can be changed",()=>{
    assert.deepEqual(additionFilter("b","o","id",3),{_id:"id",businessId:"b",outletId:"o",status:{$in:["PREPARING","READY"]},paymentStatus:"UNPAID",editNo:3});
    for(const status of ["CANCELLED","HANDED_OFF","PLACED"])assert.throws(()=>addItems({...base,status},[plain],menu,rules),BillError);
});
test("Invalid additions and outdated billing rules fail",()=>{
    for(const lines of [[],[{...plain,quantity:0}],[{...plain,price:1}],[{...plain,productId:"other"}]])
        assert.throws(()=>addItems(base,lines,menu,rules),BillError);
    assert.throws(()=>addItems(base,[plain],menu,{...rules,version:2}),BillError);
});
test("Board separates tickets and excludes previously prepared food",()=>{
    const rows=boardRows(combined,3);
    assert.deepEqual(rows.map(t=>[t.id,t.status,t.lines.length,t.lines[0].extras.length]),[["original","PREPARING",1,2],["extra","PLACED",1,0]]);
});
test("Start deducts only new recipe and blocks a second start",()=>{
    const result=progress(combined,"extra","PLACED");
    const recipe={productId:"p",variantId:"s",lines:[{ingredientId:"base",name:"Pizza base",unit:"pcs",amount:1000}]};
    assert.deepEqual(requirements(result.lines,[recipe],[]),recipe.lines);
    assert.throws(()=>progress({...combined,...result},"extra","PLACED"),StockConflict);
    assert.throws(()=>progress(combined,"unknown","PLACED"),StockConflict);
});
test("Handoff is independent and the order closes only after both tickets",()=>{
    const a={...combined,...progress(combined,"original","PREPARING")};
    const b={...a,...progress(a,"original","READY")};
    assert.equal(b.status,"PREPARING");
    assert.equal(boardRows(b,1).length,1);
    const c={...b,...progress(b,"extra","PLACED")};
    const d={...c,...progress(c,"extra","PREPARING")};
    assert.equal(d.status,"READY");
    assert.equal(progress(d,"extra","READY").status,"HANDED_OFF");
});
test("Second addition keeps the first two tickets unchanged",()=>{
    const next=addItems(combined,[plain,{...plain,quantity:2}],menu,rules);
    const rounds=appendRound(combined,next.snapshot,"third","staff",at);
    const order={...combined,rounds,snapshot:next.snapshot};
    assert.deepEqual(boardRows(order,4).map(t=>t.lines.length),[1,1,2]);
});
test("Revenue once, both costs counted, missing ticket hides gross profit",()=>{
    const paid={...combined,payment:{amount:31815}};
    const moves=["original","extra"].map((orderId,i)=>({orderId,lines:[{ingredientId:"b",name:"Base",amount:1000,unit:"pcs",costPaise:i?4067:6717}]}));
    const report=totals([paid],moves,moves,[]);
    assert.deepEqual([report.paid.orders,report.paid.known,report.paid.gross,report.tickets],[1,10784,19516,2]);
    assert.equal(totals([paid],moves.slice(0,1),moves,[]).paid.gross,null);
});
test("Dashboard counts two active tickets for one unpaid sale",()=>{
    const stats=sales(at);
    stats.add({...combined,paymentStatus:"UNPAID"});
    assert.deepEqual(stats.report().kitchen,{PLACED:1,PREPARING:1,READY:0});
    assert.equal(stats.report().days.at(-1)?.orders,1);
});
