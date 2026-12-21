import { test } from "node:test";
import { strict as assert } from "node:assert";
import { settlement } from "../src/services/payments";
const input={method:"Cash",expected:46116,received:50000};
test("Delhi cash change in paise",()=>assert.deepEqual(settlement(input,46116),
    {method:"Cash",amount:46116,received:50000,change:3884}));
test("reject short, fractional, unsafe and stale totals",()=>{
    for(const received of [46115,46116.5,NaN,Infinity,2**53,"50000"])
        assert.equal(settlement({...input,received},46116),null);
    assert.equal(settlement(input,46117),null);
});
test("electronic records require exact amounts",()=>{
    for(const method of ["UPI","Card"]){
        assert.equal(settlement({...input,method},46116),null);
        assert.equal(settlement({...input,method,received:46116},46116)?.change,0);
    }
});
test("reject extra fields and unknown methods",()=>{
    for(const x of [{by:"x"},{outletId:"x"},{method:"Other"},{cardNumber:"x"}])
        assert.equal(settlement({...input,...x},46116),null);
});
