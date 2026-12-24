import {test} from "node:test";
import {strict as assert} from "node:assert";
import {parseAudit,compareCount,totals} from "../src/services/audits";
const base={unit:"pcs",balance:16000,valuePaise:16000};
const reason="Evening stock check";
const count=(n:string)=>compareCount(base,n,"Pizza Base Small",reason);
const line={id:"a".repeat(24),version:2,count:"15"};
const body={key:"1".repeat(32),reason,lines:[line]};
test("Hisar shortage",()=>{const x=count("15");assert.equal(x.delta,-1000);assert.equal(x.changePaise,-1000);assert.equal(x.remainingPaise,15000);});
test("Surplus",()=>assert.equal(count("17").changePaise,1000));
test("Matched row",()=>assert.equal(count("16").changePaise,0));
test("Zero is counted",()=>assert.equal(count("0").remainingPaise,0));
test("No fractional pieces or negative counts",()=>{for(const s of ["1.2","-1","","2 pcs","NaN"])assert.throws(()=>count(s));});
test("Decimal precision",()=>{const s={balance:5900000,valuePaise:177000,unit:"g"};
    assert.equal(compareCount(s,"5800.001","Paneer",reason).delta,-99999);
    assert.throws(()=>compareCount(s,"1.0001","Paneer",reason));});
test("Paise rounding",()=>assert.equal(compareCount({balance:14700000,valuePaise:563499,unit:"g"},"14600","Cheese",reason).changePaise,-3833));
test("Unknown costs and mixed counts",()=>{
    const x=compareCount({balance:0,unit:"pcs"},"4","Base",reason);
    assert.equal(x.changePaise,null);
    assert.deepEqual(totals([count("16"),count("15"),x]),{matched:1,shortage:1,surplus:1,known:-1000,unknown:1});
});
test("Count request",()=>assert.deepEqual(parseAudit(body).entries,[line]));
test("Reject duplicates and empty audits",()=>{
    for(const lines of [[],[line,line],Array(51).fill(line)])assert.throws(()=>parseAudit({...body,lines}));
});
test("Reason and key required",()=>{assert.throws(()=>parseAudit({...body,reason:" "}));assert.throws(()=>parseAudit({...body,key:"abc"}));});
test("Invalid stock version",()=>assert.throws(()=>parseAudit({...body,lines:[{...line,version:-1}]})));
