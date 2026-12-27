import {test} from "node:test";
import {strict as assert} from "node:assert";
import {cancellationLog,logQuery,type LogOrder} from "../src/services/cancellationLog";
const q={view:"activity",from:"2026-12-24",to:"2026-12-24"};
const span=logQuery(q).span!;
const at=new Date("2026-12-23T18:30Z"),later=new Date("2026-12-24T18:30Z");
const event={at,reason:"Example",by:"manager"};
const partial:LogOrder={_id:"f606bd03",paymentStatus:"PAID",snapshot:{mode:"Dine-in",table:"16",payable:15120},
 payment:{amount:15120,method:"Cash"},cancellation:{...event,refundDue:10120,refunds:[{...event,at:later,id:"r",method:"Cash",amount:5000}]}};
const unpaid:LogOrder={_id:"ab",paymentStatus:"UNPAID",snapshot:partial.snapshot,cancellation:event};
test("IST day and reference search",()=>{
    assert.equal(+span.start,+at);assert.equal(+span.end,+later);
    assert.ok(logQuery({...q,ref:"#F606"}).where._id?.test(partial._id));
});
test("invalid dates, references and views rejected",()=>{
    for(const x of [{ref:"*."},{ref:{}},{view:"all"},{from:"2026-13-01"},{to:"2025-02-02"}])
        assert.throws(()=>logQuery({...q,...x}));
});
test("today includes cancellations but excludes later repayments from activity",()=>{
    const result=cancellationLog([partial,unpaid],span);
    assert.deepEqual(result.total,{cancelled:2,value:30240,returned:0,due:10120});
    assert.equal(result.rows.find(x=>x.id==="ab")?.state,"Unpaid");
});
test("later refund includes previous cancellation without double counting",()=>{
    const d=logQuery({...q,from:"2026-12-25",to:"2026-12-25"});
    const log=cancellationLog([partial,unpaid],d.span);
    assert.deepEqual(log.total,{cancelled:0,value:0,returned:5000,due:10120});
    assert.equal(log.rows.length,1);assert.equal(log.rows[0]?.state,"Partial");
});
test("outstanding excludes fully settled and unpaid",()=>{
    const full={...partial,cancellation:{...event,refundDue:0,refunds:[{...event,id:"x",amount:15120,method:"Cash"}]}};
    assert.equal(cancellationLog([full,unpaid,partial],null).rows.length,1);
    assert.equal(cancellationLog([full],span).rows[0]?.state,"Fully refunded");
    assert.equal(logQuery({view:"due"}).span,null);
});
test("split reconciles each tender and original payment",()=>{
    const split={...partial,payment:{method:"Split",amount:15120,parts:[{method:"Cash",amount:6000},{method:"UPI",amount:9120}]}};
    assert.deepEqual(cancellationLog([split],null).rows[0]?.parts.map(p=>p.left),[1000,9120]);
});
test("invalid balances and method mismatches fail closed",()=>{
    assert.throws(()=>cancellationLog([{...partial,cancellation:{...event,refundDue:5}}],null));
    assert.throws(()=>cancellationLog([{...partial,payment:{method:"UPI",amount:15120}}],null));
});
test("pending, free and empty reports",()=>{
    assert.equal(cancellationLog([{...partial,cancellation:{...event,refundDue:15120}}],span).rows[0]?.state,"Pending");
    assert.equal(cancellationLog([{...partial,snapshot:{...partial.snapshot,payable:0},payment:{amount:0,method:"Cash"},cancellation:event}],span).rows[0]?.state,"Zero bill");
    assert.deepEqual(cancellationLog([],span).total,{cancelled:0,value:0,returned:0,due:0});
});
