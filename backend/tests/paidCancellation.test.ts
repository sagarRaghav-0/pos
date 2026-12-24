import {test} from "node:test";
import {strict as assert} from "node:assert";
import {paidCancellation} from "../src/services/paidCancellation";
import {range,report} from "../src/services/reports";
import {sales} from "../src/services/sales";
import {totals} from "../src/services/foodCost";
const access={role:"OWNER" as const,userId:"u",businessId:"b",outletId:"h"};
const id="12345678-1234-4567-8901-123456789abc",at=new Date("2026-12-24T08:00:00Z");
const body={reason:"  Wrong table  ",amount:15120,method:"Cash",version:4,status:"HANDED_OFF",confirm:true};
const plan=paidCancellation(access,id,body,at)!;
test("only managers and owners may cancel paid orders",()=>{
    for(const role of ["KITCHEN","CASHIER"] as const)assert.equal(paidCancellation({...access,role},id,body,at),null);
    assert.ok(paidCancellation({...access,role:"MANAGER"},id,body,at));
});
test("reason and explicit confirmation are required",()=>{
    for(const changes of [{reason:"  "},{reason:"a".repeat(201)},{reason:"abc\nxyz"},{confirm:false},{confirm:1},{by:"other"}])
        assert.equal(paidCancellation(access,id,{...body,...changes},at),null);
});
test("reject malformed payment, version and status",()=>{
    for(const changes of [{amount:-1},{amount:1.5},{method:"Cheque"},{version:"4"},{status:"CANCELLED"},{version:-1}])
        assert.equal(paidCancellation(access,id,{...body,...changes},at),null);
});
test("guard business, outlet, version, paid stage, amount and prior cancellation",()=>{
    assert.deepEqual(plan.filter,{businessId:"b",outletId:"h",_id:id,__v:4,status:"HANDED_OFF",paymentStatus:"PAID",
        "payment.amount":15120,"payment.method":"Cash","snapshot.payable":15120,cancellation:{$exists:false}});
});
test("keep original receipt and stock intact at all stages",()=>{
    for(const status of ["PLACED","PREPARING","READY","HANDED_OFF"]){
        const p=paidCancellation(access,id,{...body,status},at)!;
        assert.deepEqual(p.update,{$set:{status:"CANCELLED",cancellation:{at,by:"u",previousStatus:status,
            reason:"Wrong table",refundDue:15120,refundStatus:"PENDING"}},$inc:{__v:1}});
    }
});
test("zero payment has no pending refund",()=>{
    assert.equal(paidCancellation(access,id,{...body,amount:0},at)?.update.$set.cancellation.refundStatus,"NONE");
});
const row={_id:id,status:"CANCELLED",createdAt:at,paymentStatus:"PAID",payment:{amount:15120,method:"Cash",at},
    cancellation:plan.update.$set.cancellation,rounds:[{status:"READY"},{status:"PLACED"}],
    snapshot:{mode:"Dine-in",payable:15120,subtotal:14400,deliveryPaise:0,discount:0,tax:720,rules:{taxMode:"Added"},
    lines:[{name:"Pizza",quantity:1,productId:"p",linePaise:14400}]}};
test("cancelled kitchen rounds leave no active counters or sales",()=>{
    const s=sales(at);s.add(row);
    const {days,kitchen}=s.report(),d=days[6]!;
    assert.deepEqual(kitchen,{PLACED:0,PREPARING:0,READY:0});
    assert.deepEqual([d.refundDue,d.collected,d.paid,d.cancelled,d.tax,d.top.length],[15120,0,0,1,0,0]);
});
test("refund due follows payment day even when placement was earlier",()=>{
    const r=report(range("2026-12-24","2026-12-24"));
    r.add({...row,createdAt:new Date(0)});
    const {total,days,products}=r.finish();
    assert.deepEqual([total.orders,total.refundDue,days[0]?.refundDue,total.collected,total.methods.Cash,products.length],[0,15120,15120,0,0,0]);
});
test("unpaid cancellation has no refund due",()=>{
    const r=report(range("2026-12-24","2026-12-24"));
    r.add({...row,paymentStatus:"UNPAID",payment:undefined,cancellation:undefined});
    assert.equal(r.finish().total.refundDue,0);
});
test("Table 16 kitchen cost remains after removing its sale from paid profit",()=>{
    const result=totals([],[],[{orderId:id,lines:[
        {name:"Base",ingredientId:"b",amount:1,unit:"pcs",costPaise:1000},
        {name:"Mozzarella",ingredientId:"m",amount:110,unit:"g",costPaise:4217}]}],[]);
    assert.deepEqual([result.paid.orders,result.kitchen.known,result.waste.known],[0,5217,0]);
});
