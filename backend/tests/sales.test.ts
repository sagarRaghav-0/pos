import {test} from "node:test";
import {strict as assert} from "node:assert";
import {sales,weekStart,type SaleRow} from "../src/services/sales";
const now=new Date("2026-12-21T12:00:00Z");
function order(method:string,status="PLACED",amount=10395):SaleRow{
    return {_id:"be3079ee",createdAt:now,status,paymentStatus:method?"PAID":"UNPAID",
        ...(method?{payment:{amount,method,at:now}}:{}),
        snapshot:{mode:"Takeaway",payable:amount,discount:method==="Cash"?4880:0,tax:method==="Cash"?2196:495,
            lines:[{productId:"1",name:"Pizza",quantity:method==="Cash"?2:1}]}};
}
test("Delhi totals exclude cancelled order and use actual paid amounts",()=>{
    const s=sales(now);
    for(const r of [order("Cash","HANDED_OFF",46116),order("UPI"),order("Card"),order("","CANCELLED")])s.add(r);
    const {days,kitchen}=s.report(),d=days[6]!;
    assert.deepEqual([d.orders,d.cancelled,d.unpaid,d.paid,d.collected,d.discount,d.tax,d.top[0]?.units],[4,1,0,3,66906,4880,3186,4]);
    assert.deepEqual(d.methods,{Cash:46116,UPI:10395,Card:10395});
    assert.deepEqual(kitchen,{PLACED:2,PREPARING:0,READY:0});
});
test("IST midnight separates order from collection",()=>{
    const s=sales(now),r=order("UPI");
    r.createdAt=new Date("2026-12-20T18:29:59.999Z");
    r.payment!.at=new Date("2026-12-20T18:30:00Z");s.add(r);
    const {days}=s.report();
    assert.equal(days[5]?.orders,1);assert.equal(days[6]?.collected,10395);
    assert.equal(weekStart(now).toISOString(),"2026-12-14T18:30:00.000Z");
});
test("old active tickets stay visible and unpaid orders add no revenue",()=>{
    const s=sales(now);s.add({...order("","READY"),createdAt:new Date(0)});s.add(order(""));
    assert.equal(s.report().kitchen.READY,1);assert.equal(s.report().days[6]?.unpaid,1);
    assert.equal(s.report().days[6]?.collected,0);
});
test("empty week has seven days and inconsistent payment is rejected",()=>{
    const s=sales(now);assert.equal(s.report().days.length,7);
    const r=order("Card");r.payment!.amount++;assert.throws(()=>s.add(r));
});
