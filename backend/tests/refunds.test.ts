import {test} from "node:test";
import {strict as assert} from "node:assert";
import {refundRequest,applyRefund} from "../src/services/refunds";
import {report,range} from "../src/services/reports";
const a={role:"OWNER" as const,businessId:"b",outletId:"h",userId:"u"};
const id="12345678-1234-4567-8901-123456789abc";
const at=new Date("2026-12-24T08:00:00Z");
const raw={amount:5000,version:5,due:15120,method:"Cash",returned:true,reason:"  Returned in cash  "};
const start={refundStatus:"PENDING",refundDue:15120,reason:"Wrong order"};
const req=refundRequest(a,id,raw)!;
const partial=applyRefund(req,start,15120,at)!;
test("owner and manager can record returns",()=>{
    assert.ok(req);assert.ok(refundRequest({...a,role:"MANAGER"},id,raw));
    for(const role of ["KITCHEN","CASHIER"] as const)assert.equal(refundRequest({...a,role},id,raw),null);
});
test("reject invalid amount or overpayment",()=>{
    for(const amount of [0,-1,15121,0.01,"10",NaN,Infinity])assert.equal(refundRequest(a,id,{...raw,amount}),null);
});
test("require explicit return, valid method, version, reason and no extra fields",()=>{
    for(const x of [{returned:false},{reason:"   "},{reason:"x".repeat(201)},{method:"Other"},{by:"other"},{version:-1},{due:"15120"}])
        assert.equal(refundRequest(a,id,{...raw,...x}),null);
});
test("scope and balance included in write guard",()=>{
    assert.deepEqual(req.filter,{businessId:"b",outletId:"h",_id:id,__v:5,paymentStatus:"PAID",status:"CANCELLED",
        "payment.method":"Cash","cancellation.refundDue":15120});
});
test("partial cash return preserves cancellation and records staff",()=>{
    assert.equal(partial.refundDue,10120);assert.equal(partial.refundStatus,"PARTIAL");
    assert.equal(partial.refunds[0]?.by,"u");assert.equal(partial.refunds[0]?.reason,"Returned in cash");
    assert.equal(Reflect.get(partial,"reason"),start.reason);assert.equal(start.refundDue,15120);
});
test("stale balance and inconsistent original amounts fail",()=>{
    assert.equal(applyRefund(req,partial,15120,at),null);
    assert.equal(applyRefund(req,start,15121,at),null);
    assert.equal(applyRefund(req,{...start,refundStatus:"REFUNDED"},15120,at),null);
});
test("full refund in one record",()=>{
    for(const method of ["UPI","Card","Cash"]){
        const full=refundRequest(a,id,{...raw,method,amount:15120})!;
        const result=applyRefund(full,start,15120,at)!;
        assert.equal(result.refundDue,0);assert.equal(result.refundStatus,"REFUNDED");
    }
});
test("second instalment pays the exact balance once",()=>{
    const next=refundRequest(a,id,{...raw,due:10120,amount:10120,version:6})!;
    const result=applyRefund(next,partial,15120,at)!;
    assert.equal(result.refundDue,0);assert.equal(result.refundStatus,"REFUNDED");
    assert.deepEqual(result.refunds.map(e=>e.amount),[5000,10120]);
    assert.equal(applyRefund(next,result,15120,at),null);
    assert.equal(applyRefund(next,{...partial,refunds:[]},15120,at),null);
});
test("refund reporting uses recording date, due follows original payment date",()=>{
    const r=report(range("2026-12-23","2026-12-24"));
    const yesterday=new Date(+at-86400000);
    r.add({createdAt:yesterday,status:"CANCELLED",paymentStatus:"PAID",payment:{method:"Cash",at:yesterday,amount:15120},
        cancellation:partial,snapshot:{payable:15120,subtotal:14400,discount:0,tax:720,deliveryPaise:0,rules:{taxMode:"Added"},lines:[]}});
    const {days,total}=r.finish();
    assert.deepEqual(days.map(d=>[d.refundDue,d.refunded]),[[10120,0],[0,5000]]);
    assert.deepEqual([total.collected,total.refunded,total.refundDue],[0,5000,10120]);
});
