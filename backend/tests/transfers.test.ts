import {test} from "node:test";
import {strict as assert} from "node:assert";
import {authorize,send,credit} from "../src/services/transfers";
const base={balance:19000,unit:"pcs",valuePaise:19000};
test("Two pizza bases leave Hisar",()=>assert.deepEqual(send(base,2000),{before:19000,after:17000,cost:2000,remaining:17000}));
test("Empty Delhi receives full value",()=>assert.equal(credit({balance:0,unit:"pcs"},2000,2000).remaining,2000));
test("Blend with existing inventory",()=>assert.equal(credit(base,2000,2400).remaining,21400));
test("Fractional grams preserve paise across outlets",()=>{
    const a=send({unit:"g",balance:14700000,valuePaise:563499},110125);
    assert.equal(a.remaining+a.cost,563499);assert.equal(a.cost,4221);
});
test("Full dispatch leaves no residual value",()=>assert.equal(send(base,19000).remaining,0));
test("Insufficient stock",()=>assert.throws(()=>send(base,20000)));
test("Whole pieces and positive amounts",()=>{for(const n of [-1,0,500,NaN])assert.throws(()=>send(base,n));});
test("Unknown value is never silently lost",()=>{
    const s={balance:1000,unit:"pcs"};assert.throws(()=>send(s,1000));assert.throws(()=>credit(s,1000,200));
});
test("Reject overflow",()=>assert.throws(()=>credit(base,1000,Number.MAX_SAFE_INTEGER)));
test("Destination receives and source handles returns",()=>{
    authorize("receive","h","d","d","In transit");authorize("return","h","d","h","In transit");
    assert.throws(()=>authorize("receive","h","d","h","In transit"));
    assert.throws(()=>authorize("return","h","d","d","In transit"));
});
test("No same-outlet transfer",()=>assert.throws(()=>authorize("receive","h","h","h","In transit")));
test("Closed transfers stay closed",()=>{
    for(const state of ["Received","Returned"]){
        assert.throws(()=>authorize("receive","h","d","d",state));
        assert.throws(()=>authorize("return","h","d","h",state));
    }
});
