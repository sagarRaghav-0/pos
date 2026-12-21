import { test } from "node:test";
import { strict as assert } from "node:assert";
import { initialRules, parseRules, discountAllowed } from "../src/services/billingRules";
const rules = { ...initialRules, maxDiscountBps: 1000 };
test("Discount limits apply to fixed and percentage amounts", () => {
    assert.equal(discountAllowed(20400,"Fixed",2040,rules),true);
    assert.equal(discountAllowed(20400,"Fixed",2041,rules),false);
    assert.equal(discountAllowed(20400,"Percent",1001,rules),false);
    assert.equal(discountAllowed(20400,"Percent",1000,rules),true);
});
test("A zero ceiling disables positive discounts", () => {
    assert.equal(discountAllowed(20400,"Fixed",1,{...rules,maxDiscountBps:0}),false);
});
test("Settings reject invalid rates, versions and scope fields", () => {
    for (const patch of [{taxBps:500},{taxMode:"Bad"},{maxDiscountBps:10001},{version:-1},{businessId:"abc"},{version:1.2}]) {
        assert.throws(()=>parseRules({...rules,...patch}));
    }
    assert.equal(parseRules({...rules,taxMode:"Added",taxBps:500}).taxBps,500);
});
