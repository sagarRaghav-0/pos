import {test} from "node:test";
import {strict as assert} from "node:assert";
import {preparedCost,preparedIds} from "../src/services/preparedCancellations";
import {report,range,type RecordRow} from "../src/services/reports";
import {inventory} from "../src/services/inventoryReports";
const span=range("2026-12-24","2026-12-24"),at=span.start;
const row:RecordRow={createdAt:at,status:"CANCELLED",paymentStatus:"PAID",payment:{amount:15120,at,method:"Cash"},
 cancellation:{refundDue:15120},snapshot:{payable:15120,subtotal:14400,discount:0,deliveryPaise:0,tax:720,rules:{taxMode:"Added"},lines:[]}};
const ids=new Set(["f606bd03"]);
const line={ingredientId:"b",name:"Base",unit:"pcs",amount:1000,before:15000,after:14000,costPaise:1000};
const k={orderId:"f606bd03",at,lines:[line,{...line,name:"Cheese",ingredientId:"c",unit:"g",costPaise:4217,amount:110000,before:14510000,after:14400000}]};
test("pending refund is not cash out or sales",()=>{
 const r=report(span);r.add(row);const t=r.finish().total;
 assert.deepEqual([t.received,t.inflow.Cash,t.collected,t.outflow.Cash,t.refundDue],[15120,15120,0,0,15120]);
});
test("partial cash return affects payment activity once",()=>{
 const r=report(span);r.add({...row,cancellation:{refundDue:10120,refunds:[{method:"Cash",amount:5000,at}]}});
 const t=r.finish().total;assert.deepEqual([t.received-t.refunded,t.inflow.Cash-t.outflow.Cash,t.collected],[10120,10120,0]);
});
test("next-day return can produce negative net cash",()=>{
 const r=report(span);r.add({...row,payment:{...row.payment!,at:new Date(+at-1)},cancellation:{refundDue:0,refunds:[{method:"Cash",amount:15120,at}]}});
 const t=r.finish().total;assert.equal(t.received-t.refunded,-15120);assert.equal(t.outflow.Cash,15120);
});
test("split cancelled receipt allocates returns only to their actual channels",()=>{
 const r=report(span);r.add({...row,payment:{amount:15120,at,method:"Split",parts:[{method:"Card",amount:5120},{method:"UPI",amount:10000}]},
 cancellation:{refundDue:10000,refunds:[{at,method:"Card",amount:5120}]}});
 const t=r.finish().total;assert.deepEqual(t.inflow,{Cash:0,Card:5120,UPI:10000});assert.deepEqual(t.outflow,{Cash:0,Card:5120,UPI:0});
});
test("invalid refunds cannot appear as verified payments",()=>{
 for(const method of ["Cash","UPI"])assert.throws(()=>report(span).add({...row,cancellation:{refundDue:0,refunds:[{at,method,amount:15121}]}}));
});
test("preparation date, legacy ticket and separate add-on tickets",()=>{
 const h={status:"PREPARING",at};
 assert.deepEqual([...preparedIds([{_id:"original",kitchenHistory:[h,{...h,status:"READY"},{...h,ticketId:"extra"},{...h,ticketId:"tomorrow",at:span.end}]}],span)],["original","extra"]);
});
test("Hisar cancellation consumes 52.17 and leaves 142.99 after costs",()=>{
 const x=preparedCost(ids,[k,{...k,orderId:"other"}],19516,1,0,0);
 assert.deepEqual(x,{known:5217,unknown:0,missing:0,tickets:1,adjusted:14299});
});
test("missing or unpriced deductions hide the adjusted figure",()=>{
 assert.equal(preparedCost(ids,[],19516,1,0,0).adjusted,null);
 assert.equal(preparedCost(ids,[{...k,lines:[{costPaise:null}]}],19516,1,0,0).adjusted,null);
 assert.throws(()=>preparedCost(ids,[k,k],19516,1,0,0));
});
test("prepared cancellation with no paid orders still shows the loss",()=>{
 assert.equal(preparedCost(ids,[k],null,0,2000,0).adjusted,-7217);
 assert.equal(preparedCost(ids,[k],null,0,2000,1).adjusted,null);
});
test("stock movement label changes without a second deduction or wastage",()=>{
 const src={items:[],stocks:[],purchases:[],changes:[],kitchen:[k]};
 const tables=inventory(src,span,ids);
 assert.equal(tables[2].known,5217);assert.equal(tables[3].known,0);assert.equal(tables[5].rows.length,2);
 assert.equal(tables[5].rows[0][3],"Kitchen · cancelled");assert.equal(tables[5].rows[0][6],14);
});
