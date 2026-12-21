import { test } from "node:test";
import { strict as assert } from "node:assert";
import { filters,cancellation } from "../src/services/history";
const id="be3079ee-aff9-4630-91c0-c2a005f5668f";
test("local day includes midnight through last millisecond in India",()=>{
    assert.deepEqual(filters({from:"2026-12-21",to:"2026-12-21"}).where.createdAt,
        {$gte:new Date("2026-12-20T18:30:00Z"),$lt:new Date("2026-12-21T18:30:00Z")});
});
test("receipt reference and recorded method",()=>{
    const {where}=filters({ref:"#BE3079EE",payment:"Cash",businessId:"ignored"});
    assert.ok(where._id?.test(id));
    assert.deepEqual(where,{_id:/^be3079ee/,paymentStatus:"PAID","payment.method":"Cash"});
});
test("invalid inputs rejected",()=>{
    for(const q of [{from:"2026-02-30"},{from:"2026-12-21",to:"2026-12-20"},{ref:".*"},{payment:{}},{page:"-1"}])
        assert.throws(()=>filters(q));
});
test("cancellation requires authority, reason, placed and unpaid",()=>{
    for(const role of ["CASHIER","KITCHEN"])assert.equal(cancellation(role,id,{reason:"duplicate"}),null);
    for(const body of [{},{reason:" "},{reason:"test",status:"PAID"}])assert.equal(cancellation("OWNER",id,body),null);
    assert.deepEqual(cancellation("MANAGER",id,{reason:" duplicate "}),
        {_id:id,status:"PLACED",paymentStatus:"UNPAID",reason:"duplicate"});
});
