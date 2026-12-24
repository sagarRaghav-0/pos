import {test} from "node:test";
import {strict as assert} from "node:assert";
import {settlement,allocations} from "../src/services/payments";
import {report,range} from "../src/services/reports";
import {sales} from "../src/services/sales";
import {filters} from "../src/services/history";
import {refundRequest,applyRefund} from "../src/services/refunds";
import {paidCancellation} from "../src/services/paidCancellation";
const parts=[{method:"Cash",amount:10000},{method:"UPI",amount:15000},{method:"Card",amount:6815}];
const input={method:"Split",expected:31815,parts};
const at=new Date("2026-12-24T08:00Z");
const payment={method:"Split",parts,amount:31815,at};
test("three methods settle once in paise",()=>{
    assert.deepEqual(settlement(input,31815),{method:"Split",parts,amount:31815,received:31815,change:0});
});
test("any pair including cashless and one paisa",()=>{
    for(const m of parts)for(const n of parts)if(m!==n){
        assert.ok(settlement({...input,parts:[{...m,amount:1},{...n,amount:31814}]},31815));
    }
});
test("reject wrong totals, extra fields, stale and unsafe values",()=>{
    for(const amount of [6814,6816,0,-1,NaN,Infinity,1.5,2**53,"6815"])
        assert.equal(settlement({...input,parts:[parts[0],parts[1],{method:"Card",amount}]},31815),null);
    assert.equal(settlement({...input,received:31815},31815),null);
    assert.equal(settlement(input,31816),null);
});
test("reject repeated methods, invalid channels, single tender and malformed data",()=>{
    for(const values of [[],null,[null,null],[{method:"Cash",amount:31815}],...["UPI","Other","Split"].map(method=>[parts[0],parts[1],{method,amount:6815}]),
        [parts[0],parts[1],{...parts[2],extra:1}],[...parts,parts[0]]])
        assert.equal(settlement({...input,parts:values},31815),null);
});
const id="12345678-1234-4567-8901-123456789abc";
const row={_id:id,createdAt:at,status:"HANDED_OFF",paymentStatus:"PAID",payment,
 snapshot:{mode:"Dine-in",payable:31815,subtotal:30300,discount:0,tax:1515,rules:{taxMode:"Added"},deliveryPaise:0,
 lines:[{name:"Pizza",productId:"p",quantity:2,linePaise:30300}]}};
test("dashboard and report reconcile one sale with three tenders",()=>{
    const s=sales(at),r=report(range("2026-12-24","2026-12-24"));s.add(row);r.add(row);
    const d=s.report().days[6]!,t=r.finish().total;
    assert.deepEqual([d.collected,d.paid,d.tax,t.collected,t.paid,t.addedTax,t.subtotal],[31815,1,1515,31815,1,1515,30300]);
    assert.deepEqual(d.methods,{Cash:10000,UPI:15000,Card:6815});
    assert.deepEqual(t.methods,d.methods);assert.deepEqual(t.counts,{Cash:1,UPI:1,Card:1});
    assert.equal(r.finish().products[0]?.units,2);
});
test("history supports split and malformed stored data fails closed",()=>{
    assert.deepEqual(filters({payment:"Split"}).where,{paymentStatus:"PAID","payment.method":"Split"});
    assert.throws(()=>allocations({...payment,amount:31816}));
    assert.throws(()=>allocations({...payment,parts:undefined}));
});
const access={role:"OWNER" as const,businessId:"b",outletId:"h",userId:"u"};
const cancelled=paidCancellation(access,id,{reason:"Test bill",confirm:true,status:row.status,version:2,method:"Split",amount:31815},at)!;
const start=cancelled.update.$set.cancellation;
function request(method:string,amount:number,due:number){
    return refundRequest(access,id,{version:3,returned:true,reason:"Test refund",method,amount,due,split:true})!;
}
test("cancel full bill and prevent cross-method refunds",()=>{
    assert.equal(start.refundDue,31815);
    assert.equal(applyRefund(request("Cash",10001,31815),start,31815,at,payment),null);
    assert.equal(applyRefund(request("Card",6816,31815),start,31815,at,payment),null);
    assert.equal(applyRefund(request("UPI",1,31815),start,31815,at,{...payment,method:"UPI"}),null);
});
test("multiple partial refunds preserve each limit and total",()=>{
    let c=applyRefund(request("Cash",2000,31815),start,31815,at,payment)!;
    assert.equal(applyRefund(request("Cash",8001,29815),c,31815,at,payment),null);
    c=applyRefund(request("Card",6815,29815),c,31815,at,payment)!;
    c=applyRefund(request("UPI",15000,23000),c,31815,at,payment)!;
    c=applyRefund(request("Cash",8000,8000),c,31815,at,payment)!;
    assert.equal(c.refundDue,0);assert.equal(c.refundStatus,"REFUNDED");
    assert.equal(c.refunds.length,4);
});
