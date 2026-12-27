import {test} from "node:test";
import {strict as a} from "node:assert";
import {balance,record,businessDay,drawerSettlement} from "../src/services/supplierLedger";
import {action,summary} from "../src/services/register";
import {blank,registerRows} from "../src/services/expenses";
const at=new Date("2026-12-27T18:29:59Z"),day="2026-12-27",total=1000000;
const terms={kind:"terms",version:0,due:day};
const pay={kind:"payment",amount:"6000",method:"Bank",version:0,due:day};
const credit=record(total,undefined,terms,"owner",at);
const partial=record(total,undefined,pay,"owner",at);
const reverse={kind:"reversal",version:1,reverses:1,note:"Wrong method"};
test("old invoices are unknown until reconciled",()=>{
    a.deepEqual(balance(total),{paid:null,outstanding:null,due:"",state:"Needs review",version:0});
    a.equal(balance(total,credit,day).outstanding,total);
});
test("partial and full settlement reconcile without rewriting earlier history",()=>{
    a.deepEqual(balance(total,partial,day),{paid:600000,outstanding:400000,state:"Partial",version:1,due:day});
    const paid=record(total,partial,{...pay,version:1,amount:"full"},"owner");
    a.equal(balance(total,paid).outstanding,0);a.equal(balance(total,paid,"2027-02-01").state,"Paid");
    a.equal(partial.entries.length,1);
});
test("paise remain exact",()=>{
    const x=record(3,undefined,{...pay,amount:"0.01"},"owner");
    a.equal(balance(3,x).outstanding,2);
    a.equal(balance(3,record(3,x,{...pay,amount:"0.02",version:1},"owner")).paid,3);
});
test("due dates roll over at IST midnight",()=>{
    a.equal(businessDay(at),day);a.equal(balance(total,credit,businessDay(at)).state,"Unpaid");
    a.equal(balance(total,partial,businessDay(new Date(+at+1000))).state,"Overdue");
    a.equal(balance(total,record(total,credit,{...terms,version:1,due:""},"owner")).state,"Unpaid");
});
test("malformed dates fail",()=>{
    for(const due of ["2026-02-29","2025-00-20","27/12/2026",{}])a.throws(()=>record(total,undefined,{...terms,due},"owner"));
});
test("no overpayment, negative payment, invalid method or stale replay",()=>{
    for(const patch of [{amount:"4000.01"},{amount:"0"},{amount:"3.001"},{amount:"-1"},{amount:900},{method:"Other"},{version:0}])
        a.throws(()=>record(total,partial,{...pay,amount:"1",version:1,...patch},"owner"));
    const paid=record(total,partial,{...pay,version:1,amount:"full"},"owner");
    a.throws(()=>record(total,paid,{...pay,version:2,amount:"full"},"owner"));
});
test("reversal requires reason, matches method and is append-only",()=>{
    const after=record(total,partial,reverse,"owner");
    a.equal(after.entries[1].method,"Bank");a.equal(after.entries[1].amount,-600000);
    a.equal(balance(total,after).outstanding,total);
    a.throws(()=>record(total,partial,{...reverse,note:""},"owner"));
    a.throws(()=>record(total,after,{...reverse,version:2},"owner"));
    a.throws(()=>record(total,credit,reverse,"owner"));
});
const drawer=record(total,undefined,{...pay,method:"Cash drawer"},"owner",at);
const actor={userId:"owner",role:"OWNER"};
const start=action(actor,null,{kind:"open",amount:total,note:""},at);
test("drawer settlement and reversal never enter operating expenses",()=>{
    const shift=drawerSettlement(start,drawer.entries[0],"INV-1");
    a.equal(summary(shift).expected,400000);a.equal(summary(shift).expense,0);
    const corrected=drawerSettlement(shift,record(total,drawer,reverse,"owner",at).entries[1],"INV-1");
    a.equal(summary(corrected).expected,total);
    a.deepEqual(registerRows([corrected],"2026-12",blank()),[]);
});
test("drawer rejects unavailable shifts, insufficient cash and direct manual supplier moves",()=>{
    for(const shift of [null,{...start,closed:at},{...start,opening:599999}])a.throws(()=>drawerSettlement(shift,drawer.entries[0],"INV-2"));
    a.throws(()=>action(actor,start,{kind:"supplierOut",amount:100,note:"Manual"},at));
});
test("all payment methods settle the invoice",()=>{
    for(const method of ["Cash drawer","Cash outside drawer","UPI","Bank","Card"])
        a.equal(balance(total,record(total,undefined,{...pay,amount:"full",method},"owner")).state,"Paid");
});
