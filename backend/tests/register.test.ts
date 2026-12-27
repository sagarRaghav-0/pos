import {test} from "node:test";
import {strict as assert} from "node:assert";
import {action,closingDay,cashPart,summary,permitted,type Shift} from "../src/services/register";
import {settlement} from "../src/services/payments";
const a={userId:"a",role:"CASHIER"},at=new Date("2026-12-24T18:29:59Z");
const apply=(s:Shift|null,kind:string,amount:number,note="")=>action(a,s,{kind,amount,note},at);
const start=apply(null,"open",50000);
test("cash received less change counts once",()=>{
    assert.equal(cashPart(settlement({method:"Cash",received:20000,expected:15120},15120)!),15120);
});
test("split cash only",()=>{
    assert.equal(cashPart({method:"Split",amount:31815,parts:[{method:"Cash",amount:10000},{method:"UPI",amount:21815}]}),10000);
    for(const method of ["UPI","Card"])assert.equal(cashPart({method,amount:5000}),0);
});
test("shift accounts for cash, refunds, drops and expenses",()=>{
    const s=apply(apply(apply({...start,cash:15120,refunds:5000},"in",10000,"Change"),"expense",2500,"Delivery"),"drop",10000,"Safe");
    assert.equal(summary(s).expected,57620);
    assert.equal(summary(apply(s,"close",57620)).variance,0);
    assert.equal(summary(apply(s,"close",57000,"short")).variance,-620);
    assert.equal(summary(apply(s,"close",58000,"extra")).variance,380);
    assert.equal(start.moves.length,0);
});
test("require reasons and positive movements",()=>{
    for(const kind of ["in","drop","expense"]){
        assert.throws(()=>apply(start,kind,10));
        assert.throws(()=>apply(start,kind,0,"test"));
    }
    assert.throws(()=>apply(start,"close",100));
    assert.throws(()=>apply(start,"expense",50001,"test"));
});
test("no double open, double close or entry while closed",()=>{
    assert.throws(()=>apply(start,"open",100));
    assert.throws(()=>apply(apply(start,"close",50000),"close",50000));
    assert.throws(()=>apply(null,"in",10,"test"));
});
test("invalid amounts and actions rejected",()=>{
    for(const n of [-1,0.05,Infinity,NaN,1e12])assert.throws(()=>apply(null,"open",n));
    assert.throws(()=>apply(start,"cash",100,"test"));
    assert.equal(summary(apply(null,"open",0)).expected,0);
});
test("other cashiers and kitchen cannot manage drawer",()=>{
    for(const role of ["KITCHEN","CASHIER"])assert.equal(permitted({role,userId:"b"},start),false);
    for(const role of ["OWNER","MANAGER"])assert.equal(permitted({role,userId:"b"},start),true);
});
test("closing day rolls at IST midnight",()=>{
    const d=closingDay("2026-12-24");
    assert.equal(+d.$lt,+at+1000);
    assert.equal(+d.$lt-+d.$gte,86400000);
    assert.throws(()=>closingDay("2026-02-29"));
});
