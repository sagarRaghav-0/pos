import {test} from "node:test";
import {strict as assert} from "node:assert";
import {report,range,type RecordRow} from "../src/services/reports";
const date="2026-12-21",now=new Date(date+"T10:00:00Z");
const daily=()=>report(range(date,date));
function pizza(method:string,status="PLACED"):RecordRow{
    const cash=method==="Cash",amount=cash?46116:10395;
    return {createdAt:now,status,paymentStatus:method?"PAID":"UNPAID",
        ...(method?{payment:{at:now,method,amount}}:{}),
        snapshot:{subtotal:cash?48800:9900,discount:cash?4880:0,tax:cash?2196:495,
            deliveryPaise:0,payable:amount,rules:{taxMode:"Added"},
            lines:[{name:"Margherita Pizza",productId:"p",quantity:cash?2:1,linePaise:cash?48800:9900}]}};
}
test("Delhi five orders with four payments, one cancellation and five units",()=>{
    const s=daily(),extra=pizza("UPI");extra.payment!.method="Cash";
    for(const r of [pizza("Cash","HANDED_OFF"),pizza("UPI"),pizza("Card"),pizza("","CANCELLED"),extra])s.add(r);
    const {total:t,products}=s.finish();
    assert.deepEqual([t.orders,t.paid,t.cancelled,t.unpaid,t.cancelledValue],[5,4,1,0,10395]);
    assert.deepEqual([t.subtotal,t.discount,t.addedTax,t.collected],[78500,4880,3681,77301]);
    assert.deepEqual(t.methods,{Cash:56511,UPI:10395,Card:10395});
    assert.deepEqual(products,[{name:"Margherita Pizza",id:"p",units:5,gross:78500}]);
});
test("IST inclusive last day, separate placement and payment dates",()=>{
    const s=daily(),r=pizza("Card");r.createdAt=new Date("2026-12-20T18:29:59.999Z");
    r.payment!.at=new Date("2026-12-21T18:29:59.999Z");s.add(r);
    r.payment!.at=new Date("2026-12-21T18:30:00Z");s.add(r);
    assert.equal(s.finish().total.orders,0);assert.equal(s.finish().total.collected,10395);
});
test("included tax is not added again and delivery is separate",()=>{
    const s=daily(),r=pizza("Card");r.snapshot.rules.taxMode="Included";r.snapshot.tax=471;
    r.snapshot.deliveryPaise=5000;r.snapshot.payable=14900;r.payment!.amount=14900;s.add(r);
    const t=s.finish().total;assert.deepEqual([t.includedTax,t.addedTax,t.delivery,t.collected],[471,0,5000,14900]);
});
test("unpaid order excluded from collections and products",()=>{
    const s=daily();s.add(pizza(""));const r=s.finish();
    assert.equal(r.total.unpaid,1);assert.equal(r.total.collected,0);assert.equal(r.products.length,0);
});
test("invalid dates, reversed or excessive ranges and inconsistent payments rejected",()=>{
    for(const d of ["2026-02-30","2026-12-22","2024-01-01"])assert.throws(()=>range(d,date));
    const r=pizza("UPI");r.payment!.amount++;assert.throws(()=>daily().add(r));
});
